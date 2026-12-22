import { course, pieces } from './piano-course.js?v=21';
import { lessons } from './piano-core.js?v=21';
import * as progress from './progress.js?v=21';
import { rounds, trend } from './piano-tutor.js?v=21';

const $ = id => document.getElementById('p-'+id);
const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key='gp:piano-studio:1';
const read = () => {
  try {return JSON.parse(localStorage.getItem(key)) || {}} catch {return {}}
};
const data = {favorites:[],recent:[],last:'five',...read()};
const save = () => {try {localStorage.setItem(key,JSON.stringify(data))} catch {}};
const levels = ['','เริ่มต้น','กลาง','ท้าทาย'];
const path = course.flatMap(c=>c[2]);
// Course completion requires the melody. Bass-only runs retain a separate best.
const best = id => {
  const results = ['',':timed',':both',':both:timed'].map(s=>progress.best('piano:'+id+s)?.acc).filter(Number.isFinite);
  return results.length ? Math.max(...results) : null;
};
const done = id => best(id) >= 80;
const star = id => data.favorites.includes(id);
const pad = n => String(n).padStart(2,'0');
const favorite = id => `<button class="ps-star" data-star="${esc(id)}" aria-pressed="${star(id)}" aria-label="${star(id)?'เลิกบันทึก':'บันทึกเพลง'}">${star(id)?'♥':'♡'}</button>`;
const types = ['ทั้งหมด','เพลงติดหู','เปียโนเต็มเพลง','สองมือ','เพลงไทย','คลาสสิก','เพลงซึ้ง','ย้อนยุค','กีตาร์คลาสสิก','นำเข้า','ที่ชอบ'];

export function initStudio(play,{importMidi,removeMidi}={}) {
  let entries = [], tab = 'learn', filter = 'ทั้งหมด';
  const sources = [...lessons,...pieces];
  const available = () => [...sources,...entries];
  const byId = id=>available().find(x=>x.id===id);
  const hub = $('hub'), room = $('room');
  const next = () => path.find(id=>!done(id));
  function row(id,i,library=false) {
    const item=byId(id), score=best(id);
    if (!item) return '';
    const sub=library ? [item.composer,levels[item.level],item.steps||(item.kind && item.kind!=='m')||item.user?'แยกมือได้':'ทำนองเดี่ยว'].filter(Boolean).join(' · ')
      : item.steps?.[0]?.bass ? 'เพลงฝึก · แยกมือได้' : 'แบบฝึกหัด';
    return `<div class="ps-row">
      <button class="ps-open" data-start="${esc(id)}">
        <span class="ps-tile t${i%4}">${library ? '<i></i>' : pad(i+1)}</span>
        <span class="ps-name"><b>${esc(item.title)}</b><small>${esc(sub)}${!library?' · '+item.steps.length+' ขั้น':''}</small></span>
        ${score!=null?'<span class="ps-mark">'+(done(id)?'✓ ':'')+score+'%</span>':''}
        ${library?'':'<span class="ps-arrow">›</span>'}
      </button>${library?favorite(id):''}${library&&item.midi?`<button class="ps-drop" data-drop="${esc(item.midi)}" aria-label="ลบ ${esc(item.title)}">ลบ</button>`:''}</div>`;
  }
  function learn() {
    const last = byId(data.last), suggested=byId(next()) || pieces[0];
    const pick = last && last.id!=='free' && !done(last.id) ? last : suggested;
    const count = path.filter(done).length;
    $('learn').innerHTML=`
      <section class="ps-hero">
        <div class="ps-copy">
          <span>${pick.id===data.last && data.visited?'กลับมาซ้อมต่อ':'บทเรียนแนะนำ'}</span>
          <h2>${esc(pick.title)}</h2>
          <p>${esc(pick.info || pick.composer)}</p>
          <button data-start="${esc(pick.id)}">เริ่มซ้อม ›</button>
        </div>
      </section>
      <div class="ps-metrics">
        <div><b>${count} / ${path.length}</b><small>บทที่ผ่าน</small></div>
        <div><b>${progress.todayMinutes()} / ${progress.goal()}</b><small>นาทีวันนี้ทุกเครื่องดนตรี</small></div>
        <div><b>${progress.streak()} วัน</b><small>ซ้อมต่อเนื่อง</small></div>
      </div>
      <div class="ps-head"><h2>เส้นทางฝึก</h2><small>ผ่าน 80% ทั้งบทพร้อมทำนอง</small></div>
      <div class="ps-road">${course.map(([title,desc,ids],i)=>`<section class="ps-block">
        <header><span>บทที่ ${i+1}</span><b>${ids.filter(done).length} / ${ids.length}</b></header>
        <h3>${title}</h3><p>${desc}</p>
        ${ids.map((id,k)=>row(id,i*4+k)).join('')}
      </section>`).join('')}
      <section class="ps-block ps-more"><h3>เลือกเพลงเอง</h3><p>ค้นหาเพลงหรือกลับไปซ้อมเพลงที่บันทึกไว้</p>
        <button class="btn" data-page="songs">เปิดคลังเพลง ›</button>
      </section></div>`;
  }
  function catalog(){
    const query=$('search').value.trim().toLocaleLowerCase(), level=Number($('level').value);
    const songs=[...pieces,...entries].filter(s=>
      (!level || s.level===level) && (s.title+' '+s.composer).toLocaleLowerCase().includes(query) &&
      (filter==='ทั้งหมด'|| (filter==='สองมือ' && (s.steps || (s.kind && s.kind!=='m'))) || (filter==='เพลงติดหู' && s.kind==='e') || (filter==='เปียโนเต็มเพลง' && s.kind==='p') || (filter==='เพลงซึ้ง' && s.kind==='s') || (filter==='ย้อนยุค' && s.kind==='h') ||
       (filter==='กีตาร์คลาสสิก' && (s.kind==='g'||s.kind==='x')) || (filter==='นำเข้า' && s.user) || (filter==='เพลงไทย' && s.category==='thai') ||
       (filter==='คลาสสิก' && s.kind==='m' && s.category!=='thai') || (filter==='ที่ชอบ' && star(s.id))));
    $('filters').innerHTML=types.filter(t=>t!=='นำเข้า'||entries.some(e=>e.user)).map(t=>`<button data-filter="${t}" aria-pressed="${t===filter}">${t}</button>`).join('');
    $('count').textContent=songs.length+' รายการ';
    $('list').innerHTML=songs.map((s,i)=>row(s.id,i,true)).join('') ||
      '<p class="ps-empty">ยังไม่มีเพลงในตัวเลือกนี้ <button data-clear>แสดงทั้งหมด</button></p>';
  }
  // Compare recent rounds with the ones before them, per kind of measurement.
  function growth(){
    const all=rounds();
    const cell=(title,t,unit,better,explain)=>`<div><small>${title}</small><b>${t.now}${unit}</b><small>ก่อนหน้า ${t.before}${unit} · ${Math.abs(t.now-t.before)<2?'ทรงตัว':(t.now>t.before)===better?'ดีขึ้น ↗':'ลองทบทวน'}<br>${explain}</small></div>`;
    const cells=[['ความแม่น',trend(all,r=>r.score),'%',true,'คะแนนรวม'],
      ['จังหวะแกว่ง',trend(all,r=>r.timing?.steady),' ms',false,'ยิ่งน้อยยิ่งนิ่ง'],
      ['แรงกดแกว่ง',trend(all,r=>r.touch?.flat?undefined:r.touch?.spread),'',false,'ยิ่งน้อยยิ่งสม่ำเสมอ']].filter(c=>c[1]);
    return `<div class="ps-head"><h2>พัฒนาการเปียโน</h2><small>รอบล่าสุดเทียบกับก่อนหน้า</small></div>`+
      (cells.length?`<div class="pt-grid">${cells.map(c=>cell(...c)).join('')}</div>`:`<p class="ps-empty">ซ้อมจบอีก ${Math.max(1,6-all.length)} รอบเพื่อเริ่มดูแนวโน้ม</p>`);
  }
  function stats(){
    const history=data.recent;
    const week=progress.week(), max=Math.max(progress.goal(), ...week.map(d=>d.min));
    const last=history[0];
    $('stats').innerHTML=`
      <div class="ps-head"><h2>7 วันล่าสุด</h2><small>เวลารวมกีตาร์และเปียโน</small></div>
      <div class="ps-chart">${week.map(d=>`<div><b>${d.min} น.</b><i style="height:${Math.max(2,d.min/max*80)}px"></i><span>${['อา','จ','อ','พ','พฤ','ศ','ส'][d.wd]}</span></div>`).join('')}</div>
      ${growth()}
      <div class="ps-head"><h2>รอบซ้อมเปียโน</h2><small>ล่าสุด ${history.length} รอบ</small></div>
      ${last?'<p class="ps-tip">'+esc(last.suggestion)+'</p>':''}
      ${history.map((r,i)=>`<button class="ps-history" data-history="${i}" data-start="${esc(r.id)}">
        <span class="ps-name"><b>${esc(r.title)}</b><small>${esc(r.detail)}</small><small>${new Date(r.date).toLocaleString('th-TH',{dateStyle:'short',timeStyle:'short'})}</small></span>
        <span class="ps-mark">${Number(r.score)}%</span><span class="ps-arrow">›</span></button>`).join('')||
      '<p class="ps-empty">เมื่อซ้อมจบบทหรือท่อน คะแนนกับจุดที่ควรทบทวนจะอยู่ตรงนี้</p>'}`;
  }
  function show(page=tab,scroll=true) {
    tab=page;
    for (const name of ['learn','songs','stats']) $(name).hidden=page!==name;
    for (const b of hub.querySelectorAll('nav button')) b.setAttribute('aria-pressed',b.dataset.page===tab);
    if (tab==='learn') learn();
    if (tab==='songs') catalog();
    if (tab==='stats') stats();
    room.hidden=true; hub.hidden=false;
    if (scroll) document.getElementById('v-piano').scrollTop=0;
  }
  hub.onclick=e=>{
    const btn=e.target.closest('button');
    if (!btn) return;
    const {page,start,filter:choice,star:id}=btn.dataset;
    if (page) show(page);
    if (start) play(start,data.recent[btn.dataset.history]);
    if (choice) {filter=choice;catalog()}
    if (id) {
      data.favorites=star(id)?data.favorites.filter(x=>x!==id):[...data.favorites,id];
      save(); catalog();
    }
    if (btn.dataset.drop) {
      if (btn.dataset.sure) removeMidi(btn.dataset.drop);
      else { btn.dataset.sure='1'; btn.textContent='ลบเลย?'; setTimeout(()=>{btn.textContent='ลบ';delete btn.dataset.sure},3000); }
    }
    if (btn.id==='p-add') $('files').click();
    if (btn.hasAttribute('data-clear')) {filter='ทั้งหมด';$('search').value='';$('level').value='0';catalog()}
  };
  $('files').onchange=async e=>{
    const files=[...e.target.files]; e.target.value=''; if (!files.length) return;
    $('added').textContent='กำลังเพิ่ม '+files.length+' ไฟล์…';
    const r=await importMidi(files);
    if (r.added) { filter='นำเข้า'; $('search').value=''; $('level').value='0'; catalog(); }
    $('added').textContent=(r.added?'เพิ่มแล้ว '+r.added+' เพลง · เก็บในเครื่องนี้เท่านั้น':'')+(r.failed.length?(r.added?' · ':'')+'เปิดไม่ได้: '+r.failed.slice(0,3).join(', ')+(r.failed.length>3?' และอีก '+(r.failed.length-3):''):'');
  };
  $('search').oninput=catalog;
  $('level').onchange=catalog;
  show('learn',false);
  return {
    show, next, byId,
    setLibrary(list) {
      entries=list.map(e=>({...e,id:e.key,level:Math.min(3,e.level||2)}));
      if (!hub.hidden) show(tab,false);
    },
    open(id) {
      if (id!=='free') {data.last=id;data.visited=true;save()}
      hub.hidden=true; room.hidden=false;
      document.getElementById('v-piano').scrollTop=0;
    },
    record(r) { data.recent=[{...r,date:Date.now()},...data.recent].slice(0,40);save() }
  };
}
