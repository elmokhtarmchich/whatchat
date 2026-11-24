

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open('app-store').then((cache) => cache.addAll([

      './index.html',
      './styles.css',
      './topnav.css',
      './intlTelInput.css',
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
    ])),
  );
});

self.addEventListener('fetch', (e) => {
  e.respondWith(
    caches.match(e.request).then((response) => {
      if (response) {
        return response;
      }

      // Cache first for non-GET requests
      if (e.request.method !== 'GET') {
        return fetch(e.request).catch(() => new Response('Offline', { status: 503 }));
      }

      // Fetch and cache for GET requests
      return fetch(e.request).then((fetchResponse) => {
        if (fetchResponse.ok) {
          const responseToCache = fetchResponse.clone();
          caches.open('app-store').then((cache) => {
            cache.put(e.request, responseToCache);
          });
        }
        return fetchResponse;
      }).catch(() => {
        return new Response('Offline', { status: 503 });
      });
    }),
  );
});

