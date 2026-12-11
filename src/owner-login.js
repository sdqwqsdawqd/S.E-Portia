// Вход в редактор по почте и паролю. Пользователей заводит владелец в Supabase
// (Authentication → Users → Add user). После входа открывается index.html?edit=1.
import './styles/tokens.css';
import './styles/login.css';
import { createCharterStore } from './data/charter-store.js';

const store = createCharterStore();
const form = document.getElementById('loginForm');
const email = document.getElementById('ownerEmail');
const password = document.getElementById('ownerPassword');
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
  } catch {
    // Нет связи — форма входа остаётся.
  }
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const value = email.value.trim().toLowerCase();
  if (!value || !password.value) {
    say('Введите почту и пароль.', 'error');
    (value ? password : email).focus();
    return;
  }
  submit.disabled = true;
  say('Входим…');
  try {
    await store.signInWithPassword(value, password.value);
    location.href = './index.html?edit=1';
  } catch (error) {
    say(error?.code === 'bad_credentials'
      ? 'Неверная почта или пароль.'
      : 'Не удалось войти. Проверьте связь и попробуйте ещё раз.', 'error');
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
