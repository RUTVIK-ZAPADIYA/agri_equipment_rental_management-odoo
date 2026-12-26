// Everything the operator portal keeps on the phone: entries waiting to be sent, and the last known jobs.
const name = 'agridesk-operator';
let opening;
function open() {
  opening ||= new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('outbox', {
        keyPath: 'seq',
        autoIncrement: true,
      });
      request.result.createObjectStore('cache');
    };
    request.onsuccess = () => {
      const db = request.result;
      const forget = () => (opening = null);
      db.onclose = forget;
      db.onversionchange = () => {
        db.close();
        forget();
      };
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  }).catch((error) => {
    opening = null;
    throw error;
  });
  return opening;
}
async function run(store, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode, { durability: 'strict' });
    const request = work(tx.objectStore(store));
    // Resolved only once the data is really on disk, never merely requested.
    tx.oncomplete = () => resolve(request.result);
    tx.onabort = tx.onerror = () => reject(tx.error || request.error);
  });
}
export const outboxStore = {
  list: () => run('outbox', 'readonly', (s) => s.getAll()),
  get: (seq) => run('outbox', 'readonly', (s) => s.get(seq)),
  add: (entry) => run('outbox', 'readwrite', (s) => s.add(entry)),
  put: (entry) => run('outbox', 'readwrite', (s) => s.put(entry)),
  remove: (seq) => run('outbox', 'readwrite', (s) => s.delete(seq)),
};
export const cache = {
  get: (key) => run('cache', 'readonly', (s) => s.get(key)),
  set: (key, value) => run('cache', 'readwrite', (s) => s.put(value, key)),
  clear: () => run('cache', 'readwrite', (s) => s.clear()),
};
