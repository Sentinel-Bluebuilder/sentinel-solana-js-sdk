package main

import (
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"

	"github.com/solana-foundation/solana-go/v2"

	"github.com/sentinel-official/sentinel-programs/clients/go/core"
	"github.com/sentinel-official/sentinel-programs/clients/go/distributor"
	"github.com/sentinel-official/sentinel-programs/clients/go/dvpn"
)

//nolint:gochecknoglobals
var addressFinders = []any{
	core.FindProgramDataAddress,
	distributor.FindBeneficiaryTokenAddress,
	distributor.FindClaimBitmapAddress,
	distributor.FindConfigAddress,
	distributor.FindRootsAddress,
	distributor.FindScheduleBufferAddress,
	distributor.FindVaultAuthorityAddress,
	distributor.FindVestingStateAddress,
	dvpn.FindChannelAddress,
	dvpn.FindConfigAddress,
	dvpn.FindGrantAddress,
	dvpn.FindLeaseAddress,
	dvpn.FindNodeAddress,
	dvpn.FindNodeUnbondingAddress,
	dvpn.FindPlanAddress,
	dvpn.FindProviderAddress,
	dvpn.FindProviderUnbondingAddress,
	dvpn.FindSubscriptionAddress,
	dvpn.FindUserAddress,
	dvpn.FindVaultAddress,
}

func addresses() ([]any, error) {
	out := make([]any, 0, vectorsPerID*len(addressFinders))

	for _, finder := range addressFinders {
		call := reflect.ValueOf(finder)
		path := strings.Split(runtime.FuncForPC(call.Pointer()).Name(), "/")
		name := path[len(path)-1]
		random := newStream("address/" + name)

		for i := range vectorsPerID {
			mode := modeRandom
			if i < modeRandom {
				mode = i
			}

			args := make([]reflect.Value, call.Type().NumIn())
			shownArgs := make([]any, len(args))

			for n := range args {
				args[n] = reflect.New(call.Type().In(n)).Elem()
				fill(args[n], random, mode)
				shownArgs[n] = show(args[n])
			}

			results := call.Call(args)

			address, err := oneOf[solana.PublicKey](results[0]), errorOf(results[len(results)-1])
			if err != nil {
				return nil, fmt.Errorf("%s: %w", name, err)
			}

			vector := fields{"address": address.String(), "args": shownArgs, "function": name}
			if len(results) == 3 {
				vector["bump"] = results[1].Interface()
			}

			out = append(out, vector)
		}
	}

	return out, nil
}

func instructions(idlFolder, program string) ([]any, error) {
	builders, programID := dvpnBuilders, dvpn.ProgramID
	if program == "distributor" {
		builders, programID = distributorBuilders, distributor.ProgramID
	}

	raw, err := os.ReadFile(filepath.Join(idlFolder, program+".json"))
	if err != nil {
		return nil, err
	}

	var idl struct {
		Instructions []struct {
			Discriminator []uint16 `json:"discriminator"`
			Name          string   `json:"name"`
		} `json:"instructions"`
	}
	if err := json.Unmarshal(raw, &idl); err != nil {
		return nil, err
	}

	if len(idl.Instructions) != len(builders) {
		return nil, fmt.Errorf("%d instructions in the IDL, %d builders here", len(idl.Instructions), len(builders))
	}

	out := make([]any, 0, modeCount*len(builders))

	for _, instruction := range idl.Instructions {
		builder, ok := builders[instruction.Name]
		if !ok {
			return nil, fmt.Errorf("no builder for %s", instruction.Name)
		}

		random := newStream("instruction/" + program + "/" + instruction.Name)

		for mode := range modeCount {
			call := reflect.ValueOf(builder)
			params := reflect.New(call.Type().In(1)).Elem()
			fill(params, random, mode)

			results := call.Call([]reflect.Value{reflect.ValueOf(programID), params})
			if err := errorOf(results[1]); err != nil {
				return nil, fmt.Errorf("%s: %w", instruction.Name, err)
			}

			vector, err := showInstruction(oneOf[solana.Instruction](results[0]))
			if err != nil {
				return nil, fmt.Errorf("%s: %w", instruction.Name, err)
			}

			var start strings.Builder
			for _, b := range instruction.Discriminator {
				fmt.Fprintf(&start, "%02x", b)
			}

			if !strings.HasPrefix(vector["data"].(string), start.String()) {
				return nil, fmt.Errorf("%s: the data does not start with the IDL discriminator", instruction.Name)
			}

			vector["name"], vector["params"] = instruction.Name, show(params)
			out = append(out, vector)
		}
	}

	return out, nil
}

// transactions builds v1 transactions with the same calls as the unexported build and sign of the Go SDK's tx.
func transactions() ([]any, error) {
	const loadedDataLimit = 8 << 20

	cases := []struct {
		fee          uint64
		instructions int
		name         string
		units        uint32
	}{
		{0, 1, "one instruction, no priority fee", 5_000},
		{1, 1, "one instruction, smallest priority fee", 200_000},
		{100_000, 3, "three instructions", 1_400_000},
		{1<<53 + 1, 2, "priority fee above 2^53", 1},
	}

	random := newStream("transaction-v1")
	out := make([]any, 0, len(cases))

	for _, c := range cases {
		payer, blockhash := random.key(), solana.HashFromBytes(random.bytes(32))
		list := make([]solana.Instruction, 0, c.instructions)
		shownList := make([]any, 0, c.instructions)

		for range c.instructions {
			instruction := solana.NewInstruction(random.publicKey(), solana.AccountMetaSlice{
				{IsSigner: true, IsWritable: true, PublicKey: payer.PublicKey()},
				{IsWritable: true, PublicKey: random.publicKey()},
				{PublicKey: random.publicKey()},
			}, random.bytes(int(1+random.below(40))))

			vector, err := showInstruction(instruction)
			if err != nil {
				return nil, err
			}

			list, shownList = append(list, instruction), append(shownList, vector)
		}

		config := solana.TransactionConfig{}.
			WithComputeUnitLimit(c.units).
			WithLoadedAccountsDataSizeLimit(loadedDataLimit)
		if c.fee != 0 {
			config = config.WithPriorityFee(c.fee)
		}

		built, err := solana.NewTransaction(
			list, blockhash, solana.TransactionPayer(payer.PublicKey()), solana.TransactionV1Config(config),
		)
		if err != nil {
			return nil, err
		}

		if _, err := built.Sign(func(solana.PublicKey) *solana.PrivateKey { return &payer }); err != nil {
			return nil, err
		}

		message, err := built.Message.MarshalBinary()
		if err != nil {
			return nil, err
		}

		wire, err := built.MarshalBinary()
		if err != nil {
			return nil, err
		}

		out = append(out, fields{
			"blockhash": blockhash.String(), "computeUnitLimit": c.units, "instructions": shownList,
			"loadedAccountsDataSizeLimit": loadedDataLimit, "message": hex.EncodeToString(message), "name": c.name,
			"payer": payer.PublicKey().String(), "priorityFeeLamports": u64(c.fee), "seed": seedOf(payer),
			"signature": built.Signatures[0].String(), "transaction": hex.EncodeToString(wire),
		})
	}

	return out, nil
}

func errorOf(value reflect.Value) error {
	err, _ := value.Interface().(error)

	return err
}

func oneOf[T any](value reflect.Value) T {
	out, _ := value.Interface().(T)

	return out
}

func showInstruction(instruction solana.Instruction) (fields, error) {
	data, err := instruction.Data()
	if err != nil {
		return nil, err
	}

	accounts := make([]any, 0, len(instruction.Accounts()))
	for _, account := range instruction.Accounts() {
		accounts = append(accounts, show(reflect.ValueOf(account)))
	}

	return fields{
		"accounts": accounts, "data": hex.EncodeToString(data), "program": instruction.ProgramID().String(),
	}, nil
}

func shown(value any) any { return show(reflect.ValueOf(value)) }
