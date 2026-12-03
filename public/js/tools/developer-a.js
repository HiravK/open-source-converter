// Developer tools, part A: encoders, parsers, generators, HTTP helpers and reference tables.
import { h, panel, row, cols, field, input, num, textarea, select, checkbox, button, copyBtn, copy, actions, out, kv, table, stats, note, errorBox, busy, textTool, opt, fileDrop, download, readBuffer, fmtBytes, bufToHex, bufToB64, b64ToBuf, randInt, every, onLeave, clear, color, toast } from '../ui.js';
import { lib } from '../libs.js';

/* ======================= shared helpers ======================= */
const enc = new TextEncoder();
const utf8 = (s) => enc.encode(s);
const fromUtf8 = (b) => new TextDecoder().decode(b);
const live = (els, fn) => els.forEach(e => { e.addEventListener('input', fn); e.addEventListener('change', fn); });
const mono = (t) => h('span', { class: 'mono' }, t);
const sq = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r') + "'";
const ind = (s, n) => s.replace(/\n/g, '\n' + ' '.repeat(n));
const b64uToBytes = (s) => { s = s.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, ''); while (s.length % 4) s += '='; return b64ToBuf(s); };
const pad = (n, w = 2) => String(n).padStart(w, '0');
const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');

function clickCode(text, label) {
  return h('code', { class: 'mono', title: 'Click to copy', style: { cursor: 'pointer', wordBreak: 'break-all' }, onclick: () => copy(text) }, label ?? text);
}
function resultBox(root) { const o = out(); root.append(o); return o; }

/** Filterable reference table. rows: arrays of strings. render(row) may return cells (strings or Nodes). */
function refTable(root, { headers, rows, render, filterCol, placeholder = 'Filter…', limit = 1500, extra = [] }) {
  const q = input({ type: 'search', placeholder });
  const sel = filterCol ? select([['', 'All'], ...filterCol.options], '') : null;
  const body = h('div'); const count = h('span', { class: 'note' });
  const draw = () => {
    const t = q.value.trim().toLowerCase();
    const list = rows.filter(r => (!sel || !sel.value || r[filterCol.col] === sel.value) && (!t || r.join(' ').toLowerCase().includes(t)));
    count.textContent = `${list.length} of ${rows.length}`;
    clear(body);
    if (!list.length) body.append(note('Nothing matches that filter.'));
    else body.append(table(headers, list.slice(0, limit).map(r => render ? render(r) : r)));
  };
  live([q, ...(sel ? [sel] : [])], draw);
  root.append(panel(row(field('Filter', q), sel ? field(filterCol.label, sel) : null, ...extra)), count, body);
  draw();
  return { draw, q };
}

/* ---------- colour helpers ---------- */
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
function parseColor(str) {
  str = String(str || '').trim();
  if (!str) return null;
  const m = str.match(/^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)(?:deg)?(?:\s*\/\s*([\d.]+)(%?))?\s*\)$/i);
  if (m) {
    const L = parseFloat(m[1]) / (m[2] ? 100 : 1), C = parseFloat(m[3]), H = parseFloat(m[4]) * Math.PI / 180;
    const a = C * Math.cos(H), b = C * Math.sin(H);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, mm = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
    const lin = [4.0767416621 * l - 3.3077115913 * mm + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * mm - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * mm + 1.7076147010 * s];
    const g = lin.map(v => { v = clamp(v, 0, 1); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)); });
    return { r: g[0], g: g[1], b: g[2], a: m[5] ? parseFloat(m[5]) / (m[6] ? 100 : 1) : 1 };
  }
  const ctx = document.createElement('canvas').getContext('2d');
  const probe = (s, base) => { ctx.fillStyle = base; ctx.fillStyle = s; return ctx.fillStyle; };
  const v = probe(str, '#010203');
  if (v === '#010203' && probe(str, '#fefdfc') === '#fefdfc') return null;
  let r;
  if ((r = v.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i))) return { r: parseInt(r[1], 16), g: parseInt(r[2], 16), b: parseInt(r[3], 16), a: 1 };
  if ((r = v.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?\s*\)$/))) return { r: +r[1], g: +r[2], b: +r[3], a: r[4] == null ? 1 : +r[4] };
  if ((r = v.match(/^color\(srgb ([\d.]+) ([\d.]+) ([\d.]+)(?: \/ ([\d.]+))?\)$/))) return { r: Math.round(r[1] * 255), g: Math.round(r[2] * 255), b: Math.round(r[3] * 255), a: r[4] == null ? 1 : +r[4] };
  return null;
}
const toHex = ({ r, g, b, a }) => '#' + [r, g, b].map(v => hex(Math.round(v))).join('').toLowerCase() + (a < 1 ? hex(Math.round(a * 255)).toLowerCase() : '');
function toHsl({ r, g, b }) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let hh = 0, s = 0; const l = (mx + mn) / 2;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360; }
  return { h: hh, s: s * 100, l: l * 100 };
}
function toHsv({ r, g, b }) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let hh = 0;
  if (d) { hh = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; if (hh < 0) hh += 360; }
  return { h: hh, s: mx ? d / mx * 100 : 0, v: mx * 100 };
}
function toOklch({ r, g, b }) {
  const lin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;
  let H = Math.atan2(bb, a) * 180 / Math.PI; if (H < 0) H += 360;
  return { l: L, c: Math.hypot(a, bb), h: Math.hypot(a, bb) < 0.0002 ? 0 : H };
}
function relLum({ r, g, b }) {
  const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function contrast(c1, c2) { const a = relLum(c1), b = relLum(c2); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); }
function flatten(c, bg = { r: 255, g: 255, b: 255 }) { return { r: c.r * c.a + bg.r * (1 - c.a), g: c.g * c.a + bg.g * (1 - c.a), b: c.b * c.a + bg.b * (1 - c.a), a: 1 }; }

/* ---------- MD5 (pure JS, Web Crypto has none) ---------- */
function md5(bytes) {
  const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) >>> 0);
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  const len = bytes.length, total = (((len + 8) >> 6) + 1) * 64;
  const buf = new Uint8Array(total); buf.set(bytes); buf[len] = 0x80;
  const dv = new DataView(buf.buffer); dv.setUint32(total - 8, (len * 8) >>> 0, true); dv.setUint32(total - 4, Math.floor(len / 536870912) >>> 0, true);
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  const M = new Array(16);
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) M[i] = dv.getUint32(o + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0;
      A = D; D = C; C = B;
      const sh = S[(i >> 4) * 4 + (i % 4)];
      B = (B + ((F << sh) | (F >>> (32 - sh)))) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  const res = new Uint8Array(16), rv = new DataView(res.buffer);
  [a0, b0, c0, d0].forEach((v, i) => rv.setUint32(i * 4, v >>> 0, true));
  return res;
}
async function digest(algo, bytes) {
  if (algo === 'MD5') return md5(bytes);
  return new Uint8Array(await crypto.subtle.digest(algo, bytes));
}
async function hmac(algo, keyBytes, bytes) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: algo }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, bytes));
}

/* ---------- time ---------- */
function relTime(ms) {
  const d = ms - Date.now(), a = Math.abs(d);
  const units = [['year', 31557600000], ['month', 2629800000], ['day', 86400000], ['hour', 3600000], ['minute', 60000], ['second', 1000]];
  for (const [n, v] of units) if (a >= v) { const k = Math.floor(a / v); return d > 0 ? `in ${k} ${n}${k > 1 ? 's' : ''}` : `${k} ${n}${k > 1 ? 's' : ''} ago`; }
  return 'just now';
}
const tzList = () => { try { return Intl.supportedValuesOf('timeZone'); } catch { return ['UTC', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/London', 'Europe/Paris', 'Europe/Berlin', 'Asia/Kolkata', 'Asia/Dubai', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney']; } };
const fmtIn = (date, tz, extra = {}) => new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'long', timeZone: tz, ...extra }).format(date);

/* ---------- cron ---------- */
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), DOWS = 'sun mon tue wed thu fri sat'.split(' ');
function parseCronField(txt, min, max, names, nameBase = 0) {
  const set = new Set();
  const val = (x) => {
    if (names) { const i = names.indexOf(x.toLowerCase()); if (i >= 0) return i + nameBase; }
    const n = /^\d+$/.test(x) ? parseInt(x, 10) : NaN;
    if (isNaN(n) || n < min || n > max) throw new Error(`"${x}" is out of range (${min}-${max})`);
    return n;
  };
  for (const part of txt.split(',')) {
    const [rng, st] = part.split('/'); const step = st == null ? 1 : parseInt(st, 10);
    if (!(step > 0)) throw new Error(`Bad step in "${part}"`);
    let a, b;
    if (rng === '*' || rng === '?') { a = min; b = max; }
    else { const m = rng.split('-'); a = val(m[0]); b = m.length > 1 ? val(m[1]) : st != null ? max : a; }
    for (let i = a; i <= b; i += step) set.add(i);
  }
  return [...set].sort((x, y) => x - y);
}
function cronNext(expr, n, utc, from = Date.now()) {
  const alias = { '@yearly': '0 0 1 1 *', '@annually': '0 0 1 1 *', '@monthly': '0 0 1 * *', '@weekly': '0 0 * * 0', '@daily': '0 0 * * *', '@midnight': '0 0 * * *', '@hourly': '0 * * * *' };
  let f = (alias[expr.trim().toLowerCase()] || expr).trim().split(/\s+/);
  if (f.length === 6) { /* seconds first */ } else if (f.length === 5) f.unshift('0'); else throw new Error('Next-run preview supports 5 fields (or 6 with leading seconds)');
  if (/[LW#]/i.test(f.join(' ').replace(/(jan|mon|wed|thu|sat|sun)/gi, ''))) throw new Error('Quartz specials (L, W, #) are described but not previewed');
  const sec = parseCronField(f[0], 0, 59), min = parseCronField(f[1], 0, 59), hrs = parseCronField(f[2], 0, 23);
  const dom = parseCronField(f[3], 1, 31), mon = parseCronField(f[4], 1, 12, MONTHS, 1);
  const dow = [...new Set(parseCronField(f[5], 0, 7, DOWS, 0).map(x => x % 7))];
  const domStar = /^[*?]/.test(f[3]), dowStar = /^[*?]/.test(f[5]);
  const mk = (y, mo, d, hh, mi, s) => utc ? Date.UTC(y, mo, d, hh, mi, s) : new Date(y, mo, d, hh, mi, s).getTime();
  const base = new Date(from), g = utc ? { y: base.getUTCFullYear(), m: base.getUTCMonth(), d: base.getUTCDate() } : { y: base.getFullYear(), m: base.getMonth(), d: base.getDate() };
  const res = [];
  for (let off = 0; off < 366 * 8 && res.length < n; off++) {
    const day = new Date(mk(g.y, g.m, g.d + off, 12, 0, 0));
    const Y = utc ? day.getUTCFullYear() : day.getFullYear(), M = utc ? day.getUTCMonth() : day.getMonth(), D = utc ? day.getUTCDate() : day.getDate(), W = utc ? day.getUTCDay() : day.getDay();
    if (!mon.includes(M + 1)) continue;
    const dOk = dom.includes(D), wOk = dow.includes(W);
    const ok = domStar && dowStar ? true : domStar ? wOk : dowStar ? dOk : (dOk || wOk);
    if (!ok) continue;
    for (const hh of hrs) for (const mi of min) for (const s of sec) {
      const t = mk(Y, M, D, hh, mi, s);
      if (t > from && res.length < n) res.push(t);
    }
  }
  return res;
}

/* ---------- shell / curl ---------- */
function shellSplit(s) {
  s = s.replace(/\\\r?\n/g, ' ');
  const outp = []; let cur = '', has = false, i = 0;
  const esc = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"' };
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { if (has) { outp.push(cur); cur = ''; has = false; } i++; continue; }
    has = true;
    if (ch === "'") { const j = s.indexOf("'", i + 1), e = j < 0 ? s.length : j; cur += s.slice(i + 1, e); i = e + 1; }
    else if (ch === '$' && s[i + 1] === "'") {
      i += 2;
      while (i < s.length && s[i] !== "'") {
        if (s[i] === '\\') { const n = s[i + 1]; if (n === 'x') { cur += String.fromCharCode(parseInt(s.substr(i + 2, 2), 16)); i += 4; } else if (n === 'u') { cur += String.fromCharCode(parseInt(s.substr(i + 2, 4), 16)); i += 6; } else { cur += esc[n] ?? n; i += 2; } }
        else cur += s[i++];
      }
      i++;
    } else if (ch === '"') {
      i++;
      while (i < s.length && s[i] !== '"') { if (s[i] === '\\' && '"\\$`'.includes(s[i + 1])) { cur += s[i + 1]; i += 2; } else cur += s[i++]; }
      i++;
    } else if (ch === '\\') { cur += s[i + 1] ?? ''; i += 2; }
    else { cur += ch; i++; }
  }
  if (has) outp.push(cur);
  return outp;
}
function parseCurl(cmd) {
  const tk = shellSplit(cmd.trim().replace(/^\$\s*/, ''));
  if (!tk.length) throw new Error('Paste a curl command');
  if (/^curl(\.exe)?$/i.test(tk[0])) tk.shift();
  const r = { method: '', url: '', headers: [], data: [], form: [], user: null, get: false, head: false };
  const takes = new Set(['-X', '--request', '-H', '--header', '-d', '--data', '--data-raw', '--data-binary', '--data-ascii', '--data-urlencode', '-F', '--form', '--form-string', '-u', '--user', '-A', '--user-agent', '-e', '--referer', '-b', '--cookie', '--url', '-o', '--output', '-m', '--max-time', '--connect-timeout', '-x', '--proxy', '--retry', '-w', '--write-out', '-T', '--upload-file', '--cacert', '--cert', '--key', '-c', '--cookie-jar', '--json']);
  for (let i = 0; i < tk.length; i++) {
    let t = tk[i], v;
    if (t.startsWith('--') && t.includes('=')) { v = t.slice(t.indexOf('=') + 1); t = t.slice(0, t.indexOf('=')); }
    else if (/^-[XHdFuAebmoxwTc]./.test(t) && !t.startsWith('--')) { v = t.slice(2); t = t.slice(0, 2); }
    else if (takes.has(t)) v = tk[++i];
    if (takes.has(t)) {
      if (v == null) continue;
      switch (t) {
        case '-X': case '--request': r.method = v.toUpperCase(); break;
        case '-H': case '--header': { const k = v.indexOf(':'); if (k > 0) r.headers.push([v.slice(0, k).trim(), v.slice(k + 1).trim()]); break; }
        case '-d': case '--data': case '--data-raw': case '--data-binary': case '--data-ascii': r.data.push(v); break;
        case '--json': r.data.push(v); if (!r.headers.some(x => /^content-type$/i.test(x[0]))) r.headers.push(['Content-Type', 'application/json']); if (!r.headers.some(x => /^accept$/i.test(x[0]))) r.headers.push(['Accept', 'application/json']); break;
        case '--data-urlencode': { const k = v.indexOf('='); r.data.push(k < 0 ? encodeURIComponent(v) : v.slice(0, k) + '=' + encodeURIComponent(v.slice(k + 1))); break; }
        case '-F': case '--form': case '--form-string': { const k = v.indexOf('='); if (k > 0) r.form.push([v.slice(0, k), v.slice(k + 1)]); break; }
        case '-u': case '--user': r.user = v; break;
        case '-A': case '--user-agent': r.headers.push(['User-Agent', v]); break;
        case '-e': case '--referer': r.headers.push(['Referer', v]); break;
        case '-b': case '--cookie': r.headers.push(['Cookie', v]); break;
        case '--url': r.url = v; break;
        default: break;
      }
    } else if (t === '-I' || t === '--head') r.head = true;
    else if (t === '-G' || t === '--get') r.get = true;
    else if (t.startsWith('-') && t.length > 1) { if (/^-[a-zA-Z]*I[a-zA-Z]*$/.test(t)) r.head = true; if (/^-[a-zA-Z]*G[a-zA-Z]*$/.test(t)) r.get = true; }
    else if (!r.url) r.url = t;
  }
  if (!r.url) throw new Error('No URL found in the command');
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(r.url)) r.url = 'http://' + r.url;
  let body = r.data.join('&');
  if (r.get && body) { r.url += (r.url.includes('?') ? '&' : '?') + body; body = ''; }
  if (r.user != null) r.headers.push(['Authorization', 'Basic ' + bufToB64(utf8(r.user))]);
  return { method: r.method || (r.head ? 'HEAD' : r.get ? 'GET' : (body || r.form.length) ? 'POST' : 'GET'), url: r.url, headers: r.headers, body, form: r.form };
}

/* ---------- request model + code generators ---------- */
const hdr = (r, name) => (r.headers.find(x => x[0].toLowerCase() === name) || [])[1];
function jsonBody(r) {
  if (!r.body || !/json/i.test(hdr(r, 'content-type') || '')) return undefined;
  try { const v = JSON.parse(r.body); return typeof v === 'object' && v ? v : undefined; } catch { return undefined; }
}
const jsHeaders = (r, n) => r.headers.length ? `{\n${r.headers.map(([k, v]) => `${' '.repeat(n + 2)}${sq(k)}: ${sq(v)},`).join('\n')}\n${' '.repeat(n)}}` : '';
const formJs = (r) => `const form = new FormData();\n${r.form.map(([k, v]) => `form.append(${sq(k)}, ${sq(v)});`).join('\n')}\n\n`;
const hasBody = (r) => !!(r.body || r.form.length);

function genCurl(r, o = {}) {
  const first = ['curl'];
  [o.silent && '-s', o.follow && '-L', o.include && '-i', o.compressed && '--compressed', o.insecure && '-k'].filter(Boolean).forEach(f => first.push(f));
  if (r.method === 'HEAD') first.push('-I'); else if (r.method !== 'GET') first.push('-X ' + r.method);
  first.push(shq(r.url));
  const rest = [];
  r.headers.forEach(([k, v]) => rest.push('-H ' + shq(`${k}: ${v}`)));
  if (r.body) rest.push('--data-raw ' + shq(r.body));
  r.form.forEach(([k, v]) => rest.push('-F ' + shq(`${k}=${v}`)));
  return o.multiline === false ? [...first, ...rest].join(' ') : [first.join(' '), ...rest].join(' \\\n  ');
}
const shq = (s) => /^[\w@%+=:,./-]+$/.test(s) ? s : "'" + String(s).replace(/'/g, "'\\''") + "'";

function genFetch(r, o = {}) {
  const jb = jsonBody(r), props = [];
  if (r.method !== 'GET') props.push(`  method: ${sq(r.method)},`);
  const hs = jsHeaders(r, 2); if (hs) props.push(`  headers: ${hs},`);
  if (r.form.length) props.push('  body: form,');
  else if (r.body) props.push(`  body: ${jb ? `JSON.stringify(${ind(JSON.stringify(jb, null, 2), 2)})` : sq(r.body)},`);
  const optStr = props.length ? `, {\n${props.join('\n')}\n}` : '';
  const pre = r.form.length ? formJs(r) : '';
  const parse = o.json ? 'json' : 'text';
  if (o.then) return `${pre}fetch(${sq(r.url)}${optStr})\n  .then((response) => {\n    if (!response.ok) throw new Error(\`HTTP \${response.status}\`);\n    return response.${parse}();\n  })\n  .then((data) => console.log(data))\n  .catch((error) => console.error(error));`;
  return `${pre}const response = await fetch(${sq(r.url)}${optStr});\n${o.errors === false ? '' : 'if (!response.ok) throw new Error(`HTTP ${response.status}`);\n'}const data = await response.${parse}();\nconsole.log(data);`;
}
function genAxios(r, o = {}) {
  const jb = jsonBody(r), props = [`  method: ${sq(r.method.toLowerCase())},`, `  url: ${sq(r.url)},`];
  const hs = jsHeaders(r, 2); if (hs) props.push(`  headers: ${hs},`);
  if (r.form.length) props.push('  data: form,'); else if (r.body) props.push(`  data: ${jb ? ind(JSON.stringify(jb, null, 2), 2) : sq(r.body)},`);
  const imp = o.cjs ? "const axios = require('axios');" : "import axios from 'axios';";
  const call = `axios({\n${props.join('\n')}\n})`;
  const pre = r.form.length ? formJs(r) : '';
  if (o.then) return `${imp}\n\n${pre}${call}\n  .then((response) => console.log(response.data))\n  .catch((error) => console.error(error.message));`;
  return `${imp}\n\n${pre}${o.cjs ? '(async () => {\n  ' : ''}const response = await ${call};\nconsole.log(response.data);${o.cjs ? '\n})();' : ''}`;
}
function genHttpie(r, o = {}) {
  const parts = ['http'];
  if (o.follow) parts.push('--follow');
  if (o.verbose) parts.push('--verbose');
  const jb = jsonBody(r), ctype = hdr(r, 'content-type') || '';
  const items = [];
  let prefix = '';
  if (r.form.length) { parts.push('--multipart'); r.form.forEach(([k, v]) => items.push(`${k}=${shq(v)}`)); }
  else if (r.body) {
    if (jb && !Array.isArray(jb)) { parts.push('--json'); for (const [k, v] of Object.entries(jb)) items.push(typeof v === 'string' ? `${k}=${shq(v)}` : `${k}:=${shq(JSON.stringify(v))}`); }
    else if (/x-www-form-urlencoded/i.test(ctype) && !/[{}]/.test(r.body)) { parts.push('--form'); r.body.split('&').forEach(p => { const [k, ...v] = p.split('='); try { items.push(`${decodeURIComponent(k)}=${shq(decodeURIComponent(v.join('=')))}`); } catch { items.push(`${k}=${shq(v.join('='))}`); } }); }
    else prefix = `echo ${shq(r.body)} | `;
  }
  parts.push(r.method); parts.push(shq(r.url));
  r.headers.forEach(([k, v]) => { if (!(jb && /^content-type$/i.test(k) && /json/i.test(v)) && !(/^content-type$/i.test(k) && /x-www-form/i.test(v) && parts.includes('--form'))) parts.push(shq(`${k}:${v}`)); });
  parts.push(...items);
  return prefix + parts.join(o.multiline ? ' \\\n  ' : ' ');
}
const pyLit = (v, n = 0) => {
  if (v === null) return 'None'; if (v === true) return 'True'; if (v === false) return 'False';
  if (typeof v === 'number') return String(v); if (typeof v === 'string') return JSON.stringify(v);
  const p = ' '.repeat(n + 4);
  if (Array.isArray(v)) return v.length ? `[\n${v.map(x => p + pyLit(x, n + 4)).join(',\n')},\n${' '.repeat(n)}]` : '[]';
  const e = Object.entries(v); return e.length ? `{\n${e.map(([k, x]) => `${p}${JSON.stringify(k)}: ${pyLit(x, n + 4)}`).join(',\n')},\n${' '.repeat(n)}}` : '{}';
};
function genPython(r) {
  const jb = jsonBody(r), lines = ['import requests', '', `url = ${JSON.stringify(r.url)}`];
  if (r.headers.length) lines.push(`headers = ${pyLit(Object.fromEntries(r.headers))}`);
  const args = ['url']; if (r.headers.length) args.push('headers=headers');
  if (r.form.length) { lines.push(`files = {\n${r.form.map(([k, v]) => `    ${JSON.stringify(k)}: (None, ${JSON.stringify(v)}),`).join('\n')}\n}`); args.push('files=files'); }
  else if (jb) { lines.push(`payload = ${pyLit(jb)}`); args.push('json=payload'); }
  else if (r.body) { lines.push(`data = ${JSON.stringify(r.body)}`); args.push('data=data'); }
  lines.push('', `response = requests.request(${JSON.stringify(r.method)}, ${args.join(', ')})`, 'print(response.status_code)', 'print(response.text)');
  return lines.join('\n');
}
function genGo(r) {
  const body = r.body || r.form.length;
  const imps = ['"fmt"', '"io"', '"net/http"']; if (r.body && !r.form.length) imps.push('"strings"'); if (r.form.length) imps.push('"bytes"', '"mime/multipart"');
  imps.sort();
  const gs = (s) => /`/.test(s) || /\n/.test(s) && false ? JSON.stringify(s) : '`' + s + '`';
  const l = [`package main`, '', `import (\n${imps.map(i => '\t' + i).join('\n')}\n)`, '', 'func main() {'];
  if (r.form.length) { l.push('\tvar buf bytes.Buffer', '\tw := multipart.NewWriter(&buf)'); r.form.forEach(([k, v]) => l.push(`\tw.WriteField(${JSON.stringify(k)}, ${JSON.stringify(v)})`)); l.push('\tw.Close()', ''); }
  else if (r.body) l.push(`\tbody := strings.NewReader(${gs(r.body)})`, '');
  l.push(`\treq, err := http.NewRequest(${JSON.stringify(r.method)}, ${JSON.stringify(r.url)}, ${r.form.length ? '&buf' : r.body ? 'body' : 'nil'})`, '\tif err != nil {', '\t\tpanic(err)', '\t}');
  r.headers.forEach(([k, v]) => l.push(`\treq.Header.Set(${JSON.stringify(k)}, ${JSON.stringify(v)})`));
  if (r.form.length) l.push('\treq.Header.Set("Content-Type", w.FormDataContentType())');
  l.push('', '\tresp, err := http.DefaultClient.Do(req)', '\tif err != nil {', '\t\tpanic(err)', '\t}', '\tdefer resp.Body.Close()', '', '\tdata, _ := io.ReadAll(resp.Body)', '\tfmt.Println(resp.Status)', '\tfmt.Println(string(data))', '}');
  void body; return l.join('\n');
}
function genPhp(r) {
  const ps = (s) => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
  const l = ['<?php', '$ch = curl_init();', 'curl_setopt_array($ch, [', `    CURLOPT_URL => ${ps(r.url)},`, '    CURLOPT_RETURNTRANSFER => true,', `    CURLOPT_CUSTOMREQUEST => ${ps(r.method)},`];
  if (r.headers.length) l.push(`    CURLOPT_HTTPHEADER => [\n${r.headers.map(([k, v]) => `        ${ps(k + ': ' + v)},`).join('\n')}\n    ],`);
  if (r.form.length) l.push(`    CURLOPT_POSTFIELDS => [\n${r.form.map(([k, v]) => `        ${ps(k)} => ${ps(v)},`).join('\n')}\n    ],`);
  else if (r.body) l.push(`    CURLOPT_POSTFIELDS => ${ps(r.body)},`);
  if (r.method === 'HEAD') l.push('    CURLOPT_NOBODY => true,');
  l.push(']);', '$response = curl_exec($ch);', 'if ($response === false) {', "    die('cURL error: ' . curl_error($ch));", '}', '$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);', 'curl_close($ch);', '', 'echo $status . "\\n" . $response;');
  return l.join('\n');
}

/** Request form (method, URL, headers, body). Returns {node, get, els}. */
function reqForm(sample = true) {
  const method = select(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'], sample ? 'POST' : 'GET');
  const url = input({ value: sample ? 'https://api.example.com/users' : '', placeholder: 'https://api.example.com/path?x=1' });
  const hd = textarea({ rows: 4, placeholder: 'Content-Type: application/json\nAuthorization: Bearer TOKEN', value: sample ? 'Content-Type: application/json\nAuthorization: Bearer YOUR_TOKEN' : '' });
  const body = textarea({ rows: 6, placeholder: 'Request body (optional)', value: sample ? '{\n  "name": "Ada",\n  "role": "admin"\n}' : '' });
  const node = panel(row(field('Method', method), field('URL', url)), cols(field('Headers (one per line)', hd), field('Body', body)));
  const get = () => ({
    method: method.value, url: url.value.trim(),
    headers: hd.value.split('\n').map(l => l.trim()).filter(l => l.includes(':')).map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
    body: body.value, form: []
  });
  return { node, get, els: [method, url, hd, body] };
}
function genTool(root, fn, options = {}) {
  const f = reqForm(true), o = out(), err = errorBox();
  const run = () => { err.textContent = ''; try { const r = f.get(); if (!r.url) { o.textContent = ''; return; } new URL(r.url); const ov = {}; for (const [k, c] of Object.entries(options)) ov[k] = c.box ? c.checked : c.value; o.textContent = fn(r, ov); } catch (e) { o.textContent = ''; err.textContent = /Invalid URL/i.test(e.message) ? 'Enter a full URL including https://' : e.message; } };
  live([...f.els, ...Object.values(options)], run);
  root.append(f.node, Object.keys(options).length ? panel(row(...Object.values(options))) : '', err, o, actions(copyBtn(() => o.textContent, 'Copy code')));
  run();
}

/* ======================= reference data ======================= */
const HTTP_STATUS = [
  [100, 'Continue', 'Server received the request headers; client should send the body. Used with Expect: 100-continue.'],
  [101, 'Switching Protocols', 'Server agrees to change protocol, e.g. upgrading HTTP to WebSocket.'],
  [102, 'Processing', 'WebDAV: the server has accepted the request but has not finished it yet.'],
  [103, 'Early Hints', 'Lets the browser start preloading resources while the final response is prepared.'],
  [200, 'OK', 'The request succeeded. The body depends on the method (GET returns the resource).'],
  [201, 'Created', 'A new resource was created, usually after POST or PUT. Location header points to it.'],
  [202, 'Accepted', 'Request accepted for processing, but processing is not finished (async jobs).'],
  [203, 'Non-Authoritative Information', 'Returned metadata comes from a proxy or copy, not the origin server.'],
  [204, 'No Content', 'Success with no body. Common for DELETE and PUT.'],
  [205, 'Reset Content', 'Success; the client should reset the form or view that sent the request.'],
  [206, 'Partial Content', 'Only part of the resource is returned, in answer to a Range request (resumable downloads, video).'],
  [207, 'Multi-Status', 'WebDAV: several independent results in one XML body.'],
  [208, 'Already Reported', 'WebDAV: members were already listed earlier in the response.'],
  [226, 'IM Used', 'The response is the result of one or more instance manipulations applied to the resource.'],
  [300, 'Multiple Choices', 'Several representations are available; the client may choose one.'],
  [301, 'Moved Permanently', 'The resource has a new permanent URL. Search engines transfer ranking. Method may change to GET.'],
  [302, 'Found', 'Temporary redirect. Clients usually switch to GET on the redirected request.'],
  [303, 'See Other', 'Redirect to another URL with GET, typically after a successful POST (Post/Redirect/Get).'],
  [304, 'Not Modified', 'Cached copy is still valid (conditional request with ETag or If-Modified-Since). No body.'],
  [305, 'Use Proxy', 'Deprecated. Requested resource must be accessed through the proxy given in Location.'],
  [307, 'Temporary Redirect', 'Temporary redirect that keeps the original method and body.'],
  [308, 'Permanent Redirect', 'Permanent redirect that keeps the original method and body.'],
  [400, 'Bad Request', 'The server cannot process the request because of malformed syntax or invalid parameters.'],
  [401, 'Unauthorized', 'Authentication is required or has failed. Response carries WWW-Authenticate.'],
  [402, 'Payment Required', 'Reserved for digital payment systems; used by some APIs for billing limits.'],
  [403, 'Forbidden', 'Authenticated (or not) but not allowed to access the resource.'],
  [404, 'Not Found', 'The resource does not exist at this URL (or the server hides that it exists).'],
  [405, 'Method Not Allowed', 'The method is not supported for this resource. Allow header lists valid methods.'],
  [406, 'Not Acceptable', 'The server cannot produce a representation matching the Accept headers.'],
  [407, 'Proxy Authentication Required', 'Like 401 but the client must authenticate with the proxy first.'],
  [408, 'Request Timeout', 'The server timed out waiting for the request.'],
  [409, 'Conflict', 'The request conflicts with the current state, e.g. edit conflicts or duplicate unique values.'],
  [410, 'Gone', 'The resource used to exist and was removed on purpose; no forwarding address.'],
  [411, 'Length Required', 'The server requires a Content-Length header.'],
  [412, 'Precondition Failed', 'A condition in If-Match / If-Unmodified-Since headers evaluated to false.'],
  [413, 'Content Too Large', 'The request body is larger than the server allows (formerly Payload Too Large).'],
  [414, 'URI Too Long', 'The URL is longer than the server is willing to process.'],
  [415, 'Unsupported Media Type', 'The Content-Type of the body is not supported by the endpoint.'],
  [416, 'Range Not Satisfiable', 'The requested byte range is outside the resource.'],
  [417, 'Expectation Failed', 'The Expect header requirement cannot be met.'],
  [418, "I'm a teapot", 'April Fools joke from RFC 2324 (HTCPCP). Sometimes used as an easter egg or to deflect bots.'],
  [421, 'Misdirected Request', 'The request was sent to a server that cannot produce a response for this host.'],
  [422, 'Unprocessable Content', 'Syntax is valid but the content fails validation. Very common for API validation errors.'],
  [423, 'Locked', 'WebDAV: the resource is locked.'],
  [424, 'Failed Dependency', 'WebDAV: the request failed because a previous request failed.'],
  [425, 'Too Early', 'The server will not process a request that might be replayed (TLS early data).'],
  [426, 'Upgrade Required', 'The client should switch to another protocol, given in the Upgrade header.'],
  [428, 'Precondition Required', 'The server requires the request to be conditional (prevents lost updates).'],
  [429, 'Too Many Requests', 'Rate limit exceeded. Retry-After may say when to try again.'],
  [431, 'Request Header Fields Too Large', 'A single header or the whole header block is too large.'],
  [451, 'Unavailable For Legal Reasons', 'Access denied because of a legal demand (censorship, court order).'],
  [500, 'Internal Server Error', 'Generic server failure; an unexpected condition prevented the request being fulfilled.'],
  [501, 'Not Implemented', 'The server does not support the functionality required (unknown method).'],
  [502, 'Bad Gateway', 'A gateway or proxy received an invalid response from the upstream server.'],
  [503, 'Service Unavailable', 'The server is overloaded or down for maintenance. Retry-After may be sent.'],
  [504, 'Gateway Timeout', 'A gateway or proxy did not get a timely response from the upstream server.'],
  [505, 'HTTP Version Not Supported', 'The HTTP version used in the request is not supported.'],
  [506, 'Variant Also Negotiates', 'Content negotiation configuration error on the server.'],
  [507, 'Insufficient Storage', 'WebDAV: the server cannot store the representation needed to finish the request.'],
  [508, 'Loop Detected', 'WebDAV: an infinite loop was found while processing the request.'],
  [510, 'Not Extended', 'Further extensions to the request are required (obsolete).'],
  [511, 'Network Authentication Required', 'The client must authenticate to gain network access, e.g. captive portals.'],
  [520, 'Web Server Returned an Unknown Error (Cloudflare)', 'Non-standard. Origin returned something Cloudflare could not interpret.'],
  [521, 'Web Server Is Down (Cloudflare)', 'Non-standard. Origin refused the connection from Cloudflare.'],
  [522, 'Connection Timed Out (Cloudflare)', 'Non-standard. Cloudflare could not complete a TCP connection to the origin.'],
  [524, 'A Timeout Occurred (Cloudflare)', 'Non-standard. Origin accepted the connection but took too long to respond.']
];

const MIME = [
  ['html', 'text/html', 'HTML document'], ['htm', 'text/html', 'HTML document'], ['css', 'text/css', 'Stylesheet'], ['js', 'text/javascript', 'JavaScript'], ['mjs', 'text/javascript', 'JavaScript module'],
  ['json', 'application/json', 'JSON'], ['jsonld', 'application/ld+json', 'JSON-LD'], ['map', 'application/json', 'Source map'], ['xml', 'application/xml', 'XML'], ['txt', 'text/plain', 'Plain text'], ['csv', 'text/csv', 'Comma-separated values'],
  ['tsv', 'text/tab-separated-values', 'Tab-separated values'], ['md', 'text/markdown', 'Markdown'], ['yaml', 'application/yaml', 'YAML'], ['yml', 'application/yaml', 'YAML'], ['toml', 'application/toml', 'TOML'], ['ics', 'text/calendar', 'iCalendar'], ['vcf', 'text/vcard', 'vCard contact'],
  ['rtf', 'application/rtf', 'Rich Text Format'], ['pdf', 'application/pdf', 'PDF document'], ['doc', 'application/msword', 'Word (legacy)'], ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'Word document'],
  ['xls', 'application/vnd.ms-excel', 'Excel (legacy)'], ['xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Excel workbook'], ['ppt', 'application/vnd.ms-powerpoint', 'PowerPoint (legacy)'], ['pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'PowerPoint presentation'],
  ['odt', 'application/vnd.oasis.opendocument.text', 'OpenDocument text'], ['ods', 'application/vnd.oasis.opendocument.spreadsheet', 'OpenDocument spreadsheet'], ['odp', 'application/vnd.oasis.opendocument.presentation', 'OpenDocument presentation'],
  ['epub', 'application/epub+zip', 'EPUB e-book'], ['png', 'image/png', 'PNG image'], ['jpg', 'image/jpeg', 'JPEG image'], ['jpeg', 'image/jpeg', 'JPEG image'], ['gif', 'image/gif', 'GIF image'], ['webp', 'image/webp', 'WebP image'], ['avif', 'image/avif', 'AVIF image'],
  ['svg', 'image/svg+xml', 'SVG vector image'], ['ico', 'image/vnd.microsoft.icon', 'Icon'], ['bmp', 'image/bmp', 'Bitmap image'], ['tif', 'image/tiff', 'TIFF image'], ['tiff', 'image/tiff', 'TIFF image'], ['heic', 'image/heic', 'HEIC image'], ['heif', 'image/heif', 'HEIF image'], ['apng', 'image/apng', 'Animated PNG'], ['jxl', 'image/jxl', 'JPEG XL'],
  ['psd', 'image/vnd.adobe.photoshop', 'Photoshop document'], ['mp3', 'audio/mpeg', 'MP3 audio'], ['wav', 'audio/wav', 'WAV audio'], ['ogg', 'audio/ogg', 'Ogg audio'], ['oga', 'audio/ogg', 'Ogg audio'], ['opus', 'audio/ogg', 'Opus audio'], ['flac', 'audio/flac', 'FLAC audio'],
  ['aac', 'audio/aac', 'AAC audio'], ['m4a', 'audio/mp4', 'MPEG-4 audio'], ['weba', 'audio/webm', 'WebM audio'], ['mid', 'audio/midi', 'MIDI'], ['midi', 'audio/midi', 'MIDI'], ['mp4', 'video/mp4', 'MPEG-4 video'], ['m4v', 'video/mp4', 'MPEG-4 video'],
  ['webm', 'video/webm', 'WebM video'], ['ogv', 'video/ogg', 'Ogg video'], ['mov', 'video/quicktime', 'QuickTime video'], ['avi', 'video/x-msvideo', 'AVI video'], ['mkv', 'video/x-matroska', 'Matroska video'], ['mpeg', 'video/mpeg', 'MPEG video'], ['3gp', 'video/3gpp', '3GPP video'], ['ts', 'video/mp2t', 'MPEG transport stream'],
  ['m3u8', 'application/vnd.apple.mpegurl', 'HLS playlist'], ['mpd', 'application/dash+xml', 'MPEG-DASH manifest'], ['srt', 'application/x-subrip', 'SubRip subtitles'], ['vtt', 'text/vtt', 'WebVTT subtitles'],
  ['woff', 'font/woff', 'Web font'], ['woff2', 'font/woff2', 'Web font 2'], ['ttf', 'font/ttf', 'TrueType font'], ['otf', 'font/otf', 'OpenType font'], ['eot', 'application/vnd.ms-fontobject', 'Embedded OpenType font'],
  ['zip', 'application/zip', 'ZIP archive'], ['gz', 'application/gzip', 'Gzip archive'], ['tar', 'application/x-tar', 'Tar archive'], ['tgz', 'application/gzip', 'Gzipped tarball'], ['bz2', 'application/x-bzip2', 'Bzip2 archive'], ['xz', 'application/x-xz', 'XZ archive'],
  ['7z', 'application/x-7z-compressed', '7-Zip archive'], ['rar', 'application/vnd.rar', 'RAR archive'], ['jar', 'application/java-archive', 'Java archive'], ['apk', 'application/vnd.android.package-archive', 'Android package'], ['dmg', 'application/x-apple-diskimage', 'macOS disk image'],
  ['iso', 'application/x-iso9660-image', 'Disc image'], ['exe', 'application/vnd.microsoft.portable-executable', 'Windows executable'], ['msi', 'application/x-msdownload', 'Windows installer'], ['deb', 'application/vnd.debian.binary-package', 'Debian package'], ['bin', 'application/octet-stream', 'Arbitrary binary data'],
  ['wasm', 'application/wasm', 'WebAssembly module'], ['sh', 'application/x-sh', 'Shell script'], ['py', 'text/x-python', 'Python source'], ['java', 'text/x-java-source', 'Java source'], ['c', 'text/x-c', 'C source'], ['cpp', 'text/x-c++', 'C++ source'], ['go', 'text/x-go', 'Go source'], ['rs', 'text/rust', 'Rust source'],
  ['php', 'application/x-httpd-php', 'PHP script'], ['rb', 'application/x-ruby', 'Ruby script'], ['sql', 'application/sql', 'SQL'], ['tsx', 'text/tsx', 'TypeScript JSX'], ['jsx', 'text/jsx', 'JSX'], ['webmanifest', 'application/manifest+json', 'Web app manifest'], ['rss', 'application/rss+xml', 'RSS feed'], ['atom', 'application/atom+xml', 'Atom feed'],
  ['xhtml', 'application/xhtml+xml', 'XHTML'], ['swf', 'application/x-shockwave-flash', 'Flash (obsolete)'], ['glb', 'model/gltf-binary', 'glTF binary 3D model'], ['gltf', 'model/gltf+json', 'glTF 3D model'], ['stl', 'model/stl', 'STL 3D model'], ['obj', 'model/obj', 'Wavefront OBJ'],
  ['pem', 'application/x-pem-file', 'PEM certificate/key'], ['crt', 'application/x-x509-ca-cert', 'X.509 certificate'], ['p12', 'application/x-pkcs12', 'PKCS#12 bundle'], ['ipynb', 'application/x-ipynb+json', 'Jupyter notebook'], ['sqlite', 'application/vnd.sqlite3', 'SQLite database'], ['parquet', 'application/vnd.apache.parquet', 'Parquet data'], ['form', 'application/x-www-form-urlencoded', 'HTML form body (no file extension)'], ['multipart', 'multipart/form-data', 'File-upload form body (no file extension)']
];

const HEADERS = [
  ['Accept', 'Request', 'Media types the client can handle, with q-weights.', 'Accept: application/json, text/html;q=0.8'],
  ['Accept-Charset', 'Request', 'Character sets the client accepts (obsolete; UTF-8 assumed).', 'Accept-Charset: utf-8'],
  ['Accept-Encoding', 'Request', 'Compression algorithms the client understands.', 'Accept-Encoding: gzip, br'],
  ['Accept-Language', 'Request', 'Preferred natural languages.', 'Accept-Language: en-US,en;q=0.9'],
  ['Authorization', 'Request', 'Credentials to authenticate the client.', 'Authorization: Bearer eyJhbGciOi...'],
  ['Cache-Control', 'Both', 'Caching directives for requests and responses.', 'Cache-Control: public, max-age=3600'],
  ['Connection', 'Both', 'Controls whether the connection stays open (HTTP/1.x).', 'Connection: keep-alive'],
  ['Content-Disposition', 'Response', 'Tells the browser to display inline or download as attachment, with a filename.', 'Content-Disposition: attachment; filename="report.pdf"'],
  ['Content-Encoding', 'Both', 'Compression applied to the body.', 'Content-Encoding: gzip'],
  ['Content-Language', 'Both', 'Natural language of the content.', 'Content-Language: en'],
  ['Content-Length', 'Both', 'Size of the body in bytes.', 'Content-Length: 348'],
  ['Content-Location', 'Response', 'Alternate location for the returned data.', 'Content-Location: /docs/123'],
  ['Content-Range', 'Response', 'Which part of the resource this partial body represents.', 'Content-Range: bytes 0-1023/4096'],
  ['Content-Security-Policy', 'Response', 'Restricts sources of scripts, styles, frames and more to mitigate XSS.', "Content-Security-Policy: default-src 'self'"],
  ['Content-Type', 'Both', 'Media type (and charset) of the body.', 'Content-Type: application/json; charset=utf-8'],
  ['Cookie', 'Request', 'Cookies previously set by the server.', 'Cookie: session=abc123; theme=dark'],
  ['Cross-Origin-Embedder-Policy', 'Response', 'Requires cross-origin resources to opt in; part of cross-origin isolation.', 'Cross-Origin-Embedder-Policy: require-corp'],
  ['Cross-Origin-Opener-Policy', 'Response', 'Isolates the browsing context group from cross-origin windows.', 'Cross-Origin-Opener-Policy: same-origin'],
  ['Cross-Origin-Resource-Policy', 'Response', 'Controls which origins can load this resource.', 'Cross-Origin-Resource-Policy: same-site'],
  ['Date', 'Both', 'When the message was generated.', 'Date: Tue, 15 Nov 2022 08:12:31 GMT'],
  ['DNT', 'Request', 'Do Not Track preference (deprecated).', 'DNT: 1'],
  ['ETag', 'Response', 'Version identifier for the resource, for validation and caching.', 'ETag: "33a64df5"'],
  ['Expect', 'Request', 'Behaviours the server must support, e.g. 100-continue.', 'Expect: 100-continue'],
  ['Expires', 'Response', 'Date after which the response is stale (superseded by Cache-Control).', 'Expires: Wed, 21 Oct 2026 07:28:00 GMT'],
  ['Forwarded', 'Request', 'Standard way for proxies to pass original client information.', 'Forwarded: for=192.0.2.60;proto=https'],
  ['From', 'Request', 'Email address of the person controlling the requesting agent (bots).', 'From: webmaster@example.org'],
  ['Host', 'Request', 'Host and port of the server being requested. Required in HTTP/1.1.', 'Host: example.com'],
  ['If-Match', 'Request', 'Perform the request only if the ETag matches (safe updates).', 'If-Match: "33a64df5"'],
  ['If-Modified-Since', 'Request', 'Return the body only if changed after this date, else 304.', 'If-Modified-Since: Tue, 15 Nov 2022 12:45:26 GMT'],
  ['If-None-Match', 'Request', 'Return the body only if ETag differs, else 304.', 'If-None-Match: "33a64df5"'],
  ['If-Range', 'Request', 'Make a Range request conditional on ETag or date.', 'If-Range: "33a64df5"'],
  ['If-Unmodified-Since', 'Request', 'Proceed only if unchanged since this date.', 'If-Unmodified-Since: Tue, 15 Nov 2022 12:45:26 GMT'],
  ['Keep-Alive', 'Both', 'Timeout and max requests for a persistent connection.', 'Keep-Alive: timeout=5, max=1000'],
  ['Last-Modified', 'Response', 'When the resource was last changed.', 'Last-Modified: Tue, 15 Nov 2022 12:45:26 GMT'],
  ['Link', 'Response', 'Relationships to other resources: preload, canonical, pagination.', 'Link: <https://example.com/page2>; rel="next"'],
  ['Location', 'Response', 'Target URL for redirects or the URL of a newly created resource.', 'Location: /users/42'],
  ['Origin', 'Request', 'Origin that initiated a cross-origin or POST request (used for CORS and CSRF checks).', 'Origin: https://app.example.com'],
  ['Permissions-Policy', 'Response', 'Enables or disables browser features (camera, geolocation...).', 'Permissions-Policy: geolocation=(), camera=()'],
  ['Pragma', 'Both', 'Legacy HTTP/1.0 cache directive.', 'Pragma: no-cache'],
  ['Proxy-Authenticate', 'Response', 'Authentication method required by a proxy.', 'Proxy-Authenticate: Basic realm="proxy"'],
  ['Proxy-Authorization', 'Request', 'Credentials for a proxy.', 'Proxy-Authorization: Basic dXNlcjpwYXNz'],
  ['Range', 'Request', 'Request only part of a resource.', 'Range: bytes=0-1023'],
  ['Referer', 'Request', 'URL of the page that linked to this request (spelled as in the RFC).', 'Referer: https://example.com/start'],
  ['Referrer-Policy', 'Response', 'How much referrer information to send.', 'Referrer-Policy: strict-origin-when-cross-origin'],
  ['Retry-After', 'Response', 'How long to wait before retrying (429, 503, redirects).', 'Retry-After: 120'],
  ['Sec-Fetch-Dest', 'Request', 'Destination of the request: document, image, script...', 'Sec-Fetch-Dest: document'],
  ['Sec-Fetch-Mode', 'Request', 'Request mode: navigate, cors, no-cors, same-origin.', 'Sec-Fetch-Mode: cors'],
  ['Sec-Fetch-Site', 'Request', 'Relationship between request initiator and target: same-origin, same-site, cross-site.', 'Sec-Fetch-Site: same-origin'],
  ['Server', 'Response', 'Software handling the request.', 'Server: nginx'],
  ['Server-Timing', 'Response', 'Server-side performance metrics shown in dev tools.', 'Server-Timing: db;dur=53, app;dur=47.2'],
  ['Set-Cookie', 'Response', 'Sends a cookie to the client, with attributes (HttpOnly, Secure, SameSite).', 'Set-Cookie: id=a3fWa; Secure; HttpOnly; SameSite=Lax'],
  ['Strict-Transport-Security', 'Response', 'Forces HTTPS for this host for a period (HSTS).', 'Strict-Transport-Security: max-age=63072000; includeSubDomains'],
  ['TE', 'Request', 'Transfer encodings the client accepts.', 'TE: trailers'],
  ['Timing-Allow-Origin', 'Response', 'Origins allowed to read Resource Timing details.', 'Timing-Allow-Origin: *'],
  ['Trailer', 'Response', 'Lists fields sent after the body in chunked transfer.', 'Trailer: Expires'],
  ['Transfer-Encoding', 'Both', 'How the body is transferred, e.g. chunked.', 'Transfer-Encoding: chunked'],
  ['Upgrade', 'Both', 'Ask to switch protocols (WebSocket, h2c).', 'Upgrade: websocket'],
  ['Upgrade-Insecure-Requests', 'Request', 'Client prefers an HTTPS version of the resource.', 'Upgrade-Insecure-Requests: 1'],
  ['User-Agent', 'Request', 'Identifies the client application, OS and version.', 'User-Agent: Mozilla/5.0 (...) Chrome/126.0'],
  ['Vary', 'Response', 'Request headers that influence the response, used by caches as part of the key.', 'Vary: Accept-Encoding, Origin'],
  ['Via', 'Both', 'Intermediate proxies the message passed through.', 'Via: 1.1 vegur'],
  ['WWW-Authenticate', 'Response', 'Authentication scheme(s) required, sent with 401.', 'WWW-Authenticate: Bearer realm="api"'],
  ['X-Content-Type-Options', 'Response', 'nosniff stops browsers guessing the MIME type.', 'X-Content-Type-Options: nosniff'],
  ['X-Forwarded-For', 'Request', 'De-facto header carrying the original client IP through proxies.', 'X-Forwarded-For: 203.0.113.195, 70.41.3.18'],
  ['X-Forwarded-Host', 'Request', 'Original Host requested by the client.', 'X-Forwarded-Host: example.com'],
  ['X-Forwarded-Proto', 'Request', 'Original protocol (http or https) used by the client.', 'X-Forwarded-Proto: https'],
  ['X-Frame-Options', 'Response', 'Whether the page may be framed (DENY, SAMEORIGIN). Prefer CSP frame-ancestors.', 'X-Frame-Options: DENY'],
  ['X-Request-ID', 'Both', 'Correlation id for tracing a request through services.', 'X-Request-ID: f058ebd6-02f7-4d3f-942e-904344e8cde5'],
  ['X-RateLimit-Limit', 'Response', 'De-facto: requests allowed in the current window.', 'X-RateLimit-Limit: 100'],
  ['X-RateLimit-Remaining', 'Response', 'De-facto: requests left in the current window.', 'X-RateLimit-Remaining: 42'],
  ['Access-Control-Allow-Origin', 'Response', 'CORS: which origin may read the response.', 'Access-Control-Allow-Origin: https://app.example.com'],
  ['Access-Control-Allow-Methods', 'Response', 'CORS preflight: methods allowed.', 'Access-Control-Allow-Methods: GET, POST, PUT'],
  ['Access-Control-Allow-Headers', 'Response', 'CORS preflight: request headers allowed.', 'Access-Control-Allow-Headers: Content-Type, Authorization'],
  ['Access-Control-Allow-Credentials', 'Response', 'CORS: allow cookies and auth with cross-origin requests.', 'Access-Control-Allow-Credentials: true'],
  ['Access-Control-Expose-Headers', 'Response', 'CORS: response headers scripts may read.', 'Access-Control-Expose-Headers: X-Request-ID'],
  ['Access-Control-Max-Age', 'Response', 'CORS: how long a preflight result may be cached (seconds).', 'Access-Control-Max-Age: 86400'],
  ['Access-Control-Request-Method', 'Request', 'CORS preflight: the method of the actual request.', 'Access-Control-Request-Method: PUT'],
  ['Access-Control-Request-Headers', 'Request', 'CORS preflight: headers the actual request will send.', 'Access-Control-Request-Headers: content-type'],
  ['Age', 'Response', 'Seconds the response has spent in a shared cache.', 'Age: 24'],
  ['Allow', 'Response', 'Methods supported by the resource (sent with 405).', 'Allow: GET, HEAD, OPTIONS'],
  ['Accept-Ranges', 'Response', 'Whether the server supports byte-range requests.', 'Accept-Ranges: bytes'],
  ['Alt-Svc', 'Response', 'Advertises alternative services, e.g. HTTP/3.', 'Alt-Svc: h3=":443"; ma=86400'],
  ['Clear-Site-Data', 'Response', 'Asks the browser to clear cookies, storage or cache.', 'Clear-Site-Data: "cache", "cookies"']
];

const GIT = [
  ['Setup', 'git config --global user.name "Your Name"', 'Set the name on your commits'], ['Setup', 'git config --global user.email "you@example.com"', 'Set the email on your commits'], ['Setup', 'git config --global init.defaultBranch main', 'Use main as the default branch for new repos'],
  ['Setup', 'git config --global pull.rebase true', 'Rebase instead of merge on git pull'], ['Setup', 'git config --list --show-origin', 'Show every setting and where it comes from'], ['Setup', 'git init', 'Create a repository in the current folder'], ['Setup', 'git clone <url>', 'Copy a remote repository'], ['Setup', 'git clone --depth 1 <url>', 'Shallow clone with only the latest commit'],
  ['Basics', 'git status', 'See changed, staged and untracked files'], ['Basics', 'git status -sb', 'Short status with branch info'], ['Basics', 'git add <file>', 'Stage a file'], ['Basics', 'git add -p', 'Stage changes interactively, hunk by hunk'], ['Basics', 'git add -A', 'Stage everything, including deletions'],
  ['Basics', 'git commit -m "message"', 'Commit staged changes'], ['Basics', 'git commit -am "message"', 'Stage tracked changes and commit in one go'], ['Basics', 'git commit --amend', 'Edit the last commit (message and/or staged files)'], ['Basics', 'git commit --amend --no-edit', 'Add staged changes to the last commit, keeping its message'],
  ['Basics', 'git rm <file>', 'Delete a file and stage the deletion'], ['Basics', 'git rm --cached <file>', 'Stop tracking a file but keep it on disk'], ['Basics', 'git mv <old> <new>', 'Rename or move a file'],
  ['Inspect', 'git log --oneline --graph --decorate --all', 'Compact branch graph'], ['Inspect', 'git log -p <file>', 'History of a file with diffs'], ['Inspect', 'git log --author="name" --since="2 weeks ago"', 'Filter history'], ['Inspect', 'git log -S"text"', 'Find commits that added or removed a string'],
  ['Inspect', 'git diff', 'Unstaged changes'], ['Inspect', 'git diff --staged', 'Staged changes'], ['Inspect', 'git diff main...feature', 'Changes on feature since it split from main'], ['Inspect', 'git show <commit>', 'Show one commit'], ['Inspect', 'git blame <file>', 'Who last changed each line'],
  ['Inspect', 'git shortlog -sn', 'Commit counts per author'], ['Inspect', 'git reflog', 'Every place HEAD has been; the safety net for recovery'], ['Inspect', 'git bisect start', 'Binary-search for the commit that introduced a bug (then bisect good / bad)'],
  ['Branches', 'git branch', 'List local branches'], ['Branches', 'git branch -a', 'List local and remote branches'], ['Branches', 'git switch -c <name>', 'Create and switch to a new branch'], ['Branches', 'git switch <name>', 'Switch branches'], ['Branches', 'git switch -', 'Switch back to the previous branch'],
  ['Branches', 'git branch -d <name>', 'Delete a merged branch'], ['Branches', 'git branch -D <name>', 'Force-delete a branch'], ['Branches', 'git branch -m <new-name>', 'Rename the current branch'], ['Branches', 'git branch -vv', 'Show tracking info and last commit'],
  ['Merge & rebase', 'git merge <branch>', 'Merge a branch into the current one'], ['Merge & rebase', 'git merge --no-ff <branch>', 'Always create a merge commit'], ['Merge & rebase', 'git merge --squash <branch>', 'Combine all changes into one staged change'], ['Merge & rebase', 'git merge --abort', 'Cancel a merge in progress'],
  ['Merge & rebase', 'git rebase main', 'Replay your commits on top of main'], ['Merge & rebase', 'git rebase -i HEAD~5', 'Interactively edit, squash or reorder the last 5 commits'], ['Merge & rebase', 'git rebase --continue', 'Continue after resolving conflicts'], ['Merge & rebase', 'git rebase --abort', 'Cancel a rebase'],
  ['Merge & rebase', 'git cherry-pick <commit>', 'Apply one commit onto the current branch'], ['Merge & rebase', 'git checkout --theirs <file>', 'During a conflict, take their version of a file (use --ours for yours)'],
  ['Remotes', 'git remote -v', 'List remotes'], ['Remotes', 'git remote add origin <url>', 'Add a remote'], ['Remotes', 'git fetch --all --prune', 'Download all remote changes and drop deleted remote branches'], ['Remotes', 'git pull', 'Fetch and integrate remote changes'],
  ['Remotes', 'git pull --rebase', 'Fetch and rebase your commits on top'], ['Remotes', 'git push', 'Upload commits'], ['Remotes', 'git push -u origin <branch>', 'Push a new branch and set its upstream'], ['Remotes', 'git push --force-with-lease', 'Safer force push; fails if someone else pushed'],
  ['Remotes', 'git push origin --delete <branch>', 'Delete a remote branch'], ['Remotes', 'git remote set-url origin <url>', 'Change a remote URL'],
  ['Stash', 'git stash', 'Shelve uncommitted changes'], ['Stash', 'git stash -u', 'Stash including untracked files'], ['Stash', 'git stash list', 'List stashes'], ['Stash', 'git stash pop', 'Apply the latest stash and drop it'], ['Stash', 'git stash apply stash@{1}', 'Apply a specific stash and keep it'], ['Stash', 'git stash drop stash@{0}', 'Delete a stash'],
  ['Tags', 'git tag', 'List tags'], ['Tags', 'git tag -a v1.0.0 -m "Release 1.0.0"', 'Create an annotated tag'], ['Tags', 'git push origin --tags', 'Push all tags'], ['Tags', 'git tag -d v1.0.0', 'Delete a local tag'],
  ['Undo', 'git restore <file>', 'Discard unstaged changes in a file'], ['Undo', 'git restore --staged <file>', 'Unstage a file but keep its changes'], ['Undo', 'git restore --source=HEAD~1 <file>', 'Restore a file from an earlier commit'], ['Undo', 'git reset --soft HEAD~1', 'Undo the last commit, keep changes staged'],
  ['Undo', 'git reset HEAD~1', 'Undo the last commit, keep changes unstaged'], ['Undo', 'git reset --hard HEAD~1', 'Undo the last commit and delete its changes (destructive)'], ['Undo', 'git reset --hard origin/main', 'Make local branch identical to the remote (destructive)'],
  ['Undo', 'git revert <commit>', 'Create a new commit that undoes a commit (safe for shared history)'], ['Undo', 'git revert -m 1 <merge-commit>', 'Undo a merge commit'], ['Undo', 'git checkout <commit> -- <file>', 'Bring a file back from a commit'],
  ['Undo', 'git reflog   # then   git reset --hard HEAD@{2}', 'Recover from a bad reset or rebase'], ['Undo', 'git branch <name> <commit>', 'Rescue a lost commit by giving it a branch'], ['Undo', 'git clean -fd', 'Delete untracked files and folders (destructive; try -n first)'],
  ['Undo', 'git commit --amend --author="Name <email>"', 'Change the author of the last commit'], ['Undo', 'git rm -r --cached .  &&  git add .', 'Re-apply .gitignore to files already tracked'],
  ['Worktrees', 'git worktree add ../hotfix main', 'Check out another branch in a separate folder'], ['Worktrees', 'git worktree list', 'List worktrees'], ['Worktrees', 'git submodule update --init --recursive', 'Fetch submodules'], ['Cleanup', 'git gc --prune=now', 'Garbage-collect and compact the repo'], ['Cleanup', 'git fetch --prune', 'Remove references to deleted remote branches'],
  ['Cleanup', 'git branch --merged | grep -v "\\*" | xargs git branch -d', 'Delete all local branches already merged'], ['Cleanup', 'git ls-files --others --ignored --exclude-standard', 'List ignored files present on disk']
];

const IGNORE = {
  'Node': `node_modules/\nnpm-debug.log*\nyarn-debug.log*\nyarn-error.log*\npnpm-debug.log*\n.npm\n.pnpm-store/\n.yarn/cache\n.yarn/install-state.gz\n*.tgz\n.eslintcache\n.node_repl_history\ncoverage/\n.nyc_output/\ndist/\nbuild/`,
  'Next.js': `.next/\nout/\nnext-env.d.ts\n.vercel\n*.tsbuildinfo`,
  'React / Vite': `dist/\ndist-ssr/\nbuild/\n.vite/\n*.local\nstorybook-static/`,
  'Python': `__pycache__/\n*.py[cod]\n*$py.class\n*.so\n.Python\nbuild/\ndist/\n*.egg-info/\n.eggs/\nvenv/\n.venv/\nenv/\n.pytest_cache/\n.mypy_cache/\n.ruff_cache/\n.tox/\n.coverage\nhtmlcov/\n.ipynb_checkpoints/\npip-log.txt`,
  'Go': `*.exe\n*.exe~\n*.dll\n*.so\n*.dylib\n*.test\n*.out\nvendor/\ngo.work\n/bin/`,
  'Rust': `/target/\n**/*.rs.bk\n*.pdb\n# Cargo.lock is usually committed for binaries but not libraries`,
  'Java': `*.class\n*.log\n*.jar\n*.war\n*.ear\nhs_err_pid*\ntarget/\nbuild/\n.gradle/\nout/`,
  'Kotlin / Android': `*.iml\n.gradle/\nlocal.properties\n.idea/\n.DS_Store\nbuild/\n*.apk\n*.aab\n*.ap_\n.cxx/\ncaptures/`,
  'Swift / Xcode': `build/\nDerivedData/\n*.xcuserstate\n*.xcworkspace/xcuserdata/\n*.xcodeproj/xcuserdata/\n.swiftpm/\nPods/\n*.ipa\n*.dSYM.zip`,
  'Ruby': `*.gem\n*.rbc\n/.config\n/coverage/\n/tmp/\n/log/\n.bundle/\nvendor/bundle\n.byebug_history`,
  'PHP / Laravel': `/vendor/\nnode_modules/\n.env\n.env.backup\n.phpunit.result.cache\n/storage/*.key\n/public/hot\n/public/storage\nHomestead.json\nHomestead.yaml`,
  '.NET / C#': `bin/\nobj/\n*.user\n*.suo\n.vs/\n*.nupkg\npackages/\nTestResults/\n*.log`,
  'C / C++': `*.o\n*.obj\n*.a\n*.lib\n*.so\n*.dylib\n*.dll\n*.exe\n*.out\nbuild/\ncmake-build-*/\nCMakeCache.txt\nCMakeFiles/`,
  'Terraform': `.terraform/\n*.tfstate\n*.tfstate.*\ncrash.log\n*.tfvars\noverride.tf\n.terraformrc`,
  'Docker': `.docker/\ndocker-compose.override.yml\n*.pid`,
  'Unity': `[Ll]ibrary/\n[Tt]emp/\n[Oo]bj/\n[Bb]uild/\n[Ll]ogs/\n[Uu]ser[Ss]ettings/\n*.csproj\n*.sln`,
  'Environment & secrets': `.env\n.env.*\n!.env.example\n*.pem\n*.key\nsecrets.*\n*.p12\n.aws/credentials`,
  'Logs & temp': `*.log\nlogs/\n*.tmp\n*.temp\n*.swp\n*~\n.cache/`,
  'macOS': `.DS_Store\n.AppleDouble\n.LSOverride\n._*\n.Spotlight-V100\n.Trashes\n.fseventsd`,
  'Windows': `Thumbs.db\nehthumbs.db\nDesktop.ini\n$RECYCLE.BIN/\n*.lnk`,
  'Linux': `*~\n.directory\n.Trash-*\n.nfs*`,
  'VS Code': `.vscode/*\n!.vscode/settings.json\n!.vscode/tasks.json\n!.vscode/launch.json\n!.vscode/extensions.json\n*.code-workspace`,
  'JetBrains': `.idea/\n*.iml\n*.iws\nout/\ncmake-build-*/`,
  'Vim / Emacs': `*.swp\n*.swo\n*~\n.netrwhist\n\\#*\\#\n.#*\n*.elc`
};

const REGEXES = [
  ['Email address', String.raw`^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$`, '', 'Practical email check (not full RFC 5322)', 'ada@example.com'],
  ['URL (http/https)', String.raw`^https?:\/\/(?:www\.)?[-a-zA-Z0-9@:%._+~#=]{1,256}\.[a-zA-Z0-9()]{1,6}\b[-a-zA-Z0-9()@:%_+.~#?&/=]*$`, '', 'Web address with optional path and query', 'https://example.com/a?b=1'],
  ['Domain name', String.raw`^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$`, 'i', 'Hostname with TLD', 'sub.example.co.uk'],
  ['IPv4 address', String.raw`^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)(?:\.(?!$)|$)){4}$`, '', 'Four octets 0-255', '192.168.1.10'],
  ['IPv6 address (full form)', String.raw`^(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}$`, 'i', 'Eight groups; does not handle :: shorthand', '2001:0db8:85a3:0000:0000:8a2e:0370:7334'],
  ['MAC address', String.raw`^(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}$`, '', 'Colon or hyphen separated', '00:1A:2B:3C:4D:5E'],
  ['Date (YYYY-MM-DD)', String.raw`^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$`, '', 'ISO calendar date', '2026-12-04'],
  ['Date (DD/MM/YYYY)', String.raw`^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/\d{4}$`, '', 'Day-first date', '04/12/2026'],
  ['Time (24-hour)', String.raw`^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$`, '', 'HH:MM or HH:MM:SS', '23:59:59'],
  ['Time (12-hour)', String.raw`^(0?[1-9]|1[0-2]):[0-5]\d\s?(AM|PM)$`, 'i', 'With AM/PM', '9:30 PM'],
  ['ISO 8601 date-time', String.raw`^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$`, '', 'Timestamp with zone', '2026-12-04T10:30:00Z'],
  ['Hex colour', String.raw`^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$`, 'i', '#RGB, #RGBA, #RRGGBB, #RRGGBBAA', '#2563eb'],
  ['Phone (US/Canada)', String.raw`^(?:\+1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}$`, '', 'Common US formats', '(415) 555-2671'],
  ['Phone (E.164)', String.raw`^\+[1-9]\d{1,14}$`, '', 'International format', '+14155552671'],
  ['Phone (India mobile)', String.raw`^(?:\+91[\s-]?)?[6-9]\d{9}$`, '', '10-digit mobile with optional +91', '+91 9876543210'],
  ['US ZIP code', String.raw`^\d{5}(?:-\d{4})?$`, '', '5 digits or ZIP+4', '94103-1234'],
  ['UK postcode', String.raw`^[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}$`, 'i', 'Royal Mail format', 'SW1A 1AA'],
  ['India PIN code', String.raw`^[1-9]\d{5}$`, '', 'Six digits, no leading zero', '400001'],
  ['Username', String.raw`^[a-z0-9_-]{3,16}$`, 'i', '3-16 letters, digits, _ or -', 'ada_l-01'],
  ['Strong password', String.raw`^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^\w\s]).{8,}$`, '', '8+ chars with lower, upper, digit, symbol', 'Passw0rd!'],
  ['URL slug', String.raw`^[a-z0-9]+(?:-[a-z0-9]+)*$`, '', 'Lowercase words joined by hyphens', 'my-first-post'],
  ['UUID', String.raw`^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$`, 'i', 'UUID versions 1-8', '123e4567-e89b-42d3-a456-426614174000'],
  ['Semantic version', String.raw`^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$`, '', 'SemVer 2.0', '1.4.0-beta.2+build5'],
  ['Git commit SHA', String.raw`^[0-9a-f]{7,40}$`, 'i', 'Short or full hash', '9fceb02'],
  ['Integer', String.raw`^-?\d+$`, '', 'Whole number with optional sign', '-42'],
  ['Decimal number', String.raw`^-?\d*\.?\d+$`, '', 'Number with optional fraction', '3.14'],
  ['Number with thousands separators', String.raw`^\d{1,3}(,\d{3})*(\.\d+)?$`, '', 'Comma grouped', '1,234,567.89'],
  ['Currency amount', String.raw`^\$?\d{1,3}(?:,\d{3})*(?:\.\d{2})?$`, '', 'Dollar amount', '$1,299.00'],
  ['Card number (digits, spaces, dashes)', String.raw`^(?:\d[ -]?){13,19}$`, '', 'Shape check only; verify with Luhn', '4242 4242 4242 4242'],
  ['IBAN', String.raw`^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$`, '', 'International bank account number (shape only)', 'GB82WEST12345698765432'],
  ['India PAN', String.raw`^[A-Z]{5}\d{4}[A-Z]$`, '', 'Permanent Account Number', 'ABCDE1234F'],
  ['India GSTIN', String.raw`^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$`, '', 'GST identification number', '27ABCDE1234F1Z5'],
  ['India Aadhaar', String.raw`^[2-9]\d{3}\s?\d{4}\s?\d{4}$`, '', '12 digits, optional spaces', '2345 6789 0123'],
  ['Latitude, longitude', String.raw`^[-+]?([1-8]?\d(\.\d+)?|90(\.0+)?),\s*[-+]?(180(\.0+)?|((1[0-7]\d)|([1-9]?\d))(\.\d+)?)$`, '', 'Decimal degrees pair', '37.7749, -122.4194'],
  ['Base64 string', String.raw`^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$`, '', 'Standard alphabet with padding', 'SGVsbG8gd29ybGQ='],
  ['JWT shape', String.raw`^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*$`, '', 'Three dot-separated base64url parts', 'aaa.bbb.ccc'],
  ['HTML tag', String.raw`<\/?[\w-]+(?:\s+[^>]*)?>`, 'g', 'Find opening/closing tags', '<div class="a">text</div>'],
  ['Markdown link', String.raw`\[([^\]]+)\]\(([^)\s]+)\)`, 'g', 'Captures text and URL', '[docs](https://x.dev)'],
  ['URLs in text', String.raw`https?:\/\/[^\s<>"']+`, 'g', 'Extract links from prose', 'see https://a.com and http://b.org'],
  ['Emails in text', String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`, 'g', 'Extract email addresses from prose', 'mail a@x.com or b@y.org'],
  ['Hashtag', String.raw`#\w+`, 'g', 'Words starting with #', '#regex #dev'],
  ['@mention', String.raw`@\w+`, 'g', 'Words starting with @', '@ada @linus'],
  ['Duplicate words', String.raw`\b(\w+)\s+\1\b`, 'gi', 'Repeated adjacent word', 'the the cat'],
  ['Leading/trailing whitespace', String.raw`^\s+|\s+$`, 'g', 'Use to trim', '  padded  '],
  ['Two or more spaces', String.raw` {2,}`, 'g', 'Find runs of spaces', 'a  b   c'],
  ['Blank lines', String.raw`^\s*$\n?`, 'gm', 'Empty or whitespace-only lines', 'a\n\nb'],
  ['File extension', String.raw`\.([A-Za-z0-9]+)$`, '', 'Captures the extension', 'archive.tar.gz']
];

const MORSE = { A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....', I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.', Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-', Y: '-.--', Z: '--..', 0: '-----', 1: '.----', 2: '..---', 3: '...--', 4: '....-', 5: '.....', 6: '-....', 7: '--...', 8: '---..', 9: '----.', '.': '.-.-.-', ',': '--..--', '?': '..--..', "'": '.----.', '!': '-.-.--', '/': '-..-.', '(': '-.--.', ')': '-.--.-', '&': '.-...', ':': '---...', ';': '-.-.-.', '=': '-...-', '+': '.-.-.', '-': '-....-', _: '..--.-', '"': '.-..-.', $: '...-..-', '@': '.--.-.' };
const MORSE_REV = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const CTRL = ['NUL|Null', 'SOH|Start of heading', 'STX|Start of text', 'ETX|End of text', 'EOT|End of transmission', 'ENQ|Enquiry', 'ACK|Acknowledge', 'BEL|Bell (beep)', 'BS|Backspace', 'HT|Horizontal tab', 'LF|Line feed (newline)', 'VT|Vertical tab', 'FF|Form feed', 'CR|Carriage return', 'SO|Shift out', 'SI|Shift in', 'DLE|Data link escape', 'DC1|Device control 1 (XON)', 'DC2|Device control 2', 'DC3|Device control 3 (XOFF)', 'DC4|Device control 4', 'NAK|Negative acknowledge', 'SYN|Synchronous idle', 'ETB|End of transmission block', 'CAN|Cancel', 'EM|End of medium', 'SUB|Substitute', 'ESC|Escape', 'FS|File separator', 'GS|Group separator', 'RS|Record separator', 'US|Unit separator'];

/* ---------- more helpers used by tools ---------- */
async function hmacGeneric(algo, key, msg) {
  const bs = /384|512/.test(algo) ? 128 : 64;
  if (key.length > bs) key = await digest(algo, key);
  const k = new Uint8Array(bs); k.set(key);
  const ip = k.map(b => b ^ 0x36), op = k.map(b => b ^ 0x5c);
  const inner = await digest(algo, new Uint8Array([...ip, ...msg]));
  return digest(algo, new Uint8Array([...op, ...inner]));
}
const TRACKING = /^(utm_.+|fbclid|gclid|gclsrc|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|igsh|yclid|twclid|ttclid|li_fat_id|mkt_tok|_hsenc|_hsmi|hsa_.+|vero_id|vero_conv|oly_anon_id|oly_enc_id|ref_src|ref_url|s_cid|spm|_ga|_gl|cmpid|pk_campaign|pk_kwd|pk_source|pk_medium|mtm_.+|rb_clickid|ck_subscriber_id|wickedid|zanpid|irclickid|sscid|_openstat|epik|ef_id|trk|trkinfo|si)$/i;
function cleanUrls(text, { all = false, hash = false, only = null } = {}) {
  return text.replace(/https?:\/\/[^\s<>"']+/g, (raw) => {
    let u; try { u = new URL(raw); } catch { return raw; }
    const kept = u.search.slice(1).split('&').filter(Boolean).filter(p => {
      if (all) return false;
      let k = p.split('=')[0]; try { k = decodeURIComponent(k.replace(/\+/g, ' ')); } catch { /* keep raw */ }
      return !(only ? only.test(k) : TRACKING.test(k));
    });
    u.search = kept.length ? '?' + kept.join('&') : '';
    if (hash) u.hash = '';
    return u.toString();
  });
}
function decodeB64(s) {
  let mime = '';
  const m = s.trim().match(/^data:([^,;]*)(?:;[^,]*)?,/i);
  if (m) { mime = m[1]; s = s.trim().slice(m[0].length); }
  s = s.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
  if (/[^A-Za-z0-9+/=]/.test(s)) throw new Error('That is not valid Base64 (unexpected characters)');
  s = s.replace(/=+$/, ''); if (s.length % 4 === 1) throw new Error('Invalid Base64 length');
  while (s.length % 4) s += '=';
  return { bytes: b64ToBuf(s), mime };
}
function minifySql(sql, keepComments) {
  const re = /'(?:[^']|'')*'|"(?:[^"]|"")*"|`[^`]*`|--[^\n]*|\/\*[\s\S]*?\*\//g;
  let last = 0, res = '';
  const add = (t) => { if (/\s$/.test(res) && t.startsWith(' ')) t = t.slice(1); res += t; };
  const seg = (t) => t.replace(/\s+/g, ' ').replace(/ ?([,;]) ?/g, '$1').replace(/\( /g, '(').replace(/ \)/g, ')');
  for (const m of sql.matchAll(re)) {
    add(seg(sql.slice(last, m.index))); last = m.index + m[0].length;
    if (m[0].startsWith('--') || m[0].startsWith('/*')) add(keepComments ? (m[0].startsWith('--') ? `/*${m[0].slice(2).trim()}*/` : m[0]) : ' ');
    else add(m[0]);
  }
  add(seg(sql.slice(last)));
  return res.trim();
}
const SQL_KW = new Set('select from where and or not in is null like between join inner left right full outer cross on as group by order having limit offset union all distinct insert into values update set delete create table alter drop index view primary key foreign references default constraint unique check case when then else end exists with over partition asc desc if begin commit rollback truncate returning using natural top fetch next rows only'.split(' '));
function highlightSql(code) {
  const wrap = h('pre', { class: 'out' });
  const re = /('(?:[^']|'')*')|("(?:[^"]|"")*"|`[^`]*`)|(--[^\n]*|\/\*[\s\S]*?\*\/)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)/g;
  let last = 0;
  for (const m of code.matchAll(re)) {
    wrap.append(code.slice(last, m.index)); last = m.index + m[0].length;
    if (m[1]) wrap.append(h('span', { style: { color: 'var(--ok)' } }, m[0]));
    else if (m[3]) wrap.append(h('span', { style: { color: 'var(--muted)', fontStyle: 'italic' } }, m[0]));
    else if (m[4]) wrap.append(h('span', { style: { color: 'var(--danger)' } }, m[0]));
    else if (m[5] && SQL_KW.has(m[5].toLowerCase())) wrap.append(h('b', {}, m[0]));
    else wrap.append(m[0]);
  }
  wrap.append(code.slice(last));
  return wrap;
}
function xmlError(doc) {
  const pe = doc.querySelector('parsererror'); if (!pe) return null;
  const t = pe.textContent || '';
  let m = t.match(/error on line (\d+) at column (\d+):\s*([^\n]*)/i);
  if (m) return { line: +m[1], col: +m[2], msg: m[3].replace(/\s*Below is a rendering.*$/i, '').trim() };
  m = t.match(/XML Parsing Error:\s*([^\n]*)[\s\S]*?Line Number (\d+), Column (\d+)/i);
  if (m) return { line: +m[2], col: +m[3], msg: m[1].trim() };
  return { line: 0, col: 0, msg: t.split('\n').find(x => x.trim()) || 'Not well-formed' };
}
function xmlPretty(doc, src, indent, minify) {
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const escA = s => esc(s).replace(/"/g, '&quot;');
  const nl = minify ? '' : '\n', pd = (d) => minify ? '' : indent.repeat(d);
  const ser = (n, d) => {
    switch (n.nodeType) {
      case 1: {
        const attrs = [...n.attributes].map(a => ` ${a.name}="${escA(a.value)}"`).join('');
        const kids = [...n.childNodes].filter(k => !(k.nodeType === 3 && !k.nodeValue.trim()));
        if (!kids.length) return `${pd(d)}<${n.nodeName}${attrs}/>`;
        if (kids.every(k => k.nodeType === 3 || k.nodeType === 4)) return `${pd(d)}<${n.nodeName}${attrs}>${kids.map(k => k.nodeType === 4 ? `<![CDATA[${k.nodeValue}]]>` : esc(minify ? k.nodeValue : k.nodeValue.trim())).join('')}</${n.nodeName}>`;
        return `${pd(d)}<${n.nodeName}${attrs}>${nl}${kids.map(k => ser(k, d + 1)).join(nl)}${nl}${pd(d)}</${n.nodeName}>`;
      }
      case 3: return pd(d) + esc(n.nodeValue.trim());
      case 4: return `${pd(d)}<![CDATA[${n.nodeValue}]]>`;
      case 8: return `${pd(d)}<!--${n.nodeValue}-->`;
      case 7: return `${pd(d)}<?${n.target} ${n.data}?>`;
      default: return '';
    }
  };
  const decl = (src.match(/^\s*(<\?xml[^?]*\?>)/) || [])[1];
  const body = [...doc.childNodes].filter(n => n.nodeType !== 10).map(n => ser(n, 0)).filter(Boolean).join(nl);
  return (decl ? decl + nl : '') + body;
}
const parseXml = (t) => new DOMParser().parseFromString(t, 'application/xml');

/** Shared factory for text <-> byte-radix tools (binary, octal, ascii decimal). */
function radixTool(root, { base, width, sample, label }) {
  const mode = opt('Direction', select([['enc', `Text → ${label}`], ['dec', `${label} → Text`]], 'enc'));
  const sep = opt('Separator', select([[' ', 'Space'], [',', 'Comma'], ['', 'None'], ['\n', 'New line']], ' '));
  const t = textTool(root, {
    sample, options: { mode, sep },
    fn: (text, o) => {
      if (o.mode === 'enc') return [...utf8(text)].map(b => b.toString(base).padStart(width, '0')).join(o.sep);
      let toks = text.trim().split(/[\s,;]+/).filter(Boolean);
      if (base === 2 && toks.length === 1 && /^[01]+$/.test(toks[0]) && toks[0].length % 8 === 0) toks = toks[0].match(/.{8}/g) || [];
      const valid = { 2: /^[01]+$/, 8: /^[0-7]+$/, 10: /^\d+$/ }[base];
      const bytes = toks.map(x => { if (!valid.test(x)) throw new Error(`"${x}" is not a valid base-${base} number`); const n = parseInt(x, base); if (n > 255) throw new Error(`${x} is larger than one byte (255)`); return n; });
      return fromUtf8(new Uint8Array(bytes));
    }
  });
  mode.addEventListener('change', () => { const was = t.res.value; if (was) { t.inp.value = was; t.run(); } });
}

/* ======================= the tools ======================= */
export default {
  'regex-tester'(root) {
    const pat = input({ value: String.raw`(\w+)@(\w+)\.com`, placeholder: 'Pattern, without the slashes' });
    const flagDefs = [['g', 'g global', true], ['i', 'i ignore case', false], ['m', 'm multiline', false], ['s', 's dot-all', false], ['u', 'u unicode', false], ['y', 'y sticky', false]];
    const flags = Object.fromEntries(flagDefs.map(([k, l, d]) => [k, checkbox(l, d)]));
    const txt = textarea({ rows: 8, value: 'Contact ada@example.com or grace@navy.com.\nNot an address: bob@site.org' });
    const repl = input({ placeholder: 'Replacement, e.g. $2: $1 (optional)' });
    const hi = h('div', { class: 'out', style: { whiteSpace: 'pre-wrap', wordBreak: 'break-word' } });
    const tbl = h('div'), rep = h('pre', { class: 'out hidden' }), err = errorBox(), info = h('p', { class: 'note' });
    const run = () => {
      err.textContent = ''; clear(tbl); clear(hi); rep.classList.add('hidden');
      const f = flagDefs.filter(([k]) => flags[k].checked).map(([k]) => k).join('');
      let re; try { re = new RegExp(pat.value, f); } catch (e) { err.textContent = e.message; hi.textContent = txt.value; info.textContent = ''; return; }
      const s = txt.value, ms = [];
      if (!pat.value) { hi.textContent = s; info.textContent = 'Enter a pattern'; return; }
      if (f.includes('g')) { let m, guard = 0; re.lastIndex = 0; while ((m = re.exec(s)) && guard++ < 5000) { ms.push(m); if (m[0] === '') re.lastIndex++; } }
      else { const m = re.exec(s); if (m) ms.push(m); }
      let last = 0;
      ms.forEach((m, i) => {
        hi.append(s.slice(last, m.index));
        if (m[0]) hi.append(h('mark', { style: { background: `color-mix(in srgb, currentColor ${i % 2 ? 32 : 18}%, transparent)`, color: 'inherit', borderRadius: '3px' } }, m[0]));
        last = m.index + m[0].length;
      });
      hi.append(s.slice(last));
      info.textContent = ms.length ? `${ms.length} match${ms.length > 1 ? 'es' : ''}` : 'No matches';
      if (ms.length) tbl.append(table(['#', 'Match', 'Index', 'Groups'], ms.slice(0, 500).map((m, i) => {
        const g = m.slice(1).map((x, j) => `${j + 1}: ${x === undefined ? '(unset)' : JSON.stringify(x)}`);
        if (m.groups) for (const [k, v] of Object.entries(m.groups)) g.push(`${k}: ${v === undefined ? '(unset)' : JSON.stringify(v)}`);
        return [i + 1, mono(m[0] === '' ? '(empty)' : m[0]), m.index, g.join('\n') || '-'];
      })));
      if (repl.value) { try { rep.textContent = s.replace(new RegExp(pat.value, f.includes('g') ? f : f + 'g'), repl.value); rep.classList.remove('hidden'); } catch { /* ignore */ } }
    };
    live([pat, txt, repl, ...Object.values(flags)], run);
    root.append(panel(row(field('Pattern', pat)), row(...Object.values(flags))), cols(field('Test text', txt), field('Highlighted matches', hi)), err, info, field('Replace with', repl), rep, tbl);
    run();
  },

  'diff-checker'(root) {
    const a = textarea({ rows: 10, value: 'The quick brown fox\njumps over the lazy dog.\nSame line.\nOld line here.', placeholder: 'Original' });
    const b = textarea({ rows: 10, value: 'The quick red fox\njumps over the lazy dog.\nSame line.\nA new line here.\nExtra line.', placeholder: 'Changed' });
    const mode = select([['lines', 'Lines'], ['words', 'Words'], ['chars', 'Characters']], 'lines');
    const ws = checkbox('Ignore whitespace', false), side = checkbox('Side by side', true);
    const res = h('div'), err = errorBox();
    const A = (alpha = 24) => `color-mix(in srgb, var(--ok) ${alpha}%, transparent)`, D = (alpha = 24) => `color-mix(in srgb, var(--danger) ${alpha}%, transparent)`;
    const run = async () => {
      err.textContent = '';
      try {
        const d = await lib.diff();
        const opts = { ignoreWhitespace: ws.checked };
        const parts = (mode.value === 'lines' ? d.diffLines : mode.value === 'words' ? d.diffWords : d.diffChars)(a.value, b.value, opts);
        const add = parts.filter(p => p.added).reduce((n, p) => n + (mode.value === 'lines' ? p.count : 1), 0), del = parts.filter(p => p.removed).reduce((n, p) => n + (mode.value === 'lines' ? p.count : 1), 0);
        const unit = mode.value === 'lines' ? 'lines' : mode.value === 'words' ? 'chunks' : 'chunks';
        clear(res).append(stats([[`Added ${unit}`, add], [`Removed ${unit}`, del], ['Identical', add + del === 0 ? 'Yes' : 'No']]));
        const box = { fontFamily: 'var(--mono, ui-monospace, monospace)', fontSize: '13px', whiteSpace: 'pre-wrap', wordBreak: 'break-word' };
        if (mode.value !== 'lines') {
          const pre = h('pre', { class: 'out', style: box });
          parts.forEach(p => pre.append(p.added || p.removed ? h('span', { style: { background: p.added ? A(30) : D(30), textDecoration: p.removed ? 'line-through' : 'none' } }, p.value) : p.value));
          res.append(pre); return;
        }
        const lines = (p) => { const l = p.value.split('\n'); if (l[l.length - 1] === '') l.pop(); return l; };
        const rowEl = (txt, bg, sign) => h('div', { style: { background: bg, padding: '0 8px', minHeight: '1.4em', display: 'flex', gap: '8px' } }, h('span', { style: { opacity: .55, width: '1ch', flex: 'none' } }, sign), h('span', {}, txt || ' '));
        if (side.checked) {
          const L = h('div', { class: 'out', style: { ...box, padding: 0, overflow: 'auto', whiteSpace: 'pre' } }), R = h('div', { class: 'out', style: { ...box, padding: 0, overflow: 'auto', whiteSpace: 'pre' } });
          parts.forEach(p => lines(p).forEach(t => {
            if (p.removed) { L.append(rowEl(t, D(), '-')); R.append(rowEl('', 'transparent', '')); }
            else if (p.added) { L.append(rowEl('', 'transparent', '')); R.append(rowEl(t, A(), '+')); }
            else { L.append(rowEl(t, 'transparent', '')); R.append(rowEl(t, 'transparent', '')); }
          }));
          res.append(cols(field('Original', L), field('Changed', R)));
        } else {
          const U = h('div', { class: 'out', style: { ...box, padding: 0 } });
          parts.forEach(p => lines(p).forEach(t => U.append(rowEl(t, p.added ? A() : p.removed ? D() : 'transparent', p.added ? '+' : p.removed ? '-' : ''))));
          res.append(U);
        }
      } catch (e) { err.textContent = e.message; }
    };
    live([a, b, mode, ws, side], run);
    root.append(panel(row(field('Compare by', mode), ws, side)), cols(field('Original', a), field('Changed', b)), err, res);
    run();
  },

  'jwt-decoder'(root) {
    const sample = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
    const tok = textarea({ rows: 5, value: sample, placeholder: 'Paste a JWT' });
    const secret = input({ value: 'your-256-bit-secret', placeholder: 'HMAC secret (HS256/384/512)' });
    const b64sec = checkbox('Secret is Base64-encoded', false);
    const res = h('div'), err = errorBox();
    const run = async () => {
      err.textContent = ''; clear(res);
      const t = tok.value.trim().replace(/^Bearer\s+/i, '');
      if (!t) return;
      const parts = t.split('.');
      if (parts.length < 2) { err.textContent = 'A JWT has three dot-separated parts'; return; }
      let header, payload;
      try { header = JSON.parse(fromUtf8(b64uToBytes(parts[0]))); payload = JSON.parse(fromUtf8(b64uToBytes(parts[1]))); } catch { err.textContent = 'Could not decode the header or payload (not valid base64url JSON)'; return; }
      const claims = [];
      const tfmt = (v) => typeof v === 'number' ? new Date(v * 1000).toLocaleString() + ' (' + relTime(v * 1000) + ')' : String(v);
      for (const [k, label] of [['iat', 'Issued at'], ['nbf', 'Not before'], ['exp', 'Expires']]) if (k in payload) claims.push([label + ` (${k})`, tfmt(payload[k])]);
      const now = Date.now() / 1000;
      const status = payload.exp != null && payload.exp < now ? 'Expired' : payload.nbf != null && payload.nbf > now ? 'Not valid yet' : payload.exp != null ? 'Currently valid (time claims)' : 'No expiry claim';
      const sigPanel = h('p', { class: 'note' }, '');
      const alg = header.alg;
      const hs = { HS256: 'SHA-256', HS384: 'SHA-384', HS512: 'SHA-512' }[alg];
      if (hs && parts.length === 3) {
        try {
          const keyBytes = b64sec.checked ? b64uToBytes(secret.value) : utf8(secret.value);
          const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: hs }, false, ['sign']);
          const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, utf8(parts[0] + '.' + parts[1])));
          const ok = bufToB64(sig).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') === parts[2];
          sigPanel.textContent = ok ? 'Signature verified with this secret.' : 'Signature does NOT match this secret.'; sigPanel.style.color = ok ? 'var(--ok)' : 'var(--danger)';
        } catch (e) { sigPanel.textContent = 'Could not verify: ' + e.message; }
      } else sigPanel.textContent = alg === 'none' ? 'Unsecured token (alg: none): there is no signature.' : `Signature check is only available for HS256/384/512 here (this token uses ${alg || 'unknown'}). Asymmetric tokens need the issuer's public key.`;
      res.append(cols(field('Header', out(JSON.stringify(header, null, 2))), field('Payload', out(JSON.stringify(payload, null, 2)))),
        kv([['Status', status], ['Algorithm', alg || '-'], ...claims, ...(payload.iss ? [['Issuer (iss)', payload.iss]] : []), ...(payload.sub ? [['Subject (sub)', payload.sub]] : []), ...(payload.aud ? [['Audience (aud)', [].concat(payload.aud).join(', ')]] : [])]), sigPanel,
        note('Decoding happens in your browser. A JWT payload is only encoded, not encrypted: never put secrets in it.'));
    };
    live([tok, secret, b64sec], run);
    root.append(field('Token', tok), panel(row(field('Secret (optional, to verify HMAC)', secret), b64sec)), err, res);
    run();
  },

  'uuid-generator'(root) {
    const ver = select([['v4', 'Version 4 (random)'], ['v7', 'Version 7 (time-ordered)'], ['nil', 'Nil (all zeros)'], ['max', 'Max (all ones)']], 'v4');
    const count = num(5, { min: 1, max: 1000 });
    const upper = checkbox('Uppercase', false), nodash = checkbox('No hyphens', false), braces = checkbox('Braces {…}', false);
    const o = out(); const chk = input({ placeholder: 'Paste a UUID to inspect' }), chkOut = h('p', { class: 'note' });
    const fmt = (b) => { const x = [...b].map(v => pad(v.toString(16))).join(''); return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`; };
    const make = () => {
      if (ver.value === 'nil') return '00000000-0000-0000-0000-000000000000';
      if (ver.value === 'max') return 'ffffffff-ffff-ffff-ffff-ffffffffffff';
      const b = crypto.getRandomValues(new Uint8Array(16));
      if (ver.value === 'v7') { const ts = Date.now(); for (let i = 0; i < 6; i++) b[i] = Math.floor(ts / 2 ** (8 * (5 - i))) & 255; b[6] = (b[6] & 0x0f) | 0x70; }
      else b[6] = (b[6] & 0x0f) | 0x40;
      b[8] = (b[8] & 0x3f) | 0x80; return fmt(b);
    };
    const gen = () => {
      o.textContent = Array.from({ length: Math.max(1, Math.min(1000, +count.value || 1)) }, () => { let u = make(); if (nodash.checked) u = u.replace(/-/g, ''); if (upper.checked) u = u.toUpperCase(); if (braces.checked) u = `{${u}}`; return u; }).join('\n');
    };
    const inspect = () => {
      const v = chk.value.trim().replace(/[{}]/g, '').replace(/^urn:uuid:/i, '');
      if (!v) { chkOut.textContent = ''; return; }
      const m = v.replace(/-/g, '').match(/^[0-9a-f]{32}$/i);
      if (!m) { chkOut.textContent = 'Not a valid UUID'; return; }
      const x = v.replace(/-/g, ''), ver_ = parseInt(x[12], 16), variant = parseInt(x[16], 16);
      let s = `Valid UUID · version ${ver_} · variant ${(variant & 8) === 0 ? 'NCS' : (variant & 4) === 0 ? 'RFC 4122/9562' : (variant & 2) === 0 ? 'Microsoft' : 'reserved'}`;
      if (ver_ === 7) s += ' · timestamp ' + new Date(parseInt(x.slice(0, 12), 16)).toISOString();
      chkOut.textContent = s;
    };
    live([ver, count, upper, nodash, braces], gen); chk.addEventListener('input', inspect);
    root.append(panel(row(field('Type', ver), field('How many', count), upper, nodash, braces), h('div', { style: { marginTop: '12px' } }, actions(button('Generate', gen, 'primary'), copyBtn(() => o.textContent)))), o, panel(field('Inspect a UUID', chk), chkOut));
    gen();
  },

  'base64'(root) {
    textTool(root, {
      sample: 'Hello, world! Ünïcödé works too.', inputLabel: 'Text', outputLabel: 'Base64',
      options: { url: checkbox('URL-safe (no padding)', false), wrap: checkbox('Wrap at 76 chars', false) },
      fn: (t, o) => { let s = bufToB64(utf8(t)); if (o.url) s = s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); if (o.wrap) s = s.replace(/(.{76})/g, '$1\n'); return s; }
    });
    const dataUrl = checkbox('Output as data URL', true), fout = textarea({ readonly: true, rows: 5, placeholder: 'Base64 of the file appears here' }), info = h('p', { class: 'note' });
    let last = null;
    const show = () => { if (!last) return; fout.value = dataUrl.checked ? `data:${last.f.type || 'application/octet-stream'};base64,${last.b}` : last.b; };
    dataUrl.addEventListener('change', show);
    root.append(panel(h('p', { class: 'note' }, 'Or encode a file (it never leaves your browser):'), fileDrop({ label: 'Drop a file to encode', onFiles: async ([f]) => { last = { f, b: bufToB64(await readBuffer(f)) }; info.textContent = `${f.name} · ${fmtBytes(f.size)} → ${fmtBytes(last.b.length)} of Base64`; show(); } }), info, dataUrl, fout, actions(copyBtn(() => fout.value, 'Copy'))));
  },

  'timestamp-converter'(root) {
    const val = input({ value: String(Math.floor(Date.now() / 1000)), placeholder: 'Unix seconds/ms, ISO 8601, or any date text' });
    const tzs = tzList(); const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const tz = select(tzs, tzs.includes(local) ? local : tzs[0]);
    const nowBox = h('div', { class: 'big mono' }), res = h('div'), err = errorBox();
    const parse = (s) => {
      s = s.trim(); if (!s) return null;
      if (/^-?\d+(\.\d+)?$/.test(s)) { const n = parseFloat(s); return new Date(Math.abs(n) >= 1e11 ? n : n * 1000); }
      const d = new Date(s); return isNaN(d) ? undefined : d;
    };
    const run = () => {
      err.textContent = ''; clear(res);
      const d = parse(val.value);
      if (d === null) return; if (d === undefined || isNaN(d)) { err.textContent = 'Could not understand that value'; return; }
      const ms = d.getTime(), jan1 = Date.UTC(d.getUTCFullYear(), 0, 1), doy = Math.floor((ms - jan1) / 864e5) + 1;
      const wk = (() => { const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())); const day = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - day); return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); })();
      res.append(kv([['Unix (seconds)', clickCode(String(Math.floor(ms / 1000)))], ['Unix (milliseconds)', clickCode(String(ms))], ['ISO 8601 (UTC)', clickCode(d.toISOString())], ['UTC', d.toUTCString()], ['Your local time', d.toString()], [tz.value, fmtIn(d, tz.value)],
        ['Relative', relTime(ms)], ['Day of year / ISO week', `${doy} / W${pad(wk)}`]]));
    };
    live([val, tz], run);
    const nowBtn = button('Use now', () => { val.value = String(Math.floor(Date.now() / 1000)); run(); });
    const picker = input({ type: 'datetime-local' }); picker.addEventListener('input', () => { if (picker.value) { val.value = new Date(picker.value).toISOString(); run(); } });
    root.append(panel(h('div', {}, h('span', { class: 'note' }, 'Now (Unix): '), nowBox), row(field('Timestamp or date', val), field('Time zone', tz), field('Pick a date (local)', picker)), actions(nowBtn)), err, res);
    every(1000, () => { nowBox.textContent = Math.floor(Date.now() / 1000); });
    run();
  },

  'color-tools'(root) {
    const picker = color('#2563eb'), txt = input({ value: '#2563eb', placeholder: 'Any CSS colour: #hex, rgb(), hsl(), oklch(), name' });
    const sw = h('div', { style: { height: '90px', borderRadius: '10px', border: '1px solid rgba(128,128,128,.35)', backgroundImage: 'linear-gradient(45deg,#ccc 25%,transparent 25%,transparent 75%,#ccc 75%),linear-gradient(45deg,#ccc 25%,#fff 25%,#fff 75%,#ccc 75%)', backgroundSize: '16px 16px', backgroundPosition: '0 0,8px 8px', position: 'relative', overflow: 'hidden' } });
    const fill = h('div', { style: { position: 'absolute', inset: 0 } }); sw.append(fill);
    const res = h('div'), err = errorBox(), tints = h('div', { style: { display: 'flex', borderRadius: '8px', overflow: 'hidden' } });
    const update = () => {
      err.textContent = ''; const c = parseColor(txt.value);
      if (!c) { err.textContent = 'Not a colour I can read'; return; }
      const hs = toHsl(c), hv = toHsv(c), ok = toOklch(c), a = c.a < 1 ? ` / ${+c.a.toFixed(3)}` : '';
      fill.style.background = `rgba(${c.r},${c.g},${c.b},${c.a})`;
      const rgb = `rgb(${Math.round(c.r)} ${Math.round(c.g)} ${Math.round(c.b)}${a})`, hsl = `hsl(${Math.round(hs.h)} ${Math.round(hs.s)}% ${Math.round(hs.l)}%${a})`;
      clear(res).append(kv([['HEX', clickCode(toHex(c))], ['HEX (uppercase)', clickCode(toHex(c).toUpperCase())], ['RGB', clickCode(rgb)], ['RGB (legacy)', clickCode(c.a < 1 ? `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${+c.a.toFixed(3)})` : `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`)],
        ['HSL', clickCode(hsl)], ['HSV / HSB', clickCode(`hsv(${Math.round(hv.h)}, ${Math.round(hv.s)}%, ${Math.round(hv.v)}%)`)], ['OKLCH', clickCode(`oklch(${(ok.l * 100).toFixed(1)}% ${ok.c.toFixed(3)} ${ok.h.toFixed(1)}${a})`)], ['Luminance', relLum(c).toFixed(4)]]));
      clear(tints);
      for (let i = 0; i < 11; i++) { const l = 95 - i * 9; const css = `hsl(${hs.h} ${hs.s}% ${l}%)`; tints.append(h('div', { title: css, style: { flex: 1, height: '34px', background: css, cursor: 'pointer' }, onclick: () => copy(css) })); }
      if (picker.value !== toHex({ ...c, a: 1 })) picker.value = toHex({ ...c, a: 1 });
    };
    picker.addEventListener('input', () => { txt.value = picker.value; update(); });
    txt.addEventListener('input', update);
    root.append(panel(sw, row(field('Pick', picker), field('Colour value', txt))), err, res, field('Lightness scale (click to copy)', tints));
    update();
  },

  'contrast-checker'(root) {
    const fgP = color('#1f2937'), bgP = color('#ffffff'), fg = input({ value: '#1f2937' }), bg = input({ value: '#ffffff' });
    const preview = h('div', { style: { padding: '18px', borderRadius: '10px', border: '1px solid rgba(128,128,128,.35)' } }, h('div', { style: { fontSize: '24px', fontWeight: 700 } }, 'Large heading text'), h('div', { style: { fontSize: '15px' } }, 'Normal body text sits here. The quick brown fox jumps over the lazy dog.'));
    const big = h('div', { class: 'big' }), res = h('div'), err = errorBox();
    const run = () => {
      err.textContent = ''; const f = parseColor(fg.value), b = parseColor(bg.value);
      if (!f || !b) { err.textContent = 'Enter two valid colours'; return; }
      const B = flatten(b), F = flatten(f, B), r = contrast(F, B);
      preview.style.background = toHex(B); preview.style.color = toHex(F);
      big.textContent = r.toFixed(2) + ' : 1';
      const pf = (ok) => h('b', { style: { color: ok ? 'var(--ok)' : 'var(--danger)' } }, ok ? 'Pass' : 'Fail');
      clear(res).append(table(['Level', 'Needs', 'Result'], [['Normal text AA', '4.5 : 1', pf(r >= 4.5)], ['Normal text AAA', '7 : 1', pf(r >= 7)], ['Large text AA (24px or 19px bold)', '3 : 1', pf(r >= 3)], ['Large text AAA', '4.5 : 1', pf(r >= 4.5)], ['UI components and graphics AA', '3 : 1', pf(r >= 3)]]));
    };
    const link = (p, t) => { p.addEventListener('input', () => { t.value = p.value; run(); }); t.addEventListener('input', () => { const c = parseColor(t.value); if (c) p.value = toHex({ ...c, a: 1 }); run(); }); };
    link(fgP, fg); link(bgP, bg);
    const swap = button('Swap colours', () => { [fg.value, bg.value] = [bg.value, fg.value]; for (const [p, t] of [[fgP, fg], [bgP, bg]]) { const c = parseColor(t.value); if (c) p.value = toHex({ ...c, a: 1 }); } run(); });
    root.append(panel(row(field('Text colour', row(fgP, fg)), field('Background', row(bgP, bg))), actions(swap)), err, panel(big, preview), res);
    run();
  },

  'url-cleaner'(root) {
    textTool(root, {
      sample: 'https://example.com/post?id=7&utm_source=newsletter&utm_medium=email&fbclid=IwAR0abc&gclid=Cj0K&ref=home#comments',
      placeholder: 'Paste links or text containing links', inputLabel: 'Links', outputLabel: 'Cleaned',
      options: { all: checkbox('Remove ALL query parameters', false), hash: checkbox('Remove #fragment', false) },
      fn: (t, o) => cleanUrls(t, o)
    });
    root.append(note('Removes utm_*, fbclid, gclid, msclkid, mc_eid, igshid, _ga, hsa_* and many other known tracking parameters. Everything else in the link is left untouched.'));
  },

  'regex-library'(root) {
    const test = input({ placeholder: 'Type a string to see which patterns match it' });
    const holder = h('div');
    root.append(panel(field('Test string', test)), holder);
    let rt;
    const fits = (r) => { if (!test.value) return ''; try { return new RegExp(r[1], r[2].replace('g', '')).test(test.value) ? 'Match' : '-'; } catch { return '?'; } };
    const build = () => {
      clear(holder);
      refTable(holder, {
        headers: ['Pattern', 'Regex', 'Flags', 'Notes', 'Example', ...(test.value ? ['Your string'] : [])],
        rows: REGEXES.map(r => [...r]),
        render: (r) => [h('b', {}, r[0]), clickCode('/' + r[1] + '/' + r[2], '/' + r[1] + '/' + r[2]), r[2] || '-', r[3], mono(r[4]), ...(test.value ? [fits(r) === 'Match' ? h('b', { style: { color: 'var(--ok)' } }, 'Match') : fits(r)] : [])],
        placeholder: 'Filter patterns, e.g. email, date, phone…'
      });
    };
    test.addEventListener('input', () => { clearTimeout(rt); rt = setTimeout(build, 200); });
    build();
    root.append(note('Click a regex to copy it. These are practical patterns; for security-critical validation use a dedicated library or verify server-side.'));
  },

  'base64-decode'(root) {
    const t = textTool(root, {
      sample: 'SGVsbG8sIHdvcmxkISDDnG7DrWPDtmTDqSB3b3JrcyB0b28u', inputLabel: 'Base64 (or data URL)', outputLabel: 'Decoded text',
      fn: (s) => { if (!s.trim()) return ''; return fromUtf8(decodeB64(s).bytes); }
    });
    const name = input({ value: 'decoded.bin' }), err = errorBox();
    root.append(panel(h('p', { class: 'note' }, 'Decoded bytes are not text? Save them as a file:'), row(field('File name', name), h('div', { style: { alignSelf: 'end' } }, button('Download as file', () => { err.textContent = ''; try { const { bytes, mime } = decodeB64(t.inp.value); download(new Blob([bytes], { type: mime || 'application/octet-stream' }), name.value || 'decoded.bin'); } catch (e) { err.textContent = e.message; } }, 'primary'))), err));
  },

  'url-encoder'(root) {
    textTool(root, {
      sample: 'name=Ada Lovelace&city=São Paulo & more?', inputLabel: 'Text', outputLabel: 'Encoded',
      options: { mode: opt('Mode', select([['component', 'Component (encodeURIComponent)'], ['uri', 'Whole URL (encodeURI)'], ['form', 'Form data (spaces as +)']], 'component')), lines: checkbox('Each line separately', false) },
      fn: (t, o) => {
        const e = (s) => o.mode === 'uri' ? encodeURI(s) : o.mode === 'form' ? encodeURIComponent(s).replace(/%20/g, '+').replace(/[!'()*~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()) : encodeURIComponent(s);
        return o.lines ? t.split('\n').map(e).join('\n') : e(t);
      }
    });
  },

  'url-decoder'(root) {
    textTool(root, {
      sample: 'name%3DAda%20Lovelace%26city%3DS%C3%A3o%20Paulo', inputLabel: 'Encoded', outputLabel: 'Decoded',
      options: { plus: checkbox('Treat + as space', false), lines: checkbox('Each line separately', false) },
      fn: (t, o) => {
        const d = (s) => { if (o.plus) s = s.replace(/\+/g, ' '); try { return decodeURIComponent(s); } catch { return s.replace(/(?:%[0-9a-f]{2})+/gi, m => { try { return decodeURIComponent(m); } catch { return m; } }); } };
        return o.lines ? t.split('\n').map(d).join('\n') : d(t);
      }
    });
  },

  'html-entities'(root) {
    textTool(root, {
      sample: `<a href="/search?q=a&b">Tom & Jerry's "café"</a>`, inputLabel: 'Text or HTML', outputLabel: 'Escaped',
      options: { nonascii: checkbox('Also encode non-ASCII as &#x…;', false), quotes: checkbox('Encode quotes', true) },
      fn: (t, o) => {
        let s = t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        if (o.quotes) s = s.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
        if (o.nonascii) s = [...s].map(c => c.codePointAt(0) > 126 ? `&#x${c.codePointAt(0).toString(16).toUpperCase()};` : c).join('');
        return s;
      }
    });
  },

  'html-decode'(root) {
    textTool(root, {
      sample: '&lt;p&gt;Tom &amp; Jerry&#39;s &quot;caf&eacute;&quot; &copy; 2026 &#x1F600; &nbsp;done&lt;/p&gt;', inputLabel: 'Entities', outputLabel: 'Decoded',
      fn: (t) => { const ta = document.createElement('textarea'); ta.innerHTML = t.replace(/</g, '&lt;'); return ta.value; }
    });
  },

  'hash-generator'(root) {
    const txt = textarea({ rows: 5, value: 'hello world', placeholder: 'Text to hash' });
    const key = input({ placeholder: 'HMAC key (leave empty for plain hashes)' });
    const fmt = select([['hex', 'Hex'], ['HEX', 'Hex (uppercase)'], ['b64', 'Base64']], 'hex');
    const res = h('div'), err = errorBox(), fileInfo = h('p', { class: 'note' });
    let file = null;
    const algos = [['MD5', 'MD5'], ['SHA-1', 'SHA-1'], ['SHA-256', 'SHA-256'], ['SHA-384', 'SHA-384'], ['SHA-512', 'SHA-512']];
    const run = async () => {
      err.textContent = '';
      try {
        const bytes = file || utf8(txt.value), k = key.value ? utf8(key.value) : null;
        const outs = await Promise.all(algos.map(([a]) => k ? hmacGeneric(a, k, bytes) : digest(a, bytes)));
        const show = (b) => fmt.value === 'b64' ? bufToB64(b) : fmt.value === 'HEX' ? bufToHex(b).toUpperCase() : bufToHex(b);
        clear(res).append(table(['Algorithm', k ? 'HMAC' : 'Hash'], algos.map(([, l], i) => [l, clickCode(show(outs[i]))])));
      } catch (e) { err.textContent = e.message; }
    };
    live([txt, key, fmt], run);
    const clearFile = button('Use the text instead', () => { file = null; fileInfo.textContent = ''; run(); });
    root.append(panel(field('Text', txt), fileDrop({ label: 'Or drop a file to hash its bytes', onFiles: async ([f]) => { file = new Uint8Array(await readBuffer(f)); fileInfo.textContent = `Hashing file ${f.name} (${fmtBytes(f.size)})`; run(); } }), fileInfo, row(field('HMAC key', key), field('Output', fmt)), actions(clearFile)), err, res,
      note('MD5 and SHA-1 are broken for security use; keep them for checksums and compatibility. Click any value to copy.'));
    run();
  },

  'nanoid-generator'(root) {
    const presets = { url: ['URL-safe (A-Za-z0-9_-)', '_-0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'], alnum: ['Letters and digits', '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'], lower: ['Lowercase and digits', '0123456789abcdefghijklmnopqrstuvwxyz'], digits: ['Digits only', '0123456789'], hex: ['Hex', '0123456789abcdef'], safe: ['No look-alikes', '23456789abcdefghjkmnpqrstuvwxyz'], custom: ['Custom…', ''] };
    const size = num(21, { min: 1, max: 256 }), count = num(5, { min: 1, max: 500 });
    const preset = select(Object.entries(presets).map(([k, v]) => [k, v[0]]), 'url'), custom = input({ value: 'ABCDEFGHJKLMNPQRSTUVWXYZ', placeholder: 'Your alphabet' });
    const o = out(), info = h('p', { class: 'note' });
    const gen = () => {
      const alpha = [...new Set(preset.value === 'custom' ? [...custom.value] : [...presets[preset.value][1]])];
      if (alpha.length < 2) { o.textContent = ''; info.textContent = 'The alphabet needs at least 2 distinct characters'; return; }
      const n = Math.max(1, Math.min(256, +size.value || 21)), cnt = Math.max(1, Math.min(500, +count.value || 1));
      const mask = (2 << (31 - Math.clz32((alpha.length - 1) | 1))) - 1, step = Math.ceil(1.6 * mask * n / alpha.length);
      const one = () => { let id = ''; while (id.length < n) { const b = crypto.getRandomValues(new Uint8Array(step)); for (let i = 0; i < step && id.length < n; i++) { const v = b[i] & mask; if (v < alpha.length) id += alpha[v]; } } return id; };
      o.textContent = Array.from({ length: cnt }, one).join('\n');
      const bits = n * Math.log2(alpha.length), exp = 0.5 * (Math.log10(2 * 0.01005) + n * Math.log10(alpha.length));
      info.textContent = `${alpha.length} symbols · ${bits.toFixed(0)} bits of entropy · roughly 10^${exp.toFixed(1)} IDs before a 1% chance of any collision`;
    };
    custom.classList.toggle('hidden', true);
    preset.addEventListener('change', () => custom.classList.toggle('hidden', preset.value !== 'custom'));
    live([size, count, preset, custom], gen);
    root.append(panel(row(field('Length', size), field('Alphabet', preset), field('', custom), field('How many', count)), h('div', { style: { marginTop: '12px' } }, actions(button('Generate', gen, 'primary'), copyBtn(() => o.textContent)))), info, o);
    gen();
  },

  'sql-formatter'(root) {
    const langs = [['sql', 'Standard SQL'], ['postgresql', 'PostgreSQL'], ['mysql', 'MySQL'], ['mariadb', 'MariaDB'], ['sqlite', 'SQLite'], ['transactsql', 'SQL Server (T-SQL)'], ['plsql', 'Oracle PL/SQL'], ['bigquery', 'BigQuery'], ['snowflake', 'Snowflake'], ['redshift', 'Redshift'], ['spark', 'Spark'], ['hive', 'Hive'], ['trino', 'Trino'], ['db2', 'DB2']];
    const hl = h('div');
    textTool(root, {
      sample: "select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.created_at > '2025-01-01' and u.active = true group by u.id, u.name having count(o.id) > 3 order by orders desc limit 20;",
      inputLabel: 'SQL', outputLabel: 'Formatted SQL',
      options: { language: opt('Dialect', select(langs, 'sql')), tab: opt('Indent', select([['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab']], '2')), kw: opt('Keywords', select([['upper', 'UPPERCASE'], ['lower', 'lowercase'], ['preserve', 'Keep as typed']], 'upper')) },
      fn: async (t, o) => {
        const { format } = await lib.sqlFormatter();
        const r = format(t, { language: o.language, tabWidth: o.tab === 'tab' ? 2 : +o.tab, useTabs: o.tab === 'tab', keywordCase: o.kw });
        clear(hl).append(field('Highlighted', highlightSql(r)));
        return r;
      }
    });
    root.append(hl);
  },

  'sql-minifier'(root) {
    textTool(root, {
      sample: `-- active users\nSELECT\n    id,\n    name   -- display name\nFROM users\nWHERE status = 'active  keep   spaces'\n  AND created_at > '2025-01-01'\n/* newest first */\nORDER BY id DESC;`,
      inputLabel: 'SQL', outputLabel: 'Minified',
      options: { keep: checkbox('Keep comments (as /* */)', false) },
      fn: (t, o) => minifySql(t, o.keep)
    });
  },

  'yaml-formatter'(root) {
    textTool(root, {
      sample: 'name:   My App\nversion: 1.2\nservers:\n    - host: a.example.com\n      port: 8080\n    - {host: b.example.com, port: 9090}\nenabled: yes\ntags: [web,  api]\n',
      inputLabel: 'YAML', outputLabel: 'Result',
      options: { to: opt('Output', select([['yaml', 'YAML'], ['json', 'JSON']], 'yaml')), indent: opt('Indent', select(['2', '4'], '2')), sort: checkbox('Sort keys', false) },
      fn: async (t, o) => {
        if (!t.trim()) return '';
        const m = await lib.yaml(); const y = m.load ? m : m.default;
        let docs; try { docs = y.loadAll(t); } catch (e) { throw new Error(e.reason ? `${e.reason} (line ${(e.mark?.line ?? 0) + 1}, column ${(e.mark?.column ?? 0) + 1})` : e.message); }
        const n = +o.indent;
        if (o.to === 'json') return JSON.stringify(docs.length === 1 ? docs[0] : docs, null, n);
        return docs.map(d => y.dump(d, { indent: n, sortKeys: o.sort, lineWidth: -1, noRefs: true })).join('---\n').trimEnd();
      }
    });
  },

  'xml-formatter'(root) {
    textTool(root, {
      sample: '<?xml version="1.0" encoding="UTF-8"?><catalog><book id="1"><title>Dune</title><author>Frank Herbert</author><price currency="USD">9.99</price></book><!-- more --><book id="2"><title>Neuromancer</title><author>William Gibson</author></book></catalog>',
      inputLabel: 'XML', outputLabel: 'Result',
      options: { mode: opt('Action', select([['pretty', 'Pretty-print'], ['min', 'Minify']], 'pretty')), indent: opt('Indent', select([['  ', '2 spaces'], ['    ', '4 spaces'], ['\t', 'Tab']], '  ')) },
      fn: (t, o) => {
        if (!t.trim()) return '';
        const doc = parseXml(t), e = xmlError(doc);
        if (e) throw new Error(`Not well-formed${e.line ? ` (line ${e.line}, column ${e.col})` : ''}: ${e.msg}`);
        return xmlPretty(doc, t, o.indent, o.mode === 'min');
      }
    });
  },

  'xml-validator'(root) {
    const ta = textarea({ rows: 14, value: '<?xml version="1.0"?>\n<note>\n  <to>Ada</to>\n  <from>Grace</from>\n  <body>Hello &amp; welcome</body>\n</note>', placeholder: 'Paste XML' });
    const res = h('div');
    const run = () => {
      clear(res); const t = ta.value; if (!t.trim()) return;
      const doc = parseXml(t), e = xmlError(doc);
      if (e) {
        const lines = t.split('\n'), ctx = e.line ? lines[e.line - 1] : '';
        res.append(h('p', { class: 'error' }, `Not well-formed${e.line ? ` at line ${e.line}, column ${e.col}` : ''}: ${e.msg}`));
        if (ctx) res.append(out(`${e.line}: ${ctx}\n${' '.repeat(String(e.line).length + 2 + Math.max(0, e.col - 1))}^`));
        return;
      }
      const all = doc.getElementsByTagName('*'); let depth = 0;
      const walk = (n, d) => { depth = Math.max(depth, d); for (const c of n.children) walk(c, d + 1); }; walk(doc.documentElement, 1);
      const attrs = [...all].reduce((n, el) => n + el.attributes.length, 0);
      res.append(h('p', { style: { color: 'var(--ok)', fontWeight: 600 } }, 'Well-formed XML'), stats([['Root element', doc.documentElement.nodeName], ['Elements', all.length], ['Attributes', attrs], ['Max depth', depth]]),
        note('This checks well-formedness (matching tags, valid escaping, a single root). It does not validate against a DTD or XSD schema.'));
    };
    ta.addEventListener('input', run);
    root.append(field('XML', ta), res); run();
  },

  'cron-helper'(root) {
    const expr = input({ value: '*/15 9-17 * * 1-5', placeholder: 'e.g. 0 9 * * 1-5' });
    const tz = select([['local', 'Your local time'], ['utc', 'UTC']], 'local'), cnt = num(8, { min: 1, max: 30 });
    const desc = h('div', { class: 'big' }), runs = h('div'), err = errorBox();
    const presets = [['Every minute', '* * * * *'], ['Every 5 minutes', '*/5 * * * *'], ['Hourly', '0 * * * *'], ['Daily at midnight', '0 0 * * *'], ['Weekdays 9:00', '0 9 * * 1-5'], ['Monday 8:30', '30 8 * * 1'], ['1st of month', '0 0 1 * *'], ['Every Sunday', '0 0 * * 0'], ['Yearly', '0 0 1 1 *']];
    let tok = 0;
    const run = async () => {
      const my = ++tok; err.textContent = '';
      const e = expr.value.trim(); if (!e) { desc.textContent = ''; clear(runs); return; }
      let text = '';
      try { const cs = await lib.cronstrue(); text = cs.toString(e, { use24HourTimeFormat: true }); } catch (x) { text = /Could not load/.test(x.message) ? '(description needs the cronstrue library, which could not load offline)' : 'Invalid expression: ' + String(x.message || x).replace(/^Error:\s*/, ''); }
      if (my !== tok) return;
      desc.textContent = text; clear(runs);
      try {
        const n = Math.max(1, Math.min(30, +cnt.value || 8)), utc = tz.value === 'utc';
        const times = cronNext(e, n, utc);
        if (!times.length) runs.append(note('No run found in the next 8 years.'));
        else runs.append(table(['#', 'Next run', 'In'], times.map((t, i) => [i + 1, new Date(t).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'medium', timeZone: utc ? 'UTC' : undefined }), relTime(t)])));
      } catch (x) { err.textContent = x.message; }
    };
    live([expr, tz, cnt], run);
    const fields = table(['Field', 'Allowed', 'Special'], [['Minute', '0-59', '* , - /'], ['Hour', '0-23', '* , - /'], ['Day of month', '1-31', '* , - / ?'], ['Month', '1-12 or JAN-DEC', '* , - /'], ['Day of week', '0-7 or SUN-SAT (0 and 7 are Sunday)', '* , - / ?']]);
    root.append(panel(row(field('Cron expression (5 fields; 6 with leading seconds)', expr), field('Time zone', tz), field('Runs to show', cnt)), h('div', { class: 'row', style: { marginTop: '10px' } }, ...presets.map(([l, v]) => button(l, () => { expr.value = v; run(); })))), panel(desc), err, runs, h('details', {}, h('summary', {}, 'Field reference'), fields),
      note('When both day-of-month and day-of-week are restricted, a run happens if either matches (standard cron behaviour).'));
    run();
  },

  'http-status'(root) {
    const rows = HTTP_STATUS.map(([c, n, d]) => [String(c), n, d, `${Math.floor(c / 100)}xx`]);
    const cls = { '1xx': 'var(--muted)', '2xx': 'var(--ok)', '3xx': 'inherit', '4xx': 'var(--danger)', '5xx': 'var(--danger)' };
    refTable(root, {
      headers: ['Code', 'Name', 'Meaning and typical use'], rows, placeholder: 'Search by code, name or meaning, e.g. 404 or redirect',
      filterCol: { col: 3, label: 'Class', options: [['1xx', '1xx Informational'], ['2xx', '2xx Success'], ['3xx', '3xx Redirection'], ['4xx', '4xx Client error'], ['5xx', '5xx Server error']] },
      render: (r) => [h('b', { class: 'mono', style: { color: cls[r[3]] } }, r[0]), r[1], r[2]]
    });
  },

  'mime-lookup'(root) {
    refTable(root, { headers: ['Extension', 'MIME type (click to copy)', 'Description'], rows: MIME.map(([e, m, d]) => ['.' + e, m, d]), render: (r) => [mono(r[0]), clickCode(r[1]), r[2]], placeholder: 'Type an extension (png) or a MIME type (application/json)…' });
  },

  'user-agent'(root) {
    const ta = textarea({ rows: 3, value: navigator.userAgent, placeholder: 'Paste a User-Agent string' }), res = h('div');
    const parse = (ua) => {
      let browser = 'Unknown', ver = '', device = 'Desktop';
      const bot = ua.match(/(Googlebot|bingbot|Slurp|DuckDuckBot|Baiduspider|YandexBot|facebookexternalhit|Twitterbot|LinkedInBot|Applebot|curl|Wget|python-requests|axios|node-fetch|Go-http-client|okhttp|PostmanRuntime|HeadlessChrome)\/?([\d.]*)/i);
      const rules = [[/Edg(?:e|A|iOS)?\/([\d.]+)/, 'Edge'], [/OPR\/([\d.]+)/, 'Opera'], [/SamsungBrowser\/([\d.]+)/, 'Samsung Internet'], [/(?:Firefox|FxiOS)\/([\d.]+)/, 'Firefox'], [/(?:Chrome|CriOS)\/([\d.]+)/, 'Chrome'], [/Version\/([\d.]+).*Safari/, 'Safari'], [/(?:MSIE |Trident\/.*rv:)([\d.]+)/, 'Internet Explorer']];
      for (const [re, name] of rules) { const m = ua.match(re); if (m) { browser = name; ver = m[1]; break; } }
      if (bot) { browser = bot[1]; ver = bot[2]; device = 'Bot / tool'; }
      let engine = /Trident|MSIE/.test(ua) ? 'Trident' : /Edge\/\d/.test(ua) ? 'EdgeHTML' : /(iPhone|iPad|iPod)/.test(ua) ? 'WebKit' : /Chrome|Chromium|Edg|OPR/.test(ua) ? 'Blink' : /Firefox|Gecko\/\d/.test(ua) && !/like Gecko/.test(ua.replace(/\(.*?\)/g, '')) ? 'Gecko' : /AppleWebKit/.test(ua) ? 'WebKit' : 'Unknown';
      if (/Firefox\//.test(ua) && !/iPhone|iPad/.test(ua)) engine = 'Gecko';
      let os = 'Unknown', osv = '';
      const nt = { '10.0': '10 / 11', '6.3': '8.1', '6.2': '8', '6.1': '7', '6.0': 'Vista', '5.1': 'XP' };
      let m;
      if ((m = ua.match(/(?:iPhone|CPU) OS (\d+[_\d]*)/)) && /iPhone|iPad|iPod/.test(ua)) { os = 'iOS'; osv = m[1].replace(/_/g, '.'); }
      else if ((m = ua.match(/Android (\d[\d.]*)/))) { os = 'Android'; osv = m[1]; }
      else if ((m = ua.match(/Windows NT ([\d.]+)/))) { os = 'Windows'; osv = nt[m[1]] || m[1]; }
      else if ((m = ua.match(/Mac OS X (\d+[_.\d]*)/))) { os = 'macOS'; osv = m[1].replace(/_/g, '.'); }
      else if (/CrOS/.test(ua)) os = 'ChromeOS'; else if (/Linux|X11/.test(ua)) os = 'Linux';
      if (!bot) device = /iPad|Tablet|PlayBook|Silk/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'Tablet' : /Mobi|iPhone|iPod|Android/.test(ua) ? 'Mobile' : /SmartTV|Tizen|Web0S|AppleTV|CrKey/.test(ua) ? 'TV' : 'Desktop';
      const arch = /arm64|aarch64/i.test(ua) ? 'ARM 64-bit' : /x86_64|x64|Win64|WOW64|amd64/i.test(ua) ? 'x86 64-bit' : /\barm/i.test(ua) ? 'ARM' : /i[3-6]86|x86/i.test(ua) ? 'x86 32-bit' : '-';
      return { browser, ver, engine, os, osv, device, arch };
    };
    const run = () => {
      clear(res); const ua = ta.value.trim(); if (!ua) return;
      const p = parse(ua);
      res.append(kv([['Browser', `${p.browser} ${p.ver}`.trim()], ['Engine', p.engine], ['Operating system', `${p.os} ${p.osv}`.trim()], ['Device type', p.device], ['Architecture hint', p.arch], ['Length', ua.length + ' characters']]));
      if (ua === navigator.userAgent && navigator.userAgentData) res.append(note('Client hints from this browser: ' + navigator.userAgentData.brands.map(b => `${b.brand} ${b.version}`).join(', ') + (navigator.userAgentData.mobile ? ' (mobile)' : '') + (navigator.userAgentData.platform ? ' on ' + navigator.userAgentData.platform : '')));
      res.append(note('User-Agent strings are partly frozen or spoofed by modern browsers (for example macOS always reports 10_15_7), so treat this as a hint, not proof.'));
    };
    ta.addEventListener('input', run);
    root.append(panel(field('User-Agent string', ta), actions(button('Use my browser', () => { ta.value = navigator.userAgent; run(); }))), res);
    run();
  },

  'browser-info'(root) {
    const box = h('div'); const yn = (b) => b ? 'Yes' : 'No';
    const build = () => {
      const n = navigator, s = screen; let gl = null, gl2 = false;
      try { const c = document.createElement('canvas'), g = c.getContext('webgl') || c.getContext('experimental-webgl'); if (g) { const e = g.getExtension('WEBGL_debug_renderer_info'); gl = { r: e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER), v: e ? g.getParameter(e.UNMASKED_VENDOR_WEBGL) : g.getParameter(g.VENDOR) }; } gl2 = !!document.createElement('canvas').getContext('webgl2'); } catch { /* no webgl */ }
      const ls = (() => { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch { return false; } })();
      const mq = (q) => matchMedia(q).matches, c = n.connection || {};
      const sections = {
        'Browser': [['User-Agent', n.userAgent], ['Platform', n.userAgentData?.platform || n.platform], ['Brands', (n.userAgentData?.brands || []).map(b => `${b.brand} ${b.version}`).join(', ') || '-'], ['Language', n.language], ['All languages', (n.languages || []).join(', ')], ['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone], ['Cookies enabled', yn(n.cookieEnabled)], ['Online', yn(n.onLine)], ['Do Not Track', n.doNotTrack ?? 'unset'], ['Secure context (HTTPS)', yn(window.isSecureContext)]],
        'Display': [['Screen', `${s.width} × ${s.height}`], ['Available screen', `${s.availWidth} × ${s.availHeight}`], ['Viewport', `${innerWidth} × ${innerHeight}`], ['Pixel ratio', devicePixelRatio], ['Colour depth', s.colorDepth + ' bit'], ['Orientation', s.orientation?.type || '-'], ['HDR display', yn(mq('(dynamic-range: high)'))], ['Wide gamut (P3)', yn(mq('(color-gamut: p3)'))]],
        'Hardware': [['Logical CPU cores', n.hardwareConcurrency || '-'], ['Device memory', n.deviceMemory ? n.deviceMemory + ' GB (approx.)' : 'not exposed'], ['Touch points', n.maxTouchPoints], ['GPU', gl ? `${gl.r} (${gl.v})` : 'WebGL unavailable'], ['Network type', c.effectiveType ? `${c.effectiveType}, ~${c.downlink} Mbps, RTT ${c.rtt} ms` : 'not exposed']],
        'Preferences': [['Dark mode', yn(mq('(prefers-color-scheme: dark)'))], ['Reduced motion', yn(mq('(prefers-reduced-motion: reduce)'))], ['Increased contrast', yn(mq('(prefers-contrast: more)'))], ['Hover-capable pointer', yn(mq('(hover: hover)'))], ['Fine pointer (mouse)', yn(mq('(pointer: fine)'))]]
      };
      const feats = [['WebGL', !!gl], ['WebGL 2', gl2], ['WebGPU', 'gpu' in n], ['WebAssembly', typeof WebAssembly === 'object'], ['Service workers', 'serviceWorker' in n], ['Web workers', typeof Worker === 'function'], ['WebRTC', 'RTCPeerConnection' in window], ['Web Audio', !!(window.AudioContext || window.webkitAudioContext)], ['Media devices (camera/mic)', !!n.mediaDevices], ['Async clipboard', !!n.clipboard], ['Notifications', 'Notification' in window], ['Geolocation', 'geolocation' in n], ['IndexedDB', 'indexedDB' in window], ['localStorage', ls], ['Web Crypto', !!(window.crypto && crypto.subtle)], ['WebSocket', 'WebSocket' in window], ['OffscreenCanvas', 'OffscreenCanvas' in window], ['File System Access', 'showOpenFilePicker' in window], ['Web Share', 'share' in n], ['Web Bluetooth', 'bluetooth' in n], ['WebUSB', 'usb' in n], ['Web Serial', 'serial' in n], ['Gamepad API', 'getGamepads' in n], ['Vibration', 'vibrate' in n], ['Speech synthesis', 'speechSynthesis' in window], ['Speech recognition', !!(window.SpeechRecognition || window.webkitSpeechRecognition)], ['Payment Request', 'PaymentRequest' in window], ['WebXR', 'xr' in n], ['Screen wake lock', 'wakeLock' in n], ['Intl.Segmenter', 'Segmenter' in Intl], ['Container queries', CSS.supports('container-type: inline-size')], ['CSS :has()', CSS.supports('selector(:has(a))')], ['View transitions', 'startViewTransition' in document]];
      clear(box);
      for (const [t, rows] of Object.entries(sections)) box.append(h('h3', {}, t), kv(rows.map(([k, v]) => [k, v == null ? '-' : String(v)])));
      box.append(h('h3', {}, 'Feature support'), table(['Feature', 'Supported'], feats.map(([k, v]) => [k, h('b', { style: { color: v ? 'var(--ok)' : 'var(--muted)' } }, v ? 'Yes' : 'No')])));
      const st = h('span', {}, 'checking…');
      box.append(h('h3', {}, 'Storage'), kv([['Quota / used', st]]));
      if (n.storage && n.storage.estimate) n.storage.estimate().then(e => { st.textContent = `${fmtBytes(e.quota)} quota, ${fmtBytes(e.usage)} used`; }).catch(() => { st.textContent = 'not available'; }); else st.textContent = 'not available';
    };
    let t; const onResize = () => { clearTimeout(t); t = setTimeout(build, 150); };
    window.addEventListener('resize', onResize); onLeave(() => window.removeEventListener('resize', onResize));
    root.append(note('Everything here is read locally from your browser; nothing is sent anywhere.'), box, actions(button('Copy as text', () => copy(box.innerText))));
    build();
  },

  'keyboard-tester'(root) {
    const pad_ = h('div', { tabindex: 0, class: 'panel', style: { outline: 'none', textAlign: 'center', padding: '28px', cursor: 'pointer', userSelect: 'none' } });
    const big = h('div', { class: 'big mono', style: { fontSize: '44px', minHeight: '56px' } }, 'Click here, then press any key'), combo = h('div', { class: 'mono', style: { fontSize: '18px', marginTop: '8px', color: 'var(--muted)' } });
    const info = h('div'), hist = h('div'); const log = [];
    const keyName = (e) => e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    const handler = (e) => {
      e.preventDefault();
      const mods = [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.shiftKey && 'Shift', e.metaKey && 'Meta'].filter(Boolean);
      const cmb = [...mods, ['Control', 'Alt', 'Shift', 'Meta'].includes(e.key) ? null : keyName(e)].filter(Boolean).join('+');
      big.textContent = keyName(e); combo.textContent = cmb;
      clear(info).append(kv([['event.key', clickCode(e.key === ' ' ? '" "' : e.key, e.key === ' ' ? '" " (space)' : e.key)], ['event.code', clickCode(e.code)], ['keyCode (deprecated)', e.keyCode], ['location', ['standard', 'left', 'right', 'numpad'][e.location] || e.location], ['Modifiers', mods.join(' + ') || 'none'], ['Repeat', yn(e.repeat)], ['Caps Lock on', yn(e.getModifierState && e.getModifierState('CapsLock'))], ['Shortcut string', clickCode(cmb)]]));
      if (!e.repeat) { log.unshift([cmb, e.code, e.key === ' ' ? 'Space' : e.key]); log.length = Math.min(log.length, 12); clear(hist).append(table(['Shortcut', 'code', 'key'], log.map(r => r.map(x => mono(x))))); }
    };
    const yn = (b) => b ? 'Yes' : 'No';
    pad_.addEventListener('keydown', handler); pad_.addEventListener('click', () => pad_.focus());
    pad_.append(big, combo);
    root.append(pad_, note('The area captures keys while focused (even Tab, arrows and Space). Click elsewhere to release it. Some OS or browser shortcuts (Cmd+Q, Ctrl+W) cannot be intercepted.'), info, field('Recent presses', hist));
    pad_.focus();
  },

  'hex-encoder'(root) {
    textTool(root, {
      sample: 'Hello, 世界!', inputLabel: 'Text', outputLabel: 'Hex (UTF-8 bytes)',
      options: { style: opt('Format', select([[' ', '48 65 6c'], ['', '48656c'], [', ', '48, 65, 6c'], ['0x', '0x48, 0x65'], ['\\x', '\\x48\\x65']], ' ')), up: checkbox('Uppercase', false) },
      fn: (t, o) => {
        let a = [...utf8(t)].map(b => b.toString(16).padStart(2, '0')); if (o.up) a = a.map(x => x.toUpperCase());
        return o.style === '0x' ? a.map(x => '0x' + x).join(', ') : o.style === '\\x' ? a.map(x => '\\x' + x).join('') : a.join(o.style);
      }
    });
  },

  'hex-decoder'(root) {
    textTool(root, {
      sample: '48 65 6c 6c 6f 2c 20 e4 b8 96 e7 95 8c 21', inputLabel: 'Hex bytes', outputLabel: 'Text',
      fn: (t) => {
        const s = t.replace(/0x/gi, '').replace(/\\x/gi, '').replace(/[\s,;:.-]/g, '');
        if (!s) return ''; if (/[^0-9a-f]/i.test(s)) throw new Error('Contains characters that are not hexadecimal'); if (s.length % 2) throw new Error('Odd number of hex digits (each byte needs two)');
        return fromUtf8(Uint8Array.from(s.match(/../g).map(x => parseInt(x, 16))));
      }
    });
  },

  'binary-converter'(root) { radixTool(root, { base: 2, width: 8, sample: 'Hi 👋', label: 'Binary' }); },
  'ascii-converter'(root) { radixTool(root, { base: 10, width: 1, sample: 'Hello!', label: 'Decimal codes' }); },
  'octal-converter'(root) { radixTool(root, { base: 8, width: 3, sample: 'Hello!', label: 'Octal' }); },

  'unicode-converter'(root) {
    const mode = opt('Direction', select([['enc', 'Text → escapes'], ['dec', 'Escapes → text']], 'enc'));
    const t = textTool(root, {
      sample: 'Café ☕ 😀', inputLabel: 'Input', outputLabel: 'Output',
      options: { mode, style: opt('Escape style', select([['js', '\\uXXXX (JS / JSON)'], ['es6', '\\u{X} (ES6)'], ['py', '\\uXXXX / \\UXXXXXXXX (Python)'], ['html', '&#xX; (HTML)'], ['css', '\\X (CSS)']], 'js')), all: checkbox('Escape ASCII too', false) },
      fn: (s, o) => {
        if (o.mode === 'dec') {
          const re = /\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})|\\U([0-9a-fA-F]{8})|\\x([0-9a-fA-F]{2})|&#x([0-9a-fA-F]+);|&#(\d+);|U\+([0-9a-fA-F]{4,6})|\\([0-9a-fA-F]{1,6}) ?/g;
          return s.replace(re, (m, a, b, c, d, e, f, g, i) => { if (i != null && o.style !== 'css') return m; const cp = parseInt(a || b || c || d || e || g || i || f, f ? 10 : 16); return cp > 0x10ffff ? m : String.fromCodePoint(cp); });
        }
        return [...s].map(ch => {
          const cp = ch.codePointAt(0); if (cp < 128 && !o.all) return ch;
          const x = cp.toString(16).toUpperCase();
          switch (o.style) {
            case 'es6': return `\\u{${x}}`;
            case 'html': return `&#x${x};`;
            case 'css': return `\\${x} `;
            case 'py': return cp > 0xffff ? `\\U${x.padStart(8, '0')}` : `\\u${x.padStart(4, '0')}`;
            default: return cp > 0xffff ? ch.split('').map(u => `\\u${u.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`).join('') : `\\u${x.padStart(4, '0')}`;
          }
        }).join('');
      }
    });
    mode.addEventListener('change', () => { const was = t.res.value; if (was) { t.inp.value = was; t.run(); } });
  },

  'code-point-converter'(root) {
    const mode = opt('Direction', select([['enc', 'Text → code points'], ['dec', 'Code points → text']], 'enc'));
    const t = textTool(root, {
      sample: 'A é 世 😀', inputLabel: 'Input', outputLabel: 'Output',
      options: { mode, fmt: opt('Notation', select([['U+', 'U+0041'], ['hex', '0x41'], ['dec', '65 (decimal)']], 'U+')) },
      fn: (s, o) => {
        if (o.mode === 'enc') return [...s].map(ch => { const cp = ch.codePointAt(0); return o.fmt === 'U+' ? 'U+' + hex(cp, 4) : o.fmt === 'hex' ? '0x' + cp.toString(16) : String(cp); }).join(' ');
        return s.trim().split(/[\s,;]+/).filter(Boolean).map(tok => {
          const m = o.fmt === 'dec' ? tok.match(/^(\d+)$/) : o.fmt === 'hex' ? tok.match(/^(?:0x)?([0-9a-f]+)$/i) : tok.match(/^(?:U\+|0x)?([0-9a-f]+)$/i);
          if (!m) throw new Error(`"${tok}" does not match the selected notation`);
          const cp = parseInt(m[1], o.fmt === 'dec' ? 10 : 16); if (cp > 0x10ffff) throw new Error(`${tok} is beyond U+10FFFF`); return String.fromCodePoint(cp);
        }).join('');
      }
    });
    mode.addEventListener('change', () => { const was = t.res.value; if (was) { t.inp.value = was; t.run(); } });
  },

  'base32-encoder'(root) {
    const ALPHA = { rfc: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567', hex: '0123456789ABCDEFGHIJKLMNOPQRSTUV', crock: '0123456789ABCDEFGHJKMNPQRSTVWXYZ' };
    const mode = opt('Direction', select([['enc', 'Encode'], ['dec', 'Decode']], 'enc'));
    const t = textTool(root, {
      sample: 'Hello, Base32!', inputLabel: 'Input', outputLabel: 'Output',
      options: { mode, alpha: opt('Alphabet', select([['rfc', 'RFC 4648 (A-Z 2-7)'], ['hex', 'Extended hex (0-9 A-V)'], ['crock', 'Crockford']], 'rfc')), pad: checkbox('Padding (=)', true) },
      fn: (s, o) => {
        const A = ALPHA[o.alpha];
        if (o.mode === 'enc') {
          let bits = 0, v = 0, r = '';
          for (const b of utf8(s)) { v = (v << 8) | b; bits += 8; while (bits >= 5) { r += A[(v >>> (bits - 5)) & 31]; bits -= 5; } v &= (1 << bits) - 1; }
          if (bits) r += A[(v << (5 - bits)) & 31];
          if (o.pad) while (r.length % 8) r += '=';
          return r;
        }
        let bits = 0, v = 0; const bytes = [];
        for (const c of s.toUpperCase().replace(/[\s=-]/g, '')) { const i = A.indexOf(c); if (i < 0) throw new Error(`"${c}" is not in this Base32 alphabet`); v = (v << 5) | i; bits += 5; if (bits >= 8) { bytes.push((v >>> (bits - 8)) & 255); bits -= 8; v &= (1 << bits) - 1; } }
        const u = Uint8Array.from(bytes);
        try { return new TextDecoder('utf-8', { fatal: true }).decode(u); } catch { return '(binary data) hex: ' + bufToHex(u); }
      }
    });
    mode.addEventListener('change', () => { const was = t.res.value; if (was && !was.startsWith('(binary')) { t.inp.value = was; t.run(); } });
  },

  'rot13'(root) {
    textTool(root, {
      sample: 'Hello, World! The quick brown fox.', inputLabel: 'Text', outputLabel: 'Rotated',
      options: { shift: opt('Letter shift', num(13, { min: 1, max: 25 })), digits: checkbox('Rotate digits by 5 (ROT5)', false), r47: checkbox('ROT47 (all printable ASCII)', false) },
      fn: (s, o) => {
        if (o.r47) return s.replace(/[!-~]/g, c => String.fromCharCode(33 + (c.charCodeAt(0) - 33 + 47) % 94));
        const k = ((parseInt(o.shift, 10) || 13) % 26 + 26) % 26;
        return s.replace(/[a-z]/gi, c => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(b + (c.charCodeAt(0) - b + k) % 26); }).replace(/\d/g, d => o.digits ? String((+d + 5) % 10) : d);
      }
    });
    root.append(note('With a shift of 13, applying the tool twice gives the original text back. This is obfuscation, not encryption.'));
  },

  'morse-code'(root) {
    const mode = opt('Direction', select([['enc', 'Text → Morse'], ['dec', 'Morse → Text']], 'enc')), wpm = num(15, { min: 5, max: 40 });
    const t = textTool(root, {
      sample: 'SOS Hello World', inputLabel: 'Input', outputLabel: 'Output', options: { mode },
      fn: (s, o) => {
        if (o.mode === 'enc') return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().split(/\s+/).filter(Boolean).map(w => [...w].map(c => MORSE[c]).filter(Boolean).join(' ')).join(' / ');
        return s.replace(/[·•]/g, '.').replace(/[−–—_]/g, '-').trim().split(/\s*(?:\/|\|)\s*|\s{3,}/).map(w => w.trim().split(/\s+/).filter(Boolean).map(c => MORSE_REV[c] || '?').join('')).join(' ');
      }
    });
    mode.addEventListener('change', () => { const was = t.res.value; if (was) { t.inp.value = was; t.run(); } });
    let ctx = null; onLeave(() => { if (ctx) ctx.close().catch(() => {}); });
    const play = () => {
      const code = mode.value === 'enc' ? t.res.value : t.inp.value; if (!code.trim()) return;
      if (ctx) ctx.close().catch(() => {});
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const dot = 1.2 / Math.max(5, +wpm.value || 15), osc = ctx.createOscillator(), g = ctx.createGain(); osc.frequency.value = 600; g.gain.value = 0; osc.connect(g); g.connect(ctx.destination); osc.start();
      let tm = ctx.currentTime + 0.05;
      for (const ch of code) {
        if (ch === '.' || ch === '-') { const len = ch === '.' ? dot : 3 * dot; g.gain.setValueAtTime(0.4, tm); g.gain.setValueAtTime(0, tm + len); tm += len + dot; }
        else if (ch === ' ') tm += 2 * dot; else if (ch === '/') tm += 2 * dot;
      }
      osc.stop(tm + 0.1);
    };
    root.append(actions(field('Playback speed (WPM)', wpm), button('Play as sound', play)));
    root.append(h('details', {}, h('summary', {}, 'Morse alphabet'), table(['Char', 'Code'], Object.entries(MORSE).map(([k, v]) => [mono(k), mono(v)]))));
  },

  'unicode-inspector'(root) {
    const ta = textarea({ rows: 4, value: 'Aé€世😀👨‍👩‍👧 ' + '​' + 'x', placeholder: 'Type or paste text' }), sum = h('div'), tbl = h('div');
    const GC = [['Lu', 'Uppercase letter'], ['Ll', 'Lowercase letter'], ['Lt', 'Titlecase letter'], ['Lm', 'Modifier letter'], ['Lo', 'Other letter'], ['Mn', 'Nonspacing mark'], ['Mc', 'Spacing mark'], ['Me', 'Enclosing mark'], ['Nd', 'Decimal digit'], ['Nl', 'Letter number'], ['No', 'Other number'], ['Pc', 'Connector punctuation'], ['Pd', 'Dash punctuation'], ['Ps', 'Open punctuation'], ['Pe', 'Close punctuation'], ['Pi', 'Initial quote'], ['Pf', 'Final quote'], ['Po', 'Other punctuation'], ['Sm', 'Math symbol'], ['Sc', 'Currency symbol'], ['Sk', 'Modifier symbol'], ['So', 'Other symbol'], ['Zs', 'Space separator'], ['Zl', 'Line separator'], ['Zp', 'Paragraph separator'], ['Cc', 'Control'], ['Cf', 'Format (invisible)'], ['Cs', 'Surrogate'], ['Co', 'Private use'], ['Cn', 'Unassigned']].map(([k, n]) => [new RegExp(`^\\p{${k}}$`, 'u'), k, n]);
    const SC = ['Latin', 'Greek', 'Cyrillic', 'Armenian', 'Hebrew', 'Arabic', 'Devanagari', 'Bengali', 'Tamil', 'Thai', 'Georgian', 'Hangul', 'Hiragana', 'Katakana', 'Han'].map(k => [new RegExp(`^\\p{Script=${k}}$`, 'u'), k]);
    const emoji = /^\p{Extended_Pictographic}$/u;
    const run = () => {
      const s = ta.value, cps = [...s]; clear(sum); clear(tbl);
      if (!s) return;
      let graphemes = cps.length; try { graphemes = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].length; } catch { /* old browser */ }
      sum.append(stats([['Code points', cps.length], ['Visible units (graphemes)', graphemes], ['UTF-16 units', s.length], ['UTF-8 bytes', utf8(s).length]]));
      const shown = cps.slice(0, 300);
      tbl.append(table(['Char', 'Code point', 'UTF-8', 'UTF-16', 'Category', 'Script'], shown.map(ch => {
        const cp = ch.codePointAt(0), g = GC.find(([re]) => re.test(ch)), sc = SC.find(([re]) => re.test(ch));
        const u16 = ch.length === 2 ? `${hex(ch.charCodeAt(0), 4)} ${hex(ch.charCodeAt(1), 4)}` : hex(cp, 4);
        const invisible = /^[\p{Cc}\p{Cf}\p{Z}]$/u.test(ch);
        return [h('span', { style: { fontSize: '20px' } }, invisible ? (cp < 32 ? String.fromCodePoint(0x2400 + cp) : '·') : ch), mono('U+' + hex(cp, 4)), mono([...utf8(ch)].map(b => hex(b)).join(' ')), mono(u16), g ? `${g[2]} (${g[1]})` : '-', emoji.test(ch) ? 'Emoji / pictograph' : sc ? sc[1] : /^\p{Script=Common}$/u.test(ch) ? 'Common' : /^\p{Script=Inherited}$/u.test(ch) ? 'Inherited' : 'Other'];
      })));
      if (cps.length > 300) tbl.append(note(`Showing the first 300 of ${cps.length} code points.`));
      if (/‍/.test(s)) tbl.append(note('Contains zero-width joiners (U+200D): sequences like 👨‍👩‍👧 are several code points drawn as one symbol.'));
    };
    ta.addEventListener('input', run);
    root.append(field('Text', ta), sum, tbl); run();
  },

  'url-parser'(root) {
    const inp = input({ value: 'https://user:pass@www.example.com:8443/docs/guide/index.html?lang=en&tag=a&tag=b&q=hello%20world#section-2', placeholder: 'Paste a URL' }), res = h('div'), err = errorBox();
    const run = () => {
      clear(res); err.textContent = ''; let v = inp.value.trim(); if (!v) return;
      let u, guessed = false; try { u = new URL(v); } catch { try { u = new URL('https://' + v); guessed = true; } catch { err.textContent = 'Not a valid URL'; return; } }
      res.append(kv([['Protocol', u.protocol], ['Username', u.username || '-'], ['Password', u.password || '-'], ['Host', u.host], ['Hostname', u.hostname], ['Port', u.port || `(default${u.protocol === 'https:' ? ' 443' : u.protocol === 'http:' ? ' 80' : ''})`], ['Origin', u.origin], ['Path', u.pathname], ['Query string', u.search || '-'], ['Fragment', u.hash || '-'], ['Normalized', clickCode(u.href)]]));
      if (guessed) res.append(note('No scheme found, so https:// was assumed.'));
      const segs = u.pathname.split('/').filter(Boolean); if (segs.length) res.append(h('h3', {}, 'Path segments'), table(['#', 'Segment'], segs.map((s, i) => [i + 1, mono(decodeURIComponent(s))])));
      const ps = [...u.searchParams]; if (ps.length) res.append(h('h3', {}, 'Query parameters'), table(['Key', 'Value (decoded)'], ps.map(([k, x]) => [mono(k), mono(x)])));
    };
    inp.addEventListener('input', run);
    root.append(field('URL', inp), err, res); run();
  },

  'utm-cleaner'(root) {
    textTool(root, {
      sample: 'https://shop.example.com/item/42?color=blue&utm_source=twitter&utm_medium=social&utm_campaign=spring_sale&utm_content=ad2&size=M#reviews',
      placeholder: 'Paste links or text containing links', inputLabel: 'Links', outputLabel: 'Without UTM parameters',
      options: { hash: checkbox('Remove #fragment', false) },
      fn: (t, o) => cleanUrls(t, { only: /^utm_/i, hash: o.hash })
    });
    root.append(note('Only utm_source, utm_medium, utm_campaign, utm_term, utm_content and other utm_* parameters are removed. Use the URL Cleaner for fbclid, gclid and friends.'));
  },

  'query-string-builder'(root) {
    const base = input({ value: 'https://example.com/search', placeholder: 'Base URL (optional)' }), space = select([['%20', 'Spaces as %20'], ['+', 'Spaces as +']], '%20');
    const box = h('div'), o = out(), items = [];
    const run = () => {
      const enc = (s) => { const e = encodeURIComponent(s); return space.value === '+' ? e.replace(/%20/g, '+') : e; };
      const qs = items.filter(p => p.k.value.trim()).map(p => `${enc(p.k.value)}=${enc(p.v.value)}`).join('&');
      const b = base.value.trim(); o.textContent = b ? b + (qs ? (b.includes('?') ? (/[?&]$/.test(b) ? '' : '&') : '?') + qs : '') : qs ? '?' + qs : '';
    };
    const add = (k = '', v = '') => {
      const p = { k: input({ value: k, placeholder: 'key' }), v: input({ value: v, placeholder: 'value' }) }, line = row(p.k, p.v, button('Remove', () => { line.remove(); items.splice(items.indexOf(p), 1); run(); }));
      items.push(p); box.append(line); live([p.k, p.v], run);
    };
    add('q', 'coffee & tea'); add('page', '2'); add('lang', 'en');
    live([base, space], run);
    root.append(panel(field('Base URL', base), box, actions(button('Add parameter', () => { add(); run(); }), field('', space))), o, actions(copyBtn(() => o.textContent)));
    run();
  },

  'query-string-parser'(root) {
    const inp = textarea({ rows: 3, value: 'https://example.com/search?q=coffee%20%26%20tea&page=2&tag=a&tag=b&empty=&flag#top', placeholder: 'Paste a URL or just the query string' }), res = h('div');
    const run = () => {
      clear(res); let s = inp.value.trim(); if (!s) return;
      s = s.replace(/#.*$/s, ''); const qi = s.indexOf('?');
      s = qi >= 0 ? s.slice(qi + 1) : /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? '' : s.replace(/^\?/, '');
      const dec = (x) => { try { return decodeURIComponent(x.replace(/\+/g, ' ')); } catch { return x; } };
      const pairs = s.split('&').filter(Boolean).map(p => { const i = p.indexOf('='); return i < 0 ? [dec(p), '', true] : [dec(p.slice(0, i)), dec(p.slice(i + 1)), false]; });
      if (!pairs.length) { res.append(note('No query parameters found.')); return; }
      const counts = {}; pairs.forEach(([k]) => counts[k] = (counts[k] || 0) + 1);
      const json = {}; pairs.forEach(([k, v]) => { json[k] = k in json ? [].concat(json[k], v) : v; });
      res.append(table(['#', 'Key', 'Value (decoded)', 'Note'], pairs.map(([k, v, noEq], i) => [i + 1, mono(k), mono(v), [counts[k] > 1 ? 'repeated key' : '', noEq ? 'no "="' : '', v === '' && !noEq ? 'empty value' : ''].filter(Boolean).join(', ')])), field('As JSON', out(JSON.stringify(json, null, 2))));
    };
    inp.addEventListener('input', run);
    root.append(field('URL or query string', inp), res); run();
  },

  'utm-builder'(root) {
    const url = input({ value: 'https://example.com/landing', placeholder: 'https://yoursite.com/page' });
    const f = { utm_source: input({ value: 'newsletter', placeholder: 'google, newsletter, twitter' }), utm_medium: input({ value: 'email', placeholder: 'cpc, email, social' }), utm_campaign: input({ value: 'spring_sale', placeholder: 'product, promo code or slogan' }), utm_term: input({ placeholder: 'paid keywords (optional)' }), utm_content: input({ placeholder: 'differentiate ads or links (optional)' }), utm_id: input({ placeholder: 'campaign id (optional)' }) };
    const lower = checkbox('Lowercase values', true), under = checkbox('Spaces to underscores', true), o = out(), err = errorBox(), warn = h('p', { class: 'note' });
    const run = () => {
      err.textContent = ''; warn.textContent = '';
      let u; try { u = new URL(url.value.trim()); } catch { o.textContent = ''; err.textContent = 'Enter a full URL starting with https://'; return; }
      const missing = [];
      for (const [k, c] of Object.entries(f)) { let v = c.value.trim(); if (!v) { if (['utm_source', 'utm_medium', 'utm_campaign'].includes(k)) missing.push(k); u.searchParams.delete(k); continue; } if (lower.checked) v = v.toLowerCase(); if (under.checked) v = v.replace(/\s+/g, '_'); u.searchParams.set(k, v); }
      if (missing.length) warn.textContent = 'Recommended but empty: ' + missing.join(', ');
      o.textContent = u.toString();
    };
    live([url, ...Object.values(f), lower, under], run);
    root.append(panel(field('Website URL', url), row(field('Source *', f.utm_source), field('Medium *', f.utm_medium), field('Campaign *', f.utm_campaign)), row(field('Term', f.utm_term), field('Content', f.utm_content), field('ID', f.utm_id)), row(lower, under)), err, warn, o, actions(copyBtn(() => o.textContent, 'Copy link')));
    run();
  },

  'http-client'(root) {
    const f = reqForm(false); const [method, urlEl, hd, body] = f.els;
    method.value = 'GET'; urlEl.value = 'https://jsonplaceholder.typicode.com/todos/1'; hd.value = 'Accept: application/json';
    const timeout = num(30, { min: 1, max: 300 }), send = button('Send request', null, 'primary'), err = errorBox(), res = h('div');
    const go = async () => {
      clear(res); const r = f.get(); if (!r.url) throw new Error('Enter a URL'); new URL(r.url);
      const headers = new Headers(); for (const [k, v] of r.headers) { try { headers.append(k, v); } catch { /* skip invalid */ } }
      const init = { method: r.method, headers }; if (r.body && !['GET', 'HEAD'].includes(r.method)) init.body = r.body;
      const ac = new AbortController(), to = setTimeout(() => ac.abort(), (+timeout.value || 30) * 1000); init.signal = ac.signal;
      const t0 = performance.now(); let resp, buf;
      try { resp = await fetch(r.url, init); buf = await resp.arrayBuffer(); }
      catch (e) {
        if (e.name === 'AbortError') throw new Error('Request timed out');
        throw new Error('The request failed before any response could be read. Usual causes: the server does not allow cross-origin requests (CORS), the address is wrong or offline, or an https page is calling plain http. Browsers enforce CORS and this page cannot bypass it; use cURL for servers without CORS.');
      } finally { clearTimeout(to); }
      const ms = performance.now() - t0, ct = resp.headers.get('content-type') || '';
      const colour = resp.status < 300 ? 'var(--ok)' : resp.status < 400 ? 'inherit' : 'var(--danger)';
      res.append(h('p', {}, h('b', { class: 'big', style: { color: colour } }, `${resp.status} ${resp.statusText}`)), stats([['Time', Math.round(ms) + ' ms'], ['Size', fmtBytes(buf.byteLength)], ['Type', ct.split(';')[0] || '-']]));
      const hs = [...resp.headers]; res.append(h('h3', {}, `Response headers (${hs.length})`), hs.length ? table(['Header', 'Value'], hs.map(([k, v]) => [mono(k), mono(v)])) : note('No readable headers. Cross-origin responses only expose headers the server lists in Access-Control-Expose-Headers.'));
      if (/^image\//.test(ct)) { const url = URL.createObjectURL(new Blob([buf], { type: ct })); res.append(h('h3', {}, 'Body'), h('div', { class: 'preview' }, h('img', { src: url, style: { maxWidth: '100%' } }))); onLeave(() => URL.revokeObjectURL(url)); return; }
      let text = new TextDecoder().decode(buf); if (/json/i.test(ct) || /^\s*[[{]/.test(text)) { try { text = JSON.stringify(JSON.parse(text), null, 2); } catch { /* not json */ } }
      const big = text.length > 200000; const bodyBox = out(big ? text.slice(0, 200000) + '\n… truncated' : text);
      res.append(h('h3', {}, 'Body'), bodyBox, actions(copyBtn(() => text, 'Copy body')));
    };
    send.addEventListener('click', busy(send, go, err));
    root.append(f.node, panel(row(field('Timeout (seconds)', timeout), h('div', { style: { alignSelf: 'end' } }, send))), err, res,
      note('Requests go straight from your browser to the server you enter; nothing passes through this site. Because browsers enforce CORS, only servers that allow it can be read here. Headers such as User-Agent, Host and Cookie are controlled by the browser and cannot be overridden.'));
  },

  'curl-converter'(root) {
    const sample = `curl -X POST 'https://api.example.com/v1/users' \\\n  -H 'Content-Type: application/json' \\\n  -H 'Authorization: Bearer YOUR_TOKEN' \\\n  -d '{"name":"Ada","role":"admin"}'`;
    const inp = textarea({ rows: 7, value: sample, placeholder: 'Paste a curl command' });
    const target = select([['fetch', 'JavaScript (fetch)'], ['axios', 'JavaScript (Axios)'], ['python', 'Python (requests)'], ['go', 'Go (net/http)'], ['php', 'PHP (cURL)'], ['httpie', 'HTTPie']], 'fetch');
    const o = out(), err = errorBox();
    const gens = { fetch: genFetch, axios: genAxios, python: genPython, go: genGo, php: genPhp, httpie: (r) => genHttpie(r, { multiline: true }) };
    const run = () => { err.textContent = ''; if (!inp.value.trim()) { o.textContent = ''; return; } try { o.textContent = gens[target.value](parseCurl(inp.value), {}); } catch (e) { o.textContent = ''; err.textContent = e.message; } };
    live([inp, target], run);
    root.append(panel(field('cURL command', inp), row(field('Convert to', target))), err, o, actions(copyBtn(() => o.textContent, 'Copy code')),
      note('Understands -X, -H, -d/--data-raw/--data-urlencode, -F, -u, -A, -b, -e, -G, -I and --json. Flags that only affect transfer (-L, -s, -k, -o) are ignored.'));
    run();
  },

  'curl-generator'(root) {
    genTool(root, genCurl, { multiline: checkbox('One flag per line', true), follow: checkbox('Follow redirects (-L)', false), silent: checkbox('Silent (-s)', false), include: checkbox('Show response headers (-i)', false), compressed: checkbox('--compressed', false), insecure: checkbox('Skip TLS verification (-k)', false) });
  },
  'fetch-generator'(root) {
    genTool(root, genFetch, { then: checkbox('Use .then() chains', false), json: checkbox('Parse response as JSON', true), errors: checkbox('Throw on non-2xx', true) });
  },
  'axios-generator'(root) {
    genTool(root, genAxios, { cjs: checkbox('CommonJS require()', false), then: checkbox('Use .then() chains', false) });
  },
  'httpie-generator'(root) {
    genTool(root, genHttpie, { follow: checkbox('--follow', false), verbose: checkbox('--verbose', false), multiline: checkbox('One argument per line', false) });
  },

  'http-headers-reference'(root) {
    refTable(root, { headers: ['Header', 'Used in', 'What it does', 'Example'], rows: HEADERS, placeholder: 'Search headers, e.g. cache, cors, cookie…', filterCol: { col: 1, label: 'Used in', options: ['Request', 'Response', 'Both'] }, render: (r) => [clickCode(r[0]), r[1], r[2], mono(r[3])] });
  },

  'git-commands'(root) {
    const groups = [...new Set(GIT.map(g => g[0]))];
    refTable(root, { headers: ['Command (click to copy)', 'What it does', 'Group'], rows: GIT.map(([g, c, d]) => [c, d, g]), filterCol: { col: 2, label: 'Group', options: groups }, placeholder: 'Search, e.g. undo, stash, rebase, amend…', render: (r) => [clickCode(r[0]), r[1], r[2]] });
    root.append(note('Commands marked destructive can lose uncommitted work. git reflog can usually recover committed work for about 90 days.'));
  },

  'ascii-table'(root) {
    const rows = Array.from({ length: 128 }, (_, i) => {
      const c = i < 32 ? CTRL[i].split('|') : i === 127 ? ['DEL', 'Delete'] : i === 32 ? ['SP', 'Space'] : [String.fromCharCode(i), ''];
      return [String(i), hex(i), i.toString(8).padStart(3, '0'), i.toString(2).padStart(8, '0'), c[0], c[1] || (i > 32 && i < 127 ? (i >= 48 && i <= 57 ? 'Digit' : i >= 65 && i <= 90 ? 'Uppercase letter' : i >= 97 && i <= 122 ? 'Lowercase letter' : 'Punctuation / symbol') : '')];
    });
    refTable(root, { headers: ['Dec', 'Hex', 'Oct', 'Binary', 'Char', 'Description'], rows, placeholder: 'Filter by value or name: 65, 0x41, LF, escape…', limit: 200, render: (r) => [mono(r[0]), mono(r[1]), mono(r[2]), mono(r[3]), h('b', { class: 'mono' }, r[4]), r[5]] });
  },

  'gitignore-generator'(root) {
    const names = Object.keys(IGNORE), boxes = {}, pre = new Set(['Node', 'macOS', 'VS Code']);
    names.forEach(n => { boxes[n] = checkbox(n, pre.has(n)); });
    const extra = textarea({ rows: 3, placeholder: 'Extra lines (your own patterns)' }), o = textarea({ rows: 16, readonly: true }), q = input({ type: 'search', placeholder: 'Filter templates…' });
    const grid = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px 18px' } }, ...names.map(n => boxes[n]));
    const run = () => {
      const t = q.value.trim().toLowerCase(); names.forEach(n => { boxes[n].style.display = !t || n.toLowerCase().includes(t) || boxes[n].checked ? '' : 'none'; });
      const parts = names.filter(n => boxes[n].checked).map(n => `# ${n}\n${IGNORE[n]}`);
      if (extra.value.trim()) parts.push('# Custom\n' + extra.value.trim());
      o.value = parts.join('\n\n') + (parts.length ? '\n' : '');
    };
    live([q, extra, ...Object.values(boxes)], run);
    root.append(panel(field('Filter', q), grid), field('Custom patterns', extra), field('.gitignore', o), actions(copyBtn(() => o.value), button('Download .gitignore', () => download(o.value, '.gitignore', 'text/plain'), 'primary')));
    run();
  },

  'conventional-commit'(root) {
    const types = [['feat', 'feat: a new feature'], ['fix', 'fix: a bug fix'], ['docs', 'docs: documentation only'], ['style', 'style: formatting, no code change'], ['refactor', 'refactor: neither fix nor feature'], ['perf', 'perf: performance improvement'], ['test', 'test: add or fix tests'], ['build', 'build: build system or dependencies'], ['ci', 'ci: CI configuration'], ['chore', 'chore: other maintenance'], ['revert', 'revert: revert a commit']];
    const type = select(types, 'feat'), scope = input({ value: 'auth', placeholder: 'optional, e.g. api, ui' }), desc = input({ value: 'add passwordless login', placeholder: 'imperative summary, no trailing period' });
    const body = textarea({ rows: 4, placeholder: 'Why and what (optional). Wrap at ~72 chars.', value: 'Users can now sign in with a one-time email link instead of a password.' }), breaking = checkbox('Breaking change', false), bdesc = input({ placeholder: 'Describe the breaking change and migration' }), foot = textarea({ rows: 2, placeholder: 'Closes #123\nReviewed-by: Name', value: 'Closes #123' });
    const o = out(), cmd = out(), info = h('p', { class: 'note' });
    const run = () => {
      const sc = scope.value.trim(), d = desc.value.trim();
      const header = `${type.value}${sc ? `(${sc})` : ''}${breaking.checked ? '!' : ''}: ${d}`;
      const parts = [header]; if (body.value.trim()) parts.push(body.value.trim());
      const f = [foot.value.trim(), breaking.checked && bdesc.value.trim() ? `BREAKING CHANGE: ${bdesc.value.trim()}` : ''].filter(Boolean).join('\n'); if (f) parts.push(f);
      o.textContent = parts.join('\n\n');
      cmd.textContent = 'git commit ' + parts.map(p => '-m ' + shq(p)).join(' ');
      const w = []; if (!d) w.push('Add a description'); if (header.length > 72) w.push(`Header is ${header.length} characters; keep it to 72 or fewer`); if (/\.$/.test(d)) w.push('Drop the trailing period'); if (/^[A-Z]/.test(d)) w.push('Conventional style starts the description in lowercase');
      info.textContent = `Header: ${header.length} characters` + (w.length ? ' · ' + w.join(' · ') : ' · looks good');
    };
    breaking.addEventListener('change', () => { bdesc.classList.toggle('hidden', !breaking.checked); });
    bdesc.classList.add('hidden');
    live([type, scope, desc, body, breaking, bdesc, foot], run);
    root.append(panel(row(field('Type', type), field('Scope', scope)), field('Description', desc), field('Body', body), breaking, bdesc, field('Footers', foot)), info, field('Commit message', o), actions(copyBtn(() => o.textContent, 'Copy message')), field('As a command', cmd), actions(copyBtn(() => cmd.textContent, 'Copy command')));
    run();
  },
};
