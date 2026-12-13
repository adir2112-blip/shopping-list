// עדכון עצמי לאפליקציית האנדרואיד: בודק אם יש גרסה חדשה של האתר, מוריד ברקע ומחליף כשהאפליקציה ברקע / בפתיחה הבאה
(function () {
  const C = window.Capacitor;
  if (!C || !C.isNativePlatform || !C.isNativePlatform() || !C.Plugins || !C.Plugins.CapacitorUpdater) return;
  const U = C.Plugins.CapacitorUpdater;
  const REPO = 'adir2112-blip/shopping-list';
  U.notifyAppReady().catch(() => {});   // הגרסה הנוכחית עלתה תקין (אחרת חוזרים אוטומטית לקודמת)

  let pending = null, busy = false;
  async function check() {
    if (busy || !navigator.onLine) return;
    const last = Number(localStorage.getItem('updCheckAt') || 0);
    if (Date.now() - last < 10 * 60 * 1000) return;      // לא יותר מפעם ב-10 דקות
    busy = true;
    try {
      localStorage.setItem('updCheckAt', String(Date.now()));
      const r = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, { headers: { Accept: 'application/vnd.github.sha' }, cache: 'no-store' });
      if (!r.ok) return;
      const sha = (await r.text()).trim();
      if (!/^[0-9a-f]{40}$/.test(sha)) return;
      const ver = sha.slice(0, 12);
      const cur = await U.current();
      if (cur && cur.bundle && cur.bundle.version === ver) return;
      const list = await U.list().catch(() => ({ bundles: [] }));
      let b = (list.bundles || []).find(x => x.version === ver && x.status !== 'error');
      if (!b) b = await U.download({ url: `https://codeload.github.com/${REPO}/zip/${sha}`, version: ver });
      await U.next({ id: b.id });
      pending = b;
    } catch (e) { console.warn('update check', e); }
    finally { busy = false; }
  }
  // מחילים כשיוצאים מהאפליקציה, כדי לא לקפוץ באמצע שימוש
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && pending) { const b = pending; pending = null; U.set({ id: b.id }).catch(() => {}); }
    else if (!document.hidden) check();
  });
  setTimeout(check, 4000);
})();
