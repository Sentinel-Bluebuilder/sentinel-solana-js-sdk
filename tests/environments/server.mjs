// T8/compressed-answers: a server that holds one account and compresses its answer when the caller asks for it. It
// also serves a folder with a built page, so that the page and the answers have one origin.
/* global Buffer, URL */
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

import { getBase64Decoder } from '@solana/kit';
import { DVPN_PROGRAM_ADDRESS, getChannelEncoder, getChannelSize } from 'sentinel-solana-js-sdk/dvpn';

import { CHANNEL, channelAddress, LARGEST_U64 } from './channel.mjs';

const TYPES = { '.css': 'text/css', '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript' };

/** Starts the server on a free port. Without a folder it only answers calls. */
export async function serve(folder) {
  const address = await channelAddress();
  const data = getBase64Decoder().decode(getChannelEncoder().encode(CHANNEL));
  let last = {};

  const answer = async (request) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (pathname === '/last') return { body: JSON.stringify(last), type: 'application/json' };
    if (pathname === '/rpc') {
      const { id, method, params } = JSON.parse(await textOf(request));
      if (method !== 'getAccountInfo') throw new Error(`the server has no ${method}`);
      // Written by hand: JSON.stringify cannot write a number of this size.
      const account = `{"data":["${data}","base64"],"executable":false,"lamports":${String(LARGEST_U64)},"owner":"${DVPN_PROGRAM_ADDRESS}","space":${String(getChannelSize())}}`;
      const value = params[0] === address ? account : 'null';
      const body = `{"jsonrpc":"2.0","id":${JSON.stringify(id)},"result":{"context":{"slot":1},"value":${value}}}`;
      return { body, isCall: true, type: 'application/json' };
    }
    if (folder === undefined) throw new Error('the server has no pages');
    const name = normalize(pathname === '/' ? '/index.html' : pathname);
    return { body: await readFile(join(folder, name)), type: TYPES[extname(name)] ?? 'application/octet-stream' };
  };

  const server = createServer((request, response) => {
    answer(request).then(
      ({ body, isCall, type }) => {
        response.setHeader('content-type', type);
        if (!isCall) return response.end(body);

        const acceptEncoding = request.headers['accept-encoding'] ?? '';
        const isCompressed = /\bgzip\b/.test(acceptEncoding);
        last = { acceptEncoding, contentEncoding: isCompressed ? 'gzip' : 'none' };
        if (isCompressed) response.setHeader('content-encoding', 'gzip');
        return response.end(isCompressed ? gzipSync(body) : body);
      },
      (error) => {
        response.statusCode = 404;
        response.end(String(error));
      },
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));

  return {
    close: () => {
      server.closeAllConnections();
      server.close();
    },
    origin: `http://127.0.0.1:${String(server.address().port)}`,
  };
}

async function textOf(request) {
  const parts = [];
  for await (const part of request) parts.push(part);
  return Buffer.concat(parts).toString();
}
