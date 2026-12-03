// Social tools: platform image makers (one shared canvas engine), resizer, profile picture, and text formatters.
import { h, panel, row, cols, field, num, input, textarea, select, checkbox, range, color, button, copyBtn, actions, note, errorBox, clear, textTool, opt, stats, table, fileDrop, download, copy, canvasToBlob, loadImage, baseName, fmt } from '../ui.js';

const N = (x, d = 0) => { const n = parseFloat(x); return isFinite(n) ? n : d; };
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/* ---------------- shared: presets, guides, text measuring ---------------- */
const PRESETS = {
  'instagram-post': { label: 'Instagram post', w: 1080, h: 1080, align: 'center', valign: 'middle', title: 'Your headline here', sub: 'Add a supporting line' },
  'instagram-story': { label: 'Instagram story', w: 1080, h: 1920, align: 'center', valign: 'middle', title: 'Your headline here', sub: 'Swipe up or add a short line' },
  'x-post': { label: 'X post image', w: 1600, h: 900, align: 'left', valign: 'middle', title: 'Your headline here', sub: 'Add a supporting line' },
  'x-header': { label: 'X header', w: 1500, h: 500, align: 'right', valign: 'middle', title: 'Your name or tagline', sub: '' },
  'linkedin-post': { label: 'LinkedIn post', w: 1200, h: 627, align: 'left', valign: 'middle', title: 'Your headline here', sub: 'Add a supporting line' },
  'linkedin-banner': { label: 'LinkedIn banner', w: 1584, h: 396, align: 'right', valign: 'middle', title: 'What you do, in one line', sub: '' },
  'youtube-thumbnail': { label: 'YouTube thumbnail', w: 1280, h: 720, align: 'left', valign: 'middle', title: 'BIG BOLD TITLE', sub: '', thumb: true },
  'youtube-banner': { label: 'YouTube banner', w: 2560, h: 1440, align: 'center', valign: 'middle', title: 'Your channel name', sub: 'New videos every week' },
};
const EXTRA_SIZES = {
  'instagram-portrait': { label: 'Instagram portrait 4:5', w: 1080, h: 1350 },
  'facebook-cover': { label: 'Facebook cover', w: 1640, h: 624 },
  'facebook-post': { label: 'Facebook post', w: 1200, h: 630 },
  'pinterest-pin': { label: 'Pinterest pin', w: 1000, h: 1500 },
  'tiktok-cover': { label: 'TikTok cover', w: 1080, h: 1920 },
  'whatsapp-status': { label: 'WhatsApp status', w: 1080, h: 1920 },
};

/** Draw safe-area guides on top of the canvas (approximate platform UI overlays). */
function drawGuides(ctx, key, W, H) {
  const u = Math.max(W, H) / 1000; const RED = '#ff3b5c';
  ctx.save(); ctx.lineWidth = Math.max(2, 2.5 * u); ctx.setLineDash([12 * u, 8 * u]); ctx.strokeStyle = RED; ctx.fillStyle = 'rgba(255,59,92,.18)';
  ctx.font = `600 ${Math.max(13, 17 * u)}px sans-serif`; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
  const label = (s, x, y) => { ctx.save(); ctx.setLineDash([]); ctx.fillStyle = RED; ctx.fillText(s, x, y); ctx.restore(); };
  const rect = (x, y, w, hh, s) => { ctx.strokeRect(x, y, w, hh); if (s) label(s, x + 8 * u, y + 8 * u); };
  const shade = (x, y, w, hh, s) => { ctx.fillRect(x, y, w, hh); if (s) label(s, x + 8 * u, y + 8 * u); };
  const circle = (cx, cy, r, s) => { ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); if (s) label(s, cx + r + 10 * u, cy - r * 0.6); };
  const inset = (p, s) => rect(W * p, H * p, W * (1 - 2 * p), H * (1 - 2 * p), s);
  switch (key) {
    case 'instagram-story': shade(0, 0, W, 250, 'Profile and account UI'); shade(0, H - 340, W, 340, 'Reply bar and buttons'); rect(60, 250, W - 120, H - 590, 'Safe area'); break;
    case 'instagram-post': inset(0.05, 'Safe margin'); rect(W * 0.125, 0, W * 0.75, H, 'Profile grid crop (3:4)'); break;
    case 'x-post': inset(0.05, 'Safe margin'); break;
    case 'x-header': circle(W * 0.14, H, H * 0.34, 'Avatar overlap (approx.)'); rect(W * 0.3, H * 0.08, W * 0.66, H * 0.6, 'Text-safe area on mobile and desktop'); break;
    case 'linkedin-post': inset(0.05, 'Safe margin'); break;
    case 'linkedin-banner': circle(W * 0.12, H, H * 0.36, 'Avatar overlap (approx.)'); rect(W * 0.3, H * 0.1, W * 0.66, H * 0.65, 'Text-safe area'); break;
    case 'youtube-thumbnail': inset(0.03, 'Safe margin'); shade(W - 190, H - 62, 180, 52, 'Duration'); break;
    case 'youtube-banner': { const sw = 1546, sh = 423; ctx.setLineDash([]); rect((W - sw) / 2, (H - sh) / 2, sw, sh, 'Safe area on all devices (1546 × 423)'); ctx.setLineDash([12 * u, 8 * u]); ctx.strokeStyle = 'rgba(255,59,92,.6)'; rect(0, (H - sh) / 2, W, sh, 'Desktop (2560 × 423)'); ctx.strokeStyle = 'rgba(255,59,92,.35)'; rect(W * 0.12, H * 0.1, W * 0.76, H * 0.8, 'Tablet'); break; }
    default: inset(0.05, 'Safe margin');
  }
  ctx.restore();
}
const segs = (s) => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)].map(x => x.segment) : Array.from(s);
const glen = (s) => segs(s).length;
const URL_RE = /https?:\/\/[^\s]+/g;
function xLen(t) { // X weighting: URLs count 23, most CJK/emoji count 2
  let n = 0; t = t.replace(URL_RE, () => { n += 23; return ''; });
  for (const ch of segs(t)) { const cp = ch.codePointAt(0); n += (cp <= 4351 || (cp >= 8192 && cp <= 8205) || (cp >= 8208 && cp <= 8223) || (cp >= 8242 && cp <= 8247)) && ch.length === String.fromCodePoint(cp).length ? 1 : 2; }
  return n;
}
function wrapText(ctx, text, maxW) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (ctx.measureText(w).width > maxW && w.length > 1) { let k = w.length; while (k > 1 && ctx.measureText(w.slice(0, k)).width > maxW) k--; if (line) { lines.push(line); line = ''; } lines.push(w.slice(0, k)); w = w.slice(k); }
      const t = line ? line + ' ' + w : w;
      if (ctx.measureText(t).width <= maxW) line = t; else { lines.push(line); line = w; }
    }
    lines.push(line);
  }
  return lines;
}
function coverRect(iw, ih, W, H, zoom = 1, px = 50, py = 50) {
  const s = Math.max(W / iw, H / ih) * zoom, dw = iw * s, dh = ih * s;
  return [(W - dw) * px / 100, (H - dh) * py / 100, dw, dh];
}
function roundedPath(ctx, x, y, w, hh, r) {
  r = Math.min(r, w / 2, hh / 2); ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + hh, r); ctx.arcTo(x + w, y + hh, x, y + hh, r); ctx.arcTo(x, y + hh, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const FONTS = [['Inter, system-ui, -apple-system, "Segoe UI", sans-serif', 'Sans'], ['Georgia, "Times New Roman", serif', 'Serif'], ['Impact, "Arial Black", sans-serif', 'Impact / heavy'], ['ui-monospace, Menlo, Consolas, monospace', 'Monospace'], ['"Trebuchet MS", "Segoe UI", sans-serif', 'Humanist']];
const exportSel = () => select([['png', 'PNG'], ['jpg', 'JPG']], 'png');
const saveCanvas = async (cv, fmtSel, name) => { const t = fmtSel.value; download(await canvasToBlob(cv, t === 'jpg' ? 'image/jpeg' : 'image/png', 0.95), name + '.' + t); };

/* ---------------- shared: image maker engine ---------------- */
function makerTool(root, startKey, allowPick) {
  let key = startKey, bgImg = null;
  const P0 = () => PRESETS[key];
  const defaultSize = () => { const p = P0(); return Math.round(Math.sqrt(p.w * p.h) * (p.thumb ? 0.16 : 0.085)); };
  const picker = allowPick ? select(Object.entries(PRESETS).map(([k, p]) => [k, `${p.label} (${p.w}×${p.h})`]), key) : null;
  const bgType = select([['gradient', 'Gradient'], ['solid', 'Solid colour'], ['image', 'Photo']], 'gradient');
  const c1 = color('#4f46e5'), c2 = color('#ec4899'), angle = range(0, 360, 135, 1);
  const imgIn = h('input', { type: 'file', accept: 'image/*' });
  const dim = range(0, 85, 30, 1), zoom = range(100, 300, 100, 1), px = range(0, 100, 50, 1), py = range(0, 100, 50, 1);
  const title = textarea({ rows: 2, value: P0().title, placeholder: 'Headline' }), sub = input({ value: P0().sub, placeholder: 'Subtitle (optional)' });
  const font = select(FONTS, FONTS[P0().thumb ? 2 : 0][0]);
  const size = range(16, 400, defaultSize(), 1);
  const weight = select([['500', 'Medium'], ['700', 'Bold'], ['800', 'Extra bold'], ['900', 'Black']], P0().thumb ? '900' : '800');
  const align = select([['left', 'Left'], ['center', 'Centre'], ['right', 'Right']], P0().align), valign = select([['top', 'Top'], ['middle', 'Middle'], ['bottom', 'Bottom']], P0().valign);
  const tcol = color('#ffffff'), upper = checkbox('UPPERCASE', !!P0().thumb), shadow = checkbox('Text shadow', true);
  const ocol = color('#000000'), ow = range(0, 30, P0().thumb ? 10 : 0, 1);
  const guides = checkbox('Show safe-area guide', false);
  const fmtSel = exportSel(); const info = h('span', { class: 'note' }); const err = errorBox();
  const cv = h('canvas'); const prev = h('div', { class: 'preview' }, cv);

  const draw = (withGuides = guides.checked) => {
    err.textContent = '';
    const p = P0(), W = p.w, H = p.h; cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, W, H);
    // background
    if (bgType.value === 'solid') { ctx.fillStyle = c1.value; ctx.fillRect(0, 0, W, H); }
    else if (bgType.value === 'gradient') {
      const a = angle.value * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), len = Math.abs(W * dx) + Math.abs(H * dy);
      const g = ctx.createLinearGradient(W / 2 - dx * len / 2, H / 2 - dy * len / 2, W / 2 + dx * len / 2, H / 2 + dy * len / 2);
      g.addColorStop(0, c1.value); g.addColorStop(1, c2.value); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    } else {
      ctx.fillStyle = c1.value; ctx.fillRect(0, 0, W, H);
      if (bgImg) { const [x, y, w, hh] = coverRect(bgImg.naturalWidth, bgImg.naturalHeight, W, H, zoom.value / 100, px.value, py.value); ctx.drawImage(bgImg, x, y, w, hh); }
      if (dim.value > 0) { ctx.fillStyle = `rgba(0,0,0,${dim.value / 100})`; ctx.fillRect(0, 0, W, H); }
    }
    // text
    const sz = N(size.value, 60), margin = Math.round(Math.min(W, H) * 0.08), maxW = W - margin * 2;
    const tt = upper.checked ? title.value.toUpperCase() : title.value, st = upper.checked ? sub.value.toUpperCase() : sub.value;
    ctx.textBaseline = 'top'; ctx.textAlign = align.value;
    ctx.font = `${weight.value} ${sz}px ${font.value}`;
    const tl = tt.trim() ? wrapText(ctx, tt, maxW) : [];
    const ssz = Math.round(sz * 0.42); ctx.font = `500 ${ssz}px ${font.value}`;
    const sl = st.trim() ? wrapText(ctx, st, maxW) : [];
    const tH = sz * 1.1, sH = ssz * 1.3, gap = tl.length && sl.length ? sz * 0.25 : 0, block = tl.length * tH + gap + sl.length * sH;
    let y = valign.value === 'top' ? margin : valign.value === 'middle' ? (H - block) / 2 : H - margin - block;
    const x = align.value === 'left' ? margin : align.value === 'center' ? W / 2 : W - margin;
    if (shadow.checked) { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = sz * 0.12; ctx.shadowOffsetY = sz * 0.04; }
    ctx.fillStyle = tcol.value; ctx.lineJoin = 'round'; ctx.strokeStyle = ocol.value;
    ctx.font = `${weight.value} ${sz}px ${font.value}`;
    for (const l of tl) { if (N(ow.value) > 0) { ctx.lineWidth = N(ow.value) * 2; ctx.strokeText(l, x, y); } ctx.fillText(l, x, y); y += tH; }
    y += gap; ctx.font = `500 ${ssz}px ${font.value}`; ctx.globalAlpha = 0.92;
    for (const l of sl) { ctx.fillText(l, x, y); y += sH; }
    ctx.globalAlpha = 1; ctx.shadowColor = 'transparent';
    if (withGuides) drawGuides(ctx, key, W, H);
    info.textContent = `${W} × ${H}px`;
  };
  const all = [picker, bgType, c1, c2, angle, dim, zoom, px, py, title, sub, font, size, weight, align, valign, tcol, upper, shadow, ocol, ow, guides].filter(Boolean);
  all.forEach(c => { c.addEventListener('input', () => draw()); c.addEventListener('change', () => draw()); });
  imgIn.addEventListener('change', async () => { const f = imgIn.files[0]; if (!f) return; try { bgImg = await loadImage(f); bgType.value = 'image'; draw(); } catch (e) { err.textContent = e.message; } });
  if (picker) picker.addEventListener('change', () => {
    key = picker.value; const p = P0(); size.value = defaultSize(); align.value = p.align; valign.value = p.valign; title.value = p.title; sub.value = p.sub; upper.checked = !!p.thumb; ow.value = p.thumb ? 10 : 0; weight.value = p.thumb ? '900' : '800'; font.value = FONTS[p.thumb ? 2 : 0][0]; draw();
  });
  const dl = button('Download', async () => { try { draw(false); await saveCanvas(cv, fmtSel, `${key}-${PRESETS[key].w}x${PRESETS[key].h}`); } catch (e) { err.textContent = e.message; } finally { draw(); } }, 'primary');
  root.append(
    panel(row(picker ? field('Platform', picker) : '', field('Background', bgType), field('Colour', c1), field('Second colour', c2), field('Angle', angle)),
      h('div', { style: { marginTop: '12px' } }, row(field('Background photo', imgIn), field('Darken photo (%)', dim), field('Photo zoom (%)', zoom), field('Photo X', px), field('Photo Y', py)))),
    panel(row(field('Headline', title), field('Subtitle', sub)),
      h('div', { style: { marginTop: '12px' } }, row(field('Font', font), field('Headline size (px)', size), field('Weight', weight), field('Align', align), field('Vertical', valign), field('Text colour', tcol))),
      h('div', { style: { marginTop: '12px' } }, row(upper, shadow, field('Outline width', ow), field('Outline colour', ocol), guides))),
    err, actions(dl, fmtSel, info), prev, note('Guides are approximate platform UI overlays; they are never included in the downloaded image.'));
  draw();
}

/* ---------------- image resizer ---------------- */
function resizerTool(root) {
  const sizes = { ...Object.fromEntries(Object.entries(PRESETS).map(([k, p]) => [k, { label: p.label, w: p.w, h: p.h }])), ...EXTRA_SIZES };
  let img = null, name = 'image';
  const preset = select([...Object.entries(sizes).map(([k, p]) => [k, `${p.label} (${p.w}×${p.h})`]), ['custom', 'Custom size']], 'instagram-post');
  const cw = num(1200, { min: 16, max: 8000 }), chh = num(630, { min: 16, max: 8000 });
  const mode = select([['fill', 'Fill (crop to cover)'], ['fit', 'Fit (show whole image)']], 'fill');
  const fitBg = select([['blur', 'Blurred photo'], ['color', 'Solid colour'], ['transparent', 'Transparent']], 'blur'), bg = color('#ffffff');
  const zoom = range(100, 300, 100, 1), px = range(0, 100, 50, 1), py = range(0, 100, 50, 1);
  const guides = checkbox('Show safe-area guide', false), fmtSel = exportSel();
  const cv = h('canvas'); const prev = h('div', { class: 'preview hidden' }, cv); const info = h('span', { class: 'note' }); const err = errorBox();
  const dims = () => preset.value === 'custom' ? { w: clamp(Math.round(N(cw.value, 1200)), 16, 8000), h: clamp(Math.round(N(chh.value, 630)), 16, 8000) } : sizes[preset.value];
  const draw = (withGuides = guides.checked) => {
    if (!img) return; err.textContent = '';
    const { w: W, h: H } = dims(); cv.width = W; cv.height = H; const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, W, H);
    const iw = img.naturalWidth, ih = img.naturalHeight;
    if (mode.value === 'fill') { const [x, y, w, hh] = coverRect(iw, ih, W, H, zoom.value / 100, px.value, py.value); ctx.drawImage(img, x, y, w, hh); }
    else {
      if (fitBg.value === 'color') { ctx.fillStyle = bg.value; ctx.fillRect(0, 0, W, H); }
      else if (fitBg.value === 'blur') { const [x, y, w, hh] = coverRect(iw, ih, W, H, 1.2); ctx.save(); ctx.filter = `blur(${Math.round(Math.max(W, H) / 40)}px)`; ctx.drawImage(img, x, y, w, hh); ctx.restore(); ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(0, 0, W, H); }
      const s = Math.min(W / iw, H / ih) * zoom.value / 100, dw = iw * s, dh = ih * s; ctx.drawImage(img, (W - dw) * px.value / 100, (H - dh) * py.value / 100, dw, dh);
    }
    if (withGuides) drawGuides(ctx, preset.value, W, H);
    info.textContent = `${W} × ${H}px from ${iw} × ${ih}px`;
  };
  const ctrls = [preset, cw, chh, mode, fitBg, bg, zoom, px, py, guides];
  ctrls.forEach(c => { c.addEventListener('input', () => { sync(); draw(); }); c.addEventListener('change', () => { sync(); draw(); }); });
  const customRow = h('div', { class: 'row hidden' }, field('Width (px)', cw), field('Height (px)', chh));
  const fitRow = h('div', { class: 'hidden' }, row(field('Fill the empty space with', fitBg), field('Colour', bg)));
  const sync = () => { customRow.classList.toggle('hidden', preset.value !== 'custom'); fitRow.classList.toggle('hidden', mode.value !== 'fit'); };
  const box = panel(row(field('Target size', preset), field('Mode', mode), field('Zoom (%)', zoom), field('Position X', px), field('Position Y', py), guides), h('div', { style: { marginTop: '10px' } }, customRow, fitRow));
  box.classList.add('hidden');
  root.append(fileDrop({ accept: 'image/*', label: 'Drop a photo here or click to browse', onFiles: async ([f]) => { try { img = await loadImage(f); name = baseName(f.name); box.classList.remove('hidden'); prev.classList.remove('hidden'); sync(); draw(); } catch (e) { err.textContent = e.message; } } }),
    box, err, h('div', { style: { margin: '8px 0' } }, actions(button('Download', async () => { try { draw(false); await saveCanvas(cv, fmtSel, `${name}-${dims().w}x${dims().h}`); } catch (e) { err.textContent = e.message; } finally { draw(); } }, 'primary'), fmtSel, info)), prev,
    note('Everything happens in your browser; the image is never uploaded.'));
}

/* ---------------- profile picture ---------------- */
function profileTool(root) {
  let img = null, name = 'avatar';
  const shape = select([['circle', 'Circle'], ['rounded', 'Rounded square'], ['square', 'Square']], 'circle');
  const sizeSel = select([['400', '400 px'], ['512', '512 px'], ['800', '800 px'], ['1080', '1080 px']], '800');
  const zoom = range(100, 400, 100, 1), ox = range(-100, 100, 0, 1), oy = range(-100, 100, 0, 1);
  const bg = color('#e2e8f0'), transp = checkbox('Transparent background', false), ring = range(0, 15, 0, 0.5), rc = color('#ffffff');
  const cv = h('canvas'); const prev = h('div', { class: 'preview hidden' }, cv); const err = errorBox();
  const draw = () => {
    if (!img) return; const S = +sizeSel.value; cv.width = cv.height = S; const ctx = cv.getContext('2d'); ctx.clearRect(0, 0, S, S);
    const rw = S * N(ring.value) / 100, rad = shape.value === 'circle' ? S / 2 : shape.value === 'rounded' ? S * 0.22 : 0;
    const path = (inset) => { if (shape.value === 'circle') { ctx.beginPath(); ctx.arc(S / 2, S / 2, S / 2 - inset, 0, Math.PI * 2); } else roundedPath(ctx, inset, inset, S - 2 * inset, S - 2 * inset, Math.max(0, rad - inset * 0.6)); };
    ctx.save();
    if (rw > 0) { path(0); ctx.fillStyle = rc.value; ctx.fill(); }
    path(rw); ctx.clip();
    const inner = S - 2 * rw;
    if (!transp.checked) { ctx.fillStyle = bg.value; ctx.fillRect(0, 0, S, S); }
    const s = Math.max(inner / img.naturalWidth, inner / img.naturalHeight) * zoom.value / 100, dw = img.naturalWidth * s, dh = img.naturalHeight * s;
    ctx.drawImage(img, rw + (inner - dw) / 2 + ox.value / 100 * inner / 2, rw + (inner - dh) / 2 + oy.value / 100 * inner / 2, dw, dh);
    ctx.restore();
  };
  [shape, sizeSel, zoom, ox, oy, bg, transp, ring, rc].forEach(c => { c.addEventListener('input', draw); c.addEventListener('change', draw); });
  const box = panel(row(field('Shape', shape), field('Size', sizeSel), field('Zoom (%)', zoom), field('Move left / right', ox), field('Move up / down', oy)), h('div', { style: { marginTop: '12px' } }, row(field('Background', bg), transp, field('Ring width (%)', ring), field('Ring colour', rc))));
  box.classList.add('hidden');
  root.append(fileDrop({ accept: 'image/*', label: 'Drop a photo here or click to browse', onFiles: async ([f]) => { try { img = await loadImage(f); name = baseName(f.name); box.classList.remove('hidden'); prev.classList.remove('hidden'); draw(); } catch (e) { err.textContent = e.message; } } }),
    box, err, actions(button('Download PNG', async () => { if (!img) return; download(await canvasToBlob(cv, 'image/png'), name + '-avatar.png'); }, 'primary')), prev,
    note('Exports a PNG. Circle and rounded shapes keep transparent corners.'));
}

/* ---------------- text tools ---------------- */
const INVIS = [['⠀', 'Braille blank U+2800 (Instagram)'], ['​', 'Zero-width space U+200B'], [' ', 'Non-breaking space U+00A0'], ['ㅤ', 'Hangul filler U+3164']];
const HASH_RE = /(^|[^\p{L}\p{N}_&])#([\p{L}\p{N}_]+)/gu;
function breaks(text, ch, { collapse, trim }) {
  const ls = text.replace(/\r\n?/g, '\n').split('\n').map(l => trim ? l.replace(/[ \t ⠀​]+$/g, '') : l);
  const out = []; let blanks = 0;
  for (const l of ls) {
    if (l.trim() === '' || l === ch) { blanks++; if (collapse && blanks > 1) continue; out.push(ch); }
    else { blanks = 0; out.push(l); }
  }
  while (out.length && out[0] === ch) out.shift(); while (out.length && out[out.length - 1] === ch) out.pop();
  return out.join('\n');
}
const PLATFORM_LIMITS = [
  ['X post (weighted)', 280, 'x'], ['Instagram caption', 2200], ['Instagram bio', 150], ['LinkedIn post', 3000], ['LinkedIn headline', 220], ['LinkedIn About', 2600], ['Facebook post', 63206],
  ['TikTok caption', 4000], ['TikTok bio', 80], ['YouTube title', 100], ['YouTube description', 5000], ['Threads post', 500], ['Bluesky post', 300], ['Mastodon post', 500], ['Pinterest description', 500],
  ['SEO title (approx.)', 60], ['Meta description', 160],
];
const GSM = new Set(Array.from('@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u001bÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà'));
const GSM_EXT = new Set(Array.from('^{}\\[~]|€'));
function smsInfo(t) {
  const chars = Array.from(t); let units = 0, gsm = true;
  for (const c of chars) { if (GSM.has(c)) units++; else if (GSM_EXT.has(c)) units += 2; else { gsm = false; break; } }
  if (!gsm) { const u = t.length; return { enc: 'UCS-2 (Unicode)', units: u, segs: u <= 70 ? (u ? 1 : 0) : Math.ceil(u / 67), per: 70 }; }
  return { enc: 'GSM-7', units, segs: units <= 160 ? (units ? 1 : 0) : Math.ceil(units / 153), per: 160 };
}

function threadTool(root) {
  const PL = [['280', 'X / Twitter (280)'], ['500', 'Threads (500)'], ['300', 'Bluesky (300)'], ['500', 'Mastodon (500 default)'], ['3000', 'LinkedIn post (3000)'], ['custom', 'Custom limit']];
  const plat = select(PL.map(([v, l], i) => [String(i), l]), '0'), limit = num(280, { min: 20, max: 100000 });
  const xMode = checkbox('Count like X (links = 23, emoji = 2)', true);
  const style = select([['slash', '1/5'], ['paren', '(1/5)'], ['dot', '1.'], ['none', 'No numbering']], 'slash'), pos = select([['end', 'At the end'], ['start', 'At the start']], 'end');
  const ta = textarea({ rows: 10, value: 'Threads are a great way to share longer ideas, but writing them by hand is tedious. Paste your full text here and this tool will split it into numbered posts that each fit inside the character limit.\n\nIt breaks only between words, never in the middle of one, and keeps your paragraph breaks where it can. The numbering is included when it counts the characters, so every post is guaranteed to fit.\n\nTweak the limit or numbering style above and the posts update instantly.', placeholder: 'Paste a long text…' });
  const res = h('div'); const err = errorBox(); let chunksAll = [];
  const deco = (t, i, n) => { if (style.value === 'none' || n < 2) return t; const tag = style.value === 'slash' ? `${i}/${n}` : style.value === 'paren' ? `(${i}/${n})` : `${i}.`; return pos.value === 'end' ? `${t} ${tag}` : `${tag} ${t}`; };
  const run = () => {
    err.textContent = ''; clear(res); chunksAll = [];
    try {
      const lim = clamp(Math.round(N(limit.value, 280)), 20, 100000), len = (plat.value === '0' && xMode.checked) ? xLen : glen;
      const text = ta.value.replace(/\r/g, '').trim(); if (!text) return;
      const toks = []; text.split(/\n\s*\n/).forEach((p, pi) => p.split(/\s+/).filter(Boolean).forEach((w, wi) => toks.push({ w, sep: toks.length === 0 ? '' : wi === 0 ? '\n\n' : ' ' })));
      const attempt = (total) => {
        const chunks = []; let cur = '';
        const room = () => lim - (len(deco('', chunks.length + 1, total)) );
        const push = () => { if (cur) chunks.push(cur.trim()); cur = ''; };
        for (const t of toks) {
          let w = t.w;
          for (;;) {
            const r = room(); if (r < 1) throw new Error('The limit is too small to fit the numbering. Raise the limit or turn numbering off.');
            const cand = cur ? cur + t.sep + w : w;
            if (len(cand) <= r) { cur = cand; break; }
            if (cur) { push(); continue; }
            // single word longer than a post: hard split by characters
            const g = segs(w); let k = g.length; while (k > 1 && len(g.slice(0, k).join('')) > r) k--;
            cur = g.slice(0, k).join(''); w = g.slice(k).join(''); push(); if (!w) break;
          }
        }
        push(); return chunks;
      };
      let total = 1, chunks = attempt(1);
      for (let i = 0; i < 6 && chunks.length !== total; i++) { total = chunks.length; chunks = attempt(total); }
      total = chunks.length; chunksAll = chunks.map((c, i) => deco(c, i + 1, total));
      res.append(stats([['Posts', total], ['Limit', lim], ['Longest post', Math.max(...chunksAll.map(len))]]),
        ...chunksAll.map((c, i) => h('div', { class: 'panel', style: { margin: '8px 0' } }, h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' } }, h('span', { class: 'note' }, `Post ${i + 1} of ${total} · ${len(c)} / ${lim}`), button('Copy', () => copy(c))), h('div', { style: { whiteSpace: 'pre-wrap', marginTop: '6px' } }, c))));
    } catch (e) { err.textContent = e.message || String(e); }
  };
  plat.addEventListener('change', () => { const m = PL[+plat.value][0]; if (m !== 'custom') limit.value = m; run(); });
  [limit, xMode, style, pos, ta].forEach(c => { c.addEventListener('input', run); c.addEventListener('change', run); });
  root.append(panel(row(field('Platform', plat), field('Max characters per post', limit), field('Numbering', style), field('Number position', pos), xMode), h('div', { style: { marginTop: '12px' } }, field('Long text', ta))), err,
    actions(button('Copy all (separated by blank lines)', () => copy(chunksAll.join('\n\n')), 'primary')), res);
  run();
}

export default {
  'social-image-maker'(root) { makerTool(root, 'instagram-post', true); },
  'instagram-post-image'(root) { makerTool(root, 'instagram-post', false); },
  'instagram-story-image'(root) { makerTool(root, 'instagram-story', false); },
  'x-post-image'(root) { makerTool(root, 'x-post', false); },
  'x-header-image'(root) { makerTool(root, 'x-header', false); },
  'linkedin-post-image'(root) { makerTool(root, 'linkedin-post', false); },
  'linkedin-banner-image'(root) { makerTool(root, 'linkedin-banner', false); },
  'youtube-thumbnail-image'(root) { makerTool(root, 'youtube-thumbnail', false); },
  'youtube-banner-image'(root) { makerTool(root, 'youtube-banner', false); },
  'social-image-resizer'(root) { resizerTool(root); },
  'profile-picture-maker'(root) { profileTool(root); },
  'thread-splitter'(root) { threadTool(root); },

  'social-character-counter'(root) {
    const ta = textarea({ rows: 8, value: 'Launching something new today! Check it out at https://example.com/launch #startup #buildinpublic', placeholder: 'Type or paste your post…' });
    const st = h('div'), tb = h('div'); const bar = (p, over) => h('div', { style: { height: '6px', background: 'var(--surface-2)', borderRadius: '3px', minWidth: '80px', width: '120px' } }, h('div', { style: { height: '6px', borderRadius: '3px', width: Math.min(100, p) + '%', background: over ? 'var(--danger, #dc2626)' : p > 90 ? '#d97706' : 'var(--accent)' } }));
    const run = () => {
      const t = ta.value, g = glen(t), words = (t.match(/\S+/g) || []).length, sms = smsInfo(t);
      clear(st).append(stats([['Characters', g], ['Without spaces', glen(t.replace(/\s/g, ''))], ['Words', words], ['Lines', t ? t.split('\n').length : 0], ['Hashtags', (t.match(HASH_RE) || []).length], ['Mentions', (t.match(/(^|\s)@[\w.]+/g) || []).length], ['Links', (t.match(URL_RE) || []).length], ['Reading time', words ? Math.max(1, Math.round(words / 200 * 60)) + ' s' : '-']]));
      const rows = PLATFORM_LIMITS.map(([name, lim, kind]) => { const n = kind === 'x' ? xLen(t) : g, left = lim - n; return [name, `${n} / ${lim}`, bar(n / lim * 100, left < 0), h('span', { style: { color: left < 0 ? 'var(--danger, #dc2626)' : '' } }, left < 0 ? `${-left} over` : `${left} left`)]; });
      rows.push(['SMS (' + sms.enc + ')', `${sms.units} units`, h('span', { class: 'note' }, `${sms.per} per message`), `${sms.segs} message${sms.segs === 1 ? '' : 's'}`]);
      clear(tb).append(table(['Platform', 'Count', '', 'Remaining'], rows));
    };
    ta.addEventListener('input', run);
    root.append(field('Your text', ta), panel(st), panel(tb), note('X counts links as 23 characters and most emoji and CJK characters as 2. Limits change over time, so check the platform if you are close.'));
    run();
  },

  'caption-formatter'(root) {
    textTool(root, {
      sample: 'Sunday reset.\n\nSlow morning, good coffee.   \n\n\n\nWhat is your weekend ritual?\n\n#coffee #SundayReset #coffee #slowliving',
      inputLabel: 'Caption', outputLabel: 'Instagram-ready caption',
      options: {
        ch: opt('Line-break character', select(INVIS, INVIS[0][0])), tags: opt('Hashtags', select([['keep', 'Leave where they are'], ['end', 'Move to the end (de-duplicated)'], ['dots', 'Move to the end after spacer dots']], 'end')),
        collapse: checkbox('Collapse extra blank lines', true), trim: checkbox('Trim trailing spaces', true),
      },
      fn(text, o) {
        let body = text.replace(/\r\n?/g, '\n'), tagBlock = '';
        if (o.tags !== 'keep') {
          const seen = new Map(); body = body.replace(HASH_RE, (m, pre, tag) => { const k = tag.toLowerCase(); if (!seen.has(k)) seen.set(k, tag); return pre; });
          body = body.split('\n').map(l => l.replace(/[ \t]{2,}/g, ' ').replace(/\s+$/, '')).join('\n');
          tagBlock = [...seen.values()].map(t => '#' + t).join(' ');
        }
        let out = breaks(body, o.ch, o);
        if (tagBlock) out += (o.tags === 'dots' ? `\n${o.ch}\n.\n.\n.\n` : `\n${o.ch}\n`) + tagBlock;
        return out;
      },
    });
  },

  'line-break-formatter'(root) {
    textTool(root, {
      sample: 'Line one of my post\n\nLine two after a blank line\n\n\n- first point\n   - indented point\n- second point',
      inputLabel: 'Your post', outputLabel: 'Formatted post',
      options: {
        ch: opt('Blank-line character', select(INVIS, INVIS[0][0])), mode: opt('Action', select([['add', 'Preserve blank lines'], ['remove', 'Remove invisible characters (undo)']], 'add')),
        collapse: checkbox('Collapse 3+ blank lines into one', false), bullets: checkbox('Turn - and * lists into • bullets', true), indent: checkbox('Keep indentation (non-breaking spaces)', true),
      },
      fn(text, o) {
        if (o.mode === 'remove') return text.replace(/[⠀​ㅤ ]/g, m => m === ' ' ? ' ' : '').replace(/\n{3,}/g, '\n\n');
        let t = text.replace(/\r\n?/g, '\n');
        if (o.bullets) t = t.replace(/^(\s*)[-*]\s+/gm, '$1• ');
        if (o.indent) t = t.replace(/^[ \t]+/gm, s => ' '.repeat(s.replace(/\t/g, '    ').length));
        return breaks(t, o.ch, { collapse: o.collapse, trim: true });
      },
    });
  },

  'hashtag-formatter'(root) {
    textTool(root, {
      sample: 'social media marketing\ncontent creation, small business\nGrowth Hacking; reels tips\nsocial media marketing\n#Branding',
      inputLabel: 'Words or phrases (one per line, or separated by commas)', outputLabel: 'Hashtags',
      options: {
        style: opt('Case', select([['camel', '#CamelCase'], ['lower', '#lowercase'], ['upper', '#UPPERCASE'], ['keep', 'Keep as typed']], 'camel')),
        sep: opt('Separator', select([[' ', 'Space'], ['\n', 'New line'], [', ', 'Comma']], ' ')),
        words: checkbox('Every word becomes its own hashtag', false), accents: checkbox('Strip accents (é → e)', false),
        max: opt('Max hashtags (0 = no limit)', Object.assign(num(30, { min: 0, max: 500 }), {})),
      },
      fn(text, o) {
        const parts = text.split(/[\n,;]+/).flatMap(p => o.words ? p.split(/\s+/) : [p]).map(p => p.trim()).filter(Boolean);
        const seen = new Set(), res = [];
        for (let p of parts) {
          p = p.replace(/^#+/, ''); if (o.accents) p = p.normalize('NFD').replace(/\p{M}/gu, '');
          const words = p.split(/[^\p{L}\p{N}]+/u).filter(Boolean); if (!words.length) continue;
          let tag;
          if (o.style === 'camel') tag = words.map(w => w[0].toUpperCase() + (w.length > 1 && w === w.toUpperCase() && words.length === 1 ? w.slice(1) : w.slice(1))).join('');
          else if (o.style === 'lower') tag = words.join('').toLowerCase(); else if (o.style === 'upper') tag = words.join('').toUpperCase(); else tag = words.join('');
          if (/^\p{N}+$/u.test(tag)) continue; // hashtags cannot be digits only
          const k = tag.toLowerCase(); if (seen.has(k)) continue; seen.add(k); res.push('#' + tag);
        }
        const max = Math.max(0, Math.round(N(o.max, 30)));
        const list = max ? res.slice(0, max) : res;
        return list.join(o.sep) + (res.length > list.length ? `\n\n(${res.length - list.length} more not shown: over the ${max} limit)` : '');
      },
    });
  },
};
