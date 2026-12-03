// Images (part B): batch ops, frames/mockups, format converters, icons, cut-outs, text on images, generators.
import { h, panel, row, cols, field, num, input, textarea, select, checkbox, range, color, button, copyBtn, actions, out, fileDrop, download, errorBox, busy, toast, note, clear, canvas, loadImage, canvasToBlob, MIME, imageTool, baseName, fmtBytes, readDataURL, opt, debounce, onLeave, table, copy } from '../ui.js';
import { lib } from '../libs.js';

/* ---------------- shared helpers ---------------- */
const ctxOf = (c) => c.getContext('2d', { willReadFrequently: true });
const vals = (controls) => Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.box ? c.checked : c.value]));
const nz = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; };
const clampInt = (v, lo, hi, d) => Math.max(lo, Math.min(hi, Math.round(nz(v, d))));
const iw = (img) => img.naturalWidth || img.width || 300;
const ih = (img) => img.naturalHeight || img.height || 300;
const CHECKER = 'repeating-conic-gradient(#8884 0% 25%, transparent 0% 50%) 50% / 16px 16px';
const typeSel = (v = 'png') => opt('Output format', select([['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP']], v));

function rr(ctx, x, y, w, hh, r) {
  r = Math.max(0, Math.min(r, w / 2, hh / 2));
  ctx.beginPath(); ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r);
  ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function wrapLines(ctx, text, maxW) {
  const outL = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const t = line ? line + ' ' + word : word;
      if (ctx.measureText(t).width > maxW && line) { outL.push(line); line = word; } else line = t;
    }
    outL.push(line);
  }
  return outL;
}
async function enc(cv, t, q = 0.92, bg = '#ffffff') {
  if (t === 'jpg') { const c = canvas(cv.width, cv.height); const x = c.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); x.drawImage(cv, 0, 0); cv = c; }
  const b = await canvasToBlob(cv, MIME[t], q);
  if (b.type !== MIME[t]) throw new Error(t.toUpperCase() + ' export is not supported by this browser');
  return b;
}
const pngBytes = async (cv) => new Uint8Array(await (await canvasToBlob(cv, 'image/png')).arrayBuffer());
async function zipBlobs(items) {
  const JSZip = await lib.jszip(); const z = new JSZip(); const used = new Set();
  for (const it of items) {
    let n = it.name, k = 1;
    while (used.has(n)) n = it.name.replace(/(\.[^./]+)?$/, `-${k++}$1`);
    used.add(n); z.file(n, it.blob);
  }
  return z.generateAsync({ type: 'blob' });
}
const hexRgb = (hex) => { const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); const n = m ? parseInt(m[1], 16) : 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgba = (hex, a) => { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},${a})`; };
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const safeName = (s) => baseName(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'img';
const checkerBox = (...kids) => h('div', { class: 'preview', style: { background: CHECKER } }, ...kids);

/** Multi-file processing: drop files, options, Process button, result table, download one / ZIP. run(img,file,vals) -> {blob,name} */
function batchTool(root, { accept = 'image/*', controls = {}, text, run, action = 'Process', zipName = 'images.zip' }) {
  let files = [], results = [];
  const err = errorBox(), status = h('p', { class: 'note' }), res = h('div'), fl = h('div', { class: 'note' });
  const entries = Object.values(controls);
  const go = button(action, () => {}, 'primary'); go.disabled = true;
  const zipBtn = button('Download all (ZIP)', async () => {
    if (!results.length) return;
    if (results.length === 1) return download(results[0].blob, results[0].name);
    download(await zipBlobs(results), zipName);
  });
  zipBtn.classList.add('hidden');
  go.addEventListener('click', busy(go, async () => {
    results = []; clear(res); zipBtn.classList.add('hidden'); const v = vals(controls); const rows = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i]; status.textContent = `Processing ${i + 1} of ${files.length}…`;
      try {
        const img = await loadImage(f); const r = await run(img, f, v); results.push(r);
        rows.push([h('img', { src: URL.createObjectURL(r.blob), style: { height: '40px', borderRadius: '4px' } }), r.name, `${fmtBytes(f.size)} → ${fmtBytes(r.blob.size)}`, button('Download', () => download(r.blob, r.name))]);
      } catch (e) { rows.push(['', f.name, h('span', { class: 'error' }, e.message || 'Failed'), '']); }
    }
    status.textContent = `Done: ${results.length} of ${files.length} file(s)`;
    clear(res).append(table(['', 'File', 'Size', ''], rows));
    if (results.length) { zipBtn.classList.remove('hidden'); zipBtn.textContent = results.length > 1 ? 'Download all (ZIP)' : 'Download'; }
  }, err));
  root.append(fileDrop({ accept, multiple: true, onFiles: (f) => { files = f; fl.textContent = f.length + ' file(s) selected'; go.disabled = false; clear(res); status.textContent = ''; } }),
    text ? note(text) : '', entries.length ? panel(row(...entries.map(c => c.box ? c : field(c.dataset.label, c)))) : '', fl,
    actions(go, zipBtn), err, status, res);
}

/** Drop several images, reorder them. onChange fires after any change. */
function orderList(onChange) {
  const items = []; const el = h('div', { class: 'thumbs' });
  const draw = () => {
    clear(el).append(...items.map((it, i) => h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'center' } },
      h('img', { src: it.url, style: { width: '96px', height: '72px', objectFit: 'cover', borderRadius: '6px' } }),
      h('div', { class: 'actions' }, button('←', () => mv(i, -1)), button('→', () => mv(i, 1)), button('✕', () => { items.splice(i, 1); draw(); onChange(); })))));
  };
  const mv = (i, d) => { const j = i + d; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; draw(); onChange(); };
  const add = async (files, errEl) => {
    for (const f of files) { try { const img = await loadImage(f); items.push({ file: f, img, url: img.src }); } catch (e) { if (errEl) errEl.textContent = f.name + ': ' + e.message; } }
    draw(); onChange();
  };
  return { el, items, add };
}

/** Generic generator with width/height, preview canvas, download PNG. draw(ctx,w,h,vals) */
function genTool(root, { controls, size = [1280, 720], draw, css, extra = [], sizePresets = true }) {
  const W = num(size[0], { min: 16, max: 6000 }), H = num(size[1], { min: 16, max: 6000 });
  const cv = canvas(10, 10); cv.style.maxWidth = '100%'; cv.style.height = 'auto';
  const cssOut = css ? textarea({ readonly: true, rows: 7 }) : null;
  const render = () => {
    const w = clampInt(W.value, 16, 6000, 1280), hh = clampInt(H.value, 16, 6000, 720); cv.width = w; cv.height = hh;
    const v = vals(controls); draw(cv.getContext('2d'), w, hh, v); if (css) cssOut.value = css(v);
  };
  const rend = debounce(render, 40);
  const presets = select([['', 'Preset sizes…'], ['1920x1080', '1920 × 1080 (desktop)'], ['2560x1440', '2560 × 1440'], ['3840x2160', '3840 × 2160 (4K)'], ['1170x2532', '1170 × 2532 (phone)'], ['1080x1080', '1080 × 1080 (square)'], ['1500x500', '1500 × 500 (banner)'], ['512x512', '512 × 512 (tile)']], '');
  presets.addEventListener('change', () => { if (!presets.value) return; const [a, b] = presets.value.split('x'); W.value = a; H.value = b; render(); });
  for (const c of [...Object.values(controls), W, H]) { c.addEventListener('input', rend); c.addEventListener('change', rend); }
  const ctrl = Object.values(controls);
  root.append(panel(row(...ctrl.map(c => c.box ? c : field(c.dataset.label, c)), field('Width', W), field('Height', H), sizePresets ? field('Size', presets) : '')),
    h('div', { class: 'preview' }, cv),
    actions(button('Download PNG', async () => download(await canvasToBlob(cv, 'image/png'), 'generated.png'), 'primary'), ...extra.map(f => f(render))),
    cssOut ? field('CSS', cssOut) : '', cssOut ? actions(copyBtn(() => cssOut.value, 'Copy CSS')) : '');
  render();
  return { render };
}

/* ---------------- drawing generators ---------------- */
function meshPoints(colors, seed) { const r = mulberry32(Math.floor(seed) || 1); return colors.map(c => ({ c, x: 0.05 + r() * 0.9, y: 0.05 + r() * 0.9 })); }
function drawMesh(ctx, w, hh, colors, seed) {
  ctx.fillStyle = colors[0]; ctx.fillRect(0, 0, w, hh);
  const R = Math.max(w, hh) * 0.75;
  for (const p of meshPoints(colors, seed)) {
    const g = ctx.createRadialGradient(p.x * w, p.y * hh, 0, p.x * w, p.y * hh, R);
    g.addColorStop(0, rgba(p.c, 1)); g.addColorStop(1, rgba(p.c, 0)); ctx.fillStyle = g; ctx.fillRect(0, 0, w, hh);
  }
}
function meshCss(colors, seed) {
  const pts = meshPoints(colors, seed);
  return `background-color: ${colors[0]};\nbackground-image:\n` + pts.map(p => `  radial-gradient(at ${Math.round(p.x * 100)}% ${Math.round(p.y * 100)}%, ${p.c} 0px, transparent 60%)`).join(',\n') + ';';
}
function drawNoise(ctx, w, hh, { base = '#808080', amount = 40, mono = true, overlay = false, seed = 1 }) {
  const r = mulberry32(seed || 1); const d = ctx.createImageData(w, hh); const p = d.data; const [br, bg, bb] = hexRgb(base); const a = amount / 100;
  for (let i = 0; i < p.length; i += 4) {
    if (overlay) { const v = r() < 0.5 ? 0 : 255; p[i] = p[i + 1] = p[i + 2] = v; p[i + 3] = r() * a * 255; continue; }
    const n1 = (r() - 0.5) * 2 * a * 255;
    if (mono) { p[i] = br + n1; p[i + 1] = bg + n1; p[i + 2] = bb + n1; }
    else { p[i] = br + n1; p[i + 1] = bg + (r() - 0.5) * 2 * a * 255; p[i + 2] = bb + (r() - 0.5) * 2 * a * 255; }
    p[i + 3] = 255;
  }
  ctx.putImageData(d, 0, 0);
}
const PATTERNS = ['dots', 'grid', 'stripes', 'diagonal', 'checks', 'waves', 'zigzag', 'crosses', 'triangles'];
function drawPattern(ctx, w, hh, { kind = 'dots', fg = '#2563eb', bg = '#ffffff', size = 32, thickness = 3 }) {
  const s = Math.max(4, nz(size, 32)), t = Math.max(1, nz(thickness, 3));
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hh); ctx.fillStyle = fg; ctx.strokeStyle = fg; ctx.lineWidth = t; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (kind === 'dots') { for (let y = s / 2; y < hh + s; y += s) for (let x = s / 2; x < w + s; x += s) { ctx.beginPath(); ctx.arc(x, y, Math.max(1, s * t / 20), 0, 7); ctx.fill(); } }
  else if (kind === 'grid') { ctx.beginPath(); for (let x = 0; x <= w; x += s) { ctx.moveTo(x, 0); ctx.lineTo(x, hh); } for (let y = 0; y <= hh; y += s) { ctx.moveTo(0, y); ctx.lineTo(w, y); } ctx.stroke(); }
  else if (kind === 'stripes') { for (let x = 0; x < w; x += s) ctx.fillRect(x, 0, Math.min(t, s), hh); }
  else if (kind === 'diagonal') { ctx.beginPath(); for (let k = -hh; k < w; k += s) { ctx.moveTo(k, 0); ctx.lineTo(k + hh, hh); } ctx.stroke(); }
  else if (kind === 'checks') { for (let j = 0; j * s < hh; j++) for (let i = 0; i * s < w; i++) if ((i + j) % 2 === 0) ctx.fillRect(i * s, j * s, s, s); }
  else if (kind === 'waves') { for (let y = s / 2; y < hh + s; y += s) { ctx.beginPath(); for (let x = 0; x <= w; x += 2) { const yy = y + Math.sin(x / s * Math.PI) * s / 4; x ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); } ctx.stroke(); } }
  else if (kind === 'zigzag') { for (let y = s / 2; y < hh + s; y += s) { ctx.beginPath(); let up = true; for (let x = 0; x <= w + s; x += s / 2) { const yy = y + (up ? -s / 4 : s / 4); x ? ctx.lineTo(x, yy) : ctx.moveTo(x, yy); up = !up; } ctx.stroke(); } }
  else if (kind === 'crosses') { const a = s / 5; ctx.beginPath(); for (let y = s / 2; y < hh + s; y += s) for (let x = s / 2; x < w + s; x += s) { ctx.moveTo(x - a, y); ctx.lineTo(x + a, y); ctx.moveTo(x, y - a); ctx.lineTo(x, y + a); } ctx.stroke(); }
  else if (kind === 'triangles') { for (let j = 0; j * s < hh; j++) for (let i = 0; i * s < w; i++) { const x = i * s, y = j * s; ctx.beginPath(); if ((i + j) % 2) { ctx.moveTo(x, y + s); ctx.lineTo(x + s, y + s); ctx.lineTo(x + s / 2, y); } else { ctx.moveTo(x, y); ctx.lineTo(x + s, y); ctx.lineTo(x + s / 2, y + s); } ctx.closePath(); ctx.fill(); } }
}

/* ---------------- ICO + icon helpers ---------------- */
function buildIco(entries) {
  const n = entries.length; let off = 6 + 16 * n; const total = off + entries.reduce((a, e) => a + e.png.length, 0);
  const buf = new ArrayBuffer(total), dv = new DataView(buf), u8 = new Uint8Array(buf);
  dv.setUint16(0, 0, true); dv.setUint16(2, 1, true); dv.setUint16(4, n, true);
  entries.forEach((e, i) => {
    const p = 6 + 16 * i; u8[p] = e.size >= 256 ? 0 : e.size; u8[p + 1] = e.size >= 256 ? 0 : e.size; u8[p + 2] = 0; u8[p + 3] = 0;
    dv.setUint16(p + 4, 1, true); dv.setUint16(p + 6, 32, true); dv.setUint32(p + 8, e.png.length, true); dv.setUint32(p + 12, off, true);
    u8.set(e.png, off); off += e.png.length;
  });
  return new Blob([buf], { type: 'image/x-icon' });
}
/** Square canvas: image contained/covered, optional bg fill and shape mask ('square'|'rounded'|'circle'). */
function squareIcon(img, size, { fit = 'contain', bg = null, shape = 'square', pad = 0 } = {}) {
  const c = canvas(size, size), x = c.getContext('2d');
  const R = shape === 'circle' ? size / 2 : shape === 'rounded' ? size * 0.22 : 0;
  x.save(); if (R) { rr(x, 0, 0, size, size, R); x.clip(); }
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, size, size); }
  const W = iw(img), H = ih(img), inner = size * (1 - pad * 2), k = fit === 'cover' ? Math.max(inner / W, inner / H) : Math.min(inner / W, inner / H);
  x.drawImage(img, (size - W * k) / 2, (size - H * k) / 2, W * k, H * k); x.restore(); return c;
}
function textIcon(size, { text = 'A', bg = '#2563eb', fg = '#ffffff', shape = 'rounded', font = 'system-ui' }) {
  const c = canvas(size, size), x = c.getContext('2d');
  const R = shape === 'circle' ? size / 2 : shape === 'rounded' ? size * 0.22 : 0;
  if (R) { rr(x, 0, 0, size, size, R); x.clip(); }
  x.fillStyle = bg; x.fillRect(0, 0, size, size);
  const t = String(text || '').trim().slice(0, 3) || 'A'; let fs = size * (t.length === 1 ? 0.64 : 0.5);
  const fam = `${font}, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
  x.font = `700 ${fs}px ${fam}`; const m = x.measureText(t).width; if (m > size * 0.8) { fs *= size * 0.8 / m; x.font = `700 ${fs}px ${fam}`; }
  x.fillStyle = fg; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, size / 2, size / 2 + fs * 0.06); return c;
}
function faviconTool(root, allowImage) {
  let img = null; const err = errorBox();
  const mode = select([['letter', 'Letter / initials / emoji'], ['image', 'Image']], allowImage ? 'letter' : 'letter');
  const text = input({ value: 'H', maxLength: 3 }), bg = color('#2563eb'), fg = color('#ffffff');
  const shape = select([['rounded', 'Rounded'], ['circle', 'Circle'], ['square', 'Square']], 'rounded');
  const font = select([['system-ui', 'Sans'], ['Georgia, serif', 'Serif'], ['ui-monospace, monospace', 'Mono']], 'system-ui');
  const transp = checkbox('Transparent background (image mode)', false);
  const prev = h('div', { class: 'thumbs' }), snippet = textarea({ readonly: true, rows: 7 });
  const make = (size) => mode.value === 'image' && img
    ? squareIcon(img, size, { shape: shape.value, bg: transp.checked ? null : bg.value, pad: 0 })
    : textIcon(size, { text: text.value, bg: bg.value, fg: fg.value, shape: shape.value, font: font.value });
  const draw = () => {
    clear(prev).append(...[16, 32, 48, 64, 180].map(s => { const c = make(s); c.style.width = Math.max(s, 32) + 'px'; c.style.imageRendering = 'pixelated'; c.style.background = CHECKER; return h('div', { style: { textAlign: 'center' } }, c, h('div', { class: 'note' }, s + 'px')); }));
  };
  snippet.value = '<link rel="icon" href="/favicon.ico" sizes="48x48">\n<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">\n<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png">\n<link rel="apple-touch-icon" href="/apple-touch-icon.png">\n<link rel="manifest" href="/site.webmanifest">';
  const pack = async () => {
    const files = [];
    const add = async (name, size) => files.push({ name, blob: await canvasToBlob(make(size), 'image/png') });
    await add('favicon-16x16.png', 16); await add('favicon-32x32.png', 32);
    const appleC = (() => { const c = canvas(180, 180), x = c.getContext('2d'); x.fillStyle = (mode.value === 'image' && transp.checked) ? '#ffffff' : bg.value; x.fillRect(0, 0, 180, 180); x.drawImage(mode.value === 'image' && img ? squareIcon(img, 180, { shape: 'square', bg: null }) : textIcon(180, { text: text.value, bg: bg.value, fg: fg.value, shape: 'square', font: font.value }), 0, 0); return c; })();
    files.push({ name: 'apple-touch-icon.png', blob: await canvasToBlob(appleC, 'image/png') });
    await add('android-chrome-192x192.png', 192); await add('android-chrome-512x512.png', 512);
    files.push({ name: 'favicon.ico', blob: buildIco(await Promise.all([16, 32, 48].map(async s => ({ size: s, png: await pngBytes(make(s)) })))) });
    files.push({ name: 'site.webmanifest', blob: new Blob([JSON.stringify({ name: '', short_name: '', icons: [{ src: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' }, { src: '/android-chrome-512x512.png', sizes: '512x512', type: 'image/png' }], theme_color: bg.value, background_color: bg.value, display: 'standalone' }, null, 2)], { type: 'application/json' }) });
    files.push({ name: 'html-snippet.txt', blob: new Blob([snippet.value], { type: 'text/plain' }) });
    return files;
  };
  const zipBtn = button('Download favicon pack (ZIP)', () => {}, 'primary');
  zipBtn.addEventListener('click', async () => { err.textContent = ''; try { download(await zipBlobs(await pack()), 'favicons.zip'); } catch (e) { err.textContent = e.message; } });
  const icoBtn = button('Download favicon.ico only', async () => { err.textContent = ''; try { download(buildIco(await Promise.all([16, 32, 48].map(async s => ({ size: s, png: await pngBytes(make(s)) })))), 'favicon.ico'); } catch (e) { err.textContent = e.message; } });
  const pngBtn = button('Download 512px PNG', async () => download(await canvasToBlob(make(512), 'image/png'), 'favicon-512.png'));
  const drop = fileDrop({ accept: 'image/*,.svg', label: 'Drop a logo (PNG, JPG, SVG)', onFiles: async ([f]) => { try { img = await loadImage(f); mode.value = 'image'; syncMode(); } catch (e) { err.textContent = e.message; } } });
  const letterRow = row(field('Text (1–3 chars or emoji)', text), field('Text colour', fg), field('Font', font));
  const syncMode = () => { drop.classList.toggle('hidden', mode.value !== 'image'); letterRow.classList.toggle('hidden', mode.value !== 'letter'); transp.classList.toggle('hidden', mode.value !== 'image'); draw(); };
  for (const c of [mode, text, bg, fg, shape, font, transp]) { c.addEventListener('input', syncMode); c.addEventListener('change', syncMode); }
  root.append(allowImage ? panel(row(field('Source', mode))) : '', drop, panel(letterRow, row(field('Background', bg), field('Shape', shape), transp)), panel(prev), actions(zipBtn, icoBtn, pngBtn), err, field('HTML to paste in <head>', snippet), copyBtn(() => snippet.value, 'Copy HTML'));
  if (!allowImage) { mode.value = 'letter'; }
  syncMode();
}

/* ---------------- stitching ---------------- */
function stitchTool(root, vertical) {
  const err = errorBox(); const cv = canvas(10, 10); cv.style.maxWidth = '100%'; cv.style.height = 'auto';
  const gap = num(0, { min: 0, max: 500 }), bg = color('#ffffff'), same = checkbox(vertical ? 'Scale to same width' : 'Scale to same height', true), fmt = typeSel('png');
  const render = () => {
    const it = list.items; if (!it.length) { cv.width = cv.height = 1; return; }
    const g = clampInt(gap.value, 0, 500, 0);
    const dims = it.map(x => ({ w: iw(x.img), h: ih(x.img) }));
    const ref = vertical ? Math.min(...dims.map(d => d.w)) : Math.min(...dims.map(d => d.h));
    const sc = dims.map(d => same.checked ? (vertical ? ref / d.w : ref / d.h) : 1);
    const sw = dims.map((d, i) => Math.round(d.w * sc[i])), sh = dims.map((d, i) => Math.round(d.h * sc[i]));
    const total = (vertical ? sh : sw).reduce((a, b) => a + b, 0) + g * (it.length - 1);
    const cross = Math.max(...(vertical ? sw : sh));
    if (total * cross > 120e6) { err.textContent = 'Result would be too large'; return; } err.textContent = '';
    cv.width = vertical ? cross : total; cv.height = vertical ? total : cross;
    const x = cv.getContext('2d'); x.fillStyle = bg.value; x.fillRect(0, 0, cv.width, cv.height);
    let pos = 0;
    it.forEach((e, i) => { if (vertical) { x.drawImage(e.img, Math.round((cross - sw[i]) / 2), pos, sw[i], sh[i]); pos += sh[i] + g; } else { x.drawImage(e.img, pos, Math.round((cross - sh[i]) / 2), sw[i], sh[i]); pos += sw[i] + g; } });
  };
  const list = orderList(render);
  for (const c of [gap, bg, same]) { c.addEventListener('input', render); c.addEventListener('change', render); }
  root.append(fileDrop({ accept: 'image/*', multiple: true, label: vertical ? 'Drop screenshots (top to bottom)' : 'Drop images (left to right)', onFiles: (f) => list.add(f, err) }),
    list.el, panel(row(field('Gap (px)', gap), field('Background', bg), same, field('Format', fmt))), err, h('div', { class: 'preview' }, cv),
    actions(button('Download', async () => { try { if (!list.items.length) return; download(await enc(cv, fmt.value, 0.92, bg.value), (vertical ? 'stitched-vertical.' : 'stitched-horizontal.') + fmt.value); } catch (e) { err.textContent = e.message; } }, 'primary')));
}

/* ---------------- window frames / mockups ---------------- */
function frameTool(root, kind) {
  const controls = {
    title: opt(kind === 'browser' ? 'Address' : 'Window title', input({ value: kind === 'browser' ? 'example.com/dashboard' : kind === 'mac' ? 'Untitled' : 'My App' })),
    pad: opt('Padding (px)', range(0, 160, 60)), bg: opt('Background', color('#e8edf5')), transparent: opt('', checkbox('Transparent background', false)), dark: opt('', checkbox('Dark window', false)),
  };
  imageTool(root, {
    controls, outType: 'png', formatChoice: false, note: 'Drop a screenshot to wrap it in a window.',
    render(ctx, img, v, cv) {
      const w = iw(img), hh = ih(img), u = Math.max(0.6, w / 1000), pad = v.pad * u, bar = (kind === 'win' ? 36 : kind === 'mac' ? 40 : 56) * u;
      cv.width = Math.round(w + pad * 2); cv.height = Math.round(hh + bar + pad * 2);
      const x = cv.getContext('2d');
      if (!v.transparent) { x.fillStyle = v.bg; x.fillRect(0, 0, cv.width, cv.height); }
      const R = (kind === 'win' ? 8 : 12) * u, X = pad, Y = pad, WH = hh + bar;
      const barC = v.dark ? '#2b2b2f' : kind === 'win' ? '#f3f3f3' : '#ececef', txt = v.dark ? '#d8d8dc' : '#4a4a4f';
      if (pad > 0) { x.save(); x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = 40 * u; x.shadowOffsetY = 14 * u; x.fillStyle = barC; rr(x, X, Y, w, WH, R); x.fill(); x.restore(); }
      x.save(); rr(x, X, Y, w, WH, R); x.clip();
      x.fillStyle = barC; x.fillRect(X, Y, w, bar); x.drawImage(img, X, Y + bar, w, hh);
      x.fillStyle = v.dark ? '#000' : '#d6d6da'; x.globalAlpha = 0.6; x.fillRect(X, Y + bar - 1, w, 1); x.globalAlpha = 1;
      x.font = `500 ${13 * u}px system-ui, -apple-system, "Segoe UI", sans-serif`; x.fillStyle = txt; x.textBaseline = 'middle';
      const cy = Y + bar / 2;
      if (kind === 'mac' || kind === 'browser') {
        ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(X + (20 + i * 20) * u, cy, 6 * u, 0, 7); x.fill(); });
      }
      x.fillStyle = txt;
      if (kind === 'mac') { x.textAlign = 'center'; x.fillText(v.title, X + w / 2, cy); }
      else if (kind === 'win') {
        x.textAlign = 'left'; x.fillText(v.title, X + 16 * u, cy);
        x.strokeStyle = txt; x.lineWidth = 1.2 * u; const bw = 46 * u;
        let bx = X + w - bw * 3 + bw / 2; x.beginPath(); x.moveTo(bx - 5 * u, cy); x.lineTo(bx + 5 * u, cy); x.stroke();
        bx += bw; x.strokeRect(bx - 5 * u, cy - 5 * u, 10 * u, 10 * u);
        bx += bw; x.beginPath(); x.moveTo(bx - 5 * u, cy - 5 * u); x.lineTo(bx + 5 * u, cy + 5 * u); x.moveTo(bx + 5 * u, cy - 5 * u); x.lineTo(bx - 5 * u, cy + 5 * u); x.stroke();
      } else {
        const pw = Math.max(120 * u, Math.min(w * 0.62, w - 200 * u)), ph = 30 * u, px = X + (w - pw) / 2;
        x.fillStyle = v.dark ? '#1b1b1e' : '#ffffff'; rr(x, px, cy - ph / 2, pw, ph, ph / 2); x.fill();
        x.fillStyle = v.dark ? '#8a8a90' : '#9a9aa0'; x.beginPath(); x.arc(px + 16 * u, cy, 4 * u, 0, 7); x.fill();
        x.fillStyle = txt; x.textAlign = 'left'; x.fillText(v.title, px + 30 * u, cy);
      }
      x.restore();
    },
  });
}
function phoneMockup(root) {
  imageTool(root, {
    controls: { body: opt('Frame colour', color('#111111')), pad: opt('Padding (px)', range(0, 200, 60)), bg: opt('Background', color('#e8edf5')), transparent: opt('', checkbox('Transparent background', false)), island: opt('', checkbox('Camera pill', true)) },
    outType: 'png', formatChoice: false, note: 'Drop a phone screenshot (portrait works best).',
    render(ctx, img, v, cv) {
      const sw = iw(img), sh = ih(img), b = Math.max(10, sw * 0.035), m = Math.max(v.pad, sw * 0.02), screenR = sw * 0.1, outR = screenR + b;
      cv.width = Math.round(sw + 2 * b + 2 * m); cv.height = Math.round(sh + 2 * b + 2 * m);
      const x = cv.getContext('2d'); if (!v.transparent) { x.fillStyle = v.bg; x.fillRect(0, 0, cv.width, cv.height); }
      const fx = m, fy = m, fw = sw + 2 * b, fh = sh + 2 * b;
      x.fillStyle = v.body; const bw = sw * 0.012;
      x.fillRect(fx + fw - 1, fy + fh * 0.22, bw, fh * 0.1); x.fillRect(fx - bw + 1, fy + fh * 0.18, bw, fh * 0.05); x.fillRect(fx - bw + 1, fy + fh * 0.26, bw, fh * 0.08);
      x.save(); x.shadowColor = 'rgba(0,0,0,.3)'; x.shadowBlur = Math.min(60, m); x.shadowOffsetY = m * 0.25; rr(x, fx, fy, fw, fh, outR); x.fill(); x.restore();
      x.strokeStyle = 'rgba(255,255,255,.22)'; x.lineWidth = Math.max(1, sw * 0.004); rr(x, fx + 1, fy + 1, fw - 2, fh - 2, outR); x.stroke();
      x.save(); rr(x, fx + b, fy + b, sw, sh, screenR); x.clip(); x.drawImage(img, fx + b, fy + b, sw, sh); x.restore();
      if (v.island) { x.fillStyle = '#000'; rr(x, fx + fw / 2 - sw * 0.14, fy + b + sw * 0.03, sw * 0.28, sw * 0.075, sw * 0.04); x.fill(); }
    },
  });
}
function laptopMockup(root) {
  imageTool(root, {
    controls: { body: opt('Frame colour', color('#1c1c1e')), base: opt('Base colour', color('#c9ccd1')), pad: opt('Padding (px)', range(0, 200, 60)), bg: opt('Background', color('#e8edf5')), transparent: opt('', checkbox('Transparent background', false)) },
    outType: 'png', formatChoice: false, note: 'Drop a desktop screenshot (16:10 or 16:9).',
    render(ctx, img, v, cv) {
      const sw = iw(img), sh = ih(img), b = Math.max(10, sw * 0.022), lidW = sw + 2 * b, lidH = sh + b * 1.9, baseW = lidW * 1.1, baseH = Math.max(10, lidW * 0.028), pad = v.pad;
      cv.width = Math.round(baseW + 2 * pad); cv.height = Math.round(lidH + baseH + 2 * pad);
      const x = cv.getContext('2d'); if (!v.transparent) { x.fillStyle = v.bg; x.fillRect(0, 0, cv.width, cv.height); }
      const lx = (cv.width - lidW) / 2, ly = pad;
      x.save(); x.shadowColor = 'rgba(0,0,0,.28)'; x.shadowBlur = Math.min(60, pad); x.shadowOffsetY = pad * 0.2;
      x.fillStyle = v.body; rr(x, lx, ly, lidW, lidH, lidW * 0.018); x.fill(); x.restore();
      x.drawImage(img, lx + b, ly + b, sw, sh);
      x.fillStyle = '#2a2a2e'; x.beginPath(); x.arc(lx + lidW / 2, ly + b / 2, Math.max(1.5, b * 0.14), 0, 7); x.fill();
      const by = ly + lidH, bx = (cv.width - baseW) / 2;
      const g = x.createLinearGradient(0, by, 0, by + baseH); g.addColorStop(0, v.base); g.addColorStop(1, '#8e9197');
      x.fillStyle = g; x.beginPath(); x.moveTo(bx, by); x.lineTo(bx + baseW, by); x.lineTo(bx + baseW - baseH * 0.6, by + baseH); x.lineTo(bx + baseH * 0.6, by + baseH); x.closePath(); x.fill();
      x.fillStyle = 'rgba(0,0,0,.18)'; rr(x, cv.width / 2 - lidW * 0.08, by, lidW * 0.16, baseH * 0.42, baseH * 0.2); x.fill();
    },
  });
}

/* ---------------- format converters ---------------- */
function convertTool(root, { from, to, text }) {
  const q = opt('Quality', range(0.4, 1, 0.92, 0.01)); const bg = opt('Background for transparency', color('#ffffff'));
  const controls = {}; if (to !== 'png') { controls.q = q; } if (to === 'jpg') controls.bg = bg;
  batchTool(root, {
    accept: from, controls, text, action: 'Convert to ' + to.toUpperCase(), zipName: `converted-${to}.zip`,
    async run(img, f, v) {
      const c = canvas(iw(img), ih(img)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      return { blob: await enc(c, to, nz(v.q, 0.92), v.bg || '#ffffff'), name: `${baseName(f.name)}.${to}` };
    },
  });
}

/* ---------------- cut-out / pixel tools ---------------- */
function floodRemove(d, w, hh, bg, tol) {
  const p = d.data, seen = new Uint8Array(w * hh), stack = [], t2 = tol * tol;
  const near = (i) => { const dr = p[i] - bg[0], dg = p[i + 1] - bg[1], db = p[i + 2] - bg[2]; return dr * dr + dg * dg + db * db <= t2; };
  const push = (x, y) => { const n = y * w + x; if (!seen[n] && near(n * 4)) { seen[n] = 1; stack.push(n); } };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, hh - 1); } for (let y = 0; y < hh; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) { const n = stack.pop(), x = n % w, y = (n / w) | 0; p[n * 4 + 3] = 0; if (x > 0) push(x - 1, y); if (x < w - 1) push(x + 1, y); if (y > 0) push(x, y - 1); if (y < hh - 1) push(x, y + 1); }
  // soften: edge pixels next to removed pixels get half alpha
  const a = new Uint8ClampedArray(w * hh); for (let n = 0; n < a.length; n++) a[n] = p[n * 4 + 3];
  for (let y = 1; y < hh - 1; y++) for (let x = 1; x < w - 1; x++) { const n = y * w + x; if (a[n] && (!a[n - 1] || !a[n + 1] || !a[n - w] || !a[n + w])) p[n * 4 + 3] = 140; }
}
const smooth = (e0, e1, x) => { const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0 || 1))); return t * t * (3 - 2 * t); };

function removeBackgroundTool(root) {
  let img = null, file = null; const err = errorBox(), status = h('p', { class: 'note' });
  const mode = select([['plain', 'Plain background (instant, free of downloads)'], ['ai', 'AI cut-out (photos, hair, products)']], 'plain');
  const tol = range(5, 150, 45, 1);
  const cv = canvas(10, 10); cv.style.maxWidth = '100%'; cv.style.height = 'auto';
  const prev = checkerBox(cv); prev.classList.add('hidden');
  const aiBtn = button('Remove background with AI', () => {}, 'primary');
  const plain = () => {
    if (!img || mode.value !== 'plain') return;
    cv.width = iw(img); cv.height = ih(img); const x = ctxOf(cv); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, cv.width, cv.height), p = d.data, W = cv.width, H = cv.height;
    const pts = [0, (W - 1) * 4, (H - 1) * W * 4, (H * W - 1) * 4]; const bg = [0, 1, 2].map(k => Math.round(pts.reduce((a, i) => a + p[i + k], 0) / 4));
    floodRemove(d, W, H, bg, nz(tol.value, 45)); x.putImageData(d, 0, 0);
  };
  aiBtn.addEventListener('click', busy(aiBtn, async () => {
    if (!img) return; status.textContent = 'Loading AI model (first run downloads about 40 MB)…';
    const mod = await lib.bgRemoval(); const remove = mod.removeBackground || mod.default;
    const blob = await remove(file, { progress: (key, cur, tot) => { status.textContent = `${String(key).replace(/^fetch:/, 'Downloading ')} ${tot ? Math.round(cur / tot * 100) + '%' : ''}`; }, output: { format: 'image/png' } });
    const r = await loadImage(blob); cv.width = iw(r); cv.height = ih(r); cv.getContext('2d').drawImage(r, 0, 0); status.textContent = 'Done';
  }, err));
  const sync = () => { aiBtn.classList.toggle('hidden', mode.value !== 'ai'); tolF.classList.toggle('hidden', mode.value !== 'plain'); if (mode.value === 'plain') plain(); else if (img) { cv.width = iw(img); cv.height = ih(img); cv.getContext('2d').drawImage(img, 0, 0); } };
  const tolF = field('Tolerance', tol, 'How different a pixel may be from the corner colour');
  mode.addEventListener('change', sync); tol.addEventListener('input', debounce(plain, 60));
  root.append(fileDrop({ accept: 'image/*', onFiles: async ([f]) => { try { file = f; img = await loadImage(f); prev.classList.remove('hidden'); sync(); } catch (e) { err.textContent = e.message; } } }),
    note('AI mode downloads a segmentation model on first use (about 40 MB, then cached) and runs fully in your browser.'),
    panel(row(field('Method', mode), tolF), actions(aiBtn, button('Download PNG', async () => { if (img) download(await canvasToBlob(cv), baseName(file.name) + '-nobg.png'); }, 'primary'))), err, status, prev);
  sync();
}

/* ---------------- PDF image extraction ---------------- */
function objToCanvas(o) {
  if (!o) return null;
  if (o.bitmap) { const c = canvas(o.bitmap.width, o.bitmap.height); c.getContext('2d').drawImage(o.bitmap, 0, 0); return c; }
  const w = o.width, hh = o.height, src = o.data; if (!w || !hh || !src) return null;
  const px = new Uint8ClampedArray(w * hh * 4);
  if (src.length === w * hh * 4) px.set(src);
  else if (src.length === w * hh * 3) { for (let i = 0, j = 0; i < src.length; i += 3, j += 4) { px[j] = src[i]; px[j + 1] = src[i + 1]; px[j + 2] = src[i + 2]; px[j + 3] = 255; } }
  else if (src.length === w * hh) { for (let i = 0, j = 0; i < src.length; i++, j += 4) { px[j] = px[j + 1] = px[j + 2] = src[i]; px[j + 3] = 255; } }
  else { const rb = (w + 7) >> 3; if (src.length < rb * hh) return null; for (let y = 0; y < hh; y++) for (let xx = 0; xx < w; xx++) { const bit = (src[y * rb + (xx >> 3)] >> (7 - (xx & 7))) & 1, v = bit ? 255 : 0, j = (y * w + xx) * 4; px[j] = px[j + 1] = px[j + 2] = v; px[j + 3] = 255; } }
  const c = canvas(w, hh); c.getContext('2d').putImageData(new ImageData(px, w, hh), 0, 0); return c;
}
const getPdfObj = (page, id) => new Promise((res) => {
  const store = String(id).startsWith('g_') ? page.commonObjs : page.objs; let done = false;
  try { store.get(id, (o) => { done = true; res(o); }); } catch { res(null); }
  setTimeout(() => { if (!done) res(null); }, 4000);
});

/* ---------------- color blindness ---------------- */
const CB = {
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const toSrgb = (l) => { l = Math.max(0, Math.min(1, l)); return Math.round((l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055) * 255); };
function cbMatrix(type, sev) {
  if (type === 'none') return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const full = type === 'achroma' ? [[0.2126, 0.7152, 0.0722], [0.2126, 0.7152, 0.0722], [0.2126, 0.7152, 0.0722]] : CB[type];
  return full.map((r, i) => r.map((v, j) => (i === j ? 1 : 0) * (1 - sev) + v * sev));
}
const applyCb = (m, r, g, b) => { const R = LIN[r], G = LIN[g], B = LIN[b]; return [toSrgb(m[0][0] * R + m[0][1] * G + m[0][2] * B), toSrgb(m[1][0] * R + m[1][1] * G + m[1][2] * B), toSrgb(m[2][0] * R + m[2][1] * G + m[2][2] * B)]; };
const CB_TYPES = [['protan', 'Protanopia / protanomaly (red-weak)'], ['deutan', 'Deuteranopia / deuteranomaly (green-weak)'], ['tritan', 'Tritanopia / tritanomaly (blue-weak)'], ['achroma', 'Achromatopsia (no colour)']];

/* =================================================================== */
export default {
  /* ---- batch ---- */
  'batch-rotate'(root) {
    batchTool(root, {
      controls: { angle: opt('Rotate', select([['90', '90° clockwise'], ['180', '180°'], ['270', '90° counter-clockwise'], ['0', 'No rotation']], '90')), fh: opt('', checkbox('Flip horizontal', false)), fv: opt('', checkbox('Flip vertical', false)), fmt: typeSel('png') },
      action: 'Rotate images', zipName: 'rotated.zip',
      async run(img, f, v) {
        const a = +v.angle, W = iw(img), H = ih(img), sw = a === 90 || a === 270; const c = canvas(sw ? H : W, sw ? W : H); const x = c.getContext('2d');
        x.translate(c.width / 2, c.height / 2); x.rotate(a * Math.PI / 180); x.scale(v.fh ? -1 : 1, v.fv ? -1 : 1); x.drawImage(img, -W / 2, -H / 2);
        return { blob: await enc(c, v.fmt), name: `${baseName(f.name)}-rotated.${v.fmt}` };
      },
    });
  },
  'batch-crop'(root) {
    batchTool(root, {
      controls: { ratio: opt('Aspect ratio', select(['1:1', '4:5', '5:4', '3:2', '2:3', '4:3', '3:4', '16:9', '9:16', '21:9'], '1:1')), anchor: opt('Crop from', select([['c', 'Centre'], ['t', 'Top'], ['b', 'Bottom'], ['l', 'Left'], ['r', 'Right']], 'c')), width: opt('Output width (px, optional)', num('', { min: 1, placeholder: 'original' })), fmt: typeSel('png') },
      action: 'Crop images', zipName: 'cropped.zip',
      async run(img, f, v) {
        const [a, b] = v.ratio.split(':').map(Number), W = iw(img), H = ih(img); let cw = W, ch = Math.round(W * b / a); if (ch > H) { ch = H; cw = Math.round(H * a / b); }
        let sx = (W - cw) / 2, sy = (H - ch) / 2; if (v.anchor === 't') sy = 0; if (v.anchor === 'b') sy = H - ch; if (v.anchor === 'l') sx = 0; if (v.anchor === 'r') sx = W - cw;
        const ow = nz(v.width, 0) > 0 ? Math.round(nz(v.width, cw)) : cw, oh = Math.round(ow * ch / cw); const c = canvas(ow, oh);
        c.getContext('2d').drawImage(img, sx, sy, cw, ch, 0, 0, ow, oh);
        return { blob: await enc(c, v.fmt), name: `${baseName(f.name)}-${v.ratio.replace(':', 'x')}.${v.fmt}` };
      },
    });
  },
  'image-border'(root) {
    imageTool(root, {
      controls: { border: opt('Border (px)', range(0, 80, 8)), bcolor: opt('Border colour', color('#111111')), pad: opt('Padding (px)', range(0, 300, 40)), bg: opt('Background', color('#ffffff')), transparent: opt('', checkbox('Transparent background', false)), radius: opt('Corner radius (px)', range(0, 200, 0)), shadow: opt('', checkbox('Drop shadow', true)) },
      outType: 'png', note: 'Use PNG when the background is transparent.',
      render(ctx, img, v, cv) {
        const w = iw(img), hh = ih(img), b = v.border, p = v.pad, m = v.shadow ? 50 : 0, fw = w + 2 * b, fh = hh + 2 * b;
        cv.width = w + 2 * (b + p + m); cv.height = hh + 2 * (b + p + m); const x = cv.getContext('2d');
        if (!v.transparent) { x.fillStyle = v.bg; x.fillRect(0, 0, cv.width, cv.height); }
        const fx = m + p, fy = m + p, R = v.radius + b;
        if (v.shadow) { x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 36; x.shadowOffsetY = 12; x.fillStyle = v.bcolor; rr(x, fx, fy, fw, fh, R); x.fill(); x.restore(); }
        if (b > 0) { x.fillStyle = v.bcolor; rr(x, fx, fy, fw, fh, R); x.fill(); }
        x.save(); rr(x, fx + b, fy + b, w, hh, v.radius); x.clip(); x.drawImage(img, fx + b, fy + b, w, hh); x.restore();
      },
    });
  },
  'rounded-corners'(root) {
    imageTool(root, {
      controls: { radius: opt('Corner radius (% of shorter side)', range(0, 50, 15)) }, outType: 'png', formatChoice: false, note: 'Exports a transparent PNG.',
      render(ctx, img, v, cv) { const w = iw(img), hh = ih(img); cv.width = w; cv.height = hh; const x = cv.getContext('2d'); x.clearRect(0, 0, w, hh); rr(x, 0, 0, w, hh, Math.min(w, hh) * v.radius / 100); x.clip(); x.drawImage(img, 0, 0, w, hh); },
    });
  },
  'circle-crop'(root) {
    imageTool(root, {
      controls: { zoom: opt('Zoom (%)', range(100, 400, 100)), ox: opt('Move left / right', range(-100, 100, 0)), oy: opt('Move up / down', range(-100, 100, 0)), ring: opt('Ring width (px)', range(0, 60, 0)), rc: opt('Ring colour', color('#ffffff')) },
      outType: 'png', formatChoice: false, note: 'Exports a transparent PNG with a circular crop.',
      render(ctx, img, v, cv) {
        const W = iw(img), H = ih(img), s = Math.min(W, H), z = v.zoom / 100, src = s / z; cv.width = cv.height = s; const x = cv.getContext('2d');
        const sx = (W - src) / 2 + v.ox / 100 * (W - src) / 2, sy = (H - src) / 2 + v.oy / 100 * (H - src) / 2;
        x.clearRect(0, 0, s, s); x.save(); x.beginPath(); x.arc(s / 2, s / 2, s / 2, 0, 7); x.clip(); x.drawImage(img, sx, sy, src, src, 0, 0, s, s); x.restore();
        if (v.ring > 0) { x.strokeStyle = v.rc; x.lineWidth = v.ring * 2; x.beginPath(); x.arc(s / 2, s / 2, s / 2, 0, 7); x.stroke(); }
      },
    });
  },
  'screenshot-stitch-vertical'(root) { stitchTool(root, true); },
  'screenshot-stitch-horizontal'(root) { stitchTool(root, false); },
  'browser-mockup'(root) { frameTool(root, 'browser'); },
  'macos-window-frame'(root) { frameTool(root, 'mac'); },
  'windows-window-frame'(root) { frameTool(root, 'win'); },
  'phone-mockup'(root) { phoneMockup(root); },
  'laptop-mockup'(root) { laptopMockup(root); },

  /* ---- converters ---- */
  'jpg-to-png'(root) { convertTool(root, { from: 'image/jpeg,.jpg,.jpeg', to: 'png' }); },
  'png-to-jpg'(root) { convertTool(root, { from: 'image/png,.png', to: 'jpg', text: 'Transparent areas are filled with the chosen background colour.' }); },
  'jpg-to-webp'(root) { convertTool(root, { from: 'image/jpeg,.jpg,.jpeg', to: 'webp' }); },
  'png-to-webp'(root) { convertTool(root, { from: 'image/png,.png', to: 'webp' }); },
  'webp-to-jpg'(root) { convertTool(root, { from: 'image/webp,.webp', to: 'jpg' }); },
  'webp-to-png'(root) { convertTool(root, { from: 'image/webp,.webp', to: 'png' }); },
  'avif-to-jpg'(root) { convertTool(root, { from: 'image/avif,.avif', to: 'jpg', text: 'Needs a browser that can display AVIF (current Chrome, Firefox, Safari and Edge can).' }); },
  'avif-to-png'(root) { convertTool(root, { from: 'image/avif,.avif', to: 'png', text: 'Needs a browser that can display AVIF (current Chrome, Firefox, Safari and Edge can).' }); },
  'bmp-to-png'(root) { convertTool(root, { from: 'image/bmp,.bmp', to: 'png' }); },
  'gif-to-png'(root) { convertTool(root, { from: 'image/gif,.gif', to: 'png', text: 'Animated GIFs convert their first frame. Use GIF Frames to export every frame.' }); },

  'gif-maker'(root) {
    const err = errorBox(), status = h('p', { class: 'note' });
    const delay = num(200, { min: 20, max: 5000 }), width = num(480, { min: 16, max: 2000 }), bg = color('#ffffff'), loop = select([['0', 'Loop forever'], ['-1', 'Play once']], '0');
    const list = orderList(() => {}); const res = h('div', { class: 'preview' }); let last = null;
    const go = button('Make GIF', () => {}, 'primary');
    go.addEventListener('click', busy(go, async () => {
      const it = list.items; if (it.length < 2) throw new Error('Add at least two images');
      const g = await lib.gifenc(); const { GIFEncoder, quantize, applyPalette } = g.GIFEncoder ? g : g.default;
      const W = clampInt(width.value, 16, 2000, 480), H = Math.round(W * ih(it[0].img) / iw(it[0].img)); const c = canvas(W, H), x = ctxOf(c);
      const gif = GIFEncoder();
      for (let i = 0; i < it.length; i++) {
        status.textContent = `Encoding frame ${i + 1} of ${it.length}…`; await new Promise(r => setTimeout(r));
        const im = it[i].img, k = Math.min(W / iw(im), H / ih(im)); x.fillStyle = bg.value; x.fillRect(0, 0, W, H); x.drawImage(im, (W - iw(im) * k) / 2, (H - ih(im) * k) / 2, iw(im) * k, ih(im) * k);
        const d = x.getImageData(0, 0, W, H).data, pal = quantize(d, 256), idx = applyPalette(d, pal);
        gif.writeFrame(idx, W, H, i === 0 ? { palette: pal, delay: clampInt(delay.value, 20, 5000, 200), repeat: +loop.value } : { palette: pal, delay: clampInt(delay.value, 20, 5000, 200) });
      }
      gif.finish(); last = new Blob([gif.bytes()], { type: 'image/gif' });
      clear(res).append(h('img', { src: URL.createObjectURL(last), style: { maxWidth: '100%' } })); status.textContent = `GIF ready · ${fmtBytes(last.size)} · ${it.length} frames`;
    }, err));
    root.append(fileDrop({ accept: 'image/*', multiple: true, label: 'Drop images (frames in order)', onFiles: (f) => list.add(f, err) }), list.el,
      panel(row(field('Frame delay (ms)', delay), field('Width (px)', width), field('Fill colour', bg), field('Loop', loop))),
      actions(go, button('Download GIF', () => last && download(last, 'animation.gif'))), err, status, res);
  },
  'gif-frames'(root) {
    const err = errorBox(), status = h('p', { class: 'note' }), grid = h('div', { class: 'thumbs' }); let frames = [], name = 'gif';
    const zipBtn = button('Download all frames (ZIP)', async () => { if (frames.length) download(await zipBlobs(frames), name + '-frames.zip'); }, 'primary'); zipBtn.classList.add('hidden');
    root.append(fileDrop({ accept: 'image/gif,.gif', onFiles: async ([f]) => {
      err.textContent = ''; clear(grid); frames = []; zipBtn.classList.add('hidden'); name = baseName(f.name);
      try {
        status.textContent = 'Decoding…'; const { parseGIF, decompressFrames } = await lib.gifuct(); const gif = parseGIF(await f.arrayBuffer()); const fr = decompressFrames(gif, true);
        const W = gif.lsd.width, H = gif.lsd.height, cv = canvas(W, H), cx = cv.getContext('2d'), tmp = canvas(1, 1);
        for (let i = 0; i < fr.length; i++) {
          const q = fr[i]; const saved = q.disposalType === 3 ? cx.getImageData(0, 0, W, H) : null;
          tmp.width = q.dims.width; tmp.height = q.dims.height; tmp.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(q.patch), q.dims.width, q.dims.height), 0, 0);
          cx.drawImage(tmp, q.dims.left, q.dims.top);
          const blob = await canvasToBlob(cv, 'image/png'), fname = `${name}-${String(i + 1).padStart(3, '0')}.png`; frames.push({ name: fname, blob });
          grid.append(h('div', { style: { textAlign: 'center' } }, h('img', { src: URL.createObjectURL(blob), style: { width: '120px', borderRadius: '6px', background: CHECKER } }), h('div', { class: 'note' }, `#${i + 1} · ${q.delay || 0} ms`), button('Download', () => download(blob, fname))));
          if (q.disposalType === 2) cx.clearRect(q.dims.left, q.dims.top, q.dims.width, q.dims.height); else if (saved) cx.putImageData(saved, 0, 0);
        }
        status.textContent = `${fr.length} frame(s), ${W} × ${H}px`; if (fr.length) zipBtn.classList.remove('hidden');
      } catch (e) { err.textContent = e.message || 'Could not decode that GIF'; status.textContent = ''; }
    } }), err, status, actions(zipBtn), grid);
  },

  /* ---- icons ---- */
  'favicon-generator'(root) { faviconTool(root, true); },
  'text-favicon'(root) { faviconTool(root, false); },
  'image-to-ico'(root) {
    let img = null; const err = errorBox(); const prev = h('div', { class: 'thumbs' });
    const sizes = [16, 32, 48, 64, 128, 256].map(s => checkbox(s + '×' + s, s <= 48 || s === 256)); const fit = select([['contain', 'Fit (keep whole image)'], ['cover', 'Fill (crop to square)']], 'contain');
    const info = h('p', { class: 'note' });
    const chosen = () => sizes.map((c, i) => c.checked ? [16, 32, 48, 64, 128, 256][i] : null).filter(Boolean);
    const draw = () => { clear(prev); if (!img) return; for (const s of chosen()) { const c = squareIcon(img, s, { fit: fit.value }); c.style.background = CHECKER; c.style.imageRendering = 'pixelated'; c.style.width = Math.min(s, 96) + 'px'; prev.append(h('div', { style: { textAlign: 'center' } }, c, h('div', { class: 'note' }, s))); } };
    for (const c of [...sizes, fit]) { c.addEventListener('change', draw); }
    root.append(fileDrop({ accept: 'image/*,.svg', onFiles: async ([f]) => { try { img = await loadImage(f); err.textContent = ''; draw(); } catch (e) { err.textContent = e.message; } } }),
      panel(row(...sizes, field('Square fit', fit))), prev,
      actions(button('Download .ico', async () => {
        err.textContent = ''; if (!img) return toast('Choose an image first'); const ss = chosen(); if (!ss.length) return toast('Pick at least one size');
        try { const blob = buildIco(await Promise.all(ss.map(async s => ({ size: s, png: await pngBytes(squareIcon(img, s, { fit: fit.value })) })))); download(blob, 'icon.ico'); info.textContent = `${ss.length} sizes · ${fmtBytes(blob.size)}`; } catch (e) { err.textContent = e.message; }
      }, 'primary'), info), err);
  },
  'app-icon-generator'(root) {
    let img = null, file = null; const err = errorBox(), prev = h('div', { class: 'thumbs' });
    const bg = color('#ffffff'), pad = range(0, 30, 0), fit = select([['contain', 'Fit'], ['cover', 'Fill']], 'contain');
    const IOS = [['iphone', 20, 2], ['iphone', 20, 3], ['iphone', 29, 2], ['iphone', 29, 3], ['iphone', 40, 2], ['iphone', 40, 3], ['iphone', 60, 2], ['iphone', 60, 3], ['ipad', 20, 1], ['ipad', 20, 2], ['ipad', 29, 1], ['ipad', 29, 2], ['ipad', 40, 1], ['ipad', 40, 2], ['ipad', 76, 1], ['ipad', 76, 2], ['ipad', 83.5, 2], ['ios-marketing', 1024, 1]];
    const AND = [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]];
    const mk = (s, o = {}) => squareIcon(img, s, { fit: fit.value, bg: bg.value, pad: pad.value / 100, ...o });
    const draw = () => { clear(prev); if (!img) return; for (const s of [1024, 180, 120, 60]) { const c = mk(s, { shape: 'rounded' }); c.style.width = Math.min(s, 96) + 'px'; prev.append(h('div', { style: { textAlign: 'center' } }, c, h('div', { class: 'note' }, s))); } };
    for (const c of [bg, pad, fit]) { c.addEventListener('input', draw); c.addEventListener('change', draw); }
    const go = button('Download icon pack (ZIP)', () => {}, 'primary');
    go.addEventListener('click', busy(go, async () => {
      if (!img) throw new Error('Choose an image first'); const files = [], seen = new Set(), json = [];
      for (const [idiom, pt, sc] of IOS) { const px = Math.round(pt * sc), fn = `icon-${pt}@${sc}x-${idiom}.png`; if (!seen.has(fn)) { seen.add(fn); files.push({ name: 'ios/AppIcon.appiconset/' + fn, blob: await canvasToBlob(mk(px), 'image/png') }); } json.push({ size: `${pt}x${pt}`, idiom, filename: fn, scale: `${sc}x` }); }
      files.push({ name: 'ios/AppIcon.appiconset/Contents.json', blob: new Blob([JSON.stringify({ images: json, info: { version: 1, author: 'xcode' } }, null, 2)], { type: 'application/json' }) });
      for (const [d, px] of AND) { files.push({ name: `android/mipmap-${d}/ic_launcher.png`, blob: await canvasToBlob(mk(px, { shape: 'rounded' }), 'image/png') }); files.push({ name: `android/mipmap-${d}/ic_launcher_round.png`, blob: await canvasToBlob(mk(px, { shape: 'circle' }), 'image/png') }); }
      files.push({ name: 'android/play-store-512.png', blob: await canvasToBlob(mk(512), 'image/png') });
      const JSZip = await lib.jszip(); const z = new JSZip(); files.forEach(f => z.file(f.name, f.blob)); download(await z.generateAsync({ type: 'blob' }), safeName(file.name) + '-app-icons.zip');
    }, err));
    root.append(fileDrop({ accept: 'image/*,.svg', label: 'Drop a square logo (1024×1024 or larger is best)', onFiles: async ([f]) => { try { file = f; img = await loadImage(f); err.textContent = ''; draw(); } catch (e) { err.textContent = e.message; } } }),
      panel(row(field('Background (iOS icons must be opaque)', bg), field('Padding (%)', pad), field('Fit', fit))), prev, actions(go), err,
      note('Includes the iOS AppIcon.appiconset (with Contents.json), Android mipmap launcher + round icons and a 512px Play Store icon.'));
  },

  /* ---- cut-outs ---- */
  'remove-background'(root) { removeBackgroundTool(root); },
  'remove-white-background'(root) {
    imageTool(root, {
      controls: { hi: opt('White threshold', range(150, 255, 240)), soft: opt('Edge softness', range(0, 120, 40)) }, outType: 'png', formatChoice: false, note: 'Every near-white pixel becomes transparent, including white inside letters and holes.',
      render(ctx, img, v, cv) {
        cv.width = iw(img); cv.height = ih(img); const x = ctxOf(cv); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, cv.width, cv.height), p = d.data, lo = v.hi - v.soft;
        for (let i = 0; i < p.length; i += 4) {
          const m = Math.min(p[i], p[i + 1], p[i + 2]); if (m <= lo) continue; const a = v.soft ? 1 - Math.min(1, (m - lo) / v.soft) : 0;
          if (a <= 0) { p[i + 3] = 0; continue; } for (let k = 0; k < 3; k++) p[i + k] = Math.max(0, Math.min(255, (p[i + k] - 255 * (1 - a)) / a)); p[i + 3] = Math.round(p[i + 3] * a);
        }
        x.putImageData(d, 0, 0);
      },
    });
  },
  'signature-extractor'(root) {
    imageTool(root, {
      controls: { thr: opt('Ink threshold', range(30, 95, 75)), soft: opt('Softness', range(2, 60, 25)), ink: opt('Ink colour', color('#111827')), crop: opt('', checkbox('Trim empty space', true)) }, outType: 'png', formatChoice: false,
      note: 'Photograph a signature on plain paper in good light. Paper becomes transparent and the ink is recoloured.',
      render(ctx, img, v, cv) {
        const W = iw(img), H = ih(img); cv.width = W; cv.height = H; const x = ctxOf(cv); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, W, H), p = d.data;
        const lum = new Float32Array(W * H), hist = new Uint32Array(256);
        for (let i = 0, n = 0; i < p.length; i += 4, n++) { const l = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2]; lum[n] = l; hist[l | 0]++; }
        let acc = 0, paper = 255; for (let k = 0; k < 256; k++) { acc += hist[k]; if (acc >= W * H * 0.85) { paper = Math.max(80, k); break; } }
        const hi = paper * v.thr / 100, lo = hi - paper * v.soft / 100, [r, g, b] = hexRgb(v.ink); let x0 = W, y0 = H, x1 = 0, y1 = 0;
        for (let n = 0; n < lum.length; n++) {
          const a = Math.max(0, Math.min(1, (hi - lum[n]) / (hi - lo || 1))), i = n * 4; p[i] = r; p[i + 1] = g; p[i + 2] = b; p[i + 3] = Math.round(a * 255);
          if (a > 0.15) { const px = n % W, py = (n / W) | 0; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py; }
        }
        x.putImageData(d, 0, 0);
        if (v.crop && x1 > x0 && y1 > y0) { const m = 8, cx0 = Math.max(0, x0 - m), cy0 = Math.max(0, y0 - m), cw = Math.min(W, x1 + m) - cx0, ch = Math.min(H, y1 + m) - cy0; const dd = x.getImageData(cx0, cy0, cw, ch); cv.width = cw; cv.height = ch; x.putImageData(dd, 0, 0); }
      },
    });
  },
  'green-screen-remover'(root) {
    const preset = select([['#00b140', 'Green screen'], ['#0047bb', 'Blue screen'], ['custom', 'Custom colour']], '#00b140'); const key = color('#00b140');
    preset.addEventListener('change', () => { if (preset.value !== 'custom') { key.value = preset.value; key.dispatchEvent(new Event('input')); } });
    const t = imageTool(root, {
      controls: { key: opt('Key colour', key), tol: opt('Tolerance', range(5, 120, 40)), soft: opt('Edge softness', range(1, 80, 25)), spill: opt('Spill suppression (%)', range(0, 100, 70)) }, outType: 'png', formatChoice: false,
      note: 'Pick the backdrop colour (or choose Custom), then tune tolerance until the background disappears.',
      render(ctx, img, v, cv) {
        cv.width = iw(img); cv.height = ih(img); const x = ctxOf(cv); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, cv.width, cv.height), p = d.data, [kr, kg, kb] = hexRgb(v.key);
        const cbcr = (r, g, b) => [-0.1687 * r - 0.3313 * g + 0.5 * b, 0.5 * r - 0.4187 * g - 0.0813 * b]; const [kcb, kcr] = cbcr(kr, kg, kb); const kc = Math.max(kr, kg, kb), ki = kc === kg ? 1 : kc === kb ? 2 : 0, sp = v.spill / 100;
        for (let i = 0; i < p.length; i += 4) {
          const [cb, cr] = cbcr(p[i], p[i + 1], p[i + 2]), dist = Math.hypot(cb - kcb, cr - kcr), a = smooth(v.tol, v.tol + v.soft, dist);
          if (sp && a > 0) { const o = [0, 1, 2].filter(k => k !== ki); const lim = (p[i + o[0]] + p[i + o[1]]) / 2; if (p[i + ki] > lim) p[i + ki] = p[i + ki] - (p[i + ki] - lim) * sp; }
          p[i + 3] = Math.round(p[i + 3] * a);
        }
        x.putImageData(d, 0, 0);
      },
    });
    root.querySelector('.panel').prepend(field('Preset', preset));
  },

  /* ---- text on images ---- */
  'meme-generator'(root) {
    imageTool(root, {
      controls: { top: opt('Top text', input({ value: 'WHEN THE CODE WORKS' })), bottom: opt('Bottom text', input({ value: 'AND YOU DON\'T KNOW WHY' })), size: opt('Text size (% of height)', range(4, 20, 10)), upper: opt('', checkbox('UPPERCASE', true)) }, outType: 'jpg',
      render(ctx, img, v, cv) {
        const W = iw(img), H = ih(img); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.drawImage(img, 0, 0, W, H);
        const fs = H * v.size / 100; x.font = `900 ${fs}px Impact, "Arial Black", "Helvetica Neue", sans-serif`; x.textAlign = 'center'; x.lineJoin = 'round'; x.fillStyle = '#fff'; x.strokeStyle = '#000'; x.lineWidth = fs / 7;
        const prep = (s) => v.upper ? s.toUpperCase() : s; x.textBaseline = 'top';
        wrapLines(x, prep(v.top), W * 0.94).forEach((l, i) => { const y = fs * 0.25 + i * fs * 1.05; x.strokeText(l, W / 2, y); x.fillText(l, W / 2, y); });
        const bl = wrapLines(x, prep(v.bottom), W * 0.94).filter(Boolean); x.textBaseline = 'bottom';
        bl.forEach((l, i) => { const y = H - fs * 0.25 - (bl.length - 1 - i) * fs * 1.05; x.strokeText(l, W / 2, y); x.fillText(l, W / 2, y); });
      },
    });
  },
  'add-caption'(root) {
    imageTool(root, {
      controls: { text: opt('Caption', textarea({ value: 'Your caption here', rows: 2 })), pos: opt('Position', select([['below', 'Below image'], ['above', 'Above image']], 'below')), size: opt('Text size (% of width)', range(2, 12, 4, 0.5)), align: opt('Align', select(['center', 'left', 'right'], 'center')), bg: opt('Bar colour', color('#ffffff')), fg: opt('Text colour', color('#111111')) }, outType: 'png',
      render(ctx, img, v, cv) {
        const W = iw(img), H = ih(img), fs = W * v.size / 100, padX = fs * 0.8, padY = fs * 0.6, tmp = canvas(1, 1).getContext('2d');
        tmp.font = `500 ${fs}px system-ui, -apple-system, "Segoe UI", sans-serif`; const lines = wrapLines(tmp, v.text, W - padX * 2), bar = Math.round(lines.length * fs * 1.3 + padY * 2);
        cv.width = W; cv.height = H + bar; const x = cv.getContext('2d'); const by = v.pos === 'above' ? 0 : H; x.fillStyle = v.bg; x.fillRect(0, by, W, bar); x.drawImage(img, 0, v.pos === 'above' ? bar : 0, W, H);
        x.font = tmp.font; x.fillStyle = v.fg; x.textBaseline = 'middle'; x.textAlign = v.align; const tx = v.align === 'center' ? W / 2 : v.align === 'left' ? padX : W - padX;
        lines.forEach((l, i) => x.fillText(l, tx, by + padY + fs * 0.65 + i * fs * 1.3));
      },
    });
  },
  'add-text-to-image'(root) {
    imageTool(root, {
      controls: {
        text: opt('Text', textarea({ value: 'Your text', rows: 2 })), font: opt('Font', select([['system-ui, sans-serif', 'Sans'], ['Georgia, serif', 'Serif'], ['ui-monospace, Menlo, monospace', 'Mono'], ['Impact, "Arial Black", sans-serif', 'Impact'], ['"Brush Script MT", cursive', 'Script']], 'system-ui, sans-serif')),
        size: opt('Size (% of width)', range(2, 40, 10)), bold: opt('', checkbox('Bold', true)), italic: opt('', checkbox('Italic', false)), fg: opt('Colour', color('#ffffff')), oc: opt('Outline colour', color('#000000')), ow: opt('Outline width', range(0, 20, 4)),
        px: opt('Horizontal position (%)', range(0, 100, 50)), py: opt('Vertical position (%)', range(0, 100, 50)), align: opt('Align', select(['center', 'left', 'right'], 'center')), rot: opt('Rotate (°)', range(-180, 180, 0)), op: opt('Opacity (%)', range(5, 100, 100)),
      }, outType: 'png',
      render(ctx, img, v, cv) {
        const W = iw(img), H = ih(img); cv.width = W; cv.height = H; const x = cv.getContext('2d'); x.drawImage(img, 0, 0, W, H);
        const fs = W * v.size / 100; x.font = `${v.italic ? 'italic ' : ''}${v.bold ? '700' : '400'} ${fs}px ${v.font}`; x.textAlign = v.align; x.textBaseline = 'middle'; x.globalAlpha = v.op / 100; x.lineJoin = 'round';
        const lines = String(v.text).split('\n'); x.save(); x.translate(W * v.px / 100, H * v.py / 100); x.rotate(v.rot * Math.PI / 180);
        lines.forEach((l, i) => { const y = (i - (lines.length - 1) / 2) * fs * 1.2; if (v.ow > 0) { x.strokeStyle = v.oc; x.lineWidth = v.ow * fs / 40; x.strokeText(l, 0, y); } x.fillStyle = v.fg; x.fillText(l, 0, y); });
        x.restore();
      },
    });
  },
  'image-to-ascii'(root) {
    let img = null, plainText = '', html = ''; const err = errorBox();
    const RAMPS = { classic: ' .:-=+*#%@', blocks: ' ░▒▓█', detailed: ' .\'`^",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$', binary: ' 01' };
    const cols_ = num(100, { min: 10, max: 300 }), ramp = select([['classic', 'Classic ASCII'], ['blocks', 'Unicode blocks'], ['detailed', 'Detailed'], ['binary', 'Binary']], 'classic');
    const inv = checkbox('Invert (for dark text on light)', false), col = checkbox('Coloured (HTML)', false);
    const pre = h('pre', { class: 'out', style: { fontSize: '7px', lineHeight: '1', overflow: 'auto', maxHeight: '70vh', whiteSpace: 'pre' } });
    const run = () => {
      if (!img) return; const W = clampInt(cols_.value, 10, 300, 100), H = Math.max(1, Math.round(W * ih(img) / iw(img) * 0.5)); const c = canvas(W, H), x = ctxOf(c); x.drawImage(img, 0, 0, W, H);
      const p = x.getImageData(0, 0, W, H).data, chars = RAMPS[ramp.value]; let t = '', hm = '', run_ = '', runC = '';
      const flush = () => { if (run_) hm += `<span style="color:${runC}">${run_.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</span>`; run_ = ''; };
      for (let j = 0; j < H; j++) {
        for (let i = 0; i < W; i++) {
          const k = (j * W + i) * 4, a = p[k + 3] / 255, l = (0.299 * p[k] + 0.587 * p[k + 1] + 0.114 * p[k + 2]) / 255 * a + (1 - a);
          const dens = col.checked ? (inv.checked ? 1 - l : l) : (inv.checked ? l : 1 - l);
          const ch = chars[Math.min(chars.length - 1, Math.floor(dens * chars.length))] ?? ' ';
          t += ch;
          if (col.checked) { const cc = `rgb(${p[k] & 0xf0},${p[k + 1] & 0xf0},${p[k + 2] & 0xf0})`; if (cc !== runC) { flush(); runC = cc; } run_ += ch; }
        }
        t += '\n'; if (col.checked) { run_ += '\n'; }
      }
      flush(); plainText = t.replace(/\s+$/, ''); html = hm;
      if (col.checked) { pre.style.background = '#000'; pre.innerHTML = hm; } else { pre.style.background = ''; pre.textContent = plainText; }
    };
    for (const c of [cols_, ramp, inv, col]) { c.addEventListener('input', run); c.addEventListener('change', run); }
    root.append(fileDrop({ accept: 'image/*', onFiles: async ([f]) => { try { img = await loadImage(f); err.textContent = ''; run(); } catch (e) { err.textContent = e.message; } } }),
      panel(row(field('Columns', cols_), field('Characters', ramp), inv, col)), err,
      actions(copyBtn(() => plainText, 'Copy text'), button('Download .txt', () => download(plainText, 'ascii.txt', 'text/plain')), button('Download .html', () => download(`<!doctype html><meta charset="utf-8"><body style="background:#000;color:#fff"><pre style="font:8px/1 monospace">${col.checked ? html : plainText.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`, 'ascii.html', 'text/html'))), pre);
  },

  /* ---- sprites, placeholders, encoders ---- */
  'sprite-sheet-generator'(root) {
    const err = errorBox(); const colsN = num(0, { min: 0, max: 100 }), padN = num(0, { min: 0, max: 100 }), prefix = input({ value: 'sprite' });
    const cv = canvas(10, 10); cv.style.maxWidth = '100%'; cv.style.height = 'auto'; const cssO = textarea({ readonly: true, rows: 8 }), jsonO = textarea({ readonly: true, rows: 8 }); const prev = checkerBox(cv);
    let meta = null; const list = orderList(() => render());
    const render = () => {
      const it = list.items; if (!it.length) { cv.width = cv.height = 1; cssO.value = jsonO.value = ''; return; }
      const cw = Math.max(...it.map(e => iw(e.img))), ch = Math.max(...it.map(e => ih(e.img))), pd = clampInt(padN.value, 0, 100, 0), c = clampInt(colsN.value, 0, 100, 0) || Math.ceil(Math.sqrt(it.length)), r = Math.ceil(it.length / c);
      cv.width = c * (cw + pd) + pd; cv.height = r * (ch + pd) + pd; const x = cv.getContext('2d'); x.clearRect(0, 0, cv.width, cv.height); const frames = {}; const used = new Set(); let css = `.${prefix.value} { display: inline-block; background: url(sprites.png) no-repeat; }\n`;
      it.forEach((e, i) => {
        const px = pd + (i % c) * (cw + pd), py = pd + ((i / c) | 0) * (ch + pd); x.drawImage(e.img, px, py);
        let n = safeName(e.file.name), k = 1; const b = n; while (used.has(n)) n = b + '-' + k++; used.add(n); frames[n] = { x: px, y: py, w: iw(e.img), h: ih(e.img) };
        css += `.${prefix.value}-${n} { width: ${iw(e.img)}px; height: ${ih(e.img)}px; background-position: -${px}px -${py}px; }\n`;
      });
      cssO.value = css; jsonO.value = JSON.stringify({ meta: { image: 'sprites.png', size: { w: cv.width, h: cv.height } }, frames }, null, 2); meta = true;
    };
    for (const c of [colsN, padN, prefix]) c.addEventListener('input', render);
    root.append(fileDrop({ accept: 'image/*', multiple: true, label: 'Drop icons or frames', onFiles: (f) => list.add(f, err) }), list.el,
      panel(row(field('Columns (0 = auto)', colsN), field('Padding (px)', padN), field('CSS class prefix', prefix))), err, prev,
      actions(button('Download PNG', async () => { if (meta) download(await canvasToBlob(cv, 'image/png'), 'sprites.png'); }, 'primary'), button('Download CSS', () => download(cssO.value, 'sprites.css', 'text/css')), button('Download JSON', () => download(jsonO.value, 'sprites.json', 'application/json'))),
      cols(field('CSS', cssO), field('JSON', jsonO)));
  },
  'placeholder-image'(root) {
    const W = num(600, { min: 1, max: 8000 }), H = num(400, { min: 1, max: 8000 }), bg = color('#cbd5e1'), fg = color('#475569'), text = input({ placeholder: 'default: width × height' }), fmt = select([['png', 'PNG'], ['jpg', 'JPG'], ['webp', 'WebP'], ['svg', 'SVG']], 'png');
    const preset = select([['', 'Common sizes…'], ['150x150', '150 × 150'], ['300x200', '300 × 200'], ['600x400', '600 × 400'], ['800x600', '800 × 600'], ['1280x720', '1280 × 720'], ['1920x1080', '1920 × 1080'], ['1200x630', '1200 × 630 (social)']], '');
    preset.addEventListener('change', () => { if (preset.value) { [W.value, H.value] = preset.value.split('x'); draw(); } });
    const cv = canvas(10, 10); cv.style.maxWidth = '100%'; cv.style.height = 'auto'; const prev = h('div', { class: 'preview' }, cv); const svgOf = () => {
      const w = clampInt(W.value, 1, 8000, 600), hh = clampInt(H.value, 1, 8000, 400), t = (text.value || `${w} × ${hh}`).replace(/&/g, '&amp;').replace(/</g, '&lt;'), fs = Math.max(8, Math.min(hh * 0.3, w / (t.length * 0.62 || 1)));
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${hh}" viewBox="0 0 ${w} ${hh}"><rect width="100%" height="100%" fill="${bg.value}"/><text x="50%" y="50%" fill="${fg.value}" font-family="system-ui, sans-serif" font-size="${fs.toFixed(1)}" font-weight="600" text-anchor="middle" dominant-baseline="central">${t}</text></svg>`;
    };
    const draw = () => {
      const w = clampInt(W.value, 1, 8000, 600), hh = clampInt(H.value, 1, 8000, 400); cv.width = w; cv.height = hh; const x = cv.getContext('2d'); x.fillStyle = bg.value; x.fillRect(0, 0, w, hh);
      const t = text.value || `${w} × ${hh}`; let fs = Math.min(hh * 0.3, 400); x.font = `600 ${fs}px system-ui, sans-serif`; const m = x.measureText(t).width; if (m > w * 0.9) { fs *= w * 0.9 / m; x.font = `600 ${fs}px system-ui, sans-serif`; }
      x.fillStyle = fg.value; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, w / 2, hh / 2 + fs * 0.04);
    };
    for (const c of [W, H, bg, fg, text]) c.addEventListener('input', draw);
    const err = errorBox();
    root.append(panel(row(field('Width', W), field('Height', H), field('Sizes', preset)), row(field('Background', bg), field('Text colour', fg), field('Label', text), field('Format', fmt))), prev, err,
      actions(button('Download', async () => { err.textContent = ''; try { const n = `placeholder-${W.value}x${H.value}`; if (fmt.value === 'svg') download(svgOf(), n + '.svg', 'image/svg+xml'); else download(await enc(cv, fmt.value, 0.92, bg.value), `${n}.${fmt.value}`); } catch (e) { err.textContent = e.message; } }, 'primary'),
        button('Copy SVG data URI', () => copy('data:image/svg+xml;utf8,' + encodeURIComponent(svgOf())))));
    draw();
  },
  'image-to-base64'(root) {
    let uri = '', file = null; const err = errorBox(); const fmt = select([['uri', 'Data URI'], ['raw', 'Base64 only'], ['img', 'HTML <img>'], ['css', 'CSS background'], ['md', 'Markdown']], 'uri');
    const o = textarea({ readonly: true, rows: 10 }), info = h('p', { class: 'note' }), prev = h('div', { class: 'preview' });
    const show = () => {
      if (!uri) return; const raw = uri.split(',')[1] || '';
      o.value = ({ uri, raw, img: `<img src="${uri}" alt="">`, css: `background-image: url("${uri}");`, md: `![](${uri})` })[fmt.value];
      info.textContent = `${file.name} · ${fmtBytes(file.size)} → ${fmtBytes(o.value.length)} text`;
    };
    fmt.addEventListener('change', show);
    root.append(fileDrop({ accept: 'image/*,.svg', onFiles: async ([f]) => { try { file = f; uri = await readDataURL(f); clear(prev).append(h('img', { src: uri, style: { maxHeight: '220px' } })); err.textContent = ''; show(); } catch (e) { err.textContent = e.message; } } }),
      panel(row(field('Output as', fmt))), err, info, prev, o, actions(copyBtn(() => o.value, 'Copy'), button('Download .txt', () => o.value && download(o.value, 'image-base64.txt', 'text/plain'))));
  },
  'batch-images'(root) {
    const controls = { w: opt('Max width (px)', num('', { min: 1, placeholder: 'no limit' })), hh: opt('Max height (px)', num('', { min: 1, placeholder: 'no limit' })), fmt: opt('Output format', select([['same', 'Same as input'], ['jpg', 'JPG'], ['webp', 'WebP'], ['png', 'PNG']], 'webp')), q: opt('Quality', range(0.3, 1, 0.8, 0.01)), bg: opt('Background for transparency (JPG)', color('#ffffff')) };
    batchTool(root, {
      controls, text: 'Resize, convert and compress in one pass; everything is bundled into a ZIP.', action: 'Process to ZIP', zipName: 'images.zip',
      async run(img, f, v) {
        let W = iw(img), H = ih(img); const k = Math.min(1, nz(v.w, 0) > 0 ? v.w / W : 1, nz(v.hh, 0) > 0 ? v.hh / H : 1); W = Math.max(1, Math.round(W * k)); H = Math.max(1, Math.round(H * k));
        const c = canvas(W, H), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, W, H);
        const t = v.fmt === 'same' ? (/jpe?g$/i.test(f.type) ? 'jpg' : /webp$/i.test(f.type) ? 'webp' : 'png') : v.fmt;
        return { blob: await enc(c, t, nz(v.q, 0.8), v.bg), name: `${baseName(f.name)}.${t}` };
      },
    });
  },
  'pdf-images'(root) {
    const err = errorBox(), status = h('p', { class: 'note' }), grid = h('div', { class: 'thumbs' }); let imgs = [], base = 'pdf';
    const minSz = num(32, { min: 1, max: 5000 }); const zipBtn = button('Download all (ZIP)', async () => { if (imgs.length) download(await zipBlobs(imgs), base + '-images.zip'); }, 'primary'); zipBtn.classList.add('hidden');
    root.append(fileDrop({ accept: 'application/pdf,.pdf', label: 'Drop a PDF', onFiles: async ([f]) => {
      err.textContent = ''; clear(grid); imgs = []; zipBtn.classList.add('hidden'); base = baseName(f.name);
      try {
        status.textContent = 'Reading PDF…'; const pdfjs = await lib.pdfjs(); const doc = await pdfjs.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise, OPS = pdfjs.OPS, min = clampInt(minSz.value, 1, 5000, 32);
        for (let p = 1; p <= doc.numPages; p++) {
          status.textContent = `Scanning page ${p} of ${doc.numPages}…`; const page = await doc.getPage(p), ops = await page.getOperatorList(), seen = new Set(); let n = 0;
          for (let i = 0; i < ops.fnArray.length; i++) {
            const fn = ops.fnArray[i]; let o = null;
            if (fn === OPS.paintInlineImageXObject) o = ops.argsArray[i][0];
            else if (fn === OPS.paintImageXObject || fn === OPS.paintImageXObjectRepeat) { const id = ops.argsArray[i][0]; if (seen.has(id)) continue; seen.add(id); o = await getPdfObj(page, id); }
            else continue;
            const c = objToCanvas(o); if (!c || c.width < min || c.height < min) continue;
            const blob = await canvasToBlob(c, 'image/png'), name = `${base}-p${p}-${++n}.png`; imgs.push({ name, blob });
            grid.append(h('div', { style: { textAlign: 'center' } }, h('img', { src: URL.createObjectURL(blob), style: { width: '140px', height: '110px', objectFit: 'contain', borderRadius: '6px', background: CHECKER } }), h('div', { class: 'note' }, `p${p} · ${c.width}×${c.height}`), button('Download', () => download(blob, name))));
          }
        }
        if (imgs.length) { status.textContent = `${imgs.length} image(s) extracted from ${doc.numPages} page(s)`; zipBtn.classList.remove('hidden'); }
        else status.textContent = 'No embedded raster images were found. This PDF may contain only text and vector graphics, or its images use a format that cannot be pulled out directly. To capture whole pages instead, use the PDF to Images tool.';
      } catch (e) { err.textContent = e.message || 'Could not read that PDF'; status.textContent = ''; }
    } }), panel(row(field('Ignore images smaller than (px)', minSz), note('Set before dropping the PDF. Tiny images are usually bullets and decorations.'))), err, status, actions(zipBtn), grid);
  },
  'svg-to-png'(root) {
    const sample = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120"><defs><linearGradient id="g" x1="0" x2="1"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#9333ea"/></linearGradient></defs><rect width="200" height="120" rx="16" fill="url(#g)"/><circle cx="60" cy="60" r="28" fill="#fff" opacity=".9"/><path d="M110 78l20-36 20 36z" fill="#fff"/></svg>';
    const src = textarea({ value: sample, rows: 8 }), width = num(1024, { min: 1, max: 8000 }), bg = color('#ffffff'), transp = checkbox('Transparent background', true);
    const err = errorBox(), cv = canvas(10, 10); cv.style.maxWidth = '100%'; cv.style.height = 'auto'; const prev = checkerBox(cv), info = h('span', { class: 'note' });
    const render = async () => {
      err.textContent = '';
      try {
        const doc = new DOMParser().parseFromString(src.value, 'image/svg+xml'), svg = doc.documentElement; if (svg.nodeName !== 'svg' || doc.querySelector('parsererror')) throw new Error('That is not valid SVG');
        let vw = parseFloat(svg.getAttribute('width')), vh = parseFloat(svg.getAttribute('height')); const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
        if ((!vw || !vh || /%/.test(svg.getAttribute('width') || '')) && vb.length === 4) { vw = vb[2]; vh = vb[3]; } if (!vw || !vh) { vw = 300; vh = 150; }
        const W = clampInt(width.value, 1, 8000, 1024), H = Math.max(1, Math.round(W * vh / vw)); svg.setAttribute('width', W); svg.setAttribute('height', H); if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${vw} ${vh}`);
        if (!svg.getAttribute('xmlns')) svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const im = await loadImage(URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })));
        cv.width = W; cv.height = H; const x = cv.getContext('2d'); if (!transp.checked) { x.fillStyle = bg.value; x.fillRect(0, 0, W, H); } x.drawImage(im, 0, 0, W, H); info.textContent = `${W} × ${H}px`;
      } catch (e) { err.textContent = e.message; }
    };
    for (const c of [src, width, bg, transp]) { c.addEventListener('input', render); c.addEventListener('change', render); }
    root.append(fileDrop({ accept: '.svg,image/svg+xml', label: 'Drop an SVG file (or paste code below)', onFiles: async ([f]) => { src.value = await f.text(); render(); } }), field('SVG code', src),
      panel(row(field('Output width (px)', width), field('Background', bg), transp)), err, prev, actions(button('Download PNG', async () => { await render(); download(await canvasToBlob(cv, 'image/png'), 'image.png'); }, 'primary'), info));
    render();
  },
  'color-blindness-simulator'(root) {
    const type = select([['none', 'Normal vision (original)'], ...CB_TYPES], 'deutan'), sev = range(10, 100, 100, 5);
    const pal = textarea({ value: '#e53935, #43a047, #1e88e5, #fdd835, #8e24aa', rows: 2 }), palOut = h('div', { class: 'row' });
    const drawPal = () => {
      const m = cbMatrix(type.value, sev.value / 100), cs = (pal.value.match(/#[0-9a-f]{6}/gi) || []);
      clear(palOut).append(...cs.map(c => { const [r, g, b] = hexRgb(c), [R, G, B] = applyCb(m, r, g, b), hex = '#' + [R, G, B].map(v => v.toString(16).padStart(2, '0')).join(''); const sw = (col, lab) => h('div', { style: { width: '84px', textAlign: 'center' } }, h('div', { style: { height: '44px', background: col, borderRadius: '6px' } }), h('div', { class: 'note mono' }, lab)); return h('div', { style: { display: 'flex', gap: '4px' } }, sw(c, c), sw(hex, hex)); }));
    };
    const t = imageTool(root, {
      controls: { type: opt('Vision type', type), sev: opt('Severity (%)', sev) }, outType: 'png', note: 'Simulated with the Machado et al. model in linear light. Severity below 100% approximates the "-anomaly" (weak, not absent) forms.',
      render(ctx, img, v, cv) {
        cv.width = iw(img); cv.height = ih(img); const x = ctxOf(cv); x.drawImage(img, 0, 0); const m = cbMatrix(v.type, v.sev / 100), d = x.getImageData(0, 0, cv.width, cv.height), p = d.data;
        for (let i = 0; i < p.length; i += 4) { const [r, g, b] = applyCb(m, p[i], p[i + 1], p[i + 2]); p[i] = r; p[i + 1] = g; p[i + 2] = b; } x.putImageData(d, 0, 0); drawPal();
      },
    });
    for (const c of [type, sev, pal]) { c.addEventListener('input', drawPal); c.addEventListener('change', drawPal); }
    root.append(panel(field('Palette check (hex colours; original left, simulated right)', pal), palOut)); drawPal();
  },

  /* ---- generators ---- */
  'background-generator'(root) {
    const controls = {
      type: opt('Style', select([['mesh', 'Mesh gradient'], ['linear', 'Linear gradient'], ['radial', 'Radial gradient'], ['noise', 'Noise'], ['pattern', 'Pattern']], 'mesh')),
      c1: opt('Colour 1', color('#6366f1')), c2: opt('Colour 2', color('#ec4899')), c3: opt('Colour 3', color('#f59e0b')), c4: opt('Colour 4', color('#22d3ee')),
      kind: opt('Pattern', select(PATTERNS, 'dots')), scale: opt('Pattern size', range(8, 120, 36)), seed: opt('Seed', num(7, { min: 1, step: 1 })),
    };
    genTool(root, {
      controls, size: [1920, 1080],
      draw(x, w, hh, v) {
        const cs = [v.c1, v.c2, v.c3, v.c4];
        if (v.type === 'mesh') drawMesh(x, w, hh, cs, +v.seed);
        else if (v.type === 'linear') { const r = mulberry32(+v.seed || 1), a = r() * Math.PI * 2, d = Math.hypot(w, hh) / 2, g = x.createLinearGradient(w / 2 - Math.cos(a) * d, hh / 2 - Math.sin(a) * d, w / 2 + Math.cos(a) * d, hh / 2 + Math.sin(a) * d); cs.slice(0, 3).forEach((c, i) => g.addColorStop(i / 2, c)); x.fillStyle = g; x.fillRect(0, 0, w, hh); }
        else if (v.type === 'radial') { const g = x.createRadialGradient(w / 2, hh / 2, 0, w / 2, hh / 2, Math.hypot(w, hh) / 2); cs.slice(0, 3).forEach((c, i) => g.addColorStop(i / 2, c)); x.fillStyle = g; x.fillRect(0, 0, w, hh); }
        else if (v.type === 'noise') { drawMesh(x, w, hh, cs, +v.seed); const g = canvas(w, hh); drawNoise(g.getContext('2d'), w, hh, { overlay: true, amount: 22, seed: +v.seed }); x.drawImage(g, 0, 0); }
        else drawPattern(x, w, hh, { kind: v.kind, fg: v.c2, bg: v.c1, size: v.scale, thickness: Math.max(2, v.scale / 10) });
      },
      extra: [(render) => button('Randomise', () => { const r = () => '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'); ['c1', 'c2', 'c3', 'c4'].forEach(k => { controls[k].value = r(); }); controls.seed.value = Math.floor(Math.random() * 9999) + 1; render(); })],
    });
  },
  'mesh-gradient-generator'(root) {
    const count = opt('Colours', select(['2', '3', '4', '5', '6'], '4'));
    const controls = { count, c1: opt('Colour 1', color('#ff6ec4')), c2: opt('Colour 2', color('#7873f5')), c3: opt('Colour 3', color('#4adeff')), c4: opt('Colour 4', color('#ffd86f')), c5: opt('Colour 5', color('#a7f3d0')), c6: opt('Colour 6', color('#fda4af')), seed: opt('Seed', num(3, { min: 1, step: 1 })) };
    const cs = (v) => ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].slice(0, +v.count).map(k => v[k]);
    genTool(root, {
      controls, size: [1600, 900], draw: (x, w, hh, v) => drawMesh(x, w, hh, cs(v), +v.seed), css: (v) => meshCss(cs(v), +v.seed),
      extra: [(render) => button('Randomise', () => { ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'].forEach(k => { controls[k].value = '#' + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0'); }); controls.seed.value = Math.floor(Math.random() * 9999) + 1; render(); }), () => h('span', { class: 'note' }, 'The CSS is a close, resolution-independent approximation of the PNG.')],
    });
  },
  'pattern-generator'(root) {
    genTool(root, {
      controls: { kind: opt('Pattern', select(PATTERNS, 'dots')), fg: opt('Ink', color('#2563eb')), bg: opt('Background', color('#f8fafc')), size: opt('Cell size', range(8, 160, 40)), thickness: opt('Thickness', range(1, 20, 4)) },
      size: [1200, 800], draw: (x, w, hh, v) => drawPattern(x, w, hh, v),
    });
  },
  'noise-texture-generator'(root) {
    genTool(root, {
      controls: { base: opt('Base colour', color('#808080')), amount: opt('Intensity (%)', range(1, 100, 30)), mono: opt('', checkbox('Monochrome grain', true)), overlay: opt('', checkbox('Transparent grain overlay (for layering)', false)), seed: opt('Seed', num(1, { min: 1, step: 1 })) },
      size: [512, 512], draw: (x, w, hh, v) => drawNoise(x, w, hh, { ...v, amount: +v.amount, seed: +v.seed }),
    });
  },
  'css-pattern-generator'(root) {
    const GRADS = {
      dots: ({ fg, s, t }) => `background-image: radial-gradient(circle, ${fg} ${t}px, transparent ${t + 0.5}px);\nbackground-size: ${s}px ${s}px;`,
      grid: ({ fg, s, t }) => `background-image: linear-gradient(${fg} ${t}px, transparent ${t}px), linear-gradient(90deg, ${fg} ${t}px, transparent ${t}px);\nbackground-size: ${s}px ${s}px;`,
      stripes: ({ fg, s, t }) => `background-image: repeating-linear-gradient(90deg, ${fg} 0 ${t}px, transparent ${t}px ${s}px);`,
      horizontal: ({ fg, s, t }) => `background-image: repeating-linear-gradient(0deg, ${fg} 0 ${t}px, transparent ${t}px ${s}px);`,
      diagonal: ({ fg, s, t }) => `background-image: repeating-linear-gradient(45deg, ${fg} 0 ${t}px, transparent ${t}px ${s}px);`,
      checks: ({ fg, bg, s }) => `background-image: conic-gradient(${fg} 25%, ${bg} 0 50%, ${fg} 0 75%, ${bg} 0);\nbackground-size: ${s}px ${s}px;`,
      zigzag: ({ fg, s }) => `background: linear-gradient(135deg, ${fg} 25%, transparent 25%) ${-s / 2}px 0 / ${s}px ${s}px,\n  linear-gradient(225deg, ${fg} 25%, transparent 25%) ${-s / 2}px 0 / ${s}px ${s}px,\n  linear-gradient(315deg, ${fg} 25%, transparent 25%) 0 0 / ${s}px ${s}px,\n  linear-gradient(45deg, ${fg} 25%, transparent 25%) 0 0 / ${s}px ${s}px;`,
    };
    const kind = select(Object.keys(GRADS), 'dots'), fg = color('#2563eb'), bg = color('#f8fafc'), size = range(6, 120, 24), thick = range(1, 20, 2);
    const box = h('div', { style: { height: '280px', borderRadius: '12px', border: '1px solid var(--border, #8884)' } }), o = textarea({ readonly: true, rows: 6 });
    const run = () => {
      const s = size.value, t = thick.value, css = (kind.value === 'zigzag' ? `background-color: ${bg.value};\n` : `background-color: ${bg.value};\n`) + GRADS[kind.value]({ fg: fg.value, bg: bg.value, s, t });
      o.value = css; box.style.cssText = css.replace(/\n/g, ' ') + 'height:280px;border-radius:12px;border:1px solid #8884;';
    };
    for (const c of [kind, fg, bg, size, thick]) { c.addEventListener('input', run); c.addEventListener('change', run); }
    root.append(panel(row(field('Pattern', kind), field('Ink', fg), field('Background', bg), field('Cell size (px)', size), field('Thickness (px)', thick))), box, field('CSS', o), actions(copyBtn(() => o.value, 'Copy CSS')));
    run();
  },
  'webcam-photo'(root) {
    let stream = null; const err = errorBox(); const shots = []; const grid = h('div', { class: 'thumbs' });
    const video = h('video', { autoplay: true, muted: true, playsinline: true, style: { width: '100%', maxWidth: '640px', borderRadius: '10px', background: '#000', display: 'block' } });
    const overlay = h('div', { class: 'big', style: { position: 'absolute', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontSize: '96px', textShadow: '0 2px 12px #000a', pointerEvents: 'none' } });
    const dev = select([['', 'Default camera']], ''), delay = select([['0', 'No countdown'], ['3', '3 seconds'], ['5', '5 seconds'], ['10', '10 seconds']], '3'), mirror = checkbox('Mirror preview and photos', true), fmt = select([['png', 'PNG'], ['jpg', 'JPG']], 'jpg');
    const stop = () => { stream && stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; };
    onLeave(stop);
    const start = async () => {
      err.textContent = ''; stop();
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('This browser does not support camera access (HTTPS is required).');
        stream = await navigator.mediaDevices.getUserMedia({ video: dev.value ? { deviceId: { exact: dev.value }, width: { ideal: 1920 } } : { width: { ideal: 1920 } }, audio: false }); video.srcObject = stream; await video.play().catch(() => {});
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput'), cur = stream.getVideoTracks()[0].getSettings().deviceId;
        clear(dev).append(...cams.map((c, i) => h('option', { value: c.deviceId }, c.label || 'Camera ' + (i + 1)))); if (cur) dev.value = cur; snap.disabled = false;
      } catch (e) { err.textContent = e.name === 'NotAllowedError' ? 'Camera permission was denied. Allow it in the address bar and try again.' : (e.message || 'Could not open the camera'); }
    };
    const sync = () => { video.style.transform = mirror.checked ? 'scaleX(-1)' : ''; };
    mirror.addEventListener('change', sync); sync(); dev.addEventListener('change', () => { if (stream) start(); });
    const take = async () => {
      if (!stream || !video.videoWidth) return; const c = canvas(video.videoWidth, video.videoHeight), x = c.getContext('2d');
      if (mirror.checked) { x.translate(c.width, 0); x.scale(-1, 1); } x.drawImage(video, 0, 0);
      const blob = await enc(c, fmt.value), name = `photo-${shots.length + 1}.${fmt.value}`; shots.push({ name, blob });
      grid.append(h('div', { style: { textAlign: 'center' } }, h('img', { src: URL.createObjectURL(blob), style: { width: '160px', borderRadius: '6px' } }), button('Download', () => download(blob, name)))); zipBtn.classList.toggle('hidden', shots.length < 2);
    };
    const snap = button('Take photo', async () => {
      snap.disabled = true; try { let n = +delay.value; while (n > 0) { overlay.textContent = n; await new Promise(r => setTimeout(r, 1000)); n--; } overlay.textContent = ''; await take(); } catch (e) { err.textContent = e.message; } finally { overlay.textContent = ''; snap.disabled = !stream; }
    }, 'primary'); snap.disabled = true;
    const zipBtn = button('Download all (ZIP)', async () => download(await zipBlobs(shots), 'photos.zip')); zipBtn.classList.add('hidden');
    root.append(panel(row(field('Camera', dev), field('Timer', delay), field('Format', fmt), mirror), h('div', { style: { marginTop: '12px' } }, actions(button('Start camera', start), snap, button('Stop camera', stop), zipBtn))),
      err, h('div', { style: { position: 'relative', maxWidth: '640px' } }, video, overlay), note('Photos stay in your browser. Nothing is uploaded.'), grid);
  },
};
