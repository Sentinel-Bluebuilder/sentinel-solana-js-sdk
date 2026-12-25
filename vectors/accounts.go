package main

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"reflect"

	bin "github.com/gagliardetto/binary"
	"github.com/solana-foundation/solana-go/v2"

	"github.com/sentinel-official/sentinel-programs/clients/go/distributor"
	"github.com/sentinel-official/sentinel-programs/clients/go/dvpn"
)

// Every account of a program, by its name in the IDL. The program fails when the IDL has one that is missing here.
//
//nolint:gochecknoglobals
var (
	distributorAccounts = map[string]any{
		"ClaimBitmap":    distributor.ClaimBitmap{},
		"Config":         distributor.Config{},
		"Roots":          distributor.Roots{},
		"ScheduleBuffer": distributor.ScheduleBuffer{},
		"VestingState":   distributor.VestingState{},
	}
	dvpnAccounts = map[string]any{
		"Channel":           dvpn.Channel{},
		"Config":            dvpn.Config{},
		"Grant":             dvpn.Grant{},
		"Lease":             dvpn.Lease{},
		"Node":              dvpn.Node{},
		"NodeUnbonding":     dvpn.NodeUnbonding{},
		"Plan":              dvpn.Plan{},
		"Provider":          dvpn.Provider{},
		"ProviderUnbonding": dvpn.ProviderUnbonding{},
		"Subscription":      dvpn.Subscription{},
		"User":              dvpn.User{},
	}
)

// accountCase says how the fields of an account are filled. A number of 0 leaves the 64-bit integers of the mode.
type accountCase struct {
	kind    distributor.ScheduleKind
	length  int
	mode    int
	name    string
	number  uint64
	periods int
}

//nolint:gochecknoglobals
var accountCases = []accountCase{
	{distributor.ScheduleKindContinuous, 0, modeSmallest, "smallest", 0, 0},
	{distributor.ScheduleKindDelayed, 1, modeRandom, "each long number is 1", 1, 1},
	{distributor.ScheduleKindPeriodic, 2, modeRandom, "each long number is 2^53 + 1", 1<<53 + 1, 2},
	// More than one byte can count; and as many periods as the program takes.
	{distributor.ScheduleKindPeriodic, 300, modeLargest, "largest", 0, 512},
	{distributor.ScheduleKindPeriodic, 43, modeRandom, "each field has its own value", 0, 3},
}

func accounts(idlFolder, program string) ([]any, error) {
	samples, parse := dvpnAccounts, dvpn.ParseAnyAccount
	if program == "distributor" {
		samples, parse = distributorAccounts, distributor.ParseAnyAccount
	}

	raw, err := os.ReadFile(filepath.Join(idlFolder, program+".json"))
	if err != nil {
		return nil, err
	}

	var idl struct {
		Accounts []struct {
			Discriminator [8]byte `json:"discriminator"`
			Name          string  `json:"name"`
		} `json:"accounts"`
	}
	if err := json.Unmarshal(raw, &idl); err != nil {
		return nil, err
	}

	if len(idl.Accounts) != len(samples) {
		return nil, fmt.Errorf("%d accounts in the IDL, %d here", len(idl.Accounts), len(samples))
	}

	out := make([]any, 0, len(accountCases)*len(samples))

	for _, account := range idl.Accounts {
		sample, ok := samples[account.Name]
		if !ok {
			return nil, fmt.Errorf("no account %s", account.Name)
		}

		random := newStream("account/" + program + "/" + account.Name)

		for _, item := range accountCases {
			value := reflect.New(reflect.TypeOf(sample)).Elem()
			fill(value, random, item.mode)
			item.apply(value, random)

			data, err := encodeAccount(account.Discriminator, value)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", account.Name, err)
			}

			// The reader of Go finds the account by its own discriminator, and has to read the same values.
			parsed, err := parse(data)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", account.Name, err)
			}

			again := reflect.ValueOf(parsed).Elem()
			if again.Type() != value.Type() {
				return nil, fmt.Errorf("%s was read as %s", account.Name, again.Type())
			}

			dataAgain, err := encodeAccount(account.Discriminator, again)
			if err != nil {
				return nil, fmt.Errorf("%s: %w", account.Name, err)
			}

			if !bytes.Equal(dataAgain, data) {
				return nil, fmt.Errorf("%s: Go does not read back what it wrote", account.Name)
			}

			out = append(out, fields{
				"account": account.Name, "case": item.name, "data": hex.EncodeToString(data), "fields": show(value),
			})
		}
	}

	return out, nil
}

// encodeAccount lets the generated client of Go write the account. EncodeAccount of the sdktest package of the Go SDK
// does the same, but that package brings a test chain and over 20 modules with it.
func encodeAccount(discriminator [8]byte, account reflect.Value) ([]byte, error) {
	marshaler, ok := account.Interface().(interface {
		MarshalWithEncoder(encoder *bin.Encoder) error
	})
	if !ok {
		return nil, fmt.Errorf("%s has no encoder", account.Type())
	}

	var out bytes.Buffer

	out.Write(discriminator[:])

	if err := marshaler.MarshalWithEncoder(bin.NewBorshEncoder(&out)); err != nil {
		return nil, err
	}

	return out.Bytes(), nil
}

// apply sets what the case asks for, in all fields of value.
func (c accountCase) apply(value reflect.Value, random *stream) {
	switch value.Interface().(type) {
	case solana.PublicKey:
		return
	case distributor.ScheduleKind:
		value.SetUint(uint64(c.kind))

		return
	}

	switch value.Kind() {
	case reflect.Int64:
		if c.number != 0 {
			value.SetInt(int64(c.number))
		}
	case reflect.Slice:
		length := c.length
		if value.Type() == reflect.TypeFor[[]distributor.Period]() {
			length = c.periods
		}

		value.Set(reflect.MakeSlice(value.Type(), length, length))

		for i := range length {
			fill(value.Index(i), random, c.mode)
			c.apply(value.Index(i), random)
		}
	case reflect.String:
		value.SetString(hex.EncodeToString(random.bytes(c.length))[:c.length])
	case reflect.Struct:
		for i := range value.NumField() {
			c.apply(value.Field(i), random)
		}
	case reflect.Uint64:
		if c.number != 0 {
			value.SetUint(c.number)
		}
	}
}
