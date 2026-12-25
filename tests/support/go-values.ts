// Values that the Go program of vectors/ wrote, in the form of the generated clients.
import { address } from '@solana/kit';

import { fromHex } from '../vectors.js';

export type IdlType =
  | string
  | { readonly array: readonly [IdlType, number] }
  | { readonly defined: { readonly name: string } }
  | { readonly option: IdlType }
  | { readonly vec: IdlType };

export interface Field {
  readonly name: string;
  readonly type: IdlType;
}

export interface Idl {
  readonly accounts: readonly { readonly name: string }[];
  readonly constants?: readonly { readonly name: string; readonly type: IdlType; readonly value: string }[];
  readonly instructions: readonly { readonly args: readonly Field[]; readonly name: string }[];
  readonly types: readonly {
    readonly name: string;
    readonly type: { readonly fields?: readonly Field[]; readonly kind: string };
  }[];
}

export function camel(name: string): string {
  return name.replace(/_(\w)/g, (_, letter: string) => letter.toUpperCase());
}

/** Turns the values of the Go vectors into those of the generated client, by the types in the IDL. */
export class GoValues {
  readonly idl: Idl;

  constructor(idl: Idl) {
    this.idl = idl;
  }

  fields(fields: readonly Field[], values: Readonly<Record<string, unknown>>): Record<string, unknown> {
    const byName = new Map(Object.entries(values).map(([name, value]) => [name.toLowerCase(), value]));
    return Object.fromEntries(
      fields.map(({ name, type }) => {
        const key = name.replaceAll('_', '');
        if (!byName.has(key)) throw new Error(`the vector has no ${name}`);
        return [camel(name), this.value(type, byName.get(key))];
      }),
    );
  }

  value(type: IdlType, value: unknown): unknown {
    if (type === 'u64' || type === 'i64') return BigInt(value as string);
    if (type === 'pubkey') return address(value as string);
    if (type === 'bytes') return fromHex(value as string);
    if (typeof type === 'string') return value;
    if ('option' in type) return value === null ? null : this.value(type.option, value);
    if ('defined' in type) return this.#defined(type.defined.name, value);
    const inner = 'vec' in type ? type.vec : type.array[0];
    if (inner === 'u8') return fromHex(value as string);
    return (value as readonly unknown[]).map((item) => this.value(inner, item));
  }

  #defined(name: string, value: unknown): unknown {
    if (name === 'PositionTerms') {
      const { fields, variant } = value as { fields: Record<string, string>; variant: string };
      return variant === 'PositionTermsVoucher'
        ? { __kind: 'Voucher', voucherSigner: fields['VoucherSigner'] }
        : { __kind: 'Stream', expectedRatePerHour: BigInt(fields['ExpectedRatePerHour'] ?? '') };
    }
    const found = this.idl.types.find((type) => type.name === name)?.type;
    if (found === undefined) throw new Error(`the IDL has no ${name}`);
    return found.kind === 'enum' ? value : this.fields(found.fields ?? [], value as Record<string, unknown>);
  }
}
