/* Start of the app. */
'use strict';
(async () => {
  $('#nav').innerHTML = NAV.map(([v, t, i]) => '<a href="' + to(v) + '" data-v="' + v + '">' + I[i] + t + '</a>').join('') + '<a class="only-rail" href="#/menu" data-v="menu">' + I.menu + 'Menu</a>';
  document.addEventListener('click', e => { const a = e.target.closest('a[href^="#/"]'); if (a && !e.defaultPrevented && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go(...a.getAttribute('href').slice(2).split('/').map(decodeURIComponent)); } });
  await loadState(); look(); if (S.set.checked) ensureDay();
  render(true); { const f = SCROLL[route[0]]; if (f) scrollTo(0, f(...route.slice(1)) || 0); }
  let now = today(); // a new day may start while the app stays open
  const wake = () => {
    if (document.visibilityState !== 'visible') { clockQ(1); commit(); if (navigator.onLine) syncNow(); return; }
    if (qRun) qRun.last = Date.now(); const other = adoptDisk(); if (other) planMemo = null;
    if (today() !== now) { now = today(); planMemo = null; if (S.set.checked) ensureDay(); if (route[0] !== 'quiz') render(); } else if (other && route[0] !== 'quiz') render();
    awake(); loadIndex(); syncNow();
  };
  document.addEventListener('visibilitychange', wake); addEventListener('pagehide', () => { clockQ(1); commit(); }); addEventListener('online', () => { syncNow(); if (route[0] === 'news') loadIndex(true); });
  setInterval(() => { if (today() !== now && document.visibilityState === 'visible') wake(); }, 3e4);
  if (S.set.checked) checkTimer(); syncNow(); if (S.set.checked) dailySnapshot();
  const keepAll = async () => { // every subject and the last days of news stay on the device for offline use
    try {
      if (!navigator.serviceWorker || !navigator.serviceWorker.controller) return; const c = await caches.open('gpsc2-content');
      for (const s of D.subjects) { const u = new URL('content/' + s.id + '.json?v=' + D.files[s.id], location.href.split('#')[0]).href; if (!await c.match(u)) await fetch(u); }
      const i = NEWS.idx; if (i) for (const x of i.days.slice(0, 7)) if (!NEWS.days[x.d]) await dayFile(x.d);
    } catch (e) { }
  };
  setTimeout(keepAll, 4000); if (navigator.serviceWorker) navigator.serviceWorker.addEventListener('controllerchange', () => { if (NEWS.bad) loadIndex(true); setTimeout(keepAll, 1500); });
  if ('serviceWorker' in navigator) {
    let told = false; const tell = () => { if (told) return; told = true; const show = () => { if (route[0] === 'quiz' || (S.timer && S.timer.run) || sheets.length) { setTimeout(show, 15000); return; } const el = document.createElement('button'); el.id = 'newv'; el.textContent = 'New version ready. Refresh'; el.onclick = () => { commit(); location.reload(); }; document.body.appendChild(el); }; show(); };
    navigator.serviceWorker.addEventListener('message', e => { if (e.data === 'new-version') tell(); });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(() => navigator.serviceWorker.ready).then(r => { if (r.active) r.active.postMessage('check'); }).catch(() => { });
  }
})();
