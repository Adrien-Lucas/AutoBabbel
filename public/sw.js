// Offline support: the app shell is cached so past lessons stay readable
// without a connection. Only same-origin GET requests are handled; calls to
// the AI always go to the network.
const CACHE = 'autobabbel-v1';
// Pictures of words, kept so that reviews show them without a connection.
const PICTURES = 'autobabbel-pictures';
const PICTURE_HOSTS = /(^|\.)wikimedia\.org$|^static\.arasaac\.org$/;
const PICTURES_KEPT = 600;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const response = await fetch('./', { cache: 'no-cache' });
      const html = await response.clone().text();
      await cache.put('./', response);
      // Precache what the page needs to start, read from the built HTML.
      const assets = [...html.matchAll(/(?:src|href)="(\.\/[^"]+\.(?:js|css|svg|png|webmanifest))"/g)].map((m) => m[1]);
      await cache.addAll([...new Set(assets)]);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE && key !== PICTURES) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method === 'GET' && request.destination === 'image' && PICTURE_HOSTS.test(new URL(request.url).hostname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PICTURES);
        const cached = await cache.match(request.url);
        if (cached) return cached;
        try {
          // Asked for in a way that lets the answer be kept; a host that refuses it is fetched the plain way, unkept.
          const response = await fetch(request.url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
          if (response.ok) {
            await cache.put(request.url, response.clone());
            const keys = await cache.keys();
            for (const old of keys.slice(0, Math.max(0, keys.length - PICTURES_KEPT))) await cache.delete(old);
          }
          return response;
        } catch {
          return fetch(request);
        }
      })(),
    );
    return;
  }
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    // Network first so a new version is picked up; cached shell when offline.
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE);
        try {
          const response = await fetch(request);
          if (response.ok) await cache.put('./', response.clone());
          return response;
        } catch {
          return (await cache.match('./')) ?? Response.error();
        }
      })(),
    );
    return;
  }

  // Built assets have hashed names: serve from cache, refresh in the background.
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      // Hashed names identify the content, so request headers (Vary) are irrelevant.
      const cached = await cache.match(request, { ignoreVary: true });
      const network = fetch(request)
        .then((response) => {
          if (response.status === 200) void cache.put(request, response.clone());
          return response;
        })
        .catch(() => undefined);
      return cached ?? (await network) ?? Response.error();
    })(),
  );
});

// Lesson reminder. A push arrives at the hour chosen in the app; the reminder
// is shown only if it still makes sense on this device: reminders on, no
// lesson finished today, not a break day.
const pad = (n) => String(n).padStart(2, '0');
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function readStore(run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('autobabbel', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = run(open.result.transaction('kv', 'readonly').objectStore('kv'));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    };
  });
}

/** Why a reminder is not shown, or undefined when it should be. */
async function reminderSkipped(now) {
  const today = dayKey(now);
  const settings = (await readStore((s) => s.get('settings'))) ?? {};
  if (!settings.reminder?.enabled) return 'off';
  if ((settings.breakDays ?? []).includes(now.getDay())) return 'break';
  if ((settings.breaks ?? []).some((b) => b.from <= today && today <= b.to)) return 'break';
  // Lessons live in the space of the language being learned.
  const space = typeof settings.learning === 'string' ? `${settings.learning}/` : 'sv/';
  const lessons = await readStore((s) => s.getAll(IDBKeyRange.bound(`${space}lesson:${today}`, `${space}lesson:${today}\uffff`)));
  return lessons.some((l) => l.status === 'completed') ? 'done' : undefined;
}

/** Keeps the last pushes this device received, so a missing reminder can be explained. */
function logPush(entry) {
  return new Promise((resolve) => {
    const open = indexedDB.open('autobabbel', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => resolve();
    open.onsuccess = () => {
      const tx = open.result.transaction('kv', 'readwrite');
      const store = tx.objectStore('kv');
      const read = store.get('push-log');
      read.onsuccess = () => store.put([entry, ...(Array.isArray(read.result) ? read.result : [])].slice(0, 8), 'push-log');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    };
  });
}

async function reminderText(now) {
  const settings = (await readStore((s) => s.get('settings'))) ?? {};
  const space = typeof settings.learning === 'string' ? `${settings.learning}/` : 'sv/';
  const summary = (await readStore((s) => s.get(`${space}summary`))) ?? {};
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const streak = summary.streak;
  // Only the plain case is announced: a lesson yesterday, none yet today.
  return streak && streak.count > 0 && streak.lastDay === dayKey(yesterday)
    ? `Ta série de ${streak.count} jour${streak.count > 1 ? 's' : ''} t’attend : fais ta leçon du jour.`
    : 'Ta leçon du jour t’attend.';
}

self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let data = {};
      try {
        data = event.data?.json() ?? {};
      } catch {
        // An unreadable payload is treated as a plain reminder.
      }
      const now = new Date();
      let skipped;
      let body = 'Ta leçon du jour t’attend.';
      try {
        if (data.test) body = 'Test réussi : les rappels arrivent bien sur ce téléphone.';
        else {
          skipped = await reminderSkipped(now);
          if (!skipped) body = data.prepared ? 'Ta leçon du jour est prête.' : await reminderText(now);
        }
      } catch {
        // Storage unreadable: better a reminder too many than none.
      }
      const log = (outcome) => logPush({ at: now.toISOString(), outcome, test: data.test === true, prepared: data.prepared === true });
      if (skipped) return log(skipped);
      try {
        await self.registration.showNotification('C’est l’heure du suédois !', {
          body,
          icon: './icon-192.png',
          badge: './badge-96.png',
          tag: 'lesson-reminder',
          lang: 'fr',
        });
        await log('shown');
      } catch {
        // Permission was withdrawn since the reminder was set up.
        await log('refused');
      }
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (windows[0]) return windows[0].focus();
      return self.clients.openWindow('./');
    })(),
  );
});
