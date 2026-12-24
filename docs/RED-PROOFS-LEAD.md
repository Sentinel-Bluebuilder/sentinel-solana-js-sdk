# Red proofs: lead

Each change was made to a copy with `tools/red-proof.sh`; the tests failed, and passed again after it was undone.

| Date | File | Change | Tests that failed |
|---|---|---|---|
| 2026-12-24 | generated/dvpn/instructions/openChannel.ts | one discriminator byte | 1 |
| 2026-12-24 | core/tx-error.ts | a caught failure still counts | 1 (not covered by the Go tests) |
| 2026-12-24 | core/tx-error.ts | code passed on by the caller is ignored | 2 |
| 2026-12-24 | core/tx-error.ts | bigint codes refused | 1 |
| 2026-12-24 | core/tx-error.ts | fractions accepted as codes | 1 (not covered by the Go tests) |
| 2026-12-24 | core/tx-error.ts | token error table shifted by one | 8 |
| 2026-12-24 | version/version.ts | any network name accepted | 6 |
| 2026-12-24 | tx/rpc-failure.ts | HTTP status decides before the JSON-RPC code | 6 |
| 2026-12-24 | tx/rpc-failure.ts | -32429 counts as refused | 1 |
| 2026-12-24 | tx/rpc-failure.ts | a closed port is not recognised | 1 |
| 2026-12-24 | tx/rpc-failure.ts | -32005 is not transient | 1 |
| 2026-12-24 | tx/network.ts | the wrong network passes | 1 |
| 2026-12-24 | tx/network.ts | a missing method is an error | 1 |
| 2026-12-24 | tx/network.ts | a failed read passes | 1 |
| 2026-12-24 | tx/priority-fee.ts | the oldest slots are used | 2 |
| 2026-12-24 | tx/priority-fee.ts | rounds down | 1 |
| 2026-12-24 | tx/priority-fee.ts | no cap | 2 |
| 2026-12-24 | tx | expired without knowing the slot of the server | 1 |
| 2026-12-24 | tx | expired at the last valid height | 1 |
| 2026-12-24 | tx | expired although the signature was seen | 1 |
| 2026-12-24 | tx | a failed status read ends the wait | 1 |
| 2026-12-24 | tx | a lost answer is taken for unsent | 1 |
| 2026-12-24 | tx | no rebroadcast | 1 |
| 2026-12-24 | tx | an unclear outcome is tried again | 1 |
| 2026-12-24 | tx | a retry after an expired try counts as unsent | 1 |
| 2026-12-24 | tx | an earlier expired try is not told | 1 |
| 2026-12-24 | tx | a failure counts before it is confirmed | 2 |
| 2026-12-24 | tx | finalized is not waited for | 1 |
| 2026-12-24 | tx | equal payments share a signature | 1 |
| 2026-12-24 | tx | an abort after the send is ignored | 1 |
| 2026-12-24 | tx | an abort in the wallet is ignored | 1 (new test; not caught at first) |
| 2026-12-24 | tx | an abort in the record is ignored | 1 (new test) |
| 2026-12-24 | tx | 65 accounts pass | 1 |
| 2026-12-24 | tx | one byte too many passes | 1 |
| 2026-12-24 | tx | the network is not checked | 1 |
| 2026-12-24 | tx | the error of another program is ours | 1 |
| 2026-12-24 | tx | a failed record is ignored | 1 |
| 2026-12-24 | tx | a changed paymaster message passes | 1 |
| 2026-12-24 | tx | a missing signature passes | 1 |
| 2026-12-24 | tx | fallback after a send | 1 |
| 2026-12-24 | tx | fallback after giving up | 1 (test made stricter; not caught at first) |
| 2026-12-24 | tx | no limit of loaded data | 1 |
| 2026-12-24 | paymaster | a redirect is followed | 1 |
| 2026-12-24 | paymaster | the API key is not sent | 1 |
| 2026-12-24 | paymaster | no limit of bytes | 1 |
| 2026-12-24 | paymaster | an amount above u64 passes | 1 |
| 2026-12-24 | paymaster | a missing price is free | 1 |
| 2026-12-24 | paymaster | a lighthouse assertion passes | 1 |
| 2026-12-24 | paymaster | no time limit | 1 |
| 2026-12-24 | paymaster | the signal of the caller is ignored | 1 |
| 2026-12-24 | paymaster | an HTTP status hides the words of the server | 1 |
| 2026-12-24 | paymaster | another payment address passes | 1 |
| 2026-12-24 | paymaster | another signer passes | 1 |
| 2026-12-24 | paymaster | the limit of the fee is ignored | 1 |
| 2026-12-24 | paymaster | a fee at the limit is refused | 1 |
| 2026-12-24 | paymaster | the signer is never asked for again | 1 |
| 2026-12-24 | paymaster | a token account is taken for a mint | 1 |
| 2026-12-24 | paymaster | a mint that is not set up passes | 1 |
| 2026-12-24 | paymaster | the owner of the mint is not checked | 1 |
| 2026-12-24 | paymaster | wrong place of the amount | 1 |
| 2026-12-24 | paymaster | the hint for status 405 is missing | 1 |
| 2026-12-24 | tx | a payment does not use the money lane | 1 |
| 2026-12-24 | core | events of another program are taken | 1 |
| 2026-12-24 | core | the end of a call is not seen | 1 |
| 2026-12-24 | core | a failed call does not end | 1 |
| 2026-12-24 | core | events of failed transactions are given | 1 |
| 2026-12-24 | core | a silent end looks like a normal one | 1 |
| 2026-12-24 | core | a lost connection looks like a normal end | 1 |
| 2026-12-24 | core | the subscription stays open | 1 |
| 2026-12-24 | core | the account of another program is given | 1 |
| 2026-12-24 | core | a fired signal still connects | 1 |
| 2026-12-24 | core | the instruction of the caller is changed | 1 |
| 2026-12-24 | sdk | an escrow of zero passes | 1 |
| 2026-12-24 | sdk | another token passes | 1 |
| 2026-12-24 | sdk | the node may be delisted | 1 |
| 2026-12-24 | sdk | the wallet is not looked at | 1 |
| 2026-12-24 | sdk | the allowance is not looked at | 1 |
| 2026-12-24 | sdk | a delegation to somebody else counts | 1 |
| 2026-12-24 | sdk | the rate is not compared | 1 |
| 2026-12-24 | sdk | another token account counts | 1 |
| 2026-12-24 | sdk | an account of another program counts as tokens | 1 |
| 2026-12-24 | sdk | the plan price is not compared | 1 |
| 2026-12-24 | sdk | an existing subscription passes | 1 |
| 2026-12-24 | sdk | a free plan names a token account | 1 |
| 2026-12-24 | sdk | a batch is not checked | 1 |
| 2026-12-24 | sdk | the rent recipient is missing | 1 |
| 2026-12-24 | sdk | the program of another network is named | 1 |
| 2026-12-24 | sdk | the clock is not compared | 1 |
| 2026-12-24 | sdk | a pause is not seen | 1 |
| 2026-12-24 | sdk | an old listing passes | 1 |
| 2026-12-24 | sdk | the credit is not counted | 1 |
| 2026-12-24 | sdk | the delegation is not looked at | 1 |
| 2026-12-24 | sdk | a missing grant passes | 1 |
| 2026-12-24 | sdk | the open channel is not reported | 1 |
| 2026-12-24 | sdk | a frozen token account counts | 1 |
| 2026-12-24 | sdk | the plan may be delisted | 1 |
| 2026-12-24 | sdk | the provider may be delisted | 1 |
| 2026-12-24 | sdk | a free plan needs tokens | 1 |
| 2026-12-24 | sdk | the channel id is always the same | 1 |
| 2026-12-24 | sdk | the batch accounts are missing | 1 |
| 2026-12-24 | sdk | the rent goes to the signer | 1 |
| 2026-12-24 | sdk | the vault is missing | 1 |
| 2026-12-24 | sdk | a missing token account passes with credit | 1 |
| 2026-12-24 | sdk | a weak voucher key passes | 1 |
| 2026-12-24 | sdk | the sign bit hides a weak key | 1 |
| 2026-12-24 | sdk | an address without a key passes | 1 |
| 2026-12-24 | sdk | the owner may take a free plan | 1 |
| 2026-12-24 | sdk | a free plan asks for the wrong right | 1 |
| 2026-12-24 | daemon | a missing daemon is an internal error | 1 |
| 2026-12-24 | daemon | a closed client keeps its calls | 1 |
| 2026-12-24 | daemon | a bad name is taken for a daemon | 1 |
| 2026-12-24 | daemon | a file counts as a daemon | 1 |
| 2026-12-24 | daemon | a missing folder is an error | 1 |
| 2026-12-24 | daemon | an empty variable is used | 1 |
| 2026-12-24 | node-transport | the certificate is not compared | 1 |
| 2026-12-24 | node-transport | the port is lost | 1 |
| 2026-12-24 | node-transport | the headers are lost | 1 |
| 2026-12-24 | node-transport | a mapped address stays mapped | 1 |
| 2026-12-24 | node-transport | one address is tried twice | 1 |
| 2026-12-24 | node-transport | an address is looked up | 1 |
| 2026-12-24 | node-transport | plain http is spoken | 1 |
| 2026-12-24 | node-transport | the body is lost | 1 |
| 2026-12-24 | node-transport | private addresses pass | 1 |
| 2026-12-24 | node-transport | the order of the resolver is kept | 1 |
| 2026-12-24 | node-transport | only the first address is tried | 1 |
| 2026-12-24 | node-transport | no address is no error | 1 |
| 2026-12-24 | package | a file outside dist is shipped | 1 |
| 2026-12-24 | package | an install script slips in | 1 |
| 2026-12-24 | package | an entry point has no file | 1 |
| 2026-12-24 | package | the README names what is not there | 1 |
| 2026-12-24 | package | the example reaches into the sources | 1 |
| 2026-12-24 | session | the prices are swapped | 1 |
| 2026-12-24 | session | an unknown basis passes | 1 |
| 2026-12-24 | package | the lists of names differ | 1 |
| 2026-12-24 | package | an export changes its type | 1 |
| 2026-12-24 | package | an export loses its comment | 1 |
| 2026-12-24 | nodeapi | a step of discover does not name itself | 1 |
| 2026-12-24 | nodeapi | the check of the metadata does not name itself | 1 |
| 2026-12-24 | nodeapi | the parsing of the uri does not name itself | 1 |
| 2026-12-24 | providerapi | the parsing of the uri does not name itself | 1 |
