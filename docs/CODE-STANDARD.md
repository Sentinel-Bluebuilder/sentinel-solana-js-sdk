# Code standard

The official Go SDK is the model. A reader who knows it must find every file and function here without searching.

## Files

- One folder per Go package, one file per Go file, same name in kebab-case. One concern per file.
- Order inside a file: constants, errors, types, exported functions A to Z, private functions A to Z.
- At most 500 lines. Only `tx/tx.ts` may be longer, as in Go.
- `src/generated/` is never edited by hand; `check-generate` fails when it differs from the generator's output.

## Functions

- At most 80 lines, nesting depth 3, complexity 15. Return early.
- Up to three plain parameters; beyond that one options object with the Go option names.
- No hidden defaults for money, network or addresses: the caller names them.

## Names and values

- Go names in camelCase; wire names stay as they are on the wire.
- Every number has a named constant, except 0 and 1.
- Amounts are `bigint` with a unit type. A `number` is never an amount.
- JSON from a server goes through the bigint-safe parser, never plain `JSON.parse`.

## Errors

- Typed classes with `cause`. Message: what was being done, then the cause: `fetching latest blockhash: HTTP 429`.
- An error on a payment path says what happened to the money: not sent, landed and failed, or unclear.
- Decide on type and code, never on message text. The exceptions, each because no code says it:
  - the two codes that Go itself restores by exact message text (`provider_unreachable`, `ticket_request_stale`);
  - `max usage reached` in `door/door.ts`, as in Go: some services say only in words that the credit is used up;
  - the word `blockhash` in `tx/rpc-failure.ts`, before a send only: nothing is in flight, and a new one costs nothing.
- A function of the app that runs after a send (its log, its transport, its subscription) must not change what is said
  about the payment. An error that nobody expected is then `IndeterminateError`, with the signature.
- Every time in milliseconds goes through `checkTime`: a timer ends a longer one than 2^31 - 1 after 1 ms.
- An empty `catch` is banned. A failed read is never "does not exist".

## Comments

- One line of TSDoc on each public name.
- Inside functions only the reason for surprising behaviour. When Go has such a comment, carry its reason over.

## Types

- `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`. No `any`, no `!`, no unexplained `as`.

## Tools

ESLint (`strictTypeChecked`, `stylisticTypeChecked`), Prettier at 120 columns. Zero warnings. A disabled rule carries its
reason next to it.

## Review checklist

1. The Go file was open while this was written, and its commit is in the PARITY row.
2. Each branch in the Go function has a branch here, or a written reason why not.
3. Bytes or results are compared with Go, including the overflow edges.
4. The test fails when the code is taken out.
5. What happens when the answer is lost at each `await`? No path signs a second payment.
6. No new dependency, no new export without a user, no test value in `src/`.
