import type { ConversionItem } from '../types/converter';

const DB_NAME = 'crisolmd-session-v2';
const DB_VERSION = 1;
const STORE_BUFFERS = 'buffers';
const STORE_ITEMS = 'items';

interface StoredItemRecord {
  id: string;
  order: number;
  item: Omit<ConversionItem, 'buffer'>;
}

function openSessionDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_BUFFERS)) {
          db.createObjectStore(STORE_BUFFERS);
        }
        if (!db.objectStoreNames.contains(STORE_ITEMS)) {
          db.createObjectStore(STORE_ITEMS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

const MAX_IDB_BUFFER_BYTES = 20 * 1024 * 1024; // 20 MB per cached source buffer

export async function saveSourceBuffer(id: string, buffer: ArrayBuffer): Promise<boolean> {
  if (buffer.byteLength > MAX_IDB_BUFFER_BYTES) {
    return false;
  }
  const db = await openSessionDb();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_BUFFERS, 'readwrite');
      tx.objectStore(STORE_BUFFERS).put(buffer, id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function loadSourceBuffer(id: string): Promise<ArrayBuffer | null> {
  const db = await openSessionDb();
  if (!db) return null;
  return new Promise<ArrayBuffer | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_BUFFERS, 'readonly');
      const req = tx.objectStore(STORE_BUFFERS).get(id);
      req.onsuccess = () => resolve((req.result as ArrayBuffer | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function deleteSourceBuffer(id: string): Promise<void> {
  const db = await openSessionDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_BUFFERS, 'readwrite');
      tx.objectStore(STORE_BUFFERS).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function persistSessionItems(items: ConversionItem[]): Promise<void> {
  const db = await openSessionDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_ITEMS, 'readwrite');
      const store = tx.objectStore(STORE_ITEMS);
      store.clear();
      items.forEach((item, index) => {
        const { buffer: _dropBuffer, ...rest } = item;
        const snapshot: Omit<ConversionItem, 'buffer'> = {
          ...rest,
          status: rest.status === 'converting' ? 'pending' : rest.status,
          hasStoredBuffer: rest.hasStoredBuffer || Boolean(item.buffer),
        };
        const record: StoredItemRecord = {
          id: item.id,
          order: index,
          item: snapshot,
        };
        store.put(record);
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadSessionItems(): Promise<ConversionItem[]> {
  const db = await openSessionDb();
  if (!db) return [];
  return new Promise<ConversionItem[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_ITEMS, 'readonly');
      const req = tx.objectStore(STORE_ITEMS).getAll();
      req.onsuccess = () => {
        const records = (req.result as StoredItemRecord[] | undefined) ?? [];
        records.sort((a, b) => a.order - b.order);
        resolve(records.map((r) => r.item));
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function clearAllSessionStorage(): Promise<void> {
  const db = await openSessionDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction([STORE_BUFFERS, STORE_ITEMS], 'readwrite');
      tx.objectStore(STORE_BUFFERS).clear();
      tx.objectStore(STORE_ITEMS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
