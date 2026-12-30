/* Files for a page in a frame. The preview and the mockups both use this. */
import fs from 'fs';
import path from 'path';
import { HOST, ROOT } from '../config.js';

export const INSIDE = path.join(ROOT, 'core', 'preview', 'inside.js');
const TYPES = {
  html: 'text/html',
  htm: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  mjs: 'text/javascript',
  json: 'application/json',
  map: 'application/json',
  webmanifest: 'application/manifest+json',
  txt: 'text/plain',
  md: 'text/plain',
  xml: 'application/xml',
  svg: 'image/svg+xml',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  ico: 'image/x-icon',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  wasm: 'application/wasm',
  pdf: 'application/pdf',
  glb: 'model/gltf-binary',
};
export const extOf = (p) => path.extname(p).slice(1).toLowerCase();
const typeOf = (p) => {
  const t = TYPES[extOf(p)] || 'application/octet-stream';
  return /^text|json|xml/.test(t) ? t + '; charset=utf-8' : t;
};
export const local = (host) => /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host || '');

/* A file inside a folder, or null. Hidden files (.env, .git) are never served, and links can't lead out of the project. */
export function fileIn(root, url) {
  let p;
  try {
    p = decodeURIComponent(url.split(/[?#]/)[0]);
  } catch {
    return null;
  }
  const bits = p.split(/[\\/]/).filter(Boolean);
  if (p.includes('\0') || bits.some((s) => (s.startsWith('.') && s !== '.well-known') || s.includes(':')))
    return null;
  const full = path.join(root, ...bits);
  const tries =
    p.endsWith('/') || !bits.length
      ? [path.join(full, 'index.html')]
      : [full, full + '.html', path.join(full, 'index.html')];
  for (const f of tries)
    try {
      if (!fs.statSync(f).isFile()) continue;
      const real = path.relative(fs.realpathSync(root), fs.realpathSync(f));
      if (!real.startsWith('..') && !path.isAbsolute(real)) return f;
    } catch {
      /* try the next */
    }
  return null;
}

export function sendFile(req, res, file, head = {}) {
  const { size } = fs.statSync(file);
  const h = { 'Content-Type': typeOf(file), 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes', ...head };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let from = 0;
  let to = size - 1;
  let code = 200;
  if (m && (m[1] || m[2]) && size) {
    from = m[1] ? +m[1] : Math.max(0, size - +m[2]);
    to = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1;
    if (from > to) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    code = 206;
    h['Content-Range'] = `bytes ${from}-${to}/${size}`;
  }
  res.writeHead(code, { ...h, 'Content-Length': size ? to - from + 1 : 0 });
  if (req.method === 'HEAD' || !size) return res.end();
  fs.createReadStream(file, { start: from, end: to })
    .on('error', () => res.destroy())
    .pipe(res);
}

/* Where the added script goes: as early as possible, but never before the doctype, which would change how the page looks */
const spot = (s) => {
  const m = /<head(?:\s[^>]*)?>/i.exec(s) || /<html(?:\s[^>]*)?>/i.exec(s) || /<!doctype[^>]*>/i.exec(s);
  return m ? m.index + m[0].length : -1;
};
export const addTo = (html, tag) => {
  const i = Math.max(0, spot(html));
  return html.slice(0, i) + tag + html.slice(i);
};
export const TAG = '<script src="/__pl0t/inside.js" data-live="1"></script>';
/* Listens on this computer only, on the same port as last time when it's free, so the page keeps what it saved in the browser */
export const listen = (server, port) =>
  new Promise((ok, no) => {
    const go = (p) => {
      server.once('error', (e) => {
        if (p) go(0);
        else no(e);
      });
      server.listen(p, HOST, () => {
        server.removeAllListeners('error');
        server.on('error', () => {});
        ok(server.address().port);
      });
    };
    go(port || 0);
  });
