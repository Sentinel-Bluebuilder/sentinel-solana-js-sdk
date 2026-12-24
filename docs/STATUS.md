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
| auth | Tested | 17 | 5 | 6 | 6 | 0 |
| daemon | Tested | 32 | 27 | 0 | 5 | 0 |
| distributor | Tested | 23 | 21 | 0 | 2 | 0 |
| dvpn | Tested | 108 | 59 | 0 | 49 | 0 |
| dvpn/filters | Tested | 138 | 12 | 0 | 126 | 0 |
| helpers | Verified | 12 | 12 | 0 | 0 | 0 |
| keys | Tested | 3 | 1 | 0 | 2 | 0 |
| node-transport | Verified | 1 | 1 | 0 | 0 | 0 |
| nodeapi | Tested | 20 | 15 | 0 | 5 | 0 |
| paymaster | Tested | 4 | 3 | 0 | 1 | 0 |
| providerapi | Tested | 9 | 6 | 0 | 3 | 0 |
| rpc | Tested | 7 | 6 | 0 | 1 | 0 |
| sdk.admin | Tested | 8 | 7 | 0 | 1 | 0 |
| sdk.operator | Tested | 31 | 30 | 0 | 1 | 0 |
| sdk.read | Verified | 18 | 18 | 0 | 0 | 0 |
| sdk.user | Tested | 13 | 12 | 0 | 1 | 0 |
| session | Verified (Go vectors) | 9 | 3 | 6 | 0 | 0 |
| tx | Verified | 5 | 5 | 0 | 0 | 0 |
| voucher | Verified (Go vectors) | 4 | 3 | 1 | 0 | 0 |
| **all** | | 462 | 246 | 13 | 203 | 0 |

## Used in README.md and the examples, and not Verified

Nothing.

## Ids of the test plan

1032 ids, 90 open: no test file has them. 460 are there only as a pattern, such as `T3/$name`.

- T1: 4: `T1/go/paymaster/integration/TestSender_Send_OpensAndClosesGrantWithoutSOL`, `T1/go/program/integration/TestClient_OpenNodeAndDiscover`, `T1/go/tx/integration/TestSend_ConfirmsOverWebsocket`, `T1/go/tx/integration/TestSend_WithFixedPriorityFee`
- T2: 35: `T2/dvpn/account/Channel`, `T2/dvpn/address/Channel`, `T2/dvpn/account/Config`, `T2/dvpn/address/Config`, `T2/dvpn/account/Grant`, `T2/dvpn/address/Grant`, `T2/dvpn/account/Lease`, `T2/dvpn/address/Lease`, `T2/dvpn/account/Node`, `T2/dvpn/address/Node`, `T2/dvpn/account/NodeUnbonding`, `T2/dvpn/address/NodeUnbonding`, `T2/dvpn/account/Plan`, `T2/dvpn/address/Plan`, `T2/dvpn/account/Provider`, `T2/dvpn/address/Provider`, `T2/dvpn/account/ProviderUnbonding`, `T2/dvpn/address/ProviderUnbonding`, `T2/dvpn/account/Subscription`, `T2/dvpn/address/Subscription`, `T2/dvpn/account/User`, `T2/dvpn/address/User`, `T2/distributor/account/ClaimBitmap`, `T2/distributor/address/ClaimBitmap`, `T2/distributor/account/Config`, `T2/distributor/address/Config`, `T2/distributor/account/Roots`, `T2/distributor/address/Roots`, `T2/distributor/account/ScheduleBuffer`, `T2/distributor/address/ScheduleBuffer`, `T2/distributor/account/VestingState`, `T2/distributor/address/VestingState`, `T2/paid-seconds-edges`, `T2/priority-fee-edges`, `T2/transaction-v1-message`
- T4: 1: `T4/server-behind`
- T5: 8: `T5/dvpn/close_grant`, `T5/dvpn/close_node`, `T5/dvpn/delist_node`, `T5/dvpn/open_grant`, `T5/dvpn/update_grant`, `T5/dvpn/withdraw_node_bond`, `T5/transaction/v1`, `T5/transaction/v0`
- T7: 13: `T7/ListNodeSessions`, `T7/GetNodeSession`, `T7/CloseNodeSession`, `T7/ListPositions`, `T7/ListRedemptions`, `T7/RedeemNow`, `T7/ListRosterNodes`, `T7/AddRosterNodes`, `T7/RemoveRosterNodes`, `T7/ListLeases`, `T7/ListIssuedTickets`, `T7/ProbeNow`, `T7/KeepNow`
- T8: 14: `T8/node-22`, `T8/node-24`, `T8/node-26`, `T8/bun`, `T8/chromium`, `T8/firefox`, `T8/webkit`, `T8/bundle-vite`, `T8/bundle-next`, `T8/bundle-webpack`, `T8/system-windows`, `T8/system-macos`, `T8/system-linux`, `T8/two-tabs`
- T9: 1: `T9/mutation`
- T10: 1: `T10/no-rent-number`
- T12: 2: `T12/no-airdrop-call`, `T12/no-browser-storage`
- T13: 3: `T13/audit`, `T13/secret-scan`, `T13/fuzz-parsers`
- T14: 5: `T14/unknown-change`, `T14/wrong-unit`, `T14/unchecked-payment`, `T14/wrong-audience`, `T14/bigint-only`
- T15: 3: `T15/openapi-drift`, `T15/proto-drift`, `T15/go-drift`

## auth

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `auth.authorize` | Tested | T1/go/auth/auth/TestAuthorize<br>T6/live-metadata<br>T6/live-provider-metadata | the signature step is not named<br>and 6 more | – | a real run |
| `auth.decodeSignedMessage` | Tested | T1/go/auth/auth/TestSignMessage<br>T6/live-metadata | the signature step is not named<br>and 6 more | – | a real run |
| `auth.decodeTicket` | Verified | T1/go/auth/fuzz/FuzzDecodeTicket<br>T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes<br>T1/go/auth/ticket/TestSignedTicket_Encode<br>and 5 more | base64 is not named<br>and 13 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `auth.encodeSignedTicket` | Verified (Go vectors) | T1/go/auth/fuzz/FuzzDecodeTicket<br>T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes<br>T1/go/auth/ticket/TestSignedTicket_Encode<br>and 4 more | base64 is not named<br>and 15 more | – | – |
| `auth.encodeSignedTicketRequest` | Verified | T1/go/auth/ticket/TestSignedTicket_WireContract<br>T1/go/auth/ticket/TestVerifyTicketRequest<br>T2/bytes-ticket-request<br>and 3 more | base64 is not named<br>and 6 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `auth.encodeTicket` | Verified (Go vectors) | T2/bytes-ticket<br>T9/property-codecs<br>T9/property-tickets | base64 is not named<br>and 7 more | – | – |
| `auth.encodeTicketRequest` | Verified (Go vectors) | T1/go/auth/ticket/TestVerifyTicketRequest<br>T2/bytes-ticket-request<br>T9/property-codecs<br>and 1 more | base64 is not named<br>and 7 more | – | – |
| `auth.hashTicket` | Verified | T2/bytes-ticket<br>T7/live-daemon | base64 is not named<br>and 4 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `auth.newDomain` | Verified (Go vectors) | T1/go/auth/auth/TestNewDomain<br>T1/go/voucher/voucher/TestDomainChannel_Pinned<br>T1/go/voucher/voucher/TestDomainLease_Pinned | the signature step is not named<br>and 7 more | – | – |
| `auth.sha256` | Verified (Go vectors) | T1/go/auth/auth/TestVerifyMetadata<br>T2/bytes-%s-metadata<br>T1/go/auth/request/TestRequestMessage<br>and 3 more | the signature step is not named<br>and 21 more | – | – |
| `auth.sign` | Verified (Go vectors) | T1/go/auth/auth/TestVerify<br>T1/go/auth/auth/TestVerifyMetadata<br>T2/bytes-%s-metadata<br>and 3 more | the signature step is not named<br>and 21 more | – | – |
| `auth.signTicketRequest` | Verified | T1/go/auth/ticket/TestSignedTicket_WireContract<br>T1/go/auth/ticket/TestVerifyTicketRequest<br>T2/bytes-ticket-request<br>and 3 more | base64 is not named<br>and 7 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `auth.unixSeconds` | Tested | T6/live-metadata<br>T6/live-provider-metadata<br>the numbers that others count on | a time before 1970 is cut the wrong way<br>and 1 more | – | a real run |
| `auth.verify` | Tested | ApiCaller<br>T1/go/auth/auth/TestVerify<br>T1/go/auth/request/TestVerifyRequest<br>and 3 more | the signature step is not named<br>and 6 more | – | a real run |
| `auth.verifyMetadata` | Tested | T1/go/auth/auth/TestVerifyMetadata<br>T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow<br>T1/go/auth/fuzz/FuzzVerifyMetadata_Window<br>and 1 more | the signature step is not named<br>and 21 more | – | a real run |
| `auth.verifySignedMessage` | Tested | T1/go/auth/auth/TestSignMessage<br>T2/bytes-%s-metadata<br>T6/live-metadata | the signature step is not named<br>and 9 more | – | a real run |
| `auth.verifyTicket` | Verified | T1/go/auth/ticket/TestVerifyTicket<br>T6/live-ticket<br>T9/property-tickets | base64 is not named<br>and 10 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248) | – |

## daemon

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Daemon.client.getSession` | Verified | T7/every-call<br>T7/errors<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/StartSession, T7/WatchSession, T7/GetSession, T7/StopSession, T7/live-daemon, T5/sweep (2026-12-24, devnet, daemon of public run 51581394248, own network namespaces) | – |
| `Daemon.client.listChannels` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.client.listSessions` | Verified | T7/every-call<br>T7/daemon-folders<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.client.listTickets` | Verified | T7/every-call<br>T7/errors<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.client.startSession` | Verified | T7/every-call<br>T7/calls<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/StartSession, T7/WatchSession, T7/GetSession, T7/StopSession, T7/live-daemon, T5/sweep (2026-12-24, devnet, daemon of public run 51581394248, own network namespaces) | – |
| `Daemon.client.stopSession` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/StartSession, T7/WatchSession, T7/GetSession, T7/StopSession, T7/live-daemon, T5/sweep (2026-12-24, devnet, daemon of public run 51581394248, own network namespaces) | – |
| `Daemon.client.watchSession` | Verified | T7/every-call<br>T7/errors<br>T7/watch<br>and 1 more | the service of the daemon is another one<br>and 3 more | T7/StartSession, T7/WatchSession, T7/GetSession, T7/StopSession, T7/live-daemon, T5/sweep (2026-12-24, devnet, daemon of public run 51581394248, own network namespaces) | – |
| `Daemon.close` | Verified | T7/errors<br>T7/watch<br>T7/daemon-folders<br>and 1 more | close leaves the connection open<br>and 2 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.daemon.getVersion` | Verified | T7/every-call<br>T7/calls<br>T7/errors<br>and 2 more | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.closeNodeSession` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.getNodeInfo` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.getNodeSession` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.heartbeatNow` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.listNodeSessions` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.listPositions` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.listRedemptions` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.redeemNow` | Verified | T7/every-call<br>T7/calls<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.node.syncConfigNow` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.provider.addRosterNodes` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.provider.getProviderInfo` | Verified | T7/every-call<br>T7/calls<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.provider.keepNow` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.provider.listIssuedTickets` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.provider.listLeases` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.provider.listRosterNodes` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.provider.probeNow` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `Daemon.provider.removeRosterNodes` | Verified | T7/every-call<br>T7/live-daemon | the service of the daemon is another one<br>and 3 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `connectDaemon` | Verified | T7/every-call<br>T7/surface<br>T7/calls<br>and 5 more | the options of a daemon are not looked at<br>and 4 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `endpointOf` | Tested | T1/go/daemon/instance/instance/TestStateRoot<br>T7/daemon-folders | endpointOf names another file<br>and 1 more | – | a real run |
| `listInstances` | Tested | T1/go/daemon/instance/instance/TestList<br>T7/daemon-folders | listInstances does not sort<br>and 2 more | – | a real run |
| `parseTag` | Tested | T1/go/daemon/instance/instance/TestParse<br>T7/daemon-folders | parseTag takes a leading zero<br>and 1 more | – | a real run |
| `roleOf` | Tested | T1/go/daemon/instance/instance/TestTag<br>T7/daemon-folders | roleOf takes a provider for a node | – | a real run |
| `stateRoot` | Tested | T1/go/daemon/instance/instance/TestStateRoot<br>T7/daemon-folders | stateRoot names another folder on Linux<br>and 1 more | – | a real run |

## distributor

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `findBitmapPda` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 3 more | claim bitmap shard big-endian<br>and 1 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `findConfigPda` | Verified | T3/distributor/genesis<br>T3/distributor/last-step | findConfigPda uses another seed (2) | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `findRootsPda` | Verified | T3/distributor/genesis | findRootsPda uses another seed | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `findScheduleBufferPda` | Verified | T3/distributor/schedule-buffer | findScheduleBufferPda uses another seed | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `findVaultAuthorityPda` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | findVaultAuthorityPda uses another seed | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `findVestingStatePda` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 2 more | findVestingStatePda uses another seed | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getClaimInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 1 more | claim: names the classic token program<br>and 3 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getCloseBitmapInstructionAsync` | Verified | T3/distributor/genesis<br>T3/distributor/only-the-authority | genesis: a closed bitmap is another one | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getFinalizeGenesisInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | last-step: the commitment is not sent | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getInitializeBitmapInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | genesis: the claims of a bitmap are one less | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getInitializeConfigInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | getInitializeConfigInstructionAsync has another discriminator, distributor | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getInitializeRootsInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | getInitializeRootsInstructionAsync has another discriminator, distributor | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getSetTotalClaimableInstructionAsync` | Verified | T3/distributor/genesis<br>T3/distributor/only-the-authority<br>T3/distributor/last-step | genesis: the total is not sent | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getStageAbandonInstructionAsync` | Verified | T3/distributor/schedule-buffer | schedule-buffer: another leaf is given up | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getStageFinalizeInstructionAsync` | Verified | T3/distributor/schedule-buffer | schedule-buffer: the hash is not sent | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getStageInitInstructionAsync` | Verified | T3/distributor/schedule-buffer | schedule-buffer: the length is one less | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getStageWriteInstructionAsync` | Verified | T3/distributor/schedule-buffer | schedule-buffer: every piece goes to the beginning | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getSweepVaultExcessInstructionAsync` | Verified | T3/distributor/genesis<br>T3/distributor/only-the-authority | the default is the classic token program<br>and 1 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getWithdrawVestedInstructionAsync` | Verified | T3/distributor/vesting<br>T3/distributor/schedule-buffer | vesting: a withdrawal names the classic token program | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `getWriteRootsChunkInstructionAsync` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 4 more | genesis: a chunk of roots has no start | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `parseDistributorEvent` | Verified | T3/distributor/claim<br>T3/distributor/vesting<br>T2/%s/events<br>and 1 more | event: the parser gives VestedWithdrawn another name | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126) | – |
| `parseLeafClaimedEvent` | Tested | T3/distributor/claim<br>T3/distributor/vesting<br>T2/%s/events | parseLeafClaimedEvent takes other bytes | – | a real run |
| `parseVestedWithdrawnEvent` | Tested | T3/distributor/claim<br>T3/distributor/vesting<br>T2/%s/events | parseVestedWithdrawnEvent takes other bytes | – | a real run |

## dvpn

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `findChannelPda` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 14 more | findChannelPda uses another seed | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `findConfigPda` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 38 more | findConfigPda uses another seed | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 4 more | – |
| `findGrantPda` | Verified | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/check-agrees/channel<br>and 10 more | findGrantPda uses another seed | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `findLeasePda` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 1 more | findLeasePda uses another seed | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `findNodePda` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 17 more | findNodePda uses another seed | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `findNodeUnbondingPda` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/governance<br>T3/dvpn/grants<br>and 9 more | findNodeUnbondingPda uses another seed | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 8 more | – |
| `findPlanPda` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 5 more | findPlanPda uses another seed | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 6 more | – |
| `findProviderPda` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | findProviderPda uses another seed | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 6 more | – |
| `findProviderUnbondingPda` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-errors<br>T3/dvpn/provider-life-cycle<br>and 6 more | findProviderUnbondingPda uses another seed | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 8 more | – |
| `findSubscriptionPda` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>and 6 more | findSubscriptionPda uses another seed | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `findUserPda` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 13 more | findUserPda uses another seed | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 8 more | – |
| `getAcceptAuthorityInstructionAsync` | Verified | T3/dvpn/governance | getAcceptAuthorityInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getCloseChannelInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 10 more | an account left out becomes the system program | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 4 more | – |
| `getCloseGrantInstruction` | Verified | T3/dvpn/grants<br>T5/grant-life-cycle | getCloseGrantInstruction has another discriminator | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `getCloseLeaseInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 5 more | getCloseLeaseInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `getCloseNodeInstructionAsync` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/governance<br>T3/dvpn/grants<br>and 10 more | getCloseNodeInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getClosePlanInstruction` | Verified | T3/dvpn/grants<br>T3/dvpn/plans<br>T7/live-daemon<br>and 4 more | getClosePlanInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `getCloseProviderInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-errors<br>T3/dvpn/provider-life-cycle<br>and 7 more | getCloseProviderInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file)<br>and 1 more | – |
| `getCloseSubscriptionInstruction` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>and 7 more | getCloseSubscriptionInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `getDelistNodeInstruction` | Verified | T3/check-agrees/channel<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 6 more | getDelistNodeInstruction has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getDelistPlanInstruction` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/plans<br>and 5 more | getDelistPlanInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `getDelistProviderInstruction` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 6 more | getDelistProviderInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `getFundChannelsInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 5 more | getFundChannelsInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getFundLeasesInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 1 more | getFundLeasesInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getInitializeConfigInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 21 more | getInitializeConfigInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getListNodeInstruction` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 15 more | getListNodeInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | – |
| `getListPlanInstruction` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 5 more | getListPlanInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `getListProviderInstruction` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | getListProviderInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `getOpenChannelInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/check-agrees/channel<br>and 1 more | one discriminator byte | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getOpenGrantInstructionAsync` | Verified | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/check-agrees/channel<br>and 6 more | getOpenGrantInstructionAsync has another discriminator | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `getOpenLeaseInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 2 more | getOpenLeaseInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getOpenNodeInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 18 more | getOpenNodeInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `getOpenPlanInstructionAsync` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 6 more | getOpenPlanInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 6 more | – |
| `getOpenProviderInstructionAsync` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 9 more | getOpenProviderInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 6 more | – |
| `getOpenSubscriptionInstructionAsync` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | getOpenSubscriptionInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `getProposeAuthorityInstructionAsync` | Verified | T3/dvpn/governance | getProposeAuthorityInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getRedeemChannelStreamsInstructionAsync` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/governance<br>and 2 more | getRedeemChannelStreamsInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getRedeemChannelVouchersInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/node-life-cycle<br>and 3 more | getRedeemChannelVouchersInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getRedeemLeaseStreamsInstructionAsync` | Verified | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T5/dvpn/market | getRedeemLeaseStreamsInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getRedeemLeaseVouchersInstructionAsync` | Verified | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T5/dvpn/market | getRedeemLeaseVouchersInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getSetParamsInstructionAsync` | Verified | T3/dvpn/governance<br>T1/sdk-fills-in | getSetParamsInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getSetPausedMaskInstructionAsync` | Verified | T3/check-agrees/channel<br>T3/check-agrees/subscription<br>T3/dvpn/governance<br>and 5 more | getSetPausedMaskInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getSetTreasuryInstructionAsync` | Verified | T3/dvpn/governance | getSetTreasuryInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getStartCloseChannelInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 8 more | getStartCloseChannelInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `getStartCloseLeaseInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 5 more | getStartCloseLeaseInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `getSweepConfigFeesInstructionAsync` | Verified | T3/dvpn/governance | getSweepConfigFeesInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getSweepNodeFeesInstructionAsync` | Verified | T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>T5/dvpn/market | getSweepNodeFeesInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getSweepProviderFeesInstructionAsync` | Verified | T3/dvpn/subscription-life-cycle<br>T5/dvpn/market | getSweepProviderFeesInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getUpdateGrantInstruction` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T5/grant-life-cycle<br>and 1 more | getUpdateGrantInstruction has another discriminator | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `getUpdateNodeInstruction` | Verified | T3/dvpn/grants<br>T3/dvpn/node-life-cycle<br>T5/dvpn/market<br>and 2 more | getUpdateNodeInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getUpdatePlanInstruction` | Verified | T3/dvpn/grants<br>T3/dvpn/plans<br>T5/dvpn/market<br>and 1 more | getUpdatePlanInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T12/example sell-a-plan (2026-12-24, devnet)<br>and 3 more | – |
| `getUpdateProviderInstruction` | Verified | T3/dvpn/grants<br>T3/dvpn/provider-life-cycle<br>T5/dvpn/market<br>and 1 more | getUpdateProviderInstruction has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getWithdrawNodeBondInstructionAsync` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 8 more | getWithdrawNodeBondInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `getWithdrawNodeRevenueInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>and 1 more | getWithdrawNodeRevenueInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getWithdrawProviderBalanceInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T5/dvpn/market | getWithdrawProviderBalanceInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `getWithdrawProviderBondInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/provider-life-cycle<br>T7/live-daemon<br>and 4 more | getWithdrawProviderBondInstructionAsync has another discriminator | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file)<br>and 1 more | – |
| `getWithdrawProviderRevenueInstructionAsync` | Verified | T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>T5/dvpn/market | getWithdrawProviderRevenueInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T12/example sell-a-plan (2026-12-24, devnet)<br>and 3 more | – |
| `getWithdrawUserBalanceInstructionAsync` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 6 more | getWithdrawUserBalanceInstructionAsync has another discriminator | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 4 more | – |
| `parseAuthorityAcceptedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseAuthorityAcceptedEvent takes other bytes | – | a real run |
| `parseAuthorityProposedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseAuthorityProposedEvent takes other bytes | – | a real run |
| `parseChannelCloseStartedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseChannelCloseStartedEvent takes other bytes | – | a real run |
| `parseChannelClosedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseChannelClosedEvent takes other bytes | – | a real run |
| `parseChannelFundedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseChannelFundedEvent takes other bytes | – | a real run |
| `parseChannelOpenedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseChannelOpenedEvent takes other bytes | – | a real run |
| `parseChannelStreamRedeemedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseChannelStreamRedeemedEvent takes other bytes | – | a real run |
| `parseChannelVoucherRedeemedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseChannelVoucherRedeemedEvent takes other bytes | – | a real run |
| `parseConfigFeesSweptEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseConfigFeesSweptEvent takes other bytes | – | a real run |
| `parseConfigInitializedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseConfigInitializedEvent takes other bytes | – | a real run |
| `parseDvpnEvent` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 31 more | the event of a close has another name<br>and 1 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `parseGrantClosedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseGrantClosedEvent takes other bytes | – | a real run |
| `parseGrantOpenedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseGrantOpenedEvent takes other bytes | – | a real run |
| `parseGrantUpdatedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseGrantUpdatedEvent takes other bytes | – | a real run |
| `parseGrantUsedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseGrantUsedEvent takes other bytes | – | a real run |
| `parseLeaseCloseStartedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseLeaseCloseStartedEvent takes other bytes | – | a real run |
| `parseLeaseClosedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseLeaseClosedEvent takes other bytes | – | a real run |
| `parseLeaseFundedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseLeaseFundedEvent takes other bytes | – | a real run |
| `parseLeaseOpenedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseLeaseOpenedEvent takes other bytes | – | a real run |
| `parseLeaseStreamRedeemedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseLeaseStreamRedeemedEvent takes other bytes | – | a real run |
| `parseLeaseVoucherRedeemedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseLeaseVoucherRedeemedEvent takes other bytes | – | a real run |
| `parseNodeBondWithdrawnEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseNodeBondWithdrawnEvent takes other bytes | – | a real run |
| `parseNodeClosedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | NodeClosed is decoded with other fields<br>and 1 more | – | a real run |
| `parseNodeDelistedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseNodeDelistedEvent takes other bytes | – | a real run |
| `parseNodeFeesSweptEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseNodeFeesSweptEvent takes other bytes | – | a real run |
| `parseNodeListedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseNodeListedEvent takes other bytes | – | a real run |
| `parseNodeOpenedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseNodeOpenedEvent takes other bytes | – | a real run |
| `parseNodeRevenueWithdrawnEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseNodeRevenueWithdrawnEvent takes other bytes | – | a real run |
| `parseNodeUpdatedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseNodeUpdatedEvent takes other bytes | – | a real run |
| `parseParamsSetEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseParamsSetEvent takes other bytes | – | a real run |
| `parsePausedMaskSetEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parsePausedMaskSetEvent takes other bytes | – | a real run |
| `parsePlanClosedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parsePlanClosedEvent takes other bytes | – | a real run |
| `parsePlanDelistedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parsePlanDelistedEvent takes other bytes | – | a real run |
| `parsePlanListedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parsePlanListedEvent takes other bytes | – | a real run |
| `parsePlanOpenedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parsePlanOpenedEvent takes other bytes | – | a real run |
| `parsePlanUpdatedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parsePlanUpdatedEvent takes other bytes | – | a real run |
| `parseProviderBalanceWithdrawnEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderBalanceWithdrawnEvent takes other bytes | – | a real run |
| `parseProviderBondWithdrawnEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderBondWithdrawnEvent takes other bytes | – | a real run |
| `parseProviderClosedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderClosedEvent takes other bytes | – | a real run |
| `parseProviderDelistedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderDelistedEvent takes other bytes | – | a real run |
| `parseProviderFeesSweptEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderFeesSweptEvent takes other bytes | – | a real run |
| `parseProviderListedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderListedEvent takes other bytes | – | a real run |
| `parseProviderOpenedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderOpenedEvent takes other bytes | – | a real run |
| `parseProviderRevenueWithdrawnEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderRevenueWithdrawnEvent takes other bytes | – | a real run |
| `parseProviderUpdatedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseProviderUpdatedEvent takes other bytes | – | a real run |
| `parseSubscriptionClosedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseSubscriptionClosedEvent takes other bytes | – | a real run |
| `parseSubscriptionOpenedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseSubscriptionOpenedEvent takes other bytes | – | a real run |
| `parseTreasurySetEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseTreasurySetEvent takes other bytes | – | a real run |
| `parseUserBalanceWithdrawnEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseUserBalanceWithdrawnEvent takes other bytes | – | a real run |
| `parseUserCreatedEvent` | Tested | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 30 more | parseUserCreatedEvent takes other bytes | – | a real run |

## dvpn/filters

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `channelBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelCloseStartedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelEscrowFilter` | Verified | T12/find-lost-channel<br>T2/%s/filters<br>T1/filter-of-wrong-length<br>and 2 more | the owner of a channel is looked for at the node<br>and 2 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `channelIdFilter` | Tested | T2/%s/filters<br>T1/filter-of-wrong-length<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelModeFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelNodeFilter` | Verified | T12/find-lost-channel<br>T2/%s/filters<br>T5/live-reads<br>and 1 more | the owner of a channel is looked for at the node<br>and 2 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `channelNodeOpenedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelOpenedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelOpenerFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelOwnerFilter` | Verified | T12/find-lost-channel<br>T2/%s/filters<br>T7/live-daemon<br>and 6 more | the owner of a channel is looked for at the node<br>and 2 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 9 more | – |
| `channelRatePerHourFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelRedeemedFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelStatusFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelStreamBaseFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelStreamStartedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `channelVoucherSignerFilter` | Tested | T2/%s/filters<br>T5/live-filters | the owner of a channel is looked for at the node<br>and 2 more | – | a real run |
| `configAuthorityFilter` | Tested | T2/%s/filters<br>T5/live-filters | configAuthorityFilter looks one byte further | – | a real run |
| `configBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | configBumpFilter looks one byte further | – | a real run |
| `configChannelCloseGraceSecondsFilter` | Tested | T2/%s/filters<br>T5/live-filters | configChannelCloseGraceSecondsFilter looks one byte further | – | a real run |
| `configDecimalsFilter` | Tested | T2/%s/filters<br>T5/live-filters | configDecimalsFilter looks one byte further | – | a real run |
| `configFeeBpsFilter` | Tested | T2/%s/filters<br>T5/live-filters | configFeeBpsFilter looks one byte further | – | a real run |
| `configFeesAccruedFilter` | Tested | T2/%s/filters<br>T5/live-filters | configFeesAccruedFilter looks one byte further | – | a real run |
| `configLeaseCloseGraceSecondsFilter` | Tested | T2/%s/filters<br>T5/live-filters | configLeaseCloseGraceSecondsFilter looks one byte further | – | a real run |
| `configMinNodeBondFilter` | Tested | T2/%s/filters<br>T5/live-filters | configMinNodeBondFilter looks one byte further | – | a real run |
| `configMinProviderBondFilter` | Tested | T2/%s/filters<br>T5/live-filters | configMinProviderBondFilter looks one byte further | – | a real run |
| `configMintFilter` | Tested | T2/%s/filters<br>T5/live-filters | configMintFilter looks one byte further | – | a real run |
| `configNodeListingTtlSecondsFilter` | Tested | T2/%s/filters<br>T5/live-filters | configNodeListingTtlSecondsFilter looks one byte further | – | a real run |
| `configPausedMaskFilter` | Tested | T2/%s/filters<br>T5/live-filters | configPausedMaskFilter looks one byte further | – | a real run |
| `configPendingAuthorityFilter` | Tested | T2/%s/filters<br>T5/live-filters | configPendingAuthorityFilter looks one byte further | – | a real run |
| `configReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | configReservedFilter looks one byte further | – | a real run |
| `configTreasuryFilter` | Tested | T2/%s/filters<br>T5/live-filters | configTreasuryFilter looks one byte further | – | a real run |
| `configUnbondingSecondsFilter` | Tested | T2/%s/filters<br>T5/live-filters | configUnbondingSecondsFilter looks one byte further | – | a real run |
| `configVaultFilter` | Tested | T2/%s/filters<br>T5/live-filters | configVaultFilter looks one byte further | – | a real run |
| `grantAllowanceFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantAllowanceFilter looks one byte further | – | a real run |
| `grantBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantBumpFilter looks one byte further | – | a real run |
| `grantCreatedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantCreatedAtFilter looks one byte further | – | a real run |
| `grantExpiresAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantExpiresAtFilter looks one byte further | – | a real run |
| `grantGranteeFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantGranteeFilter looks one byte further | – | a real run |
| `grantGranterFilter` | Verified | T2/%s/filters<br>T5/grant-life-cycle<br>T5/live-filters | grantGranterFilter looks one byte further | T5/grant-life-cycle (2026-12-24, devnet) | – |
| `grantPermissionsFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantPermissionsFilter looks one byte further | – | a real run |
| `grantRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantRentRecipientFilter looks one byte further | – | a real run |
| `grantReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantReservedFilter looks one byte further | – | a real run |
| `grantTargetFilter` | Tested | T2/%s/filters<br>T5/live-filters | grantTargetFilter looks one byte further | – | a real run |
| `leaseBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseBumpFilter looks one byte further | – | a real run |
| `leaseCloseStartedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseCloseStartedAtFilter looks one byte further | – | a real run |
| `leaseEscrowFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseEscrowFilter looks one byte further | – | a real run |
| `leaseIdFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseIdFilter looks one byte further | – | a real run |
| `leaseModeFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseModeFilter looks one byte further | – | a real run |
| `leaseNodeFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseNodeFilter looks one byte further | – | a real run |
| `leaseNodeOpenedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseNodeOpenedAtFilter looks one byte further | – | a real run |
| `leaseOpenedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseOpenedAtFilter looks one byte further | – | a real run |
| `leaseOpenerFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseOpenerFilter looks one byte further | – | a real run |
| `leaseOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | leaseOwnerFilter looks one byte further | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `leaseProviderFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseProviderFilter looks one byte further | – | a real run |
| `leaseRatePerHourFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseRatePerHourFilter looks one byte further | – | a real run |
| `leaseRedeemedFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseRedeemedFilter looks one byte further | – | a real run |
| `leaseRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseRentRecipientFilter looks one byte further | – | a real run |
| `leaseReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseReservedFilter looks one byte further | – | a real run |
| `leaseStatusFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseStatusFilter looks one byte further | – | a real run |
| `leaseStreamBaseFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseStreamBaseFilter looks one byte further | – | a real run |
| `leaseStreamStartedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseStreamStartedAtFilter looks one byte further | – | a real run |
| `leaseVoucherSignerFilter` | Tested | T2/%s/filters<br>T5/live-filters | leaseVoucherSignerFilter looks one byte further | – | a real run |
| `nodeBondFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeChannelPricePerGbFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeChannelPricePerHourFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeCountryFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeFeesAccruedFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeIdFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeLeasePricePerHourFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeListedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeOpenedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | a time is written as an unsigned number of half the size<br>and 1 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `nodeProtocolsFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeRevenueFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeStatusFilter` | Tested | T2/%s/filters<br>T1/filter-of-wrong-length<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeUnbondingBondFilter` | Tested | T2/%s/filters<br>T5/live-filters | nodeUnbondingBondFilter looks one byte further | – | a real run |
| `nodeUnbondingBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | nodeUnbondingBumpFilter looks one byte further | – | a real run |
| `nodeUnbondingClosedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | nodeUnbondingClosedAtFilter looks one byte further | – | a real run |
| `nodeUnbondingNodeIdFilter` | Tested | T2/%s/filters<br>T5/live-filters | nodeUnbondingNodeIdFilter looks one byte further | – | a real run |
| `nodeUnbondingOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | nodeUnbondingOwnerFilter looks one byte further | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `nodeUnbondingRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | nodeUnbondingRentRecipientFilter looks one byte further | – | a real run |
| `nodeUnbondingReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | nodeUnbondingReservedFilter looks one byte further | – | a real run |
| `nodeUriFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `nodeUriLenFilter` | Tested | T2/%s/filters<br>T5/live-filters | a time is written as an unsigned number of half the size<br>and 1 more | – | a real run |
| `planBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | planBumpFilter looks one byte further | – | a real run |
| `planDataCapGbFilter` | Tested | T2/%s/filters<br>T5/live-filters | planDataCapGbFilter looks one byte further | – | a real run |
| `planDurationSecondsFilter` | Tested | T2/%s/filters<br>T5/live-filters | planDurationSecondsFilter looks one byte further | – | a real run |
| `planIdFilter` | Tested | T2/%s/filters<br>T5/live-filters | planIdFilter looks one byte further | – | a real run |
| `planMaxConnectionsFilter` | Tested | T2/%s/filters<br>T5/live-filters | planMaxConnectionsFilter looks one byte further | – | a real run |
| `planPriceFilter` | Tested | T2/%s/filters<br>T5/live-filters | planPriceFilter looks one byte further | – | a real run |
| `planProviderFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | planProviderFilter looks one byte further | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 7 more | – |
| `planRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | planRentRecipientFilter looks one byte further | – | a real run |
| `planReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | planReservedFilter looks one byte further | – | a real run |
| `planStatusFilter` | Tested | T2/%s/filters<br>T5/live-filters | planStatusFilter looks one byte further | – | a real run |
| `providerBalanceFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerBalanceFilter looks one byte further | – | a real run |
| `providerBondFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerBondFilter looks one byte further | – | a real run |
| `providerBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerBumpFilter looks one byte further | – | a real run |
| `providerFeesAccruedFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerFeesAccruedFilter looks one byte further | – | a real run |
| `providerIdFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerIdFilter looks one byte further | – | a real run |
| `providerOpenLeasesFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerOpenLeasesFilter looks one byte further | – | a real run |
| `providerOpenPlansFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerOpenPlansFilter looks one byte further | – | a real run |
| `providerOpenedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerOpenedAtFilter looks one byte further | – | a real run |
| `providerOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | providerOwnerFilter looks one byte further | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 7 more | – |
| `providerRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerRentRecipientFilter looks one byte further | – | a real run |
| `providerReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerReservedFilter looks one byte further | – | a real run |
| `providerRevenueFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerRevenueFilter looks one byte further | – | a real run |
| `providerStatusFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerStatusFilter looks one byte further | – | a real run |
| `providerUnbondingBondFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerUnbondingBondFilter looks one byte further | – | a real run |
| `providerUnbondingBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerUnbondingBumpFilter looks one byte further | – | a real run |
| `providerUnbondingClosedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerUnbondingClosedAtFilter looks one byte further | – | a real run |
| `providerUnbondingOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | providerUnbondingOwnerFilter looks one byte further | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `providerUnbondingProviderIdFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerUnbondingProviderIdFilter looks one byte further | – | a real run |
| `providerUnbondingRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerUnbondingRentRecipientFilter looks one byte further | – | a real run |
| `providerUnbondingReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerUnbondingReservedFilter looks one byte further | – | a real run |
| `providerUriFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerUriFilter looks one byte further | – | a real run |
| `providerUriLenFilter` | Tested | T2/%s/filters<br>T5/live-filters | providerUriLenFilter looks one byte further | – | a real run |
| `subscriptionBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionBumpFilter looks one byte further | – | a real run |
| `subscriptionDataCapGbFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionDataCapGbFilter looks one byte further | – | a real run |
| `subscriptionExpiresAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionExpiresAtFilter looks one byte further | – | a real run |
| `subscriptionMaxConnectionsFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionMaxConnectionsFilter looks one byte further | – | a real run |
| `subscriptionOpenedAtFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionOpenedAtFilter looks one byte further | – | a real run |
| `subscriptionOwnerFilter` | Verified | T2/%s/filters<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | subscriptionOwnerFilter looks one byte further | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `subscriptionPlanFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionPlanFilter looks one byte further | – | a real run |
| `subscriptionPriceFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionPriceFilter looks one byte further | – | a real run |
| `subscriptionProviderFilter` | Verified | T2/%s/filters<br>T5/live-filters | subscriptionProviderFilter looks one byte further | T12/example sell-a-plan (2026-12-24, devnet) | – |
| `subscriptionRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionRentRecipientFilter looks one byte further | – | a real run |
| `subscriptionReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | subscriptionReservedFilter looks one byte further | – | a real run |
| `userBalanceFilter` | Tested | T2/%s/filters<br>T5/live-filters | a filter is lost<br>and 1 more | – | a real run |
| `userBumpFilter` | Tested | T2/%s/filters<br>T5/live-filters | a filter is lost<br>and 1 more | – | a real run |
| `userOpenChannelsFilter` | Tested | T2/%s/filters<br>T5/live-filters | a filter is lost<br>and 1 more | – | a real run |
| `userOwnerFilter` | Tested | T2/%s/filters<br>T5/live-filters | a filter is lost<br>and 1 more | – | a real run |
| `userRentRecipientFilter` | Tested | T2/%s/filters<br>T5/live-filters | a filter is lost<br>and 1 more | – | a real run |
| `userReservedFilter` | Tested | T2/%s/filters<br>T5/live-filters | a filter is lost<br>and 1 more | – | a real run |

## helpers

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `computeUnits` | Verified | T5/dvpn/market<br>T1/go/program/batch/TestComputeUnits<br>T1/go/program/batch/TestSplitBatches_UnknownKind | the size is not used<br>and 4 more | T5/dvpn/market (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet) | – |
| `findCause` | Verified | T6/${name}/%s<br>T1/go/auth/auth/TestVerifyMetadata<br>T3/cost-preview<br>and 34 more | the errors of a list are not looked at<br>and 3 more | T5/live-reads (2026-12-24, devnet)<br>T5/kora (2026-12-24, public run 51620873684)<br>and 2 more | – |
| `live` | Verified | T6/live-metadata<br>T6/live-session<br>T1/go/program/program/TestLive | a listing never ends<br>and 2 more | T6/live-session (2026-12-24, devnet) | – |
| `nodeUri` | Verified | T6/live-metadata<br>T5/live-reads<br>T1/program-texts<br>and 1 more | a country stays in lower case<br>and 6 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `parseCountry` | Verified | T5/live-reads<br>T1/program-texts<br>T9/property-texts | a country stays in lower case<br>and 6 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `parseEvents` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 33 more | a call whose end is missing still runs<br>and 15 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `parseId` | Verified | T5/live-reads<br>T1/program-texts<br>T9/property-texts | a country stays in lower case<br>and 6 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `providerUri` | Verified | T6/live-provider-metadata<br>T1/program-texts | a country stays in lower case<br>and 5 more | T12/example sell-a-plan (2026-12-24, devnet) | – |
| `sortedUniqueSubjects` | Verified | T3/dvpn/channel-errors<br>T1/go/program/batch/TestSplitBatches<br>T1/go/program/client/TestClient_RemainingAccounts_WritableNonSigners<br>and 2 more | batches are sorted by text<br>and 11 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `splitBatches` | Verified | T5/dvpn/market<br>T1/go/program/batch/TestSplitBatches<br>T1/go/program/batch/TestSplitBatches_UnknownKind<br>and 1 more | batches are sorted by text<br>and 12 more | T5/dvpn/market (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet) | – |
| `streamAccrued` | Verified | T3/dvpn/stream-channel-life-cycle<br>T1/go/program/program/TestStreamAccrued<br>T2/stream-accrued-edges<br>and 1 more | a stream has no limit<br>and 6 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `streamEvents` | Verified | T1/go/core/logs/TestStreamEvents<br>the options of watch and streamEvents<br>T5/grant-life-cycle<br>and 1 more | a call whose end is missing still runs<br>and 12 more | T5/grant-life-cycle (2026-12-24, devnet) | – |

## keys

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `create` | Tested | a disk that is full<br>T1/go/diskfile/diskfile/TestSyncDir<br>T1/go/key/key/TestCreate_RefusesExisting<br>and 4 more | the folder of a saved key is not synced<br>and 21 more | – | a real run |
| `load` | Verified | T1/go/diskfile/diskfile/TestWritesNeverEmptyTheOldFile<br>a disk that is full<br>T1/go/diskfile/diskfile/TestSyncDir<br>and 13 more | the folder of a saved key is not synced<br>and 31 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 8 more | – |
| `save` | Tested | T1/go/diskfile/diskfile/TestWritesNeverEmptyTheOldFile<br>a disk that is full<br>T1/go/diskfile/diskfile/TestSyncDir<br>and 3 more | the folder of a saved key is not synced<br>and 23 more | – | a real run |

## node-transport

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `newNodeTransport` | Verified | T8/node-several-addresses<br>T8/node-closed-pool<br>T1/go/api/transport/TestNewPinnedHTTPClient<br>and 12 more | every certificate is refused<br>and 11 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |

## nodeapi

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `NodeApi.closeSession` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 2 more | closeSession asks another path<br>and 2 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `NodeApi.getChannel` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | getChannel asks another path<br>and 2 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `NodeApi.getHealth` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T1/go/nodeapi/nodeapi/TestRegisterRoutes_SignedAndUnsigned<br>and 5 more | getHealth asks another path<br>and 6 more | T6/live-session (2026-12-24, devnet) | – |
| `NodeApi.getLease` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | getLease asks another path<br>and 6 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `NodeApi.getLeaseEvents` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon | getLeaseEvents asks another path<br>and 2 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `NodeApi.getMetadata` | Tested | T6/${name}/%s<br>has every operation of ${name}<br>T6/live-metadata | getMetadata asks another path<br>and 2 more | – | a real run |
| `NodeApi.getSession` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 2 more | getSession asks another path<br>and 2 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 1 more | – |
| `NodeApi.getSessionEvents` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | getSessionEvents asks another path<br>and 2 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `NodeApi.openSession` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 2 more | openSession asks another path<br>and 2 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `NodeApi.releaseTickets` | Tested | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | the tickets are left out of the call<br>and 6 more | – | a real run |
| `NodeApi.sendChannelVoucher` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 2 more | sendChannelVoucher asks another path<br>and 7 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `NodeApi.sendLeaseVoucher` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon | sendLeaseVoucher asks another path<br>and 2 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `decodeEvent` | Tested | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 3 more | a comment is read<br>and 5 more | – | a real run |
| `decodeEvents` | Verified | T1/go/api/event/TestEventDecoder_Next<br>T1/go/api/event/TestEventDecoder_Next_Fields<br>T1/go/api/event/TestEventDecoder_Next_LongData<br>and 11 more | a line has no limit<br>and 30 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `decodeValue` | Verified | decodeValue<br>T7/live-daemon<br>T6/live-ticket | the smallest number is not looked at<br>and 2 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `discover` | Verified | T7/live-daemon<br>T6/live-ticket<br>T6/live-session<br>and 3 more | the api urls are not looked at<br>and 8 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `encodeValue` | Verified | T1/schemas/payloads<br>T7/live-daemon<br>T6/live-ticket<br>and 6 more | a repeated name is taken<br>and 23 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `newInsecureClient` | Tested | T1/go/nodeapi/nodeapi/TestRegisterRoutes_SignedAndUnsigned<br>T6/live-metadata<br>a node without the calls for tickets<br>and 3 more | the url of a node is counted from 1<br>and 2 more | – | a real run |
| `newPinnedClient` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T1/go/nodeapi/nodeapi/TestRegisterRoutes_SignedAndUnsigned<br>and 7 more | another permission is asked for<br>and 6 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `verifyMetadata` | Tested | T6/live-metadata<br>T1/go/nodeapi/nodeapi/TestVerifyMetadata<br>T1/go/nodeapi/nodeapi/TestVerifyMetadata_FutureAndOverlong | the subject is taken from the metadata<br>and 8 more | – | a real run |

## paymaster

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Kora.address` | Verified | T13/redaction: the chain server: %s<br>T13/redaction: what the caller gives<br>T5/kora<br>and 2 more | the source step is not named<br>and 8 more | T5/kora (2026-12-24, public run 51620873684) | – |
| `Kora.feeTransfer` | Verified | T13/redaction: the chain server: %s<br>T5/kora<br>Kora.feeTransfer | the source step is not named<br>and 9 more | T5/kora (2026-12-24, public run 51620873684) | – |
| `Kora.sign` | Tested | T5/kora<br>Kora.sign (T1/go/paymaster/kora/TestKora_Sign_ReportsDisabledMethod) | the source step is not named<br>and 6 more | – | a real run |
| `new Kora` | Verified | T13/redaction: the chain server: %s<br>T13/redaction: what the caller gives<br>T5/kora<br>and 5 more | the source step is not named<br>and 17 more | T5/kora (2026-12-24, public run 51620873684) | – |

## providerapi

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `ProviderApi.getHealth` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | getHealth asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `ProviderApi.getMetadata` | Tested | T6/${name}/%s<br>has every operation of ${name}<br>T6/live-provider-metadata | getMetadata asks another path | – | a real run |
| `ProviderApi.getNodes` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 4 more | getNodes asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `ProviderApi.getPlanNodes` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 1 more | getPlanNodes asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `ProviderApi.issueTicket` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 3 more | issueTicket asks another path | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `discover` | Verified | T7/live-daemon<br>T6/live-ticket<br>T1/go/providerapi/providerapi/TestDiscover<br>and 1 more | the api urls are not looked at<br>and 12 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `newInsecureClient` | Tested | T6/${name}/%s<br>has every operation of ${name}<br>T6/live-provider-metadata<br>and 2 more | another permission is asked for<br>and 9 more | – | a real run |
| `newPinnedClient` | Verified | T6/${name}/%s<br>has every operation of ${name}<br>T7/live-daemon<br>and 5 more | another permission is asked for<br>and 8 more | T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>T7/live-daemon (2026-12-24, devnet, tools/test-daemon.sh, public daemon build 51581394248)<br>and 1 more | – |
| `verifyMetadata` | Tested | T6/live-provider-metadata<br>T1/go/providerapi/providerapi/TestVerifyMetadata<br>T1/go/providerapi/providerapi/TestVerifyMetadata_FutureAndOverlong | the subject is taken from the metadata<br>and 12 more | – | a real run |

## rpc

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `ConnectedRpcClient.transport` | Verified | T1/go/cli/door/TestDoor_CountsEachCallOfABatch<br>T4/null-answer<br>T4/silent-server<br>and 6 more | other default values<br>and 5 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `Door.calls` | Verified | T1/go/cli/door_limit_internal/TestDoor_StaysBelowThePublicLimit (T4/door-window)<br>T1/go/cli/door_limit_internal/TestDoor_TheSameBurstIsRefusedWithoutLimits<br>T4/http-402-credit<br>and 12 more | the limits are switched off<br>and 23 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `Door.setLog` | Tested | T1/go/cli/door_internal/TestDoor_OutOfCredit | without credit the call goes on<br>and 7 more | – | a real run |
| `connect` | Verified | T8/node-closed-pool<br>T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment<br>T7/live-daemon<br>and 11 more | the configuration is not checked<br>and 5 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 9 more | – |
| `defaultRpcConfig` | Verified | T8/node-closed-pool<br>T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire)<br>T1/go/cli/door/TestDoor_CountsEachCallOfABatch<br>and 34 more | mainnet has a default address<br>and 10 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 12 more | – |
| `newClient` | Verified | T1/go/cli/door/TestDoor_CountsWhatReachesTheServer (T4/door-counts-equal-wire)<br>T1/go/cli/door/TestDoor_CountsEachCallOfABatch<br>T1/go/cli/door/TestDoor_ACallThatNeverLeftIsNotCounted<br>and 19 more | other default values<br>and 9 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `withLane` | Verified | withLane and withDeadline<br>T5/live-reads | the lane inside wins over the outer one<br>and 1 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |

## sdk.admin

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Admin.acceptAuthority` | Verified | T3/dvpn/governance | acceptAuthority uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Admin.initializeConfig` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 21 more | initializeConfig uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Admin.proposeAuthority` | Verified | T3/dvpn/governance | proposeAuthority uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Admin.setParams` | Verified | T3/dvpn/governance<br>T1/sdk-fills-in | setParams uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Admin.setPausedMask` | Verified | T3/check-agrees/channel<br>T3/check-agrees/subscription<br>T3/dvpn/governance<br>and 5 more | setPausedMask uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Admin.setTreasury` | Verified | T3/dvpn/governance | setTreasury uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Admin.sweepConfigFees` | Verified | T3/dvpn/governance | sweepConfigFees uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `newAdmin` | Tested | T3/one-part-alone<br>the parts of the SDK alone | newAdmin gives nothing | – | a real run |

## sdk.operator

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Operator.closeLease` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 5 more | closeLease uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `Operator.closeNode` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/governance<br>T3/dvpn/grants<br>and 10 more | closeNode uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Operator.closePlan` | Verified | T3/dvpn/grants<br>T3/dvpn/plans<br>T7/live-daemon<br>and 4 more | closePlan uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `Operator.closeProvider` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-errors<br>T3/dvpn/provider-life-cycle<br>and 7 more | closeProvider uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file)<br>and 1 more | – |
| `Operator.delistNode` | Verified | T3/check-agrees/channel<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 6 more | delistNode uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Operator.delistPlan` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/plans<br>and 5 more | delistPlan uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `Operator.delistProvider` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 6 more | delistProvider uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `Operator.fundLeases` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 1 more | fundLeases uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.listNode` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 15 more | listNode uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | – |
| `Operator.listPlan` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 5 more | listPlan uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `Operator.listProvider` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | listProvider uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `Operator.openLease` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 2 more | openLease uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.openNode` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 18 more | openNode uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `Operator.openPlan` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 6 more | openPlan uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 6 more | – |
| `Operator.openProvider` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 9 more | openProvider uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 6 more | – |
| `Operator.redeemChannelStreams` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/governance<br>and 1 more | redeemChannelStreams uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.redeemChannelVouchers` | Verified | T3/dvpn/channel-errors<br>T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>and 1 more | redeemChannelVouchers uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.redeemLeaseStreams` | Verified | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T5/dvpn/market | redeemLeaseStreams uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.redeemLeaseVouchers` | Verified | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T5/dvpn/market | redeemLeaseVouchers uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.startCloseLease` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>and 5 more | startCloseLease uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `Operator.sweepNodeFees` | Verified | T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>T5/dvpn/market | sweepNodeFees uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.sweepProviderFees` | Verified | T3/dvpn/subscription-life-cycle<br>T5/dvpn/market | sweepProviderFees uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.updateNode` | Verified | T3/dvpn/grants<br>T3/dvpn/node-life-cycle<br>T5/dvpn/market<br>and 2 more | updateNode uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.updatePlan` | Verified | T3/dvpn/grants<br>T3/dvpn/plans<br>T5/dvpn/market<br>and 1 more | updatePlan uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T12/example sell-a-plan (2026-12-24, devnet)<br>and 3 more | – |
| `Operator.updateProvider` | Verified | T3/dvpn/grants<br>T3/dvpn/provider-life-cycle<br>T5/dvpn/market<br>and 1 more | updateProvider uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.withdrawNodeBond` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/grants<br>T3/dvpn/lease-errors<br>and 8 more | withdrawNodeBond uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Operator.withdrawNodeRevenue` | Verified | T3/dvpn/grants<br>T3/dvpn/node-life-cycle<br>T3/dvpn/node-and-provider-errors<br>and 1 more | withdrawNodeRevenue uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.withdrawProviderBalance` | Verified | T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>T5/dvpn/market | withdrawProviderBalance uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `Operator.withdrawProviderBond` | Verified | T3/dvpn/grants<br>T3/dvpn/provider-life-cycle<br>T7/live-daemon<br>and 4 more | withdrawProviderBond uses another builder<br>and 1 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file)<br>and 1 more | – |
| `Operator.withdrawProviderRevenue` | Verified | T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>T5/dvpn/market | withdrawProviderRevenue uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T12/example sell-a-plan (2026-12-24, devnet)<br>and 3 more | – |
| `newOperator` | Tested | T3/one-part-alone<br>the parts of the SDK alone | newOperator gives nothing | – | a real run |

## sdk.read

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `AccountReader.fetch` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 24 more | the options of fetch are not looked at<br>and 21 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 8 more | – |
| `AccountReader.fetchBatch` | Verified | T1/core-fetch (T1/go/core/fetch/TestFetch, T1/go/core/fetch/TestFindAccounts, T4/failed-read-throws)<br>T1/batch-101-addresses<br>T1/batch-one-missing (T1/go/core/fetch/TestFetchBatch)<br>and 6 more | the options of fetch are not looked at<br>and 23 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `AccountReader.fetchMaybeBatch` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T1/core-fetch (T1/go/core/fetch/TestFetch, T1/go/core/fetch/TestFindAccounts, T4/failed-read-throws)<br>T1/batch-101-addresses<br>and 10 more | the options of fetch are not looked at<br>and 23 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 8 more | – |
| `AccountReader.find` | Verified | T12/find-lost-channel<br>T1/core-fetch (T1/go/core/fetch/TestFetch, T1/go/core/fetch/TestFindAccounts, T4/failed-read-throws)<br>the options of a read<br>and 17 more | the options of fetch are not looked at<br>and 24 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 11 more | – |
| `Client.accountInfos` | Verified | T3/check-agrees/subscription<br>T3/distributor/claim<br>T3/distributor/vesting<br>and 12 more | the options of a client for reads are not looked at<br>and 2 more | T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 7 more | – |
| `Client.associatedTokenAddress` | Verified | T3/distributor/claim<br>T3/distributor/claim-that-is-wrong<br>T3/distributor/vesting<br>and 18 more | the options of a client for reads are not looked at<br>and 6 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/distributor (2026-12-24, local Linux, distributor.so from public run 51581387126)<br>and 7 more | – |
| `Client.checkMint` | Verified | T5/live-reads<br>T1/go/program/client/TestClient_Config<br>the options of a read | the options of a client for reads are not looked at<br>and 4 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `Client.config` | Verified | T3/dvpn/initialize-config<br>T3/dvpn/governance<br>T7/live-daemon<br>and 11 more | the options of a client for reads are not looked at<br>and 4 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 13 more | – |
| `Client.createTokenAccount` | Verified | T3/receiver-without-token-account<br>T3/rent-from-chain<br>T3/cost-preview<br>and 2 more | the options of a client for reads are not looked at<br>and 5 more | T5/dvpn/market (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet) | – |
| `Client.findGrant` | Verified | T5/live-reads<br>T1/go/program/client/TestClient_FindGrant<br>T1/go/program/client/TestClient_FindGrant_ExpiredOrForeignAccountAbsent | the options of a client for reads are not looked at<br>and 10 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `Client.findOpenChannels` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/find-channels<br>T1/find-open-channels<br>and 1 more | the options of a client for reads are not looked at<br>and 14 more | T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>T3/dvpn, T3/check-agrees (2026-12-24, local Linux, tests/chain file by file) | – |
| `Client.grantAddress` | Verified | T5/live-reads<br>T1/go/program/client/TestClient_FindGrant<br>T1/go/program/client/TestClient_GrantAddress_OwnerNeedsNone | the options of a client for reads are not looked at<br>and 9 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `Client.hasGrant` | Verified | T5/live-reads<br>T1/go/program/client/TestClient_FindGrant<br>T1/grant-expiry-chain-time | the options of a client for reads are not looked at<br>and 11 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `Client.rentOf` | Verified | T3/rent-from-chain<br>T3/cost-preview<br>T5/live-reads<br>and 1 more | the options of a client for reads are not looked at<br>and 6 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `Client.vaultAddress` | Verified | T5/live-reads<br>T1/client-token-accounts<br>T4/check-before-channel<br>and 1 more | the options of a client for reads are not looked at<br>and 1 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `new Client` | Verified | T6/live-metadata<br>T5/live-reads<br>the parts of the SDK alone<br>and 16 more | the options of a client for reads are not looked at<br>and 39 more | T5/live-reads (2026-12-24, devnet)<br>T5/live-reads (2026-12-24, devnet)<br>and 1 more | – |
| `newSentinel` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>and 44 more | the admin gets the calls of a user<br>and 1 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 11 more | – |
| `watch` | Verified | T1/go/core/watch/TestWatch<br>the options of watch and streamEvents<br>T5/dvpn/market<br>and 1 more | the options of watch are not looked at<br>and 7 more | T5/dvpn/market (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet) | – |

## sdk.user

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `User.checkChannel` | Verified | T3/check-agrees/channel<br>T12/find-lost-channel<br>T7/live-daemon<br>and 6 more | a weak voucher key passes<br>and 34 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 5 more | – |
| `User.checkSubscription` | Verified | T3/check-agrees/subscription<br>T7/live-daemon<br>T5/dvpn/market<br>and 4 more | a weak voucher key passes<br>and 28 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 4 more | – |
| `User.closeChannel` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 9 more | closeChannel uses another builder | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 4 more | – |
| `User.closeGrant` | Verified | T3/dvpn/grants<br>T5/grant-life-cycle | closeGrant uses another builder<br>and 1 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `User.closeSubscription` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/subscription-life-cycle<br>and 7 more | closeSubscription uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `User.fundChannels` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 4 more | fundChannels uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 2 more | – |
| `User.openChannel` | Verified | T3/dvpn/stream-channel-life-cycle<br>T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>and 16 more | a weak voucher key passes<br>and 34 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `User.openGrant` | Verified | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/check-agrees/channel<br>and 6 more | openGrant uses another builder<br>and 1 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `User.openSubscription` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T3/dvpn/lease-life-cycle<br>and 7 more | a weak voucher key passes<br>and 26 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `User.startCloseChannel` | Verified | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/find-channels<br>and 7 more | startCloseChannel uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 3 more | – |
| `User.updateGrant` | Verified | T3/check-agrees/subscription<br>T3/dvpn/grants<br>T5/grant-life-cycle<br>and 1 more | updateGrant uses another builder<br>and 1 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 1 more | – |
| `User.withdrawBalance` | Verified | T3/dvpn/delegated-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/grants<br>and 5 more | withdrawBalance uses another builder<br>and 1 more | T5/dvpn/market (2026-12-24, devnet)<br>T3/dvpn (2026-12-24, local Linux, tests/chain/coverage.test.ts on dvpn-devnet.so and distributor.so)<br>and 4 more | – |
| `newUser` | Tested | T3/one-part-alone<br>the parts of the SDK alone | newUser gives nothing | – | a real run |

## session

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `session.amountOf` | Verified (Go vectors) | T9/property-money<br>T1/go/session/session/TestUsage_Amount<br>T2/tolerance-headroom-usage-edges | owed rounds down<br>and 12 more | – | – |
| `session.headroom` | Verified (Go vectors) | T9/property-money<br>T1/go/session/session/TestHeadroom<br>T2/tolerance-headroom-usage-edges | owed rounds down<br>and 12 more | – | – |
| `session.owed` | Verified | T7/live-daemon<br>T6/live-session<br>T9/property-money<br>and 4 more | owed rounds down<br>and 10 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `session.parseBasis` | Verified (Go vectors) | T1/go/session/session/TestBasis_MarshalText<br>T2/session-terms | every basis is accepted | – | – |
| `session.prepayBlock` | Verified | T7/live-daemon<br>T6/live-session<br>T9/property-money<br>and 1 more | owed rounds down<br>and 14 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `session.termsOf` | Verified | T7/live-daemon<br>T6/live-session<br>T14/compiler<br>and 1 more | termsOf swaps the prices<br>and 1 more | T6/live-session (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 2 more | – |
| `session.tolerance` | Verified (Go vectors) | T9/property-money<br>T1/go/session/session/TestTolerance<br>T2/tolerance-headroom-usage-edges | owed rounds down<br>and 12 more | – | – |
| `session.unitOf` | Verified (Go vectors) | T1/go/session/fuzz/FuzzOwed<br>T2/session-terms | owed rounds down<br>and 1 more | – | – |
| `session.validateTerms` | Verified (Go vectors) | T1/go/session/session/TestTerms_Validate<br>T2/session-terms | every basis is accepted<br>and 1 more | – | – |

## tx

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `Sender.preview` | Verified | T3/cost-preview<br>T5/dvpn/market<br>T13/redaction: the chain server: %s<br>and 3 more | a preview does not check the network<br>and 3 more | T5/dvpn/market (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet) | – |
| `Sender.rentPayer` | Verified | T5/dvpn/market<br>Sender.rentPayer (T1/go/tx/paymaster/TestSender_RentPayer)<br>paymaster failure: %s (T1/go/tx/paymaster/TestSender_Send_PaymasterFailure)<br>and 1 more | rentPayer is always the signer | T5/dvpn/market (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet) | – |
| `Sender.send` | Verified | T3/receiver-without-token-account<br>T3/rent-from-chain<br>T3/cost-preview<br>and 50 more | the names of a sender are not looked at<br>and 33 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 12 more | – |
| `Sender.settle` | Verified | T5/grant-life-cycle<br>T11/soak-24h<br>T13/redaction: the chain server: %s<br>and 3 more | settle asks without looking at the network<br>and 1 more | T5/grant-life-cycle (2026-12-24, devnet) | – |
| `new Sender` | Verified | T3/receiver-without-token-account<br>T3/rent-from-chain<br>T3/cost-preview<br>and 58 more | the names of a sender are not looked at<br>and 33 more | T5/grant-life-cycle (2026-12-24, devnet)<br>T6/live-session (2026-12-24, devnet)<br>and 12 more | – |

## voucher

| Name | State | Tests | Red proof | Real run | Missing |
|---|---|---|---|---|---|
| `voucher.channelMessage` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/node-life-cycle<br>and 9 more | a voucher has another length<br>and 15 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `voucher.leaseMessage` | Verified | T3/dvpn/lease-life-cycle<br>T3/dvpn/lease-errors<br>T7/live-daemon<br>and 5 more | a voucher has another length<br>and 12 more | T5/dvpn/market (2026-12-24, devnet)<br>T7/live-daemon, T6/live-ticket (2026-12-24, devnet, public Go daemon from public run 51581394248)<br>and 5 more | – |
| `voucher.sign` | Verified | T3/dvpn/voucher-channel-life-cycle<br>T3/dvpn/channel-errors<br>T3/dvpn/lease-life-cycle<br>and 9 more | wrong channel domain<br>and 13 more | T6/live-session (2026-12-24, devnet)<br>T5/dvpn/market (2026-12-24, devnet)<br>and 6 more | – |
| `voucher.verify` | Verified (Go vectors) | T9/property-vouchers<br>T1/go/voucher/voucher/TestSign_RoundTrip<br>T1/go/voucher/voucher/TestVerify_SignatureVectors<br>and 2 more | wrong channel domain<br>and 12 more | – | – |
