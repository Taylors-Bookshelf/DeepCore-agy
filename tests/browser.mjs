// Browser launcher for E2E tests:
// 1. Uses Playwright + local HTTP server when Playwright is installed in node_modules.
// 2. Otherwise drives the real installed Chromium / chrome-headless-shell binary over
//    --remote-debugging-pipe (NUL-delimited stdio CDP) with local file fulfillment via CDP Fetch,
//    so the full real Chromium E2E + screenshot suite works even in port-restricted sandboxes!

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function findChromeBinary() {
  const home = os.homedir();
  const candidates = [];
  const cacheDir = path.join(home, 'Library', 'Caches', 'ms-playwright');
  if (fs.existsSync(cacheDir)) {
    for (const entry of fs.readdirSync(cacheDir)) {
      if (entry.startsWith('chromium_headless_shell-')) {
        candidates.push(path.join(cacheDir, entry, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell'));
        candidates.push(path.join(cacheDir, entry, 'chrome-headless-shell-mac-x64', 'chrome-headless-shell'));
      }
      if (entry.startsWith('chromium-')) {
        candidates.push(path.join(cacheDir, entry, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'));
      }
    }
  }
  candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium');
  if (process.env.CHROME_BIN) candidates.unshift(process.env.CHROME_BIN);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

class PipeCDP {
  constructor(writeStream, readStream) {
    this.writeStream = writeStream;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Set();
    let buf = Buffer.alloc(0);

    readStream.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      let nulIdx;
      while ((nulIdx = buf.indexOf(0)) !== -1) {
        const raw = buf.subarray(0, nulIdx).toString('utf8');
        buf = buf.subarray(nulIdx + 1);
        if (!raw) continue;
        const msg = JSON.parse(raw);
        if (msg.id) {
          const p = this.pending.get(msg.id);
          if (p) {
            this.pending.delete(msg.id);
            if (msg.error) p.reject(new Error(`${msg.error.message} (${msg.error.data || ''})`));
            else p.resolve(msg.result);
          }
        } else if (msg.method) {
          this.listeners.forEach((fn) => fn(msg));
        }
      }
    });
  }

  send(method, params = {}, sessionId = undefined) {
    const id = this.nextId++;
    const payload = { id, method, params };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.writeStream.write(JSON.stringify(payload) + '\0');
    });
  }

  onMessage(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

async function launchPipeBrowser(virtualOrigin = 'http://localhost:8080') {
  const bin = findChromeBinary();
  if (!bin) throw new Error('No Chromium/Chrome binary found and Playwright is not installed.');
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'deepcore-agy-cdp-'));

  const proc = spawn(bin, [
    '--headless',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--remote-debugging-pipe',
    `--user-data-dir=${userDataDir}`,
    'about:blank',
  ], { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] });

  const cdp = new PipeCDP(proc.stdio[3], proc.stdio[4]);
  // Handshake
  await cdp.send('Browser.getVersion');

  return {
    virtualOrigin,
    async newContext({ viewport, deviceScaleFactor = 2, hasTouch = true }) {
      const { browserContextId } = await cdp.send('Target.createBrowserContext');
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });

      const send = (method, params = {}) => cdp.send(method, params, sessionId);
      await send('Page.enable');
      await send('Runtime.enable');
      await send('Network.enable');
      await send('Fetch.enable', { patterns: [{ urlPattern: `${virtualOrigin}/*` }] });
      await send('Emulation.setDeviceMetricsOverride', {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor,
        mobile: viewport.width < 600,
      });
      await send('Emulation.setTouchEmulationEnabled', { enabled: !!hasTouch, maxTouchPoints: 5 });

      const handlers = { pageerror: [], console: [], request: [] };
      const loadWaiters = [];

      const unsub = cdp.onMessage(async (msg) => {
        if (msg.sessionId !== sessionId) return;
        if (msg.method === 'Fetch.requestPaused') {
          const { requestId, request } = msg.params;
          const reqUrl = request.url;
          if (reqUrl.startsWith(virtualOrigin)) {
            try {
              const pathname = decodeURIComponent(new URL(reqUrl).pathname);
              const rel = pathname === '/' ? '/index.html' : pathname;
              const full = path.resolve(ROOT, '.' + rel);
              if (full.startsWith(ROOT) && fs.existsSync(full) && fs.statSync(full).isFile()) {
                const body = fs.readFileSync(full).toString('base64');
                const ext = path.extname(full).toLowerCase();
                await send('Fetch.fulfillRequest', {
                  requestId,
                  responseCode: 200,
                  responseHeaders: [
                    { name: 'Content-Type', value: MIME[ext] || 'application/octet-stream' },
                    { name: 'Cache-Control', value: 'no-cache' },
                  ],
                  body,
                });
                return;
              }
              await send('Fetch.fulfillRequest', {
                requestId,
                responseCode: 404,
                responseHeaders: [{ name: 'Content-Type', value: 'text/plain' }],
                body: Buffer.from('Not found').toString('base64'),
              });
            } catch {
              try { await send('Fetch.failRequest', { requestId, errorReason: 'Failed' }); } catch {}
            }
          } else {
            try { await send('Fetch.continueRequest', { requestId }); } catch {}
          }
        } else if (msg.method === 'Page.loadEventFired') {
          while (loadWaiters.length) loadWaiters.shift()();
        } else if (msg.method === 'Runtime.exceptionThrown') {
          const text = msg.params.exceptionDetails?.exception?.description || msg.params.exceptionDetails?.text || 'Uncaught exception';
          handlers.pageerror.forEach((fn) => fn(new Error(text)));
        } else if (msg.method === 'Runtime.consoleAPICalled') {
          const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
          handlers.console.forEach((fn) => fn({ type: () => msg.params.type, text: () => text }));
        } else if (msg.method === 'Network.requestWillBeSent') {
          handlers.request.forEach((fn) => fn({ url: () => msg.params.request.url }));
        }
      });

      const waitLoad = () => new Promise((resolve) => {
        let done = false;
        const finish = () => { if (!done) { done = true; resolve(); } };
        loadWaiters.push(finish);
        setTimeout(finish, 8000);
      });

      const page = {
        send,
        on(ev, fn) { if (handlers[ev]) handlers[ev].push(fn); },
        async goto(url) {
          const p = waitLoad();
          await send('Page.navigate', { url });
          await p;
          await new Promise((r) => setTimeout(r, 120));
        },
        async reload() {
          const p = waitLoad();
          await send('Page.reload', { ignoreCache: false });
          await p;
          await new Promise((r) => setTimeout(r, 120));
        },
        async evaluate(fn, arg) {
          const expr = arg === undefined
            ? `(${fn.toString()})()`
            : `(${fn.toString()})(${JSON.stringify(arg)})`;
          const res = await send('Runtime.evaluate', {
            expression: expr,
            awaitPromise: true,
            returnByValue: true,
          });
          if (res.exceptionDetails) {
            throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'Evaluation failed');
          }
          return res.result?.value;
        },
        async waitForFunction(fn, opts = {}) {
          const timeout = opts.timeout || 10000;
          const t0 = Date.now();
          while (Date.now() - t0 < timeout) {
            const ok = await page.evaluate(fn);
            if (ok) return;
            await new Promise((r) => setTimeout(r, 40));
          }
          throw new Error('waitForFunction timed out');
        },
        async waitForSelector(selector, opts = {}) {
          const timeout = opts.timeout || 10000;
          const t0 = Date.now();
          while (Date.now() - t0 < timeout) {
            const ok = await page.evaluate((sel) => !!document.querySelector(sel), selector);
            if (ok) return;
            await new Promise((r) => setTimeout(r, 40));
          }
          throw new Error(`waitForSelector("${selector}") timed out`);
        },
        async click(selector) {
          await page.waitForSelector(selector);
          const ok = await page.evaluate((sel) => {
            const el = document.querySelector(sel);
            if (!el) return false;
            el.click();
            return true;
          }, selector);
          if (!ok) throw new Error(`Element not clickable: ${selector}`);
          await new Promise((r) => setTimeout(r, 60));
        },
        async waitForTimeout(ms) {
          await new Promise((r) => setTimeout(r, ms));
        },
        async screenshot({ path: outPath }) {
          const { data } = await send('Page.captureScreenshot', { format: 'png' });
          fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
        },
      };

      return {
        async newPage() { return page; },
        async close() {
          unsub();
          try { await cdp.send('Target.closeTarget', { targetId }); } catch {}
          try { await cdp.send('Target.disposeBrowserContext', { browserContextId }); } catch {}
        },
      };
    },
    async close() {
      try { proc.kill('SIGTERM'); } catch {}
      try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
    },
  };
}

export async function launchBrowser(httpUrl) {
  try {
    const pw = await import('playwright');
    return { browser: await pw.chromium.launch({ headless: true }), mode: 'playwright', baseUrl: httpUrl };
  } catch {
    const b = await launchPipeBrowser('http://localhost:8080');
    return { browser: b, mode: 'chromium-pipe-cdp', baseUrl: b.virtualOrigin };
  }
}
