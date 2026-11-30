// Выбор цвета: поле насыщенности/яркости, оттенок, HEX, цвета устава, 8 последних цветов, «Сбросить».

export const RECENT_KEY = 'portia-editor-recent-colors';
const RECENT_MAX = 8;
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export const CHARTER_SWATCHES = [
  { hex: '#0b6a5e', label: 'Бирюзовый устава' },
  { hex: '#1d6f3d', label: 'Зелёный' },
  { hex: '#87500f', label: 'Янтарный' },
  { hex: '#6a3790', label: 'Фиолетовый' },
  { hex: '#a3322a', label: 'Красный' },
  { hex: '#1a2321', label: 'Чернила' },
];

export function normalizeHex(value) {
  const match = HEX.exec(String(value ?? '').trim());
  if (!match) return null;
  let hex = match[1].toLowerCase();
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  return `#${hex}`;
}

export function readRecent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(list) ? list.map(normalizeHex).filter(Boolean).slice(0, RECENT_MAX) : [];
  } catch {
    return [];
  }
}

export function rememberColor(hex) {
  const color = normalizeHex(hex);
  if (!color) return;
  const next = [color, ...readRecent().filter((c) => c !== color)].slice(0, RECENT_MAX);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Хранилище недоступно — просто не запоминаем.
  }
}

function hexToHsv(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  return { h: (h * 60 + 360) % 360, s: max ? d / max : 0, v: max };
}

function hsvToHex({ h, s, v }) {
  const f = (k) => {
    const x = (k + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(x, 4 - x, 1));
  };
  return `#${[f(5), f(3), f(1)].map((c) => Math.round(c * 255).toString(16).padStart(2, '0')).join('')}`;
}

let openPicker = null;

/** Закрывает открытый выбор цвета (если есть). */
export function closeColorPicker() {
  openPicker?.close();
}

/**
 * Открывает выбор цвета под кнопкой anchor.
 * onApply(hex) — применить цвет; onReset() — убрать цвет.
 */
export function openColorPicker({ anchor, title, initial, onApply, onReset }) {
  closeColorPicker();
  let hsv = hexToHsv(normalizeHex(initial) ?? '#0b6a5e');

  const root = document.createElement('div');
  root.className = 'color-picker';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', title);

  const heading = document.createElement('div');
  heading.className = 'editor-caption';
  heading.textContent = title;

  const sv = document.createElement('div');
  sv.className = 'cp-sv';
  sv.tabIndex = 0;
  sv.setAttribute('role', 'slider');
  sv.setAttribute('aria-label', 'Насыщенность и яркость (стрелки)');
  const svHandle = document.createElement('span');
  svHandle.className = 'cp-sv-handle';
  sv.appendChild(svHandle);

  const hueId = `cp-hue-${Date.now()}`;
  const hueLabel = document.createElement('label');
  hueLabel.className = 'editor-label';
  hueLabel.htmlFor = hueId;
  hueLabel.textContent = 'Оттенок';
  const hue = document.createElement('input');
  hue.type = 'range';
  hue.id = hueId;
  hue.min = '0';
  hue.max = '360';
  hue.className = 'cp-hue';

  const hexRow = document.createElement('div');
  hexRow.className = 'cp-hex-row';
  const swatch = document.createElement('span');
  swatch.className = 'cp-preview';
  swatch.setAttribute('aria-hidden', 'true');
  const hexId = `cp-hex-${Date.now()}`;
  const hexLabel = document.createElement('label');
  hexLabel.className = 'editor-label';
  hexLabel.htmlFor = hexId;
  hexLabel.textContent = 'HEX';
  const hexInput = document.createElement('input');
  hexInput.id = hexId;
  hexInput.className = 'editor-input cp-hex';
  hexInput.spellcheck = false;
  hexInput.autocomplete = 'off';
  hexInput.maxLength = 7;
  hexRow.append(hexLabel, swatch, hexInput);

  const swatchRow = (label, colors) => {
    const wrap = document.createElement('div');
    wrap.className = 'cp-swatches';
    const caption = document.createElement('div');
    caption.className = 'editor-caption';
    caption.textContent = label;
    const list = document.createElement('div');
    list.className = 'cp-swatch-list';
    for (const { hex, label: name } of colors) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cp-swatch';
      b.style.backgroundColor = hex;
      b.title = name;
      b.setAttribute('aria-label', name);
      b.addEventListener('click', () => apply(hex));
      list.appendChild(b);
    }
    wrap.append(caption, list);
    return wrap;
  };

  const recent = readRecent();
  const error = document.createElement('p');
  error.className = 'editor-dialog-error';
  error.setAttribute('role', 'alert');
  error.hidden = true;

  const actions = document.createElement('div');
  actions.className = 'editor-dialog-actions';
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'editor-btn';
  reset.textContent = 'Сбросить';
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'editor-btn is-primary';
  ok.textContent = 'Применить';
  actions.append(reset, ok);

  root.append(heading, sv, hueLabel, hue, hexRow, swatchRow('Цвета устава', CHARTER_SWATCHES));
  if (recent.length) root.appendChild(swatchRow('Последние', recent.map((hex) => ({ hex, label: `Цвет ${hex}` }))));
  root.append(error, actions);
  document.body.appendChild(root);

  function paint(fromHexInput = false) {
    const hex = hsvToHex(hsv);
    sv.style.backgroundColor = hsvToHex({ h: hsv.h, s: 1, v: 1 });
    svHandle.style.left = `${hsv.s * 100}%`;
    svHandle.style.top = `${(1 - hsv.v) * 100}%`;
    sv.setAttribute('aria-valuetext', hex);
    hue.value = String(Math.round(hsv.h));
    swatch.style.backgroundColor = hex;
    if (!fromHexInput) hexInput.value = hex;
  }

  function current() {
    return normalizeHex(hexInput.value);
  }

  function apply(hex) {
    const color = normalizeHex(hex);
    if (!color) {
      error.textContent = 'Введите цвет в виде #RRGGBB, например #d55449.';
      error.hidden = false;
      hexInput.focus();
      return;
    }
    rememberColor(color);
    close();
    onApply(color);
  }

  function setFromPointer(event) {
    const rect = sv.getBoundingClientRect();
    hsv = {
      h: hsv.h,
      s: Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)),
      v: 1 - Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height)),
    };
    paint();
  }

  sv.addEventListener('pointerdown', (event) => {
    sv.setPointerCapture?.(event.pointerId);
    setFromPointer(event);
    const move = (e) => setFromPointer(e);
    const up = () => {
      sv.removeEventListener('pointermove', move);
      sv.removeEventListener('pointerup', up);
    };
    sv.addEventListener('pointermove', move);
    sv.addEventListener('pointerup', up);
  });
  sv.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 0.1 : 0.02;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    const delta = moves[event.key];
    if (!delta) return;
    event.preventDefault();
    hsv = { h: hsv.h, s: Math.min(1, Math.max(0, hsv.s + delta[0])), v: Math.min(1, Math.max(0, hsv.v + delta[1])) };
    paint();
  });
  hue.addEventListener('input', () => {
    hsv = { ...hsv, h: Number(hue.value) };
    paint();
  });
  hexInput.addEventListener('input', () => {
    error.hidden = true;
    const color = current();
    if (color) {
      hsv = hexToHsv(color);
      paint(true);
    }
  });
  hexInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      apply(hexInput.value);
    }
  });
  ok.addEventListener('click', () => apply(hexInput.value));
  reset.addEventListener('click', () => {
    close();
    onReset();
  });

  // Позиция: под кнопкой, в пределах экрана.
  const place = () => {
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(296, window.innerWidth - 16);
    root.style.width = `${width}px`;
    root.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
    const below = rect.bottom + 6;
    const height = root.offsetHeight;
    root.style.top = `${below + height > window.innerHeight - 8 ? Math.max(8, window.innerHeight - height - 8) : below}px`;
  };

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      anchor.focus();
    } else if (event.key === 'Tab') {
      const items = Array.from(root.querySelectorAll('button, input, [tabindex="0"]'));
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  };
  const onOutside = (event) => {
    if (!root.contains(event.target) && !anchor.contains(event.target)) close();
  };

  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    root.remove();
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onOutside, true);
    window.removeEventListener('resize', place);
    anchor.setAttribute('aria-expanded', 'false');
    if (openPicker?.root === root) openPicker = null;
  }

  paint();
  place();
  anchor.setAttribute('aria-expanded', 'true');
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('pointerdown', onOutside, true);
  window.addEventListener('resize', place);
  hexInput.focus();
  hexInput.select();
  openPicker = { root, close };
  return openPicker;
}
