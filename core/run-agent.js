'use strict';

/* Starts Claude Code or Codex, hands over the message, and passes on what it says, one event at a time.
   What the events mean is different for each: see claude.js and codex.js. */
const path = require('path');
const programs = require('./programs.js');
const { MOST, WAIT } = require('./config.js');
const { atMost } = require('./shared/values.js');

/** What every run ends with. */
const result = () => ({ session: null, text: '', all: '', error: null, denied: [], touched: [] });

/**
 * live, key  where the running program is kept, so it can be stopped
 * out        what the run ends with. read(event) fills it in, end(code, errors) finishes it
 */
function runAgent({ name, args, cwd, input, live, key, out, read, end }) {
  return new Promise((done) => {
    const child = programs.start(name, args, { cwd, stdio: ['pipe', 'pipe', 'pipe'] });
    if (!child) return done({ ...out, error: 'missing' });
    live.set(key, child);
    let rest = '';
    let errors = '';
    let over = false;

    const line = (text) => {
      let event;
      try {
        event = JSON.parse(text);
      } catch {
        return; // not everything a program prints is an event
      }
      read(event);
    };

    const finish = (code) => {
      if (over) return;
      over = true;
      live.delete(key);
      end(code, errors, !!child.stoppedByUser);
      done(out);
    };

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (text) => {
      const lines = (rest + text).split('\n');
      rest = lines.pop();
      lines.forEach(line);
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (text) => {
      errors = (errors + text).slice(-MOST.errors);
    });
    child.on('error', () => {
      out.error = 'missing';
      finish(1);
    });
    child.on('close', (code) => {
      if (rest.trim()) line(rest);
      finish(code);
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

/** Remembers what an answer is doing right now, and tells the page a few times a second. */
function progress(answer, tell) {
  const soon = atMost(WAIT.progress, tell);
  return (doing) => {
    answer.doing = doing;
    soon();
  };
}

/** A file an agent named, as a path from the project root. null when it is outside the project. */
function inProject(root, file) {
  if (!file) return null;
  const rel = path.relative(root, path.resolve(root, file)).split(path.sep).join('/');
  return rel && !rel.startsWith('..') ? rel : null;
}

module.exports = { runAgent, result, progress, inProject };
