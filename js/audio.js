// audio.js — shared AudioContext, plucked-string synth, metronome click, microphone analysis
import { midiToFreq } from './music.js';

let ctx = null, master = null;
const cache = new Map();
let noiseBuf = null;

function setSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch (e) { /* not supported */ }
}

function build() {
  const AC = window.AudioContext || window.webkitAudioContext;
  setSession('playback'); // play even when the iPhone's silent switch is on (iOS 17+); set before creating the context
  ctx = new AC({ latencyHint: 'interactive' });
  master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -12; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  cache.clear(); noiseBuf = null;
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
export function unlockAudio() {
  if (!ctx || ctx.state === 'closed') build();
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
}

// ---------- microphone ----------
export class Mic {
  constructor() {
    this.on = false; this.a4 = 440; this.listeners = new Set();
    this.prevMag = null; this.fluxHist = []; this.lastOnset = -1; this.noise = 1e-4;
  }
  async start() {
    const c = getCtx();
    if (this.on) return;
    if (this.testUrl) { // automated tests: feed a recording instead of the microphone
      const ab = await (await fetch(this.testUrl)).arrayBuffer();
      const buf = await c.decodeAudioData(ab);
      const s = c.createBufferSource(); s.buffer = buf;
      this.attach(s); s.start(); this.testSrc = s;
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('เบราว์เซอร์นี้ใช้ไมค์ไม่ได้ (ต้องเปิดผ่าน https หรือเพิ่มลงหน้าจอโฮม)');
    setSession('play-and-record');
    if (ctx.state !== 'running') { try { ctx.close(); } catch (e) { /* ignore */ } build(); ctx.resume().catch(() => {}); }
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    this.attach(c.createMediaStreamSource(this.stream));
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
    this.on = true; micActive = true; this.prevMag = null; this.fluxHist = []; this.lastOnset = -1;
    const loop = () => { if (!this.on) return; this.frame = this.analyze(); for (const fn of this.listeners) fn(this.frame); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  }
  stop() {
    this.on = false; micActive = false; cancelAnimationFrame(this.raf);
    try { this.src && this.src.disconnect(); } catch (e) {}
    try { this.testSrc && this.testSrc.stop(); } catch (e) {}
    this.testSrc = null;
    if (this.stream) this.stream.getTracks().forEach((t) => t.stop());
    this.stream = null; this.src = null;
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
    if (rms < this.noise * 3) this.noise = this.noise * 0.95 + rms * 0.05; else this.noise = Math.min(this.noise * 1.001, rms);
    this.noise = Math.max(this.noise, 2e-5);
    let onset = false;
    if (flux > med * 3 + 0.02 && rms > Math.max(0.004, this.noise * 4) && now - this.lastOnset > 0.08 && flux >= (this.prevFlux || 0)) {
      onset = true; this.lastOnset = now;
      if (!this.preMag) this.preMag = new Float32Array(mag.length);
      this.preMag.set(this.lastMag || mag); // spectrum just before this pluck
    }
    if (!this.lastMag) this.lastMag = new Float32Array(mag.length);
    this.lastMag.set(mag);
    this.prevFlux = flux;
    // spectral floor for salience normalisation
    let fl = []; for (let k = k0; k < k1; k += 3) fl.push(mag[k]); fl.sort((a, b) => a - b);
    this.floor = Math.max(fl[Math.floor(fl.length / 2)] || 1e-7, 1e-7);
    const pitch = rms > Math.max(0.003, this.noise * 3) ? this.yin() : { f: 0, clarity: 0 };
    return { time: now, rms, flux, onset, lastOnset: this.lastOnset, f: pitch.f, clarity: pitch.clarity, midi: pitch.f ? 69 + 12 * Math.log2(pitch.f / this.a4) : null };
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

  peak(f, mag = this.mag) {
    const bh = this.binHz;
    const c = f / bh, w = Math.max(1, (f * 0.018) / bh);
    let m = 0; for (let k = Math.max(1, Math.floor(c - w)); k <= Math.ceil(c + w) && k < mag.length; k++) if (mag[k] > m) m = mag[k];
    return m;
  }
  salience(midi, mag = this.mag) {
    const f0 = midiToFreq(midi, this.a4);
    let odd = 0, even = 0;
    for (let h = 1; h <= 6; h++) { const p = this.peak(f0 * h, mag); if (h % 2) odd += p; else even += p; }
    return { odd, even, all: odd + even };
  }
  // Is this note sounding right now? (works for single notes and chords)
  hears(midi) {
    const fr = this.frame;
    if (!fr || fr.rms < Math.max(0.003, this.noise * 3)) return false;
    if (fr.midi != null && fr.clarity > 0.75 && Math.abs(fr.midi - midi) < 0.5) return true;
    const s = this.salience(midi);
    const ratio = s.all / (this.floor * 6);
    if (ratio < 6) return false; // ~15 dB above floor
    const up = this.salience(midi + 1).all, dn = this.salience(midi - 1).all;
    if (s.all < 1.3 * Math.max(up, dn)) return false;
    if (s.odd < 0.35 * s.even) return false; // probably the octave above
    const f0 = midiToFreq(midi, this.a4);
    const sub = this.peak(f0 * 0.5) + this.peak(f0 * 1.5) + this.peak(f0 * 2.5);
    if (sub > 0.6 * s.odd && midi - 12 >= 40) return false; // probably the octave below
    // must be newly plucked: louder than just before the last onset (ignores notes still ringing)
    if (this.preMag && this.frame.time - this.lastOnset < 0.5) {
      const pre = this.salience(midi, this.preMag).all;
      if (s.all < 1.25 * pre) return false;
    }
    return true;
  }
}
export const mic = new Mic();
