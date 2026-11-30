// Клавиши редактора по физическим кнопкам (event.code): раскладка не важна; Alt не участвует (AltGr = Ctrl+Alt).
export function shortcutOf(event) {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  if (event.code === 'KeyS') return event.shiftKey ? null : 'save';
  if (event.code === 'KeyZ') return event.shiftKey ? 'redo' : 'undo';
  if (event.code === 'KeyY') return event.shiftKey ? null : 'redo';
  return null;
}
