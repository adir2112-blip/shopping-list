// ============================================
// הוספה מהירה: הדבקת רשימה / שיתוף מוואטסאפ
// "חלב, ביצים, 2 במבה" -> מוצרים ברשימה הפעילה, כל אחד במחלקה הנכונה
// ============================================
(function () {
  // מילות מפתח -> סוג מחלקה. כל סוג מכיל מילים שמזהות את שם המחלקה אצל המשפחה
  const KINDS = [
    { cat: ['ירק'], words: ['עגבני', 'מלפפון', 'בצל', 'תפוח אדמה', 'תפוחי אדמה', 'גזר', 'פלפל', 'חסה', 'לימון', 'שום', 'כרוב', 'חציל', 'קישוא', 'בטטה', 'פטרוזיליה', 'כוסברה', 'שמיר', 'נענע', 'סלרי', 'ברוקולי', 'כרובית', 'אבוקדו', 'פטריות', 'תירס', 'צנון', 'סלק'] },
    { cat: ['פירות', 'פרי'], words: ['בננ', 'תפוח', 'תפוז', 'ענב', 'אבטיח', 'מלון', 'אגס', 'שזיף', 'אפרסק', 'קלמנטינ', 'מנגו', 'אננס', 'תות', 'קיווי', 'רימון', 'פומלה', 'אשכולית', 'דובדבן', 'פירות'] },
    { cat: ['חלב'], words: ['חלב', 'ביצ', 'קוטג', 'גבינ', 'יוגורט', 'חמאה', 'שמנת', 'מעדן', 'לבן', 'לבנה', 'אשל', 'גיל', 'מילקי', 'דנונה', 'פודינג', 'צפתית', 'בולגרית', 'מוצרלה', 'ריקוטה'] },
    { cat: ['לחם', 'מאפ'], words: ['לחם', 'פית', 'לחמני', 'חלה', 'חלות', 'בגט', 'טורטיי', 'קרואסון', 'עוגה', 'עוגיות', 'בייגל', 'לאפה'] },
    { cat: ['בשר', 'עוף', 'דג'], words: ['עוף', 'חזה', 'שניצל', 'בשר', 'טחון', 'סלמון', 'דג', 'כרעיים', 'שוקיים', 'פרגי', 'קבב', 'המבורגר', 'נקניק', 'אנטריקוט', 'סטייק', 'כבד', 'הודו', 'אמנון', 'טונה טרי'] },
    { cat: ['קפוא'], words: ['קפוא', 'בורקס', 'גלידה', 'אפונה', 'שעועית ירוקה', 'פיצה', 'מלאווח', 'ג\'חנון', 'בצק'] },
    { cat: ['ניקיון', 'נקיון'], words: ['נוזל כלים', 'כביסה', 'אקונומיקה', 'נייר טואלט', 'מגבות נייר', 'שקיות', 'סקוטש', 'ספוג', 'מרכך', 'אבקת', 'טבליות', 'מטליות', 'נייר כסף', 'ניילון'] },
    { cat: ['טיפוח', 'פארם', 'היגיינה'], words: ['שמפו', 'סבון', 'משחת שיניים', 'מברשת', 'דאודורנט', 'קרם', 'תחבושות', 'סכיני גילוח', 'מרכך שיער', 'צמר גפן'] },
    { cat: ['תינוק'], words: ['טיטול', 'חיתול', 'מגבונים', 'מטרנה', 'סימילאק', 'בייבי', 'מוצץ'] },
    { cat: ['שתי', 'משקא'], words: ['מים', 'מיץ', 'קולה', 'ספרייט', 'סודה', 'בירה', 'יין', 'פריגת', 'שוופס', 'נביעות', 'פטל', 'תה קר'] },
    { cat: ['חטיף', 'מתוק', 'ממתק'], words: ['במבה', 'ביסלי', 'שוקולד', 'חטיף', 'צ\'יפס', 'דוריטוס', 'אפרופו', 'וופל', 'סוכריות', 'פופקורן', 'קליק', 'תפוצ\'יפס'] },
    { cat: ['יבש', 'מזווה', 'שימורים'], words: ['אורז', 'פסטה', 'ספגטי', 'קמח', 'סוכר', 'שמן', 'טונה', 'רסק', 'קפה', 'תה', 'מלח', 'פתיתים', 'קוסקוס', 'עדשים', 'חומוס', 'טחינה', 'קטשופ', 'מיונז', 'דבש', 'ריבה', 'שוקו', 'קורנפלקס', 'דגני', 'תבלין', 'פפריקה', 'שימורים', 'זיתים', 'מלפפון חמוץ', 'נס קפה', 'קקאו'] },
  ];

  const norm = (s) => String(s || '').replace(/["'`׳״]/g, '').replace(/\s+/g, ' ').trim();

  // פירוק טקסט חופשי לרשימת מוצרים עם כמות
  function parseItems(text) {
    const parts = String(text || '')
      .replace(/\r/g, '')
      .split(/\n|,|;|،|\s+[-–]\s+/)
      .map(s => s.replace(/^[\s•●▪◦\-–*·✅☑️✔️🛒]+/u, '').replace(/^\d+[.)]\s+/, '').trim())
      .filter(Boolean);
    const out = [];
    for (let raw of parts) {
      let qty = 1;
      // "2 במבה" / "במבה x2" / "במבה ×3" / "במבה 2"
      let m = raw.match(/^(\d+(?:\.\d+)?)\s+(.+)$/);
      if (m && !/^(\d+)\s*(%|גר|גרם|ק"ג|קג|ליטר|מ"ל|מל)/.test(raw)) { qty = parseFloat(m[1]); raw = m[2]; }
      m = raw.match(/^(.+?)\s*[x×*]\s*(\d+(?:\.\d+)?)$/i);
      if (m) { raw = m[1]; qty = parseFloat(m[2]); }
      const name = raw.replace(/\s+/g, ' ').trim().slice(0, 60);
      if (name.length < 2 || /^https?:/.test(name)) continue;
      if (qty <= 0 || qty > 99) qty = 1;
      out.push({ name, qty });
    }
    // איחוד כפילויות
    const seen = new Map();
    out.forEach(it => {
      const k = norm(it.name);
      if (seen.has(k)) seen.get(k).qty += it.qty; else seen.set(k, { ...it });
    });
    return [...seen.values()].slice(0, 60);
  }

  function guessCategory(name, categories) {
    const n = norm(name);
    for (const kind of KINDS) {
      if (!kind.words.some(w => n.includes(w))) continue;
      const cat = categories.find(c => kind.cat.some(k => c.name.includes(k)));
      if (cat) return cat;
    }
    return categories.find(c => /כללי|שונות|אחר/.test(c.name)) || null;
  }

  // מוצר קיים במאגר המשפחה? (שם זהה, או שם שמתחיל במילה שהוקלדה)
  function findExisting(name, products) {
    const n = norm(name);
    let p = products.find(x => norm(x.name) === n);
    if (p) return p;
    if (n.length >= 3) {
      const cands = products.filter(x => {
        const xn = norm(x.name);
        return xn.startsWith(n + ' ') || n.startsWith(xn + ' ') || xn === n + 'ים' || xn === n + 'ות' || n === xn + 'ים' || n === xn + 'ות';
      });
      if (cands.length === 1) return cands[0];
    }
    return null;
  }

  // מוסיף לרשימה הפעילה. מחזיר { added, activated, names }
  async function addItems(items) {
    const [categories, products] = await Promise.all([DataLayer.getCategories(), DataLayer.getProducts()]);
    let added = 0, activated = 0;
    let generalCat = null;
    for (const it of items) {
      const ex = (it.barcode && products.find(p => p.barcode === it.barcode)) || findExisting(it.name, products);
      if (ex) {
        const patch = { in_active_list: true, status: 'pending', quantity: it.qty };
        if (it.barcode && !ex.barcode) patch.barcode = it.barcode;
        await DataLayer.updateProduct(ex.id, patch);
        activated++;
        continue;
      }
      let cat = guessCategory(it.name, categories);
      if (!cat) {
        if (!generalCat) {
          generalCat = categories.find(c => c.name === 'כללי') ||
            await DataLayer.addCategory('כללי', categories.reduce((m, c) => Math.max(m, c.sort_order), 0) + 1);
          if (!categories.includes(generalCat)) categories.push(generalCat);
        }
        cat = generalCat;
      }
      const maxSort = products.filter(p => p.category_id === cat.id).reduce((m, p) => Math.max(m, p.sort_order), -1);
      const np = await DataLayer.addProduct(cat.id, it.name, 0, maxSort + 1, { quantity: it.qty, inActiveList: true });
      if (it.barcode) { await DataLayer.updateProduct(np.id, { barcode: it.barcode }); np.barcode = it.barcode; }
      products.push(np);
      added++;
    }
    return { added, activated };
  }

  // ===== חלון הוספה מהירה (נבנה פעם אחת לכל עמוד) =====
  function ensureSheet() {
    let el = document.getElementById('quickAddModal');
    if (el) return el;
    el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.id = 'quickAddModal';
    el.innerHTML = `
      <div class="modal-sheet qa-sheet">
        <div class="modal-title">הוספה מהירה לרשימה</div>
        <p class="qa-hint">כתבו או הדביקו כמה מוצרים, כל אחד בשורה או מופרדים בפסיק. אפשר גם לשתף הודעה מוואטסאפ ישר לאפליקציה.</p>
        <textarea class="modal-input qa-text" id="qaText" rows="5" placeholder="חלב&#10;2 במבה&#10;עגבניות, מלפפונים"></textarea>
        <div class="qa-preview" id="qaPreview"></div>
        <div class="modal-actions">
          <button class="modal-btn secondary qa-scan" id="qaScan" type="button"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M10 8v8M13 8v8M17 8v8"/></svg>סריקה</button>
          <button class="modal-btn secondary" id="qaPaste" type="button">הדבקה</button>
          <button class="modal-btn primary" id="qaAdd" type="button" disabled>הוספה</button>
        </div>
      </div>`;
    document.body.appendChild(el);
    const txt = el.querySelector('#qaText');
    const prev = el.querySelector('#qaPreview');
    const addBtn = el.querySelector('#qaAdd');
    const refresh = () => {
      const items = parseItems(txt.value);
      addBtn.disabled = !items.length;
      addBtn.textContent = items.length ? `הוספת ${items.length} מוצרים` : 'הוספה';
      prev.innerHTML = items.map(i => `<span class="qa-chip">${i.qty !== 1 ? `<b>${i.qty}×</b> ` : ''}${escapeText(i.name)}</span>`).join('');
    };
    txt.addEventListener('input', refresh);
    el.addEventListener('click', (e) => { if (e.target === el) el.classList.remove('open'); });
    el.querySelector('#qaPaste').addEventListener('click', async () => {
      try { const t = await navigator.clipboard.readText(); if (t) { txt.value = (txt.value ? txt.value + '\n' : '') + t; refresh(); } }
      catch { txt.focus(); if (window.showToast) showToast('לחיצה ארוכה בתיבה ואז "הדבק"'); }
    });
    el.querySelector('#qaScan').addEventListener('click', () => {
      if (!window.Scanner) return;
      el.classList.remove('open');
      let count = 0;
      Scanner.scan(async (code) => {
        const { data } = await supabaseClient.rpc('find_barcode', { p_code: code });
        const hit = data && data[0];
        if (!hit) return `הברקוד ${code} לא נמצא במאגר הסופרים`;
        const name = hit.name.replace(/\s+/g, ' ').trim();
        await addItems([{ name, qty: 1, barcode: hit.code }]);
        count++;
        if (typeof window.loadData === 'function') window.loadData();
        return `✓ נוסף: ${name}${count > 1 ? ` (${count} מוצרים)` : ''}`;
      }, { title: 'סריקה לרשימה', hint: 'סורקים מוצר שנגמר בבית והוא נכנס לרשימה, עם המחיר המדויק' });
    });
    addBtn.addEventListener('click', async () => {
      const items = parseItems(txt.value);
      if (!items.length) return;
      addBtn.disabled = true; addBtn.textContent = 'מוסיף...';
      try {
        const r = await addItems(items);
        el.classList.remove('open');
        txt.value = ''; refresh();
        if (window.showToast) showToast(`נוספו ${r.added + r.activated} מוצרים לרשימה`);
        if (typeof window.loadData === 'function') window.loadData();
      } catch (err) {
        console.error(err);
        if (window.showToast) showToast('שגיאה בהוספה, נסו שוב');
        addBtn.disabled = false; refresh();
      }
    });
    el._refresh = refresh;
    return el;
  }

  function escapeText(s) { const d = document.createElement('div'); d.textContent = s; return d.innerHTML; }

  function openQuickAdd(prefill) {
    const el = ensureSheet();
    const txt = el.querySelector('#qaText');
    if (prefill) txt.value = prefill;
    el._refresh();
    el.classList.add('open');
    if (!prefill) setTimeout(() => txt.focus(), 120);
  }

  // טקסט ששותף לאפליקציה (PWA share_target או APK) מגיע בכתובת: ?share_text=...
  function consumeShared() {
    const u = new URL(location.href);
    const t = [u.searchParams.get('share_title'), u.searchParams.get('share_text')].filter(Boolean).join('\n');
    if (!t) return;
    u.searchParams.delete('share_text'); u.searchParams.delete('share_title');
    history.replaceState(null, '', u.pathname + (u.search || '') + u.hash);
    openQuickAdd(t);
  }

  window.QuickAdd = { parseItems, addItems, open: openQuickAdd, consumeShared };
})();
