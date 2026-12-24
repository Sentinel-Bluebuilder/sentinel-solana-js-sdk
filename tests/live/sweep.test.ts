// Devnet: collects what earlier runs had to leave, because the program makes deposits and bonds wait.
import { describe, expect, it } from 'vitest';

import { channelOwnerFilter, leaseOwnerFilter } from '../../src/generated/dvpn/filters/index.js';
import * as dvpn from '../../src/generated/dvpn/index.js';
import { KEY_FILE, Live } from '../support/live.js';

describe.skipIf(KEY_FILE === undefined)('T5/sweep', { timeout: 300_000 }, () => {
  it('leaves nothing open', async () => {
    const live = await Live.start();
    await live.sweep();
    const { read } = live.sdk;
    const channels = await read.channels.find([channelOwnerFilter(live.owner)]);
    const leases = await read.leases.find([leaseOwnerFilter(live.owner)]);
    const isOpen = ({ value }: { readonly value: { readonly status: number } }): boolean =>
      value.status === dvpn.POSITION_STATUS_OPEN;
    process.stdout.write(`waiting: ${String(channels.length)} channels, ${String(leases.length)} leases\n`);
    expect([...channels, ...leases].filter(isOpen)).toEqual([]);
  });
});
