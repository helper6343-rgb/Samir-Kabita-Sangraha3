// ================================================
// समीर साहित्य संग्रह — Service Worker (PWA)
// ================================================

const CACHE_NAME = 'samir-sahitya-v44';
const CACHE_URLS = [
  './',
  './index.html',
  './about.html',
  './css/style.css',
  './css/about.css',
  './css/print.css',
  './css/home-update.css',
  './js/app.js',
  './js/theme.js',
  './js/bookmark.js',
  './js/search.js',
  './js/share.js',
  './js/about.js',
  './js/home-update.js',
  './js/about-login.js',
  './js/admin-edit.js',
  './js/admin-newpost.js',
  './js/chat.js',
  './data/kavita.js',
  './data/about.js',
  './data/sameerai.js',
  './data/upcoming.json',
  './data/deleted.json',
  './js/sameerai.js',
  './icons/icon-192x192.png',
  './icons/icon-512x512.png',
  './icons/maskable-192x192.png',
  './icons/maskable-512x512.png',
  './covers/1776176711764.png',
  './covers/1776177925119.png',
  './covers/k007.png',
  './covers/khusi.png'
];

// ── Install: cache सबै files ──────────────────────
self.addEventListener('install', event => {
  console.log('[SW] Installing...');
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log('[SW] Caching app shell');
      // एउटा file नभए पनि install fail नहोस् भनेर एक-एक गरी cache गर्ने
      return Promise.allSettled(
        CACHE_URLS.map(url => cache.add(url).catch(err => console.warn('[SW] skip:', url, err)))
      );
    }).then(() => precacheData()).then(() => self.skipWaiting())
  );
});

// ── Offline सहायक: query (?t=..) हटाएको key, र नयाँ रचनाका फोटो पहिले नै cache गर्ने ──
function stripKey(url) {
  const u = new URL(url, self.location.href);
  return new Request(u.origin + u.pathname);
}
const DATA_FILES = ['./data/extra-posts.json', './data/book-covers.json', './data/upcoming.json', './data/kavita.js'];
async function precacheImagesFromText(text) {
  try {
    const cache = await caches.open(CACHE_NAME);
    const found = new Set(text.match(/covers\/[^"'\s\\)<>]+?\.(?:jpg|jpeg|png|webp)(?:\?[^"'\s\\)<>]*)?/gi) || []);
    await Promise.all([...found].map(async rel => {
      const url = new URL(rel.trim(), self.registration.scope).href;
      if (await cache.match(url)) return;
      try { await cache.add(url); } catch (e) {}
    }));
  } catch (e) {}
}
async function precacheData() {
  try {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(DATA_FILES.map(async f => {
      try {
        const r = await fetch(f, { cache: 'no-store' });
        if (r && r.status === 200) {
          await cache.put(stripKey(f), r.clone());
          await precacheImagesFromText(await r.text());
        }
      } catch (e) {}
    }));
  } catch (e) {}
}

// ── Activate: पुरानो cache हटाउने ─────────────────
self.addEventListener('activate', event => {
  console.log('[SW] Activating...');
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME)
          .map(key => {
            console.log('[SW] Deleting old cache:', key);
            return caches.delete(key);
          })
      )
    ).then(() => self.clients.claim())
  );
});

// ── Fetch ─────────────────────────────────────────
// HTML / JS / CSS / data: Network First (नयाँ परिवर्तन तुरुन्तै देखिन्छ, offline भए cache)
// फोटो, icon आदि: Cache First
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // बाहिरी requests (Google Fonts आदि) network बाट लिने
  if (!req.url.startsWith(self.location.origin)) {
    event.respondWith(fetch(req).catch(() => new Response('')));
    return;
  }

  const url = new URL(req.url);
  const isCode =
    req.destination === 'document' ||
    req.destination === 'script' ||
    req.destination === 'style' ||
    /\.(html|js|css|json)$/.test(url.pathname) ||
    url.pathname.endsWith('/');

  if (isCode) {
    const key = stripKey(req.url);
    event.respondWith(
      fetch(req).then(response => {
        if (response && response.status === 200) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(key, copy));
          if (/\/data\/(extra-posts|book-covers|upcoming)\.json$|\/data\/kavita\.js$/.test(url.pathname)) {
            const c2 = response.clone();
            event.waitUntil(c2.text().then(precacheImagesFromText));
          }
        }
        return response;
      }).catch(() =>
        caches.match(key).then(cached => cached || caches.match(req, { ignoreSearch: true })).then(cached =>
          cached || (req.destination === 'document' ? caches.match('./index.html') : undefined))
      )
    );
    return;
  }

  // Cache First (फोटो, icon)
  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(response => {
        if (!response || response.status !== 200 || response.type === 'opaque') return response;
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(req, copy));
        return response;
      }).catch(() =>
        caches.match(req, { ignoreSearch: true }).then(c => c || (req.destination === 'document' ? caches.match('./index.html') : undefined))
      );
    })
  );
});

// ── Push Notification: app बन्द भए पनि नयाँ सन्देश आयो भनेर देखाउने ──
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (e) {}
  const title = data.title || 'समीर साहित्य संग्रह';
  const body = data.body || 'नयाँ सन्देश आयो';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: './icons/icon-192x192.png',
      badge: './icons/icon-192x192.png',
      data: { threadId: data.threadId || null },
      vibrate: [120, 60, 120]
    })
  );
});

// Notification थिच्दा app खोल्ने/माथि ल्याउने
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
      for (const c of list) { if ('focus' in c) return c.focus(); }
      if (clients.openWindow) return clients.openWindow('./index.html');
    })
  );
});
