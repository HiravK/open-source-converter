// Image tools, part A. Merged into the "images" category by images.js.
import { h, panel, row, cols, field, num, input, checkbox, select, range, color, button, actions, note, errorBox, busy, fileDrop, download, fmtBytes, baseName, ext, table, kv, stats, imageTool, loadImage, canvas, imageToCanvas, canvasToBlob, MIME, mapPixels, convolve, opt, clear, debounce, copyBtn, toast, textarea, onLeave } from '../ui.js';
import { lib, pdfToCanvases } from '../libs.js';

/* ======================= helpers ======================= */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const hex2rgb = (hx) => { const n = parseInt(hx.replace('#', ''), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgb2hex = (r, g, b) => '#' + [r, g, b].map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
const gcd = (a, b) => b ? gcd(b, a % b) : a;
const fmtLabel = (f) => f === 'same' ? 'Same as input' : f === 'jpg' ? 'JPEG' : f === 'webp' ? 'WebP' : f.toUpperCase();
const fmtSelect = (formats, value) => select(formats.map(f => [f, fmtLabel(f)]), value || formats[0]);
const defFmt = (file, list = ['png', 'jpg', 'webp']) => { const e = ext(file.name); const f = e === 'jpeg' ? 'jpg' : e; return list.includes(f) ? f : list[0]; };
const sz = (s) => [s.naturalWidth || s.width, s.naturalHeight || s.height];
const isImg = (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name);

/** Open an image File. keep=true leaves the blob URL alive (for thumbnails). */
async function openImg(file, keep = false) {
  const url = URL.createObjectURL(file);
  try { return await loadImage(url); } finally { if (!keep) URL.revokeObjectURL(url); }
}
function flatten(c, bg = '#ffffff') { const o = canvas(c.width, c.height); const x = o.getContext('2d'); x.fillStyle = bg; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0); return o; }
async function encode(c, fmt, q = 0.9) {
  const mime = MIME[fmt]; if (!mime) throw new Error('Unknown format');
  const src = fmt === 'jpg' || fmt === 'jpeg' ? flatten(c) : c;
  const b = await canvasToBlob(src, mime, q);
  if (b.type && b.type !== mime) throw new Error(fmtLabel(fmt) + ' export is not supported by this browser. Try PNG, JPEG or WebP.');
  return b;
}
function resizeCanvas(src, w, hh) {
  w = Math.max(1, Math.round(w)); hh = Math.max(1, Math.round(hh));
  let cur = src, [cw, ch] = sz(src);
  while (cw / 2 >= w && ch / 2 >= hh) {
    const nw = Math.max(w, Math.floor(cw / 2)), nh = Math.max(hh, Math.floor(ch / 2));
    const t = canvas(nw, nh), x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, nw, nh); cur = t; cw = nw; ch = nh;
  }
  const o = canvas(w, hh), x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(cur, 0, 0, w, hh); return o;
}
/** Rotate by any angle (degrees) and/or flip. Canvas grows to hold the result. */
function transformCanvas(src, { rot = 0, flipH = false, flipV = false, bg = null } = {}) {
  const [sw, sh] = sz(src); const a = rot * Math.PI / 180;
  const cs = Math.abs(Math.cos(a)), sn = Math.abs(Math.sin(a));
  const W = Math.max(1, Math.round(sw * cs + sh * sn)), H = Math.max(1, Math.round(sw * sn + sh * cs));
  const o = canvas(W, H), x = o.getContext('2d');
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, W, H); }
  x.imageSmoothingQuality = 'high';
  x.translate(W / 2, H / 2); x.rotate(a); x.scale(flipH ? -1 : 1, flipV ? -1 : 1); x.drawImage(src, -sw / 2, -sh / 2);
  return o;
}
function cropToRatio(c, r) {
  if (!r) return c; const [w, hh] = sz(c); let cw = w, ch = w / r; if (ch > hh) { ch = hh; cw = hh * r; }
  cw = Math.round(cw); ch = Math.round(ch);
  const o = canvas(cw, ch); o.getContext('2d').drawImage(c, (w - cw) / 2, (hh - ch) / 2, cw, ch, 0, 0, cw, ch); return o;
}
const RATIOS = [['0', 'Free'], ['1', '1:1'], ['1.3333', '4:3'], ['1.5', '3:2'], ['1.7778', '16:9'], ['0.8', '4:5'], ['0.6667', '2:3'], ['0.5625', '9:16']];
async function zipDownload(items, name) {
  const JSZip = await lib.jszip(); const z = new JSZip(); const used = {};
  for (const it of items) {
    const k = used[it.name] = (used[it.name] || 0) + 1;
    z.file(k > 1 ? baseName(it.name) + '-' + k + (ext(it.name) ? '.' + ext(it.name) : '') : it.name, it.blob);
  }
  download(await z.generateAsync({ type: 'blob', compression: 'STORE' }), name);
}
/** Drop one image, then build the tool UI in a holder: build(holder, img, file). */
function withImage(root, build, { accept = 'image/*' } = {}) {
  const holder = h('div'), err = errorBox();
  root.append(fileDrop({ accept, onFiles: async ([f]) => {
    err.textContent = '';
    try { const img = await openImg(f); clear(holder); await build(holder, img, f); } catch (e) { err.textContent = e.message || String(e); }
  } }), err, holder);
}
/** Download-format bar for a canvas supplied lazily. */
function exportBar(getCanvas, file, suffix = '-edited', formats = ['png', 'jpg', 'webp']) {
  const f = fmtSelect(formats, defFmt(file, formats)); const q = range(40, 100, 92, 1);
  const el = actions(button('Download', async () => {
    try { const t = f.value; download(await encode(getCanvas(), t, q.value / 100), baseName(file.name) + suffix + '.' + t); } catch (e) { toast(e.message); }
  }, 'primary'), f, h('span', { class: 'note' }, 'Quality'), q);
  return { el, f, q };
}
const showCanvas = (cv) => { cv.style.maxWidth = '100%'; cv.style.height = 'auto'; cv.style.display = 'block'; return h('div', { class: 'preview' }, cv); };

/** Box blur on RGBA data (alpha untouched). */
function blurDir(src, dst, w, hh, r, horiz) {
  const n = horiz ? w : hh, lines = horiz ? hh : w, step = horiz ? 4 : w * 4, lineStep = horiz ? w * 4 : 4, div = 2 * r + 1;
  for (let l = 0; l < lines; l++) {
    const base = l * lineStep;
    for (let c = 0; c < 3; c++) {
      let sum = 0;
      for (let k = -r; k <= r; k++) sum += src[base + Math.min(n - 1, Math.max(0, k)) * step + c];
      for (let i = 0; i < n; i++) {
        dst[base + i * step + c] = sum / div;
        sum += src[base + Math.min(n - 1, i + r + 1) * step + c] - src[base + Math.max(0, i - r) * step + c];
      }
    }
    for (let i = 0; i < n; i++) dst[base + i * step + 3] = src[base + i * step + 3];
  }
}
function boxBlur(d, w, hh, r, passes = 2) {
  r = Math.max(1, Math.round(r)); const tmp = new Uint8ClampedArray(d.length);
  for (let p = 0; p < passes; p++) { blurDir(d, tmp, w, hh, r, true); blurDir(tmp, d, w, hh, r, false); }
}

/* ======================= pixel effects ======================= */
function adjustPix(ctx, w, hh, o) {
  const { b = 0, c = 0, s = 0, t = 0, f = 0, vig = 0 } = o;
  if (!(b || c || s || t || f || vig)) return;
  const cc = c * 2.55, cf = (259 * (cc + 255)) / (255 * (259 - cc)), sf = 1 + s / 100, tw = t * 0.5, lift = 255 * 0.2 * f / 100, bo = b * 2.55;
  const cx = w / 2, cy = hh / 2, md = Math.hypot(cx, cy);
  mapPixels(ctx, w, hh, (r, g, bl, a, i, x, y) => {
    r += tw; bl -= tw;
    const l = lum(r, g, bl); r = l + (r - l) * sf; g = l + (g - l) * sf; bl = l + (bl - l) * sf;
    r = cf * (r - 128) + 128 + bo; g = cf * (g - 128) + 128 + bo; bl = cf * (bl - 128) + 128 + bo;
    if (f) { const k = 1 - lift / 255; r = lift + r * k; g = lift + g * k; bl = lift + bl * k; }
    if (vig) { const k = 1 - vig / 100 * Math.pow(Math.max(0, (Math.hypot(x - cx, y - cy) / md - 0.3) / 0.7), 1.6); r *= k; g *= k; bl *= k; }
    return [r, g, bl];
  });
}
const gray = (x, w, hh) => mapPixels(x, w, hh, (r, g, b) => { const l = lum(r, g, b); return [l, l, l]; });
function pixelate(x, w, hh, b) {
  b = Math.max(1, Math.round(b)); const t = canvas(Math.ceil(w / b), Math.ceil(hh / b)); const tx = t.getContext('2d');
  tx.imageSmoothingQuality = 'high'; tx.drawImage(x.canvas, 0, 0, w, hh, 0, 0, t.width, t.height);
  x.clearRect(0, 0, w, hh); x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, t.width, t.height, 0, 0, t.width * b, t.height * b); x.imageSmoothingEnabled = true;
}
function poster(x, w, hh, n) {
  n = Math.max(2, Math.round(n)); mapPixels(x, w, hh, (r, g, b) => { const q = (v) => Math.round(Math.round(v / 255 * (n - 1)) * 255 / (n - 1)); return [q(r), q(g), q(b)]; });
}
// spec rows: [id,label,min,max,default,step] | [id,label,'color',hex] | [id,label,'check',bool]
const E = {
  grayscale: { label: 'Grayscale', c: [], apply: (x, w, hh) => gray(x, w, hh) },
  sepia: { label: 'Sepia', c: [['amount', 'Strength', 0, 100, 100]], apply: (x, w, hh, v) => { const a = v.amount / 100; mapPixels(x, w, hh, (r, g, b) => [lerp(r, .393 * r + .769 * g + .189 * b, a), lerp(g, .349 * r + .686 * g + .168 * b, a), lerp(b, .272 * r + .534 * g + .131 * b, a)]); } },
  invert: { label: 'Invert', c: [], apply: (x, w, hh) => mapPixels(x, w, hh, (r, g, b) => [255 - r, 255 - g, 255 - b]) },
  duotone: { label: 'Duotone', c: [['c1', 'Shadows', 'color', '#1e1b4b'], ['c2', 'Highlights', 'color', '#fbbf24']], apply: (x, w, hh, v) => { const a = hex2rgb(v.c1), b2 = hex2rgb(v.c2); mapPixels(x, w, hh, (r, g, b) => { const t = lum(r, g, b) / 255; return [lerp(a[0], b2[0], t), lerp(a[1], b2[1], t), lerp(a[2], b2[2], t)]; }); } },
  posterize: { label: 'Posterize', c: [['levels', 'Levels', 2, 16, 4]], apply: (x, w, hh, v) => poster(x, w, hh, v.levels) },
  threshold: { label: 'Threshold', c: [['t', 'Cutoff', 0, 255, 128]], apply: (x, w, hh, v) => mapPixels(x, w, hh, (r, g, b) => { const k = lum(r, g, b) >= v.t ? 255 : 0; return [k, k, k]; }) },
  emboss: { label: 'Emboss', c: [], apply: (x, w, hh) => { convolve(x, w, hh, [-2, -1, 0, -1, 1, 1, 0, 1, 2], 1, 128); gray(x, w, hh); } },
  edges: { label: 'Edge detection', c: [['gain', 'Gain', 1, 5, 1, 0.1], ['invert', 'Dark lines on white', 'check', false]], apply: (x, w, hh, v) => {
    const d = x.getImageData(0, 0, w, hh), p = d.data, g = new Float32Array(w * hh);
    for (let i = 0, n = 0; i < p.length; i += 4, n++) g[n] = lum(p[i], p[i + 1], p[i + 2]);
    for (let y = 0; y < hh; y++) {
      const a = Math.max(0, y - 1) * w, b = y * w, c = Math.min(hh - 1, y + 1) * w;
      for (let xx = 0; xx < w; xx++) {
        const l = Math.max(0, xx - 1), r = Math.min(w - 1, xx + 1);
        const gx = -g[a + l] - 2 * g[b + l] - g[c + l] + g[a + r] + 2 * g[b + r] + g[c + r];
        const gy = -g[a + l] - 2 * g[a + xx] - g[a + r] + g[c + l] + 2 * g[c + xx] + g[c + r];
        let m = Math.hypot(gx, gy) * v.gain; if (v.invert) m = 255 - m;
        const o = (b + xx) * 4; p[o] = p[o + 1] = p[o + 2] = m; p[o + 3] = 255;
      }
    }
    x.putImageData(d, 0, 0);
  } },
  sketch: { label: 'Pencil sketch', c: [['detail', 'Line softness', 2, 40, 12]], apply: (x, w, hh, v) => {
    const d = x.getImageData(0, 0, w, hh), p = d.data, g = new Uint8ClampedArray(w * hh), bl = x.createImageData(w, hh), q = bl.data;
    for (let i = 0, n = 0; i < p.length; i += 4, n++) { const l = lum(p[i], p[i + 1], p[i + 2]); g[n] = l; q[i] = q[i + 1] = q[i + 2] = 255 - l; q[i + 3] = 255; }
    boxBlur(q, w, hh, v.detail, 2);
    for (let i = 0, n = 0; i < p.length; i += 4, n++) { const o = Math.min(255, g[n] * 255 / (256 - q[i])); p[i] = p[i + 1] = p[i + 2] = o; p[i + 3] = 255; }
    x.putImageData(d, 0, 0);
  } },
  halftone: { label: 'Halftone dots', c: [['size', 'Dot spacing', 4, 40, 10], ['ink', 'Ink', 'color', '#111111'], ['paper', 'Paper', 'color', '#fffbeb']], apply: (x, w, hh, v) => {
    const p = x.getImageData(0, 0, w, hh).data, s = v.size, st = Math.max(1, s >> 2);
    x.fillStyle = v.paper; x.fillRect(0, 0, w, hh); x.fillStyle = v.ink;
    for (let cy = 0; cy < hh; cy += s) for (let cx = 0; cx < w; cx += s) {
      let sum = 0, n = 0;
      for (let yy = cy; yy < Math.min(hh, cy + s); yy += st) for (let xx = cx; xx < Math.min(w, cx + s); xx += st) { const i = (yy * w + xx) * 4; sum += lum(p[i], p[i + 1], p[i + 2]); n++; }
      const r = s * 0.5 * Math.sqrt(1 - sum / n / 255) * 1.2;
      if (r > 0.3) { x.beginPath(); x.arc(cx + s / 2, cy + s / 2, r, 0, Math.PI * 2); x.fill(); }
    }
  } },
  pixelate: { label: 'Pixelate', c: [['block', 'Block size', 2, 80, 12]], apply: (x, w, hh, v) => pixelate(x, w, hh, v.block) },
  colorize: { label: 'Colorize', c: [['tint', 'Tint', 'color', '#f97316'], ['amount', 'Strength', 0, 100, 70]], apply: (x, w, hh, v) => {
    const t = hex2rgb(v.tint), a = v.amount / 100;
    mapPixels(x, w, hh, (r, g, b) => {
      const k = lum(r, g, b) / 255, o = [0, 1, 2].map(i => k < .5 ? t[i] * k * 2 : t[i] + (255 - t[i]) * (k - .5) * 2);
      return [lerp(r, o[0], a), lerp(g, o[1], a), lerp(b, o[2], a)];
    });
  } },
  vignette: { label: 'Vignette', c: [['amount', 'Strength', 0, 100, 60]], apply: (x, w, hh, v) => adjustPix(x, w, hh, { vig: v.amount }) },
  grain: { label: 'Film grain', c: [['amount', 'Amount', 0, 100, 30], ['mono', 'Monochrome grain', 'check', true]], apply: (x, w, hh, v) => {
    const k = v.amount * 1.3;
    mapPixels(x, w, hh, (r, g, b) => { const n = (Math.random() - .5) * k; return v.mono ? [r + n, g + n, b + n] : [r + (Math.random() - .5) * k, g + (Math.random() - .5) * k, b + (Math.random() - .5) * k]; });
  } },
  blur: { label: 'Blur', c: [['radius', 'Radius', 1, 60, 8]], apply: (x, w, hh, v) => { const d = x.getImageData(0, 0, w, hh); boxBlur(d.data, w, hh, v.radius, 3); x.putImageData(d, 0, 0); } },
  sharpen: { label: 'Sharpen', c: [['amount', 'Amount', 0, 100, 50]], apply: (x, w, hh, v) => { const a = v.amount / 100; convolve(x, w, hh, [0, -a, 0, -a, 1 + 4 * a, -a, 0, -a, 0], 1, 0); } },
  gamma: { label: 'Gamma', c: [['g', 'Gamma (above 1 brightens)', 0.2, 3, 1.5, 0.05]], apply: (x, w, hh, v) => { const lut = Array.from({ length: 256 }, (_, i) => 255 * Math.pow(i / 255, 1 / v.g)); mapPixels(x, w, hh, (r, g, b) => [lut[r], lut[g], lut[b]]); } },
  hue: { label: 'Hue shift', c: [['deg', 'Degrees', -180, 180, 90]], apply: (x, w, hh, v) => {
    const a = v.deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const m = [.213 + c * .787 - s * .213, .715 - c * .715 - s * .715, .072 - c * .072 + s * .928, .213 - c * .213 + s * .143, .715 + c * .285 + s * .140, .072 - c * .072 - s * .283, .213 - c * .213 - s * .787, .715 - c * .715 + s * .715, .072 + c * .928 + s * .072];
    mapPixels(x, w, hh, (r, g, b) => [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b]);
  } },
  solarize: { label: 'Solarize', c: [['t', 'Threshold', 0, 255, 128]], apply: (x, w, hh, v) => mapPixels(x, w, hh, (r, g, b) => [r > v.t ? 255 - r : r, g > v.t ? 255 - g : g, b > v.t ? 255 - b : b]) },
  saturation: { label: 'Saturation', c: [['s', 'Amount', -100, 100, 50]], apply: (x, w, hh, v) => adjustPix(x, w, hh, { s: v.s }) },
  bc: { label: 'Brightness / contrast', c: [['b', 'Brightness', -100, 100, 15], ['c', 'Contrast', -100, 100, 20]], apply: (x, w, hh, v) => adjustPix(x, w, hh, { b: v.b, c: v.c }) },
  pixelart: { label: 'Pixel art', c: [['block', 'Pixel size', 2, 64, 10], ['levels', 'Colors per channel', 2, 16, 6]], apply: (x, w, hh, v) => { pixelate(x, w, hh, v.block); poster(x, w, hh, v.levels); } },
};
const EFFECT_KEYS = ['grayscale', 'sepia', 'invert', 'duotone', 'posterize', 'threshold', 'emboss', 'edges', 'sketch', 'halftone', 'pixelate', 'colorize', 'vignette', 'grain', 'blur', 'sharpen', 'gamma', 'hue', 'solarize', 'saturation', 'bc'];
const defaults = (k) => Object.fromEntries(E[k].c.map(([id, , a, b, c]) => [id, a === 'color' || a === 'check' ? b : c]));
function mkControls(spec) {
  const o = {};
  for (const [id, label, a, b, c, d] of spec) {
    if (a === 'color') o[id] = opt(label, color(b));
    else if (a === 'check') o[id] = checkbox(label, b);
    else o[id] = opt(label, range(a, b, c, d || 1));
  }
  return o;
}
const readVals = (controls) => Object.fromEntries(Object.entries(controls).map(([k, c]) => [k, c.box ? c.checked : c.value]));
const effectTool = (key) => (root) => imageTool(root, {
  controls: mkControls(E[key].c),
  render: (ctx, img, v, cv) => { ctx.drawImage(img, 0, 0); E[key].apply(ctx, cv.width, cv.height, v); },
});
const LOOKS = {
  noir: { s: -100, c: 35, b: -5, vig: 25 }, warm: { t: 35, s: 10, c: 5 }, cool: { t: -35, s: 5 }, matte: { f: 60, c: -10, s: -15 },
  vivid: { s: 45, c: 20 }, fade: { f: 50, s: -20 }, vintage: { t: 25, f: 40, s: -20, c: -5, vig: 30 }, dramatic: { c: 50, s: -25, b: -10, vig: 40 },
  sunny: { t: 20, b: 10, s: 20 }, pastel: { f: 30, s: -10, b: 15 },
};

/* ======================= drag-select on canvas ======================= */
function dragSelect(wrap, cv, { ratio = () => 0, onChange, onEnd, dim = true } = {}) {
  const box = h('div', { style: { position: 'absolute', display: 'none', pointerEvents: 'none', border: '2px dashed var(--accent, #2563eb)', boxSizing: 'border-box', boxShadow: dim ? '0 0 0 9999px rgba(0,0,0,.4)' : 'none' } });
  Object.assign(wrap.style, { position: 'relative', display: 'inline-block', maxWidth: '100%', overflow: 'hidden', touchAction: 'none', cursor: 'crosshair', lineHeight: 0 });
  wrap.append(box);
  const api = { sel: null };
  const paint = () => {
    const s = api.sel; if (!s) { box.style.display = 'none'; return; }
    Object.assign(box.style, { display: 'block', left: s.x / cv.width * 100 + '%', top: s.y / cv.height * 100 + '%', width: s.w / cv.width * 100 + '%', height: s.h / cv.height * 100 + '%' });
  };
  api.set = (s) => { api.sel = s; paint(); onChange && onChange(s); };
  api.paint = paint;
  const pt = (e) => { const r = cv.getBoundingClientRect(); return [clamp((e.clientX - r.left) * cv.width / r.width, 0, cv.width), clamp((e.clientY - r.top) * cv.height / r.height, 0, cv.height)]; };
  let st = null;
  cv.addEventListener('pointerdown', (e) => { if (e.button) return; st = pt(e); cv.setPointerCapture(e.pointerId); e.preventDefault(); });
  cv.addEventListener('pointermove', (e) => {
    if (!st) return; const [x, y] = pt(e); const dx = x - st[0], dy = y - st[1], sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
    let aw = Math.abs(dx), ah = Math.abs(dy); const r = ratio();
    const mw = sx > 0 ? cv.width - st[0] : st[0], mh = sy > 0 ? cv.height - st[1] : st[1];
    if (r) { if (aw / Math.max(ah, 1e-6) > r) aw = ah * r; else ah = aw / r; if (aw > mw) { aw = mw; ah = aw / r; } if (ah > mh) { ah = mh; aw = ah * r; } }
    api.set({ x: Math.round(sx > 0 ? st[0] : st[0] - aw), y: Math.round(sy > 0 ? st[1] : st[1] - ah), w: Math.round(aw), h: Math.round(ah) });
  });
  const end = () => { if (!st) return; st = null; if (api.sel && (api.sel.w < 3 || api.sel.h < 3)) api.set(null); else if (api.sel && onEnd) onEnd(api.sel); };
  cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
  return api;
}
const stageFor = (cv) => { cv.style.maxWidth = '100%'; cv.style.height = 'auto'; cv.style.display = 'block'; const wrap = h('div', {}, cv); return { wrap, el: h('div', { class: 'preview' }, wrap) }; };

/* ======================= multi-image list ======================= */
function imageList(root, onChange) {
  const items = []; const list = h('div', { class: 'files' });
  const mv = (i, d) => { const j = i + d; if (j < 0 || j >= items.length) return; [items[i], items[j]] = [items[j], items[i]]; render(); onChange(); };
  const render = () => {
    clear(list);
    items.forEach((it, i) => list.append(h('div', {},
      h('span', { style: { display: 'flex', alignItems: 'center', gap: '10px' } }, h('img', { src: it.img.src, style: { width: '40px', height: '40px', objectFit: 'cover', borderRadius: '4px' } }), it.file.name),
      h('span', { style: { display: 'flex', gap: '4px' } }, button('↑', () => mv(i, -1)), button('↓', () => mv(i, 1)), button('✕', () => { items.splice(i, 1); render(); onChange(); })))));
  };
  const err = errorBox();
  root.append(fileDrop({ accept: 'image/*', multiple: true, label: 'Drop images here or click to browse', onFiles: async (fs) => {
    err.textContent = '';
    for (const f of fs) { try { items.push({ file: f, img: await openImg(f, true) }); } catch (e) { err.textContent = f.name + ': ' + e.message; } }
    render(); onChange();
  } }), err, list);
  return { items };
}

/* ======================= batch factory ======================= */
function batchTool(root, o) {
  const { controls = {}, formats = ['same', 'png', 'jpg', 'webp'], fmt = 'same', quality = 85, suffix = '-edited', preview = false, zipName = 'images.zip', draw, process, keepSmaller = false, hint } = o;
  const fmtSel = fmtSelect(formats, fmt); const qual = range(30, 100, quality, 1);
  let files = []; const err = errorBox(), prog = h('span', { class: 'note' }), list = h('div'), info = h('p', { class: 'note' });
  const prevCv = canvas(1, 1); const prevBox = h('div', { class: 'preview hidden' }, prevCv); prevCv.style.maxWidth = '100%';
  const outFmt = (f) => { if (fmtSel.value !== 'same') return fmtSel.value; const e = ext(f.name); return e === 'jpeg' ? 'jpg' : ['png', 'jpg', 'webp'].includes(e) ? e : 'png'; };
  const one = async (f) => {
    if (process) return process(f, readVals(controls));
    const img = await openImg(f); const c = await draw(img, readVals(controls), f); const t = outFmt(f);
    const blob = await encode(c, t, qual.value / 100);
    if (keepSmaller && blob.size >= f.size) return { blob: f, name: f.name, kept: true };
    return { blob, name: baseName(f.name) + suffix + '.' + t };
  };
  const renderPrev = debounce(async () => {
    if (!preview || !files.length) return;
    try { const img = await openImg(files[0]); const c = await draw(img, readVals(controls), files[0]); prevCv.width = c.width; prevCv.height = c.height; prevCv.getContext('2d').drawImage(c, 0, 0); prevBox.classList.remove('hidden'); err.textContent = ''; }
    catch (e) { err.textContent = e.message; }
  }, 150);
  const setFiles = (fs) => {
    files = fs.filter(isImg); clear(list); info.textContent = files.length ? `${files.length} image${files.length > 1 ? 's' : ''} ready (${fmtBytes(files.reduce((s, f) => s + f.size, 0))})` : 'No images found in that selection.';
    go.disabled = !files.length; renderPrev();
  };
  const go = button('Process', null, 'primary'); go.disabled = true;
  go.onclick = busy(go, async () => {
    clear(list); const results = []; const rows = [];
    for (let i = 0; i < files.length; i++) {
      prog.textContent = `${i + 1} / ${files.length}`;
      const f = files[i];
      try { const r = await one(f); results.push(r); rows.push([f.name, fmtBytes(f.size), fmtBytes(r.blob.size), r.kept ? 'kept original' : (r.blob.size / f.size * 100 - 100 > 0 ? '+' : '') + (r.blob.size / f.size * 100 - 100).toFixed(0) + '%', button('Save', () => download(r.blob, r.name))]); }
      catch (e) { rows.push([f.name, fmtBytes(f.size), '-', e.message, '']); }
    }
    prog.textContent = '';
    const tb = results.reduce((s, r) => s + r.blob.size, 0), ta = files.reduce((s, f, i) => s + f.size, 0);
    list.append(table(['File', 'Before', 'After', 'Change', ''], rows));
    if (results.length) list.append(h('p', { class: 'note' }, `${results.length} done · total ${fmtBytes(ta)} → ${fmtBytes(tb)}`),
      actions(results.length > 1 ? button('Download all (ZIP)', () => zipDownload(results, zipName), 'primary') : button('Download', () => download(results[0].blob, results[0].name), 'primary')));
  }, err);
  const folder = h('input', { type: 'file', hidden: true }); folder.webkitdirectory = true; folder.multiple = true;
  folder.addEventListener('change', () => { setFiles([...folder.files]); folder.value = ''; });
  for (const c of Object.values(controls)) { c.addEventListener('input', renderPrev); c.addEventListener('change', renderPrev); }
  const ctl = Object.entries(controls).map(([k, c]) => c.box ? c : field(c.dataset?.label || k, c));
  root.append(fileDrop({ accept: 'image/*', multiple: true, onFiles: setFiles }),
    h('p', { class: 'note' }, 'Or ', button('choose a folder', () => folder.click()), folder, hint ? ' · ' + hint : ''),
    panel(row(...ctl, process ? null : field('Format', fmtSel), process ? null : field('Quality', qual))), info, actions(go, prog), err, prevBox, list);
}

/* ======================= single-image encode factory (compress / convert / optimize) ======================= */
function encodeTool(root, { formats, fmt, quality = 80, resize = false, suffix = '-min' }) {
  withImage(root, (box, img, file) => {
    const f = fmtSelect(formats, fmt); const mw = num('', { min: 1, placeholder: 'original' }); const q = range(10, 100, quality, 1);
    const orig = imageToCanvas(img); let blob = null, url = null, seq = 0;
    const oUrl = URL.createObjectURL(file);
    const prevOrig = h('img', { src: oUrl, style: { maxWidth: '100%', height: 'auto', display: 'block' } }), prevNew = h('img', { style: { maxWidth: '100%', height: 'auto', display: 'block' } });
    const sBox = h('div'); const err = errorBox();
    const run = debounce(async () => {
      const my = ++seq; err.textContent = '';
      try {
        let c = orig; const lim = parseInt(mw.value);
        if (resize && lim > 0 && lim < orig.width) c = resizeCanvas(orig, lim, orig.height * lim / orig.width);
        const b = await encode(c, f.value, q.value / 100); if (my !== seq) return;
        blob = b; if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(b); prevNew.src = url;
        const pct = (1 - b.size / file.size) * 100;
        clear(sBox).append(stats([['Original', fmtBytes(file.size)], ['New', fmtBytes(b.size)], [pct >= 0 ? 'Saved' : 'Larger by', Math.abs(pct).toFixed(0) + '%'], ['Dimensions', c.width + ' × ' + c.height]]));
      } catch (e) { err.textContent = e.message; }
    }, 120);
    [f, q, mw].forEach(c => { c.addEventListener('input', run); c.addEventListener('change', run); });
    box.append(panel(row(field('Format', f), field('Quality', q), resize ? field('Max width (px)', mw) : null),
      h('div', { style: { marginTop: '12px' } }, actions(button('Download', () => { if (blob) download(blob, baseName(file.name) + suffix + '.' + f.value); }, 'primary')))),
      err, sBox, cols(field('Original', h('div', { class: 'preview' }, prevOrig)), field('Result', h('div', { class: 'preview' }, prevNew))));
    run();
  });
}

/* ======================= redact / pixelate factory ======================= */
function redactTool(root, { modes, mode, whole = false }) {
  withImage(root, (box, img, file) => {
    const work = imageToCanvas(img); const hist = []; const wx = work.getContext('2d', { willReadFrequently: true });
    const snap = () => { const c = canvas(work.width, work.height); c.getContext('2d').drawImage(work, 0, 0); hist.push(c); if (hist.length > 12) hist.shift(); };
    const modeSel = select(modes, mode); const defStrength = Math.max(8, Math.round(work.width / 60));
    const strength = range(2, 80, defStrength, 1); const fill = color('#000000');
    const apply = (s) => {
      snap(); const m = modeSel.value, k = +strength.value;
      if (m === 'black' || m === 'color') { wx.fillStyle = m === 'black' ? '#000000' : fill.value; wx.fillRect(s.x, s.y, s.w, s.h); }
      else if (m === 'pixelate') {
        const bs = Math.max(2, k), t = canvas(Math.max(1, Math.ceil(s.w / bs)), Math.max(1, Math.ceil(s.h / bs)));
        t.getContext('2d').drawImage(work, s.x, s.y, s.w, s.h, 0, 0, t.width, t.height);
        wx.save(); wx.imageSmoothingEnabled = false; wx.drawImage(t, 0, 0, t.width, t.height, s.x, s.y, s.w, s.h); wx.restore();
      } else { const d = wx.getImageData(s.x, s.y, s.w, s.h); boxBlur(d.data, s.w, s.h, Math.max(2, k), 3); wx.putImageData(d, s.x, s.y); }
    };
    const { wrap, el } = stageFor(work);
    const sel = dragSelect(wrap, work, { dim: false, onEnd: (s) => { apply(s); sel.set(null); } });
    const ex = exportBar(() => work, file, whole ? '-pixelated' : '-redacted');
    box.append(panel(row(field('Method', modeSel), field(modeSel.value === 'blur' ? 'Blur strength' : 'Block size', strength), field('Fill colour', fill)),
      h('div', { style: { marginTop: '12px' } }, actions(
        whole ? button('Pixelate whole image', () => apply({ x: 0, y: 0, w: work.width, h: work.height })) : null,
        button('Undo', () => { const c = hist.pop(); if (c) { wx.clearRect(0, 0, work.width, work.height); wx.drawImage(c, 0, 0); } }),
        button('Reset', () => { snap(); wx.clearRect(0, 0, work.width, work.height); wx.drawImage(img, 0, 0); })))),
      note(whole ? 'Drag a box on the image to pixelate that area, or use the button for the whole picture.' : 'Drag a box over anything you want to hide. It is applied straight away. For text and faces, Pixelate or Black box is safest; light blur can sometimes be reversed.'),
      el, ex.el);
  });
}

/* ======================= tool-specific helpers ======================= */
function paletteOf(img, k = 6) {
  const s = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = imageToCanvas(img, Math.max(1, Math.round(img.naturalWidth * s)), Math.max(1, Math.round(img.naturalHeight * s)));
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const px = [];
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 125) px.push([d[i], d[i + 1], d[i + 2]]);
  if (!px.length) return [];
  const boxes = [px];
  while (boxes.length < k) {
    let bi = -1, best = 0, ch = 0;
    boxes.forEach((b, i) => { if (b.length < 2) return; for (let q = 0; q < 3; q++) { let mn = 255, mx = 0; for (const p of b) { if (p[q] < mn) mn = p[q]; if (p[q] > mx) mx = p[q]; } const sc = (mx - mn) * Math.sqrt(b.length); if (sc > best) { best = sc; bi = i; ch = q; } } });
    if (bi < 0) break; const b = boxes[bi]; b.sort((p, q) => p[ch] - q[ch]); const m = b.length >> 1; boxes.splice(bi, 1, b.slice(0, m), b.slice(m));
  }
  return boxes.map(b => { let r = 0, g = 0, bl = 0; for (const p of b) { r += p[0]; g += p[1]; bl += p[2]; } const n = b.length; r /= n; g /= n; bl /= n; return { rgb: [r, g, bl].map(Math.round), hex: rgb2hex(r, g, bl), pct: n / px.length * 100 }; }).sort((a, b) => b.pct - a.pct);
}
const inkOn = (rgb) => lum(...rgb) > 150 ? '#000000' : '#ffffff';
function swatches(pal) {
  return h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(130px,1fr))', gap: '10px' } }, pal.map(c =>
    h('button', { type: 'button', title: 'Click to copy', style: { background: c.hex, color: inkOn(c.rgb), border: '1px solid rgba(128,128,128,.4)', borderRadius: '10px', padding: '22px 10px 10px', textAlign: 'left', cursor: 'pointer', font: 'inherit' },
      onclick: () => { navigator.clipboard?.writeText(c.hex).then(() => toast('Copied ' + c.hex)).catch(() => {}); } },
      h('b', { class: 'mono' }, c.hex), h('div', { class: 'mono', style: { fontSize: '12px', opacity: .85 } }, `rgb(${c.rgb.join(', ')})`), h('div', { style: { fontSize: '12px', opacity: .85 } }, c.pct.toFixed(1) + '%'))));
}
function drawWatermark(img, v) {
  const c = imageToCanvas(img), x = c.getContext('2d'), w = c.width, hh = c.height;
  const size = Math.max(8, w * v.size / 100), text = v.text || ' ';
  x.font = `bold ${size}px sans-serif`; x.fillStyle = v.color; x.globalAlpha = v.opacity / 100; x.textBaseline = 'middle';
  x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = size / 8;
  const ang = v.angle * Math.PI / 180;
  if (v.layout === 'tile') {
    const tw = x.measureText(text).width + size * 2, th = size * 3.2, diag = Math.hypot(w, hh);
    x.translate(w / 2, hh / 2); x.rotate(ang); x.textAlign = 'center';
    let row = 0; for (let y = -diag; y < diag; y += th, row++) for (let xx = -diag + (row % 2 ? tw / 2 : 0); xx < diag; xx += tw) x.fillText(text, xx, y);
  } else if (v.layout === 'center') { x.translate(w / 2, hh / 2); x.rotate(ang); x.textAlign = 'center'; x.fillText(text, 0, 0); }
  else {
    const m = size * 0.7, right = v.layout.endsWith('right'), bottom = v.layout.startsWith('bottom');
    x.translate(right ? w - m : m, bottom ? hh - m - size / 2 : m + size / 2); x.rotate(ang); x.textAlign = right ? 'right' : 'left'; x.fillText(text, 0, 0);
  }
  return c;
}

/* ======================= metadata stripping (no re-encode) ======================= */
const cat = (parts) => { const n = parts.reduce((s, p) => s + p.length, 0), o = new Uint8Array(n); let i = 0; for (const p of parts) { o.set(p, i); i += p.length; } return o; };
function stripJpeg(buf) {
  if (buf[0] !== 0xFF || buf[1] !== 0xD8) return null;
  const parts = [buf.subarray(0, 2)]; let i = 2, removed = 0;
  while (i < buf.length) {
    if (buf[i] !== 0xFF) { parts.push(buf.subarray(i)); break; }
    let m = buf[i + 1]; while (m === 0xFF) { i++; m = buf[i + 1]; }
    if (m === 0xDA || m === 0xD9) { parts.push(buf.subarray(i)); break; }
    if (m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { parts.push(buf.subarray(i, i + 2)); i += 2; continue; }
    const len = (buf[i + 2] << 8) | buf[i + 3], seg = buf.subarray(i, i + 2 + len);
    if ((m >= 0xE1 && m <= 0xEF && m !== 0xE2 && m !== 0xEE) || m === 0xFE) removed += seg.length; else parts.push(seg);
    i += 2 + len;
  }
  return { out: cat(parts), removed };
}
function stripPng(buf) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10]; if (sig.some((b, i) => buf[i] !== b)) return null;
  const drop = new Set(['tEXt', 'zTXt', 'iTXt', 'eXIf', 'tIME']); const parts = [buf.subarray(0, 8)]; let i = 8, removed = 0;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  while (i + 8 <= buf.length) {
    const len = dv.getUint32(i), type = String.fromCharCode(...buf.subarray(i + 4, i + 8)), end = i + 12 + len;
    if (drop.has(type)) removed += end - i; else parts.push(buf.subarray(i, end));
    i = end; if (type === 'IEND') break;
  }
  return { out: cat(parts), removed };
}
function stripWebp(buf) {
  const s = (o, n) => String.fromCharCode(...buf.subarray(o, o + n)); if (s(0, 4) !== 'RIFF' || s(8, 4) !== 'WEBP') return null;
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength); const parts = [buf.slice(0, 12)]; let i = 12, removed = 0;
  while (i + 8 <= buf.length) {
    const id = s(i, 4), len = dv.getUint32(i + 4, true), end = Math.min(buf.length, i + 8 + len + (len & 1));
    if (id === 'EXIF' || id === 'XMP ') removed += end - i;
    else { const c = buf.slice(i, end); if (id === 'VP8X') c[8] &= ~0x0C; parts.push(c); }
    i = end;
  }
  const out = cat(parts); new DataView(out.buffer).setUint32(4, out.length - 8, true); return { out, removed };
}
async function stripFile(file) {
  const buf = new Uint8Array(await file.arrayBuffer()); const e = ext(file.name);
  const r = /jpe?g/.test(e) || file.type === 'image/jpeg' ? stripJpeg(buf) : e === 'png' || file.type === 'image/png' ? stripPng(buf) : e === 'webp' || file.type === 'image/webp' ? stripWebp(buf) : null;
  if (r) return { blob: new Blob([r.out], { type: file.type || MIME[e] }), name: baseName(file.name) + '-clean.' + e, removed: r.removed };
  const img = await openImg(file); const blob = await encode(imageToCanvas(img), 'png');
  return { blob, name: baseName(file.name) + '-clean.png' };
}

/* ======================= colour-blindness ======================= */
const CB = {
  Protanopia: [.567, .433, 0, .558, .442, 0, 0, .242, .758],
  Deuteranopia: [.625, .375, 0, .7, .3, 0, 0, .3, .7],
  Tritanopia: [.95, .05, 0, 0, .433, .567, 0, .475, .525],
  Achromatopsia: null,
};

/* ======================= tools ======================= */
export default {
  'photo-editor'(root) {
    withImage(root, (box, img0, file) => {
      const cloneC = (c) => { const o = canvas(c.width, c.height); o.getContext('2d').drawImage(c, 0, 0); return o; };
      let base = imageToCanvas(img0), ink = canvas(base.width, base.height), sel = null, vig = 0, raf = 0;
      const hist = []; const snap = () => { hist.push([cloneC(base), cloneC(ink)]); if (hist.length > 15) hist.shift(); };
      const cv = canvas(base.width, base.height); cv.style.touchAction = 'none';
      const show = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(paint); };
      const sl = { b: range(-100, 100, 0, 1, show), c: range(-100, 100, 0, 1, show), s: range(-100, 100, 0, 1, show), t: range(-100, 100, 0, 1, show), f: range(0, 100, 0, 1, show) };
      const look = select([['', 'No look'], ...Object.keys(LOOKS).map(k => [k, k[0].toUpperCase() + k.slice(1)])], '', () => {
        const L = LOOKS[look.value] || {}; sl.b.value = L.b || 0; sl.c.value = L.c || 0; sl.s.value = L.s || 0; sl.t.value = L.t || 0; sl.f.value = L.f || 0; vig = L.vig || 0; show();
      });
      const EFFX = ['grayscale', 'sepia', 'invert', 'blur', 'sharpen', 'pixelate', 'posterize', 'sketch', 'emboss', 'halftone'];
      const eff = select([['', 'No effect'], ...EFFX.map(k => [k, E[k].label])], '', show);
      const modeSel = select([['draw', 'Draw'], ['text', 'Text'], ['crop', 'Crop']], 'draw', () => { sel = null; cropBtn.disabled = true; show(); });
      const col = color('#ef4444'); const size = range(1, 60, 8, 1); const txt = input({ value: 'Text', placeholder: 'Text to place' });
      const compose = (c) => {
        c.width = base.width; c.height = base.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(base, 0, 0);
        adjustPix(x, c.width, c.height, { b: sl.b.value, c: sl.c.value, s: sl.s.value, t: sl.t.value, f: sl.f.value, vig });
        if (eff.value) E[eff.value].apply(x, c.width, c.height, defaults(eff.value));
        x.drawImage(ink, 0, 0);
      };
      function paint() {
        compose(cv);
        if (sel && modeSel.value === 'crop') {
          const x = cv.getContext('2d'); x.save(); x.fillStyle = 'rgba(0,0,0,.5)';
          x.fillRect(0, 0, cv.width, sel.y); x.fillRect(0, sel.y + sel.h, cv.width, cv.height - sel.y - sel.h); x.fillRect(0, sel.y, sel.x, sel.h); x.fillRect(sel.x + sel.w, sel.y, cv.width - sel.x - sel.w, sel.h);
          x.strokeStyle = '#ffffff'; x.lineWidth = Math.max(1, cv.width / 400); x.strokeRect(sel.x, sel.y, sel.w, sel.h); x.restore();
        }
      }
      const k = () => base.width / 1000;
      const pt = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
      let down = null, last = null;
      cv.addEventListener('pointerdown', (e) => {
        const p = pt(e), m = modeSel.value;
        if (m === 'text') { if (!txt.value) return; snap(); const x = ink.getContext('2d'); x.fillStyle = col.value; x.font = `bold ${Math.max(10, size.value * 3 * k())}px sans-serif`; x.textBaseline = 'top'; x.fillText(txt.value, p[0], p[1]); show(); return; }
        cv.setPointerCapture(e.pointerId); down = p; last = p; if (m === 'draw') snap(); if (m === 'crop') sel = null;
      });
      cv.addEventListener('pointermove', (e) => {
        if (!down) return; const p = pt(e), m = modeSel.value;
        if (m === 'draw') { const x = ink.getContext('2d'); x.strokeStyle = col.value; x.lineWidth = Math.max(1, size.value * k()); x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(last[0], last[1]); x.lineTo(p[0], p[1]); x.stroke(); last = p; }
        else { const x0 = clamp(Math.min(down[0], p[0]), 0, cv.width), y0 = clamp(Math.min(down[1], p[1]), 0, cv.height); sel = { x: Math.round(x0), y: Math.round(y0), w: Math.round(clamp(Math.max(down[0], p[0]), 0, cv.width) - x0), h: Math.round(clamp(Math.max(down[1], p[1]), 0, cv.height) - y0) }; }
        show();
      });
      const up = () => { if (!down) return; down = null; if (sel && (sel.w < 3 || sel.h < 3)) sel = null; cropBtn.disabled = !sel; show(); };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      const geo = (o) => { snap(); base = transformCanvas(base, o); ink = transformCanvas(ink, o); sel = null; cropBtn.disabled = true; show(); };
      const cropBtn = button('Apply crop', () => {
        if (!sel) return; snap(); const s = sel; const cr = (c) => { const o = canvas(s.w, s.h); o.getContext('2d').drawImage(c, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h); return o; };
        base = cr(base); ink = cr(ink); sel = null; cropBtn.disabled = true; show();
      }); cropBtn.disabled = true;
      const ex = exportBar(() => { const c = canvas(1, 1); compose(c); return c; }, file, '-edited');
      box.append(
        panel(row(field('Look', look), field('Effect', eff), field('Brightness', sl.b), field('Contrast', sl.c), field('Saturation', sl.s), field('Warmth', sl.t), field('Fade', sl.f))),
        panel(row(field('Tool', modeSel), field('Colour', col), field('Size', size), field('Text to place', txt)),
          h('div', { style: { marginTop: '12px' } }, actions(button('Rotate left', () => geo({ rot: -90 })), button('Rotate right', () => geo({ rot: 90 })), button('Flip horizontal', () => geo({ flipH: true })), button('Flip vertical', () => geo({ flipV: true })), cropBtn,
            button('Undo', () => { const s = hist.pop(); if (s) { [base, ink] = s; sel = null; cropBtn.disabled = true; show(); } }),
            button('Reset', () => { snap(); base = imageToCanvas(img0); ink = canvas(base.width, base.height); sel = null; vig = 0; look.value = ''; eff.value = ''; Object.values(sl).forEach(s => s.value = 0); cropBtn.disabled = true; show(); })))),
        note('Draw or place text, or switch to Crop and drag a box on the image, then Apply crop.'),
        showCanvas(cv), ex.el);
      paint();
    });
  },

  'screenshot-studio'(root) {
    withImage(root, (box, img, file) => {
      const BG = { ocean: ['#0ea5e9', '#6366f1'], sunset: ['#f97316', '#ec4899'], forest: ['#10b981', '#0f766e'], night: ['#334155', '#0f172a'], mist: ['#e2e8f0', '#f8fafc'], grape: ['#8b5cf6', '#ec4899'] };
      const draw = () => paint();
      const bgSel = select([...Object.keys(BG).map(k => [k, k[0].toUpperCase() + k.slice(1) + ' gradient']), ['solid', 'Solid colour'], ['none', 'Transparent']], 'ocean', draw);
      const solid = color('#ffffff', draw); const pad = range(0, 240, 72, 4, draw), rad = range(0, 48, 12, 1, draw), sh = range(0, 100, 40, 1, draw);
      const chrome = select([['none', 'No window bar'], ['mac', 'macOS style'], ['bar', 'Plain bar']], 'mac', draw);
      const tool = select([['none', 'No annotation'], ['rect', 'Highlight box'], ['arrow', 'Arrow'], ['text', 'Text']], 'none');
      const aCol = color('#ef4444'); const aTxt = input({ value: 'Note' });
      let ann = [], cur = null; const cv = canvas(1, 1);
      const iw = img.naturalWidth, ih = img.naturalHeight, lw = Math.max(3, iw / 250);
      const lay = () => { const p = +pad.value, ch = chrome.value === 'none' ? 0 : 36; return { p, ch, W: iw + p * 2, H: ih + ch + p * 2 }; };
      const rr = (x, a, b, w, hh, r) => { r = Math.min(r, w / 2, hh / 2); x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + hh, r); x.arcTo(a + w, b + hh, a, b + hh, r); x.arcTo(a, b + hh, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
      const drawAnn = (x, a) => {
        x.strokeStyle = x.fillStyle = a.c; x.lineWidth = lw; x.lineCap = 'round';
        if (a.t === 'rect') x.strokeRect(a.x1, a.y1, a.x2 - a.x1, a.y2 - a.y1);
        else if (a.t === 'arrow') { const an = Math.atan2(a.y2 - a.y1, a.x2 - a.x1), hl = lw * 5; x.beginPath(); x.moveTo(a.x1, a.y1); x.lineTo(a.x2, a.y2); x.stroke(); x.beginPath(); x.moveTo(a.x2, a.y2); x.lineTo(a.x2 - hl * Math.cos(an - .45), a.y2 - hl * Math.sin(an - .45)); x.lineTo(a.x2 - hl * Math.cos(an + .45), a.y2 - hl * Math.sin(an + .45)); x.closePath(); x.fill(); }
        else if (a.t === 'text') { x.font = `bold ${Math.max(16, iw / 40)}px sans-serif`; x.textBaseline = 'top'; x.fillText(a.text, a.x1, a.y1); }
      };
      function paint() {
        const { p, ch, W, H } = lay(); cv.width = W; cv.height = H; const x = cv.getContext('2d');
        if (bgSel.value === 'solid') { x.fillStyle = solid.value; x.fillRect(0, 0, W, H); }
        else if (BG[bgSel.value]) { const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, BG[bgSel.value][0]); g.addColorStop(1, BG[bgSel.value][1]); x.fillStyle = g; x.fillRect(0, 0, W, H); }
        const r = +rad.value;
        x.save(); x.shadowColor = 'rgba(0,0,0,0.35)'; x.shadowBlur = +sh.value; x.shadowOffsetY = +sh.value / 3; rr(x, p, p, iw, ih + ch, r); x.fillStyle = '#ffffff'; x.fill(); x.restore();
        x.save(); rr(x, p, p, iw, ih + ch, r); x.clip();
        if (ch) { x.fillStyle = '#e5e7eb'; x.fillRect(p, p, iw, ch); if (chrome.value === 'mac') ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { x.fillStyle = c; x.beginPath(); x.arc(p + 20 + i * 22, p + 18, 6.5, 0, 7); x.fill(); }); }
        x.drawImage(img, p, p + ch); x.restore();
        x.save(); x.translate(p, p + ch); ann.forEach(a => drawAnn(x, a)); if (cur) drawAnn(x, cur); x.restore();
      }
      const pt = (e) => { const r = cv.getBoundingClientRect(), { p, ch } = lay(); return [(e.clientX - r.left) * cv.width / r.width - p, (e.clientY - r.top) * cv.height / r.height - p - ch]; };
      cv.style.touchAction = 'none'; cv.addEventListener('pointerdown', (e) => {
        if (tool.value === 'none') return; const [x, y] = pt(e);
        if (tool.value === 'text') { ann.push({ t: 'text', x1: x, y1: y, c: aCol.value, text: aTxt.value || 'Note' }); paint(); return; }
        cv.setPointerCapture(e.pointerId); cur = { t: tool.value, x1: x, y1: y, x2: x, y2: y, c: aCol.value };
      });
      cv.addEventListener('pointermove', (e) => { if (!cur) return; [cur.x2, cur.y2] = pt(e); paint(); });
      const up = () => { if (cur) { if (Math.hypot(cur.x2 - cur.x1, cur.y2 - cur.y1) > 4) ann.push(cur); cur = null; paint(); } };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      const ex = exportBar(() => cv, file, '-framed', ['png', 'jpg', 'webp']);
      box.append(panel(row(field('Background', bgSel), field('Colour', solid), field('Padding', pad), field('Corner radius', rad), field('Shadow', sh), field('Window bar', chrome))),
        panel(row(field('Annotate', tool), field('Colour', aCol), field('Text', aTxt)), h('div', { style: { marginTop: '12px' } }, actions(button('Undo', () => { ann.pop(); paint(); }), button('Clear', () => { ann = []; paint(); })))),
        note('Pick an annotation type, then drag on the screenshot (or click for text).'), showCanvas(cv), ex.el);
      paint();
    });
  },

  'image-compress': (root) => encodeTool(root, { formats: ['jpg', 'webp', 'png'], fmt: 'webp', quality: 75, resize: true, suffix: '-compressed' }),
  'image-convert': (root) => encodeTool(root, { formats: ['png', 'jpg', 'webp', 'avif'], fmt: 'webp', quality: 92, suffix: '-converted' }),
  'image-optimizer': (root) => { root.append(note('Drop an image: it is converted to WebP at a web-friendly size automatically.')); encodeTool(root, { formats: ['webp', 'jpg'], fmt: 'webp', quality: 80, resize: true, suffix: '-optimized' }); },

  'image-resize'(root) {
    withImage(root, (box, img, file) => {
      const W0 = img.naturalWidth, H0 = img.naturalHeight, ar = W0 / H0;
      const mode = select([['px', 'Pixels'], ['pct', 'Percentage']], 'px'); const w = num(W0, { min: 1 }), hh = num(H0, { min: 1 }), pct = num(50, { min: 1, max: 1000 }); const lock = checkbox('Lock aspect ratio', true);
      const sizeNow = () => mode.value === 'pct' ? [W0 * pct.value / 100, H0 * pct.value / 100] : [+w.value || 1, +hh.value || 1];
      const cv = canvas(1, 1); const info = h('p', { class: 'note' });
      const draw = debounce(() => { const [a, b] = sizeNow(); const c = resizeCanvas(img, a, b); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); info.textContent = `${W0} × ${H0} → ${c.width} × ${c.height}px`; }, 120);
      w.addEventListener('input', () => { if (lock.checked) hh.value = Math.max(1, Math.round(w.value / ar)); draw(); });
      hh.addEventListener('input', () => { if (lock.checked) w.value = Math.max(1, Math.round(hh.value * ar)); draw(); });
      [pct, mode].forEach(c => { c.addEventListener('input', draw); c.addEventListener('change', draw); });
      const ex = exportBar(() => cv, file, '-resized');
      box.append(panel(row(field('Unit', mode), field('Width', w), field('Height', hh), field('Percent', pct), lock)), info, showCanvas(cv), ex.el);
      draw();
    });
  },

  'pdf-to-images'(root) {
    const dpi = select([['72', '72 dpi (screen)'], ['150', '150 dpi'], ['200', '200 dpi'], ['300', '300 dpi (print)']], '150');
    const fmt = select([['png', 'PNG'], ['jpg', 'JPEG']], 'png'); const pages = input({ placeholder: 'All pages, or e.g. 1-3,5' });
    let file = null; const res = h('div'), err = errorBox(), fl = h('p', { class: 'note' });
    const parse = (s) => {
      s = s.trim(); if (!s) return undefined; const set = new Set();
      for (const part of s.split(',')) { const m = part.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/); if (!m) throw new Error('Page list not understood: ' + part); const a = +m[1], b = +(m[2] || m[1]); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) set.add(i); }
      return [...set].sort((a, b) => a - b);
    };
    const go = button('Render pages', null, 'primary');
    go.onclick = busy(go, async () => {
      if (!file) throw new Error('Choose a PDF first');
      const list = parse(pages.value); const cvs = await pdfToCanvases(await file.arrayBuffer(), dpi.value / 72, list);
      const nums = list || cvs.map((_, i) => i + 1); const t = fmt.value; const nm = (i) => `${baseName(file.name)}-page-${nums[i]}.${t}`;
      const save = (i) => encode(cvs[i], t, 0.92);
      clear(res).append(h('p', { class: 'note' }, `${cvs.length} page${cvs.length > 1 ? 's' : ''} · ${cvs[0].width} × ${cvs[0].height}px each`),
        actions(button('Download all (ZIP)', async () => { const items = []; for (let i = 0; i < cvs.length; i++) items.push({ name: nm(i), blob: await save(i) }); await zipDownload(items, baseName(file.name) + '-pages.zip'); }, 'primary')),
        h('div', { class: 'thumbs' }, cvs.map((c, i) => { c.style.width = '100%'; c.style.height = 'auto'; return h('div', {}, c, h('div', { class: 'note' }, 'Page ' + nums[i] + ' '), button('Save', async () => download(await save(i), nm(i)))); })));
    }, err);
    root.append(fileDrop({ accept: 'application/pdf,.pdf', label: 'Drop a PDF here or click to browse', onFiles: ([f]) => { file = f; fl.textContent = f.name + ' · ' + fmtBytes(f.size); } }), fl,
      panel(row(field('Resolution', dpi), field('Format', fmt), field('Pages', pages)), h('div', { style: { marginTop: '12px' } }, actions(go))), err, res);
  },

  'remove-metadata'(root) {
    batchTool(root, { process: (f) => stripFile(f), zipName: 'clean-images.zip', hint: 'JPEG, PNG and WebP are cleaned in place (pixels untouched); other formats are re-saved as PNG.' });
    root.prepend(note('Removes EXIF (camera, GPS, dates), XMP, IPTC and text chunks without re-encoding the picture.'));
  },

  'images-to-pdf'(root) {
    const size = select([['fit', 'Same as image'], ['a4', 'A4'], ['letter', 'US Letter']], 'fit'); const orient = select([['auto', 'Auto'], ['p', 'Portrait'], ['l', 'Landscape']], 'auto');
    const margin = num(24, { min: 0, max: 200 }); const keep = checkbox('Keep original JPEG/PNG data (smaller, no rotation fix)', false); const err = errorBox(), info = h('p', { class: 'note' });
    const il = imageList(root, () => { info.textContent = il.items.length ? il.items.length + ' image(s), in the order shown' : ''; });
    const go = button('Create PDF', null, 'primary');
    go.onclick = busy(go, async () => {
      if (!il.items.length) throw new Error('Add at least one image');
      const { PDFDocument } = await lib.pdfLib(); const pdf = await PDFDocument.create();
      for (const it of il.items) {
        let emb; const t = it.file.type;
        if (keep.checked && (t === 'image/jpeg' || t === 'image/png')) { const b = new Uint8Array(await it.file.arrayBuffer()); emb = t === 'image/jpeg' ? await pdf.embedJpg(b) : await pdf.embedPng(b); }
        else { const c = imageToCanvas(it.img); const jp = t === 'image/jpeg'; const b = new Uint8Array(await (await encode(c, jp ? 'jpg' : 'png', 0.92)).arrayBuffer()); emb = jp ? await pdf.embedJpg(b) : await pdf.embedPng(b); }
        const iw = emb.width, ih = emb.height; let pw, ph, m = +margin.value || 0;
        if (size.value === 'fit') { pw = iw + m * 2; ph = ih + m * 2; }
        else { [pw, ph] = size.value === 'a4' ? [595.28, 841.89] : [612, 792]; const land = orient.value === 'auto' ? iw > ih : orient.value === 'l'; if (land) [pw, ph] = [ph, pw]; }
        const page = pdf.addPage([pw, ph]); const s = Math.min((pw - m * 2) / iw, (ph - m * 2) / ih, size.value === 'fit' ? 1 : Infinity);
        page.drawImage(emb, { x: (pw - iw * s) / 2, y: (ph - ih * s) / 2, width: iw * s, height: ih * s });
      }
      download(new Blob([await pdf.save()], { type: 'application/pdf' }), 'images.pdf');
    }, err);
    root.append(panel(row(field('Page size', size), field('Orientation', orient), field('Margin (pt)', margin), keep), h('div', { style: { marginTop: '12px' } }, actions(go))), info, err);
  },

  'image-crop'(root) {
    withImage(root, (box, img, file) => {
      const cv = imageToCanvas(img); const rSel = select(RATIOS, '0'); const fx = num(0), fy = num(0), fw = num(cv.width), fh = num(cv.height);
      const { wrap, el } = stageFor(cv); const info = h('p', { class: 'note' });
      const syncFields = (s) => { if (s) { fx.value = s.x; fy.value = s.y; fw.value = s.w; fh.value = s.h; info.textContent = `Selection ${s.w} × ${s.h}px`; } else info.textContent = 'Drag on the image to select an area'; };
      const sel = dragSelect(wrap, cv, { ratio: () => +rSel.value, onChange: syncFields });
      const fit = () => { const r = +rSel.value; let w = cv.width, hh = cv.height; if (r) { if (w / hh > r) w = hh * r; else hh = w / r; } w = Math.round(w); hh = Math.round(hh); sel.set({ x: Math.round((cv.width - w) / 2), y: Math.round((cv.height - hh) / 2), w, h: hh }); };
      rSel.addEventListener('change', fit);
      [fx, fy, fw, fh].forEach(f => f.addEventListener('change', () => { const x = clamp(Math.round(+fx.value), 0, cv.width - 1), y = clamp(Math.round(+fy.value), 0, cv.height - 1); sel.set({ x, y, w: clamp(Math.round(+fw.value), 1, cv.width - x), h: clamp(Math.round(+fh.value), 1, cv.height - y) }); }));
      const out = () => { const s = sel.sel || { x: 0, y: 0, w: cv.width, h: cv.height }; const o = canvas(s.w, s.h); o.getContext('2d').drawImage(cv, s.x, s.y, s.w, s.h, 0, 0, s.w, s.h); return o; };
      const ex = exportBar(out, file, '-cropped');
      box.append(panel(row(field('Aspect ratio', rSel), field('X', fx), field('Y', fy), field('Width', fw), field('Height', fh))), info, el, ex.el);
      fit();
    });
  },

  'image-rotate'(root) {
    withImage(root, (box, img, file) => {
      let q = 0, fH = false, fV = false; const angle = range(-45, 45, 0, 0.5, draw), fillOn = checkbox('Fill empty corners', false, draw), fill = color('#ffffff', draw);
      const cv = canvas(1, 1); const info = h('p', { class: 'note' });
      function draw() { const c = transformCanvas(img, { rot: q * 90 + +angle.value, flipH: fH, flipV: fV, bg: fillOn.checked ? fill.value : null }); cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); info.textContent = `${c.width} × ${c.height}px`; }
      const ex = exportBar(() => cv, file, '-rotated');
      box.append(panel(row(field('Straighten (degrees)', angle), fillOn, fill), h('div', { style: { marginTop: '12px' } }, actions(
        button('Rotate left', () => { q--; draw(); }), button('Rotate right', () => { q++; draw(); }), button('Flip horizontal', () => { fH = !fH; draw(); }), button('Flip vertical', () => { fV = !fV; draw(); }),
        button('Reset', () => { q = 0; fH = fV = false; angle.value = 0; draw(); })))), info, showCanvas(cv), ex.el);
      draw();
    });
  },

  'image-flip'(root) {
    imageTool(root, { controls: { mode: opt('Direction', select([['h', 'Horizontal (mirror)'], ['v', 'Vertical'], ['hv', 'Both']], 'h')) }, render: (ctx, img, v, cv) => {
      ctx.save(); ctx.translate(v.mode.includes('h') ? cv.width : 0, v.mode.includes('v') ? cv.height : 0); ctx.scale(v.mode.includes('h') ? -1 : 1, v.mode.includes('v') ? -1 : 1); ctx.drawImage(img, 0, 0); ctx.restore();
    } });
  },

  'image-metadata'(root) {
    const res = h('div'), err = errorBox();
    const fv = (v) => {
      if (v instanceof Date) return v.toLocaleString();
      if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer) return v.byteLength > 64 ? `[${v.byteLength} bytes]` : Array.from(new Uint8Array(v.buffer || v)).join(' ');
      if (Array.isArray(v)) return v.map(fv).join(', '); if (v && typeof v === 'object') return JSON.stringify(v); return String(v);
    };
    root.append(fileDrop({ accept: 'image/*', onFiles: async ([f]) => {
      err.textContent = ''; clear(res);
      try {
        const img = await openImg(f); const w = img.naturalWidth, hh = img.naturalHeight, g = gcd(w, hh);
        let data = null; try { const exifr = await lib.exifr(); data = await exifr.parse(f, { tiff: true, exif: true, gps: true, xmp: true, iptc: true, icc: false, jfif: true, ifd1: true, interop: true, mergeOutput: true }); } catch (e) { console.warn(e); }
        res.append(h('h3', {}, 'File'), kv([['Name', f.name], ['Type', f.type || ext(f.name)], ['File size', fmtBytes(f.size)], ['Dimensions', `${w} × ${hh}px`], ['Aspect ratio', `${w / g}:${hh / g}`], ['Megapixels', (w * hh / 1e6).toFixed(2)], ['Last modified', new Date(f.lastModified).toLocaleString()]]));
        const rows = data ? Object.entries(data).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, fv(v).slice(0, 300)]) : [];
        if (data && data.latitude != null && data.longitude != null) res.append(h('h3', {}, 'GPS location'), h('p', {}, `${data.latitude.toFixed(6)}, ${data.longitude.toFixed(6)} `, h('a', { href: `https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}#map=14/${data.latitude}/${data.longitude}`, target: '_blank', rel: 'noopener' }, 'open on a map')));
        if (rows.length) res.append(h('h3', {}, `Embedded metadata (${rows.length} fields)`), table(['Field', 'Value'], rows), actions(copyBtn(() => rows.map(r => r.join(': ')).join('\n'), 'Copy as text')));
        else res.append(note('No EXIF or other embedded metadata found in this image.'));
      } catch (e) { err.textContent = e.message; }
    } }), err, res);
  },

  'batch-resize'(root) {
    const mode = select([['w', 'Max width'], ['h', 'Max height'], ['fit', 'Fit inside box'], ['pct', 'Percentage'], ['exact', 'Exact size (stretch)']], 'w');
    batchTool(root, { suffix: '-resized', zipName: 'resized-images.zip', controls: { mode: opt('Mode', mode), width: opt('Width (px)', num(1920, { min: 1 })), height: opt('Height (px)', num(1080, { min: 1 })), pct: opt('Percent', num(50, { min: 1, max: 1000 })), up: checkbox('Allow enlarging', false) },
      draw: async (img, v) => {
        const w = img.naturalWidth, hh = img.naturalHeight; let s = 1, nw = w, nh = hh; const W = +v.width || w, H = +v.height || hh;
        if (v.mode === 'w') s = W / w; else if (v.mode === 'h') s = H / hh; else if (v.mode === 'fit') s = Math.min(W / w, H / hh); else if (v.mode === 'pct') s = v.pct / 100;
        if (v.mode === 'exact') { nw = W; nh = H; } else { if (s > 1 && !v.up && v.mode !== 'pct') s = 1; nw = w * s; nh = hh * s; }
        return resizeCanvas(img, nw, nh);
      } });
  },
  'batch-convert'(root) { batchTool(root, { formats: ['png', 'jpg', 'webp', 'avif'], fmt: 'webp', quality: 90, suffix: '', zipName: 'converted-images.zip', draw: async (img) => imageToCanvas(img) }); },
  'batch-compress'(root) {
    batchTool(root, { formats: ['same', 'webp', 'jpg'], fmt: 'webp', quality: 75, suffix: '-min', zipName: 'compressed-images.zip', keepSmaller: true, controls: { max: opt('Longest side (px, 0 = keep)', num(2560, { min: 0 })) },
      draw: async (img, v) => { const w = img.naturalWidth, hh = img.naturalHeight, m = +v.max; if (m > 0 && Math.max(w, hh) > m) { const s = m / Math.max(w, hh); return resizeCanvas(img, w * s, hh * s); } return imageToCanvas(img); } });
  },

  'image-redact': (root) => redactTool(root, { modes: [['pixelate', 'Pixelate'], ['blur', 'Blur'], ['black', 'Black box'], ['color', 'Solid colour']], mode: 'pixelate' }),
  'image-pixelate': (root) => redactTool(root, { modes: [['pixelate', 'Pixelate']], mode: 'pixelate', whole: true }),

  'image-split'(root) {
    withImage(root, (box, img, file) => {
      const rows = num(3, { min: 1, max: 30 }), cl = num(3, { min: 1, max: 30 }); const fmt = fmtSelect(['png', 'jpg', 'webp'], defFmt(file));
      const cv = canvas(1, 1); const info = h('p', { class: 'note' });
      const draw = () => {
        const r = clamp(+rows.value || 1, 1, 30), c = clamp(+cl.value || 1, 1, 30), w = img.naturalWidth, hh = img.naturalHeight; cv.width = w; cv.height = hh; const x = cv.getContext('2d'); x.drawImage(img, 0, 0);
        x.lineWidth = Math.max(2, w / 400); for (const col of ['#ffffff', '#000000']) { x.strokeStyle = col; x.setLineDash(col === '#ffffff' ? [] : [x.lineWidth * 4, x.lineWidth * 4]); x.beginPath(); for (let i = 1; i < c; i++) { const px = Math.round(i * w / c); x.moveTo(px, 0); x.lineTo(px, hh); } for (let j = 1; j < r; j++) { const py = Math.round(j * hh / r); x.moveTo(0, py); x.lineTo(w, py); } x.stroke(); }
        info.textContent = `${r * c} tiles of about ${Math.round(w / c)} × ${Math.round(hh / r)}px`;
      };
      [rows, cl].forEach(c => c.addEventListener('input', draw));
      const go = button('Download tiles (ZIP)', null, 'primary');
      go.onclick = busy(go, async () => {
        const r = clamp(+rows.value || 1, 1, 30), c = clamp(+cl.value || 1, 1, 30), w = img.naturalWidth, hh = img.naturalHeight, items = [];
        for (let j = 0; j < r; j++) for (let i = 0; i < c; i++) {
          const x0 = Math.round(i * w / c), x1 = Math.round((i + 1) * w / c), y0 = Math.round(j * hh / r), y1 = Math.round((j + 1) * hh / r); const t = canvas(x1 - x0, y1 - y0);
          t.getContext('2d').drawImage(img, x0, y0, x1 - x0, y1 - y0, 0, 0, t.width, t.height); items.push({ name: `${baseName(file.name)}-r${j + 1}-c${i + 1}.${fmt.value}`, blob: await encode(t, fmt.value, 0.92) });
        }
        await zipDownload(items, baseName(file.name) + '-tiles.zip');
      });
      box.append(panel(row(field('Rows', rows), field('Columns', cl), field('Format', fmt)), h('div', { style: { marginTop: '12px' } }, actions(go))), info, showCanvas(cv));
      draw();
    });
  },

  'image-combine'(root) {
    const dir = select([['h', 'Side by side'], ['v', 'Stacked'], ['g', 'Grid']], 'h'); const gap = num(0, { min: 0, max: 400 }); const cc = num(3, { min: 1, max: 20 }); const bg = color('#ffffff'); const trans = checkbox('Transparent background', false);
    const match = checkbox('Scale to a common height / width', true); const cv = canvas(1, 1); const info = h('p', { class: 'note' });
    const draw = () => {
      const its = il.items.map(i => i.img); if (!its.length) { cv.width = cv.height = 1; info.textContent = ''; return; }
      const g = Math.max(0, +gap.value || 0), x = () => cv.getContext('2d'); let pos = [], W = 0, H = 0;
      if (dir.value === 'h') { const th = match.checked ? Math.min(...its.map(i => i.naturalHeight)) : Math.max(...its.map(i => i.naturalHeight)); let cx = 0; its.forEach(i => { const s = match.checked ? th / i.naturalHeight : 1, w = Math.round(i.naturalWidth * s), hh = Math.round(i.naturalHeight * s); pos.push([cx, 0, w, hh]); cx += w + g; }); W = cx - g; H = th; pos = pos.map(p => [p[0], match.checked ? 0 : (H - p[3]) / 2, p[2], p[3]]); }
      else if (dir.value === 'v') { const tw = match.checked ? Math.min(...its.map(i => i.naturalWidth)) : Math.max(...its.map(i => i.naturalWidth)); let cy = 0; its.forEach(i => { const s = match.checked ? tw / i.naturalWidth : 1, w = Math.round(i.naturalWidth * s), hh = Math.round(i.naturalHeight * s); pos.push([match.checked ? 0 : (tw - w) / 2, cy, w, hh]); cy += hh + g; }); W = tw; H = cy - g; }
      else { const n = clamp(+cc.value || 1, 1, 20), cw = Math.max(...its.map(i => i.naturalWidth)), ch = Math.max(...its.map(i => i.naturalHeight)); const rws = Math.ceil(its.length / n); its.forEach((i, k) => { const s = Math.min(cw / i.naturalWidth, ch / i.naturalHeight), w = Math.round(i.naturalWidth * s), hh = Math.round(i.naturalHeight * s), c = k % n, r = (k / n) | 0; pos.push([c * (cw + g) + (cw - w) / 2, r * (ch + g) + (ch - hh) / 2, w, hh]); }); W = n * cw + (n - 1) * g; H = rws * ch + (rws - 1) * g; }
      cv.width = Math.max(1, W); cv.height = Math.max(1, H); const c = x(); c.imageSmoothingQuality = 'high'; if (!trans.checked) { c.fillStyle = bg.value; c.fillRect(0, 0, cv.width, cv.height); }
      its.forEach((i, k) => c.drawImage(i, pos[k][0], pos[k][1], pos[k][2], pos[k][3])); info.textContent = `${cv.width} × ${cv.height}px`;
    };
    const il = imageList(root, draw);
    [dir, gap, cc, bg, trans, match].forEach(c => { c.addEventListener('input', draw); c.addEventListener('change', draw); });
    const f = fmtSelect(['png', 'jpg', 'webp'], 'png');
    root.append(panel(row(field('Layout', dir), field('Columns (grid)', cc), field('Gap (px)', gap), field('Background', bg), trans, match)), info, showCanvas(cv),
      actions(button('Download', async () => { try { download(await encode(cv, f.value, 0.92), 'combined.' + f.value); } catch (e) { toast(e.message); } }, 'primary'), f));
  },

  'contact-sheet'(root) {
    const colsN = num(4, { min: 1, max: 20 }), cell = num(240, { min: 60, max: 1200 }), gap = num(16, { min: 0, max: 100 }), caps = checkbox('Show file names', true), bg = color('#ffffff'); const cv = canvas(1, 1); const info = h('p', { class: 'note' });
    const draw = () => {
      const its = il.items; if (!its.length) { cv.width = cv.height = 1; info.textContent = ''; return; }
      const n = clamp(+colsN.value || 1, 1, 20), cs = clamp(+cell.value || 240, 60, 1200), g = Math.max(0, +gap.value || 0), capH = caps.checked ? Math.round(cs * 0.14) + 6 : 0, rws = Math.ceil(its.length / n);
      cv.width = n * cs + (n + 1) * g; cv.height = rws * (cs + capH) + (rws + 1) * g; const x = cv.getContext('2d'); x.fillStyle = bg.value; x.fillRect(0, 0, cv.width, cv.height); x.imageSmoothingQuality = 'high';
      const dark = lum(...hex2rgb(bg.value)) < 128; const fs = Math.max(10, Math.round(cs * 0.08)); x.font = `${fs}px sans-serif`; x.textBaseline = 'top'; x.textAlign = 'center';
      its.forEach((it, k) => {
        const c = k % n, r = (k / n) | 0, X = g + c * (cs + g), Y = g + r * (cs + capH + g), i = it.img, s = Math.min(cs / i.naturalWidth, cs / i.naturalHeight), w = i.naturalWidth * s, hh = i.naturalHeight * s;
        x.drawImage(i, X + (cs - w) / 2, Y + (cs - hh) / 2, w, hh);
        if (caps.checked) { let t = it.file.name; x.fillStyle = dark ? '#ffffff' : '#222222'; while (x.measureText(t).width > cs && t.length > 4) t = t.slice(0, -4) + '…'; x.fillText(t, X + cs / 2, Y + cs + 4); }
      });
      info.textContent = `${its.length} images · ${cv.width} × ${cv.height}px`;
    };
    const il = imageList(root, draw);
    [colsN, cell, gap, caps, bg].forEach(c => { c.addEventListener('input', draw); c.addEventListener('change', draw); });
    const f = fmtSelect(['png', 'jpg', 'webp'], 'png');
    root.append(panel(row(field('Columns', colsN), field('Cell size (px)', cell), field('Gap (px)', gap), field('Background', bg), caps)), info, showCanvas(cv),
      actions(button('Download', async () => { try { download(await encode(cv, f.value, 0.92), 'contact-sheet.' + f.value); } catch (e) { toast(e.message); } }, 'primary'), f));
  },

  'color-extractor'(root) {
    withImage(root, (box, img) => {
      const k = range(3, 12, 6, 1, draw); const res = h('div');
      const prev = h('img', { src: img.src, style: { maxWidth: '100%', maxHeight: '260px', display: 'block' } });
      function draw() { const pal = paletteOf(img, +k.value); clear(res).append(swatches(pal), h('p', { class: 'note' }, 'Click a swatch to copy its hex code.'), actions(copyBtn(() => pal.map(c => c.hex).join('\n'), 'Copy all hex codes'))); }
      box.append(panel(row(field('Number of colours', k))), h('div', { class: 'preview' }, prev), res); draw();
    });
  },

  'image-palette'(root) {
    withImage(root, (box, img) => {
      const k = range(3, 12, 6, 1, draw); const fmtS = select([['css', 'CSS variables'], ['scss', 'SCSS'], ['json', 'JSON'], ['tw', 'Tailwind config'], ['grad', 'CSS gradient']], 'css', draw);
      const res = h('div'), outp = textarea({ readonly: true, rows: 10 });
      function draw() {
        const pal = paletteOf(img, +k.value), f = fmtS.value;
        outp.value = f === 'css' ? ':root {\n' + pal.map((c, i) => `  --color-${i + 1}: ${c.hex};`).join('\n') + '\n}' : f === 'scss' ? pal.map((c, i) => `$color-${i + 1}: ${c.hex};`).join('\n') : f === 'json' ? JSON.stringify(pal.map(c => c.hex), null, 2)
          : f === 'tw' ? 'module.exports = {\n  theme: { extend: { colors: {\n' + pal.map((c, i) => `    palette${i + 1}: '${c.hex}',`).join('\n') + '\n  } } }\n}' : `background: linear-gradient(90deg, ${pal.map((c, i) => `${c.hex} ${Math.round(i / Math.max(1, pal.length - 1) * 100)}%`).join(', ')});`;
        clear(res).append(swatches(pal), h('div', { style: { height: '48px', borderRadius: '10px', margin: '12px 0', background: `linear-gradient(90deg, ${pal.map(c => c.hex).join(', ')})` } }));
      }
      box.append(panel(row(field('Colours', k), field('Output', fmtS))), res, outp, actions(copyBtn(() => outp.value, 'Copy code'))); draw();
    });
  },

  'image-dimensions'(root) {
    const res = h('div'), err = errorBox();
    root.append(fileDrop({ accept: 'image/*', multiple: true, onFiles: async (fs) => {
      err.textContent = ''; const rows = []; let last = null;
      for (const f of fs) {
        try { const img = await openImg(f); const w = img.naturalWidth, hh = img.naturalHeight, g = gcd(w, hh); last = [w, hh]; rows.push([f.name, `${w} × ${hh}`, `${w / g}:${hh / g}`, (w * hh / 1e6).toFixed(2) + ' MP', w > hh ? 'Landscape' : w < hh ? 'Portrait' : 'Square', fmtBytes(f.size), f.type || ext(f.name)]); }
        catch (e) { rows.push([f.name, e.message, '', '', '', fmtBytes(f.size), '']); }
      }
      clear(res).append(table(['File', 'Pixels', 'Ratio', 'Megapixels', 'Orientation', 'File size', 'Type'], rows));
      if (fs.length === 1 && last) res.append(h('h3', {}, 'Print size'), table(['Resolution', 'Inches', 'Centimetres'], [72, 150, 300].map(d => [d + ' dpi', `${(last[0] / d).toFixed(2)} × ${(last[1] / d).toFixed(2)}`, `${(last[0] / d * 2.54).toFixed(1)} × ${(last[1] / d * 2.54).toFixed(1)}`])));
    } }), err, res);
  },

  'image-compare'(root) {
    let A = null, B = null; const mode = select([['slider', 'Slider'], ['diff', 'Difference']], 'slider'); const gain = range(1, 10, 4, 1); const pos = range(0, 100, 50, 1, () => update());
    const holder = h('div'), info = h('p', { class: 'note' });
    const update = () => { if (!holder._b) return; const v = +pos.value; holder._b.style.clipPath = `inset(0 0 0 ${v}%)`; holder._line.style.left = v + '%'; };
    const refresh = () => {
      clear(holder); holder._b = null; info.textContent = '';
      if (!A || !B) { holder.append(note('Add both images to compare them.')); return; }
      const w = A.naturalWidth, hh = A.naturalHeight, ca = imageToCanvas(A), cb = canvas(w, hh); cb.getContext('2d').drawImage(B, 0, 0, w, hh);
      for (const c of [ca, cb]) { c.style.display = 'block'; c.style.maxWidth = '100%'; c.style.height = 'auto'; c.style.width = '100%'; }
      if (mode.value === 'slider') {
        const line = h('div', { style: { position: 'absolute', top: 0, bottom: 0, width: '3px', background: '#ffffff', boxShadow: '0 0 4px rgba(0,0,0,.6)', pointerEvents: 'none', transform: 'translateX(-1.5px)' } });
        Object.assign(cb.style, { position: 'absolute', left: 0, top: 0, height: '100%' });
        const wrap = h('div', { style: { position: 'relative', maxWidth: '100%', lineHeight: 0, touchAction: 'none', cursor: 'ew-resize' } }, ca, cb, line);
        const mv = (e) => { const r = wrap.getBoundingClientRect(); pos.value = clamp(Math.round((e.clientX - r.left) / r.width * 100), 0, 100); update(); };
        let dn = false; wrap.addEventListener('pointerdown', (e) => { dn = true; wrap.setPointerCapture(e.pointerId); mv(e); }); wrap.addEventListener('pointermove', (e) => { if (dn) mv(e); }); wrap.addEventListener('pointerup', () => dn = false);
        holder._b = cb; holder._line = line; holder.append(h('div', { class: 'preview' }, wrap), field('Slide (left = A, right = B)', pos)); update();
        if (B.naturalWidth !== w || B.naturalHeight !== hh) info.textContent = `Image B (${B.naturalWidth} × ${B.naturalHeight}) was stretched to match A (${w} × ${hh}).`;
      } else {
        const da = ca.getContext('2d').getImageData(0, 0, w, hh), db = cb.getContext('2d').getImageData(0, 0, w, hh), o = canvas(w, hh), od = o.getContext('2d').createImageData(w, hh); let diff = 0; const g = +gain.value;
        for (let i = 0; i < da.data.length; i += 4) { const dr = Math.abs(da.data[i] - db.data[i]), dg = Math.abs(da.data[i + 1] - db.data[i + 1]), dbb = Math.abs(da.data[i + 2] - db.data[i + 2]); if (Math.max(dr, dg, dbb) > 8) diff++; od.data[i] = dr * g; od.data[i + 1] = dg * g; od.data[i + 2] = dbb * g; od.data[i + 3] = 255; }
        o.getContext('2d').putImageData(od, 0, 0); o.style.maxWidth = '100%'; o.style.height = 'auto'; o.style.display = 'block';
        holder.append(h('div', { class: 'preview' }, o), stats([['Pixels that differ', (diff / (w * hh) * 100).toFixed(2) + '%'], ['Size', `${w} × ${hh}px`]]));
      }
    };
    mode.addEventListener('change', refresh); gain.addEventListener('input', refresh);
    const load = (which) => async ([f]) => { try { const i = await openImg(f, true); if (which === 'a') A = i; else B = i; refresh(); } catch (e) { info.textContent = e.message; } };
    root.append(cols(fileDrop({ accept: 'image/*', label: 'Image A (original)', onFiles: load('a') }), fileDrop({ accept: 'image/*', label: 'Image B (changed)', onFiles: load('b') })),
      panel(row(field('View', mode), field('Difference boost', gain))), info, holder); refresh();
  },

  'image-watermark'(root) {
    batchTool(root, { suffix: '-watermarked', zipName: 'watermarked-images.zip', preview: true,
      controls: { text: opt('Text', input({ value: '© Your name' })), layout: opt('Placement', select([['center', 'Centre'], ['tile', 'Tiled across image'], ['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'], ['top-right', 'Top right'], ['top-left', 'Top left']], 'tile')), size: opt('Size (% of width)', range(2, 30, 7, 1)), opacity: opt('Opacity', range(5, 100, 40, 1)), angle: opt('Angle', range(-90, 90, -30, 1)), color: opt('Colour', color('#ffffff')) },
      draw: async (img, v) => drawWatermark(img, v) });
  },

  'image-filters'(root) {
    withImage(root, (box, img, file) => {
      const cv = canvas(img.naturalWidth, img.naturalHeight); let cur = 'noir'; const amt = range(0, 100, 100, 1, () => draw());
      const apply = (target, src, key, strength) => {
        target.width = src.width; target.height = src.height; const x = target.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
        if (key === 'none') return; const L = LOOKS[key]; const t = canvas(src.width, src.height), tx = t.getContext('2d', { willReadFrequently: true }); tx.drawImage(src, 0, 0);
        adjustPix(tx, t.width, t.height, { b: L.b, c: L.c, s: L.s, t: L.t, f: L.f, vig: L.vig }); x.globalAlpha = strength; x.drawImage(t, 0, 0); x.globalAlpha = 1;
      };
      const full = imageToCanvas(img); const sm = resizeCanvas(img, 120, 120 * img.naturalHeight / img.naturalWidth);
      const strip = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(110px,1fr))', gap: '10px' } });
      for (const key of ['none', ...Object.keys(LOOKS)]) {
        const tc = canvas(1, 1); apply(tc, sm, key, 1); tc.style.width = '100%'; tc.style.height = 'auto'; tc.style.borderRadius = '6px';
        strip.append(h('button', { type: 'button', style: { background: 'none', border: '1px solid rgba(128,128,128,.4)', borderRadius: '8px', padding: '4px', cursor: 'pointer', color: 'inherit', font: 'inherit' }, onclick: () => { cur = key; draw(); } }, tc, h('div', { class: 'note' }, key === 'none' ? 'Original' : key[0].toUpperCase() + key.slice(1))));
      }
      function draw() { apply(cv, full, cur, amt.value / 100); }
      const ex = exportBar(() => cv, file, '-filtered');
      box.append(strip, panel(row(field('Strength', amt))), showCanvas(cv), ex.el); draw();
    });
  },

  'image-effects'(root) {
    withImage(root, (box, img, file) => {
      const sel = select(EFFECT_KEYS.map(k => [k, E[k].label]), 'duotone'); const holder = h('div'); let ctl = {}; const cv = canvas(img.naturalWidth, img.naturalHeight);
      const draw = () => { cv.width = img.naturalWidth; cv.height = img.naturalHeight; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); E[sel.value].apply(x, cv.width, cv.height, { ...defaults(sel.value), ...readVals(ctl) }); };
      const build = () => { ctl = mkControls(E[sel.value].c); clear(holder).append(row(...Object.entries(ctl).map(([k, c]) => c.box ? c : field(c.dataset.label, c)))); Object.values(ctl).forEach(c => { c.addEventListener('input', debounce(draw, 60)); c.addEventListener('change', draw); }); draw(); };
      sel.addEventListener('change', build);
      const ex = exportBar(() => cv, file, '-' + 'effect');
      box.append(panel(row(field('Effect', sel)), holder), showCanvas(cv), ex.el); build();
    });
  },

  'image-transform'(root) {
    batchTool(root, { suffix: '-transformed', zipName: 'transformed-images.zip', preview: true,
      controls: { rot: opt('Rotate', select([['0', 'None'], ['90', '90° right'], ['180', '180°'], ['270', '90° left']], '0')), flip: opt('Flip', select([['', 'None'], ['h', 'Horizontal'], ['v', 'Vertical'], ['hv', 'Both']], '')), ratio: opt('Crop to ratio', select(RATIOS.map(r => r[0] === '0' ? ['0', 'Keep original'] : r), '0')), frame: opt('Frame (px)', range(0, 200, 0, 1)), fcol: opt('Frame colour', color('#ffffff')) },
      draw: async (img, v) => {
        let c = transformCanvas(img, { rot: +v.rot, flipH: v.flip.includes('h'), flipV: v.flip.includes('v') }); c = cropToRatio(c, +v.ratio);
        const f = +v.frame; if (f > 0) { const o = canvas(c.width + f * 2, c.height + f * 2), x = o.getContext('2d'); x.fillStyle = v.fcol; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, f, f); c = o; }
        return c;
      } });
  },

  'image-color-blindness'(root) {
    withImage(root, (box, img, file) => {
      const w = Math.min(520, img.naturalWidth), hh = Math.round(img.naturalHeight * w / img.naturalWidth); const src = resizeCanvas(img, w, hh); const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))', gap: '14px' } });
      const add = (label, m) => {
        const c = canvas(w, hh), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(src, 0, 0);
        if (label === 'Achromatopsia') gray(x, w, hh); else if (m) mapPixels(x, w, hh, (r, g, b) => [m[0] * r + m[1] * g + m[2] * b, m[3] * r + m[4] * g + m[5] * b, m[6] * r + m[7] * g + m[8] * b]);
        c.style.width = '100%'; c.style.height = 'auto'; c.style.borderRadius = '6px'; c.style.display = 'block';
        grid.append(h('div', {}, c, h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '6px' } }, h('b', {}, label), button('Save', async () => download(await encode(c, 'png'), baseName(file.name) + '-' + label.toLowerCase() + '.png')))));
      };
      add('Original', null); for (const [k, m] of Object.entries(CB)) add(k, m);
      box.append(grid, note('Approximate simulations of red-blind (protanopia), green-blind (deuteranopia), blue-blind (tritanopia) and full colour blindness (achromatopsia). Preview is scaled down.'));
    });
  },

  'image-viewer'(root) {
    let items = [], idx = 0, z = 1, tx = 0, ty = 0, rot = 0, fx = 1, fy = 1;
    const stage = h('div', { tabindex: 0, style: { height: '65vh', overflow: 'hidden', position: 'relative', border: '1px solid rgba(128,128,128,.4)', borderRadius: '10px', cursor: 'grab', touchAction: 'none', outline: 'none' } });
    const im = h('img', { draggable: false, style: { position: 'absolute', maxWidth: 'none', userSelect: 'none', transformOrigin: 'center' } }); stage.append(im);
    const info = h('p', { class: 'note' }), strip = h('div', { style: { display: 'flex', gap: '6px', overflowX: 'auto', marginTop: '8px' } });
    const apply = () => {
      if (!items.length) return; const vw = stage.clientWidth, vh = stage.clientHeight, iw = im.naturalWidth || 1, ih = im.naturalHeight || 1;
      const fit = Math.min(vw / iw, vh / ih, 1) ; Object.assign(im.style, { width: iw + 'px', height: ih + 'px', left: (vw - iw) / 2 + 'px', top: (vh - ih) / 2 + 'px', transform: `translate(${tx}px,${ty}px) rotate(${rot}deg) scale(${fit * z * fx},${fit * z * fy})` });
    };
    const reset = () => { z = 1; tx = ty = 0; rot = 0; fx = fy = 1; apply(); };
    const show = (i) => { if (!items.length) return; idx = (i + items.length) % items.length; z = 1; tx = ty = 0; rot = 0; fx = fy = 1; im.src = items[idx].url; info.textContent = `${idx + 1} / ${items.length} · ${items[idx].file.name} · ${fmtBytes(items[idx].file.size)}`; [...strip.children].forEach((c, k) => c.style.outline = k === idx ? '2px solid var(--accent, #2563eb)' : 'none'); };
    im.addEventListener('load', () => { info.textContent += ` · ${im.naturalWidth} × ${im.naturalHeight}px`; apply(); });
    stage.addEventListener('wheel', (e) => { e.preventDefault(); z = clamp(z * Math.exp(-e.deltaY * 0.0015), 0.1, 30); apply(); }, { passive: false });
    let drag = null; stage.addEventListener('pointerdown', (e) => { drag = [e.clientX - tx, e.clientY - ty]; stage.setPointerCapture(e.pointerId); stage.style.cursor = 'grabbing'; stage.focus(); });
    stage.addEventListener('pointermove', (e) => { if (drag) { tx = e.clientX - drag[0]; ty = e.clientY - drag[1]; apply(); } });
    stage.addEventListener('pointerup', () => { drag = null; stage.style.cursor = 'grab'; }); stage.addEventListener('dblclick', reset);
    const key = (e) => {
      if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return; const k = e.key;
      if (k === 'ArrowRight') show(idx + 1); else if (k === 'ArrowLeft') show(idx - 1); else if (k === '+' || k === '=') { z = Math.min(30, z * 1.25); apply(); } else if (k === '-') { z = Math.max(0.1, z / 1.25); apply(); }
      else if (k === '0') reset(); else if (k === 'f') { fx *= -1; apply(); } else if (k === 'v') { fy *= -1; apply(); } else if (k === 'r') { rot += 90; apply(); } else return; e.preventDefault();
    };
    document.addEventListener('keydown', key); window.addEventListener('resize', apply); onLeave(() => { document.removeEventListener('keydown', key); window.removeEventListener('resize', apply); items.forEach(i => URL.revokeObjectURL(i.url)); });
    root.append(fileDrop({ accept: 'image/*', multiple: true, onFiles: (fs) => {
      items.forEach(i => URL.revokeObjectURL(i.url)); items = fs.filter(isImg).map(f => ({ file: f, url: URL.createObjectURL(f) })); clear(strip);
      items.forEach((it, i) => strip.append(h('img', { src: it.url, style: { height: '54px', borderRadius: '4px', cursor: 'pointer' }, onclick: () => show(i) }))); show(0);
    } }), h('p', { class: 'note' }, 'Keys: ← → switch image · + − zoom · 0 reset · F flip horizontal · V flip vertical · R rotate. Scroll to zoom, drag to pan, double-click to reset.'),
      info, stage, strip, actions(button('Previous', () => show(idx - 1)), button('Next', () => show(idx + 1)), button('Rotate', () => { rot += 90; apply(); }), button('Flip', () => { fx *= -1; apply(); }), button('Reset view', reset)));
  },

  'grayscale-image': effectTool('grayscale'),
  'sepia-filter': effectTool('sepia'),
  'invert-image': effectTool('invert'),
  'duotone-generator': effectTool('duotone'),
  'posterize-image': effectTool('posterize'),
  'threshold-image': effectTool('threshold'),
  'emboss-image': effectTool('emboss'),
  'edge-detection': effectTool('edges'),
  'photo-to-sketch': effectTool('sketch'),
  'halftone-generator': effectTool('halftone'),
  'pixel-art-maker': effectTool('pixelart'),
  'colorize-image': effectTool('colorize'),
  'vignette-effect': effectTool('vignette'),
  'film-grain': effectTool('grain'),
  'blur-image': effectTool('blur'),
  'sharpen-image': effectTool('sharpen'),
  'gamma-correction': effectTool('gamma'),
  'hue-shift': effectTool('hue'),
  'solarize-image': effectTool('solarize'),
};
