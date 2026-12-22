# Changelog

## [Unreleased]
- Reworked the callout check into an occurrence-level reconciliation view: each detected callout is listed with its sheet, location, member type, quantity and review state, with per-occurrence verify/ignore, filters, progress and a reconciliation CSV export.
- Kept occurrence counts separate from member quantities; a callout can cover more than one member, and repeated details are not counted as extra physical pieces.
- Fixed the header summary to always show draft steel totals (weight, beams, columns) when a PDF is open instead of flipping to empty Bluebeam markup totals on non-steel views.
- Added regression coverage asserting draft quantities and occurrence positions are not silently discarded.

## v0.2.0 — view references and HSS column recognition

### Detail references
- Recognize standalone numbered/alphanumeric view title bubbles from nearby title text and circle or scale geometry, inheriting the current sheet ID, so references like `3/S2.0` resolve when the destination title omits the sheet ID.
- Distinguish missing sheets, unrecognized views and ambiguous targets; report uncertain parser results as amber `UNRESOLVED` rather than a definitive drawing error, and preserve that uncertainty in exported annotations.
- Avoid conflation with grid bubbles, repeated view numbers and `SIM`-marked references; review sheet-title extraction to avoid city/address lines.

### HSS columns and elevations
- Classify HSS callouts beside a closed rectangle/circle column symbol (and no beam line) as columns, keeping the classification reviewable; explicit `BEAM`/`COLUMN` wording still wins.
- Add manual member reclassification (beam/column/plate) that preserves the original callout and source location.
- Add a persistent elevation/level manager with signed architectural feet/inches/fractions parsing and extracted `T/FTG`, `T/SLAB`, `T/STEEL` and finished-floor candidates.
- Assign lower/upper levels (or enter a length directly) to compute a rough column height; track measured/estimated/calculated/manual provenance through quantities, weights, the verification queue and CSV. Rough heights are never cut lengths.

### Known limitations
- Column-symbol association and standalone view detection remain heuristic; ambiguous or symbol-only HSS classifications are flagged for review rather than asserted.
- Cross-floor column matching and geometry-only column recognition (no callout) remain future work.

## v0.1.0 — initial PlanFlow development package
- PlanFlow naming, version and navigation between plan and shop tools.
- Standard section parsing accepts spaced designations and common CAD multiplication glyphs.
- Explicit W/HSS column and post callouts classified as column candidates.
- Better recognition of existing PDF page labels and bottom-right title block IDs.
- Filter generic metadata and repeated detail title fragments.
- Architectural scale parser validates nonzero finite ratios.
- Retain unmeasured plan callouts for review; exclude detail-only callouts from draft quantities by default.
- Add verification queue issue-type and sheet filters; missing column height now flagged.
- Unresolved detail links are queued instead of exported as confident sheet jumps.
- Preserve unselected generated PDF annotation categories during a partial markup pass.
- CSV distinguishes estimated/conflicting/user-entered lengths and guards formula-like text.
- Regression tests for parsing, actual PDF extraction, quantity defaults and markup replacement.

### Known limitations
- Geometry, sheet labels, title extraction, callout association and duplicate-plan detection remain heuristic.
- Columns described only by schedules or geometry, OCR scans, per-view scale calibration,
  exact cut lengths, and complete shape/weight-data validation remain future work.
- The original project PDF was not provided. Synthetic PDF tests passed; interactive browser
  smoke test could not run because the provided Chromium executable was unavailable.
