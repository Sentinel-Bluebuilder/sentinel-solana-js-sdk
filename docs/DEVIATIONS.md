# Where the JS SDK differs from the Go SDK on purpose

**Policy.** Bytes, signatures, addresses, error codes and every decision "was this payment sent?" are the same as in Go.
Elsewhere a difference is allowed only when it is safer, cheaper or needed by a standard, and has a row here with a test.
A difference without a row is a fault. Each row is also a finding to offer to the Go SDK.

| # | Go does | JS does | Reason | Test |
|---|---|---|---|---|
| D01 | `FetchBatch` sends all addresses in one call | splits at 100, the server's limit | a longer list is refused | T1 101 addresses, 2 calls, order kept |
| D02 | `FetchBatch` fails as a whole when one account is missing | `fetchBatch` as in Go; `fetchMaybeBatch` gives a null for each missing account | a closed account is normal in lists | T1 one missing of three |
| D03 | a failed priority-fee read ends the send | the send goes on with fee 0 | EFF:FEE-01; nothing is signed yet, so it is safe | T4 fee read fails, one payment lands |
| D04 | blockhash is read before the simulation | read again after it, just before signing | EFF:SEND-09; the simulation already replaces the blockhash | T4 slow simulation keeps the full lifetime |
| D05 | `FailedOnChainError` has no signature | it has one | the user must be able to look the transaction up | T4 `landed-and-failed` |
| D06 | no deadline over the whole send | optional `signal`; an abort after sending gives `IndeterminateError`, never "failed" | browsers and servers need it | T4 abort before and after sending |
| D07 | the account size filter runs after the answer | sent to the server when a filter place is free | smaller answers; EFF:READ-04 | T4 counts filters on the wire |
| D08 | waits have no random part | up to 20 % added, never shortened | many clients must not return at the same moment | T1 bounds |
| D09 | grant expiry is compared with the local clock | the caller may pass the chain's time; the local clock stays the default | EFF:NOT-MONEY-01, EFF:BUILD-07; user clocks are wrong | T1 clock one hour off |
| D10 | always a v1 transaction | v1 when every signer says it can sign v1, else v0 | EFF:BUILD-05; wallets may lag. A key file can always do v1 | T5 both versions |
| D11 | the RPC address has a default per network | devnet has one; mainnet must be given an address | EFF:M-2; the public mainnet address is not for apps | T1 mainnet without address is refused |
| D12 | the priority fee is read for every send | kept 60 s per set of written accounts; a failed read is not kept | EFF:FEE-01, EFF:CACHE-03 | T4 second send does not read again |
| D13 | two equal payments on one blockhash get the same signature and both count as paid | the sender sees the equal signature and signs the second on a newer blockhash | EFF:NOT-SEND-08; the payee got one payment | T4 two equal payments |
| D14 | reads name no smallest slot | optional `minContextSlot`; an answer from an older slot is an error | EFF:READ-06 | T4 server behind |
| D15 | no check of the 64-account limit of v1 | refused before signing, with a named error | EFF:BUILD-04 | T1 65 accounts |
| D16 | no finder for open channels | `findOpenChannels`: open ones with room, same node and same opening time of the node (a channel from before a reopening looks open but cannot pay), same voucher signer; a failed search is an error, never "none" | NET:MONEY-02, EFF:MONEY-04, EFF:MONEY-05, EFF:FEE-06 | T3 finder cases |
| D17 | dials every address of a host with the full time each | the same, set explicitly: Node by itself drops an address after 250 ms when another follows | NET:DIAL-01; without this JS would be worse than Go | T8 `node-several-addresses` |
| D18 | the raw part of a transaction error is Go's map text | the same content as JSON | Go's text form exists only in Go | T1 `unknown custom` |
| D19 | `core/errors.go` names the field that failed to decode | not ported | the generated decoders raise their own errors | none |
| D20 | network, program id and mint are fixed at build time | a `Network` object that the caller passes; no default, and one without program or token is refused | one JS package serves all networks | T1 `checkNetworkName`, T1 `validateNetwork` |
| D21 | accounts with equal rights keep the given order | Kit sorts them by address | the chain treats both the same; an own compiler would be a risk without a gain | T2 `priority fee above 2^53`: same meaning, other bytes |
| D22 | an optional writable account that is left out: its placeholder is writable | read-only | the placeholder is the program itself, which nobody can write | T3 open: both ways on the real program |
| D23 | `open_subscription` without a token program leaves it out | always names it | the program reads it only with a price; costs 233 units | same state and logs on the real program |
| D24 | `Send` exists without a sender | only `Sender.send` | one way to pay, always with the check of the network | none |
| D25 | the end of a send is any error in a chain | one of five classes that say what happened to the money; `RetryFailedError` is new | JS has no `errors.Is`; a wrapped class would be missed | T4 `a preparation that fails after an expired try` |
| D26 | `processed` is refused by the configuration only | the type does not have it either | nothing may be decided on it | T14 |
| D27 | a failed read of the failed transaction is joined to the error | it is logged | the error keeps one cause | T4 `names a landed error without logs` |
| D28 | a paymaster without a price type is not free, and is asked for a quote | an error | a broken answer decides nothing about money | T4/paymaster-price-missing |
| D29 | an empty fee token means the token of the program | `feeToken` and `maxFeeBaseUnits` are required | the caller says which token and how much; 0 is still no limit, as in Go | T14 |
| D30 | 9 connections per host, idle connections closed, a time limit for the websocket handshake | none of them | `fetch` and Kit do not offer them | none |
| D31 | an answer with unknown JSON fields is refused | accepted | a server may add a field | T4 door |
| D32 | an answer with neither result nor error is `null` | lost | nobody knows what it means | T4 door |
| D33 | API types have Go names and tags | camelCase in TS, the wire names stay | JS habit; the mapping is generated | T6 |
| D34 | `Discover` and `DiscoverWithGrants` | one `discover` with optional grants | one way to do it | T6 discover |
| D35 | a time limit per HTTP client, which also ends a running stream | one limit for a call with its repeats; for a stream until it begins | a live stream has no natural end | T6 streams |
| D36 | the error of a repeat says "attempt N" | it does not | `ApiError` keeps its class | T6 errors |
| D37 | a response object with one field per status | the value, or `ApiError` is thrown | JS habit | T6 |
| D38 | a private address is refused when dialling | an IP literal is refused before sending; a name only by the dialer (Q23) | `fetch` does not show the address | T6 private address |
| D39 | `ParseEvents` takes every "Program data" line of a transaction | only what was written while the given program ran | another program can write the same bytes and fake an event; to be reported upstream | T1/events-of-another-program |
| D40 | a lost subscription closes the channel without a word | an error | a missed event must not look like "nothing happened" | T4/event-stream-lost |
| D41 | an event that is known but cannot be read is skipped | an error | it means that the SDK is too old | T1/generated-event-parser |
| D42 | `ParseProgramError` reads the first number in the logs | not ported; `txError` and `programError` do it | it would take the error of another program for ours | T1 tx-error |
| D43 | the caller builds every instruction by hand and pays | `sdk/` fills in mint, vault, token account, rent recipient; opening takes only what a check gives | nobody pays before the free checks (EFF:BUILD-07, NET:MONEY-02, 03) | T4/check-*, T14/unchecked-payment |
| D44 | `open_subscription` of a free plan names the token accounts | left out | an owner who never had tokens has none, and the program would refuse | T3/check-agrees/subscription |
| D45 | `instance` also names service, group, env file, log and interface | only tag, role, endpoint, state folder, list | an app that controls a daemon needs no more; the rest is for the installer | T1/go/daemon/instance/* |
| D46 | the daemon interface of our rebuild has `warning`, `replaces`, `chain_started_unix`, `replaced_by` | the public interface, without them | they are not public yet; new fields break nobody and come with the daemon's first release | T7/surface |
| D47 | no instruction that makes a token account; only its address is computed | `createTokenAccount`, the idempotent form | the program refuses to pay a receiver without one (EFF:BUILD-06) | T3/receiver-without-token-account |
| D48 | rent is not asked for | `rentOf(space)` asks the chain | no rent number in the source (EFF:FEE-02) | T3/rent-from-chain |
| D49 | no preview of the cost | `Sender.preview` simulates and gives the fee and the change of each account | a user sees the cost before signing (EFF:FEE-04); it signs and sends nothing, and gives an error when the server has no balances | T3/cost-preview |
| D51 | the daemon picks the price that belongs to the basis (`terms` in its client) | `session.termsOf(basis, prices)` in the SDK | an app without the daemon has to do it too, and a price with the wrong basis is refused | T1/go/session/termsOf, T14/wrong-unit |
| D52 | validated_transport.go: every answer up to 1 MiB is read | errors up to 16 KiB, good answers of a node up to 256 KiB, a provider as in Go | reading 1 MB of small numbers takes the JSON reader about 1.6 s, and a peer could hold up the caller with it; no honest answer comes near these sizes. A provider can list up to 4096 nodes |
| D53 | transport.go: a wait that is cut short says "waiting D to retry: " | the reason of the caller comes out as it is, and a time limit as `ApiTimeoutError` with the name of the call | an app compares the reason it gave; the length of the wait helps nobody | T1/go/api/validated_transport `ends when the caller stops, also while it waits for the next attempt` |
| D54 | ticket.go: only trailing bytes are `ErrInvalidEncoding`; bad Base64 and too few bytes are errors without a value of their own | all three are `InvalidEncodingError`; the text names the step as Go does | whoever reads a ticket needs one answer: it is not a ticket | T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes |
| D50 | Go pins the certificate inside its TLS setup and keeps connections | `node-transport` makes one connection per request and checks the certificate before it sends | `fetch` cannot check a fingerprint; one connection per call keeps it small | T6/node-transport, T6/live-session |

## Kept like Go although a standard says otherwise

| # | Standard | Kept | Reason |
|---|---|---|---|
| K01 | EFF:SEND-03 counts -32002 as "not passed on" | not proof | Go says "already been processed" arrives with the same code, so the payment may have landed |
| K02 | EFF:SEND-07: one status call for several payments | one status call per payment | simpler, and a failed read then touches one payment only; the door keeps the total under the limit |
| K03 | EFF:CACHE-01, EFF:READ-02: share equal reads and merge reads in one tick | not in the SDK | it stays small; the app decides what may be shared. The batch reads exist |
| K04 | EFF:FEE-01: cap per compute unit | cap on the whole fee | the cap a user understands, and it bounds the cost of one payment |
| K05 | EFF:NOT-RPC-04: never match error text | two codes are restored by exact text | the server sends them under another code; there is no other sign |
| K06 | NET:NET-ERRORS-02: use the proxy of the system | documented: Node's fetch does not; the caller can pass its own transport | no extra dependency |
| K07 | EFF:RPC-07, NET:LEAK-08, NET:NET-CHAIN-04: close old connections | not for the chain server | the connections to the chain server are those of the runtime's fetch and cannot be closed by us; a caller who needs that gives a transport of its own |
| K08 | EFF:RPC-10: measure the use of the server in credits | counted by method | calls are counted by method, not in credits: the price of a call differs by provider |
| K09 | EFF:READ-04: read only the part that is needed | whole accounts | accounts are read whole: they are small, and a slice could not be checked |
| K10 | NET:DIAL-04: ask again after paying, on the same session | the docs of nodeapi say how; no helper | the Go library has none either, its client program does it; nothing is paid twice by an error with a code of its own |
| K11 | NET:NODE-08: compare the version of the program before a payment | program id, mint, size and discriminator are compared | the program has no field for a version |
| D55 | auth.go, voucher.go: `ed25519.Verify` takes a signer or an R of small order | refused | Node 24.24 refuses them, 24.14 does not: the answer must not depend on the runtime; for such a signer everybody can sign, and the program refuses it as a voucher key too | T2/ed25519-strictness |
| D56 | key.go: `Create` syncs neither the new file nor its folder | `create` syncs both, as `save` does; when the folder fails, the file is taken away again | a new key that a power cut takes away is lost with all that was sent to it | T1/go/diskfile/diskfile/TestSyncDir |
| D57 | tx.go: a signer cannot change the message | a wallet can; when the signed bytes hold another blockhash than ours, the payment never counts as expired, whatever height the wallet names | the height of our blockhash proves nothing about another one, and a new try would pay twice | T4/wallet-changes-the-message |
| D70 | tx.go: a failure of the paymaster while it signs counts as unsent, and the signer pays instead | from the moment that the paymaster gets the transaction with the signature of the user, nothing counts as unsent: no fallback, the outcome is unclear, a refused send is followed until it expires; only a `NotHandedOverError` that `sign` itself throws is an exception | the paymaster could have sent it, and the user would pay twice | T4/paymaster-has-the-transaction |
| D71 | compares no messages; before this, D13 compared only the message that we built | the signed one is compared too | a wallet can put the same blockhash into two equal payments: one signature, one payment, two receipts | T4/wallet-gives-equal-payments |
| D72 | cli/door_limit.go: getTransaction has no limit of its own | 9 calls in 10 s, as for the other calls of this kind | both public servers name 10 in 10 s for it (asked 2026-12-24) and refuse the eleventh | T4/method-limits |
| D73 | dvpn/resolvers.go: `BuildCloseSubscriptionInstructionOnChain` never looks at the end time, and closes a running subscription | `closeSubscription` refuses a running one by the clock of the chain; `evenIfRunning` closes it, and reads nothing | the program gives nothing of the price back, and a wrong clock of an app would cost a paid plan | T4/close-a-running-subscription, T3/check-agrees/subscription |
| D74 | tx/confirm.go: the text of `FailedOnChainError` is only its cause | it says first that the transaction landed and failed and that its fee was paid, and names an earlier try that had expired | many users see only the text, and it has to say what happened to the money | T4/landed-and-failed |
| D75 | daemon/instance/instance.go: `Endpoint` on Linux is the socket in the state folder | `endpointOf` as in Go; `findEndpoint` looks in `/run` first, then in the state folder | newer versions of the daemon listen in `/run`, and people run both | T2/find-endpoint |
| D76 | paymaster/client.go: a missing `fee_in_lamports` is read as 0 | `feeLamports` of `Estimate` is undefined | a missing value is no zero, and an app would show "free". Nothing in the SDK decides by it | T1/go/paymaster/client/TestClient_EstimateTransactionFee |
| D77 | api/public_addr.go: of the IPv6 addresses that lead to an IPv4 address only `::ffff:` is judged by the one inside | `64:ff9b::/96` and `2002::/16` too, and `64:ff9b:1::/48` and `::/96` are refused | a peer could name a private address of the network of the user that way. Refusing the whole range would lock out users behind NAT64 | T1/go/api/public_addr/TestValidatePublicAddr |
| D78 | tx.go: the log is the one of the program, and cannot fail | the log of the app may throw or give a promise that fails; the work goes on, and the runtime gives one warning | it is called after the send too, where its error would hide what became of the money | T4/log-that-throws, T1/guard-log |
| D79 | tx.go: an error after the send that is none of the known ones is given as it is | `IndeterminateError` with the signature and the error as its cause | such an error does not say what became of the payment, and it must not read as unsent | T4/unknown-error-after-send |
| D80 | tx/confirm.go: logs of a failed transaction are always texts | what cannot be read is logged, and the failure is told with the error of the status | the chain has said that it failed; a bad answer after that changes nothing | T4/failed-with-unreadable-logs |
| D81 | a `time.Duration` can be any length | a time in milliseconds above 2^31 - 1 or with a fraction is refused, and a longer wait between two tries is cut to it | a timer in JS ends too long a time after 1 ms, and `AbortSignal.timeout` of Node takes whole numbers only | T1/check-time, T4/longest-wait-between-tries |
| D82 | no call gives the time of the chain | `Client.chainTime` gives it, and the checks before a payment use the same reader | two apps wanted it: an end or a closing is decided by the chain, and the clock of a user can be off | T1/chain-time, T5/live-chain-time |
| D83 | tx.go: a send and a read of the logs end when the context of the caller ends | both end with `confirmTimeoutMs`, also when the transport of an app looks at no signal; the send then counts as unclear and is followed | an own transport that never answers would hold a payment without end | T4/transport-that-never-answers |
| D84 | program/batch.go: any number of bytes gives a capacity | a size that is no whole number above 0 is an error | in JS it can be NaN, and then the subjects would be lost without a word | T1/batch-size-refused |
| D85 | program/batch.go sorts the subjects only | `splitPairs` sorts and splits subjects together with their values | amounts and vouchers lie in a list beside the subjects; sorted alone, the wrong channel gets the money, and the program cannot see it | T1/split-pairs |
| D86 | tx.go: after the context ends, `refused(err)` reads the error of the send as always | after an abort only the refusal of the door counts as "not sent"; every other error is unclear | the reason of an abort in JS is any error that the app chooses, also one that looks like a refusal or like the end of another payment | T4/stop-is-no-proof |
| D87 | tx.go passes a typed error on | an error that comes from outside is only ever the cause of the end of a send, never the end itself | an app can hand in our own classes, with the signature of another payment | T4/error-of-another-payment |
| D88 | confirm.go: an empty list of statuses means that the signature is unknown | the answer has exactly one entry, and a status names its error; else it is no answer | "unknown" is half of the proof that a payment has expired | T4/status-half-answered |
| D89 | compares no messages; before this, D13 kept a memory for each sender | all senders of the process share the memory, and a message is forgotten only when it can never land | two senders with equal bytes make one payment, and both would say that theirs has landed | T4/two-equal-payments-of-two-senders, T1/used-messages |
| D90 | Go gives its context to a signer and a paymaster | the wait for them ends with the signal also when they look at none; `beforeSend` is waited for to its end, and the signal is looked at after it | a promise that never ends would hold a send for ever; a record written after the end of a send would be settled later, and pay twice | T4/app-that-never-ends, T4/no-record-after-the-end, T1/until-aborted |
| D91 | errors.go: `IndeterminateError` has the signature | it also has `inFlight`, the record that `settle` takes | without `beforeSend` the caller could not settle | T4/stop-is-no-proof |
| D92 | rpcclient and tx each decide what "never connected" means | one function for both, which asks for the system call and not only for a code | the same code can come from a connection that was made | T4/one-proof-of-no-connection |
| D93 | tx/confirm.go, tx/inflight.go: the height behind an expiry is read at the commitment of the config | it is always read at "finalized"; landed and failed keep the commitment of the config | the answer about a signature comes from the newest block of a server, which builds on what is final | T4/expiry-is-final |
| D94 | tx.go: the default wait for an outcome is 60 s | 90 s | a blockhash lives about 60 s and finality adds about 13 s, so an expiry can still be proven inside a send | T4/expiry-is-final |
| D95 | tx/inflight.go: `Settle` takes the record as it is | a record whose height, signature or bytes are not of the right form is refused, also when its bytes belong to another signature | a store can change a value without a word: null and '' count as 0 in JS, and the payment would look expired | T4/record-from-a-store, T4/height-half-answered |
| D96 | tx.go: a transaction holds its signatures in a list with fixed places | the signatures are put into the order of the message, and others are left out | Kit keeps them in an object whose order a wallet or a paymaster can change | T4/signatures-in-another-order |
| D97 | tx.go looks for its own errors in the whole chain of causes | another try and another payer depend only on the error that this send made itself | an app can throw our classes, also those of an earlier payment | T4/only-our-own-errors-decide |
| D98 | the label of a transaction is a string | another type is refused before anything is asked | plain JS can give anything, and an error about it after the send would hide the outcome | T4/label-is-no-text |
| D99 | tx.go, tx/inflight.go: a last valid height or a slot of 0 is taken as it is | both are refused as an empty answer | a payment with the last height 0 looks expired at once, and every server has seen the slot 0, so neither proves anything | T4/height-half-answered |
| D100 | tx/inflight.go: `Settle` gets the record by value, and so does the callback before the send | `settle` copies the record before it asks anything, and an error has a record of its own | in JS both sides hold the same object, and the app may change it meanwhile | T4/record-changed-meanwhile |
| D101 | tx/paymaster.go: any error of `Sign` lets the user pay | only a `NotHandedOverError`, exported beside `Paymaster`; Kora throws it when its one request never connected | a paymaster can make more than one request, so its other errors do not tell whether somebody has the transaction | T4/paymaster-says-nobody-has-it |
| D102 | no option in Go for the oldest slot of an answer | with `minContextSlot`, an answer whose slot is missing or no number of the chain is refused like one that is too old | in JS a comparison with a missing value is false, so such an answer would pass as new enough | T4/answer-without-a-slot |

## Stays Tested on purpose

`Door.setLog` stays Tested in `docs/STATUS.md`. The log speaks only when a server refuses a call for want of credit (402),
and a test cannot make a public server do that. A live test that only sets the log would make it Verified and prove nothing.
