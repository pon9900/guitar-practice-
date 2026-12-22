// Loaded first and on its own. If the app cannot start, say so, drop the saved
// copy of the app and load a clean one. Practice data (localStorage) is kept.
(function () {
  var failed = '', shown = false;
  function mark(url) { try { return new URL(url, location.href).origin === location.origin; } catch (e) { return false; } }
  function repair() {
    var jobs = [];
    if ('serviceWorker' in navigator) jobs.push(navigator.serviceWorker.getRegistrations().then(function (all) {
      return Promise.all(all.filter(function (r) { return location.href.indexOf(r.scope) === 0; }).map(function (r) { return r.unregister(); }));
    }));
    if (window.caches) jobs.push(caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k.indexOf('gp-') === 0 && k !== 'gp-sounds-1'; }).map(function (k) { return caches.delete(k); }));
    }));
    var urls = performance.getEntriesByType('resource').map(function (r) { return r.name; }).filter(function (u) { return mark(u) && /\.(js|css)(\?|$)/.test(u); });
    jobs.push(Promise.all(jobs.slice()).catch(function () {}).then(function () {
      return Promise.all(urls.map(function (u) { return fetch(u, {cache: 'reload'}).catch(function () {}); }));
    }));
    var done = function () { location.replace(location.pathname + '?fresh=' + Date.now() + location.hash); };
    Promise.all(jobs).then(done, done);
    setTimeout(done, 12000);
  }
  function check() {
    if (window.gpReady || shown || !document.body) return;
    shown = true;
    var tried; try { tried = sessionStorage.getItem('gp:repair'); sessionStorage.setItem('gp:repair', '1'); } catch (e) { tried = '1'; }
    var box = document.createElement('div'), text = document.createElement('p'), button = document.createElement('button');
    box.id = 'gp-repair'; box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;inset:auto 12px calc(80px + env(safe-area-inset-bottom));z-index:9999;padding:16px;border-radius:16px;background:#4a2a20;color:#fff;border:1px solid #ff9981;font-size:15px';
    text.style.margin = '0 0 10px';
    button.className = 'btn pri'; button.textContent = 'ซ่อมและโหลดใหม่'; button.onclick = function () { button.disabled = true; button.textContent = 'กำลังโหลดใหม่…'; repair(); };
    box.append(text, button); document.body.append(box);
    if (!tried && navigator.onLine !== false) { text.textContent = 'พบไฟล์ค้างจากเวอร์ชันเก่า กำลังโหลดใหม่ให้…'; button.hidden = true; repair(); }
    else text.textContent = 'แอปเปิดไม่สำเร็จ' + (failed ? ' (' + failed + ')' : '') + ' ข้อมูลการซ้อมยังอยู่ครบ';
  }
  window.addEventListener('error', function (e) {
    if (window.gpReady) return;
    var script = e.target && e.target.tagName === 'SCRIPT';
    if (!script && !(e.filename && mark(e.filename))) return;
    failed = script ? 'โหลดไฟล์ไม่ได้' : String(e.message || '').slice(0, 120);
    setTimeout(check, 300);
  }, true);
  window.addEventListener('load', function () { setTimeout(check, 15000); });
  window.addEventListener('gp-ready', function () { try { sessionStorage.removeItem('gp:repair'); } catch (e) {} });
})();
