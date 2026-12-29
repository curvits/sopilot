import { getDraft, setDraft, entriesOn, addEntry } from './db.js';

const PROMPTS = [
  'Mis mind täna üllatas?',
  'Millal ma meelt muutsin?',
  'Mida keegi ütles, mis jäi kõlama?',
  'Millal tundsin midagi, mida ei oodanud?',
  'Millest sain täna aru?',
];
const WEEKDAYS = ['Pühapäev', 'Esmaspäev', 'Teisipäev', 'Kolmapäev', 'Neljapäev', 'Reede', 'Laupäev'];
const MONTHS = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];

const $ = id => document.getElementById(id);
const text = $('text'), dateInput = $('date'), status = $('status');

let date, today, saving = false;

// Kohalik kuupäev kujul AAAA-KK-PP. toISOString annaks õhtul vale päeva.
function localDay(offset = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

function formatDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const year = y === Number(today.slice(0, 4)) ? '' : ` ${y}`;
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${d}. ${MONTHS[m - 1]}${year}`;
}

function say(message, isError = false) {
  status.textContent = message;
  status.classList.toggle('error', isError);
}

function fail(err) {
  console.error(err);
  say('Salvestamine ei õnnestunud. Kopeeri tekst igaks juhuks ja proovi uuesti.', true);
}

function grow() {
  if (!text.value) text.style.height = '';
  else if (text.scrollHeight > text.clientHeight) text.style.height = `${text.scrollHeight + 2}px`;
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
  grow();
  saveDraft().catch(fail);
});

dateInput.addEventListener('click', () => { try { dateInput.showPicker(); } catch { /* avaneb ise */ } });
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
    grow();
    $('prompt').hidden = true;
    say('Kirjas.');
    navigator.storage?.persist?.().catch(() => {});
    await showDay(date);
  } catch (err) {
    fail(err);
  } finally {
    saving = false;
    text.readOnly = false;
  }
});

// Kui rakendus jäi eilsest avatuks ja midagi pole pooleli, avaneb uus päev.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || today === localDay()) return;
  if (!text.value) say('');
  showDay(text.value ? date : undefined).catch(fail);
});

async function start() {
  await showDay();
  const draft = await getDraft();
  // Kui jõudsid juba kirjutama hakata, jääb alles see, mida parajasti kirjutad.
  if (!draft || text.value) return;
  text.value = draft.text;
  grow();
  say('Mustand on alles');
  await showDay(draft.date);
}

start().catch(err => {
  console.error(err);
  say('Selles brauseris ei saa kirjeid salvestada. Proovi tavalist, mitte privaatset akent.', true);
});

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);
