/* Hands pages to the frame: the project's files, or what its own server answers, with inside.js added. */
import fs from 'fs';
import http from 'http';
import https from 'https';
import net from 'net';
import path from 'path';
import tls from 'tls';
import zlib from 'zlib';
import { INSIDE, TAG, addTo, extOf, fileIn, local, sendFile } from './files.js';

// ---------- serving ----------
export function serve(preview, req, res) {
  const say = (code, text) => {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(
      `<!doctype html><meta charset="utf-8">${TAG}<body style="font:15px/1.6 ui-monospace,Menlo,Consolas,monospace;padding:32px;color:#444;background:#fff">${text}`,
    );
  };
  const safe = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  if (!local(req.headers.host)) {
    res.writeHead(403);
    return res.end('Local only');
  }
  res.setHeader('Origin-Agent-Cluster', '?1'); // a page that hangs shouldn't take PL0T with it
  if (req.url.startsWith('/__pl0t/')) {
    if (req.url === '/__pl0t/inside.js') return sendFile(req, res, INSIDE);
    if (req.url === '/__pl0t/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(': hi\n\n');
      preview.pages.add(res);
      req.on('close', () => preview.pages.delete(res));
      return;
    }
    res.writeHead(404);
    return res.end();
  }
  if (preview.kind === undefined) preview.state();
  if (preview.kind !== 'files')
    return preview.target ? passOn(preview, req, res, say) : say(503, 'It isn’t running.');
  if (!/^(GET|HEAD)$/.test(req.method)) {
    res.writeHead(405);
    return res.end();
  }
  const base = path.join(preview.root, preview.web || '');
  const clean = req.url.split(/[?#]/)[0];
  const f = fileIn(base, req.url);
  if (!f) {
    const lost = docOf(preview, req) && fileIn(base, '/404.html');
    return lost
      ? sendPage(preview, res, 404, lost)
      : docOf(preview, req)
        ? say(404, `There is no page at <b>${safe(clean)}</b>`)
        : (res.writeHead(404), res.end());
  }
  if (!clean.endsWith('/') && /[\\/]index\.html$/.test(f) && !/index(\.html)?$/.test(clean)) {
    res.writeHead(302, { Location: clean + '/' });
    return res.end();
  } // so links inside that page work
  if (docOf(preview, req) && /^html?$/.test(extOf(f))) return sendPage(preview, res, 200, f);
  sendFile(req, res, f);
}

/* A page to look at, not a piece of HTML that a script fetches */
function docOf(preview, req) {
  const d = req.headers['sec-fetch-dest'];
  return (
    (req.method === 'GET' || req.method === 'POST') &&
    (d ? /^(document|iframe|frame)$/.test(d) : /text\/html/.test(req.headers.accept || ''))
  );
}

function sendPage(preview, res, code, f) {
  const s = addTo(fs.readFileSync(f, 'latin1'), TAG);
  res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(Buffer.from(s, 'latin1'));
}

// latin1 keeps every byte as it is

/* To the running command it looks as if the page is opened at its own address */
function headsFor(preview, req) {
  const t = new URL(preview.target);
  const h = { ...req.headers, host: t.host, 'accept-encoding': 'gzip, br' };
  const mine = `http://${req.headers.host}`;
  if (h.origin === mine) h.origin = t.origin;
  if (h.referer) h.referer = h.referer.replace(mine, t.origin);
  return { t, h, mine };
}

function passOn(preview, req, res, say) {
  const { t, h, mine } = headsFor(preview, req);
  const up = (t.protocol === 'https:' ? https : http).request(
    {
      hostname: t.hostname,
      port: t.port,
      method: req.method,
      path: req.url,
      headers: h,
      rejectUnauthorized: false,
    },
    (r) => {
      const o = { ...r.headers };
      for (const k of [
        'content-security-policy',
        'content-security-policy-report-only',
        'x-frame-options',
        'connection',
        'keep-alive',
        'transfer-encoding',
      ])
        delete o[k];
      if (o.location) o.location = o.location.replace(t.origin, mine);
      if (o['set-cookie']) o['set-cookie'] = o['set-cookie'].map((c) => c.replace(/;\s*domain=[^;]*/i, ''));
      if (/event-stream/.test(o['content-type'])) preview.hot = true;
      if (!docOf(preview, req) || !/text\/html/.test(o['content-type'] || '')) {
        res.writeHead(r.statusCode, o);
        r.on('error', () => res.destroy());
        return r.pipe(res);
      }
      const un = {
        gzip: zlib.createGunzip,
        br: zlib.createBrotliDecompress,
        deflate: zlib.createInflate,
      }[o['content-encoding']];
      const from = un ? r.pipe(un()) : r;
      delete o['content-encoding'];
      delete o['content-length'];
      delete o.etag;
      res.writeHead(r.statusCode, o);
      /* The page may arrive in pieces. Only its beginning is held back until the place for the script is known. */
      let held = '';
      const let1 = () => {
        const s = addTo(
          held,
          req.method === 'POST' ? TAG.replace(' data-live', ' data-sent="1" data-live') : TAG,
        );
        held = null;
        res.write(Buffer.from(s, 'latin1'));
      };
      from.on('data', (d) => {
        if (held === null) return void res.write(d);
        held += d.toString('latin1');
        if (/<head(\s[^>]*)?>/i.test(held) || held.length > 65536) let1();
      });
      from.on('end', () => {
        if (held !== null) let1();
        res.end();
      });
      from.on('error', () => res.destroy());
      r.on('error', () => res.destroy());
    },
  );
  up.on('error', () => {
    if (!res.headersSent && docOf(preview, req))
      say(
        502,
        `Nothing answers at <b>${t.host}</b>. This page tries again by itself.<script>setTimeout(()=>location.reload(),2000)</script>`,
      );
    else if (!res.headersSent) {
      res.writeHead(502);
      res.end();
    } else res.destroy();
  });
  res.on('close', () => up.destroy());
  req.pipe(up);
}

/* Live connections, such as the ones dev servers use to reload the page */
export function passSocket(preview, req, sock, head) {
  if (!preview.target || !local(req.headers.host)) return sock.destroy();
  preview.hot = true;
  const { t, h } = headsFor(preview, req);
  const port = +t.port || (t.protocol === 'https:' ? 443 : 80);
  const host = t.hostname.replace(/^\[|\]$/g, '');
  h['accept-encoding'] = req.headers['accept-encoding'] || '';
  if (!h['accept-encoding']) delete h['accept-encoding'];
  const up =
    t.protocol === 'https:'
      ? tls.connect({ host, port, rejectUnauthorized: false })
      : net.connect({ host, port });
  up.once(t.protocol === 'https:' ? 'secureConnect' : 'connect', () => {
    up.write(
      `${req.method} ${req.url} HTTP/1.1\r\n${Object.entries(h)
        .flatMap(([k, v]) => [].concat(v).map((x) => `${k}: ${x}\r\n`))
        .join('')}\r\n`,
    );
    if (head.length) up.write(head);
    up.pipe(sock);
    sock.pipe(up);
  });
  for (const [a, b] of [
    [up, sock],
    [sock, up],
  ]) {
    a.on('error', () => b.destroy());
    a.on('close', () => b.destroy());
  }
}
