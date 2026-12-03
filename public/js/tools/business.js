// Business tools: one shared document builder (invoice, receipt, quote, ...) plus marketing/finance calculators.
import { h, panel, row, cols, field, num, input, textarea, select, checkbox, button, actions, note, errorBox, clear, calc, fmt, download, toast, loadImage, canvas, canvasToBlob } from '../ui.js';
import { lib } from '../libs.js';

const N = (x, d = 0) => { const n = parseFloat(x); return isFinite(n) ? n : d; };
const r2 = (x) => Math.round(x * 100) / 100;

/* ---------------- document builder ---------------- */
// [code, symbol shown on screen, symbol written in the PDF (Helvetica cannot encode every glyph)]
let pdfUnicode = false;
const CURRENCIES = [['INR', '₹', 'Rs.'], ['USD', '$', '$'], ['EUR', '€', 'EUR '], ['GBP', '£', '£'], ['AUD', 'A$', 'A$'], ['CAD', 'C$', 'C$'], ['SGD', 'S$', 'S$'], ['AED', 'AED ', 'AED '], ['JPY', '¥', 'JPY '], ['CHF', 'CHF ', 'CHF ']];
const COL_LABEL = { date: 'Date', desc: 'Description', cat: 'Category', sku: 'SKU', qty: 'Qty', rate: 'Rate', tax: 'Tax %', disc: 'Disc %' };
const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

const DOCS = {
  'invoice-generator': { title: 'INVOICE', file: 'invoice', num: 'Invoice #', prefix: 'INV-', d1: 'Issue date', d2: 'Due date', d2days: 14, from: 'From', to: 'Bill to', cols: ['desc', 'qty', 'rate', 'tax', 'disc'], prices: true, paid: true, notes: 'Thank you for your business.', terms: 'Payment is due within 14 days of the invoice date.', extra: 'Reference / PO number' },
  'receipt-generator': { title: 'RECEIPT', file: 'receipt', num: 'Receipt #', prefix: 'RC-', d1: 'Date', from: 'From', to: 'Received from', cols: ['desc', 'qty', 'rate', 'tax'], prices: true, totalLabel: 'Total paid', extra: 'Payment method', extraValue: 'Cash', notes: 'Thank you. This receipt confirms payment in full.', stamp: 'PAID' },
  'quote-generator': { title: 'QUOTE', file: 'quote', num: 'Quote #', prefix: 'QT-', d1: 'Quote date', d2: 'Valid until', d2days: 30, from: 'From', to: 'Prepared for', cols: ['desc', 'qty', 'rate', 'tax', 'disc'], prices: true, notes: 'This quote is an estimate and subject to final scope.', terms: 'Prices valid until the date shown. 50% advance to start work.', extra: 'Project / reference' },
  'bill-generator': { title: 'BILL', file: 'bill', num: 'Bill #', prefix: 'BL-', d1: 'Bill date', d2: 'Due date', d2days: 7, from: 'From', to: 'Bill to', cols: ['desc', 'qty', 'rate', 'tax'], prices: true, notes: '', terms: '', extra: 'Reference' },
  'proforma-invoice': { title: 'PROFORMA INVOICE', file: 'proforma-invoice', num: 'Proforma #', prefix: 'PI-', d1: 'Date', d2: 'Valid until', d2days: 30, from: 'Seller', to: 'Buyer', cols: ['desc', 'sku', 'qty', 'rate', 'tax', 'disc'], prices: true, ship: true, notes: 'This is a proforma invoice for quotation and customs purposes only. It is not a demand for payment or a tax invoice.', terms: 'Terms of delivery and payment as agreed.', extra: 'Incoterms / country of origin' },
  'purchase-order': { title: 'PURCHASE ORDER', file: 'purchase-order', num: 'PO #', prefix: 'PO-', d1: 'Order date', d2: 'Delivery date', d2days: 14, from: 'Buyer', to: 'Vendor', cols: ['sku', 'desc', 'qty', 'rate', 'tax'], prices: true, shipTo: true, notes: 'Please confirm receipt of this order and the expected delivery date.', terms: 'Goods must match the specification above. Quote the PO number on all invoices.', extra: 'Payment terms' },
  'credit-note': { title: 'CREDIT NOTE', file: 'credit-note', num: 'Credit note #', prefix: 'CN-', d1: 'Date', from: 'From', to: 'Credit to', cols: ['desc', 'qty', 'rate', 'tax'], prices: true, totalLabel: 'Total credit', extra: 'Original invoice #', reason: true, notes: 'This credit will be applied against your account or refunded as agreed.' },
  'packing-slip': { title: 'PACKING SLIP', file: 'packing-slip', num: 'Order #', prefix: 'ORD-', d1: 'Ship date', from: 'Ship from', to: 'Ship to', cols: ['sku', 'desc', 'qty'], prices: false, extra: 'Carrier / tracking number', notes: 'Please check the contents on delivery and report any damage or shortage within 48 hours.' },
  'expense-report': { title: 'EXPENSE REPORT', file: 'expense-report', num: 'Report #', prefix: 'EXP-', d1: 'Report date', d2: 'Period end', d2days: 0, from: 'Employee', to: 'Submitted to', cols: ['date', 'desc', 'cat', 'rate'], lbl: { rate: 'Amount' }, prices: true, noQty: true, totalLabel: 'Total to reimburse', extra: 'Purpose of expenses', notes: 'Receipts attached.' },
  'invoice-hours': { title: 'INVOICE', file: 'invoice-hours', num: 'Invoice #', prefix: 'INV-', d1: 'Issue date', d2: 'Due date', d2days: 14, from: 'From', to: 'Bill to', cols: ['desc', 'qty', 'rate', 'tax'], lbl: { desc: 'Task / date', qty: 'Hours', rate: 'Rate / hr' }, prices: true, paid: true, hours: true, notes: 'Hours billed as per the timesheet above.', terms: 'Payment is due within 14 days of the invoice date.', extra: 'Project / reference' },
};
const SAMPLE_ITEMS = {
  default: [{ desc: 'Design consultation', qty: 2, rate: 3500, tax: 18, disc: 0 }, { desc: 'Brand identity package', qty: 1, rate: 24000, tax: 18, disc: 10 }],
  'receipt-generator': [{ desc: 'Monthly subscription', qty: 1, rate: 1999, tax: 18 }],
  'packing-slip': [{ sku: 'SKU-1001', desc: 'Ceramic mug, white', qty: 12 }, { sku: 'SKU-2040', desc: 'Gift box, medium', qty: 4 }],
  'expense-report': [{ date: today(), desc: 'Airport taxi', cat: 'Travel', rate: 1250 }, { date: today(), desc: 'Client lunch', cat: 'Meals', rate: 3200 }],
  'invoice-hours': [{ desc: 'Website development', qty: 12.5, rate: 1500, tax: 18 }, { desc: 'Code review', qty: 3, rate: 1500, tax: 18 }],
};

function documentTool(root, slug) {
  const D = DOCS[slug];
  const lbl = (k) => (D.lbl && D.lbl[k]) || COL_LABEL[k];
  const hasTax = D.cols.includes('tax'), hasDisc = D.cols.includes('disc');
  const items = (SAMPLE_ITEMS[slug] || SAMPLE_ITEMS.default).map(x => ({ date: '', desc: '', cat: '', sku: '', qty: 1, rate: 0, tax: 0, disc: 0, ...x }));
  let logo = null; // {url, bytes}
  const F = {};
  const mk = (key, label, ph, ta, val = '') => { F[key] = ta ? textarea({ rows: 3, placeholder: ph, value: val }) : input({ placeholder: ph, value: val }); F[key].addEventListener('input', () => refresh()); return field(label, F[key]); };
  const dateIn = (key, label, val) => { F[key] = input({ type: 'date', value: val }); F[key].addEventListener('input', () => refresh()); return field(label, F[key]); };
  F.cur = select(CURRENCIES.map(c => [c[0], `${c[0]} ${c[1].trim()}`]), 'INR'); F.cur.addEventListener('change', () => refresh());
  F.ship = num(0, { min: 0 }); F.ship.addEventListener('input', () => refresh());
  F.paid = num(0, { min: 0 }); F.paid.addEventListener('input', () => refresh());

  const meta = row(mk('num', D.num, '', false, D.prefix + '0001'), dateIn('d1', D.d1, today()), D.d2 ? dateIn('d2', D.d2, plusDays(D.d2days || 0)) : '', field('Currency', F.cur));
  const party = (p, title, ph) => panel(h('b', {}, title), mk(p + 'Name', 'Name / company', ph[0]), mk(p + 'Addr', 'Address', ph[1], true), mk(p + 'Contact', 'Email / phone', ph[2]), mk(p + 'Tax', 'Tax ID (GSTIN / VAT, optional)', ''));
  const fromP = party('from', D.from, ['Your Studio Pvt Ltd', '12 Park Street\nMumbai 400001', 'hello@example.com']);
  const toP = party('to', D.to, ['Customer name', '45 MG Road\nBengaluru 560001', 'customer@example.com']);
  F.fromName.value = 'Your Studio Pvt Ltd'; F.fromAddr.value = '12 Park Street\nMumbai 400001'; F.fromContact.value = 'hello@example.com';
  F.toName.value = 'Customer name'; F.toAddr.value = '45 MG Road\nBengaluru 560001'; F.toContact.value = 'customer@example.com';
  const extraFields = row(D.extra ? mk('extra', D.extra, '', false, D.extraValue || '') : '', D.reason ? mk('reason', 'Reason for credit', 'e.g. Returned goods', false, 'Returned goods') : '',
    (D.shipTo || D.ship) ? mk('shipTo', D.shipTo ? 'Deliver to (if different)' : 'Ship to (if different)', '', true) : '');

  /* logo */
  const logoIn = h('input', { type: 'file', accept: 'image/*' });
  const logoBtn = button('Remove logo', () => { logo = null; logoIn.value = ''; refresh(); });
  logoIn.addEventListener('change', async () => {
    const f = logoIn.files[0]; if (!f) return;
    try {
      const img = await loadImage(f); const sc = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = canvas(Math.round(img.naturalWidth * sc), Math.round(img.naturalHeight * sc)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const blob = await canvasToBlob(c, 'image/png'); logo = { url: c.toDataURL('image/png'), bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
      refresh();
    } catch (e) { toast(e.message); }
  });

  /* items table */
  const itemsBox = h('div', { class: 'table-wrap' });
  const amountCells = [];
  const dataCols = D.cols;
  const itemBody = () => {
    amountCells.length = 0;
    const head = h('tr', {}, dataCols.map(c => h('th', {}, lbl(c))), D.prices ? h('th', {}, 'Amount') : null, h('th', {}));
    const rows = items.map((it, i) => {
      const cells = dataCols.map(c => {
        const isNum = ['qty', 'rate', 'tax', 'disc'].includes(c);
        const el = isNum ? num(it[c], { min: 0, style: 'min-width:70px' }) : c === 'date' ? input({ type: 'date', value: it[c] }) : input({ value: it[c], style: c === 'desc' ? 'min-width:220px' : 'min-width:90px' });
        el.addEventListener('input', () => { it[c] = isNum ? N(el.value) : el.value; refresh(); });
        return h('td', {}, el);
      });
      const amt = h('td', { class: 'mono' }); amountCells.push(amt);
      return h('tr', {}, cells, D.prices ? amt : null, h('td', {}, button('✕', () => { items.splice(i, 1); drawItems(); refresh(); })));
    });
    return h('table', { class: 'kv' }, h('thead', {}, head), h('tbody', {}, rows));
  };
  const drawItems = () => clear(itemsBox).append(itemBody());
  const addBtn = button('+ Add line', () => { items.push({ date: '', desc: '', cat: '', sku: '', qty: 1, rate: 0, tax: items.length ? items[items.length - 1].tax : 0, disc: 0 }); drawItems(); refresh(); });

  /* hours helper */
  let hoursPanel = null;
  if (D.hours) {
    const ts = textarea({ rows: 5, placeholder: 'One entry per line: description, hours\nMon - API work, 6.5\nTue - Bug fixes, 4', value: '' });
    const rate = num(1500, { min: 0 }), tax = num(18, { min: 0 });
    hoursPanel = panel(h('b', {}, 'Paste a timesheet'), note('Lines like "Task name, 3.5" become line items at the hourly rate below. Existing lines are replaced.'), ts, row(field('Hourly rate', rate), field('Tax %', tax)),
      actions(button('Build line items from timesheet', () => {
        const parsed = ts.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = /^(.*?)[,;\t ]+(\d+(?:[.,:]\d+)?)\s*(?:h|hrs?|hours?)?$/i.exec(l); if (!m) return null; let hrs = m[2]; if (hrs.includes(':')) { const [a, b] = hrs.split(':'); hrs = +a + +b / 60; } else hrs = N(hrs.replace(',', '.')); return { desc: m[1].replace(/[,;\s-]+$/, ''), qty: r2(hrs), rate: N(rate.value), tax: N(tax.value), disc: 0, date: '', cat: '', sku: '' }; }).filter(Boolean);
        if (!parsed.length) { toast('No lines recognised. Use "description, hours".'); return; }
        items.splice(0, items.length, ...parsed); drawItems(); refresh();
      }, 'primary')));
  }

  /* notes */
  F.notes = textarea({ rows: 3, value: D.notes || '', placeholder: 'Notes shown on the document' }); F.terms = textarea({ rows: 3, value: D.terms || '', placeholder: 'Payment terms / conditions' });
  F.notes.addEventListener('input', () => refresh()); F.terms.addEventListener('input', () => refresh());

  /* calculations */
  const money = (n, pdf) => { const c = CURRENCIES.find(x => x[0] === F.cur.value) || CURRENCIES[0]; const loc = c[0] === 'INR' ? 'en-IN' : 'en-US'; return (n < 0 ? '-' : '') + (pdf && !pdfUnicode ? c[2] : c[1]) + Math.abs(n).toLocaleString(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  const compute = () => {
    let sub = 0, tax = 0;
    const lines = items.map(it => {
      const qty = D.noQty ? 1 : N(it.qty), gross = qty * N(it.rate), net = gross * (1 - Math.min(100, N(it.disc)) / 100), tx = net * N(it.tax) / 100;
      sub += net; tax += tx; return { ...it, qty, net, amount: net };
    });
    const ship = N(F.ship.value), total = sub + tax + ship, paid = D.paid ? N(F.paid.value) : 0;
    return { lines, sub, tax, ship, total, paid, due: total - paid };
  };

  /* preview */
  const paper = h('div', { style: { background: '#fff', color: '#111827', padding: '36px', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '13px', lineHeight: 1.45, maxWidth: '820px', margin: '0 auto', fontFamily: 'Helvetica, Arial, sans-serif', position: 'relative' } });
  const pre = (t) => h('div', { style: { whiteSpace: 'pre-line', color: '#4b5563' } }, t);
  const render = () => {
    const c = compute(); const g = '#6b7280'; const cellStyle = { padding: '7px 6px', borderBottom: '1px solid #e5e7eb', verticalAlign: 'top' };
    const num$ = ['qty', 'rate', 'tax', 'disc'];
    const metaLines = [[D.num, F.num.value], [D.d1, F.d1.value], D.d2 ? [D.d2, F.d2.value] : null, D.extra && F.extra.value ? [D.extra, F.extra.value] : null, D.reason && F.reason.value ? ['Reason', F.reason.value] : null].filter(Boolean);
    const party = (title, p) => h('div', {}, h('div', { style: { fontSize: '11px', letterSpacing: '.06em', color: g, textTransform: 'uppercase', marginBottom: '4px' } }, title), h('b', {}, F[p + 'Name'].value), pre(F[p + 'Addr'].value), pre(F[p + 'Contact'].value), F[p + 'Tax'].value ? pre('Tax ID: ' + F[p + 'Tax'].value) : '');
    const showAmt = D.prices;
    const trow = (k, v, bold, big) => h('tr', {}, h('td', { style: { padding: '4px 6px', color: bold ? '#111827' : g, fontWeight: bold ? 700 : 400, fontSize: big ? '15px' : '13px' } }, k), h('td', { style: { padding: '4px 6px', textAlign: 'right', fontWeight: bold ? 700 : 400, fontSize: big ? '15px' : '13px' } }, v));
    clear(paper).append(
      h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '20px', flexWrap: 'wrap' } },
        h('div', {}, logo ? h('img', { src: logo.url, style: { maxHeight: '56px', maxWidth: '180px', display: 'block', marginBottom: '8px' } }) : '', h('b', { style: { fontSize: '15px' } }, F.fromName.value), pre(F.fromAddr.value), pre(F.fromContact.value), F.fromTax.value ? pre('Tax ID: ' + F.fromTax.value) : ''),
        h('div', { style: { textAlign: 'right' } }, h('div', { style: { fontSize: '26px', fontWeight: 800, letterSpacing: '.04em' } }, D.title), ...metaLines.map(([k, v]) => h('div', {}, h('span', { style: { color: g } }, k + ': '), v)))),
      h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', margin: '26px 0 20px' } }, party(D.to, 'to'), (D.shipTo || D.ship) && F.shipTo.value ? h('div', {}, h('div', { style: { fontSize: '11px', letterSpacing: '.06em', color: g, textTransform: 'uppercase', marginBottom: '4px' } }, D.shipTo ? 'Deliver to' : 'Ship to'), pre(F.shipTo.value)) : ''),
      h('table', { style: { width: '100%', borderCollapse: 'collapse' } },
        h('thead', {}, h('tr', { style: { background: '#f3f4f6' } }, dataCols.map(k => h('th', { style: { ...cellStyle, textAlign: num$.includes(k) ? 'right' : 'left', borderBottom: '1px solid #d1d5db', fontSize: '11px', textTransform: 'uppercase', color: g } }, lbl(k))), showAmt ? h('th', { style: { ...cellStyle, textAlign: 'right', borderBottom: '1px solid #d1d5db', fontSize: '11px', textTransform: 'uppercase', color: g } }, 'Amount') : null)),
        h('tbody', {}, c.lines.map(l => h('tr', {}, dataCols.map(k => h('td', { style: { ...cellStyle, textAlign: num$.includes(k) ? 'right' : 'left', whiteSpace: k === 'desc' ? 'pre-line' : 'normal' } }, k === 'rate' ? (D.prices ? money(N(l.rate)) : '') : k === 'tax' || k === 'disc' ? N(l[k]) + '%' : k === 'qty' ? fmt(N(l.qty), 3) : l[k] || '')), showAmt ? h('td', { style: { ...cellStyle, textAlign: 'right' } }, money(l.amount)) : null)))),
      showAmt ? h('table', { style: { marginLeft: 'auto', marginTop: '14px', minWidth: '260px', borderCollapse: 'collapse' } }, h('tbody', {},
        (hasTax || c.ship) ? trow('Subtotal', money(c.sub)) : null, hasTax ? trow('Tax', money(c.tax)) : null, c.ship ? trow('Shipping / other', money(c.ship)) : null,
        trow(D.totalLabel || (D.paid ? 'Total' : 'Total'), money(c.total), true, true), D.paid && c.paid ? trow('Paid', money(-c.paid)) : null, D.paid && c.paid ? trow('Balance due', money(c.due), true) : null)) : h('div', { style: { marginTop: '14px', textAlign: 'right', fontWeight: 700 } }, `Total items: ${fmt(c.lines.reduce((a, l) => a + N(l.qty), 0), 3)}`),
      F.notes.value ? h('div', { style: { marginTop: '24px' } }, h('div', { style: { fontSize: '11px', letterSpacing: '.06em', color: g, textTransform: 'uppercase' } }, 'Notes'), pre(F.notes.value)) : '',
      F.terms.value ? h('div', { style: { marginTop: '14px' } }, h('div', { style: { fontSize: '11px', letterSpacing: '.06em', color: g, textTransform: 'uppercase' } }, 'Terms'), pre(F.terms.value)) : '',
      D.stamp ? h('div', { style: { position: 'absolute', right: '40px', top: '120px', border: '3px solid #16a34a', color: '#16a34a', padding: '2px 14px', fontSize: '24px', fontWeight: 800, transform: 'rotate(-10deg)', borderRadius: '4px', opacity: 0.6 } }, D.stamp) : '');
    amountCells.forEach((cell, i) => { if (c.lines[i]) cell.textContent = money(c.lines[i].amount); });
    return c;
  };
  const refresh = () => { try { render(); } catch (e) { console.warn(e); } };

  /* PDF */
  const makePdf = async () => {
    const { PDFDocument, StandardFonts, rgb } = await lib.pdfLib();
    const doc = await PDFDocument.create();
    let font, bold, unicode = false;
    try { // Noto Sans has ₹ € and most scripts; fall back to Helvetica if it can't load.
      doc.registerFontkit(await lib.pdfFontkit());
      const [r, b] = await Promise.all(['/fonts/NotoSans-Regular.ttf', '/fonts/NotoSans-Bold.ttf'].map(u => fetch(u).then(x => { if (!x.ok) throw new Error('font'); return x.arrayBuffer(); })));
      font = await doc.embedFont(r, { subset: true }); bold = await doc.embedFont(b, { subset: true }); unicode = true;
    } catch { font = await doc.embedFont(StandardFonts.Helvetica); bold = await doc.embedFont(StandardFonts.HelveticaBold); }
    pdfUnicode = unicode;
    const ok = new Set(font.getCharacterSet());
    const clean = (s) => [...String(s ?? '').replace(/₹/g, unicode ? '₹' : 'Rs.').replace(/\t/g, ' ').replace(/\u00a0/g, ' ').replace(/[–—]/g, m => unicode ? m : '-')].map(ch => ch === '\n' || ok.has(ch.codePointAt(0)) ? ch : '?').join('');
    const wrap = (text, f, size, maxW) => {
      const lines = [];
      for (const para of clean(text).split(/\r?\n/)) {
        let line = '';
        for (let word of para.split(' ')) {
          while (f.widthOfTextAtSize(word, size) > maxW) { let k = word.length; while (k > 1 && f.widthOfTextAtSize(word.slice(0, k), size) > maxW) k--; if (line) { lines.push(line); line = ''; } lines.push(word.slice(0, k)); word = word.slice(k); }
          const t = line ? line + ' ' + word : word;
          if (f.widthOfTextAtSize(t, size) <= maxW) line = t; else { lines.push(line); line = word; }
        }
        lines.push(line);
      }
      return lines;
    };
    const A4 = [595.28, 841.89], M = 40, W = A4[0] - 2 * M, ink = rgb(0.07, 0.09, 0.15), grey = rgb(0.42, 0.45, 0.5);
    let page = doc.addPage(A4), y = A4[1] - M;
    const text = (s, x, yy, size = 10, f = font, col = ink, align = 'left') => { s = clean(s); const w = f.widthOfTextAtSize(s, size); page.drawText(s, { x: align === 'right' ? x - w : x, y: yy, size, font: f, color: col }); };
    const c = compute();
    // logo
    let leftY = y, rightY = y;
    if (logo) { const img = await doc.embedPng(logo.bytes); const sc = Math.min(160 / logo.w, 56 / logo.h, 1) * (logo.w > 160 ? 1 : 1); const dw = logo.w * Math.min(160 / logo.w, 56 / logo.h), dh = logo.h * Math.min(160 / logo.w, 56 / logo.h); page.drawImage(img, { x: M, y: leftY - dh, width: dw, height: dh }); leftY -= dh + 8; }
    text(F.fromName.value, M, leftY - 12, 13, bold); leftY -= 28;
    for (const l of [...wrap(F.fromAddr.value, font, 9, 260), ...wrap(F.fromContact.value, font, 9, 260), ...(F.fromTax.value ? wrap('Tax ID: ' + F.fromTax.value, font, 9, 260) : [])].filter((x, i, a) => x || i < a.length - 1)) { if (l) text(l, M, leftY, 9, font, grey); leftY -= 12; }
    text(D.title, A4[0] - M, rightY - 22, 22, bold, ink, 'right'); rightY -= 42;
    const metaLines = [[D.num, F.num.value], [D.d1, F.d1.value], D.d2 ? [D.d2, F.d2.value] : null, D.extra && F.extra.value ? [D.extra, F.extra.value] : null, D.reason && F.reason.value ? ['Reason', F.reason.value] : null].filter(Boolean);
    for (const [k, v] of metaLines) { const vs = clean(v); text(vs, A4[0] - M, rightY, 9.5, bold, ink, 'right'); text(clean(k) + ':', A4[0] - M - bold.widthOfTextAtSize(vs, 9.5) - 6, rightY, 9.5, font, grey, 'right'); rightY -= 13; }
    y = Math.min(leftY, rightY) - 16;
    // parties
    const block = (title, p, x, extraText) => {
      let yy = y; text(title.toUpperCase(), x, yy, 8, bold, grey); yy -= 13;
      if (p) { text(F[p + 'Name'].value, x, yy, 11, bold); yy -= 14; for (const l of [...wrap(F[p + 'Addr'].value, font, 9, 240), ...wrap(F[p + 'Contact'].value, font, 9, 240), ...(F[p + 'Tax'].value ? wrap('Tax ID: ' + F[p + 'Tax'].value, font, 9, 240) : [])]) { if (l) text(l, x, yy, 9, font, grey); yy -= 12; } }
      else for (const l of wrap(extraText, font, 9, 240)) { text(l, x, yy, 9, font, grey); yy -= 12; }
      return yy;
    };
    let y1 = block(D.to, 'to', M), y2 = y1;
    if ((D.shipTo || D.ship) && F.shipTo.value) y2 = block(D.shipTo ? 'Deliver to' : 'Ship to', null, 310, F.shipTo.value);
    y = Math.min(y1, y2) - 14;
    // table
    const widths = { date: 62, cat: 76, sku: 66, qty: 44, rate: 66, tax: 40, disc: 42 };
    const amtW = D.prices ? 78 : 0;
    const fixed = dataCols.filter(k => k !== 'desc').reduce((a, k) => a + widths[k], 0) + amtW, descW = W - fixed - 6 * dataCols.length;
    const colW = (k) => k === 'desc' ? descW : widths[k];
    const xs = []; let cx = M; for (const k of dataCols) { xs.push(cx); cx += colW(k) + 6; }
    const numeric = new Set(['qty', 'rate', 'tax', 'disc']);
    const header = () => {
      page.drawRectangle({ x: M, y: y - 5, width: W, height: 18, color: rgb(0.95, 0.96, 0.97) });
      dataCols.forEach((k, i) => numeric.has(k) ? text(lbl(k), xs[i] + colW(k), y, 8, bold, grey, 'right') : text(lbl(k), xs[i], y, 8, bold, grey));
      if (D.prices) text('Amount', A4[0] - M, y, 8, bold, grey, 'right');
      y -= 20;
    };
    header();
    for (const l of c.lines) {
      const cellLines = dataCols.map(k => numeric.has(k) ? [k === 'rate' ? money(N(l.rate), true) : k === 'qty' ? String(+N(l.qty).toFixed(3)) : N(l[k]) + '%'] : wrap(l[k] || '', font, 9, colW(k)));
      const n = Math.max(1, ...cellLines.map(a => a.length)), hgt = n * 12 + 6;
      if (y - hgt < 70) { page = doc.addPage(A4); y = A4[1] - M; header(); }
      dataCols.forEach((k, i) => cellLines[i].forEach((s, j) => numeric.has(k) ? text(s, xs[i] + colW(k), y - j * 12, 9, font, ink, 'right') : text(s, xs[i], y - j * 12, 9)));
      if (D.prices) text(money(l.amount, true), A4[0] - M, y, 9, font, ink, 'right');
      page.drawLine({ start: { x: M, y: y - hgt + 8 }, end: { x: M + W, y: y - hgt + 8 }, thickness: 0.5, color: rgb(0.9, 0.91, 0.93) });
      y -= hgt;
    }
    // totals
    y -= 6;
    const tr = (k, v, b, sz = 10) => { if (y < 70) { page = doc.addPage(A4); y = A4[1] - M; } text(k, 360, y, sz, b ? bold : font, b ? ink : grey); text(v, A4[0] - M, y, sz, b ? bold : font, ink, 'right'); y -= sz + 6; };
    if (D.prices) {
      if (hasTax || c.ship) tr('Subtotal', money(c.sub, true)); if (hasTax) tr('Tax', money(c.tax, true)); if (c.ship) tr('Shipping / other', money(c.ship, true));
      page.drawLine({ start: { x: 360, y: y + 8 }, end: { x: M + W, y: y + 8 }, thickness: 0.8, color: ink });
      tr(D.totalLabel || 'Total', money(c.total, true), true, 12);
      if (D.paid && c.paid) { tr('Paid', money(-c.paid, true)); tr('Balance due', money(c.due, true), true, 11); }
    } else tr('Total items', String(+c.lines.reduce((a, l) => a + N(l.qty), 0).toFixed(3)), true, 11);
    // notes
    y -= 10;
    for (const [t, v] of [['Notes', F.notes.value], ['Terms', F.terms.value]]) {
      if (!v.trim()) continue;
      const ls = wrap(v, font, 9, W); if (y - 16 - ls.length * 12 < 50) { page = doc.addPage(A4); y = A4[1] - M; }
      text(t.toUpperCase(), M, y, 8, bold, grey); y -= 13; for (const l of ls) { text(l, M, y, 9, font, ink); y -= 12; } y -= 8;
    }
    if (D.stamp) { const pg = doc.getPage(0); pg.drawText(D.stamp, { x: A4[0] - 170, y: A4[1] - 190, size: 26, font: bold, color: rgb(0.09, 0.64, 0.29), rotate: { type: 'degrees', value: 10 }, opacity: 0.7 }); }
    const pages = doc.getPages();
    pages.forEach((p, i) => { if (pages.length > 1) { const s = `Page ${i + 1} of ${pages.length}`; p.drawText(s, { x: A4[0] / 2 - font.widthOfTextAtSize(s, 8) / 2, y: 24, size: 8, font, color: grey }); } });
    return new Blob([await doc.save()], { type: 'application/pdf' });
  };

  const err = errorBox();
  const pdfBtn = button('Download PDF', async () => {
    err.textContent = ''; pdfBtn.disabled = true; const lab = pdfBtn.textContent; pdfBtn.textContent = 'Building PDF…';
    try { download(await makePdf(), `${D.file}-${(F.num.value || 'draft').replace(/[^\w.-]+/g, '_')}.pdf`, 'application/pdf'); }
    catch (e) { console.warn(e); err.textContent = 'Could not build the PDF: ' + (e.message || e); }
    finally { pdfBtn.disabled = false; pdfBtn.textContent = lab; }
  }, 'primary');
  const printBtn = button('Print', () => {
    const w = window.open('', '_blank');
    if (!w) { toast('Allow pop-ups to print, or use Download PDF'); return; }
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${D.title}</title><style>@page{margin:12mm}body{margin:0;font-family:Helvetica,Arial,sans-serif}</style></head><body>${paper.outerHTML}</body></html>`);
    w.document.close(); w.focus(); setTimeout(() => { w.print(); }, 250);
  });

  root.append(
    panel(meta, h('div', { style: { marginTop: '12px' } }, extraFields), h('div', { class: 'row', style: { marginTop: '12px', alignItems: 'flex-end' } }, field('Logo (optional)', logoIn), logoBtn)),
    cols(fromP, toP), hoursPanel || '',
    panel(h('b', {}, 'Line items'), itemsBox, h('div', { style: { margin: '10px 0' } }, addBtn),
      D.prices ? row(field('Shipping / other charges', F.ship), D.paid ? field('Amount already paid', F.paid) : '') : ''),
    panel(cols(field('Notes', F.notes), field('Terms', F.terms))),
    err, actions(pdfBtn, printBtn), paper,
    note('Everything is generated in your browser; nothing is uploaded.'));
  drawItems(); refresh();
}

/* ---------------- calculators ---------------- */
const pct = (x) => fmt(x, 2) + '%';
const posNum = (v, ...ids) => { for (const id of ids) if (!(v[id] >= 0)) throw new Error('Enter valid numbers'); };

const tools = {
  'profit-margin'(root) {
    calc(root, { fields: [{ id: 'cost', label: 'Cost', value: 600 }, { id: 'price', label: 'Selling price', value: 1000 }], compute(v) {
      posNum(v, 'cost', 'price'); const profit = v.price - v.cost;
      return [['Profit', fmt(profit)], ['Gross margin', v.price ? pct(profit / v.price * 100) : '-'], ['Markup', v.cost ? pct(profit / v.cost * 100) : '-'], ['Cost as % of price', v.price ? pct(v.cost / v.price * 100) : '-']];
    } });
  },
  'markup-calculator'(root) {
    calc(root, { fields: [{ id: 'cost', label: 'Cost', value: 600 }, { id: 'mk', label: 'Markup %', value: 60 }], compute(v) {
      posNum(v, 'cost'); if (!isFinite(v.mk)) throw new Error('Enter a markup percentage'); const price = v.cost * (1 + v.mk / 100), profit = price - v.cost;
      return [['Selling price', fmt(price)], ['Profit', fmt(profit)], ['Margin', price ? pct(profit / price * 100) : '-']];
    } });
  },
  'break-even-calculator'(root) {
    calc(root, { fields: [{ id: 'fixed', label: 'Fixed costs (per period)', value: 50000 }, { id: 'price', label: 'Price per unit', value: 500 }, { id: 'vc', label: 'Variable cost per unit', value: 300 }, { id: 'target', label: 'Target profit (optional)', value: 0 }], compute(v) {
      posNum(v, 'fixed', 'price', 'vc'); const cm = v.price - v.vc;
      if (cm <= 0) throw new Error('Price per unit must be higher than variable cost per unit, otherwise you never break even.');
      const units = v.fixed / cm, tu = (v.fixed + (v.target || 0)) / cm;
      const out = [['Contribution per unit', fmt(cm)], ['Contribution margin', pct(cm / v.price * 100)], ['Break-even units', fmt(Math.ceil(units), 0)], ['Break-even revenue', fmt(Math.ceil(units) * v.price)]];
      if (v.target > 0) out.push(['Units for target profit', fmt(Math.ceil(tu), 0)], ['Revenue for target profit', fmt(Math.ceil(tu) * v.price)]);
      return out;
    } });
  },
  'revenue-calculator'(root) {
    calc(root, { fields: [{ id: 'units', label: 'Units sold per month', value: 200 }, { id: 'price', label: 'Price per unit', value: 1500 }, { id: 'g', label: 'Monthly growth %', value: 5 }, { id: 'm', label: 'Months to project', value: 12, min: 1, max: 120 }], compute(v) {
      posNum(v, 'units', 'price'); if (!(v.m >= 1)) throw new Error('Months must be at least 1');
      const r0 = v.units * v.price, g = (v.g || 0) / 100, m = Math.round(v.m);
      const last = r0 * (1 + g) ** (m - 1), total = g === 0 ? r0 * m : r0 * ((1 + g) ** m - 1) / g;
      return [['Revenue this month', fmt(r0)], ['Annual run-rate now', fmt(r0 * 12)], [`Monthly revenue in month ${m}`, fmt(last)], [`Total over ${m} months`, fmt(total)], [`Growth vs now (month ${m})`, pct(r0 ? (last / r0 - 1) * 100 : 0)]];
    } });
  },
  'commission-calculator'(root) {
    calc(root, { fields: [{ id: 'sales', label: 'Sales amount', value: 250000 }, { id: 'rate', label: 'Commission rate %', value: 5 }, { id: 'base', label: 'Base salary (optional)', value: 20000 }, { id: 'bonus', label: 'Bonus above target % (optional)', value: 0 }, { id: 'target', label: 'Sales target (optional)', value: 0 }], compute(v) {
      posNum(v, 'sales'); const base = v.base || 0, rate = (v.rate || 0) / 100;
      let comm = v.sales * rate, extra = 0;
      if (v.target > 0 && v.bonus > 0 && v.sales > v.target) extra = (v.sales - v.target) * (v.bonus / 100);
      return [['Commission', fmt(comm)], ...(extra ? [['Bonus above target', fmt(extra)]] : []), ['Base salary', fmt(base)], ['Total earnings', fmt(base + comm + extra)]];
    } });
  },
  'roas-calculator'(root) {
    calc(root, { fields: [{ id: 'rev', label: 'Revenue from ads', value: 150000 }, { id: 'spend', label: 'Ad spend', value: 30000 }, { id: 'margin', label: 'Profit margin % (optional)', value: 40 }], compute(v) {
      posNum(v, 'rev'); if (!(v.spend > 0)) throw new Error('Ad spend must be greater than 0');
      const roas = v.rev / v.spend, out = [['ROAS', fmt(roas) + 'x'], ['Return as %', pct(roas * 100)], ['Revenue minus ad spend', fmt(v.rev - v.spend)]];
      if (v.margin > 0) { out.push(['Break-even ROAS', fmt(100 / v.margin) + 'x'], ['Profit after ad spend', fmt(v.rev * v.margin / 100 - v.spend)]); }
      return out;
    } });
  },
  'conversion-rate'(root) {
    calc(root, { fields: [{ id: 'vis', label: 'Visitors', value: 12000 }, { id: 'conv', label: 'Conversions', value: 300 }, { id: 'val', label: 'Value per conversion (optional)', value: 0 }], compute(v) {
      posNum(v, 'conv'); if (!(v.vis > 0)) throw new Error('Visitors must be greater than 0'); if (v.conv > v.vis) throw new Error('Conversions cannot exceed visitors');
      const out = [['Conversion rate', pct(v.conv / v.vis * 100)], ['Visitors per conversion', fmt(v.vis / v.conv || 0, 1)]];
      if (v.val > 0) out.push(['Revenue', fmt(v.conv * v.val)], ['Revenue per visitor', fmt(v.conv * v.val / v.vis)]);
      return out;
    } });
  },
  'ctr-calculator'(root) {
    calc(root, { fields: [{ id: 'imp', label: 'Impressions', value: 50000 }, { id: 'clk', label: 'Clicks', value: 900 }], compute(v) {
      posNum(v, 'clk'); if (!(v.imp > 0)) throw new Error('Impressions must be greater than 0'); if (v.clk > v.imp) throw new Error('Clicks cannot exceed impressions');
      return [['CTR', pct(v.clk / v.imp * 100)], ['Impressions per click', fmt(v.imp / v.clk || 0, 1)], ['Clicks per 1,000 impressions', fmt(v.clk / v.imp * 1000, 1)]];
    } });
  },
  'cpm-calculator'(root) {
    calc(root, { fields: [{ id: 'cost', label: 'Ad cost', value: 25000 }, { id: 'imp', label: 'Impressions', value: 400000 }, { id: 'cpm', label: 'Or target CPM (optional)', value: 0 }], compute(v) {
      posNum(v, 'cost'); if (!(v.imp > 0)) throw new Error('Impressions must be greater than 0');
      const out = [['CPM', fmt(v.cost / v.imp * 1000)], ['Cost per impression', fmt(v.cost / v.imp, 4)]];
      if (v.cpm > 0) out.push([`Impressions for this cost at CPM ${fmt(v.cpm)}`, fmt(v.cost / v.cpm * 1000, 0)], [`Cost for ${fmt(v.imp, 0)} impressions at CPM ${fmt(v.cpm)}`, fmt(v.cpm * v.imp / 1000)]);
      return out;
    } });
  },
  'cpc-calculator'(root) {
    calc(root, { fields: [{ id: 'cost', label: 'Ad cost', value: 25000 }, { id: 'clk', label: 'Clicks', value: 1800 }, { id: 'cpc', label: 'Or target CPC (optional)', value: 0 }], compute(v) {
      posNum(v, 'cost'); if (!(v.clk > 0)) throw new Error('Clicks must be greater than 0');
      const out = [['CPC', fmt(v.cost / v.clk)], ['Clicks per 1,000 spent', fmt(v.clk / v.cost * 1000, 1)]];
      if (v.cpc > 0) out.push([`Clicks this budget buys at CPC ${fmt(v.cpc)}`, fmt(v.cost / v.cpc, 0)]);
      return out;
    } });
  },
};
for (const slug of Object.keys(DOCS)) tools[slug] = (root) => documentTool(root, slug);
export default tools;
