# Queue

Every task of the plan. A row is never deleted. States: queued / in work / done (proof) / set aside (reason).

| # | Task | Phase | Owner | State |
|---|---|---|---|---|
| Q01 | Project folder, private repo, handoff, `CLAUDE.md`, router row, board row, plan copied in | 0 | lead | done |
| Q02 | `docs/SESSIONS.md`; tell the leads of the two standards and the daemon rebuild that we follow their work | 0 | lead | done |
| Q03 | `tools/chat-scan.mjs`, `docs/CHAT-SCAN.md` | 0 | worker B | done (454 files) |
| Q04 | `docs/HISTORY.md` from plan §6 and §7 | 0 | lead | done (28 rows) |
| Q05 | `docs/TKD-NOTES.md`: the four unread modules | 0 | worker B | done |
| Q06 | `tools/parity.mjs`, `docs/PARITY.md` | 0 | worker A | done (2,625 names, 0 unknown, self-test) |
| Q07 | `docs/IMPROVEMENTS.md` | 0 | worker A | done (113 rows, 0 problems) |
| Q08 | `docs/REUSE.md` | 0 | worker B | done (45 files judged) |
| Q09 | IDL truth: rebuild tree, public upstream, program on devnet | 0 | lead | done (`tools/idl-truth.mjs`, 0 differences) |
| Q10 | `tools/standards.mjs`, `docs/STANDARDS.md` | 0 | worker B | done (257 rows, 0 unmapped, 25 controls) |
| Q11 | `docs/TEST-PLAN.md` with case ids | 0 | lead | done (862 cases, self-test) |
| Q12 | `docs/CODE-STANDARD.md`, lint config, review checklist | 0 | lead | done (`tools/lint-selftest.mjs`, 10 of 10 controls) |
| Q13 | Gate G0 report; both ratings redone | 0 | lead | done, gate passed 2026-12-24 |
| Q14 | Toolchain spike: Codama on the IDL, v1 and v0 transaction on devnet, LiteSVM, size budget | 1 | lead | done (`tools/generate.mjs`; paid v0 and v1 landed) |
| Q15 | Public test repo, mirror tool with self-test, push job | 1 | worker A | run 51565683928: 6 of 7 jobs passed, macOS with Node 22 was cancelled without a result; run 51581366941 repeats all; allow list done, pushed as 59ba698 |
| Q16 | Vectors job from the public upstream Go code | 1 | worker B | done (2,345 values, 15 files; paid-seconds open: Go original not public) |
| Q17 | `generated/*`, `lane`, `door`, `version`, errors | 2 | worker A (lane, door), lead (rest) | done (6463069; red proofs recorded) |
| Q18 | `tx`, `paymaster` | 2 | lead | done (add583a and later; 25 + 20 red proofs); live on devnet 2026-12-24, versions 0 and 1 (tests/live/grant.test.ts) |
| Q19 | `voucher`, `auth`, `key`, `session` | 3 | worker B | done; left: SignMetadata fixtures with Q22 |
| Q20 | `program`, audience namespaces, events, watch, distributor | 3 | worker B (program, T3), lead (`sdk/`, entry points) | done: 324 tests on the two real programs (47 instructions, 49 events, 50 of 51 errors, distributor 32); left: red proofs of single methods |
| Q21 | Consumer check: provider and plan flows as an example | 3 | lead | done: `examples/open-session.ts` and `examples/sell-a-plan.ts` ran on devnet |
| Q22 | `api`, `nodeapi`, `providerapi` with event streams | 4 | worker A | code done, live session with a real node 2026-12-24; live with a real node and a real provider (tests/live/daemon.test.ts); lease calls live and error texts as in Go: done; left: red proofs |
| Q23 | `./daemon` client, pinned TLS dialer | 4 | lead | code done, red proofs 6 + 12; T7 with real daemons: 21 of 25 calls answered, 3 only refused, WatchSession not yet (they need a tunnel client) |
| Q24 | Hardening: mutation, property, fuzz, matrix, soak, security | 5 | both workers | in work: property tests (B), fuzz (A) |
| Q25 | Docs, example, API reference, STATUS, migration reports | 6 | lead | in work: README, example, API reference and docs tests done; left: STATUS, migration reports |
| Q26 | Release candidate; two green days; owner's go | 7 | - | queued |
| Q27 | Licence: upstream text, attribution in README and docs, `package.json` `license` = `SEE LICENSE IN LICENSE` | 0 | lead | in work |
| B01 | Mainnet profile | later | - | set aside: no mainnet deployment |
| B02 | `session/payer.go` | connect-a3 (tests) | bcd2447 | ported 2026-12-25 (owner: full client, with Payer); open: its tests, and a first run against a real node |
| B03 | App toolkit package | later | - | set aside: not part of the Go SDK |
| B04 | Generated `clients/js` offered upstream | later | - | set aside: after G7 |
