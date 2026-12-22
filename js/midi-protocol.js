// MIDI messages as people read them, plus the few commands this app may send.
import { noteName } from './music.js?v=21';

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

