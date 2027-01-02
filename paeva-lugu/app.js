import { getDraft, setDraft, entriesOn, addEntry } from './db.js';
import { $, localDay, formatDay, grow, openPicker } from './ui.js';
import { showList, showEntry, showDevelop } from './stories.js';
import { showSettings, backupIsDue } from './settings.js';

const PROMPTS = [
  'Mis mind täna üllatas?',
  'Millal ma meelt muutsin?',
  'Mida keegi ütles, mis jäi kõlama?',
  'Millal tundsin midagi, mida ei oodanud?',
  'Millest sain täna aru?',
];
const text = $('text'), dateInput = $('date'), status = $('status');

let date, today, saving = false;

function say(message, isError = false) {
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function fail(err) {
  console.error(err);
  say('Salvestamine ei õnnestunud. Kopeeri tekst igaks juhuks ja proovi uuesti.', true);
}

async function showDay(day) {
  today = localDay();
  date = day && day < today ? day : today;
  dateInput.max = today;
  dateInput.value = date;
  $('date-text').textContent = formatDay(date);
  $('day-toggle').textContent = date === today ? 'Eile' : 'Täna';
  $('question').textContent = `Kui peaksin ${date === today ? 'tänasest' : 'sellest'} päevast rääkima ühe loo, siis milline see oleks?`;

  const shown = date;
  const entries = await entriesOn(shown);
  if (shown !== date) return;
  entries.sort((a, b) => a.created.localeCompare(b.created));
  $('day-entries').querySelector('ul').replaceChildren(...entries.map(e => {
    const li = document.createElement('li');
    li.textContent = e.text;
    return li;
  }));
  $('day-entries').hidden = !entries.length;
}

async function saveDraft() {
  const draft = { date, text: text.value };
  await setDraft(draft);
  if (!saving && draft.text === text.value) say(draft.text ? 'Mustand on alles' : '');
}

function changeDay(day) {
  showDay(day).catch(fail);
  if (text.value) saveDraft().catch(fail);
}

text.addEventListener('input', () => {
  grow(text);
  saveDraft().catch(fail);
});

openPicker(dateInput);
dateInput.addEventListener('change', () => changeDay(dateInput.value));
$('day-toggle').addEventListener('click', () => changeDay(date === localDay() ? localDay(-1) : localDay()));

$('help').addEventListener('click', () => {
  const others = PROMPTS.filter(p => p !== $('prompt').textContent);
  $('prompt').textContent = others[Math.floor(Math.random() * others.length)];
  $('prompt').hidden = false;
});

$('save').addEventListener('click', async () => {
  const value = text.value.trim();
  if (!value) return text.focus();
  if (saving) return;
  saving = true;
  text.readOnly = true;
  try {
    await addEntry(date, value);
    text.value = '';
    text.blur();
    grow(text);
    $('prompt').hidden = true;
    say('Kirjas.');
    navigator.storage?.persist?.().catch(() => {});
    await showDay(date);
    await showReminder();
  } catch (err) {
    fail(err);
  } finally {
    saving = false;
    text.readOnly = false;
  }
});

async function showReminder() {
  $('reminder').hidden = !await backupIsDue();
}

async function showToday() {
  if (!text.value) say('');
  await showDay(text.value ? date : undefined);
  await showReminder();
}

// Kui rakendus jäi eilsest avatuks ja midagi pole pooleli, avaneb uus päev.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && today !== localDay()) showToday().catch(fail);
});

async function loadDraft() {
  const draft = await getDraft();
  // Kui jõudsid juba kirjutama hakata, jääb alles see, mida parajasti kirjutad.
  if (!draft || text.value) return;
  text.value = draft.text;
  say('Mustand on alles');
  await showDay(draft.date);
  grow(text);
}

const VIEWS = {
  tana: showToday,
  lood: showList,
  lugu: showEntry,
  arenda: showDevelop,
  seaded: () => showSettings(loadDraft),
};
let current = 'tana', listScroll = 0;

async function route() {
  const [, name, id] = location.hash.split('/');
  const next = Object.hasOwn(VIEWS, name) ? name : 'tana';
  const from = current;
  if (from === 'lood') listScroll = scrollY;
  current = next;
  const hash = location.hash;
  const ok = await VIEWS[next](id);
  if (hash !== location.hash) return;
  // Kustutatud või tundmatu kirje aadressilt läheme tagasi nimekirja.
  if (ok === false) return location.replace('#/lood');
  for (const view of document.querySelectorAll('main')) view.hidden = view.id !== next;
  const tab = next === 'lugu' || next === 'arenda' ? 'lood' : next;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.hash === `#/${tab}`) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  for (const area of $(next).querySelectorAll('textarea')) grow(area);
  scrollTo(0, next === 'lood' && (from === 'lugu' || from === 'arenda') ? listScroll : 0);
}

history.scrollRestoration = 'manual';
addEventListener('hashchange', () => route().catch(fail));

async function start() {
  await route();
  await loadDraft();
}

start().catch(err => {
  console.error(err);
  say('Selles brauseris ei saa kirjeid salvestada. Proovi tavalist, mitte privaatset akent.', true);
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
