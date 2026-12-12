// התראות מחיר על מוצרים נבחרים (מטרנה, טיטולים...) לפי סופר, + חיבור לאפליקציית האנדרואיד (התראות וווידג'ט)
(function () {
  const BELL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
  const watched = new Map();   // "productId|chain" -> watch id
  let alerts = [];
  const ws = () => (typeof getActiveWorkspace === 'function' ? getActiveWorkspace() : null);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const label = c => (typeof chainLabel === 'function' ? chainLabel(c) : c);
  const money = n => Number(n).toFixed(2);
  const seenKey = () => 'alertsSeen:' + ws();

  // ---------- אנדרואיד ----------
  const native = () => window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()
    && window.Capacitor.Plugins && window.Capacitor.Plugins.KaninoNative;
  let refreshTimer = null;
  function nativeRefresh() {
    const N = native(); if (!N) return;
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => N.refresh().catch(() => {}), 1500);
  }
  async function nativeSetup() {
    const N = native(); if (!N || !ws()) return;
    try {
      let { key } = await N.getKey();
      const regFor = localStorage.getItem('deviceKeyWs');
      if (!key) {
        const a = new Uint8Array(24); crypto.getRandomValues(a);
        key = [...a].map(b => b.toString(16).padStart(2, '0')).join('');
      }
      if (regFor !== ws() || !localStorage.getItem('deviceKeyOk')) {
        const { error } = await supabaseClient.rpc('register_device', { p_key: key, p_ws: ws() });
        if (error) throw error;
        localStorage.setItem('deviceKeyWs', ws()); localStorage.setItem('deviceKeyOk', '1');
      }
      await N.setup({ key, url: SUPABASE_URL, anon: SUPABASE_ANON_KEY });
      nativeRefresh();
    } catch (e) { console.warn('native setup', e); }
  }

  // ---------- נתונים ----------
  async function load() {
    if (!ws()) return;
    const [w, a] = await Promise.all([
      supabaseClient.from('price_watches').select('id, product_id, product_name, chain, last_price').eq('workspace_id', ws()),
      supabaseClient.from('price_alerts').select('*').eq('workspace_id', ws()).order('id', { ascending: false }).limit(30),
    ]);
    watched.clear();
    (w.data || []).forEach(r => watched.set(r.product_id + '|' + r.chain, r));
    alerts = a.data || [];
    badge();
  }

  async function toggle(product, chain, row) {
    const k = product.id + '|' + chain;
    if (watched.has(k)) {
      await supabaseClient.from('price_watches').delete().eq('id', watched.get(k).id);
      watched.delete(k);
      return false;
    }
    const price = typeof effPrice === 'function' ? effPrice(row, 1) : Number(row.price);
    const { data, error } = await supabaseClient.from('price_watches').insert({
      workspace_id: ws(), product_id: product.id, product_name: product.name,
      chain, store_id: row.store_id, code: row.code, last_price: price,
    }).select('id, product_id, product_name, chain, last_price').single();
    if (error) { console.error(error); alert('לא הצלחנו לשמור את ההתראה'); return false; }
    watched.set(k, data);
    const N = native(); if (N) N.askNotify().catch(() => {});
    return true;
  }

  const isWatched = (pid, chain) => watched.has(pid + '|' + chain);
  const unread = () => { const s = Number(localStorage.getItem(seenKey()) || 0); return alerts.filter(a => a.id > s).length; };

  // ---------- כפתור פעמון בכותרת ----------
  function badge() {
    let b = document.getElementById('alertsBell');
    const bar = document.querySelector('.topbar-actions');
    if (!b && bar) {
      b = document.createElement('button');
      b.id = 'alertsBell'; b.type = 'button'; b.className = 'alerts-bell'; b.setAttribute('aria-label', 'התראות מחיר');
      b.addEventListener('click', open);
      bar.prepend(b);
    }
    if (!b) return;
    const n = unread();
    b.innerHTML = BELL + (n ? `<i>${n > 9 ? '9+' : n}</i>` : '');
  }

  // ---------- חלון התראות ----------
  function ensureModal() {
    let m = document.getElementById('alertsModal');
    if (m) return m;
    m = document.createElement('div');
    m.className = 'modal-backdrop'; m.id = 'alertsModal';
    m.innerHTML = '<div class="modal-sheet"><div class="modal-title">התראות מחיר</div><div id="alertsBody"></div>' +
      '<div class="modal-actions"><button class="modal-btn primary" type="button" data-close-alerts>סגירה</button></div></div>';
    m.addEventListener('click', async e => {
      if (e.target === m || e.target.closest('[data-close-alerts]')) m.classList.remove('open');
      const del = e.target.closest('[data-unwatch]');
      if (del) {
        await supabaseClient.from('price_watches').delete().eq('id', del.dataset.unwatch);
        for (const [k, v] of watched) if (v.id === del.dataset.unwatch) watched.delete(k);
        renderModal();
      }
    });
    document.body.appendChild(m);
    return m;
  }
  function renderModal() {
    const list = [...watched.values()].sort((a, b) => a.product_name.localeCompare(b.product_name, 'he'));
    const when = d => new Date(d).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
    document.getElementById('alertsBody').innerHTML =
      (alerts.length ? '<div class="al-sec">ירידות מחיר אחרונות</div>' + alerts.map(a => `
        <div class="al-row">
          <div><b>${esc(a.product_name)}</b><small>${esc(label(a.chain))} · ${when(a.created_at)}${a.promo_desc ? ' · ' + esc(a.promo_desc) : ''}</small></div>
          <span class="al-price">${a.old_price ? `<s>₪${money(a.old_price)}</s>` : ''}₪${money(a.new_price)}</span>
        </div>`).join('') : '<p class="al-empty">עוד אין ירידות מחיר. נבדוק כל לילה ונעדכן כאן.</p>') +
      '<div class="al-sec">מוצרים במעקב</div>' +
      (list.length ? list.map(w => `
        <div class="al-row">
          <div><b>${esc(w.product_name)}</b><small>${esc(label(w.chain))}${w.last_price ? ' · עכשיו ₪' + money(w.last_price) : ''}</small></div>
          <button class="al-del" type="button" data-unwatch="${w.id}">הסרה</button>
        </div>`).join('') : '<p class="al-empty">לחצו על מחיר של מוצר ברשימה, ובחלון המחירים לחצו על הפעמון ליד הסופר שרוצים לעקוב אחריו.</p>');
  }
  async function open() {
    const m = ensureModal();
    await load();
    renderModal();
    m.classList.add('open');
    if (alerts[0]) localStorage.setItem(seenKey(), alerts[0].id);
    badge();
  }

  window.Alerts = { load, toggle, isWatched, open, nativeRefresh, BELL };
  document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => { load().catch(console.error); nativeSetup(); }, 1200);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) nativeRefresh(); });
})();
