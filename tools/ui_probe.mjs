// CDP-based probe for the slow-play page: checks layout, toggles, and interactions.
// Usage: node tools/ui_probe.mjs [url]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const URL = process.argv[2] || 'file:///C:/Users/weizh/Documents/deepseek-harness/default-workspace/rotaeno-slowplay/android/assets/www/index.html?demo=1&auto=1&rotate=1';
const SHOT_DIR = 'C:\\Users\\weizh\\Documents\\deepseek-harness\\default-workspace\\rotaeno-slowplay\\build\\ui_redesign';
const PORT = 9333;
const userDir = join(tmpdir(), 'edge_probe_' + Date.now());
const args = [
  '--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${userDir}`,
  '--window-size=876,390', URL
];
const child = spawn(EDGE, args, { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json`);
      const list = await res.json();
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
async function tap(x, y) {
  await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(80);
}

await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 876, height: 390, deviceScaleFactor: 1, mobile: true });
await sleep(500);

const info = await evalJs(`(() => {
  const c = document.getElementById('controls');
  const cs = getComputedStyle(c);
  const h = document.getElementById('btnPanel');
  const hs = getComputedStyle(h);
  return {
    bodyClass: document.body.className,
    controlsTransform: cs.transform, controlsTop: c.getBoundingClientRect().top,
    controlsBottom: c.getBoundingClientRect().bottom, controlsHeight: c.getBoundingClientRect().height,
    panelDisplay: hs.display, panelRect: h.getBoundingClientRect().toJSON(),
    chartInfo: document.getElementById('chartInfo').textContent,
    score: document.getElementById('field').width + 'x' + document.getElementById('field').height,
    playing: (window.__state ? window.__state.playing : 'n/a')
  };
})()`);
console.log('INFO', JSON.stringify(info));

await sleep(2500);
await shot('probe_play.png');
console.log('TIME', await evalJs(`document.getElementById('timeLabel').textContent + ' | ' + document.getElementById('stat').textContent`));

// tap the panel button (top right) to open settings while playing
await tap(876 - 8 - 18, 8 + 17);
await sleep(500);
console.log('AFTER PANEL TAP', JSON.stringify(await evalJs(`({
  bodyClass: document.body.className, controlsTop: document.getElementById('controls').getBoundingClientRect().top,
  headerTop: document.querySelector('header').getBoundingClientRect().top,
  panelDisplay: getComputedStyle(document.getElementById('btnPanel')).display,
  sheetOpen: document.getElementById('sheet').classList.contains('open'),
  playing: document.getElementById('btnPlay').textContent
})`)));
await shot('probe_panel.png');

// tap the center diamond to pause
await tap(438, 195);
await sleep(400);
console.log('AFTER CENTER TAP', JSON.stringify(await evalJs(`({
  bodyClass: document.body.className, playing: document.getElementById('btnPlay').textContent,
  controlsTop: document.getElementById('controls').getBoundingClientRect().top,
  time: document.getElementById('timeLabel').textContent
})`)));

// toggle kind button and auto button
await evalJs(`document.getElementById('btnKind').click(); document.getElementById('btnAuto').click();`);
console.log('TOGGLES', JSON.stringify(await evalJs(`({
  kind: document.getElementById('btnKind').textContent, kindOn: document.getElementById('btnKind').classList.contains('on'),
  auto: document.getElementById('btnAuto').textContent
})`)));

// switch a chip
await evalJs(`document.querySelector('.chip[data-t="tap"]').click()`);
console.log('CHIP', JSON.stringify(await evalJs(`({
  on: [...document.querySelectorAll('.chip')].map(b => b.dataset.t + ':' + b.classList.contains('on'))
})`)));

// resize to see canvas adapts
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 592, deviceScaleFactor: 1, mobile: true });
await sleep(300);
console.log('RESIZE', await evalJs(`document.getElementById('field').width + 'x' + document.getElementById('field').height`));

ws.close();
child.kill();
process.exit(0);
