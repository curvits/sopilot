// Ekspordi ja varukoopia failide sisu. Siin ei puututa andmebaasi ega lehte.

export const STORY = {
  start: 'Milline olin alguses?',
  event: 'Mis juhtus?',
  change: 'Milline oli muutuse hetk?',
  end: 'Milline olin lõpus?',
  use: 'Kus saaksin seda lugu kasutada?',
};

const byTime = (a, b) => a.date.localeCompare(b.date) || a.created.localeCompare(b.created);

// Markdown

// Obsidiani tags väljal ei tohi olla tühikuid ega enamikku kirjavahemärke.
const obsidianTag = t => t.normalize('NFC').trim().replace(/[^\p{L}\p{N}_/-]+/gu, '-');

function markdown(e) {
  const parts = [
    '---',
    `kuupäev: ${e.date}`,
    `sildid: ${JSON.stringify(e.tags)}`,
    `tags: ${JSON.stringify(e.tags.map(obsidianTag))}`,
    `tärn: ${e.star}`,
    '---',
    '',
    e.text.trim(),
  ];
  for (const [key, question] of Object.entries(STORY)) {
    const answer = e.story[key]?.trim();
    if (answer) parts.push('', `## ${question}`, '', answer);
  }
  return parts.join('\n') + '\n';
}

// Failinimes on kuupäev ja loo esimesed sõnad, ilma märkideta, mida Obsidian või Windows ei luba.
function baseName(e) {
  const clean = e.text.normalize('NFC').trim().split('\n')[0].replace(/[^\p{L}\p{N}\p{M} ,-]+/gu, ' ').replace(/-{2,}/g, ' ').replace(/\s+/g, ' ').trim();
  let title = '';
  for (const word of clean.split(' ')) {
    if (title && title.length + word.length >= 50) break;
    title += (title && ' ') + word.slice(0, 50);
  }
  return `${e.date} ${title.replace(/[ ,-]+$/, '')}`.trim();
}

export function markdownFiles(entries) {
  const used = new Set();
  return [...entries].sort(byTime).map(e => {
    const base = baseName(e);
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    used.add(name.toLowerCase());
    return { name: `${name}.md`, content: markdown(e) };
  });
}

// ZIP ilma tihendamiseta. Failinimed on UTF-8 kujul, et täpitähed säiliksid.

function crc32(bytes) {
  let crc = ~0;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
  }
  return ~crc >>> 0;
}

export function zip(files) {
  const utf8 = new TextEncoder();
  const now = new Date();
  const time = now.getHours() << 11 | now.getMinutes() << 5 | now.getSeconds() >> 1;
  const day = (now.getFullYear() - 1980) << 9 | (now.getMonth() + 1) << 5 | now.getDate();
  const record = fields => {
    const view = new DataView(new ArrayBuffer(fields.reduce((sum, [size]) => sum + size, 0)));
    let at = 0;
    for (const [size, value] of fields) {
      if (size === 2) view.setUint16(at, value, true); else view.setUint32(at, value, true);
      at += size;
    }
    return view.buffer;
  };

  const body = [], directory = [];
  let offset = 0, directorySize = 0;
  for (const { name, content } of files) {
    const nameBytes = utf8.encode(name), data = utf8.encode(content);
    const common = [[2, 20], [2, 0x0800], [2, 0], [2, time], [2, day], [4, crc32(data)], [4, data.length], [4, data.length], [2, nameBytes.length], [2, 0]];
    body.push(record([[4, 0x04034b50], ...common]), nameBytes, data);
    directory.push(record([[4, 0x02014b50], [2, 20], ...common, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]]), nameBytes);
    offset += 30 + nameBytes.length + data.length;
    directorySize += 46 + nameBytes.length;
  }
  const end = record([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, directorySize], [4, offset], [2, 0]]);
  return new Blob([...body, ...directory, end], { type: 'application/zip' });
}

// Varukoopia

export const makeBackup = (entries, tags, draft) => JSON.stringify({
  app: 'paeva-lugu', version: 1, created: new Date().toISOString(), tags, draft: draft ?? null, entries: [...entries].sort(byTime),
}, null, 2);

const isText = v => typeof v === 'string';
const isTexts = v => Array.isArray(v) && v.every(isText);
const isTime = v => isText(v) && !Number.isNaN(Date.parse(v));
const isDay = v => isText(v) && /^\d{4}-\d\d-\d\d$/.test(v) && isTime(v) && new Date(v).toISOString().startsWith(v);

// Loeb faili ja viskab vea, kui see pole terve Päeva loo varukoopia.
export function readBackup(json) {
  const data = JSON.parse(json);
  const isEntry = e => e && isText(e.id) && e.id && isDay(e.date) && isText(e.text) && typeof e.star === 'boolean'
    && isTexts(e.tags) && e.story && typeof e.story === 'object' && Object.values(e.story).every(isText)
    && isTime(e.created) && isTime(e.updated);
  if (data?.app !== 'paeva-lugu' || data.version !== 1 || !isTexts(data.tags)
    || !Array.isArray(data.entries) || !data.entries.every(isEntry)
    || new Set(data.entries.map(e => e.id)).size !== data.entries.length) {
    throw new Error('Tundmatu varukoopia');
  }
  const entries = data.entries.map(({ id, date, text, star, tags, story, created, updated }) => ({
    id, date, text, star, tags, created, updated,
    story: Object.fromEntries(Object.keys(STORY).filter(k => story[k]).map(k => [k, story[k]])),
  }));
  const draft = isText(data.draft?.text) && data.draft.text && isDay(data.draft.date)
    ? { date: data.draft.date, text: data.draft.text } : null;
  return { entries, tags: data.tags, draft };
}

const sameContent = e => JSON.stringify([e.date, e.text, e.star, [...e.tags].sort(), Object.keys(STORY).map(k => e.story[k] || '')]);

// Jagab varukoopia kirjed kolmeks. Uued, juba olemas ja need, mis on seadmes teistsugused.
export function compareBackup(existing, incoming) {
  const ids = new Set(existing.map(e => e.id));
  const contents = new Set(existing.map(sameContent));
  const fresh = [], different = [];
  let same = 0;
  for (const e of incoming) {
    if (!ids.has(e.id)) fresh.push(e);
    else if (contents.has(sameContent(e))) same++;
    else different.push(e);
  }
  return { fresh, different, same };
}
