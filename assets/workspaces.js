// ============================================
// חשבון + משפחות (workspaces)
// ============================================
// כל מכשיר מקבל חשבון אנונימי אוטומטית (בלי סיסמה ובלי מייל).
// משתמש רואה רק משפחות שהוא חבר בהן - נאכף בשרת (RLS), לא רק בקוד.
// מצטרפים למשפחה קיימת עם קוד הזמנה, או יוצרים משפחה חדשה.

const WORKSPACE_STORAGE_KEY = 'activeWorkspace';

let WORKSPACES = [];
let workspacesLoadPromise = null;
let sessionPromise = null;

// מוודא שיש למכשיר חשבון (אנונימי) מחובר
function ensureSession() {
  if (sessionPromise) return sessionPromise;
  sessionPromise = (async () => {
    const { data: { session } } = await supabaseClient.auth.getSession();
    if (session) return session;
    const { data, error } = await supabaseClient.auth.signInAnonymously();
    if (error) {
      sessionPromise = null;
      throw error;
    }
    return data.session;
  })();
  return sessionPromise;
}

// טוען את המשפחות שהמשתמש חבר בהן
function loadWorkspaces(force = false) {
  if (force) workspacesLoadPromise = null;
  if (workspacesLoadPromise) return workspacesLoadPromise;
  workspacesLoadPromise = (async () => {
    const session = await ensureSession();
    const { data, error } = await supabaseClient
      .from('workspace_members')
      .select('role, workspaces(*)')
      .eq('user_id', session.user.id);
    if (error) {
      console.error('שגיאה בטעינת משפחות:', error);
      WORKSPACES = [];
      workspacesLoadPromise = null;
      throw error;
    }
    WORKSPACES = data
      .filter(r => r.workspaces)
      .map(r => ({ ...r.workspaces, role: r.role }))
      .sort((a, b) => a.sort_order - b.sort_order);
    return WORKSPACES;
  })();
  return workspacesLoadPromise;
}

function getActiveWorkspace() {
  return localStorage.getItem(WORKSPACE_STORAGE_KEY);
}

function setActiveWorkspace(id) {
  localStorage.setItem(WORKSPACE_STORAGE_KEY, id);
}

function clearActiveWorkspace() {
  localStorage.removeItem(WORKSPACE_STORAGE_KEY);
}

function getWorkspaceById(id) {
  return WORKSPACES.find(w => w.id === id);
}

// מגן על דפי האפליקציה: אם אין משפחה פעילה שהמשתמש חבר בה - מעביר למסך הפתיחה
async function requireWorkspace() {
  try {
    await loadWorkspaces();
  } catch (err) {
    setSyncStatus('offline');
    showToast('אין חיבור לשרת. בדקו את האינטרנט ונסו שוב', 4000);
    return null;
  }
  let id = getActiveWorkspace();
  if ((!id || !getWorkspaceById(id)) && WORKSPACES.length === 1) {
    id = WORKSPACES[0].id;
    setActiveWorkspace(id);
  }
  if (!id || !getWorkspaceById(id)) {
    window.location.href = 'login.html';
    return null;
  }
  return id;
}

// ===== פעולות על משפחות (דרך פונקציות מאובטחות בשרת) =====

const FAMILY_ERRORS = {
  invalid_code: 'הקוד לא נמצא. בדקו שהקלדתם נכון',
  rate_limited: 'יותר מדי ניסיונות. נסו שוב בעוד שעה',
  too_many_families: 'אפשר ליצור עד 5 רשימות',
  bad_name: 'יש להזין שם (עד 40 תווים)',
  forbidden: 'אין הרשאה',
};

function familyErrorMessage(err, fallback) {
  const msg = (err && err.message) || '';
  for (const key of Object.keys(FAMILY_ERRORS)) {
    if (msg.includes(key)) return FAMILY_ERRORS[key];
  }
  return fallback;
}

const Families = {
  async create(name, emoji) {
    await ensureSession();
    const { data, error } = await supabaseClient.rpc('create_family', { p_name: name, p_emoji: emoji });
    if (error) throw error;
    await loadWorkspaces(true);
    return data;
  },
  async join(code) {
    await ensureSession();
    const { data, error } = await supabaseClient.rpc('join_family', { p_code: code });
    if (error) throw error;
    await loadWorkspaces(true);
    return data;
  },
  async regenerateCode(wsId) {
    const { data, error } = await supabaseClient.rpc('regenerate_join_code', { p_ws: wsId });
    if (error) throw error;
    await loadWorkspaces(true);
    return data;
  },
  async update(wsId, name, emoji) {
    const { error } = await supabaseClient.rpc('update_family', { p_ws: wsId, p_name: name, p_emoji: emoji });
    if (error) throw error;
    await loadWorkspaces(true);
  },
  async memberCount(wsId) {
    const { data, error } = await supabaseClient.rpc('family_member_count', { p_ws: wsId });
    if (error) throw error;
    return data;
  },
  async leave(wsId) {
    const { error } = await supabaseClient.rpc('leave_family', { p_ws: wsId });
    if (error) throw error;
    if (getActiveWorkspace() === wsId) clearActiveWorkspace();
    await loadWorkspaces(true);
  },
  async setStores(wsId, city, stores) {
    const { error } = await supabaseClient.rpc('set_family_stores', { p_ws: wsId, p_city: city, p_stores: stores });
    if (error) throw error;
    await loadWorkspaces(true);
  },
  async deleteAccount() {
    const { error } = await supabaseClient.rpc('delete_my_account');
    if (error) throw error;
    await supabaseClient.auth.signOut().catch(() => {});
    localStorage.clear();
  },
};

// קישור הזמנה שפותח את האפליקציה עם הקוד מוכן
// כתובת ציבורית קבועה - כך הקישור עובד גם כשנשלח מתוך האפליקציה המותקנת
const PUBLIC_APP_URL = 'https://adir2112-blip.github.io/shopping-list/';
function inviteLink(code) {
  return `${PUBLIC_APP_URL}login.html?join=${encodeURIComponent(code)}`;
}

function shareInvite(ws) {
  const text = `הצטרפו לרשימת הקניות "${ws.name}" ${ws.emoji}\n` +
    `לחצו על הקישור: ${inviteLink(ws.join_code)}\n` +
    `או הקלידו באפליקציה את הקוד: ${ws.join_code}`;
  if (navigator.share) {
    navigator.share({ text }).catch(() => {});
  } else {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  }
}

// מציג את תג המשפחה הפעילה בראש הדף - לחיצה עוברת למסך הרשימות
function renderWorkspaceBadge() {
  const badge = document.getElementById('workspaceBadge');
  if (!badge) return;
  const ws = getWorkspaceById(getActiveWorkspace());
  if (!ws) return;
  badge.textContent = `${ws.emoji} ${ws.name}`;
  badge.title = 'הרשימות שלי';
  badge.style.cursor = 'pointer';
  badge.addEventListener('click', () => {
    window.location.href = 'login.html?pick=1';
  });
}

// לשונית ההגדרות גלויה לכולם עכשיו (כל משפחה מנהלת את עצמה)
function renderSettingsNavLink() {
  const link = document.getElementById('settingsNavLink');
  if (link) link.style.display = '';
}
