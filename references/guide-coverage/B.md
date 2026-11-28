# Slice B inventory: guide and tooltip coverage

> Status (2026-11-26): Slice B is completely drained (0 of 21 legacy-debt entries remaining). Pilot pages (`/minerals`, `/notebook`, `/habitability`) landed in `AE-GUIDE-03`; `/mineral-outlook` (`MineralSupply`, `DeficitSites`) and `/colony-outlook` (`ColonistFloor`) landed in `AE-GUIDE-04`.

Stage 1 of the contextual-guide and unified-tooltip migration for Mineral Breakdown (`/minerals`), Mineral Outlook (`/mineral-outlook`), Notebook (`/notebook`), Colony Outlook (`/colony-outlook`) and Colonization Planner (`/habitability`). Base: `feature/contextual-guide` at 94e45b0 (foundation F0). No source file was edited. Index of all slices: `references/guide-coverage.md`. Council handoff rev #2046 is the contract; the prototype is an interaction reference only.

This file is a migration and verification checklist. Every row names the file and line it quotes, its content class and the panel it belongs to, and the disposition with the code path or export that proves or disproves it. Line numbers are those of base 94e45b0.

## Panel-scoped reading (owner direction; supersedes the page-scoped reading of the brief)

Guidance is panel-scoped, not page-scoped. The composable-sections backlog items (AE-163-01 to AE-163-05 in `docs/plans/backlog/detailed/RELEASES.md`: section identity and hosting contract, curation on the page, a Sections panel, custom pages mounting sections at four widths, export and import) make the panels below sections that a custom page can mount in any combination. A page-wide guide and a minimizable page-level dock cannot survive that change. Reading rules used in every row of this file:

- Each explanation belongs to its panel. No page overview topic, page-wide tour step or page-introduction copy is proposed anywhere. Where a panel's explanation seems to need page context, the need is recorded as a question (Q10 to Q17), not decided.
- The per-panel structure stays as briefed: panel, existing bottom text, intended use, controls, prerequisites and data sources, data states, tooltip surfaces, per-sentence disposition.
- Toolbars, stat-tile rows, the Colonization Planner menus and its view row are page-level controls, not panels. Their headings carry the tag `[page-level]`. The home of their explanation is `pending design`; the section "Page-level controls and the panels they scope" records which panels each control changes.
- An explanation used by several panels is listed in "Explanations shared by several panels" with every panel named. Nothing there is decided: whether a shared explanation has one shared home or a copy per panel is the case a panel-scoped model has to solve.
- `pending design` marks every item whose right home (guide, tooltip, popover, or the vessel that carries a panel's guidance once panels are composable) depends on the final design. A design review settles that after the foundation and the pilots. The destination codes in the tables describe a content class (see Conventions), not a vessel.
- Anchor ids and the section groupings named in this file are candidates for panel identity only; the section-identity item may replace them.

## Counts

Measured from the row identifiers below and from the templates at base 94e45b0.

| Item | Count |
|---|---|
| Inventory units | 36: 25 panels and 11 page-level surfaces |
| Panels | `/minerals` 7 (MN-P3 to MN-P9); `/mineral-outlook` 7 (MO-P3 to MO-P9; the dialog MO-P8 is folded into the focus outlook); `/notebook` 4 (NB-P1 to NB-P4); `/colony-outlook` 4 (CO-P3 to CO-P6); `/habitability` 3 (HB-P6 to HB-P8) |
| Page-level surfaces | MN-P1 and MN-P2; MO-P1 and MO-P2; CO-P1 and CO-P2; HB-P1 to HB-P5 |
| Footer blocks | 18 holding 168 sentence rows: `/minerals` 6; `/mineral-outlook` 5 (three on the page, MineralSupply, DeficitSites); `/notebook` 2 (list note limits, ChangeDigest); `/colony-outlook` 4 (three on the page, ColonistFloor); `/habitability` 1 (ColonyWorksheet) |
| Menu caption blocks | 3 holding 13 sentence rows (HB-P2 to HB-P4) |
| Other explanatory string rows | 131 (about 175 literal strings once the ×N families expand) |
| Tooltip rows | 56 |
| Template tooltip surfaces | 23 `<v-tooltip>` tags (minerals 6, mineral-outlook 1, habitability 14, BodyDetail 1, DeficitSites 1) and 33 native `title` attributes (2 static, 31 bound; minerals 19, mineral-outlook 2, notebook 1, colony-outlook 3, habitability 3, BodyDetail 4, ColonyWorksheet 1); plus 11 generated tile titles (MN 3, MO 4, CO 4) and 3 chart-tooltip callbacks |
| Reachable without a pointer | none of the 33 native titles; 7 of the 23 `<v-tooltip>` tags have a focusable activator; 5 `<v-tooltip>` tags have a visible cue (MN-T09, MO-T01, HB-T02, HB-T13, HB-T14). The Master list names the glyph-only meanings |
| Strings judged wrong | 10: footers MN-F1.7 and MO-F3.3, and eight pilot statements (MN-W01, MN-W02, MN-W04 to MN-W09). MN-W03 is an omission and MN-W10 is imprecise |
| Strings judged imprecise or ambiguous | about 25, listed under "Imprecise, incomplete or ambiguous sentences" |
| Debt shard | 21 entries, 77 occurrences |

Per route:

| Route | Units (panels + page-level) | Footer sentence rows | Caption sentence rows | Other string rows | Tooltip rows | Pilot-wrong rows |
|---|---|---|---|---|---|---|
| `/minerals` | 9 (7 + 2) | 57 | 0 | 43 | 19 | 11 |
| `/mineral-outlook` | 9 (7 + 2) | 47 | 0 | 19 | 8 | 0 |
| `/notebook` | 4 (4 + 0) | 13 | 0 | 22 | 1 | 0 |
| `/colony-outlook` | 6 (4 + 2) | 44 | 0 | 22 | 6 | 0 |
| `/habitability` | 8 (3 + 5) | 7 | 13 | 25 | 22 | 0 |
| Total | 36 (25 + 11) | 168 | 13 | 131 | 56 | 11 |

Differences from the seed sentence file: 33 native titles measured where 36 were seeded (the difference was not traced); 18 footer blocks where 17 were seeded (ColonistFloor is the extra one). Footer rows above exclude the three caption blocks, which are menu text, not footers.

## Conventions

Destinations:

| Code | Meaning |
|---|---|
| CARD | Content layer: first layer of the panel's own guidance (purpose or instruction). Vessel and presentation: pending design. |
| DETAIL | Content layer: second layer of the panel's own guidance (derivation, provenance, column meaning). Vessel and presentation: pending design. |
| TIP | Content class: short help on one control or cell (one line, one fact). The shared help primitive is the working assumption; pending design. |
| POP | Content class: longer reference opened by a visible control. Pending design. |
| KEEP | Stays visible on the page. Wording kept unless marked KEEP*. |
| KEEP* | Stays visible, but the wording must change because the present text is wrong or ambiguous. |
| DEL-WRONG | Deleted because the code contradicts it. |
| DEL-DUP | Deleted because the same fact stays visible elsewhere (row text, notice, option note, another panel). |
| PENDING | The right home depends on the final design: guide, tooltip, popover, or the vessel that carries a panel's guidance once panels are composable. The row records the content and what it depends on. On page-level surfaces the content class is written inside the code, for example PENDING (DETAIL). |

Disposition rule applied to every footer: purpose and instruction go to the first layer of the owning panel's guidance; derivation and provenance go to its detail layer; a limitation, unknown-versus-never-zero rule, cap, hypothetical or estimate label, data-quality notice or unsupported-state notice stays visible; a mixed paragraph is split. When a visible row, chip or notice already carries the specific limit, the general sentence about it moves to DETAIL and the visible notice stays.

Row IDs: `<route>-F<n>.<m>` is sentence m of footer n; `<route>-S<nn>` is another explanatory string (caption, notice, hint, generated note, state text); `<route>-T<nn>` is a tooltip surface. Route prefixes: MN `/minerals`, MO `/mineral-outlook`, NB `/notebook`, CO `/colony-outlook`, HB `/habitability`. A cell marked ×N covers N literal strings of one family and counts as N.

"Shown" values: visible (always on the page), visible when (conditional text), menu (visible once the menu or dialog is opened), hover (reachable only by pointer hover on a native title or tooltip), icon-only (control or glyph whose only text is hover-only).

Voice and identifier policy for the later stage (from the foundation gate): card prose is impersonal, never names a code identifier, never interpolates a race figure, and never repeats a visible notice or footer string; every `legacy-debt` allowance needs a reason; every card anchor needs an element and every anchored element a card; every topic factory covers populated, empty, filtered-empty, insufficient-data and unavailable (anchored cards read "Not on this screen" when the element is absent).

## Inherited from F0 (not defects of this slice)

- `/minerals` pilot at base: seven cards and eight anchors, no detail layer. The seven cards belong to the toolbar (a page-level control, MN-P1), By mineral (MN-P3), Deposits (MN-P5), Colonies (MN-P8), Candidates (MN-P6), CMC by system (MN-P7) and Policy (MN-P9). Residue inherited and described here, not decided:
  - Map panel with no card: belongs to MN-P4 (Deposits by system map). Its anchor `minerals.map` sits at base line 118 and root removes it in the repair stage. Content available for a card: the click instruction (MN-S32), the key (MN-S31, MN-S33) and the position note (MN-S30). Whether and how the panel gets guidance is pending design.
  - Two renamed strings, card title "Mining locations" and subtitle "Mineral breakdown / Deposits to mine, and stock against reserves and queues in each colony." (MN-W11): gate fixes, not final copy. They name a page topic and span Deposits (MN-P5) and Colonies (MN-P8), so no single panel owns them (Q13).
  - Four layout gaps from the narrow-viewport guide smoke (measured then with the since-retired guide mode, `SMOKE_GUIDE=1 SMOKE_VIEWPORTS=1280x720`): the exact items arrive with the new base. Each is assigned to its own panel when received; presentation stays open.
  - Six footers: By mineral (MN-P3), Deposits (MN-P5), Candidates (MN-P6), CMC by system (MN-P7), Colonies (MN-P8), Policy (MN-P9). Each moves with its panel.
  - The inline `guideTopics` array (`minerals.vue:688-710`) holds two page-level topics wrapping per-panel cards. It must move to an importable module; its structure is pending design.
- The pilot cards contain statements the code contradicts (see "Pilot card corrections" under `/minerals`); these are listed as DEL-WRONG and rewritten, never carried over.
- Base `ProvenanceMark` still renders a native title with `role=img`; the repaired version moves it to the shared tooltip. Footers across the slice say "hover its mark"; that wording goes away with the migration.

## Ownership and conflicts to report

| Item | Owner / status |
|---|---|
| `components/colonies/ColonistFloor.vue` | Conflict. `briefs/slices.md` line 16 lists it under slice A; `dispatch/B-task.md` assigns it to integration. It renders only on `/colony-outlook`. Inventoried here (CO-F4, CO-S20 to CO-S24) so the destination decision is made once; edit ownership needs root's answer. |
| `components/notebook/WorldTags.vue` | Slice I (shared with `/map`). The Body tags panel anchor and card live on `/notebook`; the component's own text stays with I. |
| `components/exploration/SystemMap.vue` | Slice D. Its hover title and zoom buttons are outside this slice. |
| `StatTiles`, `LoadState`, `PageLink`, `ProvenanceMark` | Slice I / S0. Tile `title`, `selectTitle` and compact-note titles are native hover text from this shared component; page-side `title` values (generated) are inventoried per page. `PageLink` puts a native title on every icon link. |
| `components/planner/MissionBriefPanel.vue` | Not rendered on any slice B route (imported only by `/propulsion`). Out of scope. |
| `components/planner/BodyDetail.vue`, `ColonyWorksheet.vue` | Rendered only on `/habitability`. In scope. |
| Chart canvas readouts (`chart-canvas` tooltip callbacks) | Canvas-readout exception: aligned by tokens only, owned by I. Listed per page for completeness. |

Checks that anchor on the present footer or title text and must be retargeted when the text moves (record only; none was run): `check-economy-notes` (91 title references), `check-colony-worksheet`, `check-cmc-longevity`, `check-cmc-summary`, `check-mine-bootstrap`, `check-mineral-supply`, `check-shipping-runway`, `check-civilian-tariffs`.

Debt-shard counts (`legacy-debt/B.json` in the repaired foundation, 21 entries) are reproduced below and match the template counts measured here: footer markers 6/3/3/1/1/1/1/1/4 (`.panel-foot`, `data-*-limits`), `<v-tooltip>` 6/1/0/0/14/1/1/0/0, native `title` 19/2/1/3/3/4/1/0/0 (minerals, mineral-outlook, notebook, colony-outlook, habitability, BodyDetail, ColonyWorksheet, MineralSupply, DeficitSites tooltip 1). BodyDetail's four footer-marker hits are `data-limits` test hooks on the limits table, not a usage footer; BodyDetail has no `.panel-foot`. ColonistFloor has one `.panel-foot` and no allowance entry.

---

# /minerals (Mineral Breakdown)

Source: `src/renderer/pages/minerals.vue` (template lines 1-564). Panels: toolbar with Options menu, stat tiles, By mineral, Deposits by system (map), deposits table, Civilian mining candidates, Civilian mining by system, Minerals in the colonies, Civilian mining policy: 9 inventory units, 7 of them cards with `data-summary` today.

Topic grouping, section identity and presentation are pending design; no topic grouping is proposed. Anchor ids below are candidates for panel identity only (the section-identity work may replace them): the frozen ids are reused, and the candidates panel keeps `minerals.orbital` because the id is frozen, though it names civilian mining complex candidates (open question Q4). The map panel needs `minerals.map` restored (line 118). The stat tiles are a page-level surface (MN-P2): each tile is self-labelled and its hover-only detail moves to the shared mark (see MN-T01 to MN-T03); whether the tile row has any guidance home is Q11.

Scope behaviour verified in code, which every card must respect: the mineral pick (focus) and the Systems pick/Options change the By mineral, map, deposits, colonies and tile figures; they do NOT change the candidates, systems and policy panels (those read the race's whole body list and colonies regardless of focus, reach and options; `candidateRanking` and `cmcSummary` take no focus argument, `policyRows` is per colony). The pilot toolbar card says otherwise.

## MN-P1 Toolbar and Options menu (`minerals.toolbar`, lines 7-51) [page-level]

Intended use: choose which mineral and which systems the ground, stock and map figures describe, and filter deposits by body kind, accessibility and size. Real controls (as labelled): "Mineral" (select; items "All minerals" plus eleven minerals), "Systems" (select: All known systems, Systems with colonies, Systems with people, Unrestricted systems; disabled while a pick exists), "Picked" chip (appears after a map or deep-link pick; close label "Show every system again"), "Options (n)" menu with "Bodies" radios, "Accessibility from", "Tonnes from", "Reset options".

Inputs and sources: all known systems, colonies, deposits, race rules (orbital mining diameter). Persisted view state (race scope for Systems, options). Deep link may pre-select bodies.

| State | Today |
|---|---|
| populated | Controls live. |
| empty | No dedicated text; selects simply list nothing meaningful (no systems). |
| filtered-empty | The panels below carry the empty text (see MN-P5). Options badge counts active filters. |
| insufficient-data | Orbital limit unknown: Options note "The save records no size limit for the race's orbital miners." (MN-S01). |
| unavailable | Whole page behind the shared capability gate. |
| loading / error | `load-state` at line 4 (loading, failure text from `failedInputsText`, retry). |

Anchor: `minerals.toolbar` on the toolbar container (line 7). Always rendered once `ready`. Conditional reason needed only for the pre-ready state (page not loaded yet: card reads "Not on this screen"). Candidate identity of a page-level control, not a panel.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S01 | 37, 764-768 | "Orbital miners work bodies up to N km across." / "The save records no size limit for the race's orbital miners." | menu | KEEP | Data-state notice (unknown limit). Source `raceRules.MaximumOrbitalMiningDiameter`. Also copied into the Deposits footer (MN-F2.5, DEL-DUP there). |
| MN-S02 | 14-21, 817-821 | Systems select items: "All known systems", "Systems with colonies", "Systems with people", "Unrestricted systems" with subtitles "N systems" ×4 | menu | PENDING (DETAIL) | Labels unexplained on screen. Definitions proven in code: colonies = systems holding a colony of the race; people = a colony with population above 0 (`inhabitedSystemIds`, 809-811); unrestricted = systems without the military-restriction flag (`unrestrictedSystemIds`, 813-815, `FCT_RaceSysSurvey.MilitaryRestrictedSystem`). |
| MN-S03 | 835-846 | Picked chip label ("N bodies", "N systems" above two, else the names) | visible when picked | KEEP | Label is visible; full names are hover-only (MN-T04). |
| MN-S04 | 41-44 | Options fields "Accessibility from" (0 to 1 in steps of 0.1, `ACCESSIBILITY_STEPS` 646), "Tonnes from" | menu | PENDING (DETAIL) | No hint text. Accessibility bands named elsewhere ("0.7 and up", "0.4 to 0.7", "Under 0.4", lines 617-621). Card: options filter the ground counts, the map and the deposits table only. |
| MN-S05 | 642-646 | Body radios: "All bodies", "Only bodies orbital miners can work", "Only bodies too large for orbital miners" | menu | KEEP | Self-explanatory with MN-S01. |

Content outline (page-level controls; home `pending design`, Q10): the mineral and systems picks set which deposits and stock the page shows (the panels they scope are listed under "Page-level controls and the panels they scope"); a map click or deep link replaces the Systems pick until cleared; Options narrow deposits by body size, accessibility and amount. Detail: the three system presets (MN-S02). The candidates, systems and policy panels ignore these picks; whether that fact is stated by the control or by each of those panels is Q10. Not carried: "a pick from the map or a row" (rows set the mineral only).

## MN-P2 Stat tiles (lines 53, 1065-1111) [page-level]

Intended use: four headline figures for the picked scope: "Minerals in the ground" (or "<Mineral> in the ground"), "Best untapped site", "Deposits mined", "Free to move". Tiles are produced by the `tiles` computed.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S10 | 1075-1085 | Note under "in the ground": "N deposits on N bodies in N systems" plus " · N deposits left out for want of an amount or accessibility" | visible | KEEP | Data-quality notice with counts; `unreadable` count comes from `depositReadable`. |
| MN-S11 | 1076-1098 | "Best untapped site" value and note: "potential N of 10" or "N at A", route, "no charted route", " · N deposits not ranked for want of a recorded amount, accessibility or mining" | visible | KEEP | Notice of unranked deposits; counts from `bestSite` (unranked = untapped bodies whose mining is unknown). |
| MN-S12 | 1077 | "No untapped deposit in view has a recorded amount, accessibility and mining to rank" / "Everything in view is mined, or held by aliens" | visible when no site | KEEP | The two empty reasons (`bestMissing`). Proof: `bestSiteResult` returns a result with missing inputs when unranked bodies exist, otherwise none. |
| MN-S13 | 1078, 1094-1098 | "Deposits mined": "N past half and losing accessibility", "None past half yet; accessibility holds", "N deposits with no recorded original amount", "No colony or orbital miner mines here" | visible | KEEP | State text; ties to depletion (`pastHalf`). "Mined" definition is the By mineral rule (MN-F1.3). |
| MN-S14 | 1103-1105 | "N colonies below reserve · N short for their queue · N colonies unknown · a stock or reserve is not recorded" | visible | KEEP | Counts follow `stockState`; the last clause is the unavailable-state notice. |

Tile hover surfaces: MN-T01 to MN-T03 (below). Page-side `title` fields are generated (1086, 1092, 1103); the shared `StatTiles` renders them as native title on the value and has no focus path.

## MN-P3 By mineral (`minerals.by-mineral`, lines 57-115)

Intended use: one row per mineral across the picked systems: what lies in the ground by accessibility band, how many deposits and how many are mined, the best untapped site, what colonies hold and what is free to move, and how many colonies are short or below reserve. Controls: row click or Enter focuses a mineral (a second click clears), link "<Mineral> runway in Mineral Outlook". Columns: Mineral, In the ground, Deposits, Best untapped, In stock, Free to move, Colonies.

Inputs and sources: `FCT_MineralDeposit` (amount, accessibility, original values), colonies (mines, automated mines, complexes, installation gaps), orbital miners, alien colonies, colony stock and reserve, build queues, race rules. Data states: populated; empty ("none mined" per row, dashes with marks); filtered-empty (all zero under options); insufficient-data (dash plus `ProvenanceMark` naming the missing input, "N unknown" colonies, installation gaps leave a body neither mined nor untapped); unavailable and loading and error as MN-P1.

Anchor `minerals.by-mineral` on the card (line 57). Always rendered once `ready`.

Footer sentences (lines 111-114), card `minerals.by-mineral`:

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MN-F1.1 | "Click a mineral to focus the page on it, then click it again to show all minerals." | CARD | Instruction. `setFocus(row.id === focusId ? 0 : row.id)` on click and Enter (line 75). Focus is keyboard reachable (tabindex 0). |
| MN-F1.2 | "In the ground counts deposits in the chosen systems that pass the options, split by accessibility." | DETAIL | Column meaning. Bands `BANDS` (617-621); data from `overviewRows`. |
| MN-F1.3 | "A deposit counts as mined if a colony on the body has mines or orbital miners are there." | DETAIL, KEEP* wording | Incomplete: `mining = Mines + Automines + Complexes x 10 + orbital module count` (907). The text omits automated mines and civilian mining complexes (a complex counts as ten mines), and an orbital miner counts from any fleet with mining modules at the body whatever its damage or crew. Card wording must name all of them. |
| MN-F1.4 | "It is untapped if nobody mines it and no known alien colony holds the body." | DETAIL, KEEP* wording | Incomplete: `untapped` also requires no own colony with unrecorded installations (`InstallationGaps`, lines 941-943). A body with such a gap is neither mined nor untapped; it is counted as unranked (993). |
| MN-F1.5 | "Colonies short counts colonies whose build queues need more than their stock." | DETAIL | `stockState` in `colony-minerals.js` (short when queue needs exceed stock). Short is checked first. |
| MN-F1.6 | "Below reserve counts colonies holding less than the reserve set for them." | DETAIL | Same function: a colony already short is not also counted below reserve; the states are exclusive (order short, exported, below). |
| MN-F1.7 | "A dash is a figure the save does not record, never 0." | KEEP*, DEL-WRONG as worded | Wrong for two cells. The Colonies column shows a dash when no colony is short, below reserve or unknown (line 106): a computed absence of a flag, no unrecorded figure. "Best untapped" shows an unmarked dash when no site exists (95, `bestSiteResult`). Replacement wording: a dash beside a mark is a figure the save does not record; a dash in Colonies means none is flagged. |
| MN-F1.8 | "Hover its mark for what is missing." | DEL-DUP | The mark is the shared help trigger; its own text says what is missing. Where the meaning of a mark is stated is SH02 (pending design). |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S20 | 87 | "N mined" / "none mined" | visible | KEEP | Count beside Deposits. |
| MN-S21 | 92 | "<amount> at <accessibility> · <distance>" / " · route —" | visible | KEEP | Marked dash when no route. |
| MN-S22 | 101-106 | "N short", "N below reserve", "N unknown", "—" | visible | KEEP | Verified against `stockState`. Dash meaning corrected in MN-F1.7. |
| MN-S23 | 60 | Link "<Mineral> runway in Mineral Outlook" | visible when focus | KEEP | Navigation. |

Colony-count tooltips and exact-tonnage titles: MN-T05 to MN-T08.

## MN-P4 Deposits by system map (`minerals.map`, lines 118-131)

Intended use: reading and picking systems on the known-system map. Size encodes tonnes of the picked mineral in the deposits that pass the options and the deposit view, colour the best accessibility among them. Click picks one system; click again clears.

Anchor: `minerals.map` must be restored on this panel (removed by root in the repair stage; present at base line 118). The pilot has no card for this panel. Content available: the instruction MN-S32, with the key MN-S31 and MN-S33 staying visible. Where guidance for this panel sits is pending design.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S30 | 129 | "Positions as on the game's galactic map." | visible | DETAIL | Source `FCT_RaceSysSurvey.Xcor/Ycor` (system map comment, `SystemMap.vue:30`). |
| MN-S31 | 129 | "Size shows the tonnes of <mineral> in the deposits that pass the options and the deposit view; colour, the best accessibility among them." | visible | KEEP | Chart key (legend at 121-125 shows colours only). Proven by `systemDeposits` and band colours. Keep as caption; the card does not repeat it. |
| MN-S32 | 129 | "Click a system to list only its deposits and colonies, and again to show them all." | visible | CARD | Instruction. `selectSystem` toggles; picked systems then drive the Picked chip and disable the Systems select. |
| MN-S33 | 121-125 | Legend "0.7 and up", "0.4 to 0.7", "Under 0.4", "None or out of reach", "Colonies" | visible | KEEP | Key; band colours also used by the By mineral meter (MN-T05). |

SystemMap hover title (`SystemMap.vue:140`) and zoom controls belong to slice D.

## MN-P5 Deposits table (`minerals.deposits`, lines 135-284)

Intended use: choose where to open new mines or send miners. Header toggle "All / Untapped / Mined" with counts, Search ("Body or system"), table select to "Open in Colonization Planner" (selection bar). Columns (`depositHeaders`, 1213-1226): select, Body, then "In the ground" and "Accessibility" with a mineral in focus or a single "Deposits" column (a strip of eleven mineral cells) without focus, then Per mine, Potential, Mining, Worked by, Distance, expand.

Inputs: surveyed bodies and deposits, colonies, orbital miners, race rules (mine production, orbital diameter), jump routes (distance origins), ground survey level. States: populated; empty "No surveyed body has deposits yet."; filtered-empty "No deposits match the systems, options and search."; insufficient-data: alert "N deposits in view have no recorded amount or accessibility and are left out of the figures and tables." with mark (line 150), "+ N deposits not recorded" per body (169), dash with title for potential; unavailable and loading and error as MN-P1.

Anchor `minerals.deposits` (line 135).

Footer sentences (lines 281-283), card `minerals.deposits`:

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MN-F2.1 | "Use it to choose where to open new mines or send miners." | CARD | Purpose. |
| MN-F2.2 | "A mine digs {{ race mine production }} a year at accessibility 1 with the race's mining tech, times the deposit's accessibility, before the colony's own modifiers;" | DETAIL | Mining formula, comment at `minerals.js:274` (installation amounts times their weights, cut to a whole number; manned mines scale with the colony's efficiency, stability and political status; radiation, governor and a quarter of the sector commander's bonus scale all). The interpolated race figure cannot go in card prose; the Per mine column carries the result. Open question Q3: the base rate is shown nowhere else. |
| MN-F2.3 | "an automated mine digs the same and a civilian mining complex ten times as much." | DETAIL | Export `DIM_PlanetaryInstallation.MiningProductionValue`: Mine 1.0, Automated Mine 1.0, Civilian Mining Complex 10.0 (Ex-Civilian Mining Complex also 10.0; Forced Labour Mining Camp is a mining installation with Workers 0.005). |
| MN-F2.4 | "Accessibility holds until a deposit is down to half its original amount, then falls with what is left, to {{ 0.1 }} when it is empty." | DETAIL | `declineShape`/`depositForecast` (`minerals.js:319-345`), `ACCESSIBILITY_FLOOR = 0.1` (272). Caveat from the rule: a ground survey can raise accessibility without changing the stored original amount, so the forecast is indicative there (`mineral.depositForecast` note). |
| MN-F2.5 | "{{ orbital limit note }}" | DEL-DUP | Same text stays visible in the Options menu (MN-S01); not needed here. |
| MN-F2.6 | "Untapped: nobody mines the body and no known alien colony holds it; a colony without mines counts as untapped." | DETAIL, KEEP* wording | Duplicates MN-F1.4 and shares its omission (installation gap leaves a body outside both groups). The same explanation sits in MN-P3 and MN-P5 (SH05); where it lives is pending design. The clause "a colony without mines counts as untapped" is right: `mining === 0` with no gap (941-943). |
| MN-F2.7 | "Distance is the charted route from the nearest colony of {{ 1 }} million people or more." | DETAIL, KEEP* wording | Incomplete: origins are the capital or any colony of at least the supply base size (`loadRoutes`, `colonization-data.js`). The capital is omitted. The interpolated constant is `SUPPLY_BASE_MILLIONS`. |
| MN-F2.8 | "A dash is a figure the save does not record, never 0: hover its mark for what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified for Distance (dash plus mark, 249), Per mine and Potential. |

Table-cell hints inventory (non-footer):

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S40 | 150 | "N deposits in view has/have no recorded amount or accessibility and is/are left out of the figures and tables." | visible when | KEEP | Data-quality notice. |
| MN-S41 | 163 | "No mineral deposit recorded" | visible | KEEP | Empty body row (`bare`). |
| MN-S42 | 169 | "+ N deposits not recorded" | visible | KEEP | Data-quality notice. |
| MN-S43 | 178, 1651-1663 | "holds for X", "past half, falling", "depletion not known" (short); "Holds for X more, then falls toward 0.1", "Past half: falls with what is left, to 0.1 when empty", "Depletion not known: no recorded amount or original amount" (expanded) | visible | KEEP | Verified against `pastHalf` and `declineShape`. Short and long forms are one family; the long form is deposit detail, not a footer. |
| MN-S44 | 87-91 | Header "Potential" with info icon: text in MN-T09 | icon | TIP | See tooltips. |
| MN-S45 | 321 | "Possible: <reasons>" (candidates, see MN-P6) | visible | KEEP | Cross-reference. |
| MN-S46 | 238-239 | Worker rows: colony name with a note from `minesText`: "N mines, N automines, N CMCs" / "mines not fully recorded" / "no mines"; orbital "N orbital miners · N modules"; alien colony "Alien" | visible | KEEP | Data state for installation gaps (1664-1672). |

Tooltip surfaces in this panel: MN-T09 to MN-T15.

Card outline (`minerals.deposits`): the table lists surveyed bodies with deposits, ordered by the chosen sort; the All/Untapped/Mined toggle limits it; selecting rows opens the planner. First layer states what each column answers. Detail: the mined, untapped, unranked rules (MN-F1.3, MN-F1.4), the per-mine formula inputs (MN-F2.2 to MN-F2.4), distance origins (MN-F2.7).

## MN-P6 Civilian mining candidates (`minerals.orbital`, lines 286-381)

Intended use: choose where a civilian mining complex is likely to be worth founding. Controls: ranking toggle "Headline / Longevity preference", six setting fields (Reserve weight, Accessibility weight, Lifetime weight, Complexes assumed, Lifetime horizon (years), Reserve reference (t)) with "Reset to defaults", row expand. Inputs: surveyed bodies, deposits of Duranium and Gallicite, colonies and fleets on the body, race rules (AllowCMC), alien colonies viewed by the race, jump reach of stars.

Verified rule: the list is bodies with `allowed && !bare && no complex of the race && !cmcBlocked && cmcInReach` (`cmc-candidates.js candidateRanking`). It applies the body-near-star test only. The systems panel (MN-P7) also requires the star in reach (`reachOf`, `cmc-summary.js:54`). The panels can therefore disagree on one body.

States: populated; empty "No surveyed body in reach, without a complex, holds more than 10,000 t of Duranium or Gallicite at accessibility 0.7 or better." (candidateEmptyText, 1388-1390) or, with the game setting off, "Civilian mining complexes are switched off for the game."; filtered-empty n/a (no filter); insufficient-data: "Possible" rows (potential and score null, sorted last), setting error "Blank, so not known" / "Rejected: <reason>"; fallback alert "The longevity ranking is not available, so the rows keep the headline order: ..." (300); notes from `candidates.notes` (301). Unavailable, loading, error as MN-P1.

Anchor `minerals.orbital` (line 286).

Footer sentences (lines 378-380), card `minerals.orbital`:

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MN-F3.1 | "Use it to pick where a civilian mining complex is likely to be worth founding: the list ranks the bodies that qualify first." | CARD | Purpose. A "possible" body always has null potential or score and sorts last. |
| MN-F3.2 | "A candidate is a surveyed body within reach of its star, with more than 10,000 t of Duranium or Gallicite at accessibility 0.7 or better and no colony on it that has people, an automated mine, a civilian or ex-civilian mining complex, a mass driver or orbital miners at work." | DETAIL | Rule in `colonization.js` `cmcBlocks` and the game rule documented in `docs/DATABASE.md` (civilian mining paragraph). Matches the filter above; note the body's own civilian complex also excludes it from this list. |
| MN-F3.3 | "A colony with none of these does not exclude its body." | DETAIL | `cmcBlocks` (colonization.js). |
| MN-F3.4 | "Orbital miners count while one of their modules is undamaged and their fleet is at the colony's body, assigned to it or to nothing." | DETAIL | `loadCmcBlocks` (colonization-data.js) reads damaged components and fleet assignment. |
| MN-F3.5 | "The race's own colonies and the alien colonies it knows are read; any other alien colony cannot be seen, so its body can still show as a candidate." | KEEP | Visible limitation: `FCT_AlienPopulation.ViewingRaceID`. |
| MN-F3.6 | "A site is listed as possible and stays unknown if the amount or accessibility of such a deposit is not recorded, or if its colony's civilian installations are not fully recorded." | DETAIL | The row itself keeps the visible notice "Possible: ..." (line 321); the general statement is detail. |
| MN-F3.7 | "The game's other conditions are not checked here." | KEEP | Visible limitation. Documented set in `docs/DATABASE.md`: a colony of the race above 10 M in the system, the body not banned, a star in reach, the race's shipyard and settled-colony counts. |
| MN-F3.8 | "The headline order ranks mining potential, then accessibility, then amount." | DETAIL, KEEP* wording | `betterSite` (`minerals.js:220`). Imprecise: potential is the all-mineral body mean; accessibility and amount are over all readable deposits, not only Duranium and Gallicite, while the Reserve column shows only those two. |
| MN-F3.9 | "The optional longevity preference uses editable weights for a weighted mean of the reserve, accessibility and lifetime terms." | DETAIL | `cmc-candidates.js` header and `TERMS`. Fields visible with their own hints (MN-S50). |
| MN-F3.10 | "The lifetime is how long the assumed complexes would take to dig out the qualifying deposits, the longest of them." | DETAIL | `cmcCandidate.lifetime`; row note "longest of N deposits" (342) agrees. |
| MN-F3.11 | "Neither order is the game's choice of where a complex is founded, which follows its own scoring and a dice roll, and nothing here predicts it." | KEEP | Visible estimate label. Game rule in `docs/DATABASE.md`: qualifying bodies ranked by deposit sums at accessibility 0.5 or better (Duranium counted twice), each given a one-in-three roll in that order. |
| MN-F3.12 | "A dash is a figure the save does not record or a field left blank, never 0, and its mark names what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified for dashes in the table (311, 327, 337, 347) and settings. |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S50 | 297, `cmc-candidates.js:100-105` | Field hints "0 leaves the reserve out" ×3, "A whole number from 1", "Lifetimes beyond it count as it", "Reserves beyond it count as it" | visible | KEEP | Persistent hints (visible). |
| MN-S51 | 300-301 | Fallback and input notes (warning bars) | visible when | KEEP | Data-quality notices. |
| MN-S52 | 302-304 | Assumption list "label: value · note" (generated) | visible | KEEP | Estimate labels. |
| MN-S53 | 312-313 | "Headline #n", "Longevity #n" | visible | KEEP | Rank breakdown. |
| MN-S54 | 380-390 | `candidateSummary`: "N candidates, N possible · ordered by the longevity preference / the headline order" | visible | KEEP | State text. |
| MN-S55 | 371 | "Meets the deposit rule": "Yes" / "Not known" | visible | KEEP | Verified against `qualifies`. |

Card outline (`minerals.orbital`): purpose, how to read the two orders, what counts as a candidate. Detail: eligibility derivation (MN-F3.2 to MN-F3.4) and the order definitions (MN-F3.8 to MN-F3.10). The candidate and system panels' different star-reach test is an open question (Q1).

## MN-P7 Civilian mining by system (`minerals.cmc-systems`, lines 383-420)

Intended use: see which systems could host a civilian mining complex and what the complexes of a system move in wealth. No controls beyond sorting. Columns (`summaryHeaders`, 1347-1358): System, Controlling race, Largest colony, Active, Available, Blocked, Income, Expenditure. Alert when the game setting is off (line 390, "Civilian mining complexes are switched off for the game: the game founds and expands none, so the figures below show the potential the race's bodies hold, not complexes this game creates.").

Verified: a system is listed when it has a candidate, a possible body, a colony with complexes, or complexes of unknown count (`cmcSummary` `listed`, `cmc-summary.js:164`). Sorted by name by default (`summaryTable` default sort), independent of the Candidates toggle.

States: populated; empty "No known system holds a surveyed body that could host a civilian mining complex of the race." (391); insufficient-data: dashes with marks, header text "N systems · N bodies possible"; unavailable, loading, error as MN-P1.

Anchor `minerals.cmc-systems` (line 383).

Footer sentences (lines 417-419):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MN-F4.1 | "Use it to see which of the race's systems could host a civilian mining complex and what the complexes of a system move in wealth." | CARD | Purpose. |
| MN-F4.2 | "A system is listed when it holds a surveyed body with more than 10,000 t of Duranium or Gallicite at accessibility 0.7 or better within reach of its star and the body, or a colony of the race with a complex." | DETAIL, KEEP* wording | Incomplete: also listed for a possible body or complexes of unknown count (`cmc-summary.js:164`). The word "surveyed" matches `qualifiesFor`. |
| MN-F4.3 | "Active counts the colonies of the race with a complex; available and blocked split the qualifying bodies without one: blocked where a colony on the body has people, an automated mine, a civilian or ex-civilian complex, a mass driver or orbital miners at work, or the race has banned the body." | DETAIL | `keptOff = cmcBlocked || banned` (`cmc-summary.js:69`). |
| MN-F4.4 | "A known alien colony keeps a complex off under the same conditions; one the race has no record of cannot be seen, so its body can still show as available." | KEEP | Visible limitation; same alien read as MN-F3.5. |
| MN-F4.5 | "The largest colony is the race's largest population there in millions, and the game founds a complex only in a system where a colony of the race holds more than 10 M people." | DETAIL | `cmcSummary.population` note (`cmc-summary.js:35`); the row note "10 M or less" (407) stays visible. |
| MN-F4.6 | "Income and expenditure are a year's tax on the complexes and the year's cost of buying their output, the two civilian mining lines of the wealth ledger;" | DETAIL, KEEP* wording | Imprecise: the page shows rate times complexes (125 a year for each taxed complex, 250 for each bought; `cmc-summary.js:44`), not ledger amounts; the ledger lines are the comparison. Export names: `DIM_WealthUse` 35 "Tax on Civilian Mining" (income), 36 "Purchase of Civilian Minerals" (expenditure). |
| MN-F4.7 | "the game charges and pays only for a complex that produces, so the ledger holds less over part of a year." | KEEP | Visible estimate label. Verified (`cmc-summary.js:44`). |
| MN-F4.8 | "The game's own tab reads the race's population records alone, counts a record with no orbital miners as keeping a complex off and reads neither mass drivers nor complexes; the rows here follow the founding rule, so a body holding only an empty colony is available here and blocked on the tab, and one with orbital miners at work is the other way round." | DETAIL | Comparison with the game's tab; `cmc-summary.js:3`. |
| MN-F4.9 | "A dash is a figure the save does not record, never 0, and its mark names what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified for figure cells (406-414). The Controller column dash (402) is "no controller", unmarked, not an unrecorded figure. |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S60 | 390 | CMC-off alert (quoted above) | visible when | KEEP | Unsupported-state notice. Condition `!raceRules.AllowCMC`. |
| MN-S61 | 398, 407 | "N bodies could qualify", "10 M or less" | visible | KEEP | State text. |
| MN-S62 | 1361-1365 | "N systems · N bodies possible" | visible | KEEP | State text. |

Card outline (`minerals.cmc-systems`): what a row summarises, what the Active, Available and Blocked columns mean, what income and expenditure assume. Pilot card says "sorted by the chosen ranking" and "Each surveyed system": both wrong (see pilot corrections).

## MN-P8 Minerals in the colonies (`minerals.colonies`, lines 422-487)

Intended use: find shortages and stock that can be moved. Search ("Colony or system"). Columns (`colonyHeaders`, 1284-1295): Colony, Stock, Reserve, Free to move, Queue needs, In flight, Mass driver, State, expand. Expand shows every mineral of the colony with advice.

Inputs: colony stock and reserve columns, build queues (industrial projects, shipyard tasks), packets in flight, mass drivers and destinations. States: populated; empty "No colony in the chosen systems holds, reserves, needs or expects <mineral>." ; filtered-empty "No colony matches the search."; insufficient-data: states "Unknown" with mark; dashes with marks; unavailable, loading, error as MN-P1.

Anchor `minerals.colonies` (line 422). Presentation pending design.

Footer sentences (lines 483-486):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MN-F5.1 | "Use it to find shortages and stock that can be moved." | CARD | Purpose. |
| MN-F5.2 | "Freighters, load and unload to reserve orders and mass drivers move only what a colony holds above its reserve." | DETAIL, KEEP* wording | Backed for orders: move action 165 "Load/Unload Minerals to Reserve Level" (`DIM_MoveAction`). Incomplete for mass drivers: output the race buys at a civilian complex is packeted before it reaches stock, whatever the drivers could send (MN-F6.7, `mineral-supply.js:18`). |
| MN-F5.3 | "Industrial projects and shipyards draw on the whole stock, reserve included, so a reserve keeps a queue's minerals from being carried off but never holds them back from it." | DETAIL | `msp-supply.js:48` ("Industrial work uses minerals before mass-driver exports; shipyard work follows exports"); advice for the `exported` state (`minerals.vue:1312`). |
| MN-F5.4 | "A mass driver sends up to {{ 5,000 }} t a year to the colony set as its destination, and nothing with none set; packets bound for a colony that is gone are lost." | DETAIL, KEEP* wording | `MASS_DRIVER_TONS = 5000` (`minerals.js:258`); with no destination nothing ships (state text "no destination: sends nothing", line 443). "Lost" is a page tally of packets with no matching route (`mineral-supply.js:407-410`); the game rule that the minerals vanish has no code evidence (Q5). |
| MN-F5.5 | "Queue needs are what the colony's industrial projects (paused and queued ones too) and shipyard tasks that build, repair or refit still need; a scrap task needs no minerals." | DETAIL | `minerals.queueNeeds` rule, `colony-minerals.js:33, 170`. |
| MN-F5.6 | "Expand a colony for each mineral and the nearest colony with stock free to move." | CARD | Instruction. Expanded advice names the nearest source (`minerals.vue:1326`). |
| MN-F5.7 | "A dash is a figure the save does not record, never 0: hover its mark for what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified for tonnage cells (438, 472). |
| MN-F5.8 | "A colony with nothing queued needs 0." | DETAIL | `queueNeedsOf` yields a known 0 when the queue read succeeded and the colony has no row (`colony-minerals.js:119`). |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S70 | `colony-minerals.js:58-66` | State labels: "Short for queue", "Driver ships queue stock", "Below reserve", "Free to move", "All reserved", "Nothing held", "Unknown" | visible | KEEP | State chips. Precedence short, exported, below. |
| MN-S71 | 452, 1269 | State note: "A, B and N more" names plus " · N unknown" | visible | KEEP | Names of flagged minerals; full list hover-only (MN-T19). |
| MN-S72 | 1312, 1326 | Advice: "The mass driver can ship off X the queue needs; a reserve of Y keeps it here." / "<lack>. Nearest free stock: <colony>, X, <distance>." | visible when expanded | KEEP | Verified against `stockState` exported branch. |
| MN-S73 | 443 | "no destination: sends nothing" | visible | KEEP | State text. |

## MN-P9 Civilian mining policy (`minerals.cmc-policy`, lines 489-560)

Intended use: check where a bought output is shipped by mass driver and what holds the transfer back. Controls: sortable table; per-row button "Acknowledge as intended" / "Withdraw" (taxed rows only); link "Stockpiling check in Warnings" when a colony piles up. Columns (`policyHeaders`, 1431-1442): Colony, Complexes, Choice (Bought / Taxed / Kept (NPR) with a wealth line), Export, Mass drivers, Throughput, If switched, Verdict.

States: populated; empty "No colony of the race has civilian mining complexes that produce." (497); filtered-empty n/a; insufficient-data: Verdict "Not known" with mark, dashes; unavailable: rates not verified (`policyRatesNote` variant two); loading, error as MN-P1. Acknowledgement storage (verified): `cmcAcknowledged`, persisted view key `mineralsCmcTaxAcknowledged`, race scope, list of colony ids, kept in the app's view store, never in the save.

Anchor `minerals.cmc-policy` (line 489).

Footer sentences (lines 557-559):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MN-F6.1 | "Check where a bought output is shipped by mass driver and what holds the transfer back." | CARD | Purpose. |
| MN-F6.2 | "A row is listed for each colony of the race whose civilian mining complexes produce, in every system whatever the view" | DETAIL | `policyAudit.rows` takes every colony with producing complexes, independent of focus and systems. |
| MN-F6.3 | "; N colonies with complexes that produce nothing is/are left out, as the game neither charges nor pays for them" | KEEP | Conditional data-quality clause (`policyAudit.idle`). |
| MN-F6.4 | "A bought output goes to the colony's stockpile, or by mass driver to its destination when that destination is valid." | DETAIL | `cmcPolicy.target` rule (`cmc-policy.js:53`). |
| MN-F6.5 | "A taxed output reaches no stockpile, and a computer-run empire keeps its output at no charge." | DETAIL | Taxed: `cmcText` ("their minerals don't reach its stockpile", 1675-1681). NPR: `PurchaseCivilianMinerals` forced to 1 for an NPR (colonies query) and label "Kept (NPR)". |
| MN-F6.6 | "{{ rates note }}": "Buying a complex's output costs 250 wealth a year and taxing it brings in 125, the game's rates; the save stores neither." or "No purchase or tax rate is verified for the save's game version, so the wealth figures and If switched show a dash." | KEEP | Visible limit and unsupported-state notice (`policyRatesNote`, 1445-1447). |
| MN-F6.7 | "After other mining enters local stock, bought output first fills each mineral reserve; only the remainder leaves in a packet of its own whatever the source's drivers can send." | DETAIL | `mineral-supply.js:18` note: output fills stock up to the reserve after the colony's other mines add; only the rest goes into a packet. |
| MN-F6.8 | "A one-year remainder at held mining rates is set against the drivers' capacity, which limits the stock above the reserve, only where both are known." | DETAIL, KEEP* wording | Hard to read. The Throughput column compares a one-year estimate of the remainder at current mining rates with the drivers' capacity, and the capacity governs only stock above the reserve (`cmcPolicy.throughput`). Reword when it moves. |
| MN-F6.9 | "A destination the game never offers is invalid, and a missing mass driver at either end is listed apart." | DETAIL | `TARGET_STATES` (`cmc-policy.js:102-110`) and `POLICY_STATES` invalid and prerequisite. |
| MN-F6.10 | "If switched is hypothetical, the choice is made in the game and nothing here changes the save." | KEEP | Visible hypothetical label and safety line. No write path exists for the switch. |
| MN-F6.11 | "Acknowledging a taxed colony as intended is kept for the race and colony, can be withdrawn and leaves the row listed." | CARD (action effect) + KEEP compact | Verified (`toggleAcknowledged`, list stored per race). Keep one short visible line near the action that the acknowledgement is stored in the app, never in the save. |
| MN-F6.12 | "A dash is a figure the save does not record, never 0. Hover its mark for what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified for figure cells. |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MN-S80 | `cmc-policy.js:91-100` | Verdict labels: "Destination invalid", "Piles up here", "Mass driver missing", "Taxed", "Taxed, acknowledged", "Bought and exported", "Kept by the NPR", "Not known" ×8 | visible | KEEP | State chips. |
| MN-S81 | 543 | "No choice for an NPR" | visible | KEEP | State text. |
| MN-S82 | 532-533 | "No destination to receive", "Destination: —" | visible | KEEP | State text. |
| MN-S83 | 546-547 | "Taxed: ± X a year", "Bought: ...", "± N wealth a year" | visible | KEEP | Hypothetical figures, labelled by header "If switched". |
| MN-S84 | 493, 1419 | Header summary "N destination invalid · N taxed ..." | visible | KEEP | State counts. |

## MN tooltip surfaces

All 25 surfaces (6 Vuetify tooltips and 19 native titles in the template) plus the 3 generated tile titles. "Discoverable without hover": none is discoverable without a pointer unless noted. Native `title` is neither keyboard reachable nor touch reachable.

| ID | Type | Where | Text and source | Without hover? | Content class; home pending design |
|---|---|---|---|---|---|
| MN-T01 | generated tile title | 1086 | "<exact tonnes> t" for "in the ground" | no | TIP (exact value) |
| MN-T02 | generated tile title | 1092 | `describeResult` of best site (what the rank rests on, what is missing) | no | TIP through the tile's shared mark (`result` field) |
| MN-T03 | generated tile title | 1103 | "N t above the colonies' reserves" or `describeResult` | no | TIP through the shared mark |
| MN-T04 | native title | 25, 840-846 | Picked chip: full names of picked bodies or systems | no | TIP (the chip collapses names above two) |
| MN-T05 | native title | 79, 1646-1648 | By mineral band meter: "0.7 and up: N t, 0.4 to 0.7: N t, Under 0.4: N t" | no | TIP; the colours are keyed in the map legend (121-125). The tonnes per band exist nowhere else. |
| MN-T06 | native title | 82 | exact tonnes behind the compact "In the ground" figure | no | TIP |
| MN-T07 | native title | 98, 99, 1586-1588 | exact tonnes or `describeResult` for stock and free stock | no | TIP; for unavailable values the mark already shows the same explanation only when `unsure` |
| MN-T08 | native title | 162, 168, 267, 332, 367, 438, 472, 513 | exact tonnes (or `describeResult` when unavailable) in deposits, candidates, colonies, policy ×8 | no | TIP (one pattern) |
| MN-T09 | Vuetify tooltip | 189-194, 1229-1233 | Potential header, info icon: "A deposit scores 0 to 10 from its amount and accessibility: 20,000 t at accessibility 1 scores 5 and 100,000 t at 0.7 about 8, while at 0.1 it stays under 1 however large. Green from 7.5." (with focus); without focus prefixed "The average over the 11 minerals, so a mineral the body lacks counts as 0." and suffixed "Hover a value for its minerals." | no (the info icon is visible; the activator span has no focus path) | CARD detail plus TIP "what the score is". Proof: `depositPotential` (`minerals.js:142-146`): 20,000 t at 1.0 gives 5.0, 100,000 t at 0.7 gives 8.1, at 0.1 the score stays under 1 up to about 3x10^9 t (computed from the formula). Mean over 11 minerals: `bodyPotentialResult` (194). "Green from 7.5" matches the `potential >= 7.5` class (186). The clause "Hover a value for its minerals" is wrong as an instruction once titles move. |
| MN-T10 | native title | 185-186, 1139, 1188 | Potential cell: "N of 10, the average over the 11 minerals: <list>" / "N of 10 for X t at accessibility Y" | no | TIP |
| MN-T11 | native title | 166, 1150 | Mineral strip cell: "<Mineral>: N t at accessibility X[, outside the options]" / "no recorded amount or accessibility, left out" / "No <Mineral>" | no. The cell shows a two-letter code (Du, Ne, Co, Tr, Bo, Me, Ve, So, Ur, Cr, Ga; `SHORT_NAMES`, 614), whose meaning is hover-only | icon-only; TIP per cell, or a visible key |
| MN-T12 | Vuetify tooltip | 203-208 | "Orbital" chip: "N km across: orbital miners can work it (up to N km), with no colony." | no (chip visible, text hover-only) | TIP |
| MN-T13 | Vuetify tooltip | 209-214 | "Orbital —" chip: "The body's diameter, or the race's orbital mining limit, is not recorded, so it is not known whether orbital miners can work it." | no | TIP (data-state) |
| MN-T14 | Vuetify tooltip | 215-220, 1675-1681 | "CMC xN" chip: "<names> run(s) N civilian mining complex(es) here. The race buys their minerals. / The race taxes them; their minerals don't reach its stockpile." | no | TIP |
| MN-T15 | Vuetify tooltip | 221-226 | "CMC" candidate chip: "Could host a civilian mining complex: more than 10,000 t of <mineral> at accessibility 0.7 or better, and the body is close enough to its star. The game founds one only if a colony in the system has over 10 M people, the body isn't banned, its star is in reach (a companion star within 80 AU of what it orbits, or linked by Lagrange points), and no colony on the body has people, an automated mine, a civilian or ex-civilian mining complex, a mass driver or orbital miners at work. It then rolls 1 in 3 for each such body, richest first. The Colonization Planner checks every condition per body." | no | CARD detail (long); TIP keeps one line. Verified against `docs/DATABASE.md` (10,000 t at 0.7, over 10 M people, 80 AU, banned, one-in-three roll, deposit-sum order with Duranium counted twice). "Richest first" simplifies that order. |
| MN-T16 | Vuetify tooltip | 227-232 | "Ground: <level>" chip (also a link to Survey Progress): "A ground survey can still find more deposits here (potential <level>). Survey Progress tracks the teams on it." | no | TIP; the chip is a link, so the text must be reachable by keyboard focus |
| MN-T17 | native title | 247 | "from <colony>" full name on a truncated line | no | TIP (truncation help) |
| MN-T18 | native title | 523 | Policy export cell: "From <colony> to <destination or no destination>" | no | TIP |
| MN-T19 | native title | 452, 1270 | Colonies state note: full list of flagged mineral names behind "A, B and N more" | no | TIP |

## Pilot card corrections (`minerals.vue:688-710`)

The seven pilot cards are replaced, not patched. Statements below are DEL-WRONG as written; the rewritten cards follow the outlines above.

| ID | Card | Statement | Judgement and evidence |
|---|---|---|---|
| MN-W01 | `minerals.toolbar` "Choosing the mineral and the systems" | "The mineral picked scopes every figure on the page." | Wrong. The candidates, systems and policy panels ignore the mineral pick and Systems (MN-P6 to MN-P9). |
| MN-W02 | same | "a pick from the map or a row replaces the whole-system view until it is cleared" | Wrong for rows: a row click sets the mineral only (line 75). The Systems pick comes from the map or a deep link. |
| MN-W03 | same | (omission) the Options menu | Omission, not a wrong sentence: Options narrow the ground counts, map and deposits. |
| MN-W04 | `minerals.by-mineral` | "A dash is a figure the save does not record, never 0." | Wrong for the Colonies dash and the unmarked Best untapped dash (MN-F1.7); also repeats the footer verbatim. |
| MN-W05 | `minerals.deposits` "Where to mine" | "with the map beside them" | Wrong. The map sits beside By mineral, not beside the deposits table (lines 117-131). |
| MN-W06 | `minerals.cmc-systems` "System potential" | "Each surveyed system's civilian mining potential" | Wrong. Only listed systems appear: a candidate or possible body, or a colony with complexes (`cmc-summary.js:164`). |
| MN-W07 | same | "sorted by the chosen ranking" | Wrong. The default sort is by name and the ranking toggle belongs to the candidates panel. |
| MN-W08 | `minerals.cmc-policy` "Policy per colony" | "what the colony buys and at what price" | Wrong. Rates are fixed wealth per complex per year (125 tax, 250 purchase, `cmc-summary.js:44`), not a price the colony sets. |
| MN-W09 | same | "Acknowledging a policy change here records it on the site" | Wrong. The acknowledgement is a race-scope view setting in the app, not a record on any site (`mineralsCmcTaxAcknowledged`, line 677). |
| MN-W10 | `minerals.orbital` "Bodies for complexes" | "by the reserve in their deposits and how easily they can be reached" | Imprecise. Headline order is body potential, then accessibility, then amount over all readable deposits (MN-F3.8). |
| MN-W11 | pilot subtitle and card title (page-level strings) | "Mineral breakdown / Deposits to mine, and stock against reserves and queues in each colony." and "Mining locations" | Gate placeholders named by root, not final copy. The subtitle spans Deposits (MN-P5) and Colonies (MN-P8); no single panel owns either string. Home and presentation are pending design (Q13). |

---

# /mineral-outlook (Mineral Outlook)

Sources: `pages/mineral-outlook.vue` (template 1-237), `components/minerals/MineralSupply.vue`, `components/minerals/DeficitSites.vue`. Nine inventory units: toolbar, stat tiles, focus outlook, Mineral runway, Mineral uses, Mineral supply (extraction, export and delivered supply), Sites for a deficit mineral, Sources and uses dialog, Deposits being mined. None carries a guide anchor at base.

Topic grouping, section identity and presentation are pending design; no topic grouping is proposed. Candidate panel identities: focus outlook (`mineral-outlook.outlook`), runway (`mineral-outlook.runway`), uses (`mineral-outlook.uses`), supply (`mineral-outlook.supply`), sites (`mineral-outlook.sites`), deposits (`mineral-outlook.deposits`); the toolbar (`mineral-outlook.toolbar`) is a page-level control row. The Sources and uses dialog is folded into the outlook card: the dialog mounts only when opened, so an anchor inside it would need a conditional reason on every visit; the card names the button instead. Anchored panels that render conditionally: the focus outlook needs a focused mineral (line 28 `v-if="focusRow"`); Mineral supply and Sites mount inside the `forecastReady` block (line 25); Deposits being mined needs `depositsReady` (line 175). Each needs a declaration with a reason, and the card reads "Not on this screen" otherwise.

Data readiness facts used below: runway, uses, supply and sites need every read to succeed (`forecastReady`, line 389); the deposits panel has its own readiness (`depositsReady`, 393). `hasLedger` is true only when the ledger holds rows (368-370); `flowsKnown` additionally needs more than zero covered days (415-417).

## MO-P1 Toolbar (lines 4-20) [page-level]

Intended use: choose how many days of the game's mineral ledger annualise the flows, how far ahead projections run, and which mineral is in focus. Controls: "Ledger window" (30, 90, 180, 365 days), "Horizon" (25, 50, 100, 250 years), "Mineral" select.

Inputs: the mineral ledger (`FCT_RaceMineralData`), stock, packets, game time. States: always rendered, before the load gate. With no ledger the Ledger window does nothing, and the toolbar says nothing about it (the runway chip says "No ledger", MO-S05). Loading and error are shown by `load-state` at line 22 (failed reads with retry). No empty, filtered-empty or unavailable text applies.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MO-S01 | 6-8 | "Ledger window" with "30 d", "90 d", "180 d", "365 d" | visible | PENDING (CARD) | Label has no explanation anywhere; the footer mentions "the last N days" only in the ledger branch. Meaning: the span of ledger days annualised to a year (`mineral.flowPerYear`: scaled by 365 over the days covered). |
| MO-S02 | 12-14 | "Horizon" with "25 y" to "250 y" | visible | PENDING (CARD) | Controls projections, the "Empty within N y" switch and tile. |

Anchor `mineral-outlook.toolbar` on the first row (line 4): a page-level control row, not a panel. Content outline (home `pending design`, Q10): what Ledger window and Horizon change and that Ledger window has no effect without a ledger (Q6: confirm the control stays visible without a ledger). The Mineral select sits in the same row (line 16) and scopes several panels.

## MO-P2 Stat tiles (lines 26, 690-745) [page-level]

Four compact tiles: "Shortest runway", "Minerals running down", "Deposits emptying within N y", "Mined per year".

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MO-S10 | 696-712 | Runway note: "Stock and transit at today's net rate", "N of 11 minerals without a figure"; fallback value "None running down" with "Every mineral breaks even or grows" | visible | KEEP | State text. |
| MO-S11 | 701-704, 727-733 | "Of N mined deposits", "N not being mined", "N without a forecast" | visible | KEEP | State counts. |
| MO-S12 | 737-741 | "From mines, all minerals" / "Ledger plus unlogged mining, all minerals" / "From the ledger, all minerals" | visible | KEEP | Estimate labels (no ledger, partial ledger, ledger). Proof: `hasLedger`, `unloggedResults`. |

Tile titles (generated, hover): MO-T04. The compact tile note carries a native title that repeats the note text when it is clipped (`StatTiles.vue` line 8): shared component, slice I.

## MO-P3 Focus outlook (lines 28-66)

Intended use: read the picked mineral's projected stockpile and mining output and whether the stock runs out. Shown only with a focused mineral. Header chip with the projection summary and a status icon; chip "N deposits mined"; buttons "Mineral Breakdown" (opens `/minerals` for the mineral) and "Sources and uses" (only with a known ledger); seven figures: "Stockpile (t)", "In transit (t)", "Produced / yr", "Used / yr", "Net / yr", "Runway", "Industry queue (12 mo)"; two charts "Projected stockpile", "Projected mining output".

States: populated; empty n/a; filtered-empty n/a; insufficient-data/unavailable: alert (line 61) "The projection is not available. <reason>." (`projectionUnavailableText`, 840-842), charts replaced; loading and error as MO-P1.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MO-S20 | 63 | "Continuous aggregate decline holds mining capability and other flows fixed." | visible | KEEP | Estimate label. Proof: `mineral.stockProjection` note (`mineral-outlook.js:96-101`). |
| MO-S21 | 63 | "Per-increment, per-extractor accessibility rounding is omitted, with no proven error bound." | visible | KEEP | Same rule note. |
| MO-S22 | 63 | "In transit counts as stock." | visible | DETAIL | `mineral.runway` note: runway is stock plus cargo in transit (`mineral-outlook.js:67-72`). |
| MO-S23 | 61, 840 | "The projection is not available. <reason>." | visible when | KEEP | Unavailable-state notice. |
| MO-S24 | 33 | `projection.summary` chip | visible | KEEP | State text. |

Chart readouts: Chart.js tooltip callbacks (`stockOptions`, `outputOptions` through `lineOptions`, 1202-1216) are data readouts under the canvas-readout exception (slice I, tokens only).

Anchor `mineral-outlook.outlook` on the card (line 28). Card outline: what the two projections show, what "Sources and uses" and "Mineral Breakdown" open, and that stock includes cargo in transit (the detail).

## MO-P4 Mineral runway (lines 67-109)

Intended use: judge which minerals need action first and how far each runway rests on the game's ledger or on a model. Header: "Mineral runway", chip `coverageLabel` ("Ledger: last N days" / "Ledger covers no days" / "No ledger"). Click a row to focus it. Columns: Mineral, Stockpile (t), In transit (t), Produced / yr, Used / yr, Net / yr, Runway, Industry queue (12 mo), stock trend sparkline.

States: populated; empty n/a (eleven minerals); filtered-empty n/a; insufficient-data: dashes with marks, runway status "—" / "No activity" / "Growing"; unavailable and loading and error as MO-P1.

Anchor `mineral-outlook.runway` (line 67).

Footer sentences (lines 106-109):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MO-F1.1 | "Use it to judge which minerals need action first, and how far each runway rests on the game's ledger or on a model." | CARD | Purpose. |
| MO-F1.2 | (ledger) "Produced and used come from the game's mineral ledger over the last N days, annualised." | DETAIL | `mineral.flowPerYear`: ledger over the window scaled by 365 over the days covered. The visible chip already states N. |
| MO-F1.3 | (ledger) "Freighter and mass-driver transfers between colonies aren't counted." | KEEP | Visible limitation. Same rule: "transfers between the race's colonies are not counted". Export types: `DIM_MineralDataType` 7 Unloaded from Freighter, 8 Loaded into Freighter, 12 Sent by Mass Driver, 13 Received from Mass Driver are transfers, 11 Civilian Mining is income. |
| MO-F1.4 | (ledger) "The game doesn't log mining at colonies that buy their civilian complexes' minerals and send them by mass driver, so their mining is worked out from their mines and complexes." | DETAIL | `unloggedMining` (`minerals.js:306`). The tile note "Ledger plus unlogged mining, all minerals" (MO-S12) stays visible. |
| MO-F1.5 | (ledger) "Industry queue: what the queued projects will use in the next 12 months." | DETAIL | `mineral.queueDemand` (`mineral-outlook.js:106-113`). |
| MO-F1.6 | (no ledger) "Produced comes from the mines; used is modelled, not measured, from the industry queue, the refineries, the maintenance facilities and the shipyards over the next 12 months (see Mineral uses)." | KEEP | Visible estimate label for the no-ledger state; also expressed by the "No ledger" chip. |
| MO-F1.7 | "Queue demand holds capacities, shares and the minimum construction period fixed, assumes unlimited input minerals, fuel and conversion sources, and admits a queued project only after a completion frees its whole share." | KEEP | Visible assumption. Exactly the rule assumptions: construction period, capacities and shares fixed; input minerals, fuel and conversion-source installations unlimited ("capacity demand, not a stock-constrained completion prediction"); a queued project starts only when its whole share fits (`mineral-outlook.js:106-113`). |
| MO-F1.8 | "Click a row to see its outlook." | CARD | Instruction. `@click:row` sets the focused mineral (line 72). |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MO-S05 | 423-429 | Chip "Ledger: last N days" / "Ledger covers no days" / "No ledger" | visible | KEEP | State text. |
| MO-S06 | 1032-1042 | Runway cell: "—", "No activity", "Growing", "N years" | visible | KEEP | Runway status bands: critical and warning limits are a planning choice, not a game rule (`mineral.runwayStatus` note, `mineral-outlook.js:76-81`). The bands appear on screen only as colour and icon (the thresholds are not stated). Candidate for the runway card detail. |
| MO-S07 | 102-103 | Sparkline column "Stock, last N days" / "Stock trend" | visible | KEEP | Header explains the series; the graphic has no axis and no value readout (no title, no tooltip). |

Tooltip surfaces: MO-T02 (runway meter title).

## MO-P5 Mineral uses (lines 110-137)

Intended use: judge which use to cut or delay to lengthen a mineral's runway. Header "Mineral uses", chip "Observed in the ledger" / "Modelled, no ledger". Columns: Use, source chip ("Observed", "Modelled forecast", "Missing"), Basis, Used / yr, <focus mineral>, Count in runway (switches).

States: populated; insufficient-data: "Missing" chip with reason text; unavailable and loading and error as MO-P1.

Anchor `mineral-outlook.uses` (line 110). Controls named: "Count in runway" switches, aria-label "Count <use> in the runway".

Footer sentences (lines 134-136):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MO-F2.1 | "Use the Count in runway switches to judge which use to cut or delay to lengthen a mineral's runway." | CARD | Instruction. |
| MO-F2.2 | (ledger) "Observed uses are the ledger's, annualised; a switched-off use is left out of the Used column and the runway, and nothing is modelled on top of the ledger." | DETAIL | `mineral.flowPerYear`: "A use the page switches off is left out of the use, ledger or not." |
| MO-F2.3 | (no ledger) "Without a ledger every use is a modelled forecast, not a measurement: the industry queue and the shipyards' tasks and activities running now over the next 12 months, the refineries and maintenance facilities at their current output." | KEEP | Visible estimate label. Source rules `legacy.fuelUse`, `legacy.maintenanceUse`, `legacy.shipbuildingUse`, `mineral.queueDemand`. |
| MO-F2.4 | "A use whose inputs the save does not hold is missing, with the reason, and leaves the runway unknown until it is switched off." | KEEP | Visible unknown-versus-zero rule; the row shows "Missing" and the reason text (line 124). |
| MO-F2.5 | "Ground unit training has no rule and is not counted." | DEL-DUP | The row for this use stays visible with its reason: "no rule for the minerals of ground unit training is checked against a saved figure, so without a ledger they are not counted" (`legacy-consumption.js:25`). |
| MO-F2.6 | "Maintenance is held to the minerals the colonies hold, with no haul counted; where a stock is short of a year's need and a mine works a deposit of that mineral (at the colony, or at another colony sharing an NPR's stock), the figure is missing unless another mineral already settles it, as what the mine adds is not quantified." | DETAIL | Modelling detail from `legacy-consumption.js:63-67` ("the minerals the colony holds are all it gets over the year, so the facilities make no more than they allow; a haul would let them make more") and the shared NPR stock rule (63). Row reasons stay visible. |
| MO-F2.7 | "Shipbuilding minerals are assumed to reach the yard as fast as the tasks take them." | KEEP | Visible assumption; rule `legacy.shipbuildingUse` assumptions. |

Other strings: the row `basis` text is generated in `legacy-consumption.js:290-298` ("N refineries at N colonies", "N maintenance facilities at N colonies", "N tasks and N yard activities running") and `reason`/`basis` for the industry row: visible, KEEP. Use labels ("Industry queue", "Fuel refining", "Maintenance supplies", "Shipbuilding", "Ground unit training") are visible.

## MO-P6 Mineral supply (`MineralSupply.vue`, lines 1-62)

Intended use: distinguish stock at an extraction site from supply at a colony that uses it, and test a hypothetical delivery. Header "Extraction, export and delivered supply", mineral chip. Tiles, "Sites" table, "Destinations" table. Hypothetical inputs per site: "Delivery, t/yr" and "To colony" (lines 38-39).

States: populated; empty "No site mines the mineral." (14) and "No packet is bound for a colony, and no route or delivery names one." (destinations); no focus: "No mineral is selected." (7); insufficient-data: "Not known: <reason>" rows (25), dashes with marks, lost-packets warning (12); unavailable and loading and error as MO-P1.

Anchor `mineral-outlook.supply` on the card (line 2).

Footer sentences (lines 58-60):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MO-F3.1 | "Distinguish stock at an extraction site from supply at a colony that uses it, or test a hypothetical delivery without assuming one." | CARD | Purpose. |
| MO-F3.2 | "A site's retained output enters that colony's own stock." | DETAIL | `mineralSupply.localStock` rules (`mineral-supply.js`). |
| MO-F3.3 | "A mineral reaches industry elsewhere only through mass-driver packets, which the totals do not count as income." | DEL-WRONG (first clause), DETAIL (second) | Wrong: "only" is false. Freighters also move a mineral between colonies (ledger types 7 and 8) and the page does not read freighter orders or destinations (`mineral-supply.js:1`, `mineralSupply.cargo`). True: packets are transfers, not income (types 12 and 13). |
| MO-F3.4 | "Output the race buys for a destination first fills the colony's own stock up to its reserve, after what the site's other mines add, and only the rest goes into a packet; stock above the reserve ships only through the site's own drivers." | DETAIL | `mineral-supply.js:18` note. Repeats MN-F6.7 from the Minerals page; each card states it once at most. |
| MO-F3.5 | "The save records no packet origin, so each packet counts once for the colony it is bound for: in flight until it lands there, in that colony's stock after." | KEEP | Visible limitation. Export `FCT_MassDriverPackets` has no origin colony column (only SysID, DestID, RaceID). |
| MO-F3.6 | "Observed figures are the ledger's sums over its window, annualised." | DETAIL | `mineral.flowPerYear`. |
| MO-F3.7 | "Without a ledger they are unknown, not 0." | KEEP | Unknown-versus-zero rule. |
| MO-F3.8 | "The ledger records a packet when drivers send stock, not when civilian output goes into one, so sent and received tonnes need not match." | KEEP | Visible limitation; ledger types 12 and 13. |
| MO-F3.9 | "If the civilian purchase choice is not stored, packet output, stock added and supply remain unknown for a site with a destination, and so they do for a site whose bought output goes by packet when the colony's stock or reserve of the mineral is not stored." | KEEP* wording | Unsupported-state notice; verified against the supply rule inputs but too long to read. Reword when it moves. |
| MO-F3.10 | "Freighter orders are not read." | KEEP | Limitation. |
| MO-F3.11 | "A hypothetical delivery is an input entered here for one site and one colony." | CARD | What the two fields do. |
| MO-F3.12 | "It is never stored and never counted anywhere else." | KEEP | Safety line near the input. Verified: the scenario is plain page data (`supplyScenario`, 343), reset on race and campaign change (932, 935), not in the persisted view fields. |

Other strings: site view labels (`item.view.label`) and `item.reason` ("<reason>"), "Not known: <text>" (25), tile notes, `lostText` (12). Visible, KEEP.

## MO-P7 Sites for a deficit mineral (`DeficitSites.vue`, lines 1-84)

Intended use: pick the deposit to open first for a mineral a colony is short of, ranked by how soon a first usable load could reach a chosen colony. Controls: "Deliver to colony", "Build new mines at", "Mine type", "Number of mines", "Speed (km/s)", "Take from a ship class", "Cargo hold (t)", drive toggle ("Jump drive", "Stabilised only"), switch "Lagrange jumps". Header chips: runway text and mineral.

States: populated; empty "No surveyed deposit of the mineral is left to list." (57); filtered-empty n/a; insufficient-data: rank "—" with mark; "Holds less than one load" chip (66); blank-input hints are visible and persistent (18-39: "Blank: no route and no arrival time", "Idle construction capacity, BP/yr", "For a site no mine works yet" / "The save lists no mine the race can build", "Blank: the new mines are not known", "Blank: no travel time", "Its top speed, jump drive and cargo" / "The race has no ship that moves", `cargoHint`); unavailable, loading and error: `load-state` (12).

Anchor `mineral-outlook.sites` on the card (line 2).

Footer sentences (lines 81-83). "The chosen colony" is used for two different colonies: the destination ("Deliver to colony") in two sentences and the builder ("Build new mines at") in one. The card must name each field.

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MO-F4.1 | "Use it to pick the deposit to open first for a mineral the colony is short of." | CARD | Purpose. |
| MO-F4.2 | "Only deposits on surveyed bodies are listed." | DETAIL | `candidatesOf` (`deficit-sites.js:226-243`): `Surveyed !== 1` is excluded; rule `deficitSites.deposit`. |
| MO-F4.3 | "Empty deposits and deposits under known alien colonies are excluded." | DETAIL, KEEP* wording | Right for amount 0 or less and known alien colonies. A deposit with no recorded amount is kept, with depletion unknown. |
| MO-F4.4 | "A site already worked by mines needs no deployment." | DETAIL | `deficitSites.deployment`: "A site already worked by mines has no deployment (0, a fact of the save)". |
| MO-F4.5 | "A new site waits for mines to be built at the chosen colony using the idle construction capacity shown on the Production page, then transported to the body." | DETAIL, KEEP* wording | Here "the chosen colony" is the builder. Proof `deficitSites.deployment` and `mineBootstrap.localBuild`. |
| MO-F4.6 | "The first load uses the extraction the mines give, with accessibility falling once the deposit is mined past half." | DETAIL | `deficitSites.firstLoad`. |
| MO-F4.7 | "One representative carrier returns the load through explored jump points, flying out empty and back loaded." | DETAIL | `deficitSites.route`: each direction searched apart, explored points only. |
| MO-F4.8 | "Each tonne of mineral uses two tonnes of its hold." | DETAIL | `CARGO_PER_MINERAL = 2` (`deficit-sites.js:16`), rule `deficitSites.load`. |
| MO-F4.9 | "A mass-driver route the save names to the chosen colony delivers now only where the save shows it supplying." | DETAIL, KEEP* wording | "Chosen colony" = destination. Rows in state "delivering" take their figures from the mass-driver supply (`deficitSites.firstDelivery` is 0 for such a route). |
| MO-F4.10 | "The carrier is assumed to be free and at the chosen colony." | KEEP, KEEP* wording | Assumption; here "chosen colony" = destination (`deficitSites.firstDelivery` assumptions). |
| MO-F4.11 | "Loading, refuelling and acceleration take no time in this estimate, and a colony on a new body is not founded here." | KEEP | Limitation. `deficitSites.route` assumptions "no loading, unloading, refuelling, jump shock or acceleration"; `deficitSites.deployment` assumes a colony stands on the body or its founding is not counted. |
| MO-F4.12 | "Sites rank by earliest first delivery, then larger yearly delivery." | DETAIL, KEEP* wording | Incomplete: after yearly delivery the larger deposit decides, then the name (`rankSites`, `deficit-sites.js:459-463`; rule `deficitSites.rank`: "then the larger deposit"). |
| MO-F4.13 | "A site is not ranked if its first delivery is unknown or its deposit holds less than one load." | KEEP | Unknown-versus-zero rule; `rankSites` `group()` puts such rows last with no rank. |

Other strings: view labels (`STATE_VIEW` 122-): visible; "Holds less than one load" chip; runway chip text. Tooltip: MO-T07 (drive options).

## MO-P8 Sources and uses dialog (lines 141-172)

Intended use: read the ledger's flows per mineral, by purpose, as a chart or table. Opened from "Sources and uses" (button shown only when `flowsKnown`). Controls: chart/table toggle (icons only: chart bars, table; no text, no aria-label on the two toggle buttons), close.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MO-S30 | 162 | "Tonnes per year. Sources to the right of zero, uses to the left." | menu | KEEP | Chart reading key. |
| MO-S31 | 169 | "The ledger's uses are all shown here. The switches under Mineral uses apply to the runway and the Used column only." | menu | KEEP | Verified: `flowRows` use all ledger groups; switches affect `Used` and runway only. Limit note. |
| MO-S32 | 147-148 | Toggle "chart" / "table" buttons with icons only | icon-only | KEEP* | Add an accessible name; the shared tooltip is the place for a one-word label. |

Chart readout: `flowsOptions` tooltip callback (799-): canvas-readout exception.

## MO-P9 Deposits being mined (lines 175-233)

Intended use: plan new deposits before the old ones empty. Switches "All minerals" and "Empty within N y"; click or expand a row for the output timeline. Columns: Deposit (place), Mineral, Remaining (t), Accessibility, Mined / yr, Half mined in, Empty in, "Next N y" timeline, expand.

States: populated; empty n/a (no explicit empty text; Vuetify default text when the filter hides every row); filtered-empty: Vuetify default "No data available" (no tailored text, a gap); insufficient-data: "—" with mark, "No forecast. <reason>." (1178); unavailable and loading and error: panel absent until `depositsReady`.

Anchor `mineral-outlook.deposits` (line 175).

Footer sentences (lines 231-233):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| MO-F5.1 | "Use it to plan new deposits before the old ones empty." | CARD | Purpose. |
| MO-F5.2 | "Rates include governor, sector, commander and naval-admin bonuses." | DETAIL | `minerals.js:274` (governor, a quarter of the sector commander's bonus), `orbitalRate` (commander and naval-admin chain). |
| MO-F5.3 | "Orbital mining is an estimate that follows the game's formula with the crew share." | KEEP | Visible estimate label. `mineral.orbitalRate` is `estimated`; formula includes `crewFraction` (`crew.js:10`). |
| MO-F5.4 | "It may read low once a deposit is mined below half its original amount." | KEEP | Visible limit. Rule note: on a deposit mined below half the ledger ran up to two 0.01 accessibility steps above the formula. |
| MO-F5.5 | "A short crew, a damaged module, a miner with no commander and one outside any naval admin command are unobserved." | KEEP* wording | Ambiguous. In code a short crew scales the rate by the crew share (`crewFraction`); a missing crew figure, a missing commander bonus or an unsettled naval-admin chain makes the rate unavailable (`orbitalRate`, `orbitalMinerRate`, `minerals.js:293-304`); the miner read counts the class's mining modules and does not subtract damaged ones (`mining-data.js:71`). "Unobserved" can mean "no saved game has shown this case" (`crew.js` standing note). Reword per case. |
| MO-F5.6 | "Timeline: solid until half mined, lighter while accessibility falls, across N years." | DETAIL | Colour key for the timeline bar; `timelineWidth` 'half' and 'decline' segments (214-215). The bar has only a native title (MO-T03). |
| MO-F5.7 | "This continuous aggregate decline estimate holds mining capability and other flows fixed, omits per-increment, per-extractor accessibility rounding and has no proven error bound." | KEEP | Visible estimate label; duplicates MO-S20/MO-S21 on a different panel, so each panel keeps its own short copy. |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| MO-S40 | 1093-1105 | "—", "No decline", "Past half", "N years" (Half mined in); "—", "Not being mined", "N years" (Empty in) | visible | KEEP | State text. |
| MO-S41 | 1176-1190 | Expanded notes: "No forecast. <reason>.", "Nothing is being mined here at the moment (no workers or a colony at zero efficiency).", "Accessibility doesn't decline here; at today's rate it's empty in N years.", "Accessibility holds at X until half the deposit is mined, then falls toward 0.10, slowing output until it's empty in N years." | visible when expanded | KEEP | Verified against `depositForecast` (`minerals.js:331-345`). The "Nothing is being mined" parenthetical is incomplete: the forecast is idle when the rate is 0 or the amount or accessibility is 0, not only for the two causes named. |
| MO-S42 | 179-180 | Switch labels "All minerals", "Empty within N y" | visible | KEEP | Labels. |

Tooltip surfaces: MO-T01, MO-T03.

## MO tooltip surfaces

Template totals: 1 Vuetify tooltip, 2 native titles, plus generated and config surfaces below.

| ID | Type | Where | Text and source | Without hover? | Content class; home pending design |
|---|---|---|---|---|---|
| MO-T01 | Vuetify tooltip | 193-198 | Accessibility info icon: "Raised by a ground survey; the forecast uses the game's stored decline values." (shown only when `item.forecast.upgraded`) | no (icon visible, activator not focusable) | TIP. Matches the `minerals.depletion` rule caveat (survey can raise accessibility without changing the stored original). |
| MO-T02 | native title | 90 | Runway meter: `runwayLabel` ("—", "No activity", "Growing", "N years") | no | DEL-DUP: the label sits beside the meter in the same cell. |
| MO-T03 | native title | 213 | Timeline bar: `emptyLabel` ("—", "Not being mined", "N years") | no | DEL-DUP: "Empty in" column shows the same value; the bar's colour key goes to the card (MO-F5.6). |
| MO-T04 | generated tile titles | 716, 724, 730, 738 | `describeResult` of the shortest runway or the first unknown runway / `describeRule('mineral.runway')` / `describeRule('mineral.depositForecast')` / `describeResult` of mined total | no | TIP through the tile's shared mark (tile `result` or `rule`) |
| MO-T05 | native title (shared component) | `StatTiles.vue` 7-8 | Tile value title (the value itself unless given), note title in compact mode | no | Slice I |
| MO-T06 | config tooltip callbacks | 799, 1210 (`flowsOptions`, `lineOptions`); also projection callbacks | Chart readouts ("Year N", series values) | readout only | canvas-readout exception, slice I |
| MO-T07 | Vuetify tooltip family (component) | `DeficitSites.vue` 43-48 | Drive options "Jump drive": "The ship makes its own jump, so every explored jump point can be crossed." and "Stabilised only": "The ship has no jump drive that carries it (none, or one too small for its largest hull), so only a jump point stabilised on the side it leaves from can be crossed." (`colony-transit.js:49-52`) | no | POP or visible caption near the toggle. Proof: `colony-transit.js:116` ("only a jump point stabilised on the side the ship leaves from is crossed"). One-way trip. Mine bootstrap says "not stabilised on both sides" for a return trip; consistent. The same two strings appear in `/habitability` (HB-T04). |
| MO-T08 | native title (component) | `PageLink.vue` 3 | Each icon link: "<Page>: <name>" | no (aria-label carries it) | Slice I |

Non-hover gaps called out: the sparkline "Stock, last N days" (MO-S07) has no value readout at all; the two flows-dialog toggle buttons are icon-only; the runway thresholds (critical and warning limits) are stated nowhere on screen (`CRITICAL_RUNWAY_YEARS`, `WARNING_RUNWAY_YEARS`, `minerals.js`).

---

# /notebook (Notebook)

Sources: `pages/notebook.vue` (template 1-95), `components/notebook/ChangeDigest.vue`, `components/notebook/WorldTags.vue` (slice I). Four units: Economic changes since the last acknowledgment, New note / Edit note, Project notes, Body tags. No anchor at base. No page toolbar.

Topic grouping, section identity and presentation are pending design; no topic grouping is proposed. Candidate panel identities: digest (`notebook.digest`), form (`notebook.form`), list (`notebook.list`), tags (`notebook.tags`). All four elements render once `ready` (line 6). Body tags needs the shared tags component; the anchor sits on the panel in this page, the card text for the tag form is agreed with slice I because the same component serves the Galaxy Map.

Storage facts verified, needed for any "what changes" wording:
- A note is a record of the scenario repository (kind `economy.note`): kept for the branch (default) or for the whole campaign, in the race's own record; nothing is written to the save or to any order of the game (`economy-notes.js` header).
- A digest acknowledgment is a record of the race in its campaign and branch, kept in a store file of its own in the app (`economy-digest/campaign-<id>`) and in no shared document; the settings reset, the preferences export and import and the history backup and restore neither carry nor erase it (`economy-digest.js` header). The Civilian mining policy acknowledgement on `/minerals` is different: it is a race-scope view setting (`mineralsCmcTaxAcknowledged`) and does travel with the preferences export.

## NB-P1 Economic changes since the last acknowledgment (`ChangeDigest.vue`, lines 1-44)

Intended use: decide which observed changes in the race's economy still need attention and which can be acknowledged. Controls: per-item "Acknowledge"; main button labelled "Acknowledge all changes", "Take the open save as the boundary" or "Acknowledge the open save" depending on state; "Show them again". Inputs: two snapshots of the branch's history (the acknowledged one and the one recorded for the open save), the race's notes, followed colonies.

| State | Today |
|---|---|
| populated | Boundary line (14): "Compared with the save acknowledged at <date> and the open save at <date>."; coverage line (15); groups by object (finished production, bottlenecks, followed colonies, project notes) with chips and "Acknowledge" per item. |
| empty | `data-digest-none` (17): "No change in the figures compared." |
| filtered-empty | Same line: "Every change is acknowledged." plus (31) "N acknowledged change is/are hidden. A change that moves again after being acknowledged shows again." with "Show them again". |
| insufficient-data | "Not comparable, so no change can be stated:" then "<label>: a figure of one of the two saves is not stored" (27-28). |
| unavailable | "The campaign of the open save is not settled yet, so no acknowledgment can be read or kept." (9); "The open save has no recorded snapshot to take as the boundary." (36); `digest.reason` for non-ready states (11). |
| loading / error | Page `load-state` (line 4) for the page reads; `v-alert` with `problem` (8) for store, history and recording failures. |

Anchor `notebook.digest` on the card (ChangeDigest.vue line 2). The component renders inside the page's `ready` block.

Footer sentences (`data-digest-limits`, line 40):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| NB-F1.1 | "Use it to decide which changes still need attention and which can be acknowledged." | CARD | Purpose. |
| NB-F1.2 | "The digest groups the changes by the object they are about: installations and ships of the race, stockpiles that ran out or are back, the treasury, followed colonies and project notes." | DETAIL | `economy-digest.js` header and `KIND_TEXT` (664): Finished production, Bottlenecks, Followed colonies, Project notes. |
| NB-F1.3 | "Only the net change between two observed saves is shown, saves that were never observed are named as gaps, and acknowledged changes stay hidden." | DETAIL | Header: "net difference of two observed boundaries and nothing between them"; gaps are named by the visible coverage line (15), hidden count by the visible hidden line (31). |
| NB-F1.4 | "The digest says nothing of what happened between two observed saves: a build that finished and was spent, a stockpile that ran out and refilled, or a note edited and edited back leaves no trace." | KEEP | Visible limitation; header: "Anything that began and ended inside a stretch ... leaves no trace here". |
| NB-F1.5 | "A bottleneck here is a sum over the colonies reaching none or recovering, so one colony may still run dry under a positive sum." | KEEP | Visible limitation; `digest.stock` note: "a bottleneck only in the sense that the sum is none: one colony may hold stock while the rest run dry". |
| NB-F1.6 | "The acknowledgment belongs to the race on this branch: another branch, another race or another campaign never reads it, a fork starts with none, and an open save from before the boundary or from another history is not compared." | DETAIL | Record keyed race then branch within the campaign's store file (header). Visible `digest.reason` notices state the not-compared cases. |
| NB-F1.7 | "Acknowledging writes only the app's settings, never the save." | KEEP* wording | Imprecise: the record lives in a store file of its own in no shared document, and settings reset, preferences export or backup and restore do not touch it. Never the save: correct (all reads are selects). Keep one compact visible line near the main button with accurate wording. |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| NB-S01 | 5, 210-216 | Header caption "Not settled" / "N to show" / "Nothing compared" | visible | KEEP | State text. |
| NB-S02 | 8, 159-161 | Warning alert with the store, history or recording error text | visible when | KEEP | Error notice. |
| NB-S03 | 9 | "The campaign of the open save is not settled yet, so no acknowledgment can be read or kept." | visible when | KEEP | Unavailable-state notice. |
| NB-S04 | 14-15 | Boundary line and coverage line (generated by `coverageText`) | visible | KEEP | Data-quality notice (how many saves were seen between the boundaries). |
| NB-S05 | 17 | "No change in the figures compared." / "Every change is acknowledged." | visible | KEEP | Empty and filtered-empty text. |
| NB-S06 | 19, 57 | Group kind labels: "summed over the race", "colony", "body", "fleet", "tech", "designed tech" | visible | KEEP | Labels. |
| NB-S07 | 27-28, 222-224 | "Not comparable, so no change can be stated:" and "a figure of one of the two saves is not stored" | visible when | KEEP | Insufficient-data notice. |
| NB-S08 | 31, 226-228 | "N acknowledged change is/are hidden. A change that moves again after being acknowledged shows again." | visible when | KEEP | State text; the second sentence is a behaviour rule worth keeping next to the button. |
| NB-S09 | 36 | "The open save has no recorded snapshot to take as the boundary." | visible when | KEEP | Unavailable-state notice. |

No `v-tooltip` and no native `title` in this component. Three provenance marks (boundary coverage, per item, per unknown entry).

Card outline (`notebook.digest`): the digest compares two saves the app has seen; acknowledging sets the boundary for the next comparison; what the groups mean. Detail: NB-F1.2, NB-F1.3, NB-F1.6.

## NB-P2 New note / Edit note (lines 9-43)

Intended use: keep a plan about one object of the economy (body, colony, fleet, known tech or designed tech) with a status and the next action. Controls named in the UI: "About", "System" (for a body), the object picker (label follows the kind), "Include techs not yet researched" (techs), "Plan" (120 characters), "Status", "Next action" (200), "Share with every branch of this campaign", "Add note" or "Save changes", "Cancel"; on a stale edit, "Write over it" and "Keep what is stored". Status values: Idea, Planned, In progress, Blocked, Done, Dropped (`NOTE_STATUSES`).

| State | Today |
|---|---|
| populated | Form live. |
| empty | n/a. |
| filtered-empty | n/a. |
| insufficient-data | Picker hint (`pickHint`, 317-333): "Reading the objects of this save", "This save cannot give them: <reason>", "Pick the system first", "This save cannot give its bodies: <reason>", "A tech the race designed: its link reads not checked", "A colony link reads not checked: the save holds no date for it". |
| unavailable | Alerts: "The notes cannot be read here: <message>" (15); "The scenario records are not available in this window, so notes are not kept: <reason>" (16); "The campaign of this save is not settled yet, so notes wait for it." (17). |
| loading / error | Page `load-state`; save conflict alert (33-39); message alert (40). |

Anchor `notebook.form` on the card (line 9).

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| NB-S10 | 12, 286-288 | Header caption "Keep a plan about one object of the economy" / "N kept for the race" | visible | CARD | The first form is the only explanation of what a note is; first layer. When notes exist it turns into a count, so the purpose line vanishes. |
| NB-S11 | 317-333 | Picker hints (above) | visible | KEEP | Persistent hints; they carry the not-checked rule for colonies and designed techs at the point of choice. |
| NB-S12 | 15-17 | The three alerts (above) | visible when | KEEP | Unavailable-state notices. |
| NB-S13 | 33-39 | "This note was changed elsewhere after it was opened here. It now reads: <title> (<status>)." | visible when | KEEP | Conflict notice. |
| NB-S14 | 27 | Switch label "Share with every branch of this campaign" | visible | CARD | Label only; the default (this branch only) is stated in the list line (NB-S21) and in NB-F2.5. |

Card outline (`notebook.form`): what a note is (a plan about one object with a status and next action); a link ties it to the object and is re-checked on every read; notes stay in the app. Detail: object kinds and which links read "not checked" (NB-F2.3).

## NB-P3 Project notes (lines 45-81)

Intended use: review project notes, filtered by system, and judge whether a note still points at the object it was kept for. Controls: "System" filter (counted entries), per note "Edit", "Delete" with confirmation ("Delete it" / "Keep"), page link to the Galaxy Map.

| State | Today |
|---|---|
| populated | Rows: status chip, title, link chip "<Kind>: <name> (now <name>) · linked / gone / changed / not checked", "Stale" chip, "Next: <action>", place line, stale note or link note. |
| empty | "No notes yet for the race" (77) with ", apart from N that this version cannot read" when unreadable notes exist. |
| filtered-empty | "No note is in this system." (77). |
| insufficient-data | Link chip "not checked" (grey); unreadable note reasons (78). |
| unavailable | Absent when the page alerts above show. |
| loading / error | Page `load-state`. |

Anchor `notebook.list` on the card (line 45).

Footer sentences (`data-note-limits`, line 79):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| NB-F2.1 | "Use it to judge whether a note still points at the object it was kept for." | CARD | Purpose. |
| NB-F2.2 | "A note is checked against this save each time and is never moved to another object by its name: a rename keeps the link and shows the new name, and an object that has gone leaves the note stale with the name and system it had when the note was last kept." | DETAIL | `economy-notes.js` header: link worked out on every read, never stored; rename keeps the link; stale note stays readable with the name kept. The stale text is also visible per note (65). |
| NB-F2.3 | "A colony and a designed tech have no date in the save and an ID can be given again, so the link to one reads not checked and the note shows what holds that ID now, apart from the link." | DETAIL | Header: "a colony is never known ... a tech the race designed is never known". The row shows the not-checked chip (56) and the holder note (66). |
| NB-F2.4 | "A body in a system found after the branches parted, or a fleet with no creation entry, reads not checked on another branch." | DETAIL, KEEP* wording | Right for a body: known only when its system was found strictly before the branches parted (`unverifiedOf`, `history-milestones.js:316-336`, reason "parted"). Imprecise for a fleet: with no creation time the link reads not checked on every branch, the same branch included (reason "untimed", checked before the shared-history test). The qualifier "on another branch" applies to the body case only. |
| NB-F2.5 | "A note is kept for this branch unless it is shared; another race or branch never lists it." | DETAIL | Policy line is visible per note (63: "Kept for this branch only" / "Kept for every branch of the campaign"); header: kept for the branch or the campaign, in the race's own record. |
| NB-F2.6 | "Nothing here gives an order or writes the save." | KEEP | Safety line; header: "nothing is written to the save or to any order of the game: every read this module sends is a select." Keep it compact near Add note. |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| NB-S20 | 56, 128 | Link chip text "<Kind>: <name> · <linked / gone / changed / not checked / ambiguous>" (`LINK_WORDS`, 121) | visible | KEEP | Status words visible. |
| NB-S21 | 63 | "Kept for this branch only" / "Kept for every branch of the campaign" / ", made on another branch" | visible | KEEP | Policy text. |
| NB-S22 | 65, 274 | Stale note: "The <kind> is no longer in this save" or "with this ID is no longer the one that was linked". "It was last known as <name>..." | visible when | KEEP | Data-quality notice. |
| NB-S23 | 66 | `link.reason` plus ". An object with this ID that matches what was linked is now named <name>; nothing shows it is the same one." | visible when | KEEP | Data-quality notice (reason texts `LINK_STATUS_TEXT`, `history-milestones.js:244-250`). |
| NB-S24 | 77 | "No note is in this system." / "No notes yet for the race" + ", apart from N that this version cannot read" | visible | KEEP | Empty and filtered-empty text. |
| NB-S25 | 78 | Unreadable-note reasons (`note.reason`) | visible | KEEP | Data-quality notice. |

Tooltip surface: NB-T01.

## NB-P4 Body tags (lines 83-91, `WorldTags.vue`, slice I)

Intended use: personal tags on bodies in known systems, shared with the Galaxy Map. Controls: "Tag" filter, the tag form (`WorldTags`: Body picker, tag entry, suggestions, save, retag, clear). States: populated; empty "No body is tagged yet." / "No tag matches the filter" with ", apart from N that this version cannot read" (300-302); insufficient-data: picker hint variants (`world-tags.js:142-`: "The campaign of this save is not settled yet", "Reading the bodies of this save", ...); loading and error: page `load-state`, `tagProblem`, `tagMessage`. Anchor `notebook.tags` on the card (line 83). Text inside `WorldTags.vue` is slice I; this page owns only the anchor and the card, whose text names what a tag is and that the same tags show on the Galaxy Map.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| NB-S30 | 300-302 | "No body is tagged yet" / "No tag matches the filter" + unreadable count | visible | KEEP | Empty and filtered-empty text. |
| NB-S31 | `WorldTags.vue` 21 | "Not checked" chip with a native title `row.link.reason` | hover | slice I | Same pattern as NB-T01. |

## NB tooltip surfaces

| ID | Type | Where | Text and source | Without hover? | Content class; home pending design |
|---|---|---|---|---|---|
| NB-T01 | native title | 56 | Link chip: `entry.link.reason` (`LINK_STATUS_TEXT` or a specific reason) | no. For a link that is not "linked" the same reason is visible in the line below (66); for "linked" the reason repeats the chip word | DEL-DUP |

Total in the page template: 0 Vuetify tooltips, 1 native title. `PageLink` icons carry a native title through the shared component (slice I). Placeholder and hint props on the form are persistent hints (visible).

---

# /colony-outlook (Colony Outlook)

Sources: `pages/colony-outlook.vue` (template 1-301), `components/colonies/ColonistFloor.vue` (ownership conflict, see the table above). Six units: toolbar, stat tiles, Colonies, Ark population, Colonist floor, Mine bootstrap. No anchor at base.

Topic grouping, section identity and presentation are pending design; no topic grouping is proposed. Candidate panel identities: colonies (`colony-outlook.colonies`), ark (`colony-outlook.ark`), floor (`colony-outlook.floor`), bootstrap (`colony-outlook.bootstrap`); the toolbar (`colony-outlook.toolbar`) and the tile row (`colony-outlook.tiles`) are page-level surfaces. Conditional anchors needing a declaration and reason: the Ark panel renders only with Ark ships (line 172 `v-if="ark.ships.length"`); the tiles and the panels need `ready` (line 27). The tile row anchor attaches to the shared `StatTiles` root, which is slice I's component.

## CO-P1 Toolbar (lines 4-23) [page-level]

Intended use: choose the projection horizon, which basis counts the workers colonies need, whether to list only colonies needing attention, and search. Controls: "Horizon" (`horizonOptions`), "Workers needed" with "Today's installations" and "With the queue", switch "Only colonies that need attention", "Search colonies".

Definition of attention (verified, `attentionResult` in `colonies.js:361-371` and `visibleRows` at `colony-outlook.vue:664`): a colony needs attention when it is short of workers now or at the horizon, or its population outgrows its infrastructure's support within the horizon; with the queue counted, also a colony short on the way (`shortInBetween`) or possibly short during the horizon (`mayBeShortDuring`). Nothing on the page states this; the footer only mentions "the attention filter". The card must define it.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| CO-S01 | 12-15, 374 | "Workers needed": "Today's installations" / "With the queue" | visible | PENDING (CARD) | Labels; meaning is only in the footer (CO-F1.7, CO-F1.8). |
| CO-S02 | 18 | "Only colonies that need attention" | visible | PENDING (CARD) | Define attention as above. |
| CO-S03 | 6-9 | "Horizon" with "N y" | visible | PENDING (CARD) | Applies to projections and tile figures. |

States: toolbar always rendered. Loading and error via `load-state` at line 25 (`failedInputsText`, retry); no other state text.

Anchor `colony-outlook.toolbar` on the row (line 4): a page-level control row, not a panel. The home of its explanation is `pending design` (Q10).

## CO-P2 Stat tiles (lines 28, 667-745) [page-level]

Four tiles: "Population" (value and growth), "Colonies short of workers", "Infrastructure support reached within N y", "Infrastructure for N years of growth". Without colonies each shows "—" with "No colonies with a population" (671-673).

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| CO-S10 | 671-673 | "No colonies with a population" ×4 | visible | KEEP | Empty-state note. |
| CO-S11 | 699-703 | "Infrastructure needed is unavailable", "None needed", "Every colony with a colony cost has enough", "None needed by the colonies that can be read", "N BP, beyond what's built or on its way", "Cost unavailable" | visible | KEEP | State and data-quality text (`neededNote`). |
| CO-S12 | 696-697, 676-691 | Notes for short-of-workers and infrastructure tiles, including unknown counts | visible | KEEP | Data-quality counts (`unknownWorkers`, `unknownGrowth`, `unknownInfrastructure`). |

Tile titles are generated: `${value}. ${describeResult...}` for all four tiles (CO-T04). Hover only.

## CO-P3 Colonies (lines 30-170)

Intended use: find colonies that will outgrow their bodies or lack workers. Header legend (visible): "Workers", "Services", "Agriculture", "Working", "Free", "Short". A focus chip appears after "Only this colony" in an expanded row. Columns (`headers`, 745-757): Colony, Population, Growth / yr, Body capacity, Infrastructure, Workers now, "In N y", "On its way" (only when some colony has inbound colonists). Row links (icon buttons): Production, Colonization Planner, Commanders. Expanded row: "Population over N years" chart with notes, "Workers (millions)" table with Now, In N y, At worst, worker note, queue note, "Queued installations and shipyard upgrades" table (Job, Status, When, Workers needed).

Inputs and sources: `FCT_Population` (population, efficiency, infrastructure requirement, species modifiers), body environment, installations and shipyards, build queue and production forecast, inbound colonists, Ark ships, all races' surface populations.

States: populated; empty: the table sets its own empty text only when one colony is in focus (line 45: "This colony has no population, or does not belong to the race."), otherwise the shared default of the table component is shown, which is also what appears when the attention switch or the search hides every row (a gap: no tailored empty or filtered-empty text); insufficient-data: dashes with marks, "The worker split is unavailable for this colony." (`workerNote`); unavailable and loading and error as CO-P1.

Anchor `colony-outlook.colonies` on the card (line 30).

Footer sentences (lines 167-169):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| CO-F1.1 | "Find colonies that will outgrow their bodies or lack workers." | CARD | Purpose. |
| CO-F1.2 | "Population is a monthly-increment estimate: each step adds the annual rate times one twelfth of a year, with the temperature, colony costs, radiation and governor fixed at the snapshot." | KEEP | Visible estimate label. `colonies.populationProjection` note and assumptions (`colonies.js:63-64`): increments of one twelfth of a year; temperature, radiation, governor and species fixed. |
| CO-F1.3 | "All races' surface residents count toward crowding: the selected race's colonies grow together, while other races' surface populations stay fixed at their snapshot values." | DETAIL | `colonies.js:52, 63-64`. |
| CO-F1.4 | "Positive growth slows above a third of body capacity; an infrastructure shortfall causes shrinkage rather than a hard cap." | DETAIL | `colonies.js:42, 52, 181` ("Full growth up to a third of the body's capacity, then a linear fall to none at capacity") and 63. The one-third marker exists on the capacity meter (`meter-tick`, line 73) and is explained only by the hover title (CO-T02). |
| CO-F1.5 | "Only ordinary infrastructure supplies support; low gravity doubles the requirement, not the balance." | DETAIL | `colonies.js:83`. |
| CO-F1.6 | "Agriculture takes surface people first, then services take a share of surface plus orbital people." | DETAIL | `colonies.js:111, 260` ("agriculture from surface people first, then services from surface plus orbital people, reducing services rather than agriculture when the two fill the total"). |
| CO-F1.7 | "Workers needed are today's installations and shipyards, apart from a shipyard aboard a ship, which needs none." | DETAIL | `colonies.js:111` ("yards aboard ships need no colony workers"). |
| CO-F1.8 | "With the queue counted, they also include the installations queued and the shipyard upgrades under way, each from the date the production forecast supports." | DETAIL | `workforce-demand.js` header; the toggle "With the queue" is visible. |
| CO-F1.9 | "The first figure counts only completions with a supported date." | DEL-DUP | Visible in each expanded row as `committedNote` (1112-1121): "The first figure counts only the completions the forecast supports; "At worst" counts every completion that could happen by then...". |
| CO-F1.10 | "\"At worst\" counts every completion that could happen." | DEL-DUP | Same visible note. |
| CO-F1.11 | "A job with no date, a queued job the forecast may start in an order it did not try, and a continual upgrade add nothing to the first figure, and a paused or stalled job adds nothing certain." | DETAIL | `workforce-demand.js:51-223` (statuses "No date", "May start, adds nothing certain", "Date approximate", "Paused, adds nothing", "Stalls, adds nothing certain"). Per-job status is visible in the Status column (`EVENT_STATUS`, 339-350). |
| CO-F1.12 | "The figures for now and for the horizon are endpoints." | DETAIL | Tile comment (`recovered`, `possible`, lines 687-691) and `duringNote` in each row. |
| CO-F1.13 | "A colony short of workers on the way is not counted in them but stays in the attention filter, and its row names the month the shortage starts." | DETAIL | `visibleRows` (664) includes `shortInBetween`/`mayBeShortDuring`; `duringNote` is visible in the "In N y" cell (96). |
| CO-F1.14 | "Orbital population stays fixed over the surface horizon." | KEEP | Visible assumption; Ark rule `arks.*` assumptions. |
| CO-F1.15 | "A dash is a figure the save cannot support, and the mark beside it names what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified for infrastructure and worker cells; "Not needed" (no colony cost) is a known zero shown as text, not a dash. |
| CO-F1.16 | "Colonies short of workers today are also on the Warnings page." | CARD, KEEP* wording | The link opens the check "low efficiency populations" (`warnings/colonies.js:74-84`), which lists stored efficiency under 100% on colonies with people, not the worker split computed here. The statement is not proved by code (Q8). |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| CO-S20 | 63-64, 989-993 | "N in N y" and "+ N aboard Arks in orbit" / "+ people aboard Arks in orbit: —" | visible | KEEP | State text. |
| CO-S21 | 75, 983-988 | Capacity caption "N% of N" / "—" | visible | KEEP | State text. |
| CO-S22 | 79-83, 1037-1064 | Infrastructure column: "—", "Not needed" + "No colony cost", "Supports N", "At support limit", "Support limit in N years", "N per million, no projection", "N per million" | visible | KEEP | Verified against `infrastructureStatus`. |
| CO-S23 | 90-96, 1083-1111 | Worker figures `freeLabel`, "At worst N", `duringNote` | visible | KEEP | State text. |
| CO-S24 | 111, 112, 1212-1241 | "No projection: <missing>." and the projection notes: "Infrastructure supports N at the maximum colony cost; this threshold is reached within the horizon. A shortfall against the current requirement causes shrinkage.", "The infrastructure to keep it growing is unavailable.", "N more infrastructure, N BP (N years of this colony's construction), keeps it growing for N years.", "Body capacity is unavailable, so crowding is unknown.", "Past a third of the body's capacity, so growth is slowing." / "Growth starts slowing at N on this body.", "Includes N colonists on their way." | visible when expanded | KEEP | Inline derivation next to the chart. Mostly duplicates CO-F1.4 and CO-F1.5 (shrinkage, a third): the visible notes stay, the footer sentences move to the card detail. |
| CO-S25 | 1083-1096 | `workerNote`: "The worker split is unavailable for this colony.", "Short of N now.", "Short of N in N years at ...: hold off on new ones, or bring colonists.", "Growth closes the gap within N years.", "Room for about N more factories, mines or similar (50,000 workers each) by then." | visible when expanded | KEEP, KEEP* last clause | The room estimate divides free workers by 0.05 for every installation (`/ 0.05`, 1094): right for the eight installation types with Workers 0.05 in `DIM_PlanetaryInstallation` (mines, factories and similar), not for the others (Terraforming Installation 0.125, Genetic Modification Centre 0.25, Research Facility 1.0, Forced Labour camps 0.005). "Or similar" is loose. |
| CO-S26 | 134-135, 1112-1121 | `committedNote` text (quoted in CO-F1.9) | visible when expanded | KEEP | Verified. |
| CO-S27 | 339-350, 1147-1160 | Event statuses ×11: "Dated", "Date between", "Date from some orders", "No date", "Paused, adds nothing", "Queued, adds nothing", "Stalls, adds nothing certain", "Beyond the forecast", "May start, adds nothing certain", "Date approximate", "Short of minerals" | visible when expanded | KEEP | State text. |
| CO-S28 | 154 | Per-job limit lines (for example the shortfall of Duranium and Neutronium, `workforce-demand.js:220`) | visible when expanded | KEEP | Data-quality text. |
| CO-S29 | 36-43 | Legend "Workers", "Services", "Agriculture", "Working", "Free", "Short" | visible | KEEP | Chart key for the worker bar. |

Tooltip surfaces: CO-T01 to CO-T03, CO-T05, CO-T06.

Card outline (`colony-outlook.colonies`): what each column answers, what the worker bar colours mean, what "attention" means, how the horizon works. Detail: CO-F1.3 to CO-F1.8, CO-F1.11 to CO-F1.13.

## CO-P4 Ark population (lines 172-242)

Intended use: see where orbital population sits and how much room is left for more. Shown only with Ark ships. Header: "Ark population" and `arkHeadline` ("N in orbit · empty berths N · N ships left out"). Columns (`arkHeaders`): Colony, Species, In orbit, Empty berths, Ships, Surface population. Expanded: ships table (Ship, Fleet, Aboard, Standard berths, Empty, Species, Orbit) and a "Why" table for ships whose attribution is unresolved. States: populated; empty n/a (panel absent without Ark ships); insufficient-data: dashes with marks, "N ships left out"; unavailable, loading, error as CO-P1. Anchor `colony-outlook.ark` (line 172), conditional.

Footer sentences (lines 239-241):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| CO-F2.1 | "Use it to see where orbital population sits and how much room is left for more." | CARD | Purpose. |
| CO-F2.2 | "Membership is evaluated separately from the saved fleet coordinates, strictly within 1 unit on each axis, with no move orders and no civilian function." | DETAIL | `arks.js:68` ("strictly within 1 unit on each axis, with no move orders and no civilian function"). |
| CO-F2.3 | "Systems do not restrict the match: coincident bodies can each count the same ship." | DETAIL | `arks.js:68, 97`. |
| CO-F2.4 | "An assignment to another colony on the same body holds the fleet there; no assignment, a proven absent target or one on another body permits reassignment." | DETAIL | `arks.js:68`. |
| CO-F2.5 | "Several possible receiving colonies on one body retain attribution alternatives, without guessing an order." | DETAIL | `arks.js:33`. |
| CO-F2.6 | "A figure remains available when every alternative gives the same contribution, including zero people aboard an empty ship." | DETAIL | `arks.js:33, 97`. |
| CO-F2.7 | "Body rows and the headline count each applicable ship once, even when its colony attribution is unresolved; the headline keeps the same fleet assignment across bodies rather than treating their alternatives independently." | DETAIL | `arks.js:97`. |
| CO-F2.8 | "Body censuses at coincident coordinates are not additive ship inventories." | DETAIL | `arks.js:97`. |
| CO-F2.9 | "Empty standard berths are room, not people, and people beyond the berths are not counted." | DETAIL | Occupied is `min(aboard, berths)`, empty is `max(0, berths - aboard)` (`arks.js:202-203`). |
| CO-F2.10 | "Orbital people count toward services and manufacturing workers but not surface growth or agriculture." | DETAIL | `colonies.js:111` (services use surface plus orbital people, agriculture surface people). |
| CO-F2.11 | "Saved positions, assignments and orbital numbers stay fixed over the horizon; orbital growth and surface transfers are not forecast." | KEEP | Visible assumption. |
| CO-F2.12 | "An unknown cargo category or other relevant input leaves dependent figures unavailable rather than empty." | KEEP | Unknown-versus-zero rule (`arks.js:3`). |
| CO-F2.13 | "The mark beside a dash names what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified. |

Other strings: `arkHeadline` (623-627) and `arkCaption` (visible, KEEP). Header marks on the ships table (`arks.aboard`, `arks.berths`, `arks.emptyBerths`, `arks.species`, `arks.orbit`) are shared marks.

## CO-P5 Colonist floor (`ColonistFloor.vue`, lines 1-155; ownership conflict)

Intended use: choose a source colony for a batch of colonists without leaving its industry short of workers. Controls: "Batch (M people)" (hint "Blank: no outcome is worked out", persistent, 13), per-row "Retained floor, M" fields (placeholder "None", 40), row expand; "Role", "Bound by" chips. Columns (`HEADERS`): Colony, Role, Population, Workers spare, Retained floor, M, Staffing floor, Can give, Bound by, Left, Workers short, Emigrants. Expanded: "Workers, today and after the batch", "Emigrants and pickups", with the queue ("Supported completions", "Every completion"). Headline: "No batch entered" / "The batch is not a number" / "N of N colonies over the limit, N smaller than the batch, N not known".

Inputs: the Colony Outlook's rows, `loadColonistSources` (emigrants, shipping-line pickup eligibility). States: populated; empty "The race has no colony to list." (18); insufficient-data: "Short today", dashes with marks, "Not read: <reason>." (16), "Unavailable, <missing>." (129), "Unknown" for future pickups (119) with `missingText` (123); unavailable, loading, error: `load-state` (8) while the read is in flight or failed; invalid batch: "A number of at least 0" (13). Anchor `colony-outlook.floor` on the card (line 2).

Footer sentences (line 150):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| CO-F4.1 | "Choose a source colony without leaving its industry short of workers." | CARD | Purpose. |
| CO-F4.2 | "Each row shows what remains if the batch leaves that colony alone." | CARD, KEEP* wording | Ambiguous wording ("leaves that colony alone"): each row shows the population left and the workers short after that colony gives the batch (`outcome.remaining`, `outcome.shortage`). |
| CO-F4.3 | "As in the Colonies panel, services and agriculture take the workers the remaining population needs before any are available for industry." | DETAIL | `colonist-floor.js:1` and `workerSplit` (`colonies.js:260-266`). |
| CO-F4.4 | "The staffing floor is the lowest population that can staff today's installations and shipyards, apart from a shipyard aboard a ship, which needs none." | DETAIL | Rule `colonistFloor.staffing` (`colonist-floor.js:33`). |
| CO-F4.5 | "A colony already short of workers can give none." | DETAIL | `alreadyShort` gives limit 0 (`colonist-floor.js:177`); the expanded note (`limitNote`, 86) says it in the row. |
| CO-F4.6 | "Enter a retained floor for each colony." | CARD | Instruction; the field and its "None" placeholder are visible. |

Other strings:

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| CO-S40 | 13 | Hint "Blank: no outcome is worked out" | visible | KEEP | Unknown-versus-zero hint. |
| CO-S41 | 5, 309-324 | "No batch entered" / "The batch is not a number" / "N of N colonies over the limit..." | visible | KEEP | State text. |
| CO-S42 | 86, 355-366 | `limitNote`: "The limit is unavailable, <missing>.", "The colony is short of workers today, so no removal is counted as spare and the limit is 0. The result of the batch is still worked out.", "Staffing allows N, the retained floor allows N / no retained floor is set. The batch breaks floor and staffing." | visible when expanded | KEEP | State and data-quality text. |
| CO-S43 | 87 | "Infrastructure built supports N; with the deliveries on the way it supports N" | visible when expanded | KEEP | Data text. |
| CO-S44 | 94-123, 368-392 | Pickup table rows: "May load colonists" / "No: <reasons>", "Future shipping-line pickups ... Unknown" with `missingText` | visible when expanded | KEEP | Unknown-versus-zero text. |
| CO-S45 | 7 | `data-colonist-state`: `load-state` text | visible when | KEEP | Loading and error. |

No `v-tooltip`, no native title. The component renders 23 provenance marks.

## CO-P6 Mine bootstrap (lines 246-297)

Intended use: decide how to bring mining to a colony by comparing three routes: Import (build mines at another colony and carry them by freighter), Local industry, Ground-force assistance. Controls named: "Colony to gain mining", "Mine type", "Number of mines", "Builder for the import". The footer names only two of the four. Route cards show a status chip ("Works now", "Works with limits", "Blocked", "Unavailable"), a figures table, and the lists "Works now", "Limits", "Missing inputs".

States: populated; empty "Pick the colony that should gain mining capacity to compare the three routes." (267); insufficient-data: "The comparison needs a mine type the race can build and a position for the colony." (268), route "Missing inputs" lists; unavailable: "Not read: <problems>." with "Retry" (`data-bootstrap-problems`); loading and error: `data-bootstrap-state` with `load-state`. Anchor `colony-outlook.bootstrap` on the card (line 246).

Footer sentences (lines 294-296):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| CO-F3.1 | "Use it to decide how to bring mining to a colony: pick the Colony to gain mining and the Number of mines, then read what each route needs." | CARD, KEEP* wording | Name all four controls ("Mine type" and "Builder for the import" are omitted). |
| CO-F3.2 | "Each route builds the same number of mines of one type and shows what works now, what limits it and what the save does not say." | CARD | Verified: `routeBase` and the three sections. |
| CO-F3.3 | "Import builds them at another colony of the race, with the build time of that colony's idle construction capacity, and carries them by freighter; the freight deficit is the tonnage beyond one lift of the class and the labour deficit is the workers the manned mines need beyond the colony's free workers." | DETAIL | Rule `mineBootstrap.import` (`mine-bootstrap.js:44`). |
| CO-F3.4 | "A freighter class crosses a jump point not stabilised on both sides only with jump drives that cover its size, else it takes a route over stabilised jump points when one exists, and otherwise needs a jump-capable tender." | DETAIL | `freightOptions` (`mine-bootstrap.js:228-239`: `ungated`, `tender`, `detour`). |
| CO-F3.5 | "Local industry uses the colony's own idle construction capacity at its saved efficiency, so a colony short of workers builds slower." | DETAIL | `mineBootstrap.localBuild` note. |
| CO-F3.6 | "Ground-force assistance adds the construction rating of engineer formations at other colonies, weighted by their commanders' Production bonus, and a formation travels whole in one troop ship." | DETAIL | `mineBootstrap.groundAssistance` and `carryFormations` (`mine-bootstrap.js:500`: a formation is not split among ships). |
| CO-F3.7 | "It is unavailable where the save lacks the columns, and the figure is an upper bound because the assignment of engineers to fortification work is not saved." | KEEP | Unsupported-state notice and estimate label (assumption "no engineers are assigned to fortification work", `mine-bootstrap.js:56`). |
| CO-F3.8 | "Mines already installed elsewhere, free freighters and troop ships, the move time of troops and mineral stock beyond the colony's own are not counted." | KEEP | Visible limitation (assumptions, `mine-bootstrap.js:35, 44, 56`). |
| CO-F3.9 | "A dash is a figure the save cannot support, and the mark beside it names what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified. |

Other strings: route titles and status chips (visible), figure rows and the three bullet lists (generated text in `mine-bootstrap.js`; for example "No freighter: the whole N is a freight deficit." at line 343), the two empty-state captions and the problem line. All visible, KEEP.

## CO tooltip surfaces

Template totals: 0 Vuetify tooltips, 3 native titles. Generated and component surfaces added.

| ID | Type | Where | Text and source | Without hover? | Content class; home pending design |
|---|---|---|---|---|---|
| CO-T01 | native title | 50 | Star icon beside the capital: "Capital" | no, icon-only: the glyph is the only marker that a colony is the capital | KEEP* (visible text or accessible name), TIP optional |
| CO-T02 | native title | 70, 983-985 | Capacity meter: "Body holds N; growth slows past a third" / "Body capacity is unavailable" | no. The one-third tick on the meter has no visible key | TIP and a visible key; text also in CO-F1.4 |
| CO-T03 | native title | 87, 1077-1079 | Worker bar: "N M can work, N M needed" | no. The visible value is "free" only | TIP |
| CO-T04 | generated tile titles | 700 (`tile`) | `${value}. ${describeResult...}` ×4 | no | TIP through the tile's shared mark |
| CO-T05 | native title (component) | `PageLink.vue` 3 | Three icon links per row ("Production: <colony>", "Colonization Planner: <body>", "Commanders: <colony>") | no (aria-label carries it) | Slice I |
| CO-T06 | config tooltip callbacks | 1202 (`projectionOptions`) | Chart readout | readout only | canvas-readout exception, slice I |

---

# /habitability (Colonization Planner)

Sources: `pages/habitability.vue` (template 1-359), `components/planner/BodyDetail.vue`, `components/planner/ColonyWorksheet.vue`. Neither the page nor BodyDetail has a `.panel` footer or a `data-summary` card; all explanation lives in tooltips, menu captions, hints and generated notes. Eight units: toolbar (species, goal, terraformers, active systems, with the Filters menu), Ranking menu, Transit menu, Plan states menu, view row and selection bar, body table, body detail (expanded row), Colony comparison worksheet. No anchor at base.

Topic grouping, section identity and presentation are pending design; no topic grouping is proposed. Candidate panel identities: table (`habitability.table`), detail (`habitability.detail`), worksheet (`habitability.worksheet`). The toolbar (`habitability.toolbar`), the three menus (`habitability.ranking`, `.transit`, `.states`) and the view row (`habitability.views`) are page-level controls; whether they belong to the table panel is Q12. The three menus are lazily rendered, so each anchor sits on its always-present activator button (lines 80, 103, 141); the Filters menu is part of the toolbar card (activator at line 66). Conditional anchors needing a declaration and reason: table (`ready && rows && speciesRows.length`, line 201), detail (only after a row is expanded), worksheet (needs selected bodies and species rows, line 199). The toolbar renders before the load gate (line 4), so toolbar and menu anchors always exist.

Known defect to fix during migration, not by editing the layout check: the Terraformers field (lines 20-32) puts a provenance mark in the label and an append tooltip icon over the input; at large text scales they overlap and `check-typography` fails at base. The migration moves the info text into the card and the mark into the label row without the append slot.

## HB-P1 Toolbar (lines 4-161) [page-level]

Intended use: choose the species, the ranking goal, the terraformer count and which systems the table covers; filter bodies. Controls as labelled: "Species" (autocomplete; label mark flags species whose population the save does not give), "Goal" (People, Minerals, Both), "Terraformers" (number, at least 1, required), "Active systems" (multi-select with presets "Select All", "Select Unrestricted Systems", "Select Colonized Systems", "Select Inhabited Systems"; chips "All N systems", "+N more"), "Filters (n)", "Ranking", "Transit", "Plan states".

Preset meanings (verified, `habitability.vue:674-686`): unrestricted = systems without the military-restriction flag; colonised = systems holding a colony of the race (`OwnPopulations.length`); inhabited = systems with an own colony that has population. A preset is offered only when its set is non-empty and differs from all systems. None of this is explained on screen. The page spells "Colonized" in presets and "colonisation" in captions and hints; one spelling should be chosen in the card text.

Filters (verified at `habitability.vue:740`): "Hide Non-Terraformable" hides bodies whose best option is none or whose terraforming outcome is "No" (known bodies only); "Hide Without Minerals" hides bodies with no deposits (known absence only); "Hide Own Populations" hides bodies where the race has a colony; "Hide Other Populations" hides bodies with an alien colony; "Hide Terraformed" hides every body whose best option has no terraforming plan, meaning already liveable or not terraformable, so the label understates what it hides; "Hide Uninhabited" hides bodies with no people of any race. "Reset Filters" clears all six.

States: populated; empty: the no-species alert (HB-S10); filtered-empty: see HB-P7; insufficient-data: species marker; unavailable: `terraformResult` unavailable (HB-S15); loading and error: `load-state` (196) and the table `loading` bar.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| HB-S01 | 6, 562-566 | Species label mark (`habitability.speciesPopulation`) naming species with no stored population | visible | KEEP | Data-quality marker. |
| HB-S02 | 24-29, 577-585 | Terraformers info icon text: "Terraforming: N atm a year each[, at N% game speed]" / "Terraforming: the race rate or the game speed setting is not in the save" | hover | PENDING (CARD), PENDING (TIP) | HB-T02. Source `raceRules.TerraformingRate`, `TerraformingSpeed`. |
| HB-S03 | 37-39 | "All N systems", "+N more" | visible | KEEP | Labels. |
| HB-S04 | 47-55, 674-686 | Preset labels (above) | menu | PENDING (DETAIL) | Definitions go to the card detail. |
| HB-S05 | 69-74, 421-428 | Six filter labels and "Reset Filters" | menu | PENDING (DETAIL) | Definitions go to the card detail; "Hide Terraformed" label KEEP*. |
| HB-S10 | 197 | "The race has no colony with a species yet, so there is nothing to compare bodies against." | visible when | KEEP | Empty-state notice. |

Content outline (page-level controls; home `pending design`, Q10): species picks which population the comparison uses; goal ranks by people, minerals or both; terraformer count sets terraforming time; Active systems and Filters narrow the list. Detail: preset and filter definitions, the terraformer rate and game-speed source.

## HB-P2 Ranking menu (lines 78-100) [page-level]

Intended use: tune how targets are ranked. Opens a card titled "How targets are ranked" with a caption, six number fields (hints visible), a caption "Mineral weights...", eleven weight fields (hints visible), and "Reset ranking". Menu opens on click or keyboard (activator button, `aria-label="Ranking"`). Anchor `habitability.ranking` on the activator (line 80).

Menu caption sentences (lines 84-86):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| HB-F1.1 | "A body's worth is its prize (the people it holds, what its deposits are worth, or both), times three discounts that each halve it at the scale below: colony cost (before the race's colonisation tech, so the scale means the same for every race), years of terraforming, and AU from the nearest colony." | PENDING (CARD), PENDING (DETAIL) for the parenthesis | `habitability.rank` note (`colonization.js:97`): prize times a discount 1 / (1 + x / scale) per factor; each is 1 at zero and 1/2 at its scale (370). |
| HB-F1.2 | "A plan that drains surface water counts its minimum years, the terraformers' time, so its discount is the most that plan can earn." | PENDING (DETAIL) | `MINIMUM_TIME_NOTE` (`terraforming.js:970`) and BodyDetail `rankText` ("The terraforming time is a minimum, so the worth is the most the plan can earn."). |
| HB-F1.3 | "A plan that raises the pressure or the surface water to damp the seasons of an eccentric orbit counts that work, and its years, like any other step." | PENDING (DETAIL) | BodyDetail `dampeningNote` (391-404): a plan that raises dampening; `plan.dampening`. |
| HB-F1.4 | "Only a place to settle that holds the smallest colony or has deposits worth mining is ranked, and a target is "best" from {{ 25 }}% of the top one." | PENDING (DETAIL) | `minimumPeople` hint "Under this a body is only a target for its deposits" (433-440); `BEST_TARGET_SCORE = 25` (`colonization.js:40`). The interpolated 25 duplicates the view hint HB-T05 (best targets "at least 25% of the best one"): state the figure once. |
| HB-F1.5 | "The defaults work as they are." | PENDING (CARD) (reduce) | Reassurance with no code evidence. Keep only the verified clause: "Reset ranking" restores the defaults (`resetRanking`). |
| HB-F1.6 | "Mineral weights. Each deposit's value (the game's own: accessibility, raised for a big deposit) is multiplied by its weight and by how short the race is of that mineral." | PENDING (DETAIL), KEEP* wording | `habitability.mineralWorth` note (`colonization.js:78`): the deposit value (accessibility, raised for a big easy deposit and halved for a small one) times weight times scarcity. The parenthesis omits "halved under 10,000 t" and "nothing under 2,000 t counts" (`minerals.js:148-153`). BodyDetail line 180 says "halved under 10 kt". |

Hints and states: field hints (`RANKING_FIELDS`, 433-440): "Under this a body is only a target for its deposits", "Smaller deposits are worth nothing", "Deposit value a civilian complex site adds", "Worth halves at this cost, before colonisation tech", "Worth halves after this many years", "Worth halves at this distance from a colony" (visible persistent hints, KEEP). Weight hints `scarcityHint` (980-993): "No ledger in this save", "Unknown: the stock or the cargo in transit is not recorded", "Unknown: a ledger amount is not recorded", "xN: <label>, N years", "Not short" (visible, KEEP). States: no loading text inside the menu; scarcity text covers the unavailable ledger.

## HB-P3 Transit menu (lines 101-138) [page-level]

Intended use: set the representative ship for the Transit column. Fields: "Speed (km/s)", "Take from a ship class", toggle "Crossing jump points" with "Jump drive" and "Stabilised only", switch "Jump between Lagrange points when shorter", "Sort the Transit column by" with Time, Distance, Jumps. Anchor `habitability.transit` on the activator (line 103).

Caption sentences (lines 107-109):

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| HB-F2.1 | "The Transit column estimates one representative ship flying one way from the nearest colony with people to a body, by the shortest route over the jump points the race has explored." | PENDING (CARD) | `colony-transit.js:1-12`; rule `habitability.transitRoute`. |
| HB-F2.2 | "The speed and the drive are chosen here and never reveal a system or a jump point the race has not found." | PENDING (DETAIL) | Search runs on the explored graph only (`jump-graph.js`). |
| HB-F2.3 | "Planets, moons and the colonies on them keep moving, so every leg inside a system is as saved." | KEEP | Visible limitation. |
| HB-F2.4 | "Military restriction, danger and alien systems are not applied." | KEEP | Visible limitation; same assumption as `deficitSites.route` ("military restriction and danger are not applied"). |

Hints and drive text: "Blank: no time, only jumps and distance" (112), "Its top speed and whether its own jump drive carries it" / "The race has no ship that moves" (115) are visible persistent hints (KEEP); the two drive options and three sort options have hover-only hints (HB-T03, HB-T04). Transit state texts (`TRANSIT_STATE_TEXT`, `colony-transit.js:69`): "No colony to fly from", "No position", "Needs a jump drive", "No explored route" (visible in the cell, KEEP). The basis line (`transitBasisText`, `colony-transit.js:125`): "<speed> km/s, <drive>, Lagrange points used" appears inside the header tooltip only.

## HB-P4 Plan states menu (lines 139-158) [page-level]

Intended use: read what each Plan chip means and filter by state. Caption (lines 145-147): "The Plan column says what it takes to settle a body. Colony cost bands are read before the race's colonisation tech{{ skill note }}, as the game's Minerals window colours them; the infrastructure per million people (/M) is what the race actually pays. Click a state to show only those bodies." Per state: group heading, chip, rule text (`state.rule`, visible), count. Groups: Already colonised, Not a target, Mining, Terraform first, Settle now (`colonization-states.js`).

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| HB-F3.1 | 146 | "The Plan column says what it takes to settle a body." | menu | PENDING (CARD) | Purpose. |
| HB-F3.2 | 146 | "Colony cost bands are read before the race's colonisation tech{{ skill note }}, as the game's Minerals window colours them; the infrastructure per million people (/M) is what the race actually pays." | menu | PENDING (DETAIL) | Bands `COST_BANDS` (`colonization-states.js:14`): cheap below 2, moderate 2 to 3, costly 3 to 6, severe from 6, before the race's colonisation tech. Skill note variants: "" / " (×N here)" / " (a skill of 1 is assumed: the race row has none)" (587-593), a data-state notice (KEEP). |
| HB-F3.3 | 146 | "Click a state to show only those bodies." | menu | PENDING (CARD) | Instruction (`toggleStateFilter`). |
| HB-S20 | `colonization-states.js:61-211` | Twelve `rule` sentences, for example "The race has a colony here with people on it.", "Intelligence shows an alien colony here.", "Deposits worth 6 or more (the game's own threshold for seeding a mining colony) on a body too small to hold the colony worth planning for (see "Smallest colony" in Ranking). Plan it for the mines, not the people." | menu | KEEP | Visible legend text once the menu is open; the deposit-value threshold 6 and the cost bands are interpolated from constants. The same states are explained a second time by the hover text `state.text(facts)` (HB-T06) and in BodyDetail. |

Anchor `habitability.states` on the activator (line 141).

## HB-P5 View row and selection bar (lines 163-194) [page-level]

Controls: toggle with four views and counts: "Best targets" (hint "Places to settle next that are worth at least 25% of the best one"), "All ranked" ("Every ranked place to settle, from the best down"), "Colonies" ("Bodies where the race already has a colony or outpost"), "Other bodies" ("Everything else: alien colonies, bodies nobody can live on, bodies too small or poor to be worth the trip, and bodies whose state is unknown for lack of figures"); a count mark; body class chips (Planets, Moons, Asteroids, Comets) after the label "Show"; state chips for active state filters; the summary line "N bodies in N systems · N shown". Selection bar: "Isolate in Planner", "Isolate in Minerals", "Clear Selection" and chips.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| HB-S30 | 180, 744-752 | Summary line "N bodies in N systems · N shown" / "—" while loading | visible | KEEP | State text. |
| HB-S31 | 185-187 | "Isolate in Planner", "Isolate in Minerals", "Clear Selection" | visible when selected | PENDING (CARD) | Labels; "Isolate in Planner" narrows the list to the selected bodies (`filterBySelectedBodies`) and disables Active systems (35); "Isolate in Minerals" opens the Minerals page on them. |
| HB-S32 | 176-178 | Class chips, state chips | visible | KEEP | Labels. |

Anchor `habitability.views` on the view row container (line 163). Hover hints: HB-T05. A view always holds a body in the first view its rank and state fit (comment at line 442-443); the card says so (verified by `VIEWS.has` predicates, 443-452).

## HB-P6 Body table (lines 201-356)

Intended use: compare bodies for the chosen species and goal. Columns (`headers`, 782-794): "#", "Body", "Species", "Plan", "Colony Cost", "Holds", "Minerals", "Distance", "Transit"; row select and expand buttons (icon-only, no text or aria-label at lines 205-207). Only "#" and "Transit" carry a help marker ("(?)", HB-T13, HB-T14); the other seven headers have no explanation (Holds in particular: the number of people the body holds, `capacity`; Colony Cost: the figure behind the Plan chip).

Cell strings (generated unless noted; discoverability in the tooltip table): rank bar "Worth N% of the best target" (title, 214), `Colony` for settled rows (218), banned marker " · banned" (225), species "-" (231, 271), Plan chip text `state.chip(facts)` and hover text (HB-T06), cost with gravity class (HB-T16, HB-T07) and "N/A" with a reason title (HB-T17), Minerals (HB-T08 to HB-T10), Distance (HB-T11), Transit (HB-T12), "Rich" chip (284), "short of <minerals>" (291).

States: populated; empty: the page's no-species alert; filtered-empty: no `no-data-text` is set on the table (line 202), so the shared default text appears (gap); insufficient-data: dashes with marks (248, 266, 312), plan state "Not known" (`UNKNOWN_STATE`), "—" rank; unavailable and loading and error as HB-P1.

Anchor `habitability.table` on the card (line 201), conditional.

| ID | Where | Text | Shown | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|---|---|
| HB-S40 | 218 | "Colony" in the rank column for settled bodies | visible | KEEP | State text. |
| HB-S41 | 231, 271 | "-" for species and capacity of a body no species can settle (a hyphen, unlike the "—" used elsewhere) | visible | KEEP* | Unmarked absence; mixed dash glyphs. |

Card outline (`habitability.table`): what each of the nine columns answers, how rows are ranked, what the Plan chip colours mean; row actions (select, expand). Detail: dash and "N/A" semantics (`N/A` means the colony cost has no value for this species; `item.best.assessment.cost.reason` explains why).

## HB-P7 Body detail (`BodyDetail.vue`, expanded row)

Rendered inside the table's expanded row. Anchor `habitability.detail` on the component root (line 2), conditional on an expanded row; the card reads "Not on this screen" otherwise. No footer. Four `data-limits` attributes (108, 118, 122, 126) mark the limits table for checks only.

Visible explanatory strings (all inline, generated; KEEP unless noted):

| ID | Where | Text | Disposition and proof |
|---|---|---|---|
| HB-S50 | 4-5 | Plan chip and `state.text(facts)` sentence (for example "Colony: N live here across N colonies.", "Terraforming takes N with the terraformers and leaves the colony free, against N now. It then holds N.") | KEEP; the same text is the Plan chip's hover tooltip (HB-T06): that tooltip is DEL-DUP in an expanded row. |
| HB-S51 | 15-16 | Outcome chip "Terraformed: <label>" and `outcome.description` (for example "Already liveable for this species; nothing to terraform.", "Terraforming makes it free to colonise.", "Free to colonise at part of its orbit.", "Ends under 2: cheap, but not free.", "Ends under 4.", "Terraforming helps, but the colony stays expensive.", "Can not be terraformed to suit this species.", `OUTCOMES`, `terraforming.js:37-45`) | KEEP; "Ends under 2/4" depends on the colony-cost scale and has no unit. |
| HB-S52 | 19, 21 | "Not worked out for <species>: <missing> missing from the save, so the colony cost, the plan and what the body holds are unknown." / "<species> can't live on this body: <reason>." | KEEP (insufficient-data and unavailable notices). |
| HB-S53 | 26-43 | Colony cost card: "Now N · periapsis N · apoapsis N · skill ×N", factor rows (Temperature, Pressure, Dangerous gas, Breathable gas, Water, Gravity; `FACTORS`, `habitability.js:128`) with the limiting factor marked, "<gas> is above its safe level." | KEEP |
| HB-S54 | 46-51 | "What it holds": "Infrastructure: N per million people. Growth slows past a third of the capacity." | KEEP; the growth sentence matches `colonies.js:181`. |
| HB-S55 | 55-66, 439-448 | "Why it ranks here" lines and `rankText`: "Worth N for <species> after terraforming / , settled as it is. The terraforming time is a minimum, so the worth is the most the plan can earn. Rank N. N% of the best target's worth." / "Worth is not worked out for <species>: deposit figures are missing from the save." / "No species of the race can live here, so there is nothing to rank." | KEEP |
| HB-S56 | 72-75, 335-347, 970 | Blueprint summary: "<time> with the terraformers set by the race / no terraformers, N atm of Earth-equivalent work"; minimum-time note: "A minimum, not a finishing date: the terraformers remove only the water vapour in the air, and the surface evaporates more into it only in small steps and only while it is thawed, so the drain can take longer than their capacity needs, however many installations work." | KEEP (estimate label). |
| HB-S57 | 80-105 | Step lines "Set <gas> to N maximum atm. From N[, draining N% of the surface water with it], <time>.", lever notes, "Then wait for the surface to settle: About N for natural evaporation or condensation to bring the water to N%.", "A temperature limitation remains after this plan.", dampening note (391-404) | KEEP |
| HB-S58 | 107-132, 310-322 | Limits table "What limits the colony cost at each stage" (Stage, Colony cost, Limits the cost, Next limit) and notes: "Gravity below the species' minimum is fixed: no gas operation removes it, so the colony cost can't fall under N on this body (1 before the colonisation skill).", "A tidally locked body has its temperature factor divided by 5, and that stays whatever the atmosphere.", "Stages after the first are the plan's estimate: each gas operation completes in the plan's order. A drain changes the surface water inside its operation; later stages inherit that water and its dampening. Other condensation or evaporation settles at the end.", the drain-stage note (206): "The stages after a drain show it complete. It completes no earlier than its minimum time, and no stage is dated." | KEEP. Chip titles are hover-only (HB-T20). |
| HB-S59 | 135-148 | Tiles (`tiles`), "Installations to move the work within" / "Installations to finish within" with "N in N y" and the rate line: "Each moves N atm a year[ at N% game speed], before commander and colony modifiers. The race's colonies on this body are broken down below." | KEEP |
| HB-S60 | 150-153, 412-418 | No-plan text: "Already liveable for this species: nothing to terraform." / "<reason>." | KEEP |
| HB-S61 | 155-166 | "The race's colonies on this body" with capacity breakdown lines | KEEP |
| HB-S62 | 168-181 | Minerals block: "Not surveyed by the race yet. Ground survey potential: <level>.", "The survey found nothing on this body.", "Civilian mining complex candidate (<minerals>). <cmcNote>", and the caption "Deposit value N: each deposit's accessibility (raised for a big one, halved under 10 kt), times its weight and how short the race is of the mineral. Rich: The game seeds a mining colony from 6." and the distance line "N AU from <colony> over N jumps, by the charted route. The capital is N AU and N jumps away." | KEEP. "halved under 10 kt" matches `minerals.js:148-153`; "Nothing under 2,000 t counts" is not stated here. The mining threshold 6 is `RICH_DEPOSIT_VALUE`. |

## HB-P8 Colony comparison worksheet (`ColonyWorksheet.vue`, lines 1-39)

Intended use: compare candidate bodies on their raw figures. Visible only with selected bodies and species rows. Header "Colony comparison", control "Species" (placeholder "As the table shows each body"); every column sorts. States: populated; loading "The selected bodies are being worked out." (9); empty "Select bodies in the table to compare them here." (10); insufficient-data: "Deposits not surveyed" (26), per-row `note(item)`; dashes with marks. Anchor `habitability.worksheet` on the card (line 2), conditional.

Footer sentences (line 37), shown only with items:

| ID | Sentence | Destination (panel-scoped; vessel pending design) | Disposition and proof |
|---|---|---|---|
| HB-F4.1 | "Use it to compare candidate bodies on their raw figures; every column sorts." | CARD | Purpose; header buttons sort. |
| HB-F4.2 | "The cost is the species' colony cost on the body at the worst of its orbit, and the limit is the number of people the body holds before growth stops." | DETAIL | `cost.worst` (`colonization.js:392`); growth falls to none at capacity (`colonies.js:181`). The column is headed "Cost" in the worksheet. |
| HB-F4.3 | "Both are the figures of the body detail for the same species." | DETAIL | Both read `assessment.cost.worst` and `capacityNow`. |
| HB-F4.4 | "A figure that cannot be worked out shows a dash and names what is missing." | KEEP* (shared across panels, SH01; home pending design) | Verified. |
| HB-F4.5 | "Deposits show for bodies the race has surveyed. An unsurveyed body keeps its deposits unknown, and a surveyed body with no deposit of a mineral holds none of it." | KEEP | Unknown-versus-zero rule; the row shows "Deposits not surveyed" (26). |
| HB-F4.6 | "Amounts and accessibilities are as of the save; later ground surveys and mining change them." | KEEP | Visible limitation. |
| HB-F4.7 | "The columns are raw figures and are never combined into a score." | KEEP | Visible statement of what the table is not. |

Tooltip surface: HB-T22 (gravity class title).

## HB tooltip surfaces

Template totals: 14 Vuetify tooltips (several in `v-for`) and 3 native titles on the page; BodyDetail 1 tooltip and 4 titles; ColonyWorksheet 1 title. Nothing here is reachable without a pointer except where noted.

| ID | Type | Where | Text and source | Without hover? | Content class; home pending design |
|---|---|---|---|---|---|
| HB-T01 | Vuetify tooltip ×3 | 12-17, `colonization.js:19-21` | Goal options: "Rank by how many people the body holds", "Rank by what its deposits are worth, with civilian mining complex sites", "People and minerals, each as a share of a good colony" | no | TIP per option, one line each |
| HB-T02 | Vuetify tooltip | 24-29 | Terraformers info icon (inside the field, append slot): "Terraforming: N atm a year each[, at N% game speed]" | no. Also the geometry defect above | CARD detail, TIP |
| HB-T03 | Vuetify tooltip ×2 | 120-125, `colony-transit.js:49-52` | Drive options: "The ship makes its own jump, so every explored jump point can be crossed." / "The ship has no jump drive that carries it (none, or one too small for its largest hull), so only a jump point stabilised on the side it leaves from can be crossed." | no | POP or visible caption in the menu (choice text) |
| HB-T04 | Vuetify tooltip ×3 | 130-135, `colony-transit.js:57-61` | Sort options: "Days at the representative speed; unknown without a speed.", "Kilometres of the shortest route the ship may fly.", "Jump points crossed, ties by distance." | no | TIP per option |
| HB-T05 | Vuetify tooltip ×4 | 166-171, 443-452 | View hints (quoted in HB-P5) | no | TIP per option; the "25%" figure stays in one place (HB-F1.4) |
| HB-T06 | Vuetify tooltip | 236-241, 935-945 | Plan chip: `state.text(facts)` plus " Ranked N of the targets, <after N of terraforming / settled as it is>." or " Not ranked: too small or poor to be worth the trip (see Ranking)." | no | TIP; DEL-DUP in the expanded row where the same state sentence is visible (HB-S50) |
| HB-T07 | Vuetify tooltip | 251-258, 1019-1023 | Cost: "Now N, at periapsis N, at apoapsis N. The worst of them counts." | no | TIP. Proof: `cost.worst` is the figure shown (`colonization.js:392-393`). BodyDetail shows "Now N · periapsis N · apoapsis N" visibly. |
| HB-T08 | Vuetify tooltip | 276-281, 947-951 | Mineral value: "Deposit value N, rich from 6: <mineral N (xN, label)>, ..." (five deposits at most) | no | TIP. "rich from 6" matches `RICH_DEPOSIT_VALUE` (`minerals.js:150`). |
| HB-T09 | Vuetify tooltip | 285-290, `colonization.js:313-317` | CMC chip: "Qualifies for a civilian mining complex with <minerals>. The game also needs <conditions>." / "It meets the game's other conditions." | no | TIP; conditions list from `CMC_NEEDS` |
| HB-T10 | Vuetify tooltip | 293-298, 1027-1029 | "Unsurveyed": "No geological survey by the race yet. Ground survey potential: <level>." | no. A bare word whose meaning is hover-only | TIP; the same sentence is visible in BodyDetail (HB-S62) |
| HB-T11 | Vuetify tooltip | 303-308, 952-958 | Distance: "N AU by the charted route from <colony>, N jumps. The capital is N AU and N jumps away." | no | TIP; same text visible in BodyDetail |
| HB-T12 | Vuetify tooltip | 318-326, `colony-transit.js:199-209` | Transit: "From <colony>: N jumps, N AU in all, flown as <system N AU>, then <system N AU> (through Lagrange points)." / "No transit estimate: <missing>." | no | TIP |
| HB-T13 | Vuetify tooltip | 332-337 | "#" header "(?)": "Targets are ranked for the chosen goal. The bar is each target's worth against the best one. Colonies, alien colonies, bodies no species can live on and bodies too small to be worth the trip are not ranked." | no. The "(?)" is visible but its activator span has no focus path | CARD detail and TIP |
| HB-T14 | Vuetify tooltip | 340-346 | "Transit" header "(?)": "One representative ship flying one way from the nearest colony with people (<basis>). Sorting this column orders by <sort>. A body with no explored route the ship can fly, or with no speed set for the time, is unknown and sorts last. Set the basis under Transit." | no | CARD detail and TIP |
| HB-T15 | native title | 214 | Rank meter: "Worth N% of the best target" | no | TIP |
| HB-T16 | native title | 254, `habitability.js:51-55` | Gravity class abbreviation "LG", "LGR", "N" next to the cost: "Low gravity: below the species' minimum and too light to keep an atmosphere." / "Low gravity: below the species' minimum, heavy enough to keep an atmosphere." / "Above the species' minimum, but the species' whole range lies below the gravity that keeps an atmosphere." | no, icon-only: the visible token is a bare abbreviation | TIP and a visible key in the card |
| HB-T17 | native title | 261 | "N/A" cost: `item.best.assessment.cost.reason` | no | TIP |
| HB-T18 | native title | `BodyDetail.vue` 12 | Star icon on the best species button: "Best for the goal" | no, icon-only | KEEP* (accessible name) |
| HB-T19 | native title | `BodyDetail.vue` 30 | Gravity class (as HB-T16) | no | TIP; same fact as HB-T16 (SH18), home pending design |
| HB-T20 | native title ×2 | `BodyDetail.vue` 122, 126, 292 | Limit chips in the limits table, set only on chips with a lock icon: "Fixed: no gas operation changes it." (empty for the others) | no, icon-only: the lock glyph is the visible cue | TIP and a visible key |
| HB-T21 | Vuetify tooltip | `BodyDetail.vue` 83-88 | "Copy value" on the copy button after each target value | no. The button has no text and no aria-label | KEEP* (accessible name); TIP |
| HB-T22 | native title | `ColonyWorksheet.vue` 28 | Gravity class (as HB-T16) | no | TIP |

---

# Cross-cutting results

## Footer sentences and other strings judged wrong against the code

Contradicted by a code path or an export (DEL-WRONG). Eight further wrong statements sit in the pilot cards (MN-W01, MN-W02, MN-W04 to MN-W09) and are listed in the pilot table above.

| ID | String | Evidence |
|---|---|---|
| MN-F1.7 | By mineral footer, `minerals.vue:113`: "A dash is a figure the save does not record, never 0." | The Colonies column prints a dash when no colony is short, below reserve or unknown (`minerals.vue:106`): a flag that is absent, not an unrecorded figure. The Best untapped column prints an unmarked dash when no site exists (95; `bestSiteResult` returns none when nothing is untapped or unranked). |
| MO-F3.3 | MineralSupply footer, `MineralSupply.vue:58-60`: "A mineral reaches industry elsewhere only through mass-driver packets" | "Only" is false. Freighter loads and unloads also move a mineral between colonies (`DIM_MineralDataType` 7 Unloaded from Freighter, 8 Loaded into Freighter); the page reads no freighter orders and no freighter destinations (`mineral-supply.js:1`, rule `mineralSupply.cargo`), so those moves are unobserved, not absent. |

## Imprecise, incomplete or ambiguous sentences (rewrite when they move)

Not contradicted outright, but the wording does not match what the code does (KEEP* or the rewrite noted in the row). Ids point to the rows above for the evidence.

| ID | Problem |
|---|---|
| MN-F1.3 | "Mined" also counts automated mines and civilian mining complexes (a complex counts as ten mines) and any orbital miner with modules at the body. |
| MN-F1.4, MN-F2.6 | "Untapped" also requires no own colony with unrecorded installations; such a body is neither mined nor untapped. |
| MN-F2.7 | Distance origins include the capital, not only colonies of one million people or more. |
| MN-F3.8 | Headline order is body potential, accessibility, amount over all readable deposits; the Reserve column shows only Duranium and Gallicite. |
| MN-F4.2 | A system is also listed for a possible body or complexes of unknown count. |
| MN-F4.6 | Income and expenditure are full-year rate times complexes, not the ledger lines. |
| MN-F4.9 | The Controller column dash means no controller recorded, unmarked. |
| MN-F5.2 | Mass drivers also ship bought civilian output that never enters stock. |
| MN-F5.4 | "Packets ... are lost" is a page tally; the game rule has no code evidence. |
| MN-F6.8 | The throughput comparison sentence cannot be read as written. |
| MO-F3.9 | Four conditions in one sentence; unreadable. |
| MO-F4.3 | A deposit with no recorded amount is kept, not excluded. |
| MO-F4.5, MO-F4.9, MO-F4.10 | "The chosen colony" names two different colonies (builder and destination). |
| MO-F4.12 | Ranking continues with the larger deposit, then the name. |
| MO-F5.5 | "Unobserved" lumps four cases with different handling (scaled, unavailable, not subtracted). |
| MO-S41 | The idle note names two causes of several. |
| NB-F1.7 | The acknowledgment is kept in a store file of its own, not in the app's settings. |
| NB-F2.4 | A fleet with no creation time reads not checked on every branch. |
| CO-F1.16 | The Warnings check lists stored efficiency under 100%, not the worker split. |
| CO-F3.1 | Four controls, two named. |
| CO-F4.2 | "Leaves that colony alone" is ambiguous. |
| CO-S25 | "50,000 workers each" holds only for installations with Workers 0.05. |
| HB-F1.5 | "The defaults work as they are" has no code evidence. |
| HB-F1.6 | The deposit-value parenthesis omits the small-deposit halving and the 2,000 t floor. |
| HB-S05 | "Hide Terraformed" hides every body with no terraforming plan. |

The same sentence "A dash is a figure the save does not record, never 0 ..." with its "hover its mark" tail appears, as the same line or a close variant, in nine more footers (MN-F2.8, MN-F3.12, MN-F4.9, MN-F5.7, MN-F6.12, CO-F1.15, CO-F2.13, CO-F3.9, HB-F4.4) besides the wrong instance. It is verified for cells that carry a mark. The unknown-versus-zero rule is a limitation notice that stays visible; whether it is one shared statement or a line in each panel is pending design (SH01, Q17). The "hover its mark" tail goes away with the shared mark.

## Master list of tooltip surfaces

Measured in the templates by the same rule the debt gate uses (a `<v-tooltip` tag; `title=` or `:title=` in the template).

| File | `<v-tooltip>` tags | native `title` (static / bound) | Tag expansions |
|---|---|---|---|
| `pages/minerals.vue` | 6 | 19 (0 / 19) | 6 tooltips; deposits table tags in `v-for` cells |
| `pages/mineral-outlook.vue` | 1 | 2 (0 / 2) | 1 |
| `pages/notebook.vue` | 0 | 1 (0 / 1) | n/a |
| `pages/colony-outlook.vue` | 0 | 3 (1 / 2) | n/a |
| `pages/habitability.vue` | 14 | 3 (0 / 3) | 14 tags become 24 tooltips (goals 3, drives 2, sorts 3, views 4 in `v-for`) |
| `components/planner/BodyDetail.vue` | 1 | 4 (1 / 3) | per step and per chip |
| `components/planner/ColonyWorksheet.vue` | 0 | 1 (0 / 1) | per row |
| `components/minerals/DeficitSites.vue` | 1 | 0 | 2 (drive options in `v-for`) |
| `components/minerals/MineralSupply.vue`, `notebook/ChangeDigest.vue`, `colonies/ColonistFloor.vue` | 0 | 0 | n/a |
| Total | 23 | 33 (2 / 31) | |

The seed workload counted 4 static and 32 bound titles (36); the templates give 2 static and 31 bound (33). The difference was not traced.

Further surfaces, outside the template counts:
- Generated tile titles through `StatTiles`: 11 (minerals 3, mineral-outlook 4, colony-outlook 4). Hover only.
- Component-owned native titles on these routes: `PageLink` (every icon link), `StatTiles` (value, selectable tiles, compact note), `WorldTags` chip, `SystemMap` canvas and zoom buttons. Slices I and D.
- Chart readouts: 3 configured callbacks (mineral-outlook `flowsOptions`, `lineOptions`; colony-outlook `projectionOptions`). Canvas-readout exception, slice I.
- Provenance marks: minerals 74, mineral-outlook 17, colony-outlook 39, habitability 18, ColonistFloor 23, BodyDetail 6, ColonyWorksheet 5, MineralSupply 10, DeficitSites 8, ChangeDigest 3 (inventory-time counts of the tag in each file; base marks still use a native title).

Discoverability without hovering:
- None of the 33 native titles is reachable without a pointer. None has a visible cue.
- Of the 23 Vuetify tooltip tags, 7 have a focusable activator (a button or a link: goals, drives, sorts and views in `habitability`, the Ground chip link in `minerals`, "Copy value" in `BodyDetail`, the drive toggle in `DeficitSites`). The other 16 attach to spans, chips or icons that take no focus. Vuetify's tooltip binds focus listeners (`VTooltip.js`), so they would open on focus if the activator could take it.
- Visible cues exist on 5: the info icons in `minerals` (MN-T09), `mineral-outlook` (MO-T01) and `habitability` (HB-T02), and the "(?)" markers on two table headers (HB-T13, HB-T14).
- Meaning that exists only in hover text, with a bare glyph or abbreviation as the visible token (the invisible ones): the two-letter mineral codes in the strip cells (MN-T11); the gravity class abbreviations LG, LGR, N (HB-T16, HB-T19, HB-T22); the capital star (CO-T01); the one-third tick on the capacity meter (CO-T02); the lock icon on fixed limits (HB-T20); the star on the best species and the copy button (HB-T18, HB-T21); the unlabelled sparkline (MO-S07); the two icon-only toggle buttons of the sources and uses dialog (MO-S32); the select and expand icon buttons in the habitability table (HB-P6); "Unsurveyed" (HB-T10); "Orbital", "CMC" and "Ground" chips (MN-T12 to MN-T16).
- Thresholds stated nowhere: runway critical and warning limits (`CRITICAL_RUNWAY_YEARS`, `WARNING_RUNWAY_YEARS`); the accessibility bands exist as legend text only in the map panel.

## Page-level controls and the panels they scope

A composed page may mount a panel without its page's toolbar. The scope each control applies is therefore recorded here, taken from the template bindings and data loads (wording approximate where a binding was not traced to its last consumer). The home of each control's explanation is `pending design`; Q10 asks who owns it.

| ID | Page | Control | Scopes | Does not scope | Notes |
|---|---|---|---|---|---|
| PC01 | `/minerals` | Mineral select, and a row click in the deposits or By mineral tables | MN-P2 tiles, MN-P3 (row highlight), MN-P4 map, MN-P5 deposits, MN-P8 colonies | MN-P6 candidates, MN-P7 CMC by system, MN-P9 policy | `candidateRanking` and `cmcSummary` take no focus argument; `policyRows` is per colony. The pilot toolbar card says otherwise (MN-W01). |
| PC02 | `/minerals` | Systems select, map click, deep-link pick (the "Picked" chip) | the same panels as PC01 | the same panels as PC01 | A pick disables the Systems select. A row click sets the mineral only (MN-W02). |
| PC03 | `/minerals` | Options menu: Bodies, Accessibility from, Tonnes from, Reset options | ground counts (MN-P2, MN-P3), MN-P4 map, MN-P5 deposits | MN-P6 to MN-P9 | The Options note about the orbital limit (MN-S01) is repeated in the deposits footer (MN-F2.5). |
| PC04 | `/mineral-outlook` | Ledger window | ledger-derived flows: MO-P2 tiles, MO-P4 runway, MO-P5 uses, the dialog in MO-P3 | none known | MO-P6 and MO-P7 read page-supplied rows; whether the windowed flows reach them was not traced in this stage. No effect without a ledger (Q6). |
| PC05 | `/mineral-outlook` | Horizon | MO-P3 focus outlook charts, one MO-P2 tile (deposits emptying), MO-P4 runway bar length (`row.runway / horizon`, line 1054), MO-P9 deposits (Empty within N y switch, timeline) | not traced for MO-P5 to MO-P7 | Options 25, 50, 100 and 250 years (line 338). |
| PC06 | `/mineral-outlook` | Mineral select, and a row click in the runway table | MO-P3 focus outlook, the focus column and row highlight of MO-P4 and MO-P5, MO-P6 supply, MO-P7 sites, MO-P9 deposits (when All minerals is off) | MO-P2 tiles | The focus defaults to the mineral that runs out first once the forecast can say which (line 955). |
| PC07 | `/colony-outlook` | Horizon | CO-P2 tiles, CO-P3 colonies (In N y column, projection) | CO-P5 floor (no horizon prop, line 244) | Not traced for CO-P4 and CO-P6. |
| PC08 | `/colony-outlook` | Workers needed | CO-P2 tiles, CO-P3 colonies, CO-P5 floor (committed-view prop) | not traced for CO-P4 and CO-P6 | Basis options: today's installations, or with the queue (CO-S01). |
| PC09 | `/colony-outlook` | Attention switch and Search | CO-P3 colonies table only (lines 662-664) | CO-P2 tiles and CO-P5 floor, which read all rows (line 244) | The tile and the floor state their totals for all colonies while the table can show fewer rows. |
| PC10 | `/habitability` | Species, Goal, Terraformers, Ranking menu, Transit menu | HB-P6 table (scores, ranks, costs, transit), HB-P7 detail | HB-P8 worksheet, which has its own species picker and does not score | Whether the menus belong to HB-P6 is Q12. |
| PC11 | `/habitability` | Active systems, Filters menu, class chips, Plan states menu filter, view row | HB-P6 table rows | HB-P7 and HB-P8 | The view row keeps a body in the first view its rank and state fit (HB-P5). |

## Explanations shared by several panels

Each row is an explanation that the present pages state, in one form or several, for more than one panel. Under a panel-scoped model a panel mounted alone still has to make the explanation reachable. Every row is `pending design` (one shared home, a copy per panel, or a tip on the term); nothing here is decided. Row identifiers name the existing text.

| ID | Explanation | Panels sharing it | Where it sits now |
|---|---|---|---|
| SH01 | Unknown versus never 0 (the dash rule and "hover its mark") | MN-P5, MN-P6, MN-P7, MN-P8, MN-P9; CO-P3, CO-P4, CO-P6; HB-P8 | The same line or a close variant in nine footers: MN-F2.8, MN-F3.12, MN-F4.9, MN-F5.7, MN-F6.12, CO-F1.15, CO-F2.13, CO-F3.9, HB-F4.4. Other forms: MN-P3 (MN-F1.7, wrong as written), MO-P5 (MO-F2.4), MO-P6 (MO-F3.7), MO-P7 (MO-F4.13). The "hover its mark" wording goes away with the shared mark. |
| SH02 | What the mark beside a figure says | every panel that prints a figure with a mark: at least those in SH01 and the stat tiles (MN-P2, MO-P2, CO-P2) | No text today beyond the mark itself; owner is the shared component (slice I and S0). |
| SH03 | Accessibility bands (0.7 and up, 0.4 to 0.7, under 0.4) | MN-P3 (band meter), MN-P4 (legend), MN-P5 (meter), MN-P6 | MN-T05, MN-S33; the Options field "Accessibility from" (MN-S04, page-level) names no bands. |
| SH04 | "Mined": two definitions | MN-P2 (Deposits mined tile), MN-P3, MN-P5 against MO-P9 | MN-F1.3, MN-S13: a deposit counts as mined when its body has any mining installation or orbital module. MO-S11: a deposit is "being mined" when its rate is above 0. The same word carries two meanings. |
| SH05 | "Untapped" | MN-P2 (Best untapped site), MN-P3, MN-P5 | MN-F1.4, MN-F2.6. |
| SH06 | Deposit potential score (0 to 10) | MN-P5 (header tooltip and cell titles), MN-P2 (Best untapped site), MN-P6 (Potential column, no hint today) | MN-T09, MN-T10. |
| SH07 | Conditions for a civilian mining complex candidate | MN-P5 (CMC chip), MN-P6, MN-P7; HB-P6 (CMC chip), HB-P7 | MN-T15, MN-F3.1 to MN-F3.4, MN-F4.x, HB-T09. |
| SH08 | Alien colonies the race cannot see | MN-P5, MN-P6, MN-P7, MO-P9; note on MN-P2 | MN-F2.6, MN-F3.5, MN-F4.4, MO-F4.3, MN-S12. |
| SH09 | Reserve, mass driver and packet chain | MN-P8, MN-P9, MO-P6 | MN-F5.2 to MN-F5.5, MN-F6.7, MO-F3.4 to MO-F3.9. |
| SH10 | What acknowledging does | MN-P9 (view store, race scope) and NB-P1 (a store file of its own, outside settings reset, preferences export and backup) | MN-F6.11, NB-F1.7. The two stores differ; the words "acknowledge" and "kept" mean different persistence. |
| SH11 | Deposit decline shape (accessibility holds until half mined, then falls) | MN-P5, MO-P9 | MN-F2.4, MN-S43, MO-F5.6. |
| SH12 | Aggregate decline estimate caveat (continuous, flows held fixed, no proven error bound) | MO-P3 (caption), MO-P9 | MO-S20, MO-S21, MO-F5.7. |
| SH13 | Orbital mining size limit and what orbital miners can work | MN-P3, MN-P5, MN-P6, MN-P7; Options menu (page-level) | MN-F1.3, MN-T12, MN-T13, MN-F3.2, MN-F4.3, MN-S01. |
| SH14 | Worker-split rules (now, later, queue-counted) | CO-P3, CO-P4, CO-P5, CO-P6 | CO-F1.16 and the footers of CO-P4 to CO-P6. |
| SH15 | Growth slows past a third of capacity | CO-P3, HB-P7, HB-P8 | CO-F1.4, CO-S24, HB-S54, HB-F4.2. |
| SH16 | Orbital population stays fixed in the projection | CO-P3, CO-P4 | Footer sentences of both panels. |
| SH17 | Workers counted from the build queue (committed view) | CO-P3, CO-P5; switched by the page-level Workers needed control (PC08) | CO footers and notes. |
| SH18 | Gravity class LG, LGR, N | HB-P6, HB-P7, HB-P8 | HB-T16 (native title; the glyphs have no visible key). |
| SH19 | Plan states (the Plan chip colours and their text) | HB-P6 (chip tooltip), HB-P7 (header), Plan states menu (HB-P4, page-level) | HB-T, HB-F3. |
| SH20 | Cost bands and "the worst of its orbit" | HB-P6, HB-P7, HB-P8; Plan states menu (HB-P4, page-level) | HB-T07, HB-F4.2. |
| SH21 | Transit basis and drive options | MO-P7 (drive tooltips), CO-P6 (freight routes), HB-P6 (header and cell); Transit menu (HB-P3, page-level) | MO-T07, HB-F2.x. |
| SH22 | Link-status vocabulary (linked, gone, changed, not checked, ambiguous) | NB-P2 (hints), NB-P3 (list chips), NB-P4 (tags chip) | NB-S20, NB-F2.4. |
| SH23 | "Nothing changes the save" safety line | MN-P9, MO-P6, MO-P7, NB-P1, NB-P3 | MN-F6.x, MO-F3.x, MO-F4.x, NB-F1.7, NB-F2.x. |
| SH24 | Ledger-derived versus modelled figures | MO-P2, MO-P4, MO-P5, MO-P6, the dialog in MO-P3 | MO-F1.1 to MO-F1.6, MO-F2.2, MO-F3.x, MO-S12. |
| SH25 | Exact-tonnage hover titles | MN-P2, MN-P3, MN-P5, MN-P6, MN-P8, MN-P9 | MN-T01 to MN-T03, MN-T07, MN-T08. |
| SH26 | How worth is ranked | HB-P6 (header tip, rank meter), HB-P7 (Why it ranks here), Ranking menu (HB-P2, page-level), view row (HB-P5, page-level) | HB-F1.x, HB-T01, HB-T05, HB-T06, HB-T13. |
| SH27 | Default empty text with no tailored filtered-empty text | CO-P3, HB-P6, MO-P9 | Table component default (Q8). |
| SH28 | Page links (icon links to other pages) | MN-P5, MN-P6, MN-P9, CO-P3, NB-P3, HB-P7 | Native title from the shared link component. |

## Questions the code could not settle

1. Candidates versus systems (MN-P6, MN-P7): the candidate list tests that the body is near its star only; the systems panel also requires the star in reach (`cmc-candidates.js`, `cmc-summary.js:54`). The game rule documented in `docs/DATABASE.md` requires both. Changing the candidate rule is a behaviour change, not a migration step. Which panel is right to copy?
2. Ownership of `ColonistFloor.vue`: slice A (`briefs/slices.md` line 16) or integration (`dispatch/B-task.md`). Root decides before stage 2.
3. The race's mine output figure appears only inside the Deposits footer (MN-F2.2). Card prose may not carry a race figure. Where should it live once the footer goes: a column header hint, a tile, or nowhere?
4. Anchor id `minerals.orbital` is frozen but names orbital mining, while the panel is Civilian mining candidates. Keep for scheme stability or rename (for example `minerals.candidates`)?
5. "Packets bound for a colony that is gone are lost" (MN-F5.4): the page tallies such packets as lost (`mineral-supply.js:407-410`); no code or export shows the game discarding them.
6. Ledger window (MO-S01): the control stays active with no ledger, where it has no effect. Hide, disable, or add a one-line note?
7. CO-F1.16: does a colony short of workers always have stored efficiency under 100% (the Warnings check)? The page makes the two equivalent; the code does not.
8. Filtered-empty text: `/colony-outlook` colonies, `/habitability` table and `/mineral-outlook` deposits use the table component's default text. Tailored text is a page change; the state coverage gate requires the cards to describe it, not the page to change.
9. A wording choice, not a code question: the page uses "Colonized" (presets) and "colonisation" (captions). One spelling should be used in the new text.
10. Page-level controls (mineral and systems picks, Options, Ledger window, Horizon, Mineral, Workers needed, attention switch, Search, species, goal, terraformers, filters, view row): who owns each control's explanation, and does a section mounted without its page's toolbar carry its own scope pick? The candidates, systems and policy panels on `/minerals` ignore the picks that scope their neighbours, so what scopes a panel can be stated by the panel or by the control; undecided (PC01 to PC11).
11. Is a stat-tile row (MN-P2, MO-P2, CO-P2) a panel with its own identity and explanation, or a summary of the panels beneath it? Its figures read other panels' rows.
12. Do the three Colonization Planner menus and the view row (HB-P2 to HB-P5) belong to the Body table panel (HB-P6), or are they separate controls? Their menu captions (HB-F1 to HB-F3) need a home either way.
13. The two renamed pilot strings and the pilot topic arrays (MN-W11) are not owned by one panel: the subtitle spans MN-P5 and MN-P8. Retire them, or assign them?
14. Panel identity under the section-identity item: candidate ids here are page-prefixed, and one frozen id (`minerals.orbital`) is misnamed (Q4). Does a section id carry its page, and do the frozen ids stay?
15. Where guidance appears on a composed page: a page-level dock has no page to belong to once panels mount in any combination. Pending design.
16. Per-panel readiness: panels here wait on page-level gates (`ready`, `forecastReady`, `depositsReady`, Ark ships, selected bodies and species rows). A hosted section needs its own gate and its own "Not on this screen" reading. Conditional panels: MO-P3, MO-P6, MO-P7, MO-P9, CO-P4, HB-P6 to HB-P8.
17. Shared explanations (SH01 to SH28): one shared home, a copy per panel, or a tip on the term? When two panels carry one explanation with different detail (the word "mined", SH04), which definition governs?

Resolved while inventorying (no longer open): the CMC founding roll and ranking are documented in `docs/DATABASE.md` (civilian mining paragraph), so the Ground and CMC chip claims (MN-T15) are backed; the digest acknowledgment lives in its own store file (NB-F1.7); the policy acknowledgement lives in the view store (MN-W09); the supply hypothetical is plain page data, never stored (MO-F3.12); "stabilised on the departure side" and "not stabilised on both sides" describe one-way and round trips respectively (MO-T07).

## Migration and verification checklist (per source file)

For each file: remove the legacy markers named, add the anchors named, re-point the checks named, then confirm the new gate counts. The foundation repairs under review change shared pieces (`ProvenanceMark`, `store/guide.js`, `layouts/default.vue`, `check-help-*`, a state-copy resolver); none of this checklist depends on their final shape.

| File | Remove (legacy debt) | Panel identity candidates (anchors, declarations; pending design) | Notes |
|---|---|---|---|
| `pages/minerals.vue` | 6 footers, 6 tooltips, 19 titles; inline `guideTopics` | `minerals.toolbar`, `minerals.by-mineral`, `minerals.map` (restore), `minerals.deposits`, `minerals.orbital`, `minerals.cmc-systems`, `minerals.colonies`, `minerals.cmc-policy`; importable module for the pilot panel guidance (structure pending design) | `minerals.toolbar` names a page-level control. Four layout gaps from root, each assigned to its panel when received. Tile `result` fields for MN-T01 to MN-T03. |
| `pages/mineral-outlook.vue` | 3 footers, 1 tooltip, 2 titles | `mineral-outlook.toolbar`, `.outlook`, `.runway`, `.uses`, `.deposits` | Conditional declarations for outlook and deposits. |
| `components/minerals/MineralSupply.vue` | 1 footer | `mineral-outlook.supply` | MO-F3.3 deleted as wrong. |
| `components/minerals/DeficitSites.vue` | 1 footer, 1 tooltip | `mineral-outlook.sites` | Name both colonies in the card. |
| `pages/notebook.vue` | 1 footer, 1 title | `notebook.form`, `.list`, `.tags` | Tag card text agreed with slice I. |
| `components/notebook/ChangeDigest.vue` | 1 footer | `notebook.digest` | NB-F1.7 reworded. |
| `pages/colony-outlook.vue` | 3 footers, 3 titles | `.colonies`, `.ark` (conditional), `.bootstrap`; `.toolbar` and `.tiles` are page-level surfaces (Q10, Q11) | `check-mine-bootstrap` retargets. |
| `components/colonies/ColonistFloor.vue` | 1 footer (no shard entry) | `colony-outlook.floor` | Ownership first (question 2). |
| `pages/habitability.vue` | 14 tooltips, 3 titles | `habitability.table` (conditional); `.toolbar`, `.views`, `.ranking`, `.transit` and `.states` are page-level controls (Q12) | Terraformers overlap fix; menu captions: home pending design (Q12). |
| `components/planner/BodyDetail.vue` | 1 tooltip, 4 titles; `data-limits` hooks stay as test hooks or move to the new check | `habitability.detail` (conditional) | No footer to move. |
| `components/planner/ColonyWorksheet.vue` | 1 footer, 1 title | `habitability.worksheet` (conditional) | `check-colony-worksheet` retargets. |
