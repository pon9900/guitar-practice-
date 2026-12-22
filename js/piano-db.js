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
// Closest General MIDI program for the instrument's own tones above T127.
const nearest = {'Yong Gin':15,Zheng:107,'Zhong Ruan':105,'Pi Pa':105,'Big Souna':111,Souna:111,Suona:111,'Er Hu':110,'Yue Hu':110,'Di Zi':73,'Bong Di':72,'Qu Di':73,
  Kawala:77,Didgeridoo:58,'Soft Guitar':24,'Twin Bones':57,'Jazz Organ':17,Woodblock:115,'Soft Santur':15,Koto:107,Castanets:115,'Viola Attack':41,'Bright String':48,
  'Tenor Sax':66,'Wind Organ':20,'Tron Flute':73,Bodhran:116,Shamisen:106,'Indian Flute':75,'Electric Vipraphone':11,'Mute Barafon':12,'Dual Horns':60,Xylophone:13,
  'Church Bells':14,Tsugaru:106,Nay:77,'Guitar Pinch':31,'Grow Guitar':29,'Synth Harpsi.':6,'Soft Sax':65,'English Horn':69,'Hard Vibe':11,'Reed Horn':60,'Bari & Tenor':67,
  'Attack Clav.':7,Marimba:12,'Slow Violin':40,'Organ Flute':74,Dulcimer:15,'Tubular Bells':14,Kalimba:108,Crystal:98,Clavi:7,Barafon:12,'Oct Harp':46,'Attack Barafon':12,
  'Soft Accord':21,'Electoric Giutar (Clean)':27,'Chorus Guitar.':27,'Hard Barsoon':70,'Jungle Bass':38,'Steel Bell':114,'Soft Clav.':7,'Bag Pipe':109,'Reed Organ':20,'Attack Harp':46,Shanai:111};
export const programOf = (index,name='') => index<128 ? index : nearest[name.replace(/ \d+$/,'')] ?? 0;
// Demo pieces the app can play itself, from public scores.
export const demos = new Set([1,2,3,5,7,8,9,10,13,15,16,17,18,20,21,22,23,24,25,26,27,28,36,38,42,44,45,48,49]);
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
  return pending ||= fetch('data/kawes-888.json?v=21').then(r=>{if(!r.ok)throw Error(r.status);return r.json()}).then(catalogue)
    .catch(e=>{pending=null;throw e});
}
export const panelSteps = x => x.type==='tone' ? 'กด TONE แล้วใช้ CHOOSE +/− จนจอขึ้น '+x.id :
  x.type==='rhythm' ? 'กด RHYTHM แล้วใช้ CHOOSE +/− จนจอขึ้น '+x.id+' แล้วกด START/STOP' :
  'กด DEMO แล้วใช้ CHOOSE +/− จนจอขึ้น '+x.id;
export const panelButtons = ['Volume +','Volume −','TONE','START/STOP','DEMO','RHYTHM','FILL-IN/SYNC','CHORD','RECORD','PLAY','Metronome','CHOOSE +','CHOOSE −','MENU'];
