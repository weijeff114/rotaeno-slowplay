import { createRequire } from 'module';
import assert from 'assert';
const require = createRequire(import.meta.url);
const RC = require('../android/assets/www/chart.js');

const sample = `# Version 2

# BPM
0,180
96000,150

# Tag
foo

# Speed
0,1,0
24000,1.4,1

# Note
0,1000,0
2000,90
1,3000,180
2,4000,45,2,135,4,1,50,50
4,5000,90,45,0,0
5,6000,270
11,7000,10,0,0,0
0,8000,359.5
`;

const c = RC.parseChart(sample);
assert.strictEqual(c.bpms.length, 2, 'bpm count');
assert.strictEqual(c.bpms[1].bpm, 150);
assert.strictEqual(c.speeds.length, 2);
assert.strictEqual(c.speeds[1].smooth, 1);
assert.strictEqual(c.notes.length, 8, 'note count, got ' + c.notes.length);

const [n0, n1, n2, n3, n4, n5, n6, n7] = c.notes;
assert.deepStrictEqual([n0.type, n0.time, n0.deg], [0, 1000, 0]);
assert.deepStrictEqual([n1.type, n1.time, n1.deg], [0, 2000, 90], 'untyped tap');
assert.deepStrictEqual([n2.type, n2.time, n2.deg], [1, 3000, 180]);
assert.strictEqual(n3.type, 2);
assert.strictEqual(n3.slideType, 2);
assert.strictEqual(n3.endDeg, 135);
assert.strictEqual(n3.prevCurv, 50);
assert.strictEqual(n4.type, 4);
assert.strictEqual(n4.delta, 45);
assert.strictEqual(n5.type, 5);
assert.strictEqual(n6.type, 11);
assert.strictEqual(n7.deg, 359.5);

assert.strictEqual(c.duration, 8000);
assert.strictEqual(RC.bpmAt(c, 50000), 180);
assert.strictEqual(RC.bpmAt(c, 100000), 150);
assert.strictEqual(RC.speedAt(c, 30000), 1.4);

// judgement windows
assert.strictEqual(RC.judgeTiming(0, 0), 'perfect+');
assert.strictEqual(RC.judgeTiming(0, 60), 'perfect');
assert.strictEqual(RC.judgeTiming(0, -120), 'good');
assert.strictEqual(RC.judgeTiming(0, -200), 'miss');
assert.strictEqual(RC.judgeTiming(1, -10), 'good', 'flick early is at best good');
assert.strictEqual(RC.judgeTiming(1, 30), 'perfect+');
assert.strictEqual(RC.judgeTiming(1, 200), 'miss');

// tolerates CRLF + spaces + unknown rows
const messy = '# Version 2\r\n\r\n# Note\r\n0, 10 , 20 \r\n999,abc,1\r\n';
const m = RC.parseChart(messy);
assert.strictEqual(m.notes.length, 1);
assert.strictEqual(m.notes[0].deg, 20);
assert.strictEqual(m.unknown, 1);


// seconds-format charts (most Rotaeno tools) are scaled up to milliseconds
const sec = '# Version 2\n# BPM\n0,120\n# Note\n0,0.5,30\n1,1.5,60\n';
const s = RC.parseChart(sec);
assert.strictEqual(s.notes[0].time, 500, 'seconds chart scaled');
assert.strictEqual(s.notes[1].time, 1500);
assert.strictEqual(s.duration, 1500);
assert.strictEqual(s.bpms[0].time, 0);
assert.strictEqual(s.unitScale, 1000);
// slide endDeg=360 keeps its raw direction (225 -> 360, not 225 -> 0)
const wrap = '# Version 2\n# BPM\n0,120\n# Note\n2,1000,225,0,360,6,2,0,0\n';
const w = RC.parseChart(wrap);
const sn = w.notes.find(n => n.type === 2);
assert.strictEqual(sn.endDeg, 360, 'slide endDeg kept raw');
assert.strictEqual(sn.nodes.length, 2);
assert.ok(Math.abs(sn.nodes[1].deg - 292.5) < 1e-3, 'slide direction 225->360, got ' + sn.nodes[1].deg);
console.log('chart.js parser: all assertions passed (' + c.notes.length + ' notes)');
