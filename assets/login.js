// ============================================
// מסך פתיחה - הרשימות שלי / יצירת רשימה / הצטרפות עם קוד
// ============================================

const familyList = document.getElementById('familyList');
const welcomeActions = document.getElementById('welcomeActions');
const loginSub = document.getElementById('loginSub');

const createModal = document.getElementById('createModal');
const createName = document.getElementById('createName');
const createStarter = document.getElementById('createStarter');
const createEmojiChoices = document.getElementById('createEmojiChoices');

const joinModal = document.getElementById('joinModal');
const joinCode = document.getElementById('joinCode');
const joinError = document.getElementById('joinError');

const FAMILY_EMOJIS = ['🏡', '🛒', '🌿', '🌸', '⭐', '🍋', '🧺', '❤️'];
let selectedEmoji = FAMILY_EMOJIS[0];

const PALETTE = [
  { accent: '#4A7C59', soft: '#E3EDE3' },
  { accent: '#C9622D', soft: '#FBE9DD' },
  { accent: '#B5453A', soft: '#F8E2DF' },
  { accent: '#3D6B8A', soft: '#DFEAF1' },
  { accent: '#8A5DA8', soft: '#EEE3F4' },
  { accent: '#A67C2E', soft: '#F2E9D8' },
];

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str == null ? '' : String(str);
  return div.innerHTML;
}

function enterWorkspace(id) {
  setActiveWorkspace(id);
  window.location.href = 'index.html';
}

function renderFamilyList() {
  if (WORKSPACES.length === 0) {
    familyList.innerHTML = '';
    loginSub.textContent = 'רשימה משפחתית משותפת, מסונכרנת בין כל הטלפונים. בואו נתחיל:';
  } else {
    loginSub.textContent = WORKSPACES.length > 1 ? 'בחרו רשימה' : 'הרשימה שלכם';
    familyList.innerHTML = WORKSPACES.map((w, idx) => {
      const c = PALETTE[idx % PALETTE.length];
      return `
      <button class="family-card" data-family="${escapeHtml(w.id)}" style="--family-accent:${c.accent}; --family-accent-soft:${c.soft};">
        <span class="family-emoji-circle">${escapeHtml(w.emoji)}</span>
        <span class="family-name">${escapeHtml(w.name)}</span>
        <span class="family-tap-hint">כניסה לרשימה</span>
        <span class="family-arrow">‹</span>
      </button>`;
    }).join('');
    familyList.querySelectorAll('[data-family]').forEach(btn => {
      btn.addEventListener('click', () => enterWorkspace(btn.dataset.family));
    });
  }
  welcomeActions.style.display = '';
}

// ===== יצירה =====
function renderEmojiChoices() {
  createEmojiChoices.innerHTML = FAMILY_EMOJIS.map(e =>
    `<button type="button" class="emoji-choice${e === selectedEmoji ? ' selected' : ''}" data-emoji="${e}">${e}</button>`
  ).join('');
  createEmojiChoices.querySelectorAll('[data-emoji]').forEach(b => {
    b.addEventListener('click', () => { selectedEmoji = b.dataset.emoji; renderEmojiChoices(); });
  });
}

document.getElementById('openCreate').addEventListener('click', () => {
  createName.value = '';
  selectedEmoji = FAMILY_EMOJIS[0];
  renderEmojiChoices();
  createModal.classList.add('open');
  setTimeout(() => createName.focus(), 150);
});
document.getElementById('cancelCreate').addEventListener('click', () => createModal.classList.remove('open'));

document.getElementById('confirmCreate').addEventListener('click', async (e) => {
  const name = createName.value.trim();
  if (!name) { showToast('יש להזין שם לרשימה'); createName.focus(); return; }
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    const ws = await Families.create(name, selectedEmoji);
    setActiveWorkspace(ws.id);
    if (createStarter.checked) {
      try { await DataLayer.seedStarterList(); } catch (err) { console.error(err); }
    }
    localStorage.setItem('justCreatedFamily', ws.id);
    window.location.href = 'index.html';
  } catch (err) {
    console.error(err);
    showToast(familyErrorMessage(err, 'שגיאה ביצירת הרשימה. נסו שוב'), 3000);
    btn.disabled = false;
  }
});

// ===== הצטרפות =====
function openJoin(prefill = '') {
  joinCode.value = prefill;
  joinError.style.display = 'none';
  joinModal.classList.add('open');
  setTimeout(() => joinCode.focus(), 150);
}
document.getElementById('openJoin').addEventListener('click', () => openJoin());
document.getElementById('cancelJoin').addEventListener('click', () => joinModal.classList.remove('open'));
joinCode.addEventListener('input', () => {
  joinCode.value = joinCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
});

async function doJoin(code) {
  const ws = await Families.join(code);
  enterWorkspace(ws.id);
}

document.getElementById('confirmJoin').addEventListener('click', async (e) => {
  const code = joinCode.value.trim();
  if (code.length !== 8) { joinError.textContent = 'הקוד צריך להיות 8 תווים'; joinError.style.display = 'block'; return; }
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    await doJoin(code);
  } catch (err) {
    console.error(err);
    joinError.textContent = familyErrorMessage(err, 'שגיאה בהצטרפות. נסו שוב');
    joinError.style.display = 'block';
    btn.disabled = false;
  }
});

[createModal, joinModal].forEach(m => m.addEventListener('click', (e) => {
  if (e.target === m) m.classList.remove('open');
}));

// ===== אתחול =====
(async () => {
  try {
    await loadWorkspaces();
  } catch (err) {
    familyList.innerHTML = `
      <div class="empty-state">
        <span class="emoji">📡</span>
        <div class="title">לא הצלחנו להתחבר</div>
        <div class="sub">בדקו חיבור לאינטרנט ונסו שוב.</div>
      </div>`;
    return;
  }

  const params = new URLSearchParams(window.location.search);
  const inviteCode = (params.get('join') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (inviteCode) {
    history.replaceState(null, '', 'login.html');
    try {
      await doJoin(inviteCode);
      return;
    } catch (err) {
      renderFamilyList();
      openJoin(inviteCode);
      joinError.textContent = familyErrorMessage(err, 'שגיאה בהצטרפות. נסו שוב');
      joinError.style.display = 'block';
      return;
    }
  }

  // כניסה אוטומטית אם יש רשימה אחת בלבד (אלא אם המשתמש ביקש לבחור)
  if (!params.get('pick') && WORKSPACES.length === 1) {
    enterWorkspace(WORKSPACES[0].id);
    return;
  }
  renderFamilyList();
})();
