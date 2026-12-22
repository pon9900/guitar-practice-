// All pitches are concert MIDI numbers. White key #24 = C4 = 60.
export const degrees = [1, 0, 2, 0, 3, 4, 0, 5, 0, 6, 0, 7];
export const solfege = ['', 'โด', 'เร', 'มี', 'ฟา', 'ซอล', 'ลา', 'ที'];
export const white = n => degrees[n % 12];
export const inRange = n => Number.isInteger(n) && n >= 21 && n <= 108;
export const step = n => Math.floor(n / 12) * 7 + (white(n) || white(n - 1)) - 1;

function drill(id, title, pitches, fingers, info, bpm = 70) {
  const steps = pitches.map((pitch, i) => ({
    notes: [].concat(pitch), beats: Array.isArray(pitch) ? 2 : 1, finger: fingers[i]
  }));
  return { id, title, steps, info, bpm };
}
const upDown = a => [...a, ...a.slice(0,-1).reverse()];
const major = [60,62,64,65,67,69,71,72];
const fingers = 'เลขนิ้ว 1 คือโป้ง ไล่ไปจนถึง 5 คือนิ้วก้อย';
export const lessons = [
  drill('five', 'ห้านิ้วแรก · มือขวา', upDown(major.slice(0,5)), '123454321', 'วางนิ้วโป้งขวาที่โดกลาง C4 (คีย์ขาวที่ 24) แล้ววางอีกสี่นิ้วบนคีย์ขาวถัดไป'),
  drill('left', 'ห้านิ้วแรก · มือซ้าย', upDown([48,50,52,53,55]), '543212345', 'วางนิ้วก้อยซ้ายที่ C3 ต่ำกว่าโดกลาง 1 อ็อกเทฟ'),
  drill('scale', 'สเกล C เมเจอร์ · มือขวา', upDown(major), '123123454321321', 'ตอนขึ้นสอดนิ้วโป้งใต้กลางจาก E4 ไป F4 ตอนลงข้ามนิ้วกลางกลับมาที่ E4'),
  drill('g', 'สเกล G เมเจอร์ · มือขวา', upDown([67,69,71,72,74,76,78,79]), '123123454321321', 'ใช้คีย์ดำ F♯ ก่อนกลับถึง G'),
  drill('minor', 'สเกล A ไมเนอร์ · มือขวา', upDown([57,59,60,62,64,65,67,69]), '123123454321321', fingers),
  drill('arp', 'อาร์เปจจิโอ C · มือขวา', upDown([60,64,67,72]), '1235321', 'เล่นโน้ตในคอร์ดทีละตัวให้เสียงต่อกัน'),
  drill('chords', 'คอร์ด C · Am · F · G', [[60,64,67],[57,60,64],[53,57,60],[55,59,62],[60,64,67]], '', 'กดทั้งสามเสียงพร้อมกัน ยกมือก่อนเปลี่ยนคอร์ด ใช้ MIDI หรือแตะจอหลายจุด', 60),
  drill('both', 'สองมือ · ห่างกัน 1 อ็อกเทฟ', upDown(major.slice(0,5)).map(n=>[n-12,n]), '', 'กดสองมือพร้อมกัน เริ่มจากนิ้วก้อยซ้ายที่ C3 และโป้งขวาที่ C4', 60),
  drill('free', 'เล่นอิสระ · 88 คีย์', [], '', 'ลองกดหลายคีย์พร้อมกันเพื่อดูชื่อคอร์ด หรือเลื่อนไปลองโน้ตต่ำและสูงได้ตั้งแต่ A0 ถึง C8')
];
export function melody(id, song) {
  const { notes, bpm, source = {} } = song;
  const stride = song.stride || 3, steps = [];
  for (let i = 0; i < notes.length; i += stride) {
    const beats = i + stride < notes.length ? notes[i+stride] - notes[i] : notes[i+1];
    if (!inRange(notes[i+2]) || !(beats > 0)) throw Error('Invalid melody');
    steps.push({ notes: [notes[i+2]], beats, duration: notes[i+1] });
  }
  if (!steps.length) throw Error('Empty melody');
  return { id, steps, bpm, info: song.composer + ' · ฝึกแนวทำนองทีละตัว',
    credit: [source.original, source.site, source.maintainer, source.license].filter(Boolean).join(' · ') };
}

export function chordName(notes) {
  const pcs = [...new Set(notes.map(n => n % 12))];
  const shapes = { '0,4,7':'', '0,3,7':'m', '0,3,6':'dim', '0,4,7,10':'7', '0,3,7,10':'m7', '0,4,7,11':'maj7' };
  for (const root of pcs) {
    const key = pcs.map(n => (n-root+12)%12).sort((a,b)=>a-b).join(',');
    if (Object.hasOwn(shapes, key)) return ['C','C♯','D','E♭','E','F','F♯','G','A♭','A','B♭','B'][root] + shapes[key];
  }
  return '';
}

// One note-on per step, including repeated notes. Physical key-down, not
// pedal sustain, determines whether every note in a chord is present.
export class Practice {
  constructor(steps) {
    this.steps = steps;
    this.index = this.misses = 0;
    this.retry = false;
  }
  get current() { return this.steps[this.index]; }
  get score() { return this.index ? Math.round(100*(this.index-this.misses)/this.index) : 0; }
  play(note, held) {
    if (!this.current) return 'idle';
    const target = this.current.notes;
    if (!target.includes(note) || (target.length > 1 && held.some(n => !target.includes(n)))) {
      this.retry = true;
      return 'miss';
    }
    if (!target.every(n => held.includes(n))) return 'partial';
    if (this.retry) this.misses++;
    this.retry = false;
    this.index++;
    return this.current ? 'hit' : 'done';
  }
}

export function midiEvent([status, data, value]) {
  const type = status & 240, channel = status & 15;
  if (type === 176) {
    if (data === 64) return { type:'pedal', channel, down:value >= 64 };
    if (data === 120 || data === 123) return { type:'clear', channel };
  }
  if ((type !== 128 && type !== 144) || !inRange(data) || !Number.isInteger(value)) return null;
  return { type:type === 144 && value > 0 ? 'down' : 'up', channel, note:data, velocity:value };
}

// Confirm a stable pitch, then require a release or a new pitch. Silence
// between repeated notes prevents a ringing tone from completing a phrase.
export function pitchGate() {
  let last, candidate, since, heard = -Infinity;
  return ({midi, time, clarity}) => {
    const n = Math.round(midi);
    if (time - heard > 0.1) last = null;
    if (midi == null || !inRange(n) || clarity < 0.86 || Math.abs(midi-n) > 0.36) {
      candidate = null;
      return;
    }
    heard = time;
    if (n !== candidate) { candidate = n; since = time; }
    if (time - since >= 0.045 && n !== last) { last = n; return n; }
  };
}
