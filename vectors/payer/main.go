// Command payer plays random sessions with the Payer of the public Go SDK and writes down each call and each answer, for
// tests/session/go-payer.test.ts. It opens no connection and signs nothing. It is built inside the module of the Go SDK,
// see .github/workflows/payer.yml.
//
// Usage: payer <folder> <commit> <seed> <sessions>
//
// Session n depends on the seed and on n alone. All numbers are decimal text; times are whole nanoseconds.
package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/rand/v2"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/sentinel-official/sentinel-go-sdk/v3/session"
)

const (
	wantArgs     = 5
	mostSteps    = 500
	otherValues  = 10_000
	keptMinSteps = 60
	keptMaxSteps = 160
	keptIssued   = 5
	mb           = 1_000_000
	gb           = 1_000_000_000
)

var errUsage = errors.New("usage: payer <folder> <commit> <seed> <sessions>")

// The names of the same errors in the other SDK.
var errorNames = []struct {
	err  error
	name string
}{
	{session.ErrEscrowExhausted, "EscrowExhaustedError"},
	{session.ErrOwedMismatch, "OwedMismatchError"},
	{session.ErrPrepayTooSmall, "PrepayTooSmallError"},
	{session.ErrPrepayZero, "PrepayZeroError"},
	{session.ErrSettledChanged, "SettledChangedError"},
	{session.ErrUsageMismatch, "UsageMismatchError"},
}

type step struct {
	Call string   `json:"call"`
	In   []string `json:"in"`
	Out  []string `json:"out"`
}

type played struct {
	Basis   string `json:"basis"`
	Block   string `json:"block"`
	Escrow  string `json:"escrow"`
	Fine    bool   `json:"fine"` // the times are no whole milliseconds
	Number  uint64 `json:"number"`
	Percent uint8  `json:"percent"`
	Price   string `json:"price"`
	Steps   []step `json:"steps"`
}

type seconds struct {
	Elapsed string `json:"elapsed"`
	Node    string `json:"node"`
	Result  string `json:"result"`
	Wall    string `json:"wall"`
}

type power struct {
	Bits        string `json:"bits"`
	Nanoseconds string `json:"nanoseconds"`
}

type source struct {
	Commit string `json:"commit"`
}

type vectors[T any] struct {
	Source  source `json:"source"`
	Vectors []T    `json:"vectors"`
}

func main() {
	if err := run(os.Args); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string) error {
	if len(args) != wantArgs {
		return errUsage
	}

	folder, commit := args[1], args[2]

	seed, err := strconv.ParseUint(args[3], 10, 64)
	if err != nil {
		return fmt.Errorf("reading the seed: %w", err)
	}

	count, err := strconv.ParseUint(args[4], 10, 32)
	if err != nil {
		return fmt.Errorf("reading the number of sessions: %w", err)
	}

	kept, err := writeSessions(filepath.Join(folder, "payer-random.jsonl"), seed, count)
	if err != nil {
		return err
	}

	random := rand.New(rand.NewPCG(seed, math.MaxUint64))

	if err := writeVectors(filepath.Join(folder, "payer-sessions.json"), commit, kept); err != nil {
		return err
	}

	if err := writeVectors(filepath.Join(folder, "paid-seconds.json"), commit, edgeSeconds()); err != nil {
		return err
	}

	if err := writeVectors(filepath.Join(folder, "paid-seconds-random.json"), commit, randomSeconds(random)); err != nil {
		return err
	}

	return writeVectors(filepath.Join(folder, "powers.json"), commit, powers(random))
}

// writeSessions plays all sessions, one a line, and returns the first short one of each kind.
func writeSessions(path string, seed, count uint64) ([]played, error) {
	file, err := os.Create(path)
	if err != nil {
		return nil, fmt.Errorf("creating the file: %w", err)
	}
	defer file.Close()

	buffer := bufio.NewWriter(file)
	lines := json.NewEncoder(buffer)
	found := map[string]bool{}

	var kept []played

	for number := range count {
		p := newPlayer(seed, number)
		p.play()

		if err := lines.Encode(p.log); err != nil {
			return nil, fmt.Errorf("writing session %d: %w", number, err)
		}

		steps := len(p.log.Steps)
		if kind := p.kind(); !found[kind] && !p.wild && !p.log.Fine && p.issued >= keptIssued &&
			steps >= keptMinSteps && steps <= keptMaxSteps {
			found[kind] = true

			kept = append(kept, p.log)
		}
	}

	if err := buffer.Flush(); err != nil {
		return nil, fmt.Errorf("writing the sessions: %w", err)
	}

	return kept, nil
}

func writeVectors[T any](path, commit string, values []T) error {
	file, err := os.Create(path)
	if err != nil {
		return fmt.Errorf("creating the file: %w", err)
	}
	defer file.Close()

	if err := json.NewEncoder(file).Encode(vectors[T]{Source: source{Commit: commit}, Vectors: values}); err != nil {
		return fmt.Errorf("writing %s: %w", filepath.Base(path), err)
	}

	return nil
}

// ─── The other two functions ───

func secondsOf(elapsed, wall, node uint64) seconds {
	return seconds{
		Elapsed: text(elapsed), Node: text(node), Wall: text(wall),
		Result: text(session.PaidSeconds(elapsed, wall, node)),
	}
}

func edgeSeconds() []seconds {
	edges := []uint64{0, 1, 599, 600, 601, math.MaxUint64 - 1, math.MaxUint64}

	var all []seconds

	for _, elapsed := range edges {
		for _, wall := range edges {
			for _, node := range edges {
				all = append(all, secondsOf(elapsed, wall, node))
			}
		}
	}

	return all
}

func randomSeconds(random *rand.Rand) []seconds {
	all := make([]seconds, 0, otherValues)

	for range otherValues {
		elapsed := anyNumber(random)
		// Close to each other, as three clocks are, or anywhere.
		wall, node := near(random, elapsed), near(random, elapsed)
		if random.IntN(2) == 0 {
			wall, node = anyNumber(random), anyNumber(random)
		}

		all = append(all, secondsOf(elapsed, wall, node))
	}

	return all
}

// powers is what the speed is multiplied with after a time: a half to the power of its part of 2 seconds.
func powers(random *rand.Rand) []power {
	all := make([]power, 0, otherValues)

	for index := range otherValues {
		gap := time.Duration(random.Int64N(int64(5 * time.Second)))
		if index%2 == 0 {
			gap = gap.Truncate(time.Millisecond)
		}

		value := math.Pow(0.5, gap.Seconds()/(2*time.Second).Seconds())
		all = append(all, power{
			Bits:        strconv.FormatUint(math.Float64bits(value), 10),
			Nanoseconds: strconv.FormatInt(int64(gap), 10),
		})
	}

	return all
}

// ─── A session ───

type player struct {
	at       time.Duration
	block    uint64
	issued   int
	lastRate uint64
	log      played
	own      uint64
	payer    *session.Payer
	percent  uint8
	random   *rand.Rand
	speed    uint64 // bytes in a millisecond
	start    time.Time
	terms    session.Terms
	wild     bool
}

func newPlayer(seed, number uint64) *player {
	random := rand.New(rand.NewPCG(seed, number))
	p := &player{random: random, start: time.Unix(1_700_000_000, 0), wild: random.IntN(5) == 0}

	p.terms = session.Terms{Basis: session.BasisPerGB, Price: p.price()}
	name := "per_gb"

	if random.IntN(4) == 0 {
		p.terms.Basis, name = session.BasisPerHour, "per_hour"
	}

	block := p.newBlock()
	escrow := p.escrow(block)
	percent := []uint8{5, 5, 5, 10, 0, 1, 100, 255}[random.IntN(8)]

	p.block, p.percent = block, percent
	p.payer = session.NewPayer(p.terms, block, escrow, percent)
	p.log = played{
		Basis: name, Block: text(block), Escrow: text(escrow), Fine: random.IntN(5) == 0, Number: number,
		Percent: percent, Price: text(p.terms.Price), Steps: []step{},
	}
	p.speed = p.newSpeed()

	if p.log.Fine {
		p.at = time.Duration(random.Int64N(10_000_000)) * time.Microsecond
	}

	return p
}

func (p *player) price() uint64 {
	if p.wild {
		return anyNumber(p.random)
	}

	switch p.random.IntN(8) {
	case 0:
		return 0
	case 1:
		return 1
	case 2:
		return math.MaxUint64 - p.random.Uint64N(1_000)
	case 3, 4:
		return gb // one unit is one byte
	case 5:
		return 1 + p.random.Uint64N(100_000)
	default:
		return 1 + p.random.Uint64N(100*gb)
	}
}

func (p *player) newBlock() uint64 {
	if p.wild {
		return anyNumber(p.random)
	}

	if p.terms.Basis == session.BasisPerHour {
		return []uint64{0, 1, 60, 60, 300, 900, 900, 3_600}[p.random.IntN(8)]
	}

	return []uint64{0, 1, 16 * mb, 100 * mb, 100 * mb, 100 * mb, 268_435_456, 1_000 * mb}[p.random.IntN(8)]
}

func (p *player) escrow(block uint64) uint64 {
	if p.wild {
		return anyNumber(p.random)
	}

	cost := session.Owed(p.terms.Basis, p.terms.Price, max(block, 1))

	switch p.random.IntN(6) {
	case 0:
		return math.MaxUint64
	case 1:
		return cost
	case 2:
		return p.random.Uint64N(1 << 40)
	default:
		return times(cost, 2+p.random.Uint64N(500))
	}
}

func (p *player) newSpeed() uint64 {
	switch p.random.IntN(10) {
	case 0, 1:
		return 0
	case 2:
		return p.random.Uint64N(1_000)
	case 3:
		return 350_000
	case 4:
		if p.wild {
			return anyNumber(p.random)
		}

		return 1_000_000
	default:
		return p.random.Uint64N(150_000)
	}
}

func (p *player) kind() string {
	if p.log.Basis == "per_hour" || p.terms.Price == 0 {
		return p.log.Basis + " " + strconv.FormatBool(p.terms.Price == 0)
	}

	for _, s := range p.log.Steps {
		if s.Call == "capLead" {
			return "capped " + strconv.FormatBool(p.lastRate > 1)
		}
	}

	return "block"
}

func (p *player) play() {
	if p.random.IntN(4) > 0 {
		p.capLead()
	}

	if p.random.IntN(3) > 0 {
		p.setVoucherRate()
	}

	if p.random.IntN(3) == 0 {
		p.resume()
	}

	if p.random.IntN(4) > 0 {
		p.opening()
	}

	for steps := 1 + p.random.IntN(mostSteps); len(p.log.Steps) < steps; {
		p.act()
	}
}

func (p *player) act() {
	switch n := p.random.IntN(200); {
	case n < 140:
		p.nextAt()
	case n < 146:
		p.next()
	case n < 154:
		p.audit()
	case n < 160:
		p.closing()
	case n < 166:
		p.counted()
	case n < 170:
		p.spentPaid()
	case n < 180:
		p.observeVoucherRTT()
	case n < 184:
		p.backoff()
	case n < 187:
		p.resume()
	case n < 191:
		p.raiseEscrow()
	case n < 193:
		p.opening()
	case n < 197:
		p.slowNode()
	case n < 199:
		p.setVoucherRate()
	default:
		p.capLead()
	}
}

// note writes down a call that was made, its answer, and what the payer shows after it.
func (p *player) note(call string, in, out []string) {
	out = append(out, text(p.payer.Lead()), text(p.payer.Paid()), text(p.payer.Escrow()))
	p.log.Steps = append(p.log.Steps, step{Call: call, In: in, Out: out})
}

// ─── What passes between two calls ───

// pass lets time go by: mostly one sample, sometimes nothing, a few seconds, or a step back.
func (p *player) pass() {
	gap := 200 * time.Millisecond

	switch p.random.IntN(40) {
	case 0:
		gap = 0
	case 1, 2:
		gap = time.Duration(p.random.Int64N(20)) * time.Millisecond
	case 3, 4:
		gap = time.Duration(p.random.Int64N(8_000)) * time.Millisecond
	case 5:
		gap = -time.Duration(p.random.Int64N(300)) * time.Millisecond
	case 6, 7, 8:
		gap = time.Second
	case 9:
		if p.log.Fine {
			gap = time.Duration(p.random.Int64N(1_000_000)) * time.Microsecond
		}
	}

	if p.terms.Basis == session.BasisPerHour {
		gap *= 50 // a second counts little there
	}

	p.at += gap

	if p.random.IntN(25) == 0 {
		p.speed = p.newSpeed()
	}

	if gap > 0 {
		p.own = plus(p.own, times(p.speed, uint64(gap/time.Millisecond)))
	}

	if p.random.IntN(150) == 0 {
		p.own -= p.own / 10 // a counter that starts again
	}
}

// usage splits an amount into the two directions.
func (p *player) usage(amount uint64) session.Usage {
	if p.terms.Basis == session.BasisPerHour {
		return session.Usage{RxBytes: p.own, Seconds: amount}
	}

	sent := amount / 7

	return session.Usage{RxBytes: amount - sent, Seconds: p.elapsed(), TxBytes: sent}
}

func (p *player) elapsed() uint64 {
	return uint64(max(p.at, 0) / time.Second)
}

func (p *player) local() session.Usage {
	if p.wild && p.random.IntN(50) == 0 {
		return session.Usage{RxBytes: anyNumber(p.random), Seconds: anyNumber(p.random), TxBytes: anyNumber(p.random)}
	}

	if p.terms.Basis == session.BasisPerHour {
		return p.usage(p.elapsed())
	}

	return p.usage(p.own)
}

// node is what the node says: the same, a little less or more, or anything.
func (p *player) node(local session.Usage) session.Usage {
	amount := local.Amount(p.terms.Basis)

	switch p.random.IntN(40) {
	case 0:
		if p.wild {
			return p.usage(anyNumber(p.random))
		}

		return p.usage(plus(amount, amount/2))
	case 1, 2, 3:
		return p.usage(amount - amount/50)
	case 4, 5, 6, 7, 8:
		return p.usage(plus(amount, amount/50))
	case 9, 10:
		return p.usage(plus(amount, p.random.Uint64N(12*mb)))
	case 11:
		return session.Usage{}
	case 12, 13:
		// As much as the audit lets pass, or one more.
		return p.usage(plus(plus(amount, p.tolerance(amount)), p.random.Uint64N(2)))
	default:
		return p.usage(amount)
	}
}

func (p *player) tolerance(amount uint64) uint64 {
	tolerance := session.Tolerance(amount, p.block, p.percent)
	if p.terms.Basis == session.BasisPerHour {
		return tolerance
	}

	return max(tolerance, session.InFlightFloorBytes)
}

// ─── The calls ───

func (p *player) backoff() {
	until := p.at + time.Duration(p.random.Int64N(5_000)-500)*time.Millisecond
	p.payer.Backoff(p.start.Add(until))
	p.note("backoff", []string{nanoseconds(until)}, nil)
}

func (p *player) capLead() {
	minBlock := []uint64{0, 1, 16 * mb, 16 * mb, 100 * mb, 100 * mb, 300 * mb}[p.random.IntN(7)]
	ceiling := []uint64{0, 1, 64 * mb, 256 << 20, 256 << 20, 1_000 * mb}[p.random.IntN(6)]

	if p.wild {
		minBlock, ceiling = anyNumber(p.random), anyNumber(p.random)
	}

	p.payer.CapLead(minBlock, ceiling)
	p.note("capLead", []string{text(minBlock), text(ceiling)}, nil)
}

func (p *player) setVoucherRate() {
	p.lastRate = p.random.Uint64N(11)
	if p.random.IntN(20) == 0 {
		p.lastRate = anyNumber(p.random)
	}

	p.payer.SetVoucherRate(p.lastRate)
	p.note("setVoucherRate", []string{text(p.lastRate)}, nil)
}

func (p *player) observeVoucherRTT() {
	took := time.Duration(p.random.Int64N(400)) * time.Millisecond

	switch p.random.IntN(6) {
	case 0:
		took = time.Duration(p.random.Int64N(9_000)) * time.Millisecond
	case 1:
		took = -took
	}

	if p.log.Fine {
		took += time.Duration(p.random.Int64N(1_000)) * time.Microsecond
	}

	// Several, so that a slow one is forgotten again.
	for range 1 + p.random.IntN(6) {
		p.payer.ObserveVoucherRTT(took)
		p.note("observeVoucherRtt", []string{nanoseconds(took)}, nil)
	}
}

func (p *player) raiseEscrow() {
	escrow := plus(p.payer.Escrow(), p.random.Uint64N(max(p.payer.Escrow()/4, 1)))
	if p.random.IntN(3) == 0 {
		escrow -= min(escrow, p.random.Uint64N(max(escrow, 1)))
	}

	raised := p.payer.RaiseEscrow(escrow)
	p.note("raiseEscrow", []string{text(escrow)}, []string{strconv.FormatBool(raised)})
}

func (p *player) resume() {
	paid := p.payer.Paid()
	settled := p.random.Uint64N(max(paid, 1))

	switch p.random.IntN(4) {
	case 0:
		settled = 0
	case 1:
		paid = plus(paid, p.random.Uint64N(max(p.payer.Escrow()/10, 1)))
	case 2:
		if p.wild {
			paid, settled = anyNumber(p.random), anyNumber(p.random)
		}
	}

	p.payer.Resume(paid, settled)
	p.note("resume", []string{text(paid), text(settled)}, nil)
}

func (p *player) recordIssued(cumulative uint64) {
	switch p.random.IntN(20) {
	case 0:
		return // it never reached the node
	case 1:
		cumulative -= cumulative / 3 // an older one arrives after it
	}

	p.payer.RecordIssued(cumulative)
	p.note("recordIssued", []string{text(cumulative)}, nil)
}

func (p *player) opening() {
	owed := p.payer.Paid() / 2
	minBlock := []uint64{0, 1, 60, 16 * mb, 100 * mb, 300 * mb}[p.random.IntN(6)]

	if p.wild {
		owed, minBlock = anyNumber(p.random), anyNumber(p.random)
	}

	cumulative, err := p.payer.Opening(owed, minBlock)
	p.note("opening", []string{text(owed), text(minBlock)}, []string{text(cumulative), nameOf(err)})

	if err == nil {
		p.recordIssued(cumulative)
	}
}

func (p *player) audit() {
	local := p.local()
	node := p.node(local)
	settled := p.settled()
	owed := plus(settled, session.Owed(p.terms.Basis, p.terms.Price, node.Amount(p.terms.Basis)))

	switch p.random.IntN(6) {
	case 0:
		settled = plus(settled, 1)
	case 1:
		owed = near(p.random, owed)
	}

	err := p.payer.Audit(local, node, settled, owed)
	p.note("audit", append(usages(local, node), text(settled), text(owed)), []string{nameOf(err)})
}

// settled is what the last resume has set.
func (p *player) settled() uint64 {
	for index := len(p.log.Steps) - 1; index >= 0; index-- {
		if s := p.log.Steps[index]; s.Call == "resume" {
			settled, err := strconv.ParseUint(s.In[1], 10, 64)
			if err != nil {
				panic(err)
			}

			return settled
		}
	}

	return 0
}

func (p *player) next() {
	local := p.local()
	node := p.node(local)
	cumulative, issue := p.payer.Next(local, node)
	p.decided("next", usages(local, node), cumulative, issue)

	if issue {
		p.issued++
		p.recordIssued(cumulative)
	}
}

func (p *player) nextAt() {
	p.pass()

	local := p.local()
	node := p.node(local)
	cumulative, issue := p.payer.NextAt(local, node, p.start.Add(p.at))
	p.decided("nextAt", append(usages(local, node), nanoseconds(p.at)), cumulative, issue)

	if issue {
		p.issued++
		p.recordIssued(cumulative)
	}
}

func (p *player) closing() {
	local := p.local()
	node := p.node(local)
	cumulative, ok := p.payer.Closing(local, node)
	p.decided("closing", usages(local, node), cumulative, ok)
}

func (p *player) counted() {
	local := p.local()
	cumulative, ok := p.payer.Counted(local)
	p.decided("counted", usages(local), cumulative, ok)
}

func (p *player) decided(call string, in []string, cumulative uint64, issue bool) {
	p.note(call, in, []string{text(cumulative), strconv.FormatBool(issue)})
}

func (p *player) spentPaid() {
	local := p.local()
	p.note("spentPaid", usages(local), []string{strconv.FormatBool(p.payer.SpentPaid(local))})
}

func (p *player) slowNode() {
	limited, p95 := p.payer.SlowNodeLimited()
	p.note("slowNode", []string{}, []string{strconv.FormatBool(limited), nanoseconds(p95)})
}

// ─── Numbers ───

// anyNumber takes each size of a number about as often as each other, and the two ends more often.
func anyNumber(random *rand.Rand) uint64 {
	switch random.IntN(8) {
	case 0:
		return random.Uint64N(3)
	case 1:
		return math.MaxUint64 - random.Uint64N(3)
	default:
		return random.Uint64() >> random.IntN(64)
	}
}

func near(random *rand.Rand, value uint64) uint64 {
	if random.IntN(2) == 0 {
		return value - min(value, random.Uint64N(5))
	}

	return plus(value, random.Uint64N(5))
}

func plus(a, b uint64) uint64 {
	if a > math.MaxUint64-b {
		return math.MaxUint64
	}

	return a + b
}

func times(a, b uint64) uint64 {
	if b > 0 && a > math.MaxUint64/b {
		return math.MaxUint64
	}

	return a * b
}

func text(value uint64) string {
	return strconv.FormatUint(value, 10)
}

func nanoseconds(value time.Duration) string {
	return strconv.FormatInt(int64(value), 10)
}

func usages(all ...session.Usage) []string {
	var out []string
	for _, usage := range all {
		out = append(out, text(usage.RxBytes), text(usage.Seconds), text(usage.TxBytes))
	}

	return out
}

func nameOf(err error) string {
	if err == nil {
		return ""
	}

	for _, known := range errorNames {
		if errors.Is(err, known.err) {
			return known.name
		}
	}

	panic(err)
}
