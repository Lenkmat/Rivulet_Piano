const DB_NAME = 'rivulet-piano-files';
const DB_VERSION = 1;
const STORE = 'files';
let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('IndexedDB open failed'));
  }).catch((error) => {
    dbPromise = null;
    throw error;
  });
  return dbPromise;
}

async function readRecord(key) {
  try {
    const db = await openDB();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const request = tx.objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function putStoredFile(key, file) {
  if (!file) return false;
  try {
    const blob = file instanceof Blob ? file : new Blob([file.data || file], { type: file.type || '' });
    const record = {
      key,
      name: file.name || `${key}.dat`,
      type: file.type || blob.type || '',
      lastModified: file.lastModified || Date.now(),
      blob
    };
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB write aborted'));
    });
    return true;
  } catch (error) {
    console.warn('无法持久化本地文件', error);
    return false;
  }
}

export async function getStoredFile(key) {
  try {
    const record = await readRecord(key);
    if (!record || !record.blob) return null;
    const blob = record.blob instanceof Blob ? record.blob : new Blob([record.blob], { type: record.type || '' });
    const name = record.name || `${key}.dat`;
    const options = { type: record.type || blob.type || '', lastModified: record.lastModified || Date.now() };
    try {
      return new File([blob], name, options);
    } catch {
      return { name, type: options.type, lastModified: options.lastModified, size: blob.size, arrayBuffer: () => blob.arrayBuffer(), text: () => blob.text(), blob };
    }
  } catch {
    return null;
  }
}

export async function deleteStoredFile(key) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB delete failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB delete aborted'));
    });
    return true;
  } catch {
    return false;
  }
}
