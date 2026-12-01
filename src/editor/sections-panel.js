// Менеджер разделов: переименовать, переставить, добавить, удалить. Правки сразу видны в меню,
// в устав попадают обычным «Сохранить».
import { showUndoToast } from './undo-toast.js';
import { confirmDialog, openDialog } from './dialogs.js';
import { icon } from './icons.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function iconButton(iconName, label, className = '') {
  const button = el('button', `editor-btn is-compact is-icon ${className}`.trim());
  button.appendChild(icon(iconName));
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  return button;
}

/** Открывает диалог «Разделы» для сессии редактора. */
export function openSectionsPanel(session) {
  let list;
  let dialogApi;

  function move(id, delta) {
    const sections = session.getSections();
    const index = sections.findIndex((s) => s.id === id);
    const target = index + delta;
    if (index < 0 || target < 0 || target >= sections.length) return;
    [sections[index], sections[target]] = [sections[target], sections[index]];
    session.setSections(sections);
    render({ id, action: delta < 0 ? 'up' : 'down' });
  }

  function rename(id, input) {
    const sections = session.getSections();
    const section = sections.find((s) => s.id === id);
    if (!section) return;
    const label = input.value.replace(/\s+/g, ' ').trim();
    if (!label) {
      input.value = section.label; // пустое имя не принимаем — остаётся прежнее
      return;
    }
    if (label === section.label) return;
    section.label = label;
    session.setSections(sections);
    render();
  }

  async function remove(section) {
    const ok = await confirmDialog({
      title: `Удалить раздел «${section.label}»?`,
      text: 'Раздел исчезнет из устава после «Сохранить». Его текст останется в истории версий — оттуда его можно вернуть.',
      confirmLabel: 'Удалить',
      danger: true,
    });
    if (ok) {
      const snapshot = session.removeSection(section.id);
      if (snapshot) {
        showUndoToast(document, {
          text: `Удалено: раздел «${section.label}»`,
          onUndo: () => session.restoreSection(snapshot),
        });
      }
    }
    render({ id: ok ? null : section.id, action: 'delete' });
  }

  /** Перетаскивание строки за ручку: строка едет за мышью, соседи раздвигаются; порядок — по отпусканию. */
  function startDrag(event, row) {
    if (event.button !== 0) return;
    event.preventDefault();
    // Слушаем документ: перестановка строки в DOM снимает захват указателя с ручки.
    const target = document;
    row.classList.add('is-dragging');
    list.classList.add('is-sorting');
    const onMove = (e) => {
      const rows = Array.from(list.children).filter((r) => r !== row);
      const after = rows.find((r) => {
        const box = r.getBoundingClientRect();
        return e.clientY < box.top + box.height / 2;
      });
      if (after) {
        if (row.nextElementSibling !== after) list.insertBefore(row, after);
      } else if (list.lastElementChild !== row) {
        list.appendChild(row);
      }
    };
    const onUp = (e) => {
      if (e?.type === 'pointerup') onMove(e);
      target.removeEventListener('pointermove', onMove);
      target.removeEventListener('pointerup', onUp);
      target.removeEventListener('pointercancel', onUp);
      row.classList.remove('is-dragging');
      list.classList.remove('is-sorting');
      const order = Array.from(list.children).map((r) => r.dataset.id);
      const sections = session.getSections();
      const moved = order.map((id) => sections.find((s) => s.id === id)).filter(Boolean);
      if (moved.length === sections.length && moved.some((s, i) => s.id !== sections[i].id)) session.setSections(moved);
      render({ id: row.dataset.id, action: 'grip' });
    };
    target.addEventListener('pointermove', onMove);
    target.addEventListener('pointerup', onUp);
    target.addEventListener('pointercancel', onUp);
  }

  function add() {
    const id = session.addSection();
    render({ id, action: 'input' });
  }

  function commitAll() {
    list?.querySelectorAll('input[data-id]').forEach((input) => rename(input.dataset.id, input));
  }

  /** Перерисовывает список; focus — какой элемент получает фокус после действия. */
  function render(focus = null) {
    const sections = session.getSections();
    const current = session.currentId();
    list.replaceChildren();
    sections.forEach((section, index) => {
      const row = el('li', 'sections-row');
      row.dataset.id = section.id;
      if (section.id === current) row.classList.add('is-current');
      const grip = el('span', 'sections-grip');
      grip.appendChild(icon('grip'));
      grip.title = 'Перетащите, чтобы переставить раздел';
      grip.setAttribute('aria-hidden', 'true');
      grip.addEventListener('pointerdown', (event) => startDrag(event, row));
      const num = el('span', 'sections-num', section.num);
      num.setAttribute('aria-hidden', 'true');
      const input = el('input', 'editor-input sections-name');
      input.type = 'text';
      input.value = section.label;
      input.dataset.id = section.id;
      input.dataset.action = 'input';
      input.maxLength = 80;
      input.setAttribute('aria-label', `Название раздела ${section.num}`);
      input.addEventListener('change', () => rename(section.id, input));

      const up = iconButton('up', `Выше — ${section.label}`);
      up.dataset.action = 'up';
      up.disabled = index === 0;
      up.addEventListener('click', () => move(section.id, -1));
      const down = iconButton('down', `Ниже — ${section.label}`);
      down.dataset.action = 'down';
      down.disabled = index === sections.length - 1;
      down.addEventListener('click', () => move(section.id, 1));
      const del = iconButton('trash', `Удалить раздел «${section.label}»`, 'is-danger sections-delete');
      del.dataset.action = 'delete';
      del.setAttribute('aria-label', `Удалить раздел «${section.label}»`);
      del.disabled = sections.length <= 1;
      del.title = del.disabled ? 'Последний раздел удалить нельзя' : `Удалить раздел «${section.label}»`;
      del.addEventListener('click', () => remove(section));

      const tools = el('div', 'sections-tools');
      tools.append(up, down, del);
      row.append(grip, num, input, tools);
      list.appendChild(row);
    });

    if (!focus) return;
    const row = focus.id ? list.querySelector(`[data-id="${CSS.escape(focus.id)}"]`) : null;
    let target = row?.querySelector(`[data-action="${focus.action}"]`);
    // Кнопка упёрлась в край списка или раздел удалён — фокус на соседний живой элемент.
    if (!target || target.disabled) target = row?.querySelector('input') ?? dialogApi?.dialog.querySelector('.sections-add');
    target?.focus();
    if (focus.action === 'input') target?.select?.();
  }

  dialogApi = openDialog({
    title: 'Разделы',
    submitLabel: 'Готово',
    cancelLabel: null,
    render: (form) => {
      const hint = el('p', 'editor-dialog-text sections-hint',
        'Перетащите раздел за ручку слева или стрелками. В устав изменения попадут после «Сохранить».');
      list = el('ol', 'sections-list');
      list.setAttribute('aria-label', 'Разделы устава');
      const addButton = el('button', 'editor-btn sections-add');
      addButton.append(icon('plus'), document.createTextNode('Добавить раздел'));
      addButton.type = 'button';
      addButton.addEventListener('click', add);
      form.append(hint, list, addButton);
      render();
    },
    onSubmit: () => commitAll(),
  });
  return dialogApi;
}
