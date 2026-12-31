const CACHE = 'autobabbel-v1';

/**
 * Keeps every code file of the running version on the device. The app loads
 * its screens as they are needed, and a new version put online removes the old
 * files: without this, a screen opened for the first time after an update of
 * the site could not be loaded any more.
 */
export async function keepVersion(entry: string): Promise<void> {
  if (!('caches' in window)) return;
  const response = await fetch('./assets.json', { cache: 'no-cache' });
  if (!response.ok) return;
  const files: unknown = await response.json();
  if (!Array.isArray(files) || !files.every((f): f is string => typeof f === 'string')) return;
  // The list must be this version's: a newer one is already online otherwise, and its files are not ours.
  if (!files.some((file) => entry.endsWith(`/${file}`))) return;
  const cache = await caches.open(CACHE);
  const wanted = new Set(files.map((file) => new URL(file, location.href).href));
  const held = (await cache.keys()).map((request) => request.url);
  for (const url of wanted) {
    if (held.includes(url)) continue;
    const got = await fetch(url).catch(() => undefined);
    if (got?.status === 200) await cache.put(url, got);
  }
  // Code files of earlier versions are of no use any more.
  const assets = new URL('assets/', location.href).href;
  for (const url of held) if (url.startsWith(assets) && /\.(js|css)$/.test(url) && !wanted.has(url)) await cache.delete(url);
}
