# Changelog

## v0.4.0 — cross-sheet elevation intelligence and column height proposals

### Elevation extraction
- Parse signed elevations with an explicit plus sign and `EL` prefix, negative values, fractions and subfloor labels; retain the source sheet, page, coordinates, datum and original text.
- Reassemble multiline elevation labels, where the label sits on one line and the value on the next.
- Distinguish footing, slab, steel, finished-floor and subfloor semantics, and keep named local levels (`T/FF SECOND FLR`, `T/FF FOUR SEASON ROOM`) as separate evidence.

### Evidence-based column height proposals
- For each column callout, gather nearby elevation levels within the same view or a local radius, propose a lower and upper level and their difference, and attach the supporting evidence.
- Flag ambiguous proposals when more than two distinct levels are nearby or when levels reference different datums; corroborate level values across sheets. Proposals are level differences only, never fabrication cut lengths.
- Surface proposals in the steel list with a one-click apply, evidence in the Levels view, and click-through navigation to each level's source location.

## v0.3.0 — sheet identity, match-line references and bulk elevation

### Sheet identification and titles
- Preserve printed sheet identifiers with their punctuation, alphabetic suffix and original casing for display (`S1.0b` stays `S1.0b`), while keeping a separate normalized key for reference resolution.
- Extract sheet titles from title-block text, rejecting addresses, elevation notes and metadata; fall back to the structural drawing list on the general-notes sheet when the title block is ambiguous, and to the sheet ID alone when uncertain.
- Allow manual correction of sheet ID and title with persistent state; renaming a sheet re-resolves references against the corrected identity.

### Reference resolution
- Fix match-line references so full decimal and alphabetic suffixes survive tokenization (`1 / S1.0b`, `1 / S1.0c`), including rotated labels and split text runs, without producing a false `S1` cloud.
- Resolve references to the destination view when unambiguous and keep a sheet-only fallback otherwise; resolved references stay clickable and navigate to the correct sheet and view.

### Callout reconciliation
- Rework the callout check into an occurrence-level reconciliation view: each detected callout is listed with its sheet, location, member type, quantity and review state, with per-occurrence verify/ignore, filters, progress and a reconciliation CSV export.
- Keep occurrence counts separate from member quantities, and always show draft steel totals in the header when a PDF is open instead of empty Bluebeam markup totals.

### Columns
- Complete bulk lower/upper elevation assignment for columns, applied per-size or across all columns, with the same calculated-height provenance as individual assignment.

### Known limitations
- Rotated split text runs are reassembled by proximity; unusual multi-run glyph splitting may still need manual correction.
- Sheet identity is still heuristically extracted; duplicate IDs are flagged rather than silently linked.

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
