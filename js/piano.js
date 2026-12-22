import { unlockAudio, getCtx, mic } from './audio.js';
import { noteName, midiToFreq } from './music.js';
import * as progress from './progress.js';
import { lessons, Practice, melody, white, step, solfege, pitchGate, midiEvent, chordName } from './piano-core.js';

const names = notes => notes.map(n => noteName(n).replace('#','♯')).join(' · ');
const describe = n => solfege[white(n) || white(n-1)] + (white(n) ? '' : '♯');
const chordLabels = ['C', 'Am', 'F', 'G', 'C'];

// A short hammer attack with a decaying overtone. No remote sample bank.
function sound(note, velocity = 88) {
  const c = getCtx(), t = c.currentTime;
  const amp = c.createGain(), f = midiToFreq(note);
  amp.connect(c.destination);
  amp.gain.setValueAtTime(0, t);
  amp.gain.linearRampToValueAtTime(0.13 * velocity/127, t + 0.007);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + 5);
  const voices = [];
  for (const [ratio, strength, decay] of [[1,1,8],[2.001,0.38,1.7],[3.003,0.16,0.6],[4.01,0.07,0.2]]) {
    if (ratio*f >= c.sampleRate/2) continue;
    const osc = c.createOscillator(), g = c.createGain();
    osc.frequency.value = f*ratio;
    g.gain.setValueAtTime(strength,t);
    g.gain.exponentialRampToValueAtTime(0.0001,t+decay);
    osc.connect(g).connect(amp);
    osc.start(t); osc.stop(t+Math.min(decay,5));
    voices.push(osc);
  }
  return () => {
    const now = c.currentTime;
    if (now-t >= 5 || c.state === 'closed') return;
    const level = amp.gain.value;
    amp.gain.cancelScheduledValues(now);
    amp.gain.setValueAtTime(level, now);
    amp.gain.setTargetAtTime(0,now,0.028);
    voices.forEach(o => o.stop(now+0.16));
  };
}

// A pitch guide, not rhythmic notation. Draw the clefs as paths so that
// platforms without a musical font still show the same reference pitch.
function guide(steps, index, width, chords) {
  const count = Math.min(10, Math.max(3, Math.floor((width-40)/54)));
  const upcoming = steps.slice(index, index+count);
  if (!upcoming.length) return '';
  const bass = Math.max(...steps.flatMap(s=>s.notes)) <= 60;
  const bottom = step(bass ? 43 : 64), w = 44+count*54;
  const y = pos => 68-pos*4;
  // Leave space for ledger lines even when a phrase spans several octaves.
  const low = Math.max(0, ...upcoming.flatMap(s=>s.notes.map(n=>y(step(n)-bottom)-78)));
  const high = Math.max(0, ...upcoming.flatMap(s=>s.notes.map(n=>10-y(step(n)-bottom))));
  const parts = [];
  for (let i=0; i<=8; i+=2) parts.push(`<path d="M0 ${y(i)}H${w}" stroke="#c9ae89" opacity=".42"/>`);
  parts.push(bass ?
    '<path fill="currentColor" d="M9 66Q34 50 21 40Q12 36 10 45Q15 40 17 46Q17 52 10 49C2 38 23 29 28 43Q33 58 9 66"/><circle cx="34" cy="40" r="2"/><circle cx="34" cy="48" r="2"/>' :
    '<path d="M19 65C8 58 23 46 30 56C39 71 12 79 8 61C4 47 32 35 21 18C8 29 27 64 25 80C24 90 11 86 14 80" fill="none" stroke="currentColor" stroke-width="3.1" stroke-linecap="round"/><circle cx="16" cy="80" r="3.5" fill="currentColor"/>');
  upcoming.forEach(({notes}, i) => {
    const x = 71+i*54;
    const pos = notes.map(n=>step(n)-bottom);
    const color = i ? '#f4e5ce' : '#ffcf78';
    parts.push(`<g fill="${color}" stroke="${color}">`);
    if (!i) parts.push(`<rect x="${x-24}" y="${1-high}" width="48" height="${103+low+high}" fill-opacity=".12" stroke-opacity=".35" rx="10"/>`);
    for (let k=-2;k>=Math.min(...pos);k-=2) parts.push(`<path d="M${x-10} ${y(k)}h20"/>`);
    for (let k=10;k<=Math.max(...pos);k+=2) parts.push(`<path d="M${x-10} ${y(k)}h20"/>`);
    notes.forEach((n,j)=>{
      const cy = y(pos[j]);
      parts.push(`<ellipse cx="${x}" cy="${cy}" rx="5.7" ry="3.8" transform="rotate(-20 ${x} ${cy})"/>`);
      if (!white(n)) parts.push(`<text x="${x-17}" y="${cy+5}" stroke="none" font-size="16">♯</text>`);
    });
    const label = chords ? chordLabels[index+i] : names(notes).replace(' · ','/');
    parts.push(`<text x="${x}" y="${98+low}" stroke="none" text-anchor="middle" font-size="${notes.length>1 && !chords ? 12 : 14}" font-weight="650">${label}</text></g>`);
  });
  return `<svg viewBox="0 ${-high} ${w} ${106+high+low}" width="${w}" aria-hidden="true">${parts.join('')}</svg>`;
}

export function initPiano({beginMic, cancelMicStart, keepAwake}) {
  const el = id => document.getElementById('p-'+id);
  const picker = el('lesson'), viewport = el('viewport'), keyboard = el('keys');
  const keys = new Map(), held = new Map(), sustained = new Map(), pedals = new Set();
  let lesson = lessons[0], run = new Practice(lesson.steps), active = false;
  let lastActivity = -Infinity, loadTicket = 0, library = [];
  let demo = null, unsub = null, askingMic = false, micTimer, micTicket = 0;
  const supported = !!navigator.requestMIDIAccess && window.isSecureContext;
  const standby = supported ? 'แตะคีย์บนจอ หรือเชื่อมเปียโนผ่าน USB MIDI' : 'เบราว์เซอร์นี้ใช้ Web MIDI ไม่ได้ ลองใช้ไมค์หรือแตะคีย์บนจอ';
  el('source').textContent = standby;
  el('midi').disabled = !supported;
  const group = (name, items) => {
    const g = document.createElement('optgroup');
    g.label = name;
    items.forEach(e => g.append(new Option(e.title,e.id || e.key)));
    picker.append(g);
  };
  group('แบบฝึกหัด', lessons);
  function setLibrary(entries) {
    library = entries;
    while (picker.children.length > 1) picker.lastChild.remove();
    group('เพลงไทย', entries.filter(e => e.category === 'thai'));
    group('ทำนองคลาสสิก', entries.filter(e => e.category !== 'thai'));
    picker.value = lesson.id;
  }
  const target = () => demo ? lesson.steps[demo.index] : run.current;
  const free = () => lesson.id === 'free';
  const poly = () => lesson.steps[0]?.notes.length > 1;
  const pressed = () => [...new Set([...held.values()].map(v=>v.note))].sort((a,b)=>a-b);
  const bestKey = () => 'piano:'+lesson.id;
  // One playable keyboard. In detail view a second, fixed overview is a
  // range picker only, so exploring the keyboard never counts as a mistake.
  const overview = el('map'), frame = el('window'), detail = el('detail');
  const miniKeys = new Map(), whiteNotes = [];
  let enlarged = matchMedia('(max-width: 980px)').matches;
  try {
    const saved = localStorage.getItem('gp:piano-detail');
    if (saved === 'on' || saved === 'off') enlarged = saved === 'on';
  } catch {}
  function placeKeyboard() {
    overview.hidden = detail.hidden = el('map-tip').hidden = !enlarged;
    (enlarged ? detail : el('board')).append(viewport);
    el('zoom').setAttribute('aria-pressed', String(enlarged));
    el('zoom').textContent = enlarged ? 'เต็มแผงเท่านั้น' : 'ขยายคีย์';
  }
  function focusOverview(index) {
    const i = Math.min(51,Math.max(0, index));
    centerOn(whiteNotes[i]);
    range();
  }
  function seek(e) {
    const rect = overview.getBoundingClientRect();
    focusOverview(Math.floor(52*(e.clientX-rect.left)/rect.width));
  }
  overview.onpointerdown = e => {
    if (e.button !== 0) return;
    overview.setPointerCapture(e.pointerId);
    seek(e);
  };
  overview.onpointermove = e => {
    if (overview.hasPointerCapture(e.pointerId)) seek(e);
  };
  overview.onkeydown = e => {
    const current = Number(overview.getAttribute('aria-valuenow'))-1;
    const next = {Home:0,End:51,ArrowLeft:current-1,ArrowRight:current+1,
      ArrowUp:current+1,ArrowDown:current-1,PageUp:current+7,PageDown:current-7}[e.key];
    if (typeof next === 'number') { e.preventDefault(); focusOverview(next); }
  };
  el('zoom').onclick = () => {
    enlarged = !enlarged;
    try { localStorage.setItem('gp:piano-detail', enlarged ? 'on':'off'); } catch {}
    placeKeyboard();
    centerOn(target()?.notes[0] ?? pressed()[0] ?? 60);
    follow(target()?.notes || []);
    range();
  };
  function addOverviewKey(n, button) {
    const k = document.createElement('i');
    k.className = white(n) ? 'ivory' : 'ebony';
    k.style.left = button.style.left;
    k.dataset.pitch = n;
    k.setAttribute('aria-hidden','true');
    miniKeys.set(n,k);
    overview.append(k);
    if (!white(n)) return;
    if (n === 21 || n%12 === 0) {
      const label = document.createElement('span');
      label.textContent = noteName(n);
      label.style.left = (whiteNotes.length+0.5)*100/52+'%';
      if (n === 60) label.className = 'middle';
      el('octaves').append(label);
    }
    whiteNotes.push(n);
  }
  const keyWidth = () => keyboard.clientWidth / 52;
  const centerOn = n => { viewport.scrollLeft = keys.get(n).offsetLeft + keys.get(n).offsetWidth/2 - viewport.clientWidth/2; };
  function follow(notes, force=false) {
    if (!active || !enlarged || !notes.length || !viewport.clientWidth) return;
    const a = keys.get(notes[0]), b = keys.get(notes.at(-1));
    const left = a.offsetLeft, right = b.offsetLeft + b.offsetWidth;
    if (force || left < viewport.scrollLeft || right > viewport.scrollLeft + viewport.clientWidth) {
      viewport.scrollLeft = (left+right-viewport.clientWidth)/2;
    }
  }
  function range() {
    if (!enlarged || !keyboard.clientWidth) return;
    const width = viewport.clientWidth/keyboard.clientWidth;
    const start = Math.max(0,Math.min(1-width, viewport.scrollLeft/keyboard.clientWidth));
    frame.style.left = (start*100)+'%';
    frame.style.width = (width*100)+'%';
    const middle = Math.min(51,Math.floor((start+width/2)*52));
    const edge = Math.floor(width*26);
    overview.setAttribute('aria-valuemin',String(1+edge));
    overview.setAttribute('aria-valuemax',String(Math.floor(52-width*26)+1));
    overview.setAttribute('aria-valuenow',String(middle+1));
    overview.setAttribute('aria-valuetext',noteName(whiteNotes[middle]));
    const visible = [...keys].filter(([n,k]) => white(n) && k.offsetLeft+k.offsetWidth/2 >= viewport.scrollLeft &&
      k.offsetLeft+k.offsetWidth/2 <= viewport.scrollLeft+viewport.clientWidth);
    if (visible.length) el('range').textContent = noteName(visible[0][0])+' – '+noteName(visible.at(-1)[0]);
    el('prev').disabled = viewport.scrollLeft < 1;
    el('next').disabled = viewport.scrollLeft+viewport.clientWidth >= keyboard.clientWidth-1;
  }
  viewport.onscroll = range;
  el('prev').onclick = () => { viewport.scrollLeft -= 7*keyWidth(); };
  el('next').onclick = () => { viewport.scrollLeft += 7*keyWidth(); };
  el('center').onclick = () => centerOn(60);
  function paint() {
    const notes = pressed(), wanted = target()?.notes || [];
    for (const [n,k] of keys) {
      const wrong = notes.includes(n) && heldWrong(n);
      for (const item of [k,miniKeys.get(n)]) {
        item.classList.toggle('wanted', wanted.includes(n));
        item.classList.toggle('down', notes.includes(n));
        item.classList.toggle('wrong', wrong);
      }
    }
    const display = free() ? notes : wanted;
    el('lcd').textContent = chordName(display) || (display.length > 2 ? display.length+' KEY' : names(display)) || '88';
    if (display.length === 1) {
      const n = display[0], i = whiteNotes.indexOf(n);
      el('position').textContent = i === -1 ? 'ระหว่าง '+noteName(n-1)+'–'+noteName(n+1) : 'คีย์ขาวที่ '+(i+1);
    } else el('position').textContent = display.length ? 'กดพร้อมกัน '+display.length+' คีย์' : 'A0 – C8';
    if (free()) {
      el('goal').textContent = chordName(notes) || names(notes) || 'A0 – C8';
      el('hint').textContent = notes.length ? names(notes) : 'ลองกด C4 · E4 · G4 พร้อมกัน';
    }
  }
  function heldWrong(n) { return [...held.values()].some(v => v.note === n && v.wrong); }
  function drawGuide() {
    const box = el('staff');
    box.hidden = free() || !target();
    box.innerHTML = box.hidden ? '' : guide(lesson.steps, demo?.index ?? run.index, box.clientWidth, lesson.id==='chords');
  }
  function render(force=false) {
    const now = target(), index = demo?.index ?? run.index, total = lesson.steps.length;
    const best = progress.best(bestKey());
    el('caption').textContent = demo ? 'กำลังเล่นตัวอย่าง' : free() ? 'เล่นอิสระ' : now ? 'กดตามคีย์สีทอง' : 'จบบทฝึก';
    el('step').textContent = free() ? '88 คีย์' : Math.min(index+1,total)+' / '+total;
    el('best').textContent = free() ? 'A0 – C8' : best ? 'ดีที่สุด '+best.acc+'%' : 'ถูกครั้งแรก '+(run.index-run.misses);
    el('track').hidden = free();
    el('track').firstChild.style.width = (total ? index/total*100 : 0)+'%';
    el('goal').textContent = now ? names(now.notes) : run.score+'%';
    el('goal').classList.toggle('multi', now?.notes.length>1);
    if (now) {
      const n = now.notes[0];
      const label = describe(n)+(white(n) ? ' '+white(n) : '');
      el('goal').textContent += '  '+(chordName(now.notes) || (now.notes.length === 1 ? label : ''));
      if (now.finger) el('goal').textContent += '  ·  นิ้ว '+now.finger;
      follow(now.notes,force);
    }
    el('reset').hidden = el('demo').parentElement.hidden = free();
    el('mic').disabled = poly() || !!demo;
    el('demo').textContent = demo ? '■ หยุดฟัง' : '▶ ฟังตัวอย่าง';
    el('demo').disabled = !!unsub || askingMic;
    el('notes').textContent = lesson.info + (poly() ? ' · ไมค์ใช้ได้เฉพาะโน้ตเดี่ยว' : '');
    el('credit').textContent = lesson.credit || '';
    drawGuide();
    paint();
  }
  function hint(text, state='') {
    el('hint').textContent = text;
    el('hint').dataset.state = state;
  }
  function release(id) {
    const key = held.get(id);
    if (!key) return;
    held.delete(id);
    if (key.stop && pedals.has(key.channel)) sustained.set(id,key.stop);
    else key.stop?.();
    paint();
  }
  function clearKeys() {
    for (const key of held.values()) key.stop?.();
    for (const stop of sustained.values()) stop();
    held.clear(); sustained.clear(); pedals.clear();
    clearTimeout(micTimer);
    paint();
  }
  function press(id, note, velocity, channel) {
    if (!active || demo || document.hidden) return;
    if (held.has(id)) release(id);
    sustained.get(id)?.(); sustained.delete(id);
    const playSound = id !== 'mic' && !unsub && !askingMic && (channel == null || el('monitor').checked);
    if (playSound && held.size >= 24) release(held.keys().next().value);
    const key = {note, channel, stop:playSound ? sound(note,velocity) : null};
    held.set(id,key);
    const result = run.play(note,pressed());
    key.wrong = result === 'miss';
    lastActivity = performance.now();
    el('played').textContent = names(pressed()) + (channel != null && !poly() ? ' · แรง '+velocity : '');
    if (result === 'done') {
      progress.record(bestKey(),run.score);
      hint('ถูกครั้งแรก '+(run.index-run.misses)+' จาก '+run.index+' ขั้น','ok');
      render();
    } else if (result === 'hit') {
      hint('ถูกแล้ว ✓','ok');
      render();
    } else {
      if (result === 'partial') hint('กดค้างแล้วเติมเสียงที่เหลือ');
      if (result === 'miss') hint(poly() ? 'ปล่อยคีย์ที่เกินแล้วลองอีกครั้ง' : 'ลองกด '+names(run.current.notes)+' อีกครั้ง','bad');
      if (free() || !target()) follow([note]);
      paint();
    }
  }
  let whites = 0;
  for (let n=21; n<=108; n++) {
    const k = document.createElement('button'), degree = white(n);
    k.dataset.note = n;
    k.setAttribute('aria-label',names([n])+' '+describe(n));
    k.className = degree ? 'ivory' : 'ebony';
    k.style.left = (whites-(degree ? 0 : 0.31))*100/52+'%';
    if (degree) {
      whites++;
      k.innerHTML = '<span>'+degree+'</span><b>'+noteName(n)+'</b>';
    }
    if (n===60) k.classList.add('middle');
    k.onpointerdown = e => {
      if (e.button !== 0 || demo) return;
      k.setPointerCapture(e.pointerId);
      if (!unsub) unlockAudio();
      press('touch'+e.pointerId,n);
    };
    k.onlostpointercapture = k.onpointerup = k.onpointercancel = e => release('touch'+e.pointerId);
    k.onclick = e => {
      if (e.detail || demo) return;
      if (!unsub) unlockAudio();
      const id = Symbol();
      press(id,n); setTimeout(()=>release(id),320);
    };
    keys.set(n,k);
    keyboard.append(k);
    addOverviewKey(n,k);
  }
  placeKeyboard();
  function initialHint() {
    hint(unsub ? 'เล่นทีละตัว เว้นเสียงก่อนกดซ้ำ' : poly() ? 'กดคีย์สีทองพร้อมกัน' : 'กดให้ถูกเพื่อไปตัวถัดไป');
  }
  function reset() {
    stopDemo();
    run = new Practice(lesson.steps);
    clearKeys();
    el('played').textContent = '';
    initialHint();
    render();
    centerOn(lesson.steps[0]?.notes[0] || 60);
    if (lesson.id === 'five' || lesson.id === 'left') centerOn(lesson.steps[2].notes[0]);
    follow(target()?.notes || []);
    range();
  }
  el('reset').onclick = reset;
  picker.onchange = async () => {
    const id = picker.value, request = ++loadTicket;
    stopDemo();
    let next = lessons.find(l=>l.id===id);
    if (!next) {
      hint('กำลังเปิดเพลง…');
      try {
        const song = await library.find(e => e.key === id).load();
        next = melody(id,song);
      } catch {
        if (request === loadTicket) { picker.value = lesson.id; hint('เปิดเพลงไม่ได้ ลองเชื่อมต่ออินเทอร์เน็ตอีกครั้ง','bad'); }
        return;
      }
    }
    if (request !== loadTicket) return;
    lesson = next;
    if (poly()) stopMic();
    el('speed').value = lesson.bpm;
    el('speed').oninput();
    reset();
  };
  el('speed').oninput = () => { el('tempo').textContent = el('speed').value+' BPM'; };
  el('speed').oninput();
  function stopDemo() {
    if (!demo) return;
    clearTimeout(demo.timer);
    clearTimeout(demo.release);
    demo.stops.forEach(stop=>stop());
    demo = null;
    initialHint();
    render();
  }
  function advanceDemo() {
    demo.stops.forEach(stop=>stop());
    clearTimeout(demo.release);
    if (++demo.index >= lesson.steps.length) return stopDemo();
    const item = target(), beatMs = 60000/Number(el('speed').value);
    render();
    demo.stops = item.notes.map(n=>sound(n));
    demo.release = setTimeout(()=>{
      demo.stops.forEach(stop=>stop());
      demo.stops = [];
    }, Math.min(item.duration || item.beats,item.beats)*beatMs*0.9);
    demo.timer = setTimeout(advanceDemo, item.beats*beatMs);
  }
  el('demo').onclick = () => {
    if (demo) return stopDemo();
    unlockAudio();
    clearKeys();
    el('played').textContent = '';
    hint('ฟังแล้วลองเล่นตาม');
    demo = {index:-1, stops:[]};
    advanceDemo();
  };

  // Only one input can own the microphone or MIDI callbacks at a time.
  let access, input, ticket = 0, waiting = false;
  function status(message, ready=false) {
    el('source').textContent = message;
    el('source').classList.toggle('ready',ready);
  }
  function stopMic() {
    ++micTicket;
    cancelMicStart('piano');
    if (unsub) { unsub(); unsub = null; mic.stop(); keepAwake(false); }
    askingMic = false;
    el('mic').textContent = 'ใช้ไมค์';
    el('mic').setAttribute('aria-pressed','false');
    if (!access) status(standby);
    clearKeys();
    render();
  }
  el('mic').onclick = async () => {
    if (unsub || askingMic) { stopMic(); initialHint(); return; }
    disconnect();
    unlockAudio();
    const request = ++micTicket;
    askingMic = true;
    el('mic').textContent = 'ยกเลิก';
    status('กำลังขอใช้ไมโครโฟน…');
    render();
    const ok = await beginMic('piano',()=>active && request===micTicket && !poly());
    if (request !== micTicket) return;
    if (!ok) return stopMic();
    askingMic = false;
    const listen = pitchGate();
    unsub = mic.listen(frame=>{
      const n = listen(frame);
      if (!n) return;
      release('mic');
      press('mic',n);
      clearTimeout(micTimer);
      micTimer = setTimeout(()=>release('mic'),240);
    });
    status('กำลังฟังโน้ตเดี่ยวผ่านไมค์ · ปิดไมค์ก่อนฟังตัวอย่าง',true);
    el('mic').textContent = 'ปิดไมค์';
    el('mic').setAttribute('aria-pressed','true');
    keepAwake(true);
    initialHint();
    render();
  };
  function receive(event) {
    if (!active || document.hidden || demo || event.currentTarget !== input) return;
    const msg = midiEvent(event.data);
    if (!msg) return;
    const {channel, note, velocity} = msg, id = 'm'+channel+':'+note;
    if (msg.type === 'down') press(id,note,velocity,channel);
    if (msg.type === 'up') release(id);
    if (msg.type === 'clear') clearKeys();
    if (msg.type === 'pedal') {
      if (msg.down) pedals.add(channel);
      else {
        pedals.delete(channel);
        for (const [key,stop] of sustained) {
          if (key.startsWith('m'+channel+':')) { stop(); sustained.delete(key); }
        }
      }
    }
  }
  function detach() {
    if (input) {
      input.onmidimessage = null;
      input.close().catch(()=>{});
      input = null;
    }
    clearKeys();
  }
  function choose(port) {
    if (port && input === port) return;
    detach();
    if (!port) {
      status('ยังไม่พบ MIDI · ตรวจพอร์ตและสาย USB ส่งข้อมูล แล้วเสียบใหม่ได้เลย');
      return;
    }
    input = port;
    status('กำลังเปิด '+(port.name || 'MIDI')+'…');
    port.open().then(()=>{
      if (input !== port) return;
      port.onmidimessage = receive;
      status('เชื่อมแล้ว · '+(port.name || 'MIDI')+' · ลองกดโดกลาง C4',true);
    }).catch(()=>{
      if (input !== port) return;
      input = null;
      status('เปิดพอร์ตไม่ได้ ปิดแอปที่ใช้ MIDI แล้วลองเชื่อมใหม่');
    });
  }
  function refreshPorts() {
    if (!access) return;
    const list = Array.from(access.inputs.values()).filter(p=>p.state!=='disconnected');
    const selected = list.includes(input) ? input : list[0];
    el('devices').hidden = !list.length;
    el('port').replaceChildren(...list.map((p,i)=>new Option(p.name || 'MIDI '+(i+1),p.id)));
    if (selected) el('port').value = selected.id;
    choose(selected);
  }
  el('port').onchange = () => choose(access.inputs.get(el('port').value));
  el('monitor').onchange = () => { clearKeys(); if (el('monitor').checked) unlockAudio(); };
  function disconnect() {
    ++ticket;
    if (access) access.onstatechange = null;
    access = null; waiting = false;
    detach();
    el('devices').hidden = true;
    el('midi').querySelector('span').textContent = 'เชื่อม MIDI';
    el('midi').setAttribute('aria-pressed','false');
    status(standby);
  }
  el('midi').onclick = async () => {
    if (access || waiting) return disconnect();
    stopDemo(); stopMic(); initialHint();
    unlockAudio();
    const request = ++ticket;
    waiting = true;
    status('กำลังขอสิทธิ์ MIDI…');
    const label = el('midi').querySelector('span');
    label.textContent = 'ยกเลิก';
    try {
      const granted = await navigator.requestMIDIAccess({sysex:false});
      if (!active || request!==ticket || document.hidden) return;
      access = granted;
      waiting = false;
      label.textContent = 'ตัด MIDI';
      el('midi').setAttribute('aria-pressed','true');
      access.onstatechange = e => {
        if (e.port.type==='input' && (e.port.state==='disconnected' || !input || ![...el('port').options].some(o=>o.value===e.port.id))) refreshPorts();
      };
      refreshPorts();
    } catch (err) {
      if (request!==ticket) return;
      disconnect();
      status(['NotAllowedError','SecurityError'].includes(err.name) ? 'ไม่ได้รับสิทธิ์ MIDI โปรดอนุญาตในการตั้งค่าเว็บไซต์แล้วลองใหม่' : 'เชื่อม MIDI ไม่สำเร็จ ลองเช็กอุปกรณ์หรือใช้ไมค์');
    }
  };
  function suspend() {
    ++loadTicket;
    picker.value = lesson.id;
    stopDemo(); stopMic(); disconnect();
    lastActivity = -Infinity;
    initialHint();
  }
  window.addEventListener('blur',()=>{ if (active) clearKeys(); });
  const resize = () => { if (active) { drawGuide(); follow(target()?.notes || []); range(); } };
  window.addEventListener('resize',resize);
  return {
    setLibrary, suspend,
    enter() {
      if (active) return;
      active = true;
      initialHint(); render();
      centerOn(target()?.notes[0] || 60);
      if (run.index === 0 && ['five','left'].includes(lesson.id)) centerOn(lesson.steps[2].notes[0]);
      range();
    },
    leave() { suspend(); active = false; },
    practicing: () => active && performance.now()-lastActivity < 4000
  };
}
