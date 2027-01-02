import { DEFAULT_TAGS, allEntries, getTags, setTags, replaceTag, getDraft, getLastBackup, setLastBackup, addRestored } from './db.js';
import { $, el, localDay, formatDay, note, ask } from './ui.js';
import { markdownFiles, zip, makeBackup, readBackup, compareBackup } from './files.js';

const DAYS_30 = 30 * 24 * 60 * 60 * 1000;
let tags = [], onRestored;

const stories = n => `${n} lugu`;

// Kui varukoopiat pole veel tehtud, loeme aega esimesest kirjest.
export async function backupIsDue() {
  const [last, entries] = await Promise.all([getLastBackup(), allEntries()]);
  if (!entries.length) return false;
  const since = last ?? entries.reduce((min, e) => e.created < min ? e.created : min, entries[0].created);
  return Date.now() - Date.parse(since) > DAYS_30;
}

export async function showSettings(restored) {
  onRestored = restored;
  tags = await getTags();
  paintTags();
  note($('tag-status'), '');
  note($('backup-status'), '');
  note($('export-status'), '');
  await paintLastBackup();
}

async function paintLastBackup() {
  const last = await getLastBackup();
  $('last-backup').textContent = last ? `Viimane varukoopia on tehtud ${formatDay(localDay(0, new Date(last))).toLowerCase()}.` : 'Varukoopiat pole veel tehtud.';
}

// Telefonis avab jagamismenüü, kust saab faili salvestada. Kui seda pole, laadib faili alla.
async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(blob);
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

function guarded(id, statusId, message, work) {
  $(id).addEventListener('click', async () => {
    try {
      await work();
    } catch (err) {
      console.error(err);
      note($(statusId), message, true);
    }
  });
}

guarded('backup', 'backup-status', 'Varukoopia tegemine ei õnnestunud. Proovi uuesti.', async () => {
  const [entries, list, draft] = await Promise.all([allEntries(), getTags(), getDraft()]);
  const blob = new Blob([makeBackup(entries, list, draft)], { type: 'application/json' });
  if (!await deliver(blob, `paeva-lugu-varukoopia-${localDay()}.json`)) return;
  await setLastBackup(new Date().toISOString());
  await paintLastBackup();
  note($('backup-status'), `Varukoopias on ${stories(entries.length)}. Hoia faili ka mujal kui selles telefonis.`);
});

guarded('export', 'export-status', 'Eksport ei õnnestunud. Proovi uuesti.', async () => {
  const entries = await allEntries();
  if (!entries.length) return note($('export-status'), 'Eksportida pole veel midagi.');
  await deliver(zip(markdownFiles(entries)), `paeva-lugu-${localDay()}.zip`);
});

$('restore').addEventListener('click', () => $('restore-file').click());
$('restore-file').addEventListener('change', async e => {
  const [file] = e.target.files;
  if (!file) return;
  let backup;
  try {
    backup = readBackup(await file.text());
  } catch (err) {
    console.warn(err);
    return note($('backup-status'), 'See fail ei ole Päeva loo varukoopia või on vigane. Midagi ei muudetud.', true);
  } finally {
    e.target.value = '';
  }
  try {
    await restore(backup);
  } catch (err) {
    console.error(err);
    note($('backup-status'), 'Taastamine ei õnnestunud. Midagi ei muudetud.', true);
  }
});

async function restore(backup) {
  const existing = await allEntries();
  const { fresh, different, same } = compareBackup(existing, backup.entries);
  let copies = [];
  if (different.length) {
    const choice = await ask(
      `Varukoopias on ${stories(different.length)}, mille siinne variant on teistsugune. Siinseid ma üle ei kirjuta. Kas lisan varukoopia variandid eraldi kirjetena juurde?`,
      'Jäta ainult siinsed', 'Lisa mõlemad', 'Katkesta');
    if (choice !== 0 && choice !== 1) return note($('backup-status'), 'Taastamine katkestati. Midagi ei muudetud.');
    if (choice === 1) copies = different.map(e => ({ ...e, id: crypto.randomUUID() }));
  }
  const draft = await getDraft() ? null : backup.draft;
  const current = await getTags();
  // Uues seadmes jäävad ainult varukoopia sildid, et kustutatud vaikimisi sildid tagasi ei tuleks.
  const isNew = !existing.length && current === DEFAULT_TAGS;
  tags = isNew ? backup.tags : [...new Set([...current, ...backup.tags])];
  await addRestored([...fresh, ...copies], tags, draft);
  paintTags();
  if (draft) await onRestored();
  const added = fresh.length + copies.length;
  note($('backup-status'), `Lisasin ${stories(added)}.${same ? ` Juba olemas oli ${stories(same)}.` : ''}`);
}

// Sildid

const clean = name => name.normalize('NFC').replace(/\s+/g, ' ').trim();
const taken = (name, except) => tags.some(t => t !== except && t.toLocaleLowerCase('et') === name.toLocaleLowerCase('et'));

function paintTags() {
  $('tag-list').replaceChildren(...tags.map(tag => {
    const input = el('input', { type: 'text', value: tag, maxLength: 40, autocomplete: 'off' });
    input.setAttribute('aria-label', `Silt ${tag}`);
    input.addEventListener('change', () => rename(tag, clean(input.value)));
    const remove = el('button', { type: 'button', className: 'quiet', textContent: 'Kustuta', onclick: () => removeTag(tag) });
    remove.setAttribute('aria-label', `Kustuta silt ${tag}`);
    return el('li', {}, input, remove);
  }));
}

async function changeTags(message, work) {
  try {
    await work();
    note($('tag-status'), message);
  } catch (err) {
    console.error(err);
    note($('tag-status'), 'Sildi salvestamine ei õnnestunud. Proovi uuesti.', true);
  }
  tags = await getTags();
  paintTags();
}

function rename(from, to) {
  if (to === from || !to) return paintTags();
  if (taken(to, from)) {
    paintTags();
    return note($('tag-status'), `Silt ${to} on juba olemas.`);
  }
  return changeTags('Salvestatud', () => replaceTag(tags, from, to));
}

async function removeTag(tag) {
  const used = (await allEntries()).filter(e => e.tags.includes(tag)).length;
  const where = used ? ` See kaob ka lugude juurest, kus seda kasutad (${used}). Lood ise jäävad alles.` : '';
  if (await ask(`Kas kustutan sildi ${tag}?${where}`, 'Jäta alles', 'Kustuta') !== 1) return;
  await changeTags('Silt on kustutatud', () => replaceTag(tags, tag));
}

async function addTag() {
  const name = clean($('new-tag').value);
  if (!name) return $('new-tag').focus();
  if (taken(name)) return note($('tag-status'), `Silt ${name} on juba olemas.`);
  await changeTags('Salvestatud', () => setTags([...tags, name]));
  $('new-tag').value = '';
}

$('add-tag').addEventListener('click', addTag);
$('new-tag').addEventListener('keydown', e => { if (e.key === 'Enter') addTag(); });
