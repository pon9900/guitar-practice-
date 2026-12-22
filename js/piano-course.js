import { handSteps } from './piano-core.js?v=19';
// Simplified teaching arrangements. One bass attack on each bar's downbeat.
// Lowercase letters are one octave above uppercase. '/' is an eighth note.
const pitches = {B_:59,C:60,D:62,E:64,F:65,G:67,A:69,B:71,c:72,d:74,e:76,f:77,g:79};
const bass = { C:48,D:50,E:52,F:53,G:43,A:45,B:47 };
function arrange(id,title,composer,bpm,level,meter,bars,roots,info) {
  const steps = [];
  const lines = bars.split('|');
  if (lines.length !== roots.length) throw Error(id+' missing bass');
  lines.forEach((line,bar)=>{
    const low = bass[roots[bar]];
    let total = 0;
    line.trim().split(/ +/).forEach((s,i)=>{
      const [,key,length] = s.match(/^([A-Ga-g]_?)([0-9.]+|\/)?$/);
      const note = pitches[key], beats = length === '/' ? 0.5 : Number(length || 1);
      if (!note || !low || !(beats>0)) throw Error(id+' invalid pitch');
      steps.push({notes:[note],beats,bar:bar+1,...(i===0 ? {bass:low} : {})});
      total += beats;
    });
    if (total !== meter) throw Error(id+' bar '+(bar+1)+' length '+total);
  });
  return {id,title,composer,bpm,level,meter,steps,info,credit:composer+' · ฉบับฝึกเปียโนในคีย์ C'};
}
const original = 'บทประพันธ์สำหรับห้องซ้อม';
export const pieces = [
  arrange('bells','Hot Cross Buns','ทำนองพื้นบ้านอังกฤษ',68,1,4,
    'E D C2|E D C2|C/ C/ C/ C/ D/ D/ D/ D/|E D C2','CCGC',
    'เริ่มด้วยนิ้วกลางที่ E4 เล่นโน้ตสั้นแปดตัวในห้องที่สามให้เท่ากัน'),
  arrange('mary','Mary Had a Little Lamb','ทำนองอเมริกัน',76,1,4,
    'E D C D|E E E2|D D D2|E G G2|E D C D|E E E E|D D E D|C4','CCGCCCGC',
    'คงตำแหน่งมือขวาไว้ที่ C4–G4 ยกนิ้วให้พ้นคีย์ก่อนเล่นโน้ตซ้ำ'),
  arrange('joy','Ode to Joy','L. van Beethoven',82,1,4,
    'E E F G|G F E D|C C D E|E1.5 D/ D2|E E F G|G F E D|C C D E|D1.5 C/ C2|D D E C|D E/ F/ E C|D E/ F/ E D|C D G2|E E F G|G F E D|C C D E|D1.5 C/ C2','CGCGCGCGGCGGCGCC',
    'ฝึกสองประโยคแรกให้คล่อง แล้วสังเกตความต่างของโน้ตลงท้าย'),
  arrange('star','Twinkle, Twinkle, Little Star','ทำนองพื้นบ้านฝรั่งเศส',78,1,4,
    'C C G G|A A G2|F F E E|D D C2|G G F F|E E D2|G G F F|E E D2|C C G G|A A G2|F F E E|D D C2','CFFCGCGCCFFC',
    'ฟังช่วงกระโดดจากโดไปซอล ขยับมือไปทางขวาเล็กน้อยเพื่อเอื้อมถึงลา'),
  arrange('jacques','Frère Jacques','ทำนองพื้นบ้านฝรั่งเศส',84,1,4,
    'C D E C|C D E C|E F G2|E F G2|G/ A/ G/ F/ E C|G/ A/ G/ F/ E C|C G C2|C G C2','CCCCFFCC',
    'ลองฟังหนึ่งห้องแล้วเล่นตอบในห้องถัดไป สลับระหว่างโน้ตยาวกับสั้น'),
  arrange('row','Row, Row, Row Your Boat','ทำนองพื้นบ้าน',84,2,3,
    'C1.5 C1.5|C D/ E1.5|E D/ E F/|G3|c/ c/ c/ G/ G/ G/|E/ E/ E/ C/ C/ C/|G F/ E D/|C3','CCFCCCGC',
    'ฉบับฝึกนับสามจังหวะต่อห้อง ค่อย ๆ ลดแรงกดในชุดโน้ตซ้ำ'),
  arrange('london','London Bridge','ทำนองพื้นบ้านอังกฤษ',88,2,4,
    'G1.5 A/ G F|E F G2|D E F2|E F G2|G1.5 A/ G F|E F G2|D2 G2|E C3','CCGCCCGC',
    'จับจังหวะยาวแล้วสั้นในห้องแรกให้แม่นก่อนเพิ่มความเร็ว'),
  arrange('jingle','Jingle Bells · ท่อนรับ','J. Pierpont',96,2,4,
    'E E E2|E E E2|E G C D|E4|F F F F|F E E E/ E/|E D D E|D2 G2|E E E2|E E E2|E G C D|E4|F F F F|F E E E/ E/|G G F D|C4','CCCCFFGGCCCCFFGC',
    'ฝึกท่อนรับโดยเริ่มช้า ๆ ระวังโน้ตมีสั้นสองตัวติดกัน'),
  arrange('pier','แสงแรกที่ท่าเรือ',original,72,1,4,
    'C E G2|G E D2|F E D C|D4|C E G E|F G A2|G E D2|C4','CGFGCFGC',
    'กดเสียงเบสสั้น ๆ ที่ต้นห้อง แล้วให้มือขวาพาทำนองไปต่อ'),
  arrange('rain','ฝนบนหลังคา',original,76,2,3,
    'A E A|G E D|F C F|E3|A E c|B G E|F E D|E3|A G E|F E C|D E G|C3','ACFGAEFGAFGC',
    'นับหนึ่ง สอง สาม เน้นจังหวะแรกเบา ๆ แล้วผ่อนน้ำหนักที่เหลือ'),
  arrange('tide','คลื่นย้อนฝั่ง',original,92,3,4,
    'E/ G/ A c B|A G/ E/ D2|F/ G/ A G F|E D C2|G/ A/ c d e|d c/ A/ G2|A/ G/ E D E|C4|C/ E/ G A G|D/ E/ F A G|E D/ C/ D G|C4','AGFCCGFCCFGC',
    'ซ้อมการเปลี่ยนตำแหน่งจาก C4 ถึง E5 ทีละท่อน ใช้เสียงเบสช่วยจับจังหวะ'),
  arrange('night','คืนดาวตก',original,88,3,3,
    'E/ G/ c G|D/ G/ B G|C/ F/ A F|D/ G/ B2|E/ A/ c e|d/ c/ B G|A/ G/ F D|E3|c/ B/ A E|G/ F/ E C|D/ E/ F B_|C3','CGFGAGFEACGC',
    'รักษาจังหวะสามให้สม่ำเสมอ เล่นเสียงสูงให้เบาลงเหมือนเสียงไกลออกไป')
];

export function forHand(source,hand) {
  if (source.onsets) return {...source,steps:handSteps(source,hand)};
  if (!source.steps[0]?.bass || hand === 'right') return source;
  const steps = hand === 'left'
    ? source.steps.filter(s=>s.bass).map(s=>({notes:[s.bass],beats:source.meter,bar:s.bar}))
    : source.steps.map(s=>s.bass ? {...s,notes:[s.bass,...s.notes]} : s);
  return {...source, steps};
}

// Use real measure boundaries for arranged scores and short phrases for legacy melodies.
export function phrases(steps) {
  if (!steps.length) return [];
  const bars = !!steps[0].bar;
  const groups = [];
  steps.forEach((s,i)=>{
    const k = bars ? Math.floor((s.bar-1)/4) : Math.floor(i/12);
    (groups[k] ||= {start:i,end:i}).end=i+1;
  });
  const found = groups.filter(Boolean);
  if (found.length<2) return [];
  return found.map(({start,end},i)=>({ start,end,
    title:'ท่อน '+(i+1)+' · '+(bars ? 'ห้อง '+steps[start].bar+'–'+steps[end-1].bar : 'ขั้น '+(start+1)+'–'+end)
  }));
}

export const course = [
  ['เริ่มจากโดกลาง','ฝึกวางนิ้วให้คล่อง แล้วเล่นทำนองแรก',['five','left','bells','mary']],
  ['ย้ายตำแหน่งมือ','สอดนิ้วโป้งและเล่นโน้ตต่อเนื่อง',['scale','joy','star','jacques']],
  ['ฟังเสียงประสาน','ฝึกคอร์ด เสียงเบส และการเล่นสองมือ',['arp','chords','both','pier']],
  ['คุมจังหวะ','สลับโน้ตยาว สั้น และจังหวะสาม',['minor','rain','row','london']],
  ['เล่นให้เป็นเพลง','เปลี่ยนช่วงเสียงและรักษาความเร็ว',['g','jingle','tide','night']]
];

// Clock positions use AudioContext seconds. Each attack belongs to only one window.
export function timeGrid(steps,bpm,start) {
  let beat=0;
  const unit=60/bpm;
  return steps.map((s,i)=>{
    const at=start+unit*beat;
    beat+=s.beats;
    const tolerance=Math.min(0.22, unit*0.4);
    return {at,open:at-Math.min(tolerance,(steps[i-1]?.beats??1)*unit*.48),
      close:at+Math.min(tolerance,s.beats*unit*.48)};
  });
}
