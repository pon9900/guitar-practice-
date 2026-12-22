// Guitar and piano practice room
import { initPiano } from './piano.js?v=21';
import { midiSong, levelOf } from './piano-midi.js?v=21';
import { OPEN, DROP_D, noteName, readScoreFile, readScoreInfo, parseScore, onsetGroups, songFromJson } from './music.js?v=21';
import { getCtx, unlockAudio, pluck, click, practiceClick, restoreDuplexAudio, mic, releaseSession, now as audioNow, audioRunning, heardNow, warmPluck, SENS } from './audio.js?v=21';
import * as PR from './progress.js?v=21';
import { makeBeatClock, drainBeatClock } from './beat-clock.js?v=21';
import { chordModel, chordIndex, chordDisplayBeat } from './chord-coach.js?v=21';
import { createTabLayout, confirmEvidence, isNewOnset } from './tab-layout.js?v=21';

const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const STR_COL = ['#c792ff', '#5ec8ff', '#6fdc8c', '#ffe066', '#ffb347', '#ff6b5b']; // string 1..6
const STR_NAME = ['E', 'B', 'G', 'D', 'A', 'E'];
const LEVELS = ['', 'เริ่มต้น', 'ง่าย', 'ปานกลาง', 'ยาก', 'ยากมาก'];
const strName = (s, tuning) => (tuning && tuning[s - 1] !== OPEN[s - 1] ? noteName(tuning[s - 1]).replace(/-?\d+$/, '') : STR_NAME[s - 1]);

// ---------- storage ----------
const LS = {
  get(k, d) { try { const v = localStorage.getItem('gp:' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('gp:' + k, JSON.stringify(v)); } catch (e) { /* storage off */ } },
};
const DB = (() => {
  let p;
  const open = () => (p = p || new Promise((res, rej) => {
    const r = indexedDB.open('gp', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('songs', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await open();
    return new Promise((res, rej) => {
      const t = d.transaction('songs', mode); const r = fn(t.objectStore('songs'));
      t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error);
    });
  };
  return { all: () => tx('readonly', (s) => s.getAll()), put: (o) => tx('readwrite', (s) => s.put(o)), del: (id) => tx('readwrite', (s) => s.delete(id)) };
})();

// ---------- small UI helpers ----------
let toastT;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), ms); }
function sheet(html) { $('#sheet-box').innerHTML = html; $('#sheet').classList.add('on'); return $('#sheet-box'); }
function closeSheet() { $('#sheet').classList.remove('on'); }
$('#sheet').addEventListener('click', (e) => { if (e.target.id === 'sheet') closeSheet(); });
function showMsg(title, text) {
  const b = sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><button class="btn pri" style="width:100%">ตกลง</button>`);
  b.querySelector('button').onclick = closeSheet;
}
function micError(err) {
  const name = err && err.name;
  if (name === 'NotAllowedError') showMsg('ใช้ไมค์ไม่ได้', 'แอปไม่ได้รับอนุญาตให้ใช้ไมค์ ไปที่ ตั้งค่า → Safari → ไมโครโฟน แล้วเลือก "ถาม" หรือ "อนุญาต" จากนั้นเปิดแอปใหม่');
  else showMsg('ใช้ไมค์ไม่ได้', (err && err.message) || 'เปิดไมค์ไม่สำเร็จ');
}
let wake = null, wakeWanted = false, wakePending = false;
async function keepAwake(on) {
  wakeWanted = on;
  if (!on) {
    const old = wake; wake = null;
    if (old) try { await old.release(); } catch (e) {}
    return;
  }
  if (wake || wakePending || document.hidden || !navigator.wakeLock) return;
  wakePending = true;
  try {
    const lock = await navigator.wakeLock.request('screen');
    if (!wakeWanted || document.hidden) { await lock.release(); return; }
    wake = lock;
    lock.addEventListener('release', () => { if (wake === lock) wake = null; });
  } catch (e) {} finally { wakePending = false; }
}
let micIntent = 0, micOwner = null;
function cancelMicStart(owner) {
  if (micOwner !== owner) return;
  ++micIntent; micOwner = null; mic.stop();
}
async function beginMic(owner, valid) {
  if (micOwner) return false;
  const intent = ++micIntent; micOwner = owner;
  try {
    const ok = await mic.start();
    if (intent !== micIntent) return false;
    if (!ok || !valid() || document.hidden) { mic.stop(); return false; }
    return true;
  } catch (e) {
    if (intent === micIntent && valid() && !document.hidden) micError(e);
    return false;
  } finally { if (intent === micIntent) micOwner = null; }
}
function fitCanvas(cv, maxDpr = 3) {
  const r = cv.getBoundingClientRect(), dpr = Math.min(maxDpr, window.devicePixelRatio || 1);
  const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, W: r.width, H: r.height };
}
function rrect(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
const safeCache = {};
function safeInset(side) {
  if (safeCache[side] == null) {
    const p = document.createElement('div'); p.style.cssText = `position:fixed;left:0;top:0;width:1px;height:env(safe-area-inset-${side});pointer-events:none`;
    document.body.appendChild(p); safeCache[side] = p.getBoundingClientRect().height || 0; p.remove();
  }
  return safeCache[side];
}
function setSw(el, on) { el.classList.toggle('on', !!on); }

// ---------- navigation ----------
let view = 'songs', songRequest = 0;
const piano = initPiano({ beginMic, cancelMicStart, keepAwake, importMidi: (files) => importMidi(files), removeMidi: (id) => removeMidi(id) });
let instrument = 'guitar';
function selectInstrument(name) {
  instrument = name;
  LS.set('instrument', name);
  for (const b of $$('#instruments button')) {
    b.setAttribute('aria-pressed', String(b.dataset.instrument === name));
  }
}
for (const b of $$('#instruments button')) {
  b.addEventListener('click', () => {
    const toPiano = b.dataset.instrument === 'piano';
    if (toPiano && view !== 'piano') show('piano');
    if (!toPiano && view !== 'songs' && view !== 'song') show(S.song ? 'song' : 'songs');
  });
}
function show(v) {
  if (v !== view) ++songRequest;
  if (view === 'song' && v !== 'song') { stopAll(); if (G.on) closeGame(); }
  if (view === 'tuner' && v !== 'tuner') tunerStop();
  if (view === 'metro' && v !== 'metro') metroStop();
  if (view === 'piano' && v !== 'piano') piano.leave();
  view = v;
  if (v === 'piano') selectInstrument('piano');
  if (v === 'song' || v === 'songs') selectInstrument('guitar');
  if (v === 'songs' && typeof renderHome === 'function') { renderHome(); renderEx(); renderBuiltin(); }
  $$('.view').forEach((el) => el.classList.toggle('on', el.id === 'v-' + v));
  if (v === 'piano') piano.enter();
  if (v === 'piano' || location.hash === '#piano' || location.hash === '#guitar') {
    history.replaceState(null, '', location.pathname + location.search + (instrument === 'piano' ? '#piano' : ''));
  }
  $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.v === v || (v === 'song' && b.dataset.v === 'songs')));
}
$$('#tabs button').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.v === 'songs' && S.song && view !== 'song' && view !== 'songs') return show('song');
  if (b.dataset.v === 'songs' && view === 'song') return show('songs');
  show(b.dataset.v);
}));

// ================= LIBRARY =================
let builtin = [];
const LIB = { level: 0, q: '' };
async function loadLibrary() {
  try { builtin = await (await fetch('songs/index.json')).json(); } catch (e) { builtin = []; }
  try { pianoSongs = await (await fetch('data/piano-songs.json?v=21')).json(); } catch (e) { pianoSongs = []; }
  await renderLibrary();
}
const EXK = { x: 'พื้นฐาน', scale: 'สเกล', penta: 'เพนทาโทนิก', chord: 'คอร์ด', arp: 'นิ้วขวา/ซ้าย' };
const KIC = { x: 'เริ่ม', scale: 'สเกล', penta: 'Pent', chord: 'Am', arp: 'pima', g: '♪', m: '♫', s: '♡', h: 'ยุค' };
const isEx = (e) => !e.user && e.kind && e.kind in EXK;
function starsHtml(key) {
  const b = PR.best(key);
  if (!b) return '';
  return `<span class="sr"><span class="st">${'★'.repeat(clamp(Number(b.stars) || 0, 0, 3))}<i>${'★'.repeat(3 - clamp(Number(b.stars) || 0, 0, 3))}</i></span><br><span class="pc">${Number(b.acc) || 0}%</span></span>`;
}
function songCard(e, del, i = 0) {
  const ini = e.user ? (e.title || '?').trim().charAt(0).toUpperCase() : (KIC[e.kind] || '♪');
  const tags = [e.level ? `<span class="tag">${esc(LEVELS[e.level] || e.level)}</span>` : '', e.kind === 'm' ? '<span class="tag">ทำนอง</span>' : '', e.category === 'thai' ? '<span class="tag thai">เพลงไทย</span>' : '', e.kind === 's' ? '<span class="tag sad">ซึ้ง</span>' : '', e.kind === 'h' && e.year ? `<span class="tag hist">${esc(e.year)}</span>` : '', e.tuning === 'D' ? '<span class="tag">สาย 6 = D</span>' : ''].join('');
  const cls = isEx(e) ? 'excard' : 'song';
  return `<button class="${cls}" style="--i:${i}" data-k="${esc(e.key)}"><span class="ic k-${esc(e.kind && (e.kind in EXK || e.kind === 's' || e.kind === 'h') ? e.kind : 'x')}">${esc(ini)}</span><span><span class="t">${esc(e.title)}</span><br><span class="m">${esc(e.composer || '')}${tags}</span></span>${del ? `<span class="x" data-del="${esc(e.id)}" role="button" aria-label="ลบ">×</span>` : starsHtml(e.key)}</button>`;
}
let entries = {};
let userEntries = [];
let pianoSongs = [];
const LIBX = { cat: '' };
async function renderLibrary() {
  let mine = [];
  try { mine = await DB.all(); } catch (e) { mine = []; }
  mine.sort((a, b) => b.added - a.added);
  entries = {};
  userEntries = mine.filter((r) => r.xml).map((r) => ({ key: 'u:' + r.id, id: r.id, title: r.title, composer: r.composer || r.file || '', part: r.part, load: async () => r.xml, user: true }));
  const all = builtin.map((s) => ({ key: 'b:' + s.file, title: s.title, composer: s.composer, level: s.level, kind: s.kind, category: s.category, tuning: s.tuning, year: s.year, y: s.y, era: s.era, desc: s.desc, json: /\.json$/.test(s.file), load: async () => { const r = await fetch('songs/' + s.file); if (!r.ok) throw new Error('load'); return /\.json$/.test(s.file) ? r.json() : r.text(); } }));
  [...userEntries, ...all].forEach((e) => { entries[e.key] = e; });
  $('#mine').innerHTML = userEntries.length ? `<p class="hint" style="margin:10px 2px 8px">เพลงที่นำเข้า</p>` + userEntries.map((e, i) => songCard(e, true, i)).join('') : '';
  // Every song here can also be practised on the piano. Guitar technique drills stay on this side.
  const pianoSong = (e) => ({ ...e, id: e.key, load: async () => {
    const raw = await e.load();
    if (e.json) return raw;
    const s = parseScore(raw, e.user && e.part != null ? { part: e.part } : {});
    return { title: s.title || e.title, composer: s.composer || e.composer, bpm: s.bpm, beats: s.beats, beatType: s.beatType, measures: s.measures.map(m => [m.t, m.len]), notes: s.notes.flatMap(n => [n.t, n.dur, n.midi]) };
  } });
  piano.setLibrary([...all.filter(e => ['m', 's', 'h', 'g'].includes(e.kind) || /^b:0[34]-/.test(e.key)), ...userEntries].map(pianoSong).concat(
    pianoSongs.map((s) => ({ ...s, key: 'p:' + s.file, load: async () => { const r = await fetch('data/piano/' + s.file); if (!r.ok) throw new Error('song ' + r.status); return r.json(); } })),
    mine.filter((r) => r.song).map((r) => ({ key: 'u:' + r.id, title: r.title, composer: 'ไฟล์ MIDI ของฉัน', level: r.level, user: true, midi: r.id, load: async () => r.song }))));
  const be = all.filter((e) => !isEx(e));
  const counts = [0, 0, 0, 0, 0, 0]; be.forEach((e) => { if (e.kind !== 'h') counts[e.level] = (counts[e.level] || 0) + 1; });
  const nSad = be.filter((e) => e.kind === 's').length, nHist = be.filter((e) => e.kind === 'h').length;
  const SPECIAL = { th: ['เพลงไทย', be.filter(e => e.category === 'thai').length], s: ['เพลงซึ้ง', nSad], h: ['ย้อนรอยประวัติศาสตร์', nHist] };
  $('#lv').innerHTML = [0, 'th', 's', 'h', 1, 2, 3, 4, 5].map((l) => `<button data-lv="${l}" class="${String(LIB.level) === String(l) ? 'on' : ''}">${SPECIAL[l] ? SPECIAL[l][0] : l ? esc(LEVELS[l]) : 'ทั้งหมด'} <span>${SPECIAL[l] ? SPECIAL[l][1] : l ? counts[l] : be.length - nHist}</span></button>`).join('');
  const ex = all.filter(isEx);
  const cc = {}; ex.forEach((e) => { cc[e.kind] = (cc[e.kind] || 0) + 1; });
  $('#cat').innerHTML = [['', 'ทั้งหมด', ex.length], ...Object.keys(EXK).map((k) => [k, EXK[k], cc[k] || 0])].map(([k, l, n]) => `<button data-cat="${k}" class="${LIBX.cat === k ? 'on' : ''}">${esc(l)} <span>${n}</span></button>`).join('');
  renderBuiltin(); renderEx(); renderHome();
}
function renderEx() {
  const order = Object.keys(EXK);
  const ex = Object.values(entries).filter((e) => isEx(e) && (!LIBX.cat || e.kind === LIBX.cat)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.level - b.level);
  let html = '', cur = null, i = 0;
  for (const e of ex) {
    if (e.kind !== cur) { cur = e.kind; html += `<p class="hint lvh">${esc(EXK[cur])}</p>`; }
    html += songCard(e, false, i++);
  }
  $('#exlist').innerHTML = html;
}
function renderBuiltin() {
  const be = Object.values(entries).filter((e) => !e.user && !isEx(e));
  const q = LIB.q.trim().toLowerCase();
  let list = be.filter((e) => (LIB.level === 'th' ? e.category === 'thai' : LIB.level === 'h' ? e.kind === 'h' : e.kind !== 'h' && (!LIB.level || (LIB.level === 's' ? e.kind === 's' : e.level === LIB.level))) && (!q || (e.title + ' ' + e.composer).toLowerCase().includes(q)));
  let html = '', cur = -1, i = 0;
  if (LIB.level === 'h') {
    list = list.slice().sort((a, b) => a.y - b.y);
    html += '<p class="hint" style="margin:6px 2px 4px">เดินทางจากเพลงที่เก่าที่สุดในโลก จนถึงยุคกีตาร์คลาสสิกสมัยใหม่ แตะเพลงเพื่ออ่านเรื่องราวของยุคนั้น</p>';
    for (const e of list) {
      if (e.era !== cur) { cur = e.era; html += `<p class="hint lvh">${esc(cur)}</p>`; }
      html += songCard(e, false, i++);
    }
  } else for (const e of list) {
    if (e.level !== cur) { cur = e.level; html += `<p class="hint lvh">ระดับ ${cur} • ${esc(LEVELS[cur] || '')}</p>`; }
    html += songCard(e, false, i++);
  }
  $('#builtin').innerHTML = html || '<p class="hint" style="padding:16px 2px">ไม่พบเพลงที่ค้นหา</p>';
  $('#lib-count').textContent = `${list.length} เพลง`;
}
$('#cat').addEventListener('click', (e) => { const b = e.target.closest('[data-cat]'); if (!b) return; LIBX.cat = b.dataset.cat; $$('#cat button').forEach((x) => x.classList.toggle('on', x === b)); renderEx(); });
$('#tabs2').addEventListener('click', (e) => {
  const b = e.target.closest('[data-p]'); if (!b) return;
  $$('#tabs2 button').forEach((x) => x.classList.toggle('on', x === b));
  $('#tabs2').classList.toggle('r', b.dataset.p === 'songs');
  $('#pane-ex').classList.toggle('on', b.dataset.p === 'ex'); $('#pane-songs').classList.toggle('on', b.dataset.p === 'songs');
  LS.set('pane', b.dataset.p);
});
if (LS.get('pane', 'ex') === 'songs') $('#tabs2 [data-p=songs]').click();
// ---------- home: goal ring, streak, level, week ----------
function renderHome() {
  const min = PR.todayMinutes(), goal = PR.goal(), st = PR.streak(), L = PR.levelInfo();
  $('#h-min').textContent = min; $('#h-goal').textContent = `/${goal} นาที`;
  $('#ring-fg').style.strokeDashoffset = 207.3 * (1 - Math.min(1, min / goal));
  $('#h-streak').querySelector('b').textContent = st; $('#h-streak').classList.toggle('hot', st > 0);
  $('#h-stars').textContent = '★ ' + PR.totalStars();
  $('#h-lv').textContent = 'Lv ' + L.lv; $('#h-bar').style.width = Math.round(L.pct * 100) + '%'; $('#h-xp').textContent = `${L.into} / ${L.need} XP ถึงเลเวลถัดไป`;
  const wk = PR.week(), mx = Math.max(goal, ...wk.map((d) => d.min));
  const WD = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];
  $('#h-week').innerHTML = wk.map((d, i) => `<i class="${d.min ? 'on' : ''} ${i === 6 ? 'today' : ''}" style="height:${Math.max(4, (d.min / mx) * 30)}px"><span>${WD[d.wd]}</span></i>`).join('');
  const last = PR.last(), le = last && entries[last.key];
  $('#cont').hidden = !le; if (le) $('#cont-t').textContent = le.title;
}
$('#cont').addEventListener('click', () => { const l = PR.last(); if (l && entries[l.key]) openSong(entries[l.key]); });
$('#hero').addEventListener('click', () => {
  const b = sheet(`<h2>เป้าซ้อมต่อวัน</h2><p>เลือกจำนวนนาทีที่อยากซ้อมทุกวัน วงแหวนจะเต็มเมื่อถึงเป้า</p><div class="chips" style="justify-content:flex-start">${[5, 10, 15, 20, 30, 45, 60].map((m) => `<button data-g="${m}" class="${PR.goal() === m ? 'on' : ''}">${m} นาที</button>`).join('')}</div><button class="btn" style="width:100%;margin-top:14px">ปิด</button>`);
  b.querySelectorAll('[data-g]').forEach((x) => { x.onclick = () => { PR.setGoal(Number(x.dataset.g)); closeSheet(); renderHome(); }; });
  b.querySelector('.btn').onclick = closeSheet;
});
// ---------- effects: confetti, level-up, fanfare ----------
const FX = { parts: [], raf: 0 };
function confetti(n = 120) {
  const cv = $('#fx'); const W0 = innerWidth;
  const cols = ['#efc77e', '#ff6b5b', '#6fdc8c', '#5ec8ff', '#c792ff', '#ffe066'];
  for (let i = 0; i < n; i++) FX.parts.push({ x: W0 / 2 + (Math.random() - 0.5) * 80, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 13 - 4, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4, c: cols[i % cols.length], s: 5 + Math.random() * 6, life: 0 });
  if (!FX.raf) FX.raf = requestAnimationFrame(fxLoop);
}
function fxLoop() {
  const cv = $('#fx'); const { g, W: Wd, H } = fitCanvas(cv);
  g.clearRect(0, 0, Wd, H);
  FX.parts = FX.parts.filter((p) => p.y < H + 30 && p.life < 240);
  for (const p of FX.parts) {
    p.life++; p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
    g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore();
  }
  FX.raf = FX.parts.length ? requestAnimationFrame(fxLoop) : 0;
  if (!FX.raf) g.clearRect(0, 0, Wd, H);
}
function fanfare() { const c = getCtx(); const t = c.currentTime + 0.05; [60, 64, 67, 72].forEach((m, i) => pluck(m, t + i * 0.09, 0.6, 0.35)); }
PR.onProgress((ev) => {
  if (ev.type === 'level') {
    const d = document.createElement('div'); d.className = 'lvup'; d.innerHTML = `เลเวลอัป!<b>Lv ${ev.lv}</b>`;
    document.body.appendChild(d); setTimeout(() => d.remove(), 2500); confetti(160);
  }
  if (ev.type === 'goal') toast('ถึงเป้าซ้อมวันนี้แล้ว! +50 XP', 3500);
  if (view === 'songs' && (ev.type !== 'tick' || Math.random() < 0.1)) renderHome();
});
setInterval(() => {
  if (document.hidden) return;
  if (S.playing || W.on || (G.run && !G.paused) || M.on || T.on || piano.practicing()) PR.tickPractice();
}, 1000);
$('#lv').addEventListener('click', (e) => { const b = e.target.closest('[data-lv]'); if (!b) return; LIB.level = ['th','s','h'].includes(b.dataset.lv) ? b.dataset.lv : Number(b.dataset.lv); $$('#lv button').forEach((x) => x.classList.toggle('on', x === b)); renderBuiltin(); });
$('#q').addEventListener('input', (e) => { LIB.q = e.target.value; renderBuiltin(); });
document.addEventListener('click', async (ev) => {
  const del = ev.target.closest('[data-del]');
  if (del) {
    ev.stopPropagation();
    const e = entries['u:' + del.dataset.del];
    const b = sheet(`<h2>ลบเพลงนี้?</h2><p>${esc(e ? e.title : '')}</p><div class="row"><button class="btn" style="flex:1">ยกเลิก</button><button class="btn pri" style="flex:1">ลบ</button></div>`);
    const [no, yes] = b.querySelectorAll('button');
    no.onclick = closeSheet;
    yes.onclick = async () => { await DB.del(del.dataset.del); closeSheet(); renderLibrary(); };
    return;
  }
  const card = ev.target.closest('button[data-k]');
  if (card && entries[card.dataset.k]) openSong(entries[card.dataset.k]);
});

function pickPart(parts, def) {
  return new Promise((res) => {
    const b = sheet(`<h2>เลือกแนวที่จะฝึก</h2><p>ไฟล์นี้มีหลายแนว เลือกแนวกีตาร์</p><div class="opts">${parts.slice().sort((a, b) => (b.index === def) - (a.index === def)).map((p) => `<button data-i="${p.index}">${esc(p.name)}${p.index === def ? ' <span class="tag">แนะนำ</span>' : ''}<br><span class="hint">${p.noteCount} โน้ต</span></button>`).join('')}</div><button class="btn" style="width:100%">ยกเลิก</button>`);
    b.querySelectorAll('[data-i]').forEach((x) => { x.onclick = () => { closeSheet(); res(Number(x.dataset.i)); }; });
    b.querySelector('.btn').onclick = () => { closeSheet(); res(null); };
  });
}
// MIDI files become piano practice songs. They stay in this browser only.
async function importMidi(files) {
  const ids = new Set(), failed = [];
  for (const f of files) {
    try {
      if (f.size > 2e6) throw new Error('size');
      const title = f.name.replace(/\.midi?$/i, '').replace(/[_]+/g, ' ').trim().slice(0, 80) || 'MIDI';
      const song = midiSong(new Uint8Array(await f.arrayBuffer()), title);
      let h = 7; for (const x of song.notes) h = (Math.imul(h, 31) + Math.round(x * 1000)) | 0;
      const id = 'm' + (h >>> 0).toString(36) + song.notes.length.toString(36); // the same file twice is one song
      await DB.put({ id, title, song, level: levelOf(song), added: Date.now() + ids.size, file: f.name });
      ids.add(id);
    } catch (e) { failed.push(f.name); }
  }
  if (ids.size) { await renderLibrary(); try { navigator.storage?.persist?.(); } catch (e) { /* optional */ } }
  return { added: ids.size, failed };
}
async function removeMidi(id) { await DB.del(id); await renderLibrary(); }
async function importFile(f) {
  try {
    const xml = await readScoreFile(f);
    const info = readScoreInfo(xml);
    let part = info.defaultPart;
    const cands = info.parts.filter((p) => p.noteCount > 0);
    if (!cands.length) throw new Error('ไม่พบโน้ตในไฟล์นี้');
    if (cands.length > 1) { part = await pickPart(cands, info.defaultPart); if (part == null) return; }
    const song = parseScore(xml, { part });
    if (!song.notes.length) throw new Error('ไม่พบโน้ตที่เล่นบนกีตาร์ได้ในแนวนี้');
    const rec = { id: Date.now().toString(36), title: song.title, composer: song.composer, xml, part, added: Date.now(), file: f.name };
    await DB.put(rec);
    await renderLibrary();
    await openSong(entries['u:' + rec.id]);
    toast(song.dropped ? `นำเข้าแล้ว (ข้ามโน้ตที่เล่นบนกีตาร์ไม่ได้ ${song.dropped} ตัว)` : `นำเข้าแล้ว: ${song.notes.length} โน้ต`);
  } catch (err) { showMsg('นำเข้าไม่สำเร็จ', err.message || String(err)); }
}
$('#file').addEventListener('change', (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) importFile(f); });

// ================= SONG VIEW =================
const S = { song: null, entry: null, beat: 0, mode: 'listen', speed: 1, loop: false, la: 0, lb: 0, sound: true, click: LS.get('practice-click', false) === true, count: true, playing: false, ppb: 80, barSet: new Set(), xml: '', cfg: {} };
const P = { segs: [{ time0: 0, beat0: 0 }], idx: 0, clickNext: 0, timer: 0, srcs: [], end: null };

async function openSong(entry) {
  if (!entry) return;
  const request = ++songRequest;
  stopAll(); if (G.on) closeGame();
  let xml;
  try { xml = await entry.load(); } catch (e) { if (request === songRequest) showMsg('เปิดเพลงไม่ได้', 'โหลดไฟล์เพลงไม่สำเร็จ ลองต่ออินเทอร์เน็ตแล้วเปิดใหม่'); return; }
  if (request !== songRequest) return;
  const cfg = LS.get('song:' + entry.key, {});
  let song;
  try { song = entry.json ? songFromJson(xml, { octave: cfg.octave === 'auto' || cfg.octave == null ? 0 : cfg.octave }) : parseScore(xml, { part: entry.part, octave: cfg.octave ?? 'auto' }); } catch (e) { return showMsg('เปิดเพลงไม่ได้', e.message); }
  if (!song.tuning) song.tuning = OPEN;
  if (entry.kind === 'x' && !song.kind) song.kind = 'x';
  if (!song.notes.length) return showMsg('เปิดเพลงไม่ได้', 'ไม่พบโน้ตที่เล่นบนกีตาร์ได้');
  Object.assign(S, { song, entry, xml, cfg, beat: 0, speed: cfg.speed || 1, loop: !!cfg.loop, la: 0, lb: song.measures.length - 1 });
  if (cfg.la != null && cfg.la < song.measures.length) S.la = cfg.la;
  if (cfg.lb != null && cfg.lb < song.measures.length && cfg.lb >= S.la) S.lb = cfg.lb;
  S.barSet = new Set(song.measures.map((m) => m.t.toFixed(3)));
  { const lastOn = {}; for (let i = song.notes.length - 1; i >= 0; i--) { const n = song.notes[i], nx = lastOn[n.string]; n.ring = nx != null && nx > n.t + 1e-6 ? Math.min(n.dur, nx - n.t) : n.dur; if (!(nx != null && Math.abs(nx - n.t) < 1e-6)) lastOn[n.string] = n.t; } }
  FB.key = '';
  S.ppb = 80;
  S.tabLayout = createTabLayout(song.notes, song.total, S.ppb);
  $('#s-title').textContent = song.title;
  $('#s-comp').textContent = [song.composer, `${song.notes.length} โน้ต`, entry.level ? 'ระดับ ' + LEVELS[entry.level] : ''].filter(Boolean).join(' • ');
  $('#s-tune').style.display = song.tuningName === 'D' ? 'block' : 'none';
  if (!song.desc && entry.desc) song.desc = entry.desc;
  $('#s-desc').textContent = (entry.year ? entry.year + ' • ' : '') + (song.desc || '');
  const chordMode = !!song.chords?.length;
  $('#v-song').classList.toggle('chord-mode', chordMode);
  $('#chord-coach').hidden = !chordMode;
  $('#fbcard').classList.toggle('on', !!song.kind && !chordMode);
  COACH.key = ''; COACH.song = null; COACH.models.clear();
  PR.setLast(entry.key, song.title);
  $('#spd').value = Math.round(S.speed * 100);
  setMode('listen');
  syncSongUI();
  show('song');
  if (S.loop) S.beat = song.measures[S.la].t;
  if(chordMode)drawChordCoach(S.beat);
  $('#v-song').scrollTop=0;
}
function saveCfg() { if (!S.entry) return; Object.assign(S.cfg, { speed: S.speed, loop: S.loop, la: S.la, lb: S.lb }); LS.set('song:' + S.entry.key, S.cfg); }
function syncPracticeClick() {
  setSw($('#o-click'), S.click);
  const b=$('#practice-click'); b.classList.toggle('on',S.click); b.setAttribute('aria-pressed',String(S.click));
  b.textContent='เมโทรนอม '+(S.click?'เปิด':'ปิด');
  updateWaitRhythm();
}
function syncSongUI() {
  const s = S.song;
  $('#spd-l').textContent = Math.round(S.speed * 100) + '%';
  $('#s-bpm').textContent = `${Math.round(s.bpm * S.speed)} BPM • ${s.beats}/${s.beatType}`;
  setSw($('#o-loop'), S.loop); setSw($('#o-sound'), S.sound); syncPracticeClick(); setSw($('#o-count'), S.count);
  $('#loop-range').style.opacity = S.loop ? 1 : 0.45;
  $('#la').textContent = S.la + 1; $('#lb').textContent = S.lb + 1;
  setPlayIcon();
}
function setPlayIcon() {
  const on = S.playing || W.on;
  $('#play').innerHTML = on ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>' : '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
  $('#play').setAttribute('aria-label', on ? 'หยุด' : 'เล่น');
}
const bps = () => (S.song.bpm * S.speed) / 60; // quarter-notes per second
function beatAt(t) { let seg = P.segs[0]; for (const s of P.segs) if (s.time0 <= t) seg = s; return seg.beat0 + (t - seg.time0) * (P.B || bps()); }
function loopRange() { if (!S.loop) return [0, S.song.total]; const ms = S.song.measures; return [ms[S.la].t, ms[S.lb].t + ms[S.lb].len]; }
function firstIdx(beat) { const n = S.song.notes; let lo = 0, hi = n.length; while (lo < hi) { const m = (lo + hi) >> 1; if (n[m].t < beat - 1e-6) lo = m + 1; else hi = m; } return lo; }
function measureAt(beat) { const ms = S.song.measures; let lo = 0, hi = ms.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (ms[m].t <= beat + 1e-6) lo = m; else hi = m - 1; } return lo; }

function play(withCount = S.count) {
  const c = unlockAudio();
  metroStop();
  const song = S.song, [la, lb] = loopRange();
  let start = S.beat;
  if (start >= lb - 1e-6 || start < la - 1e-6) start = la;
  S.beat = start;
  const now = c.currentTime, step = 4 / song.beatType;
  let lead = 0.08;
  P.clicks = [];
  if (withCount) { for (let k = 0; k < song.beats; k++) P.clicks.push(click(now + lead + (k * step) / bps(), k === 0)); lead += (song.beats * step) / bps(); }
  P.B = bps();
  P.segs = [{ time0: now + lead, beat0: start }];
  P.metro = {}; P.metro.clock = practiceClock(start,now+lead,S.loop,P.B);
  P.idx = firstIdx(start); P.clickNext = Math.ceil(start / step - 1e-6) * step; P.end = null; P.srcs = [];
  S.playing = true;
  clearInterval(P.timer); P.timer = setInterval(tick, 25); tick();
  { clearTimeout(P.warm); const ms = [...new Set(song.notes.slice(P.idx).map((n) => n.midi))]; const w = () => { if (!S.playing || !ms.length) return; warmPluck(ms.shift()); P.warm = setTimeout(w, 40); }; P.warm = setTimeout(w, 40); }
  setPlayIcon(); keepAwake(true); updateWaitRhythm();
  clearTimeout(P.watch);
  P.watch = setTimeout(() => { if (S.playing && !audioRunning()) { pause(); toast('เปิดเสียงไม่สำเร็จ แตะ ▶ อีกครั้ง (ถ้ายังไม่ได้ ให้ปิดแอปแล้วเปิดใหม่)', 4500); } }, 1200);
}
function tick() {
  const c = getCtx(), now = c.currentTime, hz = now + 0.25, song = S.song, [la, lb] = loopRange(), B = P.B, step = 4 / song.beatType;
  if (S.click) tickPracticeClock(P.metro,now,0.72);
  for (let guard = 0; guard < 512; guard++) {
    const seg = P.segs[P.segs.length - 1], n = song.notes[P.idx];
    const inRange = n && n.t < lb - 1e-6;
    const eb = inRange ? n.t : lb;
    const tm = seg.time0 + (eb - seg.beat0) / B;
    if (tm > hz) break;
    if (!inRange) {
      if (S.loop) {
        P.segs.push({ time0: tm, beat0: la }); if (P.segs.length > 3) P.segs.shift();
        P.idx = firstIdx(la); P.clickNext = Math.ceil(la / step - 1e-6) * step;
        continue;
      }
      P.end = tm; break;
    }
    if (S.sound && tm >= now - 0.02) P.srcs.push({ s: pluck(n.midi, tm, (n.ring ?? n.dur) / B, 0.42), t: tm });
    P.idx++;
  }
  P.srcs = P.srcs.filter((x) => x.t > now - 5);
  P.clicks = P.clicks.filter(s => !s.gpEnded);
  for (const s of P.clicks) s.onended = () => { s.gpEnded = true; };
  if (P.end != null && now > P.end + 0.25) { pause(); S.beat = lb; }
}
function pause() {
  if (!S.playing) return;
  const now = getCtx().currentTime, heard = heardNow();
  clearInterval(P.timer); clearTimeout(P.warm); clearTimeout(P.watch); S.playing = false;
  S.beat = clamp(Math.max(beatAt(heard), P.segs[0].beat0), 0, S.song.total);
  for (const x of P.srcs) { try { x.s.stop(); } catch (e) {} }
  for (const s of P.clicks || []) { try { s.stop(); } catch (e) {} }
  P.srcs = []; P.clicks = []; if(P.metro){stopClicks(P.metro);P.metro=null;}
  setPlayIcon(); keepAwake(false); updateWaitRhythm();
}
function restartIfPlaying() { if (S.playing) { pause(); play(false); } }
function stopAll() { pause(); waitStop(); }

$('#play').addEventListener('click', () => {
  if (!S.song) return;
  if (S.mode === 'wait') { if (W.on || micOwner === 'wait') waitStop(); else waitStart(); return; }
  if (S.playing) pause(); else play();
});
$('#rew').addEventListener('click', () => { const was = S.playing; pause(); S.beat = loopRange()[0]; if (W.on) waitJump(); if (was) play(false); });
$('#back').addEventListener('click', () => show('songs'));
$('#spd').addEventListener('input', (e) => { S.speed = e.target.value / 100; syncSongUI(); saveCfg(); });
$('#spd').addEventListener('change', () => { restartIfPlaying(); if(W.on&&S.click) startWaitClock(); });
$('#o-loop').addEventListener('click', () => { S.loop = !S.loop; if (S.loop) { const [a, b] = loopRange(); if (S.beat < a || S.beat >= b) S.beat = a; } syncSongUI(); saveCfg(); restartIfPlaying(); if (W.on) waitJump(); });
$('#o-sound').addEventListener('click', () => { S.sound = !S.sound; syncSongUI(); });
function togglePracticeClick(){
  if(!S.song)return;
  S.click=!S.click;LS.set('practice-click',S.click);
  if(S.click){
    if(S.playing||W.on){const c=getCtx();if(c.state!=='running')c.resume().catch(()=>{});}
    if(W.on){restoreDuplexAudio();startWaitClock();}
    else if(S.playing&&P.metro?.clock){const now=getCtx().currentTime,c=P.metro.clock;c.cycle=0;c.index=0;c.when=Math.max(c.when,now+0.01);tickPracticeClock(P.metro,now,0.72);}
  }else{if(P.metro)stopClicks(P.metro);stopWaitClock();}
  syncPracticeClick();
}
$('#o-click').addEventListener('click',togglePracticeClick);
$('#practice-click').addEventListener('click',togglePracticeClick);
$('#practice-test').addEventListener('click',()=>{
  // A separate user gesture can unlock audio after iOS microphone permission.
  const c=W.on?restoreDuplexAudio():unlockAudio();
  const t=c.currentTime+0.025;
  if(W.on&&S.click){startWaitClock();}
  else {practiceClick(t,true,0.85);practiceClick(t+0.28,false,0.85);}
  if(W.on) updateWaitRhythm();
  toast(c.state==='running'?'ส่งเสียงทดสอบแล้ว • หากไม่ได้ยิน ลองเพิ่มเสียงหรือใช้หูฟัง':'เสียงยังถูกพักอยู่ • แตะทดสอบอีกครั้งหลังอนุญาตไมค์',3500);
});
$('#o-count').addEventListener('click', () => { S.count = !S.count; syncSongUI(); });
$$('[data-l]').forEach((b) => b.addEventListener('click', () => {
  const n = S.song.measures.length, k = b.dataset.l;
  if (k === 'a-') S.la = Math.max(0, S.la - 1);
  if (k === 'a+') S.la = Math.min(n - 1, S.la + 1);
  if (k === 'b-') S.lb = Math.max(0, S.lb - 1);
  if (k === 'b+') S.lb = Math.min(n - 1, S.lb + 1);
  if (S.lb < S.la) { if (k[0] === 'a') S.lb = S.la; else S.la = S.lb; }
  if (!S.loop) S.loop = true;
  const [a, bb] = loopRange(); if (S.beat < a || S.beat >= bb) S.beat = a;
  syncSongUI(); saveCfg(); restartIfPlaying(); if (W.on) waitJump();
}));

function setMode(m) {
  if (m === 'game') { openGame(); return; }
  if (m !== S.mode) { stopAll(); }
  S.mode = m;
  $$('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === m));
  $('#waitbox').classList.toggle('on', m === 'wait');
  if (m === 'wait') { $('#w-heard').textContent = 'แตะ ▶ เพื่อเริ่มฟังไมค์'; $('#w-prog').textContent = ''; }
  setPlayIcon();
}
$$('#mode button').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.m)));

$('#s-more').addEventListener('click', () => {
  const s = S.song, oct = S.cfg.octave ?? 'auto';
  const chip = (v, l) => `<button data-o="${v}" class="${String(oct) === String(v) ? 'on' : ''}">${l}</button>`;
  const b = sheet(`<h2>ตั้งค่าเพลง</h2><p>${s.notes.length} โน้ต • ${s.measures.length} ห้อง${s.dropped ? ` • ข้ามโน้ตที่เล่นไม่ได้ ${s.dropped} ตัว` : ''}${s.hadTab ? ' • ใช้ตำแหน่งนิ้วจากไฟล์' : ' • แอปเลือกตำแหน่งนิ้วให้'}</p>
    <p style="margin-bottom:6px">ระดับเสียง (ถ้าโน้ตสูง/ต่ำผิดไปหนึ่งช่วงคู่แปด)</p>
    <div class="chips" style="justify-content:flex-start;margin-bottom:14px">${chip(-1, 'ต่ำลง')}${chip('auto', 'อัตโนมัติ')}${chip(1, 'สูงขึ้น')}</div>
    ${s.source ? `<p class="hint" style="margin-bottom:12px">ที่มาโน้ต: ${esc(s.source.site)}${s.source.original ? ' • ' + esc(s.source.original) : ''}${s.source.maintainer ? ' • ทำโน้ตโดย ' + esc(s.source.maintainer) : ''}${s.source.license ? ' • สัญญาอนุญาต ' + esc(s.source.license) : ''}${S.entry.kind === 'm' ? ' • แอปดึงเฉพาะทำนองมาเรียบเรียงเป็นเส้นเดียวสำหรับกีตาร์' : ''}</p>` : ''}
    ${s.parts.filter((p) => p.noteCount).length > 1 && S.entry.user ? '<button class="btn" id="m-part" style="width:100%;margin-bottom:8px">เปลี่ยนแนวที่ฝึก</button>' : ''}
    <button class="btn" id="m-close" style="width:100%">ปิด</button>`);
  b.querySelectorAll('[data-o]').forEach((x) => { x.onclick = () => { S.cfg.octave = x.dataset.o === 'auto' ? 'auto' : Number(x.dataset.o); LS.set('song:' + S.entry.key, S.cfg); closeSheet(); openSong(S.entry); }; });
  b.querySelector('#m-close').onclick = closeSheet;
  const mp = b.querySelector('#m-part');
  if (mp) mp.onclick = async () => {
    const part = await pickPart(s.parts.filter((p) => p.noteCount), s.part);
    if (part == null) return;
    const all = await DB.all(); const rec = all.find((r) => r.id === S.entry.id);
    if (rec) { rec.part = part; await DB.put(rec); await renderLibrary(); openSong(entries['u:' + rec.id]); }
  };
});

// ---- tab drawing ----
let dragX = null;
const tw = $('#tabwrap');
tw.addEventListener('pointerdown', (e) => { if (!S.song) return; if (S.playing) pause(); dragX = e.clientX; tw.setPointerCapture(e.pointerId); });
tw.addEventListener('pointermove', (e) => { if (dragX == null) return; S.beat = clamp(S.tabLayout.beat(S.tabLayout.x(S.beat) - (e.clientX - dragX)), 0, S.song.total); dragX = e.clientX; });
const endDrag = () => { if (dragX == null) return; dragX = null; if (W.on) waitJump(); };
tw.addEventListener('pointerup', endDrag); tw.addEventListener('pointercancel', endDrag);

// Only the notes of the latest pluck light up (bright at the pluck, then a steady glow) and only while
// that string still rings; as soon as anything new is plucked, older notes go dark.
const FLASH_S = 0.3;
function flash(n, beat) {
  if (!S.playing || audioNow() < P.segs[0].time0) return 0;
  const d = beat - n.t; if (d < -0.01 || d >= (n.ring ?? n.dur) - 0.015) return 0;
  const k = firstIdx(beat + 0.011) - 1; if (k < 0 || Math.abs(S.song.notes[k].t - n.t) > 1e-6) return 0;
  return 0.4 + 0.6 * Math.max(0, 1 - Math.max(0, d) / (FLASH_S * bps()));
}
function mix(hex, a) { const v = parseInt(hex.slice(1), 16), r = v >> 16, gg = (v >> 8) & 255, b = v & 255, f = (c) => Math.round(c + (255 - c) * a * 0.75); return `rgb(${f(r)},${f(gg)},${f(b)})`; }
function drawTab() {
  const cv = $('#tab');
  const { g, W: Wd, H } = fitCanvas(cv, 2);
  const song = S.song, now = S.playing ? heardNow() : audioNow();
  let beat = S.beat, countIn = 0;
  if (S.playing) {
    if (now < P.segs[0].time0) { beat = P.segs[0].beat0; countIn = Math.ceil(((P.segs[0].time0 - now) * bps()) / (4 / song.beatType)); }
    else beat = beatAt(now);
    S.beat = beat;
  } else if (W.on && W.anim != null && dragX == null) { const l=S.tabLayout, d=l.x(W.anim)-l.x(S.beat); S.beat=Math.abs(d)<0.5?W.anim:l.beat(l.x(S.beat)+d*0.4); beat=S.beat; }
  g.fillStyle = '#120c0a'; g.fillRect(0, 0, Wd, H);
  const compact=!!song.chords?.length;
  const top = compact?26:34, bot = H - 18, gap = (bot - top) / 5, px = Math.round(Wd * 0.28), ppb = S.ppb;
  const noteH=compact?Math.min(24,Math.max(16,gap-4)):24, halfH=noteH/2;
  const layout = S.tabLayout, origin = layout.x(beat), at = t => px + layout.x(t) - origin;
  const b0 = layout.beat(origin - px), b1 = layout.beat(origin + Wd - px);
  if (S.loop) { const [a, b] = loopRange(); g.fillStyle = 'rgba(239,199,126,.07)'; g.fillRect(at(a), top - 12, at(b)-at(a), bot - top + 24); }
  for (let s = 1; s <= 6; s++) { const y = top + (s - 1) * gap; g.strokeStyle = STR_COL[s - 1] + '66'; g.lineWidth = 0.8 + s * 0.3; g.beginPath(); g.moveTo(0, y); g.lineTo(Wd, y); g.stroke(); }
  g.font = '600 12px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let k = Math.max(0, measureAt(b0 - 1)); k < song.measures.length; k++) {
    const m = song.measures[k]; if (m.t > b1) break; if (m.t < b0 - 1) continue;
    const x = at(m.t);
    g.strokeStyle = '#5a463c'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.stroke();
    g.fillStyle = '#8a7464'; g.fillText(String(k + 1), x + 10, top - 18);
  }
  g.fillStyle = '#efc77e'; g.fillRect(px - 1.5, top - 14, 3, bot - top + 28);
  const notes = layout.visual;
  let lo=0, hi=notes.length;
  while(lo<hi){const m=(lo+hi)>>1;if(notes[m].t<b0-8)lo=m+1;else hi=m;}
  let i=lo;
  const target = W.on ? W.groups[W.gi] : null;
  const tset = target ? new Set(target.notes.map((n) => n.id)) : null;
  for (; i < notes.length; i++) {
    const n = notes[i]; if (n.t > b1 + 0.5) break;
    if (n.t + n.dur < b0) continue;
    const x = at(n.t), y = top + (n.string - 1) * gap, col = STR_COL[n.string - 1];
    const ring = n.ring ?? n.dur, past = n.t + ring < beat - 1e-3 && !tset;
    g.strokeStyle = col + (past ? '22' : '55'); g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.max(0, at(n.t+ring)-x-14), y); g.stroke();
    const txt=n.label,w=n.width, selected=!!tset && n.ids.some(id=>tset.has(id));
    const fl = S.playing ? flash(n, beat) : 0;
    let fill = past ? '#3a2a24' : col;
    if (selected) fill = n.ids.every(id=>W.heard.has(id)) ? '#ffffff' : col;
    else if (W.on && n.t < (target ? target.t : 1e9) - 1e-3) fill = '#3a2a24';
    if (fl > 0) { const e = 4 + 6 * fl; g.globalAlpha = 0.35 * fl; rrect(g, x - w / 2 - e, y - halfH - e, w + e * 2, noteH + e * 2, 7 + e); g.fillStyle = col; g.fill(); g.globalAlpha = 1; fill = mix(col, fl); }
    rrect(g, x - w / 2, y - halfH, w, noteH, 7); g.fillStyle = fill; g.fill();
    if (selected) { const pulse = 2 + Math.sin(now * 6); g.strokeStyle = '#fff'; g.lineWidth = 2; rrect(g, x - w / 2 - pulse, y - halfH - pulse, w + pulse * 2, noteH + pulse * 2, 9); g.stroke(); }
    g.fillStyle = past ? '#8a7464' : '#1a0f0a'; g.font = '700 15px -apple-system,system-ui,sans-serif'; g.fillText(txt, x, y + 1);
  }
  g.font = '600 11px -apple-system,system-ui,sans-serif'; g.textAlign = 'left';
  for (let s = 1; s <= 6; s++) { g.fillStyle = '#120c0acc'; g.fillRect(0, top + (s - 1) * gap - 8, 18, 16); g.fillStyle = STR_COL[s - 1]; g.fillText(strName(s, song.tuning), 5, top + (s - 1) * gap + 1); }
  if (countIn > 0) { g.fillStyle = 'rgba(18,12,10,.6)'; g.fillRect(0, 0, Wd, H); g.fillStyle = '#efc77e'; g.font = '700 72px -apple-system,system-ui,sans-serif'; g.textAlign = 'center'; g.fillText(String(countIn), Wd / 2, H / 2); }
  if (song.chords?.length) drawChordCoach(chordDisplayBeat(beat,target,dragX!=null));
  else if (song.kind) drawFretboard(beat, tset);
  drawBursts(g, now, px, top, gap, beat, ppb);
  const mi = measureAt(Math.min(beat, song.total - 1e-3)), pos = `ห้อง ${mi + 1} / ${song.measures.length}`;
  if (pos !== S.posTxt) { S.posTxt = pos; $('#s-pos').textContent = pos; }
}

// ---- fretboard diagram for exercises (scale pattern / chord shape) ----
function chordAt(beat) { const cs = S.song.chords || []; let c = null, nx = null; for (let i = 0; i < cs.length; i++) { if (cs[i].t <= beat + 1e-3) { c = cs[i]; nx = cs[i + 1] || null; } } return [c, nx || cs[0] || null]; }
// Beginner-facing chord view; generated from the actual score, not an image.
const COACH={key:'',song:null,models:new Map()};
function drawChordCoach(beat) {
  const song=S.song, cs=song.chords;
  const i=chordIndex(song,beat);if(i<0)return;
  if(COACH.song!==song){COACH.song=song;COACH.models.clear();COACH.key='';}
  if(COACH.key===String(i))return;
  COACH.key=String(i);
  let model=COACH.models.get(i);if(!model){model=chordModel(song,cs[i].t);COACH.models.set(i,model);}
  if(!model)return;
  const {cur,next,prev,lanes,fingers,start,continuous,first,last,barre,midis}=model;
  $('#cc-name').textContent=cur.name;
  $('#cc-step').textContent='ช่วง '+(i+1)+' / '+cs.length;
  $('#cc-next').textContent=next?'ถัดไป '+next.name:'คอร์ดสุดท้าย';
  $('#cc-seq').innerHTML=[prev&&[prev.name,false],[cur.name,true],next&&[next.name,false]].filter(Boolean).map(([n,active])=>'<span class="cc-chip'+(active?' active':'')+'">'+esc(n)+'</span>').join('<span class="cc-arrow" aria-hidden="true">›</span>');
  const pitchNames=[...new Set(midis.map(m=>noteName(m).replace(/-?\d+$/,'')))];
  $('#cc-notes').textContent=pitchNames.join(' · ');
  const hand=['','นิ้วชี้','นิ้วกลาง','นิ้วนาง','นิ้วก้อย'];
  const fingerText=fingers?[...new Set(fingers.filter(Boolean))].map(f=>{
    const points=lanes.filter((l,k)=>fingers[k]===f).map(l=>'สาย '+l.string+' เฟรต '+l.frets[0]);
    return '<div><span class="cc-finger f'+f+'">'+f+'</span><span>'+hand[f]+'<small>'+points.join(' / ')+'</small></span></div>';
  }).join(''):'<div class="hint">ตำแหน่งจริงจากแท็บ • ตัวเลขในจุดคือเฟรต</div>';
  $('#cc-fingers').innerHTML=fingerText;
  $('#cc-instruction').textContent=continuous?'ดีดจากสาย '+start+' ไปถึงสาย 1':'ดีดเฉพาะสายที่มีจุดหรือเครื่องหมาย ○';
  $('#cc-extra').textContent=barre?'นิ้วชี้กดคร่อมสาย 1 และ 2 ที่เฟรต 1':fingers?'เลขในจุด = นิ้วมือซ้าย':'เลขในจุด = เฟรต (ยังไม่มีคำแนะนำเลขนิ้ว)';
  const n=last-first+1, left=35,right=219,top=40,spacing=(right-left)/5,fh= Math.min(37,145/n),bottom=top+fh*n;
  const col=['','#77c8ef','#84d8a7','#f4d28a','#c8a8f0'];
  let svg='<svg viewBox="0 0 250 '+(bottom+34)+'" role="img" aria-label="'+esc('ผังคอร์ด '+cur.name)+'">';
  for(let k=0;k<=n;k++){const y=top+k*fh;svg+='<line x1="'+left+'" x2="'+right+'" y1="'+y+'" y2="'+y+'" stroke="'+(k===0&&first===1?'#f4d7a2':'#6d6159')+'" stroke-width="'+(k===0&&first===1?5:1.4)+'"/>';if(k<n)svg+='<text x="18" y="'+(y+fh/2+4)+'" text-anchor="middle" class="cc-svg-label">'+(first+k)+'</text>';}
  for(let k=0;k<6;k++){
    const l=lanes[k],x=left+k*spacing;
    svg+='<line x1="'+x+'" x2="'+x+'" y1="'+top+'" y2="'+bottom+'" stroke="#b6a393" stroke-width="'+(2.4-k*.22)+'"/>';
    const mark=!l.frets.length?'×':l.frets.includes(0)?'○':'';
    svg+='<text x="'+x+'" y="27" text-anchor="middle" class="cc-svg-mark" fill="'+(!l.frets.length?'#a49a92':'#a5e4b8')+'">'+mark+'</text>';
    svg+='<text x="'+x+'" y="'+(bottom+18)+'" text-anchor="middle" class="cc-svg-label">'+l.string+' · '+esc(strName(l.string,song.tuning))+'</text>';
    for(const f of l.frets.filter(v=>v>0)){
      const y=top+(f-first+.5)*fh, finger=fingers?fingers[k]:0, r=Math.min(12,fh*.43);
      svg+='<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+(col[finger]||'#e9be78')+'"/><text x="'+x+'" y="'+(y+4)+'" text-anchor="middle" class="cc-svg-dot">'+(finger||f)+'</text>';
    }
  }
  svg+='</svg>';
  $('#cc-diagram').innerHTML=svg;
  $('#live-chord-name').textContent=cur.name;
}

$('#cc-detail').addEventListener('click',()=>{
  const box=$('#chord-coach'), expanded=box.classList.toggle('expanded');
  $('#cc-detail').setAttribute('aria-expanded',String(expanded));
  $('#cc-detail').textContent=expanded?'ย่อวิธีจับ':'วิธีจับละเอียด';
});
const FB = { key: '' };
function drawFretboard(beat, tset) {
  const song = S.song, cv = $('#fb');
  // only what is being plucked right now lights up; the rest of the pattern stays faint while playing
  const live = S.playing || !!tset;
  const act = [];
  if (tset) { for (const n of song.notes) if (tset.has(n.id)) act.push(n); }
  else if (S.playing) { for (let i = Math.max(0, firstIdx(beat - 16)); i < song.notes.length; i++) { const n = song.notes[i]; if (n.t > beat + 0.02) break; if (flash(n, beat) > 0) act.push(n); } }
  const active = new Set(act.map((n) => n.string + ':' + n.fret));
  const [c0] = song.chords && song.chords.length ? chordAt(beat) : [null];
  const r = cv.getBoundingClientRect(), key = [live, [...active].sort().join(','), c0 ? c0.t : '', Math.round(r.width), Math.round(r.height)].join('|');
  if (key === FB.key) return;
  FB.key = key;
  const { g, W: Wd, H } = fitCanvas(cv, 2);
  g.clearRect(0, 0, Wd, H);
  let show, title = '', next = '';
  if (song.chords && song.chords.length) {
    const [c, nx] = chordAt(beat);
    const cur = c || song.chords[0];
    title = cur.name; next = nx && nx !== cur ? 'ถัดไป ' + nx.name : '';
    const end = nx && nx.t > cur.t ? nx.t : cur.t + 4;
    show = song.notes.filter((n) => n.t >= cur.t - 1e-3 && n.t < end - 1e-3);
  } else { show = song.notes; title = 'ผังโน้ตบนคอกีตาร์'; next = `${song.notes.length} โน้ต`; }
  $('#fb-name').textContent = title; $('#fb-next').textContent = next;
  const pos = new Map(); for (const n of show) pos.set(n.string + ':' + n.fret, n);
  const frets = [...pos.values()].map((n) => n.fret);
  let f0 = Math.min(...frets.filter((f) => f > 0), 99), f1 = Math.max(...frets, 1);
  if (f0 === 99) f0 = 1;
  f0 = Math.max(1, Math.min(f0, f1 - 3)); if (f1 - f0 < 3) f1 = f0 + 3;
  const nF = f1 - f0 + 1, left = 34, right = 12, top = 12, bot = H - 30, gap = (bot - top) / 5, fw = (Wd - left - right) / nF;
  const usedStr = new Set(show.map((n) => n.string));
  for (let s = 1; s <= 6; s++) { const y = top + (s - 1) * gap; g.strokeStyle = STR_COL[s - 1] + '99'; g.lineWidth = 0.8 + s * 0.3; g.beginPath(); g.moveTo(left, y); g.lineTo(Wd - right, y); g.stroke(); }
  for (let k = 0; k <= nF; k++) { const x = left + k * fw; g.strokeStyle = k === 0 && f0 === 1 ? '#efc77e' : '#5a463c'; g.lineWidth = k === 0 && f0 === 1 ? 4 : 1.5; g.beginPath(); g.moveTo(x, top); g.lineTo(x, bot); g.stroke(); }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 11px -apple-system,system-ui,sans-serif'; g.fillStyle = '#8a7464';
  for (let k = 0; k < nF; k++) g.fillText(String(f0 + k), left + (k + 0.5) * fw, H - 9);
  if (song.chords && song.chords.length) for (let s = 1; s <= 6; s++) if (!usedStr.has(s)) { g.fillStyle = '#8a7464'; g.font = '700 13px -apple-system,system-ui,sans-serif'; g.fillText('×', 14, top + (s - 1) * gap); }
  for (const n of pos.values()) {
    const y = top + (n.string - 1) * gap, on = active.has(n.string + ':' + n.fret), col = STR_COL[n.string - 1];
    const nm = noteName(n.midi).replace(/-?\d+$/, ''), dim = live && !on;
    g.globalAlpha = dim ? 0.28 : 1;
    if (n.fret === 0) { g.strokeStyle = col; g.lineWidth = on ? 3 : 2; g.beginPath(); g.arc(14, y, 8, 0, 7); g.stroke(); if (on) { g.fillStyle = col; g.fill(); } g.globalAlpha = 1; continue; }
    const x = left + (n.fret - f0 + 0.5) * fw, rr = Math.min(11, gap * 0.45);
    if (on) { g.globalAlpha = 0.35; g.fillStyle = col; g.beginPath(); g.arc(x, y, rr + 8, 0, 7); g.fill(); g.globalAlpha = 1; }
    g.fillStyle = on ? '#fff' : col; g.beginPath(); g.arc(x, y, on ? rr + 2 : rr, 0, 7); g.fill();
    g.fillStyle = '#1a0f0a'; g.font = '700 10px -apple-system,system-ui,sans-serif'; g.fillText(nm, x, y + 0.5);
    g.globalAlpha = 1;
  }
}
const BURST = [];
function drawBursts(g, now, px, top, gap) {
  for (let i = BURST.length - 1; i >= 0; i--) {
    const b = BURST[i], a = 1 - (now - b.t) / 0.6;
    if (a <= 0) { BURST.splice(i, 1); continue; }
    for (const s of b.strings) {
      const y = top + (s - 1) * gap;
      g.strokeStyle = `rgba(111,220,140,${a})`; g.lineWidth = 3; g.beginPath(); g.arc(px, y, 14 + (1 - a) * 26, 0, 7); g.stroke();
      for (let k = 0; k < 8; k++) { const ang = k * 0.785 + b.t, rr = 16 + (1 - a) * 40; g.fillStyle = `rgba(239,199,126,${a})`; g.fillRect(px + Math.cos(ang) * rr - 2, y + Math.sin(ang) * rr - 2, 4, 4); }
    }
  }
}

// ---- wait mode (play the right note to continue) ----
const W = { on: false, groups: [], gi: 0, heard: new Set(), act: 0, unsub: null, anim: null, done: 0, skips: 0, start: 0 };
function waitGroups() { const [a, b] = loopRange(); return onsetGroups(S.song.notes.filter((n) => n.t >= a - 1e-6 && n.t < b - 1e-6)); }
async function waitStart() {
  if (W.on || micOwner) return;
  unlockAudio(); metroStop();
  if (!await beginMic('wait', () => view === 'song' && S.mode === 'wait' && !G.on)) return;
  W.on = true; W.groups = waitGroups(); W.unsub = mic.listen(waitFrame); W.done = 0; W.skips = 0; W.start = W.groups.findIndex((g) => g.t >= S.beat - 1e-3);
  waitJump(); setPlayIcon(); keepAwake(true); updateWaitRhythm();
}
function waitJump() {
  if (!W.on) return;
  W.groups = waitGroups();
  let gi = W.groups.findIndex((g) => g.t >= S.beat - 1e-3);
  if (gi < 0) gi = 0;
  W.gi = gi; W.consumed = -Infinity; waitTarget(); if(W.on&&S.click)startWaitClock();
}
// ---- mic sensitivity (shared by "wait" and the game) ----
const SENS_L = ['', 'เข้มมาก', 'เข้ม', 'กลาง', 'ไว', 'ไวมาก'];
const SENS_H = ['', 'ต้องดีดชัดและแรงเท่าปกติ', 'ดีดเบาๆ หรือโดนสายไม่นับ (แนะนำ)', 'นับเสียงเบาลงได้บ้าง', 'นับแม้ดีดเบา', 'ไวสุด อาจนับเสียงที่ไม่ได้ตั้งใจ'];
mic.sens = clamp(Math.round(LS.get('sens', 2)), 1, 5);
function setSens(v) {
  mic.sens = clamp(v, 1, 5); LS.set('sens', mic.sens);
  for (const id of ['#ws-v', '#gsv']) { const el = $(id); if (el) el.textContent = SENS_L[mic.sens]; }
  if ($('#ws-h')) $('#ws-h').textContent = SENS_H[mic.sens] + ' • เส้นบนแถบคือความดังขั้นต่ำ';
  $('#w-thr').style.left = clamp(Math.sqrt(SENS[mic.sens].abs) * 260, 0, 100) + '%';
}
setSens(mic.sens);
$('#ws-m').addEventListener('click', () => setSens(mic.sens - 1));
$('#ws-p').addEventListener('click', () => setSens(mic.sens + 1));
// ---- record what the app hears, so detection can be tuned on the real guitar/room ----
const REC = { timer: 0 };
$('#w-rec').addEventListener('click', async () => {
  if (mic.rec) { recFinish(); return; }
  if (!W.on) { toast('แตะ ▶ ให้แอปเริ่มฟังไมค์ก่อน แล้วค่อยกดอัด'); return; }
  if (mic.recPending) return;
  try { await mic.recStart(40, () => recFinish()); } catch (e) { if (W.on) toast('อัดเสียงไม่ได้ในเครื่องนี้'); return; }
  if (!W.on || !mic.rec) return;
  mic.recNote({ ev: 'start', song: S.entry && S.entry.key, gi: W.gi, sens: mic.sens });
  const g = W.groups[W.gi]; if (g) mic.recNote({ ev: 'target', midis: g.notes.map((n) => n.midi) });
  const b = $('#w-rec'); b.classList.add('rec-on');
  clearInterval(REC.timer); REC.timer = setInterval(() => { b.textContent = `⏹ หยุดอัด (${Math.floor(mic.recSecs())} / 40 วิ)`; }, 250);
});
function recFinish() {
  clearInterval(REC.timer);
  const b = $('#w-rec'); b.classList.remove('rec-on'); b.textContent = '⏺ อัดเสียงที่แอปได้ยิน (ส่งให้คอต)';
  const r = mic.recStop(); if (!r || r.secs < 1) return;
  const d = new Date(), pad = (x) => String(x).padStart(2, '0'), base = `gp-rec-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
  const files = [new File([r.wav], base + '.wav', { type: 'audio/wav' }), new File([r.log], base + '.json', { type: 'application/json' })];
  const urls = files.map((f) => URL.createObjectURL(f));
  const box = sheet(`<h2>อัดเสร็จแล้ว (${Math.round(r.secs)} วิ)</h2><p class="hint" style="margin:6px 0 12px">มี 2 ไฟล์: เสียงที่แอปได้ยิน + บันทึกว่าแอปตัดสินอะไร ส่งทั้งคู่ให้คอตได้เลย (เช่น บันทึกลง Google Drive หรือแนบในแชท) ไฟล์อยู่ในเครื่องนี้เท่านั้น แอปไม่ได้ส่งไปไหนเอง</p>
    <div class="row" style="flex-direction:column;gap:8px"><button class="btn pri" id="rs-share" style="width:100%">แชร์ / บันทึกไฟล์</button>
    <a class="btn" href="${urls[0]}" download="${base}.wav" style="width:100%;text-align:center">ดาวน์โหลดเสียง (.wav)</a><a class="btn" href="${urls[1]}" download="${base}.json" style="width:100%;text-align:center">ดาวน์โหลดบันทึก (.json)</a>
    <button class="btn" id="rs-x" style="width:100%">ปิด</button></div>`);
  box.querySelector('#rs-x').onclick = closeSheet;
  box.querySelector('#rs-share').onclick = async () => {
    try {
      if (navigator.canShare && navigator.canShare({ files })) await navigator.share({ files, title: base });
      else toast('เครื่องนี้แชร์ไฟล์ตรงๆ ไม่ได้ ใช้ปุ่มดาวน์โหลดแทน');
    } catch (e) { if (e && e.name !== 'AbortError') toast('แชร์ไม่สำเร็จ ลองปุ่มดาวน์โหลด'); }
  };
}
function waitTarget(continuing = false) {
  const g = W.groups[W.gi];
  W.heard = new Set(); W.cnt = new Map(); W.cntOn = null; W.act = getCtx().currentTime - (continuing ? 0.03 : 0); W.heardHtml = '';
  if (g && mic.rec) mic.recNote({ ev: 'target', midis: g.notes.map((n) => n.midi) });
  if (!g) { waitFinish(); return; }
  W.anim = g.t;
  if(S.song.chords?.length)drawChordCoach(g.t);
  $('#w-prog').textContent = `${W.gi + 1} / ${W.groups.length}`;
}
function waitFrame(fr) {
  $('#w-meter').style.width = clamp(Math.sqrt(fr.rms) * 260, 0, 100) + '%';
  const g = W.groups[W.gi];
  if (!g) return;
  // chord notes the phone can't tell apart (octave doublings, a bass inside the guitar body's boom)
  // are shown faded and not checked
  const allM = g.notes.map((n) => n.midi);
  const want = g.notes.map((n) => (g.notes.length > 1 && !mic.verifiable(n.midi, allM) ? `<span style="opacity:.45" title="ไมค์มือถือแยกเสียงนี้ไม่ได้ ไม่ตรวจ">${esc(noteName(n.midi))}*</span>` : esc(noteName(n.midi)))).join(' + ');
  const unchecked = g.notes.length > 1 && g.notes.some((n) => !mic.verifiable(n.midi, allM));
  const heardName = fr.midi != null && fr.clarity > 0.8 ? noteName(Math.round(fr.midi)) : '…';
  const html = `ดีด <span style="color:var(--spruce)">${want}</span> <span class="hint">ได้ยิน ${esc(heardName)}</span>` + (unchecked ? '<div class="hint" style="font-size:11px">* ไมค์มือถือแยกเสียงนี้ออกจากเสียงก้องของตัวกีตาร์ไม่ได้ เลยไม่ตรวจ (แต่ดีดให้ครบนะ)</div>' : '');
  if (html !== W.heardHtml) { $('#w-heard').innerHTML = html; W.heardHtml = html; }
  if (fr.time < W.act) return;
  if (isNewOnset(fr.lastOnset, W.act, W.consumed ?? -Infinity) && fr.time - fr.lastOnset < 0.45) {
    const all = g.notes.map((x) => x.midi), need = SENS[mic.sens].frames;
    if (W.cntOn !== fr.lastOnset) { W.cntOn = fr.lastOnset; W.cnt = new Map(); }
    // a chord's notes must be plucked together, not collected one string at a time
    if (g.notes.length > 1 && W.heard.size && fr.lastOnset - W.hOn > 0.2) W.heard = new Set();
    if (!W.heard.size) W.hOn = fr.lastOnset;
    for (const n of g.notes) {
      if (W.heard.has(n.id)) continue;
      const ok = mic.hears(n.midi, all);
      if (mic.rec) mic.recNote({ ev: 'h', m: n.midi, ok: ok ? 1 : 0 });
      if (confirmEvidence(W.cnt,n.id,fr.lastOnset,fr.time,ok,need)) W.heard.add(n.id);
    }
  }
  // chords: every note the mic can tell apart must be heard (share set by the sensitivity)
  const vn = g.notes.length <= 1 ? 1 : g.notes.filter((n) => mic.verifiable(n.midi, g.notes.map((x) => x.midi))).length;
  // (2–3 notes: all of them at the strict levels; big strums: a share — a phone can't pick out every string)
  const big = g.notes.length > 3;
  const need = vn <= 1 ? 1 : big ? Math.max(vn <= 2 ? 1 : 2, Math.round(vn * SENS[mic.sens].chord)) : mic.sens <= 3 ? vn : vn - 1;
  if (W.heard.size >= need) { if (mic.rec) mic.recNote({ ev: 'ok', midis: g.notes.map((n) => n.midi) }); W.done++; PR.addXP(1); BURST.push({ t: getCtx().currentTime, strings: g.notes.map((n) => n.string) }); $('#tabwrap').classList.add('ok'); setTimeout(() => $('#tabwrap').classList.remove('ok'), 160); W.gi++; if (W.gi >= W.groups.length && S.loop) W.gi = 0; W.consumed = fr.lastOnset; waitTarget(true); }
}
function waitFinish() {
  const total = W.done + W.skips, acc = total ? Math.round((W.done / total) * 100) : 0;
  waitStop();
  const r = PR.record(S.entry.key, acc);
  PR.addXP(20 + r.stars * 10, 'เล่นจบ');
  const b = sheet(`<div style="text-align:center"><div class="stars">${[0, 1, 2].map((k) => `<span class="s" style="animation-delay:${0.15 + k * 0.18}s">${k < r.stars ? '★' : '☆'}</span>`).join('')}</div><h2>เล่นครบแล้ว!</h2><p>ดีดถูก ${W.done} จาก ${total} ครั้ง${W.skips ? ` • ข้าม ${W.skips}` : ''}${r.isBest ? ' • สถิติใหม่!' : ''}</p><span class="xpchip">+${20 + r.stars * 10} XP</span></div><div class="row" style="margin-top:16px"><button class="btn" style="flex:1" id="wf-x">ปิด</button><button class="btn pri" style="flex:1" id="wf-r">เล่นอีกครั้ง</button></div>`);
  b.querySelector('#wf-x').onclick = closeSheet;
  b.querySelector('#wf-r').onclick = () => { closeSheet(); S.beat = loopRange()[0]; waitStart(); };
  fanfare(); if (r.stars >= 2) confetti();
}
function waitStop() {
  cancelMicStart('wait');
  stopWaitClock();
  if (!W.on) return;
  if(W.anim!=null&&dragX==null)S.beat=W.anim;
  W.on = false; W.anim = null; if (W.unsub) W.unsub(); W.unsub = null;
  if (mic.rec) recFinish();
  mic.stop(); setPlayIcon(); keepAwake(false); updateWaitRhythm();
  $('#w-heard').textContent = 'แตะ ▶ เพื่อเริ่มฟังไมค์'; $('#w-meter').style.width = '0';
}
$('#w-hint').addEventListener('click', () => {
  const c = unlockAudio(); let g = W.groups[W.gi];
  if (!W.on) { const gs = waitGroups(); g = gs.find((x) => x.t >= S.beat - 1e-3) || gs[0]; }
  if (!g) return;
  const now = c.currentTime + 0.03;
  g.notes.forEach((n) => pluck(n.midi, now, Math.min(1.2, n.dur / bps()), 0.5));
  W.act = now + 1.3;
});
$('#w-skip').addEventListener('click', () => { if (!W.on) return; if (mic.rec) mic.recNote({ ev: 'skip' }); W.skips++; W.consumed = Math.max(W.consumed ?? -Infinity,mic.lastOnset); W.gi++; if (W.gi >= W.groups.length && S.loop) W.gi = 0; waitTarget(); });

// ================= GAME =================
const G = { on: false, run: false, paused: false, notes: [], t0: 0, pauseAt: 0, endT: 0, la: 0, B: 1, score: 0, combo: 0, maxCombo: 0, res: null, fx: [], used: new Map(), unsub: null, raf: 0, timer: 0, clickNext: 0, click: true, latency: LS.get('lat', 0.06), speed: 1 };
function openGame() {
  stopAll();
  $('#game').classList.add('on');
  G.on = true; G.run = false; G.speed = S.speed;
  gameIntro();
  cancelAnimationFrame(G.raf); G.raf = requestAnimationFrame(gameLoop);
}
function gameIntro() {
  const [la, lb] = loopRange();
  const ms = S.song.measures;
  const range = S.loop ? `ห้อง ${S.la + 1}–${S.lb + 1}` : `ทั้งเพลง (${ms.length} ห้อง)`;
  const n = S.song.notes.filter((x) => x.t >= la - 1e-6 && x.t < lb - 1e-6).length;
  const best = PR.best(S.entry.key);
  gamePanel(`<h2>${esc(S.song.title)}</h2><p class="hint" style="margin:4px 0 12px">${range} • ${n} โน้ต${best ? ` • สถิติ ${Number(best.acc) || 0}%` : ''}</p>
    <div class="slider" style="text-align:left"><label><span>ความเร็ว</span><span id="gs-l">${Math.round(G.speed * 100)}%</span></label><input id="gs" type="range" min="25" max="150" step="5" value="${Math.round(G.speed * 100)}"></div>
    <div class="opt"><span>คลิกจังหวะ</span><button class="sw ${G.click ? 'on' : ''}" id="gc" aria-label="คลิกจังหวะ"></button></div>
    <div class="opt"><span>ชดเชยดีเลย์ไมค์</span><div class="step"><button id="glm">−</button><output id="gl">${Math.round(G.latency * 1000)}</output><button id="glp">+</button></div></div>
    <div class="opt"><span>ความไวไมค์</span><div class="step"><button id="gsm">−</button><output id="gsv" style="min-width:64px">${SENS_L[mic.sens]}</output><button id="gsp">+</button></div></div>
    <p class="hint" style="text-align:left;margin:8px 0 14px">ดีดกีตาร์จริงตอนโน้ตตกถึงเส้น แอปจะฟังผ่านไมค์ (โหมดนี้ไม่เปิดเสียงเพลงเพื่อไม่ให้ไมค์สับสน) ถ้าตัดสินช้า/เร็วเกินจริง ปรับค่าดีเลย์ไมค์</p>
    <div class="row"><button class="btn" id="gx" style="flex:1">ปิด</button><button class="btn pri" id="gg" style="flex:2">เริ่มเลย</button></div>`);
  $('#gs').oninput = (e) => { G.speed = e.target.value / 100; $('#gs-l').textContent = e.target.value + '%'; };
  $('#gc').onclick = (e) => { G.click = !G.click; setSw(e.currentTarget, G.click); };
  $('#glm').onclick = () => { G.latency = clamp(G.latency - 0.02, 0, 0.4); $('#gl').textContent = Math.round(G.latency * 1000); LS.set('lat', G.latency); };
  $('#glp').onclick = () => { G.latency = clamp(G.latency + 0.02, 0, 0.4); $('#gl').textContent = Math.round(G.latency * 1000); LS.set('lat', G.latency); };
  $('#gsm').onclick = () => setSens(mic.sens - 1);
  $('#gsp').onclick = () => setSens(mic.sens + 1);
  $('#gx').onclick = closeGame;
  $('#gg').onclick = startGame;
}
function gamePanel(html) { $('#g-card').innerHTML = html; $('#g-panel').classList.add('on'); }
function hidePanel() { $('#g-panel').classList.remove('on'); }
async function startGame() {
  if (!G.on || G.run || micOwner) return;
  unlockAudio();
  if (!await beginMic('game', () => G.on && view === 'song')) return;
  hidePanel();
  const [la, lb] = loopRange();
  G.B = (S.song.bpm * G.speed) / 60; G.la = la;
  G.notes = S.song.notes.filter((n) => n.t >= la - 1e-6 && n.t < lb - 1e-6).map((n) => ({ ...n, time: (n.t - la) / G.B, hit: null, m: measureAt(n.t) }));
  G.endT = (lb - la) / G.B + Math.max(0.8, 0.28 + G.latency + 0.45);
  G.t0 = getCtx().currentTime + 3; G.score = 0; G.combo = 0; G.maxCombo = 0; G.res = { p: 0, g: 0, o: 0, m: 0 }; G.fx = []; G.used = new Map(); G.evidence = new Map(); G.evidenceOnset = null;
  G.clickNext = -Math.ceil((3 * G.B) / (4 / S.song.beatType)) * (4 / S.song.beatType);
  G.run = true; G.paused = false;
  if (G.unsub) G.unsub(); G.unsub = mic.listen(gameFrame);
  clearInterval(G.timer); G.timer = setInterval(gameTick, 25);
  keepAwake(true); hud();
}
function practiceClock(start,when,repeat,B=bps()){
  const [lo,hi]=loopRange();
  return makeBeatClock({measures:S.song.measures,step:4/S.song.beatType,bps:B,lo,hi,start,when,repeat});
}
function tickPracticeClock(owner,now,volume){
  if(!owner)return;
  for(const b of drainBeatClock(owner.clock,now))scheduledClick(owner,b.time,b.accent,volume);
}
function updateWaitRhythm(){
  const el=$('#practice-status');if(!el)return;
  let msg=S.click?'พร้อม • กดเล่นเพื่อเริ่มจังหวะ':'เมโทรนอมปิด',lit=false;
  if(W.on&&S.click){
    const c=getCtx(),m=W.metro;
    if(c.state!=='running')msg='เสียงถูกพัก • แตะทดสอบเสียง';
    else if(!m?.clock)msg='ยังไม่มีจังหวะ';
    else {
      const now=c.currentTime;
      while(m.pending.length&&m.pending[0].time<=now){const beat=m.pending.shift();m.last=beat.time;m.count++;m.accent=beat.accent;}
      lit=now-m.last<0.12;
      msg='จังหวะทำงาน • '+m.count+' ครั้ง';
    }
  }else if(S.playing&&S.click)msg='เล่นตาม BPM';
  if(el.textContent!==msg)el.textContent=msg;
  $('#practice-light').classList.toggle('on',lit);
}
function stopWaitClock(){
  clearInterval(W.metroTimer);W.metroTimer=0;
  if(W.metro){stopClicks(W.metro);W.metro=null;}
  updateWaitRhythm();
}
function startWaitClock(){
  stopWaitClock();if(!W.on||!S.click)return;
  const c=restoreDuplexAudio(),now=c.currentTime,[lo,hi]=loopRange();
  const target=W.groups[W.gi]?.t??S.beat;
  const start=clamp(S.song.measures[measureAt(target)].t,lo,hi);
  W.metro={clock:practiceClock(start>=hi?lo:start,now+0.06,true),pending:[],count:0,last:-Infinity};
  const tick=()=>{
    if(!W.on||!S.click||!W.metro)return;
    const c=getCtx(),m=W.metro;
    if(c.state==='running'){
      for(const b of drainBeatClock(m.clock,c.currentTime)){
        const node=practiceClick(b.time,b.accent,0.85);
        if(!m.clicks)m.clicks=new Set();const set=m.clicks;set.add(node);node.onended=()=>set.delete(node);
        m.pending.push(b);
      }
    }
    updateWaitRhythm();
  };
  tick();W.metroTimer=setInterval(tick,25);
}
function stopClicks(owner) {
  for (const node of owner.clicks || []) { try { node.stop(); } catch (e) {} }
  owner.clicks = new Set();
}
function scheduledClick(owner, ...args) {
  if (!owner.clicks) owner.clicks = new Set();
  const list = owner.clicks, node = click(...args); list.add(node);
  node.onended = () => list.delete(node);
}
function gameTick() {
  if (!G.run || G.paused || !G.click) return;
  const now = getCtx().currentTime, step = 4 / S.song.beatType;
  for (let k = 0; k < 32; k++) {
    const tm = G.t0 + G.clickNext / G.B;
    if (tm > now + 0.2 || G.clickNext / G.B > G.endT) break;
    if (tm >= now - 0.01) { const abs = G.la + G.clickNext; scheduledClick(G, tm, G.clickNext < 0 ? false : S.barSet.has(abs.toFixed(3)), 0.45); }
    G.clickNext += step;
  }
}
const JUDGE = { p: ['เพอร์เฟกต์', '#efc77e', 100], g: ['ดี', '#6fdc8c', 70], o: ['โอเค', '#5ec8ff', 40] };
function gameFrame(fr) {
  if (!G.run || G.paused) return;
  if (fr.lastOnset < 0 || fr.time - fr.lastOnset > 0.45) return;
  const ot = fr.lastOnset - G.latency - G.t0;
  // one pluck belongs to one onset group: only notes (almost) as close in time as the nearest candidate
  const cands = [];
  for (const n of G.notes) {
    if (n.time > ot + 0.28) break;
    if (n.time >= ot - 0.28) cands.push(n);
  }
  if (!cands.length) return;
  const closest = cands.reduce((a,b)=>Math.abs(b.time-ot)<Math.abs(a.time-ot)?b:a);
  const grp = cands.filter(n=>Math.abs(n.time-closest.time)<0.001/G.B);
  const chord = [...new Set(grp.map(n=>n.midi))];
  if(G.evidenceOnset!==fr.lastOnset){G.evidenceOnset=fr.lastOnset;G.evidence.clear();}
  for (const n of grp) {
    if (n.hit) continue;
    if (G.used.get(n.midi) === fr.lastOnset) continue;
    if (!confirmEvidence(G.evidence,n.id,fr.lastOnset,fr.time,mic.hears(n.midi,chord),SENS[mic.sens].frames)) continue;
    const d = Math.abs(n.time - ot);
    const j = d < 0.1 ? 'p' : d < 0.2 ? 'g' : 'o';
    n.hit = j; n.d = +(n.time - ot).toFixed(3); G.used.set(n.midi, fr.lastOnset); G.res[j]++;
    G.combo++; G.maxCombo = Math.max(G.maxCombo, G.combo);
    G.score += JUDGE[j][2] * Math.min(4, 1 + Math.floor(G.combo / 10));
    G.fx.push({ s: n.string, t: fr.time, txt: JUDGE[j][0], col: JUDGE[j][1] });
    if (G.combo % 10 === 0) { const c = $('#g-combo'); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
    hud();
  }
  // chord notes the mic can't tell apart (e.g. the same note an octave up) follow the rest of their chord
  const hitNow = grp.find((n) => n.hit && G.used.get(n.midi) === fr.lastOnset);
  if (hitNow) for (const n of grp) if (!n.hit && !mic.verifiable(n.midi, chord)) { n.hit = hitNow.hit; n.d = hitNow.d; G.res[n.hit]++; }
}
function hud() {
  $('#g-score').textContent = G.score.toLocaleString();
  $('#g-combo').textContent = G.combo >= 2 ? `คอมโบ ${G.combo}  x${Math.min(4, 1 + Math.floor(G.combo / 10))}` : '';
  const judged = G.res ? G.res.p + G.res.g + G.res.o + G.res.m : 0;
  $('#g-acc').textContent = judged ? Math.round(((judged - G.res.m) / judged) * 100) + '%' : '';
}
function gameLoop() {
  if (!G.on) return;
  G.raf = requestAnimationFrame(gameLoop);
  const cv = $('#gcv'); const { g, W: Wd, H } = fitCanvas(cv);
  const now = audioNow();
  const gt = G.run ? (G.paused ? G.pauseAt : now) - G.t0 : -3;
  if (G.run && !G.paused) {
    for (const n of G.notes) { if (n.time > gt - (0.28 + G.latency + 0.45)) break; if (!n.hit) { n.hit = 'm'; G.res.m++; G.combo = 0; G.fx.push({ s: n.string, t: now, txt: 'พลาด', col: '#ff6b5b' }); hud(); } }
    if (gt > G.endT) finishGame();
  }
  const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#0d0807'); bg.addColorStop(1, '#24160f');
  g.fillStyle = bg; g.fillRect(0, 0, Wd, H);
  const safeB = safeInset('bottom'), hudB = safeInset('top') + 70;
  const laneW = Math.min(Wd / 6.6, 84), x0 = (Wd - laneW * 6) / 2, hitY = H - 120 - safeB, topY = hudB + 50, pxs = (hitY - topY) / 2.1;
  const laneX = (s) => x0 + (6 - s) * laneW + laneW / 2; // string 6 on the left
  for (let s = 6; s >= 1; s--) {
    const x = laneX(s);
    g.fillStyle = s % 2 ? 'rgba(255,255,255,.025)' : 'rgba(255,255,255,.045)'; g.fillRect(x - laneW / 2, hudB + 10, laneW, hitY - hudB + 30);
    g.strokeStyle = STR_COL[s - 1] + '88'; g.lineWidth = 0.8 + s * 0.35; g.beginPath(); g.moveTo(x, hudB + 10); g.lineTo(x, hitY + 40); g.stroke();
  }
  g.fillStyle = '#efc77e33'; g.fillRect(x0 - 6, hitY - 3, laneW * 6 + 12, 6);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let s = 6; s >= 1; s--) {
    const x = laneX(s);
    g.strokeStyle = STR_COL[s - 1]; g.lineWidth = 3; g.beginPath(); g.arc(x, hitY, laneW * 0.32, 0, Math.PI * 2); g.stroke();
    g.fillStyle = STR_COL[s - 1]; g.font = '700 15px -apple-system,system-ui,sans-serif'; g.fillText(strName(s, S.song && S.song.tuning), x, hitY + laneW * 0.32 + 18);
    g.fillStyle = '#8a7464'; g.font = '600 11px -apple-system,system-ui,sans-serif'; g.fillText('สาย ' + s, x, hitY + laneW * 0.32 + 36);
  }
  g.save(); g.beginPath(); g.rect(0, hudB + 10, Wd, H); g.clip();
  for (const n of G.notes) {
    const y = hitY - (n.time - gt) * pxs;
    if (y < hudB - 40) break;
    if (n.hit && n.hit !== 'm') continue;
    const tailH = n.dur / G.B * pxs;
    if (y - tailH > H) continue;
    const x = laneX(n.string), col = STR_COL[n.string - 1], miss = n.hit === 'm';
    if (tailH > 30) { g.fillStyle = col + (miss ? '18' : '40'); g.fillRect(x - 5, y - tailH, 10, tailH); }
    const w = laneW * 0.78;
    rrect(g, x - w / 2, y - 16, w, 32, 10); g.fillStyle = miss ? '#3a2a24' : col; g.fill();
    g.fillStyle = miss ? '#8a7464' : '#1a0f0a'; g.font = '700 19px -apple-system,system-ui,sans-serif'; g.fillText(String(n.fret), x, y + 1);
  }
  g.restore();
  G.fx = G.fx.filter((f) => now - f.t < 0.6);
  for (const f of G.fx) {
    const a = 1 - (now - f.t) / 0.6, x = laneX(f.s);
    g.globalAlpha = a;
    g.strokeStyle = f.col; g.lineWidth = 3; g.beginPath(); g.arc(x, hitY, laneW * 0.32 + (1 - a) * 26, 0, Math.PI * 2); g.stroke();
    g.fillStyle = f.col; g.font = '700 16px -apple-system,system-ui,sans-serif'; g.fillText(f.txt, clamp(x, 46, Wd - 46), hitY - 44 - (1 - a) * 30);
    g.globalAlpha = 1;
  }
  if (G.run && G.notes.length) { g.fillStyle = '#33241e'; g.fillRect(16, hudB, Wd - 32, 4); g.fillStyle = '#efc77e'; g.fillRect(16, hudB, (Wd - 32) * clamp(gt / G.endT, 0, 1), 4); }
  if (mic.on && mic.frame) { const h = clamp(Math.sqrt(mic.frame.rms) * 2.6, 0, 1) * (hitY - topY); g.fillStyle = '#6fdc8c88'; g.fillRect(Wd - 8, hitY - h, 4, h); }
  if (G.run && gt < 0) { g.fillStyle = '#efc77e'; g.font = '700 96px -apple-system,system-ui,sans-serif'; g.fillText(String(Math.ceil(-gt)), Wd / 2, H * 0.42); g.font = '600 16px -apple-system,system-ui,sans-serif'; g.fillStyle = '#bfa996'; g.fillText('เตรียมดีด!', Wd / 2, H * 0.42 + 70); }
}
function finishGame() {
  G.run = false; clearInterval(G.timer); stopClicks(G); if (G.unsub) G.unsub(); G.unsub = null; mic.stop(); keepAwake(false);
  const r = G.res, total = G.notes.length || 1, hits = r.p + r.g + r.o;
  const acc = Math.round((hits / total) * 100);
  const stars = acc >= 95 ? 3 : acc >= 80 ? 2 : acc >= 60 ? 1 : 0;
  const byM = {}; for (const n of G.notes) if (n.hit === 'm') byM[n.m + 1] = (byM[n.m + 1] || 0) + 1;
  const worst = Object.entries(byM).sort((a, b) => b[1] - a[1]).slice(0, 3).map((x) => x[0]);
  const rec = PR.record(S.entry.key, acc), isBest = rec.isBest;
  const xp = hits * 2 + stars * 15;
  PR.addXP(xp, 'เกม');
  const msg = acc >= 95 ? 'สุดยอด! ลองเพิ่มความเร็วดู' : acc >= 80 ? 'ดีมาก! อีกนิดเดียว' : acc >= 60 ? 'กำลังดี ฝึกท่อนที่พลาดเพิ่ม' : 'ลองลดความเร็วแล้วเล่นใหม่';
  gamePanel(`<div class="stars">${[0, 1, 2].map((k) => `<span class="s" style="animation-delay:${0.2 + k * 0.2}s">${k < stars ? '★' : '☆'}</span>`).join('')}</div><div class="big-num">${acc}%</div><p class="hint">${isBest ? 'สถิติใหม่! • ' : ''}${esc(msg)}</p><span class="xpchip">+${xp} XP</span>
    <div class="grid3"><div>เพอร์เฟกต์<b>${r.p}</b></div><div>ดี / โอเค<b>${r.g} / ${r.o}</b></div><div>พลาด<b>${r.m}</b></div><div>คอมโบสูงสุด<b>${G.maxCombo}</b></div></div>
    ${worst.length ? `<p class="hint" style="margin-bottom:12px">ห้องที่พลาดบ่อย: ${worst.join(', ')}</p>` : ''}
    <div class="row"><button class="btn" id="gx" style="flex:1">กลับไปฝึก</button><button class="btn pri" id="gr" style="flex:1">เล่นอีกครั้ง</button></div>`);
  $('#gx').onclick = closeGame; $('#gr').onclick = gameIntro;
  fanfare(); if (stars >= 2) confetti(160);
}
function closeGame() {
  cancelMicStart('game');
  G.on = false; G.run = false; clearInterval(G.timer); stopClicks(G); cancelAnimationFrame(G.raf);
  if (G.unsub) G.unsub(); G.unsub = null; mic.stop(); keepAwake(false);
  $('#game').classList.remove('on'); hidePanel();
}
$('#g-pause').addEventListener('click', () => {
  if (!G.run) return;
  G.paused = true; G.pauseAt = getCtx().currentTime; stopClicks(G);
  gamePanel(`<h2>หยุดชั่วคราว</h2><div class="row" style="margin-top:14px"><button class="btn" id="gq" style="flex:1">ออก</button><button class="btn" id="gre" style="flex:1">เริ่มใหม่</button><button class="btn pri" id="gco" style="flex:1">เล่นต่อ</button></div>`);
  $('#gq').onclick = closeGame;
  $('#gre').onclick = () => { G.run = false; clearInterval(G.timer); stopClicks(G); if (G.unsub) G.unsub(); G.unsub = null; mic.stop(); keepAwake(false); gameIntro(); };
  $('#gco').onclick = () => { const now = getCtx().currentTime, step = 4 / S.song.beatType; G.clickNext = Math.ceil(((G.pauseAt-G.t0)*G.B)/step-1e-6)*step; G.t0 += now - G.pauseAt + 1.5; G.paused = false; hidePanel(); };
});

// ================= TUNER =================
const T = { on: false, lock: null, hist: [], unsub: null, last: 0, tun: LS.get('tun', 'E') === 'D' ? DROP_D : OPEN };
function tunerStrings() { $('#t-strings').innerHTML = [6, 5, 4, 3, 2, 1].map((s) => `<button data-s="${s}" style="color:${STR_COL[s - 1]}"><b>${strName(s, T.tun)}</b><span>สาย ${s}</span></button>`).join(''); $('#t-std').classList.toggle('on', T.tun === OPEN); $('#t-dd').classList.toggle('on', T.tun !== OPEN); }
tunerStrings();
$('#t-std').addEventListener('click', () => { T.tun = OPEN; LS.set('tun', 'E'); tunerStrings(); tunerMarks(); });
$('#t-dd').addEventListener('click', () => { T.tun = DROP_D; LS.set('tun', 'D'); tunerStrings(); tunerMarks(); });
(() => { let h = ''; for (let c = -50; c <= 50; c += 10) { const a = ((c / 50) * 80 - 90) * Math.PI / 180; const r1 = 88, r2 = c % 50 === 0 ? 76 : 82; h += `<line x1="${100 + r1 * Math.cos(a)}" y1="${100 + r1 * Math.sin(a)}" x2="${100 + r2 * Math.cos(a)}" y2="${100 + r2 * Math.sin(a)}" stroke="#8a7464" stroke-width="1.5"/>`; } $('#ticks').innerHTML = h; })();
function a4Show() { $('#a4').textContent = mic.a4; }
mic.a4 = LS.get('a4', 440); a4Show();
$('#a4m').addEventListener('click', () => { mic.a4 = clamp(mic.a4 - 1, 430, 450); LS.set('a4', mic.a4); a4Show(); });
$('#a4p').addEventListener('click', () => { mic.a4 = clamp(mic.a4 + 1, 430, 450); LS.set('a4', mic.a4); a4Show(); });
$('#t-auto').addEventListener('click', () => { T.lock = null; tunerMarks(); });
$('#t-strings').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b) return; {
  const s = Number(b.dataset.s), c = unlockAudio();
  T.lock = s; tunerMarks();
  pluck(T.tun[s - 1] + 12 * Math.log2(mic.a4 / 440), c.currentTime + 0.02, 2.5, 0.6);
} });
function tunerMarks(hit) {
  $('#t-auto').classList.toggle('on', T.lock == null);
  $$('#t-strings button').forEach((b) => { const s = Number(b.dataset.s); b.classList.toggle('on', T.lock === s); b.classList.toggle('hit', hit === s); });
}
$('#t-go').addEventListener('click', async () => {
  if (T.on || micOwner === 'tuner') return tunerStop();
  if (micOwner) return;
  unlockAudio(); metroStop();
  mic.precise = true;
  if (!await beginMic('tuner', () => view === 'tuner')) { if (!T.on && micOwner !== 'tuner') mic.precise = false; return; }
  T.on = true; T.hist = []; T.sm = null; T.unsub = mic.listen(tunerFrame);
  $('#t-go').textContent = 'หยุด'; $('#t-state').textContent = 'ดีดสายได้เลย'; keepAwake(true);
});
function tunerStop() {
  cancelMicStart('tuner');
  if (!T.on) { mic.precise = false; return; }
  T.on = false; if (T.unsub) T.unsub(); T.unsub = null; mic.stop(); mic.precise = false; keepAwake(false);
  $('#t-go').textContent = 'เริ่มจูน'; $('#t-state').innerHTML = '&nbsp;'; $('#t-note').textContent = '–'; $('#t-hz').innerHTML = '&nbsp;';
  $('#needle').style.transform = 'rotate(0deg)'; tunerMarks();
}
function tunerFrame(fr) {
  // skip the first moment after a pluck: the string sounds sharp and noisy right at the attack
  if (fr.f && fr.clarity > 0.85 && fr.time - fr.lastOnset > 0.12) {
    T.hist.push(fr.midi); if (T.hist.length > 9) T.hist.shift(); T.last = fr.time;
    const m9 = T.hist.slice().sort((a, b) => a - b)[T.hist.length >> 1];
    // steady needle: median of the last frames, then ease towards it (jump straight away for a new note)
    T.sm = T.sm == null || Math.abs(m9 - T.sm) > 0.4 ? m9 : T.sm + 0.2 * (m9 - T.sm);
    const med = T.sm;
    let target, str = null;
    if (T.lock) { target = T.tun[T.lock - 1]; str = T.lock; }
    else {
      let bi = 0; for (let i = 1; i < 6; i++) if (Math.abs(med - T.tun[i]) < Math.abs(med - T.tun[bi])) bi = i;
      if (Math.abs(med - T.tun[bi]) < 2.5) { target = T.tun[bi]; str = bi + 1; } else target = Math.round(med);
    }
    const cents = clamp((med - target) * 100, -99, 99);
    const nm = noteName(target);
    $('#t-note').innerHTML = `${esc(nm.replace(/-?\d+$/, ''))}<small>${esc(nm.match(/-?\d+$/)[0])}</small>`;
    $('#t-hz').textContent = `${(mic.a4 * Math.pow(2, (med - 69) / 12)).toFixed(1)} Hz • ${cents > 0 ? '+' : ''}${Math.round(cents)} เซนต์`;
    $('#needle').style.transform = `rotate(${(clamp(cents, -50, 50) / 50) * 80}deg)`;
    const st = $('#t-state');
    if (Math.abs(cents) <= 5) { st.textContent = 'ตรงแล้ว ✓'; st.style.color = 'var(--ok)'; }
    else if (cents < 0) { st.textContent = Math.abs(cents) > 50 ? 'ต่ำไปมาก — ขันให้ตึงขึ้น' : 'ต่ำไป — ขันให้ตึงขึ้นนิดหนึ่ง'; st.style.color = 'var(--spruce)'; }
    else { st.textContent = cents > 50 ? 'สูงไปมาก — คลายสายลง' : 'สูงไป — คลายลงนิดหนึ่ง'; st.style.color = 'var(--bad)'; }
    tunerMarks(Math.abs(cents) <= 5 ? str : null);
    if (!T.lock) $$('#t-strings button').forEach((b) => b.classList.toggle('on', Number(b.dataset.s) === str));
  } else if (fr.time - T.last > 1.5 && T.hist.length) {
    T.hist = []; T.sm = null; $('#t-state').textContent = 'ดีดสายได้เลย'; $('#t-state').style.color = ''; $('#needle').style.transform = 'rotate(0deg)';
  }
}

// ================= METRONOME =================
const M = { on: false, bpm: LS.get('mbpm', 80), sig: LS.get('msig', 4), next: 0, beat: 0, timer: 0, taps: [] };
function tempoName(b) { return b < 60 ? 'Largo' : b < 66 ? 'Larghetto' : b < 76 ? 'Adagio' : b < 108 ? 'Andante' : b < 120 ? 'Moderato' : b < 168 ? 'Allegro' : b < 200 ? 'Presto' : 'Prestissimo'; }
function metroUI() {
  $('#m-bpm').textContent = M.bpm; $('#m-name').textContent = tempoName(M.bpm); $('#m-range').value = M.bpm;
  $('#m-dots').innerHTML = Array.from({ length: M.sig }, (_, i) => `<i class="${i === 0 ? 'acc' : ''}"></i>`).join('');
  $$('#m-sig button').forEach((b) => b.classList.toggle('on', Number(b.dataset.s) === M.sig));
  $('#m-go').textContent = M.on ? 'หยุด' : 'เริ่ม';
}
function setBpm(v) { M.bpm = clamp(Math.round(v), 30, 240); LS.set('mbpm', M.bpm); metroUI(); }
$$('[data-b]').forEach((b) => b.addEventListener('click', () => setBpm(M.bpm + Number(b.dataset.b))));
$('#m-range').addEventListener('input', (e) => setBpm(Number(e.target.value)));
$$('#m-sig button').forEach((b) => b.addEventListener('click', () => { M.sig = Number(b.dataset.s); M.beat = 0; LS.set('msig', M.sig); metroUI(); }));
$('#m-tap').addEventListener('click', () => {
  const t = performance.now(); M.taps = M.taps.filter((x) => t - x < 2500); M.taps.push(t);
  if (M.taps.length >= 2) { const d = (M.taps[M.taps.length - 1] - M.taps[0]) / (M.taps.length - 1); setBpm(60000 / d); }
});
$('#m-go').addEventListener('click', () => (M.on ? metroStop() : metroStart()));
function metroStart() {
  const c = unlockAudio(); pause(); waitStop();
  M.on = true; M.next = c.currentTime + 0.06; M.beat = 0; const session = M.session = (M.session || 0) + 1;
  clearInterval(M.timer);
  M.timer = setInterval(() => {
    const now = getCtx().currentTime;
    if (M.next < now - 0.05) { const skipped = Math.ceil((now - M.next) / (60 / M.bpm)); M.next += skipped * 60 / M.bpm; M.beat = (M.beat + skipped) % M.sig; }
    while (M.next < now + 0.15) {
      const b = M.beat, acc = b === 0;
      scheduledClick(M, M.next, acc, acc ? 0.8 : 0.6);
      setTimeout(() => { if (!M.on || M.session !== session) return; $$('#m-dots i').forEach((d, i) => d.classList.toggle('on', i === b)); }, Math.max(0, (M.next - now) * 1000));
      M.next += 60 / M.bpm; M.beat = (M.beat + 1) % M.sig;
    }
  }, 25);
  metroUI(); keepAwake(true);
}
function metroStop() { if (!M.on) return; M.on = false; clearInterval(M.timer); stopClicks(M); $$('#m-dots i').forEach((d) => d.classList.remove('on')); metroUI(); keepAwake(false); }
metroUI();

// ================= main loop & start =================
let lastIdleDraw = -Infinity;
function frame(t) {
  if (!document.hidden && view === 'song' && S.song && !G.on) {
    // Keep full frame rate during practice or dragging; idle TAB needs only occasional refresh.
    if (S.playing || W.on || dragX != null || t - lastIdleDraw >= 100) { drawTab(); lastIdleDraw = t; }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
function suspendPractice() {
  releaseSession();
  ++songRequest;
  if (view === 'piano') piano.suspend();
  stopAll(); tunerStop(); metroStop();
  if (G.on) closeGame();
  keepAwake(false);
}
document.addEventListener('visibilitychange', () => { if (document.hidden) suspendPractice(); else lastIdleDraw = -Infinity; });
window.addEventListener('pagehide', suspendPractice);
loadLibrary();
if (/^\?(update|fresh)=\d+$/.test(location.search)) history.replaceState(null, '', location.pathname + location.hash);
if (location.hash === '#piano' || (!location.hash && LS.get('instrument') === 'piano')) show('piano');
else if (location.hash === '#guitar') selectInstrument('guitar');
window.addEventListener('hashchange', () => {
  if (location.hash === '#piano') show('piano');
  else if (location.hash === '#guitar' || view === 'piano') show('songs');
});
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js', {updateViaCache:'none'}).catch(() => {});
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) toast('มีเวอร์ชันใหม่ รีเฟรชเมื่อซ้อมเสร็จเพื่ออัปเดต', 7000);
  });
}

// boot.js repairs the page if this line is never reached
window.gpReady = true;
window.dispatchEvent(new Event('gp-ready'));

// hooks for automated tests
if (['localhost', '127.0.0.1'].includes(location.hostname)) window.GP = { S, G, W, T, M, mic, PR, now: audioNow, waitGroups, confetti, suspend: () => getCtx().suspend(), flash, lat: () => Math.round((getCtx().currentTime - heardNow()) * 1000), ct: () => { const c = getCtx().currentTime, s = P.segs; let g = s[0]; for (const x of s) if (x.time0 <= c) g = x; return g.beat0 + (c - g.time0) * bps(); }, parseScore, openSong: (k) => openSong(entries[k]), entries: () => entries, importFile, startGame, openGame, show, setMode };
