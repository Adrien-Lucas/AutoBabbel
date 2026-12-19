/** Minimal async key-value store. Values must be structured-cloneable. */
export interface Store {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  delete(key: string): Promise<void>;
  keys(prefix?: string): Promise<string[]>;
  clear(): Promise<void>;
}

export class MemoryStore implements Store {
  private data = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    const value = this.data.get(key);
    return value === undefined ? undefined : (structuredClone(value) as T);
  }
  async set<T>(key: string, value: T): Promise<void> {
    this.data.set(key, structuredClone(value));
  }
  async delete(key: string): Promise<void> {
    this.data.delete(key);
  }
  async keys(prefix = ''): Promise<string[]> {
    return [...this.data.keys()].filter((k) => k.startsWith(prefix)).sort();
  }
  async clear(): Promise<void> {
    this.data.clear();
  }
}

const STORE_NAME = 'kv';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** All app data lives in one IndexedDB object store on the device. */
export class IdbStore implements Store {
  private db: Promise<IDBDatabase> | undefined;

  constructor(private readonly name = 'autobabbel') {}

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(this.name, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return this.db;
  }

  private async tx(mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.open()).transaction(STORE_NAME, mode).objectStore(STORE_NAME);
  }

  async get<T>(key: string): Promise<T | undefined> {
    return request((await this.tx('readonly')).get(key)) as Promise<T | undefined>;
  }
  async set<T>(key: string, value: T): Promise<void> {
    await request((await this.tx('readwrite')).put(value, key));
  }
  async delete(key: string): Promise<void> {
    await request((await this.tx('readwrite')).delete(key));
  }
  async keys(prefix = ''): Promise<string[]> {
    const range = prefix ? IDBKeyRange.bound(prefix, `${prefix}\uffff`) : undefined;
    const keys = await request((await this.tx('readonly')).getAllKeys(range));
    return keys.map(String);
  }
  async clear(): Promise<void> {
    await request((await this.tx('readwrite')).clear());
  }
}
