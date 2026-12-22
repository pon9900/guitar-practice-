// MIDI messages as people read them, plus the few commands this app may send.
import { noteName } from './music.js?v=20';

export const hex = bytes => Array.from(bytes, b => Number(b).toString(16).padStart(2,'0').toUpperCase()).join(' ');
export const isNoise = bytes => bytes[0] === 0xF8 || bytes[0] === 0xFE;
const controls = {0:'เลือกแบงก์ MSB',1:'Modulation',7:'ความดัง',10:'ซ้าย–ขวา (Pan)',11:'Expression',32:'เลือกแบงก์ LSB',
  64:'แป้นเหยียบ Sustain',66:'แป้น Sostenuto',67:'แป้น Soft',91:'Reverb',93:'Chorus',120:'ปิดเสียงทั้งหมด',121:'รีเซ็ตตัวควบคุม',123:'ปล่อยโน้ตทั้งหมด'};

export function decode(bytes) {
  const [status,a,b] = bytes, type = status & 240, channel = (status & 15)+1;
  const make = (kind,text,more={}) => ({kind,text,...(status<240 ? {channel} : {}),...more});
  if (type === 0x90 && b > 0) return make('note','กด '+noteName(a)+' · แรง '+b,{note:a,velocity:b});
  if (type === 0x80 || type === 0x90) return make('off','ปล่อย '+noteName(a),{note:a});
  if (type === 0xA0) return make('touch','แรงกดค้าง '+noteName(a)+' = '+b);
  if (type === 0xB0) {
    const extra = a === 64 ? (b >= 64 ? ' · เหยียบ' : ' · ปล่อย') : '';
    return make(a === 64 ? 'pedal':'cc',(controls[a] || 'CC'+a)+' = '+b+extra,{control:a,value:b});
  }
  if (type === 0xC0) return make('program','เปลี่ยนเสียง → '+a,{program:a});
  if (type === 0xD0) return make('touch','แรงกดค้างรวม = '+a);
  if (type === 0xE0) return make('bend','Pitch bend = '+((b<<7)+a-8192));
  if (status === 0xF0) {
    // Universal Identity Reply: F0 7E dev 06 02 manufacturer...
    if (bytes[1]===0x7E && bytes[3]===6 && bytes[4]===2) return make('identity','เครื่องตอบรหัสประจำตัว · ผู้ผลิต '+(bytes[5]===0 ? hex(Array.from(bytes).slice(5,8)) : hex([bytes[5]])));
    return make('sysex','SysEx เฉพาะรุ่น '+bytes.length+' ไบต์');
  }
  return make('system',{0xF8:'สัญญาณนาฬิกา',0xFA:'เริ่มจังหวะ',0xFB:'เล่นต่อ',0xFC:'หยุดจังหวะ',0xFE:'สัญญาณเชื่อมต่อ',0xFF:'รีเซ็ต'}[status] || 'ข้อความระบบ');
}

// Volume uses the instrument's own 17 segments (0-16).
export const volumeMessage = v => [0xB0,7,Math.round(Math.min(16,Math.max(0,v))/16*127)];
export const identityRequest = [0xF0,0x7E,0x7F,0x06,0x01,0xF7];
// T000-T127 follow General MIDI. Above that a bank method must have been
// confirmed by ear on this instrument, otherwise there is nothing safe to send.
export function toneMessages(index, bank) {
  if (!Number.isInteger(index) || index<0 || index>999) return null;
  if (index>127 && !bank) return null;
  const n = index>>7, out = [];
  if (bank === 'msb') out.push([0xB0,0,n],[0xB0,32,0]);
  if (bank === 'lsb') out.push([0xB0,0,0],[0xB0,32,n]);
  return [...out,[0xC0,index&127]];
}
// A button on the panel may emit several messages while the player scrolls to
// an entry. Keep the final selection only, with the bank that applies to it.
export function selection(messages) {
  const usable = messages.filter(m => ['cc','program','sysex'].includes(decode(m).kind) && m.length<=64);
  let at = -1;
  usable.forEach((m,i)=>{ if (decode(m).kind==='program') at=i; });
  if (at<0) return usable.slice(-4);
  const bank = {};
  for (const m of usable.slice(0,at)) if (decode(m).kind==='cc' && (m[1]===0 || m[1]===32)) bank[m[1]]=m;
  return [bank[0],bank[32],usable[at]].filter(Boolean);
}
export const learnable = m => Array.isArray(m) && m.length>1 && m.length<=64 && m.every(b=>Number.isInteger(b) && b>=0 && b<=255) &&
  (((m[0]&240)===0xC0 && m.length===2) || ((m[0]&240)===0xB0 && m.length===3 && m[1]<120) || (m[0]===0xF0 && m.at(-1)===0xF7));

// Prefer a port the player chose. A missing choice stays missing: sending
// commands to whichever port took its place is worse than asking again.
export function preferredOutput(ports, wanted, inputName, rank=()=>1) {
  if (wanted?.id || wanted?.name) {
    return ports.find(p=>p.id && p.id===wanted.id && p.name===wanted.name) || ports.find(p=>p.name===wanted.name);
  }
  const same = ports.filter(p=>p.name && p.name===inputName);
  if (same.length === 1) return same[0];
  const real = ports.filter(p=>rank(p)>0);
  return real.length === 1 ? real[0] : undefined;
}

// Standard MIDI File, format 0, 480 ticks per quarter at 120 BPM.
export function midiFile(events) {
  const body = [0,0xFF,0x51,3,0x07,0xA1,0x20];
  let last = 0;
  for (const {t,m} of [...events].sort((a,b)=>a.t-b.t)) {
    const tick = Math.max(last,Math.round(t*0.96));
    let d = tick-last; last = tick;
    const v = [d&127];
    while ((d>>=7)) v.unshift((d&127)|128);
    body.push(...v,...m);
  }
  body.push(0,0xFF,0x2F,0);
  const n = body.length;
  return new Uint8Array([77,84,104,100,0,0,0,6,0,0,0,1,1,224,77,84,114,107,n>>>24,(n>>16)&255,(n>>8)&255,n&255,...body]);
}

// Notes and sustain from a Standard MIDI File, in milliseconds. Drums are skipped.
export function readMidiFile(b) {
  const text=(i,n)=>String.fromCharCode(...b.slice(i,i+n)), u32=i=>((b[i]<<24)|(b[i+1]<<16)|(b[i+2]<<8)|b[i+3])>>>0;
  if (text(0,4)!=='MThd') throw Error('format');
  const division=(b[12]<<8)|b[13]; if (!division || division&0x8000) throw Error('timing');
  const raw=[]; let at=8+u32(4), order=0;
  while (at+8<=b.length) {
    const end=Math.min(b.length,at+8+u32(at+4)), track=text(at,4)==='MTrk'; let i=at+8, tick=0, status=0; at=end;
    const vary=()=>{let v=0,x;do{if(i>=end)throw Error('end');x=b[i++];v=v*128+(x&127)}while(x&128);return v};
    while (track && i<end) {
      tick+=vary(); if (b[i]&128) status=b[i++];
      if (status===0xFF) { const type=b[i++], n=vary(); if (type===0x51) raw.push([tick,order++,'tempo',(b[i]<<16)|(b[i+1]<<8)|b[i+2]]); i+=n; if (type===0x2F) break; }
      else if (status===0xF0 || status===0xF7) i+=vary();
      else {
        const type=status&240, n=type===0xC0||type===0xD0?1:2, m=[status,...b.slice(i,i+n)]; i+=n;
        if ((status&15)!==9 && (type===0x80 || type===0x90 || (type===0xB0 && m[1]===64)) && (type===0xB0 || (m[1]>=21 && m[1]<=108))) raw.push([tick,order++,'midi',m]);
      }
      if (raw.length>40000) throw Error('long');
    }
  }
  raw.sort((x,y)=>x[0]-y[0]||x[1]-y[1]);
  let last=0, ms=0, tempo=500000; const out=[];
  for (const [tick,,kind,v] of raw) { ms+=(tick-last)*tempo/division/1000; last=tick; if (kind==='tempo') tempo=v; else out.push({t:Math.round(ms),m:v}); }
  const first=out.find(e=>(e.m[0]&240)===0x90)?.t||0; return out.map(e=>({t:Math.max(0,e.t-first),m:e.m}));
}
