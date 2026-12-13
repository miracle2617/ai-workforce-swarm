/* ==========================================================================
   store.js — 공유 메모리(ReasoningBank) 영속 저장소
   IndexedDB 우선, 실패 시 localStorage 폴백. API 키는 여기에 저장하지 않는다.
   ========================================================================== */

const DB_NAME = 'ai-workforce-swarm';
const DB_VERSION = 1;
const LS_KEY = 'aws-fallback-v1';

let dbPromise = null;
let mode = 'idb';

function openDb() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('no-indexeddb'));
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('memories')) {
        const s = db.createObjectStore('memories', { keyPath: 'id' });
        s.createIndex('domain', 'domain', { unique: false });
        s.createIndex('kind', 'kind', { unique: false });
      }
      if (!db.objectStoreNames.contains('runs')) {
        db.createObjectStore('runs', { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains('prefs')) {
        db.createObjectStore('prefs', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('idb-open-failed'));
    req.onblocked = () => reject(new Error('idb-blocked'));
  }).catch(err => { mode = 'ls'; throw err; });
  return dbPromise;
}

function tx(store, mode2, fn) {
  return openDb().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(store, mode2);
    const s = t.objectStore(store);
    let out;
    try { out = fn(s); } catch (e) { reject(e); return; }
    t.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
    t.onerror = () => reject(t.error);
    t.onabort = () => reject(t.error || new Error('aborted'));
  }));
}

/* ------------------------------------------------------------- 폴백 */
function lsRead() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}'); } catch { return {}; }
}
function lsWrite(o) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(o)); } catch { /* quota */ }
}

/* ------------------------------------------------------------- API */
export const store = {
  get mode() { return mode; },

  async init() {
    try { await openDb(); mode = 'idb'; } catch { mode = 'ls'; }
    return mode;
  },

  async allMemories() {
    if (mode === 'ls') return lsRead().memories || [];
    try {
      return await tx('memories', 'readonly', s => s.getAll());
    } catch { mode = 'ls'; return lsRead().memories || []; }
  },

  async putMemories(list) {
    if (!list.length) return;
    if (mode === 'ls') {
      const db = lsRead();
      const map = new Map((db.memories || []).map(m => [m.id, m]));
      list.forEach(m => map.set(m.id, m));
      db.memories = [...map.values()];
      lsWrite(db);
      return;
    }
    try {
      await tx('memories', 'readwrite', s => list.forEach(m => s.put(m)));
    } catch { mode = 'ls'; await this.putMemories(list); }
  },

  async clearMemories() {
    if (mode === 'ls') { const d = lsRead(); d.memories = []; lsWrite(d); return; }
    try { await tx('memories', 'readwrite', s => s.clear()); } catch { mode = 'ls'; }
  },

  async allRuns() {
    if (mode === 'ls') return (lsRead().runs || []).sort((a, b) => b.createdAt - a.createdAt);
    try {
      const r = await tx('runs', 'readonly', s => s.getAll());
      return r.sort((a, b) => b.createdAt - a.createdAt);
    } catch { mode = 'ls'; return (lsRead().runs || []); }
  },

  async putRun(run) {
    if (mode === 'ls') { const d = lsRead(); d.runs = [run, ...(d.runs || []).filter(r => r.id !== run.id)].slice(0, 60); lsWrite(d); return; }
    try { await tx('runs', 'readwrite', s => s.put(run)); } catch { mode = 'ls'; await this.putRun(run); }
  },

  async clearRuns() {
    if (mode === 'ls') { const d = lsRead(); d.runs = []; lsWrite(d); return; }
    try { await tx('runs', 'readwrite', s => s.clear()); } catch { mode = 'ls'; }
  },

  async getPref(key, fallback) {
    if (mode === 'ls') { const v = (lsRead().prefs || {})[key]; return v === undefined ? fallback : v; }
    try {
      const row = await tx('prefs', 'readonly', s => s.get(key));
      return row ? row.value : fallback;
    } catch { mode = 'ls'; const v = (lsRead().prefs || {})[key]; return v === undefined ? fallback : v; }
  },

  async setPref(key, value) {
    if (mode === 'ls') { const d = lsRead(); d.prefs = Object.assign(d.prefs || {}, { [key]: value }); lsWrite(d); return; }
    try { await tx('prefs', 'readwrite', s => s.put({ key, value })); } catch { mode = 'ls'; await this.setPref(key, value); }
  },

  /* 전체 백업 (API 키는 포함되지 않는다) */
  async exportAll() {
    const memories = await this.allMemories();
    const runs = await this.allRuns();
    return {
      format: 'ai-workforce-swarm/memory',
      version: 1,
      exportedAt: new Date().toISOString(),
      memories,
      runs
    };
  },

  async importAll(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('형식이 올바르지 않습니다');
    const memories = Array.isArray(obj.memories) ? obj.memories.filter(m => m && m.id && m.text) : [];
    await this.putMemories(memories);
    return memories.length;
  }
};

/* --------------------------------------------------- API 키 (별도 보관) */
const KEY_SS = 'aws-live-key';
const KEY_LS = 'aws-live-key-persist';

export const keyVault = {
  get() {
    try {
      return sessionStorage.getItem(KEY_SS) || localStorage.getItem(KEY_LS) || '';
    } catch { return ''; }
  },
  set(key, remember) {
    try {
      if (remember) { localStorage.setItem(KEY_LS, key); sessionStorage.removeItem(KEY_SS); }
      else { sessionStorage.setItem(KEY_SS, key); localStorage.removeItem(KEY_LS); }
    } catch { /* ignore */ }
  },
  isPersisted() {
    try { return !!localStorage.getItem(KEY_LS); } catch { return false; }
  },
  clear() {
    try { sessionStorage.removeItem(KEY_SS); localStorage.removeItem(KEY_LS); } catch { /* ignore */ }
  }
};
