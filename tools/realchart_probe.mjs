// CDP probe: load a real official chart txt into the web page and screenshot it.
// Usage: node tools/realchart_probe.mjs [chart.txt] [outPrefix]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = resolve(here, '..');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PAGE_URL = 'file:///' + resolve(repo, 'android/assets/www/index.html').replace(/\\/g, '/');
const CHART = resolve(process.argv[2] || join(repo, '.research/charts', 'far-away_[SP].txt'));
const PREFIX = process.argv[3] || 'realchart';
const SHOT_DIR = join(repo, 'build/ui_redesign');
const PORT = 9334;
const userDir = join(tmpdir(), 'edge_real_' + Date.now());
const text = readFileSync(CHART, 'utf8');

const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--mute-audio',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`, '--window-size=876,390', PAGE_URL
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
      const page = list.find((t) => t.type === 'page' && t.url.startsWith('file:'));
      if (page) return page.webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error('no devtools target');
}
const ws = new WebSocket(await getWsUrl());
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let nextId = 1;
const pending = new Map();
ws.onmessage = (ev) => {
  const msg = JSON.parse(ev.data);
  if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
  if (msg.method === 'Runtime.consoleAPICalled' || msg.method === 'Runtime.exceptionThrown') {
    console.log('CONSOLE', JSON.stringify(msg.params).slice(0, 400));
  }
};
function send(method, params = {}) {
  return new Promise((resolve) => {
    const id = nextId++;
    pending.set(id, resolve);
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evalJs(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result && r.result.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text };
  return r.result?.result?.value;
}
async function shot(name) {
  const r = await send('Page.captureScreenshot', { format: 'png' });
  mkdirSync(SHOT_DIR, { recursive: true });
  const p = join(SHOT_DIR, name);
  writeFileSync(p, Buffer.from(r.result.data, 'base64'));
  return p;
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 592, deviceScaleFactor: 1, mobile: true });
await sleep(600);

const name = basename(CHART);
await evalJs(`window.__webChartText = ${JSON.stringify(text)}; window.onFilePicked('chart', ${Buffer.byteLength(text)}, ${JSON.stringify(name)}); true`);
await sleep(900);
console.log('LOADED', JSON.stringify(await evalJs(`({
  info: document.getElementById('chartInfo').textContent,
  bodyClass: document.body.className,
  notes: (typeof window.__state !== 'undefined' && window.__state.notes) ? window.__state.notes.length : 'n/a'
})`)));
await shot(PREFIX + '_loaded.png');

await evalJs(`document.getElementById('btnPlay').click(); true`);
await sleep(3200);
console.log('PLAY', JSON.stringify(await evalJs(`({
  time: document.getElementById('timeLabel').textContent,
  stat: document.getElementById('stat').textContent,
  playBtn: document.getElementById('btnPlay').textContent
})`)));
await shot(PREFIX + '_play.png');
await sleep(2600);
await shot(PREFIX + '_play2.png');

ws.close();
child.kill();
process.exit(0);
