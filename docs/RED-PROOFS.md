# Red proofs

Local only, not published. For each test: the code was broken in one place, the test failed, the code was put back.
Each break ran alone, on a copy in the Linux home (Node 22), never on this folder. The control run without a break had
no failed test. A test that fails with many breaks shows the narrowest ones first (at most three).

187 tests of tests/door and tests/api, 104 breaks; every test failed at least once, and every break was seen.

## The breaks

| Id | What was broken | File | Tests that failed |
|---|---|---|---|
| M01 | the others do not wait for the one that tries | src/door/door-rest.ts | 3 |
| M02 | the rest does not grow | src/door/door-rest.ts | 3 |
| M03 | Retry-After is not read | src/door/door-rest.ts | 3 |
| M04 | Retry-After has no upper limit | src/door/door-rest.ts | 1 |
| M05 | the deadline of the caller is not looked at before a rest | src/door/door-rest.ts | 1 |
| M06 | every busy answer is repeated, also for a send | src/door/door-rest.ts | 4 |
| M07 | nothing is repeated | src/door/door-rest.ts | 18 |
| M08 | a lost send is repeated | src/door/door-rest.ts | 9 |
| M09 | a lost read is not repeated | src/door/door-rest.ts | 7 |
| M10 | no credit rests like any refusal | src/door/door-rest.ts | 2 |
| M11 | the missing credit is written each time | src/door/door-rest.ts | 1 |
| M12 | a try that was given up is not handed over | src/door/door-rest.ts | 7 |
| M13 | the waiting calls are not woken | src/door/door-rest.ts | 2 |
| M14 | the random part is left out | src/door/door-rest.ts | 2 |
| M15 | the random part shortens | src/door/door-rest.ts | 2 |
| M16 | the wall clock is used | src/door/door-rest.ts | 2 |
| M17 | a timer stays after an abort | src/door/door-rest.ts | 1 |
| M18 | the abort does not end a wait | src/door/door-rest.ts | 5 |
| M20 | the limits are switched off | src/door/door.ts | 32 |
| M21 | only the last ten seconds are counted | src/door/door-limit.ts | 15 |
| M22 | no place is kept for payments | src/door/door-limit.ts | 2 |
| M23 | the lanes are all equal | src/door/door-limit.ts | 2 |
| M24 | a call held by its own method holds the others | src/door/door-limit.ts | 1 |
| M25 | the limits by method are gone | src/door/door-limit.ts | 1 |
| M26 | the queue does not look at the deadline | src/door/door-rest.ts | 1 |
| M27 | the queue has no end | src/door/door-limit.ts | 1 |
| M28 | an ended call stays in the queue | src/door/door-limit.ts | 27 |
| M29 | every address is limited | src/door/door-limit.ts | 3 |
| M30 | no address is limited | src/door/door-limit.ts | 3 |
| M31 | the queue goes on while the server rests | src/door/door-limit.ts | 1 |
| M32 | the lane inside wins over the outer one | src/lane/lane.ts | 1 |
| M33 | a call without a lane is a payment | src/lane/lane.ts | 2 |
| M34 | the outer deadline is lost | src/door/door.ts | 1 |
| M35 | every private server is limited too | src/door/door.ts | 2 |
| M40 | a call is counted once, not each request | src/door/door.ts | 33 |
| M41 | each answer is counted as ok | src/door/door.ts | 15 |
| M42 | nothing is counted | src/door/door.ts | 41 |
| M43 | the status 402 is not known | src/door/door.ts | 2 |
| M44 | the words about the credit are not known | src/door/door.ts | 1 |
| M45 | the errors inside a batch are not read | src/door/rpc-attempt.ts | 3 |
| M46 | the ids of a batch must have the same type | src/door/rpc-attempt.ts | 3 |
| M47 | the answers of a batch are taken in their order | src/door/rpc-attempt.ts | 2 |
| M48 | any body is taken as the answer to a batch | src/door/rpc-attempt.ts | 1 |
| M49 | the signal is not looked at before the request | src/door/door.ts | 4 |
| M50 | the same without the door | src/door/door.ts | 1 |
| M51 | every client has its own door | src/door/door.ts | 1 |
| M52 | one door for all addresses | src/door/door.ts | 34 |
| M53 | an answer without a result is taken as good | src/door/rpc-attempt.ts | 3 |
| M54 | null is taken for a lost answer | src/door/rpc-attempt.ts | 1 |
| M55 | any JSON is an answer | src/door/rpc-attempt.ts | 10 |
| M56 | the time limit is not set | src/door/rpc-attempt.ts | 3 |
| M57 | the deadline does not end a request | src/door/door.ts | 2 |
| M58 | the signal does not reach fetch | src/door/rpc-attempt.ts | 2 |
| M59 | the caller cannot end a request | src/door/rpc-attempt.ts | 2 |
| M60 | the status is not kept | src/door/rpc-attempt.ts | 3 |
| M61 | the code is not kept | src/door/rpc-attempt.ts | 8 |
| M62 | a status above 399 without JSON is a lost answer | src/door/rpc-attempt.ts | 8 |
| M63 | a refusal does not go out again | src/door/door.ts | 19 |
| M64 | the bytes change with each request | src/door/door.ts | 5 |
| M65 | a timer of the deadline stays | src/door/door.ts | 4 |
| M66 | a refused read says busy after an abort | src/door/door.ts | 5 |
| M67 | an aborted send does not say that it was not sent | src/door/door.ts | 3 |
| M68 | the refusal hides an earlier lost or refused answer | src/door/door.ts | 2 |
| M69 | a cancelled call is counted as lost | src/door/door.ts | 1 |
| M70 | without credit the call goes on | src/door/door.ts | 1 |
| M80 | mainnet has a default address | src/door/rpc.ts | 1 |
| M81 | other default values | src/door/rpc.ts | 14 |
| M82 | the configuration is not checked | src/door/rpc.ts | 5 |
| M83 | only finalized is taken | src/door/rpc.ts | 7 |
| M84 | the commitment does not reach the calls | src/door/rpc.ts | 1 |
| M85 | the door cannot be switched off | src/door/rpc.ts | 2 |
| M86 | no retry without the door | src/api/transport.ts | 11 |
| M87 | the address is not made short | src/door/rpc-attempt.ts | 7 |
| M88 | an unreadable address is given back | src/door/rpc-attempt.ts | 1 |
| M89 | the texts are not cleaned | src/door/rpc-attempt.ts | 1 |
| M90 | the cause is passed on as it is | src/door/rpc-attempt.ts | 1 |
| M91 | it writes to the console | src/door/rpc-attempt.ts | 1 |
| M92 | the user and the password are not sent | src/door/rpc-attempt.ts | 1 |
| M93 | the user and the password stay in the address | src/door/rpc-attempt.ts | 3 |
| M94 | no error proves that nothing was connected | src/door/rpc-attempt.ts | 6 |
| M95 | every error proves it | src/door/rpc-attempt.ts | 7 |
| M96 | one failed address of several is enough | src/door/rpc-attempt.ts | 2 |
| M97 | an empty list of addresses proves it | src/door/rpc-attempt.ts | 1 |
| M98 | the transport of the caller is not used | src/door/rpc.ts | 8 |
| M99 | Kit's own HTTP error is not known | src/door/rpc-attempt.ts | 1 |
| MA1 | the wait hangs on the transport alone | src/door/rpc-attempt.ts | 1 |
| MA2 | numbers are read as floats | src/door/rpc-attempt.ts | 1 |
| MB1 | only a status is needed to repeat | src/api/transport.ts | 4 |
| MB2 | the wait does not grow | src/api/transport.ts | 1 |
| MB3 | the budget is not kept | src/api/transport.ts | 2 |
| MB4 | the time of the caller is not looked at | src/api/transport.ts | 1 |
| MB5 | seconds are taken as milliseconds | src/api/transport.ts | 6 |
| MB6 | a huge number is not limited | src/api/transport.ts | 1 |
| MB7 | a date in the past gives less than 0 | src/api/transport.ts | 6 |
| MB8 | dates are not read | src/api/transport.ts | 8 |
| MB9 | any date that JavaScript knows is taken | src/api/transport.ts | 9 |
| MC1 | anything unreadable is 0 | src/api/transport.ts | 14 |
| MC2 | the budget has no upper end: equal is too much | src/api/transport.ts | 1 |
| MC3 | the number 0 is not read | src/api/transport.ts | 2 |
| MC4 | the first rest is too short | src/door/door-rest.ts | 6 |
| MC5 | getHealth is repeated like a read | src/door/door.ts | 1 |
| MC6 | a clear no is taken as busy | src/door/door.ts | 1 |
| MC7 | only confirmed is taken | src/door/rpc.ts | 1 |
| MC8 | the short address is always https | src/door/rpc-attempt.ts | 5 |

## The tests

### tests/api/transport.test.ts

| Test | Red with |
|---|---|
| T1/go/api/transport/TestRetryTransport_RoundTrip_RetryAfter seconds | MB5, M86 |
| T1/go/api/transport/TestRetryTransport_RoundTrip_RetryAfter zero | MC3, M86 |
| T1/go/api/transport/TestRetryTransport_RoundTrip_RetryAfter past date | MB7, MB8, M86 |
| T1/go/api/transport/TestRetryTransport_RoundTrip_RetryAfter absent | M86, MC1 |
| T1/go/api/transport/TestRetryTransport_RoundTrip_RetryAfter unparseable | M86, MC1 |
| T1/go/api/transport/TestRetryTransport_RoundTrip_RetryAfter negative | MB9, M86, MC1 |
| retryDelayMs doubles the wait and stops after five attempts | MB2, M86 |
| retryDelayMs another status | MB1 |
| retryDelayMs no status | MB1 |
| retryDelayMs all of the budget | MC2, M86 |
| retryDelayMs more than the budget | MB3 |
| retryDelayMs the caller has more time | M86 |
| retryDelayMs the caller has just that time | MB4 |
| T1/go/api/fuzz/FuzzParseRetryAfter "" is undefined | MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "0" is 0 | MC3 |
| T1/go/api/fuzz/FuzzParseRetryAfter "2" is 2000 | MB5 |
| T1/go/api/fuzz/FuzzParseRetryAfter "-1" is undefined | MB9, MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "+1" is undefined | MB9, MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "1.5" is undefined | MB9, MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter " 1" is undefined | MB9, MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "0x10" is undefined | MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "18446744073709551615" is 9223372036000 | MB6, MB5 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Fri, 31 Dec 1999 23:59:59 GMT" is 0 | MB7, MB8 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Tue, 14 Nov 2023 22:13:30 GMT" is 10000 | MB8 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Tuesday, 14-Nov-23 22:13:30 GMT" is 10000 | MB8 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Tue Nov 14 22:13:30 2023" is 10000 | MB8, MB9 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Sunday, 06-Nov-94 08:49:37 GMT" is 0 | MB7, MB8 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Sun Nov 6 08:49:37 1994" is 0 | MB7, MB8 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Mon, 01 Jan 0001 00:00:00 GMT" is 0 | MB7, MB8 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Thu, 31 Feb 2030 00:00:00 GMT" is undefined | MB9, MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Thu, 01 Foo 2030 00:00:00 GMT" is undefined | MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Thu, 01 Jan 2030 25:00:00 GMT" is undefined | MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "2030-01-01" is undefined | MB9, MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter "Tue, 14 Nov 2023 22:13:30 +0100" is undefined | MB9, MC1 |
| T1/go/api/fuzz/FuzzParseRetryAfter never gives less than 0 or something that is no number | MB7 |

### tests/door/door-limit.test.ts

| Test | Red with |
|---|---|
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 0 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 500 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 1000 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 1500 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 2000 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 2500 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 3000 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 3500 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 4000 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 4500 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 5000 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 5500 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 6000 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 6500 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 7000 ms | M21, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 7500 ms | M28, M20, M40 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 8000 ms | M28, M20, M40 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 8500 ms | M28, M20, M40 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 9000 ms | M28, M20, M40 |
| T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window) phase 9500 ms | M28, M20, M40 |
| T1/go/cli/door_limit_internal/TestDoor_TheSameBurstIsRefusedWithoutLimits is refused, so the test above can fail | M35, M42 |
| T1/go/cli/door_limit_internal/TestDoor_PaymentsGoFirst (T4/door-money-first) keeps places for payments and lets them pass waiting calls | M33, M22, M23 |
| T1/go/cli/door_limit_internal/TestDoor_AMethodAtItsLimitHoldsNobodyElse lets other methods pass twenty scans | M25, M24, M28 |
| T1/go/cli/door_limit_internal/TestDoor_QueueEndsWithTheCallersTime tells a payment that it never went out | M26, M28, M20 |
| T1/go/cli/door_limit_internal/TestDoor_QueueEndsWithTheCallersTime gives up after a minute without a deadline | M27, M20 |
| T1/go/cli/door_limit_internal/TestDoor_QueueEndsWithTheCallersTime ends a waiting getSlot when its caller stops | M66, M18, M28 |
| T1/go/cli/door_limit_internal/TestDoor_QueueEndsWithTheCallersTime ends a waiting sendTransaction when its caller stops | M67, M18, M28 |
| T1/go/cli/door_limit_internal/TestDoor_OnlyThePublicServersAreLimited https://api.devnet.solana.com: true | M30, M20 |
| T1/go/cli/door_limit_internal/TestDoor_OnlyThePublicServersAreLimited https://api.mainnet-beta.solana.com/: true | M30, M20 |
| T1/go/cli/door_limit_internal/TestDoor_OnlyThePublicServersAreLimited https://api.devnet.solana.com.example.org: false | M29 |
| T1/go/cli/door_limit_internal/TestDoor_OnlyThePublicServersAreLimited https://rpc.example.org/?api-key=devnet: false | M29 |
| T1/go/cli/door_limit_internal/TestDoor_OnlyThePublicServersAreLimited http://127.0.0.1:8899: false | M29 |
| T1/go/cli/door_limit_internal/TestDoor_OnlyThePublicServersAreLimited https://api.devnet.solana.com:443/some/path: true | M30, M20 |
| T1/go/cli/door_limit_internal/TestDoor_OnlyThePublicServersAreLimited never delays a private server | M35 |
| a server that begins to refuse while calls wait for their turn holds them until the rest is over, also when the limits would let them go | M31, M20 |
| a server that begins to refuse while calls wait for their turn the limits alone would let it go at that time | M20 |
| withLane and withDeadline T1/go/tx/lane/TestPaymentsUseTheMoneyLane: a payment of a background job is still a payment | M32 |
| withLane and withDeadline uses the lane normal when nobody says anything | M33, M22, M28 |
| withLane and withDeadline keeps the nearest deadline | M34 |

### tests/door/door-rest.test.ts

| Test | Red with |
|---|---|
| T1/go/cli/door_internal/TestDoor_CallersRestTogether lets one of twenty refused callers ask for all of them | M13, M01, M02 |
| T1/go/cli/door_internal/TestDoor_GivesUpAfterTheWaitBudget asks four times and gives the error of the server | M68, M02, MC4 |
| T1/go/cli/door_internal/TestDoor_RetryAfterIsKeptButNotForever asked for 0 ms, comes back after 1000 ms | MC4 |
| T1/go/cli/door_internal/TestDoor_RetryAfterIsKeptButNotForever asked for 5000 ms, comes back after 5000 ms | M03 |
| T1/go/cli/door_internal/TestDoor_RetryAfterIsKeptButNotForever asked for 86400000 ms, comes back after 60000 ms | M04, M03 |
| T1/go/cli/door_internal/TestDoor_NoWaitThatOutlastsTheCaller tells a caller with little time at once, and sends nothing for it | M05, MC4 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated read, 429 | M07, M63 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated send, 429 | M07, M63 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated read, busy inside a 200 | M41, M07, M63 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated send, busy inside a 200 | M06 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated send, server behind | M06 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated health, server behind | MC5 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated read, internal error | M09, M41 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated send, internal error | M08 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated read, a clear no | MC6 |
| T1/go/cli/door_internal/TestDoor_WhatIsRepeated unknown method, busy | M06 |
| T1/go/cli/door_internal/TestDoor_LostAnswer getSlot goes out 2 times | M09, M41 |
| T1/go/cli/door_internal/TestDoor_LostAnswer sendTransaction goes out 1 times | M08 |
| T1/go/cli/door_internal/TestDoor_LostSendAfterARefusalIsReportedAsLost gives the lost answer, because that send may land | M08, M07, M63 |
| T1/go/cli/door_internal/TestDoor_OutOfCredit ends the call at once and rests ten minutes | M70, M11, M10 |
| T1/go/cli/door_internal/TestDoor_ACancelledTryIsHandedOver lets another call take over from the one that gave up | M01, M12, M07 |
| T1/go/cli/door_internal/TestDoor_ATryWhoseDeadlinePassesIsHandedOver gives the try back when the deadline of its caller ends it | M16, M57, M13 |
| T1/go/cli/door_internal/TestDoor_CancelledWhileWaiting ends a read with the reason of the caller, not as a busy server | M66, M18, M07 |
| T1/go/cli/door_internal/TestDoor_CancelledWhileWaiting ends a send with the refusal, which proves that nothing was sent | M68, M18 |
| T1/go/cli/door_internal/TestDoor_CancelledWhileWaiting proves it also for a send that never went out | M67, M18 |
| T4/http-402-credit knows the words of a server that says it inside a 200 | M44, M10, M42 |
| T4/wall-clock-set-back waits as long as before when the clock is set back an hour | M16, MC4, M07 |
| T1/wait-random-part adds 0 to 20 % and never shortens | M14, M15 |
| T1/wait-random-part is part of each rest and of the pause before a lost read | M14, M15, M02 |
| a signal that has already fired sends no getSlot | M49, M66 |
| a signal that has already fired sends no sendTransaction | M67, M49 |
| a signal that has already fired does not keep the try after a rest for itself | M49, M06, M12 |
| T4/nothing-left-open leaves no timer: answered | M65 |
| T4/nothing-left-open leaves no timer: refused | M65 |
| T4/nothing-left-open leaves no timer: aborted | M17, M65 |
| T4/nothing-left-open leaves no timer: deadline | M65 |

### tests/door/door.test.ts

| Test | Red with |
|---|---|
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) answered | M42 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) a clear no | M61, M41, M52 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) busy inside a 200 (T4/rate-limit-inside… | M61, M41, M07 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) server behind (T4/server-behind) | M61, M41, M07 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) internal error | M09, M41, M40 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) web page | M09, M55, M41 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) bad gateway | M09, M41, M40 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) out of credit (T4/http-402-credit) | M43, M62, M52 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) refused to the end | M62, M07, M63 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) refused with a JSON body | M60, M07, M63 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) refused twice, then answered | M62, M07, M63 |
| T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire) connection cut | M09, M41, M40 |
| T1/go/cli/door/TestDoor_CountsEachCallOfABatch with the same ids | M47, M45, M46 |
| T1/go/cli/door/TestDoor_CountsEachCallOfABatch with ids that became text | M47, M45, M46 |
| T1/go/cli/door/TestDoor_CountsEachCallOfABatch T4/batch-refused-whole: one busy call sends the whole batch again | M45, M46, M64 |
| T1/go/cli/door/TestDoor_CountsEachCallOfABatch takes [] for a lost answer | M48, M55, M52 |
| T1/go/cli/door/TestDoor_CountsEachCallOfABatch takes {"jsonrpc":"2.0","id":"1","result":42} for a lost answer | M64, M55, M52 |
| T1/go/cli/door/TestDoor_ACallThatNeverLeftIsNotCounted with a signal that has already fired; door: true | M49, M66, M52 |
| T1/go/cli/door/TestDoor_ACallThatNeverLeftIsNotCounted with a signal that has already fired; door: false | M50, M66, M52 |
| T1/go/cli/door/TestDoor_OnePerAddress counts two clients of one address together, and another address apart | M51, M40, M52 |
| T1/go/cli/door/TestDoor_ARepeatedSendIsTheSameSignedBytes (T4/http-429-before-send, T4/retry-after) sends the same bytes a third time | M64, M62, M07 |
| T4/null-answer passes null on when the server says null | M54, M52 |
| T4/null-answer takes "null" for lost | M08, M55, M52 |
| T4/null-answer takes "{}" for lost | M53, M08, M55 |
| T4/null-answer takes "{\"jsonrpc\":\"2.0\",\"id\":\"1\"}" for lost | M53, M08, M55 |
| T4/null-answer takes "{\"error\":null}" for lost | M53, M08, M55 |
| T4/null-answer takes "[]" for lost | M08, M55, M52 |
| T4/null-answer takes "" for lost | M08, M55, M52 |
| T4/silent-server ends a send at the time limit when the server says nothing | M56, M52 |
| T4/silent-server ends a send at the time limit when the server stops in the middle of its answer | M56, M52 |
| T4/silent-server ends at the deadline of the caller, and T4/nothing-left-open: closes the connection | M57, M58, M59 |
| T4/silent-server ends when the caller stops, and closes the connection | M69, M58, M59 |
| the parts of an error an error inside 200 | M60, M61, M52 |
| the parts of an error a refusal with a body | M60, M61, M52 |
| the parts of an error a refusal without one | M62, M52 |

### tests/door/rpc.test.ts

| Test | Red with |
|---|---|
| T1/go/cli/rpc/TestDefaultRPCConfig devnet | M83, M81 |
| T1/go/cli/rpc/TestDefaultRPCConfig localnet | M83, M81 |
| T1/go/cli/rpc/TestDefaultRPCConfig has no address for mainnet, on purpose | M80, M81 |
| T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment processed: false | M82 |
| T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment confirmed: true | M83 |
| T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment finalized: true | MC7 |
| T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment refuses timeoutMs = 0 | M82, M83 |
| T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment refuses timeoutMs = null | M82, M83 |
| T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment refuses url = "not an address" | M82, M83 |
| T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment refuses wsUrl = "" | M82, M83 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_RetriesRateLimitWithoutTheDoor recovers after one 429 | MB1, M62, M86 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_RetriesRateLimitWithoutTheDoor gives up after the attempt cap | M85, M62, M86 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_RetriesRateLimitWithoutTheDoor repeats nothing else | M85, MB1, M81 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_RetriesRateLimitWithoutTheDoor gives the refusal at once when its wait is longer than the budget | MB3, MB5, M81 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_RetriesRateLimitWithoutTheDoor gives the refusal at once when its wait outlasts the caller | MB5, M81 |
| T1/go/cli/rpc/TestRedactURL_KeepsOnlySchemeAndHost %zz | M88 |
| T1/go/cli/rpc/TestRedactURL_KeepsOnlySchemeAndHost http://127.0.0.1:8899/ | MC8, M87 |
| T1/go/cli/rpc/TestRedactURL_KeepsOnlySchemeAndHost https://rpc.example.org/?api-key=SECRETQ | M87 |
| T1/go/cli/rpc/TestRedactURL_KeepsOnlySchemeAndHost https://SECRETUSER:SECRETPASS@x.example.org:8443/SECRETPATH/v1?api-key=SECRETQUERY&b=SECRET%20TWO#SECRETFRAG | M87 |
| T1/go/cli/rpc/TestRedactURL_KeepsOnlySchemeAndHost wss://api.devnet.solana.com | MC8 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_ErrorsNameOnlyTheEndpointHost (T1/redaction, T13/redaction) refused | M93, MC8, M94 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_ErrorsNameOnlyTheEndpointHost (T1/redaction, T13/redaction) status 500 | M93, MC8, M87 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_ErrorsNameOnlyTheEndpointHost (T1/redaction, T13/redaction) garbage body | MC8, M87, M55 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_ErrorsNameOnlyTheEndpointHost (T1/redaction, T13/redaction) hides an address that the server or the transport repeats | M90, M89, M87 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_ErrorsNameOnlyTheEndpointHost (T1/redaction, T13/redaction) writes nothing about it to the console | M91 |
| T1/go/cli/rpc/TestRPCConfig_NewClient_ErrorsNameOnlyTheEndpointHost (T1/redaction, T13/redaction) sends a user and a password as the header they stand for | M92, M93, M81 |
| a connection that was never made one address refused: Error: ECONNREFUSED | M94 |
| a connection that was never made name not found: Error: ENOTFOUND | M94 |
| a connection that was never made connect took too long: Error: UND_ERR_CONNECT_TIMEOUT | M94 |
| a connection that was never made every address failed: AggregateError | M94 |
| a connection that was never made one address failed later: AggregateError | M96, M95, M98 |
| a connection that was never made one address failed for no known reason: AggregateError | M96, M95, M98 |
| a connection that was never made no address at all: AggregateError | M97, M95, M98 |
| a connection that was never made cut while reading: Error: ECONNRESET | M95, M98 |
| a connection that was never made cut without a word: Error: UND_ERR_SOCKET | M95, M98 |
| a connection that was never made no cause: undefined | M95, M98 |
| a connection that was never made is known from the real error of fetch, and not when the server cut the connection | M94, M95 |
| T4/own-transport carries every call and the door still counts | M98, M81, M42 |
| T4/own-transport reads the HTTP status from Kit's own error, with its Retry-After | M99, M03, MB5 |
| T4/own-transport ends at the time limit also when it does not look at the signal | MA1, M56 |
| T4/own-transport turns a JSON-RPC error of its answer into an RpcError | M61, M98 |
| what goes over the wire keeps integers over 2^53 exact in both directions, and asks with the configured commitment | M84, MA2, M81 |

## Q22: API error, events, schema, both clients

Same method as above: one break at a time on a copy, and a control run without a failed test.
632 tests, 303 breaks; every test failed at least once, and every break was seen.

### The breaks of Q22

| Id | What was broken | File | Tests that failed |
|---|---|---|---|
| Q001 | a code is missing | src/api/error.ts | 5 |
| Q002 | a status is wrong | src/api/error.ts | 2 |
| Q003 | a code is spelled wrong | src/api/error.ts | 5 |
| Q004 | a code too many | src/api/error.ts | 3 |
| Q005 | the message of an error has no code | src/api/error.ts | 1 |
| Q006 | the finer codes are not restored | src/api/error.ts | 2 |
| Q007 | the finer code is restored from any code | src/api/error.ts | 1 |
| Q008 | every invalid_ticket is stale | src/api/error.ts | 4 |
| Q009 | a code of any form is taken | src/api/error.ts | 3 |
| Q010 | a code may have 63 letters only | src/api/error.ts | 1 |
| Q011 | the length of a code has no end | src/api/error.ts | 1 |
| Q012 | the length of a message is not looked at | src/api/error.ts | 2 |
| Q013 | a message of the longest size is refused | src/api/error.ts | 1 |
| Q014 | control characters are taken | src/api/error.ts | 2 |
| Q015 | broken JSON throws | src/api/error.ts | 3 |
| Q016 | a missing message is taken | src/api/error.ts | 1 |
| Q017 | an error that is no object throws | src/api/error.ts | 2 |
| Q018 | null throws | src/api/error.ts | 1 |
| Q019 | a number as code is turned to text | src/api/error.ts | 1 |
| Q020 | a busy chain has a code of its own | src/api/error.ts | 1 |
| Q021 | reserved data has a code of its own | src/api/error.ts | 1 |
| Q022 | a used-up ticket has a code of its own | src/api/error.ts | 1 |
| Q023 | the bound of a message differs from the public file | src/api/error.ts | 3 |
| Q024 | nodeapi has a new code | openapi/nodeapi.yaml | 2 |
| Q025 | nodeapi has another pattern for a message | openapi/nodeapi.yaml | 1 |
| Q026 | nodeapi names a server | openapi/nodeapi.yaml | 1 |
| Q027 | nodeapi has a new operation | openapi/nodeapi.yaml | 2 |
| Q028 | providerapi has a new code | openapi/providerapi.yaml | 2 |
| Q029 | providerapi has another pattern for a message | openapi/providerapi.yaml | 1 |
| Q030 | providerapi names a server | openapi/providerapi.yaml | 1 |
| Q031 | providerapi has a new operation | openapi/providerapi.yaml | 2 |
| Q032 | a line has no limit | src/api/event.ts | 3 |
| Q033 | the limit of a line is one too small | src/api/event.ts | 1 |
| Q034 | the limit of a line is 4 KiB | src/api/event.ts | 3 |
| Q035 | a rest without a line end has no limit | src/api/event.ts | 1 |
| Q036 | a whole line has no limit | src/api/event.ts | 1 |
| Q037 | an event has no limit | src/api/event.ts | 1 |
| Q038 | the size is never set back | src/api/event.ts | 21 |
| Q039 | CR stays | src/api/event.ts | 5 |
| Q040 | comments are left out | src/api/event.ts | 5 |
| Q041 | the space stays | src/api/event.ts | 18 |
| Q042 | all spaces go | src/api/event.ts | 2 |
| Q043 | the first name wins | src/api/event.ts | 1 |
| Q044 | the name is not read | src/api/event.ts | 10 |
| Q045 | the name is not set back | src/api/event.ts | 1 |
| Q046 | the data is not set back | src/api/event.ts | 8 |
| Q047 | only the last data line counts | src/api/event.ts | 4 |
| Q048 | data is joined with a space | src/api/event.ts | 4 |
| Q049 | a comment keeps its name | src/api/event.ts | 1 |
| Q050 | a frame without data is an event | src/api/event.ts | 1 |
| Q051 | an empty data line is no data | src/api/event.ts | 2 |
| Q052 | a cut-off stream ends quietly | src/api/event.ts | 4 |
| Q053 | a cut-off line ends quietly | src/api/event.ts | 1 |
| Q054 | a cut-off event ends quietly | src/api/event.ts | 3 |
| Q055 | the rest of a chunk is lost | src/api/event.ts | 9 |
| Q056 | a field without a colon is left out | src/api/event.ts | 1 |
| Q057 | the event name is not written | src/testing/event.ts | 4 |
| Q058 | data is written on one line | src/testing/event.ts | 2 |
| Q059 | a comment has one line end | src/testing/event.ts | 1 |
| Q060 | the length is not looked at | src/api/peer-url.ts | 1 |
| Q061 | the longest is refused | src/api/peer-url.ts | 1 |
| Q062 | every scheme is taken | src/api/peer-url.ts | 1 |
| Q063 | the scheme must be in small letters | src/api/peer-url.ts | 1 |
| Q064 | user info is not looked at | src/api/peer-url.ts | 1 |
| Q065 | a query is taken | src/api/peer-url.ts | 2 |
| Q066 | an empty query is taken | src/api/peer-url.ts | 1 |
| Q067 | a fragment is taken | src/api/peer-url.ts | 1 |
| Q068 | a path is taken | src/api/peer-url.ts | 1 |
| Q069 | a slash at the end is refused | src/api/peer-url.ts | 1 |
| Q070 | the host keeps its capitals | src/api/peer-url.ts | 1 |
| Q071 | any host is taken | src/api/peer-url.ts | 6 |
| Q072 | brackets hold anything | src/api/peer-url.ts | 2 |
| Q073 | brackets hold IPv4 | src/api/peer-url.ts | 1 |
| Q074 | another port is the usual one | src/api/peer-url.ts | 4 |
| Q075 | port 0 is taken | src/api/peer-url.ts | 5 |
| Q076 | the port has no end | src/api/peer-url.ts | 1 |
| Q077 | the largest port is refused | src/api/peer-url.ts | 1 |
| Q078 | an empty port is the usual one | src/api/peer-url.ts | 1 |
| Q079 | a port with a sign is taken | src/api/peer-url.ts | 2 |
| Q080 | the text is shown as it came | src/api/peer-url.ts | 1 |
| Q081 | IPv6 is written without brackets | src/api/peer-url.ts | 4 |
| Q082 | a text without a scheme is a host | src/api/peer-url.ts | 8 |
| Q083 | http is written | src/api/peer-url.ts | 8 |
| Q084 | nothing is private | src/api/public-addr.ts | 42 |
| Q085 | every address is private | src/api/public-addr.ts | 13 |
| Q086 | IPv4 inside IPv6 is not seen | src/api/public-addr.ts | 4 |
| Q087 | 0.0.0.0/8 is public | src/api/public-addr.ts | 2 |
| Q088 | 10.0.0.0/8 is public | src/api/public-addr.ts | 4 |
| Q089 | 100.64.0.0/10 is public | src/api/public-addr.ts | 1 |
| Q090 | 127.0.0.0/8 is public | src/api/public-addr.ts | 13 |
| Q091 | 169.254.0.0/16 is public | src/api/public-addr.ts | 3 |
| Q092 | 172.16.0.0/12 is public | src/api/public-addr.ts | 2 |
| Q093 | 192.0.0.0/24 is public | src/api/public-addr.ts | 1 |
| Q094 | 192.0.2.0/24 is public | src/api/public-addr.ts | 1 |
| Q095 | 192.168.0.0/16 is public | src/api/public-addr.ts | 1 |
| Q096 | 198.18.0.0/15 is public | src/api/public-addr.ts | 1 |
| Q097 | 198.51.100.0/24 is public | src/api/public-addr.ts | 1 |
| Q098 | 203.0.113.0/24 is public | src/api/public-addr.ts | 1 |
| Q099 | 224.0.0.0/4 is public | src/api/public-addr.ts | 1 |
| Q100 | 240.0.0.0/4 is public | src/api/public-addr.ts | 2 |
| Q101 | ::/128 is public | src/api/public-addr.ts | 1 |
| Q102 | ::1/128 is public | src/api/public-addr.ts | 2 |
| Q103 | 2001:db8::/32 is public | src/api/public-addr.ts | 1 |
| Q104 | fc00::/7 is public | src/api/public-addr.ts | 2 |
| Q105 | fe80::/10 is public | src/api/public-addr.ts | 1 |
| Q106 | ff00::/8 is public | src/api/public-addr.ts | 1 |
| Q107 | 100.64/10 is too wide | src/api/public-addr.ts | 2 |
| Q108 | 172.16/12 is too wide | src/api/public-addr.ts | 2 |
| Q109 | 198.18/15 is too wide | src/api/public-addr.ts | 1 |
| Q110 | 2001:db8::/32 is too wide | src/api/public-addr.ts | 1 |
| Q111 | a text that is no address is public | src/api/public-addr.ts | 1 |
| Q112 | a number of an IPv4 address has no end | src/api/public-addr.ts | 1 |
| Q113 | a leading zero is taken | src/api/public-addr.ts | 1 |
| Q114 | any number of IPv4 parts is taken | src/api/public-addr.ts | 2 |
| Q115 | a hexadecimal IPv4 part is taken | src/api/public-addr.ts | 1 |
| Q116 | two gaps are taken | src/api/public-addr.ts | 1 |
| Q117 | a gap may stand for nothing | src/api/public-addr.ts | 1 |
| Q118 | too few groups are filled up | src/api/public-addr.ts | 1 |
| Q119 | too many groups are taken | src/api/public-addr.ts | 1 |
| Q120 | a group has any length | src/api/public-addr.ts | 1 |
| Q121 | a group has any letter | src/api/public-addr.ts | 1 |
| Q122 | IPv4 may stand in front | src/api/public-addr.ts | 1 |
| Q123 | IPv4 at the end is not read | src/api/public-addr.ts | 3 |
| Q124 | the two bytes of a group are turned around | src/api/public-addr.ts | 5 |
| Q125 | a name may be empty or of any length | src/api/public-addr.ts | 1 |
| Q126 | the longest name is refused | src/api/public-addr.ts | 1 |
| Q127 | a label has 62 letters at most | src/api/public-addr.ts | 3 |
| Q128 | any label is taken | src/api/public-addr.ts | 11 |
| Q129 | a label of one letter is refused | src/api/public-addr.ts | 3 |
| Q130 | nothing is repeated | src/api/repeated.ts | 32 |
| Q131 | every name is repeated | src/api/repeated.ts | 134 |
| Q132 | the last repeated name is given | src/api/repeated.ts | 1 |
| Q133 | the names of all objects are one set | src/api/repeated.ts | 123 |
| Q134 | a name is compared as it is written | src/api/repeated.ts | 3 |
| Q135 | an escaped quote ends a text | src/api/repeated.ts | 3 |
| Q136 | the space around a value stays | src/api/repeated.ts | 10 |
| Q137 | only the last name of a path counts | src/api/repeated.ts | 2 |
| Q138 | the last value of an object is not seen | src/api/repeated.ts | 9 |
| Q139 | a value before a comma is not seen | src/api/repeated.ts | 11 |
| Q140 | a comma does not lead to a name | src/api/repeated.ts | 35 |
| Q141 | a repeated name is taken | src/api/schema.ts | 21 |
| Q142 | the error text is not cut | src/api/schema.ts | 1 |
| Q143 | the error text is cut one too early | src/api/schema.ts | 1 |
| Q144 | control characters are shown | src/api/schema.ts | 1 |
| Q145 | a byte order mark is dropped | src/api/schema.ts | 1 |
| Q146 | the error of the parser comes out | src/api/schema.ts | 45 |
| Q147 | a needed name may be missing | src/api/schema.ts | 22 |
| Q148 | a name of the prototype counts | src/api/schema.ts | 1 |
| Q149 | other letters are ignored | src/api/schema.ts | 6 |
| Q150 | other letters are always refused | src/api/schema.ts | 1 |
| Q151 | an unknown name is refused | src/api/schema.ts | 2 |
| Q152 | the largest number is not looked at | src/api/schema.ts | 5 |
| Q153 | the largest number is refused | src/api/schema.ts | 22 |
| Q154 | the smallest number is not looked at | src/api/schema.ts | 12 |
| Q155 | a fraction is cut | src/api/schema.ts | 3 |
| Q156 | integers are numbers | src/api/schema.ts | 24 |
| Q157 | integers are never numbers | src/api/schema.ts | 20 |
| Q158 | the range of a number is not looked at | src/api/schema.ts | 2 |
| Q159 | a number without a fraction is refused | src/api/schema.ts | 2 |
| Q160 | a text is taken as a number | src/api/schema.ts | 1 |
| Q161 | anything is a boolean | src/api/schema.ts | 1 |
| Q162 | a boolean is always true | src/api/schema.ts | 4 |
| Q163 | anything is a list | src/api/schema.ts | 1 |
| Q164 | a list may be too short | src/api/schema.ts | 2 |
| Q165 | a list may be too long | src/api/schema.ts | 3 |
| Q166 | items are not looked at | src/api/schema.ts | 9 |
| Q167 | the place of an item is not told | src/api/schema.ts | 1 |
| Q168 | the place of a value is not told | src/api/schema.ts | 38 |
| Q169 | names stay as on the wire | src/api/schema.ts | 31 |
| Q170 | a text may be too short | src/api/schema.ts | 1 |
| Q171 | a text may be too long | src/api/schema.ts | 5 |
| Q172 | the longest text is refused | src/api/schema.ts | 20 |
| Q173 | a pattern is not looked at | src/api/schema.ts | 6 |
| Q174 | a list of values is not looked at | src/api/schema.ts | 6 |
| Q175 | a number is taken as a text | src/api/schema.ts | 3 |
| Q176 | anything is an address | src/api/schema.ts | 1 |
| Q177 | bytes stay text | src/api/schema.ts | 18 |
| Q178 | any Base64 is taken | src/api/schema.ts | 3 |
| Q179 | a list is an object | src/api/schema.ts | 2 |
| Q180 | anything is an object | src/api/schema.ts | 19 |
| Q181 | any object may have any number of names | src/api/schema.ts | 1 |
| Q182 | the bytes are written anew | src/api/schema.ts | 1 |
| Q183 | missing bytes are an empty value | src/api/schema.ts | 1 |
| Q184 | a value is written with its own names | src/api/schema.ts | 21 |
| Q185 | names are written in camelCase | src/api/schema.ts | 21 |
| Q186 | undefined is written | src/api/schema.ts | 1 |
| Q187 | the items of a list are not turned | src/api/schema.ts | 2 |
| Q188 | bytes are written as a list | src/api/schema.ts | 6 |
| Q189 | the body has no limit | src/api/validated-transport.ts | 17 |
| Q190 | the longest body is refused | src/api/validated-transport.ts | 1 |
| Q191 | a stream that is left stays open | src/api/validated-transport.ts | 1 |
| Q192 | the media type is not looked at | src/api/validated-transport.ts | 2 |
| Q193 | the parameters of the media type count | src/api/validated-transport.ts | 1 |
| Q194 | the case of the media type counts | src/api/validated-transport.ts | 1 |
| Q195 | a redirect is an answer | src/api/validated-transport.ts | 18 |
| Q196 | a hidden redirect is an answer | src/api/validated-transport.ts | 1 |
| Q197 | nothing is a good JSON answer | src/api/validated-transport.ts | 1 |
| Q198 | every 2xx is good | src/api/validated-transport.ts | 2 |
| Q199 | nothing is no failure of its own | src/api/validated-transport.ts | 1 |
| Q200 | the form of an error is not checked | src/api/validated-transport.ts | 69 |
| Q201 | Retry-After may be missing | src/api/validated-transport.ts | 1 |
| Q202 | an answer to a call without one is taken | src/api/validated-transport.ts | 9 |
| Q203 | a refusal of a stream is taken | src/api/validated-transport.ts | 5 |
| Q204 | the media type of a stream is not looked at | src/api/validated-transport.ts | 1 |
| Q205 | a 429 is not repeated | src/api/validated-transport.ts | 7 |
| Q206 | a 503 is repeated | src/api/validated-transport.ts | 4 |
| Q207 | the attempts are not counted | src/api/validated-transport.ts | 1 |
| Q208 | the time that is left is not told | src/api/validated-transport.ts | 1 |
| Q209 | Retry-After is not read | src/api/validated-transport.ts | 3 |
| Q210 | one signature for all attempts | src/api/validated-transport.ts | 4 |
| Q211 | the signature is over the escaped path | src/api/validated-transport.ts | 1 |
| Q212 | the body is not signed | src/api/validated-transport.ts | 1 |
| Q213 | nothing is signed | src/api/validated-transport.ts | 5 |
| Q214 | the body has no media type | src/api/validated-transport.ts | 1 |
| Q215 | the time limit is not kept | src/api/validated-transport.ts | 3 |
| Q216 | the wait hangs on the transport alone | src/api/validated-transport.ts | 1 |
| Q217 | the caller cannot stop a call | src/api/validated-transport.ts | 5 |
| Q218 | a stopped caller is asked for a signature | src/api/validated-transport.ts | 2 |
| Q219 | the time limit ends a stream | src/api/validated-transport.ts | 1 |
| Q220 | the certificate is ignored | src/api/validated-transport.ts | 1 |
| Q221 | redirects are followed | src/api/validated-transport.ts | 6 |
| Q222 | the fingerprint is not told | src/api/validated-transport.ts | 21 |
| Q223 | a private address is taken | src/api/validated-transport.ts | 16 |
| Q224 | a private address is never taken | src/api/validated-transport.ts | 272 |
| Q225 | a private address is taken unless it is false | src/api/validated-transport.ts | 9 |
| Q226 | the host is read as it is written | src/api/validated-transport.ts | 5 |
| Q227 | the brackets stay | src/api/validated-transport.ts | 3 |
| Q228 | a name is refused | src/api/validated-transport.ts | 4 |
| Q229 | the transport of the caller is not used | src/api/validated-transport.ts | 170 |
| Q230 | the errors of the transport are wrapped | src/api/validated-transport.ts | 190 |
| Q231 | the call is not named | src/api/validated-transport.ts | 2 |
| Q232 | a comment is read | src/nodeapi/events.ts | 1 |
| Q233 | closed is not known | src/nodeapi/events.ts | 7 |
| Q234 | a voucher request is not known | src/nodeapi/events.ts | 10 |
| Q235 | an unknown event throws | src/nodeapi/events.ts | 1 |
| Q236 | closed is read as a voucher request | src/nodeapi/events.ts | 5 |
| Q237 | the api urls are not looked at | src/nodeapi/nodeapi.ts | 1 |
| Q238 | the subject is taken from the metadata | src/nodeapi/nodeapi.ts | 8 |
| Q239 | another permission is asked for | src/nodeapi/nodeapi.ts | 6 |
| Q240 | any owner is right | src/nodeapi/nodeapi.ts | 8 |
| Q241 | another domain | src/nodeapi/nodeapi.ts | 11 |
| Q242 | the payload is not checked against the schema | src/nodeapi/nodeapi.ts | 11 |
| Q243 | the window is not looked at | src/nodeapi/nodeapi.ts | 1 |
| Q244 | the clock is not that of the caller | src/nodeapi/nodeapi.ts | 3 |
| Q245 | the certificate is not named | src/nodeapi/nodeapi.ts | 2 |
| Q246 | grants are not looked at | src/nodeapi/nodeapi.ts | 6 |
| Q247 | the api urls are not looked at | src/providerapi/providerapi.ts | 1 |
| Q248 | the subject is taken from the metadata | src/providerapi/providerapi.ts | 7 |
| Q249 | another permission is asked for | src/providerapi/providerapi.ts | 5 |
| Q250 | any owner is right | src/providerapi/providerapi.ts | 7 |
| Q251 | another domain | src/providerapi/providerapi.ts | 9 |
| Q252 | the payload is not checked against the schema | src/providerapi/providerapi.ts | 9 |
| Q253 | the window is not looked at | src/providerapi/providerapi.ts | 1 |
| Q254 | the clock is not that of the caller | src/providerapi/providerapi.ts | 3 |
| Q255 | the certificate is not named | src/providerapi/providerapi.ts | 2 |
| Q256 | grants are not looked at | src/providerapi/providerapi.ts | 5 |
| Q257 | the domain of a node is taken | src/providerapi/providerapi.ts | 10 |
| Q258 | a reason is spelled wrong | src/nodeapi/nodeapi.ts | 1 |
| Q259 | closeSession asks another path | src/nodeapi/api.ts | 1 |
| Q260 | getChannel asks another path | src/nodeapi/api.ts | 1 |
| Q261 | getLease asks another path | src/nodeapi/api.ts | 1 |
| Q262 | getLeaseEvents asks another path | src/nodeapi/api.ts | 1 |
| Q263 | getSessionEvents asks another path | src/nodeapi/api.ts | 1 |
| Q264 | sendChannelVoucher asks another path | src/nodeapi/api.ts | 2 |
| Q265 | sendLeaseVoucher asks another path | src/nodeapi/api.ts | 1 |
| Q266 | getHealth asks another path | src/nodeapi/api.ts | 1 |
| Q267 | getMetadata asks another path | src/nodeapi/api.ts | 3 |
| Q268 | openSession asks another path | src/nodeapi/api.ts | 1 |
| Q269 | the smallest header is 4 | src/nodeapi/api.ts | 1 |
| Q270 | a reason is missing | src/nodeapi/api.ts | 1 |
| Q271 | getSession asks another path | src/nodeapi/api.ts | 1 |
| Q272 | getHealth asks another path | src/providerapi/api.ts | 1 |
| Q273 | getMetadata asks another path | src/providerapi/api.ts | 2 |
| Q274 | getNodes asks another path | src/providerapi/api.ts | 1 |
| Q275 | getPlanNodes asks another path | src/providerapi/api.ts | 1 |
| Q276 | issueTicket asks another path | src/providerapi/api.ts | 2 |
| Q277 | 4096 nodes are too many | src/providerapi/api.ts | 1 |
| Q278 | a stopped caller sends after the signature | src/api/validated-transport.ts | 1 |
| Q279 | the code of the server is not given | src/api/error.ts | 9 |
| Q280 | a lost stream ends quietly | src/api/validated-transport.ts | 1 |
| Q281 | an IPv4 address is none | src/api/public-addr.ts | 12 |
| Q282 | a text that is no address gives one | src/api/public-addr.ts | 22 |
| Q283 | a good name is refused | src/api/public-addr.ts | 28 |
| Q284 | an empty name is taken | src/api/public-addr.ts | 2 |
| Q285 | a good host is refused | src/api/peer-url.ts | 19 |
| Q286 | a text without a repeated name has one | src/api/repeated.ts | 11 |
| Q287 | any text is a public key | src/nodeapi/api.ts | 1 |
| Q288 | no text is a public key | src/nodeapi/api.ts | 9 |
| Q289 | any protocol is taken for OpenVPN | src/nodeapi/api.ts | 1 |
| Q290 | any text is a signature | src/nodeapi/api.ts | 2 |
| Q291 | any certificate is taken | src/api/node-transport.ts | 18 |
| Q292 | every certificate is refused | src/api/node-transport.ts | 2 |
| Q293 | a name may lead to a private address | src/api/peer-dialer.ts | 2 |
| Q294 | the public file has a new name in Consumption | openapi/nodeapi.yaml | 1 |
| Q295 | the public file has a new name in Ledger | openapi/nodeapi.yaml | 1 |
| Q296 | the public file has a new name in PeerRequest | openapi/nodeapi.yaml | 1 |
| Q297 | the public file has a new name in PeerResponse | openapi/nodeapi.yaml | 1 |
| Q298 | the public file has a new name in ServiceMetadata | openapi/nodeapi.yaml | 1 |
| Q299 | the public file has a new name in SignedMessage | openapi/nodeapi.yaml | 1 |
| Q300 | the public file has a new name in Terms | openapi/nodeapi.yaml | 1 |
| Q301 | the public file has a new name in Usage | openapi/nodeapi.yaml | 1 |
| Q302 | the public file has a new name in SignedMessage | openapi/providerapi.yaml | 1 |
| Q303 | nothing is refused | src/api/schema.ts | 34 |

### The tests of Q22

#### tests/api/error.test.ts

| Test | Red with |
|---|---|
| T1/go/api/error/TestCodes knows the codes, their status and their message | Q002, Q004, Q001 |
| T1/go/api/error/TestCodes shows the code and the message | Q005, Q002 |
| T1/go/api/error/TestCodes knows every code of nodeapi | Q024, Q001, Q003 |
| T1/go/api/error/TestCodes knows every code of providerapi | Q028, Q001, Q003 |
| T1/go/api/error/TestParseError known code | Q279 |
| T1/go/api/error/TestParseError unknown code | Q279 |
| T1/go/api/error/TestParseError finer code | Q006, Q008 |
| T1/go/api/error/TestParseError stale | Q006 |
| T1/go/api/error/TestParseError plain invalid_ticket | Q008, Q279 |
| T1/go/api/error/TestParseError the text with another code | Q007, Q279 |
| T1/go/api/error/TestParseError longest message | Q013, Q023 |
| T1/go/api/error/TestParseError longest code | Q010, Q279 |
| T1/go/api/error/TestParseError malformed code | Q009 |
| T1/go/api/error/TestParseError code too long | Q011, Q009 |
| T1/go/api/error/TestParseError code is a number | Q019 |
| T1/go/api/error/TestParseError long message | Q012 |
| T1/go/api/error/TestParseError control byte | Q014 |
| T1/go/api/error/TestParseError no message | Q016 |
| T1/go/api/error/TestParseError error is null | Q017 |
| T1/go/api/error/TestParseError error is a text | Q017 |
| T1/go/api/error/TestParseError null | Q018 |
| T1/go/api/error/TestParseError not json | Q015 |
| T1/go/api/error/TestParseError empty | Q015 |
| T1/go/api/fuzz/FuzzParseError gives a short text that can be shown, whatever the body is | Q012, Q014, Q009 |
| T1/go/api/error/TestParseError_PrepayBelowMinimum reads what a node writes | Q279 |
| errors that share a code CHAIN_BUSY keeps the code { code: 'rate_limited', …(2) } | Q279 |
| errors that share a code PLAN_DATA_RESERVED keeps the code { code: 'invalid_ticket', …(2) } | Q008, Q279 |
| errors that share a code TICKET_USED_UP keeps the code { code: 'invalid_ticket', …(2) } | Q008, Q279 |

#### tests/api/event.test.ts

| Test | Red with |
|---|---|
| T1/go/api/event/TestEncodeEvent compact json | Q057 |
| T1/go/api/event/TestEncodeEvent multiline | Q058, Q057 |
| T1/go/api/event/TestEncodeEvent empty | Q057 |
| T1/go/api/event/TestEventComment writes a comment | Q059 |
| T1/go/api/event/TestEventDecoder_Next gives the events in order, 1 bytes at a time | Q039, Q040, Q046 |
| T1/go/api/event/TestEventDecoder_Next gives the events in order, 2 bytes at a time | Q039, Q040, Q046 |
| T1/go/api/event/TestEventDecoder_Next gives the events in order, 7 bytes at a time | Q039, Q040, Q046 |
| T1/go/api/event/TestEventDecoder_Next gives the events in order, 4096 bytes at a time | Q039, Q040, Q046 |
| T1/go/api/event/TestEventDecoder_Next_Fields multiline | Q047, Q048, Q041 |
| T1/go/api/event/TestEventDecoder_Next_Fields crlf | Q047, Q048, Q039 |
| T1/go/api/event/TestEventDecoder_Next_Fields empty data | Q051, Q038 |
| T1/go/api/event/TestEventDecoder_Next_Fields named comment | Q049, Q040, Q038 |
| T1/go/api/event/TestEventDecoder_Next_Fields leading space | Q042, Q041, Q038 |
| T1/go/api/event/TestEventDecoder_Next_Fields ignored frames | Q038 |
| T1/go/api/event/TestEventDecoder_Next_Fields last name | Q043, Q044, Q041 |
| T1/go/api/event/TestEventDecoder_Next_Fields name without data | Q045, Q050, Q041 |
| T1/go/api/event/TestEventDecoder_Next_Fields bare data | Q056, Q047, Q048 |
| T1/go/api/event/TestEventDecoder_Next_LongData takes a line of 8 KiB | Q034, Q055, Q041 |
| T1/go/api/event/TestEventDecoder_Next_LongData takes a line of exactly 16 KiB with its end, and none that is longer | Q033, Q032, Q034 |
| T1/go/api/event/TestEventDecoder_Next_ReadError gives the error of the stream | Q280 |
| T1/go/api/event/TestEventDecoder_Next_RejectsOversizedBufferedLine refuses a line that came whole in one chunk | Q036, Q032 |
| T1/go/api/event/TestEventDecoder_Next_RejectsOversizedInput stops reading: line | Q035, Q032, Q055 |
| T1/go/api/event/TestEventDecoder_Next_RejectsOversizedInput stops reading: frame | Q037, Q055 |
| T1/go/api/event/TestEventDecoder_Next_RejectsOversizedInput counts each event on its own | Q034, Q055, Q038 |
| T1/go/api/event/TestEventDecoder_Next_Unterminated "data: incomplete" | Q053, Q052 |
| T1/go/api/event/TestEventDecoder_Next_Unterminated "data: incomplete\n" | Q054, Q052 |
| T1/go/api/event/TestEventDecoder_Next_Unterminated "event: closed\n" | Q054, Q052 |
| T1/go/api/event/TestEventDecoder_Next_Unterminated ": ping\n" | Q054, Q052 |
| T1/go/api/fuzz/FuzzEventDecoder reads back what was written, however it is cut | Q042, Q051, Q058 |
| decodeEvents closes the stream when the caller stops | Q041 |

#### tests/api/operations.test.ts

| Test | Red with |
|---|---|
| T6/nodeapi/closeSession ok | Q259, Q229, Q224 |
| T6/nodeapi/closeSession error-envelope | Q202, Q131, Q229 |
| T6/nodeapi/closeSession unknown-error-code | Q202, Q133, Q131 |
| T6/nodeapi/closeSession broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q202, Q147, Q200 |
| T6/nodeapi/closeSession broken-envelope: "{\"error\":\"internal\"}" | Q202, Q180, Q200 |
| T6/nodeapi/closeSession broken-envelope: "<html>" | Q202, Q146, Q200 |
| T6/nodeapi/closeSession broken-envelope: "" | Q202, Q146, Q200 |
| T6/nodeapi/closeSession too-large | Q202, Q189, Q229 |
| T6/nodeapi/closeSession duplicate-json-name | Q202, Q141, Q130 |
| T6/nodeapi/closeSession redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/closeSession wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/closeSession timeout | Q229, Q224 |
| T6/nodeapi/getChannel ok | Q260, Q131, Q229 |
| T6/nodeapi/getChannel error-envelope | Q133, Q131, Q229 |
| T6/nodeapi/getChannel unknown-error-code | Q133, Q131, Q229 |
| T6/nodeapi/getChannel broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/getChannel broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/getChannel broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/getChannel broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/getChannel too-large | Q189, Q229, Q230 |
| T6/nodeapi/getChannel duplicate-json-name | Q141, Q130, Q140 |
| T6/nodeapi/getChannel integer-above-2^53 | Q156, Q169, Q133 |
| T6/nodeapi/getChannel redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/getChannel wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/getChannel timeout | Q229, Q224 |
| T6/nodeapi/getHealth ok | Q266, Q133, Q131 |
| T6/nodeapi/getHealth error-envelope | Q133, Q131, Q229 |
| T6/nodeapi/getHealth unknown-error-code | Q133, Q131, Q229 |
| T6/nodeapi/getHealth broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/getHealth broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/getHealth broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/getHealth broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/getHealth too-large | Q189, Q229, Q230 |
| T6/nodeapi/getHealth duplicate-json-name | Q141, Q130, Q140 |
| T6/nodeapi/getHealth redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/getHealth wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/getHealth timeout | Q229, Q224 |
| T6/nodeapi/getLease ok | Q261, Q133, Q131 |
| T6/nodeapi/getLease error-envelope | Q133, Q131, Q229 |
| T6/nodeapi/getLease unknown-error-code | Q133, Q131, Q229 |
| T6/nodeapi/getLease broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/getLease broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/getLease broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/getLease broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/getLease too-large | Q189, Q229, Q230 |
| T6/nodeapi/getLease duplicate-json-name | Q141, Q130, Q140 |
| T6/nodeapi/getLease integer-above-2^53 | Q156, Q169, Q133 |
| T6/nodeapi/getLease redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/getLease wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/getLease timeout | Q229, Q224 |
| T6/nodeapi/getLeaseEvents ok | Q262, Q236, Q046 |
| T6/nodeapi/getLeaseEvents error-envelope | Q203, Q133, Q131 |
| T6/nodeapi/getLeaseEvents unknown-error-code | Q203, Q133, Q131 |
| T6/nodeapi/getLeaseEvents broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/getLeaseEvents broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/getLeaseEvents broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/getLeaseEvents broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/getLeaseEvents too-large | Q229, Q224 |
| T6/nodeapi/getLeaseEvents duplicate-json-name | Q044, Q234, Q041 |
| T6/nodeapi/getLeaseEvents integer-above-2^53 | Q236, Q046, Q044 |
| T6/nodeapi/getLeaseEvents redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/getLeaseEvents wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/getLeaseEvents timeout | Q229, Q224 |
| T6/nodeapi/getMetadata ok | Q267, Q139, Q172 |
| T6/nodeapi/getMetadata error-envelope | Q133, Q131, Q229 |
| T6/nodeapi/getMetadata unknown-error-code | Q133, Q131, Q229 |
| T6/nodeapi/getMetadata broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/getMetadata broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/getMetadata broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/getMetadata broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/getMetadata too-large | Q189, Q229, Q230 |
| T6/nodeapi/getMetadata duplicate-json-name | Q141, Q130, Q140 |
| T6/nodeapi/getMetadata integer-above-2^53 | Q139, Q172, Q168 |
| T6/nodeapi/getMetadata redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/getMetadata wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/getMetadata timeout | Q229, Q224 |
| T6/nodeapi/getSession ok | Q271, Q133, Q131 |
| T6/nodeapi/getSession error-envelope | Q133, Q131, Q229 |
| T6/nodeapi/getSession unknown-error-code | Q133, Q131, Q229 |
| T6/nodeapi/getSession broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/getSession broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/getSession broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/getSession broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/getSession too-large | Q189, Q229, Q230 |
| T6/nodeapi/getSession duplicate-json-name | Q141, Q130, Q140 |
| T6/nodeapi/getSession integer-above-2^53 | Q156, Q169, Q133 |
| T6/nodeapi/getSession redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/getSession wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/getSession timeout | Q229, Q224 |
| T6/nodeapi/getSessionEvents ok | Q263, Q236, Q046 |
| T6/nodeapi/getSessionEvents error-envelope | Q203, Q133, Q131 |
| T6/nodeapi/getSessionEvents unknown-error-code | Q203, Q133, Q131 |
| T6/nodeapi/getSessionEvents broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/getSessionEvents broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/getSessionEvents broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/getSessionEvents broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/getSessionEvents too-large | Q229, Q224 |
| T6/nodeapi/getSessionEvents duplicate-json-name | Q044, Q234, Q041 |
| T6/nodeapi/getSessionEvents integer-above-2^53 | Q236, Q046, Q044 |
| T6/nodeapi/getSessionEvents redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/getSessionEvents wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/getSessionEvents timeout | Q229, Q224 |
| T6/nodeapi/openSession ok | Q268, Q188, Q172 |
| T6/nodeapi/openSession error-envelope | Q133, Q131, Q229 |
| T6/nodeapi/openSession unknown-error-code | Q133, Q131, Q229 |
| T6/nodeapi/openSession broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/openSession broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/openSession broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/openSession broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/openSession too-large | Q189, Q229, Q230 |
| T6/nodeapi/openSession duplicate-json-name | Q141, Q130, Q140 |
| T6/nodeapi/openSession integer-above-2^53 | Q172, Q156, Q169 |
| T6/nodeapi/openSession redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/openSession wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/openSession timeout | Q229, Q224 |
| T6/nodeapi/sendChannelVoucher ok | Q264, Q188, Q133 |
| T6/nodeapi/sendChannelVoucher error-envelope | Q133, Q131, Q229 |
| T6/nodeapi/sendChannelVoucher unknown-error-code | Q133, Q131, Q229 |
| T6/nodeapi/sendChannelVoucher broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/sendChannelVoucher broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/sendChannelVoucher broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/sendChannelVoucher broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/sendChannelVoucher too-large | Q189, Q229, Q230 |
| T6/nodeapi/sendChannelVoucher duplicate-json-name | Q141, Q130, Q140 |
| T6/nodeapi/sendChannelVoucher integer-above-2^53 | Q156, Q169, Q133 |
| T6/nodeapi/sendChannelVoucher redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/sendChannelVoucher wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/sendChannelVoucher timeout | Q229, Q224 |
| T6/nodeapi/sendLeaseVoucher ok | Q265, Q188, Q133 |
| T6/nodeapi/sendLeaseVoucher error-envelope | Q133, Q131, Q229 |
| T6/nodeapi/sendLeaseVoucher unknown-error-code | Q133, Q131, Q229 |
| T6/nodeapi/sendLeaseVoucher broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q229 |
| T6/nodeapi/sendLeaseVoucher broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q229 |
| T6/nodeapi/sendLeaseVoucher broken-envelope: "<html>" | Q146, Q200, Q229 |
| T6/nodeapi/sendLeaseVoucher broken-envelope: "" | Q146, Q200, Q229 |
| T6/nodeapi/sendLeaseVoucher too-large | Q189, Q229, Q230 |
| T6/nodeapi/sendLeaseVoucher duplicate-json-name | Q141, Q130, Q140 |
| T6/nodeapi/sendLeaseVoucher integer-above-2^53 | Q156, Q169, Q133 |
| T6/nodeapi/sendLeaseVoucher redirect-refused | Q195, Q229, Q230 |
| T6/nodeapi/sendLeaseVoucher wrong-certificate | Q291, Q222, Q229 |
| T6/nodeapi/sendLeaseVoucher timeout | Q229, Q224 |
| has every operation of nodeapi | Q027 |
| T6/providerapi/getHealth ok | Q272, Q133, Q131 |
| T6/providerapi/getHealth error-envelope | Q133, Q131, Q230 |
| T6/providerapi/getHealth unknown-error-code | Q133, Q131, Q230 |
| T6/providerapi/getHealth broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q230 |
| T6/providerapi/getHealth broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q230 |
| T6/providerapi/getHealth broken-envelope: "<html>" | Q146, Q200, Q230 |
| T6/providerapi/getHealth broken-envelope: "" | Q146, Q200, Q230 |
| T6/providerapi/getHealth too-large | Q189, Q230, Q224 |
| T6/providerapi/getHealth duplicate-json-name | Q141, Q130, Q140 |
| T6/providerapi/getHealth redirect-refused | Q221, Q195, Q230 |
| T6/providerapi/getHealth wrong-certificate | Q291, Q222, Q229 |
| T6/providerapi/getHealth timeout | Q224 |
| T6/providerapi/getMetadata ok | Q273, Q139, Q172 |
| T6/providerapi/getMetadata error-envelope | Q133, Q131, Q230 |
| T6/providerapi/getMetadata unknown-error-code | Q133, Q131, Q230 |
| T6/providerapi/getMetadata broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q230 |
| T6/providerapi/getMetadata broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q230 |
| T6/providerapi/getMetadata broken-envelope: "<html>" | Q146, Q200, Q230 |
| T6/providerapi/getMetadata broken-envelope: "" | Q146, Q200, Q230 |
| T6/providerapi/getMetadata too-large | Q189, Q230, Q224 |
| T6/providerapi/getMetadata duplicate-json-name | Q141, Q130, Q140 |
| T6/providerapi/getMetadata integer-above-2^53 | Q139, Q172, Q168 |
| T6/providerapi/getMetadata redirect-refused | Q221, Q195, Q230 |
| T6/providerapi/getMetadata wrong-certificate | Q291, Q222, Q229 |
| T6/providerapi/getMetadata timeout | Q224 |
| T6/providerapi/getNodes ok | Q274, Q131, Q224 |
| T6/providerapi/getNodes error-envelope | Q133, Q131, Q230 |
| T6/providerapi/getNodes unknown-error-code | Q133, Q131, Q230 |
| T6/providerapi/getNodes broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q230 |
| T6/providerapi/getNodes broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q230 |
| T6/providerapi/getNodes broken-envelope: "<html>" | Q146, Q200, Q230 |
| T6/providerapi/getNodes broken-envelope: "" | Q146, Q200, Q230 |
| T6/providerapi/getNodes too-large | Q189, Q230, Q224 |
| T6/providerapi/getNodes duplicate-json-name | Q141, Q130, Q140 |
| T6/providerapi/getNodes integer-above-2^53 | Q166, Q156, Q169 |
| T6/providerapi/getNodes redirect-refused | Q221, Q195, Q230 |
| T6/providerapi/getNodes wrong-certificate | Q291, Q222, Q229 |
| T6/providerapi/getNodes timeout | Q224 |
| T6/providerapi/getPlanNodes ok | Q275, Q133, Q131 |
| T6/providerapi/getPlanNodes error-envelope | Q133, Q131, Q230 |
| T6/providerapi/getPlanNodes unknown-error-code | Q133, Q131, Q230 |
| T6/providerapi/getPlanNodes broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q230 |
| T6/providerapi/getPlanNodes broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q230 |
| T6/providerapi/getPlanNodes broken-envelope: "<html>" | Q146, Q200, Q230 |
| T6/providerapi/getPlanNodes broken-envelope: "" | Q146, Q200, Q230 |
| T6/providerapi/getPlanNodes too-large | Q189, Q230, Q224 |
| T6/providerapi/getPlanNodes duplicate-json-name | Q141, Q130, Q140 |
| T6/providerapi/getPlanNodes integer-above-2^53 | Q166, Q156, Q169 |
| T6/providerapi/getPlanNodes redirect-refused | Q221, Q195, Q230 |
| T6/providerapi/getPlanNodes wrong-certificate | Q291, Q222, Q229 |
| T6/providerapi/getPlanNodes timeout | Q224 |
| T6/providerapi/issueTicket ok | Q276, Q184, Q185 |
| T6/providerapi/issueTicket error-envelope | Q133, Q131, Q230 |
| T6/providerapi/issueTicket unknown-error-code | Q133, Q131, Q230 |
| T6/providerapi/issueTicket broken-envelope: "{\"error\":{\"code\":\"internal\"}}" | Q147, Q200, Q230 |
| T6/providerapi/issueTicket broken-envelope: "{\"error\":\"internal\"}" | Q180, Q200, Q230 |
| T6/providerapi/issueTicket broken-envelope: "<html>" | Q146, Q200, Q230 |
| T6/providerapi/issueTicket broken-envelope: "" | Q146, Q200, Q230 |
| T6/providerapi/issueTicket too-large | Q189, Q230, Q224 |
| T6/providerapi/issueTicket duplicate-json-name | Q141, Q130, Q140 |
| T6/providerapi/issueTicket integer-above-2^53 | Q156, Q169, Q133 |
| T6/providerapi/issueTicket redirect-refused | Q221, Q195, Q230 |
| T6/providerapi/issueTicket wrong-certificate | Q291, Q222, Q229 |
| T6/providerapi/issueTicket timeout | Q224 |
| has every operation of providerapi | Q031 |
| T1/go/nodeapi/nodeapi/TestRegisterRoutes_SignedAndUnsigned a pinned client signs every call, an insecure one signs none | Q213, Q133, Q131 |

#### tests/api/peer-url.test.ts

| Test | Red with |
|---|---|
| T1/go/api/peer_url/TestParsePeerURL takes: default port | Q074, Q285, Q283 |
| T1/go/api/peer_url/TestParsePeerURL takes: ipv4 | Q285 |
| T1/go/api/peer_url/TestParsePeerURL takes: ipv6 | Q285 |
| T1/go/api/peer_url/TestParsePeerURL takes: lowercased with port | Q070, Q285, Q283 |
| T1/go/api/peer_url/TestParsePeerURL takes: trailing slash | Q069, Q074, Q285 |
| T1/go/api/peer_url/TestParsePeerURL takes: scheme in capitals | Q063, Q074, Q285 |
| T1/go/api/peer_url/TestParsePeerURL takes: largest port | Q077, Q285, Q283 |
| T1/go/api/peer_url/TestParsePeerURL takes: longest | Q061, Q127, Q074 |
| T1/go/api/peer_url/TestParsePeerURL refuses: empty | Q082 |
| T1/go/api/peer_url/TestParsePeerURL refuses: missing scheme | Q082 |
| T1/go/api/peer_url/TestParsePeerURL refuses: scheme | Q062 |
| T1/go/api/peer_url/TestParsePeerURL refuses: user info | Q064 |
| T1/go/api/peer_url/TestParsePeerURL refuses: query | Q065 |
| T1/go/api/peer_url/TestParsePeerURL refuses: empty query | Q066, Q065 |
| T1/go/api/peer_url/TestParsePeerURL refuses: fragment | Q067 |
| T1/go/api/peer_url/TestParsePeerURL refuses: path | Q068 |
| T1/go/api/peer_url/TestParsePeerURL refuses: no host | Q284, Q071, Q285 |
| T1/go/api/peer_url/TestParsePeerURL refuses: host label | Q071, Q128, Q285 |
| T1/go/api/peer_url/TestParsePeerURL refuses: ipv6 zone | Q072, Q071, Q285 |
| T1/go/api/peer_url/TestParsePeerURL refuses: ipv6 without brackets | Q079, Q075, Q285 |
| T1/go/api/peer_url/TestParsePeerURL refuses: ipv4 in brackets | Q073, Q072, Q071 |
| T1/go/api/peer_url/TestParsePeerURL refuses: space | Q071, Q128, Q285 |
| T1/go/api/peer_url/TestParsePeerURL refuses: escape | Q071, Q128, Q285 |
| T1/go/api/peer_url/TestParsePeerURL refuses: empty port | Q078, Q285, Q283 |
| T1/go/api/peer_url/TestParsePeerURL refuses: port zero | Q075, Q285, Q283 |
| T1/go/api/peer_url/TestParsePeerURL refuses: port too large | Q076, Q285, Q283 |
| T1/go/api/peer_url/TestParsePeerURL refuses: port with a sign | Q079, Q075, Q285 |
| T1/go/api/peer_url/TestParsePeerURL refuses: raw too long | Q060 |
| T1/go/api/peer_url/TestParsePeerURL_QuotesInput shows no control characters | Q080 |
| T1/go/api/peer_url/TestPeerURL_Addr writes the host and the port | Q081 |
| T1/go/api/peer_url/TestPeerURL_String writes the address | Q081, Q083 |
| T1/go/api/fuzz/FuzzParsePeerURL gives an address that it takes again, or refuses with its own error | Q081, Q082, Q083 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: public ipv4 | Q281, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: public ipv4 second | Q281, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: public ipv6 | Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: ipv4-mapped public | Q281, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: before 100.64/10 | Q107, Q281, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: after 100.64/10 | Q107, Q281, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: before 172.16/12 | Q108, Q281, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: after 172.16/12 | Q108, Q281, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: after 198.18/15 | Q109, Q281, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr takes: after 2001:db8::/32 | Q110, Q124, Q085 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: loopback ipv4 | Q090, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: private 10/8 | Q088, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: private 172.16/12 | Q092, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: end of 172.16/12 | Q092, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: private 192.168/16 | Q095, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: link-local ipv4 | Q091, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: multicast ipv4 | Q099, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: unspecified ipv4 | Q087, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: 0/8 | Q087, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: cgnat 100.64/10 | Q089, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: 192.0.0/24 | Q093, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: test-net-1 | Q094, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: benchmark 198.18/15 | Q096, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: test-net-2 | Q097, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: test-net-3 | Q098, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: reserved 240/4 | Q100, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: broadcast | Q100, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: loopback ipv6 | Q102, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: unspecified ipv6 | Q101, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: link-local ipv6 | Q105, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: unique local fc00::/7 | Q104, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: unique local fd00:: | Q104, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: multicast ipv6 | Q106, Q124, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: documentation 2001:db8::/32 | Q103, Q084 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: ipv4-mapped private | Q123, Q086, Q088 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: ipv4-mapped private in hexadecimal | Q086, Q088, Q281 |
| T1/go/api/public_addr/TestValidatePublicAddr refuses: a name | Q111, Q282 |
| parseAddr 1.2.3.4 | Q281 |
| parseAddr 1:: | Q124 |
| parseAddr 1:2:3:4:5:6:7:8 | Q124 |
| parseAddr ::ffff:1.2.3.4 | Q123, Q281 |
| parseAddr 1:2:3:4:5:6:1.2.3.4 | Q123, Q124, Q281 |
| parseAddr is no address: "" | Q282 |
| parseAddr is no address: "1.2.3" | Q114, Q282 |
| parseAddr is no address: "1.2.3.4.5" | Q114, Q282 |
| parseAddr is no address: "1.2.3.256" | Q112, Q282 |
| parseAddr is no address: "01.2.3.4" | Q113, Q282 |
| parseAddr is no address: "0x1.2.3.4" | Q115, Q282 |
| parseAddr is no address: ":" | Q282 |
| parseAddr is no address: ":::" | Q282 |
| parseAddr is no address: "1::2::3" | Q116, Q282 |
| parseAddr is no address: "1:2:3:4:5:6:7" | Q118, Q282 |
| parseAddr is no address: "1:2:3:4:5:6:7:8:9" | Q119, Q282 |
| parseAddr is no address: "1:2:3:4::5:6:7:8" | Q117, Q282 |
| parseAddr is no address: "12345::" | Q120, Q282 |
| parseAddr is no address: "1.2.3.4::" | Q122, Q282 |
| parseAddr is no address: "::1%eth0" | Q282 |
| parseAddr is no address: "g::" | Q121, Q282 |
| validateHostname takes a | Q129, Q283 |
| validateHostname takes node.example | Q283 |
| validateHostname takes xn--bcher-kva.example | Q283 |
| validateHostname takes 1.example | Q129, Q283 |
| validateHostname takes aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa | Q127, Q283 |
| validateHostname takes aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa | Q126, Q127, Q283 |
| validateHostname refuses "" | Q284 |
| validateHostname refuses "." | Q128, Q283 |
| validateHostname refuses "a." | Q128, Q283 |
| validateHostname refuses "a..b" | Q128, Q283 |
| validateHostname refuses "-a" | Q128, Q283 |
| validateHostname refuses "a-" | Q128, Q283 |
| validateHostname refuses "a_b" | Q128, Q283 |
| validateHostname refuses "bücher.example" | Q128, Q283 |
| validateHostname refuses "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" | Q128, Q283 |
| validateHostname refuses "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" | Q125 |

#### tests/api/repeated.test.ts

| Test | Red with |
|---|---|
| T1/go/api/repeated_internal/TestRepeatedName {} | Q286 |
| T1/go/api/repeated_internal/TestRepeatedName [] | Q286 |
| T1/go/api/repeated_internal/TestRepeatedName null | Q286 |
| T1/go/api/repeated_internal/TestRepeatedName "a" | Q286 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":1,"b":2} | Q286, Q131 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":{"a":1},"b":{"a":1}} | Q286, Q133, Q131 |
| T1/go/api/repeated_internal/TestRepeatedName [{"a":1},{"a":1}] | Q286, Q133, Q131 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":"a","b":["a","a"],"c":"a"} | Q286, Q133, Q131 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":1,"a":2} | Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":1,"a":2,"b":1,"b":2} | Q132, Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":{"x":1},"a":{}} | Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"b":[{"c":[]},{"d":1,"d":null}]} | Q130, Q140, Q133 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":[1,{"b":2}],"c":3,"a":4} | Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":1,"\u0061":2} | Q134, Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":1,"A":2} | Q286, Q133, Q131 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":1,"a" | Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":1, | Q286, Q133, Q131 |
| T1/go/api/repeated_internal/TestRepeatedName { "a" : 1 , "a" : 2 } | Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"a\"b":1,"a\"b":2} | Q134, Q135, Q130 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":"\\","a":2} | Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"a":"x\",\"a\":1","b":2} | Q135, Q286, Q133 |
| T1/go/api/repeated_internal/TestRepeatedName {"ü":1,"ü":2} | Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"__proto__":1,"__proto__":2} | Q130, Q140 |
| T1/go/api/repeated_internal/TestRepeatedName {"":1,"":2} | Q130, Q140 |
| rawMember gives the value as it came | Q139 |
| rawMember gives the value without the space around it | Q136, Q139 |
| rawMember gives the value the last one | Q138, Q136, Q140 |
| rawMember gives the value empty | Q138 |
| rawMember gives the value with an array | Q138 |
| rawMember gives the value with signs in a text | Q135, Q138 |
| rawMember gives the value with other letters | Q138 |
| rawMember gives the value not that of an inner object | Q138, Q140 |
| rawMember gives the value by an escaped name | Q134, Q138 |
| rawMember follows a path | Q137, Q138, Q136 |
| rawMember gives undefined when there is none | Q137 |

#### tests/api/schema.test.ts

| Test | Red with |
|---|---|
| T1/go/api/validator/TestValidateJSON takes what fits, and leaves out a name that it does not know | Q151, Q133, Q131 |
| T1/go/api/validator/TestValidateJSON malformed | Q146 |
| T1/go/api/validator/TestValidateJSON empty | Q146 |
| T1/go/api/validator/TestValidateJSON huge value | Q171 |
| T1/go/api/validator/TestValidateJSON a byte order mark | Q145, Q146 |
| T1/go/api/validator/TestValidateJSON a number too large to write out | Q146 |
| T1/go/api/repeated/TestValidateJSON_RepeatedName refuses a name that is given twice, also one that it does not know | Q141, Q156, Q130 |
| decodeJson takes the largest u64 | Q153, Q156, Q133 |
| decodeJson takes an integer above 2^53 | Q156, Q133, Q131 |
| decodeJson takes a small integer as a number | Q157, Q153, Q133 |
| decodeJson takes a number | Q133, Q131 |
| decodeJson takes a number without a fraction | Q159, Q133, Q131 |
| decodeJson takes a boolean | Q162, Q133, Q131 |
| decodeJson takes a list | Q166, Q157, Q133 |
| decodeJson takes a text of the longest size | Q172, Q133, Q131 |
| decodeJson takes bytes | Q177, Q133, Q131 |
| decodeJson takes any object | Q133, Q131 |
| decodeJson takes the bytes of an object | Q182, Q138, Q168 |
| decodeJson refuses over u64 | Q152, Q168, Q133 |
| decodeJson refuses negative | Q154, Q168, Q133 |
| decodeJson refuses a fraction | Q155, Q168, Q133 |
| decodeJson refuses a number as text | Q155, Q168, Q133 |
| decodeJson refuses null | Q155, Q168, Q133 |
| decodeJson refuses too large a number | Q158, Q168, Q133 |
| decodeJson refuses too small a number | Q158, Q159, Q168 |
| decodeJson refuses a text for a number | Q160, Q168, Q133 |
| decodeJson refuses a text for a boolean | Q161, Q168, Q133 |
| decodeJson refuses an object for a list | Q163, Q168, Q133 |
| decodeJson refuses a wrong item | Q167, Q166, Q154 |
| decodeJson refuses too few items | Q164, Q168, Q133 |
| decodeJson refuses too many items | Q165, Q168, Q133 |
| decodeJson refuses too short | Q170, Q168, Q133 |
| decodeJson refuses too long | Q171, Q168, Q133 |
| decodeJson refuses off the pattern | Q173, Q133, Q131 |
| decodeJson refuses not in the list | Q174, Q133, Q131 |
| decodeJson refuses a number for a text | Q175, Q168, Q133 |
| decodeJson refuses no address | Q176, Q168, Q133 |
| decodeJson refuses no Base64 | Q178, Q177, Q168 |
| decodeJson refuses Base64 without its end | Q178, Q177, Q168 |
| decodeJson refuses Base64 with a space | Q178, Q177, Q168 |
| decodeJson refuses a list for any object | Q179, Q168, Q133 |
| decodeJson refuses too many names | Q181, Q168, Q133 |
| decodeJson refuses a list for an object | Q179, Q180, Q168 |
| decodeJson refuses null for an object | Q180, Q168, Q133 |
| decodeJson refuses an object without a name that it needs | Q147, Q133, Q131 |
| decodeJson refuses a known name in other letters, where only known names belong | Q150, Q149, Q157 |
| decodeJson takes no value from the prototype of an object | Q148, Q147 |
| decodeJson ends with its own error when the text is nested very deep | Q146 |
| decodeValue checks a value that is parsed already | Q154, Q157 |
| decodeValue cannot give the bytes of a value | Q183 |
| encodeJson writes the names and the forms of the wire, and nothing for undefined | Q187, Q188, Q184 |
| encodeJson leaves out bytes that are not given | Q186 |
| encodeJson is read back as it was | Q187, Q188, Q166 |
| boundErrorText keeps 256 characters that can be shown | Q142, Q143, Q144 |

#### tests/api/spec.test.ts

| Test | Red with |
|---|---|
| the public API file of nodeapi T1/go/nodeapi/nodeapi/TestGetSpec_DefaultErrorResponses | Q027 |
| the public API file of nodeapi T1/go/nodeapi/nodeapi/TestGetSpec_ErrorCodes | Q024, Q004, Q001 |
| the public API file of nodeapi T1/go/nodeapi/nodeapi/TestGetSpec_ErrorMessageBound | Q025, Q023 |
| the public API file of providerapi T1/go/providerapi/providerapi/TestGetSpec_DefaultErrorResponses | Q031 |
| the public API file of providerapi T1/go/providerapi/providerapi/TestGetSpec_ErrorCodes | Q028, Q004, Q001 |
| the public API file of providerapi T1/go/providerapi/providerapi/TestGetSpec_ErrorMessageBound | Q029, Q023 |

#### tests/api/validated-transport.test.ts

| Test | Red with |
|---|---|
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip valid json | Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip json with charset parameter | Q193, Q194, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip body of exactly max bytes | Q190, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip body off schema | Q175, Q230, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip redirect | Q221, Q195, Q230 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip redirect without a target | Q195, Q230, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip one byte over max bytes | Q189, Q230, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip no content | Q197, Q199, Q198 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip another good status | Q198, Q147, Q200 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip error message over max length | Q206, Q171, Q200 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip error that is not json | Q146, Q200, Q230 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip error page | Q230, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip event stream on json route | Q230, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip no content type | Q192, Q230, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip 429 without Retry-After | Q201, Q230, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip valid error body | Q206, Q230, Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip event stream over max bytes | Q224 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip event stream with error status | Q206, Q203, Q230 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip event stream json on event stream route | Q204, Q192, Q230 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip nothing on a route that gives nothing | Q202, Q147, Q200 |
| T1/go/api/validated_transport/TestValidatedTransport_RoundTrip_BoundsErrorText shows a short text without control characters | Q175, Q230, Q224 |
| ApiCaller stops reading at the limit | Q191, Q189, Q230 |
| ApiCaller repeats after a 429 and signs each attempt anew | Q211, Q212, Q214 |
| ApiCaller gives the refusal after five attempts | Q207, Q205, Q230 |
| ApiCaller does not wait longer than the time that is left | Q208, Q209, Q230 |
| ApiCaller repeats nothing else | Q206, Q230, Q224 |
| ApiCaller signs nothing without a signer | Q224 |
| ApiCaller ends after the time limit: no answer | Q231, Q215, Q224 |
| ApiCaller ends after the time limit: an answer that never ends | Q231, Q215, Q224 |
| ApiCaller ends after the time limit with a transport that does not look at the signal | Q216, Q215, Q224 |
| ApiCaller ends when the caller stops, also while it waits for the next attempt | Q209, Q217, Q205 |
| ApiCaller sends nothing more when the caller stops before the call, also with a transport that does not look | Q218, Q228, Q217 |
| ApiCaller sends nothing more when the caller stops during the signature, also with a transport that does not look | Q278, Q210, Q228 |
| ApiCaller sends nothing more when the caller stops before the next attempt, also with a transport that does not look | Q218, Q209, Q210 |
| ApiCaller leaves a stream open after the time limit, until the caller stops | Q219, Q217, Q224 |
| ApiCaller gives the error of the transport as it is | Q229, Q230, Q224 |
| ApiCaller does not send with fetch when a certificate must be checked | Q220, Q222, Q230 |
| ApiCaller refuses a redirect that a browser hides | Q196, Q229, Q230 |
| a server in a private network is refused before anything is sent: http://127.0.0.1:1 | Q225, Q090, Q223 |
| a server in a private network is refused before anything is sent: https://0177.0.0.1 | Q226, Q225, Q090 |
| a server in a private network is refused before anything is sent: https://2130706433 | Q226, Q225, Q090 |
| a server in a private network is refused before anything is sent: https://0x7f.1 | Q226, Q225, Q090 |
| a server in a private network is refused before anything is sent: https://[::1]:8443 | Q102, Q227, Q225 |
| a server in a private network is refused before anything is sent: https://[::ffff:127.0.0.1] | Q227, Q086, Q225 |
| a server in a private network is refused before anything is sent: https://169.254.169.254 | Q091, Q225, Q223 |
| a server in a private network is refused before anything is sent: https://10.0.0.1/ | Q088, Q225, Q223 |
| a server in a private network is refused before anything is sent: https://127.0.0.1. | Q226, Q225, Q090 |
| a server in a private network is not this: https://8.8.8.8:8443 | Q085 |
| a server in a private network is not this: https://[2606:4700::1111] | Q085 |
| a server in a private network is not this: https://134744072 | Q085 |
| a server in a private network is not this: https://node.example | Q228 |

#### tests/nodeapi/events.test.ts

| Test | Red with |
|---|---|
| T1/go/nodeapi/events/TestDecodeEvent closed | Q236, Q233 |
| T1/go/nodeapi/events/TestDecodeEvent voucher request | Q234, Q156, Q169 |
| T1/go/nodeapi/events/TestDecodeEvent refuses: closed case variant key | Q149, Q233 |
| T1/go/nodeapi/events/TestDecodeEvent refuses: closed unknown reason | Q174, Q233 |
| T1/go/nodeapi/events/TestDecodeEvent refuses: voucher request negative owed | Q234, Q154 |
| T1/go/nodeapi/events/TestDecodeEvent refuses: malformed json | Q233, Q146 |
| T1/go/nodeapi/events/TestDecodeEvent refuses: the data of another event | Q234, Q147 |
| T1/go/nodeapi/events/TestDecodeEvent unknown name | Q235 |
| T1/go/nodeapi/events/TestDecodeEvent comment | Q232 |
| T1/go/nodeapi/events/TestDecodeEvent_BoundsErrorText shows a short text without control characters | Q174, Q233 |
| T1/go/nodeapi/fuzz/FuzzDecodeEvent refuses closed {"reason":"idle","reason":"closed by operator"} | Q233, Q141 |
| T1/go/nodeapi/fuzz/FuzzDecodeEvent refuses closed null | Q233, Q180 |
| T1/go/nodeapi/fuzz/FuzzDecodeEvent refuses voucher_request {"consumption":{"owed_base_units":1e30}} | Q234 |
| T1/go/nodeapi/fuzz/FuzzDecodeEvent refuses voucher_request {"consumption":{"owed_base_units":1e30,"settled_base_units":0,"usage":{"rx_bytes":1,"seconds":2,"tx_bytes":3}},"ledger":{"basis":"per_gb","cumulative_base_units":0,"escrow_base_units":10,"opened_at":1,"price":5,"redeemed_base_units":0,"status":"open"}} | Q152, Q234 |
| T1/go/nodeapi/fuzz/FuzzDecodeEvent refuses a damaged event with its own error, or reads it | Q234, Q146 |

#### tests/nodeapi/nodeapi.test.ts

| Test | Red with |
|---|---|
| T1/go/nodeapi/nodeapi/TestDiscover valid | Q267, Q162, Q239 |
| T1/go/nodeapi/nodeapi/TestDiscover empty uri | Q082 |
| T1/go/nodeapi/nodeapi/TestDiscover uri without scheme | Q082 |
| T1/go/nodeapi/nodeapi/TestDiscover uri length over the uri field | Q082 |
| T1/go/nodeapi/nodeapi/TestDiscover invalid api url | Q237, Q075, Q239 |
| T1/go/nodeapi/nodeapi/TestDiscover case variant payload key | Q149, Q136, Q241 |
| T1/go/nodeapi/nodeapi/TestDiscover invalid metadata payload | Q136, Q241, Q242 |
| T1/go/nodeapi/nodeapi/TestDiscover takes a field of a newer node | Q151, Q162, Q239 |
| T1/go/nodeapi/nodeapi/TestDiscover asks nothing of a node in a private network: https://127.0.0.1:1 | Q090, Q223, Q084 |
| T1/go/nodeapi/nodeapi/TestDiscover asks nothing of a node in a private network: https://0177.0.0.1 | Q129, Q226, Q090 |
| T1/go/nodeapi/nodeapi/TestDiscover asks nothing of a node in a private network: https://[::ffff:127.0.0.1] | Q227, Q081, Q086 |
| T1/go/nodeapi/nodeapi/TestDiscover asks nothing of a node in a private network: https://169.254.169.254 | Q091, Q223, Q084 |
| T1/go/nodeapi/nodeapi/TestGetSpec_ClosedReasons has a constant for each reason | Q258, Q270 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: amneziawg obfuscation | Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: api info | Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: credential | Q172, Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: inbound info | Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: location | Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: open session | Q172, Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: openvpn protocol | Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: public key | Q288 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: settlement | Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: terms | Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: voucher | Q172, Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints takes: wireguard peer response | Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: amneziawg obfuscation low header | Q269, Q154, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: api info http url | Q173, Q166, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: api info no urls | Q164, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: api info short fingerprint | Q173, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: credential long ticket | Q171, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: hysteria2 short pin | Q173, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: inbound info unknown transport | Q174, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: location lowercase country | Q173, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: open session bad id | Q173, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: openvpn protocol | Q289, Q174, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: public key malformed | Q287, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: settlement heartbeat over | Q152, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: settlement heartbeat zero | Q154, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: terms price over int64 | Q152, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: voucher short signature | Q290, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_Constraints refuses: wireguard peer response low mtu | Q154, Q303 |
| T1/go/nodeapi/nodeapi/TestGetSpec_NoServers names no server | Q026 |
| T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties Consumption has the names of the public file | Q294 |
| T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties Ledger has the names of the public file | Q295 |
| T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties PeerRequest has the names of the public file | Q296 |
| T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties PeerResponse has the names of the public file | Q297 |
| T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties ServiceMetadata has the names of the public file | Q298 |
| T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties SignedMessage has the names of the public file | Q299 |
| T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties Terms has the names of the public file | Q300 |
| T1/go/nodeapi/nodeapi/TestGetSpec_SchemaProperties Usage has the names of the public file | Q301 |
| T1/go/nodeapi/fuzz/FuzzNodeAnswers OpenSessionResponse: a damaged answer is read or refused with its own error | Q172, Q146, Q133 |
| T1/go/nodeapi/fuzz/FuzzNodeAnswers Session: a damaged answer is read or refused with its own error | Q146, Q133, Q131 |
| T1/go/nodeapi/fuzz/FuzzNodeAnswers refuses: a negative time | Q303 |
| T1/go/nodeapi/fuzz/FuzzNodeAnswers refuses: no end | Q146 |
| T1/go/nodeapi/fuzz/FuzzNodeAnswers refuses: null | Q303 |
| T1/go/nodeapi/fuzz/FuzzNodeAnswers refuses: a name given twice | Q141, Q130, Q140 |
| T1/go/nodeapi/nodeapi/TestNewInsecureClient_RejectsInvalidResponse off schema | Q174, Q303, Q230 |
| T1/go/nodeapi/nodeapi/TestNewInsecureClient_RejectsInvalidResponse case variant key | Q149, Q303, Q230 |
| T1/go/nodeapi/nodeapi/TestNewInsecureClient_Retry asks again after a 429 | Q205, Q133, Q131 |
| T1/go/nodeapi/nodeapi/TestNewPinnedClient_FreshSignature sends the same voucher again with another signature, and names the certificate each time | Q245, Q264, Q290 |
| T1/go/nodeapi/nodeapi/TestNewPinnedClient_RejectsOversizedResponse an answer of 1048577 bytes | Q189, Q229, Q230 |
| T6/node-transport/nodeapi takes the certificate that the signed metadata names | Q292, Q239, Q246 |
| T6/node-transport/nodeapi sends nothing to a node with another certificate | Q245, Q267, Q239 |
| T6/node-transport/nodeapi asks nothing of a node in a private network, by its address or by its name | Q293, Q083, Q090 |
| T1/go/nodeapi/nodeapi/TestVerifyMetadata takes good metadata, and refuses it when a part is not as expected | Q244, Q162, Q239 |
| T1/go/nodeapi/nodeapi/TestVerifyMetadata refuses a payload that gives a name twice, although it is signed | Q241, Q242, Q141 |
| T1/go/nodeapi/nodeapi/TestVerifyMetadata_FutureAndOverlong future | Q244, Q238, Q240 |
| T1/go/nodeapi/nodeapi/TestVerifyMetadata_FutureAndOverlong overlong | Q243, Q244, Q238 |

#### tests/providerapi/providerapi.test.ts

| Test | Red with |
|---|---|
| T1/go/providerapi/providerapi/TestDiscover valid | Q277, Q249, Q256 |
| T1/go/providerapi/providerapi/TestDiscover empty uri | Q082 |
| T1/go/providerapi/providerapi/TestDiscover invalid api url | Q247, Q075, Q249 |
| T1/go/providerapi/providerapi/TestDiscover uri length over the uri field | Q082 |
| T1/go/providerapi/providerapi/TestDiscover case variant payload key | Q149, Q251, Q252 |
| T1/go/providerapi/providerapi/TestDiscover too many nodes | Q165, Q251, Q252 |
| T1/go/providerapi/providerapi/TestDiscover asks nothing of a provider in a private network | Q090, Q223, Q084 |
| T1/go/providerapi/providerapi/TestGetSpec_Constraints metadata nodes | Q165, Q184, Q185 |
| T1/go/providerapi/providerapi/TestGetSpec_Constraints negative metadata issued_at | Q154, Q184, Q185 |
| T1/go/providerapi/providerapi/TestGetSpec_Constraints ticket length | Q171, Q303 |
| T1/go/providerapi/providerapi/TestGetSpec_Constraints negative probed_at | Q154, Q303 |
| T1/go/providerapi/providerapi/TestGetSpec_NoServers names no server | Q030 |
| T1/go/providerapi/providerapi/TestGetSpec_SchemaProperties SignedMessage has the names of the public file | Q302 |
| T1/go/providerapi/fuzz/FuzzProviderAnswers IssueTicketResponse: a damaged answer is read or refused with its own error | Q153, Q146 |
| T1/go/providerapi/fuzz/FuzzProviderAnswers RosterNode: a damaged answer is read or refused with its own error | Q146 |
| T1/go/providerapi/fuzz/FuzzProviderAnswers refuses: a negative cap | Q154, Q303 |
| T1/go/providerapi/fuzz/FuzzProviderAnswers refuses: a cap over 64 bits | Q152, Q303 |
| T1/go/providerapi/fuzz/FuzzProviderAnswers refuses: a name given twice | Q141 |
| T1/go/providerapi/fuzz/FuzzProviderAnswers refuses: a negative time | Q303 |
| T1/go/providerapi/fuzz/FuzzProviderAnswers refuses: a name missing | Q147, Q303 |
| T1/go/providerapi/providerapi/TestNewPinnedClient_RejectsInvalidResponse off schema | Q166, Q154, Q303 |
| T1/go/providerapi/providerapi/TestNewPinnedClient_RejectsInvalidResponse case variant key | Q149, Q166, Q303 |
| T1/go/providerapi/providerapi/TestNewPinnedClient_Retry asks again after a 429, names the certificate and signs nothing | Q255, Q276, Q205 |
| T1/go/providerapi/providerapi/TestRegisterRoutes reads the nodes, and the refusal of a ticket | Q166, Q156, Q169 |
| T6/node-transport/providerapi takes the certificate that the signed metadata names | Q292, Q249, Q256 |
| T6/node-transport/providerapi sends nothing to a provider with another certificate | Q255, Q273, Q249 |
| T6/node-transport/providerapi asks nothing of a provider in a private network, by its address or by its name | Q293, Q083, Q090 |
| T1/go/providerapi/providerapi/TestVerifyMetadata takes good metadata, and refuses it when a part is not as expected | Q254, Q249, Q256 |
| T1/go/providerapi/providerapi/TestVerifyMetadata does not take what was signed as the metadata of a node | Q257 |
| T1/go/providerapi/providerapi/TestVerifyMetadata_FutureAndOverlong future | Q254, Q248, Q250 |
| T1/go/providerapi/providerapi/TestVerifyMetadata_FutureAndOverlong overlong | Q253, Q254, Q248 |

## Error texts as in Go

29 breaks of the steps that an error names, each with one test file, run with `tools/red-proof.sh`. Every break was seen, and
every broken source still parses. The run stops at the first failed test, so this shows that each break is seen, not
which tests see it.

Q230 above ("the errors of the transport are wrapped") no longer proves what it did: a signed call wraps them now, as in
Go, and the tests of the clients look for the cause. Its other rows were not run again. The row of
`RejectsOversizedResponse` has the new title of its test; its breaks were run with the old one.

| Id | What was broken | File | Seen by |
|---|---|---|---|
| W01 | every attempt is counted | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W02 | no attempt is counted | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W03 | signing is not named | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W04 | performing is not named | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W05 | performing is named without a signer | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W06 | a redirect without its place | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W07 | a hidden redirect shows its status | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W08 | too large without its place | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W09 | a wrong answer without its place | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W10 | the first error is lost | src/api/schema.ts | tests/api/validated-transport.test.ts |
| W11 | a broken stream comes out raw | src/api/validated-transport.ts | tests/api/event.test.ts |
| W12 | a broken body comes out raw | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| W13 | the event is not named | src/nodeapi/events.ts | tests/nodeapi/events.test.ts |
| W14 | the url of a node is counted from 1 | src/nodeapi/nodeapi.ts | tests/nodeapi/nodeapi.test.ts |
| W15 | the url of a provider is counted from 1 | src/providerapi/providerapi.ts | tests/providerapi/providerapi.test.ts |
| W16 | the signature step is not named | src/auth/auth.ts | tests/auth/auth.test.ts |
| W17 | the decoding step is not named | src/auth/auth.ts | tests/auth/auth.test.ts |
| W18 | the grant step is not named | src/auth/auth.ts | tests/auth/auth.test.ts |
| W19 | base64 is not named | src/auth/ticket.ts | tests/auth/ticket.test.ts |
| W20 | borsh is not named | src/auth/ticket.ts | tests/auth/ticket.test.ts |
| W21 | trailing bytes are not counted | src/auth/ticket.ts | tests/auth/ticket.test.ts |
| W22 | only a SyntaxError waits for the status | src/paymaster/client.ts | tests/paymaster/client.test.ts |
| W23 | the hint is lost when JSON is nested | src/paymaster/client.ts | tests/paymaster/kora.test.ts |
| W24 | no result is an empty one | src/paymaster/client.ts | tests/paymaster/client.test.ts |
| W25 | null is no result | src/paymaster/client.ts | tests/paymaster/client.test.ts |
| W26 | the transaction step is not named | src/paymaster/client.ts | tests/paymaster/client.test.ts |
| W27 | the request step is not named | src/paymaster/client.ts | tests/paymaster/client.test.ts |
| W28 | the source step is not named | src/paymaster/kora.ts | tests/paymaster/kora.test.ts |
| W29 | the destination step is not named | src/paymaster/kora.ts | tests/paymaster/kora.test.ts |
| S55 | a signer for whom everybody can sign is taken | src/auth/ed25519.ts | tests/auth/auth.test.ts |
| S56 | a signature with a point of small order is taken | src/auth/ed25519.ts | tests/auth/auth.test.ts |
| S57 | a weak voucher key passes | src/sdk/check.ts | tests/sdk/sdk.test.ts |

## Parts, tickets and the key file

Breaks of tests/red/{parts,tickets,key-on-disk}.txt, run with `tools/red-proof.sh`; the run stops at the first failed test.
Limits of the first list:

- messages: the round trip uses the same description for both ways, so a wrong type of a field in daemon_pb.ts would NOT
  be noticed there. That the file fits proto/daemon.proto is what generate-daemon.sh says.
- node-connections: the case "a call in flight ends well when idle connections are closed" has no break; it shows what
  Node and the server do, not our code.

| Id | What was broken | File | Seen by |
|---|---|---|---|
| R01 | a missing name is taken | src/api/schema.ts | tests/api/payloads.test.ts |
| R02 | a number under its smallest is taken | src/api/schema.ts | tests/api/payloads.test.ts |
| R03 | a number one over its largest is taken | src/api/schema.ts | tests/api/payloads.test.ts |
| R04 | a number that is no integer has no limits | src/api/schema.ts | tests/api/payloads.test.ts |
| R05 | a text one letter too long is taken | src/api/schema.ts | tests/api/payloads.test.ts |
| R06 | a text one letter too short is taken | src/api/schema.ts | tests/api/payloads.test.ts |
| R07 | the pattern of a text is not looked at | src/api/schema.ts | tests/api/payloads.test.ts |
| R08 | the list of allowed words is not looked at | src/api/schema.ts | tests/api/payloads.test.ts |
| R09 | a list one too long is taken | src/api/schema.ts | tests/api/payloads.test.ts |
| R10 | an empty list is taken where one item is needed | src/api/schema.ts | tests/api/payloads.test.ts |
| R11 | an object with too many names is taken | src/api/schema.ts | tests/api/payloads.test.ts |
| R12 | names are written as TypeScript has them | src/api/schema.ts | tests/api/payloads.test.ts |
| R13 | bytes are written as they are | src/api/schema.ts | tests/api/payloads.test.ts |
| R14 | the payload of a signed message is read, not kept | src/api/schema.ts | tests/api/payloads.test.ts |
| R15 | two fields of a message have one number | src/generated/daemon/daemon_pb.ts | tests/daemon/messages.test.ts |
| R16 | a schema stands for another message | src/generated/daemon/daemon_pb.ts | tests/daemon/messages.test.ts |
| R17 | the second address of a node is not tried | src/api/peer-dialer.ts | tests/api/node-connections.test.ts |
| R18 | a far address is given up after 250 ms | src/api/peer-dialer.ts | tests/api/node-connections.test.ts |
| R19 | a node gets the connection of the call before | src/api/node-transport.ts | tests/api/node-connections.test.ts |
| R20 | every call to the chain has a new connection | src/door/rpc-attempt.ts | tests/api/node-connections.test.ts |
| R21 | an export that no test uses | src/session/session.ts | tests/package/exports.test.ts |
| R22 | the admin gets the calls of a user | src/sdk/sdk.ts | tests/package/exports.test.ts |
| R23 | the client of a node has no class | src/nodeapi/nodeapi.ts | tests/package/exports.test.ts |
| R24 | the client of a provider has no class | src/providerapi/providerapi.ts | tests/package/exports.test.ts |
| R25 | the label of a send is lost | src/tx/errors.ts | tests/package/exports.test.ts |
| R26 | the reason of a check is lost | src/sdk/check.ts | tests/package/exports.test.ts |
| R27 | an empty answer has another name | src/tx/errors.ts | tests/package/exports.test.ts |
| R28 | a voucher has another length | src/voucher/voucher.ts | tests/package/exports.test.ts |
| R29 | a time before 1970 is cut the wrong way | src/auth/auth.ts | tests/package/exports.test.ts |
| R30 | the transfer of a fee has less room | src/paymaster/kora.ts | tests/package/exports.test.ts |
| R31 | the query is not sent | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| R32 | a query without a value is sent | src/api/validated-transport.ts | tests/nodeapi/nodeapi.test.ts |
| R33 | the query is signed with the path | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| R34 | the tickets are left out of the call | src/nodeapi/api.ts | tests/api/operations.test.ts |
| R35 | a node that does not tell what tickets used is refused | src/nodeapi/api.ts | tests/nodeapi/nodeapi.test.ts |
| R36 | what the tickets used is not read | src/nodeapi/api.ts | tests/api/operations.test.ts |
| R37 | more tickets than can be asked for are taken | src/nodeapi/api.ts | tests/nodeapi/nodeapi.test.ts |
| R38 | a ticket that is no hash is taken | src/nodeapi/api.ts | tests/nodeapi/nodeapi.test.ts |
| R39 | a use over 64 bits is taken | src/nodeapi/api.ts | tests/nodeapi/nodeapi.test.ts |
| R40 | NodeApi.releaseTickets asks at another path | src/nodeapi/api.ts | tests/api/operations.test.ts |
| R41 | the folder of a saved key is not synced | src/key/key.ts | tests/key/key-on-disk.test.ts |
| R42 | the folder of a new key is not synced | src/key/key.ts | tests/key/key-on-disk.test.ts |
| R43 | the file itself is not synced | src/key/key.ts | tests/key/key-on-disk.test.ts |
| R44 | a failed sync of the folder is not told | src/key/key.ts | tests/key/key-on-disk.test.ts |
| R45 | a file system without that sync is an error | src/key/key.ts | tests/key/key-on-disk.test.ts |
| R46 | a new key stays when its folder fails | src/key/key.ts | tests/key/key-on-disk.test.ts |
| R47 | a key is written over the old one in place | src/key/key.ts | tests/key/key-on-disk.test.ts |

## Standards

Breaks of tests/red/standards.txt and four of tests/red/fuzz.txt, run one test at a time with `tools/red-proof.sh`. The rows of T10, T12 and T14
were seen by `tsc` and `tools/lint-selftest.mjs`, and the one of package.json has no line in a list.

| Id | What was broken | File | Seen by |
|---|---|---|---|
| Y01 | an end before the send is not called unsent | src/tx/tx.ts | T4/abort-before-send |
| Y02 | giving up after the send is called expired | src/tx/confirm.ts | T4/abort-after-send |
| Y03 | no status is called expired | src/tx/confirm.ts | T1/go/tx/faults/TestSend_LostAnswerAndNoStatusIsIndeterminate |
| Y04 | another network passes the check of a send | src/tx/network.ts | T4/wrong-network |
| Y05 | a refused network is not asked again | src/tx/tx.ts | T4/wrong-network |
| Y06 | a failed question about the network passes | src/tx/network.ts | T4/network-check-fails |
| Y07 | a send does not ask for the network | src/tx/tx.ts | T1/go/tx/network/TestSender_ChecksTheNetworkOnceBeforeSigning |
| Y08 | every send asks for the network | src/tx/tx.ts | T1/go/tx/network/TestSender_ChecksTheNetworkOnceBeforeSigning |
| Y09 | a refusal of the simulation is not looked at | src/tx/prepare.ts | T1/go/tx/tx/TestSend_ReturnsProgramError |
| Y10 | a clear refusal is tried again | src/tx/tx.ts | T1/go/tx/faults/TestSend_ClearRefusalIsUnsent |
| Y11 | a clear refusal is followed | src/tx/tx.ts | T1/go/tx/faults/TestSend_ClearRefusalIsUnsent |
| Y12 | the compute limit has no margin | src/tx/prepare.ts | T1/go/tx/tx/TestSend_ConfirmsByPolling |
| Y13 | version 1 has no limits | src/tx/prepare.ts | T1/go/tx/tx/TestSend_ConfirmsByPolling |
| Y14 | a send takes version 0 | src/tx/tx.ts | T1/go/tx/tx/TestSend_ConfirmsByPolling |
| Y15 | version 0 has no limits | src/tx/prepare.ts | tests/tx/tx.test.ts |
| Y16 | the size is not looked at | src/tx/prepare.ts | T1/go/tx/tx/TestSend_TransactionByteBoundary |
| Y17 | the number of accounts is not looked at | src/tx/prepare.ts | T1/v1-65-accounts |
| Y18 | only the configured size counts | src/tx/prepare.ts | T1/go/tx/tx/TestSend_RejectsOversizedTransaction |
| Y19 | nothing is recorded | src/tx/tx.ts | T1/go/tx/inflight/TestSend_RecordsBeforeTheSend |
| Y20 | a failed record is passed over | src/tx/tx.ts | T1/go/tx/inflight/TestSend_FailedRecordSendsNothing |
| Y21 | the bytes go out once only | src/tx/confirm.ts | T1/go/tx/faults/TestSend_LostSendIsSentAgain |
| Y22 | a lost answer counts as a refusal | src/tx/tx.ts | T4/reset-on-send |
| Y23 | a rate limit inside a 200 counts as a refusal | src/tx/rpc-failure.ts | T4/rate-limit-inside-200 |
| Y24 | the text of a refusal means expired | src/tx/tx.ts | T1/go/tx/faults/TestSend_ErrorTextNeverMeansExpired |
| Y25 | nothing ever expires | src/tx/confirm.ts | T4/expired-with-proof |
| Y26 | the slot of the status is not compared | src/tx/confirm.ts | T4/expired-without-proof |
| Y27 | a transaction that is not confirmed yet counts as unknown | src/tx/confirm.ts | T1/go/tx/tx/TestSend_ExpiryNeedsProof |
| Y28 | a failed read of the status counts as unknown | src/tx/confirm.ts | T4/status-reads-fail-0-2-4-6-all |
| Y29 | a failed read of the status ends the wait | src/tx/confirm.ts | T1/go/tx/faults/TestSend_FailedStatusReadNeverEndsTheWait |
| Y30 | processed is enough | src/tx/confirm.ts | T1/go/tx/tx/TestSend_ProcessedFailureWaitsForConfirmed |
| Y31 | the status is read every half second | src/tx/confirm.ts | T1/go/tx/faults/TestSend_ReadsTheStatusOncePerSecond |
| Y32 | the status is read every four seconds | src/tx/confirm.ts | T1/go/tx/faults/TestSend_SeesAPaymentWithinASecond |
| Y33 | only the read of the height finds the end | src/tx/confirm.ts | T4/late-confirm |
| Y34 | a failed read of the fees stops the payment | src/tx/prepare.ts | T4/fee-read-fails |
| Y35 | the fees are read each time | src/tx/tx.ts | T4/fee-kept-60s |
| Y36 | a failure on the chain does not name its transaction | src/tx/confirm.ts | tests/tx/faults.test.ts |
| Y37 | two payments share one signature | src/tx/tx.ts | T4/two-equal-payments |
| Y38 | a sender with subscriptions does not ask | src/tx/confirm.ts | T1/go/tx/tx/TestSender_Send_ConfirmsByPollingWhenWSUnreachable |
| Y39 | a changed message is taken | src/tx/prepare.ts | T4/paymaster-changes-message |
| Y40 | a transaction without the signature of the paymaster is sent | src/tx/prepare.ts | tests/tx/paymaster.test.ts |
| Y41 | a 429 to a send is followed | src/tx/rpc-failure.ts | T1/go/tx/tx/TestSend_RateLimitedOnEveryAttemptIsUnsent |
| Y42 | only version 0 is read | src/tx/confirm.ts | T1/go/tx/tx/TestSend_UsesLandedLogs |
| Y43 | a clock that is off passes | src/sdk/check.ts | T4/check-before-channel |
| Y44 | a node that is not listed passes | src/sdk/check.ts | T4/check-before-channel |
| Y45 | a failed read of the status ends the wait | src/tx/confirm.ts | T1/go/tx/faults/TestSend_FailedStatusReadNeverEndsTheWait |
| Y46 | a failure on the chain does not name its transaction | src/tx/confirm.ts | T1/go/tx/tx/TestSend_FailedLandingRetainsEarlierIndeterminateAttempt |
| Y47 | one more package is needed at run time | package.json | T13/dependencies |
| Y48 | the end inside an event is not seen | src/api/event.ts | T9/fuzz-event-stream |
| Y49 | no name is repeated | src/api/repeated.ts | T9/fuzz-json |
| Y50 | a body that is no JSON throws | src/api/error.ts | T9/fuzz-api-error |
| Y51 | any status is taken for a value | src/api/validated-transport.ts | T9/fuzz-api-answer |
| Y52 | an amount may be a number | src/sdk/check.ts | T14/bigint-only |
| Y53 | a checked payment is no class of its own | src/sdk/check.ts | T14/unchecked-payment |
| Y54 | any text is a unit | src/session/session.ts | T14/wrong-unit |
| Y55 | the rule is gone | eslint.config.mjs | T12/no-airdrop-call |
| Y56 | the rule is gone | eslint.config.mjs | T12/no-browser-storage |
| Y57 | the rule is gone | eslint.config.mjs | T10/no-rent-number |

## Reads, logs, addresses and the answers of the chain server

Breaks of tests/red/{dialer,attempt,logs,reads,calls}.txt, run with `tools/red-proof.sh` on 2026-12-24.

| Id | What was broken | File | Seen by |
|---|---|---|---|
| Z01 | a caller who stopped still gets the next address | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z02 | the errors of the addresses stand on one line | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z03 | an error that nobody made is in the list | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z04 | an IPv6 address may go first | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z05 | the order of IPv4 and IPv6 is the one of the resolver | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z06 | a port where nobody listens is no error | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z07 | the system gives one address only | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z08 | the system gives no address | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z09 | only a zone of one letter is cut off | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z10 | a zone leaves something behind | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z11 | what is no address is not named | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z12 | a name without addresses is not named | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z13 | no addresses has no name of its own | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z14 | the error of the resolver is lost | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z15 | a refusal of the door has no name | src/door/rpc-error.ts | tests/door/door.test.ts |
| Z16 | a refusal has a cause that is not there | src/door/rpc-error.ts | tests/door/door.test.ts |
| Z17 | a lost answer has a cause that is not there | src/door/rpc-error.ts | tests/door/door.test.ts |
| Z18 | a user without a password is left in the address | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z19 | a password without a user is left in the address | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z20 | a request does not say that it is JSON | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z21 | the whole address is shown | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z22 | a key of 8 characters is shown | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z23 | every word of the address is a key | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z24 | each slash is hidden | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z25 | path and query are hidden one by one | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z26 | a refusal counts as a stop by the caller | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z27 | a timer stays | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z28 | a stop before the call is not seen | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z29 | the time limit is not named | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z30 | the chain of causes has no end | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z31 | the chain of causes is one longer | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z32 | only the text of an error is searched for the key | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z33 | the cause of a copy is lost | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z34 | a copy has a cause that is not there | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z35 | a batch is not named | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z36 | HTTP 400 is no refusal | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z37 | words that are no text are taken | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z38 | the cause is not told | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z39 | one address that failed is enough | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z40 | an empty list of addresses counts as not sent | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z41 | a connection that broke counts as not sent | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z42 | a slow connection counts as sent | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z43 | a call whose end is missing still runs | src/core/logs.ts | tests/core/logs.test.ts |
| Z44 | the depth of a call is one more | src/core/logs.ts | tests/core/logs.test.ts |
| Z45 | a call at depth 10 is not seen | src/core/logs.ts | tests/core/logs.test.ts |
| Z46 | a text after the depth is taken | src/core/logs.ts | tests/core/logs.test.ts |
| Z47 | a log text ends a call | src/core/logs.ts | tests/core/logs.test.ts |
| Z48 | a word that begins with success ends a call | src/core/logs.ts | tests/core/logs.test.ts |
| Z49 | any text is given to the parser | src/core/logs.ts | tests/core/logs.test.ts |
| Z50 | only the end of a text has to be Base64 | src/core/logs.ts | tests/core/logs.test.ts |
| Z51 | only the start of a text has to be Base64 | src/core/logs.ts | tests/core/logs.test.ts |
| Z52 | an event that the parser cannot read stops the others | src/core/logs.ts | tests/core/logs.test.ts |
| Z53 | a wrong address of a provider has no step | src/providerapi/providerapi.ts | tests/providerapi/providerapi.test.ts |
| Z54 | the provider that was asked is not named | src/providerapi/providerapi.ts | tests/providerapi/providerapi.test.ts |
| Z55 | bad metadata of a provider has no step | src/providerapi/providerapi.ts | tests/providerapi/providerapi.test.ts |
| Z56 | a provider is asked although the caller has stopped | src/providerapi/providerapi.ts | tests/providerapi/providerapi.test.ts |
| Z57 | one account is asked for in another encoding | src/core/fetch.ts | T4/reads-ask-base64 (tests/core/fetch.test.ts) |
| Z58 | many accounts are asked for in another encoding | src/core/fetch.ts | T4/reads-ask-base64 (tests/core/fetch.test.ts) |
| Z59 | a search asks for another encoding | src/core/fetch.ts | T4/reads-ask-base64 (tests/core/fetch.test.ts) |
| Z60 | a batch asks once for each 50 addresses | src/core/fetch.ts | T4/call-budget (tests/core/fetch.test.ts) |
| Z61 | one kind of account is another kind | src/program/client.ts | T10/finder-has-fetch (tests/program/client.test.ts) |
| Z62 | an account cannot be read by its address | src/core/fetch.ts | T10/finder-has-fetch (tests/program/client.test.ts) |
| Z63 | a search is repeated by a timer | src/core/fetch.ts | T10/finder-has-fetch (tests/program/client.test.ts) |
| Z64 | no compressed answer is asked for | src/door/rpc-attempt.ts | T8/compressed-answers (tests/door/rpc-attempt.test.ts) |
| Z65 | the blockhash is read before the simulation | src/tx/prepare.ts | T4/slow-simulation (tests/tx/calls.test.ts) |
| Z66 | the next read of the status does not wait | src/tx/confirm.ts | T4/status-reads-never-overlap (tests/tx/calls.test.ts) |
| Z67 | the next read of the height does not wait | src/tx/confirm.ts | T4/status-reads-never-overlap (tests/tx/calls.test.ts) |
| Z68 | a failed check of the network is kept | src/tx/tx.ts | T4/failed-check-asked-again (tests/tx/calls.test.ts) |
| Z69 | a failed read of the fees is kept | src/tx/tx.ts | T4/failed-check-asked-again (tests/tx/calls.test.ts) |
| Z70 | a payment is simulated twice | src/tx/prepare.ts | T4/call-budget (tests/tx/calls.test.ts) |
| Z71 | a waiting payment asks twice as often | src/tx/confirm.ts | T4/call-budget (tests/tx/calls.test.ts) |
| Z72 | the network is asked before each payment | src/tx/tx.ts | T4/call-budget (tests/tx/calls.test.ts) |

Breaks of tests/red/config.txt (names that a configuration does not know; circles of causes), 2026-12-24.

| Id | What was broken | File | Seen by |
|---|---|---|---|
| Z73 | a circle of causes has no end | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z74 | a circle of causes counts as never connected | src/door/rpc-attempt.ts | tests/door/rpc-attempt.test.ts |
| Z75 | an unknown name passes | src/validate/validate.ts | tests/tx/tx.test.ts tests/door/rpc.test.ts tests/paymaster/kora.test.ts |
| Z76 | a name of every object passes | src/validate/validate.ts | tests/tx/tx.test.ts |
| Z77 | the names of a sender are not looked at | src/tx/tx.ts | tests/tx/tx.test.ts |
| Z78 | the names are not looked at in the check of the server | src/door/rpc.ts | tests/door/rpc.test.ts |
| Z79 | the names are not looked at by a new client | src/door/rpc.ts | tests/door/rpc.test.ts |
| Z80 | the names of a paymaster are not looked at | src/paymaster/kora.ts | tests/paymaster/kora.test.ts |
| Z81 | a paymaster without a limit is taken | src/paymaster/kora.ts | tests/paymaster/kora.test.ts |
| Z82 | the options of a sender are not looked at | src/tx/tx.ts | tests/tx/tx.test.ts |
| Z83 | the options of a preview are not looked at | src/tx/tx.ts | tests/tx/tx.test.ts |
| Z84 | the options of a send are not looked at | src/tx/tx.ts | tests/tx/tx.test.ts |
| Z85 | the options of a client for calls are not looked at | src/door/rpc.ts | tests/door/rpc.test.ts |
| Z86 | the options of a client for reads are not looked at | src/program/client.ts | tests/program/client.test.ts |

Breaks of tests/red/gaps.txt (the files under 85 % of the mutation run), 2026-12-24.

| Id | What was broken | File | Seen by |
|---|---|---|---|
| Z87 | the errors of a list are not looked at | src/core/wrap-error.ts | tests/core/wrap-error.test.ts |
| Z88 | a circle of causes is followed without end | src/core/wrap-error.ts | tests/core/wrap-error.test.ts |
| Z89 | the cause of what is no error is looked at | src/core/wrap-error.ts | tests/core/wrap-error.test.ts |
| Z90 | a part of a new key stays when the disk is full | src/key/key.ts | tests/key/key-on-disk.test.ts |
| Z91 | two numbers in one value of a key are taken for 0 (the end) | src/key/key.ts | tests/key/key.test.ts |
| Z92 | two numbers in one value of a key are taken for 0 (the start) | src/key/key.ts | tests/key/key.test.ts |
| Z93 | the byte 255 is refused in a key | src/key/key.ts | tests/key/key.test.ts |
| Z94 | something after the list of a key is not seen | src/key/key.ts | tests/key/key.test.ts |
| Z95 | something before the list of a key is not seen | src/key/key.ts | tests/key/key.test.ts |
| Z96 | a stop while the connection is made secret does nothing | src/api/node-transport.ts | tests/api/node-transport.test.ts |
| Z97 | a stop leaves the connection open | src/api/node-transport.ts | tests/api/node-transport.test.ts |
| Z98 | the name of the server is not sent | src/api/node-transport.ts | tests/api/node-transport.test.ts |
| Z99 | an address keeps its brackets | src/api/node-transport.ts | tests/api/node-transport.test.ts |
| Z100 | no port means port 0 | src/api/node-transport.ts | tests/api/node-transport.test.ts |
| Z101 | June has another name | src/api/transport.ts | tests/api/transport.test.ts |
| Z102 | the year 69 is 2069 | src/api/transport.ts | tests/api/transport.test.ts |
| Z103 | something after a date is not seen | src/api/transport.ts | tests/api/transport.test.ts |
| Z104 | something before a date is not seen | src/api/transport.ts | tests/api/transport.test.ts |
| Z105 | a path below the base is lost | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z106 | the wanted forms are not named | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z107 | a call without a body names the form of one | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z108 | a refusal in any content type is taken | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z109 | a refusal with a name in other letters is taken | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z110 | any code is taken | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z111 | status 400 is a redirect | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z112 | status 300 is no redirect | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z113 | a redirect leaves its connection open | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z114 | a space after the content type is a fault | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z115 | the waits of a node call have no limit together | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z116 | a wait leaves its timer when the caller stops | src/api/validated-transport.ts | tests/api/validated-transport.test.ts |
| Z117 | the waits of a call outside the door have no limit together | src/door/door.ts | tests/door/door-rest.test.ts |
| Z118 | a call outside the door does not know its deadline | src/door/door.ts | tests/door/door-rest.test.ts |
| Z119 | a stop during a wait outside the door hides the refusal | src/door/door.ts | tests/door/door-rest.test.ts |
| Z120 | a deadline is counted as a stop of the caller | src/door/door.ts | tests/door/door-rest.test.ts |
| Z121 | a stop of the caller is counted as lost | src/door/door.ts | tests/door/door-rest.test.ts |
| Z122 | the code 429 is a clear no | src/door/door.ts | tests/door/door-rest.test.ts |
| Z123 | a failure without an error is taken for an answer | src/door/door.ts | tests/door/door-rest.test.ts |
| Z124 | a client without a pin is made for a node | src/nodeapi/nodeapi.ts | tests/nodeapi/nodeapi.test.ts |
| Z125 | a client without a pin is made for a provider | src/providerapi/providerapi.ts | tests/providerapi/providerapi.test.ts |
| Z126 | a pin in capital letters is taken | src/validate/validate.ts | tests/nodeapi/nodeapi.test.ts |
| Z127 | a pin that is too long is taken | src/validate/validate.ts | tests/nodeapi/nodeapi.test.ts |
| Z128 | the options of a daemon are not looked at | src/daemon/daemon.ts | tests/daemon/instance.test.ts |
| Z129 | the options of watch are not looked at | src/core/watch.ts | tests/core/logs.test.ts |
| Z130 | the options of streamEvents are not looked at | src/core/logs.ts | tests/core/logs.test.ts |
| Z131 | the options of a node transport are not looked at | src/api/peer-dialer.ts | tests/api/node-transport.test.ts |
| Z132 | the options of fetch are not looked at | src/core/fetch.ts | tests/core/fetch.test.ts |
| Z133 | the options of fetchBatch are not looked at | src/core/fetch.ts | tests/core/fetch.test.ts |
| Z134 | the options of fetchMaybeBatch are not looked at | src/core/fetch.ts | tests/core/fetch.test.ts |
| Z135 | the options of find are not looked at | src/core/fetch.ts | tests/core/fetch.test.ts |
| Z136 | the options of accountInfos are not looked at | src/program/client.ts | tests/program/client.test.ts |
| Z137 | a refusal of the door does not look unsent | src/door/rpc-error.ts | tests/door/door.test.ts |
| Z138 | findEndpoint takes a missing place for one without rights (public run 51750241695) | src/daemon/instance.ts | tests/daemon/instance.test.ts |
| Z139 | findEndpoint does not know the newer place (public run 51750241695) | src/daemon/instance.ts | tests/daemon/instance.test.ts |
