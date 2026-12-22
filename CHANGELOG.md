# Changelog

## [Unreleased]
- Reworked the structural plan and shop drawing workspaces into a shared graphite/blueprint interface with amber actions, responsive navigation, a compact project toolbar and improved data panels.
- Added clickable version/changelog, GitHub Issues and Flow family links to both workspace headers.
- Published the PlanFlow logo and product documentation; listed PlanFlow in the FlowCore showcase.
- Kept PDF parsing, quantity logic, storage, drawing annotations and export scripts unchanged.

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
