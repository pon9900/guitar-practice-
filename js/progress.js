// progress.js — practice time, daily goal, streak, XP / level, best results per song
const KEY = 'gp:progress';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);

function load() {
  try { const v = JSON.parse(localStorage.getItem(KEY)); if (v && typeof v === 'object') return v; } catch (e) { /* storage off */ }
  return {};
}
const P = Object.assign({ xp: 0, days: {}, streak: 0, lastDay: null, goal: 15, best: {}, last: null }, load());
function save() { try { localStorage.setItem(KEY, JSON.stringify(P)); } catch (e) { /* storage off */ } }

const listeners = new Set();
export const onProgress = (fn) => listeners.add(fn);
const emit = (ev) => { for (const fn of listeners) fn(ev); };

// level n needs 60*n*(n-1) XP in total: 0, 120, 360, 720, 1200 ...
export function levelInfo(xp = P.xp) {
  let lv = 1; while (60 * (lv + 1) * lv <= xp) lv++;
  const lo = 60 * lv * (lv - 1), hi = 60 * (lv + 1) * lv;
  return { lv, xp, into: xp - lo, need: hi - lo, pct: (xp - lo) / (hi - lo) };
}
export function addXP(n, why = '') {
  if (!n) return;
  const before = levelInfo().lv;
  P.xp = Math.max(0, Math.round(P.xp + n)); save();
  const after = levelInfo().lv;
  emit({ type: 'xp', n, why });
  if (after > before) emit({ type: 'level', lv: after });
}
function touchDay() {
  const t = today();
  if (P.lastDay === t) return;
  if (P.lastDay && dayDiff(P.lastDay, t) === 1) P.streak += 1;
  else P.streak = 1;
  P.lastDay = t;
}
// called every second while something practice-like is running
let secs = 0;
export function tickPractice() {
  const t = today();
  touchDay();
  P.days[t] = (P.days[t] || 0) + 1;
  secs++;
  if (secs % 60 === 0) addXP(5, 'ซ้อมครบ 1 นาที');
  if (P.days[t] === P.goal * 60) { addXP(50, 'ถึงเป้าวันนี้'); emit({ type: 'goal' }); }
  // keep 60 days of history
  const keys = Object.keys(P.days); if (keys.length > 60) { keys.sort(); delete P.days[keys[0]]; }
  if (secs % 5 === 0) save();
  emit({ type: 'tick' });
}
export function todayMinutes() { return Math.floor((P.days[today()] || 0) / 60); }
export function streak() {
  if (!P.lastDay) return 0;
  const d = dayDiff(P.lastDay, today());
  return d <= 1 ? P.streak : 0;
}
export const goal = () => P.goal;
export function setGoal(m) { P.goal = m; save(); emit({ type: 'tick' }); }
export function week() {
  const out = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    out.push({ k, min: Math.floor((P.days[k] || 0) / 60), wd: d.getDay() });
  }
  return out;
}
// best result per song: stars 0-3, acc %
export function best(key) { return P.best[key] || null; }
export function record(key, acc) {
  const stars = acc >= 95 ? 3 : acc >= 80 ? 2 : acc >= 60 ? 1 : 0;
  const prev = P.best[key];
  const isBest = !prev || acc > prev.acc;
  if (isBest) P.best[key] = { acc, stars: Math.max(stars, prev ? prev.stars : 0) };
  save();
  return { stars, isBest, prevStars: prev ? prev.stars : 0 };
}
export function setLast(key, title) { P.last = { key, title }; save(); }
export const last = () => P.last;
export const totalStars = () => Object.values(P.best).reduce((a, b) => a + (b.stars || 0), 0);
