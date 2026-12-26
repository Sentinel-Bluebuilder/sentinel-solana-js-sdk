# Sentinel Solana JS SDK

A typed JavaScript SDK for the Sentinel program on Solana, modelled on the official Go SDK. Written in TypeScript, built
on [`@solana/kit`](https://github.com/anza-xyz/kit). It has no code that opens a tunnel.

**Pre-release, work in progress, devnet only, not for production.** Every name can still change, and there is no package
on npm yet.

## State of the tests

On 26 December 2026, for the code in `src/` as it is here. The work has ended with these points open.

**Shown by tests:** every exported name of the Go SDK is here or has a reason, except server code and tunnels. The whole suite
passed twice each on Linux, macOS and Windows. All 47 instructions of the program have landed. 10,000 random inputs for each compared
function gave the same as Go. All 1,992 deliberate mistakes in the code were noticed. On a line that loses packets and is cut,
with the app killed 422 times, 1,000 payments were each paid once.

**Not complete:**

- 24 hours of payments in one piece on this code. 257 payments in 8.5 hours are done, none lost and none paid twice, the longest
  piece 3.6 hours. A full day with 720 payments passed on an earlier version, before the last changes of the payer.
- Small random changes to the code: 64 of 69 files are done, and 94 % of the changes were noticed. The four largest files that send
  payments are missing. One file was under the goal of 85 %; its new tests are not measured.
- The changes that no test noticed are judged only in part.

**Not tested:**

- All tests green on a second date, on any system.
- A real browser wallet, such as Phantom or Solflare. Only a test wallet with the same interface was used.
- Somebody who has never seen the code building an app from this page.
- Buying from a provider of somebody else on devnet. No offer there could be paid. It works with a provider of our own.

## What it does

| Import                                      | For                                                                      | Runs in       |
| ------------------------------------------- | ------------------------------------------------------------------------ | ------------- |
| `sentinel-solana-js-sdk`                    | reading the program, making instructions, sending them, vouchers, prices | browser, Node |
| `…/dvpn`, `…/dvpn/filters`, `…/distributor` | the generated clients of both programs                                   | browser, Node |
| `…/nodeapi`, `…/providerapi`                | talking to nodes and providers; from a browser only through a server     | browser, Node |
| `…/auth`                                    | what nodes, providers and users sign: metadata, requests and tickets     | browser, Node |
| `…/node-transport`                          | the connection to them from Node, which checks their certificates        | Node          |
| `…/payer`                                   | when to sign the next voucher of a running session, and for how much     | browser, Node |
| `…/paymaster`                               | letting a Kora server pay the fees                                       | browser, Node |
| `…/daemon`                                  | controlling a daemon on the same computer                                | Node          |
| `…/keys`                                    | key files of `solana-keygen`                                             | Node          |
| `…/testing`                                 | signed messages and events for tests                                     | browser, Node |

`…/daemon` also needs `@bufbuild/protobuf`, `@connectrpc/connect` and `@connectrpc/connect-node`. Everything else needs
only Kit. A browser cannot check the certificate of a node, so a web page needs a server of its own in between.

When you read an instruction with a `parse…` function of `…/dvpn`, an account that was left out can come back as the address
of the program: these functions know only the address that they were made with. Compare it with the one of your network.

## First result

You need Node 22.12 or later. There is no package yet, so build it from a copy of this repository:

```sh
git clone <the address of this repository> sentinel-solana-js-sdk && cd sentinel-solana-js-sdk
npm ci --ignore-scripts && npm run build
```

Save this there as `first.ts`. It needs no key and pays nothing:

```ts
import { address } from '@solana/kit';
import { defaultRpcConfig, live, newClient, newSentinel } from 'sentinel-solana-js-sdk';
import { LISTING_STATUS_LISTED } from 'sentinel-solana-js-sdk/dvpn';

// The network says which program and which token are meant. There is no default.
const devnet = {
  mint: address('Hen2LVP6KooGaXEvdSyCHWghsEY4gLLn7wix8z6zHFSa'),
  name: 'devnet',
  programId: address('J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs'),
} as const;
const { read } = newSentinel({ network: devnet, rpc: newClient(defaultRpcConfig('devnet')).rpc });

const [config, now, nodes] = await Promise.all([read.config(), read.chainTime(), read.nodes.find()]);
for (const { address, value } of nodes) {
  if (value.status === LISTING_STATUS_LISTED && live(value, config, now)) console.log(address);
}
```

`node --experimental-strip-types first.ts` prints the address of every node that is listed now. For an app of your own,
run `npm pack` here and `npm install <the .tgz file> @solana/kit@8.7.0` there: with another version of Kit an app has two.

## How it is used

A **node** sells traffic. You pay it from a **channel**, a deposit for this one node: its **escrow** is the most that the
node can get. You pay by **vouchers**, which you sign as you use traffic, or by a **stream**, which costs by the hour. A
**provider** sells **plans** for many nodes; who buys one has a **subscription**. A **grant** lets another key act for you.

`newSentinel` gives four parts: `read` for the state of the program, and `user`, `operator` and `admin` for the
instructions of each. A `Sender` sends them. Amounts are always `bigint`, in the smallest unit of the token: 1,000,000 are
one token. To pay you need a key file of `solana-keygen`, with SOL of devnet for the fees and tokens of the mint above.

This opens a channel with one token, and keeps the record of the payment:

```ts
import { writeFileSync } from 'node:fs';
import { address } from '@solana/kit';
import { defaultRpcConfig, newClient, newSentinel, Sender } from 'sentinel-solana-js-sdk';
import { load } from 'sentinel-solana-js-sdk/keys';

const [keyFile = '', nodeAddress = ''] = process.argv.slice(2); // a node that first.ts printed
const devnet = {
  mint: address('Hen2LVP6KooGaXEvdSyCHWghsEY4gLLn7wix8z6zHFSa'),
  name: 'devnet',
  programId: address('J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs'),
} as const;
const client = newClient(defaultRpcConfig('devnet'));
const { user } = newSentinel({ network: devnet, rpc: client.rpc });
const sender = new Sender({ client, network: devnet }); // one for as long as the app runs
const me = await load(keyFile);

const terms = { kind: 'voucher', voucherSigner: me.address } as const;
// All free checks, before anything is paid. They also refuse a second channel when an open one, paid in the same way and
// with the same voucher key, can still pay this node.
const checked = await user.checkChannel({ escrow: 1_000_000n, node: address(nodeAddress), signer: me, terms });
const receipt = await sender.send(me, [await user.openChannel(checked)], {
  beforeSend: ({ lastValidBlockHeight, raw, signature }) => {
    const record = { lastValidBlockHeight: String(lastValidBlockHeight), raw, signature };
    writeFileSync('payment.json', JSON.stringify(record), { flush: true });
  },
});
console.log(`paid: ${receipt.signature}`);
```

This is the short way. An app also has to read the record when it starts: see "Paying once, also after a crash".

`sender.preview` tells the fee and the SOL that would move, and signs nothing. A channel by vouchers has no highest price:
only its escrow limits what is paid, and `checkChannel` does not look at the price per GB. Compare `settlement.prices` in
the signed metadata, from `discover` of `…/nodeapi`, before you open one. For a stream, `maxRatePerHour` is that limit.

[`open-session.ts`](examples/open-session.ts) goes from finding a node to a session,
[`sell-a-plan.ts`](examples/sell-a-plan.ts) sells a plan,
[`ask-another-server.ts`](examples/ask-another-server.ts) asks a second server about an unclear payment,
[`find-channel.ts`](examples/find-channel.ts) finds a channel whose address was lost,
[`get-deposits-back.ts`](examples/get-deposits-back.ts) brings what is left in your channels back into the wallet, and
[`approve.ts`](examples/approve.ts) lets another key pay with the tokens of an owner, up to a limit.
[`docs/api.md`](docs/api.md) has every function and type, by the alphabet: begin with `User`, `Sender` and `SendOptions`.

## Paying once, also after a crash

[`examples/pay-once.ts`](examples/pay-once.ts) does all of this in Node, and
[`examples/browser-journal.ts`](examples/browser-journal.ts) in a browser:

- `beforeSend` gets the record of the payment. Write it to disk before the function ends, in one step: a new file that is
  then renamed, so that a crash leaves the old record or the new one, never a half.
- At the start, give an open record to `sender.settle(...)` before anything else is paid.
- Hold one lock for each payment, from the look at the record until the send has ended. Two starts at once pay twice.

| `settle` says | It means                       | What to do                                                                        |
| ------------- | ------------------------------ | --------------------------------------------------------------------------------- |
| `landed`      | paid                           | mark it as paid                                                                   |
| `failed`      | only the network fee is gone   | drop the record; you may pay again                                                |
| `expired`     | it can never land any more     | read what the payment changes, from `slot` of the answer on, before you pay again |
| `unknown`     | **unclear:** it can still land | keep the record and ask again later; the same when `settle` itself fails          |

The look after `expired` is needed because a server that keeps a short history also says this of a payment that landed
long ago. Look at the account too when there is no record, if the bill could have been paid from another device.

Two things that no record shows:

- Give each network records of its own. A payment that landed on one network is unknown on another, where it can look
  `expired`.
- Two processes that send exactly the same instructions with one wallet at the same moment can make one transaction, and
  both hear `landed`. Within one process the `Sender` prevents that. Between processes, make each payment different, for
  example with a memo of its bill.

After a sleep of the computer in the middle of a payment, `send` can end as unclear although nothing is on its way any
more. That is on purpose: it does not sign again when the server may have forgotten the first payment.

These records do not cover a paymaster: it has the signed payment before `beforeSend` is called. When its answer is lost,
or the app is killed just then, there is no record, so both examples refuse one.

## With a wallet of the browser

[`examples/browser-wallet.ts`](examples/browser-wallet.ts) finds the wallets by the Wallet Standard, which most browser
extensions speak, and makes a signer of one:

- The wallet only signs, and `Sender` sends. A wallet that sends by itself gives the signature too late for a record, and
  if it sends under another signature than the one it gives back, the payment looks expired and can be made twice.
- Give `version` from `connect` to every send. A wallet that does not know version 1 of a transaction gets version 0,
  which holds less: open several accounts one after the other then.
- Some wallets put in a blockhash of their own. Such a payment never counts as `expired`, as nobody knows until when it
  can land: when it is lost, it stays `unknown`, and only the account that it changes can tell.
- A session by vouchers needs a new signature all the time. Nobody wants to approve each one, so open the channel with a
  key of the page as its `voucherSigner`. That key can spend the escrow of this one channel and nothing else. Keep it for
  as long as the channel is open: with a new key `checkChannel` does not see the old channel, and a second escrow is
  locked beside the first.

## Paying during a session

A session that is paid by vouchers needs a new one before the last is used up, or the node ends it. `Payer` of `…/payer`
decides when, and for how much; it sends nothing itself:

- `opening` gives the amount of the first voucher. It believes the amount that you name as owed already. When that comes
  from the node, compare it with `paid` first: more than you have signed cannot be owed. After each voucher that the node
  took, call `recordIssued`.
- `nextAt` says whether a voucher is due now. Ask it several times a second, with your own count of the usage.
- `audit` compares what the node says with your own count, and throws when the node wants more than two honest counts can
  differ. Then sign no more.
- `closing` gives the last voucher: what was used, without the part that was signed ahead.

It never asks for more than the escrow of the channel. A voucher says what the channel pays in all, so when one is lost,
the next one pays it too, and nothing is paid twice.

[`examples/pay-as-you-go.ts`](examples/pay-as-you-go.ts) does all of this for an open session. The count of the usage has
to come from your own tunnel or clock, never from the node.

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

`error.inFlight` is the record that `beforeSend` was given. After an `UnsentError` or a `RetryFailedError` it can still
hold a signed transaction that never left, and `settle` would send it: together with a new payment that would be two.
After a `BlockhashExpiredError` the record can do no harm on the chain, but `settle` goes on calling it `expired`, also
when the new payment has landed: whoever reads that as "not paid" pays twice.

The error of `send` is itself one of the last five, so ask with `error instanceof UnsentError`. Do not search its causes
for one of them: an `IndeterminateError` can have an `UnsentError` of another payment behind it.

When something fails after a channel was opened, for example the call to the node, **the escrow is locked and comes back**,
except for what the node may redeem. Use the channel with this node again, or get the rest back: `startCloseChannel`, and
after the waiting time, `channelCloseGraceSeconds` of `read.config()`, `closeChannel` and `withdrawBalance`.
[`get-deposits-back.ts`](examples/get-deposits-back.ts) does all of it.

A paymaster gets the transaction after the user has signed it. If it fails from then on, the error is an
`IndeterminateError` too, sometimes without `inFlight` and `signature`: look at the account that the payment changes.
Kora has to be version 3 or later. A paymaster of your own throws a `NotHandedOverError` from `sign` when it is certain that
nobody has the transaction, for example because its only request never reached a server. The user may then pay instead, or
the send ends as an `UnsentError`. When the promise is wrong, the payment can be made twice; when you are not sure, throw
any other error.

Every other error says in its text what was being done, and carries the error behind it as its `cause`. So do not compare
the outer error with `instanceof`: `findCause(error, ProgramError)` looks through all causes and gives the one that it
finds, or `undefined`.

A node on a private address, such as one on your own computer, is refused. For tests, `allowPrivateAddress` has to be
given twice: to the client and to `newNodeTransport`. The connections to the chain server are those of the runtime's
`fetch`, and the SDK cannot close them. A caller who needs that gives a transport of its own. The
clients of the SDK follow no redirect, so give the last address of a server: the first one may have taken a payment
already. A transport of your own may follow one, as Kit's does, or ask a second server. So with it a send that went out and
failed is never taken as unsent: the SDK follows its signature until it lands, can no longer land, or the time to confirm
is up, which takes longer. If your app replaces the global `fetch`, the new one must not try again by itself.

## Bundlers

Vite, Next and webpack bundle the package without polyfills. Do not use webpack 5.114.0, 5.114.1 or 5.114.2: their new
minifier [loses a value](https://github.com/webpack/webpack/issues/24327) in the code of `@solana/kit`, and the page does
not load. 5.113.0 and 5.114.3 are good.

## Checks

After `npm ci --ignore-scripts`: `npm run check-generate` (the program clients match the interfaces in `idl/`),
`npm run typecheck`, `npm run lint` and `npm test`.

## License

**Built on Sentinel.** <https://sentinel.co>

The [Sentinel dVPN License](LICENSE) applies. Among its terms: the code may be used only with the Sentinel program on
Solana, and an application that uses it must visibly show the words "Built on Sentinel." with a link to
<https://sentinel.co>. It is not an open source licence: by its section 6, any permission may be revoked "at any time, and
without prior notice or explanation".
