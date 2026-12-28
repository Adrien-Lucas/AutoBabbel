const LOCK = 'autobabbel-generation';

/** Runs one generation at a time across the app and its background copy. Without the browser's locks, just runs. */
export async function withGenerationLock<T>(work: () => Promise<T>, onBusy?: () => T): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return work();
  if (!onBusy) return locks.request(LOCK, work) as Promise<T>;
  return locks.request(LOCK, { ifAvailable: true }, (lock) => (lock ? work() : onBusy())) as Promise<T>;
}
