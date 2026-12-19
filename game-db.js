// Browser-only IndexedDB store for My games ('stone-chess' is taken by the engine cache).
(function () {
  'use strict';
  const STORE = 'games';
  let dbp = null;

  const open = () => (dbp ||= new Promise((res, rej) => {
    const rq = indexedDB.open('stone-chess-games', 1);
    rq.onupgradeneeded = () => rq.result.createObjectStore(STORE, { keyPath: 'id' });
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  }));

  const tx = (mode, fn) => open().then((db) => new Promise((res, rej) => {
    const rq = fn(db.transaction(STORE, mode).objectStore(STORE));
    rq.onsuccess = () => res(rq.result);
    rq.onerror = () => rej(rq.error);
  }));

  window.GameDB = {
    save: (rec) => tx('readwrite', (st) => st.put(rec)),
    list: () => tx('readonly', (st) => st.getAll()).then((rows) => rows.sort((a, b) => b.savedAt - a.savedAt)),
    get: (id) => tx('readonly', (st) => st.get(id)),
    del: (id) => tx('readwrite', (st) => st.delete(id)),
  };
})();
