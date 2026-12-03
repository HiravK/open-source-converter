// Security tools. Reference implementation of the tool-module contract:
// default export = { slug: (root, meta) => void|Promise }. Build UI inside `root` using ui.js helpers.
import { h, panel, row, field, num, checkbox, select, textarea, button, copyBtn, actions, out, kv, table, fileDrop, download, imageTool, loadImage, imageToCanvas, canvasToBlob, baseName, ext, errorBox, randInt, bufToHex, bufToB64, b64ToBuf, note, clear } from '../ui.js';
import { lib } from '../libs.js';

const SETS = { lower: 'abcdefghijklmnopqrstuvwxyz', upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', digits: '0123456789', symbols: '!@#$%^&*()-_=+[]{};:,.<>?/~' };
const AMBIG = /[Il1O0o]/g;
const WORDS = ('able acid aged also area army away baby back ball band bank base bath bear beat bell belt best bird blow blue boat body bone book boot born boss both bowl bulk burn bush busy cake call calm came camp card care cart case cash cast cell chat chip city clay club coal coat code cold come cook cool cope copy cord core corn cost crew crop dark data date dawn days dead deal dean dear debt deep deny desk dial diet disc dish dock door dose down draw drew drop drum dual duck duke dust duty each earn ease east easy edge else even ever exit face fact fair fall farm fast fate fear feed feel fern file fill film find fine fire firm fish five flag flat flow folk food foot ford form fort four free frog fuel full fund gain game gate gear gift girl give glad glow goal gold golf gone good gray grew grid grip grow gulf hair half hall hand hang hard harm hawk head hear heat held hell help herb here hero hide high hill hint hire hold hole holy home hood hook hope horn host hour huge hunt idea inch iron item jade jazz join joke jump june jury just keen keep kept kick kind king kiss kite knee knew know lack lady laid lake lamp land lane last late lawn lead leaf lean left lens less life lift like lime line link lion list live load loan lock loft logo long look loop lord lose loss lost loud love luck lung made mail main make male mall many maps mark mars mask mass mate maze meal mean meat meet melt menu mere mesh mild mile milk mill mind mine mint miss mode mood moon more moss most move much must name navy near neat neck need nest news next nice nine node none noon norm nose note oaks oath odds okay once only onto open oven over pace pack page paid pain pair palm park part pass past path peak pear peel pick pier pile pine pink pipe plan play plot plug plus poem poet pole pond pool poor port pose post pour pray pull pump pure push quiz race rack rail rain rank rare rate read real rear reef rely rent rest rice rich ride ring rise risk road rock role roll roof room root rope rose ruby rule rush safe sage sail salt same sand save seal seat seed seek seem seen self sell send ship shoe shop shot show shut sick side sign silk sing sink site size skin slip slow snow soap sock soft soil sold sole some song soon sort soul soup spin spot star stay stem step stir stop such suit sure swan swim tail take tale talk tall tank tape task team tear tell tend tent term test text than that them then they thin this tide tidy tile time tiny tone tool tour town tree trip true tube tune turn twin type unit upon used user vast very view vine void vote wage wait wake walk wall want warm wash wave weak wear week well went west what when whip wide wife wild will wind wine wing wire wise wish wolf wood wool word wore work yard yarn year yell yoga zero zone').split(' ');

function randomFrom(chars, n) { let s = ''; for (let i = 0; i < n; i++) s += chars[randInt(0, chars.length - 1)]; return s; }
function entropy(len, pool) { return Math.round(len * Math.log2(pool)); }
function strength(bits) { return bits < 40 ? 'Weak' : bits < 60 ? 'Fair' : bits < 80 ? 'Strong' : 'Very strong'; }

function randomBytesTool(root, encode, label) {
  const len = num(32, { min: 1, max: 4096 }); const count = num(5, { min: 1, max: 200 });
  const o = textarea({ readonly: true, rows: 8 });
  const gen = () => { const lines = []; for (let i = 0; i < Math.min(200, +count.value || 1); i++) { const b = crypto.getRandomValues(new Uint8Array(Math.min(4096, +len.value || 1))); lines.push(encode(b)); } o.value = lines.join('\n'); };
  len.oninput = count.oninput = gen;
  root.append(panel(row(field(label, len), field('How many', count)), h('div', { style: { marginTop: '12px' } }, actions(button('Generate', gen, 'primary'), copyBtn(() => o.value)))), o);
  gen();
}

export default {
  'password-generator'(root) {
    const len = num(20, { min: 4, max: 256 });
    const sets = Object.fromEntries(Object.keys(SETS).map(k => [k, checkbox(k[0].toUpperCase() + k.slice(1), true)]));
    const noAmb = checkbox('Avoid look-alikes (I l 1 O 0)', false);
    const count = num(5, { min: 1, max: 100 });
    const big = h('div', { class: 'big mono', style: { fontSize: '22px', wordBreak: 'break-all' } });
    const info = h('p', { class: 'note' });
    const list = out();
    const gen = () => {
      let pool = Object.entries(sets).filter(([, c]) => c.checked).map(([k]) => SETS[k]).join('');
      if (noAmb.checked) pool = pool.replace(AMBIG, '');
      if (!pool) { big.textContent = 'Pick at least one character set'; return; }
      const n = Math.max(4, Math.min(256, +len.value || 16));
      const pw = Array.from({ length: Math.max(1, Math.min(100, +count.value || 1)) }, () => randomFrom(pool, n));
      big.textContent = pw[0]; list.textContent = pw.slice(1).join('\n');
      const bits = entropy(n, pool.length); info.textContent = `${bits} bits of entropy · ${strength(bits)}`;
    };
    [len, count, noAmb, ...Object.values(sets)].forEach(c => c.addEventListener('input', gen) || c.addEventListener('change', gen));
    root.append(panel(big, info, actions(button('Regenerate', gen, 'primary'), copyBtn(() => big.textContent))),
      panel(row(field('Length', len), field('How many', count)), h('div', { class: 'row', style: { marginTop: '12px' } }, ...Object.values(sets), noAmb)),
      field('More', list));
    gen();
  },
  'passphrase-generator'(root) {
    const n = num(5, { min: 2, max: 20 }); const sep = select([['-', 'Hyphen'], [' ', 'Space'], ['.', 'Dot'], ['_', 'Underscore'], ['', 'None']], '-');
    const cap = checkbox('Capitalise', true); const dig = checkbox('Add a number', true);
    const big = h('div', { class: 'big mono', style: { fontSize: '22px', wordBreak: 'break-all' } }); const info = h('p', { class: 'note' });
    const gen = () => {
      const k = Math.max(2, Math.min(20, +n.value || 5));
      let w = Array.from({ length: k }, () => WORDS[randInt(0, WORDS.length - 1)]);
      if (cap.checked) w = w.map(x => x[0].toUpperCase() + x.slice(1));
      if (dig.checked) w[randInt(0, k - 1)] += randInt(0, 99);
      big.textContent = w.join(sep.value);
      info.textContent = `${Math.round(k * Math.log2(WORDS.length) + (dig.checked ? 6.6 : 0))} bits of entropy from a ${WORDS.length}-word list`;
    };
    [n, sep, cap, dig].forEach(c => { c.addEventListener('input', gen); c.addEventListener('change', gen); });
    root.append(panel(big, info, actions(button('Regenerate', gen, 'primary'), copyBtn(() => big.textContent))),
      panel(row(field('Words', n), field('Separator', sep), cap, dig)));
    gen();
  },
  'pin-generator'(root) {
    const len = num(6, { min: 3, max: 20 }); const count = num(10, { min: 1, max: 500 });
    const noRep = checkbox('Avoid easy patterns (1111, 1234)', true);
    const o = out();
    const weak = (p) => /^(\d)\1+$/.test(p) || '0123456789'.includes(p) || '9876543210'.includes(p);
    const gen = () => { const r = []; while (r.length < Math.min(500, +count.value || 1)) { const p = randomFrom(SETS.digits, Math.max(3, Math.min(20, +len.value || 4))); if (!noRep.checked || !weak(p)) r.push(p); } o.textContent = r.join('\n'); };
    [len, count, noRep].forEach(c => { c.addEventListener('input', gen); c.addEventListener('change', gen); });
    root.append(panel(row(field('Digits', len), field('How many', count), noRep), h('div', { style: { marginTop: '12px' } }, actions(button('Generate', gen, 'primary'), copyBtn(() => o.textContent)))), o);
    gen();
  },
  'random-hex'(root) { randomBytesTool(root, bufToHex, 'Bytes'); },
  'random-base64'(root) {
    const url = checkbox('URL-safe', false);
    randomBytesTool(root, (b) => { const s = bufToB64(b); return url.checked ? s.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : s; }, 'Bytes');
    root.firstChild.querySelector('.row').append(url);
  },
  'exif-viewer'(root) {
    const res = h('div'); const err = errorBox();
    root.append(fileDrop({ accept: 'image/*,.heic,.tif,.tiff', onFiles: async ([f]) => {
      clear(res); err.textContent = '';
      try {
        const exifr = await lib.exifr();
        const data = await exifr.parse(f, { tiff: true, exif: true, gps: true, iptc: true, xmp: true, icc: false, translateValues: true, reviveValues: true });
        if (!data || !Object.keys(data).length) { res.append(note('No metadata found in this image.')); return; }
        const rows = Object.entries(data).filter(([, v]) => v != null && typeof v !== 'object' || v instanceof Date || Array.isArray(v)).map(([k, v]) => [k, v instanceof Date ? v.toLocaleString() : Array.isArray(v) ? v.join(', ') : String(v)]);
        if (data.latitude != null) res.append(panel(h('b', {}, 'Location: '), `${data.latitude.toFixed(6)}, ${data.longitude.toFixed(6)} `, h('a', { href: `https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}#map=15/${data.latitude}/${data.longitude}`, target: '_blank', rel: 'noopener', style: { color: 'var(--accent)' } }, 'Open map ↗')));
        res.append(panel(h('p', { class: 'note' }, `${f.name} · ${rows.length} fields`), table(['Tag', 'Value'], rows)));
      } catch (e) { err.textContent = e.message; }
    } }), err, res);
  },
  'exif-remover'(root) {
    const res = h('div'); const err = errorBox();
    root.append(fileDrop({ accept: 'image/jpeg,image/png,image/webp', multiple: true, onFiles: async (files) => {
      clear(res); err.textContent = '';
      for (const f of files) {
        try {
          const img = await loadImage(f); const c = imageToCanvas(img);
          const e = ext(f.name); const type = e === 'png' ? 'image/png' : e === 'webp' ? 'image/webp' : 'image/jpeg';
          const blob = await canvasToBlob(c, type, 0.95);
          res.append(h('div', { class: 'files' }, h('div', {}, h('span', {}, f.name), h('span', {}, button('Download clean copy', () => download(blob, baseName(f.name) + '-clean.' + (e === 'jpeg' ? 'jpg' : e || 'jpg')), 'sm')))));
        } catch (x) { err.textContent = f.name + ': ' + x.message; }
      }
    } }), note('Images are re-encoded in your browser, which drops EXIF, GPS, camera and editing metadata.'), err, res);
  },
  'jwt-inspect'(root) {
    const inp = textarea({ rows: 5, placeholder: 'Paste a JWT (header.payload.signature)' });
    const res = h('div'); const err = errorBox();
    const dec = (s) => JSON.parse(new TextDecoder().decode(b64ToBuf(s)));
    const run = () => {
      clear(res); err.textContent = ''; const t = inp.value.trim(); if (!t) return;
      try {
        const [hd, pl, sig] = t.split('.'); const header = dec(hd), payload = dec(pl);
        const now = Date.now() / 1000; const claims = [];
        for (const k of ['iat', 'nbf', 'exp']) if (payload[k]) claims.push([k, new Date(payload[k] * 1000).toLocaleString()]);
        const status = payload.exp ? (payload.exp < now ? h('span', { class: 'error' }, 'Expired') : h('span', { class: 'ok' }, 'Not expired')) : 'No exp claim';
        res.append(panel(kv([['Algorithm', header.alg || '-'], ['Type', header.typ || '-'], ['Status', status], ...claims, ['Signature', sig ? sig.length + ' chars (not verified)' : 'none']])),
          h('div', { class: 'cols' }, field('Header', out(JSON.stringify(header, null, 2))), field('Payload', out(JSON.stringify(payload, null, 2)))));
      } catch { err.textContent = 'That does not look like a valid JWT.'; }
    };
    inp.addEventListener('input', run);
    root.append(inp, err, res);
  },
};
