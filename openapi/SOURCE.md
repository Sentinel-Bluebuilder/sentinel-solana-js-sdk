# Source

Both files are from the published Go code of the Sentinel daemon and its SDK, folder `sentinel-go-sdk`, commit
`044ee2c8dbbd9a57018d4e76070f5cef2ffd8d23`. It adds to `sentinel-official/sentinel-solana`, commit
`26de52407c5b722cfecad1772dcbeefd984ef6d0`: the call `releaseTickets`, what expired tickets used in `getLease`, the
voucher rate of a node, and two error codes. A node without them still works with a client made from these files.
`tools/generate-api.mjs` writes `src/nodeapi/api.ts` and `src/providerapi/api.ts` from them.
