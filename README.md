# Open Source Converter

**580+ free tools for PDF, Excel, images, audio, video, text, data and code. They all run in your browser.**
Your files stay on your device: nothing is uploaded, there's no sign-up and no tracking.

🔗 **Live:** https://convert.hirav.me

---

## What's inside

| Category | Tools | Examples |
|---|---:|---|
| PDF | 58 | Merge, split, compress, rotate, reorder, sign, annotate, redact, watermark, page numbers, unlock/protect, PDF ↔ images, Word/PowerPoint/HTML/Markdown → PDF |
| Excel | 36 | Viewer & editor, Excel ↔ CSV/JSON/PDF, merge files & sheets, split, remove duplicates, compare sheets, VLOOKUP/join, pivot tables, subtotals, clean-up, text-to-columns, charts, formula builder |
| Images | 99 | Compress, resize, crop, convert (PNG/JPG/WebP/AVIF), batch edits, remove background, filters & effects, mockups, favicons & ICO, GIF maker, memes, EXIF removal |
| Audio & Video | 35 | Trim, compress, convert, crop, resize, rotate, speed, video → GIF, extract audio, fades, normalize, pitch/tempo, waveform & spectrogram, screen/webcam/voice recorder |
| Text | 50 | Word/character counter, case converter, sort/dedupe lines, find & replace, diff, Markdown ↔ HTML, Unicode fancy text, text encryption |
| Data | 38 | CSV & JSON studios, CSV ↔ JSON/SQL/TSV, JSON formatter/validator/diff/path, JSON → TypeScript, YAML, mock data, statistics |
| Developer | 109 | Regex tester, JWT, UUID, Base64/hex/URL encoders, hashes, SQL/HTML/CSS formatters, cron helper, curl → code, subnet calculator, TOTP, key generators, code playgrounds |
| Design | 21 | Gradients, shadows, palettes, type scales, glassmorphism/neumorphism, SVG optimizer, font inspector |
| Files | 12 | ZIP create/browse/extract, file type detection, duplicate finder, batch rename, AES file encryption |
| Utilities | 80 | Unit converters, EMI/SIP/loan/CAGR calculators, QR & barcode generator/scanner, timers, world clock, amount in words (lakh/crore) |
| Business | 20 | Invoice, receipt, quote, purchase order and credit note generators (PDF), margin/markup/ROAS/CPM calculators |
| Social | 16 | Post & banner image makers for Instagram, X, LinkedIn, YouTube, plus thread splitter and caption formatter |
| Security | 8 | Password & passphrase generators, EXIF viewer/remover, JWT inspector, random keys |

## Highlights
- **Private by design.** All processing uses browser APIs (Canvas, Web Audio, WebCrypto, WebAssembly). Your files never leave your device.
- **Fast.** No framework and no build step. Each category's code loads only when you open one of its tools, and heavy libraries load only when a tool needs them.
- **Search that understands you.** Results update as you type, cope with typos, and know synonyms ("shrink pdf" finds Compress PDF, "xlookup" finds the join tool). Press `/` or `⌘K` to search from anywhere.
- **Clean UI.** One panel per tool, recent and related tools, light and dark mode, works on phones.

## Run locally
```bash
git clone https://github.com/HiravK/open-source-converter.git
cd open-source-converter
npx wrangler dev        # http://localhost:8787
```
Any static server works too, as long as unknown paths fall back to `index.html`.

## Project layout
```
public/
  index.html            app shell
  css/style.css         the whole design system
  js/app.js             router, search, home & category pages
  js/catalog.js         every tool: [slug, category, name, description]
  js/ui.js              shared UI builders (textTool, calc, converter, imageTool, fileDrop…)
  js/libs.js            pinned, lazy-loaded libraries + ffmpeg/pdf/audio helpers
  js/tools/<cat>.js     tool implementations, one module per category
  vendor/ffmpeg/        ffmpeg.wasm wrapper (core loads from CDN on first use)
wrangler.jsonc          Cloudflare Workers static-assets config
CONTRACT.md             rules for writing a tool module
```

## Adding a tool
1. Add `[slug, category, name, description]` to `public/js/catalog.js` (and `spec.json`).
2. Add a function with the same slug key to `public/js/tools/<category>.js`:
   ```js
   'reverse-text'(root) {
     textTool(root, { fn: (s) => [...s].reverse().join(''), sample: 'hello' });
   },
   ```
3. Open `/<slug>` locally and check it works.

## Deploy
```bash
npx wrangler deploy
```

## Built with
[pdf-lib](https://pdf-lib.js.org) · [PDF.js](https://mozilla.github.io/pdf.js/) · [SheetJS](https://sheetjs.com) · [ffmpeg.wasm](https://ffmpegwasm.netlify.app) · [JSZip](https://stuk.github.io/jszip/) · [Papa Parse](https://www.papaparse.com) · [marked](https://marked.js.org) · [Turndown](https://github.com/mixmark-io/turndown) · [Prettier](https://prettier.io) · [Terser](https://terser.org) · [SVGO](https://svgo.dev) · [Chart.js](https://www.chartjs.org) · [qrcode](https://github.com/soldair/node-qrcode) · [jsQR](https://github.com/cozmo/jsQR) · [JsBarcode](https://github.com/lindell/JsBarcode) · [exifr](https://github.com/MikeKovarik/exifr) · [mammoth](https://github.com/mwilliamson/mammoth.js) · [@imgly/background-removal](https://github.com/imgly/background-removal-js) · [gifenc](https://github.com/mattdesl/gifenc)

## Contributing
Issues and pull requests are welcome. Keep tools browser-only and lightweight.

## License
[MIT](LICENSE) © 2026 Hirav Kadikar
