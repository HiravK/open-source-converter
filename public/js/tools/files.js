// File tools. Everything runs locally in the browser; files are never uploaded.
import { h, panel, row, field, num, checkbox, select, input, button, copyBtn, actions, kv, table, stats, fileDrop, download, fmtBytes, fmt, baseName, ext, errorBox, busy, note, clear, sleep, bufToHex } from '../ui.js';
import { lib } from '../libs.js';

/* ================= shared helpers ================= */
const relPath = (f) => f.webkitRelativePath || f.name;
const hex = (buf) => bufToHex(buf);
async function digest(algo, buf) { return hex(await crypto.subtle.digest(algo, buf)); }
const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8); return ((c ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0'); }
const bar = (pct, label) => h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: '140px' } }, h('div', { style: { background: 'var(--accent)', height: '8px', borderRadius: '4px', width: Math.max(2, Math.min(100, pct)) + '%', minWidth: '2px', flex: '0 0 auto', maxWidth: '120px' } }), label ? h('span', { class: 'note' }, label) : '');
const pctStr = (a, b) => b ? (a / b * 100).toFixed(1) + '%' : '0%';
const when = (ms) => ms ? new Date(ms).toLocaleString() : '-';
const CATS = {
  Images: 'png jpg jpeg gif webp avif bmp tif tiff svg ico heic heif raw cr2 nef psd ai eps',
  Video: 'mp4 mov mkv avi webm wmv flv m4v mpg mpeg 3gp ts',
  Audio: 'mp3 wav flac aac ogg opus m4a wma aiff mid midi',
  Documents: 'pdf doc docx xls xlsx ppt pptx odt ods odp txt md rtf csv tsv epub pages numbers key',
  Code: 'js mjs ts tsx jsx json html htm css scss py rb php java c cpp h cs go rs swift kt sh sql xml yml yaml toml lock vue',
  Archives: 'zip rar 7z tar gz bz2 xz zst iso dmg',
  Fonts: 'ttf otf woff woff2',
  Executables: 'exe dll msi apk app bin so dylib jar',
};
const CAT_OF = Object.fromEntries(Object.entries(CATS).flatMap(([k, v]) => v.split(' ').map(e => [e, k])));
const catOf = (e) => CAT_OF[e] || 'Other';
const entriesOf = (files) => [...files].map(f => ({ file: f, path: relPath(f), name: f.name, size: f.size, ext: ext(f.name) || '(none)', mtime: f.lastModified }));
async function readAll(file) { if (file.size > 1.5 * 1024 ** 3) throw new Error(file.name + ' is larger than 1.5 GB, which this in-browser tool cannot process in one piece.'); return await file.arrayBuffer(); }

/* ---- file type detection by magic bytes ---- */
const MAGIC = [
  ['PNG image', 'png', 'image/png', 0, '89504e470d0a1a0a'], ['JPEG image', 'jpg,jpeg,jpe,jfif', 'image/jpeg', 0, 'ffd8ff'],
  ['GIF image', 'gif', 'image/gif', 0, '474946383761'], ['GIF image', 'gif', 'image/gif', 0, '474946383961'],
  ['TIFF image', 'tif,tiff', 'image/tiff', 0, '49492a00'], ['TIFF image', 'tif,tiff', 'image/tiff', 0, '4d4d002a'],
  ['Windows icon', 'ico', 'image/x-icon', 0, '00000100'], ['Windows cursor', 'cur', 'image/x-icon', 0, '00000200'],
  ['Photoshop document', 'psd', 'image/vnd.adobe.photoshop', 0, '38425053'], ['JPEG 2000 image', 'jp2', 'image/jp2', 0, '0000000c6a502020'],
  ['PDF document', 'pdf', 'application/pdf', 0, '25504446'], ['PostScript', 'ps,eps,ai', 'application/postscript', 0, '25215053'],
  ['RAR archive', 'rar', 'application/vnd.rar', 0, '526172211a07'], ['7-Zip archive', '7z', 'application/x-7z-compressed', 0, '377abcaf271c'],
  ['Gzip archive', 'gz,tgz', 'application/gzip', 0, '1f8b'], ['Bzip2 archive', 'bz2', 'application/x-bzip2', 0, '425a68'],
  ['XZ archive', 'xz', 'application/x-xz', 0, 'fd377a585a00'], ['Zstandard archive', 'zst', 'application/zstd', 0, '28b52ffd'],
  ['Microsoft Cabinet', 'cab', 'application/vnd.ms-cab-compressed', 0, '4d534346'], ['TAR archive', 'tar', 'application/x-tar', 257, '7573746172'],
  ['Ogg media', 'ogg,oga,ogv,opus', 'application/ogg', 0, '4f676753'], ['FLAC audio', 'flac', 'audio/flac', 0, '664c6143'],
  ['MIDI audio', 'mid,midi', 'audio/midi', 0, '4d546864'], ['FLV video', 'flv', 'video/x-flv', 0, '464c5601'],
  ['Windows Media (ASF)', 'wmv,wma,asf', 'video/x-ms-asf', 0, '3026b2758e66cf11'], ['MPEG program stream', 'mpg,mpeg', 'video/mpeg', 0, '000001ba'],
  ['ELF executable', 'elf,so,o,bin', 'application/x-elf', 0, '7f454c46'], ['Mach-O binary', 'dylib,o', 'application/x-mach-binary', 0, 'cffaedfe'], ['Mach-O binary', 'dylib,o', 'application/x-mach-binary', 0, 'feedfacf'],
  ['Mach-O binary', 'dylib,o', 'application/x-mach-binary', 0, 'cefaedfe'], ['Mach-O binary', 'dylib,o', 'application/x-mach-binary', 0, 'feedface'],
  ['Java class or Mach-O universal binary', 'class', 'application/java-vm', 0, 'cafebabe'], ['WebAssembly module', 'wasm', 'application/wasm', 0, '0061736d'],
  ['SQLite database', 'sqlite,sqlite3,db', 'application/vnd.sqlite3', 0, '53514c69746520666f726d6174203300'],
  ['OpenType font', 'otf', 'font/otf', 0, '4f54544f'], ['TrueType font', 'ttf', 'font/ttf', 0, '0001000000'], ['WOFF font', 'woff', 'font/woff', 0, '774f4646'], ['WOFF2 font', 'woff2', 'font/woff2', 0, '774f4632'],
  ['Microsoft Office (legacy OLE)', 'doc,xls,ppt,msi,msg', 'application/x-ole-storage', 0, 'd0cf11e0a1b11ae1'], ['Rich Text Format', 'rtf', 'application/rtf', 0, '7b5c72746631'],
  ['Windows executable', 'exe,dll,sys,scr', 'application/vnd.microsoft.portable-executable', 0, '4d5a'], ['Apple property list (binary)', 'plist', 'application/x-plist', 0, '62706c6973743030'],
  ['PCAP capture', 'pcap', 'application/vnd.tcpdump.pcap', 0, 'd4c3b2a1'], ['PCAP-NG capture', 'pcapng', 'application/x-pcapng', 0, '0a0d0d0a'],
  ['ID3-tagged MP3 audio', 'mp3', 'audio/mpeg', 0, '494433'], ['Matroska / WebM video', 'mkv,webm,mka', 'video/x-matroska', 0, '1a45dfa3'],
  ['Apple disk image', 'dmg', 'application/x-apple-diskimage', 0, '7801730d626260'], ['AIFF audio', 'aif,aiff', 'audio/aiff', 8, '41494646'],
];
const FTYP = { heic: ['HEIC image', 'heic,heif', 'image/heic'], heix: ['HEIC image', 'heic,heif', 'image/heic'], mif1: ['HEIF image', 'heif,heic', 'image/heif'], avif: ['AVIF image', 'avif', 'image/avif'], 'M4A ': ['M4A audio', 'm4a', 'audio/mp4'], 'M4B ': ['M4B audiobook', 'm4b', 'audio/mp4'], 'qt  ': ['QuickTime video', 'mov', 'video/quicktime'], 'M4V ': ['M4V video', 'm4v,mp4', 'video/x-m4v'], '3gp4': ['3GPP video', '3gp', 'video/3gpp'], '3gp5': ['3GPP video', '3gp', 'video/3gpp'], crx3: ['Canon CR3 raw', 'cr3', 'image/x-canon-cr3'] };
const ZIPLIKE = 'zip,jar,apk,docx,xlsx,pptx,odt,ods,odp,epub,xpi,crx,whl,ipa,nupkg,vsix,kmz,aab,war';
const hasBytes = (b, off, hx) => { for (let i = 0; i < hx.length / 2; i++) if (b[off + i] !== parseInt(hx.substr(i * 2, 2), 16)) return false; return off + hx.length / 2 <= b.length; };
const ascii = (b, from, to) => String.fromCharCode(...b.subarray(from, Math.min(to, b.length)));
function looksText(b) {
  const n = Math.min(b.length, 4096); if (!n) return false;
  let bad = 0; for (let i = 0; i < n; i++) { const c = b[i]; if (c === 0) return false; if (c < 9 || (c > 13 && c < 32)) bad++; }
  if (bad / n > 0.02) return false;
  try { new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(0, n)); return true; } catch { return n === b.length ? false : /^[\x09\x0a\x0d\x20-\x7e]*$/.test(ascii(b, 0, n)); }
}
function detectType(b) {
  const r = (a) => ({ name: a[0], exts: a[1].split(','), mime: a[2], via: 'magic bytes' });
  if (b.length < 2) return b.length ? { name: 'Tiny file', exts: [], mime: 'application/octet-stream', via: 'size' } : { name: 'Empty file', exts: [], mime: 'application/x-empty', via: 'size' };
  if (hasBytes(b, 0, '52494646') && b.length >= 12) { const t = ascii(b, 8, 12); return t === 'WEBP' ? r(['WebP image', 'webp', 'image/webp']) : t === 'WAVE' ? r(['WAV audio', 'wav', 'audio/wav']) : t === 'AVI ' ? r(['AVI video', 'avi', 'video/x-msvideo']) : r(['RIFF container (' + t.trim() + ')', '', 'application/octet-stream']); }
  if (b.length >= 12 && ascii(b, 4, 8) === 'ftyp') { const br = ascii(b, 8, 12), f = FTYP[br]; return f ? r(f) : r(['MP4 video', 'mp4,m4v,m4a,mov', 'video/mp4']); }
  if (hasBytes(b, 0, '1a45dfa3')) return /webm/.test(ascii(b, 0, 64)) ? r(['WebM video', 'webm', 'video/webm']) : r(['Matroska video', 'mkv,mka', 'video/x-matroska']);
  if (hasBytes(b, 0, '424d') && b.length > 14 && b[6] === 0 && b[7] === 0 && b[8] === 0 && b[9] === 0) return r(['BMP image', 'bmp', 'image/bmp']);
  if (hasBytes(b, 0, '504b0304') || hasBytes(b, 0, '504b0506')) {
    const t = ascii(b, 0, 65536);
    const z = (n, e, m) => ({ name: n, exts: [e], mime: m, via: 'ZIP structure' });
    if (t.includes('word/')) return z('Word document (DOCX)', 'docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
    if (t.includes('xl/')) return z('Excel workbook (XLSX)', 'xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    if (t.includes('ppt/')) return z('PowerPoint presentation (PPTX)', 'pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation');
    if (t.includes('application/epub+zip')) return z('EPUB e-book', 'epub', 'application/epub+zip');
    if (t.includes('application/vnd.oasis.opendocument.text')) return z('OpenDocument text', 'odt', 'application/vnd.oasis.opendocument.text');
    if (t.includes('application/vnd.oasis.opendocument.spreadsheet')) return z('OpenDocument spreadsheet', 'ods', 'application/vnd.oasis.opendocument.spreadsheet');
    if (t.includes('application/vnd.oasis.opendocument.presentation')) return z('OpenDocument presentation', 'odp', 'application/vnd.oasis.opendocument.presentation');
    if (t.includes('AndroidManifest.xml')) return z('Android package (APK)', 'apk', 'application/vnd.android.package-archive');
    if (t.includes('META-INF/MANIFEST.MF')) return z('Java archive (JAR)', 'jar', 'application/java-archive');
    return { name: 'ZIP archive', exts: ZIPLIKE.split(','), mime: 'application/zip', via: 'magic bytes' };
  }
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return r(['AAC audio (ADTS)', 'aac', 'audio/aac']);
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && ((b[1] >> 1) & 3) !== 0) return r(['MP3 audio', 'mp3', 'audio/mpeg']);
  for (const m of MAGIC) if (hasBytes(b, m[3], m[4])) return r(m);
  if (b[0] === 0xff && b[1] === 0xfe) return { name: 'Text (UTF-16 LE with BOM)', exts: ['txt'], mime: 'text/plain', via: 'byte-order mark' };
  if (b[0] === 0xfe && b[1] === 0xff) return { name: 'Text (UTF-16 BE with BOM)', exts: ['txt'], mime: 'text/plain', via: 'byte-order mark' };
  if (looksText(b)) {
    const t = new TextDecoder('utf-8').decode(b.subarray(0, 4096)).replace(/^﻿/, ''), s = t.trimStart(), low = s.slice(0, 400).toLowerCase();
    const tx = (n, e, m) => ({ name: n, exts: e.split(','), mime: m, via: 'text analysis' });
    if (s.startsWith('#!')) return tx('Script (shebang)', 'sh,py,rb,pl,js,bash,zsh', 'text/x-script');
    if (low.startsWith('<?xml')) return /<svg[\s>]/.test(low + t.slice(0, 2000)) ? tx('SVG image', 'svg', 'image/svg+xml') : tx('XML document', 'xml,plist,xsd,rss,atom,xhtml', 'application/xml');
    if (/^<svg[\s>]/.test(low)) return tx('SVG image', 'svg', 'image/svg+xml');
    if (low.startsWith('<!doctype html') || low.startsWith('<html') || /<(head|body|div|script)[\s>]/.test(low)) return tx('HTML document', 'html,htm', 'text/html');
    if (/^[\[{]/.test(s) && /["}\]]/.test(s)) { try { JSON.parse(t.length < 4096 ? t : 'null'); return tx('JSON data', 'json,map', 'application/json'); } catch { if (/^\{\s*"/.test(s) || /^\[\s*[\{"\d]/.test(s)) return tx('JSON data (looks like)', 'json', 'application/json'); } }
    if (/^%PDF/.test(s)) return tx('PDF document', 'pdf', 'application/pdf');
    if (/^(BEGIN:VCARD|BEGIN:VCALENDAR)/i.test(s)) return tx(/VCARD/i.test(s.slice(0, 20)) ? 'vCard contact' : 'iCalendar file', 'vcf,ics', 'text/calendar');
    if (/^-----BEGIN [A-Z ]+-----/.test(s)) return tx('PEM-encoded key or certificate', 'pem,crt,key,cer', 'application/x-pem-file');
    if (/^[^\n,]+(,[^\n,]*){2,}\n/.test(s)) return tx('Text, probably CSV', 'csv,txt', 'text/csv');
    return tx('Plain text', 'txt,md,log,csv,ini,cfg,conf,yml,yaml,toml,js,py,css,c,h,java', 'text/plain');
  }
  return { name: 'Unknown binary data', exts: [], mime: 'application/octet-stream', via: 'no known signature' };
}
async function headBytes(file, n = 262144) { return new Uint8Array(await file.slice(0, n).arrayBuffer()); }
function extVerdict(file, det) {
  const e = ext(file.name);
  if (!det.exts.length || det.via === 'size') return null;
  if (!e) return { ok: true, text: 'No file extension. Contents look like ' + det.name + '.' };
  if (det.name === 'Plain text' || det.via === 'text analysis') return { ok: true, text: 'Text-based file; the extension “.' + e + '” is plausible.' };
  return det.exts.includes(e) ? { ok: true, text: 'Extension “.' + e + '” matches the contents.' } : { ok: false, text: 'Extension “.' + e + '” does not match. The contents look like ' + det.name + ' (usually .' + det.exts[0] + ').' };
}
function hexDump(b, n = 128) {
  const lines = [];
  for (let i = 0; i < Math.min(n, b.length); i += 16) {
    const sl = b.subarray(i, Math.min(i + 16, b.length));
    lines.push(i.toString(16).padStart(6, '0') + '  ' + [...sl].map(x => x.toString(16).padStart(2, '0')).join(' ').padEnd(47) + '  ' + [...sl].map(x => x >= 32 && x < 127 ? String.fromCharCode(x) : '.').join(''));
  }
  return lines.join('\n');
}

/* ---- ZIP helpers ---- */
async function openZip(file) { const JSZip = await lib.jszip(); return JSZip.loadAsync(file); }
function zipList(zip) {
  const out = [];
  zip.forEach((path, e) => out.push({ path, dir: e.dir, size: e._data && e._data.uncompressedSize != null ? e._data.uncompressedSize : null, csize: e._data && e._data.compressedSize != null ? e._data.compressedSize : null, date: e.date, entry: e }));
  return out;
}
const IMG_EXT = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'avif'];
const TXT_EXT = ['txt', 'md', 'json', 'csv', 'html', 'htm', 'css', 'js', 'xml', 'yml', 'yaml', 'log', 'ini', 'py', 'ts', 'sh', 'tsv', 'toml', 'svg'];
function zipOpenUI(root, { browser }) {
  const res = h('div'), err = errorBox(), status = h('p', { class: 'note' });
  root.append(fileDrop({ accept: '.zip,.jar,.apk,.docx,.xlsx,.pptx,.odt,.ods,.odp,.epub,.xpi,.whl,.kmz,application/zip', label: browser ? 'Drop a ZIP (or DOCX, XLSX, EPUB…) to look inside' : 'Drop a ZIP file to open it', onFiles: async ([f]) => {
    clear(res); err.textContent = ''; status.textContent = 'Reading archive…';
    try {
      const zip = await openZip(f), all = zipList(zip), files = all.filter(x => !x.dir);
      const totalU = files.reduce((s, x) => s + (x.size || 0), 0), totalC = files.reduce((s, x) => s + (x.csize || 0), 0);
      const filter = input({ placeholder: 'Filter by name…' }), tbody = h('div'), prev = h('div');
      const draw = () => {
        const q = filter.value.toLowerCase(), list = all.filter(x => !q || x.path.toLowerCase().includes(q));
        clear(tbody).append(table(['Path', 'Size', 'Packed', 'Modified', ''], list.slice(0, 1000).map(x => [
          x.path, x.dir ? 'folder' : fmtBytes(x.size), x.dir || x.csize == null ? '' : fmtBytes(x.csize), x.date ? x.date.toLocaleString() : '',
          x.dir ? '' : h('span', {}, ...[(IMG_EXT.includes(ext(x.path)) || TXT_EXT.includes(ext(x.path))) ? button('View', async () => {
            const e = ext(x.path); clear(prev);
            if (IMG_EXT.includes(e)) { const b = await x.entry.async('blob'), u = URL.createObjectURL(new Blob([b], { type: e === 'svg' ? 'image/svg+xml' : 'image/' + (e === 'jpg' ? 'jpeg' : e) })); prev.append(panel(h('b', {}, x.path), h('img', { src: u, style: { maxWidth: '100%', maxHeight: '360px', display: 'block', marginTop: '8px' } }))); }
            else { const t = await x.entry.async('string'); prev.append(panel(h('b', {}, x.path + (t.length > 20000 ? '  (first 20,000 characters)' : '')), h('pre', { class: 'out' }, t.slice(0, 20000)))); }
          }, 'sm') : null, button('Download', async () => download(await x.entry.async('blob'), x.path.split('/').pop()), 'sm')])])));
        if (list.length > 1000) tbody.append(note('Showing the first 1,000 of ' + list.length + ' entries. Use the filter to narrow down.'));
      };
      filter.addEventListener('input', draw);
      const extractAll = button('Download every file (one by one)', async () => { for (const x of files.slice(0, 200)) { download(await x.entry.async('blob'), x.path.split('/').pop()); await sleep(250); } });
      res.append(panel(stats([['Files', files.length], ['Folders', all.length - files.length], ['Uncompressed', fmtBytes(totalU)], ['Packed', totalC ? fmtBytes(totalC) : '-'], ['Saved', totalU && totalC ? Math.round((1 - totalC / totalU) * 100) + '%' : '-']]),
        row(field('Filter', filter)), browser ? '' : h('div', { style: { marginTop: '12px' } }, actions(extractAll)), browser ? '' : note('Your browser may ask permission to download multiple files. Archives with a password are not supported.')), tbody, prev);
      draw(); status.textContent = f.name + ' · ' + fmtBytes(f.size);
    } catch (e) { status.textContent = ''; err.textContent = 'Could not read that as a ZIP archive. ' + (e.message || ''); }
  } }), status, err, res);
}
function zipCreateUI(root) {
  const items = []; const list = h('div', { class: 'files' }), err = errorBox(), status = h('p', { class: 'note' });
  const name = input({ value: 'archive' }), level = select([['0', 'Store only (no compression)'], ['3', 'Fast'], ['6', 'Normal'], ['9', 'Maximum']], '6');
  const draw = () => {
    clear(list);
    items.slice(0, 500).forEach((it, i) => list.append(h('div', {}, h('span', {}, it.path), h('span', {}, h('span', { class: 'note' }, fmtBytes(it.file.size) + ' '), button('Remove', () => { items.splice(i, 1); draw(); }, 'sm')))));
    if (items.length > 500) list.append(note('…and ' + (items.length - 500) + ' more'));
    status.textContent = items.length ? items.length + ' files, ' + fmtBytes(items.reduce((s, x) => s + x.file.size, 0)) + ' in total' : '';
  };
  const add = (files) => { for (const f of files) { const p = relPath(f); if (!items.some(x => x.path === p && x.file.size === f.size)) items.push({ file: f, path: p }); } draw(); };
  const go = button('Create ZIP', null, 'primary');
  go.onclick = busy(go, async () => {
    if (!items.length) throw new Error('Add some files first');
    const JSZip = await lib.jszip(), zip = new JSZip();
    for (const it of items) zip.file(it.path, it.file, { date: new Date(it.file.lastModified || Date.now()) });
    const lv = +level.value, blob = await zip.generateAsync({ type: 'blob', compression: lv ? 'DEFLATE' : 'STORE', compressionOptions: { level: lv || 1 } }, (m) => { status.textContent = 'Compressing… ' + Math.round(m.percent) + '%'; });
    download(blob, (name.value.trim() || 'archive').replace(/\.zip$/i, '') + '.zip'); status.textContent = 'Created ' + fmtBytes(blob.size) + ' ZIP.';
  }, err);
  root.append(h('div', { class: 'cols' }, fileDrop({ multiple: true, label: 'Add files', onFiles: add }), fileDrop({ directory: true, label: 'Add a folder (keeps its structure)', onFiles: add })), list, status,
    panel(row(field('Archive name', name), field('Compression', level)), h('div', { style: { marginTop: '12px' } }, actions(go, button('Clear', () => { items.length = 0; draw(); })))), err);
}

/* ---- folder scanning UI shared by analyzer / overview ---- */
function folderInput(root, onScan, label = 'Choose a folder') {
  const err = errorBox();
  root.append(h('div', { class: 'cols' }, fileDrop({ directory: true, label, onFiles: (fs) => run(fs) }), fileDrop({ multiple: true, label: 'Or choose individual files', onFiles: (fs) => run(fs) })), err);
  const run = async (fs) => { err.textContent = ''; try { await onScan(entriesOf(fs)); } catch (e) { err.textContent = e.message || String(e); } };
}
const rootOf = (p) => p.split('/')[0];
const depthOf = (p) => p.split('/').length - 1;

/* ---- encryption ---- */
const MAGIC_ENC = new TextEncoder().encode('CVTENC01'), ITER = 600000;
async function deriveKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
const eqBytes = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export default {
  'file-inspector'(root) {
    const res = h('div'), err = errorBox(), status = h('p', { class: 'note' });
    root.append(fileDrop({ onFiles: async ([f]) => {
      clear(res); err.textContent = ''; status.textContent = 'Reading…';
      try {
        const head = await headBytes(f, 512), det = detectType(await headBytes(f)), verdict = extVerdict(f, det);
        const rows = [['Name', f.name], ['Size', fmtBytes(f.size) + ' (' + f.size.toLocaleString() + ' bytes)'], ['Type reported by browser', f.type || '-'], ['Detected type', det.name + ' (' + det.mime + ')'], ['Detected by', det.via],
          ['Extension check', verdict ? h('span', { class: verdict.ok ? 'ok' : 'error' }, verdict.text) : '-'], ['Last modified', when(f.lastModified)]];
        res.append(panel(kv(rows)));
        if (f.size <= 1.5 * 1024 ** 3) {
          status.textContent = 'Hashing…'; await sleep(10);
          const buf = await f.arrayBuffer(), u8 = new Uint8Array(buf);
          res.append(panel(h('b', {}, 'Checksums'), kv([['SHA-256', h('span', { class: 'mono' }, await digest('SHA-256', buf))], ['SHA-1', h('span', { class: 'mono' }, await digest('SHA-1', buf))], ['SHA-512', h('span', { class: 'mono', style: { wordBreak: 'break-all' } }, await digest('SHA-512', buf))], ['CRC-32', h('span', { class: 'mono' }, crc32(u8))]])));
        } else res.append(note('Checksums skipped: the file is larger than 1.5 GB.'));
        res.append(panel(h('b', {}, 'First bytes (hex)'), h('pre', { class: 'out' }, hexDump(head, 128))));
        status.textContent = '';
      } catch (e) { status.textContent = ''; err.textContent = e.message; }
    } }), status, err, res);
  },

  'file-type-detector'(root) {
    const res = h('div'), err = errorBox();
    root.append(fileDrop({ multiple: true, label: 'Drop one or more files to identify them', onFiles: async (files) => {
      clear(res); err.textContent = '';
      try {
        const rows = [];
        for (const f of files) { const det = await headBytes(f).then(detectType), v = extVerdict(f, det); rows.push([f.name, fmtBytes(f.size), det.name, det.mime, v ? h('span', { class: v.ok ? 'ok' : 'error' }, v.ok ? 'Matches' : 'Mismatch: ' + (det.exts[0] ? '.' + det.exts[0] : '?')) : '-']); }
        res.append(panel(table(['File', 'Size', 'Detected type', 'MIME', 'Extension'], rows)), note('Detection reads the file’s leading bytes (magic numbers) and, for ZIP-based formats, the entries inside. Mismatches can mean a renamed file, a download that was saved wrongly, or a disguised file.'));
      } catch (e) { err.textContent = e.message; }
    } }), err, res);
  },

  'zip-tool'(root) {
    const openBox = h('div'), makeBox = h('div');
    root.append(panel(h('b', {}, 'Open or extract a ZIP')), openBox, panel(h('b', {}, 'Create a ZIP')), makeBox);
    zipOpenUI(openBox, { browser: false }); zipCreateUI(makeBox);
  },
  'zip-create'(root) { zipCreateUI(root); },
  'zip-browser'(root) { zipOpenUI(root, { browser: true }); },

  'file-size-analyzer'(root) {
    const res = h('div');
    folderInput(root, async (es) => {
      clear(res);
      const total = es.reduce((s, e) => s + e.size, 0), byFolder = new Map(), byExt = new Map();
      for (const e of es) {
        const parts = e.path.split('/'), key = parts.length > 2 ? parts[1] : parts.length === 2 ? '(files at top level)' : '(selected files)';
        const a = byFolder.get(key) || { n: 0, s: 0 }; a.n++; a.s += e.size; byFolder.set(key, a);
        const b = byExt.get(e.ext) || { n: 0, s: 0 }; b.n++; b.s += e.size; byExt.set(e.ext, b);
      }
      const sorted = (m) => [...m.entries()].sort((a, b) => b[1].s - a[1].s);
      const big = [...es].sort((a, b) => b.size - a.size).slice(0, 25);
      res.append(panel(stats([['Files', es.length.toLocaleString()], ['Total size', fmtBytes(total)], ['Average file', fmtBytes(es.length ? total / es.length : 0)], ['Largest file', fmtBytes(big[0] ? big[0].size : 0)]])),
        panel(h('b', {}, 'Space by folder (first level)'), table(['Folder', 'Files', 'Size', 'Share'], sorted(byFolder).slice(0, 30).map(([k, v]) => [k, v.n.toLocaleString(), fmtBytes(v.s), bar(v.s / (total || 1) * 100, pctStr(v.s, total))]))),
        panel(h('b', {}, 'Space by file type'), table(['Type', 'Files', 'Size', 'Share'], sorted(byExt).slice(0, 20).map(([k, v]) => ['.' + k, v.n.toLocaleString(), fmtBytes(v.s), bar(v.s / (total || 1) * 100, pctStr(v.s, total))]))),
        panel(h('b', {}, 'Largest files'), table(['File', 'Size'], big.map(e => [e.path, fmtBytes(e.size)]))),
        actions(button('Copy summary', () => navigator.clipboard.writeText(sorted(byFolder).map(([k, v]) => k + '\t' + fmtBytes(v.s)).join('\n')))));
    }, 'Choose a folder to analyze');
    root.append(res, note('Your files are only read in this browser tab, never uploaded.'));
  },

  'folder-inspector'(root) {
    const res = h('div');
    folderInput(root, async (es) => {
      clear(res);
      const total = es.reduce((s, e) => s + e.size, 0), dirs = new Set(), byExt = new Map(), byCat = new Map();
      let deepest = 0, empty = 0, hidden = 0, oldest = null, newest = null;
      for (const e of es) {
        const p = e.path.split('/'); for (let i = 1; i < p.length; i++) dirs.add(p.slice(0, i).join('/'));
        deepest = Math.max(deepest, p.length - 1); if (!e.size) empty++; if (p.some(x => x.startsWith('.'))) hidden++;
        if (e.mtime && (!oldest || e.mtime < oldest.mtime)) oldest = e; if (e.mtime && (!newest || e.mtime > newest.mtime)) newest = e;
        const a = byExt.get(e.ext) || { n: 0, s: 0 }; a.n++; a.s += e.size; byExt.set(e.ext, a);
        const c = catOf(e.ext), b = byCat.get(c) || { n: 0, s: 0 }; b.n++; b.s += e.size; byCat.set(c, b);
      }
      const sorted = (m) => [...m.entries()].sort((a, b) => b[1].n - a[1].n);
      res.append(panel(stats([['Files', es.length.toLocaleString()], ['Folders', dirs.size.toLocaleString()], ['Total size', fmtBytes(total)], ['Deepest level', deepest], ['Empty files', empty], ['Hidden files', hidden]])),
        panel(h('b', {}, 'By category'), table(['Category', 'Files', 'Size', 'Share of files'], sorted(byCat).map(([k, v]) => [k, v.n.toLocaleString(), fmtBytes(v.s), bar(v.n / es.length * 100, pctStr(v.n, es.length))]))),
        panel(h('b', {}, 'By file type'), table(['Type', 'Files', 'Size', 'Share of files'], sorted(byExt).slice(0, 40).map(([k, v]) => ['.' + k, v.n.toLocaleString(), fmtBytes(v.s), bar(v.n / es.length * 100, pctStr(v.n, es.length))]))),
        panel(kv([['Oldest file', oldest ? oldest.path + '  (' + when(oldest.mtime) + ')' : '-'], ['Newest file', newest ? newest.path + '  (' + when(newest.mtime) + ')' : '-']])));
    }, 'Choose a folder to inspect');
    root.append(res);
  },

  'duplicate-files'(root) {
    const res = h('div'), status = h('p', { class: 'note' });
    folderInput(root, async (es) => {
      clear(res);
      const bySize = new Map(); for (const e of es) { if (!e.size) continue; (bySize.get(e.size) || bySize.set(e.size, []).get(e.size)).push(e); }
      const cand = [...bySize.values()].filter(g => g.length > 1), todo = cand.reduce((s, g) => s + g.length, 0), groups = new Map(); let done = 0, failed = [];
      for (const g of cand) for (const e of g) {
        status.textContent = 'Hashing ' + (++done) + ' of ' + todo + ' candidate files…';
        try { const k = e.size + ':' + await digest('SHA-256', await readAll(e.file)); (groups.get(k) || groups.set(k, []).get(k)).push(e); } catch { failed.push(e.path); }
        if (done % 10 === 0) await sleep(0);
      }
      status.textContent = '';
      const dups = [...groups.values()].filter(g => g.length > 1).sort((a, b) => b[0].size * (b.length - 1) - a[0].size * (a.length - 1));
      const wasted = dups.reduce((s, g) => s + g[0].size * (g.length - 1), 0);
      res.append(panel(stats([['Files scanned', es.length.toLocaleString()], ['Duplicate groups', dups.length], ['Extra copies', dups.reduce((s, g) => s + g.length - 1, 0)], ['Space wasted', fmtBytes(wasted)]])));
      if (!dups.length) res.append(note('No duplicates found. Files are compared by SHA-256 of their contents, so names and dates do not matter.'));
      for (const g of dups) res.append(panel(h('b', {}, g.length + ' identical files, ' + fmtBytes(g[0].size) + ' each (' + fmtBytes(g[0].size * (g.length - 1)) + ' reclaimable)'), h('div', { class: 'files' }, g.map((e, i) => h('div', {}, h('span', {}, e.path), h('span', { class: 'note' }, (i === 0 ? 'oldest ' : '') + when(e.mtime)))))));
      if (dups.length) res.append(actions(copyBtn(() => dups.map(g => g.map(e => e.path).join('\n')).join('\n\n'), 'Copy all duplicate paths')));
      if (failed.length) res.append(note('Could not read: ' + failed.join(', ')));
    }, 'Choose a folder to scan for duplicates');
    root.append(status, res, note('Nothing is deleted or uploaded; browsers cannot delete files from a web page, so this lists the duplicates for you to review.'));
  },

  'file-compare'(root) {
    const a = { f: null }, b = { f: null }, res = h('div'), err = errorBox();
    const la = h('p', { class: 'note' }, 'No file chosen'), lb = h('p', { class: 'note' }, 'No file chosen');
    const run = async () => {
      if (!a.f || !b.f) return; clear(res); err.textContent = '';
      try {
        const [x, y] = await Promise.all([readAll(a.f), readAll(b.f)]), ua = new Uint8Array(x), ub = new Uint8Array(y);
        const [ha, hb] = [await digest('SHA-256', x), await digest('SHA-256', y)], n = Math.min(ua.length, ub.length);
        let first = -1, diff = 0; for (let i = 0; i < n; i++) if (ua[i] !== ub[i]) { if (first < 0) first = i; diff++; }
        const same = ha === hb;
        res.append(panel(h('div', { class: 'big ' + (same ? 'ok' : 'error') }, same ? 'Identical: every byte matches' : 'The files are different'),
          kv([['File A', a.f.name + ' · ' + fmtBytes(ua.length)], ['File B', b.f.name + ' · ' + fmtBytes(ub.length)], ['SHA-256 A', h('span', { class: 'mono', style: { wordBreak: 'break-all' } }, ha)], ['SHA-256 B', h('span', { class: 'mono', style: { wordBreak: 'break-all' } }, hb)],
            ['Size difference', ua.length === ub.length ? 'Same size' : fmtBytes(Math.abs(ua.length - ub.length)) + ' (' + (ua.length > ub.length ? 'A' : 'B') + ' is larger)'],
            ['Differing bytes', same ? '0' : fmt(diff + Math.abs(ua.length - ub.length), 0) + ' of ' + fmt(Math.max(ua.length, ub.length), 0) + ' (' + ((diff + Math.abs(ua.length - ub.length)) / Math.max(ua.length, ub.length) * 100).toFixed(2) + '%)'],
            ['First difference at', same ? '-' : (first >= 0 ? first : n) + ' (0x' + (first >= 0 ? first : n).toString(16) + ')']])));
        if (!same) { const at = Math.max(0, (first >= 0 ? first : n) - 16) & ~15; res.append(panel(h('b', {}, 'Around the first difference'), h('p', { class: 'note' }, 'File A'), h('pre', { class: 'out' }, hexDump(ua.subarray(at, at + 48), 48).replace(/^[0-9a-f]{6}/gm, (m) => (at + parseInt(m, 16)).toString(16).padStart(6, '0'))), h('p', { class: 'note' }, 'File B'), h('pre', { class: 'out' }, hexDump(ub.subarray(at, at + 48), 48).replace(/^[0-9a-f]{6}/gm, (m) => (at + parseInt(m, 16)).toString(16).padStart(6, '0'))))); }
      } catch (e) { err.textContent = e.message; }
    };
    root.append(h('div', { class: 'cols' }, h('div', {}, fileDrop({ label: 'File A', onFiles: ([f]) => { a.f = f; la.textContent = f.name + ' · ' + fmtBytes(f.size); run(); } }), la), h('div', {}, fileDrop({ label: 'File B', onFiles: ([f]) => { b.f = f; lb.textContent = f.name + ' · ' + fmtBytes(f.size); run(); } }), lb)), err, res);
  },

  'batch-rename'(root) {
    let files = []; const err = errorBox(), prevBox = h('div'), status = h('p', { class: 'note' });
    const pattern = input({ value: '{name}-{n}.{ext}' }), find = input({ placeholder: 'Find (optional)' }), repl = input({ placeholder: 'Replace with' }), regex = checkbox('Regular expression', false);
    const casing = select([['keep', 'Keep case'], ['lower', 'lowercase'], ['upper', 'UPPERCASE'], ['title', 'Title Case'], ['kebab', 'kebab-case'], ['snake', 'snake_case']], 'keep');
    const start = num(1, { min: 0, step: 1 }), pad = num(2, { min: 1, max: 8, step: 1 }), sortBy = select([['name', 'Name'], ['date', 'Date modified'], ['size', 'Size'], ['none', 'As added']], 'name');
    const words = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9À-￿]+/).filter(Boolean);
    const applyCase = (s, m) => m === 'lower' ? s.toLowerCase() : m === 'upper' ? s.toUpperCase() : m === 'title' ? s.replace(/\w\S*/g, w => w[0].toUpperCase() + w.slice(1).toLowerCase()) : m === 'kebab' ? words(s).join('-').toLowerCase() : m === 'snake' ? words(s).join('_').toLowerCase() : s;
    const compute = () => {
      const list = [...files]; if (sortBy.value === 'name') list.sort((x, y) => x.name.localeCompare(y.name, undefined, { numeric: true })); else if (sortBy.value === 'date') list.sort((x, y) => x.lastModified - y.lastModified); else if (sortBy.value === 'size') list.sort((x, y) => x.size - y.size);
      let re = null; if (find.value) { try { re = regex.box.checked ? new RegExp(find.value, 'g') : null; } catch { throw new Error('That regular expression is not valid'); } }
      const used = new Map(), out = [];
      list.forEach((f, i) => {
        const e = ext(f.name), base = baseName(f.name), n = String(+start.value + i).padStart(+pad.value || 1, '0'), d = new Date(f.lastModified || Date.now());
        let nm = base; if (find.value) nm = re ? nm.replace(re, repl.value) : nm.split(find.value).join(repl.value);
        nm = applyCase(nm, casing.value);
        let res = pattern.value.replaceAll('{name}', nm).replaceAll('{n}', n).replaceAll('{ext}', e).replaceAll('{date}', d.toISOString().slice(0, 10)).replaceAll('{index}', String(i + 1));
        if (!e) res = res.replace(/\.$/, '');
        res = res.replace(/[\\/:*?"<>|]/g, '_').trim() || 'file';
        const key = res.toLowerCase(), c = used.get(key) || 0; used.set(key, c + 1);
        if (c) res = res.replace(/(\.[^.]*)?$/, (m) => ' (' + (c + 1) + ')' + (m || ''));
        out.push({ file: f, from: f.name, to: res });
      });
      return out;
    };
    const draw = () => {
      clear(prevBox); err.textContent = '';
      if (!files.length) return;
      try { const r = compute(); prevBox.append(table(['Original', 'New name'], r.slice(0, 200).map(x => [x.from, h('b', {}, x.to)]))); if (r.length > 200) prevBox.append(note('Preview shows the first 200 of ' + r.length + ' files.')); } catch (e) { err.textContent = e.message; }
    };
    for (const c of [pattern, find, repl, regex, casing, start, pad, sortBy]) { c.addEventListener('input', draw); c.addEventListener('change', draw); }
    const go = button('Download renamed files as ZIP', null, 'primary');
    go.onclick = busy(go, async () => {
      if (!files.length) throw new Error('Add some files first');
      const r = compute(), JSZip = await lib.jszip(), zip = new JSZip();
      for (const x of r) zip.file(x.to, x.file);
      download(await zip.generateAsync({ type: 'blob', compression: 'STORE' }, (m) => { status.textContent = 'Zipping… ' + Math.round(m.percent) + '%'; }), 'renamed-files.zip'); status.textContent = 'Done. ' + r.length + ' files renamed.';
    }, err);
    root.append(fileDrop({ multiple: true, label: 'Drop files to rename', onFiles: (fs) => { files = files.concat(fs); status.textContent = files.length + ' files'; draw(); } }),
      panel(row(field('New name pattern', pattern, '{name} {n} {ext} {date} {index}'), field('Start number', start), field('Digits', pad), field('Order', sortBy)),
        h('div', { style: { height: '10px' } }), row(field('Find in name', find), field('Replace with', repl), regex, field('Letter case', casing)),
        h('div', { style: { marginTop: '12px' } }, actions(go, button('Clear', () => { files = []; status.textContent = ''; draw(); })))), status, err, prevBox,
      note('Files are renamed as copies inside a ZIP; your originals are never touched (browsers cannot rename files on disk).'));
  },

  'encrypt-file'(root) {
    const pw = input({ type: 'password', placeholder: 'Password' }), pw2 = input({ type: 'password', placeholder: 'Repeat password' }), show = checkbox('Show passwords', false);
    show.box.addEventListener('change', () => { pw.type = pw2.type = show.checked ? 'text' : 'password'; });
    let file = null; const err = errorBox(), status = h('p', { class: 'note' }), info = h('p', { class: 'note' });
    const go = button('Encrypt and download', null, 'primary');
    go.onclick = busy(go, async () => {
      if (!file) throw new Error('Choose a file first');
      if (pw.value.length < 8) throw new Error('Use a password of at least 8 characters');
      if (pw.value !== pw2.value) throw new Error('The two passwords do not match');
      status.textContent = 'Reading file…'; const data = new Uint8Array(await readAll(file));
      const salt = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12)), hdr = new Uint8Array(40);
      hdr.set(MAGIC_ENC, 0); new DataView(hdr.buffer).setUint32(8, ITER); hdr.set(salt, 12); hdr.set(iv, 28);
      const nm = new TextEncoder().encode(file.name).slice(0, 1000), plain = new Uint8Array(2 + nm.length + data.length);
      new DataView(plain.buffer).setUint16(0, nm.length); plain.set(nm, 2); plain.set(data, 2 + nm.length);
      status.textContent = 'Deriving key (this takes a moment on purpose)…'; await sleep(20);
      const key = await deriveKey(pw.value, salt, ITER); status.textContent = 'Encrypting…';
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: hdr }, key, plain));
      const out = new Uint8Array(hdr.length + ct.length); out.set(hdr, 0); out.set(ct, hdr.length);
      download(new Blob([out], { type: 'application/octet-stream' }), file.name + '.enc'); status.textContent = 'Done. Encrypted file: ' + fmtBytes(out.length) + '. Keep your password safe: it cannot be recovered.';
    }, err);
    root.append(fileDrop({ label: 'Drop the file to encrypt', onFiles: ([f]) => { file = f; info.textContent = f.name + ' · ' + fmtBytes(f.size); status.textContent = ''; } }), info,
      panel(row(field('Password', pw), field('Repeat password', pw2), show), h('div', { style: { marginTop: '12px' } }, actions(go))), status, err,
      note('AES-256-GCM with a key derived from your password using PBKDF2-SHA256 (' + ITER.toLocaleString() + ' iterations) and a random salt and nonce. The original file name is encrypted too. Everything happens in your browser. If you forget the password, the file cannot be opened by anyone. Decrypt with the Decrypt File tool.'));
  },

  'decrypt-file'(root) {
    const pw = input({ type: 'password', placeholder: 'Password' }), show = checkbox('Show password', false);
    show.box.addEventListener('change', () => { pw.type = show.checked ? 'text' : 'password'; });
    let file = null; const err = errorBox(), status = h('p', { class: 'note' }), info = h('p', { class: 'note' });
    const go = button('Decrypt and download', null, 'primary');
    go.onclick = busy(go, async () => {
      if (!file) throw new Error('Choose an .enc file first');
      if (!pw.value) throw new Error('Enter the password');
      const buf = new Uint8Array(await readAll(file));
      if (buf.length < 40 + 16 + 2 || !eqBytes(buf.subarray(0, 8), MAGIC_ENC)) throw new Error('This is not a file made by Encrypt File (header not recognised).');
      const iter = new DataView(buf.buffer, buf.byteOffset).getUint32(8);
      if (iter < 100000 || iter > 20000000) throw new Error('The file header looks damaged.');
      const hdr = buf.slice(0, 40), salt = buf.slice(12, 28), iv = buf.slice(28, 40);
      status.textContent = 'Deriving key…'; await sleep(20);
      const key = await deriveKey(pw.value, salt, iter); let plain;
      status.textContent = 'Decrypting…';
      try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: hdr }, key, buf.subarray(40))); }
      catch { throw new Error('Wrong password, or the file is damaged or has been modified.'); }
      const nl = new DataView(plain.buffer).getUint16(0), name = new TextDecoder().decode(plain.subarray(2, 2 + nl)) || file.name.replace(/\.enc$/i, '') || 'decrypted';
      download(new Blob([plain.subarray(2 + nl)], { type: 'application/octet-stream' }), name); status.textContent = 'Done. Restored “' + name + '”.';
    }, err);
    root.append(fileDrop({ accept: '.enc', label: 'Drop the .enc file', onFiles: ([f]) => { file = f; info.textContent = f.name + ' · ' + fmtBytes(f.size); status.textContent = ''; } }), info,
      panel(row(field('Password', pw), show), h('div', { style: { marginTop: '12px' } }, actions(go))), status, err, note('Works with files created by the Encrypt File tool on this site.'));
  },
};
