// Lazy loaders for third-party libraries. Pinned versions, loaded only when a tool needs them.
// Use: const { PDFDocument } = await lib.pdfLib();
const cache = {};
const once = (key, fn) => () => (cache[key] ||= fn().catch(e => { delete cache[key]; throw new Error('Could not load ' + key + ' (offline?)'); }));
const esm = (spec) => import(/* @vite-ignore */ 'https://esm.sh/' + spec);
export function script(src, globalName) {
  return new Promise((res, rej) => {
    if (globalName && window[globalName]) return res(window[globalName]);
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = () => res(globalName ? window[globalName] : true); s.onerror = () => rej(new Error('Failed to load ' + src));
    document.head.append(s);
  });
}
export const lib = {
  pdfLib: once('pdf-lib', () => esm('pdf-lib@1.17.1')),
  pdfjs: once('pdfjs', async () => {
    const m = await import('https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.min.mjs');
    m.GlobalWorkerOptions.workerSrc = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs';
    return m;
  }),
  jszip: once('jszip', async () => (await esm('jszip@3.10.1')).default),
  marked: once('marked', async () => (await esm('marked@15.0.7')).marked),
  turndown: once('turndown', async () => (await esm('turndown@7.2.0')).default),
  yaml: once('js-yaml', () => esm('js-yaml@4.1.0')),
  xlsx: once('sheetjs', () => import('https://cdn.sheetjs.com/xlsx-0.20.3/package/xlsx.mjs')),
  papa: once('papaparse', async () => (await esm('papaparse@5.5.2')).default),
  qrcode: once('qrcode', async () => (await esm('qrcode@1.5.4')).default),
  jsQR: once('jsqr', async () => (await esm('jsqr@1.4.0')).default),
  jsbarcode: once('jsbarcode', async () => (await esm('jsbarcode@3.11.6')).default),
  exifr: once('exifr', async () => (await esm('exifr@7.1.3')).default),
  mammoth: once('mammoth', () => script('https://cdn.jsdelivr.net/npm/mammoth@1.8.0/mammoth.browser.min.js', 'mammoth')),
  sqlFormatter: once('sql-formatter', () => esm('sql-formatter@15.4.10')),
  prettier: once('prettier', async () => {
    const [p, html, css, babel, estree, postcss, md, yaml] = await Promise.all([
      esm('prettier@3.4.2/standalone'), esm('prettier@3.4.2/plugins/html'), esm('prettier@3.4.2/plugins/postcss'),
      esm('prettier@3.4.2/plugins/babel'), esm('prettier@3.4.2/plugins/estree'), esm('prettier@3.4.2/plugins/postcss'),
      esm('prettier@3.4.2/plugins/markdown'), esm('prettier@3.4.2/plugins/yaml')]);
    return { format: (code, parser) => p.format(code, { parser, plugins: [html, css, babel, estree, postcss, md, yaml] }) };
  }),
  terser: once('terser', () => esm('terser@5.37.0')),
  diff: once('diff', () => esm('diff@7.0.0')),
  svgo: once('svgo', () => import('https://cdn.jsdelivr.net/npm/svgo@3.3.2/dist/svgo.browser.js')),
  cronstrue: once('cronstrue', async () => (await esm('cronstrue@2.52.0')).default),
  gifenc: once('gifenc', () => esm('gifenc@1.0.3')),
  gifuct: once('gifuct', () => esm('gifuct-js@2.1.2')),
  jose: once('jose', () => esm('jose@5.9.6')),
  otpauth: once('otpauth', () => esm('otpauth@9.3.6')),
  html2canvas: once('html2canvas', async () => (await esm('html2canvas@1.4.1')).default),
  chart: once('chart.js', async () => { const m = await esm('chart.js@4.4.7/auto'); return m.default || m.Chart; }),
  bgRemoval: once('background-removal', () => import('https://cdn.jsdelivr.net/npm/@imgly/background-removal@1.5.5/+esm')),
  fontkit: once('fontkit', async () => (await esm('fontkit@2.0.4')).default),
  pdfFontkit: once('@pdf-lib/fontkit', async () => (await esm('@pdf-lib/fontkit@1.1.1')).default),
  /** ffmpeg.wasm (single-thread core, ~30 MB download first time). Returns a loaded FFmpeg instance. */
  ffmpeg: once('ffmpeg', async () => {
    const { FFmpeg } = await import('/vendor/ffmpeg/index.js');
    const { toBlobURL } = await import('/vendor/ffutil/index.js');
    const base = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';
    const ff = new FFmpeg();
    await ff.load({ coreURL: await toBlobURL(base + '/ffmpeg-core.js', 'text/javascript'), wasmURL: await toBlobURL(base + '/ffmpeg-core.wasm', 'application/wasm') });
    return ff;
  }),
};

/**
 * Run an ffmpeg command on one or more input files. Returns a Blob of the output.
 * inputs: [{name, file}] ; args: ffmpeg args array (excluding the leading 'ffmpeg') ; output: filename
 * onProgress(0..1) optional.
 */
export async function runFFmpeg(inputs, args, output, mime, onProgress) {
  const ff = await lib.ffmpeg();
  const { fetchFile } = await import('/vendor/ffutil/index.js');
  const prog = ({ progress }) => onProgress && onProgress(Math.max(0, Math.min(1, progress)));
  ff.on('progress', prog);
  try {
    for (const i of inputs) await ff.writeFile(i.name, await fetchFile(i.file));
    const code = await ff.exec(args);
    if (code !== 0) throw new Error('ffmpeg failed (code ' + code + ')');
    const data = await ff.readFile(output);
    return new Blob([data.buffer], { type: mime || 'application/octet-stream' });
  } finally {
    ff.off('progress', prog);
    for (const i of inputs) await ff.deleteFile(i.name).catch(() => {});
    await ff.deleteFile(output).catch(() => {});
  }
}

/** Render every page of a PDF (ArrayBuffer) to canvases. scale: 1 = 72dpi. */
export async function pdfToCanvases(buf, scale = 1.5, pages) {
  const pdfjs = await lib.pdfjs();
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buf.slice ? buf.slice(0) : buf) }).promise;
  const out = [];
  const list = pages || Array.from({ length: doc.numPages }, (_, i) => i + 1);
  for (const n of list) {
    const page = await doc.getPage(n); const vp = page.getViewport({ scale });
    const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    out.push(c);
  }
  return out;
}
/** Encode an AudioBuffer as 16-bit PCM WAV Blob. */
export function audioBufferToWav(ab) {
  const ch = ab.numberOfChannels, rate = ab.sampleRate, len = ab.length * ch * 2 + 44;
  const buf = new ArrayBuffer(len), v = new DataView(buf); let p = 0;
  const w = (s) => { for (const c of s) v.setUint8(p++, c.charCodeAt(0)); };
  w('RIFF'); v.setUint32(p, len - 8, true); p += 4; w('WAVE'); w('fmt '); v.setUint32(p, 16, true); p += 4;
  v.setUint16(p, 1, true); p += 2; v.setUint16(p, ch, true); p += 2; v.setUint32(p, rate, true); p += 4;
  v.setUint32(p, rate * ch * 2, true); p += 4; v.setUint16(p, ch * 2, true); p += 2; v.setUint16(p, 16, true); p += 2;
  w('data'); v.setUint32(p, len - 44, true); p += 4;
  const data = []; for (let c = 0; c < ch; c++) data.push(ab.getChannelData(c));
  for (let i = 0; i < ab.length; i++) for (let c = 0; c < ch; c++) { const s = Math.max(-1, Math.min(1, data[c][i])); v.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true); p += 2; }
  return new Blob([buf], { type: 'audio/wav' });
}
/** Decode an audio File into an AudioBuffer. */
export async function decodeAudio(file) {
  const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(2, 44100, 44100);
  return await ctx.decodeAudioData(await file.arrayBuffer());
}

/** Embed Noto Sans (regular + bold) into a pdf-lib document; it covers ₹, €, accents and most scripts.
 *  Returns { font, bold, unicode } and falls back to Helvetica if the font can't load. */
export async function pdfFonts(doc) {
  const { StandardFonts } = await lib.pdfLib();
  try {
    doc.registerFontkit(await lib.pdfFontkit());
    const [r, b] = await Promise.all(['/fonts/NotoSans-Regular.ttf', '/fonts/NotoSans-Bold.ttf'].map(u => fetch(u).then(x => { if (!x.ok) throw new Error('font'); return x.arrayBuffer(); })));
    return { font: await doc.embedFont(r, { subset: true }), bold: await doc.embedFont(b, { subset: true }), unicode: true };
  } catch {
    return { font: await doc.embedFont(StandardFonts.Helvetica), bold: await doc.embedFont(StandardFonts.HelveticaBold), unicode: false };
  }
}
