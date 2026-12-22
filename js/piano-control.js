// The 888-SG front panel, working inside the app: same keys, same ranges and
// same menu as the manual. Standard MIDI is also sent when a piano is attached.
import { hex, decode, isNoise, volumeMessage, identityRequest, toneMessages, selection, learnable, preferredOutput, midiFile, readMidiFile } from './midi-protocol.js?v=20';
import { loadCatalogue, search, categories, panelSteps, panelButtons, programOf, demos } from './piano-db.js?v=20';
import { band, arrangement, chord, readChord, voicing } from './piano-rhythm.js?v=20';
import { play, load, loaded, setLevel } from './piano-voice.js?v=20';
import { practiceClick, wav, audioReport } from './audio.js?v=20';
import { inputRank } from './midi-inputs.js?v=20';

const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read = (key,fallback) => { try { const v=JSON.parse(localStorage.getItem(key)); return v && typeof v==='object' && Array.isArray(v)===Array.isArray(fallback) ? v : fallback; } catch { return fallback; } };
const write = (key,value) => { try { localStorage.setItem(key,JSON.stringify(value)); return true; } catch { return false; } };
const int = (v,a,b,d) => Number.isFinite(Number(v)) && v!=='' && v!=null ? Math.min(b,Math.max(a,Math.round(Number(v)))) : d;
const wait = ms => new Promise(r=>setTimeout(r,ms));
const pad3 = n => String(n).padStart(3,'0');
const signed = n => n>0 ? '+'+n : String(n);

const defaults = {tone:0,tone2:48,rhythm:0,song:9,tempo:0,volume:13,acc:12,transpose:0,touch:true,split:false,dual:false,light:true,auto:true};
const ranges = {tone:[0,999],tone2:[0,999],rhythm:[0,999],song:[1,150],tempo:[30,300],volume:[0,16],acc:[0,16],transpose:[-12,12]};
const kept = Object.keys(defaults);
const clean = v => Object.fromEntries(kept.map(k=>[k,ranges[k] ? (k==='tempo' && !v[k] ? 0 : int(v[k],...ranges[k],defaults[k])) : typeof v[k]==='boolean' ? v[k] : defaults[k]]));
// Menu order, codes and limits from manual pages 2-3.
const menus = [['touch','tou','แรงกด'],['split','SPL','แบ่งคีย์บอร์ด 2 ฝั่ง'],['dual','dUL','ซ้อน 2 เสียง'],['acc','ACC','ความดังวงประกอบ'],
  ['transpose','trS','เลื่อนคีย์'],['tempo','tPo','ความเร็ว'],['teach','tEA','โหมดสอน'],['light','Lit','ไฟบอกคีย์บนจอ']];
const teachNames = ['ปิด','Ln1 · กดคีย์ไหนก็ได้','Ln2 · รอกดถูก','Ln3 · เล่นตามจังหวะ'];
const beats = ['OFF','1/4','2/4','3/4','4/4','5/4','6/4','7/4'];
const keys = [
  ['vol-','VOL −','เบาลง'],['power','POWER','เริ่มใหม่'],['vol+','VOL +','ดังขึ้น'],
  ['tone','TONE','เสียง'],['start','START/STOP','เล่นจังหวะ'],['demo','DEMO','เพลงตัวอย่าง'],
  ['rhythm','RHYTHM','เลือกจังหวะ'],['fill','FILL-IN/SYNC','ส่งกลอง · ค้าง'],['chord','CHORD','คอร์ด'],
  ['record','RECORD','อัด'],['play','PLAY','เล่นที่อัด'],['metro','METRONOME','เคาะจังหวะ'],
  ['choose-','CHOOSE −','ก่อนหน้า'],['menu','MENU','เมนู'],['choose+','CHOOSE +','ถัดไป'],
  ['bt-','⏮\uFE0E −','MP3 ก่อนหน้า'],['bt','⏯\uFE0E MP3','เล่นไฟล์เพลง'],['bt+','+ ⏭\uFE0E','MP3 ถัดไป']
];
const repeats = ['vol-','vol+','choose-','choose+'];
const pads = [chord(0),chord(5),chord(7),chord(9,'m'),chord(2,'m'),chord(4,'m'),chord(7,'7'),chord(4,'7')];
const tests = [
  ['note','เล่นโน้ตจากแอป','ส่ง C4 – E4 – G4','ได้ยินสามโน้ตจากเปียโนไหม'],
  ['toneKeys','เปลี่ยนเสียงคีย์ที่กดเอง','ตั้งเป็นออร์แกนโบสถ์ค้างไว้ แล้วลองกดคีย์','คีย์ที่กดเป็นเสียงออร์แกนไหม'],
  ['volume','ปรับความดัง','เล่นเบา แล้วดัง','โน้ตที่สองดังกว่าชัดเจนไหม'],
  ['msb','เรียกเสียง T128 ขึ้นไป · แบบ 1','เปียโน แล้ว T129 กู่เจิง','โน้ตที่สองเป็นพิณจีนไหม'],
  ['lsb','เรียกเสียง T128 ขึ้นไป · แบบ 2','เปียโน แล้ว T129 กู่เจิง','โน้ตที่สองเป็นพิณจีนไหม']
];
const pages = [['panel','แผงเครื่อง'],['lib','คลัง'],['preset','พรีเซ็ต'],['rec','ที่อัดไว้'],['link','เชื่อมต่อ']];
const pageSize = 40;

export function initControl(host) {
  const {access,inputName,getCtx,unlockAudio,sound,lesson,linkState} = host;
  const state = {...clean(read('gp:piano-control:2',{})),mode:'tone',teach:0,metro:0,chord:false,sync:false};
  const store = () => write('gp:piano-control:2',Object.fromEntries(kept.map(k=>[k,state[k]])));
  let caps = read('gp:piano-caps:1',{}), learned = read('gp:piano-learned:1',{}), found = read('gp:piano-protocol:1',{});
  let presets = read('gp:piano-presets:1',[]).filter(p=>p && p.id && p.name), takes = read('gp:piano-takes:1',[]).filter(t=>Array.isArray(t?.events));
  let wanted = read('gp:piano-output:1',{}), auto = {}, outputs = [], output = null, used = false, sounding = new Set(), viaPiano = !!read('gp:piano-speaker:1',{}).on;
  let items = [], dbError = false, tab = 'panel', filter = {type:'tone',cat:'',query:'',mine:false}, target = 'tone', shown = pageSize, moreId = null;
  let log = [], paused = false, noise = 0, capture = null, busy = '', velocities = [], recording = null, playing = null, demo = null, metro = null, wantSysex = false, beat = -1, menuAt = -1;

  const dialog = document.createElement('dialog');
  dialog.id = 'pc'; dialog.setAttribute('aria-labelledby','pc-title');
  dialog.innerHTML = `<header><h2 id="pc-title">แผง 888-SG</h2><button id="pc-link"></button><button class="btn" data-do="close">ปิด</button></header>
    <nav aria-label="หน้าแผงควบคุม">${pages.map(([id,t])=>`<button data-tab="${id}">${t}</button>`).join('')}</nav>
    <p id="pc-note" role="status"></p>
    <section id="pc-panel">
      <button id="pc-lcd" data-do="pick" aria-label="เลือกจากรายการ"><span><b id="pc-code"></b><i id="pc-beat"></i></span><strong id="pc-name"></strong><small id="pc-info"></small></button>
      <div id="pc-ask" hidden><b>ตอนนี้คีย์เปียโนใช้เสียงจากแอป · ตัวเปียโนเองเปลี่ยนเสียงตามด้วยไหม?</b><div class="pc-line"><button data-heard="1">เปลี่ยนด้วย · ใช้เสียงเปียโน</button><button data-heard="0">ไม่เปลี่ยน · ใช้เสียงจากแอป</button></div></div>
      <div id="pc-pads" hidden><button data-auto="1">อัตโนมัติ</button><button data-auto="0">กลองล้วน</button>${pads.map((c,i)=>`<button data-pad="${i}">${c.name}</button>`).join('')}</div>
      <div id="pc-keys">${keys.map(([k,t,s])=>`<button data-key="${k}"><b>${t}</b><small>${s}</small></button>`).join('')}</div>
      <div id="pc-menu">${menus.map(([k,code,t])=>`<div data-row="${k}"><span><b>${t}</b><small>${code}</small></span><button data-dec="${k}" aria-label="ลด ${t}">−</button><output></output><button data-inc="${k}" aria-label="เพิ่ม ${t}">+</button></div>`).join('')}
        <button class="pc-gate" data-do="pick2"></button></div>
      <input type="file" id="pc-file" accept="audio/*,.mp3,.m4a,.wav" multiple hidden>
    </section>
    ${pages.slice(1).map(([id])=>`<section id="pc-${id==='link'?'link-tab':id}" hidden></section>`).join('')}`;
  document.getElementById('p-room').append(dialog);
  const $ = id => dialog.querySelector('#pc-'+id);
  const note = (text='',kind='') => { $('note').textContent=text; $('note').dataset.kind=kind; };
  const item = (type,index) => items.find(x=>x.type===type && x.index===index);
  const nameOf = (type,index) => item(type,index)?.name || '';
  const program = index => programOf(index,nameOf('tone',index));
  const tempo = () => state.tempo || arrangement(state.rhythm,nameOf('rhythm',state.rhythm)).bpm;

  // ---- sound ----
  const group = band(getCtx,b=>{beat=b;showBeat()});
  const applyLevels = () => { setLevel((state.volume/16)**1.4*1.35); group.volume((state.acc/16)**1.3*1.1); group.transpose(state.transpose); group.auto(state.auto && !state.chord); if (tune.gain) tune.gain.gain.value=tune.volume; };
  const warm = () => { load(program(state.tone)).catch(()=>{}); if (state.dual) load(program(state.tone2)).catch(()=>{}); };
  const all = stops => { const s=stops.filter(Boolean); return s.length ? ()=>s.forEach(f=>f()) : null; };
  function voice(n,velocity=88,only2=false) {
    if (state.chord && n<=54) return null; // left-hand keys choose the chord
    let k = n+state.transpose; if (state.split) k += n<65 ? 12 : -24;
    k = Math.min(108,Math.max(21,k)); const v = state.touch ? velocity : 100;
    return all([only2 ? null : play(program(state.tone),k,v) || sound(k,v), state.dual ? play(program(state.tone2),k,v,{gain:0.6}) : null]);
  }
  const key = (n,velocity,midi) => voice(n,velocity,midi && !host.appKeys());
  const activity = () => { const on=group.playing||demo||playing||metro||recording||tune.playing; host.onActivity(!!on); };

  // ---- device ----
  const deviceName = () => output?.name || inputName() || '';
  const cap = id => caps[deviceName()]?.[id];
  function setCap(id,value) {
    const d = deviceName(); if (!d || caps[d]?.[id]===value) return;
    caps = {...caps,[d]:{...caps[d],[id]:value}}; write('gp:piano-caps:1',caps);
  }
  const learnedFor = id => { const m = learned[deviceName()]?.[id]; return Array.isArray(m) && m.length && m.every(learnable) ? m : null; };
  const toneCommands = x => learnedFor(x.id) || toneMessages(x.index,cap('msb') ? 'msb' : cap('lsb') ? 'lsb' : null) || toneMessages(program(x.index));
  async function send(messages) {
    const port = output; if (!port) return false;
    if (messages.some(m=>m[0]===0xF0) && !access()?.sysexEnabled) return false;
    try {
      await port.open?.(); if (port!==output) return false;
      for (const m of messages) { port.send(m); used = true; addLog('TX',m); }
      return true;
    } catch (e) { note('ส่งไปเปียโนไม่ได้: '+e.message,'bad'); return false; }
  }
  function speak(n,velocity=88) {
    const port = output; if (!port || !viaPiano) return null;
    try { port.send([0x90,n,velocity]); } catch { return null; }
    used = true; sounding.add(n); let done = false;
    return () => { if (done) return; done = true; sounding.delete(n); try { port.send([0x80,n,0]); } catch {} };
  }
  function quiet() {
    if (!output || !used) return;
    try { for (const n of sounding) output.send([0x80,n,0]); output.send([0xB0,64,0]); output.send([0xB0,123,0]); } catch {}
    sounding.clear();
  }
  function refresh() {
    const list = access()?.outputs;
    outputs = Array.from(list?.values?.() ?? Object.values(list || {})).filter(p=>p && p.state!=='disconnected');
    // After pairing with the piano's own port, do not drift to another device.
    const paired = inputName() && outputs.some(p=>p.name===inputName());
    const next = preferredOutput(outputs,wanted.name || wanted.id || paired ? wanted : auto,inputName(),inputRank) || null;
    if (next && next.name===inputName()) auto = {id:next.id,name:next.name};
    if (next!==output) { output=next; used=false; sounding.clear(); velocities=[]; busy=''; if (next) send([volumeMessage(state.volume)]); }
    if (dialog.open) { head(); update(); if (tab==='link') drawLink(); }
  }

  // ---- keys played on the piano or the screen ----
  const zone = new Set(), held = new Map(), tails = []; let pedal = false, chordTimer, chordStop = null;
  function choose(c) {
    group.setChord(c);
    if (state.sync && !group.playing) startRhythm();
    if (!group.playing && state.chord) { chordStop?.(); chordStop=all(voicing(c,state.transpose).map(n=>play(48,n,74,{gain:0.8}))); }
    update();
  }
  function track(n,down) {
    if (n>54 || !(state.chord || state.sync)) return;
    down ? zone.add(n) : zone.delete(n);
    clearTimeout(chordTimer);
    if (down) chordTimer=setTimeout(()=>{const c=readChord([...zone]); if (c) choose(c)},35);
    else if (!zone.size) { chordStop?.(); chordStop=null; }
  }
  const dropKeys = () => { for (const s of held.values()) s?.(); tails.splice(0).forEach(s=>s()); held.clear(); zone.clear(); pedal=false; clearTimeout(chordTimer); chordStop?.(); chordStop=null; };
  function addLog(way,bytes) {
    if (isNoise(bytes)) { noise++; return; }
    if (paused) return;
    log.unshift({way,hex:hex(bytes),text:decode(bytes).text}); log.length=Math.min(log.length,80);
    if (dialog.open && tab==='link') scheduleLog();
  }
  let logTimer, checksTimer;
  const scheduleLog = () => { logTimer ||= setTimeout(()=>{logTimer=null;drawLog()},60); };
  function receive(raw) {
    const bytes = Array.from(raw), m = decode(bytes);
    addLog('RX',bytes);
    if (isNoise(bytes)) return dialog.open;
    if (m.kind==='note') {
      setCap('rx',true); velocities.push(m.velocity); if (velocities.length>40) velocities.shift();
      if (new Set(velocities).size>1) setCap('velocity',true); else if (velocities.length>=12) setCap('velocity',false);
      track(m.note,true);
      if (dialog.open) { held.get(m.note)?.(); held.set(m.note,key(m.note,m.velocity,true)); }
    }
    if (m.kind==='off') {
      track(m.note,false);
      const s=held.get(m.note); held.delete(m.note); if (s) pedal ? tails.push(s) : s();
    }
    if (m.kind==='pedal') { setCap('pedal',true); pedal=m.value>=64; if (!pedal) tails.splice(0).forEach(s=>s()); }
    if (m.kind==='identity') setCap('identity',hex(bytes));
    if (['note','off','pedal'].includes(m.kind)) record(bytes);
    if (capture && !['note','off','touch','bend'].includes(m.kind)) { capture.messages.push(bytes); if (capture.messages.length>200) capture.messages.shift(); note('ได้รับ '+capture.messages.length+' ข้อความ · '+m.text); }
    if (dialog.open && tab==='link' && !busy) checksTimer ||= setTimeout(()=>{checksTimer=null;inputChecks()},120);
    return dialog.open;
  }

  // ---- machine functions ----
  let toneTimer, rhythmTimer, sample=[];
  async function hear(index) {
    const id=program(index), wantedTone=state.tone;
    if (!loaded(id)) note('กำลังโหลดเสียง…');
    try { await load(id); } catch { note('โหลดเสียงไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่','bad'); return; }
    if ($('note').textContent==='กำลังโหลดเสียง…') note();
    if (!dialog.open || state.tone!==wantedTone) return;
    sample.splice(0).forEach(s=>s?.()); const t=getCtx().currentTime+0.02;
    [60,64,67].forEach((n,i)=>{
      if (viaPiano && output) setTimeout(()=>{const s=speak(n);setTimeout(()=>s?.(),500)},i*170);
      else sample.push(play(id,n+state.transpose,96,{when:t+i*0.17,length:0.7}));
    });
  }
  // A piano keeps its own sound unless it obeys MIDI, so use the app's sound
  // for its keys until the player says the piano itself has changed.
  function keysFollow(sent) {
    if (!state.tone || !(inputName() || linkState()==='receive') || cap('toneKeys')!==undefined || host.appKeys() || read('gp:piano-keys-chosen:1',{}).on) return;
    host.setAppKeys(true);
    if (sent) $('ask').hidden=false; else note('คีย์เปียโนใช้เสียงจากแอปแล้ว · หมุนเสียงที่ตัวเปียโนลง');
  }
  function toneChanged(preview=false) {
    warm(); clearTimeout(toneTimer);
    toneTimer=setTimeout(async()=>{
      const x=item('tone',state.tone); if (!x) return;
      if (preview) hear(x.index);
      keysFollow(!!output && await send(toneCommands(x)));
    },140);
  }
  function startRhythm() {
    stopMetro(); stopDemo(); stopTake(); state.sync=false;
    group.start(arrangement(state.rhythm,nameOf('rhythm',state.rhythm)),tempo()); applyLevels(); host.keepAwake(true); update();
  }
  const stopRhythm = () => { clearTimeout(rhythmTimer); group.stop(); beat=-1; showBeat(); };
  function rhythmChanged() {
    state.tempo=0; const a=arrangement(state.rhythm,nameOf('rhythm',state.rhythm));
    clearTimeout(rhythmTimer); if (!recording && !playing) rhythmTimer=setTimeout(()=>{ if (dialog.open && state.mode==='rhythm') { startRhythm(); activity(); } },group.playing?120:260);
    const m=learnedFor('R'+pad3(state.rhythm)); if (m) send(m);
  }
  function stopMetro() { if (!metro) return; clearInterval(metro.timer); metro=null; beat=-1; showBeat(); }
  function startMetro(meter) {
    stopMetro(); const c=getCtx(); metro={next:c.currentTime+0.08,i:0,meter,seen:[]};
    metro.timer=setInterval(()=>{
      const c=getCtx(); if (metro.next<c.currentTime-0.3) metro.next=c.currentTime+0.05;
      while (metro.next<c.currentTime+0.14) { const b=metro.i%metro.meter; practiceClick(metro.next,b===0,0.5*(state.volume/13)); metro.seen.push([metro.next,b]); metro.next+=60/tempo(); metro.i++; }
      while (metro.seen.length && metro.seen[0][0]<=c.currentTime) { beat=metro.seen.shift()[1]; showBeat(); }
    },30);
    host.keepAwake(true);
  }
  function record(bytes) {
    if (!recording) return;
    const now=performance.now();
    if (recording.start==null) { if (decode(bytes).kind!=='note') return; recording.start=now; }
    recording.events.push({t:Math.round(now-recording.start),m:bytes});
    if (recording.events.length>=6000) stopRecording();
    else if (dialog.open && tab==='panel') $('name').textContent='กำลังอัด · '+noteCount(recording.events)+' โน้ต';
  }
  const noteCount = e => e.filter(x=>(x.m[0]&240)===0x90 && x.m[2]>0).length;
  function startRecording() {
    stopTake(); stopDemo(); recording={start:null,events:[],click:!group.playing && !state.metro};
    recording.rhythm=group.playing ? {index:state.rhythm,bpm:tempo()} : null;
    if (recording.click) startMetro(4);
    note('กดโน้ตแรกเพื่อเริ่มอัด · กด RECORD อีกครั้งเพื่อหยุด');
  }
  function stopRecording() {
    const r=recording; recording=null; if (!r) return;
    if (r.click) stopMetro();
    if (!noteCount(r.events)) return note('ยังไม่มีโน้ตที่อัด');
    const end=r.events.at(-1).t, open=new Map();
    for (const {m} of r.events) { const on=(m[0]&240)===0x90 && m[2]>0, id=(m[0]&15)+':'+m[1]; if (on) open.set(id,m); else if ((m[0]&240)<=0x90) open.delete(id); }
    for (const m of open.values()) r.events.push({t:end+300,m:[0x80|(m[0]&15),m[1],0]});
    if (r.events.some(({m})=>(m[0]&240)===0xB0 && m[1]===64)) r.events.push({t:end+300,m:[0xB0,64,0]});
    takes=[{id:Date.now(),name:'เทค '+new Date().toLocaleString('th-TH',{dateStyle:'short',timeStyle:'short'}),length:end+300,events:r.events,setup:Object.fromEntries(kept.map(k=>[k,state[k]])),rhythm:r.rhythm},...takes].slice(0,20);
    note(write('gp:piano-takes:1',takes) ? 'บันทึกแล้ว · กด PLAY เพื่อฟัง' : 'พื้นที่เก็บเต็ม ให้ดาวน์โหลดเทคนี้ในหน้า “ที่อัดไว้”','ok');
    if (tab==='rec') drawRec();
  }
  function stopTake() { if (!playing) return; const p=playing; playing=null; p.timers.forEach(clearTimeout); p.stops.forEach(s=>s?.()); if (p.rhythm) stopRhythm(); if (dialog.open) { update(); if (tab==='rec') drawRec(); } }
  function playTake(t) {
    stopTake(); stopDemo(); stopMetro(); if (recording) stopRecording();
    const p=playing={id:t.id,timers:[],stops:new Map(),rhythm:!!t.rhythm}, set=clean(t.setup||{}), prog=programOf(set.tone,nameOf('tone',set.tone)); let down=false; const tail=[];
    load(prog).catch(()=>{}).then(()=>{
      if (playing!==p) return;
      if (t.rhythm) group.start(arrangement(t.rhythm.index,nameOf('rhythm',t.rhythm.index)),t.rhythm.bpm);
      for (const {t:when,m} of t.events) p.timers.push(setTimeout(()=>{
        const type=m[0]&240, id=(m[0]&15)+':'+m[1];
        if (type===0xB0) { if (m[1]===64) { down=m[2]>=64; if (!down) tail.splice(0).forEach(s=>s()); } return; }
        const old=p.stops.get(id); if (old) { p.stops.delete(id); down ? tail.push(old) : old(); }
        if (type===0x90 && m[2]>0) { const n=Math.min(108,Math.max(21,m[1]+set.transpose)); p.stops.set(id,speak(n,m[2]) || play(prog,n,m[2]) || sound(n,m[2])); }
      },when));
      p.timers.push(setTimeout(()=>{tail.forEach(s=>s());stopTake()},t.length+500));
    });
    host.keepAwake(true); if (tab==='rec') drawRec();
  }
  function stopDemo() { if (!demo) return; clearInterval(demo.timer); demo.stops.forEach(s=>s()); demo=null; }
  async function playDemo(number) {
    stopDemo(); stopTake(); stopRhythm(); stopMetro();
    if (!demos.has(number)) { note('เพลงนี้มีในตัวเครื่องเท่านั้น · '+panelSteps(item('song',number-1)||{type:'song',id:'S'+pad3(number)})); return update(); }
    const d=demo={number,stops:new Set(),timer:null}; state.song=number; state.mode='song'; note(); update();
    try {
      const [song]=await Promise.all([fetch('data/demo/S'+pad3(number)+'.json').then(r=>{if(!r.ok)throw 0;return r.json()}),load(0)]);
      if (demo!==d) return;
      let i=0, at=0, base=getCtx().currentTime+0.15; const n=song.notes; if (n.length) at=n[0]/1000;
      d.timer=setInterval(()=>{
        const c=getCtx();
        while (i<n.length && base+at<c.currentTime+0.25) {
          if (viaPiano && output) { const [,len,k,v]=n.slice(i,i+4); setTimeout(()=>{ if (demo!==d) return; const s=speak(k,v); if (s) { d.stops.add(s); setTimeout(()=>{s();d.stops.delete(s)},len); } },Math.max(0,(base+at-c.currentTime)*1000)); }
          else { const s=play(0,n[i+2]+state.transpose,n[i+3],{when:base+at,length:Math.max(0.12,n[i+1]/1000)}); if (s) d.stops.add(s); if (d.stops.size>80) d.stops.delete(d.stops.values().next().value); }
          i+=4; if (i<n.length) at+=n[i]/1000;
        }
        if (i>=n.length && c.currentTime>base+at+2.5) playDemo(nextDemo(number,1));
      },60);
      host.keepAwake(true); update();
    } catch { if (demo===d) { demo=null; note('โหลดเพลงไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่','bad'); update(); } }
  }
  const nextDemo = (n,dir) => { do n=(n-1+dir+150)%150+1; while (!demos.has(n)); return n; };
  // Backing tracks from the phone: the BT/MP3 keys.
  const tune = {list:[],i:0,volume:0.8,audio:null,gain:null,playing:false};
  function openTune(i) {
    tune.i=(i+tune.list.length)%tune.list.length;
    if (!tune.audio) { tune.audio=new Audio(); tune.audio.onended=()=>tune.i<tune.list.length-1?openTune(tune.i+1):(tune.playing=false,update()); tune.audio.onerror=()=>{tune.playing=false;note('เปิดไฟล์นี้ไม่ได้ ลองไฟล์ MP3 หรือ M4A','bad');update()}; }
    if (tune.url) URL.revokeObjectURL(tune.url);
    tune.audio.src=tune.url=URL.createObjectURL(tune.list[tune.i]); tune.audio.volume=tune.volume;
    tune.audio.play().then(()=>{tune.playing=true;update()}).catch(()=>{});
    state.mode='tune'; update();
  }
  const stopTune = () => { tune.audio?.pause(); tune.playing=false; };
  function stopAll() { stopRhythm(); stopMetro(); stopDemo(); stopTake(); if (recording) stopRecording(); stopTune(); dropKeys(); quiet(); state.metro=0; state.sync=false; group.setChord(null); }
  function setTeach(v) { state.teach=(v+4)%4; host.teach(state.teach); if (state.teach) note(lesson().id==='free' ? 'เลือกบทเรียนหรือเพลงก่อน แล้วโหมดสอนจะเริ่มให้' : 'ปิดแผงแล้วเล่น “'+lesson().title+'” ได้เลย','ok'); }
  function adjust(k,dir) {
    if (k==='teach') return setTeach(state.teach+dir);
    if (typeof state[k]==='boolean') { state[k]=dir>0; if (k==='dual') warm(); if (k==='light') host.light(state.light); return; }
    if (k==='song') { const n=nextDemo(state.song,dir); state.song=n; if (demo) playDemo(n); return; }
    if (k==='tune') { if (tune.list.length) openTune(tune.i+dir); return; }
    const [lo,hi]=ranges[k]; let v=(k==='tempo'?tempo():state[k])+dir;
    v=['tone','tone2','rhythm'].includes(k) ? (v+1000)%1000 : Math.min(hi,Math.max(lo,v));
    state[k]=v;
    if (k==='tone') toneChanged(true); if (k==='tone2') warm(); if (k==='rhythm') rhythmChanged();
    if (k==='tempo') { group.tempo(v); host.setSpeed(v); }
    if (k==='volume') { clearTimeout(volumeTimer); volumeTimer=setTimeout(()=>send([volumeMessage(state.volume)]),60); }
    applyLevels();
  }
  let volumeTimer;
  const press = {
    'vol-':()=>{state.mode='volume';adjust('volume',-1)}, 'vol+':()=>{state.mode='volume';adjust('volume',1)},
    power() { stopAll(); setTeach(0); Object.assign(state,defaults,{mode:'tone',chord:false}); host.light(true); applyLevels(); toneChanged(); send([volumeMessage(state.volume)]); note('คืนค่าเริ่มต้นเหมือนเพิ่งเปิดเครื่อง'); },
    tone() { state.mode='tone'; }, rhythm() { state.mode='rhythm'; },
    start() {
      if (recording || demo || playing || metro) { stopDemo(); stopTake(); if (recording) stopRecording(); stopMetro(); state.metro=0; return; }
      state.mode='rhythm'; group.playing ? stopRhythm() : startRhythm();
      note(group.playing && !state.chord ? 'วงเล่นคอร์ดให้เอง · แตะคอร์ดด้านล่างเพื่อเปลี่ยน' : '');
    },
    demo() { if (demo) { stopDemo(); note(); state.mode='tone'; } else playDemo(demos.has(state.song)?state.song:nextDemo(state.song,1)); },
    fill() { if (group.playing) group.fill(); else note('กด START/STOP ก่อน แล้วกดเพื่อส่งกลอง · กดค้างเพื่อเปิด SYNC'); },
    chord() { state.chord=!state.chord; applyLevels(); if (!state.chord) { group.setChord(null); dropKeys(); note(); } else note('แตะคอร์ดบนจอ หรือกด 34 คีย์ซ้ายบนเปียโน · คีย์เดียวได้คอร์ดเมเจอร์'); },
    record() { recording ? stopRecording() : startRecording(); },
    play() { if (recording) stopRecording(); if (playing) stopTake(); else if (takes[0]) playTake(takes[0]); else note('ยังไม่มีเทคที่อัดไว้ กด RECORD ก่อน'); },
    metro() { stopRhythm(); stopDemo(); state.metro=(state.metro+1)%8; state.metro ? startMetro(state.metro) : stopMetro(); state.mode='metro'; },
    menu() { menuAt=(menus.findIndex(m=>m[0]===state.mode)+1)%8; state.mode=menus[menuAt][0]; },
    'choose-':()=>adjust(state.mode==='metro'?'tempo':state.mode,-1), 'choose+':()=>adjust(state.mode==='metro'?'tempo':state.mode,1),
    bt() { if (!tune.list.length) return $('file').click(); state.mode='tune'; if (tune.playing) stopTune(); else tune.audio.play().then(()=>{tune.playing=true;update()}).catch(()=>{}); },
    'bt-':()=>{ tune.list.length ? openTune(tune.i-1) : $('file').click(); }, 'bt+':()=>{ tune.list.length ? openTune(tune.i+1) : $('file').click(); }
  };
  const long = {
    fill() { if (group.playing) return group.fill(); state.sync=!state.sync; note(state.sync?'SYNC เปิด · จังหวะจะเริ่มเมื่อแตะคอร์ดหรือกดคีย์ฝั่งซ้าย':'SYNC ปิด'); },
    bt:()=>$('file').click(),
    'bt-':()=>{tune.volume=Math.max(0,tune.volume-0.2); if (tune.audio) tune.audio.volume=tune.volume; note('ความดัง MP3 '+Math.round(tune.volume*100)+'%')},
    'bt+':()=>{tune.volume=Math.min(1,tune.volume+0.2); if (tune.audio) tune.audio.volume=tune.volume; note('ความดัง MP3 '+Math.round(tune.volume*100)+'%')}
  };
  function act(k,held=false) { unlockAudio(); (held ? long[k] : press[k])(); store(); update(); activity(); }

  // ---- panel display ----
  const shownValue = k => ({touch:state.touch?'On':'OFF',split:state.split?'On':'OFF',dual:state.dual?'On':'OFF',acc:'A'+String(state.acc).padStart(2,'0'),transpose:signed(state.transpose),tempo:String(tempo()),teach:['OFF','Ln1','Ln2','Ln3'][state.teach],light:state.light?'On':'OFF'}[k]);
  function showBeat() { if (dialog.open && tab==='panel') { $('beat').textContent = beat<0 ? '' : '●'.padStart(beat+1,'·'); } }
  function update() {
    if (!dialog.open) return;
    const m=state.mode, menu=menus.find(x=>x[0]===m); let code,title;
    if (recording) { code='rEC'; title=recording.start==null?'รอโน้ตแรก':'กำลังอัด · '+noteCount(recording.events)+' โน้ต'; }
    else if (demo) { code='S'+pad3(demo.number); title=nameOf('song',demo.number-1); }
    else if (playing) { code='PLY'; title=takes.find(t=>t.id===playing.id)?.name || ''; }
    else if (m==='rhythm') { code='R'+pad3(state.rhythm); title=nameOf('rhythm',state.rhythm)+' · '+arrangement(state.rhythm,nameOf('rhythm',state.rhythm)).label; }
    else if (m==='song') { code='S'+pad3(state.song); title=nameOf('song',state.song-1); }
    else if (m==='volume') { code='U'+String(state.volume).padStart(2,'0'); title='ความดัง '+state.volume+' / 16'; }
    else if (m==='metro') { code=beats[state.metro]; title='เมโทรนอม · CHOOSE ปรับความเร็ว'; }
    else if (m==='tune') { code='BT'; title=tune.list[tune.i]?.name || ''; }
    else if (menu) { code=menu[1]+' '+shownValue(m); title=menu[2]+(m==='teach'?' · '+teachNames[state.teach]:''); }
    else { code='T'+pad3(state.tone); title=nameOf('tone',state.tone); }
    $('code').textContent=code; $('name').textContent=title || '…';
    $('info').textContent=[(m==='tone'&&!demo?'':'T'+pad3(state.tone)),'♩'+tempo(),'VOL '+state.volume,state.transpose?'คีย์ '+signed(state.transpose):'',state.dual?'+T'+pad3(state.tone2):'',state.chord?'คอร์ด '+(group.chord?.name||'–'):'',state.sync?'SYNC':''].filter(Boolean).join(' · ');
    const lit={tone:m==='tone',rhythm:m==='rhythm',start:group.playing,demo:!!demo,fill:state.sync,chord:state.chord,record:!!recording,play:!!playing,metro:state.metro>0,menu:!!menu,bt:tune.playing};
    dialog.querySelectorAll('[data-key]').forEach(b=>{ const k=b.dataset.key; if (k in lit) b.setAttribute('aria-pressed',String(lit[k])); });
    dialog.querySelector('[data-key=start] small').textContent=(recording||demo||playing||metro)?'หยุดโหมดนี้':group.playing?'หยุดจังหวะ':'เล่นจังหวะ';
    $('pads').hidden=!(state.chord||state.sync||group.playing);
    dialog.querySelectorAll('[data-auto]').forEach(b=>{b.hidden=state.chord;b.setAttribute('aria-pressed',String(!group.chord && state.auto===(b.dataset.auto==='1')))});
    dialog.querySelectorAll('[data-pad]').forEach((b,i)=>b.setAttribute('aria-pressed',String(group.chord?.name===pads[i].name)));
    dialog.querySelectorAll('[data-row]').forEach(r=>{ r.querySelector('output').textContent=shownValue(r.dataset.row); r.classList.toggle('on',m===r.dataset.row); });
    dialog.querySelector('[data-do=pick2]').textContent='เสียงที่ 2: T'+pad3(state.tone2)+' '+nameOf('tone',state.tone2)+' ›';
    if (!output || cap('toneKeys')!==undefined) $('ask').hidden=true;
  }
  function head() {
    const a=access(), role=linkState(), b=$('link'); b.dataset.tab=a||role?'link':''; b.dataset.do=a||role?'':'connect'; b.className=output||inputName()||role?'on':'';
    b.textContent=role==='receive'?'● รับจากคอม':a?(output?'● '+(output.name||'เปียโน'):inputName()?'● รับอย่างเดียว':'● หาเปียโนไม่พบ'):'เชื่อมเปียโน';
  }

  // ---- library ----
  function drawLib() {
    if (!$('items')) $('lib').innerHTML=`<input type="search" data-input="query" aria-label="ค้นหาในคลัง" placeholder="พิมพ์ชื่อหรือเลข เช่น T048, bossa, เปียโน">
      <div class="pc-chips" id="pc-types"></div><select data-change="cat" aria-label="หมวด"></select><small id="pc-count"></small><div id="pc-items"></div>`;
    $('types').innerHTML=[['tone',target==='tone2'?'เสียงที่ 2':'เสียง'],['rhythm','จังหวะ'],['song','เพลงเดโม']].map(([v,t])=>`<button data-type="${v}" aria-pressed="${filter.type===v}">${t}</button>`).join('')+(filter.type==='song'?`<button data-mine aria-pressed="${filter.mine}">เล่นในแอปได้ ${demos.size}</button>`:'');
    $('lib').querySelector('select').innerHTML='<option value="">ทุกหมวด</option>'+categories(items,filter.type).map(c=>`<option ${c===filter.cat?'selected':''}>${esc(c)}</option>`).join('');
    const list=search(items,{...filter,only:filter.type==='song'&&filter.mine?x=>demos.has(x.index+1):undefined});
    $('count').textContent=items.length?list.length.toLocaleString('th-TH')+' รายการ · แตะเพื่อใช้ทันที':'';
    $('items').innerHTML=!items.length?`<p>${dbError?'เปิดคลังไม่ได้ <button data-do="reload">ลองใหม่</button>':'กำลังเปิดคลัง…'}</p>`:list.slice(0,shown).map(x=>{
      const on=x.type==='song'?state.song===x.index+1:state[x.type==='tone'?target:'rhythm']===x.index;
      const extra=x.type==='tone'&&x.index>127?' · เสียงในแอปใกล้เคียง '+nameOf('tone',program(x.index)):x.type==='rhythm'?' · '+arrangement(x.index,x.name).label+' ♩'+arrangement(x.index,x.name).bpm:x.type==='song'?(demos.has(x.index+1)?' · ▶ เล่นในแอปได้':' · มีในตัวเครื่อง'):'';
      return `<div class="pc-item ${on?'on':''}"><button data-item="${x.id}"><b>${x.id}</b><span>${esc(x.name)}<small>${esc(x.cat+extra)}${learnedFor(x.id)?' · จำคำสั่งแล้ว':''}</small></span></button><button data-more="${x.id}" aria-label="ตัวเลือกของ ${x.id}">⋯</button>
        ${moreId===x.id?`<div class="pc-open"><p>บนเครื่อง: ${panelSteps(x)}</p>${x.type==='song'?'':capture?.label===x.id?'<div class="pc-line"><button data-do="captured">เลือกบนเครื่องเสร็จแล้ว</button></div>':`<div class="pc-line"><button data-learn="${x.id}">ให้แอปจำคำสั่งจากเครื่อง</button></div>`}</div>`:''}</div>`;
    }).join('')+(list.length>shown?`<button class="btn pc-more" data-do="more">แสดงเพิ่ม (${(list.length-shown).toLocaleString('th-TH')})</button>`:'')+(list.length?'':'<p>ไม่พบรายการนี้</p>');
  }
  function use(x) {
    unlockAudio();
    if (x.type==='tone') { state[target]=x.index; if (target==='tone') { state.mode='tone'; toneChanged(true); } else { state.dual=true; warm(); load(program(x.index)).then(()=>dialog.open&&play(program(x.index),60,88,{length:0.8})).catch(()=>{}); } }
    if (x.type==='rhythm') { state.rhythm=x.index; state.mode='rhythm'; state.tempo=0; startRhythm(); rhythmLearned(x); }
    if (x.type==='song') { state.song=x.index+1; state.mode='song'; playDemo(state.song); }
    store(); drawLib(); activity();
  }
  const rhythmLearned = x => { const m=learnedFor(x.id); if (m) send(m); };
  function openLib(type,to='tone') { filter={type,cat:'',query:'',mine:type==='song'}; target=to; shown=pageSize; moreId=null; show('lib'); $('lib').querySelector('input').value=''; }
  function startCapture(kind,label,seconds) {
    stopCapture(false);
    if (!inputName()) return note(linkState()==='receive' ? 'การรับจากคอมส่งมาแค่โน้ต ให้ต่อเปียโนกับเครื่องนี้โดยตรง' : 'เชื่อม MIDI กับเปียโนก่อน','bad');
    capture={kind,label,messages:[],timer:setTimeout(()=>stopCapture(true),seconds*1000)};
    note(kind==='button' ? 'กดปุ่ม '+label+' บนเปียโนตอนนี้ ('+seconds+' วินาที)' : panelSteps(at(label))+' แล้วกด “เลือกบนเครื่องเสร็จแล้ว”');
    draw();
  }
  const at = id => items.find(x=>x.id===id);
  function stopCapture(keep) {
    if (!capture) return; const c=capture; capture=null; clearTimeout(c.timer); const d=deviceName();
    if (keep && c.kind==='button') { const got=c.messages.slice(-6); found={...found,[d]:{...found[d],[c.label]:got.map(hex)}}; write('gp:piano-protocol:1',found); note(got.length?c.label+' ส่งข้อมูลออกมา · บันทึกแล้ว':c.label+' ไม่ส่ง MIDI ออกมา · บันทึกแล้ว',got.length?'ok':''); }
    else if (keep) { const m=selection(c.messages); if (m.length && m.every(learnable)) { learned={...learned,[d]:{...learned[d],[c.label]:m}}; write('gp:piano-learned:1',learned); note('จำคำสั่งของ '+c.label+' แล้ว ต่อไปแตะรายการนี้เครื่องจะเปลี่ยนตาม','ok'); } else note('เครื่องไม่ส่งคำสั่งออกมา รายการนี้ต้องเลือกบนตัวเครื่อง','bad'); }
    else note();
    if (dialog.open) draw();
  }

  // ---- presets, takes, connection ----
  function drawPreset() {
    const l=lesson();
    $('preset').innerHTML=`<div class="pc-box"><h3>บันทึกการตั้งค่าตอนนี้</h3><p>T${pad3(state.tone)} ${esc(nameOf('tone',state.tone))}<br>R${pad3(state.rhythm)} ${esc(nameOf('rhythm',state.rhythm))} · ♩${tempo()}<br>ความดัง ${state.volume} · คีย์ ${signed(state.transpose)}${state.dual?' · ซ้อน T'+pad3(state.tone2):''}</p>
      <input type="text" id="pc-pname" maxlength="60" aria-label="ชื่อพรีเซ็ต" placeholder="ชื่อพรีเซ็ต" value="${esc(l.id==='free'?'':l.title)}">
      ${l.id==='free'?'':`<label class="pc-check"><input type="checkbox" id="pc-bind" checked> ใช้เองเมื่อเปิด “${esc(l.title)}”</label>`}
      <button class="btn pri" data-do="save-preset">บันทึก</button></div>
      ${presets.map(p=>`<div class="pc-item"><button data-preset="${p.id}"><span>${esc(p.name)}<small>T${pad3(int(p.tone,0,999,0))} · R${pad3(int(p.rhythm,0,999,0))}${p.lesson?' · ผูกกับเพลง':''}</small></span></button><button data-drop-preset="${p.id}" aria-label="ลบ ${esc(p.name)}">✕</button></div>`).join('')||'<p>ยังไม่มีพรีเซ็ต</p>'}`;
  }
  function applyPreset(p) {
    Object.assign(state,clean(p)); if (p.layer==='strings') { state.dual=true; state.tone2=48; }
    host.light(state.light); host.setSpeed(tempo()); applyLevels(); toneChanged(); send([volumeMessage(state.volume)]);
    if (group.playing) startRhythm(); store(); update();
  }
  function drawRec() {
    $('rec').innerHTML='<button class="btn" data-do="import">+ นำเข้าไฟล์ .mid ของตัวเอง</button><input type="file" id="pc-mid" accept=".mid,.midi,audio/midi" hidden><p>ไฟล์เก็บในเครื่องนี้เท่านั้น ไม่ขึ้นเว็บ</p>'+(takes.map(t=>`<div class="pc-item"><button data-play="${t.id}"><b>${playing?.id===t.id?'■':'▶'}</b><span>${esc(t.name)}<small>${noteCount(t.events)} โน้ต · ${Math.round(t.length/1000)} วินาที${t.setup?' · T'+pad3(int(t.setup.tone,0,999,0)):''}</small></span></button><button data-export="${t.id}">.mid</button><button data-drop="${t.id}" aria-label="ลบ ${esc(t.name)}">✕</button></div>`).join('')||'<p>กด RECORD ที่แผงเครื่อง แล้วเล่นได้เลย เทคที่อัดจะอยู่ตรงนี้</p>');
  }
  async function importMidi(f) {
    try {
      if (f.size>2e6) throw Error('size');
      const events=readMidiFile(new Uint8Array(await f.arrayBuffer())); if (!noteCount(events)) throw Error('empty');
      takes=[{id:Date.now(),name:f.name.replace(/\.midi?$/i,'').slice(0,60),length:events.at(-1).t+300,events,setup:{...defaults}},...takes].slice(0,20);
      const ok=write('gp:piano-takes:1',takes); note(ok?'นำเข้าแล้ว แตะเพื่อฟัง':'ฟังได้ตอนนี้ แต่พื้นที่เก็บเต็ม ปิดเว็บแล้วจะหาย ลองลบเทคเก่า',ok?'ok':'bad'); drawRec();
    } catch { note('เปิดไฟล์นี้ไม่ได้ ต้องเป็นไฟล์ .mid ขนาดไม่เกิน 2 MB','bad'); }
  }
  async function exportTake(t) {
    const file=new File([midiFile(t.events)],'piano-'+t.id+'.mid',{type:'audio/midi'});
    if (navigator.canShare?.({files:[file]}) && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({files:[file]}); return; } catch (e) { if (e.name==='AbortError') return; } }
    const a=document.createElement('a'); a.href=URL.createObjectURL(file); a.download=file.name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }
  const mark = v => v===true||typeof v==='string'?'<i class="yes">ใช้ได้</i>':v===false?'<i class="no">ไม่ได้</i>':'<i>ยังไม่ได้ลอง</i>';
  function inputChecks() {
    const box=$('checks'); if (!box) return;
    box.innerHTML=[['rx','รับโน้ตจากเปียโน','กดคีย์ใดก็ได้'],['velocity','แรงกดหนักเบา','กดเบาแล้วกดแรง'+(velocities.length?' · ล่าสุด '+velocities.at(-1):'')],['pedal','แป้นเหยียบ','เหยียบแล้วปล่อย']]
      .map(([id,t,d])=>`<div class="pc-test"><span><b>${t}</b><small>${d}</small></span>${mark(cap(id))}</div>`).join('')+(cap('velocity')===false?'<p>แรงกดเท่ากันหมด: กด MENU บนเครื่อง 1 ครั้ง (tou) แล้วกด +</p>':'');
  }
  function drawLog() { const box=$('log'); if (!box) return; box.textContent=log.map(x=>(x.way==='RX'?'← ':'→ ')+x.hex.padEnd(9)+' '+x.text).join('\n')||'ยังไม่มีข้อความ ลองกดคีย์บนเปียโน'; $('noise').textContent=noise?'ซ่อนสัญญาณเชื่อมต่อ '+noise.toLocaleString('th-TH')+' ข้อความ':''; }
  function drawLink() {
    const asking=busy.startsWith('ask:')?busy.slice(4):'', d=found[deviceName()]||{}, a=access();
    const page=$('link-tab');
    page.innerHTML=`<div class="pc-box"><h3>เช็กเสียงแอป</h3><p>กดทั้งสองปุ่ม แล้วดูว่าได้ยินปุ่มไหน</p><div class="pc-line"><button data-sound="1">เสียง 1</button><button data-sound="2">เสียง 2</button></div><small id="pc-heard"></small></div><div class="pc-box"><h3>เสียงเวลากดคีย์บนเปียโน</h3><div class="pc-chips"><button data-keys="piano" aria-pressed="${!host.appKeys()}">เสียงจากเปียโน</button><button data-keys="app" aria-pressed="${host.appKeys()}">เสียงจากแอป</button></div>
        <p>${host.appKeys()?'หมุนเสียงที่ตัวเปียโนลงเป็น 0 จะได้ยินเฉพาะเสียงที่เลือกในแอป':'ถ้าเลือกเสียงในแอปแล้วคีย์บนเปียโนไม่เปลี่ยนตาม ให้ใช้ “เสียงจากแอป”'}</p>
        <label class="pc-check"><input type="checkbox" data-change="speaker" ${viaPiano?'checked':''}> เล่นเดโม ตัวอย่าง และเทคที่อัดผ่านลำโพงเปียโน (ต้องต่อ MIDI)</label></div>
      <div class="pc-box"><h3>พอร์ตส่งไปเปียโน</h3>${a?`<select data-change="output" aria-label="พอร์ตขาออก"><option value="">ไม่ส่งคำสั่ง</option>${outputs.map((p,i)=>`<option value="${i}" ${p===output?'selected':''}>${esc(p.name||'Output '+(i+1))}</option>`).join('')}</select>${outputs.length?'':'<p>ระบบเห็นแค่ขาเข้า จึงสั่งเปียโนไม่ได้ แต่ทุกปุ่มในแผงยังทำงานด้วยเสียงจากแอป</p>'}`:'<button class="btn pri" data-do="connect">เชื่อม MIDI</button>'}</div>
      <div class="pc-box"><h3>ตรวจการเชื่อมต่อ</h3><div id="pc-checks"></div>
        ${tests.map(([id,t,desc,q])=>`<div class="pc-test"><span><b>${t}</b><small>${desc}</small></span>${mark(cap(id))}${asking===id?`<div class="pc-ask"><b>${q}</b><div class="pc-line"><button data-yes="${id}">ใช่</button><button data-no="${id}">ไม่</button></div></div>`:`<button data-test="${id}" ${!output||busy?'disabled':''}>${busy===id?'กำลังส่ง…':'ลอง'}</button>`}</div>`).join('')}</div>
      <details class="pc-box"><summary>สำหรับส่งข้อมูลให้คนพัฒนา</summary><p>แตะชื่อปุ่ม แล้วกดปุ่มนั้นบนเปียโนภายใน 8 วินาที</p>
        <div class="pc-chips">${panelButtons.map(b=>`<button data-panel="${esc(b)}" aria-pressed="${capture?.label===b}">${esc(b)}${d[b]?d[b].length?' ✓':' –':''}</button>`).join('')}</div>
        ${Object.keys(d).length?`<pre>${esc(Object.entries(d).map(([k,v])=>k.padEnd(13)+' '+(v.join(' | ')||'ไม่ส่ง MIDI')).join('\n'))}</pre>`:''}
        <label class="pc-check"><input type="checkbox" data-change="sysex" ${wantSysex||a?.sysexEnabled?'checked':''}> อ่านข้อความเฉพาะรุ่น (SysEx) · จะเชื่อม MIDI ใหม่</label>
        <div class="pc-line"><button data-do="identity" ${output&&a?.sysexEnabled?'':'disabled'}>ถามรหัสเครื่อง</button><button data-do="copy">คัดลอกรายงาน</button><button data-do="pause" aria-pressed="${paused}">${paused?'ดูต่อ':'หยุดภาพ'}</button></div>${cap('identity')?'<p>รหัสเครื่อง: '+esc(cap('identity'))+'</p>':''}
        <pre id="pc-log"></pre><small id="pc-noise"></small></details>`;
    if (details) page.querySelector('details').open=true; page.querySelector('details').ontoggle=e=>{details=e.target.open};
    inputChecks(); drawLog();
  }
  let details=false, chime=null;
  async function soundCheck(which) {
    unlockAudio(); const box=$('heard'), before=audioReport();
    if (which==='1') { chime ||= new Audio(wav(0.9,t=>0.5*Math.sin(2*Math.PI*(t<0.3?523:t<0.6?659:784)*t)*Math.exp(-(t%0.3)*6))); chime.currentTime=0; try { await chime.play(); } catch (e) { box.textContent='เสียง 1 เปิดไม่ได้: '+e.name; return; } }
    else { const c=getCtx(), t=c.currentTime+0.05; try { await load(0); } catch { box.textContent='โหลดเสียงเปียโนไม่ได้'; return; } [60,64,67].forEach((n,i)=>play(0,n,110,{when:Math.max(t,c.currentTime+0.05)+i*0.3,length:0.5})); }
    await wait(700); const r=audioReport();
    if ($('heard')) $('heard').textContent='เสียง '+which+' เล่นแล้ว · '+r.state+' · นาฬิกา'+(r.time>before.time||r.time>0.3?'เดิน':'ไม่เดิน')+' · '+r.rate+' Hz · VOL '+state.volume+(state.volume?'':' (ปิดเสียงอยู่ กด VOL +)')+' · '+r.session+(r.hold?' · hold':'');
  }
  async function runTest(id) {
    if (busy || !output) return; busy=id; note(); drawLink();
    const go=async(n,ms,v=90)=>{ if (!await send([[0x90,n,v]])) throw 0; await wait(ms); await send([[0x80,n,0]]); await wait(250); }, plain=[[0xB0,0,0],[0xB0,32,0],[0xC0,0]];
    try {
      if (id==='note') for (const n of [60,64,67]) await go(n,350);
      if (id==='toneKeys') await send([[0xB0,0,0],[0xB0,32,0],[0xC0,19]]);
      if (id==='volume') { await send([[0xB0,7,25]]); await go(60,800); await send([[0xB0,7,120]]); await go(60,800); await send([volumeMessage(state.volume)]); }
      if (id==='msb'||id==='lsb') { await send(plain); await go(60,900); await send(toneMessages(129,id)); await go(60,1300); await send(plain); }
      if (busy===id) busy='ask:'+id;
    } catch { busy=''; note('ส่งไปเปียโนไม่ได้','bad'); }
    if (dialog.open && tab==='link') drawLink();
  }
  async function answer(id,yes) {
    busy=''; setCap(id,yes); if (yes && id==='msb') setCap('lsb',false); if (yes && id==='lsb') setCap('msb',false);
    if (id==='toneKeys') { if (!yes) host.setAppKeys(true); toneChanged(); }
    drawLink();
  }
  const drawers={panel:update,lib:drawLib,preset:drawPreset,rec:drawRec,link:drawLink};
  function draw() {
    for (const [id] of pages) dialog.querySelector('section#pc-'+(id==='link'?'link-tab':id)).hidden=id!==tab;
    dialog.querySelectorAll('nav [data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
    drawers[tab]();
  }
  function show(page) { tab=page; note(); draw(); dialog.scrollTop=0; }
  async function loadItems() { dbError=false; try { items=await loadCatalogue(); } catch { dbError=true; } if (dialog.open) draw(); }
  const report = () => ['KAWES 888-SG',deviceName()||'ไม่ได้ต่อ',JSON.stringify(caps[deviceName()]||{}),...Object.entries(found[deviceName()]||{}).map(([k,v])=>k+': '+(v.join(' | ')||'ไม่ส่ง MIDI')),'--- log ---',...log.map(x=>x.way+' '+x.hex+' '+x.text)].join('\n');
  const actions={
    close:()=>dialog.close(), import:()=>$('mid').click(), connect:()=>host.connect(), reload:loadItems, captured:()=>stopCapture(true), more:()=>{shown+=pageSize;drawLib()},
    pick:()=>{ const m=state.mode; if (m==='tune') return $('file').click(); openLib(m==='rhythm'||m==='metro'?'rhythm':m==='song'?'song':'tone'); }, pick2:()=>openLib('tone','tone2'),
    pause:()=>{paused=!paused;drawLink()}, identity:async()=>{ if (await send([identityRequest])) note('ถามแล้ว ถ้าเครื่องรองรับ รหัสจะขึ้นในไม่กี่วินาที'); },
    copy:async()=>{ try { await navigator.clipboard.writeText(report()); note('คัดลอกแล้ว','ok'); } catch { note('คัดลอกไม่ได้ในเบราว์เซอร์นี้','bad'); } },
    'save-preset':()=>{
      const l=lesson(), bound=$('bind')?.checked ? l.id : null, p={id:Date.now(),name:($('pname').value.trim()||l.title||'พรีเซ็ต').slice(0,60),...Object.fromEntries(kept.map(k=>[k,state[k]])),tempo:tempo(),lesson:bound};
      presets=[p,...presets.map(x=>bound&&x.lesson===bound?{...x,lesson:null}:x)].slice(0,100);
      const ok=write('gp:piano-presets:1',presets); note(ok?'บันทึกแล้ว':'พื้นที่เก็บเต็ม บันทึกไม่ได้',ok?'ok':'bad'); drawPreset();
    }
  };
  // Hold to repeat, or hold for a second function, like the real keys.
  let timer, fired=null;
  const release = () => { clearTimeout(timer); clearInterval(timer); };
  dialog.addEventListener('pointerdown',e=>{
    const b=e.target.closest('[data-key],[data-dec],[data-inc]'); fired=null; release(); if (!b || e.button>0) return;
    const k=b.dataset.key, go=()=>k ? act(k) : (state.mode=b.dataset.dec||b.dataset.inc,adjust(state.mode,b.dataset.dec?-1:1),store(),update());
    if (k && long[k]) timer=setTimeout(()=>{fired=b;act(k,true)},600);
    else if (!k || repeats.includes(k)) timer=setTimeout(()=>{fired=b;timer=setInterval(go,75)},450);
  });
  for (const t of ['pointerup','pointercancel','pointerleave']) dialog.addEventListener(t,release);
  dialog.addEventListener('contextmenu',e=>{if (e.target.closest('[data-key]')) e.preventDefault()});
  dialog.onclick = e => {
    const b=e.target.closest('button'); if (!b || b.disabled) return; release();
    if (fired===b) { fired=null; return; }
    const d=b.dataset;
    if (d.key) return act(d.key);
    if (d.dec||d.inc) { unlockAudio(); state.mode=d.dec||d.inc; adjust(state.mode,d.dec?-1:1); store(); return update(); }
    if (d.do) return actions[d.do]?.();
    if (d.tab) return show(d.tab);
    if (d.sound) return soundCheck(d.sound);
    if (d.auto) { state.auto=d.auto==='1'; group.setChord(null); applyLevels(); store(); return update(); }
    if (d.pad) { unlockAudio(); choose(pads[d.pad]); if (!group.playing) setTimeout(()=>{chordStop?.();chordStop=null},900); return activity(); }
    if (d.heard) { setCap('toneKeys',d.heard==='1'); $('ask').hidden=true; if (d.heard==='1') host.setAppKeys(false); if (d.heard==='0') { host.setAppKeys(true); unlockAudio(); note('ใช้เสียงจากแอปแล้ว · หมุนเสียงที่ตัวเปียโนลงเป็น 0','ok'); } return update(); }
    if (d.type) { filter={...filter,type:d.type,cat:'',mine:false}; if (d.type!=='tone') target='tone'; shown=pageSize; moreId=null; return drawLib(); }
    if ('mine' in d) { filter.mine=!filter.mine; shown=pageSize; return drawLib(); }
    if (d.item) return use(at(d.item));
    if (d.more) { if (capture?.label!==d.more) stopCapture(false); moreId=moreId===d.more?null:d.more; return drawLib(); }
    if (d.learn) return startCapture('item',d.learn,60);
    if (d.panel) return startCapture('button',d.panel,8);
    if (d.keys) { unlockAudio(); write('gp:piano-keys-chosen:1',{on:true}); host.setAppKeys(d.keys==='app'); return drawLink(); }
    if (d.test) return runTest(d.test);
    if (d.yes) return answer(d.yes,true);
    if (d.no) return answer(d.no,false);
    if (d.preset) { const p=presets.find(p=>String(p.id)===d.preset); if (p) { unlockAudio(); applyPreset(p); note('ใช้ “'+p.name+'” แล้ว','ok'); } return; }
    if (d.dropPreset) { presets=presets.filter(p=>String(p.id)!==d.dropPreset); write('gp:piano-presets:1',presets); return drawPreset(); }
    const take=takes.find(t=>String(t.id)===(d.play||d.export||d.drop)); if (!take) return;
    if (d.play) { unlockAudio(); playing?.id===take.id ? stopTake() : playTake(take); activity(); }
    if (d.export) exportTake(take);
    if (d.drop) { if (playing?.id===take.id) stopTake(); takes=takes.filter(t=>t!==take); write('gp:piano-takes:1',takes); drawRec(); }
  };
  dialog.oninput = e => { if (e.target.dataset.input==='query') { filter.query=e.target.value; shown=pageSize; moreId=null; drawLib(); } };
  dialog.onchange = e => {
    const k=e.target.dataset.change;
    if (e.target.id==='pc-file') { const list=[...e.target.files]; e.target.value=''; if (list.length) { tune.list=list; openTune(0); activity(); } }
    if (e.target.id==='pc-mid') { const f=e.target.files[0]; e.target.value=''; if (f) importMidi(f); }
    if (k==='output') { quiet(); const p=outputs[Number(e.target.value)]; wanted=e.target.value===''?{id:'-',name:'\u0000'}:{id:p.id,name:p.name}; write('gp:piano-output:1',wanted); refresh(); }
    if (k==='cat') { filter.cat=e.target.value; shown=pageSize; drawLib(); }
    if (k==='speaker') { viaPiano=e.target.checked; write('gp:piano-speaker:1',{on:viaPiano}); }
    if (k==='sysex') { wantSysex=e.target.checked; if (access()) host.reconnect(); }
  };
  dialog.onclose = () => { stopCapture(false); busy=''; release(); dropKeys(); activity(); host.onClose(state.teach); };
  applyLevels(); loadItems();
  return {
    receive, refresh, key, speak, get open(){return dialog.open}, get sysex(){return wantSysex},
    show(page='panel') { host.onOpen(); if (!dialog.open) dialog.showModal(); warm(); head(); show(page); },
    connection() { if (dialog.open) { head(); draw(); } }, warm, light:()=>state.light,
    stopDrums() { stopRhythm(); stopMetro(); stopDemo(); stopTake(); state.metro=0; activity(); },
    release() { stopCapture(false); busy=''; if (recording) stopRecording(); stopAll(); activity(); },
    hide() { if (dialog.open) dialog.close(); },
    touch(n,velocity,down) { record(down?[0x90,n,velocity]:[0x80,n,0]); track(n,down); },
    lesson(id) { const p=presets.find(p=>p.lesson===id); if (!p) return null; applyPreset(p); return {name:p.name,hand:[]}; }
  };
}
