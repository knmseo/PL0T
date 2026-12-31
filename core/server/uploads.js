/* Files you add to a message, on their way in and out: POST /api/upload keeps one, GET /api/file shows it. */
import fs from 'fs';
import { findUpload, keepUpload } from '../agent/attach.js';
import { MOST } from '../config.js';

/* Prep has a folder of its own; anything else belongs to the project that is open */
const agentOf = (app, url) => (url.searchParams.get('of') === 'prep' ? app.prep.agent : app.now?.agent);

export function takeUpload(app, req, url, { no, run }) {
  const agent = agentOf(app, url);
  if (!agent) return no(409, 'No project is open');
  const parts = [];
  let size = 0;
  req.on('data', (part) => {
    size += part.length;
    if (size <= MOST.upload) parts.push(part);
    else parts.length = 0; // read on to the end, so the page hears why
    if (size > 4 * MOST.upload) req.destroy();
  });
  req.on('end', () =>
    run(() =>
      size > MOST.upload
        ? { why: 'big' }
        : keepUpload(agent, url.searchParams.get('name'), Buffer.concat(parts)),
    ),
  );
}

export function showUpload(app, url, res, { no }) {
  const agent = agentOf(app, url);
  const known = agent && findUpload(agent, url.searchParams.get('id'));
  if (!known) return no(404, 'Not found');
  res.writeHead(200, {
    'Content-Type': known.type + (known.kind === 'text' ? '; charset=utf-8' : ''),
    'Cache-Control': 'private, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  });
  fs.createReadStream(known.path)
    .on('error', () => res.destroy())
    .pipe(res);
}
