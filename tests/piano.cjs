// Run with Node 22+ from repo root: node tests/piano.cjs
const assert = require('node:assert/strict');
const { Practice, lessons, melody, pitchGate, white, chordName, midiEvent } = require('../js/piano-core.js');
const whiteKeys = Array.from({length:88}, (_,i)=>i+21).filter(white);
assert.equal(whiteKeys.length,52);
assert.deepEqual([whiteKeys[0],whiteKeys[23],whiteKeys[51]],[21,60,108]);
assert.equal(white(60),1);
assert.equal(white(21),6);
assert.equal(midiEvent([0x92,60,90]).channel,2);
assert.equal(midiEvent([0x9f,108,0]).type,'up');
assert.equal(midiEvent([0x80,21,77]).type,'up');
assert.equal(midiEvent([0x90,20,100]),null);
assert.equal(midiEvent([0x90,109,100]),null);
assert.equal(midiEvent([0xb0,64,64]).down,true);
assert.equal(midiEvent([0xb0,64,63]).down,false);
assert.equal(midiEvent([0xb0,123,0]).type,'clear');
assert.equal(midiEvent([0xf8]),null);
assert.equal(chordName([64,67,72]),'C');
assert.equal(chordName([60,64,69]),'Am');
const test = new Practice([{ notes:[60] },{ notes:[60,64,67] }]);
assert.equal(test.play(72,[72]),'miss');
assert.equal(test.play(61,[61]),'miss');
assert.equal(test.play(60,[60]),'hit');
assert.equal(test.play(64,[60,64]),'partial');
assert.equal(test.play(67,[60,64,67]),'done');
assert.equal(test.score,50);
assert.equal(test.play(67,[67]),'idle');
const listen = pitchGate();
const frame = (time,midi=60,clarity=0.98) => listen({time,midi,clarity});
assert.equal(frame(0),undefined);
assert.equal(frame(0.05),60);
assert.equal(frame(0.1),undefined);
assert.equal(frame(0.16,60,0.5),undefined);
assert.equal(frame(0.23,null),undefined);
assert.equal(frame(0.3),undefined);
assert.equal(frame(0.36),60);
const songs = require('../songs/index.json').filter(s=>s.kind==='m' && s.file.endsWith('.json'));
let count = 0;
for (const l of [...lessons, ...songs.map(s=>melody(s.file,require('../songs/'+s.file)))]) {
  if (l.id === 'free') continue;
  const run = new Practice(l.steps);
  for (const {notes} of l.steps) {
    for (let i=0; i<notes.length; i++) run.play(notes[i], notes.slice(0,i+1));
    count++;
  }
  assert.equal(run.index,l.steps.length);
  assert.equal(run.score,100);
}
console.log('PASS: piano mapping, MIDI, pitch, chord and scoring tests, '+count+' steps including '+songs.length+' melodies');
