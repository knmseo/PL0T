'use strict';

/* PL0T's own files. Only you can read them, and a crash halfway never leaves half a file. */
const fs = require('fs');
const path = require('path');

const FOLDER = { recursive: true, mode: 0o700 };
const FILE = { mode: 0o600 };

const makeDir = (dir) => fs.mkdirSync(dir, FOLDER);

/** What is in a JSON file, or `none` when it isn't there or can't be read. */
function readJson(file, none = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) ?? none;
  } catch {
    return none;
  }
}

function writeText(file, text) {
  makeDir(path.dirname(file));
  fs.writeFileSync(file, text, FILE);
}

/** Writes next to the old file first, then takes its place in one move. */
function writeJson(file, value) {
  const next = `${file}.new`;
  writeText(next, JSON.stringify(value));
  fs.renameSync(next, file);
}

module.exports = { makeDir, readJson, writeText, writeJson };
