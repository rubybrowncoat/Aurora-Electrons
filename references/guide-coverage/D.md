# Slice D guide coverage

This file is the stage-1 migration and verification checklist for slice D: the routes `/map`, `/intelligence`, `/survey-progress`, `/lagrange` and `/history`, with the components those routes own (`components/map/RecoveryLedger.vue`, `components/history/ColonySeries.vue`, `components/history/StockRates.vue`, `components/exploration/SystemMap.vue`, `components/MapGlyph.vue`, `components/SystemView.vue`). It owns this section only. No file under `src/` was edited, nothing was committed or pushed, and `helper_slot` was 0. The base is `feature/contextual-guide` at `94e45b0489bbccee70e982995e23a6546d9aeebb`. `dispatch/D.md` lists `/minerals` and `/routes` among the slice's routes; this stage covers the five routes of its brief (Q-22), and `SystemMap` is inventoried here once for all four of its pages.

## How to read this file

Guidance is panel-scoped (owner direction D-P16): panels are to become composable sections of custom pages, so every row below belongs to one panel and every destination is panel-relative. A page-level overview, a tour, or a destination that depends on the page-level design is marked `pending design`. Elements that belong to no panel (stat tiles, toolbars, captions, load states, page-level alerts and the `PAGE_HELP` entries of `src/renderer/utilities/glossary.js`) are listed under "Page chrome of `/route`" and are `pending design` too. A sentence that several panels repeat is named once in "Shared explanations" and each panel's row points at it.

Dispositions (the code column of every per-sentence table):

| Code | Meaning |
| --- | --- |
| B | card body: instructional text that belongs in the guide card |
| D | card detail: a limit, a rule or a worked case under the body |
| V | stays visible with its figure: it governs safe interpretation (unknown versus never 0, caps, estimate labels, unsupported-state notices, warnings) |
| S | split: the sentence has parts with different destinations, named in the destination column |
| F | imprecise or incomplete against the code: kept, with the corrected wording described and the evidence cited |
| X | wrong or unsupported against the code: not to be carried over as written |
| R | redundant: another visible text, label or control already says it, or it names only a hover |
| T | short tooltip |

Per-panel layout: a `Field | Value` table (location, summary string, controls as they appear in the interface, intended use, inputs and data sources, data states, proposed topic and anchor id); the per-sentence table of the panel's `.panel-foot` block ("No `.panel-foot` today." where there is none); a table of the panel's other explanatory strings (captions, notices, legends, cell texts, hover texts, messages) with kind, disposition and code path; the tooltip surfaces of the panel (T-nnn, defined in "Tooltip surface inventory").

Conventions:

- Code paths are relative to the repository root. `docs/DATABASE.md` and `references/mechanics/intelligence.md` are read-only references; the first is absent from this worktree and was read in the main checkout. The 213 CSV exports in `.github/exports/` were consulted for column existence only (Q-02, Q-13).
- Proof for a claim is the code path that produces it, a registered rule note (`registerRule` in `src/renderer/utilities/`), `docs/DATABASE.md`, or `references/mechanics/intelligence.md`. A game rule that this app does not compute is marked "game rule, not computed here". A claim with no proof anywhere is marked `[INFERENCE]` or becomes a question (Q-nn).
- "Verified" means the code path was read and matches the sentence. A figure interpolated into a sentence (`{{ … }}`, `${…}`) is written `{n}` and must become a literal, a readout beside the panel, or a branch of the card's `state` selector: the frozen copy rule allows plain string literals only, with no concatenation, templates, interpolated figures or identifiers, no `you`, `we` or `my`, no release numbers and no `FCT_*` or `DIM_*` names in reader-facing copy.
- Proposed wording is described in the destination column ("reworded: …"); it is not final copy. Each anchor id has exactly one site; topic and anchor ids are `<pageKey>.<area>` with the page key of the route without its slash.
- "Shared, positional or pending": SH-nn names a shared explanation, "positional" marks a reference to a place ("below", "above", "the chosen span above", "this page") that must name a panel, "interpolated figure" marks a number or a name built into the sentence, "pending design" marks a destination the design review decides.
- Components owned by slice I (`StatTiles`, `ProvenanceMark`, `WorldTags`, `ChartCanvas`, `SeriesKey`, `PageLink`, `LoadState`) are named where they carry text and are not inventoried beyond that; their rule notes appear as "mark" rows.

## Counts

Counted from the tables of this file. A row can hold more than one string: a chrome row inventories a control group, a tooltip row can hold several texts (T-022 three, T-061 eight). Debt ceilings checked against `dispatch/D.md`: `map.vue` 18 titles (T-001 to T-018), `history.vue` 33 title sites (T-038 and T-040 to T-063; T-039, T-064 and T-065 are not title sites), `StockRates.vue` 4 (T-066 to T-069), `SystemMap.vue` 4 (T-030, T-031), `RecoveryLedger.vue` 1 (T-022), `intelligence.vue` 1 title (T-023) and 1 tooltip (T-024), `lagrange.vue` 1 (T-033), and 19 footers (the 22 sentence tables hold these 19 footer blocks, the captions of the two map cards, the Clear dialog and the Backup panel's explanatory block).

| Route | Panels | Sentence rows | Other strings | Chrome rows | PAGE_HELP lines | Tooltip surfaces (hover only, no text, visible) | Rows coded F | Rows coded X | Distinct wrong or imprecise statements (W) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `/map` | 3 | 19 | 31 | 13 | 8 | 22 (17, 3, 2) | 8 | 0 | 7 |
| `/intelligence` | 7 | 33 | 20 | 4 | 7 | 7 (6, 1, 0) | 8 | 1 | 6 |
| `/survey-progress` | 7 | 50 | 38 | 4 | 8 | shared with `/lagrange`: 3 (2, 1, 0) | 7 | 2 | 10 |
| `/lagrange` | 4 | 24 | 29 | 4 | 5 | 5 (5, 0, 0) | 8 | 0 | 8 |
| `/history` | 15 | 49 | 86 | 11 | 9 | 33 (32, 1, 0) | 8 | 1 | 10 |
| Total | 36 | 175 | 204 | 36 | 37 | 70 (62, 6, 2) | 39 | 4 | 42 (W-survey-positions is stated on two routes and counted once) |

Explanatory strings: 175 sentence rows, 204 other-string rows, 36 chrome rows and 37 PAGE_HELP lines, 452 in all. The PAGE_HELP crosswalks hold 10 further rows (a page overview per route and the glossary entries per route) that are `pending design` and not counted.

Foot item dispositions (the 175 sentence rows): B 33, D 75, V 19, S 11, F 28, X 3, R 6, T 0.

Other-string dispositions (the 204 rows): V 151, B 19, T 18, F 7, S 4, R 3, D 1, X 1.

PAGE_HELP lines (37): R 32, F 4, B 1. Most are redundant against the panel's own text or controls once the panel cards exist. The four coded F need correcting before they are folded in: `/map` lines 247 and 248 (W-map-pagehelp), `/lagrange` line 300 (W-lagrange-ships-hidden) and `/history` line 309, whose "5 y" example is not a span option. Two lines coded R carry a flaw as well: `/map` line 244 (Tag highlights systems, not bodies) and `/intelligence` line 261 (W-intel-pagehelp). `/intelligence` line 258, coded B, is the only text that says a row click selects the race (T-029).

Wrong or imprecise: 43 table rows (39 F, 4 X), 42 distinct statements (39 F, 3 X). The X statements, individually: the stall clause of the Communication foot (W-intel-stall), the Systems foot "(more around a heavier primary)" together with the expanded row's "(the primary's mass sets the points)" (W-survey-primary-mass, two rows) and the Colony series foot's "installations" claim (W-colony-installations). Six class-type transition clauses of the Classes foot have no support in the code or the references (W-intel-class-types, Q-06).

Tooltip surfaces: 70 rows; 62 are hover only, 6 have no text at all (T-019, T-020, T-021, T-029, T-032, T-039), 1 repeats a visible text (T-001) and 1 is partly visible (T-017).

Questions: 22 (11 type C, which the code could not settle, and 11 type D, which are design decisions).

## Remaining legacy-pattern debt

Drained to `0` entries in `AE-GUIDE-07` (`src/renderer/utilities/guide/legacy-debt/D.json` = `[]`). Every `.panel-foot`, `data-*-foot`/`data-*-limits` block, `<v-tooltip>`, and explanatory `title=`/`:title=` across the 9 Slice D files was replaced by `<section-guide>`, `<help-tooltip>`, or removed; retained safety/unknown notices use `data-rates-notice`, `data-retention-notice`, communication attempt notice, `RecoveryLedger` Unknown notice, and `lagrange` Unknown notice. Check scripts `check-alien-race-options.js`, `check-intelligence-classes.js`, `check-stock-rates.js`, `check-history-clear.js`, and `check-history-retention.js` were retargeted accordingly.

| File | Footer | Tooltip | Title |
| --- | --- | --- | --- |
| `components/exploration/SystemMap.vue` | 0 | 0 | 4 |
| `components/history/ColonySeries.vue` | 1 | 0 | 0 |
| `components/history/StockRates.vue` | 1 | 0 | 4 |
| `components/map/RecoveryLedger.vue` | 1 | 0 | 1 |
| `pages/history.vue` | 2 | 0 | 33 |
| `pages/intelligence.vue` | 4 | 1 | 1 |
| `pages/lagrange.vue` | 3 | 0 | 1 |
| `pages/map.vue` | 1 | 0 | 18 |
| `pages/survey-progress.vue` | 6 | 0 | 0 |

Where each occurrence is inventoried (the counts agree with the code: each `title` below was found by line):

| File | Pattern | Inventoried in |
| --- | --- | --- |
| `SystemMap.vue` | 4 titles (hover title at line 3; Zoom in, Zoom out, Fit the map at lines 5-7) | T-030, T-031 (`survey-progress.map`, `lagrange.map`; the file is also used by `/minerals` and `/routes`, slices B and C) |
| `ColonySeries.vue` | 1 footer (line 35) | `history.colony-series` block, 9 items |
| `StockRates.vue` | 1 footer (line 66), 4 titles (lines 10, 15, 60, 61) | `history.stock-rates` block, 6 items; T-066 to T-069 |
| `RecoveryLedger.vue` | 1 footer (lines 83-85), 1 title (line 58) | `map.recovery` block, 13 items; T-022 |
| `history.vue` | 2 footers (lines 246, 289), 33 titles (lines 19, 25, 45, 55, 117, 118, 135, 137, 138, 142, 148, 149, 158, 205, 215, 234, 323, 324, 339, 340, 351, 360, 361, 373-380, 437, 438) | `history.milestones` block (7), `history.retention` block (9); T-038, T-040 to T-063 |
| `intelligence.vue` | 4 footers (lines 75, 124, 256, 259), 1 tooltip (line 202), 1 title (line 31) | `intelligence.selected` (5), `intelligence.communication` (14), `intelligence.observed` (two views); T-023, T-024 |
| `lagrange.vue` | 3 footers (lines 69, 102, 144), 1 title (line 50) | `lagrange.bodies` (6), `lagrange.ships` (4), `lagrange.infrastructure` (11); T-033 |
| `map.vue` | 1 footer (lines 201-245), 18 titles (lines 40, 52, 53, 76, 77, 82, 83, 92, 120, 121, 122, 123, 141, 147, 187, 189, 209, 238) | `map.galaxy` block (8); T-001 to T-018 |
| `survey-progress.vue` | 6 footers (lines 79, 114, 145, 211, 233, 343) | one block in each of `survey-progress.systems` (5), `.fleets` (7), `.ground` (4), `.deployments` (13), `.targets` (6), `.formations` (12) |

Stage 2 must drain each entry in the change that migrates its panel. The check scripts that anchor on footer text and must be retargeted in the same change are listed in the verification record.

## Shared explanations

A sentence or a fact that two or more panels state is named here. In stage 2 the explanation is written once, in one card or one help popover, and the other panels point at it by panel name.

| Id | Explanation | Panels that state it | Where it should live | Evidence |
| --- | --- | --- | --- | --- |
| SH-01 | Unknown is never 0: a figure the save does not hold reads as unknown, and an absent result is not a zero (also "none detected is not none there", "a stock that was not recorded is left out", "None of them is a zero") | map legends and side panel, intelligence panels, `survey-progress.targets`, `.formations`, `lagrange.infrastructure`, `history.stock-rates`, `history.colony-series`, charts | stays visible beside each figure (V); one wording per panel, never a shared hover | provenance results (`unavailable`, `valueOrNull`) in `src/renderer/utilities/provenance.js`; the per-panel rows |
| SH-02 | "Positions as on the game's galactic map" and the map gestures (wheel zoom, Shift for faster zoom, drag to pan, click to select) | `survey-progress.map`, `lagrange.map` (and `/minerals`, `/routes`, other slices) | one card body per page for the same component; the component's own help once | `src/renderer/components/exploration/SystemMap.vue:30, 67-83` |
| SH-03 | What a cluster is: made from a multi-selection, one system in one cluster, kept together by Arrange, shown by Colour by and Borders | `map.galaxy` (legend, side panel) and the Arrange menu (page chrome) | `map.galaxy` card body; the Arrange menu keeps its one visible sentence | `src/renderer/pages/map.vue:198, 1380-1409` |
| SH-04 | What "ground survey potential left" means (a stored potential from 1 to 5, 0 when done or none) and the bodies it lists | `survey-progress.ground`, `survey-progress.targets` | `survey-progress.ground` card body; the targets card names that panel | `docs/DATABASE.md:89`; `src/renderer/utilities/specialist-deployments.js` (`geoTargets`) |
| SH-05 | The definition of a remote ground formation (stationed at no colony of the race) | `map.galaxy` (Remote mark legend), `survey-progress.formations` | one literal definition, used by both cards | `src/renderer/utilities/remote-formations.js:26-29` |
| SH-06 | What the hostile contact interrupt setting does (it silences the interrupt only; the event is still logged; a system with no stored setting is not silenced) | `intelligence.selected`, `intelligence.observed` | `intelligence.selected` card detail; `intelligence.observed` names it | `src/renderer/utilities/intelligence.js:159-165, 450-470` |
| SH-07 | Merge, Replace and Keep, and what a clear, a restore and a change of retention do to snapshots, colony series, event archives and observation records; what a branch is | `history.retention`, the Clear dialog, `history.backup`, `history.campaign`, `history.colony-series`, `history.milestones` | one help popover reached from the policy toggle of `history.backup`; the Clear dialog keeps its effect line; `history.campaign` holds the branch definition | `src/renderer/utilities/history-backup.js:3-15` |
| SH-08 | The role chips Geological, Xenoarchaeology, Other, Role not known and their kept setting | `survey-progress.formations`, `survey-progress.deployments` (its own two roles), the `/map` tracker menu | the labels are visible controls (V); the setting is shared across the two pages | `src/renderer/utilities/remote-formations.js:6-11`; `src/renderer/pages/map.vue:226, 682` |
| SH-09 | How a link to an object stays attached (never moved to another object by its name; an identifier can come back for another object after a rewind) | `map.galaxy` (body tags), `history.milestones` | `history.milestones` card detail; the tag form (slice I) states one clause | `src/renderer/utilities/history-milestones.js` (`checkLink`) |
| SH-10 | Empire History is not kept for a special faction (Precursors, Invaders, Rakhas and the like), and the page shows a notice instead | `intelligence`, `history` (both as page-level notices) | stays visible on each page; one wording | `src/renderer/utilities/history.js:320-321` |
| SH-11 | What the observation record is and the rule "observed since is the first capture that saw it" | `survey-progress.formations`, `map.recovery` | the two cards share `OBSERVATION_PURPOSE` and `OBSERVATION_RULE` as literals | `src/renderer/utilities/observation-view.js:32-33` |
| SH-12 | Saves are only read, never changed (the one exception is Save positions on `/map`) | `history.colony-series`, `history.retention`, the Clear dialog, `survey-progress.deployments` ("No assignment is issued") | one statement at the app level; each panel drops its sentence (R) | `docs/DATABASE.md:397` |
| SH-13 | A jump point stabilisation order gives no time left, because the order's time has no known unit | `lagrange.ships`, `lagrange.infrastructure` | `lagrange.infrastructure` card detail; `lagrange.ships` names that panel | `src/renderer/utilities/jump-infrastructure.js:21-27` |

## `/map`

One page, one map card. The toolbar above the card, the legend in the card head, the side panel beside the canvas and the tracker menu in the card foot are parts of that card; the two fullscreen dialogs (System view, Recovery ledger) are panels of their own that the page owns, and the Save positions dialog is a confirmation. The page reads the whole save at once and shows one `LoadState` (failed inputs with Retry) above everything.

#### `map.galaxy`: Galaxy map card (canvas, legend, side panel, tracker)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/map.vue:88-246 (card), toolbar 6-86 (page chrome, below) |
| Summary string (`data-summary`) | "Explore known systems and jump links, coloured by the selected measure with markers chosen in Show." (src/renderer/pages/map.vue:88) |
| Controls as they appear | In the card: legend (Show, Borders and layer rows; Discovery era slider "The map as the race knew it at the end of a year"), canvas, icon buttons Centre on the capital / Centre on {system}, Fit the map, Lock the map / Unlock the map, Export as PNG, minimap (unlabelled), Stop (while a layout runs), side panel (Close, Linked systems chips, Body tags, Show in System view, Jump point infrastructure, Clear, Minerals, Colonization Planner, Survey progress, Ground formations, Lagrange points, Route here, Game log, System view, Pin in place / Unpin, Remove from cluster; with several systems: Minerals, Colonization Planner, Pin in place / Unpin, Make a cluster, Remove from clusters), tracker menu (binoculars button "Show on the map"; Round the marker: Habitable worlds, Ruins, Ancient constructs, Aether rifts, Wrecks, Ships, Shipyards, Waypoints, Remote ground formations, Alien contacts now, System flags, Tagged bodies; Under the name: Danger and protection, Discovery date; Remote ground formations by role; Dim systems with none of these; Hierarchy: Restrained, Emphasised). Right-click menu on a system: four icon-only commands (T-019). The toolbar controls (Find, Colour by, Borders, Tag, Arrange, Free layout, Revert, Recovery, Save positions) are in "Page chrome of /map". |
| Intended use | Reads the race's known systems and jump links as the game's galactic map, coloured by one measure (Colour by) with chosen marks (Show) and optional borders; picks systems to open Minerals, the Colonization Planner, Survey Progress, Lagrange, the Route Finder, the Game log or the System view; lays the map out (Arrange, Free layout) and writes positions to the save. |
| Inputs and data sources | Known systems `FCT_RaceSysSurvey` (name, `Xcor`/`Ycor`, `ControlRaceID`, `SectorID`, `DiscoveredTime`), `FCT_System`, `FCT_Star`/`DIM_StellarType`, `FCT_SystemBody` and `FCT_SystemBodySurveys` (geological survey), `FCT_SurveyLocation`/`FCT_RaceSurveyLocation` (gravitational survey), `FCT_Population`, `FCT_SectorCommand`, `FCT_AlienRace`, `DIM_KnownSystems` (galactic distances, light years); jump links through `utilities/jump-graph.js`; Show marks add wrecks, ships, shipyards, waypoints, contacts, flags, ground formations and tagged bodies. Rules: `map.markerSize`, `map.legendCount`, `map.surveyShare`, `map.colonyFill`, `map.bodiesByCost`, `map.ruinState`, `map.dangerFlag`, `map.discoveredDate`, `map.kmFromOrigin`, `map.jumpsFromOrigin`, `map.linkDistance`, `map.galacticDistance` (src/renderer/utilities/map-figures.js:15-130, map-features.js). |
| Data states that matter | Loading and failed reads: the page `LoadState` (src/renderer/pages/map.vue:3). Empty: "The race knows no systems yet." (map.vue:133); Arrange, Recovery and Free layout are disabled. Per layer: Habitability "Colony costs unknown" and its variants, Discovery "Dates unknown: the game's start year is not read", "Date found not stored (n)", Colonies "Population not stored (n)", Travel "n charted jump points have no stored position; routes leave them out", Remote "reading the ground formations" and "unknown, the save lacks …". Busy: a phase label and a progress bar with Stop. Not shown: a selection that leaves the map. |
| Proposed topic and anchor id | `map.galaxy` (topic, one panel-scoped card, with a `state` selector for the empty and per-layer unknown states). Sub-areas proposed as separate anchors, each one site: `map.legend` (card head), `map.tracker` (the tracker button), `map.side` (the side panel), `map.layout` and `map.layers` (toolbar menus, page chrome, pending design). Whether the tracker and side panel are cards of their own or sections of `map.galaxy` is pending design. |

Block `src/renderer/pages/map.vue:201-245` (8 items; the tracker `v-menu` shares the block).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see the race's reach, plan where to go next and lay the map out. | B | body (card purpose) | src/renderer/pages/map.vue:355-367 (the measures), 2693-2731 (right-click menu to Minerals, Colonization Planner), 163-182 (links onward), toolbar Arrange and Save positions | |
| 2 | Positions are the game's galactic map, in its units; | F | body, corrected: the systems start where the game's own galactic map has them (the race's survey rows); they stop being the game's once Arrange, Free layout or a drag moves them, until Save positions writes them or Revert puts them back | src/renderer/pages/map.vue:521 `keptMaps` (unsaved moves kept per campaign and race), 3283-3320 save, 2480-2490 `movedIds`; docs/DATABASE.md:247 (positions are per race, `FCT_RaceSysSurvey.Xcor`/`Ycor`, map units) (W-map-positions) | |
| 3 | markers grow with the people living there<provenance-mark rule="map.markerSize" /> | F | detail, reworded: a marker grows with a blend of the number of colonies and the people on them; a system whose colonies have no stored population is sized by the colony count alone | src/renderer/utilities/map-figures.js:312 `markerSize` (blends colony count with population, 44 to 104); rule `map.markerSize` note "number of colonies and the people" (W-map-marker-size) | the mark stays (slice I) |
| 4 | Counts in brackets are systems on the map<provenance-mark rule="map.legendCount" />. | F | detail, reworded per family: a bracket after a layer, mark or border entry counts systems; after "Stabilised at both ends" and "at one end" it counts links; after "Far" and "Found first" or "Found last" it is a distance or a year, not a count | src/renderer/pages/map.vue:1744-1750 (links), 1674 (`Found first (year)`), 1727 (`Far (n jumps)`), 1629-1635, 1645-1661 (systems) (W-map-brackets) | the mark stays (slice I) |
| 5 | Shift-click or shift-drag to select several systems; right-click one for a quick menu. | S | body for both gestures; detail for what the menu holds (Minerals, Colonization Planner, pin or unpin, System view for one system), which is otherwise icon-only and unlabelled (T-019) | selection is cytoscape's default [INFERENCE: no handler in src/renderer/pages/map.vue sets the gesture]; src/renderer/pages/map.vue:2692-2731 `createMenu` (comment names the four commands). Shift with the wheel zooms faster (2631-2644) and no text says so (Q-08) | pending design: the menu has no text |
| 6 | A tag can be put on any body of a known system, surveyed or not (the ruins and constructs marked here also need the body surveyed). | F | body for the first clause, corrected to planet, moon, asteroid or comet; detail for the survey clause | src/renderer/utilities/world-tags.js:5 (any body of class planet, moon, asteroid or comet in a known system, surveyed or not; the map's ruins and ancient constructs need FCT_SystemBodySurveys) (W-map-tag-bodies) | the tag form is slice I's component (`WorldTags`) |
| 7 | It stays on that body, never moves to another by its name, and never changes a cluster or a border. | D | detail | src/renderer/mixins/world-tags.js:5-7 (a tag is a scenario record linked to its body, checked against the save; nothing here writes the save or the map's clusters and borders); src/renderer/utilities/history-milestones.js `checkLink` (a link is never moved to another object by its name) | SH-09 (link identity wording shared with History Milestones) |
| 8 | {{ unplacedIds.length }} {{ unplacedIds.length === 1 ? 'system has' : 'systems have' }} no place on the save's map (the game left {{ … }} at its centre), so {{ … }} sits beside a linked system until the map is saved. | V | visible, wording kept (a state notice that governs where a marker is drawn); the numeral must move to a selector branch, the sentence is a counted statement | src/renderer/pages/map.vue:1047-1056 `placeUnplaced`; docs/DATABASE.md:248 (the map treats a system at exactly (0, 0) other than the capital as unplaced and counts it as moved so Save positions writes it) | |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/map.vue:133 | "The race knows no systems yet." | empty state | V | src/renderer/pages/map.vue:133 `systemRows.length` |
| src/renderer/pages/map.vue:117 | aria-label "Galactic map of the known systems and their jump links" | canvas label (screen reader only) | V: stays; not a tooltip | src/renderer/pages/map.vue:117 |
| src/renderer/pages/map.vue:100 | aria-label "The map as the race knew it at the end of a year" (Discovery era slider) | control label | V | src/renderer/pages/map.vue:99-106 `discoveryAsOf`; the readout "As of {year}: n of n systems known, n with no date stored" is generated (1275-1279) and stays visible |
| src/renderer/pages/map.vue:1629 | "No bodies (n)" / "No survey locations (n)" / "Comets only (n)" (dotted and dashed rings in the Geological and Gravitational legends) | legend | V (separates no share from a zero share) | src/renderer/pages/map.vue:1629-1636; rule `map.surveyShare` note: "no share, which is not the same as none surveyed" (U:map-figures.js) |
| src/renderer/pages/map.vue:1635, 1638 | "Body with ground survey potential (in n systems)", "Unexplored jump point (in n systems)" | legend | V | src/renderer/pages/map.vue:1635-1638 |
| src/renderer/pages/map.vue:1645-1651 | Colonies legend: "People, full at {COLONY_FULL_MILLIONS} M (n)", "Zero people (n) / unfilled", "No colony (n)", "Population not stored (n)" | legend (generated, figure interpolated in code) | V; the interpolated threshold must become a literal or sit in a selector branch | src/renderer/pages/map.vue:1645-1651; rule `map.colonyFill` |
| src/renderer/pages/map.vue:1674-1686 | Discovery legend: "Known from the start (n)", "Found first (year)", "Found last (year)", "Date found not stored (n)", "Dates unknown: the game's start year is not read" | legend | V | src/renderer/pages/map.vue:1662-1687; rules `map.discoveryShade`, `map.discoveredDate` |
| src/renderer/pages/map.vue:1692-1701 | Habitability legend: "Colony costs unknown", "A habitable world, colony cost under {limit} (n)", "Best colony cost under {limit} (n)", "None under {limit} (n)", "Colony costs unknown, a body's stored value is missing (n)", "The {species}'s colony costs now, before colonisation tech, as the game counts habitable worlds", `bandBasisNote` | legend | V: states the species and basis that every band depends on | src/renderer/pages/map.vue:1688-1703; src/renderer/utilities/map-features.js `bandBasisNote`; rules `map.bodiesByCost`, `map.bestBand` |
| src/renderer/pages/map.vue:1725-1733 | Jumps and Travel legends: "From {system}, the capital", "Near", "Far ({n} jumps or n billion km)", "No explored route (n)", "Select a system to measure from it" / "Clear the selection to measure from the capital", "{n} charted jump point(s) has/have no stored position; routes leave it/them out" | legend | V for the notes; B for the instruction pair (a gesture the layer teaches) | src/renderer/pages/map.vue:1716-1735; rules `map.jumpsFromOrigin`, `map.kmFromOrigin` |
| src/renderer/pages/map.vue:1741-1750 | "Jump link", "Stabilised at both ends (n)", "Stabilised at one end (n), the arrow the way it lets ships through", "Pinned", "Borders:", "Borders: {no sector has a system / no alien race holds a system / no colonies / no system has a danger rating / no jumps are stabilised at both ends / no clusters (select several systems to make one)}" | legend | V | src/renderer/pages/map.vue:1737-1763, 396-404 `BORDER_OPTIONS` |
| src/renderer/pages/map.vue:1298-1327 | Show legend notes: "{mark}: none known", "Date found after the game began (n, n with no date stored)", "Danger / protection, ⚠ where it falls short (n, n with the protection there unknown, n with no danger rating stored)", "Remote ground formations: unknown, the save lacks {fields}" / "reading the ground formations", `REMOTE_LEGEND` and "; n remote formation(s) has/have no known system and no mark", the glyph labels of `glyphStyles` (1202-1225: "Ruins, builders unknown", "Ruins with nothing left to recover", "Ruins, installations left not stored", "Dormant ancient construct", "Systems whose tagged bodies are all gone", and so on) | legend | V: unknown-versus-none states stay visible; the glyph names are legend text | src/renderer/pages/map.vue:1286-1332, 1196-1227; src/renderer/utilities/remote-formations.js `REMOTE_LEGEND` (SH-05) |
| src/renderer/pages/map.vue:131 | "Crossings {n} → {n} · Links over systems {n} → {n} · Straight or 45° {n}%" | readout after Arrange (the status line) | V; the three measures are named nowhere else: B in the `map.layout` anchor | src/renderer/pages/map.vue:1820-1833 `qualityText`; rule behind `straightResult` (`map.straightShare`, U:map-figures.js) |
| src/renderer/pages/map.vue:1807-1813 | "Spreading the systems out, n%" / "Putting them on the grid, n%" / "Untangling the links, n%" / "Moving the systems" | busy label | V | src/renderer/pages/map.vue:492-496 `PHASES`, 1807-1813 |
| src/renderer/pages/map.vue:154-161 | "Selected jump point", the point's label, far side and mark, subtitle; buttons "Show in System view", "Jump point infrastructure", "Clear" | side panel (point selected by a link from another page) | V | src/renderer/pages/map.vue:153-162; `selectedPoint` |
| src/renderer/pages/map.vue:170 | "Body tags" and the empty text "No body of this system is tagged." | side panel | V | src/renderer/pages/map.vue:169-170; the tag form is `WorldTags` (slice I) |
| src/renderer/pages/map.vue:198 | "Arrange keeps a cluster's systems side by side, and other systems from between them as far as their links allow. Colour by and Borders can show clusters. A system joins one cluster at a time, and a cluster left with one system ends." | caption under the multi-select actions | S: B for what a cluster is and how it is made; D for the single-membership rule | src/renderer/pages/map.vue:3083-3095 `keepTogether`, `leaveGroups` (one cluster at a time; a cluster left with one system ends), 355-367 (Clusters is a Colour by layer), 396-404 (Borders), 1380-1409 `keepTogetherKeys` (cluster first) (SH-03) |
| src/renderer/pages/map.vue:162-182 | button names: "Show in System view", "Jump point infrastructure", "Minerals", "Colonization Planner", "Survey progress", "Ground formations", "Lagrange points", "Route here", "Game log", "System view", "Pin in place", "Unpin", "Remove from cluster", "Make a cluster", "Remove from clusters" | control labels | V (labels name the destination); "Ground formations" is conditional on `remoteBySystem[id]` | src/renderer/pages/map.vue:157-182, 191-197 |

Side-panel fact labels (generated per selected system, `panelFacts`, src/renderer/pages/map.vue:1556-1605): "From the capital" ("No explored route" when there is none), "Held by", "Colonies" ("None", "n, population not stored"), "Geological" ("n of n bodies surveyed (n%)", "No bodies"), "Gravitational" ("n of n survey locations (n%)", "No survey locations"), "Jump points", "Discovered" ("—" when not read), "Star"/"Stars", "Bodies by colony cost", "Ruins", "Ancient constructs", "Own wrecks", "Foreign wrecks", "Aether rifts", "Danger" ("—" when no rating is stored; "protection {text}" and a ⚠ mark), "Ships", "Shipyards", "Waypoints", "Remote ground formations" (a link, T-014), "Alien contacts now", "Flags", "Cluster" (a link, T-014). Disposition V: the values are the readout; unknown shows a dash and a provenance mark, and "No bodies" and "No survey locations" keep a missing share apart from a zero share. The facts are not instruction text, so none is dispositioned B or D.

Tooltip surfaces: T-008 to T-020 (rows in the surface inventory; the toolbar's T-001 to T-007 are page chrome).

#### `map.system-view`: System view (dialog, `components/SystemView.vue`)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/map.vue:264-276 (dialog), src/renderer/components/SystemView.vue:1-15 (template), 1689-1773 (jump point markers) |
| Summary string (`data-summary`) | none (a fullscreen dialog; no `data-summary`) |
| Controls as they appear | Close (toolbar icon, aria-label only), the system name as the title, a "Fit to Screen" button, wheel zoom and drag on the canvas, left-click on a body or marker (snaps the view), right-click on a jump point marker (jumps to the far system when it is named). |
| Intended use | Looks at one known system: its star, bodies and orbits, with the race's charted jump points drawn and named by the far system. |
| Inputs and data sources | The system's stars, bodies and `FCT_JumpPoint` rows the race has charted (`loadSystemJumpPoints`, src/renderer/utilities/system-jump-points.js:10-32), `FCT_RaceJumpPointSurvey.Charted = 1`; the far system's name only for an explored point (rule `LINK_KNOWN_SQL`, jump-graph.js). The map's Hierarchy choice (Restrained or Emphasised) scales the orbit lines and body names. |
| Data states that matter | An explored point whose far system the race knows is named; one explored with the far side not charted reads "Far side not charted"; an unexplored point reads "Unexplored" (src/renderer/utilities/jump-infrastructure.js:63-66). Marker colour is orange for explored and red for unexplored; a square outline marks a gate, which is a stabilised jump point (jump-infrastructure.js:68). Loading and error of the system read: not inspected (the dialog opens at once; Q-09). |
| Proposed topic and anchor id | `map.system-view`, one panel-scoped topic. The meaning of marker colour, the square outline, the right-click jump and Hierarchy is stated nowhere in the interface today. |

No `.panel-foot` today.

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/SystemView.vue:10 | "Fit to Screen" | control label | V | src/renderer/components/SystemView.vue:10 |
| src/renderer/components/SystemView.vue:1756 | jump point labels: the far system's name, "Far side not charted", "Unexplored" | canvas text (pixi) | V: names the state of the far side; the words stay | src/renderer/utilities/system-jump-points.js:20-31 `jumpPointLook`; src/renderer/utilities/jump-infrastructure.js:63-66 |
| src/renderer/pages/map.vue:270 | dialog title "{system} · {point label}: {far side}{mark}" (when a point is selected) | title | V | src/renderer/pages/map.vue:270 |
| src/renderer/components/SystemView.vue:1737-1748 | (interaction, no text) left-click centres; right-click on an explored point with a known far system jumps to it | gesture | B: the right-click jump is invisible to a user who has not read the code (Q-08) | src/renderer/components/SystemView.vue:1737-1748 `$emit('jump', look.destinationId)` |

Tooltip surfaces: T-021 (interaction without text surface).

#### `map.recovery`: Recovery ledger (dialog, `components/map/RecoveryLedger.vue`)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/map.vue:278-290 (dialog), src/renderer/components/map/RecoveryLedger.vue:1-88 (template), mixin src/renderer/mixins/recovery-ledger.js, utility src/renderer/utilities/recovery-ledger.js |
| Summary string (`data-summary`) | "Review life pods and wrecks in known systems and their statuses." (src/renderer/components/map/RecoveryLedger.vue:2) |
| Controls as they appear | Switch "Observe life pods and wrecks" (only when the observation is offered and the save can give it); filter toggles All / Life pods / Wrecks, Own and foreign / Own / Foreign, Any status / Pending / Acknowledged / Personal recovery; a table Object, System (a link to the System view and a route link), Class, Count or size, Age, Status (toggle Pending / Acknowledged / Personal recovery), Observed (only while observing); lists "No longer observed", "Needs review", "Not checked", "Kept at a later game time" each with "Remove the status"; Retry (a kind that could not be read). Chip: "n in the save, n with a status". |
| Intended use | Keeps the player's own note (a status) for each life pod and wreck in the systems the race knows, and tells a kept status apart from what the save holds now and from what the app has observed. |
| Inputs and data sources | Four reads (own pods, foreign pods, own wrecks, foreign wrecks; `recoverySql`, src/renderer/utilities/recovery-ledger.js:114-125) restricted to systems the race has a `FCT_RaceSysSurvey` row for; the status records (kind `recovery.status`) in the scenario repository for the race and branch; the optional observation record (kinds `lifepod`, `wreck`; src/renderer/utilities/observations.js). The campaign must be settled for statuses to be kept. |
| Data states that matter | Loading, failed and Retry (`LoadState`, RecoveryLedger.vue:7-9); read error "The statuses cannot be read here: …" (11); scenario records unavailable (14); campaign not settled (16); a kind that could not be read: "Not read: {kind} ({message}). A status naming one is not checked." (18); observation unavailable "Observing the life pods and wrecks is unavailable: the save lacks {columns}." (25); the table's own empty text "No life pod or wreck matches the choices above in the systems the race knows." (43); statuses of objects no longer in the save grouped by state (GONE, REVIEW, UNREAD, AHEAD, 70-80); "n status(es) written by another version of the app or not valid is/are not listed." (81); an ambiguous foreign object "Ambiguous: n objects in the save match alike, so the id may name any of them." (47). A field the race cannot see reads "Unknown" (itemOf, 285-287), never a zero. |
| Proposed topic and anchor id | `map.recovery`, one panel-scoped topic with a `state` selector for the unavailable and waiting states |

Block `src/renderer/components/map/RecoveryLedger.vue:83-85` (13 items; `{{ observationRule }}` is the last).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to keep track of what is worth a recovery. | B | body | src/renderer/components/map/RecoveryLedger.vue:57-59 (the status toggle) | |
| 2 | A status is the player's own note for the race on this branch: it gives the game no order and changes nothing in the save. | B | body; the "changes nothing in the save" half is a safety statement that belongs beside the status toggle (V candidate, pending design) | src/renderer/utilities/recovery-ledger.js:1 (a typed record of the scenario repository, policy `branch`; the app gives no order); RecoveryLedger.vue:334-378 `choose`, `remove` write only the repository | |
| 3 | The statuses are pending (none kept), acknowledged and a personal recovery. | D | detail (the visible toggle names them; their hints are T-022) | src/renderer/utilities/recovery-ledger.js:24-35 (`KEPT_STATUSES` acknowledged and personal; pending is no record) | |
| 4 | An object that is no longer in the save is listed as no longer observed, with its status as it was kept. | B | body | src/renderer/components/map/RecoveryLedger.vue:70-80 and 246-251 `groups`; recovery-ledger.js `GROUPS.GONE` | |
| 5 | The save does not say why it is gone, so no outcome is assumed, and the same ID and details seen again are the same object again. | D | detail; the first clause stays visible in the group text (V) | src/renderer/components/map/RecoveryLedger.vue:258-260 `groupText` (GONE: "Nothing says why: the status stays as it was kept, and if the same object is seen again the status applies to it again"); recovery-ledger.js:3 | the group text stays |
| 6 | What a wreck holds and how long a pod's life support lasts are not shown: | D | detail | src/renderer/utilities/recovery-ledger.js:5 (the yield of a wreck and a pod's life support time are never read) | |
| 7 | a wreck that a salvage left with part of its contents stays listed, | D | detail | src/renderer/utilities/recovery-ledger.js:7 (a wreck an incomplete salvage left with contents stays in the save with its size) | |
| 8 | and a pod an evacuation left to its officers alone is listed as having no crew and its officers. | D | detail | src/renderer/utilities/recovery-ledger.js:202-209 `survivorsText` ("no crew" with the officers when crew is 0 and officers aboard) | |
| 9 | A pod or a wreck tied to a body or a Lagrange point is told apart by that point and not by where it is now. | D | detail | src/renderer/utilities/recovery-ledger.js:94-98, 127-133 (`anchorOf`, `orbitOf`; fingerprints) | |
| 10 | A field the race cannot see is shown as Unknown. | V | visible rule kept (separates unknown from zero); the cells already read "Unknown" | src/renderer/components/map/RecoveryLedger.vue:285-287 | |
| 11 | {{ observationRule }} = "Observed since is the first capture that saw the object where it is and as it is; nothing before it is claimed, and nothing is known between two captures. A capture keeps only the objects it saw, so an object that is gone is told by the save and by the last observation kept with its status. A fork starts a new span, since an id is not certified across one." | S | body for what Observed since means; V for "nothing before it is claimed, and nothing is known between two captures" (a limit on the Observed column); detail for the fork clause | src/renderer/utilities/recovery-ledger.js:38-39 (constants `OBSERVATION_PURPOSE`, `OBSERVATION_RULE`, imported at src/renderer/pages/map.vue:333 and passed as props, 735-736); src/renderer/utilities/observations.js `mergeCapture` | the same two names exist in observation-view.js (formation wording): SH-11 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/map/RecoveryLedger.vue:23 | `{{ purpose }}` = "Records the life pods and wrecks of the race on this branch at each capture, so a row can say since when it has been seen where it is and as it is. Switching it off keeps what was recorded." and " About {size} as stored for the objects now (an estimate)." | caption next to the switch | S: B for the purpose; V for "an estimate" and the size; "Switching it off keeps what was recorded" stays visible beside the switch (V) | src/renderer/utilities/recovery-ledger.js:38; src/renderer/components/map/RecoveryLedger.vue:236-238 `observationSize` (`observationEstimate`, objects count only) |
| src/renderer/components/map/RecoveryLedger.vue:25 | "Observing the life pods and wrecks is unavailable: the save lacks {columns}." | unsupported state | V | src/renderer/components/map/RecoveryLedger.vue:25 `observationGaps` |
| src/renderer/components/map/RecoveryLedger.vue:27 | `{{ observationNote }}` (the account of the observation record: "The observation record cannot be read (…), so no span is shown and nothing is written to it." and the capture account) | state notice | V | src/renderer/mixins/recovery-ledger.js:175-178 |
| src/renderer/components/map/RecoveryLedger.vue:5 | chip "{n} in the save, {n} with a status" | readout | F: "with a status" counts every row that has a kept status (`keptCount` over all groups), including statuses on objects no longer in the save, so the second figure is not a part of the first | src/renderer/components/map/RecoveryLedger.vue:228-234 `presentRows`, `keptCount` (W-recovery-chip) |
| src/renderer/components/map/RecoveryLedger.vue:46-47 | "Ambiguous: {n} {objects in the save match alike, so the id may name any of them.}" | row note | V | src/renderer/utilities/recovery-ledger.js:64-68 `IDENTITY_TEXT` |
| src/renderer/components/map/RecoveryLedger.vue:72 | group texts: "The open save holds no object under these ids. Nothing says why: the status stays as it was kept, and if the same object is seen again the status applies to it again." / "Another object holds the id, or one with the kept details that nothing shows to be the same. A status is not applied to it until the status is removed." / "The objects of these kinds could not be read from the open save, so the statuses are not compared with it." / "These statuses were kept at a later game time than the open save, so they are not applied to it." | state text of each list | V | src/renderer/components/map/RecoveryLedger.vue:258-260 `groupText` |
| src/renderer/components/map/RecoveryLedger.vue:76 | entry detail: STATE_TEXT held / gone / reused / unverified / unread / ahead, and "When the status was kept, the app had observed it up to {date}." / "The app had not observed it when the status was kept." | state text | V | src/renderer/utilities/recovery-ledger.js:55-62 `STATE_TEXT`; RecoveryLedger.vue:298-314 `entryOf` |
| src/renderer/components/map/RecoveryLedger.vue:41, 346, 368, 370 | message alerts "The status was changed elsewhere after it was read here, so nothing was written. The list is read again." / "… so nothing was removed. The list is read again." / "The status was removed." | operation outcome | V | src/renderer/components/map/RecoveryLedger.vue:334-378 |
| src/renderer/components/map/RecoveryLedger.vue:11, 14, 16, 18 | "The statuses cannot be read here: …", "The scenario records are not available in this window, so statuses are not kept: …", "The campaign of this save is not settled yet, so statuses wait for it.", "Not read: {kind} ({message}). A status naming one is not checked." | state notices | V | src/renderer/components/map/RecoveryLedger.vue:10-18 |
| src/renderer/components/map/RecoveryLedger.vue:43 | no-data text "No life pod or wreck matches the choices above in the systems the race knows." | filtered-empty state; the same text also shows when the race knows no pods or wrecks at all (no separate empty versus filtered-empty branch) | F: "the choices above" is the filter; with no filter and no objects the sentence still blames the choices (W-recovery-empty) | src/renderer/components/map/RecoveryLedger.vue:43 `no-data-text`, 241-243 `items` |

Tooltip surfaces: T-022 (status hints, hover only).

### Page chrome of `/map` (belongs to no panel: Q-01)

The toolbar above the map card has no panel of its own: `map.galaxy` carries the card and its legend, and the toolbar controls act on that card. No topic is proposed for these elements yet; their destination is `pending design` (candidate anchors `map.layers` for Find, Colour by, Borders and Tag, and `map.layout` for Arrange, Free layout, Revert, Recovery and Save positions, each with one site).

| Element | Inventory |
| --- | --- |
| Load state | src/renderer/pages/map.vue:3: a loading bar and the failed-input list with Retry (V). |
| Find | src/renderer/pages/map.vue:7-10: autocomplete with placeholder "A system" and `aria-label` "Find a system"; choosing one centres the map on it (`focusSystem`, src/renderer/pages/map.vue:1438-1443 `searchItems`). V. |
| Colour by | src/renderer/pages/map.vue:11-14, 355-367: `aria-label` "Colour systems by"; the eleven measures Geological survey, Gravitational survey, Colonies, Habitability, Star type, Sectors, Alien control, Clusters, Jumps from a system, Travel from a system, Discovery era. The meaning of each is the legend in the map card (`map.galaxy`, V). |
| Borders | src/renderer/pages/map.vue:15-18, 396-404: `aria-label` "Draw borders round"; None, Sectors, Alien control, Colonies, Danger, Stabilised networks, Clusters. A border with nothing to draw says why in the legend ("Borders: no sector has a system" and the like, V). |
| Tag | src/renderer/pages/map.vue:19-22: `aria-label` "Show the systems that hold a body with a tag". The control highlights systems, not bodies (see PAGE_HELP line 244, W-map-pagehelp). The tag filter is shared with the Notebook (`persistedView`). |
| Arrange menu | src/renderer/pages/map.vue:24-63: title "Arrange on a grid"; caption "As players lay out the galactic map: one system to a cell, links straight or at 45°, dead ends beside their system, and no link crossing another or running over a system wherever the jump network allows." (verified: src/renderer/utilities/grid-layout.js:1-5; these are costs the search minimises, so the "wherever the network allows" qualifier is right: V); mode toggle Rebuild / Tidy with hints "Lays the map out afresh from its links, turned to face the way the current map does." and "Straightens the current map, moving each system as little as it can." (src/renderer/pages/map.vue:416-419, 1785-1787; verified: grid-layout.js:3, a rebuild starts from a stress layout turned to match the current map, a tidy-up pays for every cell a system moves); "Spacing" 100, 120, "140, as the game places", 160 (421-426; docs/DATABASE.md:248, the game steps 140); "Keep together" (Sectors, Alien control, Stabilised networks; 429-433); "Allow links at 45°"; "Centre nexuses" with "{n} system(s) has/have more than 6 jump points. Each sits in the middle of its links, which fan out round it at any angle, with more room the more links it has." / "No system has more than 6 jump points." (1423-1431; the 6 is `NEXUS_JUMP_POINTS`, an interpolated figure, F against the frozen rule: a literal or a selector branch); "Only jumps stabilised at both ends join a network."; "With several choices, systems stay with those that share all of them." (428); "Clusters, which stay together ahead of the choices above" with a list and a delete button per cluster (the `title` of a cluster and the delete button's `title` at lines 52-53 are T-002 and T-003; the selection of Keep together carries a `title` with its own text, T-001); "{n} pinned system(s) stays/stay where it is/they are (unpin all)." / "Pin a system from its panel to keep it where it is." and "Select several systems to make a cluster." (56-60; "its panel" and "the choices above" are positional). Dispositions: all V; the cluster sentences are SH-03; "Pin a system from its panel" must name the side panel of the map card. |
| Free layout menu | src/renderer/pages/map.vue:64-81: title "Link length"; radio options Travel distance ("Longer where the jump points lie far out from their stars."), Galactic distance ("As far apart as the stars are in the galaxy."), Automatic ("Whatever the layout settles on."), Short, Standard, Long ("Every link 100 / 200 / 300 units.") (407-414; rules `map.linkDistance` and `map.galacticDistance`, src/renderer/utilities/map-figures.js:16-30); the gap text "{n} link(s) has/have a jump point with no stored position / a star with no stored place in the galaxy, so its length is unknown and the layout gives it 200 units." (1799-1805); buttons "Forces" (`title` "A force-directed layout that keeps linked systems close", T-004, disabled for Galactic distance) and "Scramble" (`title` "Shakes the map loose and separates the systems", T-005); "Forces don't take galactic distances." V. |
| Revert | src/renderer/pages/map.vue:82: `title` "Put every system back where the save has it" (T-006); disabled until a system has moved. R: the label says Revert; the title adds "where the save has it" (B in the card body). |
| Recovery | src/renderer/pages/map.vue:83: `title` "The life pods and wrecks in the known systems, with a status for each" (T-007); opens `map.recovery`. |
| Save positions | src/renderer/pages/map.vue:84, 249-262: the label with the count of moved systems; the confirmation "Write the positions of {n} system(s) to the save? Only systems that moved are written, rounded to whole units. The game reads the map when it loads a save and writes its own copy back when it saves, so do this with the game closed, or load the save again in the game before playing on." Verified: src/renderer/utilities/map-positions.js:1-6 (an update of `FCT_RaceSysSurvey` `Xcor`/`Ycor` for moved ids only, `Math.round`, one transaction); docs/DATABASE.md:250 (the game deletes and reinserts the rows when it saves, and loads with `Convert.ToInt32`). V (a confirmation that stays visible; the count becomes a readout). The one action of the app that writes to the save (docs/DATABASE.md:397). |
| Status line | src/renderer/pages/map.vue:131: "Crossings {n} → {n} · Links over systems {n} → {n} · Straight or 45° {n}%" after Arrange (listed with the card's other strings; B in `map.layout`). |
| PAGE_HELP entry | src/renderer/utilities/glossary.js:241-254 (see the crosswalk below) |
| Tooltip surfaces | T-001 to T-007 (the card's own, T-008 to T-020, are listed under `map.galaxy`) |

PAGE_HELP crosswalk for `/map` (owned by the glossary; Q-01):

| Line | String (verbatim) | Disposition | Destination |
| --- | --- | --- | --- |
| 242 | "Galaxy Map draws the systems the race knows and the jump links between them, coloured by a measure and marked with what is chosen, and lets the layout be arranged, pinned and saved back to the game. It reads the systems, jump points, surveys, colonies, sectors, contacts and the game's own map positions of the save. Save positions is the one action in the app that writes to the save; tags, pins, clusters and recovery statuses are the app's own records." | pending design: a page overview (D-P16 excludes page-level overview copy); the last sentence is verified (docs/DATABASE.md:397) and belongs to the Save positions confirmation | no panel; pending design |
| 244 | "Find a system centres the map on it; Colour by picks the measure (Geological survey, Gravitational survey, Colonies, Habitability, Star type, Sectors, Alien control, Clusters, Jumps from a system, Travel from a system or Discovery era), Borders draws the boundaries of Sectors, Alien control, Colonies, Danger, Stabilised networks or Clusters, and Tag highlights the bodies carrying a tag." | R against the toolbar labels; F: Tag shows the systems that hold a tagged body, not the bodies (W-map-pagehelp) | `map.layers` (pending design) |
| 245 | "Show on the map adds marks for Habitable worlds, Ruins, Ancient constructs, Aether rifts, Wrecks, Ships, Shipyards, Waypoints, Remote ground formations, Alien contacts now, System flags, Tagged bodies, Danger and protection and Discovery date, and Dim systems with none of these fades the systems that carry none of them." | R; verified against the fourteen marks (src/renderer/pages/map.vue:468-483) and the item "Dim systems with none of these" (234) | `map.galaxy` tracker menu (`map.tracker`, pending design) |
| 246 | "Arrange offers Rebuild or Tidy for the layout at a Spacing, keeping sectors, alien control or stabilised networks together; Free layout sets the link length and lets forces or Scramble move the systems; Revert returns to the saved positions." | R; verified | `map.layout` (pending design) |
| 247 | "Shift-click or shift-drag selects several systems to pin them as a cluster, and a right-click opens the quick menu of a system, with its System view." | F: a selection of several systems offers Pin in place and Make a cluster as two separate actions, so pinning is not clustering (W-map-pagehelp); the gestures appear in no other text on the page (Q-08) | `map.galaxy` (card body) |
| 248 | "The year slider in the legend, where the race has history, shows the map as the race knew it at the end of a year; Fit the map, Lock the map and Export as PNG sit on the map itself." | F: the slider appears only under the Discovery era layer and only when systems were found after the game began (src/renderer/pages/map.vue:1662-1678); "where the race has history" is not a condition in the code (W-map-pagehelp) | `map.galaxy` legend |
| 249 | "Save positions writes the systems' positions back into the save after a confirmation, so the game's map matches this one; nothing else on the page changes the save." | R; verified | `map.layout` (confirmation stays visible) |
| 250 | "Recovery opens the Recovery ledger of the life pods and wrecks the race knows, each with a status the player keeps (pending, acknowledged or a personal recovery), filtered by kind, owner and status." | R; verified: statuses Pending, Acknowledged, Personal recovery (src/renderer/utilities/recovery-ledger.js:22, 29) | `map.recovery` card |
| 251 | "A system the save leaves at the game's centre is drawn beside a linked system until the map is saved." | R against the unplaced-systems sentence of `map.galaxy` | `map.galaxy` |
| 253 | terms `jump-point`, `sector`, `survey-progress`, `body-tag`, `estimated-output` | glossary entries: not read beyond their ids (Q-01) | pending design |

## `/intelligence`

Seven panels in the order of the page: Known races, then (for the selected race) Selected race, Communication attempt (conditional), three chart panels and Observed (five views). Everything after the Known races table needs a selected race (`selected`); the page picks the kept race, else the one with most ships seen, when none is chosen (src/renderer/pages/intelligence.vue:799-806). A failed read shows one `LoadState` at page level (10).

#### `intelligence.races`: Known races

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/intelligence.vue:24-54 |
| Summary string (`data-summary`) | "Review known alien races, their status, communication and diplomatic standing." (src/renderer/pages/intelligence.vue:24) |
| Controls as they appear | Sortable table with paging; clicking a row selects the race (nothing on the screen says so: T-029). Columns: Race, Stance, Communication, Diplomatic points, First contact, Last ship contact, Ships tracked, Destroyed, Colonies, Systems (src/renderer/pages/intelligence.vue:732-744). |
| Intended use | Compares every alien race the race has detected on stance, communication, standing, first and last contact and what has been tracked; selects the race the panels below describe. |
| Inputs and data sources | `FCT_AlienRace` (`ContactStatus`, `CommStatus`, `DiplomaticPoints`, `FirstDetected`, `LastContact`, `AlienRaceIntelligencePoints`), tracked ships, classes, populations, systems and species of each race, prisoner groups (src/renderer/utilities/intelligence.js rules `intelligence.standing`, `intelligence.shipsTracked`, `intelligence.tonsTracked`, `intelligence.prisonerRating`). |
| Data states that matter | Loading and failed reads (page `LoadState`); no history for the race (special faction): "The app doesn't keep intelligence for the race. …" (3-6); no alien race met: "The race hasn't met another race yet. Alien races appear here once they're detected." (13-15); populated. An unknown figure reads "—" with a mark; "Last ship contact" reads "None" when the save says there was none and "—" when it is not stored. |
| Proposed topic and anchor id | `intelligence.races`, one panel-scoped topic with a `state` selector for the empty states (no history for the race, no race met) |

No `.panel-foot` today.

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/intelligence.vue:4-6 | "The app doesn't keep intelligence for the race. It's one of Aurora's special factions (such as the Precursors, Invaders or Rakhas). Intelligence is kept for player races and NPR empires." | state notice (page level, replaces every panel) | V | src/renderer/pages/intelligence.vue:3 `historyRecorded`; same rule as src/renderer/pages/history.vue:3-6 (SH-10) |
| src/renderer/pages/intelligence.vue:13-15 | "The race hasn't met another race yet. Alien races appear here once they're detected." | empty state | V | src/renderer/pages/intelligence.vue:13 `!rows.length` |
| src/renderer/pages/intelligence.vue:40 | caption under Communication: "{n} prisoners processed: adds 1 to the contact rating" / "adds nothing to the contact rating yet" / "{n} prisoners processed: would add 1" or "would add nothing yet" "to the contact rating of an attempt, and no attempt is running" | per-race caption | V (a state of the figure; the second family states a hypothetical and says so) | src/renderer/pages/intelligence.vue:870-885 `prisonerText`; src/renderer/utilities/intelligence.js `prisonerRating` |
| src/renderer/pages/intelligence.vue:36, 44 | stance chip (Hostile, Neutral, Friendly, Allied, Civilian, None, Combat) and the standing caption (At war, Negative, Neutral, Positive, Friendly, Allied) | generated labels | V | src/renderer/utilities/intelligence.js:487-495 `CONTACT_STATUS`, 534 `standingLabel`; rule `intelligence.standing` |
| src/renderer/pages/intelligence.vue:31 | `:title` "Race colour #{hex}" on the race swatch | hover (T-023) | pending design | src/renderer/pages/intelligence.vue:31 |

Tooltip surfaces: T-023, T-029.

#### `intelligence.selected`: Selected race

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/intelligence.vue:56-78 (conditional on `selected`) |
| Summary string (`data-summary`) | "Review the selected alien race's status and the information gathered about it." (src/renderer/pages/intelligence.vue:57) |
| Controls as they appear | None (a read-only fact grid). Head chips: the stance, the communication status, "Fixed relationship". Facts: First contact, Last ship contact, Diplomatic points, Communication (with the date established), Translation progress (only while attempting), Treaties granted, Treaties received, Race intelligence, Damage received, Race colour, Hostile contact interrupts. |
| Intended use | Reads where the selected race stands with the player and what has been gathered about it. |
| Inputs and data sources | The race's `FCT_AlienRace` row and treaty bit fields (`treatiesGranted`, `treatiesReceived`), `FCT_AlienRaceSystemStatus.NoHostileInterrupt` per system (`hostileSettings`), race colour `AlienRaceColour`; rules `intelligence.diplomaticPoints`, `intelligence.observed`, `intelligence.raceColour`, `intelligence.hostileInterrupt` (src/renderer/utilities/intelligence.js:150-175). |
| Data states that matter | A fact not stored reads "—" with a mark; "Last ship contact" "None" versus "—"; Race colour "Not set" or "—"; Hostile contact interrupts "No system seen", "Silenced in n of m systems", "Not silenced in any system" (intelligence.js:481). |
| Proposed topic and anchor id | `intelligence.selected`, one panel-scoped topic |

Block `src/renderer/pages/intelligence.vue:75-77` (5 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to read where the race stands with the player and what has been gathered about it. | B | body | src/renderer/pages/intelligence.vue:523-563 `facts` | |
| 2 | Race colour is the colour picked for the race in the Diplomacy window: a race with none set shows as not set, and the game draws such a race in white. | D | detail; "not set" stays visible in the fact | src/renderer/utilities/intelligence.js:150-157 rule `intelligence.raceColour` (verification estimated: follows the game's own code and is compared with no saved colour, as the saves at hand store none), 443 `colourText` | |
| 3 | Hostile contact interrupts counts the systems where the setting is on, listed under Systems and species. | S | body for what the fact counts; the pointer "listed under Systems and species" is positional (it names a view of the Observed panel) and is reworded to name that panel | src/renderer/utilities/intelligence.js:471-483 `hostileSummary` ("Silenced in n of m systems", m is the systems seen or with a stored setting); src/renderer/pages/intelligence.vue:250-254 (the chips of the same settings, in the Observed panel) | SH-06: intelligence.selected, intelligence.observed (the interrupt explanation is stated in both footers) |
| 4 | It only silences the player's event interrupt for a new hostile contact or a hostile contact update: the event is still logged and shown in the event log, and nothing else about the contact changes. | D | detail; the clause "shown in the event log" extends the rule note, which says only "still logged" (F-minor, see W-intel-interrupt-log) | src/renderer/utilities/intelligence.js:159-165 rule `intelligence.hostileInterrupt` ("the event is still logged and nothing about the contact changes") | SH-06 |
| 5 | A system with no stored setting is not silenced. | D | detail; the chip text "not silenced" stays visible | src/renderer/utilities/intelligence.js:450-470 `hostileSettings` (a system with no stored setting is not silenced; carried as an assumption of the result, `NO_SETTING`) | SH-06 |

Other explanatory strings of this panel: none beyond the fact labels above. The chip "Fixed relationship" has no explanation anywhere (Q-14).

Tooltip surfaces: none of its own (marks are slice I's).

#### `intelligence.communication`: Communication attempt (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/intelligence.vue:80-127 (`v-if="attempt"`: shown unless communication is already established) |
| Summary string (`data-summary`) | "Review how communication with the selected alien race stands: the prisoners processed, the contact rating and what an attempt does at each roll." (src/renderer/pages/intelligence.vue:80) |
| Controls as they appear | None. Head chip "Attempts running" or "No attempt running". Facts: Translation progress, Prisoners held, Prisoners processed, "Rating from the prisoners" (or "Rating the prisoners would add"), "Ships with a working Diplomacy Module". Table "Contact rating when" / Rating; table Roll with columns "At rating {n}" and one column for each reason a rating has no figure. |
| Intended use | Shows what an attempt at communication would do: the contact rating by its sources, what the prisoners add, and the effect of each band of the roll. |
| Inputs and data sources | Prisoner groups (`prisonerRating`), the race's ships with a Diplomacy Module and their captains' Communications bonus (`contactRatings`, src/renderer/utilities/intelligence.js:283-407), `FCT_AlienRace.CommStatus` and `CommModifier` (progress); rules `intelligence.prisonerRating`, `intelligence.contactRating`, `intelligence.attemptOutcome`, `intelligence.translationProgress`. Written only while the status is Attempting communication. |
| Data states that matter | Not attempting: the notice "No attempt is running: the status is {status}. The game runs attempts only while the status is Attempting communication, which the Diplomacy window sets from no communication." / "… communication is impossible. The game runs attempts only while the status is Attempting communication and starts none for a race whose communication is impossible." (src/renderer/pages/intelligence.vue:887-896), with no rating or roll table. Attempting: the ratings and bands; a rating with no figure reads "—" with a mark (prisoners' processed count not saved, or a captain's Communications row stored without a value), and its roll column reads "—". Established: the panel is not shown. |
| Proposed topic and anchor id | `intelligence.communication`, one panel-scoped topic with a `state` selector (attempting versus not attempting) |

Block `src/renderer/pages/intelligence.vue:124-126` (14 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see how an attempt at communication with the selected race stands and what the prisoners add to it. | B | body | src/renderer/pages/intelligence.vue:657-695 `attempt` | |
| 2 | The game runs attempts only while the status is Attempting communication; | D | detail; stays visible as part of the inactive notice | src/renderer/utilities/intelligence.js `intelligence.attemptOutcome` note ("The game runs an attempt only for a race whose communication status is Attempting communication"); src/renderer/pages/intelligence.vue:887-896 | the notice already states it (R for the foot copy) |
| 3 | with another status the panel keeps the prisoners and says that no attempt is running, and shows no rating or roll. | R | drop: the visible notice and the missing tables say it | src/renderer/pages/intelligence.vue:675-677 (`notice`, empty tables), 84 | |
| 4 | An attempt runs at the contact rating of its situation: 0 while the two races detect nothing of each other in a system in common, 0.5 when they do, or the Communications bonus of the best captain of a ship with a working Diplomacy Module there. | D | detail, with the bonus semantic open (Q-05: the maintainer reference scales progress by 1 plus the bonus, where the page treats the bonus as the rating) | src/renderer/utilities/intelligence.js rule `intelligence.contactRating` (0, 0.5, or the best captain's Communications bonus; a captain with no stored row counts as 1, a ship without a captain as 0.5); references/mechanics/intelligence.md:94 | |
| 5 | Where the two races detect each other is worked out at each increment and is not saved, so the rating is listed by its sources and not as one figure. | V | visible, wording kept: it is the reason the table lists sources and no single rating (a limit that governs the figure) | src/renderer/utilities/intelligence.js `contactRatings` (rows by source) | |
| 6 | While the rating is below 1, the prisoners of the race held on the player's colonies add 1 for each full 200 processed, up to 1 in all; | D | detail (the code path is verified; whether it is the same process as prisoner interrogation is open: references/mechanics/intelligence.md:161 says interrogation requires established communication, while the rule note counts processing while there is none) | src/renderer/utilities/intelligence.js:277 `PRISONER_STEP`, 283-300 `prisonerRating`, 306 `withPrisoners` (prisoners count only below 1; held at 1); references/mechanics/intelligence.md:161 | pending Q-03 |
| 7 | with a rating of 0 and fewer than 200 processed the attempt does not run. | F | detail, reworded or dropped: nothing on the page or in the maintainer reference states that a rating of 0 stops an attempt; the page lists a rating-0 row and a band at rating 0 for it (W-intel-zero-rating) | src/renderer/utilities/intelligence.js:317-407 `contactRatings`, 408-420 `attemptRows` (a rating of 0 gives no change, "glacial progress" band); references/mechanics/intelligence.md:92 (only "Missing mutual current contact also prevents a roll") | pending Q-04 |
| 8 | Where the processed count of a prisoner group is not saved, a rating below 1 has no figure, since the prisoners could add nothing or 1 to it, and the roll column that rests on it has none either; a rating of 1 or more does not rest on the prisoners and stays. | V | visible, wording kept (explains "—" and the missing column) | src/renderer/utilities/intelligence.js:283-292 (unavailable when the processed count is not saved), 306 `withPrisoners`; src/renderer/pages/intelligence.vue:683-686 (an `unresolved` column per reason) | |
| 9 | Where a captain's Communications row is stored without a value, the rating that rests on it has no figure, since that bonus could be any value, and neither has the roll column that rests on that rating; | V | visible, wording kept | src/renderer/utilities/intelligence.js `COMMUNICATIONS_STORED` (the row's existence is read beside its value), `contactRatings` | |
| 10 | a captain with no such row at all counts 1. | D | detail | src/renderer/utilities/intelligence.js rule `intelligence.contactRating` ("a captain with no stored Communications row counts as 1") | |
| 11 | An attempt stalls while the other race's own record of the player's race holds no communication, unless prisoners have been processed, and always once that record holds communication as impossible. | X | delete the "unless prisoners have been processed" clause (no code or reference supports it); the stall rule itself is a game rule that this page does not read or compute (the other race's record is not read): detail only if kept, marked as not computed here (W-intel-stall) | references/mechanics/intelligence.md:92 (reciprocal None or Impossible stalls the attempt); no read of the other race's record anywhere in src/renderer/pages/intelligence.vue or src/renderer/utilities/intelligence.js | pending Q-04 |
| 12 | A roll of 100 or more establishes communication. | D | detail | src/renderer/utilities/intelligence.js rule `intelligence.attemptOutcome`; references/mechanics/intelligence.md:98; table rows 408-420 `attemptRows` | |
| 13 | Below that the roll sets the change to the progress as a multiple of the rating, worded as the game words it, and a change below -3 ends the attempts. | D | detail; the band words stay visible in the table cells | src/renderer/utilities/intelligence.js `attemptRows` and rule `intelligence.attemptOutcome` (ten times above 90 … minus three times above -50, minus 500 at -50 or less); src/renderer/pages/intelligence.vue:905-913 `outcomeText` | Q-05 |
| 14 | The roll is a d100 plus the progress and the translation traits of both races, which the save does not hold, so the bands are those of the total. | F | detail, corrected: the score is a d100 plus the progress so far plus the average of the two races' translation traits (floor), plus 20 for the same primary species and minus 50 against a special NPR; the save holds the progress but not the traits, so the bands are the total's | src/renderer/utilities/intelligence.js rule `intelligence.attemptOutcome` ("the average translation trait of the two races, plus 20 …, minus 50 …"); references/mechanics/intelligence.md:87-90 (W-intel-roll) | |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/intelligence.vue:84, 887-896 | the inactive notice (two wordings, see Data states) | state notice | V | src/renderer/pages/intelligence.vue:887-896 `inactiveText` |
| src/renderer/pages/intelligence.vue:105 | "({base} and the prisoners' {added}, held at 1)" in a rating cell | cell caption | V | src/renderer/pages/intelligence.vue:105 |
| src/renderer/pages/intelligence.vue:670-672 | "None", "{n} in {k} group(s)", "{n}, {k} group(s) at the limit of 200", "+1, the most they add", "Nothing yet: {n} more processed adds 1", "Nothing: no prisoner of the race is held" | fact values | V (and "held" counts are shown as "—" when not stored, never 0) | src/renderer/pages/intelligence.vue:669-673 |
| src/renderer/pages/intelligence.vue:912 | "Communication established", "Communication impossible", "{signed change}: {game wording}" in the roll table | outcome cells | V | src/renderer/pages/intelligence.vue:905-913; rule `intelligence.attemptOutcome` |

Tooltip surfaces: none of its own (mark popovers are slice I's).

#### `intelligence.diplomacy`, `intelligence.fleet`, `intelligence.intel`: three chart panels

All three come from `charts()` (src/renderer/pages/intelligence.vue:565-639) and share one template (129-144). Each has a head legend, a one-line caption (`chart.note`) and a `ChartCanvas` (slice I). A series with unknown points leaves a gap, never a zero (`placed`, 583).

| Field | `intelligence.diplomacy` | `intelligence.fleet` | `intelligence.intel` |
| --- | --- | --- | --- |
| Location | src/renderer/pages/intelligence.vue:606-613 | 615-628 | 630-637 |
| Summary string (`data-summary`) | "Track diplomatic points with the selected alien race against treaty and status thresholds." (608) | "Track the selected alien race's ships and tonnage over time, including ships in service and destroyed." (617) | "Track intelligence points on the selected alien race and translation progress during contact attempts." (632) |
| Title | "Diplomatic points" | "Ships tracked" | "Intelligence and translation" while the race has attempted communication, else "Race intelligence" |
| Controls as they appear | Legend (Diplomatic points); dashed horizontal lines labelled Hostile below, Trade treaty, Geological treaty, Friendly, Gravitational treaty, Allied, Technology treaty | Legend (In service, Destroyed, Tonnage) | Legend (Race intelligence, Translation progress); vertical marks labelled Discovery |
| Inputs and data sources | History snapshots `intel.{RaceID}.{AlienRaceID}` of the branch plus the save as it is now (`timeline`, 487-496); rules `intelligence.diplomaticPoints`, `intelligence.fleetRebuild`, `intelligence.observed`, `intelligence.translationProgress`; discovery marks from `rewardAttempts` | Tracked ships rebuilt from their first detection and their last damage or contact time (src/renderer/utilities/intelligence.js:598-661 `fleetEvents`) | as the first, plus `rewardAttempts` |
| Data states that matter | "Recorded since {date}." / "Recording starts now: points are added when it changes." plus gap notes ("Missing …", the unavailable reason) | "No ships tracked." / "Rebuilt from when each ship was first seen and last hit or seen, back to first contact." / "The fleet cannot be rebuilt." plus gap notes | as the first |
| Proposed topic and anchor id | `intelligence.diplomacy` | `intelligence.fleet` | `intelligence.intel` |

No `.panel-foot` today. Strings of these panels (`chart.note`, src/renderer/pages/intelligence.vue:609, 618, 633):

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/intelligence.vue:609 | "{recordedNote} Dashed lines are where treaties and statuses change.{gap note}" | chart caption | S: "Recorded since {date}." / "Recording starts now: points are added when it changes." stays visible (a state); the sentence about the dashed lines is B for the card, D for the six thresholds | src/renderer/utilities/intelligence.js:523-531 `DIPLOMACY_LINES` (NPRs grant above a line and revoke below it; references/mechanics/intelligence.md:55-57 for the treaty thresholds); src/renderer/components/charts/ChartCanvas.vue:31-56 (labelled dashed horizontal levels) |
| src/renderer/pages/intelligence.vue:618 | "Rebuilt from when each ship was first seen and last hit or seen, back to first contact." | chart caption | D (how the line is built) | src/renderer/utilities/intelligence.js:598-661 `fleetEvents` (a ship counts from its first detection; a destroyed one is lost at its last damage time, else its last contact) |
| src/renderer/pages/intelligence.vue:618 | "No ships tracked." / "The fleet cannot be rebuilt." | state | V | src/renderer/pages/intelligence.vue:618; `fleetEvents` returns unavailable and names what is missing |
| src/renderer/pages/intelligence.vue:633 | "{recordedNote} Marks show where points were spent on a discovery.{gap notes}" | chart caption | S: the first sentence V; the second B (what the vertical "Discovery" marks are) with D (one random discovery each time race intelligence passes 100) | src/renderer/utilities/intelligence.js:540 `REWARD_COST` (100), `rewardAttempts`; src/renderer/pages/intelligence.vue:552 fact "a discovery each time it passes 100" |
| src/renderer/pages/intelligence.vue:946-968 | chart tooltip: title the game date, label "{series}: {value}" | chart readout (hover) | pending design (data readout; slice I owns the chart component) | src/renderer/pages/intelligence.vue:957-967 `options` |

Tooltip surfaces: T-028 (one config, three charts).

#### `intelligence.observed`: Observed

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/intelligence.vue:146-262 |
| Summary string (`data-summary`) | "Review observed ship classes, colonies, sensors, ground units, systems and species of the selected alien race." (src/renderer/pages/intelligence.vue:146) |
| Controls as they appear | A view toggle: "Classes (n)", "Colonies (n)", "Sensors (n)", "Ground units (n)", "Systems and species (n)". Classes: a table grouped by branch ("Ship Classes - {branch}", expand and collapse), columns Class, Size, Top speed (km/s), Armour, Shields, In service / tracked, First seen, Weapons seen. Colonies: Colony, Intelligence, then one column for each field a colony's intelligence reveals. Sensors: Sensor, Strength, Range, Intelligence points. Ground units: Unit class, counters, Weapons. Systems and species: chips for systems (links to the map), species and the hostile contact interrupt of each system. |
| Intended use | Reads what the race has observed of the other race's ships, colonies, sensors, ground forces, systems and species, and how complete each observation is. |
| Inputs and data sources | `FCT_AlienClass`, `FCT_AlienPopulation`, `FCT_AlienSensor`, `FCT_AlienGroundUnitClass`, `FCT_AlienSystem`, `FCT_KnownSpecies`, `FCT_AlienRaceSystemStatus`; thresholds 100 (sensor reveal), 20 (ground counter), 100 to 500 (colony levels), peak and current colony intelligence (src/renderer/utilities/intelligence.js:14-15, 543-572, 588-591). |
| Data states that matter | Empty per view: "No classes observed.", "No colonies observed.", "No sensors observed.", "No ground units observed.", "None.", "None identified.", "No system seen." A colony field below its threshold reads "unknown"; a field not stored reads "—" with a mark; a sensor range below 100 points reads "unknown until 100 points"; a ground counter below 20 reads "{n} / 20" greyed. A colony value last seen at peak intelligence but no longer covered shows in italics (T-024). |
| Proposed topic and anchor id | `intelligence.observed` (one panel, five views); per-view sections are pending design: the two footers (Systems and species, Classes) belong to views, and a view toggle may need its own card state |

Classes view block `src/renderer/pages/intelligence.vue:259-261` (11 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see which branch of the game's class tree an observed class sits under and what moves a class between branches. | B | body | src/renderer/pages/intelligence.vue:158-185, 922-928 `sortClasses` | |
| 2 | The branch is worked out as the game's own intelligence window works it out each time it is drawn: Light Naval when the observed size is above 0 and at most 20 hull spaces (1,000 tons, the limit included), otherwise Military for a military engine, Commercial for a commercial one and Unknown for any other engine or none seen. | D | detail ("the limit included" follows the game's code and matches no saved class: marked as such) | src/renderer/utilities/intelligence.js:168-174 rule `intelligence.classType` (verification confirmed; edges follow the game's code), 240 `CLASS_BRANCHES`, `classType` | |
| 3 | The game saves that type with the class and works it out again only when it draws the window, so a saved type can lag behind what has been observed since: | D | detail | src/renderer/utilities/intelligence.js rule `intelligence.classType` note (a cache that a class the window was not drawn for keeps stale) | |
| 4 | the classes are grouped by the type the size and engine give, and a class saved under another type is marked with the type it was saved as, beside its name, never left out. | S | body for the grouping; the mark itself ("Saved as {type}; the observed size and engine place the class under {type}") stays visible | src/renderer/pages/intelligence.vue:173, 915-921 `typeNote` | |
| 5 | Observation moves a class as it goes, and none of it is recomputed here: | D | detail (a limit: this page shows the stored type and the recomputed branch, not these events) | src/renderer/utilities/intelligence.js rule `intelligence.classType` (computes from size and engine only) | |
| 6 | an active sensor contact raises the observed size to the largest seen, which makes a class of 20 hull spaces or fewer Light Naval whatever its designation; | F | detail, unverified: no code path and no maintainer reference states it (Q-06) | none in the repository (references/mechanics/intelligence.md names no class-type transitions); game rule not computed here (W-intel-class-types) | pending Q-06 |
| 7 | a thermal contact of a moving ship whose class has no engine seen gives the class a commercial or a military engine; | F | as 6 | as 6 | pending Q-06 |
| 8 | a shield contact makes an Unknown class Military; | F | as 6 | as 6 | pending Q-06 |
| 9 | a weapon recovered from a wreck makes an Unknown or Commercial class Military; | F | as 6 | references/mechanics/intelligence.md:205 (a salvaged wreck reveals class size, recovered weapons and sensors, but not the type change) | pending Q-06 |
| 10 | revealing the whole class fills in its size and engine; | F | as 6 | references/mechanics/intelligence.md:150-154 (a reward obtains a class summary; no field list) | pending Q-06 |
| 11 | and a kill raises the observed size to the hull's, which moves a Light Naval class above 20 hull spaces to Military. | F | as 6 | as 6 | pending Q-06 |

Systems and species view block `src/renderer/pages/intelligence.vue:256-258` (3 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see where the player's event interrupt for a hostile contact is silenced for the selected race. | B | body | src/renderer/pages/intelligence.vue:250-254, 727-730 `selectedSettings` | |
| 2 | A setting belongs to one system and one alien race and only silences that interrupt: the event is still logged. | D | detail | src/renderer/utilities/intelligence.js:159-165 rule `intelligence.hostileInterrupt` (`FCT_AlienRaceSystemStatus`: one row per system and race) | SH-06 |
| 3 | A system with no stored setting is not silenced. | D | detail; chip text "not silenced" stays visible | src/renderer/utilities/intelligence.js:450-470 `hostileSettings` | SH-06 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/intelligence.vue:184, 212, 225, 236 | "No classes observed.", "No colonies observed.", "No sensors observed.", "No ground units observed." | empty states | V | src/renderer/pages/intelligence.vue:184, 212, 225, 236 |
| src/renderer/pages/intelligence.vue:240-254 | "Systems where they've been seen", "None.", "Species", "None identified.", "Hostile contact interrupts", "No system seen." | section labels and empty states | V | src/renderer/pages/intelligence.vue:240-254 |
| src/renderer/pages/intelligence.vue:221 | "unknown until 100 points" | cell state | V | src/renderer/utilities/intelligence.js:14 `SENSOR_THRESHOLD`, 589 `sensorReveal` (reveals above 100 points) |
| src/renderer/pages/intelligence.vue:232 | "{n} / 20" greyed for a ground counter below its threshold | cell state | V | src/renderer/utilities/intelligence.js:15 `GROUND_THRESHOLD`, 591 `groundReveal` (reveals at the threshold) |
| src/renderer/pages/intelligence.vue:197 | "Known: population and installations; …" / "Only its signatures are known" under Intelligence in the colonies view | cell caption | V (reads the unlock level) | src/renderer/pages/intelligence.vue:705; src/renderer/utilities/intelligence.js:543-551 `POPULATION_LEVELS` (above 100, 200, 300, 500) |
| src/renderer/pages/intelligence.vue:206 | v-tooltip text "Current intelligence is not saved; this is the last value seen." / "Last seen at peak intelligence; current intelligence no longer covers it." | hover (T-024) | the only statement that a faded italic colony value is stale; B in the card with the cue kept visible | src/renderer/utilities/intelligence.js:553-572 `populationField` (`current` null when points are not saved, false when no longer above the threshold; the game shows it red) ; src/renderer/pages/intelligence.vue:1117-1120 (italic, opacity 0.7) |

Tooltip surfaces: T-024.

### Page chrome of `/intelligence` (belongs to no panel: Q-01)

No topic is proposed for these elements: a panel-scoped guide has no host for them while panels become composable sections. Their destination is `pending design`.

| Element | Inventory |
| --- | --- |
| Caption | src/renderer/pages/intelligence.vue:18-20: "Only what the race has observed: tracked ships aren't the alien fleet, and a colony's details show once intelligence on it is high enough. History is recorded each time Aurora saves while the app is open, when something has changed." S: V for the limit "tracked ships aren't the alien fleet" and "a colony's details show once intelligence on it is high enough" (the thresholds are in Observed); the last sentence is D (src/renderer/utilities/history.js:622: an intelligence snapshot is kept only when something besides the time changed). Shown above the tiles and all panels, so it has no panel home: pending design. |
| Stat tiles | Four tiles (src/renderer/pages/intelligence.vue:516-519): "Known races" (no hover title), "Ships tracked", "Ships destroyed", "Colonies observed". Each of the last three carries a generated hover `title` (T-025 to T-027). Tile notes: "{n} still in service, of {n} ever tracked; {n} of {n} races unknown", "None known", "{n} with their population known (estimate: thresholds not checked for this save)", "Peak intelligence unknown for some". |
| PAGE_HELP entry | src/renderer/utilities/glossary.js:255-267 (see the crosswalk below) |
| Tooltip surfaces | T-025, T-026, T-027 |

PAGE_HELP crosswalk for `/intelligence` (owned by the glossary; Q-01):

| Line | String (verbatim) | Disposition | Destination |
| --- | --- | --- | --- |
| 256 | "Intelligence gathers what the race has learned of every alien race it has met: its status, communication and diplomatic standing, and the classes, colonies, sensors, ground units, systems and species observed. It reads the race's contact and intelligence records of the save and the history snapshots the app has recorded on this branch, so the page needs the race recorded. Every figure is an observation, not the alien race's full state; the save is only read." | pending design: a page overview (D-P16 excludes page-level overview copy) | no panel; pending design |
| 258 | "Known races lists every alien race met with its Stance, Communication and Diplomatic points; click a row to select it." | B for the last clause: this line is the only text that says a row click selects the race (T-029); R for the column list (the table has ten columns, three are named) | `intelligence.races` card |
| 259 | "The selected race's section shows its status, communication and whether the relationship is fixed, with what has been learned so far." | R; "whether the relationship is fixed" names the chip "Fixed relationship", which no panel text explains (Q-14) | `intelligence.selected` card |
| 260 | "Race colour is the colour picked for the race in the Diplomacy window and shows as not set when none is; Hostile contact interrupts counts the systems where the player's event interrupt for a hostile contact is silenced, which Systems and species lists system by system. The setting only silences that interrupt, the event is still logged, and a system with no stored setting is not silenced." | R against the Selected race rows; the interrupt explanation is SH-06 | `intelligence.selected`, `intelligence.observed` |
| 261 | "The diplomatic points and the intelligence and translation during communication attempts follow the selected race over the recorded snapshots, while Ships tracked is rebuilt from the first-seen and last-seen times of the ship contacts in the save." | R against the three chart panels; F: the Fleet chart note says each ship is rebuilt from when it was "first seen and last hit or seen", not "last-seen" alone (W-intel-pagehelp) | `intelligence.diplomacy`, `intelligence.fleet`, `intelligence.intel` |
| 262 | "Observed switches between the Classes, Colonies, Sensors, Ground units, and Systems and species for the race; a system chip opens the Galaxy Map. Classes are grouped into Military, Commercial, Light Naval and Unknown branches as the game's own class tree draws them, and a class saved under another type is marked." | R; D for the class grouping | `intelligence.observed` card |
| 263 | "Communication attempt appears for a race the player has not established communication with. It shows the prisoners processed and the rating they add to an attempt; while the status is Attempting communication, the only status the game runs attempts for, it also shows the sources of the contact rating (a ship with a working Diplomacy Module and its captain's Communications bonus) and what an attempt does in each band of the roll, and with another status it says that no attempt is running. A rating that rests on prisoners whose processed count is not saved has no figure, and so has one that rests on a captain's Communications row stored without a value, since that bonus could be any value. The Known races table shows the prisoners processed beside the race's communication." | R against `intelligence.communication` (verified against the notice at src/renderer/pages/intelligence.vue:887-896); the rule on prisoners is Q-03 and Q-04 | `intelligence.communication` card |
| 264 | "A race that Empire History does not record shows a notice instead of the page, and what has not been observed is unknown, not 0." | R: the notice is SH-10 and the unknown-not-zero statement SH-01 | no panel (the notice replaces the page); SH-01 |
| 266 | terms `observed-intel`, `estimated-output` | glossary entries: not read beyond their ids (Q-01) | pending design |

## `/survey-progress`

Seven panels in a fixed order: Survey map, Systems, Survey fleets, then Ground surveys, Specialist deployments, Survey targets and Ground formations, each shown only when its data exists (see Data states). The page reads the whole save at once and shows one `LoadState` (failed inputs with Retry) above everything. Every panel reads from the same row sets (`systems`, `ships`, `formations`), so the page never mixes two reads of the same panel.

#### `survey-progress.map`: Survey map

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/survey-progress.vue:9-21; the canvas is `components/exploration/SystemMap.vue` (shared with `/lagrange`, `/minerals`, `/routes`) |
| Summary string (`data-summary`) | "Explore known systems shaded by their remaining survey work." (src/renderer/pages/survey-progress.vue:9) |
| Controls as they appear | The canvas (wheel zoom, drag, click a system), three icon buttons Zoom in, Zoom out and Fit the map (src/renderer/components/exploration/SystemMap.vue:5-7, each with `aria-label` and `title`). No filter or toggle of its own. The legend is not interactive. |
| Intended use | Shows which known systems still need survey work and where survey ships stand, and is the quickest way to open one system's row in Systems. |
| Inputs and data sources | The `systems` read of the page (known systems, gravitational locations done of all, geological bodies and points left on bodies neither surveyed nor banned) joined to the survey fleets: src/renderer/pages/survey-progress.vue:538-565 `systemRows`, 574-589 `mapNodes`; jump links from `utilities/jump-graph.js`; positions `FCT_RaceSysSurvey.Xcor`/`Ycor` (src/renderer/components/exploration/SystemMap.vue:30, 67-69). Colours from `colors` of the chart theme. |
| Data states that matter | Loading and failed reads: the page `LoadState` (src/renderer/pages/survey-progress.vue:4). Populated: nodes sized and coloured by `status`. Empty (no known systems): the canvas draws nothing and no text says so (Q-15). A system the game left at its centre is drawn beside a linked system and nothing on this page says so (src/renderer/components/exploration/SystemMap.vue:71-72 `placeUnplaced`; the `/map` page states it at src/renderer/pages/map.vue:131). A system with a null position is not drawn at all and nothing says so (src/renderer/components/exploration/SystemMap.vue:67-69 `placed`, Q-15). A system with no gravitational locations and no bodies shows as fully surveyed (W-survey-no-work). |
| Proposed topic and anchor id | `survey-progress.map` (one panel-scoped card; the caption and the legend are its body; no `state` selector needed unless the unplaced-system case is made visible). |

No `.panel-foot` today. The only prose is the caption under the canvas.

Caption `src/renderer/pages/survey-progress.vue:19` (3 sentences).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Positions as on the game's galactic map. | F | body, reworded: the systems stand where the game's own galactic map has them, except that a system the game left at its centre is drawn beside a linked system and a system with no stored position is left out | src/renderer/components/exploration/SystemMap.vue:30, 67-83 (`placed`, `positions`); docs/DATABASE.md:248 (a system left at the centre is unplaced and the map places it beside a linked system) (W-survey-positions) | SH-02 (same sentence on `/lagrange`) |
| 2 | Size shows the survey points left; | D | detail: size is relative, not absolute: the system with the most points left is the largest and a fully surveyed system has a fixed small size | src/renderer/pages/survey-progress.vue:574-588 (`5 + 9 × sqrt(points left ÷ the most points left of any system)`, 3.5 when nothing is left) | |
| 3 | click a system for its details below. | F | body, reworded and made panel-relative: a click picks the system, clears the Systems search, sorts Systems by points left (most first), opens that system's row there and scrolls to the Systems panel; a fully surveyed system stays listed there even while Show fully surveyed is off | src/renderer/pages/survey-progress.vue:1084-1097 `selectSystem`, 1100-1122 `revealSystem`, 567-571 `visibleSystems` (the selected system is always kept) (W-survey-click) | positional: "below" must name the Systems panel |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/survey-progress.vue:13, 484-491 | legend: "Both surveys left", "Gravitational left", "Geological left", "Fully surveyed" | legend | V (each name states the colour's meaning; "left" means points left above zero) | src/renderer/pages/survey-progress.vue:578 `status` |
| src/renderer/pages/survey-progress.vue:14 | legend ring "Survey ships" | legend | V: the ring is drawn on a system where at least one survey fleet stands | src/renderer/pages/survey-progress.vue:584 `ring: system.shipsHere`; fleets by `fleet.SystemID` at 542 |
| src/renderer/pages/survey-progress.vue:18 | aria-label "Known systems coloured by the survey work left" | canvas label (screen reader only) | V; not a tooltip | src/renderer/pages/survey-progress.vue:18 |
| src/renderer/pages/survey-progress.vue:586 | node hover text "{Name}: {n} survey points left" or "{Name}: fully surveyed", plus ", {fleet names}" when ships stand there | hover title generated through `mapNodes` | T (hover only; the same facts are in Systems) | src/renderer/pages/survey-progress.vue:586; src/renderer/components/exploration/SystemMap.vue:140-143 `hoverTitle` (T-030) |
| src/renderer/components/exploration/SystemMap.vue:5-7 | "Zoom in", "Zoom out", "Fit the map" | button `title` and `aria-label` | T (hover only; the icons carry no text) | T-031 |
| src/renderer/pages/survey-progress.vue:19 and src/renderer/components/exploration/SystemMap.vue:30 | the gestures: the wheel zooms round the pointer, faster with Shift, and scrolls the page instead when the map is fully zoomed out; a drag pans; a click selects. No text states any of the three. | gesture, no text | B in the card body (the caption names only the click); Shift is detail | src/renderer/components/exploration/SystemMap.vue:30, 454-468 (T-032, Q-08) |

Tooltip surfaces: T-030, T-031, T-032 (all shared with `/lagrange`).

#### `survey-progress.systems`: Systems

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/survey-progress.vue:23-82, foot 79-81 |
| Summary string (`data-summary`) | "Compare gravitational and geological survey progress by system, with points left and time needed by the ships there." (src/renderer/pages/survey-progress.vue:23) |
| Controls as they appear | Switch "Show fully surveyed" (kept per race, key `surveyShowSurveyed`, default off); text field "Search systems" (by system name); sortable table headers System, Gravitational, Points left, Geological, Points left, Survey fleets here, Survey time; row click or the expander opens a row; page-size footer; the system name carries a link to the Galaxy Map. A provenance mark after the title (rule `survey.bodyPoints`, slice I's component). |
| Intended use | Find which systems still need surveying, how far each of the two surveys is, and how long the ships already there would take. |
| Inputs and data sources | `FCT_RaceSysSurvey` (known systems), `FCT_SurveyLocation` and `FCT_RaceSurveyLocation` (gravitational locations done of all), `FCT_System.JumpPointSurveyPoints` (points per location, the query at src/renderer/pages/survey-progress.vue:1198), `FCT_SystemBody` (`Radius`, `BodyTypeID`; points by `bodyPointsSql`), `FCT_SystemBodySurveys` (geological survey), `FCT_BannedBodies` (excluded from points left), and the survey fleet rates of the Survey fleets panel. Rules: `survey.bodyPoints`, `survey.geoRate`, `survey.gravRate`, `surveyDays`. |
| Data states that matter | Populated: one row per known system with progress meters, points left and time. Filtered-empty and empty: the table has no `no-data-text`, so it shows Vuetify's default "No data available" in both cases (src/renderer/pages/survey-progress.vue:31); with Show fully surveyed off and every system done the table is empty (the Systems tile reads "Every known system is done"). Cells: points left "Done" when the points are 0; time "Rates unknown" when any survey fleet in the system has an unknown rate (`etaUnknown`, 545), "No ships here" when work is left and no survey fleet stands there, "—" when no work is left; fleets-here "—" when none. Survey rates unavailable altogether when the commander bonus lookup row is unconfirmed (src/renderer/pages/survey-progress.vue:466-468, 953-955 `withheldRate`). A system with 0 gravitational locations reads Gravitational 100% done and "Done", the same as a system whose locations were all surveyed (W-survey-no-work). |
| Proposed topic and anchor id | `survey-progress.systems` (topic; `state` selector for the unavailable-rates case). |

Block `src/renderer/pages/survey-progress.vue:79-81` (5 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see which systems still need surveying. | B | body (card purpose) | src/renderer/pages/survey-progress.vue:567-571 (`visibleSystems`: the default list hides fully surveyed systems) | |
| 2 | Survey points left: each gravitational location takes the system's points per location (more around a heavier primary), | X | body, corrected to: each gravitational location left takes the system's points per location, a figure stored for the system. The parenthesis is not supported by the code or the maintainer references | src/renderer/pages/survey-progress.vue:543 (`(Locations − LocationsSurveyed) × PointsPerLocation`), 1198 (the query reads `FCT_System.JumpPointSurveyPoints`); no mass is read anywhere (W-survey-primary-mass, Q-02) | |
| 3 | and a body takes its radius / 10 for a geological survey (radius / 100 for a gas giant or superjovian), at least 1. | B | card body (verified; add that banned bodies are not counted, F by omission) | src/renderer/utilities/survey.js:57-64 rule `survey.bodyPoints`, 75 `bodyPointsSql` (BodyTypeID 4 and 5 over 100; floor of 1 per body); docs/DATABASE.md:108; banned bodies excluded in the read at src/renderer/pages/survey-progress.vue:1198 (W-survey-banned) | |
| 4 | Time is survey time for the ships already in the system; travel between targets isn't counted. | B | card body (verified) | src/renderer/utilities/survey-eta.js:2 `surveyDays` (the fleets given are those standing in the system, src/renderer/pages/survey-progress.vue:542); no travel term anywhere in it | |
| 5 | Fleets with one sensor type work their own survey in parallel; a fleet with both sensors does one target at a time, so its time is shared between the two surveys, in whichever split finishes the system soonest. | D | detail (verified; the longest sentence of the foot, as a detail under the time column) | src/renderer/utilities/survey-eta.js:1-52 (single-sensor fleets form two tracks; dual fleets are split by their ratio to finish soonest) | |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/survey-progress.vue:43, 52, 60-62 | "Done", "Rates unknown", "No ships here", "—" | cell states | V (each separates a different case: nothing left, rates not known, nobody to do it, no work) | src/renderer/pages/survey-progress.vue:43, 52, 59-62 |
| src/renderer/pages/survey-progress.vue:67-72 | "Bodies left to survey geologically", "Every body here has been surveyed geologically." | expanded-row text | V | src/renderer/pages/survey-progress.vue:66-72 `unsurveyedBodies` (bodies neither surveyed nor banned) |
| src/renderer/pages/survey-progress.vue:73-75 | "{n} survey locations left at {n} points each (the primary's mass sets the points)." | expanded-row text | X for the parenthesis; the rest V (a counted statement that must become a selector branch) | src/renderer/pages/survey-progress.vue:73-75; 1198 (W-survey-primary-mass) |
| src/renderer/pages/survey-progress.vue:25 | mark `survey.bodyPoints` after the title | provenance mark (slice I's component, rule note in src/renderer/utilities/survey.js:57-64) | V | src/renderer/utilities/survey.js:57-64 |
| src/renderer/pages/survey-progress.vue:27-28 | labels "Show fully surveyed", "Search systems" | control labels | V | src/renderer/pages/survey-progress.vue:27-28 |

Tooltip surfaces: none of its own (the title mark and the link icon are slice I's components).

#### `survey-progress.fleets`: Survey fleets

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/survey-progress.vue:84-117, foot 114-116 |
| Summary string (`data-summary`) | "Compare survey fleets by location, current activity and survey rate." (src/renderer/pages/survey-progress.vue:84) |
| Controls as they appear | Sortable headers Fleet, System, Geological pts / day, Gravitational pts / day, Doing (Doing is not sortable); chip "Rates follow the game's rules" or "Rates are estimates"; fleet name links to the Route Finder and the system name to the Galaxy Map; a provenance mark beside each rate. No filter. |
| Intended use | Check whether the survey ships are used well: where each survey fleet stands, what it is doing, and how many survey points a day it can add. |
| Inputs and data sources | `FCT_Ship` and `FCT_Fleet` of the race with survey sensors (`GeoValue`, `GravValue`), the officers' `FCT_CommanderBonuses` (bonus 2, Survey), `FCT_ShipClass` (size, crew), `FCT_DamagedComponent`, `FCT_NavalAdminCommand`, `FCT_Game.SurveySpeed`, move orders and standing orders for Doing. Rules: `survey.geoRate`, `survey.gravRate`, `survey.officerFactor`. |
| Data states that matter | Populated; empty (no survey ship) shows the default "No data available". Rate "—" when 0 and no mark; a rate with an unavailable input shows no number and a mark that says why (a ship's crew or morale, a class size, the naval admin chain, the game's survey speed; src/renderer/utilities/survey.js:148-172). Surveying rates are unavailable for every fleet when the commander bonus lookup is unconfirmed (src/renderer/pages/survey-progress.vue:466-468). Chip "Rates follow the game's rules" when the save's schema has the formula columns, "Rates are estimates" when it has not (src/renderer/pages/survey-progress.vue:1349-1357 `loadFormulaVersion`). Doing: "Surveying", "Under way", "Standing orders", "Idle" (the last with "No orders and no survey standing orders"). |
| Proposed topic and anchor id | `survey-progress.fleets` (topic; `state` selector for the formula-version chip case). |

Block `src/renderer/pages/survey-progress.vue:114-116` (7 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Check whether the survey ships are used well. | B | body (card purpose) | src/renderer/pages/survey-progress.vue:1124-1138 `activity` (Idle fleets are counted in the Survey capacity tile) | |
| 2 | Points a day are the undamaged sensors' rating × 24 h × the officer factor × the crew morale × the share of crew aboard, added over the fleet's ships (embarked ones too), | F | card body, reworded; detail for the crew share: for a short-crewed ship the share counts twice and the order of the ships changes the total, so the mark gives a range then | src/renderer/utilities/survey.js:121 `shipRating`, 124-128 `fleetTotal` (a short crew's share is applied again to the running total), 175 (`× HOURS_PER_DAY`), 207-214 (the range assumption); rule note src/renderer/utilities/survey.js:37-45 (W-survey-crew-share) | |
| 3 | then × the naval admin Survey share in range × the game's survey speed ({{ surveySpeed }}%). | S | body for the formula; the figure moves out of the sentence: it is a readout (the game's survey speed in percent) shown beside the panel or in a selector branch | src/renderer/utilities/survey.js:175 (`× admin × speed / 100`); src/renderer/pages/survey-progress.vue:494-496 `surveySpeed` (null while the game settings are unknown, which leaves the rates unavailable); rule note: the naval admin command counts when its commander's rank is high enough (assumption in rules `survey.geoRate`, `survey.gravRate`) | interpolated figure |
| 4 | The officer factor is the science officer's Survey bonus while the ship's Science Department is undamaged, times the captain's bonus (half of it for a ship over 20 hull spaces), and 1 for a ship without a captain. | D | detail, with a correction: the captain's bonus counts only while the ship has an undamaged control component (a class of 20 hull spaces or less counts as having one), and "half of it" is half of the bonus beyond 1 | src/renderer/utilities/survey.js:28-35 rule `survey.officerFactor`, 96-116 `officerFactor` (`1 + (bonus − 1) / 2`, `LIGHT_NAVAL_SIZE` 20) | |
| 5 | The mark beside a rate shows how far it can be trusted. | B | stays visible or moves to the shared mark help of slice I: it names a control of another component | src/renderer/components/page/ProvenanceMark.vue (slice I) | owned by slice I |
| 6 | Hover it for what it rests on. | R | dropped: states a hover dependence; whatever the mark's help becomes must be reachable without hovering | the mark's text is the `describeResult` of the rate (src/renderer/utilities/provenance.js) | positional / hover-only; Q-10 |
| 7 | The game keeps a fleet's gravitational rate until the save reloads, so that rate is always an estimate. | D | detail; the gravitational rate's result always carries that assumption | src/renderer/utilities/survey.js:47-55 rule `survey.gravRate` (verification `estimated`), 183-185 | |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/survey-progress.vue:87 | chip "Rates follow the game's rules" / "Rates are estimates" | status chip | F: the chip says whether the save carries the formula columns; it does not say the figure was checked, and every gravitational rate is an estimate whichever chip shows (W-survey-chip) | src/renderer/pages/survey-progress.vue:1349-1357; src/renderer/utilities/survey.js:179-181, 217 |
| src/renderer/pages/survey-progress.vue:1130-1137 | Doing labels "Surveying", "Under way", "Standing orders", "Idle" with notes (the order's description, the standing orders, "No orders and no survey standing orders") | cell states | V | src/renderer/pages/survey-progress.vue:1124-1138 |
| src/renderer/pages/survey-progress.vue:101, 104 | marks beside the two rates (assumptions and range text such as "Includes 1 embarked ship.", "No captain: the science officer adds nothing.", "Estimate: the crew is short …") | provenance marks (slice I's component, text from `fleetSurveyRate`) | V (slice I) | src/renderer/utilities/survey.js:174-216 |
| src/renderer/pages/survey-progress.vue:89-113 | no `no-data-text`; Vuetify default for an empty table | empty state | F by absence: nothing tells a reader whether the race has no survey ship or the read failed | src/renderer/pages/survey-progress.vue:89 (Q-15) |

Tooltip surfaces: none of its own (marks and links are slice I's).

#### `survey-progress.ground`: Ground surveys (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/survey-progress.vue:119-148, foot 145-147; shown only when the race has at least one body with ground survey potential left (`groundRows.length`) |
| Summary string (`data-summary`) | "Compare bodies with ground-survey mineral potential, their survey progress and time left." (src/renderer/pages/survey-progress.vue:119) |
| Controls as they appear | Sortable headers Body, Potential, Progress, Teams (units), Points / day, Time left; chip "{n} body with potential" or "{n} bodies with potential"; a provenance mark beside Points / day. No filter. |
| Intended use | See where ground survey teams would pay off: which bodies still have potential, how far their ground survey has got, and how fast the teams there would finish. |
| Inputs and data sources | `FCT_SystemBodySurveys.GroundMineralSurvey` (0 when done or none, 1 to 5 Minimal to Excellent; docs/DATABASE.md:89), the colony on the body, geosurvey formations at that colony and their commanders (`colonyTeams`, `commanderMultipliers`, src/renderer/pages/survey-progress.vue:591-625), `FCT_Game.SurveySpeed`. Rule `survey.groundRate`. |
| Data states that matter | Hidden when no body has potential left, with no message (the panel disappears; the Systems and Targets panels say nothing about it). Potential labels "Minimal", "Low", "Good", "High", "Excellent", "—" when the stored value is not 1 to 5 (src/renderer/pages/survey-progress.vue:409, 1140-1142). Time left: a time; "Rate unknown" when the rating is unknown; "No survey teams" when the colony has none; "No colony" when the body has no colony. Points / day "—" when 0 and no mark. |
| Proposed topic and anchor id | `survey-progress.ground` (topic, conditional panel; a `state` selector is not needed because the panel is absent when empty). |

Block `src/renderer/pages/survey-progress.vue:145-147` (4 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see where ground survey teams would pay off. | B | body (card purpose) | src/renderer/pages/survey-progress.vue:119-148 (rows are bodies with potential left) | |
| 2 | A ground survey needs a colony on the body and geosurvey formations there: each unit adds its equipment's points a day, times the square of its commander's Survey multiplier (the game applies the multiplier twice) and the game's survey speed. | B | body (verified) | src/renderer/utilities/survey.js:66-72 rule `survey.groundRate` ("the multiplier counts twice"); src/renderer/pages/survey-progress.vue:142 (No colony / No survey teams) | |
| 3 | The multiplier is the commander's bonus, which counts for nothing when the formation with its subordinates is larger than its headquarters can command, and each commander above at the same colony raises it by a quarter of the bonus beyond 1. | D | detail (verified) | src/renderer/utilities/survey.js:66-72 (cut to 1 + (bonus − 1) × share past the headquarters capacity; each superior at the same colony × (1 + (bonus − 1) × 0.25 × share)) | |
| 4 | It can raise the body's mineral deposits; the potential is what the geological survey found. | F | body, reworded: a ground survey can raise a body's mineral accessibility, not the amount of its deposits; the potential shown is the stored potential left | docs/DATABASE.md:89-90 (`GroundMineralSurvey` 0 when done or none; a ground survey "can raise `Accessibility`") (W-ground-deposits) | |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/survey-progress.vue:122 | chip "{n} body/bodies with potential" | readout | V | src/renderer/pages/survey-progress.vue:122 |
| src/renderer/pages/survey-progress.vue:135 | progress "{n} / {n}" (points done of required) | readout | V | src/renderer/pages/survey-progress.vue:135 |
| src/renderer/pages/survey-progress.vue:141-142 | "Rate unknown", "No survey teams", "No colony" | cell states | V | src/renderer/pages/survey-progress.vue:139-143 |

Tooltip surfaces: none.

#### `survey-progress.deployments`: Specialist deployments (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/survey-progress.vue:150-214, foot 211-213; shown when the save holds the formation model (`deployment`, 628-637) |
| Summary string (`data-summary`) | "Review geological survey and xenoarchaeology formations, their activity and known deployment targets." (src/renderer/pages/survey-progress.vue:150) |
| Controls as they appear | Role chips "Geological" and "Xenoarchaeology" (each with a count), state chips "Idle", "Busy", "Embarked", "Location not resolved", "Activity not known" (each with a count); sortable headers Formation, State, System, Role, Geological, Xenoarchaeology, Mass (t), Candidates, Troop lift; a row expander. |
| Intended use | Find which specialists are free to redeploy and where known work waits. |
| Inputs and data sources | The race's ground formation model (`utilities/ground-formations.js`), the known ground survey targets (the Ground surveys rows), the ruins of the surveyed bodies, ancient constructs, and the troop ships' bays (`troopBays`). Rule header in src/renderer/utilities/specialist-deployments.js:1-40. |
| Data states that matter | Hidden when the save lacks columns the formation model needs (the Ground formations panel then says what is missing). Empty after filtering: "No formation matches the roles and states chosen" (src/renderer/pages/survey-progress.vue:163). Per-row states: idle, busy, embarked, location not resolved, activity not known; ruins unread: the ruin sentence is in the Survey targets foot. Troop lift: whole formations only, the largest first into the first bay with room, "no bay holds it" when none does. |
| Proposed topic and anchor id | `survey-progress.deployments` (topic, conditional; `state` selector for the ruins-unread case). |

Block `src/renderer/pages/survey-progress.vue:211-213` (13 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Find which specialists are free to redeploy and where known work waits. | B | body (card purpose); "free to redeploy" means the Idle state | src/renderer/utilities/specialist-deployments.js:1-40 (idle) | |
| 2 | Each geological survey or xenoarchaeology formation is listed once. | D | detail | src/renderer/utilities/specialist-deployments.js (a formation with both roles is one row; `deploymentTotals` counts it once) | |
| 3 | The save stores no task for it, so the state is read from the location. | B | body (the basis of every state) | src/renderer/utilities/specialist-deployments.js:1-40 | |
| 4 | A formation is busy when stationed at a colony on a body with work for its role. | D | detail, with a correction: an inactive ancient construct also counts as work for a xenoarchaeology formation although constructs are not listed as targets | src/renderer/utilities/specialist-deployments.js header (`busy`); src/renderer/pages/survey-progress.vue:634 `constructBodies` (W-survey-deploy-construct) | |
| 5 | The commander's multiplier is not applied, so a formation the game would give no rating may show busy without making progress. | D | detail (the one limit that can mislead a reader; unconfirmed against the commander's capacity code) | src/renderer/utilities/specialist-deployments.js header; no multiplier term in `specialistRows` (Q-16) | |
| 6 | A geological formation at a colony on a body the race has not surveyed shows idle. | D | detail (verified) | src/renderer/utilities/specialist-deployments.js header (idle) | |
| 7 | A xenoarchaeology formation on a ruin outside the known targets, one with a rating the save leaves unknown where a target is, and a formation that may do xenoarchaeology and has no known work, when the ruins or constructs could not be read, show an activity that is not known. | D | detail (verified; the three cases are one list in the code) | src/renderer/utilities/specialist-deployments.js header (`unknown`); src/renderer/pages/survey-progress.vue:633-636 | |
| 8 | These are counted as neither idle nor free to redeploy. | D | detail (verified: Activity not known is its own state chip) | src/renderer/pages/survey-progress.vue:671-673 `STATE_CHOICES` | |
| 9 | An embarked formation does no survey work, and one whose place is not stored has no state. | F | detail, reworded: a formation whose place is not stored shows "Location not resolved" | src/renderer/utilities/specialist-deployments.js header (`embarked`, `unresolved`); `STATE_CHOICES` (W-survey-deploy-state) | |
| 10 | Idle formations are packed into the troop ships' bays, the largest first. | D | detail (verified: whole formations, the largest first, each into the first ship with room) | src/renderer/utilities/mine-bootstrap.js:500 `carryFormations`; src/renderer/utilities/specialist-deployments.js `liftText` | |
| 11 | A formation no bay holds is shown as that, and where the troop ships stand is not read. | D | detail (verified) | src/renderer/pages/survey-progress.vue:190-193 `liftLabel` | |
| 12 | {{ count(deployTotals.others) }} formation(s) of the race is/are no geological or xenoarchaeology specialist, or has/have a rating the save leaves unknown. | V | stays visible as a readout: a counted statement that must move to a selector branch or become the "Other formations" chip | src/renderer/utilities/specialist-deployments.js `deploymentTotals` (`others`) | interpolated figure |
| 13 | No assignment is issued. | R | dropped or kept as one clause in the card body: the page never writes (the app is read-only except Save positions on `/map`) | docs/DATABASE.md:397; no write path in src/renderer/pages/survey-progress.vue | SH-12 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/survey-progress.vue:153 | chip "{n} formation(s)" | readout | V | src/renderer/pages/survey-progress.vue:153 |
| src/renderer/pages/survey-progress.vue:157, 160, 667-673 | chip labels Geological, Xenoarchaeology, Idle, Busy, Embarked, Location not resolved, Activity not known, each with a count | filter chips | V | src/renderer/utilities/specialist-deployments.js `ROLE_CHOICES`, `STATE_CHOICES` |
| src/renderer/pages/survey-progress.vue:163 | no-data text "No formation matches the roles and states chosen" | filtered-empty state | V | src/renderer/pages/survey-progress.vue:163 |
| src/renderer/pages/survey-progress.vue:176-177 | the state's work label and reasons under each state | cell notes | V | src/renderer/pages/survey-progress.vue:170-179 `workLabel`, `stateReasons` |
| src/renderer/pages/survey-progress.vue:197, 207 | "Known targets for {name}, colonies of the race first and the nearest first", "No known target is left for the roles of {name}." | expanded-row text | V | src/renderer/pages/survey-progress.vue:194-209 |
| src/renderer/pages/survey-progress.vue:200-204 | row detail "Ground survey" or "Ruins", the colony, work left, "In its system", "{n} formation(s) work(s) there" | expanded-row text | V | src/renderer/pages/survey-progress.vue:198-205 |

Tooltip surfaces: none.

#### `survey-progress.targets`: Survey targets (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/survey-progress.vue:216-236, foot 233-235; shown with Specialist deployments (`deployment`) |
| Summary string (`data-summary`) | "Find known bodies with work for geological survey or xenoarchaeology formations." (src/renderer/pages/survey-progress.vue:216) |
| Controls as they appear | Switch "Without a formation only"; chip "{n} target(s)"; sortable headers Target, Kind, Colony, Work left, Formations busy, Idle with the role, Status. The role chips of the Specialist deployments panel also filter this table. |
| Intended use | Show where idle specialists would pay off: the known bodies and ruins with work left and whether a formation is already working them. |
| Inputs and data sources | The Ground surveys rows (geological targets), ruins of the surveyed bodies whose builders the race has not identified (xenoarchaeology targets), the race's colonies, and the Specialist deployments rows (src/renderer/pages/survey-progress.vue:659-665 `targetList`; src/renderer/utilities/specialist-deployments.js `ruinTargets`, `targetRows`). |
| Data states that matter | Empty or filtered-empty: "No known target matches the roles and the scope chosen" (src/renderer/pages/survey-progress.vue:224). Status "A formation is working here", "No formation here", "No colony yet" (`TARGET_STATUS`, 415). Ruins unread: no xenoarchaeology target is listed (stated in the foot's last sentence, which is data-dependent). |
| Proposed topic and anchor id | `survey-progress.targets` (topic, conditional; `state` selector for the ruins-unread case, replacing the interpolated foot sentence). |

Block `src/renderer/pages/survey-progress.vue:233-235` (6 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see where idle specialists would pay off. | B | body (card purpose) | src/renderer/pages/survey-progress.vue:659-665 | |
| 2 | Targets are the bodies the race has surveyed in systems it knows: bodies with ground survey potential left, the same as the Ground surveys table, for geological formations, and ruins whose builders the race has not identified, for xenoarchaeology ones. | B | body (verified); "the Ground surveys table" must name the Ground surveys panel | src/renderer/utilities/specialist-deployments.js `geoTargets`, `ruinTargets`; src/renderer/pages/survey-progress.vue:636 | SH-04; positional |
| 3 | A body or ruin the race has not surveyed is not known and is never listed. | D | detail (verified: unobserved is not zero and not listed) | src/renderer/utilities/specialist-deployments.js header | SH-01 family |
| 4 | A formation can only work at a colony of the race, so a body with no colony needs one first; | D | detail (verified: status "No colony yet") | src/renderer/pages/survey-progress.vue:415 `TARGET_STATUS` | |
| 5 | a colony counts as a candidate whatever its population, an outpost with no residents included. | D | detail (verified) | src/renderer/utilities/specialist-deployments.js header (a colony is a population record) | |
| 6 | {{ ruinSummary }} | S | two selector branches: "The ruins of the race could not be read from this save, so no xenoarchaeology target is listed and the activity of a xenoarchaeology formation at a colony is not known." (unread) and a counted readout "Of the ruins on the surveyed bodies, n await identification of their builders, n have been identified, n have no installations left and n give no installations count." | src/renderer/pages/survey-progress.vue:644-652 `ruinSummary` | interpolated figures; the unread branch is V |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/survey-progress.vue:220-221 | label "Without a formation only", chip "{n} target(s)" | control and readout | V | src/renderer/pages/survey-progress.vue:220-221 |
| src/renderer/pages/survey-progress.vue:224 | no-data text "No known target matches the roles and the scope chosen" | filtered-empty state | V | src/renderer/pages/survey-progress.vue:224 |
| src/renderer/pages/survey-progress.vue:415 | statuses "A formation is working here", "No formation here", "No colony yet" | cell states | V | src/renderer/pages/survey-progress.vue:415, 231 |

Tooltip surfaces: none.

#### `survey-progress.formations`: Ground formations (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/survey-progress.vue:238-347, foot 343-345; shown when the page has read the formations (`formations`); the body is a notice when the save lacks columns |
| Summary string (`data-summary`) | "Review ground formations by geological survey, xenoarchaeology or other roles." (src/renderer/pages/survey-progress.vue:238) |
| Controls as they appear | System chip (when a link named one; closes to clear), switch "Remote only", chip "{n} of {n} formation(s)", role chips (with counts), toggle "Template compared with" (Original template, Replacement template), switch "Observe formations" (player races of a settled branch), sortable headers Formation, System, Held by, Where, Role, Geological, Xenoarchaeology, Against template, Observed (only while observing); a row expander. |
| Intended use | Find the forces stationed at no colony and where they are, and compare any formation with its template. |
| Inputs and data sources | The race's ground formation model (`utilities/ground-formations.js`: formations, elements, templates, locations), the remote rule (`utilities/remote-formations.js`), the template comparison (`utilities/formation-composition.js`), the organisation rules (`utilities/ground-organisation.js`), the observation record kept by the recorder (`utilities/observation-view.js`). |
| Data states that matter | Unsupported save: the panel body reads "The save lacks {columns}, so the race's ground formations cannot be listed." and no controls show (src/renderer/pages/survey-progress.vue:247). Empty or filtered-empty: "No formation matches the roles and the scope chosen" (263). Formation without a system: the row says why (276). Observation: unavailable for a computer-run empire or an unsettled branch (the switch is absent), unavailable with missing columns ("Observing the formations is unavailable: the save lacks {…}", 261), or on (an "Observed" column and per-row detail). Compare states: compared, no usable template, no element rows. |
| Proposed topic and anchor id | `survey-progress.formations` (topic, conditional; `state` selector for the unsupported-save and observation-unavailable cases). Candidate sub-anchors for the observation switch (`survey-progress.observe`) and for Template compared with are design-open. |

Block `src/renderer/pages/survey-progress.vue:343-345` (12 items; the counted sentences in the middle are readouts).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to find the forces stationed at no colony and where they are. | B | body (card purpose) | src/renderer/utilities/remote-formations.js (remote = no colony of the race) | |
| 2 | {{ remoteDefinition }} = "Remote is this page's own definition, not a rule of the game: a formation is remote when it is stationed at no colony of the race, whether embarked on a ship, under way or parked in a colony's system, stored with no location, or at the colony of another race. A colony is a population record, with or without residents, and a ship in a colony's system does not put its formations at the colony. A formation at a colony of the race is never remote, and one whose colony the save does not hold is left out of the marks." | S | card body, as a literal string (the page and the `/map` legend use the same definition): the first clause B, the colony clause D; "this page's own definition" must name the panel | src/renderer/utilities/remote-formations.js:26 `REMOTE_DEFINITION`, 29 `REMOTE_LEGEND` | SH-05 (shared with `map.galaxy`); positional ("this page") |
| 3 | Of {n} formations (in scope: remote, or at a colony the save does not hold), {n} are in a system the race has named and {n} have none (the row says why; no place is guessed). | V | stays visible as readouts or moves to selector branches: all counts | src/renderer/pages/survey-progress.vue:344 `formationTotals` (placed, unplaced) | interpolated figures |
| 4 | {n} geological and {n} xenoarchaeology, {n} of them both and listed once, {n} other, {n} with a role not known. | V | the same counts as the role chips; redundant with the chip labels | src/renderer/pages/survey-progress.vue:251 (the chips show the same counts) | R |
| 5 | In the whole race {n} are remote, {n} at colonies and {n} at a colony the save does not hold. | V | readout (whole-race counts, not the scope); selector branch | src/renderer/pages/survey-progress.vue:344 | interpolated figures |
| 6 | Each row expands to the formation's elements against the template chosen above, class by class, with the units short and over and whether the formation fits one troop bay. | B | body, panel-relative ("chosen above" names the Template compared with control) | src/renderer/utilities/formation-composition.js:1-12 (class-by-class comparison, deficit and excess, carry judged at actual and intended mass); src/renderer/pages/survey-progress.vue:296-341 | positional |
| 7 | An obsolete template with an STO class is a replacement review, never a direct upgrade. | D | detail (verified) | src/renderer/utilities/formation-composition.js:7 (obsolescence is the template's `Obsolete` flag; an obsolete template holding an STO class is a replacement review) | |
| 8 | A formation with no usable template, or with no element rows, is not compared and no deficit is worked out for it. | D | detail (verified) | src/renderer/utilities/formation-composition.js:3-5 (`NO_TEMPLATE` states, "no known composition and is not compared"); src/renderer/pages/survey-progress.vue:304 | SH-01 family |
| 9 | The expanded row also gives the role, symbol and echelon the game works out for the formation and how its original template names new formations. | D | detail (verified) | src/renderer/utilities/ground-organisation.js:1-12 (role, symbol, echelon, naming settings) | |
| 10 | The game saves none of the three, so each is worked out from the game's rule, and shows as unknown where the save lacks what the rule starts from or where the game would work the required rank out for itself. | D | detail (verified) | src/renderer/utilities/ground-organisation.js:3, 8 (none is stored; the required rank is unknown when the game would work it out) | |
| 11 | {{ observationRule }} = "Observed since is the first capture that saw the formation where it is and as it is. The save keeps no date a formation was set, so nothing before the first capture is claimed, and nothing is known between two captures: a formation that left and came back is not told apart. A move or a change of composition starts a new span, and so does a fork: a span never crosses it, since a formation id is not certified across one." | D | detail, visible only while observing; panel-relative already | src/renderer/utilities/observation-view.js:33 `OBSERVATION_RULE` | SH-11 (shared with `map.recovery`'s wording of the same record) |
| 12 | {{ observationNote }} | V | stays visible: the account of the record (read failures, unread game time, captures) | src/renderer/pages/survey-progress.vue:770-790 `observationNote` | |

(The Where, Role and Against template columns have no explanation anywhere: Where reads the formation's location text, Role the derived role, Against template a short gap summary; Q-17.)

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/survey-progress.vue:247 | "The save lacks {{ formationGaps }}, so the race's ground formations cannot be listed." | unsupported-save notice | V | src/renderer/pages/survey-progress.vue:703-705 |
| src/renderer/pages/survey-progress.vue:250-251, 823-825 | role chips "Geological", "Xenoarchaeology", "Other" and "Role not known" (the last only while a formation has no known role), each with a count | filter chips; the chosen roles are the setting the `/map` tracker's Remote ground formations marks use | V | src/renderer/utilities/remote-formations.js:6-11 `ROLE_OPTIONS`; src/renderer/pages/map.vue:226, 682 (SH-08) |
| src/renderer/pages/survey-progress.vue:258 | `{{ observationPurpose }}` = "Records the formations of the race on this branch at each capture, so a row can say since when it has been seen in its place with its elements. Switching it off keeps what was recorded." then " About {size} as stored for the formations now (an estimate)." | switch explanation | B (the purpose is the card's help for this switch); the size becomes a readout | src/renderer/utilities/observation-view.js:32 `OBSERVATION_PURPOSE`; src/renderer/pages/survey-progress.vue:793-795 `observationSize` (SH-11; interpolated figure) |
| src/renderer/pages/survey-progress.vue:259, 261 | "The choice could not be saved: {…}", "Observing the formations is unavailable: the save lacks {…}." | state notices | V | src/renderer/pages/survey-progress.vue:1150-1166, 729-738 |
| src/renderer/pages/survey-progress.vue:263 | no-data text "No formation matches the roles and the scope chosen" | filtered-empty state | V | src/renderer/pages/survey-progress.vue:263 |
| src/renderer/pages/survey-progress.vue:276 | the reason a formation has no system (generated `reasons`) | cell notes | V | src/renderer/utilities/ground-formations.js (problem kinds with messages) |
| src/renderer/pages/survey-progress.vue:290-300 | per-row observation headline, summary and detail lines | observation text | V (stays; generated by `observationText`) | src/renderer/utilities/observation-view.js:36-60 |
| src/renderer/pages/survey-progress.vue:302-304 | template line "{Original template or Replacement template}: …", identity label, `noComparison` | row detail | V | src/renderer/utilities/formation-composition.js `NO_TEMPLATE` |
| src/renderer/pages/survey-progress.vue:308-314 | class table headers Class, Actual, Intended, Short, Over, Actual mass (t), Intended mass (t) | table headers | V | src/renderer/pages/survey-progress.vue:305-328 |
| src/renderer/pages/survey-progress.vue:330-336 | "{n} t actual, {n} t intended", "Now: …", "At the intended mass: …", the obsolescence line | row detail | V | src/renderer/utilities/formation-composition.js (carry now and intended; obsolescence) |
| src/renderer/pages/survey-progress.vue:337-339 | the organisation lines (role, symbol, echelon, naming) | row detail | V | src/renderer/utilities/ground-organisation.js |

Tooltip surfaces: none of its own.

### Page chrome of `/survey-progress` (belongs to no panel: Q-01)

No topic is proposed for these elements; their destination is `pending design`.

| Element | Inventory |
| --- | --- |
| Stat tiles | src/renderer/pages/survey-progress.vue:7, 846-883: four tiles with no `title`. "Systems fully surveyed" (`{n} of {n}`; note "{n} with work left" or "Every known system is done"), "Gravitational survey left" (`{n} locations` or "None"; note "{n} points in {n} system(s)" or "Every jump point can be found"), "Geological survey left" (`{n} bodies` or "None"; note "{n} points in {n} system(s)" or "Every body has been surveyed"), "Survey capacity" (`{n} fleet(s)`; note "{n or Unknown} geological and {n or unknown} gravitational points a day; {n} idle"). Notes are generated and stay visible (V). F: "Every jump point can be found" is a statement about the whole galaxy while the page counts known systems only (W-survey-tile-found); "Systems fully surveyed" counts a system with no locations and no bodies as done (W-survey-no-work). |
| Load state | src/renderer/pages/survey-progress.vue:4: a loading bar and the failed-input list with Retry (V). |
| PAGE_HELP entry | src/renderer/utilities/glossary.js:268-281 (see the crosswalk below) |
| Tooltip surfaces | none |

PAGE_HELP crosswalk for `/survey-progress` (owned by the glossary; Q-01):

| Line | String (verbatim) | Disposition | Destination |
| --- | --- | --- | --- |
| 269 | "Survey Progress shows how much gravitational and geological survey work each known system still needs, what the survey fleets and ground formations are doing and where they would pay off. It reads the systems, bodies, survey points, fleets, sensors, formations and ruins of the save and applies the game's survey rate rules. Rates and times are estimates with a mark, the observed formation records are the app's own, and the save is only read." | pending design: this is a page overview and D-P16 excludes page-level overview copy | no panel; pending design |
| 271 | "Survey map shades each known system by the work left; click a system to show its details in Systems." | R against the Survey map caption; F: names no behaviour beyond the click (scrolls, clears search, sorts) | `survey-progress.map` card |
| 272 | "Systems lists each system's gravitational and geological progress, the points left and the time the ships there would take; Show fully surveyed adds the finished ones, Search systems narrows the list, and a system name opens the Galaxy Map." | R | `survey-progress.systems` card |
| 273 | "Survey fleets gives each survey fleet's place, activity and points a day, with a chip saying whether the rates follow the game's rules or are estimates; a fleet name opens the Route Finder." | R; F for the chip (W-survey-chip) | `survey-progress.fleets` card |
| 274 | "Ground surveys, shown where bodies have mineral potential left, lists the bodies a ground survey could raise, with progress and time left." | R; F: a ground survey raises accessibility, not the body (W-ground-deposits) | `survey-progress.ground` card |
| 275 | "Specialist deployments lists each geological survey and xenoarchaeology formation once, with its state read from where it stands; Roles shown and States shown filter it, and a row expands to the formation." | R; F: the chip groups are named by aria-label "Roles shown" and "States shown" and visible as chips | `survey-progress.deployments` card |
| 276 | "Survey targets lists the known bodies and ruins where such a formation has work, and Without a formation only keeps the ones nobody is at." | R | `survey-progress.targets` card |
| 277 | "Ground formations lists the race's formations by role; Remote only keeps those stationed at no colony, Template compared with sets each formation against its Original or Replacement template, and Observe formations records the formations seen on this branch." | R | `survey-progress.formations` card |
| 278 | "Travel between targets is not counted in a time, and a formation whose place or rating the save does not hold has no state." | R for the first clause (Systems foot sentence 4); F for the second (a formation whose place is not stored shows "Location not resolved", W-survey-deploy-state) | `survey-progress.systems`, `survey-progress.deployments` |
| 280 | terms `survey-progress`, `speed`, `deployment-time`, `maintenance-life`, `estimated-output` | glossary entries: not read for this inventory beyond their ids (Q-01) | pending design |

## `/lagrange`

Four panels in a fixed order: Lagrange map, Planets and moons, then Stabilisation ships and Jump point infrastructure, each of the last two shown only when its rows exist (see Data states). The page reads the whole save at once and shows one `LoadState` (failed inputs with Retry) above everything. Stable Lagrange points belong to no race: every one in a known system is read and shown (src/renderer/pages/lagrange.vue:732; docs/DATABASE.md:239), so the counts on this page are the galaxy's, not the race's.

#### `lagrange.map`: Lagrange map

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/lagrange.vue:9-21; the canvas is `components/exploration/SystemMap.vue` (shared with `/survey-progress`, `/minerals`, `/routes`) |
| Summary string (`data-summary`) | "Explore known systems shaded by their number of stable Lagrange points." (src/renderer/pages/lagrange.vue:9) |
| Controls as they appear | The canvas (wheel zoom, drag, click a system), three icon buttons Zoom in, Zoom out and Fit the map (src/renderer/components/exploration/SystemMap.vue:5-7). A provenance mark after the title (rule `lagrange.pointCounts`) and one after the caption (rule `lagrange.mapScale`), both slice I's component. The legend is not interactive. |
| Intended use | Show which known systems hold stable Lagrange points and which of those hold two or more (the systems where fleets that use Lagrange mode can jump between points), and where the race has colonies; the click selects the system for the two tables below. |
| Inputs and data sources | `FCT_RaceSysSurvey` (known systems and positions), `FCT_LagrangePoint` (a body with a point; src/renderer/pages/lagrange.vue:739 reads `min(LagrangePointID)` per body), `FCT_Population` (the race's colonies per system, 728), jump links from `utilities/jump-graph.js`. Rules `lagrange.pointCounts`, `lagrange.mapScale`. |
| Data states that matter | Loading and failed reads: the page `LoadState` (src/renderer/pages/lagrange.vue:4). Populated: nodes sized by point count (`5 + 2 × min(points, 4)`, 3.5 for none) and coloured none, one, two or more (src/renderer/pages/lagrange.vue:415-432). A system name label shows only on a system with two or more points (`label: points >= 2`, 428), which no text states. Empty (no known system): the canvas draws nothing and says nothing (Q-15). A system drawn at the game's centre is placed beside a linked system and a system with no position is left out, both silently (src/renderer/components/exploration/SystemMap.vue:67-83). A system with colonies has a ring. |
| Proposed topic and anchor id | `lagrange.map` (one panel-scoped card; caption and legend are its body). |

No `.panel-foot` today. The only prose is the caption under the canvas.

Caption `src/renderer/pages/lagrange.vue:19` (3 sentences).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Positions as on the game's galactic map. | F | body, reworded as in `survey-progress.map`: a system the game left at its centre is drawn beside a linked system and a system with no stored position is left out | src/renderer/components/exploration/SystemMap.vue:30, 67-83; docs/DATABASE.md:248 (W-survey-positions) | SH-02 |
| 2 | Click a system to list its planets and moons below. | F | body, reworded and made panel-relative: a click filters Planets and moons and Jump point infrastructure to that system, clears the Planets and moons search and scrolls to the Planets and moons panel; it keeps the view toggle, so a system whose bodies are all stable lists nothing while To stabilise is chosen | src/renderer/pages/lagrange.vue:590-600 `selectSystem`, 409-413 `visibleBodies`, 575-577 `visibleInfrastructure` (W-lagrange-click) | positional: "below" must name the panels |
| 3 | Dot size and colour step with the number of stable points, a display scale. | D | detail (verified; the size saturates at four points and the colour has three steps: none, one, two or more) | src/renderer/pages/lagrange.vue:415-432 `mapNodes`; src/renderer/utilities/lagrange.js:54-60 rule `lagrange.mapScale` (verification `assumed`: a display choice) | |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/lagrange.vue:13, 249-255 | legend: "Two or more: ships jump between them", "One stable point", "None" | legend | V (the first entry states a game rule; it holds only for a fleet that uses Lagrange mode, so a short detail belongs in the card body) | src/renderer/utilities/jump-graph.js:10, 16-17, 146-147 (a fleet takes Lagrange jumps when its mode is Plotted, or Dynamic with no order queued, and the system has two or more points there) |
| src/renderer/pages/lagrange.vue:14 | legend ring "Colonies" | legend | V: the ring marks a system where the race has at least one colony | src/renderer/pages/lagrange.vue:427 `ring: colonies ? theme.ink` |
| src/renderer/pages/lagrange.vue:18 | aria-label "Known systems coloured by their stable Lagrange points" | canvas label (screen reader only) | V; not a tooltip | src/renderer/pages/lagrange.vue:18 |
| src/renderer/pages/lagrange.vue:429 | node hover text "{Name}: {n} stable Lagrange point(s)" or "no stable Lagrange point", plus ", {n} colony/colonies" | hover title generated through `mapNodes` | T (hover only; the same facts are in Planets and moons) | src/renderer/pages/lagrange.vue:429; src/renderer/components/exploration/SystemMap.vue:140-143 (T-030) |
| src/renderer/components/exploration/SystemMap.vue:5-7 | "Zoom in", "Zoom out", "Fit the map" | button `title` and `aria-label` | T (hover only) | T-031 |
| src/renderer/pages/lagrange.vue:19 and src/renderer/components/exploration/SystemMap.vue:30 | the gestures: wheel zoom (faster with Shift), drag to pan, click to select. No text states the first two. | gesture, no text | B in the card body; Shift is detail | T-032, Q-08 |
| src/renderer/pages/lagrange.vue:11, 19 | marks `lagrange.pointCounts` (title) and `lagrange.mapScale` (caption) | provenance marks (slice I's component, rule notes in src/renderer/utilities/lagrange.js:36-43, 54-60) | V (slice I) | src/renderer/utilities/lagrange.js:36-60 |

Tooltip surfaces: T-030, T-031, T-032 (shared with `/survey-progress`).

#### `lagrange.bodies`: Planets and moons

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/lagrange.vue:23-72, foot 69-71 |
| Summary string (`data-summary`) | "Compare planets and moons with existing or potential stable Lagrange points and the time to stabilise each." (src/renderer/pages/lagrange.vue:23) |
| Controls as they appear | System chip (appears after a map click; closes to clear), toggle "To stabilise" / "Stable" / "All" (kept per user, default To stabilise), switch "Systems with colonies", text field "Search" (by body or system name, kept per race); sortable headers Body, System, Mass (Earths), Stable points in system, Time to stabilise, Lagrange point, Colonies in system; page-size footer; each body row links to the Colonization Planner and the Galaxy Map. A provenance mark with label after the title (rule `lagrange.stabilisationDays`) and one beside each time. |
| Intended use | Choose which bodies to stabilise and how long a stabilisation would take with the quickest usable ship the race has. |
| Inputs and data sources | `FCT_SystemBody` (class, type, mass), `FCT_LagrangePoint`, `FCT_RaceSysSurvey`, `FCT_Population` (colonies per system), stabilise orders `FCT_MoveOrders` (`MoveActionID` 217, `TimeRequired`), and the ships read of the Stabilisation ships panel (the quickest usable ship). Rules `lagrange.stabilisationDays`, `lagrange.stabilisationMultiplier`, `lagrange.timeLeft`, `lagrange.pointCounts`. The read keeps bodies of class planet or moon that have mass 0.25 or more, or have a Lagrange point whatever their mass (src/renderer/pages/lagrange.vue:739). |
| Data states that matter | Populated; filtered-empty and empty: no `no-data-text`, so Vuetify's default "No data available" shows for both, including a selected system whose bodies are all stable under To stabilise (src/renderer/pages/lagrange.vue:35). Time cell: "—" for a stable body; a time with a mark; "—" with a mark when no ship can time it (no usable ship, unknown crew, a Production bonus of 2 or more, no mass; src/renderer/utilities/lagrange.js:65-137). Status "Stable", "Being stabilised" (note: fleet and "{time} left" or "time left not recorded"), "Ship on the way" (note: fleet), "Can be stabilised" (src/renderer/pages/lagrange.vue:379). The times are withheld altogether when the save's lookup rows for the stabilisation module or the Production bonus are not confirmed, or its columns are missing (src/renderer/pages/lagrange.vue:324-345 `withheld`, `best`). |
| Proposed topic and anchor id | `lagrange.bodies` (topic; `state` selector for the times-withheld case, replacing the interpolated "No time is given" sentence). |

Block `src/renderer/pages/lagrange.vue:69-71` (6 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to choose which bodies to stabilise. | B | body (card purpose) | src/renderer/pages/lagrange.vue:409-413 (the default view lists the bodies that are neither stable) | |
| 2 | A ship with a jump point stabilisation module takes 60 / √mass months (of 30 days) at the body, times 2 − its captain's Production bonus, and longer when under-crewed (class crew / crew aboard). | F | card body, with the limits added: the formula holds for a ship with an undamaged module and a crew aboard; a damaged module, no crew and a Production bonus of 2 or more give no time (the Stabilisation ships panel shows the state); and the reading of the bonus term is not checked against a stabilisation the save records | src/renderer/utilities/lagrange.js:65-101 `stabilisationMultiplier` (`(2 − bonus) × class crew ÷ crew aboard`; states damaged, no-crew, bonus, unknown), 17-24 rule `lagrange.stabilisationMultiplier` (verification `estimated`: "The sources do not say whether the bonus divides the time or is taken off the 2"), 26-34 `lagrange.stabilisationDays` (cap 2,147,483,647 s); docs/DATABASE.md:240 states the formula as the source's (W-lagrange-states, Q-12) | |
| 3 | In a fleet the quickest ship counts; ships don't add up. | F | detail, reworded: the page times every body with the one quickest usable ship of the race and does not model fleets | src/renderer/utilities/lagrange.js:103-124 `bestStabilisation` (the quickest of the ships' multipliers, race-wide); docs/DATABASE.md:240 (the game rule, "In a fleet the quickest ship counts") (W-lagrange-fleet) | |
| 4 | Planets and moons of 0.25 Earth masses or more qualify. | F | body, reworded: a body of 0.25 Earth masses or more with no point yet can be stabilised; the Stable and All views also list a lighter body that already has a point | src/renderer/pages/lagrange.vue:739 (`Mass >= 0.25 or SystemBodyID in (select PlanetID from FCT_LagrangePoint …)`); docs/DATABASE.md:240 ("0.25 Earth masses or more … that has no point yet") (W-lagrange-qualify) | |
| 5 | {{ timesNote }} | S | selector branches: "Times here use {ship} (× {m}) and leave out the trip there." (a readout of the quickest ship and its factor, V; "leave out the trip there" is D) and "No time is given: {missing} is/are needed." (V: the cause of the "—" cells) | src/renderer/pages/lagrange.vue:351-355 `timesNote`; src/renderer/utilities/lagrange.js:26-34 (assumptions: the quickest usable ship does the work, the trip takes no time) | interpolated figures |
| 6 | Systems are generated with a stable point at every super-jovian and every gas giant above 200 Earth masses. | F | detail, reworded as a game rule the page does not compute: the page lists the points the save holds; the rule has exceptions (a gas giant of 150 to 200 masses usually has none, and 150 on the Planet X path) | docs/DATABASE.md:239 (generation rule, `Game.CreateOrbitalSystemBody`); no code path in src/renderer/pages/lagrange.vue computes it (W-lagrange-generation) | game rule, not computed here |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/lagrange.vue:29, 198-202 | toggle labels "To stabilise", "Stable", "All" | control labels | V | src/renderer/pages/lagrange.vue:198-202 `VIEW_OPTIONS` |
| src/renderer/pages/lagrange.vue:31-32 | labels "Systems with colonies", "Search" | control labels | V ("Systems with colonies" keeps bodies in systems where the race has a colony) | src/renderer/pages/lagrange.vue:412 |
| src/renderer/pages/lagrange.vue:40, 384 | the body's kind under its name: "Terrestrial planet", "Dwarf planet", "Gas giant", "Super-jovian", "Moon", "Planet" | cell text | V | src/renderer/pages/lagrange.vue:197 `TYPES`, 384 |
| src/renderer/pages/lagrange.vue:50 | icon `title` "Ships can jump between this system's Lagrange points" (beside the count when a system has two or more points) | hover title | R: duplicates the visible legend entry "Two or more: ships jump between them" (T-033) | src/renderer/pages/lagrange.vue:50 |
| src/renderer/pages/lagrange.vue:54-56 | "—" with a mark in the time cell (stable body, or no time can be given) | cell state | V | src/renderer/pages/lagrange.vue:53-57 |
| src/renderer/pages/lagrange.vue:60-63, 379 | status labels "Stable", "Being stabilised", "Ship on the way", "Can be stabilised" and the note | cell states | V | src/renderer/pages/lagrange.vue:379, 606-608 `orderNote`, 667-669 `leftText` ("{time} left" / "time left not recorded") |
| src/renderer/pages/lagrange.vue:25 | mark `lagrange.stabilisationDays` with label | provenance mark with label (slice I's component) | V (slice I) | src/renderer/utilities/lagrange.js:26-34 |
| src/renderer/pages/lagrange.vue:70 | mark `best.result` at the end of the foot | provenance mark (slice I's component) | V (slice I) | src/renderer/pages/lagrange.vue:343-345 |

Tooltip surfaces: T-033 (hover only, redundant).

#### `lagrange.ships`: Stabilisation ships (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/lagrange.vue:74-105, foot 102-104; shown only when the race has at least one ship with a stabilisation module that the page may read (`shipRows.length`) |
| Summary string (`data-summary`) | "Review ships with jump point stabilisation modules, their captains, crews and current activity." (src/renderer/pages/lagrange.vue:74) |
| Controls as they appear | Sortable headers Ship, System, Captain's Production bonus, Crew, Time, Doing (Doing is not sortable); the fleet name links to the Route Finder. A provenance mark with label after the title (rule `lagrange.stabilisationMultiplier`) and one beside each time and each order. |
| Intended use | Compare the ships that carry a stabilisation module, see which of them can time a stabilisation and by how much, and see what each fleet is doing. |
| Inputs and data sources | `FCT_Ship` with the module (`DIM_ComponentType` 29, Jump Point Stabilisation) and its damage `FCT_DamagedComponent`, `FCT_ShipClass.Crew`, the captain's Production bonus (`FCT_CommanderBonuses`, bonus 5), the fleet's stabilise orders (`MoveActionID` 217) and jump point stabilisation orders (from the jump point infrastructure read). Rules `lagrange.stabilisationMultiplier`, `lagrange.timeLeft`, `jumpInfrastructure.stabilisation`. |
| Data states that matter | Hidden when the race has no such ship, and hidden when the ships read is withheld: the save's lookup rows for component 29 or bonus 5 are not confirmed, or its columns are missing (src/renderer/pages/lagrange.vue:324-340, 746). In that case the only messages are the "Not given: …" note on the Stabilisation ships tile and the "No time is given: …" sentence in the Planets and moons foot; this panel says nothing (W-lagrange-ships-hidden). Time column: "× {n.nn}" or a state text "Module damaged", "No crew", "Bonus too high", "Crew unknown" (src/renderer/pages/lagrange.vue:194, 93-96). Captain column: "None", "+{n}%", "−{n}%" or "No captain". Doing: an order text, "No stabilisation order", or "Unknown" for every fleet when the jump point orders cannot be read. |
| Proposed topic and anchor id | `lagrange.ships` (topic, conditional; `state` selector for the withheld case). |

Block `src/renderer/pages/lagrange.vue:102-104` (4 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to compare the ships that carry a stabilisation module and see what each fleet is doing. | B | body (card purpose) | src/renderer/pages/lagrange.vue:271-293 `shipRows` | |
| 2 | Doing names the Lagrange point or the jump point a fleet is stabilising or on its way to, and where the save does not record whether an order has arrived, it names the order without a state. | D | detail (verified) | src/renderer/pages/lagrange.vue:610-628 `orderText`, `jumpOrderText` ("Stabilising {body}, {time} left", "On the way to stabilise {body}", "Stabilisation order for {body}"; for a jump point the same three without a time), 296-322 `jumpOrdersByFleet`; src/renderer/utilities/jump-infrastructure.js:16 `arrivalOf` | |
| 3 | One order is named alone only when every order of the fleet has a recorded place in its queue and the lowest of them is held once; otherwise it names together every order that could be first, those with no recorded place and those at the lowest recorded place, in a sequence that does not depend on how the rows arrive. | D | detail (verified; the longest sentence of the foot, as a detail under the Doing column) | src/renderer/pages/lagrange.vue:630-665 `doingOf`, `firstOfWork` | |
| 4 | A jump point order gives no time left, as the Jump point infrastructure panel states, and Doing reads Unknown for every fleet where the save cannot give the jump point orders. | S | body for the Unknown case (V: Doing reads "Unknown", never "No stabilisation order"); D for "no time left", with the reason stated once in `lagrange.infrastructure` | src/renderer/pages/lagrange.vue:296-300 (`jumpOrdersByFleet` is null, so `doingText` is Unknown), 630-634; src/renderer/utilities/jump-infrastructure.js:21-27 rule `jumpInfrastructure.stabilisation` ("The time required has no verified unit, so no time left is given") | SH-13 (shared with `lagrange.infrastructure`); names a panel, not a place |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/lagrange.vue:487-495 | headers Ship, System, Captain's Production bonus, Crew, Time, Doing | table headers | V: the Time column holds a factor "× n.nn" on the base stabilisation time of a body, not a time, and nothing says so (F by omission: B in the card body, Q-19) | src/renderer/pages/lagrange.vue:94, 487-495; src/renderer/utilities/lagrange.js:65-101 |
| src/renderer/pages/lagrange.vue:89-90 | "No captain" | cell state | V | src/renderer/pages/lagrange.vue:88-91 |
| src/renderer/pages/lagrange.vue:92 | crew "{n} / {n}" (current over the class's crew) | readout | V | src/renderer/pages/lagrange.vue:92 |
| src/renderer/pages/lagrange.vue:95, 194 | state texts "Module damaged", "No crew", "Bonus too high", "Crew unknown" | cell states | V | src/renderer/pages/lagrange.vue:194 `STATE_TEXTS`; src/renderer/utilities/lagrange.js:65-101 |
| src/renderer/pages/lagrange.vue:99, 195 | "No stabilisation order", "Unknown" | cell states | V | src/renderer/pages/lagrange.vue:195 `NO_ORDER_TEXT`, 290 |
| src/renderer/pages/lagrange.vue:76 | mark `lagrange.stabilisationMultiplier` with label | provenance mark (slice I's component) | V (slice I) | src/renderer/utilities/lagrange.js:17-24 |

Tooltip surfaces: none of its own.

#### `lagrange.infrastructure`: Jump point infrastructure (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/lagrange.vue:107-147, foot 144-146; shown only when the race has charted jump points in known systems (`infrastructureRows.length`) |
| Summary string (`data-summary`) | "Review charted jump points, their gate status, stabilisation orders, mines, buoys and detected objects." (src/renderer/pages/lagrange.vue:107) |
| Controls as they appear | System chip (appears after a map click on the Lagrange map; closes to clear); sortable headers Jump point, System, Gate (stabilised), Stabilisation, Minefields, Buoys, Probes, Detected (other races); a link icon on each row that opens the point on the Galaxy Map; page-size footer. A provenance mark with label after the title (rule `jumpInfrastructure.stabilisation`) and a mark in each figure cell. |
| Intended use | Find where the race holds and watches its jump points: which are gates, which it is stabilising, what mines and buoys it has there and what it has detected. |
| Inputs and data sources | `FCT_JumpPoint` (`JumpGateStrength`, `JumpGateRaceID`), `FCT_RaceJumpPointSurvey` (charted), the race's stabilise orders (`MoveActionID` 64), its stationary `FCT_MissileSalvo` rows (speed 0 or lurking, within 1 km on each axis of the point) and the contacts it holds of other races' stationary salvos (`FCT_Contacts`). Rules `jumpInfrastructure.stabilisation`, `.ownObjects`, `.detected`, `.probes`. |
| Data states that matter | Populated. Unknown figures: when the save lacks a column the read needs, the affected cells read "Unknown" and sort last (src/renderer/pages/lagrange.vue:511-528, 536-540 `figure`); the Probes column reads "Unknown" in every row, whatever the save holds (rule `jumpInfrastructure.probes`: no probe count is given). Detected: "None detected" for a count of 0 (it does not say none is there), a count, or "Unknown"; a second line "{n} earlier contact(s)" when contacts last updated before now exist (src/renderer/pages/lagrange.vue:140, 569-570). Far side: "Beyond: {system}", "Far side not charted" or "Unexplored" (src/renderer/utilities/jump-infrastructure.js:63-66). Gate: "No gate", "Gate, built by the race", "Gate, built by another race", "Gate, builder not recorded", "Gate not recorded" (68-75). Stabilisation: "No order of the race", "Ship on the way", "Being stabilised", "Arrived, awaiting completion" (77-82), with the fleets named under it. |
| Proposed topic and anchor id | `lagrange.infrastructure` (topic, conditional; `state` selector for the unknown-column case). |

Block `src/renderer/pages/lagrange.vue:144-146` (11 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Find where the race holds and watches its jump points, or open a point on the map. | B | body (card purpose; the map link is the icon on each row) | src/renderer/pages/lagrange.vue:121 (`linkTo.map(item.SystemID, item.WarpPointID)`) | |
| 2 | A stabilised jump point is a gate. | B | body (verified; the header reads "Gate (stabilised)") | src/renderer/utilities/jump-infrastructure.js:68 (every gate is a stabilised jump point, since `JumpGateStrength` is 0 or 1000) | |
| 3 | The save records no other state, so the Gate column shows both, and a builder the save does not give is not recorded. | D | detail (verified) | src/renderer/utilities/jump-infrastructure.js:68-75 `GATE_TEXT` | |
| 4 | Stabilisation shows only the orders of the race's own fleets. | D | detail (verified) | src/renderer/utilities/jump-infrastructure.js:21-27 rule `jumpInfrastructure.stabilisation` | |
| 5 | Another race's work is not known, and no time left is given because the order's time has no known unit. | D | detail (verified); the "no time left" half is the one `lagrange.ships` points to | src/renderer/utilities/jump-infrastructure.js:21-27 | SH-13 |
| 6 | Minefields and Buoys count the race's own stationary missile salvos within 1 km of the point in each coordinate, one for each salvo and not for the missiles in it. | D | detail (verified; "stationary" means speed 0 or lurking) | src/renderer/utilities/jump-infrastructure.js:30-38 rule `jumpInfrastructure.ownObjects` | |
| 7 | A salvo of a design with a second stage is taken as a mine, and another race's salvos are known only as contacts. | D | detail, flagged as an assumption: the split matches saved design names and is not source-confirmed | src/renderer/utilities/jump-infrastructure.js:30-38 (assumptions of the rule; verification `estimated`) | |
| 8 | Detected counts those detected now, once each. | D | detail (verified: distinct salvo ids whose contact was updated at the game time now) | src/renderer/utilities/jump-infrastructure.js:40-47 rule `jumpInfrastructure.detected` | |
| 9 | Neither their kind nor any that went undetected is known, so none detected is not none there. | V | stays visible beside the Detected column (the cell "None detected" must not read as zero); "their" has no antecedent without the preceding sentence | src/renderer/utilities/jump-infrastructure.js:40-47 ("a count is no evidence that none sits there; its kind is not known either") | SH-01 |
| 10 | Probes are ordinary ships that the save does not mark, so no probe count is given. | B | body or stays visible beside the column: it explains a column that never carries a figure | src/renderer/utilities/jump-infrastructure.js:49-55 rule `jumpInfrastructure.probes` | |
| 11 | {{ unknownText }} is never 0. | V | stays visible as the literal "Unknown is never 0." | src/renderer/utilities/jump-infrastructure.js:57 `UNKNOWN_TEXT` ("Unknown") | SH-01; interpolated word |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/lagrange.vue:140 | "{n} earlier contact(s)" under the Detected cell | readout | F by omission: no foot sentence explains "earlier" (contacts last updated before the game time now, kept as earlier ones); the cell must say what it counts (B in the card body) | src/renderer/utilities/jump-infrastructure.js:40-47 rule `jumpInfrastructure.detected` ("Contacts last updated earlier are kept as earlier ones"); src/renderer/pages/lagrange.vue:569-570 (W-lagrange-earlier) |
| src/renderer/pages/lagrange.vue:119, 555 | "Beyond: {system}", "Far side not charted", "Unexplored" | cell text | V | src/renderer/utilities/jump-infrastructure.js:63-66 `FAR_SIDE_TEXT` |
| src/renderer/pages/lagrange.vue:125, 556 | Gate texts | cell states | V | src/renderer/utilities/jump-infrastructure.js:68-75 `GATE_TEXT` |
| src/renderer/pages/lagrange.vue:127-129, 543-560 | Stabilisation texts and the fleets under them | cell states | V | src/renderer/utilities/jump-infrastructure.js:78-83 `STABILISATION_TEXT` |
| src/renderer/pages/lagrange.vue:132, 135, 137 | "Unknown" for a count the save cannot give; Probes "Unknown" | cell states | V | src/renderer/pages/lagrange.vue:536-547 `figure` |
| src/renderer/pages/lagrange.vue:139 | "None detected" | cell state | V (see sentence 9) | src/renderer/utilities/jump-infrastructure.js:60 `DETECTED_ZERO_TEXT` |
| src/renderer/pages/lagrange.vue:142 | pagination text "{a}-{b} of {n}" | footer | V | src/renderer/pages/lagrange.vue:142 |
| src/renderer/pages/lagrange.vue:109, 127-139 | marks: rule `jumpInfrastructure.stabilisation` after the title and one per figure cell | provenance marks (slice I's component) | V (slice I) | src/renderer/utilities/jump-infrastructure.js:21-55 |

Tooltip surfaces: none of its own (marks and links are slice I's).

### Page chrome of `/lagrange` (belongs to no panel: Q-01)

No topic is proposed for these elements; their destination is `pending design`.

| Element | Inventory |
| --- | --- |
| Stat tiles | src/renderer/pages/lagrange.vue:7, 434-473: four tiles, each with a generated hover `title` (T-034 to T-037). "Stable Lagrange points" (value: the number of bodies with a point; note "In {n} system(s); {n} with two or more, where ships can jump between them"), "Planets and moons to stabilise" (note "{n} in systems with colonies"), "Quickest to stabilise" (a duration or "—"; note "{name}, {n} Earth masses; {n} with no time given", "No time is given: needs {…}" or "Nothing left to stabilise"), "Stabilisation ships" (value "—", "None" or "{n} ship(s)"; note "Not given: {…}", "Quickest: {ship}, × {n.nn} time; {n} with crew unknown", "{n} with a module, none usable: needs {…}" or "Needs a ship with a jump point stabilisation module"). Notes are generated and stay visible (V). F: the first tile counts bodies with a point, not points; whether a body can hold more than one point is not settled by the code (W-lagrange-tile-bodies, Q-13). |
| Load state | src/renderer/pages/lagrange.vue:4: a loading bar and the failed-input list with Retry (V). |
| PAGE_HELP entry | src/renderer/utilities/glossary.js:295-305 (see the crosswalk below) |
| Tooltip surfaces | T-034, T-035, T-036, T-037 |

PAGE_HELP crosswalk for `/lagrange` (owned by the glossary; Q-01):

| Line | String (verbatim) | Disposition | Destination |
| --- | --- | --- | --- |
| 296 | "Lagrange Points maps the stable Lagrange points of the known systems, the planets and moons that could be given one and the time a stabilisation ship would take, and lists the infrastructure the race holds at each jump point. It reads the systems, bodies, Lagrange points, jump points, fleets, stabilisation modules and stationary salvos of the save. Stabilisation times are estimates under the rule in the footer; the save is only read." | pending design: a page overview (D-P16 excludes page-level overview copy); "the rule in the footer" is positional | no panel; pending design |
| 298 | "Lagrange map shades each known system by how many stable points it has; click a system to list its planets and moons below." | R against the map caption; F: the click also limits Jump point infrastructure (W-lagrange-click) | `lagrange.map` card |
| 299 | "Planets and moons lists the bodies To stabilise, the Stable ones or All, limited to Systems with colonies if wanted and narrowed by Search; the chip beside the title clears the system, and each body links to the Colonization Planner and the Galaxy Map." | R (the controls are visible labels) | `lagrange.bodies` card |
| 300 | "Stabilisation ships, shown where the race has ships with a stabilisation module, lists each with its captain, crew and what its fleet is doing, at a Lagrange point or a jump point; a fleet name opens the Route Finder." | F: the panel is also absent when the ships read is withheld (W-lagrange-ships-hidden) | `lagrange.ships` card |
| 301 | "Jump point infrastructure, shown where the race has charted jump points, lists each point's gate status, stabilisation orders, mines, buoys and detected objects, with a link to open the point on the map." | R | `lagrange.infrastructure` card |
| 302 | "A time follows the body's mass and the captain and crew of the quickest usable ship, as the footer states; a count the save cannot give is unknown, never 0." | R against the Planets and moons foot and the Jump point infrastructure foot (SH-01) | `lagrange.bodies`, `lagrange.infrastructure` |
| 304 | terms `lagrange-point`, `stabilisation`, `jump-point`, `estimated-output` | glossary entries: not read beyond their ids (Q-01) | pending design |

## `/history`

Fifteen panels: Campaign, Rivals, seven chart panels (Population, Wealth, Fleet tonnage, Research and exploration, Mineral stockpiles, Installations, Fuel and maintenance supplies), the snapshot Table, Milestones, Stock rates, Colony series, Retention and Backup; Clear is a confirmation dialog of the Retention panel, not a panel. The page shows one alert and nothing else for a race that Empire History does not record (see the page chrome); for a recorded race it shows the panels in the order above, with Campaign, Rivals, the chart panels and the Table conditional (see Data states). Milestones, Stock rates, Colony series, Retention and Backup are always shown for a recorded race, including one with no snapshot yet. The page keeps its own records (campaigns, snapshots, colony series, event archive, observation record, milestones) in the app's files; it never writes the save.

#### `history.campaign`: Campaign (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:43-91 |
| Summary string (`data-summary`) | "Review this save's campaign, its branches and attached saves." (src/renderer/pages/history.vue:43) |
| Controls as they appear | Chip "carried over" (when the history was assumed to belong to this campaign); branch toggle (one button per branch, shown when the campaign has more than one); in a pending alert the buttons "Same campaign: merge into the branch", "Same campaign: keep as a new branch" and "Separate campaign: keep apart"; for kept history from before campaigns were recorded the buttons "Attach to this branch" and "Attach as a new branch". |
| Intended use | Say which campaign this save belongs to, show its branches (a save that left an earlier timeline) and attached saves, and settle a save the app cannot match to a campaign without a decision. |
| Inputs and data sources | The campaign registry in the history folder (`utilities/campaign.js`), the open save's game id and game time, and the recorded branch files (src/renderer/pages/history.vue:1898-1967 for the operations). |
| Data states that matter | Shown only when the save is settled to a campaign (`campaignView`). Populated: title and names; "carried over"; branches (when more than one); attached saves; pending candidates (an ambiguous save); the unattached-history pool; an error alert (`campaignError`). Not settled: the panel is absent and Milestones says "The campaign of this save is not settled yet, so milestones wait for it." (src/renderer/pages/history.vue:175). Registry damaged or locked by another window: the page-level alerts (see the page chrome). |
| Proposed topic and anchor id | `history.campaign` (topic, conditional; `state` selector for pending and pool cases). |

No `.panel-foot` today. The explanations are inline texts, listed below.

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/history.vue:45 | chip "carried over" with `title` "History recorded before campaigns were tracked is assumed to belong to this campaign" | chip and hover title | B for the chip meaning, T for the title: the title is the only place that explains the chip (T-041) | src/renderer/pages/history.vue:45, 50; `campaignView.carriedOver` |
| src/renderer/pages/history.vue:49 | "Named {names} over time." | state text | V | src/renderer/pages/history.vue:49 |
| src/renderer/pages/history.vue:50 | "The history from before campaigns were recorded was assumed to be this campaign's: {reason}." and " A campaign recognised from a save of the same game id exists as well, so this assumption may be wrong; nothing was merged." | state text | V (an assumption the reader must see) | src/renderer/pages/history.vue:50 |
| src/renderer/pages/history.vue:53 | "Branches: a save that left an earlier timeline at some point is a branch of its own, and its history is kept apart." | explanation | B (card body: what a branch is; also the term the Clear, Retention and Backup panels use, SH-07) | src/renderer/utilities/campaign.js (branch detection), src/renderer/pages/history.vue:1898-1967 |
| src/renderer/pages/history.vue:55 | branch button `title` "{where}; last seen {stamp}" | hover title | T (hover only; the button text is the branch id and a short text) (T-042) | src/renderer/pages/history.vue:55 |
| src/renderer/pages/history.vue:60 | "Saves recognised as this campaign, newest first:" | list heading | V | src/renderer/pages/history.vue:59-62 |
| src/renderer/pages/history.vue:65 | "This save shares its game id with a recorded campaign / recorded campaigns, and its record is too short to tell whether it is the same campaign. It is kept apart until an answer is given; nothing is merged on a guess." | decision notice | V (stays beside the three buttons) | src/renderer/pages/history.vue:64-75 |
| src/renderer/pages/history.vue:69-70 | "Merge into branch: {text}", "New branch: {text}" | consequence lines | V | src/renderer/pages/history.vue:69-70 |
| src/renderer/pages/history.vue:71-74 | buttons "Same campaign: merge into the branch", "Same campaign: keep as a new branch", "Separate campaign: keep apart" | control labels | V | src/renderer/pages/history.vue:71-74 |
| src/renderer/pages/history.vue:78-79 | "History kept from before campaigns were recorded" and "These records could not be tied to one campaign. They stay where they are, unchanged, until attached to this campaign." | state text | V | src/renderer/pages/history.vue:77-87 |
| src/renderer/pages/history.vue:83-85 | "Merge into this branch: {text}", buttons "Attach to this branch", "Attach as a new branch" | consequence line and controls | V | src/renderer/pages/history.vue:83-85 |
| src/renderer/pages/history.vue:89 | `campaignError` alert | error state | V | src/renderer/pages/history.vue:89 |

Tooltip surfaces: T-041, T-042.

#### `history.rivals`: Rivals (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:104-121 |
| Summary string (`data-summary`) | "Compare every recorded race in the game on the selected measure over time." (src/renderer/pages/history.vue:104) |
| Controls as they appear | Metric toggle Population, Colonies, Fleet tonnage, Military tonnage, Research, Known systems, Treasury (`RIVAL_METRICS`, src/renderer/pages/history.vue:570-578); the chart; buttons "Shown CSV" and "PNG"; a provenance mark after the title (the metric's rule). |
| Intended use | Compare the race with every other recorded race in the game on one measure over time (spy mode). |
| Inputs and data sources | The game's history file (`gameHistory`, all races of the game with at least one snapshot, player races first); the span of the page. Rules of the chosen metric (`history.population`, `.colonies`, `.fleetTonnage`, `.research`, `.systems`, `.treasury`). |
| Data states that matter | Shown only in the charts view, with the setting `spyNPR` on and when at least two races have snapshots (`rivals` is null below two; src/renderer/pages/history.vue:632, 1591-1596, 1667). Otherwise absent without a message. A race with no figure at a snapshot has a gap in its line. |
| Proposed topic and anchor id | `history.rivals` (topic, conditional). |

No `.panel-foot` today.

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/history.vue:106 | "Spy mode: every race recorded in this game" | caption | V (states why the panel is there); "every race recorded" means every race with at least one snapshot in the history file | src/renderer/pages/history.vue:1592 (`races` with snapshots) |
| src/renderer/pages/history.vue:117 | `title` "Download the races, window and annotations this chart shows now as a CSV, in spy mode: exact game times, units, rules and what was not recorded" | hover title | T (T-043) | src/renderer/pages/history.vue:117 |
| src/renderer/pages/history.vue:118 | `title` "Save this chart as a PNG with a caption of the races shown, the window, the rules and the limits of the sampling" | hover title | T (T-044) | src/renderer/pages/history.vue:118 |
| src/renderer/pages/history.vue:108 | the legend: one entry per race, the shown race in bold | legend | V | src/renderer/pages/history.vue:108 |

Tooltip surfaces: T-043, T-044, T-065 (chart tooltip).

#### `history.population`, `history.wealth`, `history.fleet`, `history.research`, `history.minerals`, `history.installations`, `history.logistics`: seven chart panels (conditional)

The seven chart panels share one card (src/renderer/pages/history.vue:123-154): a title with provenance marks for its rules, a legend of its lines, an optional set of controls above the chart, the chart, per-series gap notes, and the buttons "Shown CSV" and "PNG". They are shown only in the charts view (the view toggle) for a race with at least one snapshot. None has a `.panel-foot`.

| Field | Value (common) |
| --- | --- |
| Location | src/renderer/pages/history.vue:123-154; the definitions are in `charts()` and `mineralChart()` (src/renderer/pages/history.vue:1438-1588) |
| Controls as they appear | The page's span toggle and view toggle (page chrome, see below) act on every chart. Each card: buttons "Shown CSV" and "PNG" (T-049, T-050). Minerals adds the toggle "Stock (t)" / "Change (%)", "Reset range", "CSV" and a chip picker of minerals; Installations adds a chip picker of installation types. |
| Intended use | Show how one group of measures of the race moved over the snapshots of the chosen span. |
| Inputs and data sources | The race's snapshots of the shown branch (`snapshots`, filtered by the span); rules `history.population`, `.colonies`, `.treasury`, `.income`, `.fleetTonnage`, `.research`, `.systems`, `.stockpile`, `.installations`, `.mineralChange`, `.timeAxis`; each series carries its rule and unit for the export. |
| Data states that matter | A snapshot with no figure for a series leaves a gap in its line, and each series says how many: "{label}: {n} of {n} snapshots have no figure, so the line breaks there." (src/renderer/pages/history.vue:1587). With one snapshot the page shows "History starts here. Charts fill in as Aurora saves: each save while the app is open adds a point." With none: "No history for the race yet. …". The chart axes read "Year" or, without the game's start year, "Game years elapsed" (src/renderer/pages/history.vue:1716). |

| Panel | Title and summary string | Series (as labelled) | Rules and marks | Own controls and notes |
| --- | --- | --- | --- | --- |
| `history.population` | "Population", "Track population and colony count over time." (src/renderer/pages/history.vue:1529-1531) | Population (M), Colonies (right axis) | `history.population`, `history.colonies` | none |
| `history.wealth` | "Wealth", "Track the treasury and annual income over time." (1537-1540) | Treasury, "Annual income" (right axis) | `history.treasury`, `history.income` | none; the income label is not the stored name (W-history-income) |
| `history.fleet` | "Fleet tonnage", "Track military and commercial fleet tonnage over time." (1546-1549) | Military, Commercial | `history.fleetTonnage` | none; "Commercial" excludes shipping-line fleets (W-history-shipping) |
| `history.research` | "Research and exploration", "Track research output and the number of known systems over time." (1555-1558) | Research (RP), Known systems (right axis) | `history.research`, `history.systems` | none |
| `history.minerals` | "Mineral stockpiles", "Track stockpiles of the selected minerals over time." (1470-1473) | one line per mineral picked (default 3: Duranium, Neutronium, Gallicite) | `history.stockpile`, `history.mineralChange` | scale toggle, "Reset range", "CSV", chip picker, baseline notes (see below) |
| `history.installations` | "Installations", "Track the number of installations of the selected types over time." (1565-1568) | one line per installation type (the 5 largest by amount in the latest snapshot unless picked) | `history.installations` | chip picker, ranking notes (see below) |
| `history.logistics` | "Fuel and maintenance supplies", "Track fuel and maintenance supply stocks over time." (1576-1579) | "Fuel (L)", "MSP" (right axis) | `history.stockpile` | none; the stock is the sum over the race's colonies only, ships' own stocks are not in it (rule note) |

The minerals panel's controls and notes, and the installations panel's notes:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/history.vue:135 | scale buttons "Stock (t)" and "Change (%)" with `title`s "Stockpile in tonnes" and "Change from the stock in the first snapshot of the window, in percent" | control and hover titles | B for the baseline meaning (the second title is the only statement of what "Change" is measured from, besides the note below); T for the first (T-045) | src/renderer/utilities/mineral-compare.js:18-21 `MINERAL_SCALES` |
| src/renderer/pages/history.vue:137 | "Reset range" with `title` "Show every retained snapshot: the span above goes back to All, for the whole page. The minerals picked and the scale stay." | button and hover title | B: the title states that the button changes the page's span, which the label does not say; "the span above" is positional (T-046) | src/renderer/pages/history.vue:1742-1744 `resetMineralRange` (sets `span` to 0) |
| src/renderer/pages/history.vue:138 | "CSV" with `title` "Download the minerals picked, on the scale shown, as a CSV with units and baselines" | button and hover title | T (the label "CSV" here, "Shown CSV" under the charts and "CSV" in the toolbar differ in scope; T-047) | src/renderer/pages/history.vue:1745-1749 `downloadMineralCsv` |
| src/renderer/pages/history.vue:142 | chip `title` "Change from the baseline is undefined: {reason}", with the visible flag "undefined" beside the mineral | hover title and visible flag | T for the reason (hover only); the flag stays visible (T-048) | src/renderer/pages/history.vue:1482 |
| src/renderer/pages/history.vue:1464 | "Pick a mineral above to draw its stockpile." | empty state | V | src/renderer/pages/history.vue:1464 |
| src/renderer/pages/history.vue:1465 | "Change is measured from each mineral's stock in the first snapshot of the span chosen above, so another span has another baseline." | explanation | B (card body: the baseline of the Change scale); "the span chosen above" is positional | src/renderer/pages/history.vue:1465; src/renderer/utilities/mineral-compare.js (baseline: the first snapshot of the span) |
| src/renderer/pages/history.vue:1466 | "{name}: baseline {n} t, at {date}." / "{name}: change undefined, so no line is drawn, because {reason} ({date})." | per-mineral readout | V (a counted statement that stays visible) | src/renderer/pages/history.vue:1466 |
| src/renderer/pages/history.vue:1422 | "Types tied with the 5th by amount are not shown by default; pick them above." | note | V (the figure 5 is interpolated from `DEFAULT_INSTALLATIONS`) | src/renderer/pages/history.vue:536, 1413-1430 |
| src/renderer/pages/history.vue:1426 | "{n} installation type has/have no stored amount in the latest snapshot and is/are not ranked." | note | V | src/renderer/pages/history.vue:1425-1427 |
| src/renderer/pages/history.vue:1587 | "{label}: {n} of {n} snapshots have no figure, so the line breaks there." | per-series gap note | V | src/renderer/pages/history.vue:1587 |
| src/renderer/pages/history.vue:148, 149 | "Shown CSV" with `title` "Download the series, window and annotations this chart shows now as a CSV: exact game times, units, rules and what was not recorded", and "PNG" with `title` "Save this chart as a PNG with a caption of the series shown, the window, the rules and the limits of the sampling" | buttons and hover titles | T (T-049, T-050); the scope statements "this chart shows now" are the only statement of what each export holds | src/renderer/pages/history.vue:148-149 |
| src/renderer/pages/history.vue:1448-1457, 1714-1736 | chart tooltips: the date as title, "{series}: {value}", the minerals' tooltip "{name}: {n} t" / "{name}: {+n} % ({n} t)" / "{name}: Unknown" | chart hover text generated through config | T (hover only; the figures are in the Table and the CSV) (T-065) | src/renderer/pages/history.vue:1448-1457, 1729-1730 |
| src/renderer/pages/history.vue:127 | provenance marks after each title (rules of the chart) | provenance marks (slice I's component) | V (slice I) | src/renderer/utilities/history.js:22-146 (rule notes) |

Disposition of the rule notes the marks carry (the only statements of what each series counts; W candidates):

| Series | Statement in the rule note | Disposition | Code path |
| --- | --- | --- | --- |
| Annual income | "What the column counts (income or net) is inferred from the saves and not checked against the wealth ledger." | F: the line is labelled "Annual income"; the label and the rule note disagree about whether the stored figure is income (W-history-income) | src/renderer/utilities/history.js:50-57 rule `history.income`; src/renderer/pages/history.vue:1541 |
| Commercial | "non-shipping-line fleets" | F: the chart's "Commercial" series is the commercial ships of fleets that are not shipping-line fleets (the read has `ShippingLineID = 0`), so it does not total the race's commercial tonnage (W-history-shipping) | src/renderer/utilities/history.js:68-75 rule `history.ships`, 700 (query) |
| Colonies | "colonies with a population above 0" | V: the count excludes colonies with no population | src/renderer/utilities/history.js:32-39 rule `history.colonies` |
| Fleet tonnage | "50 t per hull space … the app's own constant … not checked against a stored tonnage" | V | src/renderer/utilities/history.js:78-85 rule `history.fleetTonnage` |

Tooltip surfaces of the chart panels: T-045 to T-050, T-065.

#### `history.table`: Snapshot table (conditional)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:156-164 |
| Summary string (`data-summary`) | none: this card has no `data-summary` |
| Controls as they appear | Button "Shown CSV"; the data table with sortable headers Date, Population (M), Colonies, Treasury, Military (t), Commercial (t), Research (RP), Systems; page sizes 25, 100, all. A mark in each header (the measure's rule). |
| Intended use | List every snapshot of the span with its figures, oldest first by default, in place of the charts. |
| Inputs and data sources | The race's snapshots of the shown branch inside the span (`tableRows`); rules of each column (`MEASURES`, src/renderer/pages/history.vue:581-589). |
| Data states that matter | Shown only in the table view (the view toggle) for a race with at least one snapshot. A figure the snapshot lacks reads "—" with a mark naming why (src/renderer/pages/history.vue:162). Empty: Vuetify's default "No data available" (cannot occur with at least one snapshot unless the span has none). |
| Proposed topic and anchor id | `history.table` (topic, conditional); needs a `data-summary` (the card has none today). |

No `.panel-foot` today.

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/history.vue:158 | "Shown CSV" with `title` "Download every snapshot of the window, oldest first, as a CSV: exact game times, units, rules and what was not recorded. The page and sort of the table do not apply." | button and hover title | B: the second sentence is the only statement that the table's CSV ignores its own page and sort (T-051) | src/renderer/pages/history.vue:158 |
| src/renderer/pages/history.vue:162 | "—" with a mark for a figure not recorded | cell state | V | src/renderer/pages/history.vue:162 |

Tooltip surfaces: T-051.

#### `history.milestones`: Milestones

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:167-248, foot 246-247 |
| Summary string (`data-summary`) | "Review notes pinned to exact game times, with their types and optional object links." (src/renderer/pages/history.vue:167) |
| Controls as they appear | Form: "Game date and time" (placeholder: the open save's date; hint "Exact game time {n} s" with ", that of this save" when empty), "Type", "Note" (with a counter), "Link" ("No link", "Keep the link to …", "Link to a {kind}"), the object picker, switch "This branch only", buttons "Add milestone" / "Save changes" and "Cancel". Rows: type chip, note, link chip, buttons "Edit", "Move to this save", "Delete" (then "Delete it" / "Keep"). Attached campaigns: "Adopt into this campaign". Conflict: "Write over it" / "Keep what is stored". |
| Intended use | Pin a note to an exact game time, optionally linked to a ship, fleet, system, colony or log event, and see where its marker lands on the charts and whether its link still points at the same object. |
| Inputs and data sources | The scenario records of the planners (`records`), the campaign settled for the open save, the game's start year, the open save's objects for the link picker (`utilities/history-milestones.js`), the chart snapshots for the "nearest sample". |
| Data states that matter | Always shown for a recorded race. Not readable: "The milestones cannot be read here: …"; records unavailable: "The scenario records are not available in this window, so milestones are not kept: …"; campaign not settled: "The campaign of this save is not settled yet, so milestones wait for it."; start year unknown: "The start year of this game is not known, so a date cannot be turned into a game time." (src/renderer/pages/history.vue:173-176); empty: "No milestones yet for the race{, apart from {n} that this version cannot read}." (224); attached campaigns listed separately (227-244). Per-row: marker drawn, not drawn (later than this save, outside the span), link status linked / unresolved, gone / unresolved, changed / not checked / ambiguous. |
| Proposed topic and anchor id | `history.milestones` (topic; `state` selector for the unavailable cases; the link statuses are a candidate for a help popover). |

Block `src/renderer/pages/history.vue:246-247` (7 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to check where a milestone marker lands and whether its link still points at the same object. | B | body (card purpose) | src/renderer/pages/history.vue:979-981 `milestoneMarkers`; src/renderer/utilities/history-milestones.js:725-726 `markersOf` | |
| 2 | A marker is drawn at the exact game time, not at a sample, and only within the span the charts have samples for; a milestone made at a later game time than this save is listed and not drawn until the save reaches it or it is moved here. | B | card body (verified) | src/renderer/pages/history.vue:971 `drawnText`, 979-981; src/renderer/utilities/history-milestones.js:723-726 `withinSamples`, `markersOf` (drawn when not ahead of the save and inside the samples the chart shows) | |
| 3 | A rewound save is a branch: a milestone kept for the campaign shows on every branch, one kept for a branch only on that branch. | D | detail (verified); "a rewound save is a branch" is the Campaign panel's explanation | src/renderer/utilities/history-milestones.js:106-118; src/renderer/pages/history.vue:211 | SH-07 family |
| 4 | A link on the branch of the open save is checked against that save each time and is never moved to another object by its name, so renaming an object leaves it linked and an object that is gone stays unresolved. | D | detail (verified) | src/renderer/utilities/history-milestones.js `checkLink` (identity by id and the captured time, never by name) | SH-09 |
| 5 | An ID can come back for another object after a rewind, so a link reads linked only for a ship, a fleet or a system whose creation or discovery time is the one captured when the link was made, which on another branch must also be before the two branches parted. | D | detail (verified) | src/renderer/utilities/history-milestones.js:244-249 (`unwitnessed`) | SH-09 |
| 6 | A colony has no date in the save and one body can hold several, so a link to a colony reads not checked, and changed only where its system, body or species differ. | D | detail (verified) | src/renderer/utilities/history-milestones.js:310, 315 | SH-09 |
| 7 | A log event is named by its increment, what it says and the place it names, and one the log holds several times over is ambiguous. | D | detail (verified) | src/renderer/utilities/history-milestones.js:445 (`ambiguous`) | SH-09 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/history.vue:170, 954 | caption "{n} kept, {n} drawn on the charts" / "Pin a note to an exact game time" | readout | V | `milestoneCaption` (src/renderer/pages/history.vue) |
| src/renderer/pages/history.vue:173-176 | the four unavailable states (see Data states) | state notices | V | src/renderer/pages/history.vue:173-176 |
| src/renderer/pages/history.vue:179-183 | field labels "Game date and time", "Type", "Note", "Link"; hints "Exact game time {n} s" and, for the picker, "Objects are read from the open save, which is on another branch", "Reading the objects of this save", "This save cannot give them: {…}", "The latest events of the log; picking one sets the time to its own" | control labels and hints | V | src/renderer/pages/history.vue:1003-1005, 1019-1024 |
| src/renderer/pages/history.vue:190-195 | "This milestone was changed elsewhere after it was opened here. It now reads: {text} ({date})." with "Write over it" and "Keep what is stored" | conflict notice | V | src/renderer/pages/history.vue:190-196 |
| src/renderer/pages/history.vue:205, 234 | link chip `title` = the reason the status holds (the same text is shown under a link that is not linked) | hover title | R for a link that is not linked (the reason is visible in the row, line 212); T for a linked chip (T-052) | src/renderer/pages/history.vue:205, 212, 234, 237; src/renderer/utilities/history-milestones.js `LINK_STATUS_TEXT` |
| src/renderer/pages/history.vue:208-211 | "{date}, game time {n} s", "nearest sample {date}, {offset}" / "no sample recorded yet", "Kept for this branch only" / "Kept for every branch of the campaign" with ", made on another branch", and the drawn text | row readouts | V | src/renderer/pages/history.vue:207-211 |
| src/renderer/pages/history.vue:212 | the link reason and ". Edit the milestone to link it to another object, or leave it as it is." (for changed or gone links) | row note | V | src/renderer/pages/history.vue:212 |
| src/renderer/pages/history.vue:215 | "Move to this save" with `title` "Keeps its time and moves its place to this save, so it is drawn here" | button and hover title | B (the title is the only statement of what the button does besides the foot); T (T-053) | src/renderer/pages/history.vue:215, 2022-2135 |
| src/renderer/pages/history.vue:216-220 | "Delete", "Delete it", "Keep" | two-step delete | V | src/renderer/pages/history.vue:216-220 |
| src/renderer/pages/history.vue:224-226 | "No milestones yet for the race{…}." and the per-record notes of records this version cannot read | empty state and notes | V | src/renderer/pages/history.vue:224-226 |
| src/renderer/pages/history.vue:226-243 | "The milestones of attached campaigns cannot be listed here: {…}", "From an attached campaign", "These were made in a campaign that is attached to this one. They are listed here and are not drawn on the charts, and the attached campaign keeps its own. Adopting one copies it into this campaign, on this branch.", "Adopted: {…}", "Adopt into this campaign", "The scenario file of an attached campaign cannot be read ({…}), so its milestones are not listed." | section explanation and states | B (the explanation of adopting); V for the states | src/renderer/pages/history.vue:226-243 |
| src/renderer/pages/history.vue:2022-2135 | operation outcomes (saved, deleted, moved, adopted, refused with a reason) | messages | V | src/renderer/pages/history.vue:2022-2135 |
| src/renderer/pages/history.vue:595, 598 | link words `LINK_WORDS`: "linked", "unresolved, gone", "unresolved, changed", "not checked", "ambiguous" | chip words | V | src/renderer/pages/history.vue:595 |

Tooltip surfaces: T-052, T-053 (the chart markers are labelled and visible; they are not a tooltip).

#### `history.stock-rates`: Stock rates (component `components/history/StockRates.vue`)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:250 (the mount); src/renderer/components/history/StockRates.vue:1-68, foot 66 |
| Summary string (`data-summary`) | "Compare how fast a stock of the race or of a followed colony changed between recorded snapshots." (src/renderer/components/history/StockRates.vue:2) |
| Controls as they appear | Scope toggle "Empire" / "Colony"; "Colony" autocomplete (only when the scope is Colony and a colony is followed); "Stock" select (Fuel, Maintenance supplies, each mineral, Treasury; the treasury has no colony figure); window toggle "1 y", "2 y", "5 y", "10 y", "25 y", "All"; the details "Observations as a table"; buttons "Shown CSV" and "Copy text". Kept per user: `historyRateScope`, `historyRateStock` (default Fuel), `historyRateWindow` (default 5), per race `historyRateColony`. Provenance marks after the title (rules `stockRates.rate`, `stockRates.depletion`) and after each figure label. |
| Intended use | Tell a steady decline from a one-off step before planning around a stock: the rate of one stock of the race, or of one followed colony, per game year over a window of recorded snapshots, with the observations behind it and a cautious depletion estimate. |
| Inputs and data sources | The race's snapshots (Empire scope) or the shown branch's colony series (Colony scope; the colonies are those the Colony series panel follows), the window, the stock. Rules `stockRates.colonyStock`, `.rate`, `.relativeRate`, `.depletion`, `.depletionEarliest` (src/renderer/utilities/stock-rates.js:39-84); constants `MIN_SAMPLES` 3, `SPIKE_SHARE` 0.5, `SPIKE_RATIO` 4, `HORIZON_YEARS` 1000. |
| Data states that matter | Verdict alert with a kind: "no observation", "one observation", "baseline of 0", "at 0 already", "too few observations", "flat or rising", "a step, not a steady decline", "large opposing changes", "declining too slowly", "declining" (src/renderer/utilities/stock-rates.js:175-186 `KIND_TEXT`), followed by the reason (`analysis.reason`). Unavailable (the panel replaces the verdict by one text): "The colony series of this branch could not be read ({reason}), so no colony rate is shown.", "No colony is followed. Follow one in the Colony series panel; each save read after that adds an observation, and nothing is recorded for a colony before it is followed.", "No colony series is recorded on this branch yet: it records one reading for each save read after a colony is followed.", "No snapshot is recorded for the race, so there is nothing to read a rate from." (src/renderer/components/history/StockRates.vue:19, 227-242 `unavailableText`). A colony state that is not an observation (gone, held by another race, not the colony chosen, not read) appears as a "not recorded" row and is not a sample (src/renderer/utilities/stock-rates.js `colonyObservations`; `COLONY_STATE_TEXT` in src/renderer/utilities/colony-series.js). |
| Proposed topic and anchor id | `history.stock-rates` (topic; `state` selector for the four unavailable cases). |

Block `src/renderer/components/history/StockRates.vue:66` (6 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to tell a steady decline from a one-off step before planning around a stock. | B | body (card purpose) | src/renderer/utilities/stock-rates.js:175-186 (the verdict kinds) | |
| 2 | Rates are per game year over the chosen window of recorded snapshots, with the number of observations each rests on, never from what happened between two saves. | B | card body (verified) | src/renderer/utilities/stock-rates.js:18 `YEAR_SECONDS`, 31-34 `WINDOWS` (the window is game years before the latest snapshot); src/renderer/components/history/StockRates.vue:249-251 `caption` ("{n} observations") | |
| 3 | Observations at one game time count once, a stock that was not recorded is left out, never read as 0, and a colony that left the save, changed hands or could not be read is not an observation. | D | detail (verified) | src/renderer/utilities/stock-rates.js (`distinct` counts equal game times once; an unavailable result is not a sample; `colonyObservations`); src/renderer/utilities/colony-series.js:34 `COLONY_STATES` | SH-01 |
| 4 | A step from a transfer or spending, too few observations and a flat or rising stock are told apart. | R | dropped: the verdict alert names each case | src/renderer/utilities/stock-rates.js:175-186 | |
| 5 | A depletion estimate is shown only for a steady decline over at least {{ minSamples }} observations, with no step and no large opposing changes in the window; its date is the last observation plus the years the estimate gives, and it is an estimate from the window chosen, not a prediction that the stock runs out. | S | body for "an estimate from the window chosen, not a prediction" (V); D for the conditions; F by omission: a decline estimated to end more than 1,000 game years ahead has no date and reads "declining too slowly" | src/renderer/utilities/stock-rates.js:21 `MIN_SAMPLES` (3), 24-26 `SPIKE_SHARE`, `SPIKE_RATIO`, 29 `HORIZON_YEARS`, 66-84 rules `stockRates.depletion`, `.depletionEarliest` (W-stock-horizon) | interpolated figure (3 must be a literal) |
| 6 | Every export names the campaign, the branch, the game, the race and its ID and, for a colony, its PopulationID. | F | detail, reworded without the identifier: "the colony's id" (PopulationID is a column name, not reader copy) | src/renderer/utilities/stock-rates.js:304 `sourceText` (campaign, branch, game, race with RaceID, colony with PopulationID) (W-stock-identifier) | identifier policy |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/history/StockRates.vue:5, 249-251 | caption "{window}; {n} observations" or "Unavailable"; the window reads "last {n} y" or "all snapshots" | readout | V | src/renderer/components/history/StockRates.vue:274-276 |
| src/renderer/components/history/StockRates.vue:10, 168-173 | scope buttons "Empire" and "Colony" with `title`s "The stocks of every colony of the race together, as the history snapshots record them" and "One colony the Colony series panel follows" | control and hover titles | B for the titles: the Empire title says what the figure sums, which the label does not; "the Colony series panel" names a panel (T-066) | src/renderer/components/history/StockRates.vue:168-173; src/renderer/utilities/history.js:59-66 rule `history.stockpile` (the sum of the colonies' stockpile; ships' own stocks are not in it) |
| src/renderer/components/history/StockRates.vue:15, 174-176 | window buttons with `title`s "The last {n} game year(s) before the latest snapshot" and "Every retained snapshot" | control and hover titles | R (the labels state the window; the title adds "game year" and "before the latest snapshot": D in the card body) (T-067) | src/renderer/components/history/StockRates.vue:174-176; src/renderer/utilities/stock-rates.js:31-34 |
| src/renderer/components/history/StockRates.vue:21 | verdict `{kind}.` + reason, for example "declining." and the reason text | status text | V | src/renderer/components/history/StockRates.vue:21, 252-257 |
| src/renderer/components/history/StockRates.vue:19, 227-242 | the four unavailable texts (see Data states) | state notices | V | src/renderer/components/history/StockRates.vue:227-242 |
| src/renderer/components/history/StockRates.vue:23-28 | figure labels "Rate", "Relative rate", "Depletion, estimated", "Earliest bound" with marks | readouts | V (the marks carry the rule notes, slice I) | src/renderer/utilities/stock-rates.js:48-84 |
| src/renderer/components/history/StockRates.vue:37 | notes: window line, first and last observation, "Sampling: …", "Basis: …", "Cautious bound: …", "Assumes …", the retention note | per-analysis notes | V | `analysis.notes` (src/renderer/utilities/stock-rates.js `analyseStock`) |
| src/renderer/components/history/StockRates.vue:40-57 | details "Observations as a table", headers Date, Stock ({unit}), Since previous, Rate ({unit}/yr), Note; the row note "a step: far larger than the other changes in the window (a transfer or spending, not a steady rate)" and "not recorded: … (gone from this save)" | table text | V | src/renderer/components/history/StockRates.vue:39-57; src/renderer/utilities/stock-rates.js `ratesText`, `COLONY_STATE_TEXT` |
| src/renderer/components/history/StockRates.vue:60 | "Shown CSV" with `title` "Download the figures, the window, the first and last observation, the sampling gaps, the assumptions and every observation of the window as a CSV, with the rule and status of each figure" | button and hover title | T (T-068) | src/renderer/components/history/StockRates.vue:60 |
| src/renderer/components/history/StockRates.vue:61 | "Copy text" with `title` "Copy the same facts as plain text" | button and hover title | T (T-069) | src/renderer/components/history/StockRates.vue:61 |
| src/renderer/components/history/StockRates.vue:283 | chart tooltips "{date}", "{series}: {value} {unit}" / "Unknown" | chart hover text generated through config | T (hover only; the figures are in the observation table) (T-070) | src/renderer/components/history/StockRates.vue:283 |

Tooltip surfaces: T-066, T-067, T-068, T-069, T-070.

#### `history.colony-series`: Colony series (component `components/history/ColonySeries.vue`)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:252 (the mount); src/renderer/components/history/ColonySeries.vue:1-39, foot 35 |
| Summary string (`data-summary`) | "Review the colonies followed through the recorded history." (src/renderer/components/history/ColonySeries.vue:2) |
| Controls as they appear | Table of the race's colonies in the open save, headers Colony, Population (M), Followed; each row has the button "Follow" or "Stop following" (disabled while busy and for a colony not in the open save that is not followed). No other control. |
| Intended use | Choose which colonies of the race to follow through the history (an opt-in record of each followed colony's stocks, one reading for each save read after it) and see what recording them costs. |
| Inputs and data sources | `FCT_Population` of the race in the open save (name, population; the read at src/renderer/components/history/ColonySeries.vue:199), the choices kept in the settings per campaign and race, the shown branch's colony file (`components/history/ColonySeries.vue` props `view`, `cap`). The recorded figures are Population, FuelStockpile, MaintenanceStockpile and the eleven minerals (src/renderer/utilities/colony-series.js:15-30 `FIGURES`). At most 50 colonies of a race at a time (`MAX_COLONIES`); 55 bytes a colony a snapshot (`COLONY_BYTES`). |
| Data states that matter | Campaign not settled: "Colony series are unavailable: the campaign of the open save is not settled yet, so there is no history to add them to." (src/renderer/components/history/ColonySeries.vue:8); settings unreadable: "The colonies followed could not be read from the settings: {…}." (10); open-save read failed: "The colonies of the open save are unavailable: {…}." (16); reading: "Reading the colonies of the open save." (17); populated: the rows; a followed colony not in the open save keeps its row with "since {date}; not in the open save"; a stopped colony reads "since {date}, stopped {date}"; population "—" when not stored. Messages: "The choice could not be saved: the game time of the open save is not known" (223) and the colony-limit text (236). |
| Proposed topic and anchor id | `history.colony-series` (topic; `state` selector for the unavailable cases). |

Block `src/renderer/components/history/ColonySeries.vue:35` (9 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to choose which colonies to follow and to see what recording them costs. | B | body (card purpose) | src/renderer/components/history/ColonySeries.vue:12-14, 159-170 (the cost rows) | |
| 2 | Following starts with the open save and records one reading for each save read after it while the app is open, including the colony's population, installations and stockpiles. | X | body, corrected to "population, fuel and maintenance supply stockpiles and the eleven minerals": a colony's installations are not recorded | src/renderer/utilities/colony-series.js:15-30 `FIGURES` (Population, FuelStockpile, MaintenanceStockpile, eleven minerals; the module names no installations: `grep install` finds none); src/renderer/components/history/ColonySeries.vue:229-234 (the first reading is the save the colony was chosen in) (W-colony-installations) | |
| 3 | Nothing is kept for a colony until it is chosen, and the size of the record is estimated before choosing. | D | detail (verified); the estimate is the "Size, estimated" row | src/renderer/components/history/ColonySeries.vue:159-165 `estimateText` | |
| 4 | A save that was not read leaves its interval unobserved, and nothing is filled in for it. | D | detail (verified: a snapshot records the increments of the ledger, the width of the unobserved interval) | src/renderer/utilities/colony-series.js:3 (`n`, the unobserved interval) | SH-01 |
| 5 | A colony that left the save or changed hands is shown as gone, one held by another race or on another body as not the colony that was chosen, and one that could not be read as not read. | F | detail, moved to Stock rates: this panel shows only "No", "since {date}", "since {date}, stopped {date}" and "; not in the open save"; the gone, other-race, not-the-colony and not-read states surface as "not recorded" rows in the Stock rates observation table | src/renderer/components/history/ColonySeries.vue:171-183 `entryText`; src/renderer/utilities/colony-series.js:3, 34-37 `COLONY_STATES`, `COLONY_STATE_TEXT`; src/renderer/utilities/stock-rates.js `colonyObservations` (W-colony-states) | |
| 6 | None of them is a zero. | V | stays visible (rewritten to name what is not a zero) | src/renderer/utilities/colony-series.js:3 (a missing stored value is null, a stored zero is 0) | SH-01 |
| 7 | Stopping keeps what was recorded and adds nothing after it. | D | detail (verified) | src/renderer/components/history/ColonySeries.vue:229 (`withoutColony` stamps an end; the record stays) | |
| 8 | Each branch keeps its own record, seeded from the branch it forked from up to the fork and never merged. | D | detail (verified) | src/renderer/utilities/colony-series.js (`colonySeed`, `colonyForkFile`, `colonyUpTo`) | SH-07 family |
| 9 | Saves are only read, never changed. | R | dropped or one app-wide statement | docs/DATABASE.md:397 | SH-12 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/history/ColonySeries.vue:5, 114-116 | caption "{n} followed" / "Unavailable" | readout | V | src/renderer/components/history/ColonySeries.vue:114-116 |
| src/renderer/components/history/ColonySeries.vue:12 | "Followed" row: "{n} of at most {n} for the race" and " ({n} dropped, their record is kept)" | readout | V (50 is the colony limit; "dropped" means followed once and stopped) | src/renderer/components/history/ColonySeries.vue:12; src/renderer/utilities/colony-series.js:8-9 |
| src/renderer/components/history/ColonySeries.vue:13, 159-165 | "Size, estimated": "Following a colony adds about {size} for it once the series holds {n} snapshots ({n} snapshots × 55 bytes). The colony/{n} colonies followed would take about {size} at the cap. This is a prediction, not a measure." / "No colony is followed, so none is recorded." | readout with an explanation | V (the interpolated figures become readouts; "This is a prediction, not a measure." stays) | src/renderer/components/history/ColonySeries.vue:159-165; src/renderer/utilities/colony-series.js:11-12 `COLONY_BYTES` |
| src/renderer/components/history/ColonySeries.vue:14, 166-170 | "Size, measured": "None recorded yet on this branch." / "{size} for the race's colony series on this branch, in {n} snapshots. Measured as compact JSON; the file on disk is larger by its indentation." | readout | V | src/renderer/components/history/ColonySeries.vue:166-170 |
| src/renderer/components/history/ColonySeries.vue:21, 28 | headers Colony, Population (M), Followed; buttons "Follow", "Stop following" | table text | V | src/renderer/components/history/ColonySeries.vue:19-31 |
| src/renderer/components/history/ColonySeries.vue:27, 171-183 | Followed cell: "No", "since {date}", "since {date}, stopped {date}", "since {date}; not in the open save" | cell states | V | src/renderer/components/history/ColonySeries.vue:171-183 |

Tooltip surfaces: none (no `title` or `v-tooltip` in this component).

#### `history.retention`: Retention

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:254-314, foot 289; the Clear dialog is src/renderer/pages/history.vue:474-493 |
| Summary string (`data-summary`) | "Review the history's retained sample count, sample spacing and record size." (src/renderer/pages/history.vue:254) |
| Controls as they appear | The Clear button in the page toolbar (page chrome) opens the Clear dialog; in the card: the profile table with a "Choose" button per row (Compact, Balanced, Standard; the active one reads "(in force)"), then the confirmation "Apply {profile}" / "Cancel"; the event archive cap row "Cap on the event archive, per race and branch, in every campaign" with buttons 25,000, 50,000, 100,000 and its confirmation "Apply {n}" / "Cancel"; links "Game Log" and "Survey Progress" in the Event archive and Observation record rows. |
| Intended use | Judge what a retention profile keeps and what a change of profile, an event cap or a clear removes, and see how big the record is. |
| Inputs and data sources | The race's series in the shown branch (`retentionView`: count, time covered, gaps, thinning, measured and predicted size, per profile what it would keep), the colony file of the branch (`colonyBudget`), the event archive and observation files (`eventBudget`, `observationBudget`), the settings (`historyRetention`, `historyEventCap`). Profiles: Compact 500, Balanced 1000, Standard 2000 samples per series (`RETENTION_PROFILES`, `MAX_SNAPSHOTS`, src/renderer/utilities/history.js:196, 343-347); event caps 25,000, 50,000 and 100,000 (src/renderer/utilities/event-archive.js:16). |
| Data states that matter | Rows as listed below. Colony series: "Unavailable: the campaign of the open save is not settled." / "Unavailable: {error}." / "{size} measured in {n} snapshots; about {size} predicted for {n} colony/colonies at {n} snapshots" or "none followed, so none predicted". Event archive: unavailable, "Not kept: the event archive is for player races only.", "On for the race in this campaign" or "Off for the race in this campaign, so nothing more is captured", then events kept, measured and predicted size, unobserved stretches, "The oldest events are no longer kept: the record is complete from {date}." (src/renderer/pages/history.vue:1202-1225). Observation record: the same pattern, "Not kept: the observation record is for player races only." (1277-1299). Thinning: "Never thinned", "Thinning unknown: this history was recorded or merged without its thinning being noted, so its older half may have been thinned and it is not assumed complete", "Older half thinned {n} time(s), dropping {n} sample(s)" (src/renderer/utilities/history.js:569-583). |
| Proposed topic and anchor id | `history.retention` (topic; `state` selector for the unavailable and player-race-only cases). |

Block `src/renderer/pages/history.vue:289` (9 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to judge what a retention profile keeps and what a change of profile or a clear removes. | B | body (card purpose) | src/renderer/pages/history.vue:1069-1088 `retentionView`, 1330-1350 `retentionChange`, 839 `clearView` | |
| 2 | A retention profile caps the samples one series keeps, and applies only to samples that are observed or still kept. | D | detail, reworded: the cap is per series (the race's snapshot series and each colony series of the branch) and is enforced when the recorder next saves | src/renderer/utilities/history.js:343-349 `RETENTION_PROFILES`, 358-440 `thinningStatus`, `thinningOfMerge`; src/renderer/pages/history.vue:1330-1350 | |
| 3 | The record covers the colony series, the game log's event archive and the observation record kept beside it. | F | detail, reworded: the panel reports the size of all three, but the profile caps only the snapshot and colony series; the event archive has its own cap (below) and the observation record keeps a fixed number of captures | src/renderer/pages/history.vue:266-268 (the three rows), 1139-1154 `colonyBudgetText`, 1202-1225 `eventBudgetText`, 1277-1299 `observationBudgetText`; src/renderer/utilities/observations.js:28 `CAPTURES_KEPT` (500) (W-retention-record) | |
| 4 | A cap on the events the archive keeps cuts the oldest ones when the race is next captured. | D | detail (verified) | src/renderer/pages/history.vue:1302-1327 `eventCapChange` (cuts whole increments at the next capture of each race) | |
| 5 | It cannot restore samples that were thinned, and a larger cap brings none back. | F | detail, reworded: "It" has no antecedent after the event-cap sentence; the statement holds for both caps, and the confirmation texts state it per cap | src/renderer/pages/history.vue:1309, 1349 ("Samples that are already thinned are gone for good: a larger cap keeps the samples observed from now on and never brings them back") (W-retention-antecedent) | |
| 6 | A smaller cap thins each series when the recorder next saves it, and a series that is not saved again keeps the samples it has. | D | detail (verified) | src/renderer/pages/history.vue:1344 ("A series is thinned when the recorder saves a sample that takes it past {cap}") | |
| 7 | Saves are only read, never changed. | R | dropped or one app-wide statement | docs/DATABASE.md:397 | SH-12 |
| 8 | A backup taken before a clear still holds what the clear removed. | D | detail; the same sentence is in the Clear dialog | src/renderer/pages/history.vue:485 | SH-07 |
| 9 | A Merge restore brings back the removed snapshots and any event archive or observation record the clear removed whole; a record of either that the clear only cut is kept as it is under Merge and comes back with a Replace restore. | D | detail (verified; repeated in the Clear dialog and, as the Merge and Replace rules, in the Backup preview) | src/renderer/utilities/history-backup.js:9-13 (Merge keeps the stored archive or record of a race, adds only a race whose archive is not stored; Replace gives the branch the backup's) | SH-07 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/history.vue:257, 556-566 | caption `{n} samples; gaps up to {duration} (typical {duration})` / "No samples" / "{n} sample(s); gaps unknown" | readout | V | src/renderer/utilities/history.js:556-566 `samplingText` |
| src/renderer/pages/history.vue:260-265 | rows "Samples" ("{n} kept for the race; the {Profile} profile keeps at most {n} per series" and ". This series is above that, and is thinned when the recorder next saves it"), "Time covered", "Time between samples" ("largest {d}, typical {d}"), "Thinning" (the thinning text), "Size, measured" ("{size} for the race's series, {size} for the whole branch file. Measured as compact JSON; the file on disk is larger by its indentation."), "Size, predicted" ("About {size} for this series once it holds {n} samples, predicted from the average size of its samples.") | readouts | V (counted statements become readouts) | src/renderer/pages/history.vue:260-265 |
| src/renderer/pages/history.vue:266-268 | rows "Colony series", "Event archive", "Observation record" with the budget texts and "Turning it on or off is on the Game Log page." / "… on the Survey Progress page." | readouts and pointers | V; the pointers name another page (positional across pages, kept as links) | src/renderer/pages/history.vue:1139-1154, 1202-1225, 1277-1299 |
| src/renderer/pages/history.vue:1298 | "Only the objects of the newest capture are kept, so the record does not grow past the objects the race holds." | explanation inside the Observation record row | B (the observation record's bound) | src/renderer/pages/history.vue:1298 |
| src/renderer/pages/history.vue:273-283 | profile table headers Profile, Cap per series, "Kept if the stored samples were thinned now", "Largest gap then", "Size if thinned now (predicted)", "Size at the cap (predicted)"; "(in force)", "({n} thinned)", "Choose" | table text | V | src/renderer/pages/history.vue:270-287 |
| src/renderer/pages/history.vue:291-298 | confirmation: "Change the retention profile from {A} ({n}) to {B} ({n})?", then the consequence text (`retentionChange.text`), "Apply {B}", "Cancel" | confirmation | V (the consequence text is data-dependent and long; it states what the next save does, "Samples that are already thinned are gone for good: a larger cap keeps the samples observed from now on and never brings them back.") | src/renderer/pages/history.vue:1330-1350 |
| src/renderer/pages/history.vue:301-312 | "Cap on the event archive, per race and branch, in every campaign", the cap buttons, and the confirmation "Change the cap on the event archive from {n} to {n} events?" with `eventCapChange.text` ("The cap applies to every campaign, race and branch of this installation, and takes effect at the next capture of each. Events it cuts are gone for good: a larger cap keeps the events observed from now on and never brings them back." and the shown-branch consequence) | control and confirmation | V; the scope sentence is B for the cap's scope | src/renderer/pages/history.vue:1302-1327 |

Tooltip surfaces: none of its own (the Retention panel has no `title`).

#### Clear dialog (a confirmation of `history.retention`; not a panel)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:474-493; opened by the Clear button of the page toolbar (src/renderer/pages/history.vue:26) |
| Controls as they appear | Title "Clear the race's history?"; radio options "Everything", "Older than 10 years", "Older than 20 years", "Older than 50 years" (`CLEAR_OPTIONS`, `CLEAR_WORDS`, src/renderer/utilities/history.js:462); counts "{n} snapshot(s) removed" (with " from branch {id}" when the campaign has several branches) and "{n} snapshot(s) kept"; buttons "Cancel" and "Clear" (disabled when nothing would be removed). |
| Inputs and data sources | `clearPlan` (src/renderer/utilities/history.js:465-); `clearRaceHistory` (258) removes the race's snapshots and its colony series, event archive and observation record in the shown branch's own files, with `before` cutting only what is older. |
| Proposed topic and anchor id | none: the dialog is a confirmation; its explanatory text belongs to `history.retention` (card body) as the description of what Clear removes, and the dialog keeps the per-choice effect line visible. |

Block `src/renderer/pages/history.vue:485` (6 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | {{ clearView.effect }} = "The snapshots older than {n} years before the latest one are removed, and the colony series, the event archive and the observation record kept with them are cut at the same date." / "Every snapshot is removed, and the colony series, the event archive and the observation record kept with them." / "No snapshot is older than {n} years before the latest one, so nothing is removed." | S | stays visible in the dialog as three literal variants (one per option, with the figure written out for 10, 20 and 50) | src/renderer/pages/history.vue:839; src/renderer/utilities/history.js:258-, 465-480 | V; interpolated figure |
| 2 | Other races and other branches are untouched. | V | stays visible (verified) | src/renderer/utilities/history.js:258 ("Other races keep theirs, and no other branch or file is touched") | |
| 3 | The colonies chosen to follow, the event archive choice and the observation choice stay chosen. | V | stays visible (verified: the choices are settings, not records) | src/renderer/utilities/history.js:258; src/renderer/utilities/history-backup.js:7-9 (the choices are settings of the race) | |
| 4 | The save isn't touched, and recording goes on at the next save. | V | stays visible | docs/DATABASE.md:397 | SH-12 |
| 5 | A backup taken before the clear still holds what it removes. | V | stays visible (the reader's only way back) | src/renderer/utilities/history-backup.js:3-9 | SH-07 |
| 6 | A Merge restore brings back the removed snapshots and any event archive or observation record the clear removed whole; a record of either that the clear only cut is kept as it is under Merge and comes back with a Replace restore. | V | stays visible (verified; duplicated in the Retention foot) | src/renderer/utilities/history-backup.js:9-13 | SH-07 |

Tooltip surfaces: none.

#### `history.backup`: Backup

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/history.vue:316-472 |
| Summary string (`data-summary`) | "Back up campaigns, race histories and planner annotations, or transfer them to another computer." (src/renderer/pages/history.vue:316) |
| Controls as they appear | Head caption "Export the history, or restore it from a file"; buttons "Export all campaigns" and "Export this campaign"; file input "Restore from a backup file"; for an unfinished restore "Download the kept history" and "Abandon"; the preview: per campaign a "Campaign record" toggle (Add, Keep), a table (Branch, Policy [Merge, Replace, Keep], Races, Stored, Backup, Added, Same, Conflicts, Removed, Thinned, After), an "Annotations" toggle (Add, Keep), the checkbox "Confirm these changes", buttons "Apply" and "Cancel"; "Copies kept before a restore" with a "Download" per copy. |
| Intended use | Back up campaigns, race histories and planner annotations to a file, or transfer them to another computer, and restore a file with a preview of what each choice would do. |
| Inputs and data sources | All campaign records, branch history files, colony series, event archives, observation records and annotations stored in the app (`buildBackup`, `planRestore`, `applyRestore`, src/renderer/utilities/history-backup.js); the backup file's versions (1 to 4). Three copies of the history are kept before a restore (`KEPT_BACKUPS`, src/renderer/utilities/history-backup.js:41). |
| Data states that matter | Read failure: "{file} was not read, and nothing was changed:" with the reasons; error and success alerts; unfinished restore (two wordings, src/renderer/pages/history.vue:336-337); preview (per campaign status, notes, per file rows); "Nothing to restore with these choices: what the backup holds is stored already, or kept." (449); "Another window or tab records this history, so a restore can only be applied there." (455); Apply disabled until a needed confirmation is checked. Outcome messages at src/renderer/pages/history.vue:2211-2386. |
| Proposed topic and anchor id | `history.backup` (topic; the Merge, Replace and Keep rules are a candidate for a help popover reached from the policy toggle; `state` selector for the unfinished-restore and read-only cases). |

Block `src/renderer/pages/history.vue:327` and `346-347` (12 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | A backup holds the campaign records, the history of every race, what each race knows of the others, the observed-event archive and the observation record of each branch that keeps one, and the annotations. | F | body, with the colony series added to the list | src/renderer/utilities/history-backup.js:3-11 (envelope: `campaigns`, `races`, `intel`, `colonies`, `events`, `observations`, annotations; the colony series of each branch are carried) (W-backup-colonies) | |
| 2 | The unattached history from before campaigns were recorded, the migration record and the settings of each race are not in it. | D | detail (verified) | src/renderer/utilities/history-backup.js:85 `EXCLUDES` ('unattached legacy history', 'migration records', 'settings of races') | |
| 3 | A restore only adds to a campaign record; it never changes an answer already given and never merges two campaigns. | D | detail (verified) | src/renderer/utilities/history-backup.js:13 (association rules) | |
| 4 | Nothing is written until the restore is applied. | V | stays visible in the preview (a preview and a cancel write nothing) | src/renderer/utilities/history-backup.js:1 | |
| 5 | Merge keeps what is stored where both have a snapshot at the same game time; Replace takes the backup's and drops stored snapshots it lacks; Keep leaves the target as it is. | B | body or the policy toggle's help popover (verified) | src/renderer/utilities/history-backup.js:15 (`merge`, `replace`, `keep`) | SH-07 |
| 6 | A branch's colony series are restored under the same policy and races, branch by branch and never merged with another branch's; | D | detail (verified) | src/renderer/utilities/history-backup.js:7 | SH-07 |
| 7 | Replace drops the colony series the backup lacks, except for a backup made before colony series were recorded in it, which says nothing about them. | D | detail (verified) | src/renderer/utilities/history-backup.js:7 (`colonyCoverage`, version 2) | SH-07 |
| 8 | Which colonies are followed is a setting of the race and is not in the backup. | D | detail (verified) | src/renderer/utilities/history-backup.js:7, 85 | |
| 9 | A branch's event archive follows the same policy and races: Merge adds the races whose archive is not stored and keeps the stored archive of any other; Replace gives the branch exactly the backup's archive, so the archive of a race the backup lacks is removed, except for a backup made before event archives were recorded in it, which says nothing about them. | D | detail (verified) | src/renderer/utilities/history-backup.js:9 (`eventCoverage`, version 3) | SH-07 |
| 10 | Which races keep an archive is a setting of the race and is not in the backup. | D | detail (verified) | src/renderer/utilities/history-backup.js:9, 85 | |
| 11 | A branch's observation record follows the same policy and races: Merge adds the races whose record is not stored and keeps the stored record of any other; Replace gives the branch exactly the backup's record, so the record of a race the backup lacks is removed, except for a backup made before observation records were kept in it, which says nothing about them. | D | detail (verified) | src/renderer/utilities/history-backup.js:11 (`observationCoverage`, version 4) | SH-07 |
| 12 | Which kinds are observed is a setting of the race and is not in the backup. | D | detail (verified) | src/renderer/utilities/history-backup.js:11, 85 | |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/history.vue:319 | caption "Export the history, or restore it from a file" | caption | V | src/renderer/pages/history.vue:319 |
| src/renderer/pages/history.vue:323, 324 | "Export all campaigns" with `title` "Every campaign recorded on this computer, with its branches, race and intelligence history and annotations"; "Export this campaign" with `title` "Only the campaign this save belongs to" | buttons and hover titles | B (each title is the only statement of what its button exports; the first also omits colony series, events and observations: F) (T-054, T-055) | src/renderer/utilities/history-backup.js:3-11 `buildBackup` |
| src/renderer/pages/history.vue:330-334 | "{file} was not read, and nothing was changed:" and the reasons; error and success alerts | state notices | V | src/renderer/pages/history.vue:329-334 |
| src/renderer/pages/history.vue:336-342 | unfinished-restore alert (two wordings: "The restore started {stamp} ({label}) did not finish, and the history kept for it cannot be read back ({problem}). It is kept as it is, and no restore is applied until it is abandoned. Download it to save what it holds, or abandon it to put it among the other copies." / "The restore started {stamp} ({label}) did not finish. The history it began with is kept. Apply the same backup again with the same choices to finish it, or abandon it to keep the files as they are now. No other restore is applied until then."); buttons "Download the kept history" (`title` "The history as it was before the restore began, as a backup file") and "Abandon" (`title` "Stop treating the restore as unfinished: the kept history joins the other copies and no file changes") | state notice and buttons | V for the notice; the two titles are R (the notice already says it) (T-056, T-057) | src/renderer/pages/history.vue:335-342; src/renderer/utilities/history-backup.js `abandonRestore` |
| src/renderer/pages/history.vue:351 | campaign id with `title` "The app's own id of this campaign" | hover title | T (T-058) | src/renderer/pages/history.vue:351 |
| src/renderer/pages/history.vue:360, 361 | "Add" with `title` "Add the names, game ids, saves, branches and later tips the backup has" and "Keep" with `title` "Leave the campaign record as it is" (campaign record) | buttons and hover titles | B for the Add title (the only statement of what Add does); T (T-059, T-060) | src/renderer/utilities/history-backup.js:13 |
| src/renderer/pages/history.vue:373-380 | header `title`s "Snapshots stored now" (Stored), "Snapshots in the backup" (Backup), "Backup snapshots at a game time with none stored" (Added), "Snapshots at the same game time with the same figures" (Same), "Snapshots at the same game time with different figures" (Conflicts), "Stored snapshots a replace drops" (Removed), "Snapshots thinned to keep the retention cap" (Thinned), "Snapshots in the result" (After) | eight hover titles on column headers | B (the only definitions of the figure columns; hover only) (T-061) | src/renderer/pages/history.vue:370-380; src/renderer/utilities/history-backup.js (`totals`: stored, backup, added, identical, conflicts, removed, thinned, result) |
| src/renderer/pages/history.vue:365, 408 | "Kept as stored: {note}." | state text | V | src/renderer/pages/history.vue:365, 408 |
| src/renderer/pages/history.vue:410-427 | detail lines per series, colony series, event archive and observation record: "{n} stored, {n} in the backup, {n} added, {n} the same, {n} in conflict, {n} removed, {n} thinned"; statuses "new here", "changed", "stored already", "kept as stored" | readouts | V | src/renderer/pages/history.vue:406-428 |
| src/renderer/pages/history.vue:437, 438 | annotations toggle "Add" with `title` "Add the annotations stored here lacks, never over one stored and never one deleted here" and "Keep" with `title` "Leave the annotations as they are" | buttons and hover titles | B for the Add title (T-062, T-063) | src/renderer/utilities/history-backup.js:17 (a record is restored by its uuid when the file holds none of that uuid and has not held one: a deleted record stays deleted) |
| src/renderer/pages/history.vue:440-444 | "{n} in the backup", "; the planners' records are not available here", the per-group line "Race {id}, branch {id}: {n} in the backup, {n} to add, {n} here already, {n} deleted here, {n} refused" | readouts | V | src/renderer/pages/history.vue:440-444 |
| src/renderer/pages/history.vue:449-455 | "Nothing to restore with these choices: what the backup holds is stored already, or kept.", the totals line, the confirmation messages with "Confirm these changes", "Another window or tab records this history, so a restore can only be applied there." | state texts | V | src/renderer/pages/history.vue:448-460 |
| src/renderer/pages/history.vue:464-465 | "Copies kept before a restore" and "The newest few stay here. To bring the files of a copy back as they were, download it and restore it with Replace; campaign records a restore added stay." | explanation | B; F-minor: "the newest few" is three (`KEPT_BACKUPS`) | src/renderer/utilities/history-backup.js:41, 1692 |
| src/renderer/pages/history.vue:2211-2386 | outcome messages of exports, reads, previews and restores | messages | V | src/renderer/pages/history.vue:2211-2386 |

Tooltip surfaces: T-054 to T-063.

### Page chrome of `/history` (belongs to no panel: Q-01)

No topic is proposed for these elements; their destination is `pending design`.

| Element | Inventory |
| --- | --- |
| Special-faction notice | src/renderer/pages/history.vue:3-6: "The app doesn't keep Empire History for the race. It's one of Aurora's special factions (such as the Precursors, Invaders or Rakhas), which have no empire to chart. History is kept for player races and NPR empires." Shown instead of the whole page. Dispositions: V (a state notice); verified: src/renderer/utilities/history.js:320-321 `recordsHistory`. Same rule as the `/intelligence` notice (SH-10). |
| Recording caption | src/renderer/pages/history.vue:12-16, 1044-1066: `recording.headline` ("1 snapshot, {date}. No span is recorded yet, and nothing earlier was observed." / "{n} snapshots, {first} to {last}: {n} years recorded." / with a span "{n} of {n} years recorded, {n} of {n} snapshots in this window."), "The app records one each time Aurora saves while it's open, for every player race and NPR empire in the save.", the sampling line, and the note "Game time before the first snapshot was never observed by the app and cannot be rebuilt, since snapshots keep only aggregate figures. Gaps between snapshots are expected: one is taken per save while the app is open, and a series past the retention cap has its older half thinned to every other snapshot, so older stretches can be coarser than recent ones." Marks `history.recordedSpan` and `history.timeAxis`. F: "records one" has no antecedent when `recording` is null (no snapshot yet), and "while it's open" can mean Aurora or the app (W-history-caption); the note is verified (src/renderer/utilities/history.js:137-146, 585). |
| Span toggle | src/renderer/pages/history.vue:18-20, 531: "10 y", "20 y", "50 y", "All" with `title`s "The last {n} years" and "Every snapshot" (T-038). The span acts on the tiles, the charts and the table, and "Reset range" in the minerals card sets it back to All. |
| View toggle | src/renderer/pages/history.vue:21-24: two icon buttons (a chart icon and a table icon) with no text, no `title` and no `aria-label` (T-039): a keyboard or screen-reader user cannot name them (Q-20). |
| Toolbar CSV | src/renderer/pages/history.vue:25: "CSV" with `title` "Every retained snapshot and every series, whatever the span and the view, with the figures not recorded and the sampling notes. The CSV under each chart holds only what that chart shows." (T-040): the only statement of the toolbar CSV's scope, and the only place that distinguishes it from "Shown CSV" under each chart. |
| Clear | src/renderer/pages/history.vue:26: the "Clear" button opens the Clear dialog (above). |
| Failure alerts | src/renderer/pages/history.vue:30-41: four alerts. "Another window or tab of this app records this database's history and campaigns, so this one shows what is stored and writes nothing: no save is matched to a campaign here, and race settings are not remembered. Recording starts here when the other one is closed." (read-only); "The campaign registry in the history folder is damaged, so no save was matched to a campaign and nothing was recorded. The file was left as it is, so it can be recovered; the console has the details."; "The latest snapshot couldn't be written to the history file, so this history has stopped growing: the disk or browser storage may be full, or the file locked. The app tries again at the next save. The console has the details."; "The latest save couldn't be read for a snapshot (the game may have been writing it), so this history is missing it. The app tries again at the next save. The console has the details." All V (state notices). |
| Empty alerts | src/renderer/pages/history.vue:93-95: "No history for the race yet. A snapshot is taken as soon as the app reads the save, and another each time Aurora saves the game. For the past year of income and spending, see Finances." (V; the link is to `/finances`) and 100-102: "History starts here. Charts fill in as Aurora saves: each save while the app is open adds a point." (V). |
| Stat tiles | src/renderer/pages/history.vue:98, 1361-1390: four tiles "Population", "Treasury", "Fleet tonnage" ("{n} t military, {n} t commercial"), "Research" with notes "+{n} since {date}", "First snapshot", "Change since {date} unavailable: no {inputs}"; each has a generated hover `title` (T-064: the rule text of the figure and of its change, joined by " \| "). F: "Fleet tonnage" commercial excludes shipping-line fleets (W-history-shipping). |
| PAGE_HELP entry | src/renderer/utilities/glossary.js:306-320 (see the crosswalk below) |
| Tooltip surfaces | T-038, T-039, T-040, T-064 |

PAGE_HELP crosswalk for `/history` (owned by the glossary; Q-01):

| Line | String (verbatim) | Disposition | Destination |
| --- | --- | --- | --- |
| 307 | "Empire History charts the snapshots the app records each time it reads a save of the race: population, wealth, fleet tonnage, research, minerals, installations and supplies, with the rivals' measures where the game records them. It keeps the record in the app's own files by campaign and branch, with milestones, followed colonies, retention and backups, so the page needs the race recorded. The save is only read; a rewound save becomes a branch, and nothing recorded is written back." | pending design: a page overview (D-P16 excludes page-level overview copy); the branch sentence is the Campaign panel's explanation (R) | no panel; pending design |
| 309 | "The span toggle (a number of years, such as 5 y, or All) sets how far back the tiles, charts and table reach, the icon toggle of the chart and the table switches the view, CSV in the toolbar downloads every snapshot kept whatever the span, and Clear removes recorded snapshots after a confirmation." | F: the span toggle offers 10 y, 20 y, 50 y and All (not "5 y"); page chrome | pending design (page chrome) |
| 310 | "Campaign says which campaign the save belongs to and its branches, and settles an ambiguous save with Same campaign: merge into the branch, Same campaign: keep as a new branch or Separate campaign: keep apart; an older history can be attached with Attach to this branch or Attach as a new branch." | R | `history.campaign` card |
| 311 | "Rivals charts every race recorded in this game on one measure (population, colonies, fleet tonnage, military tonnage, research, known systems or treasury); each chart has Shown CSV and PNG exports, the Mineral stockpiles chart picks its minerals and scale, and Installations picks its types." | R; F: Rivals appears only with the setting `spyNPR` on and two races recorded, which this line does not say | `history.rivals`, chart cards |
| 312 | "The table icon of the view toggle lists each snapshot's game time, population, colonies, treasury, tonnage, research and systems in place of the charts." | R; F: the table lists the date, not the game time as seconds, and splits tonnage into Military and Commercial | `history.table` card |
| 313 | "Milestones pins a note to an exact game time with a type and an optional link to an object; Add milestone stores it, This branch only keeps it off other branches, and Move to this save brings a later one here." | R | `history.milestones` card |
| 314 | "Stock rates gives how fast a stock of the Empire or of a followed Colony changed over a window of snapshots, with a depletion estimate where the decline is steady; Shown CSV and Copy text export it." | R | `history.stock-rates` card |
| 315 | "Colony series chooses the colonies the app follows through the history (Follow and Stop following); nothing is kept for a colony until it is chosen." | R | `history.colony-series` card |
| 316 | "Retention shows how many samples the record keeps and how large it is, and sets a retention profile and an event archive cap after a confirmation; a smaller cap thins the record and a larger one brings nothing back." | R | `history.retention` card |
| 317 | "Backup writes a file with Export all campaigns or Export this campaign and restores from one with Restore from a backup file, with a preview that chooses Merge, Replace or Keep for each branch before Apply." | R | `history.backup` card |
| 319 | terms `snapshot`, `wealth`, `research-points`, `estimated-output` | glossary entries: not read beyond their ids (Q-01) | pending design |

## Tooltip surface inventory

Every hover surface of the five routes and their components: `v-tooltip`, `:title`, `title=`, generated titles, chart and canvas callbacks, and interactions that carry no text at all. "Discoverable without hover" asks whether a reader who cannot hover (keyboard, touch, screen reader) can reach the same information. A native `title` is a hover surface; a screen reader reads an `aria-label` where one exists, a sighted keyboard user sees neither [INFERENCE for Electron's Chromium, Q-10]. Rows marked "No: no text" have no text surface at all and are the invisible ones.

| Id | Panel | Source | Kind | Text or generator | Discoverable without hover | Proposed home |
| --- | --- | --- | --- | --- | --- | --- |
| T-001 | `/map` chrome (Arrange) | src/renderer/pages/map.vue:40 | `title` | `keepTogetherLabel` (the chosen keep-together option, or the short names joined) | Yes: the same text is the visible selection | R |
| T-002 | `/map` chrome (Arrange cluster list) | src/renderer/pages/map.vue:52 | generated `title` | `group.title`: the member systems' names joined with ", " | No: hover only | T (the list of members) |
| T-003 | `/map` chrome (Arrange cluster list) | src/renderer/pages/map.vue:53 | `title` and `aria-label` | "Delete the {cluster name}" on an icon-only button | No for a sighted keyboard user; a screen reader gets the `aria-label` | T |
| T-004 | `/map` chrome (Arrange) | src/renderer/pages/map.vue:76 | `title` | "A force-directed layout that keeps linked systems close" (button "Forces", disabled for Galactic distance) | No: hover only | T; the Forces sentence in the menu stays visible |
| T-005 | `/map` chrome (Arrange) | src/renderer/pages/map.vue:77 | `title` | "Shakes the map loose and separates the systems" (button "Scramble") | No: hover only | T |
| T-006 | `/map` chrome | src/renderer/pages/map.vue:82 | `title` | "Put every system back where the save has it" (button "Revert", disabled until a system has moved) | No: hover only | T; the card body (`map.layout`, pending design) says when it is enabled |
| T-007 | `/map` chrome | src/renderer/pages/map.vue:83 | `title` | "The life pods and wrecks in the known systems, with a status for each" (button "Recovery") | No: hover only | T |
| T-008 | `map.galaxy` (legend) | src/renderer/pages/map.vue:92, 1660, 1759 | generated `title` | `item.title`: the member systems of a cluster or the systems a border owner holds | No: hover only | T |
| T-009 | `map.galaxy` (canvas controls) | src/renderer/pages/map.vue:120, 962-964 | `title` and `aria-label` | `centreLabel`: "Centre on the capital" or "Centre on {system}" (icon-only) | No: hover only; the label changes with the open side panel | T |
| T-010 | `map.galaxy` (canvas controls) | src/renderer/pages/map.vue:121 | `title` and `aria-label` | "Fit the map" (icon-only) | No: hover only | T |
| T-011 | `map.galaxy` (canvas controls) | src/renderer/pages/map.vue:122, 1839-1841 | `title`, `aria-label`, `aria-pressed` | `lockLabel`: "Lock the map: dragging a system then moves the view, not the system" or "Unlock the map, so systems can be dragged" (icon-only) | No: hover only; the only statement of what Lock does | B in `map.galaxy` card body, T for the state |
| T-012 | `map.galaxy` (canvas controls) | src/renderer/pages/map.vue:123 | `title` and `aria-label` | "Export as PNG" (icon-only) | No: hover only | T |
| T-013 | `map.galaxy` (side panel) | src/renderer/pages/map.vue:141 | `title` and `aria-label` | "Close" (icon-only) | No: hover only | R (a close icon) |
| T-014 | `map.galaxy` (side panel) | src/renderer/pages/map.vue:147, 1593, 1601 | generated `title` | `fact.title`: "Open them in Survey Progress" on the Remote ground formations link, "Select them: {member names}" on the Cluster link | No: hover only; the destination is not named in the link | T (name the destination in the visible link text, pending design) |
| T-015 | `map.galaxy` (selection panel) | src/renderer/pages/map.vue:187 | `title` and `aria-label` | "Close" (icon-only) | No: hover only | R |
| T-016 | `map.galaxy` (selection panel) | src/renderer/pages/map.vue:189, 1451-1455 | generated `title` | `selectedNames.title`: every selected name; the visible text keeps three names and "and {n} more" above five | No: hover only for the names beyond the visible ones | T |
| T-017 | `map.galaxy` (tracker) | src/renderer/pages/map.vue:209, 1192-1194 | `title` and `aria-label` | `trackerLabel`: "Show on the map" or "Show on the map: {marks}"; the button shows a binoculars icon and one disc per mark that is on | Partly: the discs are visible, their names are not | T |
| T-018 | `map.galaxy` (tracker menu, Hierarchy) | src/renderer/pages/map.vue:238; src/renderer/utilities/map-hierarchy.js:12-15 | `title` | Restrained: "Secondary marks recede: links, grid dots, orbit lines, gridlines of charts, and the names of systems with nothing to report."; Emphasised: "Secondary marks at full strength, as drawn before this option existed." | No: hover only; the second ends with a historical clause that must go | B for what Hierarchy governs (Q-11); T for the labels |
| T-019 | `map.galaxy` (canvas) | src/renderer/pages/map.vue:2693-2731 | context menu with icon-only commands | a right-click on a system opens a quick menu of four icon-only commands (Minerals, Colonization Planner, pin or unpin, System view); no text, no title | No: no text (invisible, Q-08) | B in the card body |
| T-020 | `map.galaxy` (canvas) | src/renderer/pages/map.vue:118 | none | the minimap `div`; no label and no title (a press on it clears the fitted state, src/renderer/pages/map.vue:118) | No: no text (invisible) | B in the card body |
| T-021 | `map.system-view` | src/renderer/components/SystemView.vue:1737-1748 | gestures | a right-click on an explored jump point marker with a known far system jumps to that system, a left-click snaps the view; no text | No: no text (invisible, Q-08) | B in the card body |
| T-022 | `map.recovery` | src/renderer/components/map/RecoveryLedger.vue:58 | `title`, three texts | pending: "Not reviewed yet."; acknowledged: "Seen and noted, with no recovery planned."; personal: "A recovery the player means to make. The app gives no order and cannot tell whether it was made." | No: hover only | B (the status meanings), T for the first two |
| T-023 | `intelligence.races` | src/renderer/pages/intelligence.vue:31 | `title` | "Race colour #{hex}" on the colour swatch | No: hover only; the colour is also given as text in `intelligence.selected` | R |
| T-024 | `intelligence.observed` | src/renderer/pages/intelligence.vue:202-207, 1117-1120 | `v-tooltip` | "Current intelligence is not saved; this is the last value seen." / "Last seen at peak intelligence; current intelligence no longer covers it." on a stale colony value (italic at 70% opacity) | No: hover only on a non-focusable `span` (Q-10); the stale look is the only visible cue | B for the two states; V for the stale cue |
| T-025 | `intelligence` stat tiles (chrome) | src/renderer/pages/intelligence.vue:517 | generated `title` | Ships tracked: `describeResult` of the live count and of the tonnage | No: hover only | slice I (`StatTiles`), pending design |
| T-026 | `intelligence` stat tiles (chrome) | src/renderer/pages/intelligence.vue:518 | generated `title` | Ships destroyed: `describeResult` of the lost count | No: hover only | slice I, pending design |
| T-027 | `intelligence` stat tiles (chrome) | src/renderer/pages/intelligence.vue:519 | generated `title` | Colonies observed: `describeResult` of the count and, when flagged, of the sized count | No: hover only | slice I, pending design |
| T-028 | `intelligence.diplomacy`, `.fleet`, `.intel` | src/renderer/pages/intelligence.vue:946-968 `options()` | chart tooltip callbacks | title: the date of the point; label: "{series}: {value}" | No: hover only; one config for three charts | T (stays a chart tooltip) |
| T-029 | `intelligence.races` | src/renderer/pages/intelligence.vue (table `@click:row`) | row click | a click on a row selects the race; no text, no title | No: no text (invisible) | B in the card body |
| T-030 | `survey-progress.map`, `lagrange.map` (and `/minerals`, `/routes`) | src/renderer/components/exploration/SystemMap.vue:3, 140-143 `hoverTitle`; fed by the node `title` at src/renderer/pages/survey-progress.vue:586 and src/renderer/pages/lagrange.vue:429 | canvas `title` | the system's name and its facts, only while the pointer is over a node | No: hover only; the same facts are in the Systems and Planets and moons tables | T |
| T-031 | `survey-progress.map`, `lagrange.map` (and the other users of the file) | src/renderer/components/exploration/SystemMap.vue:5-7 | `title` and `aria-label` | "Zoom in", "Zoom out", "Fit the map" on icon-only buttons | No: hover only | T |
| T-032 | `survey-progress.map`, `lagrange.map` | src/renderer/components/exploration/SystemMap.vue:30, 454-468 | gestures | wheel zoom, Shift for faster zoom, drag to pan, click to select; no text beyond the caption's click | No: no text (invisible, Q-08) | B in the card body |
| T-033 | `lagrange.map` | src/renderer/pages/lagrange.vue:50 | `title` | "Ships can jump between this system's Lagrange points" on the swap icon | No: hover only | R (the legend says it) |
| T-034 | `lagrange` stat tiles (chrome) | src/renderer/pages/lagrange.vue:451 | generated `title` | Stable Lagrange points: `countsTitle` | No: hover only | slice I, pending design |
| T-035 | `lagrange` stat tiles (chrome) | src/renderer/pages/lagrange.vue:457 | generated `title` | Planets and moons to stabilise: `countsTitle` | No: hover only | slice I, pending design |
| T-036 | `lagrange` stat tiles (chrome) | src/renderer/pages/lagrange.vue:463 | generated `title` | Quickest to stabilise: `describeResult` of the quickest body's time, of the first candidate, or the rule text | No: hover only | slice I, pending design |
| T-037 | `lagrange` stat tiles (chrome) | src/renderer/pages/lagrange.vue:469 | generated `title` | Stabilisation ships: `describeResult` of the best ship's result | No: hover only | slice I, pending design |
| T-038 | `/history` chrome (span toggle) | src/renderer/pages/history.vue:19, 531 | `title` | "The last {n} years" for 10 y, 20 y and 50 y; "Every snapshot" for All | No: hover only | T; the span's reach (tiles, charts and table) goes to the card bodies |
| T-039 | `/history` chrome (view toggle) | src/renderer/pages/history.vue:21-24 | none | two icon-only buttons (a chart icon, a table icon) with no text, no `title` and no `aria-label` | No: no text; a screen reader hears no name (invisible, Q-20) | visible or accessible names, pending design |
| T-040 | `/history` chrome (toolbar CSV) | src/renderer/pages/history.vue:25 | `title` | "Every retained snapshot and every series, whatever the span and the view, with the figures not recorded and the sampling notes. The CSV under each chart holds only what that chart shows." | No: hover only; the only statement of what this CSV holds | B in the page chrome card or each chart card (pending design) |
| T-041 | `history.campaign` | src/renderer/pages/history.vue:45 | `title` | "History recorded before campaigns were tracked is assumed to belong to this campaign" on the "carried over" chip | No: hover only; the only explanation of the chip | B |
| T-042 | `history.campaign` | src/renderer/pages/history.vue:55, 796 | generated `title` | "{where}; last seen {stamp}" on each branch button | No: hover only | T |
| T-043 | `history.rivals` | src/renderer/pages/history.vue:117 | `title` | "Download the races, window and annotations this chart shows now as a CSV, in spy mode: exact game times, units, rules and what was not recorded" | No: hover only | T |
| T-044 | `history.rivals` | src/renderer/pages/history.vue:118 | `title` | "Save this chart as a PNG with a caption of the races shown, the window, the rules and the limits of the sampling" | No: hover only | T |
| T-045 | `history.minerals` | src/renderer/pages/history.vue:135; src/renderer/utilities/mineral-compare.js:19-20 | `title` | "Stockpile in tonnes" for Stock (t); "Change from the stock in the first snapshot of the window, in percent" for Change (%) | No: hover only; the second is the only statement of the baseline besides the chart note | B for the baseline, T for the first |
| T-046 | `history.minerals` | src/renderer/pages/history.vue:137 | `title` | "Show every retained snapshot: the span above goes back to All, for the whole page. The minerals picked and the scale stay." | No: hover only; "the span above" is positional | B, named to the page's span |
| T-047 | `history.minerals` | src/renderer/pages/history.vue:138 | `title` | "Download the minerals picked, on the scale shown, as a CSV with units and baselines" | No: hover only | T |
| T-048 | `history.minerals` | src/renderer/pages/history.vue:142, 1482 | generated `title` | "Change from the baseline is undefined: {reason}" on a mineral chip whose baseline is zero or unknown | No: hover only; the flag "undefined" beside the chip is visible | T for the reason; the flag stays (V) |
| T-049 | the seven chart panels | src/renderer/pages/history.vue:148 | `title` | "Download the series, window and annotations this chart shows now as a CSV: exact game times, units, rules and what was not recorded" | No: hover only | T |
| T-050 | the seven chart panels | src/renderer/pages/history.vue:149 | `title` | "Save this chart as a PNG with a caption of the series shown, the window, the rules and the limits of the sampling" | No: hover only | T |
| T-051 | `history.table` | src/renderer/pages/history.vue:158 | `title` | "Download every snapshot of the window, oldest first, as a CSV: exact game times, units, rules and what was not recorded. The page and sort of the table do not apply." | No: hover only; the only statement that the table's CSV ignores the page and sort | B |
| T-052 | `history.milestones` | src/renderer/pages/history.vue:205, 234 (two sites) | generated `title` | `entry.link.reason` on the link chip of a milestone, one site for the open campaign and one for an attached campaign | No: hover only; for a link that is not linked the reason is visible in the row (line 212) | R for an unlinked link, T for a linked chip |
| T-053 | `history.milestones` | src/renderer/pages/history.vue:215 | `title` | "Keeps its time and moves its place to this save, so it is drawn here" ("Move to this save") | No: hover only | B |
| T-054 | `history.backup` | src/renderer/pages/history.vue:323 | `title` | "Every campaign recorded on this computer, with its branches, race and intelligence history and annotations" ("Export all campaigns") | No: hover only; the only statement of what is exported, and it omits the colony series, events and observations | B (F, W-backup-colonies) |
| T-055 | `history.backup` | src/renderer/pages/history.vue:324 | `title` | "Only the campaign this save belongs to" ("Export this campaign") | No: hover only | B |
| T-056 | `history.backup` | src/renderer/pages/history.vue:339 | `title` | "The history as it was before the restore began, as a backup file" ("Download the kept history") | No: hover only; the unfinished-restore notice says the same | R |
| T-057 | `history.backup` | src/renderer/pages/history.vue:340 | `title` | "Stop treating the restore as unfinished: the kept history joins the other copies and no file changes" ("Abandon") | No: hover only; the notice says the same | R |
| T-058 | `history.backup` | src/renderer/pages/history.vue:351 | `title` | "The app's own id of this campaign" on the campaign id | No: hover only | T |
| T-059 | `history.backup` (campaign record) | src/renderer/pages/history.vue:360 | `title` | "Add the names, game ids, saves, branches and later tips the backup has" | No: hover only; the only statement of what Add does here | B |
| T-060 | `history.backup` (campaign record) | src/renderer/pages/history.vue:361 | `title` | "Leave the campaign record as it is" | No: hover only | T |
| T-061 | `history.backup` (preview table) | src/renderer/pages/history.vue:373-380 | eight `title` texts | Stored "Snapshots stored now"; Backup "Snapshots in the backup"; Added "Backup snapshots at a game time with none stored"; Same "Snapshots at the same game time with the same figures"; Conflicts "Snapshots at the same game time with different figures"; Removed "Stored snapshots a replace drops"; Thinned "Snapshots thinned to keep the retention cap"; After "Snapshots in the result" | No: hover only; the only definitions of the columns | B |
| T-062 | `history.backup` (annotations) | src/renderer/pages/history.vue:437 | `title` | "Add the annotations stored here lacks, never over one stored and never one deleted here" | No: hover only | B |
| T-063 | `history.backup` (annotations) | src/renderer/pages/history.vue:438 | `title` | "Leave the annotations as they are" | No: hover only | T |
| T-064 | `/history` stat tiles (chrome) | src/renderer/pages/history.vue:1375 | generated `title` | `describeResult` of the figure and of its change, joined by " \| "; feeds Population, Treasury, Fleet tonnage and Research | No: hover only | slice I, pending design |
| T-065 | the seven chart panels and `history.rivals` | src/renderer/pages/history.vue:1714-1736 `options()`; 1448-1457 (mineral label) | chart tooltip callbacks | title: the date of the point; label: "{series}: {value}"; the mineral chart adds "{mineral}: {change} % ({stock} t)" on the percent scale and "Unknown" for a figure not recorded | No: hover only | T (stays a chart tooltip) |
| T-066 | `history.stock-rates` | src/renderer/components/history/StockRates.vue:10, 170-171 | `title` | Empire: "The stocks of every colony of the race together, as the history snapshots record them"; Colony: "One colony the Colony series panel follows" | No: hover only; the second names a panel | B (named to the Colony series panel) |
| T-067 | `history.stock-rates` | src/renderer/components/history/StockRates.vue:15, 175 | `title` | "The last {n} game year(s) before the latest snapshot" or "Every retained snapshot" | No: hover only; the label already gives the window | R |
| T-068 | `history.stock-rates` | src/renderer/components/history/StockRates.vue:60 | `title` | "Download the figures, the window, the first and last observation, the sampling gaps, the assumptions and every observation of the window as a CSV, with the rule and status of each figure" | No: hover only | T |
| T-069 | `history.stock-rates` | src/renderer/components/history/StockRates.vue:61 | `title` | "Copy the same facts as plain text" ("Copy text") | No: hover only | T |
| T-070 | `history.stock-rates` | src/renderer/components/history/StockRates.vue:283 | chart tooltip callbacks | title: the date; label: "{series}: {value} {unit}" or "Unknown" | No: hover only; the figures are in the observation table | T (stays a chart tooltip) |

Invisible surfaces (a surface a reader of the interface cannot find or name): T-019 (map right-click menu), T-020 (minimap), T-021 (System view right-click jump), T-029 (race row click), T-032 (SystemMap gestures) and T-039 (history view toggle, no accessible name). Surfaces with a hover-only explanation that nothing else on the screen gives: T-011, T-014, T-018, T-022, T-024, T-040, T-041, T-045, T-046, T-051, T-053, T-054, T-059, T-061, T-062.

## Strings wrong against the code

A sentence judged against the code path that produces it. X = wrong or unsupported: do not carry the sentence over as written. F = kept, but imprecise or incomplete: carry it over reworded as described. Each name is used in the panel tables above.

| Id | Panel | String | Verdict | Evidence and correction |
| --- | --- | --- | --- | --- |
| W-backup-colonies | `history.backup` | "A backup holds the campaign records, the history of every race, what each race knows of the others, the observed-event archive and the observation record of each branch that keeps one, and the annotations." | F | The list omits the colony series, which the envelope carries (src/renderer/utilities/history-backup.js:3-11, `colonies`). Add them to the list. |
| W-colony-installations | `history.colony-series` | "… including the colony's population, installations and stockpiles." | X | `FIGURES` has Population, fuel and maintenance supply stockpiles and eleven minerals only (src/renderer/utilities/colony-series.js:15-30); a colony's installations are not recorded. Correct to the figures it records. |
| W-colony-states | `history.colony-series` | "A colony that left the save or changed hands is shown as gone, one held by another race or on another body as not the colony that was chosen, and one that could not be read as not read." | F | The panel shows only "No", "since {date}", "since {date}, stopped {date}" and "; not in the open save" (src/renderer/components/history/ColonySeries.vue:171-183); the gone, other-race, not-the-colony and not-read states appear as "not recorded" rows in Stock rates (src/renderer/utilities/stock-rates.js `colonyObservations`). Move the detail to `history.stock-rates`. |
| W-ground-deposits | `survey-progress.ground` | "It can raise the body's mineral deposits; the potential is what the geological survey found." | F | A ground survey can raise a body's mineral accessibility, not the amount of its deposits (docs/DATABASE.md:89-90). The potential shown is the stored potential left. |
| W-history-caption | `/history` chrome | "The app records one each time Aurora saves while it's open, …" | F | "one" has no antecedent while no snapshot exists and "it's open" can mean Aurora or the app (src/renderer/pages/history.vue:12-16, 1044-1066). Name the snapshot and the app. |
| W-history-income | `history.wealth` | series label "Annual income" | F | The rule note says what the column counts (income or net) is inferred from the saves and not checked against the wealth ledger (src/renderer/utilities/history.js:50-57 rule `history.income`); the label states more than the note supports. |
| W-history-shipping | `history.fleet`, `/history` stat tiles | "Commercial" | F | The series counts the commercial ships of fleets that are not shipping-line fleets (`ShippingLineID = 0`, src/renderer/utilities/history.js:68-75 rule `history.ships`, 700) and so does not total the race's commercial tonnage. The label must say so. |
| W-intel-class-types | `intelligence.observed` (Classes view) | "an active sensor contact raises the observed size to the largest seen, which makes a class of 20 hull spaces or fewer Light Naval …; a thermal contact … gives the class a commercial or a military engine; a shield contact makes an Unknown class Military; a weapon recovered from a wreck makes an Unknown or Commercial class Military; … and a kill … moves a Light Naval class above 20 hull spaces to Military." | F | Six clauses of the Classes foot state class-type transitions that no code path in the page or the utilities computes and no maintainer reference lists (references/mechanics/intelligence.md names only that a salvaged wreck reveals the class size, recovered weapons and sensors, and that a reward obtains a class summary); they are game rules not computed here and unverified (Q-06). Keep as detail marked as such or drop. |
| W-intel-interrupt-log | `intelligence.selected` | "It only silences the player's event interrupt …: the event is still logged and shown in the event log, and nothing else about the contact changes." | F | The rule note says only "still logged" (src/renderer/utilities/intelligence.js:159-165); "shown in the event log" extends it. Drop the extension. |
| W-intel-pagehelp | `/intelligence` chrome | "… while Ships tracked is rebuilt from the first-seen and last-seen times of the ship contacts in the save." | F | The Fleet chart's own note rebuilds each ship from when it was "first seen and last hit or seen", not "last-seen" alone. |
| W-intel-roll | `intelligence.communication` | "The roll is a d100 plus the progress and the translation traits of both races, which the save does not hold, so the bands are those of the total." | F | The rule `intelligence.attemptOutcome` adds the average of the two races' translation traits, plus 20 for the same primary species, minus 50 against a special NPR (src/renderer/utilities/intelligence.js; references/mechanics/intelligence.md:87-90). The save holds the progress, not the traits. |
| W-intel-stall | `intelligence.communication` | "An attempt stalls while the other race's own record of the player's race holds no communication, unless prisoners have been processed, and always once that record holds communication as impossible." | X | The clause "unless prisoners have been processed" has no support in the code or in references/mechanics/intelligence.md:92 (a reciprocal None or Impossible stalls the attempt). The page does not read the other race's record, so the stall rule is a game rule that is not computed here (Q-03, Q-04). |
| W-intel-zero-rating | `intelligence.communication` | "… with a rating of 0 and fewer than 200 processed the attempt does not run." | F | Nothing on the page or in the maintainer reference states that a rating of 0 stops an attempt; the page lists a rating-0 row with a "glacial progress" band (src/renderer/utilities/intelligence.js:317-420, Q-04). |
| W-lagrange-click | `lagrange.map` | "Click a system to list its planets and moons below." | F | A click filters Planets and moons and Jump point infrastructure to that system, clears the search and scrolls (src/renderer/pages/lagrange.vue:590-600, 409-413, 575-577); the view toggle stays, so a system whose bodies are all stable lists nothing while To stabilise is chosen. "below" is positional. |
| W-lagrange-earlier | `lagrange.infrastructure` | "{n} earlier contact(s)" under Detected | F | No sentence says what "earlier" counts: contacts last updated before the game time now, kept as earlier ones (src/renderer/utilities/jump-infrastructure.js:40-47 rule `jumpInfrastructure.detected`; src/renderer/pages/lagrange.vue:569-570). |
| W-lagrange-fleet | `lagrange.bodies` | "In a fleet the quickest ship counts; ships don't add up." | F | The page times every body with the one quickest usable ship of the race and does not model fleets (src/renderer/utilities/lagrange.js:103-124 `bestStabilisation`); the sentence is the game rule (docs/DATABASE.md:240). |
| W-lagrange-generation | `lagrange.bodies` | "Systems are generated with a stable point at every super-jovian and every gas giant above 200 Earth masses." | F | The page lists the points the save holds and does not compute the rule; the rule has exceptions (150 on the Planet X path, "usually" for 150 to 200 masses; docs/DATABASE.md:239). |
| W-lagrange-qualify | `lagrange.bodies` | "Planets and moons of 0.25 Earth masses or more qualify." | F | A body of 0.25 Earth masses or more with no point yet can be stabilised; the Stable and All views also list a lighter body that already has a point (src/renderer/pages/lagrange.vue:739). |
| W-lagrange-ships-hidden | `lagrange.ships` | "Stabilisation ships, shown where the race has ships with a stabilisation module, …" | F | The panel is also absent when the ships read is withheld (an unconfirmed component 29 or bonus 5 lookup, or missing columns, src/renderer/pages/lagrange.vue:324-340, 746); only the Stabilisation ships tile note and the Planets and moons note then explain. |
| W-lagrange-states | `lagrange.bodies` | "A ship … takes 60 / √mass months (of 30 days) at the body, times 2 − its captain's Production bonus, and longer when under-crewed (class crew / crew aboard)." | F | Holds only for an undamaged module and a crew aboard; a damaged module, no crew and a bonus of 2 or more give no time (src/renderer/utilities/lagrange.js:65-101); the bonus term is not checked against a recorded stabilisation (Q-12). |
| W-lagrange-tile-bodies | `/lagrange` stat tiles | "Stable Lagrange points" | F | The tile counts bodies with a point, not points; whether a body can hold more than one is not settled by the code (Q-13). |
| W-map-brackets | `map.galaxy` | "Counts in brackets are systems on the map." | F | After a layer, mark or border entry a bracket counts systems; after "Stabilised at both ends" and "at one end" it counts links; after "Far" it is a number of jumps and after "Found first" or "Found last" a year (src/renderer/pages/map.vue:1629-1661, 1674, 1727, 1744-1750; wording of the legend note, Q-21). |
| W-map-marker-size | `map.galaxy` | "markers grow with the people living there" | F | The marker blends the colony count with the population, and a system whose colonies have no stored population is sized by the colony count alone (src/renderer/utilities/map-figures.js:312 `markerSize`). |
| W-map-pagehelp | `/map` chrome | PAGE_HELP lines 244, 247 and 248 | F | Line 244: Tag highlights systems that hold a tagged body, not bodies. Line 247 conflates Pin in place with Make a cluster. Line 248: the year slider shows only under the Discovery era layer and only when systems were found after the game began (src/renderer/pages/map.vue:1662-1678). |
| W-map-positions | `map.galaxy` | "Positions are the game's galactic map, in its units;" | F | The systems start where the game's galactic map has them; Arrange, Free layout and a drag move them until Save positions writes them or Revert puts them back (src/renderer/pages/map.vue:521, 2480-2490, 3283-3320; docs/DATABASE.md:247). |
| W-map-tag-bodies | `map.galaxy` | "A tag can be put on any body of a known system, surveyed or not …" | F | A tag can be put on a planet, moon, asteroid or comet of a known system (src/renderer/utilities/world-tags.js:5); the ruins and ancient constructs the map marks also need the body surveyed. |
| W-recovery-chip | `map.recovery` | "{n} in the save, {n} with a status" | F | "with a status" counts every kept status, including those on objects no longer in the save, so the second figure is not part of the first (src/renderer/components/map/RecoveryLedger.vue:228-234, Q-18). |
| W-recovery-empty | `map.recovery` | "No life pod or wreck matches the choices above in the systems the race knows." | F | The same text shows when the race knows no pods or wrecks at all; with no filter on, it still blames the choices (src/renderer/components/map/RecoveryLedger.vue:43, 241-243). |
| W-retention-antecedent | `history.retention` | "It cannot restore samples that were thinned, and a larger cap brings none back." | F | "It" has no antecedent after the event-cap sentence; the statement holds for both caps and the confirmation texts state it per cap (src/renderer/pages/history.vue:1309, 1349). |
| W-retention-record | `history.retention` | "The record covers the colony series, the game log's event archive and the observation record kept beside it." | F | The panel reports the size of all three, but the profile caps only the snapshot and colony series; the event archive has its own cap and the observation record keeps a fixed number of captures (src/renderer/pages/history.vue:266-268, 1139-1299; src/renderer/utilities/observations.js:28). |
| W-stock-horizon | `history.stock-rates` | "A depletion estimate is shown only for a steady decline over at least {n} observations, …" | F | A decline estimated to end more than 1,000 game years ahead has no date and reads "declining too slowly" (src/renderer/utilities/stock-rates.js:21-29, 66-84). The sentence omits it. |
| W-stock-identifier | `history.stock-rates` | "Every export names the campaign, the branch, the game, the race and its ID and, for a colony, its PopulationID." | F | `PopulationID` is a column name, not reader copy (src/renderer/utilities/stock-rates.js:304 `sourceText`); reword to the colony's id. |
| W-survey-banned | `survey-progress.systems` | "and a body takes its radius / 10 for a geological survey (radius / 100 for a gas giant or superjovian), at least 1." | F | Banned bodies are not counted (src/renderer/pages/survey-progress.vue:1198, 1208; src/renderer/utilities/survey.js:57-75). Add that. |
| W-survey-chip | `survey-progress.fleets`, `survey-progress.formations` | chip "Rates follow the game's rules" / "Rates are estimates" | F | The chip says whether the save carries the formula columns, not that the figure was checked; every gravitational rate is an estimate (src/renderer/pages/survey-progress.vue:1349-1357; src/renderer/utilities/survey.js:179-181, 217). |
| W-survey-click | `survey-progress.map` | "click a system for its details below." | F | A click picks the system, clears the Systems search, sorts by points left, opens its row and scrolls; a fully surveyed system stays listed even while Show fully surveyed is off (src/renderer/pages/survey-progress.vue:567-571, 1084-1122). "below" is positional. |
| W-survey-crew-share | `survey-progress.fleets` | "Points a day are the undamaged sensors' rating × 24 h × the officer factor × the crew morale × the share of crew aboard, added over the fleet's ships (embarked ones too), …" | F | For a short-crewed ship the share counts twice and the order of the ships changes the total, so the mark gives a range then (src/renderer/utilities/survey.js:121-128, 175, 207-214). |
| W-survey-deploy-construct | `survey-progress.deployments` | "A formation is busy when stationed at a colony on a body with work for its role." | F | An inactive ancient construct also counts as work for a xenoarchaeology formation, although constructs are not listed as targets (src/renderer/pages/survey-progress.vue:634 `constructBodies`). |
| W-survey-deploy-state | `survey-progress.deployments` | "An embarked formation does no survey work, and one whose place is not stored has no state." | F | A formation whose place is not stored shows "Location not resolved" (src/renderer/utilities/specialist-deployments.js `STATE_CHOICES`). |
| W-survey-no-work | `survey-progress.systems`, `.map` | "Done" and the tile "Systems fully surveyed" | F | A system with no gravitational locations and no bodies reads 100% and "Done", the same as one whose work is finished (src/renderer/pages/survey-progress.vue:543, 1198). |
| W-survey-positions | `survey-progress.map`, `lagrange.map` | "Positions as on the game's galactic map." | F | A system the game left at its centre is drawn beside a linked system and one with no stored position is left out (src/renderer/components/exploration/SystemMap.vue:67-83; docs/DATABASE.md:248). |
| W-survey-primary-mass | `survey-progress.systems`, `.expanded row` | "each gravitational location takes the system's points per location (more around a heavier primary)" and the expanded row's "(the primary's mass sets the points)" | X | The points per location is `FCT_System.JumpPointSurveyPoints` (src/renderer/pages/survey-progress.vue:543, 1198), and no mass is read; the exports confirm the column varies by system (400, 183 and 362 in the sample) but not why (Q-02). |
| W-survey-tile-found | `/survey-progress` stat tiles | "Every jump point can be found" | F | A statement about the whole galaxy while the page counts known systems only (src/renderer/pages/survey-progress.vue:846-883). |

Of the 42 rows, 3 names are X (W-colony-installations, W-intel-stall, W-survey-primary-mass; four strings, because the survey claim is stated in the Systems foot and again in the expanded row) and 39 are F. W-intel-class-types covers six clauses of the Classes foot that no code path computes and no reference states; W-survey-positions is stated on two routes and counted once.

## Proposed topics and anchors

36 panels. A conditional panel is rendered only under the stated condition; its card needs a `state` selector or must be absent when the panel is. Ids are plain strings; one `v-guide-anchor` site per id; the sub-anchors listed for `map.galaxy` are candidates (pending design).

| Panel | Id | Conditional | `state` selector cases | Sub-anchors |
| --- | --- | --- | --- | --- |
| Galaxy map card | `map.galaxy` | no | empty (no known systems), per-layer unknown states | candidates `map.legend`, `map.tracker`, `map.side`, `map.layout`, `map.layers` (pending design) |
| System view | `map.system-view` | opened from the card | loading and error not inspected (Q-09) | none |
| Recovery ledger | `map.recovery` | opened from the card | unavailable, waiting | none |
| Known races | `intelligence.races` | no | no history for the race, no race met | none |
| Selected race | `intelligence.selected` | a selected race | none | none |
| Communication attempt | `intelligence.communication` | a selected race with an open attempt (shown unless communication is already established) | none today; attempting versus not attempting if the card must name the difference | none |
| Diplomacy chart | `intelligence.diplomacy` | a selected race | none | none |
| Fleet chart | `intelligence.fleet` | a selected race | none | none |
| Intelligence chart | `intelligence.intel` | a selected race | none | none |
| Observed | `intelligence.observed` | a selected race | the five views (pending design) | per-view sections pending design |
| Survey map | `survey-progress.map` | no | unplaced system (Q-15) | none |
| Systems | `survey-progress.systems` | no | rates unavailable | none |
| Survey fleets | `survey-progress.fleets` | no | formula-version chip | none |
| Ground surveys | `survey-progress.ground` | a body with ground survey potential left | none | none |
| Specialist deployments | `survey-progress.deployments` | the save holds the formation model | ruins unread | none |
| Survey targets | `survey-progress.targets` | shown with Specialist deployments | ruins unread | none |
| Ground formations | `survey-progress.formations` | the page has read the formations (a notice stands in the body when the save lacks columns) | unsupported save, observation unavailable | candidates `survey-progress.observe` (design-open) |
| Lagrange map | `lagrange.map` | no | none | none |
| Planets and moons | `lagrange.bodies` | no | times withheld | none |
| Stabilisation ships | `lagrange.ships` | the race has a ship with a stabilisation module the page may read; absent when the ships read is withheld | withheld (the panel is absent; the tile note and the Planets and moons note explain) | none |
| Jump point infrastructure | `lagrange.infrastructure` | the race has charted jump points in known systems | unknown column | none |
| Campaign | `history.campaign` | the save is settled to a campaign | pending candidates, unattached pool | none |
| Rivals | `history.rivals` | charts view, the setting `spyNPR` on and two or more races with snapshots | none | none |
| Population | `history.population` | charts view, a race with a snapshot | none | none |
| Wealth | `history.wealth` | charts view, a race with a snapshot | none | none |
| Fleet tonnage | `history.fleet` | charts view, a race with a snapshot | none | none |
| Research and exploration | `history.research` | charts view, a race with a snapshot | none | none |
| Mineral stockpiles | `history.minerals` | charts view, a race with a snapshot | none | none |
| Installations | `history.installations` | charts view, a race with a snapshot | none | none |
| Fuel and maintenance supplies | `history.logistics` | charts view, a race with a snapshot | none | none |
| History table | `history.table` | table view, a race with a snapshot | none | none |
| Milestones | `history.milestones` | a recorded race | unavailable cases | none |
| Stock rates | `history.stock-rates` | a recorded race | four unavailable cases | none |
| Colony series | `history.colony-series` | a recorded race | unavailable cases | none |
| Retention | `history.retention` | a recorded race | unavailable, player-race only | none |
| Backup | `history.backup` | a recorded race | unfinished restore, read-only | none |

The Clear dialog and Save positions are confirmations, not panels. Page chrome carries no topic id (pending design).

## Open questions the code could not settle

Type C: the code, the registered rule notes and the references could not settle it. Type D: a design decision for the owner.

| Id | Type | Question | What the code shows | Panels |
| --- | --- | --- | --- | --- |
| Q-01 | D | What becomes of `PAGE_HELP` and the glossary `terms` of `src/renderer/utilities/glossary.js` once guidance is panel-scoped? | The three routes with page-level help keep their entries; the crosswalk tables list each line with a destination panel | all routes |
| Q-02 | C | Does the points per gravitational location depend on the primary's mass? | `FCT_System.JumpPointSurveyPoints` is read as is (src/renderer/pages/survey-progress.vue:1198); in the export sample it is 400, 183 and 362 for three systems; the repository states no rule for it | `survey-progress.systems` |
| Q-03 | C | Does processing prisoners stop a stall, or does it change an interrogation? | references/mechanics/intelligence.md:161 and the rule note differ; the page reads neither | `intelligence.communication` |
| Q-04 | C | Does a rating of 0 stop an attempt, and what is the stall rule? | the code gives a rating-0 row and band; the other race's record is not read | `intelligence.communication` |
| Q-05 | C | What does the Communications bonus do? | the page shows a figure without a rule note stating its effect | `intelligence.communication` |
| Q-06 | C | Which class-type transitions are possible? | the clauses in the Communication foot have no code or reference | `intelligence.communication` |
| Q-07 | D | `src/renderer/utilities/guide/legacy-debt/` and `guide/` are absent at the base. Which shard does stage 2 drain? | the debt table here is carried from `dispatch/D.md` | all |
| Q-08 | D | Which undocumented gestures does the guide name? | map right-click menu, minimap press, System view right-click jump, SystemMap wheel, Shift and drag appear in no text | `map.galaxy`, `map.system-view`, `survey-progress.map`, `lagrange.map` |
| Q-09 | C | What do SystemView's loading and error states show? | not inspected | `map.system-view` |
| Q-10 | C | Is a native `title` reachable by keyboard in the Electron build, and is the stale-value `span` focusable? | the `span` carries no `tabindex` (src/renderer/pages/intelligence.vue:202-207); the browser behaviour is not read here | all |
| Q-11 | D | Hierarchy lives only in the map tracker but governs charts elsewhere. Which panel owns its explanation? | `mapHierarchy` is shared with ChartCanvas, finances.vue and mineral-outlook.vue | `map.galaxy` |
| Q-12 | C | Do the Lagrange multiplier documents and the rule note agree? | the rule is `estimated` and not checked against a recorded stabilisation | `lagrange.bodies` |
| Q-13 | C | Can one body hold several Lagrange points? | the export sample has 1 point per body (3 rows); the query counts bodies with a point | `lagrange.map`, `lagrange.bodies` |
| Q-14 | C | What does the "Fixed relationship" chip mean? | a chip with no explanatory text | `intelligence.selected` |
| Q-15 | D | What wording for the empty states, and should systems with no stored position be reported? | SystemMap drops them silently; Survey fleets, Systems and Ground surveys tables have no `no-data-text` | `survey-progress.map`, `.systems`, `.fleets` |
| Q-16 | C | Does the commander multiplier apply to a specialist formation's rate? | not applied in `specialistRows`; unconfirmed against the game | `survey-progress.deployments` |
| Q-17 | D | The Ground formations Where, Role and Against template columns have no explanation. Where should it live? | the columns read the location text, the derived role and a gap summary | `survey-progress.formations` |
| Q-18 | D | How should the RecoveryLedger chip count? | "with a status" counts every kept status, including those on objects no longer in the save | `map.recovery` |
| Q-19 | D | The Lagrange "Time" column is a factor (× n.nn), not a time. Rename? | src/renderer/pages/lagrange.vue:194 | `lagrange.ships` |
| Q-20 | D | The history view toggle has no accessible name. Which names? | two icon-only buttons (src/renderer/pages/history.vue:21-24) | `/history` chrome |
| Q-21 | D | What is the wording of the map's bracket legend, given the four kinds of bracket? | W-map-brackets | `map.galaxy` |
| Q-22 | D | `dispatch/D.md` names seven routes (including `/minerals`, slice B, and `/routes`, slice C) and the stage brief five. Is the narrower list the contract? | `SystemMap` serves all four of its pages | all |

## Shared components and ownership

| Component | Owner | Used by in slice D |
| --- | --- | --- |
| `src/renderer/components/exploration/SystemMap.vue` | slice D (inventoried once, T-030 to T-032) | `/survey-progress`, `/lagrange`; also `/minerals` (slice B) and `/routes` (slice C) |
| `StatTiles`, `ProvenanceMark`, `WorldTags`, `ChartCanvas`, `SeriesKey`, `PageLink`, `LoadState` | slice I | all five routes |
| role chips and `remoteRoles` (`src/renderer/utilities/remote-formations.js`) | slice D | `survey-progress.formations`, the `/map` tracker (SH-08) |
| `mapHierarchy` (`src/renderer/utilities/map-hierarchy.js`) | slice D | `map.galaxy`; also ChartCanvas, `finances.vue`, `mineral-outlook.vue` |

## Verification record

Read-only. No build, lint, test or app run. Consulted: the five route pages, their components, the utilities they import, the registered rule notes, `docs/DATABASE.md`, `references/mechanics/intelligence.md`, `dispatch/D.md`, `seed/D.md`, `briefs/slices.md`, the frozen copy rule and anchor ids. The CSV exports in `.github/exports/` were used for column existence and sample values only (`FCT_System.JumpPointSurveyPoints`; `FCT_LagrangePoint`).

Check scripts that anchor on footer text, panel titles or class names and must be retargeted in stage 2: `check-jump-infrastructure`, `check-intelligence-classes`, `check-alien-race-options`, `check-history-retention`, `check-history-export`, `check-history-clear`, `check-history-restore`, `check-history-backup`, `check-history-milestones`, `check-stock-rates`, `check-mineral-compare`, `check-recovery-ledger`, `check-recovery-reads`, `check-lagrange-times`, `check-map-hierarchy`, `check-map-wheel`. `check-contrast` and `check-world-tags` belong to slice I and the integration owner.
