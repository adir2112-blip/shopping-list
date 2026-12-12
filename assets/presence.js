// ============================================
// "מישהו בסופר עכשיו": כשבן משפחה מסמן מוצרים, השאר רואים שהוא בסופר
// Supabase Realtime Presence, ערוץ לכל משפחה. בלי שמירה במסד.
// ============================================
(function () {
  const ACTIVE_MS = 20 * 60 * 1000; // נחשב "בסופר" עד 20 דקות אחרי הסימון האחרון
  let channel = null, lastTrack = 0, pill = null, timer = null;

  function deviceId() {
    let id = localStorage.getItem('deviceId');
    if (!id) { id = Math.random().toString(36).slice(2, 10); localStorage.setItem('deviceId', id); }
    return id;
  }
  const myName = () => (localStorage.getItem('myName') || '').trim();

  function renderPill() {
    if (!channel) return;
    const state = channel.presenceState();
    const me = deviceId();
    const now = Date.now();
    const shoppers = [];
    Object.entries(state).forEach(([key, metas]) => {
      if (key === me) return;
      const m = metas[metas.length - 1];
      if (m && m.at && now - m.at < ACTIVE_MS) shoppers.push(m.name || 'מישהו מהמשפחה');
    });
    if (!pill) {
      pill = document.createElement('div');
      pill.className = 'presence-pill';
      pill.setAttribute('role', 'status');
      document.body.appendChild(pill);
    }
    if (!shoppers.length) { pill.classList.remove('show'); return; }
    const who = [...new Set(shoppers)].join(' ו');
    const onEdit = !!document.getElementById('fabAdd') && location.pathname.includes('edit');
    pill.innerHTML = `<span class="pp-dot"></span><b>${escapeText(who)}</b>&nbsp;בסופר עכשיו${onEdit ? ' · זה הזמן להוסיף' : ''}`;
    pill.classList.add('show');
  }

  function escapeText(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  async function start() {
    if (typeof supabaseClient === 'undefined' || typeof getActiveWorkspace !== 'function') return;
    const ws = getActiveWorkspace();
    if (!ws) return;
    channel = supabaseClient.channel('shopping-' + ws, { config: { presence: { key: deviceId() } } });
    channel.on('presence', { event: 'sync' }, renderPill)
      .subscribe(async (status) => {
        if (status !== 'SUBSCRIBED') return;
        // ממשיכים "בסופר" אם סימנו לפני פחות מ-20 דקות (מעבר בין מסכים)
        const prev = Number(sessionStorage.getItem('shoppingAt') || 0);
        if (prev && Date.now() - prev < ACTIVE_MS) await channel.track({ name: myName(), at: prev });
      });
    clearInterval(timer);
    timer = setInterval(renderPill, 60 * 1000);
  }

  // נקרא כשמסמנים מוצר במסך הקניה
  function markShopping() {
    const now = Date.now();
    sessionStorage.setItem('shoppingAt', String(now));
    if (!channel || now - lastTrack < 30 * 1000) return;
    lastTrack = now;
    channel.track({ name: myName(), at: now });
  }

  function stopShopping() {
    sessionStorage.removeItem('shoppingAt');
    if (channel) channel.untrack();
  }

  window.Presence = { start, markShopping, stopShopping, myName };
})();
