// ============================================
// היסטוריית קניות - לוגיקה
// ============================================

const historyContainer = document.getElementById('historyContainer');
const detailsModal = document.getElementById('detailsModal');
const detailsTitle = document.getElementById('detailsTitle');
const detailsList = document.getElementById('detailsList');

let historyData = [];
let activeTripId = null;

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function formatDate(iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
}
function formatTime(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
}

async function loadHistory() {
  setSyncStatus('syncing');
  try {
    historyData = await DataLayer.getHistory(100);
    setSyncStatus('synced');
    render();
  } catch (err) {
    console.error(err);
    setSyncStatus('offline');
    historyContainer.innerHTML = `
      <div class="empty-state">
        <span class="emoji">📡</span>
        <div class="title">לא הצלחנו להתחבר</div>
        <div class="sub">בדקו חיבור לאינטרנט ונסו שוב.</div>
      </div>`;
  }
}

// ===== תובנות: הוצאה לפי חודש + המוצרים הכי נקנים =====
const HE_MONTHS = ['ינו׳', 'פבר׳', 'מרץ', 'אפר׳', 'מאי', 'יוני', 'יולי', 'אוג׳', 'ספט׳', 'אוק׳', 'נוב׳', 'דצמ׳'];
function insightsHtml() {
  const now = new Date();
  const months = [];
  for (let k = 5; k >= 0; k--) {
    const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
    months.push({ y: d.getFullYear(), m: d.getMonth(), total: 0, trips: 0 });
  }
  historyData.forEach(t => {
    const d = new Date(t.finished_at);
    const b = months.find(x => x.y === d.getFullYear() && x.m === d.getMonth());
    if (b) { b.total += Number(t.total) || 0; b.trips++; }
  });
  const cur = months[5], prev = months[4];
  const max = Math.max(...months.map(x => x.total), 1);
  let delta = '';
  if (prev.total > 0) {
    const pct = Math.round(((cur.total - prev.total) / prev.total) * 100);
    delta = pct === 0 ? 'כמו בחודש שעבר' : pct > 0 ? `${pct}% יותר מהחודש שעבר` : `${Math.abs(pct)}% פחות מהחודש שעבר`;
  }
  const totalSpent = historyData.reduce((s, t) => s + Number(t.total), 0);
  const avgTrip = totalSpent / historyData.length;

  // המוצרים שנקנים הכי הרבה
  const counts = {};
  historyData.forEach(t => (Array.isArray(t.items) ? t.items : []).forEach(it => {
    const n = String(it.name || '').trim(); if (n) counts[n] = (counts[n] || 0) + 1;
  }));
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5);

  return `
    <section class="hero hist-hero">
      <div class="hero-hello">ההוצאה החודש, עד עכשיו</div>
      <div class="hero-main"><span class="hero-count">₪${formatPrice(cur.total)}</span></div>
      <div class="hero-meta"><span>${cur.trips} קניות החודש${delta ? ' · ' + delta : ''}</span></div>
    </section>
    <div class="hist-card">
      <div class="hist-card-title">6 חודשים אחרונים</div>
      <div class="bars">
        ${months.map((b, i) => `
          <div class="bar-col ${i === 5 ? 'cur' : ''}">
            <span class="bar-val">${b.total ? '₪' + Math.round(b.total) : ''}</span>
            <span class="bar" style="height:${Math.max(3, Math.round((b.total / max) * 100))}%"></span>
            <span class="bar-lbl">${HE_MONTHS[b.m]}</span>
          </div>`).join('')}
      </div>
      <div class="hist-stats">
        <div><b>₪${formatPrice(avgTrip)}</b><span>ממוצע לקניה</span></div>
        <div><b>${historyData.length}</b><span>קניות בסך הכל</span></div>
        <div><b>₪${formatPrice(totalSpent)}</b><span>סך הכל</span></div>
      </div>
    </div>
    ${top.length ? `<div class="hist-card">
      <div class="hist-card-title">מה אתם קונים הכי הרבה</div>
      ${top.map(([n, c], i) => `<div class="top-row"><span class="top-rank">${i + 1}</span><span class="top-name">${escapeHtml(n)}</span><span class="top-count">${c} פעמים</span></div>`).join('')}
    </div>` : ''}
    <div class="section-title">קניות אחרונות</div>`;
}

function render() {
  if (historyData.length === 0) {
    historyContainer.innerHTML = `
      <div class="empty-state">
        <span class="emoji">🧾</span>
        <div class="title">אין עדיין קניות בהיסטוריה</div>
        <div class="sub">כשתסיימו קניה ב"מצב קניה", היא תופיע כאן.</div>
      </div>`;
    return;
  }

  let html = insightsHtml();

  for (const trip of historyData) {
    const itemCount = Array.isArray(trip.items) ? trip.items.length : 0;
    html += `
      <div class="history-card" data-trip="${trip.id}">
        <div class="history-card-top">
          <div class="history-date">${formatDate(trip.finished_at)}</div>
          <div class="history-total">₪${formatPrice(trip.total)}</div>
        </div>
        <div class="history-meta">${itemCount} מוצרים · ${formatTime(trip.finished_at)}</div>
      </div>`;
  }

  historyContainer.innerHTML = html;

  historyContainer.querySelectorAll('[data-trip]').forEach(el => {
    el.addEventListener('click', () => openDetails(el.dataset.trip));
  });
}

function openDetails(tripId) {
  const trip = historyData.find(t => t.id === tripId);
  if (!trip) return;
  activeTripId = tripId;

  detailsTitle.textContent = `קניה מתאריך ${formatDate(trip.finished_at)}`;
  const items = Array.isArray(trip.items) ? trip.items : [];

  detailsList.innerHTML = items.map(item => {
    const qty = Number(item.quantity) || 1;
    const qtyBadge = qty !== 1 ? `<span class="product-qty">× ${formatQuantity(qty)}</span>` : '';
    return `
    <div class="product-row" style="padding:10px 0;">
      <span class="product-name">${escapeHtml(item.name)}</span>
      ${qtyBadge}
      <span class="product-price">₪${formatPrice(Number(item.price) * qty)}</span>
    </div>
  `;
  }).join('') + `
    <div class="product-row" style="padding:12px 0 0; border-top:2px solid var(--line); margin-top:6px; border-bottom:none;">
      <span class="product-name" style="font-weight:800;">סה״כ</span>
      <span class="product-price" style="color:var(--ember); font-size:17px;">₪${formatPrice(trip.total)}</span>
    </div>
  `;

  detailsModal.classList.add('open');
}

document.getElementById('closeDetails').addEventListener('click', () => {
  detailsModal.classList.remove('open');
});

document.getElementById('deleteTrip').addEventListener('click', async () => {
  if (!activeTripId) return;
  try {
    await DataLayer.deleteHistoryEntry(activeTripId);
    historyData = historyData.filter(t => t.id !== activeTripId);
    detailsModal.classList.remove('open');
    showToast('הרשומה נמחקה');
    render();
  } catch (err) {
    console.error(err);
    showToast('שגיאה במחיקה');
  }
});

// ===== Topbar scroll shadow =====
window.addEventListener('scroll', () => {
  document.getElementById('topbar').classList.toggle('scrolled', window.scrollY > 4);
});

(async () => {
  if (!(await requireWorkspace())) return; // requireWorkspace כבר מפנה ל-login.html אם צריך
  renderWorkspaceBadge();
  renderSettingsNavLink();
  loadHistory();
})();
