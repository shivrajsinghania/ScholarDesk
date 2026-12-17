const DB_NAME = "DigitalTechOfflineDB";
const DB_VERSION = 1;
const STORE_KV = "kv";
const STORE_QUEUE = "sync_queue";

let _dbPromise = null;
let _flushPromise = null;

function openOfflineDb() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_KV)) {
        db.createObjectStore(STORE_KV);
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: "qid", autoIncrement: true });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

export async function offlineCacheSet(key, value) {
  try {
    const db = await openOfflineDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, "readwrite");
      tx.objectStore(STORE_KV).put({ value, updated_at: Date.now() }, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {}
}

export async function offlineCacheGet(key) {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_KV, "readonly");
      const req = tx.objectStore(STORE_KV).get(key);
      req.onsuccess = () => resolve(req.result ? req.result.value : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function enqueueOfflineSync(item) {
  const db = await openOfflineDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).add({
      url: item.url,
      method: item.method || "POST",
      body: item.body || "{}",
      label: item.label || "Offline record",
      created_at: new Date().toISOString(),
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineSyncQueue() {
  try {
    const db = await openOfflineDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_QUEUE, "readonly");
      const req = tx.objectStore(STORE_QUEUE).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

async function removeQueueItem(qid) {
  const db = await openOfflineDb();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_QUEUE, "readwrite");
    tx.objectStore(STORE_QUEUE).delete(qid);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

export async function flushOfflineSyncQueue() {
  if (_flushPromise) return _flushPromise;
  _flushPromise = (async () => {
    const token = sessionStorage.getItem("dt_token") || "";
    if (!navigator.onLine || !token) {
      const pending = await listOfflineSyncQueue();
      return { synced: 0, remaining: pending.length };
    }
    const items = await listOfflineSyncQueue();
    if (!items.length) return { synced: 0, remaining: 0 };

    let synced = 0;
    for (const item of items) {
      try {
        const res = await fetch(item.url, {
          method: item.method || "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: item.body,
        });
        if (res.ok || res.status === 409) {
          await removeQueueItem(item.qid);
          synced += 1;
        } else if (res.status === 401) {
          break;
        }
      } catch {
        break;
      }
    }
    const remaining = (await listOfflineSyncQueue()).length;
    return { synced, remaining };
  })();
  try {
    return await _flushPromise;
  } finally {
    _flushPromise = null;
  }
}
