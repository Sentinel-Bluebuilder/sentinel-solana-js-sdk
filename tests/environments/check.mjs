// What has to work wherever the package runs: T8/node-22, T8/node-24, T8/node-26, T8/bun, T8/chromium, T8/firefox and
// T8/webkit. It imports the built package by its name, as an app does, and nothing that only one runtime has.
/* global fetch */
import {
  appendTransactionMessageInstruction,
  createSignableMessage,
  createSolanaRpc,
  createTransactionMessage,
  fetchEncodedAccount,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getTransactionDecoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  verifySignature,
} from '@solana/kit';
import { DISTRIBUTOR_PROGRAM_ADDRESS } from 'sentinel-solana-js-sdk/distributor';
import {
  decodeChannel,
  DVPN_PROGRAM_ADDRESS,
  getStartCloseChannelInstructionAsync,
  START_CLOSE_CHANNEL_DISCRIMINATOR,
} from 'sentinel-solana-js-sdk/dvpn';
import { channelOwnerFilter } from 'sentinel-solana-js-sdk/dvpn/filters';

import { CHANNEL, channelAddress, LARGEST_U64 } from './channel.mjs';

/** Runs every step against the server at this address and gives the names of the steps. The first wrong one throws. */
export async function check(origin) {
  const done = [];
  for (const [name, step] of Object.entries(STEPS)) {
    try {
      await step(origin);
    } catch (error) {
      throw new Error(`${name}: ${String(error)}`, { cause: error });
    }
    done.push(name);
  }
  return done;
}

const STEPS = {
  'an account is found, read and decoded': async (origin) => {
    const { data, exists, lamports } = await readChannel(origin);
    same('exists', exists, true);
    same('lamports', lamports, LARGEST_U64);
    same('escrow', data.escrow, CHANNEL.escrow);
    same('openedAt', data.openedAt, CHANNEL.openedAt);
    same('owner', data.owner, CHANNEL.owner);
  },

  // T8/compressed-answers
  'the answer was asked for and sent compressed': async (origin) => {
    await readChannel(origin);
    const { acceptEncoding, contentEncoding } = await (await fetch(`${origin}/last`)).json();
    same('asked for gzip', /\bgzip\b/.test(acceptEncoding), true);
    same('content-encoding', contentEncoding, 'gzip');
  },

  'a filter names the bytes of the field': () => {
    const { bytes, offset } = channelOwnerFilter(CHANNEL.owner);
    same('offset', offset, 40);
    same('bytes', String(bytes), String(new Uint8Array(32).fill(4)));
  },

  'a message is signed, and another one is refused': async () => {
    const signer = await generateKeyPairSigner();
    const content = new Uint8Array(80).fill(7);
    const [signatures] = await signer.signMessages([createSignableMessage(content)]);
    const { publicKey } = signer.keyPair;
    same('good', await verifySignature(publicKey, signatures[signer.address], content), true);
    same('another message', await verifySignature(publicKey, signatures[signer.address], content.fill(8)), false);
  },

  'an instruction is built and signed': async () => {
    const signer = await generateKeyPairSigner();
    const instruction = await getStartCloseChannelInstructionAsync({ channel: await channelAddress(), signer });
    same('program', instruction.programAddress, DVPN_PROGRAM_ADDRESS);
    same('data', String(instruction.data), String(START_CLOSE_CHANNEL_DISCRIMINATOR));

    const lifetime = { blockhash: CHANNEL.node, lastValidBlockHeight: 1n };
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (empty) => setTransactionMessageFeePayerSigner(signer, empty),
      (paid) => setTransactionMessageLifetimeUsingBlockhash(lifetime, paid),
      (living) => appendTransactionMessageInstruction(instruction, living),
    );
    const wire = getBase64EncodedWireTransaction(await signTransactionMessageWithSigners(message));
    const { messageBytes, signatures } = getTransactionDecoder().decode(getBase64Encoder().encode(wire));
    const good = await verifySignature(signer.keyPair.publicKey, signatures[signer.address], messageBytes);
    same('signature', good, true);
  },

  'the second program is there too': () => {
    same('another address', DISTRIBUTOR_PROGRAM_ADDRESS !== DVPN_PROGRAM_ADDRESS, true);
  },
};

async function readChannel(origin) {
  const rpc = createSolanaRpc(`${origin}/rpc`);
  return decodeChannel(await fetchEncodedAccount(rpc, await channelAddress()));
}

function same(what, got, wanted) {
  if (got !== wanted) throw new Error(`${what} is ${String(got)}, not ${String(wanted)}`);
}
