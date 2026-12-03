// Shared UI + helper library for every tool. Tool modules import from here.
// Keep this file the single contract: tools must not reach into app.js.

/* ---------------- DOM ---------------- */
export function h(tag, attrs = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'html') el.innerHTML = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
}
export const $ = (sel, root = document) => root.querySelector(sel);
export const clear = (el) => { el.replaceChildren(); return el; };
export const panel = (...kids) => h('div', { class: 'panel' }, ...kids);
export const row = (...kids) => h('div', { class: 'row' }, ...kids);
export const cols = (...kids) => h('div', { class: 'cols' }, ...kids);
export const actions = (...kids) => h('div', { class: 'actions' }, ...kids);
export const note = (text) => h('p', { class: 'note' }, text);

/* ---------------- Form controls ----------------
   Each returns an element with `.value` usable directly. field() wraps with a label. */
export function field(label, control, hint) {
  return h('div', { class: 'field' }, label ? h('label', {}, label) : null, control, hint ? h('small', { class: 'note' }, hint) : null);
}
export function input(opts = {}) {
  const { type = 'text', value = '', placeholder = '', onInput, ...rest } = opts;
  const el = h('input', { type, placeholder, ...rest });
  el.value = value;
  if (onInput) el.addEventListener('input', onInput);
  return el;
}
export const num = (value = 0, opts = {}) => input({ type: 'number', value, step: 'any', ...opts });
export function textarea(opts = {}) {
  const { value = '', placeholder = '', rows = 8, readonly, onInput, ...rest } = opts;
  const el = h('textarea', { placeholder, rows, spellcheck: false, ...rest });
  if (readonly) el.readOnly = true;
  el.value = value;
  if (onInput) el.addEventListener('input', onInput);
  return el;
}
/** options: array of strings or [value,label] pairs */
export function select(options, value, onChange) {
  const el = h('select', {}, options.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v }, l); }));
  if (value != null) el.value = value;
  if (onChange) el.addEventListener('change', onChange);
  return el;
}
export function checkbox(label, checked = false, onChange) {
  const box = h('input', { type: 'checkbox' }); box.checked = checked;
  if (onChange) box.addEventListener('change', onChange);
  const wrap = h('label', { class: 'check' }, box, label);
  Object.defineProperty(wrap, 'checked', { get: () => box.checked, set: v => box.checked = v });
  wrap.box = box;
  return wrap;
}
export function range(min, max, value, step = 1, onInput) {
  const el = h('input', { type: 'range', min, max, step }); el.value = value;
  const out = h('span', { class: 'mono note' }, value);
  el.addEventListener('input', () => { out.textContent = el.value; onInput && onInput(); });
  const wrap = h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, el, out);
  Object.defineProperty(wrap, 'value', { get: () => +el.value, set: v => { el.value = v; out.textContent = v; } });
  wrap.input = el;
  return wrap;
}
export function color(value = '#2563eb', onInput) {
  const el = h('input', { type: 'color' }); el.value = value;
  if (onInput) el.addEventListener('input', onInput);
  return el;
}
export function button(label, onClick, kind = '') {
  return h('button', { class: 'btn ' + kind, type: 'button', onclick: onClick }, label);
}
export function out(text = '') { return h('pre', { class: 'out' }, text); }

/* ---------------- Feedback ---------------- */
export function toast(msg) {
  const t = h('div', { class: 'toast' }, msg); document.body.append(t); setTimeout(() => t.remove(), 1600);
}
export async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Copied'); }
  catch { const t = h('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); toast('Copied'); }
}
export const copyBtn = (getText, label = 'Copy') => button(label, () => copy(typeof getText === 'function' ? getText() : getText));
export function errorBox() { return h('p', { class: 'error' }); }
/** Wrap an async handler: disables button, shows errors in `errEl` (or toast). */
export function busy(btn, fn, errEl) {
  return async (...a) => {
    const label = btn.textContent; btn.disabled = true; btn.textContent = 'Working…';
    if (errEl) errEl.textContent = '';
    try { await fn(...a); } catch (e) { console.warn(e); if (errEl) errEl.textContent = e.message || String(e); else toast(e.message || String(e)); }
    finally { btn.disabled = false; btn.textContent = label; }
  };
}

/* ---------------- Files ---------------- */
export function fileDrop({ accept = '', multiple = false, label, onFiles, directory = false } = {}) {
  const inp = h('input', { type: 'file', accept, hidden: true });
  inp.multiple = multiple;
  if (directory) { inp.webkitdirectory = true; inp.multiple = true; }
  const zone = h('div', { class: 'drop', tabindex: 0 },
    h('span', { html: '<svg viewBox="0 0 24 24"><path d="M12 16V4m0 0-4 4m4-4 4 4"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg>' }),
    h('b', {}, label || (directory ? 'Choose a folder' : multiple ? 'Drop files here or click to browse' : 'Drop a file here or click to browse')),
    h('small', {}, accept ? accept.replaceAll(',', ', ') : 'Any file'), inp);
  const fire = (list) => { const files = [...list]; if (files.length) onFiles && onFiles(multiple || directory ? files : [files[0]]); };
  zone.addEventListener('click', () => inp.click());
  zone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') inp.click(); });
  inp.addEventListener('change', () => { fire(inp.files); inp.value = ''; });
  zone.addEventListener('dragover', e => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', e => { e.preventDefault(); zone.classList.remove('over'); fire(e.dataTransfer.files); });
  return zone;
}
export function download(data, filename, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename }); document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
export const downloadBtn = (getData, filename, label = 'Download', type) =>
  button(label, async () => { const d = await getData(); if (d) download(d, typeof filename === 'function' ? filename() : filename, type); }, 'primary');
export const readText = (f) => f.text();
export const readBuffer = (f) => f.arrayBuffer();
export const readDataURL = (f) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
export function fmtBytes(n) {
  if (!isFinite(n)) return '-';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; while (Math.abs(n) >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return (i ? n.toFixed(n < 10 ? 2 : 1) : n) + ' ' + u[i];
}
export const baseName = (name) => name.replace(/\.[^.]+$/, '');
export const ext = (name) => (name.match(/\.([^.]+)$/) || [, ''])[1].toLowerCase();
export function fileList(files) {
  return h('div', { class: 'files' }, files.map(f => h('div', {}, h('span', {}, f.name), h('span', { class: 'note' }, fmtBytes(f.size)))));
}

/* ---------------- Tables / stats ---------------- */
export function kv(pairs) {
  return h('table', { class: 'kv' }, h('tbody', {}, pairs.map(([k, v]) => h('tr', {}, h('td', {}, k), h('td', {}, v instanceof Node ? v : String(v ?? ''))))));
}
export function table(headers, rows) {
  return h('div', { class: 'table-wrap' }, h('table', { class: 'kv' },
    headers ? h('thead', {}, h('tr', {}, headers.map(x => h('th', {}, x)))) : null,
    h('tbody', {}, rows.map(r => h('tr', {}, r.map(c => h('td', {}, c instanceof Node ? c : String(c ?? ''))))))));
}
export function stats(pairs) {
  return h('div', { class: 'stats' }, pairs.map(([k, v]) => h('div', { class: 'stat' }, h('div', { class: 'k' }, k), h('div', { class: 'v' }, String(v)))));
}
export const fmt = (n, d = 2) => (n == null || !isFinite(n)) ? '-' : Number(n).toLocaleString(undefined, { maximumFractionDigits: d });

/* ---------------- Generic tool builders ----------------
   These cover most of the catalogue. Prefer them over hand-built layouts. */

/** Text in -> text out. fn(text, opts) returns string (or Promise). options: {name: control} rendered above. */
export function textTool(root, { fn, placeholder = 'Paste or type text…', sample = '', options = {}, outputLabel = 'Output', inputLabel = 'Input', live = true, downloadName } = {}) {
  const inp = textarea({ value: sample, placeholder });
  const res = textarea({ readonly: true, placeholder: 'Result appears here' });
  const err = errorBox();
  const run = async () => {
    err.textContent = '';
    try {
      const o = {}; for (const [k, c] of Object.entries(options)) o[k] = c.checked !== undefined && c.box ? c.checked : c.value;
      res.value = await fn(inp.value, o);
    } catch (e) { res.value = ''; err.textContent = e.message || String(e); }
  };
  const opts = Object.entries(options);
  for (const [, c] of opts) { c.addEventListener('input', run); c.addEventListener('change', run); }
  if (live) inp.addEventListener('input', run);
  root.append(
    opts.length ? panel(row(...opts.map(([k, c]) => c.box ? c : field(c.dataset?.label || k, c)))) : '',
    cols(field(inputLabel, inp), field(outputLabel, res)),
    err,
    actions(live ? null : button('Run', run, 'primary'), copyBtn(() => res.value, 'Copy result'),
      button('Clear', () => { inp.value = ''; res.value = ''; }),
      downloadName ? button('Download', () => download(res.value, downloadName, 'text/plain')) : null));
  if (sample) run();
  return { inp, res, run };
}
/** Labelled option control helper for textTool options: opt('Indent', select([...])) */
export function opt(label, control) { if (control.dataset) control.dataset.label = label; return control; }

/** Calculator: fields [{id,label,value,type?,options?}] -> compute(values) returns [[label,value],...] or a Node. */
export function calc(root, { fields, compute, layout = 'stats' }) {
  const ctrls = {};
  const res = h('div');
  const run = () => {
    const v = {};
    for (const f of fields) { const c = ctrls[f.id]; v[f.id] = f.type === 'select' || f.type === 'text' || f.type === 'date' || f.type === 'time' || f.type === 'datetime-local' ? c.value : f.type === 'checkbox' ? c.checked : parseFloat(c.value); }
    try {
      const r = compute(v);
      clear(res).append(r instanceof Node ? r : (layout === 'kv' ? kv(r) : stats(r)));
    } catch (e) { clear(res).append(h('p', { class: 'error' }, e.message)); }
  };
  const ctrlEls = fields.map(f => {
    let c;
    if (f.type === 'select') c = select(f.options, f.value);
    else if (f.type === 'checkbox') c = checkbox(f.label, f.value);
    else if (f.type === 'text' || f.type === 'date' || f.type === 'time' || f.type === 'datetime-local') c = input({ type: f.type, value: f.value ?? '' });
    else c = num(f.value ?? 0, { min: f.min, max: f.max, step: f.step ?? 'any' });
    ctrls[f.id] = c;
    c.addEventListener('input', run); c.addEventListener('change', run);
    return f.type === 'checkbox' ? c : field(f.label, c, f.hint);
  });
  root.append(panel(row(...ctrlEls)), panel(res));
  run();
  return { ctrls, run };
}

/** Unit converter: units {key:[label, factorToBase]} or with toBase/fromBase functions. */
export function converter(root, { units, from, to, value = 1 }) {
  const keys = Object.keys(units);
  const val = num(value);
  const res = h('div');
  const fromSel = select(keys.map(k => [k, units[k][0]]), from || keys[0]);
  const conv = (x, a, b) => {
    const A = units[a], B = units[b];
    const base = typeof A[1] === 'function' ? A[1](x) : x * A[1];
    return typeof B[2] === 'function' ? B[2](base) : base / B[1];
  };
  const run = () => {
    const x = parseFloat(val.value);
    clear(res).append(table(['Unit', 'Value'], keys.map(k => [units[k][0], h('span', { class: 'mono' }, isFinite(x) ? +conv(x, fromSel.value, k).toPrecision(10) + '' : '-')])));
  };
  val.addEventListener('input', run); fromSel.addEventListener('change', run);
  root.append(panel(row(field('Value', val), field('From', fromSel))), res);
  run();
}

/* ---------------- Images ---------------- */
export function loadImage(src) {
  return new Promise((res, rej) => {
    const img = new Image(); img.crossOrigin = 'anonymous';
    img.onload = () => res(img); img.onerror = () => rej(new Error('Could not read that image'));
    img.src = src instanceof Blob ? URL.createObjectURL(src) : src;
  });
}
export function canvas(w, hgt) { const c = h('canvas'); c.width = w; c.height = hgt; return c; }
export function imageToCanvas(img, w = img.naturalWidth || img.width, hgt = img.naturalHeight || img.height) {
  const c = canvas(w, hgt); c.getContext('2d').drawImage(img, 0, 0, w, hgt); return c;
}
export const canvasToBlob = (c, type = 'image/png', quality = 0.92) =>
  new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('Export failed (format not supported by this browser?)')), type, quality));
export const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', avif: 'image/avif', gif: 'image/gif', bmp: 'image/bmp' };

/**
 * Single-image tool: drop image -> controls -> live preview canvas -> download.
 * render(ctx, img, values, canvas) draws the result; it may resize canvas first.
 * controls: {id: control} (values read via .value / .checked)
 */
export function imageTool(root, { controls = {}, render, outType = 'png', accept = 'image/*', note: noteText, formatChoice = true, previewMax = 1600 }) {
  let img = null, file = null, small = null;
  const cv = canvas(1, 1);
  const prev = h('div', { class: 'preview hidden' }, cv);
  const fmtSel = select([['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']], outType);
  const info = h('span', { class: 'note' });
  const err = errorBox();
  const vals = () => { const o = {}; for (const [k, c] of Object.entries(controls)) o[k] = c.box ? c.checked : c.value; return o; };
  const paint = async (target, source) => {
    target.width = source.naturalWidth; target.height = source.naturalHeight;
    const ctx = target.getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, target.width, target.height);
    await render(ctx, source, vals(), target);
  };
  // Live preview runs on a downscaled copy (fast); downloads always re-render the original at full size.
  let queued = false, running = false;
  const draw = () => {
    if (!img) return; if (running) { queued = true; return; }
    running = true;
    requestAnimationFrame(async () => {
      err.textContent = '';
      try {
        await paint(cv, small || img);
        info.textContent = `${img.naturalWidth} × ${img.naturalHeight}px` + (small ? ' · preview scaled, download is full size' : '');
      } catch (e) { err.textContent = e.message; }
      running = false; if (queued) { queued = false; draw(); }
    });
  };
  for (const c of Object.values(controls)) { c.addEventListener('input', draw); c.addEventListener('change', draw); }
  const dl = button('Download', async () => {
    if (!img) return;
    try {
      const full = small ? canvas(1, 1) : cv;
      if (small) await paint(full, img);
      const t = fmtSel.value; const blob = await canvasToBlob(full, MIME[t], 0.92);
      download(blob, baseName(file.name) + '-edited.' + t);
    } catch (e) { err.textContent = e.message; }
  }, 'primary');
  const ctrlEntries = Object.entries(controls);
  const ctrlPanel = h('div', { class: 'panel hidden' }, row(...ctrlEntries.map(([k, c]) => c.box ? c : field(c.dataset?.label || k, c))),
    h('div', { style: { marginTop: '12px' } }, actions(dl, formatChoice ? fmtSel : null, info)));
  root.append(fileDrop({ accept, onFiles: async ([f]) => {
    file = f; img = await loadImage(f).catch(e => { err.textContent = e.message; return null; });
    if (!img) return;
    small = null;
    const long = Math.max(img.naturalWidth, img.naturalHeight);
    if (previewMax && long > previewMax) {
      const k = previewMax / long, c = imageToCanvas(img, Math.round(img.naturalWidth * k), Math.round(img.naturalHeight * k));
      small = await loadImage(await canvasToBlob(c, 'image/png'));
    }
    prev.classList.remove('hidden'); ctrlPanel.classList.remove('hidden'); draw();
  } }), noteText ? note(noteText) : '', ctrlPanel, err, prev);
  return { redraw: draw, get img() { return img; }, canvas: cv };
}
/** Per-pixel helper: fn(r,g,b,a,i,x,y) -> [r,g,b,a] or undefined to keep. */
export function mapPixels(ctx, w, hgt, fn) {
  const d = ctx.getImageData(0, 0, w, hgt); const p = d.data;
  for (let i = 0, n = 0; i < p.length; i += 4, n++) {
    const r = fn(p[i], p[i + 1], p[i + 2], p[i + 3], i, n % w, (n / w) | 0);
    if (r) { p[i] = r[0]; p[i + 1] = r[1]; p[i + 2] = r[2]; if (r.length > 3) p[i + 3] = r[3]; }
  }
  ctx.putImageData(d, 0, 0);
}
/** 3x3 convolution on a context in place. */
export function convolve(ctx, w, hgt, k, divisor = 1, offset = 0) {
  const src = ctx.getImageData(0, 0, w, hgt), s = src.data, dst = ctx.createImageData(w, hgt), d = dst.data;
  for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let ky = -1; ky <= 1; ky++) for (let kx = -1; kx <= 1; kx++) {
      const xx = Math.min(w - 1, Math.max(0, x + kx)), yy = Math.min(hgt - 1, Math.max(0, y + ky));
      const i = (yy * w + xx) * 4, kw = k[(ky + 1) * 3 + kx + 1];
      r += s[i] * kw; g += s[i + 1] * kw; b += s[i + 2] * kw;
    }
    const o = (y * w + x) * 4;
    d[o] = r / divisor + offset; d[o + 1] = g / divisor + offset; d[o + 2] = b / divisor + offset; d[o + 3] = s[o + 3];
  }
  ctx.putImageData(dst, 0, 0);
}

/* ---------------- Misc helpers ---------------- */
export const sleep = (ms) => new Promise(r => setTimeout(r, ms));
export const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export function randInt(min, max) { const r = new Uint32Array(1); crypto.getRandomValues(r); return min + (r[0] % (max - min + 1)); }
export const bufToHex = (buf) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const hexToBuf = (hex) => new Uint8Array((hex.replace(/[^0-9a-f]/gi, '').match(/.{2}/g) || []).map(x => parseInt(x, 16)));
export function bufToB64(buf) { let s = ''; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); }
export function b64ToBuf(b64) { const s = atob(b64.replace(/-/g, '+').replace(/_/g, '/').replace(/\s/g, '')); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
/** Live clock/timer helper: calls fn every ms until the tool view is left. */
export function every(ms, fn) {
  const id = setInterval(fn, ms); fn();
  window.__toolCleanup.push(() => clearInterval(id));
  return id;
}
/** Register a cleanup that runs when navigating away (stop streams, audio contexts, timers). */
export const onLeave = (fn) => window.__toolCleanup.push(fn);
window.__toolCleanup = window.__toolCleanup || [];
