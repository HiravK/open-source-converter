// PDF tools. All processing is client-side (pdf-lib / pdf.js / jszip / mammoth / marked loaded lazily).
import { h, panel, row, cols, field, input, num, textarea, select, checkbox, range, color, button, errorBox, busy, fileDrop, download, fmtBytes, baseName, kv, table, stats, note, actions, clear, canvas as mkCanvas, canvasToBlob, loadImage, toast, copy, onLeave, sleep } from '../ui.js';
import { lib, script } from '../libs.js';

/* =====================================================================
   Shared helpers
   ===================================================================== */
const PL = () => lib.pdfLib();
const PJ = () => lib.pdfjs();
let _cantoo;
/** pdf-lib fork that can read passwords and write AES encryption (used only by the security tools). */
const CL = () => (_cantoo ||= import('https://esm.sh/@cantoo/pdf-lib@2.4.1').then(m => (m.PDFDocument ? m : m.default)).catch(() => { _cantoo = null; throw new Error('Could not load the encryption engine (offline?)'); }));

const latin1 = (bytes) => new TextDecoder('latin1').decode(bytes);
const readBytes = async (file) => new Uint8Array(await file.arrayBuffer());
const PDF_ACCEPT = 'application/pdf,.pdf';
const pdfBlob = (bytes) => new Blob([bytes], { type: 'application/pdf' });
const MM = 72 / 25.4;

async function loadDoc(bytes, opts = {}) {
  const { PDFDocument } = await PL();
  try { return await PDFDocument.load(bytes, { updateMetadata: false, ...opts }); }
  catch (e) {
    if (/encrypted/i.test(e.message || '')) throw new Error('This PDF is password-protected. Remove the password first with the Unlock PDF tool, then try again.');
    throw new Error('Could not read this PDF (' + ((e.message || 'invalid file').slice(0, 120)) + ')');
  }
}
async function openJs(bytes, password) {
  const pdfjs = await PJ();
  try { return await pdfjs.getDocument({ data: bytes.slice(), password }).promise; }
  catch (e) {
    if (e && e.name === 'PasswordException') throw new Error(e.code === 2 ? 'Wrong password.' : 'This PDF is password-protected. Use the Unlock PDF tool first.');
    throw new Error('Could not read this PDF (' + ((e && e.message) || 'invalid file').slice(0, 120) + ')');
  }
}
async function renderPage(js, n, scale = 1) {
  const page = await js.getPage(n); const vp = page.getViewport({ scale });
  const c = mkCanvas(Math.max(1, Math.ceil(vp.width)), Math.max(1, Math.ceil(vp.height)));
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: ctx, viewport: vp }).promise;
  return c;
}
const dl = (bytes, name, type = 'application/pdf') => download(bytes instanceof Blob ? bytes : new Blob([bytes], { type }), name);

/** Page range parser: "1-3,5,8-" , "last", "5-1" (reverse). Returns 1-based page numbers (in the order written). Empty = all. */
function parseRange(s, n) {
  s = (s || '').trim().toLowerCase();
  if (!s) return Array.from({ length: n }, (_, i) => i + 1);
  const res = [];
  for (const part of s.split(/[\s,;]+/).filter(Boolean)) {
    const m = part.match(/^(\d+|last|n)?(-(\d+|last|n)?)?$/);
    if (!m || (!m[1] && !m[2])) throw new Error('Cannot read “' + part + '” in the page range. Use e.g. 1-3,5,8-');
    const val = (v) => (v === 'last' || v === 'n') ? n : parseInt(v, 10);
    let a, b;
    if (m[2]) { a = m[1] ? val(m[1]) : 1; b = m[3] ? val(m[3]) : n; } else { a = b = val(m[1]); }
    if (a < 1 || b < 1 || a > n || b > n) throw new Error('Page range “' + part + '” is outside 1–' + n);
    if (a <= b) for (let i = a; i <= b; i++) res.push(i); else for (let i = a; i >= b; i--) res.push(i);
  }
  return res;
}
const rangeText = (nums) => { // [1,2,3,5] -> "1-3,5"
  const a = [...nums].sort((x, y) => x - y), parts = [];
  for (let i = 0; i < a.length;) { let j = i; while (j + 1 < a.length && a[j + 1] === a[j] + 1) j++; parts.push(j > i ? a[i] + '-' + a[j] : '' + a[i]); i = j + 1; }
  return parts.join(',');
};

/** Standard single-PDF shell: drop zone, error box, body. onLoad(pdf, body) with pdf = {file, bytes, name, doc, n}. */
function pdfShell(root, onLoad, { label, needDoc = true, hint, multiple = false } = {}) {
  const body = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '14px' } });
  const nativeAppend = body.append.bind(body); body.append = (...k) => nativeAppend(...k.flat(Infinity).filter(x => x != null && x !== false));
  const err = errorBox();
  const drop = fileDrop({ accept: PDF_ACCEPT, multiple, label, onFiles: async (files) => {
    err.textContent = ''; clear(body);
    try {
      if (multiple) return await onLoad(files, body, err);
      const file = files[0]; const bytes = await readBytes(file);
      if (!/%PDF-/.test(latin1(bytes.subarray(0, 1024)))) throw new Error('That does not look like a PDF file.');
      const pdf = { file, bytes, name: baseName(file.name) };
      if (needDoc) { pdf.doc = await loadDoc(bytes); pdf.n = pdf.doc.getPageCount(); }
      await onLoad(pdf, body, err);
    } catch (e) { console.warn(e); err.textContent = e.message || String(e); }
  } });
  root.append(drop, hint ? note(hint) : '', err, body);
  return { body, err, drop };
}
/** A primary action button wired with progress + error handling. */
function act(label, fn, err, kind = 'primary') {
  const b = button(label, null, kind); b.addEventListener('click', busy(b, fn, err)); return b;
}
/** Result area: call show(blob, filename, extraNote) after producing a file. */
function resultArea() {
  const host = h('div');
  return { host, show(blob, name, text, origSize) {
    const items = [['Output size', fmtBytes(blob.size)]];
    if (origSize) items.unshift(['Original size', fmtBytes(origSize)]);
    clear(host).append(panel(stats(items), text ? note(text) : '', h('div', { style: { marginTop: '12px' } }, actions(button('Download ' + name, () => download(blob, name), 'primary')))));
    return blob;
  }, clear() { clear(host); } };
}
const progressNote = () => { const el = h('p', { class: 'note' }); return { el, set: (t) => { el.textContent = t; } }; };
const hex2rgb = (hex, rgb) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || '') || [, '000000']; const n = parseInt(m[1], 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
const FONT_CHOICES = [['Helvetica', 'Helvetica'], ['HelveticaBold', 'Helvetica Bold'], ['TimesRoman', 'Times'], ['TimesRomanBold', 'Times Bold'], ['Courier', 'Courier']];
const safeText = (font, s) => [...String(s).replace(/\t/g, '    ').replace(/[\r\n]+/g, ' ')].map(c => { try { font.encodeText(c); return c; } catch { return '?'; } }).join('');
const PAPERS = { A3: [841.89, 1190.55], A4: [595.28, 841.89], A5: [419.53, 595.28], A6: [297.64, 419.53], Letter: [612, 792], Legal: [612, 1008], Tabloid: [792, 1224] };
const paperChoices = (names) => names.map(k => [k, k + (PAPERS[k] ? ` (${Math.round(PAPERS[k][0] / MM)}×${Math.round(PAPERS[k][1] / MM)} mm)` : '')]);
function paperName(w, h2) {
  const a = Math.min(w, h2), b = Math.max(w, h2);
  const list = { ...PAPERS, A0: [2383.94, 3370.39], A1: [1683.78, 2383.94], A2: [1190.55, 1683.78], B4: [708.66, 1000.63], B5: [498.9, 708.66], Executive: [522, 756], Statement: [396, 612], Ledger: [792, 1224], Folio: [595.44, 935.43] };
  for (const [k, [pw, ph]] of Object.entries(list)) if (Math.abs(Math.min(pw, ph) - a) < 3 && Math.abs(Math.max(pw, ph) - b) < 3) return k === 'Tabloid' ? 'Tabloid / Ledger' : k;
  return 'Custom';
}
const normAngle = (a) => ((Math.round(a) % 360) + 360) % 360;

/** Geometry of a pdf-lib page as the viewer sees it (crop box + rotation). toUser maps view px (top-left origin) -> user space. */
function viewMap(page) {
  const cb = page.getCropBox(), r = normAngle(page.getRotation().angle), W = cb.width, H = cb.height, sw = r % 180 !== 0;
  const toUser = (vx, vy) => r === 0 ? [cb.x + vx, cb.y + H - vy] : r === 90 ? [cb.x + vy, cb.y + vx] : r === 180 ? [cb.x + W - vx, cb.y + vy] : [cb.x + W - vy, cb.y + H - vx];
  return { r, vw: sw ? H : W, vh: sw ? W : H, toUser, cb };
}

/** Build a new pdf-lib doc from page items [{i, rot}] of srcDoc. */
async function buildFromItems(srcDoc, items) {
  const { degrees } = await PL();
  const outDoc = await newDoc();
  const pages = await outDoc.copyPages(srcDoc, items.map(x => x.i));
  pages.forEach((p, k) => { const r = items[k].rot || 0; if (r) p.setRotation(degrees(normAngle(p.getRotation().angle + r))); outDoc.addPage(p); });
  return outDoc;
}
const newDoc = async () => (await PL()).PDFDocument.create({ updateMetadata: false });
const saveDoc = async (doc, opts) => pdfBlob(await doc.save(opts));

/* ---------- page thumbnail grid: select / reorder / per-page tools ---------- */
function pageGrid(bytes, n, o = {}) {
  const { select: selectable = true, reorder = false, tools = false, onChange = () => {}, scale = 0.35 } = o;
  let items = Array.from({ length: n }, (_, i) => ({ i, rot: 0, sel: false }));
  const thumbs = {}; let paints = [], dragFrom = -1, lastClick = -1;
  const el = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(124px,1fr))', gap: '10px' } });
  const paint = (it, cv) => {
    const t = thumbs[it.i]; if (!t) return;
    const swap = it.rot % 180 !== 0, w = swap ? t.height : t.width, hh = swap ? t.width : t.height, k = Math.min(108 / w, 140 / hh);
    cv.width = t.width; cv.height = t.height; cv.getContext('2d').drawImage(t, 0, 0);
    cv.style.width = Math.round(t.width * k) + 'px'; cv.style.height = Math.round(t.height * k) + 'px'; cv.style.transform = `rotate(${it.rot}deg)`;
  };
  const changed = () => { render(); onChange(api); };
  const mini = (label, title, fn) => h('button', { class: 'btn sm', type: 'button', title, style: { padding: '0 6px', height: '24px' }, onclick: (e) => { e.stopPropagation(); fn(); } }, label);
  function render() {
    clear(el); paints = [];
    items.forEach((it, pos) => {
      const cv = mkCanvas(1, 1); paints.push({ it, cv });
      const cell = h('div', {
        draggable: reorder, title: reorder ? 'Drag to reorder' : '',
        style: { position: 'relative', border: '2px solid ' + (it.sel ? 'var(--accent)' : 'var(--border)'), background: it.sel ? 'var(--accent-soft)' : 'var(--surface-2)', borderRadius: '8px', padding: '6px', cursor: selectable || reorder ? 'pointer' : 'default', textAlign: 'center', fontSize: '12px', userSelect: 'none' },
        onclick: (e) => {
          if (!selectable) return;
          if (e.shiftKey && lastClick >= 0) { const [a, b] = [Math.min(lastClick, pos), Math.max(lastClick, pos)]; for (let k = a; k <= b; k++) items[k].sel = true; } else it.sel = !it.sel;
          lastClick = pos; changed();
        },
        ondragstart: (e) => { dragFrom = pos; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', String(pos)); } catch {} },
        ondragover: (e) => { if (reorder) e.preventDefault(); },
        ondrop: (e) => { if (!reorder || dragFrom < 0) return; e.preventDefault(); const [m] = items.splice(dragFrom, 1); items.splice(pos, 0, m); dragFrom = -1; changed(); },
      },
      h('div', { style: { height: '144px', display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' } }, cv),
      h('div', { style: { marginTop: '4px', color: 'var(--muted)' } }, `${pos + 1}` + (it.i !== pos ? ` (was ${it.i + 1})` : '') + (it.rot ? ` · ${it.rot}°` : '')),
      tools ? h('div', { style: { display: 'flex', gap: '3px', justifyContent: 'center', marginTop: '4px', flexWrap: 'wrap' } },
        reorder ? mini('◀', 'Move earlier', () => { if (pos > 0) { [items[pos - 1], items[pos]] = [items[pos], items[pos - 1]]; changed(); } }) : null,
        mini('↺', 'Rotate left', () => { it.rot = normAngle(it.rot - 90); changed(); }),
        mini('↻', 'Rotate right', () => { it.rot = normAngle(it.rot + 90); changed(); }),
        mini('⧉', 'Duplicate', () => { items.splice(pos + 1, 0, { i: it.i, rot: it.rot, sel: false }); changed(); }),
        mini('✕', 'Delete', () => { items.splice(pos, 1); changed(); }),
        reorder ? mini('▶', 'Move later', () => { if (pos < items.length - 1) { [items[pos + 1], items[pos]] = [items[pos], items[pos + 1]]; changed(); } }) : null) : null);
      el.append(cell); paint(it, cv);
    });
  }
  const api = {
    el, render, n,
    get items() { return items; }, set items(v) { items = v; changed(); },
    selected: () => items.filter(x => x.sel),
    selectedPages: () => items.map((x, p) => x.sel ? p + 1 : 0).filter(Boolean),
    selectAll(v = true) { items.forEach(x => x.sel = v); changed(); },
    invert() { items.forEach(x => x.sel = !x.sel); changed(); },
    setSelection(nums) { const s = new Set(nums); items.forEach((x, p) => x.sel = s.has(p + 1)); changed(); },
    rotate(deg, onlySel = true) { items.forEach(x => { if (!onlySel || x.sel) x.rot = normAngle(x.rot + deg); }); changed(); },
    removeSelected() { items = items.filter(x => !x.sel); changed(); },
    duplicateSelected() { const o2 = []; items.forEach(x => { o2.push(x); if (x.sel) o2.push({ i: x.i, rot: x.rot, sel: false }); }); items = o2; items.forEach(x => x.sel = false); changed(); },
    reverse() { items.reverse(); changed(); },
  };
  render();
  (async () => {
    try {
      const js = await openJs(bytes);
      for (let i = 0; i < n; i++) { thumbs[i] = await renderPage(js, i + 1, scale); for (const p of paints) if (p.it.i === i) paint(p.it, p.cv); }
    } catch (e) { console.warn(e); }
  })();
  return api;
}

/* =====================================================================
   Text search positions (shared by viewer + redact)
   ===================================================================== */
let _mctx = null;
/** Fractions (0..1) along a text item where characters [from,to) start/end, measured with the item's own font so boxes line up on proportional fonts. */
function textFrac(it, styles, from, to) {
  try {
    _mctx ||= document.createElement('canvas').getContext('2d'); const fs = Math.hypot(it.transform[2], it.transform[3]) || 10;
    _mctx.font = `${fs}px ${(styles && styles[it.fontName] && styles[it.fontName].fontFamily) || 'sans-serif'}`;
    const tot = _mctx.measureText(it.str).width; if (!(tot > 0)) throw 0;
    return [_mctx.measureText(it.str.slice(0, from)).width / tot, _mctx.measureText(it.str.slice(0, to)).width / tot];
  } catch { const len = it.str.length || 1; return [from / len, to / len]; }
}
/** Returns rects [{x,y,w,h}] in the viewport's pixel space for every occurrence of `query` in a pdf.js text content. */
function findRects(pdfjs, tc, vp, query, caseSens = false) {
  if (!query) return [];
  let s = ''; const spans = [];
  for (const it of tc.items) {
    if (typeof it.str !== 'string') continue;
    spans.push({ start: s.length, end: s.length + it.str.length, it }); s += it.str;
    if (it.hasEOL) s += '\n';
  }
  const hay = caseSens ? s : s.toLowerCase(), q = caseSens ? query : query.toLowerCase();
  const rects = []; let from = 0;
  while (q.length) {
    const at = hay.indexOf(q, from); if (at < 0) break; from = at + Math.max(1, q.length);
    for (const sp of spans) {
      const a = Math.max(at, sp.start), b = Math.min(at + q.length, sp.end); if (a >= b || !sp.it.str.length) continue;
      const [fa, fb] = textFrac(sp.it, tc.styles, a - sp.start, b - sp.start);
      const tx = pdfjs.Util.transform(vp.transform, sp.it.transform), W = (sp.it.width || 0) * vp.scale;
      const ux = Math.hypot(tx[0], tx[1]) || 1, ax = tx[0] / ux, ay = tx[1] / ux, vx = tx[2], vy = tx[3];
      const pts = [[0, -0.22], [0, 1], [1, -0.22], [1, 1]].map(([u, v]) => [tx[4] + ax * W * (u ? fb : fa) + vx * v, tx[5] + ay * W * (u ? fb : fa) + vy * v]);
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      rects.push({ x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
    }
  }
  return rects;
}

/* =====================================================================
   Signature maker (draw / type / upload) -> PNG canvas with transparent background
   ===================================================================== */
function trimCanvas(c) {
  const ctx = c.getContext('2d'), { width: w, height: hh } = c, d = ctx.getImageData(0, 0, w, hh).data;
  let x0 = w, y0 = hh, x1 = -1, y1 = -1;
  for (let y = 0; y < hh; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const pad = 4, o = mkCanvas(x1 - x0 + 1 + pad * 2, y1 - y0 + 1 + pad * 2); o.getContext('2d').drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, pad, pad, x1 - x0 + 1, y1 - y0 + 1); return o;
}
function signatureMaker(onUse) {
  const mode = select([['draw', 'Draw'], ['type', 'Type'], ['upload', 'Upload image']], 'draw');
  const ink = color('#1d3a8a');
  const pad = mkCanvas(560, 170); pad.style.cssText = 'width:100%;max-width:560px;height:auto;border:1px dashed var(--border-strong);border-radius:8px;background:var(--surface);touch-action:none;cursor:crosshair';
  const pctx = pad.getContext('2d'); let drawing = false, lastP = null, dirty = false;
  const pos = (e) => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
  pad.addEventListener('pointerdown', (e) => { drawing = true; lastP = pos(e); try { pad.setPointerCapture(e.pointerId); } catch {}; });
  pad.addEventListener('pointermove', (e) => { if (!drawing) return; const p = pos(e); pctx.strokeStyle = ink.value; pctx.lineWidth = 3.2; pctx.lineCap = pctx.lineJoin = 'round'; pctx.beginPath(); pctx.moveTo(...lastP); pctx.lineTo(...p); pctx.stroke(); lastP = p; dirty = true; });
  const stop = () => { drawing = false; }; pad.addEventListener('pointerup', stop); pad.addEventListener('pointercancel', stop);
  const typed = input({ value: 'Your Name', placeholder: 'Type your name' });
  const fontSel = select([['"Brush Script MT","Snell Roundhand","Segoe Script",cursive', 'Script'], ['"Lucida Handwriting","Apple Chancery",cursive', 'Formal script'], ['"Bradley Hand","Comic Sans MS",cursive', 'Handwriting'], ['Georgia,serif', 'Serif italic']], null);
  const up = h('input', { type: 'file', accept: 'image/*' }); const cut = checkbox('Make white background transparent', true);
  const drawBox = h('div', {}, pad, h('div', { style: { marginTop: '8px' } }, actions(button('Clear', () => { pctx.clearRect(0, 0, pad.width, pad.height); dirty = false; }, 'sm'), field('Ink', ink))));
  const typeBox = h('div', {}, row(field('Name', typed), field('Style', fontSel)));
  const upBox = h('div', {}, row(field('Signature image', up), cut));
  const boxes = { draw: drawBox, type: typeBox, upload: upBox };
  const show = () => Object.entries(boxes).forEach(([k, b]) => b.classList.toggle('hidden', k !== mode.value)); mode.addEventListener('change', show); show();
  const err = errorBox();
  const use = button('Use this signature', async () => {
    err.textContent = '';
    try {
      let c;
      if (mode.value === 'draw') { if (!dirty) throw new Error('Draw your signature in the box first.'); c = trimCanvas(pad); }
      else if (mode.value === 'type') {
        if (!typed.value.trim()) throw new Error('Type a name first.');
        const t = mkCanvas(900, 220), x = t.getContext('2d'); x.fillStyle = ink.value; x.textBaseline = 'middle'; x.font = `italic 110px ${fontSel.value}`; x.fillText(typed.value, 20, 110, 860); c = trimCanvas(t);
      } else {
        if (!up.files[0]) throw new Error('Choose an image of your signature.');
        const img = await loadImage(up.files[0]); const t = mkCanvas(img.naturalWidth, img.naturalHeight), x = t.getContext('2d'); x.drawImage(img, 0, 0);
        if (cut.checked) { const d = x.getImageData(0, 0, t.width, t.height), p = d.data; for (let i = 0; i < p.length; i += 4) { const m = Math.min(p[i], p[i + 1], p[i + 2]); if (m > 215) p[i + 3] = 0; else if (m > 160) p[i + 3] = Math.round(p[i + 3] * (215 - m) / 55); } x.putImageData(d, 0, 0); }
        c = trimCanvas(t);
      }
      if (!c) throw new Error('Nothing to use yet.');
      onUse(c); toast('Signature ready: click on the page to place it');
    } catch (e) { err.textContent = e.message; }
  }, 'primary');
  return panel(field('Signature', mode), drawBox, typeBox, upBox, err, h('div', { style: { marginTop: '10px' } }, use));
}

/* =====================================================================
   Overlay editor: render a page, place/drag items, then burn them in with pdf-lib
   ===================================================================== */
const HL_COLORS = { Yellow: '#ffe600', Green: '#7CFC00', Pink: '#ff7ac8', Blue: '#4dd0ff' };
const TOOL_LABEL = { select: 'Select / move', text: 'Text', image: 'Image', hl: 'Highlight', ul: 'Underline', st: 'Strike-through', draw: 'Draw', rect: 'Box', white: 'Whiteout', redact: 'Redact', note: 'Note' };

async function overlayEditor(host, bytes, { tools, tool: startTool, redactSearch = false, onChange = () => {} } = {}) {
  const pdfjs = await PJ(); const js = await openJs(bytes); const N = js.numPages;
  const items = new Map(); for (let p = 1; p <= N; p++) items.set(p, []);
  const history = []; let page = 1, sel = null, tool = startTool || tools[0], pendingImg = null, vw = 1, vh = 1, token = 0, zoomMode = 'fit';
  const toolBtns = {};
  const opts = {
    color: color('#d32f2f'), size: num(16, { min: 4, max: 200, step: 1 }), text: input({ value: 'Text', placeholder: 'Text to place' }),
    hl: select(Object.keys(HL_COLORS), 'Yellow'), width: num(2, { min: 0.5, max: 20, step: 0.5 }),
    zoom: select([['fit', 'Fit width'], ['1', '100%'], ['1.5', '150%'], ['2', '200%']], 'fit'),
  };
  const view = h('div', { style: { position: 'relative', margin: '0 auto', touchAction: 'none', width: 'fit-content', boxShadow: 'var(--shadow)' } });
  const base = mkCanvas(10, 10), ov = mkCanvas(10, 10); ov.tabIndex = 0;
  ov.style.cssText = 'position:absolute;left:0;top:0;outline:none;cursor:crosshair'; base.style.display = 'block';
  view.append(base, ov);
  const scroller = h('div', { style: { overflow: 'auto', maxHeight: '72vh', background: 'var(--surface-2)', padding: '12px', borderRadius: '8px', border: '1px solid var(--border)' } }, view);
  const pageLabel = h('span', { class: 'mono note' }, '');
  const pageIn = num(1, { min: 1, max: N, step: 1 }); pageIn.style.width = '70px';
  const info = h('span', { class: 'note' });
  let K = 1; // display px per view unit

  const measure = (it) => { const x = ov.getContext('2d'); x.font = `${it.bold ? 'bold ' : ''}${it.size}px ${it.font === 'Times' ? '"Times New Roman",serif' : it.font === 'Courier' ? '"Courier New",monospace' : 'Helvetica,Arial,sans-serif'}`; const lines = String(it.text).split('\n'); return { w: Math.max(...lines.map(l => x.measureText(l).width), 4), h: lines.length * it.size * 1.2, lines }; };
  const bounds = (it) => {
    if (it.t === 'text') { const m = measure(it); return { x: it.x, y: it.y, w: m.w, h: m.h }; }
    if (it.t === 'draw') { const xs = it.pts.map(p => p[0]), ys = it.pts.map(p => p[1]); return { x: Math.min(...xs) - 3, y: Math.min(...ys) - 3, w: Math.max(...xs) - Math.min(...xs) + 6, h: Math.max(...ys) - Math.min(...ys) + 6 }; }
    return { x: it.x, y: it.y, w: it.w, h: it.h };
  };
  const paintItem = (x, it) => {
    x.save(); x.scale(K, K);
    if (it.t === 'text') {
      const m = measure(it); x.font = `${it.bold ? 'bold ' : ''}${it.size}px ${it.font === 'Times' ? '"Times New Roman",serif' : it.font === 'Courier' ? '"Courier New",monospace' : 'Helvetica,Arial,sans-serif'}`; x.fillStyle = it.color; x.textBaseline = 'alphabetic';
      m.lines.forEach((l, k) => x.fillText(l, it.x, it.y + it.size + k * it.size * 1.2));
    } else if (it.t === 'img') x.drawImage(it.canvas, it.x, it.y, it.w, it.h);
    else if (it.t === 'hl') { x.globalAlpha = 0.4; x.fillStyle = it.color; x.fillRect(it.x, it.y, it.w, it.h); }
    else if (it.t === 'ul' || it.t === 'st') { x.strokeStyle = it.color; x.lineWidth = Math.max(1, it.lw || 1.2); const yy = it.t === 'ul' ? it.y + it.h : it.y + it.h / 2; x.beginPath(); x.moveTo(it.x, yy); x.lineTo(it.x + it.w, yy); x.stroke(); }
    else if (it.t === 'rect') { x.strokeStyle = it.color; x.lineWidth = it.lw || 1.5; x.strokeRect(it.x, it.y, it.w, it.h); }
    else if (it.t === 'white') { x.fillStyle = '#fff'; x.fillRect(it.x, it.y, it.w, it.h); x.strokeStyle = '#bbb'; x.setLineDash([3, 3]); x.lineWidth = 0.6; x.strokeRect(it.x, it.y, it.w, it.h); }
    else if (it.t === 'redact') { x.fillStyle = 'rgba(0,0,0,.72)'; x.fillRect(it.x, it.y, it.w, it.h); x.strokeStyle = '#e11'; x.lineWidth = 0.8; x.strokeRect(it.x, it.y, it.w, it.h); }
    else if (it.t === 'note') { x.fillStyle = '#fff3a3'; x.fillRect(it.x, it.y, it.w, it.h); x.strokeStyle = '#c9a800'; x.lineWidth = 0.8; x.strokeRect(it.x, it.y, it.w, it.h); x.fillStyle = '#333'; x.font = '10px Helvetica,Arial,sans-serif'; wrapLines(it.text, (s) => x.measureText(s).width, it.w - 6).forEach((l, k) => x.fillText(l, it.x + 3, it.y + 12 + k * 12)); }
    else if (it.t === 'draw') { x.strokeStyle = it.color; x.lineWidth = it.lw; x.lineCap = x.lineJoin = 'round'; x.beginPath(); it.pts.forEach((p, k) => k ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1])); x.stroke(); }
    x.restore();
  };
  const repaint = () => {
    const x = ov.getContext('2d'); x.clearRect(0, 0, ov.width, ov.height);
    for (const it of items.get(page)) paintItem(x, it);
    if (sel) { const b = bounds(sel); x.save(); x.scale(K, K); x.strokeStyle = '#2563eb'; x.lineWidth = 1 / K * 1.5; x.setLineDash([4 / K, 3 / K]); x.strokeRect(b.x - 2, b.y - 2, b.w + 4, b.h + 4); x.restore(); }
    const total = [...items.values()].reduce((s, a) => s + a.length, 0); info.textContent = `${items.get(page).length} on this page · ${total} total`;
  };
  async function showPage(p) {
    page = Math.min(N, Math.max(1, p)); pageIn.value = page; sel = null; const my = ++token;
    const pg = await js.getPage(page); const v1 = pg.getViewport({ scale: 1 }); vw = v1.width; vh = v1.height;
    const avail = Math.max(300, (scroller.clientWidth || 800) - 28);
    const scale = zoomMode === 'fit' ? Math.min(2.2, avail / vw) : parseFloat(zoomMode) * 96 / 72;
    const dpr = Math.min(2, window.devicePixelRatio || 1), vp = pg.getViewport({ scale: scale * dpr });
    K = scale * dpr;
    base.width = ov.width = Math.ceil(vp.width); base.height = ov.height = Math.ceil(vp.height);
    base.style.width = ov.style.width = (vw * scale) + 'px'; base.style.height = ov.style.height = (vh * scale) + 'px';
    const bx = base.getContext('2d'); bx.fillStyle = '#fff'; bx.fillRect(0, 0, base.width, base.height);
    pageLabel.textContent = `of ${N}`; repaint();
    await pg.render({ canvasContext: bx, viewport: vp }).promise; if (my !== token) return; repaint();
  }
  const toView = (e) => { const r = ov.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * vw, (e.clientY - r.top) / r.height * vh]; };
  const hit = (x, y) => { const L = items.get(page); for (let i = L.length - 1; i >= 0; i--) { const b = bounds(L[i]); if (x >= b.x - 3 && x <= b.x + b.w + 3 && y >= b.y - 3 && y <= b.y + b.h + 3) return L[i]; } return null; };
  const add = (it) => { items.get(page).push(it); history.push({ page, it }); sel = it; repaint(); onChange(); };
  let drag = null;
  ov.addEventListener('pointerdown', (e) => {
    const [x, y] = toView(e); try { ov.focus({ preventScroll: true }); } catch {} try { ov.setPointerCapture(e.pointerId); } catch {};
    if (tool === 'select') { sel = hit(x, y); drag = sel ? { mode: 'move', last: [x, y] } : null; repaint(); return; }
    if (tool === 'text') { if (!opts.text.value.trim()) return toast('Type the text in the box first'); add({ t: 'text', x, y: y - opts.size.value * 0.6, text: opts.text.value, size: +opts.size.value || 14, color: opts.color.value, font: 'Helvetica' }); return; }
    if (tool === 'note') { if (!opts.text.value.trim()) return toast('Type the note text first'); add({ t: 'note', x, y, w: 150, h: 70, text: opts.text.value }); return; }
    if (tool === 'image') {
      if (!pendingImg) return toast('Choose an image (or create a signature) first');
      const w = Math.min(vw * 0.4, 180), hh = w * pendingImg.height / pendingImg.width; add({ t: 'img', x: x - w / 2, y: y - hh / 2, w, h: hh, canvas: pendingImg }); return;
    }
    if (tool === 'draw') { const it = { t: 'draw', pts: [[x, y]], color: opts.color.value, lw: +opts.width.value || 2 }; items.get(page).push(it); history.push({ page, it }); drag = { mode: 'make', it }; return; }
    const it = { t: tool, x, y, w: 0, h: 0, color: tool === 'hl' ? HL_COLORS[opts.hl.value] : opts.color.value, lw: +opts.width.value || 1.5 };
    items.get(page).push(it); history.push({ page, it }); drag = { mode: 'make', it, start: [x, y] }; sel = null;
  });
  ov.addEventListener('pointermove', (e) => {
    if (!drag) return; const [x, y] = toView(e);
    if (drag.mode === 'move' && sel) { const dx = x - drag.last[0], dy = y - drag.last[1]; drag.last = [x, y]; if (sel.pts) sel.pts.forEach(p => { p[0] += dx; p[1] += dy; }); else { sel.x += dx; sel.y += dy; } }
    else if (drag.it.t === 'draw') drag.it.pts.push([x, y]);
    else { const [sx, sy] = drag.start; drag.it.x = Math.min(sx, x); drag.it.y = Math.min(sy, y); drag.it.w = Math.abs(x - sx); drag.it.h = Math.abs(y - sy); }
    repaint();
  });
  const up = () => {
    if (drag && drag.mode === 'make') {
      const it = drag.it, tiny = it.t === 'draw' ? it.pts.length < 2 : (it.w < 3 || it.h < 3);
      if (tiny) { const L = items.get(page), k = L.indexOf(it); if (k >= 0) L.splice(k, 1); history.pop(); }
      else { sel = it.t === 'draw' ? null : it; onChange(); }
    } else if (drag) onChange();
    drag = null; repaint();
  };
  ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
  const del = () => { if (!sel) return; const L = items.get(page), k = L.indexOf(sel); if (k >= 0) L.splice(k, 1); sel = null; repaint(); onChange(); };
  ov.addEventListener('keydown', (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); del(); } });
  ov.addEventListener('dblclick', (e) => { if (tool !== 'select') return; const [x, y] = toView(e), it = hit(x, y); if (it && (it.t === 'text' || it.t === 'note')) { const t = prompt('Edit text', it.text); if (t != null) { it.text = t; repaint(); onChange(); } } });
  const grow = (f) => { if (!sel) return; if (sel.t === 'text') sel.size = Math.max(4, sel.size * f); else if (sel.pts) { const b = bounds(sel); sel.pts.forEach(p => { p[0] = b.x + (p[0] - b.x) * f; p[1] = b.y + (p[1] - b.y) * f; }); } else { sel.w *= f; sel.h *= f; } repaint(); onChange(); };

  const setTool = (t) => { tool = t; Object.entries(toolBtns).forEach(([k, b]) => b.classList.toggle('primary', k === t)); ov.style.cursor = t === 'select' ? 'default' : 'crosshair'; };
  const bar = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, tools.map(t => { const b = button(TOOL_LABEL[t], () => setTool(t), 'sm'); toolBtns[t] = b; return b; }));
  const imgIn = h('input', { type: 'file', accept: 'image/*', onchange: async (e) => { const f = e.target.files[0]; if (!f) return; const im = await loadImage(f); pendingImg = imageToCanvasLocal(im); setTool('image'); toast('Click on the page to place the image'); } });
  const optRow = h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' } },
    tools.includes('text') || tools.includes('note') ? field('Text', opts.text) : null,
    tools.includes('text') ? field('Size', opts.size) : null,
    tools.some(t => ['text', 'draw', 'rect', 'ul', 'st'].includes(t)) ? field('Colour', opts.color) : null,
    tools.includes('hl') ? field('Highlight', opts.hl) : null,
    tools.some(t => ['draw', 'rect', 'ul', 'st'].includes(t)) ? field('Line', opts.width) : null,
    tools.includes('image') ? field('Image', imgIn) : null);
  const nav = h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
    button('◀', () => showPage(page - 1), 'sm'), pageIn, pageLabel, button('▶', () => showPage(page + 1), 'sm'),
    field('', opts.zoom), button('Delete selected', del, 'sm'), button('Bigger', () => grow(1.1), 'sm'), button('Smaller', () => grow(1 / 1.1), 'sm'),
    button('Undo', () => { const l = history.pop(); if (!l) return; const L = items.get(l.page), k = L.indexOf(l.it); if (k >= 0) L.splice(k, 1); if (sel === l.it) sel = null; if (l.page !== page) showPage(l.page); else repaint(); onChange(); }, 'sm'), info);
  pageIn.addEventListener('change', () => showPage(parseInt(pageIn.value, 10) || 1));
  opts.zoom.addEventListener('change', () => { zoomMode = opts.zoom.value; showPage(page); });
  const searchBox = !redactSearch ? null : (() => {
    const q = input({ placeholder: 'Text to find and black out (every page)' }); const cs = checkbox('Match case', false); const msg = h('span', { class: 'note' });
    const go = button('Find & mark all', null, 'sm');
    const run = async () => {
      if (!q.value.trim()) return; msg.textContent = 'Searching…'; let count = 0;
      for (let p = 1; p <= N; p++) {
        const pg = await js.getPage(p), vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent();
        for (const r of findRects(pdfjs, tc, vp, q.value.trim(), cs.checked)) { const it = { t: 'redact', x: r.x - 1, y: r.y - 1, w: r.w + 2, h: r.h + 2 }; items.get(p).push(it); history.push({ page: p, it }); count++; }
      }
      msg.textContent = count ? `Marked ${count} match${count === 1 ? '' : 'es'}. Review them on the pages, then export.` : 'No matches found. If the file is a scan, draw boxes by hand.'; repaint(); onChange();
    };
    go.addEventListener('click', busy(go, run, msg));
    return h('div', { style: { display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' } }, field('Search & redact', q), cs, go, msg);
  })();
  host.append(h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, bar, optRow, searchBox, nav, scroller));
  setTool(tool); await showPage(1);
  window.addEventListener('resize', onResize); function onResize() { if (zoomMode === 'fit') showPage(page); } onLeave(() => window.removeEventListener('resize', onResize));
  return {
    N, items, setTool, setImage(c) { pendingImg = c; setTool('image'); }, setText(t) { opts.text.value = t; }, showPage, refresh: () => showPage(page), js,
    count: () => [...items.values()].reduce((s, a) => s + a.length, 0),
    hasKind: (k) => [...items.values()].some(a => a.some(i => i.t === k)),
    get tool() { return tool; },
  };
}
function imageToCanvasLocal(img) { const c = mkCanvas(img.naturalWidth || img.width, img.naturalHeight || img.height); c.getContext('2d').drawImage(img, 0, 0); return c; }
function wrapLines(text, measureFn, maxW) {
  const res = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? line + ' ' + word : word;
      if (measureFn(t) <= maxW || !line) { if (measureFn(t) > maxW && !line) { let part = ''; for (const ch of word) { if (measureFn(part + ch) > maxW && part) { res.push(part); part = ''; } part += ch; } line = part; } else line = t; }
      else { res.push(line); line = word; }
    }
    res.push(line);
  }
  return res;
}

/** Burn overlay items (all but 'redact') into a pdf-lib doc. byPage: Map(pageNo -> items) */
async function applyOverlays(doc, byPage, { skip = [] } = {}) {
  const { StandardFonts, rgb, degrees, LineCapStyle } = await PL();
  const fonts = {}; const getFont = async (name) => fonts[name] ||= await doc.embedFont(StandardFonts[name] || StandardFonts.Helvetica);
  const pages = doc.getPages(); const imgCache = new Map();
  for (const [pno, list] of byPage) {
    const page = pages[pno - 1]; if (!page || !list.length) continue;
    const vm = viewMap(page), rot = degrees(vm.r);
    for (const it of list) {
      if (skip.includes(it.t)) continue;
      const rectArgs = () => { const [ux, uy] = vm.toUser(it.x, it.y + it.h); return { x: ux, y: uy, width: it.w, height: it.h, rotate: rot }; };
      if (it.t === 'text') {
        const font = await getFont(it.bold ? 'HelveticaBold' : 'Helvetica'); const lines = String(it.text).split('\n');
        lines.forEach((l, k) => { const [ux, uy] = vm.toUser(it.x, it.y + it.size + k * it.size * 1.2); page.drawText(safeText(font, l), { x: ux, y: uy, size: it.size, font, color: hex2rgb(it.color, rgb), rotate: rot }); });
      } else if (it.t === 'img') {
        let emb = imgCache.get(it.canvas); if (!emb) { const blob = await canvasToBlob(it.canvas, 'image/png'); emb = await doc.embedPng(new Uint8Array(await blob.arrayBuffer())); imgCache.set(it.canvas, emb); }
        page.drawImage(emb, rectArgs());
      } else if (it.t === 'hl') page.drawRectangle({ ...rectArgs(), color: hex2rgb(it.color, rgb), opacity: 0.4 });
      else if (it.t === 'white') page.drawRectangle({ ...rectArgs(), color: rgb(1, 1, 1) });
      else if (it.t === 'rect') page.drawRectangle({ ...rectArgs(), borderColor: hex2rgb(it.color, rgb), borderWidth: it.lw || 1.5 });
      else if (it.t === 'ul' || it.t === 'st') { const yy = it.t === 'ul' ? it.y + it.h : it.y + it.h / 2; const [x1, y1] = vm.toUser(it.x, yy), [x2, y2] = vm.toUser(it.x + it.w, yy); page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: Math.max(0.8, it.lw || 1.2), color: hex2rgb(it.color, rgb) }); }
      else if (it.t === 'draw') { for (let k = 1; k < it.pts.length; k++) { const [x1, y1] = vm.toUser(...it.pts[k - 1]), [x2, y2] = vm.toUser(...it.pts[k]); page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: it.lw, color: hex2rgb(it.color, rgb), lineCap: LineCapStyle.Round }); } }
      else if (it.t === 'note') {
        const font = await getFont('Helvetica'); page.drawRectangle({ ...rectArgs(), color: rgb(1, 0.95, 0.64), borderColor: rgb(0.79, 0.66, 0), borderWidth: 0.8 });
        wrapLines(safeText(font, it.text), (s) => font.widthOfTextAtSize(s, 10), it.w - 6).forEach((l, k) => { const [ux, uy] = vm.toUser(it.x + 3, it.y + 12 + k * 12); page.drawText(l, { x: ux, y: uy, size: 10, font, color: rgb(0.2, 0.2, 0.2), rotate: rot }); });
      }
    }
  }
}

/** Replace pages that carry redaction boxes with flattened images where the boxes are burned in. */
async function burnRedactions(doc, byPage, { dpi = 200, allPages = false, progress } = {}) {
  const bytes1 = await doc.save(); const js = await openJs(bytes1); const { PDFDocument } = await PL();
  const targets = [...byPage.keys()].filter(p => allPages || (byPage.get(p) || []).some(i => i.t === 'redact'));
  for (const pno of targets) {
    progress && progress(`Redacting page ${pno}…`);
    const pg = await js.getPage(pno), v1 = pg.getViewport({ scale: 1 }), sc = dpi / 72;
    const c = await renderPage(js, pno, sc), x = c.getContext('2d'); x.fillStyle = '#000';
    for (const it of (byPage.get(pno) || [])) if (it.t === 'redact') x.fillRect(it.x * sc, it.y * sc, it.w * sc, it.h * sc);
    const blob = await canvasToBlob(c, 'image/jpeg', 0.9); const img = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const np = doc.insertPage(pno - 1, [v1.width, v1.height]); np.drawImage(img, { x: 0, y: 0, width: v1.width, height: v1.height }); doc.removePage(pno);
    c.width = c.height = 1;
  }
  return targets.length;
}

/* =====================================================================
   Page-level tools
   ===================================================================== */
async function stripMetadata(doc) {
  const { PDFName } = await PL(); const ctx = doc.context;
  ctx.trailerInfo.Info = ctx.register(ctx.obj({}));
  for (const k of ['Metadata', 'PieceInfo']) doc.catalog.delete(PDFName.of(k));
  for (const p of doc.getPages()) for (const k of ['Metadata', 'PieceInfo']) p.node.delete(PDFName.of(k));
}
const fileBase = (pdf, suffix) => `${pdf.name}-${suffix}.pdf`;

/** Generic "organise pages" tool. mode: organizer | reorder | extract | delete | rotate | duplicate */
function organizerTool(root, mode) {
  const cfg = {
    organizer: { btn: 'Download organised PDF', suffix: 'organized', hint: 'Click pages to select them (shift-click for a range). Drag to reorder. Use the small buttons under each page to rotate, duplicate or delete.' },
    reorder: { btn: 'Download reordered PDF', suffix: 'reordered', hint: 'Drag pages into the order you want.' },
    extract: { btn: 'Extract selected pages', suffix: 'extracted', hint: 'Click the pages to keep, or type a range below.' },
    delete: { btn: 'Delete selected pages', suffix: 'trimmed', hint: 'Click the pages to remove, or type a range below.' },
    rotate: { btn: 'Download rotated PDF', suffix: 'rotated', hint: 'Select pages (or leave none selected to rotate all), then rotate.' },
    duplicate: { btn: 'Duplicate selected pages', suffix: 'duplicated', hint: 'Select the pages to copy.' },
  }[mode];
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const rangeIn = input({ placeholder: 'e.g. 1-3,5,8-' });
    const copies = num(1, { min: 1, max: 50, step: 1 }); const where = select([['after', 'Right after each original'], ['end', 'At the end of the document']], 'after');
    let g;
    const sync = () => { rangeIn.value = rangeText(g.selectedPages()); };
    g = pageGrid(pdf.bytes, pdf.n, { select: mode !== 'reorder', reorder: mode === 'organizer' || mode === 'reorder', tools: mode === 'organizer', onChange: sync });
    rangeIn.addEventListener('change', () => { try { err.textContent = ''; g.setSelection(parseRange(rangeIn.value, g.items.length)); } catch (e) { err.textContent = e.message; } });
    const selBar = mode === 'reorder' ? null : row(
      button('Select all', () => g.selectAll(true), 'sm'), button('None', () => g.selectAll(false), 'sm'), button('Invert', () => g.invert(), 'sm'),
      button('Odd', () => g.setSelection(g.items.map((_, i) => i + 1).filter(p => p % 2)), 'sm'), button('Even', () => g.setSelection(g.items.map((_, i) => i + 1).filter(p => p % 2 === 0)), 'sm'));
    const tools = [];
    if (mode === 'organizer') tools.push(row(button('Rotate selected ↺', () => g.rotate(-90), 'sm'), button('Rotate selected ↻', () => g.rotate(90), 'sm'), button('Duplicate selected', () => g.duplicateSelected(), 'sm'), button('Delete selected', () => g.removeSelected(), 'sm'), button('Reverse order', () => g.reverse(), 'sm')));
    if (mode === 'reorder') tools.push(row(button('Reverse order', () => g.reverse(), 'sm'), button('Reset', () => { g.items = Array.from({ length: pdf.n }, (_, i) => ({ i, rot: 0, sel: false })); }, 'sm')));
    if (mode === 'rotate') tools.push(row(button('↺ 90° left', () => g.rotate(-90, g.selected().length > 0), 'sm'), button('↻ 90° right', () => g.rotate(90, g.selected().length > 0), 'sm'), button('180°', () => g.rotate(180, g.selected().length > 0), 'sm'), button('Reset rotation', () => { g.items.forEach(x => x.rot = 0); g.render(); }, 'sm')));
    const run = act(cfg.btn, async () => {
      let items = g.items.map(x => ({ i: x.i, rot: x.rot, sel: x.sel }));
      if (mode === 'extract') { items = items.filter(x => x.sel); if (!items.length) throw new Error('Select at least one page to extract.'); }
      if (mode === 'delete') { const keep = items.filter(x => !x.sel); if (!keep.length) throw new Error('You cannot delete every page.'); if (keep.length === items.length) throw new Error('Select at least one page to delete.'); items = keep; }
      if (mode === 'duplicate') {
        const sel = items.filter(x => x.sel); if (!sel.length) throw new Error('Select at least one page to duplicate.');
        const c = Math.max(1, Math.min(50, parseInt(copies.value, 10) || 1)), o = [];
        items.forEach(x => { o.push(x); if (where.value === 'after' && x.sel) for (let k = 0; k < c; k++) o.push({ i: x.i, rot: x.rot }); });
        if (where.value === 'end') for (let k = 0; k < c; k++) sel.forEach(x => o.push({ i: x.i, rot: x.rot })); items = o;
      }
      if (mode === 'rotate' && !items.some(x => x.rot)) throw new Error('Rotate at least one page first.');
      const doc = await buildFromItems(pdf.doc, items); const blob = await saveDoc(doc);
      res.show(blob, fileBase(pdf, cfg.suffix), `${items.length} page${items.length === 1 ? '' : 's'} in the new file.`, pdf.file.size);
    }, err);
    body.append(note(cfg.hint + ` This file has ${pdf.n} page${pdf.n === 1 ? '' : 's'}.`), selBar, ...tools,
      (mode === 'extract' || mode === 'delete') ? field('Page range', rangeIn, 'Selecting pages above fills this in; typing here selects them.') : null,
      mode === 'duplicate' ? row(field('Copies of each', copies), field('Place copies', where)) : null,
      g.el, actions(run), res.host);
  });
}

function reverseTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea();
    const run = act('Reverse and download', async () => {
      const items = Array.from({ length: pdf.n }, (_, i) => ({ i: pdf.n - 1 - i, rot: 0 }));
      res.show(await saveDoc(await buildFromItems(pdf.doc, items)), fileBase(pdf, 'reversed'), `Pages 1–${pdf.n} are now ${pdf.n}–1.`, pdf.file.size);
    }, err);
    body.append(note(`${pdf.n} page${pdf.n === 1 ? '' : 's'} will be put in the opposite order.`), actions(run), res.host);
  });
}

function oddEvenTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const which = select([['odd', 'Odd pages (1, 3, 5…)'], ['even', 'Even pages (2, 4, 6…)']], 'odd');
    const rev = checkbox('Reverse the order (handy for duplex scans where the back sides came out backwards)', false);
    const info = h('p', { class: 'note' }, `${Math.ceil(pdf.n / 2)} odd pages, ${Math.floor(pdf.n / 2)} even pages.`);
    const run = act('Extract and download', async () => {
      let idx = Array.from({ length: pdf.n }, (_, i) => i).filter(i => which.value === 'odd' ? i % 2 === 0 : i % 2 === 1);
      if (!idx.length) throw new Error('This document has no ' + which.value + ' pages.'); if (rev.checked) idx.reverse();
      res.show(await saveDoc(await buildFromItems(pdf.doc, idx.map(i => ({ i, rot: 0 })))), fileBase(pdf, which.value + '-pages'), `${idx.length} pages extracted.`);
    }, err);
    body.append(info, row(field('Pages', which), rev), actions(run), res.host);
  });
}

async function zipBlob(files) { const JSZip = await lib.jszip(); const z = new JSZip(); files.forEach(f => z.file(f.name, f.data)); return z.generateAsync({ type: 'blob' }); }

function splitTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const mode = select([['ranges', 'By ranges (each comma part becomes a file)'], ['each', 'Every page as its own file'], ['every', 'Every N pages']], 'ranges');
    const rangeIn = input({ value: pdf.n > 1 ? `1-${Math.ceil(pdf.n / 2)}, ${Math.ceil(pdf.n / 2) + 1}-${pdf.n}` : '1', placeholder: 'e.g. 1-3, 4-6, 7-' });
    const everyN = num(Math.min(5, pdf.n), { min: 1, max: pdf.n, step: 1 });
    const res = h('div'); const rf = field('Ranges', rangeIn, 'Example: 1-3, 4, 5-  creates three files'), nf = field('N', everyN);
    const show = () => { rf.classList.toggle('hidden', mode.value !== 'ranges'); nf.classList.toggle('hidden', mode.value !== 'every'); }; mode.addEventListener('change', show); show();
    const run = act('Split', async () => {
      let groups = [];
      if (mode.value === 'each') groups = Array.from({ length: pdf.n }, (_, i) => [i + 1]);
      else if (mode.value === 'every') { const k = Math.max(1, parseInt(everyN.value, 10) || 1); for (let s = 1; s <= pdf.n; s += k) groups.push(Array.from({ length: Math.min(k, pdf.n - s + 1) }, (_, i) => s + i)); }
      else groups = rangeIn.value.split(/[,;]+/).map(x => x.trim()).filter(Boolean).map(x => parseRange(x, pdf.n));
      if (!groups.length) throw new Error('Enter at least one range.');
      const files = []; const pad = String(groups.length).length;
      for (let k = 0; k < groups.length; k++) {
        const d = await buildFromItems(pdf.doc, groups[k].map(p => ({ i: p - 1, rot: 0 })));
        const label = groups[k].length === 1 ? 'page-' + groups[k][0] : 'pages-' + groups[k][0] + '-' + groups[k][groups[k].length - 1];
        files.push({ name: `${pdf.name}-${String(k + 1).padStart(pad, '0')}-${label}.pdf`, data: await d.save(), pages: groups[k].length });
      }
      const list = h('div', { class: 'files' }, files.map(f => h('div', {}, h('span', {}, f.name), h('span', { style: { display: 'flex', gap: '10px', alignItems: 'center' } }, h('span', { class: 'note' }, `${f.pages}p · ${fmtBytes(f.data.length)}`), button('Download', () => dl(f.data, f.name), 'sm')))));
      clear(res).append(panel(note(`Created ${files.length} file${files.length === 1 ? '' : 's'}.`), list, h('div', { style: { marginTop: '12px' } }, actions(files.length > 1 ? button('Download all as ZIP', async () => download(await zipBlob(files), pdf.name + '-split.zip'), 'primary') : null))));
    }, err);
    body.append(note(`${pdf.n} pages.`), row(field('Split mode', mode), rf, nf), actions(run), res);
  });
}

function mergeTool(root) {
  const files = []; const list = h('div'); const err = errorBox(); const res = resultArea();
  const mergeBtn = act('Merge PDFs', async () => {
    if (files.length < 2) throw new Error('Add at least two PDFs.');
    const out = await newDoc(); let total = 0;
    for (const f of files) {
      const pages = parseRange(f.rangeIn.value, f.n).map(p => p - 1);
      (await out.copyPages(f.doc, pages)).forEach(p => out.addPage(p)); total += pages.length;
    }
    res.show(await saveDoc(out), 'merged.pdf', `${files.length} files, ${total} pages.`);
  }, err);
  const redraw = () => {
    clear(list);
    files.forEach((f, i) => list.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', padding: '8px 10px', background: 'var(--surface-2)', borderRadius: '8px', marginBottom: '6px', flexWrap: 'wrap' } },
      h('b', {}, (i + 1) + '.'), h('span', { style: { flex: '1', minWidth: '140px', wordBreak: 'break-all' } }, f.file.name), h('span', { class: 'note' }, `${f.n} pages · ${fmtBytes(f.file.size)}`),
      h('span', { style: { width: '140px' } }, f.rangeIn),
      button('↑', () => { if (i > 0) { [files[i - 1], files[i]] = [files[i], files[i - 1]]; redraw(); } }, 'sm'),
      button('↓', () => { if (i < files.length - 1) { [files[i + 1], files[i]] = [files[i], files[i + 1]]; redraw(); } }, 'sm'),
      button('✕', () => { files.splice(i, 1); redraw(); }, 'sm'))));
    mergeBtn.disabled = files.length < 2;
  };
  const drop = fileDrop({ accept: PDF_ACCEPT, multiple: true, label: 'Drop PDFs here or click to add', onFiles: async (fs) => {
    err.textContent = '';
    for (const file of fs) {
      try { const bytes = await readBytes(file); const doc = await loadDoc(bytes); files.push({ file, doc, n: doc.getPageCount(), rangeIn: input({ placeholder: 'all pages' }) }); }
      catch (e) { err.textContent += file.name + ': ' + e.message + '\n'; }
    }
    redraw();
  } });
  root.append(drop, note('Add as many PDFs as you like and put them in order. Optionally type a page range per file (e.g. 1-3,7) to take only those pages.'), err, list, actions(mergeBtn, button('Clear', () => { files.length = 0; clear(res.host); redraw(); })), res.host);
  redraw();
}

function compressTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const prog = progressNote();
    const mode = select([['lossless', 'Lossless: re-save and optimise structure (text stays text)'], ['images', 'Strong: re-render every page as a JPEG image (text becomes an image)']], 'lossless');
    const dpi = select([['72', '72 dpi (smallest, screen)'], ['100', '100 dpi'], ['144', '144 dpi (good for reading)'], ['200', '200 dpi (print quality)']], '144');
    const q = range(30, 95, 60, 1); const gray = checkbox('Convert to grayscale', false); const meta = checkbox('Remove metadata', false);
    const strong = row(field('Resolution', dpi), field('JPEG quality', q), gray);
    const show = () => strong.classList.toggle('hidden', mode.value !== 'images'); mode.addEventListener('change', show); show();
    const warn = note('Strong mode rasterises pages: text is no longer selectable or searchable and links are lost. Use it for scans and photo-heavy files. Lossless mode keeps everything intact but usually saves little.');
    const run = act('Compress', async () => {
      let blob;
      if (mode.value === 'lossless') {
        const doc = await loadDoc(pdf.bytes); if (meta.checked) await stripMetadata(doc);
        blob = await saveDoc(doc, { useObjectStreams: true });
      } else {
        const js = await openJs(pdf.bytes); const out = await newDoc(); const sc = (+dpi.value) / 72;
        for (let p = 1; p <= js.numPages; p++) {
          prog.set(`Rendering page ${p} of ${js.numPages}…`);
          const pg = await js.getPage(p), v1 = pg.getViewport({ scale: 1 }), c = await renderPage(js, p, sc);
          if (gray.checked) { const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), px = d.data; for (let i = 0; i < px.length; i += 4) { const l = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114; px[i] = px[i + 1] = px[i + 2] = l; } x.putImageData(d, 0, 0); }
          const jb = await canvasToBlob(c, 'image/jpeg', q.value / 100); const img = await out.embedJpg(new Uint8Array(await jb.arrayBuffer()));
          out.addPage([v1.width, v1.height]).drawImage(img, { x: 0, y: 0, width: v1.width, height: v1.height }); c.width = c.height = 1;
        }
        prog.set(''); blob = await saveDoc(out, { useObjectStreams: true });
      }
      const saved = pdf.file.size - blob.size;
      res.show(blob, fileBase(pdf, 'compressed'), saved > 0 ? `Saved ${fmtBytes(saved)} (${Math.round(saved / pdf.file.size * 100)}% smaller).` : 'The result is not smaller than the original. Try Strong mode, a lower resolution or a lower quality.', pdf.file.size);
    }, err);
    body.append(row(field('Mode', mode), meta), strong, warn, actions(run), prog.el, res.host);
  }, { needDoc: false });
}

/* ---------- N-up, booklet, resize, margins: draw source pages onto new pages ---------- */
/** Draw an embedded page (with source rotation r, embedded natural size ew×eh) so its visual footprint fills the cell (cx,cy,cw,ch) (bottom-left origin). */
function placeEmbedded(page, emb, r, ew, eh, cx, cy, cw, ch, { mode = 'fit', degrees } = {}) {
  const sw = r % 180 !== 0, vw = sw ? eh : ew, vh = sw ? ew : eh;
  const kx = cw / vw, ky = ch / vh, k = mode === 'stretch' ? null : mode === 'fill' ? Math.max(kx, ky) : Math.min(kx, ky);
  const sx = k ?? kx, sy = k ?? ky, dw = vw * sx, dh = vh * sy, bx = cx + (cw - dw) / 2, by = cy + (ch - dh) / 2;
  // anchor so that local origin maps onto the right corner after rotating by -r
  const ax = r === 0 ? bx : r === 90 ? bx : r === 180 ? bx + dw : bx + dw, ay = r === 0 ? by : r === 90 ? by + dh : r === 180 ? by + dh : by;
  page.drawPage(emb, { x: ax, y: ay, xScale: sw ? sy : sx, yScale: sw ? sx : sy, rotate: degrees(-r) });
}
async function embedAll(out, srcDoc, indices) {
  const pages = srcDoc.getPages(); const boxes = indices.map(i => { const b = pages[i].getCropBox(); return { left: b.x, bottom: b.y, right: b.x + b.width, top: b.y + b.height }; });
  const embs = await out.embedPages(indices.map(i => pages[i]), boxes);
  return embs.map((e, k) => ({ e, r: normAngle(pages[indices[k]].getRotation().angle), w: boxes[k].right - boxes[k].left, h: boxes[k].top - boxes[k].bottom }));
}

function nupTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const L = await PL();
    const per = select([['2', '2 per sheet'], ['4', '4 per sheet'], ['6', '6 per sheet'], ['9', '9 per sheet'], ['16', '16 per sheet']], '4');
    const sheet = select(paperChoices(['A4', 'Letter', 'A3', 'Legal']), 'A4'); const orient = select([['auto', 'Automatic'], ['portrait', 'Portrait'], ['landscape', 'Landscape']], 'auto');
    const margin = num(8, { min: 0, max: 50 }), gap = num(4, { min: 0, max: 40 }); const border = checkbox('Draw a thin border around each page', true);
    const order = select([['rows', 'Left to right, then down'], ['cols', 'Top to bottom, then across']], 'rows');
    const run = act('Create N-up PDF', async () => {
      const n = +per.value; const land = orient.value === 'auto' ? (n === 2 || n === 6) : orient.value === 'landscape';
      const [pw, ph] = PAPERS[sheet.value]; const SW = land ? ph : pw, SH = land ? pw : ph;
      const grid = { 2: land ? [2, 1] : [1, 2], 4: [2, 2], 6: land ? [3, 2] : [2, 3], 9: [3, 3], 16: [4, 4] }[n]; const [gc, gr] = grid;
      const out = await newDoc(); const embs = await embedAll(out, pdf.doc, Array.from({ length: pdf.n }, (_, i) => i));
      const m = (+margin.value || 0) * MM, g = (+gap.value || 0) * MM, cw = (SW - 2 * m - g * (gc - 1)) / gc, ch = (SH - 2 * m - g * (gr - 1)) / gr;
      for (let s = 0; s < embs.length; s += n) {
        const pg = out.addPage([SW, SH]);
        for (let k = 0; k < n && s + k < embs.length; k++) {
          const col = order.value === 'rows' ? k % gc : Math.floor(k / gr), rw = order.value === 'rows' ? Math.floor(k / gc) : k % gr;
          const cx = m + col * (cw + g), cy = SH - m - (rw + 1) * ch - rw * g; const em = embs[s + k];
          placeEmbedded(pg, em.e, em.r, em.w, em.h, cx, cy, cw, ch, { degrees: L.degrees });
          if (border.checked) pg.drawRectangle({ x: cx, y: cy, width: cw, height: ch, borderColor: L.rgb(0.6, 0.6, 0.6), borderWidth: 0.4 });
        }
      }
      res.show(await saveDoc(out), fileBase(pdf, n + 'up'), `${pdf.n} pages on ${Math.ceil(pdf.n / n)} sheets.`);
    }, err);
    body.append(row(field('Pages per sheet', per), field('Sheet size', sheet), field('Orientation', orient), field('Order', order)), row(field('Outer margin (mm)', margin), field('Gap (mm)', gap), border), actions(run), res.host);
  });
}

function bookletTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const L = await PL();
    const sheet = select([['auto', 'Two pages wide (match the document)'], ['A4', 'A4 landscape'], ['Letter', 'Letter landscape'], ['A3', 'A3 landscape']], 'auto');
    const bind = select([['ltr', 'Left binding (most languages)'], ['rtl', 'Right binding (e.g. Arabic, Hebrew, Japanese vertical)']], 'ltr');
    const run = act('Create booklet', async () => {
      const out = await newDoc(); const embs = await embedAll(out, pdf.doc, Array.from({ length: pdf.n }, (_, i) => i));
      const first = embs[0], vw0 = first.r % 180 ? first.h : first.w, vh0 = first.r % 180 ? first.w : first.h;
      const SW = sheet.value === 'auto' ? vw0 * 2 : Math.max(...PAPERS[sheet.value]), SH = sheet.value === 'auto' ? vh0 : Math.min(...PAPERS[sheet.value]);
      const N = Math.ceil(pdf.n / 4) * 4, put = (pg, idx, half) => { if (idx >= embs.length) return; const em = embs[idx]; placeEmbedded(pg, em.e, em.r, em.w, em.h, half * SW / 2, 0, SW / 2, SH, { degrees: L.degrees }); };
      for (let k = 0; k < N / 4; k++) {
        const ltr = bind.value === 'ltr';
        const f = out.addPage([SW, SH]); put(f, N - 1 - 2 * k, ltr ? 0 : 1); put(f, 2 * k, ltr ? 1 : 0);
        const b = out.addPage([SW, SH]); put(b, 2 * k + 1, ltr ? 0 : 1); put(b, N - 2 - 2 * k, ltr ? 1 : 0);
        for (const pg of [f, b]) pg.drawLine({ start: { x: SW / 2, y: 0 }, end: { x: SW / 2, y: 8 }, thickness: 0.3, color: L.rgb(0.6, 0.6, 0.6) });
      }
      res.show(await saveDoc(out), fileBase(pdf, 'booklet'), `${N / 2} sheet sides (${N / 4} sheets). Print double-sided, flip on the short edge, fold in half. ${N - pdf.n ? (N - pdf.n) + ' blank page(s) were added to fill the last sheet.' : ''}`);
    }, err);
    body.append(row(field('Sheet', sheet), field('Binding', bind)), note('Pages are imposed so that, printed double-sided and folded, they read in order. Sheet sides come out as front, back, front, back.'), actions(run), res.host);
  });
}

function resizeTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const L = await PL();
    const size = select([...paperChoices(['A3', 'A4', 'A5', 'A6', 'Letter', 'Legal', 'Tabloid']), ['custom', 'Custom (mm)']], 'A4');
    const cw = num(210, { min: 20 }), chh = num(297, { min: 20 }); const orient = select([['match', 'Match each page'], ['portrait', 'Portrait'], ['landscape', 'Landscape']], 'match');
    const fit = select([['fit', 'Fit inside (keep proportions)'], ['fill', 'Fill the page (may crop edges)'], ['stretch', 'Stretch to fit']], 'fit');
    const cust = row(field('Width (mm)', cw), field('Height (mm)', chh)); const showC = () => cust.classList.toggle('hidden', size.value !== 'custom'); size.addEventListener('change', showC); showC();
    const run = act('Resize pages', async () => {
      const [bw, bh] = size.value === 'custom' ? [(+cw.value || 210) * MM, (+chh.value || 297) * MM] : PAPERS[size.value];
      const out = await newDoc(); const embs = await embedAll(out, pdf.doc, Array.from({ length: pdf.n }, (_, i) => i));
      embs.forEach(em => {
        const vw = em.r % 180 ? em.h : em.w, vh = em.r % 180 ? em.w : em.h;
        const land = orient.value === 'match' ? vw > vh : orient.value === 'landscape'; const W = land ? Math.max(bw, bh) : Math.min(bw, bh), H = land ? Math.min(bw, bh) : Math.max(bw, bh);
        const pg = out.addPage([W, H]); placeEmbedded(pg, em.e, em.r, em.w, em.h, 0, 0, W, H, { mode: fit.value, degrees: L.degrees });
      });
      res.show(await saveDoc(out), fileBase(pdf, size.value === 'custom' ? 'resized' : size.value), `${pdf.n} pages resized.`, pdf.file.size);
    }, err);
    body.append(row(field('New size', size), field('Orientation', orient), field('Scaling', fit)), cust, actions(run), res.host);
  });
}

function marginsTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const L = await PL();
    const top = num(10, { min: 0 }), bottom = num(10, { min: 0 }), left = num(25, { min: 0 }), right = num(10, { min: 0 });
    const unit = select([['mm', 'mm'], ['in', 'inches'], ['pt', 'points']], 'mm'); const keep = checkbox('Keep the original page size (shrink the content instead of growing the page)', false); const mirror = checkbox('Mirror left/right on even pages (for double-sided binding)', false);
    const run = act('Add margins', async () => {
      const u = unit.value === 'mm' ? MM : unit.value === 'in' ? 72 : 1; const [t, b, l, r] = [top, bottom, left, right].map(x => (+x.value || 0) * u);
      const out = await newDoc(); const embs = await embedAll(out, pdf.doc, Array.from({ length: pdf.n }, (_, i) => i));
      embs.forEach((em, k) => {
        const vw = em.r % 180 ? em.h : em.w, vh = em.r % 180 ? em.w : em.h; const swap = mirror.checked && k % 2 === 1, ml = swap ? r : l, mr = swap ? l : r;
        const W = keep.checked ? vw : vw + ml + mr, H = keep.checked ? vh : vh + t + b; const pg = out.addPage([W, H]);
        placeEmbedded(pg, em.e, em.r, em.w, em.h, ml, b, W - ml - mr, H - t - b, { degrees: L.degrees });
      });
      res.show(await saveDoc(out), fileBase(pdf, 'margins'), `Margins added to ${pdf.n} pages.`, pdf.file.size);
    }, err);
    body.append(row(field('Top', top), field('Bottom', bottom), field('Left (binding side)', left), field('Right', right), field('Unit', unit)), keep, mirror, actions(run), res.host);
  });
}

function interleaveTool(root) {
  const A = { f: null }, B = { f: null }; const err = errorBox(); const res = resultArea();
  const mk = (title, slot) => { const info = h('p', { class: 'note' }, 'No file yet'); return { info, el: h('div', {}, h('b', {}, title), fileDrop({ accept: PDF_ACCEPT, label: 'Drop the PDF here', onFiles: async ([file]) => { try { err.textContent = ''; const doc = await loadDoc(await readBytes(file)); slot.f = { file, doc, n: doc.getPageCount() }; info.textContent = `${file.name} · ${slot.f.n} pages`; } catch (e) { err.textContent = e.message; } } }), info) }; };
  const a = mk('1. Front sides (odd pages)', A), b = mk('2. Back sides (even pages)', B);
  const rev = checkbox('Back sides are in reverse order (typical when you flip the stack and scan again)', true);
  const run = act('Interleave', async () => {
    if (!A.f || !B.f) throw new Error('Add both PDFs first.');
    const out = await newDoc(); const ca = await out.copyPages(A.f.doc, A.f.doc.getPageIndices()); let cb = await out.copyPages(B.f.doc, B.f.doc.getPageIndices()); if (rev.checked) cb = cb.reverse();
    const m = Math.max(ca.length, cb.length); for (let i = 0; i < m; i++) { if (ca[i]) out.addPage(ca[i]); if (cb[i]) out.addPage(cb[i]); }
    res.show(await saveDoc(out), 'merged-scan.pdf', `${out.getPageCount()} pages` + (ca.length !== cb.length ? ` (the two files had different page counts: ${ca.length} and ${cb.length})` : '') + '.');
  }, err);
  root.append(cols(a.el, b.el), rev, err, actions(run), res.host);
}

/* ---------- crop ---------- */
function cropTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const L = await PL(); const js = await openJs(pdf.bytes);
    const unit = select([['mm', 'mm'], ['pt', 'points'], ['in', 'inches']], 'mm'); const T = num(0, { min: 0 }), B = num(0, { min: 0 }), Lf = num(0, { min: 0 }), R = num(0, { min: 0 });
    const same = checkbox('Same crop for every page (uses the smallest detected margins)', true); const pad = num(3, { min: 0, max: 30 }); const prog = progressNote();
    let auto = null; // per page margins in pt (view orientation)
    const prevCv = mkCanvas(10, 10); const pno = num(1, { min: 1, max: pdf.n, step: 1 }); let prevScale = 1;
    const u = () => unit.value === 'mm' ? MM : unit.value === 'in' ? 72 : 1;
    const marg = (pageNo) => auto && !same.checked ? auto[pageNo - 1] : [T, R, B, Lf].map(x => (+x.value || 0) * u());
    const drawPrev = async () => {
      const p = Math.min(pdf.n, Math.max(1, parseInt(pno.value, 10) || 1)); const c = await renderPage(js, p, 0.9); prevScale = 0.9; prevCv.width = c.width; prevCv.height = c.height;
      const x = prevCv.getContext('2d'); x.drawImage(c, 0, 0); const [t, r, b, l] = marg(p).map(v => v * prevScale);
      x.fillStyle = 'rgba(37,99,235,.18)'; x.fillRect(0, 0, c.width, t); x.fillRect(0, c.height - b, c.width, b); x.fillRect(0, t, l, c.height - t - b); x.fillRect(c.width - r, t, r, c.height - t - b);
      x.strokeStyle = '#2563eb'; x.lineWidth = 1.5; x.strokeRect(l, t, c.width - l - r, c.height - t - b);
    };
    for (const c of [T, B, Lf, R, unit, same, pno]) { c.addEventListener('input', drawPrev); c.addEventListener('change', drawPrev); }
    const detect = act('Detect white space automatically', async () => {
      const m = []; const thr = 245;
      for (let p = 1; p <= pdf.n; p++) {
        prog.set(`Analysing page ${p} of ${pdf.n}…`); const c = await renderPage(js, p, 0.8), x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height).data;
        let x0 = c.width, x1 = -1, y0 = c.height, y1 = -1;
        for (let y = 0; y < c.height; y++) for (let xx = 0; xx < c.width; xx++) { const i = (y * c.width + xx) * 4; if (d[i + 3] > 0 && (d[i] < thr || d[i + 1] < thr || d[i + 2] < thr)) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
        const pd = (+pad.value || 0); if (x1 < 0) m.push([0, 0, 0, 0]); else m.push([Math.max(0, y0 / 0.8 - pd), Math.max(0, (c.width - 1 - x1) / 0.8 - pd), Math.max(0, (c.height - 1 - y1) / 0.8 - pd), Math.max(0, x0 / 0.8 - pd)]);
      }
      prog.set(''); auto = m;
      if (same.checked) { const mm = [0, 1, 2, 3].map(k => Math.min(...m.filter(a => a.some(v => v > 0)).map(a => a[k]).concat([1e9]))).map(v => v === 1e9 ? 0 : v); [T, R, B, Lf].forEach((c, k) => c.value = +(mm[k] / u()).toFixed(2)); }
      await drawPrev();
    }, err, '');
    const run = act('Crop and download', async () => {
      const doc = await loadDoc(pdf.bytes);
      doc.getPages().forEach((page, k) => {
        const vm = viewMap(page); const [t, r, b, l] = marg(k + 1);
        if (t + r + b + l <= 0) return; if (vm.vw - l - r < 10 || vm.vh - t - b < 10) throw new Error('The margins are larger than page ' + (k + 1) + '.');
        const [x1, y1] = vm.toUser(l, t), [x2, y2] = vm.toUser(vm.vw - r, vm.vh - b); const x = Math.min(x1, x2), y = Math.min(y1, y2), w = Math.abs(x2 - x1), hh = Math.abs(y2 - y1);
        page.setCropBox(x, y, w, hh); page.setMediaBox(x, y, w, hh);
      });
      res.show(await saveDoc(doc), fileBase(pdf, 'cropped'), 'Pages cropped.', pdf.file.size);
    }, err);
    body.append(row(field('Top', T), field('Right', R), field('Bottom', B), field('Left', Lf), field('Unit', unit)), row(same, field('Detection padding (pt)', pad)), actions(detect, run), prog.el, row(field('Preview page', pno)), h('div', { class: 'preview' }, prevCv), res.host);
    drawPrev();
  });
}

/* =====================================================================
   Editor family: editor / studio / annotate / sign / redact
   ===================================================================== */
async function formPanel(doc) {
  const L = await PL(); const form = doc.getForm(); const fields = form.getFields(); if (!fields.length) return null;
  const ctrls = [];
  for (const f of fields) {
    const name = f.getName(); let c = null, kind = null;
    try {
      if (f instanceof L.PDFTextField) { kind = 'text'; c = input({ value: f.getText() || '' }); }
      else if (f instanceof L.PDFCheckBox) { kind = 'check'; c = checkbox(name, f.isChecked()); }
      else if (f instanceof L.PDFDropdown) { kind = 'drop'; c = select(['', ...f.getOptions()], (f.getSelected()[0]) || ''); }
      else if (f instanceof L.PDFRadioGroup) { kind = 'radio'; c = select(['', ...f.getOptions()], f.getSelected() || ''); }
      else if (f instanceof L.PDFOptionList) { kind = 'list'; c = select(['', ...f.getOptions()], (f.getSelected()[0]) || ''); }
    } catch { c = null; }
    if (c) ctrls.push({ name, kind, c });
  }
  if (!ctrls.length) return null;
  const el = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: '10px' } }, ctrls.map(x => x.kind === 'check' ? x.c : field(x.name, x.c)));
  return { el, count: ctrls.length, apply(d2) {
    const fm = d2.getForm();
    for (const { name, kind, c } of ctrls) {
      try {
        if (kind === 'text') fm.getTextField(name).setText(c.value);
        else if (kind === 'check') { const cb = fm.getCheckBox(name); c.checked ? cb.check() : cb.uncheck(); }
        else if (kind === 'drop') { if (c.value) fm.getDropdown(name).select(c.value); }
        else if (kind === 'radio') { if (c.value) fm.getRadioGroup(name).select(c.value); }
        else if (kind === 'list') { if (c.value) fm.getOptionList(name).select(c.value); }
      } catch (e) { console.warn('form field', name, e); }
    }
  } };
}

function editorTool(root, mode) {
  const TOOLSETS = {
    editor: ['select', 'text', 'image', 'white', 'hl', 'rect', 'draw', 'redact'],
    studio: ['select', 'text', 'image', 'white', 'hl', 'ul', 'st', 'rect', 'draw', 'note', 'redact'],
    annotate: ['select', 'text', 'hl', 'ul', 'st', 'draw', 'rect', 'note'],
    sign: ['select', 'image', 'text'],
    redact: ['select', 'redact'],
  };
  const fileLabel = { redact: '-redacted', sign: '-signed', annotate: '-annotated', editor: '-edited', studio: '-studio' }[mode];
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const prog = progressNote(); let ed, grid = null, form = null;
    const stage = h('div'); const gridHost = h('div'); const formHost = h('div'); const infoHost = h('div');
    const tabs = [['Page', stage]]; if (mode === 'editor' || mode === 'studio') tabs.push(['Pages', gridHost]);
    const dpi = select([['150', '150 dpi'], ['200', '200 dpi'], ['300', '300 dpi']], '200'); const rasterAll = checkbox('Convert every page to an image (maximum safety)', false); const strip = checkbox('Remove document metadata', mode === 'redact');
    const title = input({ placeholder: 'Title' }), author = input({ placeholder: 'Author' }), flat = checkbox('Flatten form fields', false), numbers = checkbox('Add page numbers (bottom centre)', false);
    // Page organiser is built lazily the first time its tab is opened
    let gridBuilt = false; const buildGrid = () => { if (gridBuilt) return; gridBuilt = true; grid = pageGrid(pdf.bytes, pdf.n, { select: true, reorder: true, tools: true }); clear(gridHost).append(note('Reorder, rotate, duplicate or delete pages here. Changes apply when you export.'), grid.el); };
    // signature maker for sign mode
    const tabBar = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } });
    const showTab = (name) => { tabs.forEach(([n, el]) => el.classList.toggle('hidden', n !== name)); [...tabBar.children].forEach(b => b.classList.toggle('primary', b.textContent === name)); if (name === 'Pages') buildGrid(); };
    const tabHolder = h('div');
    const exportBtn = act(mode === 'redact' ? 'Burn in redactions and download' : 'Export PDF', async () => {
      const doc = await loadDoc(pdf.bytes);
      if (form) form.apply(doc); if (flat.checked) { try { doc.getForm().flatten(); } catch { try { doc.getForm().flatten({ updateFieldAppearances: false }); } catch {} } }
      await applyOverlays(doc, ed.items);
      let burned = 0;
      if (ed.hasKind('redact') || (mode === 'redact' && rasterAll.checked)) burned = await burnRedactions(doc, ed.items, { dpi: +dpi.value, allPages: rasterAll.checked, progress: prog.set });
      else if (mode === 'redact') throw new Error('Mark something to redact first: search for text or draw boxes on the page.');
      prog.set('');
      let outDoc = doc;
      if (grid && grid.items.length) outDoc = await buildFromItems(doc, grid.items);
      if (numbers.checked) { const { StandardFonts, rgb } = await PL(); const f = await outDoc.embedFont(StandardFonts.Helvetica); outDoc.getPages().forEach((pg, k) => { const vm = viewMap(pg), t = String(k + 1), w = f.widthOfTextAtSize(t, 10), [ux, uy] = vm.toUser((vm.vw - w) / 2, vm.vh - 18); pg.drawText(t, { x: ux, y: uy, size: 10, font: f, color: rgb(0.2, 0.2, 0.2) }); }); }
      if (strip.checked) await stripMetadata(outDoc);
      if (title.value) outDoc.setTitle(title.value); if (author.value) outDoc.setAuthor(author.value);
      const blob = await saveDoc(outDoc, { useObjectStreams: true });
      res.show(blob, `${pdf.name}${fileLabel}.pdf`, mode === 'redact' ? `${burned} page${burned === 1 ? '' : 's'} were converted to images with the black boxes burned in, so the covered text no longer exists in the file.` : 'Your changes are baked into the new PDF.', pdf.file.size);
    }, err);
    const redrawTabs = () => { clear(tabBar).append(...tabs.map(([n]) => button(n, () => showTab(n), 'sm'))); tabs.forEach(([n, el]) => tabHolder.append(el)); hideBar(); showTab('Page'); };
    body.append(tabBar, tabHolder);
    const hideBar = () => tabBar.classList.toggle('hidden', tabs.length < 2);
    // build editor
    const edOpts = { tools: TOOLSETS[mode], tool: mode === 'redact' ? 'redact' : mode === 'sign' ? 'select' : mode === 'annotate' ? 'hl' : 'text', redactSearch: mode === 'redact' || mode === 'editor' || mode === 'studio' };
    if (mode === 'sign') {
      const dateBtn = button('Place today’s date as text', () => { ed.setText(fmtDate(new Date(), 'short')); ed.setTool('text'); toast('Click on the page to place the date'); }, 'sm');
      stage.append(h('details', { open: true }, h('summary', { style: { cursor: 'pointer', fontWeight: '600', margin: '4px 0 10px' } }, 'Create your signature'), signatureMaker((c) => ed.setImage(c)), h('div', { style: { margin: '10px 0' } }, dateBtn)), note('After creating it, click on the page to place it, then drag to move it. “Bigger”/“Smaller” resize the selected item. Use the Text tool for a printed name or date.'));
    }
    if (mode === 'redact') stage.append(note('Search finds text and marks every match; you can also draw boxes by hand with the Redact tool. When you export, marked pages are rendered to images with solid black boxes, so the hidden text is truly gone (not just covered). Matches are placed from the text layer, so check each box.'));
    if (mode === 'editor' || mode === 'studio') stage.append(note('Pick a tool, then click or drag on the page. Redact boxes are burned in permanently on export (those pages become images).'));
    const edHost = h('div'); stage.append(edHost);
    ed = await overlayEditor(edHost, pdf.bytes, { ...edOpts, onChange: () => {} });
    if (mode === 'editor' || mode === 'studio') { form = await formPanel(pdf.doc); if (form) { tabs.push(['Form fields', formHost]); formHost.append(note(`${form.count} fillable field${form.count === 1 ? '' : 's'} found. Fill them in here.`), form.el); } }
    if (mode === 'studio') { tabs.push(['Document', infoHost]); infoHost.append(row(field('Title', title), field('Author', author)), row(flat, numbers, strip)); }
    redrawTabs();
    const exportOpts = mode === 'redact' ? row(field('Resolution of redacted pages', dpi), rasterAll, strip) : (mode === 'editor' ? row(flat, strip) : null);
    body.append(exportOpts, actions(exportBtn), prog.el, res.host);
  });
}

/* ---------- viewer ---------- */
function viewerTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const pdfjs = await PJ(); const js = await openJs(pdf.bytes); const N = js.numPages;
    let zoom = 1.25, fitMode = true; const wraps = [], hits = []; let hitIdx = -1;
    const scroller = h('div', { style: { position: 'relative', overflow: 'auto', height: '74vh', background: 'var(--surface-2)', padding: '14px', borderRadius: '8px', border: '1px solid var(--border)' } });
    const cur = num(1, { min: 1, max: N, step: 1 }); cur.style.width = '72px'; const q = input({ placeholder: 'Search text…' }); const msg = h('span', { class: 'note' });
    const view1 = []; for (let p = 1; p <= N; p++) { const pg = await js.getPage(p); view1.push(pg.getViewport({ scale: 1 })); }
    const fitZoom = () => Math.max(0.3, Math.min(3, ((scroller.clientWidth || 800) - 40) / view1[0].width));
    const io = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) draw(+e.target.dataset.p); }), { root: scroller, rootMargin: '600px 0px' });
    async function draw(p) {
      const w = wraps[p - 1]; if (!w || w.dataset.z === String(zoom)) return; w.dataset.z = String(zoom);
      const dpr = Math.min(2, window.devicePixelRatio || 1), c = await renderPage(js, p, zoom * dpr); if (w.dataset.z !== String(zoom)) return;
      c.style.cssText = `width:${view1[p - 1].width * zoom}px;height:${view1[p - 1].height * zoom}px;display:block`; w.querySelector('canvas')?.remove(); w.prepend(c); paintHits(p);
    }
    function paintHits(p) { const w = wraps[p - 1]; w.querySelectorAll('.hit').forEach(x => x.remove()); hits.forEach((hh, k) => { if (hh.p !== p) return; hh.rects.forEach(r => w.append(h('div', { class: 'hit', style: { position: 'absolute', left: r.x * zoom + 'px', top: r.y * zoom + 'px', width: r.w * zoom + 'px', height: r.h * zoom + 'px', background: k === hitIdx ? 'rgba(255,140,0,.55)' : 'rgba(255,230,0,.45)', pointerEvents: 'none', mixBlendMode: 'multiply' } }))); }); }
    function layout() {
      io.disconnect(); clear(scroller); wraps.length = 0;
      for (let p = 1; p <= N; p++) { const v = view1[p - 1]; const w = h('div', { 'data-p': p, style: { position: 'relative', width: v.width * zoom + 'px', height: v.height * zoom + 'px', margin: '0 auto 12px', background: '#fff', boxShadow: 'var(--shadow)' } }); wraps.push(w); scroller.append(w); io.observe(w); }
    }
    const goto = (p) => { p = Math.min(N, Math.max(1, p)); cur.value = p; wraps[p - 1].scrollIntoView({ block: 'start' }); };
    const setZoom = (z, fit = false) => { fitMode = fit; zoom = Math.max(0.25, Math.min(4, z)); const top = (parseInt(cur.value, 10) || 1); layout(); goto(top); };
    scroller.addEventListener('scroll', () => { const mid = scroller.scrollTop + scroller.clientHeight / 3; for (let i = 0; i < wraps.length; i++) if (wraps[i].offsetTop + wraps[i].offsetHeight > mid) { if (document.activeElement !== cur) cur.value = i + 1; break; } });
    cur.addEventListener('change', () => goto(parseInt(cur.value, 10) || 1));
    const search = async () => {
      hits.length = 0; hitIdx = -1; const term = q.value.trim(); wraps.forEach((_, i) => paintHits(i + 1)); if (!term) { msg.textContent = ''; return; }
      msg.textContent = 'Searching…';
      for (let p = 1; p <= N; p++) { const pg = await js.getPage(p), rs = findRects(pdfjs, await pg.getTextContent(), view1[p - 1], term, false); rs.forEach(r => hits.push({ p, rects: [r] })); }
      msg.textContent = hits.length ? `${hits.length} match${hits.length === 1 ? '' : 'es'}` : 'No matches'; if (hits.length) step(1);
    };
    const step = (d) => { if (!hits.length) return; const old = hits[hitIdx]; hitIdx = (hitIdx + d + hits.length) % hits.length; const hh = hits[hitIdx]; if (old) paintHits(old.p); const w = wraps[hh.p - 1]; scroller.scrollTop = w.offsetTop + hh.rects[0].y * zoom - scroller.clientHeight / 3; paintHits(hh.p); msg.textContent = `Match ${hitIdx + 1} of ${hits.length} (page ${hh.p})`; };
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { hits.length && hitIdx >= 0 && q.dataset.last === q.value ? step(e.shiftKey ? -1 : 1) : (q.dataset.last = q.value, search()); } });
    body.append(h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
      button('◀', () => goto(+cur.value - 1), 'sm'), cur, h('span', { class: 'note' }, `/ ${N}`), button('▶', () => goto(+cur.value + 1), 'sm'),
      button('−', () => setZoom(zoom / 1.2), 'sm'), button('+', () => setZoom(zoom * 1.2), 'sm'), button('Fit width', () => setZoom(fitZoom(), true), 'sm'), button('100%', () => setZoom(96 / 72), 'sm'),
      q, button('Find', () => { q.dataset.last = q.value; search(); }, 'sm'), button('↑', () => step(-1), 'sm'), button('↓', () => step(1), 'sm'), msg), scroller);
    zoom = fitZoom(); layout();
    const rs = () => { if (fitMode) setZoom(fitZoom(), true); }; window.addEventListener('resize', rs); onLeave(() => { window.removeEventListener('resize', rs); io.disconnect(); });
  }, { needDoc: false });
}

/* ---------- presentation ---------- */
function presentationTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const js = await openJs(pdf.bytes); const N = js.numPages; let cur = 1, token = 0;
    const stageEl = h('div', { tabindex: 0, style: { position: 'relative', background: '#000', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', height: '66vh', borderRadius: '8px', overflow: 'hidden', outline: 'none', cursor: 'pointer' } });
    const cv = mkCanvas(10, 10); const counter = h('div', { style: { position: 'absolute', right: '12px', bottom: '8px', fontSize: '13px', opacity: '.7', fontFamily: 'var(--mono)' } });
    stageEl.append(cv, counter);
    const show = async (p) => {
      cur = Math.min(N, Math.max(1, p)); const my = ++token; const pg = await js.getPage(cur), v = pg.getViewport({ scale: 1 });
      const W = stageEl.clientWidth, H = stageEl.clientHeight, s = Math.min(W / v.width, H / v.height), dpr = Math.min(2, window.devicePixelRatio || 1);
      const c = await renderPage(js, cur, s * dpr); if (my !== token) return;
      cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); cv.style.width = c.width / dpr + 'px'; cv.style.height = c.height / dpr + 'px'; counter.textContent = `${cur} / ${N}`;
    };
    const key = (e) => {
      if (!stageEl.isConnected) return; if (!document.fullscreenElement && document.activeElement !== stageEl) return;
      const k = e.key; if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(k)) show(cur + 1); else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(k)) show(cur - 1); else if (k === 'Home') show(1); else if (k === 'End') show(N); else if (k === 'f' || k === 'F') full(); else return; e.preventDefault();
    };
    const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else stageEl.requestFullscreen?.().catch(() => toast('Full screen is not available here')); };
    stageEl.addEventListener('click', (e) => { const r = stageEl.getBoundingClientRect(); stageEl.focus(); show(e.clientX - r.left < r.width * 0.3 ? cur - 1 : cur + 1); });
    document.addEventListener('keydown', key); const onFs = () => setTimeout(() => show(cur), 120); document.addEventListener('fullscreenchange', onFs); window.addEventListener('resize', onFs);
    onLeave(() => { document.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', onFs); window.removeEventListener('resize', onFs); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); });
    body.append(actions(button('Start full screen', full, 'primary'), button('◀ Previous', () => show(cur - 1)), button('Next ▶', () => show(cur + 1))),
      note('Keys: → ↓ Space Enter next · ← ↑ Backspace previous · Home/End first/last · F full screen · Esc exit. Click the right side to advance, the left edge to go back.'), stageEl);
    stageEl.focus(); await show(1);
  }, { needDoc: false });
}

/* ---------- screenshot ---------- */
function screenshotTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const js = await openJs(pdf.bytes); const N = js.numPages; const pno = num(1, { min: 1, max: N, step: 1 }); const dpi = select([['96', '96 dpi'], ['150', '150 dpi'], ['220', '220 dpi'], ['300', '300 dpi'], ['450', '450 dpi']], '220');
    const base = mkCanvas(10, 10), ov = mkCanvas(10, 10); ov.style.cssText = 'position:absolute;left:0;top:0;cursor:crosshair;touch-action:none'; const wrap = h('div', { style: { position: 'relative', width: 'fit-content', margin: '0 auto' } }, base, ov);
    const scroller = h('div', { style: { overflow: 'auto', maxHeight: '60vh', background: 'var(--surface-2)', padding: '10px', borderRadius: '8px' } }, wrap); const outHost = h('div');
    let vw = 1, vh = 1, sel = null, S = 1.5, start = null, token = 0;
    const paintSel = () => { const x = ov.getContext('2d'); x.clearRect(0, 0, ov.width, ov.height); if (!sel) return; x.fillStyle = 'rgba(0,0,0,.35)'; x.fillRect(0, 0, ov.width, ov.height); x.clearRect(sel.x * S, sel.y * S, sel.w * S, sel.h * S); x.strokeStyle = '#2563eb'; x.lineWidth = 2; x.strokeRect(sel.x * S, sel.y * S, sel.w * S, sel.h * S); };
    const load = async () => { const my = ++token; const p = Math.min(N, Math.max(1, parseInt(pno.value, 10) || 1)); const c = await renderPage(js, p, S); if (my !== token) return; base.width = ov.width = c.width; base.height = ov.height = c.height; base.getContext('2d').drawImage(c, 0, 0); vw = c.width / S; vh = c.height / S; sel = null; paintSel(); };
    const pos = (e) => { const r = ov.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * vw, (e.clientY - r.top) / r.height * vh]; };
    ov.addEventListener('pointerdown', (e) => { start = pos(e); try { ov.setPointerCapture(e.pointerId); } catch {}; sel = null; });
    ov.addEventListener('pointermove', (e) => { if (!start) return; const [x, y] = pos(e); sel = { x: Math.min(start[0], x), y: Math.min(start[1], y), w: Math.abs(x - start[0]), h: Math.abs(y - start[1]) }; paintSel(); });
    ov.addEventListener('pointerup', () => { start = null; if (sel && (sel.w < 4 || sel.h < 4)) { sel = null; paintSel(); } });
    pno.addEventListener('change', load);
    const capture = async (whole) => {
      const p = Math.min(N, Math.max(1, parseInt(pno.value, 10) || 1)); const sc = (+dpi.value) / 72; const full = await renderPage(js, p, sc); let c = full;
      if (!whole) { if (!sel) throw new Error('Drag a rectangle on the page first.'); c = mkCanvas(Math.max(1, Math.round(sel.w * sc)), Math.max(1, Math.round(sel.h * sc))); c.getContext('2d').drawImage(full, sel.x * sc, sel.y * sc, sel.w * sc, sel.h * sc, 0, 0, c.width, c.height); }
      const blob = await canvasToBlob(c, 'image/png'); const url = URL.createObjectURL(blob);
      clear(outHost).append(panel(h('div', { class: 'preview' }, h('img', { src: url })), h('p', { class: 'note' }, `${c.width} × ${c.height} px · ${fmtBytes(blob.size)}`), actions(button('Download PNG', () => download(blob, `${pdf.name}-p${p}.png`), 'primary'), button('Copy to clipboard', async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast('Copied'); } catch { toast('Copy is not allowed here: use Download'); } }))));
    };
    const b1 = act('Capture selection', () => capture(false), err), b2 = act('Capture whole page', () => capture(true), err, '');
    body.append(row(field('Page', pno), field('Output resolution', dpi)), note('Drag on the page to select the region.'), scroller, actions(b1, b2), outHost);
    await load();
  }, { needDoc: false });
}

/* ---------- blank pages ---------- */
function deleteBlankTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const js = await openJs(pdf.bytes); const res = resultArea(); const prog = progressNote(); const thr = range(0, 5, 0.3, 0.05); const ignoreEdge = num(5, { min: 0, max: 30 });
    const scores = []; const list = h('div'); let g = null;
    const analyze = async () => {
      scores.length = 0;
      for (let p = 1; p <= pdf.n; p++) {
        prog.set(`Analysing page ${p} of ${pdf.n}…`); const c = await renderPage(js, p, 0.5), x = c.getContext('2d'), m = Math.round((+ignoreEdge.value || 0) / 100 * Math.min(c.width, c.height)), d = x.getImageData(m, m, Math.max(1, c.width - 2 * m), Math.max(1, c.height - 2 * m)).data; let ink = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) ink++; scores.push(ink / (d.length / 4) * 100);
      }
      prog.set(''); mark(); build();
    };
    const mark = () => { if (g) g.setSelection(scores.map((s, i) => s <= thr.value ? i + 1 : 0).filter(Boolean)); };
    const build = () => { if (!g) { g = pageGrid(pdf.bytes, pdf.n, { select: true, scale: 0.3 }); clear(list).append(g.el); } mark(); summary.textContent = `${g.selected().length} blank-looking page(s) selected. Ink per page: ` + scores.map((s, i) => `${i + 1}: ${s.toFixed(2)}%`).slice(0, 40).join(' · ') + (scores.length > 40 ? ' …' : ''); };
    const summary = h('p', { class: 'note' }); thr.addEventListener('input', () => scores.length && mark());
    const run = act('Remove selected pages', async () => {
      if (!g) throw new Error('Analyse the document first.'); const keep = g.items.filter(x => !x.sel); if (keep.length === g.items.length) throw new Error('No blank pages are selected.'); if (!keep.length) throw new Error('Every page is selected; nothing would remain.');
      res.show(await saveDoc(await buildFromItems(pdf.doc, keep)), fileBase(pdf, 'no-blanks'), `${g.items.length - keep.length} page(s) removed.`, pdf.file.size);
    }, err);
    body.append(row(field('“Blank” means less ink than (% of page)', thr), field('Ignore page edges (%)', ignoreEdge)), actions(act('Find blank pages', analyze, err, ''), run), prog.el, summary, note('Selected pages (highlighted) will be removed. Click any page to change the selection.'), list, res.host);
    analyze().catch(e => { err.textContent = e.message; });
  });
}

/* ---------- compare ---------- */
function compareTool(root) {
  const S = { a: null, b: null }; const err = errorBox(); const out = h('div');
  const mk = (title, key) => { const info = h('p', { class: 'note' }, 'No file'); return h('div', {}, h('b', {}, title), fileDrop({ accept: PDF_ACCEPT, label: 'Drop PDF', onFiles: async ([f]) => { try { err.textContent = ''; const bytes = await readBytes(f); S[key] = { file: f, bytes, js: await openJs(bytes) }; info.textContent = `${f.name} · ${S[key].js.numPages} pages`; if (S.a && S.b) start(); } catch (e) { err.textContent = e.message; } } }), info); };
  async function start() {
    clear(out); const na = S.a.js.numPages, nb = S.b.js.numPages, n = Math.min(na, nb); const prog = progressNote();
    const mode = select([['side', 'Side by side'], ['overlay', 'Overlay'], ['blink', 'Blink'], ['diff', 'Difference']], 'diff'); const mix = range(0, 100, 50, 1); const pno = num(1, { min: 1, max: n, step: 1 }); const view = h('div', { class: 'preview', style: { flexWrap: 'wrap', gap: '12px', alignItems: 'flex-start' } });
    const tbl = h('div'); let timer = null; const rows = [];
    const both = async (p, sc) => { const a = await renderPage(S.a.js, p, sc); const bb = await renderPage(S.b.js, p, sc); const b = mkCanvas(a.width, a.height); const x = b.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, b.width, b.height); x.drawImage(bb, 0, 0, a.width, a.height); return [a, b]; };
    const diff = (a, b) => { const w = a.width, hh = a.height, da = a.getContext('2d').getImageData(0, 0, w, hh), db = b.getContext('2d').getImageData(0, 0, w, hh), o = mkCanvas(w, hh), ox = o.getContext('2d'), od = ox.createImageData(w, hh); let n2 = 0; for (let i = 0; i < da.data.length; i += 4) { const d = Math.max(Math.abs(da.data[i] - db.data[i]), Math.abs(da.data[i + 1] - db.data[i + 1]), Math.abs(da.data[i + 2] - db.data[i + 2])); if (d > 40) { n2++; od.data[i] = 230; od.data[i + 1] = 30; od.data[i + 2] = 30; od.data[i + 3] = 255; } else { const g = 255 - (255 - (da.data[i] + da.data[i + 1] + da.data[i + 2]) / 3) * 0.25; od.data[i] = od.data[i + 1] = od.data[i + 2] = g; od.data[i + 3] = 255; } } ox.putImageData(od, 0, 0); return [o, n2 / (w * hh) * 100]; };
    const show = async () => {
      if (timer) { clearInterval(timer); timer = null; } const p = Math.min(n, Math.max(1, parseInt(pno.value, 10) || 1)); const [a, b] = await both(p, 1.1); clear(view);
      if (mode.value === 'side') view.append(h('div', {}, h('div', { class: 'note' }, 'A: ' + S.a.file.name), a), h('div', {}, h('div', { class: 'note' }, 'B: ' + S.b.file.name), b));
      else if (mode.value === 'overlay') { const c = mkCanvas(a.width, a.height), x = c.getContext('2d'); const draw = () => { x.globalAlpha = 1; x.drawImage(a, 0, 0); x.globalAlpha = mix.value / 100; x.drawImage(b, 0, 0); }; draw(); mix.input.addEventListener('input', draw); view.append(c); }
      else if (mode.value === 'blink') { const c = mkCanvas(a.width, a.height), x = c.getContext('2d'); let k = 0; const flip = () => { x.drawImage(k++ % 2 ? b : a, 0, 0); }; flip(); timer = setInterval(flip, 700); view.append(c); }
      else { const [d, pct] = diff(a, b); view.append(d); }
    };
    onLeave(() => timer && clearInterval(timer));
    mode.addEventListener('change', show); pno.addEventListener('change', show);
    out.append(h('p', { class: 'note' }, na === nb ? `${n} pages each.` : `A has ${na} pages and B has ${nb}: comparing the first ${n}.`), row(field('View', mode), field('Page', pno), field('Overlay mix (A → B)', mix)), view, h('b', {}, 'Change score per page'), prog.el, tbl);
    await show();
    for (let p = 1; p <= n; p++) { prog.set(`Scoring page ${p} of ${n}…`); const [a, b] = await both(p, 0.6); const [, pct] = diff(a, b); rows.push([p, pct]); }
    prog.set(''); const lvl = (v) => v < 0.05 ? 'identical' : v < 1 ? 'minor' : v < 5 ? 'noticeable' : 'major';
    tbl.append(table(['Page', 'Changed pixels', 'Verdict', ''], rows.map(([p, v]) => [p, v.toFixed(2) + '%', lvl(v), button('View', () => { pno.value = p; show(); }, 'sm')])));
  }
  root.append(cols(mk('PDF A (original)', 'a'), mk('PDF B (changed)', 'b')), err, out);
}

/* =====================================================================
   Stamping tools: watermark, page numbers, header/footer, date, Bates
   ===================================================================== */
const POS = [['bc', 'Bottom centre'], ['br', 'Bottom right'], ['bl', 'Bottom left'], ['tc', 'Top centre'], ['tr', 'Top right'], ['tl', 'Top left']];
const toRoman = (n) => { const m = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']]; let s = ''; for (const [v, r] of m) while (n >= v) { s += r; n -= v; } return s || String(n); };
const toAlpha = (n) => { let s = ''; n = Math.max(1, n); while (n > 0) { n--; s = String.fromCharCode(65 + n % 26) + s; n = Math.floor(n / 26); } return s; };
function fmtDate(d, f) {
  const p2 = (n) => String(n).padStart(2, '0'), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const y = d.getFullYear(), m = d.getMonth(), dd = d.getDate();
  return f === 'iso' ? `${y}-${p2(m + 1)}-${p2(dd)}` : f === 'dmy' ? `${p2(dd)}/${p2(m + 1)}/${y}` : f === 'mdy' ? `${p2(m + 1)}/${p2(dd)}/${y}` : f === 'short' ? `${dd} ${M[m]} ${y}` : d.toLocaleDateString(undefined, { dateStyle: 'long' });
}
const DATE_FORMATS = [['iso', '2026-12-31'], ['dmy', '31/12/2026'], ['mdy', '12/31/2026'], ['short', '31 Dec 2026'], ['long', 'Long (your locale)']];
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

/** cfg: {label, suffix, build(pdf) -> {ui, gen(i,total,k,count)->[{text,pos}]}, defaults:{size,font}} */
function stampTool(root, cfg) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const L = await PL(); const b = cfg.build(pdf);
    const font = select(FONT_CHOICES, cfg.font || 'Helvetica'), size = num(cfg.size || 10, { min: 4, max: 96 }), margin = num(cfg.margin ?? 10, { min: 0, max: 100 }), col = color(cfg.color || '#333333');
    const rangeIn = input({ placeholder: 'all pages' }), skip = checkbox('Skip the first page', false);
    const run = act(cfg.label, async () => {
      const doc = await loadDoc(pdf.bytes); const f = await doc.embedFont(L.StandardFonts[font.value]);
      let list = parseRange(rangeIn.value, pdf.n); if (skip.checked) list = list.filter(p => p !== 1); if (!list.length) throw new Error('No pages selected.');
      const set = new Map(list.map((p, k) => [p, k])); const pages = doc.getPages(), sz = +size.value || 10, m = (+margin.value || 0) * MM;
      pages.forEach((page, i) => {
        if (!set.has(i + 1)) return; const vm = viewMap(page);
        for (const st of b.gen(i, pages.length, set.get(i + 1), list.length)) {
          const t = safeText(f, st.text); if (!t) continue; const w = f.widthOfTextAtSize(t, sz), c = st.pos[1];
          const vx = c === 'l' ? m : c === 'r' ? vm.vw - m - w : (vm.vw - w) / 2, vy = st.pos[0] === 't' ? m + sz * 0.8 : vm.vh - m; const [ux, uy] = vm.toUser(vx, vy);
          page.drawText(t, { x: ux, y: uy, size: sz, font: f, color: hex2rgb(col.value, L.rgb), rotate: L.degrees(vm.r) });
        }
      });
      res.show(await saveDoc(doc), fileBase(pdf, cfg.suffix), `Applied to ${list.length} page${list.length === 1 ? '' : 's'}.`, pdf.file.size);
    }, err);
    body.append(b.ui, row(field('Font', font), field('Size (pt)', size), field('Distance from edge (mm)', margin), field('Colour', col)), row(field('Pages', rangeIn, 'Blank = every page. Example: 2-10'), skip), actions(run), res.host);
  });
}

function watermarkTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const L = await PL();
    const text = input({ value: 'CONFIDENTIAL' }), size = num(64, { min: 8, max: 300 }), angle = num(45, { min: -180, max: 180 }), op = range(5, 100, 25, 1), col = color('#b91c1c'), font = select(FONT_CHOICES, 'HelveticaBold');
    const layout = select([['center', 'One, centred'], ['tile', 'Tiled across the page']], 'center'); const rangeIn = input({ placeholder: 'all pages' });
    const run = act('Add watermark', async () => {
      if (!text.value.trim()) throw new Error('Enter the watermark text.');
      const doc = await loadDoc(pdf.bytes); const f = await doc.embedFont(L.StandardFonts[font.value]); const sel = new Set(parseRange(rangeIn.value, pdf.n)); const sz = +size.value || 64, th = (+angle.value || 0) * Math.PI / 180;
      const t = safeText(f, text.value), w = f.widthOfTextAtSize(t, sz);
      doc.getPages().forEach((page, i) => {
        if (!sel.has(i + 1)) return; const vm = viewMap(page), tot = th + vm.r * Math.PI / 180, c = Math.cos(tot), s = Math.sin(tot);
        const stamp = (vx, vy) => { const [cx, cy] = vm.toUser(vx, vy); const ox = w / 2, oy = sz * 0.3; page.drawText(t, { x: cx - (ox * c - oy * s), y: cy - (ox * s + oy * c), size: sz, font: f, color: hex2rgb(col.value, L.rgb), opacity: op.value / 100, rotate: L.degrees(tot * 180 / Math.PI) }); };
        if (layout.value === 'center') stamp(vm.vw / 2, vm.vh / 2);
        else { const gx = Math.max(w * 1.25, 120), gy = sz * 3.2; let row2 = 0; for (let y = gy / 2; y < vm.vh + gy; y += gy, row2++) for (let x = (row2 % 2 ? gx / 2 : 0); x < vm.vw + gx; x += gx) stamp(x, y); }
      });
      res.show(await saveDoc(doc), fileBase(pdf, 'watermarked'), 'Watermark added.', pdf.file.size);
    }, err);
    body.append(row(field('Text', text), field('Font', font), field('Size', size), field('Angle (°)', angle)), row(field('Colour', col), field('Opacity (%)', op), field('Layout', layout), field('Pages', rangeIn, 'Blank = all')), actions(run), res.host);
  });
}

const stampTools = {
  'pdf-page-numbers': { label: 'Add page numbers', suffix: 'numbered', build: () => {
    const fmtS = select([['{n}', '1'], ['Page {n}', 'Page 1'], ['Page {n} of {total}', 'Page 1 of 10'], ['{n} / {total}', '1 / 10'], ['- {n} -', '- 1 -']], 'Page {n} of {total}'), pos = select(POS, 'bc');
    const style = select([['arabic', '1, 2, 3'], ['roman', 'I, II, III'], ['alpha', 'A, B, C']], 'arabic'), start = num(1, { min: 0, step: 1 });
    return { ui: row(field('Format', fmtS), field('Position', pos), field('Numbering', style), field('Start at', start)),
      gen: (i, total, k) => { const n = (parseInt(start.value, 10) || 1) + k, ns = style.value === 'roman' ? toRoman(n) : style.value === 'alpha' ? toAlpha(n) : String(n); return [{ pos: pos.value, text: fmtS.value.replaceAll('{n}', ns).replaceAll('{total}', String(total)) }]; } };
  } },
  'pdf-header-footer': { label: 'Add header & footer', suffix: 'header-footer', build: (pdf) => {
    const mkI = (v, ph) => input({ value: v, placeholder: ph }); const hl = mkI('{file}', 'Header left'), hc = mkI('', 'Header centre'), hr = mkI('{date}', 'Header right'), fl = mkI('', 'Footer left'), fc = mkI('Page {n} of {total}', 'Footer centre'), fr = mkI('', 'Footer right');
    const df = select(DATE_FORMATS, 'short');
    return { ui: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '10px' } }, note('Tokens: {n} page number · {total} page count · {file} file name · {date} today.'), row(field('Header left', hl), field('Header centre', hc), field('Header right', hr)), row(field('Footer left', fl), field('Footer centre', fc), field('Footer right', fr)), row(field('Date format', df))),
      gen: (i, total, k) => { const d = fmtDate(new Date(), df.value); const sub = (t) => t.replaceAll('{n}', String(i + 1)).replaceAll('{total}', String(total)).replaceAll('{file}', pdf.name).replaceAll('{date}', d); return [['tl', hl], ['tc', hc], ['tr', hr], ['bl', fl], ['bc', fc], ['br', fr]].filter(([, c]) => c.value).map(([pos, c]) => ({ pos, text: sub(c.value) })); } };
  } },
  'pdf-add-date': { label: 'Stamp date', suffix: 'dated', build: () => {
    const date = input({ type: 'date', value: todayStr() }), f = select(DATE_FORMATS, 'short'), prefix = input({ value: '', placeholder: 'Optional, e.g. Date: ' }), pos = select(POS, 'br');
    return { ui: row(field('Date', date), field('Format', f), field('Text before', prefix), field('Position', pos)),
      gen: () => { const [y, m, d] = (date.value || todayStr()).split('-').map(Number); return [{ pos: pos.value, text: (prefix.value || '') + fmtDate(new Date(y, m - 1, d), f.value) }]; } };
  } },
  'pdf-bates': { label: 'Apply Bates numbers', suffix: 'bates', build: () => {
    const prefix = input({ value: 'ACME-' }), start = num(1, { min: 0, step: 1 }), digits = num(6, { min: 1, max: 12, step: 1 }), suffix = input({ value: '' }), pos = select(POS, 'br'); const ex = h('p', { class: 'note' });
    const mk = (k) => prefix.value + String((parseInt(start.value, 10) || 0) + k).padStart(parseInt(digits.value, 10) || 1, '0') + suffix.value; const upd = () => { ex.textContent = 'Example: ' + mk(0) + ', ' + mk(1) + ' …'; };
    [prefix, start, digits, suffix].forEach(c => c.addEventListener('input', upd)); upd();
    return { ui: h('div', {}, row(field('Prefix', prefix), field('Start number', start), field('Digits', digits), field('Suffix', suffix), field('Position', pos)), ex), gen: (i, t, k) => [{ pos: pos.value, text: mk(k) }] };
  } },
};

/* =====================================================================
   Metadata, flatten
   ===================================================================== */
const toLocalInput = (d) => d ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
function metadataTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const d = pdf.doc;
    const f = { title: input({ value: d.getTitle() || '' }), author: input({ value: d.getAuthor() || '' }), subject: input({ value: d.getSubject() || '' }), keywords: input({ value: d.getKeywords() || '' }), creator: input({ value: d.getCreator() || '' }), producer: input({ value: d.getProducer() || '' }), created: input({ type: 'datetime-local', value: toLocalInput(d.getCreationDate()) }), modified: input({ type: 'datetime-local', value: toLocalInput(d.getModificationDate()) }) };
    const info = await inspectBasics(pdf.bytes, d);
    const run = act('Save changes', async () => {
      const doc = await loadDoc(pdf.bytes); doc.setTitle(f.title.value); doc.setAuthor(f.author.value); doc.setSubject(f.subject.value);
      doc.setKeywords(f.keywords.value.split(/[,;]+/).map(s => s.trim()).filter(Boolean)); doc.setCreator(f.creator.value); doc.setProducer(f.producer.value);
      if (f.created.value) doc.setCreationDate(new Date(f.created.value)); if (f.modified.value) doc.setModificationDate(new Date(f.modified.value));
      res.show(await saveDoc(doc), fileBase(pdf, 'metadata'), 'Metadata updated.', pdf.file.size);
    }, err);
    body.append(kv(info), row(field('Title', f.title), field('Author', f.author), field('Subject', f.subject)), row(field('Keywords (comma separated)', f.keywords), field('Creator (app)', f.creator), field('Producer', f.producer)), row(field('Created', f.created), field('Modified', f.modified)), actions(run), note('Editing the Info dictionary only. Embedded XMP metadata (if present) is left untouched: use Remove PDF Metadata to clear it.'), res.host);
  });
}
function removeMetaTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const d = pdf.doc; const L = await PL();
    const keys = [['Title', d.getTitle()], ['Author', d.getAuthor()], ['Subject', d.getSubject()], ['Keywords', d.getKeywords()], ['Creator', d.getCreator()], ['Producer', d.getProducer()], ['Created', d.getCreationDate()?.toISOString()], ['Modified', d.getModificationDate()?.toISOString()], ['XMP metadata stream', d.catalog.has(L.PDFName.of('Metadata')) ? 'present' : 'none']];
    const run = act('Remove metadata', async () => {
      const doc = await loadDoc(pdf.bytes); await stripMetadata(doc); const blob = await saveDoc(doc, { useObjectStreams: true });
      res.show(blob, fileBase(pdf, 'clean'), 'Document info, XMP metadata and page-level private data were removed. Page content is unchanged.', pdf.file.size);
    }, err);
    body.append(panel(h('b', {}, 'Currently stored'), kv(keys.map(([k, v]) => [k, v || '—']))), actions(run), res.host);
  });
}
function flattenTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const count = pdf.doc.getForm().getFields().length;
    const run = act('Flatten and download', async () => {
      const doc = await loadDoc(pdf.bytes); const form = doc.getForm(); if (!form.getFields().length) throw new Error('This PDF has no fillable form fields.');
      let blob;
      try { try { form.flatten(); } catch (e) { form.flatten({ updateFieldAppearances: false }); } blob = await saveDoc(doc); }
      catch (e) { // fall back to the UMD build of pdf-lib, which handles a few unusual form structures better
        const U = await script('https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js', 'PDFLib'); const d2 = await U.PDFDocument.load(pdf.bytes, { updateMetadata: false }); d2.getForm().flatten(); blob = pdfBlob(await d2.save());
      }
      res.show(blob, fileBase(pdf, 'flattened'), `${count} field${count === 1 ? '' : 's'} turned into fixed page content.`, pdf.file.size);
    }, err);
    body.append(note(count ? `Found ${count} form field${count === 1 ? '' : 's'}. Flattening makes the filled-in values permanent and removes the fields.` : 'No fillable form fields were found in this PDF (nothing to flatten).'), actions(run), res.host);
  });
}

/* =====================================================================
   Security: protect / unlock / change password / restrict (AES-256 via @cantoo/pdf-lib)
   ===================================================================== */
async function loadSecure(bytes, password) {
  const C = await CL();
  try { return await C.PDFDocument.load(bytes, { password: password || '', updateMetadata: false }); }
  catch (e) {
    const m = e.message || '';
    if (/password/i.test(m)) throw new Error(password ? 'Wrong password.' : 'This PDF needs a password to open: enter it first.');
    if (/encrypt/i.test(m)) throw new Error('This PDF uses an encryption method that could not be opened in the browser.');
    throw new Error('Could not read this PDF (' + m.slice(0, 100) + ')');
  }
}
async function dropEncryptDicts(doc) {
  const C = await CL(), ctx = doc.context;
  for (const [ref, obj] of ctx.enumerateIndirectObjects()) if (obj instanceof C.PDFDict && String(obj.get(C.PDFName.of('Filter'))) === '/Standard' && obj.has(C.PDFName.of('O')) && obj.has(C.PDFName.of('U'))) ctx.delete(ref);
  ctx.trailerInfo.Encrypt = undefined;
}
function encryptDoc(doc, { user, owner, perms }) {
  const hd = doc.context.header; hd.major = '1'; hd.minor = '7ext3'; // selects AES-256 (revision 5/6 handler) in the library
  try { doc.encrypt({ userPassword: user, ownerPassword: owner, permissions: perms }); } finally { hd.minor = '7'; }
}
const randomPw = (n = 24) => { const a = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint32Array(n)); return [...r].map(x => a[x % a.length]).join(''); };
function permControls() {
  const print = select([['highResolution', 'Allow printing'], ['lowResolution', 'Low-resolution printing only'], ['none', 'No printing']], 'highResolution');
  const c = { copy: checkbox('Allow copying text', true), modify: checkbox('Allow editing content', true), annotate: checkbox('Allow comments & annotations', true), fill: checkbox('Allow filling forms', true), assemble: checkbox('Allow inserting / deleting pages', true) };
  return { print, c, el: h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } }, field('Printing', print), row(...Object.values(c))),
    value: () => ({ printing: print.value === 'none' ? false : print.value, copying: c.copy.checked, modifying: c.modify.checked, annotating: c.annotate.checked, fillingForms: c.fill.checked, contentAccessibility: true, documentAssembly: c.assemble.checked }),
    restricted: () => print.value !== 'highResolution' || Object.values(c).some(x => !x.checked) };
}
async function verifyOpens(bytes, pw) { const js = await openJs(bytes, pw); const n = js.numPages; js.destroy(); return n; }

function protectTool(root, mode) { // 'protect' | 'restrict'
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const pw = input({ type: 'password', placeholder: 'Password to open the file', autocomplete: 'new-password' }), pw2 = input({ type: 'password', placeholder: 'Repeat password', autocomplete: 'new-password' });
    const owner = input({ type: 'password', placeholder: mode === 'restrict' ? 'Owner password (required)' : 'Owner password (optional)', autocomplete: 'new-password' }); const showPw = checkbox('Show passwords', false, () => { [pw, pw2, owner].forEach(i => i.type = showPw.checked ? 'text' : 'password'); });
    const perms = permControls();
    const run = act(mode === 'restrict' ? 'Apply restrictions' : 'Encrypt PDF', async () => {
      let user = '', own = owner.value;
      if (mode === 'protect') { if (!pw.value) throw new Error('Enter a password.'); if (pw.value !== pw2.value) throw new Error('The two passwords do not match.'); user = pw.value; if (!own && perms.restricted()) own = randomPw(); if (!own) own = user; }
      else { if (!own) throw new Error('Enter an owner password: it is what unlocks the restrictions later.'); if (!perms.restricted()) throw new Error('Untick at least one permission (or lower printing); otherwise nothing is restricted.'); }
      const doc = await loadSecure(pdf.bytes, '').catch(e => { throw new Error(/needs a password/.test(e.message) ? 'This PDF is already password-protected. Remove that with Unlock PDF first (or use Change PDF Password).' : e.message); }); await dropEncryptDicts(doc); encryptDoc(doc, { user, owner: own, perms: perms.value() });
      const bytes = await doc.save(); await verifyOpens(bytes, user || undefined);
      const generated = mode === 'protect' && !owner.value && own !== user ? ` A random owner password was used for the restrictions (nobody needs it to open the file): ${own}` : '';
      res.show(pdfBlob(bytes), fileBase(pdf, mode === 'restrict' ? 'restricted' : 'protected'), (mode === 'restrict' ? 'Anyone can open the file, but the restrictions apply in compliant readers. ' : 'AES-256 encryption applied. Keep your password safe: it cannot be recovered. ') + 'Restrictions are advisory: not every viewer enforces them.' + generated, pdf.file.size);
    }, err);
    body.append(mode === 'protect' ? row(field('Open password', pw), field('Confirm', pw2)) : null, row(field(mode === 'restrict' ? 'Owner password' : 'Owner password (for changing permissions)', owner), showPw), perms.el, note('Encryption runs entirely in your browser. The password is never sent anywhere. Standard PDF security (AES-256).'), actions(run), res.host);
  }, { needDoc: false });
}

function unlockTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const raw = latin1(pdf.bytes); const hasEnc = /\/Encrypt\s*(\d+\s+\d+\s+R|<<)/.test(raw);
    const pw = input({ type: 'password', placeholder: 'Password (leave empty if the file opens without one)', autocomplete: 'off' });
    const status = h('p', { class: 'note' }, hasEnc ? 'This PDF is encrypted. If it opens without a password it only has restrictions (printing/copying/editing), which can be removed. If it asks for a password to open, enter it below: passwords cannot be guessed or bypassed.' : 'This PDF does not look encrypted. You can still run it through to normalise it.');
    const run = act('Remove protection', async () => {
      let blob, note2 = '';
      try {
        const doc = await loadSecure(pdf.bytes, pw.value); await dropEncryptDicts(doc); blob = pdfBlob(await doc.save({ useObjectStreams: true }));
        await verifyOpens(await blob.arrayBuffer().then(b => new Uint8Array(b)), undefined);
      } catch (e) {
        if (/password|Wrong/i.test(e.message)) throw e;
        const js = await openJs(pdf.bytes, pw.value || undefined); const out = await newDoc();
        for (let p = 1; p <= js.numPages; p++) { const pg = await js.getPage(p), v = pg.getViewport({ scale: 1 }), c = await renderPage(js, p, 2); const jb = await canvasToBlob(c, 'image/jpeg', 0.9); const im = await out.embedJpg(new Uint8Array(await jb.arrayBuffer())); out.addPage([v.width, v.height]).drawImage(im, { x: 0, y: 0, width: v.width, height: v.height }); }
        blob = await saveDoc(out); note2 = ' The original structure could not be decrypted directly, so pages were rebuilt as images (text is no longer selectable).';
      }
      res.show(blob, fileBase(pdf, 'unlocked'), 'The new PDF has no password and no restrictions.' + note2, pdf.file.size);
    }, err);
    body.append(status, field('Password', pw), note('Only unlock files you own or are allowed to modify.'), actions(run), res.host);
  }, { needDoc: false });
}

function changePasswordTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const res = resultArea(); const cur = input({ type: 'password', placeholder: 'Current password (if the file has one)', autocomplete: 'off' });
    const np = input({ type: 'password', placeholder: 'New password to open (empty = anyone can open)', autocomplete: 'new-password' }), no = input({ type: 'password', placeholder: 'New owner password (needed if you restrict)', autocomplete: 'new-password' });
    const perms = permControls();
    const run = act('Apply new password', async () => {
      const own = no.value || (perms.restricted() ? randomPw() : np.value); if (!np.value && !perms.restricted()) throw new Error('Choose a new password or restrict some permissions. To remove all protection use Unlock PDF.');
      if (perms.restricted() && !no.value && !np.value) throw new Error('Enter an owner password to apply restrictions without an open password.');
      const doc = await loadSecure(pdf.bytes, cur.value); await dropEncryptDicts(doc); encryptDoc(doc, { user: np.value, owner: own, perms: perms.value() });
      const bytes = await doc.save(); await verifyOpens(bytes, np.value || undefined);
      res.show(pdfBlob(bytes), fileBase(pdf, 'newpass'), 'The old password no longer works. New settings: AES-256.', pdf.file.size);
    }, err);
    body.append(field('Current password', cur), row(field('New open password', np), field('New owner password', no)), perms.el, actions(run), res.host);
  }, { needDoc: false });
}

/* =====================================================================
   Text extraction: to-text, to-html, word counter
   ===================================================================== */
async function pageLines(pg) {
  const tc = await pg.getTextContent(); const lines = []; let cur = null;
  for (const it of tc.items) {
    if (typeof it.str !== 'string') continue;
    const t = it.transform, y = t[5], x = t[4], sz = Math.hypot(t[2], t[3]) || it.height || 10;
    if (cur && Math.abs(y - cur.y) <= Math.max(2, sz * 0.45)) {
      if (!it.str.trim()) { if (it.str && !cur.text.endsWith(' ')) cur.text += ' '; cur.end = x + it.width; }
      else { if (x - cur.end > sz * 0.15 && !cur.text.endsWith(' ') && !it.str.startsWith(' ')) cur.text += ' '; cur.text += it.str; cur.end = x + it.width; cur.size = Math.max(cur.size, sz); }
    } else if (it.str.trim()) { cur = { y, x, text: it.str, end: x + it.width, size: sz }; lines.push(cur); }
  }
  lines.forEach(l => { l.text = l.text.replace(/\s+$/, ''); });
  return lines.filter(l => l.text.trim());
}
function linesToText(lines) {
  let s = '', prev = null;
  for (const l of lines) { if (prev && Math.abs(prev.y - l.y) > Math.max(prev.size, l.size) * 1.9) s += '\n'; s += l.text + '\n'; prev = l; }
  return s;
}
async function extractAllText(js, pages, onProg) {
  const res = [];
  for (const p of pages) { onProg && onProg(p); const pg = await js.getPage(p); res.push({ p, lines: await pageLines(pg) }); }
  return res;
}

function toTextTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const js = await openJs(pdf.bytes); const N = js.numPages; const rangeIn = input({ placeholder: 'all pages' }), marks = checkbox('Add “--- Page n ---” separators', true), prog = progressNote(); const ta = textarea({ readonly: true, rows: 18, placeholder: 'Extracted text appears here' }); const stat = h('p', { class: 'note' });
    const run = act('Extract text', async () => {
      const pages = parseRange(rangeIn.value, N); const all = await extractAllText(js, pages, (p) => prog.set(`Reading page ${p}…`)); prog.set('');
      ta.value = all.map(a => (marks.checked ? `--- Page ${a.p} ---\n` : '') + linesToText(a.lines)).join('\n'); const words = (ta.value.match(/[\p{L}\p{N}]+/gu) || []).length;
      stat.textContent = words ? `${words.toLocaleString()} words from ${pages.length} page${pages.length === 1 ? '' : 's'}.` : 'No text layer found. This PDF is probably a scan; it needs OCR, which is not done here.';
    }, err);
    body.append(row(field('Pages', rangeIn), marks), actions(run, button('Copy', () => copy(ta.value)), button('Download .txt', () => ta.value && download(ta.value, pdf.name + '.txt', 'text/plain'))), prog.el, stat, ta);
    run.click();
  }, { needDoc: false });
}

const escH = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function toHtmlTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const js = await openJs(pdf.bytes); const N = js.numPages; const prog = progressNote(); const ta = textarea({ readonly: true, rows: 14 }); const frame = h('iframe', { sandbox: '', style: { width: '100%', height: '420px', border: '1px solid var(--border)', borderRadius: '8px', background: '#fff' } });
    const run = act('Convert', async () => {
      const pages = []; const sizes = [];
      for (let p = 1; p <= N; p++) { prog.set(`Reading page ${p} of ${N}…`); const l = await pageLines(await js.getPage(p)); pages.push(l); l.forEach(x => sizes.push(x.size)); }
      prog.set(''); sizes.sort((a, b) => a - b); const med = sizes[Math.floor(sizes.length / 2)] || 10; let html = '';
      pages.forEach((lines, pi) => {
        html += `<section id="page-${pi + 1}">\n`; let para = [], list = null, prev = null;
        const flushP = () => { if (para.length) { html += `<p>${para.join(' ')}</p>\n`; para = []; } }, flushL = () => { if (list) { html += `</${list}>\n`; list = null; } };
        for (const l of lines) {
          const t = escH(l.text.trim()), ratio = l.size / med, bullet = /^([•·▪◦●■–—*-])\s+/.exec(l.text), numbered = /^(\d{1,3}[.)])\s+/.exec(l.text);
          const gap = prev ? Math.abs(prev.y - l.y) : 0;
          if (ratio >= 1.25 && l.text.length < 140) { flushP(); flushL(); const lvl = ratio >= 1.8 ? 1 : ratio >= 1.45 ? 2 : 3; html += `<h${lvl}>${t}</h${lvl}>\n`; }
          else if (bullet || numbered) { flushP(); const kind = bullet ? 'ul' : 'ol'; if (list !== kind) { flushL(); html += `<${kind}>\n`; list = kind; } html += `<li>${escH(l.text.replace(/^([•·▪◦●■–—*-]|\d{1,3}[.)])\s+/, '').trim())}</li>\n`; }
          else { flushL(); if (prev && gap > Math.max(prev.size, l.size) * 1.7) flushP(); para.push(t); }
          prev = l;
        }
        flushP(); flushL(); html += `</section>\n`;
      });
      const doc = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>${escH(pdf.name)}</title>\n<style>body{font:16px/1.6 system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;color:#111}section{border-top:1px solid #ddd;padding-top:1rem;margin-top:1rem}</style>\n</head>\n<body>\n${html}</body>\n</html>\n`;
      ta.value = doc; frame.srcdoc = doc;
    }, err);
    body.append(note('Headings are guessed from font size and lists from bullet characters. Layout, images and tables are not reproduced.'), actions(run, button('Copy HTML', () => copy(ta.value)), button('Download .html', () => ta.value && download(ta.value, pdf.name + '.html', 'text/html'))), prog.el, frame, ta);
    run.click();
  }, { needDoc: false });
}

function wordCounterTool(root) {
  pdfShell(root, async (pdf, body, err) => {
    const js = await openJs(pdf.bytes); const N = js.numPages; const prog = progressNote(); const out2 = h('div'); const wpm = num(230, { min: 50, max: 600 });
    const STOP = new Set('the a an and or of to in is it that for on as with was be by at this are from but not have has had they you we he she his her its our their will would can could been were which than then so if do does did into about more also'.split(' '));
    const stopCb = checkbox('Hide common words in the top list', true); let data = null;
    const render = () => {
      if (!data) return; const { pages, text } = data; const words = text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []; const chars = text.replace(/\n/g, ''); const freq = new Map();
      for (const w of words) { const k = w.toLowerCase(); if (stopCb.checked && (STOP.has(k) || k.length < 2)) continue; freq.set(k, (freq.get(k) || 0) + 1); }
      const top = [...freq].sort((a, b) => b[1] - a[1]).slice(0, 15); const mins = words.length / Math.max(50, +wpm.value || 230);
      clear(out2).append(stats([['Words', words.length.toLocaleString()], ['Characters', chars.length.toLocaleString()], ['Without spaces', chars.replace(/\s/g, '').length.toLocaleString()], ['Pages', N], ['Unique words', new Set(words.map(w => w.toLowerCase())).size.toLocaleString()], ['Reading time', mins < 1 ? '< 1 min' : Math.round(mins) + ' min']]),
        words.length ? '' : note('No text layer found: this PDF is probably a scan.'), h('b', {}, 'Per page'), table(['Page', 'Words', 'Characters'], pages.map(p => [p.p, p.w, p.c])), h('b', {}, 'Most used words'), table(['Word', 'Count'], top));
    };
    wpm.addEventListener('input', render); stopCb.addEventListener('change', render);
    body.append(row(field('Reading speed (words/min)', wpm), stopCb), prog.el, out2);
    const all = await extractAllText(js, Array.from({ length: N }, (_, i) => i + 1), (p) => prog.set(`Reading page ${p} of ${N}…`)); prog.set('');
    const texts = all.map(a => linesToText(a.lines)); data = { text: texts.join('\n'), pages: all.map((a, i) => ({ p: a.p, w: (texts[i].match(/[\p{L}\p{N}]+/gu) || []).length, c: texts[i].replace(/\n/g, '').length })) }; render();
  }, { needDoc: false });
}

/* =====================================================================
   PDF -> images
   ===================================================================== */
function rasterTool(root, type) {
  const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' }[type];
  pdfShell(root, async (pdf, body, err) => {
    if (type === 'webp' && !document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp')) throw new Error('This browser cannot encode WebP. Try PDF to PNG or JPG instead.');
    const js = await openJs(pdf.bytes); const N = js.numPages; const dpi = select([['72', '72 dpi (screen, small)'], ['96', '96 dpi'], ['150', '150 dpi (good default)'], ['200', '200 dpi'], ['300', '300 dpi (print)'], ['600', '600 dpi (very large)']], '150');
    const q = range(30, 100, 90, 1); const rangeIn = input({ placeholder: 'all pages' }); const prog = progressNote(); const grid = h('div', { class: 'thumbs' }); const bar = h('div'); let files = [];
    const run = act('Convert pages', async () => {
      const pages = parseRange(rangeIn.value, N); files = []; clear(grid); clear(bar); const pad = String(N).length;
      for (const p of pages) {
        prog.set(`Rendering page ${p} (${files.length + 1} of ${pages.length})…`); const c = await renderPage(js, p, (+dpi.value) / 72);
        const blob = await canvasToBlob(c, mime, q.value / 100); const name = `${pdf.name}-page-${String(p).padStart(pad, '0')}.${type}`; const f = { name, blob, p, w: c.width, h: c.height }; files.push(f); c.width = c.height = 1;
        grid.append(h('figure', {}, h('img', { src: URL.createObjectURL(blob), alt: name }), h('div', { style: { margin: '6px 0' } }, `Page ${p} · ${f.w}×${f.h} · ${fmtBytes(blob.size)}`), button('Download', () => download(blob, name), 'sm')));
      }
      prog.set(''); bar.append(actions(button(`Download all as ZIP (${files.length})`, async () => download(await zipBlob(files.map(f => ({ name: f.name, data: f.blob }))), pdf.name + '-' + type + '.zip'), 'primary')));
    }, err);
    body.append(row(field('Resolution', dpi), type === 'png' ? null : field('Quality', q), field('Pages', rangeIn)), note(`${N} page${N === 1 ? '' : 's'}. High resolutions on big pages use a lot of memory.`), actions(run), prog.el, bar, grid);
  }, { needDoc: false });
}

/* =====================================================================
   Inspectors (raw object level, via pdf-lib's low-level API)
   ===================================================================== */
function mkScan(doc, L) {
  const ctx = doc.context, N = (k) => L.PDFName.of(k);
  const S = {
    L, doc, ctx, N,
    get: (d, k) => (d && typeof d.get === 'function') ? ctx.lookup(d.get(N(k))) : undefined,
    name: (o) => o instanceof L.PDFName ? o.decodeText() : undefined,
    numv: (o) => o instanceof L.PDFNumber ? o.asNumber() : undefined,
    str: (o) => (o instanceof L.PDFString || o instanceof L.PDFHexString) ? o.decodeText() : undefined,
    dictOf: (o) => o instanceof L.PDFDict ? o : (o && o.dict instanceof L.PDFDict ? o.dict : null),
    arr: (o) => o instanceof L.PDFArray ? o.asArray().map(x => ctx.lookup(x)) : [],
    objs: () => ctx.enumerateIndirectObjects(),
    inh(node, key) { let n = node, g = 0; while (n && g++ < 60) { const v = n.get(N(key)); if (v) return ctx.lookup(v); n = ctx.lookup(n.get(N('Parent'))); } return undefined; },
    streamSize: (o) => typeof o.getContentsSize === 'function' ? o.getContentsSize() : (o.contents ? o.contents.length : 0),
  };
  S.nm = (d, k) => S.name(S.get(d, k)); S.nv = (d, k) => S.numv(S.get(d, k));
  S.nums = (a) => S.arr(a).map(S.numv);
  S.pages = () => doc.getPages().map(p => p.node);
  /** resources reachable from a page: {fonts:Set(tag), images:Set(tag), forms visited} */
  S.pageResourceRefs = (node) => {
    const fonts = new Set(), xobjs = new Set(); const seen = new Set();
    const walk = (res, depth) => {
      if (!(res instanceof L.PDFDict) || depth > 3) return;
      const fd = S.get(res, 'Font'); if (fd instanceof L.PDFDict) for (const [, v] of fd.entries()) fonts.add(v instanceof L.PDFRef ? v.tag : '');
      const xd = S.get(res, 'XObject'); if (xd instanceof L.PDFDict) for (const [, v] of xd.entries()) {
        const tag = v instanceof L.PDFRef ? v.tag : ''; if (tag) xobjs.add(tag); if (seen.has(tag)) continue; seen.add(tag);
        const xo = ctx.lookup(v); const d = S.dictOf(xo); if (d && S.nm(d, 'Subtype') === 'Form') walk(S.get(d, 'Resources'), depth + 1);
      }
    };
    walk(S.inh(node, 'Resources'), 0); return { fonts, xobjs };
  };
  return S;
}
async function openScan(bytes) {
  const L = await PL(); let doc;
  try { doc = await L.PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false, throwOnInvalidObject: false }); }
  catch (e) { throw new Error('This PDF could not be parsed (' + (e.message || 'error').slice(0, 100) + '). If it is encrypted, unlock it first.'); }
  return mkScan(doc, L);
}
/** Same as pdfShell but gives a scan context; works for encrypted files too (structure may be partial). */
function inspectShell(root, fn, opts = {}) {
  pdfShell(root, async (pdf, body, err) => {
    let S = null, scanErr = null; try { S = await openScan(pdf.bytes); } catch (e) { scanErr = e; }
    if (!S && !opts.allowRawOnly) throw scanErr;
    await fn({ ...pdf, S, scanErr }, body, err);
  }, { needDoc: false, ...opts });
}

const STD14 = /^(Helvetica|Times|Courier|Symbol|ZapfDingbats|Arial(?!Unicode)|TimesNewRoman|CourierNew)/;
function scanFonts(S) {
  const { L, N } = S, list = [], byTag = new Map();
  for (const [ref, obj] of S.objs()) {
    if (!(obj instanceof L.PDFDict) || S.nm(obj, 'Type') !== 'Font') continue;
    const sub = S.nm(obj, 'Subtype'); if (!sub || /^CIDFontType/.test(sub)) continue;
    let desc = S.get(obj, 'FontDescriptor'), base = S.nm(obj, 'BaseFont') || '(unnamed)';
    if (sub === 'Type0') { const df = S.arr(S.get(obj, 'DescendantFonts'))[0]; if (df) desc = S.get(df, 'FontDescriptor'); }
    const e = S.get(obj, 'Encoding'); const enc = S.name(e) || (e instanceof L.PDFDict ? (S.nm(e, 'BaseEncoding') ? S.nm(e, 'BaseEncoding') + ' + custom' : 'custom') : '');
    const embedded = sub === 'Type3' || (desc instanceof L.PDFDict && ['FontFile', 'FontFile2', 'FontFile3'].some(k => desc.has(N(k))));
    const subset = /^[A-Z]{6}\+/.test(base), clean = base.replace(/^[A-Z]{6}\+/, '');
    const f = { tag: ref.tag, name: clean, subtype: sub === 'Type0' ? 'Type0 (composite / CID)' : sub, embedded, subset, std: !embedded && STD14.test(clean), enc, pages: new Set() }; list.push(f); byTag.set(ref.tag, f);
  }
  S.pages().forEach((node, i) => { for (const t of S.pageResourceRefs(node).fonts) byTag.get(t)?.pages.add(i + 1); });
  return list;
}
function describeCS(S, o, mask) {
  const { L } = S; if (!o) return mask ? 'Image mask (1-bit)' : 'None / defined by the image codec';
  if (o instanceof L.PDFName) return o.decodeText();
  if (o instanceof L.PDFArray) {
    const it = S.arr(o), k = S.name(it[0]);
    if (k === 'ICCBased') { const d = S.dictOf(it[1]), n = d ? S.nv(d, 'N') : 0; return 'ICC profile (' + (n === 1 ? 'Gray' : n === 3 ? 'RGB' : n === 4 ? 'CMYK' : (n || '?') + ' channels') + ')'; }
    if (k === 'Indexed' || k === 'I') return 'Indexed palette (' + describeCS(S, it[1]) + ')';
    return k || 'Unknown';
  }
  return 'Unknown';
}
const csFamily = (d) => /CMYK/.test(d) ? 'CMYK' : /RGB/.test(d) ? 'RGB' : /Gray|Mask/.test(d) ? 'Grayscale' : /Indexed/.test(d) ? 'Indexed' : /Lab/.test(d) ? 'Lab' : /Separation|DeviceN/.test(d) ? 'Spot colour' : 'Other';
function scanImages(S) {
  const { L } = S, list = [];
  for (const [ref, obj] of S.objs()) {
    if (!(obj instanceof L.PDFStream) || S.nm(obj.dict, 'Subtype') !== 'Image') continue; const d = obj.dict;
    const f = S.get(d, 'Filter'), filters = f instanceof L.PDFArray ? S.arr(f).map(S.name) : [S.name(f)]; const mask = S.get(d, 'ImageMask') === L.PDFBool.True;
    list.push({ tag: ref.tag, w: S.nv(d, 'Width') || 0, h: S.nv(d, 'Height') || 0, bpc: mask ? 1 : S.nv(d, 'BitsPerComponent') || (filters.includes('DCTDecode') ? 8 : 0), cs: describeCS(S, S.get(d, 'ColorSpace'), mask), filter: filters.filter(Boolean).map(x => ({ DCTDecode: 'JPEG', FlateDecode: 'Flate', JPXDecode: 'JPEG 2000', CCITTFaxDecode: 'CCITT', JBIG2Decode: 'JBIG2', LZWDecode: 'LZW', RunLengthDecode: 'RLE' }[x] || x)).join(' + ') || 'raw', size: S.streamSize(obj), smask: d.has(S.N('SMask')), pages: new Set() });
  }
  const byTag = new Map(list.map(i => [i.tag, i])); S.pages().forEach((node, i) => { for (const t of S.pageResourceRefs(node).xobjs) byTag.get(t)?.pages.add(i + 1); });
  return list;
}
const pagesLabel = (set) => { const a = [...set].sort((x, y) => x - y); return a.length ? (a.length > 8 ? rangeText(a.slice(0, 40)) + (a.length > 40 ? '…' : '') : rangeText(a)) : '—'; };
function scanAnnots(S) {
  const counts = new Map(), perPage = [];
  S.pages().forEach((node, i) => { const a = S.get(node, 'Annots'); const m = {}; S.arr(a).forEach(x => { const t = S.nm(x, 'Subtype') || 'Unknown'; counts.set(t, (counts.get(t) || 0) + 1); m[t] = (m[t] || 0) + 1; }); perPage.push(m); });
  return { counts, perPage };
}
function scanAttachments(S) {
  const { L } = S, files = []; const seen = new Set();
  const add = (key, spec) => {
    const d = S.dictOf(spec); if (!d) return; const ef = S.get(d, 'EF'); const st = ef && (S.get(ef, 'UF') || S.get(ef, 'F')); if (!(st instanceof L.PDFStream) || seen.has(st)) return; seen.add(st);
    const name = S.str(S.get(d, 'UF')) || S.str(S.get(d, 'F')) || key || 'attachment'; const sd = st.dict; const params = S.get(sd, 'Params');
    files.push({ name: name.replace(/[\\/:*?"<>|]+/g, '_'), desc: S.str(S.get(d, 'Desc')) || '', mime: (S.nm(sd, 'Subtype') || '').replace('#2F', '/') || '', stream: st, size: params ? S.nv(params, 'Size') : undefined, stored: S.streamSize(st) });
  };
  const walk = (node, depth) => { if (!node || depth > 25) return; for (const k of S.arr(S.get(node, 'Kids'))) walk(k, depth + 1); const nm = S.get(node, 'Names'); if (nm instanceof L.PDFArray) { const a = nm.asArray(); for (let i = 0; i + 1 < a.length; i += 2) add(S.str(S.ctx.lookup(a[i])), S.ctx.lookup(a[i + 1])); } };
  walk(S.get(S.get(S.doc.catalog, 'Names'), 'EmbeddedFiles'), 0);
  S.pages().forEach((node) => S.arr(S.get(node, 'Annots')).forEach(a => { if (S.nm(a, 'Subtype') === 'FileAttachment') add(S.str(S.get(a, 'Contents')), S.get(a, 'FS')); }));
  return files;
}
function pageGeometry(S) {
  const { L } = S; const names = ['MediaBox', 'CropBox', 'BleedBox', 'TrimBox', 'ArtBox'];
  return S.pages().map((node, i) => {
    const boxes = {}; for (const k of names) { const a = S.inh(node, k); const v = a instanceof L.PDFArray ? S.nums(a) : null; if (v && v.length === 4 && v.every(x => x != null)) boxes[k] = v; }
    const mb = boxes.MediaBox || [0, 0, 612, 792], cb = boxes.CropBox || mb; const w = Math.abs(cb[2] - cb[0]), hh = Math.abs(cb[3] - cb[1]); const rot = normAngle(S.numv(S.inh(node, 'Rotate')) || 0); const uu = S.numv(S.get(node, 'UserUnit')) || 1;
    const vw = (rot % 180 ? hh : w) * uu, vh = (rot % 180 ? w : hh) * uu;
    return { i: i + 1, boxes, w: vw, h: vh, rot, uu, orient: Math.abs(vw - vh) < 1 ? 'Square' : vw > vh ? 'Landscape' : 'Portrait', paper: paperName(vw, vh) };
  });
}
const mm1 = (pt) => (pt / MM).toFixed(1);

/** Facts that don't need a full parse. */
function rawFacts(bytes) {
  const raw = latin1(bytes); const m = /%PDF-(\d\.\d)/.exec(raw.slice(0, 1024)); const facts = { header: m ? m[1] : 'unknown', eof: (raw.match(/%%EOF/g) || []).length, linearized: /\/Linearized\s+[\d.]/.test(raw.slice(0, 4096)), size: bytes.length };
  const em = /\/Encrypt\s+(\d+)\s+(\d+)\s+R/.exec(raw); let block = ''; if (em) { const r = new RegExp('(?:^|[\\r\\n\\s])' + em[1] + '\\s+' + em[2] + '\\s+obj([\\s\\S]{0,1500}?)endobj'); block = (r.exec(raw) || [, ''])[1]; } else { const d = /\/Encrypt\s*<<([\s\S]{0,1500}?)>>\s*(?:>>|\/|$)/.exec(raw); if (d) block = d[1]; }
  facts.encrypted = !!(em || /\/Encrypt\s*<</.test(raw));
  if (facts.encrypted && block) { const g = (re) => { const x = re.exec(block); return x ? x[1] : null; }; facts.enc = { V: +g(/\/V\s+(\d+)/), R: +g(/\/R\s+(\d+)/), Length: +g(/\/Length\s+(\d+)/) || null, P: g(/\/P\s+(-?\d+)/) != null ? parseInt(g(/\/P\s+(-?\d+)/), 10) : null, cfm: g(/\/CFM\s*\/(\w+)/), encMeta: !/\/EncryptMetadata\s+false/.test(block) }; }
  const xmp = /<pdfaid:part>(\d)<\/pdfaid:part>[\s\S]{0,200}?<pdfaid:conformance>(\w)</.exec(raw) || /pdfaid:part="(\d)"[\s\S]{0,80}?pdfaid:conformance="(\w)"/.exec(raw); facts.pdfa = xmp ? `PDF/A-${xmp[1]}${xmp[2].toLowerCase()}` : null; facts.pdfx = /pdfxid:GTS_PDFXVersion|\/GTS_PDFXVersion/.test(raw) ? 'PDF/X' : null;
  facts.js = (raw.match(/\/(JS|JavaScript)\b/g) || []).length; facts.sigs = (raw.match(/\/ByteRange\s*\[/g) || []).length;
  return facts;
}
function describeEnc(e) {
  if (!e) return 'Encrypted (details not readable)';
  const algo = e.V === 1 ? 'RC4 40-bit' : e.V === 2 ? 'RC4 ' + (e.Length || 128) + '-bit' : e.V === 4 ? (e.cfm === 'AESV2' ? 'AES-128' : e.cfm === 'V2' ? 'RC4 128-bit' : 'AES-128 / RC4') : e.V === 5 ? 'AES-256' + (e.R === 6 ? ' (PDF 2.0, revision 6)' : ' (revision 5)') : 'V' + e.V;
  return `${algo} · standard handler V${e.V} R${e.R}`;
}
function decodePerms(P) {
  if (P == null) return []; const b = (bit) => ((P >>> (bit - 1)) & 1) === 1;
  return [['Print', b(3)], ['Print high quality', b(12)], ['Modify content', b(4)], ['Copy / extract text', b(5)], ['Add / edit annotations', b(6)], ['Fill forms', b(9)], ['Accessibility extraction', b(10)], ['Assemble pages', b(11)]];
}
async function inspectBasics(bytes, doc) {
  const f = rawFacts(bytes), L = await PL(); const hasXmp = doc.catalog.has(L.PDFName.of('Metadata'));
  return [['File size', fmtBytes(bytes.length)], ['PDF version', f.header], ['Pages', doc.getPageCount()], ['Encrypted', f.encrypted ? 'yes' : 'no'], ['Embedded XMP metadata', hasXmp ? 'yes' : 'no']];
}

/* ---------- inspector tools ---------- */
function versionTool(root) {
  inspectShell(root, async (pdf, body) => {
    const f = rawFacts(pdf.bytes), S = pdf.S, L = S?.L; const rows = [['File size', fmtBytes(f.size)], ['Version in file header', 'PDF ' + f.header]];
    if (S) {
      const cv = S.nm(S.doc.catalog, 'Version'); if (cv) rows.push(['Version in document catalog', 'PDF ' + cv + ' (overrides the header)']);
      rows.push(['Pages', S.doc.getPageCount()]);
      const mi = S.get(S.doc.catalog, 'MarkInfo'), tagged = (mi && S.get(mi, 'Marked') === L.PDFBool.True) || S.doc.catalog.has(S.N('StructTreeRoot')); rows.push(['Tagged (accessible structure)', tagged ? 'yes' : 'no']);
      const lang = S.str(S.get(S.doc.catalog, 'Lang')); if (lang) rows.push(['Document language', lang]);
      const info = S.get(S.ctx.trailerInfo, 'Info') || S.ctx.lookup(S.ctx.trailerInfo.Info); const dd = S.dictOf(info);
      if (dd) { const pr = S.str(S.get(dd, 'Producer')), cr = S.str(S.get(dd, 'Creator')); if (cr) rows.push(['Created with', cr]); if (pr) rows.push(['Produced by', pr]); }
      rows.push(['Form fields (AcroForm)', S.doc.catalog.has(S.N('AcroForm')) ? 'yes' : 'no']);
    } else rows.push(['Structure', 'Could not be parsed (probably encrypted with compressed objects)']);
    rows.push(['Fast web view (linearized)', f.linearized ? 'yes' : 'no'], ['Incremental updates', Math.max(0, f.eof - 1) ? `${f.eof - 1} (saved ${f.eof} times)` : 'none'], ['PDF/A', f.pdfa || 'not declared'], ['PDF/X', f.pdfx || 'not declared'], ['JavaScript references', f.js], ['Digital signatures', f.sigs]);
    rows.push(['Encryption', f.encrypted ? describeEnc(f.enc) : 'none']);
    body.append(kv(rows));
    if (f.encrypted && f.enc && f.enc.P != null) body.append(h('b', {}, 'Permissions granted to users who open it with the user password'), table(['Permission', 'Allowed'], decodePerms(f.enc.P).map(([k, v]) => [k, v ? 'yes' : 'no'])));
  }, { allowRawOnly: true });
}

function fontsTool(root) {
  inspectShell(root, async (pdf, body) => {
    const list = scanFonts(pdf.S).sort((a, b) => a.name.localeCompare(b.name)); if (!list.length) return body.append(note('No fonts found: this PDF may contain only images.'));
    const emb = list.filter(f => f.embedded).length, std = list.filter(f => f.std).length, miss = list.length - emb - std;
    body.append(stats([['Fonts', list.length], ['Embedded', emb], ['Standard (built into viewers)', std], ['Not embedded', miss]]),
      miss ? note('Fonts that are not embedded are substituted by the viewer, so the text may look different on other devices.') : '',
      table(['Font', 'Type', 'Status', 'Subset', 'Encoding', 'Pages'], list.map(f => [f.name, f.subtype, f.embedded ? 'Embedded' : f.std ? 'Standard font (not embedded)' : 'Not embedded: substituted', f.subset ? 'yes' : f.embedded ? 'no (full font)' : '—', f.enc || '—', pagesLabel(f.pages)])));
  });
}

function colorSpaceTool(root) {
  inspectShell(root, async (pdf, body) => {
    const S = pdf.S, imgs = scanImages(S), an = scanAnnots(S), fam = new Map();
    imgs.forEach(i => { const k = csFamily(i.cs), v = fam.get(k) || { n: 0, b: 0 }; v.n++; v.b += i.size; fam.set(k, v); });
    // vector / text colour operators in page content streams (first 150 pages)
    const ops = { RGB: 0, Gray: 0, CMYK: 0 }; let budget = 40e6; const { L } = S;
    S.pages().slice(0, 150).forEach(node => { const c = S.get(node, 'Contents'); const parts = c instanceof L.PDFArray ? S.arr(c) : [c]; for (const st of parts) { if (!(st instanceof L.PDFStream) || budget < 0) continue; try { const t = latin1(L.decodePDFRawStream(st).decode()); budget -= t.length; ops.RGB += (t.match(/(?:^|\s)(?:rg|RG)(?=\s|$)/g) || []).length; ops.Gray += (t.match(/(?:^|\s)[gG](?=\s|$)/g) || []).length; ops.CMYK += (t.match(/(?:^|\s)[kK](?=\s|$)/g) || []).length; } catch {} } });
    body.append(stats([['Images', imgs.length], ['Colour spaces used by images', fam.size], ['Annotations', [...an.counts.values()].reduce((a, b) => a + b, 0)]]));
    if (imgs.length) body.append(h('b', {}, 'Image colour spaces'), table(['Family', 'Images', 'Stored size'], [...fam].sort((a, b) => b[1].b - a[1].b).map(([k, v]) => [k, v.n, fmtBytes(v.b)])),
      h('b', {}, 'Images'), table(['#', 'Pages', 'Size (px)', 'Colour space', 'Bits', 'Compression', 'Alpha', 'Stored'], imgs.sort((a, b) => b.size - a.size).slice(0, 200).map((i, k) => [k + 1, pagesLabel(i.pages), `${i.w}×${i.h}`, i.cs, i.bpc || '—', i.filter, i.smask ? 'yes' : '—', fmtBytes(i.size)])));
    else body.append(note('No embedded raster images. The PDF is vector/text only.'));
    body.append(h('b', {}, 'Colour operators in page content (text and vector art)'), table(['Colour model', 'Operations'], Object.entries(ops).map(([k, v]) => [k, v])));
    if (an.counts.size) body.append(h('b', {}, 'Annotation types'), table(['Type', 'Count'], [...an.counts].sort((a, b) => b[1] - a[1])));
  });
}

function attachmentsTool(root) {
  inspectShell(root, async (pdf, body, err) => {
    const files = scanAttachments(pdf.S); if (!files.length) return body.append(note('No embedded files or file-attachment annotations were found.'));
    const getData = (f) => { try { return pdf.S.L.decodePDFRawStream(f.stream).decode(); } catch { throw new Error('Could not decode ' + f.name + ' (the PDF may be encrypted).'); } };
    const act1 = (f) => button('Download', () => { try { download(new Blob([getData(f)], { type: f.mime || 'application/octet-stream' }), f.name); } catch (e) { err.textContent = e.message; } }, 'sm');
    body.append(table(['File', 'Type', 'Size', 'Description', ''], files.map(f => [f.name, f.mime || '—', fmtBytes(f.size ?? f.stored), f.desc || '—', act1(f)])),
      actions(files.length > 1 ? button('Download all as ZIP', async () => { try { download(await zipBlob(files.map(f => ({ name: f.name, data: getData(f) }))), pdf.name + '-attachments.zip'); } catch (e) { err.textContent = e.message; } }, 'primary') : null));
  });
}

function pageDimsTool(root) {
  inspectShell(root, async (pdf, body) => {
    const g = pageGeometry(pdf.S); const same = g.every(p => Math.abs(p.w - g[0].w) < 1 && Math.abs(p.h - g[0].h) < 1);
    body.append(note(same ? `All ${g.length} page${g.length === 1 ? '' : 's'} are ${g[0].paper} (${mm1(g[0].w)} × ${mm1(g[0].h)} mm), ${g[0].orient.toLowerCase()}.` : `${g.length} pages with mixed sizes.`),
      table(['Page', 'Size (pt)', 'Size (mm)', 'Size (in)', 'Paper', 'Orientation', 'Rotation', 'Boxes defined'], g.map(p => [p.i, `${p.w.toFixed(1)} × ${p.h.toFixed(1)}`, `${mm1(p.w)} × ${mm1(p.h)}`, `${(p.w / 72).toFixed(2)} × ${(p.h / 72).toFixed(2)}`, p.paper, p.orient, p.rot + '°', Object.keys(p.boxes).join(', ')])));
    const withBoxes = g.filter(p => Object.keys(p.boxes).length > 1).slice(0, 30);
    if (withBoxes.length) body.append(h('b', {}, 'Box coordinates (first pages)'), table(['Page', 'Box', 'x1 y1 x2 y2 (pt)'], withBoxes.flatMap(p => Object.entries(p.boxes).map(([k, v]) => [p.i, k, v.map(x => +x.toFixed(2)).join('  ')]))));
  });
}

function pageCounterTool(root) {
  inspectShell(root, async (pdf, body) => {
    const g = pageGeometry(pdf.S), groups = new Map(); g.forEach(p => { const k = `${p.paper} · ${p.orient} (${mm1(p.w)} × ${mm1(p.h)} mm)`; (groups.get(k) || groups.set(k, []).get(k)).push(p.i); });
    body.append(h('div', { class: 'big', style: { fontSize: '44px', fontWeight: '700' } }, g.length + (g.length === 1 ? ' page' : ' pages')),
      stats([['Paper sizes', groups.size], ['Landscape', g.filter(p => p.orient === 'Landscape').length], ['Portrait', g.filter(p => p.orient === 'Portrait').length], ['Rotated', g.filter(p => p.rot).length]]),
      table(['Paper size & orientation', 'Pages', 'Which pages'], [...groups].map(([k, v]) => [k, v.length, rangeText(v).slice(0, 200)])));
  });
}

function structureTool(root) {
  inspectShell(root, async (pdf, body) => {
    const S = pdf.S, { L } = S, f = rawFacts(pdf.bytes), cat = S.doc.catalog, g = pageGeometry(S), fonts = scanFonts(S), imgs = scanImages(S), an = scanAnnots(S), att = scanAttachments(S);
    let fields = 0; try { fields = S.doc.getForm().getFields().length; } catch {}
    const outl = S.get(cat, 'Outlines'), mi = S.get(cat, 'MarkInfo'); const objCount = S.objs().length; const info = S.dictOf(S.ctx.lookup(S.ctx.trailerInfo.Info));
    const infoV = (k) => info ? (S.str(S.get(info, k)) || '') : '';
    body.append(h('b', {}, 'Document'), kv([['PDF version', f.header], ['File size', fmtBytes(f.size)], ['Objects', objCount.toLocaleString()], ['Pages', g.length], ['Page sizes', [...new Set(g.map(p => p.paper))].join(', ')], ['Encryption', f.encrypted ? describeEnc(f.enc) : 'none'], ['Linearized (fast web view)', f.linearized ? 'yes' : 'no'], ['Created with', infoV('Creator') || '—'], ['Producer', infoV('Producer') || '—'], ['Title', infoV('Title') || '—'], ['Author', infoV('Author') || '—'], ['Language', S.str(S.get(cat, 'Lang')) || '—']]),
      h('b', {}, 'Content'), kv([['Fonts', `${fonts.length} (${fonts.filter(x => x.embedded).length} embedded)`], ['Images', `${imgs.length}` + (imgs.length ? ` (${[...new Set(imgs.map(i => csFamily(i.cs)))].join(', ')})` : '')], ['Annotations', [...an.counts].map(([k, v]) => `${k}: ${v}`).join(', ') || 'none'], ['Embedded files', att.length], ['Form fields', fields], ['Bookmarks (outline)', outl ? 'yes' : 'no'], ['Layers (optional content)', cat.has(S.N('OCProperties')) ? 'yes' : 'no'], ['Page labels', cat.has(S.N('PageLabels')) ? 'yes' : 'no'], ['Named destinations', (cat.has(S.N('Dests')) || S.get(S.get(cat, 'Names'), 'Dests')) ? 'yes' : 'no']]),
      h('b', {}, 'Quality & safety'), kv([['Tagged / accessible', (mi && S.get(mi, 'Marked') === L.PDFBool.True) || cat.has(S.N('StructTreeRoot')) ? 'yes' : 'no'], ['PDF/A', f.pdfa || 'not declared'], ['JavaScript references', f.js], ['Digital signatures', f.sigs], ['Incremental updates', Math.max(0, f.eof - 1)], ['XMP metadata', cat.has(S.N('Metadata')) ? 'yes' : 'no']]));
  });
}

function sizeAnalyzerTool(root) {
  inspectShell(root, async (pdf, body) => {
    const S = pdf.S, { L, N } = S; const fontFiles = new Set(), content = new Set(); const pages = S.pages();
    for (const [, o] of S.objs()) if (o instanceof L.PDFDict) for (const k of ['FontFile', 'FontFile2', 'FontFile3']) { const v = o.get(N(k)); if (v instanceof L.PDFRef) fontFiles.add(v.tag); }
    const pageContent = pages.map(node => { const c = node.get(N('Contents')); const refs = c instanceof L.PDFArray ? c.asArray() : [c]; let sum = 0; refs.forEach(r => { if (r instanceof L.PDFRef) { content.add(r.tag); const st = S.ctx.lookup(r); if (st && st.dict) sum += S.streamSize(st); } }); return sum; });
    const cats = { images: ['Images', 0, 0], fonts: ['Fonts', 0, 0], content: ['Page content (text and vector drawing)', 0, 0], forms: ['Reusable graphics (form XObjects)', 0, 0], embedded: ['Embedded files', 0, 0], meta: ['Metadata (XMP)', 0, 0], icc: ['Colour profiles', 0, 0], other: ['Other streams (maps, object streams…)', 0, 0] };
    const big = []; let sum = 0;
    for (const [ref, o] of S.objs()) {
      if (!(o instanceof L.PDFStream)) continue; const d = o.dict, sz = S.streamSize(o), sub = S.nm(d, 'Subtype'), ty = S.nm(d, 'Type'); sum += sz;
      const k = sub === 'Image' ? 'images' : fontFiles.has(ref.tag) ? 'fonts' : content.has(ref.tag) ? 'content' : sub === 'Form' ? 'forms' : ty === 'EmbeddedFile' ? 'embedded' : ty === 'Metadata' ? 'meta' : (!ty && d.has(N('N'))) ? 'icc' : 'other';
      cats[k][1]++; cats[k][2] += sz; big.push({ k, sz, tag: ref.tag, w: S.nv(d, 'Width'), h: S.nv(d, 'Height') });
    }
    const total = pdf.bytes.length, overhead = Math.max(0, total - sum); const pct = (v) => (v / total * 100).toFixed(1) + '%';
    const images = scanImages(S), imgBy = new Map(images.map(i => [i.tag, i.size]));
    const perPage = pages.map((node, i) => { let im = 0; for (const t of S.pageResourceRefs(node).xobjs) im += imgBy.get(t) || 0; return { p: i + 1, content: pageContent[i], images: im, total: pageContent[i] + im }; });
    const top = Object.entries(cats).sort((a, b) => b[1][2] - a[1][2])[0];
    body.append(stats([['File size', fmtBytes(total)], ['Pages', pages.length], ['Average per page', fmtBytes(total / Math.max(1, pages.length))], ['Largest part', top[1][0].split(' (')[0] + ' ' + pct(top[1][2])]]),
      table(['What', 'Items', 'Size', 'Share of file'], [...Object.values(cats).filter(c => c[1]).sort((a, b) => b[2] - a[2]).map(c => [c[0], c[1], fmtBytes(c[2]), pct(c[2])]), ['Structure, cross-references and overhead', '—', fmtBytes(overhead), pct(overhead)]]),
      h('b', {}, 'Largest individual items'), table(['Kind', 'Object', 'Detail', 'Size'], big.sort((a, b) => b.sz - a.sz).slice(0, 12).map(b => [cats[b.k][0].split(' (')[0], b.tag, b.w ? `${b.w}×${b.h} px` + (images.find(i => i.tag === b.tag) ? ', pages ' + pagesLabel(images.find(i => i.tag === b.tag).pages) : '') : '', fmtBytes(b.sz)])),
      h('b', {}, 'Heaviest pages (content + images used, shared images counted on each page)'), table(['Page', 'Content', 'Images', 'Total'], perPage.sort((a, b) => b.total - a.total).slice(0, 12).map(p => [p.p, fmtBytes(p.content), fmtBytes(p.images), fmtBytes(p.total)])),
      note(cats.images[2] / total > 0.6 ? 'Images dominate this file. Compress PDF (strong mode) or downscale the source images to shrink it.' : cats.fonts[2] / total > 0.3 ? 'Embedded fonts take a large share. Re-export with font subsetting if you can.' : 'Sizes are the stored (compressed) bytes of each stream.'));
  });
}

/* =====================================================================
   HTML / Markdown / Word -> PDF
   ===================================================================== */
const BASE_CSS = 'html{background:#fff}body{margin:0;color:#111;font:14px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,"Noto Sans",sans-serif;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #bbb;padding:4px 8px;vertical-align:top}pre{background:#f4f4f5;padding:10px 12px;border-radius:6px;overflow:auto;white-space:pre-wrap}code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92em}blockquote{margin:1em 0;padding:.1em 1em;border-left:4px solid #ccc;color:#444}h1,h2,h3{line-height:1.25;break-after:avoid}hr{border:0;border-top:1px solid #ccc}a{color:#1d4ed8}';
function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,iframe,frame,object,embed,link,meta,base,form,input,button,select,textarea,noscript,audio,video,source').forEach(e => e.remove());
  doc.querySelectorAll('*').forEach(el => { for (const a of [...el.attributes]) { const n = a.name.toLowerCase(), v = a.value.trim().toLowerCase(); if (n.startsWith('on') || ((n === 'href' || n === 'src' || n === 'xlink:href' || n === 'action' || n === 'formaction') && /^(javascript|vbscript|data:text\/html)/.test(v))) el.removeAttribute(a.name); } });
  doc.querySelectorAll('style').forEach(s => { s.textContent = s.textContent.replace(/@import[^;]*;?/gi, ''); });
  return { head: [...doc.head.querySelectorAll('style')].map(s => s.outerHTML).join('\n'), body: doc.body.innerHTML };
}
async function canvasToPdfBlob(canvas, [pw, ph]) {
  const doc = await newDoc(); const sliceH = Math.floor(canvas.width * ph / pw), x = canvas.getContext('2d'); let y = 0;
  const findBreak = (end) => { for (let r = end; r > Math.max(y + sliceH * 0.55, end - sliceH * 0.14); r--) { const d = x.getImageData(0, r, canvas.width, 1).data; let ok = true; for (let i = 0; i < d.length; i += 16) if (d[i] < 246 || d[i + 1] < 246 || d[i + 2] < 246) { ok = false; break; } if (ok) return r; } return end; };
  while (y < canvas.height - 1) {
    let end = Math.min(canvas.height, y + sliceH); if (end < canvas.height) end = findBreak(end);
    const c = mkCanvas(canvas.width, end - y), cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(canvas, 0, y, canvas.width, end - y, 0, 0, canvas.width, end - y);
    const jb = await canvasToBlob(c, 'image/jpeg', 0.92), img = await doc.embedJpg(new Uint8Array(await jb.arrayBuffer())), dh = (end - y) * pw / canvas.width;
    doc.addPage([pw, ph]).drawImage(img, { x: 0, y: ph - dh, width: pw, height: dh }); y = end;
  }
  return saveDoc(doc);
}
/** Preview + two ways to get a PDF: browser print (selectable text) or direct image-based download. */
function htmlPdfPanel(name, css = '') {
  const paper = select([['A4', 'A4'], ['Letter', 'Letter']], 'A4'); const frame = h('iframe', { sandbox: 'allow-same-origin allow-modals', style: { border: '0', display: 'block', background: '#fff', maxWidth: 'none', width: '794px', height: '600px' } });
  const wrap = h('div', { style: { overflow: 'auto', border: '1px solid var(--border)', borderRadius: '8px', background: '#fff', maxHeight: '68vh' } }, frame); const err = errorBox(); const res = resultArea(); let cur = { head: '', body: '' };
  const docHtml = () => `<!doctype html><html><head><meta charset="utf-8"><style>@page{size:${paper.value};margin:16mm}${BASE_CSS}#doc{padding:16mm}@media print{#doc{padding:0}}${css}</style>${cur.head}</head><body><div id="doc">${cur.body}</div></body></html>`;
  const fit = () => { try { frame.style.height = frame.contentDocument.documentElement.scrollHeight + 'px'; } catch {} };
  frame.addEventListener('load', fit);
  const set = (parts) => { cur = parts; frame.style.width = (paper.value === 'A4' ? 794 : 816) + 'px'; frame.srcdoc = docHtml(); };
  paper.addEventListener('change', () => set(cur));
  const print = button('Print / Save as PDF (selectable text)', () => { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { err.textContent = 'Printing is blocked here: ' + e.message; } }, 'primary');
  const direct = act('Download PDF (image-based)', async () => {
    const h2c = await lib.html2canvas(); const d = frame.contentDocument; fit(); await sleep(50);
    const canvas = await h2c(d.documentElement, { scale: 2, backgroundColor: '#ffffff', useCORS: true, logging: false, windowWidth: frame.clientWidth, windowHeight: d.documentElement.scrollHeight, scrollX: 0, scrollY: 0 });
    const blob = await canvasToPdfBlob(canvas, paper.value === 'A4' ? PAPERS.A4 : PAPERS.Letter); res.show(blob, name + '.pdf', 'Each page is an image of the rendered content (text is not selectable). Use “Print / Save as PDF” for selectable text.');
  }, err, '');
  const el = h('div', { style: { display: 'flex', flexDirection: 'column', gap: '12px' } }, row(field('Paper', paper)), wrap, actions(print, direct), note('“Print / Save as PDF” opens your browser’s print dialog: choose “Save as PDF” as the destination for a crisp PDF with real text. The download button builds the PDF directly but as page images.'), err, res.host);
  return { el, set };
}
const MD_CSS = 'body{font-size:15px}h1{font-size:2em;border-bottom:1px solid #ddd;padding-bottom:.2em}h2{font-size:1.5em;border-bottom:1px solid #eee;padding-bottom:.2em}pre code{white-space:pre-wrap}img{max-width:100%}';

function markdownTool(root) {
  const SAMPLE = '# Hello PDF\n\nWrite **Markdown** on the left and the preview updates. It works in any language: こんにちは, Здравствуйте, مرحبا.\n\n## Features\n\n- Headings, lists and tables\n- `inline code` and code blocks\n- Links and images\n\n| Item | Qty |\n|------|-----|\n| Apples | 3 |\n| Pears | 5 |\n\n> Quotes look good too.\n\n```js\nconsole.log("hello");\n```\n';
  const ta = textarea({ value: SAMPLE, rows: 16 }); const panel2 = htmlPdfPanel('document', MD_CSS); const err = errorBox();
  const update = async () => { try { err.textContent = ''; const marked = await lib.marked(); panel2.set(sanitizeHtml(marked.parse(ta.value || ''))); } catch (e) { err.textContent = e.message; } };
  let t; ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(update, 250); });
  const file = h('input', { type: 'file', accept: '.md,.markdown,.txt,text/markdown,text/plain', onchange: async (e) => { const f = e.target.files[0]; if (f) { ta.value = await f.text(); update(); } } });
  root.append(cols(field('Markdown', ta), field('Or open a file', file)), err, panel2.el); update();
}
function htmlTool(root) {
  const SAMPLE = '<h1>Invoice #1042</h1>\n<p>Thank you for your business. Details below.</p>\n<table>\n<tr><th>Item</th><th>Price</th></tr>\n<tr><td>Design work</td><td>$1,200</td></tr>\n<tr><td>Hosting</td><td>$80</td></tr>\n</table>\n<p><em>Scripts, forms and event handlers are removed for safety.</em></p>';
  const ta = textarea({ value: SAMPLE, rows: 14 }); const panel2 = htmlPdfPanel('page');
  const update = () => panel2.set(sanitizeHtml(ta.value)); let t; ta.addEventListener('input', () => { clearTimeout(t); t = setTimeout(update, 250); });
  const file = h('input', { type: 'file', accept: '.html,.htm,text/html', onchange: async (e) => { const f = e.target.files[0]; if (f) { ta.value = await f.text(); update(); } } });
  root.append(cols(field('HTML', ta), field('Or open a file', file)), panel2.el); update();
}
function docxTool(root) {
  const panel2 = htmlPdfPanel('document', ''); const err = errorBox(); const msg = h('p', { class: 'note' }); const holder = h('div', { class: 'hidden' }, panel2.el);
  root.append(fileDrop({ accept: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document', label: 'Drop a Word document (.docx)', onFiles: async ([f]) => {
    err.textContent = ''; try {
      const mammoth = await lib.mammoth(); const r = await mammoth.convertToHtml({ arrayBuffer: await f.arrayBuffer() }); panel2.set(sanitizeHtml(r.value)); holder.classList.remove('hidden');
      msg.textContent = `${f.name}: converted.` + (r.messages.length ? ` ${r.messages.length} formatting note(s): complex features such as text boxes or special fonts may differ.` : '');
    } catch (e) { err.textContent = 'Could not read this file as DOCX (' + (e.message || 'error') + '). Old .doc files are not supported: save as .docx first.'; }
  } }), err, msg, holder);
}

/* ---------- text to PDF ---------- */
function wrapPlain(font, size, text, maxW) {
  const lead = (/^\s*/.exec(text) || [''])[0], words = text.slice(lead.length).split(/(\s+)/), lines = []; let line = lead;
  const wd = (s) => font.widthOfTextAtSize(s, size);
  for (const w of words) {
    if (!w) continue; if (wd(line + w) <= maxW) { line += w; continue; }
    if (/^\s+$/.test(w)) { continue; }
    if (line.trim()) { lines.push(line.replace(/\s+$/, '')); line = lead; }
    if (wd(line + w) <= maxW) line += w; else { for (const ch of w) { if (wd(line + ch) > maxW && line.trim()) { lines.push(line); line = lead; } line += ch; } }
  }
  lines.push(line.replace(/\s+$/, '')); return lines;
}
function textToPdfTool(root) {
  const SAMPLE = 'Meeting notes\n=============\n\nAttendees: Ada, Grace, Linus\n\n1. Review last week\n2. Plan the release\n   - Freeze on Friday\n   - Announce on Monday\n\nThis paragraph is long enough to show how the text wraps neatly onto the next line, keeping the margins and line spacing consistent across every page of the document.';
  const ta = textarea({ value: SAMPLE, rows: 14 }); const res = resultArea(); const err = errorBox();
  const font = select([['Helvetica', 'Helvetica (sans)'], ['TimesRoman', 'Times (serif)'], ['Courier', 'Courier (monospace)']], 'Helvetica'), size = num(11, { min: 6, max: 40 }), lh = num(1.4, { min: 1, max: 3, step: 0.1 }), paper = select(paperChoices(['A4', 'Letter', 'Legal', 'A5']), 'A4'), margin = num(20, { min: 5, max: 60 }); const land = checkbox('Landscape', false), nums = checkbox('Page numbers', true);
  const file = h('input', { type: 'file', accept: '.txt,.log,.csv,.md,text/plain', onchange: async (e) => { const f = e.target.files[0]; if (f) ta.value = await f.text(); } });
  const run = act('Create PDF', async () => {
    const L = await PL(); const doc = await newDoc(); const f = await doc.embedFont(L.StandardFonts[font.value]); let [pw, ph] = PAPERS[paper.value]; if (land.checked) [pw, ph] = [ph, pw];
    const m = (+margin.value || 20) * MM, sz = +size.value || 11, step = sz * (+lh.value || 1.4); const cache = new Map(); let bad = 0;
    const clean = (s) => [...s.replace(/\t/g, '    ').replace(/\r/g, '')].map(c => { if (cache.has(c)) return cache.get(c); let r = c; try { f.encodeText(c); } catch { r = '?'; bad++; } cache.set(c, r); return r; }).join('');
    let page = doc.addPage([pw, ph]), y = ph - m - sz;
    for (const para of ta.value.replace(/\r\n?/g, '\n').split('\n')) {
      const lines = para.trim() ? wrapPlain(f, sz, clean(para), pw - 2 * m) : [''];
      for (const l of lines) { if (y < m) { page = doc.addPage([pw, ph]); y = ph - m - sz; } if (l) page.drawText(l, { x: m, y, size: sz, font: f }); y -= step; }
    }
    if (nums.checked) { const pages = doc.getPages(); pages.forEach((p, i) => { const t = `${i + 1} / ${pages.length}`; p.drawText(t, { x: (pw - f.widthOfTextAtSize(t, 9)) / 2, y: m / 2.2, size: 9, font: f, color: L.rgb(0.4, 0.4, 0.4) }); }); }
    res.show(await saveDoc(doc), 'text.pdf', `${doc.getPageCount()} page${doc.getPageCount() === 1 ? '' : 's'}.` + (bad ? ` ${bad} character(s) outside this font's alphabet were replaced with “?”. For other scripts use Markdown to PDF.` : ''));
  }, err);
  root.append(cols(field('Text', ta), field('Or open a text file', file)), panel(row(field('Font', font), field('Size (pt)', size), field('Line spacing', lh), field('Paper', paper), field('Margin (mm)', margin), land, nums)), err, actions(run), res.host);
}

/* ---------- PPTX -> PDF ---------- */
const REL_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
function resolvePath(base, target) { if (target.startsWith('/')) return target.slice(1); const parts = base.split('/'); parts.pop(); for (const seg of target.split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); } return parts.join('/'); }
function pptxTool(root) {
  const res = resultArea(); const err = errorBox(); const prog = progressNote();
  root.append(fileDrop({ accept: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation', label: 'Drop a PowerPoint file (.pptx)', onFiles: async ([file]) => {
    err.textContent = ''; res.clear(); try {
      const JSZip = await lib.jszip(), L = await PL(); const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const xml = async (p) => { const f = zip.file(p); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null; };
      const kids = (el, ln) => [...el.children].filter(c => c.localName === ln), first = (el, ln) => el && [...el.children].find(c => c.localName === ln), all = (el, ln) => el ? [...el.getElementsByTagNameNS('*', ln)] : [];
      const readRels = async (p) => { const d = await xml(p.replace(/([^/]+)$/, '_rels/$1.rels')); const m = new Map(); if (d) all(d, 'Relationship').forEach(r => m.set(r.getAttribute('Id'), { type: r.getAttribute('Type') || '', target: r.getAttribute('Target') || '', mode: r.getAttribute('TargetMode') })); return m; };
      const pres = await xml('ppt/presentation.xml'); if (!pres) throw new Error('This does not look like a .pptx file (is it an old .ppt?).');
      const sz = all(pres, 'sldSz')[0]; const W = (+sz.getAttribute('cx')) / 12700, H = (+sz.getAttribute('cy')) / 12700; const prels = await readRels('ppt/presentation.xml');
      const slides = all(pres, 'sldId').map(e => prels.get(e.getAttributeNS(REL_NS, 'id'))).filter(Boolean).map(r => resolvePath('ppt/presentation.xml', r.target)); if (!slides.length) throw new Error('No slides found in this file.');
      const out = await newDoc(); const fonts = { r: await out.embedFont(L.StandardFonts.Helvetica), b: await out.embedFont(L.StandardFonts.HelveticaBold) }; const imgCache = new Map(); let skipped = 0;
      const xf = (el, isFrame) => { const x = isFrame ? first(el, 'xfrm') : first(first(el, 'spPr'), 'xfrm'); if (!x) return null; const o = first(x, 'off'), e = first(x, 'ext'); if (!o || !e) return null; return { x: +o.getAttribute('x') / 12700, y: +o.getAttribute('y') / 12700, w: +e.getAttribute('cx') / 12700, h: +e.getAttribute('cy') / 12700 }; };
      const hexOf = (el) => { const c = all(el, 'srgbClr')[0]; return c ? '#' + c.getAttribute('val') : null; };
      const lum = (hex) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16 & 255) * 0.299 + (n >> 8 & 255) * 0.587 + (n & 255) * 0.114) / 255; };
      const phKey = (sp) => { const nv = first(first(sp, 'nvSpPr'), 'nvPr'); const ph = first(nv, 'ph'); return ph ? { type: ph.getAttribute('type') || 'body', idx: ph.getAttribute('idx') } : null; };
      const phMap = (d) => { const m = new Map(); if (!d) return m; all(d, 'sp').forEach(sp => { const k = phKey(sp), r = xf(sp); if (k && r) { if (k.idx) m.set('i' + k.idx, r); m.set('t' + k.type, r); } }); return m; };
      const getImage = async (path) => {
        if (imgCache.has(path)) return imgCache.get(path); const f = zip.file(path); let img = null;
        if (f) { const b = await f.async('uint8array'); try { if (b[0] === 0x89 && b[1] === 0x50) img = await out.embedPng(b); else if (b[0] === 0xff && b[1] === 0xd8) img = await out.embedJpg(b); else { const bmp = await createImageBitmap(new Blob([b])); const c = mkCanvas(bmp.width, bmp.height); c.getContext('2d').drawImage(bmp, 0, 0); img = await out.embedPng(new Uint8Array(await (await canvasToBlob(c, 'image/png')).arrayBuffer())); } } catch { img = null; } }
        imgCache.set(path, img); return img;
      };
      for (let si = 0; si < slides.length; si++) {
        prog.set(`Converting slide ${si + 1} of ${slides.length}…`); const sd = await xml(slides[si]); if (!sd) continue; const srels = await readRels(slides[si]);
        const layoutRel = [...srels.values()].find(r => /slideLayout$/.test(r.type)); const layoutPath = layoutRel ? resolvePath(slides[si], layoutRel.target) : null; const lrels = layoutPath ? await readRels(layoutPath) : new Map(); const masterRel = [...lrels.values()].find(r => /slideMaster$/.test(r.type));
        const lmap = phMap(layoutPath ? await xml(layoutPath) : null), mmap = phMap(masterRel ? await xml(resolvePath(layoutPath, masterRel.target)) : null);
        const page = out.addPage([W, H]); const bg = first(first(sd.documentElement, 'cSld'), 'bg'); const bgHex = bg ? hexOf(bg) : null; if (bgHex) page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: hex2rgb(bgHex, L.rgb) });
        const defText = bgHex && lum(bgHex) < 0.4 ? '#ffffff' : '#000000';
        const tree = all(sd.documentElement, 'spTree')[0];
        const drawText = (txBody, r, ph, parentFillHex) => {
          if (!txBody) return; const bodyPr = first(txBody, 'bodyPr'), anchor = bodyPr && bodyPr.getAttribute('anchor'); const paras = kids(txBody, 'p').map(p => {
            const runs = []; let bold = false, szv = null, color = null; const pPr = first(p, 'pPr'); const algn = pPr && pPr.getAttribute('algn'); const bu = pPr && first(pPr, 'buChar');
            for (const c of p.children) { if (c.localName === 'r' || c.localName === 'fld') { const t = first(c, 't'); const rp = first(c, 'rPr'); runs.push(t ? t.textContent : ''); if (rp) { if (szv == null && rp.getAttribute('sz')) szv = +rp.getAttribute('sz') / 100; if (rp.getAttribute('b') === '1') bold = true; if (!color) color = hexOf(rp); } } else if (c.localName === 'br') runs.push('\n'); }
            const end = first(p, 'endParaRPr'); if (szv == null && end && end.getAttribute('sz')) szv = +end.getAttribute('sz') / 100;
            return { text: runs.join(''), bold, sz: szv, color, algn, bullet: bu ? (bu.getAttribute('char') || '•') : null };
          }).filter(p => p.text.length || true);
          const baseSz = ph ? (/title/i.test(ph.type) ? 32 : ph.type === 'subTitle' ? 22 : 18) : 16; const innerW = Math.max(20, r.w - 14.4);
          const layout = (k) => { let total = 0; const items = paras.map(p => { const f = p.bold || (ph && /title/i.test(ph.type)) ? fonts.b : fonts.r, s = Math.max(5, (p.sz || baseSz) * k); const txt = (p.bullet ? '• ' : '') + safeText(f, p.text.replace(/\n/g, ' ')); const lines = txt.trim() ? wrapLines(txt, (x) => f.widthOfTextAtSize(x, s), innerW) : ['']; total += lines.length * s * 1.2 + s * 0.35; return { p, f, s, lines }; }); return { items, total }; };
          let k = 1, lay = layout(k); if (r.h > 0 && lay.total > r.h) { k = Math.max(0.45, r.h / lay.total); lay = layout(k); }
          let y = anchor === 'ctr' ? r.y + Math.max(0, (r.h - lay.total) / 2) : anchor === 'b' ? r.y + Math.max(0, r.h - lay.total) : r.y + 3.6;
          for (const it of lay.items) { for (const l of it.lines) { y += it.s * 1.2; if (!l) continue; const w = it.f.widthOfTextAtSize(l, it.s), x = it.p.algn === 'ctr' ? r.x + (r.w - w) / 2 : it.p.algn === 'r' ? r.x + r.w - 7.2 - w : r.x + 7.2; page.drawText(l, { x, y: H - y + it.s * 0.25, size: it.s, font: it.f, color: hex2rgb(it.p.color || parentFillHex || defText, L.rgb) }); } y += it.s * 0.35; }
        };
        const walk = async (parent) => {
          for (const el of parent.children) {
            const ln = el.localName;
            if (ln === 'grpSp') { await walk(el); continue; }
            if (ln === 'sp') {
              const ph = phKey(el); let r = xf(el); if (!r && ph) r = (ph.idx && lmap.get('i' + ph.idx)) || lmap.get('t' + ph.type) || (ph.idx && mmap.get('i' + ph.idx)) || mmap.get('t' + ph.type) || null; if (!r) continue;
              const spPr = first(el, 'spPr'), fill = spPr && first(spPr, 'solidFill'), fh = fill ? hexOf(fill) : null, geom = spPr && first(spPr, 'prstGeom'), ln2 = spPr && first(spPr, 'ln'), lh = ln2 && first(ln2, 'solidFill') ? hexOf(first(ln2, 'solidFill')) : null;
              if (fh || lh) { const o = { color: fh ? hex2rgb(fh, L.rgb) : undefined, borderColor: lh ? hex2rgb(lh, L.rgb) : undefined, borderWidth: lh ? 0.75 : 0 }; if (geom && geom.getAttribute('prst') === 'ellipse') page.drawEllipse({ x: r.x + r.w / 2, y: H - r.y - r.h / 2, xScale: r.w / 2, yScale: r.h / 2, ...o }); else page.drawRectangle({ x: r.x, y: H - r.y - r.h, width: r.w, height: r.h, ...o }); }
              drawText(first(el, 'txBody'), r, ph, fh && lum(fh) < 0.4 ? '#ffffff' : null);
            } else if (ln === 'pic') {
              const r = xf(el); const blip = all(el, 'blip')[0]; const rel = blip && srels.get(blip.getAttributeNS(REL_NS, 'embed')); if (!r || !rel) continue;
              const img = await getImage(resolvePath(slides[si], rel.target)); if (!img) { skipped++; continue; } page.drawImage(img, { x: r.x, y: H - r.y - r.h, width: r.w, height: r.h });
            } else if (ln === 'graphicFrame') {
              const r = xf(el, true); const tbl = all(el, 'tbl')[0]; if (!r || !tbl) continue; const rowsTxt = all(tbl, 'tr').map(tr => kids(tr, 'tc').map(tc => all(tc, 't').map(t => t.textContent).join(' ')).join('   |   '));
              const f = fonts.r; const s = Math.max(6, Math.min(12, r.h / Math.max(1, rowsTxt.length) * 0.5)); rowsTxt.forEach((t, k2) => page.drawText(safeText(f, t).slice(0, 300), { x: r.x + 4, y: H - r.y - (k2 + 1) * s * 1.6, size: s, font: f, color: hex2rgb(defText, L.rgb), maxWidth: r.w - 8 }));
            }
          }
        };
        if (tree) await walk(tree);
      }
      prog.set(''); res.show(await saveDoc(out), baseName(file.name) + '.pdf', `${slides.length} slide${slides.length === 1 ? '' : 's'} converted with a simplified layout: text, pictures, basic shapes and tables are placed by position; themes, gradients, charts, SmartArt, animations and special fonts are not reproduced.` + (skipped ? ` ${skipped} picture(s) in unsupported formats were skipped.` : ''));
    } catch (e) { console.warn(e); prog.set(''); err.textContent = e.message || String(e); }
  } }), note('This is a simplified conversion done entirely in your browser: slide text, pictures, simple shapes and tables are laid out onto PDF pages (one per slide). For a pixel-perfect result, use PowerPoint’s own Export to PDF.'), err, prog.el, res.host);
}

/* =====================================================================
   Export
   ===================================================================== */
export default {
  'pdf-studio': (root) => editorTool(root, 'studio'),
  'pdf-compress': compressTool,
  'pdf-merge': mergeTool,
  'pdf-editor': (root) => editorTool(root, 'editor'),
  'pdf-split': splitTool,
  'pdf-unlock': unlockTool,
  'pdf-redact': (root) => editorTool(root, 'redact'),
  'pdf-viewer': viewerTool,
  'pdf-extract': (root) => organizerTool(root, 'extract'),
  'pdf-delete-pages': (root) => organizerTool(root, 'delete'),
  'pdf-reorder': (root) => organizerTool(root, 'reorder'),
  'pdf-rotate': (root) => organizerTool(root, 'rotate'),
  'pdf-duplicate': (root) => organizerTool(root, 'duplicate'),
  'pdf-reverse': reverseTool,
  'pdf-organizer': (root) => organizerTool(root, 'organizer'),
  'pdf-annotate': (root) => editorTool(root, 'annotate'),
  'pdf-sign': (root) => editorTool(root, 'sign'),
  'pdf-to-text': toTextTool,
  'pdf-inspector': metadataTool,
  'pdf-remove-metadata': removeMetaTool,
  'pdf-size-analyzer': sizeAnalyzerTool,
  'pdf-watermark': watermarkTool,
  'pdf-page-numbers': (root) => stampTool(root, stampTools['pdf-page-numbers']),
  'pdf-screenshot': screenshotTool,
  'pdf-delete-blank': deleteBlankTool,
  'pdf-compare': compareTool,
  'pdf-header-footer': (root) => stampTool(root, stampTools['pdf-header-footer']),
  'pdf-add-date': (root) => stampTool(root, stampTools['pdf-add-date']),
  'pdf-bates': (root) => stampTool(root, stampTools['pdf-bates']),
  'pdf-flatten': flattenTool,
  'pdf-structure': structureTool,
  'pdf-page-counter': pageCounterTool,
  'pdf-page-dimensions': pageDimsTool,
  'pdf-version': versionTool,
  'pdf-fonts': fontsTool,
  'pdf-attachments': attachmentsTool,
  'pdf-color-space': colorSpaceTool,
  'text-to-pdf': textToPdfTool,
  'markdown-to-pdf': markdownTool,
  'docx-to-pdf': docxTool,
  'pptx-to-pdf': pptxTool,
  'html-to-pdf': htmlTool,
  'pdf-word-counter': wordCounterTool,
  'pdf-to-html': toHtmlTool,
  'pdf-presentation': presentationTool,
  'pdf-to-webp': (root) => rasterTool(root, 'webp'),
  'pdf-to-jpg': (root) => rasterTool(root, 'jpg'),
  'pdf-to-png': (root) => rasterTool(root, 'png'),
  'pdf-extract-odd-even': oddEvenTool,
  'pdf-protect': (root) => protectTool(root, 'protect'),
  'pdf-change-password': changePasswordTool,
  'pdf-restrict': (root) => protectTool(root, 'restrict'),
  'pdf-n-up': nupTool,
  'pdf-booklet': bookletTool,
  'pdf-crop': cropTool,
  'pdf-resize': resizeTool,
  'pdf-margins': marginsTool,
  'pdf-interleave': interleaveTool,
};
