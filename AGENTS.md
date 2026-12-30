# AGENTS.md

PlanFlow is a browser-based structural steel takeoff and shop-drawing tool. It is a **static site with no build step, no package manager, and no framework**. All dependencies are vendored as minified files and all application logic lives in inline `<script>` blocks inside the HTML files.

## Project layout

| File | Role |
| --- | --- |
| `index.html` | "Structural plan review" workspace — reads CAD PDFs and Bluebeam XML, drafts a steel list, drives a verification queue, exports CSV and clouded/annotated PDFs |
| `combine.html` | "Shop drawing combiner" workspace — merges Advance Steel shop drawings, extracts parts tables, aggregates material, estimates from user-entered rates |
| `steel.js` | Drawing parsing, section-callout recognition, measurement, sheet identity and reference resolution. Exposes `SteelReader` |
| `member.js` | Versioned member/quantity-group model, datum compatibility, legacy migration and aggregate reconciliation. Exposes `MemberModel` |
| `cloud.js` | PDF annotation output (clouds, highlights, links, bookmarks, page labels). Exposes `VerifyClouds` |
| `shop.js` | Advance Steel parts-table and title-block reading. Exposes `ShopDrawing` |
| `export.js` | Shared CSV and clipboard serialization with spreadsheet formula protection. Exposes `PlanExport` |
| `pdf.min.js` / `pdf.worker.min.js` | Vendored PDF.js 3.11.174 (Apache-2.0) |
| `pdf-lib.min.js` | Vendored pdf-lib 1.17.1 (MIT) |
| `planflow.css` | Shared presentation layer used by both workspaces |
| `tests/regression.cjs` | Structural-plan Node test suite |
| `tests/shop.cjs` | Dedicated shop-drawing Node test suite |
| `tests/export.cjs` | Export security and golden-output Node test suite |
| `tests/member.cjs` | Individual member identity, datum safety, migration and reconciliation Node test suite |
| `tests/lab.cjs` | Accuracy Lab determinism, production-import, metric-tampering and baseline reproduction Node test suite |
| `tests/browser.cjs` | Headless Chromium browser smoke tests |
| `tests/golden/` | Deterministic golden fixtures |
| `lab/generator.cjs` | Seeded synthetic PDF/ground-truth manifest generator for the Structural Drawing Accuracy Lab |
| `lab/pipeline.cjs` | Production PDF.js → `SteelReader` → `MemberModel` adapter used by the benchmark runner |
| `lab/metrics.cjs` | Deterministic matching, metric calculation, review/abstention scoring and diagnostics |
| `lab/benchmark.cjs` | Accuracy Lab corpus runner and deterministic JSON/Markdown report CLI |
| `lab/generate.cjs` | CLI to write generated PDFs and manifests for inspection or browser loading |
| `docs/accuracy-lab.md` | Benchmark methodology, seeds, tolerances, baseline and synthetic limitations |
| `docs/benchmarks/` | Committed deterministic v0.6.0 baseline reports |
| `.github/workflows/ci.yml` | GitHub Actions CI for Node, accuracy lab and browser suites |

There is **no `package.json`, Makefile, or build system**. GitHub Actions CI runs the test suites with Node and a pinned Playwright Chromium install. Do not add a build system or linter unless asked.

## Commands

Serve locally (must be over HTTP, not `file://`):

```bash
python3 -m http.server 8080 --bind 127.0.0.1
# structural plans:  http://localhost:8080
# shop drawings:     http://localhost:8080/combine.html
```

Run tests (Node 18+):

```bash
node --test tests/regression.cjs tests/member.cjs tests/shop.cjs tests/export.cjs tests/lab.cjs
node --test tests/browser.cjs
node lab/benchmark.cjs --check
```

There is no lint/typecheck command.

## Architecture and data flow

### Two workspaces, shared core

`index.html` and `combine.html` are independent entry points. They both load the shared `.js` cores but have **separate, self-contained inline `<script>` blocks** containing all their UI logic. The `.js` files contain only reusable parsing/PDF-writing libraries, never UI code.

### Dual-environment globals (critical gotcha)

`steel.js`, `member.js`, `cloud.js`, `shop.js` and `export.js` each use an IIFE that attaches to `window` in the browser or `globalThis` in Node:

```js
(function(G){ /* ... */ G.SteelReader = {...}; })(typeof window!=='undefined'?window:globalThis);
```

This is what lets `tests/regression.cjs` `require()` them in Node. **Do not use browser-only globals (`window`, `document`, `localStorage`) at the top level of these files** — they are executed in Node. `steel.js` and `cloud.js` are pure functions; `shop.js` references `G.SteelReader.segs`, so `steel.js` must load before `shop.js`.

### Load order (matters)

- `index.html` script tags: `pdf.min.js`, `steel.js`, `member.js`, `cloud.js`, `export.js`. Note: **`pdf-lib.min.js` is NOT in the script tags** — it is lazy-injected as a `<script>` tag on demand inside `make()` the first time a PDF is written.
- `combine.html` script tags: `pdf.min.js`, `pdf-lib.min.js`, `steel.js`, `cloud.js`, `shop.js`, `export.js`.

### Structural-plan flow (`index.html`)

After `SteelReader.build()`, `index.html` calls `MemberModel.build()` to create the versioned member/quantity-group/level model. Edits are stored under `ed['~model']`, while original v0.5.2 keys and a `ed['~legacyEd']` snapshot are retained for conservative migration. See `docs/member-model.md` for schema and invariants.

1. File dropped/opened → `read()` dispatches to `readPdf()` (`.pdf`) or `parse()` (Bluebeam XML).
2. `readPdf()` iterates pages calling `SteelReader.readPage(page, pdfjsLib.OPS)`, then `SteelReader.build(pages)` produces the whole model.
3. `load(d)` stores the model in the module-level `D`; user edits live in `ed`, keyed per-row, and are persisted to `localStorage`.
4. `draw()` re-renders all views; `checks()` builds the verification queue; `make()`/`cpdf` call `VerifyClouds.write(...)` to emit the annotated PDF.

The model shape from `SteelReader.build()` is `{ n, mine, text, levels, levelGroups, index, steel: { nav, marks, sheets, rows, bp } }`. `nav` holds sheet/view structure and links (each link has a `bad` flag: `''` resolved, `'sheet'` missing target sheet, `'view'` unrecognized view, `'amb'` ambiguous); `rows` are the draft quantities (each `row.at[]` is an occurrence position); `marks` are the per-callout annotations to draw; `levels` are extracted elevation candidates (each carries `type`/`label`/`ft`/`txt`/`datum`/`sub` plus `sheet`/`page`/`x`/`y`/`view`/`conf` evidence); `levelGroups` groups duplicate elevations by rounded value, retaining every occurrence; `index` is the structural drawing-list index (sheet id + title pairs) used to corroborate titles. Column rows carry a stable `mark` (`C1`, `C2`, …) and may carry a `prop` (an evidence-based lower/upper level proposal with `lower`/`upper`/`diff`/`conf`/`amb`/`evidence`).

### Sheet identity (case vs. lookup)

`SteelReader.sheetId(t)` returns the **display** identifier preserving original punctuation, suffix and casing (`S1.0b` stays `S1.0b`). `SteelReader.skey(t)` returns the **normalized uppercase lookup key** used for reference resolution and dedup. Always key lookups by `skey`, never by the display string. Exported helpers include `sizes`, `scaleOf`, `parseLen`, `elevations`, `sheetId`, `skey`, `shapes`, `segs`, `runs`, `readPage`, `build`.

### Shop-drawing flow (`combine.html`)

`add(files)` loads each PDF and calls `ShopDrawing.readSheet(page, pdfjsLib.OPS)` per page. Results are pushed into the `S` array (one entry per sheet). `draw()`/`nums()` render; `make` and `sep` use pdf-lib to combine/stamp pages and `VerifyClouds.write` for bookmarks/labels. `zip()` is a hand-rolled ZIP writer for the "separate PDFs" export.

## Units and coordinate systems

- **All parsing geometry is in "display points" (72 per sheet inch)**. PDF.js viewports are used at `scale:1`.
- PDF coordinate conversion happens via `viewport.convertToViewportPoint` / `convertToViewportRectangle` (PDF space → display points) and `viewport.convertToPdfPoint` (display points → PDF space) when writing annotations.
- Lengths are converted to feet at `h.ft = r.pt/72 * p.main.ft` (points ÷ 72 × scale factor).
- Feet are often rounded to the nearest 1/4" via `Math.round(f*48)/48`.

## Persistence

- `index.html`: edits in `localStorage` under `takeoff:fp:<fingerprint>`, where the fingerprint comes from the file contents (`SteelReader.fingerprint`). `takeoff:<docName>` is the pre-v0.5.1 key; `legacy()` finds it and `adopt()` converts it when the user chooses to; the last-opened PDF blob in IndexedDB `steel-reader` / object store `f`; markup options under `marked:opts`.
- `combine.html`: `localStorage` under `shop-combiner2`.
- All persistence is wrapped in `try/catch` (may be blocked in private browsing).

### Level and column state (index.html)

- Manual levels live in `ed['~lv']`; extracted levels are confirmed/rejected via `ed['~lvk']` keyed by `Math.round(ft*48)/48 + '|' + type + '|' + datum`; renames/type/datum overrides live in `ed['~lvl']`.
- The UI helper `levelModel()` returns every level (candidates, confirmed, rejected, manual) with source occurrences; `levels()` returns only confirmed + manual levels, which is what the lower/upper selects, bulk assign and schedule use, so unconfirmed candidates never drive quantities.
- Row keys come from `rk(r)`; column rows end in `|col` so they never share edits with a beam of the same size. Callout keys come from `ok(r,i)` (page, kind, size, position), never list position.
- Pieces come from `rq(r)`: a total typed in the steel list, otherwise the sum of non-ignored callouts (`SteelReader.pieces`). `occSync()` clears the typed total when a callout changes, so the last edit wins.
- Heights from levels come from `hgt(r)` (`SteelReader.span`), which returns `{f:null,bad:'reason'}` rather than a zero or negative height.
- Column assignments persist as `ed[rowKey].lo` / `.hi` / `.ded`; the graphical `#schedule` view drags endpoints and snaps to `levels()`.

## Non-obvious conventions and gotchas

- **No comments in the source** — this is a dense, functional, heavily minified-in-spirit codebase. Short variable names (`r`, `h`, `q`, `S`, `D`) are pervasive and intentional; match the existing style rather than expanding them.
- **PDF.js options are set everywhere**: `{ isEvalSupported: false, verbosity: 0 }` (CSP compliance / quieter logs). pdf-lib loads/saves use `{ updateMetadata: false }` and saves use `{ useObjectStreams: true }`.
- **The `wts` `<script type="application/json" id="wts">` block** in `index.html` is a large embedded AISC weight-per-foot table keyed by size (e.g. `"W12X26":26.0`). Beam weights come from here; unknown sizes fall back to a plate formula in `plf()`.
- **The `seed` JSON block** (`<script type="application/json" id="seed">`) is the empty default model; `start()` hydrates from it when there is no saved state.
- **`window.claude?.hot?.snapshot/ready/data` and `window.claude?.use('downloads')`** are integration hooks for the Claude artifact/download environment. The app degrades gracefully when `window.claude` is absent (falls back to `navigator.clipboard` / anchor downloads). Keep these guarded.
- **Download path**: `save()` helpers check `window.claude?.use` first, else create an `<a download>` element. CSV/PDF writes are all routed through these, and errors report a `declined` code for canceled downloads.
- **Google Fonts** are loaded from `fonts.googleapis.com` (Barlow). Drawing processing itself is fully local; only the fonts are a remote request.
- **No authentication.** Anyone who can reach the served URL can use it. Do not introduce assumptions of a backend.
- **Do not commit customer drawings or markup exports.** The repo is source-only.

## Testing

`tests/regression.cjs` uses Node's built-in test runner (`node:test`) and `node:assert/strict`. It:

- `require()`s `steel.js`, `cloud.js`, and the vendored `pdf.min.js` / `pdf-lib.min.js` / `pdf.worker.min.js` as CommonJS.
- Sets `pdfjs.GlobalWorkerOptions.workerSrc = require.resolve('../pdf.worker.min.js')`.
- Builds synthetic PDF fixtures with pdf-lib (`fixture()`), then runs real `readPage`/`build`/`write` round-trips.

Patterns to follow when adding tests: assert on the exported pure functions (`SteelReader.sizes`, `scaleOf`, `parseLen`, `elevations`, `sheetId`, `skey`) for fast unit checks, and use synthetic PDF fixtures for integration checks (`navDoc`, `colPage`, `matchDoc` helpers already exist). When changing parsing logic in `steel.js`, re-run the suite and expect to update these assertions — they encode the intended callout-recognition, sheet-identity and reference-resolution behavior.

### Browser smoke tests

A headless Chromium (Playwright's cached `chromium-1243`) and `playwright-core@1.63` (under openclaw's `node_modules`) are available for real browser smoke tests even though they are not project dependencies. Drive it like this:

```js
const { chromium } = require('/home/mark/.nvm/versions/node/v26.9.0/lib/node_modules/openclaw/node_modules/playwright-core');
const browser = await chromium.launch({ headless: true, executablePath: '/home/mark/.cache/ms-playwright/chromium-1243/chrome-linux64/chrome' });
```

Serve the repo over HTTP first (see Commands), then `page.setInputFiles('#pick', syntheticPdf)` to load a fixture. The app auto-saves the last PDF to IndexedDB and restores it on reload, so use a fresh browser context per scenario to avoid cross-test contamination.

## Known limitations (from CHANGELOG.md)

- Geometry/sheet-label/title extraction, callout association, column-symbol association, and duplicate-plan detection are heuristic; uncertain results are flagged for review rather than asserted.
- Columns described only by schedules or geometry, OCR/scanned PDFs, per-view scale calibration, exact cut lengths, and full shape/weight validation are out of scope for this version.
- Rotated split text runs are reassembled by proximity; unusual multi-run glyph splitting may still need manual correction.
- The app requires CAD-generated PDFs with selectable text; image-only/scanned PDFs do not work reliably.
