// Command side sends one payment with the public Go SDK, asks what became of a recorded one, makes one call of the
// node API or the provider API, or computes sums, tickets and vouchers, for the tests in tests/side. It reads one situation as JSON from standard input and
// prints one line of JSON: how it ended. The server it talks to is a fake one on the same computer, and the key is made
// from the name of the situation, so it holds nothing. It is built inside the module of the Go SDK, see
// .github/workflows/side.yml.
package main

import (
	"context"
	"crypto/ed25519"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"time"

	"github.com/rs/zerolog"
	"github.com/solana-foundation/solana-go/v2"
	"github.com/solana-foundation/solana-go/v2/rpc"
	"github.com/solana-foundation/solana-go/v2/rpc/jsonrpc"

	"github.com/sentinel-official/sentinel-go-sdk/v3/cli"
	"github.com/sentinel-official/sentinel-go-sdk/v3/paymaster"
	"github.com/sentinel-official/sentinel-go-sdk/v3/tx"
	"github.com/sentinel-official/sentinel-programs/clients/go/core"
)

type job struct {
	Commitment             string        `json:"commitment"`
	ConfirmTimeoutMs       int64         `json:"confirmTimeoutMs"`
	FeeToken               string        `json:"feeToken"`
	MaxPriorityFeeLamports uint64        `json:"maxPriorityFeeLamports"`
	Network                string        `json:"network"`
	Paymaster              *jobPaymaster `json:"paymaster"`
	PriorityFeeMode        string        `json:"priorityFeeMode"`
	Receiver               string        `json:"receiver"`
	Record                 *jobRecord    `json:"record"`
	Retries                uint          `json:"retries"`
	RetryDelayMs           int64         `json:"retryDelayMs"`
	Seed                   string        `json:"seed"`
	StopAfterMs            int64         `json:"stopAfterMs"`
	TimeoutMs              int64         `json:"timeoutMs"`
	URL                    string        `json:"url"`
}

type jobPaymaster struct {
	Fallback        bool   `json:"fallback"`
	MaxFeeBaseUnits uint64 `json:"maxFeeBaseUnits"`
}

type jobRecord struct {
	Asks                 int    `json:"asks"`
	LastValidBlockHeight uint64 `json:"lastValidBlockHeight"`
	Raw                  []byte `json:"raw"`
	Signature            string `json:"signature"`
}

// told has the fields of Told in tests/side/side.ts.
type told struct {
	Code             *int      `json:"code,omitempty"`
	ComputeUnitLimit *uint32   `json:"computeUnitLimit,omitempty"`
	End              string    `json:"end"`
	FeePayer         string    `json:"feePayer,omitempty"`
	Logs             *[]string `json:"logs,omitempty"`
	LogsSimulated    *bool     `json:"logsSimulated,omitempty"`
	Prior            *bool     `json:"prior,omitempty"`
	Reason           string    `json:"reason,omitempty"`
	Signed           int       `json:"signed"`
	Slot             *uint64   `json:"slot,omitempty"`
	Status           *int      `json:"status,omitempty"`
	TokenFee         *uint64   `json:"tokenFee,omitempty"`
}

func main() {
	answer, err := run()
	if err == nil {
		err = json.NewEncoder(os.Stdout).Encode(answer)
	}

	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() (any, error) {
	raw, err := io.ReadAll(os.Stdin)
	if err != nil {
		return nil, fmt.Errorf("reading the situation: %w", err)
	}

	var random randomJob
	if err := json.Unmarshal(raw, &random); err != nil {
		return nil, fmt.Errorf("reading the situation: %w", err)
	}

	if random.Area != "" {
		return playArea(random)
	}

	var call apiJob
	if err := json.Unmarshal(raw, &call); err != nil {
		return nil, fmt.Errorf("reading the situation: %w", err)
	}

	if call.API != "" {
		return callAPI(context.Background(), call)
	}

	var given job
	if err := json.Unmarshal(raw, &given); err != nil {
		return nil, fmt.Errorf("reading the situation: %w", err)
	}

	return pay(given)
}

func pay(given job) (*told, error) {
	seed, err := hex.DecodeString(given.Seed)
	if err != nil {
		return nil, fmt.Errorf("reading the seed: %w", err)
	}

	if len(seed) != ed25519.SeedSize {
		return nil, fmt.Errorf("reading the seed: %d bytes", len(seed))
	}

	receiver, err := solana.PublicKeyFromBase58(given.Receiver)
	if err != nil {
		return nil, fmt.Errorf("reading the receiver: %w", err)
	}

	sender, err := newSender(given)
	if err != nil {
		return nil, err
	}

	ctx := context.Background()

	if given.Record != nil {
		return settle(ctx, sender, *given.Record)
	}

	if given.StopAfterMs > 0 {
		stopped, cancel := context.WithCancel(ctx)
		defer cancel()

		timer := time.AfterFunc(milliseconds(given.StopAfterMs), cancel)
		defer timer.Stop()

		ctx = stopped
	}

	signer := solana.PrivateKey(ed25519.NewKeyFromSeed(seed))
	signed := map[solana.Signature]bool{}
	record := func(_ context.Context, sent tx.InFlight) error {
		signed[sent.Signature] = true

		return nil
	}

	receipt, err := sender.Send(ctx, signer, []solana.Instruction{transfer(signer.PublicKey(), receiver)},
		tx.WithBeforeSend(record))

	answer := readEnd(receipt, err)
	answer.Signed = len(signed)

	return answer, nil
}

func newSender(given job) (*tx.Sender, error) {
	useDoor := true
	client := cli.RPCConfig{
		Commitment: rpc.CommitmentType(given.Commitment),
		Timeout:    milliseconds(given.TimeoutMs),
		URL:        given.URL,
		UseDoor:    &useDoor,
	}.NewClient()

	cfg := tx.DefaultConfig()
	cfg.Commitment = rpc.CommitmentType(given.Commitment)
	cfg.ConfirmTimeout = milliseconds(given.ConfirmTimeoutMs)
	cfg.MaxPriorityFeeLamports = given.MaxPriorityFeeLamports
	cfg.PriorityFeeMode = given.PriorityFeeMode
	cfg.Retries = given.Retries
	cfg.RetryDelay = milliseconds(given.RetryDelayMs)

	sender := tx.NewSender(client, nil, cfg, zerolog.Nop())
	sender.Network = given.Network

	if given.Paymaster == nil {
		return sender, nil
	}

	mint, err := solana.PublicKeyFromBase58(given.FeeToken)
	if err != nil {
		return nil, fmt.Errorf("reading the fee token: %w", err)
	}

	kora, err := paymaster.NewKora(client, tx.PaymasterConfig{
		Fallback:        given.Paymaster.Fallback,
		MaxFeeBaseUnits: given.Paymaster.MaxFeeBaseUnits,
		URL:             given.URL,
	}, mint)
	if err != nil {
		return nil, fmt.Errorf("making the paymaster: %w", err)
	}

	sender.Paymaster = kora

	return sender, nil
}

func milliseconds(n int64) time.Duration {
	return time.Duration(n) * time.Millisecond
}

func readEnd(receipt *tx.Receipt, err error) *told {
	if err == nil {
		answer := &told{
			ComputeUnitLimit: &receipt.ComputeUnitLimit,
			End:              "landed",
			FeePayer:         receipt.FeePayer.String(),
			Logs:             &receipt.Logs,
			LogsSimulated:    &receipt.LogsSimulated,
			Slot:             &receipt.Slot,
		}
		if receipt.TokenFee != nil {
			answer.TokenFee = &receipt.TokenFee.BaseUnits
		}

		return answer
	}

	if _, ok := errors.AsType[*tx.UnsentError](err); ok {
		return readUnsent("unsent", err)
	}

	if failed, ok := errors.AsType[*tx.FailedOnChainError](err); ok {
		return &told{Code: programCode(failed.Err), End: "failed", Prior: &failed.PriorIndeterminate}
	}

	if errors.Is(err, tx.ErrOutcomeIndeterminate) {
		return &told{End: "unclear"}
	}

	if errors.Is(err, tx.ErrBlockhashExpired) {
		return &told{End: "expired"}
	}

	return readUnsent("untyped", err)
}

func readUnsent(end string, err error) *told {
	if _, ok := errors.AsType[*core.TxError](err); ok {
		return &told{Code: programCode(err), End: end, Reason: "simulation"}
	}

	answer := &told{End: end, Reason: "other"}

	switch {
	case errors.Is(err, tx.ErrWrongNetwork):
		answer.Reason = "network"
	case errors.Is(err, tx.ErrBlockhashExpired):
		answer.Reason = "expired"
	case errors.Is(err, tx.ErrRPCTransient):
		answer.Reason = "busy"
	}

	if rpcErr, ok := errors.AsType[*jsonrpc.RPCError](err); ok {
		answer.Code = &rpcErr.Code
	}

	if httpErr, ok := errors.AsType[*jsonrpc.HTTPError](err); ok {
		answer.Status = &httpErr.Code
	}

	return answer
}

func settle(ctx context.Context, sender *tx.Sender, record jobRecord) (*told, error) {
	signature, err := solana.SignatureFromBase58(record.Signature)
	if err != nil {
		return nil, fmt.Errorf("reading the signature: %w", err)
	}

	sent := tx.InFlight{
		LastValidBlockHeight: record.LastValidBlockHeight,
		Raw:                  record.Raw,
		Signature:            signature,
	}

	var outcome tx.Outcome

	for range record.Asks {
		outcome, err = sender.Settle(ctx, sent)
		if err != nil {
			return readUnsent("error", err), nil
		}
	}

	answer := &told{End: string(outcome.State)}
	if outcome.State != tx.OutcomeUnknown {
		answer.Slot = &outcome.Slot
	}

	return answer, nil
}

func programCode(err error) *int {
	code := 0
	if txErr, ok := errors.AsType[*core.TxError](err); ok {
		code = int(txErr.Code)
	}

	return &code
}

// transfer moves one lamport.
func transfer(from, to solana.PublicKey) solana.Instruction {
	accounts := solana.AccountMetaSlice{
		solana.NewAccountMeta(from, true, true),
		solana.NewAccountMeta(to, true, false),
	}

	return solana.NewInstruction(solana.SystemProgramID, accounts, []byte{2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0})
}
