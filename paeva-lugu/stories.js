import { allEntries, getEntry, patchEntry, deleteEntry, getTags } from './db.js';
import { $, el, localDay, formatDay, formatMonth, grow, openPicker, note, toggleButton, setStar, ask } from './ui.js';
import { STORY } from './files.js';

const SAVE_FAILED = 'Salvestamine ei õnnestunud. Kopeeri tekst igaks juhuks ja proovi uuesti.';
const filter = { star: false, tag: null };
let entries = [], tags = [], entry;

const fold = s => s.normalize('NFC').toLocaleLowerCase('et');

// Nimekiri

export async function showList() {
  [entries, tags] = await Promise.all([allEntries(), getTags()]);
  entries.sort((a, b) => b.date.localeCompare(a.date) || b.created.localeCompare(a.created));
  if (!tags.includes(filter.tag)) filter.tag = null;
  render();
}

function render() {
  const redraw = change => () => { Object.assign(filter, change); render(); };
  $('filters').replaceChildren(
    toggleButton('Tärniga', filter.star, redraw({ star: !filter.star })),
    ...tags.map(t => toggleButton(t, filter.tag === t, redraw({ tag: filter.tag === t ? null : t }))),
  );

  const query = fold($('search').value.trim());
  const found = entries.filter(e => (!filter.star || e.star)
    && (!filter.tag || e.tags.includes(filter.tag))
    && fold(e.text).includes(query));

  const months = groupByMonth(found);
  $('list').replaceChildren(...[...months.values()].map(group =>
    el('section', {}, el('h2', { textContent: formatMonth(group[0].date) }), ...group.map(row))));
  $('empty').hidden = found.length > 0;
  $('empty').textContent = entries.length ? 'Selliseid lugusid ei leidnud.' : 'Siia kogunevad sinu lood. Esimese saad kirja panna vaates Täna.';
}

function groupByMonth(list) {
  const months = new Map();
  for (const e of list) {
    const key = e.date.slice(0, 7);
    if (!months.has(key)) months.set(key, []);
    months.get(key).push(e);
  }
  return months;
}

function row(e) {
  const star = el('button', { type: 'button', className: 'star' });
  setStar(star, e.star);
  star.onclick = async () => {
    try {
      await patchEntry(e.id, { star: !e.star });
      e.star = !e.star;
      render();
    } catch (err) {
      console.error(err);
      await ask('Tärni salvestamine ei õnnestunud. Proovi uuesti.', 'Selge');
    }
  };
  const meta = [formatDay(e.date), ...e.tags].join(' · ');
  const node = el('article', { className: 'entry' },
    el('a', { className: 'open', href: `#/lugu/${e.id}` },
      el('p', { className: 'soft', textContent: meta }),
      el('p', { className: 'text', textContent: e.text })),
    star);
  if (e.star) node.append(el('a', { className: 'develop', href: `#/arenda/${e.id}`, textContent: 'Arenda lugu' }));
  return node;
}

$('search').addEventListener('input', render);

// Kirje muutmine. Kõik muudatused salvestuvad kohe.

async function save(fields, status) {
  try {
    await patchEntry(entry.id, fields);
    note(status, 'Salvestatud');
  } catch (err) {
    console.error(err);
    note(status, SAVE_FAILED, true);
  }
}

function paintEntry() {
  $('edit-date').max = localDay();
  $('edit-date').value = entry.date;
  $('edit-date-text').textContent = formatDay(entry.date);
  setStar($('edit-star'), entry.star);
  $('develop').hidden = !entry.star;
  $('develop').href = `#/arenda/${entry.id}`;
  $('edit-tags').replaceChildren(...tags.map(t => toggleButton(t, entry.tags.includes(t), () => {
    entry.tags = entry.tags.includes(t) ? entry.tags.filter(x => x !== t) : [...entry.tags, t];
    paintEntry();
    save({ tags: entry.tags }, $('edit-status'));
  })));
}

export async function showEntry(id) {
  const [found, list] = await Promise.all([getEntry(id ?? ''), getTags()]);
  if (!found) return false;
  entry = found;
  tags = list;
  $('edit-text').style.height = '';
  $('edit-text').value = entry.text;
  note($('edit-status'), '');
  paintEntry();
}

$('edit-text').addEventListener('input', e => {
  grow(e.target);
  if (!e.target.value.trim()) return note($('edit-status'), 'Tühja lugu ei salvestata. Alles on eelmine tekst.');
  save({ text: e.target.value }, $('edit-status'));
});

openPicker($('edit-date'));
$('edit-date').addEventListener('change', e => {
  if (e.target.value && e.target.value <= localDay()) {
    entry.date = e.target.value;
    save({ date: entry.date }, $('edit-status'));
  }
  paintEntry();
});

$('edit-star').addEventListener('click', () => {
  entry.star = !entry.star;
  paintEntry();
  save({ star: entry.star }, $('edit-status'));
});

$('delete').addEventListener('click', async () => {
  const { id } = entry;
  if (await ask('Kas kustutan selle loo? Seda ei saa tagasi võtta.', 'Jäta alles', 'Kustuta') !== 1) return;
  try {
    await deleteEntry(id);
    location.replace('#/lood');
  } catch (err) {
    console.error(err);
    note($('edit-status'), 'Kustutamine ei õnnestunud. Proovi uuesti.', true);
  }
});

// Loo arendamine

for (const [key, question] of Object.entries(STORY)) {
  const area = el('textarea', { id: `story-${key}`, rows: 2, lang: 'et', autocapitalize: 'sentences', spellcheck: true });
  area.addEventListener('input', () => {
    grow(area);
    // Teade on alati selle välja all, mida parajasti täidetakse.
    if (area.nextElementSibling !== $('develop-status')) area.after($('develop-status'));
    save({ story: { [key]: area.value } }, $('develop-status'));
  });
  $('story-fields').append(el('label', { htmlFor: area.id, textContent: question }), area);
}

export async function showDevelop(id) {
  const found = await getEntry(id ?? '');
  if (!found) return false;
  entry = found;
  $('develop-back').href = `#/lugu/${entry.id}`;
  $('develop-date').textContent = formatDay(entry.date);
  $('develop-text').textContent = entry.text;
  for (const key of Object.keys(STORY)) {
    $(`story-${key}`).style.height = '';
    $(`story-${key}`).value = entry.story[key] ?? '';
  }
  note($('develop-status'), '');
}
