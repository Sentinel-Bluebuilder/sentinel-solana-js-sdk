// Writes docs/TEST-PLAN.md: every test case id, derived from the IDL, the API contracts and the Go tests.
// Usage: node tools/test-plan.mjs --tree <sentinel-solana checkout> [--check] [--selftest]

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const OUTPUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'TEST-PLAN.md');

// Only the program authority may send these, so they run in the local program (T3) and never on devnet.
const GOVERNANCE = new Set([
  'accept_authority', 'initialize_config', 'propose_authority', 'set_params', 'set_paused_mask', 'set_treasury',
  'sweep_config_fees',
]);

const GO_PACKAGES = [
  'api', 'auth', 'cli', 'daemon/instance', 'daemon/v1', 'diskfile', 'key', 'nodeapi', 'paymaster', 'program', 'providerapi', 'session', 'tx', 'version', 'voucher',
];

// Packages of the Go client of the programs.
const CLIENT_PACKAGES = ['core'];

// Go test files whose subject is not ported; the reason is printed in the plan.
const GO_SKIPPED = new Map([
  ['api/engine_idle_test.go', 'server half'],
  ['api/engine_test.go', 'server half'],
  ['api/middleware_test.go', 'server half'],
  ['api/request_log_internal_test.go', 'server half'],
  ['api/timing_internal_test.go', 'server half'],
  ['cli/cli_test.go', 'command line'],
  ['cli/completion_test.go', 'command line'],
  ['cli/key_test.go', 'command line'],
  ['cli/peer_test.go', 'command line'],
  ['core/errors_test.go', 'not ported: the error classes do that job (D19)'],
  ['daemon/v1/daemon_test.go', 'server half: what the daemon makes of its own errors'],
  ['diskfile/rights_windows_test.go', '`Update` is not ported'],
  ['session/enforcer_test.go', 'server half'],
]);

// Single Go tests whose subject is not ported.
const GO_TESTS_SKIPPED = new Map([
  ['api/chainbusy/TestAbort_ChainBusy', 'server half'],
  ['api/error/TestAbort', 'server half'],
  ['api/error/TestAbortRequest', 'server half'],
  ['api/error/TestAbort_NilErrorRespondsInternal', 'server half'],
  ['api/error/TestAbort_RecordsInternalCause', 'server half'],
  ['api/repeated/TestValidateRequests_RepeatedName', 'server half'],
  ['api/stale_classify/TestAbort_StaleTicketRequestHasItsOwnCode', 'server half'],
  ['api/tls/TestFormatColonFingerprint', 'used only by the tunnel packages'],
  ['api/tls/TestLoadOrCreateServerCert', 'server half'],
  ['api/transport/TestNewInsecureHTTPClient_TransportBounds', 'fields of the Go transport; the time limit is T6 `timeout`'],
  ['api/validated_transport/TestValidatedTransport_RoundTrip_UnknownRoute', 'each call is generated with its path, there is no route to look up'],
  ['api/validator/TestValidateRequests', 'server half'],
  ['core/instruction/TestWithProgramID_NonGenericInstruction', 'an instruction of Kit has one form only'],
  ['tx/paymaster_legacy/TestPaymasterConfig_ResolveLegacy', 'moves a deprecated key of the Go TOML file, a new SDK has no old files'],
  ['version/version/TestCurrent', 'link-time build stamp; the `network` object carries the identity (D20)'],
  ['core/logs/TestParseProgramError', 'not ported on purpose: it can take the error of another program for ours (D42)'],
  ['nodeapi/events/TestEventsResponse_VisitGetSessionEventsResponse_AllowsIdleHTTP2', 'server half'],
  ['nodeapi/events/TestEventsResponse_VisitGetSessionEventsResponse_EndsCleanlyOnCancelledRead', 'server half'],
  ['nodeapi/events/TestEventsResponse_VisitGetSessionEventsResponse_FlushesHeadersBeforeFirstEvent', 'server half'],
  ['nodeapi/events/TestEventsResponse_VisitGetSessionEventsResponse_StopsStalledReader', 'server half'],
  ['nodeapi/nodeapi/TestEventsResponse_VisitGetSessionEventsResponse_Flushes', 'server half'],
  ['nodeapi/nodeapi/TestOpenSession200JSONResponse_VisitOpenSessionResponse_Ticket', 'server half'],
  ['nodeapi/nodeapi/TestRegisterRoutes_ValidatesRequests', 'server half'],
  ['nodeapi/nodeapi/TestStreamingPaths_MatchSpec', 'server half'],
  ['providerapi/providerapi/TestRegisterRoutes_ValidatesRequests', 'server half'],
  ['api/transport/TestRetryTransport_CloseIdleConnections_ForwardsToBase', '`fetch` has no pool of connections that the SDK can close'],
  ['api/transport/TestRetryTransport_RoundTrip_UnreplayableBody', 'the body is always text, so it can always be sent again'],
  ['auth/fuzz/FuzzDecodeTicketRequest', 'server half'],
  ['auth/fuzz/FuzzRequestSignatureFromHeaders', 'server half'],
  ['auth/ticket/TestDecodeTicketRequest_RejectsTrailingBytes', 'server half'],
  ['auth/ticket/TestTicket_JSONContract', 'tickets travel as Base64 text only, there is no JSON form here'],
  ['diskfile/diskfile/TestUpdateFollowsALink', '`Update` is not ported'],
  ['diskfile/diskfile/TestUpdateKeepsTheMode', '`Update` is not ported; the mode of a key file is in key/key/TestSave'],
  ['diskfile/diskfile/TestUpdateRefusesWhatIsNoFile', '`Update` is not ported'],
  ['diskfile/diskfile/TestUpdateWritesInPlaceWhereItMust', '`Update` is not ported'],
]);

const API_OUTCOMES = [
  'ok', 'error-envelope', 'unknown-error-code', 'broken-envelope', 'too-large', 'wrong-certificate',
  'duplicate-json-name', 'integer-above-2^53', 'redirect-refused', 'timeout',
];

// Their answers hold no integer.
const WITHOUT_INTEGER = new Set(['nodeapi/closeSession', 'nodeapi/getHealth', 'providerapi/getHealth']);

const FORMATS = [
  'voucher', 'api-request', 'node-metadata', 'provider-metadata', 'ticket', 'ticket-request',
];

const FIXED = {
  T1: [
    ['error-causes', 'every cause of an error is found, also in a list and in a circle; the step that failed is named'],
    ['schemas/payloads', 'each body of both APIs is read and written back as it was, and each limit of it holds'],
    ['redaction', 'an error of the client names only the host of the RPC address'],
    ['batch-101-addresses', '2 calls, order kept'],
    ['core-fetch', 'a missing, a foreign and a wrong account, and a failed read, are four different errors'],
    ['core-program-data-address', 'the address in the Go test'],
    ['find-open-channels', 'only an open channel with room, for the same node, opening and voucher signer is offered'],
    ['events-of-another-program', 'an event that another program wrote is not taken'],
    ['generated-event-parser', 'each event of the logs is read with its own type'],
    ['sdk-fills-in', 'the instructions of sdk/ get mint, vault, token account and rent recipients by themselves'],
    ['go/session/termsOf', 'the terms of a channel and of a lease, read from the account'],
    ['program-texts', 'countries, ids and API addresses: what Go accepts, and nothing else'],
    ['program-permissions', 'each permission set equals Go'],
    ['client-readers', 'each reader finds its own kind only, with the size of Go'],
    ['client-token-accounts', 'the vault is the Token-2022 account of the config'],
    ['filter-of-wrong-length', 'bytes of another length and numbers that do not fit are refused'],
    ['key-file-keygen-form', 'a file of solana-keygen is read, and the same key gives the same bytes'],
    ['key-file-never-shown', 'no part of a damaged key file is in the error'],
    ['auth-error-texts', 'the name and the words of each error of auth'],
    ['send-error-texts', 'the name, the words and the cause of each error of a send'],
    ['batch-limits', 'each batch builder refuses one subject more than the chain takes'],
    ['batch-one-missing', 'one account of three is missing: the two others are returned'],
    ['mainnet-needs-address', 'mainnet without an RPC address is refused'],
    ['grant-expiry-chain-time', 'judged by the time passed in, with the local clock one hour off'],
    ['until-aborted', 'the wait for a function of the app ends with the signal'],
    ['used-messages', 'a message is forgotten only when it can never land any more'],
    ['concat-bytes', 'bytes are joined in their order'],
    ['side-by-side-rows', 'each named difference has its row in the list, and each row a situation'],
    ['side-by-side-random-input', 'the same seed gives the same input, and it reaches both results and refusals'],
    ['side-by-side-comparison', 'a difference without a row is told, and a row that nothing needs too'],
    ['guard-log', 'a log that fails is told once, and the work goes on'],
    ['chain-time', 'the time in the clock account, never the one of this computer; no clock is an error'],
    ['batch-size-refused', 'a size of a transaction that is no whole number above 0 is an error'],
    ['split-pairs', 'each amount stays with its account when a batch is sorted and split'],
    ['check-time', 'a time that a timer cannot keep is refused by name'],
    ['check-address', 'what is no address is refused by the name of its field'],
    ['check-fingerprint', 'only 64 small hex digits are a fingerprint, with nothing before or after them'],
    ['check-names', 'a name that is not known is refused and named'],
    ['wait-random-part', 'every wait is 0 to 20 % longer than asked, never shorter'],
    ['payer-refuses-no-amount', 'what is no amount of the chain is refused, so nothing is signed without a limit'],
    ['usage-without-its-fields', 'a usage with a missing or wrong count is refused, and nothing is signed for it'],
    ['no-such-basis', 'a basis that does not exist is refused, and not taken for the GB'],
    ['payer-keeps-its-price', 'an app that changes its terms does not change those of a running session'],
    ['payer-clock-set-back', 'after the clock was set back the vouchers go on'],
    ['payer-time', 'a time that is no number is refused, and the payer stays as it was'],
    ['payer-error-texts', 'the name and the words of each error of the payer'],
    ['payer-limits', 'each published limit of the payer has the value of Go'],
    ['payer-pace', 'when a voucher is due: one step on each side of each limit'],
    ['payer-lead-limits', 'the limit of the user, and what the node wants ahead'],
    ['history-reader', 'the test that writes real instructions again notices one that is not the same'],
    ['payer-fine-clock', 'a clock with parts of a millisecond gives the same answers'],
    ['payer-speed', 'the own speed, measured from samples: how it rises and falls'],
    ['payer-round-trips', 'which answers of a node are slow, and what that changes'],
    ['v1-65-accounts', 'refused before signing, with a named error'],
  ],
  T2: [
    ['confirm/what-is-asked', 'which calls the wait for a transaction makes, when, and with which commitment'],
    ['confirm/what-ends-it', 'a status, a proven expiry, the time limit or the caller'],
    ['confirm/failed-on-chain', 'the error of the program by name, from the landed transaction'],
    ['confirm/subscription', 'a notice ends the wait; anything else leaves it to the asking'],
    ['confirm/logs', 'the logs of a landed transaction; a server without them is asked three times'],
    ['confirm/parts', 'an answer without content is an error, and a wait leaves nothing behind'],
    ...FORMATS.map((name) => [`bytes-${name}`, 'at least 20 Go vectors, equal byte for byte']),
    ['owed-edges', 'Owed at 0, 1, the largest u64, and overflow; equal to Go'],
    ['tolerance-headroom-usage-edges', 'the same edges; equal to Go'],
    ['paid-seconds-edges', 'clock ahead, behind and equal; equal to Go'],
    ['payer-sessions', 'a few whole sessions of the payer: each answer as in Go'],
    ['stream-accrued-edges', 'equal to Go'],
    ['account-kinds', 'the vectors of the accounts have each kind of a vesting schedule'],
    ['priority-fee-edges', 'median, threshold, rounding up, cap; equal to Go'],
    ['transaction-v1-message', 'the v1 message bytes equal the Go message for the same input'],
    ['ed25519-strictness', 'odd signatures and signers get the same yes or no as in Go'],
    ['small-order-points', 'all 7 heights of small order, with both signs: refused whatever the runtime says'],
    ['voucher-signature-checks', 'the same signatures and signers for a voucher; equal to Go'],
    ['find-endpoint', 'the socket of a daemon is found in both places, and a missing right is not a missing daemon'],
    ['session-terms', 'the names of a basis, its unit and which terms are taken; equal to Go'],
  ],
  T3: [
    ['daemon/messages', 'each message of the daemon is the same after the way over the wire, with a value in each field'],
    ['one-part-alone', 'the user, operator and admin part each made by itself; the program takes what it builds'],
    ['own-parsers', 'every event of the real program read by the parser for any event and by its own'],
    ['receiver-without-token-account', 'created in the same transaction; a second run does not fail'],
    ['rent-from-chain', 'the rent shown equals the balance the new account gets'],
    ['cost-preview', 'names the payer and the lamports, equal to what the transaction takes'],
    ['find-open-channel', 'an open channel to the same node with room is found'],
    ['find-skips-closing', 'a closing channel is never offered'],
    ['dvpn/voucher-channel-life-cycle', 'opens, funds, pays by voucher, closes, and gives back what is left'],
    ['dvpn/stream-channel-life-cycle', 'pays by time, starts again after it ran dry; the same state in every way'],
    ['dvpn/delegated-channel-life-cycle', 'a grantee does every step; the same state in every way'],
    ['dvpn/channel-errors', 'each error of a channel is reached and named'],
    ['dvpn/lease-life-cycle', 'pays by voucher and by time from revenue, balance and wallet'],
    ['dvpn/lease-errors', 'each error of a lease is reached and named'],
    ['dvpn/node-life-cycle', 'opens, changes, earns, closes and gives the bond back'],
    ['dvpn/provider-life-cycle', 'opens, changes, closes and gives the bond back'],
    ['dvpn/node-and-provider-errors', 'each error of a node and a provider is reached and named'],
    ['dvpn/rent-payer', 'somebody else pays the rent and gets it back'],
    ['dvpn/subscription-life-cycle', 'pays the provider and the treasury'],
    ['dvpn/subscription-close', 'who may close a subscription, and when'],
    ['dvpn/plans', 'a plan changes, leaves the list and closes; a price changed after the check is refused'],
    ['dvpn/grants', 'a grant opens, changes and closes'],
    ['dvpn/initialize-config', 'the program is set up once'],
    ['dvpn/governance', 'settings change inside the limits, and only what is given'],
    ['find-channels', 'the three cases find-open-channel, find-skips-closing and find-skips-other-signer in one market'],
    ['fixture-programs', 'each program file has the size and the sum that SOURCE.md names'],
    ['distributor/genesis', 'the settings, the roots and the bitmaps are written, and then they are final'],
    ['distributor/only-the-authority', 'nobody else sets the program up, and nobody changes it once it is final'],
    ['distributor/last-step', 'needs the commitment, the whole total and the bitmap of every shard'],
    ['distributor/claim', 'pays each leaf once, to whom the owner names'],
    ['distributor/claim-that-is-wrong', 'is refused, and the right one still works afterwards'],
    ['distributor/vesting', 'pays the locked part second by second, and everything when the time is over'],
    ['distributor/schedule-buffer', 'takes a schedule that is too long for one transaction, and gives the rent back'],
    ['distributor/ledger', 'hashes, addresses, roots and signatures are those of upstream'],
    ['check-agrees/channel', 'the check refuses what the program refuses, and passes what lands'],
    ['check-agrees/subscription', 'the same for a subscription'],
    ['find-skips-other-signer', 'a channel with another voucher signer is never offered'],
  ],
  T4: [
    ['killed-process', 'an app that is killed around its payment, or started twice at once, pays exactly once and leaves none open'],
    ['settle-while-sending', 'a record is settled only after its send has ended; before that, two payments could land'],
    ['subscription-that-exists', 'a named error with the subscription in it; nothing is signed'],
    ['close-a-running-subscription', 'refused by the time of the chain, unless the caller says so'],
    ['check-before-channel', 'what would make the payment fail is a named error; nothing is signed'],
    ['check-before-subscription', 'the same for a subscription'],
    ['check-grant', 'a signer without the grant of the owner is refused before anything is signed'],
    ['event-stream-lost', 'a lost connection is an error, not the end of the events'],
    ['http-429-before-send', 'proves unsent; retried with the same payment'],
    ['rate-limit-inside-200', 'does not prove unsent; the first signature is followed'],
    ['http-402-credit', 'the address rests; the error says why'],
    ['server-behind', 'busy for reads, not for getHealth'],
    ['retry-after', 'followed up to its limit'],
    ['unknown-error-after-send', 'an error that nobody expected leaves the payment unclear, with its signature'],
    ['failed-with-unreadable-logs', 'a payment that failed on the chain is told as failed, whatever its logs hold'],
    ['longest-wait-between-tries', 'a wait that a timer cannot keep is cut, and not left out'],
    ['side-by-side-api', 'each call of the node and provider API with each answer: its end, and how often it asks'],
    ['side-by-side-sending', 'over a hundred scripted situations of a send, each with its end and its number of different payments'],
    ['data-is-bytes', 'instruction data that is a text or a number is refused, not sent as nothing'],
    ['stop-is-no-proof', 'a stop by the app is never proof that nothing was sent, whatever error it gives'],
    ['paymaster-says-nobody-has-it', 'only the promise of the paymaster itself lets the user pay after the signature'],
    ['record-changed-meanwhile', 'an app that changes its record changes neither settle nor the error'],
    ['server-forgets-the-payment', 'a payment that a server has forgotten is unclear, and never signed again'],
    ['list-changed-meanwhile', 'what an app changes after the call belongs to its next payment'],
    ['server-stands-still', 'an old blockhash that comes again does not make one signature for two payments'],
    ['fallback-pays-the-rent', 'the user who pays instead of the paymaster also gets the rent back'],
    ['stop-reaches-each-step', 'each server call, the wallet and the paymaster hear of a stop'],
    ['equal-payment-waits', 'an equal payment waits for the next blockhash, and a stop ends the wait'],
    ['paymaster-part-that-fails', 'only a fault in the part of the paymaster lets the signer pay instead'],
    ['answer-without-content', 'an answer without content before a send leaves it unsent, and says at which step'],
    ['accounts-at-the-limit', '64 accounts are sent, 65 are refused'],
    ['preview-that-fails', 'a stop, a paymaster that fails and missing costs in a preview'],
    ['settle-step-by-step', 'each failure of settle names its step and the payment'],
    ['network-question-fails', 'a failed question for the network says so, and nothing is signed'],
    ['check-passes-on-stop-and-slot', 'each read of a check hears of a stop and asks for the slot of the caller'],
    ['delegation-taken-back', 'a delegation that was taken back counts for nothing'],
    ['missing-limit-is-no-permission', 'what is no amount as a limit is refused before anything is asked; 0 is a limit'],
    ['sol-at-the-user-address', 'SOL at the address of the user account stops no payment'],
    ['query-changed-meanwhile', 'a check goes by what it was given, whatever the app changes while it reads'],
    ['batch-changed-meanwhile', 'each batch takes its accounts and the lists beside them as they were at the call'],
    ['paymaster-changes-its-copy', 'a paymaster that changes the transaction it gets cannot make a signed payment look unsent'],
    ['signature-of-the-payment-before', 'a wallet that gives an old signature cannot make the first payment look like the second'],
    ['transport-of-the-app-asks-two-servers', 'a transport of the app that asks two clients of this SDK makes one payment, and never tells it as unsent'],
    ['transport-of-the-app-follows-a-redirect', 'with a transport of the app no failed send counts as never sent, so a redirect cannot make two payments'],
    ['redirect-of-a-send', 'a server that takes a payment and answers with a redirect gets no second one'],
    ['too-many-calls-with-an-answer', 'a 429 that carries an answer is not repeated, so a payment that landed never looks unsent'],
    ['no-field-is-guessed', 'a missing, misspelt or unusable field is refused by every builder, and never written as 0'],
    ['field-table', 'the table of the fields is that of the program'],
    ['unknown-field-of-a-change', 'a misspelt field is refused, not left as it is'],
    ['data-of-any-view', 'instruction data in any view is sent byte by byte'],
    ['send-options-checked', 'a wrong beforeSend or version is refused before the paymaster has anything'],
    ['sender-keeps-its-settings', 'limits are whole numbers of the chain, and nobody changes the settings later'],
    ['input-copied-at-the-call', 'lists, bytes and nested fields of an instruction are those of the call; a signer stays the same object'],
    ['paid-first-with-an-answer', 'a 402 with a result or a code of its own is no proof of unsent; a bare one is'],
    ['slot-is-a-bigint', 'a slot that is no bigint is refused, or an answer of any age would pass'],
    ['answer-without-the-account', 'an answer that says nothing about the account does not mean that there is none'],
    ['search-asked-wrongly', 'a search for open channels with a wrong query is an error, not an empty list'],
    ['client-keeps-its-settings', 'a read client refuses other commitments and keeps its network'],
    ['wait-that-is-no-time', 'a wait that is no time neither stops the door for ever nor asks without an end'],
    ['answer-without-a-slot', 'an answer that hides how old it is does not pass when a slot was asked for'],
    ['instruction-without-accounts', 'it is sent in both versions, and the recent fees are still asked for'],
    ['simulation-half-answered', 'without logs the error of the program is still named; without an error it is a good one'],
    ['blockhash-at-the-commitment', 'the blockhash is read at the commitment of the sender'],
    ['error-keeps-its-name', 'every public error has its own name also in an app that is made small'],
    ['stream-open-already', 'a second stream to a node is not opened while the first one still costs'],
    ['record-from-a-store', 'a record that a store has changed is refused before anything is asked'],
    ['height-half-answered', 'a height without its numbers proves no expiry, and is not signed'],
    ['signatures-in-another-order', 'the signatures stand in the order of the message, whoever gives them'],
    ['label-is-no-text', 'a label without a text is refused before anything is signed'],
    ['only-our-own-errors-decide', 'an error of the app decides neither about another try nor about who pays'],
    ['pause-between-tries', 'the pause doubles, with a little chance in it'],
    ['sender-options-at-the-start', 'wrong options are refused when the sender is made'],
    ['stop-in-the-pause', 'a stop between two tries ends the send'],
    ['no-record-after-the-end', 'a send ends only after the record is written, also after a stop'],
    ['error-of-another-payment', 'an error from outside is only a cause, and never the end of this payment'],
    ['app-that-never-ends', 'a signer, a paymaster or a record that never ends is left with the signal'],
    ['two-equal-payments-of-two-senders', 'two senders with one key and equal payments make two signatures'],
    ['status-half-answered', 'a status without its parts is no answer'],
    ['one-proof-of-no-connection', 'only a failed connect proves that no byte left'],
    ['expiry-is-final', 'an expiry is told only when its height is final'],
    ['transport-that-never-answers', 'a transport of the app that never answers: the send is unclear, and never unsent'],
    ['log-that-throws', 'a log of the app that throws at any point changes nothing: one signature, the right class'],
    ['timeout-on-send', 'signature followed, no second signature'],
    ['reset-on-send', 'signature followed, no second signature'],
    ['null-answer', 'an error, never "account does not exist"'],
    ['expired-with-proof', 'one new signature, one payment'],
    ['expired-without-proof', 'no new signature; result "indeterminate"'],
    ['status-reads-fail-0-2-4-6-all', 'the published expiry fault: exactly one payment in every case'],
    ['late-confirm', 'reported as landed'],
    ['landed-and-failed', 'program error by number; says the fee was spent'],
    ['silent-websocket', 'polling alone reaches the result'],
    ['wrong-network', 'refused before the first signature'],
    ['network-check-fails', 'refused, not skipped'],
    ['blockhash-server-lags', 'no false expiry'],
    ['door-window', 'at most 36 calls in 10 s, per-method limits kept'],
    ['door-money-first', 'a payment passes waiting background reads'],
    ['door-refusal-looks-unsent', 'the door\'s own refusal counts as unsent in tx'],
    ['paymaster-changes-message', 'refused'],
    ['paymaster-bad-signature', 'refused'],
    ['paymaster-has-the-transaction', 'a paymaster that fails after the signature of the user leaves the outcome open'],
    ['wallet-gives-equal-payments', 'one payment, and the second is unsent'],
    ['paymaster-down', 'falls back to self-paid only before anything was sent'],
    ['paymaster-price-missing', 'an error, never "free"'],
    ['crash-after-send', 'the saved record settles the payment after a restart'],
    ['two-senders-one-journal', 'one payment'],
    ['v1-without-data-limit', 'never built: the chain refuses it and still takes the fee'],
    ['fee-read-fails', 'the payment goes on without a priority fee'],
    ['slow-simulation', 'the blockhash is read after it'],
    ['abort-before-send', 'nothing signed, nothing sent'],
    ['abort-after-send', 'indeterminate, with the signature'],
    ['answer-from-older-slot', 'an error in every read, never "there is none"'],
    ['size-filter-on-wire', 'the account size filter is sent to the server'],
    ['old-slot-answer', 'minContextSlot is sent; an answer from an older slot is an error'],
    ['failed-check-asked-again', 'a failed network check or fee read is not kept'],
    ['failed-read-throws', 'every read helper: never 0, null or an empty list; a good answer carries its slot'],
    ['status-reads-never-overlap', 'answers that take 3 s: at most one open read per payment'],
    ['wall-clock-set-back', 'one hour back changes no wait, limit or confirm time'],
    ['clock-off-before-payment', 'more than 50 s off: named error, nothing signed'],
    ['fee-kept-60s', 'a second send with the same written accounts does not read the fee again'],
    ['nothing-left-open', 'after success, failure and abort: no open socket, timer or subscription'],
    ['door-counts-equal-wire', 'calls the door reports equal calls the fake chain counted'],
    ['call-budget', 'calls per send and per read helper stay within the budget'],
    ['batch-refused-whole', 'goes out again whole, never split'],
    ['silent-server', 'the call ends at its time limit'],
    ['reads-ask-base64', 'every account read'],
    ['compute-limit-on-wire', 'simulated units plus 20 %, at least 5,000'],
    ['two-equal-payments', 'the second is signed on a newer blockhash; both land'],
    ['equal-payment-without-a-new-blockhash', 'it gives up after 20 looks; the second payment is unsent'],
    ['fee-in-version-0', 'the price of one unit times the units is the fee; no price without a fee'],
    ['nothing-without-a-signature', 'a signature that is missing or refused: nothing is sent'],
    ['who-is-to-blame', 'which failed simulations are the fault of the paymaster, so that the user may pay instead'],
    ['method-limits', 'getSignatureStatuses, getSignaturesForAddress and getTransaction hold the tenth call in 10 s'],
    ['step-that-failed', 'an error before the send names the step and the program'],
    ['wallet-changes-the-message', 'never called expired while the blockhash in the signed bytes may live; one payment'],
    ['one-simulation', 'one per attempt, and the send skips the server check'],
    ['channel-search-fails', 'an error, never "none"; nothing is paid'],
    ['node-delisted-before-payment', 'refused; nothing is paid'],
    ['own-transport', 'a transport given by the caller carries every call, so a proxy can be used'],
    ['preview-without-key', 'what a payment takes is told for an owner of whom only the address is known: no signature, nothing sent'],
  ],
  T5: [
    ['grant-life-cycle', 'a grant is opened, used and closed on devnet'],
    ['dvpn/market', 'one wallet sells and buys: 28 instructions'],
    ['sweep', 'nothing of the test wallet stays open'],
    ['live-reads', 'the reads of the client on devnet, without a wallet'],
    ['live-filters', 'every filter finds an account of devnet by its own value'],
    ['live-chain-time', 'the time of the chain is the one of now, and goes on'],
    ['live-events', 'the events in landed transactions of devnet, each read by its own parser too'],
    ['kora/grant', 'a wallet without SOL opens a grant, a real Kora pays, and the rent comes back to the wallet'],
    ['local-send', 'the sender on a real RPC server: confirmed over the websocket alone, and a fixed fee'],
    ['local-admin', 'the calls of the authority on a real RPC server, and a node from its start to its end'],
    ['local-distributor', 'the distributor on a real RPC server, from its first setting to a claim'],
    ['kora/sign', 'a real Kora signs as the payer, changes no byte and sends nothing'],
    ['kora', 'a real Kora server on a local chain pays the fees and is paid back in tokens'],
    ['side-by-side-random', '10,000 random inputs for each sum, ticket and voucher, and 10,000 random answers: equal, or both refuse'],
    ['side-by-side-api', 'the same calls with the Go SDK: the same request, and the same value or refusal'],
    ['side-by-side-sending', 'the same situations with the Go SDK: equal, or a row of the list of differences explains it'],
    ['paid-seconds-with-go', '10,000 random clocks: the same seconds as in Go'],
    ['bad-network', 'an app pays over a line that loses packets and is cut, and is killed at random: each bill once'],
    ['real-history', 'a thousand real transactions of the program: each instruction is read, and written the same'],
    ['payer-sessions-with-go', '2,000 random sessions of up to 500 steps: each answer as in Go'],
    ['key-files-with-go', 'each side reads the key files of the other: same address, and both take both signatures'],
  ],
  T6: [
    ['live-session', 'a paid session with a real node on devnet: open, voucher, events, close'],
    ['live-ticket', 'a provider gives a ticket for a plan, and a node opens a session for it'],
    ['live-metadata', 'a real node proves who it is; each step of the check by its own function'],
    ['local-node', 'a real node on a local chain takes a ticket back, and tells by an event that a lease closes'],
    ['local-payer', 'a real node is paid while a session runs: by the hour, by the GB through a tunnel, and not at all'],
    ['live-provider-metadata', 'a real provider proves who it is, and a stranger may not sign for it'],
    ['node-transport', 'body, headers, stream, abort and hang-up over real https; a private name is refused'],
    ['node-transport/nodeapi', 'the pin comes from the signed metadata; a wrong one and a private node get no request'],
    ['node-transport/providerapi', 'the same for a provider'],
    ['nodeapi/failing-step-named', 'resolve, reach, check and pay each fail with an error that names the step'],
  ],
  T7: [
    ['daemon-that-hangs', 'a daemon that says nothing any more is noticed, in a call and between two'],
    ['default-time-limit', 'the time limit of the client holds for each call'],
    ['every-call', 'each call of the contract goes out and its answer is read'],
    ['live-daemon', 'the calls that change nothing, against a daemon that runs'],
    ['daemon-found', 'a real daemon without money is found by its tag, by both places of its socket, and answers there'],
    ['daemon-folders', 'a real daemon takes the key files of the SDK, and is found by its folder and its socket'],
    ['local-session', 'a real client starts, watches, reads and ends a session with a real node on a local chain'],
    ['surface', 'the four services have the calls of the public contract'],
    ['calls', 'each service is reached over one socket, amounts keep their last digit'],
    ['errors', 'code and words of the daemon; no daemon, an unknown call and the time limit are errors'],
    ['watch', 'each state as it comes; a daemon that dies is an error'],
  ],
  T8: [
    ...['node-22', 'node-24', 'node-26', 'bun', 'chromium', 'firefox', 'webkit'].map((name) => [name, 'loads and runs']),
    ...['vite', 'next', 'webpack'].map((name) => [`bundle-${name}`, 'builds without polyfills']),
    ...['windows', 'macos', 'linux'].map((name) => [`system-${name}`, 'full push suite']),
    ['two-tabs', 'two tabs pay the same thing: one payment'],
    ['browser-wallet', 'a wallet of the browser, found by the Wallet Standard, pays once and signs a voucher'],
    ['node-closed-pool', 'after the pool is closed the next call opens a new connection; a call in flight ends well'],
    ['compressed-answers', 'asked for and read in Node and in browsers'],
    ['node-several-addresses', 'a dead address is passed over; a good one that needs over 250 ms is not given up'],
  ],
  T9: [
    ['mutation', 'score at least 85 % on hand-written code'],
    ['property-codecs', 'decode(encode(x)) = x for every format'],
    ['property-money', 'no amount is ever negative, rounded down for the payee or above the escrow'],
    ['property-batches', 'nothing is lost or there twice, and the program takes the order'],
    ['property-vouchers', 'a signature counts for exactly its bytes and its key'],
    ['property-tickets', 'a ticket counts only as signed, on its node and before it ends'],
    ['property-events', 'any logs are read without an error and without a wait'],
    ['property-errors', 'any failure of a transaction becomes a TxError'],
    ['property-texts', 'any text is read or refused with an error of the SDK'],
    ['property-key-files', 'a key file is read back; any other is refused'],
    ['fuzz-event-stream', 'any bytes, cut anywhere, are read by the rules and inside the limits'],
    ['fuzz-json', 'any JSON is read or refused with our error; a name given twice is found however it is written'],
    ['fuzz-api-error', 'any body of an error gives what it says, or the status; the text is short and can be shown'],
    ['fuzz-api-answer', 'a call ends with its value or our error, and stops reading at the limit'],
    ['fuzz-rpc-answer', 'any answer of a chain server is a value or our error, and none shows the key'],
    ['fuzz-queue', 'any mix of calls gets its turn, and a public server never has to refuse one'],
  ],
  T10: [
    ['bundle-size', 'within the budget fixed at G1'],
    ['self-tests', 'the checks of this repository find what they have to find, and none of them is forgotten'],
    ['hand-written-lines', 'at most 5,000 in the main entry point'],
    ['api-report', 'docs/api.md is what the package offers, every export has a comment; a change fails until reviewed'],
    ['entry-points', 'the names of every entry point are fixed, and the checks read the same sources'],
    ['every-instruction-has-one-place', 'each instruction is in exactly one of user, operator and admin'],
    ['every-export-called', 'each public export runs in at least one test'],
    ['generated-discriminators', 'each instruction, account and event has the discriminator of the public interface'],
    ['no-node-builtins', 'the main entry point imports none'],
    ['no-rent-number', 'lint refuses fixed rent amounts'],
    ['finder-has-fetch', 'each account type with a finder has a read by address; no scan runs on a timer'],
  ],
  T11: [
    ['soak-24h', 'reads and paid sends; 0 paid twice, 0 lost'],
    ['soak-proves-itself', 'the long run on a fake chain: pays once whatever happens, and sees what is wrong'],
  ],
  T12: [
    ['ask-another-server', 'the example asks a second server about an unclear payment and signs nothing'],
    ['get-deposits-back', 'the example brings what is left in the channels back into the wallet, also after an error'],
    ['find-lost-channel', 'the example finds a channel whose address was lost'],
    ['browser-journal', 'the example drops a record only when its bytes never left'],
    ['pay-as-you-go', 'the example keeps a node paid, stops for one that counts too much, and ends with what was used'],
    ['pay-once', 'the example for Node pays only when it is certain that no earlier payment stands'],
    ['approve-and-revoke', 'the example sets the limit of what the program may take, and takes it back'],
    ['doc-blocks', 'every code block compiles and runs'],
    ['example', 'at most 165 lines, runs unchanged on devnet'],
    ['no-airdrop-call', 'lint refuses requestAirdrop in tests and examples'],
    ['no-browser-storage', 'lint refuses localStorage, sessionStorage and cookies'],
  ],
  T13: [
    ['no-install-scripts', 'package and its dependencies have none'],
    ['dependencies', 'Kit and nothing else at run time'],
    ['audit', 'no known fault'],
    ['reports', 'a made-up report on any part of ours is found, and one is accepted only with a reason and a date'],
    ['secret-scan', 'source, package and git history'],
    ['redaction', 'no error, log or stack shows a key or an RPC URL secret'],
    [
      'fuzz-parsers',
      'Proof: error T9/fuzz-api-error, event T9/fuzz-event-stream, peer URL T1/go/api/fuzz/FuzzParsePeerURL, ticket T1/go/auth/fuzz/FuzzDecodeTicket, metadata T1/go/auth/fuzz/FuzzVerifyMetadata_Window, voucher T9/property-vouchers',
    ],
    ['package-contents', 'dist, licence and README only'],
    ['release-dry-run', 'packed twice alike; installed alone, each entry point loads, types are strict, the list fits'],
    ['parts', 'the list of a release has each part with version, licence, checksum and a decision'],
  ],
  T14: [
    ['unknown-change', 'a change that is not known does not compile'],
    ['compiler', 'every rule for wrong code has a case'],
    ['wrong-unit', 'GB price where an hour price belongs does not compile'],
    ['unchecked-payment', 'paying without the pre-check does not compile'],
    ['wrong-audience', 'operator calls are not on the user namespace'],
    ['bigint-only', 'a number where an amount belongs does not compile'],
  ],
  T15: [
    ['idl-drift', 'deployed program, public IDL and our copy agree'],
    ['openapi-drift', 'public contracts and our copies agree'],
    ['proto-drift', 'public contract and our copy agree'],
    ['go-drift', 'exported names and ported files unchanged since the pinned commit'],
    ['limit-drift', 'both public servers allow at least what the door sends'],
    ['limit-comparison', 'the comparison with a server of its own, offline'],
    ['original-comparison', 'the comparison with the originals, offline'],
    ['original-answers', 'an answer that is cut off or refused says nothing'],
    ['drift-warnings', 'a weekly run that saw nothing says so'],
  ],
};

const TITLES = {
  T1: 'Unit: one per ported Go test, and one per public export',
  T2: 'Go vectors: JS bytes equal Go bytes',
  T3: 'Real program in a local SVM',
  T4: 'Fault injection on a fake chain',
  T5: 'Live devnet, one after another, 7 s apart',
  T6: 'Node and provider API',
  T7: 'Daemon control against a real daemon',
  T8: 'Environments',
  T9: 'Mutation and property',
  T10: 'Size, surface, wiring',
  T11: 'Soak',
  T12: 'Docs',
  T13: 'Security',
  T14: 'Types',
  T15: 'Drift',
};

const { values: args } = parseArgs({
  options: { tree: { type: 'string' }, check: { type: 'boolean' }, selftest: { type: 'boolean' } },
});

if (!args.tree) {
  console.error('missing --tree');
  process.exit(2);
}

function matches(file, pattern) {
  const found = [...readFileSync(file, 'utf8').matchAll(pattern)].map((match) => match[1]);
  if (found.length === 0) throw new Error(`nothing matched in ${basename(file)}`);
  return found;
}

function goTests(tree) {
  const inside = (sdk, packages) => packages.flatMap((name) => readdirSync(join(sdk, name))
    .filter((file) => file.endsWith('_test.go'))
    .flatMap((file) => [...readFileSync(join(sdk, name, file), 'utf8').matchAll(/^func ((?:Test|Fuzz)\w+)\(/gm)]
      .map((match) => ({ file: `${name}/${file}`, test: match[1] }))));
  return [
    ...inside(join(tree, 'sentinel-programs', 'clients', 'go'), CLIENT_PACKAGES),
    ...inside(join(tree, 'sentinel-go-sdk'), GO_PACKAGES),
  ];
}

function cases(tree) {
  const sdk = join(tree, 'sentinel-go-sdk');
  const idl = JSON.parse(readFileSync(join(tree, 'sentinel-programs', 'idl', 'dvpn.json'), 'utf8'));
  const distributor = JSON.parse(readFileSync(join(tree, 'sentinel-programs', 'idl', 'distributor.json'), 'utf8'));
  const plan = Object.fromEntries(Object.keys(TITLES).map((layer) => [layer, []]));

  for (const { file, test } of goTests(tree)) {
    const id = `${file.replace('_test.go', '')}/${test}`;
    if (!GO_SKIPPED.has(file) && !GO_TESTS_SKIPPED.has(id)) {
      plan.T1.push([`go/${id}`, 'same case, same result']);
    }
  }

  for (const [prefix, program] of [['dvpn', idl], ['distributor', distributor]]) {
    for (const { name } of program.instructions) {
      plan.T2.push([`${prefix}/instruction/${name}`, 'data and account list equal Go']);
      plan.T3.push([`${prefix}/instruction/${name}`, 'lands, and the state after it is right']);
    }
    plan.T2.push([`${prefix}/filters`, 'each filter is where the encoder writes the field']);
    for (const { name } of program.accounts) {
      plan.T2.push([`${prefix}/account/${name}`, 'decodes like Go']);
      plan.T2.push([`${prefix}/address/${name}`, '20 addresses equal Go']);
    }
    for (const { name } of program.events) plan.T3.push([`${prefix}/event/${name}`, 'decoded from a real log']);
    for (const { code, name } of program.errors) {
      plan.T3.push([`${prefix}/error/${code}-${name}`, 'reached and named, or written down as unreachable']);
    }
  }

  for (const { name } of idl.instructions) {
    if (!GOVERNANCE.has(name)) plan.T5.push([`dvpn/${name}`, 'lands on devnet in a full life cycle']);
  }
  plan.T5.push(['transaction/v1', 'a paid v1 transaction lands'], ['transaction/v0', 'a paid v0 transaction lands']);

  for (const api of ['nodeapi', 'providerapi']) {
    for (const operation of matches(join(sdk, api, 'openapi.yaml'), /operationId:\s*(\S+)/g)) {
      for (const outcome of API_OUTCOMES) {
        if (outcome.startsWith('integer') && WITHOUT_INTEGER.has(`${api}/${operation}`)) continue;
        plan.T6.push([`${api}/${operation}/${outcome}`, 'fixture']);
      }
      plan.T6.push([`${api}/${operation}/live`, 'against a real Go server']);
    }
  }
  for (const rpc of matches(join(sdk, 'daemon', 'v1', 'daemon.proto'), /^\s*rpc\s+(\w+)/gm)) {
    plan.T7.push([rpc, 'answer decoded; refusal mapped to a typed error']);
  }

  for (const [layer, rows] of Object.entries(FIXED)) plan[layer].push(...rows);
  return { plan, governance: idl.instructions.filter(({ name }) => GOVERNANCE.has(name)).length };
}

function render(plan) {
  const total = Object.values(plan).reduce((sum, rows) => sum + rows.length, 0);
  const lines = [
    '# Test plan', '',
    'Generated by `tools/test-plan.mjs`; do not edit. A case is open until a run id proves it, and a ledger row',
    'that relies on it also needs a red proof: the test fails when the code is taken out.', '',
    `Total: ${total} cases.`, '',
    '| Layer | What | Cases |', '|---|---|---|',
    ...Object.entries(plan).map(([layer, rows]) => `| ${layer} | ${TITLES[layer]} | ${rows.length} |`), '',
    'T1 grows by one case per public export while the code is written; T10 `every-export-called` enforces it.', '',
    '## Go tests not taken over', '', '| Go test file or test | Reason |', '|---|---|',
    ...[...GO_SKIPPED, ...GO_TESTS_SKIPPED].map(([file, reason]) => `| ${file} | ${reason} |`), '',
  ];
  for (const [layer, rows] of Object.entries(plan)) {
    lines.push(`## ${layer}: ${TITLES[layer]}`, '', '| Case | Passes when |', '|---|---|');
    lines.push(...rows.map(([id, rule]) => `| ${layer}/${id} | ${rule} |`), '');
  }
  return lines.join('\n');
}

const { plan, governance } = cases(args.tree);
const allGoTests = goTests(args.tree);
const goIds = allGoTests.map(({ file, test }) => `${file.replace('_test.go', '')}/${test}`);
for (const id of GO_TESTS_SKIPPED.keys()) if (!goIds.includes(id)) throw new Error(`there is no Go test ${id}`);
const ids = Object.entries(plan).flatMap(([layer, rows]) => rows.map(([id]) => `${layer}/${id}`));
const doubles = ids.filter((id, index) => ids.indexOf(id) !== index);
if (doubles.length > 0) throw new Error(`case ids used twice: ${doubles.join(', ')}`);
if (governance !== GOVERNANCE.size) throw new Error('a governance instruction is not in the IDL');

if (args.selftest) {
  const checks = [
    ['a known instruction is present', ids.includes('T3/dvpn/instruction/open_channel')],
    ['a known Go test is present', ids.some((id) => id.startsWith('T1/go/voucher/voucher/Test'))],
    ['a governance instruction is not run live', !ids.includes('T5/dvpn/set_params')],
    ['a hand-written case is present', ids.includes('T4/two-equal-payments')],
    ['a made-up instruction is absent', !ids.includes('T3/dvpn/instruction/open_nothing')],
  ];
  for (const [name, passed] of checks) console.log(`${passed ? 'ok    ' : 'FAILED'} ${name}`);
  process.exit(checks.every(([, passed]) => passed) ? 0 : 1);
}

const text = render(plan);
if (args.check) {
  const same = readFileSync(OUTPUT, 'utf8').replaceAll('\r\n', '\n') === text;
  console.log(same ? 'TEST-PLAN.md is up to date' : 'TEST-PLAN.md is out of date');
  process.exit(same ? 0 : 1);
}
writeFileSync(OUTPUT, text);
for (const [layer, rows] of Object.entries(plan)) console.log(`${layer.padEnd(4)}${String(rows.length).padStart(5)}`);
console.log(`all ${ids.length}`);
