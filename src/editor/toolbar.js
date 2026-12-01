// Панель форматирования: толщина, начертание, цвета, размер, выравнивание, стили устава, списки, «+ Блок».
import { icon, setIcon } from './icons.js';
import { multiChain } from './multi-select.js';
import { closeColorPicker, openColorPicker } from './color-picker.js';
import {
  CALLOUT_LABELS, cardDialog, imageDialog, insertCallout, linkDialog, tooltipDialog, youtubeDialog,
} from './dialogs.js';
import { insertBlock } from './insert.js';

const WEIGHTS = [
  { value: '400', label: 'Обычный' },
  { value: '600', label: 'Полужирный' },
  { value: '700', label: 'Жирный' },
  { value: '800', label: 'Очень жирный' },
];

const SIZES = ['12px', '14px', '16px', '18px', '20px', '24px'];

const ALIGNS = [
  { value: 'left', label: 'По левому краю', icon: 'align-left' },
  { value: 'center', label: 'По центру', icon: 'align-center' },
  { value: 'right', label: 'По правому краю', icon: 'align-right' },
  { value: 'justify', label: 'По ширине', icon: 'align-justify' },
];

export const CHARTER_STYLES = [
  { cls: 'brand-green', label: 'Бирюза' },
  { cls: 'highlight-brand', label: 'Выделение: бирюза' },
  { cls: 'highlight-green', label: 'Выделение: зелёный' },
  { cls: 'highlight-orange', label: 'Выделение: оранжевый' },
  { cls: 'highlight-purple', label: 'Выделение: фиолетовый' },
  { cls: 'highlight-red', label: 'Выделение: красный' },
  { cls: 'rank-lrs', label: 'Ранг LRs' },
  { cls: 'rank-jmrs', label: 'Ранг JMRs' },
  { cls: 'rank-mrs', label: 'Ранг MRs' },
  { cls: 'rank-jhrs', label: 'Ранг JHRs' },
  { cls: 'rank-hrs', label: 'Ранг HRs' },
  { cls: 'rank-prfs', label: 'Ранг PRFs' },
  { cls: 'rank-ldrs', label: 'Ранг LDRs' },
  { cls: 'green-title', label: 'Зелёный заголовок' },
];

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** Кнопка панели: мышью не забирает фокус у листа (выделение остаётся видимым). */
function toolButton({ label, text, className = '', title, onClick }) {
  const button = el('button', `editor-tool ${className}`.trim());
  button.type = 'button';
  if (text instanceof Node) button.appendChild(text);
  else button.textContent = text ?? label;
  if (label && label !== button.textContent) button.setAttribute('aria-label', label);
  button.title = title ?? label;
  button.addEventListener('mousedown', (event) => event.preventDefault());
  button.addEventListener('click', onClick);
  return button;
}

let openMenu = null;

function closeMenus() {
  openMenu?.close();
}

/**
 * Кнопка с выпадающим меню (role=menu). items: [{ label, hint, swatch, onSelect, active(), separator }].
 */
function menuButton({ label, text, className = '', items, align = 'left' }) {
  const wrap = el('div', 'editor-menu');
  const button = toolButton({ label, text, className: `editor-menu-button ${className}`, onClick: () => toggle() });
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  const list = el('div', `editor-menu-list align-${align}`);
  list.setAttribute('role', 'menu');
  list.setAttribute('aria-label', label);
  list.hidden = true;
  wrap.append(button, list);

  function render() {
    list.replaceChildren();
    for (const item of items()) {
      if (item.separator) {
        const sep = el('div', 'editor-menu-sep', item.separator);
        sep.setAttribute('role', 'presentation');
        list.appendChild(sep);
        continue;
      }
      const entry = el('button', 'editor-menu-item');
      entry.type = 'button';
      entry.setAttribute('role', 'menuitem');
      entry.tabIndex = -1;
      if (item.sample) {
        // Образец — тот же класс, что на листе, на кусочке «бумаги».
        const paper = el('span', 'editor-sample');
        paper.setAttribute('aria-hidden', 'true');
        paper.appendChild(el('span', item.sample, 'Аа'));
        entry.appendChild(paper);
      } else if (item.icon) {
        entry.appendChild(icon(item.icon, 'editor-menu-icon'));
      } else if (item.swatch) {
        const sw = el('span', 'editor-swatch');
        sw.style.setProperty('--swatch', item.swatch);
        sw.setAttribute('aria-hidden', 'true');
        entry.appendChild(sw);
      }
      entry.appendChild(el('span', 'editor-menu-text', item.label));
      if (item.hint) entry.appendChild(el('span', 'editor-menu-hint', item.hint));
      if (item.active?.()) entry.classList.add('is-active');
      entry.addEventListener('mousedown', (event) => event.preventDefault());
      entry.addEventListener('click', () => {
        close();
        item.onSelect();
      });
      list.appendChild(entry);
    }
  }

  const entries = () => Array.from(list.querySelectorAll('[role="menuitem"]'));
  function onKey(event) {
    const all = entries();
    const at = all.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      button.focus();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      all[(at + step + all.length) % all.length]?.focus();
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      (event.key === 'Home' ? all[0] : all[all.length - 1])?.focus();
    } else if (event.key === 'Tab') {
      close();
    }
  }
  function onOutside(event) {
    if (!wrap.contains(event.target)) close();
  }
  function open() {
    closeMenus();
    closeColorPicker();
    render();
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    // Меню не вылезает за правый край экрана.
    list.style.left = '';
    list.style.right = '';
    const rect = list.getBoundingClientRect();
    if (rect.right > window.innerWidth - 8) {
      list.style.left = 'auto';
      list.style.right = '0';
      if (list.getBoundingClientRect().left < 8) {
        list.style.right = `${list.getBoundingClientRect().left - 8}px`;
      }
    }
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onOutside, true);
    openMenu = { close };
    (list.querySelector('.is-active') ?? entries()[0])?.focus({ preventScroll: true });
  }
  function close() {
    if (list.hidden) return;
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onOutside, true);
    if (openMenu?.close === close) openMenu = null;
  }
  function toggle() {
    if (list.hidden) open();
    else close();
  }
  button.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' && list.hidden) {
      event.preventDefault();
      open();
    }
  });
  return { element: wrap, button };
}

function group(label, ...children) {
  const node = el('div', 'editor-group');
  node.setAttribute('role', 'group');
  node.setAttribute('aria-label', label);
  node.append(...children);
  return node;
}

/** Значок с подписью, которую на телефоне не видно. */
function iconLabel(name, text) {
  const frag = document.createDocumentFragment();
  frag.append(icon(name), el('span', 'tool-text', text));
  return frag;
}

/** Только значок (подпись — в aria-label и подсказке). */
function iconOnly(name) {
  const frag = document.createDocumentFragment();
  frag.append(icon(name));
  return frag;
}

const caret = () => icon('caret', 'tool-caret');

/**
 * Панель форматирования. getEditor() — редактор текущего раздела.
 * @returns {{ element: HTMLElement, refresh(): void }}
 */
export function createToolbar({ getEditor, store }) {
  const run = (fn) => () => {
    const editor = getEditor();
    if (editor?.isEditable) fn(editor);
  };
  // Команды применяются ко всем фрагментам, выделенным с Ctrl (одним шагом отмены).
  const chain = (editor) => multiChain(editor);

  const root = el('div', 'editor-toolbar');
  root.setAttribute('role', 'toolbar');
  root.setAttribute('aria-label', 'Оформление текста');

  // ---- Толщина и начертание ----
  const weightLabel = el('span', 'tool-text', 'Обычный');
  const weightContent = document.createDocumentFragment();
  weightContent.append(icon('bold', 'tool-icon-weight'), weightLabel, caret());
  const weight = menuButton({
    label: 'Толщина текста',
    text: weightContent,
    className: 'is-wide',
    items: () => WEIGHTS.map((w) => ({
      label: w.label,
      hint: w.value,
      active: () => currentWeight(getEditor()) === w.value,
      onSelect: run((editor) => chain(editor).setFontWeight(w.value).run()),
    })),
  });
  const italic = toolButton({ label: 'Курсив', text: iconOnly('italic'), className: 'tool-italic', onClick: run((e) => chain(e).toggleItalic().run()) });
  const underline = toolButton({ label: 'Подчёркнутый', text: iconOnly('underline'), className: 'tool-underline', onClick: run((e) => chain(e).toggleUnderline().run()) });
  const strike = toolButton({ label: 'Зачёркнутый', text: iconOnly('strike'), className: 'tool-strike', onClick: run((e) => chain(e).toggleStrike().run()) });

  // ---- Цвета ----
  const colorButton = (label, iconName, attr, set, unset) => {
    const content = document.createDocumentFragment();
    const bar = el('span', 'tool-color-bar');
    content.append(icon(iconName), bar);
    const button = toolButton({
      label,
      text: content,
      className: 'tool-color',
      onClick: () => {
        const editor = getEditor();
        if (!editor?.isEditable) return;
        closeMenus();
        openColorPicker({
          anchor: button,
          title: label,
          initial: editor.getAttributes('textStyle')[attr],
          onApply: (hex) => set(chain(getEditor()), hex).run(),
          onReset: () => unset(chain(getEditor())).run(),
        });
      },
    });
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    return { button, bar };
  };
  const textColor = colorButton('Цвет текста', 'text-color', 'color', (c, hex) => c.setColor(hex), (c) => c.unsetColor());
  const bgColor = colorButton('Цвет фона', 'fill', 'backgroundColor', (c, hex) => c.setBackgroundColor(hex), (c) => c.unsetBackgroundColor());
  bgColor.button.classList.add('tool-bg');

  // ---- Размер и выравнивание ----
  const sizeLabel = el('span', 'tool-text', 'Размер');
  const sizeContent = document.createDocumentFragment();
  sizeContent.append(icon('size'), sizeLabel, caret());
  const size = menuButton({
    label: 'Размер текста',
    text: sizeContent,
    className: 'is-wide',
    items: () => [
      { label: 'Как в тексте', active: () => !getEditor()?.getAttributes('textStyle').fontSize, onSelect: run((e) => chain(e).unsetFontSize().run()) },
      ...SIZES.map((px) => ({
        label: `${parseInt(px, 10)} px`,
        active: () => getEditor()?.getAttributes('textStyle').fontSize === px,
        onSelect: run((e) => chain(e).setFontSize(px).run()),
      })),
    ],
  });
  const alignIcon = icon('align-left');
  const alignContent = document.createDocumentFragment();
  alignContent.append(alignIcon, caret());
  const align = menuButton({
    label: 'Выравнивание',
    text: alignContent,
    items: () => ALIGNS.map((a) => ({
      label: a.label,
      icon: a.icon,
      active: () => getEditor()?.isActive({ textAlign: a.value }),
      onSelect: run((e) => (a.value === 'left' ? chain(e).unsetTextAlign().run() : chain(e).setTextAlign(a.value).run())),
    })),
  });

  // ---- Стили устава ----
  const stylesContent = document.createDocumentFragment();
  stylesContent.append(icon('web', 'tool-icon-styles'), el('span', 'tool-text', 'Стили устава'), caret());
  const styles = menuButton({
    label: 'Стили устава',
    text: stylesContent,
    className: 'is-wide',
    items: () => [
      { separator: 'Акцент' },
      ...CHARTER_STYLES.slice(0, 1).map(styleItem),
      { separator: 'Выделения' },
      ...CHARTER_STYLES.slice(1, 6).map(styleItem),
      { separator: 'Ранги' },
      ...CHARTER_STYLES.slice(6, 13).map(styleItem),
      { separator: 'Заголовок' },
      ...CHARTER_STYLES.slice(13).map(styleItem),
    ],
  });
  function styleItem(style) {
    return {
      label: style.label,
      sample: style.cls,
      active: () => hasCharterClass(getEditor(), style.cls),
      onSelect: run((e) => {
        if (e.state.selection.empty) chain(e).extendMarkRange('charterClass').run();
        chain(e).toggleCharterClass(style.cls).run();
      }),
    };
  }

  // ---- Списки ----
  const listNumbers = toolButton({ label: '1. Нумерованный', text: iconLabel('list-numbers', 'Нумерованный'), className: 'tool-list', onClick: run((e) => chain(e).setListStyle('numbers').run()) });
  const listDots = toolButton({ label: '• Точки', text: iconLabel('list-dots', 'Точки'), className: 'tool-list', onClick: run((e) => chain(e).setListStyle('dots').run()) });
  const listDash = toolButton({ label: '— Тире', text: iconLabel('list-dash', 'Тире'), className: 'tool-list', onClick: run((e) => chain(e).setListStyle('dash').run()) });
  listNumbers.title = '1. Нумерованный список (Tab — вложить, Shift+Tab — вынуть)';
  listDots.title = '• Список с точками (Tab — вложить, Shift+Tab — вынуть)';
  listDash.title = '— Список с тире (Tab — вложить, Shift+Tab — вынуть)';

  // ---- + Блок ----
  const paragraph = (text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : undefined });
  const blockContent = document.createDocumentFragment();
  blockContent.append(icon('plus'), el('span', 'tool-text', 'Блок'));
  const block = menuButton({
    label: '+ Блок',
    text: blockContent,
    className: 'is-wide is-accent',
    align: 'right',
    items: () => [
      { separator: 'Текст' },
      { label: 'Заголовок', icon: 'heading', onSelect: run((e) => insertBlock(e, { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Заголовок' }] })) },
      { label: 'Абзац', icon: 'paragraph', onSelect: run((e) => insertBlock(e, paragraph())) },
      {
        label: 'Новый пункт',
        icon: 'block',
        hint: 'заголовок + текст',
        onSelect: run((e) => insertBlock(e, {
          type: 'contentBlock',
          content: [
            { type: 'heading', attrs: { level: 2, class: 'block-title' }, content: [{ type: 'text', text: 'Новый пункт' }] },
            { type: 'blockText', content: [paragraph('Текст пункта')] },
          ],
        }, { topLevel: true })),
      },
      { separator: 'Выноски с фоном' },
      ...['note', 'warning', 'danger'].map((variant) => ({
        label: `Выноска: ${CALLOUT_LABELS[variant]}`,
        swatch: { note: 'var(--teal)', warning: 'var(--warning)', danger: 'var(--danger)' }[variant],
        onSelect: run((e) => insertCallout(e, variant)),
      })),
      { separator: 'Вставка' },
      { label: 'Ссылка', icon: 'link', hint: 'Ctrl+K', onSelect: run((e) => linkDialog(e)) },
      { label: 'Картинка', icon: 'image', onSelect: run((e) => imageDialog(e, store)) },
      { label: 'Видео YouTube', icon: 'video', onSelect: run((e) => youtubeDialog(e)) },
      { label: 'Подсказка', icon: 'info', hint: 'при наведении', onSelect: run((e) => tooltipDialog(e)) },
      { label: 'Руководство', icon: 'person', onSelect: run((e) => cardDialog(e, store)) },
      { label: 'Разделитель', icon: 'divider', onSelect: run((e) => insertBlock(e, { type: 'horizontalRule' })) },
    ],
  });

  root.append(
    group('Толщина и начертание', weight.element, italic, underline, strike),
    group('Цвет и размер', textColor.button, bgColor.button, size.element, align.element),
    group('Стили устава', styles.element),
    group('Списки', listNumbers, listDots, listDash),
    group('Вставка', block.element),
  );

  const pressed = (button, on) => {
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
    button.classList.toggle('is-active', Boolean(on));
  };

  function refresh() {
    const editor = getEditor();
    if (!editor) return;
    const style = editor.getAttributes('textStyle');
    const w = currentWeight(editor);
    weightLabel.textContent = WEIGHTS.find((x) => x.value === w)?.label ?? 'Обычный';
    pressed(italic, editor.isActive('italic'));
    pressed(underline, editor.isActive('underline'));
    pressed(strike, editor.isActive('strike'));
    textColor.bar.style.backgroundColor = style.color || '';
    bgColor.bar.style.backgroundColor = style.backgroundColor || '';
    sizeLabel.textContent = style.fontSize ? `${parseInt(style.fontSize, 10)} px` : 'Размер';
    setIcon(alignIcon, ALIGNS.find((a) => editor.isActive({ textAlign: a.value }) && a.value !== 'left')?.icon ?? 'align-left');
    const dash = editor.isActive('bulletList', { class: 'dash-list' });
    pressed(listNumbers, editor.isActive('orderedList'));
    pressed(listDots, editor.isActive('bulletList') && !dash);
    pressed(listDash, dash);
  }

  return { element: root, refresh, closeMenus };
}

function currentWeight(editor) {
  if (!editor) return '400';
  const value = editor.getAttributes('textStyle').fontWeight;
  if (value) return String(value);
  return editor.isActive('bold') ? '600' : '400';
}

function hasCharterClass(editor, cls) {
  if (!editor) return false;
  const value = editor.getAttributes('charterClass').class;
  return String(value ?? '').split(/\s+/).includes(cls);
}

export { closeMenus };
