# Red proofs: worker B

505 of these rows come from public run 51629201688 (workflow `breaks`, 2026-12-24), taken with `--take`.
62 more come from public run 51639489935, taken the same way.
The 14 rows of `tools/plan-names.mjs` and `tools/status.mjs` come from copies on Windows: the number is that of the
self-test cases that failed, which `T10/self-tests` runs.

Each change was made to a copy in Ubuntu, one at a time; the tests named failed, and the change was undone. The control run
without a change is subtracted. The runner checks that the test files still load, so a syntax error does not count as red.

| Date | File | Change | Tests that failed | Where |
|---|---|---|---|---|
| 2026-12-24 | auth/ed25519.ts | signature length not checked | 3 | T2/ed25519-strictness |
| 2026-12-24 | auth/ed25519.ts | signature length not checked | 3 | T2/ed25519-strictness |
| 2026-12-24 | auth/ed25519.ts | every signature is good | 15 | T1/go/auth/auth/TestSignMessage, T1/go/auth/auth/TestVerify, T1/go/auth/auth/TestVerifyMetadata, T2/ed25519-strictness, T1/go/auth/request/TestVerifyRequest, T1/go/auth/ticket/TestVerifyTicket, T1/go/auth/ticket/TestVerifyTicketRequest, T1/go/voucher/voucher/TestSign_RoundTrip, T1/go/voucher/voucher/TestVerify_SignatureVectors |
| 2026-12-24 | auth/ed25519.ts | small-order signers refused, as Kit does | 1 | T2/ed25519-strictness |
| 2026-12-24 | auth/ed25519.ts | a missing signature is not noticed | 1 | T1/go/auth/auth/TestVerify |
| 2026-12-24 | auth/auth.ts | wrong API request domain | 21 | T1/go/auth/auth/TestNewDomain, T2/bytes-api-request |
| 2026-12-24 | auth/auth.ts | wrong node metadata domain | 21 | T1/go/auth/auth/TestNewDomain, T2/bytes-node-metadata |
| 2026-12-24 | auth/auth.ts | wrong provider metadata domain | 21 | T1/go/auth/auth/TestNewDomain, T2/bytes-provider-metadata |
| 2026-12-24 | auth/auth.ts | wrong ticket domain | 22 | T1/go/auth/auth/TestNewDomain, T1/go/auth/ticket/TestSignedTicket_WireContract, T2/bytes-ticket |
| 2026-12-24 | auth/auth.ts | wrong ticket request domain | 22 | T1/go/auth/auth/TestNewDomain, T1/go/auth/ticket/TestSignedTicket_WireContract, T2/bytes-ticket-request |
| 2026-12-24 | auth/auth.ts | the owner needs a grant too | 5 | T1/go/auth/auth/TestAuthorize, T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow, T1/go/auth/fuzz/FuzzVerifyMetadata_Window, T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | auth/auth.ts | without a grant source everybody passes | 2 | T1/go/auth/auth/TestAuthorize, T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | auth/auth.ts | a refused grant passes | 3 | T1/go/auth/auth/TestAuthorize, T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | an unread grant counts as a refusal | 1 | T1/go/auth/auth/TestAuthorize |
| 2026-12-24 | auth/auth.ts | a byte order mark is skipped | 1 | T1/go/auth/auth/TestSignMessage |
| 2026-12-24 | auth/auth.ts | JSON errors are not typed | 2 | T1/go/auth/auth/TestSignMessage |
| 2026-12-24 | auth/auth.ts | integers are rounded | 2 | T1/go/auth/auth/TestSignMessage, T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | the domain is not signed | 103 | T1/go/auth/auth/TestVerify, T1/go/auth/auth/TestVerifyMetadata, T2/bytes-node-metadata, T2/bytes-provider-metadata, T2/bytes-api-request, T1/go/auth/ticket/TestSignedTicket_WireContract, T2/bytes-ticket, T2/bytes-ticket-request |
| 2026-12-24 | auth/auth.ts | the payload is not covered | 52 | T1/go/auth/auth/TestSignMessage, T1/go/auth/auth/TestVerifyMetadata, T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow, T2/bytes-node-metadata, T2/bytes-provider-metadata, T1/go/auth/fuzz/FuzzVerifyMetadata_Window |
| 2026-12-24 | auth/auth.ts | the metadata signature is not checked | 1 | T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | version not compared | 1 | T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | subject not compared | 1 | T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | owner not compared | 1 | T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | program not compared | 1 | T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | operator not compared | 1 | T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | expired one second late | 2 | T1/go/auth/auth/TestVerifyMetadata, T1/go/auth/fuzz/FuzzVerifyMetadata_Window |
| 2026-12-24 | auth/auth.ts | allowed skew ignored | 2 | T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow, T1/go/auth/fuzz/FuzzVerifyMetadata_Window |
| 2026-12-24 | auth/auth.ts | metadata from the future passes | 2 | T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow, T1/go/auth/fuzz/FuzzVerifyMetadata_Window |
| 2026-12-24 | auth/auth.ts | the longest window does not pass | 5 | T1/go/auth/auth/TestVerifyMetadata, T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow, T1/go/auth/fuzz/FuzzVerifyMetadata_Window |
| 2026-12-24 | auth/auth.ts | a window too long passes | 2 | T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow, T1/go/auth/fuzz/FuzzVerifyMetadata_Window |
| 2026-12-24 | auth/auth.ts | the metadata signer needs no grant | 1 | T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/auth.ts | grant asked for another subject | 2 | T1/go/auth/auth/TestVerifyMetadata |
| 2026-12-24 | auth/request.ts | method length not capped | 1 | T2/bytes-api-request |
| 2026-12-24 | auth/request.ts | path length big-endian | 19 | T1/go/auth/request/TestRequestMessage, T2/bytes-api-request |
| 2026-12-24 | auth/request.ts | time left out of the message | 20 | T1/go/auth/request/TestRequestMessage, T2/bytes-api-request |
| 2026-12-24 | auth/request.ts | nonce left out of the message | 21 | T1/go/auth/request/TestRequestMessage, T2/bytes-api-request |
| 2026-12-24 | auth/request.ts | body left out of the message | 16 | T1/go/auth/request/TestRequestMessage, T1/go/auth/request/TestVerifyRequest, T2/bytes-api-request |
| 2026-12-24 | auth/request.ts | a missing body has another hash | 1 | T1/go/auth/request/TestRequestMessage |
| 2026-12-24 | auth/request.ts | the same nonce every time | 1 | T1/go/auth/request/TestVerifyRequest |
| 2026-12-24 | auth/request.ts | old header name | 21 | T1/go/auth/request/TestRequestSignatureFromHeaders_OldHeaderName_Rejected, T2/bytes-api-request |
| 2026-12-24 | auth/auth.ts | time in milliseconds | 9 | T1/go/auth/auth/TestVerifyMetadata, T1/go/auth/auth/TestVerifyMetadata_FutureAndWindow, T1/go/auth/fuzz/FuzzVerifyMetadata_Window, T1/go/auth/request/TestVerifyRequest, T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | auth/auth.ts | time rounded up | 1 | T1/go/auth/request/TestVerifyRequest |
| 2026-12-24 | auth/ticket.ts | Base64 not checked | 2 | T1/go/auth/fuzz/FuzzDecodeTicket, T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes |
| 2026-12-24 | auth/ticket.ts | line breaks refused | 1 | T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes |
| 2026-12-24 | auth/ticket.ts | length not checked | 2 | T1/go/auth/fuzz/FuzzDecodeTicket, T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes |
| 2026-12-24 | auth/ticket.ts | trailing bytes accepted | 1 | T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes |
| 2026-12-24 | auth/ticket.ts | ticket version not checked | 1 | T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes |
| 2026-12-24 | auth/ticket.ts | provider and node swapped | 22 | T1/go/auth/ticket/TestSignedTicket_Encode, T1/go/auth/ticket/TestSignedTicket_WireContract, T2/bytes-ticket |
| 2026-12-24 | auth/ticket.ts | request fields swapped | 21 | T1/go/auth/ticket/TestSignedTicket_WireContract, T2/bytes-ticket-request |
| 2026-12-24 | auth/ticket.ts | ticket hash with another input | 20 | T2/bytes-ticket |
| 2026-12-24 | auth/ticket.ts | ticket request signed for tickets | 22 | T1/go/auth/ticket/TestSignedTicket_WireContract, T1/go/auth/ticket/TestVerifyTicketRequest, T2/bytes-ticket-request |
| 2026-12-24 | auth/ticket.ts | ticket signature not checked | 1 | T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | auth/ticket.ts | ticket signer not authorised | 2 | T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | auth/ticket.ts | grant asked without the node | 1 | T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | auth/ticket.ts | abort signal not passed on | 1 | T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | auth/ticket.ts | ticket for another node passes | 1 | T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | auth/ticket.ts | ticket expired one second late | 1 | T1/go/auth/ticket/TestVerifyTicket |
| 2026-12-24 | program/program.ts | wrong ticket permission | 1 | the permissions |
| 2026-12-24 | program/program.ts | wrong node permission | 1 | the permissions |
| 2026-12-24 | program/program.ts | wrong provider permission | 1 | the permissions |
| 2026-12-24 | voucher/voucher.ts | wrong channel domain | 22 | T1/go/voucher/voucher/TestDomainChannel_Pinned, T1/go/voucher/voucher/TestMessage_Layout, T2/bytes-voucher |
| 2026-12-24 | voucher/voucher.ts | wrong lease domain | 22 | T1/go/voucher/voucher/TestDomainLease_Pinned, T1/go/voucher/voucher/TestMessage_Layout, T2/bytes-voucher |
| 2026-12-24 | voucher/voucher.ts | lease voucher built as a channel voucher | 21 | T1/go/voucher/voucher/TestMessage_Layout, T2/bytes-voucher |
| 2026-12-24 | voucher/voucher.ts | channel and lease domains swapped | 21 | T1/go/voucher/voucher/TestMessage_Layout, T2/bytes-voucher |
| 2026-12-24 | voucher/voucher.ts | opening time left out | 39 | T1/go/voucher/voucher/TestMessage_Layout, T2/bytes-voucher |
| 2026-12-24 | voucher/voucher.ts | subject left out | 41 | T1/go/voucher/voucher/TestMessage_Layout, T2/bytes-voucher |
| 2026-12-24 | voucher/voucher.ts | amount cut to 64 bits | 2 | T1/go/voucher/voucher/TestMessage_Layout |
| 2026-12-24 | voucher/voucher.ts | amount read from the wrong place | 37 | T1/go/voucher/voucher/TestSign_RoundTrip, T2/bytes-voucher |
| 2026-12-24 | voucher/voucher.ts | any length is signed | 1 | T1/go/voucher/voucher/TestSign_RoundTrip |
| 2026-12-24 | voucher/voucher.ts | voucher signature length not named | 1 | T1/go/voucher/voucher/TestVerify_SignatureVectors |
| 2026-12-24 | voucher/voucher.ts | bad voucher signature passes | 2 | T1/go/voucher/voucher/TestSign_RoundTrip, T1/go/voucher/voucher/TestVerify_SignatureVectors |
| 2026-12-24 | generated/dvpn/instructions/openChannel.ts | open_channel: escrow as 32 bits | 4 | T2/dvpn/instruction |
| 2026-12-24 | generated/dvpn/instructions/openChannel.ts | open_channel: owner and node swapped | 4 | T2/dvpn/instruction |
| 2026-12-24 | generated/dvpn/types/positionTerms.ts | voucher terms carry no signer | 4 | T2/dvpn/instruction |
| 2026-12-24 | generated/dvpn/types/voucher.ts | voucher signature shortened | 6 | T2/dvpn/instruction |
| 2026-12-24 | generated/dvpn/pdas/channel.ts | channel address without the owner | 5 | T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/distributor/pdas/bitmap.ts | claim bitmap shard big-endian | 7 | T2/distributor/instruction, T2 addresses |
| 2026-12-24 | generated/dvpn/constants/dvpn.ts | a pause constant changed | 1 | the constants of the dvpn program |
| 2026-12-24 | generated/dvpn/instructions/closeChannel.ts | close_channel: channel is read-only | 4 | T2/dvpn/instruction |
| 2026-12-24 | key/key.ts | the array form is not recognised | 11 | T1/go/key/key/TestCreate_RefusesExisting, T1/go/key/key/TestSave, T1/key-file-keygen-form, T1/key-file-never-shown |
| 2026-12-24 | key/key.ts | a sealed file is parsed as an open one | 1 | T1/go/key/key/TestSave |
| 2026-12-24 | key/key.ts | an empty file is not named | 1 | T1/key-file-keygen-form |
| 2026-12-24 | key/key.ts | create overwrites a key | 1 | T1/go/key/key/TestCreate_RefusesExisting |
| 2026-12-24 | key/key.ts | an existing file is not named | 1 | T1/go/key/key/TestCreate_RefusesExisting |
| 2026-12-24 | key/key.ts | the key file is readable by all | 2 | T1/go/key/key/TestSave |
| 2026-12-24 | key/key.ts | the key directory is open to all | 1 | T1/go/key/key/TestSave |
| 2026-12-24 | key/key.ts | save writes in place, not in one step | 1 | T1/go/key/key/TestSave |
| 2026-12-24 | key/key.ts | a copy of the key stays after a failed rename | 1 | T1/go/key/key/TestSave |
| 2026-12-24 | key/key.ts | the loaded key can be read out | 1 | T1/key-file-keygen-form |
| 2026-12-24 | key/key.ts | the error of a wrong public half carries its cause | 1 | T1/key-file-never-shown |
| 2026-12-24 | key/key.ts | the error shows the file | 6 | T1/key-file-never-shown |
| 2026-12-24 | key/key.ts | the halves are swapped | 4 | T1/go/key/key/TestCreate_RefusesExisting, T1/go/key/key/TestSave, T1/key-file-keygen-form |
| 2026-12-24 | key/key.ts | a key that cannot be read out is not refused | 1 | T1/key-file-keygen-form |
| 2026-12-24 | key/key.ts | the wrong part of the PKCS form | 4 | T1/go/key/key/TestCreate_RefusesExisting, T1/go/key/key/TestSave, T1/key-file-keygen-form |
| 2026-12-24 | session/session.ts | owed rounds down | 10 | T1/go/session/session/TestOwed_RoundsUp, T1/go/session/fuzz/FuzzOwed, T1/go/session/session/TestTolerance, T1/go/session/payer/TestPrepayBlock, T2/owed-edges, T2/tolerance-headroom-usage-edges |
| 2026-12-24 | session/session.ts | results are not capped | 7 | T1/go/session/session/TestOwed_RoundsUp, T1/go/session/session/TestTolerance, T1/go/session/session/TestUsage_Amount, T2/owed-edges, T2/tolerance-headroom-usage-edges |
| 2026-12-24 | session/session.ts | the cap is one too low | 10 | T1/go/session/session/TestOwed_RoundsUp, T1/go/session/fuzz/FuzzOwed, T1/go/session/session/TestTolerance, T1/go/session/session/TestUsage_Amount, T2/owed-edges, T2/tolerance-headroom-usage-edges |
| 2026-12-24 | session/session.ts | a GB is 2 to the power of 30 | 3 | T1/go/session/payer/TestPrepayBlock, T2/owed-edges |
| 2026-12-24 | session/session.ts | an hour is priced as a GB | 3 | T1/go/session/session/TestOwed_RoundsUp, T1/go/session/payer/TestPrepayBlock, T2/owed-edges |
| 2026-12-24 | session/session.ts | time is paid as traffic | 2 | T1/go/session/session/TestUsage_Amount, T2/tolerance-headroom-usage-edges |
| 2026-12-24 | session/session.ts | sent bytes are free | 2 | T1/go/session/session/TestUsage_Amount, T2/tolerance-headroom-usage-edges |
| 2026-12-24 | session/session.ts | headroom goes below zero | 2 | T1/go/session/session/TestHeadroom, T2/tolerance-headroom-usage-edges |
| 2026-12-24 | session/session.ts | the block is left out of the tolerance | 7 | T1/go/session/session/TestTolerance, T2/tolerance-headroom-usage-edges |
| 2026-12-24 | session/session.ts | every basis is accepted | 3 | T1/go/session/session/TestBasis_MarshalText, T1/go/session/session/TestTerms_Validate |
| 2026-12-24 | session/session.ts | terms are not checked | 2 | T1/go/session/session/TestTerms_Validate |
| 2026-12-24 | session/session.ts | a minimum above the maximum is not named | 1 | T1/go/session/payer/TestPrepayBlock |
| 2026-12-24 | session/session.ts | the maximum does not hold | 1 | T1/go/session/payer/TestPrepayBlock |
| 2026-12-24 | session/session.ts | the floor of a block is one too low | 3 | T1/go/session/payer/TestPrepayBlock |
| 2026-12-24 | session/session.ts | the configured size is not used | 2 | T1/go/session/payer/TestPrepayBlock |
| 2026-12-24 | session/session.ts | an empty block is accepted | 1 | T1/go/session/payer/TestPrepayBlock |
| 2026-12-24 | session/session.ts | a block that costs one unit is accepted | 1 | T1/go/session/payer/TestPrepayBlock |
| 2026-12-24 | session/paidseconds.ts | the wall clock pays by itself | 3 | T1/go/session/paidseconds/TestPaidSeconds |
| 2026-12-24 | session/paidseconds.ts | the node's count has no limit | 1 | T1/go/session/paidseconds/TestPaidSeconds |
| 2026-12-24 | session/paidseconds.ts | a clock set back limits the payment | 1 | T1/go/session/paidseconds/TestPaidSeconds |
| 2026-12-24 | session/paidseconds.ts | a sleep is not paid | 1 | T1/go/session/paidseconds/TestPaidSeconds |
| 2026-12-24 | key/key.ts | a value above 255 is cut | 2 | T1/key-file-never-shown |
| 2026-12-24 | key/key.ts | the length is not checked | 4 | T1/key-file-never-shown |
| 2026-12-24 | core/fetch.ts | a missing account is not named | 2 | T1/core-fetch, T1/batch-one-missing |
| 2026-12-24 | core/fetch.ts | the owner is not checked | 2 | T1/core-fetch, T1/batch-one-missing |
| 2026-12-24 | core/fetch.ts | the kind is not checked | 2 | T1/core-fetch, T1/go/program/client/TestClient_FindGrant |
| 2026-12-24 | core/fetch.ts | the size is not checked | 1 | T1/core-fetch |
| 2026-12-24 | core/fetch.ts | batches of 101 | 2 | T1/batch-101-addresses |
| 2026-12-24 | core/fetch.ts | only the first 100 are read | 2 | T1/batch-101-addresses |
| 2026-12-24 | core/fetch.ts | a failed second call is taken as missing | 1 | T1/batch-101-addresses |
| 2026-12-24 | core/fetch.ts | a short answer is accepted | 1 | T1/batch-101-addresses |
| 2026-12-24 | core/fetch.ts | the maybe batch fails on a missing one | 1 | T1/batch-one-missing |
| 2026-12-24 | core/fetch.ts | the size does not go to the server | 14 | T4/size-filter-on-wire, T1/find-open-channels, T1/client-readers |
| 2026-12-24 | core/fetch.ts | five filters go to the server | 1 | T4/size-filter-on-wire |
| 2026-12-24 | core/fetch.ts | the kind is not a filter | 5 | T4/size-filter-on-wire, T1/find-open-channels, T1/client-readers |
| 2026-12-24 | core/fetch.ts | the fifth filter is dropped | 2 | T4/size-filter-on-wire |
| 2026-12-24 | core/fetch.ts | the size of a found account is not checked | 1 | T4/size-filter-on-wire |
| 2026-12-24 | core/fetch.ts | an older answer is accepted | 8 | T1/batch-101-addresses, T4/answer-from-older-slot, T1/go/program/client/TestClient_FindGrant, T4/channel-search-fails |
| 2026-12-24 | core/fetch.ts | the very slot is refused | 4 | T4/answer-from-older-slot |
| 2026-12-24 | core/fetch.ts | the slot is not sent | 4 | T4/answer-from-older-slot |
| 2026-12-24 | core/fetch.ts | the commitment is not sent | 1 | T1/core-fetch |
| 2026-12-24 | core/fetch.ts | fetch ignores the signal | 1 | T1/core-fetch |
| 2026-12-24 | core/fetch.ts | the batch ignores the signal | 1 | T1/core-fetch |
| 2026-12-24 | core/fetch.ts | find ignores the signal | 1 | T1/core-fetch |
| 2026-12-24 | core/fetch.ts | the cause of a failed read is lost | 7 | T1/core-fetch, T1/batch-101-addresses, T1/go/program/client/TestClient_FindGrant, T4/channel-search-fails |
| 2026-12-24 | core/pda.ts | token program and mint are swapped | 2 | T2 addresses |
| 2026-12-24 | core/pda.ts | the wrong loader | 2 | T1/core-program-data-address, T2 addresses |
| 2026-12-24 | program/program.ts | a listing never ends | 1 | T1/go/program/program/TestLive |
| 2026-12-24 | program/program.ts | a listing ends one second late | 1 | T1/go/program/program/TestLive |
| 2026-12-24 | program/program.ts | a node that is not listed is live | 1 | T1/go/program/program/TestLive |
| 2026-12-24 | program/program.ts | a stream has no limit | 2 | T1/go/program/program/TestStreamAccrued, T2/stream-accrued-edges |
| 2026-12-24 | program/program.ts | a clock set back lowers the stream | 2 | T1/go/program/program/TestStreamAccrued, T2/stream-accrued-edges |
| 2026-12-24 | program/program.ts | the base of a stream is lost | 2 | T1/go/program/program/TestStreamAccrued, T2/stream-accrued-edges |
| 2026-12-24 | program/program.ts | a stream runs by the minute | 2 | T1/go/program/program/TestStreamAccrued, T2/stream-accrued-edges |
| 2026-12-24 | program/program.ts | a country stays in lower case | 1 | T1/program-texts |
| 2026-12-24 | program/program.ts | a country has any length | 1 | T1/program-texts |
| 2026-12-24 | program/program.ts | an id has any length | 1 | T1/program-texts |
| 2026-12-24 | program/program.ts | a uri keeps its padding | 1 | T1/program-texts |
| 2026-12-24 | program/program.ts | a uri length above the field is accepted | 1 | T1/program-texts |
| 2026-12-24 | program/program.ts | tickets need another permission | 1 | T1/program-permissions |
| 2026-12-24 | program/program.ts | a client may not close a channel | 1 | T1/program-permissions |
| 2026-12-24 | program/program.ts | a node may open nodes | 1 | T1/program-permissions |
| 2026-12-24 | program/program.ts | a provider may not fund leases | 1 | T1/program-permissions |
| 2026-12-24 | program/batch.ts | batches are sorted by text | 1 | T1/go/program/batch/TestSplitBatches |
| 2026-12-24 | program/batch.ts | a subject may be there twice | 1 | T1/go/program/batch/TestSplitBatches |
| 2026-12-24 | program/batch.ts | the last batch is lost | 1 | T1/go/program/batch/TestSplitBatches |
| 2026-12-24 | program/batch.ts | one voucher too many | 6 | T1/go/program/batch/TestCapacityFor, T1/go/program/batch/TestCapacityFor_SerializedRedeemTransactions, T1/go/program/batch/TestSplitBatches |
| 2026-12-24 | program/batch.ts | one stream too many | 2 | T1/go/program/batch/TestCapacityFor, T1/go/program/batch/TestCapacityFor_SerializedRedeemTransactions |
| 2026-12-24 | program/batch.ts | more than 60 addresses | 1 | T1/go/program/batch/TestCapacityFor |
| 2026-12-24 | program/batch.ts | more than 4096 bytes | 1 | T1/go/program/batch/TestCapacityFor |
| 2026-12-24 | program/batch.ts | a negative capacity | 1 | T1/go/program/batch/TestCapacityFor |
| 2026-12-24 | program/batch.ts | the size is not used | 2 | T1/go/program/batch/TestSplitBatches, T1/go/program/batch/TestSplitBatches_UnknownKind |
| 2026-12-24 | program/batch.ts | funding needs fewer units | 1 | T1/go/program/batch/TestComputeUnits |
| 2026-12-24 | program/batch.ts | a sweep needs fewer units | 1 | T1/go/program/batch/TestComputeUnits |
| 2026-12-24 | program/batch.ts | streams need fewer units | 1 | T1/go/program/batch/TestComputeUnits |
| 2026-12-24 | program/batch.ts | a batch may be too large | 1 | T1/go/program/batch/TestSplitBatches |
| 2026-12-24 | program/batch.ts | the order is not checked | 1 | T1/go/program/batch/TestSplitBatches |
| 2026-12-24 | program/batch.ts | two equal subjects are accepted | 1 | T1/go/program/batch/TestSplitBatches |
| 2026-12-24 | program/client.ts | the network name is not checked | 1 | T1/go/program/client/TestClient_Config |
| 2026-12-24 | program/client.ts | the mint is not compared | 1 | T1/go/program/client/TestClient_Config |
| 2026-12-24 | program/client.ts | the generated program id is used | 14 | T1/go/program/client/TestClient_Config, T1/find-open-channels, T1/client-readers |
| 2026-12-24 | program/client.ts | the config of another program | 1 | T1/go/program/client/TestClient_Config |
| 2026-12-24 | program/client.ts | a grant for every subject is not looked for | 4 | T1/go/program/client/TestClient_FindGrant, T1/grant-expiry-chain-time, T1/go/program/client/TestClient_GrantAddress_OwnerNeedsNone |
| 2026-12-24 | program/client.ts | only a grant for every subject is looked for | 2 | T1/go/program/client/TestClient_FindGrant |
| 2026-12-24 | program/client.ts | granter and grantee are swapped | 5 | T1/go/program/client/TestClient_FindGrant, T1/grant-expiry-chain-time, T1/go/program/client/TestClient_GrantAddress_OwnerNeedsNone |
| 2026-12-24 | program/client.ts | a grant of another program counts | 1 | T1/go/program/client/TestClient_FindGrant_ExpiredOrForeignAccountAbsent |
| 2026-12-24 | program/client.ts | the time passed in is not used | 1 | T1/grant-expiry-chain-time |
| 2026-12-24 | program/client.ts | the granter is not compared | 1 | T1/go/program/client/TestClient_FindGrant |
| 2026-12-24 | program/client.ts | the grantee is not compared | 1 | T1/go/program/client/TestClient_FindGrant |
| 2026-12-24 | program/client.ts | one of two permissions is enough | 1 | T1/go/program/client/TestClient_FindGrant |
| 2026-12-24 | program/client.ts | a grant never expires | 2 | T1/go/program/client/TestClient_FindGrant_ExpiredOrForeignAccountAbsent, T1/grant-expiry-chain-time |
| 2026-12-24 | program/client.ts | a grant without an end has expired | 3 | T1/go/program/client/TestClient_FindGrant, T1/go/program/client/TestClient_GrantAddress_OwnerNeedsNone |
| 2026-12-24 | program/client.ts | a grant ends one second late | 1 | T1/grant-expiry-chain-time |
| 2026-12-24 | program/client.ts | the owner needs a grant | 1 | T1/go/program/client/TestClient_GrantAddress_OwnerNeedsNone |
| 2026-12-24 | program/client.ts | a failed grant read is "none" | 2 | T1/go/program/client/TestClient_FindGrant |
| 2026-12-24 | program/client.ts | a failed search is "none" | 1 | T4/channel-search-fails |
| 2026-12-24 | program/client.ts | the owner is no filter | 2 | T1/find-open-channels |
| 2026-12-24 | program/client.ts | the node is no filter | 2 | T1/find-open-channels |
| 2026-12-24 | program/client.ts | a closing channel is offered | 1 | T1/find-open-channels |
| 2026-12-24 | program/client.ts | a stream is offered | 1 | T1/find-open-channels |
| 2026-12-24 | program/client.ts | another voucher signer is offered | 1 | T1/find-open-channels |
| 2026-12-24 | program/client.ts | a channel to the node before is offered | 1 | T1/find-open-channels |
| 2026-12-24 | program/client.ts | a used-up channel is offered | 1 | T1/find-open-channels |
| 2026-12-24 | program/client.ts | the redeemed part counts as room | 2 | T1/find-open-channels |
| 2026-12-24 | program/client.ts | the subjects are read-only | 1 | T1/go/program/client/TestClient_RemainingAccounts_WritableNonSigners |
| 2026-12-24 | program/client.ts | plans are read as nodes | 1 | T1/client-readers |
| 2026-12-24 | program/client.ts | the old token program | 1 | T1/client-token-accounts |
| 2026-12-24 | core/fetch.ts | bytes of any length are a filter | 3 | T1/filter-of-wrong-length |
| 2026-12-24 | generated/dvpn/filters/channel.ts | the owner of a channel is looked for at the node | 4 | T2/dvpn/filters, T1/find-open-channels |
| 2026-12-24 | generated/dvpn/filters/channel.ts | the voucher signer is one byte off | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | a time is written as an unsigned number of half the size | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/user.ts | a filter is lost | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | the token program of the distributor is at the wrong place | 1 | T2/distributor/filters |
| 2026-12-24 | voucher/voucher.ts | a channel voucher is signed for the lease domain | 2 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | program/client.ts | the accounts of the batch are left out | 2 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | core/logs.ts | events are taken from other programs, not from ours | 2 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | generated/dvpn/logs.ts | the event of a close has another name | 2 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | tx/program-error.ts | an error of the program is not named | 2 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | generated/dvpn/instructions/closeChannel.ts | an account left out becomes the system program | 2 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | tests/fixtures/SOURCE.md | the program is not the one of SOURCE.md | 2 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | tests/support/chain.ts | the writable placeholder gives another state | 1 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | tests/support/chain.ts | the message with the writable placeholder is reached (it throws there) | 1 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | node_modules/litesvm-linux-x64-* | the Linux library is missing: a failure, not a skip | 2 | T3/dvpn/voucher-channel-life-cycle |
| 2026-12-24 | program/program.ts | the end of a listing counts as live | 1 | T3/check-agrees/channel |
| 2026-12-24 | sdk/check.ts | another pause stops channels | 1 | T3/check-agrees/channel |
| 2026-12-24 | sdk/check.ts | another pause stops subscriptions | 1 | T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | a node that is not listed passes | 1 | T3/check-agrees/channel |
| 2026-12-24 | sdk/check.ts | a plan that is not listed passes | 1 | T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | an existing subscription passes | 1 | T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | the wallet may not be emptied | 4 | T3/check-agrees/channel, T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | one token too few passes | 4 | T3/check-agrees/channel, T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | the credit does not count | 4 | T3/check-agrees/channel |
| 2026-12-24 | sdk/check.ts | a credit counts for a subscription | 2 | T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | the delegation may not be used up | 5 | T3/check-agrees/channel, T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | a delegation to anybody counts | 1 | T3/check-agrees/channel |
| 2026-12-24 | sdk/check.ts | the allowance may not be used up | 2 | T3/check-agrees/channel, T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | an allowance is not looked at | 2 | T3/check-agrees/channel, T3/check-agrees/subscription |
| 2026-12-24 | program/client.ts | a grant is valid one second too long | 1 | T3/check-agrees/channel |
| 2026-12-24 | program/client.ts | a right that is missing passes | 2 | T3/check-agrees/channel, T3/check-agrees/subscription |
| 2026-12-24 | sdk/user.ts | the grant is not named when opening | 6 | T3/dvpn/delegated-channel-life-cycle, T3/check-agrees/channel |
| 2026-12-24 | program/program.ts | a stream runs in minutes | 1 | T3/dvpn/stream-channel-life-cycle |
| 2026-12-24 | sdk/build.ts | the accounts of a batch are not passed on | 6 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors |
| 2026-12-24 | sdk/check.ts | an address that is no key passes | 1 | T3/check-agrees/channel |
| 2026-12-24 | sdk/check.ts | a free plan is for anybody | 2 | T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | a free plan needs the right of a paid one | 1 | T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | a provider that is not listed passes | 1 | T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | a missing token account passes when the credit is enough | 1 | T3/check-agrees/channel |
| 2026-12-24 | generated/dvpn/events/nodeClosed.ts | NodeClosed is decoded with other fields | 1 | T3/dvpn/node-life-cycle |
| 2026-12-24 | sdk/build.ts | another rent payer is ignored | 1 | T3/dvpn/rent-payer |
| 2026-12-24 | sdk/build.ts | the rent goes back to the signer | 1 | T3/dvpn/rent-payer |
| 2026-12-24 | sdk/user.ts | a free plan names the token account and the vault | 2 | T3/check-agrees/subscription, T3/dvpn/subscription-life-cycle |
| 2026-12-24 | sdk/operator.ts | delistNode uses another builder | 4 | T3/check-agrees/channel, T3/dvpn/grants, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle |
| 2026-12-24 | sdk/operator.ts | listPlan uses another builder | 17 | T3/check-agrees/subscription, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans |
| 2026-12-24 | sdk/operator.ts | delistProvider uses another builder | 4 | T3/check-agrees/subscription, T3/dvpn/grants, T3/dvpn/lease-errors, T3/dvpn/provider-life-cycle |
| 2026-12-24 | sdk/operator.ts | startCloseLease uses another builder | 3 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | sdk/operator.ts | withdrawProviderBalance uses another builder | 2 | T3/dvpn/grants, T3/dvpn/lease-life-cycle |
| 2026-12-24 | sdk/operator.ts | withdrawNodeBond uses another builder | 5 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/grants, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | sdk/operator.ts | sweepNodeFees uses another builder | 2 | T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | sdk/operator.ts | redeemLeaseStreams uses another builder | 3 | T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | sdk/operator.ts | redeemLeaseVouchers uses another builder | 2 | T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | sdk/admin.ts | acceptAuthority uses another builder | 1 | T3/dvpn/governance |
| 2026-12-24 | sdk/user.ts | closeGrant uses another builder | 1 | T3/dvpn/grants |
| 2026-12-24 | sdk/operator.ts | the rent of a bond record has no receiver | 6 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | sdk/operator.ts | the rent of a lease has no receiver | 6 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | sdk/build.ts | the token account of the signer is taken, not of the owner | 12 | T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/check-agrees/channel, T3/dvpn/grants, T3/dvpn/lease-errors, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | sdk/build.ts | the vault is not filled in | 70 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/check-agrees/channel, T3/check-agrees/subscription, T3/dvpn/initialize-config, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/provider-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans |
| 2026-12-24 | sdk/build.ts | the grant of the caller is dropped | 11 | T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/check-agrees/channel, T3/check-agrees/subscription, T3/dvpn/grants, T3/dvpn/subscription-close |
| 2026-12-24 | voucher/voucher.ts | a lease voucher is signed for the channel domain | 2 | T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | sdk/check.ts | a weak key is missing from the list | 2 | T3/check-agrees/channel |
| 2026-12-24 | sdk/check.ts | the sign of a weak key counts | 4 | T3/check-agrees/channel |
| 2026-12-24 | program/client.ts | a closing channel is offered | 3 | T3/dvpn/voucher-channel-life-cycle, T3/find-channels |
| 2026-12-24 | program/client.ts | a channel of another key is offered | 1 | T3/find-channels |
| 2026-12-24 | tests/chain/leases.test.ts | an event is not in any test | 1 | T3/dvpn/event |
| 2026-12-24 | tests/chain/governance.test.ts | an error is not in any test | 1 | T3/dvpn/error |
| 2026-12-24 | tx/preview.ts | the priority fee is left out of the preview | 4 | T3/cost-preview, Sender.preview |
| 2026-12-24 | tx/preview.ts | a limit of the caller is not tried | 1 | Sender.preview |
| 2026-12-24 | tx/preview.ts | a missing fee is taken for zero | 2 | Sender.preview |
| 2026-12-24 | tx/preview.ts | missing balances are taken for none | 2 | Sender.preview |
| 2026-12-24 | tx/preview.ts | the number of balances before is not checked | 1 | Sender.preview |
| 2026-12-24 | tx/preview.ts | the number of balances after is not checked | 1 | Sender.preview |
| 2026-12-24 | tx/preview.ts | gains and losses are swapped | 7 | T3/cost-preview, Sender.preview, a preview with a paymaster |
| 2026-12-24 | tx/preview.ts | accounts without a change are listed | 7 | T3/cost-preview, Sender.preview, a preview with a paymaster |
| 2026-12-24 | tx/preview.ts | a preview does not fall back to the signer | 1 | a preview with a paymaster |
| 2026-12-24 | tx/preview.ts | a preview falls back without permission | 1 | a preview with a paymaster |
| 2026-12-24 | tx/preview.ts | the signer is named and not the paymaster | 1 | a preview with a paymaster |
| 2026-12-24 | tx/preview.ts | a preview signs and builds the transaction | 10 | T3/cost-preview, Sender.preview, a preview leaves no trace |
| 2026-12-24 | tx/tx.ts | a preview does not check the network | 1 | Sender.preview |
| 2026-12-24 | tx/tx.ts | an empty preview is asked about | 1 | Sender.preview |
| 2026-12-24 | tx/tx.ts | the version of the caller is ignored | 1 | Sender.preview |
| 2026-12-24 | tx/tx.ts | a refused preview is another error | 12 | T3/cost-preview, Sender.preview, a preview with a paymaster |
| 2026-12-24 | program/client.ts | a token account is created with the other instruction | 2 | T3/receiver-without-token-account, Client.createTokenAccount |
| 2026-12-24 | program/client.ts | the payer does not sign for the token account | 2 | T3/cost-preview, Client.createTokenAccount |
| 2026-12-24 | program/client.ts | the token account belongs to the payer | 4 | T3/receiver-without-token-account, T3/rent-from-chain, T3/cost-preview, Client.createTokenAccount |
| 2026-12-24 | program/client.ts | the rent is a number in the source | 9 | T3/rent-from-chain, T3/cost-preview, Client.rentOf |
| 2026-12-24 | program/client.ts | the rent is asked for another size | 8 | T3/rent-from-chain, T3/cost-preview, Client.rentOf |
| 2026-12-24 | program/client.ts | the commitment is not used for the rent | 1 | Client.rentOf |
| 2026-12-24 | program/client.ts | the signal does not stop the rent | 1 | Client.rentOf |
| 2026-12-24 | session/session.ts | a price is rounded down | 3 | T9/property-money |
| 2026-12-24 | session/session.ts | only received traffic counts | 1 | T9/property-money |
| 2026-12-24 | session/session.ts | what is ahead can be negative | 1 | T9/property-money |
| 2026-12-24 | session/session.ts | the block does not count for the tolerance | 1 | T9/property-money |
| 2026-12-24 | session/session.ts | a block can be above the maximum | 1 | T9/property-money |
| 2026-12-24 | session/session.ts | a block can be worth one unit | 1 | T9/property-money |
| 2026-12-24 | program/program.ts | a stream goes above its escrow | 1 | T9/property-money |
| 2026-12-24 | program/program.ts | a stream is rounded up | 2 | T9/property-money |
| 2026-12-24 | generated/distributor/instructions/{claim,sweepVaultExcess,withdrawVested}.ts | the default is the classic token program | 15 | T3/distributor/genesis, claim, claim-that-is-wrong, vesting, schedule-buffer |
| 2026-12-24 | generated/distributor/instructions/sweepVaultExcess.ts | genesis: the sweep names the classic token program | 1 | T3/distributor/genesis |
| 2026-12-24 | generated/distributor/instructions/claim.ts | claim: names the classic token program | 14 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer |
| 2026-12-24 | generated/distributor/instructions/withdrawVested.ts | vesting: a withdrawal names the classic token program | 2 | T3/distributor/vesting, T3/distributor/schedule-buffer |
| 2026-12-24 | generated/distributor/instructions/writeRootsChunk.ts | genesis: a chunk of roots has no start | 24 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | generated/distributor/instructions/initializeBitmap.ts | genesis: the claims of a bitmap are one less | 27 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | generated/distributor/logs.ts | event: the parser gives VestedWithdrawn another name | 1 | T3/distributor/vesting |
| 2026-12-24 | generated/distributor/instructions/setTotalClaimable.ts | genesis: the total is not sent | 2 | T3/distributor/genesis, T3/distributor/last-step |
| 2026-12-24 | generated/distributor/instructions/closeBitmap.ts | genesis: a closed bitmap is another one | 1 | T3/distributor/genesis |
| 2026-12-24 | generated/distributor/errors/distributor.ts | only-the-authority: two error codes change places | 2 | T3/distributor, T3/distributor/only-the-authority |
| 2026-12-24 | generated/distributor/instructions/finalizeGenesis.ts | last-step: the commitment is not sent | 26 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | generated/distributor/instructions/claim.ts | claim: both amounts change places | 14 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer |
| 2026-12-24 | generated/distributor/instructions/claim.ts | claim: the index of the leaf is not sent | 2 | T3/distributor/claim, T3/distributor/claim-that-is-wrong |
| 2026-12-24 | generated/distributor/instructions/claim.ts | claim-that-is-wrong: the proof is left out | 2 | T3/distributor/claim, T3/distributor/claim-that-is-wrong |
| 2026-12-24 | tests/support/ledger.ts | claim-that-is-wrong: a signature with high s | 15 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/ledger |
| 2026-12-24 | generated/distributor/accounts/vestingState.ts | vesting: what is paid is read as the total | 1 | T3/distributor/vesting |
| 2026-12-24 | generated/distributor/types/schedule.ts | vesting: begin and end of a schedule change places | 5 | T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/ledger |
| 2026-12-24 | generated/distributor/types/period.ts | vesting: the length of a period is not sent | 2 | T3/distributor/schedule-buffer, T3/distributor/ledger |
| 2026-12-24 | generated/distributor/instructions/stageWrite.ts | schedule-buffer: every piece goes to the beginning | 2 | T3/distributor/schedule-buffer |
| 2026-12-24 | generated/distributor/instructions/stageInit.ts | schedule-buffer: the length is one less | 3 | T3/distributor/schedule-buffer |
| 2026-12-24 | generated/distributor/instructions/stageAbandon.ts | schedule-buffer: another leaf is given up | 1 | T3/distributor/schedule-buffer |
| 2026-12-24 | generated/distributor/instructions/stageFinalize.ts | schedule-buffer: the hash is not sent | 3 | T3/distributor/schedule-buffer |
| 2026-12-24 | tests/support/ledger.ts | ledger: the pairs of the tree are not sorted | 4 | T3/distributor/claim, T3/distributor/ledger |
| 2026-12-24 | tests/chain/distributor-claims.test.ts | instruction: a test no longer sends stageAbandon | 2 | T3/distributor, T3/distributor/schedule-buffer |
| 2026-12-24 | tests/chain/distributor.test.ts | error: a test no longer causes CHUNK_OUT_OF_RANGE | 2 | T3/distributor, T3/distributor/genesis |
| 2026-12-24 | tests/fixtures/SOURCE.md | fixture-programs: the size in SOURCE.md is another one | 1 | T3/fixture-programs |
| 2026-12-24 | sdk/sdk.ts | newSentinel gives the user the parts of the admin | 36 | T4/check-before-channel, T4/check-grant, T4/check-before-subscription, T10/every-instruction-has-one-place, T1/sdk-fills-in |
| 2026-12-24 | program/program.ts | providerUri gives all 128 bytes | 1 | T1/program-texts |
| 2026-12-24 | core/wrap-error.ts | findCause looks at the first error only | 7 | T3/cost-preview, Client.payerSigner |
| 2026-12-24 | generated/dvpn/pdas/channel.ts | findChannelPda uses another seed | 6 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels |
| 2026-12-24 | generated/dvpn/pdas/plan.ts | findPlanPda uses another seed | 6 | T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans |
| 2026-12-24 | generated/dvpn/pdas/provider.ts | findProviderPda uses another seed | 6 | T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planProviderFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerOwnerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionProviderFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | session/session.ts | termsOf swaps the prices | 1 | T1/go/session/termsOf |
| 2026-12-24 | generated/distributor/events/leafClaimed.ts | parseLeafClaimedEvent takes other bytes | 2 | T2/distributor/events |
| 2026-12-24 | generated/distributor/events/vestedWithdrawn.ts | parseVestedWithdrawnEvent takes other bytes | 2 | T2/distributor/events |
| 2026-12-24 | generated/dvpn/events/authorityAccepted.ts | parseAuthorityAcceptedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/authorityProposed.ts | parseAuthorityProposedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/channelCloseStarted.ts | parseChannelCloseStartedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/channelClosed.ts | parseChannelClosedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/channelFunded.ts | parseChannelFundedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/channelOpened.ts | parseChannelOpenedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/channelStreamRedeemed.ts | parseChannelStreamRedeemedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/channelVoucherRedeemed.ts | parseChannelVoucherRedeemedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | tx/rpc-failure.ts | status before code | 6 | failures of real calls (T1/go/tx/tx/TestClassify), failures from the door |
| 2026-12-24 | tx/confirm.ts | expired without knowing the slot | 1 | Sender.settle (T1/go/tx/inflight/TestSender_Settle, T4/crash-after-send) |
| 2026-12-24 | tx/tx.ts | abort in the wallet is ignored | 1 | giving up |
| 2026-12-24 | tx/tx.ts | unclear outcome is tried again | 14 | after the send, before the send, expiry, the error classes |
| 2026-12-24 | tx/tx.ts | abort in the record is ignored | 1 | giving up |
| 2026-12-24 | tx/tx.ts | retry after an expired try is unsent | 16 | after the send, expiry, the error classes |
| 2026-12-24 | tx/program-error.ts | a program error keeps no name | 15 | T3/dvpn/initialize-config, T3/dvpn/governance, program errors |
| 2026-12-24 | sdk/build.ts | changer without the fields that stay | 1 | T1/sdk-fills-in |
| 2026-12-24 | sdk/build.ts | changer forgets what is given | 1 | T1/sdk-fills-in |
| 2026-12-24 | sdk/check.ts | an existing subscription passes (2) | 2 | T3/check-agrees/subscription, T4/check-before-subscription |
| 2026-12-24 | sdk/user.ts | the owner token account of a free plan is named | 3 | T3/check-agrees/subscription, T3/dvpn/subscription-life-cycle, T4/check-before-subscription |
| 2026-12-24 | sdk/build.ts | the owner pays the rent of nobody | 2 | T3/dvpn/rent-payer, T1/sdk-fills-in |
| 2026-12-24 | sdk/build.ts | the batch is not checked and not passed on | 15 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/subscription-life-cycle, T1/sdk-fills-in |
| 2026-12-24 | sdk/admin.ts | initializeConfig uses another builder | 73 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels, T3/check-agrees/channel, T3/check-agrees/subscription, T3/dvpn/initialize-config, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/provider-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/rent-payer, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans |
| 2026-12-24 | sdk/admin.ts | proposeAuthority uses another builder | 2 | T3/dvpn/governance |
| 2026-12-24 | sdk/admin.ts | setParams uses another builder | 2 | T3/dvpn/governance, T1/sdk-fills-in |
| 2026-12-24 | sdk/admin.ts | setPausedMask uses another builder | 7 | T3/check-agrees/channel, T3/check-agrees/subscription, T3/dvpn/governance, T3/dvpn/lease-errors, T3/dvpn/node-and-provider-errors, T3/dvpn/plans |
| 2026-12-24 | sdk/admin.ts | setTreasury uses another builder | 2 | T3/dvpn/governance |
| 2026-12-24 | sdk/admin.ts | sweepConfigFees uses another builder | 1 | T3/dvpn/governance |
| 2026-12-24 | sdk/operator.ts | closeLease uses another builder | 4 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | sdk/operator.ts | closeNode uses another builder | 8 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/rent-payer, T1/sdk-fills-in |
| 2026-12-24 | sdk/operator.ts | closePlan uses another builder | 2 | T3/dvpn/grants, T3/dvpn/plans |
| 2026-12-24 | sdk/operator.ts | closeProvider uses another builder | 5 | T3/dvpn/grants, T3/dvpn/lease-errors, T3/dvpn/provider-life-cycle, T3/dvpn/plans, T1/sdk-fills-in |
| 2026-12-24 | tx/rpc-failure.ts | closed port not seen | 1 | failures of real calls (T1/go/tx/tx/TestClassify) |
| 2026-12-24 | tx/rpc-failure.ts | unhealthy server not transient | 1 | failures of real calls (T1/go/tx/tx/TestClassify) |
| 2026-12-24 | sdk/operator.ts | delistPlan uses another builder | 3 | T3/check-agrees/subscription, T3/dvpn/grants, T3/dvpn/plans |
| 2026-12-24 | sdk/operator.ts | fundLeases uses another builder | 3 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | sdk/operator.ts | listNode uses another builder | 44 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels, T3/check-agrees/channel, T3/check-agrees/subscription, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | sdk/operator.ts | listProvider uses another builder | 24 | T3/check-agrees/subscription, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/provider-life-cycle, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans |
| 2026-12-24 | sdk/operator.ts | openLease uses another builder | 7 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T1/sdk-fills-in |
| 2026-12-24 | sdk/operator.ts | openNode uses another builder | 47 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels, T3/check-agrees/channel, T3/check-agrees/subscription, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/rent-payer, T1/sdk-fills-in |
| 2026-12-24 | sdk/operator.ts | openPlan uses another builder | 20 | T3/check-agrees/subscription, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans, T1/sdk-fills-in |
| 2026-12-24 | sdk/operator.ts | openProvider uses another builder | 26 | T3/check-agrees/subscription, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/provider-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans, T1/sdk-fills-in |
| 2026-12-24 | sdk/operator.ts | redeemChannelStreams uses another builder | 4 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/governance |
| 2026-12-24 | sdk/operator.ts | redeemChannelVouchers uses another builder | 3 | T3/dvpn/channel-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | tx/network.ts | wrong network passes | 2 | Sender.settle (T1/go/tx/inflight/TestSender_Settle, T4/crash-after-send), checkNetwork |
| 2026-12-24 | tx/network.ts | missing method is an error | 1 | checkNetwork |
| 2026-12-24 | tx/network.ts | failed read passes | 1 | checkNetwork |
| 2026-12-24 | tx/priority-fee.ts | oldest slots used | 2 | estimatePriorityFee (T1/go/tx/tx/TestEstimatePriorityFee) |
| 2026-12-24 | generated/daemon/daemon_pb.ts | the service of the daemon is another one | 2 | T7/every-call |
| 2026-12-24 | generated/daemon/daemon_pb.ts | the service of a client is another one | 8 | T7/every-call |
| 2026-12-24 | generated/daemon/daemon_pb.ts | the service of a node is another one | 10 | T7/every-call |
| 2026-12-24 | generated/daemon/daemon_pb.ts | the service of a provider is another one | 9 | T7/every-call |
| 2026-12-24 | daemon/daemon.ts | connectDaemon opens another socket | 6 | T7/calls, T7/errors, T7/watch |
| 2026-12-24 | daemon/daemon.ts | close leaves the connection open | 1 | T7/watch |
| 2026-12-24 | daemon/instance.ts | endpointOf names another file | 2 | T1/go/daemon/instance/instance/TestStateRoot |
| 2026-12-24 | daemon/instance.ts | listInstances does not sort | 1 | T1/go/daemon/instance/instance/TestList |
| 2026-12-24 | daemon/instance.ts | parseTag takes a leading zero | 2 | T1/go/daemon/instance/instance/TestList, T1/go/daemon/instance/instance/TestParse |
| 2026-12-24 | daemon/instance.ts | roleOf takes a provider for a node | 1 | T1/go/daemon/instance/instance/TestTag |
| 2026-12-24 | daemon/instance.ts | stateRoot names another folder on Linux | 1 | T1/go/daemon/instance/instance/TestStateRoot |
| 2026-12-24 | auth/auth.ts | unixSeconds rounds instead of cutting | 1 | the numbers that others count on |
| 2026-12-24 | core/logs.ts | streamEvents gives the events of a failed transaction | 1 | T1/go/core/logs/TestStreamEvents |
| 2026-12-24 | core/watch.ts | watch gives an account of another program | 1 | T1/go/core/watch/TestWatch |
| 2026-12-24 | tx/tx.ts | rentPayer is always the signer | 3 | Sender.rentPayer (T1/go/tx/paymaster/TestSender_RentPayer), paymaster failure: rent payer instruction fails (T1/go/tx/paymaster/TestSender_Send_PaymasterFailure, T4/paymaster-changes-message) |
| 2026-12-24 | tx/tx.ts | settle asks without looking at the network | 1 | Sender.settle (T1/go/tx/inflight/TestSender_Settle, T4/crash-after-send) |
| 2026-12-24 | tx/confirm.ts | settle takes a height that is reached for one that is past | 1 | Sender.settle (T1/go/tx/inflight/TestSender_Settle, T4/crash-after-send) |
| 2026-12-24 | generated/dvpn/events/configFeesSwept.ts | parseConfigFeesSweptEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/configInitialized.ts | parseConfigInitializedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/grantClosed.ts | parseGrantClosedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/grantOpened.ts | parseGrantOpenedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/grantUpdated.ts | parseGrantUpdatedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/grantUsed.ts | parseGrantUsedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/leaseCloseStarted.ts | parseLeaseCloseStartedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/leaseClosed.ts | parseLeaseClosedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/leaseFunded.ts | parseLeaseFundedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/leaseOpened.ts | parseLeaseOpenedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/leaseStreamRedeemed.ts | parseLeaseStreamRedeemedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/leaseVoucherRedeemed.ts | parseLeaseVoucherRedeemedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/nodeBondWithdrawn.ts | parseNodeBondWithdrawnEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/nodeClosed.ts | parseNodeClosedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/nodeDelisted.ts | parseNodeDelistedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/nodeFeesSwept.ts | parseNodeFeesSweptEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/nodeListed.ts | parseNodeListedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/nodeOpened.ts | parseNodeOpenedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/nodeRevenueWithdrawn.ts | parseNodeRevenueWithdrawnEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/nodeUpdated.ts | parseNodeUpdatedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/paramsSet.ts | parseParamsSetEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/pausedMaskSet.ts | parsePausedMaskSetEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/planClosed.ts | parsePlanClosedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/planDelisted.ts | parsePlanDelistedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/planListed.ts | parsePlanListedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/planOpened.ts | parsePlanOpenedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/planUpdated.ts | parsePlanUpdatedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerBalanceWithdrawn.ts | parseProviderBalanceWithdrawnEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerBondWithdrawn.ts | parseProviderBondWithdrawnEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerClosed.ts | parseProviderClosedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerDelisted.ts | parseProviderDelistedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerFeesSwept.ts | parseProviderFeesSweptEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerListed.ts | parseProviderListedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerOpened.ts | parseProviderOpenedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerRevenueWithdrawn.ts | parseProviderRevenueWithdrawnEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/providerUpdated.ts | parseProviderUpdatedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/subscriptionClosed.ts | parseSubscriptionClosedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/subscriptionOpened.ts | parseSubscriptionOpenedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/treasurySet.ts | parseTreasurySetEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/userBalanceWithdrawn.ts | parseUserBalanceWithdrawnEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | generated/dvpn/events/userCreated.ts | parseUserCreatedEvent takes other bytes | 2 | T2/dvpn/events |
| 2026-12-24 | sdk/operator.ts | sweepProviderFees uses another builder | 1 | T3/dvpn/subscription-life-cycle |
| 2026-12-24 | sdk/operator.ts | updateNode uses another builder | 3 | T3/dvpn/grants, T3/dvpn/node-life-cycle, T1/sdk-fills-in |
| 2026-12-24 | sdk/operator.ts | updatePlan uses another builder | 3 | T3/dvpn/grants, T3/dvpn/plans, T1/sdk-fills-in |
| 2026-12-24 | sdk/operator.ts | updateProvider uses another builder | 3 | T3/dvpn/grants, T3/dvpn/provider-life-cycle, T1/sdk-fills-in |
| 2026-12-24 | sdk/operator.ts | withdrawNodeRevenue uses another builder | 3 | T3/dvpn/grants, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | sdk/operator.ts | withdrawProviderBond uses another builder | 2 | T3/dvpn/grants, T3/dvpn/provider-life-cycle |
| 2026-12-24 | sdk/operator.ts | withdrawProviderRevenue uses another builder | 2 | T3/dvpn/grants, T3/dvpn/subscription-life-cycle |
| 2026-12-24 | sdk/user.ts | closeChannel uses another builder | 12 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/check-agrees/channel, T3/check-agrees/subscription, T3/dvpn/grants |
| 2026-12-24 | sdk/user.ts | closeSubscription uses another builder | 5 | T3/dvpn/grants, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close |
| 2026-12-24 | sdk/user.ts | fundChannels uses another builder | 6 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/grants, T1/sdk-fills-in |
| 2026-12-24 | sdk/user.ts | openGrant uses another builder | 16 | T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/check-agrees/channel, T3/check-agrees/subscription, T3/dvpn/grants, T3/dvpn/subscription-close, T1/sdk-fills-in |
| 2026-12-24 | sdk/user.ts | startCloseChannel uses another builder | 6 | T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/find-channels, T3/dvpn/grants |
| 2026-12-24 | sdk/user.ts | updateGrant uses another builder | 4 | T3/check-agrees/subscription, T3/dvpn/grants, T1/sdk-fills-in |
| 2026-12-24 | sdk/user.ts | withdrawBalance uses another builder | 3 | T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/openNode.ts | getOpenNodeInstructionAsync has another discriminator | 35 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels, T3/check-agrees/channel, T3/check-agrees/subscription |
| 2026-12-24 | generated/dvpn/instructions/closeNode.ts | getCloseNodeInstructionAsync has another discriminator | 2 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/redeemChannelStreams.ts | getRedeemChannelStreamsInstructionAsync has another discriminator | 4 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/fundChannels.ts | getFundChannelsInstructionAsync has another discriminator | 8 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/startCloseChannel.ts | getStartCloseChannelInstructionAsync has another discriminator | 8 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/find-channels, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/withdrawNodeBond.ts | getWithdrawNodeBondInstructionAsync has another discriminator | 2 | T3/dvpn/stream-channel-life-cycle, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/withdrawUserBalance.ts | getWithdrawUserBalanceInstructionAsync has another discriminator | 5 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/redeemChannelVouchers.ts | getRedeemChannelVouchersInstructionAsync has another discriminator | 5 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | generated/dvpn/instructions/delistNode.ts | getDelistNodeInstruction has another discriminator | 2 | T3/check-agrees/channel, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/delistPlan.ts | getDelistPlanInstruction has another discriminator | 2 | T3/check-agrees/subscription, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/delistProvider.ts | getDelistProviderInstruction has another discriminator | 2 | T3/check-agrees/subscription, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/openPlan.ts | getOpenPlanInstructionAsync has another discriminator | 12 | T3/check-agrees/subscription, T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/updateGrant.ts | getUpdateGrantInstruction has another discriminator | 3 | T3/check-agrees/subscription, T3/dvpn/grants |
| 2026-12-24 | generated/distributor/instructions/initializeRoots.ts | getInitializeRootsInstructionAsync has another discriminator, distributor | 13 | T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | generated/distributor/instructions/initializeConfig.ts | getInitializeConfigInstructionAsync has another discriminator, distributor | 17 | T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | generated/dvpn/instructions/initializeConfig.ts | getInitializeConfigInstructionAsync has another discriminator | 9 | T3/dvpn/initialize-config, T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/acceptAuthority.ts | getAcceptAuthorityInstructionAsync has another discriminator | 1 | T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/proposeAuthority.ts | getProposeAuthorityInstructionAsync has another discriminator | 2 | T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/setParams.ts | getSetParamsInstructionAsync has another discriminator | 2 | T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/setPausedMask.ts | getSetPausedMaskInstructionAsync has another discriminator | 2 | T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/setTreasury.ts | getSetTreasuryInstructionAsync has another discriminator | 2 | T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/sweepConfigFees.ts | getSweepConfigFeesInstructionAsync has another discriminator | 1 | T3/dvpn/governance |
| 2026-12-24 | generated/dvpn/instructions/closeGrant.ts | getCloseGrantInstruction has another discriminator | 1 | T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/openGrant.ts | getOpenGrantInstructionAsync has another discriminator | 3 | T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/instructions/closeLease.ts | getCloseLeaseInstructionAsync has another discriminator | 4 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/closeProvider.ts | getCloseProviderInstructionAsync has another discriminator | 2 | T3/dvpn/grants, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/fundLeases.ts | getFundLeasesInstructionAsync has another discriminator | 3 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/listNode.ts | getListNodeInstruction has another discriminator | 6 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/listProvider.ts | getListProviderInstruction has another discriminator | 6 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/openLease.ts | getOpenLeaseInstructionAsync has another discriminator | 6 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/openProvider.ts | getOpenProviderInstructionAsync has another discriminator | 6 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/startCloseLease.ts | getStartCloseLeaseInstructionAsync has another discriminator | 3 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/withdrawProviderBalance.ts | getWithdrawProviderBalanceInstructionAsync has another discriminator | 2 | T3/dvpn/grants, T3/dvpn/lease-life-cycle |
| 2026-12-24 | generated/dvpn/instructions/updateNode.ts | getUpdateNodeInstruction has another discriminator | 2 | T3/dvpn/grants, T3/dvpn/node-life-cycle |
| 2026-12-24 | generated/dvpn/instructions/updateProvider.ts | getUpdateProviderInstruction has another discriminator | 2 | T3/dvpn/grants, T3/dvpn/provider-life-cycle |
| 2026-12-24 | generated/dvpn/instructions/withdrawNodeRevenue.ts | getWithdrawNodeRevenueInstructionAsync has another discriminator | 3 | T3/dvpn/grants, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | generated/dvpn/instructions/withdrawProviderBond.ts | getWithdrawProviderBondInstructionAsync has another discriminator | 2 | T3/dvpn/grants, T3/dvpn/provider-life-cycle |
| 2026-12-24 | generated/dvpn/instructions/closePlan.ts | getClosePlanInstruction has another discriminator | 2 | T3/dvpn/grants, T3/dvpn/plans |
| 2026-12-24 | generated/dvpn/instructions/closeSubscription.ts | getCloseSubscriptionInstruction has another discriminator | 5 | T3/dvpn/grants, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close |
| 2026-12-24 | generated/dvpn/instructions/listPlan.ts | getListPlanInstruction has another discriminator | 7 | T3/dvpn/grants, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans |
| 2026-12-24 | generated/dvpn/instructions/updatePlan.ts | getUpdatePlanInstruction has another discriminator | 2 | T3/dvpn/grants, T3/dvpn/plans |
| 2026-12-24 | generated/dvpn/instructions/withdrawProviderRevenue.ts | getWithdrawProviderRevenueInstructionAsync has another discriminator | 2 | T3/dvpn/grants, T3/dvpn/subscription-life-cycle |
| 2026-12-24 | generated/dvpn/instructions/redeemLeaseStreams.ts | getRedeemLeaseStreamsInstructionAsync has another discriminator | 3 | T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/redeemLeaseVouchers.ts | getRedeemLeaseVouchersInstructionAsync has another discriminator | 2 | T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors |
| 2026-12-24 | generated/dvpn/instructions/sweepNodeFees.ts | getSweepNodeFeesInstructionAsync has another discriminator | 2 | T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors |
| 2026-12-24 | generated/dvpn/instructions/sweepProviderFees.ts | getSweepProviderFeesInstructionAsync has another discriminator | 1 | T3/dvpn/subscription-life-cycle |
| 2026-12-24 | generated/dvpn/pdas/config.ts | findConfigPda uses another seed | 167 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels, T3/dvpn/initialize-config, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/provider-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/rent-payer, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans, T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/dvpn/pdas/grant.ts | findGrantPda uses another seed | 11 | T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T3/dvpn/grants, T3/dvpn/subscription-close, T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/dvpn/pdas/lease.ts | findLeasePda uses another seed | 11 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/dvpn/pdas/node.ts | findNodePda uses another seed | 22 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/rent-payer, T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/dvpn/pdas/nodeUnbonding.ts | findNodeUnbondingPda uses another seed | 22 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/rent-payer, T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/dvpn/pdas/providerUnbonding.ts | findProviderUnbondingPda uses another seed | 19 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/lease-errors, T3/dvpn/provider-life-cycle, T3/dvpn/node-and-provider-errors, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans, T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/dvpn/pdas/subscription.ts | findSubscriptionPda uses another seed | 13 | T3/dvpn/grants, T3/dvpn/lease-life-cycle, T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans, T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/dvpn/pdas/user.ts | findUserPda uses another seed | 23 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/find-channels, T3/dvpn/governance, T3/dvpn/grants, T3/dvpn/node-life-cycle, T3/dvpn/node-and-provider-errors, T2/dvpn/instruction, T2 addresses |
| 2026-12-24 | generated/distributor/pdas/bitmap.ts | findBitmapPda uses another seed | 29 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | generated/distributor/pdas/config.ts | findConfigPda uses another seed (2) | 32 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | sdk/admin.ts | newAdmin gives nothing | 1 | the parts of the SDK alone |
| 2026-12-24 | sdk/operator.ts | newOperator gives nothing | 1 | the parts of the SDK alone |
| 2026-12-24 | sdk/user.ts | newUser gives nothing | 1 | the parts of the SDK alone |
| 2026-12-24 | generated/dvpn/instructions/openSubscription.ts | getOpenSubscriptionInstructionAsync has another discriminator | 6 | T3/dvpn/subscription-life-cycle, T3/dvpn/subscription-close, T3/dvpn/plans |
| 2026-12-24 | auth/ed25519.ts | a weak key is missing from the list | 3 | T3/check-agrees/channel, T4/check-before-channel |
| 2026-12-24 | tx/prepare.ts | the blockhash is read before the simulation | 1 | the calls of a payment |
| 2026-12-24 | tx/confirm.ts | the next read of the status does not wait | 1 | the calls of a payment |
| 2026-12-24 | tx/confirm.ts | the next read of the height does not wait | 1 | the calls of a payment |
| 2026-12-24 | tx/tx.ts | a failed check of the network is kept | 1 | the calls of a payment |
| 2026-12-24 | tx/tx.ts | a failed read of the fees is kept | 1 | the calls of a payment |
| 2026-12-24 | tx/prepare.ts | a payment is simulated twice | 1 | the calls of a payment |
| 2026-12-24 | tx/confirm.ts | a waiting payment asks twice as often | 1 | the calls of a payment |
| 2026-12-24 | tx/tx.ts | the network is asked before each payment | 2 | the calls of a payment |
| 2026-12-24 | tx/prepare.ts | the least units are asked for whatever the simulation says | 1 | T4/compute-limit-on-wire |
| 2026-12-24 | tx/prepare.ts | the used units are not read | 1 | T4/compute-limit-on-wire |
| 2026-12-24 | tx/prepare.ts | the units may pass the most of the chain | 1 | T4/compute-limit-on-wire |
| 2026-12-24 | tx/prepare.ts | the price in version 0 is multiplied by the units | 1 | T4/fee-in-version-0 |
| 2026-12-24 | tx/prepare.ts | version 0 names a price of nothing | 2 | T4/fee-in-version-0, T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | a missing signature of the payer passes | 1 | T4/nothing-without-a-signature |
| 2026-12-24 | tx/prepare.ts | a refused signature is not named | 1 | T4/nothing-without-a-signature |
| 2026-12-24 | tx/prepare.ts | a signature that the paymaster left out has another error | 1 | T4/nothing-without-a-signature |
| 2026-12-24 | tx/prepare.ts | a rent payer that is gone is not the fault of the paymaster | 1 | T4/nothing-without-a-signature |
| 2026-12-24 | tx/prepare.ts | the simulation is not named | 1 | T4/step-that-failed |
| 2026-12-24 | tests/fixtures/SOURCE.md | fixture-programs: the size in SOURCE.md is another one | 1 | T3/fixture-programs |
| 2026-12-24 | program/batch.ts | a negative capacity | 2 | T1/go/program/batch/TestCapacityFor, T1/go/program/batch/TestSplitBatches_UnknownKind |
| 2026-12-24 | tx/prepare.ts | the read of the blockhash is not named | 1 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | the cause of a missing blockhash is lost | 2 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | the quote is not named | 1 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | the program of an instruction in version 0 is not read | 1 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | one look less for a new blockhash | 1 | T4/equal-payment-without-a-new-blockhash |
| 2026-12-24 | tx/prepare.ts | no new blockhash is an error without words | 1 | T4/equal-payment-without-a-new-blockhash |
| 2026-12-24 | tests/chain/governance.test.ts | an error is not in any test (2) | 1 | T3/dvpn/initialize-config |
| 2026-12-24 | tx/prepare.ts | the signature of the paymaster is not named | 1 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | version 0 names a price of nothing | 2 | T4/fee-in-version-0, T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | a missing signature of the payer passes | 1 | T4/nothing-without-a-signature |
| 2026-12-24 | tx/prepare.ts | a refused signature is not named | 1 | T4/nothing-without-a-signature |
| 2026-12-24 | tx/prepare.ts | a signature that the paymaster left out has another error | 1 | T4/nothing-without-a-signature |
| 2026-12-24 | tx/prepare.ts | a rent payer that is gone is not the fault of the paymaster | 1 | T4/nothing-without-a-signature |
| 2026-12-24 | tx/prepare.ts | the simulation is not named | 1 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | the read of the blockhash is not named | 1 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | the cause of a missing blockhash is lost | 2 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | the quote is not named | 1 | T4/step-that-failed |
| 2026-12-24 | tx/prepare.ts | the signature of the paymaster is not named | 1 | T4/step-that-failed |
| 2026-12-24 | tx/paymaster.ts | rent of any account is the fault of the paymaster | 3 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | rent of an account without a number is the first one | 2 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | an error without an instruction is the fault of the paymaster | 2 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | an instruction that is not there is the fault of the paymaster | 1 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | the transfer to the paymaster is the fault of the user | 1 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | any instruction is the fault of the rent payer | 3 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | a rent payer who signs nothing counts | 1 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | somebody else's signature counts as that of the rent payer | 1 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | a rent payer who pays the fee does not count | 1 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | every error is one of size | 1 | T4/who-is-to-blame |
| 2026-12-24 | auth/auth.ts | the detail of a mismatch is not said | 1 | T1/auth-error-texts |
| 2026-12-24 | auth/auth.ts | the cause is not said | 2 | T1/auth-error-texts |
| 2026-12-24 | tx/paymaster.ts | the size is nobody's fault | 1 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | the signer pays for any error | 1 | T4/who-is-to-blame |
| 2026-12-24 | tx/paymaster.ts | a signer that comes with its account is unknown | 1 | toSelfPaid |
| 2026-12-24 | tx/paymaster.ts | the address of the paymaster is not named in the error | 1 | the errors of a paymaster |
| 2026-12-24 | tx/paymaster.ts | the fee transfer is not named in the error | 1 | the errors of a paymaster |
| 2026-12-24 | tx/network.ts | the question for the network cannot be stopped | 1 | the question for the network |
| 2026-12-24 | tx/network.ts | the networks are not named | 1 | the question for the network |
| 2026-12-24 | auth/ed25519.ts | a signature may have any length | 1 | a signature that is not there |
| 2026-12-24 | auth/ed25519.ts | the sign of a point of small order hides it | 7 | T2/small-order-points |
| 2026-12-24 | auth/ed25519.ts | the signer may be a point of small order | 14 | T2/small-order-points |
| 2026-12-24 | auth/ed25519.ts | the signature may hold a point of small order | 14 | T2/small-order-points |
| 2026-12-24 | auth/ed25519.ts | one point of order 8 is not known | 2 | T2/small-order-points |
| 2026-12-24 | auth/ed25519.ts | the other point of order 8 is not known | 2 | T2/small-order-points |
| 2026-12-24 | auth/ed25519.ts | a form that is not reduced is not known | 2 | T2/small-order-points |
| 2026-12-24 | auth/ed25519.ts | an answer without signatures is not expected | 1 | a signature that is not there |
| 2026-12-24 | sdk/operator.ts | a payment into leases has no limit | 1 | T1/batch-limits |
| 2026-12-24 | sdk/operator.ts | redeeming by time has no limit | 2 | T1/batch-limits |
| 2026-12-24 | sdk/operator.ts | redeeming vouchers has no limit | 2 | T1/batch-limits |
| 2026-12-24 | sdk/operator.ts | taking the fees has no limit | 2 | T1/batch-limits |
| 2026-12-24 | sdk/user.ts | a payment into channels has no limit | 1 | T1/batch-limits |
| 2026-12-24 | tests/support/soak.ts | the record is written after the send | 2 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | a kill makes the next process pay again | 2 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | a payment that is not clear is made again | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | expired is taken for unpaid without a look at the account | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | nothing is disturbed | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | a line that was cut off stays | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | two payments of one bill are not seen | 2 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | a payment that the chain does not have is not seen | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | a payment that the journal does not know is not seen | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | a signature that was not written down is not seen | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | the run goes on after a double payment | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | the limit is not held | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | every instruction is a payment | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | more money than expected is only noted | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | a wrong escrow does not look for a double payment | 1 | T11/soak-proves-itself |
| 2026-12-24 | tests/support/soak.ts | a history that comes late ends the look for it | 1 | T11/soak-proves-itself |
| 2026-12-24 | tx/errors.ts | an error always has a cause | 2 | T1/send-error-texts |
| 2026-12-24 | tx/errors.ts | the label is not said | 5 | T1/send-error-texts |
| 2026-12-24 | tx/errors.ts | a failed retry does not say what came before | 1 | T1/send-error-texts |
| 2026-12-24 | tx/errors.ts | a failed retry loses its cause | 1 | T1/send-error-texts |
| 2026-12-24 | tx/errors.ts | an unclear outcome does not name the transaction | 2 | T1/send-error-texts |
| 2026-12-24 | tx/errors.ts | the size and the limit are not said | 1 | T1/send-error-texts |
| 2026-12-24 | tx/errors.ts | a transient error loses its cause | 1 | T1/send-error-texts |
| 2026-12-24 | tx/program-error.ts | an error of a program loses its cause | 1 | programError |
| 2026-12-24 | tx/program-error.ts | a code that the program does not have gets a name | 1 | programError |
| 2026-12-24 | tx/program-error.ts | a code that the distributor does not have gets a name | 1 | programError |
| 2026-12-24 | tx/program-error.ts | an error that the logs name is named again | 1 | programError |
| 2026-12-24 | tx/program-error.ts | the programs are mixed up | 1 | programError |
| 2026-12-24 | paymaster/kora.ts | the key for the server may break the header | 1 | new Kora |
| 2026-12-24 | paymaster/kora.ts | the user pays without being asked | 1 | new Kora |
| 2026-12-24 | paymaster/kora.ts | the server does not get its key | 1 | new Kora |
| 2026-12-24 | paymaster/kora.ts | every refusal is taken for a method that is off | 3 | Kora.sign (T1/go/paymaster/kora/TestKora_Sign_ReportsDisabledMethod) |
| 2026-12-24 | paymaster/kora.ts | a transaction without a payer goes to the server | 1 | Kora.sign (T1/go/paymaster/kora/TestKora_Sign_ReportsDisabledMethod) |
| 2026-12-24 | paymaster/kora.ts | the read of the mint cannot be stopped | 1 | Kora.feeTransfer |
| 2026-12-24 | paymaster/kora.ts | the price and the limit are not said | 1 | Kora.feeTransfer |
| 2026-12-24 | sdk/check.ts | a subscription that is there is not noticed | 4 | T3/check-agrees/subscription, T4/check-before-subscription, T4/subscription-that-exists |
| 2026-12-24 | sdk/check.ts | an address that only holds SOL counts as a subscription | 1 | T3/check-agrees/subscription |
| 2026-12-24 | sdk/check.ts | a subscription ends one second late | 4 | T3/check-agrees/subscription, T4/subscription-that-exists, T4/close-a-running-subscription |
| 2026-12-24 | sdk/check.ts | a running subscription is said to be over | 1 | T4/subscription-that-exists |
| 2026-12-24 | sdk/check.ts | subscriptionExists does not say which one | 1 | T4/subscription-that-exists |
| 2026-12-24 | sdk/check.ts | the clock of this computer decides about closing | 3 | T4/close-a-running-subscription |
| 2026-12-24 | sdk/check.ts | a server without a clock is not named | 1 | T4/close-a-running-subscription |
| 2026-12-24 | sdk/check.ts | the end is given in the wrong unit | 2 | T4/subscription-that-exists, T4/close-a-running-subscription |
| 2026-12-24 | sdk/user.ts | closing a running subscription needs no word | 4 | T3/check-agrees/subscription, T4/close-a-running-subscription |
| 2026-12-24 | sdk/user.ts | evenIfRunning is not heard | 2 | T3/check-agrees/subscription, T4/close-a-running-subscription |
| 2026-12-24 | sdk/user.ts | a false evenIfRunning closes too | 1 | T4/close-a-running-subscription |
| 2026-12-24 | sdk/user.ts | closing forgets the slot and the signal | 1 | T4/close-a-running-subscription |
| 2026-12-24 | examples/ask-another-server.ts | the other server is sent the payment too | 1 | T12/ask-another-server |
| 2026-12-24 | examples/ask-another-server.ts | an expired payment counts as landed | 2 | T12/ask-another-server |
| 2026-12-24 | examples/find-channel.ts | the clock of this computer is kept | 1 | T12/find-lost-channel |
| 2026-12-24 | examples/find-channel.ts | older channels are found too | 1 | T12/find-lost-channel |
| 2026-12-24 | examples/find-channel.ts | a channel of the same second is missed | 1 | T12/find-lost-channel |
| 2026-12-24 | examples/find-channel.ts | another escrow fits too | 1 | T12/find-lost-channel |
| 2026-12-24 | examples/find-channel.ts | another node fits too | 1 | T12/find-lost-channel |
| 2026-12-24 | examples/find-channel.ts | another owner fits too | 1 | T12/find-lost-channel |
| 2026-12-24 | sdk/check.ts | subscriptionRunning does not say which one | 1 | T4/close-a-running-subscription |
| 2026-12-24 | sdk/check.ts | an existing subscription passes | 2 | T4/check-before-subscription, T4/subscription-that-exists |
| 2026-12-24 | sdk/check.ts | an existing subscription passes (2) | 4 | T3/check-agrees/subscription, T4/check-before-subscription, T4/subscription-that-exists |
| 2026-12-24 | examples/ask-another-server.ts | the first silent server ends the search | 1 | T12/ask-another-server |
| 2026-12-24 | program/client.ts | the batch accounts are left out | 10 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle, T3/dvpn/channel-errors, T1/go/program/client/TestClient_RemainingAccounts_WritableNonSigners |
| 2026-12-24 | program/client.ts | a closing channel is offered (2) | 4 | T3/dvpn/voucher-channel-life-cycle, T3/find-channels, T1/find-open-channels |
| 2026-12-24 | tx/paymaster.ts | fallback after giving up | 1 | the fallback |
| 2026-12-24 | tx/prepare.ts | a changed message is taken | 1 | T4/paymaster-has-the-transaction |
| 2026-12-24 | tx/tx.ts | a refused payment is signed again with a paymaster | 1 | T4/paymaster-has-the-transaction |
| 2026-12-24 | tx/prepare.ts | a transaction without the signature of the paymaster is sent | 2 | T4/paymaster-has-the-transaction |
| 2026-12-24 | tx/prepare.ts | the paymaster gets it after the caller gave up | 1 | T4/paymaster-has-the-transaction |
| 2026-12-24 | tx/tx.ts | a failed record is called unsent with a paymaster | 1 | T4/paymaster-has-the-transaction |
| 2026-12-24 | tx/tx.ts | a failure at the paymaster is called unsent | 4 | T4/paymaster-has-the-transaction |
| 2026-12-24 | tx/prepare.ts | the signer pays while the paymaster has the transaction | 4 | T4/paymaster-has-the-transaction |
| 2026-12-24 | tx/prepare.ts | a wrong signature of the paymaster is taken | 1 | T4/paymaster-has-the-transaction |
| 2026-12-24 | tx/prepare.ts | no fallback without a connection | 1 | T4/paymaster-has-the-transaction |
| 2026-12-24 | providerapi/providerapi.ts | bad metadata of a provider has no step | 1 | T1/go/providerapi/providerapi/TestDiscover |
| 2026-12-24 | providerapi/providerapi.ts | provider uri error without its name | 3 | T1/go/providerapi/providerapi/TestDiscover |
| 2026-12-24 | providerapi/providerapi.ts | the provider that was asked is not named | 1 | T1/go/providerapi/providerapi/TestDiscover |
| 2026-12-24 | providerapi/providerapi.ts | a wrong address of a provider has no step | 1 | T1/go/providerapi/providerapi/TestDiscover |
| 2026-12-24 | providerapi/providerapi.ts | a provider is asked although the caller has stopped | 1 | T1/go/providerapi/providerapi/TestDiscover |
| 2026-12-24 | program/client.ts | the options of a client for reads are not looked at | 1 | new Client |
| 2026-12-24 | program/client.ts | one kind of account is another kind | 2 | T1/client-readers |
| 2026-12-24 | core/fetch.ts | a search is repeated by a timer | 1 | T1/client-readers |
| 2026-12-24 | core/fetch.ts | an account cannot be read by its address | 2 | T1/go/program/client/TestClient_Config, T1/client-readers |
| 2026-12-24 | tests/support/chain.ts | Go's variant is never sent | 3 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle |
| 2026-12-24 | tests/support/chain.ts | Go's variant has another state | 3 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/stream-channel-life-cycle, T3/dvpn/delegated-channel-life-cycle |
| 2026-12-24 | tests/fixtures/SOURCE.md | the program bytes differ from SOURCE.md | 1 | T3/fixture-programs |
| 2026-12-24 | door/door-limit.ts | reading a transaction has no limit of its own | 1 | T4/method-limits |
| 2026-12-24 | auth/ticket.ts | a ticket has no end | 1 | T9/property-tickets |
| 2026-12-24 | auth/ticket.ts | a ticket is good on any node | 1 | T9/property-tickets |
| 2026-12-24 | auth/request.ts | the nonce of a request has any length | 1 | T9/property-codecs |
| 2026-12-24 | voucher/voucher.ts | time and amount of a voucher change places | 1 | T9/property-codecs |
| 2026-12-24 | voucher/voucher.ts | any voucher signature is good | 1 | T9/property-vouchers |
| 2026-12-24 | voucher/voucher.ts | lease vouchers have the domain of channels | 2 | T9/property-codecs, T9/property-vouchers |
| 2026-12-24 | key/key.ts | the halves of a key change places | 1 | T9/property-key-files |
| 2026-12-24 | auth/ticket.ts | the wrong length is filled up or cut | 1 | T9/property-codecs |
| 2026-12-24 | auth/auth.ts | the purpose is not signed | 1 | T9/property-tickets |
| 2026-12-24 | session/paidseconds.ts | a node can claim any time | 1 | T9/property-money |
| 2026-12-24 | door/rpc-attempt.ts | the cause of a copy is lost | 2 | T13/redaction: what caused an error |
| 2026-12-24 | door/rpc-attempt.ts | HTTP 400 is no refusal | 1 | the text of an error |
| 2026-12-24 | door/rpc-attempt.ts | a user without a password is left in the address | 1 | addressOf |
| 2026-12-24 | door/rpc-attempt.ts | a circle of causes counts as never connected | 3 | T4/http-429-before-send, T4/reset-on-send: whether the request may have left |
| 2026-12-24 | door/rpc-attempt.ts | the whole address is shown | 2 | T13/redaction: cleaner |
| 2026-12-24 | door/rpc-attempt.ts | path and query are hidden one by one | 1 | T13/redaction: cleaner |
| 2026-12-24 | door/rpc-attempt.ts | a key of 8 characters is shown | 1 | T13/redaction: cleaner |
| 2026-12-24 | door/rpc-attempt.ts | every word of the address is a key | 2 | T13/redaction: cleaner |
| 2026-12-24 | door/rpc-attempt.ts | only the text of an error is searched for the key | 1 | T13/redaction: what caused an error |
| 2026-12-24 | door/rpc-attempt.ts | a circle of causes has no end | 3 | T4/http-429-before-send, T4/reset-on-send: whether the request may have left |
| 2026-12-24 | door/rpc-attempt.ts | one address that failed is enough | 1 | T4/http-429-before-send, T4/reset-on-send: whether the request may have left |
| 2026-12-24 | door/rpc-attempt.ts | a request does not say that it is JSON | 5 | addressOf |
| 2026-12-24 | door/rpc-attempt.ts | the chain of causes is one longer | 1 | T13/redaction: what caused an error |
| 2026-12-24 | door/rpc-attempt.ts | a stop before the call is not seen | 1 | the end of a request |
| 2026-12-24 | door/rpc-attempt.ts | a timer stays | 1 | the end of a request |
| 2026-12-24 | door/rpc-attempt.ts | a connection that broke counts as not sent | 2 | T4/http-429-before-send, T4/reset-on-send: whether the request may have left |
| 2026-12-24 | door/rpc-attempt.ts | the chain of causes has no end | 3 | T4/http-429-before-send, T4/reset-on-send: whether the request may have left, T13/redaction: what caused an error |
| 2026-12-24 | door/rpc-attempt.ts | no compressed answer is asked for | 6 | addressOf, T8/compressed-answers |
| 2026-12-24 | door/rpc-attempt.ts | the time limit is not named | 1 | the end of a request |
| 2026-12-24 | door/rpc-attempt.ts | a password without a user is left in the address | 1 | addressOf |
| 2026-12-24 | door/rpc-attempt.ts | a slow connection counts as sent | 1 | T4/http-429-before-send, T4/reset-on-send: whether the request may have left |
| 2026-12-24 | door/rpc-attempt.ts | a copy has a cause that is not there | 1 | T13/redaction: what caused an error |
| 2026-12-24 | door/rpc-attempt.ts | a batch is not named | 1 | the text of an error |
| 2026-12-24 | door/rpc-attempt.ts | a refusal counts as a stop by the caller | 1 | the end of a request |
| 2026-12-24 | door/rpc-attempt.ts | words that are no text are taken | 2 | the text of an error |
| 2026-12-24 | door/rpc-attempt.ts | an empty list of addresses counts as not sent | 1 | T4/http-429-before-send, T4/reset-on-send: whether the request may have left |
| 2026-12-24 | door/rpc-attempt.ts | the cause is not told | 1 | the text of an error |
| 2026-12-24 | door/rpc-attempt.ts | each slash is hidden | 3 | T13/redaction: cleaner |
| 2026-12-24 | tx/rpc-failure.ts | a stop by the caller is tried again | 1 | failures from the door |
| 2026-12-24 | tx/rpc-failure.ts | a blockhash is found in an error without a code | 1 | namesBlockhash |
| 2026-12-24 | tx/network.ts | a failed question about the network passes | 1 | checkNetwork |
| 2026-12-24 | tx/rpc-failure.ts | an error of Kit counts as a code of the server | 1 | failures from the door |
| 2026-12-24 | tx/rpc-failure.ts | an unreachable host is not known as never reached | 1 | failures from the door |
| 2026-12-24 | door/rpc-attempt.ts | the secrets of the caller are left out | 1 | T13/redaction: the chain server: it repeats the request |
| 2026-12-24 | paymaster/kora.ts | a key that no header can carry gets as far as fetch | 3 | T13/redaction: what the caller gives |
| 2026-12-24 | paymaster/client.ts | the key in a header is not hidden | 1 | T13/redaction: the chain server: it repeats the request |
| 2026-12-24 | paymaster/client.ts | the text of the server is shown as it is | 1 | T13/redaction: the chain server: it repeats the request |
| 2026-12-24 | paymaster/client.ts | the error of an unread answer shows a piece of it | 1 | T13/redaction: the chain server: it answers with a page and says that all is well |
| 2026-12-24 | door/rpc-error.ts | a refusal of the door has no name | 1 | the parts of an error |
| 2026-12-24 | door/rpc-error.ts | a lost answer has a cause that is not there | 1 | the parts of an error |
| 2026-12-24 | door/rpc-error.ts | a refusal has a cause that is not there | 1 | the parts of an error |
| 2026-12-24 | generated/daemon/daemon_pb.ts | a schema stands for another message | 1 | T3/daemon/messages |
| 2026-12-24 | generated/daemon/daemon_pb.ts | two fields of a message have one number | 2 | T3/daemon/messages |
| 2026-12-24 | door/rpc.ts | the names are not looked at by a new client | 1 | T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment |
| 2026-12-24 | door/rpc.ts | the options of a client for calls are not looked at | 1 | T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment |
| 2026-12-24 | door/rpc.ts | the names are not looked at in the check of the server | 1 | T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment |
| 2026-12-24 | nodeapi/nodeapi.ts | node metadata check without its name | 1 | T6/nodeapi/failing-step-named |
| 2026-12-24 | core/wrap-error.ts | step without its name | 1 | T6/nodeapi/failing-step-named |
| 2026-12-24 | api/event.ts | a line may be 1 byte longer | 1 | T9/fuzz-event-stream |
| 2026-12-24 | door/rpc-attempt.ts | a refusal is a plain error | 3 | T9/fuzz-rpc-answer |
| 2026-12-24 | api/repeated.ts | the space around a value stays | 1 | T9/fuzz-json |
| 2026-12-24 | api/error.ts | a body that is no JSON throws | 7 | T9/fuzz-json, T9/fuzz-api-error |
| 2026-12-24 | api/error.ts | control characters are taken | 1 | T9/fuzz-api-error |
| 2026-12-24 | api/event.ts | the end inside an event is not seen | 4 | T9/fuzz-event-stream |
| 2026-12-24 | door/door-limit.ts | the limit of a method is not kept | 1 | T9/fuzz-queue |
| 2026-12-24 | door/rpc-attempt.ts | a code that is no number counts as a refusal | 2 | T9/fuzz-rpc-answer |
| 2026-12-24 | api/event.ts | a line may be much longer | 2 | T9/fuzz-event-stream |
| 2026-12-24 | door/rpc-attempt.ts | a lost answer is a plain error | 5 | T9/fuzz-rpc-answer |
| 2026-12-24 | api/repeated.ts | an escaped name is another name | 2 | T9/fuzz-json |
| 2026-12-24 | api/error.ts | a body without an error throws | 3 | T9/fuzz-json, T9/fuzz-api-error |
| 2026-12-24 | api/repeated.ts | no name is repeated | 1 | T9/fuzz-json |
| 2026-12-24 | api/event.ts | the rest of a chunk is lost | 5 | T9/fuzz-event-stream |
| 2026-12-24 | api/validated-transport.ts | a redirect gives a plain error | 1 | T9/fuzz-api-error |
| 2026-12-24 | api/repeated.ts | each letter of a string looks at 200 KB again | 3 | T9/fuzz-json |
| 2026-12-24 | tx/rpc-failure.ts | a failed check of the server counts as not sent | 1 | T9/fuzz-rpc-answer |
| 2026-12-24 | api/schema.ts | the error of the parser comes out | 9 | T9/fuzz-json, T9/fuzz-api-error |
| 2026-12-24 | api/schema.ts | the text of an error has no limit | 1 | T9/fuzz-json |
| 2026-12-24 | door/door-limit.ts | the last period is not counted | 1 | T9/fuzz-queue |
| 2026-12-24 | door/rpc-attempt.ts | the key alone is shown | 1 | T9/fuzz-rpc-answer |
| 2026-12-24 | api/validated-transport.ts | any status is taken for a value | 2 | T9/fuzz-api-error |
| 2026-12-24 | api/validated-transport.ts | an error may be as large as an answer | 1 | T9/fuzz-api-error |
| 2026-12-24 | api/repeated.ts | each step looks at 20 KB again | 6 | T9/fuzz-json |
| 2026-12-24 | api/schema.ts | a wrong value gives a plain error | 3 | T9/fuzz-json, T9/fuzz-api-error |
| 2026-12-24 | door/rpc-attempt.ts | data that cannot be written again throws | 1 | T9/fuzz-rpc-answer |
| 2026-12-24 | api/event.ts | an event may be 1 byte longer | 1 | T9/fuzz-event-stream |
| 2026-12-24 | api/event.ts | a carriage return stays | 1 | T9/fuzz-event-stream |
| 2026-12-24 | door/rpc-attempt.ts | an answer that breaks the parser counts as not sent | 1 | T9/fuzz-rpc-answer |
| 2026-12-24 | api/validated-transport.ts | twice as much is read | 1 | T9/fuzz-api-error |
| 2026-12-24 | door/door-limit.ts | too many calls go out | 1 | T9/fuzz-queue |
| 2026-12-24 | door/rpc-attempt.ts | an answer that is no JSON-RPC counts as not sent | 2 | T9/fuzz-rpc-answer |
| 2026-12-24 | api/event.ts | a byte order mark is dropped | 2 | T9/fuzz-event-stream |
| 2026-12-24 | api/repeated.ts | a quote inside a string ends it | 4 | T9/fuzz-json |
| 2026-12-24 | tx/tx.ts | the text of a refusal means expired | 3 | a send that is refused |
| 2026-12-24 | tx/confirm.ts | the status is read every four seconds | 5 | after the send, expiry |
| 2026-12-24 | tx/rpc-failure.ts | a 429 to a send is followed | 1 | a send that is refused |
| 2026-12-24 | tx/confirm.ts | the status is read every half second | 1 | after the send |
| 2026-12-24 | tx/confirm.ts | the bytes go out once only | 1 | after the send |
| 2026-12-24 | tx/confirm.ts | a transaction that is not confirmed yet counts as unknown | 1 | expiry |
| 2026-12-24 | tx/tx.ts | a clear refusal is followed | 5 | a send that is refused |
| 2026-12-24 | tx/tx.ts | a clear refusal is tried again | 4 | a send that is refused |
| 2026-12-24 | tx/tx.ts | a lost answer counts as a refusal | 7 | after the send |
| 2026-12-24 | tx/confirm.ts | the slot of the status is not compared | 1 | expiry |
| 2026-12-24 | tx/rpc-failure.ts | a rate limit inside a 200 counts as a refusal | 1 | after the send |
| 2026-12-24 | tx/confirm.ts | a failure on the chain does not name its transaction | 2 | expiry, the error classes |
| 2026-12-24 | tx/prepare.ts | a failed read of the fees stops the payment | 2 | before the send |
| 2026-12-24 | tx/confirm.ts | a failed read of the status ends the wait | 11 | after the send, expiry |
| 2026-12-24 | tx/confirm.ts | only the read of the height finds the end | 24 | after the send, a send that is refused, before the send, expiry, the error classes |
| 2026-12-24 | tx/confirm.ts | nothing ever expires | 4 | expiry |
| 2026-12-24 | tx/confirm.ts | no status is called expired | 12 | after the send, expiry |
| 2026-12-24 | tx/confirm.ts | a failed read of the status counts as unknown | 4 | expiry |
| 2026-12-24 | paymaster/kora.ts | a mint that is not set up passes | 1 | Kora.feeTransfer |
| 2026-12-24 | paymaster/kora.ts | another payment address passes | 1 | Kora.feeTransfer |
| 2026-12-24 | paymaster/kora.ts | a paymaster without a limit is taken | 2 | new Kora |
| 2026-12-24 | paymaster/kora.ts | the limit of the fee is ignored | 1 | Kora.feeTransfer |
| 2026-12-24 | paymaster/kora.ts | wrong place of the amount | 2 | Kora.feeTransfer |
| 2026-12-24 | paymaster/kora.ts | the signer is never asked for again | 1 | Kora.address |
| 2026-12-24 | paymaster/kora.ts | the names of a paymaster are not looked at | 1 | new Kora |
| 2026-12-24 | paymaster/kora.ts | the hint for status 405 is missing | 4 | Kora.sign (T1/go/paymaster/kora/TestKora_Sign_ReportsDisabledMethod) |
| 2026-12-24 | key/key.ts | a failed sync of the folder is not told | 1 | T1/go/diskfile/diskfile/TestSyncDir |
| 2026-12-24 | key/key.ts | a key is written over the old one in place | 5 | T1/go/diskfile/diskfile/TestWritesNeverEmptyTheOldFile, T1/go/diskfile/diskfile/TestSyncDir |
| 2026-12-24 | key/key.ts | a file system without that sync is an error | 2 | T1/go/diskfile/diskfile/TestSyncDir |
| 2026-12-24 | key/key.ts | a new key stays when its folder fails | 1 | T1/go/diskfile/diskfile/TestSyncDir |
| 2026-12-24 | key/key.ts | the folder of a saved key is not synced | 2 | T1/go/diskfile/diskfile/TestSyncDir |
| 2026-12-24 | key/key.ts | the folder of a new key is not synced | 2 | T1/go/diskfile/diskfile/TestSyncDir |
| 2026-12-24 | key/key.ts | the file itself is not synced | 2 | T1/go/diskfile/diskfile/TestSyncDir |
| 2026-12-24 | package.json | an install script slips in | 1 | T13/no-install-scripts |
| 2026-12-24 | package.json | a file outside dist is shipped | 1 | T13/package-contents |
| 2026-12-24 | package.json | an entry point has no file | 1 | T13/package-contents |
| 2026-12-24 | session/session.ts | an unknown basis passes | 1 | T1/go/session/termsOf |
| 2026-12-24 | auth/ed25519.ts | a signer for whom everybody can sign is taken | 1 | points of small order, for which the equation of a signature holds |
| 2026-12-24 | auth/ed25519.ts | a signature with a point of small order is taken | 1 | points of small order, for which the equation of a signature holds |
| 2026-12-24 | generated/distributor/pdas/roots.ts | findRootsPda uses another seed | 28 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | generated/distributor/pdas/scheduleBuffer.ts | findScheduleBufferPda uses another seed | 4 | T3/distributor/schedule-buffer |
| 2026-12-24 | generated/distributor/pdas/vestingState.ts | findVestingStatePda uses another seed | 14 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer |
| 2026-12-24 | generated/distributor/pdas/vaultAuthority.ts | findVaultAuthorityPda uses another seed | 32 | T3/distributor/claim, T3/distributor/claim-that-is-wrong, T3/distributor/vesting, T3/distributor/schedule-buffer, T3/distributor/genesis, T3/distributor/only-the-authority, T3/distributor/last-step |
| 2026-12-24 | tx/prepare.ts | our own blockhash never expires | 1 | T4/wallet-changes-the-message |
| 2026-12-24 | tx/prepare.ts | a wallet's blockhash gets the height of ours | 4 | T4/wallet-changes-the-message |
| 2026-12-24 | tx/prepare.ts | equal payments of a wallet count twice | 1 | T4/wallet-gives-equal-payments |
| 2026-12-24 | generated/dvpn/logs.ts | the event of a close is not known | 1 | T2/dvpn/events |
| 2026-12-24 | program/batch.ts | the same subject twice is taken | 1 | T1/go/program/batch/TestSplitBatches |
| 2026-12-24 | api/validated-transport.ts | the query is signed with the path | 1 | ApiCaller |
| 2026-12-24 | api/validated-transport.ts | the query is not sent | 50 | T1/go/api/validated_transport/TestValidatedTransport_RoundTrip, T1/go/api/validated_transport/TestValidatedTransport_RoundTrip_BoundsErrorText, ApiCaller, the text of an error |
| 2026-12-24 | core/tx-error.ts | a custom code of any kind is taken | 1 | T9/property-errors |
| 2026-12-24 | generated/dvpn/filters/channel.ts | a filter looks one byte further | 1 | T9/property-codecs |
| 2026-12-24 | program/program.ts | an id may be longer | 1 | T9/property-texts |
| 2026-12-24 | core/fetch.ts | short accounts are read | 11 | T9/property-codecs |
| 2026-12-24 | program/batch.ts | a batch has no upper limit | 1 | T9/property-batches |
| 2026-12-24 | core/logs.ts | a cut-off event is an error | 3 | T9/property-events |
| 2026-12-24 | core/logs.ts | depth 0 is read | 2 | T9/property-events |
| 2026-12-24 | program/batch.ts | twice the same subject | 2 | T9/property-batches |
| 2026-12-24 | program/program.ts | the length of an address is not checked | 1 | T9/property-texts |
| 2026-12-24 | program/batch.ts | a batch misses its last | 1 | T9/property-batches |
| 2026-12-24 | voucher/voucher.ts | channel message signs another domain | 24 | T3/dvpn/voucher-channel-life-cycle, T3/dvpn/channel-errors, T1/go/voucher/voucher/TestMessage_Layout, T2/bytes-voucher |
| 2026-12-24 | core/watch.ts | a lost connection looks like a normal end | 3 | T1/go/core/logs/TestStreamEvents, T1/go/core/watch/TestWatch |
| 2026-12-24 | core/watch.ts | a break after the stop is an error | 1 | T1/go/core/watch/TestWatch |
| 2026-12-24 | core/logs.ts | any text is given to the parser | 1 | T1/go/core/logs/TestParseEvents |
| 2026-12-24 | core/logs.ts | events of any program are taken | 15 | T1/go/core/logs/TestParseEvents, T1/events-of-another-program, T1/generated-event-parser, T1/go/core/logs/TestStreamEvents |
| 2026-12-24 | core/logs.ts | only the end of a text has to be Base64 | 1 | T1/go/core/logs/TestParseEvents |
| 2026-12-24 | core/logs.ts | the end of a call is not seen | 2 | T1/events-of-another-program |
| 2026-12-24 | core/logs.ts | a failed call does not end | 1 | T1/events-of-another-program |
| 2026-12-24 | core/watch.ts | the error does not say what was watched | 1 | T1/go/core/watch/TestWatch |
| 2026-12-24 | core/logs.ts | a text after the depth is taken | 1 | T1/events-of-another-program |
| 2026-12-24 | core/logs.ts | an event that the parser cannot read stops the others | 1 | T1/go/core/logs/TestParseEvents |
| 2026-12-24 | core/logs.ts | a log text ends a call | 2 | T1/events-of-another-program |
| 2026-12-24 | core/logs.ts | a word that begins with success ends a call | 1 | T1/events-of-another-program |
| 2026-12-24 | core/watch.ts | an ended subscription has no name | 1 | T1/go/core/watch/TestWatch |
| 2026-12-24 | core/instruction.ts | the caller's instruction is changed | 1 | T1/go/core/instruction/TestWithProgramID |
| 2026-12-24 | core/logs.ts | a call whose end is missing still runs | 1 | T1/events-of-another-program |
| 2026-12-24 | core/watch.ts | an account that cannot be read is hidden | 1 | T1/go/core/watch/TestWatch |
| 2026-12-24 | core/logs.ts | only the start of a text has to be Base64 | 1 | T1/go/core/logs/TestParseEvents |
| 2026-12-24 | core/logs.ts | the depth of a call is one more | 1 | T1/events-of-another-program |
| 2026-12-24 | core/watch.ts | an ended subscription does not say so | 1 | T1/go/core/watch/TestWatch |
| 2026-12-24 | core/logs.ts | a call at depth 10 is not seen | 1 | T1/events-of-another-program |
| 2026-12-24 | nodeapi/api.ts | a node that does not tell what tickets used is refused | 2 | a node without the calls for tickets |
| 2026-12-24 | api/validated-transport.ts | a query without a value is sent | 1 | a node without the calls for tickets |
| 2026-12-24 | nodeapi/nodeapi.ts | a node may answer with 1 MiB | 1 | T1/go/nodeapi/nodeapi/TestNewPinnedClient_RejectsOversizedResponse |
| 2026-12-24 | nodeapi/api.ts | a use over 64 bits is taken | 1 | T1/go/nodeapi/fuzz/FuzzNodeAnswers |
| 2026-12-24 | nodeapi/api.ts | more tickets than can be asked for are taken | 1 | T1/go/nodeapi/fuzz/FuzzNodeAnswers |
| 2026-12-24 | nodeapi/api.ts | a ticket that is no hash is taken | 1 | T1/go/nodeapi/fuzz/FuzzNodeAnswers |
| 2026-12-24 | nodeapi/nodeapi.ts | node uri error without its name | 3 | T1/go/nodeapi/nodeapi/TestDiscover |
| 2026-12-24 | nodeapi/nodeapi.ts | a node may answer with less | 1 | T1/go/nodeapi/nodeapi/TestNewPinnedClient_RejectsOversizedResponse |
| 2026-12-24 | auth/request.ts | the length of the method is not signed | 20 | T1/go/auth/request/TestRequestMessage, T2/bytes-api-request |
| 2026-12-24 | tests/chain/grants.test.ts | an error is not in any test | 1 | T3/dvpn/grants |
| 2026-12-24 | generated/dvpn/filters/providerUnbonding.ts | providerUnbondingBondFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionPriceFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/nodeUnbonding.ts | nodeUnbondingOwnerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelNodeFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/nodeUnbonding.ts | nodeUnbondingNodeIdFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseNodeFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseNodeOpenedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configMintFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/providerUnbonding.ts | providerUnbondingBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configFeesAccruedFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseProviderFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionOpenedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configTotalClaimableFilter looks one byte further | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/nodeUnbonding.ts | nodeUnbondingReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/nodeUnbonding.ts | nodeUnbondingClosedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelRedeemedFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseOwnerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseStreamBaseFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configNodeListingTtlSecondsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionMaxConnectionsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeIdFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/claimBitmap.ts | claimBitmapShardIdFilter looks one byte further | 1 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerIdFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/providerUnbonding.ts | providerUnbondingProviderIdFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configLeaseCloseGraceSecondsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelOwnerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configTreasuryFilter looks one byte further (2) | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configChannelCloseGraceSecondsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/providerUnbonding.ts | providerUnbondingOwnerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeUriLenFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseStatusFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configMinProviderBondFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeCountryFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerUriFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerUriLenFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerBondFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseVoucherSignerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeRevenueFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelStatusFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseRatePerHourFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planMaxConnectionsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planStatusFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/vestingState.ts | vestingStateBeneficiaryFilter looks one byte further | 1 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantGranterFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseRedeemedFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configTreasuryFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerBalanceFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelNodeOpenedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/nodeUnbonding.ts | nodeUnbondingBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planPriceFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelEscrowFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configRootsCommitmentFilter looks one byte further | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/user.ts | userOpenChannelsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/nodeUnbonding.ts | nodeUnbondingRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | nodeapi/nodeapi.ts | the client of a node has no class | 1 | the parts of the SDK alone |
| 2026-12-24 | tx/errors.ts | the label of a send is lost | 1 | the errors that a caller tells apart |
| 2026-12-24 | sdk/sdk.ts | the admin gets the calls of a user | 1 | the parts of the SDK alone |
| 2026-12-24 | sdk/check.ts | the reason of a check is lost | 1 | the errors that a caller tells apart |
| 2026-12-24 | tx/errors.ts | an empty answer has another name | 1 | the errors that a caller tells apart |
| 2026-12-24 | paymaster/kora.ts | the transfer of a fee has less room | 1 | the numbers that others count on |
| 2026-12-24 | providerapi/providerapi.ts | the client of a provider has no class | 1 | the parts of the SDK alone |
| 2026-12-24 | auth/auth.ts | a time before 1970 is cut the wrong way | 1 | the numbers that others count on |
| 2026-12-24 | session/session.ts | an export that no test uses | 1 | T10/every-export-called |
| 2026-12-24 | voucher/voucher.ts | a voucher has another length | 1 | the numbers that others count on |
| 2026-12-24 | core/tx-error.ts | the success of another program ends a call | 1 | whom the logs blame |
| 2026-12-24 | core/tx-error.ts | caught failure counts | 1 | decodeTxError |
| 2026-12-24 | core/tx-error.ts | a program that did not run is blamed | 1 | whom the logs blame |
| 2026-12-24 | core/tx-error.ts | token table shifted | 10 | decodeTxError, the names of known errors, whom the logs blame |
| 2026-12-24 | core/tx-error.ts | bigint refused | 1 | decodeTxError |
| 2026-12-24 | core/tx-error.ts | a caught failure is blamed after the next call | 1 | whom the logs blame |
| 2026-12-24 | core/tx-error.ts | passed-on code ignored | 3 | decodeTxError, whom the logs blame |
| 2026-12-24 | core/tx-error.ts | fraction accepted | 1 | decodeTxError |
| 2026-12-24 | core/tx-error.ts | another code of the instruction is overlooked | 1 | whom the logs blame |
| 2026-12-24 | core/tx-error.ts | any line about a program is a failure | 1 | whom the logs blame |
| 2026-12-24 | key/key.ts | a file with too many numbers is a key | 4 | T1/key-file-never-shown |
| 2026-12-24 | auth/ticket.ts | the version of a ticket is not checked | 1 | T1/go/auth/ticket/TestDecodeTicket_RejectsTrailingBytes |
| 2026-12-24 | nodeapi/api.ts | NodeApi.releaseTickets asks at another path | 1 | T6/nodeapi/releaseTickets |
| 2026-12-24 | nodeapi/api.ts | what the tickets used is not read | 1 | T6/nodeapi/getLease |
| 2026-12-24 | nodeapi/api.ts | the tickets are left out of the call | 1 | T6/nodeapi/getLease |
| 2026-12-24 | tsconfig.json | the lists of names differ | 1 | T10/entry-points |
| 2026-12-24 | generated/dvpn/filters/providerUnbonding.ts | providerUnbondingRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/user.ts | userOwnerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionPlanFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configTokenProgramFilter looks one byte further | 1 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerStatusFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseEscrowFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseModeFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/user.ts | userReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/user.ts | userBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionOwnerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeFeesAccruedFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantAllowanceFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configDecimalsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/providerUnbonding.ts | providerUnbondingClosedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeChannelPricePerHourFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/providerUnbonding.ts | providerUnbondingReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerRevenueFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configPausedMaskFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configBumpFilter looks one byte further (2) | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantTargetFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeLeasePricePerHourFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/user.ts | userRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configUnbondingSecondsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantGranteeFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelOpenerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantRentRecipientFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseCloseStartedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planIdFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseOpenedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionDataCapGbFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeBondFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelRatePerHourFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configFinalizedFilter looks one byte further | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerOpenPlansFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeListedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | api/node-transport.ts | the port is lost | 6 | T1/go/api/transport/TestNewPinnedHTTPClient, T1/go/api/transport/TestNewPinnedHTTPClient_RefusesRedirect, T6/node-transport |
| 2026-12-24 | api/peer-dialer.ts | an error that nobody made is in the list | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | private addresses pass | 6 | T6/node-transport, T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | the order of IPv4 and IPv6 is the one of the resolver | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | a zone leaves something behind | 2 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | what is no address is not named | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | a port where nobody listens is no error | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | no addresses has no name of its own | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | an address is looked up | 2 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | the error of the resolver is lost | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | only the first address is tried | 3 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | only a zone of one letter is cut off | 2 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/node-transport.ts | the body is lost | 1 | T6/node-transport |
| 2026-12-24 | api/peer-dialer.ts | a caller who stopped still gets the next address | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | the system gives no address | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | no address is no error | 2 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | a name without addresses is not named | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/node-transport.ts | plain http is spoken | 1 | T6/node-transport |
| 2026-12-24 | api/peer-dialer.ts | the order of the resolver is kept | 4 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | a mapped address stays mapped | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | an IPv6 address may go first | 2 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/node-transport.ts | the headers are lost | 1 | T6/node-transport |
| 2026-12-24 | api/node-transport.ts | the certificate is not compared | 1 | T1/go/api/transport/TestNewPinnedHTTPClient |
| 2026-12-24 | api/peer-dialer.ts | the errors of the addresses stand on one line | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | one address is tried twice | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | api/peer-dialer.ts | the system gives one address only | 1 | T1/go/api/peer_dialer/TestNewPeerDialer |
| 2026-12-24 | daemon/daemon.ts | a closed client keeps its calls | 1 | T7/watch |
| 2026-12-24 | daemon/daemon.ts | a missing daemon is an internal error | 1 | T7/errors |
| 2026-12-24 | daemon/instance.ts | an empty variable is used | 1 | T1/go/daemon/instance/instance/TestStateRoot |
| 2026-12-24 | daemon/instance.ts | a file counts as a daemon | 1 | T1/go/daemon/instance/instance/TestList |
| 2026-12-24 | daemon/instance.ts | a missing folder is an error | 1 | T1/go/daemon/instance/instance/TestList |
| 2026-12-24 | daemon/instance.ts | a bad name is taken for a daemon | 8 | T1/go/daemon/instance/instance/TestParse |
| 2026-12-24 | core/fetch.ts | a batch asks once for each 50 addresses | 3 | T1/batch-101-addresses, T4/call-budget |
| 2026-12-24 | core/fetch.ts | a search asks for another encoding | 1 | T4/reads-ask-base64 |
| 2026-12-24 | core/fetch.ts | many accounts are asked for in another encoding | 1 | T4/reads-ask-base64 |
| 2026-12-24 | core/fetch.ts | one account is asked for in another encoding | 1 | T4/reads-ask-base64 |
| 2026-12-24 | tx/tx.ts | a payment does not use the money lane | 1 | every call of a payment uses the money lane |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseOpenerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/user.ts | userBalanceFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseStreamStartedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configBitmapCountFilter looks one byte further | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planDurationSecondsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configMinNodeBondFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantPermissionsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelVoucherSignerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelStreamStartedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configAuthorityFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerOpenLeasesFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/nodeUnbonding.ts | nodeUnbondingBondFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configMintFilter looks one byte further (2) | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/plan.ts | planDataCapGbFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/subscription.ts | subscriptionExpiresAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantExpiresAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelModeFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseBumpFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeOpenedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerOpenedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configVaultFilter looks one byte further (2) | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerFeesAccruedFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeStatusFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configVaultFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configVaultAuthorityBumpFilter looks one byte further | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelIdFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeOwnerFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelCloseStartedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/config.ts | configUpgradeAuthorityFilter looks one byte further | 2 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeChannelPricePerGbFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/grant.ts | grantCreatedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelStreamBaseFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/channel.ts | channelOpenedAtFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/lease.ts | leaseIdFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configPendingAuthorityFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/distributor/filters/scheduleBuffer.ts | scheduleBufferRentPayerFilter looks one byte further | 1 | T2/distributor/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeUriFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/config.ts | configFeeBpsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/provider.ts | providerReservedFilter looks one byte further | 1 | T2/dvpn/filters |
| 2026-12-24 | generated/dvpn/filters/node.ts | nodeProtocolsFilter looks one byte further | 2 | T2/dvpn/filters |
| 2026-12-24 | api/schema.ts | a missing name is taken | 61 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | a text one letter too long is taken | 25 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | the pattern of a text is not looked at | 39 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | a number one over its largest is taken | 39 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | names are written as TypeScript has them | 41 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | bytes are written as they are | 10 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | the payload of a signed message is read, not kept | 2 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | the list of allowed words is not looked at | 23 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | a list one too long is taken | 14 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | a number under its smallest is taken | 39 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | an empty list is taken where one item is needed | 11 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | a text one letter too short is taken | 13 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | an object with too many names is taken | 8 | T1/schemas/payloads |
| 2026-12-24 | api/schema.ts | a number that is no integer has no limits | 2 | T1/schemas/payloads |
| 2026-12-24 | tx/tx.ts | nothing is recorded | 21 | beforeSend, Sender.settle (T1/go/tx/inflight/TestSender_Settle, T4/crash-after-send) |
| 2026-12-24 | tx/tx.ts | a failed record is passed over | 1 | beforeSend |
| 2026-12-24 | paymaster/client.ts | the signal of the caller is ignored | 1 | Client.payerSigner |
| 2026-12-24 | paymaster/client.ts | the API key is not sent | 1 | Client.payerSigner |
| 2026-12-24 | paymaster/client.ts | an amount above u64 passes | 1 | Client.estimateTransactionFee (T1/go/paymaster/client/TestClient_EstimateTransactionFee) |
| 2026-12-24 | paymaster/client.ts | a changed transaction passes (lighthouse) | 1 | Client.signTransaction (T1/go/paymaster/client/TestClient_SignTransaction) |
| 2026-12-24 | sdk/build.ts | the rent goes to the signer | 1 | T1/sdk-fills-in |
| 2026-12-24 | sdk/user.ts | a free plan names a token account | 1 | T4/check-before-subscription |
| 2026-12-24 | sdk/check.ts | the wallet is not looked at | 4 | T4/check-before-channel, T4/check-before-subscription |
| 2026-12-24 | sdk/check.ts | the open channel is not reported | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/build.ts | the vault is missing | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | the clock is not compared | 3 | T4/check-before-channel, T4/check-before-subscription |
| 2026-12-24 | sdk/check.ts | another token passes | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | the credit is not counted | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | another token account counts | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | the plan may be delisted | 1 | T4/check-before-subscription |
| 2026-12-24 | sdk/build.ts | the batch accounts are missing | 1 | T1/sdk-fills-in |
| 2026-12-24 | sdk/check.ts | the owner may take a free plan | 2 | T4/check-before-subscription |
| 2026-12-24 | sdk/check.ts | an account of another program counts as tokens | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | a delegation to somebody else counts | 1 | T4/check-grant |
| 2026-12-24 | sdk/build.ts | a batch is not checked | 1 | T1/sdk-fills-in |
| 2026-12-24 | sdk/check.ts | a free plan asks for the wrong right | 1 | T4/check-before-subscription |
| 2026-12-24 | sdk/build.ts | the rent recipient is missing | 5 | T4/check-before-channel, T4/check-grant, T1/sdk-fills-in |
| 2026-12-24 | sdk/check.ts | the delegation is not looked at | 1 | T4/check-grant |
| 2026-12-24 | sdk/check.ts | the allowance is not looked at | 1 | T4/check-grant |
| 2026-12-24 | sdk/check.ts | a weak voucher key passes | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | the rate is not compared | 1 | T4/check-before-channel |
| 2026-12-24 | auth/ed25519.ts | the sign bit hides a weak key | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | the plan price is not compared | 1 | T4/check-before-subscription |
| 2026-12-24 | sdk/build.ts | the program of another network is named | 2 | T4/check-before-channel, T1/sdk-fills-in |
| 2026-12-24 | sdk/check.ts | a pause is not seen | 2 | T4/check-before-channel, T4/check-before-subscription |
| 2026-12-24 | sdk/check.ts | the channel id is always the same | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | a missing token account passes with credit | 4 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | a missing grant passes | 2 | T4/check-grant, T4/check-before-subscription |
| 2026-12-24 | sdk/check.ts | a clock that is off passes | 3 | T4/check-before-channel, T4/check-before-subscription |
| 2026-12-24 | sdk/check.ts | an escrow of zero passes | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | an address without a key passes | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | an old listing passes | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | the node may be delisted | 1 | T4/check-before-channel |
| 2026-12-24 | sdk/check.ts | a frozen token account counts | 1 | T4/check-before-channel |
| 2026-12-24 | tx/tx.ts | every send asks for the network | 1 | the network check |
| 2026-12-24 | tx/tx.ts | the wait for the outcome is shorter | 1 | DEFAULT_TX_CONFIG |
| 2026-12-24 | tx/confirm.ts | giving up after the send is called expired | 3 | a failure that may still be dropped (T1/go/tx/tx/TestSend_ProcessedFailureWaitsForConfirmed), giving up |
| 2026-12-24 | tx/tx.ts | the options of a send are not looked at | 1 | validateTxConfig (T1/go/tx/tx/TestConfig_Validate) |
| 2026-12-24 | tx/tx.ts | a send does not ask for the network | 2 | the network check |
| 2026-12-24 | tx/tx.ts | the fees are read each time | 1 | the priority fee |
| 2026-12-24 | tx/tx.ts | the server makes its own check too | 1 | the first send |
| 2026-12-24 | tx/tx.ts | the options of a preview are not looked at | 1 | validateTxConfig (T1/go/tx/tx/TestConfig_Validate) |
| 2026-12-24 | tx/tx.ts | a refused network is not asked again | 1 | the network check |
| 2026-12-24 | tx/prepare.ts | only the configured size counts | 1 | Sender.send |
| 2026-12-24 | tx/tx.ts | two payments share one signature | 1 | two equal payments |
| 2026-12-24 | tx/confirm.ts | a sender with subscriptions does not ask | 6 | subscriptions |
| 2026-12-24 | tx/tx.ts | an end before the send is not called unsent | 4 | Sender.send, program errors, giving up |
| 2026-12-24 | tx/network.ts | another network passes the check of a send | 1 | the network check |
| 2026-12-24 | tx/prepare.ts | the number of accounts is not looked at | 1 | Sender.send |
| 2026-12-24 | validate/validate.ts | a name of every object passes | 1 | validateTxConfig (T1/go/tx/tx/TestConfig_Validate) |
| 2026-12-24 | tx/prepare.ts | the size is not looked at | 2 | Sender.send |
| 2026-12-24 | tx/prepare.ts | version 1 has no limits | 1 | Sender.send |
| 2026-12-24 | tx/confirm.ts | processed is enough | 1 | a failure that may still be dropped (T1/go/tx/tx/TestSend_ProcessedFailureWaitsForConfirmed) |
| 2026-12-24 | tx/prepare.ts | the compute limit has no margin | 1 | Sender.send |
| 2026-12-24 | tx/prepare.ts | version 0 has no limits | 1 | Sender.send |
| 2026-12-24 | tx/tx.ts | the options of a sender are not looked at | 1 | validateTxConfig (T1/go/tx/tx/TestConfig_Validate) |
| 2026-12-24 | tx/prepare.ts | a refusal of the simulation is not looked at | 2 | program errors |
| 2026-12-24 | tx/tx.ts | a send takes version 0 | 12 | Sender.send, program errors |
| 2026-12-24 | tx/tx.ts | the names of a sender are not looked at | 3 | validateTxConfig (T1/go/tx/tx/TestConfig_Validate) |
| 2026-12-24 | tx/confirm.ts | only version 0 is read | 2 | Sender.send, program errors |
| 2026-12-24 | door/rpc-attempt.ts | every call to the chain has a new connection | 1 | T8/node-closed-pool |
| 2026-12-24 | api/node-transport.ts | a node gets the connection of the call before | 2 | T8/node-several-addresses, T8/node-closed-pool |
| 2026-12-24 | api/peer-dialer.ts | a far address is given up after 250 ms | 1 | T8/node-several-addresses |
| 2026-12-24 | api/peer-dialer.ts | the second address of a node is not tried | 1 | T8/node-several-addresses |
| 2026-12-24 | validate/validate.ts | an unknown name passes | 8 | T1/go/cli/commitment/TestValidate_RefusesTheProcessedCommitment, new Kora, validateTxConfig (T1/go/tx/tx/TestConfig_Validate) |
| 2026-12-24 | api/validated-transport.ts | the waits of a node call have no limit together | 1 | the waits between the attempts |
| 2026-12-24 | api/validated-transport.ts | a space after the content type is a fault | 1 | the form of a refusal |
| 2026-12-24 | api/validated-transport.ts | the wanted forms are not named | 2 | what is sent |
| 2026-12-24 | api/validated-transport.ts | a refusal in any content type is taken | 1 | the form of a refusal |
| 2026-12-24 | api/validated-transport.ts | any code is taken | 1 | the form of a refusal |
| 2026-12-24 | api/validated-transport.ts | a wait leaves its timer when the caller stops | 1 | the waits between the attempts |
| 2026-12-24 | api/validated-transport.ts | status 400 is a redirect | 1 | the form of a refusal |
| 2026-12-24 | api/validated-transport.ts | a call without a body names the form of one | 2 | what is sent |
| 2026-12-24 | api/validated-transport.ts | a path below the base is lost | 1 | what is sent |
| 2026-12-24 | api/validated-transport.ts | status 300 is no redirect | 1 | the form of a refusal |
| 2026-12-24 | api/validated-transport.ts | a redirect leaves its connection open | 1 | the form of a refusal |
| 2026-12-24 | api/validated-transport.ts | a refusal with a name in other letters is taken | 2 | the form of a refusal |
| 2026-12-24 | tx/tx.ts | a sender does not look at its network | 5 | validateNetwork (T1/go/version/version/TestParseProgramID) |
| 2026-12-24 | version/version.ts | the network name is not checked | 1 | validateNetwork (T1/go/version/version/TestParseProgramID) |
| 2026-12-24 | program/client.ts | a client looks only at the name | 4 | validateNetwork (T1/go/version/version/TestParseProgramID) |
| 2026-12-24 | tx/tx.ts | the distributor of a sender is not looked at | 1 | validateNetwork (T1/go/version/version/TestParseProgramID) |
| 2026-12-24 | version/version.ts | a network without a token passes | 1 | validateNetwork (T1/go/version/version/TestParseProgramID) |
| 2026-12-24 | version/version.ts | a network without a program passes | 3 | validateNetwork (T1/go/version/version/TestParseProgramID) |
| 2026-12-24 | daemon/daemon.ts | the options of a daemon are not looked at | 1 | the options of connectDaemon |
| 2026-12-24 | api/node-transport.ts | no port means port 0 | 2 | T6/node-transport: the way to the server |
| 2026-12-24 | api/node-transport.ts | an address keeps its brackets | 1 | T6/node-transport: the way to the server |
| 2026-12-24 | api/peer-dialer.ts | the options of a node transport are not looked at | 2 | T6/node-transport: the way to the server |
| 2026-12-24 | api/node-transport.ts | a stop while the connection is made secret does nothing | 1 | T6/node-transport: the way to the server |
| 2026-12-24 | api/node-transport.ts | the name of the server is not sent | 1 | T6/node-transport: the way to the server |
| 2026-12-24 | api/node-transport.ts | a stop leaves the connection open | 1 | T6/node-transport: the way to the server |
| 2026-12-24 | tx/errors.ts | a failed payment does not say that its fee was paid | 1 | the error classes |
| 2026-12-24 | tx/rpc-failure.ts | no connection does not count as unsent | 1 | a send that is refused |
| 2026-12-24 | tx/errors.ts | a failed payment does not name the earlier try | 1 | expiry |
| 2026-12-24 | core/fetch.ts | the options of find are not looked at | 1 | the options of a read |
| 2026-12-24 | core/fetch.ts | the options of fetch are not looked at | 1 | the options of a read |
| 2026-12-24 | core/fetch.ts | the options of fetchMaybeBatch are not looked at | 1 | the options of a read |
| 2026-12-24 | core/fetch.ts | the options of fetchBatch are not looked at | 1 | the options of a read |
| 2026-12-24 | key/key.ts | a part of a new key stays when the disk is full | 2 | a disk that is full |
| 2026-12-24 | key/key.ts | the byte 255 is refused in a key | 4 | T1/go/key/key/TestCreate_RefusesExisting, T1/go/key/key/TestSave, T1/key-file-keygen-form |
| 2026-12-24 | key/key.ts | something after the list of a key is not seen | 1 | T1/key-file-never-shown |
| 2026-12-24 | key/key.ts | two numbers in one value of a key are taken for 0 (the end) | 1 | T1/key-file-never-shown |
| 2026-12-24 | key/key.ts | something before the list of a key is not seen | 1 | T1/key-file-never-shown |
| 2026-12-24 | key/key.ts | two numbers in one value of a key are taken for 0 (the start) | 1 | T1/key-file-never-shown |
| 2026-12-24 | providerapi/providerapi.ts | a client without a pin is made for a provider | 5 | newPinnedClient |
| 2026-12-24 | tx/tx.ts | the store of the second sender is not asked | 3 | beforeSend, T4/two-senders-one-journal, Sender.settle (T1/go/tx/inflight/TestSender_Settle, T4/crash-after-send) |
| 2026-12-24 | door/rpc-error.ts | a refusal of the door does not look unsent | 4 | the parts of an error |
| 2026-12-24 | core/wrap-error.ts | the errors of a list are not looked at | 1 | T1/error-causes: causesOf |
| 2026-12-24 | core/wrap-error.ts | a circle of causes is followed without end | 1 | T1/error-causes: causesOf |
| 2026-12-24 | core/wrap-error.ts | the cause of what is no error is looked at | 1 | T1/error-causes: causesOf |
| 2026-12-24 | tx/rpc-failure.ts | a send that timed out counts as refused | 2 | a payment through the door |
| 2026-12-24 | core/watch.ts | the options of watch are not looked at | 1 | the options of watch and streamEvents |
| 2026-12-24 | core/logs.ts | the options of streamEvents are not looked at | 1 | the options of watch and streamEvents |
| 2026-12-24 | validate/validate.ts | a pin in capital letters is taken | 1 | newPinnedClient |
| 2026-12-24 | validate/validate.ts | a pin that is too long is taken | 1 | newPinnedClient |
| 2026-12-24 | nodeapi/nodeapi.ts | a client without a pin is made for a node | 5 | newPinnedClient |
| 2026-12-24 | door/door.ts | a deadline is counted as a stop of the caller | 1 | T4/door-counts-equal-wire: how a call that the caller ended is counted |
| 2026-12-24 | door/door.ts | a call outside the door does not know its deadline | 1 | every call on its own, without the shared door |
| 2026-12-24 | door/door.ts | a stop during a wait outside the door hides the refusal | 1 | every call on its own, without the shared door |
| 2026-12-24 | door/door.ts | a stop of the caller is counted as lost | 1 | T4/door-counts-equal-wire: how a call that the caller ended is counted |
| 2026-12-24 | door/door.ts | a failure without an error is taken for an answer | 1 | answers and calls in an odd form |
| 2026-12-24 | door/door.ts | the waits of a call outside the door have no limit together | 1 | every call on its own, without the shared door |
| 2026-12-24 | door/door.ts | the code 429 is a clear no | 1 | answers and calls in an odd form |
| 2026-12-24 | program/client.ts | the options of accountInfos are not looked at | 1 | the options of a read |
| 2026-12-24 | api/transport.ts | something before a date is not seen | 1 | the date of a Retry-After |
| 2026-12-24 | api/transport.ts | something after a date is not seen | 1 | the date of a Retry-After |
| 2026-12-24 | api/transport.ts | the year 69 is 2069 | 1 | the date of a Retry-After |
| 2026-12-24 | api/transport.ts | June has another name | 1 | the date of a Retry-After |
| 2026-12-25 | tools/plan-names.mjs | no case is ever unnamed | 4 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | the beginning of a name is enough | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | only the first id of a title counts | 2 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | a pattern goes over a slash | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | a reason does not allow | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | a needless entry is not told | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | one proof of several is enough | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | what a file loads is not followed | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | a comment starts a file | 2 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | a comment over lines counts | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | a longer file name counts | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | a tool is not asked whether it runs | 1 | T10/self-tests |
| 2026-12-25 | tools/plan-names.mjs | idle files are not told | 1 | T10/self-tests |
| 2026-12-25 | tools/status.mjs | the finds of the plan are left out of --check | 1 | T10/self-tests |
