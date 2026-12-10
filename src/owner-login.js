// Вход владельца по ссылке на почту. После перехода по ссылке открывается index.html?edit=1.
import './styles/tokens.css';
import './styles/login.css';
import { createCharterStore } from './data/charter-store.js';

const store = createCharterStore();
const form = document.getElementById('loginForm');
const email = document.getElementById('ownerEmail');
const status = document.getElementById('loginStatus');
const signed = document.getElementById('signedIn');
const signedEmail = document.getElementById('signedEmail');
const signOut = document.getElementById('signOut');
const submit = form.querySelector('button[type="submit"]');

function say(text, kind = '') {
  status.textContent = text;
  status.dataset.kind = kind;
}

async function refreshSession() {
  try {
    const session = await store.getOwnerSession();
    signed.hidden = !session.email;
    form.hidden = Boolean(session.email);
    signedEmail.textContent = session.email ?? '';
    if (session.email && !session.canEdit) say('У этой почты нет доступа к редактору. Попросите владельца выдать доступ.', 'error');
  } catch {
    // Нет связи — форма входа остаётся.
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const value = email.value.trim().toLowerCase();
  if (!value) {
    say('Введите почту.', 'error');
    email.focus();
    return;
  }
  submit.disabled = true;
  say('Отправляем ссылку…');
  try {
    await store.sendMagicLink(value);
    say('Ссылка отправлена. Откройте письмо на этом устройстве.', 'ok');
  } catch {
    say('Не удалось отправить ссылку. Подождите минуту и попробуйте снова.', 'error');
  } finally {
    submit.disabled = false;
  }
});

signOut.addEventListener('click', async () => {
  signOut.disabled = true;
  try {
    await store.signOut();
    say('Вы вышли из аккаунта.', 'ok');
  } finally {
    signOut.disabled = false;
    refreshSession();
  }
});

refreshSession();
