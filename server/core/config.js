// Settings come from two places, merged in this order:
//   1. config/config.yaml        hand-edited file (CONFIG_FILE; on Windows: C:\Users\<you>\Constellation\config)
//   2. data/settings.json        whatever you change in the Settings view (wins over the file)
// Both are re-read when they change, so edits apply on the next browser refresh.
import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

const FILE = process.env.CONFIG_FILE || path.resolve('config/config.yaml');
const DATA = process.env.DATA_DIR || path.resolve('data');
const SETTINGS = path.join(DATA, 'settings.json');
let cached = null;
let stamp = '';

const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
// Objects merge key by key; lists and plain values are replaced whole.
export function merge(base, over) {
  if (!isObj(base) || !isObj(over)) return over === undefined ? base : over;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = isObj(v) && isObj(base[k]) ? merge(base[k], v) : v;
  }
  return out;
}

const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };

export function getSettings() {
  try {
    const j = JSON.parse(fs.readFileSync(SETTINGS, 'utf8'));
    return isObj(j) ? j : {};
  } catch {
    return {};
  }
}

// Replaces the top-level sections you pass (config, reports, components, pages, nav, setup); keeps the rest.
export function saveSettings(patch) {
  fs.mkdirSync(DATA, { recursive: true });
  const next = { v: 1, ...getSettings(), ...patch };
  const tmp = `${SETTINGS}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, SETTINGS);
  cached = null;
  return next;
}

export function getConfig() {
  const now = `${mtime(FILE)}|${mtime(SETTINGS)}`;
  if (!cached || now !== stamp) {
    const file = YAML.parse(fs.readFileSync(FILE, 'utf8')) ?? {};
    cached = merge(file, getSettings().config || {});
    stamp = now;
  }
  return cached;
}

export const CONFIG_FILE = FILE;
export const SETTINGS_FILE = SETTINGS;
