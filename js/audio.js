// audio.js — shared AudioContext, plucked-string synth, metronome click, microphone analysis
import { midiToFreq } from './music.js?v=21';

let ctx = null, master = null;
const cache = new Map();
let noiseBuf = null;
const practiceTicks = new Map();

function setSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* not supported */ }
}

function build() {
  const AC = window.AudioContext || window.webkitAudioContext;
  setSession(micActive ? 'play-and-record' : 'playback'); // play even when the iPhone's silent switch is on (iOS 17+); set before creating the context
  ctx = new AC({ latencyHint: 'interactive' });
  master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  cache.clear(); noiseBuf = null; practiceTicks.clear();
}
export function getCtx() {
  if (!ctx || ctx.state === 'closed') build();
  return ctx;
}
// current audio clock without creating a context (safe to call from drawing loops)
export function now() { return ctx ? ctx.currentTime : 0; }
export function audioRunning() { return !!ctx && ctx.state === 'running'; }
// Time of the sound reaching the speaker right now (for drawing). currentTime runs ahead of what is heard
// and on iPhone advances in coarse steps, so interpolate the output timestamp with the display clock.
let lastHeard = 0, lastCtx = null;
export function heardNow() {
  if (!ctx) return 0;
  const cur = ctx.currentTime;
  let t = NaN;
  if (ctx.getOutputTimestamp) {
    const ts = ctx.getOutputTimestamp();
    if (ts && ts.contextTime > 0 && ts.performanceTime > 0) t = ts.contextTime + (performance.now() - ts.performanceTime) / 1000;
  }
  if (!(t > 0)) t = cur - (ctx.outputLatency || 0) - (ctx.baseLatency || 0);
  t = Math.min(t, cur + 0.02);
  if (ctx.state !== 'running') t = Math.min(t, cur);
  if (lastCtx === ctx && t < lastHeard && lastHeard - t < 0.15) t = lastHeard;
  lastCtx = ctx; lastHeard = t;
  return t;
}

// Call inside a tap handler. iOS only starts sound from a tap, and a context that was
// suspended or "interrupted" (screen lock, phone call, another app, microphone use)
// often never resumes, so we replace it with a fresh one created inside this tap.
// A tiny WAV made here, so the media player needs no download.
export function wav(seconds, wave = () => 0, sr = 22050) {
  const n = Math.round(seconds * sr), v = new DataView(new ArrayBuffer(44 + n * 2)), str = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, wave(i / sr))) * 32767, true);
  return URL.createObjectURL(new Blob([v.buffer], { type: 'audio/wav' }));
}
// Silent mode mutes web audio on iPhones unless a media element is playing too.
// Keep a silent one going while the app is open and the microphone is off.
const phone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let quietLoop = null;
function holdSession() {
  if (!phone || micActive) return;
  if (!quietLoop) { quietLoop = new Audio(wav(1)); quietLoop.loop = true; quietLoop.setAttribute('playsinline', ''); }
  if (quietLoop.paused) quietLoop.play().catch(() => {});
}
export function releaseSession() { quietLoop?.pause(); }
export const audioReport = () => ({ state: ctx?.state || 'none', time: ctx?.currentTime || 0, rate: ctx?.sampleRate || 0, session: navigator.audioSession?.type || '-', hold: !!quietLoop && !quietLoop.paused });

// After a speaker change a phone can report "running" while its clock stands still.
let lastTap = null;
function stalled() {
  const p = lastTap, wall = performance.now();
  if (p && p.ctx === ctx && wall - p.wall < 1000) return false;
  lastTap = ctx ? { ctx, wall, time: ctx.currentTime } : null;
  return !!p && p.ctx === ctx && ctx.state === 'running' && ctx.currentTime - p.time < (wall - p.wall) / 1000 * 0.05;
}
export function unlockAudio() {
  holdSession();
  if (!ctx || ctx.state === 'closed') build();
  else if (!micActive && stalled()) { try { ctx.close(); } catch (e) { /* ignore */ } build(); }
  else if (ctx.state !== 'running' && !micActive) {
    try { ctx.close(); } catch (e) { /* ignore */ }
    build();
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  const c = ctx;
  const b = c.createBuffer(1, 1, c.sampleRate);
  const s = c.createBufferSource(); s.buffer = b; s.connect(c.destination); s.start();
  return c;
}
let micActive = false;

// ---------- plucked string (Karplus–Strong) ----------
function pluckBuffer(midi) {
  const c = getCtx();
  if (cache.has(midi)) return cache.get(midi);
  const sr = c.sampleRate, f = midiToFreq(midi), period = sr / f;
  const N = Math.max(2, Math.round(period - 0.5));
  const T60 = Math.max(0.8, Math.min(3.2, 3.2 - (midi - 40) * 0.055));
  const len = Math.floor(sr * Math.min(3.2, T60 * 0.9 + 0.4));
  const buf = c.createBuffer(1, len, sr);
  const d = buf.getChannelData(0);
  const ring = new Float32Array(N);
  for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < N; i++) ring[i] = 0.5 * (ring[i] + ring[(i + 1) % N]); // soft nylon attack
  let mean = 0; for (let i = 0; i < N; i++) mean += ring[i]; mean /= N;
  for (let i = 0; i < N; i++) ring[i] -= mean;
  const rho = Math.pow(10, -3 / (T60 * f));
  let p = 0, peak = 0;
  for (let n = 0; n < len; n++) {
    const q = p + 1 === N ? 0 : p + 1;
    const v = ring[p];
    d[n] = v;
    ring[p] = rho * 0.5 * (v + ring[q]);
    p = q;
    const a = Math.abs(v); if (a > peak) peak = a;
  }
  const fade = Math.floor(sr * 0.05);
  for (let n = 0; n < fade; n++) d[len - 1 - n] *= n / fade;
  const g = peak > 0 ? 0.8 / peak : 1;
  for (let n = 0; n < len; n++) d[n] *= g;
  cache.set(midi, buf);
  return buf;
}

// build note sounds ahead of time, one per call, so playback never stalls the screen
export function warmPluck(midi) { if (ctx && !cache.has(midi)) pluckBuffer(midi); }
export function pluck(midi, when = 0, dur = 1, vel = 0.5) {
  const c = getCtx();
  const t = Math.max(when, c.currentTime);
  const src = c.createBufferSource();
  src.buffer = pluckBuffer(midi);
  const g = c.createGain();
  g.gain.setValueAtTime(vel, t);
  const end = t + Math.max(0.12, dur);
  g.gain.setTargetAtTime(0, end, 0.07);
  src.connect(g).connect(master);
  src.start(t);
  src.stop(Math.min(end + 0.5, t + src.buffer.duration));
  return src;
}

export function click(when = 0, accent = false, vol = 0.7) {
  const c = getCtx();
  if (!noiseBuf) {
    noiseBuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.04), c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
  }
  const t = Math.max(when, c.currentTime);
  const s = c.createBufferSource(); s.buffer = noiseBuf;
  const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = accent ? 3800 : 2600; bp.Q.value = 2.5;
  const g = c.createGain(); g.gain.value = (accent ? 1.6 : 1) * vol * 3;
  s.connect(bp).connect(g).connect(master);
  s.start(t);
  return s;
}

// Short tonal click, independent of the filtered noise / compressor path.
// The direct output is intentionally bounded; this cannot override OS audio routing.
export function practiceClick(when=0,accent=false,volume=0.8){
  const c=getCtx(), key=accent?1:0;
  let buf=practiceTicks.get(key);
  if(!buf){
    const sr=c.sampleRate,len=Math.max(1,Math.round(sr*0.033));
    buf=c.createBuffer(1,len,sr);
    const d=buf.getChannelData(0),freq=accent?2800:1800;
    for(let i=0;i<len;i++){
      const t=i/sr,env=Math.min(1,t/0.0015)*Math.exp(-t/0.008)*(1-i/len);
      d[i]=Math.sin(2*Math.PI*freq*t)*env*0.65;
    }
    practiceTicks.set(key,buf);
  }
  const node=c.createBufferSource(),gain=c.createGain();
  node.buffer=buf;gain.gain.value=Math.max(0,Math.min(1,volume))*(accent?0.8:0.62);
  node.connect(gain).connect(c.destination);node.start(Math.max(when,c.currentTime));
  return node;
}
export function restoreDuplexAudio(){
  const c=getCtx();
  if(micActive)setSession('play-and-record');
  if(c.state!=='running')c.resume().catch(()=>{});
  return c;
}

// ---------- microphone ----------
const MIN_RMS = 0.00015;
const BODY_LO = 75, BODY_HI = 135; // guitar body boom band, measured on a real classical guitar + iPhone
const BODY2_LO = 160, BODY2_HI = 235; // its second boom band: weaker, but as loud as a quiet bass string's partial
const inBoom = (fq) => (fq >= BODY_LO && fq <= BODY_HI) || (fq >= BODY2_LO && fq <= BODY2_HI);
// mic sensitivity, 1 = strict … 5 = very sensitive (user setting)
//  abs: quietest pluck accepted (RMS) • rel: share of your usual pluck loudness a pluck must reach
//  rise: how much louder the note must get at the pluck • parts: partials that must be heard
//  minT: listen this long after the pluck before judging • frames: frames that must agree (wait mode)
//  chord: share of a big chord's (4+ notes) notes that must be heard (wait mode)
export const SENS = {
  1: { abs: 0.006, rel: 0.45, rise: 2.0, parts: 3, minT: 0.09, frames: 3, chord: 0.8 },
  2: { abs: 0.003, rel: 0.3, rise: 1.6, parts: 3, minT: 0.07, frames: 2, chord: 0.75 },
  3: { abs: 0.0015, rel: 0.18, rise: 1.4, parts: 2, minT: 0.06, frames: 2, chord: 0.66 },
  4: { abs: 0.0008, rel: 0.1, rise: 1.25, parts: 2, minT: 0.05, frames: 1, chord: 0.6 },
  5: { abs: 0.0004, rel: 0.05, rise: 1.2, parts: 2, minT: 0.05, frames: 1, chord: 0.5 },
}; // quietest input still analysed (the rest is judged against the measured room noise)
export class Mic {
  constructor() {
    this.on = false; this.a4 = 440; this.listeners = new Set();
    this.generation = 0; this.pending = null; this.recPending = false;
    this.prevMag = null; this.fluxHist = []; this.lastOnset = -1; this.noise = 1e-4; this.sfHist = [];
    this.sens = 2; this.peaks = []; this.onPeak = 0; this.onPushed = true; this.rec = null;
  }
  // ---- record what the app hears (raw mic input + what it decided), to tune detection on real sound ----
  async recStart(maxSec = 40, onAutoStop) {
    if (!this.on || !this.src) throw new Error('mic off');
    if (this.rec || this.recPending) throw new Error('recording already active');
    const c = getCtx(), generation = this.generation, source = this.src;
    this.recPending = true;
    try {
      if (this.wlCtx !== c) { await c.audioWorklet.addModule('js/rec-worklet.js?v=21'); this.wlCtx = c; }
      if (!this.on || generation !== this.generation || source !== this.src) throw new Error('mic stopped');
    } finally { if (generation === this.generation) this.recPending = false; }
    const node = new AudioWorkletNode(c, 'gp-rec'), z = c.createGain(); z.gain.value = 0;
    this.src.connect(node); node.connect(z); z.connect(c.destination);
    const r = { node, z, chunks: [], n: 0, max: Math.round(maxSec * c.sampleRate), sr: c.sampleRate, t0: c.currentTime, frames: [], events: [], sens: this.sens, ua: navigator.userAgent };
    node.port.onmessage = (e) => { if (this.rec !== r) return; r.chunks.push(e.data); r.n += e.data.length; if (r.n >= r.max && onAutoStop) onAutoStop(); };
    this.rec = r;
  }
  recNote(ev) { const r = this.rec; if (r) r.events.push({ t: +(getCtx().currentTime - r.t0).toFixed(3), ...ev }); }
  recSecs() { return this.rec ? this.rec.n / this.rec.sr : 0; }
  recStop() {
    const r = this.rec; if (!r) return null;
    this.rec = null;
    try { this.src && this.src.disconnect(r.node); } catch (e) {}
    try { r.node.disconnect(); r.z.disconnect(); r.node.port.onmessage = null; } catch (e) {}
    const n = Math.min(r.n, r.max), pcm = new Int16Array(n); let o = 0;
    for (const ch of r.chunks) for (let i = 0; i < ch.length && o < n; i++) pcm[o++] = Math.max(-32768, Math.min(32767, Math.round(ch[i] * 32767)));
    const hdr = new DataView(new ArrayBuffer(44)), str = (off, t) => { for (let i = 0; i < t.length; i++) hdr.setUint8(off + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); hdr.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); hdr.setUint32(16, 16, true); hdr.setUint16(20, 1, true); hdr.setUint16(22, 1, true);
    hdr.setUint32(24, r.sr, true); hdr.setUint32(28, r.sr * 2, true); hdr.setUint16(32, 2, true); hdr.setUint16(34, 16, true); str(36, 'data'); hdr.setUint32(40, n * 2, true);
    const wav = new Blob([hdr.buffer, pcm.buffer], { type: 'audio/wav' });
    const log = new Blob([JSON.stringify({ app: 'guitar-practice', sr: r.sr, sens: r.sens, ua: r.ua, frames: r.frames, events: r.events })], { type: 'application/json' });
    return { wav, log, secs: n / r.sr };
  }
  async start() {
    if (this.on) return true;
    if (this.pending) return this.pending;
    const generation = ++this.generation;
    const pending = this.startInternal(generation);
    this.pending = pending;
    try { return await pending; }
    finally { if (this.pending === pending) this.pending = null; }
  }
  async startInternal(generation) {
    let c = getCtx(), stream = null;
    try {
      if (this.testUrl) {
        const ab = await (await fetch(this.testUrl)).arrayBuffer();
        const buf = await c.decodeAudioData(ab);
        if (generation !== this.generation) return false;
        const s = c.createBufferSource(); s.buffer = buf;
        this.attach(s); this.testSrc = s; s.start();
        return true;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('เบราว์เซอร์นี้ใช้ไมค์ไม่ได้ (ต้องเปิดผ่าน https หรือเพิ่มลงหน้าจอโฮม)');
      micActive = true; releaseSession();
      setSession('play-and-record');
      if (ctx.state !== 'running') { try { ctx.close().catch(() => {}); } catch (e) {} build(); ctx.resume().catch(() => {}); }
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      if (generation !== this.generation) { stream.getTracks().forEach(t => t.stop()); return false; }
      c = getCtx();
      this.stream = stream;
      this.attach(c.createMediaStreamSource(stream));
      restoreDuplexAudio(); // iOS may interrupt the context while granting microphone access
      return true;
    } catch (e) {
      if (generation !== this.generation) { if (stream) stream.getTracks().forEach(t => t.stop()); return false; }
      this.stop();
      throw e;
    }
  }
  // also used by tests to feed recorded audio instead of the microphone
  attach(node) {
    const c = getCtx();
    this.src = node;
    this.an = c.createAnalyser();
    this.an.fftSize = 8192; this.an.smoothingTimeConstant = 0;
    node.connect(this.an);
    this.td = new Float32Array(this.an.fftSize);
    this.db = new Float32Array(this.an.frequencyBinCount);
    this.mag = new Float32Array(this.an.frequencyBinCount);
    this.ds = new Float32Array(this.an.fftSize / 2);
    this.binHz = c.sampleRate / this.an.fftSize;
    this.on = true; micActive = true; this.prevMag = null; this.fluxHist = []; this.lastOnset = -1; this.sfHist = []; this.sfInit = false; this.prevSf = 0; this.nInit = false; this.peaks = []; this.onPeak = 0; this.onPushed = true; this.sfPeaks = []; this.sfPk = 0;
    this.preMag = null; this.lastMag = null; this.pHist = []; this.avgN = 0; this.chordMemo = new Map(); this.sfL = null; this.yd = null; this.frame = null; this.dFor = null;
    let last = -Infinity;
    const loop = () => { if (!this.on) return; this.raf = requestAnimationFrame(loop); const t = getCtx().currentTime; if(t-last<0.012) return; last=t; this.frame = this.analyze(); for (const fn of this.listeners) { if (!this.on) break; fn(this.frame); } };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    if (this.rec) this.recStop();
    ++this.generation; this.pending = null; this.recPending = false;
    this.on = false; micActive = false; cancelAnimationFrame(this.raf);
    try { this.src && this.src.disconnect(); } catch (e) {}
    try { this.testSrc && this.testSrc.stop(); } catch (e) {}
    this.testSrc = null;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null; this.src = null; this.frame = null;
    setSession('playback');
  }
  listen(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }

  analyze() {
    const c = getCtx();
    const now = c.currentTime;
    this.an.getFloatTimeDomainData(this.td);
    this.an.getFloatFrequencyData(this.db);

    const td = this.td, n = td.length;
    // RMS of the newest 2048 samples
    let s = 0; for (let i = n - 2048; i < n; i++) s += td[i] * td[i];
    const rms = Math.sqrt(s / 2048);
    // spectrum → linear
    const mag = this.mag, db = this.db, bh = this.binHz;
    for (let k = 0; k < db.length; k++) mag[k] = db[k] > -160 ? Math.pow(10, db[k] / 20) : 0;
    // spectral flux (onsets)
    const k0 = Math.floor(70 / bh), k1 = Math.floor(3000 / bh);
    let flux = 0;
    if (this.prevMag) for (let k = k0; k < k1; k++) { const d = mag[k] - this.prevMag[k]; if (d > 0) flux += d; }
    if (!this.prevMag) this.prevMag = new Float32Array(mag.length);
    this.prevMag.set(mag);
    const hist = this.fluxHist; hist.push(flux); if (hist.length > 45) hist.shift();
    const sorted = hist.slice().sort((a, b) => a - b);
    const med = sorted[Math.floor(sorted.length / 2)] || 0;
    // room-noise level: drops at once to any quieter moment, creeps up only very slowly while you play
    // (so it follows a quiet or a loud mic alike, without mistaking a long phrase for noise)
    if (rms > 1e-6) { // ignore digital silence while the mic is still starting up
      if (!this.nInit) { this.noise = rms; this.nInit = true; }
      else if (rms < this.noise) this.noise = Math.max(rms, 5e-6); else this.noise *= 1.0003;
    }
    // pluck detection on a short (43 ms) window with log-magnitudes: fast, and works the same for a quiet
    // or a loud guitar, even while earlier notes are still ringing
    const sf = this.shortFlux(rms);
    const sh = this.sfHist; sh.push(sf); if (sh.length > 40) sh.shift();
    const sMed = sh.slice().sort((a, b) => a - b)[sh.length >> 1] || 0;
    // a ringing string makes the score flicker (on a real guitar ~0.4–0.9 against ~1–3.5 for a pluck), so
    // besides the recent level, a pluck must reach a third of how strong your usual plucks score
    const sp = this.sfPeaks || (this.sfPeaks = []);
    const usualSf = sp.length >= 4 ? sp.slice().sort((a, b) => a - b)[Math.floor(sp.length * 0.75)] : 0;
    const thr = Math.max(sMed * 1.5 + 0.035, usualSf * 0.33);
    let onset = false;
    if (sf > thr && (this.prevSf || 0) <= thr * 1.15 && rms > MIN_RMS && now - this.lastOnset > 0.07) {
      onset = true; this.lastOnset = now; this.sfPk = sf;
      if (this.onPeak > 0 && !this.onPushed) { this.peaks.push(this.onPeak); if (this.peaks.length > 16) this.peaks.shift(); }
      this.onPeak = 0; this.onPushed = false;
      if (!this.preMag) this.preMag = new Float32Array(mag.length);
      this.preMag.set(this.lastMag || mag); // spectrum just before this pluck
      this.avgN = 0; this.chordMemo = new Map();
    }
    // chords are judged on the sound 0.12–0.25 s after the pluck, averaged (steadier than single frames,
    // and past the pluck's attack noise)
    if (this.preMag && now - this.lastOnset >= 0.12 && now - this.lastOnset <= 0.25) {
      if (!this.avgD || this.avgD.length !== mag.length) { this.avgD = new Float32Array(mag.length); this.avgA = new Float32Array(mag.length); }
      if (!this.avgN) { this.avgD.fill(0); this.avgA.fill(0); }
      for (let k = 0; k < mag.length; k++) { this.avgD[k] += Math.max(0, mag[k] - this.preMag[k]); this.avgA[k] += mag[k]; }
      this.avgN++;
    }
    // loudness of the current pluck (peak shortly after it) and of your usual plucks
    if (now - this.lastOnset < 0.15) { this.onPeak = Math.max(this.onPeak || 0, rms); this.sfPk = Math.max(this.sfPk || 0, sf); }
    else if (this.sfPk > 0) { (this.sfPeaks || (this.sfPeaks = [])).push(this.sfPk); if (this.sfPeaks.length > 16) this.sfPeaks.shift(); this.sfPk = 0; }
    else if (this.onPeak > 0 && !this.onPushed) { this.onPushed = true; this.peaks.push(this.onPeak); if (this.peaks.length > 16) this.peaks.shift(); }
    if (!this.lastMag) this.lastMag = new Float32Array(mag.length);
    this.lastMag.set(mag);
    this.prevFlux = flux; this.prevSf = sf;
    // spectral floor for salience normalisation
    let fl = []; for (let k = k0; k < k1; k += 3) fl.push(mag[k]); fl.sort((a, b) => a - b);
    this.floor = Math.max(fl[Math.floor(fl.length / 2)] || 1e-7, 1e-7);
    const pitch = rms > MIN_RMS && (rms > this.noise * 2 || now - this.lastOnset < 1.5) ? this.yin() : { f: 0, clarity: 0 };
    if (this.precise && pitch.f && pitch.clarity > 0.8) { const fr = this.refine(pitch.f); if (fr) pitch.f = fr; }
    const ph = this.pHist || (this.pHist = []); ph.push([now, pitch.f && pitch.clarity > 0.8 ? 69 + 12 * Math.log2(pitch.f / this.a4) : null]); if (ph.length > 12) ph.shift();
    const out = { time: now, rms, flux, onset, lastOnset: this.lastOnset, f: pitch.f, clarity: pitch.clarity, midi: pitch.f ? 69 + 12 * Math.log2(pitch.f / this.a4) : null };
    if (this.rec) this.rec.frames.push([+(now - this.rec.t0).toFixed(3), +rms.toFixed(5), +sf.toFixed(4), onset ? 1 : 0, out.midi == null ? null : +out.midi.toFixed(2), +pitch.clarity.toFixed(2), +this.noise.toFixed(6)]);
    return out;
  }

  yin() {
    const sr = getCtx().sampleRate / 2;
    const td = this.td, ds = this.ds, n = td.length;
    for (let i = 0; i < ds.length; i++) ds[i] = 0.5 * (td[2 * i] + td[2 * i + 1]);
    const W = 1024, maxTau = Math.min(Math.floor(sr / 65), ds.length - W - 1), minTau = Math.floor(sr / 1400);
    const off = ds.length - W - maxTau;
    const dif = this.yd || (this.yd = new Float32Array(maxTau + 2));
    let run = 0; dif[0] = 1;
    let tauFound = -1;
    for (let tau = 1; tau <= maxTau; tau++) {
      let sum = 0;
      for (let i = 0; i < W; i++) { const d = ds[off + i] - ds[off + i + tau]; sum += d * d; }
      run += sum;
      dif[tau] = run > 0 ? (sum * tau) / run : 1;
    }
    for (let tau = minTau; tau <= maxTau; tau++) {
      if (dif[tau] < 0.15) { while (tau + 1 <= maxTau && dif[tau + 1] < dif[tau]) tau++; tauFound = tau; break; }
    }
    if (tauFound < 0) {
      let best = 1, bt = -1; for (let tau = minTau; tau <= maxTau; tau++) if (dif[tau] < best) { best = dif[tau]; bt = tau; }
      if (bt < 0 || best > 0.35) return { f: 0, clarity: 0 };
      tauFound = bt;
    }
    const t = tauFound;
    let better = t;
    if (t > 1 && t < maxTau) { const a = dif[t - 1], b = dif[t], c = dif[t + 1]; const den = a + c - 2 * b; if (den !== 0) better = t + (a - c) / (2 * den); }
    return { f: sr / better, clarity: 1 - dif[t] };
  }

  // mean rise of the log-spectrum (60 Hz–5 kHz) of the newest 2048 samples since the previous frame
  shortFlux(rms) {
    const N = 2048, td = this.td, off = td.length - N;
    if (!this.fre) {
      this.fre = new Float32Array(N); this.fim = new Float32Array(N); this.win = new Float32Array(N);
      for (let i = 0; i < N; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N);
      this.rev = new Uint16Array(N); for (let i = 0, j = 0; i < N; i++) { this.rev[i] = j; let b = N >> 1; while (j & b) { j ^= b; b >>= 1; } j |= b; }
      this.sfL = null; this.sfHist = [];
    }
    const re = this.fre, im = this.fim, rev = this.rev, w = this.win;
    for (let i = 0; i < N; i++) { re[rev[i]] = td[off + i] * w[i]; im[rev[i]] = 0; }
    for (let size = 2; size <= N; size <<= 1) {
      const half = size >> 1, ang = (-2 * Math.PI) / size, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let st = 0; st < N; st += size) {
        let cr = 1, ci = 0;
        for (let k = 0; k < half; k++) {
          const a = st + k, b = a + half, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nc = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nc;
        }
      }
    }
    const sr = getCtx().sampleRate, k0 = Math.max(1, Math.floor((60 * N) / sr)), k1 = Math.floor((5000 * N) / sr);
    const eps = Math.max(this.noise, 2e-6) * 24; // about the background-noise level of one bin
    if (!this.sfL) this.sfL = new Float32Array(k1);
    const L = this.sfL; let sum = 0;
    for (let k = k0; k < k1; k++) {
      const v = Math.log(Math.hypot(re[k], im[k]) + eps);
      const d = v - L[k]; if (d > 0) sum += d; L[k] = v;
    }
    if (!this.sfInit) { this.sfInit = true; return 0; }
    return sum / (k1 - k0);
  }
  // Tuner accuracy: re-measure the period at the full sample rate over the whole 170 ms buffer,
  // after a gentle low-pass so the (slightly sharp) upper partials don't pull the reading.
  refine(f) {
    const sr = getCtx().sampleRate, td = this.td, n = td.length;
    const x = this.lp || (this.lp = new Float32Array(n));
    const a = Math.exp(-2 * Math.PI * Math.min(2.2 * f, 2000) / sr);
    let y = 0; for (let i = 0; i < n; i++) { y = (1 - a) * td[i] + a * y; x[i] = y; }
    y = 0; for (let i = n - 1; i >= 0; i--) { y = (1 - a) * x[i] + a * y; x[i] = y; } // zero-phase
    const T = sr / f, lo = Math.max(2, Math.floor(T * 0.97)), hi = Math.ceil(T * 1.03) + 1;
    const W = n - hi - 1; if (W < 2 * T) return 0;
    const d = []; let best = Infinity, bi = -1;
    for (let tau = lo - 1; tau <= hi + 1; tau++) {
      let num = 0, den = 0;
      for (let i = 0; i < W; i++) { const u = x[i], v = x[i + tau], q = u - v; num += q * q; den += u * u + v * v; }
      const v = den > 0 ? num / den : 1; d.push(v);
      if (tau >= lo && tau <= hi && v < best) { best = v; bi = tau; }
    }
    if (bi < 0 || best > 0.2) return 0;
    const k = bi - (lo - 1), A = d[k - 1], B = d[k], C = d[k + 1], den = A + C - 2 * B;
    return sr / (den > 0 ? bi + (A - C) / (2 * den) : bi);
  }
  peak(f, mag = this.mag) {
    const bh = this.binHz;
    const c = f / bh, w = Math.max(1, (f * 0.018) / bh);
    let m = 0; for (let k = Math.max(1, Math.floor(c - w)); k <= Math.ceil(c + w) && k < mag.length; k++) if (mag[k] > m) m = mag[k];
    return m;
  }
  // Chord notes: which of this note's three lowest partials can show whether it was plucked?
  // Usable: no other chord note has a partial there; or it coincides only with a high overtone (3rd+) of
  // another note whose next overtones are free to compare with. Octave doublings (C3 + C4) give
  // nothing usable: the phone can't tell whether the upper octave was plucked too.
  usablePartials(midi, others) {
    const oth = others.filter((o) => o !== midi).map((o) => midiToFreq(o, this.a4));
    const hit = (fq) => { const r = []; for (const fo of oth) for (let h = 1; h * fo < fq * 1.05; h++) if (Math.abs((h * fo) / fq - 1) < 0.03) r.push([fo, h]); return r; };
    const f = midiToFreq(midi, this.a4), out = [];
    for (let k = 1; k <= 3; k++) {
      const fq = k * f, sh = hit(fq);
      if (!sh.length) { out.push({ fq, env: null }); continue; }
      if (sh.some(([, h]) => h < 3 || h > 5)) continue; // (very high overtones are too uneven to compare)
      // compare with that note's next overtones up (the phone mic cuts the low ones); they must not
      // coincide with a partial of this note or of a third chord note
      const nb = [], own = [1, 2, 3, 4, 5, 6, 7, 8].map((j) => j * f);
      let bad = false;
      for (const [fo, h] of sh) for (const x of [(h + 1) * fo, (h + 2) * fo]) {
        nb.push(x);
        if (own.some((p) => Math.abs(x / p - 1) < 0.03) || hit(x).some(([fo2]) => fo2 !== fo)) bad = true;
      }
      if (bad) continue;
      out.push({ fq, env: nb });
    }
    return out;
  }
  verifiable(midi, others) { return !others || others.length < 2 || this.usablePartials(midi, others).some((u) => u.env || !inBoom(u.fq)); }
  // was this chord note itself plucked? A usable partial must stand out: above the floor and against the
  // loudest partial where it is alone; well above that note's next overtones where it sits on one
  chordEvidence(midi, others) {
    const n = this.avgN, D = this.avgD.map((v) => v / n), A = this.avgA.map((v) => v / n);
    const fl = []; for (let k = Math.floor(70 / this.binHz); k < Math.floor(3000 / this.binHz); k += 3) fl.push(D[k]); fl.sort((a, b) => a - b);
    const dFloor = Math.max(fl[fl.length >> 1] || 1e-9, 1e-9);
    // loudest partial of the chord, leaving out the body-boom band (it would swamp the comparison)
    let ref = 0; for (const o of others) { const fo = midiToFreq(o, this.a4); for (let h = 1; h <= 6; h++) if (h * fo < BODY_LO || h * fo > BODY_HI) ref = Math.max(ref, this.peak(h * fo, D)); }
    for (const { fq, env } of this.usablePartials(midi, others)) {
      const v = this.peak(fq, D);
      if (v < dFloor * 6) continue;
      // alone there: it must have come up with this pluck and hold, and reach a small share of the
      // loudest partial (small: through a phone mic a bass string sounds far quieter than the melody).
      // The guitar body booms at ~75–135 Hz and ~160–235 Hz on every pluck (measured on a real guitar
      // through an iPhone), as loud as a bass string's partial there: nothing in those bands proves a note.
      if (!env) {
        if (inBoom(fq)) continue;
        if (v >= 0.015 * ref && this.peak(fq, A) > 3 * this.peak(fq, this.preMag)) return true;
        continue;
      }
      // on another note's overtone: well above that note's next overtones (a lone string's don't jump like that)
      if (v > 3 * Math.max(...env.map((x) => this.peak(x, A)))) return true;
    }
    return false;
  }

  salience(midi, mag = this.mag) {
    const f0 = midiToFreq(midi, this.a4);
    let odd = 0, even = 0;
    for (let h = 1; h <= 6; h++) { const p = this.peak(f0 * h, mag); if (h % 2) odd += p; else even += p; }
    return { odd, even, all: odd + even };
  }
  // Is this note sounding right now? (works for single notes and chords)
  // others: the other notes that should sound together with it (a chord) — they are not mistaken for errors
  hears(midi, others) {
    if(this.hearFrame!==this.frame){this.hearFrame=this.frame;this.hearMemo=new Map();}
    const key=midi+'|'+(others||[]).join(',');
    if(!this.hearMemo) this.hearMemo=new Map();
    if(!this.hearMemo.has(key)) this.hearMemo.set(key,this.hearsUncached(midi,others));
    return this.hearMemo.get(key);
  }
  hearsUncached(midi, others) {
    const has = (m) => !!others && others.includes(m);
    const fr = this.frame;
    if (!fr || fr.rms < MIN_RMS) return false;
    const P = SENS[this.sens] || SENS[2];
    const fresh = this.preMag && fr.time - this.lastOnset < 0.5;
    // listen a moment before judging: a string keeps sounding, a knock on the body dies at once
    if (fresh && fr.time - this.lastOnset < P.minT) return false;
    // loud enough: a real pluck, not a brush of the strings (compared with how loud you usually pluck)
    if (fresh) {
      const lvl = this.onPeak || fr.rms;
      if (lvl < P.abs) return false;
      if (this.peaks.length >= 4) { const pk = this.peaks.slice().sort((a, b) => a - b), usual = pk[Math.floor(pk.length * 0.75)]; if (lvl < P.rel * usual) return false; }
    }
    // must be newly plucked: clearly louder than just before (a note still ringing doesn't count)
    if (fresh && this.salience(midi).all < P.rise * this.salience(midi, this.preMag).all) return false;
    // a string holds its pitch; a voice slides around
    { const ps = (this.pHist || []).filter((q) => q[0] > this.lastOnset + 0.06 && q[1] != null && Math.abs(q[1] - midi) < 1).map((q) => q[1]);
      if (ps.length >= 3 && Math.max(...ps) - Math.min(...ps) > 0.45) return false;
    }
    const s0 = this.salience(midi);
    if (s0.all / (this.floor * 6) < 6) return false; // ~15 dB above floor
    // judge the pitch on what this pluck added (spectrum now minus just before it), so notes that are
    // still ringing from before (a bass, the previous chord) don't count for or against it
    let M = this.mag, s = s0;
    if (fresh) {
      if (this.dFor !== fr) { const d = this.dMag || (this.dMag = new Float32Array(this.mag.length)); for (let k = 0; k < d.length; k++) d[k] = Math.max(0, this.mag[k] - this.preMag[k]); this.dFor = fr; }
      M = this.dMag; s = this.salience(midi, M);
      if (s.all < 0.2 * s0.all) return false; // this pluck itself must carry the note
      const fl = []; for (let k = Math.floor(70 / this.binHz); k < Math.floor(3000 / this.binHz); k += 3) fl.push(M[k]); fl.sort((a, b) => a - b);
      const dFloor = Math.max(fl[fl.length >> 1] || 1e-9, 1e-9);
      if (s.all < dFloor * 6 * 4) return false;
      // a plucked string has several partials; a thump on the body is a single tone
      const f1 = midiToFreq(midi, this.a4); let np = 0;
      for (let h = 1; h <= 6; h++) if (this.peak(h * f1, M) > dFloor * 8) np++;
      if (np < P.parts) return false;
      // the note asked for must be the main new pitch, not a side effect of another note
      let best = 0, bestM = midi;
      for (let m = 38; m <= 88; m++) { const v = this.salience(m, M).all; if (v > best) { best = v; bestM = m; } }
      const pc = (a, b) => ((((a - b) % 12) + 12) % 12) === 0;
      if (!pc(bestM, midi) && !(others && others.some((o) => pc(bestM, o))) && s.all < 0.75 * best) return false;
      // in a chord, one string's overtones land on other chord notes' partials; each note must be heard
      // on partials that belong only to it, or plucking one string would pass the whole chord
      // chords: decided once, on the sound averaged over 0.12–0.25 s after the pluck (see analyze)
      if (others && others.length > 1) {
        if (fr.time - this.lastOnset < 0.25 || this.avgN < 3) return false;
        const key = midi + '|' + others.join(',');
        if (!this.chordMemo.has(key)) this.chordMemo.set(key, this.chordEvidence(midi, others));
        if (!this.chordMemo.get(key)) return false;
      }
    }
    if (fr.midi != null && fr.clarity > 0.75 && Math.abs(fr.midi - midi) < 0.5) return true;
    // a clear single pitch with a different note name (not just another octave) = the wrong note
    if (fr.midi != null && fr.clarity > 0.85) {
      const pcOff = (m) => { const d = (((fr.midi - m) % 12) + 12) % 12; return Math.min(d, 12 - d); };
      // …unless that pitch was already ringing before this pluck (a long low note under a melody)
      const ym = Math.round(fr.midi), ringing = this.preMag && this.salience(ym, this.preMag).all > 0.6 * this.salience(ym).all;
      if (!ringing && pcOff(midi) > 0.5 && !(others && others.some((o) => o !== midi && pcOff(o) <= 0.5))) return false;
    }
    // a semitone off? In a chord, compare only two low partials: the upper ones of the other chord
    // notes would otherwise make a neighbour look louder than it is
    const chordy = !!others && others.length > 1;
    // (for low notes start at a partial high enough that a semitone is at least ~2.5 FFT bins apart)
    const h0 = Math.max(1, Math.ceil((2.5 * this.binHz) / (0.0595 * midiToFreq(midi, this.a4))));
    const parts = chordy ? others.filter((o) => o !== midi).flatMap((o) => { const fo = midiToFreq(o, this.a4); return [1, 2, 3, 4, 5, 6, 7, 8].map((h) => h * fo); }) : [];
    const taken = (fq) => parts.some((p) => Math.abs(p / fq - 1) < 0.02); // that partial belongs to another chord note
    const low2 = (m, nb) => { const f = midiToFreq(m, this.a4); let v = 0; for (const h of [h0, h0 + 1]) if (!(nb && taken(h * f))) v += this.peak(h * f, M); return v; };
    const up = chordy ? low2(midi + 1, true) : this.salience(midi + 1, M).all, dn = chordy ? low2(midi - 1, true) : this.salience(midi - 1, M).all;
    const me = chordy ? low2(midi) : s.all;
    // must be a tone (energy on the partials, not in between): knocks, taps and noise are spread evenly
    { const f = midiToFreq(midi, this.a4); let on = 0, off = 0;
      // (gaps below 250 Hz are left out: the guitar body booms there on every pluck)
      let nOff = 0;
      for (let h = 1; h <= 8 && nOff < 5; h++) { const mid = (h + 0.5) * f; if (mid < 250 || taken(mid)) continue; on += this.peak(h * f, M) + this.peak((h + 1) * f, M); off += 2 * this.peak(mid, M); nOff++; }
      if (!chordy && nOff >= 2 && on < 2 * off) return false; } // (chords: the chord check above covers it)
    if (me < 1.3 * Math.max(has(midi + 1) ? 0 : up, has(midi - 1) ? 0 : dn)) return false;
    if (!chordy && s.odd < 0.35 * s.even && !has(midi + 12)) return false; // probably the octave above
    const f0 = midiToFreq(midi, this.a4);
    const sub = this.peak(f0 * 0.5, M) + this.peak(f0 * 1.5, M) + this.peak(f0 * 2.5, M);
    if (!chordy && sub > 0.6 * s.odd && midi - 12 >= 38) return false; // probably the octave below (single notes; chords are checked above)
    return true;
  }

}
export const mic = new Mic();
