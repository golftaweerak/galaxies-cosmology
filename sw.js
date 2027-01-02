const CACHE_PREFIX = 'galaxies-cosmology-';
const CACHE_NAME = 'galaxies-cosmology-v5';

const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './styles/main.css',
  './assets/icon.svg',
  './js/core/physics-galaxies.js',
  './js/core/physics-hubble.js',
  './js/core/physics-cosmology.js',
  './js/core/scenarios.js',
  './js/core/missions.js',
  './js/render/astro-assets.js',
  './js/render/galaxy-model.js',
  './js/render/diagram-2d.js',
  './js/render/diorama-cosmology-3d.js',
  './js/render/mini-chart.js',
  './js/render/charts.js',
  './js/app.js',
  './share/aurora-shell.css',
  './share/aurora-sidebar.js',
  './share/physics-lab-shell.css',
  './share/physics-lab-shell.js',
  './share/physics-charts-core.js',
  './share/sims-catalog.js',
  './share/canvas-labels.js',
  './share/math-core.js',
  './share/tooltip.js',
  './share/sim-bridge.js',
  './share/sim-gamification.js',
  './share/vendor/three.module.min.js',
  './share/vendor/three.core.min.js',
  './share/realworld/diorama-core.js',
  './share/realworld/physics-lab-core.js',
  './share/realworld/physics-solvers.js',
  './share/realworld/tikz-diagram-core.js',
  './share/realworld/luminous-corona-kit.js',
  './share/realworld/trajectory-ribbons-3d.js',
  './share/realworld/astro-canvas-2d.js',
  './share/realworld/solar-system-atlas.js',
  './share/fonts/kanit-500-thai.woff2',
  './share/fonts/kanit-500-latin.woff2',
  './share/fonts/kanit-600-thai.woff2',
  './share/fonts/kanit-600-latin.woff2',
  './share/fonts/kanit-700-thai.woff2',
  './share/fonts/kanit-700-latin.woff2',
  './share/fonts/sarabun-400-thai.woff2',
  './share/fonts/sarabun-400-latin.woff2',
  './share/fonts/sarabun-500-thai.woff2',
  './share/fonts/sarabun-500-latin.woff2',
  './share/fonts/sarabun-600-thai.woff2',
  './share/fonts/sarabun-600-latin.woff2',
  './share/fonts/sarabun-700-thai.woff2',
  './share/fonts/sarabun-700-latin.woff2'
];

// Non-blocking warm-cached astronomical imagery (keeps install fast < 1.2s!)
const ASTRO_IMAGE_URLS = [
  './assets/astro/e0_m87.webp',
  './assets/astro/e4_m49.webp',
  './assets/astro/e7_m110.webp',
  './assets/astro/s0_ngc5866.webp',
  './assets/astro/sa_m104.webp',
  './assets/astro/sb_m31.webp',
  './assets/astro/sc_m101.webp',
  './assets/astro/sba_ngc4314.webp',
  './assets/astro/sbb_ngc1300.webp',
  './assets/astro/sbc_ngc1365.webp',
  './assets/astro/irr_lmc.webp',
  './assets/astro/milky_way_spitzer.webp',
  './assets/astro/dm_bullet.webp',
  './assets/astro/hubble_udf.webp',
  './assets/astro/cmb_planck.webp',
  './assets/astro/cmb_planck_eq.webp',
  './assets/astro/lensing_smacs.webp',
  './assets/astro/m51_whirlpool.webp',
  './share/assets/planets/earth_day.webp',
  './share/assets/planets/earth_night.webp'
];

function isCodeAsset(pathname) {
  return pathname.endsWith('/') || /\.(?:html|css|js|mjs|webmanifest)$/i.test(pathname);
}

function isCacheable(res) {
  return Boolean(res && res.status === 200 && (res.type === 'basic' || res.type === 'cors'));
}

function matchCurrentCache(req, opts) {
  return caches.open(CACHE_NAME).then((c) => c.match(req, opts));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await Promise.all(
        PRECACHE_URLS.map(async (u) => {
          const req = isCodeAsset(u) ? new Request(u, { cache: 'no-cache' }) : u;
          const res = await fetch(req);
          if (!isCacheable(res)) throw new Error(`Failed to precache ${u}: ${res ? res.status : 'no response'}`);
          await cache.put(u, res);
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
          .map((oldKey) => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
      .then(() => {
        // Non-blocking deferred background warm-cache so first load stays fast (< 1.2s!)
        setTimeout(() => {
          caches.open(CACHE_NAME).then((cache) => {
            Promise.allSettled(
              ASTRO_IMAGE_URLS.map((u) =>
                cache.match(u, { ignoreSearch: true }).then((hit) =>
                  hit ? null : fetch(u).then((res) => (isCacheable(res) ? cache.put(u, res) : null)).catch(() => null)
                )
              )
            );
          }).catch(() => {});
        }, 3500);
      })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (isCacheable(res)) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy)).catch(() => {}));
          }
          return res;
        })
        .catch(() =>
          matchCurrentCache(req, { ignoreSearch: true })
            .then((cached) => cached || matchCurrentCache('./index.html', { ignoreSearch: true }))
            .then((cached) => cached || Response.error())
        )
    );
    return;
  }

  if (isCodeAsset(url.pathname)) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (isCacheable(res)) {
            const copy = res.clone();
            event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(url.pathname, copy)).catch(() => {}));
          }
          return res;
        })
        .catch(() => matchCurrentCache(req, { ignoreSearch: true }).then((c) => c || Response.error()))
    );
    return;
  }

  event.respondWith(
    matchCurrentCache(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (isCacheable(res)) {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((c) => c.put(url.pathname, copy)).catch(() => {}));
        }
        return res;
      }).catch(() => Response.error());
    })
  );
});
