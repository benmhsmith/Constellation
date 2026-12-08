// Tiny file store: JSON files and JSON-lines logs in one folder.
// Writes go to a temp file first and are renamed, so a crash never leaves half a file.
import fs from 'node:fs';
import path from 'node:path';

export function store(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const p = (name) => path.join(dir, name);
  return {
    read(name, fallback) {
      try {
        return JSON.parse(fs.readFileSync(p(name), 'utf8'));
      } catch {
        return fallback;
      }
    },
    write(name, value) {
      const tmp = p(`${name}.${process.pid}.tmp`);
      fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
      fs.renameSync(tmp, p(name));
    },
    append(name, obj) {
      fs.appendFileSync(p(name), JSON.stringify(obj) + '\n');
    },
    lines(name) {
      try {
        return fs
          .readFileSync(p(name), 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((l) => JSON.parse(l));
      } catch {
        return [];
      }
    },
  };
}

// Local date/time of this computer, so "today" (ActivityDate, history) is your day, not UTC.
export function today() {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}
export function nowStamp() {
  const d = new Date();
  const z = (n) => String(n).padStart(2, '0');
  return `${today()} ${z(d.getHours())}:${z(d.getMinutes())}`;
}
