const CACHE_NAME = 'watsapgo-v44';
const APP_SHELL = [
  '/',
  './index.html',
  './guide.html',
  './faq.html',
  './privacy.html',
  './contact.html',
  './support.html',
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
  './favicon/maskable-192x192.png',
  './favicon/maskable-512x512.png',
  './icon/contact.svg',
  './icon/bell.svg',
  './icon/app.svg',
  './icon/home.svg',
  './icon/paste.svg',
  './icon/check.svg',
  './icon/cut.svg',
  './icon/save.svg',
  './icon/openchaticon.svg',
  './icon/business.svg',
  './images/WhatsApp.png',
  './images/whatsapp-bg.png',
  './images/logohead.png',
  './assets/aistudio/qr_9B65kD7168Ke65Peuy6c002__1__69ee00c0.png',
];

const EXTERNAL_DOMAINS = [
  'api.whatsapp.com',
  'ipinfo.io',
  'buy.stripe.com',
  'js.stripe.com',
  'checkout.stripe.com',
  'fonts.googleapis.com',
  'fonts.gstatic.com',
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

function isSameOriginCacheable(url) {
  try {
    const parsed = new URL(url);
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      parsed.origin === self.location.origin;
  } catch {
    return false;
  }
}

function isNavigationRequest(request) {
  return request.mode === 'navigate' ||
    (request.method === 'GET' && request.headers.get('accept')?.includes('text/html'));
}

async function precacheResilient(cache, urls) {
  await Promise.allSettled(
    urls.map(async (assetUrl) => {
      try {
        const response = await fetch(assetUrl, { cache: 'reload' });
        if (response.ok) {
          await cache.put(assetUrl, response);
        }
      } catch {
        // Ignore individual asset failures so one missing optional file never blocks activation
      }
    })
  );
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => precacheResilient(cache, APP_SHELL))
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

  if (isExternalRequest(url) || !isSameOriginCacheable(url)) {
    return;
  }

  if (!isNavigationRequest(request) && request.method !== 'GET') {
    return;
  }

  if (isNavigationRequest(request)) {
    const parsedUrl = new URL(url);
    const hasSearchParams = parsedUrl.search.length > 0;
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok && !hasSearchParams) {
            const responseToCache = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, responseToCache));
          }
          return response;
        })
        .catch(async () => {
          return (
            (await caches.match(request)) ||
            (await caches.match('./index.html')) ||
            (await caches.match('/'))
          );
        })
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