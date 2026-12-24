package main

import (
	"math"
	"strconv"

	"github.com/solana-foundation/solana-go/v2/rpc"

	"github.com/sentinel-official/sentinel-go-sdk/v3/program"
	"github.com/sentinel-official/sentinel-go-sdk/v3/session"
	"github.com/sentinel-official/sentinel-go-sdk/v3/tx"
)

func priorityFee() ([]any, error) {
	const maxFee = 100_000

	random := newStream("priority-fee")
	same := func(fees ...uint64) []rpc.PriorizationFeeResult {
		samples := make([]rpc.PriorizationFeeResult, len(fees))
		for i, fee := range fees {
			samples[i] = rpc.PriorizationFeeResult{PrioritizationFee: fee, Slot: uint64(1000 + i)}
		}

		return samples
	}

	// 30 slots: the 10 oldest are dear and must not count.
	window := make([]rpc.PriorizationFeeResult, 0, 30)
	for i := range 30 {
		fee := uint64(2_000 + i)
		if i < 10 {
			fee = 9_000_000
		}

		window = append(window, rpc.PriorizationFeeResult{PrioritizationFee: fee, Slot: uint64(500 + i)})
	}

	mixed := make([]rpc.PriorizationFeeResult, 0, 40)
	for i := range 40 {
		slot := uint64((i*17)%40) + 1<<53
		mixed = append(mixed, rpc.PriorizationFeeResult{PrioritizationFee: random.below(50_000), Slot: slot})
	}

	cases := []struct {
		maxFee  uint64
		name    string
		samples []rpc.PriorizationFeeResult
		units   uint32
	}{
		{maxFee, "no samples", nil, 200_000},
		{maxFee, "just below the threshold", same(999), 200_000},
		{maxFee, "at the threshold", same(1_000), 200_000},
		{maxFee, "rounded up", same(1_001), 1},
		{maxFee, "exact, not rounded", same(1_000_000), 7},
		{maxFee, "lower median of two", same(5_000, 1_000), 1_000_000},
		{maxFee, "median of three", same(9_000, 1_000, 5_000), 1_000_000},
		{maxFee, "at the cap", same(100_000), 1_000_000},
		{maxFee, "over the cap", same(100_001), 1_000_000},
		{maxFee, "no units", same(5_000), 0},
		{0, "cap of zero", same(5_000), 200_000},
		{math.MaxUint64, "largest values", same(math.MaxUint64), math.MaxUint32},
		{math.MaxUint64, "largest fee that fits", same(math.MaxUint64), 1_000_000},
		{math.MaxUint64, "product above 64 bits", same(1 << 60), 1_400_000},
		{maxFee, "only the 20 newest slots", window, 1_000_000},
		{maxFee, "slots out of order", mixed, 1_000_000},
	}

	out := make([]any, 0, len(cases))

	for _, c := range cases {
		samples := make([]any, 0, len(c.samples))
		for _, sample := range c.samples {
			samples = append(samples, fields{"prioritizationFee": u64(sample.PrioritizationFee), "slot": u64(sample.Slot)})
		}

		out = append(out, fields{
			"maxFee": u64(c.maxFee), "name": c.name, "result": u64(tx.EstimatePriorityFee(c.samples, c.units, c.maxFee)),
			"samples": samples, "units": c.units,
		})
	}

	return out, nil
}

func sessionMath() ([]any, error) {
	var (
		amounts = []uint64{
			0, 1, 3_599, 3_600, 3_601, session.BytesPerGB - 1, session.BytesPerGB, session.BytesPerGB + 1,
			1<<53 + 1, math.MaxUint64 - 1, math.MaxUint64,
		}
		out []any
	)

	for _, basis := range []session.Basis{session.BasisPerGB, session.BasisPerHour} {
		for _, price := range amounts {
			for _, amount := range amounts {
				out = append(out, fields{
					"amount": u64(amount), "basis": basis.String(), "function": "Owed", "price": u64(price),
					"result": u64(session.Owed(basis, price, amount)),
				})
			}
		}

		for _, usage := range []session.Usage{
			{}, {RxBytes: 1, Seconds: 2, TxBytes: 3}, {RxBytes: math.MaxUint64, Seconds: 7},
			{RxBytes: math.MaxUint64, Seconds: math.MaxUint64, TxBytes: 1}, {RxBytes: 1 << 63, TxBytes: 1<<63 - 1},
		} {
			out = append(out, fields{
				"basis": basis.String(), "function": "Usage.Amount", "result": u64(usage.Amount(basis)), "usage": shown(usage),
			})
		}
	}

	for _, local := range amounts {
		for _, block := range []uint64{0, 1, 99, math.MaxUint64} {
			for _, percent := range []uint8{0, 1, 5, 99, 100, 101, math.MaxUint8} {
				out = append(out, fields{
					"block": u64(block), "function": "Tolerance", "local": u64(local), "percent": percent,
					"result": u64(session.Tolerance(local, block, percent)),
				})
			}
		}

		for _, owed := range amounts {
			out = append(out, fields{
				"function": "Headroom", "owed": u64(owed), "paid": u64(local), "result": u64(session.Headroom(local, owed)),
			})
		}
	}

	return append(out, sessionTerms()...), nil
}

// sessionTerms records how Go reads the name of a basis, how large its unit is, and which terms it takes.
func sessionTerms() []any {
	var out []any

	for _, basis := range []session.Basis{session.BasisPerGB, session.BasisPerHour} {
		out = append(out, fields{"basis": basis.String(), "function": "Basis.Unit", "result": u64(basis.Unit())})
	}

	for _, text := range []string{
		"per_gb", "per_hour", "", "gb", "per_GB", "PER_HOUR", " per_gb", "per_gb ", "per_day", "unknown", "1", "per_gb\x00",
	} {
		vector := fields{"function": "ParseBasis", "result": "", "error": "", "text": text}

		basis, err := session.ParseBasis(text)
		if err != nil {
			vector["error"] = err.Error()
		} else {
			vector["result"] = basis.String()
		}

		out = append(out, vector)
	}

	for basis := range session.Basis(4) {
		for _, price := range []uint64{0, 1, math.MaxUint64} {
			terms := session.Terms{Basis: basis, Price: price}
			out = append(out, fields{
				"basis": basis.String(), "function": "Terms.Validate", "price": u64(price), "valid": terms.Validate() == nil,
			})
		}
	}

	return out
}

func streamAccrued() ([]any, error) {
	const start = issuedUnix

	var out []any

	for _, escrow := range []uint64{0, 1, 1_000_000, 1<<53 + 1, math.MaxUint64} {
		for _, base := range []uint64{0, 1, math.MaxUint64} {
			for _, rate := range []uint64{0, 1, 3_599, 3_600, 3_601, 1<<53 + 1, math.MaxUint64} {
				for _, span := range [][2]int64{
					{start, start}, {start, start - 1}, {start, start + 1}, {start, start + 3_599}, {start, start + 3_600},
					{start, start + 86_400}, {0, math.MaxInt64}, {math.MinInt64, math.MaxInt64},
				} {
					out = append(out, fields{
						"escrow": u64(escrow), "now": strconv.FormatInt(span[1], 10), "ratePerHour": u64(rate),
						"result":    u64(program.StreamAccrued(escrow, base, rate, span[0], span[1])),
						"startedAt": strconv.FormatInt(span[0], 10), "streamBase": u64(base),
					})
				}
			}
		}
	}

	return out, nil
}
