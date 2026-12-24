// Opens a browser for T8/chromium, T8/firefox, T8/webkit and T8/two-tabs. Edge is Chromium: the installed one is used
// over its debugging port, without a download. The others come from playwright, which only the workflow installs.
/* global fetch, process, setTimeout, WebSocket */
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EDGE = {
  darwin: '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  linux: 'microsoft-edge',
  win32: join(process.env['ProgramFiles(x86)'] ?? '', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
};
const FIRST_BAD_STATUS = 400;
const START_MS = 20_000;

/**
 * A browser with a new profile. `open` gives a tab, in which `evaluate` runs an expression and waits for its promise.
 * All tabs share the storage of the profile. `complaints` has the errors of the page since it was opened: of its
 * scripts, of its console and of files that did not come.
 */
export async function openBrowser(name) {
  if (name === 'edge') return openEdge();
  if (!['chromium', 'firefox', 'webkit'].includes(name)) throw new Error('give edge, chromium, firefox or webkit');

  const playwright = await import('playwright');
  const browser = await playwright[name].launch();
  const profile = await browser.newContext();
  const open = async (url) => {
    const page = await profile.newPage();
    const complaints = [];
    page.on('pageerror', (error) => complaints.push(String(error?.stack ?? error)));
    page.on('console', (message) => {
      if (message.type() === 'error') complaints.push(message.text());
    });
    page.on('requestfailed', (request) => complaints.push(`${request.url()}: ${request.failure()?.errorText}`));
    page.on('response', (response) => {
      if (response.status() >= FIRST_BAD_STATUS) complaints.push(`${response.url()}: ${response.status()}`);
    });
    await page.goto(url);
    return { close: () => page.close(), complaints, evaluate: (expression) => page.evaluate(expression) };
  };
  return { close: () => browser.close(), open, version: `${name} ${browser.version()}` };
}

async function openEdge() {
  const profile = await mkdtemp(join(tmpdir(), 'edge-'));
  const flags = ['--headless=new', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`];
  const edge = spawn(EDGE[process.platform], [...flags, 'about:blank'], { stdio: 'ignore' });
  const ended = new Promise((resolve) => {
    edge.once('exit', resolve);
    edge.once('error', resolve);
  });
  const remove = () => rm(profile, { force: true, maxRetries: 10, recursive: true, retryDelay: 200 });

  let port;
  try {
    port = await portOf(profile);
  } catch (error) {
    edge.kill();
    await ended;
    await remove();
    throw error;
  }

  const base = `http://127.0.0.1:${port}/json`;
  const { Browser, webSocketDebuggerUrl } = await (await fetch(`${base}/version`)).json();
  const control = await connect(webSocketDebuggerUrl);
  const open = async (url) => {
    const made = await fetch(`${base}/new?${encodeURIComponent(url)}`, { method: 'PUT' });
    const { id, webSocketDebuggerUrl: address } = await made.json();
    const complaints = [];
    const tab = await connect(address, ({ method, params }) => {
      if (method === 'Log.entryAdded' && params.entry.level === 'error') {
        complaints.push(`${params.entry.url ?? ''}: ${params.entry.text}`);
      }
      if (method === 'Runtime.exceptionThrown') {
        const { exception, text } = params.exceptionDetails;
        complaints.push(exception?.description ?? text);
      }
    });
    // Both also tell what happened before.
    await Promise.all([tab.call('Log.enable'), tab.call('Runtime.enable')]);
    const evaluate = async (expression) => {
      const params = { awaitPromise: true, expression, returnByValue: true };
      const { exceptionDetails, result } = await tab.call('Runtime.evaluate', params);
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    };
    return { close: () => control.call('Target.closeTarget', { targetId: id }), complaints, evaluate };
  };
  const close = async () => {
    // The browser ends before it answers.
    await Promise.race([control.call('Browser.close').catch(() => undefined), ended]);
    await ended;
    await remove();
  };
  return { close, open, version: Browser };
}

/** The browser chooses a free port and writes it into its profile. */
async function portOf(profile) {
  const until = Date.now() + START_MS;
  for (;;) {
    try {
      const [port] = (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n');
      if (port) return port;
    } catch (error) {
      if (Date.now() > until) throw new Error('Edge did not start', { cause: error });
    }
    if (Date.now() > until) throw new Error('Edge gave no port');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

/** `listen` gets what the browser says without being asked. */
async function connect(address, listen) {
  const socket = new WebSocket(address);
  const waiting = new Map();
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', () => reject(new Error('no connection to the browser')), { once: true });
  });
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    const { error, id, result } = message;
    if (id === undefined) listen?.(message);
    const call = waiting.get(id);
    waiting.delete(id);
    if (error) call?.reject(new Error(error.message));
    else call?.resolve(result);
  });
  socket.addEventListener('close', () => {
    for (const call of waiting.values()) call.reject(new Error('the tab is closed'));
  });

  let last = 0;
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      last += 1;
      waiting.set(last, { reject, resolve });
      socket.send(JSON.stringify({ id: last, method, params }));
    });
  return { call };
}
