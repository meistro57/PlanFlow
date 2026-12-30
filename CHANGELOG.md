# Changelog

## v0.6.0 — unreleased / Mission 01 member intelligence and Mission 02 Accuracy Lab ([#22](https://github.com/meistro57/PlanFlow/issues/22), [#23](https://github.com/meistro57/PlanFlow/pull/23), [#24](https://github.com/meistro57/PlanFlow/issues/24), [#25](https://github.com/meistro57/PlanFlow/pull/25))

- Introduce a versioned `planflow.member-model` (`0.6.0`) in `member.js` that separates drawing callout occurrences, individual physical member candidates, unresolved quantity groups and derived aggregates. Identified members receive durable document-local IDs and keep source evidence, location/geometry when known, orientation, measured or estimated length, section size, quantity and review state.
- Split identical columns at different drawing locations into independent candidates with their own lower/upper bearing levels, deductions, section sizes, quantities and verification states. The steel list, graphical column schedule, weight totals and schedule/takeoff exports derive from individual members and unresolved groups with no double counting.
- Never invent physical locations for quantity-bearing callouts such as `(4) W16X26` on one line or ambiguous repeated callouts: explicit quantities become unresolved quantity groups with provenance and `physicalLocations: false`, while two distinct measured multiplied callouts remain separate groups. Duplicate callouts on the same geometry still count once; detail-only callouts stay zero-quantity references.
- Make elevation grouping datum-, type- and local-name-aware (`feet | type | datum | local name`). Equal numeric elevations across different datums, semantic types or named local levels stay distinct; confirmed column heights require compatible confirmed levels, blocking mixed known/unknown or different datums. Manual levels can carry a local name and datum.
- Label level-derived column lengths as `estimated-bearing-difference` with `fabrication: false`; manual lengths, measured beam lengths and guessed geometry stay distinct in the UI and export status.
- Migrate v0.5.2 saved state conservatively and idempotently. Original keys and a `~legacyEd` snapshot are retained; unambiguous single-column assignments and unique legacy level keys migrate, while grouped assignments that now map to several individual members stay unapplied and appear as legacy review items in the verification queue.
- Remap saved lower and upper references from legacy extracted level IDs to the label-aware level IDs when the match is unique; ambiguous references stay unapplied and are queued as legacy level-assignment review items instead of being guessed. Original row inputs and the legacy snapshot are preserved.
- Apply grouped non-column row quantity, section, classification and length edits through resolution and aggregation, keeping displayed rows, weights, summaries, reload state, column schedule, reconciliation and takeoff exports in agreement.
- Keep verification findings independent: verifying one member finding no longer sets member-wide verification or clears unrelated missing-length, missing-size, section-conflict or quantity findings.
- Preserve explicit clears of member assignments and deductions across recalculation and reload instead of falling back to retained legacy row values.
- Add `tests/member.cjs` and browser coverage for independent column editing, schedule dragging and persistence, explicit multiplied quantities, duplicates, detail-only callouts, ignored/restored members, incompatible datums, local stepped and negative/zero levels, legacy migration and aggregate reconciliation. Document schema and invariants in `docs/member-model.md`.

### Mission 02 — Structural Drawing Accuracy Lab ([#24](https://github.com/meistro57/PlanFlow/issues/24), [#25](https://github.com/meistro57/PlanFlow/pull/25))

- Add `lab/generator.cjs`, a deterministic seeded synthetic structural drawing generator producing CAD-style selectable-text PDFs with title blocks, beam and column plans, dashed beam geometry, scales, dimensions, elevations, levels, detail references and views. Identical seeds reproduce identical PDF bytes and manifests; the default corpus spans clean, realistic CAD-export and adversarial/ambiguous tiers across six fixtures (`clean-01`/`clean-02` 61001/61002, `realistic-01`/`realistic-02` 62001/62002, `adversarial-01`/`adversarial-02` 63001/63002).
- Publish an independent versioned ground-truth manifest per fixture separating visible page evidence from generator truth: expected sheets, views, physical members, unresolved quantity groups, sections, quantities, geometry/lengths, independent catalog weights, elevations/datums, references, review conditions and deliberate abstentions.
- Exercise the real production pipeline (`lab/pipeline.cjs`: PDF.js `readPage` → `SteelReader.build` → `MemberModel.build`/`resolve` with the embedded production weight table) and score with deterministic one-to-one page/location/geometry matching (`lab/metrics.cjs`). Report precision/recall, missed/false-positive members and groups, section/quantity accuracy, length error and coverage, level and reference accuracy, weight discrepancies with completeness context, review-capture effectiveness, abstentions and silent extraction errors with explicit denominators.
- Add `lab/benchmark.cjs` for human-readable Markdown and machine-readable JSON baseline reports and `--check` reproduction, plus `lab/generate.cjs` to emit fixture PDFs/manifests for inspection or loading into the browser app. Commit the honest v0.6.0 baseline under `docs/benchmarks/` and document methodology, tolerances, seeds, commands, confirmed parser weaknesses and synthetic-to-real limits in `docs/accuracy-lab.md`.
- Add `tests/lab.cjs` covering seed reproducibility, visible/truth manifest separation, real-import smoke tests, matcher/metric detection of intentionally wrong members/groups/levels/references/review/abstentions, missing-prediction accounting and committed-baseline reproduction; run the lab tests and `node lab/benchmark.cjs --check` in CI.

### Mission 02 benchmark hardening ([#24](https://github.com/meistro57/PlanFlow/issues/24), [#25](https://github.com/meistro57/PlanFlow/pull/25))

- Fix aggregate benchmark statistics so maximum length, weight and location-claim errors combine by MAX across fixtures instead of SUM, means stay denominator-weighted, and zero denominators report null errors instead of misleading zeros.
- Score physical member classification, geometry/line association and orientation explicitly. Wrong parallel-line assignments are now detected even when section, length and calculated weight agree; the honest baseline exposes member geometry/line association at 16/18 because the adversarial competing-line fixtures choose one line where two compete.
- Separate matched-only attribute accuracy from end-to-end accuracy over all expected entities. Missing measurable members no longer disappear from end-to-end length coverage or weight completeness, and missing quantity groups remain in end-to-end reason/location denominators.
- Replace greedy nearest-neighbour matching with deterministic one-to-one maximum-cardinality matching that minimizes total assignment error, never pairs by expected section, and is order-independent.
- Require silent-error attribution to match relevant finding type plus affected member/group, occurrence or evidence within `32` display points; nearby unrelated signals no longer clear wrong results. Silent totals are explicitly scoped to matched incorrect entities, false positives and missed entities across members and quantity groups, with per-area breakdowns.
- Reject unresolved references that expose a confident target page or resolved status, and score quantity-group reason, location accuracy and physical-location claims independently of quantity.
- Attach model entity/occurrence identity to production review signals in the lab pipeline and match review conditions with entity-aware optimal assignment. Add generated-fixture browser tests comparing benchmark review signals with the real verification queue and exported reconciliation/audit review statuses.
- Add deliberate fault-injection tests for every metric, including aggregate max versus sum, wrong-line association, missing measurable members, unrelated review signals, greedy matching failures, swapped-section matching, unresolved confident targets, and independent quantity-group reason/location/physical-claim scoring. Regenerate the deterministic baseline reports and document revised definitions, denominator changes, unchanged baseline values and remaining limitations in `docs/accuracy-lab.md`. No production parser weaknesses were corrected in this mission.

### Known limitations — v0.6.0

- Member identity is limited to callout/geometry locations available in the PDF. Automatic grid recognition, XYZ coordinate calibration, cross-floor matching, 3D visualization and Advance Steel export remain out of scope.
- Legacy grouped assignments that cannot be mapped safely to individual members stay blocked behind review rather than being distributed automatically.
- Extraction and callout association remain heuristic; uncertain results stay visible for human review.
- The Accuracy Lab baseline uses a small handcrafted synthetic corpus with a single embedded font and documented parser-oriented conventions; it exposes confirmed weaknesses but is not a substitute for validation against representative real CAD drawing sets.

## v0.5.2 — corrective missions and export security

### Mission 01 — quantity loss and section recognition ([#13](https://github.com/meistro57/PlanFlow/issues/13), [#17](https://github.com/meistro57/PlanFlow/pull/17))

- Read explicit leading and trailing callout quantities, including `(4) W16X26`, `2-W12X26` and `W12X26 (2)`, and keep the original callout text, source location, parsed count and provenance. Dimensions, fractional thicknesses, section designators, detail references and `(TYP)` are not treated as quantities.
- Reconcile explicit quantities against repeated callouts and measured geometry. Four W16X26 pieces at 20 ft each now yield 2,080 lb instead of 520 lb. Repeated explicit callouts and TYP notes are queued for review and are not multiplied automatically; edited and ignored occurrences stay synchronized across the steel list, callout check, verification queue, schedule and CSV exports.
- Recognize L angles, 2L double angles, WT/MT/ST tees, PIPE sizes and legacy TS tube designations alongside existing W, channel, HP, S and HSS behavior. Built-up 2L rows show assembly and component counts separately.
- Normalize dropped leading zeros in HSS catalog keys such as `HSS6.625X.280` so they match the shape table, without inventing weights for sections that are not listed.
- Add a source-linked recognition audit for suspected unparsed or partially parsed steel callouts and missing weights, shown in Callout check, queued for review and exported as CSV. Unknown callouts and missing weights are no longer silently treated as zero or confirmed.

### Mission 01 review hardening ([#14](https://github.com/meistro57/PlanFlow/issues/14), review of [#17](https://github.com/meistro57/PlanFlow/pull/17))

- Open a sheet with only unrecognized structural callouts without failing verification; audit-only sheets are now included as reviewable sheets.
- Invalidate row and callout verification decisions when quantities or related evidence are edited, so a previously verified count cannot stay marked verified after it changes.
- Treat explicit quantities on distinct, identical-length member geometry as independent occurrences (for example `(4) W16X26` on two separate 20 ft lines sums to eight pieces), while repeated callouts on one line or without distinct geometry remain ambiguous and are not multiplied.
- Show original extraction findings separately from current review status in the recognition audit and its CSV export, including verified, open, ignored and resolved states. The audit CSV remains in scope for the export-security work tracked in [#16](https://github.com/meistro57/PlanFlow/issues/16).

### Mission 02 — sheet identity and alphanumeric detail references ([#14](https://github.com/meistro57/PlanFlow/issues/14), [#19](https://github.com/meistro57/PlanFlow/pull/19))

- Separate original printed sheet identifiers, normalized reference keys, unique page identities and disambiguating display labels. Duplicate printed IDs are preserved in reference resolution, both duplicates display with their page numbers, and targets stay ambiguous until a reviewer resolves them with a sheet rename.
- Fix duplicate-sheet resolution through the actual PDF import path: reference links to duplicate sheets are queued as unresolved, are not clickable or exported as confident links, and candidates are shown in verification.
- Recognize alphanumeric view identifiers such as `1A`, `2B` and `A1` in standalone bubbles, paired titles, slash references, split runs and rotated labels, while rejecting grid bubbles and unrelated text as views. Missing targets and ambiguous duplicate view IDs are queued rather than dropped.
- Preserve decimal and alphabetic sheet suffixes, sheet label overrides, bookmarks and navigation. Row and verification state now follow the stable page identity across sheet renames and legacy edit keys migrate without silent reassignment.

### Mission 03 — shop drawing integrity ([#15](https://github.com/meistro57/PlanFlow/issues/15), [#20](https://github.com/meistro57/PlanFlow/pull/20), review of [#19](https://github.com/meistro57/PlanFlow/pull/19))

- Stop classifying an incomplete parts row as an assembly heading. Only rows with explicit ASSEMBLY/ASSY wording or marks become assembly headers; incomplete parts are retained with their original cell text, source page, row and location instead of being dropped or inventing assemblies.
- Preserve and flag missing, unreadable, zero, negative and conflicting quantities, lengths and weights; accept common weight and feet-inch formats without turning missing values into confirmed zero. Reconcile assembly and drawing totals, retain duplicate part rows as duplicate candidates, and surface incomplete material groups.
- Guard shop estimates against zero, missing, negative and non-finite weights and rates. Cost per pound is shown as unavailable instead of infinity or NaN, and material or finish costs wait for complete weights.
- Never persist or restore an explicit FOR FAB or estimating stamp selection. Loading or reopening a drawing requires a fresh explicit selection before stamping, while combined and separate PDF exports keep working.
- Separate audit-only sheet visibility from structural-plan takeoff eligibility, so a detail sheet containing recognized and unrecognized steel cannot contribute quantities while its findings remain reviewable.
- Invalidate row quantity and weight verification decisions whenever callouts are ignored or restored, preventing a verified item from resurfacing when the active occurrence set changes. Add a dedicated synthetic shop-drawing regression suite and browser coverage for these paths.

### Mission 03 review hardening ([#15](https://github.com/meistro57/PlanFlow/issues/15), review of [#20](https://github.com/meistro57/PlanFlow/pull/20))

- Preserve signed inch-only lengths such as `-6"` and flag negative member lengths as invalid instead of silently turning them positive.
- Treat zero-weight parts, conflicting quantity/weight values and weights derived from assumed quantities as incomplete. Known partial totals stay separate from estimates that are genuinely complete.
- Require a renewed explicit stamp selection whenever the active drawing set changes, including importing additional drawings in the same session, removing drawings or toggling inclusion.

### Mission 04 — export security and release readiness ([#16](https://github.com/meistro57/PlanFlow/issues/16), [#21](https://github.com/meistro57/PlanFlow/pull/21))

- Centralize CSV and spreadsheet clipboard serialization in shared `export.js` for both workspaces. Untrusted text is neutralized when a spreadsheet formula could begin with `=`, `+`, `-` or `@`, including after leading whitespace, tabs, newlines, BOM or control-character evasions.
- Keep validated numeric values and signed elevations numeric while escaping commas, quotes, multiline values and Unicode for CSV and clipboard output. Cover takeoff, reconciliation, column schedule, recognition audit, shop materials, individual parts and clipboard exports.
- Fix the undeclared `b` variable in `listNums()` and audit inline scripts for accidental globals.
- Add deterministic golden fixtures for representative takeoff and shop-drawing output plus every supported export path, and add lightweight GitHub Actions CI for regression, shop, export and browser suites.
- Synchronize displayed application metadata, README and release notes to v0.5.2 while preserving saved project and review state.

### Known limitations — v0.5.2

- Extraction, callout association, sheet identity and shop parts parsing remain heuristic; uncertain results stay visible for human review.
- Spreadsheet formula protection neutralizes common formula, whitespace and control-character tricks and escapes delimiters, but spreadsheet applications vary; exported estimates and takeoffs still require review.
- Browser smoke tests require `playwright-core` and a Chromium build; environments without them report browser tests as skipped.
- Scanned or image-only PDFs remain unsupported; CAD-generated PDFs with selectable text are required.

### Known limitations — shop drawings

- Parts-table detection is heuristic. Unsupported Advance Steel layouts (unrecognized column headings, merged or multiline headers, split table rows across pages) are reported as no parts table rather than guessed.
- Assembly headings are recognized from explicit ASSEMBLY/ASSY wording or marks; other heading conventions need manual review.
- Duplicate rows and ambiguous values are retained and flagged for review, not automatically merged or resolved.
- Scanned or image-only shop drawings are unsupported; CAD-generated PDFs with selectable text are required.

## v0.5.1 — takeoff accuracy fixes

- Open PDFs that carry visible annotations again, including Bluebeam-style markups, AutoCAD SHX text and PlanFlow's own marked-up output. These failed with "Assignment to constant variable" since v0.2.0.
- Keep beams and columns of the same size on separate rows, so columns get their own marks, heights and counts.
- Read column deductions as feet and inches: `6"` and `0'-6"` are both 6 inches. A number by itself is inches, the field rewrites itself to feet-inches, and unreadable text is flagged.
- Never calculate a zero or negative column height. Reversed or equal levels, or a deduction larger than the height, leave the weight blank, show a warning and stay in the verification queue. Bulk assign and schedule dragging refuse reversed levels.
- Make Callout check drive the takeoff. Ignored callouts count as zero and leave the verification queue, and quantities typed there change pieces and weight. The last edit wins between a callout and a total typed in the steel list.
- Show the assigned lower and upper levels in the steel list dropdowns, which always read blank before and could not be cleared.
- Save edits by file contents instead of file name, so two jobs with the same file name no longer share edits. A revised PDF therefore starts with no edits.

### Upgrading
- When edits from an older version exist under the same file name, PlanFlow asks whether to use them or start fresh. Older edits are kept either way.
- Callouts ignored in v0.5.0 had no effect on totals; if you bring those edits over, they now count as zero.
- Bare-number deductions from older versions were read as feet and are carried over as feet.
- Where a beam and a column of the same size had been merged on one row, callout review states cannot be matched and are dropped; check the quantities on those rows.

## v0.5.0 — level manager, column schedule and interface polish

### Level manager (issue #7)
- Reject general-note dimensions (widths, thicknesses, minimum depths, bearing) as elevation candidates, so only explicit or evidence-backed elevations are extracted.
- Keep negative elevation signs (a leading minus is no longer absorbed into the label), and parse explicit `+`/`-` values.
- Group duplicate elevations while retaining every source occurrence, and separate raw candidates from confirmed project levels and rejected candidates.
- Review levels with confirm / reject / restore, manual entries and rename, click-to-zoom evidence, confidence and per-size or all-column bulk assignment with a confirm step. Unconfirmed candidates do not drive quantities.

### Column schedule (issue #8)
- Assign stable preliminary column marks (`C1`, `C2`, …) and show them as tags on the drawing.
- Add a graphical column schedule with a proportional vertical level axis and per-column tracks, with draggable lower/upper endpoints that snap to confirmed levels.
- Sync the schedule with the steel list and calculated weights, keep unassigned columns in a separate lane, and export a schedule CSV with provenance.

### Interface polish (issue #9)
- Open GitHub Issues in a new tab.
- Show the changelog in an in-app flyout.

### Future interoperability
- Elevation and column data now carry persistent identities, source evidence and provenance, laying groundwork for later XYZ geometry export and Dynamo / Advance Steel integration (not implemented yet).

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
