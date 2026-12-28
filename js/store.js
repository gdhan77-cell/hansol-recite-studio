/** 저장소 래퍼: localStorage(글과 설정), IndexedDB(소리·사진·완성 작품) */
export const KEYS = { font: 'hrs.fontSize', studio: 'hrs.studio', dicasi: 'hrs.dicasi', checks: 'hrs.checks', ai: 'hrs.ai' };

export const local = {
  raw(key) { try { return localStorage.getItem(key); } catch { return null; } },
  get(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; } },
  remove(key) { try { localStorage.removeItem(key); } catch { /* 저장소가 막힌 브라우저 */ } },
};

const STORES = ['videos', 'dicasi', 'assets'];
let opening = null;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('hansol-recite-studio', 1);
    req.onupgradeneeded = () => STORES.forEach((s) => { if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' }); });
    req.onsuccess = () => { req.result.onversionchange = () => { req.result.close(); opening = null; }; resolve(req.result); };
    req.onerror = () => { opening = null; reject(req.error); };
  });
  return opening;
}

async function run(store, mode, action) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('저장이 중단되었어요.'));
  });
}

export const db = {
  put: (store, item) => run(store, 'readwrite', (s) => s.put(item)),
  get: (store, id) => run(store, 'readonly', (s) => s.get(id)),
  remove: (store, id) => run(store, 'readwrite', (s) => s.delete(id)),
  all: async (store) => (await run(store, 'readonly', (s) => s.getAll())).sort((a, b) => b.createdAt - a.createdAt),
};

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export const saveErrorText = (e) => (e?.name === 'QuotaExceededError'
  ? '기기의 저장 공간이 부족해요. 보관함에서 오래된 작품을 지운 뒤 다시 해 주세요.'
  : '보관함에 저장하지 못했어요. 비공개 창이라면 일반 창에서 열어 주세요.');
