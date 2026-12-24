/** Small things are read and written at once; big ones (backups) take their time. */
export const kv = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  /** False when the browser has no room or won't let us. */
  set(key: string, value: string): boolean {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  },
  del(key: string): void {
    try {
      localStorage.removeItem(key);
    } catch {
      /* nothing to remove */
    }
  },
  keys(): string[] {
    try {
      return Object.keys(localStorage);
    } catch {
      return [];
    }
  },
};

let db: Promise<IDBDatabase> | null = null;
function open(): Promise<IDBDatabase> {
  db ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open('badgr', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('big');
    r.onsuccess = () => {
      r.result.onclose = () => (db = null);
      ok(r.result);
    };
    r.onerror = () => no(r.error);
  }).catch((e) => {
    db = null;
    throw e;
  });
  return db;
}
async function run<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open();
  return new Promise((ok, no) => {
    const tx = d.transaction('big', mode);
    const r = f(tx.objectStore('big'));
    tx.oncomplete = () => ok(r.result);
    tx.onabort = tx.onerror = () => no(tx.error ?? r.error);
  });
}
export const big = {
  get: (key: string) => run<string | undefined>('readonly', (s) => s.get(key)).then((v) => v ?? null),
  set: (key: string, value: string) => run('readwrite', (s) => s.put(value, key)).then(() => undefined),
  del: (key: string) => run('readwrite', (s) => s.delete(key)).then(() => undefined),
};

/** Another tab wrote something. With no key: this one has been asleep and may have missed it. */
export function onOutside(f: (key: string | null, value: string | null) => void): void {
  addEventListener('storage', (e) => e.key && f(e.key, e.newValue));
  addEventListener('pageshow', (e) => e.persisted && f(null, null));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && f(null, null));
}

/** Whether the browser has promised not to throw this away when space runs low. Null when it won't say. */
export async function isKept(): Promise<boolean | null> {
  try {
    return (await navigator.storage?.persisted?.()) ?? null;
  } catch {
    return null;
  }
}
/** Ask it to. Firefox asks you in turn, so this waits to be pressed. */
export async function keepForever(): Promise<boolean | null> {
  try {
    return (await navigator.storage?.persist?.()) ?? null;
  } catch {
    return null;
  }
}
