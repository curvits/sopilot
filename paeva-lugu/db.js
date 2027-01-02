// Kõik andmed elavad ainult selle seadme IndexedDB-s.
const NAME = 'paeva-lugu';
export const DEFAULT_TAGS = ['Töö', 'Pere', 'Meri', 'Mina'];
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

export const allEntries = () => run('entries', 'readonly', tx => tx.objectStore('entries').getAll());
export const getEntry = id => run('entries', 'readonly', tx => tx.objectStore('entries').get(id));
export const deleteEntry = id => run('entries', 'readwrite', tx => { tx.objectStore('entries').delete(id); });

// Muudab ainult antud välju. Loo arendamise vastused lisatakse olemasolevatele.
export const patchEntry = (id, { story, ...fields }) => run('entries', 'readwrite', tx => {
  const store = tx.objectStore('entries');
  const req = store.get(id);
  req.onsuccess = () => {
    const entry = req.result;
    if (!entry) return;
    store.put({ ...entry, ...fields, story: { ...entry.story, ...story }, updated: new Date().toISOString() });
  };
});

export const getTags = async () => (await run('meta', 'readonly', tx => tx.objectStore('meta').get('tags'))) ?? DEFAULT_TAGS;
export const setTags = tags => run('meta', 'readwrite', tx => tx.objectStore('meta').put(tags, 'tags'));

// Nimetab sildi ümber kõigis lugudes. Kui uut nime pole, eemaldab selle.
export const replaceTag = (tags, from, to) => run(['entries', 'meta'], 'readwrite', tx => {
  const swap = list => list.flatMap(t => t !== from ? [t] : to ? [to] : []);
  tx.objectStore('meta').put(swap(tags), 'tags');
  tx.objectStore('entries').openCursor().onsuccess = e => {
    const cursor = e.target.result;
    if (!cursor) return;
    if (cursor.value.tags.includes(from)) {
      cursor.update({ ...cursor.value, tags: swap(cursor.value.tags), updated: new Date().toISOString() });
    }
    cursor.continue();
  };
});

export const getLastBackup = () => run('meta', 'readonly', tx => tx.objectStore('meta').get('lastBackup'));
export const setLastBackup = iso => run('meta', 'readwrite', tx => tx.objectStore('meta').put(iso, 'lastBackup'));

// add, mitte put. Kui sama tunnusega kirje on juba olemas, katkeb kogu taastamine ja midagi ei muutu.
export const addRestored = (entries, tags, draft) => run(['entries', 'meta'], 'readwrite', tx => {
  for (const entry of entries) tx.objectStore('entries').add(entry);
  tx.objectStore('meta').put(tags, 'tags');
  if (draft) tx.objectStore('meta').put(draft, 'draft');
});
