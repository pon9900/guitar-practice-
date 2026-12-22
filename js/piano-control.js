// Control center for the connected piano: tested commands, the manual's
// catalogue, presets, a MIDI recorder and a protocol monitor.
import { hex, decode, isNoise, volumeMessage, identityRequest, toneMessages, selection, learnable, preferredOutput, midiFile } from './midi-protocol.js?v=16';
import { loadCatalogue, search, categories, panelSteps, panelButtons, panelGuide } from './piano-db.js?v=16';
import { drummer, styleOf, styles } from './piano-rhythm.js?v=16';
import { inputRank } from './midi-inputs.js?v=16';
import { noteName, midiToFreq } from './music.js?v=16';

const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read = (key,fallback) => { try { const v=JSON.parse(localStorage.getItem(key)); return v && typeof v==='object' && Array.isArray(v)===Array.isArray(fallback) ? v : fallback; } catch { return fallback; } };
const write = (key,value) => { try { localStorage.setItem(key,JSON.stringify(value)); return true; } catch { return false; } };
const clamp = (v,a,b,d) => Number.isFinite(Number(v)) && v!=='' && v!==null ? Math.min(b,Math.max(a,Number(v))) : d;
const wait = ms => new Promise(r=>setTimeout(r,ms));
const quick = [[0,'เปียโน'],[4,'โรดส์'],[19,'ออร์แกนโบสถ์'],[24,'กีตาร์ไนลอน'],[11,'ไวบราโฟน'],[48,'เครื่องสาย'],[52,'ประสานเสียง'],[73,'ฟลูต']];
const tests = [
  ['note','เล่นโน้ตจากแอป','จะส่งโน้ต C4 – E4 – G4 ไปที่เปียโน','ได้ยินโน้ตสามตัวออกจากเปียโนไหม'],
  ['tone','เปลี่ยนเสียงโน้ตที่แอปเล่น','จะเล่นเสียงเปียโน แล้วเปลี่ยนเป็นออร์แกนโบสถ์','โน้ตที่สองเปลี่ยนเป็นเสียงออร์แกนไหม'],
  ['toneKeys','เปลี่ยนเสียงคีย์ที่เรากดเอง','จะตั้งเป็นเสียงออร์แกนโบสถ์ค้างไว้ แล้วลองกดคีย์บนเปียโนเอง','คีย์ที่กดเองเป็นเสียงออร์แกนไหม'],
  ['volume','ปรับความดัง','จะเล่นโน้ตเดิมแบบเบา แล้วแบบดัง','โน้ตที่สองดังกว่าชัดเจนไหม'],
  ['sustain','สั่ง Sustain','จะเล่นโน้ตสั้นปกติ แล้วเล่นอีกครั้งพร้อม Sustain','โน้ตที่สองลากเสียงยาวกว่าไหม'],
  ['msb','เสียง T128 ขึ้นไป · แบบ 1','คู่มือไม่บอกวิธีเรียก จึงลองวิธีแบงก์ MSB: เปียโน แล้ว T129 (กู่เจิง)','โน้ตที่สองเป็นเสียงพิณจีน ไม่ใช่เสียงเปียโนใช่ไหม'],
  ['lsb','เสียง T128 ขึ้นไป · แบบ 2','ลองวิธีแบงก์ LSB: เปียโน แล้ว T129 (กู่เจิง)','โน้ตที่สองเป็นเสียงพิณจีน ไม่ใช่เสียงเปียโนใช่ไหม']
];
const pages = [['play','ควบคุม'],['lib','คลังเสียง'],['preset','พรีเซ็ต'],['rec','อัด MIDI'],['test','ทดสอบเครื่อง']];
const pageSize = 40;

export function initControl({access,inputName,connect,reconnect,getCtx,unlockAudio,sound,lesson,setSpeed,getSpeed,openFree,onOpen,onClose,linkState}) {
  const saved = {tone:0,rhythm:0,tempo:90,volume:13,drums:60,layer:'none',speaker:false,...read('gp:piano-control:1',{})};
  const state = {
    tone:Math.round(clamp(saved.tone,0,999,0)), rhythm:Math.round(clamp(saved.rhythm,0,999,0)), tempo:clamp(saved.tempo,30,300,90),
    volume:clamp(saved.volume,0,16,13), drums:clamp(saved.drums,0,100,60), layer:['none','strings','octave'].includes(saved.layer)?saved.layer:'none', speaker:!!saved.speaker, sustain:false
  };
  const store = () => write('gp:piano-control:1',{...state,sustain:undefined});
  let caps = read('gp:piano-caps:1',{}), learned = read('gp:piano-learned:1',{}), found = read('gp:piano-protocol:1',{});
  let presets = read('gp:piano-presets:1',[]).filter(p=>p && p.id && p.name), takes = read('gp:piano-takes:1',[]).filter(t=>Array.isArray(t?.events));
  let wanted = read('gp:piano-output:1',{}), auto = {}, outputs = [], output = null, used = false, sounding = new Set();
  let items = [], tab = 'play', filter = {type:'tone',cat:'',query:''}, shown = pageSize, selected = null, log = [], paused = false, noise = 0;
  let capture = null, busy = '', velocities = [], recording = null, playing = null, wantSysex = false, dbError = false;
  const drums = drummer(getCtx);
  drums.volume(state.drums/100);

  const dialog = document.createElement('dialog');
  dialog.id = 'pc'; dialog.setAttribute('aria-labelledby','pc-title');
  dialog.innerHTML = `<header><h2 id="pc-title">ศูนย์ควบคุมเปียโน</h2><button class="btn" data-do="close">ปิด</button></header>
    <div id="pc-link"></div>
    <nav aria-label="หน้าศูนย์ควบคุม">${pages.map(([id,t])=>`<button data-tab="${id}">${t}</button>`).join('')}</nav>
    <p id="pc-note" role="status"></p>
    ${pages.map(([id])=>`<section id="pc-${id}" hidden></section>`).join('')}`;
  document.getElementById('p-room').append(dialog);
  const $ = id => dialog.querySelector('#pc-'+id);
  const note = (text='',kind='') => { $('note').textContent=text; $('note').dataset.kind=kind; };
  const name = type => { const i=state[type], x=items.find(x=>x.type===type && x.index===i); return (type==='tone'?'T':'R')+String(i).padStart(3,'0')+(x?' '+x.name:''); };
  const at = id => items.find(x=>x.id===id);

  // ---- device ----
  const deviceName = () => output?.name || inputName() || '';
  const cap = id => caps[deviceName()]?.[id];
  function setCap(id,value) {
    const d = deviceName(); if (!d) return;
    if (caps[d]?.[id]===value) return;
    caps = {...caps,[d]:{...caps[d],[id]:value}}; write('gp:piano-caps:1',caps);
  }
  const bank = () => cap('msb') ? 'msb' : cap('lsb') ? 'lsb' : null;
  const learnedFor = id => { const m = learned[deviceName()]?.[id]; return Array.isArray(m) && m.length && m.every(learnable) ? m : null; };
  function commandsFor(x) {
    if (!x || !output) return null;
    return learnedFor(x.id) || (x.type==='tone' && (cap('tone') || cap('toneKeys')) ? toneMessages(x.index,bank()) : null);
  }
  async function send(messages,quiet=false) {
    const port = output;
    if (!port) { note(access() ? 'ยังไม่ได้เลือกพอร์ตขาออก' : 'ยังไม่ได้เชื่อม MIDI','bad'); return false; }
    if (messages.some(m=>m[0]===0xF0) && !access()?.sysexEnabled) { note('คำสั่งนี้ต้องเปิดสิทธิ์ SysEx ในหน้า “ทดสอบเครื่อง” ก่อน','bad'); return false; }
    try {
      await port.open?.();
      if (port!==output) return false;
      for (const m of messages) { port.send(m); used = true; addLog('TX',m); }
      return true;
    } catch (e) { if (!quiet) note('ส่งไม่ได้: '+e.message,'bad'); return false; }
  }
  // Plays through the instrument and returns a stop function, or null.
  function speak(n,velocity=88) {
    const port = output;
    if (!port || !cap('note')) return null;
    try { port.send([0x90,n,velocity]); } catch { return null; }
    used = true; sounding.add(n); addLog('TX',[0x90,n,velocity]);
    let done = false;
    return () => {
      if (done) return; done = true; sounding.delete(n);
      try { port.send([0x80,n,0]); } catch {}
      addLog('TX',[0x80,n,0]);
    };
  }
  function quiet() {
    state.sustain = false;
    if (!output || !used) return;
    try { for (const n of sounding) output.send([0x80,n,0]); output.send([0xB0,64,0]); output.send([0xB0,123,0]); } catch {}
    sounding.clear();
  }
  function refresh() {
    const list = access()?.outputs;
    outputs = Array.from(list?.values?.() ?? Object.values(list || {})).filter(p=>p && p.state!=='disconnected');
    // After pairing with the piano's own port, do not drift to another device
    // when it is unplugged.
    const paired = inputName() && outputs.some(p=>p.name===inputName());
    const next = preferredOutput(outputs,wanted.name || wanted.id || paired ? wanted : auto,inputName(),inputRank) || null;
    if (next && next.name===inputName()) auto = {id:next.id,name:next.name};
    if (next!==output) { output=next; used=false; sounding.clear(); velocities=[]; state.sustain=false; if (busy) busy=''; }
    if (dialog.open) { head(); if (tab!=='lib' && tab!=='preset') draw(); }
  }

  // ---- incoming ----
  function addLog(way,bytes) {
    if (isNoise(bytes)) { noise++; return; }
    if (paused) return;
    log.unshift({way,hex:hex(bytes),text:decode(bytes).text}); log.length=Math.min(log.length,80);
    if (dialog.open && tab==='test') scheduleLog();
  }
  let logTimer;
  function scheduleLog() { logTimer ||= setTimeout(()=>{logTimer=null;drawLog()},60); }
  const layers = new Map(); let pedal = false; const tails = [];
  function layerOff(n) { const stop=layers.get(n); if(!stop) return; layers.delete(n); pedal ? tails.push(stop) : stop(); }
  function clearLayers() { for (const s of layers.values()) s(); tails.splice(0).forEach(s=>s()); layers.clear(); pedal=false; }
  function pad(n,velocity) {
    if (state.layer==='octave') return n<=96 ? sound(n+12,velocity*0.7) : sound(n-12,velocity*0.7);
    const c=getCtx(), t=c.currentTime, g=c.createGain(), f=c.createBiquadFilter();
    f.type='lowpass'; f.frequency.value=1400; f.connect(g).connect(c.destination);
    g.gain.setValueAtTime(0,t); g.gain.linearRampToValueAtTime(0.045*velocity/127+0.01,t+0.25);
    const o=[-6,6].map(d=>{const x=c.createOscillator();x.type='sawtooth';x.frequency.value=midiToFreq(n);x.detune.value=d;x.connect(f);x.start(t);return x});
    return ()=>{ const e=c.currentTime; g.gain.cancelScheduledValues(e); g.gain.setTargetAtTime(0,e,0.18); o.forEach(x=>{try{x.stop(e+1.2)}catch{}}); };
  }
  function receive(raw) {
    const bytes = Array.from(raw), m = decode(bytes);
    addLog('RX',bytes);
    if (isNoise(bytes)) return dialog.open;
    if (m.kind==='note') {
      setCap('rx',true);
      velocities.push(m.velocity); if (velocities.length>40) velocities.shift();
      if (new Set(velocities).size>1) setCap('velocity',true); else if (velocities.length>=12) setCap('velocity',false);
      if (state.layer!=='none') { layerOff(m.note); layers.set(m.note,pad(m.note,m.velocity)); }
    }
    if (m.kind==='off') layerOff(m.note);
    if (m.kind==='pedal') { setCap('pedal',true); pedal=m.value>=64; if(!pedal) tails.splice(0).forEach(s=>s()); }
    if (m.kind==='identity') setCap('identity',hex(bytes));
    if (['note','off','pedal'].includes(m.kind)) record(bytes);
    if (capture && !['note','off','touch','bend'].includes(m.kind)) {
      capture.messages.push(bytes); if (capture.messages.length>200) capture.messages.shift();
      if (dialog.open) $('note').textContent='ได้รับ '+capture.messages.length+' ข้อความ · '+m.text;
    }
    if (dialog.open && tab==='test' && !busy) scheduleChecks();
    return dialog.open;
  }
  let checksTimer;
  function scheduleChecks() { checksTimer ||= setTimeout(()=>{checksTimer=null;if(dialog.open && tab==='test') inputChecks()},120); }

  // Listen for what the panel sends. Playing keys is ignored.
  function startCapture(kind,label,seconds) {
    stopCapture(false);
    if (!inputName()) return note(linkState()==='receive' ? 'การรับจากคอมส่งมาแค่โน้ต ให้ต่อเปียโนกับเครื่องนี้โดยตรง' : 'เชื่อม MIDI และเลือกพอร์ตเปียโนก่อน','bad');
    capture = {kind,label,messages:[],timer:setTimeout(()=>stopCapture(true),seconds*1000)};
    note(kind==='button' ? 'กดปุ่ม '+label+' บนเปียโนตอนนี้ (รอ '+seconds+' วินาที)' : 'บนเปียโน: '+panelSteps(at(label))+' แล้วกด “เสร็จแล้ว”');
    draw();
  }
  function stopCapture(keep) {
    if (!capture) return;
    const c = capture; capture = null; clearTimeout(c.timer);
    if (keep && c.kind==='button') {
      const d = deviceName(); const got = c.messages.slice(-6);
      found = {...found,[d]:{...found[d],[c.label]:got.map(hex)}}; write('gp:piano-protocol:1',found);
      note(got.length ? c.label+' ส่ง '+c.messages.length+' ข้อความ · บันทึกแล้ว' : c.label+' ไม่ส่ง MIDI ออกมา · บันทึกแล้ว',got.length?'ok':'');
    } else if (keep) {
      const m = selection(c.messages);
      if (m.length && m.every(learnable)) {
        const d = deviceName(); learned = {...learned,[d]:{...learned[d],[c.label]:m}}; write('gp:piano-learned:1',learned);
        note('จำคำสั่งของ '+c.label+' แล้ว · กด “ส่งไปเปียโน” เพื่อตรวจ','ok');
      } else note('ไม่ได้รับคำสั่งเปลี่ยนเสียงหรือจังหวะจากเครื่อง · รายการนี้ต้องเลือกบนตัวเปียโน','bad');
    } else note();
    if (dialog.open) draw();
  }

  // ---- recorder ----
  function record(bytes) {
    if (!recording) return;
    const now = performance.now();
    if (recording.start==null) { if (decode(bytes).kind!=='note') return; recording.start=now; }
    recording.events.push({t:Math.round(now-recording.start),m:bytes});
    if (recording.events.length>=6000) { stopRecording(); note('อัดเต็ม 6,000 เหตุการณ์แล้ว บันทึกให้แล้ว'); }
    else if (dialog.open && tab==='rec') { const b=$('rec').querySelector('[data-live]'); if (b) b.textContent=noteCount(recording.events)+' โน้ต'; }
  }
  const noteCount = e => e.filter(x=>(x.m[0]&240)===0x90 && x.m[2]>0).length;
  function stopRecording() {
    const r = recording; recording=null;
    if (r?.events.length) {
      const end=r.events.at(-1).t, open=new Map();
      for (const {m} of r.events) { const on=(m[0]&240)===0x90 && m[2]>0, off=(m[0]&240)===0x80||((m[0]&240)===0x90&&!m[2]), id=(m[0]&15)+':'+m[1]; if(on)open.set(id,m); if(off)open.delete(id); }
      for (const m of open.values()) r.events.push({t:end+300,m:[0x80|(m[0]&15),m[1],0]});
      if (r.events.some(({m})=>(m[0]&240)===0xB0 && m[1]===64)) r.events.push({t:end+300,m:[0xB0,64,0]});
      takes = [{id:Date.now(),name:'เทค '+new Date().toLocaleString('th-TH',{dateStyle:'short',timeStyle:'short'}),length:end+300,events:r.events},...takes].slice(0,20);
      if (!write('gp:piano-takes:1',takes)) note('พื้นที่เก็บเต็ม เทคนี้จะหายเมื่อปิดเว็บ ให้ดาวน์โหลดเก็บไว้','bad');
    }
    if (dialog.open && tab==='rec') draw();
  }
  function stopTake() {
    if (!playing) return;
    playing.timers.forEach(clearTimeout); playing.stops.forEach(s=>s()); playing=null;
    if (dialog.open && tab==='rec') draw();
  }
  function playTake(t) {
    stopTake(); unlockAudio();
    const p = playing = {id:t.id,timers:[],stops:new Map()}; let down=false; const tail=[];
    const viaPiano = state.speaker && cap('note') && output;
    for (const {t:when,m} of t.events) p.timers.push(setTimeout(()=>{
      const type=m[0]&240, id=(m[0]&15)+':'+m[1];
      if (type===0xB0) { if (m[1]===64) { down=m[2]>=64; if(!down) tail.splice(0).forEach(s=>s()); } return; }
      const old=p.stops.get(id); if (old) { p.stops.delete(id); down ? tail.push(old) : old(); }
      if (type===0x90 && m[2]>0) p.stops.set(id,(viaPiano && speak(m[1],m[2])) || sound(m[1],m[2]));
    },when));
    p.timers.push(setTimeout(()=>{tail.forEach(s=>s());stopTake()},t.length+400));
    const base=p.stops; p.stops={get:k=>base.get(k),set:(k,v)=>base.set(k,v),delete:k=>base.delete(k),forEach:f=>{base.forEach(f);tail.splice(0).forEach(f)}};
    draw();
  }
  async function exportTake(t) {
    const file = new File([midiFile(t.events)],'piano-'+t.id+'.mid',{type:'audio/midi'});
    if (navigator.canShare?.({files:[file]}) && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({files:[file]}); return; } catch (e) { if (e.name==='AbortError') return; }
    }
    const a=document.createElement('a'); a.href=URL.createObjectURL(file); a.download=file.name; a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  }

  // ---- actions ----
  async function setTone(index) {
    state.tone=(index+1000)%1000; store();
    const x=items.find(x=>x.type==='tone'&&x.index===state.tone), m=commandsFor(x);
    if (m) { if (await send(m)) note('ส่ง '+x.id+' แล้ว'+(cap('toneKeys')===false && !learnedFor(x.id)?' · มีผลกับโน้ตที่แอปเล่นเท่านั้น':''),'ok'); }
    else if (x) note((output ? (state.tone>127 && cap('tone') ? 'ยังไม่รู้คำสั่งของเสียงนี้':'ยังไม่ผ่านการทดสอบเปลี่ยนเสียง') : 'ยังไม่ได้ต่อเปียโน')+' · '+panelSteps(x));
    draw();
  }
  async function setRhythm(index) {
    state.rhythm=(index+1000)%1000; store();
    const x=items.find(x=>x.type==='rhythm'&&x.index===state.rhythm);
    if (x) drums.style(styleOf(x.name));
    const m=x && learnedFor(x.id);
    if (m && output) { if (await send(m)) note('ส่ง '+x.id+' แล้ว','ok'); } else note(x ? 'กลองในแอปใช้แนว '+styles[styleOf(x.name)].label+' · จังหวะจริงของเครื่อง: '+panelSteps(x):'');
    draw();
  }
  function toggleDrums() {
    if (drums.playing) drums.stop();
    else { unlockAudio(); drums.start(styleOf(items.find(x=>x.type==='rhythm'&&x.index===state.rhythm)?.name || ''),state.tempo); }
    draw();
  }
  async function applyPreset(p) {
    state.tone=Math.round(clamp(p.tone,0,999,0)); state.rhythm=Math.round(clamp(p.rhythm,0,999,0));
    state.tempo=clamp(p.tempo,30,300,90); state.volume=clamp(p.volume,0,16,13); state.layer=['strings','octave'].includes(p.layer)?p.layer:'none';
    clearLayers(); store(); setSpeed(state.tempo);
    const tone=items.find(x=>x.type==='tone'&&x.index===state.tone), rhythm=items.find(x=>x.type==='rhythm'&&x.index===state.rhythm);
    drums.tempo(state.tempo); if (rhythm) drums.style(styleOf(rhythm.name));
    const done=['ความเร็ว '+state.tempo], hand=[], m=commandsFor(tone), r=rhythm && output && learnedFor(rhythm.id);
    if (m && await send(m)) done.push(tone.id); else if (tone) hand.push(panelSteps(tone));
    if (cap('volume') && output && await send([volumeMessage(state.volume)])) done.push('ความดัง '+state.volume); else hand.push('ปรับ Volume เป็น '+state.volume);
    if (r && await send(r)) done.push(rhythm.id); else if (rhythm && p.useRhythm) hand.push(panelSteps(rhythm));
    return {done,hand};
  }
  const presetNote = ({done,hand}) => note('ตั้งแล้ว: '+done.join(' · ')+(hand.length?'\nทำเองบนเครื่อง: '+hand.join(' / '):''),hand.length?'':'ok');
  async function runTest(id) {
    if (busy) return;
    if (!output) return note('เชื่อม MIDI และเลือกพอร์ตขาออกก่อน','bad');
    busy=id; note('กำลังส่ง…'); draw();
    const on=(n,v=90)=>send([[0x90,n,v]]), off=n=>send([[0x80,n,0]]);
    const play=async(n,ms,v)=>{ if(!await on(n,v)) throw Error('send'); await wait(ms); await off(n); await wait(250); };
    const plain=[[0xB0,0,0],[0xB0,32,0],[0xC0,0]];
    try {
      if (id==='note') for (const n of [60,64,67]) await play(n,350);
      if (id==='tone') { await send(plain); await play(60,800); await send([[0xC0,19]]); await play(60,1100); await send([[0xC0,0]]); }
      if (id==='toneKeys') await send([[0xB0,0,0],[0xB0,32,0],[0xC0,19]]);
      if (id==='volume') { await send([[0xB0,7,25]]); await play(60,800); await send([[0xB0,7,120]]); await play(60,800); await send([volumeMessage(state.volume)]); }
      if (id==='sustain') { await play(60,250); await wait(500); await send([[0xB0,64,127]]); await play(60,250); await wait(1800); await send([[0xB0,64,0]]); }
      if (id==='msb'||id==='lsb') { await send(plain); await play(60,900); await send(toneMessages(129,id)); await play(60,1300); await send(plain); }
      if (busy!==id) return;
      busy='ask:'+id; note(); draw();
    } catch { busy=''; draw(); }
  }
  async function answer(id,yes) {
    busy=''; setCap(id,yes);
    if (yes && id==='msb') setCap('lsb',false);
    if (yes && id==='lsb') setCap('msb',false);
    if (id==='toneKeys') await send([[0xC0,0]]);
    note(yes?'บันทึกว่าใช้ได้ · เปิดปุ่มนี้ในหน้าควบคุมแล้ว':'บันทึกว่าใช้ไม่ได้ · แอปจะไม่ส่งคำสั่งนี้',yes?'ok':'');
    draw();
  }

  // ---- drawing ----
  function head() {
    const a=access(), role=linkState();
    $('link').innerHTML = a ? `<span class="${output?'on':''}">${output?'ส่งไปที่ '+esc(output.name||'MIDI'):outputs.length?'เลือกพอร์ตขาออก':'รับได้อย่างเดียว · ไม่พบพอร์ตขาออก'}</span>
        <select data-change="output" aria-label="พอร์ตขาออก"><option value="">ไม่ส่งคำสั่ง</option>${outputs.map((p,i)=>`<option value="${i}" ${p===output?'selected':''}>${esc(p.name||'Output '+(i+1))}</option>`).join('')}</select>`
      : role==='receive' ? '<span>รับโน้ตจากคอมอยู่ · การสั่งเครื่องต้องทำบนคอม</span>'
      : '<span>ยังไม่ได้ต่อเปียโน · คลัง กลอง และพรีเซ็ตใช้ได้เลย</span><button class="btn pri" data-do="connect">เชื่อม MIDI</button>';
  }
  const gate = (id,label) => cap(id) ? '' : `<button class="pc-gate" data-tab="test">${cap(id)===false?'เครื่องนี้ไม่รับคำสั่ง'+label:'ทดสอบก่อนใช้'+label} ›</button>`;
  function drawPlay() {
    const r=items.find(x=>x.type==='rhythm'&&x.index===state.rhythm), style=styles[styleOf(r?.name||'')], canTone=!!commandsFor(items.find(x=>x.type==='tone'&&x.index===state.tone));
    $('play').innerHTML = `
      <div class="pc-lcd"><b>${esc(name('tone'))}</b><b>${esc(name('rhythm'))}</b><small>♩ ${state.tempo} · VOL ${state.volume} · ${canTone?'ส่งเสียงนี้ได้':'เลือกเสียงบนเครื่อง'}</small></div>
      <div class="pc-box"><h3>เสียง</h3>
        <div class="pc-step"><button data-do="tone-" aria-label="เสียงก่อนหน้า">−</button><button data-do="pick-tone">เลือกจากคลัง</button><button data-do="tone+" aria-label="เสียงถัดไป">+</button></div>
        <div class="pc-chips">${quick.map(([i,t])=>`<button data-tone="${i}" aria-pressed="${state.tone===i}">${t}</button>`).join('')}</div>
        ${output && !cap('tone') && !cap('toneKeys') ? gate('tone','เปลี่ยนเสียง'):''}
      </div>
      <div class="pc-box"><h3>เปียโน</h3>
        <label class="pc-range">ความดัง <input type="range" min="0" max="16" value="${state.volume}" data-input="volume" ${output&&cap('volume')?'':'disabled'}><output>${state.volume}</output></label>
        ${output?gate('volume','ปรับความดัง'):''}
        <div class="pc-line"><button data-do="sustain" aria-pressed="${state.sustain}" ${output&&cap('sustain')?'':'disabled'}>Sustain ค้าง</button><button data-do="quiet" ${output?'':'disabled'}>หยุดทุกเสียง</button></div>
        ${output?gate('sustain',' Sustain'):''}
        <label class="pc-check"><input type="checkbox" data-change="speaker" ${state.speaker?'checked':''} ${output&&cap('note')?'':'disabled'}> เล่นตัวอย่างและเทคที่อัดผ่านลำโพงเปียโน</label>
      </div>
      <div class="pc-box"><h3>จังหวะ · กลองในแอป</h3>
        <div class="pc-step"><button data-do="rhythm-" aria-label="จังหวะก่อนหน้า">−</button><button data-do="drums" class="${drums.playing?'stop':'go'}">${drums.playing?'■ หยุด':'▶ เริ่ม'} · ${style.label}</button><button data-do="rhythm+" aria-label="จังหวะถัดไป">+</button></div>
        <button class="pc-gate" data-do="pick-rhythm">เลือกจาก 1,000 จังหวะ ›</button>
        <label class="pc-range">ความเร็ว <input type="range" min="30" max="300" value="${state.tempo}" data-input="tempo"><output>${state.tempo}</output></label>
        <label class="pc-range">เสียงกลอง <input type="range" min="0" max="100" value="${state.drums}" data-input="drums"><output>${state.drums}</output></label>
        <p>กลองชุดนี้แอปสร้างเองตามแนวเพลง ไม่ใช่จังหวะในตัวเครื่อง</p>
      </div>
      <div class="pc-box"><h3>ซ้อนเสียงจากแอป</h3>
        <div class="pc-chips">${[['none','ปิด'],['strings','เครื่องสาย'],['octave','คู่แปด']].map(([v,t])=>`<button data-layer="${v}" aria-pressed="${state.layer===v}">${t}</button>`).join('')}</div>
        <p>ดังจากมือถือหรือคอมเมื่อกดคีย์เปียโนที่ต่อ MIDI</p>
      </div>
      <details class="pc-box"><summary>ฟังก์ชันที่ตั้งบนตัวเครื่อง</summary><dl>${panelGuide.map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></details>`;
  }
  function drawLib() {
    if (!$('lib').firstChild) $('lib').innerHTML = `
      <input type="search" data-input="query" aria-label="ค้นหาในคลัง" placeholder="ค้นชื่อหรือเลข เช่น T048, bossa, เปียโน">
      <div class="pc-chips" id="pc-types"></div><select data-change="cat" aria-label="หมวด"></select><small id="pc-count"></small><div id="pc-items"></div>`;
    const types=[['tone','เสียง'],['rhythm','จังหวะ'],['song','เพลงเดโม']];
    $('types').innerHTML=types.map(([v,t])=>`<button data-type="${v}" aria-pressed="${filter.type===v}">${t}</button>`).join('');
    $('lib').querySelector('select').innerHTML='<option value="">ทุกหมวด</option>'+categories(items,filter.type).map(c=>`<option ${c===filter.cat?'selected':''}>${esc(c)}</option>`).join('');
    const list=search(items,filter);
    $('count').textContent=items.length?list.length.toLocaleString('th-TH')+' รายการ จากคู่มือ 888-SG':'';
    $('items').innerHTML = !items.length ? `<p>${dbError?'เปิดคลังไม่ได้ <button data-do="reload">ลองใหม่</button>':'กำลังเปิดคลัง…'}</p>` : list.slice(0,shown).map(x=>{
      const open=selected===x.id, on=x.type!=='song' && state[x.type]===x.index, m=open&&commandsFor(x);
      return `<div class="pc-item ${on?'on':''}"><button data-item="${x.id}" aria-expanded="${open}"><b>${x.id}</b><span>${esc(x.name)}<small>${esc(x.cat)}${learnedFor(x.id)?' · จำคำสั่งแล้ว':''}</small></span></button>
        ${open?`<div class="pc-open"><p>บนเครื่อง: ${panelSteps(x)}</p><div class="pc-line">
          ${x.type==='song'?'':`<button data-use="${x.id}">${m?'ส่งไปเปียโน':x.type==='rhythm'?'ใช้กับกลองในแอป':'ตั้งเป็นเสียงที่ใช้'}</button>
          ${capture?.label===x.id?'<button data-do="captured">เสร็จแล้ว</button>':`<button data-learn="${x.id}">จับคำสั่งจากเครื่อง</button>`}`}</div></div>`:''}</div>`;
    }).join('')+(list.length>shown?`<button class="btn pc-more" data-do="more">แสดงเพิ่ม (${(list.length-shown).toLocaleString('th-TH')})</button>`:'')+(list.length?'':'<p>ไม่พบรายการนี้</p>');
  }
  function drawPreset() {
    const l=lesson();
    $('preset').innerHTML=`<div class="pc-box"><h3>บันทึกค่าปัจจุบัน</h3>
      <p>${esc(name('tone'))}<br>${esc(name('rhythm'))}<br>♩ ${state.tempo} · ความดัง ${state.volume} · ซ้อนเสียง ${({none:'ปิด',strings:'เครื่องสาย',octave:'คู่แปด'})[state.layer]}</p>
      <input type="text" id="pc-name" maxlength="60" aria-label="ชื่อพรีเซ็ต" placeholder="ชื่อพรีเซ็ต" value="${esc(l.id==='free'?'':l.title)}">
      ${l.id==='free'?'':`<label class="pc-check"><input type="checkbox" id="pc-bind" checked> ใช้อัตโนมัติเมื่อเปิด “${esc(l.title)}”</label>`}
      <label class="pc-check"><input type="checkbox" id="pc-userhythm"> เพลงนี้ใช้จังหวะประกอบ</label>
      <button class="btn pri" data-do="save-preset">บันทึก</button></div>
      ${presets.map(p=>`<div class="pc-item"><div class="pc-open"><b>${esc(p.name)}</b><small>T${String(p.tone).padStart(3,'0')} · R${String(p.rhythm).padStart(3,'0')} · ♩ ${esc(p.tempo)} · ความดัง ${esc(p.volume)}${p.lesson?' · เปิดเองกับเพลงนี้':''}</small>
        <div class="pc-line"><button data-preset="${p.id}">เรียกใช้</button><button data-drop-preset="${p.id}">ลบ</button></div></div></div>`).join('')||'<p>ยังไม่มีพรีเซ็ต</p>'}`;
  }
  function drawRec() {
    $('rec').innerHTML=`<div class="pc-box"><h3>อัดการเล่น</h3><p>เริ่มนับเวลาเมื่อกดโน้ตแรก เก็บแรงกดและแป้นเหยียบด้วย · ปิดหน้านี้แล้วเล่นบทเรียนต่อได้ เครื่องยังอัดอยู่</p>
      <button class="btn ${recording?'stop':'pri'}" data-do="record">${recording?'■ หยุดและบันทึก':'● เริ่มอัด'}</button> <span data-live>${recording?noteCount(recording.events)+' โน้ต':''}</span></div>
      ${takes.map(t=>`<div class="pc-item"><div class="pc-open"><b>${esc(t.name)}</b><small>${noteCount(t.events)} โน้ต · ${Math.round(t.length/1000)} วินาที</small>
        <div class="pc-line"><button data-play="${t.id}">${playing?.id===t.id?'■ หยุด':'▶ ฟัง'}</button><button data-export="${t.id}">ไฟล์ .mid</button><button data-drop="${t.id}">ลบ</button></div></div></div>`).join('')||'<p>ยังไม่มีเทค</p>'}`;
  }
  const mark = v => v===true||typeof v==='string'?'<i class="yes">ใช้ได้</i>':v===false?'<i class="no">ไม่ได้</i>':'<i>ยังไม่ทดสอบ</i>';
  function inputChecks() {
    const box=$('checks'); if(!box) return;
    const last=velocities.at(-1);
    box.innerHTML=[['rx','รับโน้ตจากเปียโน','กดคีย์ใดก็ได้'],['velocity','แรงกดหนักเบา','กดเบาแล้วกดแรง'+(last?' · ล่าสุด '+last:'')],['pedal','แป้นเหยียบ','เหยียบแป้น Sustain แล้วปล่อย']]
      .map(([id,t,d])=>`<div class="pc-test"><span><b>${t}</b><small>${d}</small></span>${mark(cap(id))}</div>`).join('')+
      (cap('velocity')===false?'<p>แรงกดเท่ากันหมด: กด MENU 1 ครั้ง (tou) แล้วกด + เพื่อเปิด</p>':'');
  }
  function drawLog() {
    const box=$('log'); if(!box) return;
    box.textContent=log.map(x=>(x.way==='RX'?'← ':'→ ')+x.hex.padEnd(9)+' '+x.text).join('\n') || 'ยังไม่มีข้อความ ลองกดคีย์บนเปียโน';
    $('noise').textContent=noise?'ซ่อนสัญญาณนาฬิกา/เชื่อมต่อ '+noise.toLocaleString('th-TH')+' ข้อความ':'';
  }
  function drawTest() {
    const asking=busy.startsWith('ask:')?busy.slice(4):'', d=found[deviceName()]||{};
    $('test').innerHTML=`<div class="pc-box"><h3>1. ขาเข้า</h3><div id="pc-checks"></div></div>
      <div class="pc-box"><h3>2. สั่งเครื่องจากแอป</h3><p>${output?'กดทดสอบแล้วฟังจากเปียโน แอปเปิดใช้เฉพาะข้อที่ตอบว่าได้':'ต้องเชื่อม MIDI และมีพอร์ตขาออกก่อน'}</p>
        ${tests.map(([id,t,desc,q])=>`<div class="pc-test"><span><b>${t}</b><small>${desc}</small></span>${mark(cap(id))}
          ${asking===id?`<div class="pc-ask"><b>${q}</b><div class="pc-line"><button data-yes="${id}">ใช่</button><button data-no="${id}">ไม่</button><button data-test="${id}">ฟังอีกครั้ง</button></div></div>`:`<button data-test="${id}" ${!output||busy?'disabled':''}>${busy===id?'กำลังส่ง…':'ทดสอบ'}</button>`}</div>`).join('')}</div>
      <div class="pc-box"><h3>3. ปุ่มบนเครื่องส่งอะไรออกมา</h3><p>แตะชื่อปุ่ม แล้วกดปุ่มนั้นบนเปียโนภายใน 8 วินาที</p>
        <div class="pc-chips">${panelButtons.map(b=>`<button data-panel="${esc(b)}" aria-pressed="${capture?.label===b}">${esc(b)}${d[b]?d[b].length?' ✓':' –':''}</button>`).join('')}</div>
        ${Object.keys(d).length?`<pre>${esc(Object.entries(d).map(([k,v])=>k.padEnd(13)+' '+(v.join(' | ')||'ไม่ส่ง MIDI')).join('\n'))}</pre>`:''}
        <label class="pc-check"><input type="checkbox" data-change="sysex" ${wantSysex||access()?.sysexEnabled?'checked':''}> อ่านข้อความเฉพาะรุ่น (SysEx) · จะเชื่อม MIDI ใหม่</label>
        <div class="pc-line"><button data-do="identity" ${output&&access()?.sysexEnabled?'':'disabled'}>ถามรหัสเครื่อง</button><button data-do="copy">คัดลอกรายงาน</button></div>${cap('identity')?'<p>รหัสเครื่อง: '+esc(cap('identity'))+'</p>':''}</div>
      <div class="pc-box"><h3>4. ข้อมูล MIDI สด</h3><div class="pc-line"><button data-do="pause" aria-pressed="${paused}">${paused?'ดูต่อ':'หยุดภาพ'}</button><button data-do="clear">ล้าง</button></div><pre id="pc-log"></pre><small id="pc-noise"></small></div>`;
    inputChecks(); drawLog();
  }
  const drawers={play:drawPlay,lib:drawLib,preset:drawPreset,rec:drawRec,test:drawTest};
  function draw() {
    for (const [id] of pages) $(id).hidden=id!==tab;
    dialog.querySelectorAll('nav [data-tab]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.tab===tab)));
    drawers[tab]();
  }
  function show(page) { tab=page; note(); draw(); dialog.scrollTop=0; }
  async function load() {
    dbError=false;
    try { items=await loadCatalogue(); } catch { dbError=true; }
    if (dialog.open) draw();
  }
  const report = () => ['KAWES 888-SG',deviceName()||'ไม่ได้ต่อ',JSON.stringify(caps[deviceName()]||{}),
    ...Object.entries(found[deviceName()]||{}).map(([k,v])=>k+': '+(v.join(' | ')||'ไม่ส่ง MIDI')),'--- log ---',...log.map(x=>x.way+' '+x.hex+' '+x.text)].join('\n');

  const actions = {
    close:()=>dialog.close(), connect:()=>connect(), 'tone-':()=>setTone(state.tone-1), 'tone+':()=>setTone(state.tone+1),
    'rhythm-':()=>setRhythm(state.rhythm-1), 'rhythm+':()=>setRhythm(state.rhythm+1), drums:toggleDrums,
    'pick-tone':()=>{filter={type:'tone',cat:'',query:''};openLib()}, 'pick-rhythm':()=>{filter={type:'rhythm',cat:'',query:''};openLib()},
    sustain:async()=>{ if(await send([[0xB0,64,state.sustain?0:127]])) state.sustain=!state.sustain; draw(); },
    quiet:()=>{used=true;quiet();stopTake();draw()}, more:()=>{shown+=pageSize;drawLib()}, reload:load, captured:()=>stopCapture(true),
    record:()=>{ if(recording) stopRecording(); else {stopTake();recording={start:null,events:[]}} draw(); },
    pause:()=>{paused=!paused;draw()}, clear:()=>{log=[];noise=0;drawLog()}, identity:async()=>{ if(await send([identityRequest])) note('ส่งคำถามแล้ว ถ้าเครื่องรองรับ รหัสจะขึ้นในไม่กี่วินาที'); },
    copy:async()=>{ try{await navigator.clipboard.writeText(report());note('คัดลอกแล้ว วางส่งมาให้ดูได้เลย','ok')}catch{note('คัดลอกไม่ได้ในเบราว์เซอร์นี้','bad')} },
    'save-preset':()=>{
      const l=lesson(), title=$('name').value.trim() || l.title || 'พรีเซ็ต', bound=$('bind')?.checked ? l.id : null;
      const p={id:Date.now(),name:title.slice(0,60),tone:state.tone,rhythm:state.rhythm,tempo:state.tempo,volume:state.volume,layer:state.layer,lesson:bound,useRhythm:$('userhythm').checked};
      presets=[p,...presets.map(x=>bound&&x.lesson===bound?{...x,lesson:null}:x)].slice(0,100);
      write('gp:piano-presets:1',presets) ? note('บันทึกแล้ว','ok') : note('พื้นที่เก็บเต็ม บันทึกไม่ได้','bad'); draw();
    }
  };
  function openLib() { shown=pageSize; selected=null; show('lib'); const q=$('lib').querySelector('input'); q.value=''; }
  dialog.onclick = async e => {
    const b=e.target.closest('button'); if (!b || b.disabled) return;
    const d=b.dataset;
    if (d.do) return actions[d.do]?.();
    if (d.tab) return show(d.tab);
    if (d.tone) return setTone(Number(d.tone));
    if (d.layer) { clearLayers(); state.layer=d.layer; if(d.layer!=='none') unlockAudio(); store(); return draw(); }
    if (d.type) { filter={...filter,type:d.type,cat:''}; shown=pageSize; selected=null; return drawLib(); }
    if (d.item) { if(capture?.label!==d.item) stopCapture(false); selected=selected===d.item?null:d.item; return drawLib(); }
    if (d.use) { const x=at(d.use); return x.type==='tone'?setTone(x.index):setRhythm(x.index); }
    if (d.learn) return startCapture('item',d.learn,60);
    if (d.panel) return startCapture('button',d.panel,8);
    if (d.test) { if (busy.startsWith('ask:')) busy=''; return runTest(d.test); }
    if (d.yes) return answer(d.yes,true);
    if (d.no) return answer(d.no,false);
    if (d.preset) { const p=presets.find(p=>String(p.id)===d.preset); if(p) presetNote(await applyPreset(p)); return; }
    if (d.dropPreset) { presets=presets.filter(p=>String(p.id)!==d.dropPreset); write('gp:piano-presets:1',presets); return draw(); }
    const take=takes.find(t=>String(t.id)===(d.play||d.export||d.drop)); if (!take) return;
    if (d.play) playing?.id===take.id ? stopTake() : playTake(take);
    if (d.export) exportTake(take);
    if (d.drop) { if(playing?.id===take.id) stopTake(); takes=takes.filter(t=>t!==take); write('gp:piano-takes:1',takes); draw(); }
  };
  let volumeTimer;
  dialog.oninput = e => {
    const k=e.target.dataset.input; if(!k) return;
    if (k==='query') { filter.query=e.target.value; shown=pageSize; selected=null; const s=drawLib(); return s; }
    state[k]=Number(e.target.value); e.target.nextElementSibling.textContent=state[k];
    if (k==='tempo') drums.tempo(state.tempo);
    if (k==='drums') drums.volume(state.drums/100);
    if (k==='volume') { clearTimeout(volumeTimer); volumeTimer=setTimeout(()=>send([volumeMessage(state.volume)]),40); }
    store();
  };
  dialog.onchange = e => {
    const k=e.target.dataset.change;
    if (k==='output') {
      quiet(); const p=outputs[Number(e.target.value)];
      wanted = e.target.value==='' ? {id:'-',name:'\u0000'} : {id:p.id,name:p.name}; write('gp:piano-output:1',wanted); refresh();
    }
    if (k==='cat') { filter.cat=e.target.value; shown=pageSize; drawLib(); }
    if (k==='speaker') { state.speaker=e.target.checked; store(); }
    if (k==='sysex') { wantSysex=e.target.checked; if (access()) reconnect(); }
    if (k && e.target.dataset.input==null && k!=='output' && k!=='cat') return;
  };
  dialog.onclose = () => { stopCapture(false); if (busy) { busy=''; quiet(); } clearLayers(); onClose(); };
  load();
  return {
    receive, refresh, speak:(n,v)=>state.speaker ? speak(n,v) : null,
    get open(){return dialog.open}, get sysex(){return wantSysex},
    show(page='play') { onOpen(); if(!dialog.open) dialog.showModal(); head(); show(page); },
    connection() { if(dialog.open){head();draw()} },
    stopDrums() { if(drums.playing){drums.stop(); if(dialog.open) draw()} },
    // Called before the port goes away or the page is hidden.
    release() { stopCapture(false); stopTake(); drums.stop(); if(busy) busy=''; clearLayers(); quiet(); },
    hide() { stopRecording(); if(dialog.open) dialog.close(); },
    touch(n,velocity,down) { record(down?[0x90,n,velocity]:[0x80,n,0]); },
    async lesson(id) {
      const p=presets.find(p=>p.lesson===id); if(!p) return null;
      return {name:p.name,...await applyPreset(p)};
    }
  };
}
