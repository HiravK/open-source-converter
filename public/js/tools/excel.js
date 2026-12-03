// Excel tools (browser-only, SheetJS). All 36 "excel" slugs. Everything runs locally; files never leave the device.

/* ====================================================================
   PURE HELPERS (no DOM) - unit-tested in node
   ==================================================================== */
const DAY = 86400000;
const pad2 = (n) => String(n).padStart(2, '0');
const COLLATOR = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function colToNum(s) {
  s = String(s).trim().toUpperCase();
  if (!/^[A-Z]{1,5}$/.test(s)) return NaN;
  let n = 0; for (const c of s) n = n * 26 + c.charCodeAt(0) - 64; return n;
}
export function numToCol(n) {
  n = Math.floor(n); if (!(n >= 1)) return '';
  let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = (n - 1 - r) / 26; } return s;
}

/** Cell -> display string. Dates use local getters (SheetJS builds Dates so local getters show the sheet's value). */
export function dateStr(d) {
  if (!(d instanceof Date) || isNaN(d)) return '';
  const date = `${String(d.getFullYear()).padStart(4, '0')}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const H = d.getHours(), M = d.getMinutes(), S = d.getSeconds();
  if (!H && !M && !S) return date;
  return `${date} ${pad2(H)}:${pad2(M)}${S ? ':' + pad2(S) : ''}`;
}
export function cs(v) {
  if (v == null) return '';
  if (v instanceof Date) return dateStr(v);
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  return String(v);
}
export const isBlank = (v) => v == null || (typeof v === 'string' && v.trim() === '');

/** Make unique, non-empty header names from a first row. */
export function makeHeaders(first, width) {
  const seen = new Map(), out = [];
  for (let i = 0; i < width; i++) {
    let name = cs(first ? first[i] : '').trim() || `Column ${numToCol(i + 1)}`;
    const k = name.toLowerCase();
    if (seen.has(k)) { const n = seen.get(k) + 1; seen.set(k, n); name = `${name} (${n})`; } else seen.set(k, 1);
    out.push(name);
  }
  return out;
}
export function sheetView(rows, header) {
  let width = 0; for (const r of rows) if (r.length > width) width = r.length;
  if (header && rows.length) return { headers: makeHeaders(rows[0], width), data: rows.slice(1), width };
  return { headers: Array.from({ length: width }, (_, i) => `Column ${numToCol(i + 1)}`), data: rows, width };
}

/* ---- Excel date serials ---- */
export function serialToParts(serial, is1904 = false) {
  if (typeof serial !== 'number' || !isFinite(serial) || serial < 0) return null;
  let days = Math.floor(serial), secs = Math.round((serial - days) * 86400);
  if (secs >= 86400) { days++; secs -= 86400; }
  if (days > (is1904 ? 2957003 : 2958465)) return null;
  const H = Math.floor(secs / 3600), Mi = Math.floor((secs % 3600) / 60), S = secs % 60;
  if (!is1904) {
    if (days === 0) return { y: 1900, m: 1, d: 0, H, Mi, S, fake: 'zero', dow: null };
    if (days === 60) return { y: 1900, m: 2, d: 29, H, Mi, S, fake: 'leap', dow: null };
  }
  const base = is1904 ? Date.UTC(1904, 0, 1) + days * DAY : (days < 60 ? Date.UTC(1899, 11, 31) : Date.UTC(1899, 11, 30)) + days * DAY;
  const dt = new Date(base);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), H, Mi, S, fake: null, dow: (!is1904 && days < 60) ? null : dt.getUTCDay() };
}
export function partsToText(p) {
  const date = `${String(p.y).padStart(4, '0')}-${pad2(p.m)}-${pad2(p.d)}`;
  return (p.H || p.Mi || p.S) ? `${date} ${pad2(p.H)}:${pad2(p.Mi)}:${pad2(p.S)}` : date;
}
export function partsToSerial(y, m, d, H = 0, Mi = 0, S = 0, is1904 = false) {
  if (![y, m, d, H, Mi, S].every(Number.isFinite)) return null;
  if (m < 1 || m > 12 || d < 1 || H < 0 || H > 23 || Mi < 0 || Mi > 59 || S < 0 || S > 59) return null;
  let days;
  if (!is1904 && y === 1900 && m === 2 && d === 29) days = 60; // Excel's phantom day
  else {
    const t = new Date(Date.UTC(2000, m - 1, d)); t.setUTCFullYear(y);
    if (t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null; // e.g. 31 Feb
    if (is1904) { days = (t.getTime() - Date.UTC(1904, 0, 1)) / DAY; }
    else { days = (t.getTime() - Date.UTC(1899, 11, 30)) / DAY; if (days <= 60) days -= 1; }
  }
  if (days < 0 || days > (is1904 ? 2957003 : 2958465)) return null;
  return Number((days + (H * 3600 + Mi * 60 + S) / 86400).toPrecision(15));
}
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12, january: 1, february: 2, march: 3, april: 4, june: 6, july: 7, august: 8, september: 9, october: 10, november: 11, december: 12 };
/** Parse a date/time text. slash: 'dmy' | 'mdy'. Returns {y,m,d,H,Mi,S} or {timeOnly:true,...} or null. */
export function parseDateText(s, slash = 'dmy') {
  s = String(s).trim().replace(/\s+/g, ' '); if (!s) return null;
  const tm = (str) => { const m = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?\s*(am|pm)?$/i); if (!m) return null; let H = +m[1]; const ap = (m[4] || '').toLowerCase(); if (ap === 'pm' && H < 12) H += 12; if (ap === 'am' && H === 12) H = 0; return { H, Mi: +m[2], S: +(m[3] || 0) }; };
  let m;
  if ((m = s.match(/^(\d{1,2}:\d{2}.*)$/)) && tm(s)) return { timeOnly: true, y: 0, m: 0, d: 0, ...tm(s) };
  let datePart = s, time = { H: 0, Mi: 0, S: 0 };
  const sp = s.match(/^(.*?)(?:[ T](\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:am|pm)?))Z?$/i);
  if (sp) { datePart = sp[1]; time = tm(sp[2]); if (!time) return null; }
  if ((m = datePart.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) return { y: +m[1], m: +m[2], d: +m[3], ...time };
  if ((m = datePart.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/))) {
    let y = +m[3]; if (m[3].length === 2) y += y < 30 ? 2000 : 1900;
    const a = +m[1], b = +m[2];
    return slash === 'mdy' ? { y, m: a, d: b, ...time } : { y, m: b, d: a, ...time };
  }
  if ((m = datePart.match(/^(\d{1,2})(?:st|nd|rd|th)?[ -]([A-Za-z]{3,9})\.?,?[ -](\d{4}|\d{2})$/)) && MONTHS[m[2].toLowerCase()]) {
    let y = +m[3]; if (m[3].length === 2) y += y < 30 ? 2000 : 1900; return { y, m: MONTHS[m[2].toLowerCase()], d: +m[1], ...time };
  }
  if ((m = datePart.match(/^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/)) && MONTHS[m[1].toLowerCase()]) return { y: +m[3], m: MONTHS[m[1].toLowerCase()], d: +m[2], ...time };
  return null;
}

/* ---- Number cleaning ---- */
const CURRENCY = /₹|\$|€|£|¥|₩|₽|฿|₺|\bUS\$|\bRs\.?(?=\s|\d|\(|-|$)|\b(?:INR|USD|EUR|GBP|AUD|CAD|SGD|AED|JPY)\b/gi;
const SUFFIX = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, mm: 1e6, mil: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, l: 1e5, lac: 1e5, lacs: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7 };
function resolveSeparators(core, pref) {
  const dots = (core.match(/\./g) || []).length, commas = (core.match(/,/g) || []).length;
  if (pref === 'dot') { if (dots > 1 || core.lastIndexOf(',') > core.lastIndexOf('.') && dots) return null; return core.replace(/,/g, ''); }
  if (pref === 'comma') { if (commas > 1 || (commas && core.lastIndexOf('.') > core.lastIndexOf(','))) return null; return core.replace(/\./g, '').replace(',', '.'); }
  if (dots && commas) {
    const lastDot = core.lastIndexOf('.'), lastComma = core.lastIndexOf(',');
    if (lastDot > lastComma) { return core.replace(/,/g, ''); }
    return core.replace(/\./g, '').replace(',', '.');
  }
  if (commas) {
    if (commas > 1) return core.replace(/,/g, '');
    const [a, b] = core.split(',');
    if (b.length === 3 && a.length >= 1 && a.length <= 3 && a !== '0') return a + b; // 1,234 -> 1234
    return a + '.' + b; // 12,5 -> 12.5
  }
  if (dots > 1) { const parts = core.split('.'); return parts.slice(1).every(p => p.length === 3) ? parts.join('') : null; }
  return core;
}
/** o: { decimal:'auto'|'dot'|'comma', percent:'fraction'|'number', suffixes:boolean } -> {ok, value, kind} */
export function cleanNumber(input, o = {}) {
  if (typeof input === 'number') return { ok: isFinite(input), value: input, kind: 'number' };
  if (input instanceof Date || typeof input === 'boolean') return { ok: false, kind: 'text' };
  let s = String(input ?? '').replace(/[   ​]/g, ' ').replace(/[−–—]/g, '-').trim();
  if (!s) return { ok: true, value: '', kind: 'blank' };
  if (/^[+-]?(\d+\.?\d*|\.\d+)[eE][+-]?\d+$/.test(s)) { const v = Number(s); return { ok: isFinite(v), value: v, kind: 'number' }; }
  s = s.replace(CURRENCY, ' ').trim();
  let neg = false, pct = false, mult = 1, guard = 0, mm;
  while (guard++ < 6) {
    let changed = false;
    if (/^\(.*\)$/.test(s)) { neg = !neg; s = s.slice(1, -1).trim(); changed = true; }
    if (/^[+-]/.test(s)) { if (s[0] === '-') neg = !neg; s = s.slice(1).trim(); changed = true; }
    if (/-$/.test(s)) { neg = !neg; s = s.slice(0, -1).trim(); changed = true; }
    if (/%$/.test(s)) { pct = true; s = s.slice(0, -1).trim(); changed = true; }
    else if (/^%/.test(s)) { pct = true; s = s.slice(1).trim(); changed = true; }
    if (o.suffixes && (mm = s.match(/^(.*?\d)\s*([A-Za-z]+)$/)) && SUFFIX[mm[2].toLowerCase()]) { mult *= SUFFIX[mm[2].toLowerCase()]; s = mm[1].trim(); changed = true; }
    if (!changed) break;
  }
  s = s.replace(/(\d)[ ']+(?=\d)/g, '$1'); // "1 234 567" / "1'234" grouping
  if (!/^(\d[\d.,]*|[.,]\d+)$/.test(s)) return { ok: false, kind: 'text' };
  const norm = resolveSeparators(s, o.decimal || 'auto');
  if (norm == null || !/^\d*\.?\d+$|^\d+\.$/.test(norm)) return { ok: false, kind: 'text' };
  let v = Number(norm) * mult;
  if (pct && (o.percent || 'fraction') === 'fraction') v = v / 100;
  v = Number(v.toPrecision(15));
  if (neg) v = -v;
  return { ok: true, value: v, kind: pct ? 'percent' : 'number' };
}
/** Lenient numeric read for aggregation; NaN if not numeric. */
export function toNum(v) {
  if (typeof v === 'number') return v;
  if (v == null || v === '' || v instanceof Date || typeof v === 'boolean') return NaN;
  const r = cleanNumber(v, { percent: 'number' });
  return r.ok && r.kind !== 'blank' ? r.value : NaN;
}

/* ---- Aggregation / pivot ---- */
export const AGGS = [['sum', 'Sum'], ['count', 'Count'], ['avg', 'Average'], ['min', 'Min'], ['max', 'Max'], ['distinct', 'Count distinct']];
function newAcc(agg) { return { hit: 0, n: 0, sum: 0, min: Infinity, max: -Infinity, set: agg === 'distinct' ? new Set() : null, cnt: 0 }; }
function accAdd(a, raw, num) {
  a.hit++;
  if (!isBlank(raw)) { a.cnt++; if (a.set) a.set.add(cs(raw).trim().toLowerCase()); }
  if (num === num) { a.n++; a.sum += num; if (num < a.min) a.min = num; if (num > a.max) a.max = num; }
}
function accVal(a, agg) {
  if (!a || !a.hit) return '';
  switch (agg) {
    case 'sum': return Number(a.sum.toPrecision(15));
    case 'count': return a.cnt;
    case 'distinct': return a.set.size;
    case 'avg': return a.n ? Number((a.sum / a.n).toPrecision(15)) : '';
    case 'min': return a.n ? a.min : '';
    case 'max': return a.n ? a.max : '';
  }
  return '';
}
export const aggVal = accVal;
export const makeAcc = newAcc; export const addAcc = accAdd;
function sortKeys(keys, sort) { if (sort === 'asc') return keys.sort((a, b) => COLLATOR.compare(a.label, b.label)); if (sort === 'desc') return keys.sort((a, b) => COLLATOR.compare(b.label, a.label)); return keys; }
/** valIdx -1 = count rows. colIdx -1 = no column field. */
export function pivotCompute(data, rowIdx, colIdx, valIdx, agg, sort = 'asc') {
  const rowMap = new Map(), colMap = new Map(), cells = new Map();
  const rowAcc = new Map(), colAcc = new Map(), grand = newAcc(agg);
  const lab = (v) => { const t = cs(v).trim(); return t === '' ? '(blank)' : t; };
  for (const r of data) {
    const rl = lab(r[rowIdx]), rk = rl.toLowerCase();
    const cl = colIdx >= 0 ? lab(r[colIdx]) : '', ck = cl.toLowerCase();
    const raw = valIdx >= 0 ? r[valIdx] : 1, num = valIdx >= 0 ? toNum(raw) : 1;
    if (!rowMap.has(rk)) rowMap.set(rk, { key: rk, label: rl });
    if (colIdx >= 0 && !colMap.has(ck)) colMap.set(ck, { key: ck, label: cl });
    const ckey = rk + '\u0001' + ck;
    let a = cells.get(ckey); if (!a) cells.set(ckey, a = newAcc(agg)); accAdd(a, raw, num);
    let ra = rowAcc.get(rk); if (!ra) rowAcc.set(rk, ra = newAcc(agg)); accAdd(ra, raw, num);
    if (colIdx >= 0) { let ca = colAcc.get(ck); if (!ca) colAcc.set(ck, ca = newAcc(agg)); accAdd(ca, raw, num); }
    accAdd(grand, raw, num);
  }
  const rowKeys = sortKeys([...rowMap.values()], sort), colKeys = sortKeys([...colMap.values()], sort);
  return {
    rowKeys, colKeys, agg,
    cell: (rk, ck) => accVal(cells.get(rk.key + '\u0001' + (ck ? ck.key : '')), agg),
    rowTotal: (rk) => accVal(rowAcc.get(rk.key), agg),
    colTotal: (ck) => accVal(colAcc.get(ck.key), agg),
    grand: accVal(grand, agg),
  };
}
export function pivotToRows(p, { rowName, colName, totals = true, valName = '' }) {
  const hasCols = p.colKeys.length > 0;
  const head = [rowName, ...(hasCols ? p.colKeys.map(c => c.label) : [valName || 'Value'])];
  if (hasCols && totals) head.push('Grand total');
  const rows = [head];
  for (const rk of p.rowKeys) {
    const r = [rk.label];
    if (hasCols) { for (const ck of p.colKeys) r.push(p.cell(rk, ck)); if (totals) r.push(p.rowTotal(rk)); }
    else r.push(p.rowTotal(rk));
    rows.push(r);
  }
  if (totals) {
    const r = ['Grand total'];
    if (hasCols) { for (const ck of p.colKeys) r.push(p.colTotal(ck)); r.push(p.grand); } else r.push(p.grand);
    rows.push(r);
  }
  return rows;
}

/* ---- Join (VLOOKUP) ---- */
export const normKey = (v, ci, trim) => { let s = cs(v); if (trim) s = s.trim(); if (ci) s = s.toLowerCase(); return s; };
export function joinTables({ left, right, lk, rk, take, mode = 'left', ci = true, trim = true, multi = 'first' }) {
  const map = new Map();
  for (let i = 0; i < right.length; i++) {
    const k = normKey(right[i][rk], ci, trim); if (k === '') continue;
    const arr = map.get(k); if (arr) arr.push(i); else map.set(k, [i]);
  }
  const rows = [], unmatchedLeft = [], usedRight = new Set(); let matched = 0, dupRightKeys = 0;
  for (const [, arr] of map) if (arr.length > 1) dupRightKeys++;
  for (const l of left) {
    const k = normKey(l[lk], ci, trim), hit = k === '' ? null : map.get(k);
    if (!hit) { unmatchedLeft.push(l); if (mode === 'left') rows.push([...l, ...take.map(() => '')]); continue; }
    matched++;
    const use = multi === 'all' ? hit : [hit[0]];
    for (const ri of use) { usedRight.add(ri); const r = right[ri]; rows.push([...l, ...take.map(c => r[c] ?? '')]); }
  }
  let rightKeysUnused = 0; for (const [, arr] of map) if (!arr.some(i => usedRight.has(i))) rightKeysUnused++;
  return { rows, unmatchedLeft, matched, unmatched: unmatchedLeft.length, dupRightKeys, rightKeysUnused };
}

/* ---- Compare ---- */
const sameVal = (a, b, trim) => {
  if (typeof a === 'number' && typeof b === 'number') return a === b;
  const x = cs(a), y = cs(b);
  return trim ? x.trim() === y.trim() : x === y;
};
export function diffTables(A, B, keyNames, { trim = true, ci = false } = {}) {
  const norm = (s) => String(s).trim().toLowerCase();
  const bIdx = new Map(B.headers.map((hd, i) => [norm(hd), i]));
  const common = []; // [nameA, ia, ib]
  const onlyA = [], onlyB = [];
  A.headers.forEach((hd, ia) => { const ib = bIdx.get(norm(hd)); if (ib == null) onlyA.push(hd); else common.push([hd, ia, ib]); });
  const aSet = new Set(A.headers.map(norm)); B.headers.forEach(hd => { if (!aSet.has(norm(hd))) onlyB.push(hd); });
  const keyCols = keyNames.map(n => common.find(c => norm(c[0]) === norm(n))).filter(Boolean);
  if (keyNames.length && keyCols.length !== keyNames.length) throw new Error('A key column is missing from one of the files (columns are matched by header name).');
  const mkKeyer = (side) => {
    const seen = new Map();
    return (row, i) => {
      if (!keyCols.length) return String(i);
      const k = keyCols.map(c => normKey(row[side === 'A' ? c[1] : c[2]], ci, trim)).join('\u0001');
      const n = (seen.get(k) || 0) + 1; seen.set(k, n); return k + '\u0002' + n;
    };
  };
  const ka = mkKeyer('A'), kb = mkKeyer('B');
  const aMap = new Map(); let dupKeys = 0;
  A.data.forEach((r, i) => { const k = ka(r, i); if (keyCols.length && !k.endsWith('\u00021')) dupKeys++; aMap.set(k, i); });
  const added = [], changed = []; const seenA = new Set(); let unchanged = 0;
  B.data.forEach((r, j) => {
    const k = kb(r, j), i = aMap.get(k);
    if (i == null) { added.push(r); return; }
    seenA.add(k);
    const ar = A.data[i]; let diff = false;
    const keyVals = keyCols.length ? keyCols.map(c => ar[c[1]]) : [i + 1];
    for (const c of common) {
      if (keyCols.includes(c)) continue;
      const [name, ia, ib] = c;
      if (!sameVal(ar[ia], r[ib], trim)) { diff = true; changed.push({ key: keyVals, col: name, oldV: ar[ia], newV: r[ib] }); }
    }
    if (!diff) unchanged++;
  });
  const removed = []; for (const [k, i] of aMap) if (!seenA.has(k)) removed.push(A.data[i]); // Map keeps A's order
  return { added, removed, changed, unchanged, common, onlyA, onlyB, keyCols, dupKeys };
}

/* ---- Sorting / filtering ---- */
export function cmpVals(a, b) {
  const ba = isBlank(a), bb = isBlank(b);
  if (ba || bb) return ba && bb ? 0 : ba ? 1 : -1; // blanks last (ascending)
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  if (a instanceof Date && b instanceof Date) return a - b;
  const na = typeof a === 'number', nb = typeof b === 'number';
  if (na !== nb) return na ? -1 : 1;
  const x = toNum(a), y = toNum(b);
  if (x === x && y === y) return x - y;
  return COLLATOR.compare(cs(a), cs(b));
}
export const FILTER_OPS = [['contains', 'contains'], ['notcontains', 'does not contain'], ['eq', 'equals'], ['neq', 'does not equal'], ['starts', 'starts with'], ['ends', 'ends with'], ['gt', '> greater than'], ['gte', '>= at least'], ['lt', '< less than'], ['lte', '<= at most'], ['empty', 'is empty'], ['notempty', 'is not empty'], ['regex', 'matches regex']];
export function makeFilter(op, val, matchCase = false) {
  const v = matchCase ? String(val) : String(val).toLowerCase();
  const t = (x) => { const s = cs(x); return matchCase ? s : s.toLowerCase(); };
  const nv = toNum(val);
  const cmp = (x, f) => { const nx = toNum(x); if (nx === nx && nv === nv) return f(nx, nv); return f(COLLATOR.compare(cs(x), String(val)), 0); };
  switch (op) {
    case 'contains': return x => t(x).includes(v);
    case 'notcontains': return x => !t(x).includes(v);
    case 'eq': return x => { const nx = toNum(x); return (nx === nx && nv === nv && String(val).trim() !== '') ? nx === nv : t(x).trim() === v.trim(); };
    case 'neq': return x => { const nx = toNum(x); return !((nx === nx && nv === nv && String(val).trim() !== '') ? nx === nv : t(x).trim() === v.trim()); };
    case 'starts': return x => t(x).startsWith(v);
    case 'ends': return x => t(x).endsWith(v);
    case 'gt': return x => !isBlank(x) && cmp(x, (p, q) => p > q);
    case 'gte': return x => !isBlank(x) && cmp(x, (p, q) => p >= q);
    case 'lt': return x => !isBlank(x) && cmp(x, (p, q) => p < q);
    case 'lte': return x => !isBlank(x) && cmp(x, (p, q) => p <= q);
    case 'empty': return x => isBlank(x);
    case 'notempty': return x => !isBlank(x);
    case 'regex': { const re = new RegExp(val, matchCase ? '' : 'i'); return x => re.test(cs(x)); }
  }
  return () => true;
}

/* ---- Misc ---- */
export function toCSV(rows, { delim = ',', bom = false, eol = '\r\n' } = {}) {
  const q = new RegExp(`[${delim === '\t' ? '\\t' : delim.replace(/[\\\]^-]/g, '\\$&')}"\\r\\n]`);
  const lines = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i], parts = new Array(r.length);
    for (let j = 0; j < r.length; j++) { const s = cs(r[j]); parts[j] = q.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
    lines[i] = parts.join(delim);
  }
  return (bom ? '﻿' : '') + lines.join(eol) + eol;
}
export function safeName(s, max = 80) { return String(s).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, max) || 'file'; }
export function safeSheetName(s) { return String(s).replace(/[\\/?*:[\]]/g, '_').replace(/^'+|'+$/g, '').trim().slice(0, 31) || 'Sheet'; }
export function uniqueName(used, name, ci = true) {
  const m = name.match(/^(.*?)(\.[A-Za-z0-9]{1,5})?$/), stem = m[1], ex = m[2] || '';
  let cand = name, n = 1; const key = (x) => ci ? x.toLowerCase() : x;
  while (used.has(key(cand))) { n++; cand = `${stem} (${n})${ex}`; }
  used.add(key(cand)); return cand;
}
export function uniqueSheetName(used, name) {
  let base = safeSheetName(name), cand = base, n = 1;
  while (used.has(cand.toLowerCase())) { n++; const suf = ` (${n})`; cand = base.slice(0, 31 - suf.length) + suf; }
  used.add(cand.toLowerCase()); return cand;
}
/** Align several tables by header name (case-insensitive). Returns {headers, rows}. */
export function stackTables(items, { source = true, sourceName = 'Source' } = {}) {
  const idx = new Map(), headers = [];
  for (const it of items) for (const hd of it.headers) { const k = hd.trim().toLowerCase(); if (!idx.has(k)) { idx.set(k, headers.length); headers.push(hd); } }
  const rows = [];
  for (const it of items) {
    const map = it.headers.map(hd => idx.get(hd.trim().toLowerCase()));
    for (const r of it.data) {
      const o = new Array(headers.length + (source ? 1 : 0)).fill('');
      if (source) o[0] = it.label;
      for (let j = 0; j < map.length; j++) if (j < r.length) o[map[j] + (source ? 1 : 0)] = r[j];
      rows.push(o);
    }
  }
  return { headers: source ? [sourceName, ...headers] : headers, rows };
}
export function splitText(text, delim, { trim = true, collapse = false, max = 0 } = {}) {
  let parts = String(text).split(delim);
  if (collapse) parts = parts.filter(x => x !== '');
  if (max > 0 && parts.length > max) parts = [...parts.slice(0, max - 1), parts.slice(max - 1).join(delim)];
  return trim ? parts.map(x => x.trim()) : parts;
}
export function properCase(s) { return s.toLowerCase().replace(/(^|[\s\-'(/])([a-zÀ-ɏ])/g, (m, a, b) => a + b.toUpperCase()); }
export function tidyText(s, o) {
  if (typeof s !== 'string') return s;
  let t = s;
  if (o.invisible) t = t.replace(/[​-‍﻿­]/g, '').replace(/[   ]/g, ' ');
  if (o.breaks) t = t.replace(/[\r\n\t]+/g, ' ');
  if (o.collapse) t = t.replace(/ {2,}/g, ' ');
  if (o.trim) t = t.trim();
  if (o.case === 'upper') t = t.toUpperCase(); else if (o.case === 'lower') t = t.toLowerCase(); else if (o.case === 'proper') t = properCase(t);
  return t;
}
export function sampleIndices(n, k) { // partial Fisher-Yates using a numeric array
  const idx = new Uint32Array(n); for (let i = 0; i < n; i++) idx[i] = i;
  const rnd = new Uint32Array(Math.min(k, n)); crypto.getRandomValues(rnd);
  for (let i = 0; i < rnd.length; i++) { const j = i + Math.floor(rnd[i] / 4294967296 * (n - i)); const t = idx[i]; idx[i] = idx[j]; idx[j] = t; }
  return Array.from(idx.subarray(0, Math.min(k, n)));
}

/* ====================================================================
   UI HELPERS
   ==================================================================== */
import { h, panel, row, cols, field, input, num, textarea, select, checkbox, button, copyBtn, actions, out, note, kv, table, stats, fileDrop, download, errorBox, busy, baseName, ext, fmtBytes, fmt, toast, clear, debounce, copy, onLeave } from '../ui.js';
import { lib, pdfFonts } from '../libs.js';

const ACCEPT = '.xlsx,.xlsm,.xls,.ods,.csv,.tsv';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PREVIEW_ROWS = 200;
const AUTO_LIMIT = 50000; // above this many rows, options do not re-run automatically
const disp = (v) => { const s = cs(v); return s.length > 160 ? s.slice(0, 160) + '…' : s; };
const addAll = (el, ...kids) => { el.append(...kids.flat(Infinity).filter(k => k != null && k !== false)); return el; };
const plural = (n, w) => `${fmt(n, 0)} ${w}${n === 1 ? '' : 's'}`;

/** Turn CSV text cells into numbers (plain numerals only, no leading zeros) and ISO dates into Dates. */
function autoType(rows) {
  for (const r of rows) for (let j = 0; j < r.length; j++) {
    const v = r[j]; if (typeof v !== 'string' || !v) continue;
    const c = v.charCodeAt(0);
    if (c > 57 || (c < 48 && c !== 45 && c !== 46)) continue; // quick reject
    if (/^-?(0|[1-9]\d{0,14})(\.\d{1,10})?$/.test(v)) r[j] = Number(v);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { const d = new Date(+v.slice(0, 4), +v.slice(5, 7) - 1, +v.slice(8, 10)); if (d.getMonth() === +v.slice(5, 7) - 1) r[j] = d; }
  }
}
/** Read any spreadsheet file into { XLSX, wb, sheets:[{name, rows, hidden}], file, base }. */
async function loadWorkbook(file, o = {}) {
  const XLSX = await lib.xlsx();
  const e = ext(file.name);
  const isText = ['csv', 'tsv', 'txt'].includes(e);
  let wb;
  try {
    if (isText) {
      const text = (await file.text()).replace(/^﻿/, '');
      wb = XLSX.read(text, { type: 'string', cellDates: true, raw: true, FS: o.fs || (e === 'tsv' ? '\t' : undefined) });
    } else wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true, cellFormula: !!o.formulas });
  } catch (err) {
    throw new Error(`"${file.name}" could not be read (${/password|encrypt/i.test(err.message || '') ? 'it looks password-protected' : 'is it a valid spreadsheet?'}).`);
  }
  if (!wb.SheetNames.length) throw new Error(`"${file.name}" contains no sheets.`);
  const wsMeta = wb.Workbook?.Sheets || [];
  const sheets = wb.SheetNames.map((name, i) => {
    const ws = wb.Sheets[name];
    const rows = ws && ws['!ref'] ? XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true, blankrows: true }) : [];
    while (rows.length && rows[rows.length - 1].every(isBlank)) rows.pop();
    if (isText && o.typed !== false) autoType(rows);
    return { name, rows, hidden: !!wsMeta[i]?.Hidden };
  });
  return { XLSX, wb, sheets, file, base: baseName(file.name) };
}
const dims = (rows) => { let w = 0; for (const r of rows) if (r.length > w) w = r.length; return [rows.length, w]; };

/** Workbook picker: drop zone + sheet selector + "first row is header". onChange(view|null). */
function picker({ label, onChange, header = true, showHeader = true, loadOpts, accept = ACCEPT, hint } = {}) {
  let S = null;
  const err = errorBox(), info = h('span', { class: 'note' });
  const sheetSel = select([['0', '']], null, () => { S.si = +sheetSel.value; fire(); });
  const headChk = checkbox('First row is header', header, () => { S.header = headChk.checked; fire(); });
  const bar = h('div', { class: 'row hidden' }, field('Sheet', sheetSel), showHeader ? headChk : null, h('div', { class: 'note', style: { flex: '2 1 200px' } }, info));
  const view = () => {
    if (!S) return null;
    const sh = S.sheets[S.si], hd = showHeader && S.header, v = sheetView(sh.rows, hd);
    return { ...S, sheet: sh, name: sh.name, header: hd, headers: v.headers, data: v.data, width: v.width, rows: sh.rows };
  };
  const fire = () => {
    const v = view();
    if (v) info.textContent = `${v.file.name} · ${v.sheets.length} sheet${v.sheets.length === 1 ? '' : 's'} · ${fmt(v.data.length, 0)} data rows × ${v.width} columns`;
    onChange && onChange(v);
  };
  const drop = fileDrop({ accept, label, onFiles: async ([f]) => {
    err.textContent = ''; info.textContent = 'Reading…'; bar.classList.remove('hidden');
    try {
      const wbk = await loadWorkbook(f, typeof loadOpts === 'function' ? loadOpts() : loadOpts);
      let si = wbk.sheets.findIndex(s => s.rows.length && !s.hidden); if (si < 0) si = 0;
      S = { ...wbk, si, header: headChk.checked };
      clear(sheetSel).append(...wbk.sheets.map((s, i) => h('option', { value: String(i) }, s.name + (s.hidden ? ' (hidden)' : ''))));
      sheetSel.value = String(si);
      sheetSel.parentElement.classList.toggle('hidden', wbk.sheets.length < 2);
      fire();
    } catch (e) { err.textContent = e.message; info.textContent = ''; S = null; onChange && onChange(null); }
  } });
  const el = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, drop, hint ? note(hint) : null, bar, err);
  return { el, cur: view, reload: fire };
}
/** Several files at once (merge, csv-to-excel). onChange(items). */
function multiPicker({ label, accept = ACCEPT, onChange, loadOpts } = {}) {
  const items = [], err = errorBox(), list = h('div', { class: 'files' });
  const draw = () => {
    clear(list).append(...items.map((it, i) => h('div', {}, h('span', {}, `${it.file.name} (${it.sheets.length} sheet${it.sheets.length === 1 ? '' : 's'}, ${fmt(it.sheets.reduce((a, s) => a + s.rows.length, 0), 0)} rows)`),
      button('Remove', () => { items.splice(i, 1); draw(); onChange(items); }, 'sm'))));
  };
  const drop = fileDrop({ accept, multiple: true, label, onFiles: async (files) => {
    err.textContent = '';
    for (const f of files) {
      try { items.push(await loadWorkbook(f, typeof loadOpts === 'function' ? loadOpts() : loadOpts)); } catch (e) { err.textContent += e.message + ' '; }
    }
    draw(); onChange(items);
  } });
  return { el: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, drop, list, err, actions(button('Clear all', () => { items.length = 0; draw(); onChange(items); }, 'sm'))), items, reload: () => onChange(items) };
}

/* ---- column selectors ---- */
const colLabel = (hd, i) => `${numToCol(i + 1)} · ${hd}`;
function colSelect(label, { none = false, hint } = {}) {
  const sel = h('select');
  const set = (headers, def = 0) => {
    clear(sel);
    if (none) sel.append(h('option', { value: '-1' }, '(none)'));
    headers.forEach((hd, i) => sel.append(h('option', { value: String(i) }, colLabel(hd, i))));
    sel.value = String(def >= 0 && def < headers.length ? def : (none ? -1 : 0));
  };
  return { el: field(label, sel, hint), sel, set, get: () => +sel.value };
}
function colMulti(label, { hint } = {}) {
  const list = h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px 16px', maxHeight: '150px', overflow: 'auto', padding: '8px 10px', border: '1px solid var(--border)', borderRadius: '8px', background: 'var(--surface-2)' } });
  let boxes = [];
  const ping = () => list.dispatchEvent(new Event('change', { bubbles: true }));
  const setAll = (v) => { boxes.forEach(b => b.checked = v); ping(); };
  const set = (headers, def = 'all') => {
    boxes = headers.map((hd, i) => { const c = checkbox(colLabel(hd, i), def === 'all' || (Array.isArray(def) && def.includes(i))); return c; });
    clear(list).append(...boxes);
  };
  const el = field(label, h('div', { style: { display: 'flex', flexDirection: 'column', gap: '6px' } }, list, actions(button('All', () => setAll(true), 'sm'), button('None', () => setAll(false), 'sm'))), hint);
  return { el, set, get: () => boxes.map((b, i) => b.checked ? i : -1).filter(i => i >= 0) };
}

/* ---- preview grid with paging ---- */
function gridView({ pageSize = PREVIEW_ROWS } = {}) {
  const wrap = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } });
  let headers = [], rows = [], page = 0, rowOffset = 1;
  const draw = () => {
    const pages = Math.max(1, Math.ceil(rows.length / pageSize)); page = Math.min(page, pages - 1);
    const a = page * pageSize, b = Math.min(rows.length, a + pageSize);
    const body = rows.slice(a, b).map((r, i) => [String(a + i + rowOffset), ...headers.map((_, j) => disp(r[j]))]);
    clear(wrap).append(
      rows.length ? table(['#', ...headers], body) : h('p', { class: 'note' }, 'No rows to show.'),
      h('div', { class: 'actions' },
        h('span', { class: 'note' }, rows.length ? `Rows ${fmt(a + 1, 0)}–${fmt(b, 0)} of ${fmt(rows.length, 0)}${rows.length > pageSize ? ' (preview is paged)' : ''}` : ''),
        pages > 1 ? button('◀ Prev', () => { page--; draw(); }, 'sm') : null,
        pages > 1 ? button('Next ▶', () => { page++; draw(); }, 'sm') : null));
    wrap.querySelectorAll('button').forEach((bn, i, all) => { if (bn.textContent.startsWith('◀')) bn.disabled = page === 0; if (bn.textContent.startsWith('Next')) bn.disabled = page >= pages - 1; });
  };
  return { el: wrap, update: (hd, r, off = 1) => { headers = hd; rows = r; rowOffset = off; page = 0; draw(); } };
}

/* ---- saving ---- */
async function buildXlsx(sheets) {
  const XLSX = await lib.xlsx(), wb = XLSX.utils.book_new(), used = new Set();
  for (const s of sheets) {
    const [nr, nc] = dims(s.rows);
    if (nr > 1048576) throw new Error(`"${s.name}" has ${fmt(nr, 0)} rows; XLSX allows 1,048,576. Download CSV instead.`);
    if (nc > 16384) throw new Error(`"${s.name}" has ${fmt(nc, 0)} columns; XLSX allows 16,384 (XFD). Download CSV instead.`);
    const aoa = s.rows.map(r => r.map(v => v === '' || v === undefined ? null : v));
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const w = new Array(nc).fill(8);
    for (let i = 0; i < Math.min(aoa.length, 200); i++) for (let j = 0; j < aoa[i].length; j++) { const l = cs(aoa[i][j]).length + 2; if (l > w[j]) w[j] = Math.min(l, 60); }
    ws['!cols'] = w.map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, uniqueSheetName(used, s.name || 'Sheet'));
  }
  return XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
}
async function saveXlsx(sheets, filename) { download(new Blob([await buildXlsx(sheets)], { type: XLSX_MIME }), filename); }
const csvBlob = (rows, o) => new Blob([toCSV(rows, o)], { type: 'text/csv;charset=utf-8' });
async function zipDownload(files, zipName) {
  const JSZip = await lib.jszip(), z = new JSZip();
  for (const f of files) z.file(f.name, f.data);
  download(await z.generateAsync({ type: 'blob', compression: 'DEFLATE' }), zipName);
}
const outName = (base, suffix, extn) => `${safeName(base)}${suffix || ''}.${extn}`;

/** Standard result panel. res = { sheets:[{name, rows}], info:[[k,v]], notes:[str], suffix, header:true, extra:[{label, fn}] } */
function resultView() {
  const box = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } });
  const show = (res, base) => {
    clear(box);
    if (!res) return;
    const g = gridView(), err = errorBox();
    const hasHead = res.header !== false;
    const showSheet = (i) => {
      const rows = res.sheets[i].rows;
      const hd = hasHead && rows.length ? makeHeaders(rows[0], dims(rows)[1]) : sheetView(rows, false).headers;
      g.update(hd, hasHead ? rows.slice(1) : rows, hasHead ? 2 : 1);
    };
    const sel = res.sheets.length > 1 ? select(res.sheets.map((s, i) => [String(i), `${s.name} (${fmt(s.rows.length, 0)} rows)`]), '0', () => showSheet(+sel.value)) : null;
    const btns = [];
    if (res.sheets.length && !res.noDownload) {
      btns.push(button('Download XLSX', guarded(async () => saveXlsx(res.sheets, outName(base, res.suffix, 'xlsx')), err), 'primary'));
      btns.push(button(res.sheets.length > 1 ? 'Download CSVs (zip)' : 'Download CSV', async () => {
        try {
          if (res.sheets.length > 1) { const used = new Set(); await zipDownload(res.sheets.map(s => ({ name: uniqueName(used, safeName(s.name) + '.csv'), data: csvBlob(s.rows, { bom: true }) })), outName(base, res.suffix, 'zip')); }
          else download(csvBlob(res.sheets[0].rows, { bom: true }), outName(base, res.suffix, 'csv'));
        } catch (e) { err.textContent = e.message; }
      }));
    }
    for (const x of res.extra || []) btns.push(button(x.label, async () => { try { await x.fn(); } catch (e) { err.textContent = e.message; } }, x.primary ? 'primary' : ''));
    addAll(box,
      res.info && res.info.length ? stats(res.info) : null,
      ...(res.notes || []).map(n => h('p', { class: 'note' }, n)),
      btns.length ? actions(...btns) : null, err, sel ? field('Preview sheet', sel) : null, res.sheets.length ? g.el : null);
    if (res.sheets.length) showSheet(0);
  };
  return { el: box, show };
}
const guarded = (fn, errEl) => async () => { try { errEl.textContent = ''; await fn(); } catch (e) { errEl.textContent = e.message || String(e); } };

/**
 * Generic one-workbook tool: picker -> options -> run -> result.
 * cfg: { header, showHeader, setup(view, ctx) -> {nodes, read()}, run(view, opts) -> result, runLabel, hint, loadOpts }
 */
function makeTool(root, cfg) {
  const err = errorBox(), ctlBox = h('div'), rv = resultView();
  let ctl = null, last = 0;
  const rerun = async (force) => {
    const v = P.cur(); err.textContent = '';
    if (!v || !ctl) return;
    const my = ++last;
    try {
      const res = await cfg.run(v, ctl.read());
      if (my !== last) return;
      rv.show(res, v.base);
    } catch (e) { clear(rv.el); err.textContent = e.message || String(e); }
  };
  const live = debounce(() => { const v = P.cur(); if (v && v.data.length <= AUTO_LIMIT) rerun(); }, 250);
  const runBtn = button(cfg.runLabel || 'Apply', () => rerun(true), 'primary');
  const P = picker({ header: cfg.header !== false, showHeader: cfg.showHeader !== false, hint: cfg.hint, loadOpts: cfg.loadOpts, onChange: (v) => {
    clear(ctlBox); clear(rv.el); err.textContent = '';
    if (!v) { ctl = null; return; }
    ctl = cfg.setup ? cfg.setup(v) : { nodes: [], read: () => ({}) };
    ctlBox.append(panel(...ctl.nodes, actions(runBtn)));
    rerun();
  } });
  ctlBox.addEventListener('input', live); ctlBox.addEventListener('change', live);
  root.append(P.el, ctlBox, err, rv.el);
  return { P, rerun };
}
const textRes = (title, text, extra = {}) => ({ sheets: [], ...extra });
/** Output panel for text results: preview box + copy + download. */
function textOutput(root, { filename, mime = 'text/plain', maxShow = 60000, label = 'Result' }) {
  const pre = out(''), info = h('span', { class: 'note' });
  let full = '', base = 'sheet';
  const btns = actions(copyBtn(() => full), button('Download', () => full && download(new Blob([full], { type: mime + ';charset=utf-8' }), filename(base)), 'primary'), info);
  const box = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, btns, pre);
  box.classList.add('hidden');
  root.append(box);
  return { set(text, b) { full = text; base = b || base; box.classList.toggle('hidden', !text); pre.textContent = text.length > maxShow ? text.slice(0, maxShow) + '\n… (preview truncated; copy/download has everything)' : text; info.textContent = `${fmt(text.length, 0)} characters`; }, hide() { box.classList.add('hidden'); } };
}
const sheetNote = (v) => v.sheets.length > 1 ? `Working on sheet "${v.name}". Pick another sheet above to process it.` : '';
const dataOnly = (v) => ({ headers: v.headers, data: v.data });
const toSheetRows = (headers, data) => [headers, ...data];
const colName = (v, i) => v.headers[i];

/* ====================================================================
   TOOLS (part 1): viewing, editing, converting, merging, splitting
   ==================================================================== */
const DELIMS = [[',', 'Comma ,'], [';', 'Semicolon ;'], ['\t', 'Tab'], ['|', 'Pipe |']];
const typeCell = (s) => { const r = [s]; autoType([r]); return r[0]; };
const jsonVal = (v, empty) => v instanceof Date ? dateStr(v) : (v === '' ? (empty === 'null' ? null : '') : v);

/** Convert parsed JSON into sheets [{name, rows}] */
function jsonToSheets(data, { flatten = true } = {}) {
  const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x) && !(x instanceof Date);
  const flat = (o, prefix, acc) => {
    for (const [k, v] of Object.entries(o)) {
      const key = prefix ? prefix + '.' + k : k;
      if (flatten && isObj(v)) flat(v, key, acc);
      else acc[key] = (v && typeof v === 'object') ? JSON.stringify(v) : v;
    }
    return acc;
  };
  const arrToRows = (arr) => {
    if (!arr.length) return [];
    if (arr.every(Array.isArray)) return arr.map(r => r.map(v => (v && typeof v === 'object') ? JSON.stringify(v) : v ?? ''));
    if (arr.every(x => isObj(x))) {
      const keys = [], seen = new Set(), recs = arr.map(o => flat(o, '', {}));
      for (const r of recs) for (const k of Object.keys(r)) if (!seen.has(k)) { seen.add(k); keys.push(k); }
      return [keys, ...recs.map(r => keys.map(k => r[k] ?? ''))];
    }
    return [['value'], ...arr.map(v => [(v && typeof v === 'object') ? JSON.stringify(v) : v ?? ''])];
  };
  if (Array.isArray(data)) return [{ name: 'Sheet1', rows: arrToRows(data) }];
  if (isObj(data)) {
    const entries = Object.entries(data);
    if (entries.length && entries.every(([, v]) => Array.isArray(v))) return entries.map(([k, v]) => ({ name: k, rows: arrToRows(v) }));
    const arrays = entries.filter(([, v]) => Array.isArray(v));
    if (arrays.length === 1 && entries.every(([, v]) => Array.isArray(v) || v == null || typeof v !== 'object')) return [{ name: 'Sheet1', rows: arrToRows(arrays[0][1]) }];
    const rec = flat(data, '', {}), keys = Object.keys(rec);
    return [{ name: 'Sheet1', rows: [keys, keys.map(k => rec[k] ?? '')] }];
  }
  return [{ name: 'Sheet1', rows: [['value'], [data]] }];
}

async function sheetToPdf(headers, data, o) {
  const { PDFDocument, StandardFonts, rgb } = await lib.pdfLib();
  const doc = await PDFDocument.create();
  const { font, bold, unicode } = await pdfFonts(doc); const okSet = new Set(font.getCharacterSet());
  let [W, H] = o.size === 'letter' ? [612, 792] : [595.28, 841.89];
  if (o.landscape) [W, H] = [H, W];
  const M = 36, usable = W - 2 * M, fs = o.fontSize, rowH = fs + 6, topY = H - M, bottomY = M + 14;
  const WIN = new Set([0x20AC, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017D, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x017E, 0x0178]);
  const clean = (v) => {
    let s = typeof v === 'number' ? String(Number(v.toPrecision(12))) : cs(v);
    if (/^[\x20-\x7e]*$/.test(s)) return s;
    if (unicode) return [...s.replace(/[\r\n\t\u00a0]+/g, ' ')].map(ch => okSet.has(ch.codePointAt(0)) ? ch : '?').join('');
    s = s.replace(/₹/g, 'Rs.').replace(/[\r\n\t ]+/g, ' ');
    let r = ''; for (const ch of s) { const c = ch.codePointAt(0); r += ((c >= 32 && c <= 126) || (c >= 161 && c <= 255) || WIN.has(c)) ? ch : (c === 32 ? ' ' : '?'); }
    return r;
  };
  const rows = data.slice(0, o.maxRows), ncol = headers.length;
  const hdr = headers.map(clean);
  const natural = new Array(ncol).fill(0), numeric = new Array(ncol).fill(0), seen = new Array(ncol).fill(0);
  const sample = rows.slice(0, 600);
  for (let j = 0; j < ncol; j++) {
    let mw = bold.widthOfTextAtSize(hdr[j].slice(0, 60), fs);
    for (const r of sample) { const v = r[j]; if (v === '' || v == null) continue; seen[j]++; if (typeof v === 'number') numeric[j]++; const w = font.widthOfTextAtSize(clean(v).slice(0, 60), fs); if (w > mw) mw = w; }
    natural[j] = Math.min(240, Math.max(30, mw + 10));
  }
  // group columns into chunks that fit the page width (shrinking mildly before splitting)
  const chunks = []; let cur = [], curW = 0;
  const total = natural.reduce((a, b) => a + b, 0);
  const shrink = total > usable ? Math.max(0.6, usable / total) : 1;
  const widths = natural.map(w => Math.max(28, w * (total > usable ? Math.max(shrink, 0.6) : 1)));
  for (let j = 0; j < ncol; j++) {
    const w = Math.min(widths[j], usable);
    if (cur.length && curW + w > usable + 0.5) { chunks.push(cur); cur = []; curW = 0; }
    cur.push([j, w]); curW += w;
  }
  if (cur.length) chunks.push(cur);
  const fit = (text, w, f) => {
    if (!text) return '';
    if (f.widthOfTextAtSize(text, fs) <= w) return text;
    let lo = 0, hi = text.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (f.widthOfTextAtSize(text.slice(0, mid) + '...', fs) <= w) lo = mid; else hi = mid - 1; }
    return lo > 0 ? text.slice(0, lo) + '...' : text.slice(0, 1);
  };
  const ink = rgb(0.1, 0.1, 0.1), line = rgb(0.82, 0.82, 0.82), band = rgb(0.955, 0.955, 0.955), head = rgb(0.88, 0.9, 0.94);
  const pageInfo = []; // {page, label}
  for (let ci = 0; ci < chunks.length; ci++) {
    const chunk = chunks[ci], label = chunks.length > 1 ? `Columns ${numToCol(chunk[0][0] + 1)}–${numToCol(chunk[chunk.length - 1][0] + 1)}` : '';
    let page = null, y = 0, first = true, ri = 0;
    const newPage = () => {
      page = doc.addPage([W, H]); pageInfo.push({ page, label }); y = topY;
      if (first && o.title) { page.drawText(clean(o.title).slice(0, 120), { x: M, y: y - 12, size: fs + 4, font: bold, color: ink }); y -= fs + 14; }
      first = false;
      let x = M; page.drawRectangle({ x: M, y: y - rowH, width: chunk.reduce((a, c) => a + c[1], 0), height: rowH, color: head });
      for (const [j, w] of chunk) { page.drawText(fit(hdr[j], w - 6, bold), { x: x + 3, y: y - rowH + 4, size: fs, font: bold, color: ink }); x += w; }
      y -= rowH;
    };
    newPage();
    const tw = chunk.reduce((a, c) => a + c[1], 0);
    for (const r of rows) {
      if (y - rowH < bottomY) newPage();
      if (o.zebra && ri % 2 === 1) page.drawRectangle({ x: M, y: y - rowH, width: tw, height: rowH, color: band });
      let x = M;
      for (const [j, w] of chunk) {
        const v = r[j];
        if (v !== '' && v != null) {
          const t = fit(clean(v), w - 6, font);
          const right = typeof v === 'number';
          page.drawText(t, { x: right ? x + w - 3 - font.widthOfTextAtSize(t, fs) : x + 3, y: y - rowH + 4, size: fs, font, color: ink });
        }
        x += w;
      }
      page.drawLine({ start: { x: M, y: y - rowH }, end: { x: M + tw, y: y - rowH }, thickness: 0.4, color: line });
      y -= rowH; ri++;
    }
  }
  pageInfo.forEach((p, i) => {
    const t = `Page ${i + 1} of ${pageInfo.length}`;
    p.page.drawText(t, { x: W / 2 - font.widthOfTextAtSize(t, 8) / 2, y: M - 6, size: 8, font, color: rgb(0.4, 0.4, 0.4) });
    if (p.label) p.page.drawText(p.label, { x: M, y: M - 6, size: 8, font, color: rgb(0.4, 0.4, 0.4) });
  });
  return { bytes: await doc.save(), pages: pageInfo.length, columns: chunks.length, rows: rows.length };
}

const htmlEsc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export default {
  /* ---------- 1. viewer ---------- */
  'excel-viewer'(root) {
    const g = gridView(), search = input({ placeholder: 'Filter rows: matches any cell…' }), info = h('span', { class: 'note' });
    const statBox = h('div');
    let view = null;
    const apply = () => {
      if (!view) return;
      const q = search.value.trim().toLowerCase();
      const rows = q ? view.data.filter(r => r.some(c => c !== '' && cs(c).toLowerCase().includes(q))) : view.data;
      g.update(view.headers, rows, view.header ? 2 : 1);
      info.textContent = q ? `${fmt(rows.length, 0)} of ${fmt(view.data.length, 0)} rows match` : '';
    };
    search.addEventListener('input', debounce(apply, 250));
    const body = h('div', { class: 'hidden', style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, statBox, row(field('Filter', search), info), g.el);
    const P = picker({ hint: 'Opens .xlsx, .xlsm, .xls, .ods and .csv. Nothing is uploaded.', onChange: (v) => {
      view = v; body.classList.toggle('hidden', !v); if (!v) return;
      clear(statBox).append(stats([['Sheets', v.sheets.length], ['Data rows', fmt(v.data.length, 0)], ['Columns', v.width], ['Sheet', v.name]]));
      search.value = ''; apply();
    } });
    root.append(P.el, body);
  },

  /* ---------- 2. editor ---------- */
  'excel-editor'(root) {
    const ROWS = 100, COLS = 30;
    let view = null, rp = 0, cp = 0;
    const grid = h('div'), err = errorBox(), msg = h('span', { class: 'note' });
    const widthOf = (rows) => Math.max(1, dims(rows)[1]);
    const normalize = (rows) => { const w = widthOf(rows); for (const r of rows) while (r.length < w) r.push(''); return w; };
    const draw = () => {
      const rows = view.rows; if (!rows.length) rows.push(['']);
      const w = normalize(rows);
      rp = Math.min(rp, Math.max(0, Math.ceil(rows.length / ROWS) - 1)); cp = Math.min(cp, Math.max(0, Math.ceil(w / COLS) - 1));
      const r0 = rp * ROWS, r1 = Math.min(rows.length, r0 + ROWS), c0 = cp * COLS, c1 = Math.min(w, c0 + COLS);
      const head = h('tr', {}, h('th', {}, '#'), ...Array.from({ length: c1 - c0 }, (_, k) => { const j = c0 + k; return h('th', { style: { whiteSpace: 'nowrap' } }, numToCol(j + 1), ' ',
        button('+', () => { rows.forEach(r => r.splice(j + 1, 0, '')); draw(); }, 'sm'), ' ', button('×', () => { if (w > 1) { rows.forEach(r => r.splice(j, 1)); draw(); } }, 'sm')); }));
      const body = [];
      for (let i = r0; i < r1; i++) {
        body.push(h('tr', {}, h('td', { style: { whiteSpace: 'nowrap' } }, String(i + 1), ' ',
          button('+', () => { rows.splice(i + 1, 0, new Array(w).fill('')); draw(); }, 'sm'), ' ', button('×', () => { rows.splice(i, 1); draw(); }, 'sm')),
          ...Array.from({ length: c1 - c0 }, (_, k) => { const j = c0 + k; const inp = h('input', { type: 'text', style: { width: '130px', minWidth: '90px' } }); inp.value = cs(rows[i][j]);
            inp.addEventListener('change', () => { const t = inp.value; rows[i][j] = t === '' ? '' : typeCell(t); }); return h('td', { style: { padding: '2px' } }, inp); })));
      }
      const rPages = Math.ceil(rows.length / ROWS), cPages = Math.ceil(w / COLS);
      clear(grid).append(h('div', { class: 'table-wrap', style: { maxHeight: '560px' } }, h('table', { class: 'kv' }, h('thead', {}, head), h('tbody', {}, body))),
        actions(
          h('span', { class: 'note' }, `Rows ${r0 + 1}–${r1} of ${fmt(rows.length, 0)} · Columns ${numToCol(c0 + 1)}–${numToCol(c1)} of ${numToCol(w)}`),
          rPages > 1 ? button('◀ Rows', () => { rp = Math.max(0, rp - 1); draw(); }, 'sm') : null, rPages > 1 ? button('Rows ▶', () => { rp = Math.min(rPages - 1, rp + 1); draw(); }, 'sm') : null,
          cPages > 1 ? button('◀ Cols', () => { cp = Math.max(0, cp - 1); draw(); }, 'sm') : null, cPages > 1 ? button('Cols ▶', () => { cp = Math.min(cPages - 1, cp + 1); draw(); }, 'sm') : null));
    };
    const tools = h('div', { class: 'hidden', style: { display: 'flex', flexDirection: 'column', gap: '10px' } },
      actions(button('Add row at end', () => { view.rows.push(new Array(widthOf(view.rows)).fill('')); rp = 1e9; draw(); }), button('Add column at end', () => { normalize(view.rows); view.rows.forEach(r => r.push('')); cp = 1e9; draw(); }),
        button('Save XLSX', guarded(async () => { const sheets = view.sheets.map(s => ({ name: s.name, rows: s.rows })); await saveXlsx(sheets, outName(view.base, '-edited', 'xlsx')); msg.textContent = 'Saved.'; }, err), 'primary'), msg),
      note('Edit any cell, then Save XLSX (all sheets are saved). Numbers typed into cells are stored as numbers. Use + to insert after a row/column and × to delete it.'), grid);
    const P = picker({ showHeader: false, onChange: (v) => { view = v; tools.classList.toggle('hidden', !v); msg.textContent = ''; if (v) { rp = 0; cp = 0; draw(); } } });
    root.append(P.el, err, tools);
  },

  /* ---------- 3. to CSV ---------- */
  'excel-to-csv'(root) {
    const delim = select(DELIMS, ','), bom = checkbox('Add UTF-8 BOM (Excel shows ₹ and accents correctly)', true), scope = select([['one', 'Selected sheet only'], ['all', 'All sheets (ZIP)']], 'one');
    const err = errorBox(), g = gridView(), body = h('div', { class: 'hidden', style: { display: 'flex', flexDirection: 'column', gap: '12px' } });
    let view = null;
    const run = guarded(async () => {
      const o = { delim: delim.value, bom: bom.checked };
      if (scope.value === 'all' && view.sheets.length > 1) { const used = new Set(); await zipDownload(view.sheets.filter(s => s.rows.length).map(s => ({ name: uniqueName(used, safeName(s.name) + '.csv'), data: csvBlob(s.rows, o) })), outName(view.base, '', 'zip')); }
      else download(csvBlob(view.rows, o), outName(view.base + (view.sheets.length > 1 ? '-' + safeName(view.name) : ''), '', 'csv'));
    }, err);
    body.append(panel(row(field('Delimiter', delim), field('Export', scope), bom), h('div', { style: { marginTop: '12px' } }, actions(button('Download CSV', run, 'primary')))), err, g.el);
    const P = picker({ showHeader: false, onChange: (v) => { view = v; body.classList.toggle('hidden', !v); if (!v) return; scope.parentElement.classList.toggle('hidden', v.sheets.length < 2); g.update(sheetView(v.rows, false).headers, v.rows, 1); } });
    root.append(P.el, body);
  },

  /* ---------- 4. CSV to Excel ---------- */
  'csv-to-excel'(root) {
    const files = []; const err = errorBox(), rv = resultView(), list = h('div', { class: 'files' });
    const fs = select([['', 'Auto-detect'], [',', 'Comma'], [';', 'Semicolon'], ['\t', 'Tab'], ['|', 'Pipe']], ''), typed = checkbox('Convert numbers and ISO dates (keeps leading zeros as text)', true);
    const build = async () => {
      err.textContent = ''; clear(list).append(...files.map((f, i) => h('div', {}, h('span', {}, f.name), button('Remove', () => { files.splice(i, 1); build(); }, 'sm'))));
      if (!files.length) { rv.show(null); return; }
      try {
        const sheets = [], used = new Set();
        for (const f of files) {
          const wb = await loadWorkbook(f, { fs: fs.value || undefined, typed: typed.checked });
          const multi = wb.sheets.length > 1;
          for (const s of wb.sheets) sheets.push({ name: uniqueSheetName(used, multi ? `${wb.base} - ${s.name}` : wb.base), rows: s.rows });
        }
        rv.show({ sheets, suffix: files.length > 1 ? '-combined' : '', info: [['Files', files.length], ['Sheets', sheets.length], ['Rows', fmt(sheets.reduce((a, s) => a + s.rows.length, 0), 0)]], header: false }, files.length > 1 ? 'combined' : baseName(files[0].name));
      } catch (e) { err.textContent = e.message; rv.show(null); }
    };
    const drop = fileDrop({ accept: '.csv,.tsv,.txt', multiple: true, label: 'Drop one or more CSV files here or click to browse', onFiles: (fl) => { files.push(...fl); build(); } });
    root.append(drop, list, panel(row(field('Delimiter', fs), typed), actions(button('Clear', () => { files.length = 0; build(); }, 'sm'))), err, rv.el);
    fs.addEventListener('change', build); typed.addEventListener('change', build);
  },

  /* ---------- 5. Excel to JSON ---------- */
  'excel-to-json'(root) {
    const format = select([['objects', 'Array of objects (one per row)'], ['arrays', 'Array of arrays'], ['columns', 'Object of column arrays']], 'objects');
    const empty = select([['empty', 'Empty string'], ['null', 'null'], ['omit', 'Omit key (objects only)']], 'empty');
    const indent = select([['2', '2 spaces'], ['4', '4 spaces'], ['0', 'Minified']], '2');
    const all = checkbox('All sheets (keyed by sheet name)', false);
    let to;
    const conv = (rows, header, fmtName, em) => {
      const v = sheetView(rows, header);
      if (fmtName === 'arrays') return rows.map(r => r.map(c => jsonVal(c, em)));
      if (fmtName === 'columns') { const o = {}; v.headers.forEach((hd, j) => o[hd] = v.data.map(r => jsonVal(r[j] ?? '', em))); return o; }
      return v.data.map(r => { const o = {}; for (let j = 0; j < v.headers.length; j++) { const c = r[j] ?? ''; if (c === '' && em === 'omit') continue; o[v.headers[j]] = jsonVal(c, em); } return o; });
    };
    makeTool(root, {
      hint: 'Tip: untick "First row is header" to get an array of arrays with no keys.',
      setup: (v) => ({ nodes: [row(field('Format', format), field('Empty cells', empty), field('Indent', indent)), v.sheets.length > 1 ? all : h('span')], read: () => ({}) }),
      run: (v) => {
        const em = empty.value, f = format.value;
        const data = all.checked && v.sheets.length > 1 ? Object.fromEntries(v.sheets.map(s => [s.name, conv(s.rows, v.header, f, em)])) : conv(v.rows, v.header, f, em);
        const text = JSON.stringify(data, null, +indent.value || undefined);
        to.set(text, v.base);
        const n = Array.isArray(data) ? data.length : Object.keys(data).length;
        return { sheets: [], info: [['Items', fmt(n, 0)], ['Size', fmtBytes(text.length)]] };
      },
    });
    to = textOutput(root, { filename: (b) => `${safeName(b)}.json`, mime: 'application/json' });
  },

  /* ---------- 6. JSON to Excel ---------- */
  'json-to-excel'(root) {
    const sample = '[\n  {"name": "Asha", "city": "Pune", "amount": 1200, "tags": ["a", "b"]},\n  {"name": "Ravi", "city": "Delhi", "amount": 950, "address": {"pin": "110001"}}\n]';
    const ta = textarea({ value: sample, rows: 10, placeholder: 'Paste a JSON array, an object, or JSON Lines…' });
    const flat = checkbox('Flatten nested objects into columns (address.pin)', true);
    const err = errorBox(), rv = resultView(); let base = 'data';
    const parse = (text) => {
      const t = text.trim(); if (!t) return null;
      try { return JSON.parse(t); } catch (e) {
        const lines = t.split(/\r?\n/).filter(l => l.trim());
        if (lines.length > 1) { try { return lines.map(l => JSON.parse(l)); } catch { /* fall through */ } }
        throw new Error('That is not valid JSON: ' + e.message);
      }
    };
    const run = () => {
      err.textContent = '';
      try {
        const data = parse(ta.value); if (data == null) { rv.show(null); return; }
        const sheets = jsonToSheets(data, { flatten: flat.checked }).filter(s => s.rows.length);
        if (!sheets.length) throw new Error('Nothing to convert: the JSON is empty.');
        rv.show({ sheets, suffix: '', info: [['Sheets', sheets.length], ['Rows', fmt(sheets.reduce((a, s) => a + Math.max(0, s.rows.length - 1), 0), 0)], ['Columns', Math.max(...sheets.map(s => dims(s.rows)[1]))]] }, base);
      } catch (e) { err.textContent = e.message; rv.show(null); }
    };
    ta.addEventListener('input', debounce(run, 300)); flat.addEventListener('change', run);
    root.append(fileDrop({ accept: '.json,.jsonl,.ndjson,.txt', label: 'Drop a .json file here, or paste JSON below', onFiles: async ([f]) => { ta.value = await f.text(); base = baseName(f.name); run(); } }),
      panel(field('JSON', ta), h('div', { style: { marginTop: '10px' } }, flat)), err, rv.el);
    run();
  },

  /* ---------- 7. Excel to PDF ---------- */
  'excel-to-pdf'(root) {
    const err = errorBox(), result = h('div');
    const orient = select([['landscape', 'Landscape'], ['portrait', 'Portrait']], 'landscape'), size = select([['a4', 'A4'], ['letter', 'Letter']], 'a4');
    const fsz = num(8, { min: 5, max: 16, step: 0.5 }), maxRows = num(20000, { min: 1, max: 100000, step: 1 });
    const title = checkbox('Print the sheet name as a title', true), zebra = checkbox('Striped rows', true);
    let view = null;
    const make = h('button', { class: 'btn primary', type: 'button' }, 'Create PDF');
    make.onclick = busy(make, async () => {
      clear(result);
      const rows = view.data.length;
      const r = await sheetToPdf(view.headers, view.data, { landscape: orient.value === 'landscape', size: size.value, fontSize: Math.min(16, Math.max(5, +fsz.value || 8)), maxRows: Math.max(1, +maxRows.value || 20000), title: title.checked ? view.name : '', zebra: zebra.checked });
      const blob = new Blob([r.bytes], { type: 'application/pdf' }), name = outName(view.base + (view.sheets.length > 1 ? '-' + safeName(view.name) : ''), '', 'pdf');
      addAll(result, stats([['Pages', r.pages], ['Rows printed', fmt(r.rows, 0)], ['Column groups', r.columns]]),
        rows > r.rows ? h('p', { class: 'note' }, `Only the first ${fmt(r.rows, 0)} of ${fmt(rows, 0)} rows were printed (see "Max rows").`) : null,
        r.columns > 1 ? h('p', { class: 'note' }, 'The sheet is wider than one page, so columns are split into groups on separate pages (labelled in each footer).') : null,
        actions(button('Download PDF', () => download(blob, name), 'primary'), button('Open in new tab', () => window.open(URL.createObjectURL(blob), '_blank'))));
    }, err);
    const body = h('div', { class: 'hidden', style: { display: 'flex', flexDirection: 'column', gap: '12px' } },
      panel(row(field('Orientation', orient), field('Page size', size), field('Font size (pt)', fsz), field('Max rows', maxRows, 'Large sheets make large PDFs')), h('div', { style: { margin: '10px 0' } }, row(title, zebra)), actions(make)),
      note('The header row repeats on every page and page numbers are added.'), err, result);
    const g = gridView(); body.append(g.el);
    const P = picker({ onChange: (v) => { view = v; body.classList.toggle('hidden', !v); clear(result); if (!v) return; orient.value = v.width > 6 ? 'landscape' : 'portrait'; g.update(v.headers, v.data, v.header ? 2 : 1); } });
    root.append(P.el, body);
  },

  /* ---------- 8. to HTML ---------- */
  'excel-to-html'(root) {
    let to;
    const full = checkbox('Complete HTML page (not just the table)', false), css = checkbox('Add simple table styling', true), thead = checkbox('Use the first row as the header (th)', true);
    makeTool(root, {
      header: true,
      setup: () => ({ nodes: [row(full, css)], read: () => ({}) }),
      run: (v) => {
        const lines = ['<table>'], hd = v.header;
        const numAlign = css.checked;
        const cell = (tag, c) => `<${tag}${numAlign && typeof c === 'number' ? ' style="text-align:right"' : ''}>${htmlEsc(cs(c)).replace(/\r?\n/g, '<br>')}</${tag}>`;
        if (hd) { lines.push('<thead>', '<tr>' + v.headers.map(x => `<th>${htmlEsc(x)}</th>`).join('') + '</tr>', '</thead>'); }
        lines.push('<tbody>');
        for (const r of v.data) { let s = '<tr>'; for (let j = 0; j < v.width; j++) s += cell('td', r[j] ?? ''); lines.push(s + '</tr>'); }
        lines.push('</tbody>', '</table>');
        let html = lines.join('\n');
        const style = 'table{border-collapse:collapse;font-family:system-ui,sans-serif;font-size:14px}\nth,td{border:1px solid #d0d0d0;padding:6px 10px;text-align:left}\nth{background:#f3f4f6}\ntbody tr:nth-child(even){background:#fafafa}';
        if (full.checked) html = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${htmlEsc(v.name)}</title>\n${css.checked ? '<style>\n' + style + '\n</style>\n' : ''}</head>\n<body>\n${html}\n</body>\n</html>\n`;
        else if (css.checked) html = `<style>\n${style}\n</style>\n` + html;
        to.set(html, v.base);
        return { sheets: [{ name: v.name, rows: toSheetRows(v.headers, v.data.slice(0, 50)) }], noDownload: true, info: [['Rows', fmt(v.data.length, 0)], ['Columns', v.width], ['HTML size', fmtBytes(html.length)]], notes: ['Preview below shows the first rows of the sheet; the HTML box has every row.'] };
      },
    });
    to = textOutput(root, { filename: (b) => `${safeName(b)}.html`, mime: 'text/html', label: 'HTML' });
  },

  /* ---------- 9. to Markdown ---------- */
  'excel-to-markdown'(root) {
    let to;
    const pad = checkbox('Pad columns so the source is readable', true), right = checkbox('Right-align numeric columns', true);
    makeTool(root, {
      setup: () => ({ nodes: [row(pad, right)], read: () => ({}) }),
      run: (v) => {
        const esc = (c) => cs(c).replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
        const hd = v.headers.map(esc), body = v.data.map(r => hd.map((_, j) => esc(r[j] ?? '')));
        const numCol = hd.map((_, j) => { let n = 0, t = 0; for (const r of v.data.slice(0, 500)) { const c = r[j]; if (c === '' || c == null) continue; t++; if (typeof c === 'number') n++; } return t > 0 && n / t > 0.8; });
        const w = hd.map((x, j) => pad.checked ? Math.max(3, x.length, ...body.map(r => r[j].length)) : 3);
        const fill = (s, j, isNum) => pad.checked ? (isNum ? s.padStart(w[j]) : s.padEnd(w[j])) : s;
        const lines = ['| ' + hd.map((x, j) => fill(x, j, right.checked && numCol[j])).join(' | ') + ' |', '| ' + hd.map((_, j) => (right.checked && numCol[j] ? '-'.repeat(w[j] - 1) + ':' : '-'.repeat(w[j]))).join(' | ') + ' |',
          ...body.map(r => '| ' + r.map((x, j) => fill(x, j, right.checked && numCol[j])).join(' | ') + ' |')];
        to.set(lines.join('\n') + '\n', v.base);
        return { sheets: [], info: [['Rows', fmt(v.data.length, 0)], ['Columns', v.width]], notes: ['Markdown tables have no merged cells or multi-line cells; line breaks become <br>.'] };
      },
    });
    to = textOutput(root, { filename: (b) => `${safeName(b)}.md`, mime: 'text/markdown' });
  },

  /* ---------- 10. merge files ---------- */
  'excel-merge-files'(root) {
    const mode = select([['stack', 'Stack rows into one sheet (match columns by header name)'], ['sheets', 'Keep each file/sheet as its own sheet']], 'stack');
    const which = select([['first', 'First sheet of each file'], ['all', 'Every sheet of each file']], 'first');
    const hdr = checkbox('First row is a header in every file', true), src = checkbox('Add a "Source" column with the file name', true);
    const err = errorBox(), rv = resultView();
    const run = () => {
      err.textContent = '';
      const items = MP.items; if (!items.length) { rv.show(null); return; }
      try {
        const parts = [];
        for (const it of items) {
          const list = which.value === 'all' ? it.sheets.filter(s => s.rows.length) : [it.sheets.find(s => s.rows.length) || it.sheets[0]];
          for (const s of list) parts.push({ it, s, label: it.file.name + (which.value === 'all' && it.sheets.length > 1 ? ' › ' + s.name : '') });
        }
        let sheets, notes = [];
        if (mode.value === 'stack') {
          const tabs = parts.map(p => { const v = sheetView(p.s.rows, hdr.checked); return { label: p.label, headers: v.headers, data: v.data }; });
          const st = stackTables(tabs, { source: src.checked, sourceName: 'Source' });
          sheets = [{ name: 'Merged', rows: [st.headers, ...st.rows] }];
          const base = new Set(tabs[0].headers.map(x => x.toLowerCase())), extra = new Set();
          for (const t of tabs.slice(1)) for (const x of t.headers) if (!base.has(x.toLowerCase())) extra.add(x);
          if (extra.size) notes.push(`${extra.size} column(s) do not exist in the first file and were added at the end: ${[...extra].slice(0, 8).join(', ')}${extra.size > 8 ? '…' : ''}`);
        } else { const used = new Set(); sheets = parts.map(p => ({ name: uniqueSheetName(used, baseName(p.label.replace(' › ', ' - '))), rows: p.s.rows })); }
        rv.show({ sheets, suffix: '-merged', notes, info: [['Files', items.length], ['Sheets read', parts.length], ['Output rows', fmt(sheets.reduce((a, s) => a + s.rows.length - (mode.value === 'stack' ? 1 : 0), 0), 0)]] }, 'merged');
      } catch (e) { err.textContent = e.message; rv.show(null); }
    };
    const MP = multiPicker({ label: 'Drop several workbooks or CSVs here', onChange: run });
    for (const c of [mode, which, hdr, src]) { c.addEventListener('change', run); }
    root.append(MP.el, panel(row(field('Combine', mode), field('Sheets to read', which)), h('div', { style: { marginTop: '10px' } }, row(hdr, src))), err, rv.el);
  },

  /* ---------- 11. merge sheets ---------- */
  'excel-merge-sheets'(root) {
    const src = checkbox('Add a "Source" column with the sheet name', true), srcName = input({ value: 'Source' });
    makeTool(root, {
      hint: 'Stacks every sheet of one workbook into a single sheet. Columns are matched by header name, so different column orders still line up.',
      setup: (v) => ({ nodes: [row(src, field('Source column name', srcName))], read: () => ({}) }),
      run: (v) => {
        const tabs = v.sheets.filter(s => s.rows.length).map(s => { const t = sheetView(s.rows, v.header); return { label: s.name, headers: t.headers, data: t.data }; });
        if (!tabs.length) throw new Error('This workbook has no data.');
        const st = stackTables(tabs, { source: src.checked, sourceName: srcName.value || 'Source' });
        return { sheets: [{ name: 'Combined', rows: [st.headers, ...st.rows] }], suffix: '-stacked', info: [['Sheets merged', tabs.length], ['Rows', fmt(st.rows.length, 0)], ['Columns', st.headers.length]] };
      },
    });
  },

  /* ---------- 12. split sheets ---------- */
  'excel-split-sheets'(root) {
    const fmtSel = select([['xlsx', 'XLSX workbooks'], ['csv', 'CSV files']], 'xlsx'), skip = checkbox('Skip empty sheets', true);
    makeTool(root, {
      showHeader: false,
      hint: 'Each sheet becomes its own file; all files are delivered in one ZIP.',
      setup: () => ({ nodes: [row(field('Save each sheet as', fmtSel), skip)], read: () => ({}) }),
      run: (v) => {
        const list = v.sheets.filter(s => !skip.checked || s.rows.length);
        if (!list.length) throw new Error('No sheets to save.');
        return {
          sheets: [{ name: 'Sheets', rows: [['Sheet', 'Rows', 'Columns'], ...list.map(s => { const [r, c] = dims(s.rows); return [s.name, r, c]; })] }], noDownload: true,
          info: [['Files in ZIP', list.length]],
          extra: [{ label: 'Download ZIP', primary: true, fn: async () => {
            const used = new Set(), files = [];
            for (const s of list) {
              const isX = fmtSel.value === 'xlsx';
              files.push({ name: uniqueName(used, `${safeName(v.base)} - ${safeName(s.name)}.${fmtSel.value}`), data: isX ? await buildXlsx([s]) : csvBlob(s.rows, { bom: true }) });
            }
            await zipDownload(files, outName(v.base, '-sheets', 'zip'));
          } }],
        };
      },
    });
  },

  /* ---------- 13. split rows ---------- */
  'excel-split-rows'(root) {
    const mode = select([['rows', 'Every N rows'], ['column', 'By the value of a column']], 'rows');
    const n = num(1000, { min: 1, step: 1 }), col = colSelect('Column'), fmtSel = select([['xlsx', 'XLSX files'], ['csv', 'CSV files']], 'xlsx');
    makeTool(root, {
      hint: 'The header row is repeated in every part.',
      setup: (v) => { col.set(v.headers, 0); return { nodes: [row(field('Split', mode), field('Rows per file', n), col.el, field('Files as', fmtSel))], read: () => ({}) }; },
      run: (v) => {
        const parts = []; // {name, rows}
        const hdr = v.header ? [v.headers] : [];
        if (mode.value === 'rows') {
          const size = Math.max(1, Math.floor(+n.value) || 1);
          if (Math.ceil(v.data.length / size) > 2000) throw new Error('That would create more than 2,000 files. Use a larger number of rows.');
          for (let i = 0, k = 1; i < v.data.length; i += size, k++) parts.push({ name: `part-${String(k).padStart(3, '0')}`, rows: [...hdr, ...v.data.slice(i, i + size)] });
        } else {
          const ci = col.get(), map = new Map();
          for (const r of v.data) { const lab = cs(r[ci]).trim() || '(blank)', k = lab.toLowerCase(); let p = map.get(k); if (!p) { if (map.size >= 1000) throw new Error('This column has more than 1,000 different values. Choose a column with fewer groups.'); map.set(k, p = { name: safeName(lab), rows: [...hdr] }); } p.rows.push(r); }
          parts.push(...map.values());
        }
        if (!parts.length) throw new Error('There are no data rows to split.');
        return {
          sheets: [{ name: 'Parts', rows: [['File', 'Data rows'], ...parts.map(p => [`${safeName(v.base)}-${p.name}.${fmtSel.value}`, p.rows.length - hdr.length])] }], noDownload: true,
          info: [['Files', parts.length], ['Data rows', fmt(v.data.length, 0)]],
          extra: [{ label: 'Download ZIP', primary: true, fn: async () => {
            const used = new Set(), files = [];
            for (const p of parts) files.push({ name: uniqueName(used, `${safeName(v.base)}-${p.name}.${fmtSel.value}`), data: fmtSel.value === 'xlsx' ? await buildXlsx([{ name: p.name, rows: p.rows }]) : csvBlob(p.rows, { bom: true }) });
            await zipDownload(files, outName(v.base, '-split', 'zip'));
          } },
          ...(parts.length <= 200 ? [{ label: 'Download one workbook (a sheet per part)', fn: async () => { const used = new Set(); await saveXlsx(parts.map(p => ({ name: uniqueSheetName(used, p.name), rows: p.rows })), outName(v.base, '-split', 'xlsx')); } }] : [])],
        };
      },
    });
  },

  /* ---------- 14. remove duplicates ---------- */
  'excel-remove-duplicates'(root) {
    const cols_ = colMulti('Columns that define a duplicate', { hint: 'All columns selected = the whole row must match.' });
    const ci = checkbox('Ignore upper/lower case', true), trim = checkbox('Ignore leading, trailing and repeated spaces', true), showRemoved = checkbox('Add the removed rows as a second sheet', true);
    const keep = select([['first', 'Keep the first occurrence'], ['last', 'Keep the last occurrence']], 'first');
    makeTool(root, {
      setup: (v) => { cols_.set(v.headers, 'all'); return { nodes: [cols_.el, row(field('Keep', keep), ci, trim, showRemoved)], read: () => ({}) }; },
      run: (v) => {
        const idx = cols_.get(); if (!idx.length) throw new Error('Select at least one column.');
        const key = (r) => { let s = ''; for (const j of idx) { let x = cs(r[j]); if (trim.checked) x = x.trim().replace(/\s+/g, ' '); if (ci.checked) x = x.toLowerCase(); s += x + '\u0001'; } return s; };
        const kept = [], removed = [], hdr = v.header ? [v.headers] : [];
        if (keep.value === 'first') { const seen = new Set(); for (const r of v.data) { const k = key(r); if (seen.has(k)) removed.push(r); else { seen.add(k); kept.push(r); } } }
        else { const last = new Map(), keys = v.data.map((r, i) => { const k = key(r); last.set(k, i); return k; }); v.data.forEach((r, i) => (last.get(keys[i]) === i ? kept : removed).push(r)); }
        const sheets = [{ name: 'Deduplicated', rows: [...hdr, ...kept] }];
        if (showRemoved.checked && removed.length) sheets.push({ name: 'Removed duplicates', rows: [...hdr, ...removed] });
        return { sheets, suffix: '-deduped', info: [['Rows in', fmt(v.data.length, 0)], ['Rows kept', fmt(kept.length, 0)], ['Duplicates removed', fmt(removed.length, 0)]], notes: [sheetNote(v)].filter(Boolean) };
      },
    });
  },

  /* ---------- 15. compare ---------- */
  'excel-compare'(root) {
    const keys = colMulti('Key column(s) (matched by header name in both files)', { hint: 'Leave all unticked to compare row by row (row 1 with row 1, …).' });
    const trim = checkbox('Ignore leading/trailing spaces', true), ci = checkbox('Match keys ignoring case', true);
    const err = errorBox(), rv = resultView(), ctl = h('div', { class: 'hidden' });
    const run = () => {
      err.textContent = ''; const a = A.cur(), b = B.cur();
      if (!a || !b) { rv.show(null); return; }
      try {
        const names = keys.get().map(i => a.headers[i]);
        const d = diffTables({ headers: a.headers, data: a.data }, { headers: b.headers, data: b.data }, names, { trim: trim.checked, ci: ci.checked });
        const keyNames = d.keyCols.length ? d.keyCols.map(c => c[0]) : ['Row'];
        const sheets = [
          { name: 'Added', rows: [b.headers, ...d.added] },
          { name: 'Removed', rows: [a.headers, ...d.removed] },
          { name: 'Changed', rows: [[...keyNames, 'Column', 'Old value (file 1)', 'New value (file 2)'], ...d.changed.map(c => [...c.key, c.col, c.oldV, c.newV])] }];
        const changedRows = new Set(d.changed.map(c => c.key.join('\u0001'))).size;
        const notes = [];
        if (d.onlyA.length) notes.push(`Columns only in file 1 (not compared): ${d.onlyA.join(', ')}`);
        if (d.onlyB.length) notes.push(`Columns only in file 2 (not compared): ${d.onlyB.join(', ')}`);
        if (d.dupKeys) notes.push(`${fmt(d.dupKeys, 0)} repeated key(s) in file 1: the nth repeat is matched with the nth repeat in file 2.`);
        rv.show({ sheets, notes, suffix: '', info: [['Added rows', fmt(d.added.length, 0)], ['Removed rows', fmt(d.removed.length, 0)], ['Changed rows', fmt(changedRows, 0)], ['Changed cells', fmt(d.changed.length, 0)], ['Unchanged rows', fmt(d.unchanged, 0)]], extra: [] }, `${a.base}-vs-${b.base}-comparison`);
      } catch (e) { err.textContent = e.message; rv.show(null); }
    };
    const refresh = () => { const a = A.cur(); ctl.classList.toggle('hidden', !a); if (a) { keys.set(a.headers, [0]); } run(); };
    const A = picker({ label: 'File 1 (the original / older)', onChange: refresh }), B = picker({ label: 'File 2 (the new / updated)', onChange: run });
    ctl.append(panel(keys.el, row(trim, ci), h('div', { style: { marginTop: '10px' } }, actions(button('Compare', run, 'primary')))));
    ctl.addEventListener('change', debounce(run, 250));
    root.append(cols(A.el, B.el), ctl, err, rv.el);
  },

  /* ---------- 16. VLOOKUP / join ---------- */
  'excel-vlookup'(root) {
    const lk = colSelect('Key column in the main sheet'), rk = colSelect('Key column in the lookup sheet'), bring = colMulti('Columns to bring across from the lookup sheet');
    const mode = select([['left', 'Keep every main row (like VLOOKUP, blanks if no match)'], ['inner', 'Keep only rows that match']], 'left');
    const multi = select([['first', 'First match only (like VLOOKUP)'], ['all', 'One output row per match']], 'first');
    const ci = checkbox('Ignore upper/lower case', true), trim = checkbox('Ignore leading/trailing spaces', true);
    const err = errorBox(), rv = resultView(), ctl = h('div', { class: 'hidden' });
    const run = () => {
      err.textContent = ''; const a = A.cur(), b = B.cur();
      if (!a || !b) { rv.show(null); return; }
      try {
        const take = bring.get(); if (!take.length) throw new Error('Tick at least one column to bring across.');
        const j = joinTables({ left: a.data, right: b.data, lk: lk.get(), rk: rk.get(), take, mode: mode.value, ci: ci.checked, trim: trim.checked, multi: multi.value });
        const used = new Set(a.headers.map(x => x.toLowerCase()));
        const newHead = take.map(c => { let n = b.headers[c]; if (used.has(n.toLowerCase())) n += ' (lookup)'; used.add(n.toLowerCase()); return n; });
        const head = [...a.headers, ...newHead];
        const sheets = [{ name: 'Result', rows: [head, ...j.rows] }];
        if (j.unmatched) sheets.push({ name: 'Unmatched', rows: [a.headers, ...j.unmatchedLeft] });
        const base = `${a.base}-lookup`;
        const notes = [];
        if (j.dupRightKeys) notes.push(`${fmt(j.dupRightKeys, 0)} key(s) appear more than once in the lookup sheet. ${multi.value === 'first' ? 'The first match was used.' : 'Every match produced its own row.'}`);
        if (j.rightKeysUnused) notes.push(`${fmt(j.rightKeysUnused, 0)} key(s) in the lookup sheet matched nothing in the main sheet.`);
        rv.show({ sheets, notes, suffix: '', info: [['Main rows', fmt(a.data.length, 0)], ['Matched', fmt(j.matched, 0)], ['Unmatched', fmt(j.unmatched, 0)], ['Match rate', a.data.length ? (j.matched / a.data.length * 100).toFixed(1) + '%' : '-']],
          extra: j.unmatched ? [{ label: 'Download unmatched rows (CSV)', fn: () => download(csvBlob(sheets[1].rows, { bom: true }), outName(base, '-unmatched', 'csv')) }] : [] }, base);
      } catch (e) { err.textContent = e.message; rv.show(null); }
    };
    const sync = () => {
      const a = A.cur(), b = B.cur(); ctl.classList.toggle('hidden', !(a && b));
      if (a) lk.set(a.headers, 0);
      if (b) { rk.set(b.headers, 0); bring.set(b.headers, b.headers.map((_, i) => i).filter(i => i > 0)); }
      run();
    };
    const A = picker({ label: 'Main sheet (rows you want to enrich)', onChange: sync }), B = picker({ label: 'Lookup sheet (where the extra columns live)', onChange: sync });
    ctl.append(panel(row(lk.el, rk.el), h('div', { style: { height: '10px' } }), bring.el, h('div', { style: { height: '10px' } }), row(field('Rows', mode), field('Duplicate keys', multi)), h('div', { style: { marginTop: '10px' } }, row(ci, trim)), h('div', { style: { marginTop: '10px' } }, actions(button('Run lookup', run, 'primary')))));
    ctl.addEventListener('change', debounce(run, 250));
    root.append(cols(A.el, B.el), ctl, err, rv.el);
  },

  /* ---------- 17. pivot ---------- */
  'excel-pivot'(root) {
    const rowF = colSelect('Rows (group by)'), colF = colSelect('Columns (optional)', { none: true }), valF = colSelect('Values', { none: true, hint: '(none) counts rows' });
    const agg = select(AGGS, 'sum'), sort = select([['asc', 'A → Z'], ['desc', 'Z → A'], ['first', 'Order of appearance']], 'asc'), totals = checkbox('Grand totals', true);
    makeTool(root, {
      setup: (v) => {
        rowF.set(v.headers, 0); colF.set(v.headers, -1);
        // sensible default value column: first column that is mostly numeric
        let vi = -1; const probe = v.data.slice(0, 200);
        for (let j = 0; j < v.width && vi < 0; j++) { let n = 0, t = 0; for (const r of probe) { if (isBlank(r[j])) continue; t++; if (toNum(r[j]) === toNum(r[j])) n++; } if (t && n / t > 0.8 && j !== 0) vi = j; }
        valF.set(v.headers, vi); agg.value = vi >= 0 ? 'sum' : 'count';
        return { nodes: [row(rowF.el, colF.el, valF.el), row(field('Summarise with', agg), field('Sort labels', sort), totals)], read: () => ({}) };
      },
      run: (v) => {
        const ri = rowF.get(), ci = colF.get(), vi = valF.get();
        if (ci === ri && ci >= 0) throw new Error('Rows and Columns must be different fields.');
        let a = agg.value; if (vi < 0 && a !== 'count') a = 'count';
        const p = pivotCompute(v.data, ri, ci, vi, a, sort.value);
        if (p.colKeys.length > 5000) throw new Error(`The Columns field has ${fmt(p.colKeys.length, 0)} distinct values - too many to lay out. Choose a field with fewer values.`);
        const label = AGGS.find(x => x[0] === a)[1];
        const rows = pivotToRows(p, { rowName: v.headers[ri], totals: totals.checked, valName: vi >= 0 ? `${label} of ${v.headers[vi]}` : 'Count of rows' });
        return { sheets: [{ name: 'Pivot', rows }], suffix: '-pivot', info: [['Row groups', fmt(p.rowKeys.length, 0)], ['Column groups', ci >= 0 ? fmt(p.colKeys.length, 0) : '-'], ['Grand total', fmt(p.grand, 4)]], notes: vi >= 0 && a !== 'count' && a !== 'distinct' ? ['Text that is not numeric (and blanks) are ignored when summing. Numbers like "1,23,456" and "₹1,200" are understood.'] : [] };
      },
    });
  },

  /* ---------- 18. group totals ---------- */
  'excel-group-totals'(root) {
    const grp = colSelect('Group by'), vals = colMulti('Value column(s) to total'), agg = select(AGGS, 'sum');
    const mode = select([['summary', 'Summary table (one row per group)'], ['inline', 'Original rows with a subtotal row after each group']], 'summary');
    const sortG = checkbox('Sort groups A → Z', true), cnt = checkbox('Include a row count', true);
    makeTool(root, {
      setup: (v) => {
        grp.set(v.headers, 0);
        const probe = v.data.slice(0, 200), numeric = v.headers.map((_, j) => { let n = 0, t = 0; for (const r of probe) { if (isBlank(r[j])) continue; t++; if (toNum(r[j]) === toNum(r[j])) n++; } return t && n / t > 0.8 && j !== 0; });
        vals.set(v.headers, numeric.map((x, i) => x ? i : -1).filter(i => i >= 0));
        return { nodes: [row(grp.el, field('Calculate', agg), field('Layout', mode)), vals.el, row(sortG, cnt)], read: () => ({}) };
      },
      run: (v) => {
        const gi = grp.get(), vi = vals.get().filter(j => j !== gi); if (!vi.length) throw new Error('Tick at least one value column (other than the group column).');
        const a = agg.value, label = AGGS.find(x => x[0] === a)[1];
        const groups = new Map(), grand = vi.map(() => makeAcc(a));
        for (const r of v.data) {
          const lab = cs(r[gi]).trim() || '(blank)', k = lab.toLowerCase();
          let g = groups.get(k); if (!g) groups.set(k, g = { label: lab, rows: [], accs: vi.map(() => makeAcc(a)) });
          g.rows.push(r);
          vi.forEach((j, n) => { const raw = r[j], x = toNum(raw); addAcc(g.accs[n], raw, x); addAcc(grand[n], raw, x); });
        }
        let list = [...groups.values()];
        if (sortG.checked) list.sort((x, y) => cmpVals(x.label, y.label));
        const gv = (acc) => aggVal(acc, a);
        let rows;
        if (mode.value === 'summary') {
          rows = [[v.headers[gi], ...(cnt.checked ? ['Rows'] : []), ...vi.map(j => `${label} of ${v.headers[j]}`)]];
          for (const g of list) rows.push([g.label, ...(cnt.checked ? [g.rows.length] : []), ...g.accs.map(gv)]);
          rows.push(['Grand total', ...(cnt.checked ? [v.data.length] : []), ...grand.map(gv)]);
        } else {
          rows = v.header ? [v.headers] : [];
          for (const g of list) {
            rows.push(...g.rows);
            const sub = new Array(v.width).fill(''); sub[gi] = `${g.label} ${label.toLowerCase()}`; vi.forEach((j, n) => sub[j] = gv(g.accs[n])); rows.push(sub);
          }
          const gt = new Array(v.width).fill(''); gt[gi] = `Grand ${label.toLowerCase()}`; vi.forEach((j, n) => gt[j] = gv(grand[n])); rows.push(gt);
        }
        return { sheets: [{ name: 'Group totals', rows }], header: mode.value === 'summary' || v.header, suffix: '-totals', info: [['Groups', fmt(list.length, 0)], ['Rows', fmt(v.data.length, 0)]] };
      },
    });
  },

  /* ---------- 19. sort & filter ---------- */
  'excel-sort-filter'(root) {
    const sorts = [0, 1, 2].map(i => ({ col: colSelect(i ? `Then by` : 'Sort by', { none: true }), dir: select([['asc', 'A → Z / low → high'], ['desc', 'Z → A / high → low']], 'asc') }));
    const filters = [0, 1, 2].map(i => ({ col: colSelect(i ? 'And filter column' : 'Filter column', { none: true }), op: select(FILTER_OPS, 'contains'), val: input({ placeholder: 'value' }) }));
    const combine = select([['and', 'Rows must match all filters'], ['or', 'Rows may match any filter']], 'and'), mc = checkbox('Match case', false);
    makeTool(root, {
      setup: (v) => {
        sorts.forEach(s => s.col.set(v.headers, -1)); filters.forEach(f => f.col.set(v.headers, -1));
        return { nodes: [...sorts.map(s => row(s.col.el, field('Order', s.dir))), h('div', { style: { height: '6px' } }), ...filters.map(f => row(f.col.el, field('Condition', f.op), field('Value', f.val))), row(field('Combine filters', combine), mc)], read: () => ({}) };
      },
      run: (v) => {
        let rows = v.data;
        const preds = [];
        for (const f of filters) { const c = f.col.get(); if (c < 0) continue; const op = f.op.value; if (f.val.value === '' && !['empty', 'notempty'].includes(op)) continue; try { preds.push([c, makeFilter(op, f.val.value, mc.checked)]); } catch (e) { throw new Error('Invalid pattern: ' + e.message); } }
        if (preds.length) rows = rows.filter(r => combine.value === 'and' ? preds.every(([c, p]) => p(r[c] ?? '')) : preds.some(([c, p]) => p(r[c] ?? '')));
        const keys = sorts.map(s => [s.col.get(), s.dir.value === 'desc']).filter(([c]) => c >= 0);
        if (keys.length) {
          rows = rows.slice();
          rows.sort((x, y) => { for (const [c, desc] of keys) { const a = x[c] ?? '', b = y[c] ?? '', ba = isBlank(a), bb = isBlank(b); let r; if (ba || bb) r = ba && bb ? 0 : ba ? 1 : -1; else { r = cmpVals(a, b); if (desc) r = -r; } if (r) return r; } return 0; });
        }
        return { sheets: [{ name: 'Result', rows: [...(v.header ? [v.headers] : []), ...rows] }], suffix: '-filtered', info: [['Rows in', fmt(v.data.length, 0)], ['Rows out', fmt(rows.length, 0)]], notes: [!keys.length && !preds.length ? 'Choose a column to sort by or a filter condition above.' : ''].filter(Boolean) };
      },
    });
  },

  /* ---------- 20. clean ---------- */
  'excel-clean'(root) {
    const o = { trim: checkbox('Trim spaces at the start and end', true), collapse: checkbox('Collapse repeated spaces into one', true), invisible: checkbox('Remove invisible characters and non-breaking spaces', true), breaks: checkbox('Replace line breaks and tabs with a space', false) };
    const kase = select([['', 'Leave as is'], ['upper', 'UPPER CASE'], ['lower', 'lower case'], ['proper', 'Proper Case']], '');
    const dropRows = checkbox('Remove empty rows', true), dropCols = checkbox('Remove empty columns', true), cols_ = colMulti('Apply text cleaning to');
    makeTool(root, {
      setup: (v) => { cols_.set(v.headers, 'all'); return { nodes: [row(...Object.values(o)), row(field('Change case', kase), dropRows, dropCols), cols_.el], read: () => ({}) }; },
      run: (v) => {
        const opts = { trim: o.trim.checked, collapse: o.collapse.checked, invisible: o.invisible.checked, breaks: o.breaks.checked, case: kase.value };
        const sel = new Set(cols_.get()); let changed = 0;
        let rows = v.data.map(r => { const n = new Array(v.width); for (let j = 0; j < v.width; j++) { const c = r[j] ?? ''; if (sel.has(j) && typeof c === 'string') { const t = tidyText(c, opts); if (t !== c) changed++; n[j] = t; } else n[j] = c; } return n; });
        let removedRows = 0, removedCols = 0, head = v.headers.slice();
        if (dropRows.checked) { const b = rows.length; rows = rows.filter(r => r.some(c => !isBlank(c))); removedRows = b - rows.length; }
        if (dropCols.checked) {
          const keep = []; for (let j = 0; j < v.width; j++) if (rows.some(r => !isBlank(r[j]))) keep.push(j);
          removedCols = v.width - keep.length; if (removedCols) { rows = rows.map(r => keep.map(j => r[j])); head = keep.map(j => v.headers[j]); }
        }
        return { sheets: [{ name: v.name, rows: [...(v.header ? [head] : []), ...rows] }], suffix: '-clean', info: [['Cells changed', fmt(changed, 0)], ['Empty rows removed', fmt(removedRows, 0)], ['Empty columns removed', fmt(removedCols, 0)]] };
      },
    });
  },

  /* ---------- 21. find & replace ---------- */
  'excel-find-replace'(root) {
    const find = input({ placeholder: 'Text to find' }), rep = input({ placeholder: 'Replace with (leave empty to delete the text)' });
    const mc = checkbox('Match case', false), whole = checkbox('Match the entire cell', false), re = checkbox('Regular expression', false), all = checkbox('Search all sheets', true);
    makeTool(root, {
      showHeader: false,
      setup: (v) => ({ nodes: [row(field('Find', find), field('Replace with', rep)), row(mc, whole, re, v.sheets.length > 1 ? all : h('span'))], read: () => ({}) }),
      run: (v) => {
        const f = find.value; if (!f) throw new Error('Type the text to find.');
        let rx; try { rx = new RegExp(re.checked ? (whole.checked ? `^(?:${f})$` : f) : (whole.checked ? '^' : '') + f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + (whole.checked ? '$' : ''), 'g' + (mc.checked ? '' : 'i')); } catch (e) { throw new Error('Invalid regular expression: ' + e.message); }
        const rr = rep.value, literal = !re.checked, targets = all.checked && v.sheets.length > 1 ? v.sheets : [v.sheet];
        let cells = 0; const perSheet = [], log = [];
        const sheets = v.sheets.map(s => {
          if (!targets.includes(s)) return { name: s.name, rows: s.rows };
          let n = 0;
          const rows = s.rows.map((r, i) => r.map((c, j) => {
            if (c === '' || c == null || typeof c === 'boolean') return c;
            const t = cs(c); rx.lastIndex = 0; if (!rx.test(t)) return c; rx.lastIndex = 0;
            const nt = literal ? t.replace(rx, () => rr) : t.replace(rx, rr);
            if (nt === t) return c;
            n++; if (log.length < 12) log.push(`${s.name}!${numToCol(j + 1)}${i + 1}: "${disp(t)}" → "${disp(nt)}"`);
            return typeof c === 'number' ? typeCell(nt) : nt;
          }));
          cells += n; perSheet.push([s.name, n]); return { name: s.name, rows };
        });
        return { sheets, header: false, suffix: '-replaced', info: [['Cells changed', fmt(cells, 0)], ['Sheets searched', targets.length]], notes: [...perSheet.filter(x => x[1]).map(([n, c]) => `${n}: ${fmt(c, 0)} cell(s) changed`), ...(log.length ? ['First changes:'] : []), ...log], };
      },
    });
  },

  /* ---------- 22. text to columns ---------- */
  'excel-text-to-columns'(root) {
    const col = colSelect('Column to split'), d = select([[',', 'Comma ,'], [';', 'Semicolon ;'], ['\t', 'Tab'], [' ', 'Space'], ['|', 'Pipe |'], ['-', 'Hyphen -'], ['/', 'Slash /'], [':', 'Colon :'], ['custom', 'Custom text…']], ',');
    const custom = input({ placeholder: 'e.g. ", " or ::' }), trim = checkbox('Trim spaces around each part', true), collapse = checkbox('Treat repeated delimiters as one', false), keep = checkbox('Keep the original column', false), conv = checkbox('Convert numeric parts to numbers', true);
    const max = num(0, { min: 0, step: 1 });
    makeTool(root, {
      setup: (v) => { col.set(v.headers, 0); return { nodes: [row(col.el, field('Delimiter', d), field('Custom delimiter', custom), field('Max parts (0 = all)', max)), row(trim, collapse, keep, conv)], read: () => ({}) }; },
      run: (v) => {
        const ci = col.get(), delim = d.value === 'custom' ? custom.value : d.value;
        if (!delim) throw new Error('Enter the custom delimiter.');
        const m = Math.max(0, Math.floor(+max.value) || 0), o = { trim: trim.checked, collapse: collapse.checked, max: m };
        const split = v.data.map(r => splitText(cs(r[ci]), delim, o)); let k = 0; for (const p of split) if (p.length > k) k = p.length;
        if (k > 500) throw new Error('That would create more than 500 columns. Check the delimiter.');
        k = Math.max(k, 1);
        const rows = v.data.map((r, i) => { const o2 = []; for (let j = 0; j < v.width; j++) { if (j === ci) { if (keep.checked) o2.push(r[j] ?? ''); for (let q = 0; q < k; q++) { const t = split[i][q] ?? ''; o2.push(conv.checked && t !== '' ? typeCell(t) : t); } } else o2.push(r[j] ?? ''); } return o2; });
        const head = []; v.headers.forEach((x, j) => { if (j === ci) { if (keep.checked) head.push(x); for (let q = 1; q <= k; q++) head.push(`${x} ${q}`); } else head.push(x); });
        return { sheets: [{ name: v.name, rows: [...(v.header ? [head] : []), ...rows] }], suffix: '-split', info: [['New columns', k], ['Rows', fmt(rows.length, 0)]] };
      },
    });
  },

  /* ---------- 23. combine columns ---------- */
  'excel-combine-columns'(root) {
    const cols_ = colMulti('Columns to join (joined in sheet order)'), sep = input({ value: ' ', placeholder: 'separator' }), name = input({ value: 'Combined' });
    const skip = checkbox('Skip blank cells (no doubled separators)', true), rem = checkbox('Remove the original columns', false), pos = select([['end', 'At the end'], ['after', 'After the last joined column'], ['start', 'At the start']], 'end');
    makeTool(root, {
      setup: (v) => { cols_.set(v.headers, v.headers.length > 1 ? [0, 1] : [0]); return { nodes: [cols_.el, row(field('Separator', sep, 'Use \\t for a tab, \\n for a line break'), field('New column name', name), field('Place the new column', pos)), row(skip, rem)], read: () => ({}) }; },
      run: (v) => {
        const sel = cols_.get(); if (sel.length < 2) throw new Error('Tick at least two columns to join.');
        const s = sep.value.replace(/\\t/g, '\t').replace(/\\n/g, '\n');
        const joined = v.data.map(r => { const parts = sel.map(j => cs(r[j]).trim()); return (skip.checked ? parts.filter(Boolean) : parts).join(s); });
        const last = sel[sel.length - 1], drop = new Set(rem.checked ? sel : []);
        const build = (src, extra, label) => {
          const o = [];
          if (pos.value === 'start') o.push(label);
          for (let j = 0; j < v.width; j++) { if (!drop.has(j)) o.push(src[j] ?? ''); if (j === last && pos.value === 'after') o.push(label); }
          if (pos.value === 'end') o.push(label); return o;
        };
        const rows = v.data.map((r, i) => build(r, 0, joined[i]));
        const head = build(v.headers, 0, name.value || 'Combined');
        return { sheets: [{ name: v.name, rows: [...(v.header ? [head] : []), ...rows] }], suffix: '-combined', info: [['Columns joined', sel.length], ['Rows', fmt(rows.length, 0)]] };
      },
    });
  },

  /* ---------- 24. transpose ---------- */
  'excel-transpose'(root) {
    makeTool(root, {
      showHeader: false, hint: 'Rows become columns and columns become rows. Excel allows at most 16,384 columns, so very long sheets can only be saved as CSV.',
      run: (v) => {
        const [nr, nc] = dims(v.rows), t = Array.from({ length: nc }, (_, j) => new Array(nr));
        for (let i = 0; i < nr; i++) { const r = v.rows[i]; for (let j = 0; j < nc; j++) t[j][i] = r[j] ?? ''; }
        return { sheets: [{ name: v.name, rows: t }], header: false, suffix: '-transposed', info: [['Rows', fmt(nc, 0)], ['Columns', fmt(nr, 0)]], notes: nr > 16384 ? ['The result has more than 16,384 columns: XLSX download will fail, use CSV.'] : [] };
      },
    });
  },

  /* ---------- 25. unpivot ---------- */
  'excel-unpivot'(root) {
    const ids = colMulti('Columns to keep as they are (identifiers)'), vals = colMulti('Columns to turn into rows (usually months, years, categories)');
    const an = input({ value: 'Attribute' }), vn = input({ value: 'Value' }), skip = checkbox('Skip blank values', true);
    makeTool(root, {
      hint: 'Turns a wide table (one column per month, say) into a long table with one row per value.',
      setup: (v) => { ids.set(v.headers, [0]); vals.set(v.headers, v.headers.map((_, i) => i).filter(i => i > 0)); return { nodes: [ids.el, vals.el, row(field('Name for the headers column', an), field('Name for the values column', vn), skip)], read: () => ({}) }; },
      run: (v) => {
        const idc = ids.get(), idSet = new Set(idc), vc = vals.get().filter(j => !idSet.has(j));
        if (!vc.length) throw new Error('Tick at least one column to turn into rows (different from the identifier columns).');
        if (v.data.length * vc.length > 1048575) throw new Error('The result would exceed 1,048,575 rows.');
        const rows = [];
        for (const r of v.data) for (const j of vc) { const x = r[j] ?? ''; if (skip.checked && isBlank(x)) continue; rows.push([...idc.map(c => r[c] ?? ''), v.headers[j], x]); }
        return { sheets: [{ name: 'Unpivoted', rows: [[...idc.map(c => v.headers[c]), an.value || 'Attribute', vn.value || 'Value'], ...rows] }], suffix: '-unpivoted', info: [['Rows in', fmt(v.data.length, 0)], ['Rows out', fmt(rows.length, 0)], ['Columns unpivoted', vc.length]] };
      },
    });
  },

  /* ---------- 26. column stats ---------- */
  'excel-column-stats'(root) {
    makeTool(root, {
      run: (v) => {
        const rows = [['Column', 'Type', 'Count', 'Blank', 'Distinct', 'Sum', 'Average', 'Min', 'Max', 'Median', 'Most common']];
        for (let j = 0; j < v.width; j++) {
          let blank = 0, nums = [], dates = 0, texts = 0; const freq = new Map(); let dmin = null, dmax = null;
          for (const r of v.data) {
            const c = r[j]; if (isBlank(c)) { blank++; continue; }
            const k = cs(c); freq.set(k, (freq.get(k) || 0) + 1);
            if (c instanceof Date) { dates++; if (!dmin || c < dmin) dmin = c; if (!dmax || c > dmax) dmax = c; continue; }
            const x = toNum(c); if (x === x) nums.push(x); else texts++;
          }
          const count = v.data.length - blank;
          let type = 'Empty'; if (count) type = nums.length / count >= 0.9 ? 'Number' : dates / count >= 0.9 ? 'Date' : texts === count ? 'Text' : 'Mixed';
          let top = ''; let tn = 0; for (const [k, n] of freq) if (n > tn) { tn = n; top = k; }
          let sum = '', avg = '', mn = '', mx = '', med = '';
          if (nums.length && (type === 'Number' || type === 'Mixed')) {
            let s = 0, lo = Infinity, hi = -Infinity; for (const x of nums) { s += x; if (x < lo) lo = x; if (x > hi) hi = x; }
            const sorted = Float64Array.from(nums).sort(); const m = sorted.length >> 1;
            sum = Number(s.toPrecision(15)); avg = Number((s / nums.length).toPrecision(12)); mn = lo; mx = hi; med = sorted.length % 2 ? sorted[m] : (sorted[m - 1] + sorted[m]) / 2;
          } else if (type === 'Date') { mn = dateStr(dmin); mx = dateStr(dmax); }
          rows.push([v.headers[j], type, count, blank, freq.size, sum, avg, mn, mx, med, count ? `${disp(top)} (×${fmt(tn, 0)})` : '']);
        }
        return { sheets: [{ name: 'Column statistics', rows }], suffix: '-stats', info: [['Rows', fmt(v.data.length, 0)], ['Columns', v.width]], notes: ['Sum, average, min, max and median count only numeric cells (numbers stored as text such as "1,200" are included).'] };
      },
    });
  },

  /* ---------- 27. chart ---------- */
  async 'excel-chart'(root) {
    const Chart = await lib.chart().catch(e => { root.append(h('p', { class: 'error' }, e.message)); return null; });
    if (!Chart) return;
    const lab = colSelect('Labels (X axis / slices)'), ser = colMulti('Value column(s)');
    const type = select([['bar', 'Bar (vertical)'], ['hbar', 'Bar (horizontal)'], ['line', 'Line'], ['area', 'Area'], ['pie', 'Pie'], ['doughnut', 'Doughnut']], 'bar');
    const maxN = num(30, { min: 1, max: 500, step: 1 }), group = checkbox('Add up rows that share a label', true), stacked = checkbox('Stack series', false), title = input({ placeholder: 'Chart title (optional)' });
    const order = select([['none', 'Sheet order'], ['desc', 'Largest first'], ['asc', 'Smallest first']], 'none');
    const wrap = h('div', { style: { position: 'relative', height: '440px' } }), cv = h('canvas'); wrap.append(cv);
    const err = errorBox(), body = h('div', { class: 'hidden', style: { display: 'flex', flexDirection: 'column', gap: '12px' } });
    let chart = null, view = null;
    const draw = () => {
      err.textContent = ''; if (!view) return;
      try {
        const li = lab.get(), si = ser.get(); if (!si.length) throw new Error('Tick at least one value column.');
        let labels = [], sets = si.map(() => []);
        if (group.checked) {
          const m = new Map();
          for (const r of view.data) { const l = cs(r[li]).trim() || '(blank)', k = l.toLowerCase(); let e = m.get(k); if (!e) m.set(k, e = { l, v: si.map(() => 0) }); si.forEach((j, n) => { const x = toNum(r[j]); if (x === x) e.v[n] += x; }); }
          let list = [...m.values()];
          if (order.value !== 'none') list.sort((a, b) => order.value === 'desc' ? b.v[0] - a.v[0] : a.v[0] - b.v[0]);
          list = list.slice(0, +maxN.value || 30); labels = list.map(e => e.l); sets = si.map((_, n) => list.map(e => Number(e.v[n].toPrecision(12))));
        } else {
          let list = view.data.map(r => ({ l: cs(r[li]).trim() || '(blank)', v: si.map(j => { const x = toNum(r[j]); return x === x ? x : 0; }) }));
          if (order.value !== 'none') list.sort((a, b) => order.value === 'desc' ? b.v[0] - a.v[0] : a.v[0] - b.v[0]);
          list = list.slice(0, +maxN.value || 30); labels = list.map(e => e.l); sets = si.map((_, n) => list.map(e => e.v[n]));
        }
        if (!labels.length) throw new Error('There is no data to chart.');
        const pie = type.value === 'pie' || type.value === 'doughnut';
        const hue = (i, n) => `hsl(${Math.round(210 + i * 360 / Math.max(n, 6)) % 360} 62% 54%)`;
        const datasets = (pie ? [si[0]] : si).map((j, n) => ({
          label: view.headers[j], data: sets[n],
          backgroundColor: pie ? labels.map((_, i) => hue(i, labels.length)) : (type.value === 'area' ? hue(n, si.length).replace(')', ' / .35)') : hue(n, si.length)),
          borderColor: pie ? 'rgba(255,255,255,.6)' : hue(n, si.length), borderWidth: type.value === 'line' || type.value === 'area' ? 2 : 1, fill: type.value === 'area', tension: 0.25, pointRadius: labels.length > 60 ? 0 : 3,
        }));
        if (chart) chart.destroy();
        Chart.defaults.color = getComputedStyle(root).color || '#666';
        const grid = { color: 'rgba(128,128,128,.22)' };
        chart = new Chart(cv, {
          type: pie ? type.value : (type.value === 'hbar' ? 'bar' : type.value === 'area' ? 'line' : type.value),
          data: { labels, datasets },
          options: {
            responsive: true, maintainAspectRatio: false, animation: { duration: 250 }, indexAxis: type.value === 'hbar' ? 'y' : 'x',
            plugins: { title: { display: !!title.value, text: title.value, font: { size: 16 } }, legend: { display: pie || datasets.length > 1 } },
            scales: pie ? {} : { x: { stacked: stacked.checked, grid }, y: { stacked: stacked.checked, grid, beginAtZero: true } },
          },
        });
      } catch (e) { err.textContent = e.message; }
    };
    const png = () => {
      if (!chart) return; const out2 = document.createElement('canvas'); out2.width = cv.width; out2.height = cv.height;
      const c = out2.getContext('2d'); c.fillStyle = getComputedStyle(document.body).backgroundColor || '#fff'; c.fillRect(0, 0, out2.width, out2.height); c.drawImage(cv, 0, 0);
      out2.toBlob(b => b && download(b, outName(view.base, '-chart', 'png')));
    };
    body.append(panel(row(lab.el, field('Chart type', type), field('Sort', order), field('Max categories', maxN)), h('div', { style: { height: '10px' } }), ser.el, h('div', { style: { marginTop: '10px' } }, row(field('Title', title), group, stacked))), actions(button('Download PNG', png, 'primary')), err, panel(wrap));
    body.addEventListener('input', debounce(draw, 200)); body.addEventListener('change', debounce(draw, 100));
    const P = picker({ onChange: (v) => {
      view = v; body.classList.toggle('hidden', !v); if (!v) return;
      lab.set(v.headers, 0);
      const probe = v.data.slice(0, 200); let first = -1;
      const numericCols = v.headers.map((_, j) => { let n = 0, t = 0; for (const r of probe) { if (isBlank(r[j])) continue; t++; if (toNum(r[j]) === toNum(r[j])) n++; } return t > 0 && n / t > 0.8; });
      first = numericCols.findIndex((x, j) => x && j !== 0); if (first < 0) first = Math.min(1, v.width - 1);
      ser.set(v.headers, [first]); draw();
    } });
    root.append(P.el, body);
    onLeave(() => { if (chart) chart.destroy(); });
  },

  /* ---------- 28. sheet info ---------- */
  'excel-sheet-info'(root) {
    const err = errorBox(), body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px' } });
    const analyse = async (file) => {
      clear(body); err.textContent = '';
      try {
        const x = await loadWorkbook(file, { formulas: true }), XLSX = x.XLSX, wb = x.wb, meta = wb.Workbook?.Sheets || [];
        const sheetRows = [], mergeRows = [];
        let totalF = 0, totalM = 0, totalCells = 0;
        wb.SheetNames.forEach((name, i) => {
          const ws = wb.Sheets[name], ref = ws && ws['!ref'], rg = ref ? XLSX.utils.decode_range(ref) : null;
          let cells = 0, formulas = 0;
          for (const k in ws) { if (k.charCodeAt(0) === 33) continue; const c = ws[k]; if (c && c.t === 'z' && c.v == null && c.f == null) continue; cells++; if (c && c.f) formulas++; }
          const merges = ws && ws['!merges'] ? ws['!merges'] : [];
          merges.slice(0, 200).forEach(m => mergeRows.push([name, XLSX.utils.encode_range(m)]));
          const hid = meta[i]?.Hidden; totalF += formulas; totalM += merges.length; totalCells += cells;
          sheetRows.push([name, hid === 2 ? 'Very hidden' : hid ? 'Hidden' : 'Visible', ref || '(empty)', rg ? rg.e.r - rg.s.r + 1 : 0, rg ? rg.e.c - rg.s.c + 1 : 0, cells, formulas, merges.length]);
        });
        const names = (wb.Workbook?.Names || []).map(n => [n.Name, n.Ref, n.Sheet != null ? (wb.SheetNames[n.Sheet] || n.Sheet) : 'Workbook', n.Hidden ? 'Hidden' : '']);
        const P = wb.Props || {}, props = [['File', `${file.name} (${fmtBytes(file.size)})`], ['Type', ext(file.name).toUpperCase()], ['Title', P.Title], ['Author', P.Author], ['Last saved by', P.LastAuthor], ['Application', P.Application], ['Created', P.CreatedDate ? dateStr(new Date(P.CreatedDate)) : ''], ['Modified', P.ModifiedDate ? dateStr(new Date(P.ModifiedDate)) : '']].filter(p => p[1]);
        const sheetHead = ['Sheet', 'Visibility', 'Used range', 'Rows', 'Columns', 'Non-empty cells', 'Formulas', 'Merged ranges'];
        addAll(body, stats([['Sheets', wb.SheetNames.length], ['Cells with content', fmt(totalCells, 0)], ['Formulas', fmt(totalF, 0)], ['Merged ranges', fmt(totalM, 0)], ['Defined names', names.length]]),
          panel(h('h3', {}, 'Sheets'), table(sheetHead, sheetRows.map(r => r.map(c => typeof c === 'number' ? fmt(c, 0) : c)))),
          names.length ? panel(h('h3', {}, 'Defined names'), table(['Name', 'Refers to', 'Scope', ''], names)) : null,
          mergeRows.length ? panel(h('h3', {}, 'Merged cells'), table(['Sheet', 'Range'], mergeRows.slice(0, 100)), mergeRows.length > 100 ? note(`Showing 100 of ${fmt(mergeRows.length, 0)} (the downloaded report lists up to 200 per sheet).`) : null) : null,
          props.length ? panel(h('h3', {}, 'Document'), kv(props)) : null,
          ext(file.name) === 'csv' || ext(file.name) === 'tsv' ? note('CSV files hold plain values only: no formulas, merged cells or names.') : null,
          actions(button('Download report (XLSX)', guarded(() => saveXlsx([{ name: 'Sheets', rows: [sheetHead, ...sheetRows] }, { name: 'Defined names', rows: [['Name', 'Refers to', 'Scope', 'Hidden'], ...names] }, { name: 'Merged cells', rows: [['Sheet', 'Range'], ...mergeRows] }], outName(x.base, '-info', 'xlsx')), err), 'primary')));
      } catch (e) { err.textContent = e.message; }
    };
    root.append(fileDrop({ accept: ACCEPT, onFiles: ([f]) => analyse(f) }), err, body);
  },

  /* ---------- 29. formula extractor ---------- */
  'excel-formula-extractor'(root) {
    const err = errorBox(), box = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } });
    const q = input({ placeholder: 'Filter by sheet, cell or formula text…' }), rv = resultView(), ctl = h('div', { class: 'hidden' });
    let all = [], usage = [], base = 'formulas';
    const show = () => {
      const t = q.value.trim().toLowerCase(), list = t ? all.filter(r => r[0].toLowerCase().includes(t) || r[1].toLowerCase().includes(t) || r[2].toLowerCase().includes(t)) : all;
      rv.show({ sheets: [{ name: 'Formulas', rows: [['Sheet', 'Cell', 'Formula', 'Cached value'], ...list] }, { name: 'Function usage', rows: [['Function', 'Times used'], ...usage] }], suffix: '-formulas', info: [['Formulas found', fmt(all.length, 0)], ['Shown', fmt(list.length, 0)], ['Distinct functions', usage.length]],
        notes: ['Preview sheet "Function usage" shows which functions appear most often.'] }, base);
    };
    q.addEventListener('input', debounce(show, 200));
    const run = async (file) => {
      err.textContent = ''; rv.show(null);
      try {
        const x = await loadWorkbook(file, { formulas: true }), XLSX = x.XLSX; base = x.base; all = []; const cnt = new Map();
        for (const name of x.wb.SheetNames) {
          const ws = x.wb.Sheets[name]; const found = [];
          for (const k in ws) { if (k.charCodeAt(0) === 33) continue; const c = ws[k]; if (c && c.f) found.push([k, c, XLSX.utils.decode_cell(k)]); }
          found.sort((a, b) => a[2].r - b[2].r || a[2].c - b[2].c);
          for (const [k, c] of found) {
            const f = (c.F ? '{=' + c.f + '}' : '=' + c.f), v = c.t === 'd' ? dateStr(c.v) : (c.w ?? (c.v ?? ''));
            all.push([name, k, f, v]);
            for (const m of c.f.toUpperCase().replace(/"(?:[^"]|"")*"/g, '""').matchAll(/([A-Z_][A-Z0-9_.]*)\s*\(/g)) { const fn = m[1].replace(/^_XLFN\./, '').replace(/^_XLWS\./, ''); cnt.set(fn, (cnt.get(fn) || 0) + 1); }
          }
        }
        usage = [...cnt.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
        ctl.classList.toggle('hidden', !all.length);
        if (!all.length) { err.textContent = ext(file.name) === 'csv' ? 'CSV files do not contain formulas.' : 'No formulas found in this workbook (it may hold only values).'; return; }
        show();
      } catch (e) { err.textContent = e.message; }
    };
    ctl.append(field('Filter', q));
    root.append(fileDrop({ accept: ACCEPT, onFiles: ([f]) => run(f) }), err, ctl, rv.el);
  },

  /* ---------- 30. date converter ---------- */
  'excel-date-converter'(root) {
    const sys = select([['1900', 'Windows / modern Excel (1900 date system)'], ['1904', 'Old Mac Excel (1904 date system)']], '1900'), slash = select([['dmy', 'DD/MM/YYYY (India, UK)'], ['mdy', 'MM/DD/YYYY (US)']], 'dmy');
    const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const toDate = (line) => {
      const s = line.trim().replace(/,/g, ''); if (!s) return null;
      const n = Number(s); if (!isFinite(n)) return ['Not a number', ''];
      const p = serialToParts(n, sys.value === '1904');
      if (!p) return ['Out of range', ''];
      if (p.fake === 'zero') return [(p.H || p.Mi || p.S) ? `${pad2(p.H)}:${pad2(p.Mi)}:${pad2(p.S)}` : '1900-01-00', 'Excel day zero'];
      if (p.fake === 'leap') return [partsToText(p), 'Excel\'s phantom leap day'];
      return [partsToText(p), p.dow == null ? '' : DOW[p.dow]];
    };
    const toSerial = (line) => {
      const s = line.trim(); if (!s) return null;
      const p = parseDateText(s, slash.value); if (!p) return ['Unrecognised date', ''];
      if (p.timeOnly) return [String(Number(((p.H * 3600 + p.Mi * 60 + p.S) / 86400).toPrecision(15))), 'time only'];
      const r = partsToSerial(p.y, p.m, p.d, p.H, p.Mi, p.S, sys.value === '1904');
      return r == null ? ['Invalid / out of range', ''] : [String(r), ''];
    };
    const panelFor = (title, hint, sample, conv, cols2) => {
      const ta = textarea({ value: sample, rows: 7, placeholder: hint }), res = h('div'), last = { text: '' };
      const run = () => {
        const rows = ta.value.split(/\r?\n/).map(l => ({ l, r: conv(l) })).filter(x => x.r);
        last.text = rows.map(x => x.r[0]).join('\n');
        clear(res).append(rows.length ? table(cols2, rows.slice(0, 500).map(x => [x.l.trim(), x.r[0], x.r[1]])) : h('p', { class: 'note' }, 'Type or paste values, one per line.'));
      };
      ta.addEventListener('input', run); sys.addEventListener('change', run); slash.addEventListener('change', run); run();
      return panel(h('h3', {}, title), field('One value per line', ta), h('div', { style: { margin: '10px 0' } }, actions(copyBtn(() => last.text, 'Copy results'))), res);
    };
    root.append(panel(row(field('Date system', sys), field('Slash dates are', slash))),
      cols(panelFor('Serial number → date', '45658', '45658\n45658.5625\n61\n60\n44927', toDate, ['Serial', 'Date', 'Day']), panelFor('Date → serial number', '2025-01-01', '2025-01-01\n31/12/2024 18:30\n5 Mar 2024\n29 Feb 1900\n13:30', toSerial, ['Date', 'Serial', ''])),
      note('Excel counts days from 1 Jan 1900 (serial 1). It wrongly treats 1900 as a leap year, so serial 60 is a date that never existed (29 Feb 1900) and dates before 1 Mar 1900 follow Excel, not the real calendar. The 1904 system starts at 1 Jan 1904 (serial 0). A fraction is the time of day: 0.5 = 12:00.'));
  },

  /* ---------- 31. column letters ---------- */
  'excel-column-letters'(root) {
    const ta = textarea({ value: 'A\nZ\nAA\nXFD\n16384\n27\nB7\nA1:C5', rows: 8, placeholder: 'Letters (AB), numbers (28), cells (B7) or ranges (A1:C5), one per line' }), res = h('div'), cp = { t: '' };
    const conv = (s) => {
      s = s.trim().replace(/\$/g, ''); if (!s) return null;
      if (/^\d+$/.test(s)) { const n = +s; return n >= 1 && n <= 16384 ? [numToCol(n), 'column number → letters'] : [numToCol(n) || '-', n > 16384 ? 'beyond Excel\'s last column (XFD = 16384)' : 'must be 1 or more']; }
      let m;
      if ((m = s.match(/^([A-Za-z]{1,5})$/))) { const n = colToNum(m[1]); return [String(n), n > 16384 ? 'beyond Excel\'s last column (XFD = 16384)' : 'letters → column number']; }
      if ((m = s.match(/^([A-Za-z]{1,5})(\d+)$/))) { const n = colToNum(m[1]); return [`column ${n}, row ${m[2]}`, +m[2] > 1048576 || n > 16384 ? 'outside Excel\'s grid' : 'cell address']; }
      if ((m = s.match(/^([A-Za-z]{1,5})(\d+):([A-Za-z]{1,5})(\d+)$/))) {
        const c1 = colToNum(m[1]), c2 = colToNum(m[3]), r1 = +m[2], r2 = +m[4], w = Math.abs(c2 - c1) + 1, hh = Math.abs(r2 - r1) + 1;
        return [`${fmt(w, 0)} columns × ${fmt(hh, 0)} rows = ${fmt(w * hh, 0)} cells`, `columns ${c1}–${c2}`];
      }
      return ['Not recognised', 'try AB, 28, B7 or A1:C5'];
    };
    const run = () => { const rows = ta.value.split(/\r?\n/).map(l => ({ l, r: conv(l) })).filter(x => x.r); cp.t = rows.map(x => x.r[0]).join('\n'); clear(res).append(table(['Input', 'Result', 'Meaning'], rows.slice(0, 1000).map(x => [x.l.trim(), x.r[0], x.r[1]]))); };
    ta.addEventListener('input', run); run();
    root.append(panel(field('Column letters, numbers, cell addresses or ranges', ta), h('div', { style: { marginTop: '10px' } }, actions(copyBtn(() => cp.t, 'Copy results')))), panel(res),
      panel(h('h3', {}, 'Landmarks'), table(['Letters', 'Number'], [['A', 1], ['Z', 26], ['AA', 27], ['AZ', 52], ['BA', 53], ['IV (Excel 2003 limit)', 256], ['ZZ', 702], ['AAA', 703], ['XFD (last column)', 16384]].map(r => [r[0], String(r[1])]))));
  },

  /* ---------- 32. formula reference ---------- */
  'excel-formula-reference'(root) {
    const q = input({ placeholder: 'Search by name or what you want to do (e.g. "lookup", "round", "text before")…' });
    const cat = select([['', 'All categories'], ...[...new Set(FORMULAS.map(f => f[1]))].map(c => [c, c])], '');
    const list = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }), count = h('span', { class: 'note' });
    const run = () => {
      const t = q.value.trim().toLowerCase(), c = cat.value;
      const hits = FORMULAS.filter(f => (!c || f[1] === c) && (!t || f[0].toLowerCase().includes(t) || f[3].toLowerCase().includes(t) || f[2].toLowerCase().includes(t)));
      hits.sort((a, b) => (a[0].toLowerCase().startsWith(t) ? 0 : 1) - (b[0].toLowerCase().startsWith(t) ? 0 : 1));
      count.textContent = `${hits.length} function${hits.length === 1 ? '' : 's'}`;
      clear(list).append(...(hits.length ? hits.map(f => h('div', { class: 'panel', style: { padding: '12px 14px' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '10px', flexWrap: 'wrap', alignItems: 'baseline' } }, h('b', { class: 'mono' }, f[0]), h('span', { class: 'note' }, f[1])),
        h('div', { class: 'mono', style: { margin: '4px 0', fontSize: '13px', wordBreak: 'break-word' } }, f[2]),
        h('div', {}, f[3]),
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', marginTop: '6px', flexWrap: 'wrap' } }, h('code', { class: 'mono', style: { fontSize: '13px', wordBreak: 'break-all' } }, f[4]), button('Copy example', () => copy(f[4]), 'sm')))) : [h('p', { class: 'note' }, 'No matching function. Try a different word.')]));
    };
    q.addEventListener('input', debounce(run, 120)); cat.addEventListener('change', run); run();
    root.append(panel(row(field('Search', q), field('Category', cat))), count, list);
  },

  /* ---------- 33. formula builder ---------- */
  'excel-formula-builder'(root) {
    const sepSel = select([[',', 'Comma , (US/UK/India)'], [';', 'Semicolon ; (many European settings)']], ',');
    const isRef = (s) => /^\$?[A-Za-z]{1,3}\$?\d+(:\$?[A-Za-z]{1,3}\$?\d+)?$/.test(s) || /^\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}$/.test(s) || /^\$?\d+:\$?\d+$/.test(s) || /^(?:'[^']+'|[A-Za-z_][\w.]*)!/.test(s);
    const q = (s) => '"' + s.replace(/"/g, '""') + '"';
    const isNum = (s) => /^-?\d+(\.\d+)?$/.test(s);
    // values: results/arguments. Quote plain text; keep numbers, refs, quoted text, TRUE/FALSE, function calls.
    const val = (s) => { s = s.trim(); if (s === '') return '""'; if (s[0] === '=') return s.slice(1); if (isNum(s) || isRef(s) || /^".*"$/.test(s) || /^(TRUE|FALSE)$/i.test(s) || /^[A-Za-z_][\w.]*\(.*\)$/.test(s)) return s; return q(s); };
    // criteria: keep refs; operators + operand become one quoted string, or "op"&ref
    const crit = (s) => {
      s = s.trim(); if (s === '') return '""'; if (isRef(s) || /^".*"$/.test(s) || isNum(s)) return s; if (s[0] === '=' && s.length > 1 && !/^=[<>]/.test(s) && /^=[A-Za-z_][\w.]*\(/.test(s)) return s.slice(1);
      const m = s.match(/^(>=|<=|<>|>|<|=)\s*(.*)$/);
      if (m) return isRef(m[2]) ? `${q(m[1])}&${m[2]}` : q(m[1] + m[2]);
      return q(s);
    };
    const pairs = (text, fn) => text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf('|'); return i < 0 ? [l, ''] : [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }).map(fn);
    const F = (id, label, hint, v = '') => ({ id, label, hint, value: v });
    const T = (id, label, hint, v = '') => ({ id, label, hint, value: v, area: true });
    const S = (id, label, options, v) => ({ id, label, options, value: v, select: true });
    const TYPES = {
      VLOOKUP: { desc: 'Finds a value in the first column of a table and returns a value from another column on the same row.', fields: [F('lv', 'Lookup value', 'e.g. A2', 'A2'), F('tbl', 'Table range', 'First column holds the keys, e.g. $F$2:$H$500', '$F$2:$H$500'), F('ci', 'Column number to return', '1 = first column of the table', '2'), S('ex', 'Match', [['0', 'Exact match (recommended)'], ['1', 'Approximate (sorted ascending)']], '0')],
        build: (v, s) => `=VLOOKUP(${[val(v.lv), v.tbl, v.ci, v.ex === '0' ? 'FALSE' : 'TRUE'].join(s)})` },
      XLOOKUP: { desc: 'Modern lookup (Excel 365 / 2021): searches one range and returns from another, left or right.', fields: [F('lv', 'Lookup value', '', 'A2'), F('la', 'Lookup range', 'e.g. $F$2:$F$500', '$F$2:$F$500'), F('ra', 'Return range', 'e.g. $H$2:$H$500', '$H$2:$H$500'), F('nf', 'If not found (optional)', 'text or value; leave empty to show #N/A', 'Not found'), S('mm', 'Match mode', [['0', 'Exact'], ['-1', 'Exact or next smaller'], ['1', 'Exact or next larger'], ['2', 'Wildcard (* ?)']], '0'), S('sm', 'Search mode', [['1', 'First to last'], ['-1', 'Last to first'], ['2', 'Binary (sorted ascending)'], ['-2', 'Binary (sorted descending)']], '1')],
        build: (v, s) => { const a = [val(v.lv), v.la, v.ra]; const hasNF = v.nf.trim() !== ''; if (hasNF || v.mm !== '0' || v.sm !== '1') a.push(hasNF ? val(v.nf) : ''); if (v.mm !== '0' || v.sm !== '1') a.push(v.mm); if (v.sm !== '1') a.push(v.sm); return `=XLOOKUP(${a.join(s)})`; } },
      IF: { desc: 'Returns one value if a condition is true and another if it is false.', fields: [F('c', 'Condition', 'e.g. B2>=50 or A2="Paid"', 'B2>=50'), F('t', 'Value if true', 'text is quoted for you', 'Pass'), F('f', 'Value if false', '', 'Fail')],
        build: (v, s) => `=IF(${[v.c.trim().replace(/^=/, ''), val(v.t), val(v.f)].join(s)})` },
      IFS: { desc: 'Checks several conditions in order and returns the result of the first one that is true (Excel 2019+).', fields: [T('rows', 'Conditions (one per line:  condition | result)', 'e.g. B2>=90 | A', 'B2>=90 | A\nB2>=75 | B\nB2>=50 | C'), F('d', 'Otherwise (optional default)', 'adds TRUE as the last test', 'F')],
        build: (v, s) => { const a = pairs(v.rows, ([c, r]) => `${c.replace(/^=/, '')}${s}${val(r)}`); if (v.d.trim() !== '') a.push(`TRUE${s}${val(v.d)}`); return a.length ? `=IFS(${a.join(s)})` : '=IFS()'; } },
      SUMIFS: { desc: 'Adds up the numbers in a range where all of your conditions are met.', fields: [F('sr', 'Range to add up', 'e.g. $D$2:$D$500', '$D$2:$D$500'), T('rows', 'Conditions (one per line:  range | criteria)', 'criteria: text, a number, >100, <>Paid or a cell like F1', '$B$2:$B$500 | North\n$C$2:$C$500 | >=1000')],
        build: (v, s) => `=SUMIFS(${[v.sr, ...pairs(v.rows, ([r, c]) => `${r}${s}${crit(c)}`)].join(s)})` },
      COUNTIFS: { desc: 'Counts the rows where all of your conditions are met.', fields: [T('rows', 'Conditions (one per line:  range | criteria)', 'criteria: text, a number, >100, <>Paid or a cell like F1', '$B$2:$B$500 | North\n$C$2:$C$500 | >=1000')],
        build: (v, s) => `=COUNTIFS(${pairs(v.rows, ([r, c]) => `${r}${s}${crit(c)}`).join(s)})` },
      'INDEX / MATCH': { desc: 'Works with any column order and in every Excel version. Optionally a two-way lookup (row and column).', fields: [F('ra', 'Return range', 'the column (or table) to return from', '$H$2:$H$500'), F('lv', 'Lookup value', '', 'A2'), F('la', 'Lookup range', 'the column that holds the key', '$F$2:$F$500'), F('lv2', 'Optional: column heading to find', 'for a two-way lookup, e.g. B1', ''), F('la2', 'Optional: range of column headings', 'e.g. $H$1:$K$1', ''), S('mt', 'Match type', [['0', 'Exact (recommended)'], ['1', 'Largest value <= lookup (sorted ascending)'], ['-1', 'Smallest value >= lookup (sorted descending)']], '0')],
        build: (v, s) => { const m1 = `MATCH(${[val(v.lv), v.la, v.mt].join(s)})`; if (v.lv2.trim() && v.la2.trim()) return `=INDEX(${[v.ra, m1, `MATCH(${[val(v.lv2), v.la2, v.mt].join(s)})`].join(s)})`; return `=INDEX(${[v.ra, m1].join(s)})`; } },
      TEXT: { desc: 'Formats a number or date as text using a format code.', fields: [F('v', 'Value or cell', '', 'A2'), S('fm', 'Format', [['dd-mm-yyyy', 'dd-mm-yyyy'], ['dd/mm/yyyy', 'dd/mm/yyyy'], ['dd mmm yyyy', 'dd mmm yyyy  (05 Mar 2025)'], ['mmmm yyyy', 'mmmm yyyy  (March 2025)'], ['ddd', 'ddd  (Wed)'], ['hh:mm AM/PM', 'hh:mm AM/PM'], ['#,##0', '#,##0  (1,234,567)'], ['#,##0.00', '#,##0.00'], ['[>=10000000]##\\,##\\,##\\,##0;[>=100000]##\\,##\\,##0;##,##0', 'Indian grouping (1,23,45,678)'], ['0.0%', '0.0%'], ['0000', '0000  (leading zeros)'], ['[$₹-4009]#,##0.00', '₹ currency'], ['custom', 'Custom…']], 'dd-mm-yyyy'), F('cu', 'Custom format (if Custom)', 'e.g. 0.00" kg"', '')],
        build: (v, s) => `=TEXT(${[val(v.v), q(v.fm === 'custom' ? v.cu : v.fm)].join(s)})` },
      IFERROR: { desc: 'Shows a friendly value instead of an error such as #N/A or #DIV/0!.', fields: [F('f', 'Formula to try', 'type it with or without the =, e.g. VLOOKUP(A2,$F:$H,2,FALSE)', 'VLOOKUP(A2,$F$2:$H$500,2,FALSE)'), F('fb', 'Value if it errors', 'text is quoted for you', 'Not found')],
        build: (v, s) => `=IFERROR(${[v.f.trim().replace(/^=/, ''), val(v.fb)].join(s)})` },
    };
    const type = select(Object.keys(TYPES), 'VLOOKUP'), form = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } });
    const result = out(''), desc = h('p', { class: 'note' }), cur = { vals: {} };
    const gen = () => {
      const t = TYPES[type.value], s = sepSel.value, v = {};
      for (const f of t.fields) v[f.id] = (cur.ctl[f.id] || {}).value ?? f.value;
      try { result.textContent = t.build(v, s); } catch (e) { result.textContent = 'Check the inputs: ' + e.message; }
    };
    const rebuild = () => {
      const t = TYPES[type.value]; cur.ctl = {}; desc.textContent = t.desc; clear(form);
      const items = t.fields.map(f => { const c = f.select ? select(f.options, f.value) : f.area ? textarea({ value: f.value, rows: 4 }) : input({ value: f.value }); cur.ctl[f.id] = c; c.addEventListener('input', gen); c.addEventListener('change', gen); return field(f.label, c, f.hint); });
      form.append(...items); gen();
    };
    type.addEventListener('change', rebuild); sepSel.addEventListener('change', gen); rebuild();
    root.append(panel(row(field('Formula', type), field('Argument separator', sepSel)), desc), panel(form), panel(h('div', { class: 'label', style: { marginBottom: '6px' } }, 'Your formula'), result, h('div', { style: { marginTop: '10px' } }, actions(copyBtn(() => result.textContent, 'Copy formula')))),
      note('Type plain text and it is put in quotes for you; numbers, cell references (A2, $F$2:$H$500), quoted text and function calls are left alone. Paste the formula into a cell. Sheet names with spaces need quotes, e.g. \'Sales 2025\'!A:A.'));
  },

  /* ---------- 34. random sample ---------- */
  'excel-random-sample'(root) {
    const mode = select([['count', 'A number of rows'], ['pct', 'A percentage of rows']], 'count'), n = num(10, { min: 1, step: 'any' }), keep = checkbox('Keep rows in their original order', true);
    makeTool(root, {
      runLabel: 'Draw a new sample',
      setup: () => ({ nodes: [row(field('Pick', mode), field('How many', n), keep)], read: () => ({}) }),
      run: (v) => {
        const total = v.data.length; if (!total) throw new Error('The sheet has no data rows.');
        let k = mode.value === 'pct' ? Math.round(total * Math.min(100, Math.max(0, +n.value || 0)) / 100) : Math.floor(+n.value || 0);
        k = Math.max(1, Math.min(total, k));
        const idx = sampleIndices(total, k); if (keep.checked) idx.sort((a, b) => a - b);
        return { sheets: [{ name: 'Sample', rows: [...(v.header ? [v.headers] : []), ...idx.map(i => v.data[i])] }], suffix: '-sample', info: [['Sample size', fmt(k, 0)], ['Out of', fmt(total, 0)]], notes: ['Each press of the button draws a different sample (uses your browser\'s secure random numbers).'] };
      },
    });
  },

  /* ---------- 35. fill down ---------- */
  'excel-fill-down'(root) {
    const cols_ = colMulti('Columns to fill'), dir = select([['down', 'Down (use the value above)'], ['up', 'Up (use the value below)']], 'down'), ws = checkbox('Treat cells containing only spaces as empty', true);
    makeTool(root, {
      setup: (v) => { cols_.set(v.headers, 'all'); return { nodes: [cols_.el, row(field('Direction', dir), ws)], read: () => ({}) }; },
      run: (v) => {
        const sel = cols_.get(); if (!sel.length) throw new Error('Select at least one column.');
        const empty = (c) => c === '' || c == null || (ws.checked && typeof c === 'string' && c.trim() === '');
        const rows = v.data.map(r => { const o = new Array(v.width); for (let j = 0; j < v.width; j++) o[j] = r[j] ?? ''; return o; });
        let filled = 0; const down = dir.value === 'down';
        for (const j of sel) {
          let prev = null;
          for (let k = 0; k < rows.length; k++) { const i = down ? k : rows.length - 1 - k; const c = rows[i][j]; if (empty(c)) { if (prev !== null) { rows[i][j] = prev; filled++; } } else prev = c; }
        }
        return { sheets: [{ name: v.name, rows: [...(v.header ? [v.headers] : []), ...rows] }], suffix: '-filled', info: [['Cells filled', fmt(filled, 0)], ['Columns', sel.length]], notes: ['Empty cells above the first value (or below the last, when filling up) stay empty.'] };
      },
    });
  },

  /* ---------- 36. number cleaner ---------- */
  'excel-number-cleaner'(root) {
    const dec = select([['auto', 'Automatic (recommended)'], ['dot', 'Dot is the decimal point  (1,234.56)'], ['comma', 'Comma is the decimal point  (1.234,56)']], 'auto');
    const pct = select([['fraction', '12% → 0.12 (a real percentage)'], ['number', '12% → 12']], 'fraction'), suf = checkbox('Understand K, M, B, Lakh / L, Crore / Cr (1.5 Cr → 15000000)', false);
    const cols_ = colMulti('Columns to convert');
    const tryIn = input({ value: '(₹ 1,23,456.78)', placeholder: 'Try a value…' }), tryOut = h('div', { class: 'mono' });
    const opts = () => ({ decimal: dec.value, percent: pct.value, suffixes: suf.checked });
    const tryRun = () => { const r = cleanNumber(tryIn.value, opts()); tryOut.textContent = r.kind === 'blank' ? '(blank)' : r.ok ? `→ ${r.value}   (${r.kind})` : '→ not a number, would be left unchanged'; };
    [tryIn, dec, pct, suf].forEach(c => { c.addEventListener('input', tryRun); c.addEventListener('change', tryRun); }); tryRun();
    root.append(panel(h('h3', {}, 'Quick test'), row(field('Type a value', tryIn), field('Result', tryOut))));
    makeTool(root, {
      hint: 'Understands Indian (1,23,456.78) and international (1,234,567.89) grouping, ₹ $ € £ ¥ and "Rs.", percentages, (parentheses) and trailing minus as negatives.',
      setup: (v) => {
        const probe = v.data.slice(0, 300), def = [];
        for (let j = 0; j < v.width; j++) { let n = 0, t = 0; for (const r of probe) { const c = r[j]; if (typeof c !== 'string' || !c.trim()) continue; t++; if (cleanNumber(c, { decimal: 'auto' }).ok) n++; } if (t && n / t >= 0.5) def.push(j); }
        cols_.set(v.headers, def.length ? def : 'all');
        return { nodes: [row(field('Decimal separator', dec), field('Percent signs', pct), suf), cols_.el], read: () => ({}) };
      },
      run: (v) => {
        const sel = new Set(cols_.get()); if (!sel.size) throw new Error('Select at least one column.');
        const o = opts(); let conv = 0, already = 0, blank = 0, bad = 0; const examples = [];
        const rows = v.data.map((r, i) => r.length === v.width ? r.slice() : Array.from({ length: v.width }, (_, j) => r[j] ?? ''));
        rows.forEach((r, i) => { for (const j of sel) {
          const c = r[j]; if (typeof c === 'number') { already++; continue; } if (c === '' || c == null) { blank++; continue; }
          if (typeof c !== 'string') continue;
          const res = cleanNumber(c, o);
          if (res.kind === 'blank') { blank++; r[j] = ''; } else if (res.ok) { r[j] = res.value; conv++; } else { bad++; if (examples.length < 8) examples.push(`${numToCol(j + 1)}${i + 1 + (v.header ? 1 : 0)}: "${disp(c)}"`); }
        } });
        return { sheets: [{ name: v.name, rows: [...(v.header ? [v.headers] : []), ...rows] }], suffix: '-numbers', info: [['Converted to numbers', fmt(conv, 0)], ['Already numbers', fmt(already, 0)], ['Blank', fmt(blank, 0)], ['Left as text', fmt(bad, 0)]], notes: [...(bad ? ['Cells that are not numbers were left unchanged. Examples: ' + examples.join('  ·  ')] : []), 'Converted values are stored as plain numbers; apply a number or % format in Excel if you want them displayed that way.'] };
      },
    });
  },
};

/* ====================================================================
   FORMULA REFERENCE DATA: [name, category, syntax, what it does, example]
   ==================================================================== */
const FORMULAS = [
  ['VLOOKUP', 'Lookup', 'VLOOKUP(lookup_value, table_array, col_index, [range_lookup])', 'Looks down the first column of a table and returns a value from another column. Use FALSE for an exact match.', '=VLOOKUP(A2,$F$2:$H$500,2,FALSE)'],
  ['HLOOKUP', 'Lookup', 'HLOOKUP(lookup_value, table_array, row_index, [range_lookup])', 'Like VLOOKUP but searches across the top row.', '=HLOOKUP("Mar",$B$1:$M$5,3,FALSE)'],
  ['XLOOKUP', 'Lookup', 'XLOOKUP(lookup, lookup_array, return_array, [if_not_found], [match_mode], [search_mode])', 'Modern lookup that can return from any side and handle not-found. Excel 365/2021.', '=XLOOKUP(A2,$F:$F,$H:$H,"Not found")'],
  ['INDEX', 'Lookup', 'INDEX(array, row_num, [column_num])', 'Returns the value at a given row and column of a range.', '=INDEX($H$2:$H$500,5)'],
  ['MATCH', 'Lookup', 'MATCH(lookup_value, lookup_array, [match_type])', 'Returns the position of a value in a range. Use 0 for exact match.', '=MATCH(A2,$F$2:$F$500,0)'],
  ['XMATCH', 'Lookup', 'XMATCH(lookup_value, lookup_array, [match_mode], [search_mode])', 'Modern MATCH with wildcard and reverse search options.', '=XMATCH("*pune*",A2:A100,2)'],
  ['LOOKUP', 'Lookup', 'LOOKUP(lookup_value, lookup_vector, [result_vector])', 'Simple approximate lookup in a sorted range.', '=LOOKUP(B2,{0,50,75,90},{"F","C","B","A"})'],
  ['CHOOSE', 'Lookup', 'CHOOSE(index_num, value1, value2, …)', 'Picks the nth value from a list.', '=CHOOSE(WEEKDAY(A2,2),"Mon","Tue","Wed","Thu","Fri","Sat","Sun")'],
  ['OFFSET', 'Lookup', 'OFFSET(reference, rows, cols, [height], [width])', 'Returns a range shifted from a starting cell (volatile; use sparingly).', '=SUM(OFFSET(A1,1,0,3,1))'],
  ['INDIRECT', 'Lookup', 'INDIRECT(ref_text, [a1])', 'Turns text into a cell reference (volatile).', '=INDIRECT("\'"&B1&"\'!A1")'],
  ['FILTER', 'Dynamic arrays', 'FILTER(array, include, [if_empty])', 'Returns every row that meets a condition and spills the result. Excel 365/2021.', '=FILTER(A2:D500,C2:C500>1000,"None")'],
  ['SORT', 'Dynamic arrays', 'SORT(array, [sort_index], [sort_order], [by_col])', 'Sorts a range and spills the result. Excel 365/2021.', '=SORT(A2:C100,2,-1)'],
  ['SORTBY', 'Dynamic arrays', 'SORTBY(array, by_array1, [order1], …)', 'Sorts one range by another range.', '=SORTBY(A2:A100,C2:C100,-1)'],
  ['UNIQUE', 'Dynamic arrays', 'UNIQUE(array, [by_col], [exactly_once])', 'Returns the distinct values of a range. Excel 365/2021.', '=UNIQUE(B2:B500)'],
  ['SEQUENCE', 'Dynamic arrays', 'SEQUENCE(rows, [columns], [start], [step])', 'Generates a list of numbers.', '=SEQUENCE(12,1,1,1)'],
  ['TAKE', 'Dynamic arrays', 'TAKE(array, rows, [columns])', 'Returns the first or last rows/columns of a range.', '=TAKE(SORT(A2:B100,2,-1),5)'],
  ['TEXTSPLIT', 'Dynamic arrays', 'TEXTSPLIT(text, col_delimiter, [row_delimiter])', 'Splits text into columns/rows by a delimiter. Excel 365.', '=TEXTSPLIT(A2,", ")'],
  ['IF', 'Logical', 'IF(logical_test, value_if_true, [value_if_false])', 'Returns one value if a condition is true, another if false.', '=IF(B2>=50,"Pass","Fail")'],
  ['IFS', 'Logical', 'IFS(test1, value1, test2, value2, …)', 'Checks conditions in order and returns the first match. Excel 2019+.', '=IFS(B2>=90,"A",B2>=75,"B",TRUE,"C")'],
  ['IFERROR', 'Logical', 'IFERROR(value, value_if_error)', 'Replaces any error with a value of your choice.', '=IFERROR(VLOOKUP(A2,$F:$H,2,FALSE),"Not found")'],
  ['IFNA', 'Logical', 'IFNA(value, value_if_na)', 'Replaces only #N/A errors, so other errors still show.', '=IFNA(MATCH(A2,$F:$F,0),0)'],
  ['AND', 'Logical', 'AND(logical1, [logical2], …)', 'TRUE only if every condition is true.', '=AND(B2>=50,C2="Paid")'],
  ['OR', 'Logical', 'OR(logical1, [logical2], …)', 'TRUE if any condition is true.', '=OR(A2="Mumbai",A2="Pune")'],
  ['NOT', 'Logical', 'NOT(logical)', 'Reverses TRUE and FALSE.', '=NOT(ISBLANK(A2))'],
  ['SWITCH', 'Logical', 'SWITCH(expression, value1, result1, …, [default])', 'Compares one value against a list and returns the matching result.', '=SWITCH(A2,"N","North","S","South","Other")'],
  ['XOR', 'Logical', 'XOR(logical1, [logical2], …)', 'TRUE when an odd number of conditions are true.', '=XOR(A2>10,B2>10)'],
  ['LET', 'Logical', 'LET(name1, value1, …, calculation)', 'Names intermediate results to make long formulas shorter and faster. Excel 365/2021.', '=LET(x,A2*B2,IF(x>1000,x*0.9,x))'],
  ['SUM', 'Math', 'SUM(number1, [number2], …)', 'Adds numbers and ranges.', '=SUM(B2:B100)'],
  ['SUMIF', 'Math', 'SUMIF(range, criteria, [sum_range])', 'Adds cells that meet one condition.', '=SUMIF(B2:B100,"North",D2:D100)'],
  ['SUMIFS', 'Math', 'SUMIFS(sum_range, criteria_range1, criteria1, …)', 'Adds cells that meet all of several conditions.', '=SUMIFS(D2:D100,B2:B100,"North",C2:C100,">=1000")'],
  ['SUMPRODUCT', 'Math', 'SUMPRODUCT(array1, [array2], …)', 'Multiplies matching items then adds them; handy for weighted totals and multi-condition counts.', '=SUMPRODUCT(B2:B10,C2:C10)'],
  ['SUBTOTAL', 'Math', 'SUBTOTAL(function_num, ref1, …)', 'Totals that ignore other subtotals; 9 = sum, 109 = sum ignoring hidden rows.', '=SUBTOTAL(109,D2:D100)'],
  ['AGGREGATE', 'Math', 'AGGREGATE(function_num, options, ref1, …)', 'Aggregates while ignoring errors and/or hidden rows.', '=AGGREGATE(9,6,D2:D100)'],
  ['ROUND', 'Math', 'ROUND(number, num_digits)', 'Rounds to a number of decimals; negative digits round to tens, hundreds, …', '=ROUND(A2,2)'],
  ['ROUNDUP', 'Math', 'ROUNDUP(number, num_digits)', 'Always rounds away from zero.', '=ROUNDUP(A2,0)'],
  ['ROUNDDOWN', 'Math', 'ROUNDDOWN(number, num_digits)', 'Always rounds towards zero.', '=ROUNDDOWN(A2,0)'],
  ['MROUND', 'Math', 'MROUND(number, multiple)', 'Rounds to the nearest multiple.', '=MROUND(A2,5)'],
  ['CEILING', 'Math', 'CEILING(number, significance)', 'Rounds up to a multiple.', '=CEILING(A2,10)'],
  ['FLOOR', 'Math', 'FLOOR(number, significance)', 'Rounds down to a multiple.', '=FLOOR(A2,10)'],
  ['INT', 'Math', 'INT(number)', 'Rounds down to the nearest whole number.', '=INT(A2)'],
  ['MOD', 'Math', 'MOD(number, divisor)', 'Remainder after division.', '=MOD(A2,2)'],
  ['ABS', 'Math', 'ABS(number)', 'Absolute value (drops the minus sign).', '=ABS(A2-B2)'],
  ['POWER', 'Math', 'POWER(number, power)', 'Raises a number to a power (same as ^).', '=POWER(1+B2,C2)'],
  ['RAND', 'Math', 'RAND()', 'Random decimal between 0 and 1; recalculates constantly.', '=RAND()'],
  ['RANDBETWEEN', 'Math', 'RANDBETWEEN(bottom, top)', 'Random whole number between two values.', '=RANDBETWEEN(1,100)'],
  ['COUNT', 'Statistical', 'COUNT(value1, [value2], …)', 'Counts cells that contain numbers.', '=COUNT(B2:B100)'],
  ['COUNTA', 'Statistical', 'COUNTA(value1, [value2], …)', 'Counts cells that are not empty.', '=COUNTA(A2:A100)'],
  ['COUNTBLANK', 'Statistical', 'COUNTBLANK(range)', 'Counts empty cells.', '=COUNTBLANK(A2:A100)'],
  ['COUNTIF', 'Statistical', 'COUNTIF(range, criteria)', 'Counts cells that meet one condition.', '=COUNTIF(B2:B100,">=50")'],
  ['COUNTIFS', 'Statistical', 'COUNTIFS(range1, criteria1, [range2, criteria2], …)', 'Counts rows that meet all conditions.', '=COUNTIFS(B2:B100,"North",C2:C100,">1000")'],
  ['AVERAGE', 'Statistical', 'AVERAGE(number1, [number2], …)', 'Mean of numbers.', '=AVERAGE(B2:B100)'],
  ['AVERAGEIF', 'Statistical', 'AVERAGEIF(range, criteria, [average_range])', 'Average of cells that meet a condition.', '=AVERAGEIF(B2:B100,"North",D2:D100)'],
  ['AVERAGEIFS', 'Statistical', 'AVERAGEIFS(average_range, criteria_range1, criteria1, …)', 'Average with several conditions.', '=AVERAGEIFS(D2:D100,B2:B100,"North",C2:C100,">=1000")'],
  ['MEDIAN', 'Statistical', 'MEDIAN(number1, [number2], …)', 'Middle value.', '=MEDIAN(B2:B100)'],
  ['MODE.SNGL', 'Statistical', 'MODE.SNGL(number1, [number2], …)', 'Most frequent number.', '=MODE.SNGL(B2:B100)'],
  ['MIN', 'Statistical', 'MIN(number1, [number2], …)', 'Smallest number.', '=MIN(B2:B100)'],
  ['MAX', 'Statistical', 'MAX(number1, [number2], …)', 'Largest number.', '=MAX(B2:B100)'],
  ['MINIFS', 'Statistical', 'MINIFS(min_range, criteria_range1, criteria1, …)', 'Smallest value that meets conditions. Excel 2019+.', '=MINIFS(D2:D100,B2:B100,"North")'],
  ['MAXIFS', 'Statistical', 'MAXIFS(max_range, criteria_range1, criteria1, …)', 'Largest value that meets conditions. Excel 2019+.', '=MAXIFS(D2:D100,B2:B100,"North")'],
  ['LARGE', 'Statistical', 'LARGE(array, k)', 'The kth largest value.', '=LARGE(B2:B100,3)'],
  ['SMALL', 'Statistical', 'SMALL(array, k)', 'The kth smallest value.', '=SMALL(B2:B100,3)'],
  ['RANK.EQ', 'Statistical', 'RANK.EQ(number, ref, [order])', 'Rank of a number in a list (0 = descending).', '=RANK.EQ(B2,$B$2:$B$100,0)'],
  ['PERCENTILE.INC', 'Statistical', 'PERCENTILE.INC(array, k)', 'Value at a percentile (k between 0 and 1).', '=PERCENTILE.INC(B2:B100,0.9)'],
  ['STDEV.S', 'Statistical', 'STDEV.S(number1, [number2], …)', 'Sample standard deviation.', '=STDEV.S(B2:B100)'],
  ['CORREL', 'Statistical', 'CORREL(array1, array2)', 'Correlation between two ranges.', '=CORREL(B2:B100,C2:C100)'],
  ['LEFT', 'Text', 'LEFT(text, [num_chars])', 'First characters of text.', '=LEFT(A2,3)'],
  ['RIGHT', 'Text', 'RIGHT(text, [num_chars])', 'Last characters of text.', '=RIGHT(A2,4)'],
  ['MID', 'Text', 'MID(text, start_num, num_chars)', 'Characters from the middle of text.', '=MID(A2,4,2)'],
  ['LEN', 'Text', 'LEN(text)', 'Number of characters.', '=LEN(A2)'],
  ['TRIM', 'Text', 'TRIM(text)', 'Removes extra spaces (keeps single spaces between words).', '=TRIM(A2)'],
  ['CLEAN', 'Text', 'CLEAN(text)', 'Removes non-printing characters.', '=CLEAN(A2)'],
  ['UPPER', 'Text', 'UPPER(text)', 'Converts to UPPER CASE.', '=UPPER(A2)'],
  ['LOWER', 'Text', 'LOWER(text)', 'Converts to lower case.', '=LOWER(A2)'],
  ['PROPER', 'Text', 'PROPER(text)', 'Capitalises The First Letter Of Each Word.', '=PROPER(A2)'],
  ['SUBSTITUTE', 'Text', 'SUBSTITUTE(text, old_text, new_text, [instance_num])', 'Replaces specific text inside a string.', '=SUBSTITUTE(A2,"-","")'],
  ['REPLACE', 'Text', 'REPLACE(old_text, start_num, num_chars, new_text)', 'Replaces characters at a position.', '=REPLACE(A2,1,3,"XXX")'],
  ['FIND', 'Text', 'FIND(find_text, within_text, [start_num])', 'Position of text (case-sensitive, no wildcards).', '=FIND("@",A2)'],
  ['SEARCH', 'Text', 'SEARCH(find_text, within_text, [start_num])', 'Position of text (not case-sensitive, wildcards allowed).', '=SEARCH("pune",A2)'],
  ['CONCAT', 'Text', 'CONCAT(text1, [text2], …)', 'Joins text, including whole ranges. Excel 2019+.', '=CONCAT(A2," ",B2)'],
  ['TEXTJOIN', 'Text', 'TEXTJOIN(delimiter, ignore_empty, text1, …)', 'Joins a range with a separator and can skip blanks. Excel 2019+.', '=TEXTJOIN(", ",TRUE,A2:D2)'],
  ['TEXT', 'Text', 'TEXT(value, format_text)', 'Formats a number or date as text.', '=TEXT(A2,"dd-mmm-yyyy")'],
  ['VALUE', 'Text', 'VALUE(text)', 'Converts text that looks like a number into a number.', '=VALUE(SUBSTITUTE(A2,",",""))'],
  ['NUMBERVALUE', 'Text', 'NUMBERVALUE(text, [decimal_sep], [group_sep])', 'Converts text to a number using explicit separators.', '=NUMBERVALUE("1.234,5",",",".")'],
  ['TEXTBEFORE', 'Text', 'TEXTBEFORE(text, delimiter, [instance_num])', 'Text before a delimiter. Excel 365.', '=TEXTBEFORE(A2," ")'],
  ['TEXTAFTER', 'Text', 'TEXTAFTER(text, delimiter, [instance_num])', 'Text after a delimiter. Excel 365.', '=TEXTAFTER(A2,"@")'],
  ['REPT', 'Text', 'REPT(text, number_times)', 'Repeats text.', '=REPT("*",5)'],
  ['EXACT', 'Text', 'EXACT(text1, text2)', 'TRUE if two texts match exactly (case-sensitive).', '=EXACT(A2,B2)'],
  ['TODAY', 'Date & time', 'TODAY()', 'Today\'s date (updates daily).', '=TODAY()'],
  ['NOW', 'Date & time', 'NOW()', 'Current date and time.', '=NOW()'],
  ['DATE', 'Date & time', 'DATE(year, month, day)', 'Builds a date from parts.', '=DATE(2025,1,31)'],
  ['YEAR', 'Date & time', 'YEAR(serial_number)', 'Year of a date.', '=YEAR(A2)'],
  ['MONTH', 'Date & time', 'MONTH(serial_number)', 'Month number of a date.', '=MONTH(A2)'],
  ['DAY', 'Date & time', 'DAY(serial_number)', 'Day of month.', '=DAY(A2)'],
  ['WEEKDAY', 'Date & time', 'WEEKDAY(serial_number, [return_type])', 'Day of week; type 2 gives Monday = 1.', '=WEEKDAY(A2,2)'],
  ['EDATE', 'Date & time', 'EDATE(start_date, months)', 'Same day, some months later or earlier.', '=EDATE(A2,3)'],
  ['EOMONTH', 'Date & time', 'EOMONTH(start_date, months)', 'Last day of a month, offset by months.', '=EOMONTH(A2,0)'],
  ['DATEDIF', 'Date & time', 'DATEDIF(start_date, end_date, unit)', 'Difference in "Y", "M" or "D" (hidden function but works).', '=DATEDIF(A2,TODAY(),"Y")'],
  ['NETWORKDAYS', 'Date & time', 'NETWORKDAYS(start_date, end_date, [holidays])', 'Working days between two dates.', '=NETWORKDAYS(A2,B2,$H$2:$H$20)'],
  ['WORKDAY', 'Date & time', 'WORKDAY(start_date, days, [holidays])', 'Date after a number of working days.', '=WORKDAY(A2,10)'],
  ['DATEVALUE', 'Date & time', 'DATEVALUE(date_text)', 'Converts a date written as text into a date serial.', '=DATEVALUE("2025-01-31")'],
  ['TIME', 'Date & time', 'TIME(hour, minute, second)', 'Builds a time of day.', '=TIME(14,30,0)'],
  ['ISNUMBER', 'Information', 'ISNUMBER(value)', 'TRUE if the value is a number.', '=ISNUMBER(A2)'],
  ['ISTEXT', 'Information', 'ISTEXT(value)', 'TRUE if the value is text.', '=ISTEXT(A2)'],
  ['ISBLANK', 'Information', 'ISBLANK(value)', 'TRUE if the cell is empty.', '=ISBLANK(A2)'],
  ['ISERROR', 'Information', 'ISERROR(value)', 'TRUE if the value is any error.', '=ISERROR(A2/B2)'],
  ['ISNA', 'Information', 'ISNA(value)', 'TRUE if the value is #N/A.', '=ISNA(MATCH(A2,$F:$F,0))'],
  ['ROW', 'Information', 'ROW([reference])', 'Row number of a cell.', '=ROW()'],
  ['COLUMN', 'Information', 'COLUMN([reference])', 'Column number of a cell.', '=COLUMN(C1)'],
  ['PMT', 'Financial', 'PMT(rate, nper, pv, [fv], [type])', 'Regular loan or EMI payment (negative = money out).', '=PMT(9%/12,60,500000)'],
  ['FV', 'Financial', 'FV(rate, nper, pmt, [pv], [type])', 'Future value of regular investments.', '=FV(8%/12,120,-10000)'],
  ['PV', 'Financial', 'PV(rate, nper, pmt, [fv], [type])', 'Present value of payments.', '=PV(8%/12,120,-10000)'],
  ['NPV', 'Financial', 'NPV(rate, value1, [value2], …)', 'Net present value of future cash flows (first flow is one period away).', '=NPV(10%,B2:B6)+B1'],
  ['IRR', 'Financial', 'IRR(values, [guess])', 'Internal rate of return of regular cash flows.', '=IRR(B1:B6)'],
  ['XIRR', 'Financial', 'XIRR(values, dates, [guess])', 'IRR for cash flows on specific dates (mutual fund / SIP returns).', '=XIRR(B2:B20,A2:A20)'],
  ['RATE', 'Financial', 'RATE(nper, pmt, pv, [fv], [type], [guess])', 'Interest rate per period.', '=RATE(60,-10500,500000)*12'],
  ['CAGR (RRI)', 'Financial', 'RRI(nper, pv, fv)', 'Compound annual growth rate between two values.', '=RRI(5,100000,180000)'],
];
