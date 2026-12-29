// Kõik andmed elavad ainult selle seadme IndexedDB-s.
const NAME = 'paeva-lugu';
let opening;

function open() {
  opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore('entries', { keyPath: 'id' }).createIndex('date', 'date');
      db.createObjectStore('meta');
    };
    req.onsuccess = () => {
      const db = req.result;
      const forget = () => { opening = undefined; };
      db.onversionchange = () => { db.close(); forget(); };
      db.onclose = forget;
      resolve(db);
    };
    req.onerror = () => { opening = undefined; reject(req.error); };
  });
  return opening;
}

// Lubadus täitub alles siis, kui tehing on päriselt lõpetatud.
async function run(stores, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    const req = work(tx);
    tx.oncomplete = () => resolve(req?.result);
    tx.onabort = () => reject(tx.error);
  });
}

export const getDraft = () => run('meta', 'readonly', tx => tx.objectStore('meta').get('draft'));

export const setDraft = draft => run('meta', 'readwrite', tx => draft.text
  ? tx.objectStore('meta').put(draft, 'draft')
  : tx.objectStore('meta').delete('draft'));

export const entriesOn = date => run('entries', 'readonly',
  tx => tx.objectStore('entries').index('date').getAll(date));

// Kirje lisamine ja mustandi eemaldamine on üks tehing. Kas õnnestuvad mõlemad või mitte kumbki.
export function addEntry(date, text) {
  const now = new Date().toISOString();
  const entry = { id: crypto.randomUUID(), date, text, star: false, tags: [], story: {}, created: now, updated: now };
  return run(['entries', 'meta'], 'readwrite', tx => {
    tx.objectStore('entries').add(entry);
    tx.objectStore('meta').delete('draft');
  });
}
