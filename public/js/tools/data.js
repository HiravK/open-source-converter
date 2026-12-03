// Data tools: CSV, JSON, YAML, statistics, mock data. Everything runs in the browser.
import { h, panel, row, cols, actions, field, note, input, num, textarea, select, checkbox, button, copyBtn, copy, errorBox, download, fileDrop, readText, table, stats, fmt, textTool, opt, debounce, randInt, clear, onLeave, baseName } from '../ui.js';
import { lib } from '../libs.js';

/* ======================================================================
   Shared helpers
   ====================================================================== */
let PAPA;
const papa = async () => (PAPA ||= await lib.papa());
const DELIMS = [[',', 'Comma ,'], [';', 'Semicolon ;'], ['\t', 'Tab'], ['|', 'Pipe |']];
const DNAME = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe' };
const CAP = 200;
const readOpts = (o) => { const r = {}; for (const [k, c] of Object.entries(o)) r[k] = c.box ? c.checked : c.value; return r; };
const uniqHeaders = (hs) => { const seen = {}; return hs.map(x => { const k = String(x); const n = seen[k] = (seen[k] ?? -1) + 1; return n ? `${k}_${n + 1}` : k; }); };
const csvQuote = (v, d = ',') => { const s = v == null ? '' : String(v); return /["\r\n]/.test(s) || s.includes(d) || /^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const toCSV = (headers, body, delim = ',', o = {}) => {
  const all = headers ? [headers, ...body] : body;
  return PAPA.unparse(all, { delimiter: delim, newline: o.crlf ? '\r\n' : '\n', quotes: !!o.quoteAll });
};
const unescDelim = (s) => s === '\\t' || s.toLowerCase() === 'tab' ? '\t' : s;

function showTable(headers, body, cap = CAP) {
  const shown = body.slice(0, cap);
  return h('div', {},
    table(headers, shown),
    body.length > cap ? note(`Showing the first ${cap} of ${body.length.toLocaleString()} rows.`) : '');
}
function outArea({ rows = 10, filename = 'output.txt', mime = 'text/plain', label = 'Output' } = {}) {
  const ta = textarea({ readonly: true, rows });
  const el = h('div', {}, field(label, ta), h('div', { style: { marginTop: '10px' } }, actions(copyBtn(() => ta.value, 'Copy'), button('Download', () => download(ta.value, typeof filename === 'function' ? filename() : filename, mime), 'primary'))));
  return { el, ta, set: (v) => { ta.value = v; } };
}

/** CSV paste/upload input. Returns {els, run, state}. Append els to root, then your results, then call run(). */
function csvInput({ sample = '', header = true, headerToggle = true, onChange, rows = 7, fixedDelim } = {}) {
  const ta = textarea({ value: sample, rows, placeholder: 'Paste CSV here, or drop a file above…' });
  const dsel = select([['', 'Auto-detect'], ...DELIMS], fixedDelim ?? '');
  const hdr = checkbox('First row is a header', header);
  const err = errorBox(), info = h('p', { class: 'note' });
  const state = { rows: [], headers: [], body: [], raw: [], delimiter: ',', width: 0, hasHeader: header, text: '', fileName: '' };
  const run = async () => {
    err.textContent = '';
    try {
      const P = await papa();
      const text = ta.value.replace(/^\uFEFF/, '');
      const r = P.parse(text, { delimiter: dsel.value, skipEmptyLines: 'greedy' });
      const all = r.data, width = all.reduce((m, x) => Math.max(m, x.length), 0), hasHeader = hdr.checked && all.length > 0;
      const headers = Array.from({ length: width }, (_, i) => hasHeader ? (String(all[0][i] ?? '').trim() || `Column ${i + 1}`) : `Column ${i + 1}`);
      const raw = all.slice(hasHeader ? 1 : 0);
      const body = raw.map(x => x.length < width ? x.concat(Array(width - x.length).fill('')) : x);
      Object.assign(state, { rows: all, headers, body, raw, width, hasHeader, text, delimiter: r.meta.delimiter || ',' });
      info.textContent = all.length ? `${body.length.toLocaleString()} rows × ${width} columns · delimiter: ${DNAME[state.delimiter] || JSON.stringify(state.delimiter)}` : 'No data yet';
      await onChange?.(state);
    } catch (e) { err.textContent = e.message || String(e); }
  };
  const go = debounce(run, 200);
  ta.addEventListener('input', go); dsel.addEventListener('change', run); hdr.addEventListener('change', run);
  const drop = fileDrop({ accept: '.csv,.tsv,.txt,text/csv,text/tab-separated-values', label: 'Drop a CSV or TSV file here, or click to browse', onFiles: async ([f]) => { ta.value = await readText(f); state.fileName = f.name; run(); } });
  const els = [drop, panel(field('CSV data', ta), row(field('Delimiter', dsel), headerToggle ? hdr : null)), err, info];
  return { els, run, state, ta, dsel, setText: (t) => { ta.value = t; run(); } };
}

/** Column <select> that can be refilled when headers change. */
function colSelect(onChange, { all = '' } = {}) {
  const el = select([['', '—']], '');
  el.addEventListener('change', () => onChange?.());
  return {
    el, get index() { return el.value === '' ? -1 : +el.value; },
    set(headers, def = 0) {
      const prev = el.value; const names = JSON.stringify(headers), same = el.dataset.names === names;
      el.replaceChildren(...[...(all ? [h('option', { value: '' }, all)] : []), ...headers.map((x, i) => h('option', { value: i }, x))]);
      el.value = same ? prev : (all ? '' : String(Math.min(def, Math.max(0, headers.length - 1)))); el.dataset.names = names;
    },
  };
}
/** Column checkbox list. */
function colChecks(onChange, def = 'all') {
  const el = h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '4px 16px' } });
  let names = '', sel = new Set();
  return {
    el, get selected() { return [...sel].sort((a, b) => a - b); },
    set(headers, pre) {
      const n = JSON.stringify(headers);
      if (n !== names) { names = n; sel = def === 'all' ? new Set(headers.map((_, i) => i)) : new Set(pre ? pre() : []); }
      el.replaceChildren(...headers.map((x, i) => checkbox(x, sel.has(i), (e) => { e.target.checked ? sel.add(i) : sel.delete(i); onChange?.(); })));
    },
  };
}

/* ---------- type inference ---------- */
const MISSING_TOKENS = new Set(['', 'na', 'n/a', 'null', 'nan', 'none', 'nil', '-', '--', '?', 'undefined', '#n/a']);
const isMissing = (s, extra = true) => { const t = String(s ?? '').trim(); return t === '' || (extra && MISSING_TOKENS.has(t.toLowerCase())); };
const INT_RE = /^[-+]?(?:0|[1-9]\d*)$/, NUM_RE = /^[-+]?(?:(?:0|[1-9]\d*)\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/, DT_RE = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const isInt = (s) => INT_RE.test(s), isNum = (s) => NUM_RE.test(s) && isFinite(+s);
function valueKind(v) {
  if (v === null || v === undefined || v === '') return 'empty';
  if (typeof v === 'number') return Number.isInteger(v) ? 'integer' : 'number';
  if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'object') return 'json';
  const s = String(v).trim();
  if (s === '') return 'empty';
  if (isInt(s)) return 'integer'; if (isNum(s)) return 'number';
  if (/^(true|false)$/i.test(s)) return 'boolean';
  if (DATE_RE.test(s) && !isNaN(Date.parse(s))) return 'date';
  if (DT_RE.test(s) && !isNaN(Date.parse(s))) return 'datetime';
  return 'text';
}
function columnType(values, missingExtra = false) {
  const kinds = new Set(); let n = 0;
  for (const v of values) { if (isMissing(typeof v === 'string' ? v : (v == null ? '' : 'x'), missingExtra)) continue; kinds.add(valueKind(v)); n++; }
  if (!n) return 'empty';
  if (kinds.size === 1) return [...kinds][0];
  if ([...kinds].every(k => k === 'integer' || k === 'number')) return 'number';
  if ([...kinds].every(k => k === 'date' || k === 'datetime')) return 'datetime';
  return 'text';
}

/* ---------- statistics ---------- */
function quantile(sorted, p, method = 'inc') {
  const n = sorted.length; if (!n) return NaN;
  if (method === 'nearest') return sorted[Math.min(n - 1, Math.max(0, Math.ceil(p * n) - 1))];
  const pos = method === 'exc' ? Math.min(n - 1, Math.max(0, (n + 1) * p - 1)) : (n - 1) * p;
  const lo = Math.floor(pos), hi = Math.ceil(pos);
  return sorted[lo] + (pos - lo) * (sorted[hi] - sorted[lo]);
}
function describe(arr) {
  const a = [...arr].sort((x, y) => x - y), n = a.length; if (!n) return null;
  const sum = a.reduce((s, x) => s + x, 0), mean = sum / n;
  const ss = a.reduce((s, x) => s + (x - mean) ** 2, 0);
  const counts = new Map(); a.forEach(x => counts.set(x, (counts.get(x) || 0) + 1));
  const mx = Math.max(...counts.values()), modes = mx > 1 ? [...counts].filter(([, c]) => c === mx).map(([k]) => k) : [];
  const q1 = quantile(a, 0.25), q3 = quantile(a, 0.75), iqr = q3 - q1, lf = q1 - 1.5 * iqr, uf = q3 + 1.5 * iqr;
  const sdS = n > 1 ? Math.sqrt(ss / (n - 1)) : NaN, sdP = Math.sqrt(ss / n);
  const m3 = a.reduce((s, x) => s + (x - mean) ** 3, 0), m4 = a.reduce((s, x) => s + (x - mean) ** 4, 0);
  return {
    n, sum, mean, a, median: quantile(a, 0.5), modes, modeCount: mx, min: a[0], max: a[n - 1], range: a[n - 1] - a[0],
    varS: n > 1 ? ss / (n - 1) : NaN, varP: ss / n, sdS, sdP, q1, q3, iqr, lf, uf, outliers: a.filter(x => x < lf || x > uf),
    sem: n > 1 ? sdS / Math.sqrt(n) : NaN, cv: mean ? sdS / Math.abs(mean) : NaN,
    skew: n > 2 && sdS ? (n / ((n - 1) * (n - 2))) * a.reduce((s, x) => s + ((x - mean) / sdS) ** 3, 0) : NaN,
    kurt: n > 3 && sdS ? (n * (n + 1) / ((n - 1) * (n - 2) * (n - 3))) * a.reduce((s, x) => s + ((x - mean) / sdS) ** 4, 0) - 3 * (n - 1) ** 2 / ((n - 2) * (n - 3)) : NaN,
    gmean: a.every(x => x > 0) ? Math.exp(a.reduce((s, x) => s + Math.log(x), 0) / n) : NaN, m3, m4,
  };
}
function parseNumbers(text) {
  const toks = text.split(/[\s,;]+/).filter(Boolean), vals = []; let bad = 0;
  for (const t of toks) { const c = t.replace(/^[$€£₹]/, ''); if (/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(c)) vals.push(parseFloat(c)); else bad++; }
  return { vals, bad };
}
const f4 = (x) => (x == null || !isFinite(x)) ? '-' : +(+x).toPrecision(8) + '';
const SPARK = '▁▂▃▄▅▆▇█';
function histogram(vals, bins = 10) {
  const mn = Math.min(...vals), mx = Math.max(...vals), w = (mx - mn) / bins || 1, counts = Array(bins).fill(0);
  vals.forEach(v => { counts[Math.min(bins - 1, Math.floor((v - mn) / w))]++; });
  return { mn, mx, w, counts };
}
const spark = (counts) => { const m = Math.max(...counts) || 1; return counts.map(c => SPARK[Math.min(7, Math.floor(c / m * 7.999))]).join(''); };
const bar = (frac, label) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } }, h('div', { style: { height: '10px', width: Math.max(1, Math.round(frac * 160)) + 'px', background: 'var(--accent)', borderRadius: '3px' } }), label ? h('span', { class: 'note' }, label) : '');

/* ======================================================================
   JSON helpers
   ====================================================================== */
function locate(text, pos) { const before = text.slice(0, pos); return { line: before.split('\n').length, col: pos - before.lastIndexOf('\n') }; }
function jsonErrorInfo(text, e) {
  const raw = e.message || String(e); let line = null, col = null, m;
  if ((m = raw.match(/line (\d+) column (\d+)/i))) { line = +m[1]; col = +m[2]; }
  else if ((m = raw.match(/position (\d+)/i))) ({ line, col } = locate(text, +m[1]));
  else if (/end of (json|data)|unexpected end/i.test(raw)) ({ line, col } = locate(text, text.length));
  const message = raw.replace(/\s*\(line \d+ column \d+\)/i, '').replace(/ in JSON at position \d+.*$/i, '').replace(/ at line \d+ column \d+ of the JSON data/i, '');
  let snippet = '';
  if (line != null) { const l = text.split('\n')[line - 1] ?? ''; snippet = l.slice(0, 160) + '\n' + ' '.repeat(Math.max(0, Math.min(col - 1, 160))) + '^'; }
  return { message, line, col, snippet };
}
function parseJSON(text) {
  if (!text.trim()) throw new Error('Paste some JSON first');
  try { return JSON.parse(text); }
  catch (e) { const i = jsonErrorInfo(text, e); throw new Error(i.message + (i.line != null ? ` (line ${i.line}, column ${i.col})` : '')); }
}
function sortKeysDeep(v, desc = false, ci = false) {
  if (Array.isArray(v)) return v.map(x => sortKeysDeep(x, desc, ci));
  if (v && typeof v === 'object') {
    const ks = Object.keys(v).sort((a, b) => ci ? a.toLowerCase().localeCompare(b.toLowerCase()) || (a < b ? -1 : 1) : (a < b ? -1 : a > b ? 1 : 0));
    if (desc) ks.reverse(); const o = {}; for (const k of ks) o[k] = sortKeysDeep(v[k], desc, ci); return o;
  }
  return v;
}
const indentOf = (s) => s === 'tab' ? '\t' : +s;
const escapeNonAscii = (s) => s.replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
const depthOf = (v) => v && typeof v === 'object' ? 1 + Math.max(0, ...Object.values(v).map(depthOf)) : 0;
const countNodes = (v) => v && typeof v === 'object' ? 1 + Object.values(v).reduce((s, x) => s + countNodes(x), 0) : 1;

/** Fix common JSON mistakes: comments, trailing commas, single quotes, unquoted keys, Python literals. */
function lenientFix(text) {
  let out = '', i = 0; const n = text.length;
  const nextSig = (j) => { while (j < n && /\s/.test(text[j])) j++; return j; };
  while (i < n) {
    const c = text[i];
    if (c === '"') { let j = i + 1; while (j < n && text[j] !== '"') { if (text[j] === '\\') j++; j++; } out += text.slice(i, j + 1); i = j + 1; }
    else if (c === "'") {
      let j = i + 1, s = ''; while (j < n && text[j] !== "'") { if (text[j] === '\\' && text[j + 1] === "'") { s += "'"; j += 2; continue; } if (text[j] === '\\') { s += text[j] + text[j + 1]; j += 2; continue; } s += text[j] === '"' ? '\\"' : text[j]; j++; }
      out += '"' + s + '"'; i = j + 1;
    }
    else if (c === '/' && text[i + 1] === '/') { while (i < n && text[i] !== '\n') i++; }
    else if (c === '/' && text[i + 1] === '*') { const j = text.indexOf('*/', i + 2); i = j < 0 ? n : j + 2; }
    else if (c === ',') { const j = nextSig(i + 1); if (text[j] === '}' || text[j] === ']') i++; else { out += c; i++; } }
    else if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < n && /[\w$]/.test(text[j])) j++;
      const word = text.slice(i, j), k = nextSig(j);
      if (text[k] === ':') out += '"' + word + '"';
      else out += ({ True: 'true', False: 'false', None: 'null', undefined: 'null', NaN: 'null' })[word] ?? word;
      i = j;
    }
    else { out += c; i++; }
  }
  return out;
}

/* ---------- JSONPath (subset: $ . .. [n] [-n] [a:b:c] [*] ['k'] [a,b] [?(expr)]) ---------- */
function splitTop(s, sep) {
  const parts = []; let depth = 0, q = null, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === q && s[i - 1] !== '\\') q = null; continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '(' || c === '[') depth++; if (c === ')' || c === ']') depth--;
    if (depth === 0 && s.startsWith(sep, i)) { parts.push(cur); cur = ''; i += sep.length - 1; continue; }
    cur += c;
  }
  parts.push(cur); return parts;
}
const unq = (s) => { s = s.trim(); if ((s[0] === "'" || s[0] === '"') && s[s.length - 1] === s[0] && s.length >= 2) return s.slice(1, -1).replace(/\\(.)/g, '$1'); return null; };
function isWrapped(e) {
  if (e[0] !== '(' || e[e.length - 1] !== ')') return false;
  let d = 0, q = null;
  for (let i = 0; i < e.length; i++) { const c = e[i]; if (q) { if (c === q && e[i - 1] !== '\\') q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '(') d++; else if (c === ')') { d--; if (d === 0 && i < e.length - 1) return false; } }
  return true;
}
function jpParse(src) {
  const s = src.trim(); if (s[0] !== '$') throw new Error('A JSONPath starts with $');
  let i = 1; const steps = [];
  const name = () => { let j = i; while (j < s.length && !'.['.includes(s[j])) j++; const n = s.slice(i, j).trim(); i = j; return n; };
  while (i < s.length) {
    let desc = false;
    if (s.startsWith('..', i)) {
      desc = true; i += 2;
      if (s[i] === '*') { i++; steps.push({ desc, sel: { t: 'wild' } }); continue; }
      if (s[i] !== '[') { const n = name(); if (!n) throw new Error('Expected a name after ".."'); steps.push({ desc, sel: { t: 'key', k: n } }); continue; }
    } else if (s[i] === '.') {
      i++;
      if (s[i] === '*') { i++; steps.push({ desc: false, sel: { t: 'wild' } }); continue; }
      const n = name(); if (!n) throw new Error('Expected a name after "."'); steps.push({ desc: false, sel: { t: 'key', k: n } }); continue;
    }
    if (s[i] !== '[') throw new Error(`Unexpected "${s[i]}" at position ${i}`);
    let j = i + 1, depth = 0, q = null;
    for (; j < s.length; j++) { const c = s[j]; if (q) { if (c === q && s[j - 1] !== '\\') q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '[') depth++; else if (c === ']') { if (depth === 0) break; depth--; } }
    if (j >= s.length) throw new Error('Missing closing ]');
    const inner = s.slice(i + 1, j).trim(); i = j + 1; let sel, m;
    if (inner === '*') sel = { t: 'wild' };
    else if (inner[0] === '?') { let e = inner.slice(1).trim(); if (isWrapped(e)) e = e.slice(1, -1).trim(); sel = { t: 'filter', e }; }
    else if (/^-?\d+$/.test(inner)) sel = { t: 'idx', i: +inner };
    else if ((m = inner.match(/^(-?\d*):(-?\d*)(?::(-?\d*))?$/))) sel = { t: 'slice', a: m[1] === '' ? null : +m[1], b: m[2] === '' ? null : +m[2], c: m[3] ? +m[3] : 1 };
    else if (unq(inner) !== null && splitTop(inner, ',').length === 1) sel = { t: 'key', k: unq(inner) };
    else if (splitTop(inner, ',').length > 1) sel = { t: 'union', items: splitTop(inner, ',').map(x => { x = x.trim(); const u = unq(x); return u !== null ? { k: u } : { i: +x }; }) };
    else throw new Error(`Cannot understand [${inner}]`);
    steps.push({ desc, sel });
  }
  return steps;
}
const pk = (k) => /^[A-Za-z_$][\w$]*$/.test(k) ? '.' + k : `['${String(k).replace(/'/g, "\\'")}']`;
const children = (n) => Array.isArray(n.v) ? n.v.map((v, i) => ({ v, p: `${n.p}[${i}]` })) : (n.v && typeof n.v === 'object') ? Object.keys(n.v).map(k => ({ v: n.v[k], p: n.p + pk(k) })) : [];
function descendants(n) { const out = [n]; for (const c of children(n)) out.push(...descendants(c)); return out; }
function jpEval(root, steps) {
  let cur = [{ v: root, p: '$' }];
  for (const st of steps) {
    const next = [];
    for (const n of cur) for (const t of st.desc ? descendants(n) : [n]) applySel(st.sel, t, next, root);
    cur = next;
  }
  return cur;
}
function applySel(sel, n, out, root) {
  const v = n.v, isArr = Array.isArray(v), isObj = v && typeof v === 'object' && !isArr;
  switch (sel.t) {
    case 'key':
      if (isObj && Object.prototype.hasOwnProperty.call(v, sel.k)) out.push({ v: v[sel.k], p: n.p + pk(sel.k) });
      else if (sel.k === 'length' && (isArr || typeof v === 'string')) out.push({ v: v.length, p: n.p + '.length' });
      break;
    case 'wild': out.push(...children(n)); break;
    case 'idx': if (isArr) { const i = sel.i < 0 ? v.length + sel.i : sel.i; if (i >= 0 && i < v.length) out.push({ v: v[i], p: `${n.p}[${i}]` }); } break;
    case 'slice': if (isArr) {
      const len = v.length, step = sel.c || 1; let a = sel.a ?? (step > 0 ? 0 : len - 1), b = sel.b ?? (step > 0 ? len : -len - 1);
      if (a < 0) a += len; if (b < 0) b += len; a = Math.max(0, Math.min(len, a)); b = Math.max(-1, Math.min(len, b));
      if (step > 0) for (let i = a; i < b; i += step) out.push({ v: v[i], p: `${n.p}[${i}]` }); else for (let i = Math.min(a, len - 1); i > b; i += step) out.push({ v: v[i], p: `${n.p}[${i}]` });
    } break;
    case 'union': for (const it of sel.items) { if ('k' in it) { if (isObj && Object.prototype.hasOwnProperty.call(v, it.k)) out.push({ v: v[it.k], p: n.p + pk(it.k) }); } else if (isArr) { const i = it.i < 0 ? v.length + it.i : it.i; if (i >= 0 && i < v.length) out.push({ v: v[i], p: `${n.p}[${i}]` }); } } break;
    case 'filter': for (const c of children(n)) if (filterTruthy(sel.e, c, root)) out.push(c); break;
  }
}
function operand(tok, cur, root) {
  tok = tok.trim();
  if (tok[0] === '@' || tok[0] === '$') { const r = jpEval(tok[0] === '@' ? cur.v : root, jpParse('$' + tok.slice(1))); return { exists: r.length > 0, v: r[0]?.v }; }
  const u = unq(tok); if (u !== null) return { exists: true, v: u };
  if (tok === 'true') return { exists: true, v: true }; if (tok === 'false') return { exists: true, v: false }; if (tok === 'null') return { exists: true, v: null };
  if (/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(tok)) return { exists: true, v: +tok };
  if (tok[0] === '/') { const m = tok.match(/^\/(.*)\/([a-z]*)$/s); if (m) return { exists: true, v: new RegExp(m[1], m[2]) }; }
  throw new Error(`Cannot understand "${tok}" in the filter`);
}
function filterTruthy(expr, cur, root) {
  expr = expr.trim();
  const ors = splitTop(expr, '||'); if (ors.length > 1) return ors.some(x => filterTruthy(x, cur, root));
  const ands = splitTop(expr, '&&'); if (ands.length > 1) return ands.every(x => filterTruthy(x, cur, root));
  if (expr[0] === '!') return !filterTruthy(expr.slice(1), cur, root);
  if (isWrapped(expr)) return filterTruthy(expr.slice(1, -1), cur, root);
  const m = expr.match(/^(.*?)\s*(==|!=|<=|>=|=~|<|>)\s*(.*)$/s);
  if (!m) { const o = operand(expr, cur, root); return o.exists && o.v !== false && o.v != null && o.v !== 0 && o.v !== ''; }
  const l = operand(m[1], cur, root), r = operand(m[3], cur, root);
  switch (m[2]) {
    case '==': return l.exists && l.v === r.v; case '!=': return !l.exists || l.v !== r.v;
    case '<': return l.exists && l.v < r.v; case '>': return l.exists && l.v > r.v; case '<=': return l.exists && l.v <= r.v; case '>=': return l.exists && l.v >= r.v;
    case '=~': return l.exists && r.v instanceof RegExp && r.v.test(String(l.v));
  }
  return false;
}
const jpQuery = (data, path) => jpEval(data, jpParse(path));

/* ---------- tree view ---------- */
function treeView(value, { open = 1, onPick } = {}) {
  const BIG = 500;
  const mono = { fontFamily: 'var(--mono)', fontSize: '13px' };
  const valEl = (v) => h('span', { style: { color: typeof v === 'string' ? 'var(--ok)' : v === null || typeof v === 'boolean' ? 'var(--muted)' : 'var(--text)', wordBreak: 'break-all' } }, typeof v === 'string' ? JSON.stringify(v.length > 300 ? v.slice(0, 300) + '…' : v) : String(v));
  const keyEl = (k, path) => h('span', { style: { color: 'var(--accent)', cursor: 'pointer' }, title: 'Click to copy path ' + path, onclick: (e) => { e.preventDefault(); e.stopPropagation(); copy(path); onPick?.(path); } }, typeof k === 'number' ? String(k) : JSON.stringify(k));
  const build = (k, v, depth, path) => {
    const lead = k === null ? '' : [keyEl(k, path), ': '];
    if (!v || typeof v !== 'object') return h('div', { style: { ...mono, padding: '1px 0 1px 18px' } }, lead, valEl(v));
    const isArr = Array.isArray(v), keys = isArr ? v.map((_, i) => i) : Object.keys(v);
    const det = h('details', { style: { ...mono, paddingLeft: '4px' } });
    det.append(h('summary', { style: { cursor: 'pointer', padding: '1px 0' } }, lead, h('span', { class: 'note' }, isArr ? `[${keys.length}]` : `{${keys.length}}`)));
    let built = false;
    const fill = () => {
      if (built) return; built = true;
      const box = h('div', { style: { marginLeft: '14px', borderLeft: '1px solid var(--border)', paddingLeft: '4px' } });
      for (const kk of keys.slice(0, BIG)) box.append(build(kk, v[kk], depth + 1, isArr ? `${path}[${kk}]` : path + pk(kk)));
      if (keys.length > BIG) box.append(h('div', { class: 'note', style: { paddingLeft: '18px' } }, `… ${keys.length - BIG} more`));
      det.append(box);
    };
    det.addEventListener('toggle', () => { if (det.open) fill(); });
    if (depth < open) { det.open = true; fill(); }
    return det;
  };
  const wrap = h('div', { style: { overflow: 'auto', maxHeight: '560px', padding: '8px', border: '1px solid var(--border)', borderRadius: '8px' } }, build(null, value, 0, '$'));
  wrap.expandAll = () => { for (let pass = 0; pass < 12; pass++) { const ds = [...wrap.querySelectorAll('details:not([open])')]; if (!ds.length) break; ds.forEach(d => { d.open = true; d.dispatchEvent(new Event('toggle')); }); } };
  wrap.collapseAll = () => wrap.querySelectorAll('details').forEach(d => { d.open = false; });
  return wrap;
}

/* ---------- flatten / rows ---------- */
function flatten(v, { delim = '.', arr = 'bracket' } = {}) {
  const out = {};
  const walk = (x, p) => {
    if (x && typeof x === 'object') {
      const isArr = Array.isArray(x), ks = isArr ? x.map((_, i) => i) : Object.keys(x);
      if (!ks.length) { if (p) out[p] = isArr ? [] : {}; return; }
      for (const k of ks) walk(x[k], isArr ? (arr === 'bracket' ? `${p}[${k}]` : p ? p + delim + k : String(k)) : (p ? p + delim + k : k));
    } else out[p === '' ? '(value)' : p] = x;
  };
  walk(v, ''); return out;
}
function jsonToRows(value, { flat = true, arrays = 'index', delim = '.' } = {}) {
  const items = Array.isArray(value) ? value : [value];
  const recs = items.map(it => {
    if (it && typeof it === 'object' && !Array.isArray(it)) {
      if (!flat) return Object.fromEntries(Object.entries(it).map(([k, v]) => [k, v && typeof v === 'object' ? JSON.stringify(v) : v]));
      const o = {};
      const walk = (x, p) => {
        if (Array.isArray(x)) {
          if (arrays === 'join' && x.every(e => e === null || typeof e !== 'object')) o[p] = x.join('; ');
          else if (arrays === 'json') o[p] = JSON.stringify(x);
          else if (!x.length) o[p] = '';
          else x.forEach((e, i) => walk(e, `${p}${delim}${i}`));
        } else if (x && typeof x === 'object') { const ks = Object.keys(x); if (!ks.length) o[p] = ''; for (const k of ks) walk(x[k], p ? p + delim + k : k); }
        else o[p] = x;
      };
      for (const [k, v] of Object.entries(it)) walk(v, k);
      return o;
    }
    return { value: it && typeof it === 'object' ? JSON.stringify(it) : it };
  });
  const headers = []; const seen = new Set();
  recs.forEach(r => Object.keys(r).forEach(k => { if (!seen.has(k)) { seen.add(k); headers.push(k); } }));
  return { headers, body: recs.map(r => headers.map(k => r[k] == null ? '' : r[k])) };
}
function unflatten(obj, { delim = '.', arrays = true } = {}) {
  const root = {};
  for (const [key, val] of Object.entries(obj)) {
    const parts = []; let buf = '';
    const re = delim.length ? new RegExp(`\\[(\\d+)\\]|${delim.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'g') : /\[(\d+)\]/g; let last = 0, m;
    while ((m = re.exec(key))) { if (m.index > last) parts.push(key.slice(last, m.index)); if (m[1] !== undefined) parts.push(+m[1]); last = m.index + m[0].length; }
    if (last < key.length) parts.push(key.slice(last)); buf = parts;
    let cur = root;
    buf.forEach((p, i) => {
      const lastPart = i === buf.length - 1, nextIsIdx = typeof buf[i + 1] === 'number' || (arrays && /^\d+$/.test(buf[i + 1] ?? 'x'));
      const k = typeof p === 'number' ? p : p;
      if (lastPart) cur[k] = val;
      else { if (cur[k] == null || typeof cur[k] !== 'object') cur[k] = nextIsIdx && arrays ? [] : {}; cur = cur[k]; }
    });
  }
  const fix = (v) => {
    if (Array.isArray(v)) return v.map(fix);
    if (v && typeof v === 'object') {
      const ks = Object.keys(v);
      if (arrays && ks.length && ks.every(k => /^\d+$/.test(k)) && ks.map(Number).sort((a, b) => a - b).every((n, i) => n === i)) return ks.map(Number).sort((a, b) => a - b).map(k => fix(v[k]));
      for (const k of ks) v[k] = fix(v[k]); return v;
    }
    return v;
  };
  return fix(root);
}

/* ---------- type inference for TS / JSON Schema ---------- */
const FORMATS = [['date-time', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/i], ['date', /^\d{4}-\d{2}-\d{2}$/], ['email', /^[^\s@]+@[^\s@]+\.[^\s@]+$/], ['uuid', /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i], ['uri', /^[a-z][a-z0-9+.-]*:\/\/\S+$/i], ['ipv4', /^(?:\d{1,3}\.){3}\d{1,3}$/]];
const formatOf = (s) => (FORMATS.find(([, re]) => re.test(s)) || [])[0];
function infer(v) {
  if (v === null) return { k: 'prim', n: 'null' };
  if (Array.isArray(v)) { let el = null; for (const x of v) { const t = infer(x); el = el ? merge(el, t) : t; } return { k: 'arr', el }; }
  if (typeof v === 'object') { const props = {}; for (const [k, x] of Object.entries(v)) props[k] = { t: infer(x), opt: false }; return { k: 'obj', props }; }
  if (typeof v === 'number') return { k: 'prim', n: Number.isInteger(v) ? 'integer' : 'number' };
  if (typeof v === 'boolean') return { k: 'prim', n: 'boolean' };
  return { k: 'prim', n: 'string', fmt: formatOf(String(v)) };
}
function merge(a, b) {
  const items = [...(a.k === 'union' ? a.items : [a]), ...(b.k === 'union' ? b.items : [b])];
  const prims = new Map(); let obj = null, arr = null, hasArr = false;
  for (const t of items) {
    if (t.k === 'prim') {
      const p = prims.get(t.n); if (!p) prims.set(t.n, { ...t }); else if (p.fmt !== t.fmt) p.fmt = undefined;
    } else if (t.k === 'obj') {
      if (!obj) obj = { k: 'obj', props: { ...Object.fromEntries(Object.entries(t.props).map(([k, p]) => [k, { ...p }])) }, n: 1 };
      else {
        for (const [k, p] of Object.entries(t.props)) obj.props[k] = obj.props[k] ? { t: merge(obj.props[k].t, p.t), opt: obj.props[k].opt || p.opt } : { t: p.t, opt: true };
        for (const k of Object.keys(obj.props)) if (!(k in t.props)) obj.props[k].opt = true;
      }
    } else if (t.k === 'arr') { hasArr = true; arr = arr ? { k: 'arr', el: arr.el && t.el ? merge(arr.el, t.el) : (arr.el || t.el) } : { ...t }; }
  }
  if (prims.has('integer') && prims.has('number')) { prims.delete('integer'); }
  const res = [...prims.values()]; if (obj) res.push(obj); if (hasArr) res.push(arr);
  return res.length === 1 ? res[0] : { k: 'union', items: res };
}
const toWords = (s) => String(s).replace(/([a-z\d])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const pascal = (s) => { let r = toWords(s).map(w => w[0].toUpperCase() + w.slice(1)).join(''); if (/^\d/.test(r)) r = '_' + r; return r; };
const singular = (s) => String(s).replace(/ies$/i, 'y').replace(/(ss|us)$/i, '$1').replace(/([^s])s$/i, '$1');
function tsGen(type, rootName, o) {
  const decls = [], used = new Set();
  const uname = (b) => { const n = pascal(b) || 'Item'; let c = n, i = 2; while (used.has(c)) c = n + i++; used.add(c); return c; };
  const keyOf = (k) => /^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k);
  const ty = (t, hint) => {
    if (!t) return 'unknown';
    if (t.k === 'prim') return t.n === 'integer' ? 'number' : t.n;
    if (t.k === 'arr') { if (!t.el) return o.readonly ? 'readonly unknown[]' : 'unknown[]'; const e = ty(t.el, singular(hint)); const inner = /[|&]/.test(e) ? `(${e})` : e; return (o.readonly ? 'readonly ' : '') + inner + '[]'; }
    if (t.k === 'union') { const parts = [...new Set(t.items.map(i => ty(i, hint)))]; parts.sort((a, b) => (a === 'null') - (b === 'null')); return parts.join(' | '); }
    const name = uname(hint), idx = decls.length; decls.push('');
    const body = Object.entries(t.props).map(([k, p]) => `  ${o.readonly ? 'readonly ' : ''}${keyOf(k)}${p.opt ? '?' : ''}: ${ty(p.t, k)};`).join('\n');
    const ex = o.exportKw ? 'export ' : '';
    decls[idx] = o.style === 'type' ? `${ex}type ${name} = {\n${body}\n};` : `${ex}interface ${name} {\n${body}\n}`;
    return name;
  };
  const main = ty(type, rootName);
  if (type.k !== 'obj') decls.push(`${o.exportKw ? 'export ' : ''}type ${pascal(rootName) || 'Root'} = ${main};`);
  return decls.join('\n\n');
}
function schemaGen(t, o) {
  const s = (x) => {
    if (!x) return {};
    if (x.k === 'prim') { const r = { type: x.n }; if (o.formats && x.fmt) r.format = x.fmt; return r; }
    if (x.k === 'arr') return { type: 'array', items: x.el ? s(x.el) : {} };
    if (x.k === 'union') {
      const simple = x.items.every(i => i.k === 'prim');
      if (simple) { const fm = new Set(x.items.map(i => i.fmt || '')); const r = { type: x.items.map(i => i.n) }; if (o.formats && fm.size === 1 && [...fm][0]) r.format = [...fm][0]; return r; }
      return { anyOf: x.items.map(s) };
    }
    const props = {}; const req = [];
    for (const [k, p] of Object.entries(x.props)) { props[k] = s(p.t); if (!p.opt || o.allRequired) req.push(k); }
    const r = { type: 'object', properties: props }; if (req.length) r.required = req; if (o.noExtra) r.additionalProperties = false; return r;
  };
  return { $schema: 'http://json-schema.org/draft-07/schema#', title: o.title || undefined, ...s(t) };
}
const canon = (v) => JSON.stringify(v, (k, x) => x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(kk => [kk, x[kk]])) : x);
function validateSchema(data, schema, errs, path = '$', root = schema) {
  if (schema === true || schema == null) return; if (schema === false) { errs.push([path, 'No value is allowed here (schema is false)']); return; }
  if (schema.$ref) {
    let t = root; const m = String(schema.$ref).match(/^#(\/.*)?$/);
    if (m) { for (const seg of (m[1] || '').split('/').filter(Boolean)) t = t?.[seg.replace(/~1/g, '/').replace(/~0/g, '~')]; if (t === undefined) { errs.push([path, `Unresolved $ref ${schema.$ref}`]); return; } validateSchema(data, t, errs, path, root); } else errs.push([path, `External $ref not supported: ${schema.$ref}`]);
    return;
  }
  const tn = data === null ? 'null' : Array.isArray(data) ? 'array' : typeof data;
  const isType = (t) => t === 'integer' ? (typeof data === 'number' && Number.isInteger(data)) : t === 'number' ? typeof data === 'number' : t === tn;
  if (schema.type) { const ts = [].concat(schema.type); if (!ts.some(isType)) { errs.push([path, `Expected ${ts.join(' or ')}, got ${tn === 'number' && Number.isInteger(data) ? 'integer' : tn}`]); return; } }
  if (schema.enum && !schema.enum.some(e => canon(e) === canon(data))) errs.push([path, `Must be one of: ${schema.enum.map(e => JSON.stringify(e)).join(', ')}`]);
  if ('const' in schema && canon(schema.const) !== canon(data)) errs.push([path, `Must equal ${JSON.stringify(schema.const)}`]);
  if (typeof data === 'number') {
    if (schema.minimum != null && data < schema.minimum) errs.push([path, `Must be ≥ ${schema.minimum}`]);
    if (schema.maximum != null && data > schema.maximum) errs.push([path, `Must be ≤ ${schema.maximum}`]);
    if (typeof schema.exclusiveMinimum === 'number' && data <= schema.exclusiveMinimum) errs.push([path, `Must be > ${schema.exclusiveMinimum}`]);
    if (typeof schema.exclusiveMaximum === 'number' && data >= schema.exclusiveMaximum) errs.push([path, `Must be < ${schema.exclusiveMaximum}`]);
    if (schema.multipleOf && Math.abs(data / schema.multipleOf - Math.round(data / schema.multipleOf)) > 1e-9) errs.push([path, `Must be a multiple of ${schema.multipleOf}`]);
  }
  if (typeof data === 'string') {
    const len = [...data].length;
    if (schema.minLength != null && len < schema.minLength) errs.push([path, `Must be at least ${schema.minLength} characters`]);
    if (schema.maxLength != null && len > schema.maxLength) errs.push([path, `Must be at most ${schema.maxLength} characters`]);
    if (schema.pattern) { try { if (!new RegExp(schema.pattern, 'u').test(data)) errs.push([path, `Does not match pattern ${schema.pattern}`]); } catch { errs.push([path, `Invalid pattern ${schema.pattern}`]); } }
    if (schema.format) { const f = FORMATS.find(([n]) => n === schema.format); if (f && !f[1].test(data)) errs.push([path, `Is not a valid ${schema.format}`]); }
  }
  if (Array.isArray(data)) {
    if (schema.minItems != null && data.length < schema.minItems) errs.push([path, `Needs at least ${schema.minItems} items`]);
    if (schema.maxItems != null && data.length > schema.maxItems) errs.push([path, `Allows at most ${schema.maxItems} items`]);
    if (schema.uniqueItems && new Set(data.map(canon)).size !== data.length) errs.push([path, 'Items must be unique']);
    if (Array.isArray(schema.items)) data.forEach((x, i) => { if (i < schema.items.length) validateSchema(x, schema.items[i], errs, `${path}[${i}]`, root); else if (schema.additionalItems === false) errs.push([`${path}[${i}]`, 'Additional items not allowed']); });
    else if (schema.items !== undefined) data.forEach((x, i) => validateSchema(x, schema.items, errs, `${path}[${i}]`, root));
    if (schema.contains !== undefined && !data.some(x => { const e = []; validateSchema(x, schema.contains, e, path, root); return !e.length; })) errs.push([path, 'No item matches "contains"']);
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    for (const r of schema.required || []) if (!(r in data)) errs.push([path, `Missing required property "${r}"`]);
    const props = schema.properties || {}, pats = Object.keys(schema.patternProperties || {});
    for (const [k, v] of Object.entries(data)) {
      let matched = false;
      if (k in props) { matched = true; validateSchema(v, props[k], errs, path + pk(k), root); }
      for (const p of pats) if (new RegExp(p).test(k)) { matched = true; validateSchema(v, schema.patternProperties[p], errs, path + pk(k), root); }
      if (!matched) { if (schema.additionalProperties === false) errs.push([path + pk(k), 'Additional property not allowed']); else if (schema.additionalProperties && typeof schema.additionalProperties === 'object') validateSchema(v, schema.additionalProperties, errs, path + pk(k), root); }
    }
    const n = Object.keys(data).length;
    if (schema.minProperties != null && n < schema.minProperties) errs.push([path, `Needs at least ${schema.minProperties} properties`]);
    if (schema.maxProperties != null && n > schema.maxProperties) errs.push([path, `Allows at most ${schema.maxProperties} properties`]);
    for (const [k, deps] of Object.entries(schema.dependencies || {})) if (k in data && Array.isArray(deps)) for (const d of deps) if (!(d in data)) errs.push([path, `"${k}" requires "${d}"`]);
  }
  const sub = (s) => { const e = []; validateSchema(data, s, e, path, root); return e; };
  if (schema.allOf) schema.allOf.forEach(s => errs.push(...sub(s)));
  if (schema.anyOf && !schema.anyOf.some(s => !sub(s).length)) errs.push([path, 'Does not match any of the "anyOf" options']);
  if (schema.oneOf) { const n = schema.oneOf.filter(s => !sub(s).length).length; if (n !== 1) errs.push([path, `Must match exactly one of the "oneOf" options (matches ${n})`]); }
  if (schema.not && !sub(schema.not).length) errs.push([path, 'Must not match the "not" schema']);
  if (schema.if) { const ok = !sub(schema.if).length; const br = ok ? schema.then : schema.else; if (br) errs.push(...sub(br)); }
}

/* ---------- SQL ---------- */
const QUOTE = { mysql: (x) => '`' + x.replace(/`/g, '``') + '`', postgres: (x) => '"' + x.replace(/"/g, '""') + '"', sqlite: (x) => '"' + x.replace(/"/g, '""') + '"', mssql: (x) => '[' + x.replace(/]/g, ']]') + ']' };
const SQLTYPES = {
  mysql: { integer: 'INT', number: 'DOUBLE', boolean: 'BOOLEAN', date: 'DATE', datetime: 'DATETIME', text: n => n <= 255 ? 'VARCHAR(255)' : 'TEXT', json: 'JSON' },
  postgres: { integer: 'INTEGER', number: 'NUMERIC', boolean: 'BOOLEAN', date: 'DATE', datetime: 'TIMESTAMP', text: () => 'TEXT', json: 'JSONB' },
  sqlite: { integer: 'INTEGER', number: 'REAL', boolean: 'INTEGER', date: 'TEXT', datetime: 'TEXT', text: () => 'TEXT', json: 'TEXT' },
  mssql: { integer: 'INT', number: 'FLOAT', boolean: 'BIT', date: 'DATE', datetime: 'DATETIME2', text: n => n <= 255 ? 'NVARCHAR(255)' : n <= 4000 ? 'NVARCHAR(4000)' : 'NVARCHAR(MAX)', json: 'NVARCHAR(MAX)' },
};
function sqlGen({ table: tbl, dialect, headers, rows, create, batch, emptyNull }) {
  const q = QUOTE[dialect], T = SQLTYPES[dialect];
  const types = headers.map((_, c) => { const vals = rows.map(r => r[c]); const t = columnType(vals); return t === 'empty' ? 'text' : t; });
  const lens = headers.map((_, c) => rows.reduce((m, r) => Math.max(m, String(r[c] ?? '').length), 1));
  const lit = (v, t) => {
    if (v === null || v === undefined || (emptyNull && v === '')) return 'NULL';
    if (typeof v === 'object') return `'${JSON.stringify(v).replace(/'/g, "''")}'`;
    if (t === 'integer' || t === 'number') { const s = String(v).trim(); return isNum(s) ? s : (s === '' ? 'NULL' : `'${s.replace(/'/g, "''")}'`); }
    if (t === 'boolean') { const b = typeof v === 'boolean' ? v : /^true$/i.test(String(v)); return dialect === 'postgres' || dialect === 'mysql' ? (b ? 'TRUE' : 'FALSE') : (b ? '1' : '0'); }
    let s = String(v).replace(/'/g, "''"); if (dialect === 'mysql') s = s.replace(/\\/g, '\\\\');
    return (dialect === 'mssql' ? "N'" : "'") + s + "'";
  };
  const out = [];
  const tname = q(tbl || 'my_table');
  if (create) out.push(`CREATE TABLE ${tname} (\n${headers.map((hd, i) => `  ${q(hd)} ${typeof T[types[i]] === 'function' ? T[types[i]](lens[i]) : T[types[i]]}`).join(',\n')}\n);\n`);
  const cols = headers.map(q).join(', '), size = Math.max(1, Math.min(dialect === 'mssql' ? 1000 : 5000, batch || 1));
  for (let i = 0; i < rows.length; i += size) {
    const chunk = rows.slice(i, i + size).map(r => '(' + headers.map((_, c) => lit(r[c], types[c])).join(', ') + ')');
    out.push(`INSERT INTO ${tname} (${cols}) VALUES${size > 1 ? '\n  ' : ' '}${chunk.join(size > 1 ? ',\n  ' : '')};`);
  }
  return out.join('\n');
}
const SQL_OPTS = () => ({
  table: opt('Table name', input({ value: 'my_table' })),
  dialect: opt('Dialect', select([['mysql', 'MySQL'], ['postgres', 'PostgreSQL'], ['sqlite', 'SQLite'], ['mssql', 'SQL Server']], 'postgres')),
  batch: opt('Rows per INSERT', num(100, { min: 1, max: 5000 })),
  create: checkbox('Include CREATE TABLE', true), emptyNull: checkbox('Empty cells as NULL', true),
});

/* ======================================================================
   Mock data engine
   ====================================================================== */
const FIRST = 'Aarav Aditya Ananya Arjun Ava Benjamin Camila Charlotte Chen Daniel Diego Elena Elijah Emma Eva Fatima Gabriel Grace Hannah Hiro Isabella Ishaan Ivan James Jin Kavya Kenji Layla Liam Lucas Maria Mateo Mia Mohammed Nadia Noah Olivia Omar Priya Rahul Riya Sakura Samuel Sofia Sophie Tariq Thomas Umar Victoria William Yara Yusuf Zara Zoe'.split(' ');
const LAST = 'Adams Ahmed Alvarez Anderson Bailey Bose Brown Chen Clark Cohen Das Davis Dubois Evans Fernandez Garcia Gupta Hall Hernandez Ito Jackson Johnson Kapoor Kim Kumar Lee Lopez Martin Martinez Meyer Miller Mishra Moore Nakamura Nguyen Okafor Patel Perez Reddy Rossi Santos Sato Schmidt Sharma Singh Smith Taylor Thompson Tanaka Walker Wang White Williams Wilson Wright Yamamoto Zhang'.split(' ');
const PLACES = [['New York', 'United States'], ['San Francisco', 'United States'], ['Austin', 'United States'], ['Toronto', 'Canada'], ['Vancouver', 'Canada'], ['London', 'United Kingdom'], ['Manchester', 'United Kingdom'], ['Dublin', 'Ireland'], ['Paris', 'France'], ['Berlin', 'Germany'], ['Munich', 'Germany'], ['Madrid', 'Spain'], ['Lisbon', 'Portugal'], ['Rome', 'Italy'], ['Amsterdam', 'Netherlands'], ['Stockholm', 'Sweden'], ['Mumbai', 'India'], ['Bengaluru', 'India'], ['Delhi', 'India'], ['Pune', 'India'], ['Singapore', 'Singapore'], ['Tokyo', 'Japan'], ['Seoul', 'South Korea'], ['Sydney', 'Australia'], ['Melbourne', 'Australia'], ['Auckland', 'New Zealand'], ['Dubai', 'United Arab Emirates'], ['Cape Town', 'South Africa'], ['Nairobi', 'Kenya'], ['Lagos', 'Nigeria'], ['São Paulo', 'Brazil'], ['Mexico City', 'Mexico'], ['Buenos Aires', 'Argentina'], ['Santiago', 'Chile']];
const COMPANY_A = 'Acme Blue Bright Cedar Delta Echo Falcon Globe Harbor Iron Juniper Keystone Lumen Maple Nova Orbit Pioneer Quartz River Summit Titan Union Vertex Willow Zenith'.split(' ');
const COMPANY_B = 'Labs Systems Works Group Partners Industries Solutions Dynamics Networks Logistics Holdings Studio Foods Energy Health Analytics Robotics'.split(' ');
const JOBS = 'Software Engineer,Product Manager,Designer,Data Analyst,Accountant,Marketing Lead,Sales Executive,Operations Manager,Customer Success Manager,HR Partner,DevOps Engineer,QA Engineer,Research Scientist,Support Specialist,Finance Controller,Content Writer,Project Manager,Consultant'.split(',');
const STREETS = 'Main,Oak,Maple,Cedar,Park,Lake,Hill,Sunset,Elm,Church,Station,High,Market,River,Garden,Mill'.split(',');
const STREET_T = 'St,Ave,Rd,Blvd,Lane,Way,Drive'.split(',');
const PRODUCTS = 'Wireless Mouse,Mechanical Keyboard,USB-C Hub,Laptop Stand,Desk Lamp,Noise-Cancelling Headphones,Webcam,Monitor Arm,Notebook,Water Bottle,Backpack,Standing Desk,Phone Charger,Bluetooth Speaker,Fitness Tracker,Coffee Grinder'.split(',');
const WORDS = 'alpha beta gamma delta orbit signal river stone cloud ember harbor lattice meadow nimbus prism quartz ripple summit tundra velvet willow zephyr canvas drift'.split(' ');
const DOMAINS = ['example.com', 'example.org', 'mail.test', 'demo.dev', 'sample.net'];
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const pad2 = (n) => String(n).padStart(2, '0');
const MOCK_TYPES = {
  id: { label: 'Row number', sql: 'integer', ts: 'number', gen: (r, i, p, c) => i + 1 },
  uuid: { label: 'UUID', sql: 'text', ts: 'string', gen: (r) => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => { const v = Math.floor(r() * 16); return (ch === 'x' ? v : (v & 3) | 8).toString(16); }) },
  firstName: { label: 'First name', sql: 'text', ts: 'string', gen: (r, i, p, c) => c.first },
  lastName: { label: 'Last name', sql: 'text', ts: 'string', gen: (r, i, p, c) => c.last },
  fullName: { label: 'Full name', sql: 'text', ts: 'string', gen: (r, i, p, c) => c.first + ' ' + c.last },
  email: { label: 'Email', sql: 'text', ts: 'string', gen: (r, i, p, c) => `${c.first}.${c.last}${c.n}`.toLowerCase().normalize('NFD').replace(/[^a-z0-9.]/g, '') + '@' + c.domain },
  username: { label: 'Username', sql: 'text', ts: 'string', gen: (r, i, p, c) => `${c.first[0]}${c.last}${c.n}`.toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '') },
  phone: { label: 'Phone', sql: 'text', ts: 'string', gen: (r) => `+1-${200 + Math.floor(r() * 799)}-555-${String(Math.floor(r() * 10000)).padStart(4, '0')}` },
  city: { label: 'City', sql: 'text', ts: 'string', gen: (r, i, p, c) => c.place[0] },
  country: { label: 'Country', sql: 'text', ts: 'string', gen: (r, i, p, c) => c.place[1] },
  address: { label: 'Street address', sql: 'text', ts: 'string', gen: (r) => `${1 + Math.floor(r() * 9899)} ${STREETS[Math.floor(r() * STREETS.length)]} ${STREET_T[Math.floor(r() * STREET_T.length)]}` },
  zip: { label: 'Postal code', sql: 'text', ts: 'string', gen: (r) => String(10000 + Math.floor(r() * 89999)) },
  company: { label: 'Company', sql: 'text', ts: 'string', gen: (r) => COMPANY_A[Math.floor(r() * COMPANY_A.length)] + ' ' + COMPANY_B[Math.floor(r() * COMPANY_B.length)] },
  job: { label: 'Job title', sql: 'text', ts: 'string', gen: (r) => JOBS[Math.floor(r() * JOBS.length)] },
  product: { label: 'Product name', sql: 'text', ts: 'string', gen: (r) => PRODUCTS[Math.floor(r() * PRODUCTS.length)] },
  int: { label: 'Integer', hint: 'min-max, e.g. 1-100', sql: 'integer', ts: 'number', gen: (r, i, p) => { const [a, b] = rangeOf(p, 1, 100); return Math.floor(a + r() * (b - a + 1)); } },
  float: { label: 'Decimal', hint: 'min-max, e.g. 0-1000', sql: 'number', ts: 'number', gen: (r, i, p) => { const [a, b] = rangeOf(p, 0, 1000); return Math.round((a + r() * (b - a)) * 100) / 100; } },
  price: { label: 'Price', hint: 'min-max, e.g. 5-500', sql: 'number', ts: 'number', gen: (r, i, p) => { const [a, b] = rangeOf(p, 5, 500); return Math.round((a + r() * (b - a)) * 100) / 100; } },
  boolean: { label: 'Boolean', sql: 'boolean', ts: 'boolean', gen: (r) => r() < 0.5 },
  date: { label: 'Date', hint: 'start..end, e.g. 2023-01-01..2025-12-31', sql: 'date', ts: 'string', gen: (r, i, p) => dateIn(r, p).toISOString().slice(0, 10) },
  datetime: { label: 'Date & time', hint: 'start..end', sql: 'datetime', ts: 'string', gen: (r, i, p) => dateIn(r, p).toISOString() },
  choice: { label: 'Choice from list', hint: 'a, b, c', sql: 'text', ts: 'string', gen: (r, i, p) => { const l = String(p || 'active,pending,closed').split(',').map(x => x.trim()).filter(Boolean); return l[Math.floor(r() * l.length)]; } },
  color: { label: 'Colour (hex)', sql: 'text', ts: 'string', gen: (r) => '#' + Math.floor(r() * 0xffffff).toString(16).padStart(6, '0') },
  ipv4: { label: 'IPv4 address', sql: 'text', ts: 'string', gen: (r) => [1 + Math.floor(r() * 254), Math.floor(r() * 256), Math.floor(r() * 256), 1 + Math.floor(r() * 254)].join('.') },
  url: { label: 'URL', sql: 'text', ts: 'string', gen: (r) => `https://${WORDS[Math.floor(r() * WORDS.length)]}.${DOMAINS[Math.floor(r() * DOMAINS.length)]}/${WORDS[Math.floor(r() * WORDS.length)]}` },
  word: { label: 'Word', sql: 'text', ts: 'string', gen: (r) => WORDS[Math.floor(r() * WORDS.length)] },
  sentence: { label: 'Sentence', sql: 'text', ts: 'string', gen: (r) => { const n = 5 + Math.floor(r() * 7); const w = Array.from({ length: n }, () => WORDS[Math.floor(r() * WORDS.length)]); return w[0][0].toUpperCase() + w[0].slice(1) + ' ' + w.slice(1).join(' ') + '.'; } },
  empty: { label: 'Empty / null', sql: 'text', ts: 'null', gen: () => null },
};
function rangeOf(p, a, b) { const m = String(p || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*(?:-|\.\.|to|,)\s*(-?\d+(?:\.\d+)?)\s*$/); return m ? [Math.min(+m[1], +m[2]), Math.max(+m[1], +m[2])] : [a, b]; }
function dateIn(r, p) {
  const m = String(p || '').split(/\.\.|\s+to\s+/); let a = Date.parse(m[0] || '2023-01-01'), b = Date.parse(m[1] || '2025-12-31');
  if (isNaN(a)) a = Date.parse('2023-01-01'); if (isNaN(b)) b = Date.parse('2025-12-31'); if (b < a) [a, b] = [b, a];
  return new Date(a + r() * (b - a));
}
function mockRows(fields, count, seed) {
  const r = mulberry32(seed), rows = [];
  for (let i = 0; i < count; i++) {
    const ctx = { first: FIRST[Math.floor(r() * FIRST.length)], last: LAST[Math.floor(r() * LAST.length)], n: Math.floor(r() * 90) + 10, place: PLACES[Math.floor(r() * PLACES.length)], domain: DOMAINS[Math.floor(r() * DOMAINS.length)] };
    rows.push(fields.map(f => (MOCK_TYPES[f.type] || MOCK_TYPES.word).gen(r, i, f.param, ctx)));
  }
  return rows;
}
const MOCK_PRESETS = {
  Users: [['id', 'id'], ['first_name', 'firstName'], ['last_name', 'lastName'], ['email', 'email'], ['phone', 'phone'], ['city', 'city'], ['country', 'country'], ['signed_up', 'date', '2022-01-01..2025-12-31'], ['active', 'boolean']],
  Orders: [['order_id', 'uuid'], ['customer', 'fullName'], ['product', 'product'], ['quantity', 'int', '1-5'], ['unit_price', 'price', '5-300'], ['status', 'choice', 'pending, shipped, delivered, returned'], ['ordered_at', 'datetime', '2025-01-01..2025-12-31']],
  Employees: [['id', 'id'], ['name', 'fullName'], ['email', 'email'], ['title', 'job'], ['company', 'company'], ['salary', 'int', '40000-180000'], ['hired', 'date', '2015-01-01..2025-06-30']],
  Products: [['sku', 'uuid'], ['name', 'product'], ['price', 'price', '5-900'], ['in_stock', 'boolean'], ['rating', 'float', '1-5'], ['colour', 'color']],
  Web_logs: [['ts', 'datetime', '2025-06-01..2025-06-30'], ['ip', 'ipv4'], ['url', 'url'], ['status', 'choice', '200, 200, 200, 301, 404, 500'], ['bytes', 'int', '200-90000']],
};
function mockTool(root, { formats, def, lockedFormat }) {
  let fields = MOCK_PRESETS.Users.map(([name, type, param = '']) => ({ name, type, param }));
  const count = num(25, { min: 1, max: 20000 }), seed = input({ type: 'text', placeholder: 'random' });
  const fmt_ = select(formats, def), tbl = input({ value: 'my_table' });
  const delim = select(DELIMS, ','), hdr = checkbox('Header row', true), qAll = checkbox('Quote every field', false), create = checkbox('Include CREATE TABLE', true);
  const dialect = select([['mysql', 'MySQL'], ['postgres', 'PostgreSQL'], ['sqlite', 'SQLite'], ['mssql', 'SQL Server']], 'postgres');
  const preset = select([['', 'Load a preset…'], ...Object.keys(MOCK_PRESETS).map(k => [k, k.replace('_', ' ')])], '');
  const list = h('div', { style: { display: 'grid', gap: '8px' } });
  const res = outArea({ rows: 16, label: 'Generated data', filename: () => 'mock-data.' + fileExt() });
  const err = errorBox(), info = h('p', { class: 'note' });
  const typeOpts = Object.entries(MOCK_TYPES).map(([k, v]) => [k, v.label]);
  const renderFields = () => {
    clear(list).append(...fields.map((f, idx) => {
      const nm = input({ value: f.name, placeholder: 'field name', onInput: () => { f.name = nm.value; go(); } });
      const ty = select(typeOpts, f.type, () => { f.type = ty.value; pr.placeholder = MOCK_TYPES[f.type].hint || '(no options)'; pr.disabled = !MOCK_TYPES[f.type].hint; go(); });
      const pr = input({ value: f.param || '', placeholder: MOCK_TYPES[f.type]?.hint || '(no options)', onInput: () => { f.param = pr.value; go(); } }); pr.disabled = !MOCK_TYPES[f.type]?.hint;
      return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(120px,1.2fr) minmax(130px,1fr) minmax(140px,1.4fr) auto', gap: '8px', alignItems: 'center' } }, nm, ty, pr, button('✕', () => { fields.splice(idx, 1); renderFields(); go(); }));
    }));
  };
  const gen = () => {
    err.textContent = '';
    try {
      const n = Math.max(1, Math.min(20000, Math.floor(+count.value) || 1)); const fs = fields.filter(f => f.name.trim());
      if (!fs.length) throw new Error('Add at least one field');
      const names = uniqHeaders(fs.map(f => f.name.trim()));
      const s = seed.value.trim() === '' ? Math.floor(Math.random() * 2 ** 31) : (isNaN(+seed.value) ? [...seed.value].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) : +seed.value);
      const rows = mockRows(fs, n, s); let text = '';
      const f = fmt_.value;
      if (f === 'json') text = JSON.stringify(rows.map(r => Object.fromEntries(names.map((k, i) => [k, r[i]]))), null, 2);
      else if (f === 'ndjson') text = rows.map(r => JSON.stringify(Object.fromEntries(names.map((k, i) => [k, r[i]])))).join('\n');
      else if (f === 'csv') text = csvFallback(hdr.checked ? names : null, rows, delim.value, qAll.checked);
      else if (f === 'sql') text = sqlGen({ table: tbl.value, dialect: dialect.value, headers: names, rows, create: create.checked, batch: 100, emptyNull: false });
      else if (f === 'ts') {
        const nm = pascal(tbl.value) || 'Row';
        text = `export interface ${nm} {\n${fs.map((x, i) => `  ${/^[A-Za-z_$][\w$]*$/.test(names[i]) ? names[i] : JSON.stringify(names[i])}: ${MOCK_TYPES[x.type].ts};`).join('\n')}\n}\n\nexport const data: ${nm}[] = ${JSON.stringify(rows.map(r => Object.fromEntries(names.map((k, i) => [k, r[i]]))), null, 2)};\n`;
      }
      res.set(text); info.textContent = `${n.toLocaleString()} rows · ${fs.length} fields · ${(text.length / 1024).toFixed(1)} KB`;
    } catch (e) { err.textContent = e.message || String(e); }
  };
  const csvFallback = (hs, rows, d, qa) => [...(hs ? [hs.map(x => qa ? `"${x}"` : csvQuote(x, d)).join(d)] : []), ...rows.map(r => r.map(v => qa ? `"${String(v ?? '').replace(/"/g, '""')}"` : csvQuote(v, d)).join(d))].join('\n');
  const go = debounce(gen, 250);
  preset.addEventListener('change', () => { if (preset.value) { fields = MOCK_PRESETS[preset.value].map(([name, type, param = '']) => ({ name, type, param })); tbl.value = preset.value.toLowerCase(); renderFields(); gen(); } });
  [count, seed, tbl, delim, dialect].forEach(c => c.addEventListener('input', go)); [fmt_, delim, dialect, hdr, qAll, create].forEach(c => c.addEventListener('change', gen));
  const fileExt = () => ({ json: 'json', ndjson: 'ndjson', csv: delim.value === '\t' ? 'tsv' : 'csv', sql: 'sql', ts: 'ts' })[fmt_.value];
  const show = () => { const f = fmt_.value; [delimF, hdr, qAll].forEach(e => e.classList.toggle('hidden', f !== 'csv')); [tblF, dialectF, create].forEach(e => e.classList.toggle('hidden', f !== 'sql' && !(f === 'ts' && e === tblF))); };
  const delimF = field('Delimiter', delim), tblF = field('Table / type name', tbl), dialectF = field('Dialect', dialect);
  fmt_.addEventListener('change', show);
  root.append(
    panel(row(field('Rows', count), field('Format', fmt_), field('Seed (optional, repeatable)', seed), field('Preset', preset)), h('div', { style: { height: '10px' } }), row(delimF, hdr, qAll, tblF, dialectF, create)),
    panel(h('div', { class: 'note', style: { marginBottom: '8px' } }, 'Fields'), list, h('div', { style: { marginTop: '10px' } }, actions(button('Add field', () => { fields.push({ name: 'field_' + (fields.length + 1), type: 'word', param: '' }); renderFields(); gen(); }), button('Regenerate', gen, 'primary')))),
    err, info, res.el);
  renderFields(); gen(); show();
}

/* ======================================================================
   Shared tool factories
   ====================================================================== */
function jsonText(root, { fn, options = {}, sample, inputLabel = 'JSON', outputLabel = 'Result', info, live = true }) {
  const note_ = h('p', { class: 'note' });
  const t = textTool(root, { sample, options, inputLabel, outputLabel, live, placeholder: 'Paste JSON here…', fn: (text, o) => { const r = fn(text, o, note_); return r; } });
  root.append(note_);
  return t;
}
const JSON_SAMPLE = '{"store":{"name":"Corner Books","open":true,"book":[{"title":"Sayings of the Century","author":"Nigel Rees","price":8.95,"tags":["quotes"]},{"title":"Sword of Honour","author":"Evelyn Waugh","price":12.99,"tags":["war","novel"]},{"title":"Moby Dick","author":"Herman Melville","isbn":"0-553-21311-3","price":8.99,"tags":[]}],"address":{"city":"Leeds","zip":"LS1"}}}';
const CSV_SAMPLE = 'id,name,city,age,score,joined,active\n1,Ada Lovelace,London,36,91.5,2021-03-04,true\n2,Alan Turing,Manchester,41,88,2020-11-19,true\n3,Grace Hopper,New York,45,95.25,2019-07-01,false\n4,Katherine Johnson,Hampton,52,,2022-01-15,true\n5,Linus Torvalds,Portland,33,79.5,2021-09-30,true\n1,Ada Lovelace,London,36,91.5,2021-03-04,true\n';

function csvConvert(root, { from, to, sample, fromLabel, toLabel, quoteOpt = true, literalQuotes = false, chooseFrom = false, chooseTo = false }) {
  const o = {};
  if (chooseFrom) o.from = opt('From', select([['', 'Auto-detect'], ...DELIMS], from));
  if (chooseTo) o.to = opt('To', select(DELIMS, to));
  o.qa = opt('Quote', checkbox('Quote every field', false));
  o.crlf = opt('Line end', checkbox('Windows line endings (CRLF)', false));
  o.trim = opt('Trim', checkbox('Trim spaces around cells', false));
  if (literalQuotes) o.lit = opt('Quotes', checkbox('Treat " as a normal character when reading', false));
  textTool(root, {
    sample, options: o, placeholder: 'Paste data here…', inputLabel: fromLabel, outputLabel: toLabel,
    fn: async (t, v) => {
      const P = await papa(); PAPA = P;
      const fd = chooseFrom ? v.from : from, td = chooseTo ? v.to : to;
      const r = P.parse(t.replace(/^\uFEFF/, ''), { delimiter: fd, skipEmptyLines: 'greedy', ...(v.lit ? { quoteChar: '\u0001' } : {}) });
      let data = r.data; if (v.trim) data = data.map(x => x.map(c => c.trim()));
      return P.unparse(data, { delimiter: td, newline: v.crlf ? '\r\n' : '\n', quotes: !!v.qa });
    },
  });
}

/* ======================================================================
   Tools
   ====================================================================== */
export default {
  /* ---------------- CSV Studio ---------------- */
  'csv-studio'(root) {
    const CE = (() => { const d = document.createElement('div'); d.contentEditable = 'plaintext-only'; return d.contentEditable === 'plaintext-only' ? 'plaintext-only' : 'true'; })();
    let headers = [], rows = [], sortCol = -1, sortDir = 1, query = '', fcol = '', page = 0; const PAGE = 100; const hist = [];
    const info = h('p', { class: 'note' }), host = h('div'), err = errorBox();
    const ta = textarea({ value: CSV_SAMPLE, rows: 6, placeholder: 'Paste CSV here' });
    const dsel = select([['', 'Auto-detect'], ...DELIMS], ''), hdr = checkbox('First row is a header', true);
    const q = input({ placeholder: 'Filter rows… (contains)' }), fsel = select([['', 'All columns']], '');
    const expView = checkbox('Export current view (sorted / filtered)', false);
    const snapshot = () => { if (rows.length * Math.max(1, headers.length) > 300000) return; hist.push(JSON.stringify([headers, rows])); if (hist.length > 25) hist.shift(); };
    const refreshFsel = () => { const prev = fsel.value; fsel.replaceChildren(h('option', { value: '' }, 'All columns'), ...headers.map((x, i) => h('option', { value: i }, x))); fsel.value = +prev < headers.length ? prev : ''; fcol = fsel.value; };
    const view = () => {
      let idx = rows.map((_, i) => i); const ql = query.toLowerCase();
      if (ql) idx = idx.filter(i => (fcol === '' ? rows[i] : [rows[i][+fcol]]).some(c => String(c ?? '').toLowerCase().includes(ql)));
      if (sortCol >= 0) idx.sort((a, b) => { const x = rows[a][sortCol], y = rows[b][sortCol]; const nx = isNum(String(x).trim()), ny = isNum(String(y).trim()); const c = nx && ny ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' }); return c * sortDir; });
      return idx;
    };
    const render = () => {
      const idx = view(), pages = Math.max(1, Math.ceil(idx.length / PAGE)); page = Math.min(page, pages - 1);
      const slice = idx.slice(page * PAGE, page * PAGE + PAGE);
      const small = { padding: '2px 7px', minHeight: 0, fontSize: '12px' };
      const thead = h('tr', {}, h('th', { style: { width: '56px' } }, '#'), ...headers.map((x, c) => h('th', { style: { whiteSpace: 'nowrap' } },
        h('button', { class: 'btn', style: small, title: 'Sort', onclick: () => { if (sortCol === c) sortDir = -sortDir; else { sortCol = c; sortDir = 1; } render(); } }, sortCol === c ? (sortDir > 0 ? '▲' : '▼') : '↕'), ' ',
        h('span', { contentEditable: CE, spellcheck: false, style: { outline: 'none', padding: '0 4px', minWidth: '40px', display: 'inline-block' }, onfocus: snapshot, oninput: (e) => { headers[c] = e.target.textContent; }, onblur: refreshFsel, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } }, x), ' ',
        h('button', { class: 'btn', style: small, title: 'Delete column', onclick: () => { snapshot(); headers.splice(c, 1); rows.forEach(r => r.splice(c, 1)); if (sortCol === c) sortCol = -1; else if (sortCol > c) sortCol--; refreshFsel(); render(); } }, '✕'))));
      const tbody = slice.map(i => h('tr', {}, h('td', { style: { whiteSpace: 'nowrap' } }, h('button', { class: 'btn', style: small, title: 'Delete row', onclick: () => { snapshot(); rows.splice(i, 1); render(); } }, '✕'), ' ', String(i + 1)),
        ...headers.map((_, c) => h('td', { contentEditable: CE, spellcheck: false, style: { outline: 'none', minWidth: '60px' }, onfocus: snapshot, oninput: (e) => { rows[i][c] = e.target.textContent; }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } }, rows[i][c]))));
      const nav = h('div', { class: 'row', style: { alignItems: 'center', gap: '10px' } }, button('◀', () => { page = Math.max(0, page - 1); render(); }), h('span', { class: 'note' }, `Page ${page + 1} of ${pages}`), button('▶', () => { page = Math.min(pages - 1, page + 1); render(); }));
      clear(host).append(h('div', { class: 'table-wrap', style: { maxHeight: '560px' } }, h('table', { class: 'kv' }, h('thead', {}, thead), h('tbody', {}, tbody))), pages > 1 ? nav : '');
      info.textContent = `${rows.length.toLocaleString()} rows × ${headers.length} columns` + (idx.length !== rows.length ? ` · ${idx.length.toLocaleString()} match the filter` : '') + ' · click any cell to edit';
    };
    const load = async () => {
      err.textContent = '';
      try {
        const P = await papa(); const r = P.parse(ta.value.replace(/^\uFEFF/, ''), { delimiter: dsel.value, skipEmptyLines: 'greedy' });
        const all = r.data, w = all.reduce((m, x) => Math.max(m, x.length), 0); if (!all.length) throw new Error('No data to load');
        snapshot();
        headers = Array.from({ length: w }, (_, i) => hdr.checked ? (String(all[0][i] ?? '').trim() || `Column ${i + 1}`) : `Column ${i + 1}`);
        rows = all.slice(hdr.checked ? 1 : 0).map(x => Array.from({ length: w }, (_, i) => x[i] ?? ''));
        sortCol = -1; page = 0; refreshFsel(); render();
      } catch (e) { err.textContent = e.message; }
    };
    const exportRows = () => { const idx = expView.checked ? view() : rows.map((_, i) => i); return idx.map(i => rows[i]); };
    const need = async () => { await papa(); };
    q.addEventListener('input', debounce(() => { query = q.value; page = 0; render(); }, 150)); fsel.addEventListener('change', () => { fcol = fsel.value; page = 0; render(); });
    root.append(
      fileDrop({ accept: '.csv,.tsv,.txt,text/csv', label: 'Drop a CSV or TSV file here, or click to browse', onFiles: async ([f]) => { ta.value = await readText(f); load(); } }),
      panel(field('CSV data (paste, then Load)', ta), h('div', { style: { height: '10px' } }, ''), row(field('Delimiter', dsel), hdr), h('div', { style: { marginTop: '10px' } }, actions(button('Load', load, 'primary')))),
      err,
      panel(row(field('Filter', q), field('In column', fsel)), h('div', { style: { height: '10px' } }),
        actions(
          button('Add row', () => { snapshot(); rows.push(headers.map(() => '')); query = ''; q.value = ''; page = 1e9; render(); }),
          button('Add column', () => { snapshot(); headers.push('Column ' + (headers.length + 1)); rows.forEach(r => r.push('')); refreshFsel(); render(); }),
          button('Remove duplicate rows', () => { snapshot(); const s = new Set(); const before = rows.length; rows = rows.filter(r => { const k = JSON.stringify(r); return s.has(k) ? false : (s.add(k), true); }); render(); info.textContent = `Removed ${before - rows.length} duplicate rows`; }),
          button('Undo', () => { const p = hist.pop(); if (p) { [headers, rows] = JSON.parse(p); sortCol = -1; refreshFsel(); render(); } }),
          h('span', { style: { flex: 1 } }),
          expView,
          button('Copy CSV', async () => { await need(); copy(toCSV(headers, exportRows())); }),
          button('Download JSON', () => { const ex = exportRows(); download(JSON.stringify(ex.map(r => Object.fromEntries(uniqHeaders(headers).map((k, i) => [k, r[i]]))), null, 2), 'data.json', 'application/json'); }),
          button('Download CSV', async () => { await need(); download(toCSV(headers, exportRows()), 'data.csv', 'text/csv'); }, 'primary'))),
      info, host);
    load();
  },

  /* ---------------- JSON Studio ---------------- */
  'json-studio'(root) {
    const ta = textarea({ value: JSON.stringify(JSON.parse(JSON_SAMPLE), null, 2), rows: 18, style: { minHeight: '320px' } });
    const ind = select([['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab']], '2'), status = h('p', { class: 'note' }), errBox = h('pre', { class: 'out hidden' });
    let current, valid = false;
    const views = { tree: h('div'), query: h('div'), csv: h('div'), yaml: h('div') }; let active = 'tree';
    const treeBox = h('div'), qIn = input({ value: '$.store.book[*].title', placeholder: '$.store.book[?(@.price < 10)].title' }), qOut = h('div');
    const csvHost = h('div'), yamlOut = outArea({ rows: 14, filename: 'data.yaml', label: 'YAML' });
    const treeBtns = actions(button('Expand all', () => treeBox.firstChild?.expandAll?.()), button('Collapse all', () => treeBox.firstChild?.collapseAll?.()));
    views.tree.append(treeBtns, treeBox);
    views.query.append(field('JSONPath', qIn, 'Supports $, .key, ..key, [n], [-1], [a:b], [*], [\'k\'], [?(@.price < 10 && @.tags)]'), qOut);
    views.csv.append(csvHost); views.yaml.append(yamlOut.el);
    const queryRun = () => {
      if (!valid) { clear(qOut).append(note('Fix the JSON first.')); return; }
      try {
        const res = jpQuery(current, qIn.value);
        clear(qOut).append(h('p', { class: 'note' }, `${res.length} match${res.length === 1 ? '' : 'es'}`), h('pre', { class: 'out' }, res.map(r => `${r.p}  =  ${JSON.stringify(r.v)}`).join('\n') || '(no matches)'),
          actions(copyBtn(() => JSON.stringify(res.map(r => r.v), null, 2), 'Copy values as JSON')));
      } catch (e) { clear(qOut).append(h('p', { class: 'error' }, e.message)); }
    };
    qIn.addEventListener('input', queryRun);
    const refresh = async () => { try { await refresh_(); } catch (e) { status.textContent = '✗ ' + (e.message || e); } };
    const refresh_ = async () => {
      if (!valid) { clear(treeBox).append(note('Fix the JSON to see this view.')); clear(csvHost).append(note('Fix the JSON to see this view.')); yamlOut.set(''); queryRun(); return; }
      if (active === 'tree') clear(treeBox).append(treeView(current, { open: 2 }));
      else if (active === 'query') queryRun();
      else if (active === 'csv') {
        await papa(); const { headers, body } = jsonToRows(current);
        clear(csvHost).append(h('div', { style: { marginBottom: '10px' } }, actions(copyBtn(() => toCSV(headers, body), 'Copy CSV'), button('Download CSV', () => download(toCSV(headers, body), 'data.csv', 'text/csv'), 'primary'))), showTable(headers, body.map(r => r.map(String))));
      } else if (active === 'yaml') { try { const Y = await lib.yaml(); const dump = Y.dump || Y.default.dump; yamlOut.set(dump(current, { indent: 2, lineWidth: 100 })); } catch (e) { yamlOut.set('Error: ' + e.message); } }
    };
    const check = () => {
      const text = ta.value; errBox.classList.add('hidden');
      if (!text.trim()) { valid = false; status.textContent = 'Paste or type JSON above'; refresh(); return; }
      try {
        current = JSON.parse(text); valid = true;
        const t = Array.isArray(current) ? `array of ${current.length}` : current && typeof current === 'object' ? `object with ${Object.keys(current).length} keys` : typeof current;
        status.textContent = `✓ Valid JSON · ${t} · depth ${depthOf(current)} · ${countNodes(current).toLocaleString()} nodes · ${new Blob([text]).size.toLocaleString()} bytes`;
      } catch (e) {
        valid = false; const i = jsonErrorInfo(text, e);
        status.textContent = `✗ Invalid JSON: ${i.message}` + (i.line != null ? ` (line ${i.line}, column ${i.col})` : '');
        if (i.snippet) { errBox.textContent = i.snippet; errBox.classList.remove('hidden'); }
      }
      refresh();
    };
    const apply = (fn) => () => { try { const v = parseJSON(ta.value); ta.value = fn(v); check(); } catch (e) { status.textContent = '✗ ' + e.message; } };
    const tabs = h('div', { class: 'actions' });
    const tabBtns = {};
    for (const [k, label] of [['tree', 'Tree'], ['query', 'JSONPath query'], ['csv', 'Convert to CSV'], ['yaml', 'Convert to YAML']]) {
      tabBtns[k] = button(label, () => { active = k; for (const [kk, b] of Object.entries(tabBtns)) b.classList.toggle('primary', kk === k); for (const [kk, v] of Object.entries(views)) v.classList.toggle('hidden', kk !== k); refresh(); }, k === active ? 'primary' : '');
      tabs.append(tabBtns[k]);
    }
    for (const [k, v] of Object.entries(views)) v.classList.toggle('hidden', k !== active);
    ta.addEventListener('input', debounce(check, 250));
    root.append(
      panel(field('JSON', ta), h('div', { style: { marginTop: '10px' } }, actions(field('Indent', ind),
        button('Format', apply(v => JSON.stringify(v, null, indentOf(ind.value))), 'primary'), button('Minify', apply(v => JSON.stringify(v))),
        button('Sort keys', apply(v => JSON.stringify(sortKeysDeep(v), null, indentOf(ind.value)))), button('Fix common errors', () => { ta.value = lenientFix(ta.value); check(); }), copyBtn(() => ta.value, 'Copy'),
        button('Download', () => download(ta.value, 'data.json', 'application/json'))))),
      status, errBox, panel(tabs, h('div', { style: { height: '12px' } }), ...Object.values(views)));
    check();
  },

  'json-formatter'(root) {
    const o = { indent: opt('Indent', select([['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab'], ['min', 'Minified']], '2')), sort: opt('Sort', checkbox('Sort keys', false)), ascii: opt('ASCII', checkbox('Escape non-ASCII as \\uXXXX', false)) };
    jsonText(root, { sample: JSON_SAMPLE, options: o, outputLabel: 'Formatted',
      fn: (t, v) => { let d = parseJSON(t); if (v.sort) d = sortKeysDeep(d); let s = v.indent === 'min' ? JSON.stringify(d) : JSON.stringify(d, null, indentOf(v.indent)); return v.ascii ? escapeNonAscii(s) : s; } });
  },

  'json-minifier'(root) {
    jsonText(root, { sample: JSON.stringify(JSON.parse(JSON_SAMPLE), null, 2), outputLabel: 'Minified',
      fn: (t, o, n) => { const d = parseJSON(t), s = JSON.stringify(d); const a = new Blob([t]).size, b = new Blob([s]).size; n.textContent = `${a.toLocaleString()} bytes → ${b.toLocaleString()} bytes · saved ${(a - b).toLocaleString()} bytes (${a ? ((a - b) / a * 100).toFixed(1) : 0}%)`; return s; } });
  },

  'json-validator'(root) {
    const ta = textarea({ value: '{\n  "name": "Ada",\n  "tags": ["math", "code",],\n  "active": true\n}', rows: 14 });
    const banner = h('div', { class: 'panel' }), snippet = h('pre', { class: 'out hidden' }), fix = actions();
    const run = () => {
      const t = ta.value; snippet.classList.add('hidden'); clear(fix);
      if (!t.trim()) { banner.textContent = 'Paste JSON to validate it.'; return; }
      try {
        const d = JSON.parse(t); clear(banner).append(h('b', { style: { color: 'var(--ok)' } }, '✓ Valid JSON'), h('span', { class: 'note' }, ` · ${Array.isArray(d) ? `array of ${d.length}` : d && typeof d === 'object' ? `object with ${Object.keys(d).length} keys` : typeof d} · ${new Blob([t]).size.toLocaleString()} bytes`));
      } catch (e) {
        const i = jsonErrorInfo(t, e);
        clear(banner).append(h('b', { style: { color: 'var(--danger)' } }, '✗ Invalid JSON'), h('div', {}, i.message), i.line != null ? h('div', { class: 'note' }, `Line ${i.line}, column ${i.col}`) : '');
        if (i.snippet) { snippet.textContent = `line ${i.line}:\n${i.snippet}`; snippet.classList.remove('hidden'); }
        const fixed = lenientFix(t); let ok = false; try { JSON.parse(fixed); ok = true; } catch { }
        if (ok) fix.append(h('span', { class: 'note' }, 'This looks fixable (trailing commas, comments, quotes or unquoted keys).'), button('Apply fix', () => { ta.value = fixed; run(); }, 'primary'));
      }
    };
    ta.addEventListener('input', debounce(run, 150));
    root.append(fileDrop({ accept: '.json,application/json,.txt', label: 'Drop a .json file here (optional)', onFiles: async ([f]) => { ta.value = await readText(f); run(); } }), field('JSON', ta), banner, snippet, fix);
    run();
  },

  'json-viewer'(root) {
    const ta = textarea({ value: JSON.stringify(JSON.parse(JSON_SAMPLE), null, 2), rows: 8 }), host = h('div'), err = errorBox(), depth = num(2, { min: 0, max: 20 });
    const q = input({ placeholder: 'Search keys and values…' }), info = h('p', { class: 'note' });
    let data, view;
    const draw = () => { err.textContent = ''; try { data = parseJSON(ta.value); view = treeView(data, { open: +depth.value || 0 }); clear(host).append(view); info.textContent = `${countNodes(data).toLocaleString()} nodes · click a key to copy its JSONPath`; } catch (e) { err.textContent = e.message; clear(host); } };
    const search = () => {
      const s = q.value.trim().toLowerCase(); if (!view) return; if (!s) { draw(); return; }
      const hits = []; const walk = (v, p) => { if (v && typeof v === 'object') { for (const [k, x] of Object.entries(v)) { const np = Array.isArray(v) ? `${p}[${k}]` : p + pk(k); if (String(k).toLowerCase().includes(s) && !Array.isArray(v)) hits.push([np, x]); walk(x, np); } } else if (String(v).toLowerCase().includes(s)) hits.push([p, v]); };
      walk(data, '$');
      clear(host).append(h('p', { class: 'note' }, `${hits.length} match${hits.length === 1 ? '' : 'es'}${hits.length > 200 ? ' (first 200 shown)' : ''}`), table(['Path', 'Value'], hits.slice(0, 200).map(([p, v]) => [p, typeof v === 'object' ? JSON.stringify(v).slice(0, 200) : String(v)])));
    };
    ta.addEventListener('input', debounce(draw, 250)); depth.addEventListener('input', draw); q.addEventListener('input', debounce(search, 200));
    root.append(fileDrop({ accept: '.json,application/json,.txt', label: 'Drop a .json file here, or paste below', onFiles: async ([f]) => { ta.value = await readText(f); draw(); } }), field('JSON', ta), err,
      panel(row(field('Open levels', depth), field('Search', q)), h('div', { style: { marginTop: '10px' } }, actions(button('Expand all', () => view?.expandAll()), button('Collapse all', () => view?.collapseAll()), button('Reset view', draw)))), info, host);
    draw();
  },

  'json-path'(root) {
    const ta = textarea({ value: JSON.stringify(JSON.parse(JSON_SAMPLE), null, 2), rows: 14 }), p = input({ value: '$.store.book[?(@.price < 10)].title' }), res = h('div'), err = errorBox();
    const run = () => {
      err.textContent = '';
      try {
        const d = parseJSON(ta.value), r = jpQuery(d, p.value);
        clear(res).append(h('p', { class: 'note' }, `${r.length} match${r.length === 1 ? '' : 'es'}`), h('pre', { class: 'out' }, r.length ? JSON.stringify(r.map(x => x.v), null, 2) : '(no matches)'),
          r.length ? table(['Path', 'Value'], r.slice(0, 200).map(x => [x.p, typeof x.v === 'object' ? JSON.stringify(x.v) : String(x.v)])) : '', actions(copyBtn(() => JSON.stringify(r.map(x => x.v), null, 2), 'Copy values')));
      } catch (e) { err.textContent = e.message; clear(res); }
    };
    const examples = [['$.store.name', 'a key'], ['$.store.book[*].title', 'all titles'], ['$..price', 'every price (recursive)'], ['$.store.book[0]', 'first item'], ['$.store.book[-1:]', 'last item'], ['$.store.book[?(@.price < 10)].title', 'filter'], ['$.store.book[?(@.isbn)]', 'has a key'], ['$.store.book[?(@.author =~ /^N/)].title', 'regex filter'], ['$..book[0,1].title', 'union']];
    ta.addEventListener('input', debounce(run, 250)); p.addEventListener('input', run);
    root.append(cols(field('JSON', ta), h('div', {}, field('JSONPath', p), h('div', { class: 'note', style: { margin: '10px 0 6px' } }, 'Examples (click to use)'), h('div', { class: 'row', style: { flexWrap: 'wrap', gap: '6px' } }, ...examples.map(([e, l]) => h('button', { class: 'btn', type: 'button', title: l, onclick: () => { p.value = e; run(); } }, e))))), err, res);
    run();
  },

  'json-schema'(root) {
    const mode = select([['gen', 'Generate a schema from sample JSON'], ['val', 'Validate JSON against a schema']], 'gen');
    // generate
    const sample = textarea({ value: JSON.stringify([{ id: 1, name: 'Ada', email: 'ada@example.com', tags: ['a'], joined: '2024-03-01T10:00:00Z' }, { id: 2, name: 'Alan', email: 'alan@example.com', age: 41, tags: [], joined: '2024-04-11T08:30:00Z' }], null, 2), rows: 14 });
    const gOut = outArea({ rows: 14, filename: 'schema.json', mime: 'application/json', label: 'JSON Schema (draft-07)' }), gErr = errorBox();
    const o = { formats: checkbox('Detect formats (email, date-time, uri…)', true), allReq: checkbox('Mark every key required', false), noExtra: checkbox('Disallow additional properties', false), title: input({ placeholder: 'Schema title (optional)' }) };
    const gen = () => { gErr.textContent = ''; try { const t = infer(parseJSON(sample.value)); gOut.set(JSON.stringify(schemaGen(t, { formats: o.formats.checked, allRequired: o.allReq.checked, noExtra: o.noExtra.checked, title: o.title.value.trim() }), null, 2)); } catch (e) { gErr.textContent = e.message; } };
    sample.addEventListener('input', debounce(gen, 250)); Object.values(o).forEach(c => { c.addEventListener('input', gen); c.addEventListener('change', gen); });
    const gView = h('div', { style: { display: 'grid', gap: '14px' } }, panel(row(o.formats, o.allReq, o.noExtra, field('Title', o.title))), cols(field('Sample JSON', sample), gOut.el), gErr);
    // validate
    const vData = textarea({ value: '{\n  "id": "x1",\n  "name": "",\n  "email": "not-an-email"\n}', rows: 12 });
    const vSchema = textarea({ value: JSON.stringify({ $schema: 'http://json-schema.org/draft-07/schema#', type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string', minLength: 1 }, email: { type: 'string', format: 'email' } }, required: ['id', 'name', 'email', 'age'] }, null, 2), rows: 12 });
    const vRes = h('div');
    const val = () => {
      clear(vRes);
      try {
        const d = parseJSON(vData.value); let s; try { s = JSON.parse(vSchema.value); } catch (e) { throw new Error('Schema: ' + jsonErrorInfo(vSchema.value, e).message); }
        const errs = []; validateSchema(d, s, errs);
        vRes.append(errs.length ? h('div', {}, h('b', { style: { color: 'var(--danger)' } }, `✗ ${errs.length} problem${errs.length === 1 ? '' : 's'}`), table(['Where', 'Problem'], errs.slice(0, 200))) : h('b', { style: { color: 'var(--ok)' } }, '✓ Valid: the JSON matches the schema'));
      } catch (e) { vRes.append(h('p', { class: 'error' }, e.message)); }
    };
    [vData, vSchema].forEach(x => x.addEventListener('input', debounce(val, 250)));
    const vView = h('div', { style: { display: 'grid', gap: '14px' } }, cols(field('JSON to check', vData), field('JSON Schema', vSchema)), vRes,
      note('Supports type, properties, required, additionalProperties, items, enum, const, min/max, length and pattern, format, allOf/anyOf/oneOf/not, if/then/else and local $ref.'));
    const sw = () => { gView.classList.toggle('hidden', mode.value !== 'gen'); vView.classList.toggle('hidden', mode.value !== 'val'); };
    mode.addEventListener('change', sw);
    root.append(field('Mode', mode), gView, vView); sw(); gen(); val();
  },

  'json-diff'(root) {
    const a = textarea({ value: '{\n  "name": "Ada",\n  "age": 36,\n  "tags": ["math", "code"],\n  "address": {"city": "London"}\n}', rows: 12 });
    const b = textarea({ value: '{\n  "address": {"city": "Paris", "zip": "75001"},\n  "tags": ["math", "code", "poetry"],\n  "name": "Ada",\n  "email": "ada@example.com"\n}', rows: 12 });
    const setMode = checkbox('Ignore array order', false), res = h('div'), err = errorBox();
    const diff = (x, y, p, out) => {
      const tx = Array.isArray(x) ? 'array' : x === null ? 'null' : typeof x, ty = Array.isArray(y) ? 'array' : y === null ? 'null' : typeof y;
      if (tx !== ty) { out.push(['changed', p, x, y]); return; }
      if (tx === 'array') {
        if (setMode.checked) {
          const cx = x.map(canon), cy = y.map(canon);
          x.forEach((v, i) => { if (!cy.includes(cx[i])) out.push(['removed', `${p}[${i}]`, v, undefined]); }); y.forEach((v, i) => { if (!cx.includes(cy[i])) out.push(['added', `${p}[${i}]`, undefined, v]); });
        } else { const n = Math.max(x.length, y.length); for (let i = 0; i < n; i++) { if (i >= x.length) out.push(['added', `${p}[${i}]`, undefined, y[i]]); else if (i >= y.length) out.push(['removed', `${p}[${i}]`, x[i], undefined]); else diff(x[i], y[i], `${p}[${i}]`, out); } }
      } else if (tx === 'object') {
        for (const k of Object.keys(x)) { if (!(k in y)) out.push(['removed', p + pk(k), x[k], undefined]); else diff(x[k], y[k], p + pk(k), out); }
        for (const k of Object.keys(y)) if (!(k in x)) out.push(['added', p + pk(k), undefined, y[k]]);
      } else if (x !== y && !(Number.isNaN(x) && Number.isNaN(y))) out.push(['changed', p, x, y]);
    };
    const run = () => {
      err.textContent = '';
      try {
        const x = parseJSON(a.value), y = parseJSON(b.value), out = []; diff(x, y, '$', out);
        const S = (v) => v === undefined ? '' : JSON.stringify(v); const col = { added: 'rgba(34,197,94,.2)', removed: 'rgba(239,68,68,.2)', changed: 'rgba(234,179,8,.2)' };
        clear(res).append(out.length ? h('div', {}, h('p', { class: 'note' }, `${out.length} difference${out.length === 1 ? '' : 's'}: ${out.filter(o => o[0] === 'added').length} added, ${out.filter(o => o[0] === 'removed').length} removed, ${out.filter(o => o[0] === 'changed').length} changed. Key order is ignored.`),
          h('div', { class: 'table-wrap' }, h('table', { class: 'kv' }, h('thead', {}, h('tr', {}, ['Change', 'Path', 'Before', 'After'].map(t => h('th', {}, t)))), h('tbody', {}, out.map(([t, p, v1, v2]) => h('tr', { style: { background: col[t] } }, h('td', {}, t), h('td', { class: 'mono' }, p), h('td', { class: 'mono' }, S(v1)), h('td', { class: 'mono' }, S(v2)))))))) : h('p', {}, h('b', { style: { color: 'var(--ok)' } }, '✓ The two documents are equal'), h('span', { class: 'note' }, ' (key order ignored)')));
      } catch (e) { err.textContent = e.message; clear(res); }
    };
    [a, b].forEach(x => x.addEventListener('input', debounce(run, 250))); setMode.addEventListener('change', run);
    root.append(cols(field('JSON A (original)', a), field('JSON B (changed)', b)), actions(setMode, button('Swap', () => { [a.value, b.value] = [b.value, a.value]; run(); })), err, res);
    run();
  },

  'json-sort-keys'(root) {
    jsonText(root, { sample: '{"b":2,"a":{"z":1,"y":[{"d":1,"c":2}]},"C":3}', outputLabel: 'Sorted',
      options: { ord: opt('Order', select([['asc', 'A → Z'], ['desc', 'Z → A']], 'asc')), ci: opt('Case', checkbox('Ignore case', false)), indent: opt('Indent', select([['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab'], ['min', 'Minified']], '2')) },
      fn: (t, o) => { const d = sortKeysDeep(parseJSON(t), o.ord === 'desc', o.ci); return o.indent === 'min' ? JSON.stringify(d) : JSON.stringify(d, null, indentOf(o.indent)); } });
  },

  'json-flatten'(root) {
    jsonText(root, { sample: '{"user":{"name":"Ada","langs":["en","fr"],"address":{"city":"London"}},"active":true}', outputLabel: 'Flattened',
      options: { delim: opt('Key separator', input({ value: '.' })), arr: opt('Arrays', select([['bracket', 'a[0]'], ['dot', 'a.0']], 'bracket')) },
      fn: (t, o) => JSON.stringify(flatten(parseJSON(t), { delim: o.delim || '.', arr: o.arr }), null, 2) });
  },

  'json-unflatten'(root) {
    jsonText(root, { sample: '{"user.name":"Ada","user.langs[0]":"en","user.langs[1]":"fr","user.address.city":"London","active":true}', outputLabel: 'Nested JSON',
      options: { delim: opt('Key separator', input({ value: '.' })), arr: opt('Arrays', checkbox('Turn numeric keys into arrays', true)) },
      fn: (t, o) => { const d = parseJSON(t); if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('Expected an object of dot-path keys'); return JSON.stringify(unflatten(d, { delim: o.delim || '.', arrays: o.arr }), null, 2); } });
  },

  'json-escape'(root) {
    textTool(root, { sample: 'Line one\nHe said "hello" \\ café 😀', inputLabel: 'Text', outputLabel: 'JSON string literal', options: { q: opt('Quotes', checkbox('Include surrounding quotes', true)), a: opt('ASCII', checkbox('Escape non-ASCII as \\uXXXX', false)), sl: opt('Slash', checkbox('Escape forward slashes', false)) },
      fn: (t, o) => { let s = JSON.stringify(t); if (o.sl) s = s.replace(/\//g, '\\/'); if (o.a) s = escapeNonAscii(s); return o.q ? s : s.slice(1, -1); } });
  },
  'json-unescape'(root) {
    textTool(root, { sample: '"Line one\\nHe said \\"hello\\" \\\\ caf\\u00e9"', inputLabel: 'JSON string literal', outputLabel: 'Text',
      fn: (t) => {
        const s = t.trim(); if (!s) return '';
        try { const v = JSON.parse(s); if (typeof v === 'string') return v; } catch { }
        try { return JSON.parse('"' + s.replace(/\r?\n/g, '\\n').replace(/(?<!\\)(\\\\)*"/g, m => m.slice(0, -1) + '\\"') + '"'); } catch (e) { throw new Error('That is not a valid JSON string literal'); }
      } });
  },

  'json-to-typescript'(root) {
    jsonText(root, { sample: '{"id":1,"name":"Ada","email":null,"tags":["a","b"],"address":{"city":"London","zip":"LS1"},"orders":[{"id":10,"total":9.5,"coupon":"X"},{"id":11,"total":20}]}', outputLabel: 'TypeScript',
      options: { name: opt('Root name', input({ value: 'Root' })), style: opt('Declare with', select([['interface', 'interface'], ['type', 'type']], 'interface')), exportKw: opt('Export', checkbox('export', true)), readonly: opt('Readonly', checkbox('readonly', false)) },
      fn: (t, o) => tsGen(infer(parseJSON(t)), o.name.trim() || 'Root', o) });
  },

  'json-to-csv'(root) {
    const ta = textarea({ value: '[{"id":1,"name":"Ada","address":{"city":"London"},"tags":["a","b"]},{"id":2,"name":"Alan","address":{"city":"Wilmslow"},"tags":[]}]', rows: 8 });
    const o = { delim: select(DELIMS, ','), flat: checkbox('Flatten nested objects (a.b)', true), arrays: select([['join', 'Join with ;'], ['index', 'Separate columns (tags.0)'], ['json', 'Keep as JSON text']], 'join'), hdr: checkbox('Header row', true), qa: checkbox('Quote every field', false) };
    const res = outArea({ rows: 8, filename: 'data.csv', mime: 'text/csv', label: 'CSV' }), prev = h('div'), err = errorBox();
    const run = async () => {
      err.textContent = ''; clear(prev);
      try {
        await papa(); const d = parseJSON(ta.value); const { headers, body } = jsonToRows(d, { flat: o.flat.checked, arrays: o.arrays.value });
        res.set(toCSV(o.hdr.checked ? headers : null, body, o.delim.value, { quoteAll: o.qa.checked })); prev.append(h('p', { class: 'note' }, `${body.length.toLocaleString()} rows × ${headers.length} columns`), showTable(headers, body.map(r => r.map(String))));
      } catch (e) { err.textContent = e.message; res.set(''); }
    };
    ta.addEventListener('input', debounce(run, 250)); Object.values(o).forEach(c => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(fileDrop({ accept: '.json,application/json,.txt', label: 'Drop a .json file here, or paste below', onFiles: async ([f]) => { ta.value = await readText(f); run(); } }), field('JSON (array of objects)', ta),
      panel(row(field('Delimiter', o.delim), field('Arrays', o.arrays), o.flat, o.hdr, o.qa)), err, res.el, prev);
    run();
  },

  'yaml-json'(root) {
    const dumpOpts = { indent: opt('YAML indent', select([['2', '2'], ['4', '4']], '2')), sort: opt('Sort', checkbox('Sort keys', false)), jsonIndent: opt('JSON indent', select([['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab'], ['min', 'Minified']], '2')) };
    textTool(root, {
      sample: 'name: Ada\nroles:\n  - engineer\n  - mathematician\naddress:\n  city: London\n  zip: LS1\nactive: true\n', inputLabel: 'YAML or JSON', outputLabel: 'Converted',
      options: { mode: opt('Direction', select([['auto', 'Auto-detect'], ['y2j', 'YAML → JSON'], ['j2y', 'JSON → YAML']], 'auto')), ...dumpOpts },
      fn: async (t, o) => {
        const Y = await lib.yaml(); const load = Y.load || Y.default.load, dump = Y.dump || Y.default.dump, loadAll = Y.loadAll || Y.default.loadAll;
        let mode = o.mode, data;
        if (mode === 'auto') { try { data = JSON.parse(t); mode = 'j2y'; } catch { mode = 'y2j'; } }
        if (mode === 'j2y') { data = data ?? parseJSON(t); if (o.sort) data = sortKeysDeep(data); return dump(data, { indent: +o.indent, lineWidth: 100, noRefs: true }); }
        try { data = /^---\s*$/m.test(t) && t.split(/^---\s*$/m).filter(s => s.trim()).length > 1 ? loadAll(t) : load(t); } catch (e) { throw new Error('YAML error: ' + e.message.split('\n')[0]); }
        if (o.sort) data = sortKeysDeep(data);
        return o.jsonIndent === 'min' ? JSON.stringify(data) : JSON.stringify(data, null, indentOf(o.jsonIndent));
      },
    });
  },

  'json-to-sql'(root) {
    const o = SQL_OPTS(); const ta = textarea({ value: '[{"id":1,"name":"Ada","score":91.5,"active":true,"joined":"2021-03-04"},{"id":2,"name":"O\'Brien","score":null,"active":false,"joined":"2022-01-15"}]', rows: 8 });
    const res = outArea({ rows: 12, filename: 'insert.sql', label: 'SQL' }), err = errorBox();
    const run = () => {
      err.textContent = '';
      try {
        const d = parseJSON(ta.value); const arr = Array.isArray(d) ? d : [d]; if (!arr.every(x => x && typeof x === 'object' && !Array.isArray(x))) throw new Error('Expected an array of JSON objects');
        const hs = []; const seen = new Set(); arr.forEach(r => Object.keys(r).forEach(k => { if (!seen.has(k)) { seen.add(k); hs.push(k); } }));
        res.set(sqlGen({ table: o.table.value, dialect: o.dialect.value, headers: hs, rows: arr.map(r => hs.map(k => r[k])), create: o.create.checked, batch: +o.batch.value, emptyNull: false }));
      } catch (e) { err.textContent = e.message; res.set(''); }
    };
    ta.addEventListener('input', debounce(run, 250)); Object.values(o).forEach(c => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(field('JSON (array of objects)', ta), panel(row(...Object.values(o).map(c => c.box ? c : field(c.dataset.label, c)))), err, res.el); run();
  },

  /* ---------------- CSV tools ---------------- */
  'csv-to-json'(root) {
    const o = { fmt: select([['objects', 'Array of objects'], ['arrays', 'Array of arrays'], ['keyed', 'Object keyed by first column'], ['ndjson', 'JSON Lines (one object per line)']], 'objects'), types: checkbox('Convert numbers and booleans', true), nulls: checkbox('Empty cells become null', true), indent: select([['2', '2 spaces'], ['4', '4 spaces'], ['tab', 'Tab'], ['min', 'Minified']], '2') };
    const res = outArea({ rows: 12, filename: 'data.json', mime: 'application/json', label: 'JSON' });
    const conv = (c) => { if (o.nulls.checked && c === '') return null; if (!o.types.checked) return c; const s = c.trim(); if (isInt(s) && Math.abs(+s) <= Number.MAX_SAFE_INTEGER) return +s; if (isNum(s) && !/^[-+]?0\d/.test(s)) return +s; if (/^(true|false)$/i.test(s)) return s.toLowerCase() === 'true'; return c; };
    const inp = csvInput({ sample: CSV_SAMPLE, onChange: (s) => {
      const keys = uniqHeaders(s.headers); const objs = s.body.map(r => Object.fromEntries(keys.map((k, i) => [k, conv(r[i])]))); let v;
      const ind = o.indent.value === 'min' ? undefined : indentOf(o.indent.value);
      if (o.fmt.value === 'ndjson') { res.set(objs.map(x => JSON.stringify(x)).join('\n')); return; }
      v = o.fmt.value === 'objects' ? objs : o.fmt.value === 'arrays' ? [...(s.hasHeader ? [s.headers] : []), ...s.body.map(r => r.map(conv))] : Object.fromEntries(objs.map((x, i) => [String(s.body[i][0]), Object.fromEntries(Object.entries(x).slice(1))]));
      res.set(JSON.stringify(v, null, ind));
    } });
    Object.values(o).forEach(c => { c.addEventListener('input', inp.run); c.addEventListener('change', inp.run); });
    root.append(...inp.els, panel(row(field('Output', o.fmt), field('Indent', o.indent), o.types, o.nulls)), res.el); inp.run();
  },

  'csv-to-sql'(root) {
    const o = SQL_OPTS(); const res = outArea({ rows: 12, filename: 'insert.sql', label: 'SQL' });
    const inp = csvInput({ sample: CSV_SAMPLE, onChange: (s) => { res.set(sqlGen({ table: o.table.value, dialect: o.dialect.value, headers: uniqHeaders(s.headers), rows: s.body, create: o.create.checked, batch: +o.batch.value, emptyNull: o.emptyNull.checked })); } });
    Object.values(o).forEach(c => { c.addEventListener('input', inp.run); c.addEventListener('change', inp.run); });
    root.append(...inp.els, panel(row(...Object.values(o).map(c => c.box ? c : field(c.dataset.label, c)))), res.el); inp.run();
  },

  'csv-analyzer'(root) {
    const host = h('div'); let sel = 0;
    const inp = csvInput({ sample: CSV_SAMPLE, onChange: (s) => draw(s) });
    const draw = (s) => {
      const profiles = s.headers.map((name, c) => {
        const vals = s.body.map(r => r[c]), present = vals.filter(v => !isMissing(v, false)), type = columnType(vals), uniq = new Set(present).size;
        const p = { name, type, n: present.length, missing: vals.length - present.length, uniq, present };
        if (type === 'integer' || type === 'number') { p.nums = present.map(Number); p.d = describe(p.nums); p.h = histogram(p.nums, 10); }
        const freq = new Map(); present.forEach(v => freq.set(v, (freq.get(v) || 0) + 1)); p.freq = [...freq].sort((a, b) => b[1] - a[1]);
        return p;
      });
      if (sel >= profiles.length) sel = 0;
      const sum = table(['Column', 'Type', 'Filled', 'Missing', 'Unique', 'Min', 'Max', 'Mean', 'Median', 'Std dev', 'Shape'], profiles.map((p, i) => [
        h('a', { href: '#', onclick: (e) => { e.preventDefault(); sel = i; draw(s); } }, p.name), p.type, p.n, `${p.missing} (${s.body.length ? (p.missing / s.body.length * 100).toFixed(0) : 0}%)`, p.uniq,
        p.d ? f4(p.d.min) : '', p.d ? f4(p.d.max) : '', p.d ? f4(p.d.mean) : '', p.d ? f4(p.d.median) : '', p.d ? f4(p.d.sdS) : '', p.h ? spark(p.h.counts) : (p.freq[0] ? `top: ${String(p.freq[0][0]).slice(0, 18)} ×${p.freq[0][1]}` : '')]));
      const p = profiles[sel]; let detail = '';
      if (p) {
        const cs = select(profiles.map((x, i) => [i, x.name]), sel, (e) => { sel = +e.target.value; draw(s); });
        const bits = [];
        if (p.d) {
          const { counts, mn, w } = p.h, mx = Math.max(...counts);
          bits.push(stats([['Count', p.d.n], ['Sum', f4(p.d.sum)], ['Mean', f4(p.d.mean)], ['Median', f4(p.d.median)], ['Std dev', f4(p.d.sdS)], ['Q1', f4(p.d.q1)], ['Q3', f4(p.d.q3)], ['Min', f4(p.d.min)], ['Max', f4(p.d.max)], ['Skewness', f4(p.d.skew)]]));
          bits.push(h('div', { style: { margin: '14px 0 6px' } }, h('b', {}, 'Distribution')), table(['Range', 'Count', ''], counts.map((n, i) => [`${f4(mn + i * w)} – ${f4(mn + (i + 1) * w)}`, n, bar(n / mx)])));
          const idxs = []; s.body.forEach((r, i) => { const v = parseFloat(r[sel]); if (!isMissing(r[sel], false) && (v < p.d.lf || v > p.d.uf)) idxs.push([i + 1 + (s.hasHeader ? 1 : 0), v]); });
          bits.push(h('div', { style: { margin: '14px 0 6px' } }, h('b', {}, `Outliers (outside ${f4(p.d.lf)} to ${f4(p.d.uf)}, 1.5 × IQR): ${idxs.length}`)), idxs.length ? table(['Row', 'Value'], idxs.slice(0, 50)) : note('No outliers found.'));
        } else {
          const mx = p.freq[0]?.[1] || 1;
          bits.push(h('b', {}, 'Most common values'), table(['Value', 'Count', 'Share', ''], p.freq.slice(0, 15).map(([v, n]) => [String(v), n, (n / (p.n || 1) * 100).toFixed(1) + '%', bar(n / mx)])));
          const lens = p.present.map(v => String(v).length); if (lens.length) bits.push(note(`Text length: min ${Math.min(...lens)}, max ${Math.max(...lens)}, average ${(lens.reduce((a, b) => a + b, 0) / lens.length).toFixed(1)}`));
        }
        detail = h('div', { class: 'panel', style: { marginTop: '14px' } }, field('Column details', cs), ...bits);
      }
      clear(host).append(stats([['Rows', s.body.length], ['Columns', s.width], ['Missing cells', profiles.reduce((a, x) => a + x.missing, 0)], ['Duplicate rows', s.body.length - new Set(s.body.map(r => JSON.stringify(r))).size]]), h('div', { style: { height: '12px' } }), sum, detail);
    };
    root.append(...inp.els, host); inp.run();
  },

  'csv-cleaner'(root) {
    const o = {
      trim: checkbox('Trim spaces in cells', true), ws: checkbox('Collapse repeated spaces', false), rowsEmpty: checkbox('Remove empty rows', true), dedupe: checkbox('Remove duplicate rows', true),
      colsEmpty: checkbox('Remove empty columns', false), hdrCase: select([['', 'Keep header names'], ['snake', 'snake_case'], ['lower', 'lowercase'], ['upper', 'UPPERCASE'], ['title', 'Title Case']], ''),
      cell: select([['', 'Keep cell text'], ['lower', 'lowercase'], ['upper', 'UPPERCASE'], ['title', 'Title Case']], ''),
      drop: input({ placeholder: 'e.g. notes, 3, internal_id' }), rename: textarea({ rows: 3, placeholder: 'old name = new name\ncity = town' }),
      splitCol: input({ placeholder: 'Column to split' }), splitDelim: input({ value: ',', placeholder: 'Delimiter' }),
      out: select([['csv', 'CSV'], ['tsv', 'TSV'], ['semicolon', 'CSV (;)'], ['json', 'JSON']], 'csv'),
    };
    const prev = h('div'), res = outArea({ rows: 8, filename: () => 'cleaned.' + ({ csv: 'csv', tsv: 'tsv', semicolon: 'csv', json: 'json' })[o.out.value], label: 'Cleaned output' }), info = h('p', { class: 'note' });
    const title = (s) => s.toLowerCase().replace(/(^|[\s_-])(\p{L})/gu, (m, p, c) => p + c.toUpperCase());
    const inp = csvInput({ sample: CSV_SAMPLE + '7, Ada  Lovelace ,London,,,,\n', onChange: async (s) => {
      await papa(); let headers = [...s.headers], body = s.body.map(r => [...r]); const log = [];
      const findCol = (k) => { k = String(k).trim(); if (/^\d+$/.test(k) && +k >= 1 && +k <= headers.length) return +k - 1; return headers.findIndex(x => x.toLowerCase() === k.toLowerCase()); };
      if (o.trim.checked) body = body.map(r => r.map(c => c.trim()));
      if (o.ws.checked) body = body.map(r => r.map(c => c.replace(/\s+/g, ' ')));
      if (o.cell.value) body = body.map(r => r.map(c => o.cell.value === 'lower' ? c.toLowerCase() : o.cell.value === 'upper' ? c.toUpperCase() : title(c)));
      const drops = o.drop.value.split(',').map(x => x.trim()).filter(Boolean).map(findCol).filter(i => i >= 0);
      if (drops.length) { const ds = new Set(drops); headers = headers.filter((_, i) => !ds.has(i)); body = body.map(r => r.filter((_, i) => !ds.has(i))); log.push(`dropped ${ds.size} column(s)`); }
      for (const line of o.rename.value.split('\n')) { const m = line.split('='); if (m.length >= 2) { const i = findCol(m[0]); if (i >= 0) headers[i] = m.slice(1).join('=').trim(); } }
      if (o.splitCol.value.trim()) {
        const i = findCol(o.splitCol.value), d = unescDelim(o.splitDelim.value || ',');
        if (i >= 0) { const parts = body.map(r => r[i].split(d).map(x => x.trim())), n = Math.max(1, ...parts.map(p => p.length)); const nm = headers[i]; headers.splice(i, 1, ...Array.from({ length: n }, (_, k) => `${nm}_${k + 1}`)); body = body.map((r, ri) => { r.splice(i, 1, ...Array.from({ length: n }, (_, k) => parts[ri][k] ?? '')); return r; }); log.push(`split "${nm}" into ${n}`); }
      }
      if (o.colsEmpty.checked) { const keep = headers.map((_, c) => body.some(r => String(r[c] ?? '').trim() !== '')); const before = headers.length; headers = headers.filter((_, c) => keep[c]); body = body.map(r => r.filter((_, c) => keep[c])); if (before !== headers.length) log.push(`removed ${before - headers.length} empty column(s)`); }
      if (o.rowsEmpty.checked) { const b = body.length; body = body.filter(r => r.some(c => String(c).trim() !== '')); if (b !== body.length) log.push(`removed ${b - body.length} empty row(s)`); }
      if (o.dedupe.checked) { const seen = new Set(), b = body.length; body = body.filter(r => { const k = JSON.stringify(r); return seen.has(k) ? false : (seen.add(k), true); }); if (b !== body.length) log.push(`removed ${b - body.length} duplicate row(s)`); }
      if (o.hdrCase.value) headers = headers.map(x => o.hdrCase.value === 'snake' ? toWords(x).map(w => w.toLowerCase()).join('_') : o.hdrCase.value === 'lower' ? x.toLowerCase() : o.hdrCase.value === 'upper' ? x.toUpperCase() : title(x));
      const f = o.out.value;
      res.set(f === 'json' ? JSON.stringify(body.map(r => Object.fromEntries(uniqHeaders(headers).map((k, i) => [k, r[i]]))), null, 2) : toCSV(headers, body, f === 'tsv' ? '\t' : f === 'semicolon' ? ';' : ','));
      info.textContent = `${s.body.length} → ${body.length} rows · ${s.width} → ${headers.length} columns` + (log.length ? ' · ' + log.join(', ') : '');
      clear(prev).append(showTable(headers, body, 50));
    } });
    Object.values(o).forEach(c => { c.addEventListener('input', inp.run); c.addEventListener('change', inp.run); });
    root.append(...inp.els,
      panel(row(o.trim, o.ws, o.rowsEmpty, o.dedupe, o.colsEmpty), h('div', { style: { height: '10px' } }), row(field('Header names', o.hdrCase), field('Cell text', o.cell), field('Output format', o.out)),
        h('div', { style: { height: '10px' } }), row(field('Drop columns (names or numbers)', o.drop), field('Split column', o.splitCol), field('Split delimiter', o.splitDelim)), h('div', { style: { height: '10px' } }), field('Rename columns (one per line: old = new)', o.rename)),
      info, res.el, prev);
    inp.run();
  },

  'csv-duplicates'(root) {
    const keep = select([['first', 'Keep first'], ['last', 'Keep last']], 'first'), ci = checkbox('Ignore case', false), tr = checkbox('Ignore surrounding spaces', true);
    const prev = h('div'); let last = null;
    const checks = colChecks(() => inp.run());
    const dlA = button('Download unique rows', () => last && download(last.unique, 'unique.csv', 'text/csv'), 'primary'), dlB = button('Download duplicate rows', () => last && download(last.dups, 'duplicates.csv', 'text/csv'));
    const inp = csvInput({ sample: CSV_SAMPLE, onChange: async (s) => {
      await papa(); checks.set(s.headers); const sel = checks.selected.length ? checks.selected : s.headers.map((_, i) => i);
      const keyOf = (r) => JSON.stringify(sel.map(i => { let v = String(r[i] ?? ''); if (tr.checked) v = v.trim(); if (ci.checked) v = v.toLowerCase(); return v; }));
      const groups = new Map(); s.body.forEach((r, i) => { const k = keyOf(r); (groups.get(k) || groups.set(k, []).get(k)).push(i); });
      const dupGroups = [...groups.values()].filter(g => g.length > 1);
      const drop = new Set(); dupGroups.forEach(g => (keep.value === 'first' ? g.slice(1) : g.slice(0, -1)).forEach(i => drop.add(i)));
      const unique = s.body.filter((_, i) => !drop.has(i)), dups = s.body.filter((_, i) => drop.has(i));
      last = { unique: toCSV(s.headers, unique), dups: toCSV(s.headers, dups) };
      clear(prev).append(stats([['Rows', s.body.length], ['Unique rows', unique.length], ['Duplicates removed', drop.size], ['Duplicate groups', dupGroups.length]]), h('div', { style: { margin: '12px 0' } }, actions(dlA, dlB)),
        dupGroups.length ? h('div', {}, h('b', {}, 'Duplicate groups'), table(['Times', 'Rows', ...sel.map(i => s.headers[i])], dupGroups.sort((a, b) => b.length - a.length).slice(0, 100).map(g => [g.length, g.map(i => i + 1 + (s.hasHeader ? 1 : 0)).join(', '), ...sel.map(i => s.body[g[0]][i])]))) : h('p', {}, h('b', { style: { color: 'var(--ok)' } }, '✓ No duplicates found')));
    } });
    [keep, ci, tr].forEach(c => c.addEventListener('change', inp.run));
    root.append(...inp.els, panel(h('div', { class: 'note', style: { marginBottom: '6px' } }, 'A row is a duplicate when these columns all match:'), checks.el, h('div', { style: { height: '10px' } }), row(field('When removing', keep), ci, tr)), prev); inp.run();
  },

  'csv-missing'(root) {
    const extra = checkbox('Also count N/A, null, NaN, none, -, ? as missing', true), prev = h('div'); let last = '';
    const inp = csvInput({ sample: CSV_SAMPLE + '8,Margaret Hamilton,,N/A,,2021-05-05,\n', onChange: async (s) => {
      await papa(); const miss = (v) => isMissing(v, extra.checked); const rowsN = s.body.length;
      const per = s.headers.map((name, c) => { const m = s.body.filter(r => miss(r[c])).length; return { name, m }; });
      const bad = s.body.map((r, i) => ({ i, cols: s.headers.filter((_, c) => miss(r[c])) })).filter(x => x.cols.length);
      const totalCells = rowsN * s.width, totalMiss = per.reduce((a, x) => a + x.m, 0);
      last = toCSV(s.headers, s.body.filter(r => !r.some(miss)));
      clear(prev).append(stats([['Rows', rowsN], ['Complete rows', rowsN - bad.length], ['Rows with gaps', bad.length], ['Missing cells', `${totalMiss} (${totalCells ? (totalMiss / totalCells * 100).toFixed(1) : 0}%)`]]),
        h('div', { style: { height: '12px' } }), table(['Column', 'Missing', 'Filled', '% missing', ''], per.map(p => [p.name, p.m, rowsN - p.m, (rowsN ? p.m / rowsN * 100 : 0).toFixed(1) + '%', bar(rowsN ? p.m / rowsN : 0)])),
        h('div', { style: { margin: '12px 0' } }, actions(button('Download complete rows only', () => download(last, 'complete-rows.csv', 'text/csv'), 'primary'))),
        bad.length ? h('div', {}, h('b', {}, `Rows with missing values${bad.length > 100 ? ' (first 100)' : ''}`), table(['Row', 'Missing in'], bad.slice(0, 100).map(x => [x.i + 1 + (s.hasHeader ? 1 : 0), x.cols.join(', ')]))) : h('p', {}, h('b', { style: { color: 'var(--ok)' } }, '✓ No missing values')));
    } });
    extra.addEventListener('change', inp.run);
    root.append(...inp.els, panel(extra), prev); inp.run();
  },

  'csv-split-column'(root) {
    const csel = colSelect(() => inp.run()), delim = input({ value: ' ', placeholder: 'e.g. , or ; or \\t' }), rx = checkbox('Delimiter is a regular expression', false), tr = checkbox('Trim parts', true), rm = checkbox('Remove the original column', false), max = num(0, { min: 0, max: 50 });
    const prev = h('div'), res = outArea({ rows: 8, filename: 'split.csv', mime: 'text/csv', label: 'CSV' }), err = errorBox();
    const inp = csvInput({ sample: 'id,full_name,tags\n1,Ada Lovelace,math;code\n2,Alan Mathison Turing,code;war\n3,Grace Hopper,navy\n', onChange: async (s) => {
      await papa(); csel.set(s.headers, 1); err.textContent = '';
      const c = csel.index; if (c < 0) return; let d = unescDelim(delim.value); if (d === '') { err.textContent = 'Enter a delimiter'; return; }
      let splitter; try { splitter = rx.checked ? new RegExp(d) : d; } catch (e) { err.textContent = 'Bad pattern: ' + e.message; return; }
      const limit = Math.floor(+max.value) || 0;
      const parts = s.body.map(r => { let p = String(r[c]).split(splitter); if (limit > 0 && p.length > limit) p = [...p.slice(0, limit - 1), p.slice(limit - 1).join(rx.checked ? ' ' : d)]; return tr.checked ? p.map(x => (x ?? '').trim()) : p.map(x => x ?? ''); });
      const n = Math.max(1, ...parts.map(p => p.length)), nm = s.headers[c], newH = Array.from({ length: n }, (_, k) => `${nm}_${k + 1}`);
      const headers = [...s.headers.slice(0, c + 1), ...newH, ...s.headers.slice(c + 1)], body = s.body.map((r, ri) => [...r.slice(0, c + 1), ...Array.from({ length: n }, (_, k) => parts[ri][k] ?? ''), ...r.slice(c + 1)]);
      let H = headers, B = body; if (rm.checked) { H = headers.filter((_, i) => i !== c); B = body.map(r => r.filter((_, i) => i !== c)); }
      res.set(toCSV(H, B)); clear(prev).append(h('p', { class: 'note' }, `Split "${nm}" into ${n} column${n > 1 ? 's' : ''}`), showTable(H, B, 50));
    } });
    [delim, max].forEach(c => c.addEventListener('input', inp.run)); [rx, tr, rm].forEach(c => c.addEventListener('change', inp.run));
    root.append(...inp.els, panel(row(field('Column to split', csel.el), field('Delimiter', delim), field('Max parts (0 = all)', max)), h('div', { style: { height: '10px' } }), row(rx, tr, rm)), err, prev, res.el); inp.run();
  },

  'csv-merge-columns'(root) {
    const checks = colChecks(() => inp.run(), 'none'), sep = input({ value: ' ' }), name = input({ value: 'merged' }), skip = checkbox('Skip empty values', true), rm = checkbox('Remove the original columns', false);
    const prev = h('div'), res = outArea({ rows: 8, filename: 'merged.csv', mime: 'text/csv', label: 'CSV' });
    const inp = csvInput({ sample: 'id,first,middle,last,city\n1,Ada,Augusta,Lovelace,London\n2,Alan,Mathison,Turing,Wilmslow\n3,Grace,,Hopper,New York\n', onChange: async (s) => {
      await papa(); checks.set(s.headers, () => s.headers.length >= 4 ? [1, 2, 3] : []);
      const sel = checks.selected; if (sel.length < 2) { clear(prev).append(note('Tick two or more columns above to merge them.')); res.set(''); return; }
      const sp = unescDelim(sep.value), merged = s.body.map(r => (skip.checked ? sel.map(i => r[i]).filter(v => String(v).trim() !== '') : sel.map(i => r[i])).join(sp));
      const first = sel[0], selSet = new Set(sel), H = [], B = s.body.map(() => []);
      s.headers.forEach((hd, i) => {
        if (rm.checked && selSet.has(i)) { if (i === first) { H.push(name.value || 'merged'); B.forEach((r, ri) => r.push(merged[ri])); } return; }
        H.push(hd); B.forEach((r, ri) => r.push(s.body[ri][i]));
        if (!rm.checked && i === first) { H.push(name.value || 'merged'); B.forEach((r, ri) => r.push(merged[ri])); }
      });
      res.set(toCSV(H, B)); clear(prev).append(showTable(H, B, 50));
    } });
    [sep, name].forEach(c => c.addEventListener('input', inp.run)); [skip, rm].forEach(c => c.addEventListener('change', inp.run));
    root.append(...inp.els, panel(h('div', { class: 'note', style: { marginBottom: '6px' } }, 'Columns to merge (in file order):'), checks.el, h('div', { style: { height: '10px' } }), row(field('Separator', sep), field('New column name', name), skip, rm)), prev, res.el);
    inp.run();
  },

  'csv-sort-filter'(root) {
    const sortSel = colSelect(() => inp.run(), { all: '(no sorting)' }), dir = select([['asc', 'Ascending'], ['desc', 'Descending']], 'asc'), kind = select([['auto', 'Auto (numbers / text)'], ['text', 'Text'], ['number', 'Number'], ['date', 'Date']], 'auto');
    const search = input({ placeholder: 'Search all columns…' }), mode = select([['all', 'Match all conditions'], ['any', 'Match any condition']], 'all');
    const filters = []; const fHost = h('div', { style: { display: 'grid', gap: '8px' } }); let headersNow = []; const prev = h('div'); let lastCSV = '';
    const OPS = [['contains', 'contains'], ['not', 'does not contain'], ['eq', 'equals'], ['neq', 'does not equal'], ['starts', 'starts with'], ['ends', 'ends with'], ['gt', '> (number)'], ['gte', '≥ (number)'], ['lt', '< (number)'], ['lte', '≤ (number)'], ['empty', 'is empty'], ['filled', 'is not empty'], ['regex', 'matches regex']];
    const renderFilters = () => {
      clear(fHost).append(...filters.map((f, i) => {
        const c = select(headersNow.map((x, k) => [k, x]), f.col, () => { f.col = +c.value; inp.run(); }), op = select(OPS, f.op, () => { f.op = op.value; v.disabled = f.op === 'empty' || f.op === 'filled'; inp.run(); }), v = input({ value: f.val, placeholder: 'value', onInput: () => { f.val = v.value; inp.run(); } });
        v.disabled = f.op === 'empty' || f.op === 'filled';
        return h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(120px,1fr) minmax(130px,1fr) minmax(120px,1.4fr) auto', gap: '8px' } }, c, op, v, button('✕', () => { filters.splice(i, 1); renderFilters(); inp.run(); }));
      }));
    };
    const test = (f, cell) => {
      const a = String(cell ?? ''), b = f.val, al = a.toLowerCase(), bl = b.toLowerCase();
      switch (f.op) { case 'contains': return al.includes(bl); case 'not': return !al.includes(bl); case 'eq': return al === bl; case 'neq': return al !== bl; case 'starts': return al.startsWith(bl); case 'ends': return al.endsWith(bl);
        case 'gt': return parseFloat(a) > parseFloat(b); case 'gte': return parseFloat(a) >= parseFloat(b); case 'lt': return parseFloat(a) < parseFloat(b); case 'lte': return parseFloat(a) <= parseFloat(b);
        case 'empty': return a.trim() === ''; case 'filled': return a.trim() !== ''; case 'regex': try { return new RegExp(b, 'i').test(a); } catch { return false; } }
      return true;
    };
    const inp = csvInput({ sample: CSV_SAMPLE, onChange: async (s) => {
      await papa();
      if (JSON.stringify(headersNow) !== JSON.stringify(s.headers)) { headersNow = s.headers; filters.forEach(f => { if (f.col >= headersNow.length) f.col = 0; }); renderFilters(); }
      sortSel.set(s.headers);
      let rows = s.body.map((r, i) => ({ r, i }));
      const active = filters.filter(f => f.op === 'empty' || f.op === 'filled' || f.val !== '');
      if (active.length) rows = rows.filter(({ r }) => mode.value === 'all' ? active.every(f => test(f, r[f.col])) : active.some(f => test(f, r[f.col])));
      const sq = search.value.trim().toLowerCase(); if (sq) rows = rows.filter(({ r }) => r.some(c => String(c).toLowerCase().includes(sq)));
      const sc = sortSel.index;
      if (sc >= 0) {
        const k = kind.value, sg = dir.value === 'asc' ? 1 : -1;
        rows.sort((A, B) => {
          const x = A.r[sc], y = B.r[sc]; const ex = String(x).trim() === '', ey = String(y).trim() === ''; if (ex || ey) return ex === ey ? 0 : ex ? 1 : -1;
          let c; if (k === 'number' || (k === 'auto' && isNum(String(x).trim()) && isNum(String(y).trim()))) c = parseFloat(x) - parseFloat(y); else if (k === 'date') c = Date.parse(x) - Date.parse(y); else c = String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' });
          return (c || 0) * sg;
        });
      }
      const out = rows.map(x => x.r); lastCSV = toCSV(s.headers, out);
      clear(prev).append(h('p', { class: 'note' }, `${out.length.toLocaleString()} of ${s.body.length.toLocaleString()} rows`), h('div', { style: { margin: '8px 0' } }, actions(copyBtn(() => lastCSV, 'Copy CSV'), button('Download CSV', () => download(lastCSV, 'result.csv', 'text/csv'), 'primary'))), showTable(s.headers, out));
    } });
    [dir, kind, mode].forEach(c => c.addEventListener('change', inp.run)); search.addEventListener('input', inp.run);
    root.append(...inp.els, panel(row(field('Sort by', sortSel.el), field('Direction', dir), field('Sort as', kind), field('Search', search)), h('div', { style: { height: '12px' } }), fHost,
      h('div', { style: { marginTop: '10px' } }, actions(button('Add condition', () => { filters.push({ col: 0, op: 'contains', val: '' }); renderFilters(); inp.run(); }), mode))), prev); inp.run();
  },

  'csv-validator'(root) {
    const ta = textarea({ value: 'id,name,name,city\n1,Ada,Lovelace,London\n2,"Alan,Turing\n3,Grace,Hopper,New York,extra\n4,Linus\n', rows: 10 }), dsel = select([['', 'Auto-detect'], ...DELIMS], ''), prev = h('div');
    const run = async () => {
      const P = await papa(); const text = ta.value; const issues = []; const add = (sev, where, msg) => issues.push([sev, where, msg]);
      if (!text.trim()) { clear(prev).append(note('Paste CSV to check it.')); return; }
      if (text.charCodeAt(0) === 0xFEFF) add('Info', 'File start', 'Starts with a byte-order mark (BOM). Some tools show it as odd characters in the first header.');
      const crlf = (text.match(/\r\n/g) || []).length, lf = (text.match(/(?<!\r)\n/g) || []).length, cr = (text.match(/\r(?!\n)/g) || []).length;
      if ((crlf && lf) || (cr && (crlf || lf))) add('Warning', 'Line endings', `Mixed line endings (${crlf} CRLF, ${lf} LF${cr ? `, ${cr} CR` : ''}).`);
      const r = P.parse(text.replace(/^\uFEFF/, ''), { delimiter: dsel.value, skipEmptyLines: false });
      let rows = r.data; while (rows.length && rows[rows.length - 1].every(c => c === '')) rows.pop();
      const delim = r.meta.delimiter; const header = rows[0] || [], w = header.length;
      for (const e of r.errors) if (!/^(TooFewFields|TooManyFields)$/.test(e.code)) add('Error', e.row != null ? `Row ${e.row + 1}` : 'File', e.code === 'UndetectableDelimiter' ? 'Could not detect the delimiter (maybe a single-column file, or pick one above).' : e.message);
      if (header.some(x => x === '')) add('Warning', 'Header', `Empty header name in column ${header.map((x, i) => x === '' ? i + 1 : 0).filter(Boolean).join(', ')}.`);
      const dupes = [...new Set(header.filter((x, i) => x !== '' && header.indexOf(x) !== i))]; dupes.forEach(d => add('Error', 'Header', `Duplicate column name "${d}" (columns ${header.map((x, i) => x === d ? i + 1 : 0).filter(Boolean).join(', ')}).`));
      header.forEach((x, i) => { if (x !== x.trim()) add('Warning', `Header column ${i + 1}`, `Name "${x}" has leading or trailing spaces.`); });
      let ragged = 0, emptyRows = 0, spaces = 0;
      rows.slice(1).forEach((row, i) => {
        const ln = i + 2;
        if (row.every(c => c === '')) { emptyRows++; if (emptyRows <= 20) add('Warning', `Row ${ln}`, 'Empty row.'); return; }
        if (row.length !== w) { ragged++; if (ragged <= 100) add('Error', `Row ${ln}`, `Has ${row.length} field${row.length === 1 ? '' : 's'}, header has ${w}.`); }
        row.forEach(c => { if (c !== c.trim()) spaces++; });
      });
      if (ragged > 100) add('Error', 'Rows', `…and ${ragged - 100} more rows with the wrong number of fields.`);
      if (spaces) add('Info', 'Cells', `${spaces} cell${spaces === 1 ? '' : 's'} with leading or trailing spaces.`);
      const errors = issues.filter(x => x[0] === 'Error').length, warns = issues.filter(x => x[0] === 'Warning').length;
      clear(prev).append(
        h('div', { class: 'panel' }, errors ? h('b', { style: { color: 'var(--danger)' } }, `✗ ${errors} error${errors === 1 ? '' : 's'}${warns ? `, ${warns} warning${warns === 1 ? '' : 's'}` : ''}`) : h('b', { style: { color: 'var(--ok)' } }, warns ? `✓ No errors (${warns} warning${warns === 1 ? '' : 's'})` : '✓ This CSV is valid')),
        stats([['Rows (excl. header)', Math.max(0, rows.length - 1)], ['Columns (header)', w], ['Delimiter', DNAME[delim] || JSON.stringify(delim)], ['Rows with wrong width', ragged], ['Empty rows', emptyRows]]),
        issues.length ? h('div', { style: { marginTop: '12px' } }, table(['Severity', 'Where', 'Problem'], issues.slice(0, 300))) : '');
    };
    ta.addEventListener('input', debounce(run, 250)); dsel.addEventListener('change', run);
    root.append(fileDrop({ accept: '.csv,.tsv,.txt,text/csv', label: 'Drop a CSV file here, or paste below', onFiles: async ([f]) => { ta.value = await readText(f); run(); } }), field('CSV', ta), row(field('Delimiter', dsel)), prev); run();
  },

  'csv-formatter'(root) {
    const o = {
      delim: opt('Output delimiter', select([['', 'Same as input'], ...DELIMS], '')), quote: opt('Quoting', select([['min', 'Only when needed'], ['all', 'Quote every field']], 'min')),
      trim: opt('Trim', checkbox('Trim spaces in cells', true)), empty: opt('Empty', checkbox('Remove empty rows', true)), crlf: opt('Line end', checkbox('Windows line endings (CRLF)', false)),
      hdr: opt('Header', checkbox('Trim header names', true)), pad: opt('Pad', checkbox('Pad short rows with empty cells', true)),
    };
    textTool(root, {
      sample: 'id ; name ; note\n1;"Ada";  has  spaces  \n\n2;Alan;"said ""hi"""\n3;Grace\n', placeholder: 'Paste CSV…', inputLabel: 'CSV', outputLabel: 'Formatted CSV', options: o,
      fn: async (t, v) => {
        const P = await papa(); const r = P.parse(t.replace(/^\uFEFF/, ''), { skipEmptyLines: v.empty ? 'greedy' : false }); let rows = r.data;
        if (v.trim) rows = rows.map(x => x.map(c => c.trim())); if (v.hdr && rows.length) rows[0] = rows[0].map(c => c.trim());
        if (v.pad) { const w = Math.max(0, ...rows.map(x => x.length)); rows = rows.map(x => x.length < w ? x.concat(Array(w - x.length).fill('')) : x); }
        return P.unparse(rows, { delimiter: v.delim || r.meta.delimiter || ',', newline: v.crlf ? '\r\n' : '\n', quotes: v.quote === 'all' });
      },
    });
  },

  'tsv-to-csv'(root) { csvConvert(root, { from: '\t', to: ',', sample: 'id\tname\tcity\n1\tAda Lovelace\tLondon, UK\n2\tAlan "Prof" Turing\tWilmslow\n', fromLabel: 'TSV', toLabel: 'CSV', literalQuotes: true }); },
  'csv-to-tsv'(root) { csvConvert(root, { from: '', to: '\t', sample: 'id,name,city\n1,Ada Lovelace,"London, UK"\n2,Alan Turing,Wilmslow\n', fromLabel: 'CSV', toLabel: 'TSV' }); },
  'csv-delimiter-converter'(root) { csvConvert(root, { from: '', to: ';', sample: 'id,name,city\n1,Ada Lovelace,"London, UK"\n2,Alan Turing,Wilmslow\n', fromLabel: 'Input', toLabel: 'Output', chooseFrom: true, chooseTo: true }); },

  'csv-chart'(root) {
    let Chart, chart; const TYPES = [['bar', 'Bar'], ['line', 'Line'], ['pie', 'Pie'], ['doughnut', 'Doughnut'], ['scatter', 'Scatter'], ['histogram', 'Histogram']];
    const type = select(TYPES, 'bar'), xSel = colSelect(() => draw()), agg = select([['none', 'None (use rows as is)'], ['sum', 'Sum'], ['mean', 'Average'], ['count', 'Count rows'], ['min', 'Min'], ['max', 'Max']], 'sum');
    const bins = num(10, { min: 2, max: 100 }), maxPts = num(50, { min: 1, max: 1000 }), sortV = checkbox('Sort by value (largest first)', false), title = input({ placeholder: 'Chart title (optional)' });
    const ys = colChecks(() => draw(), 'none'); const cvWrap = h('div', { style: { position: 'relative', height: '400px' } }), cv = h('canvas'); cvWrap.append(cv);
    const err = errorBox(), info = h('p', { class: 'note' }); let S = null, lastNames = '';
    const palette = (n) => Array.from({ length: n }, (_, i) => `hsl(${(210 + i * 47) % 360}, 65%, 55%)`);
    const draw = async () => {
      if (!S || !S.headers.length) return; err.textContent = '';
      try {
        Chart = Chart || await lib.chart(); chart?.destroy();
        Chart.defaults.color = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim() || '#78716c';
        const xi = xSel.index, t = type.value, hdrs = S.headers; let cfg;
        const yIdx = ys.selected.length ? ys.selected : []; const num_ = (v) => { const n = parseFloat(String(v).replace(/,/g, '')); return isFinite(n) ? n : null; };
        if (t === 'histogram') {
          const vals = S.body.map(r => num_(r[xi])).filter(v => v !== null); if (!vals.length) throw new Error(`"${hdrs[xi]}" has no numbers to bin`);
          const hg = histogram(vals, Math.max(2, +bins.value || 10));
          cfg = { type: 'bar', data: { labels: hg.counts.map((_, i) => `${f4(hg.mn + i * hg.w)}–${f4(hg.mn + (i + 1) * hg.w)}`), datasets: [{ label: `Count of ${hdrs[xi]}`, data: hg.counts, backgroundColor: palette(1)[0], categoryPercentage: 1, barPercentage: 1 }] } };
        } else if (t === 'scatter') {
          if (!yIdx.length) throw new Error('Tick a Y column for the scatter plot');
          cfg = { type: 'scatter', data: { datasets: yIdx.map((yi, k) => ({ label: hdrs[yi], backgroundColor: palette(yIdx.length)[k], data: S.body.map(r => ({ x: num_(r[xi]), y: num_(r[yi]) })).filter(p => p.x !== null && p.y !== null).slice(0, 5000) })) }, options: { scales: { x: { title: { display: true, text: hdrs[xi] } } } } };
        } else {
          let labels, sets; const cap = Math.max(1, +maxPts.value || 50);
          if (agg.value === 'none') {
            if (!yIdx.length) throw new Error('Tick at least one Y column'); const rows = S.body.slice(0, cap);
            labels = rows.map(r => r[xi]); sets = yIdx.map(yi => ({ label: hdrs[yi], data: rows.map(r => num_(r[yi])) }));
          } else {
            const groups = new Map(); S.body.forEach(r => { const k = r[xi]; (groups.get(k) || groups.set(k, []).get(k)).push(r); });
            const yl = agg.value === 'count' ? [-1] : yIdx; if (!yl.length) throw new Error('Tick at least one Y column (or choose Count rows)');
            let keys = [...groups.keys()]; const ag = (rs, yi) => { if (yi < 0) return rs.length; const v = rs.map(r => num_(r[yi])).filter(x => x !== null); if (!v.length) return 0; return agg.value === 'sum' ? v.reduce((a, b) => a + b, 0) : agg.value === 'mean' ? v.reduce((a, b) => a + b, 0) / v.length : agg.value === 'min' ? Math.min(...v) : Math.max(...v); };
            if (sortV.checked) keys.sort((a, b) => ag(groups.get(b), yl[0]) - ag(groups.get(a), yl[0]));
            keys = keys.slice(0, cap); labels = keys; sets = yl.map(yi => ({ label: yi < 0 ? 'Count' : `${agg.value} of ${hdrs[yi]}`, data: keys.map(k => Math.round(ag(groups.get(k), yi) * 1e6) / 1e6) }));
          }
          const pie = t === 'pie' || t === 'doughnut';
          if (pie) sets = [{ ...sets[0], backgroundColor: palette(labels.length) }];
          else sets.forEach((d, k) => { d.backgroundColor = palette(sets.length)[k]; d.borderColor = palette(sets.length)[k]; });
          cfg = { type: t, data: { labels, datasets: sets } };
        }
        cfg.options = { responsive: true, maintainAspectRatio: false, animation: false, ...(cfg.options || {}), plugins: { legend: { display: t !== 'histogram' }, title: { display: !!title.value, text: title.value } } };
        chart = new Chart(cv, cfg); info.textContent = '';
      } catch (e) { err.textContent = e.message || String(e); }
    };
    onLeave(() => chart?.destroy());
    const inp = csvInput({ sample: 'month,revenue,cost,orders\nJan,12000,8000,120\nFeb,15500,9100,150\nMar,14800,9900,141\nApr,18200,11000,176\nMay,21000,12500,203\nJun,19800,12100,190\n', onChange: async (s) => {
      await papa(); S = s; const names = JSON.stringify(s.headers);
      const numericCols = s.headers.map((_, c) => ['integer', 'number'].includes(columnType(s.body.map(r => r[c])))).map((b, i) => b ? i : -1).filter(i => i >= 0);
      const catCol = s.headers.findIndex((_, c) => !numericCols.includes(c));
      xSel.set(s.headers, catCol >= 0 ? catCol : 0); ys.set(s.headers, () => { const f = numericCols.find(i => i !== (catCol >= 0 ? catCol : 0)); return f === undefined ? [] : [f]; });
      lastNames = names; draw();
    } });
    [type, agg, sortV].forEach(c => c.addEventListener('change', draw)); [bins, maxPts, title].forEach(c => c.addEventListener('input', debounce(draw, 200)));
    root.append(...inp.els,
      panel(row(field('Chart type', type), field('X axis / category', xSel.el), field('Aggregate', agg), field('Bins (histogram)', bins), field('Max points', maxPts), field('Title', title)), h('div', { style: { height: '10px' } }),
        h('div', { class: 'note', style: { marginBottom: '6px' } }, 'Y columns (values):'), ys.el, h('div', { style: { marginTop: '8px' } }, sortV)),
      err, h('div', { class: 'panel' }, cvWrap), actions(button('Download PNG', () => { const c2 = document.createElement('canvas'); c2.width = cv.width; c2.height = cv.height; const g = c2.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, c2.width, c2.height); g.drawImage(cv, 0, 0); c2.toBlob(b => b && download(b, 'chart.png')); }, 'primary')), info);
    inp.run();
  },

  /* ---------------- statistics ---------------- */
  'statistics-calculator'(root) {
    const ta = textarea({ value: '12, 15, 11, 18, 22, 15, 30, 14, 15, 19, 100', rows: 5, placeholder: 'Numbers separated by commas, spaces or new lines' }), res = h('div');
    const run = () => {
      const { vals, bad } = parseNumbers(ta.value); const d = describe(vals);
      if (!d) { clear(res).append(note('Enter some numbers.')); return; }
      clear(res).append(
        stats([['Count', d.n], ['Sum', f4(d.sum)], ['Mean', f4(d.mean)], ['Median', f4(d.median)], ['Mode', d.modes.length ? d.modes.map(f4).join(', ') + ` (×${d.modeCount})` : 'none'], ['Min', f4(d.min)], ['Max', f4(d.max)], ['Range', f4(d.range)],
          ['Std dev (sample)', f4(d.sdS)], ['Std dev (population)', f4(d.sdP)], ['Variance (sample)', f4(d.varS)], ['Variance (population)', f4(d.varP)], ['Q1 (25%)', f4(d.q1)], ['Q3 (75%)', f4(d.q3)], ['IQR', f4(d.iqr)],
          ['Std error', f4(d.sem)], ['Coeff. of variation', isFinite(d.cv) ? (d.cv * 100).toFixed(2) + '%' : '-'], ['Skewness', f4(d.skew)], ['Excess kurtosis', f4(d.kurt)], ['Geometric mean', f4(d.gmean)]]),
        h('div', { style: { height: '12px' } }), h('b', {}, `Outliers (outside ${f4(d.lf)} … ${f4(d.uf)}, 1.5 × IQR): ${d.outliers.length}`), d.outliers.length ? h('p', { class: 'mono' }, d.outliers.map(f4).join(', ')) : note('None.'),
        bad ? note(`${bad} non-numeric item${bad === 1 ? '' : 's'} ignored.`) : '', h('div', { style: { margin: '10px 0 4px' } }, h('b', {}, 'Sorted values')), h('pre', { class: 'out' }, d.a.map(f4).join(', ')), actions(copyBtn(() => `n=${d.n}\nmean=${d.mean}\nmedian=${d.median}\nsd(sample)=${d.sdS}\nsd(pop)=${d.sdP}`, 'Copy summary')));
    };
    ta.addEventListener('input', run);
    root.append(fileDrop({ accept: '.txt,.csv', label: 'Drop a .txt or .csv of numbers here (optional)', onFiles: async ([f]) => { ta.value = await readText(f); run(); } }), field('Numbers', ta), res); run();
  },

  'standard-deviation'(root) {
    const ta = textarea({ value: '600, 470, 170, 430, 300', rows: 4, placeholder: 'Numbers separated by commas, spaces or new lines' }), res = h('div');
    const run = () => {
      const { vals, bad } = parseNumbers(ta.value); const d = describe(vals);
      if (!d) { clear(res).append(note('Enter some numbers.')); return; }
      const raw = vals;
      clear(res).append(stats([['Count (n)', d.n], ['Mean', f4(d.mean)], ['Sample std dev (s)', f4(d.sdS)], ['Population std dev (σ)', f4(d.sdP)], ['Sample variance (s²)', f4(d.varS)], ['Population variance (σ²)', f4(d.varP)], ['Std error of mean', f4(d.sem)], ['Sum of squares', f4(raw.reduce((a, x) => a + (x - d.mean) ** 2, 0))]]),
        h('div', { style: { height: '12px' } }), h('b', {}, 'Working'), table(['Value x', 'x − mean', '(x − mean)²'], raw.slice(0, 200).map(x => [f4(x), f4(x - d.mean), f4((x - d.mean) ** 2)])),
        note(`Sample: s = √(Σ(x − mean)² / (n − 1)) = √(${f4(raw.reduce((a, x) => a + (x - d.mean) ** 2, 0))} / ${d.n - 1}). Population divides by n = ${d.n}.`), bad ? note(`${bad} non-numeric item${bad === 1 ? '' : 's'} ignored.`) : '');
    };
    ta.addEventListener('input', run); root.append(field('Numbers', ta), res); run();
  },

  'percentile-calculator'(root) {
    const ta = textarea({ value: '12, 15, 11, 18, 22, 15, 30, 14, 15, 19', rows: 4 }), pcts = input({ value: '10, 25, 50, 75, 90' }), method = select([['inc', 'Linear interpolation (Excel PERCENTILE.INC)'], ['exc', 'Exclusive (Excel PERCENTILE.EXC)'], ['nearest', 'Nearest rank']], 'inc'), xv = num(15), res = h('div');
    const run = () => {
      const { vals } = parseNumbers(ta.value); if (!vals.length) { clear(res).append(note('Enter some numbers.')); return; }
      const a = [...vals].sort((x, y) => x - y), m = method.value, Q = (p) => quantile(a, p / 100, m);
      const ps = pcts.value.split(/[\s,;]+/).map(parseFloat).filter(x => isFinite(x) && x >= 0 && x <= 100);
      const x = parseFloat(xv.value), below = a.filter(v => v < x).length, eq = a.filter(v => v === x).length, rank = isFinite(x) ? (below + 0.5 * eq) / a.length * 100 : NaN;
      const iqr = Q(75) - Q(25);
      clear(res).append(stats([['Min', f4(a[0])], ['Q1 (25th)', f4(Q(25))], ['Median (50th)', f4(Q(50))], ['Q3 (75th)', f4(Q(75))], ['Max', f4(a[a.length - 1])], ['IQR', f4(iqr)], ['Lower fence', f4(Q(25) - 1.5 * iqr)], ['Upper fence', f4(Q(75) + 1.5 * iqr)]]),
        h('div', { style: { height: '12px' } }), h('b', {}, 'Your percentiles'), table(['Percentile', 'Value'], ps.map(p => [`P${p}`, f4(Q(p))])),
        h('div', { style: { height: '12px' } }), h('p', {}, `Percentile rank of ${f4(x)}: `, h('b', {}, isFinite(rank) ? rank.toFixed(1) + '%' : '-'), h('span', { class: 'note' }, ` (${below} below, ${eq} equal, of ${a.length})`)),
        h('b', {}, 'Percentile table'),
        table(['Percentile', 'Value'], [1, 5, 10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 99].map(p => [`P${p}`, f4(Q(p))])));
    };
    [ta, pcts, xv].forEach(c => c.addEventListener('input', run)); method.addEventListener('change', run);
    root.append(field('Numbers', ta), panel(row(field('Percentiles to find (0–100)', pcts), field('Method', method), field('Percentile rank of value', xv))), res); run();
  },

  /* ---------------- generators ---------------- */
  'mock-data-generator'(root) { mockTool(root, { formats: [['json', 'JSON'], ['csv', 'CSV'], ['sql', 'SQL INSERT'], ['ts', 'TypeScript'], ['ndjson', 'JSON Lines']], def: 'json' }); },
  'mock-csv'(root) { mockTool(root, { formats: [['csv', 'CSV']], def: 'csv' }); },
};
