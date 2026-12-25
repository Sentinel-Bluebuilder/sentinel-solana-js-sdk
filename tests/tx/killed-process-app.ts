// Runs examples/pay-once.ts as a process of its own, for killed-process.test.ts. It pays one bill: a lamport to an account
// that nobody else pays. It ends with 0 when the bill is paid, and with PENDING when it may not pay now.
//
//   node killed-process-app.cjs <folder> <address of the chain> <port of the lock> <account> <where to stop>
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as wait } from 'node:timers/promises';
import { inspect } from 'node:util';

import { AccountRole, address, createKeyPairSignerFromPrivateKeyBytes, type Instruction } from '@solana/kit';

import { FileJournal, PaymentPendingError } from '../../examples/pay-once.js';
import { DVPN_PROGRAM_ADDRESS } from '../../src/generated/dvpn/index.js';
import { defaultRpcConfig, newClient, Sender } from '../../src/index.js';

const PENDING = 3;
// Not from the helpers of the tests: they need the test runner, and this is a process without one.
const SYSTEM = address('11111111111111111111111111111111');
/** A transfer of one lamport, in the bytes of the system program. */
const ONE_LAMPORT = Uint8Array.of(2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0);

const [folder = '', url = '', lockPort = '', account = '', stopAt = ''] = process.argv.slice(2);

/** Stops for ever when the answer to the payment is there, before the example can write that down. */
function stopWhenAnswered(): void {
  const send = Reflect.get(Sender.prototype, 'send');
  Sender.prototype.send = async function (this: Sender, ...payment) {
    const receipt = await send.apply(this, payment);
    process.stdout.write('answered\n');
    return wait(2 ** 30, receipt);
  };
}

async function main(): Promise<void> {
  if (stopAt === 'answered') stopWhenAnswered();
  const signer = await createKeyPairSignerFromPrivateKeyBytes(readFileSync(join(folder, 'key')));
  const client = newClient(defaultRpcConfig('localnet', { url, wsUrl: url.replace('http', 'ws') }));
  const network = { mint: SYSTEM, name: 'localnet', programId: DVPN_PROGRAM_ADDRESS } as const;
  const journal = new FileJournal({ client, folder, lockPort: Number(lockPort), network });

  const to = address(account);
  const instruction: Instruction = {
    accounts: [
      { address: signer.address, role: AccountRole.WRITABLE_SIGNER },
      { address: to, role: AccountRole.WRITABLE },
    ],
    data: ONE_LAMPORT,
    programAddress: SYSTEM,
  };
  const isPaid = async (slot: bigint): Promise<boolean> => {
    const options = { commitment: 'confirmed', encoding: 'base64', minContextSlot: slot } as const;
    return (await client.rpc.getAccountInfo(to, options).send()).value !== null;
  };
  await journal.pay({ bill: 'bill 7', instructions: [instruction], isPaid, signer });
}

main().catch((error: unknown) => {
  process.exitCode = error instanceof PaymentPendingError ? PENDING : 1;
  if (process.exitCode === 1) process.stderr.write(`${inspect(error)}\n`);
});
