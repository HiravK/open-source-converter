import { CATEGORIES, TOOLS } from './catalog.js';
import { h, clear } from './ui.js';

const app = document.getElementById('app');
const sidebar = document.getElementById('sidebar');
const searchInput = document.getElementById('search');
const results = document.getElementById('search-results');
const tools = TOOLS.map(([slug, cat, name, desc]) => ({ slug, cat, name, desc }));
const bySlug = Object.fromEntries(tools.map(t => [t.slug, t]));
const catName = Object.fromEntries(CATEGORIES.map(c => [c.id, c.name]));
const POPULAR = ['pdf-merge', 'excel-viewer', 'image-compress', 'pdf-compress', 'image-convert', 'json-formatter', 'qr-generator', 'word-counter', 'image-resize', 'pdf-split', 'password-generator', 'remove-background', 'video-compress', 'excel-vlookup', 'excel-merge-files', 'unit-converter', 'csv-to-json'];

/* ---------- storage (best effort) ---------- */
const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const recents = () => store.get('recent', []).filter(s => bySlug[s]);
const pushRecent = (slug) => store.set('recent', [slug, ...recents().filter(s => s !== slug)].slice(0, 8));

/* ---------- search ---------- */
const SYN = { shrink: 'compress', smaller: 'compress', reduce: 'compress', join: 'merge', combine: 'merge', cut: 'trim', convert: 'converter', jpeg: 'jpg', photo: 'image', picture: 'image', pic: 'image', img: 'image', mp3: 'audio', mp4: 'video', movie: 'video', sound: 'audio', music: 'audio', pwd: 'password', encode: 'encoder', decode: 'decoder', count: 'counter', words: 'word', resize: 'resize', scale: 'resize', bg: 'background', erase: 'remove', delete: 'remove', unlock: 'unlock', lock: 'protect', sign: 'sign', signature: 'sign', barcode: 'barcode', qrcode: 'qr', timer: 'timer', calc: 'calculator', money: 'interest', tax: 'vat', gst: 'vat', xlsx: 'excel', xls: 'excel', spreadsheet: 'excel', sheet: 'excel', workbook: 'excel', lookup: 'vlookup', xlookup: 'vlookup', join: 'merge', pivot: 'pivot' };
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim();
const index = tools.map(t => ({ t, hay: norm(`${t.name} ${t.slug.replaceAll('-', ' ')} ${t.desc} ${catName[t.cat]}`), name: norm(t.name) }));
function search(q) {
  const words = norm(q).split(/\s+/).filter(Boolean).map(w => SYN[w] ? [w, SYN[w]] : [w]);
  if (!words.length) return [];
  const scored = [];
  for (const { t, hay, name } of index) {
    let score = 0, ok = true;
    for (const alts of words) {
      let best = 0;
      for (const w of alts) {
        if (name.startsWith(w)) best = Math.max(best, 12);
        else if (new RegExp('\\b' + w).test(name)) best = Math.max(best, 9);
        else if (name.includes(w)) best = Math.max(best, 6);
        else if (new RegExp('\\b' + w).test(hay)) best = Math.max(best, 4);
        else if (hay.includes(w)) best = Math.max(best, 2);
        else if (w.length > 3 && fuzzy(w, name)) best = Math.max(best, 1);
      }
      if (!best) { ok = false; break; }
      score += best;
    }
    if (ok) scored.push([score + (POPULAR.includes(t.slug) ? 1 : 0) - name.length / 100, t]);
  }
  return scored.sort((a, b) => b[0] - a[0]).map(x => x[1]);
}
function fuzzy(w, s) { // subsequence with at most 1 typo-ish skip
  let i = 0; for (const c of s) if (c === w[i]) i++; return i >= w.length - 1;
}
let active = -1, shown = [];
function renderResults() {
  const q = searchInput.value.trim();
  shown = q ? search(q).slice(0, 10) : recents().map(s => bySlug[s]).concat(POPULAR.map(s => bySlug[s])).filter((t, i, a) => a.indexOf(t) === i).slice(0, 8);
  clear(results);
  if (!q) results.append(h('div', { class: 'note', style: { padding: '4px 10px' } }, recents().length ? 'Recent & popular' : 'Popular'));
  if (!shown.length) results.append(h('div', { class: 'note', style: { padding: '8px 10px' } }, 'No tools match “' + q + '”'));
  shown.forEach((t, i) => results.append(h('a', { href: '/' + t.slug, 'data-link': '', class: i === active ? 'active' : '' }, h('span', {}, t.name), h('small', {}, catName[t.cat] + ' · ' + t.desc))));
  results.hidden = false;
}
searchInput.addEventListener('input', () => { active = 0; renderResults(); });
searchInput.addEventListener('focus', () => { active = -1; renderResults(); });
searchInput.addEventListener('blur', () => setTimeout(() => results.hidden = true, 150));
searchInput.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { active = Math.min(shown.length - 1, active + 1); renderResults(); e.preventDefault(); }
  else if (e.key === 'ArrowUp') { active = Math.max(0, active - 1); renderResults(); e.preventDefault(); }
  else if (e.key === 'Enter') { const t = shown[Math.max(0, active)]; if (t) { go('/' + t.slug); searchInput.value = ''; searchInput.blur(); } }
  else if (e.key === 'Escape') searchInput.blur();
});
document.addEventListener('keydown', (e) => {
  if ((e.key === '/' || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !document.activeElement.isContentEditable) { e.preventDefault(); searchInput.focus(); }
});

/* ---------- theme ---------- */
document.getElementById('theme').addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'light' : 'dark';
  try { localStorage.setItem('theme', dark ? 'light' : 'dark'); } catch {}
});

/* ---------- views ---------- */
const card = (t) => h('a', { class: 'card', href: '/' + t.slug, 'data-link': '' }, h('b', {}, t.name), h('span', {}, t.desc));
function renderSidebar(current) {
  clear(sidebar).append(h('h4', {}, 'Categories'),
    h('a', { href: '/', 'data-link': '', class: current === 'home' ? 'active' : '' }, h('span', {}, 'All tools'), h('span', {}, tools.length)),
    ...CATEGORIES.map(c => h('a', { href: '/c/' + c.id, 'data-link': '', class: current === c.id ? 'active' : '' }, h('span', {}, c.name), h('span', {}, tools.filter(t => t.cat === c.id).length))));
}
function home() {
  document.title = 'Convert — ' + tools.length + ' browser tools';
  renderSidebar('home');
  const rec = recents().map(s => bySlug[s]);
  const filter = h('input', { type: 'search', placeholder: 'Filter ' + tools.length + ' tools…', style: { maxWidth: '340px' } });
  const list = h('div');
  const draw = () => {
    const q = filter.value.trim();
    clear(list);
    if (q) { const r = search(q); list.append(r.length ? h('div', { class: 'grid' }, r.map(card)) : h('p', { class: 'note' }, 'Nothing found.')); return; }
    for (const c of CATEGORIES) {
      const ts = tools.filter(t => t.cat === c.id);
      list.append(h('div', { class: 'section-title' }, h('h2', {}, c.name), h('a', { href: '/c/' + c.id, 'data-link': '' }, 'All ' + ts.length + ' →')),
        h('div', { class: 'grid' }, ts.slice(0, 8).map(card)));
    }
  };
  filter.addEventListener('input', draw);
  clear(app).append(
    h('div', { class: 'hero' }, h('h1', {}, 'Small tools, done in your browser'), h('p', {}, `${tools.length} tools for PDFs, images, audio, video, text, data and code. Files never leave your device.`)),
    filter,
    h('div', {}, h('div', { class: 'section-title' }, h('h2', {}, rec.length ? 'Recently used' : 'Popular')), h('div', { class: 'grid' }, (rec.length ? rec : POPULAR.slice(0, 8).map(s => bySlug[s])).map(card))),
    list);
  draw();
}
function category(id) {
  const c = CATEGORIES.find(c => c.id === id); if (!c) return notFound();
  document.title = c.name + ' tools — Convert';
  renderSidebar(id);
  const ts = tools.filter(t => t.cat === id);
  const filter = h('input', { type: 'search', placeholder: `Filter ${ts.length} ${c.name.toLowerCase()} tools…`, style: { maxWidth: '340px', marginBottom: '16px' } });
  const grid = h('div', { class: 'grid' });
  const draw = () => { const q = norm(filter.value); clear(grid).append(...(q ? ts.filter(t => norm(t.name + ' ' + t.desc).includes(q)) : ts).map(card)); };
  filter.addEventListener('input', draw);
  clear(app).append(h('div', { class: 'tool-head' }, h('h1', {}, c.name), h('p', {}, ts.length + ' tools')), filter, grid);
  draw();
}
function related(t) {
  const words = new Set(norm(t.name).split(' ').filter(w => w.length > 2 && !['tool', 'maker', 'generator', 'calculator', 'converter'].includes(w)));
  return tools.filter(x => x !== t).map(x => {
    let s = x.cat === t.cat ? 1 : 0; for (const w of words) if (norm(x.name + ' ' + x.slug).includes(w)) s += 3; return [s, x];
  }).filter(a => a[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 6).map(a => a[1]);
}
const modCache = {};
async function tool(slug) {
  const t = bySlug[slug]; if (!t) return notFound();
  document.title = t.name + ' — Convert';
  renderSidebar(t.cat); pushRecent(slug);
  const root = h('div', { class: 'tool' });
  clear(app).append(
    h('div', { class: 'crumbs' }, h('a', { href: '/', 'data-link': '' }, 'Tools'), ' / ', h('a', { href: '/c/' + t.cat, 'data-link': '' }, catName[t.cat])),
    h('div', { class: 'tool-head' }, h('h1', {}, t.name), h('p', {}, t.desc)),
    root,
    h('div', { class: 'section-title', style: { marginTop: '48px' } }, h('h2', {}, 'Related tools')),
    h('div', { class: 'grid' }, related(t).map(card)));
  root.append(h('p', { class: 'note' }, 'Loading…'));
  try {
    const mod = await (modCache[t.cat] ||= import('/js/tools/' + t.cat + '.js'));
    const impl = mod.default[slug];
    if (location.pathname !== '/' + slug) return; // navigated away meanwhile
    clear(root);
    if (!impl) throw new Error('This tool is not available yet.');
    await (typeof impl === 'function' ? impl(root, t) : impl.render(root, t));
  } catch (e) { console.error(e); clear(root).append(h('p', { class: 'error' }, e.message || String(e))); }
}
function notFound() {
  renderSidebar('');
  clear(app).append(h('div', { class: 'tool-head' }, h('h1', {}, 'Not found'), h('p', {}, 'That page does not exist. Try the search above.')));
}

/* ---------- router ---------- */
function route() {
  for (const fn of window.__toolCleanup.splice(0)) { try { fn(); } catch {} }
  const p = location.pathname.replace(/\/+$/, '') || '/';
  window.scrollTo(0, 0);
  if (p === '/') return home();
  const m = p.match(/^\/c\/([\w-]+)$/); if (m) return category(m[1]);
  const legacy = p.match(/^\/tools\/([\w-]+)$/); if (legacy && bySlug[legacy[1]]) { history.replaceState(null, '', '/' + legacy[1]); return tool(legacy[1]); }
  const s = p.slice(1); if (bySlug[s]) return tool(s);
  notFound();
}
function go(href) { history.pushState(null, '', href); route(); }
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target) return;
  e.preventDefault(); go(a.getAttribute('href')); searchInput.value = ''; results.hidden = true;
});
window.addEventListener('popstate', route);
// Warm the category module on hover/focus so the tool opens instantly.
const warm = (e) => {
  const a = e.target.closest?.('a[data-link]'); if (!a) return;
  const t = bySlug[a.getAttribute('href').slice(1)];
  if (t && !modCache[t.cat]) { const p = modCache[t.cat] = import('/js/tools/' + t.cat + '.js'); p.catch(() => { delete modCache[t.cat]; }); }
};
document.addEventListener('pointerover', warm, { passive: true });
document.addEventListener('focusin', warm);
window.__toolCleanup = window.__toolCleanup || [];
route();
