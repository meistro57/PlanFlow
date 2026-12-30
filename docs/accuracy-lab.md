# Structural Drawing Accuracy Lab (v0.6.0)

- **Version**: v0.6.0
- **Issue**: https://github.com/meistro57/PlanFlow/issues/24
- **PR**: https://github.com/meistro57/PlanFlow/pull/25
- **Baseline report**: [`docs/benchmarks/v0.6.0-baseline.md`](benchmarks/v0.6.0-baseline.md) · [`docs/benchmarks/v0.6.0-baseline.json`](benchmarks/v0.6.0-baseline.json)

The Accuracy Lab generates deterministic, synthetic, CAD-style structural drawing PDFs from an independent ground-truth manifest and measures the production extraction pipeline against that manifest. It exists to make recognition strengths and weaknesses visible, not to tune the parser against fabricated examples. All generated data is invented.

## Files

| File | Role |
| --- | --- |
| `lab/generator.cjs` | Seeded synthetic PDF and independent ground-truth generator; exports the default tiered corpus and seeds |
| `lab/pipeline.cjs` | Runs the production PDF.js `readPage` → `SteelReader.build` → `MemberModel.build`/`resolve` path with the embedded production weight table and entity-attributed review signals |
| `lab/metrics.cjs` | Deterministic optimal one-to-one matcher, metric definitions, matched-only and end-to-end denominators, review/abstention scoring and diagnostics |
| `lab/benchmark.cjs` | Corpus runner, JSON/Markdown reporters, `--out` and `--check` CLI |
| `lab/generate.cjs` | Writes generated PDFs and manifests to a directory for inspection or loading into PlanFlow |
| `tests/lab.cjs` | Determinism, manifest, real-import, metric-tampering, fault-injection and baseline-reproduction tests |
| `tests/browser.cjs` | Includes generated-fixture browser checks comparing benchmark review signals with the real verification queue and exported review status |

The production browser application remains static and no-build. The lab scripts are Node tools that use the vendored `pdf-lib.min.js`, `pdf.min.js`, `pdf.worker.min.js`, `steel.js` and `member.js`; they are never loaded by `index.html` or `combine.html`.

## Fixture corpus and seeds

Each fixture is deterministic for its tier and seed: the same seed reproduces identical PDF bytes and an identical manifest. Different seeds vary project identity, positions and dimensions while preserving tier intent.

| Fixture | Tier | Seed | Focus |
| --- | --- | --- | --- |
| `clean-01` | clean | `61001` | Beam plans, columns, extracted levels, resolved detail reference, negative abstentions |
| `clean-02` | clean | `61002` | Same clean tier with different seeded sections/lengths |
| `realistic-01` | realistic | `62001` | Multiple sheets, varied scale, datum levels, rotated/split references, explicit and leading-dash quantities, TYP note, detail-only steel, duplicate printed sheet IDs, missing target reference |
| `realistic-02` | realistic | `62002` | Same realistic tier with different seeded lengths/sections |
| `adversarial-01` | adversarial | `63001` | Conflicting tags on one beam, unsupported section, ambiguous repeated explicit callouts, unlabeled line, incompatible datum levels, competing geometry, partial/unrecognized text, missing/ambiguous references, duplicate views, detail-only steel |
| `adversarial-02` | adversarial | `63002` | Same adversarial tier with different seeded lengths and competing geometry |

Generation is seeded with a small deterministic PRNG in `lab/generator.cjs`. PDF metadata dates are fixed to the epoch so byte output is reproducible.

## Ground truth manifest

Every fixture returns `{id, tier, seed, filename, manifest, bytes}`. The manifest separates page evidence visible to a human or parser from generator truth:

- `visible`: sheets, raw callout texts and locations, drawn geometry lines, elevation labels, reference labels and notes present on the page.
- `truth`: expected sheet identities/titles/scales/views, individual physical members, unresolved quantity groups, levels, reference resolutions, review conditions and deliberate abstentions.
- `truth.members`: expected located physical candidates with kind, section (`acceptableSections` for visible conflicts), quantity, geometry/length, measurable flag, independent catalog `lbPerFt`, expected draft weight, source location, expected review reasons and visible callout evidence.
- `truth.quantityGroups`: expected unresolved groups with reason (`explicit-quantity`, `typ-note`, `ambiguous-quantity`, `unordered`/`unlabeled-beam`, `detail-only`), conservatively nullable quantity where the page is genuinely ambiguous, location, length when applicable and expected review reasons. Quantity groups are scored separately and never counted as physical members.
- `truth.levels`: expected type, value in feet, datum, label and location.
- `truth.references`: expected view, target sheet, bad-status code and destination page.
- `truth.reviewConditions`: expected reviewable conditions with anchors, entity identities or reference keys.
- `truth.abstentions`: deliberate negative expectations such as general-note dimensions, grid bubbles without view titles, detail-only steel, partial/unrecognized text and quantity-only groups.

Catalog weights in the manifest are independent known values for the limited fixture sections (`W12X26`, `W14X22`, `W16X26`, `W18X35`, `W24X55`, `HSS4X4X1/4`, `HSS6X6X1/4`); unsupported `L4X4X1/4` and `2L4X4X1/4` truth weights are null.

## Scoring and denominators

Rules are fixed before scoring and live in `lab/metrics.cjs` and each manifest's `scoring` block.

- **Matching**: deterministic one-to-one matching per page or key bucket using maximum-cardinality assignment followed by minimum total assignment error with deterministic tie-breaking. It never uses expected section labels to pair items, so swapped or wrong sections cannot be concealed by matching to a different member. Eligible pairs must be within `72` display points (location or geometry midpoint). Members are matched only to expected members; quantity groups only to expected quantity groups.
- **Recognition**: precision = `matched / predicted`; recall = `matched / expected`. Missed expected items and false-positive predictions are always counted and listed, including unsupported or failed imports.
- **Classification, geometry and orientation**: matched members are scored explicitly on `kind` (beam/column/plate), geometry/line association against the expected acceptable line set within `8` display points, and line orientation (`horizontal`, `vertical`, `angled`). A wrong parallel line is incorrect even when section, length and calculated weight agree. Ambiguous competing-line truth is only geometry-correct when the expected line set is associated, not when a single confident line is chosen.
- **Matched-only versus end-to-end denominators**: matched-only attribute accuracy is over matched entities. End-to-end accuracy is over every expected entity; missed expected items remain in every evaluable attribute denominator and count as not measured/correct. Thus an omitted measurable member lowers end-to-end length coverage and weight completeness even if matched-only coverage stays 100%.
- **Section, quantity, reason and physical-location attributes**: section compares normalized values against `acceptableSections`; quantity compares exact integers only when expected quantity is known; quantity-group `reason` compares the group reason string; quantity-group location compares the predicted anchor against expected within `2` display points; quantity-group `physicalLocation` compares whether a physical location is claimed. Reason, location and physical-location claims are scored independently of quantity. Null/ambiguous expected values are excluded only from that accuracy cell, never from recognition counts.
- **Length**: measured over expected matches marked measurable with drawn geometry; tolerance `0.02` ft. Matched-only coverage is `measured / measurable matches`; end-to-end coverage is `measured / all expected measurable`. Mean and maximum absolute errors are reported on measured matches. Columns without user-confirmed levels are not treated as measurable lengths.
- **Weight**: compared against independent expected draft weight with tolerance `1` lb or `0.1%` of expected, whichever is larger. Matched-only and end-to-end denominators expose known-expected counts, predicted counts, completeness, missing weights and unconfirmed weights computed where truth expects none.
- **Aggregation**: count and absolute-error sums add across fixtures; maximum length/weight/location errors use MAX across fixtures, not SUM. Mean errors are total absolute error divided by total measured denominator (denominator-weighted). Ratios and errors are null when the denominator is zero.
- **Levels**: location-matched one-to-one per page; type, value within `0.02` ft and datum must all match.
- **References**: keyed by page + view + normalized target sheet; bad-status code and destination page must match. An unresolved expected reference is correct only when the predicted bad code matches and no confident target is exposed (`targetPage` is null and status is not resolved). Exposed confident targets are counted separately (`targetExposed`).
- **Sheets and views**: sheet printed ID, title, scale, plan classification and duplicate-ID behavior are compared per page; views are matched by page and view number plus location with titles compared.
- **Review capture**: production review signals are derived from production pipeline outputs (`steel.audit`, row flags, member/group unresolved and reason states, and bad navigation links) and enriched with model entity/occurrence identity where available. Expected review conditions are matched by page, kind, reference, affected entity/occurrence or anchor evidence. The report also lists unmatched predicted signals.
- **Silent errors**: scope is matched incorrect entities, false-positive predictions and missed expected entities across members and quantity groups. An incorrect result is cleared only by a predicted review signal of the relevant expected finding kind attributed to the same member/group, sharing occurrence identity, or anchored within `32` display points of the item's effective evidence (location or geometry line). Signals of another kind, attributed to another entity, or merely nearby (for example inside the older 120-point review radius) do not clear an error. Silent omissions are missed expected items without relevant evidence-matched signal. Counts are broken down by area (`members`, `quantityGroups`).
- **Abstentions**: negative expectations are checked against predicted members/groups, levels or views near the anchor/value. A deliberate abstention fails if the parser emits the forbidden entity.

Tolerances and rates in the baseline report show numerators and denominators explicitly.

## Metric hardening revisions (Mission 02)

The original lab baseline used greedy nearest-neighbour matching, summed per-fixture maximum errors during aggregation, reported only matched-only attribute denominators, ignored wrong-line geometry when other attributes agreed, let unresolved references pass without checking exposed targets, and treated any nearby review signal of an allowed kind as clearance. These were corrected without changing the production parser:

1. **Aggregate maximum errors** now combine with MAX across fixtures, means remain denominator-weighted, and zero denominators produce `null` rather than misleading zeros (for example empty quantity-group error cells and empty predictions' maximum error).
2. **Physical member correctness** now scores classification, geometry/line association and orientation explicitly. The honest baseline exposes one additional weakness not previously visible: member geometry/line association is `16/18` (88.9%) because the two adversarial competing-line fixtures report one confident line where two lines compete. Section, quantity, length and weight still read 100%, which is exactly why the new association metric matters.
3. **Complete denominators** add end-to-end cells beside matched-only cells. The current baseline has no misses, so matched-only and end-to-end rates coincide for length (`16/16`) and weight (`14/14`); deliberate omission tests prove omitted measurable members lower end-to-end length coverage and weight completeness.
4. **Silent-error attribution** now requires finding-kind relevance plus entity/occurrence/evidence attribution. The baseline silent total stays `2` (the two competing-geometry wrong results), but the definition is now explicit and fault tests prove nearby unrelated signals no longer clear errors. Silent counts are also broken down by members and quantity groups.
5. **Optimal matching** replaces greedy nearest-neighbour selection. It maximizes valid one-to-one matches then minimizes assignment error deterministically and never pairs by expected section. Baseline matched counts are unchanged (`32/32` members, `14/14` groups), while fault tests reproduce greedy failure scenarios.
6. **Reference and quantity-group semantics** reject unresolved references that expose confident targets (`0/10` exposed in the current baseline, so reference correctness remains `16/16` while fault tests show an exposed target now fails), and add independent quantity-group reason (`14/14`), location claim (`14/14`, mean/max `0.15/0.37` pt) and physical-location claim (`14/14`) accuracy. These pass in the honest baseline and are independently fault-tested.
7. **Browser verification** adds generated-fixture tests that compare benchmark review signals with the real verification queue (`checks()` and rendered queue), reconciliation/audit CSV statuses, and the shared review miss for `ambiguous-geometry`. One UI difference remains visible: the benchmark's `ambiguous-level-proposal` signal comes from row proposal data while the verification queue represents the column issue under its column check rather than a separate proposal item.

## Baseline results (v0.6.0)

From [`docs/benchmarks/v0.6.0-baseline.md`](benchmarks/v0.6.0-baseline.md) and the JSON twin:

- **Sheets / views**: 18/18 sheets matched with correct printed IDs, titles and scales; 10/10 views matched with titles.
- **Callouts**: precision 48/54 predicted (88.9%), recall 48/48 expected (100%).
- **Identified members**: precision 32/34 predicted (94.1%), recall 32/32 expected (100%); classification 32/32, geometry/line association 16/18 (88.9%, 18 present), orientation 18/18, section 32/32, quantity 32/32, matched-only and end-to-end measurable length 16/16 (coverage 100%, mean/max error 0), matched-only and end-to-end known weight 14/14 plus 2 unconfirmed weights on conflicting sections.
- **Unresolved quantity groups**: precision 14/18 predicted (77.8%), recall 14/14 expected (100%); reason 14/14, location claim 14/14, physical-location claim 14/14, section 12/12, quantity 12/12, length 8/8, weight 6/6.
- **Levels**: 16/16 correct with types, values and datums.
- **References**: recall 16/16 and expected correctness 16/16, unresolved confident targets exposed 0/10, but precision 16/24 (66.7%) because of spurious parser references.
- **Review capture**: 48/50 expected conditions captured (96.0%), against 69 predicted signals with 21 unmatched signals.
- **Abstentions**: 18/20 passed (90.0%).
- **Silent extraction errors**: 2 wrong results unflagged across members (2/0/0) and quantity groups (0/0/0), plus 0 unflagged false positives and 0 unflagged omissions.

## Confirmed parser weaknesses in the baseline

These are observations from the baseline, not parser changes made for the lab:

1. Elevation labels such as `T/FTG 100'-0"` create spurious unresolved slash references (`T/FTG100`) on every level page: 8 false-positive references across the corpus, reducing reference precision to 16/24 while expected references still resolve correctly.
2. Partial text `HSS6X6X` is parsed as an `HSS6X6` beam member with missing weight instead of staying an audit-only partial callout: 2 member false positives and 2 abstention violations (one per adversarial fixture).
3. In an overlapping conflicting tag pair on one line (`W16X26` and `W14X22`), the duplicate second size leaks into a zero-quantity detail-only group in addition to the conflict flag: 2 quantity-group false positives.
4. A callout between two competing parallel beam lines produces a member on one line plus an unlabeled-beam group on the other, with no geometry-ambiguity review signal: 2 quantity-group false positives, 2 missed `ambiguous-geometry` review conditions, 2 silent unflagged wrong results (weight computed despite ambiguous association) and member geometry/line-association accuracy 16/18 because one line is confidently chosen from the competing pair.
5. Review signal noise (21 unmatched signals) includes missing-weight findings on detail-only unsupported steel and audit anchoring on shared rows that can attach a multiplied-callout note to the first occurrence on the sheet.
6. On conflicting section labels, the predicted member still computes weight from the default first section tag; the conflict flag prevents a silent error but the weight remains unconfirmed (2 unconfirmed weights).

## Reproduction commands

Run the default corpus benchmark (prints Markdown):

```bash
node lab/benchmark.cjs
```

Write or refresh the committed deterministic baseline reports:

```bash
node lab/benchmark.cjs --out docs/benchmarks
```

Verify the committed baseline matches the current pipeline:

```bash
node lab/benchmark.cjs --check
```

Generate PDFs and manifests for inspection or loading into the browser app:

```bash
node lab/generate.cjs --out /tmp/planflow-accuracy-lab
node lab/generate.cjs --tier clean --seed 61001 --out /tmp/planflow-accuracy-lab
```

Load a generated PDF through PlanFlow's normal file picker or by placing it under a served directory; generated manifests remain separate from the application and are not linked to extraction state.

Run the lab and existing test suites:

```bash
node --test tests/regression.cjs tests/member.cjs tests/shop.cjs tests/export.cjs tests/lab.cjs
node --test tests/browser.cjs
```

## Synthetic-to-real limitations

- The corpus is small, handcrafted and synthetic. It covers common PlanFlow patterns and deliberate edge cases, not the long tail of real CAD exports.
- Fixtures use a single embedded Helvetica-like font, horizontal/90-degree text, fixed page size, synthetic title blocks and deterministic geometry; real drawings may use SHX/rotated runs, multiple view scales, xrefs, clipped text and varied page sizes.
- Fixture layouts deliberately place callouts within PlanFlow's association distances so the clean tier tests intended baseline behavior; adversarial tiers expose known gaps but do not replace real-project validation.
- Production review signals are derived from the core build/model/audit/navigation structures in Node rather than by driving the browser verification DOM; representative browser tests compare those signals with the real queue and exported statuses, but they are not an exhaustive UI equivalence proof. In particular, `ambiguous-level-proposal` is carried in row proposal data and surfaced under column review rather than as a distinct verification-queue kind.
- Only the limited sections used by the fixtures are present in the independent catalog truth. OCR, scanned drawings, per-view scale calibration, 3D/XYZ and Advance Steel export remain out of scope.
- Baseline numbers are not thresholds or accuracy guarantees; future parser changes should be compared transparently against the committed baseline and updated when fixtures or truth change.
