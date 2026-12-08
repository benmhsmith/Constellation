// Docs panel: your own files kept inside Constellation (data/docs). Drop, view, delete.
// PDFs, images and text open in the browser; everything else downloads.
// Served files get a sandbox CSP and nosniff, so a dropped file can't run code in Constellation.
import { Router } from 'express';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { log } from '../../server/core/log.js';

export const meta = { title: 'Docs' };

const INLINE = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.csv': 'text/plain; charset=utf-8',
};

function httpErr(status, msg) {
  return Object.assign(new Error(msg), { status });
}

// Keep a readable name but nothing that can escape the folder or confuse Windows.
function safeName(raw) {
  let n = path.basename(String(raw || '')).normalize('NFC');
  n = n.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '').trim().slice(0, 150);
  if (!n) throw httpErr(400, 'Bad file name');
  return n;
}

export function router(ctx) {
  const r = Router();
  const dir = path.join(ctx.dataDir, 'files');
  fs.mkdirSync(dir, { recursive: true });
  const maxMb = () => Number(ctx.config().maxUploadMb || 50);
  const fileOf = (name) => {
    const p = path.join(dir, safeName(name));
    if (path.dirname(p) !== dir) throw httpErr(400, 'Bad file name');
    return p;
  };

  r.get('/list', (req, res) => {
    const files = fs.readdirSync(dir, { withFileTypes: true })
      .filter((d) => d.isFile())
      .map((d) => {
        const st = fs.statSync(path.join(dir, d.name));
        return { name: d.name, size: st.size, modified: st.mtimeMs, inline: !!INLINE[path.extname(d.name).toLowerCase()] };
      })
      .sort((a, b) => b.modified - a.modified);
    res.json({ files, maxMb: maxMb() });
  });

  // Upload: raw body, file name in X-Filename (URI-encoded). Never overwrites: adds " (2)" etc.
  r.post('/upload', (req, res, next) => express.raw({ type: () => true, limit: `${maxMb()}mb` })(req, res, next), (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw httpErr(400, 'Empty file');
    let name = safeName(decodeURIComponent(req.get('X-Filename') || ''));
    const ext = path.extname(name);
    const stem = name.slice(0, name.length - ext.length);
    for (let i = 2; fs.existsSync(path.join(dir, name)); i++) name = `${stem} (${i})${ext}`;
    fs.writeFileSync(path.join(dir, name), req.body, { flag: 'wx' });
    log(`docs: added a file (${req.body.length} bytes)`);
    res.json({ ok: true, name });
  });

  r.get('/file/:name', (req, res) => {
    const p = fileOf(req.params.name);
    if (!fs.existsSync(p)) throw httpErr(404, 'Not found');
    const type = INLINE[path.extname(p).toLowerCase()];
    const download = req.query.download === '1' || !type;
    res.set({
      'Content-Type': type || 'application/octet-stream',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(path.basename(p))}`,
      'Content-Security-Policy': 'sandbox; default-src \'none\'; img-src \'self\'; style-src \'unsafe-inline\'; object-src \'self\'; plugin-types application/pdf',
      'X-Content-Type-Options': 'nosniff',
    });
    if (type === 'application/pdf') res.removeHeader('Content-Security-Policy'); // Chrome's PDF viewer needs to run; PDFs can't reach this app's pages
    fs.createReadStream(p).pipe(res);
  });

  r.delete('/file/:name', (req, res) => {
    const p = fileOf(req.params.name);
    fs.rmSync(p, { force: true });
    res.json({ ok: true });
  });

  return r;
}
