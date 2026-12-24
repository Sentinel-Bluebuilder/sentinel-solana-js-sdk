// A version 1 transaction message like the ones that the sender makes.
import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  pipe,
  setTransactionMessageComputeUnitLimit,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageLoadedAccountsDataSizeLimit,
} from '@solana/kit';
import type {
  Address,
  Blockhash,
  Instruction,
  TransactionMessage,
  TransactionMessageWithBlockhashLifetime,
  TransactionMessageWithFeePayer,
} from '@solana/kit';

import { blockhashOf } from './fake-rpc.js';
import { transfer } from './sender.js';

const LIFETIME = { blockhash: blockhashOf(1) as Blockhash, lastValidBlockHeight: 1n };

export function newMessage(
  payer: Address,
  instructions: readonly Instruction[] = [transfer(payer, payer)],
): TransactionMessage & TransactionMessageWithBlockhashLifetime & TransactionMessageWithFeePayer {
  return pipe(
    createTransactionMessage({ version: 1 }),
    (message) => setTransactionMessageComputeUnitLimit(200_000, message),
    (message) => setTransactionMessageLoadedAccountsDataSizeLimit(65_536, message),
    (message) => setTransactionMessageFeePayer(payer, message),
    (message) => setTransactionMessageLifetimeUsingBlockhash(LIFETIME, message),
    (message) => appendTransactionMessageInstructions(instructions, message),
  );
}
