// סורק ברקודים במצלמה (כמו ב-Listonic / Out of Milk).
// Scanner.scan(onCode, opts): סריקה רציפה; onCode(code) מחזיר טקסט לשורת התוצאה. opts.once: נסגר אחרי ברקוד אחד.
(function () {
  const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'];
  let stream = null, timer = null, zxReader = null, open = false;

  function loadScript(src) {
    return new Promise((res, rej) => {
      if (document.querySelector(`script[data-src="${src}"]`)) return res();
      const s = document.createElement('script'); s.src = src; s.dataset.src = src;
      s.onload = res; s.onerror = rej; document.head.appendChild(s);
    });
  }

  function ensureUi() {
    let el = document.getElementById('scanModal');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'scanModal'; el.className = 'scan-modal';
    el.innerHTML = `
      <video id="scanVideo" playsinline muted></video>
      <div class="scan-frame"><i></i></div>
      <div class="scan-top"><button type="button" class="scan-close" aria-label="סגירה">✕</button><b id="scanTitle">סריקת ברקוד</b></div>
      <div class="scan-bottom"><div id="scanResult">כוונו את המצלמה לברקוד של המוצר</div>
        <button type="button" class="modal-btn primary scan-done">סיום</button></div>`;
    document.body.appendChild(el);
    el.querySelector('.scan-close').addEventListener('click', stop);
    el.querySelector('.scan-done').addEventListener('click', stop);
    return el;
  }

  function stop() {
    open = false;
    clearInterval(timer); timer = null;
    if (zxReader) { try { zxReader.reset(); } catch (e) {} zxReader = null; }
    if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
    const el = document.getElementById('scanModal');
    if (el) el.classList.remove('open');
  }

  async function scan(onCode, opts = {}) {
    const el = ensureUi();
    const video = el.querySelector('#scanVideo');
    const result = el.querySelector('#scanResult');
    el.querySelector('#scanTitle').textContent = opts.title || 'סריקת ברקוד';
    el.querySelector('.scan-done').style.display = opts.once ? 'none' : '';
    result.textContent = opts.hint || 'כוונו את המצלמה לברקוד של המוצר';
    el.classList.add('open');
    open = true;
    let last = '', lastAt = 0, busy = false;

    const handle = async (raw) => {
      const code = String(raw || '').trim();
      if (!code || busy) return;
      if (code === last && Date.now() - lastAt < 3000) return;
      last = code; lastAt = Date.now(); busy = true;
      if (navigator.vibrate) navigator.vibrate(30);
      el.classList.add('hit'); setTimeout(() => el.classList.remove('hit'), 350);
      try {
        const msg = await onCode(code);
        if (opts.once) { stop(); return; }
        if (msg) result.textContent = msg;
      } catch (e) { console.error(e); result.textContent = 'שגיאה, נסו שוב'; }
      busy = false;
    };

    try {
      if ('BarcodeDetector' in window) {
        const supported = await window.BarcodeDetector.getSupportedFormats().catch(() => []);
        const fmts = FORMATS.filter(f => supported.includes(f));
        if (fmts.length) {
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } }, audio: false });
          video.srcObject = stream; await video.play();
          const det = new window.BarcodeDetector({ formats: fmts });
          timer = setInterval(async () => {
            if (!open || video.readyState < 2) return;
            try { const r = await det.detect(video); if (r && r[0]) handle(r[0].rawValue); } catch (e) {}
          }, 220);
          return;
        }
      }
      // גיבוי: ספריית ZXing (נטענת רק כשצריך)
      await loadScript('assets/vendor/zxing.min.js');
      if (!open) return;
      const hints = new Map();
      hints.set(ZXing.DecodeHintType.POSSIBLE_FORMATS, [ZXing.BarcodeFormat.EAN_13, ZXing.BarcodeFormat.EAN_8,
        ZXing.BarcodeFormat.UPC_A, ZXing.BarcodeFormat.UPC_E, ZXing.BarcodeFormat.CODE_128, ZXing.BarcodeFormat.CODE_39, ZXing.BarcodeFormat.ITF]);
      zxReader = new ZXing.BrowserMultiFormatReader(hints, 250);
      await zxReader.decodeFromConstraints({ video: { facingMode: 'environment' } }, video, (r) => { if (r) handle(r.getText()); });
      stream = video.srcObject;
    } catch (e) {
      console.error(e);
      result.textContent = e && e.name === 'NotAllowedError'
        ? 'אין הרשאה למצלמה. אפשר לאשר בהגדרות הטלפון ולנסות שוב'
        : 'לא הצלחנו לפתוח את המצלמה';
    }
  }

  window.Scanner = { scan, stop };
})();
