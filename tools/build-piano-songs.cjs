// Builds data/piano/*.json and data/piano-songs.json.
//   node tools/build-piano-songs.cjs <folder of .mid files> <credits.json>
// 1) full piano scores from the Mutopia Project (converted to MIDI with LilyPond)
// 2) easy two-hand arrangements, written here, of tunes in the public domain
const fs=require('fs'), path=require('path'), root=path.join(__dirname,'..'), out=path.join(root,'data/piano');
const base={C:60,D:62,E:64,F:65,G:67,A:69,B:71,c:72,d:74,e:76,f:77,g:79,a:81};
// Letters as in ABC notation: G, is below middle C, c is the octave above. ^ sharp, _ flat, z rest. / is half a beat.
const tunes=require('./piano-tunes.json');
function arrange(t) {
  const bars=t.melody.split('|').map(s=>s.trim()), chords=t.chords.trim().split(/\s+/), notes=[]; let at=0;
  if (bars.length!==chords.length) throw Error(t.id+': '+bars.length+' bars, '+chords.length+' chords');
  let low=127;
  bars.forEach((bar,k)=>{ let sum=0;
    for (const s of bar.split(/\s+/)) { const m=s.match(/^([_^]?)([A-Ga-gz])(,?)([\d.]+|\/\/?)?$/); if (!m) throw Error(t.id+' bar '+(k+1)+': '+s);
      const len=m[4]==='/'?.5:m[4]==='//'?.25:Number(m[4]||1);
      if (m[2]!=='z') { const n=base[m[2]]+(m[1]==='^'?1:m[1]==='_'?-1:0)-(m[3]?12:0); low=Math.min(low,n); notes.push([at+sum,len*.95,n,0]); }
      sum+=len; }
    if (Math.abs(sum-t.beats)>1e-6) throw Error(t.id+' bar '+(k+1)+' has '+sum+' beats'); at+=t.beats; });
  const deep=low<60;
  chords.forEach((c,k)=>{ const two=c.split('/'), spans=two.length===1?[t.beats]:t.beats===3?[2,1]:[t.beats/2,t.beats/2]; let p=k*t.beats;
    two.forEach((x,i)=>{ const m=x.match(/^([A-G])([#b]?)(m?)$/); if (!m) throw Error(t.id+' chord '+x);
      let r=(base[m[1]]+(m[2]==='#'?1:m[2]==='b'?-1:0))%12; r+=deep?36:(r>7?36:48);
      const third=r+(m[3]?3:4), shape=deep?[r,r+7,r+12,r+7]:[r,r+7,third,r+7];
      for (let b=0;b<spans[i];b++) { let n=shape[t.beats===3&&b===2?1:b]; if (t.beats===3&&b) n=deep?(b===1?r+7:r+12):(b===1?third:r+7); if (n<low) notes.push([p+b,.95,n,1]); }
      p+=spans[i]; }); });
  notes.sort((a,b)=>a[0]-b[0]||a[2]-b[2]);
  return {title:t.title,composer:t.composer,bpm:t.bpm,beats:t.beats,beatType:4,measures:bars.map((_,i)=>[i*t.beats,t.beats]),hands:1,stride:4,notes:notes.flat(),source:{original:t.composer,site:'ทำนองหมดลิขสิทธิ์',maintainer:'เรียบเรียงสำหรับห้องซ้อมนี้'}};
}
(async()=>{
  const {midiSong,levelOf}=await import('../js/piano-midi.js'), [,,dir,credits]=process.argv;
  fs.rmSync(out,{recursive:true,force:true}); fs.mkdirSync(out,{recursive:true}); const list=[];
  const save=(id,kind,s,level=levelOf(s))=>{ fs.writeFileSync(path.join(out,id+'.json'),JSON.stringify(s)); list.push({file:id+'.json',title:s.title,composer:s.composer,level,kind}); };
  for (const t of tunes) save('t-'+t.id,'e',arrange(t),1);
  for (const c of JSON.parse(fs.readFileSync(credits))) { const s=midiSong(new Uint8Array(fs.readFileSync(path.join(dir,c.file))),c.title); s.composer=c.composer; delete s.gap; s.source={original:c.composer,site:'Mutopia Project',maintainer:c.maintainer,license:c.license}; if (c.bpm) s.bpm=c.bpm; save('p-'+c.id,'p',s,c.level); }
  fs.writeFileSync(path.join(root,'data/piano-songs.json'),JSON.stringify(list)); console.log(list.length+' songs');
})();
