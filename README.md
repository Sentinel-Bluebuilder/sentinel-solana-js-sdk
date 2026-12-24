# Sentinel Solana JS SDK

A typed JavaScript SDK for the Sentinel program on Solana, modelled on the official Go SDK. Written in TypeScript, built
on [`@solana/kit`](https://github.com/anza-xyz/kit). It has no code that opens a tunnel.

**Pre-release, work in progress, devnet only, not for production.** Every name can still change, and there is no package
on npm yet.

## What it does

| Import                                      | For                                                                      | Runs in       |
| ------------------------------------------- | ------------------------------------------------------------------------ | ------------- |
| `sentinel-solana-js-sdk`                    | reading the program, making instructions, sending them, vouchers, prices | browser, Node |
| `…/dvpn`, `…/dvpn/filters`, `…/distributor` | the generated clients of both programs                                   | browser, Node |
| `…/nodeapi`, `…/providerapi`                | talking to nodes and providers                                           | browser, Node |
| `…/node-transport`                          | the connection to them from Node, which checks their certificates        | Node          |
| `…/paymaster`                               | letting a Kora server pay the fees                                       | browser, Node |
| `…/daemon`                                  | controlling a daemon on the same computer                                | Node          |
| `…/keys`                                    | key files of `solana-keygen`                                             | Node          |
| `…/testing`                                 | signed messages and events for tests                                     | browser, Node |

`./daemon` also needs `@bufbuild/protobuf`, `@connectrpc/connect` and `@connectrpc/connect-node`. Everything else needs
only Kit. A browser cannot check the certificate of a node, so a web page needs a server of its own in between.

## How it is used

`newSentinel` gives four parts: `read` for the state of the program, and `user`, `operator` and `admin` for the
instructions of each. A `Sender` sends them.

```ts
import { connect, defaultRpcConfig, newSentinel, Sender } from 'sentinel-solana-js-sdk';

const client = connect(defaultRpcConfig('devnet'));
const { read, user } = newSentinel({ network, rpc: client.rpc });
const sender = new Sender({ client, network });

const checked = await user.checkChannel({ escrow, node, signer, terms }); // all free checks, before anything is paid
const receipt = await sender.send(signer, [await user.openChannel(checked)]);
```

[`examples/open-session.ts`](examples/open-session.ts) is the whole way from finding a node to a session,
[`examples/sell-a-plan.ts`](examples/sell-a-plan.ts) opens a provider and sells a plan,
[`examples/ask-another-server.ts`](examples/ask-another-server.ts) asks a second server about an unclear payment,
[`examples/find-channel.ts`](examples/find-channel.ts) finds a paid channel whose address was lost, and
[`docs/api.md`](docs/api.md) has every function and type.

## When a payment fails

Every error of a `Sender` says what happened to the money:

| Error                | Was it paid?             | What to do                                                                              |
| -------------------- | ------------------------ | --------------------------------------------------------------------------------------- |
| `UnsentError`        | no, nothing was sent     | send again                                                                              |
| `FailedOnChainError` | no, only the network fee | read `ProgramError` in its causes                                                       |
| `IndeterminateError` | **not known**            | ask `sender.settle(...)` with what `beforeSend` recorded; do not send again before that |

A paymaster gets the transaction after the user has signed it. If it fails from then on, the error is an
`IndeterminateError` too, also without a `signature`: look at the account that the payment changes. Kora has to be
version 3 or later.

Amounts are always `bigint`, in the smallest unit of the token.

An error says in its text what was being done, and carries the error behind it as its `cause`. So do not compare the
outer error with `instanceof`; look through its causes:

```ts
import { findCause } from 'sentinel-solana-js-sdk';
import { ResponseTooLargeError } from 'sentinel-solana-js-sdk/nodeapi';

/** Tells whether a node answered with more than the client reads. */
export function wasTooLarge(error: unknown): boolean {
  return findCause(error, ResponseTooLargeError) !== undefined; // findCause gives the error itself, or undefined
}
```

A node on a private address, such as one on your own computer, is refused. For tests, `allowPrivateAddress` has to be
given twice: to the client and to `newNodeTransport`.

The connections to the chain server are those of the runtime's `fetch`, and the SDK cannot close them. A caller who needs
that gives a transport of its own.

## Bundlers

Vite, Next and webpack bundle the package without polyfills. Do not use webpack 5.114.0, 5.114.1 or 5.114.2: their new
minifier [loses a value](https://github.com/webpack/webpack/issues/24327) in the code of `@solana/kit`, and the page does
not load. 5.113.0 and 5.114.3 are good.

## Checks

```sh
npm ci --ignore-scripts
npm run check-generate  # the program clients match the interfaces in idl/
npm run typecheck
npm run lint
npm test
```

## License

**Built on Sentinel.** <https://sentinel.co>

The [Sentinel dVPN License](LICENSE) applies. Among its terms: the code may be used only with the Sentinel program on
Solana, and an application that uses it must visibly show the words "Built on Sentinel." with a link to
<https://sentinel.co>.
