# Status

Written by `node tools/status.mjs` from the sources, the tests, the red proofs and `proof/runs.jsonl`. Do not edit it.

- **Verified**: a test calls it, a deliberate break was seen by such a test, and it ran against a real program, server or chain.
- **Verified (Go vectors)**: the same, but in place of the run its results equal the values that the public Go code printed.
- **Tested**: a test calls it.
- **Exists**: neither.

The state of an area is that of its weakest name. Types, constants and errors are not judged, nor are 748 generated parts
(encoders, decoders, sizes and the like) that the names below are made of.

| Area | State | Names | Verified | Go vectors | Tested | Exists |
|---|---|---|---|---|---|---|
| auth | Tested | 17 | 4 | 8 | 5 | 0 |
| daemon | Tested | 32 | 0 | 0 | 32 | 0 |
| distributor | Tested | 23 | 14 | 0 | 9 | 0 |
| dvpn | Tested | 108 | 6 | 0 | 102 | 0 |
| dvpn/filters | Tested | 138 | 5 | 0 | 133 | 0 |
| helpers | Tested | 12 | 5 | 0 | 7 | 0 |
| keys | Tested | 3 | 1 | 0 | 2 | 0 |
| node-transport | Verified | 1 | 1 | 0 | 0 | 0 |
| nodeapi | Tested | 19 | 15 | 0 | 4 | 0 |
| paymaster | Tested | 4 | 0 | 0 | 4 | 0 |
| providerapi | Tested | 9 | 6 | 0 | 3 | 0 |
| rpc | Exists | 11 | 2 | 0 | 5 | 4 |
| sdk.admin | Tested | 8 | 1 | 0 | 7 | 0 |
| sdk.operator | Tested | 31 | 9 | 0 | 22 | 0 |
| sdk.read | Exists | 19 | 8 | 0 | 10 | 1 |
| sdk.user | Tested | 13 | 5 | 0 | 8 | 0 |
| session | Tested | 9 | 3 | 0 | 6 | 0 |
| tx | Exists | 6 | 2 | 0 | 3 | 1 |
| voucher | Verified (Go vectors) | 4 | 3 | 1 | 0 | 0 |
| **all** | | 467 | 90 | 9 | 362 | 6 |

## Used in README.md and the examples, and not Verified

- examples/browser-journal.ts: `findCause` is Tested; missing: a real run
- examples/browser-journal.ts: `Sender.settle` is Tested; missing: a red proof
- examples/open-session.ts: `User.startCloseChannel` is Tested; missing: a red proof
- examples/sell-a-plan.ts: `Operator.listProvider` is Tested; missing: a red proof
- examples/sell-a-plan.ts: `Operator.openPlan` is Tested; missing: a red proof
- examples/sell-a-plan.ts: `Operator.openProvider` is Tested; missing: a red proof
- examples/sell-a-plan.ts: `Operator.updatePlan` is Tested; missing: a red proof
- examples/sell-a-plan.ts: `Operator.withdrawProviderRevenue` is Tested; missing: a red proof
- README.md, block 2: `findCause` is Tested; missing: a real run

## Ids of the test plan

961 ids, 127 open: no test file has them. 448 are there only as a pattern, such as `T3/$name`.

- T1: 17: `T1/go/paymaster/integration/TestSender_Send_OpensAndClosesGrantWithoutSOL`, `T1/go/program/integration/TestClient_OpenNodeAndDiscover`, `T1/go/tx/faults/TestSend_NoConnectionIsUnsent`, `T1/go/tx/integration/TestSend_ConfirmsOverWebsocket`, `T1/go/tx/integration/TestSend_WithFixedPriorityFee`, `T1/go/tx/paymaster_legacy/TestPaymasterConfig_ResolveLegacy`, `T1/go/tx/tx/TestClassify_FormatsRPCErrorAndPreservesCause`, `T1/go/tx/tx/TestSend_DoesNotAttributeSimulatedOtherProgramErrorToDVPN`, `T1/go/tx/tx/TestSend_LandedCustomWithoutLogsUsesGeneratedErrors`, `T1/go/tx/tx/TestSend_ReturnsLandedErrorWhenTransactionFetchFails`, `T1/go/tx/tx/TestSend_ReturnsLandedProgramError`, `T1/go/tx/tx/TestSender_Send_DecodesConfiguredProgramErrors`, `T1/go/tx/tx/TestWatchWS_SubscribesAtRequestedCommitment`, `T1/go/version/version/TestCurrent`, `T1/go/version/version/TestCheckNetwork`, `T1/go/version/version/TestParseProgramID`, `T1/mainnet-needs-address`
- T2: 35: `T2/dvpn/account/Channel`, `T2/dvpn/address/Channel`, `T2/dvpn/account/Config`, `T2/dvpn/address/Config`, `T2/dvpn/account/Grant`, `T2/dvpn/address/Grant`, `T2/dvpn/account/Lease`, `T2/dvpn/address/Lease`, `T2/dvpn/account/Node`, `T2/dvpn/address/Node`, `T2/dvpn/account/NodeUnbonding`, `T2/dvpn/address/NodeUnbonding`, `T2/dvpn/account/Plan`, `T2/dvpn/address/Plan`, `T2/dvpn/account/Provider`, `T2/dvpn/address/Provider`, `T2/dvpn/account/ProviderUnbonding`, `T2/dvpn/address/ProviderUnbonding`, `T2/dvpn/account/Subscription`, `T2/dvpn/address/Subscription`, `T2/dvpn/account/User`, `T2/dvpn/address/User`, `T2/distributor/account/ClaimBitmap`, `T2/distributor/address/ClaimBitmap`, `T2/distributor/account/Config`, `T2/distributor/address/Config`, `T2/distributor/account/Roots`, `T2/distributor/address/Roots`, `T2/distributor/account/ScheduleBuffer`, `T2/distributor/address/ScheduleBuffer`, `T2/distributor/account/VestingState`, `T2/distributor/address/VestingState`, `T2/paid-seconds-edges`, `T2/priority-fee-edges`, `T2/transaction-v1-message`
- T4: 19: `T4/server-behind`, `T4/timeout-on-send`, `T4/landed-and-failed`, `T4/silent-websocket`, `T4/blockhash-server-lags`, `T4/door-refusal-looks-unsent`, `T4/paymaster-bad-signature`, `T4/two-senders-one-journal`, `T4/slow-simulation`, `T4/old-slot-answer`, `T4/failed-check-asked-again`, `T4/failed-read-throws`, `T4/status-reads-never-overlap`, `T4/clock-off-before-payment`, `T4/call-budget`, `T4/reads-ask-base64`, `T4/compute-limit-on-wire`, `T4/one-simulation`, `T4/node-delisted-before-payment`
- T5: 9: `T5/dvpn/close_grant`, `T5/dvpn/close_node`, `T5/dvpn/close_provider`, `T5/dvpn/delist_node`, `T5/dvpn/open_grant`, `T5/dvpn/update_grant`, `T5/dvpn/withdraw_node_bond`, `T5/transaction/v1`, `T5/transaction/v0`
- T7: 13: `T7/ListNodeSessions`, `T7/GetNodeSession`, `T7/CloseNodeSession`, `T7/ListPositions`, `T7/ListRedemptions`, `T7/RedeemNow`, `T7/ListRosterNodes`, `T7/AddRosterNodes`, `T7/RemoveRosterNodes`, `T7/ListLeases`, `T7/ListIssuedTickets`, `T7/ProbeNow`, `T7/KeepNow`
- T8: 17: `T8/node-22`, `T8/node-24`, `T8/node-26`, `T8/bun`, `T8/chromium`, `T8/firefox`, `T8/webkit`, `T8/bundle-vite`, `T8/bundle-next`, `T8/bundle-webpack`, `T8/system-windows`, `T8/system-macos`, `T8/system-linux`, `T8/two-tabs`, `T8/node-closed-pool`, `T8/compressed-answers`, `T8/node-several-addresses`
- T9: 1: `T9/mutation`
- T10: 2: `T10/no-rent-number`, `T10/finder-has-fetch`
- T11: 1: `T11/soak-24h`
- T12: 2: `T12/no-airdrop-call`, `T12/no-browser-storage`
- T13: 3: `T13/audit`, `T13/secret-scan`, `T13/fuzz-parsers`
- T14: 4: `T14/wrong-unit`, `T14/unchecked-payment`, `T14/wrong-audience`, `T14/bigint-only`
- T15: 4: `T15/idl-drift`, `T15/openapi-drift`, `T15/proto-drift`, `T15/go-drift`

## auth

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `auth.authorize` | Tested | T1/go/auth/auth/TestAuthorize | the signature step is not named<br>and 6 more | – | a real run |
| `auth.decodeSignedMessage` | Tested | T1/go/auth/auth/TestSignMessage | the signature step is not named<br>and 6 more | – | a real run |
| `auth.decodeTicket` | Verified | T1/go/auth/fuzz/FuzzDecodeTicket<br>T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes<br>T1/go/auth/ticket/TestSignedTicket_Encode<br>and 5 more | base64 is not named<br>and 9 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `auth.encodeSignedTicket` | Verified (Go vectors) | T1/go/auth/fuzz/FuzzDecodeTicket<br>T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes<br>T1/go/auth/ticket/TestSignedTicket_Encode<br>and 4 more | base64 is not named<br>and 11 more | – | – |
| `auth.encodeSignedTicketRequest` | Verified | T1/go/auth/ticket/TestSignedTicket_WireContract<br>T1/go/auth/ticket/TestVerifyTicketRequest<br>T2/bytes-ticket-request<br>and 3 more | base64 is not named<br>and 5 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `auth.encodeTicket` | Verified (Go vectors) | T2/bytes-ticket<br>T9/property-codecs<br>T9/property-tickets | base64 is not named<br>and 4 more | – | – |
| `auth.encodeTicketRequest` | Verified (Go vectors) | T1/go/auth/ticket/TestVerifyTicketRequest<br>T2/bytes-ticket-request<br>T9/property-codecs<br>and 1 more | base64 is not named<br>and 4 more | – | – |
| `auth.hashTicket` | Verified (Go vectors) | T2/bytes-ticket | base64 is not named<br>and 4 more | – | – |
| `auth.newDomain` | Verified (Go vectors) | T1/go/auth/auth/TestNewDomain<br>T1/go/voucher/voucher/TestDomainChannel_Pinned<br>T1/go/voucher/voucher/TestDomainLease_Pinned | the signature step is not named<br>and 7 more | – | – |
| `auth.sha256` | Verified (Go vectors) | T1/go/auth/auth/TestVerifyMetadata<br>T2/bytes-%s-metadata<br>T1/go/auth/request/TestRequestMessage<br>and 2 more | the signature step is not named<br>and 21 more | – | – |
| `auth.sign` | Verified (Go vectors) | T1/go/auth/auth/TestVerify<br>T1/go/auth/auth/TestVerifyMetadata<br>T2/bytes-%s-metadata<br>and 3 more | the signature step is not named<br>and 20 more | – | – |
| `auth.signTicketRequest` | Verified | T1/go/auth/ticket/TestSignedTicket_WireContract<br>T1/go/auth/ticket/TestVerifyTicketRequest<br>T2/bytes-ticket-request<br>and 3 more | base64 is not named<br>and 5 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `auth.unixSeconds` | Tested | the numbers that others count on | – | – | a red proof, a real run |
| `auth.verify` | Tested | ApiCaller<br>T1/go/auth/auth/TestVerify<br>T1/go/auth/request/TestVerifyRequest<br>and 2 more | the signature step is not named<br>and 5 more | – | a real run |
| `auth.verifyMetadata` | Tested | T1/go/auth/auth/TestVerifyMetadata<br>T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow<br>T1/go/auth/fuzz/FuzzVerifyMetadata_Window | the signature step is not named<br>and 21 more | – | a real run |
| `auth.verifySignedMessage` | Verified (Go vectors) | T1/go/auth/auth/TestSignMessage<br>T2/bytes-%s-metadata | the signature step is not named<br>and 9 more | – | – |
| `auth.verifyTicket` | Verified | T1/go/auth/ticket/TestVerifyTicket<br>T6/live-ticket<br>T9/property-tickets | base64 is not named<br>and 8 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248) | – |

## daemon

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Daemon.client.getSession` | Tested | T7/errors<br>T7/live-daemon | – | – | a red proof, a real run |
| `Daemon.client.listChannels` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.client.listSessions` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.client.listTickets` | Tested | T7/errors<br>T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.client.startSession` | Tested | T7/calls<br>T7/live-daemon | – | – | a red proof, a real run |
| `Daemon.client.stopSession` | Tested | T7/live-daemon | – | – | a red proof, a real run |
| `Daemon.client.watchSession` | Tested | T7/errors<br>T7/watch<br>T7/live-daemon | – | – | a red proof, a real run |
| `Daemon.close` | Tested | T7/errors<br>T7/watch<br>T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.daemon.getVersion` | Tested | T7/calls<br>T7/errors<br>T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.closeNodeSession` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.getNodeInfo` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.getNodeSession` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.heartbeatNow` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.listNodeSessions` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.listPositions` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.listRedemptions` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.redeemNow` | Tested | T7/calls<br>T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.node.syncConfigNow` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.provider.addRosterNodes` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.provider.getProviderInfo` | Tested | T7/calls<br>T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.provider.keepNow` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.provider.listIssuedTickets` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.provider.listLeases` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.provider.listRosterNodes` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.provider.probeNow` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `Daemon.provider.removeRosterNodes` | Tested | T7/live-daemon | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `connectDaemon` | Tested | T7/surface<br>T7/calls<br>T7/errors<br>and 2 more | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | a red proof |
| `endpointOf` | Tested | T1/go/daemon/instance/instance/TestStateRoot | – | – | a red proof, a real run |
| `listInstances` | Tested | T1/go/daemon/instance/instance/TestList | – | – | a red proof, a real run |
| `parseTag` | Tested | T1/go/daemon/instance/instance/TestParse | – | – | a red proof, a real run |
| `roleOf` | Tested | T1/go/daemon/instance/instance/TestTag | – | – | a red proof, a real run |
| `stateRoot` | Tested | T1/go/daemon/instance/instance/TestStateRoot | – | – | a red proof, a real run |

## distributor

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `findBitmapPda` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 3 more | claim bitmap shard big-endian | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `findConfigPda` | Tested | T3/distributor/genesis<br>T3/distributor/last-step | – | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | a red proof |
| `findRootsPda` | Tested | T3/distributor/genesis | – | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | a red proof |
| `findScheduleBufferPda` | Tested | T3/distributor/schedule-buffer | – | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | a red proof |
| `findVaultAuthorityPda` | Tested | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | – | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | a red proof |
| `findVestingStatePda` | Tested | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 2 more | – | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | a red proof |
| `getClaimInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 1 more | claim: names the classic token program<br>and 3 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getCloseBitmapInstructionAsync` | Verified | T3/distributor/genesis<br>T3/distributor/only-the-authority | genesis: a closed bitmap is another one | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getFinalizeGenesisInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | last-step: the commitment is not sent | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getInitializeBitmapInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | genesis: the claims of a bitmap are one less | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getInitializeConfigInstructionAsync` | Tested | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | – | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | a red proof |
| `getInitializeRootsInstructionAsync` | Tested | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | – | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | a red proof |
| `getSetTotalClaimableInstructionAsync` | Verified | T3/distributor/genesis<br>T3/distributor/only-the-authority<br>T3/distributor/last-step | genesis: the total is not sent | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getStageAbandonInstructionAsync` | Verified | T3/distributor/schedule-buffer | schedule-buffer: another leaf is given up | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getStageFinalizeInstructionAsync` | Verified | T3/distributor/schedule-buffer | schedule-buffer: the hash is not sent | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getStageInitInstructionAsync` | Verified | T3/distributor/schedule-buffer | schedule-buffer: the length is one less | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getStageWriteInstructionAsync` | Verified | T3/distributor/schedule-buffer | schedule-buffer: every piece goes to the beginning | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getSweepVaultExcessInstructionAsync` | Verified | T3/distributor/genesis<br>T3/distributor/only-the-authority | the default is the classic token program<br>and 1 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getWithdrawVestedInstructionAsync` | Verified | T3/distributor/vesting<br>T3/distributor/schedule-buffer | vesting: a withdrawal names the classic token program | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getWriteRootsChunkInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | genesis: a chunk of roots has no start | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `parseDistributorEvent` | Verified | T3/distributor/claim<br>T3/distributor/vesting<br>T2/%s/events<br>and 1 more | event: the parser gives VestedWithdrawn another name | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `parseLeafClaimedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseVestedWithdrawnEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |

## dvpn

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `findChannelPda` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 13 more | findChannelPda uses another seed | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 4 more | – |
| `findConfigPda` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 33 more | – | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `findGrantPda` | Tested | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/check-agrees/channel<br>and 10 more | – | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `findLeasePda` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `findNodePda` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 15 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 3 more | a red proof |
| `findNodeUnbondingPda` | Tested | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/governance<br>T3/dvpn/grants<br>and 9 more | – | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 5 more | a red proof |
| `findPlanPda` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 5 more | findPlanPda uses another seed | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | – |
| `findProviderPda` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | findProviderPda uses another seed | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | – |
| `findProviderUnbondingPda` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-errors<br>T3/dvpn/provider-life-cycle<br>and 6 more | – | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 5 more | a red proof |
| `findSubscriptionPda` | Tested | T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>T3/dvpn/subscription-close<br>and 3 more | – | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | a red proof |
| `findUserPda` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 13 more | – | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 5 more | a red proof |
| `getAcceptAuthorityInstructionAsync` | Tested | T3/dvpn/governance | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getCloseChannelInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 10 more | an account left out becomes the system program | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getCloseGrantInstruction` | Tested | T3/dvpn/grants<br>T5/grant-life-cycle | – | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getCloseLeaseInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getCloseNodeInstructionAsync` | Tested | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/governance<br>T3/dvpn/grants<br>and 10 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getClosePlanInstruction` | Tested | T3/dvpn/grants<br>T3/dvpn/plans<br>T7/live-daemon<br>and 4 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getCloseProviderInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-errors<br>T3/dvpn/provider-life-cycle<br>and 7 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getCloseSubscriptionInstruction` | Tested | T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>T3/dvpn/subscription-close<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getDelistNodeInstruction` | Tested | T3/check-agrees/channel<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 6 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getDelistPlanInstruction` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/plans<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getDelistProviderInstruction` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 6 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getFundChannelsInstructionAsync` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 4 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getFundLeasesInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getInitializeConfigInstructionAsync` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 19 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getListNodeInstruction` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 14 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 3 more | a red proof |
| `getListPlanInstruction` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | a red proof |
| `getListProviderInstruction` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | a red proof |
| `getOpenChannelInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/check-agrees/channel<br>and 1 more | one discriminator byte | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getOpenGrantInstructionAsync` | Tested | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/check-agrees/channel<br>and 5 more | – | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getOpenLeaseInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 2 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getOpenNodeInstructionAsync` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 16 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 3 more | a red proof |
| `getOpenPlanInstructionAsync` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 6 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | a red proof |
| `getOpenProviderInstructionAsync` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 9 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | a red proof |
| `getOpenSubscriptionInstructionAsync` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 3 more | a red proof |
| `getProposeAuthorityInstructionAsync` | Tested | T3/dvpn/governance | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getRedeemChannelStreamsInstructionAsync` | Tested | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/governance<br>and 2 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getRedeemChannelVouchersInstructionAsync` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/node-life-cycle<br>and 3 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getRedeemLeaseStreamsInstructionAsync` | Tested | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T5/dvpn/market | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getRedeemLeaseVouchersInstructionAsync` | Tested | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T5/dvpn/market | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getSetParamsInstructionAsync` | Tested | T3/dvpn/governance<br>T1/sdk-fills-in | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getSetPausedMaskInstructionAsync` | Tested | T3/check-agrees/channel<br>T3/check-agrees/subscription<br>T3/dvpn/governance<br>and 4 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getSetTreasuryInstructionAsync` | Tested | T3/dvpn/governance | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getStartCloseChannelInstructionAsync` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 7 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getStartCloseLeaseInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getSweepConfigFeesInstructionAsync` | Tested | T3/dvpn/governance | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getSweepNodeFeesInstructionAsync` | Tested | T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>T5/dvpn/market | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getSweepProviderFeesInstructionAsync` | Tested | T3/dvpn/subscription-life-cycle<br>T5/dvpn/market | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getUpdateGrantInstruction` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T5/grant-life-cycle<br>and 1 more | – | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getUpdateNodeInstruction` | Tested | T3/dvpn/grants<br>T3/dvpn/node-life-cycle<br>T5/dvpn/market<br>and 2 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getUpdatePlanInstruction` | Tested | T3/dvpn/grants<br>T3/dvpn/plans<br>T5/dvpn/market<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T12/example sell-a-plan (2026-12-24, devnet)<br>and 2 more | a red proof |
| `getUpdateProviderInstruction` | Tested | T3/dvpn/grants<br>T3/dvpn/provider-life-cycle<br>T5/dvpn/market<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getWithdrawNodeBondInstructionAsync` | Tested | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 8 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `getWithdrawNodeRevenueInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getWithdrawProviderBalanceInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T5/dvpn/market | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `getWithdrawProviderBondInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/provider-life-cycle<br>T7/live-daemon<br>and 4 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file)<br>and 1 more | a red proof |
| `getWithdrawProviderRevenueInstructionAsync` | Tested | T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>T5/dvpn/market | – | T5/dvpn/market (2026-12-24, devnet)<br>T12/example sell-a-plan (2026-12-24, devnet)<br>and 2 more | a red proof |
| `getWithdrawUserBalanceInstructionAsync` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 6 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | a red proof |
| `parseAuthorityAcceptedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseAuthorityProposedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseChannelCloseStartedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseChannelClosedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseChannelFundedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseChannelOpenedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseChannelStreamRedeemedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseChannelVoucherRedeemedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseConfigFeesSweptEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseConfigInitializedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseDvpnEvent` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 29 more | the event of a close has another name | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `parseGrantClosedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseGrantOpenedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseGrantUpdatedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseGrantUsedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseLeaseCloseStartedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseLeaseClosedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseLeaseFundedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseLeaseOpenedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseLeaseStreamRedeemedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseLeaseVoucherRedeemedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseNodeBondWithdrawnEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseNodeClosedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseNodeDelistedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseNodeFeesSweptEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseNodeListedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseNodeOpenedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseNodeRevenueWithdrawnEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseNodeUpdatedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseParamsSetEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parsePausedMaskSetEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parsePlanClosedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parsePlanDelistedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parsePlanListedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parsePlanOpenedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parsePlanUpdatedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderBalanceWithdrawnEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderBondWithdrawnEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderClosedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderDelistedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderFeesSweptEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderListedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderOpenedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderRevenueWithdrawnEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseProviderUpdatedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseSubscriptionClosedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseSubscriptionOpenedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseTreasurySetEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseUserBalanceWithdrawnEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |
| `parseUserCreatedEvent` | Tested | T2/%s/events | – | – | a red proof, a real run |

## dvpn/filters

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `channelBumpFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelCloseStartedAtFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelEscrowFilter` | Tested | T2/%s/filters<br>T1/filter-of-wrong-length | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelIdFilter` | Tested | T2/%s/filters<br>T1/filter-of-wrong-length | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelModeFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelNodeFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelNodeOpenedAtFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelOpenedAtFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelOpenerFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | the owner of a channel is looked for at the node<br>and 1 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 3 more | – |
| `channelRatePerHourFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelRedeemedFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelRentRecipientFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelReservedFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelStatusFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelStreamBaseFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelStreamStartedAtFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `channelVoucherSignerFilter` | Tested | T2/%s/filters | the owner of a channel is looked for at the node<br>and 1 more | – | a real run |
| `configAuthorityFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configBumpFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configChannelCloseGraceSecondsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configDecimalsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configFeeBpsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configFeesAccruedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configLeaseCloseGraceSecondsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configMinNodeBondFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configMinProviderBondFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configMintFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configNodeListingTtlSecondsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configPausedMaskFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configPendingAuthorityFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configReservedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configTreasuryFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configUnbondingSecondsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `configVaultFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantAllowanceFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantBumpFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantCreatedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantExpiresAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantGranteeFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantGranterFilter` | Tested | T2/%s/filters<br>T5/grant-life-cycle | – | T5/grant-life-cycle (2026-12-24, devnet) | a red proof |
| `grantPermissionsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantRentRecipientFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantReservedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `grantTargetFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseBumpFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseCloseStartedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseEscrowFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseIdFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseModeFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseNodeFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseNodeOpenedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseOpenedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseOpenerFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseOwnerFilter` | Tested | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | – | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 3 more | a red proof |
| `leaseProviderFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseRatePerHourFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseRedeemedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseRentRecipientFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseReservedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseStatusFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseStreamBaseFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseStreamStartedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `leaseVoucherSignerFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `nodeBondFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeBumpFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeChannelPricePerGbFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeChannelPricePerHourFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeCountryFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeFeesAccruedFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeIdFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeLeasePricePerHourFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeListedAtFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeOpenedAtFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | a time is written as an unsigned number of half the size | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 3 more | – |
| `nodeProtocolsFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeRentRecipientFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeReservedFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeRevenueFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeStatusFilter` | Tested | T2/%s/filters<br>T1/filter-of-wrong-length | a time is written as an unsigned number of half the size | – | a real run |
| `nodeUnbondingBondFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `nodeUnbondingBumpFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `nodeUnbondingClosedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `nodeUnbondingNodeIdFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `nodeUnbondingOwnerFilter` | Tested | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | – | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 3 more | a red proof |
| `nodeUnbondingRentRecipientFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `nodeUnbondingReservedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `nodeUriFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `nodeUriLenFilter` | Tested | T2/%s/filters | a time is written as an unsigned number of half the size | – | a real run |
| `planBumpFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `planDataCapGbFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `planDurationSecondsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `planIdFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `planMaxConnectionsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `planPriceFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `planProviderFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | planProviderFilter looks one byte further | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 4 more | – |
| `planRentRecipientFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `planReservedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `planStatusFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerBalanceFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerBondFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerBumpFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerFeesAccruedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerIdFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerOpenLeasesFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerOpenPlansFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerOpenedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | providerOwnerFilter looks one byte further | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 4 more | – |
| `providerRentRecipientFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerReservedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerRevenueFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerStatusFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerUnbondingBondFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerUnbondingBumpFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerUnbondingClosedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerUnbondingOwnerFilter` | Tested | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | – | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 3 more | a red proof |
| `providerUnbondingProviderIdFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerUnbondingRentRecipientFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerUnbondingReservedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerUriFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `providerUriLenFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionBumpFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionDataCapGbFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionExpiresAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionMaxConnectionsFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionOpenedAtFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionOwnerFilter` | Tested | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | – | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 3 more | a red proof |
| `subscriptionPlanFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionPriceFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionProviderFilter` | Verified | T2/%s/filters | subscriptionProviderFilter looks one byte further | T12/example sell-a-plan (2026-12-24, devnet) | – |
| `subscriptionRentRecipientFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `subscriptionReservedFilter` | Tested | T2/%s/filters | – | – | a red proof, a real run |
| `userBalanceFilter` | Tested | T2/%s/filters | a filter is lost | – | a real run |
| `userBumpFilter` | Tested | T2/%s/filters | a filter is lost | – | a real run |
| `userOpenChannelsFilter` | Tested | T2/%s/filters | a filter is lost | – | a real run |
| `userOwnerFilter` | Tested | T2/%s/filters | a filter is lost | – | a real run |
| `userRentRecipientFilter` | Tested | T2/%s/filters | a filter is lost | – | a real run |
| `userReservedFilter` | Tested | T2/%s/filters | a filter is lost | – | a real run |

## helpers

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `computeUnits` | Tested | T1/go/program/batch/TestComputeUnits<br>T1/go/program/batch/TestSplitBatches_UnknownKind | the size is not used<br>and 3 more | – | a real run |
| `findCause` | Tested | T6/${name}/%s<br>T1/go/auth/auth/TestVerifyMetadata<br>T3/cost-preview<br>and 22 more | findCause looks at the first error only | – | a real run |
| `live` | Verified | T6/live-session<br>T1/go/program/program/TestLive | a listing never ends<br>and 2 more | T6/live-session (2026-12-24, devnet) | – |
| `nodeUri` | Tested | T1/program-texts<br>T9/property-texts | a country stays in lower case<br>and 4 more | – | a real run |
| `parseCountry` | Tested | T1/program-texts<br>T9/property-texts | a country stays in lower case<br>and 4 more | – | a real run |
| `parseEvents` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | events are taken from other programs, not from ours | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `parseId` | Tested | T1/program-texts<br>T9/property-texts | a country stays in lower case<br>and 4 more | – | a real run |
| `providerUri` | Verified | T1/program-texts | a country stays in lower case<br>and 5 more | T12/example sell-a-plan (2026-12-24, devnet) | – |
| `sortedUniqueSubjects` | Verified | T3/dvpn/channel-errors<br>T1/go/program/batch/TestSplitBatches<br>T1/go/program/client/TestClient_RemainingAccounts_WritableNonSigners<br>and 1 more | batches are sorted by text<br>and 7 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `splitBatches` | Tested | T1/go/program/batch/TestSplitBatches<br>T1/go/program/batch/TestSplitBatches_UnknownKind<br>T9/property-batches | batches are sorted by text<br>and 7 more | – | a real run |
| `streamAccrued` | Verified | T3/dvpn/stream-channel-life-cycle<br>T1/go/program/program/TestStreamAccrued<br>T2/stream-accrued-edges<br>and 1 more | a stream has no limit<br>and 6 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `streamEvents` | Tested | T1/go/core/logs/TestStreamEvents<br>T5/grant-life-cycle<br>T13/redaction: the server of the subscriptions | – | T5/grant-life-cycle (2026-12-24, devnet) | a red proof |

## keys

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `create` | Tested | T1/go/key/key/TestCreate_RefusesExisting<br>T1/key-file-keygen-form<br>T13/redaction: what the caller gives<br>and 1 more | the array form is not recognised<br>and 7 more | – | a real run |
| `load` | Verified | T1/go/key/key/TestCreate_RefusesExisting<br>T1/go/key/key/TestSave<br>T1/key-file-keygen-form<br>and 9 more | the array form is not recognised<br>and 16 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 5 more | – |
| `save` | Tested | T1/go/key/key/TestSave<br>T1/key-file-keygen-form | the array form is not recognised<br>and 10 more | – | a real run |

## node-transport

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `newNodeTransport` | Verified | T1/go/api/transport/TestNewPinnedHTTPClient<br>T1/go/api/transport/TestNewPinnedHTTPClient_RefusesRedirect<br>T6/node-transport<br>and 7 more | every certificate is refused | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |

## nodeapi

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `NodeApi.closeSession` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 2 more | closeSession asks another path | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `NodeApi.getChannel` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | getChannel asks another path | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `NodeApi.getHealth` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T1/go/nodeapi/nodeapi/TestRegisterRoutes_SignedAndUnsigned<br>and 5 more | getHealth asks another path | T6/live-session (2026-12-24, devnet) | – |
| `NodeApi.getLease` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon | getLease asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `NodeApi.getLeaseEvents` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon | getLeaseEvents asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `NodeApi.getMetadata` | Tested | T6/${name}/%s<br>has every operation of ${name} | getMetadata asks another path | – | a real run |
| `NodeApi.getSession` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 2 more | getSession asks another path | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248) | – |
| `NodeApi.getSessionEvents` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T6/live-session | getSessionEvents asks another path | T6/live-session (2026-12-24, devnet) | – |
| `NodeApi.openSession` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 2 more | openSession asks another path | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `NodeApi.sendChannelVoucher` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 2 more | sendChannelVoucher asks another path<br>and 1 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `NodeApi.sendLeaseVoucher` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon | sendLeaseVoucher asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `decodeEvent` | Tested | T6/${name}/%s<br>has every operation of ${name}<br>T1/go/nodeapi/events/TestDecodeEvent<br>and 2 more | a comment is read<br>and 5 more | – | a real run |
| `decodeEvents` | Verified | T1/go/api/event/TestEventDecoder_Next<br>T1/go/api/event/TestEventDecoder_Next_Fields<br>T1/go/api/event/TestEventDecoder_Next_LongData<br>and 11 more | a line has no limit<br>and 24 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `decodeValue` | Verified | decodeValue<br>T7/live-daemon<br>T6/live-ticket | the smallest number is not looked at<br>and 2 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `discover` | Verified | T7/live-daemon<br>T6/live-ticket<br>T6/live-session<br>and 3 more | the api urls are not looked at<br>and 6 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `encodeValue` | Verified | T1/schemas/payloads<br>T7/live-daemon<br>T6/live-ticket<br>and 6 more | a repeated name is taken<br>and 9 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `newInsecureClient` | Tested | T1/go/nodeapi/nodeapi/TestRegisterRoutes_SignedAndUnsigned<br>T1/go/nodeapi/nodeapi/TestNewInsecureClient_RejectsInvalidResponse<br>T1/go/nodeapi/nodeapi/TestNewInsecureClient_Retry<br>and 1 more | the url of a node is counted from 1 | – | a real run |
| `newPinnedClient` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T1/go/nodeapi/nodeapi/TestRegisterRoutes_SignedAndUnsigned<br>and 6 more | another permission is asked for<br>and 3 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `verifyMetadata` | Tested | T1/go/nodeapi/nodeapi/TestVerifyMetadata<br>T1/go/nodeapi/nodeapi/TestVerifyMetadata_FutureAndOverlong | the subject is taken from the metadata<br>and 7 more | – | a real run |

## paymaster

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Kora.address` | Tested | T13/redaction: the chain server: %s<br>T13/redaction: what the caller gives<br>Kora.address | the source step is not named<br>and 1 more | – | a real run |
| `Kora.feeTransfer` | Tested | T13/redaction: the chain server: %s<br>Kora.feeTransfer | the source step is not named<br>and 1 more | – | a real run |
| `Kora.sign` | Tested | Kora.sign (T1/go/paymaster/kora/TestKora_Sign_ReportsDisabledMethod) | the source step is not named<br>and 1 more | – | a real run |
| `new Kora` | Tested | T13/redaction: the chain server: %s<br>T13/redaction: what the caller gives<br>new Kora<br>and 4 more | the source step is not named<br>and 1 more | – | a real run |

## providerapi

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `ProviderApi.getHealth` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | getHealth asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `ProviderApi.getMetadata` | Tested | T6/${name}/%s<br>has every operation of ${name} | getMetadata asks another path | – | a real run |
| `ProviderApi.getNodes` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 4 more | getNodes asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `ProviderApi.getPlanNodes` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | getPlanNodes asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `ProviderApi.issueTicket` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 3 more | issueTicket asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `discover` | Verified | T7/live-daemon<br>T6/live-ticket<br>T1/go/providerapi/providerapi/TestDiscover<br>and 1 more | the api urls are not looked at<br>and 6 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `newInsecureClient` | Tested | T6/${name}/%s<br>has every operation of ${name}<br>the parts of the SDK alone<br>and 1 more | another permission is asked for<br>and 3 more | – | a real run |
| `newPinnedClient` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 4 more | another permission is asked for<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248) | – |
| `verifyMetadata` | Tested | T1/go/providerapi/providerapi/TestVerifyMetadata<br>T1/go/providerapi/providerapi/TestVerifyMetadata_FutureAndOverlong | the subject is taken from the metadata<br>and 7 more | – | a real run |

## rpc

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `ConnectedRpcClient.transport` | Tested | T1/go/cli/door/TestDoor_CountsEachCallOfABatch<br>T4/null-answer<br>T4/silent-server<br>and 5 more | other default values<br>and 2 more | – | a real run |
| `Door.calls` | Tested | T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window)<br>T1/go/cli/door_limit_internal/TestDoor_TheSameBurstIsRefusedWithoutLimits<br>T4/http-402-credit<br>and 9 more | the limits are switched off<br>and 16 more | – | a real run |
| `Door.count` | Exists | – | – | – | a test that calls it, a red proof, a real run |
| `Door.leave` | Exists | – | – | – | a test that calls it, a red proof, a real run |
| `Door.pass` | Exists | – | – | – | a test that calls it, a red proof, a real run |
| `Door.random` | Exists | – | – | – | a test that calls it, a red proof, a real run |
| `Door.setLog` | Tested | T1/go/cli/door_internal/TestDoor_OutOfCredit | without credit the call goes on | – | a real run |
| `connect` | Verified | T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment<br>T7/live-daemon<br>T5/grant-life-cycle<br>and 8 more | the configuration is not checked<br>and 2 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 5 more | – |
| `defaultRpcConfig` | Verified | T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire)<br>T1/go/cli/door/TestDoor_CountsEachCallOfABatch<br>T1/go/cli/door/TestDoor_ACallThatNeverLeftIsNotCounted<br>and 24 more | mainnet has a default address<br>and 7 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 5 more | – |
| `newClient` | Tested | T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire)<br>T1/go/cli/door/TestDoor_CountsEachCallOfABatch<br>T1/go/cli/door/TestDoor_ACallThatNeverLeftIsNotCounted<br>and 12 more | other default values<br>and 3 more | – | a real run |
| `withLane` | Tested | withLane and withDeadline | the lane inside wins over the outer one<br>and 1 more | – | a real run |

## sdk.admin

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Admin.acceptAuthority` | Verified | T3/dvpn/governance | acceptAuthority uses another builder | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Admin.initializeConfig` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 19 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `Admin.proposeAuthority` | Tested | T3/dvpn/governance | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `Admin.setParams` | Tested | T3/dvpn/governance<br>T1/sdk-fills-in | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `Admin.setPausedMask` | Tested | T3/check-agrees/channel<br>T3/check-agrees/subscription<br>T3/dvpn/governance<br>and 4 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `Admin.setTreasury` | Tested | T3/dvpn/governance | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `Admin.sweepConfigFees` | Tested | T3/dvpn/governance | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `newAdmin` | Tested | the parts of the SDK alone | – | – | a red proof, a real run |

## sdk.operator

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Operator.closeLease` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.closeNode` | Tested | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/governance<br>T3/dvpn/grants<br>and 10 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `Operator.closePlan` | Tested | T3/dvpn/grants<br>T3/dvpn/plans<br>T7/live-daemon<br>and 4 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.closeProvider` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-errors<br>T3/dvpn/provider-life-cycle<br>and 7 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | a red proof |
| `Operator.delistNode` | Verified | T3/check-agrees/channel<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 6 more | delistNode uses another builder | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Operator.delistPlan` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/plans<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.delistProvider` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 6 more | delistProvider uses another builder | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `Operator.fundLeases` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.listNode` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 14 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 3 more | a red proof |
| `Operator.listPlan` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 5 more | listPlan uses another builder | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | – |
| `Operator.listProvider` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | a red proof |
| `Operator.openLease` | Tested | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 2 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.openNode` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 16 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 3 more | a red proof |
| `Operator.openPlan` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 6 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | a red proof |
| `Operator.openProvider` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 9 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | a red proof |
| `Operator.redeemChannelStreams` | Tested | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/governance<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.redeemChannelVouchers` | Tested | T3/dvpn/channel-errors<br>T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.redeemLeaseStreams` | Verified | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T5/dvpn/market | redeemLeaseStreams uses another builder | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `Operator.redeemLeaseVouchers` | Verified | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T5/dvpn/market | redeemLeaseVouchers uses another builder | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `Operator.startCloseLease` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 5 more | startCloseLease uses another builder | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `Operator.sweepNodeFees` | Verified | T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>T5/dvpn/market | sweepNodeFees uses another builder | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `Operator.sweepProviderFees` | Tested | T3/dvpn/subscription-life-cycle<br>T5/dvpn/market | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.updateNode` | Tested | T3/dvpn/grants<br>T3/dvpn/node-life-cycle<br>T5/dvpn/market<br>and 2 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.updatePlan` | Tested | T3/dvpn/grants<br>T3/dvpn/plans<br>T5/dvpn/market<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T12/example sell-a-plan (2026-12-24, devnet)<br>and 2 more | a red proof |
| `Operator.updateProvider` | Tested | T3/dvpn/grants<br>T3/dvpn/provider-life-cycle<br>T5/dvpn/market<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.withdrawNodeBond` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 8 more | withdrawNodeBond uses another builder | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Operator.withdrawNodeRevenue` | Tested | T3/dvpn/grants<br>T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>and 1 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `Operator.withdrawProviderBalance` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T5/dvpn/market | withdrawProviderBalance uses another builder | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `Operator.withdrawProviderBond` | Tested | T3/dvpn/grants<br>T3/dvpn/provider-life-cycle<br>T7/live-daemon<br>and 4 more | – | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file)<br>and 1 more | a red proof |
| `Operator.withdrawProviderRevenue` | Tested | T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>T5/dvpn/market | – | T5/dvpn/market (2026-12-24, devnet)<br>T12/example sell-a-plan (2026-12-24, devnet)<br>and 2 more | a red proof |
| `newOperator` | Tested | the parts of the SDK alone | – | – | a red proof, a real run |

## sdk.read

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `AccountReader.decode` | Exists | – | – | – | a test that calls it, a red proof, a real run |
| `AccountReader.fetch` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 19 more | a missing account is not named<br>and 11 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 6 more | – |
| `AccountReader.fetchBatch` | Tested | T1/core-fetch<br>T1/batch-101-addresses<br>T1/batch-one-missing<br>and 2 more | a missing account is not named<br>and 16 more | – | a real run |
| `AccountReader.fetchMaybeBatch` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T1/core-fetch<br>T1/batch-101-addresses<br>and 7 more | a missing account is not named<br>and 16 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 5 more | – |
| `AccountReader.find` | Verified | T1/core-fetch<br>T4/size-filter-on-wire<br>T4/answer-from-older-slot<br>and 8 more | a missing account is not named<br>and 16 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 5 more | – |
| `Client.accountInfos` | Verified | T3/check-agrees/subscription<br>T3/distributor/claim<br>T3/distributor/vesting<br>and 8 more | a right that is missing passes | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `Client.associatedTokenAddress` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 13 more | the old token program<br>and 5 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `Client.checkMint` | Tested | T1/go/program/client/TestClient_Config | the network name is not checked<br>and 3 more | – | a real run |
| `Client.config` | Verified | T3/dvpn/initialize-config<br>T3/dvpn/governance<br>T7/live-daemon<br>and 7 more | the network name is not checked<br>and 3 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 7 more | – |
| `Client.createTokenAccount` | Tested | T3/receiver-without-token-account<br>T3/rent-from-chain<br>T3/cost-preview<br>and 1 more | a token account is created with the other instruction<br>and 4 more | – | a real run |
| `Client.findGrant` | Tested | T1/go/program/client/TestClient_FindGrant<br>T1/go/program/client/TestClient_FindGrant_ExpiredOrForeignAccountAbsent | a grant for every subject is not looked for<br>and 9 more | – | a real run |
| `Client.findOpenChannels` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/find-channels<br>T1/find-open-channels<br>and 1 more | the generated program id is used<br>and 11 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Client.grantAddress` | Tested | T1/go/program/client/TestClient_FindGrant<br>T1/go/program/client/TestClient_GrantAddress_OwnerNeedsNone | a grant for every subject is not looked for<br>and 8 more | – | a real run |
| `Client.hasGrant` | Tested | T1/go/program/client/TestClient_FindGrant<br>T1/grant-expiry-chain-time | a grant for every subject is not looked for<br>and 10 more | – | a real run |
| `Client.rentOf` | Tested | T3/rent-from-chain<br>T3/cost-preview<br>Client.rentOf | the payer does not sign for the token account<br>and 5 more | – | a real run |
| `Client.vaultAddress` | Tested | T1/client-token-accounts<br>T4/check-before-channel<br>T4/check-before-subscription | the old token program | – | a real run |
| `new Client` | Tested | the parts of the SDK alone<br>Client.createTokenAccount<br>Client.rentOf<br>and 10 more | the network name is not checked<br>and 35 more | – | a real run |
| `newSentinel` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 39 more | newSentinel gives the user the parts of the admin | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 8 more | – |
| `watch` | Tested | T1/go/core/watch/TestWatch<br>T13/redaction: the server of the subscriptions | – | – | a red proof, a real run |

## sdk.user

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `User.checkChannel` | Verified | T3/check-agrees/channel<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | another pause stops channels<br>and 12 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 3 more | – |
| `User.checkSubscription` | Verified | T3/check-agrees/subscription<br>T7/live-daemon<br>T5/dvpn/market<br>and 3 more | another pause stops subscriptions<br>and 11 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `User.closeChannel` | Tested | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 9 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | a red proof |
| `User.closeGrant` | Verified | T3/dvpn/grants<br>T5/grant-life-cycle | closeGrant uses another builder | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `User.closeSubscription` | Tested | T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>T3/dvpn/subscription-close<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `User.fundChannels` | Tested | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 3 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `User.openChannel` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 14 more | another pause stops channels<br>and 12 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 4 more | – |
| `User.openGrant` | Tested | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/check-agrees/channel<br>and 5 more | – | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `User.openSubscription` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | another pause stops subscriptions<br>and 11 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 3 more | – |
| `User.startCloseChannel` | Tested | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/find-channels<br>and 6 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `User.updateGrant` | Tested | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T5/grant-life-cycle<br>and 1 more | – | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | a red proof |
| `User.withdrawBalance` | Tested | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/grants<br>and 5 more | – | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | a red proof |
| `newUser` | Tested | the parts of the SDK alone | – | – | a red proof, a real run |

## session

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `session.amountOf` | Tested | T9/property-money<br>T1/go/session/session/TestUsage_Amount<br>T2/tolerance-headroom-usage-edges | owed rounds down<br>and 12 more | – | a real run |
| `session.headroom` | Tested | T9/property-money<br>T1/go/session/session/TestHeadroom<br>T2/tolerance-headroom-usage-edges | owed rounds down<br>and 12 more | – | a real run |
| `session.owed` | Verified | T7/live-daemon<br>T6/live-session<br>T9/property-money<br>and 4 more | owed rounds down<br>and 10 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `session.parseBasis` | Tested | T1/go/session/session/TestBasis_MarshalText | every basis is accepted | – | a real run |
| `session.prepayBlock` | Verified | T7/live-daemon<br>T6/live-session<br>T9/property-money<br>and 1 more | owed rounds down<br>and 14 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `session.termsOf` | Verified | T7/live-daemon<br>T6/live-session<br>T14/compiler<br>and 1 more | termsOf swaps the prices | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `session.tolerance` | Tested | T9/property-money<br>T1/go/session/session/TestTolerance<br>T2/tolerance-headroom-usage-edges | owed rounds down<br>and 12 more | – | a real run |
| `session.unitOf` | Tested | T1/go/session/fuzz/FuzzOwed | owed rounds down<br>and 1 more | – | a real run |
| `session.validateTerms` | Tested | T1/go/session/session/TestTerms_Validate | every basis is accepted<br>and 1 more | – | a real run |

## tx

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Sender.preview` | Tested | T3/cost-preview<br>T13/redaction: the chain server: %s<br>Sender.preview<br>and 2 more | a preview does not check the network<br>and 3 more | – | a real run |
| `Sender.rentPayer` | Tested | Sender.rentPayer (T1/go/tx/paymaster/TestSender_RentPayer)<br>paymaster failure: %s (T1/go/tx/paymaster/TestSender_Send_PaymasterFailure, T4/paymaster-changes-message) | – | – | a red proof, a real run |
| `Sender.send` | Verified | T3/receiver-without-token-account<br>T3/rent-from-chain<br>T3/cost-preview<br>and 34 more | a preview does not check the network<br>and 3 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 5 more | – |
| `Sender.settle` | Tested | T5/grant-life-cycle<br>T13/redaction: the chain server: %s<br>Sender.settle (T1/go/tx/inflight/TestSender_Settle, T4/crash-after-send) | – | T5/grant-life-cycle (2026-12-24, devnet) | a red proof |
| `new Sender` | Verified | T3/receiver-without-token-account<br>T3/rent-from-chain<br>T3/cost-preview<br>and 40 more | a preview does not check the network<br>and 3 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 5 more | – |
| `settle` | Exists | – | – | – | a test that calls it, a red proof, a real run |

## voucher

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `voucher.channelMessage` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/node-life-cycle<br>and 9 more | wrong channel domain<br>and 10 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 4 more | – |
| `voucher.leaseMessage` | Verified | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T7/live-daemon<br>and 5 more | wrong channel domain<br>and 7 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 3 more | – |
| `voucher.sign` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/lease-life-cycle<br>and 9 more | wrong channel domain<br>and 10 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 4 more | – |
| `voucher.verify` | Verified (Go vectors) | T9/property-vouchers<br>T1/go/voucher/voucher/TestSign_RoundTrip<br>T1/go/voucher/voucher/TestVerify_SignatureVectors<br>and 1 more | wrong channel domain<br>and 9 more | – | – |
