// Accompaniment band: drums, bass and chords by genre. The app's own patterns,
// chosen by each rhythm's name in the manual - not the instrument's recordings.
// Drums  k kick s snare h hat o open p pedal d ride r rim t/m/l toms c clap q/g conga a maracas v clave b bell
// Bass   R root 3 third 5 fifth 6 sixth 8 octave      Chords  X held x short 1-4 broken
import { drum, play, load, output } from './piano-voice.js?v=19';

const P = {
  beat8:{label:'8 บีต',meter:4,div:2,bpm:[96,124],k:['x...x...','x..xx...','x...x.x.'],s:['..x...x.'],h:['xxxxxxxx'],bass:['R...R.5.','R..RR...','R.R.5.R.'],comp:['X...X...','x.xx.xx.','12343232'],inst:[0,4,25,27]},
  beat16:{label:'16 บีต',meter:4,div:4,bpm:[84,108],k:['x......xx.x.....','x.....x.x.......'],s:['....x.......x...','....x..x....x...'],h:['xxxxxxxxxxxxxxxx','x.x.x.x.x.x.x.x.'],bass:['R.....R.R...5...','R..R....R..R.5..'],comp:['X.......X.......','x..x..x...x..x..'],inst:[4,5,27]},
  ballad:{label:'บัลลาด',meter:4,div:2,bpm:[62,80],k:['x...x...','x..xx...'],r:['..x...x.'],h:['xxxxxxxx','x.x.x.x.'],bass:['R...5...','R......5'],comp:['12343232','X.......','X...X...'],inst:[0,4,48,24]},
  rock:{label:'ร็อก',meter:4,div:2,bpm:[112,140],k:['x..xx...','x.x.x...','x...xx..'],s:['..x...x.'],h:['xxxxxxxx','x.x.x.x.'],bass:['RRRRRRRR','R.RRR.RR'],comp:['X...X...','x.xxx.xx'],inst:[29,30,27]},
  funk:{label:'ฟังก์',meter:4,div:4,bpm:[92,110],k:['x..x..x...x.....','x.....x..x......'],s:['....x..x.x..x...','....x.......x..x'],h:['x.x.x.x.x.x.x.x.','xxxxxxxxxxxxxxxx'],bass:['R..R..8...R.5.8.','R.R....8R..5....'],comp:['..x...x...x..x..','....x..x....x...'],inst:[7,27,28,17]},
  dance:{label:'แดนซ์',meter:4,div:2,bpm:[118,134],k:['x.x.x.x.'],c:['..x...x.'],o:['.x.x.x.x'],bass:['.R.R.R.R','R.8.R.8.','RRRRRRRR'],comp:['x..x..x.','.x.x.x.x','X.......'],inst:[81,50,62,0]},
  swing:{label:'สวิง',meter:4,div:3,bpm:[124,164],k:['x.....x.....'],p:['...x.....x..'],d:['x..x.xx..x.x'],bass:['R..3..5..6..','R..5..8..5..'],comp:['.....x...x..','x....x......','...x.....x..'],inst:[0,26,61,17]},
  shuffle:{label:'ชัฟเฟิล',meter:4,div:3,bpm:[104,132],k:['x.....x.....','x.....x.x...'],s:['...x.....x..'],h:['x.xx.xx.xx.x'],bass:['R.R3.35.56.6','R..R..5..5..'],comp:['x.xx.xx.xx.x','...x.....x..'],inst:[17,27,0]},
  six:{label:'6/8',meter:4,div:3,bpm:[58,76],k:['x.....x.....','x.....x..x..'],s:['...x.....x..'],h:['xxxxxxxxxxxx'],bass:['R.....5.....','R.....R..5..'],comp:['123432123432','X.....X.....'],inst:[0,25,48,16]},
  waltz:{label:'วอลทซ์',meter:3,div:2,bpm:[90,150],k:['x.....'],r:['..x.x.'],h:['x.x.x.','......'],bass:['R.....'],comp:['..x.x.'],inst:[0,21,48,24]},
  jazzwaltz:{label:'แจ๊สวอลทซ์',meter:3,div:3,bpm:[110,150],k:['x........'],p:['...x.....'],d:['x..x.xx..'],bass:['R..3..5..','R.....5..'],comp:['...x.x...','x....x...'],inst:[0,26,11]},
  bossa:{label:'บอสซา',meter:4,div:4,bpm:[68,84],k:['x..xx..xx..xx..x'],r:['x..x..x...x..x..','x..x...x..x..x..'],h:['xxxxxxxxxxxxxxxx'],bass:['R..55..5R..55..5'],comp:['x...x..x..x.x...','x..x..x...x..x..'],inst:[24,4]},
  samba:{label:'แซมบา',meter:4,div:4,bpm:[88,108],k:['x..xx..xx..xx..x'],a:['xxxxxxxxxxxxxxxx'],s:['x.x.xx.x.x.xx.x.'],g:['..x...x...x...xx'],bass:['R..55..5R..55..5'],comp:['x.x..x.x.x.xx.x.'],inst:[24,0]},
  latin:{label:'ละติน',meter:4,div:2,bpm:[104,132],k:['x...x...'],v:['x..x..x.'],b:['x.x.x.x.'],q:['..x...x.'],g:['......xx'],bass:['R..5..8.','...5..R.'],comp:['x.xx.xx.','1.32.31.'],inst:[0,24]},
  tango:{label:'แทงโก้',meter:4,div:2,bpm:[112,126],k:['x.x.x.x.'],s:['x.x.x.xx'],bass:['R...5...'],comp:['x.x.x.xx'],inst:[21,23]},
  reggae:{label:'เร็กเก้',meter:4,div:2,bpm:[70,88],k:['....x...'],r:['....x...'],h:['.xxx.xxx'],bass:['R.R3..5.','..R.R.3.'],comp:['..x...x.','.x.x.x.x'],inst:[17,27]},
  march:{label:'มาร์ช/โพลกา',meter:2,div:2,bpm:[108,126],k:['x...'],s:['.x.x','..xx'],h:['x.x.'],bass:['R.5.'],comp:['.x.x'],inst:[21,61,0]},
  country:{label:'คันทรี',meter:4,div:2,bpm:[100,124],k:['x...x...'],s:['..x...x.','.x.x.x.x'],h:['xxxxxxxx'],bass:['R...5...'],comp:['..x...x.','.xxx.xxx'],inst:[25,105]},
  asia:{label:'เอเชีย',meter:4,div:2,bpm:[76,104],k:['x...x...'],r:['..x...xx'],b:['x...x...'],bass:['R...5...'],comp:['12343212','1.3.5.3.'.replace('5','4')],inst:[107,15,46]}
};
const rules = [
  ['jazzwaltz',/jazz waltz/i],['waltz',/waltz|walzer|mazurka|boston/i],['six',/6-8|6\/8|12-8|slow rock/i],['bossa',/bossa/i],['samba',/samba|carnival/i],
  ['reggae',/reggae/i],['tango',/tango/i],['asia',/china|xin jiang|shan bei|yun nan|he nan|an hui|guang|xi zang|mongol|korean|enka/i],
  ['ballad',/ballad|bld|slow|love song|worship|chillout|lounge|easy listening|serenade|piano \d|new age/i],
  ['march',/march|polka|tarantella|schlager alp/i],['country',/country|cntry|reel|jig|hoedown|two step|blue ?grass|pickin|gay gordons|folk/i],
  ['shuffle',/shuff|shfl|blues|boogie|twist|hully/i],['swing',/jazz|swing|big band|bebop|dixie|ragtime|charl|fast band|jive|quick step|fox|show tune|pub piano/i],
  ['latin',/rumba|cha cha|mambo|salsa|latin|bolero|beguine|cumbia|merengue|bachata|calypso|guijira|cuban|danzon|paso|carib|joropo|norteno|tijuana|grupera|parranda|forro/i],
  ['dance',/dance|disco|house|techno|trance|rave|club|euro|ibiza|electro/i],['funk',/funk|soul|r&b|rap|hip hop|groove|motown/i],
  ['rock',/rock/i],['beat16',/16 ?beat|unplugged/i]
];
export const styleOf = name => rules.find(([,r])=>r.test(name))?.[0] || 'beat8';
export const styles = P;
// The same rhythm number always gives the same arrangement.
export function arrangement(index,name='') {
  const id = styleOf(name), p = P[id], seed = Math.imul(index+7,2654435761)>>>0;
  const pick = (a,shift) => a[(seed>>>shift)%a.length], out = {id,label:p.label,meter:p.meter,div:p.div,drums:{},bass:pick(p.bass,3),comp:pick(p.comp,7),inst:pick(p.inst,11)};
  for (const d of 'kshoprcdtmlqgavb') if (p[d]) out.drums[d] = pick(p[d],d.charCodeAt(0)%13);
  let bpm = p.bpm[0]+(seed>>>5)%(p.bpm[1]-p.bpm[0]+1);
  if (/fast|uptempo/i.test(name)) bpm = Math.round(bpm*1.15);
  if (/slow/i.test(name)) bpm = Math.round(bpm*0.92);
  return {...out,bpm};
}
export const programs = a => ['drums',a.id==='swing'||a.id==='jazzwaltz'||a.id==='bossa'?32:33,a.inst];

const shapes = {'':[0,4,7],m:[0,3,7],'7':[0,4,7,10],m7:[0,3,7,10],maj7:[0,4,7,11],dim:[0,3,6],aug:[0,4,8],sus4:[0,5,7]};
const tones = ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'];
export const chord = (root,kind='') => ({root,kind,notes:shapes[kind],name:tones[root]+kind});
// Multi-finger chords as played; a single key gives its major chord.
export function readChord(notes) {
  if (!notes.length) return null;
  const pcs = [...new Set([...notes].sort((a,b)=>a-b).map(n=>n%12))];
  if (pcs.length===1) return chord(pcs[0]);
  for (const root of pcs) {
    const key = pcs.map(n=>(n-root+12)%12).sort((a,b)=>a-b).join();
    const kind = Object.keys(shapes).find(k=>shapes[k].join()===key);
    if (kind!==undefined) return chord(root,kind);
  }
  return null;
}
export function voicing(c,shift=0) { return c.notes.map(i=>{ let n=48+(c.root+i)%12; if (n<53) n+=12; return n+shift; }).sort((a,b)=>a-b); }
const bassNote = (c,s,shift=0) => { const low=(c.root>7?24:36)+c.root+shift, iv={R:0,3:c.notes[1],5:c.notes[2],6:9,8:12}[s]; return low+iv; };

// Chords for the band to play by itself, one per bar, until a chord is chosen.
const loops = {minor:[chord(9,'m'),chord(5),chord(0),chord(7)],pop:[chord(0),chord(9,'m'),chord(5),chord(7)],blues:[chord(0,'7'),chord(5,'7'),chord(0,'7'),chord(7,'7')],jazz:[chord(2,'m7'),chord(7,'7'),chord(0,'maj7'),chord(9,'m7')],simple:[chord(0),chord(5),chord(7),chord(0)]};
const loopOf = {tango:'minor',dance:'minor',latin:'minor',shuffle:'blues',funk:'blues',swing:'jazz',jazzwaltz:'jazz',bossa:'jazz',waltz:'simple',march:'simple',country:'simple',reggae:'simple'};
export const autoChord = (style,bar) => loops[loopOf[style]||'pop'][bar%4];
export function band(getCtx,onBeat=()=>{}) {
  let run = null, volume = 0.75, current = null, shift = 0, auto = true;
  const gain = () => { const g=getCtx().createGain(); g.gain.value=volume; g.connect(output()); return g; };
  const beatLength = () => 60/run.bpm;
  function step(a,i,at) {
    const n=a.meter*a.div, k=i%n, unit=beatLength()/a.div, out=run.out, strong=k%a.div===0;
    if (run.fill && i>=run.fill.from) {
      if (i>=run.fill.to) { run.fill=null; drum('x',at,0.8,out); }
      else {
        const left=run.fill.to-i, tom=left>n/3?'s':left>n/6?'t':'l';
        drum(tom,at,strong?0.85:0.6,out); if (a.div<3) drum(tom,at+unit/2,0.5,out);
        if (strong) drum('k',at,0.8,out); return;
      }
    }
    for (const [d,line] of Object.entries(a.drums)) if (line[k]==='x') drum(d,at,strong?0.85:0.62,out);
    const now = current || (auto ? autoChord(a.id,Math.floor(i/n)) : null);
    if (!now) return;
    const bass=programs(a)[1], b=a.bass[k];
    if (b && b!=='.') { let len=1; while (len<a.div*2 && a.bass[(k+len)%n]==='.') len++; play(bass,bassNote(now,b,shift),strong?98:84,{when:at,length:len*unit*0.92,gain:1.15,to:out}); }
    const c=a.comp[k];
    if (!c || c==='.') return;
    const v=voicing(now,shift);
    if (c==='X') { let len=1; while (len<n && a.comp[(k+len)%n]==='.') len++; v.forEach(x=>play(a.inst,x,66,{when:at,length:len*unit*0.97,gain:0.55,to:out})); }
    else if (c==='x') v.forEach(x=>play(a.inst,x,strong?74:66,{when:at,length:unit*0.8,gain:0.55,to:out}));
    else { const j=Number(c)-1; play(a.inst,j<v.length?v[j]:v[j-v.length]+12,72,{when:at,length:unit*2,gain:0.7,to:out}); }
  }
  function tick() {
    if (!run) return;
    const c=getCtx();
    if (c!==run.ctx) return start(run.a,run.bpm);
    if (run.next<c.currentTime-0.25) run.next=c.currentTime+0.05;
    while (run.next<c.currentTime+0.16) {
      step(run.a,run.i,run.next);
      if (run.i%run.a.div===0) { const b=run.i/run.a.div%run.a.meter; run.beats.push([run.next,b]); }
      run.next+=beatLength()/run.a.div; run.i++;
    }
    while (run.beats.length && run.beats[0][0]<=c.currentTime) onBeat(run.beats.shift()[1]);
  }
  function stop() { if (!run) return; clearInterval(run.timer); const g=run.out; g.gain.setTargetAtTime(0,getCtx().currentTime,0.03); setTimeout(()=>g.disconnect(),300); run=null; }
  function start(a,bpm) {
    stop(); const c=getCtx();
    programs(a).forEach(p=>load(p).catch(()=>{}));
    run={ctx:c,out:gain(),a,bpm,i:0,next:c.currentTime+0.06,beats:[],fill:null};
    run.timer=setInterval(tick,30); tick();
  }
  return {start,stop,get playing(){return !!run}, get chord(){return current}, setChord(c){current=c}, auto(v){auto=v}, transpose(v){shift=v},
    tempo(v){if(run) run.bpm=v}, volume(v){volume=v;if(run) run.out.gain.value=v},
    change(a){if(run){const b=run.bpm;start(a,b)}},
    fill(){ if(!run) return false; const n=run.a.meter*run.a.div, i=run.i, left=n-i%n; run.fill={from:left<run.a.div?i+left:i,to:left<run.a.div?i+left+n:i+left}; return true; }};
}
