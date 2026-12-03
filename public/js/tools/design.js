// Design tools: CSS generators, colour, type, SVG and font utilities. All client-side.
import { h, panel, row, cols, field, num, input, checkbox, select, textarea, range, color, button, copyBtn, actions, out, kv, table, fileDrop, download, errorBox, note, clear, calc, fmt, fmtBytes, readText, readBuffer, copy, canvasToBlob, baseName, stats } from '../ui.js';
import { lib } from '../libs.js';

/* ---------- helpers ---------- */
const N = (x, d = 0) => { const n = parseFloat(x); return isFinite(n) ? n : d; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const r2 = (x) => Math.round(x * 100) / 100;
const hexToRgb = (hex) => {
  let s = String(hex).replace('#', '').trim();
  if (s.length === 3) s = s.split('').map(c => c + c).join('');
  const n = parseInt(s.slice(0, 6), 16);
  return isNaN(n) ? [0, 0, 0] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbToHex = (r, g, b) => '#' + [r, g, b].map(x => clamp(Math.round(x), 0, 255).toString(16).padStart(2, '0')).join('');
function rgbToHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let hh = 0, s = 0; const l = (mx + mn) / 2;
  if (mx !== mn) {
    const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60;
  }
  return [hh, s * 100, l * 100];
}
function hslToRgb(hh, s, l) {
  hh = ((hh % 360) + 360) % 360; s = clamp(s, 0, 100) / 100; l = clamp(l, 0, 100) / 100;
  const k = (n) => (n + hh / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}
const hslToHex = (hh, s, l) => rgbToHex(...hslToRgb(hh, s, l));
const hexToHsl = (hex) => rgbToHsl(...hexToRgb(hex));
const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r}, ${g}, ${b}, ${r2(a)})`; };
const lum = (hex) => { const c = hexToRgb(hex).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const textOn = (hex) => lum(hex) > 0.4 ? '#111111' : '#ffffff';
const shift = (hex, dl) => { const [a, b, l] = hexToHsl(hex); return hslToHex(a, b, clamp(l + dl, 0, 100)); };
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Reads every control: checkboxes -> checked, others -> .value */
const readCtrl = (c) => (c.box ? c.checked : c.value);

/** Editable list of layers (shadows, gradient stops). defs: [key,label,type('num'|'color'|'check'),opts] */
function layers(defs, init, onChange, { addLabel = '+ Add layer', max = 8 } = {}) {
  let items = init.map(x => ({ ...x }));
  const wrap = h('div');
  const render = () => {
    clear(wrap);
    items.forEach((it, i) => {
      const ctrls = defs.map(([k, label, type, opts]) => {
        let c;
        if (type === 'color') c = color(it[k]);
        else if (type === 'check') c = checkbox(label, it[k]);
        else c = num(it[k], opts || {});
        const upd = () => { it[k] = type === 'check' ? c.checked : type === 'color' ? c.value : N(c.value); onChange(); };
        c.addEventListener('input', upd); c.addEventListener('change', upd);
        return type === 'check' ? c : field(label, c);
      });
      wrap.append(h('div', { class: 'row', style: { marginBottom: '8px', alignItems: 'flex-end' } }, ...ctrls,
        items.length > 1 ? button('Remove', () => { items.splice(i, 1); render(); onChange(); }) : null));
    });
    if (items.length < max) wrap.append(button(addLabel, () => { items.push({ ...items[items.length - 1] }); render(); onChange(); }));
  };
  render();
  return { el: wrap, get: () => items, set(arr) { items = arr.map(x => ({ ...x })); render(); onChange(); } };
}

let liveId = 0;
/**
 * Generic CSS generator: controls + live preview + copyable CSS.
 * build(v) -> { rules: { '': ['prop: value', ...], ':hover': [...] }, stage?: object }
 */
function cssTool(root, { controls, extra = [], build, boxStyle = {}, stageStyle = {}, boxText = '', selector = '.element', before = [] }) {
  const cls = 'dz-live-' + (++liveId);
  const box = h('div', { class: cls, style: { width: '160px', height: '160px', boxSizing: 'border-box', display: 'grid', placeItems: 'center', textAlign: 'center', ...boxStyle } }, boxText);
  const st = h('div', { style: { display: 'grid', placeItems: 'center', minHeight: '260px', padding: '28px', borderRadius: '10px', background: 'var(--surface-2)', overflow: 'auto', ...stageStyle } }, box);
  const styleEl = h('style');
  const o = out(); const err = errorBox();
  const get = () => { const v = {}; for (const [id, , c] of controls) v[id] = readCtrl(c); return v; };
  const run = () => {
    err.textContent = '';
    try {
      const r = build(get());
      let live = '', css = '';
      for (const [k, decls] of Object.entries(r.rules)) {
        if (!decls.length) continue;
        live += `.${cls}${k}{${decls.join(';')}}\n`;
        css += `${selector}${k} {\n${decls.map(d => '  ' + d + ';').join('\n')}\n}\n\n`;
      }
      if (r.stage) Object.assign(st.style, r.stage);
      styleEl.textContent = live; o.textContent = css.trim();
    } catch (e) { err.textContent = e.message; }
  };
  for (const [, , c] of controls) { c.addEventListener('input', run); c.addEventListener('change', run); }
  const cp = row(...controls.map(([, label, c, hint]) => c.box ? c : field(label, c, hint)));
  root.append(panel(...before, cp, ...extra), panel(styleEl, st), panel(o, actions(copyBtn(() => o.textContent, 'Copy CSS'))), err);
  run();
  return { run, get };
}

/* ---------- gradient ---------- */
const GRAD_PRESETS = {
  Sunset: ['#ff512f', '#f09819'], Ocean: ['#2193b0', '#6dd5ed'], Violet: ['#7f00ff', '#e100ff'], Mint: ['#00b09b', '#96c93d'],
  Dusk: ['#0f2027', '#2c5364'], Candy: ['#fc466b', '#3f5efb'],
};
/* ---------- font pairing data ---------- */
// [heading, body, headingWeight, bodyWeight, mood]
const PAIRS = [
  ['Playfair Display', 'Source Sans 3', 700, 400, 'Editorial, elegant'],
  ['Montserrat', 'Merriweather', 700, 400, 'Modern meets classic'],
  ['Poppins', 'Inter', 600, 400, 'Clean product UI'],
  ['Lora', 'Roboto', 700, 400, 'Warm and readable'],
  ['Raleway', 'Lato', 700, 400, 'Light, friendly'],
  ['Oswald', 'Open Sans', 600, 400, 'Strong headlines'],
  ['DM Serif Display', 'DM Sans', 400, 400, 'Boutique brand'],
  ['Space Grotesk', 'Inter', 700, 400, 'Tech and startup'],
  ['Bebas Neue', 'Roboto', 400, 400, 'Poster style'],
  ['Cormorant Garamond', 'Proza Libre', 600, 400, 'Luxury, fashion'],
  ['Archivo Black', 'Work Sans', 400, 400, 'Bold and punchy'],
  ['Libre Baskerville', 'Nunito Sans', 700, 400, 'Classic book feel'],
  ['Fraunces', 'Inter', 700, 400, 'Soft serif personality'],
  ['Rubik', 'Karla', 600, 400, 'Playful and rounded'],
  ['Abril Fatface', 'Poppins', 400, 400, 'High-contrast display'],
  ['Josefin Sans', 'Libre Baskerville', 600, 400, 'Geometric and vintage'],
  ['Roboto Slab', 'Roboto', 700, 400, 'Sturdy and neutral'],
  ['Merriweather', 'Source Sans 3', 700, 400, 'News and long reads'],
];
const loadedFonts = new Set();
function loadGoogleFonts(fams) {
  const key = JSON.stringify(fams);
  if (loadedFonts.has(key)) return;
  loadedFonts.add(key);
  const q = fams.map(([f, w]) => 'family=' + encodeURIComponent(f).replace(/%20/g, '+') + ':wght@' + w).join('&');
  document.head.append(h('link', { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?' + q + '&display=swap' }));
}

/* ---------- SVG helpers ---------- */
const SAMPLE_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Sketch 3.2 -->
<svg xmlns="http://www.w3.org/2000/svg" xmlns:sketch="http://www.bohemiancoding.com/sketch/ns" width="120" height="120" viewBox="0 0 120 120" version="1.1">
  <title>badge</title>
  <desc>Created with Sketch.</desc>
  <defs></defs>
  <g id="Page-1" stroke="none" stroke-width="1.000000" fill="none" fill-rule="evenodd" sketch:type="MSPage">
    <circle id="Oval-1" fill="#2563EB" cx="60.000000" cy="60.000000" r="50.000000"></circle>
    <path d="M40.000000,62.000000 L54.000000,76.000000 L82.000000,44.000000" id="check" stroke="#FFFFFF" stroke-width="10.000000" stroke-linecap="round" stroke-linejoin="round"></path>
  </g>
</svg>`;
const svgUrl = (text) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
function parseSvg(text) {
  const doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  const err = doc.querySelector('parsererror');
  if (err) throw new Error('Not valid SVG: ' + err.textContent.split('\n')[0].slice(0, 160));
  const svg = doc.documentElement;
  if (svg.localName !== 'svg') throw new Error('The root element is not <svg>');
  return { doc, svg };
}
function svgSize(svg) {
  const vb = (svg.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
  const len = (a) => { const m = /^([\d.]+)\s*(px)?$/.exec((svg.getAttribute(a) || '').trim()); return m ? +m[1] : null; };
  let w = len('width'), hgt = len('height');
  if ((w == null || hgt == null) && vb.length === 4 && vb[2] > 0 && vb[3] > 0) {
    if (w == null && hgt == null) { w = vb[2]; hgt = vb[3]; }
    else if (w == null) w = hgt * vb[2] / vb[3]; else hgt = w * vb[3] / vb[2];
  }
  return { w: w || 300, h: hgt || 150, hasVB: vb.length === 4 };
}
const toHexColor = (() => {
  let cx;
  return (c) => {
    cx = cx || document.createElement('canvas').getContext('2d');
    cx.fillStyle = '#000000'; cx.fillStyle = c;
    const v = cx.fillStyle;
    if (v.startsWith('#')) return v;
    const m = /(\d+)[, ]+(\d+)[, ]+(\d+)/.exec(v); return m ? rgbToHex(+m[1], +m[2], +m[3]) : '#000000';
  };
})();
const COLOR_RE = /\b(fill|stroke|stop-color|flood-color|color)(\s*[:=]\s*["']?\s*)(#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|[a-zA-Z]+)/g;
const SKIP_COLOR = new Set(['none', 'currentcolor', 'transparent', 'inherit', 'url', 'context-fill', 'context-stroke', 'initial', 'unset']);
function svgColors(text) {
  const map = new Map();
  for (const m of text.matchAll(COLOR_RE)) {
    const tok = m[3]; if (SKIP_COLOR.has(tok.toLowerCase())) continue;
    if (!/^#|^rgb/i.test(tok) && !CSS.supports('color', tok)) continue;
    const key = tok.toLowerCase(); if (!map.has(key)) map.set(key, toHexColor(tok));
  }
  return map;
}
function recolor(text, repl) {
  return text.replace(COLOR_RE, (all, p, sep, tok) => {
    const k = tok.toLowerCase(); return repl.has(k) ? p + sep + repl.get(k) : all;
  });
}
async function svgToPng(text, w, hgt) {
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('Could not render this SVG')); img.src = svgUrl(text); });
  const c = h('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(hgt));
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return canvasToBlob(c, 'image/png');
}
/** Shared "paste or drop an SVG" input. Returns {ta, onChange(fn)} */
function svgInput(root, sample, onText) {
  const ta = textarea({ value: sample, rows: 10, placeholder: 'Paste SVG code here…' });
  ta.style.fontFamily = 'var(--mono, monospace)';
  const drop = fileDrop({ accept: '.svg,image/svg+xml', label: 'Drop an .svg file or click to browse', onFiles: async ([f]) => { ta.value = await readText(f); ta.fileName = f.name; onText(); } });
  ta.addEventListener('input', onText);
  root.append(cols(field('SVG code', ta), drop));
  return ta;
}

/* ---------- tools ---------- */
export default {
  'gradient-generator'(root) {
    let t;
    const type = select([['linear', 'Linear'], ['radial', 'Radial'], ['conic', 'Conic']], 'linear');
    const angle = range(0, 360, 135, 1);
    const shape = select([['circle', 'Circle'], ['ellipse', 'Ellipse']], 'ellipse');
    const pos = select(['center', 'top', 'bottom', 'left', 'right', 'top left', 'top right', 'bottom left', 'bottom right'], 'center');
    const repeat = checkbox('Repeating', false);
    const stops = layers([['c', 'Color', 'color'], ['p', 'Position %', 'num', { min: 0, max: 100 }]], [{ c: '#2563eb', p: 0 }, { c: '#ec4899', p: 100 }], () => t && t.run(), { addLabel: '+ Add color stop', max: 10 });
    const preset = select(['Presets…', ...Object.keys(GRAD_PRESETS)], 'Presets…', () => {
      const p = GRAD_PRESETS[preset.value]; if (!p) return;
      stops.set(p.map((c, i) => ({ c, p: Math.round(i * 100 / (p.length - 1)) })));
    });
    t = cssTool(root, {
      controls: [['type', 'Type', type], ['angle', 'Angle / rotation (deg)', angle], ['shape', 'Radial shape', shape], ['pos', 'Radial / conic position', pos], ['rep', '', repeat], ['preset', 'Preset', preset]],
      extra: [h('div', { style: { marginTop: '14px' } }, stops.el)],
      boxStyle: { width: '100%', maxWidth: '420px', height: '220px' }, selector: '.element',
      build(v) {
        const list = stops.get().map(s => `${s.c} ${s.p}%`).join(', ');
        const rep = v.rep ? 'repeating-' : '';
        let g;
        if (v.type === 'linear') g = `${rep}linear-gradient(${v.angle}deg, ${list})`;
        else if (v.type === 'radial') g = `${rep}radial-gradient(${v.shape} at ${v.pos}, ${list})`;
        else g = `${rep}conic-gradient(from ${v.angle}deg at ${v.pos}, ${list})`;
        return { rules: { '': [`background: ${stops.get()[0].c}`, `background: ${g}`] } };
      },
    });
  },

  'svg-tools'(root) {
    const err = errorBox();
    const prev = h('div', { class: 'preview' });
    const colorsBox = h('div', { class: 'row' });
    const w = num(0, { min: 1 }), hh = num(0, { min: 1 });
    const keep = checkbox('Keep aspect ratio', true);
    const scale = select([['1', 'PNG 1x'], ['2', 'PNG 2x'], ['4', 'PNG 4x']], '2');
    const outTa = textarea({ readonly: true, rows: 8 });
    const info = h('span', { class: 'note' });
    let repl = new Map(), lastText = '', ratio = 1, base = null;
    const sourceChanged = () => {
      repl = new Map();
      try {
        const { svg } = parseSvg(ta.value); const s = svgSize(svg); base = s; ratio = s.w / s.h;
        w.value = Math.round(s.w); hh.value = Math.round(s.h);
        const cm = svgColors(ta.value);
        clear(colorsBox);
        if (!cm.size) colorsBox.append(h('span', { class: 'note' }, 'No fill/stroke colours found to change.'));
        for (const [k, hex] of cm) {
          const c = color(hex); c.addEventListener('input', () => { repl.set(k, c.value); update(); });
          colorsBox.append(field(k, c));
        }
        err.textContent = '';
      } catch (e) { err.textContent = e.message; }
      update();
    };
    const current = () => {
      let text = recolor(ta.value, repl);
      const { doc, svg } = parseSvg(text);
      const W = N(w.value, base ? base.w : 0), H = N(hh.value, base ? base.h : 0);
      if (!svg.hasAttribute('viewBox') && base) svg.setAttribute('viewBox', `0 0 ${base.w} ${base.h}`);
      if (W) svg.setAttribute('width', r2(W)); if (H) svg.setAttribute('height', r2(H));
      return { text: new XMLSerializer().serializeToString(doc), W, H };
    };
    const update = () => {
      try {
        const c = current(); lastText = c.text; outTa.value = c.text; err.textContent = '';
        clear(prev).append(h('img', { src: svgUrl(c.text), alt: 'SVG preview', style: { background: '#fff', maxWidth: '100%' }, width: Math.min(c.W || 300, 720) }));
        info.textContent = `${Math.round(c.W)} × ${Math.round(c.H)} px · ${fmtBytes(new Blob([c.text]).size)}`;
      } catch (e) { err.textContent = e.message; }
    };
    w.addEventListener('input', () => { if (keep.checked && ratio) hh.value = Math.round(N(w.value) / ratio); update(); });
    hh.addEventListener('input', () => { if (keep.checked && ratio) w.value = Math.round(N(hh.value) * ratio); update(); });
    const ta = svgInput(root, SAMPLE_SVG, sourceChanged);
    root.append(panel(row(field('Width (px)', w), field('Height (px)', hh), keep), h('div', { style: { marginTop: '12px' } }, h('b', {}, 'Recolour'), colorsBox)),
      err, prev, panel(field('Resulting SVG', outTa), actions(
        copyBtn(() => outTa.value, 'Copy SVG'),
        button('Download SVG', () => download(lastText, (ta.fileName ? baseName(ta.fileName) : 'image') + '.svg', 'image/svg+xml'), 'primary'),
        scale,
        button('Download PNG', async () => { try { const c = current(); const s = +scale.value; download(await svgToPng(c.text, c.W * s, c.H * s), (ta.fileName ? baseName(ta.fileName) : 'image') + '.png'); } catch (e) { err.textContent = e.message; } }),
        info)));
    sourceChanged();
  },

  'palette-generator'(root) {
    const base = color('#2563eb');
    const scheme = select([['complementary', 'Complementary'], ['analogous', 'Analogous'], ['triadic', 'Triadic'], ['tetradic', 'Tetradic (square)'], ['split', 'Split complementary'], ['mono', 'Monochromatic'], ['shades', 'Shades (darker)'], ['tints', 'Tints (lighter)'], ['scale', 'Full scale 50–950']], 'triadic');
    const varName = input({ value: 'color' });
    const sw = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(120px,1fr))', gap: '10px' } });
    const o = out();
    const SCALE = [[50, 97], [100, 93], [200, 85], [300, 75], [400, 64], [500, 53], [600, 44], [700, 35], [800, 26], [900, 18], [950, 10]];
    const calcColors = () => {
      const [hu, s, l] = hexToHsl(base.value), hex = base.value;
      const rot = (...d) => d.map((x) => x === 0 ? ['Base', hex] : [`${x > 0 ? '+' : ''}${x}°`, hslToHex(hu + x, s, l)]);
      switch (scheme.value) {
        case 'complementary': return rot(0, 180);
        case 'analogous': return rot(-60, -30, 0, 30, 60);
        case 'triadic': return rot(0, 120, 240);
        case 'tetradic': return rot(0, 90, 180, 270);
        case 'split': return rot(0, 150, 210);
        case 'mono': return [15, 30, 45, 60, 75, 90].map(L => [`L ${L}%`, hslToHex(hu, s, L)]);
        case 'shades': return [0, 1, 2, 3, 4, 5].map(i => [i ? `Shade ${i}` : 'Base', i ? hslToHex(hu, s, l * (1 - i / 6.5)) : hex]);
        case 'tints': return [0, 1, 2, 3, 4, 5].map(i => [i ? `Tint ${i}` : 'Base', i ? hslToHex(hu, s, l + (100 - l) * i / 6.5) : hex]);
        default: return SCALE.map(([n, L]) => [String(n), hslToHex(hu, s, L)]);
      }
    };
    const run = () => {
      const cs = calcColors(); const nm = (varName.value || 'color').replace(/[^a-z0-9-_]/gi, '-');
      clear(sw).append(...cs.map(([lab, hex]) => {
        const [r, g, b] = hexToRgb(hex), [hu, s, l] = rgbToHsl(r, g, b);
        const d = h('div', { style: { background: hex, color: textOn(hex), padding: '16px 10px', borderRadius: '10px', cursor: 'pointer', fontSize: '12px', lineHeight: 1.5, border: '1px solid var(--border)' }, title: 'Click to copy' },
          h('b', {}, lab), h('div', { class: 'mono' }, hex.toUpperCase()), h('div', {}, `rgb(${r}, ${g}, ${b})`), h('div', {}, `hsl(${Math.round(hu)}, ${Math.round(s)}%, ${Math.round(l)}%)`));
        d.addEventListener('click', () => copy(hex)); return d;
      }));
      const sc = scheme.value === 'scale';
      o.textContent = ':root {\n' + cs.map(([lab, hex], i) => `  --${nm}-${sc ? lab : i + 1}: ${hex};`).join('\n') + '\n}';
    };
    [base, scheme, varName].forEach(c => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Base colour', base), field('Scheme', scheme), field('CSS variable prefix', varName), field('', button('Random', () => { base.value = hslToHex(Math.random() * 360, 55 + Math.random() * 35, 40 + Math.random() * 20); run(); })))),
      panel(sw), panel(o, actions(copyBtn(() => o.textContent, 'Copy CSS variables'))));
    run();
  },

  'css-shadow'(root) {
    let t;
    const bg = color('#ffffff'), stageBg = color('#f1f5f9'), radius = num(16, { min: 0 });
    const ed = layers([['x', 'X', 'num'], ['y', 'Y', 'num'], ['b', 'Blur', 'num', { min: 0 }], ['s', 'Spread', 'num'], ['c', 'Colour', 'color'], ['a', 'Opacity', 'num', { min: 0, max: 1, step: 0.05 }], ['i', 'Inset', 'check']],
      [{ x: 0, y: 10, b: 30, s: -5, c: '#0f172a', a: 0.25, i: false }], () => t && t.run(), { addLabel: '+ Add shadow layer' });
    const PRE = {
      Soft: [{ x: 0, y: 10, b: 30, s: -5, c: '#0f172a', a: 0.25, i: false }],
      Layered: [{ x: 0, y: 1, b: 2, s: 0, c: '#0f172a', a: 0.12, i: false }, { x: 0, y: 4, b: 8, s: 0, c: '#0f172a', a: 0.12, i: false }, { x: 0, y: 16, b: 32, s: 0, c: '#0f172a', a: 0.12, i: false }],
      Crisp: [{ x: 4, y: 4, b: 0, s: 0, c: '#0f172a', a: 0.9, i: false }],
      Inner: [{ x: 0, y: 2, b: 8, s: 0, c: '#0f172a', a: 0.3, i: true }],
      Glow: [{ x: 0, y: 0, b: 30, s: 4, c: '#2563eb', a: 0.6, i: false }],
    };
    const pre = select(['Presets…', ...Object.keys(PRE)], 'Presets…', () => PRE[pre.value] && ed.set(PRE[pre.value]));
    t = cssTool(root, {
      controls: [['bg', 'Box colour', bg], ['stage', 'Background', stageBg], ['r', 'Radius (px)', radius], ['pre', 'Preset', pre]],
      extra: [h('div', { style: { marginTop: '14px' } }, ed.el)],
      build(v) {
        const sh = ed.get().map(l => `${l.i ? 'inset ' : ''}${l.x}px ${l.y}px ${l.b}px ${l.s}px ${rgba(l.c, l.a)}`).join(',\n    ');
        return { stage: { background: v.stage }, rules: { '': [`background: ${v.bg}`, `border-radius: ${v.r}px`, `box-shadow: ${sh}`] } };
      },
    });
  },

  'border-radius'(root) {
    const unit = select([['%', '%'], ['px', 'px']], '%');
    const link = checkbox('Same vertical and horizontal radii', true);
    const names = ['Top left', 'Top right', 'Bottom right', 'Bottom left'];
    const hs = names.map(() => range(0, 100, 20, 1)), vs = names.map(() => range(0, 100, 20, 1));
    const ctrls = [...names.map((n, i) => [`h${i}`, `${n} (horizontal)`, hs[i]]), ...names.map((n, i) => [`v${i}`, `${n} (vertical)`, vs[i]])];
    hs.forEach((c, i) => c.addEventListener('input', () => { if (link.checked) vs[i].value = c.value; }));
    link.addEventListener('change', () => { if (link.checked) hs.forEach((c, i) => vs[i].value = c.value); });
    cssTool(root, {
      controls: [['unit', 'Unit', unit], ['link', '', link], ...ctrls], boxStyle: { width: '220px', height: '220px', background: 'var(--accent)' },
      build(v) {
        const u = v.unit, a = [0, 1, 2, 3].map(i => N(v['h' + i])), b = [0, 1, 2, 3].map(i => N(v['v' + i]));
        const sh = (arr) => { const s = arr.map(x => x + u); return s.every(x => x === s[0]) ? s[0] : s.join(' '); };
        const same = a.every((x, i) => x === b[i]);
        return { rules: { '': ['background: #2563eb', `border-radius: ${same ? sh(a) : sh(a) + ' / ' + sh(b)}`] } };
      },
    });
  },

  'type-scale'(root) {
    const RATIOS = [['1.067', 'Minor second (1.067)'], ['1.125', 'Major second (1.125)'], ['1.2', 'Minor third (1.2)'], ['1.25', 'Major third (1.25)'], ['1.333', 'Perfect fourth (1.333)'], ['1.414', 'Augmented fourth (1.414)'], ['1.5', 'Perfect fifth (1.5)'], ['1.618', 'Golden ratio (1.618)'], ['custom', 'Custom…']];
    const basePx = num(16, { min: 8, max: 40 }), ratio = select(RATIOS, '1.25'), custom = num(1.3, { min: 1.01, step: 0.01 });
    const down = num(2, { min: 0, max: 5 }), up = num(6, { min: 1, max: 10 });
    const sample = input({ value: 'Whereas recognition of the inherent dignity' });
    const fam = select([['system-ui, sans-serif', 'System sans'], ['Georgia, serif', 'Georgia'], ['ui-monospace, monospace', 'Monospace']], 'system-ui, sans-serif');
    const list = h('div'); const o = out();
    const NAMES = ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl', '10xl', '11xl', '12xl'];
    const run = () => {
      const b = N(basePx.value, 16), r = ratio.value === 'custom' ? N(custom.value, 1.25) : +ratio.value, d = clamp(Math.round(N(down.value, 2)), 0, 5), u = clamp(Math.round(N(up.value, 6)), 1, 10);
      const steps = []; for (let i = -d; i <= u; i++) steps.push([i, b * r ** i]);
      const nameOf = (i) => i < 0 ? (d === 1 ? 'sm' : i === -1 ? 'sm' : i === -2 ? 'xs' : `xs-${-i - 1}`) : NAMES[Math.min(NAMES.length - 1, 2 + i)] || `step-${i}`;
      clear(list).append(...steps.slice().reverse().map(([i, px]) => h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '14px', padding: '6px 0', borderBottom: '1px solid var(--border)' } },
        h('span', { class: 'mono note', style: { width: '130px', flexShrink: 0 } }, `step ${i}  ·  ${r2(px)}px`),
        h('span', { style: { fontSize: px + 'px', lineHeight: 1.15, fontFamily: fam.value, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } }, sample.value || 'Sample'))));
      o.textContent = ':root {\n' + steps.map(([i, px]) => `  --text-${nameOf(i)}: ${r2(px / 16)}rem; /* ${r2(px)}px */`).join('\n') + '\n}';
    };
    [basePx, ratio, custom, down, up, sample, fam].forEach(c => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Base size (px)', basePx), field('Ratio', ratio), field('Custom ratio', custom), field('Steps down', down), field('Steps up', up), field('Preview font', fam)), field('Preview text', sample)),
      panel(list), panel(o, actions(copyBtn(() => o.textContent, 'Copy CSS'))));
    run();
  },

  'font-pairing'(root) {
    let idx = 0;
    const pairSel = select(PAIRS.map((p, i) => [String(i), `${p[0]} + ${p[1]}`]), '0');
    const hCustom = input({ placeholder: 'Heading font, e.g. Bitter' }), bCustom = input({ placeholder: 'Body font, e.g. Mulish' });
    const hText = input({ value: 'Design that speaks clearly' });
    const bText = textarea({ rows: 3, value: 'Good typography is invisible. It guides the eye, sets the tone and makes long text comfortable to read. Pair a distinctive heading face with a calm, legible body face and let the contrast do the work.' });
    const prevH = h('h2', { style: { margin: '0 0 10px', fontSize: '34px', lineHeight: 1.15 } });
    const prevB = h('p', { style: { margin: 0, fontSize: '16px', lineHeight: 1.65 } });
    const mood = h('span', { class: 'note' }); const o = out(); const dark = checkbox('Dark preview', false);
    const card = h('div', { style: { padding: '28px', borderRadius: '10px', border: '1px solid var(--border)' } }, prevH, prevB);
    const run = () => {
      const p = PAIRS[idx];
      const hf = hCustom.value.trim() || p[0], bf = bCustom.value.trim() || p[1];
      const hw = hCustom.value.trim() ? 700 : p[2], bw = bCustom.value.trim() ? 400 : p[3];
      loadGoogleFonts([[hf, hw], [bf, bw]]);
      prevH.style.fontFamily = `'${hf}', serif`; prevH.style.fontWeight = hw; prevB.style.fontFamily = `'${bf}', sans-serif`; prevB.style.fontWeight = bw;
      prevH.textContent = hText.value; prevB.textContent = bText.value;
      card.style.background = dark.checked ? '#0f172a' : '#ffffff'; card.style.color = dark.checked ? '#f1f5f9' : '#0f172a';
      mood.textContent = hCustom.value.trim() || bCustom.value.trim() ? 'Custom pairing' : p[4];
      const q = [[hf, hw], [bf, bw]].map(([f, w]) => 'family=' + f.replace(/ /g, '+') + ':wght@' + w).join('&');
      o.textContent = `<link rel="preconnect" href="https://fonts.googleapis.com">\n<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n<link href="https://fonts.googleapis.com/css2?${q}&display=swap" rel="stylesheet">\n\n` +
        `h1, h2, h3 {\n  font-family: '${hf}', serif;\n  font-weight: ${hw};\n}\nbody {\n  font-family: '${bf}', sans-serif;\n  font-weight: ${bw};\n}`;
    };
    const go = (i) => { idx = (i + PAIRS.length) % PAIRS.length; pairSel.value = String(idx); hCustom.value = bCustom.value = ''; run(); };
    pairSel.addEventListener('change', () => go(+pairSel.value));
    [hCustom, bCustom, hText, bText, dark].forEach(c => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Curated pairing', pairSel), field('', actions(button('Previous', () => go(idx - 1)), button('Next', () => go(idx + 1)), button('Shuffle', () => go(Math.floor(Math.random() * PAIRS.length)), 'primary'))), mood),
      row(field('Or any Google Font: heading', hCustom, 'Exact name from fonts.google.com'), field('Body', bCustom)), row(field('Heading text', hText), dark), field('Body text', bText)),
      panel(card, note('Fonts are loaded from Google Fonts when you pick a pairing; nothing you type is sent anywhere.')), panel(o, actions(copyBtn(() => o.textContent, 'Copy HTML + CSS'))));
    run();
  },

  'font-inspector'(root) {
    const err = errorBox(); const body = h('div'); let counter = 0;
    const handle = async (file) => {
      err.textContent = ''; clear(body);
      try {
        const buf = await readBuffer(file); const fam = 'ct-font-' + (++counter);
        const ff = new FontFace(fam, buf.slice(0)); await ff.load(); document.fonts.add(ff);
        let font = null, ferr = '';
        try { const fk = await lib.fontkit(); font = fk.create(new Uint8Array(buf)); if (font.fonts) font = font.fonts[0]; } catch (e) { ferr = e.message; }
        const sample = input({ value: 'The quick brown fox jumps over the lazy dog 0123456789' });
        const size = range(10, 140, 48, 1);
        const spec = h('div', { style: { fontFamily: `'${fam}'`, fontSize: '48px', lineHeight: 1.2, wordBreak: 'break-word', padding: '10px 0' } }, sample.value);
        const update = () => { spec.textContent = sample.value; spec.style.fontSize = size.value + 'px'; };
        sample.addEventListener('input', update); size.addEventListener('input', update);
        const info = [['File', `${file.name} (${fmtBytes(file.size)})`]];
        if (font) {
          const cs = [...(font.characterSet || [])];
          info.push(['Family', font.familyName], ['Style', font.subfamilyName], ['Full name', font.fullName], ['PostScript name', font.postscriptName], ['Version', font.version], ['Glyph count', font.numGlyphs], ['Characters mapped', cs.length],
            ['Units per em', font.unitsPerEm], ['Ascent / descent / line gap', `${font.ascent} / ${font.descent} / ${font.lineGap}`], ['Cap height / x-height', `${font.capHeight ?? '-'} / ${font.xHeight ?? '-'}`],
            ['Bounding box', font.bbox ? `${font.bbox.minX}, ${font.bbox.minY} → ${font.bbox.maxX}, ${font.bbox.maxY}` : '-'], ['Italic angle', font.italicAngle ?? 0],
            ['Variable axes', font.variationAxes && Object.keys(font.variationAxes).length ? Object.entries(font.variationAxes).map(([k, a]) => `${k} ${a.min}–${a.max}`).join(', ') : 'none'],
            ['OpenType features', (font.availableFeatures || []).join(' ') || 'none'], ['Copyright', font.copyright || '-'], ['Licence', font.license || '-']);
          const printable = cs.filter(c => c > 32 && !(c >= 127 && c < 160)).slice(0, 600);
          const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(54px,1fr))', gap: '6px' } },
            printable.map(c => h('div', { title: 'U+' + c.toString(16).toUpperCase().padStart(4, '0'), style: { fontFamily: `'${fam}'`, fontSize: '26px', textAlign: 'center', padding: '8px 0', background: 'var(--surface-2)', borderRadius: '6px' } }, String.fromCodePoint(c))));
          body.append(panel(kv(info)), panel(row(field('Specimen text', sample), field('Size (px)', size)), spec),
            panel(h('b', {}, `Glyph grid${cs.length > printable.length ? ` (first ${printable.length} of ${cs.length})` : ''}`), h('div', { style: { marginTop: '10px' } }, grid)));
        } else {
          body.append(panel(kv(info), note('Detailed metrics are unavailable (' + ferr + '), but the font loaded and can be previewed.')), panel(row(field('Specimen text', sample), field('Size (px)', size)), spec));
        }
      } catch (e) { err.textContent = 'Could not read that font: ' + (e.message || e); }
    };
    root.append(fileDrop({ accept: '.ttf,.otf,.woff,.woff2', label: 'Drop a font file (TTF, OTF, WOFF, WOFF2)', onFiles: ([f]) => handle(f) }), note('The font stays in your browser; it is only registered for this page.'), err, body);
  },

  'svg-optimizer'(root) {
    const err = errorBox();
    const multipass = checkbox('Multipass', true), keepVB = checkbox('Keep viewBox', true), prec = num(3, { min: 0, max: 8 });
    const o = textarea({ readonly: true, rows: 10 }); const sizes = h('div'); const prev = h('div', { class: 'preview' });
    let name = 'image';
    const run = async () => {
      err.textContent = '';
      try {
        parseSvg(ta.value);
        const m = await lib.svgo(); const optimize = m.optimize || (m.default && m.default.optimize);
        const res = optimize(ta.value, { multipass: multipass.checked, floatPrecision: clamp(Math.round(N(prec.value, 3)), 0, 8), plugins: [{ name: 'preset-default', params: { overrides: keepVB.checked ? { removeViewBox: false } : {} } }] });
        o.value = res.data;
        const a = new Blob([ta.value]).size, b = new Blob([res.data]).size;
        clear(sizes).append(stats([['Before', fmtBytes(a)], ['After', fmtBytes(b)], ['Saved', a ? Math.max(0, r2((1 - b / a) * 100)) + '%' : '-']]));
        clear(prev).append(h('img', { src: svgUrl(res.data), alt: 'Optimised SVG', style: { background: '#fff', maxHeight: '240px' } }));
      } catch (e) { err.textContent = e.message || String(e); }
    };
    const ta = svgInput(root, SAMPLE_SVG, () => { if (ta.fileName) name = baseName(ta.fileName); run(); });
    [multipass, keepVB, prec].forEach(c => { c.addEventListener('change', run); c.addEventListener('input', run); });
    root.append(panel(row(multipass, keepVB, field('Number precision', prec))), err, sizes, field('Optimised SVG', o), prev,
      actions(copyBtn(() => o.value, 'Copy SVG'), button('Download', () => o.value && download(o.value, name + '.min.svg', 'image/svg+xml'), 'primary')), note('Runs the SVGO optimiser in your browser. The first run downloads the library.'));
    run();
  },

  'svg-inspector'(root) {
    const res = h('div'); const prev = h('div', { class: 'preview' });
    const inspect = () => {
      clear(res);
      try {
        const text = ta.value; const { doc, svg } = parseSvg(text); const s = svgSize(svg);
        const all = [...svg.querySelectorAll('*')]; const tags = {};
        all.forEach(e => tags[e.localName] = (tags[e.localName] || 0) + 1);
        const issues = [];
        if (tags.script) issues.push(`${tags.script} <script> element(s): code that can run when the SVG is opened directly`);
        if (tags.foreignObject) issues.push(`${tags.foreignObject} <foreignObject> element(s): embeds HTML`);
        for (const t of ['iframe', 'embed', 'object']) if (tags[t]) issues.push(`<${t}> element embedded`);
        const evts = new Set(); let jsUrls = 0, ext = new Set();
        [svg, ...all].forEach(e => [...e.attributes].forEach(a => {
          if (/^on/i.test(a.name)) evts.add(a.name);
          if (/^\s*javascript:/i.test(a.value)) jsUrls++;
          if ((a.localName === 'href') && /^(https?:)?\/\//i.test(a.value)) ext.add(a.value);
        }));
        if (evts.size) issues.push('Event handler attributes: ' + [...evts].join(', '));
        if (jsUrls) issues.push(`${jsUrls} javascript: URL(s)`);
        if (ext.size) issues.push('External references: ' + [...ext].slice(0, 5).join(', '));
        const css = all.filter(e => e.localName === 'style').map(e => e.textContent).join('\n');
        if (/@import|url\(\s*['"]?https?:/i.test(css)) issues.push('Stylesheet loads external resources');
        const ids = all.map(e => e.getAttribute('id')).filter(Boolean);
        const colors = [...svgColors(text).values()];
        const fonts = [...new Set([...text.matchAll(/font-family\s*[:=]\s*["']?([^;"'>]+)/g)].map(m => m[1].trim()))];
        const images = all.filter(e => e.localName === 'image').length;
        const bytes = new Blob([text]).size;
        clear(res).append(
          panel(stats([['Width', svg.getAttribute('width') || 'not set'], ['Height', svg.getAttribute('height') || 'not set'], ['viewBox', svg.getAttribute('viewBox') || 'missing'], ['Elements', all.length], ['Size', fmtBytes(bytes)], ['Aspect ratio', s.w && s.h ? (() => { const g = gcd(Math.round(s.w), Math.round(s.h)) || 1; return `${Math.round(s.w) / g}:${Math.round(s.h) / g}`; })() : '-']])),
          panel(h('b', {}, 'Safety report'), issues.length ? h('ul', {}, issues.map(i => h('li', {}, i))) : h('p', { class: 'note' }, 'No scripts, event handlers or external references found. This SVG looks safe to embed as an image.'),
            issues.length ? note('Scripts only run if the SVG is opened as a document or inlined; inside an <img> tag they are blocked. Remove them before inlining.') : ''),
          panel(table(['Element', 'Count'], Object.entries(tags).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v]))),
          panel(kv([['Namespaces', [...svg.attributes].filter(a => a.name.startsWith('xmlns')).map(a => a.name).join(', ') || 'none'], ['IDs', ids.length ? ids.slice(0, 30).join(', ') : 'none'], ['Embedded images', images], ['Fonts', fonts.join(' | ') || 'none'],
            ['Colours used', colors.length ? h('span', { style: { display: 'inline-flex', gap: '6px', flexWrap: 'wrap' } }, colors.map(c => h('span', { class: 'mono', style: { background: c, color: textOn(c), padding: '2px 8px', borderRadius: '4px' } }, c))) : 'none']])));
        clear(prev).append(h('img', { src: svgUrl(text), alt: 'SVG preview', style: { background: '#fff', maxHeight: '260px' } }));
      } catch (e) { clear(res).append(h('p', { class: 'error' }, e.message)); clear(prev); }
    };
    const ta = svgInput(root, SAMPLE_SVG, inspect);
    root.append(prev, res); inspect();
  },

  'spacing-calculator'(root) {
    const basePx = num(16, { min: 1 }), px = num(24), rem = num(1.5), unit = num(4, { min: 1 }), pre = input({ value: 'space' });
    const conv = h('div'); const o = out();
    const MULT = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 32];
    let last = 'px';
    const run = () => {
      const b = N(basePx.value, 16) || 16, u = N(unit.value, 4);
      const pv = last === 'px' ? N(px.value) : N(rem.value) * b;
      if (last === 'px') rem.value = r2(pv / b); else px.value = r2(pv);
      clear(conv).append(stats([['Pixels', r2(pv) + 'px'], ['Rem', r2(pv / b) + 'rem'], ['Em (same context)', r2(pv / b) + 'em'], ['Points', r2(pv * 0.75) + 'pt']]));
      const nm = (pre.value || 'space').replace(/[^a-z0-9-_]/gi, '-');
      o.textContent = ':root {\n' + MULT.map(m => `  --${nm}-${String(m).replace('.', '-')}: ${r2(m * u / b)}rem; /* ${r2(m * u)}px */`).join('\n') + '\n}';
    };
    px.addEventListener('input', () => { last = 'px'; run(); }); rem.addEventListener('input', () => { last = 'rem'; run(); });
    [basePx, unit, pre].forEach(c => c.addEventListener('input', run));
    root.append(panel(row(field('Root font size (px)', basePx), field('Pixels', px), field('Rem', rem)), h('div', { style: { marginTop: '12px' } }, conv)),
      panel(row(field('Spacing unit (px)', unit, 'Scale steps are multiples of this'), field('Variable prefix', pre)), o, actions(copyBtn(() => o.textContent, 'Copy tokens'))));
    run();
  },

  'text-shadow-generator'(root) {
    let t;
    const text = input({ value: 'Shadow' }), col = color('#111827'), bg = color('#f8fafc'), size = num(72, { min: 8, max: 300 });
    const ed = layers([['x', 'X', 'num'], ['y', 'Y', 'num'], ['b', 'Blur', 'num', { min: 0 }], ['c', 'Colour', 'color'], ['a', 'Opacity', 'num', { min: 0, max: 1, step: 0.05 }]],
      [{ x: 3, y: 3, b: 6, c: '#000000', a: 0.35 }], () => t && t.run(), { addLabel: '+ Add shadow layer' });
    const long = (n, c) => Array.from({ length: n }, (_, i) => ({ x: i + 1, y: i + 1, b: 0, c, a: 1 }));
    const PRE = {
      Soft: [{ x: 2, y: 4, b: 8, c: '#000000', a: 0.3 }],
      '3D long': long(8, '#6b7280'),
      'Neo-brutal': [{ x: 4, y: 4, b: 0, c: '#000000', a: 1 }],
      Glow: [{ x: 0, y: 0, b: 12, c: '#38bdf8', a: 1 }, { x: 0, y: 0, b: 32, c: '#38bdf8', a: 0.8 }],
      Retro: [{ x: 3, y: 3, b: 0, c: '#ec4899', a: 1 }, { x: 6, y: 6, b: 0, c: '#3b82f6', a: 1 }],
    };
    const pre = select(['Presets…', ...Object.keys(PRE)], 'Presets…', () => { if (PRE[pre.value]) { ed.set(PRE[pre.value]); if (pre.value === 'Glow') { col.value = '#e0f2fe'; bg.value = '#0f172a'; } t.run(); } });
    t = cssTool(root, {
      controls: [['text', 'Preview text', text], ['col', 'Text colour', col], ['bg', 'Background', bg], ['size', 'Font size (px)', size], ['pre', 'Preset', pre]],
      extra: [h('div', { style: { marginTop: '14px' } }, ed.el)], boxStyle: { width: 'auto', height: 'auto', fontWeight: 800, lineHeight: 1.1 },
      build(v) {
        const sh = ed.get().map(l => `${l.x}px ${l.y}px ${l.b}px ${rgba(l.c, l.a)}`).join(', ');
        return { stage: { background: v.bg }, rules: { '': [`color: ${v.col}`, `font-size: ${N(v.size, 72)}px`, 'font-weight: 800', `text-shadow: ${sh}`] } };
      },
    });
    // keep the preview text in sync (cssTool's box holds plain text)
    const box = root.querySelector('[class^="dz-live-"]'); const syncText = () => { box.textContent = text.value || 'Shadow'; };
    text.addEventListener('input', syncText); syncText();
  },

  'glassmorphism-generator'(root) {
    cssTool(root, {
      controls: [['blur', 'Blur (px)', range(0, 40, 14, 1)], ['alpha', 'Transparency (%)', range(0, 100, 22, 1)], ['sat', 'Saturation (%)', range(100, 250, 160, 5)], ['border', 'Border opacity (%)', range(0, 100, 35, 1)], ['r', 'Radius (px)', range(0, 60, 20, 1)], ['tint', 'Glass tint', color('#ffffff')]],
      boxStyle: { width: '260px', height: '170px', color: '#fff', fontWeight: 600 }, boxText: 'Frosted glass',
      stageStyle: { minHeight: '300px', background: 'radial-gradient(circle at 20% 25%, #f472b6 0 90px, transparent 91px), radial-gradient(circle at 80% 70%, #22d3ee 0 110px, transparent 111px), linear-gradient(135deg, #6d28d9, #1d4ed8)' },
      build(v) {
        const bl = `blur(${v.blur}px) saturate(${v.sat}%)`;
        return { rules: { '': [`background: ${rgba(v.tint, v.alpha / 100)}`, `backdrop-filter: ${bl}`, `-webkit-backdrop-filter: ${bl}`, `border-radius: ${v.r}px`, `border: 1px solid ${rgba('#ffffff', v.border / 100)}`, 'box-shadow: 0 8px 32px rgba(0, 0, 0, 0.2)'] } };
      },
    });
  },

  'neumorphism-generator'(root) {
    cssTool(root, {
      controls: [['bg', 'Surface colour', color('#e0e5ec')], ['shape', 'Shape', select([['flat', 'Flat'], ['concave', 'Concave'], ['convex', 'Convex'], ['pressed', 'Pressed']], 'flat')], ['size', 'Size (px)', range(80, 260, 170, 1)], ['r', 'Radius (px)', range(0, 130, 36, 1)], ['dist', 'Distance (px)', range(2, 40, 12, 1)], ['blur', 'Blur (px)', range(0, 80, 24, 1)], ['int', 'Intensity (%)', range(5, 35, 14, 1)]],
      build(v) {
        const hi = shift(v.bg, +v.int * 0.9), lo = shift(v.bg, -v.int);
        const d = N(v.dist), bl = N(v.blur), ins = v.shape === 'pressed' ? 'inset ' : '';
        const bgDecl = v.shape === 'concave' ? `linear-gradient(145deg, ${shift(v.bg, -v.int * 0.35)}, ${shift(v.bg, +v.int * 0.35)})` : v.shape === 'convex' ? `linear-gradient(145deg, ${shift(v.bg, +v.int * 0.35)}, ${shift(v.bg, -v.int * 0.35)})` : v.bg;
        return { stage: { background: v.bg }, rules: { '': [`width: ${v.size}px`, `height: ${v.size}px`, `border-radius: ${v.r}px`, `background: ${bgDecl}`, `box-shadow: ${ins}${d}px ${d}px ${bl}px ${lo}, ${ins}-${d}px -${d}px ${bl}px ${hi}`] } };
      },
    });
  },

  'neo-brutalism-generator'(root) {
    cssTool(root, {
      controls: [['bg', 'Fill', color('#fde047')], ['bc', 'Border / shadow colour', color('#111111')], ['bw', 'Border width (px)', range(1, 10, 3, 1)], ['off', 'Shadow offset (px)', range(0, 20, 6, 1)], ['r', 'Radius (px)', range(0, 40, 0, 1)], ['fs', 'Font size (px)', range(12, 36, 18, 1)]],
      boxStyle: { width: '220px', height: 'auto', cursor: 'pointer', transition: 'transform .1s, box-shadow .1s' }, boxText: 'Hover and press me',
      build(v) {
        const o = N(v.off), half = Math.round(o / 2);
        return { rules: { '': [`padding: 16px 24px`, `background: ${v.bg}`, `color: ${v.bc}`, `border: ${v.bw}px solid ${v.bc}`, `border-radius: ${v.r}px`, `box-shadow: ${o}px ${o}px 0 ${v.bc}`, `font-size: ${v.fs}px`, 'font-weight: 800', 'cursor: pointer', 'transition: transform 0.1s, box-shadow 0.1s'],
          ':hover': [`transform: translate(${half}px, ${half}px)`, `box-shadow: ${o - half}px ${o - half}px 0 ${v.bc}`], ':active': [`transform: translate(${o}px, ${o}px)`, 'box-shadow: 0 0 0 ' + v.bc] } };
      },
    });
  },

  'css-button-generator'(root) {
    cssTool(root, {
      controls: [['style', 'Style', select([['solid', 'Solid'], ['outline', 'Outline'], ['soft', 'Soft'], ['neo', 'Neo-brutal']], 'solid')], ['c', 'Colour', color('#2563eb')], ['r', 'Radius (px)', range(0, 40, 10, 1)], ['px', 'Padding X (px)', range(8, 60, 24, 1)], ['py', 'Padding Y (px)', range(4, 30, 12, 1)], ['fs', 'Font size (px)', range(11, 28, 16, 1)], ['fw', 'Weight', select([['400', 'Regular'], ['500', 'Medium'], ['600', 'Semibold'], ['700', 'Bold']], '600')]],
      boxStyle: { width: 'auto', height: 'auto' }, boxText: 'Click me',
      build(v) {
        const c = v.c, dark = shift(c, -10), base = [`padding: ${v.py}px ${v.px}px`, `border-radius: ${v.r}px`, `font-size: ${v.fs}px`, `font-weight: ${v.fw}`, 'cursor: pointer', 'transition: all 0.15s ease'];
        let rules;
        if (v.style === 'solid') rules = { '': [`background: ${c}`, `color: ${textOn(c)}`, 'border: 2px solid transparent', ...base], ':hover': [`background: ${dark}`, 'transform: translateY(-1px)', `box-shadow: 0 6px 14px ${rgba(c, 0.35)}`], ':active': ['transform: translateY(0)', 'box-shadow: none'] };
        else if (v.style === 'outline') rules = { '': ['background: transparent', `color: ${c}`, `border: 2px solid ${c}`, ...base], ':hover': [`background: ${c}`, `color: ${textOn(c)}`], ':active': [`background: ${dark}`] };
        else if (v.style === 'soft') rules = { '': [`background: ${rgba(c, 0.14)}`, `color: ${shift(c, -12)}`, 'border: 2px solid transparent', ...base], ':hover': [`background: ${rgba(c, 0.26)}`], ':active': [`background: ${rgba(c, 0.36)}`] };
        else rules = { '': [`background: ${c}`, `color: ${textOn(c)}`, 'border: 3px solid #111111', 'box-shadow: 4px 4px 0 #111111', ...base], ':hover': ['transform: translate(2px, 2px)', 'box-shadow: 2px 2px 0 #111111'], ':active': ['transform: translate(4px, 4px)', 'box-shadow: 0 0 0 #111111'] };
        return { rules, stage: { background: 'var(--surface-2)' } };
      },
    });
  },

  'css-blob-generator'(root) {
    const letters = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
    const rs = letters.map(() => range(20, 80, 50, 1));
    const c1 = color('#6366f1'), c2 = color('#ec4899'), grad = checkbox('Gradient fill', true), size = range(120, 320, 240, 1);
    const rand = button('Randomise', () => { rs.forEach(r => r.value = 30 + Math.floor(Math.random() * 41)); t.run(); }, 'primary');
    const t = cssTool(root, {
      controls: [['size', 'Size (px)', size], ['c1', 'Colour', c1], ['c2', 'Second colour', c2], ['grad', '', grad], ...letters.map((l, i) => [l, `Radius ${i < 4 ? 'horizontal' : 'vertical'} ${(i % 4) + 1}`, rs[i]])],
      extra: [h('div', { style: { marginTop: '12px' } }, rand)],
      build(v) {
        const [a, b, c, d, e, f, g, hh] = letters.map(l => N(v[l]));
        return { rules: { '': [`width: ${v.size}px`, `height: ${v.size}px`, `background: ${v.grad ? `linear-gradient(135deg, ${v.c1}, ${v.c2})` : v.c1}`, `border-radius: ${a}% ${100 - a}% ${c}% ${100 - c}% / ${e}% ${f}% ${100 - f}% ${100 - e}%`] } };
      },
    });
    rand.click();
  },

  'css-noise-generator'(root) {
    cssTool(root, {
      controls: [['bg', 'Background colour', color('#1e293b')], ['freq', 'Frequency', range(0.1, 2, 0.8, 0.05)], ['oct', 'Octaves', range(1, 6, 3, 1)], ['op', 'Grain opacity', range(0.05, 1, 0.35, 0.05)], ['tile', 'Tile size (px)', range(60, 400, 200, 10)], ['gray', '', checkbox('Monochrome grain', true)]],
      boxStyle: { width: '100%', maxWidth: '420px', height: '240px', borderRadius: '10px' },
      build(v) {
        const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${v.tile}' height='${v.tile}'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='${v.freq}' numOctaves='${v.oct}' stitchTiles='stitch'/>${v.gray ? "<feColorMatrix type='saturate' values='0'/>" : ''}</filter><rect width='100%' height='100%' filter='url(#n)' opacity='${v.op}'/></svg>`;
        return { rules: { '': [`background-color: ${v.bg}`, `background-image: url("data:image/svg+xml,${encodeURIComponent(svg)}")`] } };
      },
    });
  },

  'responsive-font-calculator'(root) {
    const o = out(); const prev = h('div', { style: { fontWeight: 700, padding: '10px 0' } }, 'Fluid headline');
    calc(root, {
      fields: [{ id: 'min', label: 'Min font size (px)', value: 16 }, { id: 'max', label: 'Max font size (px)', value: 40 }, { id: 'vmin', label: 'Min viewport (px)', value: 360 }, { id: 'vmax', label: 'Max viewport (px)', value: 1280 }, { id: 'root', label: 'Root font size (px)', value: 16 }],
      layout: 'kv',
      compute(v) {
        if (!(v.vmax > v.vmin)) throw new Error('Max viewport must be larger than min viewport');
        if (!(v.root > 0)) throw new Error('Root font size must be positive');
        const slope = (v.max - v.min) / (v.vmax - v.vmin), inter = v.min - slope * v.vmin;
        const f = (x) => +(x / v.root).toFixed(4), lo = Math.min(v.min, v.max), hi = Math.max(v.min, v.max);
        const css = `font-size: clamp(${f(lo)}rem, ${f(inter)}rem + ${+(slope * 100).toFixed(4)}vw, ${f(hi)}rem);`;
        o.textContent = css; prev.style.cssText = 'font-weight:700;padding:10px 0;' + css;
        const at = (w) => r2(clamp(inter + slope * w, lo, hi));
        return h('div', {}, o, actions(copyBtn(() => o.textContent, 'Copy CSS')), kv([['Slope', r2(slope * 100) + 'vw'], ['Intercept', r2(inter) + 'px'], ['At 375px wide', at(375) + 'px'], ['At 768px wide', at(768) + 'px'], ['At 1440px wide', at(1440) + 'px']]), note('Live preview (resize the window to watch it scale):'), prev);
      },
    });
  },

  'aspect-ratio'(root) {
    calc(root, {
      fields: [{ id: 'w', label: 'Width', value: 1920 }, { id: 'h', label: 'Height', value: 1080 }, { id: 'tw', label: 'New width (optional)', value: 1280 }, { id: 'th', label: 'New height (optional)', value: 0 }],
      layout: 'kv',
      compute(v) {
        if (!(v.w > 0 && v.h > 0)) throw new Error('Enter a width and height greater than 0');
        const W = Math.round(v.w), H = Math.round(v.h), g = gcd(W, H) || 1;
        const rows = [['Aspect ratio', `${W / g}:${H / g}`], ['Decimal', r2(v.w / v.h)], ['CSS', `aspect-ratio: ${W / g} / ${H / g};`], ['Orientation', v.w > v.h ? 'Landscape' : v.w < v.h ? 'Portrait' : 'Square']];
        if (v.tw > 0) rows.push([`Height at width ${fmt(v.tw)}`, fmt(v.tw * v.h / v.w)]);
        if (v.th > 0) rows.push([`Width at height ${fmt(v.th)}`, fmt(v.th * v.w / v.h)]);
        rows.push(['Padding-top hack', r2(v.h / v.w * 100) + '%']);
        return kv(rows);
      },
    });
  },

  'dpi-calculator'(root) {
    calc(root, {
      fields: [{ id: 'wpx', label: 'Image width (px)', value: 3000 }, { id: 'hpx', label: 'Image height (px)', value: 2000 }, { id: 'dpi', label: 'Print DPI', value: 300 }, { id: 'win', label: 'Print width (in)', value: 8 }, { id: 'hin', label: 'Print height (in)', value: 10 }],
      layout: 'kv',
      compute(v) {
        if (!(v.dpi > 0)) throw new Error('DPI must be greater than 0');
        const rows = [];
        if (v.wpx > 0 && v.hpx > 0) rows.push(['Print size at ' + v.dpi + ' DPI', `${r2(v.wpx / v.dpi)} × ${r2(v.hpx / v.dpi)} in  (${r2(v.wpx / v.dpi * 2.54)} × ${r2(v.hpx / v.dpi * 2.54)} cm)`], ['Megapixels', r2(v.wpx * v.hpx / 1e6) + ' MP']);
        if (v.win > 0 && v.hin > 0) {
          rows.push([`Pixels needed for ${v.win} × ${v.hin} in`, `${Math.round(v.win * v.dpi)} × ${Math.round(v.hin * v.dpi)} px`]);
          if (v.wpx > 0 && v.hpx > 0) { const eff = Math.min(v.wpx / v.win, v.hpx / v.hin); rows.push(['Effective DPI at that print size', Math.round(eff) + (eff >= 300 ? ' (excellent)' : eff >= 200 ? ' (good)' : eff >= 150 ? ' (acceptable)' : ' (low, may look soft)')]); }
        }
        [['A6', 4.13, 5.83], ['A5', 5.83, 8.27], ['A4', 8.27, 11.69], ['A3', 11.69, 16.54], ['Letter', 8.5, 11], ['4 × 6 in', 4, 6], ['5 × 7 in', 5, 7]].forEach(([n, a, b]) => rows.push([`${n} needs`, `${Math.round(a * v.dpi)} × ${Math.round(b * v.dpi)} px`]));
        return kv(rows);
      },
    });
  },
};
