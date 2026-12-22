// The 888-SG manual as a searchable catalogue: 1000 tones, 1000 rhythms, 150 songs.
const families = ['เปียโน','ระฆัง/มาริมบา','ออร์แกน','กีตาร์','เบส','เครื่องสาย','วง/ประสานเสียง','เครื่องทองเหลือง',
  'แซ็ก/ลิ้น','ขลุ่ย','ซินธ์ลีด','ซินธ์แพด','เอฟเฟกต์','เครื่องดนตรีชาติต่าง ๆ','เครื่องเคาะ','เสียงประกอบ'];
const toneRules = [
  [/organ|accord/i,2],[/guitar|giutar/i,3],[/bass$|bass \d/i,4],[/violin|viola|string|harp( \d+)?$/i,5],
  [/clav|harpsi/i,0],[/vibe|vipraphone|marimba|xylophone|bells?\b|crystal|dulcimer|santur|barafon/i,1],
  [/bones|dual horns/i,7],[/sax|tenor|horn|barsoon|shanai|suona/i,8],[/flute|nay|kawala/i,9],[/woodblock|castanets|bodhran/i,14]
];
const rhythmRules = [
  ['วอลทซ์',/waltz|walzer|mazurka/i],['บัลลาด/ช้า',/ballad|bld|slow|love song|worship|lounge|chillout|easy listening|serenade/i],
  ['แจ๊ส/สวิง',/jazz|swing|big band|bebop|dixie|ragtime|charl|boogie|fast band|jump jive|quick step|foxtrot|swing fox|cat groove/i],
  ['ละติน',/bossa|samba|rumba|cha cha|mambo|salsa|latin|bolero|tango|beguine|cumbia|merengue|bachata|calypso|reggae|joropo|norteno|forro|guijira|cuban|danzon|pasodoble|paso|carib|tijuana|parranda|carnival|grupera|durang|bomba|mariachi/i],
  ['แดนซ์/ดิสโก้',/dance|disco|house|techno|trance|rave|club|euro|electro|ibiza|saturday/i],
  ['โซล/ฟังก์/R&B',/soul|funk|r&b|rap|hip hop|gospel|motown|groove|trip hop/i],
  ['คันทรี/โฟล์ก',/country|cntry|blue ?grass|folk|hoedown|two step|jig|reel|pickin|skiffle|gay gordons/i],
  ['ร็อก/บลูส์',/rock|blues|twist|shuff|shfl|oldies/i],
  ['มาร์ช/โพลกา',/march|polka|schlager|alp|tarantella/i],
  ['เอเชีย/ท้องถิ่น',/china|xin jiang|shan bei|yun nan|he nan|an hui|guang|xi zang|mongol|korean|enka|j-pop|bhangra|bhajan|saeidy|hawaiian/i],
  ['ป๊อป/บีต',/pop|beat|unplugged|hit/i]
];
export function category(type,index,name) {
  if (type==='tone') return families[index<128 ? index>>3 : (toneRules.find(([r])=>r.test(name))?.[1] ?? 13)];
  if (type==='rhythm') return rhythmRules.find(([,r])=>r.test(name))?.[0] || 'อื่น ๆ';
  if (index>=50) return 'Czerny 599';
  return ['Chopin','Beethoven','Mozart','Bach','Schu','Richard','Debussy|Dubessy'].find(k=>RegExp('^('+k+')').test(name))?.split('|')[0].replace('Schu','Schubert/Schumann') || 'อื่น ๆ';
}
const prefix = {tone:'T',rhythm:'R',song:'S'};
const fixes = [[/giutar/i,'guitar'],[/electoric/i,'electric'],[/vipraphone/i,'vibraphone'],[/barsoon/i,'bassoon'],[/barafon/i,'balafon'],
  [/clav\.?/i,'clavinet'],[/harpsi\./i,'harpsichord'],[/shfl/i,'shuffle'],[/bld/i,'ballad'],[/cntry/i,'country'],[/dubessy/i,'debussy'],[/noctume/i,'nocturne'],[/aeabesque/i,'arabesque']];
const squash = s => s.toLocaleLowerCase().replace(/[\s._\-&']+/g,'');
export function catalogue(raw) {
  const make = (type,names,first) => names.map((name,index)=>{
    const cat = category(type,index,name), id = prefix[type]+String(index+first).padStart(3,'0');
    const spelled = fixes.reduce((s,[from,to])=>s.replace(from,to),name);
    return {type,index,id,name,cat,find:[id,name,spelled,cat].map(squash).join(' ')};
  });
  return [...make('tone',raw.tones,0),...make('rhythm',raw.rhythms,0),...make('song',raw.songs,1)];
}
export function search(items,{type='',cat='',query='',only}={}) {
  const words = query.trim().split(/\s+/).map(squash).filter(Boolean), joined = squash(query);
  return items.filter(x=>(!type||x.type===type) && (!cat||x.cat===cat) && (!only||only(x)) &&
    (!words.length || x.find.includes(joined) || words.every(w=>x.find.includes(w))));
}
export const categories = (items,type) => [...new Set(items.filter(x=>x.type===type).map(x=>x.cat))];
let pending;
export function loadCatalogue() {
  return pending ||= fetch('data/kawes-888.json?v=16').then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(catalogue)
    .catch(e=>{pending=null;throw e});
}
export const panelSteps = x => x.type==='tone' ? 'กด TONE แล้วใช้ CHOOSE +/− จนจอขึ้น '+x.id :
  x.type==='rhythm' ? 'กด RHYTHM แล้วใช้ CHOOSE +/− จนจอขึ้น '+x.id+' แล้วกด START/STOP' :
  'กด DEMO แล้วใช้ CHOOSE +/− จนจอขึ้น '+x.id;
// Panel buttons and menu, manual pages 1-3.
export const panelButtons = ['Volume +','Volume −','TONE','START/STOP','DEMO','RHYTHM','FILL-IN/SYNC','CHORD','RECORD','PLAY','Metronome','CHOOSE +','CHOOSE −','MENU'];
export const panelGuide = [
  ['แรงกด (tou)','กด MENU 1 ครั้ง แล้ว + เปิด / − ปิด'],['แบ่งคีย์บอร์ดสองฝั่ง (SPL)','กด MENU 2 ครั้ง แล้ว + / −'],
  ['เสียงซ้อนสองเสียง (dUL)','กด MENU 3 ครั้ง แล้ว + / −'],['ความดังจังหวะ (ACC)','กด MENU 4 ครั้ง · ปรับได้ 0–16'],
  ['เลื่อนคีย์ (trS)','กด MENU 5 ครั้ง · ปรับได้ −12 ถึง +12'],['ความเร็ว (tPo)','กด MENU 6 ครั้ง · ปรับได้ 30–300'],
  ['โหมดสอนในเครื่อง (tEA)','กด MENU 7 ครั้ง · OFF / Ln1 / Ln2 / Ln3'],['ไฟคีย์','กด MENU 8 ครั้ง · เฉพาะรุ่นที่มีไฟ'],
  ['คอร์ดอัตโนมัติ','เปิดจังหวะ กด CHORD แล้วจับคอร์ดช่วง A1–F♯4 (ชื่อคีย์ตามคู่มือ)'],['จังหวะเริ่มเมื่อกดคีย์','กดค้าง FILL-IN/SYNC'],
  ['เมโทรนอม','กด Metronome ซ้ำเพื่อเลือก 1/4–7/4'],['อัดในเครื่อง','กด RECORD · เก็บได้ 176 โน้ต อัดใหม่ทับของเดิม']
];
