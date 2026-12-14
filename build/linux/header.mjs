#!/usr/bin/env node
// The "warp speed" title shown when Constellation starts in a terminal. Run by the launcher:
//   header.mjs [version]      prints the best version this terminal can show (nothing when piped)
// Levels, best first. CONSTELLATION_HEADER picks one by name, or "off":
//   fine    2x3 pixels per character, full color   terminals known to draw these characters themselves
//   color   2x2 pixels per character, full color   any other full-color terminal
//   256     the same in 256 colors                 older terminals, screen, many SSH sessions
//   basic   block letters in 16 colors             the Linux console, very old terminals
//   plain   block letters, no color                NO_COLOR, single-color terminals
//   ascii   # and - only                           terminals without UTF-8
//   line    one line of text                       narrow windows, TERM=dumb
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

export const LEVELS = ['fine', 'color', '256', 'basic', 'plain', 'ascii', 'line'];
const WIDTH = 78, ROWS = 13, WORD = 'CONSTELLATION';

export function pickLevel(out = process.stdout, env = process.env) {
  const want = env.CONSTELLATION_HEADER;
  if (want === 'off' || !out.isTTY) return 'off';
  if (LEVELS.includes(want)) return want;
  const term = env.TERM || '';
  if (!term || term === 'dumb' || (out.columns || 80) < WIDTH + 1) return 'line';
  if (!/utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '')) return 'ascii';
  if (env.NO_COLOR) return 'plain';
  if (term === 'linux') return 'basic';   // its font has the half blocks, not the quarter ones
  if (/^vt\d/.test(term)) return 'plain';
  if (/^(xterm-ghostty|xterm-kitty|foot)/.test(term)) return 'fine';   // also over SSH, where COLORTERM is lost
  const depth = out.getColorDepth(env);
  if (depth >= 24) {
    return /^(ghostty|WezTerm)$/.test(env.TERM_PROGRAM || '') && !/^(tmux|screen)/.test(term) ? 'fine' : 'color';
  }
  return depth >= 8 ? '256' : depth >= 4 ? 'basic' : 'plain';
}

// ── the picture ─────────────────────────────────────────────────────
// Units: one character is 1 wide and 2 tall. Letter strokes are whole pixels at each level, so they stay crisp.
const SIZES = {
  fine: { nx: 2, ny: 3, stroke: 1.5, bar: 4 / 3, tall: 28 / 3, top: 8 },
  color: { nx: 2, ny: 2, stroke: 1.5, bar: 2, tall: 10, top: 8 },
  half: { nx: 1, ny: 2, stroke: 2, bar: 2, tall: 10, top: 8 },
};
const SKY = [[0, [13, 4, 32]], [0.65, [50, 10, 84]], [1, [120, 20, 110]]];
const TITLE = [[0, [255, 255, 255]], [0.42, [90, 220, 255]], [0.5, [130, 120, 240]], [0.58, [255, 70, 180]], [1, [255, 220, 240]]];
// 256 colors have no dark purples: a flat navy instead of a fade with a visible seam.
const SKY256 = [[0, [0, 0, 95]], [1, [0, 0, 95]]];
const EDGE = [16, 4, 36], STREAK = [90, 220, 255];
const mix = (a, b, t) => a.map((x, i) => x + (b[i] - x) * Math.max(0, Math.min(1, t)));
function ramp(stops, t) {
  for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) return mix(stops[i - 1][1], stops[i][1], (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]));
  return stops.at(-1)[1];
}
// Light trails: [row, start, length, brightness]. Stars: [x, y]. Four-point stars, as in the logo: [x, y, size].
const TRAILS = [[0, 20, 24, 0.5], [1, 37, 19, 0.7], [2, 10, 28, 0.6], [2, 50, 27, 0.7], [3, 44, 14, 0.45],
  [15, 1, 29, 0.8], [15, 61, 17, 0.7], [16, 2, 10, 0.5], [17, 26, 29, 0.8], [18, 14, 28, 0.6], [18, 47, 18, 0.7]];
const STARS = [[4, 1.5], [15, 1], [25, 5], [31, 1], [47, 5], [59, 1], [64, 5.5], [76, 1], [2, 6.5], [19, 23.5], [57, 23], [72, 21], [8, 22]];
const BIG_STARS = [[7.75, 3.7, 2.4], [70.75, 3.7, 2.6]];

function makeTitle(s) {
  const { stroke: T, bar: B, tall: H } = s, L = 5, px = 1 / s.nx, py = 2 / s.ny;
  const glyph = (c, u, v) => {
    const w = c === 'I' ? T : L;
    if (c === 'I') return true;
    const l = u < T, r = u > w - T, t = v < B, b = v > H - B, m = Math.abs(v - H / 2) < B / 2;
    const cut = (x, y) => s.nx > 1 && x < px && y < py;   // angular corners
    if ('COSA'.includes(c) && cut(u, v)) return false;
    if ('OA'.includes(c) && cut(w - u, v)) return false;
    if ('CO'.includes(c) && cut(u, H - v)) return false;
    if ('OS'.includes(c) && cut(w - u, H - v)) return false;
    switch (c) {
      case 'C': return l || t || b;
      case 'O': return l || r || t || b;
      case 'L': return l || b;
      case 'E': return l || t || b || (m && u < 4);
      case 'T': { const at = Math.floor((w - T) / 2 / px) * px; return t || (u >= at && u < at + T); }
      case 'S': return t || b || m || (l && v < H / 2) || (r && v > H / 2);
      case 'A': { const at = s.nx > 1 ? H / 2 : H / 2 - B / 2; return l || r || t || (v > at && v < at + B); }
      default: {   // N
        if (s.nx === 1) return ['##  #', '### #', '#####', '## ##', '##  #'][Math.min(4, Math.floor(v / 2))][Math.floor(u)] === '#';
        const at = 1 + 0.5 * Math.floor(v / H * 6);
        return l || r || (u >= at && u < at + 1);
      }
    }
  };
  const slant = (v) => Math.floor((H - v - 1e-6) / 2) * (s.nx > 1 ? 0.5 : 1);
  const left = s.nx > 1 ? 1.5 : 0;
  const inside = (x, y) => {
    const v = y - s.top;
    if (v < 0 || v > H) return false;
    let u = x - left - slant(v);
    for (const c of WORD) {
      const w = c === 'I' ? T : L;
      if (u < 0) return false;
      if (u < w) return glyph(c, u, v);
      u -= w + 1;
    }
    return false;
  };
  const near = [[px, 0], [-px, 0], [2 * px, 0], [-2 * px, 0], [0, py], [0, -py], [px, py], [-px, py], [px, -py], [2 * px, 2 * py]];
  return { px, py, inside, edge: (x, y) => near.some(([a, b]) => inside(x - a, y - b)), shade: (y) => ramp(TITLE, (y - s.top) / H) };
}

function pixel(x, y, title, sky) {
  const same = (a, b, size) => Math.floor(a / size) === Math.floor(b / size);   // trails and stars fill whole pixels
  if (title.inside(x, y)) return title.shade(y);
  if (title.edge(x, y)) return EDGE;
  for (const [sx, sy, r] of BIG_STARS) if (Math.sqrt(Math.abs(x - sx) / r) + Math.sqrt(Math.abs(y - sy) / r) < 1) return [255, 255, 255];
  let c = ramp(sky, y / (ROWS * 2 + 4));
  for (const [row, a, n, bright] of TRAILS) {
    const mid = row * 4 / 3 + 2 / 3;
    if (x > a && x < a + n && same(y, mid, title.py)) c = mix(c, STREAK, bright * (x - a) / n);
  }
  for (const [sx, sy] of STARS) if (same(x, sx, title.px) && same(y, sy, title.py)) c = mix(c, [255, 255, 255], 0.8);
  return c;
}

const dist = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const mean = (list) => [0, 1, 2].map((i) => list.reduce((t, c) => t + c[i], 0) / list.length);
const QUARTERS = ' ▘▝▀▖▌▞▛▗▚▐▜▄▙▟█';
function block(ny, m) {
  if (ny === 2) return QUARTERS[m];
  if (m === 0 || m === 63) return m ? '█' : ' ';
  if (m === 21 || m === 42) return m === 21 ? '▌' : '▐';
  return String.fromCodePoint(0x1FB00 + m - 1 - (m > 21) - (m > 42));
}
// Nearest of the 256 standard colors (the 6x6x6 cube or the gray steps).
function near256(c) {
  const steps = [0, 95, 135, 175, 215, 255];
  const i = c.map((v) => steps.reduce((best, s, k) => (Math.abs(s - v) < Math.abs(steps[best] - v) ? k : best), 0));
  const g = Math.max(0, Math.min(23, Math.round((mean([c]).reduce((a, b) => a + b) / 3 - 8) / 10)));
  const gray = Array(3).fill(8 + g * 10);
  return dist(c, gray) < dist(c, i.map((k) => steps[k])) ? 232 + g : 16 + 36 * i[0] + 6 * i[1] + i[2];
}

// Every character gets two colors: its pixels are split into a light and a dark group.
function drawColor(level) {
  const s = SIZES[level === 'fine' ? 'fine' : 'color'], title = makeTitle(s), sky = level === '256' ? SKY256 : SKY, lines = [];
  const code = (c, layer) => (level === '256' ? `${layer};5;${near256(c)}` : `${layer};2;${c.map(Math.round).join(';')}`);
  for (let row = 0; row < ROWS; row++) {
    let line = '', last = '';
    for (let col = 0; col < WIDTH; col++) {
      const px = [];
      for (let j = 0; j < s.ny; j++) for (let i = 0; i < s.nx; i++) {
        const around = [];
        for (const a of [0.25, 0.75]) for (const b of [0.17, 0.5, 0.83]) around.push(pixel(col + (i + a) / s.nx, 2 * (row + (j + b) / s.ny), title, sky));
        px.push(mean(around));
      }
      const light = px.map((c) => 0.3 * c[0] + 0.6 * c[1] + 0.1 * c[2]);
      let a = px[light.indexOf(Math.max(...light))], b = px[light.indexOf(Math.min(...light))], on = [];
      for (let k = 0; k < 3; k++) {
        on = px.map((c) => dist(c, a) < dist(c, b));
        const A = px.filter((_, n) => on[n]), B = px.filter((_, n) => !on[n]);
        if (A.length) a = mean(A);
        if (B.length) b = mean(B);
      }
      const colors = `\x1b[${code(a, 38)};${code(b, 48)}m`;
      line += (colors === last ? '' : colors) + block(s.ny, on.reduce((m, o, n) => m + (o ? 1 << n : 0), 0));
      last = colors;
    }
    lines.push(`${line}\x1b[0m`);
  }
  return lines;
}

// Letters and trails only, one character at a time, for terminals with few colors or none.
function drawSimple(level) {
  const title = makeTitle(SIZES.half), ascii = level === 'ascii', lines = [];
  const trails = { 0: [[18, 22], [52, 14]], 1: [[6, 26], [44, 28]], 2: [[30, 18]], 9: [[2, 30], [46, 16]], 10: [[20, 34]] };
  const stars = { 0: [8, 72], 1: [38], 2: [4, 66], 9: [38, 70], 10: [10, 64] };
  const letters = [97, 96, 94, 95, 97];   // white, cyan, blue, pink, white
  for (let row = 0; row < 11; row++) {
    const text = Array(WIDTH).fill(' '), kind = Array(WIDTH).fill(0);
    for (const [a, n] of trails[row] || []) for (let i = 0; i < n; i++) if (i > n / 3 || i % 3) { text[a + i] = ascii ? (i > n / 2 ? '=' : '-') : '─'; kind[a + i] = 1; }
    for (const x of stars[row] || []) { text[x] = ascii ? '+' : '*'; kind[x] = 2; }
    if (row > 2 && row < 9) {
      for (let x = 0; x < WIDTH; x++) {
        const up = title.inside(x + 0.5, 2 * row + 2.5), down = title.inside(x + 0.5, 2 * row + 3.5);
        if (up || down) { text[x] = ascii ? '#' : up && down ? '█' : up ? '▀' : '▄'; kind[x] = 3; }
      }
    }
    if (level !== 'basic') { lines.push(text.join('').trimEnd()); continue; }
    let line = '\x1b[40m', last = -1;
    text.forEach((t, x) => { if (kind[x] !== last && t !== ' ') { line += `\x1b[${[37, 36, 97, letters[Math.max(0, Math.min(4, row - 3))]][kind[x]]}m`; last = kind[x]; } line += t; });
    lines.push(`${line}\x1b[0m`);
  }
  return lines;
}

export function header(level, version = '') {
  const v = version ? `v${version}` : '';
  if (level === 'off') return '';
  if (level === 'line') return `CONSTELLATION ${v}`.trim() + '\n';
  const art = level === 'plain' || level === 'ascii' || level === 'basic' ? drawSimple(level) : drawColor(level);
  return `${art.join('\n')}\n${`  Student outreach dashboard  ${v}`.trimEnd()}\n\n`;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.stdout.write(header(pickLevel(), process.argv[2]));
}
