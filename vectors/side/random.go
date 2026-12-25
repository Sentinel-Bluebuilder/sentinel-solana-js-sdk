package main

import (
	"crypto/ed25519"
	"encoding/hex"
	"errors"
	"fmt"
	"strconv"
	"strings"

	"github.com/solana-foundation/solana-go/v2"
	"github.com/solana-foundation/solana-go/v2/rpc"

	"github.com/sentinel-official/sentinel-go-sdk/v3/auth"
	"github.com/sentinel-official/sentinel-go-sdk/v3/program"
	"github.com/sentinel-official/sentinel-go-sdk/v3/session"
	"github.com/sentinel-official/sentinel-go-sdk/v3/tx"
	"github.com/sentinel-official/sentinel-go-sdk/v3/voucher"
)

// refused stands for an input that is taken for wrong, as in tests/side/random-side.ts.
const refused = "refused"

// errRefused is an input that a function refuses. Any other error is a fault of the test.
var errRefused = errors.New(refused)

// randomJob is many inputs for one function. The areas and their inputs are those of tests/side/random-side.ts.
type randomJob struct {
	Area   string     `json:"area"`
	Inputs [][]string `json:"inputs"`
}

type results struct {
	Results []string `json:"results"`
}

// input reads the texts of one input in order and keeps the first error.
type input struct {
	err   error
	texts []string
}

func (in *input) text() string {
	if len(in.texts) == 0 {
		in.keep(errors.New("too few texts"))

		return ""
	}

	first := in.texts[0]
	in.texts = in.texts[1:]

	return first
}

func (in *input) bytes() []byte {
	raw, err := hex.DecodeString(in.text())
	in.keep(err)

	return raw
}

func (in *input) int64() int64 {
	value, err := strconv.ParseInt(in.text(), 10, 64)
	in.keep(err)

	return value
}

func (in *input) key() solana.PrivateKey {
	seed := in.bytes()
	if len(seed) != ed25519.SeedSize {
		in.keep(fmt.Errorf("a seed of %d bytes", len(seed)))

		return nil
	}

	return solana.PrivateKey(ed25519.NewKeyFromSeed(seed))
}

func (in *input) pubkey() solana.PublicKey {
	key, err := solana.PublicKeyFromBase58(in.text())
	in.keep(err)

	return key
}

func (in *input) uint(bits int) uint64 {
	value, err := strconv.ParseUint(in.text(), 10, bits)
	in.keep(err)

	return value
}

func (in *input) uint64() uint64 {
	return in.uint(64)
}

func (in *input) keep(err error) {
	if in.err == nil {
		in.err = err
	}
}

func playArea(given randomJob) (any, error) {
	areas := map[string]func(*input) (string, error){
		"accrued":       playAccrued,
		"headroom":      playHeadroom,
		"owed":          playOwed,
		"priorityFee":   playPriorityFee,
		"signature":     playSignature,
		"ticket":        playTicket,
		"ticketRequest": playTicketRequest,
		"tolerance":     playTolerance,
		"voucher":       playVoucher,
	}

	play, ok := areas[given.Area]
	if !ok {
		return nil, fmt.Errorf("there is no area %q", given.Area)
	}

	all := make([]string, 0, len(given.Inputs))

	for i, texts := range given.Inputs {
		in := &input{texts: texts}
		result, err := play(in)

		if in.err != nil {
			return nil, fmt.Errorf("reading input %d of %s: %w", i, given.Area, in.err)
		}

		if err != nil && !errors.Is(err, errRefused) {
			return nil, fmt.Errorf("input %d of %s: %w", i, given.Area, err)
		}

		if err != nil {
			result = refused
		}

		all = append(all, result)
	}

	return results{Results: all}, nil
}

func playAccrued(in *input) (string, error) {
	escrow, streamBase, ratePerHour := in.uint64(), in.uint64(), in.uint64()
	startedAt, now := in.int64(), in.int64()

	return decimal(program.StreamAccrued(escrow, streamBase, ratePerHour, startedAt, now)), nil
}

func playHeadroom(in *input) (string, error) {
	paid, owed := in.uint64(), in.uint64()

	return decimal(session.Headroom(paid, owed)), nil
}

func playOwed(in *input) (string, error) {
	basis, err := session.ParseBasis(in.text())
	in.keep(err)

	price, amount := in.uint64(), in.uint64()

	return decimal(session.Owed(basis, price, amount)), nil
}

func playPriorityFee(in *input) (string, error) {
	var samples []rpc.PriorizationFeeResult

	if text := in.text(); text != "" {
		for sample := range strings.SplitSeq(text, ",") {
			slot, fee, _ := strings.Cut(sample, ":")
			numbers := &input{texts: []string{slot, fee}}
			samples = append(samples, rpc.PriorizationFeeResult{Slot: numbers.uint64(), PrioritizationFee: numbers.uint64()})
			in.keep(numbers.err)
		}
	}

	units, maxFee := in.uint(32), in.uint64()

	return decimal(tx.EstimatePriorityFee(samples, uint32(units), maxFee)), nil
}

func playSignature(in *input) (string, error) {
	key := in.key()
	cumulative, openedAt, place := in.uint64(), in.int64(), in.uint64()

	if in.err != nil {
		return "", in.err
	}

	message := voucher.ChannelMessage(key.PublicKey(), openedAt, cumulative)
	signature := voucher.Sign(key, message).Signature

	if place < uint64(len(signature)) {
		signature[place] ^= 1
	}

	if err := voucher.Verify(key.PublicKey(), message, signature[:]); err != nil {
		return "", errRefused
	}

	return hex.EncodeToString(signature[:]), nil
}

func playTicket(in *input) (string, error) {
	signed, err := auth.DecodeTicket(in.text())
	if err != nil {
		return "", errRefused
	}

	hash := signed.Ticket.Hash()

	return signed.Encode() + " " + hex.EncodeToString(hash[:]), nil
}

func playTicketRequest(in *input) (string, error) {
	key := in.key()
	version := in.uint(8)
	subscription, node, provider := in.pubkey(), in.pubkey(), in.pubkey()
	requestedUnix, nonce := in.int64(), in.bytes()

	if in.err != nil {
		return "", in.err
	}

	request := auth.TicketRequest{
		Node:          node,
		Provider:      provider,
		RequestedUnix: requestedUnix,
		Subscription:  subscription,
		Version:       uint8(version),
	}
	copy(request.Nonce[:], nonce)

	return auth.SignTicketRequest(key, request).Encode(), nil
}

func playTolerance(in *input) (string, error) {
	local, block, percent := in.uint64(), in.uint64(), in.uint(8)

	return decimal(session.Tolerance(local, block, uint8(percent))), nil
}

func playVoucher(in *input) (string, error) {
	key, kind := in.key(), in.text()
	subject, openedAt, cumulative := in.pubkey(), in.int64(), in.uint64()

	if in.err != nil {
		return "", in.err
	}

	build := voucher.ChannelMessage
	if kind == "lease" {
		build = voucher.LeaseMessage
	}

	message := build(subject, openedAt, cumulative)
	signed := voucher.Sign(key, message)

	return fmt.Sprintf("%x %d %x", message[:], signed.CumulativeAmount, signed.Signature[:]), nil
}

func decimal(value uint64) string {
	return strconv.FormatUint(value, 10)
}
