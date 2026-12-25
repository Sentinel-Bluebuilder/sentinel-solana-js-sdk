# API of the Sentinel Solana JS SDK

Written by `tools/api-report.mjs`; do not edit it. Built on Sentinel. <https://sentinel.co>

## sentinel-solana-js-sdk

### AccountNotFoundError

The server says that there is no such account. A failed read is never this error.

```typescript
class AccountNotFoundError extends Error {
  override readonly name: "AccountNotFoundError";
  readonly address: Address;
  constructor(kind: string, address: Address, options?: ErrorOptions);
}
```

### Admin

What the authority of the program does. Every function only makes an instruction; a `Sender` sends it.

```typescript
interface Admin {
  readonly acceptAuthority: Build<typeof dvpn.getAcceptAuthorityInstructionAsync>;
  readonly initializeConfig: Build<typeof dvpn.getInitializeConfigInstructionAsync>;
  readonly proposeAuthority: Build<typeof dvpn.getProposeAuthorityInstructionAsync>;
  readonly setParams: BuildChange<typeof dvpn.getSetParamsInstructionAsync>;
  readonly setPausedMask: Build<typeof dvpn.getSetPausedMaskInstructionAsync>;
  readonly setTreasury: Build<typeof dvpn.getSetTreasuryInstructionAsync>;
  readonly sweepConfigFees: Build<typeof dvpn.getSweepConfigFeesInstructionAsync>;
}
```

### BalanceChange

What an account gains, or loses when it is negative.

```typescript
interface BalanceChange {
  readonly address: Address;
  readonly lamports: bigint;
}
```

### BatchNotSortedError

The program takes the subjects of a batch only in the order of their bytes, each one once.

```typescript
class BatchNotSortedError extends Error {
  override readonly name: "BatchNotSortedError";
  constructor(index: number, options?: ErrorOptions);
}
```

### BatchTooLargeError

The batch does not fit into one transaction.

```typescript
class BatchTooLargeError extends Error {
  override readonly name: "BatchTooLargeError";
  constructor(count: number, capacity: number, options?: ErrorOptions);
}
```

### BlockhashExpiredError

The transaction can never land any more, with proof: nothing was paid. Drop what `beforeSend` recorded before you send again: `settle` goes on calling it `expired`, also when the new payment has landed.

```typescript
class BlockhashExpiredError extends SendError {
  override readonly name: "BlockhashExpiredError";
  constructor(options?: SendErrorOptions);
}
```

### ChannelPlan

What an opening needs to know.

```typescript
interface ChannelPlan {
  readonly channelId: ReadonlyUint8Array;
  readonly escrow: bigint;
  readonly grant: Address | undefined;
  readonly node: Address;
  readonly owner: Address;
  readonly rentPayer: TransactionSigner;
  readonly signer: TransactionSigner;
  readonly terms: dvpn.PositionTermsArgs;
}
```

### ChannelQuery

The channel that somebody wants to open.

```typescript
interface ChannelQuery extends FetchOptions, Payer {
  /** Open one more although another one, paid in the same way, can still pay this node. */
  readonly allowAnother?: boolean;
  /** What to pay in, in base units. */
  readonly escrow: bigint;
  readonly node: Address;
  readonly terms: ChannelTerms;
}
```

### ChannelTerms

How a channel is paid: by vouchers of a key, or by time at the price of the node. A stream costs until its channel is closed or empty, used or not, so close it right after use.  A channel by vouchers has no highest price: only its escrow limits what is paid, and no check looks at the price per GB. So compare the price in the signed metadata of the node with what you want to pay before you open one.

```typescript
type ChannelTerms =
  | { readonly kind: 'stream'; /** The most to pay, in base units. */ readonly maxRatePerHour: bigint }
  | { readonly kind: 'voucher'; readonly voucherSigner: Address };
```

### CheckError

The payment would fail or is not wanted. Nothing was signed or paid.

```typescript
class CheckError extends Error {
  override readonly name: "CheckError";
  readonly channels: readonly Keyed<dvpn.Channel>[];
  readonly reason: CheckReason;
  readonly subscription: Keyed<dvpn.Subscription> | undefined;
  constructor(reason: CheckReason, message: string, { channels = [], subscription, ...options }: CheckErrorOptions = {});
}
```

### CheckErrorOptions

What a `CheckError` carries.

```typescript
interface CheckErrorOptions extends ErrorOptions {
  readonly channels?: readonly Keyed<dvpn.Channel>[];
  readonly subscription?: Keyed<dvpn.Subscription>;
}
```

### CheckReason

Why nothing should be paid now.

```typescript
type CheckReason =
  | 'allowanceTooLow'
  | 'balanceTooLow'
  | 'channelExists'
  | 'clockWrong'
  | 'delegationTooLow'
  | 'escrowZero'
  | 'grantMissing'
  | 'nodeNotListed'
  | 'nodeNotLive'
  | 'paused'
  | 'planNotListed'
  | 'priceTooHigh'
  | 'providerNotListed'
  | 'subscriptionExists'
  | 'subscriptionRunning'
  | 'voucherKeyWeak';
```

### Checked

Proof that a payment was checked; only a check makes one. It stands for one payment: a channel opened twice from the same check has the same address, and the program refuses the second.

```typescript
class Checked<TPlan> {
  constructor(plan: TPlan);
  get plan(): TPlan;
}
```

### Client

Reads the state of the program.

```typescript
class Client implements GrantSource {
  readonly channels: AccountReader<dvpn.Channel>;
  readonly configs: AccountReader<dvpn.Config>;
  readonly grants: AccountReader<dvpn.Grant>;
  readonly leases: AccountReader<dvpn.Lease>;
  readonly network: Network;
  readonly nodeUnbondings: AccountReader<dvpn.NodeUnbonding>;
  readonly nodes: AccountReader<dvpn.Node>;
  readonly plans: AccountReader<dvpn.Plan>;
  readonly providerUnbondings: AccountReader<dvpn.ProviderUnbonding>;
  readonly providers: AccountReader<dvpn.Provider>;
  readonly subscriptions: AccountReader<dvpn.Subscription>;
  readonly users: AccountReader<dvpn.User>;
  constructor(options: ClientOptions);
  accountInfos(addresses: readonly Address[], options: FetchOptions = {}): Promise<readonly AccountInfo[]>;
  associatedTokenAddress(owner: Address): Promise<Address>;
  chainTime(options?: FetchOptions): Promise<bigint>;
  checkMint(options?: FetchOptions): Promise<void>;
  config(options?: FetchOptions): Promise<dvpn.Config>;
  createTokenAccount(owner: Address, rentPayer: TransactionSigner): Promise<Instruction>;
  findGrant({ ...query }: FindGrantQuery): Promise<Keyed<dvpn.Grant> | undefined>;
  findOpenChannels(query: OpenChannelQuery): Promise<readonly Keyed<dvpn.Channel>[]>;
  grantAddress(query: FindGrantQuery): Promise<Address | undefined>;
  hasGrant(query: FindGrantQuery): Promise<boolean>;
  rentOf(space: bigint, { signal }: Pick<FetchOptions, 'signal'> = {}): Promise<bigint>;
  vaultAddress(): Promise<Address>;
}
```

### ClientOptions

The program to read, and the server to read it from.

```typescript
interface ClientOptions {
  /** Without it, the one that `rpc` was made with. */
  readonly commitment?: AccountSource['commitment'];
  readonly network: Network;
  /** The `rpc` of `newClient` or `connect`, or any client of Kit. */
  readonly rpc: AccountSource['rpc'] & Rpc<GetMinimumBalanceForRentExemptionApi>;
}
```

### CloseSubscriptionOptions

How a subscription is closed.

```typescript
interface CloseSubscriptionOptions extends FetchOptions {
  /** Close it although its time is not over. The rest of what was paid is lost. Nothing is read then. */
  readonly evenIfRunning?: boolean;
}
```

### ConnectedRpcClient

A client that can also listen, over a websocket.

```typescript
interface ConnectedRpcClient extends RpcClient {
  readonly rpcSubscriptions: RpcSubscriptions<SolanaRpcSubscriptionsApi>;
}
```

### CostPreview

What a transaction would take.

```typescript
interface CostPreview {
  /**
   * Every account whose SOL changes, the network fee included. A payer of rent loses it, a new account gains it, and an
   * account that is closed gives it back.
   */
  readonly changes: readonly BalanceChange[];
  /** The network fee with the priority fee, in lamports. */
  readonly feeLamports: bigint;
  readonly feePayer: Address;
}
```

### DEFAULT_TX_CONFIG

Works for every Sentinel instruction. Give single fields to the `Sender` to change them.

```typescript
const DEFAULT_TX_CONFIG: TxConfig;
```

### EmptyAnswerError

The server answered with nothing where the answer belongs.

```typescript
class EmptyAnswerError extends Error {
  override readonly name: "EmptyAnswerError";
  constructor();
}
```

### Event

An event, and the transaction that it comes from.

```typescript
interface Event<TValue> {
  readonly signature: Signature;
  readonly slot: bigint;
  readonly value: TValue;
}
```

### FailedOnChainDetails

What is known about a transaction that landed and failed.

```typescript
interface FailedOnChainDetails {
  readonly label?: string | undefined;
  readonly priorIndeterminate: boolean;
  readonly signature: Signature;
}
```

### FailedOnChainError

The transaction landed and failed: it changed nothing, but its fee was paid.

```typescript
class FailedOnChainError extends SendError {
  override readonly name: "FailedOnChainError";
  readonly priorIndeterminate: boolean;
  readonly signature: Signature;
  constructor(cause: unknown, details: FailedOnChainDetails);
}
```

### FeeQuote

What a paymaster asks for one transaction.

```typescript
interface FeeQuote {
  readonly fee: TokenFee;
  readonly instructions: readonly Instruction[];
}
```

### FeeTransfer

How a paymaster is paid back in tokens.

```typescript
interface FeeTransfer {
  /** Stand in for the real transfer until it is quoted. */
  readonly instructions: readonly Instruction[];
  quote(transaction: Transaction, signal?: AbortSignal): Promise<FeeQuote>;
}
```

### FetchOptions

What a read may be given.

```typescript
interface FetchOptions {
  /** An answer from an older slot is an error. Give the slot of a landed transaction to see what it did. */
  readonly minContextSlot?: bigint | undefined;
  readonly signal?: AbortSignal | undefined;
}
```

### FindGrantQuery

Who acts for whom, and with which permission.

```typescript
interface FindGrantQuery extends FetchOptions, Omit<GrantQuery, 'signal' | 'subjects'> {
  /** The time that decides about an expiry, in Unix seconds, normally that of the chain. Else the local clock. */
  readonly now?: bigint | undefined;
  /** A grant for one of these is enough; so is one for every subject. */
  readonly subjects?: readonly Address[];
}
```

### InFlight

A signed transaction whose outcome may be asked for later, also by another process: what a caller keeps before the send, so that a crash cannot make it pay twice.

```typescript
interface InFlight {
  /** 2^63 - 1 when a wallet has put in a blockhash of its own: such a payment lands, or stays unclear. */
  readonly lastValidBlockHeight: bigint;
  /** The signed bytes in base64. Without them the transaction cannot be sent again. */
  readonly raw?: Base64EncodedWireTransaction;
  readonly signature: Signature;
}
```

### IndeterminateError

The transaction may have landed or may still land. Before paying again, give `inFlight` to `Sender.settle`.

```typescript
class IndeterminateError extends SendError {
  override readonly name: "IndeterminateError";
  readonly signature: Signature | undefined;
  constructor(inFlight: InFlight | undefined, label?: string, cause?: unknown);
  get inFlight(): InFlight | undefined;
}
```

### InvalidAccountError

The account holds something else than expected.

```typescript
class InvalidAccountError extends Error {
  override readonly name: "InvalidAccountError";
  constructor(kind: string, address: Address, options?: ErrorOptions);
}
```

### InvalidConfigError

A configuration that cannot work. The message names the field and the rule.

```typescript
class InvalidConfigError extends Error {
  override readonly name: "InvalidConfigError";
  constructor(detail: string, options?: ErrorOptions);
}
```

### InvalidCountryError

The text is no country code.

```typescript
class InvalidCountryError extends Error {
  override readonly name: "InvalidCountryError";
  constructor(text: string, options?: ErrorOptions);
}
```

### InvalidIdError

The text is no id.

```typescript
class InvalidIdError extends Error {
  override readonly name: "InvalidIdError";
  constructor(text: string, options?: ErrorOptions);
}
```

### Keyed

A decoded account, and the slot of the answer it was in.

```typescript
interface Keyed<TValue> {
  readonly address: Address;
  readonly slot: bigint;
  readonly value: TValue;
}
```

### Lane

How urgent a call to the chain server is. It matters only while calls have to queue. `background` is work on a timer that can wait: syncs, sweeps, probes. `money` is a payment and the wait for its result. `normal` is everything that says nothing else, so a forgotten path is never starved.

```typescript
type Lane = 'background' | 'money' | 'normal';
```

### MintMismatchError

The program is set up for another token than the caller named.

```typescript
class MintMismatchError extends Error {
  override readonly name: "MintMismatchError";
  constructor(found: Address, wanted: Address, options?: ErrorOptions);
}
```

### MissingInstructionsError

There is nothing to send.

```typescript
class MissingInstructionsError extends Error {
  override readonly name: "MissingInstructionsError";
  constructor();
}
```

### Network

Names the program that every call talks to. There is no default: the caller decides where money goes.

```typescript
interface Network {
  readonly mint: Address;
  readonly name: NetworkName;
  readonly programId: Address;
}
```

### NetworkName

The networks a program can live on. The local one is new each time, so nobody can check a server against it.

```typescript
type NetworkName = 'devnet' | 'localnet' | 'mainnet';
```

### NotHandedOverError

The promise of a paymaster that nobody has the transaction, for example because its only request never reached a server. `sign` throws it, and only then may the user pay instead. It counts only when it is the error itself, not a cause of one. Never throw it after any request with the transaction has left: the user could pay twice. A paymaster that puts others together must not pass on the one of a later paymaster when it has asked an earlier one to sign.

```typescript
class NotHandedOverError extends Error {
  override readonly name: "NotHandedOverError";
  constructor(cause: unknown);
}
```

### OpenChannelQuery

What a channel must be like to be used again.

```typescript
interface OpenChannelQuery extends FetchOptions {
  /** The least that must be left, in base units: 1 when it is not given. */
  readonly minRoom?: bigint | undefined;
  readonly node: Address;
  /** `openedAt` of the node. A channel from before the node was closed and opened again cannot be redeemed. */
  readonly nodeOpenedAt: bigint;
  /** The time that decides what a stream has run up, in Unix seconds, normally that of the chain. Else the local clock. */
  readonly now?: bigint | undefined;
  readonly owner: Address;
  /** The key that signs the vouchers; `undefined` finds the channels that are paid by time. */
  readonly voucherSigner: Address | undefined;
}
```

### Operator

What somebody who runs nodes or sells plans does. Every function only makes an instruction; a `Sender` sends it.

```typescript
interface Operator {
  readonly closeLease: Build<typeof dvpn.getCloseLeaseInstructionAsync>;
  readonly closeNode: Build<typeof dvpn.getCloseNodeInstructionAsync>;
  readonly closePlan: Build<typeof dvpn.getClosePlanInstruction>;
  readonly closeProvider: Build<typeof dvpn.getCloseProviderInstructionAsync>;
  readonly delistNode: Build<typeof dvpn.getDelistNodeInstruction>;
  readonly delistPlan: Build<typeof dvpn.getDelistPlanInstruction>;
  readonly delistProvider: Build<typeof dvpn.getDelistProviderInstruction>;
  readonly fundLeases: BuildBatch<typeof dvpn.getFundLeasesInstructionAsync>;
  readonly listNode: Build<typeof dvpn.getListNodeInstruction>;
  readonly listPlan: Build<typeof dvpn.getListPlanInstruction>;
  readonly listProvider: Build<typeof dvpn.getListProviderInstruction>;
  readonly openLease: Build<typeof dvpn.getOpenLeaseInstructionAsync>;
  readonly openNode: Build<typeof dvpn.getOpenNodeInstructionAsync>;
  readonly openPlan: Build<typeof dvpn.getOpenPlanInstructionAsync>;
  readonly openProvider: Build<typeof dvpn.getOpenProviderInstructionAsync>;
  readonly redeemChannelStreams: BuildBatch<typeof dvpn.getRedeemChannelStreamsInstructionAsync>;
  readonly redeemChannelVouchers: BuildBatch<typeof dvpn.getRedeemChannelVouchersInstructionAsync>;
  readonly redeemLeaseStreams: BuildBatch<typeof dvpn.getRedeemLeaseStreamsInstructionAsync>;
  readonly redeemLeaseVouchers: BuildBatch<typeof dvpn.getRedeemLeaseVouchersInstructionAsync>;
  readonly startCloseLease: Build<typeof dvpn.getStartCloseLeaseInstructionAsync>;
  readonly sweepNodeFees: BuildBatch<typeof dvpn.getSweepNodeFeesInstructionAsync>;
  readonly sweepProviderFees: BuildBatch<typeof dvpn.getSweepProviderFeesInstructionAsync>;
  readonly updateNode: BuildChange<typeof dvpn.getUpdateNodeInstruction>;
  readonly updatePlan: BuildChange<typeof dvpn.getUpdatePlanInstruction>;
  readonly updateProvider: BuildChange<typeof dvpn.getUpdateProviderInstruction>;
  readonly withdrawNodeBond: Build<typeof dvpn.getWithdrawNodeBondInstructionAsync>;
  readonly withdrawNodeRevenue: Build<typeof dvpn.getWithdrawNodeRevenueInstructionAsync>;
  readonly withdrawProviderBalance: Build<typeof dvpn.getWithdrawProviderBalanceInstructionAsync>;
  readonly withdrawProviderBond: Build<typeof dvpn.getWithdrawProviderBondInstructionAsync>;
  readonly withdrawProviderRevenue: Build<typeof dvpn.getWithdrawProviderRevenueInstructionAsync>;
}
```

### Outcome

Outcome of a transaction. State that is read at `slot` or later shows its full effect.

```typescript
type Outcome =
  { readonly slot: bigint; readonly state: 'expired' | 'failed' | 'landed' } | { readonly state: 'unknown' };
```

### OwnerMismatchError

The account belongs to another program.

```typescript
class OwnerMismatchError extends Error {
  override readonly name: "OwnerMismatchError";
  constructor(address: Address, options?: ErrorOptions);
}
```

### PERMS_CLIENT

All that a client needs to act for a user.

```typescript
const PERMS_CLIENT: bigint;
```

### PERMS_NODE

All that a node needs to act for its owner.

```typescript
const PERMS_NODE: bigint;
```

### PERMS_PROVIDER

All that a provider's server needs to act for its owner.

```typescript
const PERMS_PROVIDER: bigint;
```

### PERM_ISSUE_TICKETS

Sign tickets for a provider.

```typescript
const PERM_ISSUE_TICKETS: bigint;
```

### PERM_SIGN_NODE_METADATA

Sign the metadata of a node.

```typescript
const PERM_SIGN_NODE_METADATA: bigint;
```

### PERM_SIGN_PROVIDER_METADATA

Sign the metadata of a provider.

```typescript
const PERM_SIGN_PROVIDER_METADATA: bigint;
```

### PERM_USE_CHANNEL

Use a channel of the owner.

```typescript
const PERM_USE_CHANNEL: bigint;
```

### PERM_USE_LEASE

Use a lease of the owner.

```typescript
const PERM_USE_LEASE: bigint;
```

### PERM_USE_SUBSCRIPTION

Use a subscription of the owner.

```typescript
const PERM_USE_SUBSCRIPTION: bigint;
```

### PairBatch

One batch: `values[i]` belongs to `subjects[i]`.

```typescript
interface PairBatch<TValue> {
  readonly subjects: readonly Address[];
  readonly values: TValue[];
}
```

### Paymaster

Pays the network fee, and the rent of new accounts, in place of the user.

```typescript
interface Paymaster {
  /** The user pays when the paymaster fails. */
  readonly fallsBack: boolean;
  address(signal?: AbortSignal): Promise<Address>;
  /** Undefined when the paymaster asks for nothing. */
  feeTransfer(signer: Address, signal?: AbortSignal): Promise<FeeTransfer | undefined>;
  /**
   * The user has signed already, so a failure of this call leaves the outcome open. Only a `NotHandedOverError` says
   * that nobody has the transaction. A wrong one can make two payments.
   *
   * It is best to sign only. If you also send the transaction yourself, give back the very signature that you sent: one
   * key can make many good signatures for a message, and a payment under another one looks as if it had expired.
   */
  sign(transaction: Transaction, signal?: AbortSignal): Promise<Transaction>;
}
```

### PreviewOptions

The options that change what a transaction costs, and the signal that gives up.

```typescript
type PreviewOptions = Pick<SendOptions, 'computeUnitLimit' | 'signal' | 'signers' | 'version'>;
```

### PreviewUnavailableError

The server did not say what the transaction costs. The cost is then unknown; it is not zero.

```typescript
class PreviewUnavailableError extends Error {
  override readonly name: "PreviewUnavailableError";
  constructor(missing: string, options?: ErrorOptions);
}
```

### ProgramError

One of the Sentinel programs refused. Compare `code` with the constants `DVPN_ERROR__…` or `DISTRIBUTOR_ERROR__…`. As in Go, an error that the logs of the distributor name is a `TxError` instead, with the same `code`.

```typescript
class ProgramError extends Error {
  override readonly name: "ProgramError";
  readonly code: number;
  readonly program: 'distributor' | 'dvpn';
  constructor(program: 'distributor' | 'dvpn', message: string, cause: TxError);
}
```

### Receipt

A transaction that landed and did what it should.

```typescript
interface Receipt {
  readonly computeUnitLimit: number;
  readonly feePayer: Address;
  readonly logs: readonly string[];
  /** The server did not give the logs of the landed transaction, so these are from the simulation. */
  readonly logsSimulated: boolean;
  readonly signature: Signature;
  readonly slot: bigint;
  /** What the paymaster took. */
  readonly tokenFee: TokenFee | undefined;
}
```

### RetryFailedError

An earlier try was sent and has expired; the next one was not sent. Nothing was paid. Drop what `beforeSend` recorded before you send again: `settle` would send it, and both could be paid.

```typescript
class RetryFailedError extends SendError {
  override readonly name: "RetryFailedError";
  constructor(cause: unknown, label?: string);
}
```

### RpcClient

A client of a Solana RPC server that stays under the limits of the server.

```typescript
interface RpcClient {
  readonly door: Door;
  /** Kit's client, with every call in the lane `normal`. */
  readonly rpc: Rpc<SolanaRpcApi>;
  readonly transport: DoorTransport;
}
```

### RpcClientOptions

How calls to an RPC server travel.

```typescript
interface ClientOptions {
  /**
   * Carries every call in place of `fetch`: for a proxy, or for the app's own server. It must never send a
   * `sendTransaction` twice or to a second server: one of them may refuse what the other has taken, and the refusal
   * would read as proof that nothing was sent. For the same reason it must not try again by itself after a failure,
   * and must not follow a redirect. Kit's own transport does follow one, so a send that went out and failed never counts
   * as never sent here: its signature is followed until it lands, can no longer land, or the time to confirm is up.
   */
  readonly transport?: RpcTransport;
}
```

### RpcConfig

The RPC server of a network.

```typescript
interface RpcConfig {
  /** A block that is only processed can still be dropped, so no payment may be decided on it. */
  readonly commitment: 'confirmed' | 'finalized';
  /** For one request, not for a whole call with its repeats. */
  readonly timeoutMs: number;
  readonly url: string;
  /** `false` gives every call its own retries, without the shared door. */
  readonly useDoor?: boolean;
  readonly wsUrl: string;
}
```

### RpcError

The chain server said no. `code` is the JSON-RPC code, `status` the HTTP status; at least one of them is set.

```typescript
class RpcError extends Error {
  override readonly name: string = 'RpcError';
  readonly code: number | undefined;
  readonly data: unknown;
  readonly retryAfterMs: number | undefined;
  readonly status: number | undefined;
  constructor(message: string, details: RpcErrorDetails);
}
```

### RpcLostError

No usable answer: the server may have done what was asked, unless `neverConnected` is true.

```typescript
class RpcLostError extends Error {
  override readonly name: "RpcLostError";
  readonly neverConnected: boolean;
  readonly status: number | undefined;
  readonly timedOut: boolean;
  constructor(message: string, details: RpcLostErrorDetails = {});
}
```

### RpcRefusedError

The door's own refusal: this call did not go out, or the server would not look at it. Its code is 429.

```typescript
class RpcRefusedError extends RpcError {
  override readonly name: "RpcRefusedError";
  readonly reason: RefusalReason;
  constructor(reason: RefusalReason, cause?: unknown);
}
```

### RpcUrls

The addresses of an RPC server.

```typescript
interface RpcUrls {
  readonly url: string;
  readonly wsUrl: string;
}
```

### SECONDS_PER_HOUR

An hour as the program counts it.

```typescript
const SECONDS_PER_HOUR: 3600n;
```

### SendError

A send that did not end with a receipt. Its class says what happened to the money.

```typescript
class SendError extends Error {
  readonly label: string | undefined;
  constructor(message: string, { cause, label }: SendErrorOptions = {});
}
```

### SendErrorOptions

The cause of a failed send, and the label that the caller gave it.

```typescript
interface SendErrorOptions extends ErrorOptions {
  readonly label?: string | undefined;
}
```

### SendOptions

What a single send can be given.

```typescript
interface SendOptions {
  /**
   * Called with every signed transaction just before it is sent. When it fails, we send nothing. A later call in the
   * same send means that the transaction before it was refused or has expired, both with proof: its record must be
   * replaced, as `settle` would send a refused one. For the same reason drop the record after an `UnsentError` or a
   * `RetryFailedError`, before you send again. Where several tabs or processes share the records, hold one lock per
   * payment until the send has ended. Two senders pay once only when the store refuses the second record.
   * We wait until this function ends, also after a stop, so that no record is written after the end of the send. When it
   * looks at the `signal` itself, it may end only after its write has ended or was taken back. With a paymaster the
   * transaction is already signed in full when this function is called: a send that has not ended is then unclear, not
   * unsent.
   */
  readonly beforeSend?: (sent: InFlight) => Promise<void> | void;
  /** In place of the simulated use with its margin. */
  readonly computeUnitLimit?: number;
  /** Names the transaction in errors and in the log. */
  readonly label?: string;
  /** Gives up. After the transaction was sent the outcome is then unclear, never "failed". */
  readonly signal?: AbortSignal;
  /** Sign too, next to the signers that the instructions carry. */
  readonly signers?: readonly TransactionSigner[];
  /** 0 is for a wallet that cannot sign version 1 yet. */
  readonly version?: 0 | 1;
}
```

### Sender

Sends transactions, one receipt or one `SendError` for each. Keep one sender for as long as the app runs: it knows the network, the recent fees and the transactions that it has sent.

```typescript
class Sender {
  readonly config: TxConfig;
  constructor({ ...options }: SenderOptions);
  preview(signer: TransactionSigner, instructions: readonly Instruction[], options: PreviewOptions = {}): Promise<CostPreview>;
  rentPayer(signer: Address, signal?: AbortSignal): Promise<Address>;
  send(signer: TransactionSigner, instructions: readonly Instruction[], options: SendOptions = {}): Promise<Receipt>;
  settle(sent: InFlight, signal?: AbortSignal): Promise<Outcome>;
}
```

### SenderOptions

What a sender works with.

```typescript
interface SenderOptions {
  /**
   * The client of `newClient` or `connect`. With any other, also one that asks two such clients, no failed send counts as
   * never sent: its signature is followed.
   */
  readonly client: { readonly transport: DoorTransport };
  readonly config?: Partial<TxConfig>;
  readonly distributorId?: Address;
  /** When it throws, the payment goes on, and the runtime gives one warning. */
  readonly log?: Log;
  /** The network that the server has to be on: asked once, before the first signature. */
  readonly network: Network;
  readonly paymaster?: Paymaster;
  /** Shows a landed transaction a little earlier; without it the status is asked for every second. */
  readonly rpcSubscriptions?: RpcSubscriptions<SignatureNotificationsApi>;
}
```

### Sentinel

Everything the program can do, by who does it.

```typescript
interface Sentinel {
  readonly admin: Admin;
  readonly operator: Operator;
  readonly read: Client;
  readonly user: User;
}
```

### ServerBehindError

The server answered with a state that is older than the caller allows.

```typescript
class ServerBehindError extends Error {
  override readonly name: "ServerBehindError";
  constructor(slot: bigint, minContextSlot: bigint, options?: ErrorOptions);
}
```

### Stream

What a payment stream has run up.

```typescript
interface Stream {
  /** The most it can take, in base units. */
  readonly escrow: bigint;
  /** In base units. */
  readonly ratePerHour: bigint;
  /** Unix seconds. */
  readonly startedAt: bigint;
  /** What had run up before `startedAt`, in base units. */
  readonly streamBase: bigint;
}
```

### StreamOptions

How to listen to the events of a program.

```typescript
interface StreamOptions {
  /** Without it `confirmed`. */
  readonly commitment?: 'confirmed' | 'finalized' | undefined;
  readonly signal?: AbortSignal | undefined;
}
```

### StreamTarget

Whose events to give.

```typescript
interface StreamTarget<TValue> {
  /** For example `parseDvpnEvent`. */
  readonly parse: EventParser<TValue>;
  readonly programId: Address;
}
```

### SubscriptionEndedError

The server ended a subscription that nobody had stopped.

```typescript
class SubscriptionEndedError extends Error {
  override readonly name: "SubscriptionEndedError";
  constructor(options?: ErrorOptions);
}
```

### SubscriptionPlan

What a subscription needs to know.

```typescript
interface SubscriptionPlan {
  readonly grant: Address | undefined;
  readonly owner: Address;
  readonly plan: Keyed<dvpn.Plan>;
  readonly rentPayer: TransactionSigner;
  readonly signer: TransactionSigner;
}
```

### SubscriptionQuery

The plan that somebody wants to buy.

```typescript
interface SubscriptionQuery extends FetchOptions, Payer {
  /** The most to pay, in base units. */
  readonly maxPrice: bigint;
  /** A plan without a price can be given away only by its provider, or with a grant of the provider. */
  readonly plan: Address;
}
```

### TokenFee

What a paymaster takes, and in which token.

```typescript
interface TokenFee {
  readonly baseUnits: bigint;
  readonly feeToken: Address;
}
```

### TooManyAccountsError

The transaction names more accounts than its version allows.

```typescript
class TooManyAccountsError extends Error {
  override readonly name: "TooManyAccountsError";
  constructor(count: number, limit: number);
}
```

### TransactionTooLargeError

The transaction has more bytes than allowed.

```typescript
class TransactionTooLargeError extends Error {
  override readonly name: "TransactionTooLargeError";
  constructor(bytes: number, limit: number);
}
```

### TransientRpcError

The server cannot answer now; the same call may work a little later.

```typescript
class TransientRpcError extends Error {
  override readonly name: "TransientRpcError";
  constructor(cause: unknown);
}
```

### TxConfig

How long a sender waits, how often it tries, and what priority fee it offers.

```typescript
interface TxConfig {
  readonly commitment: 'confirmed' | 'finalized';
  readonly computeUnitMarginPercent: number;
  /**
   * How long to follow a transaction that was sent. That it has expired can be proven only when its last valid height is
   * final, about 75 seconds after the signature; with less time, one that was dropped ends as unclear.
   */
  readonly confirmTimeoutMs: number;
  readonly loadedDataLimitBytes: number;
  /** The most that one transaction may pay on top of the base fee in the mode `auto`; `fixed` does not look at it. */
  readonly maxPriorityFeeLamports: bigint;
  readonly maxTransactionBytes: number;
  /** For the mode `fixed`. */
  readonly priorityFeeLamports: bigint;
  readonly priorityFeeMode: 'auto' | 'fixed' | 'never';
  readonly retries: number;
  readonly retryDelayMs: number;
}
```

### UnknownNetworkError

The name is no network. With "main" for "mainnet" nothing would check which network a payment goes to.

```typescript
class UnknownNetworkError extends Error {
  override readonly name: "UnknownNetworkError";
  constructor(network: string);
}
```

### UnsentError

Nothing was sent, so nothing can be paid. Drop what `beforeSend` recorded before you send again: `settle` would send it, and both could be paid.

```typescript
class UnsentError extends SendError {
  override readonly name: "UnsentError";
  constructor(cause: unknown, label?: string);
}
```

### User

What somebody who uses the network does. Every function only makes an instruction; a `Sender` sends it.

```typescript
interface User {
  /** Call it first: opening takes only what this gives. It throws a `CheckError` when a payment makes no sense now. */
  readonly checkChannel: (query: ChannelQuery) => Promise<Checked<ChannelPlan>>;
  /** Call it first: opening takes only what this gives. It throws a `CheckError` when a payment makes no sense now. */
  readonly checkSubscription: (query: SubscriptionQuery) => Promise<Checked<SubscriptionPlan>>;
  /**
   * Closes a stream channel at any time; the node gets what is due until then. A voucher channel has to be started with
   * `startCloseChannel` and closes after the waiting time of the program. What is left goes to the balance of the owner.
   */
  readonly closeChannel: Build<typeof dvpn.getCloseChannelInstructionAsync>;
  readonly closeGrant: Build<typeof dvpn.getCloseGrantInstruction>;
  /**
   * It throws a `CheckError` while the subscription is running, because closing gives nothing of the price back:
   * `evenIfRunning` closes it all the same. The time of the chain decides, not the clock of this computer.
   */
  readonly closeSubscription: (
    input: CloseSubscriptionOptions & Parameters<Build<typeof dvpn.getCloseSubscriptionInstruction>>[0],
  ) => Promise<Instruction>;
  readonly fundChannels: BuildBatch<typeof dvpn.getFundChannelsInstructionAsync>;
  readonly openChannel: (checked: Checked<ChannelPlan>) => Promise<Instruction>;
  readonly openGrant: Build<typeof dvpn.getOpenGrantInstructionAsync>;
  readonly openSubscription: (checked: Checked<SubscriptionPlan>) => Promise<Instruction>;
  readonly startCloseChannel: Build<typeof dvpn.getStartCloseChannelInstructionAsync>;
  readonly updateGrant: BuildChange<typeof dvpn.getUpdateGrantInstruction>;
  readonly withdrawBalance: Build<typeof dvpn.getWithdrawUserBalanceInstructionAsync>;
}
```

### WatchOptions

How to watch an account.

```typescript
interface WatchOptions {
  /** Without it `confirmed`. */
  readonly commitment?: 'confirmed' | 'finalized' | undefined;
  readonly signal?: AbortSignal | undefined;
}
```

### WatchTarget

What to watch.

```typescript
interface WatchTarget<TValue> {
  readonly address: Address;
  readonly programId: Address;
  readonly type: AccountType<TValue>;
}
```

### WrongNetworkError

The RPC server belongs to another network than the one the caller named.

```typescript
class WrongNetworkError extends Error {
  override readonly name: "WrongNetworkError";
  constructor(network: NetworkName, genesisHash: string);
}
```

### computeUnits

How many compute units a batch needs.

```typescript
function computeUnits(kind: BatchKind, count: number): number;
```

### connect

Checks the configuration and makes the clients for calls and for subscriptions.

```typescript
function connect(config: RpcConfig, options?: ClientOptions): ConnectedRpcClient;
```

### defaultRpcConfig

The usual configuration for a network. Mainnet has no default address: the caller must give one.

```typescript
function defaultRpcConfig(network: NetworkName, urls: RpcUrls | undefined = DEFAULT_URLS[network]): RpcConfig;
```

### findCause

Finds an error of the given class in an error or in its causes.

```typescript
function findCause<TError>(error: unknown, type: abstract new (...args: never[]) => TError): TError | undefined;
```

### live

Tells whether the listing of a node is still valid at `now`, in Unix seconds.

```typescript
function live(node: Pick<Node, 'listedAt'>, config: Pick<Config, 'nodeListingTtlSeconds'>, now: bigint): boolean;
```

### newAdmin

Makes the instructions of those who govern the program.

```typescript
function newAdmin(client: Client): Admin;
```

### newClient

A client for the configured address. All clients for one address share its door. It counts on a `fetch` that does not try again by itself: an app that has replaced the global one has to see to that.

```typescript
function newClient(config: RpcConfig, options: ClientOptions = {}): RpcClient;
```

### newOperator

Makes the instructions of those who run nodes or sell plans.

```typescript
function newOperator(client: Client): Operator;
```

### newSentinel

All parts at once. An app that needs one part takes `newUser`, `newOperator` or `newAdmin` and stays smaller.

```typescript
function newSentinel(options: ClientOptions): Sentinel;
```

### newUser

Makes the instructions and the checks of those who use nodes.

```typescript
function newUser(client: Client): User;
```

### nodeUri

The address of a node's API.

```typescript
function nodeUri(node: Pick<Node, 'uri' | 'uriLen'>): string;
```

### parseCountry

Reads a country code, in either case, as the program stores it.

```typescript
function parseCountry(text: string): Uint8Array;
```

### parseEvents

Finds the events of a program in the logs of a transaction.  Any program can write the same bytes, so only what was written while this program ran is taken.

```typescript
function parseEvents<TValue>(logs: readonly string[], programId: Address, parse: EventParser<TValue>): readonly TValue[];
```

### parseId

Reads the 32 bytes of an id.

```typescript
function parseId(text: string): Uint8Array;
```

### providerUri

The address of a provider's API.

```typescript
function providerUri(provider: Pick<Provider, 'uri' | 'uriLen'>): string;
```

### session.BASES

The names of the two bases, as they are on the wire.

```typescript
const BASES: readonly ["per_gb", "per_hour"];
```

### session.BYTES_PER_GB

A gigabyte as the program counts it, not 2^30.

```typescript
const BYTES_PER_GB: 1000000000n;
```

### session.Basis

What is paid for: traffic or time.

```typescript
type Basis = (typeof BASES)[number];
```

### session.ChannelPrices

The prices of a node for a channel, from its account or its metadata.

```typescript
interface ChannelPrices {
  readonly channelPricePerGb: bigint;
  readonly channelPricePerHour: bigint;
}
```

### session.InvalidBasisError

The text is no basis.

```typescript
class InvalidBasisError extends Error {
  override readonly name: "InvalidBasisError";
  constructor(text: string, options?: ErrorOptions);
}
```

### session.PrepayExceedsMaximumError

The node asks for a larger prepaid block than the caller allows.

```typescript
class PrepayExceedsMaximumError extends Error {
  override readonly name: "PrepayExceedsMaximumError";
  constructor(options?: ErrorOptions);
}
```

### session.PrepayLimits

The limits of a prepaid block, in bytes or in seconds, as the basis says.

```typescript
interface PrepayLimits {
  readonly configured: bigint;
  readonly maximum: bigint;
  readonly minimum: bigint;
}
```

### session.PrepayTooSmallError

The prepaid block would cost less than two base units.

```typescript
class PrepayTooSmallError extends Error {
  override readonly name: "PrepayTooSmallError";
  constructor(options?: ErrorOptions);
}
```

### session.PrepayZeroError

The prepaid block would be empty.

```typescript
class PrepayZeroError extends Error {
  override readonly name: "PrepayZeroError";
  constructor(options?: ErrorOptions);
}
```

### session.Terms

What a session costs.

```typescript
interface Terms {
  readonly basis: Basis;
  /** In base units of the token, for one GB or one hour. */
  readonly price: bigint;
}
```

### session.Usage

What a session has used.

```typescript
interface Usage {
  readonly rxBytes: bigint;
  readonly seconds: bigint;
  readonly txBytes: bigint;
}
```

### session.amountOf

How much of the usage the price applies to: bytes or seconds. A count that is missing is refused, not guessed.

```typescript
function amountOf({ rxBytes, seconds, txBytes }: Usage, basis: Basis): bigint;
```

### session.headroom

What is paid ahead of what is owed, in base units.

```typescript
function headroom(paid: bigint, owed: bigint): bigint;
```

### session.owed

The price of an amount in base units, rounded up. A price above the largest u64 is the largest u64.

```typescript
function owed(basis: Basis, price: bigint, amount: bigint): bigint;
```

### session.parseBasis

Reads the name of a basis.

```typescript
function parseBasis(text: string): Basis;
```

### session.prepayBlock

The size of a prepaid block, in bytes or in seconds, that both sides accept.

```typescript
function prepayBlock(terms: Terms, { configured, maximum, minimum }: PrepayLimits): bigint;
```

### session.termsOf

The terms of a node for a channel. The price comes with its basis, so that the two cannot be mixed up.

```typescript
function termsOf(basis: Basis, { channelPricePerGb, channelPricePerHour }: ChannelPrices): Terms;
```

### session.tolerance

By how much two counts of the same usage may differ: a part of the local count and one block, rounded up.

```typescript
function tolerance(local: bigint, block: bigint, percent: number): bigint;
```

### session.unitOf

How many bytes or seconds the price is for.

```typescript
function unitOf(basis: Basis): bigint;
```

### session.validateTerms

Refuses terms with an unknown basis.

```typescript
function validateTerms(terms: Terms): void;
```

### sortedUniqueSubjects

The subjects in the order that the program asks for, each one once. Where each subject has a value of its own, such as an amount, take `splitPairs`: a list of values beside this one would keep its old order.

```typescript
function sortedUniqueSubjects(subjects: readonly Address[]): readonly Address[];
```

### splitBatches

Sorts the subjects and splits them, one batch for each transaction. No batch when not even one subject fits. As in Go, `validateBatch` and the functions of the SDK take no batch that was split for more than the usual `maxBytes`.  Each batch is a payment of its own: after a failure, repeat only those that did not land. Where each subject has a value of its own, such as an amount, take `splitPairs`: a list of values beside this one would keep its old order.

```typescript
function splitBatches(kind: BatchKind, subjects: readonly Address[], maxBytes?: number): readonly (readonly Address[])[];
```

### splitPairs

Like `splitBatches`, for subjects that each have a value of their own: the `amounts` of `fundChannels`, or the `vouchers` of a redemption. Each value stays with its subject.

```typescript
function splitPairs<TValue>(kind: BatchKind, pairs: ReadonlyMap<Address, TValue>, maxBytes?: number): readonly PairBatch<TValue>[];
```

### streamAccrued

What a stream has run up at `now`, in Unix seconds: never more than its escrow.

```typescript
function streamAccrued({ escrow, ratePerHour, startedAt, streamBase }: Stream, now: bigint): bigint;
```

### streamEvents

Gives the events of a program as they happen, until the signal fires. A lost connection is an error: what happened until the next call is missed, and has to be read from the chain.

```typescript
function* streamEvents<TValue>(rpcSubscriptions: RpcSubscriptions<LogsNotificationsApi>, { parse, programId }: StreamTarget<TValue>, options: StreamOptions = {}): AsyncGenerator<Event<TValue>, void>;
```

### voucher.DOMAIN_CHANNEL

sentinel-dvpn/channel-voucher/v1

```typescript
const DOMAIN_CHANNEL: Domain;
```

### voucher.DOMAIN_LEASE

sentinel-dvpn/lease-voucher/v1

```typescript
const DOMAIN_LEASE: Domain;
```

### voucher.InvalidVoucherSignatureError

The signature does not belong to the signer and the voucher.

```typescript
class InvalidVoucherSignatureError extends Error {
  override readonly name: "InvalidVoucherSignatureError";
  constructor(detail?: string, options?: ErrorOptions);
}
```

### voucher.MESSAGE_BYTES

The length of a voucher message.

```typescript
const MESSAGE_BYTES: 80;
```

### voucher.Message

The 80 bytes of a voucher: domain, channel or lease, opening time, amount. They are signed as they are.

```typescript
type Message = ReadonlyUint8Array;
```

### voucher.channelMessage

The voucher message of a channel. `cumulative` is everything paid since it was opened, in base units.

```typescript
function channelMessage(subject: Address, openedAt: bigint, cumulative: bigint): Message;
```

### voucher.leaseMessage

The voucher message of a lease. `cumulative` is everything paid since it was opened, in base units.

```typescript
function leaseMessage(subject: Address, openedAt: bigint, cumulative: bigint): Message;
```

### voucher.sign

Signs a voucher: whoever holds it can redeem the amount in it.

```typescript
function sign(signer: MessagePartialSigner, message: Message): Promise<Voucher>;
```

### voucher.verify

Throws unless the signature is good for this signer and message.

```typescript
function verify(signer: Address, message: Message, signature: ReadonlyUint8Array): Promise<void>;
```

### watch

Gives an account each time it changes, until the signal fires. A lost connection is an error.  It does not give the account as it is now: that is a read of its own. An account that was closed gives nothing, because there is nothing left to decode.

```typescript
function* watch<TValue>(rpcSubscriptions: RpcSubscriptions<AccountNotificationsApi>, { address, programId, type }: WatchTarget<TValue>, options: WatchOptions = {}): AsyncGenerator<Keyed<TValue>, void>;
```

### withLane

The same transport with every call in the given lane. The outermost lane wins.

```typescript
function withLane(transport: DoorTransport, lane: Lane): DoorTransport;
```

## sentinel-solana-js-sdk/auth

### DOMAIN_API_REQUEST

sentinel-dvpn/api-request/v1

```typescript
const DOMAIN_API_REQUEST: Domain;
```

### DOMAIN_NODE_METADATA

sentinel-dvpn/node-metadata/v1

```typescript
const DOMAIN_NODE_METADATA: Domain;
```

### DOMAIN_PROVIDER_METADATA

sentinel-dvpn/provider-metadata/v1

```typescript
const DOMAIN_PROVIDER_METADATA: Domain;
```

### DOMAIN_TICKET

sentinel-dvpn/ticket/v1

```typescript
const DOMAIN_TICKET: Domain;
```

### DOMAIN_TICKET_REQUEST

sentinel-dvpn/ticket-request/v1

```typescript
const DOMAIN_TICKET_REQUEST: Domain;
```

### Domain

The 32 bytes that keep a signature for one purpose from counting for another.

```typescript
type Domain = ReadonlyUint8Array;
```

### GrantQuery

One question to the chain: may `signer` do this for `owner`?

```typescript
interface GrantQuery {
  readonly owner: Address;
  readonly permission: bigint;
  readonly signal?: AbortSignal | undefined;
  readonly signer: Address;
  readonly subjects: readonly Address[];
}
```

### GrantSource

Whoever can read grants, normally the program client.

```typescript
interface GrantSource {
  /** Throws when the grant cannot be read; `false` means that there is none. */
  hasGrant(query: GrantQuery): Promise<boolean>;
}
```

### GrantUnreadError

The grant could not be read, so nothing is known about the signer. It is neither a refusal nor a fault of whoever signed.

```typescript
class GrantUnreadError extends Error {
  override readonly name: "GrantUnreadError";
  constructor(options?: ErrorOptions);
}
```

### InvalidEncodingError

The text is not what a ticket looks like.

```typescript
class InvalidEncodingError extends Error {
  override readonly name: "InvalidEncodingError";
  constructor(detail: string, options?: ErrorOptions);
}
```

### InvalidSignatureError

The signature does not belong to the signer and the message.

```typescript
class InvalidSignatureError extends Error {
  override readonly name: "InvalidSignatureError";
  constructor(options?: ErrorOptions);
}
```

### METADATA_TTL_SECONDS

How long metadata may be valid at most.

```typescript
const METADATA_TTL_SECONDS: 3600n;
```

### METADATA_VERSION

The version of the metadata that this SDK reads.

```typescript
const METADATA_VERSION: 1;
```

### MetadataCheck

What metadata must say, and by when.

```typescript
interface MetadataCheck {
  readonly domain: Domain;
  readonly expected: Omit<MetadataClaims, 'expiresUnix' | 'issuedUnix'>;
  /** The caller may pass the time of the chain. */
  readonly now: Date;
  readonly permission: bigint;
  readonly ttlSeconds: bigint;
}
```

### MetadataClaims

The fields that node and provider metadata have in common.

```typescript
interface MetadataClaims {
  readonly expiresUnix: bigint;
  readonly issuedUnix: bigint;
  readonly operator: Address;
  readonly owner: Address;
  readonly programId: Address;
  readonly subject: Address;
  readonly version: number;
}
```

### MetadataExpiredError

The metadata is too old.

```typescript
class MetadataExpiredError extends Error {
  override readonly name: "MetadataExpiredError";
  constructor(options?: ErrorOptions);
}
```

### MetadataMismatchError

The metadata speaks of another subject, owner, operator, program or version.

```typescript
class MetadataMismatchError extends Error {
  override readonly name: "MetadataMismatchError";
  constructor(detail?: string, options?: ErrorOptions);
}
```

### MetadataNotYetValidError

The metadata was issued in the future.

```typescript
class MetadataNotYetValidError extends Error {
  override readonly name: "MetadataNotYetValidError";
  constructor(options?: ErrorOptions);
}
```

### MetadataWindowTooLongError

The metadata claims to be valid for longer than allowed.

```typescript
class MetadataWindowTooLongError extends Error {
  override readonly name: "MetadataWindowTooLongError";
  constructor(options?: ErrorOptions);
}
```

### PayloadDecodeError

The payload of a signed message cannot be read.

```typescript
class PayloadDecodeError extends Error {
  override readonly name: "PayloadDecodeError";
  constructor(options?: ErrorOptions);
}
```

### SignedMessage

A payload with a signature over its bytes exactly as received.

```typescript
interface SignedMessage {
  /** JSON as it came. Written again it may have other bytes, and then the signature no longer fits. */
  readonly payload: ReadonlyUint8Array;
  readonly signature: ReadonlyUint8Array;
  readonly signer: Address;
}
```

### SignedTicket

A ticket with the signature of its provider or of a key that the provider allowed.

```typescript
interface SignedTicket {
  readonly signature: ReadonlyUint8Array;
  readonly signer: Address;
  readonly ticket: Ticket;
}
```

### SignedTicketRequest

A ticket request with the signature of the subscriber or of a key that the subscriber allowed.

```typescript
interface SignedTicketRequest {
  readonly request: TicketRequest;
  readonly signature: ReadonlyUint8Array;
  readonly signer: Address;
}
```

### TICKET_VERSION

The version of the tickets that this SDK reads and writes.

```typescript
const TICKET_VERSION: 1;
```

### Ticket

What a provider allows a user on one node.

```typescript
interface Ticket {
  /** In bytes. */
  readonly dataCapBytes: bigint;
  readonly expiresUnix: bigint;
  readonly issuedUnix: bigint;
  readonly maxConnections: number;
  readonly node: Address;
  readonly nonce: Nonce;
  readonly provider: Address;
  readonly subscription: Address;
  readonly user: Address;
  readonly version: number;
}
```

### TicketExpiredError

The ticket is no longer valid.

```typescript
class TicketExpiredError extends Error {
  override readonly name: "TicketExpiredError";
  constructor(options?: ErrorOptions);
}
```

### TicketNodeMismatchError

The ticket is for another node.

```typescript
class TicketNodeMismatchError extends Error {
  override readonly name: "TicketNodeMismatchError";
  constructor(options?: ErrorOptions);
}
```

### TicketRequest

Asks a provider for a ticket.

```typescript
interface TicketRequest {
  readonly node: Address;
  readonly nonce: Nonce;
  readonly provider: Address;
  readonly requestedUnix: bigint;
  readonly subscription: Address;
  readonly version: number;
}
```

### UnauthorizedError

The signer is not the owner and holds no grant.

```typescript
class UnauthorizedError extends Error {
  override readonly name: "UnauthorizedError";
  constructor(detail?: string, options?: ErrorOptions);
}
```

### UnsupportedTicketVersionError

The ticket has a version that this SDK does not know.

```typescript
class UnsupportedTicketVersionError extends Error {
  override readonly name: "UnsupportedTicketVersionError";
  constructor(version: number, options?: ErrorOptions);
}
```

### VerifyMetadataOptions

How signed metadata is read and what it is checked against.

```typescript
interface VerifyMetadataOptions<M> {
  readonly check: MetadataCheck;
  readonly claims: (metadata: M) => MetadataClaims;
  /** Checks the parsed payload and gives it its type. Integers arrive as bigint. */
  readonly decode: (value: unknown) => M;
  /** Without it only the owner's own signature counts. */
  readonly grants?: GrantSource | undefined;
  readonly signal?: AbortSignal | undefined;
}
```

### VerifyTicketOptions

What a ticket is checked against.

```typescript
interface VerifyTicketOptions {
  /** Without it only the provider owner's own signature counts. */
  readonly grants?: GrantSource | undefined;
  readonly node: Address;
  /** The caller may pass the time of the chain. */
  readonly now: Date;
  readonly providerOwner: Address;
  readonly signal?: AbortSignal | undefined;
}
```

### authorize

Passes when the signer is the owner or holds a grant with the permission.

```typescript
function authorize(grants: GrantSource | undefined, query: GrantQuery): Promise<void>;
```

### decodeSignedMessage

Parses the payload; `decode` checks it and gives it its type.

```typescript
function decodeSignedMessage<T>(message: SignedMessage, decode: (value: unknown) => T): T;
```

### decodeTicket

Reads a ticket. It says nothing about the signature: that is `verifyTicket`.

```typescript
function decodeTicket(encoded: string): SignedTicket;
```

### encodeSignedTicket

The ticket as text, as a node expects it.

```typescript
function encodeSignedTicket(signed: SignedTicket): string;
```

### encodeSignedTicketRequest

The ticket request as text, as a provider expects it.

```typescript
function encodeSignedTicketRequest(signed: SignedTicketRequest): string;
```

### encodeTicket

The bytes that the signature of a ticket covers.

```typescript
function encodeTicket(ticket: Ticket): ReadonlyUint8Array;
```

### encodeTicketRequest

The bytes that the signature of a ticket request covers.

```typescript
function encodeTicketRequest(request: TicketRequest): ReadonlyUint8Array;
```

### hashTicket

The SHA-256 of the ticket without its signature.

```typescript
function hashTicket(ticket: Ticket): Promise<Uint8Array>;
```

### newDomain

The domain with this name. It is `NewDomain` of the Go SDK; nothing here needs it, as the domains are written out.

```typescript
function newDomain(text: string): Promise<Domain>;
```

### sha256

The SHA-256 of the bytes.

```typescript
function sha256(bytes: ReadonlyUint8Array): Promise<Uint8Array>;
```

### sign

Signs a message for one purpose.

```typescript
function sign(signer: MessagePartialSigner, purpose: Domain, message: ReadonlyUint8Array): Promise<Uint8Array>;
```

### signTicketRequest

Signs a ticket request.

```typescript
function signTicketRequest(signer: MessagePartialSigner, request: TicketRequest): Promise<SignedTicketRequest>;
```

### unixSeconds

Seconds since 1970, rounded down.

```typescript
function unixSeconds(time: Date): bigint;
```

### verify

Throws unless the signature is good for this signer, purpose and message.

```typescript
function verify(signer: Address, purpose: Domain, signed: {
    readonly message: ReadonlyUint8Array;
    readonly signature: ReadonlyUint8Array;
}): Promise<void>;
```

### verifyMetadata

Checks signature, content, time and signer of node or provider metadata, and gives the metadata back.

```typescript
function verifyMetadata<M>(signed: SignedMessage, options: VerifyMetadataOptions<M>): Promise<M>;
```

### verifySignedMessage

Throws unless the signature is good for the payload as received.

```typescript
function verifySignedMessage(message: SignedMessage, purpose: Domain): Promise<void>;
```

### verifyTicket

Checks signature, signer, node and time of a ticket, in this order.

```typescript
function verifyTicket(signed: SignedTicket, options: VerifyTicketOptions): Promise<void>;
```

## sentinel-solana-js-sdk/daemon

### AddRosterNodesRequest

```typescript
type AddRosterNodesRequest = Message<"sentinel.daemon.v1.AddRosterNodesRequest"> & {
  /**
   * @generated from field: string plan = 1;
   */
  plan: string;

  /**
   * @generated from field: repeated string nodes = 2;
   */
  nodes: string[];
};
```

### AddRosterNodesRequestSchema

Describes the message sentinel.daemon.v1.AddRosterNodesRequest. Use `create(AddRosterNodesRequestSchema)` to create a new message.

```typescript
const AddRosterNodesRequestSchema: GenMessage<AddRosterNodesRequest>;
```

### AddRosterNodesResponse

```typescript
type AddRosterNodesResponse = Message<"sentinel.daemon.v1.AddRosterNodesResponse"> & {
};
```

### AddRosterNodesResponseSchema

Describes the message sentinel.daemon.v1.AddRosterNodesResponse. Use `create(AddRosterNodesResponseSchema)` to create a new message.

```typescript
const AddRosterNodesResponseSchema: GenMessage<Message<"sentinel.daemon.v1.AddRosterNodesResponse">>;
```

### Channel

```typescript
type Channel = Message<"sentinel.daemon.v1.Channel"> & {
  /**
   * @generated from field: string address = 1;
   */
  address: string;

  /**
   * @generated from field: string node = 2;
   */
  node: string;

  /**
   * @generated from field: uint32 mode = 3;
   */
  mode: number;

  /**
   * @generated from field: uint64 escrow = 4;
   */
  escrow: bigint;

  /**
   * @generated from field: uint64 cumulative = 5;
   */
  cumulative: bigint;

  /**
   * @generated from field: int64 opened_at = 6;
   */
  openedAt: bigint;

  /**
   * @generated from field: string status = 7;
   */
  status: string;
};
```

### ChannelSchema

Describes the message sentinel.daemon.v1.Channel. Use `create(ChannelSchema)` to create a new message.

```typescript
const ChannelSchema: GenMessage<Channel>;
```

### ClientService

```typescript
const ClientService: GenService<{ startSession: { methodKind: "unary"; input: typeof StartSessionRequestSchema; output: typeof StartSessionResponseSchema; }; stopSession: { methodKind: "unary"; input: typeof StopSessionRequestSchema; output: typeof StopSessionResponseSchema; }; getSession: { methodKind: "unary"; input: typeof GetSessionRequestSchema; output: typeof GetSessionResponseSchema; }; watchSession: { methodKind: "server_streaming"; input: typeof WatchSessionRequestSchema; output: typeof WatchSessionResponseSchema; }; listSessions: { methodKind: "unary"; input: typeof ListSessionsRequestSchema; output: typeof ListSessionsResponseSchema; }; listChannels: { methodKind: "unary"; input: typeof ListChannelsRequestSchema; output: typeof ListChannelsResponseSchema; }; listTickets: { methodKind: "unary"; input: typeof ListTicketsRequestSchema; output: typeof ListTicketsResponseSchema; }; }>;
```

### CloseNodeSessionRequest

```typescript
type CloseNodeSessionRequest = Message<"sentinel.daemon.v1.CloseNodeSessionRequest"> & {
  /**
   * @generated from field: string id = 1;
   */
  id: string;
};
```

### CloseNodeSessionRequestSchema

Describes the message sentinel.daemon.v1.CloseNodeSessionRequest. Use `create(CloseNodeSessionRequestSchema)` to create a new message.

```typescript
const CloseNodeSessionRequestSchema: GenMessage<CloseNodeSessionRequest>;
```

### CloseNodeSessionResponse

```typescript
type CloseNodeSessionResponse = Message<"sentinel.daemon.v1.CloseNodeSessionResponse"> & {
};
```

### CloseNodeSessionResponseSchema

Describes the message sentinel.daemon.v1.CloseNodeSessionResponse. Use `create(CloseNodeSessionResponseSchema)` to create a new message.

```typescript
const CloseNodeSessionResponseSchema: GenMessage<Message<"sentinel.daemon.v1.CloseNodeSessionResponse">>;
```

### Code

From ``.

### ConnectError

From ``.

### Credential

```typescript
type Credential = Message<"sentinel.daemon.v1.Credential"> & {
  /**
   * @generated from oneof sentinel.daemon.v1.Credential.kind
   */
  kind: {
    /**
     * @generated from field: string channel = 1;
     */
    value: string;
    case: "channel";
  } | {
    /**
     * @generated from field: sentinel.daemon.v1.NewChannel new_channel = 2;
     */
    value: NewChannel;
    case: "newChannel";
  } | {
    /**
     * @generated from field: sentinel.daemon.v1.TicketRequest ticket_request = 3;
     */
    value: TicketRequest;
    case: "ticketRequest";
  } | {
    /**
     * @generated from field: string ticket_hash = 4;
     */
    value: string;
    case: "ticketHash";
  } | { case: undefined; value?: undefined };
};
```

### CredentialSchema

Describes the message sentinel.daemon.v1.Credential. Use `create(CredentialSchema)` to create a new message.

```typescript
const CredentialSchema: GenMessage<Credential>;
```

### Daemon

Controls one daemon on this computer. A failed call throws a `ConnectError` with a code. Calls are never repeated: after a lost answer to `startSession`, look at `listSessions` and `listChannels` before you start again.

```typescript
interface Daemon {
  /** For a daemon in the role `client`. */
  readonly client: Client<typeof ClientService>;
  /** For every daemon. */
  readonly daemon: Client<typeof DaemonService>;
  /** For a daemon in the role `node`. */
  readonly node: Client<typeof NodeService>;
  /** For a daemon in the role `provider`. */
  readonly provider: Client<typeof ProviderService>;
  /** Ends the connection, and every call that still runs. */
  close(): void;
}
```

### DaemonOptions

How to call a daemon.

```typescript
interface DaemonOptions {
  /** For each call that has no limit of its own. A watch then ends too, so leave it out for one. */
  readonly defaultTimeoutMs?: number;
}
```

### DaemonService

```typescript
const DaemonService: GenService<{ getVersion: { methodKind: "unary"; input: typeof GetVersionRequestSchema; output: typeof GetVersionResponseSchema; }; }>;
```

### FindOptions

Where to look for a daemon.

```typescript
interface FindOptions {
  /** This computer, when it is left out. */
  readonly platform?: NodeJS.Platform;
  /** Put before every folder, for a system that is mounted somewhere else. */
  readonly root?: string;
}
```

### GetNodeInfoRequest

```typescript
type GetNodeInfoRequest = Message<"sentinel.daemon.v1.GetNodeInfoRequest"> & {
};
```

### GetNodeInfoRequestSchema

Describes the message sentinel.daemon.v1.GetNodeInfoRequest. Use `create(GetNodeInfoRequestSchema)` to create a new message.

```typescript
const GetNodeInfoRequestSchema: GenMessage<Message<"sentinel.daemon.v1.GetNodeInfoRequest">>;
```

### GetNodeInfoResponse

```typescript
type GetNodeInfoResponse = Message<"sentinel.daemon.v1.GetNodeInfoResponse"> & {
  /**
   * @generated from field: sentinel.daemon.v1.NodeInfo info = 1;
   */
  info?: NodeInfo | undefined;
};
```

### GetNodeInfoResponseSchema

Describes the message sentinel.daemon.v1.GetNodeInfoResponse. Use `create(GetNodeInfoResponseSchema)` to create a new message.

```typescript
const GetNodeInfoResponseSchema: GenMessage<GetNodeInfoResponse>;
```

### GetNodeSessionRequest

```typescript
type GetNodeSessionRequest = Message<"sentinel.daemon.v1.GetNodeSessionRequest"> & {
  /**
   * @generated from field: string id = 1;
   */
  id: string;
};
```

### GetNodeSessionRequestSchema

Describes the message sentinel.daemon.v1.GetNodeSessionRequest. Use `create(GetNodeSessionRequestSchema)` to create a new message.

```typescript
const GetNodeSessionRequestSchema: GenMessage<GetNodeSessionRequest>;
```

### GetNodeSessionResponse

```typescript
type GetNodeSessionResponse = Message<"sentinel.daemon.v1.GetNodeSessionResponse"> & {
  /**
   * @generated from field: sentinel.daemon.v1.NodeSession session = 1;
   */
  session?: NodeSession | undefined;
};
```

### GetNodeSessionResponseSchema

Describes the message sentinel.daemon.v1.GetNodeSessionResponse. Use `create(GetNodeSessionResponseSchema)` to create a new message.

```typescript
const GetNodeSessionResponseSchema: GenMessage<GetNodeSessionResponse>;
```

### GetProviderInfoRequest

```typescript
type GetProviderInfoRequest = Message<"sentinel.daemon.v1.GetProviderInfoRequest"> & {
};
```

### GetProviderInfoRequestSchema

Describes the message sentinel.daemon.v1.GetProviderInfoRequest. Use `create(GetProviderInfoRequestSchema)` to create a new message.

```typescript
const GetProviderInfoRequestSchema: GenMessage<Message<"sentinel.daemon.v1.GetProviderInfoRequest">>;
```

### GetProviderInfoResponse

```typescript
type GetProviderInfoResponse = Message<"sentinel.daemon.v1.GetProviderInfoResponse"> & {
  /**
   * @generated from field: sentinel.daemon.v1.ProviderInfo info = 1;
   */
  info?: ProviderInfo | undefined;
};
```

### GetProviderInfoResponseSchema

Describes the message sentinel.daemon.v1.GetProviderInfoResponse. Use `create(GetProviderInfoResponseSchema)` to create a new message.

```typescript
const GetProviderInfoResponseSchema: GenMessage<GetProviderInfoResponse>;
```

### GetSessionRequest

```typescript
type GetSessionRequest = Message<"sentinel.daemon.v1.GetSessionRequest"> & {
  /**
   * @generated from field: string id = 1;
   */
  id: string;
};
```

### GetSessionRequestSchema

Describes the message sentinel.daemon.v1.GetSessionRequest. Use `create(GetSessionRequestSchema)` to create a new message.

```typescript
const GetSessionRequestSchema: GenMessage<GetSessionRequest>;
```

### GetSessionResponse

```typescript
type GetSessionResponse = Message<"sentinel.daemon.v1.GetSessionResponse"> & {
  /**
   * @generated from field: sentinel.daemon.v1.Session session = 1;
   */
  session?: Session | undefined;
};
```

### GetSessionResponseSchema

Describes the message sentinel.daemon.v1.GetSessionResponse. Use `create(GetSessionResponseSchema)` to create a new message.

```typescript
const GetSessionResponseSchema: GenMessage<GetSessionResponse>;
```

### GetVersionRequest

```typescript
type GetVersionRequest = Message<"sentinel.daemon.v1.GetVersionRequest"> & {
};
```

### GetVersionRequestSchema

Describes the message sentinel.daemon.v1.GetVersionRequest. Use `create(GetVersionRequestSchema)` to create a new message.

```typescript
const GetVersionRequestSchema: GenMessage<Message<"sentinel.daemon.v1.GetVersionRequest">>;
```

### GetVersionResponse

```typescript
type GetVersionResponse = Message<"sentinel.daemon.v1.GetVersionResponse"> & {
  /**
   * @generated from field: sentinel.daemon.v1.Version version = 1;
   */
  version?: Version | undefined;
};
```

### GetVersionResponseSchema

Describes the message sentinel.daemon.v1.GetVersionResponse. Use `create(GetVersionResponseSchema)` to create a new message.

```typescript
const GetVersionResponseSchema: GenMessage<GetVersionResponse>;
```

### HeartbeatNowRequest

```typescript
type HeartbeatNowRequest = Message<"sentinel.daemon.v1.HeartbeatNowRequest"> & {
};
```

### HeartbeatNowRequestSchema

Describes the message sentinel.daemon.v1.HeartbeatNowRequest. Use `create(HeartbeatNowRequestSchema)` to create a new message.

```typescript
const HeartbeatNowRequestSchema: GenMessage<Message<"sentinel.daemon.v1.HeartbeatNowRequest">>;
```

### HeartbeatNowResponse

```typescript
type HeartbeatNowResponse = Message<"sentinel.daemon.v1.HeartbeatNowResponse"> & {
};
```

### HeartbeatNowResponseSchema

Describes the message sentinel.daemon.v1.HeartbeatNowResponse. Use `create(HeartbeatNowResponseSchema)` to create a new message.

```typescript
const HeartbeatNowResponseSchema: GenMessage<Message<"sentinel.daemon.v1.HeartbeatNowResponse">>;
```

### InstanceNotFoundError

There is no such daemon on this computer.

```typescript
class InstanceNotFoundError extends Error {
  override readonly name: "InstanceNotFoundError";
  constructor(tag: Tag, available: readonly Tag[], options?: ErrorOptions);
}
```

### InvalidTagError

The text names no daemon.

```typescript
class InvalidTagError extends Error {
  override readonly name: "InvalidTagError";
  constructor(text: string, options?: ErrorOptions);
}
```

### IssuedTicket

```typescript
type IssuedTicket = Message<"sentinel.daemon.v1.IssuedTicket"> & {
  /**
   * @generated from field: string hash = 1;
   */
  hash: string;

  /**
   * @generated from field: string subscription = 2;
   */
  subscription: string;

  /**
   * @generated from field: string user = 3;
   */
  user: string;

  /**
   * @generated from field: string node = 4;
   */
  node: string;

  /**
   * @generated from field: int64 issued_at = 5;
   */
  issuedAt: bigint;

  /**
   * @generated from field: int64 expires_at = 6;
   */
  expiresAt: bigint;

  /**
   * @generated from field: uint64 data_cap_bytes = 7;
   */
  dataCapBytes: bigint;
};
```

### IssuedTicketSchema

Describes the message sentinel.daemon.v1.IssuedTicket. Use `create(IssuedTicketSchema)` to create a new message.

```typescript
const IssuedTicketSchema: GenMessage<IssuedTicket>;
```

### KeepNowRequest

```typescript
type KeepNowRequest = Message<"sentinel.daemon.v1.KeepNowRequest"> & {
};
```

### KeepNowRequestSchema

Describes the message sentinel.daemon.v1.KeepNowRequest. Use `create(KeepNowRequestSchema)` to create a new message.

```typescript
const KeepNowRequestSchema: GenMessage<Message<"sentinel.daemon.v1.KeepNowRequest">>;
```

### KeepNowResponse

```typescript
type KeepNowResponse = Message<"sentinel.daemon.v1.KeepNowResponse"> & {
};
```

### KeepNowResponseSchema

Describes the message sentinel.daemon.v1.KeepNowResponse. Use `create(KeepNowResponseSchema)` to create a new message.

```typescript
const KeepNowResponseSchema: GenMessage<Message<"sentinel.daemon.v1.KeepNowResponse">>;
```

### Lease

```typescript
type Lease = Message<"sentinel.daemon.v1.Lease"> & {
  /**
   * @generated from field: string address = 1;
   */
  address: string;

  /**
   * @generated from field: string node = 2;
   */
  node: string;

  /**
   * @generated from field: uint32 mode = 3;
   */
  mode: number;

  /**
   * @generated from field: uint64 escrow = 4;
   */
  escrow: bigint;

  /**
   * @generated from field: uint64 cumulative = 5;
   */
  cumulative: bigint;

  /**
   * @generated from field: int64 opened_at = 6;
   */
  openedAt: bigint;

  /**
   * @generated from field: string status = 7;
   */
  status: string;

  /**
   * @generated from field: bool healthy = 8;
   */
  healthy: boolean;
};
```

### LeaseSchema

Describes the message sentinel.daemon.v1.Lease. Use `create(LeaseSchema)` to create a new message.

```typescript
const LeaseSchema: GenMessage<Lease>;
```

### ListChannelsRequest

```typescript
type ListChannelsRequest = Message<"sentinel.daemon.v1.ListChannelsRequest"> & {
};
```

### ListChannelsRequestSchema

Describes the message sentinel.daemon.v1.ListChannelsRequest. Use `create(ListChannelsRequestSchema)` to create a new message.

```typescript
const ListChannelsRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListChannelsRequest">>;
```

### ListChannelsResponse

```typescript
type ListChannelsResponse = Message<"sentinel.daemon.v1.ListChannelsResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.Channel channels = 1;
   */
  channels: Channel[];
};
```

### ListChannelsResponseSchema

Describes the message sentinel.daemon.v1.ListChannelsResponse. Use `create(ListChannelsResponseSchema)` to create a new message.

```typescript
const ListChannelsResponseSchema: GenMessage<ListChannelsResponse>;
```

### ListIssuedTicketsRequest

```typescript
type ListIssuedTicketsRequest = Message<"sentinel.daemon.v1.ListIssuedTicketsRequest"> & {
};
```

### ListIssuedTicketsRequestSchema

Describes the message sentinel.daemon.v1.ListIssuedTicketsRequest. Use `create(ListIssuedTicketsRequestSchema)` to create a new message.

```typescript
const ListIssuedTicketsRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListIssuedTicketsRequest">>;
```

### ListIssuedTicketsResponse

```typescript
type ListIssuedTicketsResponse = Message<"sentinel.daemon.v1.ListIssuedTicketsResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.IssuedTicket tickets = 1;
   */
  tickets: IssuedTicket[];
};
```

### ListIssuedTicketsResponseSchema

Describes the message sentinel.daemon.v1.ListIssuedTicketsResponse. Use `create(ListIssuedTicketsResponseSchema)` to create a new message.

```typescript
const ListIssuedTicketsResponseSchema: GenMessage<ListIssuedTicketsResponse>;
```

### ListLeasesRequest

```typescript
type ListLeasesRequest = Message<"sentinel.daemon.v1.ListLeasesRequest"> & {
};
```

### ListLeasesRequestSchema

Describes the message sentinel.daemon.v1.ListLeasesRequest. Use `create(ListLeasesRequestSchema)` to create a new message.

```typescript
const ListLeasesRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListLeasesRequest">>;
```

### ListLeasesResponse

```typescript
type ListLeasesResponse = Message<"sentinel.daemon.v1.ListLeasesResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.Lease leases = 1;
   */
  leases: Lease[];
};
```

### ListLeasesResponseSchema

Describes the message sentinel.daemon.v1.ListLeasesResponse. Use `create(ListLeasesResponseSchema)` to create a new message.

```typescript
const ListLeasesResponseSchema: GenMessage<ListLeasesResponse>;
```

### ListNodeSessionsRequest

```typescript
type ListNodeSessionsRequest = Message<"sentinel.daemon.v1.ListNodeSessionsRequest"> & {
};
```

### ListNodeSessionsRequestSchema

Describes the message sentinel.daemon.v1.ListNodeSessionsRequest. Use `create(ListNodeSessionsRequestSchema)` to create a new message.

```typescript
const ListNodeSessionsRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListNodeSessionsRequest">>;
```

### ListNodeSessionsResponse

```typescript
type ListNodeSessionsResponse = Message<"sentinel.daemon.v1.ListNodeSessionsResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.NodeSession sessions = 1;
   */
  sessions: NodeSession[];
};
```

### ListNodeSessionsResponseSchema

Describes the message sentinel.daemon.v1.ListNodeSessionsResponse. Use `create(ListNodeSessionsResponseSchema)` to create a new message.

```typescript
const ListNodeSessionsResponseSchema: GenMessage<ListNodeSessionsResponse>;
```

### ListPositionsRequest

```typescript
type ListPositionsRequest = Message<"sentinel.daemon.v1.ListPositionsRequest"> & {
};
```

### ListPositionsRequestSchema

Describes the message sentinel.daemon.v1.ListPositionsRequest. Use `create(ListPositionsRequestSchema)` to create a new message.

```typescript
const ListPositionsRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListPositionsRequest">>;
```

### ListPositionsResponse

```typescript
type ListPositionsResponse = Message<"sentinel.daemon.v1.ListPositionsResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.Position positions = 1;
   */
  positions: Position[];
};
```

### ListPositionsResponseSchema

Describes the message sentinel.daemon.v1.ListPositionsResponse. Use `create(ListPositionsResponseSchema)` to create a new message.

```typescript
const ListPositionsResponseSchema: GenMessage<ListPositionsResponse>;
```

### ListRedemptionsRequest

```typescript
type ListRedemptionsRequest = Message<"sentinel.daemon.v1.ListRedemptionsRequest"> & {
};
```

### ListRedemptionsRequestSchema

Describes the message sentinel.daemon.v1.ListRedemptionsRequest. Use `create(ListRedemptionsRequestSchema)` to create a new message.

```typescript
const ListRedemptionsRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListRedemptionsRequest">>;
```

### ListRedemptionsResponse

```typescript
type ListRedemptionsResponse = Message<"sentinel.daemon.v1.ListRedemptionsResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.Redemption redemptions = 1;
   */
  redemptions: Redemption[];
};
```

### ListRedemptionsResponseSchema

Describes the message sentinel.daemon.v1.ListRedemptionsResponse. Use `create(ListRedemptionsResponseSchema)` to create a new message.

```typescript
const ListRedemptionsResponseSchema: GenMessage<ListRedemptionsResponse>;
```

### ListRosterNodesRequest

```typescript
type ListRosterNodesRequest = Message<"sentinel.daemon.v1.ListRosterNodesRequest"> & {
};
```

### ListRosterNodesRequestSchema

Describes the message sentinel.daemon.v1.ListRosterNodesRequest. Use `create(ListRosterNodesRequestSchema)` to create a new message.

```typescript
const ListRosterNodesRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListRosterNodesRequest">>;
```

### ListRosterNodesResponse

```typescript
type ListRosterNodesResponse = Message<"sentinel.daemon.v1.ListRosterNodesResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.RosterNode nodes = 1;
   */
  nodes: RosterNode[];
};
```

### ListRosterNodesResponseSchema

Describes the message sentinel.daemon.v1.ListRosterNodesResponse. Use `create(ListRosterNodesResponseSchema)` to create a new message.

```typescript
const ListRosterNodesResponseSchema: GenMessage<ListRosterNodesResponse>;
```

### ListSessionsRequest

```typescript
type ListSessionsRequest = Message<"sentinel.daemon.v1.ListSessionsRequest"> & {
};
```

### ListSessionsRequestSchema

Describes the message sentinel.daemon.v1.ListSessionsRequest. Use `create(ListSessionsRequestSchema)` to create a new message.

```typescript
const ListSessionsRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListSessionsRequest">>;
```

### ListSessionsResponse

```typescript
type ListSessionsResponse = Message<"sentinel.daemon.v1.ListSessionsResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.Session sessions = 1;
   */
  sessions: Session[];
};
```

### ListSessionsResponseSchema

Describes the message sentinel.daemon.v1.ListSessionsResponse. Use `create(ListSessionsResponseSchema)` to create a new message.

```typescript
const ListSessionsResponseSchema: GenMessage<ListSessionsResponse>;
```

### ListTicketsRequest

```typescript
type ListTicketsRequest = Message<"sentinel.daemon.v1.ListTicketsRequest"> & {
};
```

### ListTicketsRequestSchema

Describes the message sentinel.daemon.v1.ListTicketsRequest. Use `create(ListTicketsRequestSchema)` to create a new message.

```typescript
const ListTicketsRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ListTicketsRequest">>;
```

### ListTicketsResponse

```typescript
type ListTicketsResponse = Message<"sentinel.daemon.v1.ListTicketsResponse"> & {
  /**
   * @generated from field: repeated sentinel.daemon.v1.Ticket tickets = 1;
   */
  tickets: Ticket[];
};
```

### ListTicketsResponseSchema

Describes the message sentinel.daemon.v1.ListTicketsResponse. Use `create(ListTicketsResponseSchema)` to create a new message.

```typescript
const ListTicketsResponseSchema: GenMessage<ListTicketsResponse>;
```

### NewChannel

```typescript
type NewChannel = Message<"sentinel.daemon.v1.NewChannel"> & {
  /**
   * @generated from field: uint32 mode = 1;
   */
  mode: number;

  /**
   * @generated from field: uint64 escrow = 2;
   */
  escrow: bigint;
};
```

### NewChannelSchema

Describes the message sentinel.daemon.v1.NewChannel. Use `create(NewChannelSchema)` to create a new message.

```typescript
const NewChannelSchema: GenMessage<NewChannel>;
```

### NodeInfo

```typescript
type NodeInfo = Message<"sentinel.daemon.v1.NodeInfo"> & {
  /**
   * @generated from field: string address = 1;
   */
  address: string;

  /**
   * @generated from field: string id = 2;
   */
  id: string;

  /**
   * @generated from field: string owner = 3;
   */
  owner: string;

  /**
   * @generated from field: string operator = 4;
   */
  operator: string;

  /**
   * @generated from field: string status = 5;
   */
  status: string;

  /**
   * @generated from field: int64 listed_at = 6;
   */
  listedAt: bigint;

  /**
   * @generated from field: bool live = 7;
   */
  live: boolean;

  /**
   * @generated from field: string service = 8;
   */
  service: string;

  /**
   * @generated from field: uint32 peers = 9;
   */
  peers: number;

  /**
   * @generated from field: sentinel.daemon.v1.Prices prices = 10;
   */
  prices?: Prices | undefined;
};
```

### NodeInfoSchema

Describes the message sentinel.daemon.v1.NodeInfo. Use `create(NodeInfoSchema)` to create a new message.

```typescript
const NodeInfoSchema: GenMessage<NodeInfo>;
```

### NodeService

```typescript
const NodeService: GenService<{ getNodeInfo: { methodKind: "unary"; input: typeof GetNodeInfoRequestSchema; output: typeof GetNodeInfoResponseSchema; }; listNodeSessions: { methodKind: "unary"; input: typeof ListNodeSessionsRequestSchema; output: typeof ListNodeSessionsResponseSchema; }; getNodeSession: { methodKind: "unary"; input: typeof GetNodeSessionRequestSchema; output: typeof GetNodeSessionResponseSchema; }; closeNodeSession: { methodKind: "unary"; input: typeof CloseNodeSessionRequestSchema; output: typeof CloseNodeSessionResponseSchema; }; listPositions: { methodKind: "unary"; input: typeof ListPositionsRequestSchema; output: typeof ListPositionsResponseSchema; }; listRedemptions: { methodKind: "unary"; input: typeof ListRedemptionsRequestSchema; output: typeof ListRedemptionsResponseSchema; }; redeemNow: { methodKind: "unary"; input: typeof RedeemNowRequestSchema; output: typeof RedeemNowResponseSchema; }; heartbeatNow: { methodKind: "unary"; input: typeof HeartbeatNowRequestSchema; output: typeof HeartbeatNowResponseSchema; }; syncConfigNow: { methodKind: "unary"; input: typeof SyncConfigNowRequestSchema; output: typeof SyncConfigNowResponseSchema; }; }>;
```

### NodeSession

```typescript
type NodeSession = Message<"sentinel.daemon.v1.NodeSession"> & {
  /**
   * @generated from field: string id = 1;
   */
  id: string;

  /**
   * @generated from field: string credential = 2;
   */
  credential: string;

  /**
   * @generated from field: string subject = 3;
   */
  subject: string;

  /**
   * @generated from field: string peer_id = 4;
   */
  peerId: string;

  /**
   * @generated from field: sentinel.daemon.v1.Usage usage = 5;
   */
  usage?: Usage | undefined;

  /**
   * @generated from field: string status = 6;
   */
  status: string;

  /**
   * @generated from field: int64 created_at = 7;
   */
  createdAt: bigint;

  /**
   * @generated from field: int64 updated_at = 8;
   */
  updatedAt: bigint;
};
```

### NodeSessionSchema

Describes the message sentinel.daemon.v1.NodeSession. Use `create(NodeSessionSchema)` to create a new message.

```typescript
const NodeSessionSchema: GenMessage<NodeSession>;
```

### Position

```typescript
type Position = Message<"sentinel.daemon.v1.Position"> & {
  /**
   * @generated from field: string address = 1;
   */
  address: string;

  /**
   * @generated from field: string kind = 2;
   */
  kind: string;

  /**
   * @generated from field: string owner = 3;
   */
  owner: string;

  /**
   * @generated from field: uint32 mode = 4;
   */
  mode: number;

  /**
   * @generated from field: string status = 5;
   */
  status: string;

  /**
   * @generated from field: uint64 escrow = 6;
   */
  escrow: bigint;

  /**
   * @generated from field: uint64 redeemed = 7;
   */
  redeemed: bigint;

  /**
   * @generated from field: uint64 cumulative = 8;
   */
  cumulative: bigint;

  /**
   * @generated from field: int64 opened_at = 9;
   */
  openedAt: bigint;
};
```

### PositionSchema

Describes the message sentinel.daemon.v1.Position. Use `create(PositionSchema)` to create a new message.

```typescript
const PositionSchema: GenMessage<Position>;
```

### Prices

```typescript
type Prices = Message<"sentinel.daemon.v1.Prices"> & {
  /**
   * @generated from field: uint64 channel_price_per_gb = 1;
   */
  channelPricePerGb: bigint;

  /**
   * @generated from field: uint64 channel_price_per_hour = 2;
   */
  channelPricePerHour: bigint;

  /**
   * @generated from field: uint64 lease_price_per_hour = 3;
   */
  leasePricePerHour: bigint;
};
```

### PricesSchema

Describes the message sentinel.daemon.v1.Prices. Use `create(PricesSchema)` to create a new message.

```typescript
const PricesSchema: GenMessage<Prices>;
```

### ProbeNowRequest

```typescript
type ProbeNowRequest = Message<"sentinel.daemon.v1.ProbeNowRequest"> & {
};
```

### ProbeNowRequestSchema

Describes the message sentinel.daemon.v1.ProbeNowRequest. Use `create(ProbeNowRequestSchema)` to create a new message.

```typescript
const ProbeNowRequestSchema: GenMessage<Message<"sentinel.daemon.v1.ProbeNowRequest">>;
```

### ProbeNowResponse

```typescript
type ProbeNowResponse = Message<"sentinel.daemon.v1.ProbeNowResponse"> & {
};
```

### ProbeNowResponseSchema

Describes the message sentinel.daemon.v1.ProbeNowResponse. Use `create(ProbeNowResponseSchema)` to create a new message.

```typescript
const ProbeNowResponseSchema: GenMessage<Message<"sentinel.daemon.v1.ProbeNowResponse">>;
```

### ProviderInfo

```typescript
type ProviderInfo = Message<"sentinel.daemon.v1.ProviderInfo"> & {
  /**
   * @generated from field: string address = 1;
   */
  address: string;

  /**
   * @generated from field: string id = 2;
   */
  id: string;

  /**
   * @generated from field: string owner = 3;
   */
  owner: string;

  /**
   * @generated from field: string operator = 4;
   */
  operator: string;

  /**
   * @generated from field: string status = 5;
   */
  status: string;

  /**
   * @generated from field: uint32 nodes = 6;
   */
  nodes: number;

  /**
   * @generated from field: uint32 leases = 7;
   */
  leases: number;
};
```

### ProviderInfoSchema

Describes the message sentinel.daemon.v1.ProviderInfo. Use `create(ProviderInfoSchema)` to create a new message.

```typescript
const ProviderInfoSchema: GenMessage<ProviderInfo>;
```

### ProviderService

```typescript
const ProviderService: GenService<{ getProviderInfo: { methodKind: "unary"; input: typeof GetProviderInfoRequestSchema; output: typeof GetProviderInfoResponseSchema; }; listRosterNodes: { methodKind: "unary"; input: typeof ListRosterNodesRequestSchema; output: typeof ListRosterNodesResponseSchema; }; addRosterNodes: { methodKind: "unary"; input: typeof AddRosterNodesRequestSchema; output: typeof AddRosterNodesResponseSchema; }; removeRosterNodes: { methodKind: "unary"; input: typeof RemoveRosterNodesRequestSchema; output: typeof RemoveRosterNodesResponseSchema; }; listLeases: { methodKind: "unary"; input: typeof ListLeasesRequestSchema; output: typeof ListLeasesResponseSchema; }; listIssuedTickets: { methodKind: "unary"; input: typeof ListIssuedTicketsRequestSchema; output: typeof ListIssuedTicketsResponseSchema; }; probeNow: { methodKind: "unary"; input: typeof ProbeNowRequestSchema; output: typeof ProbeNowResponseSchema; }; keepNow: { methodKind: "unary"; input: typeof KeepNowRequestSchema; output: typeof KeepNowResponseSchema; }; }>;
```

### RedeemNowRequest

```typescript
type RedeemNowRequest = Message<"sentinel.daemon.v1.RedeemNowRequest"> & {
};
```

### RedeemNowRequestSchema

Describes the message sentinel.daemon.v1.RedeemNowRequest. Use `create(RedeemNowRequestSchema)` to create a new message.

```typescript
const RedeemNowRequestSchema: GenMessage<Message<"sentinel.daemon.v1.RedeemNowRequest">>;
```

### RedeemNowResponse

```typescript
type RedeemNowResponse = Message<"sentinel.daemon.v1.RedeemNowResponse"> & {
  /**
   * @generated from field: repeated string signatures = 1;
   */
  signatures: string[];
};
```

### RedeemNowResponseSchema

Describes the message sentinel.daemon.v1.RedeemNowResponse. Use `create(RedeemNowResponseSchema)` to create a new message.

```typescript
const RedeemNowResponseSchema: GenMessage<RedeemNowResponse>;
```

### Redemption

```typescript
type Redemption = Message<"sentinel.daemon.v1.Redemption"> & {
  /**
   * @generated from field: string signature = 1;
   */
  signature: string;

  /**
   * @generated from field: string kind = 2;
   */
  kind: string;

  /**
   * @generated from field: repeated string subjects = 3;
   */
  subjects: string[];

  /**
   * @generated from field: string status = 4;
   */
  status: string;

  /**
   * @generated from field: int64 sent_at = 5;
   */
  sentAt: bigint;

  /**
   * @generated from field: int64 confirmed_at = 6;
   */
  confirmedAt: bigint;

  /**
   * @generated from field: string error = 7;
   */
  error: string;
};
```

### RedemptionSchema

Describes the message sentinel.daemon.v1.Redemption. Use `create(RedemptionSchema)` to create a new message.

```typescript
const RedemptionSchema: GenMessage<Redemption>;
```

### RemoveRosterNodesRequest

```typescript
type RemoveRosterNodesRequest = Message<"sentinel.daemon.v1.RemoveRosterNodesRequest"> & {
  /**
   * @generated from field: string plan = 1;
   */
  plan: string;

  /**
   * @generated from field: repeated string nodes = 2;
   */
  nodes: string[];
};
```

### RemoveRosterNodesRequestSchema

Describes the message sentinel.daemon.v1.RemoveRosterNodesRequest. Use `create(RemoveRosterNodesRequestSchema)` to create a new message.

```typescript
const RemoveRosterNodesRequestSchema: GenMessage<RemoveRosterNodesRequest>;
```

### RemoveRosterNodesResponse

```typescript
type RemoveRosterNodesResponse = Message<"sentinel.daemon.v1.RemoveRosterNodesResponse"> & {
};
```

### RemoveRosterNodesResponseSchema

Describes the message sentinel.daemon.v1.RemoveRosterNodesResponse. Use `create(RemoveRosterNodesResponseSchema)` to create a new message.

```typescript
const RemoveRosterNodesResponseSchema: GenMessage<Message<"sentinel.daemon.v1.RemoveRosterNodesResponse">>;
```

### Role

What a daemon does.

```typescript
type Role = 'client' | 'node' | 'provider';
```

### RosterNode

```typescript
type RosterNode = Message<"sentinel.daemon.v1.RosterNode"> & {
  /**
   * @generated from field: string node = 1;
   */
  node: string;

  /**
   * @generated from field: string plan = 2;
   */
  plan: string;

  /**
   * @generated from field: bool live = 3;
   */
  live: boolean;

  /**
   * @generated from field: int64 probed_at = 4;
   */
  probedAt: bigint;

  /**
   * @generated from field: string lease = 5;
   */
  lease: string;
};
```

### RosterNodeSchema

Describes the message sentinel.daemon.v1.RosterNode. Use `create(RosterNodeSchema)` to create a new message.

```typescript
const RosterNodeSchema: GenMessage<RosterNode>;
```

### Session

```typescript
type Session = Message<"sentinel.daemon.v1.Session"> & {
  /**
   * @generated from field: string id = 1;
   */
  id: string;

  /**
   * @generated from field: string node = 2;
   */
  node: string;

  /**
   * @generated from field: string status = 3;
   */
  status: string;

  /**
   * @generated from field: string service = 4;
   */
  service: string;

  /**
   * @generated from field: sentinel.daemon.v1.Usage usage = 5;
   */
  usage?: Usage | undefined;

  /**
   * @generated from field: uint64 spent = 6;
   */
  spent: bigint;

  /**
   * @generated from field: google.protobuf.Timestamp started_at = 7;
   */
  startedAt?: Timestamp | undefined;

  /**
   * @generated from field: google.protobuf.Timestamp ended_at = 8;
   */
  endedAt?: Timestamp | undefined;

  /**
   * @generated from field: string error = 9;
   */
  error: string;

  /**
   * @generated from field: string channel = 10;
   */
  channel: string;

  /**
   * @generated from field: string ticket_hash = 11;
   */
  ticketHash: string;

  /**
   * @generated from field: string proxy_endpoint = 12;
   */
  proxyEndpoint: string;
};
```

### SessionSchema

Describes the message sentinel.daemon.v1.Session. Use `create(SessionSchema)` to create a new message.

```typescript
const SessionSchema: GenMessage<Session>;
```

### StartSessionRequest

```typescript
type StartSessionRequest = Message<"sentinel.daemon.v1.StartSessionRequest"> & {
  /**
   * @generated from field: string node = 1;
   */
  node: string;

  /**
   * @generated from field: sentinel.daemon.v1.Credential credential = 2;
   */
  credential?: Credential | undefined;

  /**
   * @generated from field: sentinel.daemon.v1.Terms terms = 3;
   */
  terms?: Terms | undefined;
};
```

### StartSessionRequestSchema

Describes the message sentinel.daemon.v1.StartSessionRequest. Use `create(StartSessionRequestSchema)` to create a new message.

```typescript
const StartSessionRequestSchema: GenMessage<StartSessionRequest>;
```

### StartSessionResponse

```typescript
type StartSessionResponse = Message<"sentinel.daemon.v1.StartSessionResponse"> & {
  /**
   * @generated from field: sentinel.daemon.v1.Session session = 1;
   */
  session?: Session | undefined;
};
```

### StartSessionResponseSchema

Describes the message sentinel.daemon.v1.StartSessionResponse. Use `create(StartSessionResponseSchema)` to create a new message.

```typescript
const StartSessionResponseSchema: GenMessage<StartSessionResponse>;
```

### StopSessionRequest

```typescript
type StopSessionRequest = Message<"sentinel.daemon.v1.StopSessionRequest"> & {
  /**
   * @generated from field: string id = 1;
   */
  id: string;
};
```

### StopSessionRequestSchema

Describes the message sentinel.daemon.v1.StopSessionRequest. Use `create(StopSessionRequestSchema)` to create a new message.

```typescript
const StopSessionRequestSchema: GenMessage<StopSessionRequest>;
```

### StopSessionResponse

```typescript
type StopSessionResponse = Message<"sentinel.daemon.v1.StopSessionResponse"> & {
  /**
   * @generated from field: sentinel.daemon.v1.Session session = 1;
   */
  session?: Session | undefined;

  /**
   * @generated from field: bool kill_switch_released = 2;
   */
  killSwitchReleased: boolean;

  /**
   * @generated from field: bool dns_revert_failed = 3;
   */
  dnsRevertFailed: boolean;
};
```

### StopSessionResponseSchema

Describes the message sentinel.daemon.v1.StopSessionResponse. Use `create(StopSessionResponseSchema)` to create a new message.

```typescript
const StopSessionResponseSchema: GenMessage<StopSessionResponse>;
```

### SyncConfigNowRequest

```typescript
type SyncConfigNowRequest = Message<"sentinel.daemon.v1.SyncConfigNowRequest"> & {
};
```

### SyncConfigNowRequestSchema

Describes the message sentinel.daemon.v1.SyncConfigNowRequest. Use `create(SyncConfigNowRequestSchema)` to create a new message.

```typescript
const SyncConfigNowRequestSchema: GenMessage<Message<"sentinel.daemon.v1.SyncConfigNowRequest">>;
```

### SyncConfigNowResponse

```typescript
type SyncConfigNowResponse = Message<"sentinel.daemon.v1.SyncConfigNowResponse"> & {
};
```

### SyncConfigNowResponseSchema

Describes the message sentinel.daemon.v1.SyncConfigNowResponse. Use `create(SyncConfigNowResponseSchema)` to create a new message.

```typescript
const SyncConfigNowResponseSchema: GenMessage<Message<"sentinel.daemon.v1.SyncConfigNowResponse">>;
```

### Tag

Names a daemon on this computer: the first letter of its role and a number, for example `c0`.

```typescript
type Tag = `${'c' | 'n' | 'p'}${number}`;
```

### Terms

```typescript
type Terms = Message<"sentinel.daemon.v1.Terms"> & {
  /**
   * @generated from field: uint32 basis = 1;
   */
  basis: number;

  /**
   * @generated from field: uint64 price = 2;
   */
  price: bigint;

  /**
   * @generated from field: uint64 prepay = 3;
   */
  prepay: bigint;
};
```

### TermsSchema

Describes the message sentinel.daemon.v1.Terms. Use `create(TermsSchema)` to create a new message.

```typescript
const TermsSchema: GenMessage<Terms>;
```

### Ticket

```typescript
type Ticket = Message<"sentinel.daemon.v1.Ticket"> & {
  /**
   * @generated from field: string hash = 1;
   */
  hash: string;

  /**
   * @generated from field: string provider = 2;
   */
  provider: string;

  /**
   * @generated from field: string node = 3;
   */
  node: string;

  /**
   * @generated from field: string subscription = 4;
   */
  subscription: string;

  /**
   * @generated from field: int64 expires_at = 5;
   */
  expiresAt: bigint;

  /**
   * @generated from field: uint64 data_cap_bytes = 6;
   */
  dataCapBytes: bigint;
};
```

### TicketRequest

```typescript
type TicketRequest = Message<"sentinel.daemon.v1.TicketRequest"> & {
  /**
   * @generated from field: string provider = 1;
   */
  provider: string;

  /**
   * @generated from field: string subscription = 2;
   */
  subscription: string;
};
```

### TicketRequestSchema

Describes the message sentinel.daemon.v1.TicketRequest. Use `create(TicketRequestSchema)` to create a new message.

```typescript
const TicketRequestSchema: GenMessage<TicketRequest>;
```

### TicketSchema

Describes the message sentinel.daemon.v1.Ticket. Use `create(TicketSchema)` to create a new message.

```typescript
const TicketSchema: GenMessage<Ticket>;
```

### Usage

```typescript
type Usage = Message<"sentinel.daemon.v1.Usage"> & {
  /**
   * @generated from field: uint64 rx_bytes = 1;
   */
  rxBytes: bigint;

  /**
   * @generated from field: uint64 tx_bytes = 2;
   */
  txBytes: bigint;

  /**
   * @generated from field: uint64 seconds = 3;
   */
  seconds: bigint;
};
```

### UsageSchema

Describes the message sentinel.daemon.v1.Usage. Use `create(UsageSchema)` to create a new message.

```typescript
const UsageSchema: GenMessage<Usage>;
```

### Version

```typescript
type Version = Message<"sentinel.daemon.v1.Version"> & {
  /**
   * @generated from field: string commit = 1;
   */
  commit: string;

  /**
   * @generated from field: string tag = 2;
   */
  tag: string;

  /**
   * @generated from field: string network = 3;
   */
  network: string;

  /**
   * @generated from field: string program_id = 4;
   */
  programId: string;

  /**
   * @generated from field: string mint = 5;
   */
  mint: string;
};
```

### VersionSchema

Describes the message sentinel.daemon.v1.Version. Use `create(VersionSchema)` to create a new message.

```typescript
const VersionSchema: GenMessage<Version>;
```

### WatchSessionRequest

```typescript
type WatchSessionRequest = Message<"sentinel.daemon.v1.WatchSessionRequest"> & {
  /**
   * @generated from field: string id = 1;
   */
  id: string;
};
```

### WatchSessionRequestSchema

Describes the message sentinel.daemon.v1.WatchSessionRequest. Use `create(WatchSessionRequestSchema)` to create a new message.

```typescript
const WatchSessionRequestSchema: GenMessage<WatchSessionRequest>;
```

### WatchSessionResponse

```typescript
type WatchSessionResponse = Message<"sentinel.daemon.v1.WatchSessionResponse"> & {
  /**
   * @generated from field: sentinel.daemon.v1.Session session = 1;
   */
  session?: Session | undefined;
};
```

### WatchSessionResponseSchema

Describes the message sentinel.daemon.v1.WatchSessionResponse. Use `create(WatchSessionResponseSchema)` to create a new message.

```typescript
const WatchSessionResponseSchema: GenMessage<WatchSessionResponse>;
```

### connectDaemon

Makes the client for a daemon; see `findEndpoint`. It connects with the first call.

```typescript
function connectDaemon(endpoint: string, options: DaemonOptions = {}): Daemon;
```

### endpointOf

Where the daemon listens: a socket file, or a named pipe on Windows. Newer versions of the daemon listen elsewhere on Linux: `findEndpoint` finds both.

```typescript
function endpointOf(tag: Tag, platform: NodeJS.Platform = process.platform): string;
```

### file_daemon

Describes the file daemon.proto.

```typescript
const file_daemon: import("@bufbuild/protobuf").DescFile;
```

### findEndpoint

Finds where the daemon listens. On Linux, newer versions of the daemon have their socket in `/run`: that one is taken when it is there. Otherwise it is the place of `endpointOf`, also for a daemon that is set up and does not run. On other systems it is always that place, and nothing is looked for.  To be found is not to answer: a daemon that has ended may leave its socket behind. Look again after the daemon was started or updated, because it may listen elsewhere then.

```typescript
function findEndpoint(tag: Tag, options: FindOptions = {}): Promise<string>;
```

### listInstances

The daemons that are set up on this computer.

```typescript
function listInstances(root = stateRoot()): Promise<readonly Tag[]>;
```

### parseTag

Reads the tag of a daemon on this computer.

```typescript
function parseTag(text: string): Tag;
```

### roleOf

Tells what a daemon does from its tag.

```typescript
function roleOf(tag: Tag): Role;
```

### stateRoot

The folder that holds the folders of all daemons.

```typescript
function stateRoot(platform: NodeJS.Platform = process.platform): string;
```

## sentinel-solana-js-sdk/distributor

359 names, generated:

`BitmapSeeds` `CLAIM_BITMAP_DISCRIMINATOR` `CLAIM_DISCRIMINATOR` `CLOSE_BITMAP_DISCRIMINATOR` `CONFIG_DISCRIMINATOR` `ClaimAsyncInput` `ClaimBitmap` `ClaimBitmapArgs` `ClaimInput` `ClaimInstruction` `ClaimInstructionData` `ClaimInstructionDataArgs` `CloseBitmapAsyncInput` `CloseBitmapInput` `CloseBitmapInstruction` `CloseBitmapInstructionData` `CloseBitmapInstructionDataArgs` `Config` `ConfigArgs` `DISTRIBUTOR_ERROR__ARITHMETIC_OVERFLOW` `DISTRIBUTOR_ERROR__BITMAP_COUNT_MISMATCH` `DISTRIBUTOR_ERROR__BITMAP_SIZE_MISMATCH` `DISTRIBUTOR_ERROR__BUFFER_ALREADY_FINALIZED` `DISTRIBUTOR_ERROR__BUFFER_DIGEST_MISMATCH` `DISTRIBUTOR_ERROR__BUFFER_NOT_FINALIZED` `DISTRIBUTOR_ERROR__BUFFER_OUT_OF_RANGE` `DISTRIBUTOR_ERROR__BUFFER_SEEDS_MISMATCH` `DISTRIBUTOR_ERROR__BUFFER_TOO_LARGE` `DISTRIBUTOR_ERROR__CHUNK_OUT_OF_RANGE` `DISTRIBUTOR_ERROR__CONFIG_ALREADY_FINALIZED` `DISTRIBUTOR_ERROR__CONFIG_NOT_FINALIZED` `DISTRIBUTOR_ERROR__IDENTITY_MISMATCH` `DISTRIBUTOR_ERROR__INVALID_BECH32_ADDRESS` `DISTRIBUTOR_ERROR__INVALID_BENEFICIARY` `DISTRIBUTOR_ERROR__INVALID_MINT` `DISTRIBUTOR_ERROR__INVALID_PROOF` `DISTRIBUTOR_ERROR__INVALID_SCHEDULE` `DISTRIBUTOR_ERROR__INVALID_SCHEDULE_BYTES` `DISTRIBUTOR_ERROR__INVALID_SIGNATURE` `DISTRIBUTOR_ERROR__INVALID_STORED_SCHEDULE` `DISTRIBUTOR_ERROR__INVALID_TREASURY` `DISTRIBUTOR_ERROR__LEAF_ALREADY_CLAIMED` `DISTRIBUTOR_ERROR__LEAF_INDEX_OUT_OF_RANGE` `DISTRIBUTOR_ERROR__MINT_DECIMALS_MISMATCH` `DISTRIBUTOR_ERROR__MINT_EXTENSION_FORBIDDEN` `DISTRIBUTOR_ERROR__MINT_NOT_SEALED` `DISTRIBUTOR_ERROR__MISSING_SCHEDULE` `DISTRIBUTOR_ERROR__ROOTS_COMMITMENT_MISMATCH` `DISTRIBUTOR_ERROR__SCHEDULE_HASH_MISMATCH` `DISTRIBUTOR_ERROR__SHARD_ID_MISMATCH` `DISTRIBUTOR_ERROR__SHARD_ID_OUT_OF_RANGE` `DISTRIBUTOR_ERROR__SHARD_LEAF_COUNT_TOO_LARGE` `DISTRIBUTOR_ERROR__SUPPLY_MISMATCH` `DISTRIBUTOR_ERROR__TOKEN_PROGRAM_MISMATCH` `DISTRIBUTOR_ERROR__UNAUTHORIZED` `DISTRIBUTOR_ERROR__UNEXPECTED_SCHEDULE` `DISTRIBUTOR_ERROR__VAULT_BALANCE_MISMATCH` `DISTRIBUTOR_ERROR__VAULT_EXCESS_ZERO` `DISTRIBUTOR_ERROR__VAULT_NOT_CLEAN` `DISTRIBUTOR_ERROR__WITHDRAWABLE_ZERO` `DISTRIBUTOR_PROGRAM_ADDRESS` `DistributorAccount` `DistributorError` `DistributorEvent` `DistributorInstruction` `DistributorPlugin` `DistributorPluginAccounts` `DistributorPluginInstructions` `DistributorPluginPdas` `DistributorPluginRequirements` `FINALIZE_GENESIS_DISCRIMINATOR` `FinalizeGenesisAsyncInput` `FinalizeGenesisInput` `FinalizeGenesisInstruction` `FinalizeGenesisInstructionData` `FinalizeGenesisInstructionDataArgs` `INITIALIZE_BITMAP_DISCRIMINATOR` `INITIALIZE_CONFIG_DISCRIMINATOR` `INITIALIZE_ROOTS_DISCRIMINATOR` `InitializeBitmapAsyncInput` `InitializeBitmapInput` `InitializeBitmapInstruction` `InitializeBitmapInstructionData` `InitializeBitmapInstructionDataArgs` `InitializeConfigAsyncInput` `InitializeConfigInput` `InitializeConfigInstruction` `InitializeConfigInstructionData` `InitializeConfigInstructionDataArgs` `InitializeRootsAsyncInput` `InitializeRootsInput` `InitializeRootsInstruction` `InitializeRootsInstructionData` `InitializeRootsInstructionDataArgs` `LEAF_CLAIMED_EVENT_DISCRIMINATOR` `LeafClaimedEvent` `LeafClaimedEventArgs` `ParsedClaimInstruction` `ParsedCloseBitmapInstruction` `ParsedDistributorEvent` `ParsedDistributorInstruction` `ParsedFinalizeGenesisInstruction` `ParsedInitializeBitmapInstruction` `ParsedInitializeConfigInstruction` `ParsedInitializeRootsInstruction` `ParsedSetTotalClaimableInstruction` `ParsedStageAbandonInstruction` `ParsedStageFinalizeInstruction` `ParsedStageInitInstruction` `ParsedStageWriteInstruction` `ParsedSweepVaultExcessInstruction` `ParsedWithdrawVestedInstruction` `ParsedWriteRootsChunkInstruction` `Period` `PeriodArgs` `ROOTS_DISCRIMINATOR` `Roots` `RootsArgs` `SCHEDULE_BUFFER_DISCRIMINATOR` `SET_TOTAL_CLAIMABLE_DISCRIMINATOR` `STAGE_ABANDON_DISCRIMINATOR` `STAGE_FINALIZE_DISCRIMINATOR` `STAGE_INIT_DISCRIMINATOR` `STAGE_WRITE_DISCRIMINATOR` `SWEEP_VAULT_EXCESS_DISCRIMINATOR` `Schedule` `ScheduleArgs` `ScheduleBuffer` `ScheduleBufferArgs` `ScheduleBufferSeeds` `ScheduleKind` `ScheduleKindArgs` `SetTotalClaimableAsyncInput` `SetTotalClaimableInput` `SetTotalClaimableInstruction` `SetTotalClaimableInstructionData` `SetTotalClaimableInstructionDataArgs` `StageAbandonAsyncInput` `StageAbandonInput` `StageAbandonInstruction` `StageAbandonInstructionData` `StageAbandonInstructionDataArgs` `StageFinalizeAsyncInput` `StageFinalizeInput` `StageFinalizeInstruction` `StageFinalizeInstructionData` `StageFinalizeInstructionDataArgs` `StageInitAsyncInput` `StageInitInput` `StageInitInstruction` `StageInitInstructionData` `StageInitInstructionDataArgs` `StageWriteAsyncInput` `StageWriteInput` `StageWriteInstruction` `StageWriteInstructionData` `StageWriteInstructionDataArgs` `SweepVaultExcessAsyncInput` `SweepVaultExcessInput` `SweepVaultExcessInstruction` `SweepVaultExcessInstructionData` `SweepVaultExcessInstructionDataArgs` `VESTED_WITHDRAWN_EVENT_DISCRIMINATOR` `VESTING_STATE_DISCRIMINATOR` `VestedWithdrawnEvent` `VestedWithdrawnEventArgs` `VestingState` `VestingStateArgs` `VestingStateSeeds` `WITHDRAW_VESTED_DISCRIMINATOR` `WRITE_ROOTS_CHUNK_DISCRIMINATOR` `WithdrawVestedAsyncInput` `WithdrawVestedInput` `WithdrawVestedInstruction` `WithdrawVestedInstructionData` `WithdrawVestedInstructionDataArgs` `WriteRootsChunkAsyncInput` `WriteRootsChunkInput` `WriteRootsChunkInstruction` `WriteRootsChunkInstructionData` `WriteRootsChunkInstructionDataArgs` `decodeClaimBitmap` `decodeConfig` `decodeRoots` `decodeScheduleBuffer` `decodeVestingState` `distributorProgram` `fetchAllClaimBitmap` `fetchAllConfig` `fetchAllMaybeClaimBitmap` `fetchAllMaybeConfig` `fetchAllMaybeRoots` `fetchAllMaybeScheduleBuffer` `fetchAllMaybeVestingState` `fetchAllRoots` `fetchAllScheduleBuffer` `fetchAllVestingState` `fetchClaimBitmap` `fetchConfig` `fetchMaybeClaimBitmap` `fetchMaybeConfig` `fetchMaybeRoots` `fetchMaybeScheduleBuffer` `fetchMaybeVestingState` `fetchRoots` `fetchScheduleBuffer` `fetchVestingState` `findBitmapPda` `findConfigPda` `findRootsPda` `findScheduleBufferPda` `findVaultAuthorityPda` `findVestingStatePda` `getClaimBitmapCodec` `getClaimBitmapDecoder` `getClaimBitmapDiscriminatorBytes` `getClaimBitmapEncoder` `getClaimDiscriminatorBytes` `getClaimInstruction` `getClaimInstructionAsync` `getClaimInstructionDataCodec` `getClaimInstructionDataDecoder` `getClaimInstructionDataEncoder` `getCloseBitmapDiscriminatorBytes` `getCloseBitmapInstruction` `getCloseBitmapInstructionAsync` `getCloseBitmapInstructionDataCodec` `getCloseBitmapInstructionDataDecoder` `getCloseBitmapInstructionDataEncoder` `getConfigCodec` `getConfigDecoder` `getConfigDiscriminatorBytes` `getConfigEncoder` `getConfigSize` `getDistributorErrorMessage` `getFinalizeGenesisDiscriminatorBytes` `getFinalizeGenesisInstruction` `getFinalizeGenesisInstructionAsync` `getFinalizeGenesisInstructionDataCodec` `getFinalizeGenesisInstructionDataDecoder` `getFinalizeGenesisInstructionDataEncoder` `getInitializeBitmapDiscriminatorBytes` `getInitializeBitmapInstruction` `getInitializeBitmapInstructionAsync` `getInitializeBitmapInstructionDataCodec` `getInitializeBitmapInstructionDataDecoder` `getInitializeBitmapInstructionDataEncoder` `getInitializeConfigDiscriminatorBytes` `getInitializeConfigInstruction` `getInitializeConfigInstructionAsync` `getInitializeConfigInstructionDataCodec` `getInitializeConfigInstructionDataDecoder` `getInitializeConfigInstructionDataEncoder` `getInitializeRootsDiscriminatorBytes` `getInitializeRootsInstruction` `getInitializeRootsInstructionAsync` `getInitializeRootsInstructionDataCodec` `getInitializeRootsInstructionDataDecoder` `getInitializeRootsInstructionDataEncoder` `getLeafClaimedEventCodec` `getLeafClaimedEventDecoder` `getLeafClaimedEventDiscriminatorBytes` `getLeafClaimedEventEncoder` `getPeriodCodec` `getPeriodDecoder` `getPeriodEncoder` `getRootsCodec` `getRootsDecoder` `getRootsDiscriminatorBytes` `getRootsEncoder` `getRootsSize` `getScheduleBufferCodec` `getScheduleBufferDecoder` `getScheduleBufferDiscriminatorBytes` `getScheduleBufferEncoder` `getScheduleCodec` `getScheduleDecoder` `getScheduleEncoder` `getScheduleKindCodec` `getScheduleKindDecoder` `getScheduleKindEncoder` `getSetTotalClaimableDiscriminatorBytes` `getSetTotalClaimableInstruction` `getSetTotalClaimableInstructionAsync` `getSetTotalClaimableInstructionDataCodec` `getSetTotalClaimableInstructionDataDecoder` `getSetTotalClaimableInstructionDataEncoder` `getStageAbandonDiscriminatorBytes` `getStageAbandonInstruction` `getStageAbandonInstructionAsync` `getStageAbandonInstructionDataCodec` `getStageAbandonInstructionDataDecoder` `getStageAbandonInstructionDataEncoder` `getStageFinalizeDiscriminatorBytes` `getStageFinalizeInstruction` `getStageFinalizeInstructionAsync` `getStageFinalizeInstructionDataCodec` `getStageFinalizeInstructionDataDecoder` `getStageFinalizeInstructionDataEncoder` `getStageInitDiscriminatorBytes` `getStageInitInstruction` `getStageInitInstructionAsync` `getStageInitInstructionDataCodec` `getStageInitInstructionDataDecoder` `getStageInitInstructionDataEncoder` `getStageWriteDiscriminatorBytes` `getStageWriteInstruction` `getStageWriteInstructionAsync` `getStageWriteInstructionDataCodec` `getStageWriteInstructionDataDecoder` `getStageWriteInstructionDataEncoder` `getSweepVaultExcessDiscriminatorBytes` `getSweepVaultExcessInstruction` `getSweepVaultExcessInstructionAsync` `getSweepVaultExcessInstructionDataCodec` `getSweepVaultExcessInstructionDataDecoder` `getSweepVaultExcessInstructionDataEncoder` `getVestedWithdrawnEventCodec` `getVestedWithdrawnEventDecoder` `getVestedWithdrawnEventDiscriminatorBytes` `getVestedWithdrawnEventEncoder` `getVestingStateCodec` `getVestingStateDecoder` `getVestingStateDiscriminatorBytes` `getVestingStateEncoder` `getWithdrawVestedDiscriminatorBytes` `getWithdrawVestedInstruction` `getWithdrawVestedInstructionAsync` `getWithdrawVestedInstructionDataCodec` `getWithdrawVestedInstructionDataDecoder` `getWithdrawVestedInstructionDataEncoder` `getWriteRootsChunkDiscriminatorBytes` `getWriteRootsChunkInstruction` `getWriteRootsChunkInstructionAsync` `getWriteRootsChunkInstructionDataCodec` `getWriteRootsChunkInstructionDataDecoder` `getWriteRootsChunkInstructionDataEncoder` `identifyDistributorAccount` `identifyDistributorEvent` `identifyDistributorInstruction` `isDistributorError` `parseClaimInstruction` `parseCloseBitmapInstruction` `parseDistributorEvent` `parseDistributorInstruction` `parseFinalizeGenesisInstruction` `parseInitializeBitmapInstruction` `parseInitializeConfigInstruction` `parseInitializeRootsInstruction` `parseLeafClaimedEvent` `parseSetTotalClaimableInstruction` `parseStageAbandonInstruction` `parseStageFinalizeInstruction` `parseStageInitInstruction` `parseStageWriteInstruction` `parseSweepVaultExcessInstruction` `parseVestedWithdrawnEvent` `parseWithdrawVestedInstruction` `parseWriteRootsChunkInstruction`

## sentinel-solana-js-sdk/dvpn

1328 names, generated:

`ACCEPT_AUTHORITY_DISCRIMINATOR` `ALLOWANCE_UNLIMITED` `AUTHORITY_ACCEPTED_EVENT_DISCRIMINATOR` `AUTHORITY_PROPOSED_EVENT_DISCRIMINATOR` `AcceptAuthorityAsyncInput` `AcceptAuthorityInput` `AcceptAuthorityInstruction` `AcceptAuthorityInstructionData` `AcceptAuthorityInstructionDataArgs` `AuthorityAcceptedEvent` `AuthorityAcceptedEventArgs` `AuthorityProposedEvent` `AuthorityProposedEventArgs` `CHANNEL_CLOSED_EVENT_DISCRIMINATOR` `CHANNEL_CLOSE_STARTED_EVENT_DISCRIMINATOR` `CHANNEL_DISCRIMINATOR` `CHANNEL_FUNDED_EVENT_DISCRIMINATOR` `CHANNEL_OPENED_EVENT_DISCRIMINATOR` `CHANNEL_STREAM_REDEEMED_EVENT_DISCRIMINATOR` `CHANNEL_VOUCHER_REDEEMED_EVENT_DISCRIMINATOR` `CLOSE_CHANNEL_DISCRIMINATOR` `CLOSE_GRANT_DISCRIMINATOR` `CLOSE_LEASE_DISCRIMINATOR` `CLOSE_NODE_DISCRIMINATOR` `CLOSE_PLAN_DISCRIMINATOR` `CLOSE_PROVIDER_DISCRIMINATOR` `CLOSE_SUBSCRIPTION_DISCRIMINATOR` `CONFIG_DISCRIMINATOR` `CONFIG_FEES_SWEPT_EVENT_DISCRIMINATOR` `CONFIG_INITIALIZED_EVENT_DISCRIMINATOR` `Channel` `ChannelArgs` `ChannelCloseStartedEvent` `ChannelCloseStartedEventArgs` `ChannelClosedEvent` `ChannelClosedEventArgs` `ChannelFundedEvent` `ChannelFundedEventArgs` `ChannelOpenedEvent` `ChannelOpenedEventArgs` `ChannelSeeds` `ChannelStreamRedeemedEvent` `ChannelStreamRedeemedEventArgs` `ChannelVoucherRedeemedEvent` `ChannelVoucherRedeemedEventArgs` `CloseChannelAsyncInput` `CloseChannelInput` `CloseChannelInstruction` `CloseChannelInstructionData` `CloseChannelInstructionDataArgs` `CloseGrantInput` `CloseGrantInstruction` `CloseGrantInstructionData` `CloseGrantInstructionDataArgs` `CloseLeaseAsyncInput` `CloseLeaseInput` `CloseLeaseInstruction` `CloseLeaseInstructionData` `CloseLeaseInstructionDataArgs` `CloseNodeAsyncInput` `CloseNodeInput` `CloseNodeInstruction` `CloseNodeInstructionData` `CloseNodeInstructionDataArgs` `ClosePlanInput` `ClosePlanInstruction` `ClosePlanInstructionData` `ClosePlanInstructionDataArgs` `CloseProviderAsyncInput` `CloseProviderInput` `CloseProviderInstruction` `CloseProviderInstructionData` `CloseProviderInstructionDataArgs` `CloseSubscriptionInput` `CloseSubscriptionInstruction` `CloseSubscriptionInstructionData` `CloseSubscriptionInstructionDataArgs` `Config` `ConfigArgs` `ConfigFeesSweptEvent` `ConfigFeesSweptEventArgs` `ConfigInitializedEvent` `ConfigInitializedEventArgs` `DELIST_NODE_DISCRIMINATOR` `DELIST_PLAN_DISCRIMINATOR` `DELIST_PROVIDER_DISCRIMINATOR` `DVPN_ERROR__AMOUNT_EXCEEDS_ALLOWANCE` `DVPN_ERROR__ARITHMETIC_OVERFLOW` `DVPN_ERROR__BALANCE_ZERO` `DVPN_ERROR__BATCH_LENGTH_MISMATCH` `DVPN_ERROR__BATCH_NOT_SORTED` `DVPN_ERROR__BOND_BELOW_MINIMUM` `DVPN_ERROR__BOND_PENDING` `DVPN_ERROR__CHANNEL_NOT_CLOSING` `DVPN_ERROR__CHANNEL_NOT_OPEN` `DVPN_ERROR__FEES_ZERO` `DVPN_ERROR__FEE_BPS_OUT_OF_RANGE` `DVPN_ERROR__GRACE_NOT_ELAPSED` `DVPN_ERROR__GRANT_EXPIRED` `DVPN_ERROR__GRANT_TARGET_MISMATCH` `DVPN_ERROR__INSUFFICIENT_REVENUE` `DVPN_ERROR__INVALID_MINT` `DVPN_ERROR__INVALID_RENT_RECIPIENT` `DVPN_ERROR__INVALID_TREASURY` `DVPN_ERROR__INVALID_VOUCHER_SIGNATURE` `DVPN_ERROR__INVALID_VOUCHER_SIGNER` `DVPN_ERROR__LEASE_NOT_CLOSING` `DVPN_ERROR__LEASE_NOT_OPEN` `DVPN_ERROR__MINT_EXTENSION_FORBIDDEN` `DVPN_ERROR__MINT_NOT_SEALED` `DVPN_ERROR__MISSING_PENDING_AUTHORITY` `DVPN_ERROR__MISSING_RENT_RECIPIENT` `DVPN_ERROR__MODE_NOT_STREAM` `DVPN_ERROR__MODE_NOT_VOUCHER` `DVPN_ERROR__NODE_NOT_LISTED` `DVPN_ERROR__NODE_NOT_LIVE` `DVPN_ERROR__NODE_PRICE_CHANGED` `DVPN_ERROR__NODE_REOPENED` `DVPN_ERROR__OPEN_LEASES_REMAIN` `DVPN_ERROR__OPEN_PLANS_REMAIN` `DVPN_ERROR__OPERATION_PAUSED` `DVPN_ERROR__PARAM_OUT_OF_RANGE` `DVPN_ERROR__PERMISSION_NOT_GRANTED` `DVPN_ERROR__PLAN_NOT_DELISTED` `DVPN_ERROR__PLAN_NOT_LISTED` `DVPN_ERROR__PLAN_TERMS_CHANGED` `DVPN_ERROR__PROVIDER_NOT_LISTED` `DVPN_ERROR__REDEEMABLE_ZERO` `DVPN_ERROR__SUBSCRIPTION_NOT_EXPIRED` `DVPN_ERROR__SUBSCRIPTION_PRICE_NOT_ZERO` `DVPN_ERROR__UNAUTHORIZED` `DVPN_ERROR__UNBONDING_NOT_ELAPSED` `DVPN_ERROR__URI_TOO_LONG` `DVPN_ERROR__VAULT_FROZEN` `DVPN_ERROR__VAULT_NOT_ASSOCIATED` `DVPN_ERROR__VAULT_NOT_IMMUTABLE` `DVPN_ERROR__VOUCHER_EXCEEDS_ESCROW` `DVPN_PROGRAM_ADDRESS` `DelistNodeInput` `DelistNodeInstruction` `DelistNodeInstructionData` `DelistNodeInstructionDataArgs` `DelistPlanInput` `DelistPlanInstruction` `DelistPlanInstructionData` `DelistPlanInstructionDataArgs` `DelistProviderInput` `DelistProviderInstruction` `DelistProviderInstructionData` `DelistProviderInstructionDataArgs` `DvpnAccount` `DvpnError` `DvpnEvent` `DvpnInstruction` `DvpnPlugin` `DvpnPluginAccounts` `DvpnPluginInstructions` `DvpnPluginPdas` `DvpnPluginRequirements` `FUND_CHANNELS_DISCRIMINATOR` `FUND_LEASES_DISCRIMINATOR` `FundChannelsAsyncInput` `FundChannelsInput` `FundChannelsInstruction` `FundChannelsInstructionData` `FundChannelsInstructionDataArgs` `FundLeasesAsyncInput` `FundLeasesInput` `FundLeasesInstruction` `FundLeasesInstructionData` `FundLeasesInstructionDataArgs` `GRANT_CLOSED_EVENT_DISCRIMINATOR` `GRANT_DISCRIMINATOR` `GRANT_OPENED_EVENT_DISCRIMINATOR` `GRANT_UPDATED_EVENT_DISCRIMINATOR` `GRANT_USED_EVENT_DISCRIMINATOR` `Grant` `GrantArgs` `GrantClosedEvent` `GrantClosedEventArgs` `GrantOpenedEvent` `GrantOpenedEventArgs` `GrantSeeds` `GrantUpdatedEvent` `GrantUpdatedEventArgs` `GrantUsedEvent` `GrantUsedEventArgs` `INITIALIZE_CONFIG_DISCRIMINATOR` `InitializeConfigAsyncInput` `InitializeConfigInput` `InitializeConfigInstruction` `InitializeConfigInstructionData` `InitializeConfigInstructionDataArgs` `LEASE_CLOSED_EVENT_DISCRIMINATOR` `LEASE_CLOSE_STARTED_EVENT_DISCRIMINATOR` `LEASE_DISCRIMINATOR` `LEASE_FUNDED_EVENT_DISCRIMINATOR` `LEASE_OPENED_EVENT_DISCRIMINATOR` `LEASE_STREAM_REDEEMED_EVENT_DISCRIMINATOR` `LEASE_VOUCHER_REDEEMED_EVENT_DISCRIMINATOR` `LISTING_STATUS_DELISTED` `LISTING_STATUS_LISTED` `LIST_NODE_DISCRIMINATOR` `LIST_PLAN_DISCRIMINATOR` `LIST_PROVIDER_DISCRIMINATOR` `Lease` `LeaseArgs` `LeaseCloseStartedEvent` `LeaseCloseStartedEventArgs` `LeaseClosedEvent` `LeaseClosedEventArgs` `LeaseFundedEvent` `LeaseFundedEventArgs` `LeaseOpenedEvent` `LeaseOpenedEventArgs` `LeaseSeeds` `LeaseStreamRedeemedEvent` `LeaseStreamRedeemedEventArgs` `LeaseVoucherRedeemedEvent` `LeaseVoucherRedeemedEventArgs` `ListNodeInput` `ListNodeInstruction` `ListNodeInstructionData` `ListNodeInstructionDataArgs` `ListPlanInput` `ListPlanInstruction` `ListPlanInstructionData` `ListPlanInstructionDataArgs` `ListProviderInput` `ListProviderInstruction` `ListProviderInstructionData` `ListProviderInstructionDataArgs` `NODE_BOND_WITHDRAWN_EVENT_DISCRIMINATOR` `NODE_CLOSED_EVENT_DISCRIMINATOR` `NODE_DELISTED_EVENT_DISCRIMINATOR` `NODE_DISCRIMINATOR` `NODE_FEES_SWEPT_EVENT_DISCRIMINATOR` `NODE_LISTED_EVENT_DISCRIMINATOR` `NODE_OPENED_EVENT_DISCRIMINATOR` `NODE_REVENUE_WITHDRAWN_EVENT_DISCRIMINATOR` `NODE_UNBONDING_DISCRIMINATOR` `NODE_UPDATED_EVENT_DISCRIMINATOR` `Node` `NodeArgs` `NodeBondWithdrawnEvent` `NodeBondWithdrawnEventArgs` `NodeClosedEvent` `NodeClosedEventArgs` `NodeDelistedEvent` `NodeDelistedEventArgs` `NodeFeesSweptEvent` `NodeFeesSweptEventArgs` `NodeListedEvent` `NodeListedEventArgs` `NodeOpenedEvent` `NodeOpenedEventArgs` `NodePrices` `NodePricesArgs` `NodeRevenueWithdrawnEvent` `NodeRevenueWithdrawnEventArgs` `NodeSeeds` `NodeUnbonding` `NodeUnbondingArgs` `NodeUnbondingSeeds` `NodeUpdatedEvent` `NodeUpdatedEventArgs` `OPEN_CHANNEL_DISCRIMINATOR` `OPEN_GRANT_DISCRIMINATOR` `OPEN_LEASE_DISCRIMINATOR` `OPEN_NODE_DISCRIMINATOR` `OPEN_PLAN_DISCRIMINATOR` `OPEN_PROVIDER_DISCRIMINATOR` `OPEN_SUBSCRIPTION_DISCRIMINATOR` `OpenChannelAsyncInput` `OpenChannelInput` `OpenChannelInstruction` `OpenChannelInstructionData` `OpenChannelInstructionDataArgs` `OpenGrantAsyncInput` `OpenGrantInput` `OpenGrantInstruction` `OpenGrantInstructionData` `OpenGrantInstructionDataArgs` `OpenLeaseAsyncInput` `OpenLeaseInput` `OpenLeaseInstruction` `OpenLeaseInstructionData` `OpenLeaseInstructionDataArgs` `OpenNodeAsyncInput` `OpenNodeInput` `OpenNodeInstruction` `OpenNodeInstructionData` `OpenNodeInstructionDataArgs` `OpenPlanAsyncInput` `OpenPlanInput` `OpenPlanInstruction` `OpenPlanInstructionData` `OpenPlanInstructionDataArgs` `OpenProviderAsyncInput` `OpenProviderInput` `OpenProviderInstruction` `OpenProviderInstructionData` `OpenProviderInstructionDataArgs` `OpenSubscriptionAsyncInput` `OpenSubscriptionInput` `OpenSubscriptionInstruction` `OpenSubscriptionInstructionData` `OpenSubscriptionInstructionDataArgs` `PARAMS_SET_EVENT_DISCRIMINATOR` `PAUSED_MASK_SET_EVENT_DISCRIMINATOR` `PAUSE_CHANNEL_OPENS` `PAUSE_LEASE_OPENS` `PAUSE_MASK` `PAUSE_NODE_OPENS` `PAUSE_PLAN_OPENS` `PAUSE_PROVIDER_OPENS` `PAUSE_SUBSCRIPTION_OPENS` `PERM_ALL` `PERM_CLOSE_CHANNEL` `PERM_CLOSE_FREE_SUBSCRIPTION` `PERM_CLOSE_LEASE` `PERM_CLOSE_NODE` `PERM_CLOSE_PLAN` `PERM_CLOSE_PROVIDER` `PERM_CLOSE_SUBSCRIPTION` `PERM_DELIST_NODE` `PERM_DELIST_PLAN` `PERM_DELIST_PROVIDER` `PERM_FUND_CHANNELS` `PERM_FUND_LEASES` `PERM_LIST_NODE` `PERM_LIST_PLAN` `PERM_LIST_PROVIDER` `PERM_OPEN_CHANNEL` `PERM_OPEN_FREE_SUBSCRIPTION` `PERM_OPEN_LEASE` `PERM_OPEN_NODE` `PERM_OPEN_PLAN` `PERM_OPEN_PROVIDER` `PERM_OPEN_SUBSCRIPTION` `PERM_START_CLOSE_CHANNEL` `PERM_START_CLOSE_LEASE` `PERM_UPDATE_NODE` `PERM_UPDATE_PLAN` `PERM_UPDATE_PROVIDER` `PERM_WITHDRAW_NODE_BOND` `PERM_WITHDRAW_NODE_REVENUE` `PERM_WITHDRAW_PROVIDER_BALANCE` `PERM_WITHDRAW_PROVIDER_BOND` `PERM_WITHDRAW_PROVIDER_REVENUE` `PERM_WITHDRAW_USER_BALANCE` `PLAN_CLOSED_EVENT_DISCRIMINATOR` `PLAN_DELISTED_EVENT_DISCRIMINATOR` `PLAN_DISCRIMINATOR` `PLAN_LISTED_EVENT_DISCRIMINATOR` `PLAN_OPENED_EVENT_DISCRIMINATOR` `PLAN_UPDATED_EVENT_DISCRIMINATOR` `POSITION_MODE_STREAM` `POSITION_MODE_VOUCHER` `POSITION_STATUS_CLOSING` `POSITION_STATUS_OPEN` `PROPOSE_AUTHORITY_DISCRIMINATOR` `PROVIDER_BALANCE_WITHDRAWN_EVENT_DISCRIMINATOR` `PROVIDER_BOND_WITHDRAWN_EVENT_DISCRIMINATOR` `PROVIDER_CLOSED_EVENT_DISCRIMINATOR` `PROVIDER_DELISTED_EVENT_DISCRIMINATOR` `PROVIDER_DISCRIMINATOR` `PROVIDER_FEES_SWEPT_EVENT_DISCRIMINATOR` `PROVIDER_LISTED_EVENT_DISCRIMINATOR` `PROVIDER_OPENED_EVENT_DISCRIMINATOR` `PROVIDER_REVENUE_WITHDRAWN_EVENT_DISCRIMINATOR` `PROVIDER_UNBONDING_DISCRIMINATOR` `PROVIDER_UPDATED_EVENT_DISCRIMINATOR` `ParamsSetEvent` `ParamsSetEventArgs` `ParsedAcceptAuthorityInstruction` `ParsedCloseChannelInstruction` `ParsedCloseGrantInstruction` `ParsedCloseLeaseInstruction` `ParsedCloseNodeInstruction` `ParsedClosePlanInstruction` `ParsedCloseProviderInstruction` `ParsedCloseSubscriptionInstruction` `ParsedDelistNodeInstruction` `ParsedDelistPlanInstruction` `ParsedDelistProviderInstruction` `ParsedDvpnEvent` `ParsedDvpnInstruction` `ParsedFundChannelsInstruction` `ParsedFundLeasesInstruction` `ParsedInitializeConfigInstruction` `ParsedListNodeInstruction` `ParsedListPlanInstruction` `ParsedListProviderInstruction` `ParsedOpenChannelInstruction` `ParsedOpenGrantInstruction` `ParsedOpenLeaseInstruction` `ParsedOpenNodeInstruction` `ParsedOpenPlanInstruction` `ParsedOpenProviderInstruction` `ParsedOpenSubscriptionInstruction` `ParsedProposeAuthorityInstruction` `ParsedRedeemChannelStreamsInstruction` `ParsedRedeemChannelVouchersInstruction` `ParsedRedeemLeaseStreamsInstruction` `ParsedRedeemLeaseVouchersInstruction` `ParsedSetParamsInstruction` `ParsedSetPausedMaskInstruction` `ParsedSetTreasuryInstruction` `ParsedStartCloseChannelInstruction` `ParsedStartCloseLeaseInstruction` `ParsedSweepConfigFeesInstruction` `ParsedSweepNodeFeesInstruction` `ParsedSweepProviderFeesInstruction` `ParsedUpdateGrantInstruction` `ParsedUpdateNodeInstruction` `ParsedUpdatePlanInstruction` `ParsedUpdateProviderInstruction` `ParsedWithdrawNodeBondInstruction` `ParsedWithdrawNodeRevenueInstruction` `ParsedWithdrawProviderBalanceInstruction` `ParsedWithdrawProviderBondInstruction` `ParsedWithdrawProviderRevenueInstruction` `ParsedWithdrawUserBalanceInstruction` `PausedMaskSetEvent` `PausedMaskSetEventArgs` `Plan` `PlanArgs` `PlanClosedEvent` `PlanClosedEventArgs` `PlanDelistedEvent` `PlanDelistedEventArgs` `PlanListedEvent` `PlanListedEventArgs` `PlanOpenedEvent` `PlanOpenedEventArgs` `PlanSeeds` `PlanUpdatedEvent` `PlanUpdatedEventArgs` `PositionTerms` `PositionTermsArgs` `ProposeAuthorityAsyncInput` `ProposeAuthorityInput` `ProposeAuthorityInstruction` `ProposeAuthorityInstructionData` `ProposeAuthorityInstructionDataArgs` `Provider` `ProviderArgs` `ProviderBalanceWithdrawnEvent` `ProviderBalanceWithdrawnEventArgs` `ProviderBondWithdrawnEvent` `ProviderBondWithdrawnEventArgs` `ProviderClosedEvent` `ProviderClosedEventArgs` `ProviderDelistedEvent` `ProviderDelistedEventArgs` `ProviderFeesSweptEvent` `ProviderFeesSweptEventArgs` `ProviderListedEvent` `ProviderListedEventArgs` `ProviderOpenedEvent` `ProviderOpenedEventArgs` `ProviderRevenueWithdrawnEvent` `ProviderRevenueWithdrawnEventArgs` `ProviderSeeds` `ProviderUnbonding` `ProviderUnbondingArgs` `ProviderUnbondingSeeds` `ProviderUpdatedEvent` `ProviderUpdatedEventArgs` `REDEEM_CHANNEL_STREAMS_DISCRIMINATOR` `REDEEM_CHANNEL_VOUCHERS_DISCRIMINATOR` `REDEEM_LEASE_STREAMS_DISCRIMINATOR` `REDEEM_LEASE_VOUCHERS_DISCRIMINATOR` `RedeemChannelStreamsAsyncInput` `RedeemChannelStreamsInput` `RedeemChannelStreamsInstruction` `RedeemChannelStreamsInstructionData` `RedeemChannelStreamsInstructionDataArgs` `RedeemChannelVouchersAsyncInput` `RedeemChannelVouchersInput` `RedeemChannelVouchersInstruction` `RedeemChannelVouchersInstructionData` `RedeemChannelVouchersInstructionDataArgs` `RedeemLeaseStreamsAsyncInput` `RedeemLeaseStreamsInput` `RedeemLeaseStreamsInstruction` `RedeemLeaseStreamsInstructionData` `RedeemLeaseStreamsInstructionDataArgs` `RedeemLeaseVouchersAsyncInput` `RedeemLeaseVouchersInput` `RedeemLeaseVouchersInstruction` `RedeemLeaseVouchersInstructionData` `RedeemLeaseVouchersInstructionDataArgs` `SET_PARAMS_DISCRIMINATOR` `SET_PAUSED_MASK_DISCRIMINATOR` `SET_TREASURY_DISCRIMINATOR` `START_CLOSE_CHANNEL_DISCRIMINATOR` `START_CLOSE_LEASE_DISCRIMINATOR` `SUBSCRIPTION_CLOSED_EVENT_DISCRIMINATOR` `SUBSCRIPTION_CLOSE_REASON_EXPIRED` `SUBSCRIPTION_CLOSE_REASON_GRANTEE` `SUBSCRIPTION_CLOSE_REASON_OWNER` `SUBSCRIPTION_CLOSE_REASON_PROVIDER` `SUBSCRIPTION_DISCRIMINATOR` `SUBSCRIPTION_OPENED_EVENT_DISCRIMINATOR` `SWEEP_CONFIG_FEES_DISCRIMINATOR` `SWEEP_NODE_FEES_DISCRIMINATOR` `SWEEP_PROVIDER_FEES_DISCRIMINATOR` `SetParamsAsyncInput` `SetParamsInput` `SetParamsInstruction` `SetParamsInstructionData` `SetParamsInstructionDataArgs` `SetPausedMaskAsyncInput` `SetPausedMaskInput` `SetPausedMaskInstruction` `SetPausedMaskInstructionData` `SetPausedMaskInstructionDataArgs` `SetTreasuryAsyncInput` `SetTreasuryInput` `SetTreasuryInstruction` `SetTreasuryInstructionData` `SetTreasuryInstructionDataArgs` `StartCloseChannelAsyncInput` `StartCloseChannelInput` `StartCloseChannelInstruction` `StartCloseChannelInstructionData` `StartCloseChannelInstructionDataArgs` `StartCloseLeaseAsyncInput` `StartCloseLeaseInput` `StartCloseLeaseInstruction` `StartCloseLeaseInstructionData` `StartCloseLeaseInstructionDataArgs` `Subscription` `SubscriptionArgs` `SubscriptionClosedEvent` `SubscriptionClosedEventArgs` `SubscriptionOpenedEvent` `SubscriptionOpenedEventArgs` `SubscriptionSeeds` `SweepConfigFeesAsyncInput` `SweepConfigFeesInput` `SweepConfigFeesInstruction` `SweepConfigFeesInstructionData` `SweepConfigFeesInstructionDataArgs` `SweepNodeFeesAsyncInput` `SweepNodeFeesInput` `SweepNodeFeesInstruction` `SweepNodeFeesInstructionData` `SweepNodeFeesInstructionDataArgs` `SweepProviderFeesAsyncInput` `SweepProviderFeesInput` `SweepProviderFeesInstruction` `SweepProviderFeesInstructionData` `SweepProviderFeesInstructionDataArgs` `TREASURY_SET_EVENT_DISCRIMINATOR` `TreasurySetEvent` `TreasurySetEventArgs` `UPDATE_GRANT_DISCRIMINATOR` `UPDATE_NODE_DISCRIMINATOR` `UPDATE_PLAN_DISCRIMINATOR` `UPDATE_PROVIDER_DISCRIMINATOR` `USER_BALANCE_WITHDRAWN_EVENT_DISCRIMINATOR` `USER_CREATED_EVENT_DISCRIMINATOR` `USER_DISCRIMINATOR` `UpdateGrantInput` `UpdateGrantInstruction` `UpdateGrantInstructionData` `UpdateGrantInstructionDataArgs` `UpdateNodeInput` `UpdateNodeInstruction` `UpdateNodeInstructionData` `UpdateNodeInstructionDataArgs` `UpdatePlanInput` `UpdatePlanInstruction` `UpdatePlanInstructionData` `UpdatePlanInstructionDataArgs` `UpdateProviderInput` `UpdateProviderInstruction` `UpdateProviderInstructionData` `UpdateProviderInstructionDataArgs` `User` `UserArgs` `UserBalanceWithdrawnEvent` `UserBalanceWithdrawnEventArgs` `UserCreatedEvent` `UserCreatedEventArgs` `UserSeeds` `Voucher` `VoucherArgs` `WITHDRAW_NODE_BOND_DISCRIMINATOR` `WITHDRAW_NODE_REVENUE_DISCRIMINATOR` `WITHDRAW_PROVIDER_BALANCE_DISCRIMINATOR` `WITHDRAW_PROVIDER_BOND_DISCRIMINATOR` `WITHDRAW_PROVIDER_REVENUE_DISCRIMINATOR` `WITHDRAW_USER_BALANCE_DISCRIMINATOR` `WithdrawNodeBondAsyncInput` `WithdrawNodeBondInput` `WithdrawNodeBondInstruction` `WithdrawNodeBondInstructionData` `WithdrawNodeBondInstructionDataArgs` `WithdrawNodeRevenueAsyncInput` `WithdrawNodeRevenueInput` `WithdrawNodeRevenueInstruction` `WithdrawNodeRevenueInstructionData` `WithdrawNodeRevenueInstructionDataArgs` `WithdrawProviderBalanceAsyncInput` `WithdrawProviderBalanceInput` `WithdrawProviderBalanceInstruction` `WithdrawProviderBalanceInstructionData` `WithdrawProviderBalanceInstructionDataArgs` `WithdrawProviderBondAsyncInput` `WithdrawProviderBondInput` `WithdrawProviderBondInstruction` `WithdrawProviderBondInstructionData` `WithdrawProviderBondInstructionDataArgs` `WithdrawProviderRevenueAsyncInput` `WithdrawProviderRevenueInput` `WithdrawProviderRevenueInstruction` `WithdrawProviderRevenueInstructionData` `WithdrawProviderRevenueInstructionDataArgs` `WithdrawUserBalanceAsyncInput` `WithdrawUserBalanceInput` `WithdrawUserBalanceInstruction` `WithdrawUserBalanceInstructionData` `WithdrawUserBalanceInstructionDataArgs` `decodeChannel` `decodeConfig` `decodeGrant` `decodeLease` `decodeNode` `decodeNodeUnbonding` `decodePlan` `decodeProvider` `decodeProviderUnbonding` `decodeSubscription` `decodeUser` `dvpnProgram` `fetchAllChannel` `fetchAllConfig` `fetchAllGrant` `fetchAllLease` `fetchAllMaybeChannel` `fetchAllMaybeConfig` `fetchAllMaybeGrant` `fetchAllMaybeLease` `fetchAllMaybeNode` `fetchAllMaybeNodeUnbonding` `fetchAllMaybePlan` `fetchAllMaybeProvider` `fetchAllMaybeProviderUnbonding` `fetchAllMaybeSubscription` `fetchAllMaybeUser` `fetchAllNode` `fetchAllNodeUnbonding` `fetchAllPlan` `fetchAllProvider` `fetchAllProviderUnbonding` `fetchAllSubscription` `fetchAllUser` `fetchChannel` `fetchConfig` `fetchGrant` `fetchLease` `fetchMaybeChannel` `fetchMaybeConfig` `fetchMaybeGrant` `fetchMaybeLease` `fetchMaybeNode` `fetchMaybeNodeUnbonding` `fetchMaybePlan` `fetchMaybeProvider` `fetchMaybeProviderUnbonding` `fetchMaybeSubscription` `fetchMaybeUser` `fetchNode` `fetchNodeUnbonding` `fetchPlan` `fetchProvider` `fetchProviderUnbonding` `fetchSubscription` `fetchUser` `findChannelPda` `findConfigPda` `findGrantPda` `findLeasePda` `findNodePda` `findNodeUnbondingPda` `findPlanPda` `findProviderPda` `findProviderUnbondingPda` `findSubscriptionPda` `findUserPda` `getAcceptAuthorityDiscriminatorBytes` `getAcceptAuthorityInstruction` `getAcceptAuthorityInstructionAsync` `getAcceptAuthorityInstructionDataCodec` `getAcceptAuthorityInstructionDataDecoder` `getAcceptAuthorityInstructionDataEncoder` `getAuthorityAcceptedEventCodec` `getAuthorityAcceptedEventDecoder` `getAuthorityAcceptedEventDiscriminatorBytes` `getAuthorityAcceptedEventEncoder` `getAuthorityProposedEventCodec` `getAuthorityProposedEventDecoder` `getAuthorityProposedEventDiscriminatorBytes` `getAuthorityProposedEventEncoder` `getChannelCloseStartedEventCodec` `getChannelCloseStartedEventDecoder` `getChannelCloseStartedEventDiscriminatorBytes` `getChannelCloseStartedEventEncoder` `getChannelClosedEventCodec` `getChannelClosedEventDecoder` `getChannelClosedEventDiscriminatorBytes` `getChannelClosedEventEncoder` `getChannelCodec` `getChannelDecoder` `getChannelDiscriminatorBytes` `getChannelEncoder` `getChannelFundedEventCodec` `getChannelFundedEventDecoder` `getChannelFundedEventDiscriminatorBytes` `getChannelFundedEventEncoder` `getChannelOpenedEventCodec` `getChannelOpenedEventDecoder` `getChannelOpenedEventDiscriminatorBytes` `getChannelOpenedEventEncoder` `getChannelSize` `getChannelStreamRedeemedEventCodec` `getChannelStreamRedeemedEventDecoder` `getChannelStreamRedeemedEventDiscriminatorBytes` `getChannelStreamRedeemedEventEncoder` `getChannelVoucherRedeemedEventCodec` `getChannelVoucherRedeemedEventDecoder` `getChannelVoucherRedeemedEventDiscriminatorBytes` `getChannelVoucherRedeemedEventEncoder` `getCloseChannelDiscriminatorBytes` `getCloseChannelInstruction` `getCloseChannelInstructionAsync` `getCloseChannelInstructionDataCodec` `getCloseChannelInstructionDataDecoder` `getCloseChannelInstructionDataEncoder` `getCloseGrantDiscriminatorBytes` `getCloseGrantInstruction` `getCloseGrantInstructionDataCodec` `getCloseGrantInstructionDataDecoder` `getCloseGrantInstructionDataEncoder` `getCloseLeaseDiscriminatorBytes` `getCloseLeaseInstruction` `getCloseLeaseInstructionAsync` `getCloseLeaseInstructionDataCodec` `getCloseLeaseInstructionDataDecoder` `getCloseLeaseInstructionDataEncoder` `getCloseNodeDiscriminatorBytes` `getCloseNodeInstruction` `getCloseNodeInstructionAsync` `getCloseNodeInstructionDataCodec` `getCloseNodeInstructionDataDecoder` `getCloseNodeInstructionDataEncoder` `getClosePlanDiscriminatorBytes` `getClosePlanInstruction` `getClosePlanInstructionDataCodec` `getClosePlanInstructionDataDecoder` `getClosePlanInstructionDataEncoder` `getCloseProviderDiscriminatorBytes` `getCloseProviderInstruction` `getCloseProviderInstructionAsync` `getCloseProviderInstructionDataCodec` `getCloseProviderInstructionDataDecoder` `getCloseProviderInstructionDataEncoder` `getCloseSubscriptionDiscriminatorBytes` `getCloseSubscriptionInstruction` `getCloseSubscriptionInstructionDataCodec` `getCloseSubscriptionInstructionDataDecoder` `getCloseSubscriptionInstructionDataEncoder` `getConfigCodec` `getConfigDecoder` `getConfigDiscriminatorBytes` `getConfigEncoder` `getConfigFeesSweptEventCodec` `getConfigFeesSweptEventDecoder` `getConfigFeesSweptEventDiscriminatorBytes` `getConfigFeesSweptEventEncoder` `getConfigInitializedEventCodec` `getConfigInitializedEventDecoder` `getConfigInitializedEventDiscriminatorBytes` `getConfigInitializedEventEncoder` `getConfigSize` `getDelistNodeDiscriminatorBytes` `getDelistNodeInstruction` `getDelistNodeInstructionDataCodec` `getDelistNodeInstructionDataDecoder` `getDelistNodeInstructionDataEncoder` `getDelistPlanDiscriminatorBytes` `getDelistPlanInstruction` `getDelistPlanInstructionDataCodec` `getDelistPlanInstructionDataDecoder` `getDelistPlanInstructionDataEncoder` `getDelistProviderDiscriminatorBytes` `getDelistProviderInstruction` `getDelistProviderInstructionDataCodec` `getDelistProviderInstructionDataDecoder` `getDelistProviderInstructionDataEncoder` `getDvpnErrorMessage` `getFundChannelsDiscriminatorBytes` `getFundChannelsInstruction` `getFundChannelsInstructionAsync` `getFundChannelsInstructionDataCodec` `getFundChannelsInstructionDataDecoder` `getFundChannelsInstructionDataEncoder` `getFundLeasesDiscriminatorBytes` `getFundLeasesInstruction` `getFundLeasesInstructionAsync` `getFundLeasesInstructionDataCodec` `getFundLeasesInstructionDataDecoder` `getFundLeasesInstructionDataEncoder` `getGrantClosedEventCodec` `getGrantClosedEventDecoder` `getGrantClosedEventDiscriminatorBytes` `getGrantClosedEventEncoder` `getGrantCodec` `getGrantDecoder` `getGrantDiscriminatorBytes` `getGrantEncoder` `getGrantOpenedEventCodec` `getGrantOpenedEventDecoder` `getGrantOpenedEventDiscriminatorBytes` `getGrantOpenedEventEncoder` `getGrantSize` `getGrantUpdatedEventCodec` `getGrantUpdatedEventDecoder` `getGrantUpdatedEventDiscriminatorBytes` `getGrantUpdatedEventEncoder` `getGrantUsedEventCodec` `getGrantUsedEventDecoder` `getGrantUsedEventDiscriminatorBytes` `getGrantUsedEventEncoder` `getInitializeConfigDiscriminatorBytes` `getInitializeConfigInstruction` `getInitializeConfigInstructionAsync` `getInitializeConfigInstructionDataCodec` `getInitializeConfigInstructionDataDecoder` `getInitializeConfigInstructionDataEncoder` `getLeaseCloseStartedEventCodec` `getLeaseCloseStartedEventDecoder` `getLeaseCloseStartedEventDiscriminatorBytes` `getLeaseCloseStartedEventEncoder` `getLeaseClosedEventCodec` `getLeaseClosedEventDecoder` `getLeaseClosedEventDiscriminatorBytes` `getLeaseClosedEventEncoder` `getLeaseCodec` `getLeaseDecoder` `getLeaseDiscriminatorBytes` `getLeaseEncoder` `getLeaseFundedEventCodec` `getLeaseFundedEventDecoder` `getLeaseFundedEventDiscriminatorBytes` `getLeaseFundedEventEncoder` `getLeaseOpenedEventCodec` `getLeaseOpenedEventDecoder` `getLeaseOpenedEventDiscriminatorBytes` `getLeaseOpenedEventEncoder` `getLeaseSize` `getLeaseStreamRedeemedEventCodec` `getLeaseStreamRedeemedEventDecoder` `getLeaseStreamRedeemedEventDiscriminatorBytes` `getLeaseStreamRedeemedEventEncoder` `getLeaseVoucherRedeemedEventCodec` `getLeaseVoucherRedeemedEventDecoder` `getLeaseVoucherRedeemedEventDiscriminatorBytes` `getLeaseVoucherRedeemedEventEncoder` `getListNodeDiscriminatorBytes` `getListNodeInstruction` `getListNodeInstructionDataCodec` `getListNodeInstructionDataDecoder` `getListNodeInstructionDataEncoder` `getListPlanDiscriminatorBytes` `getListPlanInstruction` `getListPlanInstructionDataCodec` `getListPlanInstructionDataDecoder` `getListPlanInstructionDataEncoder` `getListProviderDiscriminatorBytes` `getListProviderInstruction` `getListProviderInstructionDataCodec` `getListProviderInstructionDataDecoder` `getListProviderInstructionDataEncoder` `getNodeBondWithdrawnEventCodec` `getNodeBondWithdrawnEventDecoder` `getNodeBondWithdrawnEventDiscriminatorBytes` `getNodeBondWithdrawnEventEncoder` `getNodeClosedEventCodec` `getNodeClosedEventDecoder` `getNodeClosedEventDiscriminatorBytes` `getNodeClosedEventEncoder` `getNodeCodec` `getNodeDecoder` `getNodeDelistedEventCodec` `getNodeDelistedEventDecoder` `getNodeDelistedEventDiscriminatorBytes` `getNodeDelistedEventEncoder` `getNodeDiscriminatorBytes` `getNodeEncoder` `getNodeFeesSweptEventCodec` `getNodeFeesSweptEventDecoder` `getNodeFeesSweptEventDiscriminatorBytes` `getNodeFeesSweptEventEncoder` `getNodeListedEventCodec` `getNodeListedEventDecoder` `getNodeListedEventDiscriminatorBytes` `getNodeListedEventEncoder` `getNodeOpenedEventCodec` `getNodeOpenedEventDecoder` `getNodeOpenedEventDiscriminatorBytes` `getNodeOpenedEventEncoder` `getNodePricesCodec` `getNodePricesDecoder` `getNodePricesEncoder` `getNodeRevenueWithdrawnEventCodec` `getNodeRevenueWithdrawnEventDecoder` `getNodeRevenueWithdrawnEventDiscriminatorBytes` `getNodeRevenueWithdrawnEventEncoder` `getNodeSize` `getNodeUnbondingCodec` `getNodeUnbondingDecoder` `getNodeUnbondingDiscriminatorBytes` `getNodeUnbondingEncoder` `getNodeUnbondingSize` `getNodeUpdatedEventCodec` `getNodeUpdatedEventDecoder` `getNodeUpdatedEventDiscriminatorBytes` `getNodeUpdatedEventEncoder` `getOpenChannelDiscriminatorBytes` `getOpenChannelInstruction` `getOpenChannelInstructionAsync` `getOpenChannelInstructionDataCodec` `getOpenChannelInstructionDataDecoder` `getOpenChannelInstructionDataEncoder` `getOpenGrantDiscriminatorBytes` `getOpenGrantInstruction` `getOpenGrantInstructionAsync` `getOpenGrantInstructionDataCodec` `getOpenGrantInstructionDataDecoder` `getOpenGrantInstructionDataEncoder` `getOpenLeaseDiscriminatorBytes` `getOpenLeaseInstruction` `getOpenLeaseInstructionAsync` `getOpenLeaseInstructionDataCodec` `getOpenLeaseInstructionDataDecoder` `getOpenLeaseInstructionDataEncoder` `getOpenNodeDiscriminatorBytes` `getOpenNodeInstruction` `getOpenNodeInstructionAsync` `getOpenNodeInstructionDataCodec` `getOpenNodeInstructionDataDecoder` `getOpenNodeInstructionDataEncoder` `getOpenPlanDiscriminatorBytes` `getOpenPlanInstruction` `getOpenPlanInstructionAsync` `getOpenPlanInstructionDataCodec` `getOpenPlanInstructionDataDecoder` `getOpenPlanInstructionDataEncoder` `getOpenProviderDiscriminatorBytes` `getOpenProviderInstruction` `getOpenProviderInstructionAsync` `getOpenProviderInstructionDataCodec` `getOpenProviderInstructionDataDecoder` `getOpenProviderInstructionDataEncoder` `getOpenSubscriptionDiscriminatorBytes` `getOpenSubscriptionInstruction` `getOpenSubscriptionInstructionAsync` `getOpenSubscriptionInstructionDataCodec` `getOpenSubscriptionInstructionDataDecoder` `getOpenSubscriptionInstructionDataEncoder` `getParamsSetEventCodec` `getParamsSetEventDecoder` `getParamsSetEventDiscriminatorBytes` `getParamsSetEventEncoder` `getPausedMaskSetEventCodec` `getPausedMaskSetEventDecoder` `getPausedMaskSetEventDiscriminatorBytes` `getPausedMaskSetEventEncoder` `getPlanClosedEventCodec` `getPlanClosedEventDecoder` `getPlanClosedEventDiscriminatorBytes` `getPlanClosedEventEncoder` `getPlanCodec` `getPlanDecoder` `getPlanDelistedEventCodec` `getPlanDelistedEventDecoder` `getPlanDelistedEventDiscriminatorBytes` `getPlanDelistedEventEncoder` `getPlanDiscriminatorBytes` `getPlanEncoder` `getPlanListedEventCodec` `getPlanListedEventDecoder` `getPlanListedEventDiscriminatorBytes` `getPlanListedEventEncoder` `getPlanOpenedEventCodec` `getPlanOpenedEventDecoder` `getPlanOpenedEventDiscriminatorBytes` `getPlanOpenedEventEncoder` `getPlanSize` `getPlanUpdatedEventCodec` `getPlanUpdatedEventDecoder` `getPlanUpdatedEventDiscriminatorBytes` `getPlanUpdatedEventEncoder` `getPositionTermsCodec` `getPositionTermsDecoder` `getPositionTermsEncoder` `getProposeAuthorityDiscriminatorBytes` `getProposeAuthorityInstruction` `getProposeAuthorityInstructionAsync` `getProposeAuthorityInstructionDataCodec` `getProposeAuthorityInstructionDataDecoder` `getProposeAuthorityInstructionDataEncoder` `getProviderBalanceWithdrawnEventCodec` `getProviderBalanceWithdrawnEventDecoder` `getProviderBalanceWithdrawnEventDiscriminatorBytes` `getProviderBalanceWithdrawnEventEncoder` `getProviderBondWithdrawnEventCodec` `getProviderBondWithdrawnEventDecoder` `getProviderBondWithdrawnEventDiscriminatorBytes` `getProviderBondWithdrawnEventEncoder` `getProviderClosedEventCodec` `getProviderClosedEventDecoder` `getProviderClosedEventDiscriminatorBytes` `getProviderClosedEventEncoder` `getProviderCodec` `getProviderDecoder` `getProviderDelistedEventCodec` `getProviderDelistedEventDecoder` `getProviderDelistedEventDiscriminatorBytes` `getProviderDelistedEventEncoder` `getProviderDiscriminatorBytes` `getProviderEncoder` `getProviderFeesSweptEventCodec` `getProviderFeesSweptEventDecoder` `getProviderFeesSweptEventDiscriminatorBytes` `getProviderFeesSweptEventEncoder` `getProviderListedEventCodec` `getProviderListedEventDecoder` `getProviderListedEventDiscriminatorBytes` `getProviderListedEventEncoder` `getProviderOpenedEventCodec` `getProviderOpenedEventDecoder` `getProviderOpenedEventDiscriminatorBytes` `getProviderOpenedEventEncoder` `getProviderRevenueWithdrawnEventCodec` `getProviderRevenueWithdrawnEventDecoder` `getProviderRevenueWithdrawnEventDiscriminatorBytes` `getProviderRevenueWithdrawnEventEncoder` `getProviderSize` `getProviderUnbondingCodec` `getProviderUnbondingDecoder` `getProviderUnbondingDiscriminatorBytes` `getProviderUnbondingEncoder` `getProviderUnbondingSize` `getProviderUpdatedEventCodec` `getProviderUpdatedEventDecoder` `getProviderUpdatedEventDiscriminatorBytes` `getProviderUpdatedEventEncoder` `getRedeemChannelStreamsDiscriminatorBytes` `getRedeemChannelStreamsInstruction` `getRedeemChannelStreamsInstructionAsync` `getRedeemChannelStreamsInstructionDataCodec` `getRedeemChannelStreamsInstructionDataDecoder` `getRedeemChannelStreamsInstructionDataEncoder` `getRedeemChannelVouchersDiscriminatorBytes` `getRedeemChannelVouchersInstruction` `getRedeemChannelVouchersInstructionAsync` `getRedeemChannelVouchersInstructionDataCodec` `getRedeemChannelVouchersInstructionDataDecoder` `getRedeemChannelVouchersInstructionDataEncoder` `getRedeemLeaseStreamsDiscriminatorBytes` `getRedeemLeaseStreamsInstruction` `getRedeemLeaseStreamsInstructionAsync` `getRedeemLeaseStreamsInstructionDataCodec` `getRedeemLeaseStreamsInstructionDataDecoder` `getRedeemLeaseStreamsInstructionDataEncoder` `getRedeemLeaseVouchersDiscriminatorBytes` `getRedeemLeaseVouchersInstruction` `getRedeemLeaseVouchersInstructionAsync` `getRedeemLeaseVouchersInstructionDataCodec` `getRedeemLeaseVouchersInstructionDataDecoder` `getRedeemLeaseVouchersInstructionDataEncoder` `getSetParamsDiscriminatorBytes` `getSetParamsInstruction` `getSetParamsInstructionAsync` `getSetParamsInstructionDataCodec` `getSetParamsInstructionDataDecoder` `getSetParamsInstructionDataEncoder` `getSetPausedMaskDiscriminatorBytes` `getSetPausedMaskInstruction` `getSetPausedMaskInstructionAsync` `getSetPausedMaskInstructionDataCodec` `getSetPausedMaskInstructionDataDecoder` `getSetPausedMaskInstructionDataEncoder` `getSetTreasuryDiscriminatorBytes` `getSetTreasuryInstruction` `getSetTreasuryInstructionAsync` `getSetTreasuryInstructionDataCodec` `getSetTreasuryInstructionDataDecoder` `getSetTreasuryInstructionDataEncoder` `getStartCloseChannelDiscriminatorBytes` `getStartCloseChannelInstruction` `getStartCloseChannelInstructionAsync` `getStartCloseChannelInstructionDataCodec` `getStartCloseChannelInstructionDataDecoder` `getStartCloseChannelInstructionDataEncoder` `getStartCloseLeaseDiscriminatorBytes` `getStartCloseLeaseInstruction` `getStartCloseLeaseInstructionAsync` `getStartCloseLeaseInstructionDataCodec` `getStartCloseLeaseInstructionDataDecoder` `getStartCloseLeaseInstructionDataEncoder` `getSubscriptionClosedEventCodec` `getSubscriptionClosedEventDecoder` `getSubscriptionClosedEventDiscriminatorBytes` `getSubscriptionClosedEventEncoder` `getSubscriptionCodec` `getSubscriptionDecoder` `getSubscriptionDiscriminatorBytes` `getSubscriptionEncoder` `getSubscriptionOpenedEventCodec` `getSubscriptionOpenedEventDecoder` `getSubscriptionOpenedEventDiscriminatorBytes` `getSubscriptionOpenedEventEncoder` `getSubscriptionSize` `getSweepConfigFeesDiscriminatorBytes` `getSweepConfigFeesInstruction` `getSweepConfigFeesInstructionAsync` `getSweepConfigFeesInstructionDataCodec` `getSweepConfigFeesInstructionDataDecoder` `getSweepConfigFeesInstructionDataEncoder` `getSweepNodeFeesDiscriminatorBytes` `getSweepNodeFeesInstruction` `getSweepNodeFeesInstructionAsync` `getSweepNodeFeesInstructionDataCodec` `getSweepNodeFeesInstructionDataDecoder` `getSweepNodeFeesInstructionDataEncoder` `getSweepProviderFeesDiscriminatorBytes` `getSweepProviderFeesInstruction` `getSweepProviderFeesInstructionAsync` `getSweepProviderFeesInstructionDataCodec` `getSweepProviderFeesInstructionDataDecoder` `getSweepProviderFeesInstructionDataEncoder` `getTreasurySetEventCodec` `getTreasurySetEventDecoder` `getTreasurySetEventDiscriminatorBytes` `getTreasurySetEventEncoder` `getUpdateGrantDiscriminatorBytes` `getUpdateGrantInstruction` `getUpdateGrantInstructionDataCodec` `getUpdateGrantInstructionDataDecoder` `getUpdateGrantInstructionDataEncoder` `getUpdateNodeDiscriminatorBytes` `getUpdateNodeInstruction` `getUpdateNodeInstructionDataCodec` `getUpdateNodeInstructionDataDecoder` `getUpdateNodeInstructionDataEncoder` `getUpdatePlanDiscriminatorBytes` `getUpdatePlanInstruction` `getUpdatePlanInstructionDataCodec` `getUpdatePlanInstructionDataDecoder` `getUpdatePlanInstructionDataEncoder` `getUpdateProviderDiscriminatorBytes` `getUpdateProviderInstruction` `getUpdateProviderInstructionDataCodec` `getUpdateProviderInstructionDataDecoder` `getUpdateProviderInstructionDataEncoder` `getUserBalanceWithdrawnEventCodec` `getUserBalanceWithdrawnEventDecoder` `getUserBalanceWithdrawnEventDiscriminatorBytes` `getUserBalanceWithdrawnEventEncoder` `getUserCodec` `getUserCreatedEventCodec` `getUserCreatedEventDecoder` `getUserCreatedEventDiscriminatorBytes` `getUserCreatedEventEncoder` `getUserDecoder` `getUserDiscriminatorBytes` `getUserEncoder` `getUserSize` `getVoucherCodec` `getVoucherDecoder` `getVoucherEncoder` `getWithdrawNodeBondDiscriminatorBytes` `getWithdrawNodeBondInstruction` `getWithdrawNodeBondInstructionAsync` `getWithdrawNodeBondInstructionDataCodec` `getWithdrawNodeBondInstructionDataDecoder` `getWithdrawNodeBondInstructionDataEncoder` `getWithdrawNodeRevenueDiscriminatorBytes` `getWithdrawNodeRevenueInstruction` `getWithdrawNodeRevenueInstructionAsync` `getWithdrawNodeRevenueInstructionDataCodec` `getWithdrawNodeRevenueInstructionDataDecoder` `getWithdrawNodeRevenueInstructionDataEncoder` `getWithdrawProviderBalanceDiscriminatorBytes` `getWithdrawProviderBalanceInstruction` `getWithdrawProviderBalanceInstructionAsync` `getWithdrawProviderBalanceInstructionDataCodec` `getWithdrawProviderBalanceInstructionDataDecoder` `getWithdrawProviderBalanceInstructionDataEncoder` `getWithdrawProviderBondDiscriminatorBytes` `getWithdrawProviderBondInstruction` `getWithdrawProviderBondInstructionAsync` `getWithdrawProviderBondInstructionDataCodec` `getWithdrawProviderBondInstructionDataDecoder` `getWithdrawProviderBondInstructionDataEncoder` `getWithdrawProviderRevenueDiscriminatorBytes` `getWithdrawProviderRevenueInstruction` `getWithdrawProviderRevenueInstructionAsync` `getWithdrawProviderRevenueInstructionDataCodec` `getWithdrawProviderRevenueInstructionDataDecoder` `getWithdrawProviderRevenueInstructionDataEncoder` `getWithdrawUserBalanceDiscriminatorBytes` `getWithdrawUserBalanceInstruction` `getWithdrawUserBalanceInstructionAsync` `getWithdrawUserBalanceInstructionDataCodec` `getWithdrawUserBalanceInstructionDataDecoder` `getWithdrawUserBalanceInstructionDataEncoder` `identifyDvpnAccount` `identifyDvpnEvent` `identifyDvpnInstruction` `isDvpnError` `isPositionTerms` `parseAcceptAuthorityInstruction` `parseAuthorityAcceptedEvent` `parseAuthorityProposedEvent` `parseChannelCloseStartedEvent` `parseChannelClosedEvent` `parseChannelFundedEvent` `parseChannelOpenedEvent` `parseChannelStreamRedeemedEvent` `parseChannelVoucherRedeemedEvent` `parseCloseChannelInstruction` `parseCloseGrantInstruction` `parseCloseLeaseInstruction` `parseCloseNodeInstruction` `parseClosePlanInstruction` `parseCloseProviderInstruction` `parseCloseSubscriptionInstruction` `parseConfigFeesSweptEvent` `parseConfigInitializedEvent` `parseDelistNodeInstruction` `parseDelistPlanInstruction` `parseDelistProviderInstruction` `parseDvpnEvent` `parseDvpnInstruction` `parseFundChannelsInstruction` `parseFundLeasesInstruction` `parseGrantClosedEvent` `parseGrantOpenedEvent` `parseGrantUpdatedEvent` `parseGrantUsedEvent` `parseInitializeConfigInstruction` `parseLeaseCloseStartedEvent` `parseLeaseClosedEvent` `parseLeaseFundedEvent` `parseLeaseOpenedEvent` `parseLeaseStreamRedeemedEvent` `parseLeaseVoucherRedeemedEvent` `parseListNodeInstruction` `parseListPlanInstruction` `parseListProviderInstruction` `parseNodeBondWithdrawnEvent` `parseNodeClosedEvent` `parseNodeDelistedEvent` `parseNodeFeesSweptEvent` `parseNodeListedEvent` `parseNodeOpenedEvent` `parseNodeRevenueWithdrawnEvent` `parseNodeUpdatedEvent` `parseOpenChannelInstruction` `parseOpenGrantInstruction` `parseOpenLeaseInstruction` `parseOpenNodeInstruction` `parseOpenPlanInstruction` `parseOpenProviderInstruction` `parseOpenSubscriptionInstruction` `parseParamsSetEvent` `parsePausedMaskSetEvent` `parsePlanClosedEvent` `parsePlanDelistedEvent` `parsePlanListedEvent` `parsePlanOpenedEvent` `parsePlanUpdatedEvent` `parseProposeAuthorityInstruction` `parseProviderBalanceWithdrawnEvent` `parseProviderBondWithdrawnEvent` `parseProviderClosedEvent` `parseProviderDelistedEvent` `parseProviderFeesSweptEvent` `parseProviderListedEvent` `parseProviderOpenedEvent` `parseProviderRevenueWithdrawnEvent` `parseProviderUpdatedEvent` `parseRedeemChannelStreamsInstruction` `parseRedeemChannelVouchersInstruction` `parseRedeemLeaseStreamsInstruction` `parseRedeemLeaseVouchersInstruction` `parseSetParamsInstruction` `parseSetPausedMaskInstruction` `parseSetTreasuryInstruction` `parseStartCloseChannelInstruction` `parseStartCloseLeaseInstruction` `parseSubscriptionClosedEvent` `parseSubscriptionOpenedEvent` `parseSweepConfigFeesInstruction` `parseSweepNodeFeesInstruction` `parseSweepProviderFeesInstruction` `parseTreasurySetEvent` `parseUpdateGrantInstruction` `parseUpdateNodeInstruction` `parseUpdatePlanInstruction` `parseUpdateProviderInstruction` `parseUserBalanceWithdrawnEvent` `parseUserCreatedEvent` `parseWithdrawNodeBondInstruction` `parseWithdrawNodeRevenueInstruction` `parseWithdrawProviderBalanceInstruction` `parseWithdrawProviderBondInstruction` `parseWithdrawProviderRevenueInstruction` `parseWithdrawUserBalanceInstruction` `positionTerms`

## sentinel-solana-js-sdk/dvpn/filters

138 names, generated:

`channelBumpFilter` `channelCloseStartedAtFilter` `channelEscrowFilter` `channelIdFilter` `channelModeFilter` `channelNodeFilter` `channelNodeOpenedAtFilter` `channelOpenedAtFilter` `channelOpenerFilter` `channelOwnerFilter` `channelRatePerHourFilter` `channelRedeemedFilter` `channelRentRecipientFilter` `channelReservedFilter` `channelStatusFilter` `channelStreamBaseFilter` `channelStreamStartedAtFilter` `channelVoucherSignerFilter` `configAuthorityFilter` `configBumpFilter` `configChannelCloseGraceSecondsFilter` `configDecimalsFilter` `configFeeBpsFilter` `configFeesAccruedFilter` `configLeaseCloseGraceSecondsFilter` `configMinNodeBondFilter` `configMinProviderBondFilter` `configMintFilter` `configNodeListingTtlSecondsFilter` `configPausedMaskFilter` `configPendingAuthorityFilter` `configReservedFilter` `configTreasuryFilter` `configUnbondingSecondsFilter` `configVaultFilter` `grantAllowanceFilter` `grantBumpFilter` `grantCreatedAtFilter` `grantExpiresAtFilter` `grantGranteeFilter` `grantGranterFilter` `grantPermissionsFilter` `grantRentRecipientFilter` `grantReservedFilter` `grantTargetFilter` `leaseBumpFilter` `leaseCloseStartedAtFilter` `leaseEscrowFilter` `leaseIdFilter` `leaseModeFilter` `leaseNodeFilter` `leaseNodeOpenedAtFilter` `leaseOpenedAtFilter` `leaseOpenerFilter` `leaseOwnerFilter` `leaseProviderFilter` `leaseRatePerHourFilter` `leaseRedeemedFilter` `leaseRentRecipientFilter` `leaseReservedFilter` `leaseStatusFilter` `leaseStreamBaseFilter` `leaseStreamStartedAtFilter` `leaseVoucherSignerFilter` `nodeBondFilter` `nodeBumpFilter` `nodeChannelPricePerGbFilter` `nodeChannelPricePerHourFilter` `nodeCountryFilter` `nodeFeesAccruedFilter` `nodeIdFilter` `nodeLeasePricePerHourFilter` `nodeListedAtFilter` `nodeOpenedAtFilter` `nodeOwnerFilter` `nodeProtocolsFilter` `nodeRentRecipientFilter` `nodeReservedFilter` `nodeRevenueFilter` `nodeStatusFilter` `nodeUnbondingBondFilter` `nodeUnbondingBumpFilter` `nodeUnbondingClosedAtFilter` `nodeUnbondingNodeIdFilter` `nodeUnbondingOwnerFilter` `nodeUnbondingRentRecipientFilter` `nodeUnbondingReservedFilter` `nodeUriFilter` `nodeUriLenFilter` `planBumpFilter` `planDataCapGbFilter` `planDurationSecondsFilter` `planIdFilter` `planMaxConnectionsFilter` `planPriceFilter` `planProviderFilter` `planRentRecipientFilter` `planReservedFilter` `planStatusFilter` `providerBalanceFilter` `providerBondFilter` `providerBumpFilter` `providerFeesAccruedFilter` `providerIdFilter` `providerOpenLeasesFilter` `providerOpenPlansFilter` `providerOpenedAtFilter` `providerOwnerFilter` `providerRentRecipientFilter` `providerReservedFilter` `providerRevenueFilter` `providerStatusFilter` `providerUnbondingBondFilter` `providerUnbondingBumpFilter` `providerUnbondingClosedAtFilter` `providerUnbondingOwnerFilter` `providerUnbondingProviderIdFilter` `providerUnbondingRentRecipientFilter` `providerUnbondingReservedFilter` `providerUriFilter` `providerUriLenFilter` `subscriptionBumpFilter` `subscriptionDataCapGbFilter` `subscriptionExpiresAtFilter` `subscriptionMaxConnectionsFilter` `subscriptionOpenedAtFilter` `subscriptionOwnerFilter` `subscriptionPlanFilter` `subscriptionPriceFilter` `subscriptionProviderFilter` `subscriptionRentRecipientFilter` `subscriptionReservedFilter` `userBalanceFilter` `userBumpFilter` `userOpenChannelsFilter` `userOwnerFilter` `userRentRecipientFilter` `userReservedFilter`

## sentinel-solana-js-sdk/keys

### KeyExistsError

There is a file at this path already. A key is never overwritten by `create`.

```typescript
class KeyExistsError extends Error {
  override readonly name: "KeyExistsError";
  constructor(path: string, options?: ErrorOptions);
}
```

### KeyFileEmptyError

The key file is empty.

```typescript
class KeyFileEmptyError extends Error {
  override readonly name: "KeyFileEmptyError";
  constructor(options?: ErrorOptions);
}
```

### KeyInvalidError

The text or the key cannot be used. The message never shows any part of the key.

```typescript
class KeyInvalidError extends Error {
  override readonly name: "KeyInvalidError";
  constructor(detail: string, options?: ErrorOptions);
}
```

### KeyLockedError

The key file is sealed with a passphrase. This SDK reads only the open form of `solana-keygen`.

```typescript
class KeyLockedError extends Error {
  override readonly name: "KeyLockedError";
  constructor(options?: ErrorOptions);
}
```

### create

Writes a key to a new file in the form of `solana-keygen`. The key must have been made extractable.

```typescript
function create(path: string, signer: KeyPairSigner): Promise<void>;
```

### load

Reads a key file of `solana-keygen`. The key cannot be read out of the signer again.

```typescript
function load(path: string): Promise<KeyPairSigner>;
```

### save

Writes a key to a file in the form of `solana-keygen`, in place of one that is there, in one step.

```typescript
function save(path: string, signer: KeyPairSigner): Promise<void>;
```

## sentinel-solana-js-sdk/node-transport

### Dial

Opens a connection to an IP address.

```typescript
type Dial = (address: string, port: number, signal: AbortSignal) => Promise<Socket>;
```

### FingerprintMismatchError

The server showed another certificate than the one it must have. Nothing was sent to it.

```typescript
class FingerprintMismatchError extends Error {
  override readonly name: "FingerprintMismatchError";
  constructor();
}
```

### Lookup

Finds the IP addresses of a name.

```typescript
type Lookup = (host: string) => Promise<readonly string[]>;
```

### MissingPeerAddrsError

The name leads to no address.

```typescript
class MissingPeerAddrsError extends Error {
  override readonly name: "MissingPeerAddrsError";
  constructor(host: string);
}
```

### PeerDialerOptions

Which addresses may be reached, and how names are looked up.

```typescript
interface PeerDialerOptions {
  /** Also takes addresses in private and reserved networks. */
  readonly allowPrivateAddress?: boolean | undefined;
  readonly dial?: Dial | undefined;
  /** The resolver of the system when it is not given. */
  readonly lookup?: Lookup | undefined;
}
```

### newNodeTransport

Calls nodes and providers from Node. They make their certificates themselves, so `fetch` refuses them; this one checks the fingerprint instead, before it sends anything. It also refuses names that lead into a private network.

```typescript
function newNodeTransport(options?: PeerDialerOptions): HttpTransport;
```

## sentinel-solana-js-sdk/nodeapi

### APIInfo

`APIInfo` of the node API. What is taken for one is in `apiInfoSchema`.

```typescript
interface APIInfo {
  readonly urls: readonly string[];
  readonly tlsSha256: string;
}
```

### AddrNotPublicError

The address leads into a private or reserved network.

```typescript
class AddrNotPublicError extends Error {
  override readonly name: "AddrNotPublicError";
  constructor(addr: string);
}
```

### AmneziaWGExtensions

`AmneziaWGExtensions` of the node API. What is taken for one is in `amneziaWGExtensionsSchema`.

```typescript
interface AmneziaWGExtensions {
  readonly obfuscation: AmneziaWGObfuscation;
}
```

### AmneziaWGMetadata

`AmneziaWGMetadata` of the node API. What is taken for one is in `amneziaWGMetadataSchema`.

```typescript
interface AmneziaWGMetadata {
  readonly extensions: AmneziaWGExtensions;
  readonly port: number;
  readonly publicKey: string;
}
```

### AmneziaWGObfuscation

`AmneziaWGObfuscation` of the node API. What is taken for one is in `amneziaWGObfuscationSchema`.

```typescript
interface AmneziaWGObfuscation {
  readonly jc: bigint;
  readonly jmin: bigint;
  readonly jmax: bigint;
  readonly s1: bigint;
  readonly s2: bigint;
  readonly s3: bigint;
  readonly s4: bigint;
  readonly h1: bigint;
  readonly h2: bigint;
  readonly h3: bigint;
  readonly h4: bigint;
  readonly i1?: string;
  readonly i2?: string;
  readonly i3?: string;
  readonly i4?: string;
  readonly i5?: string;
}
```

### AmneziaWGPeerRequest

`AmneziaWGPeerRequest` of the node API. What is taken for one is in `amneziaWGPeerRequestSchema`.

```typescript
interface AmneziaWGPeerRequest {
  readonly publicKey: string;
}
```

### AmneziaWGPeerResponse

`AmneziaWGPeerResponse` of the node API. What is taken for one is in `amneziaWGPeerResponseSchema`.

```typescript
interface AmneziaWGPeerResponse {
  readonly addresses: readonly string[];
  readonly extensions: AmneziaWGExtensions;
  readonly mtu: number;
  readonly port: number;
  readonly publicKey: string;
}
```

### ApiError

A node or a provider refused. Decide on `code`; the message is for people.

```typescript
class ApiError extends Error {
  override readonly name: "ApiError";
  readonly code: string;
  readonly httpStatus: number;
  readonly detail: string;
  constructor({ code, httpStatus, message }: ApiErrorInfo & {
    readonly code: string;
});
}
```

### ApiErrorCode

The codes that a node or a provider can answer with.

```typescript
type ApiErrorCode = keyof typeof API_ERRORS;
```

### ApiTimeoutError

No answer came in time. The server may have done what was asked all the same.

```typescript
class ApiTimeoutError extends Error {
  override readonly name: "ApiTimeoutError";
  constructor(call: string, timeoutMs: number);
}
```

### Bandwidth

`Bandwidth` of the node API. What is taken for one is in `bandwidthSchema`.

```typescript
interface Bandwidth {
  readonly downloadBytesPerSecond: bigint;
  readonly uploadBytesPerSecond: bigint;
}
```

### CallOptions

What a single call can be given.

```typescript
interface CallOptions {
  /** Ends the call, and also a stream that it gave. */
  readonly signal?: AbortSignal | undefined;
}
```

### ClientOptions

How a client reaches its server.

```typescript
interface ClientOptions {
  /**
   * Also takes a server whose address is an IP address in a private or reserved network. Without it such an address is
   * refused before anything is sent. A name that leads to one is not seen here, only by a transport that looks it up.
   */
  readonly allowPrivateAddress?: boolean | undefined;
  /** For a call with all its repeats; for a stream, until it begins. 15 seconds when it is not given. */
  readonly timeoutMs?: number | undefined;
  /** `fetch` when it is not given. */
  readonly transport?: HttpTransport | undefined;
}
```

### ClosedEvent

`ClosedEvent` of the node API. What is taken for one is in `closedEventSchema`.

```typescript
interface ClosedEvent {
  readonly reason: ClosedReason;
}
```

### ClosedReason

`ClosedReason` of the node API. What is taken for one is in `closedReasonSchema`.

```typescript
type ClosedReason =
  | 'closed by client'
  | 'close grace elapsed'
  | 'credit exhausted'
  | 'data cap reached'
  | 'idle'
  | 'lease not funded'
  | 'no enforcer'
  | 'closed by operator'
  | 'position closed on chain'
  | 'position closing'
  | 'replaced'
  | 'retrying close'
  | 'ticket expired';
```

### Consumption

`Consumption` of the node API. What is taken for one is in `consumptionSchema`.

```typescript
interface Consumption {
  readonly owedBaseUnits: bigint;
  readonly settledBaseUnits: bigint;
  readonly usage: Usage;
}
```

### Credential

`Credential` of the node API. What is taken for one is in `credentialSchema`.

```typescript
interface Credential {
  readonly type: 'channel' | 'ticket' | 'ticket_request';
  readonly channel?: Address;
  readonly ticket?: string;
  readonly ticketRequest?: string;
}
```

### DiscoverOptions

The node to ask, and what its answer is checked against.

```typescript
interface DiscoverOptions extends ClientOptions {
  /** Says whether the operator may sign for the owner, normally the program client. */
  readonly grants?: GrantSource | undefined;
  /** The node as it is on the chain. */
  readonly node: Pick<Node, 'owner' | 'uri' | 'uriLen'>;
  readonly nodeAddress: Address;
  /** The local clock when it is not given. */
  readonly now?: Date | undefined;
  readonly programId: Address;
  readonly signal?: AbortSignal | undefined;
}
```

### Discovered

Metadata that is proved, and where it came from.

```typescript
interface Discovered {
  readonly metadata: Metadata;
  readonly url: PeerUrl;
}
```

### EVENT_CLOSED

The name of the event that ends a session.

```typescript
const EVENT_CLOSED: "closed";
```

### EVENT_VOUCHER_REQUEST

The name of the event with which a node asks for the next voucher.

```typescript
const EVENT_VOUCHER_REQUEST: "voucher_request";
```

### GetLeaseParams

What `getLease` can be asked for.

```typescript
interface GetLeaseParams {
  /** In the form ^[0-9a-f]{64}(,[0-9a-f]{64})*$. */
  readonly tickets?: string | undefined;
}
```

### Health

`Health` of the node API. What is taken for one is in `healthSchema`.

```typescript
interface Health {
  readonly status: 'ok';
  readonly version: string;
}
```

### HttpTransport

Makes one request. It must not follow a redirect and must not repeat anything.

```typescript
type HttpTransport = (request: HttpRequest) => Promise<Response>;
```

### Hysteria2Metadata

`Hysteria2Metadata` of the node API. What is taken for one is in `hysteria2MetadataSchema`.

```typescript
interface Hysteria2Metadata {
  readonly obfsPassword: string;
  readonly port: number;
  readonly tlsPin: string;
}
```

### Hysteria2PeerRequest

`Hysteria2PeerRequest` of the node API. What is taken for one is in `hysteria2PeerRequestSchema`.

```typescript
interface Hysteria2PeerRequest {
  readonly uuid: string;
}
```

### Hysteria2PeerResponse

`Hysteria2PeerResponse` of the node API. What is taken for one is in `hysteria2PeerResponseSchema`.

```typescript
interface Hysteria2PeerResponse {
  readonly auth: string;
  readonly obfsPassword: string;
  readonly port: number;
  readonly tlsPin: string;
}
```

### InboundExtensions

`InboundExtensions` of the node API. What is taken for one is in `inboundExtensionsSchema`.

```typescript
interface InboundExtensions {
  readonly reality?: RealityInfo;
}
```

### InboundInfo

`InboundInfo` of the node API. What is taken for one is in `inboundInfoSchema`.

```typescript
interface InboundInfo {
  readonly extensions?: InboundExtensions;
  readonly flow?: '' | 'xtls-rprx-vision';
  readonly port: number;
  readonly protocol: 'trojan' | 'vless' | 'vmess';
  readonly security: 'none' | 'reality' | 'tls';
  readonly tlsPin?: string;
  readonly transport: 'grpc' | 'tcp' | 'ws';
}
```

### InvalidHostnameError

The text is no host name.

```typescript
class InvalidHostnameError extends Error {
  override readonly name: "InvalidHostnameError";
  constructor(detail: string);
}
```

### InvalidPeerUrlError

The text is no address of a node or a provider.

```typescript
class InvalidPeerUrlError extends Error {
  override readonly name: "InvalidPeerUrlError";
  constructor(part: string, raw: string);
}
```

### InvalidResponseError

The answer does not have the form that the API promises.

```typescript
class InvalidResponseError extends Error {
  readonly detail: string;
  override readonly name: "InvalidResponseError";
  constructor(detail: string, { place, ...options }: ErrorOptions & {
    readonly place?: string;
} = {});
}
```

### JsonObject

Any JSON object; its integers are bigint.

```typescript
type JsonObject = Readonly<Record<string, unknown>>;
```

### LeaseState

`LeaseState` of the node API. What is taken for one is in `leaseStateSchema`.

```typescript
interface LeaseState {
  readonly consumption: Consumption;
  readonly ledger: Ledger;
  readonly tickets?: readonly TicketUse[];
}
```

### Ledger

`Ledger` of the node API. What is taken for one is in `ledgerSchema`.

```typescript
interface Ledger {
  readonly basis: 'per_gb' | 'per_hour';
  readonly cumulativeBaseUnits: bigint;
  readonly escrowBaseUnits: bigint;
  readonly openedAt: bigint;
  readonly price: bigint;
  readonly redeemedBaseUnits: bigint;
  readonly signature?: ReadonlyUint8Array;
  readonly status: 'open' | 'closing' | 'closed';
}
```

### Location

`Location` of the node API. What is taken for one is in `locationSchema`.

```typescript
interface Location {
  readonly city?: string;
  readonly country: string;
  readonly latitude?: number;
  readonly longitude?: number;
}
```

### Metadata

`Metadata` of the node API. What is taken for one is in `metadataSchema`.

```typescript
interface Metadata {
  readonly version: number;
  readonly programId: Address;
  readonly node: Address;
  readonly owner: Address;
  readonly operator: Address;
  readonly issuedAt: bigint;
  readonly expiresAt: bigint;
  readonly api: APIInfo;
  readonly service: ServiceMetadata;
  readonly location: Location;
  readonly bandwidth: Bandwidth;
  readonly peers: Peers;
  readonly handshakeDns: boolean;
  readonly settlement: Settlement;
  readonly sdkVersion: string;
}
```

### NodeApi

The calls of the node API. Each one gives the answer, or throws an `ApiError` with what the server said.

```typescript
class NodeApi {
  constructor(caller: ApiCaller);
  closeSession(id: string, options?: CallOptions): Promise<void>;
  getChannel(channel: Address, options?: CallOptions): Promise<Position>;
  getHealth(options?: CallOptions): Promise<Health>;
  getLease(lease: Address, options?: CallOptions & GetLeaseParams): Promise<LeaseState>;
  getLeaseEvents(lease: Address, options?: CallOptions): Promise<ReadableStream<Uint8Array>>;
  getMetadata(options?: CallOptions): Promise<SignedMessage>;
  getSession(id: string, options?: CallOptions): Promise<Session>;
  getSessionEvents(id: string, options?: CallOptions): Promise<ReadableStream<Uint8Array>>;
  openSession(body: OpenSessionRequest, options?: CallOptions): Promise<OpenSessionResponse>;
  releaseTickets(lease: Address, body: ReleaseTicketsRequest, options?: CallOptions): Promise<ReleasedTickets>;
  sendChannelVoucher(channel: Address, body: SendVoucherRequest, options?: CallOptions): Promise<SendVoucherResponse>;
  sendLeaseVoucher(lease: Address, body: SendVoucherRequest, options?: CallOptions): Promise<SendVoucherResponse>;
}
```

### NodeEvent

What a node tells about a session or a lease.

```typescript
type NodeEvent =
  | { readonly data: ClosedEvent; readonly name: typeof EVENT_CLOSED }
  | { readonly data: VoucherRequestEvent; readonly name: typeof EVENT_VOUCHER_REQUEST };
```

### OpenSessionRequest

`OpenSessionRequest` of the node API. What is taken for one is in `openSessionRequestSchema`.

```typescript
interface OpenSessionRequest {
  readonly credential: Credential;
  readonly terms?: Terms;
  readonly voucher?: Voucher;
  readonly peer: PeerRequest;
}
```

### OpenSessionResponse

`OpenSessionResponse` of the node API. What is taken for one is in `openSessionResponseSchema`.

```typescript
interface OpenSessionResponse {
  readonly sessionId: string;
  readonly peer: PeerResponse;
  readonly consumption: Consumption;
  readonly ledger?: Ledger;
  readonly expiresAt?: bigint;
  readonly ticket?: string;
}
```

### OpenVPNMetadata

`OpenVPNMetadata` of the node API. What is taken for one is in `openVPNMetadataSchema`.

```typescript
interface OpenVPNMetadata {
  readonly ca: string;
  readonly port: number;
  readonly protocol: 'udp' | 'tcp';
  readonly tlsCrypt: string;
}
```

### OpenVPNPeerRequest

`OpenVPNPeerRequest` of the node API. What is taken for one is in `openVPNPeerRequestSchema`.

```typescript
interface OpenVPNPeerRequest {
  readonly uuid: string;
}
```

### OpenVPNPeerResponse

`OpenVPNPeerResponse` of the node API. What is taken for one is in `openVPNPeerResponseSchema`.

```typescript
interface OpenVPNPeerResponse {
  readonly ca: string;
  readonly password: string;
  readonly port: number;
  readonly protocol: 'udp' | 'tcp';
  readonly tlsCrypt: string;
  readonly username: string;
}
```

### PeerRequest

`PeerRequest` of the node API. What is taken for one is in `peerRequestSchema`.

```typescript
interface PeerRequest {
  readonly type: ServiceType;
  readonly payload: JsonObject;
}
```

### PeerResponse

`PeerResponse` of the node API. What is taken for one is in `peerResponseSchema`.

```typescript
interface PeerResponse {
  readonly id: string;
  readonly type: ServiceType;
  readonly payload: JsonObject;
}
```

### Peers

`Peers` of the node API. What is taken for one is in `peersSchema`.

```typescript
interface Peers {
  readonly current: number;
  readonly max: number;
}
```

### PinUnsupportedError

The certificate of the server must be checked, and the transport in use cannot do that.

```typescript
class PinUnsupportedError extends Error {
  override readonly name: "PinUnsupportedError";
  constructor();
}
```

### PinnedClientOptions

How to reach a node whose certificate is known.

```typescript
interface PinnedClientOptions extends Omit<ClientOptions, 'transport'> {
  /** The SHA-256 of the certificate, from the metadata of the node. */
  readonly fingerprint: string;
  /** The key of the session: it signs every request. */
  readonly signer: MessagePartialSigner;
  /** It must check the certificate. `fetch` cannot. */
  readonly transport: HttpTransport;
}
```

### Position

`Position` of the node API. What is taken for one is in `positionSchema`.

```typescript
interface Position {
  readonly consumption: Consumption;
  readonly ledger: Ledger;
}
```

### Prices

`Prices` of the node API. What is taken for one is in `pricesSchema`.

```typescript
interface Prices {
  readonly channelPricePerGb: bigint;
  readonly channelPricePerHour: bigint;
  readonly leasePricePerHour: bigint;
}
```

### REASON_CLIENT

Why a node closed a session.

```typescript
const REASON_CLIENT: "closed by client";
```

### REASON_CLOSE_GRACE

The API gives only the words, without a description.

```typescript
const REASON_CLOSE_GRACE: "close grace elapsed";
```

### REASON_CREDIT_EXHAUSTED

The credit is used up.

```typescript
const REASON_CREDIT_EXHAUSTED: "credit exhausted";
```

### REASON_DATA_CAP_REACHED

The data cap is reached.

```typescript
const REASON_DATA_CAP_REACHED: "data cap reached";
```

### REASON_IDLE

The API gives only the word, without a description.

```typescript
const REASON_IDLE: "idle";
```

### REASON_LEASE_NOT_FUNDED

The lease is not funded for the session.

```typescript
const REASON_LEASE_NOT_FUNDED: "lease not funded";
```

### REASON_NO_ENFORCER

The API gives only the words, without a description.

```typescript
const REASON_NO_ENFORCER: "no enforcer";
```

### REASON_OPERATOR

The operator closed it.

```typescript
const REASON_OPERATOR: "closed by operator";
```

### REASON_POSITION_CLOSED

The position is closed on the chain.

```typescript
const REASON_POSITION_CLOSED: "position closed on chain";
```

### REASON_POSITION_CLOSING

The position is closing.

```typescript
const REASON_POSITION_CLOSING: "position closing";
```

### REASON_REPLACED

The API gives only the word, without a description.

```typescript
const REASON_REPLACED: "replaced";
```

### REASON_RETRY

The API gives only the words, without a description.

```typescript
const REASON_RETRY: "retrying close";
```

### REASON_TICKET_EXPIRED

The ticket has expired.

```typescript
const REASON_TICKET_EXPIRED: "ticket expired";
```

### RealityInfo

`RealityInfo` of the node API. What is taken for one is in `realityInfoSchema`.

```typescript
interface RealityInfo {
  readonly fingerprint:
    'chrome' | 'firefox' | 'safari' | 'ios' | 'android' | 'edge' | '360' | 'qq' | 'random' | 'randomized';
  readonly publicKey: string;
  readonly serverName: string;
  readonly shortId: string;
}
```

### ReleaseTicketsRequest

`ReleaseTicketsRequest` of the node API. What is taken for one is in `releaseTicketsRequestSchema`.

```typescript
interface ReleaseTicketsRequest {
  readonly tickets: readonly string[];
}
```

### ReleasedTickets

`ReleasedTickets` of the node API. What is taken for one is in `releasedTicketsSchema`.

```typescript
interface ReleasedTickets {
  readonly tickets: readonly TicketUse[];
}
```

### ResponseTooLargeError

The answer is larger than what is read.

```typescript
class ResponseTooLargeError extends Error {
  override readonly name: "ResponseTooLargeError";
  constructor(detail: string);
}
```

### Schema

A rule for one JSON value that also gives it the type `T`. Names are those on the wire; in `T` they are camelCase.

```typescript
type Schema<T = unknown> = SchemaRule & {
  /** Only for the type checker, never set. */
  readonly typeOf?: T;
};
```

### SendVoucherRequest

`SendVoucherRequest` of the node API. What is taken for one is in `sendVoucherRequestSchema`.

```typescript
interface SendVoucherRequest {
  readonly voucher: Voucher;
}
```

### SendVoucherResponse

`SendVoucherResponse` of the node API. What is taken for one is in `sendVoucherResponseSchema`.

```typescript
type SendVoucherResponse = Position;
```

### ServiceMetadata

`ServiceMetadata` of the node API. What is taken for one is in `serviceMetadataSchema`.

```typescript
interface ServiceMetadata {
  readonly type: ServiceType;
  readonly payload: JsonObject;
}
```

### ServiceType

`ServiceType` of the node API. What is taken for one is in `serviceTypeSchema`.

```typescript
type ServiceType = string;
```

### Session

`Session` of the node API. What is taken for one is in `sessionSchema`.

```typescript
interface Session {
  readonly closeReason?: ClosedReason;
  readonly consumption: Consumption;
  readonly ledger?: Ledger;
  readonly status: 'active' | 'closing' | 'closed';
}
```

### Settlement

`Settlement` of the node API. What is taken for one is in `settlementSchema`.

```typescript
interface Settlement {
  readonly heartbeatSeconds: bigint;
  readonly minChannelPrepayBytes: bigint;
  readonly minChannelPrepaySeconds: bigint;
  readonly minLeasePrepaySeconds: bigint;
  readonly prices: Prices;
  readonly voucherRatePerSecond?: bigint;
}
```

### TicketUse

`TicketUse` of the node API. What is taken for one is in `ticketUseSchema`.

```typescript
interface TicketUse {
  readonly consumedBytes: bigint;
  readonly ticket: string;
}
```

### UnexpectedEndError

The stream ended in the middle of an event.

```typescript
class UnexpectedEndError extends Error {
  override readonly name: "UnexpectedEndError";
  constructor();
}
```

### UnexpectedRedirectError

The server sent the request somewhere else. It is not followed: it may hold a key or a signature.

```typescript
class UnexpectedRedirectError extends Error {
  override readonly name: "UnexpectedRedirectError";
  constructor(detail?: string, options?: ErrorOptions);
}
```

### UnexpectedStatusError

The server answered with an HTTP status that says nothing more.

```typescript
class UnexpectedStatusError extends Error {
  override readonly name: "UnexpectedStatusError";
  readonly status: number;
  constructor(status: number, options?: ErrorOptions);
}
```

### V2RayMetadata

`V2RayMetadata` of the node API. What is taken for one is in `v2RayMetadataSchema`.

```typescript
interface V2RayMetadata {
  readonly inbounds: readonly InboundInfo[];
}
```

### V2RayPeerRequest

`V2RayPeerRequest` of the node API. What is taken for one is in `v2RayPeerRequestSchema`.

```typescript
interface V2RayPeerRequest {
  readonly uuid: string;
}
```

### V2RayPeerResponse

`V2RayPeerResponse` of the node API. What is taken for one is in `v2RayPeerResponseSchema`.

```typescript
interface V2RayPeerResponse {
  readonly inbounds: readonly InboundInfo[];
  readonly uuid: string;
}
```

### VerifyMetadataOptions

What the metadata of a node is checked against.

```typescript
interface VerifyMetadataOptions {
  readonly grants?: GrantSource | undefined;
  readonly nodeAddress: Address;
  readonly now: Date;
  readonly owner: Address;
  readonly programId: Address;
  readonly signal?: AbortSignal | undefined;
}
```

### Voucher

`Voucher` of the node API. What is taken for one is in `voucherSchema`.

```typescript
interface Voucher {
  readonly cumulative: bigint;
  readonly signature: ReadonlyUint8Array;
}
```

### VoucherRequestEvent

`VoucherRequestEvent` of the node API. What is taken for one is in `voucherRequestEventSchema`.

```typescript
interface VoucherRequestEvent {
  readonly consumption: Consumption;
  readonly ledger: Ledger;
}
```

### WireGuardMetadata

`WireGuardMetadata` of the node API. What is taken for one is in `wireGuardMetadataSchema`.

```typescript
interface WireGuardMetadata {
  readonly port: number;
  readonly publicKey: string;
}
```

### WireGuardPeerRequest

`WireGuardPeerRequest` of the node API. What is taken for one is in `wireGuardPeerRequestSchema`.

```typescript
interface WireGuardPeerRequest {
  readonly publicKey: string;
}
```

### WireGuardPeerResponse

`WireGuardPeerResponse` of the node API. What is taken for one is in `wireGuardPeerResponseSchema`.

```typescript
interface WireGuardPeerResponse {
  readonly addresses: readonly string[];
  readonly mtu: number;
  readonly port: number;
  readonly publicKey: string;
}
```

### XrayMetadata

`XrayMetadata` of the node API. What is taken for one is in `xrayMetadataSchema`.

```typescript
interface XrayMetadata {
  readonly inbounds: readonly InboundInfo[];
}
```

### XrayPeerRequest

`XrayPeerRequest` of the node API. What is taken for one is in `xrayPeerRequestSchema`.

```typescript
interface XrayPeerRequest {
  readonly uuid: string;
}
```

### XrayPeerResponse

`XrayPeerResponse` of the node API. What is taken for one is in `xrayPeerResponseSchema`.

```typescript
interface XrayPeerResponse {
  readonly inbounds: readonly InboundInfo[];
  readonly uuid: string;
}
```

### amneziaWGExtensionsSchema

The rules for `AmneziaWGExtensions` on the wire.

```typescript
const amneziaWGExtensionsSchema: Schema<AmneziaWGExtensions>;
```

### amneziaWGMetadataSchema

The rules for `AmneziaWGMetadata` on the wire.

```typescript
const amneziaWGMetadataSchema: Schema<AmneziaWGMetadata>;
```

### amneziaWGObfuscationSchema

The rules for `AmneziaWGObfuscation` on the wire.

```typescript
const amneziaWGObfuscationSchema: Schema<AmneziaWGObfuscation>;
```

### amneziaWGPeerRequestSchema

The rules for `AmneziaWGPeerRequest` on the wire.

```typescript
const amneziaWGPeerRequestSchema: Schema<AmneziaWGPeerRequest>;
```

### amneziaWGPeerResponseSchema

The rules for `AmneziaWGPeerResponse` on the wire.

```typescript
const amneziaWGPeerResponseSchema: Schema<AmneziaWGPeerResponse>;
```

### apiInfoSchema

The rules for `APIInfo` on the wire.

```typescript
const apiInfoSchema: Schema<APIInfo>;
```

### bandwidthSchema

The rules for `Bandwidth` on the wire.

```typescript
const bandwidthSchema: Schema<Bandwidth>;
```

### closedEventSchema

The rules for `ClosedEvent` on the wire.

```typescript
const closedEventSchema: Schema<ClosedEvent>;
```

### closedReasonSchema

The rules for `ClosedReason` on the wire.

```typescript
const closedReasonSchema: Schema<ClosedReason>;
```

### consumptionSchema

The rules for `Consumption` on the wire.

```typescript
const consumptionSchema: Schema<Consumption>;
```

### credentialSchema

The rules for `Credential` on the wire.

```typescript
const credentialSchema: Schema<Credential>;
```

### decodeEvent

Reads one event. A comment, and an event that this version does not know, gives undefined.

```typescript
function decodeEvent(event: ApiEvent): NodeEvent | undefined;
```

### decodeEvents

Reads the events of a stream one by one. Leaving the loop closes the stream.

```typescript
function* decodeEvents(stream: ReadableStream<Uint8Array>): AsyncGenerator<ApiEvent, void, undefined>;
```

### decodeValue

Checks a value that is parsed already, for example the payload of a peer, and gives it its type.

```typescript
function decodeValue<T>(schema: Schema<T>, value: unknown): T;
```

### discover

Asks a node for its metadata, at the address that it has on the chain, and proves who wrote it.

```typescript
function discover(options: DiscoverOptions): Promise<Discovered>;
```

### encodeValue

The same value with the names and forms that it has on the wire.

```typescript
function encodeValue<T>(schema: Schema<T>, value: T): unknown;
```

### healthSchema

The rules for `Health` on the wire.

```typescript
const healthSchema: Schema<Health>;
```

### hysteria2MetadataSchema

The rules for `Hysteria2Metadata` on the wire.

```typescript
const hysteria2MetadataSchema: Schema<Hysteria2Metadata>;
```

### hysteria2PeerRequestSchema

The rules for `Hysteria2PeerRequest` on the wire.

```typescript
const hysteria2PeerRequestSchema: Schema<Hysteria2PeerRequest>;
```

### hysteria2PeerResponseSchema

The rules for `Hysteria2PeerResponse` on the wire.

```typescript
const hysteria2PeerResponseSchema: Schema<Hysteria2PeerResponse>;
```

### inboundExtensionsSchema

The rules for `InboundExtensions` on the wire.

```typescript
const inboundExtensionsSchema: Schema<InboundExtensions>;
```

### inboundInfoSchema

The rules for `InboundInfo` on the wire.

```typescript
const inboundInfoSchema: Schema<InboundInfo>;
```

### leaseStateSchema

The rules for `LeaseState` on the wire.

```typescript
const leaseStateSchema: Schema<LeaseState>;
```

### ledgerSchema

The rules for `Ledger` on the wire.

```typescript
const ledgerSchema: Schema<Ledger>;
```

### locationSchema

The rules for `Location` on the wire.

```typescript
const locationSchema: Schema<Location>;
```

### metadataSchema

The rules for `Metadata` on the wire.

```typescript
const metadataSchema: Schema<Metadata>;
```

### newInsecureClient

A client that does not check who the server is. It is only for answers that are signed themselves.

```typescript
function newInsecureClient(baseUrl: string, options: ClientOptions = {}): NodeApi;
```

### newPinnedClient

A client that checks the certificate of the node and signs every request.  Right after a channel was opened, `openSession` may fail with the code `channel_not_open`, because the node has not seen the channel yet. Wait two seconds and ask again with the same channel, a few times. Never open a second one for it.

```typescript
function newPinnedClient(baseUrl: string, options: PinnedClientOptions): NodeApi;
```

### openSessionRequestSchema

The rules for `OpenSessionRequest` on the wire.

```typescript
const openSessionRequestSchema: Schema<OpenSessionRequest>;
```

### openSessionResponseSchema

The rules for `OpenSessionResponse` on the wire.

```typescript
const openSessionResponseSchema: Schema<OpenSessionResponse>;
```

### openVPNMetadataSchema

The rules for `OpenVPNMetadata` on the wire.

```typescript
const openVPNMetadataSchema: Schema<OpenVPNMetadata>;
```

### openVPNPeerRequestSchema

The rules for `OpenVPNPeerRequest` on the wire.

```typescript
const openVPNPeerRequestSchema: Schema<OpenVPNPeerRequest>;
```

### openVPNPeerResponseSchema

The rules for `OpenVPNPeerResponse` on the wire.

```typescript
const openVPNPeerResponseSchema: Schema<OpenVPNPeerResponse>;
```

### peerRequestSchema

The rules for `PeerRequest` on the wire.

```typescript
const peerRequestSchema: Schema<PeerRequest>;
```

### peerResponseSchema

The rules for `PeerResponse` on the wire.

```typescript
const peerResponseSchema: Schema<PeerResponse>;
```

### peersSchema

The rules for `Peers` on the wire.

```typescript
const peersSchema: Schema<Peers>;
```

### positionSchema

The rules for `Position` on the wire.

```typescript
const positionSchema: Schema<Position>;
```

### pricesSchema

The rules for `Prices` on the wire.

```typescript
const pricesSchema: Schema<Prices>;
```

### publicKeySchema

The rules for `PublicKey` on the wire.

```typescript
const publicKeySchema: Schema<Address>;
```

### realityInfoSchema

The rules for `RealityInfo` on the wire.

```typescript
const realityInfoSchema: Schema<RealityInfo>;
```

### releaseTicketsRequestSchema

The rules for `ReleaseTicketsRequest` on the wire.

```typescript
const releaseTicketsRequestSchema: Schema<ReleaseTicketsRequest>;
```

### releasedTicketsSchema

The rules for `ReleasedTickets` on the wire.

```typescript
const releasedTicketsSchema: Schema<ReleasedTickets>;
```

### sendVoucherRequestSchema

The rules for `SendVoucherRequest` on the wire.

```typescript
const sendVoucherRequestSchema: Schema<SendVoucherRequest>;
```

### sendVoucherResponseSchema

The rules for `SendVoucherResponse` on the wire.

```typescript
const sendVoucherResponseSchema: Schema<Position>;
```

### serviceMetadataSchema

The rules for `ServiceMetadata` on the wire.

```typescript
const serviceMetadataSchema: Schema<ServiceMetadata>;
```

### serviceTypeSchema

The rules for `ServiceType` on the wire.

```typescript
const serviceTypeSchema: Schema<string>;
```

### sessionSchema

The rules for `Session` on the wire.

```typescript
const sessionSchema: Schema<Session>;
```

### settlementSchema

The rules for `Settlement` on the wire.

```typescript
const settlementSchema: Schema<Settlement>;
```

### signedMessageSchema

The rules for `SignedMessage` on the wire.

```typescript
const signedMessageSchema: Schema<SignedMessage>;
```

### termsSchema

The rules for `Terms` on the wire.

```typescript
const termsSchema: Schema<Terms>;
```

### ticketUseSchema

The rules for `TicketUse` on the wire.

```typescript
const ticketUseSchema: Schema<TicketUse>;
```

### usageSchema

The rules for `Usage` on the wire.

```typescript
const usageSchema: Schema<Usage>;
```

### v2RayMetadataSchema

The rules for `V2RayMetadata` on the wire.

```typescript
const v2RayMetadataSchema: Schema<V2RayMetadata>;
```

### v2RayPeerRequestSchema

The rules for `V2RayPeerRequest` on the wire.

```typescript
const v2RayPeerRequestSchema: Schema<V2RayPeerRequest>;
```

### v2RayPeerResponseSchema

The rules for `V2RayPeerResponse` on the wire.

```typescript
const v2RayPeerResponseSchema: Schema<V2RayPeerResponse>;
```

### verifyMetadata

Checks the signature, the content and the age of the metadata of a node, and gives the metadata.

```typescript
function verifyMetadata(signed: SignedMessage, options: VerifyMetadataOptions): Promise<Metadata>;
```

### voucherRequestEventSchema

The rules for `VoucherRequestEvent` on the wire.

```typescript
const voucherRequestEventSchema: Schema<VoucherRequestEvent>;
```

### voucherSchema

The rules for `Voucher` on the wire.

```typescript
const voucherSchema: Schema<Voucher>;
```

### wireGuardMetadataSchema

The rules for `WireGuardMetadata` on the wire.

```typescript
const wireGuardMetadataSchema: Schema<WireGuardMetadata>;
```

### wireGuardPeerRequestSchema

The rules for `WireGuardPeerRequest` on the wire.

```typescript
const wireGuardPeerRequestSchema: Schema<WireGuardPeerRequest>;
```

### wireGuardPeerResponseSchema

The rules for `WireGuardPeerResponse` on the wire.

```typescript
const wireGuardPeerResponseSchema: Schema<WireGuardPeerResponse>;
```

### xrayMetadataSchema

The rules for `XrayMetadata` on the wire.

```typescript
const xrayMetadataSchema: Schema<XrayMetadata>;
```

### xrayPeerRequestSchema

The rules for `XrayPeerRequest` on the wire.

```typescript
const xrayPeerRequestSchema: Schema<XrayPeerRequest>;
```

### xrayPeerResponseSchema

The rules for `XrayPeerResponse` on the wire.

```typescript
const xrayPeerResponseSchema: Schema<XrayPeerResponse>;
```

## sentinel-solana-js-sdk/payer

### CREDIT_GRACE_BYTES

How far and how long a node lets a session by the GB go on when the usage has passed the last voucher.

```typescript
const CREDIT_GRACE_BYTES: 88000000n;
```

### CREDIT_GRACE_MS

```typescript
const CREDIT_GRACE_MS: 2000;
```

### EscrowExhaustedError

The deposit does not reach for what the node wants ahead.

```typescript
class EscrowExhaustedError extends Error {
  override readonly name: "EscrowExhaustedError";
  readonly cumulative: bigint | undefined;
  constructor(cumulative?: bigint, options?: ErrorOptions);
}
```

### IN_FLIGHT_FLOOR_BYTES

The node may count this much more than the client, whatever the block: bytes that are still on their way.

```typescript
const IN_FLIGHT_FLOOR_BYTES: 8388608n;
```

### InvalidLedgerError

The record of a node is not signed by the key of this channel.

```typescript
class InvalidLedgerError extends Error {
  override readonly name: "InvalidLedgerError";
  constructor(options?: ErrorOptions);
}
```

### LEAD_CEILING_BYTES

The most that is signed ahead of the usage, when the lead is capped, however slowly the node takes vouchers.

```typescript
const LEAD_CEILING_BYTES: 134217728n;
```

### LEAD_FLOOR_BYTES

The least that is signed ahead of the usage, when the lead is capped.

```typescript
const LEAD_FLOOR_BYTES: 58388608n;
```

### LEAD_REACTION_MS

The time that a lead has to cover at that pace.

```typescript
const LEAD_REACTION_MS: number;
```

### LedgerMismatchError

The record of a node does not fit what the chain says.

```typescript
class LedgerMismatchError extends Error {
  override readonly name: "LedgerMismatchError";
  constructor(options?: ErrorOptions);
}
```

### NodeClaim

What the node says about a session.

```typescript
interface NodeClaim {
  /** All that it wants from the channel, in base units. */
  readonly owed: bigint;
  /** The part of it that is from before this session. */
  readonly settled: bigint;
  readonly usage: Usage;
}
```

### NodePriceChangedError

The node asks for another price than it has on the chain.

```typescript
class NodePriceChangedError extends Error {
  override readonly name: "NodePriceChangedError";
  constructor(options?: ErrorOptions);
}
```

### OwedExceedsPaidError

The node says that more was used than was paid.

```typescript
class OwedExceedsPaidError extends Error {
  override readonly name: "OwedExceedsPaidError";
  constructor(options?: ErrorOptions);
}
```

### OwedMismatchError

What the node wants does not follow from the usage that it names.

```typescript
class OwedMismatchError extends Error {
  override readonly name: "OwedMismatchError";
  constructor(found: bigint, expected: bigint);
}
```

### Payer

Decides during a session when the next voucher is due and for how much. It signs and sends nothing: the caller does, and reports back with `recordIssued`. All times are in milliseconds and come from one clock, best `performance.now()`: after a clock is set back, the pace begins anew.

```typescript
class Payer {
  constructor({ block, escrow, terms, tolerancePercent }: PayerOptions);
  get escrow(): bigint;
  get lead(): bigint;
  get paid(): bigint;
  audit(local: Usage, node: NodeClaim): void;
  backoff(untilMs: number): void;
  capLead(minBlock: bigint, ceiling: bigint): void;
  closing(local: Usage, node: Usage): VoucherDecision;
  counted(local: Usage): VoucherDecision;
  next(local: Usage, node: Usage): VoucherDecision;
  nextAt(local: Usage, node: Usage, nowMs: number): VoucherDecision;
  observeVoucherRtt(ms: number): void;
  opening(owedNow: bigint, minBlock: bigint): bigint;
  raiseEscrow(escrow: bigint): boolean;
  recordIssued(cumulative: bigint): void;
  resume(paid: bigint, settled: bigint): void;
  setVoucherRate(perSecond: bigint | undefined): void;
  slowNode(): {
    readonly limited: boolean;
    readonly p95Ms: number;
};
  spentPaid(local: Usage): boolean;
}
```

### PayerOptions

What a payer needs to know at its start.

```typescript
interface PayerOptions {
  /** The prepaid block, in bytes or seconds, from `prepayBlock`. */
  readonly block: bigint;
  /** The deposit of the channel, in base units, as the chain says. Nothing above it is ever signed. */
  readonly escrow: bigint;
  /** By how many percent the count of the node may be above the own one: a whole number. */
  readonly tolerancePercent: number;
  readonly terms: Terms;
}
```

### SettledChangedError

The part of the channel that was settled before this session has changed.

```typescript
class SettledChangedError extends Error {
  override readonly name: "SettledChangedError";
  constructor(found: bigint, recorded: bigint);
}
```

### SettledExceedsBoundError

The node wants more for earlier sessions than their records allow.

```typescript
class SettledExceedsBoundError extends Error {
  override readonly name: "SettledExceedsBoundError";
  constructor(options?: ErrorOptions);
}
```

### UsageMismatchError

The node counts more usage than the client, by more than two honest counts can differ.

```typescript
class UsageMismatchError extends Error {
  override readonly name: "UsageMismatchError";
  constructor(node: bigint, local: bigint, allowed: bigint);
}
```

### VOUCHER_INTERVAL_MS

The least time between two vouchers, when the node names no rate of its own.

```typescript
const VOUCHER_INTERVAL_MS: 2000;
```

### VoucherDecision

The answer to: is a voucher due, and for how much?

```typescript
interface VoucherDecision {
  /** The amount of the voucher: all that the channel pays from its beginning, not only the new part. */
  readonly cumulative: bigint;
  /** Without it there is nothing to sign now. */
  readonly issue: boolean;
}
```

### paidSeconds

The time a payer by the hour counts as used, in seconds, from three counts of it.  - `elapsed`: by the monotonic clock. It cannot be set, but on Linux it stands still while the computer sleeps. - `wall`: by the wall clock. It counts a sleep, but it can be set, by hand or by the network. - `node`: what the node says.  It is the elapsed time, or the node's count when that is higher, up to the wall time. So a clock that is set forward pays nothing by itself, a clock that is set back does not make an honest node look like one that overcharges, and a sleep is paid. While the clock is ahead, a node can claim up to it.

```typescript
function paidSeconds(elapsed: bigint, wall: bigint, node: bigint): bigint;
```

## sentinel-solana-js-sdk/paymaster

### EstimateMismatchError

The quote names another signer or another payment address than the server gave before.

```typescript
class EstimateMismatchError extends Error {
  override readonly name: "EstimateMismatchError";
  constructor({ paymentAddress, signer }: PayerSigner);
}
```

### FEE_TRANSFER_COMPUTE_UNITS

What the transfer to the paymaster adds to a transaction at most.

```typescript
const FEE_TRANSFER_COMPUTE_UNITS: 10000;
```

### FEE_TRANSFER_OVERHEAD_BYTES

How much longer that transfer makes a transaction at most.

```typescript
const FEE_TRANSFER_OVERHEAD_BYTES: 256;
```

### FeeExceedsMaxError

The paymaster asks for more than the user allows.

```typescript
class FeeExceedsMaxError extends Error {
  override readonly name: "FeeExceedsMaxError";
  constructor(baseUnits: bigint, max: bigint);
}
```

### FeeQuote

What a paymaster asks for one transaction.

```typescript
interface FeeQuote {
  readonly fee: TokenFee;
  readonly instructions: readonly Instruction[];
}
```

### FeeTransfer

How a paymaster is paid back in tokens.

```typescript
interface FeeTransfer {
  /** Stand in for the real transfer until it is quoted. */
  readonly instructions: readonly Instruction[];
  quote(transaction: Transaction, signal?: AbortSignal): Promise<FeeQuote>;
}
```

### Kora

A Kora server that pays the network fees and is paid back in tokens. It counts on a `fetch` that does not try again by itself: otherwise a connection that failed does not prove that the server has nothing, and two payments are possible.

```typescript
class Kora implements Paymaster {
  readonly fallsBack: boolean;
  constructor(rpc: Rpc<GetAccountInfoApi>, config: KoraConfig);
  address(signal?: AbortSignal): Promise<Address>;
  feeTransfer(signer: Address, signal?: AbortSignal): Promise<FeeTransfer | undefined>;
  sign(transaction: Transaction, signal?: AbortSignal): Promise<Transaction>;
}
```

### KoraConfig

Where the Kora server is, and the most that its fee may be.

```typescript
interface KoraConfig {
  readonly apiKey?: string | undefined;
  readonly endpoint: string;
  /** The user pays when the paymaster fails. */
  readonly fallback?: boolean | undefined;
  /** The mint of the token that pays the paymaster. */
  readonly feeToken: string;
  /** The most that one transaction may cost, in base units of the fee token. 0 is no limit. */
  readonly maxFeeBaseUnits: bigint;
}
```

### NotHandedOverError

The promise of a paymaster that nobody has the transaction, for example because its only request never reached a server. `sign` throws it, and only then may the user pay instead. It counts only when it is the error itself, not a cause of one. Never throw it after any request with the transaction has left: the user could pay twice. A paymaster that puts others together must not pass on the one of a later paymaster when it has asked an earlier one to sign.

```typescript
class NotHandedOverError extends Error {
  override readonly name: "NotHandedOverError";
  constructor(cause: unknown);
}
```

### Paymaster

Pays the network fee, and the rent of new accounts, in place of the user.

```typescript
interface Paymaster {
  /** The user pays when the paymaster fails. */
  readonly fallsBack: boolean;
  address(signal?: AbortSignal): Promise<Address>;
  /** Undefined when the paymaster asks for nothing. */
  feeTransfer(signer: Address, signal?: AbortSignal): Promise<FeeTransfer | undefined>;
  /**
   * The user has signed already, so a failure of this call leaves the outcome open. Only a `NotHandedOverError` says
   * that nobody has the transaction. A wrong one can make two payments.
   *
   * It is best to sign only. If you also send the transaction yourself, give back the very signature that you sent: one
   * key can make many good signatures for a message, and a payment under another one looks as if it had expired.
   */
  sign(transaction: Transaction, signal?: AbortSignal): Promise<Transaction>;
}
```

### TokenFee

What a paymaster takes, and in which token.

```typescript
interface TokenFee {
  readonly baseUnits: bigint;
  readonly feeToken: Address;
}
```

## sentinel-solana-js-sdk/providerapi

### APIInfo

`APIInfo` of the provider API. What is taken for one is in `apiInfoSchema`.

```typescript
interface APIInfo {
  readonly urls: readonly string[];
  readonly tlsSha256: string;
}
```

### AddrNotPublicError

The address leads into a private or reserved network.

```typescript
class AddrNotPublicError extends Error {
  override readonly name: "AddrNotPublicError";
  constructor(addr: string);
}
```

### ApiError

A node or a provider refused. Decide on `code`; the message is for people.

```typescript
class ApiError extends Error {
  override readonly name: "ApiError";
  readonly code: string;
  readonly httpStatus: number;
  readonly detail: string;
  constructor({ code, httpStatus, message }: ApiErrorInfo & {
    readonly code: string;
});
}
```

### ApiErrorCode

The codes that a node or a provider can answer with.

```typescript
type ApiErrorCode = keyof typeof API_ERRORS;
```

### ApiTimeoutError

No answer came in time. The server may have done what was asked all the same.

```typescript
class ApiTimeoutError extends Error {
  override readonly name: "ApiTimeoutError";
  constructor(call: string, timeoutMs: number);
}
```

### CallOptions

What a single call can be given.

```typescript
interface CallOptions {
  /** Ends the call, and also a stream that it gave. */
  readonly signal?: AbortSignal | undefined;
}
```

### ClientOptions

How a client reaches its server.

```typescript
interface ClientOptions {
  /**
   * Also takes a server whose address is an IP address in a private or reserved network. Without it such an address is
   * refused before anything is sent. A name that leads to one is not seen here, only by a transport that looks it up.
   */
  readonly allowPrivateAddress?: boolean | undefined;
  /** For a call with all its repeats; for a stream, until it begins. 15 seconds when it is not given. */
  readonly timeoutMs?: number | undefined;
  /** `fetch` when it is not given. */
  readonly transport?: HttpTransport | undefined;
}
```

### DiscoverOptions

The provider to ask, and what its answer is checked against.

```typescript
interface DiscoverOptions extends ClientOptions {
  /** Says whether the operator may sign for the owner, normally the program client. */
  readonly grants?: GrantSource | undefined;
  /** The local clock when it is not given. */
  readonly now?: Date | undefined;
  readonly programId: Address;
  /** The provider as it is on the chain. */
  readonly provider: Pick<Provider, 'owner' | 'uri' | 'uriLen'>;
  readonly providerAddress: Address;
  readonly signal?: AbortSignal | undefined;
}
```

### Discovered

Metadata that is proved, and where it came from.

```typescript
interface Discovered {
  readonly metadata: Metadata;
  readonly url: PeerUrl;
}
```

### Health

`Health` of the provider API. What is taken for one is in `healthSchema`.

```typescript
interface Health {
  readonly status: 'ok';
  readonly version: string;
}
```

### HttpTransport

Makes one request. It must not follow a redirect and must not repeat anything.

```typescript
type HttpTransport = (request: HttpRequest) => Promise<Response>;
```

### InvalidHostnameError

The text is no host name.

```typescript
class InvalidHostnameError extends Error {
  override readonly name: "InvalidHostnameError";
  constructor(detail: string);
}
```

### InvalidPeerUrlError

The text is no address of a node or a provider.

```typescript
class InvalidPeerUrlError extends Error {
  override readonly name: "InvalidPeerUrlError";
  constructor(part: string, raw: string);
}
```

### InvalidResponseError

The answer does not have the form that the API promises.

```typescript
class InvalidResponseError extends Error {
  readonly detail: string;
  override readonly name: "InvalidResponseError";
  constructor(detail: string, { place, ...options }: ErrorOptions & {
    readonly place?: string;
} = {});
}
```

### IssueTicketRequest

`IssueTicketRequest` of the provider API. What is taken for one is in `issueTicketRequestSchema`.

```typescript
interface IssueTicketRequest {
  readonly ticketRequest: string;
}
```

### IssueTicketResponse

`IssueTicketResponse` of the provider API. What is taken for one is in `issueTicketResponseSchema`.

```typescript
interface IssueTicketResponse {
  readonly ticket: string;
  readonly expiresAt: bigint;
  readonly dataCapBytes: bigint;
}
```

### Metadata

`Metadata` of the provider API. What is taken for one is in `metadataSchema`.

```typescript
interface Metadata {
  readonly version: number;
  readonly programId: Address;
  readonly provider: Address;
  readonly owner: Address;
  readonly operator: Address;
  readonly issuedAt: bigint;
  readonly expiresAt: bigint;
  readonly api: APIInfo;
  readonly nodes: readonly Address[];
  readonly plans: readonly Address[];
  readonly sdkVersion: string;
}
```

### Nodes

`Nodes` of the provider API. What is taken for one is in `nodesSchema`.

```typescript
interface Nodes {
  readonly nodes: readonly RosterNode[];
}
```

### PinUnsupportedError

The certificate of the server must be checked, and the transport in use cannot do that.

```typescript
class PinUnsupportedError extends Error {
  override readonly name: "PinUnsupportedError";
  constructor();
}
```

### PinnedClientOptions

How to reach a provider whose certificate is known.

```typescript
interface PinnedClientOptions extends Omit<ClientOptions, 'transport'> {
  /** The SHA-256 of the certificate, from the metadata of the provider. */
  readonly fingerprint: string;
  /** It must check the certificate. `fetch` cannot. */
  readonly transport: HttpTransport;
}
```

### ProviderApi

The calls of the provider API. Each one gives the answer, or throws an `ApiError` with what the server said.

```typescript
class ProviderApi {
  constructor(caller: ApiCaller);
  getHealth(options?: CallOptions): Promise<Health>;
  getMetadata(options?: CallOptions): Promise<SignedMessage>;
  getNodes(options?: CallOptions): Promise<Nodes>;
  getPlanNodes(plan: Address, options?: CallOptions): Promise<Nodes>;
  issueTicket(body: IssueTicketRequest, options?: CallOptions): Promise<IssueTicketResponse>;
}
```

### ResponseTooLargeError

The answer is larger than what is read.

```typescript
class ResponseTooLargeError extends Error {
  override readonly name: "ResponseTooLargeError";
  constructor(detail: string);
}
```

### RosterNode

`RosterNode` of the provider API. What is taken for one is in `rosterNodeSchema`.

```typescript
interface RosterNode {
  readonly node: Address;
  readonly live: boolean;
  readonly probedAt: bigint;
  readonly lease?: Address;
}
```

### UnexpectedRedirectError

The server sent the request somewhere else. It is not followed: it may hold a key or a signature.

```typescript
class UnexpectedRedirectError extends Error {
  override readonly name: "UnexpectedRedirectError";
  constructor(detail?: string, options?: ErrorOptions);
}
```

### UnexpectedStatusError

The server answered with an HTTP status that says nothing more.

```typescript
class UnexpectedStatusError extends Error {
  override readonly name: "UnexpectedStatusError";
  readonly status: number;
  constructor(status: number, options?: ErrorOptions);
}
```

### VerifyMetadataOptions

What the metadata of a provider is checked against.

```typescript
interface VerifyMetadataOptions {
  readonly grants?: GrantSource | undefined;
  readonly now: Date;
  readonly owner: Address;
  readonly programId: Address;
  readonly providerAddress: Address;
  readonly signal?: AbortSignal | undefined;
}
```

### apiInfoSchema

The rules for `APIInfo` on the wire.

```typescript
const apiInfoSchema: Schema<APIInfo>;
```

### discover

Asks a provider for its metadata, at the address that it has on the chain, and proves who wrote it.

```typescript
function discover(options: DiscoverOptions): Promise<Discovered>;
```

### healthSchema

The rules for `Health` on the wire.

```typescript
const healthSchema: Schema<Health>;
```

### issueTicketRequestSchema

The rules for `IssueTicketRequest` on the wire.

```typescript
const issueTicketRequestSchema: Schema<IssueTicketRequest>;
```

### issueTicketResponseSchema

The rules for `IssueTicketResponse` on the wire.

```typescript
const issueTicketResponseSchema: Schema<IssueTicketResponse>;
```

### metadataSchema

The rules for `Metadata` on the wire.

```typescript
const metadataSchema: Schema<Metadata>;
```

### newInsecureClient

A client that does not check who the server is. It is only for answers that are signed themselves.

```typescript
function newInsecureClient(baseUrl: string, options: ClientOptions = {}): ProviderApi;
```

### newPinnedClient

A client that checks the certificate of the provider.

```typescript
function newPinnedClient(baseUrl: string, options: PinnedClientOptions): ProviderApi;
```

### nodesSchema

The rules for `Nodes` on the wire.

```typescript
const nodesSchema: Schema<Nodes>;
```

### publicKeySchema

The rules for `PublicKey` on the wire.

```typescript
const publicKeySchema: Schema<Address>;
```

### rosterNodeSchema

The rules for `RosterNode` on the wire.

```typescript
const rosterNodeSchema: Schema<RosterNode>;
```

### signedMessageSchema

The rules for `SignedMessage` on the wire.

```typescript
const signedMessageSchema: Schema<SignedMessage>;
```

### verifyMetadata

Checks the signature, the content and the age of the metadata of a provider, and gives the metadata.

```typescript
function verifyMetadata(signed: SignedMessage, options: VerifyMetadataOptions): Promise<Metadata>;
```

## sentinel-solana-js-sdk/testing

### encodeEvent

Writes an event as a node does, for tests of code that reads it.

```typescript
function encodeEvent({ data, name }: Pick<ApiEvent, 'data' | 'name'>): Uint8Array;
```

### eventComment

Writes a comment as a node does to show that it is still there.

```typescript
function eventComment(text: string): Uint8Array;
```

### signMessage

Signs a value as a node or provider does, for tests of code that reads it.

```typescript
function signMessage(signer: MessagePartialSigner, domain: Domain, value: unknown): Promise<SignedMessage>;
```

### signNodeMetadata

Signs metadata as a node does, for tests of code that reads it.

```typescript
function signNodeMetadata(signer: MessagePartialSigner, metadata: nodeapi.Metadata): Promise<SignedMessage>;
```

### signProviderMetadata

Signs metadata as a provider does, for tests of code that reads it.

```typescript
function signProviderMetadata(signer: MessagePartialSigner, metadata: providerapi.Metadata): Promise<SignedMessage>;
```

### signTicket

Signs a ticket as a provider does, for tests of code that reads it.

```typescript
function signTicket(signer: MessagePartialSigner, ticket: Ticket): Promise<SignedTicket>;
```
