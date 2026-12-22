import { inputList, inputRank, preferredInput } from './midi-inputs.js?v=21';
import { pianoLink } from './piano-link.js?v=21';
import { pieces, forHand, phrases, timeGrid } from './piano-course.js?v=21';
import { initStudio } from './piano-studio.js?v=21';
import { unlockAudio, getCtx, mic, practiceClick } from './audio.js?v=21';
import { noteName, midiToFreq } from './music.js?v=21';
import * as progress from './progress.js?v=21';
import { initControl } from './piano-control.js?v=21';
import { analyze, keep, tipText } from './piano-tutor.js?v=21';
import { lessons, Practice, melody, score, white, step, solfege, pitchGate, midiEvent, chordName } from './piano-core.js?v=21';

const names = notes => notes.map(n => noteName(n).replace('#','♯')).join(' · ');
const describe = n => solfege[white(n) || white(n-1)] + (white(n) ? '' : '♯');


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
    const label = chords ? chordName(notes) : names(notes).replace(' · ','/');
    parts.push(`<text x="${x}" y="${98+low}" stroke="none" text-anchor="middle" font-size="${notes.length>1 && !chords ? 12 : 14}" font-weight="650">${label}</text></g>`);
  });
  return `<svg viewBox="0 ${-high} ${w} ${106+high+low}" width="${w}" aria-hidden="true">${parts.join('')}</svg>`;
}

export function initPiano({beginMic, cancelMicStart, keepAwake, importMidi, removeMidi}) {
  const el = id => document.getElementById('p-'+id);
  // An older saved page may lack newer parts. Add them instead of failing.
  const add = (id,tag,props,place) => { if (!el(id)) place(Object.assign(document.createElement(tag),{id:'p-'+id,...props})); };
  add('control','button',{className:'btn',textContent:'แผงควบคุม'},n=>el('mic').before(n));
  add('report','div',{className:'pt'},n=>el('advice').after(n));
  if (!document.querySelector('link[href^="control.css"]')) document.head.append(Object.assign(document.createElement('link'),{rel:'stylesheet',href:'control.css'}));
  const picker = el('lesson'), viewport = el('viewport'), keyboard = el('keys');
  const keys = new Map(), held = new Map(), sustained = new Map(), pedals = new Set();
  let lesson = lessons[0], run = new Practice(lesson.steps), active = false;
  let lastActivity = -Infinity, loadTicket = 0, library = [];
  let demo = null, unsub = null, askingMic = false, micTimer, micTicket = 0;
  const supported = () => typeof navigator.requestMIDIAccess==='function' && window.isSecureContext;
  const standby = () => supported() ? 'แตะคีย์บนจอ หรือเชื่อมเปียโนผ่าน USB MIDI' : 'กด “เชื่อม MIDI” เพื่อรับจากคอม หรือใช้ไมค์ฝึกโน้ตเดี่ยว';
  el('source').textContent = standby();
  const group = (name, items) => {
    const g = document.createElement('optgroup');
    g.label = name;
    items.forEach(e => g.append(new Option(e.title,e.id || e.key)));
    picker.append(g);
  };
  group('แบบฝึกหัด', lessons);
  group('เพลงฝึกสองมือ', pieces);
  function setLibrary(entries) {
    studio.setLibrary(entries);
    library = entries;
    while (picker.children.length > 2) picker.lastChild.remove();
    group('เพลงติดหู · เล่นง่าย', entries.filter(e => e.kind==='e'));
    group('เปียโนเต็มเพลง', entries.filter(e => e.kind==='p'));
    group('เพลงไทย', entries.filter(e => e.category === 'thai'));
    group('ทำนองคลาสสิก', entries.filter(e => e.kind==='m' && e.category !== 'thai'));
    group('เพลงซึ้ง', entries.filter(e => e.kind==='s'));
    group('ย้อนยุค', entries.filter(e => e.kind==='h'));
    group('เพลงกีตาร์คลาสสิก', entries.filter(e => e.kind==='g' || e.kind==='x'));
    if (entries.some(e=>e.user)) group('เพลงที่นำเข้า', entries.filter(e => e.user));
    picker.value = lesson.id;
  }
  const target = () => demo ? lesson.steps[demo.index] : run.current;
  const free = () => lesson.id === 'free';
  const poly = () => lesson.steps.some(s=>s.notes.length>1);
  const pressed = () => [...new Set([...held.values()].map(v=>v.note))].sort((a,b)=>a-b);
  const bestKey = () => 'piano:'+lesson.id+(hand.value==='right'?'':':'+hand.value);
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
    if (white(n)) k.textContent = white(n);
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
    el('lcd').textContent = chordName(display) || (display.length > 2 ? display.length+' KEY' : names(display).replace(' · ',' ')) || '88';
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
    const best = progress.best(phase || finishedTimed ? timedKey() : bestKey());
    el('caption').textContent = demo ? 'กำลังเล่นตัวอย่าง' : free() ? 'เล่นอิสระ' : now ? 'กดตามคีย์สีทอง' : 'จบบทฝึก';
    el('step').textContent = free() ? '88 คีย์' : Math.min(index+1,total)+' / '+total;
    el('best').textContent = free() ? 'A0 – C8' : best && sectionIndex()===-1 ? 'ดีที่สุด '+best.acc+'%' : 'ถูกครั้งแรก '+(run.index-run.misses);
    el('track').hidden = free();
    el('track').firstChild.style.width = (total ? index/total*100 : 0)+'%';
    el('goal').textContent = now ? names(now.notes) : run.score+'%';
    el('goal').classList.toggle('multi', now?.notes.length>1);
    if (now) {
      const n = now.notes[0];
      const label = describe(n)+(white(n) ? ' '+white(n) : '');
      el('goal').textContent += '  '+(chordName(now.notes) || (now.notes.length === 1 ? label : ''));
      if (now.notes.length===2 && (hand.value==='both' || lesson.id==='both')) {
        el('goal').textContent='ซ้าย '+names([n])+' · ขวา '+names([now.notes[1]]);
      }
      if (now.finger) el('goal').textContent += '  ·  นิ้ว '+now.finger;
      follow(now.notes,force);
    }
    el('reset').hidden = el('demo').parentElement.hidden = free();
    el('mic').disabled = poly() || !!demo;
    el('demo').textContent = demo ? '■ หยุดฟัง' : '▶ ฟังตัวอย่าง';
    el('demo').disabled = !!unsub || askingMic;
    el('notes').textContent = (hand.hidden || source.onsets ? '' : hand.value==='left' ? 'กดเบสที่ต้นห้อง · ' : hand.value==='both' ? 'กดเบสพร้อมทำนองที่ต้นห้อง · ' : 'เล่นทำนองมือขวา · ')+lesson.info + (poly() ? ' · ไมค์ใช้ได้เฉพาะโน้ตเดี่ยว' : '');
    controls();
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
    if (id !== 'mic' && key.channel == null) control.touch(key.note,0,false);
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
    if (!active || !inRoom() || pending || demo || document.hidden) return;
    if (held.has(id)) release(id);
    sustained.get(id)?.(); sustained.delete(id);
    const playSound = id !== 'mic' && !unsub && !askingMic;
    // Teaching mode Ln1: any key plays the next right notes.
    const assisted = teach === 1 && !phase && !free() && run.current && id !== 'mic';
    if (playSound && held.size >= 24) release(held.keys().next().value);
    const key = {note, channel, attack:phase ? getCtx().currentTime : null, stop:playSound && !assisted ? control.key(note,velocity,channel != null) : null};
    held.set(id,key);
    if (assisted) {
      const stops = run.current.notes.map(n=>control.key(n,velocity,false));
      key.stop = () => stops.forEach(f=>f?.());
      helped = true; run.index++;
      if (channel == null) control.touch(note,velocity || 88,true);
      lastActivity = performance.now(); el('played').textContent = '';
      if (!run.current) return finish();
      hint('ถัดไป กดคีย์ไหนก็ได้','ok'); return render();
    }
    const result = checkNote(note);
    if (!free() && ['hit','done','partial','miss'].includes(result) && attempts.length < 2000) {
      // A completed step has already advanced the index.
      const complete = result==='hit' || result==='done', i = run.index-(complete ? 1:0), want = lesson.steps[i]?.notes;
      attempts.push({note,result,want,velocity:channel != null ? velocity : undefined,
        hand:want?.length===2 && hand.value==='both' ? (note===want[0]?'left':'right') : undefined,
        off:complete && phase ? Math.round((key.attack-phase.grid[i].at)*1000) : undefined});
    }
    if (id !== 'mic' && channel == null) control.touch(note,velocity || 88,true);
    key.wrong = result === 'miss';
    lastActivity = performance.now();
    el('played').textContent = names(pressed()) + (channel != null && !poly() ? ' · แรง '+velocity : '');
    if (result === 'done') {
      finish();
    } else if (result === 'early') {
      hint('เร็วไป รออีกนิด','bad'); paint();
    } else if (result === 'hit') {
      hint(phase ? 'ตรงจังหวะ ✓' : 'ถูกแล้ว ✓','ok');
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
    else k.innerHTML = '<span>'+white(n-1)+'<sup>♯</sup></span>';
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
  let source = lesson, sections = [], phase = null, repeat = false, repeatTimer;
  let teach = 0, helped = false;
  let errors = [], attempts = [], turns = 0, pending = false, finishedTimed = false;
  const studio = initStudio(openLesson,{importMidi,removeMidi});
  const hand = el('hand'), part = el('section'), speed = el('speed');
  const sectionIndex = () => Number(part.value || -1);
  const timedKey = () => bestKey()+':timed';
  const inRoom = () => !el('room').hidden;
  const activeMode = () => phase ? 'จับจังหวะ' : 'รอกดถูก';
  const controls = () => {
    const busy = !!demo || !!phase;
    speed.disabled = busy;
    el('timed').disabled = !!demo || !!unsub || askingMic || link.sending;
    el('timed').textContent = phase ? '■ หยุด' : 'จับจังหวะ';
    el('timed').setAttribute('aria-pressed',String(!!phase));
    el('loop').setAttribute('aria-pressed',String(repeat));
    el('demo').disabled = !!unsub || askingMic || !!phase || link.sending;
    el('mic').disabled = poly() || busy || link.sending || link.receiving;
    el('midi').disabled = !!phase;
    el('send').disabled = busy || !input || scanning;
    el('rescan').hidden = link.receiving || link.sending;
    el('rescan').disabled = busy || waiting;
    el('rescan').textContent = scanning ? 'หยุดค้นหา' : 'ค้นหาใหม่';
    el('port').disabled = !!phase || waiting;
    el('monitor').parentElement.hidden=link.sending;
    el('session').hidden = free();
  };
  function cancelRepeat() {
    clearTimeout(repeatTimer);
    repeatTimer = null;
  }
  function stopClock() {
    if (!phase) return;
    clearInterval(phase.timer);
    phase.sounds.forEach(node=>{try{node.stop()}catch{}});
    phase = null;
    el('pulse').hidden=true;
    if (!unsub) keepAwake(false);
  }
  function markError(kind) {
    if (!errors.some(e=>e.i===run.index)) errors.push({i:run.index,kind,notes:run.current.notes});
  }
  function finish() {
    if (helped) {
      // Assisted playing is for listening and feel; it does not earn a score.
      hint('จบเพลงแล้ว · โหมด Ln1 ไม่คิดคะแนน','ok'); render();
      if (repeat) repeatTimer=setTimeout(()=>{if (active && inRoom() && repeat) reset()},1250);
      return;
    }
    const timed = finishedTimed = !!phase;
    const start = sections[sectionIndex()]?.start || 0;
    const wrong = errors[0];
    const mode = activeMode();
    const full = sectionIndex()===-1;
    const score = run.score;
    const missed = errors.filter(e=>e.kind==='time').length;
    const selected = hand.hidden ? '' : hand.selectedOptions[0].textContent+' · ';
    const title = studio.byId(source.id)?.title || source.title;
    const detail = selected+(full?'ทั้งบท':part.selectedOptions[0].textContent)+' · '+mode+(timed?' · '+speed.value+' BPM':'');
    const suggestion = wrong ? 'ทบทวนขั้นที่ '+(start+wrong.i+1)+' ('+names(wrong.notes)+') '+(wrong.kind==='time'?'ลองลดความเร็วลง 10 BPM':'ลองฟังตัวอย่างแล้วเล่นช้า ๆ') :
      timed ? 'ครบทุกจังหวะ ลองเพิ่มความเร็วอีก 5 BPM' : 'กดถูกทุกขั้น ลองฝึกแบบจับจังหวะ';
    const report = analyze(attempts,{steps:run.index,score,missed,both:hand.value==='both'});
    keep({id:source.id,date:Date.now(),timed,bpm:Number(speed.value),score,wrong:report.wrong,timing:report.timing,touch:report.touch});
    if (full) progress.record(timed ? timedKey() : bestKey(),score);
    studio.record({id:source.id,title,detail,score,suggestion,hand:hand.value,section:sectionIndex(),bpm:Number(speed.value)});
    turns++;
    stopClock();
    hint('ถูก '+(run.index-run.misses)+' จาก '+run.index+' ขั้น',score>=80?'ok':'');
    render();
    el('summary').textContent = 'รอบ '+turns+' · '+mode+' '+score+'%'+(timed?' · พลาดจังหวะ '+missed+' ขั้น':'');
    el('advice').textContent = suggestion;
    showReport(report);
    const weak = wrong ? sections.findIndex(s=>s.start<=wrong.i+start && s.end>wrong.i+start) : -1;
    const review=el('review');
    review.textContent = weak>=0?'ซ้อมท่อน '+(weak+1):'ซ้อมอีกครั้ง';
    review.onclick = () => {
      if (weak>=0) part.value=String(weak);
      if (wrong?.kind==='time') {speed.value=Number(speed.value)-10;speed.oninput()}
      applyPart();
    };
    const next=studio.next();
    const another=el('next-lesson');
    another.hidden=!next || next===lesson.id;
    another.onclick=()=>openLesson(next);
    el('feedback').hidden=repeat;
    if (!repeat) el('feedback').scrollIntoView({block:'nearest'});
    if (repeat) {
      hint('รอบ '+turns+' · '+score+'% · เตรียมวนซ้ำ');
      repeatTimer=setTimeout(()=>{
        if (active && inRoom() && repeat && !document.hidden) timed ? startClock() : reset();
      },1250);
    }
  }
  function showReport(r) {
    const box=el('report'), cells=[['โน้ตผิด',r.wrong+' ครั้ง']];
    if (r.timing) cells.push(['ความนิ่งของจังหวะ','±'+r.timing.steady+' ms'],['เทียบเสียงเคาะ',Math.abs(r.timing.bias)<15?'ตรง':(r.timing.bias>0?'ช้า ':'เร็ว ')+Math.abs(r.timing.bias)+' ms']);
    if (r.touch) cells.push(['แรงกดเฉลี่ย',r.touch.avg+' ± '+r.touch.spread]);
    if (r.touch?.hands) cells.push(['แรง ซ้าย / ขวา',r.touch.hands.join(' / ')]);
    box.innerHTML='<div class="pt-grid">'+cells.map(([a,b])=>'<div><small>'+a+'</small><b>'+b+'</b></div>').join('')+'</div>'+
      (r.weak.length?'<div>จุดที่พลาด: '+r.weak.map(w=>names(w.notes)+' (กด '+names([w.played])+' '+w.n+' ครั้ง)').join(', ')+'</div>':'')+
      '<ul>'+r.tips.map(t=>'<li>'+tipText[t]+'</li>').join('')+'</ul>';
  }
  function expire(time) {
    while (phase && run.current && time > phase.grid[run.index].close) {
      markError('time');
      run.misses++; run.index++; run.retry=false;
      if (!run.current) return finish();
      render();
      hint('เลยจังหวะ · ไปตัวถัดไป','bad');
    }
  }
  function tickClock() {
    if (!phase) return;
    const t=getCtx().currentTime;
    expire(t);
    if (!phase) return;
    const {unit,start,meter,grid}=phase;
    while (phase.next*unit+start<t+0.12) {
      const at=phase.next*unit+start;
      if (at<=grid.at(-1).close && at>=t-0.03) {
        const sound=practiceClick(at,phase.next%meter===0,0.44);
        phase.sounds.add(sound);
        sound.onended=()=>phase?.sounds.delete(sound);
      }
      phase.next++;
    }
    const beat=(t-start)/unit, whole=Math.floor(beat);
    const label=beat<0?'นับนำ '+Math.min(meter,-whole):'จังหวะ '+(whole%meter+1)+' / '+meter;
    el('pulse').lastElementChild.textContent=label+' · '+speed.value+' BPM';
    el('pulse').firstElementChild.style.transform='scaleX('+(beat-whole)+')';
  }
  function startClock() {
    if (unsub || askingMic || free()) return;
    if (scanning) refreshPorts();
    control.stopDrums();
    const c=unlockAudio();
    reset();
    const meter=lesson.meter || 4, unit=60/Number(speed.value);
    const start=c.currentTime+0.09+meter*unit;
    phase={unit,start,meter,next:-meter,grid:timeGrid(lesson.steps,Number(speed.value),start),sounds:new Set()};
    el('pulse').hidden=false;
    keepAwake(true);
    hint('นับนำ '+meter+' จังหวะ แล้วกดตามเสียงเคาะ');
    phase.timer=setInterval(tickClock,20);
    render();
    tickClock();
  }
  function checkNote(note) {
    if (phase) {
      const now=getCtx().currentTime;
      expire(now);
      if (!phase) return 'idle';
      const slot=phase.grid[run.index];
      if (now < slot.open) {
        if (now >= phase.start) {run.retry=true; markError('time')}
        return 'early';
      }
    }
    // In timed mode, holding a note from the count-in cannot satisfy a later chord.
    const down = phase && run.current.notes.length>1
      ? [...held.values()].filter(k=>!run.current.notes.includes(k.note) || k.attack>=phase.grid[run.index].open).map(k=>k.note)
      : pressed();
    const result=run.play(note,down);
    if (result==='miss') markError('pitch');
    return result;
  }
  function initialHint() {
    hint(unsub ? 'เล่นทีละตัว เว้นเสียงก่อนกดซ้ำ' : run.current?.notes.length>1 ? 'กดคีย์สีทองพร้อมกัน' : 'กดให้ถูกเพื่อไปตัวถัดไป');
  }
  function reset() {
    cancelRepeat(); stopClock(); stopDemo();
    run = new Practice(lesson.steps);
    errors=[]; attempts=[]; helped=false;
    finishedTimed=false;
    // Fit even the widest two-hand interval in the mobile detail keyboard.
    const span = Math.max(1,...lesson.steps.map(s=>step(s.notes.at(-1))-step(s.notes[0])+1));
    keyboard.style.setProperty('--span',52/(span+0.6)*100+'%');
    clearKeys();
    el('feedback').hidden=true;
    el('played').textContent = '';
    initialHint();
    render();
    centerOn(lesson.steps[0]?.notes[0] || 60);
    if (lesson.id === 'five' || lesson.id === 'left') centerOn(lesson.steps[2].notes[0]);
    follow(target()?.notes || [], target()?.notes.length > 1);
    range();
  }
  function applyPart() {
    stopClock(); cancelRepeat(); stopDemo();
    const all=forHand(source,hand.value), section=sections[sectionIndex()];
    lesson=section ? {...all,steps:all.steps.slice(section.start,section.end)} : all;
    if (poly() && (unsub || askingMic)) stopMic();
    turns=0; reset();
  }
  function setupParts(selected=-1) {
    const all=forHand(source,hand.value);
    sections=phrases(all.steps);
    part.replaceChildren(new Option('ทั้งบท','-1'),...sections.map((s,i)=>new Option(s.title,String(i))));
    part.hidden=!sections.length;
    if (sections[selected]) part.value=String(selected);
    applyPart();
  }
  async function openLesson(id,previous={}) {
    const request=++loadTicket;
    if (phase) reset();
    stopDemo(); cancelRepeat();
    pending = true;
    el('error').textContent='';
    let next=lessons.find(l=>l.id===id) || pieces.find(l=>l.id===id);
    if (!next) {
      if (inRoom()) hint('กำลังเปิดเพลง…');
      else el('error').textContent='กำลังเปิดเพลง…';
      try {
        const song=await library.find(e=>e.key===id).load();
        const entry=library.find(e=>e.key===id), bar=(song.beats||4)*4/(song.beatType||4);
        next={...(entry.kind==='m' ? melody(id,song) : score(id,song)),title:song.title||entry.title,meter:entry.kind!=='m' && Number.isInteger(bar) ? bar : song.beats || 4};
      } catch {
        if (request===loadTicket) {
          pending=false; picker.value=lesson.id;
          const msg='เปิดเพลงไม่ได้ ลองเชื่อมต่ออินเทอร์เน็ตแล้วเลือกเพลงอีกครั้ง';
          el('error').textContent=msg;
          if (inRoom()) {render();hint(msg,'bad')}
        }
        return;
      }
    }
    if (request!==loadTicket) return;
    pending=false;
    el('error').textContent='';
    studio.open(id);
    source=next;
    picker.value=id;
    repeat=false;
    hand.hidden=!next.steps[0]?.bass && !next.onsets;
    hand.value=!hand.hidden && ['left','both'].includes(previous.hand) ? previous.hand : 'right';
    speed.value=previous.bpm || next.bpm;
    speed.oninput();
    setupParts(previous.section);
    control.warm();
    const preset=await control.lesson(id);
    if (request===loadTicket && preset) {
      if (previous.bpm) {speed.value=previous.bpm;speed.oninput()}
      hint('พรีเซ็ต “'+preset.name+'” พร้อม','ok');
    }
  }
  el('home').onclick=()=>{suspend(link.receiving);studio.show()};
  el('timed').onclick=()=>phase ? reset() : startClock();
  el('loop').onclick=()=>{
    repeat=!repeat;
    if ((!repeat && repeatTimer) || (repeat && !run.current && !demo)) reset();
    controls();
  };
  el('reset').onclick=reset;
  hand.onchange=()=>setupParts(sectionIndex());
  part.onchange=applyPart;
  picker.onchange=()=>openLesson(picker.value);
  speed.oninput=()=>{el('tempo').textContent=speed.value+' BPM'};
  speed.oninput();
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
    if (++demo.index >= lesson.steps.length) {
      if (!repeat) return stopDemo();
      demo.index = 0;
    }
    const item = target(), beatMs = 60000/Number(el('speed').value);
    render();
    demo.stops = item.notes.map(n=>control.speak(n) || control.key(n,88,false) || sound(n));
    demo.release = setTimeout(()=>{
      demo.stops.forEach(stop=>stop());
      demo.stops = [];
    }, Math.min(item.duration || item.beats,item.beats)*beatMs*0.9);
    demo.due+=item.beats*beatMs;
    demo.timer = setTimeout(advanceDemo, Math.max(0,demo.due-performance.now()));
  }
  el('demo').onclick = () => {
    if (demo) return stopDemo();
    if (scanning) refreshPorts();
    control.stopDrums();
    unlockAudio();
    clearKeys();
    el('played').textContent = '';
    hint('ฟังแล้วลองเล่นตาม');
    cancelRepeat();
    demo = {index:-1, stops:[], due:performance.now()};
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
    if (!access && !link.receiving) status(standby());
    clearKeys();
    render();
  }
  el('mic').onclick = async () => {
    cancelRepeat();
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
    status('กำลังฟังโน้ตเดี่ยวผ่านไมค์ · ปิดไมค์ก่อนฟังตัวอย่างหรือจับจังหวะ',true);
    el('mic').textContent = 'ปิดไมค์';
    el('mic').setAttribute('aria-pressed','true');
    keepAwake(true);
    initialHint();
    render();
  };
  let heardMidi=false;
  const link=pianoLink({
    prepare() {stopMic();unlockAudio();clearKeys()},
    ready(role) {
      clearKeys();
      heardMidi=false;
      if (role==='send') {
        el('send').textContent='หยุดส่ง';
        status('จับคู่แล้ว · กดเปียโนเพื่อส่งโน้ตไปมือถือ');
      } else {
        el('midi').querySelector('span').textContent='ตัด MIDI';
        el('midi').setAttribute('aria-pressed','true');
        el('hub-disconnect').hidden=false;
        el('devices').hidden=false;
        el('port').hidden=el('send').hidden=true;
        status('จับคู่กับคอมแล้ว · ลองกด C4 บนเปียโน');
      }
      controls();
    },
    ended(reason) {
      if (phase) reset();
      clearKeys();
      el('hub-disconnect').hidden=true;
      el('send').textContent='ส่งไปมือถือ';
      el('port').hidden=el('send').hidden=false;
      if (!access) {
        el('devices').hidden=true;
        el('midi').querySelector('span').textContent='เชื่อม MIDI';
        el('midi').setAttribute('aria-pressed','false');
      }
      heardMidi=false;
      control.connection();
      status(reason || (input?'หยุดส่งแล้ว · ใช้ MIDI บนเครื่องนี้':standby()));
      controls();
    },
    receive(bytes) { if (active && inRoom() && !document.hidden && !demo) handleMidi(bytes) }
  });
  el('hub-disconnect').onclick=()=>link.close();
  el('send').onclick=()=>{if(input)link.open(true)};
  function handleMidi(data) {
    // While the control center is open, keys are for testing, not for the lesson.
    if (control.receive(data)) return;
    const msg = midiEvent(data);
    if (!msg) return;
    const {channel, note, velocity} = msg, id = 'm'+channel+':'+note;
    if (msg.type==='down' && !heardMidi) {
      heardMidi=true;
      const label=link.sending?'ส่งไปมือถือ':link.receiving?'รับจากคอม':(input?.name || 'MIDI');
      status(label+' · รับโน้ตแรกแล้ว ✓ '+names([note]),true);
    }
    if (link.sending) {
      link.send(data);
      if (msg.type==='down') el('played').textContent='ส่ง '+names([note])+' ไปมือถือ';
      return;
    }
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
  const control=initControl({
    importMidi,
    access:()=>access, inputName:()=>input?.name || (input ? 'MIDI' : ''), getCtx, unlockAudio, sound, keepAwake,
    connect:()=>connect(false), reconnect:()=>{disconnect();connect(false)},
    linkState:()=>link.receiving ? 'receive' : link.sending ? 'send' : '',
    lesson:()=>({id:source.id,title:source.title}),
    setSpeed:v=>{if(!phase && !demo){speed.value=v;speed.oninput()}},
    appKeys:()=>el('monitor').checked,
    setAppKeys:v=>{el('monitor').checked=v;try{localStorage.setItem('gp:piano-app-keys',v?'on':'off')}catch{}},
    teach:v=>{teach=v}, light:v=>el('room').classList.toggle('no-light',!v),
    onActivity:on=>{el('control').textContent=on?'♪ แผงควบคุม':'แผงควบคุม'},
    onOpen:()=>{if(phase)reset();stopDemo();cancelRepeat();clearKeys()},
    onClose:mode=>{
      clearKeys(); render();
      if (!active || !inRoom() || document.hidden || free() || !mode) return;
      if (mode===3) startClock(); else {reset();hint(mode===1?'Ln1 · กดคีย์ไหนก็ได้ เพลงจะเดินเอง':'Ln2 · กดคีย์สีทองให้ถูกเพื่อไปต่อ')}
    }
  });
  try {el('monitor').checked=localStorage.getItem('gp:piano-app-keys')==='on'} catch {}
  el('room').classList.toggle('no-light',!control.light());
  el('control').onclick=el('box').onclick=()=>control.show();
  let ports=[], pinned=false, scanning=false, scanTimer, portGeneration=0;
  const probes=new Map();
  const routeHint='ใน Web MIDI Connect ให้เปิด ⇆ → Connection Panel เลือกเปียโนเป็นขาเข้าเว็บ แล้วกดค้นหาใหม่';
  function releasePort(port) {
    port.onmidimessage=null;
    try {port.close?.()?.catch?.(()=>{})} catch {}
  }
  function stopScan(keep) {
    clearTimeout(scanTimer);
    scanning=false;
    const old=[...probes.keys()];
    probes.clear();
    for (const p of old) if (p!==keep) releasePort(p);
  }
  function detach() {
    ++portGeneration;
    stopScan();
    if (input && phase) reset();
    if (input) {
      link.close();
      const previous=input;
      input=null;
      releasePort(previous);
    }
    heardMidi=false;
    clearKeys();
  }
  function describeInput() {
    if (!input) return status('ยังไม่พบ MIDI · ตรวจสายหรือ Bluetooth แล้วกดค้นหาใหม่');
    if (!inputRank(input) && !ports.some(inputRank)) {
      return status('พบเฉพาะพอร์ตเสมือน · '+routeHint);
    }
    status('เปิดพอร์ตแล้ว · '+(input.name || 'MIDI')+' · ลองกดโดกลาง C4');
  }
  function listen(port) {
    // Some iOS Web MIDI hosts provide a plain event without currentTarget.
    port.onmidimessage=e=>{
      if (port===input && active && inRoom() && !document.hidden && !demo && e.data) handleMidi(e.data);
    };
    controls();
  }
  // An explicit scan temporarily listens for a key on all visible inputs.
  // The first note selects that input and is passed to the exercise exactly once.
  function scan() {
    if (!ports.length) {describeInput();controls();return}
    scanning=true;
    const generation=portGeneration;
    controls();
    status('พบ '+ports.length+' พอร์ต · กดคีย์บนเปียโนจริงภายใน 12 วินาที');
    scanTimer=setTimeout(()=>{if(scanning)refreshPorts(false,false,'timeout')},12000);
    for (const port of ports) {
      probes.set(port,generation);
      Promise.resolve().then(()=>{
        if (probes.get(port)===generation) return port.open?.();
      }).then(()=>{
        if (probes.get(port)!==generation) return;
        port.onmidimessage=e=>{
          if (probes.get(port)!==generation || !active || !inRoom() || document.hidden || demo ||
              !e.data || midiEvent(e.data)?.type!=='down') return;
          stopScan(port);
          input=port;
          pinned=true;
          el('port').selectedIndex=ports.indexOf(port);
          listen(port);
          handleMidi(e.data);
        };
      }).catch(()=>{if (probes.get(port)===generation) probes.delete(port)});
    }
  }
  function choose(port,timeout=false) {
    if (port && input===port) return;
    detach();
    controls();
    if (!port) return describeInput();
    const generation=portGeneration;
    input=port;
    status('กำลังเปิด '+(port.name || 'MIDI')+'…');
    Promise.resolve().then(()=>port.open?.()).then(()=>{
      if (input!==port || portGeneration!==generation) return;
      listen(port);
      control.refresh();
      if (timeout && ports.some(inputRank)) status('ยังไม่ได้รับโน้ต · ตรวจพอร์ตขาเข้าแล้วลองกด C4');
      else describeInput();
    }).catch(()=>{
      if (input!==port || portGeneration!==generation) return;
      input=null;
      controls();
      status('เปิดพอร์ตไม่ได้ ปิดแอปที่ใช้ MIDI แล้วลองเชื่อมใหม่');
    });
  }
  function refreshPorts(search=false,changed=false,reason='') {
    if (!access) return;
    const list=inputList(access);
    if (changed && list.length===ports.length && list.every((p,i)=>p===ports[i] ||
        (p.id && p.id===ports[i].id && p.name===ports[i].name && ports[i].state!=='disconnected'))) return;
    const selected=preferredInput(list,input,pinned || link.sending || !!phase);
    if (selected!==input && (!input?.id || input.id!==selected?.id)) pinned=false;
    ports=list;
    el('devices').hidden=false;
    el('port').replaceChildren(...ports.map((p,i)=>new Option(p.name || 'MIDI '+(i+1),p.id ?? i)));
    if (!ports.length) el('port').add(new Option('ไม่มีพอร์ต MIDI',''));
    el('port').selectedIndex=Math.max(0,ports.indexOf(selected));
    if (search || (changed && scanning)) {detach();scan();return}
    choose(selected,reason==='timeout');
  }
  el('port').onchange=()=>{
    const selection=ports[el('port').selectedIndex];
    pinned=!!selection;
    choose(selection);
  };
  el('monitor').onchange = () => { clearKeys(); try{localStorage.setItem('gp:piano-app-keys',el('monitor').checked?'on':'off')}catch{} if (el('monitor').checked) unlockAudio(); };
  function disconnect() {
    ++ticket;
    control.release();
    link.close();
    ports=[]; pinned=false;
    if (access) access.onstatechange = null;
    access = null; waiting = false;
    detach();
    control.refresh();
    el('devices').hidden = true;
    el('midi').querySelector('span').textContent = 'เชื่อม MIDI';
    el('midi').setAttribute('aria-pressed','false');
    status(standby());
  }
  el('rescan').onclick=()=>{
    if (scanning) return refreshPorts();
    if (!access || link.sending || phase || demo || waiting) return;
    disconnect();
    connect(true);
  };
  el('midi').onclick=()=>connect(false);
  async function connect(search) {
    cancelRepeat();
    if (access || waiting || link.receiving) return disconnect();
    if (!supported()) {
      stopDemo();stopMic();
      return link.open();
    }
    stopDemo(); stopMic(); initialHint();
    unlockAudio();
    const request = ++ticket;
    waiting = true;
    status('กำลังขอสิทธิ์ MIDI…');
    const label = el('midi').querySelector('span');
    label.textContent = 'ยกเลิก';
    try {
      let granted;
      try {granted = await navigator.requestMIDIAccess({sysex:control.sysex})}
      catch (err) {
        // SysEx is a separate, stricter permission. Notes still work without it.
        if (!control.sysex || request!==ticket) throw err;
        granted = await navigator.requestMIDIAccess({sysex:false});
      }
      if (!active || request!==ticket || document.hidden) return;
      access = granted;
      waiting = false;
      label.textContent = 'ตัด MIDI';
      el('midi').setAttribute('aria-pressed','true');
      access.onstatechange = e => {
        if (e?.port?.type!=='output') refreshPorts(false,true);
        control.refresh();
      };
      refreshPorts(search);
      control.refresh();
    } catch (err) {
      if (request!==ticket) return;
      disconnect();
      status(['NotAllowedError','SecurityError'].includes(err.name) ? 'ไม่ได้รับสิทธิ์ MIDI โปรดอนุญาตในการตั้งค่าเว็บไซต์แล้วลองใหม่' : 'เชื่อม MIDI ไม่สำเร็จ ลองเช็กอุปกรณ์หรือใช้ไมค์');
    }
  };
  // During pairing the user needs to switch to a private clipboard/chat app.
  // A receiver can also browse the catalog between songs without re-pairing.
  function suspend(preserve=false) {
    ++loadTicket; pending=false;
    if (phase) reset();
    stopClock(); cancelRepeat();
    picker.value = lesson.id;
    stopDemo(); stopMic();
    if (preserve && (link.pairing || link.receiving)) {
      if (link.receiving) {
        heardMidi=false;
        status('จับคู่กับคอมแล้ว · ลองกด C4 บนเปียโน');
      }
    } else disconnect();
    control.release();
    control.hide();
    lastActivity = -Infinity;
    initialHint();
  }
  window.addEventListener('blur',()=>{ if (active) clearKeys(); });
  const resize = () => { if (active && inRoom()) { drawGuide(); follow(target()?.notes || []); range(); } };
  window.addEventListener('resize',resize);
  return {
    setLibrary, suspend:()=>suspend(true),
    enter() {
      if (active) return;
      active = true;
      if (!inRoom()) { studio.show(); return; }
      initialHint(); render();
      centerOn(target()?.notes[0] || 60);
      if (run.index === 0 && ['five','left'].includes(lesson.id)) centerOn(lesson.steps[2].notes[0]);
      range();
    },
    leave() { suspend(); active = false; },
    practicing: () => active && performance.now()-lastActivity < 4000
  };
}
