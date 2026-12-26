# Changes in the money files that no test notices

The mutation run (T9/mutation) asks only the tests of a file's own folder. Each change in `tx`, `door`, `paymaster`, `session`,
`voucher`, `core/tx-error` and `sdk/check` that they miss is tried once more with all tests of `tx`, `door`, `paymaster`,
`session`, `voucher`, `core`, `sdk` and `chain`. What is still not noticed stands here with a verdict (H4).

Code: src of d37c83e. **Not finished, ended on 2026-12-26.** 59 changes were tried again: 2 are noticed by other tests, the first
table says why others change nothing, and the list at the end is not judged. The second pass had not come to the rest of
`session`, to `voucher`, `tx`, `core/tx-error` and `sdk/check`.

| Place                                          | Change                                    | Why it changes nothing                                                                                    |
| ---------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| door/door-limit 44                             | the list of sent calls begins with a text | it has no time, so the first look drops it                                                                |
| door/door-limit 79                             | no `?.` at the signal                     | reached only when a caller has run out of time, and `callerOf` gives each caller with a deadline a signal |
| door/door-limit 88                             | `<=` at 20 s                              | a call of exactly that age counts with a share of 0                                                       |
| door/door-limit 101, 105                       | a method is looked up again               | the same answer, only slower                                                                              |
| door/door-limit 113                            | a call is compared with itself            | it is never before itself                                                                                 |
| door/door-limit 149                            | `<=` at 10 s                              | both begins give the same sum for that age                                                                |
| door/door-limit 163, 164                       | `>=`, `<=`                                | two lanes never have the same urgency, two calls never the same number                                    |
| door/door 247, 284                             | no `?.` at the signal                     | reached only after `isAborted`, which needs one                                                           |
| door/door 287, four changes                    | the time that is left is wrong or missing | `pause` looks at the deadline itself, with the longer wait, and refuses it                                |
| door/rpc 15 to 19, 22; paymaster/kora 50 to 54 | `false` in a list of names                | `checkNames` reads only the names                                                                         |

Noticed since then, by tests in `tests/door/rpc.test.ts`: door/door 402 and 404, door/rpc 75 and 109.

## Not judged

- `door/door.ts:308:42 OptionalChaining caller.signal.reason`, was `caller.signal?.reason`
- `door/door.ts:367:84 OptionalChaining caller.signal.reason`, was `caller.signal?.reason`
- `door/door.ts:399:18 ConditionalExpression true`, was `result === 'lost'`
- `door/door.ts:410:68 StringLiteral ""`, was `'ok'`
- `door/rpc-attempt.ts:182:19 BlockStatement {}`, was `{     if (error instanceof RangeError) return undefined;     throw error;   }`
- `door/rpc-attempt.ts:183:9 ConditionalExpression false`, was `error instanceof RangeError`
- `door/rpc-attempt.ts:202:9 ConditionalExpression true`, was `error instanceof SyntaxError`
- `door/rpc-attempt.ts:220:17 ConditionalExpression true`, was `status === undefined`
- `door/rpc-attempt.ts:220:45 StringLiteral ''`, was `', HTTP ${status.toString()}'`
- `door/rpc-attempt.ts:279:50 ObjectLiteral {}`, was `{ once: true }`
- `door/rpc-attempt.ts:74:67 ArrayDeclaration ["Stryker was here"]`, was `[]`
- `paymaster/kora.ts:165:64 StringLiteral "Stryker was here!"`, was `''`
- `session/payer-errors.ts:80:28 StringLiteral ""`, was `'UsageMismatchError'`
- `door/door.ts:355:40 StringLiteral ""`, was `'unknown'`
- `door/door.ts:399:18 LogicalOperator result === 'lost' || isAborted(caller)`, was `result === 'lost' && isAborted(caller)`
- `door/door.ts:32:84 StringLiteral ""`, was `'answered'`
- `door/rpc-attempt.ts:183:9 ConditionalExpression true`, was `error instanceof RangeError`
- `door/rpc-attempt.ts:170:48 StringLiteral "Stryker was here!"`, was `''`
- `door/rpc-attempt.ts:201:19 BlockStatement {}`, was `{     if (error instanceof SyntaxError) return undefined;     throw error;   }`
- `door/rpc-attempt.ts:217:7 ConditionalExpression true`, was `status !== undefined`
- `door/rpc-attempt.ts:240:56 StringLiteral "Stryker was here!"`, was `''`
- `door/rpc-attempt.ts:279:58 BooleanLiteral false`, was `true`
- `door/rpc-attempt.ts:77:46 ConditionalExpression true`, was `form !== redacted`
- `paymaster/kora.ts:116:53 StringLiteral "Stryker was here!"`, was `''`
- `session/payer-errors.ts:51:28 StringLiteral ""`, was `'OwedMismatchError'`
- `session/session.ts:93:10 EqualityOperator paid >= owed`, was `paid > owed`
