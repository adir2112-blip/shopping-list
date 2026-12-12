// Service worker: האפליקציה נפתחת גם בלי רשת (מעטפת האפליקציה מהמטמון),
// והנתונים עצמם תמיד נטענים מהשרת. אסטרטגיה: רשת קודם, מטמון כגיבוי.
const CACHE = 'shopping-list-v2-1';
const SHELL = [
  './', 'index.html', 'login.html', 'edit.html', 'history.html', 'settings.html', 'privacy.html',
  'manifest.json', 'assets/style.css', 'assets/supabase-client.js', 'assets/workspaces.js',
  'assets/install-prompt.js', 'assets/shop.js', 'assets/edit.js', 'assets/history.js',
  'assets/login.js', 'assets/settings.js', 'assets/starter-data.js', 'assets/vendor/supabase.js', 'assets/icon-192.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // רק קבצי האפליקציה עצמה; קריאות ל-Supabase ולשרתים אחרים לא עוברות דרך המטמון
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
