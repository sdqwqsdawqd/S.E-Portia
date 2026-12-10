// «Доступ к редактору»: владелец выдаёт и снимает доступ по почте. Видно только владельцу.
import { confirmDialog, openDialog } from './dialogs.js';
import { icon } from './icons.js';

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/** @param {{ store: { listEditors(): Promise<string[]>, addEditor(e: string): Promise<void>, removeEditor(e: string): Promise<void> } }} options */
export function openAccessPanel({ store }) {
  let list;
  let note;
  let emailField;

  async function refresh() {
    list.replaceChildren(el('li', 'access-empty', 'Загрузка…'));
    try {
      const editors = await store.listEditors();
      list.replaceChildren();
      if (!editors.length) list.appendChild(el('li', 'access-empty', 'Пока доступ есть только у вас.'));
      for (const email of editors) {
        const row = el('li', 'access-row');
        const remove = el('button', 'editor-btn is-compact is-icon is-danger');
        remove.type = 'button';
        remove.appendChild(icon('trash'));
        remove.setAttribute('aria-label', `Убрать доступ: ${email}`);
        remove.title = 'Убрать доступ';
        remove.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: `Убрать доступ у ${email}?`,
            text: 'Человек больше не сможет открыть редактор и сохранить устав. Его прошлые правки останутся.',
            confirmLabel: 'Убрать',
            danger: true,
          });
          if (!ok) return;
          try {
            await store.removeEditor(email);
            await refresh();
          } catch {
            note.textContent = 'Не удалось убрать доступ. Проверьте связь и попробуйте ещё раз.';
          }
        });
        row.append(el('span', 'access-email', email), remove);
        list.appendChild(row);
      }
    } catch {
      list.replaceChildren(el('li', 'access-empty', 'Не удалось загрузить список. Проверьте связь.'));
    }
  }

  return openDialog({
    title: 'Доступ к редактору',
    submitLabel: 'Выдать доступ',
    cancelLabel: 'Готово',
    render: (form, field) => {
      form.appendChild(el('p', 'editor-dialog-text', 'Люди с доступом входят на странице входа по ссылке на свою почту и могут править и сохранять устав. Выдавать доступ можете только вы.'));
      list = el('ul', 'access-list');
      list.setAttribute('aria-label', 'У кого есть доступ');
      form.appendChild(list);
      emailField = field({ label: 'Почта', type: 'email', placeholder: 'name@example.com' });
      note = el('p', 'editor-dialog-text access-note');
      note.setAttribute('role', 'status');
      form.appendChild(note);
      refresh();
    },
    onSubmit: async () => {
      const email = String(emailField.value || '').trim().toLowerCase();
      if (!EMAIL.test(email)) return 'Проверьте почту: например, name@example.com.';
      await store.addEditor(email);
      emailField.value = '';
      note.textContent = `Доступ выдан: ${email}`;
      await refresh();
      return false;
    },
  });
}
