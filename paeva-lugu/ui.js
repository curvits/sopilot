const WEEKDAYS = ['Pühapäev', 'Esmaspäev', 'Teisipäev', 'Kolmapäev', 'Neljapäev', 'Reede', 'Laupäev'];
const MONTHS = ['jaanuar', 'veebruar', 'märts', 'aprill', 'mai', 'juuni', 'juuli', 'august', 'september', 'oktoober', 'november', 'detsember'];


export const $ = id => document.getElementById(id);

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

// Kohalik kuupäev kujul AAAA-KK-PP. toISOString annaks õhtul vale päeva.
export function localDay(offset = 0, from = new Date()) {
  const d = new Date(from);
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
}

export function formatDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const year = y === new Date().getFullYear() ? '' : ` ${y}`;
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${d}. ${MONTHS[m - 1]}${year}`;
}

export function formatMonth(iso) {
  const month = MONTHS[Number(iso.slice(5, 7)) - 1];
  return `${month[0].toUpperCase()}${month.slice(1)} ${Number(iso.slice(0, 4))}`;
}

export function grow(area) {
  if (!area.value) area.style.height = '';
  else if (area.scrollHeight > area.clientHeight) area.style.height = `${area.scrollHeight + 2}px`;
}

export function openPicker(input) {
  input.addEventListener('click', () => { try { input.showPicker(); } catch { /* avaneb ise */ } });
}

export function note(node, message, isError = false) {
  node.textContent = message;
  node.classList.toggle('error', isError);
}

export function toggleButton(label, pressed, onclick) {
  const button = el('button', { type: 'button', textContent: label, onclick });
  button.setAttribute('aria-pressed', pressed);
  return button;
}

export function setStar(button, on) {
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l2.8 6 6.5.8-4.8 4.5 1.3 6.4L12 17.3l-5.8 3.2 1.3-6.4L2.7 9.600l6.500-.8z"/></svg>';
  button.setAttribute('aria-pressed', on);
  button.setAttribute('aria-label', 'Tärn');
}

// Küsib kinnitust. Annab valitud nupu järjekorranumbri või -1, kui aken suleti.
export function ask(message, ...labels) {
  const dialog = $('dialog');
  $('dialog-text').textContent = message;
  dialog.returnValue = '';
  $('dialog-buttons').replaceChildren(...labels.map((label, i) => el('button', {
    type: 'button', className: 'outline', textContent: label, onclick: () => dialog.close(String(i)),
  })));
  dialog.showModal();
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === '' ? -1 : Number(dialog.returnValue)), { once: true });
  });
}
