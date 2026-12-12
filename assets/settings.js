// ============================================
// הגדרות - כל משפחה מנהלת את הרשימה שלה
// ============================================

const container = document.getElementById('settingsContainer');
const renameModal = document.getElementById('renameModal');
const renameName = document.getElementById('renameName');
const renameEmoji = document.getElementById('renameEmoji');
const confirmModal = document.getElementById('confirmModal');

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

function activeWs() {
  return getWorkspaceById(getActiveWorkspace());
}

let pendingConfirm = null;
function askConfirm(title, text, okLabel, action) {
  document.getElementById('confirmTitle').textContent = title;
  document.getElementById('confirmText').textContent = text;
  document.getElementById('okConfirm').textContent = okLabel;
  pendingConfirm = action;
  confirmModal.classList.add('open');
}
document.getElementById('cancelConfirm').addEventListener('click', () => confirmModal.classList.remove('open'));
document.getElementById('okConfirm').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    if (pendingConfirm) await pendingConfirm();
  } finally {
    btn.disabled = false;
    confirmModal.classList.remove('open');
  }
});

async function render() {
  const ws = activeWs();
  let members = '';
  try {
    const n = await Families.memberCount(ws.id);
    members = n === 1 ? 'רק אתם כרגע' : `${n} מכשירים מחוברים`;
  } catch { members = ''; }

  container.innerHTML = `
    <div class="settings-section">
      <div class="settings-section-title">הרשימה המשפחתית</div>
      <div class="settings-card-list">
        <div class="settings-family-row">
          <span class="family-emoji-circle settings-family-emoji">${escapeHtml(ws.emoji)}</span>
          <span class="settings-family-name">${escapeHtml(ws.name)}<br><small class="edit-hint" style="margin:0;">${escapeHtml(members)}</small></span>
          <button class="modal-btn secondary settings-reset-btn" id="renameBtn">עריכה</button>
        </div>
      </div>
    </div>

    <div class="settings-section">
      <div class="settings-section-title">הזמנת בני משפחה</div>
      <p class="edit-hint">שלחו את הקישור לבן/בת הזוג. מי שמצטרף רואה ועורך את אותה רשימה בזמן אמת, מכל טלפון: אנדרואיד או אייפון.</p>
      <div class="invite-code-box" dir="ltr">${escapeHtml(ws.join_code)}</div>
      <button class="modal-btn primary welcome-btn" id="shareInviteBtn">שליחת הזמנה בוואטסאפ</button>
      <button class="modal-btn secondary welcome-btn" id="regenCodeBtn">החלפת קוד (הקוד הישן יפסיק לעבוד)</button>
    </div>

    <div class="settings-section">
      <div class="settings-section-title">השם שלי</div>
      <p class="edit-hint">כשתסמנו מוצרים בסופר, שאר המשפחה תראה שאתם בסופר עכשיו, עם השם הזה, ותוכל לשלוח לכם תוספות.</p>
      <div class="modal-row">
        <input class="modal-input" id="myNameInput" placeholder="לדוגמה: אדיר" maxlength="20" value="${escapeHtml(localStorage.getItem('myName') || '')}">
      </div>
    </div>

    <div class="settings-section" id="shopSection">
      <div class="settings-section-title">איפה אנחנו קונים</div>
      <p class="edit-hint">בחרו עיר וסניפים, ונשווה בשבילכם כמה עולה הסל בכל רשת.</p>
      <div class="modal-row">
        <input class="modal-input" id="cityInput" list="cityList" placeholder="עיר, לדוגמה: שדרות" autocomplete="off" value="${escapeHtml(ws.shop_city || '')}">
        <datalist id="cityList"></datalist>
      </div>
      <div id="storeList" class="store-list"></div>
    </div>

    <div class="settings-section">
      <div class="settings-section-title">רשימות נוספות</div>
      <p class="edit-hint">אפשר לנהל כמה רשימות נפרדות (למשל: בית, הורים, עסק).</p>
      <button class="add-category-btn" id="switchListBtn">מעבר / יצירה / הצטרפות לרשימה אחרת</button>
    </div>

    <div class="settings-section">
      <div class="settings-section-title">פרטיות וחשבון</div>
      <button class="modal-btn secondary welcome-btn" id="leaveBtn">יציאה מהרשימה הזו</button>
      <button class="modal-btn danger welcome-btn" id="deleteAccountBtn">מחיקת החשבון וכל הנתונים שלי</button>
      <p class="edit-hint"><a href="privacy.html">מדיניות פרטיות</a></p>
    </div>
  `;
  bindEvents();
}

// ===== עיר וסניפים להשוואת מחירים =====
const CHAIN_LABELS = { rami_levy: 'רמי לוי', yohananof: 'יוחננוף', shufersal: 'שופרסל', victory: 'ויקטורי', yesh_hesed: 'יש חסד' };
const CHAIN_ORDER = ['rami_levy', 'shufersal', 'yohananof', 'victory', 'yesh_hesed'];
const MAX_STORES = 12;
let citiesCache = null;

async function loadCities() {
  if (citiesCache) return citiesCache;
  const { data, error } = await supabaseClient.from('store_cities').select('city, stores').order('city');
  if (error) throw error;
  citiesCache = data.map(r => r.city);
  return citiesCache;
}

async function renderStores(city, selected) {
  const box = document.getElementById('storeList');
  if (!city) { box.innerHTML = ''; return; }
  box.innerHTML = '<div class="loading-spinner"></div>';
  const { data, error } = await supabaseClient.from('stores').select('chain, store_id, name, address').eq('city', city);
  if (error) { box.innerHTML = '<p class="edit-hint">שגיאה בטעינת הסניפים</p>'; return; }
  if (!data.length) { box.innerHTML = '<p class="edit-hint">לא מצאנו סניפים בעיר הזו. נסו עיר קרובה.</p>'; return; }
  data.sort((a, b) => CHAIN_ORDER.indexOf(a.chain) - CHAIN_ORDER.indexOf(b.chain) || a.name.localeCompare(b.name, 'he'));
  const sel = new Set(selected);
  box.innerHTML = data.map(s => {
    const key = `${s.chain}:${s.store_id}`;
    return `<label class="store-row">
      <input type="checkbox" value="${escapeHtml(key)}" ${sel.has(key) ? 'checked' : ''}>
      <span class="store-chain chain-${escapeHtml(s.chain)}">${escapeHtml(CHAIN_LABELS[s.chain] || s.chain)}</span>
      <span class="store-name">${escapeHtml(s.name)}${s.address ? `<small>${escapeHtml(s.address)}</small>` : ''}</span>
    </label>`;
  }).join('') + '<button class="modal-btn primary welcome-btn" id="saveStoresBtn">שמירת הסניפים</button>';
  document.getElementById('saveStoresBtn').addEventListener('click', async (e) => {
    const picked = [...box.querySelectorAll('input[type=checkbox]:checked')].map(i => i.value);
    if (!picked.length) { showToast('סמנו לפחות סניף אחד'); return; }
    if (picked.length > MAX_STORES) { showToast(`אפשר לבחור עד ${MAX_STORES} סניפים`); return; }
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await Families.setStores(getActiveWorkspace(), city, picked);
      showToast('נשמר. המחירים יתעדכנו בלילה הקרוב');
    } catch (err) {
      console.error(err);
      showToast('שגיאה בשמירת הסניפים');
    } finally {
      btn.disabled = false;
    }
  });
}

async function bindShopSection(ws) {
  const input = document.getElementById('cityInput');
  try {
    const cities = await loadCities();
    document.getElementById('cityList').innerHTML = cities.map(c => `<option value="${escapeHtml(c)}">`).join('');
    const pick = async () => {
      const city = input.value.trim();
      if (!cities.includes(city)) return;
      // עיר חדשה: כל הסניפים מסומנים כברירת מחדל (עד המקסימום)
      const selected = city === ws.shop_city ? (ws.shop_stores || []) : null;
      if (selected) return renderStores(city, selected);
      const { data } = await supabaseClient.from('stores').select('chain, store_id').eq('city', city);
      renderStores(city, (data || []).slice(0, MAX_STORES).map(s => `${s.chain}:${s.store_id}`));
    };
    input.addEventListener('change', pick);
    input.addEventListener('input', () => { if (cities.includes(input.value.trim())) pick(); });
    if (ws.shop_city) renderStores(ws.shop_city, ws.shop_stores || []);
  } catch (err) {
    console.error(err);
  }
}

function bindEvents() {
  const ws = activeWs();
  bindShopSection(ws);

  document.getElementById('renameBtn').addEventListener('click', () => {
    renameName.value = ws.name;
    renameEmoji.value = ws.emoji;
    renameModal.classList.add('open');
    setTimeout(() => renameName.focus(), 100);
  });

  document.getElementById('shareInviteBtn').addEventListener('click', () => shareInvite(activeWs()));
  const nameInput = document.getElementById('myNameInput');
  if (nameInput) nameInput.addEventListener('input', () => localStorage.setItem('myName', nameInput.value.trim().slice(0, 20)));

  document.getElementById('regenCodeBtn').addEventListener('click', () => {
    askConfirm('החלפת קוד הזמנה', 'מי שכבר מחובר נשאר מחובר. רק הקוד הישן יפסיק לעבוד להצטרפות חדשה.', 'החלפה', async () => {
      try {
        await Families.regenerateCode(ws.id);
        showToast('נוצר קוד חדש');
        render();
      } catch (err) {
        console.error(err);
        showToast('שגיאה בהחלפת הקוד');
      }
    });
  });

  document.getElementById('switchListBtn').addEventListener('click', () => {
    window.location.href = 'login.html?pick=1';
  });

  document.getElementById('leaveBtn').addEventListener('click', () => {
    askConfirm('יציאה מהרשימה', 'הטלפון הזה יפסיק לראות את הרשימה. אם אתם האחרונים ברשימה, כל המוצרים וההיסטוריה שלה יימחקו.', 'יציאה', async () => {
      try {
        await Families.leave(ws.id);
        window.location.href = 'login.html';
      } catch (err) {
        console.error(err);
        showToast('שגיאה ביציאה מהרשימה');
      }
    });
  });

  document.getElementById('deleteAccountBtn').addEventListener('click', () => {
    askConfirm('מחיקת החשבון', 'החשבון של הטלפון הזה יימחק. רשימות שאתם האחרונים בהן יימחקו לגמרי, כולל תמונות והיסטוריה. אי אפשר לבטל.', 'מחיקה לצמיתות', async () => {
      try {
        await Families.deleteAccount();
        window.location.href = 'login.html';
      } catch (err) {
        console.error(err);
        showToast('שגיאה במחיקת החשבון');
      }
    });
  });
}

document.getElementById('cancelRename').addEventListener('click', () => renameModal.classList.remove('open'));
document.getElementById('confirmRename').addEventListener('click', async () => {
  const name = renameName.value.trim();
  if (!name) { showToast('יש להזין שם'); return; }
  try {
    await Families.update(getActiveWorkspace(), name, renameEmoji.value.trim());
    renameModal.classList.remove('open');
    showToast('נשמר');
    render();
  } catch (err) {
    console.error(err);
    showToast(familyErrorMessage(err, 'שגיאה בשמירה'));
  }
});

[renameModal, confirmModal].forEach(m => m.addEventListener('click', (e) => {
  if (e.target === m) m.classList.remove('open');
}));

// ===== Topbar scroll shadow =====
window.addEventListener('scroll', () => {
  document.getElementById('topbar').classList.toggle('scrolled', window.scrollY > 4);
});

(async () => {
  if (!(await requireWorkspace())) return;
  renderWorkspaceBadge();
  renderSettingsNavLink();
  render();
})();
