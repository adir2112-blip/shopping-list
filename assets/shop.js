// ============================================
// מצב קניה - לוגיקה
// ============================================

let state = {
  categories: [],
  products: [],
};

const container = document.getElementById('categoriesContainer');
const receiptBar = document.getElementById('receiptBar');
const receiptTotalAmount = document.getElementById('receiptTotalAmount');
const receiptAmount = document.getElementById('receiptAmount');
const receiptSub = document.getElementById('receiptSub');
const finishBtn = document.getElementById('finishBtn');
const finishModal = document.getElementById('finishModal');
const finishModalText = document.getElementById('finishModalText');

// ===== collapsed state persisted locally per-device (UI-only, not synced data) =====
function getCollapsed() {
  try { return JSON.parse(localStorage.getItem('collapsedCats') || '{}'); }
  catch { return {}; }
}
function setCollapsed(id, val) {
  const c = getCollapsed();
  c[id] = val;
  localStorage.setItem('collapsedCats', JSON.stringify(c));
}

async function loadData() {
  setSyncStatus('syncing');
  try {
    const [categories, products] = await Promise.all([
      DataLayer.getCategories(),
      DataLayer.getActiveProducts(),
    ]);
    state.categories = categories;
    state.products = products;
    setSyncStatus('synced');
    render();
    // השוואת הסל מתעדכנת רק כשהמוצרים המקושרים או הכמויות השתנו
    const sig = products.map(p => p.id + p.name + (p.barcode || '')).sort().join(',');
    if (sig !== lastCompareSig) { lastCompareSig = sig; loadCompare(); }
  } catch (err) {
    console.error(err);
    setSyncStatus('offline');
    container.innerHTML = `
      <div class="empty-state">
        <span class="emoji">📡</span>
        <div class="title">לא הצלחנו להתחבר</div>
        <div class="sub">בדקו חיבור לאינטרנט ונסו שוב.<br>${err.message || ''}</div>
      </div>`;
  }
}

// קטגוריות שנסגרו אוטומטית (לא ע"י המשתמש)
const autoCollapsed = new Set();
// קטגוריות שהמשתמש פתח ידנית - לא יסגרו אוטומטית שוב
const manuallyOpened = new Set();

function render() {
  if (window.Alerts) Alerts.nativeRefresh();
  const collapsed = getCollapsed();

  if (state.products.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="emoji">🛒</span>
        <div class="title">אין רשימת קניות פעילה</div>
        <div class="sub">בלשונית "עריכה" מסמנים מה צריך ולוחצים "צור רשימת קניות".</div>
        <a href="edit.html" class="modal-btn primary" style="display:inline-flex; width:auto; margin-top:18px; padding:0 22px;">לעריכת הרשימה</a>
      </div>`;
    receiptBar.style.display = 'none';
    return;
  }

  let html = heroHtml() + '<div id="compareCard">' + compareCardHtml() + '</div>';
  const sortedCategories = [...state.categories].sort((a, b) => a.sort_order - b.sort_order);
  for (const cat of sortedCategories) {
    const items = state.products.filter(p => p.category_id === cat.id);
    if (items.length === 0) continue;

    const allDone = items.every(p => p.status === 'bought');

    // קיפול אוטומטי - לא יקרה אם המשתמש פתח ידנית
    if (allDone && !collapsed[cat.id] && !manuallyOpened.has(cat.id)) {
      autoCollapsed.add(cat.id);
    } else if (!allDone) {
      autoCollapsed.delete(cat.id);
      manuallyOpened.delete(cat.id); // אפס כשמוצרים חוזרים ל-pending
    }

    const isCollapsed = !!collapsed[cat.id] || autoCollapsed.has(cat.id);
    const catTotal = items
      .filter(p => p.status !== 'bought')
      .reduce((sum, p) => sum + lineTotal(p), 0);

    html += `
      <div class="category ${isCollapsed ? 'collapsed' : ''} ${allDone ? 'all-done' : ''}" data-cat="${cat.id}" style="--hue:${catHue(cat.name)}">
        <div class="category-header" data-toggle="${cat.id}">
          <span class="category-emoji">${escapeHtml(cat.emoji || emojiForCategory(cat.name))}</span>
          <span class="category-name">${escapeHtml(cat.name)}</span>
          <span class="category-meta">${allDone ? 'הושלם ✓' : '₪' + formatPrice(catTotal)}</span>
          <span class="category-chevron">▾</span>
        </div>
        <div class="category-body">
          ${items.map(p => productRow(p)).join('')}
          <div class="add-product-row" data-quick-add="${cat.id}" data-cat-name="${escapeHtml(cat.name)}">
            <span class="plus-circle">+</span>
            <span>משהו לא ברשימה? הוספת מוצר</span>
          </div>
        </div>
      </div>`;
  }

  // ===== חוסר במלאי: בלוק מסכם בסוף הרשימה =====
  const missingItems = state.products.filter(p => p.status === 'missing');
  if (missingItems.length > 0) {
    html += `
      <div class="missing-block">
        <div class="missing-block-header">
          <span class="missing-block-emoji"><svg class="ic-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4.5M12 16h.01"/></svg></span>
          <span class="missing-block-title">חוסר במלאי</span>
          <span class="missing-block-count">${missingItems.length} מוצרים</span>
        </div>
        <div>
          ${missingItems.map(p => productRow(p)).join('')}
        </div>
      </div>`;
  }

  container.innerHTML = html;
  bindEvents();
  updateReceipt();
}

// ============================================
// השוואת סל בין רשתות (לפי הסניפים שנבחרו בהגדרות)
// ============================================
const COMPARE_CHAIN_LABELS = { rami_levy: 'רמי לוי', yohananof: 'יוחננוף', shufersal: 'שופרסל', victory: 'ויקטורי', yesh_hesed: 'יש חסד' };
let priceMap = null;          // productId -> { chain: {price, item_name, how} } ; null = עוד לא נטען
let compareOpen = false;
let lastCompareSig = null;

// מחיר בפועל: מבצע לכולם (לא מועדון) כשהכמות ברשימה מגיעה למינימום של המבצע
function effPrice(r, qty) {
  if (!r) return null;
  const q = Number(qty) || 1;
  if (r.promo_price != null && !r.promo_club && q >= (Number(r.promo_min) || 1)) return Number(r.promo_price);
  return Number(r.price);
}
const promoOn = (r, qty) => r && r.promo_price != null && !r.promo_club && (Number(qty) || 1) >= (Number(r.promo_min) || 1);

function familyChains() {
  const ws = getWorkspaceById(getActiveWorkspace());
  return [...new Set(((ws && ws.shop_stores) || []).map(s => s.split(':')[0]))];
}
const chainLabel = c => COMPARE_CHAIN_LABELS[c] || c;

// חישוב סל: רק מוצרים שנמצאו בכל הרשתות נכנסים להשוואה (כדי שתהיה הוגנת)
function basketTotals() {
  const chains = familyChains();
  const totals = Object.fromEntries(chains.map(c => [c, 0]));
  let common = 0, partial = 0, none = 0;
  for (const p of state.products) {
    const m = priceMap[p.id];
    const found = m ? chains.filter(c => m[c]) : [];
    if (!found.length) { none++; continue; }
    if (found.length < chains.length) { partial++; continue; }
    common++;
    const q = Number(p.quantity) || 1;
    chains.forEach(c => { totals[c] += effPrice(m[c], q) * q; });
  }
  const rows = chains.map(c => ({ chain: c, total: totals[c] })).sort((a, b) => a.total - b.total);
  return { rows, common, partial, none };
}

// ===== כותרת עליונה: ברכה + התקדמות הקניה =====
const CAT_HUES = [['ירק', 125], ['פיר', 340], ['חלב', 205], ['לחם', 32], ['מאפ', 32], ['בשר', 4], ['עוף', 4], ['דג', 4], ['קפוא', 192], ['יבש', 45], ['חטיף', 275], ['שתי', 220], ['ניקיון', 170], ['נקיון', 170], ['טיפוח', 300], ['תינוק', 15], ['פארם', 300]];
function haptic(pattern) {
  try { if (navigator.vibrate) navigator.vibrate(pattern); } catch (e) {}
}

function catHue(name) {
  const hit = CAT_HUES.find(([k]) => String(name).includes(k));
  if (hit) return hit[1];
  let h = 0;
  for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

function heroHtml() {
  const total = state.products.length;
  const bought = state.products.filter(p => p.status === 'bought').length;
  const missing = state.products.filter(p => p.status === 'missing').length;
  const left = total - bought - missing;
  const pct = total ? Math.round(((bought + missing) / total) * 100) : 0;
  const hr = new Date().getHours();
  const hello = hr < 5 ? 'לילה טוב' : hr < 12 ? 'בוקר טוב' : hr < 17 ? 'צהריים טובים' : hr < 21 ? 'ערב טוב' : 'לילה טוב';
  const ws = getWorkspaceById(getActiveWorkspace());
  const listTotal = state.products.reduce((s, p) => s + lineTotal(p), 0);
  return `<section class="hero">
      <div class="hero-hello">${hello}${ws ? ', ' + escapeHtml(ws.name) : ''}</div>
      <div class="hero-main">
        <span class="hero-count">${left}</span>
        <span class="hero-label">${left === 0 ? 'הכל בעגלה, אפשר לסיים' : left === 1 ? 'מוצר נשאר לקנות' : 'מוצרים נשארו לקנות'}</span>
      </div>
      <div class="hero-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      <div class="hero-meta"><span>${bought} מתוך ${total} בעגלה${missing ? ` · ${missing} חסרים` : ''}</span><span>צפי ₪${formatPrice(listTotal)}</span></div>
    </section>`;
}

function compareCardHtml() {
  if (!familyChains().length) {
    return `<a class="compare-card compare-empty" href="settings.html">
      <span class="compare-title">כמה הסל הזה עולה בכל רשת?</span>
      <span class="compare-sub">בחרו עיר וסניפים בהגדרות ‹</span></a>`;
  }
  if (!priceMap) return '<div class="compare-card"><span class="compare-sub">משווים מחירים בין הרשתות...</span></div>';
  const { rows, common, partial, none } = basketTotals();
  if (!common) return `<div class="compare-card"><span class="compare-title">השוואת סל</span><span class="compare-sub">לא מצאנו מוצרים מהרשימה בכל הרשתות. לחצו על "₪" ליד מוצר כדי לראות את המחירים שלו.</span></div>`;
  const best = rows[0], worst = rows[rows.length - 1];
  const save = worst.total - best.total;
  const list = rows.map((r, i) => `
      <div class="compare-row ${i === 0 ? 'best' : ''}">
        <span class="chain-dot chain-${r.chain}"></span>
        <span class="compare-chain">${escapeHtml(chainLabel(r.chain))}</span>
        <span class="compare-missing">${i > 0 ? '+₪' + formatPrice(r.total - best.total) : 'הכי זול'}</span>
        <span class="compare-total">₪${formatPrice(r.total)}</span>
      </div>`).join('');
  const notIn = partial + none;
  return `<div class="compare-card ${compareOpen ? 'open' : ''}" id="compareToggle">
      <span class="compare-eyebrow">השוואת סל · ${rows.length} רשתות</span>
      <span class="compare-title"><span class="chain-dot chain-${best.chain}"></span>הכי זול ב${escapeHtml(chainLabel(best.chain))} <b>₪${formatPrice(best.total)}</b></span>
      <span class="compare-sub">${save > 0.5 ? `חוסכים ₪${formatPrice(save)} מול ${escapeHtml(chainLabel(worst.chain))} · ` : ''}לפי ${common} מוצרים ${compareOpen ? '▴' : '▾'}</span>
      <div class="compare-list">${list}
        <p class="compare-note">ההשוואה כוללת ${common} מוצרים שנמצאו בכל הרשתות${notIn ? `, ${notIn} מוצרים לא נכללו כי חסרים בחלק מהרשתות` : ''}. כולל מבצעים לכל הלקוחות, בלי קופונים ומועדונים. מחיר של מוצר שהותאם לא נכון אפשר לתקן בלחיצה על "₪" לידו.</p>
      </div>
    </div>`;
}

// שורת "הכי זול" מתחת לשם המוצר
function priceChipHtml(p) {
  if (!priceMap) return '';
  const m = priceMap[p.id];
  if (!m) return '';
  const chains = familyChains().filter(c => m[c]);
  if (!chains.length) return '';
  const q = p.quantity;
  const best = chains.reduce((a, c) => effPrice(m[c], q) < effPrice(m[a], q) ? c : a, chains[0]);
  const on = promoOn(m[best], q);
  const anyPromo = chains.some(c => m[c].promo_price != null);
  return `<button type="button" class="pp-chip ${on ? 'is-promo' : ''}" data-pp="${p.id}">${on ? 'מבצע · ' : '₪ '}הכי זול ב${escapeHtml(chainLabel(best))} ${formatPrice(effPrice(m[best], q))}${chains.length > 1 ? ` · ${chains.length} רשתות` : ''}${anyPromo && !on ? ' · יש מבצעים' : ''}</button>`;
}

async function loadCompare() {
  const ws = getActiveWorkspace();
  if (!familyChains().length || !state.products.length) return;
  const { data, error } = await supabaseClient.rpc('product_prices', { p_ws: ws });
  if (error) { console.error(error); return; }
  priceMap = {};
  (data || []).forEach(r => {
    const m = priceMap[r.product_id] || (priceMap[r.product_id] = {});
    if (!m[r.chain] || Number(r.price) < Number(m[r.chain].price)) m[r.chain] = r;
  });
  // מוצר בלי מחיר מקבל אוטומטית את המחיר הזול מהסניפים שלכם, כדי שהצפי יהיה אמיתי
  const fills = state.products.filter(p => !(Number(p.price) > 0) && priceMap[p.id]).map(p => {
    const min = Math.min(...Object.values(priceMap[p.id]).map(r => Number(r.price)));
    p.price = min;
    return DataLayer.updateProduct(p.id, { price: min }).catch(console.error);
  });
  if (fills.length) Promise.all(fills);
  render();
}

// גרף מחיר לאורך זמן (חצי שנה) בחלון המחירים
const TREND_COLORS = { rami_levy: '#1A4A9C', shufersal: '#E2001A', yohananof: '#F39200', victory: '#6A2C91', yesh_hesed: '#00A651' };
async function loadTrend(pid, rows) {
  const list = document.getElementById('priceModalList');
  let box = document.getElementById('priceTrend');
  if (!box) { box = document.createElement('div'); box.id = 'priceTrend'; box.className = 'price-trend'; }
  list.after(box);
  box.innerHTML = '';
  if (!rows.length) return;
  const items = rows.map(r => ({ chain: r.chain, store_id: r.store_id, code: r.code }));
  const { data, error } = await supabaseClient.rpc('price_trend', { p_items: items });
  if (error || document.getElementById('priceModalFix').dataset.pid !== pid) return;
  const pts = (data || []).map(d => ({ chain: d.chain, t: new Date(d.day).getTime(), v: Math.min(Number(d.price), d.promo_price != null ? Number(d.promo_price) : Infinity) }));
  const days = new Set(pts.map(p => p.t));
  if (days.size < 2) {
    box.innerHTML = '<div class="trend-title">מחיר לאורך זמן</div><p class="trend-empty">התחלנו לשמור את היסטוריית המחירים ב-13.12. הגרף יתמלא עם הזמן.</p>';
    return;
  }
  const W = 320, H = 110, P = 6;
  const t0 = Math.min(...pts.map(p => p.t)), t1 = Math.max(Date.now(), ...pts.map(p => p.t));
  const v0 = Math.min(...pts.map(p => p.v)) * 0.97, v1 = Math.max(...pts.map(p => p.v)) * 1.03;
  const X = t => P + (W - 2 * P) * (t - t0) / Math.max(1, t1 - t0);
  const Y = v => H - P - (H - 2 * P) * (v - v0) / Math.max(0.01, v1 - v0);
  const by = {};
  pts.forEach(p => (by[p.chain] = by[p.chain] || []).push(p));
  const lines = Object.entries(by).map(([c, arr]) => {
    // מדרגות: המחיר נשאר עד השינוי הבא, וממשיך עד היום
    let d = '', prev = null;
    arr.forEach(p => { d += prev ? ` H${X(p.t).toFixed(1)} V${Y(p.v).toFixed(1)}` : `M${X(p.t).toFixed(1)} ${Y(p.v).toFixed(1)}`; prev = p; });
    d += ` H${X(t1).toFixed(1)}`;
    return `<path d="${d}" fill="none" stroke="${TREND_COLORS[c] || '#475A52'}" stroke-width="2.4" stroke-linejoin="round"/>`;
  }).join('');
  const fmt = t => new Date(t).toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
  box.innerHTML = `<div class="trend-title">מחיר לאורך זמן</div>
    <svg viewBox="0 0 ${W} ${H}" class="trend-svg" preserveAspectRatio="none">${lines}</svg>
    <div class="trend-axis"><span>${fmt(t0)}</span><span>היום</span></div>
    <div class="trend-legend">${Object.keys(by).map(c => `<span><i style="background:${TREND_COLORS[c] || '#475A52'}"></i>${escapeHtml(chainLabel(c))}</span>`).join('')}</div>`;
}

// חלון מחירי מוצר בכל הרשתות
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-watch]');
  if (!b || !window.Alerts) return;
  const pid = document.getElementById('priceModalFix').dataset.pid;
  const p = state.products.find(x => x.id === pid);
  const row = priceMap && priceMap[pid] && priceMap[pid][b.dataset.watch];
  if (!p || !row) return;
  b.disabled = true;
  const on = await Alerts.toggle(p, b.dataset.watch, row);
  b.disabled = false;
  b.classList.toggle('on', on);
  if (typeof haptic === 'function') haptic();
  showWatchHint(on ? `נעדכן כשהמחיר של ${p.name} יורד ב${chainLabel(b.dataset.watch)}` : 'ההתראה הוסרה');
});
function showWatchHint(t) {
  let h = document.getElementById('watchHint');
  if (!h) { h = document.createElement('div'); h.id = 'watchHint'; h.className = 'watch-hint'; document.getElementById('priceModal').querySelector('.modal-sheet').appendChild(h); }
  h.textContent = t; h.classList.add('show');
  clearTimeout(h._t); h._t = setTimeout(() => h.classList.remove('show'), 2600);
}

function openPriceModal(pid) {
  const p = state.products.find(x => x.id === pid);
  if (!p) return;
  const m = (priceMap && priceMap[pid]) || {};
  const chains = familyChains();
  const q = p.quantity;
  const found = chains.filter(c => m[c]).sort((a, b) => effPrice(m[a], q) - effPrice(m[b], q));
  const missing = chains.filter(c => !m[c]);
  document.getElementById('priceModalTitle').textContent = p.name;
  document.getElementById('priceModalList').innerHTML =
    found.map((c, i) => `
      <div class="price-row ${i === 0 ? 'best' : ''}">
        <div><b>${escapeHtml(chainLabel(c))}</b><small>${escapeHtml(m[c].item_name)}${m[c].how === 'name' ? ' · לפי שם' : ''}</small>
          ${m[c].promo_price != null ? `<span class="promo-tag ${m[c].promo_club ? 'club' : ''}">${m[c].promo_club ? 'מועדון: ' : 'מבצע: '}${escapeHtml(m[c].promo_desc || '')}${!m[c].promo_club && !promoOn(m[c], q) ? ` · בקניית ${Number(m[c].promo_min)} יח׳: ₪${formatPrice(Number(m[c].promo_price))} ליח׳` : ''}</span>` : ''}</div>
        <span class="price-val">${promoOn(m[c], q) ? `<s>₪${formatPrice(Number(m[c].price))}</s>` : ''}₪${formatPrice(effPrice(m[c], q))}</span>
        ${window.Alerts ? `<button type="button" class="watch-btn ${Alerts.isWatched(pid, c) ? 'on' : ''}" data-watch="${c}" aria-label="התראה כשהמחיר יורד ב${escapeHtml(chainLabel(c))}">${Alerts.BELL}</button>` : ''}
      </div>`).join('')
    + missing.map(c => `<div class="price-row none"><div><b>${escapeHtml(chainLabel(c))}</b><small>לא נמצא בסניף</small></div><span class="price-val">-</span></div>`).join('');
  document.getElementById('priceModalFix').dataset.pid = pid;
  document.getElementById('priceModal').classList.add('open');
  loadTrend(pid, found.map(c => m[c]));
}

document.addEventListener('click', (e) => {
  const chip = e.target.closest('[data-pp]');
  if (chip) { e.stopPropagation(); openPriceModal(chip.dataset.pp); return; }
  if (e.target.closest('[data-open-match]')) { e.stopPropagation(); openMatchModal(); return; }
  if (!e.target.closest('#compareToggle')) return;
  compareOpen = !compareOpen;
  const el = document.getElementById('compareCard');
  if (el) el.innerHTML = compareCardHtml();
}, true);

document.getElementById('closePriceModal').addEventListener('click', () => document.getElementById('priceModal').classList.remove('open'));
document.getElementById('priceModalFix').addEventListener('click', (e) => {
  document.getElementById('priceModal').classList.remove('open');
  openMatchModal(e.currentTarget.dataset.pid);
});

// ===== אשף התאמה: לכל מוצר ברשימה מציעים פריטים מהקטלוג =====
const matchModal = document.getElementById('matchModal');
const matchList = document.getElementById('matchList');

async function suggestFor(name) {
  // מנקים סוגריים ומספרי מארז, ואז מקצרים מילה-מילה עד שיש תוצאות
  const words = name.replace(/\(.*?\)/g, ' ').replace(/[*]/g, ' ').split(/\s+/).filter(w => w.length >= 2);
  for (let n = Math.min(words.length, 4); n >= 1; n--) {
    const { data } = await supabaseClient.rpc('search_catalog', { p_q: words.slice(0, n).join(' ') });
    if (data && data.length) return data.slice(0, 4);
  }
  return [];
}

async function openMatchModal(onlyId) {
  const items = onlyId ? state.products.filter(p => p.id === onlyId) : state.products.filter(p => !p.barcode);
  matchModal.classList.add('open');
  if (!items.length) { matchList.innerHTML = '<p class="edit-hint">כל המוצרים כבר מותאמים 👍</p>'; return; }
  matchList.innerHTML = items.map(p => `
    <div class="match-item" data-pid="${p.id}">
      <div class="match-name">${escapeHtml(p.name)}</div>
      <div class="match-options"><div class="loading-spinner" style="margin:6px auto;"></div></div>
    </div>`).join('');
  for (const p of items) {
    if (!matchModal.classList.contains('open')) return;
    const box = matchList.querySelector(`[data-pid="${p.id}"] .match-options`);
    if (!box) continue;
    const opts = await suggestFor(p.name);
    box.innerHTML = opts.length
      ? opts.map(o => `<button type="button" class="match-opt" data-code="${escapeHtml(o.code)}">${escapeHtml(o.name)}<small>${o.chains} רשתות</small></button>`).join('')
        + '<button type="button" class="match-opt skip" data-skip>דלג</button>'
      : '<span class="edit-hint">לא נמצא בסופר (ירקות ופירות עוד לא נתמכים)</span>';
  }
}

matchList.addEventListener('click', async (e) => {
  const opt = e.target.closest('.match-opt');
  if (!opt) return;
  const item = opt.closest('.match-item');
  if (opt.dataset.skip !== undefined) { item.remove(); return; }
  const product = state.products.find(p => p.id === item.dataset.pid);
  if (!product) return;
  try {
    await DataLayer.updateProduct(product.id, { barcode: opt.dataset.code });
    product.barcode = opt.dataset.code;
    item.classList.add('done');
    item.querySelector('.match-options').innerHTML = `<span class="match-ok">✓ ${escapeHtml(opt.childNodes[0].textContent)}</span>`;
  } catch (err) { console.error(err); showToast('שגיאה בשמירה'); }
});

document.getElementById('closeMatchModal').addEventListener('click', () => {
  matchModal.classList.remove('open');
  lastCompareSig = null;
  loadCompare();
});

function productRow(p) {
  const qty = Number(p.quantity) || 1;
  const qtyBadge = qty !== 1 ? `<span class="product-qty">× ${formatQuantity(qty)}</span>` : '';
  const thumb = p.image_url
    ? `<img src="${escapeHtml(p.image_url)}" class="product-thumb" data-lightbox="${escapeHtml(p.image_url)}" alt="">`
    : '';
  return `
    <div class="product-row tap-target status-${p.status}" data-id="${p.id}">
      <span class="status-icon">${p.status === 'bought' ? '✓' : (p.status === 'missing' ? '!' : '')}</span>
      ${thumb}
      <span class="product-name">${escapeHtml(p.name)}${p.note ? `<span class="product-note">${escapeHtml(p.note)}</span>` : ''}${priceChipHtml(p)}</span>
      ${qtyBadge}
      <span class="product-price">${Number(p.price) > 0 ? '₪' + formatPrice(lineTotal(p)) : ''}</span>
    </div>`;
}

function offerUndo(product, prev, msg) {
  if (typeof undoToast !== 'function') return;
  undoToast(msg, async () => {
    product.status = prev; render();
    try { await DataLayer.updateProduct(product.id, { status: prev }); } catch (e) { console.error(e); }
  });
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function bindEvents() {
  container.querySelectorAll('[data-toggle]').forEach(el => {
    el.addEventListener('click', () => {
      const id = el.dataset.toggle;
      // בודקים את המצב הויזואלי בפועל מה-DOM (לא מה-state)
      const catEl = el.closest('.category');
      const currentlyCollapsed = catEl && catEl.classList.contains('collapsed');

      if (currentlyCollapsed) {
        // פתיחה ידנית
        autoCollapsed.delete(id);
        manuallyOpened.add(id);
        setCollapsed(id, false);
      } else {
        // סגירה ידנית
        manuallyOpened.delete(id);
        autoCollapsed.delete(id);
        setCollapsed(id, true);
      }
      render();
    });
  });

  container.querySelectorAll('.product-row.tap-target').forEach(el => {
    el.addEventListener('click', async (e) => {
      // אם לחצו על תמונת המוצר, פותחים lightbox ולא מסמנים סטטוס
      if (e.target.closest('[data-lightbox]')) return;
      if (el.dataset.swiped === '1') { el.dataset.swiped = ''; return; }

      const id = el.dataset.id;
      const product = state.products.find(p => p.id === id);
      if (!product) return;

      // cycle: pending -> bought -> missing -> pending
      const next = product.status === 'pending' ? 'bought'
                  : product.status === 'bought' ? 'missing'
                  : 'pending';

      const prev = product.status;
      product.status = next; // optimistic update
      haptic(next === 'bought' ? 12 : 8);
      if (next === 'missing') offerUndo(product, prev, `${product.name} סומן כחסר`);
      if (next !== 'pending' && window.Presence) Presence.markShopping();
      render();

      try {
        await DataLayer.updateProduct(id, { status: next });
      } catch (err) {
        console.error(err);
        showToast('שגיאה בשמירה, בדקו חיבור');
      }
    });
  });

  // החלקה הצידה על מוצר = "חסר במלאי" (או החזרה לממתין)
  container.querySelectorAll('.product-row.tap-target').forEach(el => {
    let x0 = 0, y0 = 0, dx = 0, active = false;
    el.addEventListener('touchstart', (e) => { const t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; dx = 0; active = true; }, { passive: true });
    el.addEventListener('touchmove', (e) => {
      if (!active) return;
      const t = e.touches[0]; dx = t.clientX - x0;
      if (Math.abs(t.clientY - y0) > 24 && Math.abs(dx) < 30) { active = false; el.style.transform = ''; return; }
      if (Math.abs(dx) > 10) { el.classList.add('swiping'); el.style.transform = `translateX(${Math.max(-110, Math.min(110, dx))}px)`; }
    }, { passive: true });
    const end = async () => {
      if (!active) return; active = false;
      el.classList.remove('swiping'); el.style.transform = '';
      if (Math.abs(dx) < 80) return;
      el.dataset.swiped = '1';
      setTimeout(() => { el.dataset.swiped = ''; }, 400);
      const product = state.products.find(p => p.id === el.dataset.id);
      if (!product) return;
      const next = product.status === 'missing' ? 'pending' : 'missing';
      const prev = product.status;
      product.status = next;
      offerUndo(product, prev, next === 'missing' ? `${product.name} סומן כחסר` : `${product.name} חזר לרשימה`);
      haptic([10, 40, 10]);
      if (window.Presence) Presence.markShopping();
      render();
      try { await DataLayer.updateProduct(product.id, { status: next }); }
      catch (err) { console.error(err); showToast('שגיאה בשמירה, בדקו חיבור'); }
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  });

  container.querySelectorAll('[data-lightbox]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openLightbox(el.dataset.lightbox);
    });
  });

  container.querySelectorAll('[data-quick-add]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      openAddProductModal(el.dataset.quickAdd, el.dataset.catName);
    });
  });
}

function updateReceipt() {
  const remaining = state.products.filter(p => p.status === 'pending');
  const bought = state.products.filter(p => p.status === 'bought');
  const missing = state.products.filter(p => p.status === 'missing');

  // צפי רשימה: סכום קבוע של כל המוצרים ברשימה, ללא קשר לסימון
  const listTotal = state.products.reduce((s, p) => s + lineTotal(p), 0);

  // סכום קניה נוכחית: רק מה שכבר סומן כ"נקנה", מתחיל מ-0
  const cartTotal = bought.reduce((s, p) => s + lineTotal(p), 0);

  receiptTotalAmount.textContent = '₪' + formatPrice(listTotal);

  const prevCart = receiptAmount.dataset.value;
  receiptAmount.textContent = '₪' + formatPrice(cartTotal);
  receiptAmount.dataset.value = cartTotal;
  if (prevCart !== undefined && Number(prevCart) !== cartTotal) {
    receiptAmount.classList.remove('pulse');
    // restart animation
    void receiptAmount.offsetWidth;
    receiptAmount.classList.add('pulse');
  }

  receiptSub.textContent = `${remaining.length} ממתינים · ${bought.length} נקנו` +
    (missing.length ? ` · ${missing.length} חסרים במלאי` : '');
  receiptBar.style.display = 'block';

  finishBtn.disabled = bought.length === 0;
}

// ===== Finish shopping flow =====
finishBtn.addEventListener('click', () => {
  const bought = state.products.filter(p => p.status === 'bought');
  const missing = state.products.filter(p => p.status === 'missing');
  const total = bought.reduce((s, p) => s + lineTotal(p), 0);

  finishModalText.textContent =
    `נקנו ${bought.length} מוצרים בסך ₪${formatPrice(total)}. ` +
    (missing.length ? `${missing.length} מוצרים יישארו מסומנים כ"חסר במלאי". ` : '') +
    `הרשימה תתאפס ותהיה מוכנה לקניה הבאה.`;

  finishModal.classList.add('open');
});

document.getElementById('cancelFinish').addEventListener('click', () => {
  finishModal.classList.remove('open');
});

document.getElementById('confirmFinish').addEventListener('click', async () => {
  if (window.Presence) Presence.stopShopping();
  const bought = state.products.filter(p => p.status === 'bought');
  const missing = state.products.filter(p => p.status === 'missing');
  const total = bought.reduce((s, p) => s + lineTotal(p), 0);

  const snapshot = bought.map(p => ({ name: p.name, price: Number(p.price), quantity: Number(p.quantity) || 1 }));

  try {
    await DataLayer.finishShoppingTrip(snapshot, total);
    // bought items: reset status to pending AND remove from active list (back to general pool)
    // missing items stay in the active list, marked missing, as a reminder for next time
    await Promise.all(
      bought.map(p => DataLayer.updateProduct(p.id, { status: 'pending', in_active_list: false }))
    );
    finishModal.classList.remove('open');
    showToast('הקניה נשמרה בהיסטוריה 🧾');
    await loadData();

    if (missing.length > 0) {
      openShareMissingModal(missing);
    }
  } catch (err) {
    console.error(err);
    showToast('שגיאה בשמירת הקניה');
  }
});

// ===== שיתוף חוסרי מלאי (וואטסאפ / כל אפליקציה) - בלי שרת, דרך תפריט השיתוף של הטלפון =====
const shareMissingModal = document.getElementById('shareMissingModal');
let missingToShare = [];

function openShareMissingModal(missingProducts) {
  missingToShare = missingProducts;
  document.getElementById('shareMissingText').textContent =
    `${missingProducts.length} מוצרים היו חסרים במלאי ונשארו ברשימה. לשלוח את הרשימה בוואטסאפ?`;
  shareMissingModal.classList.add('open');
}

document.getElementById('cancelShareMissing').addEventListener('click', () => {
  shareMissingModal.classList.remove('open');
});

document.getElementById('confirmShareMissing').addEventListener('click', () => {
  const lines = missingToShare.map(p => `• ${p.name}`).join('\n');
  const text = `חוסרי מלאי מהסופר 🛒\n\n${lines}`;
  shareMissingModal.classList.remove('open');
  if (navigator.share) {
    navigator.share({ text }).catch(() => {});
  } else {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
});

// ===== Topbar scroll shadow =====
window.addEventListener('scroll', () => {
  document.getElementById('topbar').classList.toggle('scrolled', window.scrollY > 4);
});

// ===== Lightbox (fullscreen product image) =====
const imageLightbox = document.getElementById('imageLightbox');
const lightboxImg = document.getElementById('lightboxImg');

function openLightbox(url) {
  lightboxImg.src = url;
  imageLightbox.classList.add('open');
}
function closeLightbox() {
  imageLightbox.classList.remove('open');
  lightboxImg.src = '';
}
imageLightbox.addEventListener('click', closeLightbox);

// ===== Quick add product (from shopping mode) =====
const addProductModal = document.getElementById('addProductModal');
const addProductCatName = document.getElementById('addProductCatName');
const addProductName = document.getElementById('addProductName');
const addProductPrice = document.getElementById('addProductPrice');
let addProductCatId = null;

function openAddProductModal(catId, catName) {
  addProductCatId = catId;
  addProductCatName.textContent = catName;
  addProductName.value = '';
  addProductPrice.value = '';
  addProductModal.classList.add('open');
  setTimeout(() => addProductName.focus(), 100);
}

document.getElementById('cancelAddProduct').addEventListener('click', () => {
  addProductModal.classList.remove('open');
});

document.getElementById('confirmAddProduct').addEventListener('click', async () => {
  const name = addProductName.value.trim();
  const priceRaw = addProductPrice.value.replace(/[^0-9.]/g, '');
  const price = parseFloat(priceRaw);

  if (!name) {
    showToast('צריך להזין שם מוצר');
    addProductName.focus();
    return;
  }
  if (!priceRaw || isNaN(price) || price <= 0) {
    showToast('צריך להזין מחיר תקין');
    addProductPrice.focus();
    return;
  }

  try {
    const items = state.products.filter(p => p.category_id === addProductCatId);
    const maxSort = items.reduce((m, p) => Math.max(m, p.sort_order), -1);
    const newProduct = await DataLayer.addProduct(addProductCatId, name, price, maxSort + 1, { inActiveList: true });
    state.products.push(newProduct);
    addProductModal.classList.remove('open');
    showToast(`"${name}" נוסף לרשימה`);
    render();
  } catch (err) {
    console.error(err);
    showToast('שגיאה בהוספת המוצר');
  }
});

// ===== אחרי יצירת רשימה חדשה: הצעה להזמין את בן/בת הזוג =====
function showWelcomeInvite() {
  const ws = getWorkspaceById(getActiveWorkspace());
  if (!ws || localStorage.getItem('justCreatedFamily') !== ws.id) return;
  localStorage.removeItem('justCreatedFamily');
  const modal = document.getElementById('welcomeInviteModal');
  modal.classList.add('open');
  document.getElementById('welcomeInviteLater').onclick = () => modal.classList.remove('open');
  document.getElementById('welcomeInviteShare').onclick = () => {
    modal.classList.remove('open');
    shareInvite(ws);
  };
}

(async () => {
  if (!(await requireWorkspace())) return; // requireWorkspace כבר מפנה ל-login.html אם צריך
  document.getElementById('fabAdd').addEventListener('click', () => QuickAdd.open());
  QuickAdd.consumeShared();
  if (window.Presence) Presence.start();
  renderWorkspaceBadge();
  renderSettingsNavLink();

  // ===== Realtime sync (debounced to avoid overlapping reloads) =====
  let realtimeReloadTimer = null;
  DataLayer.subscribeToChanges(() => {
    clearTimeout(realtimeReloadTimer);
    realtimeReloadTimer = setTimeout(() => loadData(), 600);
  });

  loadData();
  showWelcomeInvite();
})();
