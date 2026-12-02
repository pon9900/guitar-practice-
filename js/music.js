// music.js — MusicXML parsing, .mxl unzip, guitar fingering, note helpers
export const OPEN = [64, 59, 55, 50, 45, 40]; // string 1..6 (index 0..5), MIDI
const OPEN_STD = OPEN;
export const DROP_D = [64, 59, 55, 50, 45, 38];
export const MAX_FRET = 15;
const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const noteName = (m) => NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
export const midiToFreq = (m, a4 = 440) => a4 * Math.pow(2, (m - 69) / 12);
export const freqToMidi = (f, a4 = 440) => 69 + 12 * Math.log2(f / a4);

// ---------- .mxl (zip) ----------
export async function unzipMxl(buf) {
  const u8 = new Uint8Array(buf);
  const dv = new DataView(buf);
  let eocd = -1;
  for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ไฟล์ .mxl เสียหาย (ไม่พบโครงสร้าง zip)');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const entries = {};
  const dec = new TextDecoder();
  for (let k = 0; k < count; k++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    entries[name] = { method, csize, off };
    p += 46 + nlen + xlen + clen;
  }
  const read = async (name) => {
    const e = entries[name];
    if (!e) return null;
    const lnl = dv.getUint16(e.off + 26, true), lxl = dv.getUint16(e.off + 28, true);
    const data = u8.subarray(e.off + 30 + lnl + lxl, e.off + 30 + lnl + lxl + e.csize);
    if (e.method === 0) return dec.decode(data);
    if (e.method !== 8) throw new Error('รูปแบบการบีบอัดไม่รองรับ');
    if (typeof DecompressionStream === 'undefined') throw new Error('เครื่องนี้เปิด .mxl ไม่ได้ ลองใช้ไฟล์ .musicxml แทน');
    // stream-decompress with a size cap so a malicious archive cannot exhaust memory
    const rd = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const parts = []; let total = 0;
    for (;;) {
      const { done, value } = await rd.read();
      if (done) break;
      total += value.length;
      if (total > 40 * 1024 * 1024) { rd.cancel(); throw new Error('ไฟล์ .mxl ใหญ่ผิดปกติ ไม่เปิดให้เพื่อความปลอดภัย'); }
      parts.push(value);
    }
    return await new Blob(parts).text();
  };
  let root = null;
  const container = await read('META-INF/container.xml');
  if (container) {
    const m = container.match(/full-path\s*=\s*"([^"]+)"/);
    if (m) root = m[1];
  }
  if (!root || !entries[root]) root = Object.keys(entries).find((n) => !n.startsWith('META-INF') && /\.(xml|musicxml)$/i.test(n));
  if (!root) throw new Error('ไม่พบโน้ตในไฟล์ .mxl');
  return await read(root);
}

export const MAX_FILE = 15 * 1024 * 1024;
export async function readScoreFile(file) {
  if (file.size > MAX_FILE) throw new Error('ไฟล์ใหญ่เกินไป (เกิน 15 MB)');
  const buf = await file.arrayBuffer();
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength));
  if (head[0] === 0x50 && head[1] === 0x4b) return unzipMxl(buf);
  let text = new TextDecoder('utf-8').decode(buf);
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  if (!/<score-partwise|<score-timewise/.test(text.slice(0, 5000))) {
    // UTF-16 files
    const t16 = new TextDecoder('utf-16').decode(buf);
    if (/<score-partwise|<score-timewise/.test(t16.slice(0, 5000))) return t16;
    throw new Error('ไฟล์นี้ไม่ใช่ MusicXML');
  }
  return text;
}

// ---------- MusicXML ----------
const kids = (el, name) => Array.from(el.children).filter((c) => c.localName === name);
const kid = (el, name) => Array.from(el.children).find((c) => c.localName === name) || null;
const txt = (el, name) => { const k = el && kid(el, name); return k ? k.textContent.trim() : null; };
const num = (el, name, d = null) => { const t = txt(el, name); const v = t == null ? NaN : parseFloat(t); return isNaN(v) ? d : v; };

export function readScoreInfo(xmlText) {
  const doc = new DOMParser().parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) throw new Error('อ่านไฟล์ไม่ได้ (XML ไม่ถูกต้อง)');
  const root = doc.documentElement;
  if (root.localName === 'score-timewise') throw new Error('ไฟล์แบบ timewise ยังไม่รองรับ ลอง export ใหม่จาก MuseScore');
  if (root.localName !== 'score-partwise') throw new Error('ไฟล์นี้ไม่ใช่ MusicXML');
  const work = kid(root, 'work');
  const credit = Array.from(root.getElementsByTagName('credit-words')).map((c) => c.textContent.trim()).find(Boolean);
  const title = (work && txt(work, 'work-title')) || txt(root, 'movement-title') || credit || 'ไม่มีชื่อเพลง';
  let composer = '';
  const ident = kid(root, 'identification');
  if (ident) { const c = kids(ident, 'creator').find((x) => x.getAttribute('type') === 'composer') || kid(ident, 'creator'); if (c) composer = c.textContent.trim(); }
  const names = {};
  const pl = kid(root, 'part-list');
  if (pl) for (const sp of kids(pl, 'score-part')) names[sp.getAttribute('id')] = txt(sp, 'part-name') || sp.getAttribute('id');
  const parts = kids(root, 'part').map((p, i) => ({
    index: i, id: p.getAttribute('id'), name: names[p.getAttribute('id')] || `Part ${i + 1}`,
    noteCount: Array.from(p.getElementsByTagName('note')).filter((n) => kid(n, 'pitch')).length,
  }));
  if (!parts.length) throw new Error('ไม่พบแนวเพลงในไฟล์');
  let best = parts.find((p) => /guit|gtr|กีตาร์|chitarra|gitarre|guitare/i.test(p.name) && p.noteCount) || parts.find((p) => p.noteCount) || parts[0];
  return { doc, title, composer, parts, defaultPart: best.index };
}

function parseEndingNums(s) {
  return (s || '').split(/[,\s]+/).map((x) => parseInt(x, 10)).filter((x) => !isNaN(x));
}

// returns { title, composer, bpm, beats, beatType, measures:[{n,t,len}], notes:[{t,dur,midi,string,fret,m}], dropped, octaveShift }
export function parseScore(xmlText, { part = null, octave = 'auto' } = {}) {
  const info = readScoreInfo(xmlText);
  const pIdx = part == null ? info.defaultPart : part;
  const partEl = kids(info.doc.documentElement, 'part')[pIdx];
  if (!partEl) throw new Error('ไม่พบแนวที่เลือก');

  let divisions = 1, transpose = null, clefOct = 0, beats = 4, beatType = 4, bpm = null;
  let endingCur = null;
  const M = [];
  for (const mEl of kids(partEl, 'measure')) {
    const m = { n: mEl.getAttribute('number') || String(M.length + 1), notes: [], len: 0, fwd: false, back: false, times: 2, ending: null, implicit: mEl.getAttribute('implicit') === 'yes' };
    let pos = 0, maxPos = 0, lastStart = 0;
    for (const c of mEl.children) {
      const tag = c.localName;
      if (tag === 'attributes') {
        divisions = num(c, 'divisions', divisions);
        const tr = kid(c, 'transpose');
        if (tr) transpose = (num(tr, 'chromatic', 0) || 0) + 12 * (num(tr, 'octave-change', 0) || 0);
        const clef = kid(c, 'clef');
        if (clef && (!clef.getAttribute('number') || clef.getAttribute('number') === '1')) clefOct = num(clef, 'clef-octave-change', 0) || 0;
        const time = kid(c, 'time');
        if (time && txt(time, 'beats') && !M.some((x) => x.timeSet)) { beats = parseInt(txt(time, 'beats'), 10) || 4; beatType = num(time, 'beat-type', 4); m.timeSet = true; }
      } else if (tag === 'direction' || tag === 'sound') {
        const snd = tag === 'sound' ? c : kid(c, 'sound');
        if (bpm == null && snd && snd.getAttribute('tempo')) bpm = parseFloat(snd.getAttribute('tempo'));
        if (bpm == null && tag === 'direction') {
          const met = c.getElementsByTagName('metronome')[0];
          if (met) {
            const pm = parseFloat(txt(met, 'per-minute'));
            const unit = txt(met, 'beat-unit');
            const f = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 }[unit] || 1;
            if (!isNaN(pm)) bpm = pm * f * (kid(met, 'beat-unit-dot') ? 1.5 : 1);
          }
        }
      } else if (tag === 'backup') {
        pos -= num(c, 'duration', 0) / divisions;
      } else if (tag === 'forward') {
        pos += num(c, 'duration', 0) / divisions; maxPos = Math.max(maxPos, pos);
      } else if (tag === 'note') {
        if (kid(c, 'grace') || kid(c, 'cue')) continue;
        const dur = num(c, 'duration', 0) / divisions;
        const isChord = !!kid(c, 'chord');
        const start = isChord ? lastStart : pos;
        if (!isChord) { lastStart = pos; pos += dur; maxPos = Math.max(maxPos, pos); }
        const pitch = kid(c, 'pitch');
        if (!pitch || kid(c, 'rest')) continue;
        const step = STEP[txt(pitch, 'step')];
        if (step == null) continue;
        const midi = (num(pitch, 'octave', 4) + 1) * 12 + step + (num(pitch, 'alter', 0) || 0);
        const ties = kids(c, 'tie').map((t) => t.getAttribute('type'));
        const tied = Array.from(c.getElementsByTagName('tied')).map((t) => t.getAttribute('type'));
        let string = null, fret = null;
        const tech = c.getElementsByTagName('technical')[0];
        if (tech && txt(tech, 'string') && txt(tech, 'fret') != null) { string = parseInt(txt(tech, 'string'), 10); fret = parseInt(txt(tech, 'fret'), 10); }
        m.notes.push({ start, dur, midi: Math.round(midi), tieStart: ties.includes('start') || tied.includes('start'), tieStop: ties.includes('stop') || tied.includes('stop'), string, fret });
      } else if (tag === 'barline') {
        const rep = kid(c, 'repeat');
        if (rep) {
          if (rep.getAttribute('direction') === 'forward') m.fwd = true;
          if (rep.getAttribute('direction') === 'backward') { m.back = true; m.times = parseInt(rep.getAttribute('times') || '2', 10) || 2; }
        }
        const end = kid(c, 'ending');
        if (end) {
          const type = end.getAttribute('type');
          if (type === 'start') { endingCur = parseEndingNums(end.getAttribute('number')); m.ending = endingCur; }
          else { m.ending = m.ending || endingCur || parseEndingNums(end.getAttribute('number')); endingCur = null; }
        }
      }
    }
    if (!m.ending && endingCur) m.ending = endingCur;
    const nominal = beats * 4 / beatType;
    m.len = m.implicit ? (maxPos || nominal) : Math.max(maxPos, nominal);
    if (maxPos > 0 && maxPos < nominal - 1e-6 && M.length === 0) m.len = maxPos; // pickup without implicit flag
    M.push(m);
  }

  // ---- unroll repeats ----
  const order = [];
  let i = 0, fwd = 0, passNo = 1, guard = 0;
  const backDone = new Map();
  while (i < M.length && guard++ < 20000) {
    const m = M[i];
    if (m.fwd && i !== fwd) { fwd = i; passNo = 1; }
    if (m.ending && m.ending.length && !m.ending.includes(passNo)) { i++; continue; }
    order.push(i);
    if (m.back) {
      const done = backDone.get(i) || 1;
      if (done < m.times) { backDone.set(i, done + 1); passNo = done + 1; i = fwd; continue; }
      backDone.delete(i); passNo = 1; fwd = i + 1;
    }
    i++;
  }

  // ---- timeline ----
  let notes = [];
  const measures = [];
  let t = 0;
  order.forEach((mi, k) => {
    const m = M[mi];
    measures.push({ n: m.n, t, len: m.len });
    for (const n of m.notes) notes.push({ ...n, t: t + n.start, m: k });
    t += m.len;
  });
  const total = t;

  // ---- sounding pitch ----
  let shift = 0;
  if (transpose != null) shift = transpose;
  const withTab = notes.filter((n) => n.string >= 1 && n.string <= 6 && n.fret >= 0);
  if (octave !== 'auto') shift = (transpose || 0) + Number(octave) * 12;
  else if (withTab.length) {
    const diffs = {};
    for (const n of withTab) { const d = OPEN[n.string - 1] + n.fret - n.midi; diffs[d] = (diffs[d] || 0) + 1; }
    const best = Object.entries(diffs).sort((a, b) => b[1] - a[1])[0];
    shift = Number(best[0]);
  } else if (transpose == null && notes.length) {
    const lo = Math.min(...notes.map((n) => n.midi));
    if (clefOct < 0 && lo >= 52) shift = -12;
    else if (lo < 40) shift = 12;
  }
  for (const n of notes) n.midi += shift;

  // ---- merge ties ----
  notes.sort((a, b) => a.t - b.t || a.midi - b.midi);
  const open = new Map();
  const merged = [];
  for (const n of notes) {
    const prev = open.get(n.midi);
    if (n.tieStop && prev && Math.abs(prev.t + prev.dur - n.t) < 0.02) {
      prev.dur += n.dur;
      if (!n.tieStart) open.delete(n.midi);
      continue;
    }
    merged.push(n);
    if (n.tieStart) open.set(n.midi, n); else open.delete(n.midi);
  }
  notes = merged;

  // ---- de-duplicate unison notes from different voices ----
  const seen = new Set();
  notes = notes.filter((n) => { const k = n.t.toFixed(4) + ':' + n.midi; if (seen.has(k)) return false; seen.add(k); return true; });

  const dropped = assignFingering(notes);
  notes = notes.filter((n) => n.string);
  notes.forEach((n, k) => { n.id = k; delete n.start; delete n.tieStart; delete n.tieStop; });

  return {
    title: info.title, composer: info.composer, parts: info.parts, part: pIdx,
    bpm: Math.round(Math.min(240, Math.max(30, bpm || 80))), beats, beatType,
    measures, notes, total, dropped, octaveShift: shift, hadTab: withTab.length > 0,
  };
}

// ---------- fingering ----------
export function assignFingering(notes, OPEN = OPEN_STD) {
  let hand = 2; // current hand position (fret)
  let dropped = 0;
  const groups = [];
  for (const n of notes) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(g.t - n.t) < 1e-3) g.list.push(n); else groups.push({ t: n.t, list: [n] });
  }
  const sounding = [];
  for (const g of groups) {
    // strings still ringing from earlier notes
    const busy = new Set(sounding.filter((s) => s.t + s.dur > g.t + 1e-3 && s.string).map((s) => s.string));
    // keep valid given tab
    const fixed = g.list.filter((n) => n.string >= 1 && n.string <= 6 && n.fret != null && n.fret >= 0 && OPEN[n.string - 1] + n.fret === n.midi);
    for (const n of g.list) if (!fixed.includes(n)) { n.string = null; n.fret = null; }
    let todo = g.list.filter((n) => !fixed.includes(n)).sort((a, b) => a.midi - b.midi);
    const used = new Set(fixed.map((n) => n.string));
    // too many notes for remaining strings: drop extras (keep highest + lowest)
    while (todo.length > 6 - used.size) { todo.splice(Math.floor(todo.length / 2), 1); dropped++; }
    let best = null, bestCost = Infinity;
    const choice = new Array(todo.length);
    const fixedFrets = fixed.filter((n) => n.fret > 0).map((n) => n.fret);
    const dfs = (k, cost) => {
      if (cost >= bestCost) return;
      if (k === todo.length) {
        const fr = fixedFrets.concat(choice.filter((c) => c && c.fret > 0).map((c) => c.fret));
        let span = 0; if (fr.length) span = Math.max(...fr) - Math.min(...fr);
        const total = cost + (span > 4 ? (span - 4) * 12 : 0);
        if (total < bestCost) { bestCost = total; best = choice.slice(); }
        return;
      }
      const n = todo[k];
      let any = false;
      for (let s = 1; s <= 6; s++) {
        if (used.has(s)) continue;
        const f = n.midi - OPEN[s - 1];
        if (f < 0 || f > MAX_FRET) continue;
        any = true;
        let c = f === 0 ? 0.5 : 1 + f * 0.25 + Math.abs(f - hand) * 1.2;
        if (busy.has(s)) c += 6;
        used.add(s); choice[k] = { string: s, fret: f };
        dfs(k + 1, cost + c);
        used.delete(s);
      }
      if (!any) { choice[k] = null; dfs(k + 1, cost + 50); }
    };
    dfs(0, 0);
    if (best) todo.forEach((n, k) => { if (best[k]) { n.string = best[k].string; n.fret = best[k].fret; } else dropped++; });
    else dropped += todo.length;
    const fr = g.list.filter((n) => n.fret > 0).map((n) => n.fret);
    if (fr.length) hand = hand * 0.4 + (fr.reduce((a, b) => a + b, 0) / fr.length) * 0.6;
    for (const n of g.list) if (n.string) sounding.push(n);
    while (sounding.length > 24) sounding.shift();
  }
  return dropped;
}

// group notes by onset — used by wait mode and game
export function onsetGroups(notes) {
  const out = [];
  for (const n of notes) {
    const g = out[out.length - 1];
    if (g && Math.abs(g.t - n.t) < 1e-3) g.notes.push(n); else out.push({ t: n.t, notes: [n] });
  }
  return out;
}

// built-in songs stored as compact JSON (converted from public-domain scores)
export function songFromJson(o, { octave = 0 } = {}) {
  const tuning = o.tuning === 'D' ? DROP_D : OPEN;
  const notes = [];
  const sh = (Number(octave) || 0) * 12;
  const st = o.stride || 3;
  for (let i = 0; i < o.notes.length; i += st) {
    const fixed = st === 5 && !sh;
    notes.push({ t: o.notes[i], dur: Math.max(0.05, o.notes[i + 1]), midi: o.notes[i + 2] + sh, string: fixed ? o.notes[i + 3] : null, fret: fixed ? o.notes[i + 4] : null });
  }
  notes.sort((a, b) => a.t - b.t || a.midi - b.midi);
  const dropped = assignFingering(notes, tuning);
  const kept = notes.filter((n) => n.string);
  kept.forEach((n, k) => { n.id = k; });
  const measures = o.measures.map(([t, len], k) => ({ n: String(k + 1), t, len }));
  const last = measures[measures.length - 1];
  return {
    title: o.title, composer: o.composer, parts: [], part: 0, bpm: o.bpm, beats: o.beats, beatType: o.beatType,
    measures, notes: kept, total: last ? last.t + last.len : 0, dropped, octaveShift: sh, hadTab: false,
    tuning, tuningName: o.tuning === 'D' ? 'D' : null, source: o.source || null,
    kind: o.kind || null, desc: o.desc || '', chords: (o.chords || []).map(([t, name]) => ({ t, name })),
  };
}
