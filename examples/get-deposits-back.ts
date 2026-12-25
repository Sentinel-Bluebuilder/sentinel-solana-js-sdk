// Gets back what is left in the channels of a wallet, up to the wallet itself. Call it when no session is running.
import type { Address, Instruction, TransactionSigner } from '@solana/kit';
import type { Client, User } from 'sentinel-solana-js-sdk';
import { findUserPda, POSITION_MODE_STREAM, POSITION_STATUS_OPEN } from 'sentinel-solana-js-sdk/dvpn';
import { channelOwnerFilter } from 'sentinel-solana-js-sdk/dvpn/filters';

export interface Deposits {
  readonly programId: Address;
  readonly read: Client;
  /** For example `(instruction) => sender.send(me, [instruction])`. */
  readonly send: (instruction: Instruction) => Promise<{ readonly slot: bigint }>;
  readonly signer: TransactionSigner;
  readonly user: User;
}

/**
 * Does all that can be done now. It gives the time from which the next call can do more, in Unix seconds, or `undefined`
 * when nothing is left: a channel with vouchers closes only after a wait, in which the node redeems its last voucher.
 *
 * It keeps nothing, and needs no record of its payments: each call looks at the chain first, and no step can be done twice
 * there. So call it again after an error, a crash or a new start of the app.
 */
export async function getDepositsBack({ programId, read, send, signer, user }: Deposits): Promise<bigint | undefined> {
  const owner = signer.address;
  const [account] = await findUserPda({ owner }, { programAddress: programId });
  const waitSeconds = BigInt((await read.config()).channelCloseGraceSeconds);
  const ends: bigint[] = [];
  let slot = 0n;

  for (const { address: channel, value } of await read.channels.find([channelOwnerFilter(owner)])) {
    const { closeStartedAt, mode, node, rentRecipient, status } = value;
    if (mode !== POSITION_MODE_STREAM && status === POSITION_STATUS_OPEN) {
      await send(await user.startCloseChannel({ channel, signer }));
      ends.push((await read.chainTime()) + waitSeconds);
    } else if (mode !== POSITION_MODE_STREAM && (await read.chainTime()) < closeStartedAt + waitSeconds) {
      ends.push(closeStartedAt + waitSeconds);
    } else {
      ({ slot } = await send(await user.closeChannel({ channel, node, rentRecipient, signer, user: account })));
    }
  }

  // The rest of every channel is in the balance now. At least as new as the last closing, or it could be missing here.
  const [found] = await read.users.fetchMaybeBatch([account], { minContextSlot: slot });
  if (found && found.value.balance > 0n) {
    const { rentRecipient } = found.value;
    await send(await user.withdrawBalance({ owner, rentRecipient, signer }));
  }
  return ends.length === 0 ? undefined : ends.reduce((first, end) => (end < first ? end : first));
}
