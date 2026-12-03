// Text tools. Everything runs in the browser.
import { h, panel, row, cols, actions, field, note, input, num, textarea, select, checkbox, button, copyBtn, copy, errorBox, download, fileDrop, readText, table, stats, fmt, textTool, opt, debounce, randInt, bufToB64, b64ToBuf, clear } from '../ui.js';
import { lib } from '../libs.js';

/* ---------------- helpers ---------------- */
const lines = (s) => s.split(/\r?\n/);
const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
const wordsOf = (s) => s.match(WORD_RE) || [];
const sentencesOf = (s) => (s.replace(/\s+/g, ' ').match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)/g) || []).map(x => x.trim()).filter(x => /[\p{L}\p{N}]/u.test(x));
const paragraphsOf = (s) => s.split(/\n\s*\n/).map(x => x.trim()).filter(Boolean);
const STOP = new Set('a about above after again against all am an and any are as at be because been before being below between both but by can did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up very was we were what when where which while who whom why will with you your'.split(' '));
function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0; if (w.length <= 3) return 1;
  return (w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '').match(/[aeiouy]{1,2}/g) || [1]).length;
}
function readability(text) {
  const w = wordsOf(text), s = sentencesOf(text);
  if (!w.length || !s.length) return { ease: null, grade: null, syl: 0 };
  const syl = w.reduce((a, x) => a + syllables(x), 0);
  const wps = w.length / s.length, spw = syl / w.length;
  return { ease: 206.835 - 1.015 * wps - 84.6 * spw, grade: 0.39 * wps + 11.8 * spw - 15.59, syl };
}
function easeLabel(e) {
  if (e == null) return '-';
  return e >= 90 ? 'Very easy' : e >= 80 ? 'Easy' : e >= 70 ? 'Fairly easy' : e >= 60 ? 'Standard' : e >= 50 ? 'Fairly hard' : e >= 30 ? 'Hard' : 'Very hard';
}
function fmtTime(min) {
  if (!isFinite(min) || min <= 0) return '0 sec';
  const s = Math.round(min * 60); if (s < 60) return s + ' sec';
  const m = Math.floor(s / 60), r = s % 60; return m + ' min' + (r ? ' ' + r + ' sec' : '');
}
const utf8Len = (s) => new TextEncoder().encode(s).length;
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const readOpts = (o) => { const r = {}; for (const [k, c] of Object.entries(o)) r[k] = c.box ? c.checked : c.value; return r; };

/** Text area in, live-rendered result nodes out. render(text, opts) -> Node | Node[] */
function liveTool(root, { sample = '', placeholder = 'Type or paste text…', extra = {}, render, rows = 10, fileAccept }) {
  const inp = textarea({ value: sample, placeholder, rows });
  const res = h('div');
  const err = errorBox();
  const run = async () => {
    err.textContent = '';
    try { const r = await render(inp.value, readOpts(extra)); clear(res).append(...[].concat(r)); }
    catch (e) { err.textContent = e.message || String(e); }
  };
  const ex = Object.entries(extra);
  for (const [, c] of ex) { c.addEventListener('input', run); c.addEventListener('change', run); }
  inp.addEventListener('input', run);
  root.append(
    ex.length ? panel(row(...ex.map(([k, c]) => c.box ? c : field(c.dataset?.label || k, c)))) : '',
    fileAccept ? fileDrop({ accept: fileAccept, label: 'Drop a text file here or click to browse (optional)', onFiles: async ([f]) => { inp.value = await readText(f); run(); } }) : '',
    field('Text', inp), err, res);
  run();
  return { inp, run };
}

/* ---------------- sanitising + markdown ---------------- */
export function sanitizeHtml(html) {
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  doc.querySelectorAll('script,iframe,object,embed,style,link,meta,base,form,frame,frameset,applet,noscript').forEach(n => n.remove());
  doc.body.querySelectorAll('*').forEach(el => {
    for (const a of [...el.attributes]) {
      const n = a.name.toLowerCase();
      if (n.startsWith('on') || n === 'srcdoc') el.removeAttribute(a.name);
      else if (['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'data'].includes(n) && /^\s*(javascript|vbscript|data\s*:\s*text\/html)/i.test(a.value.replace(/[\u0000-\u001f\s]+/g, ''))) el.removeAttribute(a.name);
    }
  });
  return doc.body.innerHTML;
}
const MD_CSS = '<style>:root{color-scheme:light dark}body{font:15px/1.65 system-ui,-apple-system,sans-serif;margin:16px 20px;max-width:900px}h1,h2{border-bottom:1px solid rgba(127,127,127,.3);padding-bottom:.25em}pre{background:rgba(127,127,127,.15);padding:10px 12px;overflow:auto;border-radius:6px}code{background:rgba(127,127,127,.15);padding:1px 5px;border-radius:4px;font-size:.92em}pre code{background:none;padding:0}blockquote{border-left:3px solid rgba(127,127,127,.5);margin:0;padding-left:14px;opacity:.85}table{border-collapse:collapse}td,th{border:1px solid rgba(127,127,127,.4);padding:4px 9px}img{max-width:100%}hr{border:0;border-top:1px solid rgba(127,127,127,.3)}</style>';
async function mdToHtml(md) {
  const marked = await lib.marked();
  return sanitizeHtml(await marked.parse(md, { gfm: true }));
}
function previewFrame(height = '480px') {
  const f = h('iframe', { sandbox: '', title: 'Preview', style: { width: '100%', height, border: '1px solid var(--border)', borderRadius: '8px', background: 'var(--surface)' } });
  f.show = (html) => { f.srcdoc = MD_CSS + html; };
  return f;
}
const MD_SAMPLE = `# Hello, Markdown

Write **bold**, *italic*, \`code\` and [links](https://example.com).

## A list

- First item
- Second item
  - Nested item

1. One
2. Two

> A quote worth remembering.

| Name | Score |
| ---- | ----- |
| Ada  | 10    |
| Alan | 9     |

\`\`\`js
console.log('code block');
\`\`\`
`;

function wrapSel(ta, before, after = '', ph = 'text') {
  const s = ta.selectionStart, e = ta.selectionEnd;
  const sel = ta.value.slice(s, e) || ph;
  ta.setRangeText(before + sel + after, s, e, 'select');
  ta.dispatchEvent(new Event('input')); ta.focus();
}
function prefixLines(ta, prefix) {
  let s = ta.selectionStart, e = ta.selectionEnd; const v = ta.value;
  s = v.lastIndexOf('\n', s - 1) + 1; const eIdx = v.indexOf('\n', e); const end = eIdx < 0 ? v.length : eIdx;
  const block = v.slice(s, end).split('\n').map((l, i) => typeof prefix === 'function' ? prefix(i) + l : prefix + l).join('\n');
  ta.setRangeText(block, s, end, 'select'); ta.dispatchEvent(new Event('input')); ta.focus();
}

/* ---------------- Unicode style maps ---------------- */
const UP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', LO = 'abcdefghijklmnopqrstuvwxyz', DG = '0123456789';
const cp = (n) => String.fromCodePoint(n);
function mk({ up, lo, dg, ex = {}, loToUp }) {
  const m = {};
  if (up != null) [...UP].forEach((c, i) => { m[c] = ex[c] || cp(up + i); });
  if (loToUp != null) [...LO].forEach((c, i) => { m[c] = ex[c] || cp(loToUp + i); });
  else if (lo != null) [...LO].forEach((c, i) => { m[c] = ex[c] || cp(lo + i); });
  if (dg != null) [...DG].forEach((c, i) => { m[c] = cp(dg + i); });
  return m;
}
const MAPS = {
  bold: mk({ up: 0x1D400, lo: 0x1D41A, dg: 0x1D7CE }),
  italic: mk({ up: 0x1D434, lo: 0x1D44E, ex: { h: 'ℎ' } }),
  boldItalic: mk({ up: 0x1D468, lo: 0x1D482 }),
  script: mk({ up: 0x1D49C, lo: 0x1D4B6, ex: { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' } }),
  boldScript: mk({ up: 0x1D4D0, lo: 0x1D4EA }),
  fraktur: mk({ up: 0x1D504, lo: 0x1D51E, ex: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' } }),
  boldFraktur: mk({ up: 0x1D56C, lo: 0x1D586 }),
  doubleStruck: mk({ up: 0x1D538, lo: 0x1D552, dg: 0x1D7D8, ex: { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' } }),
  mono: mk({ up: 0x1D670, lo: 0x1D68A, dg: 0x1D7F6 }),
  sans: mk({ up: 0x1D5A0, lo: 0x1D5BA, dg: 0x1D7E2 }),
  sansBold: mk({ up: 0x1D5D4, lo: 0x1D5EE, dg: 0x1D7EC }),
  sansItalic: mk({ up: 0x1D608, lo: 0x1D622 }),
  sansBoldItalic: mk({ up: 0x1D63C, lo: 0x1D656 }),
  circled: { ...mk({ up: 0x24B6, lo: 0x24D0 }), ...Object.fromEntries([...'123456789'].map((c, i) => [c, cp(0x2460 + i)])), 0: '⓪' },
  negCircled: { ...mk({ up: 0x1F150, loToUp: 0x1F150 }), ...Object.fromEntries([...'123456789'].map((c, i) => [c, cp(0x2776 + i)])), 0: '⓿' },
  squared: mk({ up: 0x1F130, loToUp: 0x1F130 }),
  negSquared: mk({ up: 0x1F170, loToUp: 0x1F170 }),
  parenthesized: mk({ up: 0x1F110, lo: 0x249C }),
  fullwidth: (() => { const m = { ' ': '　' }; for (let c = 0x21; c <= 0x7E; c++) m[String.fromCharCode(c)] = cp(c + 0xFEE0); return m; })(),
  smallCaps: Object.fromEntries([...'abcdefghijklmnopqrstuvwxyz'].map((c, i) => [c, [...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ'][i]])),
  superscript: { ...Object.fromEntries([...LO].map((c, i) => [c, [...'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖqʳˢᵗᵘᵛʷˣʸᶻ'][i]])), ...Object.fromEntries([...DG].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹'][i]])), '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾' },
  upsideDown: (() => {
    const lo = 'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz', up = '∀qƆpƎℲפHIſʞ˥WNOԀQᴚS┴∩ΛMXʎZ';
    const m = {}; [...LO].forEach((c, i) => { m[c] = [...lo][i]; }); [...UP].forEach((c, i) => { m[c] = [...up][i]; });
    Object.assign(m, { A: '∀', B: 'ᗺ', C: 'Ɔ', D: 'ᗡ', E: 'Ǝ', F: 'Ⅎ', G: '⅁', H: 'H', I: 'I', J: 'ſ', K: 'ʞ', L: '˥', M: 'W', N: 'N', O: 'O', P: 'Ԁ', Q: 'Ò', R: 'ᴚ', S: 'S', T: '⊥', U: '∩', V: 'Λ', W: 'M', X: 'X', Y: '⅄', Z: 'Z' });
    Object.assign(m, { 0: '0', 1: 'Ɩ', 2: 'ᄅ', 3: 'Ɛ', 4: 'ㄣ', 5: 'ϛ', 6: '9', 7: 'ㄥ', 8: '8', 9: '6', '.': '˙', ',': '‘', '?': '¿', '!': '¡', '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<', '_': '‾', '&': '⅋', ';': '؛', '"': '„', "'": ',' });
    return m;
  })(),
};
const mapText = (map, t) => [...t].map(c => map[c] ?? c).join('');
const combine = (mark) => (t) => [...t].map(c => /\s/.test(c) ? c : c + mark).join('');
const STYLES = [
  ['Bold', t => mapText(MAPS.bold, t)], ['Italic', t => mapText(MAPS.italic, t)], ['Bold italic', t => mapText(MAPS.boldItalic, t)],
  ['Script', t => mapText(MAPS.script, t)], ['Bold script', t => mapText(MAPS.boldScript, t)],
  ['Fraktur', t => mapText(MAPS.fraktur, t)], ['Bold fraktur', t => mapText(MAPS.boldFraktur, t)],
  ['Double-struck', t => mapText(MAPS.doubleStruck, t)], ['Monospace', t => mapText(MAPS.mono, t)],
  ['Sans', t => mapText(MAPS.sans, t)], ['Sans bold', t => mapText(MAPS.sansBold, t)], ['Sans italic', t => mapText(MAPS.sansItalic, t)], ['Sans bold italic', t => mapText(MAPS.sansBoldItalic, t)],
  ['Circled', t => mapText(MAPS.circled, t)], ['Circled (filled)', t => mapText(MAPS.negCircled, t)],
  ['Squared', t => mapText(MAPS.squared, t)], ['Squared (filled)', t => mapText(MAPS.negSquared, t)], ['Parenthesized', t => mapText(MAPS.parenthesized, t)],
  ['Fullwidth', t => mapText(MAPS.fullwidth, t)], ['Small caps', t => mapText(MAPS.smallCaps, t.toLowerCase())],
  ['Superscript', t => mapText(MAPS.superscript, t.toLowerCase())],
  ['Upside down', t => [...t].reverse().map(c => MAPS.upsideDown[c] ?? MAPS.upsideDown[c.toLowerCase()] ?? c).join('')],
  ['Reversed', t => [...t].reverse().join('')],
  ['Strikethrough', combine('̶')], ['Short strike', combine('̵')], ['Slash through', combine('̸')],
  ['Underline', combine('̲')], ['Double underline', combine('̳')], ['Overline', combine('̅')],
  ['Dotted below', combine('̣')], ['Wavy', combine('̰')],
  ['Spaced out', t => [...t].join(' ')],
];
// reverse map for fancy -> plain: only non-ASCII outputs, earlier (uppercase) entries win
const REV = (() => {
  const r = {};
  for (const m of Object.values(MAPS)) for (const [k, v] of Object.entries(m)) if (v.codePointAt(0) > 127 && !(v in r) && k !== ' ') r[v] = k;
  r['‘'] = ','; // upside-down comma uses a curly quote; keep it harmless
  delete r['‘'];
  return r;
})();
const COMBINING = /[̵̶̷̸̣̰̲̳̅]/g;
function fancyToPlain(t, unflip) {
  let s = [...t].map(c => REV[c] ?? c).join('');
  s = s.normalize('NFKC').replace(COMBINING, '');
  if (unflip) s = [...s].reverse().join('');
  return s;
}
const hasFlipped = (t) => /[ɐɔǝɟƃɥᴉɾʞɯɹʇʌʍʎ∀ƆƎℲ⅁ſ˥Ԁ┴∩Λ⅄]/.test(t);

/* ---------------- generic builders ---------------- */
function extractTool(root, { re, sample, clean, filter, label }) {
  const info = h('p', { class: 'note' });
  const unique = opt('Unique', checkbox('Remove duplicates', true));
  const sort = opt('Sort', checkbox('Sort A–Z', false));
  const sep = opt('Separator', select([['nl', 'New line'], ['comma', 'Comma'], ['space', 'Space'], ['semi', 'Semicolon']], 'nl'));
  const t = textTool(root, {
    sample, placeholder: 'Paste text here…', outputLabel: 'Found ' + label, options: { unique, sort, sep },
    fn: (text, o) => {
      let m = text.match(re) || [];
      if (clean) m = m.map(clean);
      if (filter) m = m.filter(filter);
      const total = m.length;
      if (o.unique) m = [...new Set(m)];
      if (o.sort) m = [...m].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      info.textContent = `${total} found${o.unique ? `, ${m.length} unique` : ''}`;
      return m.join({ nl: '\n', comma: ', ', space: ' ', semi: '; ' }[o.sep]);
    },
  });
  root.append(info);
  return t;
}
function styleTool(root, { variants, def, sample = 'Hello World 123', label = 'Style' }) {
  const sel = opt(label, select(variants.map(([k, l]) => [k, l]), def || variants[0][0]));
  const fns = Object.fromEntries(STYLES.map(([n, f]) => [n, f]));
  return textTool(root, { sample, placeholder: 'Type your text…', outputLabel: 'Styled text', options: { style: sel }, fn: (t, o) => fns[o.style](t) });
}
function counter(root, opts) { return liveTool(root, { ...opts, rows: 12 }); }

/* ---------------- case conversion ---------------- */
const smallWords = new Set('a an and as at but by for in nor of on or per the to vs via'.split(' '));
const toWords = (s) => s.replace(/([a-z\d])([A-Z])/g, '$1 $2').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
const CASES = {
  upper: ['UPPER CASE', t => t.toUpperCase()],
  lower: ['lower case', t => t.toLowerCase()],
  title: ['Title Case', t => t.toLowerCase().replace(/(^|[\s"“(\[—-])([\p{L}\p{N}][\p{L}\p{N}'’]*)/gu, (m, p, w, i) => p + (i > 0 && smallWords.has(w) ? w : cap(w)))],
  titleAll: ['Capitalize Every Word', t => t.toLowerCase().replace(/(^|[^\p{L}\p{N}'’])([\p{L}])/gu, (m, p, c) => p + c.toUpperCase())],
  sentence: ['Sentence case', t => t.toLowerCase().replace(/(^\s*|[.!?]\s+|\n\s*)(\p{L})/gu, (m, p, c) => p + c.toUpperCase())],
  camel: ['camelCase', t => lines(t).map(l => toWords(l).map((w, i) => i ? cap(w) : w.toLowerCase()).join('')).join('\n')],
  pascal: ['PascalCase', t => lines(t).map(l => toWords(l).map(cap).join('')).join('\n')],
  snake: ['snake_case', t => lines(t).map(l => toWords(l).map(w => w.toLowerCase()).join('_')).join('\n')],
  kebab: ['kebab-case', t => lines(t).map(l => toWords(l).map(w => w.toLowerCase()).join('-')).join('\n')],
  constant: ['CONSTANT_CASE', t => lines(t).map(l => toWords(l).map(w => w.toUpperCase()).join('_')).join('\n')],
  dot: ['dot.case', t => lines(t).map(l => toWords(l).map(w => w.toLowerCase()).join('.')).join('\n')],
  path: ['path/case', t => lines(t).map(l => toWords(l).map(w => w.toLowerCase()).join('/')).join('\n')],
  train: ['Train-Case', t => lines(t).map(l => toWords(l).map(cap).join('-')).join('\n')],
  alt: ['aLtErNaTiNg', t => { let i = 0; return [...t].map(c => /\p{L}/u.test(c) ? (i++ % 2 ? c.toUpperCase() : c.toLowerCase()) : c).join(''); }],
  inverse: ['iNVERSE cASE', t => [...t].map(c => c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase()).join('')],
};

/* ---------------- text cleaning ---------------- */
function stripTags(html, keepBreaks = true) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,noscript,template,head').forEach(n => n.remove());
  if (keepBreaks) {
    doc.querySelectorAll('br').forEach(n => n.replaceWith('\n'));
    doc.querySelectorAll('p,div,li,tr,h1,h2,h3,h4,h5,h6,section,article,header,footer,blockquote,pre,ul,ol,table').forEach(n => n.append('\n'));
  }
  return (doc.body.textContent || '').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------------- crypto ---------------- */
async function deriveKey(pw, salt, usage) {
  const km = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 200000, hash: 'SHA-256' }, km, { name: 'AES-GCM', length: 256 }, false, usage);
}
async function encryptText(text, pw) {
  if (!pw) throw new Error('Enter a password');
  const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pw, salt, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  const all = new Uint8Array(28 + ct.length); all.set(salt, 0); all.set(iv, 16); all.set(ct, 28);
  return bufToB64(all);
}
async function decryptText(b64, pw) {
  if (!pw) throw new Error('Enter the password');
  let all; try { all = b64ToBuf(b64.trim()); } catch { throw new Error('That is not valid Base64'); }
  if (all.length < 45) throw new Error('That text is too short to be an encrypted message');
  try {
    const key = await deriveKey(pw, all.slice(0, 16), ['decrypt']);
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(16, 28) }, key, all.slice(28)));
  } catch { throw new Error('Could not decrypt: wrong password or the text was changed'); }
}

/* ---------------- diff ---------------- */
const ADD = 'rgba(34,197,94,.25)', DEL = 'rgba(239,68,68,.25)';
function diffTool(root, { md = false }) {
  const a = textarea({ value: md ? '# Title\n\nFirst paragraph.\n\n- one\n- two\n' : 'The quick brown fox\njumps over the lazy dog.\nSame line here.\n', rows: 12 });
  const b = textarea({ value: md ? '# Title\n\nFirst paragraph, edited.\n\n- one\n- two\n- three\n' : 'The quick red fox\njumps over the lazy dog.\nSame line here.\nA new last line.\n', rows: 12 });
  const mode = select(md ? [['lines', 'Lines'], ['words', 'Words'], ['rendered', 'Rendered (side by side)']] : [['lines', 'Lines'], ['words', 'Words'], ['chars', 'Characters']], 'lines');
  const ic = checkbox('Ignore case', false), iw = checkbox('Ignore whitespace', false);
  const res = h('div'), summary = h('p', { class: 'note' }), err = errorBox();
  let patch = '';
  const run = async () => {
    err.textContent = '';
    try {
      const D = await lib.diff();
      const A = a.value, B = b.value;
      patch = D.createTwoFilesPatch('original', 'modified', A, B);
      if (mode.value === 'rendered') {
        const [ha, hb] = await Promise.all([mdToHtml(A), mdToHtml(B)]);
        const fa = previewFrame('360px'), fb = previewFrame('360px'); fa.show(ha); fb.show(hb);
        clear(res).append(cols(field('Original', fa), field('Modified', fb)));
        summary.textContent = 'Rendered preview';
        return;
      }
      const opts = { ignoreCase: ic.checked, ignoreWhitespace: iw.checked };
      const parts = mode.value === 'lines' ? D.diffLines(A, B, opts) : mode.value === 'words' ? D.diffWordsWithSpace(A, B, { ignoreCase: ic.checked }) : D.diffChars(A, B, { ignoreCase: ic.checked });
      const box = h('div', { class: 'out' });
      let added = 0, removed = 0;
      for (const p of parts) {
        if (mode.value === 'lines') {
          const ls = p.value.split('\n'); if (ls[ls.length - 1] === '') ls.pop();
          if (p.added) added += ls.length; else if (p.removed) removed += ls.length;
          for (const l of ls) box.append(h('div', { style: { background: p.added ? ADD : p.removed ? DEL : '' } }, (p.added ? '+ ' : p.removed ? '- ' : '  ') + l));
        } else {
          if (p.added) added += p.value.length; else if (p.removed) removed += p.value.length;
          box.append(h('span', { style: { background: p.added ? ADD : p.removed ? DEL : '', textDecoration: p.removed ? 'line-through' : '' } }, p.value));
        }
      }
      const unit = mode.value === 'lines' ? 'lines' : mode.value === 'words' ? 'chars' : 'chars';
      summary.textContent = added || removed ? `+${added} added, −${removed} removed (${unit})` : 'The two texts are identical';
      clear(res).append(box);
    } catch (e) { err.textContent = e.message || String(e); }
  };
  [a, b].forEach(x => x.addEventListener('input', debounce(run, 250)));
  [mode, ic, iw].forEach(x => { x.addEventListener('change', run); });
  root.append(panel(row(field('Compare by', mode), ic, iw)),
    cols(field('Original', a), field('Modified', b)),
    actions(button('Swap', () => { [a.value, b.value] = [b.value, a.value]; run(); }), button('Copy unified diff', () => copy(patch))),
    err, summary, res);
  run();
}

/* ---------------- lorem ---------------- */
const LOREM = 'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum curabitur pretium tincidunt lacus nunc porta mauris vestibulum rhoncus egestas suspendisse potenti integer feugiat scelerisque varius morbi leo urna molestie at elementum eu facilisis sed odio'.split(' ');
const pick = () => LOREM[randInt(0, LOREM.length - 1)];
function loremSentence(minW = 6, maxW = 16) {
  const n = randInt(minW, maxW); const w = Array.from({ length: n }, pick);
  for (let i = 3; i < n - 2; i++) if (randInt(0, 9) === 0) { w[i] += ','; i += 2; }
  return w[0][0].toUpperCase() + w[0].slice(1) + ' ' + w.slice(1).join(' ') + '.';
}
const loremPara = () => Array.from({ length: randInt(3, 7) }, () => loremSentence()).join(' ');

/* ---------------- redaction ---------------- */
const REDACT = {
  email: ['Email addresses', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, 'EMAIL'],
  url: ['URLs', /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi, 'URL'],
  card: ['Card numbers', /\b(?:\d[ -]?){13,19}\b/g, 'CARD', m => { const d = m.replace(/\D/g, ''); return d.length >= 13 && d.length <= 19; }],
  ssn: ['SSN / national IDs', /\b\d{3}-\d{2}-\d{4}\b|\b\d{4}\s\d{4}\s\d{4}\b|\b[A-Z]{5}\d{4}[A-Z]\b/g, 'ID'],
  ip: ['IP addresses', /\b(?:\d{1,3}\.){3}\d{1,3}\b/g, 'IP'],
  phone: ['Phone numbers', /(?<![\w.])\+?\d[\d\s().-]{6,17}\d(?![\w])/g, 'PHONE', m => { const d = m.replace(/\D/g, ''); return d.length >= 7 && d.length <= 15 && !/^\d{4}-\d{2}-\d{2}$/.test(m) && (/^\+/.test(m) || /[\s().-]/.test(m) || d.length >= 10); }],
  name: ['Names (guess: capitalised word pairs)', /\b[A-Z][a-z]+(?:\s+[A-Z]\.?)?\s+[A-Z][a-z]+\b/g, 'NAME'],
};

/* ---------------- tools ---------------- */
export default {
  'markdown-editor'(root) {
    const ed = textarea({ value: MD_SAMPLE, rows: 22, style: { minHeight: '480px' } });
    const fr = previewFrame('520px'), info = h('p', { class: 'note' });
    let html = '';
    const update = debounce(async () => {
      try { html = await mdToHtml(ed.value); fr.show(html); info.textContent = `${wordsOf(ed.value).length} words · ${ed.value.length} characters`; } catch (e) { info.textContent = e.message; }
    }, 150);
    ed.addEventListener('input', update);
    const tb = (label, fn, title) => h('button', { class: 'btn', type: 'button', title: title || label, onclick: fn }, label);
    const bar = actions(
      tb('B', () => wrapSel(ed, '**', '**'), 'Bold'), tb('I', () => wrapSel(ed, '*', '*'), 'Italic'), tb('H', () => prefixLines(ed, '## '), 'Heading'),
      tb('Link', () => wrapSel(ed, '[', '](https://)', 'link text')), tb('Code', () => wrapSel(ed, '`', '`', 'code')), tb('• List', () => prefixLines(ed, '- ')),
      tb('1. List', () => prefixLines(ed, i => `${i + 1}. `)), tb('Quote', () => prefixLines(ed, '> ')),
      h('span', { style: { flex: 1 } }),
      h('label', { class: 'btn' }, 'Open file', h('input', { type: 'file', accept: '.md,.markdown,.txt', hidden: true, onchange: async (e) => { const f = e.target.files[0]; if (f) { ed.value = await readText(f); update(); } e.target.value = ''; } })),
      button('Download .md', () => download(ed.value, 'document.md', 'text/markdown')),
      button('Download .html', () => download('<!doctype html><meta charset="utf-8"><title>Document</title>' + MD_CSS + html, 'document.html', 'text/html')),
      button('Copy HTML', () => copy(html)));
    root.append(bar, cols(field('Markdown', ed), field('Preview', fr)), info);
    update();
  },

  'markdown-preview'(root) {
    const ed = textarea({ value: MD_SAMPLE, rows: 8 }), fr = previewFrame('72vh');
    const update = debounce(async () => { try { fr.show(await mdToHtml(ed.value)); } catch (e) { fr.show('<p>' + String(e.message) + '</p>'); } }, 150);
    ed.addEventListener('input', update);
    root.append(fileDrop({ accept: '.md,.markdown,.txt', label: 'Drop a Markdown file here or click to browse', onFiles: async ([f]) => { ed.value = await readText(f); update(); } }),
      field('Markdown (edit or paste)', ed), fr);
    update();
  },

  'text-cleaner'(root) {
    const o = {
      trim: opt('Trim', checkbox('Trim each line', true)), spaces: opt('Spaces', checkbox('Collapse repeated spaces', true)),
      empty: opt('Empty', checkbox('Remove empty lines', true)), dedupe: opt('Dedupe', checkbox('Remove duplicate lines', false)),
      sort: opt('Sort', select([['none', 'No sorting'], ['asc', 'Sort A–Z'], ['desc', 'Sort Z–A']], 'none')),
      html: opt('HTML', checkbox('Strip HTML tags', false)), quotes: opt('Quotes', checkbox('Straighten curly quotes', false)),
      hidden: opt('Hidden', checkbox('Remove zero-width and control characters', true)), join: opt('Join', checkbox('Join all lines into one', false)),
    };
    textTool(root, {
      sample: '  Messy   text with   extra spaces  \n\n\nApple\napple\nBanana\n  Banana  \n', options: o,
      fn: (t, v) => {
        if (v.html) t = stripTags(t);
        if (v.hidden) t = t.replace(/[​-‍﻿­⁠]/g, '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
        if (v.quotes) t = t.replace(/[‘’‚‛]/g, "'").replace(/[“”„‟]/g, '"');
        let l = lines(t);
        if (v.spaces) l = l.map(x => x.replace(/[ \t]{2,}/g, ' '));
        if (v.trim) l = l.map(x => x.trim());
        if (v.empty) l = l.filter(x => x.trim() !== '');
        if (v.dedupe) { const seen = new Set(); l = l.filter(x => !seen.has(x) && seen.add(x)); }
        if (v.sort !== 'none') { l.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })); if (v.sort === 'desc') l.reverse(); }
        return v.join ? l.join(' ').replace(/\s+/g, ' ').trim() : l.join('\n');
      },
    });
  },

  'word-counter'(root) {
    counter(root, {
      sample: 'Paste or type your text here. The numbers below update as you type.\n\nA second paragraph makes the counts more interesting.',
      render: (t) => {
        const w = wordsOf(t), chars = [...t].length;
        const avg = w.length ? w.reduce((a, x) => a + x.length, 0) / w.length : 0;
        const longest = w.reduce((a, x) => x.length > a.length ? x : a, '');
        return stats([['Words', fmt(w.length, 0)], ['Characters', fmt(chars, 0)], ['Without spaces', fmt([...t.replace(/\s/g, '')].length, 0)],
          ['Sentences', sentencesOf(t).length], ['Paragraphs', paragraphsOf(t).length], ['Lines', t ? lines(t).length : 0],
          ['Avg word length', avg.toFixed(1)], ['Longest word', longest || '-'], ['Reading time', fmtTime(w.length / 238)], ['Speaking time', fmtTime(w.length / 150)]]);
      },
    });
  },

  'case-converter'(root) {
    const sel = opt('Convert to', select(Object.entries(CASES).map(([k, v]) => [k, v[0]]), 'title'));
    textTool(root, { sample: 'the quick brown fox jumps over the lazy dog', options: { c: sel }, fn: (t, o) => CASES[o.c][1](t) });
  },

  'text-analyzer'(root) {
    liveTool(root, {
      sample: 'Paste your writing here. The analyzer reports words, sentences, readability and the words you use most.\n\nIt works on any language that separates words with spaces.',
      render: (t) => {
        const w = wordsOf(t), s = sentencesOf(t), p = paragraphsOf(t), r = readability(t);
        const uniq = new Set(w.map(x => x.toLowerCase()));
        const freq = new Map(); for (const x of w.map(x => x.toLowerCase())) if (!STOP.has(x) && x.length > 2) freq.set(x, (freq.get(x) || 0) + 1);
        const top = [...freq].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
        return [stats([['Words', w.length], ['Unique words', uniq.size], ['Sentences', s.length], ['Paragraphs', p.length],
          ['Characters', [...t].length], ['Avg words / sentence', s.length ? (w.length / s.length).toFixed(1) : '-'],
          ['Avg word length', w.length ? (w.reduce((a, x) => a + x.length, 0) / w.length).toFixed(1) : '-'],
          ['Reading ease', r.ease == null ? '-' : r.ease.toFixed(0) + ' · ' + easeLabel(r.ease)], ['Grade level', r.grade == null ? '-' : Math.max(0, r.grade).toFixed(1)],
          ['Reading time', fmtTime(w.length / 238)]]),
          top.length ? h('div', { style: { marginTop: '14px' } }, h('b', {}, 'Most used words'), table(['Word', 'Count', 'Share'], top.map(([k, v]) => [k, v, (100 * v / w.length).toFixed(1) + '%']))) : ''];
      },
    });
  },

  'character-counter'(root) {
    counter(root, {
      sample: 'Count every character, with and without spaces. Emoji 😀 count too.',
      render: (t) => {
        const cps = [...t];
        return stats([['Characters', cps.length], ['Without spaces', [...t.replace(/\s/g, '')].length], ['Letters', (t.match(/\p{L}/gu) || []).length],
          ['Digits', (t.match(/\p{N}/gu) || []).length], ['Spaces', (t.match(/ /g) || []).length], ['Punctuation', (t.match(/\p{P}/gu) || []).length],
          ['Line breaks', (t.match(/\n/g) || []).length], ['Bytes (UTF-8)', utf8Len(t)], ['UTF-16 length', t.length]]);
      },
    });
  },

  'reading-time'(root) {
    const rs = opt('Reading speed (wpm)', num(238, { min: 50, max: 1000 })), ss = opt('Speaking speed (wpm)', num(150, { min: 50, max: 400 }));
    counter(root, {
      extra: { rs, ss }, sample: 'Paste an article, essay or script to see how long it takes to read aloud or silently.',
      render: (t, o) => {
        const n = wordsOf(t).length, r = parseFloat(o.rs) || 238, s = parseFloat(o.ss) || 150;
        return stats([['Words', n], ['Reading time', fmtTime(n / r)], ['Speaking time', fmtTime(n / s)], ['Reading (slow, 150 wpm)', fmtTime(n / 150)], ['Reading (fast, 300 wpm)', fmtTime(n / 300)]]);
      },
    });
  },

  'remove-duplicate-lines'(root) {
    const info = h('p', { class: 'note' });
    textTool(root, {
      sample: 'apple\nbanana\nApple\napple\ncherry\nbanana\n', placeholder: 'One item per line…',
      options: { ic: opt('Case', checkbox('Ignore case', false)), tr: opt('Trim', checkbox('Ignore surrounding spaces', true)), cons: opt('Consecutive', checkbox('Only consecutive duplicates', false)), keepEmpty: opt('Empty', checkbox('Keep blank lines', true)) },
      fn: (t, o) => {
        const l = lines(t); const seen = new Set(); let prev = null; const outp = [];
        for (const x of l) {
          let k = o.tr ? x.trim() : x; if (o.ic) k = k.toLowerCase();
          if (k === '' && o.keepEmpty) { outp.push(x); continue; }
          if (o.cons) { if (k !== prev) outp.push(x); prev = k; continue; }
          if (!seen.has(k)) { seen.add(k); outp.push(x); }
        }
        info.textContent = `${l.length - outp.length} duplicate line${l.length - outp.length === 1 ? '' : 's'} removed · ${outp.length} kept`;
        return outp.join('\n');
      },
    });
    root.append(info);
  },

  'sort-lines'(root) {
    const ord = opt('Order', select([['az', 'A → Z'], ['za', 'Z → A'], ['natural', 'Natural (file2 before file10)'], ['numeric', 'Numeric'], ['lenasc', 'Shortest first'], ['lendesc', 'Longest first']], 'az'));
    textTool(root, {
      sample: 'banana\nApple\ncherry\nfile10\nfile2\n', placeholder: 'One item per line…',
      options: { ord, ic: opt('Case', checkbox('Ignore case', true)), empty: opt('Empty', checkbox('Drop empty lines', true)) },
      fn: (t, o) => {
        let l = lines(t); if (o.empty) l = l.filter(x => x.trim());
        const key = x => o.ic ? x.toLowerCase() : x;
        const cmp = {
          az: (a, b) => key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0, za: (a, b) => key(b) < key(a) ? -1 : key(b) > key(a) ? 1 : 0,
          natural: (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: o.ic ? 'base' : 'variant' }),
          numeric: (a, b) => (parseFloat(a) || 0) - (parseFloat(b) || 0), lenasc: (a, b) => a.length - b.length, lendesc: (a, b) => b.length - a.length,
        }[o.ord];
        return l.sort(cmp).join('\n');
      },
    });
  },

  'reverse-lines'(root) {
    textTool(root, { sample: 'first\nsecond\nthird\n', options: { chars: opt('Mode', select([['lines', 'Reverse order of lines'], ['text', 'Reverse characters in each line'], ['words', 'Reverse words in each line']], 'lines')) },
      fn: (t, o) => o.chars === 'lines' ? lines(t).reverse().join('\n') : lines(t).map(l => o.chars === 'text' ? [...l].reverse().join('') : l.split(/(\s+)/).reverse().join('')).join('\n') });
  },

  'remove-empty-lines'(root) {
    textTool(root, { sample: 'one\n\ntwo\n   \n\nthree\n', options: { ws: opt('Blank', checkbox('Treat whitespace-only lines as empty', true)), keep: opt('Keep one', checkbox('Collapse to a single blank line instead of removing', false)) },
      fn: (t, o) => {
        const blank = x => o.ws ? !x.trim() : x === '';
        if (!o.keep) return lines(t).filter(x => !blank(x)).join('\n');
        const r = []; for (const x of lines(t)) { if (blank(x) && r.length && blank(r[r.length - 1])) continue; r.push(x); } return r.join('\n');
      } });
  },

  'extract-urls'(root) {
    extractTool(root, { label: 'URLs', re: /\b(?:https?:\/\/|www\.)[^\s<>"'`]+/gi, clean: u => u.replace(/[)\].,;:!?'"]+$/, ''), sample: 'Visit https://example.com/docs, or www.example.org/page.\nAlso (https://github.com/user/repo).' });
  },
  'extract-emails'(root) {
    extractTool(root, { label: 'emails', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g, sample: 'Contact ada@example.com or sales@example.co.uk. Ada@Example.com again.' });
  },
  'extract-hashtags'(root) {
    extractTool(root, { label: 'hashtags', re: /(?<![\p{L}\p{N}_&#])#[\p{L}\p{N}_]*[\p{L}_][\p{L}\p{N}_]*/gu, sample: 'Loving the new release #launch #DevTools\nGreat day #launch' });
  },
  'extract-mentions'(root) {
    extractTool(root, { label: 'mentions', re: /(?<![\p{L}\p{N}_@.])@[A-Za-z0-9_]+(?:\.[A-Za-z0-9_]+)*(?<!\.)/g, sample: 'Thanks @ada_lovelace and @grace.hopper for the review! cc @ada_lovelace' });
  },
  'extract-numbers'(root) {
    extractTool(root, { label: 'numbers', re: /[-+]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:[eE][-+]?\d+)?%?/g, clean: n => n.replace(/,(?=\d{3})/g, ''), sample: 'Revenue grew 12.5% to $1,250,000 across 3 regions; margin -4.2.' });
  },
  'extract-phone-numbers'(root) {
    extractTool(root, {
      label: 'phone numbers', re: REDACT.phone[1], filter: REDACT.phone[3], clean: s => s.trim(),
      sample: 'Call +1 (415) 555-0132 or +91 98765 43210.\nOffice: 020 7946 0958. Not a phone: 2024-01-15.',
    });
  },

  'lorem-ipsum'(root) {
    const unit = select([['paragraphs', 'Paragraphs'], ['sentences', 'Sentences'], ['words', 'Words']], 'paragraphs');
    const n = num(3, { min: 1, max: 200 }), start = checkbox('Start with "Lorem ipsum dolor sit amet"', true), html = checkbox('Wrap paragraphs in <p> tags', false);
    const res = textarea({ readonly: true, rows: 14 });
    const gen = () => {
      const k = Math.max(1, Math.min(200, Math.floor(+n.value) || 1)); let items;
      if (unit.value === 'paragraphs') items = Array.from({ length: k }, loremPara);
      else if (unit.value === 'sentences') items = [Array.from({ length: k }, () => loremSentence()).join(' ')];
      else { const w = Array.from({ length: k }, pick); items = [w.join(' ')]; }
      if (start.checked) {
        const lead = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit';
        if (unit.value === 'words') items[0] = lead.toLowerCase().replace(',', '').split(' ').concat(items[0].split(' ')).slice(0, k).join(' ');
        else items[0] = (lead + '. ' + items[0].split('. ').slice(1).join('. ')).trim();
        if (unit.value === 'sentences' && k === 1) items[0] = lead + '.';
      }
      if (unit.value === 'words') items[0] = items[0].charAt(0).toUpperCase() + items[0].slice(1);
      res.value = html.checked ? items.map(x => `<p>${x}</p>`).join('\n') : items.join('\n\n');
    };
    [unit, n, start, html].forEach(c => { c.addEventListener('input', gen); c.addEventListener('change', gen); });
    root.append(panel(row(field('Generate', unit), field('Amount', n), start, html), h('div', { style: { marginTop: '12px' } }, actions(button('Regenerate', gen, 'primary'), copyBtn(() => res.value, 'Copy')))), res);
    gen();
  },

  'text-diff'(root) { diffTool(root, { md: false }); },
  'markdown-diff'(root) { diffTool(root, { md: true }); },

  'find-replace'(root) {
    const info = h('p', { class: 'note' });
    const f = opt('Find', input({ value: 'cat', placeholder: 'Text or pattern' })), r = opt('Replace with', input({ value: 'dog', placeholder: 'Replacement ($1 for groups in regex mode)' }));
    textTool(root, {
      sample: 'The cat sat on the mat.\nA category of cat-like animals.\n', outputLabel: 'Result',
      options: { f, r, rx: opt('Regex', checkbox('Regular expression', false)), cs: opt('Case', checkbox('Match case', false)), ww: opt('Word', checkbox('Whole words only', false)), all: opt('All', checkbox('Replace all', true)) },
      fn: (t, o) => {
        if (!o.f) { info.textContent = 'Type something to find'; return t; }
        let src = o.rx ? o.f : escRe(o.f); if (o.ww) src = `\\b(?:${src})\\b`;
        const re = new RegExp(src, (o.all ? 'g' : '') + (o.cs ? '' : 'i') + 'mu'.replace('u', o.rx ? 'u' : ''));
        const rep = o.r.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
        info.textContent = `${(t.match(new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g')) || []).length} match(es)`;
        return t.replace(re, o.rx ? rep : () => rep);
      },
    });
    root.append(info);
  },

  'line-numbers'(root) {
    textTool(root, {
      sample: 'first line\nsecond line\n\nfourth line', options: {
        mode: opt('Mode', select([['add', 'Add numbers'], ['remove', 'Remove numbers']], 'add')), start: opt('Start at', num(1)), sep: opt('Separator', input({ value: '. ' })),
        pad: opt('Pad', checkbox('Pad with zeros / align', true)), skip: opt('Empty', checkbox('Skip empty lines (do not number)', false)),
      },
      fn: (t, o) => {
        const l = lines(t);
        if (o.mode === 'remove') return l.map(x => x.replace(/^\s*\d+[.:)\]|\-\t ]\s?/, '')).join('\n');
        let n = parseInt(o.start); if (isNaN(n)) n = 1;
        const total = o.skip ? l.filter(x => x.trim()).length : l.length, width = String(n + total).length;
        return l.map(x => { if (o.skip && !x.trim()) return x; const s = String(n++); return (o.pad ? s.padStart(width, '0') : s) + o.sep + x; }).join('\n');
      },
    });
  },

  'markdown-to-html'(root) {
    const inp = textarea({ value: MD_SAMPLE, rows: 14 }), res = textarea({ readonly: true, rows: 14 }), fr = previewFrame('360px'), err = errorBox();
    const update = debounce(async () => { err.textContent = ''; try { const html = await mdToHtml(inp.value); res.value = html; fr.show(html); } catch (e) { err.textContent = e.message; } }, 150);
    inp.addEventListener('input', update);
    root.append(cols(field('Markdown', inp), field('HTML', res)), err,
      actions(copyBtn(() => res.value, 'Copy HTML'), button('Download .html', () => download('<!doctype html><meta charset="utf-8">\n' + res.value, 'document.html', 'text/html')), button('Clear', () => { inp.value = ''; update(); })),
      field('Preview (sanitized, scripts removed)', fr));
    update();
  },

  'html-to-markdown'(root) {
    const o = {
      heading: opt('Headings', select([['atx', '# ATX'], ['setext', 'Underlined (setext)']], 'atx')), bullet: opt('Bullets', select([['-', '-'], ['*', '*'], ['+', '+']], '-')),
      code: opt('Code blocks', select([['fenced', 'Fenced ```'], ['indented', 'Indented']], 'fenced')),
    };
    textTool(root, {
      sample: '<h1>Title</h1>\n<p>Some <strong>bold</strong> and <em>italic</em> text with a <a href="https://example.com">link</a>.</p>\n<ul><li>One</li><li>Two</li></ul>\n<script>alert(1)</script>',
      placeholder: 'Paste HTML…', inputLabel: 'HTML', outputLabel: 'Markdown', options: o,
      fn: async (t, v) => {
        const TD = await lib.turndown();
        const td = new TD({ headingStyle: v.heading, bulletListMarker: v.bullet, codeBlockStyle: v.code, emDelimiter: '*' });
        return td.turndown(sanitizeHtml(t));
      },
    });
  },

  'markdown-toc'(root) {
    const o = {
      min: opt('Min level', num(1, { min: 1, max: 6 })), max: opt('Max level', num(4, { min: 1, max: 6 })),
      style: opt('List style', select([['-', 'Bullets'], ['1.', 'Numbered']], '-')), links: opt('Links', checkbox('Link to anchors', true)),
    };
    const inlineText = s => s.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[`*_~]/g, '').replace(/<[^>]+>/g, '').trim();
    const slug = s => s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    textTool(root, {
      sample: '# Project\n\n## Install\n\n## Usage\n\n### CLI\n\n### API\n\n## Usage\n\n## License\n', placeholder: 'Paste Markdown with headings…', inputLabel: 'Markdown', outputLabel: 'Table of contents', options: o,
      fn: (t, v) => {
        const min = Math.max(1, +v.min || 1), max = Math.min(6, +v.max || 6), seen = {}, items = []; let fence = null;
        for (const l of lines(t)) {
          const f = l.match(/^\s*(`{3,}|~{3,})/); if (f) { if (!fence) fence = f[1][0]; else if (f[1][0] === fence) fence = null; continue; }
          if (fence) continue;
          const m = l.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/); if (!m) continue;
          const text = inlineText(m[2]); let s = slug(text); const n = seen[s] = (seen[s] ?? -1) + 1; if (n) s += '-' + n;
          if (m[1].length >= min && m[1].length <= max) items.push({ lvl: m[1].length, text, s });
        }
        if (!items.length) return '(no headings found)';
        const base = Math.min(...items.map(i => i.lvl)), counters = [];
        return items.map(i => {
          const d = i.lvl - base; counters.length = d + 1; counters[d] = (counters[d] || 0) + 1;
          const bullet = v.style === '1.' ? counters[d] + '.' : '-';
          return '  '.repeat(d) + bullet + ' ' + (v.links ? `[${i.text}](#${i.s})` : i.text);
        }).join('\n');
      },
    });
  },

  'markdown-link-extractor'(root) {
    const sample = 'See [the docs](https://example.com/docs "Docs") and ![logo](https://example.com/logo.png).\nA reference link: [spec][1] and <https://auto.example.org>.\nBare: https://bare.example.net/path\n\n[1]: https://example.com/spec\n';
    liveTool(root, {
      sample, placeholder: 'Paste Markdown…', fileAccept: '.md,.markdown,.txt',
      render: (t) => {
        const rows = [], refs = {};
        for (const m of t.matchAll(/^\s{0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+["'(].*)?$/gm)) refs[m[1].toLowerCase()] = m[2];
        const used = new Set();
        const clean = t.replace(/```[\s\S]*?```/g, m => ' '.repeat(m.length));
        for (const m of clean.matchAll(/(!?)\[([^\]]*)\]\(\s*<?([^)\s>]+)>?(?:\s+["'][^)]*["'])?\s*\)/g)) { rows.push([m[1] ? 'Image' : 'Link', m[2] || '(empty)', m[3]]); used.add(m.index); }
        for (const m of clean.matchAll(/(!?)\[([^\]]+)\]\[([^\]]*)\]/g)) { const key = (m[3] || m[2]).toLowerCase(); rows.push([m[1] ? 'Image (ref)' : 'Link (ref)', m[2], refs[key] || `(undefined reference "${key}")`]); }
        for (const [k, v] of Object.entries(refs)) rows.push(['Definition', k, v]);
        for (const m of clean.matchAll(/<((?:https?|mailto|ftp):[^>\s]+)>/g)) rows.push(['Autolink', '', m[1]]);
        const stripped = clean.replace(/!?\[[^\]]*\]\([^)]*\)|<[^>]+>|^\s{0,3}\[[^\]]+\]:.*$/gm, ' ');
        for (const m of stripped.matchAll(/\bhttps?:\/\/[^\s<>"')\]]+/g)) rows.push(['Bare URL', '', m[0].replace(/[.,;:!?]+$/, '')]);
        const urls = [...new Set(rows.map(r => r[2]).filter(u => /^[a-z]+:|^\/|^#|^\.|^[\w-]+\./i.test(u)))];
        return [stats([['Total', rows.length], ['Links', rows.filter(r => r[0].startsWith('Link')).length], ['Images', rows.filter(r => r[0].startsWith('Image')).length], ['Unique URLs', urls.length]]),
          h('div', { style: { margin: '12px 0' } }, actions(copyBtn(() => urls.join('\n'), 'Copy unique URLs'), button('Download CSV', () => download(['Type,Text,URL', ...rows.map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(','))].join('\n'), 'links.csv', 'text/csv')))),
          rows.length ? table(['Type', 'Text', 'URL'], rows) : note('No links found.')];
      },
    });
  },

  'markdown-formatter'(root) {
    textTool(root, {
      sample: '#Title\nSome text   \n* item one\n+ item two\n\n\n\n##  Section\n1) first\n2) second\nText right after.\n```\ncode   stays\n```\n', placeholder: 'Paste Markdown…', inputLabel: 'Markdown', outputLabel: 'Formatted',
      options: { bullet: opt('Bullets', select([['-', '-'], ['*', '*'], ['+', '+']], '-')), blank: opt('Blank line around headings', checkbox('Blank line around headings', true)), emph: opt('Emphasis', checkbox('Use * for emphasis and ** for bold', false)) },
      fn: (t, o) => {
        const src = lines(t); const outp = []; let fence = false;
        for (let l of src) {
          if (/^\s*(```|~~~)/.test(l)) { fence = !fence; outp.push(l.trimEnd()); continue; }
          if (fence) { outp.push(l); continue; }
          l = l.replace(/[ \t]+$/, '');
          l = l.replace(/^(#{1,6})[ \t]*(?=\S)/, '$1 ').replace(/^(#{1,6}) +(.*?)(?: +#+)?$/, '$1 $2');
          l = l.replace(/^(\s*)[*+-]\s+(?![-*_]{2,}\s*$)/, `$1${o.bullet} `);
          l = l.replace(/^(\s*)(\d+)[)]\s+/, '$1$2. ');
          if (o.emph) l = l.replace(/__(.+?)__/g, '**$1**').replace(/(?<![\w_])_([^_\n]+)_(?![\w_])/g, '*$1*');
          outp.push(l);
        }
        let r = []; fence = false;
        for (let i = 0; i < outp.length; i++) {
          const l = outp[i];
          if (/^\s*(```|~~~)/.test(l)) fence = !fence;
          const isH = !fence && /^#{1,6} /.test(l);
          if (o.blank && isH && r.length && r[r.length - 1] !== '') r.push('');
          r.push(l);
          if (o.blank && isH && i + 1 < outp.length && outp[i + 1] !== '') r.push('');
        }
        const final = []; fence = false;
        for (const l of r) { if (/^\s*(```|~~~)/.test(l)) fence = !fence; if (!fence && l === '' && final[final.length - 1] === '') continue; final.push(l); }
        return final.join('\n').replace(/^\n+/, '').replace(/\n*$/, '\n');
      },
    });
  },

  'duplicate-word-finder'(root) {
    liveTool(root, {
      sample: 'This is is a sample sample text. The the quick brown fox jumps over the lazy dog, and the dog barks at the fox.',
      extra: { min: opt('Minimum word length', num(3, { min: 1, max: 20 })), stop: opt('Common', checkbox('Ignore common words (the, and, of…)', true)), minc: opt('Show words used at least', num(2, { min: 2 })) },
      render: (t, o) => {
        const doubles = [...t.matchAll(/(?<![\p{L}\p{N}'’])([\p{L}\p{N}'’]+)(\s+)\1(?![\p{L}\p{N}'’])/giu)];
        const w = wordsOf(t).map(x => x.toLowerCase()), freq = new Map();
        for (const x of w) { if (x.length < (+o.min || 1) || (o.stop && STOP.has(x))) continue; freq.set(x, (freq.get(x) || 0) + 1); }
        const top = [...freq].filter(([, c]) => c >= (+o.minc || 2)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 100);
        return [
          h('b', {}, `Accidental doubles (${doubles.length})`),
          doubles.length ? table(['Doubled', 'Context'], doubles.map(m => [m[0].replace(/\s+/g, ' '), '…' + t.slice(Math.max(0, m.index - 20), m.index + m[0].length + 20).replace(/\s+/g, ' ') + '…'])) : note('None found.'),
          h('div', { style: { marginTop: '16px' } }, h('b', {}, `Most repeated words (${top.length})`)),
          top.length ? table(['Word', 'Count', 'Share of words'], top.map(([k, c]) => [k, c, (100 * c / w.length).toFixed(1) + '%'])) : note('No word repeats at that threshold.'),
        ];
      },
    });
  },

  'repeated-phrase-finder'(root) {
    liveTool(root, {
      sample: 'We need to improve the user experience. Improving the user experience is our goal, and the user experience matters because the user experience drives growth.',
      extra: { min: opt('Min words', num(2, { min: 2, max: 10 })), max: opt('Max words', num(6, { min: 2, max: 12 })), minc: opt('Min repeats', num(2, { min: 2 })), stop: opt('Common', checkbox('Skip phrases made only of common words', true)) },
      render: (t, o) => {
        const w = wordsOf(t).map(x => x.toLowerCase()), lo = Math.max(2, +o.min || 2), hi = Math.max(lo, +o.max || 6), mc = Math.max(2, +o.minc || 2);
        const found = [];
        for (let n = hi; n >= lo; n--) {
          const m = new Map();
          for (let i = 0; i + n <= w.length; i++) { const p = w.slice(i, i + n); if (o.stop && p.every(x => STOP.has(x))) continue; const k = p.join(' '); m.set(k, (m.get(k) || 0) + 1); }
          for (const [k, c] of m) if (c >= mc && !found.some(f => f.c >= c && (' ' + f.k + ' ').includes(' ' + k + ' '))) found.push({ k, c, n });
        }
        found.sort((a, b) => b.c * b.n - a.c * a.n || a.k.localeCompare(b.k));
        return [h('p', { class: 'note' }, `${found.length} repeated phrase${found.length === 1 ? '' : 's'} (${w.length} words analysed)`), found.length ? table(['Phrase', 'Words', 'Times used'], found.slice(0, 100).map(f => [f.k, f.n, f.c])) : note('No repeated phrases at these settings.')];
      },
    });
  },

  'shuffle-lines'(root) {
    textTool(root, { sample: 'one\ntwo\nthree\nfour\nfive', live: false, placeholder: 'One item per line…', options: { empty: opt('Empty', checkbox('Drop empty lines', true)) },
      fn: (t, o) => { const l = lines(t).filter(x => !o.empty || x.trim()); for (let i = l.length - 1; i > 0; i--) { const j = randInt(0, i);[l[i], l[j]] = [l[j], l[i]]; } return l.join('\n'); } });
  },

  'trim-whitespace'(root) {
    textTool(root, { sample: '   indented line   \n\ttabbed line\t\n  both sides  \n', options: { mode: opt('Trim', select([['both', 'Both ends of each line'], ['start', 'Start of each line'], ['end', 'End of each line']], 'both')), whole: opt('Whole', checkbox('Also trim blank lines at start and end', true)) },
      fn: (t, o) => { let l = lines(t).map(x => o.mode === 'both' ? x.trim() : o.mode === 'start' ? x.trimStart() : x.trimEnd()); let s = l.join('\n'); if (o.whole) s = s.replace(/^\s*\n/, '').replace(/\n\s*$/, ''); return s; } });
  },

  'remove-extra-spaces'(root) {
    textTool(root, { sample: 'Too    many   spaces ,  here .\n\n\n\n   Indented   line.', options: { sp: opt('Spaces', checkbox('Collapse repeated spaces and tabs', true)), tr: opt('Trim', checkbox('Trim each line', true)), bl: opt('Blank', checkbox('Collapse multiple blank lines', true)), pu: opt('Punct', checkbox('Remove space before punctuation', true)), nb: opt('Nbsp', checkbox('Convert non-breaking spaces', true)) },
      fn: (t, o) => {
        if (o.nb) t = t.replace(/[  -   　]/g, ' ');
        let l = lines(t);
        if (o.sp) l = l.map(x => x.replace(/^(\s*)(.*)$/, (m, a, b) => (o.tr ? '' : a) + b.replace(/[ \t]{2,}/g, ' ')));
        if (o.tr) l = l.map(x => x.trim());
        if (o.pu) l = l.map(x => x.replace(/\s+([,.;:!?])/g, '$1'));
        let s = l.join('\n'); if (o.bl) s = s.replace(/\n{3,}/g, '\n\n'); return s;
      } });
  },

  'strip-html-tags'(root) {
    textTool(root, { sample: '<div><h1>Title</h1><p>Hello <b>world</b> &amp; friends.<br>Second line</p><script>alert(1)</script></div>', inputLabel: 'HTML', outputLabel: 'Plain text', placeholder: 'Paste HTML…',
      options: { br: opt('Breaks', checkbox('Keep line breaks between blocks', true)) }, fn: (t, o) => stripTags(t, o.br) });
  },

  'smart-quotes'(root) {
    textTool(root, { sample: '“Smart” quotes and ‘single’ ones — it’s easy… right?', options: { dash: opt('Dashes', checkbox('Also convert en/em dashes to hyphens', false)), ell: opt('Ellipsis', checkbox('Also convert … to three dots', false)), nb: opt('Spaces', checkbox('Also convert non-breaking spaces', false)) },
      fn: (t, o) => { t = t.replace(/[‘’‚‛′ʼ]/g, "'").replace(/[“”„‟″«»]/g, '"'); if (o.dash) t = t.replace(/[–—−]/g, '-'); if (o.ell) t = t.replace(/…/g, '...'); if (o.nb) t = t.replace(/[  ]/g, ' '); return t; } });
  },

  'sentence-counter'(root) {
    counter(root, {
      sample: 'This is the first sentence. Here is a second, slightly longer one! Is this the third? Yes.',
      render: (t) => {
        const s = sentencesOf(t), counts = s.map(x => wordsOf(x).length), w = counts.reduce((a, b) => a + b, 0), r = readability(t);
        return [stats([['Sentences', s.length], ['Words', w], ['Avg words / sentence', s.length ? (w / s.length).toFixed(1) : '-'], ['Shortest', counts.length ? Math.min(...counts) + ' words' : '-'], ['Longest', counts.length ? Math.max(...counts) + ' words' : '-'],
          ['Reading ease', r.ease == null ? '-' : r.ease.toFixed(0) + ' · ' + easeLabel(r.ease)], ['Grade level', r.grade == null ? '-' : Math.max(0, r.grade).toFixed(1)]]),
          s.length ? h('div', { style: { marginTop: '12px' } }, table(['#', 'Sentence', 'Words'], s.slice(0, 200).map((x, i) => [i + 1, x, counts[i]]))) : ''];
      },
    });
  },

  'paragraph-counter'(root) {
    counter(root, {
      sample: 'First paragraph of the text.\n\nSecond paragraph, a bit longer than the first one.\n\nThird.',
      render: (t) => {
        const p = paragraphsOf(t), c = p.map(x => wordsOf(x).length), w = c.reduce((a, b) => a + b, 0);
        return [stats([['Paragraphs', p.length], ['Words', w], ['Avg words / paragraph', p.length ? (w / p.length).toFixed(1) : '-'], ['Longest', c.length ? Math.max(...c) + ' words' : '-'], ['Shortest', c.length ? Math.min(...c) + ' words' : '-']]),
          p.length ? h('div', { style: { marginTop: '12px' } }, table(['#', 'Starts with', 'Words', 'Sentences'], p.slice(0, 200).map((x, i) => [i + 1, x.length > 70 ? x.slice(0, 70) + '…' : x, c[i], sentencesOf(x).length]))) : ''];
      },
    });
  },

  'line-counter'(root) {
    counter(root, {
      sample: 'first line\n\nthird line is the longest line here\n   \nlast',
      render: (t) => {
        const l = t === '' ? [] : lines(t), blank = l.filter(x => !x.trim()).length;
        let longest = 0, at = 0; l.forEach((x, i) => { if (x.length > longest) { longest = x.length; at = i + 1; } });
        const nonBlank = l.length - blank;
        return stats([['Lines', l.length], ['Non-blank', nonBlank], ['Blank', blank], ['Longest line', longest ? `${longest} chars (line ${at})` : '-'], ['Avg line length', nonBlank ? (l.filter(x => x.trim()).reduce((a, x) => a + x.length, 0) / nonBlank).toFixed(1) : '-'], ['Characters', [...t].length]]);
      },
    });
  },

  'fancy-text-generator'(root) {
    const inp = textarea({ value: 'Fancy text', rows: 3, placeholder: 'Type your text…' });
    const list = h('div', { style: { display: 'grid', gap: '8px', marginTop: '14px' } });
    const run = () => {
      const t = inp.value || 'Fancy text';
      clear(list).append(...STYLES.map(([name, f]) => { const o = f(t); return h('div', { class: 'panel', style: { padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '12px' } },
        h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { class: 'note' }, name), h('div', { style: { fontSize: '18px', wordBreak: 'break-word' } }, o)), button('Copy', () => copy(o))); }));
    };
    inp.addEventListener('input', run);
    root.append(field('Your text', inp, 'Works with plain letters and digits. Other characters are kept as they are.'), list); run();
  },

  'bold-text-generator'(root) {
    styleTool(root, { variants: [['Bold', 'Bold serif'], ['Sans bold', 'Bold sans'], ['Bold italic', 'Bold italic serif'], ['Sans bold italic', 'Bold italic sans'], ['Bold script', 'Bold script'], ['Bold fraktur', 'Bold fraktur']], def: 'Bold', label: 'Style' });
  },
  'italic-text-generator'(root) {
    styleTool(root, { variants: [['Italic', 'Italic serif'], ['Sans italic', 'Italic sans'], ['Bold italic', 'Bold italic serif'], ['Sans bold italic', 'Bold italic sans']], def: 'Sans italic' });
  },
  'cursive-text-generator'(root) {
    styleTool(root, { variants: [['Script', 'Script'], ['Bold script', 'Bold script'], ['Fraktur', 'Fraktur (gothic)'], ['Bold fraktur', 'Bold fraktur']], def: 'Script' });
  },
  'strikethrough-text'(root) {
    styleTool(root, { variants: [['Strikethrough', 'Strikethrough'], ['Short strike', 'Short strike'], ['Slash through', 'Slash through'], ['Underline', 'Underline'], ['Double underline', 'Double underline'], ['Overline', 'Overline']], def: 'Strikethrough', sample: 'Strike this text out' });
  },
  'upside-down-text'(root) {
    const o = { flip: opt('Flip', checkbox('Reverse the order too (reads correctly when turned)', true)) };
    textTool(root, { sample: 'Flip this text upside down', options: o, outputLabel: 'Upside-down text', fn: (t, v) => { const cs = [...t]; if (v.flip) cs.reverse(); return cs.map(c => MAPS.upsideDown[c] ?? MAPS.upsideDown[c.toLowerCase()] ?? c).join(''); } });
  },
  'small-caps-text'(root) {
    textTool(root, { sample: 'Small caps text looks like this', options: { keep: opt('Capitals', checkbox('Keep first letters of sentences as capitals', false)) },
      fn: (t, o) => [...t].map((c, i, a) => { if (o.keep && /\p{Lu}/u.test(c)) return c; return MAPS.smallCaps[c.toLowerCase()] ?? c; }).join('') });
  },
  'bubble-text'(root) {
    const s = opt('Style', select([['Circled', 'Circled'], ['Circled (filled)', 'Filled circles'], ['Squared', 'Squared'], ['Squared (filled)', 'Filled squares'], ['Parenthesized', 'Parenthesized']], 'Circled'));
    const fns = Object.fromEntries(STYLES);
    textTool(root, { sample: 'Bubble text 123', options: { s }, fn: (t, o) => fns[o.s](t) });
  },

  'fancy-to-plain-text'(root) {
    textTool(root, { sample: '𝐇𝐞𝐥𝐥𝐨 𝓦𝓸𝓻𝓵𝓭, Ⓒⓘⓡⓒⓛⓔⓓ ＦＵＬＬＷＩＤＴＨ ᴀɴᴅ s̶t̶r̶i̶k̶e̶', placeholder: 'Paste fancy Unicode text…', inputLabel: 'Fancy text', outputLabel: 'Plain text',
      options: { flip: opt('Flip', checkbox('Un-flip upside-down text (reverse order)', false)) },
      fn: (t, o) => fancyToPlain(t, o.flip && hasFlipped(t)) });
  },

  'text-redactor'(root) {
    const kinds = Object.fromEntries(Object.entries(REDACT).map(([k, v]) => [k, opt(v[0], checkbox(v[0], k !== 'name' && k !== 'ip'))]));
    const style = opt('Replace with', select([['block', '████ (same length)'], ['label', '[EMAIL] labels'], ['redacted', '[REDACTED]']], 'block'));
    const custom = opt('Also redact these words (comma separated)', input({ placeholder: 'Acme Corp, Project X' }));
    const info = h('p', { class: 'note' });
    textTool(root, {
      sample: 'Contact Jane Doe at jane.doe@example.com or +1 (415) 555-0132.\nCard: 4111 1111 1111 1111. SSN 123-45-6789. See https://example.com/private.',
      placeholder: 'Paste text to redact…', outputLabel: 'Redacted', options: { ...kinds, style, custom },
      fn: (t, o) => {
        const counts = []; const rep = (m, label) => o.style === 'block' ? m.replace(/[^\s]/g, '█') : o.style === 'label' ? `[${label}]` : '[REDACTED]';
        for (const [k, [name, re, label, test]] of Object.entries(REDACT)) {
          if (!o[k]) continue; let n = 0;
          t = t.replace(new RegExp(re.source, re.flags), m => { if (test && !test(m)) return m; n++; return rep(m, label); });
          if (n) counts.push(`${n} ${name.toLowerCase().split(' (')[0]}`);
        }
        const words = o.custom.split(',').map(x => x.trim()).filter(Boolean);
        if (words.length) { let n = 0; t = t.replace(new RegExp(words.map(escRe).join('|'), 'gi'), m => { n++; return rep(m, 'REDACTED'); }); if (n) counts.push(`${n} custom`); }
        info.textContent = counts.length ? 'Redacted: ' + counts.join(', ') : 'Nothing matched';
        return t;
      },
    });
    root.append(info, note('Pattern based: review the result before sharing. Nothing leaves your browser.'));
  },

  'encrypt-text'(root) {
    const pw = opt('Password', input({ type: 'password', placeholder: 'Choose a strong password' }));
    textTool(root, { live: false, placeholder: 'Message to encrypt…', inputLabel: 'Message', outputLabel: 'Encrypted (Base64)', options: { pw }, fn: (t, o) => encryptText(t, o.pw) });
    root.append(note('AES-256-GCM with a key derived from your password (PBKDF2-SHA256, 200,000 iterations). Output is Base64 of salt + IV + ciphertext. Lose the password and the message is gone for good.'));
  },
  'decrypt-text'(root) {
    const pw = opt('Password', input({ type: 'password', placeholder: 'The password used to encrypt' }));
    textTool(root, { live: false, placeholder: 'Paste the encrypted Base64 text…', inputLabel: 'Encrypted (Base64)', outputLabel: 'Message', options: { pw }, fn: (t, o) => decryptText(t, o.pw) });
    root.append(note('Works with text made by Encrypt Text on this site: AES-256-GCM, PBKDF2-SHA256 with 200,000 iterations.'));
  },
};
