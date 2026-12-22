// Software accompaniment. These are the app's own drum patterns by genre,
// not samples or copies of the instrument's built-in rhythms.
// k kick, s snare, h closed hat, o open hat, r rim/clave, t low tom
const P = {
  beat8:{label:'8 บีต',meter:4,div:2,k:'x...x...',s:'..x...x.',h:'xxxxxxxx'},
  beat16:{label:'16 บีต',meter:4,div:4,k:'x......xx.x.....',s:'....x.......x...',h:'xxxxxxxxxxxxxxxx'},
  ballad:{label:'บัลลาด',meter:4,div:2,k:'x....x..',r:'..x...x.',h:'xxxxxxxx'},
  rock:{label:'ร็อก',meter:4,div:2,k:'x..xx...',s:'..x...x.',h:'xxxxxxxo'},
  funk:{label:'ฟังก์',meter:4,div:4,k:'x..x..x...x.....',s:'....x..x.x..x...',h:'x.x.x.x.x.x.x.o.'},
  dance:{label:'แดนซ์',meter:4,div:2,k:'x.x.x.x.',s:'..x...x.',h:'.....x..',o:'.x.x.x.x'},
  swing:{label:'สวิง',meter:4,div:3,k:'x.....x.....',s:'...x.....x..',h:'x..x.xx..x.x'},
  shuffle:{label:'ชัฟเฟิล',meter:4,div:3,k:'x.....x.x...',s:'...x.....x..',h:'x.xx.xx.xx.x'},
  six:{label:'6/8 ช้า',meter:4,div:3,k:'x.....x.....',s:'...x.....x..',h:'xxxxxxxxxxxx'},
  waltz:{label:'วอลทซ์',meter:3,div:2,k:'x.....',r:'..x.x.',h:'x.x.x.'},
  jazzwaltz:{label:'แจ๊สวอลทซ์',meter:3,div:3,k:'x........',r:'.....x...',h:'x..x.xx..'},
  bossa:{label:'บอสซา',meter:4,div:4,k:'x..xx..xx..xx..x',r:'x..x..x...x..x..',h:'xxxxxxxxxxxxxxxx'},
  samba:{label:'แซมบา',meter:4,div:4,k:'x..xx..xx..xx..x',s:'x.x.xx.x.x.xx.x.',h:'xxxxxxxxxxxxxxxx'},
  latin:{label:'ละติน',meter:4,div:2,k:'x..xx..x',r:'x..x..x.',t:'......xx',h:'x.x.x.x.'},
  tango:{label:'แทงโก้',meter:4,div:2,k:'x.x.x.x.',s:'x.x.x.xx'},
  reggae:{label:'เร็กเก้',meter:4,div:2,k:'....x...',r:'....x...',h:'.x.x.x.x'},
  march:{label:'มาร์ช/โพลกา',meter:2,div:2,k:'x...',s:'.x.x',h:'x.x.'}
};
const rules = [
  ['jazzwaltz',/jazz waltz/i],['waltz',/waltz|walzer|mazurka/i],['six',/6-8|6\/8|12-8|slow rock/i],['bossa',/bossa/i],['samba',/samba|carnival/i],
  ['reggae',/reggae/i],['tango',/tango/i],['ballad',/ballad|bld|slow|love song|worship|chillout|lounge|easy listening|serenade/i],
  ['march',/march|polka|reel|jig|hoedown|two step|blue ?grass/i],['shuffle',/shuff|shfl|blues|boogie|twist/i],
  ['swing',/jazz|swing|big band|bebop|dixie|ragtime|charl|fast band|jive|quick step|fox/i],
  ['latin',/rumba|cha cha|mambo|salsa|latin|bolero|beguine|cumbia|merengue|bachata|calypso|guijira|cuban|danzon|paso|carib/i],
  ['dance',/dance|disco|house|techno|trance|rave|club|euro|ibiza/i],['funk',/funk|soul|r&b|rap|hip hop|groove/i],
  ['rock',/rock/i],['beat16',/16 ?beat/i]
];
export const styleOf = name => rules.find(([,r])=>r.test(name))?.[0] || 'beat8';
export const styles = P;
export function stepsAt(style,step) {
  const p = P[style], n = p.meter*p.div;
  return ['k','s','h','o','r','t'].filter(d=>p[d]?.[step%n]==='x' || (d==='o' && p.h?.[step%n]==='o'));
}

export function drummer(getCtx) {
  let run = null, volume = 0.6, noise, noiseCtx;
  function hit(c,out,d,at) {
    const g = c.createGain(); g.connect(out);
    const env = (v,len)=>{g.gain.setValueAtTime(v,at);g.gain.exponentialRampToValueAtTime(0.001,at+len)};
    if (d==='k' || d==='t') {
      const o = c.createOscillator(); o.connect(g);
      o.frequency.setValueAtTime(d==='k'?130:190,at); o.frequency.exponentialRampToValueAtTime(d==='k'?46:90,at+0.11);
      env(d==='k'?0.9:0.5,0.24); o.start(at); o.stop(at+0.26);
      return;
    }
    if (noiseCtx!==c) {
      noiseCtx = c; noise = c.createBuffer(1,c.sampleRate*0.4,c.sampleRate);
      const x = noise.getChannelData(0); for (let i=0;i<x.length;i++) x[i]=Math.random()*2-1;
    }
    const s = c.createBufferSource(), f = c.createBiquadFilter();
    s.buffer = noise; s.connect(f).connect(g);
    f.type = d==='s' || d==='r' ? 'bandpass':'highpass';
    f.frequency.value = {s:1900,r:2600,h:7500,o:7000}[d]; if (d==='r') f.Q.value = 7;
    const len = {s:0.15,r:0.05,h:0.045,o:0.22}[d];
    env({s:0.5,r:0.8,h:0.16,o:0.2}[d],len); s.start(at); s.stop(at+len+0.02);
  }
  function tick() {
    if (!run) return;
    const c = getCtx();
    if (c!==run.ctx) return begin(run.style,run.bpm); // audio was rebuilt after an interruption
    if (run.next < c.currentTime-0.2) run.next = c.currentTime+0.05;
    while (run.next < c.currentTime+0.14) {
      for (const d of stepsAt(run.style,run.step)) hit(c,run.out,d,run.next);
      run.next += 60/run.bpm/P[run.style].div; run.step++;
    }
  }
  function stop() {
    if (!run) return;
    clearInterval(run.timer);
    try { run.out.disconnect(); } catch {}
    run = null;
  }
  function begin(style,bpm) {
    stop();
    const c = getCtx(), out = c.createGain();
    out.gain.value = volume; out.connect(c.destination);
    run = {ctx:c,out,style,bpm,step:0,next:c.currentTime+0.08};
    run.timer = setInterval(tick,30); tick();
  }
  return {start:begin,stop,get playing(){return !!run},
    tempo(bpm){if(run) run.bpm=bpm},
    volume(v){volume=v;if(run) run.out.gain.value=v},
    style(s){if(run && run.style!==s) begin(s,run.bpm)}};
}
