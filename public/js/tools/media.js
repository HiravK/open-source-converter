// Audio & video tools. Everything runs in the browser (Web Audio, canvas, MediaRecorder, ffmpeg.wasm).
import { h, panel, row, field, num, checkbox, select, range, color, input, button, actions, kv, stats, fileDrop, download, fmtBytes, baseName, ext, errorBox, busy, note, clear, canvas, canvasToBlob, loadImage, onLeave, sleep } from '../ui.js';
import { lib, runFFmpeg, audioBufferToWav, decodeAudio } from '../libs.js';

/* ================= shared helpers ================= */
const ACtx = () => window.AudioContext || window.webkitAudioContext;
const OCtx = () => window.OfflineAudioContext || window.webkitOfflineAudioContext;
const ENGINE_NOTE = 'Video processing runs entirely in your browser with ffmpeg.wasm. The first run downloads the engine (about 30 MB, then cached) and can be slow for long or large videos.';
const fmtTime = (s) => { if (!isFinite(s)) return '-'; const m = Math.floor(s / 60); const sec = s - m * 60; return m + ':' + sec.toFixed(2).padStart(5, '0'); };
const clampN = (v, lo, hi, d) => { v = parseFloat(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d; };
const dB = (x) => x > 0 ? 20 * Math.log10(x) : -Infinity;
const fmtDb = (x) => isFinite(x) ? x.toFixed(1) + ' dBFS' : '-inf dBFS';

function newBuffer(chs, rate) {
  if (!chs.length || !chs[0].length) throw new Error('The result would be empty');
  const ab = new AudioBuffer({ numberOfChannels: chs.length, length: chs[0].length, sampleRate: rate });
  chs.forEach((d, i) => ab.copyToChannel(d, i));
  return ab;
}
const chansOf = (ab) => Array.from({ length: ab.numberOfChannels }, (_, i) => ab.getChannelData(i));
const mapCh = (ab, fn) => newBuffer(chansOf(ab).map(fn), ab.sampleRate);
function mixMono(ab) {
  const c = chansOf(ab), n = ab.length, o = new Float32Array(n);
  for (const d of c) for (let i = 0; i < n; i++) o[i] += d[i] / c.length;
  return o;
}
function levels(ab) {
  let peak = 0, sum = 0, cnt = 0;
  for (const d of chansOf(ab)) for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > peak) peak = a; sum += d[i] * d[i]; cnt++; }
  return { peak, rms: Math.sqrt(sum / Math.max(1, cnt)) };
}

function wavEncode(ab, bits = 16) {
  if (bits === 16) return audioBufferToWav(ab);
  const ch = ab.numberOfChannels, n = ab.length, rate = ab.sampleRate, bps = bits / 8, dataLen = n * ch * bps;
  const buf = new ArrayBuffer(44 + dataLen), v = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + dataLen, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, bits === 32 ? 3 : 1, true); v.setUint16(22, ch, true); v.setUint32(24, rate, true);
  v.setUint32(28, rate * ch * bps, true); v.setUint16(32, ch * bps, true); v.setUint16(34, bits, true);
  ws(36, 'data'); v.setUint32(40, dataLen, true);
  const d = chansOf(ab); let p = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const s = Math.max(-1, Math.min(1, d[c][i]));
    if (bits === 24) { const q = Math.round(s < 0 ? s * 0x800000 : s * 0x7fffff); v.setUint8(p, q & 255); v.setUint8(p + 1, (q >> 8) & 255); v.setUint8(p + 2, (q >> 16) & 255); p += 3; }
    else { v.setFloat32(p, d[c][i], true); p += 4; }
  }
  return new Blob([buf], { type: 'audio/wav' });
}

/** Decode with the browser; fall back to ffmpeg for formats Web Audio cannot read. */
async function decodeAny(file, status) {
  try { return await decodeAudio(file); }
  catch (e) {
    if (status) status('The browser could not decode this directly, trying ffmpeg (first run downloads about 30 MB)…');
    const inName = 'in.' + (ext(file.name).replace(/[^a-z0-9]/g, '') || 'bin');
    const wav = await runFFmpeg([{ name: inName, file }], ['-i', inName, '-vn', '-acodec', 'pcm_s16le', 'out.wav'], 'out.wav', 'audio/wav');
    return await decodeAudio(wav);
  }
}
async function resampleBuf(ab, rate) {
  if (ab.sampleRate === rate) return ab;
  const ctx = new (OCtx())(ab.numberOfChannels, Math.max(1, Math.ceil(ab.length * rate / ab.sampleRate)), rate);
  const s = ctx.createBufferSource(); s.buffer = ab; s.connect(ctx.destination); s.start();
  return await ctx.startRendering();
}
async function decodeAt(file, rate, status) {
  try {
    const ctx = new (OCtx())(2, 1024, rate);
    return await ctx.decodeAudioData(await file.arrayBuffer());
  } catch { return resampleBuf(await decodeAny(file, status), rate); }
}

/* ---- container sniffing: sample rate, channels, tags where knowable ---- */
function id3Frames(buf, start, end, ver) {
  const tags = {}, names = { TIT2: 'Title', TPE1: 'Artist', TALB: 'Album', TYER: 'Year', TDRC: 'Year', TCON: 'Genre', TRCK: 'Track', TPE2: 'Album artist' };
  let p = start;
  while (p + 10 < end && buf[p] !== 0) {
    const id = String.fromCharCode(buf[p], buf[p + 1], buf[p + 2], buf[p + 3]);
    const sz = ver === 4 ? ((buf[p + 4] & 127) << 21) | ((buf[p + 5] & 127) << 14) | ((buf[p + 6] & 127) << 7) | (buf[p + 7] & 127)
      : ((buf[p + 4] << 24) | (buf[p + 5] << 16) | (buf[p + 6] << 8) | buf[p + 7]) >>> 0;
    if (sz <= 0 || p + 10 + sz > end) break;
    if (names[id] && !tags[names[id]]) {
      const enc = buf[p + 10], body = buf.subarray(p + 11, p + 10 + sz);
      const label = enc === 1 ? (body[0] === 0xfe ? 'utf-16be' : 'utf-16le') : enc === 2 ? 'utf-16be' : enc === 3 ? 'utf-8' : 'windows-1252';
      try { tags[names[id]] = new TextDecoder(label).decode(body).replace(/\0/g, '').trim(); } catch { /* ignore */ }
    }
    p += 10 + sz;
  }
  return tags;
}
function mp3Header(b) {
  for (let i = 0; i + 4 < b.length; i++) {
    if (b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0) {
      const vb = (b[i + 1] >> 3) & 3, ly = (b[i + 1] >> 1) & 3, sr = (b[i + 2] >> 2) & 3;
      if (vb === 1 || ly === 0 || sr === 3) continue;
      const rates = vb === 3 ? [44100, 48000, 32000] : vb === 2 ? [22050, 24000, 16000] : [11025, 12000, 8000];
      return { sampleRate: rates[sr], channels: (b[i + 3] >> 6) === 3 ? 1 : 2, codec: 'MP3 (MPEG-' + (vb === 3 ? '1' : vb === 2 ? '2' : '2.5') + ' Layer ' + (4 - ly) + ')' };
    }
  }
  return {};
}
async function sniffAudio(file) {
  const r = { tags: {} };
  try {
    const buf = new Uint8Array(await file.slice(0, 1 << 20).arrayBuffer());
    const s4 = (o) => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
    const u16 = (o) => buf[o] | (buf[o + 1] << 8), u32 = (o) => (buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16) | (buf[o + 3] << 24)) >>> 0;
    if (s4(0).startsWith('ID3')) {
      const size = ((buf[6] & 127) << 21) | ((buf[7] & 127) << 14) | ((buf[8] & 127) << 7) | (buf[9] & 127);
      r.tags = id3Frames(buf, 10, Math.min(10 + size, buf.length), buf[3]);
      const tail = new Uint8Array(await file.slice(10 + size, 10 + size + 8192).arrayBuffer());
      Object.assign(r, mp3Header(tail)); r.container = 'MP3 with ID3 tags';
    } else if (s4(0) === 'RIFF' && s4(8) === 'WAVE') {
      r.container = 'WAV';
      let p = 12;
      while (p + 8 < buf.length) {
        const id = s4(p), sz = u32(p + 4);
        if (id === 'fmt ') { const fmtc = u16(p + 8); r.channels = u16(p + 10); r.sampleRate = u32(p + 12); r.bits = u16(p + 22); r.codec = fmtc === 1 ? 'PCM' : fmtc === 3 ? 'IEEE float' : 'WAV format ' + fmtc; }
        if (id === 'data') { r.dataBytes = sz; break; }
        p += 8 + sz + (sz & 1);
      }
    } else if (s4(0) === 'fLaC') {
      r.container = 'FLAC'; r.codec = 'FLAC (lossless)';
      r.sampleRate = (buf[18] << 12) | (buf[19] << 4) | (buf[20] >> 4); r.channels = ((buf[20] >> 1) & 7) + 1; r.bits = (((buf[20] & 1) << 4) | (buf[21] >> 4)) + 1;
    } else if (s4(0) === 'OggS') {
      r.container = 'Ogg';
      const txt = new TextDecoder('latin1').decode(buf.subarray(0, 400));
      const vi = txt.indexOf('\x01vorbis'), oi = txt.indexOf('OpusHead');
      if (vi >= 0) { r.codec = 'Vorbis'; r.channels = buf[vi + 11]; r.sampleRate = u32(vi + 12); }
      else if (oi >= 0) { r.codec = 'Opus'; r.channels = buf[oi + 9]; r.sampleRate = 48000; }
    } else if (s4(4) === 'ftyp') {
      r.container = 'MP4 / M4A (' + s4(8).trim() + ')';
      const txt = new TextDecoder('latin1').decode(buf);
      const i = txt.indexOf('mdhd');
      if (i > 0) { const ver = buf[i + 4]; const ts = ver === 1 ? (buf[i + 24] << 24 | buf[i + 25] << 16 | buf[i + 26] << 8 | buf[i + 27]) >>> 0 : (buf[i + 16] << 24 | buf[i + 17] << 16 | buf[i + 18] << 8 | buf[i + 19]) >>> 0; if (ts >= 8000 && ts <= 192000) r.sampleRate = ts; }
      r.codec = txt.includes('mp4a') ? 'AAC' : txt.includes('alac') ? 'ALAC' : txt.includes('Opus') ? 'Opus' : undefined;
    } else if (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0) { Object.assign(r, mp3Header(buf)); r.container = 'MP3'; }
    else if (s4(0) === '\x1aE\xdf\xa3'.slice(0, 4) || (buf[0] === 0x1a && buf[1] === 0x45)) r.container = 'Matroska / WebM';
  } catch { /* header sniffing is best effort */ }
  return r;
}

/* ---- waveform drawing ---- */
function peaksOf(ab, W) {
  const d = chansOf(ab), n = ab.length, per = n / W, mins = new Float32Array(W), maxs = new Float32Array(W);
  for (let x = 0; x < W; x++) {
    const a = Math.floor(x * per), b = Math.min(n, Math.max(a + 1, Math.floor((x + 1) * per)));
    const step = Math.max(1, Math.floor((b - a) / 48)); let mn = 1, mx = -1;
    for (const c of d) for (let i = a; i < b; i += step) { const v = c[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
    if (mn > mx) { mn = 0; mx = 0; }
    mins[x] = mn; maxs[x] = mx;
  }
  return { mins, maxs };
}
function drawWave(cv, ab, o = {}) {
  const ctx = cv.getContext('2d'), W = cv.width, H = cv.height, mid = H / 2;
  const fg = o.fg || (getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2563eb');
  ctx.clearRect(0, 0, W, H);
  if (o.bg) { ctx.fillStyle = o.bg; ctx.fillRect(0, 0, W, H); }
  const { mins, maxs } = peaksOf(ab, W);
  ctx.fillStyle = fg; ctx.strokeStyle = fg; ctx.lineWidth = 1;
  const style = o.style || 'filled';
  if (style === 'bars') {
    const bw = Math.max(1, Math.round(W / 220)), gap = Math.max(1, Math.round(bw / 2));
    for (let x = 0; x < W; x += bw + gap) { let m = 0; for (let k = x; k < Math.min(W, x + bw); k++) m = Math.max(m, Math.abs(mins[k]), Math.abs(maxs[k])); const hh = Math.max(2, m * H * 0.95); ctx.fillRect(x, mid - hh / 2, bw, hh); }
  } else if (style === 'line') {
    ctx.beginPath(); for (let x = 0; x < W; x++) { const y = mid - ((mins[x] + maxs[x]) / 2) * mid; x ? ctx.lineTo(x, y) : ctx.moveTo(x, y); } ctx.stroke();
  } else {
    for (let x = 0; x < W; x++) ctx.fillRect(x, mid - maxs[x] * mid, 1, Math.max(1, (maxs[x] - mins[x]) * mid));
  }
  if (o.sel) {
    const a = Math.max(0, o.sel[0] / ab.duration) * W, b = Math.min(1, o.sel[1] / ab.duration) * W;
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, 0, a, H); ctx.fillRect(b, 0, W - b, H);
    ctx.fillStyle = fg; ctx.fillRect(a, 0, 2, H); ctx.fillRect(b - 2, 0, 2, H);
  }
}

/* ---- DSP ---- */
function sliceBuf(ab, s, e) {
  const a = Math.max(0, Math.floor(s * ab.sampleRate)), b = Math.min(ab.length, Math.ceil(e * ab.sampleRate));
  if (b - a < 1) throw new Error('The selection is empty');
  return mapCh(ab, d => d.slice(a, b));
}
const curveGain = (t, curve) => { t = Math.min(1, Math.max(0, t)); return curve === 'smooth' ? 0.5 - 0.5 * Math.cos(Math.PI * t) : curve === 'exp' ? t * t : t; };
function applyGainFade(ab, gain, fin, fout, curve = 'linear', clamp = true) {
  const n = ab.length, r = ab.sampleRate, fi = Math.min(n, Math.round(fin * r)), fo = Math.min(n, Math.round(fout * r));
  return mapCh(ab, d => {
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let g = gain;
      if (fi && i < fi) g *= curveGain(i / fi, curve);
      if (fo && i >= n - fo) g *= curveGain((n - 1 - i) / fo, curve);
      const v = d[i] * g; o[i] = clamp ? Math.max(-1, Math.min(1, v)) : v;
    }
    return o;
  });
}
function changeSpeed(ab, f) {
  const n = Math.max(1, Math.floor(ab.length / f));
  return mapCh(ab, d => { const o = new Float32Array(n); for (let i = 0; i < n; i++) { const p = i * f, i0 = Math.floor(p), fr = p - i0, a = d[i0], b = d[i0 + 1] ?? a; o[i] = a + (b - a) * fr; } return o; });
}
/** WSOLA time-stretch: r > 1 = faster/shorter, pitch unchanged. Channels share the same alignment. */
function wsola(ab, r) {
  const rate = ab.sampleRate, n = ab.length, N = Math.max(256, (Math.round(rate * 0.04) >> 1) << 1), Hs = N >> 1, tol = Math.round(N / 4), dec = 8;
  const src = chansOf(ab).map(c => { const a = new Float32Array(n + N * 2); a.set(c); return a; });
  const mono = new Float32Array(n + N * 2);
  for (const c of src) for (let i = 0; i < n; i++) mono[i] += c[i] / src.length;
  const win = new Float32Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const outLen = Math.max(1, Math.floor(n / r)), out = src.map(() => new Float32Array(outLen + N * 2));
  const maxPos = Math.max(0, n - Hs);
  let prev = 0;
  for (let k = 0; ; k++) {
    const outPos = k * Hs; if (outPos >= outLen) break;
    const ideal = Math.round(k * Hs * r);
    if (k > 0 && ideal - tol > maxPos) break;
    let pos = 0;
    if (k > 0) {
      const target = Math.min(maxPos, prev + Hs);
      let lo = Math.max(0, ideal - tol), hi = Math.min(maxPos, ideal + tol);
      if (lo > hi) lo = hi;
      let te = 0; for (let j = 0; j < N; j += dec) te += mono[target + j] * mono[target + j];
      let best = -Infinity; pos = lo;
      for (let c = lo; c <= hi; c += 2) {
        let dot = 0, e = 0;
        for (let j = 0; j < N; j += dec) { const x = mono[c + j]; dot += x * mono[target + j]; e += x * x; }
        const score = dot / Math.sqrt(e * te + 1e-9);
        if (score > best) { best = score; pos = c; }
      }
    }
    for (let c = 0; c < src.length; c++) { const s = src[c], d = out[c]; for (let i = 0; i < N; i++) d[outPos + i] += s[pos + i] * (k === 0 && i < Hs ? 1 : win[i]); }
    prev = pos;
  }
  return newBuffer(out.map(o => o.slice(0, outLen)), rate);
}
function reverseBuf(ab) { return mapCh(ab, d => { const o = new Float32Array(d.length); for (let i = 0; i < d.length; i++) o[i] = d[d.length - 1 - i]; return o; }); }
function normalizeBuf(ab, targetDb, perChannel) {
  const target = Math.pow(10, targetDb / 20), cs = chansOf(ab);
  const peaks = cs.map(d => { let p = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > p) p = a; } return p; });
  const all = Math.max(...peaks);
  if (all <= 0) throw new Error('This audio is completely silent');
  return newBuffer(cs.map((d, c) => { const p = perChannel ? peaks[c] : all, g = p > 0 ? target / p : 1; const o = new Float32Array(d.length); for (let i = 0; i < d.length; i++) o[i] = d[i] * g; return o; }), ab.sampleRate);
}
function removeSilence(ab, thrDb, minMs, padMs, mode) {
  const r = ab.sampleRate, cs = chansOf(ab), n = ab.length, win = Math.max(1, Math.round(r * 0.01)), nw = Math.ceil(n / win), thr = Math.pow(10, thrDb / 20);
  const loud = new Uint8Array(nw);
  for (let w = 0; w < nw; w++) { let pk = 0; const e = Math.min(n, (w + 1) * win); for (const d of cs) for (let i = w * win; i < e; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; } loud[w] = pk > thr ? 1 : 0; }
  if (!loud.includes(1)) throw new Error('Everything is below the threshold. Lower the threshold (for example -55 dB).');
  const minW = Math.max(1, Math.round(minMs / 10)), padW = Math.round(padMs / 10), keep = new Uint8Array(nw).fill(1);
  for (let w = 0; w < nw;) {
    if (loud[w]) { w++; continue; }
    let e = w; while (e < nw && !loud[e]) e++;
    const edge = w === 0 || e === nw;
    if (e - w >= minW && (mode === 'all' || edge)) {
      const a = w === 0 ? 0 : w + padW, b = e === nw ? nw : e - padW;
      for (let k = a; k < b; k++) keep[k] = 0;
    }
    w = e;
  }
  let total = 0; for (let w = 0; w < nw; w++) if (keep[w]) total += Math.min(win, n - w * win);
  const outs = cs.map(() => new Float32Array(total)); let p = 0;
  for (let w = 0; w < nw; w++) if (keep[w]) { const a = w * win, e = Math.min(n, a + win); cs.forEach((d, c) => outs[c].set(d.subarray(a, e), p)); p += e - a; }
  return { buffer: newBuffer(outs, r), message: 'Removed ' + fmtTime((n - total) / r) + ' of silence (' + fmtTime(n / r) + ' to ' + fmtTime(total / r) + ').' };
}
function channelOp(ab, mode) {
  const c = chansOf(ab), L = c[0], R = c[1] || c[0], n = ab.length, r = ab.sampleRate;
  if (mode === 'mono') return newBuffer([mixMono(ab)], r);
  if (mode === 'left') return newBuffer([L.slice()], r);
  if (mode === 'right') return newBuffer([R.slice()], r);
  if (mode === 'side') { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = (L[i] - R[i]) / 2; return newBuffer([o], r); }
  if (mode === 'swap') return newBuffer([R.slice(), L.slice()], r);
  return newBuffer(c.length >= 2 ? [L.slice(), R.slice()] : [L.slice(), L.slice()], r);
}

/* ---- FFT / spectrogram ---- */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang), half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
function spectrogram(ab, size, cols) {
  const mono = mixMono(ab), n = mono.length, bins = size / 2;
  const win = new Float32Array(size); for (let i = 0; i < size; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size);
  const hop = Math.max(size >> 2, Math.floor((n - size) / cols)), frames = Math.max(1, Math.floor((n - size) / hop) + 1);
  const db = new Float32Array(frames * bins), avg = new Float64Array(bins), re = new Float32Array(size), im = new Float32Array(size);
  let maxDb = -Infinity;
  for (let f = 0; f < frames; f++) {
    const o = f * hop;
    for (let i = 0; i < size; i++) { re[i] = (mono[o + i] || 0) * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 0; k < bins; k++) { const m = Math.hypot(re[k], im[k]) / size * 4; avg[k] += m; const v = 20 * Math.log10(m + 1e-10); db[f * bins + k] = v; if (v > maxDb) maxDb = v; }
  }
  return { db, frames, bins, hop, avg, maxDb };
}
const STOPS = [[0, [6, 4, 20]], [0.25, [60, 18, 110]], [0.5, [190, 50, 90]], [0.75, [250, 150, 40]], [1, [252, 250, 170]]];
function heat(t) {
  t = Math.min(1, Math.max(0, t));
  for (let i = 1; i < STOPS.length; i++) if (t <= STOPS[i][0]) { const [a, ca] = STOPS[i - 1], [b, cb] = STOPS[i], u = (t - a) / (b - a); return ca.map((v, k) => v + (cb[k] - v) * u); }
  return STOPS[STOPS.length - 1][1];
}
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
function noteName(f) { const m = 69 + 12 * Math.log2(f / 440), r = Math.round(m); return NOTES[((r % 12) + 12) % 12] + (Math.floor(r / 12) - 1) + (Math.abs(m - r) > 0.05 ? (m > r ? ' +' : ' -') + Math.round(Math.abs(m - r) * 100) + ' cents' : ''); }

/* ================= generic audio-file tool ================= */
function audioTool(root, o) {
  const { controls = {}, process, suffix = 'edited', noteText, runLabel = 'Apply', accept = 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.weba,video/*', onLoaded, onChange, wave = true, dropLabel } = o;
  let src = null, file = null, lastUrl = null;
  const err = errorBox(), status = h('p', { class: 'note' }), res = h('div'), info = h('div');
  const cv = canvas(1000, 110); cv.style.cssText = 'width:100%;height:90px;display:block';
  const wavePrev = h('div', { class: 'preview hidden' }, cv);
  const vals = () => Object.fromEntries(Object.entries(controls).map(([k, [, c]]) => [k, c.box ? c.checked : c.value]));
  const ctrlRow = Object.keys(controls).length ? row(...Object.values(controls).map(([label, c, hint]) => c.box ? c : field(label, c, hint))) : null;
  const go = button(runLabel, null, 'primary');
  const ctrlPanel = h('div', { class: 'panel hidden' }, ctrlRow, h('div', { style: { marginTop: ctrlRow ? '12px' : '0' } }, actions(go)));
  const api = { cv, redraw: (sel) => src && wave && drawWave(cv, src, { sel }), get src() { return src; }, vals };
  for (const [, c] of Object.values(controls)) { const f = () => onChange && src && onChange(vals(), api); c.addEventListener('input', f); c.addEventListener('change', f); }
  go.onclick = busy(go, async () => {
    if (!src) return;
    clear(res); status.textContent = '';
    let r = await process(src, vals(), file, (m) => { status.textContent = m; });
    let msg = '', bits = 16;
    if (!(r instanceof AudioBuffer)) { msg = r.message || ''; bits = r.bits || 16; r = r.buffer; }
    const blob = wavEncode(r, bits);
    if (lastUrl) URL.revokeObjectURL(lastUrl);
    lastUrl = URL.createObjectURL(blob); onLeave(() => lastUrl && URL.revokeObjectURL(lastUrl));
    res.append(panel(h('audio', { controls: true, src: lastUrl, style: { width: '100%' } }),
      stats([['Duration', fmtTime(r.duration)], ['Channels', r.numberOfChannels], ['Sample rate', r.sampleRate + ' Hz'], ['WAV size', fmtBytes(blob.size)]]),
      msg ? note(msg) : '', h('div', { style: { marginTop: '12px' } }, actions(button('Download WAV', () => download(blob, baseName(file.name) + '-' + suffix + '.wav'), 'primary')))));
    status.textContent = '';
  }, err);
  root.append(fileDrop({ accept, label: dropLabel, onFiles: async ([f]) => {
    err.textContent = ''; clear(res); clear(info); status.textContent = 'Reading audio…';
    try {
      src = await decodeAny(f, (m) => { status.textContent = m; }); file = f;
      info.append(stats([['Duration', fmtTime(src.duration)], ['Channels', src.numberOfChannels], ['Sample rate', src.sampleRate + ' Hz'], ['Size', fmtBytes(f.size)]]));
      wavePrev.classList.remove('hidden'); ctrlPanel.classList.remove('hidden');
      if (wave) drawWave(cv, src);
      onLoaded && onLoaded(src, api);
      status.textContent = f.name;
    } catch (e) { src = null; status.textContent = ''; err.textContent = 'Could not read that file as audio. ' + (e.message || ''); }
  } }), noteText ? note(noteText) : '', err, status, info, wavePrev, ctrlPanel, res);
  return api;
}

const audioTools = {
  'audio-inspector'(root) {
    const err = errorBox(), res = h('div'), status = h('p', { class: 'note' });
    root.append(fileDrop({ accept: 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.weba,video/*', onFiles: async ([f]) => {
      clear(res); err.textContent = ''; status.textContent = 'Analysing…';
      try {
        const sn = await sniffAudio(f); let ab = null, decodeErr = '';
        try { ab = await decodeAudio(f); } catch (e) { decodeErr = 'the browser cannot decode this format'; }
        const dur = ab ? ab.duration : (sn.dataBytes && sn.sampleRate && sn.channels && sn.bits ? sn.dataBytes / (sn.sampleRate * sn.channels * sn.bits / 8) : NaN);
        const lv = ab ? levels(ab) : null;
        const cv = canvas(1000, 140); cv.style.cssText = 'width:100%;height:120px;display:block'; if (ab) drawWave(cv, ab);
        const rows = [['File', f.name], ['Size', fmtBytes(f.size) + ' (' + f.size.toLocaleString() + ' bytes)'], ['Type', f.type || '-'], ['Container', sn.container || '-'], ['Codec', sn.codec || '-'],
          ['Duration', isFinite(dur) ? fmtTime(dur) + ' (' + dur.toFixed(3) + ' s)' : '-'],
          ['Sample rate', sn.sampleRate ? sn.sampleRate + ' Hz' : ab ? 'about ' + ab.sampleRate + ' Hz (decoded)' : '-'],
          ['Channels', sn.channels || (ab ? ab.numberOfChannels : '-')], ['Bit depth', sn.bits ? sn.bits + '-bit' : '-'],
          ['Average bitrate', isFinite(dur) && dur > 0 ? Math.round(f.size * 8 / dur / 1000) + ' kbps' : '-']];
        if (lv) rows.push(['Peak level', fmtDb(dB(lv.peak))], ['RMS level', fmtDb(dB(lv.rms))], ['Clipping', lv.peak >= 0.999 ? 'Possible (peak at full scale)' : 'No']);
        for (const [k, v] of Object.entries(sn.tags || {})) if (v) rows.push([k, v]);
        res.append(panel(kv(rows)), ab ? panel(cv) : note('Waveform unavailable: ' + decodeErr));
        status.textContent = '';
      } catch (e) { status.textContent = ''; err.textContent = e.message; }
    } }), err, status, res);
  },

  'audio-trimmer'(root) {
    const start = num(0, { min: 0, step: 0.01 }), end = num(0, { min: 0, step: 0.01 });
    audioTool(root, {
      controls: { start: ['Start (seconds)', start], end: ['End (seconds)', end] }, runLabel: 'Trim', suffix: 'trimmed',
      noteText: 'Click the waveform to move the nearest edge of the selection, or type exact times.',
      onLoaded: (ab, api) => {
        start.value = '0'; end.value = ab.duration.toFixed(2); api.redraw([0, ab.duration]);
        api.cv.onclick = (e) => {
          const rc = api.cv.getBoundingClientRect(), t = (e.clientX - rc.left) / rc.width * ab.duration, s = +start.value, en = +end.value;
          if (Math.abs(t - s) <= Math.abs(t - en)) start.value = Math.min(t, en - 0.01).toFixed(2); else end.value = Math.max(t, s + 0.01).toFixed(2);
          api.redraw([+start.value, +end.value]);
        };
      },
      onChange: (v, api) => api.redraw([+v.start || 0, +v.end || 0]),
      process: (ab, v) => { const s = clampN(v.start, 0, ab.duration, 0), e = clampN(v.end, 0, ab.duration, ab.duration); if (e <= s) throw new Error('End must be after start'); return sliceBuf(ab, s, e); },
    });
  },

  'audio-waveform'(root) {
    const W = num(1200, { min: 200, max: 4000, step: 50 }), H = num(300, { min: 40, max: 1200, step: 10 });
    const style = select([['filled', 'Filled'], ['bars', 'Bars'], ['line', 'Line']], 'filled');
    const fg = color('#2563eb'), bg = color('#ffffff'), transparent = checkbox('Transparent background', false);
    let ab = null, name = 'audio'; const out = h('div'), err = errorBox();
    let cv = null;
    const draw = () => {
      if (!ab) return;
      cv = canvas(clampN(W.value, 200, 4000, 1200), clampN(H.value, 40, 1200, 300)); cv.style.cssText = 'max-width:100%;height:auto;display:block;border:1px solid var(--border,#ddd)';
      drawWave(cv, ab, { fg: fg.value, bg: transparent.checked ? null : bg.value, style: style.value });
      clear(out).append(cv);
    };
    for (const c of [W, H, style, fg, bg, transparent]) { c.addEventListener('input', draw); c.addEventListener('change', draw); }
    const ctrl = panel(row(field('Width (px)', W), field('Height (px)', H), field('Style', style), field('Waveform colour', fg), field('Background', bg), transparent), h('div', { style: { marginTop: '12px' } }, actions(button('Download PNG', async () => { if (cv) download(await canvasToBlob(cv), name + '-waveform.png'); }, 'primary'))));
    ctrl.classList.add('hidden');
    root.append(fileDrop({ accept: 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,video/*', onFiles: async ([f]) => {
      err.textContent = ''; try { ab = await decodeAny(f); name = baseName(f.name); ctrl.classList.remove('hidden'); draw(); } catch (e) { err.textContent = 'Could not read that file as audio. ' + e.message; }
    } }), err, ctrl, out);
  },

  'audio-spectrogram'(root) {
    const size = select([['512', '512 (fast, time detail)'], ['1024', '1024'], ['2048', '2048 (balanced)'], ['4096', '4096'], ['8192', '8192 (frequency detail)']], '2048');
    const maxHz = select([['0', 'Full range'], ['4000', '0 – 4 kHz'], ['8000', '0 – 8 kHz'], ['12000', '0 – 12 kHz']], '0');
    const dyn = num(90, { min: 30, max: 140, step: 5 });
    const out = h('div'), info = h('div'); let ab = null, name = 'audio', cv = null;
    const draw = () => {
      if (!ab) return;
      const sz = +size.value, sp = spectrogram(ab, sz, 1400), nyq = ab.sampleRate / 2, limHz = +maxHz.value || nyq;
      const nb = Math.max(8, Math.min(sp.bins, Math.floor(limHz / nyq * sp.bins))), range = clampN(dyn.value, 30, 140, 90);
      const img = new ImageData(sp.frames, nb), lo = sp.maxDb - range;
      for (let f = 0; f < sp.frames; f++) for (let k = 0; k < nb; k++) {
        const c = heat((sp.db[f * sp.bins + k] - lo) / range), p = ((nb - 1 - k) * sp.frames + f) * 4;
        img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
      }
      const tmp = canvas(sp.frames, nb); tmp.getContext('2d').putImageData(img, 0, 0);
      const L = 56, B = 26, T = 8, R = 10, PW = 960, PH = 380;
      cv = canvas(L + PW + R, T + PH + B); cv.style.cssText = 'max-width:100%;height:auto;display:block';
      const ctx = cv.getContext('2d'); ctx.fillStyle = '#0b0b12'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.imageSmoothingEnabled = true; ctx.drawImage(tmp, L, T, PW, PH);
      ctx.fillStyle = '#cfd0d8'; ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.font = '11px system-ui, sans-serif'; ctx.textAlign = 'right';
      const shownHz = nb / sp.bins * nyq;
      for (let i = 0; i <= 5; i++) { const hz = shownHz * i / 5, y = T + PH - PH * i / 5; ctx.fillText(hz >= 1000 ? (hz / 1000).toFixed(1) + 'k' : Math.round(hz) + '', L - 6, y + 4); ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(L + PW, y); ctx.stroke(); }
      ctx.textAlign = 'center';
      for (let i = 0; i <= 6; i++) ctx.fillText(fmtTime(ab.duration * i / 6).replace(/\.\d+$/, ''), L + PW * i / 6, T + PH + 16);
      // dominant frequency
      let k0 = Math.max(2, Math.floor(30 / nyq * sp.bins)), best = k0;
      for (let k = k0; k < sp.bins - 1; k++) if (sp.avg[k] > sp.avg[best]) best = k;
      const a = sp.avg[best - 1], b = sp.avg[best], c = sp.avg[best + 1], den = a - 2 * b + c, delta = den ? 0.5 * (a - c) / den : 0;
      const hz = (best + Math.max(-0.5, Math.min(0.5, delta))) * nyq / sp.bins;
      clear(info).append(stats([['Strongest frequency', hz.toFixed(1) + ' Hz'], ['Nearest note', noteName(hz)], ['Frequency resolution', (nyq / sp.bins).toFixed(1) + ' Hz'], ['Duration', fmtTime(ab.duration)]]));
      clear(out).append(cv);
    };
    for (const c of [size, maxHz, dyn]) c.addEventListener('change', draw);
    const ctrl = panel(row(field('FFT size', size), field('Max frequency', maxHz), field('Dynamic range (dB)', dyn)), h('div', { style: { marginTop: '12px' } }, actions(button('Download PNG', async () => { if (cv) download(await canvasToBlob(cv), name + '-spectrogram.png'); }, 'primary'))));
    ctrl.classList.add('hidden'); const err = errorBox(), status = h('p', { class: 'note' });
    root.append(fileDrop({ accept: 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,video/*', onFiles: async ([f]) => {
      err.textContent = ''; status.textContent = 'Analysing…';
      try { ab = await decodeAny(f); name = baseName(f.name); ctrl.classList.remove('hidden'); await sleep(10); draw(); status.textContent = ''; }
      catch (e) { status.textContent = ''; err.textContent = 'Could not read that file as audio. ' + e.message; }
    } }), err, status, ctrl, info, out, note('Brighter colour means more energy at that frequency. The strongest frequency is the loudest component averaged over the whole clip, which is not always the musical fundamental.'));
  },

  'audio-volume'(root) {
    const gain = range(0, 400, 100, 1), fin = num(0, { min: 0, step: 0.1 }), fout = num(0, { min: 0, step: 0.1 }), lim = checkbox('Prevent clipping (scale down if the result would exceed full scale)', true);
    audioTool(root, {
      controls: { gain: ['Volume (%)', gain, '100 = unchanged, 200 = twice as loud (+6 dB)'], fin: ['Fade in (s)', fin], fout: ['Fade out (s)', fout], lim: ['', lim] }, runLabel: 'Apply volume', suffix: 'volume',
      process: (ab, v) => {
        const g = clampN(v.gain, 0, 400, 100) / 100;
        let r = applyGainFade(ab, g, clampN(v.fin, 0, ab.duration, 0), clampN(v.fout, 0, ab.duration, 0), 'linear', false);
        const pk = levels(r).peak;
        if (pk > 1) r = v.lim ? mapCh(r, d => { const o = new Float32Array(d.length); for (let i = 0; i < d.length; i++) o[i] = d[i] / pk; return o; }) : mapCh(r, d => d.map(x => Math.max(-1, Math.min(1, x))));
        return r;
      },
    });
  },

  'audio-fade'(root) {
    const fin = num(2, { min: 0, step: 0.1 }), fout = num(2, { min: 0, step: 0.1 }), curve = select([['linear', 'Linear'], ['smooth', 'Smooth (cosine)'], ['exp', 'Gentle start (squared)']], 'smooth');
    audioTool(root, {
      controls: { fin: ['Fade in (seconds)', fin], fout: ['Fade out (seconds)', fout], curve: ['Curve', curve] }, runLabel: 'Apply fades', suffix: 'faded',
      process: (ab, v) => { const a = clampN(v.fin, 0, ab.duration, 0), b = clampN(v.fout, 0, ab.duration, 0); if (!a && !b) throw new Error('Set a fade in or fade out length'); return applyGainFade(ab, 1, a, b, v.curve); },
    });
  },

  'audio-speed'(root) {
    const f = num(1.5, { min: 0.1, max: 8, step: 0.05 });
    const presets = h('div', { class: 'row' }, ...[0.5, 0.75, 1.25, 1.5, 2].map(x => button(x + '×', () => { f.value = x; f.dispatchEvent(new Event('input')); })));
    audioTool(root, {
      controls: { f: ['Speed (×)', f, 'Pitch changes with speed, like a tape or record'] }, runLabel: 'Change speed', suffix: 'speed',
      noteText: 'Quick picks: 0.5×, 0.75×, 1.25×, 1.5×, 2× below. For the same pitch at a different speed, use Change Tempo.',
      process: (ab, v) => changeSpeed(ab, clampN(v.f, 0.1, 8, 1)),
    });
    root.append(presets);
  },

  'audio-tempo'(root) {
    const t = num(1.25, { min: 0.25, max: 4, step: 0.05 });
    audioTool(root, {
      controls: { t: ['Tempo (×)', t, '1.25 = 25% faster; pitch stays the same'] }, runLabel: 'Change tempo', suffix: 'tempo',
      noteText: 'Uses overlap-add time stretching (WSOLA). Speech and most music sound natural between 0.7× and 1.5×; extreme values add artefacts.',
      process: async (ab, v, f, st) => { st('Stretching…'); await sleep(20); return wsola(ab, clampN(v.t, 0.25, 4, 1)); },
    });
  },

  'audio-pitch'(root) {
    const s = num(3, { min: -24, max: 24, step: 0.5 });
    audioTool(root, {
      controls: { s: ['Shift (semitones)', s, '+12 = one octave up, -12 = one octave down'] }, runLabel: 'Shift pitch', suffix: 'pitch',
      noteText: 'Length stays the same. Done by time-stretching and then resampling, so large shifts (more than ±7 semitones) sound more processed.',
      process: async (ab, v, f, st) => {
        const semi = clampN(v.s, -24, 24, 0); if (!semi) throw new Error('Choose a shift other than 0');
        const ratio = Math.pow(2, semi / 12); st('Shifting pitch…'); await sleep(20);
        const stretched = wsola(ab, 1 / ratio), out = changeSpeed(stretched, ratio);
        return out;
      },
    });
  },

  'reverse-audio'(root) {
    audioTool(root, { runLabel: 'Reverse', suffix: 'reversed', process: (ab) => reverseBuf(ab) });
  },

  'normalize-audio'(root) {
    const target = num(-1, { min: -30, max: 0, step: 0.5 }), per = checkbox('Normalize each channel separately', false);
    audioTool(root, {
      controls: { target: ['Target peak (dBFS)', target, '-1 dB leaves a little headroom'], per: ['', per] }, runLabel: 'Normalize', suffix: 'normalized',
      process: (ab, v) => normalizeBuf(ab, clampN(v.target, -30, 0, -1), v.per),
    });
  },

  'remove-silence'(root) {
    const thr = num(-45, { min: -90, max: -5, step: 1 }), minMs = num(400, { min: 50, max: 10000, step: 50 }), pad = num(100, { min: 0, max: 2000, step: 25 }), mode = select([['all', 'Cut every long pause'], ['ends', 'Trim start and end only']], 'all');
    audioTool(root, {
      controls: { mode: ['Mode', mode], thr: ['Silence below (dBFS)', thr], minMs: ['Shortest pause to cut (ms)', minMs], pad: ['Keep around speech (ms)', pad] }, runLabel: 'Remove silence', suffix: 'trimmed',
      process: (ab, v) => removeSilence(ab, clampN(v.thr, -90, -5, -45), clampN(v.minMs, 50, 10000, 400), clampN(v.pad, 0, 2000, 100), v.mode),
    });
  },

  'stereo-to-mono'(root) {
    const mode = select([['mono', 'Mix down to mono'], ['stereo', 'Duplicate mono to stereo'], ['left', 'Left channel only (mono)'], ['right', 'Right channel only (mono)'], ['swap', 'Swap left and right'], ['side', 'Side signal (L minus R, removes centred vocals)']], 'mono');
    audioTool(root, { controls: { mode: ['Operation', mode] }, runLabel: 'Convert', suffix: 'channels', process: (ab, v) => channelOp(ab, v.mode) });
  },

  'extract-audio'(root) {
    const start = num(0, { min: 0, step: 0.1 }), end = num(0, { min: 0, step: 0.1 }), fin = num(0, { min: 0, step: 0.1 }), fout = num(0, { min: 0, step: 0.1 });
    audioTool(root, {
      accept: 'video/*,audio/*,.mkv,.mov,.m4v,.avi,.flv,.ts', dropLabel: 'Drop a video here or click to browse',
      controls: { start: ['Start (s)', start], end: ['End (s, 0 = to the end)', end], fin: ['Fade in (s)', fin], fout: ['Fade out (s)', fout] }, runLabel: 'Extract audio', suffix: 'audio',
      noteText: 'The browser decodes the soundtrack when it can; otherwise ffmpeg is downloaded once (about 30 MB) and used instead.',
      onLoaded: (ab) => { end.value = '0'; },
      process: (ab, v) => {
        const s = clampN(v.start, 0, ab.duration, 0), e = clampN(v.end, 0, ab.duration, 0) || ab.duration;
        if (e <= s) throw new Error('End must be after start');
        let r = (s > 0 || e < ab.duration) ? sliceBuf(ab, s, e) : ab;
        const a = clampN(v.fin, 0, r.duration, 0), b = clampN(v.fout, 0, r.duration, 0);
        return a || b ? applyGainFade(r, 1, a, b, 'smooth') : r;
      },
    });
  },

  'audio-converter'(root) {
    const bits = select([['16', '16-bit PCM (standard)'], ['24', '24-bit PCM'], ['32', '32-bit float']], '16');
    const rate = select([['0', 'Keep original'], ['8000', '8,000 Hz'], ['16000', '16,000 Hz'], ['22050', '22,050 Hz'], ['44100', '44,100 Hz'], ['48000', '48,000 Hz'], ['96000', '96,000 Hz']], '0');
    const chs = select([['0', 'Keep original'], ['1', 'Mono'], ['2', 'Stereo']], '0');
    audioTool(root, {
      accept: 'audio/*,video/*,.mp3,.m4a,.aac,.ogg,.opus,.flac,.wma,.aiff,.amr,.mkv',
      controls: { bits: ['Bit depth', bits], rate: ['Sample rate', rate], chs: ['Channels', chs] }, runLabel: 'Convert to WAV', suffix: 'converted', wave: true,
      noteText: 'MP3, M4A, Ogg, FLAC and most video soundtracks are decoded by your browser. Anything else falls back to ffmpeg.wasm.',
      process: async (ab, v, file, st) => {
        let r = ab;
        const sn = await sniffAudio(file), want = +v.rate || sn.sampleRate || 0;
        if (want && want !== ab.sampleRate) { st('Resampling…'); r = await decodeAt(file, want, st); }
        if (+v.chs === 1 && r.numberOfChannels !== 1) r = channelOp(r, 'mono');
        if (+v.chs === 2 && r.numberOfChannels !== 2) r = channelOp(r, 'stereo');
        return { buffer: r, bits: +v.bits, message: 'Written as ' + v.bits + '-bit ' + (+v.bits === 32 ? 'float ' : '') + 'WAV at ' + r.sampleRate + ' Hz, ' + (r.numberOfChannels === 1 ? 'mono' : r.numberOfChannels + ' channels') + '.' };
      },
    });
  },

  'audio-joiner'(root) {
    const gap = num(0, { min: 0, max: 30, step: 0.1 }), cf = num(0, { min: 0, max: 20, step: 0.1 });
    const items = []; const list = h('div', { class: 'files' }), res = h('div'), err = errorBox(), status = h('p', { class: 'note' });
    let lastUrl = null;
    const renderList = () => {
      clear(list);
      items.forEach((it, i) => list.append(h('div', {}, h('span', {}, (i + 1) + '. ' + it.name + '  (' + fmtTime(it.ab.duration) + ')'), h('span', {},
        button('Up', () => { if (i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; renderList(); } }, 'sm'),
        button('Down', () => { if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; renderList(); } }, 'sm'),
        button('Remove', () => { items.splice(i, 1); renderList(); }, 'sm')))));
    };
    const join = async () => {
      if (items.length < 2) throw new Error('Add at least two audio files');
      clear(res);
      const r = items[0].ab.sampleRate, nch = Math.max(...items.map(x => x.ab.numberOfChannels));
      const gapS = Math.round(clampN(gap.value, 0, 30, 0) * r), minLen = Math.min(...items.map(x => x.ab.length));
      const cfS = Math.min(Math.round(clampN(cf.value, 0, 20, 0) * r), Math.floor(minLen / 2));
      let pos = 0; const starts = [];
      for (const it of items) { starts.push(pos); pos += it.ab.length - cfS + gapS; }
      const total = starts[items.length - 1] + items[items.length - 1].ab.length;
      const outs = Array.from({ length: nch }, () => new Float32Array(total));
      items.forEach((it, idx) => {
        const src = it.ab.numberOfChannels === nch ? chansOf(it.ab) : Array.from({ length: nch }, (_, c) => it.ab.getChannelData(Math.min(c, it.ab.numberOfChannels - 1)));
        const base = starts[idx], n = it.ab.length;
        for (let c = 0; c < nch; c++) for (let i = 0; i < n; i++) {
          let g = 1;
          if (cfS && idx > 0 && i < cfS) g *= i / cfS;
          if (cfS && idx < items.length - 1 && i >= n - cfS) g *= (n - 1 - i) / cfS;
          outs[c][base + i] += src[c][i] * g;
        }
      });
      const ab = newBuffer(outs, r), blob = wavEncode(ab, 16);
      if (lastUrl) URL.revokeObjectURL(lastUrl); lastUrl = URL.createObjectURL(blob);
      res.append(panel(h('audio', { controls: true, src: lastUrl, style: { width: '100%' } }), stats([['Duration', fmtTime(ab.duration)], ['Files joined', items.length], ['WAV size', fmtBytes(blob.size)]]),
        h('div', { style: { marginTop: '12px' } }, actions(button('Download WAV', () => download(blob, 'joined.wav'), 'primary')))));
    };
    const go = button('Join files', null, 'primary'); go.onclick = busy(go, join, err);
    root.append(fileDrop({ accept: 'audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,video/*', multiple: true, label: 'Drop audio files here (add more any time)', onFiles: async (files) => {
      err.textContent = '';
      for (const f of files) { status.textContent = 'Reading ' + f.name + '…'; try { items.push({ name: f.name, ab: await decodeAny(f, (m) => { status.textContent = m; }) }); } catch (e) { err.textContent = f.name + ': could not decode. ' + e.message; } }
      status.textContent = ''; renderList();
    } }), status, err, list, panel(row(field('Silence between files (s)', gap), field('Crossfade (s)', cf, 'Overlaps the end of one file with the start of the next')), h('div', { style: { marginTop: '12px' } }, actions(go, button('Clear list', () => { items.length = 0; renderList(); clear(res); })))), res);
  },
};

/* ================= video helpers ================= */
const VIDEO_ACCEPT = 'video/*,.mkv,.mov,.m4v,.avi,.flv,.ts,.webm,.mp4';
function loadVideo(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const v = h('video', { preload: 'auto', playsInline: true });
    v.muted = true;
    const t = setTimeout(() => rej(new Error('This browser could not read that video (unsupported codec?)')), 15000);
    v.onloadedmetadata = () => { clearTimeout(t); res({ v, url }); };
    v.onerror = () => { clearTimeout(t); rej(new Error('This browser could not read that video (unsupported codec?)')); };
    v.src = url;
  });
}
function seekTo(v, t) {
  return new Promise((res) => {
    const target = Math.min(Math.max(0, t), Math.max(0, (v.duration || 0) - 0.05));
    if (Math.abs(v.currentTime - target) < 0.001 && v.readyState >= 2) return res();
    const done = () => { clearTimeout(to); v.removeEventListener('seeked', done); res(); };
    const to = setTimeout(done, 6000);
    v.addEventListener('seeked', done); v.currentTime = target;
  });
}
function frameCanvas(v, w) {
  const vw = v.videoWidth || 640, vh = v.videoHeight || 360, W = w || vw, H = Math.round(W * vh / vw);
  const c = canvas(W, H); c.getContext('2d').drawImage(v, 0, 0, W, H); return c;
}
/** Drop zone + preview. onReady({v, file}) is called after metadata loads. */
function videoSource(root, onReady, { accept = VIDEO_ACCEPT, label } = {}) {
  const err = errorBox(), holder = h('div'); let url = null;
  root.append(fileDrop({ accept, label, onFiles: async ([f]) => {
    err.textContent = ''; clear(holder);
    try {
      if (url) URL.revokeObjectURL(url);
      const r = await loadVideo(f); url = r.url; onLeave(() => url && URL.revokeObjectURL(url));
      r.v.controls = true; r.v.style.cssText = 'max-width:100%;max-height:300px;display:block;margin:auto';
      holder.append(h('div', { class: 'preview' }, r.v));
      await onReady({ v: r.v, file: f, holder });
    } catch (e) { err.textContent = e.message || String(e); }
  } }), err, holder);
}
async function zipBlobs(files, status) {
  const JSZip = await lib.jszip(), zip = new JSZip();
  for (const { name, blob } of files) zip.file(name, blob);
  return zip.generateAsync({ type: 'blob', compression: 'STORE' }, (m) => status && status(Math.round(m.percent)));
}
const tstamp = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60); return m + ':' + (s - m * 60).toFixed(s < 10 ? 1 : 0).padStart(s < 10 && m === 0 ? 3 : (s < 10 ? 4 : 2), '0'); };

/** ffmpeg-backed single-file tool. build(vals, info) -> {args, out, mime}. */
function ffmpegTool(root, o) {
  const { controls = {}, build, onLoaded, runLabel = 'Convert', noteText, accept = VIDEO_ACCEPT, kind = 'video', dropLabel } = o;
  let file = null, info = null, lastUrl = null;
  const err = errorBox(), status = h('p', { class: 'note' }), res = h('div'), holder = h('div');
  const prog = h('progress', { max: 1, value: 0, style: { width: '100%', display: 'none' } });
  const vals = () => Object.fromEntries(Object.entries(controls).map(([k, [, c]]) => [k, c.box ? c.checked : c.value]));
  const go = button(runLabel, null, 'primary');
  const ctrlRow = Object.keys(controls).length ? row(...Object.values(controls).map(([label, c, hint]) => c.box ? c : field(label, c, hint))) : null;
  const ctrlPanel = h('div', { class: 'panel hidden' }, ctrlRow, h('div', { style: { marginTop: ctrlRow ? '12px' : '0' } }, actions(go)), prog, status);
  go.onclick = busy(go, async () => {
    if (!file) return;
    clear(res); prog.value = 0; prog.style.display = ''; status.textContent = 'Starting ffmpeg (the first run downloads the engine, about 30 MB)…';
    try {
      const b = build(vals(), info);
      const blob = await runFFmpeg([{ name: info.name, file }], b.args, b.out, b.mime, (p) => { prog.value = p; status.textContent = 'Processing… ' + Math.round(p * 100) + '%'; });
      if (lastUrl) URL.revokeObjectURL(lastUrl); lastUrl = URL.createObjectURL(blob); onLeave(() => lastUrl && URL.revokeObjectURL(lastUrl));
      const media = kind === 'audio' ? h('audio', { controls: true, src: lastUrl, style: { width: '100%' } }) : h('video', { controls: true, src: lastUrl, style: { maxWidth: '100%', maxHeight: '320px', display: 'block', margin: 'auto' } });
      const pct = file.size ? Math.round((blob.size / file.size - 1) * 100) : 0;
      res.append(panel(media, stats([['Original', fmtBytes(file.size)], ['Result', fmtBytes(blob.size)], ['Change', (pct > 0 ? '+' : '') + pct + '%']]),
        h('div', { style: { marginTop: '12px' } }, actions(button('Download', () => download(blob, baseName(file.name) + '-' + (b.suffix || 'edited') + '.' + ext(b.out)), 'primary')))));
      status.textContent = 'Done.';
    } finally { prog.style.display = 'none'; }
  }, err);
  root.append(fileDrop({ accept, label: dropLabel, onFiles: async ([f]) => {
    err.textContent = ''; clear(res); clear(holder); status.textContent = '';
    file = f;
    const e = ext(f.name).replace(/[^a-z0-9]/g, '') || 'mp4';
    info = { name: 'input.' + e, ext: e, file: f, w: 0, h: 0, duration: NaN };
    try {
      const r = await loadVideo(f); r.v.controls = true; r.v.style.cssText = 'max-width:100%;max-height:260px;display:block;margin:auto';
      info.w = r.v.videoWidth; info.h = r.v.videoHeight; info.duration = r.v.duration; info.v = r.v;
      onLeave(() => URL.revokeObjectURL(r.url)); holder.append(h('div', { class: 'preview' }, r.v));
    } catch { holder.append(note('No preview available (the browser cannot play this codec), but ffmpeg may still be able to process it.')); }
    holder.append(stats([['File', f.name], ['Size', fmtBytes(f.size)], ['Duration', isFinite(info.duration) ? fmtTime(info.duration) : '-'], ['Dimensions', info.w ? info.w + ' × ' + info.h : '-']]));
    ctrlPanel.classList.remove('hidden');
    onLoaded && onLoaded(info);
  } }), note(noteText ? noteText + ' ' + ENGINE_NOTE : ENGINE_NOTE), err, holder, ctrlPanel, res);
}
const X264 = (crf = 23, preset = 'ultrafast') => ['-c:v', 'libx264', '-preset', preset, '-crf', String(crf), '-pix_fmt', 'yuv420p'];
const AAC = ['-c:a', 'aac', '-b:a', '128k'];
const t3 = (x) => (Math.round(x * 1000) / 1000).toString();

/** Scan a video file's bytes for codec fourcc markers. */
async function sniffVideoCodecs(file) {
  const head = new Uint8Array(await file.slice(0, 3 << 20).arrayBuffer());
  const tail = file.size > (3 << 20) ? new Uint8Array(await file.slice(Math.max(3 << 20, file.size - (2 << 20))).arrayBuffer()) : new Uint8Array(0);
  const txt = new TextDecoder('latin1').decode(head) + new TextDecoder('latin1').decode(tail);
  const table = [['avc1', 'H.264 / AVC'], ['hvc1', 'H.265 / HEVC'], ['hev1', 'H.265 / HEVC'], ['av01', 'AV1'], ['vp09', 'VP9'], ['V_VP9', 'VP9'], ['V_VP8', 'VP8'], ['V_AV1', 'AV1'], ['V_MPEG4/ISO/AVC', 'H.264 / AVC'], ['V_MPEG4/ISO/HEVC', 'H.265 / HEVC'], ['mp4v', 'MPEG-4 Part 2'], ['XVID', 'Xvid'], ['H264', 'H.264 / AVC'], ['MJPG', 'Motion JPEG']];
  const atab = [['mp4a', 'AAC'], ['Opus', 'Opus'], ['ac-3', 'Dolby AC-3'], ['ec-3', 'Dolby E-AC-3'], ['A_OPUS', 'Opus'], ['A_VORBIS', 'Vorbis'], ['A_AAC', 'AAC'], ['A_AC3', 'Dolby AC-3'], ['A_FLAC', 'FLAC'], ['A_MPEG/L3', 'MP3'], ['.mp3', 'MP3']];
  const uniq = (t) => [...new Set(t.filter(([k]) => txt.includes(k)).map(([, v]) => v))];
  const brand = head.length > 12 && String.fromCharCode(...head.subarray(4, 8)) === 'ftyp' ? String.fromCharCode(...head.subarray(8, 12)).trim() : '';
  const container = brand ? (/qt/.test(brand) ? 'QuickTime MOV' : 'MP4 family (' + brand + ')') : (head[0] === 0x1a && head[1] === 0x45 ? (txt.includes('webm') ? 'WebM' : 'Matroska') : (String.fromCharCode(...head.subarray(0, 4)) === 'RIFF' ? 'AVI' : ''));
  return { container, video: uniq(table), audio: uniq(atab) };
}

const videoTools = {
  'video-inspector'(root) {
    const res = h('div'), err = errorBox();
    videoSource(root, async ({ v, file, holder }) => {
      holder.append(h('p', { class: 'note' }, 'Reading details…'));
      const cd = await sniffVideoCodecs(file).catch(() => ({ container: '', video: [], audio: [] }));
      // best-effort frame rate
      let fps = null;
      if ('requestVideoFrameCallback' in v) {
        fps = await new Promise((resolve) => {
          const marks = []; let done = false;
          const finish = () => { if (done) return; done = true; v.pause(); v.currentTime = 0; resolve(marks.length > 6 ? (marks.length - 1) / (marks[marks.length - 1] - marks[0]) : null); };
          const cb = (now, md) => { marks.push(md.mediaTime); if (marks.length < 40) v.requestVideoFrameCallback(cb); else finish(); };
          v.requestVideoFrameCallback(cb); v.muted = true;
          v.play().catch(finish); setTimeout(finish, 2500);
        });
      }
      holder.lastChild.remove();
      const dur = v.duration, w = v.videoWidth, hh = v.videoHeight, gcd = (a, b) => b ? gcd(b, a % b) : a, g = w && hh ? gcd(w, hh) : 1;
      const rows = [['File', file.name], ['Size', fmtBytes(file.size)], ['Type', file.type || '-'], ['Container', cd.container || '-'], ['Duration', isFinite(dur) ? fmtTime(dur) + ' (' + dur.toFixed(2) + ' s)' : '-'],
        ['Dimensions', w ? w + ' × ' + hh + ' px' : '-'], ['Aspect ratio', w ? (w / g) + ':' + (hh / g) + ' (' + (w / hh).toFixed(3) + ')' : '-'], ['Megapixels', w ? (w * hh / 1e6).toFixed(2) : '-'],
        ['Frame rate', fps ? 'about ' + fps.toFixed(2) + ' fps' : 'not detected'], ['Video codec', cd.video.join(', ') || 'unknown'], ['Audio codec', cd.audio.join(', ') || 'unknown or none'],
        ['Average total bitrate', isFinite(dur) && dur > 0 ? (file.size * 8 / dur / 1e6).toFixed(2) + ' Mbps' : '-'], ['Last modified', file.lastModified ? new Date(file.lastModified).toLocaleString() : '-']];
      clear(res).append(panel(kv(rows)));
    });
    root.append(res, err);
  },

  'video-frames'(root) {
    const body = h('div');
    root.append(note('Frames are grabbed in your browser at the video’s native resolution.'));
    videoSource(root, ({ v, file }) => {
      clear(body);
      const dur = v.duration || 0, fmtSel = select([['png', 'PNG'], ['jpg', 'JPG']], 'png');
      const t = num(0, { min: 0, max: dur, step: 0.1 }), from = num(0, { min: 0, max: dur, step: 0.1 }), to = num(+dur.toFixed(2), { min: 0, max: dur, step: 0.1 }), every = num(1, { min: 0.05, step: 0.05 });
      const grid = h('div', { class: 'thumbs' }), prog = h('p', { class: 'note' }), err = errorBox(); let blobs = [];
      const mk = async (time) => { await seekTo(v, time); const c = frameCanvas(v); const type = fmtSel.value === 'jpg' ? 'image/jpeg' : 'image/png'; return canvasToBlob(c, type, 0.92); };
      const fname = (time) => baseName(file.name) + '-' + time.toFixed(2).replace('.', '_') + 's.' + fmtSel.value;
      const addThumb = (blob, name) => { const u = URL.createObjectURL(blob); grid.append(h('div', {}, h('img', { src: u, style: { maxWidth: '100%', display: 'block' } }), h('button', { class: 'btn sm', type: 'button', onclick: () => download(blob, name) }, name))); };
      const one = button('Save this frame', null, 'primary'); one.onclick = busy(one, async () => { const time = clampN(t.value, 0, dur, 0), b = await mk(time); download(b, fname(time)); }, err);
      const cur = button('Use current playback time', () => { t.value = v.currentTime.toFixed(2); });
      const many = button('Extract frames', null, 'primary'); many.onclick = busy(many, async () => {
        clear(grid); blobs = []; const a = clampN(from.value, 0, dur, 0), b = clampN(to.value, 0, dur, dur), st = clampN(every.value, 0.05, 1e6, 1);
        const times = []; for (let x = a; x <= b + 1e-6 && times.length < 300; x += st) times.push(x);
        for (let i = 0; i < times.length; i++) { prog.textContent = 'Frame ' + (i + 1) + ' of ' + times.length + '…'; const bl = await mk(times[i]); blobs.push({ name: fname(times[i]), blob: bl }); addThumb(bl, fname(times[i])); }
        prog.textContent = times.length + ' frames' + (times.length >= 300 ? ' (limited to 300; raise the interval for more coverage)' : '') + '.';
        zipBtn.classList.remove('hidden');
      }, err);
      const zipBtn = button('Download all as ZIP', async () => { download(await zipBlobs(blobs, (p) => { prog.textContent = 'Zipping ' + p + '%'; }), baseName(file.name) + '-frames.zip'); prog.textContent = ''; }); zipBtn.classList.add('hidden');
      body.append(panel(h('b', {}, 'One frame'), row(field('Time (seconds)', t), field('Format', fmtSel)), h('div', { style: { marginTop: '12px' } }, actions(one, cur))),
        panel(h('b', {}, 'Many frames'), row(field('From (s)', from), field('To (s)', to), field('Every (s)', every)), h('div', { style: { marginTop: '12px' } }, actions(many, zipBtn)), prog), err, grid);
    });
    root.append(body);
  },

  'video-thumbnails'(root) {
    const body = h('div');
    videoSource(root, ({ v, file }) => {
      clear(body);
      const count = num(12, { min: 1, max: 100, step: 1 }), colsN = num(4, { min: 1, max: 12, step: 1 }), tw = num(320, { min: 80, max: 1200, step: 10 }), stamp = checkbox('Show timestamps', true);
      const out = h('div'), err = errorBox(); let sheet = null; const parts = [];
      const go = button('Generate thumbnails', null, 'primary');
      go.onclick = busy(go, async () => {
        const n = Math.round(clampN(count.value, 1, 100, 12)), cc = Math.min(n, Math.round(clampN(colsN.value, 1, 12, 4))), w = Math.round(clampN(tw.value, 80, 1200, 320));
        const vw = v.videoWidth || 640, vh = v.videoHeight || 360, hh = Math.round(w * vh / vw), rows = Math.ceil(n / cc), gap = 6;
        sheet = canvas(cc * w + (cc + 1) * gap, rows * hh + (rows + 1) * gap); const ctx = sheet.getContext('2d'); ctx.fillStyle = '#111'; ctx.fillRect(0, 0, sheet.width, sheet.height);
        parts.length = 0;
        for (let i = 0; i < n; i++) {
          const time = (i + 0.5) / n * (v.duration || 0); await seekTo(v, time);
          const x = gap + (i % cc) * (w + gap), y = gap + Math.floor(i / cc) * (hh + gap);
          ctx.drawImage(v, x, y, w, hh);
          if (stamp.checked) { const label = tstamp(time); ctx.font = Math.max(11, Math.round(w / 22)) + 'px system-ui, sans-serif'; const tw2 = ctx.measureText(label).width + 10; ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(x, y + hh - Math.round(w / 16) - 6, tw2, Math.round(w / 16) + 6); ctx.fillStyle = '#fff'; ctx.fillText(label, x + 5, y + hh - 7); }
          const c = frameCanvas(v, w); parts.push({ name: baseName(file.name) + '-thumb-' + String(i + 1).padStart(2, '0') + '.jpg', blob: await canvasToBlob(c, 'image/jpeg', 0.9) });
        }
        sheet.style.cssText = 'max-width:100%;height:auto;display:block';
        clear(out).append(panel(sheet, h('div', { style: { marginTop: '12px' } }, actions(
          button('Download sheet (PNG)', async () => download(await canvasToBlob(sheet), baseName(file.name) + '-thumbnails.png'), 'primary'),
          button('Download each as ZIP', async () => download(await zipBlobs(parts), baseName(file.name) + '-thumbnails.zip'))))));
      }, err);
      body.append(panel(row(field('Number of thumbnails', count), field('Columns', colsN), field('Thumbnail width (px)', tw), stamp), h('div', { style: { marginTop: '12px' } }, actions(go))), err, out);
    });
    root.append(body);
  },

  'video-to-gif'(root) {
    const body = h('div');
    videoSource(root, ({ v }) => {
      clear(body);
      const dur = v.duration || 0, start = num(0, { min: 0, max: dur, step: 0.1 }), len = num(Math.min(3, +dur.toFixed(1) || 3), { min: 0.2, max: 30, step: 0.1 }), fps = num(10, { min: 1, max: 30, step: 1 }), width = num(Math.min(480, v.videoWidth || 480), { min: 60, max: 1280, step: 10 });
      const loop = checkbox('Loop forever', true), prog = h('progress', { max: 1, value: 0, style: { width: '100%', display: 'none' } }), out = h('div'), err = errorBox(), status = h('p', { class: 'note' });
      const go = button('Create GIF', null, 'primary');
      go.onclick = busy(go, async () => {
        clear(out); prog.style.display = ''; status.textContent = 'Loading GIF encoder…';
        try {
          const g = await lib.gifenc(), { GIFEncoder, quantize, applyPalette } = g.GIFEncoder ? g : g.default;
          const s = clampN(start.value, 0, dur, 0), l = Math.min(clampN(len.value, 0.2, 30, 3), Math.max(0.1, dur - s)), f = Math.round(clampN(fps.value, 1, 30, 10)), w = Math.round(clampN(width.value, 60, 1280, 480));
          const frames = Math.max(1, Math.round(l * f)), enc = GIFEncoder(); const delay = Math.round(1000 / f);
          for (let i = 0; i < frames; i++) {
            await seekTo(v, s + i / f); const c = frameCanvas(v, w), ctx = c.getContext('2d', { willReadFrequently: true }), d = ctx.getImageData(0, 0, c.width, c.height).data;
            const pal = quantize(d, 256); enc.writeFrame(applyPalette(d, pal), c.width, c.height, { palette: pal, delay, repeat: loop.checked ? 0 : -1 });
            prog.value = (i + 1) / frames; status.textContent = 'Frame ' + (i + 1) + ' / ' + frames;
            if (i % 4 === 0) await sleep(0);
          }
          enc.finish(); const blob = new Blob([enc.bytes()], { type: 'image/gif' }), u = URL.createObjectURL(blob); onLeave(() => URL.revokeObjectURL(u));
          out.append(panel(h('img', { src: u, style: { maxWidth: '100%', display: 'block', margin: 'auto' } }), stats([['Frames', frames], ['Size', fmtBytes(blob.size)]]), h('div', { style: { marginTop: '12px' } }, actions(button('Download GIF', () => download(blob, 'clip.gif'), 'primary')))));
          status.textContent = 'Done.';
        } finally { prog.style.display = 'none'; }
      }, err);
      body.append(panel(row(field('Start (s)', start), field('Length (s)', len), field('Frames per second', fps), field('Width (px)', width), loop), h('div', { style: { marginTop: '12px' } }, actions(go)), prog, status), err, out);
    });
    root.append(body, note('GIFs get large quickly. Keep clips short, narrow and at 8–12 fps for small files.'));
  },

  'gif-maker-media'(root) {
    const items = [], list = h('div', { class: 'files' }), out = h('div'), err = errorBox(), status = h('p', { class: 'note' });
    const delay = num(500, { min: 20, max: 10000, step: 10 }), width = num(480, { min: 40, max: 1600, step: 10 }), loop = checkbox('Loop forever', true), fit = select([['contain', 'Fit inside (letterbox)'], ['cover', 'Fill and crop']], 'contain');
    const renderList = () => {
      clear(list);
      items.forEach((it, i) => list.append(h('div', {}, h('span', {}, (i + 1) + '. ' + it.file.name), h('span', {},
        button('Up', () => { if (i > 0) { [items[i - 1], items[i]] = [items[i], items[i - 1]]; renderList(); } }, 'sm'),
        button('Down', () => { if (i < items.length - 1) { [items[i + 1], items[i]] = [items[i], items[i + 1]]; renderList(); } }, 'sm'),
        button('Remove', () => { items.splice(i, 1); renderList(); }, 'sm')))));
    };
    const go = button('Create GIF', null, 'primary');
    go.onclick = busy(go, async () => {
      if (items.length < 2) throw new Error('Add at least two images');
      clear(out); status.textContent = 'Encoding…';
      const g = await lib.gifenc(), { GIFEncoder, quantize, applyPalette } = g.GIFEncoder ? g : g.default;
      const w = Math.round(clampN(width.value, 40, 1600, 480)), first = items[0].img, hh = Math.round(w * first.naturalHeight / first.naturalWidth), enc = GIFEncoder();
      for (let i = 0; i < items.length; i++) {
        const img = items[i].img, c = canvas(w, hh), ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, w, hh);
        const sc = fit.value === 'cover' ? Math.max(w / img.naturalWidth, hh / img.naturalHeight) : Math.min(w / img.naturalWidth, hh / img.naturalHeight), dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
        ctx.drawImage(img, (w - dw) / 2, (hh - dh) / 2, dw, dh);
        const d = ctx.getImageData(0, 0, w, hh).data, pal = quantize(d, 256);
        enc.writeFrame(applyPalette(d, pal), w, hh, { palette: pal, delay: Math.round(clampN(delay.value, 20, 10000, 500)), repeat: loop.checked ? 0 : -1 });
        status.textContent = 'Frame ' + (i + 1) + ' / ' + items.length; await sleep(0);
      }
      enc.finish(); const blob = new Blob([enc.bytes()], { type: 'image/gif' }), u = URL.createObjectURL(blob); onLeave(() => URL.revokeObjectURL(u));
      out.append(panel(h('img', { src: u, style: { maxWidth: '100%', display: 'block', margin: 'auto' } }), stats([['Frames', items.length], ['Size', fmtBytes(blob.size)]]), h('div', { style: { marginTop: '12px' } }, actions(button('Download GIF', () => download(blob, 'animation.gif'), 'primary')))));
      status.textContent = '';
    }, err);
    root.append(fileDrop({ accept: 'image/*', multiple: true, label: 'Drop images here (add more any time)', onFiles: async (files) => {
      err.textContent = '';
      for (const f of files) { try { items.push({ file: f, img: await loadImage(f) }); } catch { err.textContent = f.name + ' could not be read as an image'; } }
      renderList();
    } }), list, panel(row(field('Frame delay (ms)', delay), field('Width (px)', width), field('Sizing', fit), loop), h('div', { style: { marginTop: '12px' } }, actions(go, button('Clear', () => { items.length = 0; renderList(); clear(out); })))), err, status, out,
    note('Frames play in the order listed. All frames are scaled to the width of the first image.'));
  },

  'video-trim'(root) {
    const start = num(0, { min: 0, step: 0.1 }), end = num(0, { min: 0, step: 0.1 }), copy = checkbox('Fast mode: copy without re-encoding (cuts land on the nearest keyframe)', false);
    ffmpegTool(root, {
      controls: { start: ['Start (seconds)', start], end: ['End (seconds)', end, '0 = until the end'], copy: ['', copy] }, runLabel: 'Trim video',
      onLoaded: (i) => { start.value = '0'; end.value = isFinite(i.duration) ? i.duration.toFixed(2) : '0'; },
      build: (v, i) => {
        const s = clampN(v.start, 0, 1e6, 0), e = clampN(v.end, 0, 1e6, 0);
        if (e && e <= s) throw new Error('End must be after start');
        if (v.copy) { const o = 'out.' + (['mp4', 'mov', 'm4v', 'webm', 'mkv'].includes(i.ext) ? i.ext : 'mkv'); return { args: ['-ss', t3(s), ...(e ? ['-to', t3(e)] : []), '-i', i.name, '-c', 'copy', '-avoid_negative_ts', 'make_zero', o], out: o, mime: 'video/' + ext(o), suffix: 'trimmed' }; }
        return { args: ['-ss', t3(s), '-i', i.name, ...(e ? ['-t', t3(e - s)] : []), ...X264(23), ...AAC, '-movflags', '+faststart', 'out.mp4'], out: 'out.mp4', mime: 'video/mp4', suffix: 'trimmed' };
      },
    });
  },

  'video-crop'(root) {
    const ratio = select([['1:1', '1:1 square'], ['9:16', '9:16 vertical'], ['4:5', '4:5 portrait'], ['16:9', '16:9 widescreen'], ['4:3', '4:3'], ['3:4', '3:4']], '1:1');
    const pos = select([['0.5', 'Centre'], ['0', 'Start (left / top)'], ['1', 'End (right / bottom)']], '0.5');
    const crf = num(23, { min: 16, max: 34, step: 1 });
    ffmpegTool(root, {
      controls: { ratio: ['Aspect ratio', ratio], pos: ['Crop position', pos], crf: ['Quality (CRF, lower = better)', crf] }, runLabel: 'Crop video',
      build: (v, i) => {
        const [a, b] = v.ratio.split(':').map(Number), p = v.pos;
        const vf = `crop=w='trunc(min(iw,ih*${a}/${b})/2)*2':h='trunc(min(ih,iw*${b}/${a})/2)*2':x='(iw-ow)*${p}':y='(ih-oh)*${p}'`;
        return { args: ['-i', i.name, '-vf', vf, ...X264(clampN(v.crf, 16, 34, 23)), ...AAC, '-movflags', '+faststart', 'out.mp4'], out: 'out.mp4', mime: 'video/mp4', suffix: 'cropped-' + a + 'x' + b };
      },
    });
  },

  'video-compress'(root) {
    const height = select([['0', 'Keep size'], ['1080', 'Up to 1080p'], ['720', 'Up to 720p'], ['480', 'Up to 480p'], ['360', 'Up to 360p']], '720');
    const crf = num(28, { min: 18, max: 38, step: 1 }), preset = select([['ultrafast', 'Fastest (larger file)'], ['veryfast', 'Fast'], ['medium', 'Slow (smaller file)']], 'veryfast');
    ffmpegTool(root, {
      controls: { height: ['Resolution', height], crf: ['Quality (CRF, higher = smaller)', crf, '23 is near-lossless looking; 28 is a good web size; 34+ is rough'], preset: ['Speed', preset] }, runLabel: 'Compress video',
      build: (v, i) => ({ args: ['-i', i.name, ...(+v.height ? ['-vf', `scale=-2:'min(ih,${+v.height})'`] : []), ...X264(clampN(v.crf, 18, 38, 28), v.preset), '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', 'out.mp4'], out: 'out.mp4', mime: 'video/mp4', suffix: 'compressed' }),
    });
  },

  'video-resize'(root) {
    const w = num(1280, { min: 0, max: 7680, step: 2 }), hh = num(0, { min: 0, max: 7680, step: 2 }), crf = num(23, { min: 16, max: 34, step: 1 });
    ffmpegTool(root, {
      controls: { w: ['Width (px)', w, 'Leave 0 to follow the height'], h: ['Height (px)', hh, 'Leave 0 to follow the width'], crf: ['Quality (CRF)', crf] }, runLabel: 'Resize video',
      onLoaded: (i) => { if (i.w) { w.value = String(Math.min(1280, Math.round(i.w / 2) * 2)); hh.value = '0'; } },
      build: (v, i) => {
        const W = Math.round(clampN(v.w, 0, 7680, 0) / 2) * 2, H = Math.round(clampN(v.h, 0, 7680, 0) / 2) * 2;
        if (!W && !H) throw new Error('Enter a width or a height');
        return { args: ['-i', i.name, '-vf', `scale=${W || -2}:${H || -2}`, ...X264(clampN(v.crf, 16, 34, 23)), ...AAC, '-movflags', '+faststart', 'out.mp4'], out: 'out.mp4', mime: 'video/mp4', suffix: 'resized' };
      },
    });
  },

  'mute-video'(root) {
    ffmpegTool(root, {
      runLabel: 'Remove audio', noteText: 'The picture is copied without re-encoding, so this is quick and lossless.',
      build: (v, i) => { const e = ['mp4', 'mov', 'm4v', 'webm', 'mkv'].includes(i.ext) ? i.ext : 'mp4', o = 'out.' + e; return { args: ['-i', i.name, '-an', '-c:v', 'copy', o], out: o, mime: 'video/' + (e === 'mov' ? 'quicktime' : e === 'mkv' ? 'x-matroska' : e), suffix: 'muted' }; },
    });
  },

  'video-rotate'(root) {
    const op = select([['cw', 'Rotate 90° clockwise'], ['ccw', 'Rotate 90° counter-clockwise'], ['180', 'Rotate 180°'], ['h', 'Flip horizontally (mirror)'], ['v', 'Flip vertically']], 'cw');
    const map = { cw: 'transpose=1', ccw: 'transpose=2', 180: 'transpose=1,transpose=1', h: 'hflip', v: 'vflip' };
    ffmpegTool(root, {
      controls: { op: ['Operation', op] }, runLabel: 'Apply',
      build: (v, i) => ({ args: ['-i', i.name, '-vf', map[v.op], ...X264(23), ...AAC, '-metadata:s:v', 'rotate=0', '-movflags', '+faststart', 'out.mp4'], out: 'out.mp4', mime: 'video/mp4', suffix: 'rotated' }),
    });
  },

  'video-speed'(root) {
    const f = num(2, { min: 0.25, max: 4, step: 0.25 }), noAudio = checkbox('Remove audio', false);
    ffmpegTool(root, {
      controls: { f: ['Speed (×)', f, '0.25 to 4. 2 = twice as fast'], noAudio: ['', noAudio] }, runLabel: 'Change speed',
      build: (v, i) => {
        const sp = clampN(v.f, 0.25, 4, 1); let rest = sp; const at = [];
        while (rest > 2) { at.push('atempo=2'); rest /= 2; }
        while (rest < 0.5) { at.push('atempo=0.5'); rest /= 0.5; }
        at.push('atempo=' + rest.toFixed(4));
        return { args: ['-i', i.name, '-vf', `setpts=PTS/${sp}`, ...(v.noAudio ? ['-an'] : ['-af', at.join(',')]), ...X264(23), ...(v.noAudio ? [] : AAC), '-movflags', '+faststart', 'out.mp4'], out: 'out.mp4', mime: 'video/mp4', suffix: 'speed-' + sp + 'x' };
      },
    });
  },

  'video-converter'(root) {
    const fmt = select([['mp4', 'MP4 (H.264 + AAC), plays everywhere'], ['webm', 'WebM (VP8 + Vorbis)'], ['mkv', 'MKV (H.264 + AAC)'], ['mov', 'MOV (H.264 + AAC)']], 'mp4');
    const crf = num(23, { min: 16, max: 38, step: 1 });
    ffmpegTool(root, {
      controls: { fmt: ['Convert to', fmt], crf: ['Quality (CRF, lower = better)', crf] }, runLabel: 'Convert video',
      build: (v, i) => {
        const q = clampN(v.crf, 16, 38, 23);
        if (v.fmt === 'webm') return { args: ['-i', i.name, '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-crf', String(q), '-b:v', '2M', '-c:a', 'libvorbis', 'out.webm'], out: 'out.webm', mime: 'video/webm', suffix: 'converted' };
        const o = 'out.' + v.fmt;
        return { args: ['-i', i.name, ...X264(q), ...AAC, ...(v.fmt === 'mkv' ? [] : ['-movflags', '+faststart']), o], out: o, mime: v.fmt === 'mkv' ? 'video/x-matroska' : v.fmt === 'mov' ? 'video/quicktime' : 'video/mp4', suffix: 'converted' };
      },
    });
  },
};

/* ================= live generators ================= */
/** cfg: {controls, duration(v)->s, build(ctx, v, t0)->void, tick(t, v)->string, noteText, name} */
function generatorTool(root, cfg) {
  const { controls, duration, build, tick, noteText, name = 'tone' } = cfg;
  let live = null, timer = null;
  const status = h('p', { class: 'note mono' }), err = errorBox();
  const vals = () => Object.fromEntries(Object.entries(controls).map(([k, [, c]]) => [k, c.box ? c.checked : c.value]));
  const stop = () => { if (live) { try { live.close(); } catch { /* already closed */ } live = null; } clearInterval(timer); play.textContent = 'Play'; status.textContent = ''; };
  const play = button('Play', () => {
    if (live) return stop();
    err.textContent = '';
    try {
      const v = vals(), dur = duration(v), ctx = new (ACtx())(); live = ctx; ctx.resume && ctx.resume();
      build(ctx, v, ctx.currentTime + 0.05);
      play.textContent = 'Stop'; const t0 = performance.now();
      timer = setInterval(() => { const t = (performance.now() - t0) / 1000; if (t >= dur + 0.2) stop(); else status.textContent = t.toFixed(1) + ' / ' + dur.toFixed(1) + ' s' + (tick ? '   ' + tick(t, v) : ''); }, 100);
    } catch (e) { stop(); err.textContent = e.message; }
  }, 'primary');
  const dl = button('Download WAV', null);
  dl.onclick = busy(dl, async () => {
    const v = vals(), dur = Math.min(600, duration(v)), rate = 44100, ctx = new (OCtx())(2, Math.max(1, Math.ceil(dur * rate)), rate);
    build(ctx, v, 0); const ab = await ctx.startRendering(); download(wavEncode(ab, 16), name + '.wav');
  }, err);
  onLeave(stop);
  root.append(panel(row(...Object.values(controls).map(([label, c, hint]) => c.box ? c : field(label, c, hint))), h('div', { style: { marginTop: '12px' } }, actions(play, dl))), status, err, noteText ? note(noteText) : '');
}
function envelope(ctx, t0, dur, vol, fade = 0.03) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + Math.min(fade, dur / 2)); g.gain.setValueAtTime(vol, Math.max(t0, t0 + dur - fade)); g.gain.linearRampToValueAtTime(0, t0 + dur);
  return g;
}
const WAVES = [['sine', 'Sine'], ['square', 'Square'], ['triangle', 'Triangle'], ['sawtooth', 'Sawtooth']];
const DTMF = { 1: [697, 1209], 2: [697, 1336], 3: [697, 1477], A: [697, 1633], 4: [770, 1209], 5: [770, 1336], 6: [770, 1477], B: [770, 1633], 7: [852, 1209], 8: [852, 1336], 9: [852, 1477], C: [852, 1633], '*': [941, 1209], 0: [941, 1336], '#': [941, 1477], D: [941, 1633] };

/* ================= recorders ================= */
function pickMime(list) { return window.MediaRecorder ? (list.find(m => MediaRecorder.isTypeSupported(m)) || '') : ''; }
function mimeExt(m, video) { return /mp4/.test(m) ? (video ? 'mp4' : 'm4a') : /ogg/.test(m) ? 'ogg' : 'webm'; }

function recorderTool(root, kind) {
  const isVideo = kind !== 'voice';
  const sysAudio = checkbox('Capture tab / system audio (if the browser offers it)', true), mic = checkbox('Also record microphone', kind === 'webcam');
  const res = select([['720', '1280 × 720'], ['1080', '1920 × 1080'], ['480', '640 × 480']], '720'), mirror = checkbox('Mirror preview', true);
  const ns = checkbox('Noise suppression and echo cancellation', true);
  const err = errorBox(), status = h('p', { class: 'note mono' }), resBox = h('div');
  const live = isVideo ? h('video', { autoplay: true, muted: true, playsInline: true, style: { maxWidth: '100%', maxHeight: '320px', display: 'none', margin: 'auto', background: '#000' } }) : null;
  if (live) live.muted = true;
  const meter = !isVideo ? canvas(600, 60) : null; if (meter) meter.style.cssText = 'width:100%;height:50px;display:none';
  let rec = null, stream = null, actx = null, chunks = [], timer = null, t0 = 0, raf = 0, paused = 0, pauseAt = 0, resultUrl = null;
  const cleanup = () => {
    clearInterval(timer); cancelAnimationFrame(raf);
    if (rec && rec.state !== 'inactive') { try { rec.stop(); } catch { /* ignore */ } }
    if (stream) stream.getTracks().forEach(t => t.stop());
    stream = null; if (actx) { try { actx.close(); } catch { /* ignore */ } actx = null; }
    if (live) { live.srcObject = null; live.style.display = 'none'; } if (meter) meter.style.display = 'none';
  };
  onLeave(() => { cleanup(); if (resultUrl) URL.revokeObjectURL(resultUrl); });
  const startBtn = button('Start recording', null, 'primary'), stopBtn = button('Stop', null), pauseBtn = button('Pause', null);
  stopBtn.disabled = pauseBtn.disabled = true;
  const reset = () => { startBtn.disabled = false; stopBtn.disabled = pauseBtn.disabled = true; pauseBtn.textContent = 'Pause'; };
  const finish = async (mime) => {
    const blob = new Blob(chunks, { type: mime || (isVideo ? 'video/webm' : 'audio/webm') }), e = mimeExt(blob.type, isVideo);
    if (resultUrl) URL.revokeObjectURL(resultUrl); resultUrl = URL.createObjectURL(blob);
    const media = isVideo ? h('video', { controls: true, src: resultUrl, style: { maxWidth: '100%', maxHeight: '360px', display: 'block', margin: 'auto' } }) : h('audio', { controls: true, src: resultUrl, style: { width: '100%' } });
    const btns = [button('Download ' + e.toUpperCase(), () => download(blob, kind + '-recording.' + e), 'primary')];
    if (!isVideo) { const w = button('Download WAV'); w.onclick = busy(w, async () => { download(wavEncode(await decodeAudio(blob), 16), 'voice-recording.wav'); }, err); btns.push(w); }
    clear(resBox).append(panel(media, stats([['Length', status.dataset.len || '-'], ['Size', fmtBytes(blob.size)], ['Format', blob.type || e]]), h('div', { style: { marginTop: '12px' } }, actions(...btns))));
    status.textContent = '';
  };
  const getStream = async () => {
    const md = navigator.mediaDevices; if (!md) throw new Error('This browser does not allow recording here (a secure https page is required).');
    if (kind === 'screen') {
      if (!md.getDisplayMedia) throw new Error('Screen capture is not supported in this browser (try desktop Chrome, Edge or Firefox).');
      const disp = await md.getDisplayMedia({ video: { frameRate: 30 }, audio: sysAudio.checked });
      let micS = null; if (mic.checked) { try { micS = await md.getUserMedia({ audio: true }); } catch { err.textContent = 'Microphone unavailable, recording without it.'; } }
      const tracks = [...disp.getVideoTracks()], a = [...disp.getAudioTracks()];
      if (micS) {
        if (a.length) { actx = new (ACtx())(); const dest = actx.createMediaStreamDestination(); actx.createMediaStreamSource(new MediaStream(a)).connect(dest); actx.createMediaStreamSource(micS).connect(dest); tracks.push(...dest.stream.getAudioTracks()); }
        else tracks.push(...micS.getAudioTracks());
        stream = new MediaStream(tracks); stream._extra = [disp, micS];
      } else { tracks.push(...a); stream = new MediaStream(tracks); stream._extra = [disp]; }
      disp.getVideoTracks()[0].addEventListener('ended', () => stopBtn.click());
      return stream;
    }
    if (kind === 'webcam') {
      const h2 = +res.value, w2 = Math.round(h2 * 16 / 9);
      stream = await md.getUserMedia({ video: { width: { ideal: w2 }, height: { ideal: h2 } }, audio: mic.checked });
      return stream;
    }
    stream = await md.getUserMedia({ audio: { noiseSuppression: ns.checked, echoCancellation: ns.checked, autoGainControl: ns.checked } });
    return stream;
  };
  startBtn.onclick = async () => {
    err.textContent = ''; clear(resBox);
    try {
      if (!window.MediaRecorder) throw new Error('MediaRecorder is not supported in this browser.');
      startBtn.disabled = true; const s = await getStream();
      const mime = pickMime(isVideo ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']);
      rec = new MediaRecorder(s, mime ? { mimeType: mime } : undefined); chunks = [];
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      const extra = s._extra || [];
      rec.onstop = () => { extra.forEach(x => x.getTracks().forEach(t => t.stop())); cleanup(); reset(); finish(rec.mimeType || mime); };
      if (live) { live.srcObject = s; live.style.display = 'block'; live.style.transform = kind === 'webcam' && mirror.checked ? 'scaleX(-1)' : ''; live.play && live.play().catch(() => {}); }
      if (meter) {
        meter.style.display = 'block'; actx = new (ACtx())(); const an = actx.createAnalyser(); an.fftSize = 1024; actx.createMediaStreamSource(s).connect(an);
        const data = new Uint8Array(an.fftSize), mc = meter.getContext('2d'), accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2563eb';
        const loop = () => { an.getByteTimeDomainData(data); mc.clearRect(0, 0, meter.width, meter.height); mc.strokeStyle = accent; mc.lineWidth = 2; mc.beginPath(); for (let i = 0; i < data.length; i++) { const x = i / data.length * meter.width, y = data[i] / 255 * meter.height; i ? mc.lineTo(x, y) : mc.moveTo(x, y); } mc.stroke(); raf = requestAnimationFrame(loop); };
        loop();
      }
      rec.start(1000); t0 = performance.now(); paused = 0; pauseAt = 0; stopBtn.disabled = pauseBtn.disabled = false;
      timer = setInterval(() => { const el = ((pauseAt || performance.now()) - t0 - paused) / 1000; status.dataset.len = fmtTime(el); status.textContent = (rec.state === 'paused' ? 'Paused  ' : 'Recording  ') + fmtTime(el); }, 200);
    } catch (e) { cleanup(); reset(); err.textContent = e.name === 'NotAllowedError' ? 'Permission was denied. Allow access in the browser prompt and try again.' : e.name === 'NotFoundError' ? 'No suitable device was found.' : (e.message || String(e)); }
  };
  stopBtn.onclick = () => { if (rec && rec.state !== 'inactive') rec.stop(); };
  pauseBtn.onclick = () => {
    if (!rec) return;
    if (rec.state === 'recording') { rec.pause(); pauseAt = performance.now(); pauseBtn.textContent = 'Resume'; }
    else if (rec.state === 'paused') { rec.resume(); paused += performance.now() - pauseAt; pauseAt = 0; pauseBtn.textContent = 'Pause'; }
  };
  const opts = kind === 'screen' ? [sysAudio, mic] : kind === 'webcam' ? [field('Resolution', res), mic, mirror] : [ns];
  root.append(panel(row(...opts), h('div', { style: { marginTop: '12px' } }, actions(startBtn, pauseBtn, stopBtn))), live || meter, status, err, resBox,
    note('Nothing is uploaded. Recordings stay in this tab until you download them; closing or leaving the page discards them.'));
}

const liveTools = {
  'frequency-sweep'(root) {
    const f0 = num(20, { min: 1, max: 22000, step: 1 }), f1 = num(20000, { min: 1, max: 22000, step: 1 }), dur = num(10, { min: 1, max: 120, step: 1 });
    const curve = select([['log', 'Logarithmic (even per octave)'], ['lin', 'Linear']], 'log'), wave = select(WAVES, 'sine'), vol = range(0, 100, 25, 1);
    generatorTool(root, {
      name: 'frequency-sweep', controls: { f0: ['Start (Hz)', f0], f1: ['End (Hz)', f1], dur: ['Duration (s)', dur], curve: ['Glide', curve], wave: ['Wave', wave], vol: ['Volume (%)', vol] },
      duration: (v) => clampN(v.dur, 1, 120, 10),
      noteText: 'Start with the volume low and raise it slowly: very high and very low tones can be hard on speakers and ears.',
      build: (ctx, v, t0) => {
        const d = clampN(v.dur, 1, 120, 10), a = clampN(v.f0, 1, 22000, 20), b = clampN(v.f1, 1, 22000, 20000), o = ctx.createOscillator(); o.type = v.wave;
        o.frequency.setValueAtTime(a, t0); v.curve === 'log' ? o.frequency.exponentialRampToValueAtTime(b, t0 + d) : o.frequency.linearRampToValueAtTime(b, t0 + d);
        o.connect(envelope(ctx, t0, d, Math.pow(clampN(v.vol, 0, 100, 25) / 100, 2))).connect(ctx.destination); o.start(t0); o.stop(t0 + d + 0.05);
      },
      tick: (t, v) => { const d = clampN(v.dur, 1, 120, 10), a = clampN(v.f0, 1, 22000, 20), b = clampN(v.f1, 1, 22000, 20000), u = Math.min(1, t / d); return Math.round(v.curve === 'log' ? a * Math.pow(b / a, u) : a + (b - a) * u) + ' Hz'; },
    });
  },

  'binaural-beats'(root) {
    const carrier = num(200, { min: 40, max: 1000, step: 1 }), beat = num(10, { min: 0.5, max: 40, step: 0.5 }), dur = num(60, { min: 5, max: 600, step: 5 }), vol = range(0, 100, 20, 1);
    const preset = select([['', 'Presets…'], ['2', 'Delta, 2 Hz (deep sleep)'], ['6', 'Theta, 6 Hz (relaxation)'], ['10', 'Alpha, 10 Hz (calm focus)'], ['20', 'Beta, 20 Hz (alertness)'], ['40', 'Gamma, 40 Hz']], '');
    preset.addEventListener('change', () => { if (preset.value) { beat.value = preset.value; beat.dispatchEvent(new Event('input')); } });
    generatorTool(root, {
      name: 'binaural-beats', controls: { carrier: ['Left ear (Hz)', carrier], beat: ['Beat frequency (Hz)', beat, 'Right ear = left + beat'], preset: ['Beat preset', preset], dur: ['Duration (s)', dur], vol: ['Volume (%)', vol] },
      duration: (v) => clampN(v.dur, 5, 600, 60),
      noteText: 'Use stereo headphones: each ear must hear its own tone for the beat to appear. This is a sound toy, not a medical or therapeutic device.',
      tick: (t, v) => 'L ' + clampN(v.carrier, 40, 1000, 200) + ' Hz / R ' + (clampN(v.carrier, 40, 1000, 200) + clampN(v.beat, 0.5, 40, 10)).toFixed(1) + ' Hz',
      build: (ctx, v, t0) => {
        const d = clampN(v.dur, 5, 600, 60), fl = clampN(v.carrier, 40, 1000, 200), fr = fl + clampN(v.beat, 0.5, 40, 10), merger = ctx.createChannelMerger(2), g = envelope(ctx, t0, d, Math.pow(clampN(v.vol, 0, 100, 20) / 100, 2), 1.5);
        [fl, fr].forEach((f, i) => { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(merger, 0, i); o.start(t0); o.stop(t0 + d + 0.05); });
        merger.connect(g).connect(ctx.destination);
      },
    });
  },

  'dtmf-generator'(root) {
    const digits = input({ value: '5551234567', placeholder: 'Digits, * # A-D, comma = pause' }), toneMs = num(150, { min: 40, max: 1000, step: 10 }), gapMs = num(80, { min: 20, max: 1000, step: 10 }), vol = range(0, 100, 40, 1);
    const seq = (v) => [...String(v.digits).toUpperCase()].filter(c => DTMF[c] || c === ',');
    const total = (v) => { const t = clampN(v.toneMs, 40, 1000, 150) / 1000, g = clampN(v.gapMs, 20, 1000, 80) / 1000; return Math.max(0.1, seq(v).reduce((s, c) => s + (c === ',' ? 0.5 : t + g), 0)); };
    let kctx = null;
    const beep = (c) => {
      kctx = kctx && kctx.state !== 'closed' ? kctx : new (ACtx())(); kctx.resume && kctx.resume();
      const t0 = kctx.currentTime + 0.01, g = envelope(kctx, t0, 0.18, 0.2, 0.01); g.connect(kctx.destination);
      DTMF[c].forEach(f => { const o = kctx.createOscillator(); o.frequency.value = f; o.connect(g); o.start(t0); o.stop(t0 + 0.2); });
    };
    onLeave(() => { if (kctx) { try { kctx.close(); } catch { /* ignore */ } } });
    const keys = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(4, 56px)', gap: '8px', margin: '12px 0' } }, ...['1', '2', '3', 'A', '4', '5', '6', 'B', '7', '8', '9', 'C', '*', '0', '#', 'D'].map(c => button(c, () => { digits.value += c; beep(c); }, '')));
    generatorTool(root, {
      name: 'dtmf', controls: { digits: ['Number to dial', digits], toneMs: ['Tone length (ms)', toneMs], gapMs: ['Gap (ms)', gapMs], vol: ['Volume (%)', vol] },
      duration: total,
      noteText: 'Each key is the sum of two sine waves (for example 5 = 770 Hz + 1336 Hz). Click the keypad to append digits and hear them.',
      tick: () => '',
      build: (ctx, v, t0) => {
        const t = clampN(v.toneMs, 40, 1000, 150) / 1000, g = clampN(v.gapMs, 20, 1000, 80) / 1000, vl = Math.pow(clampN(v.vol, 0, 100, 40) / 100, 2) * 0.5; let at = t0;
        for (const c of seq(v)) {
          if (c === ',') { at += 0.5; continue; }
          const env = envelope(ctx, at, t, vl, 0.004); env.connect(ctx.destination);
          DTMF[c].forEach(f => { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(env); o.start(at); o.stop(at + t + 0.01); });
          at += t + g;
        }
      },
    });
    root.append(panel(h('b', {}, 'Keypad'), keys));
  },

  'screen-recorder'(root) { recorderTool(root, 'screen'); },
  'webcam-recorder'(root) { recorderTool(root, 'webcam'); },
  'voice-recorder'(root) { recorderTool(root, 'voice'); },
};

export default { ...audioTools, ...videoTools, ...liveTools };
