/* The smallest helpers: finding an element, and showing text safely. Text from files, people or an agent always goes through esc(). */
export const $ = (id) => document.getElementById(id);
export const esc = (s) =>
  String(s ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );

export const isMac = /Mac|iPhone|iPad/.test(navigator.platform || '');

export const TEXTY = /^(f\d|c\d|code|chat|ask|info|diff|blueprint)/; // panels with text to copy
