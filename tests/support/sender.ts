// What the tests of the send code share: a sender on a fake chain, and instructions to send.
import { AccountRole, address, generateKeyPairSigner } from '@solana/kit';
import type { Address, Instruction, KeyPairSigner } from '@solana/kit';
import { afterAll, expect } from 'vitest';

import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { Sender } from '../../src/tx/tx.js';
import type { SenderOptions, TxConfig } from '../../src/tx/tx.js';
import { blockhashOf, FakeRpc } from './fake-rpc.js';

export const SYSTEM = address('11111111111111111111111111111111');

const fakes: FakeRpc[] = [];
afterAll(() => {
  for (const fake of fakes) fake.close();
});

export interface Setup {
  readonly fake: FakeRpc;
  readonly logs: string[];
  readonly newSender: (config?: Partial<TxConfig>, options?: Partial<SenderOptions>) => Sender;
  readonly signer: KeyPairSigner;
}

/** The error that a call ends with. */
export async function failure(call: Promise<unknown>): Promise<Error> {
  return call.then(
    () => expect.fail('the call should have failed'),
    (error: unknown) => error as Error,
  );
}

export function instruction(programAddress: Address, data = new Uint8Array()): Instruction {
  return { accounts: [], data, programAddress };
}

/** Gives every try a new blockhash, as the real chain does: a second signature is then a second payment. */
export function newBlockhashEachTry(fake: FakeRpc): void {
  let simulations = 0;
  fake.simulate = () => {
    simulations += 1;
    fake.blockhash = blockhashOf(simulations);
    return { unitsConsumed: 5_000 };
  };
}

export async function setUp(): Promise<Setup> {
  const [fake, signer] = await Promise.all([FakeRpc.start(), generateKeyPairSigner()]);
  fakes.push(fake);
  const logs: string[] = [];
  const newSender: Setup['newSender'] = (config = {}, options = {}) =>
    new Sender({
      client: fake.client,
      config: { retryDelayMs: 0, ...config },
      log: (message) => logs.push(message),
      network: { mint: SYSTEM, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS },
      ...options,
    });
  return { fake, logs, newSender, signer };
}

/** A transfer of one lamport. */
export function transfer(from: Address, to: Address, lamports = 1n): Instruction {
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, 2, true);
  view.setBigUint64(4, lamports, true);
  const accounts = [
    { address: from, role: AccountRole.WRITABLE_SIGNER },
    { address: to, role: AccountRole.WRITABLE },
  ];
  return { accounts, data, programAddress: SYSTEM };
}
