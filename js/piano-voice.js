// Sampled General MIDI instruments (FluidR3 GM, CC BY 3.0) and a drum kit.
// Each instrument is one small file, fetched the first time it is used.
import { getCtx } from './audio.js?v=19';

const banks = new Map(), order = [], keep = 8;
let bus = null, busCtx = null, level = 1;
export function output() {
  const c = getCtx();
  if (busCtx !== c) {
    busCtx = c; bus = c.createGain(); bus.gain.value = level;
    const limit = c.createDynamicsCompressor();
    limit.threshold.value = -9; limit.ratio.value = 6; limit.attack.value = 0.004; limit.release.value = 0.16;
    bus.connect(limit).connect(c.destination);
  }
  return bus;
}
export function setLevel(v) { level = v; if (bus) bus.gain.value = v; }

// Phones replace the live audio context on the first tap. Decode on a separate
// one, so an instrument that is still loading is not lost with the old context.
let decoder = null;
const decoding = () => decoder ||= new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1,1,44100);
const decode = (c,data) => new Promise((ok,bad)=>{ const p=c.decodeAudioData(data,ok,bad); p?.catch?.(()=>{}); });
// Encoders add a short silence. Remove it so keys respond at once, and blend
// the loop point of sustained instruments so held notes do not click.
function prepare(c,buffer,loop) {
  const x = buffer.getChannelData(0), sr = buffer.sampleRate;
  let start = 0, peak = 0;
  for (let i=0;i<x.length;i+=7) { const a=Math.abs(x[i]); if (a>peak) peak=a; }
  while (start<x.length && Math.abs(x[start])<peak*0.012) start++;
  start = Math.max(0,start-24);
  let end = x.length, loopStart = 0, loopEnd = 0;
  if (loop && end-start>2.6*sr) {
    loopStart = Math.round(1*sr); loopEnd = Math.round(2.5*sr); end = start+loopEnd;
  }
  const out = c.createBuffer(1,Math.max(1,end-start),sr), y = out.getChannelData(0);
  y.set(x.subarray(start,end));
  if (loopEnd) {
    const n = Math.round(0.35*sr);
    for (let i=0;i<n;i++) {
      const t=i/n, a=Math.cos(t*Math.PI/2), b=Math.sin(t*Math.PI/2);
      y[loopEnd-n+i] = x[start+loopEnd-n+i]*a + x[start+loopStart-n+i]*b;
    }
  }
  return {buffer:out,loop:loopEnd ? [loopStart/sr,loopEnd/sr] : null};
}
export function load(id) {
  const found = banks.get(id);
  if (found) return found.ready;
  const bank = {notes:null}; banks.set(id,bank);
  bank.ready = (async()=>{
    const file = id==='drums' ? 'drums' : String(id).padStart(3,'0');
    const r = await fetch('sounds/'+file+'.bin'); if (!r.ok) throw Error('sound '+r.status);
    const data = await r.arrayBuffer(), size = new DataView(data).getUint32(0,true);
    const head = JSON.parse(new TextDecoder().decode(new Uint8Array(data,4,size))), c = decoding();
    bank.notes = await Promise.all(head.notes.map(async([key,at,len])=>({key,...prepare(c,await decode(c,data.slice(4+size+at,4+size+at+len)),head.loop)})));
  })();
  bank.ready.catch(()=>banks.delete(id));
  if (id!=='drums') { order.push(id); while (order.length>keep) { const old=order.shift(); if (!order.includes(old)) banks.delete(old); } }
  return bank.ready;
}
export const loaded = id => !!banks.get(id)?.notes;

// Start a note now or at an audio time. Returns stop(), or null until loaded.
export function play(id,note,velocity=88,{when=0,length=0,gain=1,to}={}) {
  const bank = banks.get(id);
  if (!bank?.notes) { load(id).catch(()=>{}); return null; }
  const c = getCtx(), t = Math.max(c.currentTime,when);
  const s = bank.notes.reduce((a,b)=>Math.abs(b.key-note)<Math.abs(a.key-note)?b:a);
  const node = c.createBufferSource(), g = c.createGain();
  node.buffer = s.buffer; node.playbackRate.value = 2**((note-s.key)/12);
  if (s.loop) { node.loop=true; node.loopStart=s.loop[0]; node.loopEnd=s.loop[1]; }
  g.gain.setValueAtTime(gain*(0.08+0.92*(velocity/127)**1.6),t);
  node.connect(g).connect(to || output()); node.start(t);
  let ended = false;
  const stop = (at=c.currentTime,fade=s.loop?0.09:0.12) => {
    if (ended || c.state==='closed') return; ended = true;
    const e = Math.max(at,t+0.02);
    g.gain.setTargetAtTime(0,e,fade); try { node.stop(e+fade*6); } catch {}
  };
  node.onended = () => { ended = true; g.disconnect(); };
  if (length) stop(t+length);
  return stop;
}
export function drum(key,when,velocity=1,to) {
  const s = banks.get('drums')?.notes?.find(n=>n.key===key); if (!s) return false;
  const c = getCtx(), node = c.createBufferSource(), g = c.createGain();
  node.buffer = s.buffer; g.gain.value = velocity; node.connect(g).connect(to || output()); node.start(Math.max(c.currentTime,when));
  node.onended = () => g.disconnect();
  return true;
}
