// Utilities: calculators, converters, clocks, QR / barcodes, random tools, audio tools.
import { h, panel, row, cols, field, input, num, checkbox, select, textarea, button, copyBtn, copy, actions, out, kv, table, stats, fileDrop, download, errorBox, note, clear, fmt, calc, converter, textTool, opt, canvasToBlob, loadImage, randInt, every, onLeave, debounce, toast, range, color } from '../ui.js';
import { lib } from '../libs.js';

/* ================= shared helpers ================= */
const SYMS = [['₹', '₹ INR'], ['$', '$ USD'], ['€', '€ EUR'], ['£', '£ GBP'], ['', 'No symbol']];
const curF = () => ({ id: 'cur', label: 'Currency', type: 'select', options: SYMS, value: '₹' });
const money = (s, n, d = 2) => (n == null || !isFinite(n)) ? '-' : (n < 0 ? '-' : '') + s + Math.abs(n).toLocaleString(s === '₹' ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = (n, d = 2) => (n == null || !isFinite(n)) ? '-' : n.toLocaleString(undefined, { maximumFractionDigits: d }) + '%';
const ok = (...xs) => { if (xs.some(x => !isFinite(x))) throw new Error('Fill in every field with a number.'); };
const pad = (n, l = 2) => String(n).padStart(l, '0');
const sect = (root, title, cfg, first) => { const d = h('div', { style: { marginTop: first ? '0' : '22px' } }, h('h3', { style: { margin: '0 0 8px' } }, title)); root.append(d); return calc(d, cfg); };
const gcdN = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
const gcdB = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
const hms = (s) => { s = Math.max(0, Math.round(s)); return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`; };
const bigNum = (txt) => h('div', { class: 'big mono', style: { fontSize: '40px', textAlign: 'center', margin: '8px 0' } }, txt);
const parseNums = (t) => (t.match(/[-+]?(?:\d[\d,]*\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) || []).map(x => parseFloat(x.replace(/,/g, ''))).filter(isFinite);

/* dates (all UTC day arithmetic on ms values) */
const DAY = 86400000;
const WDN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const nowLocalInput = (offsetMs = 0) => { const d = new Date(Date.now() + offsetMs); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const U = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) throw new Error('Pick a valid date.'); return Date.UTC(+m[1], +m[2] - 1, +m[3]); };
const ds = (ms) => new Date(ms).toISOString().slice(0, 10);
const longDate = (ms) => new Date(ms).toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
const addMonthsMs = (ms, n) => { const d = new Date(ms); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1)); const y = t.getUTCFullYear(), m = t.getUTCMonth(); return Date.UTC(y, m, Math.min(d.getUTCDate(), dim(y, m))); };
function ymdDiff(a, b) { // a <= b
  const A = new Date(a), B = new Date(b);
  let months = (B.getUTCFullYear() - A.getUTCFullYear()) * 12 + B.getUTCMonth() - A.getUTCMonth();
  if (addMonthsMs(a, months) > b) months--;
  return { y: Math.floor(months / 12), m: months % 12, d: Math.round((b - addMonthsMs(a, months)) / DAY) };
}
function isoWeek(ms) {
  const d = new Date(ms); const dn = (d.getUTCDay() + 6) % 7;
  const thu = ms - dn * DAY + 3 * DAY; const yr = new Date(thu).getUTCFullYear();
  const jan4 = Date.UTC(yr, 0, 4); const w1thu = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY + 3 * DAY;
  return { week: 1 + Math.round((thu - w1thu) / (7 * DAY)), year: yr, mon: ms - dn * DAY };
}
const dayOfYear = (ms) => Math.round((ms - Date.UTC(new Date(ms).getUTCFullYear(), 0, 1)) / DAY) + 1;
function countDays(s, e, weekend, holidays) { // inclusive range s..e (ms), returns counts
  let work = 0, wk = 0, hol = 0;
  for (let t = s; t <= e; t += DAY) {
    const dow = new Date(t).getUTCDay();
    if (weekend.has(dow)) wk++; else if (holidays.has(ds(t))) hol++; else work++;
  }
  return { work, wk, hol };
}

/* time zones */
const FALLBACK_ZONES = ['UTC', 'Pacific/Honolulu', 'America/Anchorage', 'America/Los_Angeles', 'America/Denver', 'America/Chicago', 'America/New_York', 'America/Toronto', 'America/Mexico_City', 'America/Bogota', 'America/Sao_Paulo', 'America/Argentina/Buenos_Aires', 'Atlantic/Reykjavik', 'Europe/London', 'Europe/Dublin', 'Europe/Lisbon', 'Europe/Paris', 'Europe/Berlin', 'Europe/Madrid', 'Europe/Rome', 'Europe/Amsterdam', 'Europe/Zurich', 'Europe/Stockholm', 'Europe/Athens', 'Europe/Istanbul', 'Europe/Moscow', 'Africa/Cairo', 'Africa/Lagos', 'Africa/Nairobi', 'Africa/Johannesburg', 'Asia/Dubai', 'Asia/Tehran', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Dhaka', 'Asia/Bangkok', 'Asia/Jakarta', 'Asia/Singapore', 'Asia/Hong_Kong', 'Asia/Shanghai', 'Asia/Manila', 'Asia/Seoul', 'Asia/Tokyo', 'Australia/Perth', 'Australia/Adelaide', 'Australia/Sydney', 'Pacific/Auckland'];
const ZONES = (() => { try { const z = Intl.supportedValuesOf('timeZone'); return z.includes('UTC') ? z : ['UTC', ...z]; } catch { return FALLBACK_ZONES; } })();
const LOCAL_ZONE = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } })();
const dtfCache = {};
const validZone = (z) => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch { return false; } };
function tzOffsetMin(zone, ts) {
  const f = dtfCache[zone] ||= new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const p = {}; for (const x of f.formatToParts(new Date(ts))) p[x.type] = +x.value;
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second) - Math.floor(ts / 1000) * 1000) / 60000);
}
function zonedToUTC(y, mo, d, hh, mi, ss, zone) {
  const guess = Date.UTC(y, mo - 1, d, hh, mi, ss); const off = tzOffsetMin(zone, guess);
  let t = guess - off * 60000; const off2 = tzOffsetMin(zone, t); if (off2 !== off) t = guess - off2 * 60000; return t;
}
const offStr = (m, colon = true) => (m < 0 ? '-' : '+') + pad(Math.floor(Math.abs(m) / 60)) + (colon ? ':' : '') + pad(Math.abs(m) % 60);
const fmtZ = (ts, zone, opts) => new Intl.DateTimeFormat(undefined, { timeZone: zone, ...opts }).format(new Date(ts));
const zoneLabel = (z) => z === 'UTC' ? 'UTC' : z.split('/').slice(1).join(' / ').replace(/_/g, ' ') || z;
const parseLocalInput = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(v || ''); if (!m) throw new Error('Pick a date and time.'); return m.slice(1).map(x => +(x || 0)); };

/* audio */
function audioCtx() {
  let ctx;
  return () => {
    if (!ctx) { ctx = new (window.AudioContext || window.webkitAudioContext)(); onLeave(() => { try { ctx.close(); } catch { } }); }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };
}
function tone(ctx, when, freq, dur, vol = 0.3, type = 'sine') {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, when); g.gain.linearRampToValueAtTime(vol, when + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  o.connect(g).connect(ctx.destination); o.start(when); o.stop(when + dur + 0.03);
}
const alarmSound = (ctx) => [0, 0.28, 0.56, 1.0, 1.28, 1.56].forEach(at => tone(ctx, ctx.currentTime + at, 988, 0.2, 0.35));

/* ================= unit tables ================= */
const UNITS = {
  length: { from: 'm', to: 'ft', units: { mm: ['Millimetre (mm)', 0.001], cm: ['Centimetre (cm)', 0.01], m: ['Metre (m)', 1], km: ['Kilometre (km)', 1000], um: ['Micrometre (µm)', 1e-6], in: ['Inch (in)', 0.0254], ft: ['Foot (ft)', 0.3048], yd: ['Yard (yd)', 0.9144], mi: ['Mile (mi)', 1609.344], nmi: ['Nautical mile', 1852], mil: ['Mil / thou', 0.0000254] } },
  weight: { from: 'kg', to: 'lb', units: { mg: ['Milligram (mg)', 1e-6], g: ['Gram (g)', 0.001], kg: ['Kilogram (kg)', 1], t: ['Metric tonne (t)', 1000], oz: ['Ounce (oz)', 0.028349523125], lb: ['Pound (lb)', 0.45359237], st: ['Stone (st)', 6.35029318], ust: ['US short ton', 907.18474], lt: ['Long ton (UK)', 1016.0469088], ct: ['Carat (ct)', 0.0002], tola: ['Tola', 0.0116638038] } },
  temperature: { from: 'c', to: 'f', units: { c: ['Celsius (°C)', x => x, x => x], f: ['Fahrenheit (°F)', x => (x - 32) * 5 / 9, c => c * 9 / 5 + 32], k: ['Kelvin (K)', x => x - 273.15, c => c + 273.15], r: ['Rankine (°R)', x => (x - 491.67) * 5 / 9, c => c * 9 / 5 + 491.67] } },
  speed: { from: 'kmh', to: 'mph', units: { ms: ['Metre/second (m/s)', 1], kmh: ['Kilometre/hour (km/h)', 1 / 3.6], mph: ['Mile/hour (mph)', 0.44704], kn: ['Knot (kn)', 1852 / 3600], fps: ['Foot/second (ft/s)', 0.3048], mach: ['Mach (sea level)', 340.29], c: ['Speed of light', 299792458] } },
  area: { from: 'm2', to: 'ft2', units: { mm2: ['Square millimetre', 1e-6], cm2: ['Square centimetre', 1e-4], m2: ['Square metre (m²)', 1], ha: ['Hectare (ha)', 10000], km2: ['Square kilometre', 1e6], in2: ['Square inch', 0.00064516], ft2: ['Square foot (ft²)', 0.09290304], yd2: ['Square yard (yd²)', 0.83612736], ac: ['Acre', 4046.8564224], mi2: ['Square mile', 2589988.110336], cent: ['Cent (India)', 40.4685642] } },
  volume: { from: 'l', to: 'gal', units: { ml: ['Millilitre (mL)', 0.001], l: ['Litre (L)', 1], m3: ['Cubic metre (m³)', 1000], cm3: ['Cubic centimetre', 0.001], tsp: ['Teaspoon (US)', 0.00492892159375], tbsp: ['Tablespoon (US)', 0.01478676478125], floz: ['Fluid ounce (US)', 0.0295735295625], cup: ['Cup (US)', 0.2365882365], pt: ['Pint (US)', 0.473176473], qt: ['Quart (US)', 0.946352946], gal: ['Gallon (US)', 3.785411784], ipt: ['Pint (UK)', 0.56826125], igal: ['Gallon (UK)', 4.54609], ft3: ['Cubic foot', 28.316846592] } },
  bytes: { from: 'mb', to: 'mib', units: { bit: ['Bit', 0.125], B: ['Byte (B)', 1], KB: ['Kilobyte (KB, 1000)', 1e3], MB: ['Megabyte (MB)', 1e6], GB: ['Gigabyte (GB)', 1e9], TB: ['Terabyte (TB)', 1e12], PB: ['Petabyte (PB)', 1e15], KiB: ['Kibibyte (KiB, 1024)', 1024], MiB: ['Mebibyte (MiB)', 1048576], GiB: ['Gibibyte (GiB)', 1073741824], TiB: ['Tebibyte (TiB)', 1099511627776], Kb: ['Kilobit (Kb)', 125], Mb: ['Megabit (Mb)', 125000], Gb: ['Gigabit (Gb)', 125000000] } },
};
UNITS.bytes.from = 'MB'; UNITS.bytes.to = 'MiB';
const unitTool = (key) => (root) => converter(root, { units: UNITS[key].units, from: UNITS[key].from, to: UNITS[key].to, value: 1 });

/* ================= loans ================= */
function amortise(P, annualRate, n, extra = 0) {
  const r = annualRate / 1200;
  const pmt = r === 0 ? P / n : P * r / (1 - Math.pow(1 + r, -n));
  const rows = []; let bal = P, ti = 0, m = 0;
  while (bal > 0.005 && m < 1200) {
    m++; const int = bal * r; let pr = pmt - int + extra; if (pr > bal || m === n && !extra) pr = bal;
    if (pr < 0) pr = 0; bal -= pr; if (bal < 0.005) bal = 0; ti += int; rows.push([m, pr + int, pr, int, bal]);
  }
  return { pmt, rows, ti, months: m };
}
function loanResult(s, P, rate, months, o = {}) {
  const a = amortise(P, rate, months, o.extra || 0); const total = P + a.ti;
  const mp = a.pmt + (o.escrow || 0);
  const yrs = Math.floor(a.months / 12), mo = a.months % 12;
  const st = [[o.escrow ? 'Monthly payment (P+I)' : 'Monthly payment', money(s, a.pmt)]];
  if (o.escrow) st.push(['Total monthly with tax & insurance', money(s, mp)]);
  st.push(['Total interest', money(s, a.ti)], ['Total paid (principal + interest)', money(s, total)], ['Payoff time', `${yrs ? yrs + ' yr ' : ''}${mo ? mo + ' mo' : ''}`.trim() || '0'], ['Interest as % of principal', pct(a.ti / P * 100)]);
  if (o.fee) st.push(['Processing fee', money(s, o.fee)], ['Total cost incl. fee', money(s, total + o.fee)]);
  if (o.extra) st.push(['Months saved by extra payments', String(months - a.months)]);
  const yearly = []; for (const r of a.rows) { const y = Math.ceil(r[0] / 12); (yearly[y - 1] ||= [y, 0, 0, 0])[1] += r[2]; yearly[y - 1][2] += r[3]; yearly[y - 1][3] = r[4]; }
  return h('div', {}, stats(st),
    h('h3', { style: { margin: '18px 0 8px' } }, 'Yearly summary'),
    table(['Year', 'Principal paid', 'Interest paid', 'Balance'], yearly.map(y => [y[0], money(s, y[1]), money(s, y[2]), money(s, y[3])])),
    h('details', { style: { marginTop: '14px' } }, h('summary', { style: { cursor: 'pointer' } }, `Monthly amortization schedule (${a.rows.length} rows)`),
      table(['Month', 'Payment', 'Principal', 'Interest', 'Balance'], a.rows.map(r => [r[0], money(s, r[1]), money(s, r[2]), money(s, r[3]), money(s, r[4])]))));
}
const termMonths = (v) => (v.unit === 'months' ? v.term : v.term * 12);
const unitSel = (val = 'years') => ({ id: 'unit', label: 'Term in', type: 'select', options: [['years', 'Years'], ['months', 'Months']], value: val });

/* ================= number to words ================= */
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const INTL = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion', 'septillion', 'octillion', 'nonillion', 'decillion'];
const INDP = ['', 'thousand', 'lakh', 'crore', 'arab', 'kharab', 'neel', 'padma', 'shankh'];
function below1000(n, and) {
  const p = []; const hd = Math.floor(n / 100), r = n % 100;
  if (hd) p.push(ONES[hd] + ' hundred');
  if (r) { if (hd && and) p.push('and'); p.push(r < 20 ? ONES[r] : TENS[Math.floor(r / 10)] + (r % 10 ? '-' + ONES[r % 10] : '')); }
  return p.join(' ');
}
function intWords(bi, system, and) {
  if (bi === 0n) return 'zero';
  const s = bi.toString(); const g = [];
  if (system === 'indian') { let rest = s; g.push(rest.slice(-3)); rest = rest.slice(0, -3); while (rest.length) { g.push(rest.slice(-2)); rest = rest.slice(0, -2); } }
  else { let rest = s; while (rest.length) { g.push(rest.slice(-3)); rest = rest.slice(0, -3); } }
  const names = system === 'indian' ? INDP : INTL;
  if (g.length > names.length) throw new Error('That number is too large to spell out.');
  const parts = [];
  for (let i = g.length - 1; i >= 0; i--) {
    const n = +g[i]; if (!n) continue;
    if (i === 0) parts.push((and && n < 100 && parts.length ? 'and ' : '') + below1000(n, and));
    else parts.push(below1000(n, and && system !== 'indian' ? true : false) + ' ' + names[i]);
  }
  return parts.join(' ');
}
const ORD = { one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' };
function ordinalize(w) {
  return w.replace(/([a-z]+)$/i, (m) => ORD[m] || (m.endsWith('y') ? m.slice(0, -1) + 'ieth' : m + 'th'));
}
function numberWords(txt, { system = 'international', and = false, ordinal = false } = {}) {
  let t = txt.trim().replace(/[,\s_]/g, ''); if (!t) return '';
  const m = /^([-+]?)(\d*)(?:\.(\d+))?$/.exec(t); if (!m || (!m[2] && !m[3])) throw new Error(`"${txt.trim()}" is not a plain number`);
  const neg = m[1] === '-'; const ip = BigInt(m[2] || '0');
  let w = intWords(ip, system, and);
  if (ordinal && !m[3]) w = ordinalize(w);
  if (m[3]) w += ' point ' + [...m[3]].map(d => ONES[+d]).join(' ');
  return (neg && (ip !== 0n || m[3]) ? 'minus ' : '') + w;
}
const titleCase = (s) => s.replace(/\b[a-z]/g, c => c.toUpperCase());
const CURRENCIES = {
  INR: ['Rupee', 'Rupees', 'Paisa', 'Paise', 'indian'], USD: ['Dollar', 'Dollars', 'Cent', 'Cents', 'international'], EUR: ['Euro', 'Euros', 'Cent', 'Cents', 'international'],
  GBP: ['Pound', 'Pounds', 'Penny', 'Pence', 'international'], AED: ['Dirham', 'Dirhams', 'Fils', 'Fils', 'international'], CAD: ['Dollar', 'Dollars', 'Cent', 'Cents', 'international'], AUD: ['Dollar', 'Dollars', 'Cent', 'Cents', 'international'], SGD: ['Dollar', 'Dollars', 'Cent', 'Cents', 'international'],
};
function amountWords(txt, { cur = 'INR', system = 'auto', and = false, only = true } = {}) {
  const c = CURRENCIES[cur]; const t = txt.trim().replace(/[,\s_]/g, '').replace(/^[-+]/, ''); if (!t) return '';
  const m = /^(\d*)(?:\.(\d*))?$/.exec(t); if (!m || (!m[1] && !m[2])) throw new Error(`"${txt.trim()}" is not an amount`);
  const f = m[2] || ''; let total = BigInt(m[1] || '0') * 100n + BigInt((f + '00').slice(0, 2)); if (f[2] >= '5') total += 1n;
  const whole = total / 100n, cents = Number(total % 100n); const sys = system === 'auto' ? c[4] : system;
  const parts = [];
  if (whole > 0n || cents === 0) parts.push(intWords(whole, sys, and) + ' ' + (whole === 1n ? c[0] : c[1]));
  if (cents) parts.push(intWords(BigInt(cents), sys, false) + ' ' + (cents === 1 ? c[2] : c[3]));
  return titleCase(parts.join(' and ')).replace(/ And /g, ' and ') + (only ? ' Only' : '');
}

/* ================= scientific expression parser ================= */
function sciEval(src, { deg = true, ans = 0 } = {}) {
  const s = src.replace(/×/g, '*').replace(/÷/g, '/').replace(/[−–]/g, '-').replace(/π/g, ' pi ').replace(/√\s*\(/g, 'sqrt(').replace(/√/g, 'sqrt ');
  const toks = []; const re = /\s*(?:((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)|([-+*\/^%!(),]))/y; let pos = 0;
  while (pos < s.length) {
    if (/^\s*$/.test(s.slice(pos))) break;
    re.lastIndex = pos; const m = re.exec(s); if (!m) throw new Error('Unexpected "' + s.slice(pos).trim()[0] + '"');
    pos = re.lastIndex; if (m[1] != null) toks.push({ t: 'n', v: parseFloat(m[1]) }); else if (m[2]) toks.push({ t: 'i', v: m[2].toLowerCase() }); else toks.push({ t: 'o', v: m[3] });
  }
  let p = 0; const peek = () => toks[p], isOp = (v) => toks[p] && toks[p].t === 'o' && toks[p].v === v;
  const rad = (x) => deg ? x * Math.PI / 180 : x, back = (x) => deg ? x * 180 / Math.PI : x;
  const clean = (x) => Math.abs(x) < 1e-12 ? 0 : x;
  const fact = (n) => { if (!Number.isInteger(n) || n < 0) throw new Error('Factorial needs a whole number ≥ 0'); if (n > 170) throw new Error('Factorial too large (max 170!)'); let r = 1; for (let i = 2; i <= n; i++) r *= i; return r; };
  const F = {
    sin: x => clean(Math.sin(rad(x))), cos: x => clean(Math.cos(rad(x))),
    tan: x => { if (deg && Math.abs(((x % 180) + 180) % 180 - 90) < 1e-9) throw new Error('tan is undefined here'); return clean(Math.tan(rad(x))); },
    asin: x => back(Math.asin(x)), acos: x => back(Math.acos(x)), atan: x => back(Math.atan(x)),
    sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, ln: Math.log, log: Math.log10, log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, cbrt: Math.cbrt, abs: Math.abs, exp: Math.exp,
    floor: Math.floor, ceil: Math.ceil, round: Math.round, sign: Math.sign, fact, pow: Math.pow, min: Math.min, max: Math.max, mod: (a, b) => a - b * Math.floor(a / b),
  };
  const C = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI, ans };
  function expr() { let v = term(); while (isOp('+') || isOp('-')) { const o = toks[p++].v; const r = term(); v = o === '+' ? v + r : v - r; } return v; }
  function term() {
    let v = unary();
    for (;;) {
      const t = peek(); if (!t) break;
      if (t.t === 'o' && (t.v === '*' || t.v === '/' || t.v === '%')) { p++; const r = unary(); v = t.v === '*' ? v * r : t.v === '/' ? v / r : v % r; }
      else if (t.t === 'n' || t.t === 'i' || (t.t === 'o' && t.v === '(')) v *= unary();
      else break;
    }
    return v;
  }
  function unary() { if (isOp('-')) { p++; return -unary(); } if (isOp('+')) { p++; return unary(); } return power(); }
  function power() { const b = postfix(); if (isOp('^')) { p++; return Math.pow(b, unary()); } return b; }
  function postfix() { let v = primary(); while (isOp('!')) { p++; v = fact(v); } return v; }
  function primary() {
    const t = toks[p++]; if (!t) throw new Error('Expression is incomplete');
    if (t.t === 'n') return t.v;
    if (t.t === 'o' && t.v === '(') { const v = expr(); if (!isOp(')')) throw new Error('Missing )'); p++; return v; }
    if (t.t === 'i') {
      if (F[t.v]) {
        if (isOp('(')) { p++; const args = []; if (!isOp(')')) { args.push(expr()); while (isOp(',')) { p++; args.push(expr()); } } if (!isOp(')')) throw new Error('Missing )'); p++; return F[t.v](...args); }
        return F[t.v](power());
      }
      if (t.v in C) return C[t.v];
      throw new Error('Unknown name "' + t.v + '"');
    }
    throw new Error('Unexpected "' + t.v + '"');
  }
  if (!toks.length) return null;
  const v = expr(); if (p < toks.length) throw new Error('Unexpected "' + toks[p].v + '"');
  return v;
}
function fmtResult(r) {
  if (r == null) return '';
  if (!isFinite(r)) throw new Error('Result is not a finite number');
  if (Math.abs(r) >= 1e15 || (r !== 0 && Math.abs(r) < 1e-9)) return r.toExponential(9).replace(/\.?0+e/, 'e').replace('e+', 'e');
  return String(+r.toPrecision(13));
}

/* ================= QR ================= */
const mkCtrl = (f) => {
  if (f.type === 'select') return select(f.options, f.value);
  if (f.type === 'textarea') return textarea({ value: f.value || '', rows: f.rows || 3, placeholder: f.placeholder || '' });
  if (f.type === 'checkbox') return checkbox(f.label, !!f.value);
  return input({ type: f.type || 'text', value: f.value || '', placeholder: f.placeholder || '' });
};
const cval = (c) => c.box ? c.checked : c.value;
const wesc = (s) => String(s).replace(/([\\;,:"])/g, '\\$1');
const vesc = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const QR_FORMS = {
  text: { label: 'Text or link', fields: [{ id: 'text', label: 'Text or URL', type: 'textarea', value: 'https://example.com', rows: 3 }], payload: v => v.text },
  wifi: { label: 'Wi-Fi', fields: [{ id: 'ssid', label: 'Network name (SSID)', value: 'MyNetwork' }, { id: 'pass', label: 'Password', value: '' }, { id: 'type', label: 'Security', type: 'select', options: [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', 'None (open)']], value: 'WPA' }, { id: 'hidden', label: 'Hidden network', type: 'checkbox' }],
    payload: v => v.ssid ? `WIFI:T:${v.type};S:${wesc(v.ssid)};${v.type === 'nopass' ? '' : `P:${wesc(v.pass)};`}${v.hidden ? 'H:true;' : ''};` : '' },
  vcard: { label: 'Contact (vCard)', fields: [{ id: 'first', label: 'First name', value: 'Asha' }, { id: 'last', label: 'Last name', value: 'Rao' }, { id: 'org', label: 'Company' }, { id: 'title', label: 'Job title' }, { id: 'tel', label: 'Mobile phone', value: '+91 98765 43210' }, { id: 'tel2', label: 'Work phone' }, { id: 'email', label: 'Email', value: 'asha@example.com' }, { id: 'url', label: 'Website' }, { id: 'street', label: 'Street' }, { id: 'city', label: 'City' }, { id: 'state', label: 'State / region' }, { id: 'zip', label: 'Postal code' }, { id: 'country', label: 'Country' }, { id: 'note', label: 'Note' }],
    payload: v => {
      if (!(v.first || v.last || v.org)) return '';
      const L = ['BEGIN:VCARD', 'VERSION:3.0', `N:${vesc(v.last)};${vesc(v.first)};;;`, `FN:${vesc((v.first + ' ' + v.last).trim() || v.org)}`];
      if (v.org) L.push('ORG:' + vesc(v.org)); if (v.title) L.push('TITLE:' + vesc(v.title));
      if (v.tel) L.push('TEL;TYPE=CELL:' + v.tel.trim()); if (v.tel2) L.push('TEL;TYPE=WORK,VOICE:' + v.tel2.trim());
      if (v.email) L.push('EMAIL:' + v.email.trim()); if (v.url) L.push('URL:' + v.url.trim());
      if (v.street || v.city || v.state || v.zip || v.country) L.push(`ADR;TYPE=WORK:;;${vesc(v.street)};${vesc(v.city)};${vesc(v.state)};${vesc(v.zip)};${vesc(v.country)}`);
      if (v.note) L.push('NOTE:' + vesc(v.note)); L.push('END:VCARD'); return L.join('\n');
    } },
  email: { label: 'Email', fields: [{ id: 'to', label: 'To', value: 'hello@example.com' }, { id: 'subject', label: 'Subject' }, { id: 'body', label: 'Message', type: 'textarea' }],
    payload: v => v.to ? 'mailto:' + v.to.trim() + (v.subject || v.body ? '?' + [v.subject && 'subject=' + encodeURIComponent(v.subject), v.body && 'body=' + encodeURIComponent(v.body)].filter(Boolean).join('&') : '') : '' },
  sms: { label: 'SMS', fields: [{ id: 'tel', label: 'Phone number', value: '+919876543210' }, { id: 'msg', label: 'Message', type: 'textarea' }], payload: v => v.tel ? `SMSTO:${v.tel.trim()}:${v.msg}` : '' },
  phone: { label: 'Phone call', fields: [{ id: 'tel', label: 'Phone number', value: '+919876543210' }], payload: v => v.tel ? 'tel:' + v.tel.trim() : '' },
  geo: { label: 'Location', fields: [{ id: 'lat', label: 'Latitude', value: '28.6139' }, { id: 'lon', label: 'Longitude', value: '77.2090' }], payload: v => v.lat && v.lon ? `geo:${v.lat.trim()},${v.lon.trim()}` : '' },
};
function qrTool(root, formKeys, chooser) {
  const ctrls = {}; const panels = {};
  const typeSel = select(formKeys.map(k => [k, QR_FORMS[k].label]), formKeys[0]);
  const err = errorBox(); const cv = h('canvas', { style: { maxWidth: '100%', height: 'auto', background: 'var(--surface)' } });
  const size = num(320, { min: 64, max: 2000 }), margin = num(2, { min: 0, max: 20 });
  const level = select([['L', 'Low (7%)'], ['M', 'Medium (15%)'], ['Q', 'Quartile (25%)'], ['H', 'High (30%)']], 'M');
  const fg = color('#000000'), bg = color('#ffffff'), transp = checkbox('Transparent background', false);
  const textOf = () => { const k = typeSel.value; const v = {}; for (const [id, c] of Object.entries(ctrls[k])) v[id] = cval(c); return QR_FORMS[k].payload(v); };
  const opts = () => ({ width: Math.max(64, Math.min(2000, +size.value || 320)), margin: Math.max(0, Math.min(20, +margin.value || 0)), errorCorrectionLevel: level.value, color: { dark: fg.value, light: transp.checked ? '#00000000' : bg.value } });
  const render = async () => {
    err.textContent = ''; const t = textOf();
    if (!t) { cv.getContext('2d').clearRect(0, 0, cv.width, cv.height); cv.width = 1; cv.height = 1; return; }
    try { const Q = await lib.qrcode(); await Q.toCanvas(cv, t, opts()); cv.style.width = Math.min(cv.width, 360) + 'px'; }
    catch (e) { err.textContent = /big|long|capacity|exceed/i.test(e.message || '') ? 'Too much data for a QR code. Shorten the content or lower the error correction.' : (e.message || String(e)); }
  };
  const rr = debounce(render, 120);
  for (const k of formKeys) {
    ctrls[k] = {}; const kids = QR_FORMS[k].fields.map(f => { const c = mkCtrl(f); ctrls[k][f.id] = c; c.addEventListener('input', rr); c.addEventListener('change', rr); return f.type === 'checkbox' ? c : field(f.label, c); });
    panels[k] = h('div', { class: 'row', style: { alignItems: 'flex-end' } }, ...kids);
    if (k !== formKeys[0]) panels[k].classList.add('hidden');
  }
  typeSel.addEventListener('change', () => { for (const k of formKeys) panels[k].classList.toggle('hidden', k !== typeSel.value); render(); });
  [size, margin, level, fg, bg, transp].forEach(c => { c.addEventListener('input', rr); c.addEventListener('change', rr); });
  const name = () => 'qr-' + typeSel.value;
  const png = button('Download PNG', async () => { if (cv.width > 1) download(await canvasToBlob(cv, 'image/png'), name() + '.png'); }, 'primary');
  const svg = button('Download SVG', async () => { const t = textOf(); if (!t) return; const Q = await lib.qrcode(); const o = opts(); const s = await Q.toString(t, { type: 'svg', margin: o.margin, width: o.width, errorCorrectionLevel: o.errorCorrectionLevel, color: o.color }); download(s, name() + '.svg', 'image/svg+xml'); });
  root.append(
    chooser ? panel(row(field('What should the code contain?', typeSel))) : '',
    panel(...formKeys.map(k => panels[k])),
    panel(row(field('Size (px)', size), field('Margin', margin), field('Error correction', level), field('Foreground', fg), field('Background', bg), transp)),
    panel(h('div', { style: { textAlign: 'center' } }, cv), err, h('div', { style: { marginTop: '12px' } }, actions(png, svg))));
  render();
}

/* ================= barcodes ================= */
const eanCheck = (digits) => { let s = 0; for (let i = 0; i < digits.length; i++) s += (i % 2 === 0 ? 3 : 1) * +digits[digits.length - 1 - i]; return (10 - s % 10) % 10; };
const BC_FORMATS = [['CODE128', 'Code 128 (auto)', 'Hello-123'], ['CODE128A', 'Code 128 A', 'HELLO'], ['CODE128B', 'Code 128 B', 'Hello123'], ['CODE128C', 'Code 128 C (digit pairs)', '12345678'], ['EAN13', 'EAN-13', '590123412345'], ['EAN8', 'EAN-8', '9638507'], ['UPC', 'UPC-A', '03600029145'], ['UPCE', 'UPC-E', '0123456'], ['CODE39', 'Code 39', 'CODE-39'], ['ITF14', 'ITF-14', '1234567890123'], ['ITF', 'Interleaved 2 of 5', '123456'], ['MSI', 'MSI', '123456'], ['pharmacode', 'Pharmacode', '1234'], ['codabar', 'Codabar', 'A12345B'], ['EAN5', 'EAN-5 (add-on)', '12345'], ['EAN2', 'EAN-2 (add-on)', '12']];
function barcodeTool(root, { formats, format, value, hint, normalize, info }) {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  const fmtSel = formats.length > 1 ? select(formats.map(f => [f[0], f[1]]), format) : null;
  const val = input({ value, placeholder: 'Value to encode' });
  const width = num(2, { min: 1, max: 8, step: 1 }), height = num(100, { min: 20, max: 400 }), margin = num(10, { min: 0, max: 60 });
  const text = checkbox('Show text under bars', true), fg = color('#000000'), bg = color('#ffffff');
  const err = errorBox(); const infoEl = h('p', { class: 'note' });
  let touched = false, cur = format;
  const render = async () => {
    err.textContent = ''; infoEl.textContent = ''; const f = fmtSel ? fmtSel.value : format;
    try {
      let v = val.value; if (normalize) { const r = normalize(v, f); v = r.value; if (r.info) infoEl.textContent = r.info; }
      if (!v) { svg.replaceChildren(); return; }
      const JsBarcode = await lib.jsbarcode(); svg.replaceChildren();
      JsBarcode(svg, v, { format: f, width: +width.value || 2, height: +height.value || 100, margin: +margin.value || 0, displayValue: text.checked, lineColor: fg.value, background: bg.value, fontSize: 16 });
      svg.style.maxWidth = '100%'; svg.style.height = 'auto';
    } catch (e) { svg.replaceChildren(); err.textContent = /valid input|invalid/i.test(e.message || '') || e === undefined ? 'That value is not valid for this barcode type. ' + (hint || '') : (e.message || String(e)); }
  };
  const rr = debounce(render, 120);
  if (fmtSel) fmtSel.addEventListener('change', () => { const s = BC_FORMATS.find(x => x[0] === fmtSel.value); if (!touched || val.value === (BC_FORMATS.find(x => x[0] === cur) || [])[2]) { val.value = s[2]; touched = false; } cur = fmtSel.value; render(); });
  val.addEventListener('input', () => { touched = true; rr(); });
  [width, height, margin, text, fg, bg].forEach(c => { c.addEventListener('input', rr); c.addEventListener('change', rr); });
  const svgText = () => new XMLSerializer().serializeToString(svg);
  const dlSvg = button('Download SVG', () => { if (svg.childNodes.length) download(svgText(), 'barcode.svg', 'image/svg+xml'); });
  const dlPng = button('Download PNG', async () => {
    if (!svg.childNodes.length) return; const w = parseFloat(svg.getAttribute('width')), hh = parseFloat(svg.getAttribute('height')), k = 3;
    const img = await loadImage(new Blob([svgText()], { type: 'image/svg+xml' })); const c = document.createElement('canvas'); c.width = w * k; c.height = hh * k;
    const x = c.getContext('2d'); x.fillStyle = bg.value; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height);
    download(await canvasToBlob(c, 'image/png'), 'barcode.png');
  }, 'primary');
  root.append(panel(row(fmtSel ? field('Type', fmtSel) : '', field('Value', val, hint))), panel(row(field('Bar width', width), field('Height', height), field('Margin', margin), field('Bars', fg), field('Background', bg), text)),
    panel(h('div', { style: { textAlign: 'center', overflowX: 'auto' } }, svg), infoEl, err, h('div', { style: { marginTop: '12px' } }, actions(dlPng, dlSvg))));
  render();
}

/* ================= tools ================= */
export default {
  /* ---------- unit converters ---------- */
  'unit-converter'(root) {
    const cats = { length: 'Length', weight: 'Weight / mass', temperature: 'Temperature', speed: 'Speed', area: 'Area', volume: 'Volume', bytes: 'Data size' };
    const sel = select(Object.entries(cats), 'length'); const box = h('div');
    const draw = () => { clear(box); const u = UNITS[sel.value]; converter(box, { units: u.units, from: u.from, to: u.to, value: 1 }); };
    sel.addEventListener('change', draw);
    root.append(panel(row(field('Quantity', sel))), box); draw();
  },
  'length-converter': unitTool('length'),
  'weight-converter': unitTool('weight'),
  'temperature-converter': unitTool('temperature'),
  'speed-converter': unitTool('speed'),
  'area-converter': unitTool('area'),
  'volume-converter': unitTool('volume'),
  'bytes-converter': unitTool('bytes'),

  /* ---------- percentages / ratios ---------- */
  'percentage-calculator'(root) {
    sect(root, 'What is X% of Y?', { fields: [{ id: 'x', label: 'X (%)', value: 15 }, { id: 'y', label: 'Y', value: 2400 }], compute: v => { ok(v.x, v.y); return [['Result', fmt(v.x / 100 * v.y, 8)]]; } }, true);
    sect(root, 'X is what percent of Y?', { fields: [{ id: 'x', label: 'X', value: 45 }, { id: 'y', label: 'Y', value: 180 }], compute: v => { ok(v.x, v.y); if (!v.y) throw new Error('Y cannot be 0.'); return [['Percentage', pct(v.x / v.y * 100, 6)]]; } });
    sect(root, 'X is Y% of what number?', { fields: [{ id: 'x', label: 'X', value: 30 }, { id: 'y', label: 'Y (%)', value: 12 }], compute: v => { ok(v.x, v.y); if (!v.y) throw new Error('Y cannot be 0.'); return [['The number', fmt(v.x / (v.y / 100), 8)]]; } });
    sect(root, 'Increase or decrease a number by a percentage', { fields: [{ id: 'x', label: 'Number', value: 1000 }, { id: 'p', label: 'Percent', value: 20 }], compute: v => { ok(v.x, v.p); return [['Increased by ' + v.p + '%', fmt(v.x * (1 + v.p / 100), 8)], ['Decreased by ' + v.p + '%', fmt(v.x * (1 - v.p / 100), 8)], ['Amount of the change', fmt(v.x * v.p / 100, 8)]]; } });
  },
  'percentage-change'(root) {
    sect(root, 'Percentage change between two values', {
      fields: [{ id: 'a', label: 'Old value', value: 80 }, { id: 'b', label: 'New value', value: 100 }],
      compute: v => { ok(v.a, v.b); if (!v.a) throw new Error('The old value cannot be 0.'); const c = (v.b - v.a) / Math.abs(v.a) * 100; const mid = Math.abs(v.b - v.a) / ((Math.abs(v.a) + Math.abs(v.b)) / 2) * 100;
        return [[c >= 0 ? 'Increase' : 'Decrease', pct(Math.abs(c), 6)], ['Change in value', fmt(v.b - v.a, 8)], ['New as % of old', pct(v.b / v.a * 100, 6)], ['Percentage difference (symmetric)', isFinite(mid) ? pct(mid, 6) : '-']]; } }, true);
    sect(root, 'Find the new value after a % change', { fields: [{ id: 'a', label: 'Start value', value: 250 }, { id: 'p', label: 'Change (%, negative to decrease)', value: -12.5 }], compute: v => { ok(v.a, v.p); return [['New value', fmt(v.a * (1 + v.p / 100), 8)]]; } });
  },
  'ratio-calculator': (root) => ratioTool(root, false),
  'proportion-calculator': (root) => ratioTool(root, true),

  /* ---------- finance ---------- */
  'cagr-calculator'(root) {
    sect(root, 'Compound annual growth rate', {
      fields: [curF(), { id: 'a', label: 'Beginning value', value: 100000 }, { id: 'b', label: 'Ending value', value: 250000 }, { id: 'n', label: 'Years', value: 5 }],
      compute: v => { ok(v.a, v.b, v.n); if (v.a <= 0 || v.b <= 0 || v.n <= 0) throw new Error('Values and years must be greater than 0.'); const g = Math.pow(v.b / v.a, 1 / v.n) - 1;
        return [['CAGR', pct(g * 100, 4)], ['Total growth', pct((v.b / v.a - 1) * 100, 2)], ['Absolute gain', money(v.cur, v.b - v.a)], ['Growth multiple', fmt(v.b / v.a, 4) + '×']]; } }, true);
    sect(root, 'Project a value at a given CAGR', { fields: [curF(), { id: 'a', label: 'Starting value', value: 100000 }, { id: 'r', label: 'CAGR (%)', value: 12 }, { id: 'n', label: 'Years', value: 10 }], compute: v => { ok(v.a, v.r, v.n); return [['Value after ' + v.n + ' years', money(v.cur, v.a * Math.pow(1 + v.r / 100, v.n))]]; } });
  },
  'loan-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'p', label: 'Loan amount', value: 500000 }, { id: 'r', label: 'Interest rate (% per year)', value: 9.5 }, { id: 'term', label: 'Term', value: 5 }, unitSel('years')],
      compute: v => { ok(v.p, v.r, v.term); if (v.p <= 0 || v.term <= 0 || v.r < 0) throw new Error('Enter a positive amount and term.'); return loanResult(v.cur, v.p, v.r, Math.round(termMonths(v))); } });
  },
  'emi-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'p', label: 'Loan amount', value: 1000000 }, { id: 'r', label: 'Interest rate (% per year)', value: 8.5 }, { id: 'term', label: 'Term', value: 10 }, unitSel('years'), { id: 'fee', label: 'Processing fee (%)', value: 0 }],
      compute: v => { ok(v.p, v.r, v.term); if (v.p <= 0 || v.term <= 0 || v.r < 0) throw new Error('Enter a positive amount and term.'); return loanResult(v.cur, v.p, v.r, Math.round(termMonths(v)), { fee: v.fee > 0 ? v.p * v.fee / 100 : 0 }); } });
  },
  'mortgage-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'price', label: 'Home price', value: 6000000 }, { id: 'down', label: 'Down payment (%)', value: 20 }, { id: 'r', label: 'Interest rate (% per year)', value: 8.5 }, { id: 'term', label: 'Term (years)', value: 20 }, { id: 'tax', label: 'Property tax (% of price / year)', value: 0 }, { id: 'ins', label: 'Insurance (per year)', value: 0 }, { id: 'extra', label: 'Extra monthly payment', value: 0 }],
      compute: v => { ok(v.price, v.down, v.r, v.term); const P = v.price * (1 - v.down / 100); if (P <= 0 || v.term <= 0) throw new Error('Check price, down payment and term.');
        const escrow = (v.price * (v.tax || 0) / 100 + (v.ins || 0)) / 12; const d = loanResult(v.cur, P, v.r, Math.round(v.term * 12), { escrow, extra: v.extra > 0 ? v.extra : 0 });
        return h('div', {}, h('p', { class: 'note' }, `Down payment ${money(v.cur, v.price * v.down / 100)} · loan amount ${money(v.cur, P)}`), d); } });
  },
  'simple-interest'(root) {
    calc(root, { fields: [curF(), { id: 'p', label: 'Principal', value: 100000 }, { id: 'r', label: 'Rate (% per year)', value: 7 }, { id: 't', label: 'Time', value: 3 }, { id: 'u', label: 'Time in', type: 'select', options: [['years', 'Years'], ['months', 'Months'], ['days', 'Days']], value: 'years' }],
      compute: v => { ok(v.p, v.r, v.t); const y = v.u === 'years' ? v.t : v.u === 'months' ? v.t / 12 : v.t / 365; const i = v.p * v.r / 100 * y;
        return [['Interest earned', money(v.cur, i)], ['Total amount', money(v.cur, v.p + i)], ['Interest per year', money(v.cur, v.p * v.r / 100)], ['Time in years', fmt(y, 4)]]; } });
  },
  'compound-interest'(root) {
    calc(root, { fields: [curF(), { id: 'p', label: 'Starting amount', value: 100000 }, { id: 'r', label: 'Interest rate (% per year)', value: 8 }, { id: 'y', label: 'Years', value: 10 },
      { id: 'f', label: 'Compounded', type: 'select', options: [['365', 'Daily'], ['52', 'Weekly'], ['12', 'Monthly'], ['4', 'Quarterly'], ['2', 'Half-yearly'], ['1', 'Yearly'], ['c', 'Continuously']], value: '12' }, { id: 'c', label: 'Monthly contribution', value: 5000 }],
      compute: v => { ok(v.p, v.r, v.y); const c = v.c || 0; const r = v.r / 100; const mr = v.f === 'c' ? Math.exp(r / 12) - 1 : Math.pow(1 + r / +v.f, +v.f / 12) - 1; const months = Math.round(v.y * 12);
        let bal = v.p, dep = v.p; const rows = [];
        for (let m = 1; m <= months; m++) { bal = bal * (1 + mr) + c; dep += c; if (m % 12 === 0 || m === months) rows.push([m % 12 === 0 ? m / 12 : (m / 12).toFixed(2), money(v.cur, dep), money(v.cur, bal - dep), money(v.cur, bal)]); }
        return h('div', {}, stats([['Future value', money(v.cur, bal)], ['Total deposited', money(v.cur, dep)], ['Interest earned', money(v.cur, bal - dep)], ['Effective annual rate', pct((Math.pow(1 + mr, 12) - 1) * 100, 4)]]), h('h3', { style: { margin: '18px 0 8px' } }, 'Year by year'), table(['Year', 'Total deposited', 'Interest earned', 'Balance'], rows)); } });
  },
  'sip-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'm', label: 'Monthly investment', value: 10000 }, { id: 'r', label: 'Expected return (% per year)', value: 12 }, { id: 'y', label: 'Years', value: 15 }, { id: 's', label: 'Yearly step-up (%)', value: 0 }],
      compute: v => { ok(v.m, v.r, v.y); const i = v.r / 1200; let bal = 0, inv = 0, pay = v.m; const rows = []; const months = Math.round(v.y * 12);
        for (let k = 1; k <= months; k++) { bal = (bal + pay) * (1 + i); inv += pay; if (k % 12 === 0 || k === months) { rows.push([k % 12 === 0 ? k / 12 : (k / 12).toFixed(2), money(v.cur, inv), money(v.cur, bal - inv), money(v.cur, bal)]); } if (k % 12 === 0) pay *= 1 + (v.s || 0) / 100; }
        return h('div', {}, stats([['Future value', money(v.cur, bal)], ['Amount invested', money(v.cur, inv)], ['Estimated gain', money(v.cur, bal - inv)], ['Wealth multiple', fmt(bal / inv, 2) + '×']]), h('p', { class: 'note' }, 'Assumes each instalment is invested at the start of the month and the return compounds monthly. Returns are not guaranteed.'),
          h('h3', { style: { margin: '14px 0 8px' } }, 'Growth by year'), table(['Year', 'Invested', 'Gain', 'Value'], rows)); } });
  },
  'inflation-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'a', label: 'Amount today', value: 100000 }, { id: 'r', label: 'Inflation (% per year)', value: 6 }, { id: 'y', label: 'Years', value: 10 }],
      compute: v => { ok(v.a, v.r, v.y); const k = Math.pow(1 + v.r / 100, v.y); const rows = []; for (let y = 1; y <= Math.min(60, Math.ceil(v.y)); y++) { const f = Math.pow(1 + v.r / 100, y); rows.push([y, money(v.cur, v.a * f), money(v.cur, v.a / f)]); }
        return h('div', {}, stats([['Same things will cost', money(v.cur, v.a * k)], ['Today\'s amount will buy only', money(v.cur, v.a / k) + ' worth'], ['Purchasing power lost', pct((1 - 1 / k) * 100)], ['Total inflation', pct((k - 1) * 100)]]),
          h('h3', { style: { margin: '18px 0 8px' } }, 'Year by year'), table(['Year', 'Cost of ' + money(v.cur, v.a, 0) + ' of goods', 'Worth of ' + money(v.cur, v.a, 0) + ' in today\'s terms'], rows)); } });
  },
  'savings-goal'(root) {
    calc(root, { fields: [curF(), { id: 'g', label: 'Savings goal', value: 1000000 }, { id: 's', label: 'Already saved', value: 100000 }, { id: 'm', label: 'Monthly deposit', value: 15000 }, { id: 'r', label: 'Interest (% per year)', value: 6 }, { id: 'y', label: 'Or: deadline in years (for required deposit)', value: 5 }],
      compute: v => { ok(v.g, v.s, v.m, v.r); const i = v.r / 1200; let bal = v.s, n = 0;
        while (bal < v.g && n < 1200 && (v.m > 0 || i > 0)) { bal = bal * (1 + i) + v.m; n++; }
        const out = []; out.push(['Time to reach goal', bal >= v.g ? `${Math.floor(n / 12)} yr ${n % 12} mo (${n} months)` : 'Not reachable within 100 years']);
        if (bal >= v.g) { const t = new Date(); t.setMonth(t.getMonth() + n); out.push(['Around', t.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })]); }
        if (v.y > 0) { const k = Math.round(v.y * 12); const g = Math.pow(1 + i, k); const need = i === 0 ? (v.g - v.s) / k : (v.g - v.s * g) * i / (g - 1); out.push(['Monthly deposit needed for ' + v.y + ' yr', need <= 0 ? money(v.cur, 0) + ' (already on track)' : money(v.cur, need)]); }
        out.push(['Still to save', money(v.cur, Math.max(0, v.g - v.s))]); return out; } });
  },
  'rule-of-72'(root) {
    sect(root, 'Years to double your money', { fields: [{ id: 'r', label: 'Annual return (%)', value: 8 }], compute: v => { ok(v.r); if (v.r <= 0) throw new Error('Rate must be above 0.'); return [['Rule of 72', fmt(72 / v.r, 2) + ' years'], ['Rule of 70', fmt(70 / v.r, 2) + ' years'], ['Exact (ln 2 / ln(1+r))', fmt(Math.log(2) / Math.log(1 + v.r / 100), 2) + ' years'], ['Triples in (rule of 114)', fmt(114 / v.r, 2) + ' years']]; } }, true);
    sect(root, 'Return needed to double in a given time', { fields: [{ id: 'y', label: 'Years', value: 9 }], compute: v => { ok(v.y); if (v.y <= 0) throw new Error('Years must be above 0.'); return [['Approx. (72 / years)', pct(72 / v.y, 2)], ['Exact', pct((Math.pow(2, 1 / v.y) - 1) * 100, 3)]]; } });
  },
  'discount-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'p', label: 'Original price', value: 2499 }, { id: 'd1', label: 'Discount (%)', value: 20 }, { id: 'd2', label: 'Extra discount on top (%)', value: 10 }, { id: 'tax', label: 'Tax added after discount (%)', value: 0 }],
      compute: v => { ok(v.p, v.d1); const d2 = v.d2 || 0, tax = v.tax || 0; const a = v.p * (1 - v.d1 / 100), b = a * (1 - d2 / 100), fin = b * (1 + tax / 100);
        return [['Price after first discount', money(v.cur, a)], ['Final price' + (tax ? ' (with tax)' : ''), money(v.cur, fin)], ['You save', money(v.cur, v.p - b)], ['Total discount', pct((1 - b / v.p) * 100, 2)], ...(d2 ? [['Same as a single discount of', pct((1 - (1 - v.d1 / 100) * (1 - d2 / 100)) * 100, 2)]] : [])]; } });
  },
  'tip-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'b', label: 'Bill amount', value: 2400 }, { id: 't', label: 'Tip (%)', value: 10 }, { id: 'n', label: 'People', value: 1, min: 1, step: 1 }, { id: 'r', label: 'Round total up', type: 'checkbox', value: false }],
      compute: v => { ok(v.b, v.t, v.n); const n = Math.max(1, Math.round(v.n)); let tip = v.b * v.t / 100, tot = v.b + tip; if (v.r) { tot = Math.ceil(tot); tip = tot - v.b; }
        return [['Tip', money(v.cur, tip)], ['Total', money(v.cur, tot)], ['Each pays', money(v.cur, tot / n)], ['Tip each', money(v.cur, tip / n)], ['Effective tip', pct(tip / v.b * 100)]]; } });
  },
  'split-bill'(root) {
    calc(root, { fields: [curF(), { id: 'b', label: 'Bill (before tax and tip)', value: 3200 }, { id: 'tax', label: 'Tax (%)', value: 5 }, { id: 't', label: 'Tip (%)', value: 10 }, { id: 'n', label: 'People', value: 4, min: 1, step: 1 }, { id: 'tt', label: 'Tip on', type: 'select', options: [['pre', 'Pre-tax bill'], ['post', 'Bill with tax']], value: 'pre' }],
      compute: v => { ok(v.b, v.n); const n = Math.max(1, Math.round(v.n)); const tax = v.b * (v.tax || 0) / 100; const tip = (v.tt === 'pre' ? v.b : v.b + tax) * (v.t || 0) / 100; const tot = v.b + tax + tip;
        return [['Each person pays', money(v.cur, tot / n)], ['Tax', money(v.cur, tax)], ['Tip', money(v.cur, tip)], ['Grand total', money(v.cur, tot)], ['Rounded up per person', money(v.cur, Math.ceil(tot / n), 0)]]; } });
  },
  'unit-price'(root) {
    const U2 = { g: ['g', 'g', 1], kg: ['kg', 'g', 1000], mg: ['mg', 'g', 0.001], oz: ['oz', 'g', 28.349523], lb: ['lb', 'g', 453.59237], ml: ['ml', 'ml', 1], l: ['L', 'ml', 1000], floz: ['fl oz', 'ml', 29.5735], gal: ['gallon (US)', 'ml', 3785.41], pc: ['piece', 'pc', 1], dozen: ['dozen', 'pc', 12], m: ['m', 'm', 1], cm: ['cm', 'm', 0.01] };
    const cur = select(SYMS, '₹'); const list = h('div'); const res = h('div'); const rows = [];
    const addRow = (name, price, qty, unit) => {
      const r = { name: input({ value: name, placeholder: 'Item' }), price: num(price, { min: 0 }), qty: num(qty, { min: 0 }), unit: select(Object.entries(U2).map(([k, u]) => [k, u[0]]), unit) };
      r.el = h('div', { class: 'row', style: { alignItems: 'flex-end', marginBottom: '8px' } }, field('Item', r.name), field('Price', r.price), field('Quantity', r.qty), field('Unit', r.unit), button('Remove', () => { rows.splice(rows.indexOf(r), 1); r.el.remove(); run(); }, 'sm'));
      for (const c of [r.name, r.price, r.qty, r.unit]) { c.addEventListener('input', run); c.addEventListener('change', run); }
      rows.push(r); list.append(r.el);
    };
    const run = () => {
      const s = cur.value; const items = rows.map((r, i) => { const u = U2[r.unit.value]; const p = parseFloat(r.price.value), q = parseFloat(r.qty.value); return { name: r.name.value || 'Item ' + (i + 1), u, per: p / (q * u[2]), ok: p >= 0 && q > 0 && isFinite(p) }; }).filter(x => x.ok);
      const fam = {}; for (const x of items) (fam[x.u[1]] ||= []).push(x);
      clear(res); if (!items.length) return;
      for (const [base, arr] of Object.entries(fam)) {
        const best = Math.min(...arr.map(x => x.per)); const mult = base === 'pc' ? 1 : base === 'm' ? 1 : 100; const lab = base === 'pc' ? 'piece' : base === 'm' ? 'm' : '100 ' + base;
        res.append(panel(h('b', {}, arr.length > 1 ? 'Comparison per ' + lab : 'Price per ' + lab), table(['Item', 'Per ' + lab, 'Versus best'], arr.map(x => [x.name, money(s, x.per * mult, 3), x.per === best ? '✓ Best value' : '+' + pct((x.per / best - 1) * 100, 1) + ' more']))));
      }
      if (Object.keys(fam).length > 1) res.append(note('Items in different unit families (weight, volume, pieces) are compared only within their own family.'));
    };
    cur.addEventListener('change', run);
    addRow('Pack A', 120, 500, 'g'); addRow('Pack B', 210, 1, 'kg'); addRow('Pack C', 55, 200, 'g');
    root.append(panel(row(field('Currency', cur)), list, actions(button('Add another item', () => { addRow('', 0, 1, 'g'); }))), res); run();
  },
  'vat-calculator'(root) {
    const c = calc(root, { fields: [curF(), { id: 'a', label: 'Amount', value: 1000 }, { id: 'r', label: 'Tax rate (%)', value: 18 }, { id: 'm', label: 'Calculation', type: 'select', options: [['add', 'Add tax to a net price'], ['remove', 'Remove tax from a gross price']], value: 'add' }],
      compute: v => { ok(v.a, v.r); const net = v.m === 'add' ? v.a : v.a / (1 + v.r / 100); const tax = net * v.r / 100; const gross = net + tax;
        return h('div', {}, stats([['Net (before tax)', money(v.cur, net)], ['Tax amount', money(v.cur, tax)], ['Gross (with tax)', money(v.cur, gross)]]), h('p', { class: 'note' }, `GST-style split: CGST ${money(v.cur, tax / 2)} + SGST ${money(v.cur, tax / 2)} (or IGST ${money(v.cur, tax)}).`)); } });
    const presets = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '10px' } }, h('span', { class: 'note' }, 'Quick rates:'), ...[0, 5, 12, 18, 28, 5, 10, 20].filter((x, i, a) => a.indexOf(x) === i).map(r => button(r + '%', () => { c.ctrls.r.value = r; c.run(); }, 'sm')));
    root.firstChild.append(presets);
  },

  /* ---------- math ---------- */
  'average-calculator'(root) { listStatsTool(root, false); },
  'weighted-average'(root) { listStatsTool(root, true); },
  'prime-checker'(root) {
    const inp = input({ value: '97', placeholder: 'Enter a whole number' }); const res = h('div'); const err = errorBox();
    const isPrime = (n) => { if (n < 2) return false; if (n < 4) return true; if (n % 2 === 0 || n % 3 === 0) return false; for (let i = 5; i * i <= n; i += 6) if (n % i === 0 || n % (i + 2) === 0) return false; return true; };
    const factor = (n) => { const f = []; let x = n; for (let p = 2; p * p <= x; p += p === 2 ? 1 : 2) { let e = 0; while (x % p === 0) { x /= p; e++; } if (e) f.push([p, e]); } if (x > 1) f.push([x, 1]); return f; };
    const run = () => {
      clear(res); err.textContent = ''; const t = inp.value.trim().replace(/[,\s]/g, ''); if (!t) return;
      if (!/^\d+$/.test(t)) { err.textContent = 'Enter a whole number (0 or more).'; return; }
      const n = Number(t); if (!Number.isSafeInteger(n) || n > 1e15) { err.textContent = 'Please use a number up to 1,000,000,000,000,000.'; return; }
      const pr = isPrime(n); let next = n + 1; while (!isPrime(next)) next++; let prev = n - 1; while (prev >= 2 && !isPrime(prev)) prev--;
      const f = n > 1 ? factor(n) : []; const divs = f.reduce((a, [, e]) => a * (e + 1), 1);
      res.append(panel(h('div', { class: 'big', style: { fontSize: '24px' } }, n.toLocaleString() + (pr ? ' is a prime number' : n < 2 ? ' is not prime' : ' is composite')),
        kv([['Prime factorization', n < 2 ? '-' : pr ? n.toLocaleString() : f.map(([p, e]) => e > 1 ? `${p}^${e}` : p).join(' × ')], ['Number of divisors', n < 1 ? '-' : divs], ['Next prime', next.toLocaleString()], ['Previous prime', prev >= 2 ? prev.toLocaleString() : 'none']])));
    };
    inp.addEventListener('input', run); root.append(panel(row(field('Number', inp))), err, res); run();
  },
  'gcd-lcm'(root) {
    const inp = textarea({ rows: 3, value: '12, 18, 30', placeholder: 'Whole numbers separated by commas, spaces or new lines' }); const res = h('div'); const err = errorBox();
    const run = () => {
      clear(res); err.textContent = ''; const nums = (inp.value.match(/\d+/g) || []).map(BigInt); if (nums.length < 2) { if (inp.value.trim()) err.textContent = 'Enter at least two whole numbers.'; return; }
      let g = nums[0], l = nums[0]; for (const x of nums.slice(1)) { g = gcdB(g, x); l = g === 0n && x === 0n ? 0n : (l * x) / (gcdB(l, x) || 1n); }
      res.append(panel(stats([['GCD (HCF)', g.toLocaleString()], ['LCM', l.toLocaleString()]]), note('Numbers: ' + nums.map(String).join(', '))));
    };
    inp.addEventListener('input', run); root.append(panel(field('Numbers', inp)), err, res); run();
  },
  'factorial-calculator'(root) {
    const inp = num(25, { min: 0, max: 5000, step: 1 }); const res = h('div'); const err = errorBox();
    const run = () => {
      clear(res); err.textContent = ''; const n = Math.floor(+inp.value); if (!isFinite(n) || n < 0 || n > 5000) { err.textContent = 'Enter a whole number from 0 to 5000.'; return; }
      let f = 1n; for (let i = 2n; i <= BigInt(n); i++) f *= i; const s = f.toString(); let z = 0; for (let k = 5; k <= n; k *= 5) z += Math.floor(n / k);
      const sci = s.length > 1 ? s[0] + '.' + s.slice(1, 8) + ' × 10^' + (s.length - 1) : s;
      res.append(panel(stats([['Digits', s.length], ['Scientific', sci], ['Trailing zeros', z]]), h('div', { style: { marginTop: '12px' } }, field(n + '!', textarea({ value: s, readonly: true, rows: Math.min(10, 2 + Math.floor(s.length / 70)) }))), actions(copyBtn(() => s, 'Copy number'))));
    };
    inp.addEventListener('input', run); root.append(panel(row(field('n', inp, 'Exact result using big integers'))), err, res); run();
  },
  'exponent-calculator'(root) {
    sect(root, 'Power: x to the power y', { fields: [{ id: 'x', label: 'Base x', value: 2 }, { id: 'y', label: 'Exponent y', value: 10 }], compute: v => { ok(v.x, v.y); const r = Math.pow(v.x, v.y); if (!isFinite(r) || isNaN(r)) throw new Error('No real result for that combination.'); return [['x ^ y', fmt(r, 12)], ['Scientific', r.toExponential(8)]]; } }, true);
    sect(root, 'Root: nth root of x', { fields: [{ id: 'x', label: 'Number x', value: 81 }, { id: 'n', label: 'Root n', value: 4 }], compute: v => { ok(v.x, v.n); if (v.n === 0) throw new Error('n cannot be 0.'); let r = Math.pow(Math.abs(v.x), 1 / v.n); if (v.x < 0) { if (Number.isInteger(v.n) && v.n % 2) r = -r; else throw new Error('No real root of a negative number for that n.'); } return [[`${v.n}th root of ${v.x}`, fmt(r, 12)], ['Square root of x', v.x >= 0 ? fmt(Math.sqrt(v.x), 12) : '-'], ['Cube root of x', fmt(Math.cbrt(v.x), 12)]]; } });
  },
  'logarithm-calculator'(root) {
    calc(root, { fields: [{ id: 'x', label: 'Number x', value: 1000 }, { id: 'b', label: 'Base b', value: 10 }],
      compute: v => { ok(v.x, v.b); if (v.x <= 0) throw new Error('x must be greater than 0.'); const lb = (v.b > 0 && v.b !== 1) ? Math.log(v.x) / Math.log(v.b) : NaN;
        return [[`log base ${v.b} of x`, isFinite(lb) ? fmt(lb, 12) : 'needs base > 0 and ≠ 1'], ['ln(x)', fmt(Math.log(v.x), 12)], ['log₁₀(x)', fmt(Math.log10(v.x), 12)], ['log₂(x)', fmt(Math.log2(v.x), 12)]]; } });
  },
  'modulo-calculator'(root) {
    calc(root, { fields: [{ id: 'a', label: 'Dividend a', value: -17 }, { id: 'n', label: 'Divisor n', value: 5 }],
      compute: v => { ok(v.a, v.n); if (v.n === 0) throw new Error('Divisor cannot be 0.'); const fl = Math.floor(v.a / v.n), tr = Math.trunc(v.a / v.n);
        return [['a mod n (floored, sign of n)', fmt(v.a - v.n * fl, 10)], ['a % n (remainder, sign of a)', fmt(v.a - v.n * tr, 10)], ['Quotient (floor)', fmt(fl, 0)], ['Quotient (truncated)', fmt(tr, 0)], ['Exact a ÷ n', fmt(v.a / v.n, 10)]]; } });
  },
  'quadratic-solver'(root) {
    calc(root, { layout: 'kv', fields: [{ id: 'a', label: 'a', value: 1 }, { id: 'b', label: 'b', value: -3 }, { id: 'c', label: 'c', value: 2 }],
      compute: v => { ok(v.a, v.b, v.c); const { a, b, c } = v; const f = (x) => fmt(x, 10);
        if (a === 0) { if (b === 0) throw new Error(c === 0 ? 'Every x is a solution (0 = 0).' : 'No solution.'); return h('div', {}, kv([['Equation', `${b}x + ${c} = 0 (linear)`], ['x', f(-c / b)]])); }
        const D = b * b - 4 * a * c; const rows = [['Equation', `${a}x² + ${b}x + ${c} = 0`], ['Discriminant (b² − 4ac)', f(D)]];
        if (D > 0) { rows.push(['Roots', 'two real roots'], ['x₁', f((-b + Math.sqrt(D)) / (2 * a))], ['x₂', f((-b - Math.sqrt(D)) / (2 * a))]); }
        else if (D === 0) rows.push(['Roots', 'one repeated real root'], ['x', f(-b / (2 * a))]);
        else { const re = -b / (2 * a), im = Math.sqrt(-D) / (2 * a); rows.push(['Roots', 'two complex roots'], ['x₁', `${f(re)} + ${f(Math.abs(im))}i`], ['x₂', `${f(re)} − ${f(Math.abs(im))}i`]); }
        rows.push(['Vertex', `(${f(-b / (2 * a))}, ${f(c - b * b / (4 * a))})`], ['Axis of symmetry', 'x = ' + f(-b / (2 * a))], ['y-intercept', f(c)]); return kv(rows); } });
  },
  'fraction-calculator'(root) {
    const fr = (n, d) => { if (d === 0) throw new Error('Denominator cannot be 0.'); const g = gcdN(n, d) || 1; n /= g; d /= g; if (d < 0) { n = -n; d = -d; } return [n, d]; };
    calc(root, { layout: 'kv', fields: [{ id: 'w1', label: 'Whole 1 (optional)', value: 0 }, { id: 'n1', label: 'Numerator 1', value: 1 }, { id: 'd1', label: 'Denominator 1', value: 2 }, { id: 'op', label: 'Operation', type: 'select', options: [['+', '+  add'], ['-', '−  subtract'], ['*', '×  multiply'], ['/', '÷  divide']], value: '+' }, { id: 'w2', label: 'Whole 2 (optional)', value: 0 }, { id: 'n2', label: 'Numerator 2', value: 1 }, { id: 'd2', label: 'Denominator 2', value: 3 }],
      compute: v => { ok(v.n1, v.d1, v.n2, v.d2); const w1 = v.w1 || 0, w2 = v.w2 || 0; const a = fr(w1 * v.d1 + (w1 < 0 ? -v.n1 : v.n1), v.d1), b = fr(w2 * v.d2 + (w2 < 0 ? -v.n2 : v.n2), v.d2); let r;
        if (v.op === '+') r = fr(a[0] * b[1] + b[0] * a[1], a[1] * b[1]); else if (v.op === '-') r = fr(a[0] * b[1] - b[0] * a[1], a[1] * b[1]); else if (v.op === '*') r = fr(a[0] * b[0], a[1] * b[1]); else { if (b[0] === 0) throw new Error('Cannot divide by zero.'); r = fr(a[0] * b[1], a[1] * b[0]); }
        const whole = Math.trunc(r[0] / r[1]), rem = Math.abs(r[0] % r[1]);
        return kv([['Result', r[1] === 1 ? String(r[0]) : `${r[0]}/${r[1]}`], ['Mixed number', rem === 0 ? String(whole) : `${r[0] < 0 && whole === 0 ? '-' : ''}${whole ? whole + ' ' : ''}${rem}/${r[1]}`], ['Decimal', fmt(r[0] / r[1], 10)], ['Percent', pct(r[0] / r[1] * 100, 6)]]); } });
  },
  'roman-numerals'(root) {
    const VALS = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    const toR = (n) => { let s = ''; for (const [v, r] of VALS) while (n >= v) { s += r; n -= v; } return s; };
    const fromR = (s) => { if (!/^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s) || !s) throw new Error('not a valid Roman numeral'); let n = 0; for (const [v, r] of VALS) while (s.startsWith(r)) { n += v; s = s.slice(r.length); } return n; };
    textTool(root, { sample: '2026\nMCMXCIV\n49\nXLII', inputLabel: 'Numbers or Roman numerals (one per line)', outputLabel: 'Converted', placeholder: 'e.g. 1994 or MCMXCIV',
      fn: (t) => t.split('\n').map(l => { l = l.trim(); if (!l) return ''; try { if (/^\d+$/.test(l)) { const n = +l; if (n < 1 || n > 3999) throw new Error('use 1–3999'); return `${n} = ${toR(n)}`; } return `${l.toUpperCase()} = ${fromR(l.toUpperCase())}`; } catch (e) { return `${l} → ${e.message}`; } }).join('\n') });
  },
  'number-to-words'(root) {
    textTool(root, { sample: '1234567.89\n-42\n100000', inputLabel: 'Numbers (one per line)', outputLabel: 'In words', options: { system: opt('Number system', select([['international', 'International (million, billion)'], ['indian', 'Indian (lakh, crore)']], 'international')), and: opt('Style', select([['no', 'American (no "and")'], ['yes', 'British (with "and")']], 'no')), ordinal: opt('Form', select([['no', 'Cardinal (twenty-one)'], ['yes', 'Ordinal (twenty-first)']], 'no')) },
      fn: (t, o) => t.split('\n').map(l => l.trim() ? numberWords(l, { system: o.system, and: o.and === 'yes', ordinal: o.ordinal === 'yes' }) : '').join('\n') });
  },
  'amount-in-words'(root) {
    textTool(root, { sample: '123456.78\n1500', inputLabel: 'Amounts (one per line)', outputLabel: 'In words (cheque style)', options: { cur: opt('Currency', select(Object.keys(CURRENCIES).map(k => [k, k + ' – ' + CURRENCIES[k][1]]), 'INR')), system: opt('Number system', select([['auto', 'Automatic for currency'], ['indian', 'Indian (lakh, crore)'], ['international', 'International']], 'auto')), and: opt('Use "and"', select([['no', 'No'], ['yes', 'Yes (British)']], 'no')) },
      fn: (t, o) => t.split('\n').map(l => l.trim() ? amountWords(l, { cur: o.cur, system: o.system, and: o.and === 'yes' }) : '').join('\n') });
  },
  'scientific-calculator': (root) => sciTool(root),

  /* ---------- time & date ---------- */
  'time-calculator'(root) {
    calc(root, { fields: [{ id: 'd1', label: 'Days', value: 0 }, { id: 'h1', label: 'Hours', value: 5 }, { id: 'm1', label: 'Minutes', value: 45 }, { id: 's1', label: 'Seconds', value: 30 }, { id: 'op', label: 'Operation', type: 'select', options: [['+', '+  add'], ['-', '−  subtract']], value: '+' }, { id: 'd2', label: 'Days', value: 0 }, { id: 'h2', label: 'Hours', value: 2 }, { id: 'm2', label: 'Minutes', value: 30 }, { id: 's2', label: 'Seconds', value: 45 }],
      compute: v => { const g = (x) => isFinite(x) ? x : 0; const a = g(v.d1) * 86400 + g(v.h1) * 3600 + g(v.m1) * 60 + g(v.s1), b = g(v.d2) * 86400 + g(v.h2) * 3600 + g(v.m2) * 60 + g(v.s2); return durationView(v.op === '+' ? a + b : a - b); } });
  },
  'duration-calculator'(root) {
    const inp = textarea({ rows: 3, value: '1h 30m + 2:20:00 - 15m', placeholder: 'e.g. 1h 30m + 2:20:00 - 45s' }); const res = h('div'); const err = errorBox();
    const run = () => { clear(res); err.textContent = ''; if (!inp.value.trim()) return; try { res.append(durationView(sumDurations(inp.value))); } catch (e) { err.textContent = e.message; } };
    inp.addEventListener('input', run);
    root.append(panel(field('Durations', inp, 'Mix formats: 1h 30m, 90m, 2:20:00 (h:mm:ss), 1d 2h, 45s, 1.5h. Use + and − between them.')), err, res); run();
  },
  'date-difference'(root) {
    calc(root, { fields: [{ id: 'a', label: 'Start date', type: 'date', value: todayStr() }, { id: 'b', label: 'End date', type: 'date', value: ds(Date.now() + 100 * DAY) }, { id: 'inc', label: 'Count the end date too', type: 'checkbox', value: false }],
      compute: v => { let a = U(v.a), b = U(v.b); const neg = b < a; if (neg) [a, b] = [b, a]; const e = v.inc ? b + DAY : b; const d = ymdDiff(a, b); const days = Math.round((e - a) / DAY);
        const bd = countDays(a, v.inc ? b : b - DAY, new Set([0, 6]), new Set()).work;
        return h('div', {}, neg ? note('End date is before the start date; showing the absolute difference.') : '', stats([['Difference', `${d.y} y ${d.m} m ${d.d} d`], ['Total days', days.toLocaleString()], ['Weeks', `${Math.floor(days / 7)} w ${days % 7} d`], ['Business days (Mon–Fri)', bd.toLocaleString()], ['Months', (d.y * 12 + d.m) + ' m ' + d.d + ' d'], ['Hours', (days * 24).toLocaleString()]])); } });
  },
  'timezone-converter'(root) {
    const when = input({ type: 'datetime-local', value: nowLocalInput() });
    const from = select([[LOCAL_ZONE, 'Local (' + LOCAL_ZONE + ')'], ...ZONES.filter(z => z !== LOCAL_ZONE).map(z => [z, z.replace(/_/g, ' ')])], LOCAL_ZONE);
    const tos = textarea({ rows: 6, value: ['UTC', 'America/New_York', 'America/Los_Angeles', 'Europe/London', 'Europe/Berlin', 'Asia/Dubai', 'Asia/Kolkata', 'Asia/Singapore', 'Asia/Tokyo', 'Australia/Sydney'].join('\n') });
    const res = h('div'); const err = errorBox();
    const run = () => {
      clear(res); err.textContent = '';
      try {
        const p = parseLocalInput(when.value); const ts = zonedToUTC(...p, from.value);
        const zs = tos.value.split(/[\n,]+/).map(s => s.trim()).filter(Boolean); const bad = zs.filter(z => !validZone(z)); if (bad.length) err.textContent = 'Unknown time zone: ' + bad.join(', ') + ' (use names like Asia/Kolkata)';
        const rows = zs.filter(validZone).map(z => [z.replace(/_/g, ' '), fmtZ(ts, z, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }), 'UTC' + offStr(tzOffsetMin(z, ts))]);
        res.append(panel(h('p', { class: 'note' }, `UTC: ${new Date(ts).toISOString().replace('T', ' ').slice(0, 19)} · Unix: ${Math.floor(ts / 1000)}`), table(['Zone', 'Local time', 'Offset'], rows)));
      } catch (e) { err.textContent = e.message; }
    };
    [when, from, tos].forEach(c => { c.addEventListener('input', run); c.addEventListener('change', run); });
    root.append(panel(row(field('Date & time', when), field('In time zone', from), button('Now', () => { when.value = nowLocalInput(); from.value = LOCAL_ZONE; run(); }, 'sm')), h('div', { style: { marginTop: '12px' } }, field('Convert to (one IANA zone per line)', tos))), err, res); run();
  },
  'world-clock'(root) {
    let saved = null; try { saved = JSON.parse(localStorage.getItem('wc-zones')); } catch { }
    let zones = Array.isArray(saved) && saved.length ? saved.filter(validZone) : [LOCAL_ZONE, 'UTC', 'America/New_York', 'Europe/London', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney'];
    const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(210px,1fr))', gap: '12px' } });
    let h12 = false; const fmt12 = checkbox('12-hour clock', false, () => { h12 = fmt12.checked; tick(); });
    let cards = [];
    const build = () => {
      try { localStorage.setItem('wc-zones', JSON.stringify(zones)); } catch { }
      clear(grid); cards = zones.map(z => {
        const t = h('div', { class: 'big mono', style: { fontSize: '28px' } }), d = h('div', { class: 'note' }), o = h('div', { class: 'note' });
        grid.append(h('div', { class: 'panel' }, h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px' } }, h('b', {}, z === LOCAL_ZONE ? zoneLabel(z) + ' (local)' : zoneLabel(z)), button('×', () => { zones = zones.filter(x => x !== z); build(); }, 'sm')), t, d, o));
        return { z, t, d, o };
      });
    };
    const tick = () => { const now = Date.now(); for (const c of cards) { c.t.textContent = fmtZ(now, c.z, { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: h12 ? 'h12' : 'h23' }); c.d.textContent = fmtZ(now, c.z, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); const off = tzOffsetMin(c.z, now), diff = off - tzOffsetMin(LOCAL_ZONE, now); c.o.textContent = 'UTC' + offStr(off) + (diff ? ` · ${diff > 0 ? '+' : '−'}${Math.floor(Math.abs(diff) / 60)}h${Math.abs(diff) % 60 ? Math.abs(diff) % 60 + 'm' : ''} from you` : ' · same as you'); } };
    const dl = h('datalist', { id: 'wc-list' }, ZONES.map(z => h('option', { value: z })));
    const add = input({ placeholder: 'Add a zone, e.g. Europe/Paris', list: 'wc-list' }); const err = errorBox();
    const addIt = () => { const z = ZONES.find(x => x.toLowerCase() === add.value.trim().toLowerCase().replace(/ /g, '_')) || add.value.trim(); if (!validZone(z)) { err.textContent = 'Unknown zone. Pick one from the suggestions (Region/City).'; return; } err.textContent = ''; if (!zones.includes(z)) zones.push(z); add.value = ''; build(); tick(); };
    add.addEventListener('keydown', e => { if (e.key === 'Enter') addIt(); });
    root.append(panel(row(field('Add a city or zone', add), button('Add', addIt, 'primary'), fmt12), err, dl), grid); build(); every(1000, tick);
  },
  'resolution-calculator'(root) {
    calc(root, { fields: [{ id: 'w', label: 'Width (px)', value: 3840 }, { id: 'h', label: 'Height (px)', value: 2160 }, { id: 'd', label: 'Screen diagonal (inches, optional)', value: 27 }, { id: 'dpi', label: 'Print at (DPI)', value: 300 }],
      compute: v => { ok(v.w, v.h); if (v.w <= 0 || v.h <= 0) throw new Error('Enter positive pixel sizes.'); const g = gcdN(Math.round(v.w), Math.round(v.h)); const ratio = v.w / v.h; const common = [[1, 1], [5, 4], [4, 3], [3, 2], [16, 10], [16, 9], [21, 9], [32, 9], [2, 1], [9, 16], [3, 4]].map(([a, b]) => [a + ':' + b, Math.abs(a / b - ratio)]).sort((x, y) => x[1] - y[1])[0];
        const st = [['Megapixels', fmt(v.w * v.h / 1e6, 3) + ' MP'], ['Total pixels', Math.round(v.w * v.h).toLocaleString()], ['Aspect ratio', `${v.w / g}:${v.h / g}` + (common[1] < 0.02 ? ` (≈ ${common[0]})` : '')], ['Decimal ratio', fmt(ratio, 4)]];
        if (v.d > 0) { const ppi = Math.hypot(v.w, v.h) / v.d; const wi = v.d * ratio / Math.hypot(ratio, 1), hi = v.d / Math.hypot(ratio, 1); st.push(['Pixel density', fmt(ppi, 1) + ' PPI'], ['Screen size', `${fmt(wi, 2)} × ${fmt(hi, 2)} in (${fmt(wi * 2.54, 1)} × ${fmt(hi * 2.54, 1)} cm)`], ['Pixel pitch', fmt(25.4 / ppi, 4) + ' mm']); }
        if (v.dpi > 0) st.push([`Print size at ${v.dpi} DPI`, `${fmt(v.w / v.dpi, 2)} × ${fmt(v.h / v.dpi, 2)} in (${fmt(v.w / v.dpi * 2.54, 1)} × ${fmt(v.h / v.dpi * 2.54, 1)} cm)`]);
        return st; } });
  },
  'week-number'(root) {
    sect(root, 'Week number of a date', { fields: [{ id: 'd', label: 'Date', type: 'date', value: todayStr() }],
      compute: v => { const t = U(v.d); const w = isoWeek(t); const yr = new Date(t).getUTCFullYear(); const yend = Date.UTC(yr, 11, 31); const q = Math.floor(new Date(t).getUTCMonth() / 3) + 1;
        return [['ISO week', `Week ${w.week} of ${w.year}`], ['ISO week date', `${w.year}-W${pad(w.week)}-${(new Date(t).getUTCDay() + 6) % 7 + 1}`], ['Week runs', `${ds(w.mon)} to ${ds(w.mon + 6 * DAY)}`], ['Weekday', WDN[new Date(t).getUTCDay()]], ['Day of year', `${dayOfYear(t)} of ${dayOfYear(yend)}`], ['Days left in year', Math.round((yend - t) / DAY)], ['Quarter', 'Q' + q]]; } }, true);
    sect(root, 'Dates in a given ISO week', { fields: [{ id: 'y', label: 'Year', value: new Date().getFullYear() }, { id: 'w', label: 'Week (1–53)', value: isoWeek(Date.now()).week }],
      compute: v => { ok(v.y, v.w); const jan4 = Date.UTC(v.y, 0, 4); const mon = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY + (v.w - 1) * 7 * DAY; const chk = isoWeek(mon + 3 * DAY); if (chk.year !== v.y) throw new Error(`${v.y} has no week ${v.w}.`); return [['Monday', longDate(mon)], ['Sunday', longDate(mon + 6 * DAY)]]; } });
  },
  'iso-8601-formatter'(root) {
    const inp = input({ value: new Date().toISOString(), placeholder: 'Any date, ISO string or Unix timestamp' });
    const zone = input({ value: LOCAL_ZONE, list: 'iso-zones', placeholder: 'IANA time zone' }); const dl = h('datalist', { id: 'iso-zones' }, ZONES.map(z => h('option', { value: z })));
    const res = h('div'); const err = errorBox();
    const run = () => {
      clear(res); err.textContent = ''; const t = inp.value.trim(); if (!t) return;
      let ts; if (/^now$/i.test(t)) ts = Date.now(); else if (/^-?\d{9,}(\.\d+)?$/.test(t)) ts = t.replace(/^-/, '').split('.')[0].length >= 12 ? +t : +t * 1000; else ts = new Date(t).getTime();
      if (!isFinite(ts)) { err.textContent = 'Could not understand that date. Try 2026-12-04T10:30:00Z or a Unix timestamp.'; return; }
      const z = zone.value.trim() || 'UTC'; if (!validZone(z)) { err.textContent = 'Unknown time zone "' + z + '".'; return; }
      const off = tzOffsetMin(z, ts); const sh = ts + off * 60000; const D = new Date(sh); const iso = D.toISOString(); const w = isoWeek(Date.UTC(D.getUTCFullYear(), D.getUTCMonth(), D.getUTCDate()));
      const own = iso.slice(0, 19) + (off === 0 ? 'Z' : offStr(off));
      res.append(panel(kv([
        ['ISO 8601 (UTC)', new Date(ts).toISOString()], [`ISO 8601 (${z})`, own], ['ISO 8601, no ms', own.replace(/\.\d+/, '')], ['RFC 3339', own], ['RFC 2822', `${WDN[D.getUTCDay()].slice(0, 3)}, ${pad(D.getUTCDate())} ${MON[D.getUTCMonth()]} ${D.getUTCFullYear()} ${iso.slice(11, 19)} ${offStr(off, false)}`],
        ['ISO basic', new Date(ts).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')], ['Date only', iso.slice(0, 10)], ['Time only', iso.slice(11, 19) + (off === 0 ? 'Z' : offStr(off))],
        ['ISO week date', `${w.year}-W${pad(w.week)}-${(D.getUTCDay() + 6) % 7 + 1}`], ['Ordinal date', `${D.getUTCFullYear()}-${pad(dayOfYear(Date.UTC(D.getUTCFullYear(), D.getUTCMonth(), D.getUTCDate())), 3)}`],
        ['Unix seconds', Math.floor(ts / 1000)], ['Unix milliseconds', ts], ['Human', fmtZ(ts, z, { dateStyle: 'full', timeStyle: 'long' })]].map(([k, val]) => [k, h('span', { class: 'mono', style: { cursor: 'pointer' }, title: 'Click to copy', onclick: () => copy(String(val)) }, String(val))])), note('Click any value to copy. Input without a time zone is read as your local time.')));
    };
    [inp, zone].forEach(c => c.addEventListener('input', run));
    root.append(panel(row(field('Date / time', inp), field('Show in time zone', zone), button('Now', () => { inp.value = new Date().toISOString(); run(); }, 'sm')), dl), err, res); run();
  },
  'relative-time'(root) {
    const t = input({ type: 'datetime-local', value: nowLocalInput(-3 * DAY - 4 * 3600000) }); const ref = input({ type: 'datetime-local', value: '' }); const res = h('div'); const err = errorBox();
    const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    const run = () => {
      clear(res); err.textContent = '';
      try {
        const a = zonedToUTC(...parseLocalInput(t.value), LOCAL_ZONE); const b = ref.value ? zonedToUTC(...parseLocalInput(ref.value), LOCAL_ZONE) : Date.now(); const s = (a - b) / 1000, abs = Math.abs(s);
        const [u, d] = abs < 60 ? ['second', 1] : abs < 3600 ? ['minute', 60] : abs < 86400 ? ['hour', 3600] : abs < 30 * 86400 ? ['day', 86400] : abs < 365 * 86400 ? ['month', 2629800] : ['year', 31557600];
        const parts = []; let r = Math.round(abs); for (const [n, sec] of [['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]]) { const q = Math.floor(r / sec); if (q) parts.push(`${q} ${n}${q > 1 ? 's' : ''}`); r -= q * sec; }
        res.append(panel(bigNum(rtf.format(Math.round(s / d), u)), kv([['Exact gap', (parts.join(', ') || '0 seconds') + (s < 0 ? ' ago' : ' from now')], ['In seconds', Math.round(s).toLocaleString()], ['In minutes', fmt(s / 60, 2)], ['In hours', fmt(s / 3600, 2)], ['In days', fmt(s / 86400, 2)], ['In weeks', fmt(s / 604800, 2)]])));
      } catch (e) { err.textContent = e.message; }
    };
    [t, ref].forEach(c => c.addEventListener('input', run));
    root.append(panel(row(field('Date & time', t), field('Compared to (blank = now)', ref))), err, res); run(); every(15000, run);
  },
  'countdown-timer'(root) {
    const y = new Date().getFullYear() + 1; const target = input({ type: 'datetime-local', value: `${y}-01-01T00:00` }); const label = input({ value: 'New Year', placeholder: 'Label' });
    const big = h('div', { class: 'big mono', style: { fontSize: '44px', textAlign: 'center', margin: '8px 0' } }); const sub = h('p', { class: 'note', style: { textAlign: 'center' } });
    const tick = () => {
      try {
        const tgt = zonedToUTC(...parseLocalInput(target.value), LOCAL_ZONE); let s = Math.round((tgt - Date.now()) / 1000); const past = s < 0; s = Math.abs(s);
        const d = Math.floor(s / 86400); big.textContent = `${d}d ${pad(Math.floor(s / 3600) % 24)}h ${pad(Math.floor(s / 60) % 60)}m ${pad(s % 60)}s`;
        sub.textContent = (past ? 'since ' : 'until ') + (label.value || 'the target') + ' · ' + new Date(tgt).toLocaleString();
      } catch { big.textContent = '--'; sub.textContent = 'Pick a target date and time.'; }
    };
    target.addEventListener('input', tick); label.addEventListener('input', tick);
    root.append(panel(row(field('Target date & time', target), field('Label', label))), panel(big, sub)); every(1000, tick);
  },
  'working-days'(root) {
    const wk = WDN.map((n, i) => checkbox(n.slice(0, 3), i === 0 || i === 6)); const hol = textarea({ rows: 4, placeholder: 'Holidays to skip, one date per line (YYYY-MM-DD)' });
    const cfg = () => ({ weekend: new Set(wk.map((c, i) => c.checked ? i : -1).filter(i => i >= 0)), holidays: new Set((hol.value.match(/\d{4}-\d{2}-\d{2}/g) || [])) });
    root.append(panel(h('b', {}, 'Weekend days'), row(...wk), h('div', { style: { marginTop: '12px' } }, field('Holidays (optional)', hol))));
    const c1 = sect(root, 'Working days between two dates', { fields: [{ id: 'a', label: 'Start date', type: 'date', value: todayStr() }, { id: 'b', label: 'End date', type: 'date', value: ds(Date.now() + 30 * DAY) }, { id: 'inc', label: 'Include the start date', type: 'checkbox', value: true }],
      compute: v => { let a = U(v.a), b = U(v.b); if (b < a) [a, b] = [b, a]; if (!v.inc) a += DAY; if (a > b) return [['Working days', '0']]; const { weekend, holidays } = cfg(); const r = countDays(a, b, weekend, holidays); return [['Working days', r.work.toLocaleString()], ['Weekend days', r.wk], ['Holidays on weekdays', r.hol], ['Calendar days', Math.round((b - a) / DAY) + 1]]; } }, true);
    const c2 = sect(root, 'Add working days to a date', { fields: [{ id: 'a', label: 'Start date', type: 'date', value: todayStr() }, { id: 'n', label: 'Working days to add (negative to go back)', value: 10 }],
      compute: v => { ok(v.n); let t = U(v.a), n = Math.round(v.n); const step = n < 0 ? -1 : 1; const { weekend, holidays } = cfg(); if (weekend.size >= 7) throw new Error('Not every day can be a weekend.'); let guard = 0; while (n !== 0 && guard++ < 200000) { t += step * DAY; if (!weekend.has(new Date(t).getUTCDay()) && !holidays.has(ds(t))) n -= step; } return [['Resulting date', longDate(t)], ['ISO date', ds(t)]]; } });
    const rerun = () => { c1.run(); c2.run(); }; wk.forEach(c => c.addEventListener('change', rerun)); hol.addEventListener('input', rerun);
  },
  'add-days'(root) {
    calc(root, { fields: [{ id: 'd', label: 'Start date', type: 'date', value: todayStr() }, { id: 'op', label: 'Operation', type: 'select', options: [['+', 'Add'], ['-', 'Subtract']], value: '+' }, { id: 'n', label: 'Amount', value: 90 }, { id: 'u', label: 'Unit', type: 'select', options: [['days', 'Days'], ['weeks', 'Weeks'], ['months', 'Months'], ['years', 'Years']], value: 'days' }],
      compute: v => { ok(v.n); const s = v.op === '+' ? 1 : -1, t = U(v.d); let r; if (v.u === 'days') r = t + s * v.n * DAY; else if (v.u === 'weeks') r = t + s * v.n * 7 * DAY; else if (v.u === 'months') r = addMonthsMs(t, s * Math.round(v.n)); else r = addMonthsMs(t, s * Math.round(v.n) * 12);
        const w = isoWeek(r); return [['Resulting date', longDate(r)], ['ISO date', ds(r)], ['ISO week', `Week ${w.week} of ${w.year}`], ['Day of year', dayOfYear(r)], ['From today', (() => { const k = Math.round((r - U(todayStr())) / DAY); return k === 0 ? 'today' : k > 0 ? `in ${k} days` : `${-k} days ago`; })()]]; } });
  },
  'age-calculator'(root) {
    calc(root, { fields: [{ id: 'b', label: 'Date of birth', type: 'date', value: '1995-06-15' }, { id: 'a', label: 'Age on', type: 'date', value: todayStr() }],
      compute: v => { const b = U(v.b), a = U(v.a); if (a < b) throw new Error('The birth date is after the "age on" date.'); const d = ymdDiff(b, a); const days = Math.round((a - b) / DAY); const next = addMonthsMs(b, 12 * (d.y + 1)); const bday = d.m === 0 && d.d === 0;
        return h('div', {}, bigNum(`${d.y} years, ${d.m} months, ${d.d} days`), bday ? h('p', { class: 'note', style: { textAlign: 'center' } }, 'Happy birthday!') : '', stats([['Total months', d.y * 12 + d.m], ['Total weeks', Math.floor(days / 7).toLocaleString()], ['Total days', days.toLocaleString()], ['Total hours', (days * 24).toLocaleString()], ['Born on a', WDN[new Date(b).getUTCDay()]], ['Next birthday', `${longDate(next)} (in ${Math.round((next - a) / DAY)} days)`]])); } });
  },

  /* ---------- clocks & timers ---------- */
  'stopwatch'(root) {
    let running = false, t0 = 0, acc = 0, laps = [];
    const disp = h('div', { class: 'big mono', style: { fontSize: '52px', textAlign: 'center', margin: '10px 0' } }, '00:00:00.00'); const lapBox = h('div');
    const nowMs = () => acc + (running ? performance.now() - t0 : 0);
    const f = (ms) => { const t = Math.floor(ms / 10); return `${pad(Math.floor(t / 360000))}:${pad(Math.floor(t / 6000) % 60)}:${pad(Math.floor(t / 100) % 60)}.${pad(t % 100)}`; };
    const drawLaps = () => { clear(lapBox); if (laps.length) lapBox.append(table(['Lap', 'Lap time', 'Total'], laps.map((l, i) => [i + 1, f(l.split), f(l.total)]).reverse())); };
    const startB = button('Start', () => { if (running) { acc += performance.now() - t0; running = false; startB.textContent = 'Resume'; } else { t0 = performance.now(); running = true; startB.textContent = 'Pause'; } }, 'primary');
    const lapB = button('Lap', () => { const tot = nowMs(); if (!tot) return; laps.push({ total: tot, split: tot - (laps.length ? laps[laps.length - 1].total : 0) }); drawLaps(); });
    const resetB = button('Reset', () => { running = false; acc = 0; laps = []; startB.textContent = 'Start'; drawLaps(); });
    root.append(panel(disp, h('div', { style: { display: 'flex', justifyContent: 'center' } }, actions(startB, lapB, resetB))), lapBox);
    every(40, () => { disp.textContent = f(nowMs()); });
  },
  'timer'(root) {
    const hh = num(0, { min: 0, max: 99, step: 1 }), mm = num(5, { min: 0, max: 999, step: 1 }), ss = num(0, { min: 0, max: 59, step: 1 });
    const disp = h('div', { class: 'big mono', style: { fontSize: '60px', textAlign: 'center', margin: '10px 0' } }, '00:05:00'); const msg = h('p', { class: 'note', style: { textAlign: 'center' } });
    const getCtx = audioCtx(); let endAt = 0, left = 0, state = 'idle';
    const total = () => Math.max(0, (+hh.value || 0) * 3600 + (+mm.value || 0) * 60 + (+ss.value || 0));
    const setInputs = (s) => { hh.value = Math.floor(s / 3600); mm.value = Math.floor(s / 60) % 60; ss.value = s % 60; if (state === 'idle') disp.textContent = hms(s); };
    const startB = button('Start', () => {
      getCtx();
      if (state === 'running') { left = Math.max(0, (endAt - Date.now()) / 1000); state = 'paused'; startB.textContent = 'Resume'; return; }
      if (state === 'idle') { left = total(); if (!left) { msg.textContent = 'Set a time first.'; return; } }
      endAt = Date.now() + left * 1000; state = 'running'; startB.textContent = 'Pause'; msg.textContent = '';
    }, 'primary');
    const reset = button('Reset', () => { state = 'idle'; startB.textContent = 'Start'; msg.textContent = ''; disp.textContent = hms(total()); });
    [hh, mm, ss].forEach(c => c.addEventListener('input', () => { if (state === 'idle') disp.textContent = hms(total()); }));
    const presets = h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } }, ...[1, 3, 5, 10, 15, 25, 30, 60].map(m => button(m + ' min', () => { reset.click(); setInputs(m * 60); }, 'sm')));
    root.append(panel(row(field('Hours', hh), field('Minutes', mm), field('Seconds', ss)), h('div', { style: { marginTop: '10px' } }, presets)), panel(disp, msg, h('div', { style: { display: 'flex', justifyContent: 'center' } }, actions(startB, reset))));
    every(200, () => { if (state === 'running') { const r = (endAt - Date.now()) / 1000; if (r <= 0) { state = 'idle'; startB.textContent = 'Start'; disp.textContent = '00:00:00'; msg.textContent = 'Time is up!'; try { alarmSound(getCtx()); } catch { } } else disp.textContent = hms(Math.ceil(r)); } else if (state === 'paused') disp.textContent = hms(Math.ceil(left)); });
  },
  'pomodoro-timer'(root) {
    const wk = num(25, { min: 1, max: 180 }), sb = num(5, { min: 1, max: 60 }), lb = num(15, { min: 1, max: 90 }), every4 = num(4, { min: 2, max: 12 }); const auto = checkbox('Start the next round automatically', true);
    const phaseEl = h('div', { class: 'big', style: { textAlign: 'center', fontSize: '22px' } }); const disp = h('div', { class: 'big mono', style: { fontSize: '64px', textAlign: 'center', margin: '6px 0' } }); const info = h('p', { class: 'note', style: { textAlign: 'center' } });
    const getCtx = audioCtx(); let phase = 'focus', done = 0, running = false, endAt = 0, left = 0;
    const len = (p) => 60 * (p === 'focus' ? (+wk.value || 25) : p === 'short' ? (+sb.value || 5) : (+lb.value || 15));
    const names = { focus: 'Focus', short: 'Short break', long: 'Long break' };
    const set = (p) => { phase = p; left = len(p); phaseEl.textContent = names[p]; disp.textContent = hms(left); info.textContent = `Focus rounds completed: ${done}`; };
    const startB = button('Start', () => { getCtx(); if (running) { left = Math.max(0, (endAt - Date.now()) / 1000); running = false; startB.textContent = 'Resume'; } else { endAt = Date.now() + left * 1000; running = true; startB.textContent = 'Pause'; } }, 'primary');
    const next = (finished) => { if (phase === 'focus') { if (finished) done++; set(done > 0 && done % Math.max(2, +every4.value || 4) === 0 && finished ? 'long' : 'short'); } else set('focus'); };
    const skip = button('Skip', () => { next(false); if (running) endAt = Date.now() + left * 1000; });
    const reset = button('Reset', () => { running = false; done = 0; startB.textContent = 'Start'; set('focus'); });
    [wk, sb, lb].forEach(c => c.addEventListener('change', () => { if (!running) set(phase); }));
    root.append(panel(row(field('Focus (min)', wk), field('Short break (min)', sb), field('Long break (min)', lb), field('Long break every', every4, 'focus rounds'), auto)), panel(phaseEl, disp, info, h('div', { style: { display: 'flex', justifyContent: 'center' } }, actions(startB, skip, reset))));
    set('focus');
    every(250, () => { if (!running) return; const r = (endAt - Date.now()) / 1000; if (r > 0) { disp.textContent = hms(Math.ceil(r)); document.title = hms(Math.ceil(r)) + ' · ' + names[phase]; return; } try { alarmSound(getCtx()); } catch { } next(true); if (auto.checked) endAt = Date.now() + left * 1000; else { running = false; startB.textContent = 'Start'; } });
    onLeave(() => { document.title = 'Convert'; });
  },

  /* ---------- QR codes ---------- */
  'qr-generator'(root) { qrTool(root, ['text', 'wifi', 'vcard', 'email', 'sms', 'phone', 'geo'], true); },
  'wifi-qr'(root) { qrTool(root, ['wifi'], false); root.append(note('Scanning this on iPhone or Android offers to join the network. Everything is generated in your browser; the password never leaves this page.')); },
  'vcard-qr'(root) { qrTool(root, ['vcard'], false); root.append(note('Scanning adds the contact to the phone address book. Everything stays in your browser.')); },
  'qr-scanner'(root) {
    const res = h('div'); const err = errorBox(); const video = h('video', { playsinline: true, muted: true, style: { width: '100%', maxWidth: '480px', borderRadius: '8px', background: '#000', display: 'none' } }); video.muted = true;
    const show = (text) => {
      let extra = ''; if (/^WIFI:/i.test(text)) { const g = (k) => (text.match(new RegExp('(?:^|;|:)' + k + ':((?:\\\\.|[^;])*)', 'i')) || [])[1]; extra = kv([['Wi-Fi network', (g('S') || '').replace(/\\(.)/g, '$1')], ['Password', (g('P') || '').replace(/\\(.)/g, '$1') || '(none)'], ['Security', g('T') || '-']]); }
      clear(res).append(panel(h('b', {}, 'Decoded content'), out(text), extra, actions(copyBtn(() => text), /^https?:\/\//i.test(text.trim()) ? h('a', { class: 'btn', href: text.trim(), target: '_blank', rel: 'noopener noreferrer' }, 'Open link ↗') : null)));
    };
    const scanCanvas = async (c) => { const jsQR = await lib.jsQR(); const d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height); return jsQR(d.data, d.width, d.height, { inversionAttempts: 'attemptBoth' }); };
    const fromImage = async (f) => {
      err.textContent = ''; clear(res);
      try {
        const img = await loadImage(f); const iw = img.naturalWidth, ih = img.naturalHeight;
        for (const maxDim of [1600, 1000, 600, 2400]) {
          const k = Math.min(1, maxDim / Math.max(iw, ih)); const c = document.createElement('canvas'); c.width = Math.round(iw * k); c.height = Math.round(ih * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          const r = await scanCanvas(c); if (r) { show(r.data); return; }
        }
        err.textContent = 'No QR code found in that image. Try a sharper, closer crop.';
      } catch (e) { err.textContent = e.message; }
    };
    let stream = null, raf = 0; const camBtn = button('Start camera', async () => { if (stream) return stop(); await start(); });
    const stop = () => { cancelAnimationFrame(raf); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; video.style.display = 'none'; camBtn.textContent = 'Start camera'; };
    const start = async () => {
      err.textContent = '';
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not available in this browser or context.');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }); video.srcObject = stream; video.style.display = 'block'; await video.play(); camBtn.textContent = 'Stop camera';
        const c = document.createElement('canvas'); let busyFlag = false;
        const loop = async () => {
          if (!stream) return;
          if (!busyFlag && video.readyState >= 2 && video.videoWidth) {
            busyFlag = true; const k = Math.min(1, 800 / video.videoWidth); c.width = Math.round(video.videoWidth * k); c.height = Math.round(video.videoHeight * k); c.getContext('2d', { willReadFrequently: true }).drawImage(video, 0, 0, c.width, c.height);
            try { const r = await scanCanvas(c); if (r) { show(r.data); stop(); return; } } catch (e) { err.textContent = e.message; stop(); return; } busyFlag = false;
          }
          raf = requestAnimationFrame(loop);
        };
        loop();
      } catch (e) { stop(); err.textContent = e.name === 'NotAllowedError' ? 'Camera permission was denied.' : (e.message || String(e)); }
    };
    onLeave(stop);
    const onPaste = (e) => { const f = [...(e.clipboardData?.files || [])].find(x => x.type.startsWith('image/')); if (f) fromImage(f); };
    window.addEventListener('paste', onPaste); onLeave(() => window.removeEventListener('paste', onPaste));
    root.append(fileDrop({ accept: 'image/*', label: 'Drop a QR image or screenshot here, click to browse, or paste one', onFiles: ([f]) => fromImage(f) }),
      panel(h('div', { style: { display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' } }, camBtn, h('span', { class: 'note' }, 'Camera video is processed on your device and never uploaded.')), h('div', { style: { marginTop: '10px' } }, video)), err, res);
  },

  /* ---------- barcodes ---------- */
  'barcode-generator'(root) {
    barcodeTool(root, { formats: BC_FORMATS, format: 'CODE128', value: 'Hello-123', hint: 'Each format allows different characters and lengths (EAN-13 needs 12 or 13 digits, Code 39 uses A–Z 0–9 - . $ / + %).' });
  },
  'ean-barcode'(root) {
    barcodeTool(root, { formats: [['EAN13', 'EAN-13']], format: 'EAN13', value: '590123412345', hint: 'Enter 12 digits (the check digit is added) or all 13.',
      normalize: (t) => { const d = t.replace(/[\s-]/g, ''); if (!d) return { value: '' }; if (!/^\d+$/.test(d)) throw new Error('EAN-13 uses digits only.'); if (d.length === 12) { const c = eanCheck(d); return { value: d + c, info: `Check digit calculated: ${c}. Full code: ${d + c}` }; } if (d.length === 13) { const c = eanCheck(d.slice(0, 12)); if (c !== +d[12]) throw new Error(`Check digit should be ${c} (full code ${d.slice(0, 12)}${c}).`); return { value: d, info: 'Check digit is valid.' }; } throw new Error(`EAN-13 needs 12 or 13 digits (you entered ${d.length}).`); } });
  },
  'upc-barcode'(root) {
    barcodeTool(root, { formats: [['UPC', 'UPC-A']], format: 'UPC', value: '03600029145', hint: 'Enter 11 digits (the check digit is added) or all 12.',
      normalize: (t) => { const d = t.replace(/[\s-]/g, ''); if (!d) return { value: '' }; if (!/^\d+$/.test(d)) throw new Error('UPC-A uses digits only.'); if (d.length === 11) { const c = eanCheck(d); return { value: d + c, info: `Check digit calculated: ${c}. Full code: ${d + c}` }; } if (d.length === 12) { const c = eanCheck(d.slice(0, 11)); if (c !== +d[11]) throw new Error(`Check digit should be ${c} (full code ${d.slice(0, 11)}${c}).`); return { value: d, info: 'Check digit is valid.' }; } throw new Error(`UPC-A needs 11 or 12 digits (you entered ${d.length}).`); } });
  },

  /* ---------- random ---------- */
  'random-number'(root) {
    const min = num(1), max = num(100), count = num(5, { min: 1, max: 10000, step: 1 }), dp = num(0, { min: 0, max: 10, step: 1 });
    const uniq = checkbox('Unique (no repeats)', false), sort = checkbox('Sort ascending', false); const o = textarea({ readonly: true, rows: 8 }); const err = errorBox(); const sum = h('p', { class: 'note' });
    const rf = () => { const r = new Uint32Array(2); crypto.getRandomValues(r); return (r[0] * 2097152 + (r[1] >>> 11)) / 9007199254740992; };
    const ri = (a, b) => { const span = b - a + 1; return span <= 4294967296 ? a + randInt(0, span - 1) : a + Math.floor(rf() * span); };
    const gen = () => {
      err.textContent = ''; let a = +min.value, b = +max.value, n = Math.max(1, Math.min(10000, Math.floor(+count.value) || 1)); const d = Math.max(0, Math.min(10, Math.floor(+dp.value) || 0));
      if (!isFinite(a) || !isFinite(b)) { err.textContent = 'Enter a minimum and maximum.'; return; } if (a > b) [a, b] = [b, a];
      let res = [];
      if (d === 0) {
        a = Math.ceil(a); b = Math.floor(b); const span = b - a + 1; if (span < 1) { err.textContent = 'No whole numbers in that range.'; return; }
        if (uniq.checked) { if (n > span) { err.textContent = `Only ${span} unique whole numbers exist in that range.`; return; }
          if (span <= 2000000) { const pool = new Map(); for (let i = 0; i < n; i++) { const j = i + randInt(0, span - i - 1); const vi = pool.has(i) ? pool.get(i) : i, vj = pool.has(j) ? pool.get(j) : j; pool.set(i, vj); pool.set(j, vi); res.push(a + vj); } }
          else { const s = new Set(); while (s.size < n) s.add(ri(a, b)); res = [...s]; } }
        else for (let i = 0; i < n; i++) res.push(ri(a, b));
      } else { const s = new Set(); let tries = 0; while (res.length < n && tries++ < n * 50 + 100) { const v = +(a + rf() * (b - a)).toFixed(d); if (uniq.checked) { if (s.has(v)) continue; s.add(v); } res.push(v); } }
      if (sort.checked) res.sort((x, y) => x - y); o.value = res.join('\n'); sum.textContent = res.length > 1 ? `Sum ${fmt(res.reduce((x, y) => x + y, 0), 10)} · average ${fmt(res.reduce((x, y) => x + y, 0) / res.length, 10)}` : '';
    };
    root.append(panel(row(field('Minimum', min), field('Maximum', max), field('How many', count), field('Decimal places', dp), uniq, sort), h('div', { style: { marginTop: '12px' } }, actions(button('Generate', gen, 'primary'), copyBtn(() => o.value)))), err, o, sum, note('Uses your browser\'s cryptographically secure random generator.')); gen();
  },
  'random-color'(root) {
    const count = num(8, { min: 1, max: 60, step: 1 }); const grid = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: '10px' } }); let list = [];
    const toHsl = (r, g, b) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); let hh = 0, s = 0; const l = (mx + mn) / 2; if (mx !== mn) { const d = mx - mn; s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn); hh = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; hh *= 60; } return `hsl(${Math.round(hh)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`; };
    const gen = () => {
      const n = Math.max(1, Math.min(60, Math.floor(+count.value) || 1)); clear(grid); list = [];
      for (let i = 0; i < n; i++) {
        const v = randInt(0, 0xffffff), r = v >> 16, g = (v >> 8) & 255, b = v & 255, hex = '#' + v.toString(16).padStart(6, '0'); list.push(hex); const light = (0.299 * r + 0.587 * g + 0.114 * b) > 150;
        grid.append(h('div', { class: 'panel', style: { padding: 0, overflow: 'hidden', cursor: 'pointer' }, title: 'Click to copy HEX', onclick: () => copy(hex) }, h('div', { style: { background: hex, height: '80px', color: light ? '#000' : '#fff', display: 'flex', alignItems: 'flex-end', padding: '8px', fontWeight: 600 } }, hex.toUpperCase()), h('div', { class: 'note mono', style: { padding: '8px', fontSize: '12px' } }, `rgb(${r}, ${g}, ${b})`, h('br'), toHsl(r, g, b))));
      }
    };
    count.addEventListener('input', gen); root.append(panel(row(field('How many', count), button('Generate new colors', gen, 'primary'), button('Copy all HEX', () => copy(list.join('\n'))))), grid, note('Click a color to copy its HEX code.')); gen();
  },
  'random-name'(root) {
    const FIRST = ['Aarav', 'Aditi', 'Ananya', 'Arjun', 'Diya', 'Ishaan', 'Kavya', 'Meera', 'Rohan', 'Saanvi', 'Vivaan', 'Zara', 'Liam', 'Olivia', 'Noah', 'Emma', 'Oliver', 'Ava', 'Elijah', 'Sophia', 'Lucas', 'Mia', 'Mateo', 'Isla', 'Hiro', 'Yuki', 'Chen', 'Mei', 'Omar', 'Layla', 'Kofi', 'Amara', 'Sven', 'Freya', 'Luca', 'Chiara', 'Pablo', 'Lucia', 'Ivan', 'Nadia'];
    const LAST = ['Sharma', 'Patel', 'Iyer', 'Reddy', 'Khan', 'Mehta', 'Nair', 'Gupta', 'Singh', 'Das', 'Smith', 'Johnson', 'Brown', 'Taylor', 'Miller', 'Davis', 'Garcia', 'Martinez', 'Rossi', 'Muller', 'Tanaka', 'Suzuki', 'Wang', 'Li', 'Kim', 'Park', 'Nguyen', 'Hassan', 'Okafor', 'Silva', 'Costa', 'Novak', 'Lindberg', 'Petrov', 'Dubois', 'Fischer', 'Walker', 'Young', 'Hughes', 'Bose'];
    const ADJ = ['swift', 'quiet', 'brave', 'lucky', 'cosmic', 'amber', 'pixel', 'silver', 'rapid', 'neon', 'misty', 'bold', 'gentle', 'crimson', 'frosty', 'golden', 'hidden', 'lunar', 'mighty', 'nimble'];
    const NOUN = ['falcon', 'otter', 'comet', 'maple', 'harbor', 'tiger', 'orbit', 'panda', 'river', 'pixel', 'ember', 'meadow', 'raven', 'cipher', 'summit', 'willow', 'lynx', 'breeze', 'anchor', 'nova'];
    const count = num(10, { min: 1, max: 200, step: 1 }); const o = textarea({ readonly: true, rows: 12 }); const tbl = h('div'); let rows = [];
    const pick = (a) => a[randInt(0, a.length - 1)];
    const gen = () => {
      const n = Math.max(1, Math.min(200, Math.floor(+count.value) || 1)); rows = [];
      for (let i = 0; i < n; i++) { const f = pick(FIRST), l = pick(LAST), num2 = randInt(1, 99); const style = randInt(0, 2); const user = style === 0 ? `${f}.${l}`.toLowerCase() + num2 : style === 1 ? `${pick(ADJ)}_${pick(NOUN)}${num2}` : `${f[0]}${l}`.toLowerCase() + num2; rows.push([`${f} ${l}`, user, `${f}.${l}${num2}`.toLowerCase() + '@example.com']); }
      clear(tbl).append(table(['Name', 'Username', 'Email (example.com)'], rows)); o.value = rows.map(r => r.join('\t')).join('\n');
    };
    count.addEventListener('input', gen); root.append(panel(row(field('How many', count), button('Generate', gen, 'primary'), copyBtn(() => rows.map(r => r.join('\t')).join('\n'), 'Copy as TSV'), copyBtn(() => rows.map(r => r[0]).join('\n'), 'Copy names'))), tbl, note('Names are randomly combined and fictional. Emails use the reserved example.com domain, so they are safe for testing.')); gen();
  },
  'random-picker'(root) {
    const items = textarea({ rows: 8, value: 'Alice\nBob\nCharlie\nDiana\nEvan\nFatima', placeholder: 'One entry per line' }); const wins = num(1, { min: 1, step: 1 }); const rem = checkbox('Remove picked entries from the list', false);
    const res = h('div'); const err = errorBox(); const lines = () => items.value.split('\n').map(s => s.trim()).filter(Boolean);
    const shuffle = (a) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = randInt(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const show = (title, arr) => clear(res).append(panel(h('b', {}, title), h('ol', { style: { margin: '8px 0 0', paddingLeft: '22px', fontSize: '18px' } }, arr.map(x => h('li', {}, x))), actions(copyBtn(() => arr.join('\n')))));
    const pick = () => { err.textContent = ''; const l = lines(); const n = Math.floor(+wins.value) || 1; if (!l.length) { err.textContent = 'Add at least one entry.'; return; } if (n > l.length) { err.textContent = `You asked for ${n} but there are only ${l.length} entries.`; return; } const w = shuffle(l).slice(0, n); show(n === 1 ? 'Winner' : `${n} winners`, w); if (rem.checked) { const left = l.slice(); for (const x of w) left.splice(left.indexOf(x), 1); items.value = left.join('\n'); } };
    const shuf = () => { err.textContent = ''; const l = lines(); if (!l.length) { err.textContent = 'Add at least one entry.'; return; } show('Shuffled order', shuffle(l)); };
    root.append(panel(field('Entries', items), h('div', { style: { marginTop: '12px' } }, row(field('Winners to pick', wins), rem)), h('div', { style: { marginTop: '12px' } }, actions(button('Pick', pick, 'primary'), button('Shuffle list', shuf)))), err, res);
  },
  'dice-roller'(root) {
    const sides = select([4, 6, 8, 10, 12, 20, 100].map(n => [n, 'd' + n]), 6); const cnt = num(2, { min: 1, max: 100, step: 1 }), mod = num(0, { step: 1 }); const res = h('div'); const hist = []; const histEl = h('div');
    const tally = { H: 0, T: 0 };
    const roll = () => { const s = +sides.value, n = Math.max(1, Math.min(100, Math.floor(+cnt.value) || 1)), m = Math.floor(+mod.value) || 0; const r = Array.from({ length: n }, () => randInt(1, s)); const tot = r.reduce((a, b) => a + b, 0) + m;
      clear(res).append(panel(bigNum(String(tot)), h('p', { class: 'note', style: { textAlign: 'center' } }, `${n}d${s}${m ? (m > 0 ? '+' : '') + m : ''}: [${r.join(', ')}]${m ? ' ' + (m > 0 ? '+ ' : '− ') + Math.abs(m) : ''}`), n > 1 ? h('p', { class: 'note', style: { textAlign: 'center' } }, `Highest ${Math.max(...r)} · lowest ${Math.min(...r)} · average ${fmt(r.reduce((a, b) => a + b, 0) / n, 2)}`) : ''));
      hist.unshift(`${n}d${s}${m ? (m > 0 ? '+' : '') + m : ''} → ${tot}  [${r.join(', ')}]`); if (hist.length > 12) hist.pop(); clear(histEl).append(h('pre', { class: 'out' }, hist.join('\n'))); };
    const coinEl = h('div'); const flip = () => { const t = randInt(0, 1) ? 'H' : 'T'; tally[t]++; clear(coinEl).append(panel(bigNum(t === 'H' ? 'Heads' : 'Tails'), h('p', { class: 'note', style: { textAlign: 'center' } }, `Heads ${tally.H} · Tails ${tally.T}`))); };
    root.append(panel(row(field('Dice', sides), field('How many', cnt), field('Modifier', mod)), h('div', { style: { marginTop: '12px' } }, actions(button('Roll', roll, 'primary')))), res, histEl, h('h3', { style: { margin: '22px 0 8px' } }, 'Coin flip'), panel(actions(button('Flip a coin', flip, 'primary'))), coinEl); roll();
  },

  /* ---------- health / everyday ---------- */
  'bmi-calculator'(root) {
    calc(root, { fields: [{ id: 'u', label: 'Units', type: 'select', options: [['m', 'Metric (kg, cm)'], ['i', 'Imperial (lb, ft + in)']], value: 'm' }, { id: 'w', label: 'Weight (kg or lb)', value: 70 }, { id: 'hh', label: 'Height (cm, or feet)', value: 170 }, { id: 'in', label: 'Inches (imperial only)', value: 0 }],
      compute: v => { ok(v.w, v.hh); const kg = v.u === 'm' ? v.w : v.w * 0.45359237, m = v.u === 'm' ? v.hh / 100 : (v.hh * 12 + (v.in || 0)) * 0.0254; if (kg <= 0 || m <= 0) throw new Error('Enter a positive weight and height.'); const b = kg / (m * m);
        const cat = b < 16 ? 'Severe underweight' : b < 18.5 ? 'Underweight' : b < 25 ? 'Healthy weight' : b < 30 ? 'Overweight' : b < 35 ? 'Obesity class I' : b < 40 ? 'Obesity class II' : 'Obesity class III'; const f = (x) => v.u === 'm' ? fmt(x, 1) + ' kg' : fmt(x / 0.45359237, 1) + ' lb';
        return h('div', {}, stats([['BMI', fmt(b, 1)], ['Category', cat], ['Healthy weight range', `${f(18.5 * m * m)} – ${f(24.9 * m * m)}`], ['To reach BMI 25', kg > 24.9 * m * m ? 'lose ' + f(kg - 24.9 * m * m) : kg < 18.5 * m * m ? 'gain ' + f(18.5 * m * m - kg) : 'already in range']]), h('p', { class: 'note' }, 'BMI is a rough screening number. It ignores muscle mass, age and body shape, so it is not a diagnosis. Talk to a doctor about your health.')); } });
  },
  'calorie-calculator'(root) {
    calc(root, { fields: [{ id: 'u', label: 'Units', type: 'select', options: [['m', 'Metric (kg, cm)'], ['i', 'Imperial (lb, in)']], value: 'm' }, { id: 'sex', label: 'Sex', type: 'select', options: [['m', 'Male'], ['f', 'Female']], value: 'm' }, { id: 'age', label: 'Age (years)', value: 30 }, { id: 'w', label: 'Weight (kg or lb)', value: 70 }, { id: 'h', label: 'Height (cm or inches)', value: 170 },
      { id: 'act', label: 'Activity', type: 'select', options: [['1.2', 'Sedentary (desk job, little exercise)'], ['1.375', 'Light (1–3 workouts/week)'], ['1.55', 'Moderate (3–5 workouts/week)'], ['1.725', 'Very active (6–7 workouts/week)'], ['1.9', 'Extra active (physical job + training)']], value: '1.375' }],
      compute: v => { ok(v.age, v.w, v.h); const kg = v.u === 'm' ? v.w : v.w * 0.45359237, cm = v.u === 'm' ? v.h : v.h * 2.54; const bmr = 10 * kg + 6.25 * cm - 5 * v.age + (v.sex === 'm' ? 5 : -161); const tdee = bmr * +v.act; const r = (x) => Math.round(x).toLocaleString() + ' kcal';
        return h('div', {}, stats([['BMR (at rest)', r(bmr)], ['Maintain weight (TDEE)', r(tdee)], ['Lose ~0.25 kg/week', r(Math.max(1200, tdee - 250))], ['Lose ~0.5 kg/week', r(Math.max(1200, tdee - 500))], ['Gain ~0.25 kg/week', r(tdee + 250)], ['Gain ~0.5 kg/week', r(tdee + 500)]]), h('p', { class: 'note' }, 'Estimates use the Mifflin-St Jeor equation. Individual needs vary; this is not medical advice. Targets are floored at 1,200 kcal.')); } });
  },
  'fuel-cost-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'dist', label: 'Distance', value: 450 }, { id: 'du', label: 'Distance in', type: 'select', options: [['km', 'Kilometres'], ['mi', 'Miles']], value: 'km' }, { id: 'eco', label: 'Fuel economy', value: 15 }, { id: 'eu', label: 'Economy in', type: 'select', options: [['kml', 'km per litre'], ['l100', 'litres per 100 km'], ['mpg', 'miles per US gallon'], ['mpgi', 'miles per UK gallon']], value: 'kml' }, { id: 'price', label: 'Fuel price', value: 105 }, { id: 'pu', label: 'Price per', type: 'select', options: [['l', 'Litre'], ['gal', 'US gallon'], ['igal', 'UK gallon']], value: 'l' }, { id: 'rt', label: 'Round trip (double the distance)', type: 'checkbox', value: false }],
      compute: v => { ok(v.dist, v.eco, v.price); if (v.eco <= 0 || v.dist < 0) throw new Error('Check distance and economy.'); let km = v.du === 'km' ? v.dist : v.dist * 1.609344; if (v.rt) km *= 2; const kml = v.eu === 'kml' ? v.eco : v.eu === 'l100' ? 100 / v.eco : v.eu === 'mpg' ? v.eco * 1.609344 / 3.785411784 : v.eco * 1.609344 / 4.54609; const ppl = v.pu === 'l' ? v.price : v.pu === 'gal' ? v.price / 3.785411784 : v.price / 4.54609; const L = km / kml, cost = L * ppl;
        return [['Fuel cost', money(v.cur, cost)], ['Fuel needed', fmt(L, 2) + ' L (' + fmt(L / 3.785411784, 2) + ' US gal)'], ['Cost per km', money(v.cur, cost / km, 3)], ['Cost per mile', money(v.cur, cost / (km / 1.609344), 3)], ['Distance used', fmt(km, 1) + ' km']]; } });
  },
  'electricity-cost-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'w', label: 'Power (watts)', value: 1500 }, { id: 'hrs', label: 'Hours used per day', value: 3 }, { id: 'n', label: 'Number of devices', value: 1 }, { id: 'p', label: 'Price per kWh', value: 8 }, { id: 'sb', label: 'Standby power (watts, optional)', value: 0 }],
      compute: v => { ok(v.w, v.hrs, v.p); const n = isFinite(v.n) ? v.n : 1, sb = v.sb || 0; const kwhDay = n * (v.w * v.hrs + sb * Math.max(0, 24 - v.hrs)) / 1000;
        return [['Energy per day', fmt(kwhDay, 3) + ' kWh'], ['Cost per day', money(v.cur, kwhDay * v.p)], ['Cost per month (30 d)', money(v.cur, kwhDay * v.p * 30)], ['Cost per year', money(v.cur, kwhDay * v.p * 365)], ['Energy per year', fmt(kwhDay * 365, 1) + ' kWh']]; } });
  },
  'pace-calculator'(root) {
    const du = { id: 'du', label: 'Distance in', type: 'select', options: [['km', 'Kilometres'], ['mi', 'Miles']], value: 'km' }; const tf = [{ id: 'h', label: 'Hours', value: 0 }, { id: 'm', label: 'Minutes', value: 25 }, { id: 's', label: 'Seconds', value: 0 }];
    const mmss = (sec) => { sec = Math.round(sec); return `${Math.floor(sec / 60)}:${pad(sec % 60)}`; };
    sect(root, 'Pace from distance and time', { fields: [{ id: 'd', label: 'Distance', value: 5 }, du, ...tf],
      compute: v => { ok(v.d); const t = (v.h || 0) * 3600 + (v.m || 0) * 60 + (v.s || 0); if (v.d <= 0 || t <= 0) throw new Error('Enter a distance and a time.'); const km = v.du === 'km' ? v.d : v.d * 1.609344; const pk = t / km; const out = [['Pace per km', mmss(pk) + ' /km'], ['Pace per mile', mmss(pk * 1.609344) + ' /mi'], ['Speed', fmt(km / (t / 3600), 2) + ' km/h  (' + fmt(km / 1.609344 / (t / 3600), 2) + ' mph)']];
        for (const [n, d] of [['5K', 5], ['10K', 10], ['Half marathon', 21.0975], ['Marathon', 42.195]]) out.push([n + ' (predicted)', hms(t * Math.pow(d / km, 1.06))]); return h('div', {}, stats(out), h('p', { class: 'note' }, 'Predictions use the Riegel formula (time × distance^1.06). They assume equal training for the longer distance.')); } }, true);
    sect(root, 'Finish time from pace and distance', { fields: [{ id: 'pm', label: 'Pace minutes', value: 5 }, { id: 'ps', label: 'Pace seconds', value: 30 }, { id: 'pu', label: 'Pace per', type: 'select', options: [['km', 'km'], ['mi', 'mile']], value: 'km' }, { id: 'd', label: 'Distance', value: 10 }, du],
      compute: v => { ok(v.pm, v.d); const p = v.pm * 60 + (v.ps || 0); if (p <= 0 || v.d <= 0) throw new Error('Enter a pace and a distance.'); const dk = v.du === 'km' ? v.d : v.d * 1.609344; const pk = v.pu === 'km' ? p : p / 1.609344; return [['Finish time', hms(pk * dk)], ['Average speed', fmt(3600 / pk, 2) + ' km/h']]; } });
  },

  /* ---------- audio ---------- */
  'tone-generator'(root) {
    const getCtx = audioCtx(); let osc = null, gain = null;
    const freq = num(440, { min: 20, max: 20000, step: 1 }); const fr = range(20, 2000, 440, 1); const wave = select([['sine', 'Sine'], ['square', 'Square'], ['sawtooth', 'Sawtooth'], ['triangle', 'Triangle']], 'sine'); const vol = range(0, 100, 15, 1);
    const NN = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B']; const noteEl = h('p', { class: 'note' });
    const upd = () => { const f = Math.max(20, Math.min(20000, +freq.value || 440)); const n = 12 * Math.log2(f / 440) + 69, r = Math.round(n); noteEl.textContent = `≈ ${NN[((r % 12) + 12) % 12]}${Math.floor(r / 12) - 1} (${(n - r) * 100 >= 0 ? '+' : ''}${Math.round((n - r) * 100)} cents)`; if (osc) { osc.frequency.setTargetAtTime(f, getCtx().currentTime, 0.01); osc.type = wave.value; gain.gain.setTargetAtTime(vol.value / 100 * 0.5, getCtx().currentTime, 0.02); } };
    const stop = () => { if (!osc) return; const c = getCtx(), o = osc, g = gain; osc = null; g.gain.setTargetAtTime(0, c.currentTime, 0.02); setTimeout(() => { try { o.stop(); o.disconnect(); g.disconnect(); } catch { } }, 120); btn.textContent = 'Play'; };
    const btn = button('Play', () => { if (osc) return stop(); const c = getCtx(); osc = c.createOscillator(); gain = c.createGain(); gain.gain.value = 0; osc.connect(gain).connect(c.destination); osc.start(); btn.textContent = 'Stop'; upd(); }, 'primary');
    freq.addEventListener('input', () => { fr.value = Math.min(2000, +freq.value || 440); upd(); }); fr.input.addEventListener('input', () => { freq.value = fr.value; upd(); }); wave.addEventListener('change', upd); vol.input.addEventListener('input', upd);
    onLeave(() => { if (osc) try { osc.stop(); } catch { } osc = null; });
    root.append(panel(row(field('Frequency (Hz)', freq), field('Waveform', wave), field('Volume', vol)), h('div', { style: { margin: '10px 0' } }, field('Slider (20–2000 Hz)', fr)), noteEl, h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', margin: '10px 0' } }, ...[['A4 440', 440], ['C4 261.6', 261.63], ['100 Hz', 100], ['1 kHz', 1000], ['5 kHz', 5000], ['15 kHz', 15000]].map(([l, f]) => button(l, () => { freq.value = f; fr.value = Math.min(2000, f); upd(); }, 'sm'))), actions(btn)), note('Start with a low volume. Very high or low frequencies can be harsh or inaudible on some speakers and headphones.')); upd();
  },
  'noise-generator'(root) {
    const getCtx = audioCtx(); let src = null, gain = null; const type = select([['white', 'White noise'], ['pink', 'Pink noise'], ['brown', 'Brown noise']], 'pink'); const vol = range(0, 100, 25, 1); const cache = {};
    const makeBuf = (ctx, kind) => {
      if (cache[kind]) return cache[kind]; const n = ctx.sampleRate * 6, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      if (kind === 'white') for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      else if (kind === 'pink') { let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; } }
      else { let last = 0; for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } }
      let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] /= mx || 1; return cache[kind] = b;
    };
    const start = () => { const c = getCtx(); src = c.createBufferSource(); src.buffer = makeBuf(c, type.value); src.loop = true; gain = c.createGain(); gain.gain.value = vol.value / 100 * 0.6; src.connect(gain).connect(c.destination); src.start(); btn.textContent = 'Stop'; };
    const stop = () => { if (!src) return; try { src.stop(); src.disconnect(); } catch { } src = null; btn.textContent = 'Play'; };
    const btn = button('Play', () => src ? stop() : start(), 'primary');
    type.addEventListener('change', () => { if (src) { stop(); start(); } }); vol.input.addEventListener('input', () => { if (gain) gain.gain.setTargetAtTime(vol.value / 100 * 0.6, getCtx().currentTime, 0.02); });
    onLeave(stop);
    root.append(panel(row(field('Noise', type), field('Volume', vol)), h('div', { style: { marginTop: '12px' } }, actions(btn))), note('White: equal energy at every frequency (hiss). Pink: softer highs, like steady rain. Brown: deep rumble, like a waterfall or distant thunder. Keep the volume comfortable.'));
  },
  'metronome'(root) {
    const getCtx = audioCtx(); let bpm = 100, beats = 4, beat = 0, nextT = 0, timer = null, timeouts = [];
    const bpmIn = num(100, { min: 30, max: 260, step: 1 }); const slider = range(30, 260, 100, 1); const bars = select([1, 2, 3, 4, 5, 6, 7, 8, 9, 12].map(n => [n, n + ' beats']), 4); const accent = checkbox('Accent the first beat', true);
    const dots = h('div', { style: { display: 'flex', gap: '10px', justifyContent: 'center', margin: '14px 0' } }); const name = h('div', { class: 'big', style: { textAlign: 'center' } });
    const tempo = (b) => b < 60 ? 'Largo' : b < 76 ? 'Adagio' : b < 108 ? 'Andante' : b < 120 ? 'Moderato' : b < 156 ? 'Allegro' : b < 176 ? 'Vivace' : 'Presto';
    const drawDots = () => { clear(dots); for (let i = 0; i < beats; i++) dots.append(h('span', { 'data-i': i, style: { width: '18px', height: '18px', borderRadius: '50%', border: '2px solid var(--border-strong)', background: 'transparent', transition: 'background .05s' } })); };
    const light = (i) => { [...dots.children].forEach((d, k) => { d.style.background = k === i ? (i === 0 && accent.checked ? 'var(--accent)' : 'var(--text)') : 'transparent'; }); };
    const sched = () => { const c = getCtx(); while (nextT < c.currentTime + 0.12) { const first = beat === 0 && accent.checked; tone(c, nextT, first ? 1400 : 900, 0.05, first ? 0.5 : 0.35, 'square'); const b = beat; timeouts.push(setTimeout(() => light(b), Math.max(0, (nextT - c.currentTime) * 1000))); if (timeouts.length > 20) timeouts.shift(); nextT += 60 / bpm; beat = (beat + 1) % beats; } };
    const stop = () => { clearInterval(timer); timer = null; timeouts.forEach(clearTimeout); timeouts = []; light(-1); btn.textContent = 'Start'; };
    const btn = button('Start', () => { if (timer) return stop(); const c = getCtx(); beat = 0; nextT = c.currentTime + 0.06; timer = setInterval(sched, 25); sched(); btn.textContent = 'Stop'; }, 'primary');
    const setBpm = (b) => { bpm = Math.max(30, Math.min(260, Math.round(b) || 100)); bpmIn.value = bpm; slider.value = bpm; name.textContent = `${bpm} BPM · ${tempo(bpm)}`; };
    bpmIn.addEventListener('input', () => { const b = +bpmIn.value; if (b >= 30 && b <= 260) { bpm = b; slider.value = b; name.textContent = `${bpm} BPM · ${tempo(bpm)}`; } }); slider.input.addEventListener('input', () => setBpm(+slider.value));
    bars.addEventListener('change', () => { beats = +bars.value; beat = 0; drawDots(); }); let taps = [];
    const tap = button('Tap tempo', () => { const n = performance.now(); if (taps.length && n - taps[taps.length - 1] > 2000) taps = []; taps.push(n); taps = taps.slice(-6); if (taps.length > 1) setBpm(60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1))); });
    onLeave(stop);
    root.append(panel(name, dots, row(field('BPM', bpmIn), field('Time signature', bars), accent), h('div', { style: { marginTop: '10px' } }, slider), h('div', { style: { marginTop: '12px' } }, actions(btn, tap)))); drawDots(); setBpm(100);
  },

  /* ---------- salary / business ---------- */
  'salary-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'a', label: 'Pay amount', value: 800000 }, { id: 'p', label: 'This amount is', type: 'select', options: [['hour', 'Hourly'], ['day', 'Daily'], ['week', 'Weekly'], ['bi', 'Bi-weekly'], ['month', 'Monthly'], ['year', 'Yearly']], value: 'year' }, { id: 'hw', label: 'Hours per week', value: 40 }, { id: 'dw', label: 'Days per week', value: 5 }, { id: 'ww', label: 'Weeks worked per year', value: 52 }, { id: 'tax', label: 'Flat tax estimate (%) for take-home', value: 0 }],
      compute: v => { ok(v.a, v.hw, v.dw, v.ww); if (v.hw <= 0 || v.dw <= 0 || v.ww <= 0) throw new Error('Hours, days and weeks must be above 0.'); const per = { hour: v.hw * v.ww, day: v.dw * v.ww, week: v.ww, bi: v.ww / 2, month: 12, year: 1 }; const yr = v.a * per[v.p]; const t = (v.tax || 0) / 100;
        const rows = [['Hourly', yr / (v.hw * v.ww)], ['Daily', yr / (v.dw * v.ww)], ['Weekly', yr / v.ww], ['Bi-weekly', yr / (v.ww / 2)], ['Monthly', yr / 12], ['Yearly', yr]];
        return table(['Period', 'Gross pay', ...(t ? [`Take-home (${v.tax}% tax)`] : [])], rows.map(([n, x]) => [n, money(v.cur, x), ...(t ? [money(v.cur, x * (1 - t))] : [])])); } });
  },
  'roi-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'i', label: 'Amount invested', value: 500000 }, { id: 'f', label: 'Final value / total returned', value: 725000 }, { id: 'c', label: 'Extra costs / fees (optional)', value: 0 }, { id: 'y', label: 'Holding period (years, optional)', value: 3 }],
      compute: v => { ok(v.i, v.f); const cost = v.i + (v.c || 0); if (cost <= 0) throw new Error('The investment must be above 0.'); const profit = v.f - cost; const roi = profit / cost; const o = [['Net profit', money(v.cur, profit)], ['ROI', pct(roi * 100, 2)], ['Multiple of money', fmt(v.f / cost, 3) + '×']];
        if (v.y > 0 && v.f > 0) o.push(['Annualized ROI (CAGR)', pct((Math.pow(v.f / cost, 1 / v.y) - 1) * 100, 2)], ['Average profit per year', money(v.cur, profit / v.y)]); return o; } });
  },
  'freelance-rate-calculator'(root) {
    calc(root, { fields: [curF(), { id: 'inc', label: 'Desired yearly take-home income', value: 1200000 }, { id: 'exp', label: 'Business expenses per year', value: 120000 }, { id: 'tax', label: 'Tax rate (%)', value: 20 }, { id: 'hw', label: 'Working hours per week', value: 40 }, { id: 'bill', label: 'Billable share of hours (%)', value: 60 }, { id: 'off', label: 'Weeks off per year (holidays, sick, vacation)', value: 6 }, { id: 'buf', label: 'Profit buffer (%)', value: 10 }],
      compute: v => { ok(v.inc, v.exp, v.tax, v.hw, v.bill, v.off); if (v.tax >= 100 || v.bill <= 0 || v.hw <= 0 || v.off >= 52) throw new Error('Check tax, billable share, hours and weeks off.'); const gross = (v.inc + v.exp) / (1 - v.tax / 100) * (1 + (v.buf || 0) / 100); const weeks = 52 - v.off; const bh = v.hw * weeks * v.bill / 100; const hourly = gross / bh; const perDay = v.hw * v.bill / 100 / 5;
        return h('div', {}, stats([['Hourly rate', money(v.cur, hourly)], ['Day rate', money(v.cur, hourly * perDay)], ['Weekly target', money(v.cur, gross / weeks)], ['Monthly revenue needed', money(v.cur, gross / 12)], ['Yearly revenue needed', money(v.cur, gross)], ['Billable hours per year', Math.round(bh).toLocaleString()]]), h('p', { class: 'note' }, `Day rate assumes ${fmt(perDay, 1)} billable hours a day. Revenue needed = (income + expenses) ÷ (1 − tax), plus the buffer.`)); } });
  },
};

/* ================= shared tool implementations (hoisted) ================= */
function ratioTool(root, solveFirst) {
  const simplify = () => sect(root, 'Simplify a ratio', { fields: [{ id: 'a', label: 'A', value: 24 }, { id: 'b', label: 'B', value: 36 }, { id: 'c', label: 'C (optional)', value: '' }],
    compute: v => { const vals = [v.a, v.b, v.c].filter(x => isFinite(x)); if (vals.length < 2) throw new Error('Enter at least A and B.'); const dec = Math.max(...vals.map(x => (String(x).split('.')[1] || '').length)); const k = Math.pow(10, Math.min(dec, 8)); const ints = vals.map(x => Math.round(x * k)); const g = ints.reduce((a, b) => gcdN(a, b)) || 1;
      const sm = ints.map(x => x / g); const o = [['Simplified ratio', sm.join(' : ')], ['As decimal (A ÷ B)', v.b ? fmt(v.a / v.b, 8) : '-'], ['A as % of total', pct(v.a / vals.reduce((a, b) => a + b, 0) * 100, 4)]]; return o; } }, !solveFirst);
  const solve = () => sect(root, 'Solve a : b = c : d (leave one box empty)', { fields: [{ id: 'a', label: 'a', value: 3 }, { id: 'b', label: 'b', value: 4 }, { id: 'c', label: 'c', value: 9 }, { id: 'd', label: 'd', value: '' }],
    compute: v => { const miss = ['a', 'b', 'c', 'd'].filter(k => !isFinite(v[k])); if (miss.length !== 1) throw new Error('Leave exactly one of the four boxes empty and fill in the other three.'); let r; const m = miss[0]; if (m === 'a') r = v.b * v.c / v.d; else if (m === 'b') r = v.a * v.d / v.c; else if (m === 'c') r = v.a * v.d / v.b; else r = v.b * v.c / v.a; if (!isFinite(r)) throw new Error('That would need a division by zero.');
      const full = { ...v, [m]: r }; return [[`Missing value (${m})`, fmt(r, 10)], ['Proportion', `${fmt(full.a, 6)} : ${fmt(full.b, 6)} = ${fmt(full.c, 6)} : ${fmt(full.d, 6)}`], ['Cross-product check', `${fmt(full.a * full.d, 6)} = ${fmt(full.b * full.c, 6)}`]]; } }, solveFirst);
  const divide = () => sect(root, 'Split a total in a ratio', { fields: [{ id: 't', label: 'Total amount', value: 1000 }, { id: 'r', label: 'Ratio (e.g. 2:3:5)', type: 'text', value: '2:3:5' }],
    compute: v => { ok(v.t === '' ? NaN : parseFloat(v.t)); const parts = parseNums(String(v.r)).filter(x => x >= 0); if (parts.length < 2) throw new Error('Enter a ratio like 2:3:5.'); const s = parts.reduce((a, b) => a + b, 0); if (!s) throw new Error('The ratio parts cannot all be 0.'); return parts.map((p, i) => [`Part ${i + 1} (${p})`, fmt(parseFloat(v.t) * p / s, 6)]); } });
  if (solveFirst) { solve(); simplify(); } else { simplify(); solve(); } divide();
}

function listStatsTool(root, weighted) {
  const inp = textarea({ rows: 8, value: weighted ? '85, 3\n90, 4\n72, 2\n' : '12, 18, 25, 31, 18, 40', placeholder: weighted ? 'One pair per line: value, weight' : 'Numbers separated by commas, spaces or new lines' }); const res = h('div'); const err = errorBox();
  const run = () => {
    clear(res); err.textContent = '';
    if (weighted) {
      const pairs = inp.value.split('\n').map(l => parseNums(l)).filter(a => a.length); if (!pairs.length) return; if (pairs.some(a => a.length < 2)) { err.textContent = 'Each line needs a value and a weight (value, weight).'; return; }
      const W = pairs.reduce((s, a) => s + a[1], 0); if (!W) { err.textContent = 'Weights add up to 0.'; return; } const S = pairs.reduce((s, a) => s + a[0] * a[1], 0);
      res.append(panel(stats([['Weighted average', fmt(S / W, 8)], ['Sum of value × weight', fmt(S, 8)], ['Total weight', fmt(W, 8)], ['Simple average', fmt(pairs.reduce((s, a) => s + a[0], 0) / pairs.length, 8)], ['Items', pairs.length]]), h('div', { style: { marginTop: '12px' } }, table(['Value', 'Weight', 'Share of total', 'Contribution'], pairs.map(a => [fmt(a[0], 6), fmt(a[1], 6), pct(a[1] / W * 100, 2), fmt(a[0] * a[1] / W, 6)])))));
      return;
    }
    const n = parseNums(inp.value); if (!n.length) return; const sum = n.reduce((a, b) => a + b, 0), mean = sum / n.length, s = n.slice().sort((a, b) => a - b); const med = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
    const cnt = new Map(); n.forEach(x => cnt.set(x, (cnt.get(x) || 0) + 1)); const mc = Math.max(...cnt.values()); const modes = mc > 1 ? [...cnt].filter(([, c]) => c === mc).map(([x]) => x) : []; const varP = n.reduce((a, x) => a + (x - mean) ** 2, 0) / n.length;
    res.append(panel(stats([['Mean (average)', fmt(mean, 8)], ['Sum', fmt(sum, 8)], ['Count', n.length], ['Median', fmt(med, 8)], ['Mode', modes.length ? modes.map(x => fmt(x, 6)).join(', ') : 'none'], ['Minimum', fmt(s[0], 8)], ['Maximum', fmt(s[s.length - 1], 8)], ['Range', fmt(s[s.length - 1] - s[0], 8)], ['Std dev (population)', fmt(Math.sqrt(varP), 8)], ['Std dev (sample)', n.length > 1 ? fmt(Math.sqrt(varP * n.length / (n.length - 1)), 8) : '-'], ['Geometric mean', s[0] > 0 ? fmt(Math.exp(n.reduce((a, x) => a + Math.log(x), 0) / n.length), 8) : '-']])));
  };
  inp.addEventListener('input', run); root.append(panel(field(weighted ? 'Values and weights' : 'Numbers', inp)), err, res); run();
}

function parseDur(tok) {
  const t = tok.trim().toLowerCase(); if (!t) return 0;
  if (/^\d+(:\d+){1,2}(\.\d+)?$/.test(t)) { const p = t.split(':').map(Number); return p.length === 2 ? p[0] * 3600 + p[1] * 60 : p[0] * 3600 + p[1] * 60 + p[2]; }
  const re = /(\d+(?:\.\d+)?)\s*(d(?:ays?)?|h(?:ours?|rs?)?|m(?:in(?:ute)?s?)?|s(?:ec(?:ond)?s?)?|w(?:eeks?)?)\b/g; let m, tot = 0, hit = false, rest = t;
  while ((m = re.exec(t))) { hit = true; const u = m[2][0]; tot += +m[1] * (u === 'w' ? 604800 : u === 'd' ? 86400 : u === 'h' ? 3600 : u === 'm' ? 60 : 1); rest = rest.replace(m[0], ''); }
  if (!hit) { if (/^\d+(\.\d+)?$/.test(t)) return +t * 60; throw new Error(`Could not read "${tok.trim()}" as a duration`); }
  if (rest.replace(/[\s,]|and/g, '')) throw new Error(`Could not read "${tok.trim()}" as a duration`); return tot;
}
function sumDurations(text) {
  let total = 0, sign = 1, any = false;
  for (const tk of text.replace(/[−–]/g, '-').split(/\s*([+\-])\s*/)) { if (tk === '+') sign = 1; else if (tk === '-') sign = -1; else if (tk.trim()) { total += sign * parseDur(tk); sign = 1; any = true; } }
  if (!any) throw new Error('Type at least one duration.'); return total;
}
function durationView(sec) {
  const neg = sec < 0; const s = Math.abs(Math.round(sec)); const d = Math.floor(s / 86400), hh = Math.floor(s / 3600) % 24, mm = Math.floor(s / 60) % 60, ss = s % 60;
  const iso = 'P' + (d ? d + 'D' : '') + ((hh || mm || ss) || !d ? 'T' + (hh ? hh + 'H' : '') + (mm ? mm + 'M' : '') + (ss || (!hh && !mm) ? ss + 'S' : '') : '');
  return h('div', {}, bigNum((neg ? '−' : '') + `${pad(Math.floor(s / 3600))}:${pad(mm)}:${pad(ss)}`), stats([['Days / h / m / s', `${neg ? '−' : ''}${d}d ${hh}h ${mm}m ${ss}s`], ['Total hours', (neg ? '-' : '') + fmt(s / 3600, 4)], ['Total minutes', (neg ? '-' : '') + fmt(s / 60, 2)], ['Total seconds', (neg ? '-' : '') + s.toLocaleString()], ['ISO 8601 duration', (neg ? '-' : '') + iso]]));
}

function sciTool(root) {
  let deg = true, ans = 0; const hist = [];
  const inp = input({ value: '', placeholder: 'Type an expression, e.g. 2*(3+4)^2 / sqrt(16) + sin(30)' }); inp.style.fontSize = '18px'; inp.style.fontFamily = 'var(--mono, monospace)';
  const outEl = h('div', { class: 'big mono', style: { fontSize: '30px', textAlign: 'right', minHeight: '40px', wordBreak: 'break-all' } }, '0'); const err = errorBox(); const histEl = h('div');
  const drawHist = () => { clear(histEl); if (hist.length) histEl.append(panel(h('b', {}, 'History'), ...hist.map(x => h('div', { class: 'mono', style: { cursor: 'pointer', padding: '4px 0', display: 'flex', justifyContent: 'space-between', gap: '12px' }, title: 'Click to reuse the result', onclick: () => ins(x.res) }, h('span', { class: 'note' }, x.expr), h('span', {}, '= ' + x.res))), actions(button('Clear history', () => { hist.length = 0; drawHist(); }, 'sm')))); };
  const evalNow = (commit) => { err.textContent = ''; const s = inp.value.trim(); if (!s) { outEl.textContent = '0'; return; } try { const r = sciEval(s, { deg, ans }); const t = fmtResult(r); outEl.textContent = t; if (commit) { ans = r; hist.unshift({ expr: s, res: t }); if (hist.length > 30) hist.pop(); drawHist(); } } catch (e) { outEl.textContent = ''; if (commit || !/incomplete|Missing|Unexpected/.test(e.message)) err.textContent = commit ? e.message : ''; if (commit) err.textContent = e.message; } };
  const ins = (t) => { const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a; inp.setRangeText(t, a, b, 'end'); inp.focus(); evalNow(false); };
  inp.addEventListener('input', () => evalNow(false)); inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); evalNow(true); } });
  const degBtn = button('Deg', () => { deg = !deg; degBtn.textContent = deg ? 'Deg' : 'Rad'; evalNow(false); }, 'sm');
  const keys = [['sin', 'sin('], ['cos', 'cos('], ['tan', 'tan('], ['(', '('], [')', ')'], ['asin', 'asin('], ['acos', 'acos('], ['atan', 'atan('], ['π', 'pi'], ['e', 'e'], ['ln', 'ln('], ['log', 'log('], ['√', 'sqrt('], ['x²', '^2'], ['xʸ', '^'], ['7'], ['8'], ['9'], ['÷', '/'], ['n!', '!'], ['4'], ['5'], ['6'], ['×', '*'], ['mod', '%'], ['1'], ['2'], ['3'], ['−', '-'], ['Ans', 'ans'], ['0'], ['.'], ['⌫', null, 'back'], ['+', '+'], ['=', null, 'eq']];
  const pad2 = h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '6px', marginTop: '12px' } }, keys.map(([l, t, act]) => h('button', { type: 'button', class: 'btn' + (act === 'eq' ? ' primary' : ''), style: { width: '100%', flex: '1 1 auto' }, onclick: () => { if (act === 'back') { const a = inp.selectionStart, b = inp.selectionEnd; if (a !== b) inp.setRangeText('', a, b, 'end'); else if (a > 0) inp.setRangeText('', a - 1, a, 'end'); inp.focus(); evalNow(false); } else if (act === 'eq') evalNow(true); else ins(t ?? l); } }, l)));
  root.append(panel(row(h('div', { style: { flex: '1 1 260px' } }, inp), degBtn, button('AC', () => { inp.value = ''; outEl.textContent = '0'; err.textContent = ''; inp.focus(); }, 'sm')), outEl, err, pad2, note('Supports + − × ÷ ^ % (modulo), parentheses, n!, sin cos tan asin acos atan sinh cosh tanh, ln log log2 sqrt cbrt abs exp floor ceil round, pi, e and Ans. Press Enter or = to save to history.')), histEl);
  inp.value = '2*(3+4)^2/7 + sqrt(16)'; evalNow(false);
}
