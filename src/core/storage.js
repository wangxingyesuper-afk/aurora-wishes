import { normalizeState } from './share.js';

const PREFS_KEY = 'aurora-wishes:preferences:v1';
const DB_NAME = 'aurora-wishes';
const DB_VERSION = 1;
const STORE = 'photos';

export function loadPrefs(storage = globalThis.localStorage) {
  try {
    const raw = storage?.getItem(PREFS_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : normalizeState({});
  } catch {
    return normalizeState({});
  }
}

export function savePrefs(state, storage = globalThis.localStorage) {
  try {
    storage?.setItem(PREFS_KEY, JSON.stringify(normalizeState(state)));
    return true;
  } catch {
    return false;
  }
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in globalThis)) {
      reject(new Error('IndexedDB 不可用'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('无法打开照片仓库'));
    request.onblocked = () => reject(new Error('照片仓库正被其他页面占用'));
  });
}

function watchTransaction(transaction) {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error || new Error('照片保存失败'));
    transaction.onabort = () => reject(transaction.error || new Error('照片保存被中断'));
  });
}

export async function loadPhotos() {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      request.onsuccess = () => {
        const items = Array.isArray(request.result) ? request.result : [];
        resolve(items.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)));
      };
      request.onerror = () => reject(request.error || new Error('读取照片失败'));
    });
  } finally {
    db.close();
  }
}

export async function addPhotos(photos) {
  if (!photos.length) return;
  const db = await openDb();
  try {
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    for (const photo of photos) store.put(photo);
    await watchTransaction(transaction);
  } finally {
    db.close();
  }
}

export async function removePhoto(id) {
  const db = await openDb();
  try {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).delete(id);
    await watchTransaction(transaction);
  } finally {
    db.close();
  }
}

export async function clearPhotos() {
  const db = await openDb();
  try {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).clear();
    await watchTransaction(transaction);
  } finally {
    db.close();
  }
}
