import type { StorageAPI } from './card-sdk';


const DB_NAME = 'VNES_CP_SAVES';
const STORE_NAME = 'saves';
const DB_VERSION = 1;


/** 可选原生桥接接口：PC(Electron/Tauri) 或 Android(Capacitor) 可注入本地文件实现 */
export interface NativeStorageBridge {
  save(gameId: string, key: string, jsonValue: string): Promise<void>;
  load(gameId: string, key: string): Promise<string | null>;
  remove(gameId: string, key: string): Promise<void>;
  keys(gameId: string): Promise<string[]>;
  clear(gameId: string): Promise<void>;
}


function openIndexedDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}


function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}


/** 创建按 manifest.id 隔离的跨端存档实例 */
export function createStorageAPI(
  gameId: string,
  nativeBridge?: NativeStorageBridge
): StorageAPI {
  if (nativeBridge) {
    return {
      async save<T = unknown>(key: string, data: T): Promise<void> {
        await nativeBridge.save(gameId, key, JSON.stringify(data));
      },
      async load<T = unknown>(key: string): Promise<T | null> {
        const raw = await nativeBridge.load(gameId, key);
        return raw === null ? null : (JSON.parse(raw) as T);
      },
      async remove(key: string): Promise<void> {
        await nativeBridge.remove(gameId, key);
      },
      async keys(): Promise<string[]> {
        return nativeBridge.keys(gameId);
      },
      async clear(): Promise<void> {
        await nativeBridge.clear(gameId);
      },
    };
  }


  const prefix = `${gameId}::`;


  return {
    async save<T = unknown>(key: string, data: T): Promise<void> {
      const db = await openIndexedDb();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      await idbRequest(tx.objectStore(STORE_NAME).put(data, `${prefix}${key}`));
    },


    async load<T = unknown>(key: string): Promise<T | null> {
      const db = await openIndexedDb();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const val = await idbRequest(tx.objectStore(STORE_NAME).get(`${prefix}${key}`));
      return val === undefined ? null : (val as T);
    },


    async remove(key: string): Promise<void> {
      const db = await openIndexedDb();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      await idbRequest(tx.objectStore(STORE_NAME).delete(`${prefix}${key}`));
    },


    async keys(): Promise<string[]> {
      const db = await openIndexedDb();
      const tx = db.transaction(STORE_NAME, 'readonly');
      const allKeys = await idbRequest(tx.objectStore(STORE_NAME).getAllKeys());
      return allKeys
        .map(String)
        .filter((k) => k.startsWith(prefix))
        .map((k) => k.slice(prefix.length));
    },


    async clear(): Promise<void> {
      const db = await openIndexedDb();
      const all = await this.keys();
      if (all.length === 0) return;
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const k of all) {
        store.delete(`${prefix}${k}`);
      }
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    },
  };
}