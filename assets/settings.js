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
      <button class="modal-btn primary welcome-btn" id="shareInviteBtn">📤 שליחת הזמנה בוואטסאפ</button>
      <button class="modal-btn secondary welcome-btn" id="regenCodeBtn">החלפת קוד (הקוד הישן יפסיק לעבוד)</button>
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

function bindEvents() {
  const ws = activeWs();

  document.getElementById('renameBtn').addEventListener('click', () => {
    renameName.value = ws.name;
    renameEmoji.value = ws.emoji;
    renameModal.classList.add('open');
    setTimeout(() => renameName.focus(), 100);
  });

  document.getElementById('shareInviteBtn').addEventListener('click', () => shareInvite(activeWs()));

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
