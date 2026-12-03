// Developer tools, part B: case converters, versions, SQL, formatters, playgrounds, regex, JWT, networking,
// chmod, timestamps, CSS helpers, hex viewer, converters, random/secrets, hashes, TOTP, keys, image makers.
import { h, panel, row, cols, field, input, num, textarea, select, checkbox, color, range, button, copyBtn, actions, out, kv, table, stats, fileDrop, download, errorBox, busy, textTool, opt, calc, note, clear, toast, copy, every, onLeave, debounce, fmt, fmtBytes, bufToHex, bufToB64, b64ToBuf, hexToBuf, canvas, canvasToBlob } from '../ui.js';
import { lib } from '../libs.js';

/* ======================= shared helpers ======================= */
const enc = new TextEncoder();
const mono = (t) => h('span', { class: 'mono' }, t);
const lines = (t) => t.split(/\r?\n/);
const codeBlock = (text) => h('pre', { class: 'out', style: { userSelect: 'all' } }, text);
function resultBox(label, getText, rows = 6) {
  const t = textarea({ readonly: true, rows });
  return { el: field(label, t), set: (v) => { t.value = v; }, ta: t };
}

/* ---- case conversion ---- */
const wordsOf = (s) => s.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2').replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const capWord = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const perLine = (fn) => (t) => t.split('\n').map(fn).join('\n');
const caseTool = (sample, conv) => (root) => textTool(root, { sample, fn: perLine((l) => conv(wordsOf(l))), placeholder: 'Type or paste text, one item per line…' });
const SMALL = new Set('a an and as at but by for from in nor of on or per the to via vs with'.split(' '));
const titleCase = (line) => line.toLowerCase().replace(/\p{L}[\p{L}\p{N}']*/gu, (w, i, s) => (i === 0 || !SMALL.has(w) || !/\p{L}/u.test(s.slice(i + w.length))) ? capWord(w) : w);
const sentenceCase = (t) => t.toLowerCase().replace(/(^|[.!?]\s+|\n\s*)(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\bi\b(?!['’]?\p{L})/gu, 'I');

function slugify(s, { sep = '-', lower = true, max = 0 } = {}) {
  let t = s.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').replace(/&/g, ' and ').replace(/['’]/g, '');
  const w = t.split(/[^A-Za-z0-9]+/).filter(Boolean);
  let r = w.join(sep); if (lower) r = r.toLowerCase();
  if (max > 0 && r.length > max) { r = r.slice(0, max); const i = r.lastIndexOf(sep); if (i > max * 0.5) r = r.slice(0, i); r = r.replace(new RegExp('[' + sep.replace(/[.\-]/g, '\\$&') + ']+$'), ''); }
  return r;
}

/* ---- semver ---- */
const SV = /^\s*[v=]*\s*(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?\s*$/;
function svParse(s) { const m = SV.exec(s); return m ? { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] ? m[4].split('.') : [], build: m[5] || '' } : null; }
const svStr = (v) => `${v.major}.${v.minor}.${v.patch}${v.pre.length ? '-' + v.pre.join('.') : ''}${v.build ? '+' + v.build : ''}`;
function cmpId(a, b) {
  const an = /^\d+$/.test(a), bn = /^\d+$/.test(b);
  if (an && bn) return Math.sign(+a - +b);
  if (an) return -1; if (bn) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}
function svCmp(a, b) {
  for (const k of ['major', 'minor', 'patch']) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1;
  if (!a.pre.length && !b.pre.length) return 0;
  if (!a.pre.length) return 1; if (!b.pre.length) return -1;
  for (let i = 0; i < Math.max(a.pre.length, b.pre.length); i++) {
    if (a.pre[i] === undefined) return -1; if (b.pre[i] === undefined) return 1;
    const c = cmpId(a.pre[i], b.pre[i]); if (c) return c;
  }
  return 0;
}
function svBump(v0, kind, id) {
  const v = { ...v0, pre: [...v0.pre], build: '' };
  const preId = () => (id ? [id, 0] : [0]);
  switch (kind) {
    case 'major': if (v.minor || v.patch || !v.pre.length) v.major++; v.minor = 0; v.patch = 0; v.pre = []; break;
    case 'minor': if (v.patch || !v.pre.length) v.minor++; v.patch = 0; v.pre = []; break;
    case 'patch': if (!v.pre.length) v.patch++; v.pre = []; break;
    case 'premajor': v.major++; v.minor = 0; v.patch = 0; v.pre = preId(); break;
    case 'preminor': v.minor++; v.patch = 0; v.pre = preId(); break;
    case 'prepatch': v.patch++; v.pre = preId(); break;
    case 'prerelease':
      if (!v.pre.length) { v.patch++; v.pre = preId(); } else {
        let i = v.pre.length - 1; while (i >= 0 && !/^\d+$/.test(v.pre[i])) i--;
        if (i < 0) v.pre.push(0); else v.pre[i] = +v.pre[i] + 1;
        if (id && v.pre[0] !== id) v.pre = [id, 0];
      } break;
  }
  return v;
}
// Range support: ^ ~ x-ranges, hyphen ranges, comparators, ||
function parsePartial(s) {
  const m = /^[v=]*(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(s);
  if (!m) throw new Error('Invalid range part: ' + s);
  const n = (x) => (x === undefined || /[xX*]/.test(x)) ? null : +x;
  return { major: n(m[1]), minor: n(m[2]), patch: n(m[3]), pre: m[4] ? m[4].split('.') : [] };
}
const V = (major, minor, patch, pre = []) => ({ major, minor, patch, pre, build: '' });
function expandComparator(tok) {
  const m = /^(<=|>=|<|>|=|\^|~>|~)?(.*)$/.exec(tok); const op = m[1] || '='; const p = parsePartial(m[2] || '*');
  const { major: a, minor: b, patch: c } = p;
  if (a === null) return op === '<' || op === '>' ? [{ op: '<', v: V(0, 0, 0) }] : [{ op: '>=', v: V(0, 0, 0) }];
  if (op === '^') {
    if (b === null) return [{ op: '>=', v: V(a, 0, 0) }, { op: '<', v: V(a + 1, 0, 0) }];
    if (c === null) return [{ op: '>=', v: V(a, b, 0) }, { op: '<', v: a > 0 ? V(a + 1, 0, 0) : V(0, b + 1, 0) }];
    const lo = V(a, b, c, p.pre); const hi = a > 0 ? V(a + 1, 0, 0) : b > 0 ? V(0, b + 1, 0) : V(0, 0, c + 1);
    return [{ op: '>=', v: lo }, { op: '<', v: hi }];
  }
  if (op === '~' || op === '~>') {
    if (b === null) return [{ op: '>=', v: V(a, 0, 0) }, { op: '<', v: V(a + 1, 0, 0) }];
    return [{ op: '>=', v: V(a, b, c ?? 0, p.pre) }, { op: '<', v: V(a, b + 1, 0) }];
  }
  if (op === '=') {
    if (b === null) return [{ op: '>=', v: V(a, 0, 0) }, { op: '<', v: V(a + 1, 0, 0) }];
    if (c === null) return [{ op: '>=', v: V(a, b, 0) }, { op: '<', v: V(a, b + 1, 0) }];
    return [{ op: '=', v: V(a, b, c, p.pre) }];
  }
  if (op === '>') { if (b === null) return [{ op: '>=', v: V(a + 1, 0, 0) }]; if (c === null) return [{ op: '>=', v: V(a, b + 1, 0) }]; return [{ op: '>', v: V(a, b, c, p.pre) }]; }
  if (op === '>=') return [{ op: '>=', v: V(a, b ?? 0, c ?? 0, p.pre) }];
  if (op === '<') return [{ op: '<', v: V(a, b ?? 0, c ?? 0, p.pre) }];
  if (op === '<=') { if (b === null) return [{ op: '<', v: V(a + 1, 0, 0) }]; if (c === null) return [{ op: '<', v: V(a, b + 1, 0) }]; return [{ op: '<=', v: V(a, b, c, p.pre) }]; }
  throw new Error('Unsupported range: ' + tok);
}
function parseRange(str) {
  return str.split('||').map((part) => {
    let t = part.trim(); if (!t) t = '*';
    const hy = /^(\S+)\s+-\s+(\S+)$/.exec(t);
    if (hy) {
      const lo = parsePartial(hy[1]), hi = parsePartial(hy[2]); const set = [];
      if (lo.major !== null) set.push({ op: '>=', v: V(lo.major, lo.minor ?? 0, lo.patch ?? 0, lo.pre) });
      if (hi.major !== null) {
        if (hi.minor === null) set.push({ op: '<', v: V(hi.major + 1, 0, 0) });
        else if (hi.patch === null) set.push({ op: '<', v: V(hi.major, hi.minor + 1, 0) });
        else set.push({ op: '<=', v: V(hi.major, hi.minor, hi.patch, hi.pre) });
      }
      return set;
    }
    t = t.replace(/(<=|>=|<|>|=|\^|~>|~)\s+/g, '$1');
    return t.split(/\s+/).flatMap(expandComparator);
  });
}
function svSatisfies(v, rangeStr) {
  const sets = parseRange(rangeStr);
  return sets.some((set) => {
    const ok = set.every(({ op, v: c }) => { const k = svCmp(v, c); return op === '=' ? k === 0 : op === '>' ? k > 0 : op === '>=' ? k >= 0 : op === '<' ? k < 0 : k <= 0; });
    if (!ok) return false;
    if (v.pre.length) return set.some(({ v: c }) => c.pre.length && c.major === v.major && c.minor === v.minor && c.patch === v.patch);
    return true;
  });
}

/* ---- GitHub URL parsing ---- */
function parseGitHub(raw) {
  let s = raw.trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
  if (!s) throw new Error('Paste a GitHub URL, git@github.com:owner/repo.git or owner/repo');
  let m, owner, repo, rest = [], host = 'github.com';
  if ((m = /^git@github\.com:([^/]+)\/(.+?)(?:\.git)?$/.exec(s))) { owner = m[1]; repo = m[2]; }
  else if ((m = /^(?:git\+)?(?:https?:\/\/|ssh:\/\/git@|git:\/\/)?(?:www\.)?(github\.com|raw\.githubusercontent\.com|codeload\.github\.com|api\.github\.com)\/(.+)$/i.exec(s))) {
    host = m[1].toLowerCase(); let parts = m[2].split('/');
    if (host === 'api.github.com') { if (parts[0] === 'repos') parts = parts.slice(1); else throw new Error('Unsupported API URL'); }
    owner = parts[0]; repo = (parts[1] || '').replace(/\.git$/, ''); rest = parts.slice(2);
  } else if ((m = /^([\w.-]+)\/([\w.-]+)$/.exec(s))) { owner = m[1]; repo = m[2].replace(/\.git$/, ''); }
  else throw new Error('Not a recognisable GitHub URL');
  if (!owner || !repo) throw new Error('Could not find an owner and repository in that URL');
  let kind = 'repository', ref = '', path = '', number = '';
  if (host === 'raw.githubusercontent.com') {
    kind = 'raw file'; if (rest[0] === 'refs' && rest[1] === 'heads') rest = rest.slice(2); ref = rest[0] || ''; path = rest.slice(1).join('/');
  } else if (host === 'codeload.github.com') { kind = 'archive'; ref = rest.slice(2).join('/'); }
  else if (rest.length) {
    const t = rest[0];
    if (t === 'tree' || t === 'blob' || t === 'blame' || t === 'edit' || t === 'raw' || t === 'commits') { kind = t === 'tree' ? 'folder' : t === 'commits' ? 'commit history' : 'file (' + t + ')'; ref = rest[1] || ''; path = rest.slice(2).join('/'); }
    else if (t === 'commit') { kind = 'commit'; ref = rest[1] || ''; }
    else if (t === 'issues' || t === 'pull') { kind = t === 'pull' ? 'pull request' : 'issue'; number = rest[1] || ''; }
    else if (t === 'releases') { kind = 'releases'; if (rest[1] === 'tag') ref = rest.slice(2).join('/'); }
    else kind = t;
  }
  return { owner, repo, kind, ref, path, number };
}

/* ---- tabular parsing for SQL ---- */
function parseDelimited(text, delim) {
  const rows = []; let cur = [], f = '', q = false, i = 0;
  while (i < text.length) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"' && f === '') q = true;
    else if (c === delim) { cur.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; cur.push(f); rows.push(cur); cur = []; f = ''; }
    else f += c;
    i++;
  }
  if (f !== '' || cur.length) { cur.push(f); rows.push(cur); }
  return rows.filter((r) => r.some((x) => x !== '') || r.length > 1);
}
function detectDelimiter(text) {
  const first = text.split(/\r?\n/)[0] || '';
  const counts = { '\t': 0, ',': 0, ';': 0, '|': 0 };
  for (const ch of first) if (ch in counts) counts[ch]++;
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0][1] ? Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0] : ',';
}
const IDENT_Q = { postgresql: ['"', '"'], mysql: ['`', '`'], sqlite: ['"', '"'], sqlserver: ['[', ']'] };
const quoteIdent = (name, dialect, on) => { if (!on) return name; const [a, b] = IDENT_Q[dialect]; return a + name.split(b).join(b + b) + b; };
function sqlValue(v, dialect, o) {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return dialect === 'sqlserver' || dialect === 'sqlite' ? (v ? '1' : '0') : (v ? 'TRUE' : 'FALSE');
  if (typeof v === 'number') return isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'object') v = JSON.stringify(v);
  let s = String(v);
  if (o.infer) {
    if (s === '' && o.emptyNull) return 'NULL';
    if (/^null$/i.test(s)) return 'NULL';
    if (/^(true|false)$/i.test(s)) return sqlValue(s.toLowerCase() === 'true', dialect, o);
    if (/^-?(0|[1-9]\d*)(\.\d+)?$/.test(s) && s.length < 16) return s;
  } else if (s === '' && o.emptyNull) return 'NULL';
  let e = s.replace(/'/g, "''"); if (dialect === 'mysql') e = e.replace(/\\/g, '\\\\');
  return (dialect === 'sqlserver' && /[^\x00-\x7f]/.test(s) ? "N'" : "'") + e + "'";
}
function toRecords(text) {
  const t = text.trim(); if (!t) return { cols: [], rows: [] };
  if (t[0] === '[' || t[0] === '{') {
    let data = JSON.parse(t); if (!Array.isArray(data)) data = [data];
    const cols = []; for (const r of data) { if (r === null || typeof r !== 'object' || Array.isArray(r)) throw new Error('JSON input must be an array of objects'); for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k); }
    return { cols, rows: data.map((r) => cols.map((c) => (c in r ? r[c] : null))) };
  }
  const all = parseDelimited(t, detectDelimiter(t)); const cols = all[0].map((c) => c.trim());
  return { cols, rows: all.slice(1).map((r) => cols.map((_, i) => r[i] ?? '')) };
}

/* ---- mock data ---- */
const FIRST = 'Aarav Olivia Liam Emma Noah Ava Mateo Sofia Ethan Mia Lucas Isla Arjun Zara Kai Nora Leo Maya Omar Lina Ravi Elena Hugo Aisha Finn Yuki Chloe Diego Priya Theo'.split(' ');
const LAST = 'Sharma Smith Garcia Chen Nguyen Patel Kim Rossi Silva Brown Khan Muller Tanaka Costa Ivanov Lopez Okafor Larsen Murphy Singh Dubois Ali Novak Kowalski Haddad Jensen Reyes Fischer'.split(' ');
const CITIES = 'Mumbai Lisbon Toronto Osaka Nairobi Berlin Austin Lagos Oslo Sydney Seoul Lima Prague Dublin Hanoi Cairo Denver Madrid Pune Zurich'.split(' ');
const COUNTRIES = 'India Portugal Canada Japan Kenya Germany USA Nigeria Norway Australia Korea Peru Czechia Ireland Vietnam Egypt Spain Switzerland Brazil Mexico'.split(' ');
const COMPANY_A = 'Blue Nova Apex Quantum Green Silver Iron Bright Swift Alpha Cedar Pixel Orbit Maple Summit Lumen Delta Harbor'.split(' ');
const COMPANY_B = 'Labs Systems Works Dynamics Analytics Studio Logic Networks Foods Partners Robotics Media Energy Group'.split(' ');
const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim minim veniam quis nostrud exercitation ullamco laboris nisi aliquip commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum fugiat nulla pariatur'.split(' ');
function mulberry32(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hashSeed(s) { let x = 2166136261; for (const c of s) { x ^= c.charCodeAt(0); x = Math.imul(x, 16777619); } return x >>> 0; }
function mockGen(spec, ctx) {
  const R = ctx.rand, pick = (a) => a[Math.floor(R() * a.length)], int = (a, b) => a + Math.floor(R() * (b - a + 1));
  if (Array.isArray(spec)) { const len = typeof spec[1] === 'number' ? spec[1] : ctx.arrLen; return Array.from({ length: len }, () => mockGen(spec[0], ctx)); }
  if (spec && typeof spec === 'object') return Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, mockGen(v, ctx)]));
  if (typeof spec !== 'string') return spec;
  const m = /^(\w+)(?:\((.*)\))?$/.exec(spec.trim()); if (!m) return spec;
  const args = m[2] === undefined ? [] : m[2].split(/[,|]/).map((x) => x.trim());
  const words = (n) => Array.from({ length: n }, () => pick(LOREM));
  const sentence = () => { const w = words(int(6, 12)); w[0] = capWord(w[0]); return w.join(' ') + '.'; };
  const date = (t) => new Date(t).toISOString();
  switch (m[1]) {
    case 'id': case 'seq': case 'index': return ctx.i + 1;
    case 'uuid': { const b = new Uint8Array(16).map(() => Math.floor(R() * 256)); b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128; const x = bufToHex(b); return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`; }
    case 'firstName': return pick(FIRST);
    case 'lastName': return pick(LAST);
    case 'name': return pick(FIRST) + ' ' + pick(LAST);
    case 'username': return (pick(FIRST) + pick(LAST)).toLowerCase() + int(1, 99);
    case 'email': return (pick(FIRST) + '.' + pick(LAST)).toLowerCase() + '@' + pick(['example.com', 'example.org', 'mail.test']);
    case 'phone': return `+1-${int(200, 999)}-${int(200, 999)}-${String(int(0, 9999)).padStart(4, '0')}`;
    case 'int': { const a = args.length > 1 ? +args[0] : 0, b = args.length > 1 ? +args[1] : +(args[0] ?? 100); return int(a, b); }
    case 'float': { const a = +(args[0] ?? 0), b = +(args[1] ?? 100), d = +(args[2] ?? 2); return +(a + R() * (b - a)).toFixed(d); }
    case 'bool': return R() < 0.5;
    case 'date': return date(Date.now() - int(0, 3650) * 864e5).slice(0, 10);
    case 'datetime': case 'timestamp': return date(Date.now() - int(0, 3650 * 86400) * 1000);
    case 'word': return pick(LOREM);
    case 'sentence': return sentence();
    case 'paragraph': return Array.from({ length: int(2, 4) }, sentence).join(' ');
    case 'city': return pick(CITIES);
    case 'country': return pick(COUNTRIES);
    case 'company': return pick(COMPANY_A) + ' ' + pick(COMPANY_B);
    case 'url': return 'https://' + pick(LOREM) + '.example.com/' + pick(LOREM);
    case 'ip': return [int(1, 223), int(0, 255), int(0, 255), int(1, 254)].join('.');
    case 'color': return '#' + int(0, 0xffffff).toString(16).padStart(6, '0');
    case 'choice': return pick(args);
    case 'zip': return String(int(10000, 99999));
    default: return spec;
  }
}

/* ======================= networking helpers (BigInt, IPv4 + IPv6) ======================= */
function parseV4(s) {
  const m = /^\s*(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\s*$/.exec(s);
  if (!m || m.slice(1).some((x) => +x > 255)) throw new Error('Not a valid IPv4 address: ' + s.trim());
  return (BigInt(m[1]) << 24n) | (BigInt(m[2]) << 16n) | (BigInt(m[3]) << 8n) | BigInt(m[4]);
}
const fmtV4 = (n) => [24n, 16n, 8n, 0n].map((sh) => String((n >> sh) & 255n)).join('.');
function parseV6(s0) {
  let s = s0.trim().replace(/^\[|\]$/g, '').split('%')[0];
  const bad = () => new Error('Not a valid IPv6 address: ' + s0.trim());
  if (!s || !/^[0-9a-f:.]+$/i.test(s) || !s.includes(':')) throw bad();
  if (s.includes('.')) {
    const i = s.lastIndexOf(':'); let v4; try { v4 = parseV4(s.slice(i + 1)); } catch { throw bad(); }
    s = s.slice(0, i + 1) + ((v4 >> 16n).toString(16)) + ':' + ((v4 & 0xffffn).toString(16));
  }
  const parts = s.split('::'); if (parts.length > 2) throw bad();
  const head = parts[0] ? parts[0].split(':') : [], tail = parts.length === 2 && parts[1] ? parts[1].split(':') : [];
  let g;
  if (parts.length === 2) { const miss = 8 - head.length - tail.length; if (miss < 1) throw bad(); g = [...head, ...Array(miss).fill('0'), ...tail]; }
  else { g = head; if (g.length !== 8) throw bad(); }
  let n = 0n; for (const x of g) { if (!/^[0-9a-f]{1,4}$/i.test(x)) throw bad(); n = (n << 16n) | BigInt(parseInt(x, 16)); }
  return n;
}
const v6groups = (n) => Array.from({ length: 8 }, (_, i) => Number((n >> BigInt((7 - i) * 16)) & 0xffffn));
const fmtV6Full = (n) => v6groups(n).map((x) => x.toString(16).padStart(4, '0')).join(':');
function fmtV6(n) {
  const g = v6groups(n); let best = -1, bl = 0;
  for (let i = 0; i < 8;) { if (g[i] === 0) { let j = i; while (j < 8 && g[j] === 0) j++; if (j - i > bl) { bl = j - i; best = i; } i = j; } else i++; }
  const hx = (a) => a.map((x) => x.toString(16)).join(':');
  if (bl < 2) return hx(g);
  return hx(g.slice(0, best)) + '::' + hx(g.slice(best + bl));
}
function parseIP(s) { const t = s.trim(); return t.includes(':') ? { v: 6, bits: 128, n: parseV6(t) } : { v: 4, bits: 32, n: parseV4(t) }; }
const fmtIP = (v, n) => (v === 6 ? fmtV6(n) : fmtV4(n));
const maskOf = (bits, p) => ((1n << BigInt(bits)) - 1n) ^ ((1n << BigInt(bits - p)) - 1n);
function parseNet(s0) {
  const s = s0.trim(); const i = s.indexOf('/'); const ip = parseIP(i < 0 ? s : s.slice(0, i));
  let p = ip.bits;
  if (i >= 0) {
    const ps = s.slice(i + 1).trim();
    if (ip.v === 4 && ps.includes('.')) { const mk = parseV4(ps); const bin = mk.toString(2).padStart(32, '0'); if (!/^1*0*$/.test(bin)) throw new Error('Netmask is not contiguous'); p = bin.indexOf('0') < 0 ? 32 : bin.indexOf('0'); }
    else { if (!/^\d{1,3}$/.test(ps) || +ps > ip.bits) throw new Error(`Prefix must be 0–${ip.bits}`); p = +ps; }
  }
  const mask = maskOf(ip.bits, p);
  return { ...ip, p, mask, net: ip.n & mask, last: (ip.n & mask) | (((1n << BigInt(ip.bits)) - 1n) ^ mask) };
}
const inRange6 = (n, base, plen) => (n >> BigInt(128 - plen)) === (parseV6(base) >> BigInt(128 - plen));
function kindV4(n) {
  const a = Number(n >> 24n), b = Number((n >> 16n) & 255n);
  if (a === 10 || (a === 172 && b >= 16 && b < 32) || (a === 192 && b === 168)) return 'Private (RFC 1918)';
  if (a === 127) return 'Loopback'; if (a === 0) return 'This network (0.0.0.0/8)';
  if (a === 169 && b === 254) return 'Link-local (APIPA)'; if (a === 100 && b >= 64 && b < 128) return 'Carrier-grade NAT (100.64.0.0/10)';
  if (a >= 224 && a < 240) return 'Multicast'; if (a >= 240) return 'Reserved / broadcast';
  if ((a === 192 && b === 0 && Number((n >> 8n) & 255n) === 2) || (a === 198 && b === 51) || (a === 203 && b === 0)) return 'Documentation (TEST-NET)';
  return 'Public';
}
function kindV6(n) {
  if (n === 0n) return 'Unspecified (::)'; if (n === 1n) return 'Loopback (::1)';
  if (inRange6(n, '::ffff:0:0', 96)) return 'IPv4-mapped (::ffff:0:0/96)'; if (inRange6(n, '64:ff9b::', 96)) return 'NAT64 (64:ff9b::/96)';
  if (inRange6(n, '2001:db8::', 32)) return 'Documentation (2001:db8::/32)'; if (inRange6(n, '2002::', 16)) return '6to4 (2002::/16)';
  if (inRange6(n, '2001::', 32)) return 'Teredo (2001::/32)'; if (inRange6(n, 'fe80::', 10)) return 'Link-local unicast (fe80::/10)';
  if (inRange6(n, 'fc00::', 7)) return 'Unique local (fc00::/7)'; if (inRange6(n, 'ff00::', 8)) return 'Multicast (ff00::/8)';
  if (inRange6(n, '2000::', 3)) return 'Global unicast (2000::/3)'; return 'Reserved / unassigned';
}
function rangeToCidrs(a, b, bits) {
  const out = []; const full = 1n << BigInt(bits);
  while (a <= b) {
    let size = a === 0n ? full : a & -a; const left = b - a + 1n;
    while (size > left) size >>= 1n;
    out.push([a, bits - (size.toString(2).length - 1)]); a += size;
  }
  return out;
}
const pow2str = (n) => (n < 1000000000000n ? n.toLocaleString() : n.toString());

/* ======================= crypto helpers ======================= */
const b64u = (buf) => bufToB64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const pemWrap = (label, der) => `-----BEGIN ${label}-----\n${bufToB64(der).match(/.{1,64}/g).join('\n')}\n-----END ${label}-----\n`;
const pemToDer = (pem) => b64ToBuf(pem.replace(/-----[^-]+-----/g, '').replace(/\s+/g, ''));
const concat = (...arrs) => { const parts = arrs.map((a) => (a instanceof Uint8Array ? a : new Uint8Array(a))); const o = new Uint8Array(parts.reduce((s, a) => s + a.length, 0)); let p = 0; for (const a of parts) { o.set(a, p); p += a.length; } return o; };
const u32 = (n) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const sshStr = (b) => { const a = typeof b === 'string' ? enc.encode(b) : b; return concat(u32(a.length), a); };
const mpint = (b) => { let i = 0; while (i < b.length && b[i] === 0) i++; let v = b.slice(i); if (!v.length) return u32(0); if (v[0] & 0x80) v = concat([0], v); return sshStr(v); };
const jwkBytes = (x) => b64ToBuf(x);
const KEY_TYPES = {
  ed25519: { label: 'Ed25519', alg: { name: 'Ed25519' }, ssh: 'ssh-ed25519', file: 'id_ed25519' },
  'rsa-2048': { label: 'RSA 2048', alg: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, ssh: 'ssh-rsa', file: 'id_rsa' },
  'rsa-3072': { label: 'RSA 3072', alg: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, ssh: 'ssh-rsa', file: 'id_rsa' },
  'rsa-4096': { label: 'RSA 4096', alg: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, ssh: 'ssh-rsa', file: 'id_rsa' },
  'ecdsa-p256': { label: 'ECDSA P-256', alg: { name: 'ECDSA', namedCurve: 'P-256' }, ssh: 'ecdsa-sha2-nistp256', curve: 'nistp256', file: 'id_ecdsa' },
  'ecdsa-p384': { label: 'ECDSA P-384', alg: { name: 'ECDSA', namedCurve: 'P-384' }, ssh: 'ecdsa-sha2-nistp384', curve: 'nistp384', file: 'id_ecdsa' },
  'ecdsa-p521': { label: 'ECDSA P-521', alg: { name: 'ECDSA', namedCurve: 'P-521' }, ssh: 'ecdsa-sha2-nistp521', curve: 'nistp521', file: 'id_ecdsa' },
};
async function makeKeys(type, comment = '') {
  const spec = KEY_TYPES[type];
  let pair;
  try { pair = await crypto.subtle.generateKey(spec.alg, true, ['sign', 'verify']); }
  catch (e) { throw new Error(spec.label + ' is not supported by this browser (' + (e.message || e) + '). Try RSA or ECDSA.'); }
  const spki = await crypto.subtle.exportKey('spki', pair.publicKey), pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const jwkPub = await crypto.subtle.exportKey('jwk', pair.publicKey), jwkPriv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  let pubBlob, privFields;
  if (type === 'ed25519') {
    const pub = jwkBytes(jwkPriv.x), seed = jwkBytes(jwkPriv.d);
    pubBlob = concat(sshStr('ssh-ed25519'), sshStr(pub)); privFields = concat(sshStr(pub), sshStr(concat(seed, pub)));
  } else if (type.startsWith('rsa')) {
    const n = jwkBytes(jwkPriv.n), e = jwkBytes(jwkPriv.e);
    pubBlob = concat(sshStr('ssh-rsa'), mpint(e), mpint(n));
    privFields = concat(mpint(n), mpint(e), mpint(jwkBytes(jwkPriv.d)), mpint(jwkBytes(jwkPriv.qi)), mpint(jwkBytes(jwkPriv.p)), mpint(jwkBytes(jwkPriv.q)));
  } else {
    const q = concat([4], jwkBytes(jwkPriv.x), jwkBytes(jwkPriv.y));
    pubBlob = concat(sshStr(spec.ssh), sshStr(spec.curve), sshStr(q)); privFields = concat(sshStr(spec.curve), sshStr(q), mpint(jwkBytes(jwkPriv.d)));
  }
  const check = crypto.getRandomValues(new Uint8Array(4));
  let priv = concat(check, check, sshStr(spec.ssh), privFields, sshStr(comment));
  const pad = (8 - (priv.length % 8)) % 8; if (pad) priv = concat(priv, Uint8Array.from({ length: pad }, (_, i) => i + 1));
  const body = concat(enc.encode('openssh-key-v1\0'), sshStr('none'), sshStr('none'), sshStr(''), u32(1), sshStr(pubBlob), sshStr(priv));
  const fp = 'SHA256:' + bufToB64(await crypto.subtle.digest('SHA-256', pubBlob)).replace(/=+$/, '');
  return {
    label: spec.label, fileBase: spec.file, fingerprint: fp,
    sshPub: `${spec.ssh} ${bufToB64(pubBlob)}${comment ? ' ' + comment : ''}\n`,
    sshPriv: `-----BEGIN OPENSSH PRIVATE KEY-----\n${bufToB64(body).match(/.{1,70}/g).join('\n')}\n-----END OPENSSH PRIVATE KEY-----\n`,
    pubPem: pemWrap('PUBLIC KEY', spki), privPem: pemWrap('PRIVATE KEY', pkcs8),
    jwkPub: JSON.stringify(jwkPub, null, 2), jwkPriv: JSON.stringify(jwkPriv, null, 2),
  };
}
function keyTool(root, { types, defaultType, sections, files = [], withComment = false, intro, after }) {
  const sel = select(types.map((t) => [t, KEY_TYPES[t].label]), defaultType || types[0]);
  const comment = input({ value: '', placeholder: 'you@laptop' });
  const err = errorBox(); const res = h('div'); let cur = null;
  const gen = button('Generate key pair', null, 'primary');
  const run = async () => {
    gen.disabled = true; const old = gen.textContent; gen.textContent = 'Generating…'; err.textContent = '';
    try {
      await new Promise((r) => setTimeout(r, 30));
      cur = await makeKeys(sel.value, withComment ? comment.value.trim() : '');
      clear(res);
      if (after) res.append(after(cur));
      for (const [label, prop, fname] of sections) {
        const t = textarea({ readonly: true, rows: Math.min(14, Math.max(3, cur[prop].split('\n').length)), value: cur[prop] });
        res.append(field(label, t), actions(copyBtn(() => cur[prop]), fname ? button('Download', () => download(cur[prop], typeof fname === 'function' ? fname(cur) : fname, 'text/plain')) : null));
      }
    } catch (e) { err.textContent = e.message || String(e); }
    finally { gen.disabled = false; gen.textContent = old; }
  };
  gen.addEventListener('click', run);
  root.append(panel(row(field('Key type', sel), withComment ? field('Comment (optional)', comment, 'Appended to the public key') : null), h('div', { style: { marginTop: '12px' } }, actions(gen))),
    note('Keys are generated in your browser with the Web Crypto API and never leave this page.'), intro || '', err, res);
  run();
}

/* ======================= hashing / OTP ======================= */
function md5hex(data) {
  const n = data.length, total = (((n + 8) >>> 6) + 1) << 6;
  const buf = new Uint8Array(total); buf.set(data); buf[n] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(total - 8, (n * 8) >>> 0, true); dv.setUint32(total - 4, Math.floor(n / 536870912), true);
  const K = new Int32Array(64); for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
  const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  let a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
  const M = new Int32Array(16);
  for (let o = 0; o < total; o += 64) {
    for (let j = 0; j < 16; j++) M[j] = dv.getInt32(o + j * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; } else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; } else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = (F + A + K[i] + M[g]) | 0; A = D; D = C; C = B;
      const s = S[(i >> 4) * 4 + (i & 3)]; B = (B + ((F << s) | (F >>> (32 - s)))) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  const o = new DataView(new ArrayBuffer(16)); o.setInt32(0, a0, true); o.setInt32(4, b0, true); o.setInt32(8, c0, true); o.setInt32(12, d0, true);
  return bufToHex(o.buffer);
}
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function b32decode(s) {
  const t = s.toUpperCase().replace(/[\s=-]/g, ''); if (!t) throw new Error('Enter a Base32 secret');
  let bits = '', out = [];
  for (const c of t) { const i = B32.indexOf(c); if (i < 0) throw new Error('Secret must be Base32 (A–Z and 2–7)'); bits += i.toString(2).padStart(5, '0'); }
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return new Uint8Array(out);
}
function b32encode(bytes) { let bits = '', o = ''; for (const b of bytes) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) o += B32[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return o; }
async function hotp(secret, counter, digits, algo) {
  const key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash: algo }, false, ['sign']);
  const c = new DataView(new ArrayBuffer(8)); c.setUint32(0, Math.floor(counter / 4294967296)); c.setUint32(4, counter >>> 0);
  const hm = new Uint8Array(await crypto.subtle.sign('HMAC', key, c.buffer)); const o = hm[hm.length - 1] & 15;
  const code = (((hm[o] & 0x7f) << 24) | (hm[o + 1] << 16) | (hm[o + 2] << 8) | hm[o + 3]) % 10 ** digits;
  return String(code).padStart(digits, '0');
}

/* ======================= JWT ======================= */
const ALG_GROUPS = [['HMAC (shared secret)', ['HS256', 'HS384', 'HS512']], ['RSA PKCS#1 v1.5', ['RS256', 'RS384', 'RS512']], ['RSA-PSS', ['PS256', 'PS384', 'PS512']], ['ECDSA', ['ES256', 'ES384', 'ES512']], ['EdDSA', ['EdDSA']]];
function jwtAlg(alg) {
  if (alg === 'EdDSA') return { imp: { name: 'Ed25519' }, sign: 'Ed25519', gen: { name: 'Ed25519' } };
  const m = /^(HS|RS|PS|ES)(\d{3})$/.exec(alg); if (!m) throw new Error('Unsupported algorithm ' + alg);
  const hash = 'SHA-' + m[2], t = m[1];
  if (t === 'HS') return { imp: { name: 'HMAC', hash }, sign: 'HMAC' };
  if (t === 'RS') return { imp: { name: 'RSASSA-PKCS1-v1_5', hash }, sign: 'RSASSA-PKCS1-v1_5', gen: { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash } };
  if (t === 'PS') return { imp: { name: 'RSA-PSS', hash }, sign: { name: 'RSA-PSS', saltLength: +m[2] / 8 }, gen: { name: 'RSA-PSS', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash } };
  const curve = { 256: 'P-256', 384: 'P-384', 512: 'P-521' }[m[2]];
  return { imp: { name: 'ECDSA', namedCurve: curve }, sign: { name: 'ECDSA', hash }, gen: { name: 'ECDSA', namedCurve: curve } };
}
async function jwtSign(alg, header, payload, keyText) {
  const p = jwtAlg(alg); const hd = b64u(enc.encode(JSON.stringify({ alg, ...header }))), pl = b64u(enc.encode(JSON.stringify(payload)));
  const data = enc.encode(hd + '.' + pl); let key;
  const k = keyText.trim(); if (!k) throw new Error(alg.startsWith('HS') ? 'Enter a secret' : 'Paste a private key (PKCS#8 PEM or JWK), or generate a test key');
  if (alg.startsWith('HS')) key = await crypto.subtle.importKey('raw', enc.encode(k), p.imp, false, ['sign']);
  else if (k.startsWith('{')) key = await crypto.subtle.importKey('jwk', JSON.parse(k), p.imp, false, ['sign']);
  else {
    if (/BEGIN (RSA|EC) PRIVATE KEY/.test(k)) throw new Error('Traditional PEM ("RSA/EC PRIVATE KEY") is not supported. Convert it: openssl pkcs8 -topk8 -nocrypt -in key.pem');
    if (!/BEGIN PRIVATE KEY/.test(k)) throw new Error('Expected a PKCS#8 PEM ("-----BEGIN PRIVATE KEY-----") or a JWK');
    key = await crypto.subtle.importKey('pkcs8', pemToDer(k), p.imp, false, ['sign']);
  }
  return hd + '.' + pl + '.' + b64u(await crypto.subtle.sign(p.sign, key, data));
}

/* ======================= misc helpers ======================= */
function tabKey(ta) {
  ta.addEventListener('keydown', (e) => {
    if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault(); const s = ta.selectionStart, en = ta.selectionEnd; ta.value = ta.value.slice(0, s) + '  ' + ta.value.slice(en); ta.selectionStart = ta.selectionEnd = s + 2; ta.dispatchEvent(new Event('input'));
    }
  });
}
function makeRegex(pat, flags, forceG) {
  let p = pat, f = flags || ''; const m = /^\/([\s\S]+)\/([a-z]*)$/.exec(pat);
  if (m) { p = m[1]; f = m[2] || f; }
  if (forceG && !f.includes('g')) f += 'g';
  if (!p) throw new Error('Enter a pattern');
  try { return new RegExp(p, f); } catch (e) { throw new Error('Invalid regex: ' + e.message); }
}
function rnd(n) { const lim = Math.floor(4294967296 / n) * n; const a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= lim); return a[0] % n; }

/* ======================= syntax tinting for code-to-image ======================= */
const JS_KW = 'const let var function return if else for while do switch case break continue new class extends import export from default async await try catch finally throw typeof instanceof in of this super null undefined true false yield static get set delete void';
const CODE_LANGS = {
  javascript: { name: 'JavaScript / JSX', kw: JS_KW, cmt: 'c' },
  typescript: { name: 'TypeScript / TSX', kw: JS_KW + ' interface type enum implements public private protected readonly as namespace declare abstract keyof string number boolean any unknown never', cmt: 'c' },
  python: { name: 'Python', kw: 'def class return if elif else for while in not and or is import from as with try except finally raise pass break continue lambda yield None True False global nonlocal async await del assert', cmt: 'hash', triple: true },
  json: { name: 'JSON', kw: 'true false null', cmt: '', jsonKeys: true },
  html: { name: 'HTML / XML', kw: '', cmt: 'html', tags: true },
  css: { name: 'CSS', kw: 'important', cmt: 'css', css: true },
  bash: { name: 'Shell', kw: 'if then else elif fi for while do done case esac function in echo cd ls export source exit return sudo', cmt: 'hash' },
  sql: { name: 'SQL', kw: 'select from where insert into values update set delete create table alter drop join left right inner outer on group by order having limit as and or not null is in like distinct union all primary key foreign references index', cmt: 'dash', ci: true },
  go: { name: 'Go', kw: 'package import func return if else for range switch case default break continue go defer chan select struct interface map type var const nil true false', cmt: 'c' },
  rust: { name: 'Rust', kw: 'fn let mut pub struct enum impl trait use mod match if else for while loop return break continue self Self crate as in ref move async await const static true false', cmt: 'c' },
  java: { name: 'Java / C#', kw: 'public private protected class interface extends implements static final void int long double float boolean char new return if else for while do switch case break continue try catch finally throw throws import package this super null true false var string', cmt: 'c' },
  c: { name: 'C / C++', kw: 'int long short char float double void unsigned signed struct union enum typedef static const extern return if else for while do switch case break continue sizeof NULL true false class public private namespace using template new delete auto include define', cmt: 'c' },
  yaml: { name: 'YAML', kw: 'true false null', cmt: 'hash', yamlKeys: true },
  plain: { name: 'Plain text', kw: '', cmt: '', plain: true },
};
const THEMES = {
  Midnight: { bg: '#0f172a', fg: '#e2e8f0', cmt: '#64748b', str: '#86efac', num: '#fda4af', kw: '#c4b5fd', fn: '#7dd3fc', type: '#fcd34d', tag: '#f9a8d4', key: '#7dd3fc', dim: '#475569', bar: '#111c33' },
  Light: { bg: '#ffffff', fg: '#1f2937', cmt: '#9ca3af', str: '#047857', num: '#be123c', kw: '#7c3aed', fn: '#0369a1', type: '#b45309', tag: '#be185d', key: '#0369a1', dim: '#cbd5e1', bar: '#f1f5f9' },
  Dracula: { bg: '#282a36', fg: '#f8f8f2', cmt: '#6272a4', str: '#f1fa8c', num: '#bd93f9', kw: '#ff79c6', fn: '#50fa7b', type: '#8be9fd', tag: '#ff79c6', key: '#8be9fd', dim: '#555a72', bar: '#21222c' },
  'Solarized dark': { bg: '#002b36', fg: '#93a1a1', cmt: '#586e75', str: '#2aa198', num: '#d33682', kw: '#859900', fn: '#268bd2', type: '#b58900', tag: '#cb4b16', key: '#268bd2', dim: '#3a5560', bar: '#00212b' },
};
const BGS = { Ocean: ['#2563eb', '#06b6d4'], Sunset: ['#f97316', '#ec4899'], Violet: ['#7c3aed', '#db2777'], Mint: ['#10b981', '#3b82f6'], Slate: ['#475569', '#0f172a'], Transparent: null };
function tokenize(code, langKey) {
  const L = CODE_LANGS[langKey] || CODE_LANGS.plain; if (L.plain) return [{ t: 'plain', s: code }];
  const kw = new Set(L.kw.split(' ').filter(Boolean).map((x) => (L.ci ? x.toLowerCase() : x)));
  const cmt = { c: '\\/\\/[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/', hash: '#[^\\n]*', dash: '--[^\\n]*|\\/\\*[\\s\\S]*?\\*\\/', html: '<!--[\\s\\S]*?-->', css: '\\/\\*[\\s\\S]*?\\*\\/', '': '(?!)' }[L.cmt];
  const str = (L.triple ? '"""[\\s\\S]*?"""|\'\'\'[\\s\\S]*?\'\'\'|' : '') + '"(?:\\\\.|[^"\\\\\\n])*"|\'(?:\\\\.|[^\'\\\\\\n])*\'|`(?:\\\\[\\s\\S]|[^`\\\\])*`';
  const tag = L.tags ? '<\\/?[A-Za-z][\\w:-]*|\\/?>' : '(?!)'; const word = L.css ? '-?[A-Za-z_][\\w-]*' : '[A-Za-z_$][\\w$]*';
  const rx = new RegExp(`(${cmt})|(${str})|(${tag})|(\\b0x[0-9a-fA-F]+\\b|\\b\\d[\\d_]*(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b)|(${word})|([\\s\\S])`, 'g');
  const toks = []; let m; const after = (i) => { const r = /^[ \t]*(.)/.exec(code.slice(i, i + 40)); return r ? r[1] : ''; };
  while ((m = rx.exec(code))) {
    const end = rx.lastIndex;
    if (m[1] !== undefined) toks.push({ t: 'cmt', s: m[0] });
    else if (m[2] !== undefined) toks.push({ t: (L.jsonKeys || L.yamlKeys) && after(end) === ':' ? 'key' : 'str', s: m[0] });
    else if (m[3] !== undefined) toks.push({ t: 'tag', s: m[0] });
    else if (m[4] !== undefined) toks.push({ t: 'num', s: m[0] });
    else if (m[5] !== undefined) {
      const w = m[5]; const nx = after(end);
      toks.push({ t: kw.has(L.ci ? w.toLowerCase() : w) ? 'kw' : (L.css || L.yamlKeys) && nx === ':' ? 'key' : nx === '(' ? 'fn' : /^[A-Z]/.test(w) ? 'type' : 'plain', s: w });
    } else toks.push({ t: 'plain', s: m[0] });
  }
  return toks;
}
function roundRect(ctx, x, y, w, hh, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function renderCode(cv, o) {
  const code = o.code.replace(/\r\n?/g, '\n').replace(/\t/g, '    ').replace(/\s+$/, '') || ' '; const th = o.theme;
  const lns = [[]]; for (const tok of tokenize(code, o.lang)) tok.s.split('\n').forEach((part, i) => { if (i) lns.push([]); if (part) lns[lns.length - 1].push({ t: tok.t, s: part }); });
  const font = `${o.fs}px ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace`; const m = canvas(10, 10).getContext('2d'); m.font = font;
  const cw = m.measureText('M').width; const lh = Math.round(o.fs * 1.6), ip = 22, bar = o.chrome ? 44 : 0, gut = o.nums ? Math.ceil((String(lns.length).length + 1.5) * cw) : 0;
  const widest = Math.max(...lns.map((l) => m.measureText(l.map((x) => x.s).join('')).width), cw * 8); const cardW = Math.ceil(gut + widest + ip * 2), cardH = bar + lns.length * lh + ip * 2 - (o.chrome ? 4 : 0);
  const W = cardW + o.pad * 2, H = cardH + o.pad * 2; const S = Math.max(1, Math.min(2, 8000 / Math.max(W, H)));
  cv.width = Math.round(W * S); cv.height = Math.round(H * S); const ctx = cv.getContext('2d'); ctx.setTransform(S, 0, 0, S, 0, 0); ctx.clearRect(0, 0, W, H);
  if (o.bg) { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, o.bg[0]); g.addColorStop(1, o.bg[1]); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
  const cx = o.pad, cy = o.pad;
  if (o.pad > 0) { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 18; ctx.fillStyle = th.bg; roundRect(ctx, cx, cy, cardW, cardH, 14); ctx.fill(); ctx.restore(); }
  ctx.fillStyle = th.bg; roundRect(ctx, cx, cy, cardW, cardH, o.pad > 0 ? 14 : 0); ctx.fill();
  ctx.textBaseline = 'middle';
  if (o.chrome) {
    ['#ff5f56', '#ffbd2e', '#27c93f'].forEach((c, i) => { ctx.fillStyle = c; ctx.beginPath(); ctx.arc(cx + 24 + i * 22, cy + 22, 6.5, 0, 7); ctx.fill(); });
    if (o.title) { ctx.font = `500 13px system-ui, sans-serif`; ctx.fillStyle = th.cmt; ctx.textAlign = 'center'; ctx.fillText(o.title, cx + cardW / 2, cy + 22); ctx.textAlign = 'left'; }
  }
  ctx.font = font; ctx.textAlign = 'left';
  lns.forEach((l, i) => {
    const y = cy + bar + ip + i * lh + lh / 2; let x = cx + ip + gut;
    if (o.nums) { ctx.fillStyle = th.dim; ctx.textAlign = 'right'; ctx.fillText(String(i + 1), cx + ip + gut - cw, y); ctx.textAlign = 'left'; }
    for (const tk of l) { ctx.fillStyle = th[tk.t] || th.fg; ctx.fillText(tk.s, x, y); x += ctx.measureText(tk.s).width; }
  });
}

/* ======================= minifiers ======================= */
function minCss(src) {
  const keep = []; const stash = (s) => '\u0000' + (keep.push(s) - 1) + '\u0000';
  let t = src.replace(/("(?:\\[\s\S]|[^"\\\n])*"|'(?:\\[\s\S]|[^'\\\n])*'|url\(\s*(?:[^)"'][^)]*)\s*\))|\/\*[\s\S]*?\*\//g, (m, s) => (s ? stash(s.replace(/^url\(\s*|\s*\)$/g, (x) => (x.startsWith('url') ? 'url(' : ')'))) : ''));
  t = t.replace(/\s+/g, ' ').replace(/\s*([{};,>~])\s*/g, '$1').replace(/:\s+/g, ':').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/;}/g, '}').replace(/^\s+|\s+$/g, '');
  return t.replace(/\u0000(\d+)\u0000/g, (_, i) => keep[+i]);
}
async function minHtml(src, o = {}) {
  const keep = []; const stash = (s) => '\u0001' + (keep.push(s) - 1) + '\u0001';
  let t = src.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  const jobs = [];
  t = t.replace(/<(pre|textarea|script|style)\b([^>]*)>([\s\S]*?)<\/\1>/gi, (m, tag, attrs, body) => {
    const k = tag.toLowerCase(); const id = keep.push(m) - 1;
    if (k === 'style' && o.css) jobs.push([id, `<${tag}${attrs}>`, minCss(body), `</${tag}>`]);
    else if (k === 'script' && o.js && !/type\s*=\s*["']?(?!module|text\/javascript|application\/javascript)/i.test(attrs) && body.trim()) jobs.push([id, `<${tag}${attrs}>`, body, `</${tag}>`, true]);
    else if (k === 'script' || k === 'style') jobs.push([id, `<${tag}${attrs}>`, body.trim(), `</${tag}>`]);
    return '\u0001' + id + '\u0001';
  });
  for (const [id, open, body, close, isJs] of jobs) {
    let b = body;
    if (isJs) { try { const { minify } = await lib.terser(); const r = await minify(body, { compress: true, mangle: true }); if (r.code != null) b = r.code; } catch { b = body.trim(); } }
    keep[id] = open + b + close;
  }
  const BLOCK = 'html|head|body|title|meta|link|base|script|style|div|section|article|aside|header|footer|nav|main|p|ul|ol|li|dl|dt|dd|table|thead|tbody|tfoot|tr|td|th|caption|form|fieldset|legend|h[1-6]|blockquote|figure|figcaption|hr|br|option|select|details|summary|!doctype';
  t = t.replace(/[ \t\r\n\f]+/g, ' ').replace(new RegExp('\\s*(<\\/?(?:' + BLOCK + ')\\b[^>]*>)\\s*', 'gi'), '$1');
  return t.trim().replace(/\u0001(\d+)\u0001/g, (_, i) => keep[+i]);
}
const chunks = (a, n) => { const r = []; for (let i = 0; i < a.length; i += n) r.push(a.slice(i, i + n)); return r; };

/* ======================= playground plumbing ======================= */
const BRIDGE = `(function(){var send=function(l,a){try{parent.postMessage({__pg:1,level:l,text:a.map(fmt).join(' ')},'*')}catch(e){}};
function fmt(v){if(typeof v==='string')return v;if(v instanceof Error)return v.stack||String(v);if(typeof v==='function')return String(v);if(v===undefined)return 'undefined';try{var seen=[];return JSON.stringify(v,function(k,x){if(typeof x==='bigint')return x+'n';if(typeof x==='function')return '[Function]';if(x&&typeof x==='object'){if(seen.indexOf(x)>-1)return '[Circular]';seen.push(x)}return x},2)}catch(e){return String(v)}}
['log','info','warn','error','debug'].forEach(function(l){var o=console[l];console[l]=function(){send(l,[].slice.call(arguments));o&&o.apply(console,arguments)}});
window.addEventListener('error',function(e){send('error',[e.message+(e.lineno?' (line '+e.lineno+')':'')])});
window.addEventListener('unhandledrejection',function(e){send('error',['Unhandled rejection: '+(e.reason&&e.reason.message||e.reason)])});
})();`;
const CSP_OPEN = "default-src 'none'; img-src * data: blob:; media-src * data: blob:; font-src * data:; style-src 'unsafe-inline' https:; script-src 'unsafe-inline' 'unsafe-eval' https:";
const CSP_CLOSED = "default-src 'none'; img-src data: blob:; style-src 'unsafe-inline'; script-src 'unsafe-inline' 'unsafe-eval'";
const safeScript = (s) => s.replace(/<\/script/gi, '<\\/script');
const safeStyle = (s) => s.replace(/<\/style/gi, '<\\/style');
function makeFrame(height = 320) {
  return h('iframe', { class: 'sandbox', sandbox: 'allow-scripts allow-modals', title: 'Preview', style: { width: '100%', height: height + 'px', background: '#fff', border: '1px solid var(--border, #ddd)', borderRadius: '8px' } });
}
function consolePane() {
  const box = h('div', { class: 'out', style: { minHeight: '90px', maxHeight: '260px', overflow: 'auto', whiteSpace: 'pre-wrap', fontFamily: 'var(--mono, monospace)' } });
  const add = (level, text) => {
    box.append(h('div', { class: level === 'error' ? 'error' : level === 'warn' ? 'note' : '' }, (level === 'log' ? '' : level + ': ') + text));
    box.scrollTop = box.scrollHeight;
  };
  return { box, add, clear: () => box.replaceChildren() };
}
function listenConsole(getWin, pane) {
  const fn = (e) => { if (e.data && e.data.__pg && e.source === getWin()) pane.add(e.data.level, e.data.text); };
  window.addEventListener('message', fn); onLeave(() => window.removeEventListener('message', fn));
}
const HTML_SAMPLE = '<h1>Hello, playground</h1>\n<p>Edit the code and the preview updates.</p>\n<button id="b">Click me</button>';
const CSS_SAMPLE = 'body { font-family: system-ui, sans-serif; padding: 24px; }\nh1 { color: #2563eb; }\nbutton { padding: 8px 14px; border-radius: 8px; border: 0; background: #2563eb; color: #fff; }';
const JS_SAMPLE = "document.getElementById('b').addEventListener('click', () => {\n  console.log('Clicked at', new Date().toLocaleTimeString());\n});";

/* ======================= tools ======================= */
export default {
  /* ---------- naming / case ---------- */
  'camel-case': caseTool('hello world example\nuser_first_name\nSome-Kebab-Value', (w) => w.map((x, i) => (i ? capWord(x) : x.toLowerCase())).join('')),
  'pascal-case': caseTool('hello world example\nuser_first_name\nsome-kebab-value', (w) => w.map(capWord).join('')),
  'snake-case': caseTool('Hello World Example\nuserFirstName\nSome-Kebab-Value', (w) => w.join('_').toLowerCase()),
  'kebab-case': caseTool('Hello World Example\nuserFirstName\nsome_snake_value', (w) => w.join('-').toLowerCase()),
  'constant-case': caseTool('Hello World Example\nuserFirstName\nsome-kebab-value', (w) => w.join('_').toUpperCase()),
  'dot-case': caseTool('Hello World Example\nuserFirstName\nsome-kebab-value', (w) => w.join('.').toLowerCase()),
  'path-case': caseTool('Hello World Example\nuserFirstName\nsome-kebab-value', (w) => w.join('/').toLowerCase()),
  lowercase(root) { textTool(root, { sample: 'Convert THIS Text To lowercase', fn: (t) => t.toLowerCase() }); },
  uppercase(root) { textTool(root, { sample: 'Convert this text to uppercase', fn: (t) => t.toUpperCase() }); },
  'title-case'(root) { textTool(root, { sample: 'the quick brown fox jumps over the lazy dog\nand a tale of two cities', fn: perLine(titleCase) }); },
  'sentence-case'(root) { textTool(root, { sample: 'THIS IS A SHOUTING SENTENCE. and this one starts low! is i correct? yes', fn: sentenceCase }); },
  'slug-generator'(root) {
    textTool(root, {
      sample: 'Hello, World! A Café & Crème Brûlée Guide\n10 Tips for Better Code Reviews',
      options: { sep: opt('Separator', select([['-', 'Hyphen -'], ['_', 'Underscore _'], ['.', 'Dot .']], '-')), lower: opt('Lowercase', checkbox('Lowercase', true)), max: opt('Max length (0 = none)', num(0, { min: 0, step: 1 })) },
      fn: (t, o) => perLine((l) => slugify(l, { sep: o.sep, lower: o.lower, max: +o.max || 0 }))(t),
    });
  },
  'whitespace-visualizer'(root) {
    const st = h('div'); const MAP = { ' ': '·', '\t': '→', '\r': '␍', '\u00a0': '⍽', '\u200b': '‹ZWSP›', '\u200c': '‹ZWNJ›', '\u200d': '‹ZWJ›', '\ufeff': '‹BOM›', '\u2028': '‹LS›', '\u2029': '‹PS›' };
    textTool(root, {
      sample: 'Hello  world\twith a tab\u00a0and NBSP\u200bzero-width\r\nsecond line   with trailing spaces   \n',
      placeholder: 'Paste text with hidden characters…', outputLabel: 'Visible',
      fn: (s) => {
        const c = { Spaces: 0, Tabs: 0, 'Line breaks': 0, 'Non-breaking spaces': 0, 'Zero-width': 0, 'Other invisible': 0 };
        const r = s.replace(/[\p{Cc}\p{Cf}\p{Zs}\u2028\u2029]/gu, (ch) => {
          if (ch === '\n') { c['Line breaks']++; return '↵\n'; }
          if (ch === ' ') c.Spaces++; else if (ch === '\t') c.Tabs++; else if (ch === '\u00a0') c['Non-breaking spaces']++;
          else if (/[\u200b-\u200d\ufeff]/.test(ch)) c['Zero-width']++; else if (ch !== '\r') c['Other invisible']++;
          return MAP[ch] || `‹U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}›`;
        });
        clear(st).append(stats([['Characters', [...s].length], ...Object.entries(c)]));
        return r;
      },
    });
    root.append(st, note('Legend: · space, → tab, ↵ line feed, ␍ carriage return, ⍽ non-breaking space, ‹…› other invisible characters.'));
  },
  'git-branch-name'(root) {
    const type = select(['feature', 'bugfix', 'hotfix', 'chore', 'refactor', 'docs', 'test', 'release'], 'feature');
    const ticket = input({ value: 'PROJ-123', placeholder: 'PROJ-123 (optional)' });
    const desc = input({ value: 'Add dark mode toggle to settings', placeholder: 'Short description' });
    const sep = select([['-', 'Hyphen -'], ['_', 'Underscore _']], '-'); const max = num(60, { min: 20, max: 200 });
    const big = h('div', { class: 'big mono', style: { fontSize: '20px', wordBreak: 'break-all' } }); const cmd = out();
    const run = () => {
      const s = sep.value; const tk = ticket.value.trim().replace(/[^A-Za-z0-9_-]+/g, s).replace(new RegExp('^[' + s + ']+|[' + s + ']+$', 'g'), '');
      const tail = slugify(desc.value, { sep: s, max: Math.max(10, +max.value || 60) }); const body = [tk, tail].filter(Boolean).join(s);
      const name = body ? `${type.value}/${body}` : type.value; big.textContent = name;
      cmd.textContent = `git checkout -b ${name}\ngit switch -c ${name}\ngit push -u origin ${name}`;
    };
    [type, ticket, desc, sep, max].forEach((c) => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Type', type), field('Ticket', ticket), field('Description', desc)), row(field('Separator', sep), field('Max length', max))), panel(big, actions(copyBtn(() => big.textContent, 'Copy name'))), field('Commands', cmd)); run();
  },

  /* ---------- versions / urls ---------- */
  'semver-calculator'(root) {
    const a = input({ value: '1.4.2-beta.1' }), b = input({ value: '1.10.0' }), rng = input({ value: '^1.2.0 || >=2.5.0 <3' }), pre = input({ value: 'rc', placeholder: 'rc, beta, alpha…' });
    const res = h('div');
    const run = () => {
      clear(res); const A = svParse(a.value);
      if (!A) { res.append(h('p', { class: 'error' }, 'Version A is not valid SemVer (expected MAJOR.MINOR.PATCH[-pre][+build]).')); return; }
      const id = pre.value.trim();
      res.append(panel(h('b', {}, 'Bump version A'), table(['Release type', 'Result'], ['major', 'minor', 'patch', 'premajor', 'preminor', 'prepatch', 'prerelease'].map((k) => [k, mono(svStr(svBump(A, k, id)))]))));
      const B = svParse(b.value); const rows = [];
      if (B) { const c = svCmp(A, B); rows.push(['Compare A to B', c > 0 ? 'A is newer (A > B)' : c < 0 ? 'A is older (A < B)' : 'Equal (build metadata is ignored)']); rows.push(['Difference', A.major !== B.major ? 'major' : A.minor !== B.minor ? 'minor' : A.patch !== B.patch ? 'patch' : A.pre.join('.') !== B.pre.join('.') ? 'prerelease' : 'none']); } else rows.push(['Version B', 'Not valid SemVer']);
      try { rows.push([`A satisfies "${rng.value.trim()}"`, svSatisfies(A, rng.value) ? 'Yes' : 'No']); if (B) rows.push([`B satisfies "${rng.value.trim()}"`, svSatisfies(B, rng.value) ? 'Yes' : 'No']); } catch (e) { rows.push(['Range', e.message]); }
      res.append(panel(kv(rows)));
    };
    [a, b, rng, pre].forEach((c) => c.addEventListener('input', run));
    root.append(panel(row(field('Version A', a), field('Version B (compare)', b)), row(field('npm range', rng, 'Supports ^ ~ x-ranges, hyphen ranges, comparators and ||'), field('Pre-release id for bumps', pre))), res); run();
  },
  'semver-parser'(root) {
    const t = textarea({ rows: 5, value: '1.2.3\nv2.0.0-rc.1+build.5\n3.4.5-alpha.beta.2\n1.0', placeholder: 'One version per line' }); const res = h('div');
    const run = () => {
      const rows = lines(t.value).map((s) => s.trim()).filter(Boolean).map((s) => { const v = svParse(s); return v ? [s, 'Yes', v.major, v.minor, v.patch, v.pre.join('.') || '-', v.build || '-', v.pre.length ? 'Pre-release' : 'Stable'] : [s, 'No', '-', '-', '-', '-', '-', '-']; });
      clear(res).append(rows.length ? table(['Input', 'Valid', 'Major', 'Minor', 'Patch', 'Pre-release', 'Build', 'Kind'], rows) : note('Enter one or more versions.'));
    };
    t.addEventListener('input', run); root.append(field('Versions', t), res); run();
  },
  'github-url-parser'(root) {
    const t = input({ value: 'https://github.com/vercel/next.js/blob/canary/packages/next/package.json', placeholder: 'https://github.com/owner/repo/…' });
    const res = h('div'); const err = errorBox();
    const run = () => {
      clear(res); err.textContent = '';
      try {
        const { owner, repo, kind, ref, path, number } = parseGitHub(t.value); const base = `https://github.com/${owner}/${repo}`; const r = ref || 'HEAD';
        const link = (u) => h('a', { href: u, target: '_blank', rel: 'noopener', style: { color: 'var(--accent)', wordBreak: 'break-all' } }, u);
        const rows = [['Owner', owner], ['Repository', repo], ['Points to', kind], ['Ref (branch / tag / SHA)', ref || '-'], ['Path', path || '-']];
        if (number) rows.push(['Number', '#' + number]);
        res.append(panel(kv(rows)), panel(h('b', {}, 'Derived links'), kv([
          ['Repository', link(base)], ['Clone (HTTPS)', mono(`${base}.git`)], ['Clone (SSH)', mono(`git@github.com:${owner}/${repo}.git`)], ['GitHub CLI', mono(`gh repo clone ${owner}/${repo}`)],
          ['ZIP download', link(ref ? `${base}/archive/${ref}.zip` : `${base}/archive/refs/heads/main.zip`)], ['tar.gz download', link(ref ? `${base}/archive/${ref}.tar.gz` : `${base}/archive/refs/heads/main.tar.gz`)],
          ...(path ? [['Raw file', link(`https://raw.githubusercontent.com/${owner}/${repo}/${r}/${path}`)], ['View file', link(`${base}/blob/${r}/${path}`)], ['Blame', link(`${base}/blame/${r}/${path}`)], ['History', link(`${base}/commits/${r}/${path}`)]] : []),
          ['Issues', link(base + '/issues')], ['Pull requests', link(base + '/pulls')], ['Releases', link(base + '/releases')], ['REST API', link(`https://api.github.com/repos/${owner}/${repo}`)],
        ])), note('Branch names that contain "/" are ambiguous in URLs: only the first segment is treated as the ref.'));
      } catch (e) { err.textContent = e.message; }
    };
    t.addEventListener('input', run); root.append(field('GitHub URL', t), err, res); run();
  },

  /* ---------- SQL / mock ---------- */
  'sql-insert-generator'(root) {
    textTool(root, {
      sample: 'id,name,email,active\n1,Ada Lovelace,ada@example.com,true\n2,"O\'Brien, Pat",pat@example.com,false\n3,Grace,,true', placeholder: 'Paste CSV / TSV with a header row, or a JSON array of objects',
      options: {
        dialect: opt('Dialect', select([['postgresql', 'PostgreSQL'], ['mysql', 'MySQL / MariaDB'], ['sqlite', 'SQLite'], ['sqlserver', 'SQL Server']], 'postgresql')),
        tbl: opt('Table (schema.table ok)', input({ value: 'users' })), batch: opt('Rows per INSERT', num(100, { min: 1, max: 5000 })),
        q: checkbox('Quote identifiers', true), infer: checkbox('Detect numbers / booleans / NULL', true), en: checkbox('Empty value = NULL', false),
      },
      inputLabel: 'Data (CSV, TSV or JSON array)', outputLabel: 'SQL', downloadName: 'inserts.sql',
      fn: (text, o) => {
        const { cols: c, rows } = toRecords(text); if (!c.length || !rows.length) return '';
        const d = o.dialect, so = { infer: o.infer, emptyNull: o.en };
        const name = o.tbl.trim().split('.').map((p) => quoteIdent(p, d, o.q)).join('.') || 'table_name';
        const colSql = c.map((x) => quoteIdent(x, d, o.q)).join(', '); let per = Math.max(1, +o.batch || 100); if (d === 'sqlserver') per = Math.min(per, 1000);
        return chunks(rows, per).map((g) => `INSERT INTO ${name} (${colSql}) VALUES\n` + g.map((r) => '  (' + r.map((v) => sqlValue(v, d, so)).join(', ') + ')').join(',\n') + ';').join('\n\n');
      },
    });
  },
  'sql-in-clause'(root) {
    textTool(root, {
      sample: "apple\nbanana\ncherry\nbanana\nO'Reilly", placeholder: 'One value per line, or comma separated',
      options: {
        col: opt('Column (optional)', input({ value: 'name' })), quote: opt('Quotes', select([['auto', 'Auto (numbers bare)'], ['always', 'Always quote'], ['never', 'Never quote']], 'auto')),
        neg: checkbox('NOT IN', false), dedupe: checkbox('Remove duplicates', true), per: opt('Items per line (0 = one line)', num(0, { min: 0 })), chunk: opt('Max per IN (0 = all; Oracle: 1000)', num(0, { min: 0 })),
      },
      inputLabel: 'Values', outputLabel: 'SQL',
      fn: (t, o) => {
        let v = [];
        for (const line of t.split(/\r?\n/)) { const s = line.trim(); if (!s) continue; if (/^'.*'$/.test(s) && !s.includes("','")) v.push(s); else if (s.includes(',')) s.split(',').forEach((x) => { x = x.trim(); if (x) v.push(x); }); else v.push(s); }
        v = v.map((x) => (/^'.*'$/s.test(x) ? x.slice(1, -1).replace(/''/g, "'") : x));
        if (o.dedupe) v = [...new Set(v)]; if (!v.length) return '';
        const bare = o.quote === 'never' || (o.quote === 'auto' && v.every((x) => /^-?\d+(\.\d+)?$/.test(x)));
        const items = v.map((x) => (bare ? x : "'" + x.replace(/'/g, "''") + "'"));
        const op = o.neg ? 'NOT IN' : 'IN'; const col = o.col.trim() ? o.col.trim() + ' ' : ''; const per = +o.per || 0, chunk = +o.chunk || 0;
        const render = (a) => `${col}${op} (${per ? '\n  ' + chunks(a, per).map((g) => g.join(', ')).join(',\n  ') + '\n' : a.join(', ')})`;
        if (chunk && items.length > chunk && col) return '(' + chunks(items, chunk).map(render).join(o.neg ? '\n AND ' : '\n OR ') + ')';
        return render(items);
      },
    });
  },
  'mock-json'(root) {
    textTool(root, {
      sample: JSON.stringify({ id: 'seq', name: 'name', email: 'email', age: 'int(18,65)', active: 'bool', joined: 'date', address: { city: 'city', country: 'country' }, tags: ['word', 3] }, null, 2),
      options: { count: opt('Records', num(5, { min: 1, max: 1000 })), seed: opt('Seed (optional, repeatable)', input({ value: '' })), arr: opt('Default array length', num(3, { min: 0, max: 20 })) },
      inputLabel: 'Schema (JSON)', outputLabel: 'Generated data', downloadName: 'mock.json',
      fn: (t, o) => {
        let schema; try { schema = JSON.parse(t); } catch (e) { throw new Error('Schema must be valid JSON: ' + e.message); }
        const rand = o.seed ? mulberry32(hashSeed(String(o.seed))) : Math.random; const n = Math.max(1, Math.min(1000, +o.count || 1));
        return JSON.stringify(Array.from({ length: n }, (_, i) => mockGen(schema, { rand, i, arrLen: Math.max(0, +o.arr || 0) })), null, 2);
      },
    });
    root.append(note('Types: seq, uuid, name, firstName, lastName, username, email, phone, int(min,max), float(min,max,decimals), bool, date, datetime, word, sentence, paragraph, city, country, company, url, ip, color, zip, choice(a|b|c). Objects nest; ["type", 3] makes an array of 3. Anything else is copied as a constant.'));
  },

  /* ---------- formatters / minifiers ---------- */
  'html-formatter'(root) {
    textTool(root, { sample: '<div class="card"><h2>Title</h2><p>Some <b>bold</b> text</p><ul><li>One</li><li>Two</li></ul></div>', placeholder: 'Paste HTML…', live: false, downloadName: 'formatted.html', fn: async (t) => (await lib.prettier()).format(t, 'html') });
    root.append(note('The first run downloads the formatter (Prettier), then it works offline for the session.'));
  },
  'css-formatter'(root) {
    textTool(root, { sample: '@media (min-width:600px){.a{color:red;margin:0 auto}.b>p{font:12px/1.4 Arial}}a:hover{text-decoration:underline}', placeholder: 'Paste CSS…', live: false, downloadName: 'formatted.css', options: { syntax: opt('Syntax', select([['css', 'CSS'], ['scss', 'SCSS'], ['less', 'Less']], 'css')) }, fn: async (t, o) => (await lib.prettier()).format(t, o.syntax) });
    root.append(note('The first run downloads the formatter (Prettier), then it works offline for the session.'));
  },
  'css-minifier'(root) {
    const st = h('p', { class: 'note' });
    textTool(root, { sample: '/* header */\n.card {\n  color: #ff0000;\n  margin: 0 auto;\n  background: url("a b.png") no-repeat;\n  content: "a  /* not a comment */";\n}\n\n@media (min-width: 600px) {\n  .card > p { width: calc(100% - 10px); }\n}\n', placeholder: 'Paste CSS…', downloadName: 'min.css', fn: (t) => { const r = minCss(t); st.textContent = t.length ? `${t.length} → ${r.length} bytes (${Math.round((1 - r.length / t.length) * 100)}% smaller)` : ''; return r; } });
    root.append(st);
  },
  'html-minifier'(root) {
    const st = h('p', { class: 'note' });
    textTool(root, {
      sample: '<!DOCTYPE html>\n<html>\n  <head>\n    <!-- page title -->\n    <title>Demo</title>\n    <style>\n      body { margin: 0; }\n    </style>\n  </head>\n  <body>\n    <div class="a">\n      <p>Hello   <b>big</b>  <i>world</i></p>\n      <pre>  keep\n   this  </pre>\n    </div>\n  </body>\n</html>', placeholder: 'Paste HTML…', downloadName: 'min.html',
      options: { css: checkbox('Minify <style> blocks', true), js: checkbox('Minify <script> blocks (Terser)', false) },
      fn: async (t, o) => { const r = await minHtml(t, o); st.textContent = t.length ? `${t.length} → ${r.length} bytes (${Math.round((1 - r.length / t.length) * 100)}% smaller)` : ''; return r; },
    });
    root.append(st, note('Safe minification: comments are dropped (IE conditional comments are kept) and whitespace is collapsed, while <pre>, <textarea> and script contents stay intact.'));
  },

  /* ---------- playgrounds ---------- */
  'html-playground'(root) {
    const html = textarea({ rows: 12, value: HTML_SAMPLE }), css = textarea({ rows: 12, value: CSS_SAMPLE }), js = textarea({ rows: 12, value: JS_SAMPLE });
    [html, css, js].forEach(tabKey);
    const frame = makeFrame(340), con = consolePane();
    const doc = () => `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP_OPEN}"><script>${BRIDGE}</script><style>${safeStyle(css.value)}</style></head><body>${html.value}<script>${safeScript(js.value)}</script></body></html>`;
    const render = () => { con.clear(); frame.srcdoc = doc(); };
    const live = debounce(render, 450); [html, css, js].forEach((t) => t.addEventListener('input', live));
    listenConsole(() => frame.contentWindow, con);
    root.append(cols(field('HTML (body)', html), field('CSS', css), field('JavaScript', js)),
      actions(button('Run', render, 'primary'), button('Download .html', () => download(doc().replace(/<meta http-equiv[^>]*>/, '').replace(`<script>${BRIDGE}</script>`, ''), 'playground.html', 'text/html')), button('Reset', () => { html.value = HTML_SAMPLE; css.value = CSS_SAMPLE; js.value = JS_SAMPLE; render(); })),
      note('The preview runs in a sandboxed frame: no access to this site, cookies or storage. Network requests from your code are blocked; external stylesheets, scripts and images over https still load.'),
      frame, field('Console', con.box)); render();
  },
  'css-playground'(root) {
    const html = textarea({ rows: 12, value: '<div class="box-row">\n  <div class="box">One</div>\n  <div class="box">Two</div>\n  <div class="box">Three</div>\n</div>' });
    const css = textarea({ rows: 12, value: 'body { font-family: system-ui, sans-serif; padding: 24px; background: #f8fafc; }\n.box-row { display: flex; gap: 12px; justify-content: space-between; }\n.box { flex: 1; padding: 24px; border-radius: 12px; background: linear-gradient(135deg, #6366f1, #06b6d4); color: #fff; text-align: center; font-weight: 600; }\n.box:hover { transform: translateY(-4px); transition: transform .2s; }' });
    [html, css].forEach(tabKey); const frame = makeFrame(320);
    const render = () => { frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP_OPEN.replace(/script-src[^;]*/, "script-src 'none'")}"><style>${safeStyle(css.value)}</style></head><body>${html.value}</body></html>`; };
    const live = debounce(render, 250); [html, css].forEach((t) => t.addEventListener('input', live));
    root.append(cols(field('HTML', html), field('CSS', css)), actions(button('Download .html', () => download(`<!doctype html><html><head><meta charset="utf-8"><style>\n${css.value}\n</style></head><body>\n${html.value}\n</body></html>`, 'css-playground.html', 'text/html')), copyBtn(() => css.value, 'Copy CSS')), frame); render();
  },
  'javascript-playground'(root) {
    const code = textarea({ rows: 14, value: "// Top-level await works. Press Ctrl/Cmd + Enter to run.\nconst nums = [3, 1, 4, 1, 5, 9, 2, 6];\nconsole.log('sorted:', [...nums].sort((a, b) => a - b));\nconsole.log({ sum: nums.reduce((a, b) => a + b, 0), max: Math.max(...nums) });\nawait new Promise((r) => setTimeout(r, 300));\nconsole.warn('done after a short wait');" });
    tabKey(code); const con = consolePane(); const holder = h('div', { style: { display: 'none' } }); let frame = null;
    const run = () => {
      con.clear(); holder.replaceChildren(); frame = makeFrame(1);
      frame.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${CSP_CLOSED}"><script>${BRIDGE}</script></head><body><script type="module">${safeScript(code.value)}</script></body></html>`;
      holder.append(frame);
    };
    code.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); } });
    listenConsole(() => frame && frame.contentWindow, con); onLeave(() => holder.replaceChildren());
    root.append(field('JavaScript', code), actions(button('Run', run, 'primary'), button('Stop', () => holder.replaceChildren()), button('Clear console', con.clear)),
      note('Code runs in a sandboxed frame with no network access and no access to this page. Infinite loops can freeze the tab, so save before running unfamiliar code.'), field('Console', con.box), holder); run();
  },

  /* ---------- regex ---------- */
  'regex-escape'(root) {
    textTool(root, {
      sample: 'price: $5.00 (approx.) [a-z]+ 1/2 * 3?', placeholder: 'Text to match literally…', inputLabel: 'Plain text', outputLabel: 'Escaped for a regex',
      options: { extra: checkbox('Also escape - and / (for character classes and /literals/)', false), q: checkbox('Wrap as new RegExp("…") string', false) },
      fn: (t, o) => { let r = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (o.extra) r = r.replace(/[-/]/g, '\\$&'); return o.q ? 'new RegExp(' + JSON.stringify(r) + ')' : r; },
    });
  },
  'regex-splitter'(root) {
    const pat = input({ value: '\\s*[,;]\\s*', placeholder: 'Pattern, or /pattern/flags' }), fl = input({ value: '', placeholder: 'flags (i, m, s, u)' }), lim = num(0, { min: 0 });
    const trim = checkbox('Trim pieces', true), drop = checkbox('Drop empty pieces', true), fmtSel = select([['lines', 'One per line'], ['numbered', 'Numbered'], ['json', 'JSON array']], 'lines');
    const txt = textarea({ rows: 6, value: 'red, green;blue ,  yellow;;purple' }); const res = textarea({ readonly: true, rows: 6 }); const info = h('p', { class: 'note' }); const err = errorBox();
    const run = () => {
      err.textContent = ''; res.value = '';
      try {
        const re = makeRegex(pat.value, fl.value.replace(/g/g, '')); const L = Math.max(0, +lim.value || 0);
        let parts = L ? txt.value.split(re, L) : txt.value.split(re); parts = parts.filter((x) => x !== undefined);
        if (trim.checked) parts = parts.map((x) => x.trim()); if (drop.checked) parts = parts.filter((x) => x !== '');
        res.value = fmtSel.value === 'json' ? JSON.stringify(parts, null, 2) : fmtSel.value === 'numbered' ? parts.map((x, i) => `${i + 1}. ${x}`).join('\n') : parts.join('\n');
        info.textContent = parts.length + (parts.length === 1 ? ' piece' : ' pieces');
      } catch (e) { err.textContent = e.message; }
    };
    [pat, fl, lim, trim, drop, fmtSel, txt].forEach((c) => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Split on (regex)', pat), field('Flags', fl), field('Max pieces (0 = all)', lim)), row(trim, drop, field('Output', fmtSel))), cols(field('Text', txt), field('Pieces', res)), err, info, actions(copyBtn(() => res.value, 'Copy pieces')),
      note('If the pattern has capture groups, JavaScript includes the captured text between the pieces.')); run();
  },
  'regex-match-extractor'(root) {
    const pat = input({ value: '(\\w+)@(\\w+\\.\\w+)', placeholder: 'Pattern, or /pattern/flags' }), fl = input({ value: 'gi' });
    const mode = select([['full', 'Full matches'], ['g1', 'Group 1'], ['g2', 'Group 2'], ['g3', 'Group 3'], ['all', 'All groups'], ['json', 'JSON (matches with groups)']], 'full');
    const uniq = checkbox('Unique only', false), sortc = checkbox('Sort', false);
    const txt = textarea({ rows: 7, value: 'Contact ada@example.com or grace@navy.mil, not bob@localhost.\nBilling: lin@corp.io' });
    const res = textarea({ readonly: true, rows: 7 }); const tbl = h('div'); const info = h('p', { class: 'note' }); const err = errorBox();
    const run = () => {
      err.textContent = ''; res.value = ''; clear(tbl);
      try {
        const re = makeRegex(pat.value, fl.value, true); const ms = []; for (const m of txt.value.matchAll(re)) { ms.push(m); if (ms.length >= 20000) break; }
        let vals;
        if (mode.value === 'json') vals = [JSON.stringify(ms.map((m) => ({ match: m[0], index: m.index, groups: m.slice(1), ...(m.groups ? { named: { ...m.groups } } : {}) })), null, 2)];
        else { vals = mode.value === 'full' ? ms.map((m) => m[0]) : mode.value === 'all' ? ms.flatMap((m) => m.slice(1).filter((x) => x !== undefined)) : ms.map((m) => m[+mode.value[1]]).filter((x) => x !== undefined); if (uniq.checked) vals = [...new Set(vals)]; if (sortc.checked) vals.sort(); }
        res.value = vals.join('\n'); info.textContent = ms.length + (ms.length === 1 ? ' match' : ' matches');
        if (ms.length) tbl.append(table(['#', 'Index', 'Match', 'Groups'], ms.slice(0, 200).map((m, i) => [i + 1, m.index, mono(m[0]), mono(m.slice(1).map((x) => (x === undefined ? '∅' : x)).join(' | ') || '-')])));
      } catch (e) { err.textContent = e.message; }
    };
    [pat, fl, mode, uniq, sortc, txt].forEach((c) => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Pattern', pat), field('Flags', fl, 'g is added automatically'), field('Extract', mode)), row(uniq, sortc)), cols(field('Text', txt), field('Extracted', res)), err, info, actions(copyBtn(() => res.value, 'Copy results')), tbl); run();
  },

  /* ---------- JWT ---------- */
  'jwt-generator'(root) {
    const alg = h('select', {}, ALG_GROUPS.map(([l, a]) => h('optgroup', { label: l }, a.map((x) => h('option', { value: x }, x))))); alg.value = 'HS256';
    const payload = textarea({ rows: 6, value: '{\n  "sub": "1234567890",\n  "name": "Ada Lovelace",\n  "admin": true\n}' });
    const kid = input({ value: '', placeholder: 'optional key id' }); const iat = checkbox('Add iat (issued at = now)', true);
    const exp = select([['', 'No expiry'], ['300', '5 minutes'], ['900', '15 minutes'], ['3600', '1 hour'], ['86400', '24 hours'], ['604800', '7 days'], ['2592000', '30 days']], '3600');
    const key = textarea({ rows: 6, value: 'your-256-bit-secret', placeholder: 'Secret' }); const pub = textarea({ rows: 5, readonly: true, placeholder: 'Public key appears here after generating a test key' });
    const tok = textarea({ readonly: true, rows: 5 }); const err = errorBox(); const info = h('p', { class: 'note' });
    const keyLabel = h('label', {}, 'Secret'); const gen = button('Generate secret', null);
    const sync = () => { const hs = alg.value.startsWith('HS'); keyLabel.textContent = hs ? 'Secret (used as UTF-8 text)' : 'Private key (PKCS#8 PEM or JWK)'; gen.textContent = hs ? 'Random secret' : 'Generate test key pair'; pubField.style.display = hs ? 'none' : ''; key.placeholder = hs ? 'Secret' : '-----BEGIN PRIVATE KEY-----'; };
    const pubField = field('Public key (to verify)', pub);
    const run = async () => {
      err.textContent = ''; info.textContent = '';
      try {
        let pl; try { pl = JSON.parse(payload.value || '{}'); } catch (e) { throw new Error('Payload must be valid JSON: ' + e.message); }
        if (pl === null || typeof pl !== 'object' || Array.isArray(pl)) throw new Error('Payload must be a JSON object');
        const now = Math.floor(Date.now() / 1000); if (iat.checked) pl.iat = now; if (exp.value) pl.exp = now + +exp.value;
        const header = { typ: 'JWT' }; if (kid.value.trim()) header.kid = kid.value.trim();
        tok.value = await jwtSign(alg.value, header, pl, key.value);
        info.textContent = pl.exp ? 'Expires ' + new Date(pl.exp * 1000).toLocaleString() : 'No expiry claim';
      } catch (e) { tok.value = ''; err.textContent = e.message || String(e); }
    };
    gen.addEventListener('click', async () => {
      err.textContent = '';
      try {
        const a = alg.value;
        if (a.startsWith('HS')) key.value = b64u(crypto.getRandomValues(new Uint8Array(32)));
        else {
          const pair = await crypto.subtle.generateKey(jwtAlg(a).gen, true, ['sign', 'verify']);
          key.value = pemWrap('PRIVATE KEY', await crypto.subtle.exportKey('pkcs8', pair.privateKey)); pub.value = pemWrap('PUBLIC KEY', await crypto.subtle.exportKey('spki', pair.publicKey));
        }
        run();
      } catch (e) { err.textContent = e.message || String(e); }
    });
    alg.addEventListener('change', () => { sync(); if (alg.value.startsWith('HS') && !key.value.trim()) key.value = 'your-256-bit-secret'; run(); });
    [payload, kid, iat, exp, key].forEach((c) => { c.addEventListener('input', run); c.addEventListener('change', run); });
    sync();
    root.append(panel(row(field('Algorithm', alg), field('Expires', exp), field('kid header', kid), iat)),
      cols(field('Payload (JSON)', payload), h('div', {}, h('div', { class: 'field' }, keyLabel, key), actions(gen))), pubField, err,
      field('Signed JWT', tok), info, actions(copyBtn(() => tok.value, 'Copy token')),
      note('Signing happens in your browser with Web Crypto. Keys and secrets are never uploaded. Paste a token into JWT Inspect to decode it.')); run();
  },

  /* ---------- networking ---------- */
  'subnet-calculator'(root) {
    const t = input({ value: '192.168.10.37/26', placeholder: '192.168.1.0/24 or 10.0.0.5 255.255.255.0' }); const res = h('div'); const err = errorBox();
    const run = () => {
      clear(res); err.textContent = '';
      try {
        const s = t.value.trim(); const n = parseNet(/\s/.test(s) && !s.includes('/') ? s.replace(/\s+/, '/') : s);
        if (n.v !== 4) throw new Error('This calculator is IPv4 only. Use the IPv6 Calculator for IPv6 prefixes.');
        const p = n.p, total = 1n << BigInt(32 - p), host = (x) => fmtV4(x);
        const usable = p >= 32 ? 1n : p === 31 ? 2n : total - 2n; const first = p >= 31 ? n.net : n.net + 1n, last = p >= 31 ? n.last : n.last - 1n;
        const a0 = Number(n.n >> 24n), cls = a0 < 128 ? 'A' : a0 < 192 ? 'B' : a0 < 224 ? 'C' : a0 < 240 ? 'D (multicast)' : 'E (reserved)';
        const dotBin = (x) => [24n, 16n, 8n, 0n].map((sh) => Number((x >> sh) & 255n).toString(2).padStart(8, '0')).join('.');
        res.append(panel(stats([['Network', `${host(n.net)}/${p}`], ['Usable hosts', pow2str(usable)], ['First host', host(first)], ['Last host', host(last)]])), panel(kv([
          ['IP address', host(n.n)], ['Netmask', host(n.mask)], ['Wildcard mask', host(n.mask ^ 0xffffffffn)], ['Network address', host(n.net)], ['Broadcast address', p >= 31 ? (p === 31 ? 'n/a (point-to-point /31)' : 'n/a') : host(n.last)],
          ['Host range', `${host(first)} – ${host(last)}`], ['Total addresses', pow2str(total)], ['Usable hosts', pow2str(usable)], ['IP class', cls], ['Type', kindV4(n.n)],
          ['Address (binary)', mono(dotBin(n.n))], ['Netmask (binary)', mono(dotBin(n.mask))], ['Integer', n.n.toString()], ['Hex', '0x' + n.n.toString(16).toUpperCase().padStart(8, '0')],
          ['Reverse DNS', fmtV4(n.n).split('.').reverse().join('.') + '.in-addr.arpa'],
        ])), h('details', {}, h('summary', {}, 'CIDR cheat sheet'), table(['Prefix', 'Netmask', 'Addresses', 'Usable'], Array.from({ length: 25 }, (_, i) => { const q = 8 + i; const m = maskOf(32, q), tt = 1n << BigInt(32 - q); return ['/' + q, fmtV4(m), pow2str(tt), pow2str(q >= 32 ? 1n : q === 31 ? 2n : tt - 2n)]; }))));
      } catch (e) { err.textContent = e.message; }
    };
    t.addEventListener('input', run); root.append(panel(field('IPv4 address with prefix or netmask', t)), err, res); run();
  },
  'cidr-splitter'(root) {
    const t = input({ value: '10.0.0.0/16' }), np = num(18, { min: 1, max: 128 }); const info = h('p', { class: 'note' }); const err = errorBox(); const list = textarea({ readonly: true, rows: 6 }); const tbl = h('div');
    const run = () => {
      err.textContent = ''; clear(tbl); list.value = ''; info.textContent = '';
      try {
        const n = parseNet(t.value); const q = Math.round(+np.value); if (!(q > n.p && q <= n.bits)) throw new Error(`New prefix must be between /${n.p + 1} and /${n.bits}`);
        if (q - n.p > 24) throw new Error('That would create more than 16 million subnets. Pick a smaller difference.');
        const count = 1n << BigInt(q - n.p), size = 1n << BigInt(n.bits - q); const shown = Number(count > 4096n ? 4096n : count);
        const subs = Array.from({ length: shown }, (_, i) => n.net + BigInt(i) * size);
        info.textContent = `${count.toLocaleString()} subnets of ${pow2str(size)} addresses each` + (count > 4096n ? ' (first 4096 shown)' : '');
        list.value = subs.map((s) => `${fmtIP(n.v, s)}/${q}`).join('\n');
        const v4 = n.v === 4;
        tbl.append(table(v4 ? ['#', 'Subnet', 'First host', 'Last host', 'Broadcast', 'Usable'] : ['#', 'Subnet', 'First address', 'Last address', 'Addresses'],
          subs.slice(0, 512).map((s, i) => { const last = s + size - 1n; return v4 ? [i + 1, `${fmtV4(s)}/${q}`, fmtV4(q >= 31 ? s : s + 1n), fmtV4(q >= 31 ? last : last - 1n), fmtV4(last), pow2str(q >= 32 ? 1n : q === 31 ? 2n : size - 2n)] : [i + 1, `${fmtV6(s)}/${q}`, fmtV6(s), fmtV6(last), pow2str(size)]; })));
        if (shown > 512) tbl.append(note('Table shows the first 512 rows; the list above has all shown subnets.'));
      } catch (e) { err.textContent = e.message; }
    };
    [t, np].forEach((c) => c.addEventListener('input', run));
    root.append(panel(row(field('Network (CIDR, IPv4 or IPv6)', t), field('Split into /', np, 'New prefix length'))), err, info, field('Subnets', list), actions(copyBtn(() => list.value, 'Copy list')), tbl); run();
  },
  'ip-range-to-cidr'(root) {
    const a = input({ value: '192.168.1.10' }), b = input({ value: '192.168.2.200' }); const res = textarea({ readonly: true, rows: 8 }); const info = h('p', { class: 'note' }); const err = errorBox();
    const run = () => {
      err.textContent = ''; res.value = ''; info.textContent = '';
      try {
        let sa = a.value, sb = b.value; if (!sb.trim() && /[-–]/.test(sa)) [sa, sb] = sa.split(/\s*[-–]\s*/);
        const x = parseIP(sa), y = parseIP(sb); if (x.v !== y.v) throw new Error('Start and end must both be IPv4 or both IPv6');
        if (x.n > y.n) throw new Error('Start must not be after end');
        const r = rangeToCidrs(x.n, y.n, x.bits); res.value = r.map(([s, p]) => `${fmtIP(x.v, s)}/${p}`).join('\n');
        info.textContent = `${r.length} block${r.length === 1 ? '' : 's'} covering ${pow2str(y.n - x.n + 1n)} addresses`;
      } catch (e) { err.textContent = e.message; }
    };
    [a, b].forEach((c) => c.addEventListener('input', run));
    root.append(panel(row(field('First address', a), field('Last address', b))), err, info, field('CIDR blocks', res), actions(copyBtn(() => res.value, 'Copy blocks')), note('Works for IPv4 and IPv6. You can also paste "start - end" into the first box and leave the second empty.')); run();
  },
  'ipv6-calculator'(root) {
    const t = input({ value: '2001:db8:85a3::8a2e:370:7334/64' }); const res = h('div'); const err = errorBox();
    const run = () => {
      clear(res); err.textContent = '';
      try {
        const s = t.value.trim(); const hasP = s.includes('/'); const n = parseNet(s); if (n.v !== 6) throw new Error('Enter an IPv6 address, optionally with /prefix');
        const p = hasP ? n.p : 128; const nibbles = fmtV6Full(n.n).replace(/:/g, '').split('').reverse().join('.');
        const rows = [['Compressed', fmtV6(n.n)], ['Expanded', fmtV6Full(n.n)], ['Type', kindV6(n.n)], ['Integer', n.n.toString()], ['Hex', '0x' + n.n.toString(16).padStart(32, '0')], ['Interface ID (low 64 bits)', fmtV6Full(n.n & 0xffffffffffffffffn).slice(20)]];
        if (hasP) rows.push(['Prefix', '/' + p], ['Network', `${fmtV6(n.net)}/${p}`], ['First address', fmtV6(n.net)], ['Last address', fmtV6(n.last)], ['Addresses in prefix', p === 128 ? '1' : '2^' + (128 - p) + ' = ' + (1n << BigInt(128 - p)).toString()], ['/64 subnets inside', p <= 64 ? (1n << BigInt(64 - p)).toString() : '-']);
        if (inRange6(n.n, '::ffff:0:0', 96)) rows.push(['Embedded IPv4', fmtV4(n.n & 0xffffffffn)]);
        rows.push(['Reverse DNS (ip6.arpa)', mono(nibbles + '.ip6.arpa')], ['URL form', `[${fmtV6(n.n)}]`]);
        res.append(panel(kv(rows)));
      } catch (e) { err.textContent = e.message; }
    };
    t.addEventListener('input', run); root.append(panel(field('IPv6 address or prefix', t, 'Accepts compressed, expanded, [bracketed] and IPv4-mapped forms')), err, res); run();
  },
  'ip-converter'(root) {
    const t = input({ value: '192.168.1.1', placeholder: 'Dotted, integer, 0xHEX, 0bBINARY or ::ffff:a.b.c.d' }); const res = h('div'); const err = errorBox();
    const readV4 = (s0) => {
      const s = s0.trim(); let n;
      if (/^0x[0-9a-f]+$/i.test(s) || /^0b[01]+$/i.test(s) || /^\d+$/.test(s)) n = BigInt(s);
      else if (/^[01]{8}(\.[01]{8}){3}$/.test(s)) n = BigInt('0b' + s.replace(/\./g, ''));
      else if (s.includes(':')) { const v = parseV6(s); if ((v >> 32n) !== 0xffffn) throw new Error('That IPv6 address is not IPv4-mapped (::ffff:a.b.c.d)'); n = v & 0xffffffffn; }
      else n = parseV4(s);
      if (n < 0n || n > 0xffffffffn) throw new Error('Value is outside the IPv4 range (0 – 4294967295)');
      return n;
    };
    const run = () => {
      clear(res); err.textContent = '';
      try {
        const n = readV4(t.value); const oct = [24n, 16n, 8n, 0n].map((sh) => Number((n >> sh) & 255n));
        res.append(panel(kv([
          ['Dotted decimal', fmtV4(n)], ['Integer', n.toString()], ['Hex', '0x' + n.toString(16).toUpperCase().padStart(8, '0')], ['Hex (dotted)', oct.map((o) => '0x' + o.toString(16).toUpperCase().padStart(2, '0')).join('.')],
          ['Octal (dotted)', oct.map((o) => '0' + o.toString(8)).join('.')], ['Binary (dotted)', mono(oct.map((o) => o.toString(2).padStart(8, '0')).join('.'))], ['Binary (32-bit)', mono(n.toString(2).padStart(32, '0'))],
          ['IPv4-mapped IPv6', fmtV6((0xffffn << 32n) | n)], ['IPv4-mapped (mixed)', '::ffff:' + fmtV4(n)], ['6to4 prefix', fmtV6((0x2002n << 112n) | (n << 80n)) + '/48'], ['NAT64 (64:ff9b::/96)', fmtV6((0x64ff9bn << 96n) | n)],
          ['Reverse DNS', oct.slice().reverse().join('.') + '.in-addr.arpa'], ['Type', kindV4(n)],
        ])));
      } catch (e) { err.textContent = e.message; }
    };
    t.addEventListener('input', run); root.append(panel(field('IPv4 address in any common form', t)), err, res); run();
  },

  /* ---------- chmod ---------- */
  'chmod-calculator'(root) {
    const classes = ['Owner', 'Group', 'Others'], perms = ['Read', 'Write', 'Execute']; const boxes = classes.map(() => perms.map(() => checkbox('', false)));
    const sp = [checkbox('setuid (4)', false), checkbox('setgid (2)', false), checkbox('sticky (1)', false)];
    const oct = input({ value: '755', maxlength: 4 }); const res = h('div'); const err = errorBox(); const um = input({ value: '022', maxlength: 4 }); const umRes = h('div');
    const getMode = () => { let m = 0; boxes.forEach((r, i) => r.forEach((c, j) => { if (c.checked) m |= 1 << ((2 - i) * 3 + (2 - j)); })); if (sp[0].checked) m |= 0o4000; if (sp[1].checked) m |= 0o2000; if (sp[2].checked) m |= 0o1000; return m; };
    const setMode = (m) => { boxes.forEach((r, i) => r.forEach((c, j) => { c.checked = !!(m & (1 << ((2 - i) * 3 + (2 - j)))); })); sp[0].checked = !!(m & 0o4000); sp[1].checked = !!(m & 0o2000); sp[2].checked = !!(m & 0o1000); };
    const symbolic = (m) => { let s = ''; for (let i = 0; i < 3; i++) { const b = (m >> ((2 - i) * 3)) & 7; let r = (b & 4 ? 'r' : '-') + (b & 2 ? 'w' : '-'); let x = b & 1; const spc = i === 0 ? m & 0o4000 : i === 1 ? m & 0o2000 : m & 0o1000; r += spc ? (i === 2 ? (x ? 't' : 'T') : (x ? 's' : 'S')) : (x ? 'x' : '-'); s += r; } return s; };
    const draw = () => {
      const m = getMode(); const o = m.toString(8).padStart(m > 0o777 ? 4 : 3, '0'); const sym = symbolic(m);
      const who = ['u', 'g', 'o'].map((w, i) => w + '=' + ((m >> ((2 - i) * 3)) & 7 ? [(m >> ((2 - i) * 3)) & 4 ? 'r' : '', (m >> ((2 - i) * 3)) & 2 ? 'w' : '', (m >> ((2 - i) * 3)) & 1 ? 'x' : ''].join('') : '')).join(',');
      clear(res).append(kv([['Octal', mono(o)], ['Symbolic', mono(sym)], ['ls -l', mono('-' + sym)], ['Command', mono(`chmod ${o} file`)], ['Symbolic command', mono(`chmod ${who} file`)], ['Recursive', mono(`chmod -R ${o} dir/`)]]));
    };
    const fromBoxes = () => { oct.value = getMode().toString(8).padStart(getMode() > 0o777 ? 4 : 3, '0'); err.textContent = ''; draw(); };
    boxes.flat().concat(sp).forEach((c) => c.addEventListener('change', fromBoxes));
    oct.addEventListener('input', () => { const v = oct.value.trim(); if (/^[0-7]{3,4}$/.test(v)) { setMode(parseInt(v, 8)); err.textContent = ''; draw(); } else err.textContent = 'Enter 3 or 4 octal digits (0–7)'; });
    const drawUm = () => { umRes.replaceChildren(); const v = um.value.trim(); if (!/^[0-7]{3,4}$/.test(v)) { umRes.append(h('p', { class: 'error' }, 'Enter a umask like 022 or 077')); return; } const u = parseInt(v, 8) & 0o777; umRes.append(kv([['New files', mono((0o666 & ~u).toString(8).padStart(3, '0') + '  ' + symbolic(0o666 & ~u))], ['New directories', mono((0o777 & ~u).toString(8).padStart(3, '0') + '  ' + symbolic(0o777 & ~u))]])); };
    um.addEventListener('input', drawUm);
    const grid = h('table', { class: 'kv' }, h('thead', {}, h('tr', {}, h('th', {}, ''), perms.map((p) => h('th', {}, p)))), h('tbody', {}, classes.map((c, i) => h('tr', {}, h('td', {}, c), boxes[i].map((b) => h('td', {}, b))))));
    setMode(0o755); draw(); drawUm();
    root.append(panel(grid, h('div', { class: 'row', style: { marginTop: '12px' } }, ...sp, field('Octal', oct))), err, panel(res), panel(h('b', {}, 'umask'), row(field('umask', um, 'Default permissions are 666 for files and 777 for directories, minus the umask')), umRes));
  },

  /* ---------- timestamps ---------- */
  'unix-timestamp'(root) {
    const nowS = h('div', { class: 'big mono' }), nowMs = h('div', { class: 'mono note' }), nowIso = h('div', { class: 'mono note' });
    every(1000, () => { const d = Date.now(); nowS.textContent = String(Math.floor(d / 1000)); nowMs.textContent = d + ' ms'; nowIso.textContent = new Date(d).toISOString(); });
    const inp = input({ value: String(Math.floor(Date.now() / 1000)) }), unit = select([['auto', 'Auto-detect'], ['s', 'Seconds'], ['ms', 'Milliseconds'], ['us', 'Microseconds'], ['ns', 'Nanoseconds']], 'auto'); const res = h('div'); const err = errorBox();
    const runA = () => {
      clear(res); err.textContent = '';
      try {
        const raw = inp.value.trim(); if (!/^-?\d+(\.\d+)?$/.test(raw)) throw new Error('Enter a number of seconds / milliseconds since 1970-01-01 UTC');
        const digits = raw.replace(/^-|\..*$/g, '').length; let u = unit.value; if (u === 'auto') u = digits <= 11 ? 's' : digits <= 14 ? 'ms' : digits <= 17 ? 'us' : 'ns';
        const ms = parseFloat(raw) * { s: 1000, ms: 1, us: 0.001, ns: 0.000001 }[u]; const d = new Date(ms); if (isNaN(d)) throw new Error('Out of range');
        const diff = (ms - Date.now()) / 1000; const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' }); const steps = [[60, 'second'], [60, 'minute'], [24, 'hour'], [30, 'day'], [12, 'month'], [Infinity, 'year']];
        let v = diff, label = 'second'; for (const [k, name] of steps) { label = name; if (Math.abs(v) < k) break; v /= k; }
        const start = new Date(d.getFullYear(), 0, 0), doy = Math.floor((d - start) / 864e5);
        res.append(panel(kv([['Interpreted as', { s: 'seconds', ms: 'milliseconds', us: 'microseconds', ns: 'nanoseconds' }[u]], ['UTC (ISO 8601)', d.toISOString()], ['UTC (RFC 2822)', d.toUTCString()], ['Local time', d.toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'long' })], ['Time zone', Intl.DateTimeFormat().resolvedOptions().timeZone], ['Relative', rtf.format(Math.round(v), label)], ['Day of year', doy], ['Seconds', Math.floor(ms / 1000)], ['Milliseconds', Math.floor(ms)]])));
      } catch (e) { err.textContent = e.message; }
    };
    inp.addEventListener('input', runA); unit.addEventListener('change', runA);
    const pad = (n) => String(n).padStart(2, '0'); const nd = new Date();
    const dt = input({ type: 'datetime-local', step: 1, value: `${nd.getFullYear()}-${pad(nd.getMonth() + 1)}-${pad(nd.getDate())}T${pad(nd.getHours())}:${pad(nd.getMinutes())}:${pad(nd.getSeconds())}` }); const zone = select([['local', 'My time zone'], ['utc', 'UTC']], 'local'); const res2 = h('div');
    const runB = () => {
      clear(res2); if (!dt.value) return; const v = dt.value.length === 16 ? dt.value + ':00' : dt.value; const d = zone.value === 'utc' ? new Date(v + 'Z') : new Date(v); if (isNaN(d)) return;
      res2.append(kv([['Seconds', Math.floor(d / 1000)], ['Milliseconds', d.getTime()], ['ISO 8601 (UTC)', d.toISOString()]]), actions(copyBtn(() => String(Math.floor(d / 1000)), 'Copy seconds'), copyBtn(() => String(d.getTime()), 'Copy ms')));
    };
    dt.addEventListener('input', runB); zone.addEventListener('change', runB);
    root.append(panel(h('b', {}, 'Current Unix time'), nowS, nowMs, nowIso, actions(copyBtn(() => nowS.textContent, 'Copy seconds'), copyBtn(() => String(Date.now()), 'Copy ms'))),
      panel(h('b', {}, 'Timestamp to date'), row(field('Timestamp', inp), field('Unit', unit)), err, res), panel(h('b', {}, 'Date to timestamp'), row(field('Date and time', dt), field('Zone', zone)), res2)); runA(); runB();
  },

  /* ---------- code to image ---------- */
  'code-to-image'(root) {
    const code = textarea({ rows: 12, value: "import { useState } from 'react';\n\n// A tiny counter component\nexport function Counter({ start = 0 }) {\n  const [count, setCount] = useState(start);\n  return (\n    <button onClick={() => setCount(count + 1)}>\n      Clicked {count} times\n    </button>\n  );\n}\n" });
    const lang = select(Object.keys(CODE_LANGS).map((k) => [k, CODE_LANGS[k].name]), 'javascript'), theme = select(Object.keys(THEMES), 'Midnight'), bg = select(Object.keys(BGS), 'Ocean');
    const pad = num(48, { min: 0, max: 200 }), fs = num(16, { min: 9, max: 40 }), title = input({ value: 'Counter.jsx' }), nums = checkbox('Line numbers', false), chrome = checkbox('Window controls', true);
    const cv = canvas(10, 10); cv.style.maxWidth = '100%'; cv.style.height = 'auto'; const err = errorBox();
    const draw = () => { err.textContent = ''; try { renderCode(cv, { code: code.value, lang: lang.value, theme: THEMES[theme.value], bg: BGS[bg.value], pad: Math.max(0, +pad.value || 0), fs: Math.max(9, +fs.value || 16), nums: nums.checked, chrome: chrome.checked, title: title.value }); } catch (e) { err.textContent = e.message; } };
    [code, lang, theme, bg, pad, fs, title, nums, chrome].forEach((c) => { c.addEventListener('input', draw); c.addEventListener('change', draw); });
    const copyImg = button('Copy image', null); copyImg.onclick = busy(copyImg, async () => { await navigator.clipboard.write([new ClipboardItem({ 'image/png': await canvasToBlob(cv, 'image/png') })]); toast('Image copied'); }, err);
    root.append(field('Code', code), panel(row(field('Language', lang), field('Theme', theme), field('Background', bg), field('Padding', pad), field('Font size', fs)), row(field('Window title', title), chrome, nums)),
      actions(button('Download PNG', async () => download(await canvasToBlob(cv, 'image/png'), 'code.png'), 'primary'), copyImg), err, h('div', { class: 'preview' }, cv)); draw();
  },

  /* ---------- CSS helpers ---------- */
  'clamp-generator'(root) {
    calc(root, {
      fields: [{ id: 'min', label: 'Min size (px)', value: 16 }, { id: 'max', label: 'Max size (px)', value: 32 }, { id: 'minVw', label: 'Min viewport (px)', value: 320 }, { id: 'maxVw', label: 'Max viewport (px)', value: 1280 }, { id: 'root', label: 'Root font size (px)', value: 16 }, { id: 'unit', label: 'Output unit', type: 'select', options: [['rem', 'rem'], ['px', 'px']], value: 'rem' }],
      compute: (v) => {
        if (!(v.maxVw > v.minVw)) throw new Error('Max viewport must be larger than min viewport'); if (!(v.root > 0)) throw new Error('Root size must be positive');
        const slope = (v.max - v.min) / (v.maxVw - v.minVw), inter = v.min - slope * v.minVw; const r = (x) => +x.toFixed(4); const u = v.unit === 'rem' ? (x) => r(x / v.root) + 'rem' : (x) => r(x) + 'px';
        const lo = Math.min(v.min, v.max), hi = Math.max(v.min, v.max);
        const sv = slope * 100, pref = `${r(v.unit === 'rem' ? inter / v.root : inter)}${v.unit}` + (sv < 0 ? ` - ${r(-sv)}vw` : ` + ${r(sv)}vw`);
        const val = `clamp(${u(lo)}, ${pref}, ${u(hi)})`; const at = (w) => Math.min(hi, Math.max(lo, inter + slope * w));
        return h('div', {}, h('div', { class: 'big mono', style: { fontSize: '18px', wordBreak: 'break-all' } }, val), actions(copyBtn(() => val, 'Copy clamp()'), copyBtn(() => `font-size: ${val};`, 'Copy declaration')),
          h('p', { style: { fontSize: `clamp(${lo}px, ${inter}px + ${slope * 100}vw, ${hi}px)`, margin: '12px 0' } }, 'The quick brown fox jumps over the lazy dog'),
          table(['Viewport', 'Size'], [320, 480, 768, 1024, 1280, 1536, 1920].map((w) => [w + 'px', r(at(w)) + 'px (' + r(at(w) / v.root) + 'rem)'])));
      },
    });
  },
  'px-to-rem'(root) {
    const base = num(16, { min: 1 }), par = num(16, { min: 1 }), px = num(24), rem = num(1.5), em = num(1.5); const tbl = h('div');
    const B = () => Math.max(0.0001, +base.value || 16), P = () => Math.max(0.0001, +par.value || 16); const r = (x) => +x.toFixed(5);
    const drawTable = () => clear(tbl).append(table(['px', 'rem', 'em'], [4, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 96].map((p) => [p, r(p / B()), r(p / P())])));
    px.addEventListener('input', () => { const v = +px.value; rem.value = r(v / B()); em.value = r(v / P()); });
    rem.addEventListener('input', () => { const v = +rem.value * B(); px.value = r(v); em.value = r(v / P()); });
    em.addEventListener('input', () => { const v = +em.value * P(); px.value = r(v); rem.value = r(v / B()); });
    [base, par].forEach((c) => c.addEventListener('input', () => { px.dispatchEvent(new Event('input')); drawTable(); }));
    root.append(panel(row(field('Pixels', px), field('rem', rem), field('em', em)), row(field('Root font size (px)', base, 'html { font-size }'), field('Parent font size (px)', par, 'For em conversions'))), tbl); px.dispatchEvent(new Event('input')); drawTable();
  },
  'viewport-calculator'(root) {
    calc(root, {
      fields: [{ id: 'w', label: 'Viewport width (px)', value: 1440 }, { id: 'h', label: 'Viewport height (px)', value: 900 }, { id: 'val', label: 'Value', value: 50 }, { id: 'unit', label: 'Unit', type: 'select', options: ['vw', 'vh', 'vmin', 'vmax'], value: 'vw' }, { id: 'px', label: 'Pixels to convert', value: 720 }],
      compute: (v) => {
        if (!(v.w > 0 && v.h > 0)) throw new Error('Viewport size must be positive'); const base = { vw: v.w, vh: v.h, vmin: Math.min(v.w, v.h), vmax: Math.max(v.w, v.h) }; const r = (x) => +x.toFixed(4);
        return h('div', {}, stats([[`${v.val}${v.unit} in px`, r(v.val / 100 * base[v.unit]) + 'px']]), h('b', {}, `${v.px}px in each unit`),
          table(['Unit', 'Value', 'Pixels per 1 unit'], Object.keys(base).map((k) => [k, r(v.px / base[k] * 100) + k, r(base[k] / 100) + 'px'])));
      },
    });
  },
  'grid-calculator'(root) {
    calc(root, {
      fields: [{ id: 'v', label: 'Size (px)', value: 37 }, { id: 'g', label: 'Grid unit (px)', value: 8 }],
      compute: (x) => {
        if (!(x.g > 0)) throw new Error('Grid unit must be positive'); const near = Math.round(x.v / x.g) * x.g, dn = Math.floor(x.v / x.g) * x.g, up = Math.ceil(x.v / x.g) * x.g;
        return h('div', {}, stats([['Nearest', near + 'px'], ['Round down', dn + 'px'], ['Round up', up + 'px'], ['Grid units', +(x.v / x.g).toFixed(3)]]),
          h('p', { class: 'note' }, x.v % x.g === 0 ? 'Already on the grid.' : `Off the grid by ${+(x.v - near).toFixed(3)}px.`),
          table(['Units', 'Pixels', 'rem (16px)'], Array.from({ length: 16 }, (_, i) => [i + 1, (i + 1) * x.g + 'px', +((i + 1) * x.g / 16).toFixed(4)])));
      },
    });
  },
  'golden-ratio'(root) {
    const PHI = (1 + Math.sqrt(5)) / 2;
    calc(root, {
      fields: [{ id: 'a', label: 'Size', value: 100 }, { id: 'base', label: 'Type scale base (px)', value: 16 }, { id: 'up', label: 'Steps up', value: 6, min: 0, max: 20 }, { id: 'down', label: 'Steps down', value: 3, min: 0, max: 10 }, { id: 'ratio', label: 'Scale ratio', type: 'select', options: [[String(PHI), 'Golden ratio 1.618'], ['1.2', 'Minor third 1.2'], ['1.25', 'Major third 1.25'], ['1.333', 'Perfect fourth 1.333'], ['1.5', 'Perfect fifth 1.5'], ['2', 'Octave 2']], value: String(PHI) }],
      compute: (v) => {
        const r = (x) => +x.toFixed(3); const ratio = parseFloat(v.ratio); const rows = [];
        for (let i = Math.round(v.up); i >= -Math.round(v.down); i--) rows.push([i, r(v.base * ratio ** i) + 'px', r(v.base * ratio ** i / 16) + 'rem']);
        return h('div', {}, h('b', {}, `Splitting ${v.a}`), kv([['As the whole, long part', r(v.a / PHI)], ['As the whole, short part', r(v.a - v.a / PHI)], ['As the long part, short part', r(v.a / PHI)], ['As the long part, whole', r(v.a * PHI)], ['As the short part, long part', r(v.a * PHI)], ['As the short part, whole', r(v.a * PHI * PHI)]]),
          h('b', {}, 'Type scale'), table(['Step', 'Size', 'rem'], rows));
      },
    });
  },

  /* ---------- hex viewer ---------- */
  'hex-viewer'(root) {
    const PAGE = 2048, LIMIT = 256 * 1024 * 1024; let bytes = null, page = 0, sel = -1, hit = [0, 0], name = '';
    const view = h('pre', { class: 'out mono', style: { overflow: 'auto', lineHeight: '1.5', margin: 0 } }); const info = h('p', { class: 'note' }); const insp = h('div'); const err = errorBox();
    const pageLabel = h('span', { class: 'note mono' }); const go = input({ placeholder: '0x1A0 or 416', style: { width: '120px' } }); const q = input({ placeholder: 'Search…' }); const qmode = select([['text', 'Text'], ['hex', 'Hex bytes']], 'text'); const nav = h('div', { class: 'hidden' });
    const hex2 = (n) => n.toString(16).toUpperCase().padStart(2, '0');
    const draw = () => {
      const start = page * PAGE, end = Math.min(bytes.length, start + PAGE); const frag = document.createDocumentFragment();
      for (let o = start; o < end; o += 16) {
        frag.append(h('span', { style: { color: 'var(--muted)' } }, o.toString(16).toUpperCase().padStart(8, '0') + '  '));
        const asc = [];
        for (let i = 0; i < 16; i++) {
          const k = o + i;
          if (k < end) { const st = k === sel ? { background: 'var(--accent)', color: '#fff' } : (k >= hit[0] && k < hit[1]) ? { background: 'rgba(250,204,21,.45)' } : null; const b = bytes[k]; frag.append(h('span', { 'data-i': k, style: st || undefined }, hex2(b)), i === 7 ? '  ' : ' '); asc.push(h('span', { 'data-i': k, style: st || undefined }, b >= 32 && b < 127 ? String.fromCharCode(b) : '·')); }
          else { frag.append('   ', i === 7 ? ' ' : ''); }
        }
        frag.append(' │', ...asc, '\n');
      }
      view.replaceChildren(frag); const pages = Math.max(1, Math.ceil(bytes.length / PAGE));
      pageLabel.textContent = `0x${start.toString(16).toUpperCase()} – 0x${Math.max(start, end - 1).toString(16).toUpperCase()} of ${bytes.length.toLocaleString()} bytes · page ${page + 1}/${pages}`;
      inspect();
    };
    const inspect = () => {
      clear(insp); if (sel < 0 || sel >= bytes.length) { insp.append(note('Click a byte to inspect it.')); return; }
      const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); const left = bytes.length - sel; const g = (n, f) => (left >= n ? String(f()) : '-'); const f = (x) => +x.toPrecision(9);
      const txt = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(sel, Math.min(bytes.length, sel + 16))).replace(/[\u0000-\u001f]/g, '·');
      insp.append(kv([['Offset', `0x${sel.toString(16).toUpperCase()} (${sel})`], ['Byte', `0x${hex2(bytes[sel])} = ${bytes[sel]} = ${bytes[sel].toString(2).padStart(8, '0')}b`], ['int8', dv.getInt8(sel)], ['uint16 LE / BE', `${g(2, () => dv.getUint16(sel, true))} / ${g(2, () => dv.getUint16(sel))}`], ['int16 LE / BE', `${g(2, () => dv.getInt16(sel, true))} / ${g(2, () => dv.getInt16(sel))}`], ['uint32 LE / BE', `${g(4, () => dv.getUint32(sel, true))} / ${g(4, () => dv.getUint32(sel))}`], ['int32 LE / BE', `${g(4, () => dv.getInt32(sel, true))} / ${g(4, () => dv.getInt32(sel))}`], ['uint64 LE', g(8, () => dv.getBigUint64(sel, true))], ['float32 LE / BE', `${g(4, () => f(dv.getFloat32(sel, true)))} / ${g(4, () => f(dv.getFloat32(sel)))}`], ['float64 LE / BE', `${g(8, () => f(dv.getFloat64(sel, true)))} / ${g(8, () => f(dv.getFloat64(sel)))}`], ['UTF-8 (next 16 bytes)', mono(txt)]]));
    };
    const jump = (o) => { sel = Math.max(0, Math.min(bytes.length - 1, o)); page = Math.floor(sel / PAGE); draw(); };
    view.addEventListener('click', (e) => { const t = e.target.closest('[data-i]'); if (t) { sel = +t.dataset.i; draw(); } });
    const find = (dir) => {
      err.textContent = ''; if (!bytes || !q.value) return;
      let needle; try { needle = qmode.value === 'hex' ? hexToBuf(q.value) : enc.encode(q.value); } catch { return; } if (!needle.length) { err.textContent = 'Nothing to search for'; return; }
      const match = (i) => { for (let j = 1; j < needle.length; j++) if (bytes[i + j] !== needle[j]) return false; return true; };
      const n = bytes.length; let from = sel >= 0 ? sel + dir : (dir > 0 ? 0 : n - 1); let found = -1;
      if (dir > 0) { for (let i = bytes.indexOf(needle[0], Math.max(0, from)); i >= 0 && i <= n - needle.length; i = bytes.indexOf(needle[0], i + 1)) if (match(i)) { found = i; break; } }
      else { for (let i = Math.min(from, n - needle.length); i >= 0; i--) if (bytes[i] === needle[0] && match(i)) { found = i; break; } }
      if (found < 0) { err.textContent = 'No further matches'; return; } hit = [found, found + needle.length]; jump(found);
    };
    const SIGS = [['89504e470d0a1a0a', 'PNG image'], ['ffd8ff', 'JPEG image'], ['47494638', 'GIF image'], ['25504446', 'PDF document'], ['504b0304', 'ZIP archive (also docx, xlsx, jar, apk)'], ['1f8b08', 'gzip'], ['7f454c46', 'ELF executable'], ['4d5a', 'Windows executable (PE)'], ['cffaedfe', 'Mach-O executable'], ['52494646', 'RIFF container (WAV, WebP, AVI)'], ['49443303', 'MP3 (ID3)'], ['53514c69746520666f726d6174203300', 'SQLite database'], ['7573746172', 'tar']];
    const sniff = () => { const hx = bufToHex(bytes.subarray(0, 16)); if (hx.slice(8, 16) === '66747970') return 'MP4 / MOV (ISO media)'; const s = SIGS.find(([sig]) => hx.startsWith(sig) || (sig.length > 16 && hx.startsWith(sig.slice(0, 16)))); return s ? s[1] : 'unknown / plain data'; };
    const body = h('div', { class: 'hidden' });
    nav.append(actions(button('◀ Prev', () => { page = Math.max(0, page - 1); draw(); }), button('Next ▶', () => { page = Math.min(Math.ceil(bytes.length / PAGE) - 1, page + 1); draw(); }), pageLabel),
      row(field('Go to offset', go), field('Search', q), field('As', qmode)), actions(button('Find next', () => find(1), 'primary'), button('Find previous', () => find(-1)), button('Go', () => { const v = go.value.trim(); const o = /^0x/i.test(v) ? parseInt(v, 16) : parseInt(v, 10); if (isNaN(o)) { err.textContent = 'Enter an offset like 0x1A0 or 416'; return; } err.textContent = ''; jump(o); })));
    body.append(nav, view, h('b', {}, 'Inspector'), insp);
    root.append(fileDrop({ label: 'Drop any file to view its bytes', onFiles: async ([f]) => { try { err.textContent = ''; const part = f.size > LIMIT ? f.slice(0, LIMIT) : f; bytes = new Uint8Array(await part.arrayBuffer()); name = f.name; page = 0; sel = -1; hit = [0, 0]; info.textContent = `${f.name} · ${fmtBytes(f.size)} · detected: ${sniff()}${f.size > LIMIT ? ' · showing the first 256 MB' : ''}`; nav.classList.remove('hidden'); body.classList.remove('hidden'); if (!bytes.length) { view.textContent = '(empty file)'; return; } draw(); } catch (e) { err.textContent = e.message; } } }), info, err, body);
    insp.append(note('Click a byte to inspect it.'));
  },

  /* ---------- number base / random / secrets ---------- */
  'number-base-converter'(root) {
    const val = input({ value: '255', placeholder: 'e.g. 255, 0xFF, 0b1010, 777' }); const from = num(10, { min: 2, max: 36, step: 1 }), custom = num(7, { min: 2, max: 36, step: 1 }); const upper = checkbox('Uppercase letters', true); const res = h('div'); const err = errorBox();
    const run = () => {
      clear(res); err.textContent = '';
      try {
        let s = val.value.trim().replace(/[\s_,]/g, ''); if (!s) return; let neg = false; if (s[0] === '-' || s[0] === '+') { neg = s[0] === '-'; s = s.slice(1); }
        let b = Math.round(+from.value); const pre = /^0([xbo])/i.exec(s); if (pre) { b = { x: 16, b: 2, o: 8 }[pre[1].toLowerCase()]; s = s.slice(2); } if (!(b >= 2 && b <= 36)) throw new Error('Base must be between 2 and 36');
        if (!s) throw new Error('No digits to convert'); let n = 0n; const B = BigInt(b);
        for (const ch of s.toLowerCase()) { const d = parseInt(ch, 36); if (isNaN(d) || d >= b) throw new Error(`"${ch}" is not a valid digit in base ${b}`); n = n * B + BigInt(d); } if (neg) n = -n;
        const f = (base) => { const x = n.toString(base); return upper.checked ? x.toUpperCase() : x; }; const grp = (x, k) => { const m = x.startsWith('-') ? '-' : ''; const t = m ? x.slice(1) : x; return m + t.padStart(Math.ceil(t.length / k) * k, '0').match(new RegExp('.{' + k + '}', 'g')).join(' '); };
        const abs = n < 0n ? -n : n; const bits = abs === 0n ? 1 : abs.toString(2).length;
        res.append(panel(kv([['Binary (2)', mono(grp(f(2), 4))], ['Octal (8)', mono(f(8))], ['Decimal (10)', mono(f(10))], ['Hexadecimal (16)', mono(grp(f(16), 2))], ['Base 32', mono(f(32))], ['Base 36', mono(f(36))], [`Base ${Math.round(+custom.value) || 7}`, mono(f(Math.min(36, Math.max(2, Math.round(+custom.value) || 7))))], ['Bit length', bits + ' bits (' + Math.ceil(bits / 8) + ' bytes)'], ['Value as text', n.toLocaleString()]])));
      } catch (e) { err.textContent = e.message; }
    };
    [val, from, custom, upper].forEach((c) => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Value', val, 'Prefixes 0x, 0b, 0o override the base'), field('From base', from), field('Custom base', custom), upper)), err, res, note('Uses arbitrary-precision integers, so very long values stay exact.')); run();
  },
  'random-string'(root) {
    const len = num(24, { min: 1, max: 4096 }), count = num(10, { min: 1, max: 500 }); const sets = { 'A–Z': 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'a–z': 'abcdefghijklmnopqrstuvwxyz', '0–9': '0123456789', Symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~' };
    const boxes = Object.fromEntries(Object.entries(sets).map(([k]) => [k, checkbox(k, k !== 'Symbols')])); const custom = input({ value: '', placeholder: 'Extra characters, or the only characters if all sets are off' }); const amb = checkbox('Skip look-alikes (I l 1 O 0)', false); const uniq = checkbox('No repeated characters', false);
    const res = textarea({ readonly: true, rows: 8 }); const info = h('p', { class: 'note' });
    const run = () => {
      let pool = Object.entries(sets).filter(([k]) => boxes[k].checked).map(([, v]) => v).join('') + custom.value; if (amb.checked) pool = pool.replace(/[Il1O0]/g, '');
      const chars = [...new Set([...pool])]; if (!chars.length) { res.value = ''; info.textContent = 'Choose at least one character set.'; return; }
      const L = Math.max(1, Math.min(4096, Math.round(+len.value) || 1)), N = Math.max(1, Math.min(500, Math.round(+count.value) || 1));
      if (uniq.checked && L > chars.length) { res.value = ''; info.textContent = `Only ${chars.length} distinct characters available, so length ${L} is impossible without repeats.`; return; }
      const out = []; for (let i = 0; i < N; i++) { let p = chars.slice(), s = ''; for (let j = 0; j < L; j++) { if (uniq.checked) { const k = rnd(p.length); s += p[k]; p.splice(k, 1); } else s += chars[rnd(chars.length)]; } out.push(s); }
      res.value = out.join('\n'); info.textContent = `${chars.length} possible characters · about ${Math.round(L * Math.log2(chars.length))} bits of entropy per string`;
    };
    [len, count, custom, amb, uniq, ...Object.values(boxes)].forEach((c) => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Length', len), field('How many', count), field('Extra characters', custom)), row(...Object.values(boxes), amb, uniq), actions(button('Regenerate', run, 'primary'), copyBtn(() => res.value))), res, info); run();
  },
  'secret-generator'(root) {
    const bits = select([['128', '128-bit'], ['192', '192-bit'], ['256', '256-bit (recommended)'], ['384', '384-bit'], ['512', '512-bit']], '256'), count = num(1, { min: 1, max: 50 });
    const hx = textarea({ readonly: true, rows: 3 }), b64 = textarea({ readonly: true, rows: 3 }), b64u_ = textarea({ readonly: true, rows: 3 }); const env = out();
    const run = () => {
      const n = +bits.value / 8, N = Math.max(1, Math.min(50, Math.round(+count.value) || 1)); const all = Array.from({ length: N }, () => crypto.getRandomValues(new Uint8Array(n)));
      hx.value = all.map(bufToHex).join('\n'); b64.value = all.map((b) => bufToB64(b)).join('\n'); b64u_.value = all.map(b64u).join('\n'); env.textContent = `SECRET_KEY=${bufToHex(all[0])}\nJWT_SECRET=${b64u(all[0])}`;
    };
    bits.addEventListener('change', run); count.addEventListener('input', run);
    const sec = (label, t) => h('div', {}, field(label, t), actions(copyBtn(() => t.value)));
    root.append(panel(row(field('Strength', bits), field('How many', count)), actions(button('Generate new', run, 'primary'))), sec('Hex', hx), sec('Base64', b64), sec('Base64URL (JWT / URL safe)', b64u_), field('Example .env lines', env), note('Generated with crypto.getRandomValues in your browser. Nothing is sent or stored.')); run();
  },

  /* ---------- file hash ---------- */
  'file-hash'(root) {
    const res = h('div'); const err = errorBox(); const verify = input({ placeholder: 'Paste the expected checksum to compare' }); const store = [];
    const check = () => {
      const want = verify.value.trim().toLowerCase().replace(/[^0-9a-f]/g, ''); for (const s of store) { if (!want) { s.badge.textContent = ''; continue; } const m = Object.entries(s.hashes).find(([, v]) => v === want); s.badge.className = m ? 'ok' : 'error'; s.badge.textContent = m ? `Match: ${m[0]}` : 'No match'; }
    };
    verify.addEventListener('input', check);
    root.append(fileDrop({ multiple: true, label: 'Drop files to hash (nothing is uploaded)', onFiles: async (files) => {
      err.textContent = ''; store.length = 0; clear(res);
      for (const f of files) {
        const badge = h('span'); const body = h('div', {}, h('p', { class: 'note' }, `${f.name} · ${fmtBytes(f.size)} · hashing…`)); res.append(panel(body));
        try {
          if (f.size > 2 ** 31 - 1) throw new Error('Files above 2 GB cannot be read into browser memory');
          const buf = await f.arrayBuffer(); const hashes = {};
          for (const [label, a] of [['SHA-256', 'SHA-256'], ['SHA-1', 'SHA-1'], ['SHA-384', 'SHA-384'], ['SHA-512', 'SHA-512']]) hashes[label] = bufToHex(await crypto.subtle.digest(a, buf));
          hashes.MD5 = f.size <= 512 * 1024 * 1024 ? md5hex(new Uint8Array(buf)) : null; if (hashes.MD5 === null) delete hashes.MD5;
          store.push({ hashes, badge }); clear(body).append(h('p', { class: 'note' }, `${f.name} · ${fmtBytes(f.size)}`), table(['Algorithm', 'Checksum', ''], ['SHA-256', 'SHA-512', 'SHA-384', 'SHA-1', 'MD5'].filter((k) => hashes[k]).map((k) => [k, mono(hashes[k]), copyBtn(() => hashes[k])])), badge);
        } catch (e) { clear(body).append(h('p', { class: 'error' }, `${f.name}: ${e.message}`)); }
      }
      check();
    } }), panel(field('Verify a download', verify, 'Compared against every algorithm, ignoring case, spaces and colons')), err, res,
    note('Files are read locally and hashed with the Web Crypto API (MD5 is computed in JavaScript). Large files need enough free memory to hold the file.'));
  },

  /* ---------- TOTP ---------- */
  'totp-generator'(root) {
    const sec = input({ value: 'JBSWY3DPEHPK3PXP', placeholder: 'Base32 secret or otpauth://totp/… link' }); const digits = select([['6', '6 digits'], ['8', '8 digits']], '6'), period = num(30, { min: 5, max: 300, step: 1 }), algo = select([['SHA-1', 'SHA-1 (standard)'], ['SHA-256', 'SHA-256'], ['SHA-512', 'SHA-512']], 'SHA-1');
    const label = input({ value: 'user@example.com' }), issuer = input({ value: 'Example' });
    const big = h('div', { class: 'big mono', style: { fontSize: '40px', letterSpacing: '4px' } }), nextEl = h('div', { class: 'note mono' }), bar = h('progress', { max: 30, value: 30, style: { width: '100%' } }), left = h('span', { class: 'note' }); const err = errorBox(); const qrBox = h('div');
    let dirty = true, lastKey = '';
    const parse = () => {
      let s = sec.value.trim(), d = +digits.value, p = Math.max(1, Math.round(+period.value) || 30), a = algo.value;
      if (/^otpauth:\/\//i.test(s)) { const u = new URL(s); s = u.searchParams.get('secret') || ''; if (u.searchParams.get('digits')) d = +u.searchParams.get('digits'); if (u.searchParams.get('period')) p = +u.searchParams.get('period'); const al = (u.searchParams.get('algorithm') || '').toUpperCase().replace('SHA', 'SHA-').replace('SHA--', 'SHA-'); if (['SHA-1', 'SHA-256', 'SHA-512'].includes(al)) a = al; }
      return { key: b32decode(s), d, p, a, s };
    };
    const tick = async () => {
      try {
        const { key, d, p, a, s } = parse(); const now = Math.floor(Date.now() / 1000), ctr = Math.floor(now / p); const k = `${ctr}|${s}|${d}|${a}`; const rem = p - (now % p);
        bar.max = p; bar.value = rem; left.textContent = rem + 's left';
        if (k !== lastKey || dirty) { lastKey = k; dirty = false; err.textContent = ''; const c = await hotp(key, ctr, d, a), n = await hotp(key, ctr + 1, d, a); big.textContent = c.slice(0, d / 2) + ' ' + c.slice(d / 2); nextEl.textContent = 'Next: ' + n.slice(0, d / 2) + ' ' + n.slice(d / 2); }
      } catch (e) { err.textContent = e.message || String(e); big.textContent = '------'; nextEl.textContent = ''; }
    };
    [sec, digits, period, algo].forEach((c) => { c.addEventListener('input', () => { dirty = true; tick(); }); c.addEventListener('change', () => { dirty = true; tick(); }); });
    const rndBtn = button('Random secret', () => { sec.value = b32encode(crypto.getRandomValues(new Uint8Array(20))); dirty = true; tick(); });
    const qrBtn = button('Show setup QR code', async () => { qrBox.replaceChildren(); try { const { s, d, p, a } = parse(); const secret = s.toUpperCase().replace(/[\s=-]/g, ''); const uri = `otpauth://totp/${encodeURIComponent((issuer.value ? issuer.value + ':' : '') + label.value)}?secret=${secret}${issuer.value ? '&issuer=' + encodeURIComponent(issuer.value) : ''}&algorithm=${a.replace('-', '')}&digits=${d}&period=${p}`; const QR = await lib.qrcode(); const url = await QR.toDataURL(uri, { width: 220, margin: 1 }); qrBox.append(h('img', { src: url, alt: 'TOTP setup QR code', width: 220, height: 220 }), h('p', { class: 'note mono', style: { wordBreak: 'break-all' } }, uri)); } catch (e) { err.textContent = e.message; } });
    root.append(panel(field('Secret or otpauth:// link', sec), row(field('Digits', digits), field('Period (s)', period), field('Algorithm', algo)), actions(rndBtn)), panel(big, bar, left, nextEl, actions(copyBtn(() => big.textContent.replace(/\s/g, ''), 'Copy code'))), err,
      panel(h('b', {}, 'Setup QR code'), row(field('Account label', label), field('Issuer', issuer)), actions(qrBtn), qrBox),
      note('Codes follow RFC 6238 and are computed locally. Only paste secrets you are comfortable handling in a browser tab; the sample secret is a public test value.'));
    every(250, tick);
  },

  /* ---------- keys ---------- */
  'key-pair-generator'(root) {
    keyTool(root, { types: ['ed25519', 'rsa-2048', 'rsa-3072', 'rsa-4096', 'ecdsa-p256', 'ecdsa-p384', 'ecdsa-p521'], defaultType: 'ed25519', withComment: true,
      sections: [['OpenSSH public key', 'sshPub', (k) => k.fileBase + '.pub'], ['OpenSSH private key', 'sshPriv', (k) => k.fileBase], ['Public key (SPKI PEM)', 'pubPem', 'public.pem'], ['Private key (PKCS#8 PEM)', 'privPem', 'private.pem'], ['Public JWK', 'jwkPub', 'public.jwk.json'], ['Private JWK', 'jwkPriv', 'private.jwk.json']] });
  },
  'ssh-key-generator'(root) {
    keyTool(root, { types: ['ed25519', 'rsa-4096', 'rsa-3072', 'rsa-2048', 'ecdsa-p256'], defaultType: 'ed25519', withComment: true,
      after: (k) => h('div', {}, kv([['Fingerprint', mono(k.fingerprint)], ['Save as', mono('~/.ssh/' + k.fileBase + ' and ~/.ssh/' + k.fileBase + '.pub')], ['Fix permissions', mono(`chmod 600 ~/.ssh/${k.fileBase}`)], ['Add to agent', mono(`ssh-add ~/.ssh/${k.fileBase}`)]]), actions(button('Download private key', () => download(k.sshPriv, k.fileBase, 'text/plain'), 'primary'), button('Download public key', () => download(k.sshPub, k.fileBase + '.pub', 'text/plain')))),
      sections: [['Public key (paste into GitHub, GitLab, authorized_keys)', 'sshPub', (k) => k.fileBase + '.pub'], ['Private key (keep secret)', 'sshPriv', (k) => k.fileBase]] });
  },
  'rsa-key-generator'(root) {
    keyTool(root, { types: ['rsa-2048', 'rsa-3072', 'rsa-4096'], defaultType: 'rsa-2048', sections: [['Public key (SPKI, -----BEGIN PUBLIC KEY-----)', 'pubPem', 'rsa-public.pem'], ['Private key (PKCS#8, -----BEGIN PRIVATE KEY-----)', 'privPem', 'rsa-private.pem']], intro: note('Public exponent 65537. 4096-bit keys can take several seconds to generate.') });
  },

  /* ---------- OG image ---------- */
  'og-image-maker'(root) {
    const title = textarea({ rows: 3, value: 'Ship faster with tools that just work' }), sub = input({ value: 'A short subtitle that explains the page in one line' }), brand = input({ value: 'example.com' });
    const style = select([['gradient', 'Diagonal gradient'], ['solid', 'Solid color'], ['dots', 'Dot pattern'], ['grid', 'Grid lines'], ['glow', 'Radial glow']], 'gradient'); const c1 = color('#1e3a8a'), c2 = color('#7c3aed'), ct = color('#ffffff'), ca = color('#fbbf24');
    const align = select([['left', 'Left'], ['center', 'Centered']], 'left'), font = select([['system-ui, -apple-system, "Segoe UI", Roboto, sans-serif', 'Sans-serif'], ['Georgia, "Times New Roman", serif', 'Serif'], ['ui-monospace, Menlo, Consolas, monospace', 'Monospace']]);
    const cv = canvas(1200, 630); cv.style.maxWidth = '100%'; cv.style.height = 'auto'; const err = errorBox();
    const wrap = (ctx, text, maxW) => { const out = []; for (const para of text.split('\n')) { let line = ''; for (const w of para.split(/\s+/).filter(Boolean)) { const t = line ? line + ' ' + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } out.push(line); } return out.filter((l, i, a) => l || a.length === 1); };
    const draw = () => {
      const ctx = cv.getContext('2d'), W = 1200, H = 630; ctx.clearRect(0, 0, W, H); const s = style.value;
      if (s === 'gradient') { const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, c1.value); g.addColorStop(1, c2.value); ctx.fillStyle = g; }
      else if (s === 'glow') { const g = ctx.createRadialGradient(W * 0.75, H * 0.2, 20, W * 0.75, H * 0.2, 800); g.addColorStop(0, c2.value); g.addColorStop(1, c1.value); ctx.fillStyle = g; } else ctx.fillStyle = c1.value;
      ctx.fillRect(0, 0, W, H); ctx.fillStyle = ct.value; ctx.globalAlpha = 0.12;
      if (s === 'dots') for (let x = 20; x < W; x += 36) for (let y = 20; y < H; y += 36) { ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); }
      if (s === 'grid') { ctx.strokeStyle = ct.value; ctx.lineWidth = 1; for (let x = 0; x <= W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y <= H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); } }
      ctx.globalAlpha = 1; const left = align.value === 'left', pad = 80, maxW = W - pad * 2, x = left ? pad : W / 2; ctx.textAlign = left ? 'left' : 'center'; ctx.textBaseline = 'alphabetic';
      let size = 96, lines; do { ctx.font = `800 ${size}px ${font.value}`; lines = wrap(ctx, title.value || ' ', maxW); size -= 4; } while ((lines.length > 4 || lines.length * size * 1.15 > 330) && size > 36); size += 4;
      const lh = size * 1.15; const subSize = 34; const subLines = (sub.value.trim() ? (ctx.font = `400 ${subSize}px ${font.value}`, wrap(ctx, sub.value, maxW).slice(0, 2)) : []);
      const blockH = lines.length * lh + (subLines.length ? 24 + subLines.length * subSize * 1.35 : 0); let y = Math.max(110, (H - 80 - blockH) / 2 + 40 + size * 0.85);
      ctx.fillStyle = ca.value; const bw = 90; ctx.fillRect(left ? pad : W / 2 - bw / 2, y - size * 0.85 - 34, bw, 8);
      ctx.font = `800 ${size}px ${font.value}`; ctx.fillStyle = ct.value; for (const l of lines) { ctx.fillText(l, x, y); y += lh; }
      if (subLines.length) { ctx.font = `400 ${subSize}px ${font.value}`; ctx.globalAlpha = 0.85; y += 4; for (const l of subLines) { ctx.fillText(l, x, y); y += subSize * 1.35; } ctx.globalAlpha = 1; }
      if (brand.value.trim()) { ctx.font = `600 28px ${font.value}`; ctx.fillStyle = ca.value; ctx.fillText(brand.value.trim(), x, H - 56); }
    };
    [title, sub, brand, style, c1, c2, ct, ca, align, font].forEach((c) => { c.addEventListener('input', draw); c.addEventListener('change', draw); });
    root.append(panel(field('Title', title), row(field('Subtitle', sub), field('Site / brand', brand)), row(field('Background', style), field('Color 1', c1), field('Color 2', c2), field('Text', ct), field('Accent', ca), field('Align', align), field('Font', font))),
      actions(button('Download PNG', async () => download(await canvasToBlob(cv, 'image/png'), 'og-image.png'), 'primary'), button('Download JPG', async () => download(await canvasToBlob(cv, 'image/jpeg', 0.92), 'og-image.jpg')), h('span', { class: 'note' }, '1200 × 630 px')), err, h('div', { class: 'preview' }, cv),
      note('Add it to your page head: <meta property="og:image" content="https://your-site/og-image.png"> and <meta name="twitter:card" content="summary_large_image">.')); draw();
  },
};
