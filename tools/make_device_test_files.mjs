import { writeFileSync } from 'node:fs';
import zlib from 'node:zlib';
const dir = 'build/device_test/';
const chart = {
  version: 1, offset: 0, name: 'Device RCE Probe', difficulty: 'IN Lv.11', difficulty_info: '', artist: 'probe', charter: 'probe',
  bpm: [{ time: 0, bpm: 130 }],
  speed: [{ time: 0, speed: 1, smooth: 0 }],
  note: [
    { type: 0, time: 500, degree: 90 }, { type: 1, time: 800, degree: 270 },
    { type: 2, time: 1000, degree: 45, slidetype: 2, end_degree: 135, snap: 4, amount: 5, prev_curv: 50, next_curv: 50 },
    { type: 5, time: 1500, degree: 0 }, { type: 5, time: 2500, degree: 1 },
    { type: 4, time: 2000, degree: 180, delta: 90, prev_curv: 30, next_curv: 30 },
    { type: 0, time: 3500, degree: 180 }
  ],
  trail: [
    { time: 0, degree: 90, delta: 0, prev_curv: 0, next_curv: 0 },
    { time: 1500, degree: 135, delta: 0, prev_curv: 0, next_curv: 0 },
    { time: 3000, degree: 200, delta: 0, prev_curv: 0, next_curv: 0 }
  ]
};
function wav(seconds) {
  const sr = 8000, n = Math.floor(sr * seconds);
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 3000), 44 + i * 2);
  return buf;
}
function archive(files) {
  const parts = [];
  const count = Buffer.alloc(4); count.writeUInt32LE(files.length, 0); parts.push(count);
  for (const [name, data] of files) {
    const nb = Buffer.from(name, 'utf8');
    const nl = Buffer.alloc(2); nl.writeUInt16LE(nb.length, 0);
    const dl = Buffer.alloc(4); dl.writeUInt32LE(data.length, 0);
    parts.push(nl, nb, dl, data);
  }
  return Buffer.concat([Buffer.from('RCEZ', 'ascii'), zlib.deflateSync(Buffer.concat(parts))]);
}
const w = wav(8);
writeFileSync(dir + 'rce_probe.rces', archive([['chart.json', Buffer.from(JSON.stringify(chart), 'utf8')], ['track.wav', w]]));
writeFileSync(dir + 'device_audio.wav', w);
writeFileSync(dir + 'rce_chart.json', JSON.stringify(chart, null, 2));
console.log('written');
