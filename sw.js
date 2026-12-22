// Versioned app-shell cache. Activate a complete release without interrupting practice.
const RELEASE = '21';
const VERSION = 'gp-guitar-practice-release' + RELEASE;
const FILES = ["./","index.html","manifest.webmanifest","js/boot.js?v=21","js/app.js?v=21","js/piano.js?v=21","js/piano-control.js?v=21","js/piano-midi.js?v=21","data/piano-songs.json?v=21","js/midi-protocol.js?v=21","js/piano-db.js?v=21","js/piano-rhythm.js?v=21","js/piano-tutor.js?v=21","js/piano-voice.js?v=21","data/kawes-888.json?v=21","control.css?v=21","js/piano-link.js?v=21","js/midi-inputs.js?v=21","js/piano-core.js?v=21","piano.css?v=21","studio.css?v=21","js/piano-course.js?v=21","js/piano-studio.js?v=21","studio.svg","js/beat-clock.js?v=21","js/chord-coach.js?v=21","js/tab-layout.js?v=21","js/audio.js?v=21","js/music.js?v=21","js/progress.js?v=21","js/rec-worklet.js?v=21","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","songs/01-open-strings.musicxml","songs/02-c-major-scale.musicxml","songs/03-ode-to-joy.musicxml","songs/04-greensleeves.musicxml","songs/05-arpeggio-pima.musicxml","songs/index.json","songs/m/m001.json","songs/m/m002.json","songs/m/m003.json","songs/m/m004.json","songs/m/m005.json","songs/m/m006.json","songs/m/m007.json","songs/m/m008.json","songs/m/m009.json","songs/m/m010.json","songs/m/m011.json","songs/m/m012.json","songs/m/m013.json","songs/m/m014.json","songs/m/m015.json","songs/m/m016.json","songs/m/m017.json","songs/m/m018.json","songs/h/h01.json","songs/h/h02.json","songs/h/h03.json","songs/h/h04.json","songs/h/h05.json","songs/h/h06.json","songs/h/h07.musicxml","songs/h/h08.json","songs/h/h09.json","songs/h/h10.json","songs/h/h11.json","songs/h/h12.json","songs/h/h13.json","songs/h/h14.json","songs/h/h15.json","songs/h/h16.json","songs/h/h17.json","songs/h/h18.json","songs/g/g001.json","songs/g/g002.json","songs/g/g003.json","songs/g/g004.json","songs/g/g005.json","songs/g/g006.json","songs/g/g007.json","songs/g/g008.json","songs/g/g009.json","songs/g/g010.json","songs/g/g011.json","songs/g/g012.json","songs/g/g013.json","songs/g/g014.json","songs/g/g015.json","songs/g/g016.json","songs/g/g017.json","songs/g/g018.json","songs/g/g019.json","songs/g/g020.json","songs/g/g021.json","songs/g/g022.json","songs/g/g023.json","songs/g/g024.json","songs/g/g025.json","songs/g/g026.json","songs/g/g027.json","songs/g/g028.json","songs/g/g029.json","songs/g/g030.json","songs/g/g031.json","songs/g/g032.json","songs/g/g033.json","songs/g/g034.json","songs/g/g035.json","songs/g/g036.json","songs/g/g037.json","songs/g/g038.json","songs/g/g039.json","songs/g/g040.json","songs/g/g041.json","songs/g/g042.json","songs/g/g043.json","songs/g/g044.json","songs/g/g045.json","songs/g/g046.json","songs/g/g047.json","songs/g/g048.json","songs/g/g049.json","songs/g/g050.json","songs/g/g051.json","songs/g/g052.json","songs/g/g053.json","songs/g/g054.json","songs/g/g055.json","songs/g/g056.json","songs/g/g057.json","songs/g/g058.json","songs/g/g059.json","songs/g/g060.json","songs/g/g061.json","songs/g/g062.json","songs/g/g063.json","songs/g/g064.json","songs/g/g065.json","songs/g/g066.json","songs/g/g067.json","songs/g/g068.json","songs/g/g069.json","songs/g/g070.json","songs/g/g071.json","songs/g/g072.json","songs/g/g073.json","songs/g/g074.json","songs/g/g075.json","songs/g/g076.json","songs/g/g077.json","songs/g/g078.json","songs/g/g079.json","songs/g/g080.json","songs/g/x01.json","songs/g/x02.json","songs/e/arp-block.json","songs/e/arp-p-im-a.json","songs/e/arp-pami.json","songs/e/arp-pima.json","songs/e/arp-pimi.json","songs/e/chord-C-Am-F-G.json","songs/e/chord-C-G.json","songs/e/chord-D-A.json","songs/e/chord-Dm-A7.json","songs/e/chord-E-Am-Dm.json","songs/e/chord-Em-Am.json","songs/e/chord-G-D-Em-C.json","songs/e/chord-andalusian.json","songs/e/chord-blues-E.json","songs/e/chord-dom7.json","songs/e/drill-1234-shift.json","songs/e/drill-1234.json","songs/e/penta-Ablues-box1.json","songs/e/penta-Am-box1.json","songs/e/penta-Am-box2.json","songs/e/penta-Am-box3.json","songs/e/penta-Am-box4.json","songs/e/penta-Am-box5.json","songs/e/penta-C-major.json","songs/e/penta-Em-open.json","songs/e/penta-G-major-open.json","songs/e/scale-A-harmonic.json","songs/e/scale-A-major.json","songs/e/scale-A-minor-pos5.json","songs/e/scale-A-minor.json","songs/e/scale-C-major-pos7.json","songs/e/scale-C-major.json","songs/e/scale-D-major.json","songs/e/scale-D-minor.json","songs/e/scale-E-major.json","songs/e/scale-E-minor.json","songs/e/scale-F-major.json","songs/e/scale-G-major-pos2.json","songs/e/scale-G-major.json","songs/s/s001.json","songs/s/s002.json","songs/s/s003.json","songs/s/s004.json","songs/s/s005.json","songs/s/s006.json","songs/s/s007.json","songs/s/s008.json","songs/s/s009.json","songs/s/s010.json","songs/s/s011.json","songs/s/s012.json","songs/s/s013.json","songs/s/s014.json","songs/s/s015.json","songs/thai/lao-duang-duen.json","songs/thai/lao-siang-thian.json"];
const CORE = FILES.filter(f => !f.startsWith('songs/') || f === 'songs/index.json');
const SONGS = FILES.filter(f => f.startsWith('songs/') && f !== 'songs/index.json');
// Songs are saved after the new release is running, so they never delay it.
let saving;
async function saveSongs() {
  const s = await caches.open('gp-sounds-1');
  for (const f of ['sounds/000.bin', 'sounds/drums.bin', 'sounds/033.bin']) if (!await s.match(f)) await s.add(f).catch(() => {});
  try {
    const list = await (await fetch('data/piano-songs.json?v=' + RELEASE)).json();
    for (const { file } of list) if (!await s.match('data/piano/' + file)) await s.add('data/piano/' + file).catch(() => {});
  } catch (err) { /* next visit */ }
  const c = await caches.open(VERSION);
  const have = new Set((await c.keys()).map(r => r.url));
  const missing = SONGS.filter(f => !have.has(new URL(f, self.registration.scope).href));
  for (let i = 0; i < missing.length; i += 8) {
    await Promise.allSettled(missing.slice(i, i + 8).map(f => c.add(new Request(f, {cache: 'reload'}))));
  }
}
self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(CORE.map(f => new Request(f, {cache: 'reload'})));
    // The server can briefly serve files from two releases during a deploy.
    // Refuse a mixed set; the browser retries on the next visit.
    for (const f of ['index.html', 'js/app.js?v=' + RELEASE, 'js/piano.js?v=' + RELEASE]) {
      if (!(await (await c.match(f)).text()).includes('.js?v=' + RELEASE)) { await caches.delete(VERSION); throw Error('mixed release: ' + f); }
    }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== VERSION && (k.startsWith('gp-guitar-practice-') || k === 'gp-35199efda6')).map(k => caches.delete(k)));
    await self.clients.claim();
    // Legacy shells don't listen for controllerchange. Refresh only the
    // explicit update link, never an ordinary session or another open tab.
    for (const client of await self.clients.matchAll({type:'window'})) {
      const url = new URL(client.url);
      if (url.pathname === new URL(self.registration.scope).pathname && url.searchParams.has('update')) {
        client.navigate(self.registration.scope + '#piano').catch(() => {});
      }
    }
  })());
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  if (e.request.url.endsWith('songs/index.json')) e.waitUntil(saving ||= saveSongs().catch(() => {}).finally(() => { saving = null; }));
  // Instruments and demo pieces never change, so they survive app updates.
  if (/\/(sounds|data\/demo|data\/piano)\//.test(e.request.url)) {
    e.respondWith((async () => {
      const c = await caches.open('gp-sounds-1'), hit = await c.match(e.request);
      if (hit) return hit;
      const r = await fetch(e.request);
      if (r.ok) { try { await c.put(e.request, r.clone()); } catch (err) {} }
      return r;
    })());
    return;
  }
  e.respondWith((async () => {
    const c = await caches.open(VERSION);
    if (e.request.mode === 'navigate') {
      const shell = await c.match('index.html');
      if (shell) return shell;
    }
    const cached = await c.match(e.request);
    if (cached) return cached;
    try {
      const response = await fetch(e.request);
      if (response.ok) { try { await c.put(e.request, response.clone()); } catch (err) {} }
      return response;
    } catch (err) {
      // Never return an HTML document to a failed JS, JSON, or audio request.
      if (e.request.mode === 'navigate') return (await c.match('index.html')) || Response.error();
      return Response.error();
    }
  })());
});
