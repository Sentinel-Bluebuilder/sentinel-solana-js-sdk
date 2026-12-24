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

A channel by vouchers has no highest price: only its escrow limits what is paid, and `checkChannel` does not look at the
price per GB. Compare the price in the signed metadata of the node with what you want to pay before you open one. For a
stream, `maxRatePerHour` is that limit.

[`examples/open-session.ts`](examples/open-session.ts) is the whole way from finding a node to a session,
[`examples/sell-a-plan.ts`](examples/sell-a-plan.ts) opens a provider and sells a plan,
[`examples/ask-another-server.ts`](examples/ask-another-server.ts) asks a second server about an unclear payment,
[`examples/find-channel.ts`](examples/find-channel.ts) finds a paid channel whose address was lost,
[`examples/approve.ts`](examples/approve.ts) lets somebody else pay with the tokens of an owner, up to a limit, and takes
that back, and [`docs/api.md`](docs/api.md) has every function and type.

## When a payment fails

The class of the error says what happened to the money. `CheckError` comes from the checks, the next five from
`Sender.send`:

| Error                   | The money               | What to do                                                            |
| ----------------------- | ----------------------- | --------------------------------------------------------------------- |
| `CheckError`            | nothing paid            | `reason` says why; for `channelExists`, use one of its `channels`     |
| `UnsentError`           | nothing paid            | drop the record first, read its cause, then send again                |
| `BlockhashExpiredError` | nothing paid            | drop the record, then send again: the old one can never land any more |
| `RetryFailedError`      | nothing paid            | drop the record first, read its cause, then send again                |
| `FailedOnChainError`    | only the network fee    | read `ProgramError` in its causes                                     |
| `IndeterminateError`    | **unclear: look first** | do not send again; give `error.inFlight` to `sender.settle(...)`      |

The record is what `beforeSend` was given; `error.inFlight` is the same. After an `UnsentError` or a
`RetryFailedError` it can still hold a signed transaction that never left, and `settle` would send it: together with a
new payment that would be two. After a `BlockhashExpiredError` the record can do no harm on the chain, but `settle` goes
on calling it `expired`, also when the new payment has landed: whoever reads that as "not paid" pays twice.

The error of `send` is itself one of the last five, so ask with `error instanceof UnsentError`. Do not search its causes
for one of them: an `IndeterminateError` can have an `UnsentError` of another payment behind it.

When `settle` itself fails, or says `unknown`, the payment stays unclear: ask again later. When it says `expired` of an
old record, read what the payment changes, from the `slot` of the answer on, before you pay again: a server that keeps a
short history also says this of a payment that landed long ago.

When something fails after a channel was opened, for example the call to the node, **the escrow is locked and comes back**,
except for what the node may redeem. Use the channel with this node again, or get the rest back: `startCloseChannel`, and
after the waiting time of the program `closeChannel` and `withdrawBalance`.

A paymaster gets the transaction after the user has signed it. If it fails from then on, the error is an
`IndeterminateError` too, sometimes without `inFlight` and `signature`: look at the account that the payment changes.
Kora has to be version 3 or later. A paymaster of your own throws a `NotHandedOverError` from `sign` when it is certain that
nobody has the transaction, for example because its only request never reached a server. The user may then pay instead, or
the send ends as an `UnsentError`. When the promise is wrong, the payment can be made twice; when you are not sure, throw
any other error.

Amounts are always `bigint`, in the smallest unit of the token.

Every other error says in its text what was being done, and carries the error behind it as its `cause`. So do not compare
the outer error with `instanceof`; look through its causes:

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
