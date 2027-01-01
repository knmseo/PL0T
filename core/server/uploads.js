/* Files on their way in and out. Those you add to a message: POST /api/upload keeps one, GET /api/file shows it.
   And whole projects of Prep: GET /api/export makes a file of one, POST /api/import opens it (core/prep/share.js). */
import fs from 'fs';
import { findUpload, keepUpload } from '../agent/attach.js';
import { MOST } from '../config.js';
import { shareIn, shareOut } from '../prep/share.js';

/* Prep has a folder of its own; anything else belongs to the project that is open */
const agentOf = (app, url) => (url.searchParams.get('of') === 'prep' ? app.prep.agent : app.now?.agent);

/* Everything the page sends, or null when that is more than most */
function bytesOf(req, most, done) {
  const parts = [];
  let size = 0;
  req.on('data', (part) => {
    size += part.length;
    if (size <= most) parts.push(part);
    else parts.length = 0; // read on to the end, so the page hears why
    if (size > 4 * most) req.destroy();
  });
  req.on('end', () => done(size > most ? null : Buffer.concat(parts)));
}

export function takeUpload(app, req, url, { no, run }) {
  const agent = agentOf(app, url);
  if (!agent) return no(409, 'No project is open');
  bytesOf(req, MOST.upload, (bytes) =>
    run(() => (bytes ? keepUpload(agent, url.searchParams.get('name'), bytes) : { why: 'big' })),
  );
}

/* As text inside the file, bytes take a third more */
export const takeProject = (app, req, { run }) =>
  bytesOf(req, MOST.share * 1.5, (bytes) =>
    run(() => (bytes ? shareIn(app.prep, bytes.toString('utf8')) : { why: 'big' })),
  );

export function giveProject(app, url, { reply, run }) {
  const made = shareOut(app.prep, {
    prep: url.searchParams.get('prep'),
    memos: url.searchParams.has('memos'),
  });
  return made.text ? reply(200, 'application/octet-stream', made.text) : run(() => made);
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
