# Slice A, stage 1: guide coverage checklist

> **Status**: Drained in `AE-GUIDE-05` (`src/renderer/utilities/guide/legacy-debt/A.json` = `[]`). Every Slice A route and shared component now uses `<section-guide>` modules, `<help-tooltip>`/`<help-marker>`, and short in-panel notices.

Routes: `/production`, `/warnings`, `/log`, `/technologies`, `/designed-tech`, `/commanders`. Base `94e45b0` of `feature/contextual-guide`. Stage 1 is inventory only: no `src/` edit, no commit.

This file is the section `references/guide-coverage/A.md` of the coverage index. It is panel-scoped: every explanation is assigned to the panel that renders it, no page overview topic or page-wide tour step is proposed, and wherever a home depends on the final design the destination is written `pending design`. Panel-scoped ids still follow the frozen page-key rule (`<pageKey>.<area>`); whether that survives the section model is question PC-0.

## 0. Method and legend

- Paths: `P:` = `src/renderer/pages/`, `C:` = `src/renderer/components/`, `U:` = `src/renderer/utilities/` (a `U:` file reached under a subfolder is written with its folder). `docs/` and `.github/exports/` are untracked in the worktree and were read from `P:/Projects/aurora-electrons/` read-only.
- Verification: every claim was checked against the implementation (formula, query or rule note), not against the footer. "Verified" in an evidence cell means a code path was read. Nothing was run: no build, lint, test or smoke in this stage; runtime behaviour is marked as unexercised where it matters (Q-01).
- Disposition codes (per sentence or string): **B** card body (purpose or instruction); **D** card detail (derivation or provenance); **V** stays visible in the panel, wording exact or generated (limitation, unknown-never-0, cap, hypothetical or estimate label, data-quality or unsupported-state notice, empty state); **W** delete, wrong against the code, replacement in the evidence cell; **P** pending design. A trailing `*` means the disposition holds with corrected wording; the correction is in the evidence cell. Mixed paragraphs are split sentence by sentence.
- B and D name the panel's own card as the briefed destination vocabulary. The shape of that card, and whether a card, a popover or another surface carries it, is for the design review; no sentence found needs page context to make sense, and where a panel leans on page controls it is a question (PC-0 to PC-9), not a decision.
- Copy that survives is written to the frozen rule: plain literals, impersonal voice, no internal identifiers, no figure interpolated into a card (generated numbers stay visible outside cards).
- The bottom text blocks were split into sentences by a script and then corrected by hand where a block merges several `div`s; counts below are of those sentences.
- `legacy-debt/A.json` and `references/guide-coverage.md` were not touched (the shard directory does not exist at this base).

## 1. Counts

| item | count |
|---|---|
| panels (cards and expansion panels) | 36: production 6, warnings 7, log 5, technologies 11 (search matches 1, Fields expansion panels 5, Lines 1, Path 4), designed-tech 3, commanders 4 (the first has 4 views) |
| bottom text blocks (real `.panel-foot` in slice A files) | 22 (the dispatch map says 25; it counts FleetStations, ColonistFloor and MissionBriefPanel, which no slice A route imports); one of the 22 (designed-tech table) is dynamic |
| bottom text sentences, static blocks | 165 |
| bottom text sentences, dynamic (designed-tech `RULE_NOTE` 9, category notes 63 distinct across 22 texts) | 72 |
| other explanatory and generated operational strings tabulated | 214 (includes 44 warnings rule lines and 25 snooze material texts) |
| tooltip surfaces of the slice's own (`v-tooltip`, `title`) | 40: 3 `v-tooltip`, 37 native `title` |
| of those, unique information only on hover | **25** (partly duplicated: 3; duplicate of visible or aria text: 12) |
| hint-bearing column slots (designed-tech) | 196 over 30 category sets, 53 distinct strings, plus 21 columns with per-cell `title` and 7 hit-chance hints (appendix A) |
| shared-component surfaces | 112 provenance marks, 19 page links, tile titles, 2 chart canvas tooltips (section 4) |
| strings judged wrong against the code | **5** |
| strings corrected in place (imprecise or incomplete) | 34 |
| findings recorded on the way (F-1 to F-9): code or rule-note defects and unstated limits | 9 |
| questions the code could not settle | 15 (plus 10 page-context questions, PC-0 to PC-9) |

The five strings judged wrong: production bottom text sentence 9 (an uncovered production type), Completions sentence 4 (Short of minerals timing), Component calculator sentence 9 (built with the hull), Procurement manifest sentence 13 (CSV records), Event archive sentence 4 (keeps every row).

Workspace: `C:\Users\prunk\.omp\profiles\goal-council\state\worktrees\t7deb3ee68\m`; the only file added is this one. Scratch scripts live outside the repository.

## 2. Explanations shared by several panels

A panel-scoped model has to solve these. They are listed rather than assumed away; nothing here is decided.

| id | explanation | panels that share it | note |
|---|---|---|---|
| S-01 | Meaning of a dash and its provenance mark: "unknown, never 0" for any figure the save leaves out | Every panel that prints a figure (all 36). Named uses: production Work in progress (Finishes, Rate), Idle capacity, Completions, Component calculator, Procurement manifest; technologies Fields, Lines, Path; designed-tech table, Compare and Missile hit chance; commanders all four; log Archive and Diagnostic | Mark and dash are shared components (S0, I). A panel-scoped guide cannot own this once; it either repeats it per panel or relies on the mark itself. pending design |
| S-02 | What a paused job does to capacity share | Work in progress (Options caption `P:production.vue:42`, bottom text 8), Idle capacity (bottom text 4), Completions (bottom text 3), Component calculator (counts paused as holding share), Procurement manifest (bottom text 10) | The panels disagree: Idle capacity counts an industrial paused share as idle, the calculator counts it as held. Needs one statement or a stated difference. pending design |
| S-03 | Assumed arrivals feed the forecast | Assumed arrivals, Work in progress (dates), Completions, Component calculator (`P:production.vue:217`) | A panel mounted without Assumed arrivals loses the control that explains the dates. Question PC-2. |
| S-04 | Components that no project builds ("built with the hull") | Component calculator (bottom text 9, "To build" dash title), Procurement manifest (bottom text 6, `ROUTE_TEXT`) | The two panels word it differently; open question Q-07. |
| S-05 | A stock row without an amount is unknown | Component calculator (bottom text 4), Procurement manifest (bottom text 8, "(N known)"), Work in progress ("Stock not known") | Same notion, three wordings. |
| S-06 | The Use Components box | Work in progress (bottom text 5), Procurement manifest (bottom text 12) | Same game concept. |
| S-07 | Colony focus ("Show only this colony") | Work in progress and Idle capacity share one `focusId` (`P:production.vue:57`, `:181`) | Page-level state shared by two panels (PC-3). |
| S-08 | Check head controls and severity icon of a warnings group panel (Show only, Mute, Snooze, "N new", rule line) | All seven group panels (one template, `P:warnings.vue:43-106`) | One explanation, seven panels; the strongest case for a shared item that panels reference. |
| S-09 | Options that change one group (Idle fleets, Maintenance supplies, Excluded ship classes) | Options menu (page-level) affecting Fleets and Ships panels only | PC-4. |
| S-10 | Event markers: (I), "Hidden in the game", "New", Pin | Events panel and its detail dialog (not a panel); Diagnostic panel (own chips "Hidden in the game's Events window", "Not in this save's event table"); Pinned panel (pins mark states) | Same concept, two wordings of "hidden". |
| S-11 | Observed versus unknown time, archive versus open save | Archive, Diagnostic, Events when the list source is the archive, Pinned (states compared with the open save) | Whether the Timeline chart also follows the archive source was not verified (Q-10). |
| S-12 | Toolbar filters (Keywords, System or colony, Event types, Presets, Options) | Timeline and Events (both follow them) | PC-5. |
| S-13 | Research status vocabulary and the slim "free with its prerequisite" marker | Fields (panel titles), Lines (legend, pips), Path (legend, status chip, graph colours), Lines caption and Fields "free with its prerequisite" | The Lines and Path legends are the same five statuses written twice (`C:research/LinesView.vue:5`, `PathView.vue:40`); Fields panels use a different set of names. |
| S-14 | Column semantics: per hull space, per build point, better side, unit conversions, ATG, ECCM, speed | Components table (header hints), Compare (row titles, compare-only hints), Missile hit chance (ATG, ECCM, speed hints); the table shows ATG as "+N%", the hit chance panel as the multiplier | Three panels explain the same columns with different surfaces; the central case for a panel-scoped model to solve. pending design |
| S-15 | Suggestion rules: unassigned only, cannot-be-rated block, alternatives-not-allocation, rank rule, "other ranks" | Commanders views Governor improvements, Specialist ships, Light naval ships, Research | Two bottom texts repeat sentences verbatim (Specialist 5 and Light 4; 8 and 7; 10 and 8; 12 and 9). |
| S-16 | The 20 hull space limit and the survey or light naval share | Commanders views Specialist ships and Light naval ships | Same constant (`LIGHT_NAVAL_SIZE`, `U:commanders.js:50`). |
| S-17 | Age definition, rank names, bonus chips, story-character icon, traits | Commanders Roster and Former commanders (Age header marks `commanders.age`; story-character titles differ: "Story character: never retires" versus "Story character") | Two wordings for one icon. |
| S-18 | Work-in-progress notice | Component calculator, Command structure (`WipNotice`, shared) | Stays visible. |

## 3. Panels

Each page below is introduced only by the page-level elements its panels lean on; those are questions, not guidance.
## 3.1 `/production`

Page-level elements the panels lean on (question PC-1, PC-2, PC-3 in section 6): the `load-state` (`P:production.vue:4`), the type chips under "Show", the "Rows" toggle (Jobs, By colony), the Options menu (Queued jobs, Paused jobs; `P:production.vue:26-46`), the stat tiles (`P:production.vue:51`), and the colony focus chip shared by two panels.

### 3.1.1 Panel "Work in progress" (`P:production.vue:53`)

| aspect | content |
|---|---|
| proposed topic / anchor | `production.jobs`; one `v-guide-anchor` on the panel head (`P:production.vue:54`). Id form is the frozen page-key prefix; the panel identity it will carry under the AE-163 section model is pending design (question PC-0). |
| intended use | Spot stalled work and shortages across construction, ordnance, light naval, ground training, research and terraforming jobs (`data-summary`, `P:production.vue:53`). |
| real controls | Search ("Job or colony"), the type chips under "Show", "Rows" toggle (Jobs, By colony), group expand and collapse buttons, "Show only this colony" icon button, the focus chip close ("Show every colony"), Options: "Queued jobs", "Paused jobs". |
| inputs and sources | FCT_IndustrialProjects, FCT_ResearchProject, FCT_ResearchQueue, FCT_PausedResearch, FCT_GroundUnitTraining, FCT_ShipyardTask, FCT_Population, FCT_PopulationInstallations, FCT_TechSystem, FCT_ClassComponent and others (queries `P:production.vue:1117-1200`); arrivals entered on the page; forecast from `U:production.js`, `U:industry-cycle.js`, `U:../mixins/queue-forecast.js`. |
| data states | populated; empty: "Nothing is being built, researched, trained or terraformed." (`P:production.vue:61`); filtered-empty: "No jobs match the filters." (same attribute); insufficient: per row cautions "Forecast by the older per-project check because ..." (`P:production.vue:1019-1023`), "Stock not known" (`:97`); unavailable: dash with provenance mark (Finishes, Rate); loading and error: page `load-state` (`P:production.vue:4`), no panel-local state. |
| page context needed | Type chips, Rows toggle, Options and Search are page-level controls that also drive Completions (PC-2); the focus chip is shared with Idle capacity (PC-3). Recorded as questions, not decided. |
| shared explanations | S-01 dash and mark; S-02 paused; S-03 arrivals; S-06 Use Components; S-07 colony focus. |
| tooltip surfaces | T-prod-1 (terraforming breakdown, hover-only), T-prod-2 (Show only this colony), T-prod-4 (tile titles), T-prod-5 (18 provenance mark sites on the page), T-prod-6 (page links). Details in section 4. |


**Bottom text** (`P:production.vue:125-128`, 18 sentences). Terraforming paragraph is sentences 12 to 18.


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/production.vue:126` | "Use it to spot stalled work and shortages." | B | card body `production.jobs` | Purpose. The statuses it names are the row `status` ids rendered at P:production.vue:91-98. |
| 2 | `pages/production.vue:126` | "An industrial project builds cycle by cycle at its share of the colony's construction, ordnance or light naval capacity, from one stock of minerals and fuel shared by every project at that colony, so a project builds only as far as what is left goes." | D | card detail `production.jobs` | Verified: capacity category per kind U:industry-cycle.js:324-326; one shared stock per colony U:production.js cycle forecast, U:../mixins/queue-forecast.js. |
| 3 | `pages/production.vue:126` | "Each mineral-limited request is floored to four decimals before the separate fuel and conversion limits." | D | card detail `production.jobs` | Verified: the mineral request is cut with Math.floor to 4 decimals before the fuel and conversion limits (U:production.js). |
| 4 | `pages/production.vue:126` | "An Engineering, Ordnance or Ground Unit Project develops a component, missile or ground unit class the race designed, for twice its stored development cost, and draws on construction capacity (ordnance capacity for an Ordnance Project); the line under the job gives the item, its cost and its minerals." | D* | card detail `production.jobs`, corrected wording | True in general, but "twice" is printed only when the stored cost equals twice the item cost within 1e-6; otherwise the line says "against" (U:development-projects.js:56-67 developmentTerms). Card: "normally twice the item's development cost; the line under the job states the stored cost". Capacity routing (ordnance for an Ordnance Project) verified in U:production.js production-type routing. |
| 5 | `pages/production.vue:126` | "A Light Naval or Space Station project takes the components in the colony's stock when it is made, a whole batch of each; the lines under it give what they credited a unit against the class's cost, the minerals they took off, what that saves at the project's rate and what the credit says of the Use Components box, which an industrial project does not store, while a construction, refit or automatic refit task shows its box as stored." | D | card detail `production.jobs` | Verified: credit lines and the Use Components remark come from boxLines (production types 0, 2, 4) rendered at P:production.vue:74. Long mixed sentence: split into what the lines state and what the Use Components box means. |
| 6 | `pages/production.vue:126` | "A project the stock cannot finish has no date until arrivals are entered." | D* | card detail `production.jobs`, corrected wording | Holds only while the arrival does not cover the shortfall. Corrected: "no date until assumed arrivals cover what is short". The row status note (P:production.vue:91, covers mark) already states the no-date case and stays visible. **Shared with:** Assumed arrivals, Completions, Component calculator (arrivals feed all three) (S-03). |
| 7 | `pages/production.vue:126` | "Where the order the game serves the colony's projects in would change the outcome, the date is the earliest of the orders tried, with the latest beside it." | D | card detail `production.jobs` | Verified: the range is printed under Finishes (rangeText, P:production.vue:119) and is built from up to MAX_EXHAUSTIVE (5) orders tried (U:production.js). Estimate label: the row range itself stays visible. |
| 8 | `pages/production.vue:126` | "A queued project starts in the cycle after a project of the same kind at that colony finishes, in queue order, if the share left is enough for it, and paused jobs keep their share and build nothing." | D* | card detail `production.jobs`, corrected wording | "Same kind" means same capacity category (construction, ordnance, light naval), U:industry-cycle.js:324-326. "Paused jobs keep their share" is true of industrial shares only; labs and slipways are kept by their own queries (P:production.vue:1129) and the Options caption (P:production.vue:42) says "labs, slipway or share". **Shared with:** Options caption "They keep their labs, slipway or share of capacity" (P:production.vue:42), Idle capacity sentence 4, Completions sentence 3, Component calculator ("paused ones included"), Procurement manifest sentence 10 (S-02). |
| 9 | `pages/production.vue:126` | "A colony with an input not known, or a production type the forecast does not cover, keeps the older check of each project against the whole stock." | W | delete (wrong); replacement in evidence | WRONG. categoryOf maps every numeric production type to construction, ordnance or light naval (U:production.js:426), so there is no type "the forecast does not cover". The real gaps are a project with no stored production type, a spied NPR colony, a missing or non-positive construction period, a quantity overflow and a failed run (forecastGaps U:production.js:791-840, :931; P:production.vue:517-531). They print per row as a caution (P:production.vue:1019-1023), which stays visible. Card replacement: "A colony the cycle forecast cannot run keeps the older per-project check; the line under the project says why." |
| 10 | `pages/production.vue:126` | "~ marks estimates." | V* | stays visible (this panel), corrected wording | Estimate legend, stays visible. Imprecise: approx is set only for a range or start range from order uncertainty, for every terraforming row and for a continual capacity upgrade (TaskType 8) (U:production.js, P:production.vue:119 renders the tilde). Every figure on the page is "estimated" under its registered rule, so "~ marks estimates" over-claims the contrast. Wording: "~ marks a figure carried from a range of orders, a terraforming forecast or a continual upgrade." **Shared with:** Work in progress only; the Finishes column of the same table; Completions has no tilde (S-01 for the dash). |
| 11 | `pages/production.vue:126` | "A dash in Finishes means the job has no date, because it is paused, has nothing to work with, never starts or never finishes, or because an input is not known; its mark says which." | V | stays visible (this panel) | Unknown-versus-never-0 notice; each dash carries a provenance mark (P:production.vue:111-114). Stays visible, wording exact. **Shared with:** Every table that prints a dash with a mark: Idle capacity (sentence 7), Component calculator, Procurement manifest (S-01). |
| 12 | `pages/production.vue:127` | "Terraforming has no completion while body gravity stays below 0.1 g; unknown gravity leaves the finish unknown." | V | stays visible (this panel) | Limitation: terraforming has no completion under 0.1 g; verified U:production.js:1137-1370 (gravity floor 0.1). Stays visible beside the Rate cell or its mark. |
| 13 | `pages/production.vue:127` | "Eligible jobs finish at the end of an assumed minimum construction increment: addition must pass a positive target, while a target of 0 means unlimited addition and has no finish date." | D* | card detail `production.jobs`, corrected wording | Verified: assumed minimum construction increment, target 0 means unlimited, U:production.js terraforming section. Incomplete: addition only; removal stop conditions are omitted (rule note production.terraformFinish). |
| 14 | `pages/production.vue:127` | "Ordinary gas pressure is updated each increment, with no date if it does not finish within 100,000 increments." | V | stays visible (this panel) | Cap: 100,000 increments, verified in U:production.js (ordinary gas loop limit). A cap that governs a missing date stays visible. |
| 15 | `pages/production.vue:127` | "Gravity and the rate are held." | D | card detail `production.jobs` | Verified: gravity and rate held, U:production.js terraforming section. |
| 16 | `pages/production.vue:127` | "Water vapour is forecast with condensation only at or below 369 K, followed by evaporation and terraforming." | D | card detail `production.jobs` | Verified: condensation only at or below 369 K, U:production.js. |
| 17 | `pages/production.vue:127` | "Temperature, water phase, albedo and gas freezing are recalculated each water increment; orbital distance, dust and other gas amounts are held at their present values." | D | card detail `production.jobs` | Verified: water-increment recalculation set (temperature, water phase, albedo, gas freezing) and held set (orbital distance, dust, other gas), U:production.js. |
| 18 | `pages/production.vue:127` | "A water job not finishing within 200 years has no date under those assumptions." | V | stays visible (this panel) | Cap: 200 years for a water job, verified in U:production.js. Stays visible. |


**Other explanatory strings in this panel**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/production.vue:34` | "Industrial projects and research waiting for the job ahead of them." | V | stays visible (this panel) | Options caption for "Queued jobs"; labels a control. Stays with the control (page-level Options, PC-2). Verified: showQueued gates queued rows (`U:production.js` queue statuses). |
| `pages/production.vue:42` | "They keep their labs, slipway or share of capacity but make no progress." | V | stays visible (this panel) | Options caption for "Paused jobs". Verified for labs (all FCT_ResearchProject.Facilities) and slipways (`P:production.vue:1129`); industrial shares by the forecast. Stays with the control. |
| `pages/production.vue:61` | "No jobs match the filters. / Nothing is being built, researched, trained or terraformed." | V | stays visible (this panel) | Empty states (filtered-empty versus empty) via `no-data-text`; a candidate state card selector only if the card shows alternate copy; today they stay visible. |
| `pages/production.vue:66` | "{{ groupSummary(items) }}" | V | stays visible (this panel) | Generated group header summary (counts per colony). Visible data. |
| `pages/production.vue:73` | "{{ item.terms }} (development line, e.g. 'Develops X (Engineering Project): N BP, twice its development cost of N BP')" | V | stays visible (this panel) | Generated by `developmentTerms` (`U:development-projects.js:60-73`); states stored cost and minerals; visible data, not a footnote. |
| `pages/production.vue:74` | "{{ line }} (use-components credit lines)" | V | stays visible (this panel) | Generated by `boxLines`; the credited units, minerals and saving. Visible data. |
| `pages/production.vue:75` | "{{ item.note }}" | V | stays visible (this panel) | Generated row note in the warning colour. Visible caution. |
| `pages/production.vue:91` | "{{ item.status.note }}" | V | stays visible (this panel) | Generated status note (stalled, short of minerals, paused, queued); carries the covers provenance mark for short rows. Stays visible; makes sentence 6 of the bottom text redundant. |
| `pages/production.vue:97` | "Stock not known" | V | stays visible (this panel) | Unknown-never-0 for stock; stays visible. |
| `pages/production.vue:98` | "{{ text }} (item.cautions)" | V | stays visible (this panel) | Generated cautions, including "Forecast by the older per-project check because {gaps}" (`P:production.vue:1019-1023`) and "The stock of ... runs short from ...; the date counts the arrivals entered" (`:1036`). These replace the wrong bottom-text sentence 9. Stay visible. |
| `pages/production.vue:110` | "{{ item.rateNote }}" | V | stays visible (this panel) | Generated Rate caption. Visible data. |
| `pages/production.vue:119-120` | "{{ rangeText(item.range) }} / {{ dateIn(item.days) }}" | V | stays visible (this panel) | Estimate range under Finishes. Stays visible. |


### 3.1.2 Panel "Assumed arrivals" (`P:production.vue:131`)

| aspect | content |
|---|---|
| proposed topic / anchor | `production.arrivals`; anchor on the panel head (`P:production.vue:133`). |
| intended use | Enter assumed stock arrivals at a colony on given days to test which projects the stock releases (`data-summary`, `P:production.vue:131`). |
| real controls | "Colony", "Stock", "Days from now", "Tonnes" or "Litres" (by Stock), "Source" (placeholder "Freighter or colony"), "Add arrival", "Remove all", "Remove arrival" icon button. |
| inputs and sources | No save read: arrivals are page data only (`P:production.vue:366`), cleared on race change (`:916-919`). Colony list from the page's colony read. |
| data states | populated; empty: no table until the first arrival; invalid entry: `arrivalHint` error line (`P:production.vue:144`); loading and error: page `load-state`. No unavailable state. |
| page context needed | The arrivals change the forecast of Work in progress, Completions and the Component calculator (S-03). A composed page that mounts this panel without those loses the effect: recorded as PC-2 / question, not decided. |
| shared explanations | S-03. |
| tooltip surfaces | None of its own (icon button "Remove arrival" has an aria-label only). |


**Bottom text** (`P:production.vue:150-152`, 5 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/production.vue:151` | "Test which of the colony's projects the stock releases." | B | card body `production.arrivals` | Purpose of the panel (assumed arrivals form, P:production.vue:131-149). |
| 2 | `pages/production.vue:151` | "Nothing is read from the save, and nothing is shipped automatically." | V | stays visible (this panel) | Hypothetical label: arrivals are assumptions, nothing is read from the save. Stays visible, wording exact. |
| 3 | `pages/production.vue:151` | "An arrival adds its quantity to the colony's stock from the first cycle that ends on or after its day." | D | card detail `production.arrivals` | Verified: an arrival is counted from the first forecast cycle ending on or after its day (U:production.js arrivals). **Shared with:** Work in progress (dates), Completions (chart), Component calculator (the arrivals prop, P:production.vue:217) (S-03). |
| 4 | `pages/production.vue:151` | "These are assumptions, never observed stock." | V | stays visible (this panel) | Hypothetical label ("never observed stock"). Stays visible. |
| 5 | `pages/production.vue:151` | "Removing them restores the colony's own stock, and nothing is kept when the race changes." | B* | card body `production.arrivals`, corrected wording | The Remove all and Remove arrival controls exist (P:production.vue:134, :147). Corrected: arrivals live in page data only (P:production.vue:366), are cleared when the race changes (watch RaceID, P:production.vue:916-919) and are never saved. Card: "Assumed arrivals are not saved." |


**Other explanatory strings in this panel**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/production.vue:144` | "{{ arrivalHint }}" | V | stays visible (this panel) | Generated validation message for the form; stays visible. |


### 3.1.3 Panel "Completions" (`P:production.vue:157`)

| aspect | content |
|---|---|
| proposed topic / anchor | `production.completions`; anchor on the panel head (`P:production.vue:159`). |
| intended use | Plan around coming completions: jobs finishing per period, by kind (`data-summary`, `P:production.vue:157`). |
| real controls | The horizon toggle (options from `horizons`), the legend (series keys), the chart (click and hover through Chart.js). |
| inputs and sources | The jobs of Work in progress after the page filters (Show, Queued jobs, Paused jobs); `completionBins` (`U:production.js:1373`) bins only rows with a finish time. |
| data states | populated chart; empty: "None of the jobs shown finishes in the next {horizon}." (`P:production.vue:169`); insufficient: "N jobs have no finish time known and are not counted" with mark (`P:production.vue:172`); later: "and N finish later"; unavailable: the whole result has the `timeline.result` mark; loading and error: page `load-state`. |
| page context needed | The chart reads the same filtered job set as Work in progress; the Show chips, Queued jobs and Paused jobs options therefore change this panel (PC-2). |
| shared explanations | S-01, S-02, S-03. |
| tooltip surfaces | T-prod-7 (chart aria label and Chart.js hover tooltip). |


**Bottom text** (`P:production.vue:171-173`, 4 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/production.vue:172` | "Plan around coming completions." | B | card body `production.completions` | Purpose of Completions (P:production.vue:155-170). |
| 2 | `pages/production.vue:172` | "The jobs in the table are counted per {{ timeline.option.unit }} they finish in." | B* | card body `production.completions`, corrected wording | The scale is the horizon toggle (P:production.vue:157-160), already visible; the card names the scale without interpolating it. |
| 3 | `pages/production.vue:172` | "Paused jobs, jobs that never start and jobs the colony's stock cannot finish are left out, and {{ timeline.later }} {{ timeline.later === 1 ? 'finishes' : 'finish' }} later." | V | stays visible (this panel) | Data-quality notice with generated counts (timeline.later, P:production.vue:172); it explains why the chart total is smaller than the job count. Stays visible. **Shared with:** Work in progress (the jobs it leaves out), S-02. |
| 4 | `pages/production.vue:172` | "Short of minerals counts only jobs at a colony the cycle forecast cannot cover, at the time they would finish if the minerals arrive. {{ timeline.skipped.unknown }} {{ timeline.skipped.unknown === 1 ? 'job has' : 'jobs have' }} no finish time known and {{ timeline.skipped.unknown === 1 ? 'is' : 'are' }} not counted." | W | delete (wrong); replacement in evidence | First sentence WRONG: "counts only jobs ... at the time they would finish if the minerals arrive". A shortage row never carries a finish date: on the planned path stalled implies figure.earliest null; on the fallback path the finish is overwritten at P:production.vue:579-581; completionBins (U:production.js:1373) bins only rows whose days is not null, so the Short of minerals series (P:production.vue:876) cannot receive a job. Static reading; not exercised at runtime (see questions). Second part, "N jobs have no finish time known and are not counted", is the unknown-never-0 notice and stays visible with its mark (timeline.skipped.unknown). |


### 3.1.4 Panel "Idle capacity by colony" (`P:production.vue:177`)

| aspect | content |
|---|---|
| proposed topic / anchor | `production.idle-capacity`; anchor on the panel head (`P:production.vue:179`). |
| intended use | Find where more work can start: unused construction, ordnance, light naval, ground training, research and slipway capacity per colony (`data-summary`, `P:production.vue:177`). |
| real controls | Sort headers, "Show only this colony" icon button, the focus chip, the "of N" caption, the slipways page link. |
| inputs and sources | Capacities and used shares per colony (`P:production.vue:801-840` rows, `U:production.js`); labs and slipways from the queries at `P:production.vue:1129`. |
| data states | populated; empty: "Every colony is using all its capacity." and, with a focus, "This colony has no idle capacity." (`P:production.vue:185`); insufficient: a dash with a mark for an unknown figure; "None" for no such capacity; loading and error: page `load-state`. |
| page context needed | Colony focus is shared with Work in progress (PC-3). |
| shared explanations | S-01, S-02, S-07. |
| tooltip surfaces | T-prod-3 (Show only this colony), T-prod-5, T-prod-6. |


**Bottom text** (`P:production.vue:210-212`, 7 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/production.vue:211` | "Find where more work can start." | B | card body `production.idle-capacity` | Purpose of Idle capacity by colony (P:production.vue:177-216). |
| 2 | `pages/production.vue:211` | "Idle capacity is what each colony leaves unused, of its total." | B | card body `production.idle-capacity` | Definition of the figure: of its total (the "of N" caption, P:production.vue:205). |
| 3 | `pages/production.vue:211` | "It is build points a year for construction, ordnance, light naval units and ground training (whole GFCCs only), and research facilities and slipways not assigned to a project or task." | D | card detail `production.idle-capacity` | Verified: build points a year for construction, ordnance, light naval; ground training counted in whole GFCCs (Math.floor); labs and slipways by count (P:production.vue:801-840, U:production.js). |
| 4 | `pages/production.vue:211` | "A paused job's share counts as idle." | D* | card detail `production.idle-capacity`, corrected wording | True of industrial shares only. Labs used = all FCT_ResearchProject.Facilities, paused included; slipways used = tasks up to the slipway count whether paused or not (query P:production.vue:1129). The Options caption (P:production.vue:42) says paused jobs keep labs and slipway. Cross-panel conflict: ComponentCalculator counts paused projects as holding share. **Shared with:** S-02 (conflicts with Component calculator, which counts a paused project as holding share). |
| 5 | `pages/production.vue:211` | "Colonies using everything they have are left out." | D* | card detail `production.idle-capacity`, corrected wording | Precisely: a colony is left out when every figure is known and each is under IDLE_MINIMUM (0.5) (P:production.vue:801). The empty text "Every colony is using all its capacity." is also what shows when capacity is 0 (no-data-text, P:production.vue:185). |
| 6 | `pages/production.vue:211` | "None means the colony has none of that capacity." | V | stays visible (this panel) | State meaning of "None" in a cell; governs interpretation. Stays visible. |
| 7 | `pages/production.vue:211` | "A dash means the figure is not known, and its mark names what is missing." | V | stays visible (this panel) | Unknown-never-0 legend for the dash; each dash has a provenance mark. Stays visible. |


**Other explanatory strings in this panel**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/production.vue:185` | "Every colony is using all its capacity. / This colony has no idle capacity." | V* | stays visible (this panel), corrected wording | Empty state; imprecise: also shown when capacity is 0, which is not "using all". Needs a distinct state wording or a state card; wording fix recorded, not designed here. |


### 3.1.5 Panel "Component calculator" (`C:production/ComponentCalculator.vue:2`, mounted at `P:production.vue:217`)

| aspect | content |
|---|---|
| proposed topic / anchor | `production.component-calculator`; anchor on the panel head in `C:production/ComponentCalculator.vue`. |
| intended use | Estimate the construction capacity share needed to build a ship class's manufactured components at a colony by a deadline (`data-summary`). |
| real controls | "Ship class", "Colony", "Hulls", "Deadline, days from now", the stock cell per component (editable, placeholder "not known"), "Reset stock", the Share needed tile. |
| inputs and sources | Class components and the colony stock (`sources`), minerals per colony, the industry forecast and the page arrivals; `U:component-calc.js` (`buildableOf`, `requirements`, `sharePrefix`). |
| data states | populated; empty: "The race has no ship class to take components from." (`C:production/ComponentCalculator.vue:11`), "The race has no colony with construction capacity to build components." (`:12`), "The class mounts no component." (`:31`); insufficient: row without an amount is not known; unavailable: unsettled search says so in the verdict; stale: typed edits dropped when sources change (`:362`); loading and error: page `load-state`; carries a WIP chip and `WipNotice` (`:10`), which stay visible. |
| page context needed | Reads the page arrivals and the shared industry forecast (S-03); a composed page needs them or a stated absence (PC-2). |
| shared explanations | S-02, S-03, S-04, S-05, S-18. |
| tooltip surfaces | T-calc-1 (`:43` dash reason, hover-only). |


**Bottom text** (`C:production/ComponentCalculator.vue:58-70`, 11 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `components/production/ComponentCalculator.vue:59` | "Use it to test how a different stock or deadline changes the share of construction a colony needs." | B | card body `production.component-calculator` | Purpose of the calculator (P:production.vue:217 mounts it). |
| 2 | `components/production/ComponentCalculator.vue:59` | "Stock held is used once across all the hulls together." | D | card detail `production.component-calculator` | Verified: stock is pooled across hulls before projects are sized (U:component-calc.js requirements). |
| 3 | `components/production/ComponentCalculator.vue:59` | "The rest is built by one project for each component, which draws on the construction capacity and the shared minerals." | D | card detail `production.component-calculator` | Verified: one project per buildable component, drawing on construction capacity and the shared minerals (U:component-calc.js buildableOf, C:production/ComponentCalculator.vue). |
| 4 | `components/production/ComponentCalculator.vue:59` | "A row the save leaves without an amount is not known." | V | stays visible (this panel) | Unknown-never-0: a stock row with no amount is unknown. Stays visible. **Shared with:** Procurement manifest sentence 8 (S-05). |
| 5 | `components/production/ComponentCalculator.vue:59` | "A figure typed over it is an assumption, dropped when the save is read again." | V | stays visible (this panel) | Hypothetical label verified: edits are cleared when sources change (watch sources, C:production/ComponentCalculator.vue:362) and on race change (:355). Stays visible. |
| 6 | `components/production/ComponentCalculator.vue:59` | "The share needed is the least that finishes every project by the deadline in the production forecast." | D | card detail `production.component-calculator` | Verified: share needed is the least share that finishes every project by the deadline in the production forecast (U:component-calc.js solve). |
| 7 | `components/production/ComponentCalculator.vue:59` | "It is marked 'at most' when sampled over a wide range and 'at least' when above the whole capacity." | V* | stays visible (this panel), corrected wording | Estimate label. Imprecise: the markers are the symbols less-or-equal and greater-or-equal on the Share needed tile (sharePrefix, U:component-calc.js:543-563); the words "at most" or "at least" appear only in the verdict text. Stays visible, wording from the tile. |
| 8 | `components/production/ComponentCalculator.vue:59` | "Where the search is not settled, the panel says so instead of saying the colony cannot do it." | V | stays visible (this panel) | Meta-statement; the unsettled-search verdict itself is the visible notice. Footer sentence is redundant. |
| 9 | `components/production/ComponentCalculator.vue:59` | "Armour, missile engines, civilian-line components, prototypes and obsolete components are built with the hull, and a component the race has not researched cannot be built by a project." | W | delete (wrong); replacement in evidence | WRONG. buildableOf (U:component-calc.js:52-83): armour and prototypes are built with the hull; a missile engine is built with its missile; a civilian-line component is "not built by a colony"; obsolete is "the race has set it obsolete"; not researched is "the race has not researched it". Card: "No component project builds it" for any of these. The row dash carries the exact reason as a hover-only title (C:production/ComponentCalculator.vue:43). **Shared with:** Procurement manifest sentence 6 (S-04). |
| 10 | `components/production/ComponentCalculator.vue:59` | "None of them is in the share." | D* | card detail `production.component-calculator`, corrected wording | Scope statement: components no project builds are not in the share. Reworded with the sentence above. |
| 11 | `components/production/ComponentCalculator.vue:59` | "Stock at other colonies is not counted." | V | stays visible (this panel) | Limitation: other colonies' stock is not counted (scope of the calculation). Stays visible. |


**Other explanatory strings in this panel**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `components/production/ComponentCalculator.vue:10` | "<wip-notice title='The component calculator' panel />" | V | stays visible (this panel) | Shared `WipNotice` (owned elsewhere); stays visible. |
| `components/production/ComponentCalculator.vue:11` | "The race has no ship class to take components from." | V | stays visible (this panel) | Empty state. |
| `components/production/ComponentCalculator.vue:12` | "The race has no colony with construction capacity to build components." | V | stays visible (this panel) | Empty state. |
| `components/production/ComponentCalculator.vue:31` | "The class mounts no component." | V | stays visible (this panel) | Empty state. |
| `components/production/ComponentCalculator.vue:29` | "{{ text }} (effects)" | V | stays visible (this panel) | Generated effect lines (other projects' release of share, before and after). Visible data. |
| `components/production/ComponentCalculator.vue:54` | "{{ item.note }}" | V | stays visible (this panel) | Generated per-row note. Visible data. |


### 3.1.6 Panel "Procurement manifest" (`C:production/ProcurementManifest.vue:2`, mounted at `P:production.vue:218`)

| aspect | content |
|---|---|
| proposed topic / anchor | `production.procurement`; anchor on the panel head in `C:production/ProcurementManifest.vue`. |
| intended use | Find component shortages for a batch of hulls after available stock and queued production are allocated; export the plan (`data-summary`). |
| real controls | "Ship class 1" and further with "Hulls", "Add a class", "Needed at", claim form ("Colony", "Component", "Units held back", "Hold stock back"), "CSV", "Copy text"; tables "Transport to", "Manufacturing locations", "Claims on the stock". |
| inputs and sources | Same `sources` as the calculator plus `procurement` sources (queued projects, tasks, cargo); `U:procurement-manifest.js` (`reconcile`, `reservationsOf`, `needsOf`, CSV). |
| data states | populated; empty: "The race has no ship class to take components from." (`:10`), "The race has no colony the components could be needed at." (`:11`), "The classes mount no component." (`:34`), "Nothing has to be moved." (`:57`), "No component of the plans is queued for manufacture." (`:64`); insufficient: "Not known, and so not counted as supply: ..." (`:31`), problems list (`:30`), "(N known)" spans; unavailable: not-known cells; loading and error: page `load-state`. |
| page context needed | None found beyond the page `load-state` (PC-1). |
| shared explanations | S-02, S-04, S-05, S-06. |
| tooltip surfaces | T-man-1 (`:40`), T-man-2 (`:41`), T-man-3 (`:44`); all hover-only. |


**Bottom text** (`C:production/ProcurementManifest.vue:88-90`, 14 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `components/production/ProcurementManifest.vue:89` | "Find which components a batch still lacks, where the stock sits and what has to be moved to the build colony, and export the plan as CSV." | B* | card body `production.procurement`, corrected wording | Purpose. Incomplete: the panel also offers Copy text (copyText) and a manual "Hold stock back" claim control with "Units held back" (addEntry), neither named. |
| 2 | `components/production/ProcurementManifest.vue:89` | "The classes are served in the order listed." | D | card detail `production.procurement` | Verified: classes are reconciled in listed order (U:procurement-manifest.js reconcile). |
| 3 | `components/production/ProcurementManifest.vue:89` | "A unit of stock or of a queued project goes to one class only." | D | card detail `production.procurement` | Verified: a unit goes to one class only (reconcile). |
| 4 | `components/production/ProcurementManifest.vue:89` | "Each class takes the stock at its own colony first, then stock elsewhere, then queued projects." | D | card detail `production.procurement` | Verified: own colony first, then elsewhere, then queued projects (reconcile). |
| 5 | `components/production/ProcurementManifest.vue:89` | "What is short is the need left after that." | D | card detail `production.procurement` | Definition of shortage (reconcile). |
| 6 | `components/production/ProcurementManifest.vue:89` | "Components built with the hull (armour, missile engines, prototypes, civilian-line and obsolete parts) have no project, so their shortage is built with the hull." | D* | card detail `production.procurement`, corrected wording | The parts listed are labelled "built with the hull" by ROUTE_TEXT for every non-project component, while the calculator gives per-cause reasons. Whether the game builds civilian-line or obsolete parts with the hull is not settled by the code (see questions); card wording: "no component project builds it". **Shared with:** Component calculator sentence 9 (S-04). |
| 7 | `components/production/ProcurementManifest.vue:89` | "A component the race has not researched is taken from stock, and only the shortage left after that is listed as not available (stock required)." | D | card detail `production.procurement` | Verified: a not-researched component is taken from stock and the shortage is labelled "not available (stock required)" (U:procurement-manifest.js needsOf, C:production/ProcurementManifest.vue). |
| 8 | `components/production/ProcurementManifest.vue:89` | "A row the save leaves without an amount is not known, never none held." | V | stays visible (this panel) | Unknown-never-0. Stays visible. **Shared with:** Component calculator sentence 4 (S-05). |
| 9 | `components/production/ProcurementManifest.vue:89` | "A shortage that rests on supply not known or not counted reads 'at most'." | V | stays visible (this panel) | Estimate label: "at most". Stays visible. |
| 10 | `components/production/ProcurementManifest.vue:89` | "A paused project is listed apart and is not supply, and cargo already on its way is not counted." | D | card detail `production.procurement` | Verified: paused projects are listed apart and not supply (U:procurement-manifest.js). Mixed sentence: the cargo-on-its-way part is a limitation and stays visible. **Shared with:** S-02 (paused). |
| 11 | `components/production/ProcurementManifest.vue:89` | "A queued Engineering Project counts as a component project, because each unit it completes goes into the colony's stock; an Ordnance Project and a Ground Unit Project are counted by kind above the table and are not supply." | D | card detail `production.procurement` | Verified: an Engineering Project counts as component supply; Ordnance and Ground Unit Projects are counted by kind (U:procurement-manifest.js reservationsOf, needsOf). |
| 12 | `components/production/ProcurementManifest.vue:89` | "An automatic refit with Use Components on, and a task or claim that cannot be read, hold back the whole stock of the component at the colony until it is known." | D* | card detail `production.procurement`, corrected wording | Imprecise. reservationsOf (U:procurement-manifest.js:112-149): an automatic refit with Use Components on, or a repeating construction or refit task, holds back that task's stock of the components it adds or mounts at its colony; the whole stock of every component only when the classes are not known. |
| 13 | `components/production/ProcurementManifest.vue:89` | "The CSV has one record for each plan, component, transport and claim." | W | delete (wrong); replacement in evidence | WRONG. The records are context, component, plan, manufacture, transport and reservation (U:procurement-manifest.js:509-540), not "plan, component, transport and claim". |
| 14 | `components/production/ProcurementManifest.vue:89` | "An empty cell is not known, never 0." | V | stays visible (this panel) | Unknown-never-0 for the export. Stays visible. |


**Other explanatory strings in this panel**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `components/production/ProcurementManifest.vue:30` | "{{ text }} (manifest.problems)" | V | stays visible (this panel) | Generated warning lines. Visible caution. |
| `components/production/ProcurementManifest.vue:31` | "Not known, and so not counted as supply: {list}." | V | stays visible (this panel) | Unknown-never-0 notice. Stays visible. |
| `components/production/ProcurementManifest.vue:32` | "{{ developmentText }}." | V | stays visible (this panel) | Generated; Ordnance and Ground Unit Projects counted by kind. Stays visible. |
| `components/production/ProcurementManifest.vue:37` | "ID {id} · {routeText(item)}" | V* | stays visible (this panel), corrected wording | Route text (ROUTE_TEXT) labels every non-project component "built with the hull" (question Q-07). Visible data. |
| `components/production/ProcurementManifest.vue:56` | "Transport to {name}" | V | stays visible (this panel) | Table caption. |
| `components/production/ProcurementManifest.vue:63` | "Manufacturing locations" | V | stays visible (this panel) | Table caption. |
| `components/production/ProcurementManifest.vue:71` | "Claims on the stock" | V | stays visible (this panel) | Table caption with a provenance mark (production.procurementReservations). |

## 3.2 `/warnings`

Page-level elements (questions PC-1, PC-4): `load-state` (`P:warnings.vue:3`), toolbar "Severity", "Group", "Search warnings", the focus chip "Only {check}", the Options menu (`P:warnings.vue:8-37`), the stat tiles with selectable severities (`P:warnings.vue:40`), the snooze dialog (`P:warnings.vue:141-167`), and the empty cards. The page has no bottom text of any kind; its explanations are the 44 check `rule` lines, the Options captions, the snooze dialog text and the title attributes.

Every group panel is one template (`P:warnings.vue:43-106`): the same head (severity icon, check title, provenance mark, "N new", "Show only", Mute, Snooze), the same table, the same "Show all N" control, the same rule line. The explanation of those controls is therefore shared by all seven panels (S-08).

### Options, snooze and tiles: strings outside the panels

| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/warnings.vue:18` | "A muted warning, or a whole muted check, is kept out of the tiles and the lists. Show them here to unmute them." | V | stays visible (this panel) | Options caption of "Show muted warnings"; verified: muted rows are filtered out of the counts and snoozes are evaluated only over the unmuted rows (`P:warnings.vue:456-459`). Labels a page-level control (PC-4); stays with the control. |
| `pages/warnings.vue:23` | "A snoozed warning is kept out of the tiles and the lists until the game date chosen, or until it clears or changes materially. A permanent mute outranks a snooze, and a snooze belongs to one branch of the campaign." | V* | stays visible (this panel), corrected wording | Options caption of "Show snoozed warnings". Verified: mute outranks snooze (`P:warnings.vue:456-459`). Incomplete: a forked branch is seeded once with the parent's records set by the fork (`U:warnings/snoozes.js:10`, `seeded`); a date snooze does not apply while the game time is unknown, and "until it changes materially" holds only while the check's options are those it was set under (`U:warnings/snoozes.js` header rules 3 and 4): neither is stated. Stays with the control. |
| `pages/warnings.vue:26` | "Idle fleets: {{ idleFleetsLabel }}" | V | stays visible (this panel) | Option label generated; affects the Fleets panel only (check "idle fleets", `U:warnings/fleets.js:151`). Page-level control with a single-panel effect (PC-4). |
| `pages/warnings.vue:29` | "List ships under {{ maintenanceThreshold }}% maintenance (slider hint, persistent)" | V | stays visible (this panel) | Hint prop of `v-slider`, visible (persistent-hint); affects the "low maintenance ship" check in the Ships panel (`U:warnings/ships.js:313`). Visible hint, not a tooltip. |
| `pages/warnings.vue:30` | "Excluded ship classes" | V | stays visible (this panel) | Control label; affects Ships panel checks "low maintenance ship" and "misconfigured supply ship class". |
| `pages/warnings.vue:36` | "Snoozes are not available: {{ snoozeProblem }}" | V | stays visible (this panel) | Unsupported-state notice; stays visible. |
| `pages/warnings.vue:37` | "{N} stored snooze(s) is/are not valid and is/are ignored." | V | stays visible (this panel) | Data-quality notice; stays visible. |
| `pages/warnings.vue:61` | "Could not be read: {{ section.failure }}. The check reads the save again when it changes. (+ kept snoozes sentence)" | V | stays visible (this panel) | Per-check failure state (error); stays visible. |
| `pages/warnings.vue:119` | "All clear / None of the {N} checks found anything for the race." | V | stays visible (this panel) | Empty state of the page card (no findings), `P:warnings.vue:119`. |
| `pages/warnings.vue:124` | "Nothing to report / The check for {check} found nothing for the race." | V | stays visible (this panel) | Empty state of the focused check. |
| `pages/warnings.vue:129` | "No warnings match / Nothing fits the filters, and N muted warning(s) hidden, and N snoozed hidden" | V | stays visible (this panel) | Filtered-empty state (a candidate state card selector). |
| `pages/warnings.vue:159` | "A warning that leaves the check and comes back is a new warning and shows again. A snooze never hides a row that could not be evaluated." | V | stays visible (this panel) | Snooze dialog caption. Verified: a disappearance ends the snooze and a return is a new episode that shows (`U:warnings/snoozes.js` header rule 2); an unevaluated row is kept and not applied (`NOTES.unevaluated`, `:29`, `:342`). Stays in the dialog. |
| `pages/warnings.vue:155` | "Until it changes materially: {{ check.material }} (per-check strings, see the table below)" | V | stays visible (this panel) | Generated per-check material text; operational, stays visible in the dialog. |


### 3.2.1 Panel "Fleets" (`P:warnings.vue:43`, key `fleets`)


| aspect | content |
|---|---|
| proposed topic / anchor | `warnings.fleets`; one `v-guide-anchor` on the panel head (`P:warnings.vue:44`), since the panel is a loop over groups, one anchor site covers all seven. Whether the seven loop instances can each carry a stable anchor is pending design. |
| intended use | Review fleets that sit idle, carry cargo with no orders or hold orders they cannot carry out. (`data-summary` from `U:warnings/fleets.js` group). |
| real controls | Per check: severity icon, "Show only {check}", "Mute {check}" / "Unmute {check}", "Snooze {check}" / "Cancel the snooze of {check}", "Show all N" / "Show fewer"; per row: "Mute this warning", "Snooze this warning", "Cancel this snooze". Page-level: Severity, Group, Search warnings, Options. |
| inputs and sources | 5 checks in `U:warnings/fleets.js`; each reads the stored rows its evidence note names (structure list per check in the `evidence` block). |
| data states | populated; empty: whole-page "All clear" or "Nothing to report" cards (no per-panel empty state; a group with no rows is not drawn); filtered-empty: "No warnings match"; unavailable: "Could not be read: {failure}" per check; row-level unevaluated rows ("unevaluated" count in the tile); muted and snoozed hidden counts; loading and error: page `load-state`. |
| page context needed | Severity, Group and Search filters, the tiles and Options are page-level and reduce the rows of this panel (PC-4). The panel explanations (rule lines) are self-contained. |
| shared explanations | S-08 (all seven panels); S-09 (Options affecting Fleets and Ships only). |
| tooltip surfaces | T-warn-1 to T-warn-8 and the tile titles (section 4); 6 provenance mark sites on the page. |


**Check rule lines** (rendered visibly under each check, `P:warnings.vue` `check-foot`). Disposition for all: stays visible; each line defines the row set and its thresholds. The rule is not instructional prose.


| check key | severity | rule (quoted) | material text for snooze (quoted) | notes |
|---|---|---|---|---|
| `idle-fleets` | Attention | "A military fleet is one that is not a shipping line or a civilian fleet, is faster than 1 and holds a ship of a class that is not commercial; the warning lists it when it has no orders and a ship that is neither overhauling nor docked, and a fleet whose ships are all of commercial classes is left out. Fleets following another fleet are left out, and so are fleets parked at a colony or an anchorage unless the option is on. A fleet is parked when it lies within 1 km, on both axes, of a colony (a deep space population included) or of another fleet with an undamaged recreational or maintenance module aboard a ship that is not docked in a hangar; a fleet under a Training command counts only at a colony or at a maintenance module." | - |  |
| `idle-cargo-ships` | Attention | "A ship of a mobile military fleet with no orders still holds colonists, installations, minerals or other cargo; shipping lines and civilian fleets are left out, and so are fleets whose ships are all of commercial classes." | - |  |
| `blind-survey-orders` | Needs action | "A fleet has a geological or gravitational survey order and none of its ships carries that sensor." | - |  |
| `stranded-miners` | Needs action | "A fleet with mining modules and no orders orbits a body where it can't mine: no colony of the race there to take the output, a body wider than the orbital mining limit, no mineral deposit, no mine production, no working module or no crew. Each missing prerequisite is named; a body the race has not surveyed is listed apart, as its deposits are not known." | "another prerequisite of mining being missing" |  |
| `orphaned-fleets` | Needs action | "A fleet is assigned to a population that is no longer in the save, so it can't be supplied or reassigned until it is assigned to a colony again." | - |  |


### 3.2.2 Panel "Ships" (`P:warnings.vue:43`, key `ships`)


| aspect | content |
|---|---|
| proposed topic / anchor | `warnings.ships`; one `v-guide-anchor` on the panel head (`P:warnings.vue:44`), since the panel is a loop over groups, one anchor site covers all seven. Whether the seven loop instances can each carry a stable anchor is pending design. |
| intended use | Review ships and ship classes with crew, damage, maintenance, training or design problems. (`data-summary` from `U:warnings/ships.js` group). |
| real controls | Per check: severity icon, "Show only {check}", "Mute {check}" / "Unmute {check}", "Snooze {check}" / "Cancel the snooze of {check}", "Show all N" / "Show fewer"; per row: "Mute this warning", "Snooze this warning", "Cancel this snooze". Page-level: Severity, Group, Search warnings, Options. |
| inputs and sources | 11 checks in `U:warnings/ships.js`; each reads the stored rows its evidence note names (structure list per check in the `evidence` block). |
| data states | populated; empty: whole-page "All clear" or "Nothing to report" cards (no per-panel empty state; a group with no rows is not drawn); filtered-empty: "No warnings match"; unavailable: "Could not be read: {failure}" per check; row-level unevaluated rows ("unevaluated" count in the tile); muted and snoozed hidden counts; loading and error: page `load-state`. |
| page context needed | Severity, Group and Search filters, the tiles and Options are page-level and reduce the rows of this panel (PC-4). The panel explanations (rule lines) are self-contained. |
| shared explanations | S-08 (all seven panels); S-09 (Options affecting Fleets and Ships only). |
| tooltip surfaces | T-warn-1 to T-warn-8 and the tile titles (section 4); 6 provenance mark sites on the page. |


**Check rule lines** (rendered visibly under each check, `P:warnings.vue` `check-foot`). Disposition for all: stays visible; each line defines the row set and its thresholds. The rule is not instructional prose.


| check key | severity | rule (quoted) | material text for snooze (quoted) | notes |
|---|---|---|---|---|
| `undermanned-ships` | Needs action | "A ship has fewer crew aboard than its class needs, so its holds and its survey, harvester, orbital mining, maintenance, salvage, terraforming and stabilisation modules work at the share aboard (estimates read from the game's rules; over-crewing adds nothing). Morale and crew grade are separate, and a class with no morale check still loses this throughput; replacement crew joins at a colony of strictly over a million surface and orbital residents." | "the crew aboard crossing 75% of what the class needs" |  |
| `damaged-ships` | Needs action | "A ship has one or more damaged components; the cost is the maintenance supplies repairing all of them takes." | "another kind of component being damaged" |  |
| `armor-damaged-ships` | Needs action | "A ship has lost armour: damage on any layer of its armour belt, with the thinnest layer left shown." | "the thinnest armour layer being breached, or the layer left crossing 75% of the class thickness" |  |
| `low-morale-crews` | Attention | "A ship's crew morale is under 100%." | "the crew morale crossing 75%" |  |
| `low-maintenance-ships` | Attention | "A ship holds less than the maintenance threshold of the supplies its class carries (a supply ship measures against its class minimum), and its class isn't excluded; both are set under Options." | "the supplies crossing three quarters of the threshold set under Options" |  |
| `obsolete-ships` | Info | "A ship belongs to a class marked obsolete." | - |  |
| `fully-trained-ships` | Info | "A ship has reached full task force training (500 points) but its fleet still sits under a training naval administration." | - | assumption disclosed in the check evidence: "that 500 points is full training is a figure this page uses, not one the game states" (`U:warnings/ships.js:397`) |
| `open-fire-ships` | Info | "A ship has a fire control assigned with open fire switched on." | - |  |
| `misconfigured-supply-classes` | Attention | "A supply ship class carries maintenance supplies but has no minimum supply level set, and isn't excluded under Options." | "another problem with the class" |  |
| `misconfigured-tanker-classes` | Attention | "A tanker class with engines carries fuel but has no minimum fuel level set." | "another problem with the class" |  |
| `outdated-crew-quarters` | Info | "Each class keeps the Crew Quarters Design of the day it was designed, so a current class behind the race's design efficiency wastes space on new ships; update it on the class window (unlock the class first)." | - |  |


### 3.2.3 Panel "Industry" (`P:warnings.vue:43`, key `industry`)


| aspect | content |
|---|---|
| proposed topic / anchor | `warnings.industry`; one `v-guide-anchor` on the panel head (`P:warnings.vue:44`), since the panel is a loop over groups, one anchor site covers all seven. Whether the seven loop instances can each carry a stable anchor is pending design. |
| intended use | Review idle factory capacity, stalled projects and unused shipyards. (`data-summary` from `U:warnings/industry.js` group). |
| real controls | Per check: severity icon, "Show only {check}", "Mute {check}" / "Unmute {check}", "Snooze {check}" / "Cancel the snooze of {check}", "Show all N" / "Show fewer"; per row: "Mute this warning", "Snooze this warning", "Cancel this snooze". Page-level: Severity, Group, Search warnings, Options. |
| inputs and sources | 8 checks in `U:warnings/industry.js`; each reads the stored rows its evidence note names (structure list per check in the `evidence` block). |
| data states | populated; empty: whole-page "All clear" or "Nothing to report" cards (no per-panel empty state; a group with no rows is not drawn); filtered-empty: "No warnings match"; unavailable: "Could not be read: {failure}" per check; row-level unevaluated rows ("unevaluated" count in the tile); muted and snoozed hidden counts; loading and error: page `load-state`. |
| page context needed | Severity, Group and Search filters, the tiles and Options are page-level and reduce the rows of this panel (PC-4). The panel explanations (rule lines) are self-contained. |
| shared explanations | S-08 (all seven panels); S-09 (Options affecting Fleets and Ships only). |
| tooltip surfaces | T-warn-1 to T-warn-8 and the tile titles (section 4); 6 provenance mark sites on the page. |


**Check rule lines** (rendered visibly under each check, `P:warnings.vue` `check-foot`). Disposition for all: stays visible; each line defines the row set and its thresholds. The rule is not instructional prose.


| check key | severity | rule (quoted) | material text for snooze (quoted) | notes |
|---|---|---|---|---|
| `free-construction-capacity` | Attention | "A colony has construction factories while the industrial projects it is building (not queued) take under 100% of its construction capacity." | "the free share crossing 25% of the capacity" |  |
| `free-ordnance-capacity` | Attention | "A colony has ordnance factories while the ordnance projects it is building (not queued) take under 100% of its ordnance capacity." | "the free share crossing 25% of the capacity" |  |
| `free-fighter-capacity` | Attention | "A colony has light naval factories while the light naval projects it is building (not queued) take under 100% of its light naval capacity." | "the free share crossing 25% of the capacity" |  |
| `idle-ground-training` | Info | "A colony with people has a positive whole ground force construction complex count, scaled by efficiency, while its nonqueued training tasks leave capacity unallocated." | "the unallocated share crossing 25% of the capacity" |  |
| `paused-industrial-projects` | Info | "An industrial project is paused: it keeps its share of the colony's capacity and builds nothing." | - |  |
| `projects-short-of-minerals` | Attention | "A project that is building (not paused or queued) needs more of a mineral or of fuel than its colony holds for the units it has left; each project is checked against the colony's whole stock, and a spied empire is skipped because it builds from its capital's stock." | "another mineral being short" |  |
| `idle-slipways` | Info | "A shipyard has more slipways than shipyard tasks, so the slipways without a task build nothing." | "the idle share crossing 25% of the slipways" |  |
| `obsolete-shipyards` | Attention | "A shipyard is set to build a ship class that is marked obsolete." | - |  |


### 3.2.4 Panel "Colonies" (`P:warnings.vue:43`, key `colonies`)


| aspect | content |
|---|---|
| proposed topic / anchor | `warnings.colonies`; one `v-guide-anchor` on the panel head (`P:warnings.vue:44`), since the panel is a loop over groups, one anchor site covers all seven. Whether the seven loop instances can each carry a stable anchor is pending design. |
| intended use | Review colonies that are inefficient, stockpiling minerals or wasting their mines and terraformers. (`data-summary` from `U:warnings/colonies.js` group). |
| real controls | Per check: severity icon, "Show only {check}", "Mute {check}" / "Unmute {check}", "Snooze {check}" / "Cancel the snooze of {check}", "Show all N" / "Show fewer"; per row: "Mute this warning", "Snooze this warning", "Cancel this snooze". Page-level: Severity, Group, Search warnings, Options. |
| inputs and sources | 7 checks in `U:warnings/colonies.js`; each reads the stored rows its evidence note names (structure list per check in the `evidence` block). |
| data states | populated; empty: whole-page "All clear" or "Nothing to report" cards (no per-panel empty state; a group with no rows is not drawn); filtered-empty: "No warnings match"; unavailable: "Could not be read: {failure}" per check; row-level unevaluated rows ("unevaluated" count in the tile); muted and snoozed hidden counts; loading and error: page `load-state`. |
| page context needed | Severity, Group and Search filters, the tiles and Options are page-level and reduce the rows of this panel (PC-4). The panel explanations (rule lines) are self-contained. |
| shared explanations | S-08 (all seven panels); S-09 (Options affecting Fleets and Ships only). |
| tooltip surfaces | T-warn-1 to T-warn-8 and the tile titles (section 4); 6 provenance mark sites on the page. |


**Check rule lines** (rendered visibly under each check, `P:warnings.vue` `check-foot`). Disposition for all: stays visible; each line defines the row set and its thresholds. The rule is not instructional prose.


| check key | severity | rule (quoted) | material text for snooze (quoted) | notes |
|---|---|---|---|---|
| `low-efficiency-populations` | Attention | "A colony with people on it runs at under 100% efficiency, which scales what its factories, mines and labs produce." | "the efficiency crossing 75%" |  |
| `self-sustaining-destinations` | Info | "A colony of more than 10 million at full efficiency that isn't the capital is not a colonist destination, so its people no longer need to be shipped there." | - | assumption disclosed in the check evidence: "The 10 million threshold is a rule of this page, not a figure the game states" (`U:warnings/colonies.js:116`) |
| `stockpiling-civilian-minerals` | Attention | "A colony buys its civilian mining complexes' output and has no mass driver destination, so the minerals pile up there." | - |  |
| `wasted-mining-capacity` | Attention | "A colony has mines that can't work: no whole unit in any mining category, its body holds no mineral deposit, radiation stops mine output, the race has no mine production, or its manned mines have no workforce. Each missing prerequisite is named; a body the race has not surveyed is listed apart, as its deposits are not known." | "another prerequisite of mining being missing" |  |
| `mining-redeployment` | Attention | "Mines at a body whose deposits are exhausted or gone, and orbital miners at a body that is exhausted, empty, wider than the race's orbital mining limit or with no colony of the race, can't produce where they are. Each row names why, how many mines or ships and modules there are, what a destination must satisfy and the inputs that stay unknown (the destination, the route and travel time, what would be dug there). A body the race has not surveyed, or a diameter limit not stored, is listed apart, as it is not known." | "another reason for moving the asset being added or cleared" |  |
| `wasted-terraforming-capacity` | Attention | "A colony has terraforming installations but no gas selected to add or remove, so they change nothing." | - |  |
| `mass-driver-orphans` | Attention | "A colony, or orbital miners at it, mine but the save holds no way to deliver the minerals: no mass driver pointing at a colony of the race in the same system that has drivers too, no such colony pointing its drivers at it and no fleet order loading minerals at it. Colonies that receive packets, the capital and colonies with factories use their minerals where they lie and are left out; so are mines that don't produce, which the mining checks above list. A freighter can still collect minerals without a stored order, so this lists the setup the save shows, not minerals that never leave." | "another prerequisite of the export being missing" |  |


### 3.2.5 Panel "Research" (`P:warnings.vue:43`, key `research`)


| aspect | content |
|---|---|
| proposed topic / anchor | `warnings.research`; one `v-guide-anchor` on the panel head (`P:warnings.vue:44`), since the panel is a loop over groups, one anchor site covers all seven. Whether the seven loop instances can each carry a stable anchor is pending design. |
| intended use | Review idle labs, dead or forgotten projects and scientists working outside their field. (`data-summary` from `U:warnings/research.js` group). |
| real controls | Per check: severity icon, "Show only {check}", "Mute {check}" / "Unmute {check}", "Snooze {check}" / "Cancel the snooze of {check}", "Show all N" / "Show fewer"; per row: "Mute this warning", "Snooze this warning", "Cancel this snooze". Page-level: Severity, Group, Search warnings, Options. |
| inputs and sources | 5 checks in `U:warnings/research.js`; each reads the stored rows its evidence note names (structure list per check in the `evidence` block). |
| data states | populated; empty: whole-page "All clear" or "Nothing to report" cards (no per-panel empty state; a group with no rows is not drawn); filtered-empty: "No warnings match"; unavailable: "Could not be read: {failure}" per check; row-level unevaluated rows ("unevaluated" count in the tile); muted and snoozed hidden counts; loading and error: page `load-state`. |
| page context needed | Severity, Group and Search filters, the tiles and Options are page-level and reduce the rows of this panel (PC-4). The panel explanations (rule lines) are self-contained. |
| shared explanations | S-08 (all seven panels); S-09 (Options affecting Fleets and Ships only). |
| tooltip surfaces | T-warn-1 to T-warn-8 and the tile titles (section 4); 6 provenance mark sites on the page. |


**Check rule lines** (rendered visibly under each check, `P:warnings.vue` `check-foot`). Disposition for all: stays visible; each line defines the row set and its thresholds. The rule is not instructional prose.


| check key | severity | rule (quoted) | material text for snooze (quoted) | notes |
|---|---|---|---|---|
| `idle-research-labs` | Attention | "A colony has whole research facilities left after its stored assignments and, where research is processed, automatic allocation to projects set to take new labs automatically up to their scientists' administration limits. A race that starts no research projects is not checked." | "the idle share crossing 25% of the labs" |  |
| `dead-research-projects` | Needs action | "A research project that is not paused sits at a colony with less than one whole research facility of effective capacity, so it cannot advance with the stored capacity. Paused projects and projects with no labs assigned at a colony with whole capacity are listed apart. A race that starts no research projects is not checked." | - |  |
| `stalled-research-projects` | Info | "The stored snapshot has a paused research project, or a project with no labs assigned at a colony with whole lab capacity. This is an assignment inventory, not a claim that player action is required: the game can assign free labs automatically before research advances. A nonpaused project with zero whole capacity is a dead project instead." | "the project going from paused to unassigned, or back" |  |
| `forgotten-prototypes` | Info | "A component is marked for research but no lab is researching it and no colony has it queued." | - |  |
| `mismatched-research-fields` | Attention | "A scientist leads a project outside their own research field." | "the project field or the scientist's specialty changing" |  |


### 3.2.6 Panel "Administration" (`P:warnings.vue:43`, key `administration`)


| aspect | content |
|---|---|
| proposed topic / anchor | `warnings.administration`; one `v-guide-anchor` on the panel head (`P:warnings.vue:44`), since the panel is a loop over groups, one anchor site covers all seven. Whether the seven loop instances can each carry a stable anchor is pending design. |
| intended use | Review colonies, naval administrations and sectors missing a required governor or commander. (`data-summary` from `U:warnings/administration.js` group). |
| real controls | Per check: severity icon, "Show only {check}", "Mute {check}" / "Unmute {check}", "Snooze {check}" / "Cancel the snooze of {check}", "Show all N" / "Show fewer"; per row: "Mute this warning", "Snooze this warning", "Cancel this snooze". Page-level: Severity, Group, Search warnings, Options. |
| inputs and sources | 3 checks in `U:warnings/administration.js`; each reads the stored rows its evidence note names (structure list per check in the `evidence` block). |
| data states | populated; empty: whole-page "All clear" or "Nothing to report" cards (no per-panel empty state; a group with no rows is not drawn); filtered-empty: "No warnings match"; unavailable: "Could not be read: {failure}" per check; row-level unevaluated rows ("unevaluated" count in the tile); muted and snoozed hidden counts; loading and error: page `load-state`. |
| page context needed | Severity, Group and Search filters, the tiles and Options are page-level and reduce the rows of this panel (PC-4). The panel explanations (rule lines) are self-contained. |
| shared explanations | S-08 (all seven panels); S-09 (Options affecting Fleets and Ships only). |
| tooltip surfaces | T-warn-1 to T-warn-8 and the tile titles (section 4); 6 provenance mark sites on the page. |


**Check rule lines** (rendered visibly under each check, `P:warnings.vue` `check-foot`). Disposition for all: stays visible; each line defines the row set and its thresholds. The rule is not instructional prose.


| check key | severity | rule (quoted) | material text for snooze (quoted) | notes |
|---|---|---|---|---|
| `governorless-populations` | Attention | "A colony with people on it has no governor." | - |  |
| `commanderless-naval-administrations` | Attention | "A naval administration has no commander." | - |  |
| `commanderless-sectors` | Attention | "A sector has no commander." | - |  |


### 3.2.7 Panel "Contacts and space" (`P:warnings.vue:43`, key `space`)


| aspect | content |
|---|---|
| proposed topic / anchor | `warnings.space`; one `v-guide-anchor` on the panel head (`P:warnings.vue:44`), since the panel is a loop over groups, one anchor site covers all seven. Whether the seven loop instances can each carry a stable anchor is pending design. |
| intended use | Review intruders, hazards and finds in surveyed space that may need a response. (`data-summary` from `U:warnings/space.js` group). |
| real controls | Per check: severity icon, "Show only {check}", "Mute {check}" / "Unmute {check}", "Snooze {check}" / "Cancel the snooze of {check}", "Show all N" / "Show fewer"; per row: "Mute this warning", "Snooze this warning", "Cancel this snooze". Page-level: Severity, Group, Search warnings, Options. |
| inputs and sources | 5 checks in `U:warnings/space.js`; each reads the stored rows its evidence note names (structure list per check in the `evidence` block). |
| data states | populated; empty: whole-page "All clear" or "Nothing to report" cards (no per-panel empty state; a group with no rows is not drawn); filtered-empty: "No warnings match"; unavailable: "Could not be read: {failure}" per check; row-level unevaluated rows ("unevaluated" count in the tile); muted and snoozed hidden counts; loading and error: page `load-state`. |
| page context needed | Severity, Group and Search filters, the tiles and Options are page-level and reduce the rows of this panel (PC-4). The panel explanations (rule lines) are self-contained. |
| shared explanations | S-08 (all seven panels); S-09 (Options affecting Fleets and Ships only). |
| tooltip surfaces | T-warn-1 to T-warn-8 and the tile titles (section 4); 6 provenance mark sites on the page. |


**Check rule lines** (rendered visibly under each check, `P:warnings.vue` `check-foot`). Disposition for all: stays visible; each line defines the row set and its thresholds. The rule is not instructional prose.


| check key | severity | rule (quoted) | material text for snooze (quoted) | notes |
|---|---|---|---|---|
| `intruders` | Needs action | "Another empire's ships, salvos, colonies, ground units or shipyards are detected now, on the last sensor pass before the save, in a system the race has surveyed, unless the race is allied with it or it is marked friendly; a contact lost earlier is left out, though the game keeps it for up to a year." | "another kind of contact being there" |  |
| `dangerous-rifts` | Needs action | "An aether rift sits in a system where the race has fleets, colonies or ground unit bases." | "another kind of occupant being in the rift's system" |  |
| `active-lifepods` | Attention | "Lifepods of the race are still adrift; the life support of every pod lasts two weeks from the ship's loss, and the survivors in a pod, its crew or only its officers, are lost with it." | "the lifepod expiring" |  |
| `known-wrecks` | Info | "A wreck lies in a surveyed system." | - |  |
| `known-unexploited-constructs` | Info | "A surveyed ancient construct contributes no racial research bonus while dormant or without a colony of at least 1 million surface and eligible orbital people." | "the blocker changing" |  |


Verification note for the 44 rule lines: thresholds were checked against code where the rule states one. Confirmed: under 100% efficiency (`FCT_Population.Efficiency < 1`, `U:warnings/colonies.js:66`); more than 10 million (population stored in millions, `> 10`, `colonies.js:68`); full training 500 (`FCT_Ship.TFPoints = 500`, `ships.js:406`); lifepod two weeks (`SECONDS_PER_TWO_WEEKS` 1209600, `space.js:13`); fleet speed above 1 (`fleets.js:44`); replacement crew over one million residents (`ships.js:45`, `:144`). The rest are set descriptions with no figure. Not individually exercised against a save.

## 3.3 `/log`

Page-level elements (PC-1, PC-5): `load-state` (`P:log.vue:3`); toolbar "Search"-type fields, "Keywords (any)" (`P:log.vue:8`), "System or colony" (`:9`), "Event types" (`C:log/LogTypeFilter.vue:5`), "Presets" (`C:log/LogPresets.vue:4`), the Options menu (`P:log.vue:12-33`), the stat tiles (`P:log.vue:33`). The toolbar drives Timeline and Events; the Archive switch in Options decides whether the Archive panel exists.

### 3.3.1 Panel "Pinned" (`C:log/PinnedPanel.vue:2`)

| aspect | content |
|---|---|
| proposed topic / anchor | `log.pinned`; anchor on the panel head (`C:log/PinnedPanel.vue:4`). |
| intended use | Return to the events worth watching and see whether the open save still holds them (`data-summary`: "Review copies of events pinned on this branch"). |
| real controls | Per pin: open the event, an editable note, "Unpin". The pin is made from the Events panel (pin button). |
| inputs and sources | Pins stored in settings under the campaign, race and branch (`U:event-pins.js:1`); state compared with the open save window (`U:event-archive.js` `readLogWindow`, `rowCounts`). |
| data states | populated ("N on this branch"); empty (no pins; the panel is drawn); unavailable: "Pins are unavailable: {reason} Nothing is written to them until they can be read." (`C:log/PinnedPanel.vue:6`); per-pin state text from PIN_STATES (observed, missing, ...); cap: MAX_PINS 500 (stated nowhere). |
| page context needed | Created from the Events panel; the pin button state (`P:log.vue:86`) belongs to Events. Pin states depend on the open save and archive (S-10, S-11). |
| shared explanations | S-10, S-11. |
| tooltip surfaces | None of its own; Events pin button T-log-3 (`pinTitle`). |


**Bottom text** (`C:log/PinnedPanel.vue:27-30`, 6 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `components/log/PinnedPanel.vue:28` | "Use it to return to the events worth watching and to see whether the open save still holds them." | B | card body `log.pinned` | Purpose of Pinned. |
| 2 | `components/log/PinnedPanel.vue:28` | "A pin holds a copy, so the event stays readable after the save no longer holds it." | D | card detail `log.pinned` | Verified: a pin stores a copy of its fields and names (U:event-pins.js:3). |
| 3 | `components/log/PinnedPanel.vue:28` | "Each pin shows whether the open save still holds the event, carries a note of its own and can be unpinned." | B | card body `log.pinned` | Instruction: each pin shows the open-save state (PIN_STATES), a note, and an Unpin control. |
| 4 | `components/log/PinnedPanel.vue:28` | "A pin finds its event by its content (the time, type, message and places), never by its place in the save." | D | card detail `log.pinned` | Verified: a pin is found by a fingerprint of its increment and fields, pinKey (U:event-pins.js:48), never by position. |
| 5 | `components/log/PinnedPanel.vue:28` | "One pin covers a group of identical events." | D | card detail `log.pinned` | Verified: a group of identical rows is covered by one pin with a count (U:event-pins.js withPin). |
| 6 | `components/log/PinnedPanel.vue:28` | "A pin on this branch is shown only with this campaign and race, and a branch forked later starts with the pins of the events that had happened by the fork." | D* | card detail `log.pinned`, corrected wording | Verified: pins are stored per campaign, race and branch (U:event-pins.js:1); a later fork is seeded once from the parent with the events that had ended by the fork (seededPins, U:event-pins.js:92). Unstated cap: MAX_PINS = 500 per branch (U:event-pins.js:11, PinLimit); it should be visible where the pin button disables (pinTitle, P:log.vue:86). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `components/log/PinnedPanel.vue:6` | "Pins are unavailable: {{ unavailable }} Nothing is written to them until they can be read." | V | stays visible (this panel) | Unsupported-state notice; stays visible. |
| `components/log/PinnedPanel.vue:4` | "{N} on this branch" | V | stays visible (this panel) | Visible count. |


### 3.3.2 Panel "Event archive" (`C:log/ArchivePanel.vue:2`; drawn only while the archive option is on, `P:log.vue:37`)

| aspect | content |
|---|---|
| proposed topic / anchor | `log.archive`; anchor on the panel head (`C:log/ArchivePanel.vue:3`). |
| intended use | Look back past what the open save holds by listing the archive in its place (`data-summary`: "Review the game-log events recorded on this branch"). |
| real controls | "List" toggle: "This save" / "Archive" (disabled until a record exists); tiles "Events kept", "Observed", "Conflicts" and the cut tile ("Complete from"); sections "Observed spans", "Gaps", "Conflicts", "Failed captures", "Last captures" (`C:log/ArchivePanel.vue:25-55`). |
| inputs and sources | The archive record per branch (`U:event-archive.js`); cap from the Options caption (`P:log.vue:25`, `eventCap`). |
| data states | populated; empty: "Nothing is recorded for the race on this branch yet. The open save is recorded when the app next reads it." (`C:log/ArchivePanel.vue:15`); unavailable: "The archive is unavailable: {reason}. Nothing is written to it until it can be read." (`:14`); the cut tile when the oldest events were dropped; conflicts tile "Kept, never deleted". |
| page context needed | Exists only while the Options switch "Keep an event archive" is on (page-level control, PC-5); its list-source toggle changes what Events and the Timeline show (S-11). |
| shared explanations | S-10, S-11. |
| tooltip surfaces | None. |


**Bottom text** (`C:log/ArchivePanel.vue:63-66`, 6 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `components/log/ArchivePanel.vue:64` | "Use it to look back past what the open save still holds by showing the archive in its place." | B | card body `log.archive` | Purpose of the Archive panel (shown only while "Keep an event archive" is on). |
| 2 | `components/log/ArchivePanel.vue:64` | "Each branch has its own archive." | D | card detail `log.archive` | Verified: the archive is stored per branch (U:event-archive.js). |
| 3 | `components/log/ArchivePanel.vue:64` | "It inherits its parent's records up to the fork and is never merged afterwards." | D | card detail `log.archive` | Verified: a branch inherits its parent's records up to the fork and never merges after (U:event-archive.js lineage). |
| 4 | `components/log/ArchivePanel.vue:64` | "A save holds the log its own retention left, and the archive keeps every row its captures read of it." | W | delete (wrong); replacement in evidence | WRONG at the cap. The archive keeps what its captures read, up to a cap, and what a cut (the cap or a clear) removed stays removed (merge comment, U:event-archive.js:286-288; record.cut, shown as the Complete from tile in C:log/ArchivePanel.vue); so it does not keep every row its captures read. Game-master-only rows are stored with a flag (EVENT_FIELDS includes SMOnly, U:event-archive.js:26) while the Events list SQL excludes them (P:log.vue:1011): see Q-03. Card replacement: "The archive keeps what its captures read, up to its cap; the oldest events are dropped first." |
| 5 | `components/log/ArchivePanel.vue:64` | "Events outside the observed spans are unknown, and an empty interval inside a span was observed and had no events." | V | stays visible (this panel) | Unknown-never-0 for unobserved time; governs interpretation. Stays visible. **Shared with:** Diagnostic panel sentences 5 and its "unknown" versus "none observed" counts (`U:log-diagnostics.js:67`) (S-11). |
| 6 | `components/log/ArchivePanel.vue:64` | "Pinned and new marks follow the same rules in the archive, and pins are still compared with the open save." | D | card detail `log.archive` | Verified: pins and the New marks follow the same rules in archive mode (P:log.vue source switch). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/log.vue:25` | "Records the race's events on this branch, so the ones a later save no longer holds stay readable. Up to {{ count(eventCap) }} events are kept, about {{ capSize }} as stored (an estimate). Switching it off keeps what was recorded." | V* | stays visible (this panel), corrected wording | Options caption for "Keep an event archive". Cap and estimate stay visible. Incomplete: does not say the oldest events are dropped at the cap (`record.cut`, Complete from tile). |
| `pages/log.vue:26` | "{{ archiveMessage }}" | V | stays visible (this panel) | Generated alert in the Options menu; stays visible. |
| `components/log/ArchivePanel.vue:14` | "The archive is unavailable: {reason}. Nothing is written to it until it can be read." | V | stays visible (this panel) | Unsupported-state notice. |
| `components/log/ArchivePanel.vue:15` | "Nothing is recorded for the race on this branch yet. The open save is recorded when the app next reads it." | V | stays visible (this panel) | Empty state. |
| `components/log/ArchivePanel.vue:20` | "Kept, never deleted / No later save contradicts ... (conflicts tile)" | V | stays visible (this panel) | Generated; data-quality status. |


### 3.3.3 Panel "Diagnostic" (`C:log/DiagnosticPanel.vue:2`)

| aspect | content |
|---|---|
| proposed topic / anchor | `log.diagnostic`; anchor on the panel head (`C:log/DiagnosticPanel.vue:3-4`). |
| intended use | Review the logged events, coverage and in-game checks for a stalled short interval (`data-summary`: "Review recent fire and boarding events in the game log"). |
| real controls | Fold button (aria-labels "Hide the checklist" / "Show the checklist", `C:log/DiagnosticPanel.vue:4`), "Window" select (`WINDOWS`), the hand switch (`diagnosticHand` sync), the decision flag (`decision`, `decided`), verdict text, event chips. |
| inputs and sources | Race game log, hidden event types, the save's event table, ships, fleets and boarding parties (`INPUT_LABELS`, `C:log/DiagnosticPanel.vue:93`); `U:log-diagnostics.js`. |
| data states | observed, partial, unavailable (`STATE_TEXT`); verdicts found, absent and unavailable (`VERDICT_TEXT`, `U:log-diagnostics.js:46-53`); count text "unknown" or "none observed" (`:67`); pending while the diagnosis is not current. |
| page context needed | Reads the page's diagnostic window and hand state (`P:log.vue` `diagnosticWindow`, `diagnosticHand`); not driven by the toolbar filters (not verified). |
| shared explanations | S-10, S-11. |
| tooltip surfaces | 2 provenance mark sites. |


**Bottom text** (`C:log/DiagnosticPanel.vue:79-82`, 6 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `components/log/DiagnosticPanel.vue:80` | "Review the logged events, coverage and in-game checks for a stalled short interval." | B | card body `log.diagnostic` | Purpose of the Diagnostic panel (C:log/DiagnosticPanel.vue:79). |
| 2 | `components/log/DiagnosticPanel.vue:80` | "These are evidence, not a diagnosis, and a cause remains unknown unless the player records one." | V | stays visible (this panel) | Limitation: evidence, not a diagnosis. Stays visible. |
| 3 | `components/log/DiagnosticPanel.vue:80` | "The window ends at the open save's newest increment." | D | card detail `log.diagnostic` | Verified: the window ends at the open save's newest increment (U:log-diagnostics.js window constants). |
| 4 | `components/log/DiagnosticPanel.vue:80` | "Partial means it includes a gap, an increment that may still change or a failed read." | V | stays visible (this panel) | Definition of the Partial state label; governs interpretation. Stays visible. |
| 5 | `components/log/DiagnosticPanel.vue:80` | "Only observed events are listed, so others may exist." | V | stays visible (this panel) | Limitation: only observed events are listed. Stays visible. **Shared with:** Archive panel sentence 5 (S-11). |
| 6 | `components/log/DiagnosticPanel.vue:80` | "Each event carries the state of its own increment." | D | card detail `log.diagnostic` | Verified: each event carries the state of its own increment (U:log-diagnostics.js). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `utilities/log-diagnostics.js:48-49` | "fire or boarding event(s) observed in this window. They are rows the game wrote and do not show why an interval stalls." | V | stays visible (this panel) | Verdict text; "never worded as safe or as nothing having happened" (`:45`). Stays visible. |
| `utilities/log-diagnostics.js:51` | "None of the watched event types was found in the observed part of this window. The log keeps only what the game wrote, so this says nothing about the game beyond the log." | V | stays visible (this panel) | Absent verdict; unknown-never-0 wording. Stays visible. |
| `utilities/log-diagnostics.js:52` | "Unknown. No read of the log covers this window, so nothing can be said of it." | V | stays visible (this panel) | Unavailable verdict. Stays visible. |
| `utilities/log-diagnostics.js:43` | "Observed / Partial / Unavailable" | V | stays visible (this panel) | State chips (STATE_TEXT). |
| `utilities/log-diagnostics.js:56-65` | "REASON_TEXT (what makes a window partial)" | V | stays visible (this panel) | Generated reasons. Stay visible. |
| `utilities/log-diagnostics.js:70` | "Hidden in the game's Events window / Not in this save's event table" | V* | stays visible (this panel), corrected wording | Chip texts (MARK_TEXT). The first is the same notion as the Events panel label "Hidden in the game" with different wording (S-10). |


### 3.3.4 Panel "Timeline" (`P:log.vue:41`)

| aspect | content |
|---|---|
| proposed topic / anchor | `log.timeline`; anchor on the panel head (`P:log.vue:42`). |
| intended use | Find busy periods and narrow the list to one month (`data-summary`: "Track game-log event counts by month"). |
| real controls | "From" and "Through" (date fields), "Month" select, the bar chart (click a bar). |
| inputs and sources | Counts per game month from the same event rows as the Events panel after search, keywords, place, "Only custom-coloured events" and types, before the date filter (`P:log.vue:451`, `:474-478`). |
| data states | populated; empty: "No events to chart." (`P:log.vue:53`); validation: "From is later than Through." (`:56`); loading and error: page `load-state`. |
| page context needed | All counts follow the toolbar filters and the Options menu (PC-5); the chart aria label (`P:log.vue:49`) is the only text for the canvas. |
| shared explanations | S-11 (list source), S-12 (toolbar filters shared with Events). |
| tooltip surfaces | T-log-9 (chart aria label and Chart.js hover tooltip). |


**Bottom text** (`P:log.vue:54-57`, 5 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/log.vue:55` | "Use it to find busy periods and narrow the list below to one month." | B | card body `log.timeline` | Purpose of Timeline (P:log.vue:41-57). |
| 2 | `pages/log.vue:55` | "Click a month to select it, or click it again to clear the dates." | B | card body `log.timeline` | Instruction: the Month select and the bar click both set the From and Through dates (selectMonth, P:log.vue:739-740). |
| 3 | `pages/log.vue:55` | "Counts follow the search, place, and types, before the date filter." | D* | card detail `log.timeline`, corrected wording | Corrected: chart counts follow the search text, the Keywords, the System or colony place, "Only custom-coloured events" and the types (P:log.vue:451, :474-478), not only "search, place, types". They ignore the date filter (P:log.vue:744 applies dates to the list only). |
| 4 | `pages/log.vue:55` | "Dates are game dates, and both ends are included." | D | card detail `log.timeline` | Verified: filter is inclusive, event.Day >= dateFrom and <= dateTo (P:log.vue:744). |
| 5 | `pages/log.vue:56` | "dateTo' class='error--text'>From is later than Through." | V | stays visible (this panel) | Validation message, generated; stays visible (v-if From later than Through, P:log.vue:56). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/log.vue:49` | "Events per game month. Click a bar to filter to that month." | P | pending design | Chart aria label (canvas text alternative); the click instruction is available only to assistive tech and in the footer today. |
| `pages/log.vue:53` | "No events to chart." | V | stays visible (this panel) | Empty state. |


### 3.3.5 Panel "Events" (`P:log.vue:60`)

| aspect | content |
|---|---|
| proposed topic / anchor | `log.events`; anchor on the panel head (`P:log.vue:61`). |
| intended use | Pick out new and important events among the rows, newest first (`data-summary`: "Review game-log events from newest to oldest"). |
| real controls | The row list (click a message to open the detail dialog), expandable daily-repeat groups, "Pin this event" / "Unpin this event", "Hide {type} events", "Last look" divider; toolbar controls and Options of the page. |
| inputs and sources | FCT_GameLog, DIM_EventType, FCT_EventColour, FCT_Population, FCT_Star, FCT_SystemBody, FCT_RaceSysSurvey (`P:log.vue` queries; the SQL excludes game-master-only rows, `coalesce(L.SMOnly,0)=0`, `:1011`); archive rows when listing from the archive; visit state `U:log-visit.js`. |
| data states | populated; filtered-empty: "No events match these filters."; empty: "The race has no events in the save." / "The archive holds no events of the race."; pending: "Reading the archive." (all `P:log.vue:98`); first visit marker "First visit" (`:65`); "Last look" divider text (`:70`); loading and error: page `load-state`. |
| page context needed | Needs the toolbar (Keywords, System or colony, Event types, Presets) and Options to be intelligible (PC-5); "Hide {type} events" writes to the type filter. |
| shared explanations | S-10, S-11, S-12. |
| tooltip surfaces | T-log-1 to T-log-6 (`P:log.vue:76-87`, `:107`, `:108`), T-log-7 and T-log-8 (LogPresets, toolbar). |


**Bottom text** (`P:log.vue:99-102`, 7 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/log.vue:100` | "Use it to pick out new and important events among the rows." | B | card body `log.events` | Purpose of Events (P:log.vue:60-100). |
| 2 | `pages/log.vue:100` | "Rows keep the race's custom alert and text colours." | B | card body `log.events` | Rows keep the race's colours; instruction-level fact. |
| 3 | `pages/log.vue:100` | "Click a message to read it in full, expand a daily repeat to read each message, or pin an event to keep it in the Pinned panel." | B | card body `log.events` | Instruction for the row actions: message click, expand daily repeat, pin button (P:log.vue:86). Collapse groups key on Day, event type and isNew (P:log.vue:574). |
| 4 | `pages/log.vue:100` | "'New' compares the game time of an event with the end of the newest increment that the previous visit to this page saw on this branch." | D | card detail `log.events` | Verified: U:log-visit.js (New compares event time with the end of the newest increment the earlier visit saw on this branch). |
| 5 | `pages/log.vue:100` | "The first visit to a branch inherits what its parent saw up to the fork." | D | card detail `log.events` | Verified: a first visit to a branch inherits the parent's view up to the fork (U:log-visit.js). |
| 6 | `pages/log.vue:100` | "{{ depthText }} A row of a type the race hid in the game's Events window carries Hidden in the game; the log keeps the row either way." | D* | card detail `log.events`, corrected wording | Mixed. {{ depthText }} is generated visible data ("The save holds N events ...") and moves out of the footer to the Events head, stays visible. The Hidden in the game sentence is a label definition; the label itself is visible but its meaning sits in a hover-only title (hiddenTitle, P:log.vue:78, :108; constant P:log.vue:162-165). **Shared with:** Diagnostic panel uses its own chip "Hidden in the game's Events window" (`U:log-diagnostics.js:70` MARK_TEXT) for the same notion: two wordings (S-10). |
| 7 | `pages/log.vue:100` | "A type the game flags as interrupting carries (I), read from the open save." | D | card detail `log.events` | Definition of the (I) mark; its meaning is a hover-only title (interruptTitle, P:log.vue:76, :107) read from the open save. **Shared with:** Event detail dialog repeats the (I) mark (`P:log.vue:107`), which is not a panel (S-10). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/log.vue:19` | "The same type on one game day folds into an expandable row. No message is removed." | V | stays visible (this panel) | Options caption for "Collapse daily repeats". Verified: groups key on Day, event type and isNew (`P:log.vue:574`); stays with the control. |
| `pages/log.vue:21` | "Types with a colour entry in the race's game settings, including black." | V | stays visible (this panel) | Options caption for "Only custom-coloured events"; stays with the control. |
| `pages/log.vue:62-64` | "{count} of {count} / from the archive / Newest first / {N} rows before expanding repeats / First visit" | V | stays visible (this panel) | Generated head captions; visible data. |
| `pages/log.vue:70` | "Last look: Older events below / No newer events in this view" | V | stays visible (this panel) | Generated divider; visible data. |
| `pages/log.vue:91` | "{N} {type} messages on {day}. Click to collapse. / Click to expand." | V | stays visible (this panel) | Generated group-row text; visible instruction in the row itself. |
| `pages/log.vue:98` | "Reading the archive. / No events match these filters. / The archive holds no events of the race. / The race has no events in the save." | V | stays visible (this panel) | Pending, filtered-empty and empty states (state card candidates). |
| `pages/log.vue:162` | "The race hid this event type in the game's Events window; the log keeps the row." | P | pending design | HIDDEN_TITLE; hover-only on the "Hidden in the game" label (T-log-2, T-log-6). |
| `pages/log.vue:165` | "The game flags this event type to interrupt the player; the flag is read from the open save." | P | pending design | INTERRUPT_TITLE; hover-only on the (I) mark (T-log-1, T-log-5). |
| `components/log/LogTypeFilter.vue:27` | "Choose or clear a whole category with its box. Types the app does not know are listed under Other." | V | stays visible (this panel) | Menu caption of the type filter (toolbar control, PC-5). |
| `components/log/LogPresets.vue:8` | "A preset keeps the keywords and the event types selected now. Applying one replaces both; the search, place and dates stay as they are, and types no category lists stay shown." | V | stays visible (this panel) | Menu caption of Presets (toolbar control, PC-5); verified against `applyPreset`. |
| `components/log/LogPresets.vue:30` | "No presets are saved." | V | stays visible (this panel) | Empty state. |

## 3.4 `/technologies`

Page-level elements (PC-1, PC-6): `load-state` (`P:technologies.vue:17`), the view toggle ("Fields", "Lines", "Path" from `viewOptions`, `P:technologies.vue:6-10`), "Search technologies" (not on Path, `:13`), four `v-alert` notices and the stat tiles (`P:technologies.vue:20-33`). The page has no bottom text; its only bottom text is the Path graph card.

Views are mutually exclusive (`shownView`); a "panel" below is a view's card or expansion panel. Whether the five Fields expansion panels are five sections or one Fields section is pending design (question PC-6).

### Page strings (alerts)

| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/technologies.vue:21` | "The race has {{ count }} starting tech points left. The game's Research tab can spend them on techs instantly." | V* | stays visible (this panel), corrected wording | Count is verified: FCT_Race.StartTechPoints read (`U:research.js:632`). The second sentence (instant spending in the game's Research tab) is NOT verifiable in code or docs found (question Q-02). Wording shown as a hypothetical until settled; stays visible either way. |
| `pages/technologies.vue:24` | "The starting tech points left are not stored, so whether any can be spent is unknown." | V | stays visible (this panel) | Unknown-never-0 notice; stays visible. |
| `pages/technologies.vue:27` | "{{ noResearchWords }}" | V | stays visible (this panel) | Generated from `NO_RESEARCH_WORDS` (`U:research-data.js`); the race may not start research projects. Stays visible. |
| `pages/technologies.vue:30` | "The save does not say whether the race may start research projects, so its idle labs are reported as for any race." | V | stays visible (this panel) | Unsupported-state notice; stays visible. |


### 3.4.1 Panel "Technologies matching the search" (`C:research/FieldsView.vue:22`; Fields view, only while a search is typed)

| aspect | content |
|---|---|
| proposed topic / anchor | `technologies.search-matches`; anchor on the panel head (`C:research/FieldsView.vue:23`). |
| intended use | Review technologies whose names match the search across all fields, with status and remaining cost (`data-summary`). |
| real controls | "Search technologies" (page-level), table sort, tech links; "Showing the first {MATCH_LIMIT}" notice. |
| inputs and sources | FCT_TechSystem, FCT_RaceTech, FCT_ResearchProject, FCT_ResearchQueue via `U:research-data.js` and `U:research.js` `evaluateResearch`. |
| data states | populated; filtered-empty: the match table is empty (empty text not located in the template); insufficient: remaining cost dash with mark; truncated: "Showing the first {N}" (`:25`); loading and error: page `load-state`. |
| page context needed | Exists only through the page search field (PC-6). |
| shared explanations | S-01, S-13. |
| tooltip surfaces | Provenance marks on remaining cost (part of the 12 on FieldsView). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `components/research/FieldsView.vue:25` | "Showing the first {{ MATCH_LIMIT }}" | V | stays visible (this panel) | Cap notice; stays visible. |
| `components/research/FieldsView.vue:33` | "{{ item.line }} · {{ item.category }}" | V | stays visible (this panel) | Visible data (line and category). |


### 3.4.2 Fields view: field rail, field summary and five expansion panels (`C:research/FieldsView.vue:3`, `:46`, `:49-170`)

Rail (md and wider; a "Field" select below md, `:4`): each field shows its abbreviation, name, "N now" (`:11`), a two-colour meter and "N of N researched" (`:16`). The field summary line (`:46`) reads "{N} researched, {N} available, {N} running, {N} queued" (`fieldSummary`, `:247-250`).

| aspect | content |
|---|---|
| proposed topics / anchors | `technologies.in-progress` (header `:51`), `technologies.available` (`:90`), `technologies.waiting` (`:115`), `technologies.researched` (`:142`), `technologies.out-of-reach` (`:157`); a rail anchor `technologies.field-rail` is not proposed: the meter semantics are a candidate for the shared status vocabulary (S-13). |
| intended use | In progress: running and queued projects with the lab, scientist and landing time. Available now: techs that can be started, with the free scientists note. Waiting on a prerequisite: techs behind an unresearched prerequisite, with path cost and steps. Researched: done techs. Out of reach: techs the race cannot research. |
| real controls | Field rail buttons or "Field" select; panel headers (expand, multiple); tech links (select a tech for the Path view); colony and commander page links. |
| inputs and sources | As the search-matches panel plus FCT_Commander, FCT_CommanderBonuses (scientists), FCT_Population, FCT_PopulationInstallations (labs), FCT_PausedResearch, FCT_EligibleProjects, FCT_AncientConstruct (`P:technologies.vue` queries). |
| data states | populated; empty: "No project is running in this field." (`:55`); unavailable: "Pause not stored", "RP left not known" dashes with marks; blocked: "Not researchable: {reason}" (`:125`, `:166`); insufficient: scientistNote "Research bonus on record" variants; loading and error: page `load-state`. |
| page context needed | The selected field comes from the rail (page-level selection, PC-6); the Path view is entered from a tech link. |
| shared explanations | S-01, S-13; the "banked" and "saved" points wording appears in Fields and the Path facts card ("Saved points"). |
| tooltip surfaces | T-tech-1 (`:12` meter title, hover-only unique), 12 provenance mark sites, 2 page links. |


**Strings of the five panels**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `components/research/FieldsView.vue:46` | "{{ fieldSummary }}" | V | stays visible (this panel) | Visible data. |
| `components/research/FieldsView.vue:55` | "No project is running in this field." | V | stays visible (this panel) | Empty state of In progress. |
| `components/research/FieldsView.vue:61` | "{{ pausedLabel(project) }} (Pause not stored / Paused / No scientist)" | V | stays visible (this panel) | Generated status caution with mark. Stays visible. |
| `components/research/FieldsView.vue:69` | "{{ N }} of {{ N }} RP left" | V | stays visible (this panel) | Visible data. |
| `components/research/FieldsView.vue:94` | "{{ scientistNote }} (e.g. 'No free scientist specialises in this field; any free scientist can run a project at their plain Research bonus.' / 'The best, X, adds N% (N% on a project here) and can run N labs.')" | V | stays visible (this panel) | Generated note of Available now (`FieldsView.vue:257-275`). Verified: in-field bonus counts 4 x bonus - 3 (`U:commanders.js:756`). Operational; stays visible. The "plain Research bonus" clause omits the Research Administration limit (not wrong, incomplete). |
| `components/research/FieldsView.vue:99` | " · free with its prerequisite" | D | card detail `technologies.out-of-reach` | Meaning of an automatic tech; the same notion is the slim square in the Lines view (S-13). Verified: `tech.automatic` (`U:research.js` `buildLines`). |
| `components/research/FieldsView.vue:104` | "{{ points(item.banked) }} banked of {{ count(item.cost) }}" | V | stays visible (this panel) | Visible data. |
| `components/research/FieldsView.vue:124` | "{{ item.saved }} ('N saved of N' / 'Saved points not ...')" | V | stays visible (this panel) | Visible data from saved research points. |
| `components/research/FieldsView.vue:125` | "Not researchable: {{ item.notResearchable }} ('Found only in ancient ruins' / 'A prerequisite is not researched')" | V | stays visible (this panel) | `NOT_RESEARCHABLE_REASONS` (`U:research.js:145`). Stays visible. |
| `components/research/FieldsView.vue:135` | "{{ item.steps }} step(s)" | V | stays visible (this panel) | Visible data. |
| `components/research/FieldsView.vue:161` | "Techs the race has no way to research: found only in ruins, owned by another empire, or behind a technology the game doesn't provide. A tech with points saved from cancelled research stays in the game's list even so, and is shown here with those points, marked not researchable." | V* | stays visible (this panel), corrected wording | Caption of Out of reach. Incomplete: `BLOCK_REASONS` has four reasons (ruin, foreign, no-prerequisite, prerequisite that cannot be researched; `U:research.js:137-142`); the fourth is missing. Second sentence (saved points stay in the game's list) verified by `inList` and `hasSaved` (`FieldsView.vue:415`). Stays visible: it governs reading the panel. |


### 3.4.3 Panel "Lines" (`C:research/LinesView.vue:11`; one card per field)

| aspect | content |
|---|---|
| proposed topic / anchor | `technologies.lines`; one anchor on the panel head inside the field loop (`C:research/LinesView.vue:12`); loop instances of one anchor id are pending design. |
| intended use | Review the field's upgrade lines, their levels and the next technology in each line (`data-summary`). |
| real controls | Search (page-level), each square ("pip") is a button selecting a tech; the legend; "Every level researched" text. |
| inputs and sources | `buildLines` in `U:research.js:327-350` (sorts levels by `a.cost - b.cost`, so an unstored cost sorts as 0). |
| data states | populated; filtered-empty: "No line matches." (`:33`); insufficient: "cost not known" in the pip title; loading and error: page `load-state`. |
| page context needed | Search is page-level (PC-6). |
| shared explanations | S-13 (legend shared with Path; statuses shared with Fields). |
| tooltip surfaces | T-tech-2 (`:22` pip title and aria-label = name, status, cost; hover-only unique cost and name). |


**Strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `components/research/LinesView.vue:9` | "A line is one kind of upgrade: each square is a level, cheapest first. A slim square comes free with the level before it." | B | card body `technologies.lines` | Usage prose (instruction). Verified: slim pip = `.auto` (9 px) = `tech.automatic`; levels sorted cheapest first, where an unstored cost sorts as 0, contradicting the comment at `U:research.js:327` ("no stored cost last"); the caption stays correct for stored costs. |
| `components/research/LinesView.vue:5-6` | "{{ item.label }} (legend: Researched, In progress, Queued, Available, Locked, Out of reach)" | V | stays visible (this panel) | Visible legend (`STATUS_LABELS`, `U:research.js:150-157`). Shared with Path (S-13). |
| `components/research/LinesView.vue:14` | "{{ N }} line(s)" | V | stays visible (this panel) | Visible data. |
| `components/research/LinesView.vue:19` | "{{ done }} of {{ total }} · now {{ name }}" | V | stays visible (this panel) | Visible data. |
| `components/research/LinesView.vue:27` | "{{ nextNote(line.next) }} (Running, N RP left / Running, RP left not known / Queued, N RP ...)" | V | stays visible (this panel) | Generated status text with mark. Stays visible. |
| `components/research/LinesView.vue:29` | "Every level researched" | V | stays visible (this panel) | Visible data. |
| `components/research/LinesView.vue:33` | "No line matches." | V | stays visible (this panel) | Filtered-empty state. |


### 3.4.4 Path view: four cards (`C:research/PathView.vue`)

Target control: "Technology" autocomplete (`:4`).

**Panel "Technology facts"** (`:17`, no `data-summary`, no bottom text): name, status chip, field, type, category, the description (`tech.description`), the blocked reason (`blockText`, `BLOCK_REASONS`), facts "Cost", "RP to research it" / "RP left on this project", "RP to get there" (note "N steps, prerequisites included"), "With every lab on it" (note "at N RP a year, if one scientist could run the ..."), "Saved points", "Opens" (note "technology" / "technologies" or "technology not yet researched"); at most four facts are shown (`facts.slice(0, 4)`, `:191`), so a fifth is dropped silently. Topic `technologies.path-facts` (anchor on the card, `:17`). Data states: no tech chosen (the cards are `v-if="tech"`); cost unknown: dash with unavailable mark; blocked: reason text. Strings: all generated, stay visible. The facts-slice truncation is recorded as a finding for the owner of the page (Q-09), not an explanation.

**Panel "Prerequisites graph"** (`:37`) `technologies.path-graph`, anchor on the card head (`:38`). Cytoscape canvas: legend (`:40-42`, five statuses), nodes labelled inside the canvas, click a node to open it, scroll to zoom, drag to move. The canvas has `role="img"` with an aria label; node labels are not reachable by screen reader or keyboard. Bottom text below.

| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `components/research/PathView.vue:46` | "Use it to find which prerequisites are still missing and to open any of them." | B | card body `technologies.path-graph` | Purpose of the graph. |
| 2 | `components/research/PathView.vue:46` | "An arrow runs from a prerequisite to what it unlocks." | B | card body `technologies.path-graph` | Arrow direction (prerequisite to what it unlocks), cytoscape edge config in C:research/PathView.vue. **Shared with:** The Lines view legend and the Path legend show the same five statuses (S-13); the arrow rule is only here. |
| 3 | `components/research/PathView.vue:46` | "The leftmost researched boxes are those the race already holds; click any box to look at that technology." | B | card body `technologies.path-graph` | Instruction: leftmost researched boxes; click a box to look at it. |
| 4 | `components/research/PathView.vue:46` | "Scroll to zoom, drag to move." | B | card body `technologies.path-graph` | Instruction: scroll to zoom, drag to move. Canvas gestures are discoverable only here today. |


**Panel "Research in this order"** (`:51`) `technologies.path-order`, anchor `:52`: the remaining prerequisites in research order, each "N RP" or a dash with mark. No bottom text. **Panel "Opens"** (`:67`) `technologies.path-opens`, anchor `:68`: the technologies the selected one unlocks, each with a note (`step.note`). No bottom text. Neither panel has an empty text located in the template.

| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `components/research/PathView.vue:25` | "{{ blockText }} ('Only found in ancient ruins' / 'Another empire's technology' / 'Needs a technology the game does not provide' / 'Needs a technology that cannot be researched')" | V | stays visible (this panel) | `BLOCK_REASONS` (`U:research.js:137-142`), all four; stays visible. |
| `components/research/PathView.vue:31` | "{{ fact.note }}" | V | stays visible (this panel) | Generated fact notes (above). Visible data. |
| `components/research/PathView.vue:60` | "{{ N }} RP / dash with mark" | V | stays visible (this panel) | Visible data. |
| `components/research/PathView.vue:75` | "{{ step.note }}" | V | stays visible (this panel) | Visible data. |


## 3.5 `/designed-tech`

Page-level elements (PC-1, PC-7): `load-state` (`P:designed-tech.vue:4`), the Category list with counts (`:9-15`), "Search" (`:20`), the Filters menu (`:26-41`), the focus alert (`:44`), the stat tiles. The category chosen drives all three panels and decides whether Compare (two or more picked) and Missile hit chance (missile category) appear.

### 3.5.1 Panel "Components table" (`P:designed-tech.vue:48`)

| aspect | content |
|---|---|
| proposed topic / anchor | `designed-tech.table`; anchor on the panel head (`P:designed-tech.vue:49`). The per-column explanations are the 53 hint strings; a single anchor per header cannot be placed through the `th` slot loop without per-column ids: the structure of hint anchors is pending design (see Q-DT-1 and section 4). |
| intended use | Find which known designs are in use and which are not, and pick designs to compare (`data-summary`: "Review known component designs in the selected category and their figures"). |
| real controls | Category list, "Search", "Filters" (Hide obsolete, Hide commercial, Hide civilian, Unused only, Per hull space figures, Reset filters), sortable column headers, row expander (classes that mount it), "Compare {name}" checkbox (max three, `MAX_COMPARE`), link to the planner. |
| inputs and sources | FCT_ShipDesignComponents, FCT_MissileType, FCT_Species, FCT_RaceTech, FCT_ClassComponent, FCT_ShipClass, FCT_Ship, DIM_ComponentType, DIM_ResearchCategories, DIM_Gases, FCT_Population, FCT_Race, FCT_TechSystem (`P:designed-tech.vue:704` and neighbours); figures by `U:designed-tech.js` (`augmentComponent`, `augmentMissile`, `cellOf`). |
| data states | populated; empty / filtered-empty: "No design matches the category, filters and search." (`P:designed-tech.vue:57`); no usage: "No class of the race mounts it." (`:121`); unknown cell: dash with a mark naming what is missing (`cellOf` `unknownCell`); stale link: v-alert (`:44`) "The design N named by the link is being checked against the save." / "... is a design of the race, and no row of this page holds it. Nothing is focused." (`focusNotice`, `:472-487`); loading and error: page `load-state`. |
| page context needed | Category and Filters are page-level; the table is the only panel that exists in every category. |
| shared explanations | S-14 with Compare and Missile hit chance; S-01. |
| tooltip surfaces | T-dt-1 (header `v-tooltip`, 196 column slots, 53 hints), T-dt-2 (cell `:title`), 13 provenance mark sites, 2 page links. |


**Bottom text** (`P:designed-tech.vue:126-129`) is dynamic: `{{ ruleNote }}` (the constant `RULE_NOTE`, `:242`, 9 sentences) and `{{ categoryNoteText }}` (`categoryNote`, `U:designed-tech.js:580-607`, 63 distinct sentences across 22 texts). The static footer counter in the dispatch map lists 0 sentences here.


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/designed-tech.vue:242` | "Use it to find which known designs are in use and which are not, and to pick designs to compare." | B | card body `designed-tech.table` | Purpose. |
| 2 | `pages/designed-tech.vue:242` | "The table lists the designs the race knows, which are the researched ones and the base components it starts with." | D | card detail `designed-tech.table` | Verified: rule `designedTech.count` (`U:designed-tech.js:39-46`). |
| 3 | `pages/designed-tech.vue:242` | "Used on counts the classes of the race that mount a component, obsolete classes included, and the ships of those classes still in service." | D | card detail `designed-tech.table` | Verified: rules `designedTech.usage` and `designedTech.inUse` (`:84-91`, `:48-55`). |
| 4 | `pages/designed-tech.vue:242` | "A component marked obsolete is only kept out of the design pickers." | D | card detail `designed-tech.table` | Game rule: a component marked obsolete is only kept out of design pickers. No code path in the page proves it; source is the game rules (Q-DT-2). |
| 5 | `pages/designed-tech.vue:242` | "Classes that mount it keep it." | D | card detail `designed-tech.table` | Game rule, same as above (Q-DT-2). |
| 6 | `pages/designed-tech.vue:242` | "Commercial means a component that is not a military system, and a jump drive counts only if it was built as a commercial drive." | D | card detail `designed-tech.table` | Verified: `isCommercial` = not a military system, or a jump drive with special function 2 (`U:designed-tech.js:609`). |
| 7 | `pages/designed-tech.vue:242` | "Civilian means a component made for a shipping line." | D | card detail `designed-tech.table` | Verified: Civilian = `ShippingLineSystem` (`U:designed-tech.js:620`). |
| 8 | `pages/designed-tech.vue:242` | "Baseline means a component from the base data every game starts with." | D | card detail `designed-tech.table` | Verified: Baseline = (FCT_ShipDesignComponents.GameID = 0), `P:designed-tech.vue:704`. |
| 9 | `pages/designed-tech.vue:242` | "One hull space is 50 tons." | D | card detail `designed-tech.table` | Verified: TONS_PER_HS = 50 (`U:design-rules.js:10`; rule `designedTech.tonnage` assumption). |


**Category notes** (`U:designed-tech.js:580-607`, shown under the table for the chosen category; rows give the category, the sentence and its disposition. All are explanation of derivation, so card detail by default; operational qualifiers inside them (estimated rules, unverified formulas) are listed in the evidence column).


| category | # | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| armour (1) | 1 | "A ship's armour takes its armour volume divided by the strength of the armour, in hull spaces, so strength per hull space is the strength itself and strength per BP is how much armour a build point buys." | D | card detail `designed-tech.table` | Game design rule (armour volume over strength); no code path in the page computes it (Q-DT-2). |
| active sensor (13) | 1 | "An active sensor sees a target of Resolution × 50 tons or larger out to its range; a smaller one only closer in." | D | card detail `designed-tech.table` | Verified: `sensorResolutionFactor` signature below resolution (`U:design-rules.js:1185`); resolution counted in hull spaces, 1 HS = 50 t. |
| active sensor (13) | 2 | "Strength is the sensor tech's strength per hull space times the size, so strength per hull space is the same at every size of one tech." | D | card detail `designed-tech.table` | Verified: strength = tech x size (`activeSensorDesign`, `U:design-rules.js:1198`). |
| active sensor (13) | 3 | "Range grows with the square root of strength, so range per hull space is not shown; a lower resolution sees smaller targets and a higher one holds its range on larger ones, so neither is better." | D | card detail `designed-tech.table` | Verified: range follows the square root of strength (`:1199`); no per-HS range column; resolution has no better side (better-side enumeration). |
| active sensor (13) | 4 | "Strength per BP prices the ECCM a design carries; under the current design rule electronic hardening adds nothing, and a design stored under an older rule shows the cost it was stored with." | D | card detail `designed-tech.table` | Verified: cost = uridium x ECCM cost factor, hardening only sets CTD (`:1201-1215`). "A design stored under an older rule shows the cost it was stored with": the Cost column prints the stored value (unverified against an old save). |
| missile fire control (24) | 1 | "A missile fire control has twice the range of an active sensor of the same strength and size." | D | card detail `designed-tech.table` | Verified: MISSILE_FIRE_CONTROL_RANGE_FACTOR = 2 (`U:design-rules.js:1149`). |
| missile fire control (24) | 2 | "Its range is for a target of Resolution × 50 tons or larger." | D | card detail `designed-tech.table` | Unsettled: the note says "Resolution x 50 tons", but for a missile target `missileFireControlSignature` compares the missile size in MSP with the resolution (`U:design-rules.js:1193-1194`) (Q-DT-3). |
| missile fire control (24) | 3 | "Strength per hull space and per BP are worked out as for an active sensor, and resolution has no better side." | D | card detail `designed-tech.table` | Verified: same design function as an active sensor; resolution has no better side. |
| passive sensors (34, 14; identical text) | 1 | "A passive sensor sees a signature out to √(sensitivity × signature) × 250,000 km." | D | card detail `designed-tech.table` | Verified: `passiveDetectionRange` = sqrt(sensitivity x signature) x 250,000 (`U:design-rules.js:1260`, `augmentComponent`). |
| passive sensors (34, 14; identical text) | 2 | "Sensitivity is the sensor tech's sensitivity per hull space times the size, so sensitivity per hull space is the same at every size of one tech." | D | card detail `designed-tech.table` | Verified: sensitivity = size x tech (`passiveSensorDesign`, `U:design-rules.js:1214`). |
| passive sensors (34, 14; identical text) | 3 | "Range grows with the square root of sensitivity, so range per hull space is not shown." | D | card detail `designed-tech.table` | Verified: range follows the square root; per-HS range not a column. |
| passive sensors (34, 14; identical text) | 4 | "Sensitivity per BP is the sensitivity over the stored cost of the sensor: under the current design rule electronic hardening does not raise it, and a design stored under an older rule shows the cost it was stored with." | D | card detail `designed-tech.table` | Verified: cost = round(sensitivity, 1); hardening does not change it (`passiveSensorDesign` comment). |
| engine (7) | 1 | "Engine power is the engine tech times its size times its thrust modifier, so power per hull space is the tech and the thrust modifier together." | D | card detail `designed-tech.table` | Verified: power = tech x size x thrust (`engineDesign`, `U:design-rules.js:41`). |
| engine (7) | 2 | "The explosion chance is 10% per point of thrust modifier, and the largest explosion is a quarter of its power." | D | card detail `designed-tech.table` | Verified: explosion chance = floor(thrust x 10), maximum explosion = floor(power / 4) (`:55-56`). |
| engine (7) | 3 | "An engine's cost is half its power, less with a thrust modifier under 1 and more with thermal signature reduction, so power per BP shows what a design pays for those." | D | card detail `designed-tech.table` | Verified: cost = power / 2 x thermal multiplier x (thrust under 1: thrust) with a floor of 5 (`:44-45`); the floor is not stated. |
| engine (7) | 4 | "Fuel per engine-power-hour rises with the thrust modifier and falls as the engine grows." | D | card detail `designed-tech.table` | Verified: fuel per EP-hour = fuel tech x thrust^2.5 x sqrt(10 / size) (`:43`, `THRUST_EXPONENT` 2.5). |
| reactor (5) | 1 | "Power per hull space is the power output over the size in hull spaces." | D | card detail `designed-tech.table` | Verified: power per HS = output / size (`derive MeasurePerHS`, `U:designed-tech.js`). |
| reactor (5) | 2 | "A designed reactor's output is its tech times its size times √size times its boost, so a larger reactor gives more per hull space." | D | card detail `designed-tech.table` | Game design rule (output = tech x size x sqrt(size) x boost); no code path (Q-DT-2). |
| reactor (5) | 3 | "Its cost is three times its output, so power per BP would not tell designed reactors apart and is not shown." | D | card detail `designed-tech.table` | Game design rule (cost = three times output); no code path (Q-DT-2). |
| magazine (42) | 1 | "Capacity per hull space is the magazine capacity over its size in hull spaces." | D | card detail `designed-tech.table` | Verified: capacity per HS = capacity / size (`MeasurePerHS`). |
| magazine (42) | 2 | "A magazine gives up capacity to its internal armour, which also adds cost; capacity per BP prices that." | D | card detail `designed-tech.table` | Game design rule (internal armour); no code path (Q-DT-2). |
| jump drive (22) | 1 | "A jump drive is commercial only if it is built as a commercial drive; any other kind is commercial when it is not a military system." | D | card detail `designed-tech.table` | Verified: `isCommercial` for type 16 (`U:designed-tech.js:609`). |
| jump drive (22) | 2 | "Capacity per hull space is the ship size the drive jumps per hull space of drive (the game's max ship size against drive size ratio)." | D | card detail `designed-tech.table` | Verified: a jump drive stores hull spaces shown in tons (rule `designedTech.measure`, verification "estimated": the unit table is the page's own). |
| jump drive (22) | 3 | "A drive's size grows more slowly than the ship it moves, so larger drives give more per hull space." | D | card detail `designed-tech.table` | Verified: `jumpDriveDesign` scaling (size / 20)^0.25 (`U:design-rules.js:196-200`). |
| missile (4) | 1 | "Total range is the first stage plus the second stage's own range; a second stage that has a stage of its own is not followed further." | D | card detail `designed-tech.table` | Verified: rule `designedTech.missileRange` (`U:designed-tech.js:211-218`), `TotalRange`. |
| missile (4) | 2 | "A missile is 2.5 tons per MSP." | D | card detail `designed-tech.table` | Verified: 2.5 t per MSP (rule `designedTech.tonnage`). |
| missile (4) | 3 | "A missile or species is not mounted on a class, so it has no Used on figures." | D | card detail `designed-tech.table` | Verified: rule `designedTech.inUse` (a missile type is never mounted). |
| missile (4) | 4 | "Warhead is the strength of all a missile's warheads together, so warhead per MSP and per BP rate the damage a missile carries by the magazine space and the cost it takes." | D | card detail `designed-tech.table` | Verified: Warhead, Warhead / MSP and Warhead / BP columns (`U:designed-tech.js:514-530`). |
| missile (4) | 5 | "A ship decoy's warhead is a signature, not damage, and has no such figure." | D* | card detail `designed-tech.table`, corrected wording | Contradicted for Compare: `augmentMissile` derives `WarheadPerMSP` and `WarheadPerCost` as 0 for a ship decoy (`U:designed-tech.js:668-669`); the table cell shows a dash (`cellOf` hides numeric 0), but `compareMarks` reads the raw value (`:937-940`) and neither column carries `skipZero`, so a decoy takes part as a real 0 (finding F-1). The note's "has no such figure" holds for the table only. |
| missile (4) | 6 | "The hit chance scenarios below the table set the missiles against a target speed, a missile jammer and a tactical modifier." | D | card detail `designed-tech.table` | Verified: the hit chance panel exists for the missile category (`C:missiles/MissileHitScenarios.vue`). |
| species (47) | 1 | "A species lives within its ideal value plus or minus its deviation, which is the range shown under each figure." | D | card detail `designed-tech.table` | Species columns not verified in this pass (Q-DT-2). |
| species (47) | 2 | "Temperatures are in °C, which is the Kelvin value minus 273." | D | card detail `designed-tech.table` | Verified: rule `designedTech.unitConversion` (Kelvin less 273). |
| species (47) | 3 | "A species has no better side in any figure." | D | card detail `designed-tech.table` | Verified: species columns carry no better side (better-side enumeration: Breathes, Gravity, Temperature, Oxygen, Max atmosphere). |
| category 43 | 1 | "Shots per hull space counts the whole mount: the cannon, its turret, its fire control and its sensor." | D | card detail `designed-tech.table` | Game design rule (shots per hull space of the whole mount); no code path (Q-DT-2). |
| cloak (41) | 1 | "A cloak rating is the share of a ship's signature that still shows under the cloak, so 0.07 hides 93% of it and a lower rating is better." | D | card detail `designed-tech.table` | Verified: lower cloak rating is better (better-side enumeration); the "0.07 hides 93%" example is arithmetic on a game rule; `cloakReduction` uses the rating of the last fitted cloak (`U:design-rules.js:1317`). |
| cloak (41) | 2 | "Ship size per hull space is the cloak tech's efficiency; a device's cost grows with the square of its size." | D | card detail `designed-tech.table` | Game design rule (efficiency, cost grows with the square of size); no code path (Q-DT-2). |
| launcher (3) | 1 | "A launcher's size is the missile size it takes times its size modifier, so missile size per hull space is one over that modifier." | D | card detail `designed-tech.table` | Game design rule (size = missile size x size modifier); no code path (Q-DT-2). |
| launcher (3) | 2 | "A box launcher (a modifier under 0.3) reloads only in a hangar deck." | D | card detail `designed-tech.table` | The 0.3 modifier boundary is in the note only; the column hint says "A launcher marked hangar only reloads in a hangar deck" (`U:designed-tech.js` hint). No code path for 0.3 (Q-DT-2). |
| launcher (3) | 3 | "The largest missile a launcher takes has no better side: it is the missile the launcher is meant to fire." | D | card detail `designed-tech.table` | Verified: the largest-missile column has no better side. |
| decoy launcher (51) | 1 | "A decoy launcher is sized as a box launcher, a tenth of a hull space per unit of decoy size, so decoy size per hull space is 10." | D | card detail `designed-tech.table` | Game design rule; no code path (Q-DT-2). |
| decoy launcher (51) | 2 | "The largest decoy it takes has no better side." | D | card detail `designed-tech.table` | Verified: max decoy size has no better side. |
| shield generator (12) | 1 | "A shield generator's strength is the tech times its size times √(size ÷ 10), so strength per hull space rises with size." | D | card detail `designed-tech.table` | Game design rule (strength = tech x size x sqrt(size / 10)); no code path (Q-DT-2). |
| shield generator (12) | 2 | "Its cost is its strength plus its recharge rate, so strength per BP prices the recharge too." | D | card detail `designed-tech.table` | Game design rule (cost = strength + recharge); no code path (Q-DT-2). |
| shield generator (12) | 3 | "Per second is strength over recharge time." | D | card detail `designed-tech.table` | Verified: `ShieldPerSecond` = strength / recharge (`augmentComponent`), rule `designedTech.shieldRate`. |
| missile engine (48) | 1 | "A missile engine is sized in MSP (2.5 tons each), not hull spaces." | D | card detail `designed-tech.table` | Verified: MSP unit (2.5 t each); `missileEngineDesign` (`U:design-rules.js:534-539`). |
| missile engine (48) | 2 | "Its power is the engine tech times its size times its thrust modifier, and its cost is half its power (less with a thrust modifier under 1)." | D | card detail `designed-tech.table` | Verified: power = tech x size x thrust; cost = power / 2 x (thrust under 1: thrust) (`:539`). |
| survey sensor (30) | 1 | "Output is the survey points a sensor gathers each hour." | D | card detail `designed-tech.table` | Verified: unit "survey points an hour" in rule `designedTech.measure` (estimated: page's own table). |
| fuel, supplies, damage control (11) | 1 | "Capacity is in the unit each design names under it: litres of fuel, MSP of maintenance supplies, litres or MSP an hour for a transfer system, damage control." | D | card detail `designed-tech.table` | Measure table (rule `designedTech.measure`, "estimated": units are the page's own table, not checked against the game's display). |
| fuel, supplies, damage control (11) | 2 | "A design with no such figure shows —." | D | card detail `designed-tech.table` | Verified: `cellOf` shows a dash for no figure. |
| fuel, supplies, damage control (11) | 3 | "Compare ranks designs only against designs of the same component type, so a fuel tank is never set against a transfer system." | D | card detail `designed-tech.table` | Verified: `compareMarks` directed only within one `ComponentTypeID` (`U:designed-tech.js:927-`). |
| cargo, colonists, hangars (31) | 1 | "Capacity is in the unit each design names under it: tons of cargo, colonists or passengers, tons of craft for a hangar deck." | D | card detail `designed-tech.table` | Measure table, as category 11. |
| cargo, colonists, hangars (31) | 2 | "A design with no such figure shows —." | D | card detail `designed-tech.table` | Verified: `cellOf` shows a dash for no figure. |
| cargo, colonists, hangars (31) | 3 | "Compare ranks designs only against designs of the same component type." | D | card detail `designed-tech.table` | Verified: marks only within one component type. |
| troop bay (32) | 1 | "Capacity is the tons of troops a bay carries." | D | card detail `designed-tech.table` | Measure table, as category 11. |
| beam weapons (2, 26, 27, 28, 29, 35; identical text) | 1 | "A beam weapon's range is its fixed maximum when it has one, and otherwise its damage times its range modifier." | D | card detail `designed-tech.table` | Verified: `Range` derive (`U:designed-tech.js:633`), rule `designedTech.beamRange` (estimated: not compared with a stored range). |
| beam weapons (2, 26, 27, 28, 29, 35; identical text) | 2 | "It fires every ⌈power ÷ capacitor recharge⌉ steps of 5 seconds, or every step when it needs no power." | D | card detail `designed-tech.table` | Verified: `Interval` derive, ceil(power / recharge) x 5 (`:634`), rule `designedTech.beamInterval` (estimated). |
| beam weapons (2, 26, 27, 28, 29, 35; identical text) | 3 | "Damage per hull space counts one firing." | D | card detail `designed-tech.table` | Verified: `DamagePerHS` = total damage / size. |
| beam weapons (2, 26, 27, 28, 29, 35; identical text) | 4 | "Damage per second is a firing's damage over the seconds between firings, at point-blank range, and is rated per hull space and per BP." | D | card detail `designed-tech.table` | Verified: `DamagePerSecond` = total damage / interval; "at point-blank range"; rated per HS and per BP (rule `designedTech.damagePerSecond`, estimated). |
| beam weapons (2, 26, 27, 28, 29, 35; identical text) | 5 | "The power a firing takes and the capacitor recharge have no better side: they are what the weapon pays for its damage." | D | card detail `designed-tech.table` | Verified: Power and Capacitor have no better side (better-side enumeration). |
| gauss cannon (39) | 1 | "A gauss cannon fires its shots every 5 seconds." | D | card detail `designed-tech.table` | Interval is 5 s when the stored power requirement is 0 (`Interval` derive); the Interval column is not in the gauss column set. |
| gauss cannon (39) | 2 | "Its range is its fixed maximum when it has one, and otherwise its damage times its range modifier." | D | card detail `designed-tech.table` | Verified: same `Range` derive. |
| gauss cannon (39) | 3 | "Damage per hull space counts one firing." | D | card detail `designed-tech.table` | Verified: `DamagePerHS` = total damage / size. |
| gauss cannon (39) | 4 | "Damage per second is a firing's damage over 5 seconds, at point-blank range, and is rated per hull space and per BP." | D | card detail `designed-tech.table` | Verified: `DamagePerSecond` over 5 s (derive, estimated). |


**Other explanatory strings in the table panel**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/designed-tech.vue:34` | "Unused means on no class of the race. Missiles and species are never mounted, so this leaves them all." | V | stays visible (this panel) | Filters caption for "Unused only". Verified: the filter acts only where `mountable` (`P:designed-tech.vue:355`). Page-level control (PC-7); stays with the control. |
| `pages/designed-tech.vue:37` | "Adds figures per hull space to the table: damage, strength, sensitivity, capacity and power. For missiles and missile engines it is per MSP. Compare always shows them, and the per build point ones too." | V | stays visible (this panel) | Filters caption for "Per hull space figures"; verified against `perSpace` (`perHS` flag) and `compareOnly` (`U:designed-tech.js:350-362`). Stays with the control. |
| `pages/designed-tech.vue:44` | "{{ focusNotice }}" | V | stays visible (this panel) | Generated alert (links). Stays visible. |
| `pages/designed-tech.vue:54` | "{N} picked · pick one or two more to compare them" | V | stays visible (this panel) | Generated; the three-design cap (`MAX_COMPARE`, `:219`) is not stated; the checkbox just disables (`:60`) (Q-DT-4). |
| `pages/designed-tech.vue:57` | "No design matches the category, filters and search." | V | stays visible (this panel) | Empty / filtered-empty state. |
| `pages/designed-tech.vue:78` | " · Obsolete" | V | stays visible (this panel) | Visible label. |
| `pages/designed-tech.vue:121` | "No class of the race mounts it." | V | stays visible (this panel) | Empty state of the row expander. |


### 3.5.2 Panel "Compare" (`P:designed-tech.vue:132`; drawn only while two or more designs are picked)

| aspect | content |
|---|---|
| proposed topic / anchor | `designed-tech.compare`; anchor on the panel head (`P:designed-tech.vue:133`). |
| intended use | Compare selected designs side by side, with differences tinted and the best and worst values marked (`data-summary`). |
| real controls | "Compare {name}" checkboxes in the table (page of the table panel), the compare table (one column per design), per-row arrows and labels. |
| inputs and sources | The rows picked (`selected`, persisted per category and race as `designedTechCompare`, `P:designed-tech.vue:259`); `compareMarks` (`U:designed-tech.js:927-970`); compare-only columns (`perCost`, `compareOnly`). |
| data states | populated (marks and verdicts); insufficient: "Ranked among N of M designs; K have no figure" (`:964`), "No best or worst: only N of M designs has a figure" (`:957`); different component types: no colour marks; fewer than two designs: panel not drawn; loading and error: page `load-state`. |
| page context needed | Picks are made in the table panel; Compare does not exist without it (PC-7). |
| shared explanations | S-14. |
| tooltip surfaces | T-dt-3 (`:160` row title), T-dt-4 (`:165` mark title). |


**Bottom text** (`P:designed-tech.vue:175-181`, 9 sentences after splitting two merged blocks; the file counts 8).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/designed-tech.vue:176` | "Use it to weigh what a design gains in one row against what it costs in another, and to pick the design that suits a ship." | B | card body `designed-tech.compare` | Purpose of Compare (P:designed-tech.vue:132-181). |
| 2 | `pages/designed-tech.vue:176` | "A row is tinted when the designs differ in it." | B | card body `designed-tech.compare` | A row is tinted when the designs differ in it (differs argument of compareMarks, U:designed-tech.js:927). |
| 3 | `pages/designed-tech.vue:176` | "Where a figure has a better side, the best value is marked green and the worst red, each with an arrow and a label." | B | card body `designed-tech.compare` | Best green, worst red, each with an arrow and a label (compareMarks). |
| 4 | `pages/designed-tech.vue:176` | "Higher is better for damage, range, strength, sensitivity, capacity, power, output and hit points." | D* | card detail `designed-tech.compare`, corrected wording | Partial. Enumerated from the column sets (scratch better.mjs, 30 categories): higher is better also for tracking speed, missile speed, ECCM, decoys, radiation, squadron, distance; the list omits them. The authoritative side is the row td title "Higher/Lower is better/No better side" (P:designed-tech.vue:160, hover-only). Card: state the rule, put the side beside the row label. **Shared with:** Component table column headers (hint tooltips) and the compare row title carry the same better-side semantics (S-14). |
| 5 | `pages/designed-tech.vue:176` | "Lower is better for size, cost, crew, reload time, fuel use, explosion risk and cloak rating." | D* | card detail `designed-tech.compare`, corrected wording | Partial. Lower is better also for firing interval, recharge time, hangar and maintenance reload, maximum explosion, size in MSP; fuel use means fuel per engine-power-hour. Same fix. **Shared with:** Same as sentence 4 (S-14). |
| 6 | `pages/designed-tech.vue:176` | "Best and worst are marked only among designs of one component type." | D | card detail `designed-tech.compare` | Verified: marks need designs of one component type (directed requires same ComponentTypeID, U:designed-tech.js compareMarks). |
| 7 | `pages/designed-tech.vue:176` | "Arrows without a colour mark the highest and lowest value of a figure with no better side, such as a sensor's resolution." | D* | card detail `designed-tech.compare`, corrected wording | Incomplete: uncoloured arrows also appear for a figure that has a better side when the designs are of different component types. The footer says only "no better side". |
| 8 | `pages/designed-tech.vue:176` | "A raw total trades against size and cost, so the per hull space and per build point rows rank designs of different sizes." | B | card body `designed-tech.compare` | Instruction: per hull space and per build point rows rank designs of different sizes (perSpace, perCost, compareOnly, U:designed-tech.js:350-362). **Shared with:** The per hull space and per build point column hints in the table (S-14). |
| 9 | `pages/designed-tech.vue:176` | "The picks are kept for each category and race, and a design that is no longer known drops out of them." | D | card detail `designed-tech.compare` | Verified: picks persist per category and race (compareByCategory, key designedTechCompare, P:designed-tech.vue:259) and are filtered to known designs on load (:230). Unstated cap: MAX_COMPARE = 3 (P:designed-tech.vue:219); the checkbox just disables (:60). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `utilities/designed-tech.js:957` | "No best or worst: only {N} of {M} designs has/have a figure" | V | stays visible (this panel) | Generated (`compareMarks`); data-quality notice. Stays visible. |
| `utilities/designed-tech.js:964` | "Ranked among {N} of {M} designs; {K} has/have no figure" | V | stays visible (this panel) | Generated; unknown-never-0. Stays visible. |
| `pages/designed-tech.vue:162` | "{{ attribute.rankingNote }}" | V | stays visible (this panel) | Generated per-row note. |


### 3.5.3 Panel "Missile hit chance" (`C:missiles/MissileHitScenarios.vue:2`; missile category only)

| aspect | content |
|---|---|
| proposed topic / anchor | `designed-tech.hit-chance`; anchor on the panel head (`C:missiles/MissileHitScenarios.vue:3`). |
| intended use | Compare the hit chance of saved missile designs and of one proposed missile against the entered target (`data-summary`). |
| real controls | Scenario: "Target speed" (km/s), "Target missile jammer", "Tactical modifier"; Proposed missile: "Speed", "Terminal guidance", "ECCM", "Warheads"; the table; "Missile to chart" select; tiles; the two curve tables "By target speed" and "By target missile jammer". |
| inputs and sources | The missile rows of the table panel (shown designs), the inputs typed here (persisted), the save's formula version (`version` prop, `versionLimit`); `U:missile-hit.js`. |
| data states | populated; empty: "No missile matches the filters and search, and no proposed missile is entered." (`:51`); invalid input: error messages (e.g. "Enter a speed of 0 or more"); a figure with no valid input shows a dash, "never 0" (`assumptionText`, `:253`); stationary target: "n/a" with a title (`:73`); second stage or ship decoy: no chance; loading and error: page `load-state`. |
| page context needed | Follows the table's filters and search ("follows the filters and search above", `:5`) and exists only in the missile category (PC-7). |
| shared explanations | S-14 (ATG, ECCM, speed columns appear in the table); S-01. |
| tooltip surfaces | T-mh-1 (`v-tooltip` on 7 column headers, `:54`), T-mh-2 (`:73`), 20 provenance mark sites. |


**Bottom text** (`C:missiles/MissileHitScenarios.vue:155-160`, 14 sentences after splitting three merged blocks; the file counts 11).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `components/missiles/MissileHitScenarios.vue:156` | "Use it to pick the missile design most likely to hit the entered target." | B | card body `designed-tech.hit-chance` | Purpose of Missile hit chance. |
| 2 | `components/missiles/MissileHitScenarios.vue:156` | "Raw chance is the missile's speed divided by the target's speed, multiplied by 10, the tactical modifier, the terminal guidance (at least 1) and the jammer effect." | D | card detail `designed-tech.hit-chance` | Verified: speed over target speed times 10 times modifier times terminal guidance (a value under 1 counts as 1) times the jammer effect (U:missile-hit.js HIT_RULES.raw note). **Shared with:** The ATG and ECCM column hints of the missile table in the components table panel (S-14): the table shows ATG as "+N%", this panel as the multiplier. |
| 3 | `components/missiles/MissileHitScenarios.vue:156` | "It is not limited to 100." | D | card detail `designed-tech.hit-chance` | Verified: the raw figure is not limited to 100 (U:missile-hit.js:132 continuous chance). |
| 4 | `components/missiles/MissileHitScenarios.vue:156` | "Capped chance limits it to 100." | D | card detail `designed-tech.hit-chance` | Verified: capped chance limited to 100 (HIT_RULES.capped). |
| 5 | `components/missiles/MissileHitScenarios.vue:156` | "A stationary target is hit at 100." | V | stays visible (this panel) | Special case verified: a stationary target is hit at 100 (U:missile-hit.js:154, STATIONARY_CHANCE); also in a hover-only title on the n/a cell (C:missiles/MissileHitScenarios.vue:73). Stays visible. |
| 6 | `components/missiles/MissileHitScenarios.vue:156` | "The tactical modifier is 1 unless entered, because the launching ship's crew, morale and commander bonuses are not read from the save." | V | stays visible (this panel) | Assumption label: modifier is entered, 1 unless entered, not read from the save. Duplicated by assumptionText (visible). Stays visible. |
| 7 | `components/missiles/MissileHitScenarios.vue:156` | "A target's missile jammer counts only above the missile's ECCM, and then as 0.75 to the whole jammer strength." | D* | card detail `designed-tech.hit-chance`, corrected wording | Verified: the factor is 0.75 to the power of the whole jammer strength, not of the surplus over ECCM, and applies only above ECCM (U:missile-hit.js:28 note, JAMMER_FACTOR 0.75). The Jammer column hint and the tile note ("0.75 to the jammer strength above it") can be read as the surplus and should be reworded. **Shared with:** The Jammer column hint and the tile note of this panel say the same ("0.75 to the jammer strength above it"); to be reworded together. |
| 8 | `components/missiles/MissileHitScenarios.vue:156` | "Roll rounds the capped chance down to a whole percent and assumes a fair die of 1 to 100." | D | card detail `designed-tech.hit-chance` | Verified: the roll is floor(capped + tolerance), fair d100 (U:missile-hit.js:186 rollHitChance). Estimate label stays visible (next sentence). |
| 9 | `components/missiles/MissileHitScenarios.vue:156` | "A roll not above the chance hits." | D | card detail `designed-tech.hit-chance` | Verified: a roll not above the chance hits (HIT_RULES.roll assumptions). |
| 10 | `components/missiles/MissileHitScenarios.vue:156` | "The game's own rounding is not settled, so Roll is an estimate." | V | stays visible (this panel) | Estimate label. Stays visible. |
| 11 | `components/missiles/MissileHitScenarios.vue:156` | "Expected hits multiply the warheads of one missile by the chance of one warhead hitting." | D | card detail `designed-tech.hit-chance` | Verified: expected hits = warheads times the chance of one warhead (expectedWarheadHits, U:missile-hit.js). |
| 12 | `components/missiles/MissileHitScenarios.vue:156` | "They allow for no missile shot down or falling short, so the figure is a planner figure, not an expected-damage rating." | V | stays visible (this panel) | Limitation: planner figure, not an expected-damage rating. Stays visible. |
| 13 | `components/missiles/MissileHitScenarios.vue:156` | "A missile with a second stage and a ship decoy have no chance here." | V | stays visible (this panel) | Limitation: a missile with a second stage or a ship decoy has no chance (U:missile-hit.js:212-218). Stays visible. |
| 14 | `components/missiles/MissileHitScenarios.vue:156` | "A missile whose stage count is not stored is not known to be single-stage." | V | stays visible (this panel) | Unknown-never-0: an unknown stage count is not read as single-stage (U:missile-hit.js:216). Stays visible. |


**Other explanatory strings and hints**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `components/missiles/MissileHitScenarios.vue:27` | "Proposed missile · optional, joins the table once its speed is entered" | V | stays visible (this panel) | Visible subtitle. |
| `components/missiles/MissileHitScenarios.vue:48` | "Results assume {target}, {jammer} and {modifier}, entered here and not read from the save. A figure with no valid input shows a dash, never 0.{version note}" | V | stays visible (this panel) | `assumptionText` (`:253`); assumption and unknown-never-0 label. Stays visible. |
| `components/missiles/MissileHitScenarios.vue:51` | "No missile matches the filters and search, and no proposed missile is entered." | V | stays visible (this panel) | Empty state. |
| `components/missiles/MissileHitScenarios.vue:73` | "A stationary target is hit at 100 before any jammer counts" | P | pending design | Hover-only title on "n/a"; the footer (sentence 5) states the rule without the jammer clause. |
| `components/missiles/MissileHitScenarios.vue:179-186` | "Speed / ATG / ECCM / Jammer / Raw chance / Capped chance / Hits column hints (7)" | P | pending design | Header `v-tooltip` hints (quoted in the register, section 4); hover-only; the Jammer hint and tile note ("0.75 to the jammer strength above it") can be read as the surplus over ECCM, whereas the factor is 0.75 to the power of the whole strength (`U:missile-hit.js:28`): corrected wording needed (W/corrected, F-2). |
| `components/missiles/MissileHitScenarios.vue:309-311` | "The fastest target hit at the cap, under the jammer and modifier entered / The target speed that halves the raw chance, under the jammer and modifier entered / A jammer at or below the ECCM has no effect; above it the chance is multiplied by 0.75 to the jammer strength" | V* | stays visible (this panel), corrected wording | Tile notes (visible). The third carries the ambiguous wording above. |

## 3.6 `/commanders`

Page-level elements (PC-1, PC-8): `load-state` (`P:commanders.vue:4`; the Command structure has its own, `:307`), the focus chip (`P:commanders.vue:7-9`, from deep links), the stat tiles (`:11`). Four cards; the first, "Better assignments", has four views toggled inside the card.

### 3.6.1 Panel "Better assignments" (`P:commanders.vue:13`), views "Governor improvements", "Specialist ships", "Light naval ships", "Research"

The four views are alternatives inside one card; the toggle labels carry counts "(N)". Whether guidance belongs to the card or to each view is pending design (question PC-8); the rows below are per view. Every view lists unassigned officers only and ends in the shared "Cannot be rated, so left out of the table (N):" block (`P:commanders.vue:52`, `:97`, `:135`) with "and N more" (`:54`, `:99`, `:137`) (S-15, S-01).

| aspect | content |
|---|---|
| proposed topics / anchors | `commanders.governors` (anchor on the toggle button "Governor improvements", `P:commanders.vue:17`), `commanders.specialist-ships` (`:18`), `commanders.light-naval` (`:19`), `commanders.research` (`:20`). Placing the anchor on each toggle button versus the card head is pending design. |
| intended use | Find unassigned officers whose relevant bonuses improve on the current post holders (`data-summary`, `P:commanders.vue:13`). |
| real controls | The view toggle (four buttons), table sort (none), "Cannot be rated" list, colony and system page links, rows per page for ships (`shipPageSizes`). |
| inputs and sources | FCT_Commander, FCT_CommanderBonuses, DIM_CommanderBonusType, FCT_Population (BonusOne, BonusTwo, BonusThree), FCT_Ship, FCT_ShipClass, FCT_ShipDesignComponents, FCT_ClassComponent, FCT_ResearchProject, VIR_ShipCommanders (`P:commanders.vue` queries); logic in `U:commanders.js` (`governorReview`, `shipSuggestions`, `researchSuggestions`). |
| data states | populated; empty: governors (`governorEmptyText`, `governorEmptyReasons`, `P:commanders.vue:940-990`), ships (`shipEmptyText`, `:574-579`), research (`:133`); focus-filtered empty (colony focus, `:940`); insufficient/unavailable: "Cannot be rated" list naming each missing value; skipped: the race's No Research Projects setting (`researchAssessment.skipped`); loading and error: page `load-state` with named failed inputs (`INPUT_LABELS`). |
| page context needed | Deep-link focus (colony) and stat tiles are page-level (PC-8); the panel is otherwise self-contained. |
| shared explanations | S-01; S-15 (cannot-be-rated block, unassigned-only rule, alternatives-not-allocation, rank rule); S-16 (20 hull space limit). |
| tooltip surfaces | `ProvenanceMark` `commanders.bonusSuggestion` on the head (`:15`) and per row; no titles in the views. |


#### View "Governor improvements" (bottom text `P:commanders.vue:56-58`, 4 sentences)


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/commanders.vue:57` | "Use it to check why a candidate is suggested for a colony." | B | card body `commanders.governors` | Purpose, Governor improvements tab. |
| 2 | `pages/commanders.vue:57` | "Only unassigned administrators are considered." | D | card detail `commanders.governors` | Verified: only commanders with CommandType 0 are candidates (idleOf, U:commanders.js:312). **Shared with:** All four suggestion tabs consider only unassigned officers (S-15). |
| 3 | `pages/commanders.vue:57` | "A candidate must have the colony's required bonus, as the game ranks governors." | D | card detail `commanders.governors` | Verified: a candidate must hold the required bonus (U:commanders.js governorOutcome). "As the game ranks governors" is a documented rule the rule note calls estimated and not compared with a game assignment (commanders.governorBonus): keep that qualifier. |
| 4 | `pages/commanders.vue:57` | "Candidates rank by that bonus, then the secondary bonus, then the tertiary bonus, as set on the Governor tab of the Economics window." | D | card detail `commanders.governors` | Verified: compareKeys orders by first, second, third required bonus (U:commanders.js:365). "Governor tab of the Economics window" is the game window; also in governorEmptyReasons (P:commanders.vue:955). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/commanders.vue:25` | "{{ governorSummary }} (e.g. 'N colonies with a governor · N vacant · N improvements, naming N distinct unassigned administrators ...')" | V | stays visible (this panel) | Generated count line (`:924-938`); "the improvement count is not the number of governed colonies, so both are stated". Visible data. |
| `pages/commanders.vue:30` | "Importance {n} · wants {bonuses}" | V | stays visible (this panel) | Visible data. |
| `pages/commanders.vue:38` | "Vacant" | V | stays visible (this panel) | Visible state. |
| `pages/commanders.vue:43` | "{{ keyLabel }} · admin rating {n} · also best for {N} other colonies" | V | stays visible (this panel) | Visible data; the "also best for" part is the alternatives-not-allocation caveat (S-15). |
| `pages/commanders.vue:48-49` | "{{ governorEmptyText }} {{ reason }} (e.g. 'No governor improvements for any colony. N with a governor, N vacant.' / 'No required bonus is set for this colony (Governor tab of the Economics window), so no administrator is compared.')" | V | stays visible (this panel) | Empty states with reasons (`:940-990`). Stay visible. |
| `pages/commanders.vue:52` | "Cannot be rated, so left out of the table ({N}):" | V | stays visible (this panel) | Unavailable list heading; shared by the four views (S-15). Stays visible. |


#### View "Specialist ships" (bottom text `P:commanders.vue:102-104`, 12 sentences)


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/commanders.vue:103` | "Use it to check why an officer is suggested for a ship." | B | card body `commanders.specialist-ships` | Purpose, Specialist ships tab. |
| 2 | `pages/commanders.vue:103` | "Terraformers and miners use the captain's full bonus." | D | card detail `commanders.specialist-ships` | Verified: terraformers use Terraforming, miners and harvesters use Mining, share 1 (specialistPost, U:commanders.js:635-644). |
| 3 | `pages/commanders.vue:103` | "Survey ships with a Science Department use the science officer's bonus, and that post is one rank below the rank the class requires." | D* | card detail `commanders.specialist-ships`, corrected wording | Verified: SciencePosts > 0 selects the science officer one rank below the class rank; clamped at rank 1 (Math.max(1, RankRequired - 1), U:commanders.js:614). |
| 4 | `pages/commanders.vue:103` | "Other survey ships use the captain's bonus, halved for a ship over 20 hull spaces." | D* | card detail `commanders.specialist-ships`, corrected wording | Verified: ClassSize over 20 gives label "Survey (half for a captain)" (U:commanders.js:655). The share is a label only: holder and candidate are compared on the same bonus, so halving does not change who is suggested. **Shared with:** The 20 hull space limit is the same limit as in the Light naval ships tab (S-16). |
| 5 | `pages/commanders.vue:103` | "The captain's rank is the rank the class requires, which already includes the class's Senior CO option, and one rank higher for a ship set to Senior CO; the science officer's rank does not move with it." | D | card detail `commanders.specialist-ships` | Verified: captainRank, U:commanders.js:582-603; the stored requirement already carries the class Senior CO option. **Shared with:** Light naval ships tab sentences 4 and 7 (rank rule) (S-15). |
| 6 | `pages/commanders.vue:103` | "A ship set to Senior CO whose class already requires the highest rank has no rank to ask for, so it is listed as one that cannot be rated." | D | card detail `commanders.specialist-ships` | Verified: RankRequired + 1 above the race's ranks is unavailable (captainRank). The visible Cannot be rated list names the reason (missingText, P:commanders.vue:1145). |
| 7 | `pages/commanders.vue:103` | "A save that does not store a ship's Senior CO setting leaves its captain's rank unknown, since the setting could have raised it by one, so the ship is listed under those that cannot be rated." | D | card detail `commanders.specialist-ships` | Verified: an unknown ShipSeniorCO leaves the level null (captainRank). Conflict: the rule note commanders.specialistPost says a save that does not store the setting at all "keeps the class's rank for the post and says so", which the code contradicts (U:commanders.js:84-94 selects null; :584 known false). |
| 8 | `pages/commanders.vue:103` | "Candidates are unassigned naval officers of exactly the post's rank, as automatic assignment requires." | D | card detail `commanders.specialist-ships` | Verified: candidates are naval officers of exactly the post's rank (atRank, U:commanders.js shipSuggestions). "As automatic assignment requires" is documented, not compared with a game assignment. |
| 9 | `pages/commanders.vue:103` | "Officers under 'other ranks' would need a promotion or a manual assignment." | B | card body `commanders.specialist-ships` | The "N better at other ranks" line is visible (P:commanders.vue:91); the card explains the meaning. |
| 10 | `pages/commanders.vue:103` | "Each row names the best unassigned officer for that post taken alone; one officer can be the best for several posts, and those rows are alternatives for that officer, not an allocation." | V | stays visible (this panel) | Limitation already printed per row: "Also the best candidate for N other posts: alternatives for one officer, not an allocation" (P:commanders.vue:88). Stays visible; the footer duplicates it. **Shared with:** Light naval ships tab sentences 8 (S-15). |
| 11 | `pages/commanders.vue:103` | "A function the player declared for the class shows beside the post label as declared; the post follows the class's modules whatever it is declared as, except that a class declared Light Naval is a light naval ship and is listed under Light naval ships." | D | card detail `commanders.specialist-ships` | Verified: declaredFunction and the "(declared as ...)" text (P:commanders.vue:71); a class declared Light Naval moves to the Light naval ships tab (specialistShips filter, P:commanders.vue:541). **Shared with:** Light naval ships tab sentence 10 (S-15). |
| 12 | `pages/commanders.vue:103` | "A ship whose class has no stored main function may be light naval, so it is listed there as one that cannot be rated and not here." | D | card detail `commanders.specialist-ships` | Verified: a class with no stored main function is isLightNavalPost null, so it is not in specialistShips but in lightNavalShips as unrated (P:commanders.vue:541-546). **Shared with:** Light naval ships tab sentence 9 (S-15). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/commanders.vue:66` | "{{ ClassName }} · {{ FleetName }} · Senior CO" | V | stays visible (this panel) | Visible data. |
| `pages/commanders.vue:71` | "{{ label }} (declared as {{ declaredText }}) · {{ rank }} · one above the class" | V | stays visible (this panel) | Visible data; declared function and the one-rank-above note. |
| `pages/commanders.vue:72` | "Ranked by Light Tactical, as the game orders its assignments. Over 20 hull spaces Light Tactical does not count in combat, which takes half of the captain's {{ label }} instead." | V | stays visible (this panel) | Per-row caution on a light naval ship over 20 hull spaces (verified `U:commanders.js:626`). Shown in both ship views for such rows. Stays visible. |
| `pages/commanders.vue:73` | "The size of the class is not stored, so whether Light Tactical counts in combat is not known." | V | stays visible (this panel) | Unknown-never-0 notice; stays visible. |
| `pages/commanders.vue:79` | "In combat: {{ bonus }}, half of it counts" | V | stays visible (this panel) | Visible data. |
| `pages/commanders.vue:88` | "Also the best candidate for {{ N }} other post(s): alternatives for one officer, not an allocation" | V | stays visible (this panel) | Limitation, visible per row; duplicates two bottom-text sentences (S-15). |
| `pages/commanders.vue:90` | "None at this rank" | V | stays visible (this panel) | Visible state (no candidate at the post's rank). |
| `pages/commanders.vue:91` | "{{ N }} better at other ranks" | V | stays visible (this panel) | Visible data; explained by sentence 9 of the bottom text. |
| `pages/commanders.vue:92` | "{{ N }} unassigned officers cannot be compared: a bonus or rank is not stored" | V | stays visible (this panel) | Unknown-never-0 notice; stays visible. |
| `pages/commanders.vue:574-579` | "Every specialist ship that can be rated has an officer, and no unassigned officer of the right rank has a better bonus. / Every terraformer, miner, harvester and survey ship has an officer, ... / No ship of a light naval class that has officers. / Every light naval ship ..." | V | stays visible (this panel) | Empty states per view (`shipEmptyText`). Stay visible. |


#### View "Light naval ships" (bottom text `P:commanders.vue:107-109`, 10 sentences)


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/commanders.vue:108` | "Use it to check why an officer is suggested for a light naval ship." | B | card body `commanders.light-naval` | Purpose, Light naval ships tab. |
| 2 | `pages/commanders.vue:108` | "A ship is light naval when its class's main function is Light Naval and the class has officers." | D | card detail `commanders.light-naval` | Verified: isLightNavalPost needs main function Light Naval and a class with officers (U:commanders.js:561). |
| 3 | `pages/commanders.vue:108` | "The game works that function out from the class's size, armament and sensors, as Light Naval for an armed class of 20 hull spaces or fewer, unless the player declared it, so a stored Light Naval function on a larger class counts only when it was declared." | D | card detail `commanders.light-naval` | Verified: LIGHT_NAVAL_SIZE 20, inclusive, declared overrides size (lightNavalFit, U:commanders.js:540-558). "Armed ... sensors" is the game rule from the code comment (U:commanders.js:53), not checked against a save. **Shared with:** The 20 hull space limit is shared with the Specialist ships tab sentence 4 (S-16). |
| 4 | `pages/commanders.vue:108` | "The captain is ranked by the Light Tactical bonus, as the game orders its assignments for that function, and the captain's rank follows the rank the class requires and the ship's Senior CO setting as for the specialist ships." | D | card detail `commanders.light-naval` | Verified: LIGHT_TACTICAL (39) ranks the captain; rank as in captainRank. **Shared with:** Specialist ships tab sentence 5 (S-15). |
| 5 | `pages/commanders.vue:108` | "For a class of 20 hull spaces or fewer that bonus is also what the captain adds to the ship in combat, in full." | D | card detail `commanders.light-naval` | Verified: a class of 20 or fewer has share 1 (lightNavalPost, U:commanders.js:626). Rule note: the share is the game's rule and not checked against a save. |
| 6 | `pages/commanders.vue:108` | "For a declared class over 20 hull spaces it is not: the ship's tactical multiplier takes half of the captain's Tactical there and nothing of Light Tactical, so those rows show the Tactical bonus of the holder and the candidate beside the ranking, and a candidate with a better Light Tactical is not thereby better in combat." | V* | stays visible (this panel), corrected wording | Verified: over 20 hull spaces the combat share is 0 for Light Tactical and half of Tactical (U:commanders.js:626; rows print "In combat: ... half of it counts", P:commanders.vue:79, :87). Governs reading the ranking; the per-row text stays visible. |
| 7 | `pages/commanders.vue:108` | "Candidates are unassigned naval officers of exactly the post's rank." | D | card detail `commanders.light-naval` | Duplicate of the specialist-ships sentence on rank; one shared card. **Shared with:** Specialist ships tab sentence 8 (S-15). |
| 8 | `pages/commanders.vue:108` | "Each row names the best unassigned officer for that post taken alone; one officer can be the best for many posts, and those rows are alternatives for that officer, not an allocation." | V | stays visible (this panel) | Duplicate of the per-row alternatives text (P:commanders.vue:88). Stays visible. **Shared with:** Specialist ships tab sentence 10 and the per-row text at `P:commanders.vue:88` (S-15). |
| 9 | `pages/commanders.vue:108` | "A ship whose class has no stored main function, or one the game does not name, may be light naval and is listed as one that cannot be rated, naming the function." | D | card detail `commanders.light-naval` | Verified: lightNavalGaps names a main function stored but not named by the game (U:commanders.js:565-572). |
| 10 | `pages/commanders.vue:108` | "A function the player declared shows beside the post label as declared; only Light Naval is ranked by a bonus of its own here, so a class declared as anything else keeps the post its modules give." | D | card detail `commanders.light-naval` | Verified: only Light Naval is ranked by its own bonus; other declared functions keep the module post (isLightNavalPost). |


Strings of this view are the ship-row strings above (same table) and its own empty texts.


#### View "Research" (bottom text `P:commanders.vue:139-141`, 3 sentences)


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/commanders.vue:140` | "Use it to check how a scientist is weighed for a project." | B | card body `commanders.research` | Purpose, Research tab. |
| 2 | `pages/commanders.vue:140` | "A scientist's Research bonus counts four times in their own field (+15% becomes +60%) and once outside it." | D | card detail `commanders.research` | Verified: in field 4 x bonus - 3 (1.15 gives 1.60), outside once (researchMultiplier, U:commanders.js:756; U:production.js:652). The rule note says "the four-times reading is a planner rule not compared with a stored research output": keep the qualifier. |
| 3 | `pages/commanders.vue:140` | "A candidate must be of the project's field and run at least its labs (Research Administration)." | D | card detail `commanders.research` | Verified: field match and Research Administration at least the project's labs (researchSuggestions, U:commanders.js:764-831). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/commanders.vue:118` | "{{ PopName }} · {{ FieldName }} · {{ N }} labs" | V | stays visible (this panel) | Visible data. |
| `pages/commanders.vue:124` | "× {{ current }}, out of field" | V | stays visible (this panel) | Visible data. |
| `pages/commanders.vue:126` | "No scientist" | V | stays visible (this panel) | Visible state. |
| `pages/commanders.vue:130` | "× {{ multiplier }}, runs up to {{ N }} labs" | V | stays visible (this panel) | Visible data. |
| `pages/commanders.vue:133` | "No unassigned scientist of the right field, able to run the labs, would research faster on a project that can be rated. / ... would research faster. / No research projects are running. / {{ researchAssessment.skipped }}" | V | stays visible (this panel) | Empty / skipped states (`NO_RESEARCH_WORDS`). Stay visible. |


### 3.6.2 Panel "Roster" (`P:commanders.vue:145`)

| aspect | content |
|---|---|
| proposed topic / anchor | `commanders.roster`; anchor on the panel head (`P:commanders.vue:147`). |
| intended use | Review commander ranks, posts, bonuses and health (`data-summary`). |
| real controls | Type toggle ("Naval officers", "Ground officers", "Administrators", "Scientists", each with a count), "Unassigned only", "Search names and assignments", "Sort by bonus", "Research field" (scientists), "Post", "Rank", "Age from", "Age to"; sort headers; rows per page. |
| inputs and sources | FCT_Commander, FCT_CommanderBonuses, FCT_CommanderTraits, DIM_TraitsList, DIM_CommanderBonusType, VIR_ShipCommanders, species graduation age (`U:commanders.js` `rosterParts`, `rosterFilter`, `ageResult`). |
| data states | populated; filtered-empty (table empty, no text located); insufficient: "{N} commanders with no stored post are not shown: whether they are unassigned is not known." (`P:commanders.vue:218`); "{N} commanders with no stored post are not shown by the post filter." and the rank and age variants (`:695`, shown `:219`); unsupported: "This save lacks the species data the ages rest on, so the age range is off and any stored bound is kept for a save that has it." (`AGE_NOTES.unavailable`, shown `:178`); loading and error: page `load-state`. |
| page context needed | The deep-link focus disables every filter (`:focusCommanderId`); stat tiles page-level (PC-8). |
| shared explanations | S-17 (Age, rank names, bonus chips, story-character icon, traits with Former commanders); S-01. |
| tooltip surfaces | T-cmd-1 to T-cmd-4 (`:185`, `:188`, `:211`, `:214`); 32 provenance mark sites on the page (shared with Former commanders and the suggestion views). |


**Bottom text** (`P:commanders.vue:220-222`, 3 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/commanders.vue:221` | "Use it to read the Age and Health risk columns and to set the Age from and Age to range." | B | card body `commanders.roster` | Purpose, Roster Age and Health risk columns and the Age from and Age to fields. |
| 2 | `pages/commanders.vue:221` | "Age is the species' graduation age plus elapsed career years rounded down to a whole year; the age range is inclusive." | D | card detail `commanders.roster` | Verified: graduation age plus floor of elapsed career years; inclusive bounds (ageResult U:commanders.js:852; rosterFilter :900-905). **Shared with:** The Former commanders panel prints Age too (`P:commanders.vue:180`, `:238`, rule `commanders.age`): the definition is shared by Roster and Former commanders (S-17). |
| 3 | `pages/commanders.vue:221` | "Health risk is the game's own figure (1 is the healthiest); its scale isn't documented." | V* | stays visible (this panel), corrected wording | Limitation stays visible: scale undocumented (docs/plans/aurcalcs/sql-fleet.md:93 says an integer 1 to 10). The page also tints values of 6 and above in the warning colour (P:commanders.vue:204) with no explanation; that cue is unstated. |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/commanders.vue:178` | "This save lacks the species data the ages rest on, so the age range is off and any stored bound is kept for a save that has it." | V | stays visible (this panel) | Unsupported-state notice (`AGE_NOTES.unavailable`, `U:commanders.js:33`). Stays visible. |
| `pages/commanders.vue:204` | "(tint of Health risk at 6 or more: `warning--text`)" | P | pending design | Unexplained colour cue; no text states the threshold of 6. Source: docs/plans/aurcalcs/sql-fleet.md:93 ("The reference treats 6 as poor health; the scale is not documented"). Record for the design review; not designed here. |
| `pages/commanders.vue:218` | "{{ N }} commanders with no stored post are not shown: whether they are unassigned is not known." | V | stays visible (this panel) | Unknown-never-0 notice; stays visible. |
| `pages/commanders.vue:219` | "{{ rosterNotRated }} (post, rank and age variants)" | V | stays visible (this panel) | Generated notices (`:692-697`). Stay visible. |


### 3.6.3 Panel "Former commanders" (`P:commanders.vue:225`)

| aspect | content |
|---|---|
| proposed topic / anchor | `commanders.former`; anchor on the panel head (`P:commanders.vue:227`). |
| intended use | Review the careers of commanders who are prisoners, retired or dead (`data-summary`). |
| real controls | Group toggle ("Prisoners", "Retired", "Dead", "Alien prisoners", each with a count; a group with no members is disabled), table sort, row expander (career), rows per page. |
| inputs and sources | FCT_Commander, FCT_CommanderHistory, FCT_CommanderMedal, FCT_RaceMedals, FCT_AlienRace, FCT_Ship, FCT_Population (captor), `RETIRE_STATUSES` (`U:commanders.js:64-80`). |
| data states | populated; empty: "No commander of the race is a prisoner, retired or dead in the save, and the race holds no prisoners." (`:286`); expanded empty: "The save holds no career record for this commander." (`:282`); insufficient: "{N} commanders have no stored retirement or prisoner flag, so they are in neither the roster nor these groups and the counts are lower bounds." (`:287`); disabled group buttons; loading and error: page `load-state`. |
| page context needed | None beyond the page-level load state and stat tiles (PC-1, PC-8). |
| shared explanations | S-17. |
| tooltip surfaces | T-cmd-5 to T-cmd-9 (`:241`, `:246`, `:264`, `:267`, `:270`), provenance marks on the headers. |


**Bottom text** (`P:commanders.vue:288-290`, 5 sentences).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/commanders.vue:289` | "Use it to see which former commanders the game keeps and which it deletes." | B | card body `commanders.former` | Purpose, Former commanders. |
| 2 | `pages/commanders.vue:289` | "The game deletes a commander who retires or dies when the game is saved, unless Retain is pressed for them in the Commanders window; prisoners are always kept." | D | card detail `commanders.former` | Verified in code comment U:commanders.js:81 (the game saves a retired or dead commander only when kept, RetainRetired, or a prisoner). Game rule, no stored proof beyond the comment. |
| 3 | `pages/commanders.vue:289` | "A prisoner's captor is the race owning the ship or colony that holds them, as the race knows it." | D | card detail `commanders.former` | Verified: captor query comment P:commanders.vue:1266; statusLabel prints "Prisoner of NAME" or "an unknown race" (:763). |
| 4 | `pages/commanders.vue:289` | "Age at death counts to the commander's last career record." | D | card detail `commanders.former` | Verified: the dead age only to their last record (ageResult with the last record time, U:commanders.js:113 rule note). |
| 5 | `pages/commanders.vue:289` | "Expand a row for the full career." | B | card body `commanders.former` | Instruction: the row expander shows the career (P:commanders.vue:279). |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/commanders.vue:282` | "The save holds no career record for this commander." | V | stays visible (this panel) | Empty state of the expander. |
| `pages/commanders.vue:286` | "No commander of the race is a prisoner, retired or dead in the save, and the race holds no prisoners." | V | stays visible (this panel) | Empty state. |
| `pages/commanders.vue:287` | "{{ N }} commanders have no stored retirement or prisoner flag, so they are in neither the roster nor these groups and the counts are lower bounds." | V | stays visible (this panel) | Unknown-never-0 notice with mark; stays visible. |
| `pages/commanders.vue:763-764` | "Prisoner of {{ captor }} / Prisoner of an unknown race / While a prisoner" | V | stays visible (this panel) | Generated status label and note. Visible data. |
| `utilities/commanders.js:64-80` | "Killed in naval combat; Retired: old age; ... Executed (14 status labels)" | V | stays visible (this panel) | `RETIRE_STATUSES` labels; visible data. |


### 3.6.4 Panel "Command structure" (`P:commanders.vue:293`)

| aspect | content |
|---|---|
| proposed topic / anchor | `commanders.structure`; anchor on the panel head (`P:commanders.vue:295`). |
| intended use | Review naval admin commands, fleets and ships or ground formations, with the commander in each post; export the structure (`data-summary`). |
| real controls | "WIP" chip, "Shipping lines" switch (naval only), view toggle "Naval" / "Ground", "CSV", "Markdown", "Branch" autocomplete (placeholder "Any command or formation") with "Branch" Markdown download, table (Name, Kind, ID, Post, Holder, Vacancy, Note; "Shipping line" when on), rows per page. |
| inputs and sources | FCT_NavalAdminCommand, FCT_SectorCommand, FCT_GroundUnitFormation, FCT_Fleet, FCT_Ship, FCT_Commander (`U:naval-hierarchy.js`, `U:ground-formations.js`, `U:hierarchy-export.js`). |
| data states | populated; unsupported: "The save lacks {fields}, so the {tree} cannot be listed." (`U:hierarchy-export.js:282-285`); partial: "The save lacks {fields}, so the serving commanders are not listed." and the Senior CO variant (`:289-296`); loading and error: own `load-state` (`P:commanders.vue:307`); summary line (`:314`); controls disabled when not exportable. A `WipNotice` (`:306`) stays visible. |
| page context needed | Self-contained (own load state; own optional reads), a model for the other panels (PC-1). |
| shared explanations | S-18 (WipNotice). |
| tooltip surfaces | None of its own (buttons have aria-labels, no titles). |


**Bottom text** (`P:commanders.vue:325-327`, 12 sentences; sentences 10 and 12 interpolate the diagram limit).


| # | file:line | sentence (quoted) | disposition | destination | code path and evidence |
|---|---|---|---|---|---|
| 1 | `pages/commanders.vue:326` | "Export the structure as CSV or Markdown." | B | card body `commanders.structure` | Purpose, Command structure exports (CSV, Markdown, Branch). |
| 2 | `pages/commanders.vue:326` | "The naval structure leaves out the fleets and ships of shipping lines unless Shipping lines is on, which lists them, marks them in their own column and includes them in both exports." | B | card body `commanders.structure` | The Shipping lines switch (P:commanders.vue:298). |
| 3 | `pages/commanders.vue:326` | "A fleet is not a post." | D | card detail `commanders.structure` | Verified: a fleet is listed as a unit, not a post (U:naval-hierarchy.js). |
| 4 | `pages/commanders.vue:326` | "An entry whose parent is missing, belongs to another race or loops appears at the top level with a note." | D | card detail `commanders.structure` | Verified: orphan, foreign and cycle entries are placed at the top level and counted in the summary (U:hierarchy-export.js:116-121). |
| 5 | `pages/commanders.vue:326` | "A post whose holders cannot be told is not marked vacant." | V | stays visible (this panel) | Unknown-never-0: Vacancy "not settled" (VACANCIES, U:hierarchy-export.js:34). Stays visible. |
| 6 | `pages/commanders.vue:326` | "The CSV has one row per entry, with its path from the top." | D | card detail `commanders.structure` | Verified: the CSV has one row per entry with Path and Path IDs (HIERARCHY_COLUMNS, U:hierarchy-export.js:26). |
| 7 | `pages/commanders.vue:326` | "Both filenames use the empire's name, or the game and race IDs when the name has no usable form." | D | card detail `commanders.structure` | Verified: fileSlug of the empire name, or game and race ids (U:hierarchy-export.js:270-271). |
| 8 | `pages/commanders.vue:326` | "The Markdown file lists every entry nested under its parent." | D | card detail `commanders.structure` | Verified: nested bullets (hierarchyMarkdown, U:hierarchy-export.js:239). |
| 9 | `pages/commanders.vue:326` | "It begins with a Mermaid diagram of the admin commands or of the formations that head others, which GitHub and Obsidian can render." | D | card detail `commanders.structure` | Verified: Mermaid flowchart (U:hierarchy-export.js:194-217). |
| 10 | `pages/commanders.vue:326` | "The diagram is omitted above {{ diagramLimit }} such units." | V | stays visible (this panel) | Cap, generated: the diagram is omitted above DIAGRAM_LIMIT = 150 units (U:hierarchy-export.js:20, :203). Interpolated figure: stays visible, outside any card. |
| 11 | `pages/commanders.vue:326` | "Branch exports one admin command or formation and everything under it as a Markdown file of its own." | B | card body `commanders.structure` | Branch control (P:commanders.vue:310-313). |
| 12 | `pages/commanders.vue:326` | "Its diagram is also omitted above {{ diagramLimit }} units, so a large organisation is drawn a branch at a time." | V | stays visible (this panel) | Cap, generated; duplicate of the previous cap sentence. Stays visible. |


**Other explanatory strings**


| file:line | string (quoted) | disposition | destination | evidence / why |
|---|---|---|---|---|
| `pages/commanders.vue:306` | "<wip-notice title='The command structure' panel />" | V | stays visible (this panel) | Shared `WipNotice`; stays visible. |
| `pages/commanders.vue:308` | "{{ structureNotice }}" | V | stays visible (this panel) | Unsupported or partial notices (`hierarchyNotice`). Stay visible. |
| `pages/commanders.vue:314` | "{{ structureSummary }}" | V | stays visible (this panel) | Generated counts line (`hierarchySummary`), including "N unresolved parent links" and the vacancy tally. Visible data. |
| `utilities/hierarchy-export.js:34` | "held / vacant / several holders / not settled / not read / not a post (VACANCIES)" | V | stays visible (this panel) | Vacancy column vocabulary; "not settled" and "not read" are unknown-never-0. Stay visible. |
| `utilities/hierarchy-export.js:204` | "The {organisation\|branch} has {N} {units}, more than the {limit} one diagram draws legibly, so none is drawn; the list below holds every entry." | V | stays visible (this panel) | Text written into the Markdown export when over the limit. Stays in the export. |

## 4. Tooltip surfaces

Own surfaces (`v-tooltip`, `title`, hint props): 40 sites. **Unique information only on hover** means a user who never hovers cannot learn it; 25 sites are in that class. The affordance column says whether anything tells the user a tooltip exists; for most it does not, and native titles are shown on hover only, not reliably to keyboard or touch users. Every destination is `pending design`: the shared help system has not been designed, so no surface is assigned to a guide, tooltip or popover here.

| id | kind | file:line | content / generator | affordance | discoverable without hover? | destination |
|---|---|---|---|---|---|---|
| T-prod-1 | v-tooltip | `P:production.vue:103-108` | Terraforming rate breakdown: one label and value per line (`item.breakdown`) on the Rate cell | none: plain div, no icon, not focusable | **no: unique information only on hover** | pending design (candidate: row detail) |
| T-prod-2 | title | `P:production.vue:80` | "Show only this colony" (icon button, also aria-label) | icon visible | yes (duplicates visible or aria text) | pending design (candidate: short tooltip) |
| T-prod-3 | title | `P:production.vue:189` | "Show only this colony" (icon button, also aria-label) | icon visible | yes (duplicates visible or aria text) | pending design (candidate: short tooltip) |
| T-warn-1 | title | `P:warnings.vue:50` | Severity label on the check icon (Needs action, Attention, Info; also aria-label) | icon visible | partly (also shown elsewhere) | pending design: the Severity select lists the same labels; the icon legend is not otherwise visible |
| T-warn-2 | title | `P:warnings.vue:54` | "Show only {check}" (icon button) | icon visible | yes (duplicates visible or aria text) | pending design (candidate: short tooltip) |
| T-warn-3 | title | `P:warnings.vue:55` | "Mute {check}" / "Unmute {check}" | icon visible | yes (duplicates visible or aria text) | pending design |
| T-warn-4 | title | `P:warnings.vue:57` | "Cancel the snooze of the whole check" | icon visible | yes (duplicates visible or aria text) | pending design |
| T-warn-5 | title | `P:warnings.vue:58` | "Snooze {check}" | icon visible | yes (duplicates visible or aria text) | pending design |
| T-warn-6 | title | `P:warnings.vue:96` | "Mute this warning" / "Unmute this warning" | icon visible | yes (duplicates visible or aria text) | pending design |
| T-warn-7 | title | `P:warnings.vue:97` | "Cancel the snooze of the whole check" / "Cancel this snooze" | icon visible | yes (duplicates visible or aria text) | pending design |
| T-warn-8 | title | `P:warnings.vue:98` | "Snooze this warning" | icon visible | yes (duplicates visible or aria text) | pending design |
| T-log-1 | title | `P:log.vue:76` | (I) mark: "The game flags this event type to interrupt the player; the flag is read from the open save." (`INTERRUPT_TITLE`, `:165`) | the "(I)" glyph is visible, no affordance | **no: unique information only on hover** | pending design (meaning of the mark; S-10) |
| T-log-2 | title | `P:log.vue:78` | "Hidden in the game" label: "The race hid this event type in the game's Events window; the log keeps the row." (`HIDDEN_TITLE`, `:162`) | label visible, no affordance | **no: unique information only on hover** | pending design (S-10) |
| T-log-3 | title | `P:log.vue:86` | Pin button: `pinTitle` = "Pin this event" / "Unpin this event" / "Pins are unavailable" (`:870`) | icon visible | partly (also shown elsewhere) | pending design; the disabled-state reason is hover-only here, but the Pinned panel prints the reason |
| T-log-4 | title | `P:log.vue:87` | "Hide {type} events" (icon button, also aria-label) | icon visible | yes (duplicates visible or aria text) | pending design |
| T-log-5 | title | `P:log.vue:107` | (I) mark in the event dialog (same text as T-log-1) | glyph visible | **no: unique information only on hover** | pending design (S-10) |
| T-log-6 | title | `P:log.vue:108` | "Hidden in the game" in the event dialog (same text as T-log-2) | label visible | **no: unique information only on hover** | pending design (S-10) |
| T-log-7 | title | `C:log/LogPresets.vue:22` | "Rename" (icon button, aria-label has the name) | icon visible | yes (duplicates visible or aria text) | pending design |
| T-log-8 | title | `C:log/LogPresets.vue:25` | "Delete" (icon button, aria-label has the name) | icon visible | yes (duplicates visible or aria text) | pending design |
| T-tech-1 | title | `C:research/FieldsView.vue:12` | Rail meter: "{N} researched, {N} in progress"; the in-progress count appears nowhere else (the rail caption shows only "N of N researched") | meter visible, no affordance | **no: unique information only on hover** | pending design |
| T-tech-2 | title | `C:research/LinesView.vue:22` | Pip: "{name}: {status}, {cost} RP" (`pipTitle`, also aria-label); name and cost appear nowhere else on the square | square visible; colour carries status | **no: unique information only on hover** | pending design |
| T-dt-1 | v-tooltip | `P:designed-tech.vue:64-69` | Column header hint, 196 hint-bearing column slots over 30 category sets, 53 distinct strings (appendix A). Rendered on header text plus a small information icon | icon visible; not focusable; hover only | **no: unique information only on hover** | pending design (the largest single block of explanatory prose on the page; S-14) |
| T-dt-2 | title | `P:designed-tech.vue:83` | Cell title from `column.title`: 21 distinct columns (Cost cells "Materials: ..." per mineral; "N per ton" on every per hull space cell; missile endurance and fuel, stage ranges, active sensor resolution and range) | none | **no: unique information only on hover** | pending design: the per-material cost breakdown exists only here (Q-04) |
| T-dt-3 | title | `P:designed-tech.vue:160` | Compare row: hint plus side ("Higher is better" / "Lower is better" / "No better side"); `compareOnly` hints exist only here | none | **no: unique information only on hover** | pending design (S-14) |
| T-dt-4 | title | `P:designed-tech.vue:165` | Compare cell mark title ("Best: the highest value, higher is better") | arrow and label visible | partly (also shown elsewhere) | pending design |
| T-mh-1 | v-tooltip | `C:missiles/MissileHitScenarios.vue:54-59` | Column hints for Speed, ATG, ECCM, Jammer, Raw chance, Capped chance, Hits (7 strings, `COLUMNS` `:178-190`) | icon visible; hover only | **no: unique information only on hover** | pending design (S-14) |
| T-mh-2 | title | `C:missiles/MissileHitScenarios.vue:73` | "A stationary target is hit at 100 before any jammer counts" on the "n/a" cell | none | **no: unique information only on hover** | pending design |
| T-calc-1 | title | `C:production/ComponentCalculator.vue:43` | Why a component is not built (`item.why`) or what is missing (`item.missing`) on the "To build" dash | none | **no: unique information only on hover** | pending design (S-04) |
| T-man-1 | title | `C:production/ProcurementManifest.vue:40` | "A stock row with no amount: the units in the other rows are known, the total is not" on "(N known)" (local) | none | **no: unique information only on hover** | pending design (S-05) |
| T-man-2 | title | `C:production/ProcurementManifest.vue:41` | Same, remote stock | none | **no: unique information only on hover** | pending design (S-05) |
| T-man-3 | title | `C:production/ProcurementManifest.vue:44` | "Held back by a claim whose size is not known: the stock there beyond the proven reservations" on "+ N held" | none | **no: unique information only on hover** | pending design |
| T-cmd-1 | title | `P:commanders.vue:185` | Story character icon: "Story character: never retires" (Roster) | icon only | **no: unique information only on hover** | pending design (S-17: the Former panel says only "Story character") |
| T-cmd-2 | title | `P:commanders.vue:188` | Rank abbreviation: full rank name (`RankName`) (Roster) | none | **no: unique information only on hover** | pending design (S-17) |
| T-cmd-3 | title | `P:commanders.vue:211` | Bonus chip: bonus description (`bonus.description`) (Roster) | none | **no: unique information only on hover** | pending design (S-17) |
| T-cmd-4 | title | `P:commanders.vue:214` | Trait count: the trait names joined; the names are shown nowhere else (Roster) | none | **no: unique information only on hover** | pending design |
| T-cmd-5 | title | `P:commanders.vue:241` | Story character icon: "Story character" (Former) | icon only | **no: unique information only on hover** | pending design (S-17) |
| T-cmd-6 | title | `P:commanders.vue:246` | Rank abbreviation: full rank name (Former) | none | **no: unique information only on hover** | pending design (S-17) |
| T-cmd-7 | title | `P:commanders.vue:264` | Kills: "{N} t military, {N} t commercial" | none | **no: unique information only on hover** | pending design |
| T-cmd-8 | title | `P:commanders.vue:267` | Medals: the list of awards (`item.Medals`) | none | **no: unique information only on hover** | pending design |
| T-cmd-9 | title | `P:commanders.vue:270` | Bonus chip: bonus description (Former) | none | **no: unique information only on hover** | pending design (S-17) |

### Hint-bearing columns of the designed-tech table

196 slots over the 30 category sets, 53 distinct strings, rendered by one header `v-tooltip` (`P:designed-tech.vue:64-69`). Definition sites in `U:designed-tech.js`: 26 literal `hint:` properties, 15 `perSpace(` calls and 9 `perCost(` calls (the dispatch map counts 25). Distinct strings are in appendix A.

### Surfaces owned by shared components

| surface | mechanism | where | note |
|---|---|---|---|
| provenance mark | ProvenanceMark (native `title`, `cursor: help`, `C:page/ProvenanceMark.vue:2`) | 112 template sites: production 18, warnings 6, technologies page 2, designed-tech 13, commanders 32, ComponentCalculator 1, ProcurementManifest 2, DiagnosticPanel 2, FieldsView 12, LinesView 1, PathView 3, MissileHitScenarios 20 | hover-only unique (rule text and the missing inputs); owned by S0 and I |
| tile title | StatTiles `:title` on the value, note title when compact (`C:page/StatTiles.vue`) | every tile of the six pages (production, warnings, technologies, designed-tech, commanders, log tiles); text = `describeRule` / `describeResult` | hover-only unique on the value; owned by S0 and I |
| page link | PageLink `:title="text"` (`C:page/PageLink.vue:3`) | 19 template sites: production 6, warnings 1, log 2, designed-tech 2, commanders 4, FieldsView 2, LinesView 1, PathView 1 | name duplicate; owned by S0 and I |
| chart canvas | `chart-canvas :label` (aria) and the Chart.js hover tooltip configured in `timelineOptions` | production Completions (`P:production.vue:168`), log Timeline (`P:log.vue:49`) | per-bar figures hover-only; documented exception; owned by S0 |
| graph canvas | cytoscape graph, `role="img"` | PathView (`C:research/PathView.vue`) | node names inside the canvas; no tooltip; gestures (zoom, drag, click) stated only in the bottom text |
| wip notice | WipNotice (visible) | ComponentCalculator `:10`, Command structure `:306` | stays visible; not a tooltip |

## 5. Strings judged wrong or corrected

| kind | where | sentence or string (quoted) | what is wrong and the proof |
|---|---|---|---|
| **wrong** | `pages/production.vue:126` sentence 9 | "A colony with an input not known, or a production type the forecast does not cover, keeps the older check of each project against the whole stock." | WRONG. categoryOf maps every numeric production type to construction, ordnance or light naval (U:production.js:426), so there is no type "the forecast does not cover". The real gaps are a project with no stored production type, a spied NPR colony, a missing or non-positive construction period, a quantity overflow and a failed run (forecastGaps U:production.js:791-840, :931; P:production.vue:517-531). They print per row as a caution (P:production.vue:1019-1023), which stays visible. Card replacement: "A colony the cycle forecast cannot run keeps the older per-project check; the line under the project says why." |
| **wrong** | `pages/production.vue:172` sentence 4 | "Short of minerals counts only jobs at a colony the cycle forecast cannot cover, at the time they would finish if the minerals arrive. {{ timeline.skipped.unknown }} {{ timeline.skipped.unknown === 1 ? 'job has' : 'jobs have' }} no finish time known and {{ timeline.skipped.unknown === 1 ? 'is' : 'are' }} not counted." | First sentence WRONG: "counts only jobs ... at the time they would finish if the minerals arrive". A shortage row never carries a finish date: on the planned path stalled implies figure.earliest null; on the fallback path the finish is overwritten at P:production.vue:579-581; completionBins (U:production.js:1373) bins only rows whose days is not null, so the Short of minerals series (P:production.vue:876) cannot receive a job. Static reading; not exercised at runtime (see questions). Second part, "N jobs have no finish time known and are not counted", is the unknown-never-0 notice and stays visible with its mark (timeline.skipped.unknown). |
| **wrong** | `components/production/ComponentCalculator.vue:59` sentence 9 | "Armour, missile engines, civilian-line components, prototypes and obsolete components are built with the hull, and a component the race has not researched cannot be built by a project." | WRONG. buildableOf (U:component-calc.js:52-83): armour and prototypes are built with the hull; a missile engine is built with its missile; a civilian-line component is "not built by a colony"; obsolete is "the race has set it obsolete"; not researched is "the race has not researched it". Card: "No component project builds it" for any of these. The row dash carries the exact reason as a hover-only title (C:production/ComponentCalculator.vue:43). |
| **wrong** | `components/production/ProcurementManifest.vue:89` sentence 13 | "The CSV has one record for each plan, component, transport and claim." | WRONG. The records are context, component, plan, manufacture, transport and reservation (U:procurement-manifest.js:509-540), not "plan, component, transport and claim". |
| **wrong** | `components/log/ArchivePanel.vue:64` sentence 4 | "A save holds the log its own retention left, and the archive keeps every row its captures read of it." | WRONG at the cap. The archive keeps what its captures read, up to a cap, and what a cut (the cap or a clear) removed stays removed (merge comment, U:event-archive.js:286-288; record.cut, shown as the Complete from tile in C:log/ArchivePanel.vue); so it does not keep every row its captures read. Game-master-only rows are stored with a flag (EVENT_FIELDS includes SMOnly, U:event-archive.js:26) while the Events list SQL excludes them (P:log.vue:1011): see Q-03. Card replacement: "The archive keeps what its captures read, up to its cap; the oldest events are dropped first." |
| corrected in place | `pages/production.vue:126` sentence 4 | "An Engineering, Ordnance or Ground Unit Project develops a component, missile or ground unit class the race designed, for twice its stored development cost, and draws on construction capacity (ordnance capacity for an Ordnance Project); the line under the job gives the item, its cost and its minerals." | True in general, but "twice" is printed only when the stored cost equals twice the item cost within 1e-6; otherwise the line says "against" (U:development-projects.js:56-67 developmentTerms). Card: "normally twice the item's development cost; the line under the job states the stored cost". Capacity routing (ordnance for an Ordnance Project) verified in U:production.js production-type routing. |
| corrected in place | `pages/production.vue:126` sentence 6 | "A project the stock cannot finish has no date until arrivals are entered." | Holds only while the arrival does not cover the shortfall. Corrected: "no date until assumed arrivals cover what is short". The row status note (P:production.vue:91, covers mark) already states the no-date case and stays visible. |
| corrected in place | `pages/production.vue:126` sentence 8 | "A queued project starts in the cycle after a project of the same kind at that colony finishes, in queue order, if the share left is enough for it, and paused jobs keep their share and build nothing." | "Same kind" means same capacity category (construction, ordnance, light naval), U:industry-cycle.js:324-326. "Paused jobs keep their share" is true of industrial shares only; labs and slipways are kept by their own queries (P:production.vue:1129) and the Options caption (P:production.vue:42) says "labs, slipway or share". |
| corrected in place | `pages/production.vue:126` sentence 10 | "~ marks estimates." | Estimate legend, stays visible. Imprecise: approx is set only for a range or start range from order uncertainty, for every terraforming row and for a continual capacity upgrade (TaskType 8) (U:production.js, P:production.vue:119 renders the tilde). Every figure on the page is "estimated" under its registered rule, so "~ marks estimates" over-claims the contrast. Wording: "~ marks a figure carried from a range of orders, a terraforming forecast or a continual upgrade." |
| corrected in place | `pages/production.vue:127` sentence 13 | "Eligible jobs finish at the end of an assumed minimum construction increment: addition must pass a positive target, while a target of 0 means unlimited addition and has no finish date." | Verified: assumed minimum construction increment, target 0 means unlimited, U:production.js terraforming section. Incomplete: addition only; removal stop conditions are omitted (rule note production.terraformFinish). |
| corrected in place | `pages/production.vue:151` sentence 5 | "Removing them restores the colony's own stock, and nothing is kept when the race changes." | The Remove all and Remove arrival controls exist (P:production.vue:134, :147). Corrected: arrivals live in page data only (P:production.vue:366), are cleared when the race changes (watch RaceID, P:production.vue:916-919) and are never saved. Card: "Assumed arrivals are not saved." |
| corrected in place | `pages/production.vue:172` sentence 2 | "The jobs in the table are counted per {{ timeline.option.unit }} they finish in." | The scale is the horizon toggle (P:production.vue:157-160), already visible; the card names the scale without interpolating it. |
| corrected in place | `pages/production.vue:211` sentence 4 | "A paused job's share counts as idle." | True of industrial shares only. Labs used = all FCT_ResearchProject.Facilities, paused included; slipways used = tasks up to the slipway count whether paused or not (query P:production.vue:1129). The Options caption (P:production.vue:42) says paused jobs keep labs and slipway. Cross-panel conflict: ComponentCalculator counts paused projects as holding share. |
| corrected in place | `pages/production.vue:211` sentence 5 | "Colonies using everything they have are left out." | Precisely: a colony is left out when every figure is known and each is under IDLE_MINIMUM (0.5) (P:production.vue:801). The empty text "Every colony is using all its capacity." is also what shows when capacity is 0 (no-data-text, P:production.vue:185). |
| corrected in place | `components/production/ComponentCalculator.vue:59` sentence 7 | "It is marked 'at most' when sampled over a wide range and 'at least' when above the whole capacity." | Estimate label. Imprecise: the markers are the symbols less-or-equal and greater-or-equal on the Share needed tile (sharePrefix, U:component-calc.js:543-563); the words "at most" or "at least" appear only in the verdict text. Stays visible, wording from the tile. |
| corrected in place | `components/production/ComponentCalculator.vue:59` sentence 10 | "None of them is in the share." | Scope statement: components no project builds are not in the share. Reworded with the sentence above. |
| corrected in place | `components/production/ProcurementManifest.vue:89` sentence 1 | "Find which components a batch still lacks, where the stock sits and what has to be moved to the build colony, and export the plan as CSV." | Purpose. Incomplete: the panel also offers Copy text (copyText) and a manual "Hold stock back" claim control with "Units held back" (addEntry), neither named. |
| corrected in place | `components/production/ProcurementManifest.vue:89` sentence 6 | "Components built with the hull (armour, missile engines, prototypes, civilian-line and obsolete parts) have no project, so their shortage is built with the hull." | The parts listed are labelled "built with the hull" by ROUTE_TEXT for every non-project component, while the calculator gives per-cause reasons. Whether the game builds civilian-line or obsolete parts with the hull is not settled by the code (see questions); card wording: "no component project builds it". |
| corrected in place | `components/production/ProcurementManifest.vue:89` sentence 12 | "An automatic refit with Use Components on, and a task or claim that cannot be read, hold back the whole stock of the component at the colony until it is known." | Imprecise. reservationsOf (U:procurement-manifest.js:112-149): an automatic refit with Use Components on, or a repeating construction or refit task, holds back that task's stock of the components it adds or mounts at its colony; the whole stock of every component only when the classes are not known. |
| corrected in place | `pages/log.vue:55` sentence 3 | "Counts follow the search, place, and types, before the date filter." | Corrected: chart counts follow the search text, the Keywords, the System or colony place, "Only custom-coloured events" and the types (P:log.vue:451, :474-478), not only "search, place, types". They ignore the date filter (P:log.vue:744 applies dates to the list only). |
| corrected in place | `pages/log.vue:100` sentence 6 | "{{ depthText }} A row of a type the race hid in the game's Events window carries Hidden in the game; the log keeps the row either way." | Mixed. {{ depthText }} is generated visible data ("The save holds N events ...") and moves out of the footer to the Events head, stays visible. The Hidden in the game sentence is a label definition; the label itself is visible but its meaning sits in a hover-only title (hiddenTitle, P:log.vue:78, :108; constant P:log.vue:162-165). |
| corrected in place | `components/log/PinnedPanel.vue:28` sentence 6 | "A pin on this branch is shown only with this campaign and race, and a branch forked later starts with the pins of the events that had happened by the fork." | Verified: pins are stored per campaign, race and branch (U:event-pins.js:1); a later fork is seeded once from the parent with the events that had ended by the fork (seededPins, U:event-pins.js:92). Unstated cap: MAX_PINS = 500 per branch (U:event-pins.js:11, PinLimit); it should be visible where the pin button disables (pinTitle, P:log.vue:86). |
| corrected in place | `components/missiles/MissileHitScenarios.vue:156` sentence 7 | "A target's missile jammer counts only above the missile's ECCM, and then as 0.75 to the whole jammer strength." | Verified: the factor is 0.75 to the power of the whole jammer strength, not of the surplus over ECCM, and applies only above ECCM (U:missile-hit.js:28 note, JAMMER_FACTOR 0.75). The Jammer column hint and the tile note ("0.75 to the jammer strength above it") can be read as the surplus and should be reworded. |
| corrected in place | `pages/designed-tech.vue:176` sentence 4 | "Higher is better for damage, range, strength, sensitivity, capacity, power, output and hit points." | Partial. Enumerated from the column sets (scratch better.mjs, 30 categories): higher is better also for tracking speed, missile speed, ECCM, decoys, radiation, squadron, distance; the list omits them. The authoritative side is the row td title "Higher/Lower is better/No better side" (P:designed-tech.vue:160, hover-only). Card: state the rule, put the side beside the row label. |
| corrected in place | `pages/designed-tech.vue:176` sentence 5 | "Lower is better for size, cost, crew, reload time, fuel use, explosion risk and cloak rating." | Partial. Lower is better also for firing interval, recharge time, hangar and maintenance reload, maximum explosion, size in MSP; fuel use means fuel per engine-power-hour. Same fix. |
| corrected in place | `pages/designed-tech.vue:176` sentence 7 | "Arrows without a colour mark the highest and lowest value of a figure with no better side, such as a sensor's resolution." | Incomplete: uncoloured arrows also appear for a figure that has a better side when the designs are of different component types. The footer says only "no better side". |
| corrected in place | `pages/commanders.vue:103` sentence 3 | "Survey ships with a Science Department use the science officer's bonus, and that post is one rank below the rank the class requires." | Verified: SciencePosts > 0 selects the science officer one rank below the class rank; clamped at rank 1 (Math.max(1, RankRequired - 1), U:commanders.js:614). |
| corrected in place | `pages/commanders.vue:103` sentence 4 | "Other survey ships use the captain's bonus, halved for a ship over 20 hull spaces." | Verified: ClassSize over 20 gives label "Survey (half for a captain)" (U:commanders.js:655). The share is a label only: holder and candidate are compared on the same bonus, so halving does not change who is suggested. |
| corrected in place | `pages/commanders.vue:108` sentence 6 | "For a declared class over 20 hull spaces it is not: the ship's tactical multiplier takes half of the captain's Tactical there and nothing of Light Tactical, so those rows show the Tactical bonus of the holder and the candidate beside the ranking, and a candidate with a better Light Tactical is not thereby better in combat." | Verified: over 20 hull spaces the combat share is 0 for Light Tactical and half of Tactical (U:commanders.js:626; rows print "In combat: ... half of it counts", P:commanders.vue:79, :87). Governs reading the ranking; the per-row text stays visible. |
| corrected in place | `pages/commanders.vue:221` sentence 3 | "Health risk is the game's own figure (1 is the healthiest); its scale isn't documented." | Limitation stays visible: scale undocumented (docs/plans/aurcalcs/sql-fleet.md:93 says an integer 1 to 10). The page also tints values of 6 and above in the warning colour (P:commanders.vue:204) with no explanation; that cue is unstated. |
| corrected in place | `pages/production.vue:185` | "Every colony is using all its capacity. / This colony has no idle capacity." | Empty state; imprecise: also shown when capacity is 0, which is not "using all". Needs a distinct state wording or a state card; wording fix recorded, not designed here. |
| corrected in place | `components/production/ProcurementManifest.vue:37` | "ID {id} · {routeText(item)}" | Route text (ROUTE_TEXT) labels every non-project component "built with the hull" (question Q-07). Visible data. |
| corrected in place | `pages/warnings.vue:23` | "A snoozed warning is kept out of the tiles and the lists until the game date chosen, or until it clears or changes materially. A permanent mute outranks a snooze, and a snooze belongs to one branch of the campaign." | Options caption of "Show snoozed warnings". Verified: mute outranks snooze (`P:warnings.vue:456-459`). Incomplete: a forked branch is seeded once with the parent's records set by the fork (`U:warnings/snoozes.js:10`, `seeded`); a date snooze does not apply while the game time is unknown, and "until it changes materially" holds only while the check's options are those it was set under (`U:warnings/snoozes.js` header rules 3 and 4): neither is stated. Stays with the control. |
| corrected in place | `pages/log.vue:25` | "Records the race's events on this branch, so the ones a later save no longer holds stay readable. Up to {{ count(eventCap) }} events are kept, about {{ capSize }} as stored (an estimate). Switching it off keeps what was recorded." | Options caption for "Keep an event archive". Cap and estimate stay visible. Incomplete: does not say the oldest events are dropped at the cap (`record.cut`, Complete from tile). |
| corrected in place | `utilities/log-diagnostics.js:70` | "Hidden in the game's Events window / Not in this save's event table" | Chip texts (MARK_TEXT). The first is the same notion as the Events panel label "Hidden in the game" with different wording (S-10). |
| corrected in place | `pages/technologies.vue:21` | "The race has {{ count }} starting tech points left. The game's Research tab can spend them on techs instantly." | Count is verified: FCT_Race.StartTechPoints read (`U:research.js:632`). The second sentence (instant spending in the game's Research tab) is NOT verifiable in code or docs found (question Q-02). Wording shown as a hypothetical until settled; stays visible either way. |
| corrected in place | `components/research/FieldsView.vue:161` | "Techs the race has no way to research: found only in ruins, owned by another empire, or behind a technology the game doesn't provide. A tech with points saved from cancelled research stays in the game's list even so, and is shown here with those points, marked not researchable." | Caption of Out of reach. Incomplete: `BLOCK_REASONS` has four reasons (ruin, foreign, no-prerequisite, prerequisite that cannot be researched; `U:research.js:137-142`); the fourth is missing. Second sentence (saved points stay in the game's list) verified by `inList` and `hasSaved` (`FieldsView.vue:415`). Stays visible: it governs reading the panel. |
| corrected in place | `components/missiles/MissileHitScenarios.vue:309-311` | "The fastest target hit at the cap, under the jammer and modifier entered / The target speed that halves the raw chance, under the jammer and modifier entered / A jammer at or below the ECCM has no effect; above it the chance is multiplied by 0.75 to the jammer strength" | Tile notes (visible). The third carries the ambiguous wording above. |
| corrected in place | `pages/designed-tech.vue:127` (category note: missile, sentence 5) | "A ship decoy's warhead is a signature, not damage, and has no such figure." | See finding F-1 (counted in the dynamic-note rows above). |

Defects found on the way (code behaviour, not copy):

| id | where | finding |
|---|---|---|
| F-1 | designed-tech Compare | Absent shown as zero. `augmentMissile` derives `WarheadPerMSP` and `WarheadPerCost` as 0 for a ship decoy (`U:designed-tech.js:668-669`); the table hides numeric 0 (`cellOf`), but `compareMarks` reads the raw value (`:937-940`) and neither column has `skipZero`, so a decoy is ranked as a real 0 (worst). The hint says "A ship decoy has none." |
| F-2 | MissileHitScenarios | Jammer hint and tile note ("0.75 to the jammer strength above it") are open to the reading "surplus over ECCM"; the factor is 0.75 to the power of the whole strength once it exceeds ECCM (`U:missile-hit.js:28`). |
| F-3 | Rule note `commanders.specialistPost` | Says a save that does not store the Senior CO setting "keeps the class's rank for the post and says so"; `captainRank` returns an unknown level instead (`U:commanders.js:584-590`), which the bottom text sentence 7 states correctly. The rule note is stale (provenance popover text). |
| F-4 | LinesView / `buildLines` | Sort is `a.cost - b.cost` (`U:research.js:344`), so an unstored cost sorts as 0, contradicting the comment at `:327` ("no stored cost last") and the caption "cheapest first". |
| F-5 | Idle capacity | The empty text "Every colony is using all its capacity." also shows when capacity is 0 (`P:production.vue:185`). |
| F-6 | Unstated caps and exclusions | MAX_PINS 500 (`U:event-pins.js:11`), MAX_COMPARE 3 (`P:designed-tech.vue:219`), DIAGRAM_LIMIT 150 (stated in the export only, `U:hierarchy-export.js:20`), the archive cap (stated in the Options caption; the drop-oldest behaviour is not). |
| F-7 | Paused jobs | Idle capacity counts an industrial paused share as idle; the Component calculator counts paused projects as holding share ("paused ones included"); Options caption says paused jobs keep their share. |
| F-8 | Survey halving | "halved for a ship over 20 hull spaces" does not change who is suggested: holder and candidate are compared on the same raw bonus (`U:commanders.js:655`, share unused in ranking); the halving only labels the post. |
| F-9 | Warnings rule lines with page assumptions | The rule lines for "self-sustaining colonist destination" (10 million) and "fully trained ship" (500 points) state figures as fact; their evidence notes call both page rules, not game figures (`U:warnings/colonies.js:116`, `ships.js:397`). |

## 6. Questions the code could not settle

- **Q-01** Short of minerals series. Static reading says the Completions series "Short of minerals" (`P:production.vue:876`) cannot receive a job: a shortage row has no finish date (planned path: stalled implies `figure.earliest` null; fallback path overwrites the finish at `P:production.vue:579-581`) and `completionBins` (`U:production.js:1373`) bins only rows with a finish time. Not exercised at runtime. A smoke on a short project would settle whether the series is dead and the bottom text sentence 4 is wrong or only unreachable.
- **Q-02** technologies tile: "The game's Research tab can spend them on techs instantly." (`P:technologies.vue:21`). The code only reads `FCT_Race.StartTechPoints` (`U:research.js:632`); no doc found. Verification needs the game or its manual.
- **Q-03** Game-master-only events: the Events list SQL excludes them (`coalesce(L.SMOnly,0)=0`, `P:log.vue:1011`), the Diagnostic skips them (`U:log-diagnostics.js:248-251`), and the archive stores them with a flag (`SMOnly` in `EVENT_FIELDS`, `U:event-archive.js:26`). No visible string says any of this. Is the exclusion intended, does the archive list apply it, and where should it be stated?
- **Q-04** Designed-tech Cost cells: the per-material breakdown exists only in a native title (`materialsTitle`, `U:designed-tech.js:366`), and the header hint itself says "Hover a cost for its materials". Destination (expanded row, popover, or a column) depends on the design; the expander exists only for mountable categories.
- **Q-05** Log: "(I)" and "Hidden in the game" (Events) versus "Hidden in the game's Events window" (Diagnostic): one marker vocabulary or two?
- **Q-06** Commanders rankings: "as the game ranks governors" and "as automatic assignment requires" are stated as fact in the bottom text; the rule notes call them estimated, from the game's documented assignment order, not compared with an assignment the game made (`U:commanders.js` rules `governorBonus`, `shipBonus`). Keep an estimate qualifier in the card?
- **Q-07** Does the game build civilian-line or obsolete components with the hull? ProcurementManifest labels every non-project component "built with the hull" (`ROUTE_TEXT`), while the calculator reports per-cause reasons ("not built by a colony", "the race has set it obsolete"); the code cannot settle it.
- **Q-08** Game-window claims with no code proof: "Governor tab of the Economics window" (`P:commanders.vue:57`, `:955`), "Retain is pressed for them in the Commanders window" (`P:commanders.vue:289`), "The game deletes a commander who retires or dies when the game is saved" (only the code comment `U:commanders.js:81`).
- **Q-09** PathView facts are cut to four (`facts.slice(0, 4)`, `C:research/PathView.vue:191`): in a state with five facts the last (usually "Opens") is dropped silently. A defect or intended? It decides what an explanation of the facts card may promise.
- **Q-10** Does the Timeline chart follow the archive source when "Archive" is the list source, or only the open save? Not verified (S-11).
- **Q-11** Health risk: the roster tints values of 6 and above in the warning colour (`P:commanders.vue:204`) with no stated meaning; source docs only ("The reference treats 6 as poor health").
- **Q-DT-1** Hint anchors. The 53 header hints are generated through a column slot loop; one `v-guide-anchor` per hint is not expressible without per-column ids. The unit that owns hint prose (column, category, panel) is a design decision.
- **Q-DT-2** Category notes state game design formulas with no code path: armour (1), reactor (5), magazine (42), cloak (41), launcher (3, including the 0.3 modifier), decoy launcher (51), shield (12), category 43, species (47) and the obsolete-pickers rule in `RULE_NOTE`. They could be verified only against the game or `docs/` research; their rules are not registered as checked.
- **Q-DT-3** Missile fire control note (24): "a target of Resolution x 50 tons or larger". For a missile target `missileFireControlSignature` compares the size in MSP with the resolution (`U:design-rules.js:1193-1194`). Which unit applies to which target is not settled.
- **Q-DT-4** MAX_COMPARE = 3 (`P:designed-tech.vue:219`): the checkbox disables with no stated reason.

### Page-context questions

Recorded, not decided. The panel-scoped direction means a panel may be mounted without the controls of its page.

- **PC-0** Panel identity. The frozen rule keys topics and anchors by page key (`<pageKey>.<area>`). Under the AE-163 section model each panel gets a section identity. Whether topic ids stay page-key prefixed, or take the section id, is a design decision; the ids proposed in section 3 follow the frozen rule only.
- **PC-1** Every one of the six pages gates all panels on one page-level `load-state` (`ready`, failed inputs). A mounted section needs its own loading and error state. Only the Command structure panel already has its own (`P:commanders.vue:307`).
- **PC-2** /production: the type chips, Rows toggle, Options (Queued jobs, Paused jobs) and the arrivals drive Work in progress, Completions and the Component calculator together. Which of these controls travel with a section is unknown.
- **PC-3** /production: one colony focus (`focusId`) is shared by Work in progress and Idle capacity.
- **PC-4** /warnings: Severity, Group, Search warnings, tiles and Options sit above all seven panels; Idle fleets and Maintenance supplies affect single panels.
- **PC-5** /log: the toolbar and Options drive Timeline and Events; the archive switch decides whether Archive exists; Pinned is made from Events.
- **PC-6** /technologies: the view toggle, the field rail, "Search technologies" and the technology picked in Path select what each card shows. Whether the five Fields expansion panels are five sections or one is undecided.
- **PC-7** /designed-tech: Category, Search and Filters drive the table; Compare exists only after picks in the table; Missile hit chance exists only for the missile category and follows the table filters.
- **PC-8** /commanders: whether guidance belongs to the "Better assignments" card or to each of its four views; stat tiles and the deep-link focus chip are page-level.
- **PC-9** Deep links (`focus*` queries) restrict panels on commanders (commander, colony), production (colony) and designed-tech (design, missile); a section opened on a custom page has no such query.

## 7. Changes needed in shared components (not owned here)

| component | owner | change or constraint |
|---|---|---|
| ProvenanceMark | S0 / I | Native `title` today (`C:page/ProvenanceMark.vue:2`), 112 sites in this slice carry unique information only on hover. Any panel-scoped help surface must let a mark be reached by keyboard and touch; nothing in slice A can change this. |
| StatTiles | S0 / I | `:title` on the value (`C:page/StatTiles.vue`); every tile of the six pages carries rule text there. |
| LoadState | S0 / I | Used once per page; sections need their own (PC-1). |
| PageLink | S0 / I | Generated `:title` (`C:page/PageLink.vue:3`), 19 sites. |
| ChartCanvas | S0 / I | Chart.js hover tooltips (production Completions, log Timeline) are canvas-only; the aria label is the only text alternative. |
| WipNotice | S0 / I | Stays visible (Component calculator, Command structure). |
| HistoryButtons | I | Rendered only by `layouts/default.vue`; no change from slice A. |

## 8. Seeded components outside slice A

| component | slice | evidence |
|---|---|---|
| FleetStations | slice C | Imported by `pages/logistics.vue`, not by any slice A route; the seed and the dispatch footer count attribute one footer to it. |
| ColonistFloor | slice B | Imported by colony-outlook. |
| MissionBriefPanel | slice E | Imported by propulsion. |
| HistoryButtons | slice I | Rendered only by the layout. |

## Appendix A. Distinct hint strings of the designed-tech table (`U:designed-tech.js`)

| # | column text(s) | hint (quoted) | categories | kind |
|---|---|---|---|---|
| 1 | Strength / HS | "Strength per hull space." | 1 | per hull space (Filters switch) |
| 2 | Strength / BP | "Strength per build point." | 1 | compare row only |
| 3 | Size (t) | "Tons. One hull space is 50 tons." | 28 | header |
| 4 | Cost | "Build points. Hover a cost for its materials." | 29 | header |
| 5 | HTK | "Hits to kill. A hit of at least this much damage destroys the component and spends that much of itself on it; a smaller hit destroys it with a chance of damage / HTK and goes no further. At 0 or 1 any hit destroys it, and at 0 the whole hit carries on to the next component." | 28 | header |
| 6 | Damage | "Damage a single firing does, shown as damage × shots when a firing has several." | 7 | header |
| 7 | Interval | "Time between firings: the capacitor recharge time, in steps of 5 seconds." | 6 | header |
| 8 | Power | "Power one firing takes from the capacitor." | 6 | header |
| 9 | Capacitor | "Power the capacitor recharges each step." | 6 | header |
| 10 | Damage / HS | "Damage a single firing does per hull space of the weapon." | 7 | per hull space (Filters switch) |
| 11 | Damage / s | "Damage a firing does over the seconds between firings, at point-blank range." | 7 | compare row only |
| 12 | Damage / s per HS | "Damage per second per hull space of the weapon." | 7 | per hull space (Filters switch) |
| 13 | Damage / s per BP | "Damage per second per build point." | 7 | compare row only |
| 14 | Missile size / HS | "Largest missile, in MSP, per hull space of the launcher." | 1 | per hull space (Filters switch) |
| 15 | Reload | "A launcher marked hangar only reloads in a hangar deck." | 1 | header |
| 16 | Warhead / MSP | "Warhead strength, all its warheads together, per MSP of the missile. A ship decoy has none." | 1 | per hull space (Filters switch) |
| 17 | Warhead / BP | "Warhead strength, all its warheads together, per build point. A ship decoy has none." | 1 | compare row only |
| 18 | ATG | "Active terminal guidance, shown as its bonus over 1." | 1 | header |
| 19 | Power / HS | "Engine power per hull space." | 1 | per hull space (Filters switch) |
| 20 | Power / BP | "Engine power per build point." | 1 | compare row only |
| 21 | Fuel per EP-hour (L) | "Litres of fuel the engine burns per engine-power-hour." | 2 | header |
| 22 | Capacity / HS | "Capacity per hull space." | 3 | per hull space (Filters switch) |
| 23 | Capacity / BP | "Capacity per build point." | 3 | compare row only |
| 24 | Per second | "Shield strength restored each second: strength over recharge time." | 1 | header |
| 25 | Strength / HS | "Shield strength per hull space." | 1 | per hull space (Filters switch) |
| 26 | Per second / HS | "Shield strength restored each second, per hull space." | 1 | per hull space (Filters switch) |
| 27 | Strength / BP | "Shield strength per build point." | 1 | compare row only |
| 28 | Range (mKm) | "Against a target of Resolution × 50 tons or larger. A smaller target is seen at a shorter range." | 2 | header |
| 29 | Strength | "The sensor strength of the whole component, its strength per hull space times its size." | 2 | header |
| 30 | Strength / HS | "Sensor strength per hull space: the strength of the sensor tech, the same at every size." | 2 | per hull space (Filters switch) |
| 31 | Strength / BP | "Sensor strength per build point, from the stored cost: under the current design rule the ECCM a design carries is what raises the cost, and electronic hardening adds nothing. A design stored under an older rule keeps the cost it was stored with." | 2 | compare row only |
| 32 | Sensitivity / HS | "Sensitivity per hull space: the sensitivity of the sensor tech, the same at every size." | 2 | per hull space (Filters switch) |
| 33 | Sensitivity / BP | "Sensitivity per build point, from the stored cost: under the current design rule a passive sensor costs its sensitivity in build points, and electronic hardening adds nothing. A design stored under an older rule keeps the cost it was stored with." | 2 | compare row only |
| 34 | Range vs 10 (mKm) | "Range against a target whose signature is 10." | 2 | header |
| 35 | Range vs 100 (mKm) | "Range against a target whose signature is 100." | 2 | header |
| 36 | Range vs 1000 (mKm) | "Range against a target whose signature is 1000." | 2 | header |
| 37 | Range vs 10000 (mKm) | "Range against a target whose signature is 10000." | 2 | header |
| 38 | Capacity (t) | "The largest ship the drive jumps alone." | 1 | header |
| 39 | Squadron | "The most ships it jumps together as a squadron." | 1 | header |
| 40 | Capacity / HS (t) | "Tons of ship the drive jumps per hull space of the drive." | 1 | per hull space (Filters switch) |
| 41 | Capacity / BP (t) | "Tons of ship the drive jumps per build point." | 1 | compare row only |
| 42 | Output / HS | "Output per hull space." | 1 | per hull space (Filters switch) |
| 43 | Output / BP | "Output per build point." | 1 | compare row only |
| 44 | ROF | "Shots every five seconds." | 2 | header |
| 45 | Cloak rating | "The share of its signature a ship under the cloak keeps: 0.07 hides 93% of it." | 1 | header |
| 46 | Ship size / HS (t) | "Tons of ship the cloak hides per hull space of the device." | 1 | per hull space (Filters switch) |
| 47 | Capacity | "Missile size, in MSP, the magazine holds." | 1 | header |
| 48 | Capacity / BP | "Missile size, in MSP, held per build point." | 1 | compare row only |
| 49 | ROF / HS | "Shots every five seconds per hull space of the whole mount: cannon, turret, fire control and sensor." | 1 | per hull space (Filters switch) |
| 50 | Power / MSP | "Missile engine power per MSP of the engine." | 1 | per hull space (Filters switch) |
| 51 | Power / BP | "Missile engine power per build point." | 1 | compare row only |
| 52 | Decoy size / HS | "Largest decoy per hull space of the launcher." | 1 | per hull space (Filters switch) |
| 53 | MF reload | "Reload at a maintenance facility." | 1 | header |
