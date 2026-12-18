// Readers ported from RotaenoChartEditor (time mapping, guide trail, catch side,
// slide node regeneration, RCE chart.json + RCE\0/RCEZ archive extraction).
import { createRequire } from 'module';
import assert from 'assert';
import zlib from 'zlib';
const require = createRequire(import.meta.url);
const RC = require('../android/assets/www/chart.js');

function near(a, b, eps, msg) {
  assert.ok(Math.abs(a - b) <= eps, (msg || 'near') + ': got ' + a + ', want ' + b);
}

// ---------- math helpers ----------
assert.strictEqual(RC.roundBankers(0.5), 0);
assert.strictEqual(RC.roundBankers(1.5), 2);
assert.strictEqual(RC.roundBankers(2.5), 2);
assert.strictEqual(RC.roundBankers(2.6), 3);
near(RC.getYFromX(10, 50, 0, 0, 0.3), 22, 1e-4, 'zero curvature is linear');

// ---------- slide nodes (RCE regenerate_slide_notes) ----------
const sc = RC.parseChart('# Version 2\n# BPM\n0,120\n# Note\n2,0,0,2,90,4,5,0,0\n0,1000,0\n');
const slide = sc.notes[0];
assert.strictEqual(slide.type, 2);
assert.strictEqual(slide.nodes.length, 5);
assert.deepStrictEqual(slide.nodes.map(n => n.time), [0, 125, 250, 375, 500]);
slide.nodes.forEach((nd, i) => near(nd.deg, 18 * i, 1e-4, 'slide deg ' + i));
assert.strictEqual(sc.duration, 1000);

// slide with amount 1 stays a single node
const sc1 = RC.parseChart('# Version 2\n# BPM\n0,120\n# Note\n2,0,0,2,90,4,1,0,0\n');
assert.strictEqual(sc1.notes[0].nodes.length, 1);
assert.strictEqual(sc1.notes[0].nodes[0].deg, 0);

// ---------- RCE chart.json: speed time mapping + trail + catch side ----------
const rce = {
  version: 1, offset: 0, name: 'Test Song', difficulty: 'IN Lv.12',
  difficulty_info: '', artist: 'A', charter: 'C',
  bpm: [{ time: 0, bpm: 120 }],
  speed: [{ time: 0, speed: 2, smooth: 0 }],
  note: [
    { type: 5, time: 1000, degree: 1 },   // right catch
    { type: 5, time: 1000, degree: 0 },   // left catch
    { type: 0, time: 500, degree: 90 },
    { type: 11, time: 0, degree: 0 },
    { type: 11, time: 2000, degree: 90 }
  ],
  trail: []
};
const jc = RC.parseRceJson(rce);
assert.strictEqual(jc.title, 'Test Song');
assert.strictEqual(jc.difficulty, 'IN Lv.12');
assert.strictEqual(jc.notes.length, 5);
const cRight = jc.notes.find(n => n.type === 5 && n.side === 1);
const cLeft = jc.notes.find(n => n.type === 5 && n.side === 0);
const tap = jc.notes.find(n => n.type === 0);
assert.ok(cRight && cLeft && tap, 'notes present');
// song 1s at speed 2 -> chart 2s; trail 0deg at chart0 .. 90deg at chart4s -> 45deg base
// catch side 1 (right) flips to 225, side 0 stays 45
near(cRight.deg, 225, 1e-3, 'right catch side');
near(cLeft.deg, 45, 1e-3, 'left catch side');
assert.strictEqual(tap.deg, 90);
assert.strictEqual(jc.duration, 2000);
assert.strictEqual(jc.trail.length, 2);

// ---------- rotate contributes to trail; 90deg rotate -> 90deg at later time ----------
const jc2 = RC.parseRceJson({
  version: 1, offset: 0, name: 'Rot', difficulty: '', bpm: [{ time: 0, bpm: 120 }],
  speed: [{ time: 0, speed: 1, smooth: 0 }],
  note: [
    { type: 4, time: 1000, degree: 0, delta: 90, prev_curv: 0, next_curv: 0 },
    { type: 5, time: 1500, degree: 0 },
    { type: 5, time: 1500, degree: 1 }
  ],
  trail: []
});
const rotLeft = jc2.notes.find(n => n.type === 5 && n.side === 0);
const rotRight = jc2.notes.find(n => n.type === 5 && n.side === 1);
near(rotLeft.deg, 90, 1e-3, 'catch after rotate left');
near(rotRight.deg, 270, 1e-3, 'catch after rotate right');

// ---------- JSON via parseAny (with BOM), seconds->ms text heuristic untouched ----------
const anyJson = RC.parseAny('\uFEFF' + JSON.stringify(rce), 'fallback');
assert.strictEqual(anyJson.source, 'rce-json');
assert.strictEqual(anyJson.displayName, 'Test Song [IN Lv.12]');
assert.strictEqual(anyJson.chart.notes.length, 5);
const anyTxt = RC.parseAny('# Version 2\n# BPM\n0,120\n# Note\n0,1000,90\n', 'a.txt');
assert.strictEqual(anyTxt.source, 'txt');
assert.strictEqual(anyTxt.chart.notes.length, 1);

// ---------- RCE archive (.rces) extraction, raw and zlib ----------
const chartJsonBytes = Buffer.from(JSON.stringify(rce), 'utf8');
const audioBytes = Buffer.from([0x4f, 0x67, 0x67, 0x53, 1, 2, 3, 4, 5]);
function buildArchive(files, compress) {
  const parts = [];
  const count = Buffer.alloc(4);
  count.writeUInt32LE(files.length, 0);
  parts.push(count);
  for (const [name, data] of files) {
    const nb = Buffer.from(name, 'utf8');
    const nl = Buffer.alloc(2); nl.writeUInt16LE(nb.length, 0);
    const dl = Buffer.alloc(4); dl.writeUInt32LE(data.length, 0);
    parts.push(nl, nb, dl, data);
  }
  const payload = Buffer.concat(parts);
  if (compress) {
    const z = zlib.deflateSync(payload);
    return Buffer.concat([Buffer.from('RCEZ', 'ascii'), z]);
  }
  return Buffer.concat([Buffer.from('RCE\0', 'binary'), payload]);
}
for (const compress of [false, true]) {
  const arc = buildArchive([['chart.json', chartJsonBytes], ['track.ogg', audioBytes]], compress);
  const r = RC.parseAny(new Uint8Array(arc), 'song.rces');
  assert.strictEqual(r.source, 'rce-archive');
  assert.strictEqual(r.displayName, 'Test Song [IN Lv.12]');
  assert.strictEqual(r.chart.notes.length, 5);
  assert.ok(r.audioBytes && r.audioBytes.length === audioBytes.length, 'audio extracted (compress=' + compress + ')');
  assert.strictEqual(Buffer.from(r.audioBytes).toString('hex'), audioBytes.toString('hex'));
  assert.strictEqual(r.audioMime, 'audio/ogg');
  assert.strictEqual(r.audioName, 'track.ogg');
}

// inflateZlib on a plain zlib stream
const text = 'hello rotaeno '.repeat(50);
const inflated = RC.inflateZlib(new Uint8Array(zlib.deflateSync(Buffer.from(text, 'utf8'))));
assert.strictEqual(Buffer.from(inflated).toString('utf8'), text);

console.log('chart.js readers: all assertions passed');
