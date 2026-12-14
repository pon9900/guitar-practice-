// Run with: node tests/mic-lifecycle.cjs
// No third-party dependencies. Tests state handling, not acoustic accuracy.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const source = fs.readFileSync(path.join(__dirname, '../js/audio.js'), 'utf8')
  .replace(/^import .*;\s*$/gm, '').replace(/^export /gm, '');
const pending = [];
let stopped = 0, calls = 0, frames = 0;
const stream = () => ({getTracks: () => [{stop: () => stopped++}]});
const node = () => ({connect(){ return this; }, disconnect(){}});
class AC {
  constructor(){ this.state = 'running'; this.sampleRate = 48000; this.destination = {}; }
  createGain(){ return {...node(), gain: {value: 0}}; }
  createDynamicsCompressor(){ return {...node(), threshold: {}, ratio: {}}; }
  createMediaStreamSource(){ return node(); }
  createAnalyser(){ return {...node(), fftSize: 8192, frequencyBinCount: 4096}; }
}
const navigator = {mediaDevices: {getUserMedia(){
  calls++; return new Promise(resolve => pending.push(resolve));
}}, audioSession: {}};
const Mic = new Function('window','navigator','requestAnimationFrame','cancelAnimationFrame','midiToFreq', source + '\nreturn Mic;')(
  {AudioContext: AC}, navigator, () => ++frames, () => {}, () => 440);
(async () => {
  const m = new Mic();
  const a = m.start(), b = m.start();
  assert.equal(calls, 1);
  pending.shift()(stream());
  assert.ok(await a && await b && m.on);
  m.stop();
  assert.ok(!m.on && stopped === 1);
  const c = m.start(); m.stop(); pending.shift()(stream());
  assert.ok(await c === false && !m.on && stopped === 2);
  const d = m.start(); m.stop(); const e = m.start();
  pending.shift()(stream());
  assert.ok(await d === false && !m.on);
  pending.shift()(stream());
  assert.ok(await e && m.on);
  m.stop();
  assert.equal(stopped, 4);
  console.log('PASS: 7 microphone lifecycle assertions');
})().catch(e => { console.error(e); process.exitCode = 1; });
