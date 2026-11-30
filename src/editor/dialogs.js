// Диалоги редактора: доступные (ловушка фокуса, Esc, подписанные поля) и ничего не вставляют в DOM как HTML.
import { sanitizeCharterHtml } from '../data/sanitize.js';
import { CALLOUT_VARIANTS } from './schema/callout.js';
import {
  URL_ERROR, isSafeLinkUrl, isSafeMediaUrl, linkTargetFor, uploadImageFile, youtubeUrl,
} from './media.js';
import { insertBlock, textToHtml, updateNodeAt } from './insert.js';

let uid = 0;
const nextId = (prefix) => `${prefix}-${(uid += 1)}`;

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export const RANK_OPTIONS = [
  { value: '', label: 'Без цвета' },
  { value: 'rank-lrs', label: 'LRs' },
  { value: 'rank-jmrs', label: 'JMRs' },
  { value: 'rank-mrs', label: 'MRs' },
  { value: 'rank-jhrs', label: 'JHRs' },
  { value: 'rank-hrs', label: 'HRs' },
  { value: 'rank-prfs', label: 'PRFs' },
  { value: 'rank-ldrs', label: 'LDRs' },
];

export const CALLOUT_LABELS = { note: 'заметка', warning: 'предупреждение', danger: 'опасность' };

function button(label, className, type = 'button') {
  const el = document.createElement('button');
  el.type = type;
  el.className = className;
  el.textContent = label;
  return el;
}

/**
 * Модальный диалог. render(form, field) строит поля; onSubmit возвращает строку ошибки,
 * false (оставить открытым) или ничего (закрыть). onClose вызывается всегда.
 */
export function openDialog({
  title, submitLabel = 'Готово', submitClass = 'is-primary', cancelLabel = 'Отмена', render, onSubmit, extra = [], onClose,
  dismissible = true,
}) {
  const opener = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.className = 'editor-dialog-backdrop';
  const dialog = document.createElement('div');
  dialog.className = 'editor-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  const titleId = nextId('dlg-title');
  dialog.setAttribute('aria-labelledby', titleId);

  const heading = document.createElement('h2');
  heading.className = 'editor-dialog-title';
  heading.id = titleId;
  heading.textContent = title;

  const form = document.createElement('form');
  form.className = 'editor-dialog-form';
  form.noValidate = true;

  const error = document.createElement('p');
  error.className = 'editor-dialog-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const field = (options) => addField(form, options);
  render(form, field);

  const actions = document.createElement('div');
  actions.className = 'editor-dialog-actions';
  for (const item of extra) {
    const el = button(item.label, `editor-btn ${item.danger ? 'is-danger' : ''} ${item.className || ''}`.trim());
    el.addEventListener('click', () => {
      if (item.onClick(el) !== false) close();
    });
    actions.appendChild(el);
  }
  if (cancelLabel) {
    const cancel = button(cancelLabel, 'editor-btn');
    cancel.addEventListener('click', () => close());
    actions.append(cancel);
  }
  const submit = button(submitLabel, `editor-btn ${submitClass}`.trim(), 'submit');
  actions.append(submit);
  form.append(error, actions);
  dialog.append(heading, form);
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    backdrop.remove();
    document.removeEventListener('keydown', onKey, true);
    onClose?.();
    if (opener && opener.isConnected && !onClose) opener.focus?.();
  }

  function showError(message) {
    error.textContent = message;
    error.hidden = !message;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    showError('');
    submit.disabled = true;
    try {
      const result = await onSubmit?.(form);
      if (typeof result === 'string') showError(result);
      else if (result !== false) close();
    } catch (err) {
      showError(err?.message || 'Не получилось. Попробуйте ещё раз.');
    } finally {
      submit.disabled = false;
    }
  });

  function onKey(event) {
    // Диалог поверх диалога: клавиши обрабатывает только верхний.
    const open = document.querySelectorAll('.editor-dialog-backdrop');
    if (open[open.length - 1] !== backdrop) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (dismissible) close();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = Array.from(dialog.querySelectorAll(FOCUSABLE)).filter((el) => el.offsetParent !== null || el === document.activeElement);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (!dialog.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
  document.addEventListener('keydown', onKey, true);
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop && dismissible) close();
  });

  const firstInput = form.querySelector('input:not([type="file"]):not([type="checkbox"]), textarea, select') ?? submit;
  firstInput.focus();
  firstInput.select?.();
  return { close, showError, dialog, form };
}

/** Подписанное поле. Возвращает элемент ввода. */
function addField(form, { label, type = 'text', value = '', options = [], hint, rows = 3, accept, placeholder }) {
  const id = nextId('dlg-field');
  const wrap = document.createElement('div');
  wrap.className = `editor-field editor-field-${type}`;
  const lab = document.createElement('label');
  lab.className = 'editor-label';
  lab.htmlFor = id;
  lab.textContent = label;
  let control;
  if (type === 'textarea') {
    control = document.createElement('textarea');
    control.rows = rows;
    control.value = value;
  } else if (type === 'select') {
    control = document.createElement('select');
    for (const option of options) {
      const el = document.createElement('option');
      el.value = option.value;
      el.textContent = option.label;
      control.appendChild(el);
    }
    control.value = value;
  } else {
    control = document.createElement('input');
    control.type = type;
    if (type === 'checkbox') control.checked = Boolean(value);
    else if (type !== 'file') control.value = value;
    if (accept) control.accept = accept;
  }
  if (placeholder) control.placeholder = placeholder;
  control.id = id;
  control.className = 'editor-input';
  if (type === 'checkbox') wrap.append(control, lab);
  else wrap.append(lab, control);
  if (hint) {
    const hintEl = document.createElement('p');
    hintEl.className = 'editor-hint';
    hintEl.id = `${id}-hint`;
    hintEl.textContent = hint;
    control.setAttribute('aria-describedby', hintEl.id);
    wrap.appendChild(hintEl);
  }
  // Кнопки «Вставить» стоят после ошибки: новые поля идут перед ней.
  const before = form.querySelector('.editor-dialog-error');
  form.insertBefore(wrap, before);
  return control;
}

/** Подтверждение. */
export function confirmDialog({ title, text, confirmLabel = 'Да', danger = false }) {
  return new Promise((resolve) => {
    let answer = false;
    openDialog({
      title,
      submitLabel: confirmLabel,
      submitClass: danger ? 'is-danger is-solid' : 'is-primary',
      render: (form) => {
        const p = document.createElement('p');
        p.className = 'editor-dialog-text';
        p.textContent = text;
        form.appendChild(p);
      },
      onSubmit: () => { answer = true; },
      onClose: () => resolve(answer),
    });
  });
}

// ---- HTML-кусочки атомов ----

/** Очищенный HTML → разобранный инертный документ (DOMParser не грузит картинки и не запускает скрипты). */
function parseFragment(html) {
  return new window.DOMParser().parseFromString(`<body>${sanitizeCharterHtml(html ?? '')}</body>`, 'text/html').body;
}

const squash = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

/** Текст для textarea: `<br>` → перенос строки, лишние пробелы разметки убраны. */
export function htmlToText(html) {
  const body = parseFragment(html);
  body.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  return body.textContent.split('\n').map(squash).join('\n').trim();
}

/** Имя, должность, цвет и описание из HTML карточки (для правки). */
export function parseCardDetails(html) {
  const body = parseFragment(html);
  const strong = body.querySelector('strong');
  const name = squash(strong?.textContent);
  const rankEl = body.querySelector('[class*="rank-"]');
  const rank = RANK_OPTIONS.find((o) => o.value && rankEl?.classList.contains(o.value))?.value ?? '';
  const role = squash(rankEl?.textContent);
  strong?.remove();
  rankEl?.remove();
  return { name, role, rank, description: squash(body.textContent).replace(/^[-–—]\s*/, '') };
}

/** HTML карточки из полей. */
export function buildCardDetails({ name, role, rank, description }) {
  const box = document.createElement('div');
  if (name) {
    const strong = document.createElement('strong');
    strong.textContent = name;
    box.appendChild(strong);
  }
  if (role) {
    const line = document.createElement('span');
    const tag = document.createElement('span');
    if (rank) tag.className = rank;
    tag.textContent = role;
    line.appendChild(tag);
    box.appendChild(line);
  }
  if (description) {
    const line = document.createElement('span');
    line.innerHTML = textToHtml(description);
    box.appendChild(line);
  }
  return box.innerHTML;
}

// ---- Диалоги вставки и правки ----

/** Ссылка: на выделение, на ссылку под курсором или новая ссылка с текстом. */
export function linkDialog(editor) {
  const active = editor.isActive('link');
  const { empty } = editor.state.selection;
  const current = editor.getAttributes('link').href ?? '';
  let textInput = null;
  let hrefInput;
  openDialog({
    title: 'Ссылка',
    submitLabel: 'Готово',
    extra: active ? [{ label: 'Убрать ссылку', danger: true, onClick: () => { editor.chain().focus().extendMarkRange('link').unsetLink().run(); } }] : [],
    render: (form, field) => {
      if (empty && !active) textInput = field({ label: 'Текст ссылки', value: '' });
      hrefInput = field({
        label: 'Адрес',
        type: 'url',
        value: current,
        placeholder: 'https://… или #раздел',
        hint: 'Ссылки на другие сайты откроются в новой вкладке.',
      });
    },
    onSubmit: () => {
      const href = hrefInput.value.trim();
      if (!isSafeLinkUrl(href)) return URL_ERROR;
      const target = linkTargetFor(href);
      const attrs = { href, target, rel: target ? 'noopener noreferrer' : null };
      if (textInput) {
        const text = textInput.value.trim() || href;
        editor.chain().focus().insertContent({ type: 'text', text, marks: [{ type: 'link', attrs }] }).run();
      } else if (empty) {
        editor.chain().focus().extendMarkRange('link').setLink(attrs).run();
      } else {
        editor.chain().focus().setLink(attrs).run();
      }
      return undefined;
    },
    onClose: () => editor.commands.focus(),
  });
}

const WIDTH_OPTIONS = [
  { value: 'media-width-100', label: 'Во всю ширину (100 %)' },
  { value: 'media-width-75', label: '75 %' },
  { value: 'media-width-50', label: '50 %' },
];
const ALIGN_OPTIONS = [
  { value: 'media-align-center', label: 'По центру' },
  { value: 'media-align-left', label: 'Слева' },
  { value: 'media-align-right', label: 'Справа' },
];

function pickClass(className, options, fallback) {
  const classes = String(className ?? '').split(/\s+/);
  return options.find((o) => classes.includes(o.value))?.value ?? fallback;
}

/** Поле файла по-русски: кнопка «Выбрать файл…» и имя выбранного файла (системная надпись браузера скрыта). */
function fileField(field, label) {
  const file = field({ label, type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  file.classList.add('editor-file-input');
  const row = document.createElement('div');
  row.className = 'editor-file-row';
  const pick = document.createElement('label');
  pick.className = 'editor-btn is-compact editor-file-button';
  pick.htmlFor = file.id;
  pick.textContent = 'Выбрать файл…';
  pick.setAttribute('aria-hidden', 'true');
  const name = document.createElement('span');
  name.className = 'editor-file-name';
  name.textContent = 'Файл не выбран';
  row.append(pick, name);
  file.after(row);
  file.addEventListener('change', () => {
    name.textContent = file.files?.[0]?.name ?? 'Файл не выбран';
  });
  return file;
}

const PHOTO_HINT = 'Можно выбрать файл (он сожмётся и загрузится) или вставить ссылку.';
const UPLOADING_ERROR = 'Дождитесь окончания загрузки файла';

/** Поля «файл» + «ссылка»: файл сжимается, загружается и подставляет адрес в поле ссылки. */
function photoFields(field, store, { fileLabel, urlLabel, value }, status) {
  const file = fileField(field, fileLabel);
  const url = field({ label: urlLabel, type: 'url', value, placeholder: 'https://…', hint: PHOTO_HINT });
  const hintEl = url.closest('.editor-field').querySelector('.editor-hint');
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    status.showError('');
    status.uploading = true;
    url.disabled = true;
    hintEl.textContent = 'Загрузка файла…';
    try {
      url.value = await uploadImageFile(store, chosen);
    } catch (err) {
      status.showError(err?.message && /[а-я]/i.test(err.message) ? err.message : 'Не удалось загрузить файл. Проверьте вход и попробуйте ещё раз.');
    } finally {
      status.uploading = false;
      url.disabled = false;
      hintEl.textContent = PHOTO_HINT;
    }
  });
  return url;
}

/** Картинка: новая или правка существующей ({ node, pos }). */
export function imageDialog(editor, store, existing = null) {
  const attrs = existing?.node.attrs ?? {};
  let url;
  let alt;
  let width;
  let align;
  const status = { showError: () => {}, uploading: false };
  const dlg = openDialog({
    title: 'Картинка',
    submitLabel: existing ? 'Готово' : 'Вставить',
    extra: existing ? [{ label: 'Удалить', danger: true, onClick: () => { editor.chain().focus().setNodeSelection(existing.pos).deleteSelection().run(); } }] : [],
    render: (form, field) => {
      url = photoFields(field, store, { fileLabel: 'Файл с компьютера', urlLabel: 'Ссылка на картинку', value: attrs.src ?? '' }, status);
      alt = field({ label: 'Подпись для незрячих', value: attrs.alt ?? '' });
      width = field({ label: 'Ширина', type: 'select', options: WIDTH_OPTIONS, value: pickClass(attrs.class, WIDTH_OPTIONS, 'media-width-100') });
      align = field({ label: 'Выравнивание', type: 'select', options: ALIGN_OPTIONS, value: pickClass(attrs.class, ALIGN_OPTIONS, 'media-align-center') });
    },
    onSubmit: () => {
      if (status.uploading) return UPLOADING_ERROR;
      const src = url.value.trim();
      // Адрес, который уже стоял в картинке (например, `pfp/a.png`), не перепроверяем.
      if (!(existing && src === attrs.src) && !isSafeMediaUrl(src)) return URL_ERROR;
      const next = { src, alt: alt.value.trim() || null, class: `${width.value} ${align.value}` };
      if (existing) updateNodeAt(editor, existing.pos, next);
      else insertBlock(editor, { type: 'image', attrs: next });
      return undefined;
    },
    onClose: () => editor.commands.focus(),
  });
  status.showError = dlg.showError;
}

/** Видео YouTube по ссылке. */
export function youtubeDialog(editor) {
  let url;
  openDialog({
    title: 'Видео YouTube',
    submitLabel: 'Вставить',
    render: (form, field) => {
      url = field({ label: 'Ссылка на видео', type: 'url', placeholder: 'https://youtu.be/…', hint: 'Подходят ссылки youtube.com и youtu.be.' });
    },
    onSubmit: () => {
      const src = youtubeUrl(url.value);
      if (!src) return 'Это не похоже на ссылку на видео YouTube.';
      insertBlock(editor, { type: 'youtube', attrs: { src } });
      return undefined;
    },
    onClose: () => editor.commands.focus(),
  });
}

/** Подсказка при наведении: подпись + пояснение. Формат исходного HTML сохраняется, если текст не менялся. */
export function tooltipDialog(editor, existing = null) {
  const attrs = existing?.node.attrs ?? {};
  const { from, to, empty } = editor.state.selection;
  const selected = existing || empty ? '' : editor.state.doc.textBetween(from, to, ' ');
  const initialLabel = existing ? htmlToText(attrs.labelHtml) : selected;
  const initialBox = existing ? htmlToText(attrs.boxHtml) : '';
  let label;
  let box;
  let large;
  openDialog({
    title: 'Подсказка',
    submitLabel: existing ? 'Готово' : 'Вставить',
    extra: existing ? [{ label: 'Удалить', danger: true, onClick: () => { editor.chain().focus().setNodeSelection(existing.pos).deleteSelection().run(); } }] : [],
    render: (form, field) => {
      label = field({ label: 'Текст', value: initialLabel, hint: 'Видно в строке, пунктирное подчёркивание.' });
      box = field({ label: 'Пояснение', type: 'textarea', rows: 5, value: initialBox, hint: 'Появляется при наведении.' });
      large = field({ label: 'Широкое окно пояснения', type: 'checkbox', value: attrs.large });
    },
    onSubmit: () => {
      const labelText = label.value.trim();
      const boxText = box.value.trim();
      if (!labelText) return 'Введите текст подсказки.';
      if (!boxText) return 'Введите пояснение.';
      const next = {
        labelHtml: existing && labelText === initialLabel ? attrs.labelHtml : textToHtml(labelText),
        boxHtml: existing && boxText === initialBox ? attrs.boxHtml : textToHtml(boxText),
        large: large.checked,
      };
      if (existing) updateNodeAt(editor, existing.pos, next);
      else editor.chain().focus().insertContent({ type: 'tooltip', attrs: next }).run();
      return undefined;
    },
    onClose: () => editor.commands.focus(),
  });
}

/** Карточка руководства: фото, имя, должность с цветом ранга, описание. */
/** insertAt — позиция, куда вставить новую карточку (кнопка «+ Добавить в руководство»). */
export function cardDialog(editor, store, existing = null, { insertAt = null } = {}) {
  const attrs = existing?.node.attrs ?? {};
  const initial = existing ? parseCardDetails(attrs.detailsHtml) : { name: '', role: '', rank: '', description: '' };
  const fields = {};
  const status = { showError: () => {}, uploading: false };
  const dlg = openDialog({
    title: 'Карточка руководства',
    submitLabel: existing ? 'Готово' : 'Вставить',
    extra: existing ? [{ label: 'Удалить', danger: true, onClick: () => { editor.chain().focus().setNodeSelection(existing.pos).deleteSelection().run(); } }] : [],
    render: (form, field) => {
      fields.photo = photoFields(field, store, { fileLabel: 'Файл фото', urlLabel: 'Ссылка на фото', value: attrs.photoSrc ?? '' }, status);
      fields.name = field({ label: 'Имя', value: initial.name });
      fields.role = field({ label: 'Должность', value: initial.role });
      fields.rank = field({ label: 'Цвет должности', type: 'select', options: RANK_OPTIONS, value: initial.rank });
      fields.description = field({ label: 'Описание', type: 'textarea', rows: 4, value: initial.description });
    },
    onSubmit: () => {
      if (status.uploading) return UPLOADING_ERROR;
      const photoSrc = fields.photo.value.trim();
      if (photoSrc && !(existing && photoSrc === attrs.photoSrc) && !isSafeMediaUrl(photoSrc)) return URL_ERROR;
      const values = {
        name: fields.name.value.trim(),
        role: fields.role.value.trim(),
        rank: fields.rank.value,
        description: fields.description.value.trim(),
      };
      if (!values.name) return 'Введите имя.';
      const unchanged = existing && Object.keys(values).every((key) => values[key] === initial[key]);
      const next = {
        photoSrc: photoSrc || null,
        photoAlt: values.name,
        detailsHtml: unchanged ? attrs.detailsHtml : buildCardDetails(values),
      };
      if (existing) {
        updateNodeAt(editor, existing.pos, next);
      } else if (insertAt !== null) {
        editor.chain().focus().insertContentAt(insertAt, { type: 'leadershipCard', attrs: next }).run();
      } else if (editor.state.selection.node?.type.name === 'leadershipCard') {
        // Выбрана карточка — новая встаёт в ту же сетку следом.
        editor.chain().focus().insertContentAt(editor.state.selection.to, { type: 'leadershipCard', attrs: next }).run();
      } else {
        insertBlock(editor, { type: 'leadershipGrid', content: [{ type: 'leadershipCard', attrs: next }] });
      }
      return undefined;
    },
    onClose: () => editor.commands.focus(),
  });
  status.showError = dlg.showError;
}

/** Выноска: выделенные абзацы оборачиваются, иначе вставляется новая. */
export function insertCallout(editor, variant) {
  if (!CALLOUT_VARIANTS.includes(variant)) return false;
  if (editor.isActive('callout')) return editor.chain().focus().updateAttributes('callout', { variant }).run();
  if (!editor.state.selection.empty && editor.can().wrapIn('callout', { variant })) {
    return editor.chain().focus().wrapIn('callout', { variant }).run();
  }
  return insertBlock(editor, { type: 'callout', attrs: { variant }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Текст выноски' }] }] });
}
