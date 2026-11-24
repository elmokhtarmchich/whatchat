const CACHE_NAME = 'watsapgo-v2';
const APP_SHELL = [
  './index.html',
  './index.js',
  './styles.css',
  './topnav.css',
  './intlTelInput.css',
  './vendor/intl-tel-input/17.0.8/intlTelInput.min.js',
  './vendor/intl-tel-input/17.0.8/utils.js',
  './manifest.webmanifest',
  './favicon/favicon.ico',
  './favicon/favicon.svg',
  './favicon/apple-touch-icon.png',
  './favicon/favicon-96x96.png',
  './favicon/web-app-manifest-192x192.png',
  './favicon/web-app-manifest-512x512.png',
  './icon/contact.svg',
  './icon/bell.svg',
  './icon/app.svg',
  './icon/home.svg',
  './icon/paste.svg',
  './icon/check.svg',
  './icon/cut.svg',
  './icon/openchaticon.svg',
  './images/WhatsApp.png',
  './images/logohead.png',
  './images/icons-192.png',
  './images/icons-512.png',
];

const EXTERNAL_DOMAINS = [
  'api.whatsapp.com',
  'ipinfo.io',
  'www.googletagmanager.com',
  'www.google-analytics.com',
];

function isExternalRequest(url) {
  try {
    const hostname = new URL(url).hostname;
    return EXTERNAL_DOMAINS.some(domain => hostname === domain || hostname.endsWith('.' + domain));
  } catch {
    return false;
  }
}

function isNavigationRequest(request) {
  return request.mode === 'navigate' ||
    (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        );
      })
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = request.url;

  if (isExternalRequest(url)) {
    return;
  }

  if (!isNavigationRequest(request) && request.method !== 'GET') {
    return;
  }

  if (isNavigationRequest(request)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const responseToCache = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseToCache));
          }
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request).then((networkResponse) => {
        if (networkResponse.ok) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, responseToCache));
        }
        return networkResponse;
      }).catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});