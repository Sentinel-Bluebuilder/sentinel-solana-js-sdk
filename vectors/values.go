package main

import (
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"fmt"
	"math"
	"reflect"
	"strconv"

	"github.com/solana-foundation/solana-go/v2"

	"github.com/sentinel-official/sentinel-programs/clients/go/distributor"
	"github.com/sentinel-official/sentinel-programs/clients/go/dvpn"
)

const (
	modeSmallest = iota
	modeLargest
	modeRandom
	modeRandomWithRest
	modeCount
)

type fields map[string]any

// stream gives the same values for the same seed on every machine.
type stream struct {
	buffer  []byte
	counter uint64
	seed    string
}

func newStream(seed string) *stream { return &stream{seed: seed} }

func (s *stream) bytes(size int) []byte {
	for len(s.buffer) < size {
		sum := sha256.Sum256(binary.LittleEndian.AppendUint64([]byte("sentinel-js-vectors/"+s.seed+"/"), s.counter))
		s.buffer = append(s.buffer, sum[:]...)
		s.counter++
	}

	out := s.buffer[:size:size]
	s.buffer = s.buffer[size:]

	return out
}

func (s *stream) below(limit uint64) uint64 { return s.uint64() % limit }

func (s *stream) key() solana.PrivateKey {
	return solana.PrivateKey(ed25519.NewKeyFromSeed(s.bytes(ed25519.SeedSize)))
}

func (s *stream) publicKey() solana.PublicKey {
	return solana.PublicKeyFromBytes(s.bytes(solana.PublicKeyLength))
}

func (s *stream) uint64() uint64 { return binary.LittleEndian.Uint64(s.bytes(8)) }

// fill sets every field of value, which must be settable.
func fill(value reflect.Value, random *stream, mode int) {
	switch value.Interface().(type) {
	case solana.PublicKey:
		value.Set(reflect.ValueOf(random.publicKey()))

		return
	case []*solana.AccountMeta:
		if mode == modeRandomWithRest {
			value.Set(reflect.ValueOf([]*solana.AccountMeta{
				{IsWritable: true, PublicKey: random.publicKey()},
				{PublicKey: random.publicKey()},
			}))
		}

		return
	case distributor.ScheduleKind:
		value.SetUint(fillEnum(random, mode, uint64(distributor.ScheduleKindPeriodic)))

		return
	}

	switch value.Kind() {
	case reflect.Array:
		for i := range value.Len() {
			fill(value.Index(i), random, mode)
		}
	case reflect.Bool:
		value.SetBool(mode == modeLargest || mode != modeSmallest && random.below(2) == 1)
	case reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		value.SetInt(fillInt(random, mode, value.Type().Bits()))
	case reflect.Interface:
		fillInterface(value, random, mode)
	case reflect.Pointer:
		if mode == modeLargest || mode != modeSmallest && random.below(2) == 1 {
			value.Set(reflect.New(value.Type().Elem()))
			fill(value.Elem(), random, mode)
		}
	case reflect.Slice:
		// An empty list, not a missing one: both have the same bytes, and only one of them is valid JSON.
		value.Set(reflect.MakeSlice(value.Type(), fillLength(random, mode), fillLength(newStream(""), modeLargest)))

		for i := range value.Len() {
			fill(value.Index(i), random, mode)
		}
	case reflect.String:
		value.SetString("sent1" + hex.EncodeToString(random.bytes(fillLength(random, mode))))
	case reflect.Struct:
		for i := range value.NumField() {
			fill(value.Field(i), random, mode)
		}
	case reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64:
		value.SetUint(fillUint(random, mode, value.Type().Bits()))
	default:
		panic(fmt.Sprintf("no value for %s", value.Type()))
	}
}

func fillEnum(random *stream, mode int, last uint64) uint64 {
	switch mode {
	case modeSmallest:
		return 0
	case modeLargest:
		return last
	default:
		return random.below(last + 1)
	}
}

func fillInt(random *stream, mode, bits int) int64 {
	switch mode {
	case modeSmallest:
		return math.MinInt64 >> (64 - bits)
	case modeLargest:
		return math.MaxInt64 >> (64 - bits)
	default:
		return int64(random.uint64()) >> (64 - bits)
	}
}

func fillInterface(value reflect.Value, random *stream, mode int) {
	if value.Type() != reflect.TypeFor[dvpn.PositionTerms]() {
		panic(fmt.Sprintf("no value for %s", value.Type()))
	}

	var terms dvpn.PositionTerms = &dvpn.PositionTermsStream{}
	if mode == modeSmallest || mode == modeRandom {
		terms = &dvpn.PositionTermsVoucher{}
	}

	fill(reflect.ValueOf(terms).Elem(), random, mode)
	value.Set(reflect.ValueOf(terms))
}

func fillLength(random *stream, mode int) int {
	const longest = 4

	switch mode {
	case modeSmallest:
		return 0
	case modeLargest:
		return longest
	default:
		return int(random.below(longest + 1))
	}
}

func fillUint(random *stream, mode, bits int) uint64 {
	switch mode {
	case modeSmallest:
		return 0
	case modeLargest:
		return math.MaxUint64 >> (64 - bits)
	default:
		return random.uint64() >> (64 - bits)
	}
}

// show turns a Go value into JSON that JavaScript reads without loss. Field names stay those of Go.
func show(value reflect.Value) any {
	switch typed := value.Interface().(type) {
	case solana.PublicKey:
		return typed.String()
	case *solana.AccountMeta:
		return fields{"address": typed.PublicKey.String(), "signer": typed.IsSigner, "writable": typed.IsWritable}
	}

	switch value.Kind() {
	case reflect.Array, reflect.Slice:
		if value.Type().Elem().Kind() == reflect.Uint8 {
			raw := make([]byte, value.Len())
			reflect.Copy(reflect.ValueOf(raw), value)

			return hex.EncodeToString(raw)
		}

		list := make([]any, value.Len())
		for i := range list {
			list[i] = show(value.Index(i))
		}

		return list
	case reflect.Int64:
		return strconv.FormatInt(value.Int(), 10)
	case reflect.Interface, reflect.Pointer:
		if value.IsNil() {
			return nil
		}

		if value.Kind() == reflect.Interface {
			variant := value.Elem().Elem()

			return fields{"variant": variant.Type().Name(), "fields": show(variant)}
		}

		return show(value.Elem())
	case reflect.Struct:
		out := fields{}
		for i := range value.NumField() {
			out[value.Type().Field(i).Name] = show(value.Field(i))
		}

		return out
	case reflect.Uint64:
		return u64(value.Uint())
	default:
		return value.Interface()
	}
}

func u64(value uint64) string { return strconv.FormatUint(value, 10) }
