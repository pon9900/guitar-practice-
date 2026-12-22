const assert=require('assert'), fs=require('fs'), path=require('path');
(async()=>{
  const m=await import('../js/midi-protocol.js'), d=await import('../js/piano-db.js'), r=await import('../js/piano-rhythm.js'), t=await import('../js/piano-tutor.js');
  // protocol
  assert.equal(m.hex([0x90,60,9]),'90 3C 09');
  assert.equal(m.decode([0x90,60,9]).kind,'note'); assert.equal(m.decode([0x90,60,0]).kind,'off'); assert.equal(m.decode([0xB3,64,127]).channel,4);
  assert.equal(m.decode([0xF0,0x7E,0,6,2,0x41,0,0,0xF7]).kind,'identity'); assert(m.isNoise([0xFE])); assert.match(m.decode([0xE0,0,64]).text,/= 0$/);
  assert.deepEqual(m.toneMessages(48,null),[[0xC0,48]]); assert.equal(m.toneMessages(128,null),null); assert.equal(m.toneMessages(1000,'msb'),null);
  assert.deepEqual(m.toneMessages(999,'msb'),[[0xB0,0,7],[0xB0,32,0],[0xC0,103]]);
  for(let i=0;i<1000;i++) for(const b of ['msb','lsb']) assert(m.toneMessages(i,b).every(m.learnable));
  assert.deepEqual(m.volumeMessage(16),[0xB0,7,127]); assert.deepEqual(m.volumeMessage(0),[0xB0,7,0]);
  assert.deepEqual(m.selection([[0xB0,0,1],[0xC0,3],[0xB0,0,2],[0xB0,32,0],[0xC0,4],[0x90,60,3]]),[[0xB0,0,2],[0xB0,32,0],[0xC0,4]]);
  assert(!m.learnable([0x90,60,1]) && !m.learnable([0xB0,123,0]) && !m.learnable([0xC0,'x']));
  // ports: identity, never position
  const A={id:'a',name:'Piano'},B={id:'b',name:'Synth'},V={id:'v',name:'IAC Driver'}, rank=p=>/IAC/.test(p.name)?0:1;
  assert.equal(m.preferredOutput([B,A],{id:'a',name:'Piano'}),A); assert.equal(m.preferredOutput([B],{id:'a',name:'Piano'}),undefined);
  assert.equal(m.preferredOutput([V,A],{}, 'x',rank),A); assert.equal(m.preferredOutput([A,B],{},'Synth',rank),B); assert.equal(m.preferredOutput([A,B],{},'x',rank),undefined);
  // SMF
  const f=m.midiFile([{t:0,m:[0x90,60,90]},{t:500,m:[0x80,60,0]}]); assert.equal(Buffer.from(f.slice(0,4)).toString(),'MThd');
  assert.equal((f[18]<<24)+(f[19]<<16)+(f[20]<<8)+f[21],f.length-22); assert(Buffer.from(f).includes(Buffer.from([0x83,0x60,0x80,60,0])));
  // catalogue
  const items=d.catalogue(JSON.parse(fs.readFileSync(path.join(__dirname,'../data/kawes-888.json')))); assert.equal(items.length,2150);
  assert.equal(new Set(items.map(x=>x.id)).size,2150);
  const is=(id,n)=>assert.equal(items.find(x=>x.id===id).name,n);
  is('T000','Acoustic Grand Piano');is('T053','Voice Oohs');is('T127','Gunshot');is('T181','Bodhran');is('T245','Tubular Bells 3');is('T373','Bag Pipe 5');is('T437','Bag Pipe 8');is('T629','Soft Sax 18');is('T757','Soft Sax 21');is('T999','Electoric Giutar (Clean) 16');
  is('R000','8Beat 1');is('R123','Dance 1');is('R185','China Folk 1');is('R313','Chart Pop2');is('R441','Rumba2');is('R569','Bolero2');is('R701','Foxtrot3');is('R835','8 Beat Pop6');is('R999','Big Band Shuffle 15');
  is('S001','Chopin Fantasie Impromptu');is('S043','Debussy La Fille aux Cheveux de Lin');is('S051','Czerny 599 No.001');is('S150','Czerny 599 No.100');
  assert.equal(d.search(items,{query:'t048'})[0].id,'T048'); assert(d.search(items,{type:'tone',query:'electric guitar'}).some(x=>x.name.startsWith('Electoric')));
  assert.equal(d.search(items,{query:'zzzz'}).length,0); assert(d.search(items,{type:'tone',query:'กีตาร์'}).length>50);
  // every tone has a sound file, every rhythm has a complete arrangement
  const raw=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/kawes-888.json')));
  raw.tones.forEach((n,k)=>{const p=d.programOf(k,n); assert(p>=0&&p<128); assert(k<128||p>0,n)});
  for(let k=0;k<128;k++) assert(fs.existsSync(path.join(__dirname,'../sounds/'+String(k).padStart(3,'0')+'.bin')));
  raw.rhythms.forEach((n,k)=>{const x=r.arrangement(k,n),len=x.meter*x.div; assert(x.bpm>=40&&x.bpm<=220,n); for(const l of [...Object.values(x.drums),x.bass,x.comp]) assert.equal(l.length,len,n); assert.deepEqual(x,r.arrangement(k,n))});
  assert.equal(r.styleOf('Jazz Waltz2'),'jazzwaltz'); assert.equal(r.styleOf('BossaNova2'),'bossa'); assert.equal(r.styleOf('8Beat 3'),'beat8');
  assert.equal(r.readChord([45]).name,'A'); assert.equal(r.readChord([45,48,52]).name,'Am'); assert.equal(r.readChord([43,47,50,53]).name,'G7'); assert.equal(r.readChord([48,49,50]),null);
  assert.equal(d.demos.size,29); for(const n of d.demos){const x=JSON.parse(fs.readFileSync(path.join(__dirname,'../data/demo/S'+String(n).padStart(3,'0')+'.json'))).notes; assert(x.length%4===0&&x.length>400); for(let q=0;q<x.length;q+=4) assert(x[q]>=0&&x[q+1]>0&&x[q+2]>=21&&x[q+2]<=108&&x[q+3]<=127)}
  // MIDI file round trip, tempo change, running status and damaged input
  const back=m.readMidiFile(m.midiFile([{t:0,m:[0x90,60,90]},{t:500,m:[0x80,60,0]}])); assert.deepEqual(back,[{t:0,m:[0x90,60,90]},{t:500,m:[0x80,60,0]}]);
  const t2=Uint8Array.from([77,84,104,100,0,0,0,6,0,0,0,1,0,96,77,84,114,107,0,0,0,22,0,0xFF,0x51,3,0x0F,0x42,0x40,0,0x90,60,90,96,60,0,0,62,80,0,0xFF,0x2F,0]); t2[21]=t2.length-22;
  assert.deepEqual(m.readMidiFile(t2).map(e=>e.t),[0,1000,1000]); assert.throws(()=>m.readMidiFile(Uint8Array.from([1,2,3]))); assert.throws(()=>m.readMidiFile(t2.slice(0,30)));
  // tutor
  const hit=(off,velocity)=>({result:'hit',note:60,want:[60],off,velocity});
  let a=t.analyze([10,14,8,12,9,11].map(o=>hit(o,64)),{steps:6,score:100}); assert.equal(a.timing.steady,2); assert(a.touch.flat && a.tips.includes('velocity-off'));
  a=t.analyze([-150,140,-120,160].map(o=>hit(o,undefined)),{steps:4,score:100}); assert(a.tips.includes('unsteady') && !a.touch);
  a=t.analyze([90,95,92,88].map(o=>hit(o)),{steps:4,score:100}); assert(a.tips.includes('late'));
  a=t.analyze([{result:'miss',note:61,want:[60]},{result:'miss',note:62,want:[60]}],{steps:1,score:0}); assert.equal(a.weak[0].n,2); assert(a.tips.includes('repeat'));
  assert(a.tips.every(x=>t.tipText[x])); assert.equal(t.trend([1,2],x=>x),null); assert.deepEqual(t.trend([90,90,90,60,60,60],x=>x),{now:90,before:60,n:3});
  // Every offline file must exist, or the whole update fails to install.
  const files=JSON.parse(fs.readFileSync(path.join(__dirname,'../sw.js'),'utf8').match(/const FILES = (\[.*?\]);/s)[1]);
  for(const x of files) if(x!=='./') assert(fs.existsSync(path.join(__dirname,'..',x.split('?')[0])),x);
  for(const x of fs.readdirSync(path.join(__dirname,'../js'))) assert(files.some(f=>f.split('?')[0]==='js/'+x),'not cached '+x);
  // One release number everywhere.
  const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8'), v=read('sw.js').match(/RELEASE = '(\d+)'/)[1];
  for(const f of ['index.html','sw.js',...fs.readdirSync(path.join(__dirname,'../js')).map(x=>'js/'+x)]) {
    for(const [,n] of read(f).matchAll(/\?v=(\d+)/g)) assert.equal(n,v,f);
    assert(!/from '\.\/[\w-]+\.js'/.test(read(f)),'unversioned import in '+f);
  }
  console.log('PASS: MIDI commands, port identity, MIDI file, 2150 manual entries, rhythms, practice analysis and offline files');
})().catch(e=>{console.error(e);process.exit(1)});
