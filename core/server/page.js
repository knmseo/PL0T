/* The files the page is made of, and the page itself with what it needs to know from the start. */
import fs from 'fs';
import path from 'path';
import { ROOT } from '../config.js';

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };

/* A file of the page: /ui/... or /shared/..., as in this folder. Null for anything else. */
export function pageFile(url) {
  const type = TYPES[path.extname(url)];
  if (!type || !/^\/(ui|shared)(\/[\w-][\w.-]*)+$/.test(url)) return null;
  try {
    return { type, text: fs.readFileSync(path.join(ROOT, url)) };
  } catch {
    return null;
  }
}

/* The page itself. settings: what it knows before it asks for anything, set on window. Only for whoever has the key. */
export function startPage(settings) {
  const page = fs.readFileSync(path.join(ROOT, 'ui', 'index.html'), 'utf8');
  if (!settings) return page;
  const json = (value) =>
    JSON.stringify(value)
      .replace(/</g, '\\u003c')
      .replace(/[\u2028\u2029]/g, ' ');
  const lines = Object.entries(settings).map(([name, value]) => `window.${name} = ${json(value)};`);
  return page.replace('<!-- settings -->', () => `<script>${lines.join(' ')}</script>`);
}
