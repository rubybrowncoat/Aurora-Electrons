# Guide and tooltip coverage inventory

Generated 2026-11-12. Living checklist for the contextual-guide + unified-tooltip migration. Council handoff: local://ae-contextual-guide-council-handoff.md (rev #2046).

## Scale (council counts)
- Routes: 28. Section panels: 155.
- Legacy bottom usage blocks: 129 `.panel-foot` + 10 other foot/limits blocks = 139.
- Vuetify tooltips: 33.
- Native title attributes: 86 static + 137 bound = 223.
- Provenance mark usages: ~745 in 56 files (one shared component).
- Table-column hint definitions: ~140 (≈105 generated in utilities/*.js).
- Check scripts tied to footers: 22.

## Slice ownership

Only root edits this index. Each feature owner edits its own coverage section and JSON shard; touching another slice's files rejects its patch. Every drained allowance must be removed; the check rejects stale entries as well as new patterns.

- [Slice A](guide-coverage/A.md) — `src/renderer/utilities/guide/legacy-debt/A.json`
- [Slice B](guide-coverage/B.md) — `src/renderer/utilities/guide/legacy-debt/B.json`
- [Slice C](guide-coverage/C.md) — `src/renderer/utilities/guide/legacy-debt/C.json`
- [Slice D](guide-coverage/D.md) — `src/renderer/utilities/guide/legacy-debt/D.json`
- [Slice E](guide-coverage/E.md) — `src/renderer/utilities/guide/legacy-debt/E.json`
- [Slice I](guide-coverage/I.md) — `src/renderer/utilities/guide/legacy-debt/I.json`

## Drain scoreboard after S0

Raw Vue-template occurrences; component heading props are included in the title columns and the sanctioned shared primitive is included in `<v-tooltip>`. Those permanent exceptions are documented individually by `scripts/check-help-coverage.js`, not staged debt. Canvas data readouts and ordinary cut-text reveal retain their documented adapters. Route/context-to-shard membership is listed in each linked section and its machine-readable shard.

| Slice | Debt entries | Drained entries | `.panel-foot` | `data-*-foot/limits` | `<v-tooltip>` | `title=` | `:title=` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| A | 25 | 0 | 22 | 0 | 3 | 13 | 26 |
| B | 21 | 0 | 15 | 6 | 23 | 2 | 31 |
| C | 25 | 0 | 27 | 3 | 2 | 15 | 29 |
| D | 16 | 0 | 14 | 5 | 1 | 41 | 21 |
| E | 12 | 0 | 36 | 0 | 2 | 10 | 12 |
| I | 13 | 0 | 10 | 0 | 2 | 3 | 12 |
| Total | 112 | 0 | 124 | 14 | 33 | 84 | 131 |
