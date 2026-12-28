export interface Update {
  name: string;
  url: string;
}

/** Looks on the published site for a newer Android app than this one. Any failure means no update. */
export async function checkUpdate(site: string, current: number, get: typeof fetch = fetch): Promise<Update | undefined> {
  if (!site || !(current > 0)) return undefined;
  try {
    const response = await get(`${site}android/version.json`, { cache: 'no-store' });
    if (!response.ok) return undefined;
    const latest = (await response.json()) as { code?: unknown; name?: unknown };
    if (typeof latest.code !== 'number' || latest.code <= current) return undefined;
    return { name: typeof latest.name === 'string' ? latest.name : String(latest.code), url: `${site}android/autobabbel.apk` };
  } catch {
    return undefined;
  }
}
