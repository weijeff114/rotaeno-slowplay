// CDP probe: 用本地 http 打开练习器，验证「曲库」弹窗能列出并加载官方谱面。
// 用法: node tools/library_probe.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const repo = resolve(here, '..');
const WWW = join(repo, 'android', 'assets', 'www');
const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const SHOT_DIR = join(repo, 'build', 'ui_redesign');
const PORT = 8126;
const CDP_PORT = 9335;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4', '.mp4': 'audio/mp4' };

if (!existsSync(join(WWW, 'official_charts.json'))) {
  console.error('official_charts.json missing: run python tools/build_chart_library.py first');
  process.exit(1);
}

const server = createServer((req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/') rel = '/index.html';
    const file = normalize(join(WWW, rel));
    if (!file.startsWith(WWW) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] || 'application/octet-stream' });
    res.end(readFileSync(file));
  } catch (e) {
    res.writeHead(500); res.end(String(e));
  }
});
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const userDir = join(tmpdir(), 'edge_lib_' + Date.now());
const child = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars', '--mute-audio',
  `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${userDir}`, '--window-size=1280,800',
  `http://127.0.0.1:${PORT}/`
], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  for (let i = 0; i < 60; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json`)).json();
      const page = list.find((t) => t.type === 'page' && t.url.startsWith('http://127.0.0.1'));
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
    console.log('CONSOLE', JSON.stringify(msg.params).slice(0, 300));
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
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, userGesture: true });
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
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 760, deviceScaleFactor: 1, mobile: true });
await sleep(700);

await evalJs(`document.getElementById('btnLib').click(); true`);
await sleep(900);
console.log('LIB', JSON.stringify(await evalJs(`({
  open: document.getElementById('libModal').classList.contains('open'),
  hint: document.getElementById('libHint').textContent,
  songs: document.querySelectorAll('.libsong').length,
  buttons: document.querySelectorAll('.libdiff').length
})`)));
await shot('library_open.png');

async function pick(search, titleNeedle, label) {
  await evalJs(`(() => { const s = document.getElementById('libSearch'); s.value = ${JSON.stringify(search)}; s.dispatchEvent(new Event('input')); return true; })()`);
  await sleep(200);
  const clicked = await evalJs(`(() => {
    const btns = Array.from(document.querySelectorAll('.libdiff'));
    const b = btns.find((x) => (x.getAttribute('data-n') || '').includes(${JSON.stringify(titleNeedle)}));
    if (!b) return null;
    const n = b.getAttribute('data-n'); b.click(); return n;
  })()`);
  await sleep(1500);
  console.log(label, JSON.stringify(await evalJs(`({
    clicked: ${JSON.stringify(clicked)},
    info: document.getElementById('chartInfo').textContent,
    modalOpen: document.getElementById('libModal').classList.contains('open'),
    bodyClass: document.body.className,
    debug: window.__slowplayDebug ? window.__slowplayDebug() : null
  })`)));
  await shot(label + '_loaded.png');
}

await pick('after rain', 'After Rain [IV]', 'library_afterrain');
await evalJs(`document.getElementById('btnLib').click(); true`);
await sleep(300);
await pick('far', 'Far Away [SP]', 'library_far');
// 验证自动配套音频 + 与谱面一起放慢：速度设为 0.5x 后播放，测 2s 内谱面时间推进约 1s
await evalJs(`(() => { const s = document.getElementById('speed'); s.value = '0.5'; s.dispatchEvent(new Event('input')); return true; })()`);
await sleep(200);
await evalJs(`document.getElementById('btnPlay').click(); true`);
await sleep(1200);
const t1 = await evalJs(`window.__slowplayDebug ? window.__slowplayDebug() : null`);
await sleep(2000);
const t2 = await evalJs(`window.__slowplayDebug ? window.__slowplayDebug() : null`);
console.log('PLAY', JSON.stringify({
  time: await evalJs(`document.getElementById('timeLabel').textContent`),
  stat: await evalJs(`document.getElementById('stat').textContent`),
  playBtn: await evalJs(`document.getElementById('btnPlay').textContent`),
  t1, t2,
  chartMsAdvanced: (t1 && t2 && typeof t1.chartTime === 'number' && typeof t2.chartTime === 'number') ? (t2.chartTime - t1.chartTime) : null,
  audioRate: t2 && t2.audioRate
}));
await shot('library_play.png');

ws.close();
child.kill();
server.close();
process.exit(0);
