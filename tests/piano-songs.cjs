const assert=require('assert'), fs=require('fs');
(async()=>{
  const {midiSong,levelOf}=await import('../js/piano-midi.js'), {score}=await import('../js/piano-core.js'), {forHand,phrases}=await import('../js/piano-course.js');
  const list=JSON.parse(fs.readFileSync(__dirname+'/../data/piano-songs.json')); assert(list.length>=73); assert.equal(new Set(list.map(x=>x.file)).size,list.length); let two=0;
  for (const e of list) {
    const song=JSON.parse(fs.readFileSync(__dirname+'/../data/piano/'+e.file)), s=score(e.file,song); assert(e.level>=1&&e.level<=3); if (s.onsets) two++;
    if (e.kind==='e') { assert(s.onsets,e.title); assert(s.onsets.every(o=>!o.left.length||!o.right.length||Math.max(...o.left)<Math.min(...o.right)),e.title+' hands cross'); assert(Math.min(...s.onsets.flatMap(o=>o.notes))>=36); }
    for (const h of ['right','left','both']) { const {steps}=forHand(s,h); assert(steps.length,e.title+h); assert(steps.every(x=>x.beats>0&&x.notes.length)); const p=phrases(steps); if (p.length) assert.equal(p.at(-1).end,steps.length); }
  }
  // two tracks, tempo, 3/4, running status, drums ignored, held to the end
  const v=(...b)=>b, trk=b=>[77,84,114,107,0,0,0,b.length,...b], f=(...t)=>Uint8Array.from([77,84,104,100,0,0,0,6,0,1,0,t.length,0,96,...t.flatMap(trk)]);
  const s=midiSong(f(v(0,255,81,3,9,39,192,0,255,88,4,3,2,24,8,0,255,47,0),v(0,144,72,90,96,72,0,0,74,80,96,74,0,0,255,47,0),v(0,145,48,90,0,153,36,99,129,64,129,48,0,0,255,47,0)),'x');
  assert.equal(s.bpm,100); assert.equal(s.beats,3); assert.deepEqual(s.notes,[0,2,48,1,0,1,72,0,1,1,74,0]); assert.equal(s.measures.length,1); assert([1,2,3].includes(levelOf(s)));
  assert.throws(()=>midiSong(Uint8Array.from([1,2,3]))); assert.throws(()=>midiSong(f(v(0,255,47,0)))); assert.throws(()=>midiSong(f(v(0,144,60)))); 
  console.log('PASS: '+list.length+' piano songs, '+two+' with separate hands, MIDI import');
})().catch(e=>{console.error(e);process.exit(1)});
