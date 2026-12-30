<p align="center">
  <img src="docs/planflow-logo.png" alt="PlanFlow — Structural plan intelligence" width="900">
</p>

<h1 align="center">PlanFlow</h1>
<p align="center"><strong>From drawings to decisions, without losing sight of the plan.</strong></p>
<p align="center">
  <a href="CHANGELOG.md"><img alt="Version 0.6.0" src="https://img.shields.io/badge/version-0.6.0-0C769D?style=flat-square"></a>
  <img alt="Browser-based" src="https://img.shields.io/badge/platform-browser-334155?style=flat-square">
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-E7AA45?style=flat-square"></a>
  <a href="https://github.com/meistro57/FlowCore"><img alt="Flow family" src="https://img.shields.io/badge/ecosystem-FlowCore-0C769D?style=flat-square"></a>
</p>
<p align="center"><a href="https://meistro57.github.io/PlanFlow/">Launch app ↗</a> · <a href="#quick-start">Quick start</a> · <a href="#workspaces">Workspaces</a> · <a href="#review-before-use">Review before use</a> · <a href="https://github.com/meistro57/PlanFlow/issues">Issues</a></p>

---

## Read the drawings. Keep the evidence.

PlanFlow is a browser-based structural drawing review and takeoff workspace for **steel detailers, estimators and fabricators**. It reads CAD-generated architectural and structural PDFs, surfaces steel callouts and reference information, and turns them into structured, editable draft quantities.

Instead of treating every extracted value as a fact, PlanFlow brings uncertain matches, missing sizes, unresolved references and incomplete member measurements into a verification queue where a human can review them against the source drawing.

It is part of the [Flow product family](https://github.com/meistro57/FlowCore), and currently runs as a standalone application.

## Workspaces

| Structural plans | Shop drawing combiner |
| --- | --- |
| [`index.html`](index.html) | [`combine.html`](combine.html) |
| Read architectural and structural CAD PDFs, search drawing text, review steel sizes, edit draft quantities and check measurements. | Combine multiple Advance Steel shop drawings into a single bookmarked PDF or export separate PDFs. |
| Navigate sheets and references, import Bluebeam markup-summary XML and flag conflicts or gaps. | Extract parts tables; aggregate materials by size and grade; review duplicate or warning candidates and apply user-entered estimating rates. |
| Export takeoff CSVs and annotated or clouded PDFs. | Export material and individual parts CSVs, optionally add a summary page and selected drawing stamps. |

### From plan to takeoff

| Stage | What you do |
| --- | --- |
| **01 · Open** | Load a CAD-generated PDF or Bluebeam XML markup summary. |
| **02 · Read** | Inspect detected callouts, sheets, structural members, drawing text and reference candidates. |
| **03 · Verify** | Resolve missing lengths, sizes, quantities and references in the queue. Review the originating drawing and adjust values. |
| **04 · Export** | Download draft quantities as CSV or a marked-up PDF retaining the review trail. |

### Built for the way steel work actually happens

- **Steel list:** recognize common W and HSS section callouts, including spaced designations and CAD multiplication glyphs.
- **Drawing viewer:** pan, zoom, navigate sheets and jump to verification clouds.
- **Verification queue:** filter issues by sheet or type, correct missing sizes, and mark items reviewed or reopen them.
- **Column heights:** estimate rough column heights from nearby elevation levels with evidence, click-through and ambiguity flags; proposals are level differences, never fabrication cut lengths.
- **Level manager:** review, confirm or reject extracted elevation candidates, keep duplicate occurrences, and assign levels to columns individually or in bulk.
- **Column schedule:** a graphical span schedule with a vertical level axis, draggable lower/upper endpoints and stable column marks, synced with the steel list and weights.
- **Markup checks:** compare drawing callouts with imported Bluebeam markup summaries.
- **PDF output:** generate review clouds, highlights, bookmarks, page labels and resolved links; preserve unselected annotation categories.
- **Shop-drawing workflow:** order drawings, extract parts lists, aggregate material, and combine reviewed drawings.
- **Safe spreadsheet exports:** CSV and clipboard exports neutralize formula-like drawing text while preserving validated numbers and signed elevations.

## Quick start

**[Launch PlanFlow in your browser →](https://meistro57.github.io/PlanFlow/)**

No build step, package installation or application server is required. For offline/local development, clone the repository and serve its files over HTTP:

```bash
git clone https://github.com/meistro57/PlanFlow.git
cd PlanFlow
python3 -m http.server 8080 --bind 127.0.0.1
```

Open **[http://localhost:8080](http://localhost:8080)** for structural plans, or **[http://localhost:8080/combine.html](http://localhost:8080/combine.html)** for the shop-drawing workspace.

> Serve the folder using a local web server rather than double-clicking the HTML files. It can also be deployed to a static web host. The app does not include authentication.

### Local drawing processing

PDF processing uses bundled PDF.js and pdf-lib libraries in the browser; the application does not upload the selected drawings. Browser storage can retain a local PDF copy, edits and review state. Use **Clear drawing** when appropriate, particularly on shared devices, and never commit customer drawings or markup exports.

The pages currently request Google Fonts, so the interface may make an external font request; the drawing processing does not depend on a remote service.

## Review before use

> [!IMPORTANT]
> PlanFlow v0.6.0 is a development-stage review aid, **not an authoritative takeoff, engineering check or fabrication release system**. Extracted quantities and dimensions are drafts until reviewed against the issued drawings.

- A section callout alone does not establish exact piece count, column height or cut length.
- Detail-only callouts begin at zero pieces until a reviewer confirms the count.
- Geometry association, title extraction, sheet labels, scale detection and repeated-plan detection are heuristic.
- Review existing versus new steel, duplicate sheets, plan extents, member lengths, grade, weights and potential conflicts.
- Use CAD-generated PDFs with selectable text. Scanned/image-only PDFs, OCR and per-view scale calibration are not supported as reliable workflows in this version.

## Development

| File | Role |
| --- | --- |
| `index.html` | Structural plan review interface |
| `steel.js` | Drawing parsing, section callouts, extraction and datum-aware level grouping |
| `member.js` | Versioned member/quantity-group model, datum compatibility, conservative migration and aggregates |
| `cloud.js` | PDF annotation, navigation and markup output |
| `combine.html` | Shop drawing combination and estimating interface |
| `shop.js` | Shop drawing and parts-table extraction |
| `export.js` | Shared CSV and clipboard serialization with spreadsheet formula protection |
| `tests/regression.cjs` | Structural-plan regression checks using synthetic PDF fixtures |
| `tests/member.cjs` | Member identity, datum intelligence, migration and reconciliation regression suite |
| `tests/shop.cjs` | Dedicated synthetic shop-drawing regression suite |
| `tests/export.cjs` | Export security and deterministic golden-output checks |
| `tests/lab.cjs` | Accuracy Lab determinism, production-import, metric-tampering and baseline-reproduction tests |
| `tests/golden/` | Golden fixtures for representative takeoffs, shop drawings and exports |
| `tests/browser.cjs` | Headless Chromium browser smoke tests for both workspaces |
| `lab/generator.cjs` | Seeded synthetic structural PDF and independent ground-truth manifest generator |
| `lab/pipeline.cjs` | Production PDF.js → `SteelReader` → `MemberModel` import adapter for benchmarks |
| `lab/metrics.cjs` | Deterministic matching, metric definitions, review capture and abstention scoring |
| `lab/benchmark.cjs` | Accuracy corpus runner, JSON/Markdown reports and baseline check CLI |
| `lab/generate.cjs` | Synthetic PDF/manifest output CLI for inspection or loading into PlanFlow |
| `docs/accuracy-lab.md` | Ground-truth, scoring, seed and synthetic-to-real benchmark documentation |
| `docs/benchmarks/` | Deterministic v0.6.0 baseline report in Markdown and JSON |

Run the Node test suites using Node.js 18 or later:

```bash
node --test tests/regression.cjs tests/member.cjs tests/shop.cjs tests/export.cjs tests/lab.cjs
```

Browser smoke tests use headless Chromium through Playwright when `playwright-core` and a Chromium binary are available; otherwise they report as skipped without failing the Node suites:

```bash
node --test tests/browser.cjs
```

### Structural Drawing Accuracy Lab

The v0.6.0 Accuracy Lab generates seeded synthetic structural drawing PDFs from an independent ground-truth manifest and scores the real production import, extraction and member-model pipeline. It covers clean, realistic CAD-export and adversarial/ambiguous tiers, reports recognition, section, quantity, length, elevation, reference, weight, review and silent-error metrics, and records an honest baseline in [`docs/benchmarks/v0.6.0-baseline.md`](docs/benchmarks/v0.6.0-baseline.md) and its JSON twin. No parser changes are made merely to improve scores; confirmed weaknesses are documented in [`docs/accuracy-lab.md`](docs/accuracy-lab.md).

```bash
node lab/benchmark.cjs
node lab/benchmark.cjs --out docs/benchmarks
node lab/benchmark.cjs --check
node lab/generate.cjs --out /tmp/planflow-accuracy-lab
```

GitHub Actions runs the same suites with Node 20 and a pinned Playwright Chromium install, including the accuracy lab tests and baseline reproduction check. The tests cover PDF extraction, quantity and level review, individual member identity, datum-safe levels, legacy migration, shop-drawing integrity, export security, golden outputs, synthetic accuracy benchmarks and real browser workflows. Interactive validation against production drawing sets is still needed. See the [changelog](CHANGELOG.md) for current limitations.

## The Flow family

PlanFlow is a dedicated drawing-intelligence workspace within the growing [FlowCore product ecosystem](https://github.com/meistro57/FlowCore). The applications are complementary; PlanFlow is currently standalone rather than a verified FlowCore runtime integration.

[Explore the Flow family →](https://github.com/meistro57/FlowCore) · [Report an issue or propose a feature →](https://github.com/meistro57/PlanFlow/issues)

## License

[MIT](LICENSE). The bundled PDF.js and pdf-lib libraries retain their own third-party license notices; see [README.txt](README.txt) for original dependency information.

<p align="center"><strong>PlanFlow</strong> · Built for the people who turn drawings into steel.</p>
