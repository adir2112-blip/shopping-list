// כרטיסי מועדון משפחתיים (כמו ב-Bring!): שומרים פעם אחת, וכל המשפחה מציגה את הברקוד בקופה
(function () {
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>';
  const PRESETS = [
    ['רמי לוי', '#1F4E9C'], ['שופרסל', '#D6232A'], ['יוחננוף', '#E8731A'], ['ויקטורי', '#0E7A55'],
    ['יש חסד', '#7A3FB0'], ['אושר עד', '#C9302C'], ['סופר-פארם', '#1D3F8F'], ['אחר', '#475A52'],
  ];
  let cards = [];
  const ws = () => (typeof getActiveWorkspace === 'function' ? getActiveWorkspace() : null);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function loadScript(src) {
    return new Promise((res, rej) => {
      if (window.JsBarcode) return res();
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }
  async function load() {
    const { data, error } = await supabaseClient.from('loyalty_cards').select('*').eq('workspace_id', ws()).order('created_at');
    if (error) throw error;
    cards = data || [];
  }

  function sheet() {
    let m = document.getElementById('cardsModal');
    if (m) return m;
    m = document.createElement('div');
    m.className = 'modal-backdrop'; m.id = 'cardsModal';
    m.innerHTML = '<div class="modal-sheet"><div class="modal-title">כרטיסי מועדון</div><div id="cardsBody"></div></div>';
    m.addEventListener('click', e => { if (e.target === m) m.classList.remove('open'); });
    document.body.appendChild(m);
    return m;
  }

  function renderList() {
    const body = document.getElementById('cardsBody');
    body.innerHTML = (cards.length ? '<div class="cards-grid">' + cards.map(c => `
        <button type="button" class="loy-card" data-card="${c.id}" style="--c:${esc(c.color || '#475A52')}">
          <b>${esc(c.name)}</b><small>•••• ${esc(c.code.slice(-4))}</small>
        </button>`).join('') + '</div>'
      : '<p class="al-empty">שומרים כאן את כרטיסי המועדון של הסופרים, וכל המשפחה יכולה להציג אותם בקופה בלי לחפש בארנק.</p>') +
      '<div class="modal-actions"><button type="button" class="modal-btn secondary" data-card-close>סגירה</button><button type="button" class="modal-btn primary" data-card-add>הוספת כרטיס</button></div>';
  }

  async function show(card) {
    const body = document.getElementById('cardsBody');
    body.innerHTML = `
      <div class="loy-show" style="--c:${esc(card.color || '#475A52')}">
        <div class="loy-show-head">${esc(card.name)}</div>
        <div class="loy-bar"><svg id="loyBarcode"></svg></div>
        <div class="loy-num">${esc(card.code)}</div>
        <p class="al-empty" style="text-align:center">מומלץ להגביר את בהירות המסך כשסורקים בקופה</p>
      </div>
      <div class="modal-actions"><button type="button" class="modal-btn secondary" data-card-del="${card.id}">מחיקה</button><button type="button" class="modal-btn primary" data-card-back>חזרה</button></div>`;
    try {
      await loadScript('assets/vendor/jsbarcode.min.js');
      const digits = /^\d+$/.test(card.code);
      const fmt = digits && card.code.length === 13 ? 'EAN13' : 'CODE128';
      try { JsBarcode('#loyBarcode', card.code, { format: fmt, height: 90, width: 2.4, displayValue: false, margin: 8 }); }
      catch (e) { JsBarcode('#loyBarcode', card.code, { format: 'CODE128', height: 90, width: 2.2, displayValue: false, margin: 8 }); }
    } catch (e) { console.error(e); }
  }

  function form() {
    const body = document.getElementById('cardsBody');
    body.innerHTML = `
      <div class="cards-presets">${PRESETS.map(([n, c]) => `<button type="button" class="chip-btn" data-preset="${n}" data-color="${c}">${n}</button>`).join('')}</div>
      <div class="modal-row"><input class="modal-input" id="cardName" placeholder="שם הכרטיס (למשל: רמי לוי)" maxlength="30"></div>
      <div class="modal-row" style="display:flex;gap:8px">
        <input class="modal-input" id="cardCode" placeholder="מספר הכרטיס / תעודת זהות" inputmode="numeric" maxlength="40" style="flex:1">
        <button type="button" class="modal-btn secondary" id="cardScan" style="flex:none">סריקה</button>
      </div>
      <div class="modal-actions"><button type="button" class="modal-btn secondary" data-card-back>ביטול</button><button type="button" class="modal-btn primary" id="cardSave">שמירה</button></div>`;
    let color = '#475A52';
    body.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
      body.querySelectorAll('[data-preset]').forEach(x => x.classList.toggle('on', x === b));
      color = b.dataset.color;
      if (b.dataset.preset !== 'אחר') document.getElementById('cardName').value = b.dataset.preset;
    }));
    document.getElementById('cardScan').addEventListener('click', () => {
      if (!window.Scanner) return;
      Scanner.scan(code => { document.getElementById('cardCode').value = code; }, { once: true, title: 'סריקת כרטיס מועדון', hint: 'כוונו לברקוד שעל הכרטיס' });
    });
    document.getElementById('cardSave').addEventListener('click', async () => {
      const name = document.getElementById('cardName').value.trim();
      const code = document.getElementById('cardCode').value.replace(/\s+/g, '');
      if (!name || !code) { showToast('צריך שם ומספר כרטיס'); return; }
      const { error } = await supabaseClient.from('loyalty_cards').insert({ workspace_id: ws(), name, code, color });
      if (error) { console.error(error); showToast('שגיאה בשמירה'); return; }
      await load(); renderList(); showToast('הכרטיס נשמר לכל המשפחה');
    });
  }

  async function open() {
    const m = sheet();
    m.classList.add('open');
    document.getElementById('cardsBody').innerHTML = '<div class="loading-spinner"></div>';
    try { await load(); } catch (e) { console.error(e); }
    renderList();
  }

  document.addEventListener('click', async e => {
    const m = document.getElementById('cardsModal');
    if (!m || !m.contains(e.target)) return;
    const card = e.target.closest('[data-card]');
    if (card) return show(cards.find(c => c.id === card.dataset.card));
    if (e.target.closest('[data-card-add]')) return form();
    if (e.target.closest('[data-card-back]')) return renderList();
    if (e.target.closest('[data-card-close]')) return m.classList.remove('open');
    const del = e.target.closest('[data-card-del]');
    if (del) {
      if (del.dataset.armed !== '1') { del.dataset.armed = '1'; del.textContent = 'ללחוץ שוב למחיקה'; return; }
      await supabaseClient.from('loyalty_cards').delete().eq('id', del.dataset.cardDel);
      await load(); renderList();
    }
  });

  function addButton() {
    const bar = document.querySelector('.topbar-actions');
    if (!bar || document.getElementById('cardsBtn')) return;
    const b = document.createElement('button');
    b.id = 'cardsBtn'; b.type = 'button'; b.className = 'alerts-bell'; b.setAttribute('aria-label', 'כרטיסי מועדון');
    b.innerHTML = ICON;
    b.addEventListener('click', open);
    bar.prepend(b);
  }
  window.Cards = { open };
  document.addEventListener('DOMContentLoaded', () => setTimeout(addButton, 1300));
})();
