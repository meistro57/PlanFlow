# Member model (v0.6.0)

PlanFlow's structural-plan workspace builds a derived, versioned model before any totals are shown. The model is deterministic for a given PDF and edit state; only edits and migration metadata are persisted in `localStorage`.

## Schema

```
{
  schema: 'planflow.member-model',
  version: '0.6.0',
  occurrences: [Occurrence],
  members: [Member],
  quantityGroups: [QuantityGroup],
  rows: [RowLink],
  levels: [LevelFact],
  levelGroups: [LevelGroup]
}
```

Persisted edit state lives under `ed['~model']`:

```
{
  schema: 'planflow.member-model',
  version: '0.6.0',
  migratedFrom: '0.5.2' | '0.6.0',
  members: { [memberId]: { lo, hi, ded, f, q, z, k, st, re } },
  groups: { [groupId]: { f, q, z, k, st, re } },
  review: [ReviewItem],
  migratedRows: { [legacyRowKey]: targetId },
  levelsMigrated: { [oldLevelKey]: newLevelKey },
  _migrated: true
}
```

Original v0.5.2 keys are retained. When migration first sees a v0.5.2 state, a shallow copy of the original keys is preserved under `ed['~legacyEd']`.

## Record roles and invariants

- **Occurrence** (`occ|page|kind|size|x|y`): one drawing callout occurrence. It is evidence, not proof of a physical member, and retains source page, sheet, box, original text, explicit quantity and provenance.
- **Member** (`mem|page|kind|size|x,y|index`): one individual physical member candidate. Created only for a callout occurrence that identifies a single candidate location/geometry. Columns with three identical HSS callouts at different locations become three members with durable document-local IDs. Members carry source evidence, location, geometry when known, orientation, measured/estimated length, section, quantity and review status.
- **QuantityGroup** (`qg|page|kind|size|x,y|seq`): an unresolved quantity group such as `(4) W16X26` on one line, ambiguous repeated callouts, typed/TYP notes, headers or detail-only references. Groups never invent physical locations (`physicalLocations: false`); an explicit callout quantity is preserved with its parsed quantity and provenance. A group stores any source geometry only as evidence.
- **RowLink**: maps each draft row to its member and/or quantity-group targets so row-level controls, callouts and aggregates reconcile without double counting.
- **LevelFact / LevelGroup**: every elevation occurrence stays attached to its sheet, page, coordinates, original text, datum, semantic type, local label and confirmation state. Grouping keys include `rounded feet | type | datum | local label`, so equal numeric elevations with different datums, types or local names never merge silently. Compatibility rejects different known datums, a known datum paired with an unknown one, and unconfirmed levels.
- **Aggregate**: totals are computed from resolved members and quantity groups (plus any explicitly grouped row override). Weight is `catalog lb/ft × resolved length × quantity`; quantity groups and members are mutually exclusive for a row occurrence. Grouped non-column row edits for quantity, section, classification and length update resolved overrides, summaries, schedule/reconciliation/takeoff exports and reload state consistently.
- **Explicit clears**: a present-but-empty edit field is an explicit clear and wins over retained legacy row values; it never falls back to a migrated assignment or deduction.
- **Verification**: verification decisions are keyed per individual finding. Verifying one member finding does not mark the whole member or unrelated member findings verified.

## Length basis

A level-derived column length is labelled `estimated-bearing-difference` and always carries `fabrication: false`. It is never presented as a fabrication cut length. Manual member lengths are `manual-length`; measured beam lengths are `measured`; guessed geometry is `estimated`. Status text in the schedule, steel list and exports preserves this distinction.

## Migration

`MemberModel.migrate(ed, model)` is idempotent and conservative:

- Single-target legacy column row edits copy into the member/group edit record; the original key remains.
- A legacy row edit mapping to more than one individual member (for example one grouped HSS column row that now represents three located columns) is **not** distributed. The original row key and fields stay intact and a `legacy-ambiguous-assignment` review item blocks those members until a reviewer resolves them.
- Legacy level confirmation/override keys (`feet|type|datum`) map to the new key only when exactly one extracted group matches. Multiple matches produce a `legacy-ambiguous-level` review item and remain unapplied.
- Saved lower/upper level references that point at legacy extracted level IDs (`g` plus the old `feet|type|datum` key) are remapped to the label-aware level IDs when exactly one extracted group matches. References matching multiple named level groups are not guessed; they stay unapplied and produce a `legacy-ambiguous-level-reference` review item. Original row keys and the `~legacyEd` snapshot remain untouched.
- Later loads skip re-migration once `_migrated` is set; legacy level-ID repair still runs idempotently for already-migrated state.

## Scope boundaries (v0.6.0)

No automatic grid recognition, XYZ coordinate calibration, cross-floor matching, 3D visualization or Advance Steel export. Those remain future missions; this model is the reliable local foundation.
