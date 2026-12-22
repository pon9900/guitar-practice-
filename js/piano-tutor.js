// Turns one practice round into findings, and past rounds into a trend.
const mean = a => a.reduce((x,y)=>x+y,0)/a.length;
const spread = a => { const m=mean(a); return Math.sqrt(mean(a.map(x=>(x-m)**2))); };
const median = a => [...a].sort((x,y)=>x-y)[a.length>>1];
const round = n => Math.round(n);

// events: {i, note, result, velocity?, off?}; off = milliseconds from the beat.
export function analyze(events,{steps=0,score=0,missed=0,both=false}={}) {
  const good = events.filter(e=>['hit','done','partial'].includes(e.result)), wrong = events.filter(e=>e.result==='miss');
  const out = {score,steps,missed,wrong:wrong.length,weak:[],timing:null,touch:null,tips:[]};
  const count = new Map();
  for (const e of wrong) if (e.want?.length) {
    const key = e.want.join();
    count.set(key,{notes:e.want,played:e.note,n:(count.get(key)?.n || 0)+1});
  }
  out.weak = [...count.values()].sort((a,b)=>b.n-a.n).slice(0,3);
  const off = events.filter(e=>['hit','done'].includes(e.result) && Number.isFinite(e.off)).map(e=>e.off);
  if (off.length>=4) {
    const bias = median(off);
    out.timing = {n:off.length,bias:round(bias),steady:round(spread(off)),within:round(100*off.filter(x=>Math.abs(x-bias)<=60).length/off.length)};
  }
  const v = good.map(e=>e.velocity).filter(Number.isFinite);
  if (v.length>=6) {
    out.touch = {n:v.length,avg:round(mean(v)),spread:round(spread(v)),flat:new Set(v).size===1};
    const hands = both ? [good.filter(e=>e.velocity && e.hand==='left'),good.filter(e=>e.velocity && e.hand==='right')].map(a=>a.map(e=>e.velocity)) : [];
    if (hands.length && hands.every(a=>a.length>=3)) out.touch.hands = hands.map(a=>round(mean(a)));
  }
  const tip = s => out.tips.push(s);
  if (out.weak[0]?.n>=2) tip('repeat');
  if (missed && missed>=steps*0.2) tip('slower');
  else if (out.timing && out.timing.steady>55) tip('unsteady');
  else if (out.timing && Math.abs(out.timing.bias)>70) tip(out.timing.bias>0?'late':'early');
  if (out.touch?.flat) tip('velocity-off');
  else if (out.touch && out.touch.spread>18) tip('uneven');
  if (out.touch?.hands && out.touch.hands[0]>out.touch.hands[1]+8) tip('left-loud');
  if (!out.tips.length) tip(out.timing ? 'faster' : score>=90 ? 'try-timed' : 'again');
  return out;
}
export const tipText = {
  repeat:'มีจุดที่พลาดซ้ำ ลองเล่นเฉพาะโน้ตก่อนหน้าและหลังจุดนั้นช้า ๆ 5 รอบ',
  slower:'ตามจังหวะไม่ทันหลายขั้น ลดความเร็วลง 10 BPM ก่อน',
  unsteady:'จังหวะยังแกว่ง นับออกเสียงพร้อมเสียงเคาะแล้วลดความเร็วเล็กน้อย',
  late:'กดช้ากว่าเสียงเคาะเกือบทุกโน้ต ถ้ารู้สึกว่าตรงแล้วอาจเป็นความหน่วงของลำโพงหรือบลูทูธ',
  early:'กดเร็วกว่าเสียงเคาะเกือบทุกโน้ต ลองรอฟังเสียงเคาะก่อนวางนิ้ว',
  'velocity-off':'แรงกดเท่ากันทุกโน้ต เครื่องอาจปิดระบบแรงกดอยู่ กด MENU 1 ครั้ง (จอขึ้น tou) แล้วกด + เพื่อเปิด',
  uneven:'น้ำหนักนิ้วยังไม่สม่ำเสมอ ลองเล่นช้า ๆ ให้ทุกโน้ตดังเท่ากัน',
  'left-loud':'มือซ้ายดังกว่ามือขวา ลองผ่อนมือซ้ายให้ทำนองเด่นขึ้น',
  faster:'แม่นและนิ่งแล้ว เพิ่มความเร็วอีก 5 BPM ได้',
  'try-timed':'กดถูกแล้ว ลองกด “จับจังหวะ” เพื่อวัดความแม่นของจังหวะ',
  again:'เล่นอีกรอบโดยไม่หยุดกลางทาง'
};
// Average of the latest rounds against the ones before. Needs three on each side.
export function trend(rows,pick) {
  const v = rows.map(pick).filter(Number.isFinite), n = Math.min(5,v.length>>1);
  if (n<3) return null;
  return {now:round(mean(v.slice(0,n))),before:round(mean(v.slice(n,2*n))),n};
}
const key = 'gp:piano-tutor:1';
export function rounds() { try { const v=JSON.parse(localStorage.getItem(key)); return Array.isArray(v)?v:[]; } catch { return []; } }
export function keep(row) { try { localStorage.setItem(key,JSON.stringify([row,...rounds()].slice(0,150))); } catch {} }
