# Tool module contract (for agents writing tool files)

Site: a static, browser-only tool site ("Convert", convert.hirav.me). No server code. Everything runs client-side.

## Files
- `public/js/catalog.js` — every tool: `[slug, category, name, description]`. Read it to see your tools. Do NOT edit.
- `public/js/ui.js` — shared UI helpers. READ IT FULLY FIRST. Do NOT edit.
- `public/js/libs.js` — pinned lazy CDN loaders (`lib.pdfLib()`, `lib.pdfjs()`, `lib.jszip()`, `lib.ffmpeg()`, `runFFmpeg()`, `pdfToCanvases()`, `audioBufferToWav()`, `decodeAudio()`, etc). Do NOT edit. If you need another library, load it inside your own file with `import('https://esm.sh/<pkg>@<exact version>')` (pin an exact version you know exists).
- `public/js/tools/security.js` — reference example. Copy its style.
- `public/js/tools/<category>.js` — one file per category. You write ONLY the file(s) you are assigned.

## Module shape
```js
import { h, panel, row, field, ... } from '../ui.js';
import { lib } from '../libs.js';
export default {
  'tool-slug'(root, meta) { /* build UI inside root */ },
  ...
};
```
- The default export must have a key for EVERY slug of your category in catalog.js. No placeholders, no "coming soon". Each tool must actually do what its name/description says.
- Prefer the generic builders in ui.js: `textTool` (text in → text out), `calc` (number fields → results), `converter` (units), `imageTool` (one image → canvas → download). Many tools are 3–10 lines with these. Share logic with local helper functions/factories in your file rather than copy-pasting.
- For timers/streams/audio contexts, register cleanup with `onLeave(fn)` or use `every(ms, fn)` so they stop when the user navigates away.
- Files never upload anywhere. No fetch to third-party APIs with user data. (Loading libraries from esm.sh / cdn.jsdelivr.net is fine.)
- Keep UI calm and minimal: one main input area, a small options row, a clear primary action, results below. Use existing CSS classes only (panel, row, cols, field, btn primary, out, stats, kv, table, preview, thumbs, note, error, big, mono). No inline color values except where the tool is about color; use CSS variables (var(--muted) etc.).
- Sensible defaults and a sample value so the tool shows a result immediately where possible.
- Handle errors: show a readable message (errorBox / busy()), never throw uncaught.
- Heavy tools (video via ffmpeg.wasm, background removal) must show a note that the first run downloads the engine, and show progress where possible.
- Don't reproduce any other website's code, text or branding. Write your own implementations.

## Checks before you finish
1. `node --check public/js/tools/<file>.js` passes (package.json at repo root sets type: module).
2. Every slug of your category(ies) is a key: run
   `node -e "const c=require('fs').readFileSync('public/js/catalog.js','utf8');const s=[...c.matchAll(/\[\"([^\"]+)\",\"(CAT)\"/g)].map(m=>m[1]);const f=require('fs').readFileSync('public/js/tools/CAT.js','utf8');console.log(s.filter(x=>!f.includes(\"'\"+x+\"'\")))"` (replace CAT) → must print `[]`.
3. Re-read your file once for runtime mistakes (wrong helper names/signatures vs ui.js, missing imports, undefined vars). Every imported name must exist in ui.js / libs.js.
4. A local server may be running at http://localhost:8788 (tool pages at /<slug>). If you can fetch it, fine, but it is optional.

Return one short line: file(s) written, tool count, and any tool you could only partly implement (with why).
