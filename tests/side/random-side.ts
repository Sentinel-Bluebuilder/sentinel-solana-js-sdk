// Random input for the sums, tickets and vouchers of both sides, and random answers of the two APIs. Every input is a list
// of texts, so that nothing is rounded on the way, and the same seed gives the same input again.
import { address, createKeyPairSignerFromPrivateKeyBytes, getAddressDecoder } from '@solana/kit';
import type { Address, ReadonlyUint8Array } from '@solana/kit';
import * as fc from 'fast-check';

import {
  decodeTicket,
  encodeSignedTicket,
  encodeSignedTicketRequest,
  hashTicket,
  signTicketRequest,
} from '../../src/auth/ticket.js';
import type { Nonce } from '../../src/auth/request.js';
import { streamAccrued } from '../../src/program/program.js';
import { headroom, owed, parseBasis, tolerance } from '../../src/session/session.js';
import { estimatePriorityFee } from '../../src/tx/priority-fee.js';
import { channelMessage, leaseMessage, sign, verify } from '../../src/voucher/voucher.js';

const KEY_BYTES = 32;
const MAX_FEE_SAMPLES = 25;
const MAX_I64 = 2n ** 63n - 1n;
const MAX_PERCENT = 255;
const MAX_U32 = 2 ** 32 - 1;
const MAX_U64 = 2n ** 64n - 1n;
const NONCE_BYTES = 16;
const SIGNATURE_BYTES = 64;
const TICKET_BYTES = 266;

/** What a side says when it takes the input for wrong. */
export const REFUSED = 'refused';

/** What the Go program says when an answer names a service that it does not have. */
export const UNKNOWN_SERVICE = 'unknown-service';

export type Input = readonly string[];

/** One function of both sides: which input it gets, and what this SDK makes of it. */
interface Area {
  readonly inputs: fc.Arbitrary<Input>;
  readonly play: (...input: string[]) => Promise<string> | string;
}

const bytes = (size: number): fc.Arbitrary<string> =>
  fc.uint8Array({ maxLength: size, minLength: size }).map((all) => Buffer.from(all).toString('hex'));
const key = bytes(KEY_BYTES);
const pubkey = key.map((hex) => getAddressDecoder().decode(fromHex(hex)) as string);

/** Mostly near the places where a sum changes its form: small, a power of two, the largest. */
const u64 = fc
  .oneof(
    fc.bigInt({ max: 5_000n, min: 0n }),
    fc.bigInt({ max: MAX_U64, min: 0n }),
    fc.bigInt({ max: MAX_U64, min: MAX_U64 - 100n }),
    fc
      .tuple(fc.integer({ max: 63, min: 0 }), fc.integer({ max: 2, min: -2 }))
      .map(([power, more]) => 2n ** BigInt(power) + BigInt(more)),
    fc.constantFrom(3_600n, 1_000_000n, 1_000_000_000n, 1_000_000_001n, 9_007_199_254_740_993n),
  )
  .map((value) => String(value < 0n ? 0n : value));
const i64 = fc
  .oneof(
    fc.bigInt({ max: MAX_I64, min: -MAX_I64 - 1n }),
    fc.bigInt({ max: 1_800_007_200n, min: 1_800_000_000n }),
    fc.constantFrom(0n, -1n, 1n, MAX_I64, -MAX_I64 - 1n),
  )
  .map(String);
const u8 = fc.integer({ max: MAX_PERCENT, min: 0 }).map(String);
const basis = fc.constantFrom('per_gb', 'per_hour');

/** A slot comes only once: which of two entries of one slot is the newer one, nobody can say. */
const fees = fc
  .uniqueArray(fc.tuple(u64, fc.oneof(u64, fc.integer({ max: 3_000, min: 900 }).map(String))), {
    maxLength: MAX_FEE_SAMPLES,
    selector: ([slot]) => slot,
  })
  .map((samples) => samples.map((sample) => sample.join(':')).join(','));

/** The text of a ticket, most of them with one thing wrong. */
const ticketText = fc
  .tuple(
    fc.uint8Array({ maxLength: TICKET_BYTES, minLength: TICKET_BYTES }),
    fc.constantFrom(1, 1, 1, 0, 2),
    fc.constantFrom('', '', 'shorter', 'longer', 'break', 'letter', 'unpadded', 'other alphabet', 'last bits'),
    fc.nat({ max: 350 }),
  )
  .map(([raw, version, fault, place]) => {
    raw[0] = version;
    const text = Buffer.from(raw).toString('base64');
    switch (fault) {
      case 'shorter':
        return Buffer.from(raw.slice(0, place)).toString('base64');
      case 'longer':
        return Buffer.concat([raw, raw.slice(0, (place % 9) + 1)]).toString('base64');
      case 'break':
        return `${text.slice(0, place)}${place % 2 === 0 ? '\r\n' : '\n'}${text.slice(place)}`;
      case 'letter':
        return `${text.slice(0, place)}${' -_=\u00e9\t'[place % 6] ?? ''}${text.slice(place + 1)}`;
      case 'unpadded':
        return text.replace(/=+$/, '');
      case 'other alphabet':
        return Buffer.from(raw).toString('base64url');
      case 'last bits':
        return text.replace(/.(=+)$/, '/$1');
      case '':
        return text;
    }
  });

export const AREAS: Readonly<Record<string, Area>> = {
  accrued: {
    inputs: fc.tuple(u64, u64, u64, i64, i64),
    play: (escrow = '', streamBase = '', ratePerHour = '', startedAt = '', now = '') =>
      String(
        streamAccrued(
          {
            escrow: BigInt(escrow),
            ratePerHour: BigInt(ratePerHour),
            startedAt: BigInt(startedAt),
            streamBase: BigInt(streamBase),
          },
          BigInt(now),
        ),
      ),
  },
  headroom: {
    inputs: fc.tuple(u64, u64),
    play: (paid = '', due = '') => String(headroom(BigInt(paid), BigInt(due))),
  },
  owed: {
    inputs: fc.tuple(basis, u64, u64),
    play: (name = '', price = '', amount = '') => String(owed(parseBasis(name), BigInt(price), BigInt(amount))),
  },
  priorityFee: {
    inputs: fc.tuple(fees, fc.oneof(fc.nat({ max: 1_400_000 }), fc.nat({ max: MAX_U32 })).map(String), u64),
    play: (samples = '', units = '', maxFee = '') =>
      String(estimatePriorityFee(readSamples(samples), Number(units), BigInt(maxFee))),
  },
  signature: {
    // The place says which byte of the signature is changed; 64 changes none.
    inputs: fc.tuple(key, u64, i64, fc.nat({ max: 2 * SIGNATURE_BYTES })).map(([...input]) => input.map(String)),
    play: async (seed = '', cumulative = '', openedAt = '', place = '') => {
      const signer = await signerOf(seed);
      const message = channelMessage(signer.address, BigInt(openedAt), BigInt(cumulative));
      const { signature } = await sign(signer, message);
      const changed = new Uint8Array(signature);
      const at = Number(place);
      if (at < SIGNATURE_BYTES) changed[at] = (changed[at] ?? 0) ^ 1;
      await verify(signer.address, message, changed);
      return hexOf(changed);
    },
  },
  ticket: {
    inputs: ticketText.map((text) => [text]),
    play: async (text = '') => {
      const signed = decodeTicket(text);
      return `${encodeSignedTicket(signed)} ${hexOf(await hashTicket(signed.ticket))}`;
    },
  },
  ticketRequest: {
    inputs: fc.tuple(key, u8, pubkey, pubkey, pubkey, i64, bytes(NONCE_BYTES)),
    play: async (seed = '', version = '', ...rest) => {
      const [subscription = '', node = '', provider = '', requestedUnix = '', nonce = ''] = rest;
      const request = {
        node: address(node),
        nonce: fromHex(nonce) as Nonce,
        provider: address(provider),
        requestedUnix: BigInt(requestedUnix),
        subscription: address(subscription),
        version: Number(version),
      };
      return encodeSignedTicketRequest(await signTicketRequest(await signerOf(seed), request));
    },
  },
  tolerance: {
    inputs: fc.tuple(u64, u64, u8),
    play: (local = '', block = '', percent = '') => String(tolerance(BigInt(local), BigInt(block), Number(percent))),
  },
  voucher: {
    inputs: fc.tuple(key, fc.constantFrom('channel', 'lease'), pubkey, i64, u64),
    play: async (seed = '', kind = '', subject = '', openedAt = '', cumulative = '') => {
      const build = kind === 'lease' ? leaseMessage : channelMessage;
      const message = build(subject as Address, BigInt(openedAt), BigInt(cumulative));
      const { cumulativeAmount, signature } = await sign(await signerOf(seed), message);
      return `${hexOf(message)} ${String(cumulativeAmount)} ${hexOf(signature)}`;
    },
  },
};

/** What stands in place of a part of a good answer. Some of it is good, some only looks so. */
const PIECES = [
  ...['0', '-0', '-1', '1.0', '1.5', '1e2', '1E+2', '1e-2', '01', '+1', '.5', '1.', 'NaN', 'null', 'true', 'nul'],
  ...['18446744073709551615', '18446744073709551616', '9223372036854775807', '9223372036854775808'],
  ...['""', '"x"', '"open"', '"\\u006fpen"', '"\\ud800"', '"\\x"', '"\u00e9"', '"\t"', "'x'", '"status"'],
  ...['{}', '[]', '{', '}', '[', ']', ',', ':', ' ', '\n', '\u00a0', '\ufeff', '//', '\u0000', ''],
];

/** This SDK reads whole numbers that are written with an exponent, and -0, everywhere. */
export const SPELLING = 'any-spelling-of-a-whole-number';

/** This SDK refuses an answer with a whole number of more digits, wherever it is, also in what nobody has read yet. */
export const LONG_NUMBER = 'a-whole-number-of-more-than-1000-digits';
const MOST_DIGITS = 1_000;

/** Good answers of a call with up to three parts of them replaced, repeated or left out. */
export function answersLike(goods: readonly string[]): fc.Arbitrary<string> {
  const change = fc.tuple(
    fc.nat(),
    fc.constantFrom('replace', 'replace', 'repeat', 'before'),
    fc.constantFrom(...PIECES),
  );
  return fc.tuple(fc.constantFrom(...goods), fc.array(change, { maxLength: 3 })).map(([good, changes]) => {
    const parts = good.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
    for (const [where, how, piece] of changes) {
      const at = where % parts.length;
      const part = parts[at] ?? '';
      if (how === 'replace') parts[at] = piece;
      else parts[at] = how === 'repeat' ? `${part}${part}` : `${piece}${part}`;
    }
    return parts.join('');
  });
}

/** The same answer with its whole numbers in digits only: 1e2 is 100 and -0 is 0. Text in quotes stays as it is. */
export function inDigits(answer: string): string {
  const wholeNumber = /"(?:[^"\\]|\\.)*"|(?<![\d.eE+-])(-?(?:0|[1-9]\d*))(?:[eE]\+?(\d{1,3}))?(?![\d.eE])/g;
  return answer.replace(wholeNumber, (all: string, units: string | undefined, zeros = '0') => {
    if (units === undefined) return all;
    return /^-?0$/.test(units) ? '0' : units + '0'.repeat(Number(zeros));
  });
}

/** The same answer with each whole number that is too long as a text, so that it can be read at all. */
export function longAsText(answer: string): string {
  const wholeNumber = /"(?:[^"\\]|\\.)*"|(?<![\d.eE+-])-?(\d+)(?:[eE]\+?(\d+))?(?![\d.eE])/g;
  return answer.replace(wholeNumber, (all: string, units: string | undefined, zeros = '0') =>
    (units ?? '').length + Number(zeros) > MOST_DIGITS ? JSON.stringify(all) : all,
  );
}

/** This SDK takes each service name that is well formed. */
export const ANY_SERVICE = 'any-well-formed-service-name';

/** The same answer, or what a side made of it, with a service that both know. */
export function withKnownService(answer: string): string {
  return answer.replace(/"type":"(?:[^"\\]|\\.)*"/g, '"type":"xray"');
}

/** What this SDK makes of each input. */
export async function playArea({ play }: Area, inputs: readonly Input[]): Promise<readonly string[]> {
  const results: string[] = [];
  for (const input of inputs) {
    try {
      results.push(await play(...input));
    } catch {
      results.push(REFUSED); // whether both refuse is what is asked; why is for the tests of each function
    }
  }
  return results;
}

/** The inputs whose results differ, with the results: the first few are enough to find the reason. */
export function unequal(
  inputs: readonly unknown[],
  js: readonly string[],
  go: readonly string[],
  most = 5,
): readonly object[] {
  if (inputs.length !== js.length || js.length !== go.length) {
    throw new Error(`${String(inputs.length)} inputs, JS ${String(js.length)} and Go ${String(go.length)} results`);
  }
  return inputs.flatMap((input, i) => (js[i] === go[i] ? [] : [{ go: go[i], input, js: js[i] }])).slice(0, most);
}

function fromHex(hex: string): Uint8Array {
  return new Uint8Array(Buffer.from(hex, 'hex'));
}

function hexOf(all: ReadonlyUint8Array): string {
  return Buffer.from(new Uint8Array(all)).toString('hex');
}

function readSamples(text: string): { readonly prioritizationFee: bigint; readonly slot: bigint }[] {
  if (text === '') return [];
  return text.split(',').map((sample) => {
    const [slot = '', fee = ''] = sample.split(':');
    return { prioritizationFee: BigInt(fee), slot: BigInt(slot) };
  });
}

function signerOf(seed: string): ReturnType<typeof createKeyPairSignerFromPrivateKeyBytes> {
  return createKeyPairSignerFromPrivateKeyBytes(fromHex(seed));
}
