// Node 22.13+ · run from project root.
const assert = require('node:assert/strict');
const { lessons, Practice, inRange } = require('../js/piano-core.js');
const { course, pieces, forHand, phrases, timeGrid } = require('../js/piano-course.js');
const roadmap = course.flatMap(c=>c[2]);
assert.equal(course.length,5);
assert.equal(pieces.length,12);
assert.equal(roadmap.length,20);
assert.equal(new Set(roadmap).size,20);
assert.deepEqual(roadmap.slice().sort(),[...pieces,...lessons].map(l=>l.id).filter(id=>id!=='free').sort());
const length = steps=>steps.reduce((total,s)=>total+s.beats,0);
for (const song of pieces) {
  const {steps,meter} = song;
  const left = forHand(song,'left').steps;
  const both = forHand(song,'both').steps;
  assert.equal(length(steps),left.length*meter);
  assert.equal(length(both),length(left));
  assert.equal(steps.length,both.length);
  left.forEach((s,i)=>{
    const bar = both.filter(b=>b.bar===i+1);
    assert.equal(length(bar),meter);
    assert.equal(bar[0].notes[0],s.notes[0]);
    assert.equal(bar[0].notes.length,2);
    assert(bar.slice(1).every(n=>n.notes.length===1));
  });
  for (const music of [steps,left,both]) {
    const exercise=new Practice(music);
    for (const {notes} of music) {
      assert(notes.every(inRange));
      assert(notes.length===1 || notes[0]<notes[1]);
      notes.forEach((n,i)=>exercise.play(n,notes.slice(0,i+1)));
    }
    assert.equal(exercise.index,music.length);
    assert.equal(exercise.score,100);
    const sections=phrases(music);
    if (left.length>4) {
      assert.deepEqual(sections.flatMap(s=>music.slice(s.start,s.end)),music);
      sections.forEach((s,i)=>assert.equal(music[s.start].bar,i*4+1));
    }
    for (const bpm of [40,song.bpm,160]) {
      const grid=timeGrid(music,bpm,3);
      grid.forEach(({at,open,close},i)=>{
        assert(open<at && at<close);
        assert(i===0 ? at===3 : grid[i-1].close<open);
        assert(Math.abs(at-3-length(music.slice(0,i))*60/bpm)<1e-8);
      });
    }
  }
}
assert.equal(phrases(Array(25).fill({notes:[60],beats:1})).length,3);
console.log('PASS: 20 course tasks, 12 arrangements, both hands, bar lengths, sections and timing windows');
// Every song shared from the guitar side: each hand has playable steps.
(async()=>{
  const {score}=await import('../js/piano-core.js'), course=await import('../js/piano-course.js');
  const list=require('../songs/index.json').filter(s=>['g','s','h'].includes(s.kind)&&s.file.endsWith('.json')); let two=0;
  for (const e of list) {
    const s=score(e.file,require('../songs/'+e.file)); if (s.onsets) two++;
    for (const h of ['right','left','both']) {
      const {steps}=course.forHand(s,h); assert(steps.length,e.file+h);
      for (const x of steps) { assert(x.notes.length && x.beats>0 && x.notes.every(inRange)); assert.deepEqual(x.notes,[...x.notes].sort((a,b)=>a-b)); }
      const p=course.phrases(steps); if (p.length) { assert.equal(p[0].start,0); assert.equal(p.at(-1).end,steps.length); }
    }
  }
  console.log('PASS: '+list.length+' shared songs, '+two+' with separate hands');
})().catch(e=>{console.error(e);process.exit(1)});
