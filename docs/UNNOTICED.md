# Changes in the money files that no test notices

The mutation run (T9/mutation) asks only the tests of a file's own folder. Each change in `tx`, `door`, `paymaster`, `session`,
`voucher`, `core/tx-error` and `sdk/check` that they miss is tried once more with all tests of `tx`, `door`, `paymaster`,
`session`, `voucher`, `core`, `sdk` and `chain`. What is still not noticed stands here with a verdict (H4).

Code: src of d37c83e. Work in progress: only the files below are judged.

| Place | Change | Why it changes nothing |
|---|---|---|
| door/door-limit 44 | the list of sent calls begins with a text | it has no time, so the first look drops it |
| door/door-limit 79 | no `?.` at the signal | reached only when a caller has run out of time, and `callerOf` gives each caller with a deadline a signal |
| door/door-limit 88 | `<=` at 20 s | a call of exactly that age counts with a share of 0 |
| door/door-limit 101, 105 | a method is looked up again | the same answer, only slower |
| door/door-limit 113 | a call is compared with itself | it is never before itself |
| door/door-limit 149 | `<=` at 10 s | both begins give the same sum for that age |
| door/door-limit 163, 164 | `>=`, `<=` | two lanes never have the same urgency, two calls never the same number |
| door/door 247, 284 | no `?.` at the signal | reached only after `isAborted`, which needs one |
| door/door 287, four changes | the time that is left is wrong or missing | `pause` looks at the deadline itself, with the longer wait, and refuses it |
