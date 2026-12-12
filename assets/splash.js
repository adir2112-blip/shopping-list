// ============================================
// מסך פתיחה מעוצב (פעם אחת בכל פתיחה של האפליקציה) + מעבר רך בין מסכים
// נטען בראש ה-body כדי להופיע לפני שהתוכן מצויר
// ============================================
(function () {
  var shown = false;
  try { shown = sessionStorage.getItem('splashShown') === '1'; } catch (e) {}
  if (shown) { document.documentElement.classList.add('page-enter'); return; }
  try { sessionStorage.setItem('splashShown', '1'); } catch (e) {}

  var el = document.createElement('div');
  el.className = 'splash';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    '<div class="splash-center">' +
      '<div class="splash-icon"><img src="assets/icon-192.png" alt=""></div>' +
      '<div class="splash-title">קנינו<span class="brand-plus">+</span></div>' +
      '<div class="splash-sub">קונים חכם יותר, ביחד</div>' +
      '<div class="splash-bar"><span></span></div>' +
    '</div>' +
    '<div class="splash-credit"><img src="assets/al-mark.png" alt=""><span>AL SYSTEMS</span></div>';
  document.body.appendChild(el);

  var start = Date.now();
  function hide() {
    var wait = Math.max(0, 1300 - (Date.now() - start));
    setTimeout(function () {
      el.classList.add('splash-out');
      setTimeout(function () { el.remove(); }, 450);
    }, wait);
  }
  if (document.readyState === 'complete') hide();
  else window.addEventListener('load', hide);
  setTimeout(hide, 3500); // ביטחון: לא נתקעים במסך פתיחה
})();
