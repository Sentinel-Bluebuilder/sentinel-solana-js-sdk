# Proposal: limits learned from the server

**Today.** `door-limit.ts` has a fixed table for the two public servers: calls per method in 10 s, a tenth below what the
servers allow. It is right only until they change a number, and a method that gets a limit later is not in it.

**What the servers send** (one call to each, 2026-12-24): `x-ratelimit-method-limit: 10` for `getSignatureStatuses` on
both. Devnet answered `unlimited`, with a remaining count of `-2`, to a call whose body it could not read. Mainnet
answered 403 with every one of these headers empty. No header names the period.

**Proposal.** The header may only make the SDK more careful, never less.

- After every answer, read `x-ratelimit-method-limit`. Take a tenth off, as in the table, and use the lower of the two.
  A method without a row gets one. A higher number changes nothing: we raise the table by hand, after a look.
- Remember it by server and method for 10 minutes, then forget it, so that one wrong answer does not slow an app for good.
- Do not use `x-ratelimit-method-remaining`. It was negative without a limit, and it counts other programs behind the
  same internet address too. The door already waits after a refusal.
- Do it only for the two public servers. The period is 10 s there; for any other server it would be a guess, and a
  limit per minute taken for one per 10 s allows six times too much.

| The server sends                       | What happens                                                                                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| nothing, an empty value or `unlimited` | the table, as today                                                                                                                                |
| no whole number, 0, or more than 1,000 | ignored; the table, as today                                                                                                                       |
| too high a number                      | the table wins; for a method without a row the total of 36 in 10 s still holds                                                                     |
| too low a number                       | calls of this method are slower for at most 10 minutes after the last such answer, and none is lost to it except by the queue's own end after 60 s |
| a different number in each answer      | the last one counts, never above the table                                                                                                         |
| a batch of several methods             | ignored: the header does not say which method it means                                                                                             |

**What it cannot do.** A web page sees none of this: neither server names these headers in
`access-control-expose-headers`, so the browser hides them. A transport of the caller's own gives no headers either.
Both stay with the table. The gain is therefore only for Node, and only when a public server lowers a number.

**Payments.** Nothing changes in what counts as sent. But a wrong low number for `sendTransaction` could hold a payment in
the queue until its blockhash is old. So `sendTransaction` and `getSignatureStatuses` should stay on the table alone.

**Cost.** Measured with a throwaway sketch of the reading and the lookup, without its wiring into the door: 0.16 KB zipped
in each bundle. Now: all 66.8 of 70 KB, reading 28.7 of 31, paying 53.6 of 57. No extra call to any server. Tests: one
for each row of the table above, each with a red proof.

**My advice: not now.** The gain is small, and a refused call is already handled by the pause after a 429. A cheaper step
gives most of it: a check in the drift tests (T15) that asks both servers once for each method in the table, and fails
when a number differs. That costs users nothing and tells us the day a server changes.
