# calculation

Computed fields: lookups, rollups, counts and formulas. Start at `recalculate.ts`.

| File | Job |
|---|---|
| `recalculate.ts` | `recalculate` after a change of records; `recalculateFields` for new formulas and the clock |
| `affected.ts` | Which fields to work out again after tables or fields changed |
| `clock.ts` | `recalculateByClock`: what changes only because time passes. `recalculatePeople`: after someone got another name |
| `slices.ts` | Both for large tables, without making anyone wait. `calculateAll`: a whole new base, each cell once |
| `calculators.ts` | One cell of a formula, rollup, lookup or count |
| `addresses.ts` | Buttons of a page that open an address: checked, and worked out while reading |
| `plan.ts` | Compiled formulas, order and time dependence of all fields of a base, once per version of the schema |
| `dependencies.ts` | Which field needs which, order of calculation, circles |
| `values.ts` | A cell as a formula sees it, and its type |

Rules
- Runs inside the transaction of the change, on the `Stage`. No SQL here.
- Fields are worked out in one fixed order, needed ones first, so each cell is worked out at most once per change.
- A chain stops where a value stays the same. Exception: fields that show names (links, options, people) pass a change on although their IDs stay the same.
- Lookups, rollups and counts see all linked records; who may see the result is decided when reading (decision 002).
- A formula, lookup or rollup works with at most 10,000 items (`MAX_LIST`). Above that the cell says so. Counts have no limit.
- A formula that can't be calculated shows an error in its cell and never blocks saving. An unexpected error of our own code does block it.
