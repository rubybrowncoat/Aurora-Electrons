# Slice C guide coverage

> **Migrated (AE-GUIDE-06):** All 25 Slice C debt entries drained (`legacy-debt/C.json` = `[]`) across `/logistics`, `/hauling`, `/information`, and `/routes` (14 Vue files, 4 guide modules, and all 16 `W-*` factual findings resolved).

Owns this coverage section and `src/renderer/utilities/guide/legacy-debt/C.json` only. The root index is integration-owned. Stage 1 (inventory and dispositions): no `src/` file was touched, no helper was used (`helper_slot: 0`).

Base: `feature/contextual-guide` at `94e45b0489bbccee70e982995e23a6546d9aeebb`. Routes: `/logistics`, `/hauling`, `/information`, `/routes`. Evidence read-only from `.github/exports/` (DIM tables), `docs/DATABASE.md`, and the source named in each row.

## How to read this file

**Panel-scoped.** Per the owner direction received during stage 1, every explanation here belongs to its panel. No page-level overview topic, tour step or page introduction is proposed. Ids are `<pageKey>.<panel>` (frozen rule: page-key prefix, one `v-guide-anchor` site per id, copy as string literals, no figures interpolated, state-dependent wording through card `state` selectors). Where an explanation is shared by several panels it is listed in section "Shared explanations" (SH-nn) with the panels named, and the sentence rows point at it. Anything whose home depends on the final design is marked `pending design`. "Card" below means the panel's own guide entry; whether it renders as a card, popover or section help is not decided here. The dispositions themselves (purpose first, derivation in detail, limits visible) do not depend on that.

**Codes in the Code column**

| Code | Meaning |
| --- | --- |
| B | card body (purpose or instruction, first layer) |
| D | card detail (derivation, provenance) |
| V | stays visible, wording kept (limit, unknown versus 0, estimate label, unsupported state, anything that governs a figure) |
| S | split: the sentence mixes kinds; the destination column names each part |
| F | imprecise or incomplete against the code: reword before it is placed (correction in the destination column) |
| X | wrong or unsupported against the code: delete or replace (correction in the destination column) |
| R | redundant: drop, the content is stated by another element that stays |
| T | short tooltip |

**Paths.** Code paths are from the repository root. In destination and evidence cells `U:` is `src/renderer/utilities/`, `P:` is `src/renderer/pages/`, `C:` is `src/renderer/components/`, `M:` is `src/renderer/mixins/` (expanded in the text below). Wrong-against-code tags look like `W-name` and resolve in "Strings wrong against the code".

**Proposed copy.** Correcting rows say what the corrected claim must state. The final wording is stage 2 work and must follow the frozen copy rules (impersonal voice, no identifiers, no release numbers, no interpolated figures; no first-person word, including the game noun before punctuation).

## Counts

| Measure | Count |
| --- | --- |
| Panels (per panel section below) | 25: /logistics 11, /hauling 7, /information 3, /routes 4. Three are conditional (harvesters, supply ships, route detail); one embedded (`hauling.reserves`) |
| Legacy `.panel-foot` blocks | 27 blocks (30 counted occurrences: three elements carry a second marker; the ceilings match the debt table) |
| Foot items dispositioned | 189 (sentences and computed placeholders; the computed texts `versionNote`, `fillNote`, `idleNote`, `payoutNote`, `groupingText`, `shockFoot` count once each) |
| Other explanatory strings | 66 entries (57 in panels, 9 in page chrome; an entry may group a family of generated texts) |
| Tooltip surfaces (sites) | 56: 46 in templates (44 `title`, 2 `v-tooltip`, the debt ceiling), plus 8 stat-tile `title` entries, 1 map node `title`, 1 chart tooltip callback outside the scanner |
| Of which invisible without hovering | 49 (48 hover only, 1 `v-tooltip` hover and possibly focus, Q-08). 8 of the 49 are control labels; 41 carry explanation. 7 sites repeat text that is visible elsewhere (redundant). Behind these sites the generated texts multiply: EmpireSummary 8 + 3 + 4 = 15 texts, Route order 3 |
| Hint-prop surfaces outside hover | 4 families visible (Options menu hints on /information and /routes once the menu is open, Avoid menu hints, the picker hint) plus the tile value-as-title fallback (hover): see the end of the surface inventory |
| Strings judged wrong against the code (`X`) | 5: W-summary-fractions, W-commercial, W-military-colony, W-truth-between, W-version-harvester (the last pending Q-01) |
| Imprecise or incomplete strings (`F`) | 13 foot items, 11 findings (W table: 11 `F` and 5 `X` findings, 16 in total) |
| Redundant items to drop (`R`) | 3 foot items; 5 tooltip sites that only repeat a caption that stays visible (a further 2 repeat visible text and are left to design) |

Foot item dispositions: B 27, D 95, F 13, R 3, S 12, T 1, V 34, X 4 (total 189).

## Remaining legacy-pattern debt

Carried from the S0 sample (the foundation shard is absent at the base: Q-07). 25 entries, 76 occurrences (footer 30, tooltip 2, title 44).

| File | Route/context | Pattern | Ceiling | Owning routes |
| --- | --- | --- | --- | --- |
| components/hauling/RouteDesires.vue | shared:hauling | footer | 1 | /hauling |
| components/hauling/RouteGroups.vue | shared:hauling | footer | 1 | /hauling |
| components/logistics/EmpireSummary.vue | shared:logistics | footer | 1 | /logistics |
| components/logistics/EmpireSummary.vue | shared:logistics | title | 3 | /logistics |
| components/logistics/FuelReserves.vue | shared:logistics | title | 2 | /logistics |
| components/logistics/MspSupply.vue | shared:logistics | footer | 1 | /logistics |
| components/logistics/MspSupply.vue | shared:logistics | title | 1 | /logistics |
| components/logistics/ResourceReserves.vue | shared:logistics | footer | 2 | /hauling, /logistics |
| components/logistics/ResourceReserves.vue | shared:logistics | title | 7 | /hauling, /logistics |
| components/routes/StopList.vue | shared:routes | footer | 1 | /routes |
| components/routes/StopList.vue | shared:routes | title | 6 | /routes |
| pages/hauling.vue | /hauling | footer | 8 | /hauling |
| pages/hauling.vue | /hauling | tooltip | 1 | /hauling |
| pages/hauling.vue | /hauling | title | 4 | /hauling |
| pages/information.vue | /information | footer | 6 | /information |
| pages/information.vue | /information | title | 6 | /information |
| pages/logistics.vue | /logistics | footer | 4 | /logistics |
| pages/logistics.vue | /logistics | title | 10 | /logistics |
| pages/routes.vue | /routes | footer | 3 | /routes |
| pages/routes.vue | /routes | tooltip | 1 | /routes |
| pages/routes.vue | /routes | title | 2 | /routes |
| components/fleets/FleetStations.vue | shared:fleets | footer | 2 | /logistics |
| components/fleets/FleetStations.vue | shared:fleets | title | 1 | /logistics |
| components/page/FleetProfile.vue | shared:page | title | 1 | /hauling, /information |
| components/page/HandlingBreakdown.vue | shared:page | title | 1 | /hauling, /information |

## Shared explanations

Explanations that more than one panel needs. A panel-scoped model has to give each panel its own statement of these, or a way to share one. Listed here so the question is visible; nothing is assumed solved.

| Id | What is shared | Panels (and sentence rows) | Note |
| --- | --- | --- | --- |
| SH-01 | Loading strength: the one-bay rule for a ship over 500 t, the Logistics bonuses counted as 1 when the save cannot settle them, "a class whose ability to load is not known has no time". Same rule, three wordings. | hauling.plan (foot sentences 4, 6), hauling.routes (183 sentences 6, 7, 9), information.classes (139 sentences 3, 4); the breakdown table (Own, Technology, Additive, officer factors, Crew, Strength, Time) in src/renderer/components/page/HandlingBreakdown.vue is rendered in the expanded row of hauling.routes, information.classes and (through the fleet profile) information.fleets | One explanation, three panels, plus a shared component. Each panel states what it times; the rule itself needs one home. pending design. |
| SH-02 | Fleet speed, burn share and hangar/tow rules: a fleet sails at its slowest independent ship's speed; each ship burns at its own engine power scaled by that share; a ship in a hangar or under tow burns none and its holds are not counted. | hauling.routes (186 sentences 1-4), information.fleets (253 sentences 2-6); src/renderer/components/page/FleetProfile.vue is rendered in both | Duplicated nearly word for word. pending design. |
| SH-03 | Jump shock wait: a transit takes no time; each jump is followed by a crew delay; the wait is a range timed at the upper case; the retry allowance is up to 12 hours at the longest 6 hour subpulse; the dust cap (armour × 2500 over density). | hauling.routes (189 sentences 1-8), information.fleets (253 sentences 8-10), routes.detail (`shockFoot` variants), and the Fastest time order hint on the Route toolbar | Three panels and one toolbar control state the same mechanics in different depth. pending design. |
| SH-04 | Position propagation: bodies that move are placed where they will be on arrival (a one-orbit limit for eccentric bodies only), the figure on saved positions is shown beside, and the reasons a position stays saved are listed ("Static: …"). | hauling.plan (89 sentences 1-4), hauling.routes (192 sentences 1-7), routes.stops (slot sentence 5), information.classes and information.fleets (the "Static:" and "Propagated" captions); the positions caption src/renderer/components/page/RoutePositions.vue sits inside the panel on /hauling and at page level on /information and /routes | Five panels plus a caption component with no stable host (Q-06). pending design. |
| SH-05 | Version note: a state-dependent sentence when the save does not state its game rules (the landing rule is not verified; on /logistics also "every figure is an estimate"). | logistics.tankers, logistics.harvesters (own wording, src/renderer/pages/logistics.vue:566-568), hauling.plan, hauling.routes, information.classes, information.fleets (src/renderer/utilities/transport.js:181) | Stays visible in each panel (an unverified-state notice); one sentence, six hosts, two wordings. Q-01. |
| SH-06 | Fuel service rules: a colony with a spaceport or refuelling station serves from stock above the local reserve; tankers with an undamaged transfer system serve from fuel above the class minimum and the local reserve; a rate under 20,000 L/h serves recipients of 20 hull spaces or less. | logistics.tankers (147 sentences 3-7), information.fleets (254 sentences 1-3) | The 20 hull space gate is applied only on information.fleets (a recipient exists); on logistics.tankers it is a stated limit (W-recipient). |
| SH-07 | The whole reserves ledger explanation (13 sentences, minimums, order of events, exclusions). | logistics.reserves (supplies), hauling.reserves (minerals, embedded in the Hauling plan panel) | One component, two hosts, different resource kinds. Anchor ownership: a page-owned wrapper on each page, not one id in the component (no shared id, frozen rule 1). Whether hauling.reserves is a panel or a section of hauling.plan is pending design. |
| SH-08 | Avoid options: three settings (danger, alien systems, "no auto-route" systems), the caption "The system a run starts in is never kept out of", and the scope statement that route rows ignore them. | hauling.plan (the menu sits in its header; sentences 8, 9), information.classes (toolbar; the settings also change information.fleets runs); src/renderer/components/page/AvoidOptions.vue | The foot on /hauling lists two of the three settings (W-avoid-third). The control is shared; its explanation is not tied to one panel. |
| SH-09 | Options menu on /information: four checkboxes, each about a different panel (stabilised jump points: classes and fleets; Lagrange: classes and fleets; Idle work orders: information.orders; Take only what the run needs: information.fleets). On /routes the Options menu (Civilian shipping, Stabilised jump points only, Use Lagrange points) and the Route order toggle act on routes.stops, routes.detail and routes.distances together. | information.classes, information.fleets, information.orders; routes.stops, routes.detail, routes.distances, routes.map | One control, several panels. pending design (Q-06). |
| SH-10 | Column semantics repeated across tables: Round trip, Trips / yr, Tons / yr, Colonists / yr, Fuel / trip, Fuel / yr, Cycle, Moves / yr. | information.classes, information.fleets, hauling.routes, hauling.classes (Bn km / yr, Fuel / yr), the class table inside hauling.plan (Round trip, One ship, All its ships) | Each panel needs the definition of its own columns; wording would be identical in three. pending design. |
| SH-11 | Service definitions: refuelling point, resupply point, ordnance transfer point (and the REF, RES, ORD column keys). | logistics.refineries (chips Refuel and Resupply, hover text), logistics.empire-summary (REF, RES, ORD hover text and foot sentence 14), information.fleets (254 sentence 1), information.classes (the "no spaceport or cargo shuttle station" clause) | Two hover wordings already differ (the Empire summary adds ship modules near the colony and "starport": W-starport). |
| SH-12 | Maintenance capacity and production: capacity = facilities × racial capacity × the colony's modifiers (+ economic modifier); production = facilities × racial rate × 4 × modifier; coverage = capacity / tonnage × economic modifier, at most 100%. | logistics.maintenance (foot 7, 8; Rules used), logistics.empire-summary (4, 9), logistics.msp-supply (4) | The two tables differ in whole-ton cuts and grouping (W-summary-economic); each panel must say which figure it shows. |
| SH-13 | Minimum and reserve vocabulary: game minimum, class minimum, local (player) reserve, "fill reserves". | logistics.tankers (FuelReserves form), logistics.reserves, hauling.reserves, hauling.plan ("Fill reserves" switch; foot 86 sentences 2, 3) | Same words, different resources (fuel, MSP, minerals). |
| SH-14 | Player records: "Share with every branch of this campaign", "a record applies only while its identity is established by the save or confirmed by the player", the stale label. | logistics.tankers (fuel reserve form), logistics.reserves, hauling.reserves, logistics.fleet-stations, hauling.desired | Five panels carry a record form with the same switch and the same identity rule. |
| SH-15 | Unknown versus nothing: a dash means a figure the save does not give or a figure of nothing; "—" with a provenance mark means unknown. The wording differs by panel (the Empire summary dash also covers negative figures). | every table panel; marks are slice I | Panel-specific legends stay visible; no shared card is proposed. |
| SH-16 | Cross-panel and positional references in current text: "below", "above", "beside", "the Maintenance table", "the Fuel table", "Route Finder", "Transport", "Civilian tile". | hauling.plan (86 sentence 9), logistics.maintenance (277 sentence 9), routes.stops (slot sentences 2, 6, 7), logistics.empire-summary (sentences 8, 10), hauling.routes (183 sentence 5), information.classes (139 sentence 7) | These sentences assume a page layout. Under panel composition they must name the panel or be removed. |

## `/logistics`

Five views of one page, selected by a toggle: Fuel (five panels), Maintenance supplies (three), Reserves, Empire summary, Fleet stations. The panels share colony, ship and modifier reads; a failed read shows once at page level.

#### `logistics.fuel-balance`: Fuel balance per year

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/logistics.vue:24-43 |
| Summary string (`data-summary`) | "Compare yearly fuel production from refineries and harvesters with ship fuel use." |
| Controls as they appear | No control of its own. The page-level view toggle (Fuel, Maintenance supplies, Reserves, Empire summary, Fleet stations) decides whether it shows. |
| Intended use | Reads the yearly fuel made (refineries and harvesters) against ship fuel use, as a range between two burn estimates. |
| Inputs and data sources | Colonies (refineries, Sorium, fuel stockpile), harvester fleets, ships and tankers (`colonies`, `harvesters`, `maintenanceShips` reads, src/renderer/pages/logistics.vue:945-1032); `fuelTotals` at src/renderer/pages/logistics.vue:587-592; the whole page waits on `ready`. |
| Data states that matter | Loading and failed reads are the page-level LoadState; unknown colonies and harvesters are counted out and named ("n colonies not counted", tile notes src/renderer/pages/logistics.vue:756); the range shows low and high burn. |
| Proposed topic and anchor id | `logistics.fuel-balance`, one panel-scoped topic; no page-level topic |

No `.panel-foot` today.

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/logistics.vue:39 | "Burn is estimated two ways: each ship's lifetime average (distance travelled against time at full speed), and every ship that moved in the last increment running at full power all year." | caption (sentence 1) | S: visible (it states that the burn is an estimate and which two estimates) with the derivation in detail | src/renderer/utilities/logistics.js `fullPowerBurn` rule note ("an upper bound"); src/renderer/pages/logistics.vue:587-592 `fuelTotals` low and high |
| src/renderer/pages/logistics.vue:39 | "The truth is usually between them." | caption (sentence 2) | X: delete. No code or rule note establishes it; the range is the minimum and maximum of the two estimates by construction, so the sentence claims a likelihood the code does not support (W-truth-between) | src/renderer/utilities/logistics.js `fullPowerBurn` ("an upper bound"); src/renderer/pages/logistics.vue:587-592 |

#### `logistics.burn`: Burn by class

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/logistics.vue:45-59 |
| Summary string (`data-summary`) | "Compare estimated yearly fuel burn by class using lifetime averages and full-power burn for ships moving now." |
| Controls as they appear | Chart legend: Lifetime average, Moving now, full power. |
| Intended use | Shows estimated yearly burn per ship class under the two estimates. |
| Inputs and data sources | `burnRows`, `burnChart` (src/renderer/pages/logistics.vue:600-624); `fullPowerBurn` (src/renderer/utilities/logistics.js). |
| Data states that matter | Populated chart; empty: "No ships with engines and fuel tanks." (src/renderer/pages/logistics.vue:55); loading and error at page level. |
| Proposed topic and anchor id | `logistics.burn`, one panel-scoped topic; no page-level topic |

No `.panel-foot` today.

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/logistics.vue:55 | "No ships with engines and fuel tanks." | empty state | V: stays visible | src/renderer/pages/logistics.vue:55 `burnRows.length` |
| src/renderer/pages/logistics.vue:629-644 | Chart tooltip label "{series}: {litres} a year" | chart readout (hover) | pending design (data readout of a chart; slice I owns the chart component) | src/renderer/pages/logistics.vue:629-644 `burnOptions` |

Tooltip surfaces: T-015 (rows in the surface inventory).

#### `logistics.refineries`: Colony fuel and refineries

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/logistics.vue:61-100 |
| Summary string (`data-summary`) | "Review each colony's fuel stock, refineries and Sorium stock." |
| Controls as they appear | Sortable table; Refuel and Resupply chips; page links per colony; items-per-page footer. |
| Intended use | Shows where fuel is made and how long Sorium lasts. |
| Inputs and data sources | `refineryRows`: FCT_Population (FuelStockpile, FuelProdStatus, WarningFuel, Sorium), refineries and installation terms, race FuelProduction, the colony production modifier (src/renderer/mixins/production-modifiers.js `populationProductionModifiers`). |
| Data states that matter | Populated; row output unknown (dash with provenance mark, `refineryYield` null); idle reasons "Turned off", "No Sorium", "No workers" (src/renderer/pages/logistics.vue:531); rows listed only for colonies with fuel stock of 1 or more or refineries (src/renderer/pages/logistics.vue:519). |
| Proposed topic and anchor id | `logistics.refineries`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/logistics.vue:96-98` (3 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see where fuel is made and where Sorium is about to run out. | B | body | src/renderer/utilities/logistics.js `soriumLasts` (years the Sorium stock lasts at the refinery output); src/renderer/pages/logistics.vue:787 the Sorium lasts column |  |
| 2 | Whole refinery capacity makes {{ litres(raceFuelProduction) }} a year, times the colony's production modifiers (governor, sector, workers, species), using a tonne of Sorium per 2,000 L. | F | detail, reworded | src/renderer/utilities/logistics.js:60-73 `refineryOutput` = whole refineries × race fuel production rate × the colony modifier; the modifier is `OverallProductionModifier` (src/renderer/pages/logistics.vue:870 `modifierOf`), whose terms are governor and sector bonus, species rate, economy, efficiency, radiation, stability and political status (src/renderer/mixins/production-modifiers.js:14); src/renderer/utilities/logistics.js:16 `LITRES_PER_TON` = 2000. The racial figure is the rate per whole refinery, not the capacity of all of them; the parenthesis omits four of the seven terms (W-02) |  |
| 3 | The annualised rate applies while Sorium remains, including stocks below one tonne; an actual increment can be stock-limited. | V | visible, wording kept | src/renderer/utilities/logistics.js:75-84 `refineryYield`: the annualised rate applies while Sorium remains, including positive sub-tonne stock; an increment can be stock-limited |  |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/logistics.vue:531 | Idle reasons "Turned off", "No Sorium", "No workers" | row state | V: stays visible | src/renderer/pages/logistics.vue:531 `idleReason` |

Tooltip surfaces: T-001, T-002, T-003 (rows in the surface inventory).

#### `logistics.tankers`: Tankers and fuel service

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/logistics.vue:101-150, with src/renderer/components/logistics/FuelReserves.vue |
| Summary string (`data-summary`) | "Review each tanker's stored fuel, transferable surplus and any reason it cannot serve." |
| Controls as they appear | Table sort and paging; embedded fuel reserve form: New record, Scenario, ship or ship class type toggle and picker, "Fuel reserve (L)", Note, "Share with every branch of this campaign", Cancel, Edit, Clear, Use in this save, Write over it, Keep what is stored, Confirm. |
| Intended use | Distinguishes stored fuel from fuel free to give; keeps a local reserve per ship or class. |
| Inputs and data sources | `donorReport` from the ships' fuel service read (src/renderer/utilities/fuel-donors.js `fuelService`); reserve records through the scenario repository (src/renderer/utilities/scenario-records.js). |
| Data states that matter | Loading and failed donor read (LoadState, src/renderer/pages/logistics.vue:105); "No tanker ships."; reserve form: waiting ("The campaign of this save is not settled yet, so reserves wait for it."), no scenario, no records, unreadable record notes. |
| Proposed topic and anchor id | `logistics.tankers`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/logistics.vue:147-149` (11 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Distinguish stored fuel from fuel free to give, and keep a reserve back on a ship or on a ship class. | B | body | src/renderer/components/logistics/FuelReserves.vue:28-36 (the reserve form); src/renderer/utilities/fuel-donors.js `stored`, `eligibleSurplus` |  |
| 2 | Stored fuel is the fuel aboard now, and no restriction lowers it. | D | detail | src/renderer/utilities/fuel-donors.js rule notes 16-61 and `donorTexts` 222-230: stored fuel is the fuel aboard now, no restriction lowers it | SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves |
| 3 | The class minimum is the fuel the game keeps in a donor. | D | detail | src/renderer/utilities/fuel-donors.js rule notes 16-61: the class minimum is the class's own `MinimumFuel` | SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves; SH-06: logistics.tankers, information.fleets |
| 4 | The local reserve is a level the player keeps aboard, kept as a record for a ship or for a ship class. | D | detail; the entry badge that names a record as the player's own stays visible | src/renderer/components/logistics/FuelReserves.vue:56-58 entry line; the reserve is a scenario record, not a save value | SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves; SH-06: logistics.tankers, information.fleets |
| 5 | A ship's own record holds over its class's, and a ship with none reads as none set. | D | detail; the form hint at FuelReserves.vue:34 states it too and stays | src/renderer/utilities/fuel-donors.js (the ship's record over the class's; no record reads "none set") | SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves; SH-06: logistics.tankers, information.fleets |
| 6 | The eligible surplus is the whole litres above the larger of the two. | D | detail | src/renderer/utilities/fuel-donors.js `eligibleSurplus`: whole litres above the larger of class minimum and local reserve | SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves; SH-06: logistics.tankers, information.fleets |
| 7 | It is given only when the ship has the Tanker designation, an undamaged Transfer - Fuel system, a class rate above 0 and fuel above the class minimum, and a rate under 20,000 LPH serves recipients of 20 HS or less only. | F | detail; the gate list kept, the recipient clause qualified | src/renderer/utilities/fuel-donors.js:102 `gatesOf`: the recipient-size gate (20 hull spaces at a rate under 20,000 L/h) is tested only when a recipient is given, and this table has no recipient, so there it is a limit text, not an applied test (W-11) | SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves; SH-06: logistics.tankers, information.fleets |
| 8 | A ship that cannot serve is shown with the reason, not as empty. | B | body | src/renderer/components/logistics/FuelReserves.vue:57-59 and the donor row reason (visible per row); an unserving ship carries its reason, never an empty figure |  |
| 9 | A ship with no engines is a service site with no range of its own. | D | detail | src/renderer/utilities/fuel-donors.js (a ship with no engines is a site: no range of its own) |  |
| 10 | The damaged systems are read from the ship, and the ship's refuel mode is not read. | V | visible, wording kept (limit of what is read) | src/renderer/utilities/fuel-donors.js `fuelService` assumptions: damaged systems read from the ship, refuel mode not read |  |
| 11 | {{ versionNote }} | F | visible, reworded: the sentence is about fuel gain between saves, which tanker figures do not rest on (Q-01) | src/renderer/pages/logistics.vue:566-568 `versionNote`: with a stated game version "The stored inputs agree with the rules on sample saves, but no fuel gain between two saves has been observed."; without one "The save does not state which game rules it was played under, so the rules are not verified against the save and every figure is an estimate." (the second text is an estimate label and stays visible) | SH-05: logistics.tankers, logistics.harvesters |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/logistics.vue:114 | "No tanker ships." | empty state | V | src/renderer/pages/logistics.vue:114 |
| src/renderer/pages/logistics.vue:123 | "not in the tanker stock" | row note | V: stays visible (a limit of the totals) | src/renderer/utilities/fuel-donors.js `counted` |
| src/renderer/components/logistics/FuelReserves.vue:34 | "The fuel the ship keeps aboard when it gives fuel to another ship. A ship's own record holds over that of its class. Blank is none set; 0 is a reserve of nothing." | form helper text | V: stays visible next to the field (it separates unknown from 0) | src/renderer/utilities/fuel-donors.js |
| src/renderer/components/logistics/FuelReserves.vue:8,16,52,73 | "The campaign of this save is not settled yet, so reserves wait for it." / "No scenario is kept yet." / "No reserve is kept for a ship or a ship class yet." / the unreadable-record reasons | state notes | V: stay visible | src/renderer/components/logistics/FuelReserves.vue |
| src/renderer/components/logistics/FuelReserves.vue:12 | "Scenarios in the table" / ": every scenario counts" | caption | V | src/renderer/components/logistics/FuelReserves.vue:12 |

Tooltip surfaces: T-039, T-040 (rows in the surface inventory).

#### `logistics.harvesters`: Sorium harvesters

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/logistics.vue:153-210 |
| Summary string (`data-summary`) | "Compare harvester output, free tank capacity and deposits, including when tanks fill or Sorium runs out." |
| Controls as they appear | Period toggle 3 mo, 6 mo, 1 y, 2 y, 5 y (src/renderer/pages/logistics.vue:159, 381-386); table sort and paging. |
| Intended use | Shows which harvesters are worth keeping where they are. |
| Inputs and data sources | `harvesters` read (src/renderer/pages/logistics.vue:985: undamaged modules and tank room, the gas giant or super-Jovian at the fleet, deposit only where surveyed), naval admin Mining bonuses (src/renderer/pages/logistics.vue:1032), ship fuel service. |
| Data states that matter | Conditional: the panel exists only while `harvesterRows.length` is above 0; deposit unknown gives dash; a short-crewed ship is scaled; version-dependent estimate label. |
| Notes | Conditional anchor: record the id and let the guide report it as not on this screen (Slice B pattern). |
| Proposed topic and anchor id | `logistics.harvesters`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/logistics.vue:207-209` (8 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Judge which harvesters are worth keeping where they are. | B | body | src/renderer/pages/logistics.vue:153-205 the panel; src/renderer/utilities/logistics.js `harvesterReport` |  |
| 2 | Rate is what a harvester makes while it works, not fuel that fits. | B | body | src/renderer/utilities/logistics.js:425-436 (rate per hour) against the Fits column (obtainable fuel, `harvesterObtainable`) |  |
| 3 | It is each undamaged module at the racial Fuel Production rate, times the commander's and naval admin Mining bonuses (a fleet with no command takes the race's root command), the deposit's accessibility and the share of crew aboard when short-crewed. | D | detail | src/renderer/utilities/logistics.js:425-436 `harvesterOutput` rule note: undamaged modules × racial Fuel Production × commander and naval admin Mining bonuses × accessibility × crew share; src/renderer/pages/logistics.vue:1032 naval admin read (root command for a fleet with no command) |  |
| 4 | The fuel that fits over the chosen period is held to the Sorium in the deposit and to the room in the undamaged tanks, and a ship with any room left keeps harvesting. | D | detail | src/renderer/utilities/logistics.js:465-493 `harvesterObtainable`: held to deposit stock and undamaged tank room, a ship with room keeps harvesting |  |
| 5 | The deposit is the gas giant or super-Jovian at the fleet's coordinates. | D | detail, reworded to "within one unit on both axes" | src/renderer/pages/logistics.vue:985 SQL: first gas giant or super-Jovian (src/renderer/utilities/habitability.js:8 body types 4 and 5) within 1 unit on both axes, lowest id first |  |
| 6 | Where the race has not surveyed it, the output is unknown (—), not 0. | V | visible, wording kept (unknown, not 0) | src/renderer/utilities/logistics.js `harvesterReport` null deposit gives null output; src/renderer/pages/logistics.vue:200 dash for a null deposit |  |
| 7 | Ships over one deposit share it, and the fall in accessibility once less than half of it is left is not applied. | V | visible, wording kept (limits) | src/renderer/utilities/logistics.js rule notes 681 and 690: one deposit shared, accessibility fall below half not applied |  |
| 8 | {{ versionNote }} | X | replace: for a stated game version the text says no fuel gain between two saves has been observed, but the harvester rule notes record the rate observed over the construction cycles between two played saves (Q-01). The no-version text stays visible | src/renderer/pages/logistics.vue:566-568; src/renderer/utilities/logistics.js:681 ("over the construction cycles between two played saves it gave the stored fuel of the three ships that ended below their capacity with no transfer exactly") and :690 ("the rate is the one observed on a pair of played saves") | SH-05: logistics.tankers, logistics.harvesters |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/logistics.vue:200 | Dash for a deposit the race has not surveyed | cell | V | src/renderer/pages/logistics.vue:200 |

#### `logistics.maintenance`: Maintenance locations

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/logistics.vue:214-282, with src/renderer/components/logistics/MaintenancePool.vue |
| Summary string (`data-summary`) | "Review colonies and ships that provide maintenance, with their supply stocks, production and upkeep." |
| Controls as they appear | Switch "Show colonies without ships"; row expansion opens the drill-down (capacity sources, stock providers in draw order, ships with what each draws over the period, Rules used); table sort. |
| Intended use | Spots locations that will run short of maintenance supplies. |
| Inputs and data sources | `locations` (src/renderer/utilities/logistics.js:251 `maintenanceLocations` over src/renderer/utilities/maintenance-pools.js `maintenanceClusters`), `maintenanceShips`, race MaintenanceCapacity and economic modifier, colony MSP stock and production, the period set by the MSP supply panel horizon (`poolDays`). |
| Data states that matter | Populated; "No ship here needs maintenance." in the drill-down; row states: Short of …, No …, Covered, "Supply ships not known", dashes with provenance marks. |
| Proposed topic and anchor id | `logistics.maintenance`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/logistics.vue:277-279` (9 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Spot locations that will run short of maintenance supplies. | B | body | src/renderer/utilities/logistics.js:251 `maintenanceLocations`; src/renderer/pages/logistics.vue:640-700 |  |
| 2 | Open a row to see its capacity sources, the stock providers in the order they are drawn, and what each ship takes. | B | body | src/renderer/pages/logistics.vue:214-282 (row expansion opens `MaintenancePool`, src/renderer/components/logistics/MaintenancePool.vue:127) |  |
| 3 | {{ groupingText }} Ships use supplies where their location is: the stock of its colonies first (the fullest colony first), then the supply ships there (the fullest first), then their own. | F | detail; the grouping text and the draw order. Add the cargo shuttle bay condition | src/renderer/utilities/maintenance-pools.js:194 `SETTLED_POINTS.bay`: a supply ship's stock serves a ship only when either has an undamaged cargo shuttle bay; the open row already lists it under Rules used (src/renderer/components/logistics/MaintenancePool.vue:105) (W-08) |  |
| 4 | The supply caption is the whole stock of the supply ships, and their class minimums show in the open row. | V | visible, compact (the caption governs which figure is read) | src/renderer/utilities/maintenance-pools.js:70-71: the location caption is `SupplyMSP` (whole stock); the Supply ships panel and its chip use `SupplyAboveMinimum` (src/renderer/pages/logistics.vue:692); see Q-05 |  |
| 5 | A maintained ship needs a quarter of its class cost in MSP a year, or its full cost while overhauling. | D | detail | src/renderer/utilities/maintenance-pools.js:203-204 `dailyNeed` (a quarter of class cost a year, full cost in overhaul); src/renderer/utilities/logistics.js `ORDINARY_SHARE` |  |
| 6 | Commercial ships and craft in military hangars need none. | X | delete and replace: a supply ship is maintained unless its class is commercial, also when a military hangar carries it | src/renderer/utilities/maintenance-pools.js:53-58 `shipFigures` (W-commercial) |  |
| 7 | Above capacity every ship there is maintained, and uses MSP, at the capacity × the economic modifier / tonnage rate. | D | detail | src/renderer/utilities/maintenance-pools.js:201 `COVERAGE_FORMULA` (capacity over assigned tonnage × economic modifier, at most 100%) | SH-12: logistics.maintenance, logistics.empire-summary, logistics.msp-supply |
| 8 | Production: facilities × {{ count(raceMspProduction * 4) }} MSP × the colony's production modifiers, using {{ mspMineralsText }}. | D | detail; the figure 4 is a constant (src/renderer/utilities/logistics.js:14 `MSP_PER_BP`), the racial rate is not interpolated | src/renderer/utilities/logistics.js:100-111 `mspProduction`, `MSP_MINERALS` 20-22 (Duranium 0.1, Uridium 0.05, Gallicite 0.1 per MSP) | SH-12: logistics.maintenance, logistics.empire-summary, logistics.msp-supply |
| 9 | Production here counts the minerals in stock alone, and the panel below adds mining, packets and hauls on the days they arrive. | V | visible, wording kept (this figure is stock-only) | src/renderer/utilities/msp-supply.js:38 stock-only versus supplied output | positional ("the panel below"): name the panel logistics.msp-supply (SH-16) |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/logistics.vue:237 | "Short of {minerals} (−{n})" and "No {minerals} ({n})" | row state (visible text; hover title explains) | V; hover text is a tooltip surface (see T table) | src/renderer/utilities/logistics.js `mspMineralShortfall` |
| src/renderer/pages/logistics.vue:231 | "Supply ships not known" / "+{n} {supply words}" | row caption | V (the whole stock versus above-minimum distinction is Q-05) | src/renderer/utilities/maintenance-pools.js:70-71 |
| src/renderer/components/logistics/MaintenancePool.vue:84 | "No ship here needs maintenance." | drill-down empty state | V | src/renderer/components/logistics/MaintenancePool.vue:84 |
| src/renderer/components/logistics/MaintenancePool.vue:105-107 | "Rules used": Grouping, Cargo shuttle bay, Class minimum, Whole tons, Assigned colony (five points), plus the coverage formula | drill-down disclosure of rules (visible once a row is opened) | V: stays in the drill-down (it is discoverable by opening the row). Where a card repeats a point, the drill-down wording is the single source: the card detail must not paraphrase it differently | src/renderer/utilities/maintenance-pools.js:192-201 `SETTLED_POINTS`, `COVERAGE_FORMULA` |

Tooltip surfaces: T-004, T-005, T-006, T-007, T-008, T-009, T-010 (rows in the surface inventory).

#### `logistics.msp-supply`: Maintenance supply output (incoming minerals)

| Field | Value |
| --- | --- |
| Location | src/renderer/components/logistics/MspSupply.vue:1-77 |
| Summary string (`data-summary`) | "Compare maintenance supply output by colony with incoming minerals included." |
| Controls as they appear | Horizon toggle (the "years" prop; persisted); Retry; row expansion. |
| Intended use | Identifies the mineral that limits output and the delivery needed to increase it. |
| Inputs and data sources | `loadMspSupply` (src/renderer/utilities/msp-supply.js): colonies, installations, population, mining, mass-driver packets, hauling plan, MSP minerals; `mspSupplyRows`. |
| Data states that matter | Loading and failed read (LoadState with Retry), "problems" notes, "No colony makes maintenance supplies.", per row "Not counted" lines, unavailable output for a non-player empire without the shared capital stock. |
| Proposed topic and anchor id | `logistics.msp-supply`, one panel-scoped topic; no page-level topic |

Block `src/renderer/components/logistics/MspSupply.vue:75-77` (16 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Identify the mineral that limits output and the delivery needed to increase it. | B | body | src/renderer/components/logistics/MspSupply.vue:1-74; src/renderer/utilities/msp-supply.js (limiting mineral per colony) |  |
| 2 | Stock-only output uses a player colony's current stock. | D | detail | src/renderer/utilities/msp-supply.js:38 stock-only output |  |
| 3 | NPR output is unavailable without the shared capital mineral stock and its allocation across producers. | V | visible, wording kept (unsupported state; the briefing marks this one) | src/renderer/utilities/msp-supply.js:38 "NPR output is unavailable without the shared capital mineral stock and its allocation across producers" |  |
| 4 | Saved installation amounts are converted to decimal before weighting and summation; nominal production uses the whole units of that sum. | D | detail | src/renderer/utilities/msp-supply.js:38 whole facility units of the weighted sum | SH-12 |
| 5 | Actual output also requires surface or orbital population. | D | detail | src/renderer/utilities/msp-supply.js:38 "While surface plus orbital population is positive" |  |
| 6 | Supplied output counts mining, packets and hauls on their arrival days. | D | detail | src/renderer/utilities/msp-supply.js:48-49 supplied output counts mining, packets and hauls on arrival days |  |
| 7 | Class-haul timing omits jump shock waits, which can move arrival beyond the selected period. | V | visible, wording kept (limit) | src/renderer/utilities/msp-supply.js:49,59 assumption "Jump shock waits are not counted for a class timed alone" |  |
| 8 | The colony's claims follow the game's order: industrial work, mass-driver exports above the reserve, shipyard work, then maintenance, which no reserve protects. | D | detail | src/renderer/utilities/msp-supply.js:68 claim order; src/renderer/components/logistics/MspSupply.vue |  |
| 9 | The queue-active scenario draws each phase's remaining needs as soon as stock allows; the queue-idle scenario omits them. | D | detail | src/renderer/utilities/msp-supply.js:48 queue-active and queue-idle scenarios |  |
| 10 | Saved remaining needs do not fix project timing, so these scenarios are not guaranteed bounds on every schedule. | V | visible, wording kept (hypothetical label) | src/renderer/utilities/msp-supply.js:48 scenario assumptions |  |
| 11 | A colony supplies a haul only from what its own production leaves. | D | detail | src/renderer/utilities/msp-supply.js:58 a donor keeps the inputs of its own population |  |
| 12 | Unknown donor production leaves the haul and dependent supplied output unavailable, without changing the recipient's stock-only output. | V | visible, wording kept (unavailable state) | src/renderer/utilities/msp-supply.js:58; src/renderer/components/logistics/MspSupply.vue:71 "Not counted (kind): text" |  |
| 13 | Each freighter serves one planned haul, in planner order. | D | detail | src/renderer/utilities/msp-supply.js:58-59 each freighter class serves one planned haul in planner order |  |
| 14 | All mining on a body depletes the same deposit, including taxed output, but the colony keeps only its own share. | D | detail | src/renderer/utilities/msp-supply.js:76-92 `depositsOf` shared deposit draw; only the colony's own share is kept |  |
| 15 | Deliveries with unknown timing or size are listed but excluded, not counted as 0. | V | visible, wording kept (unknown, not 0) | src/renderer/utilities/msp-supply.js:462-468 `notCounted`; src/renderer/components/logistics/MspSupply.vue:71 |  |
| 16 | Packets launched by colonies during the period are excluded. | V | visible, wording kept (exclusion) | src/renderer/utilities/msp-supply.js:59 |  |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/logistics/MspSupply.vue:17,71 | "No colony makes maintenance supplies." / "Not counted ({kind}): {text}" | empty state; per-row exclusion lines | V | src/renderer/components/logistics/MspSupply.vue:17,71; src/renderer/utilities/msp-supply.js:462-468 |

Tooltip surfaces: T-041 (rows in the surface inventory).

#### `logistics.supply-ships`: Supply ships

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/logistics.vue:284-295 |
| Summary string (`data-summary`) | "Review supply ships and the maintenance supplies each carries." |
| Controls as they appear | Table sort; page link to the fleet in the Route Finder. |
| Intended use | Lists designated supply ships with their stock above the class minimum. |
| Inputs and data sources | `supplyFleets` from `maintenanceShips` (src/renderer/pages/logistics.vue:684-698), `SupplyAboveMinimum` (src/renderer/utilities/maintenance-pools.js:71). |
| Data states that matter | Conditional: only while a fleet has 1 or more MSP above minimum or an unknown stock; chip "N not known". |
| Notes | Conditional anchor (as logistics.harvesters). It has no `.panel-foot` today. |
| Proposed topic and anchor id | `logistics.supply-ships`, one panel-scoped topic; no page-level topic |

No `.panel-foot` today.

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/logistics.vue:287 | "{n} MSP above their minimums" (+ " · {n} not known") | chip | V: stays visible (the label tells which basis the figure uses) | src/renderer/pages/logistics.vue:700-702 `supplyTotal`, :692 `SupplyAboveMinimum` |

#### `logistics.reserves`: Reserves and timed ledger: fuel and maintenance supplies

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/logistics.vue:299 `<resource-reserves kind="supplies">`, src/renderer/components/logistics/ResourceReserves.vue |
| Summary string (`data-summary`) | "Compare colony fuel and maintenance supply stocks with minimums and player reserves." |
| Controls as they appear | Horizon toggle, "Count the hauling plan", "Show sources without a record", the record form (Colony, Scenario, Resource, Amount, Note, "Share with every branch of this campaign"), Edit, Delete, Confirm. |
| Intended use | Finds the day a planned withdrawal would leave a colony short. |
| Inputs and data sources | `useResourceReserves` (src/renderer/mixins/resource-reserves.js), `resource-ledger.js`, `resource-feeds.js`; scenario repository. |
| Data states that matter | Loading, failed, repository unavailable, waiting for the campaign, empty ("No source has a record or a plan. Keep a record, or show every source." / "No colony is read."), shortfall chip, entries "Not applied" or "Made after this save". |
| Notes | Shared component. Panel anchor lives in a page-owned wrapper (see shared explanation SH-07). |
| Proposed topic and anchor id | `logistics.reserves`, one panel-scoped topic; no page-level topic |

Block `src/renderer/components/logistics/ResourceReserves.vue:178-180` (13 items). Shared with `hauling.reserves` (SH-07); the sentences are identical on both pages.

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Find the day a planned withdrawal would leave a colony short. | B | body, per kind | src/renderer/components/logistics/ResourceReserves.vue:196-201 `SUMMARIES`, `TITLES` | SH-07 |
| 2 | The game minimum is the mineral reserve stored for a colony; fuel and maintenance supplies have no game minimum. | D | detail; shared by both panels | src/renderer/utilities/resource-reserves.js:43 rule `reserveLedger.gameMinimum` | SH-07: logistics.reserves, hauling.reserves; SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves |
| 3 | The class minimum is what a ship class retains when supplying fuel or maintenance supplies. | D | detail; supplies kind only | src/renderer/utilities/resource-reserves.js `reserveLedger.classMinimum` | SH-07: logistics.reserves, hauling.reserves; SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves |
| 4 | It is shown as at least the displayed amount when some classes have no recorded minimum. | V | visible, wording kept (a lower bound, unknown not 0) | src/renderer/components/logistics/ResourceReserves.vue:102 hover text "N more classes with ships record no minimum"; :100 "at least " prefix | SH-07: logistics.reserves, hauling.reserves; SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves |
| 5 | The player reserve is a local record, not a save value or game order. | V | visible, wording kept (the player's own record) | src/renderer/utilities/resource-reserves.js; src/renderer/components/logistics/ResourceReserves.vue:68 policy switch | SH-07: logistics.reserves, hauling.reserves; SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves |
| 6 | It does not stop ships or mass drivers from taking that stock. | V | visible, wording kept (the reserve is advisory) | src/renderer/utilities/resource-ledger.js (withdrawals ignore ships and mass drivers) | SH-07: logistics.reserves, hauling.reserves; SH-13: logistics.tankers, logistics.reserves, hauling.plan, hauling.reserves |
| 7 | Events use daily ticks, so a delivery or withdrawal due on day 0 counts on day 1. | D | detail | src/renderer/utilities/resource-ledger.js:45 daily ticks | SH-07: logistics.reserves, hauling.reserves |
| 8 | Deliveries come first, then withdrawals in scenario-name order, then production. | D | detail; the withdrawal order on one day is the app's choice, not a game rule | src/renderer/utilities/resource-ledger.js:45-46,261 | SH-07: logistics.reserves, hauling.reserves |
| 9 | A withdrawal takes only stock above the reserve and is not retried. | D | detail | src/renderer/utilities/resource-ledger.js (a withdrawal takes only stock above the reserve, never retried) | SH-07: logistics.reserves, hauling.reserves |
| 10 | After the planned withdrawals, refineries consume the colony's Sorium and maintenance facilities consume its Duranium, Uridium and Gallicite. | D | detail | src/renderer/utilities/resource-feeds.js:73-82 `runStocks`; src/renderer/utilities/logistics.js:20-22 MSP minerals | SH-07: logistics.reserves, hauling.reserves |
| 11 | If a colony's production cannot be calculated, those minerals are marked as not known. | V | visible, wording kept (unknown, not 0) | src/renderer/components/logistics/ResourceReserves.vue:120,149,667 `unknownUse`, `notCounted` | SH-07: logistics.reserves, hauling.reserves |
| 12 | Deliveries without a time and deliveries or withdrawals after the period are listed separately and excluded. | V | visible, wording kept (exclusions listed separately) | src/renderer/utilities/resource-ledger.js; src/renderer/components/logistics/ResourceReserves.vue | SH-07: logistics.reserves, hauling.reserves |
| 13 | A record applies to a colony only while its identity is established by the save or confirmed by the player. | D | detail; shared with the Fuel reserves form and Fleet stations | src/renderer/utilities/scenario-records.js; verdict chips src/renderer/components/logistics/ResourceReserves.vue:160-161 | SH-07: logistics.reserves, hauling.reserves; SH-14 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/logistics/ResourceReserves.vue:9 | "The scenario records are not available in this window, so reserves are not kept: {error}" | alert (shared component) | V | src/renderer/components/logistics/ResourceReserves.vue |
| src/renderer/components/logistics/ResourceReserves.vue:10 | "The reserve records cannot be read here: {error}" | alert (shared component) | V | src/renderer/components/logistics/ResourceReserves.vue |
| src/renderer/components/logistics/ResourceReserves.vue:11 | "The campaign of this save is not settled yet, so reserves wait for it." | waiting note (shared component) | V | src/renderer/components/logistics/ResourceReserves.vue:13 |
| src/renderer/components/logistics/ResourceReserves.vue:429 | "No colony is read." / "No source has a record or a plan. Keep a record, or show every source." | empty states (shared component) | V | src/renderer/components/logistics/ResourceReserves.vue:428 |
| src/renderer/components/logistics/ResourceReserves.vue:97-103 | minimum cells: "{minimumWords.game.none}", "{unknown}", "at least {n}", class none/unknown (`minimumWords`) | cell text (visible) with hover reason | V; the hover `why` text is a tooltip surface | src/renderer/components/logistics/ResourceReserves.vue:95-103 |

Tooltip surfaces: T-042, T-043, T-044, T-045, T-046, T-047, T-048 (rows in the surface inventory).

#### `logistics.empire-summary`: Empire summary

| Field | Value |
| --- | --- |
| Location | src/renderer/components/logistics/EmpireSummary.vue:1-37 |
| Summary string (`data-summary`) | "List each colony's maintenance capacity, supplies, fuel and services as the game's empire logistics list gives them." |
| Controls as they appear | Select "Order by" (eight columns); sortable table. |
| Intended use | Reads each colony's maintenance, fuel and services as the game's Empire Logistics list gives them; finds colonies whose tonnage outgrows capacity or whose production is off. |
| Inputs and data sources | `loadSummarySources` (src/renderer/utilities/empire-logistics.js:51-62): tonnage, orbital modules, services, listing order; `summaryRows` over `colonies` and `modifierOf`. |
| Data states that matter | Loading and failed read (summaryState), a colony appears only when `shown`, dash and dash with mark, amber and red classes. |
| Proposed topic and anchor id | `logistics.empire-summary`, one panel-scoped topic; no page-level topic |

Block `src/renderer/components/logistics/EmpireSummary.vue:35-37` (14 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to read each colony's maintenance, fuel and services as the game's Empire Logistics list gives them, and to find colonies whose maintained tonnage outgrows their capacity or whose production is off. | B | body | src/renderer/components/logistics/EmpireSummary.vue:1-33; src/renderer/utilities/empire-logistics.js `summaryRows` |  |
| 2 | A colony shows when it has any capacity, tonnage, production, stock or service. | F | detail, corrected: the list also lacks fuel stock and fuel production, and a colony with an unknown figure stays listed | src/renderer/utilities/empire-logistics.js:183 `shown`: orbital, tons, production, fuel, fuelProduction, refuel, resupply, ordnance, stock; a null figure keeps the colony (W-summary-shown) |  |
| 3 | The order is from the largest figure of the chosen column down, colonies with equal figures keeping the order the save stores them. | F | detail, completed: unknown figures sort last | src/renderer/utilities/empire-logistics.js `keyOf` (null sorts last); src/renderer/pages/logistics.vue:513 `summaryOrder`; the control is "Order by" (src/renderer/components/logistics/EmpireSummary.vue:5) (W-summary-order) |  |
| 4 | Capacity is the maintenance facilities times the racial capacity, the colony's efficiency, radiation, unrest and political modifiers and the economic modifier. | D | detail; shared with logistics.maintenance (capacity derivation) | src/renderer/utilities/empire-logistics.js:40 rule note | SH-12: logistics.empire-summary, logistics.maintenance, logistics.msp-supply |
| 5 | The Maintenance table's capacity leaves the economic modifier out, so the two differ only where it is not 1. | F | detail, reworded: the Maintenance table also cuts each source to whole tons and groups the sources, so the two differ by more than the economic modifier | src/renderer/utilities/maintenance-pools.js:196 `SETTLED_POINTS.cut`; src/renderer/utilities/empire-logistics.js:166-168 (W-summary-economic) |  |
| 6 | The capacity including orbital adds the undamaged maintenance modules of the fleets of the race with no civilian function within one unit of the colony's body on both axes, in whatever system, that are assigned to the colony or to none. | D | detail | src/renderer/utilities/empire-logistics.js:72-113 `orbitalModules` (fleets with no civilian function, within 1 unit on both axes in any system, assigned to the colony or to none; a fleet near several colonies with none assigned supports the first listed: rule assumption :41) |  |
| 7 | The tonnage and the supplies a year are those of the ships exactly at the colony's body in its system, in any state, that are not commercial, not carried by a military hangar and not in a shipyard task of the colony. | D | detail | src/renderer/utilities/empire-logistics.js:52 tonnage query (same system, exact coordinates; not commercial, not carried by a military hangar, not in a shipyard task of the colony) |  |
| 8 | The Maintenance table instead groups the colonies and ships within one unit and draws the supplies from the stocks in order, so its ship counts and tonnage differ. | D | detail | src/renderer/utilities/maintenance-pools.js `maintenanceClusters` (within 1 unit grouping and draw order) | names other panels by their old tab names ("Maintenance table", "Fuel table"): SH-16, to become logistics.maintenance and logistics.refineries |
| 9 | Production is the racial rate times the colony's overall production modifier times the whole facilities, four times over for maintenance supplies. | D | detail; shared with logistics.maintenance and logistics.msp-supply (production derivation) | src/renderer/utilities/empire-logistics.js production; src/renderer/utilities/logistics.js:14 `MSP_PER_BP` = 4 | SH-12: logistics.empire-summary, logistics.maintenance, logistics.msp-supply |
| 10 | The Fuel table and the Maintenance table count a part of a refinery or a facility as that part of its output, and the Maintenance table stops at what the minerals in stock allow, so their production can differ from the production here. | X | delete: wrong against the code. Replace by the real differences (the Fuel table shows 0 with no Sorium or production off; the Maintenance table holds output to the minerals in stock and to population; the summary shows the rate regardless) | src/renderer/utilities/minerals.js:275-283 `wholeCapacity` floors; src/renderer/utilities/logistics.js:33,100-111 `mspProduction` truncates to whole facility units; src/renderer/utilities/logistics.js:75-84 `refineryYield`; src/renderer/utilities/msp-supply.js:38 (W-summary-fractions) | names other panels by their old tab names ("Maintenance table", "Fuel table"): SH-16, to become logistics.maintenance and logistics.refineries |
| 11 | Amber marks a tonnage above the capacity including orbital and production that is on yet below the supplies needed a year. | V | visible, wording kept (colour legend: it governs how a figure is read and is otherwise on hover only) | src/renderer/components/logistics/EmpireSummary.vue:102 `classOf`, :114-122 `titleOf` |  |
| 12 | Red marks production that is switched off though the colony could make some. | F | visible; also red marks fuel production switched off (the sentence names maintenance only) | src/renderer/components/logistics/EmpireSummary.vue:107 `classOf`, :122 (W-summary-red) |  |
| 13 | A dash is a figure of nothing, and a dash with a mark is a figure the save does not give. | V | visible, wording kept (a dash is also shown for a negative figure: "a figure of nothing or less") | src/renderer/components/logistics/EmpireSummary.vue:90 comment; the mark beside a dash is the unknown case |  |
| 14 | Yes marks a colony with a refuelling point (spaceport, starport or refuelling station), a resupply point (maintenance facility, cargo shuttle station, spaceport or starport, or a ship with maintenance modules near it) or an ordnance transfer point (spaceport, starport or ordnance transfer station). | F | detail; remove "starport" or confirm it (Q-02) | src/renderer/utilities/empire-logistics.js:29-31 `SUMMARY_SERVICES`; DIM_PlanetaryInstallation: `MassRefuelling` only on Spaceport and Refuelling Station, `MassOrdnanceTransfer` only on Spaceport and Ordnance Transfer Station, `CargoShuttleValue` on Spaceport and Cargo Shuttle Station; no installation named starport (W-starport) | SH-11: logistics.empire-summary, logistics.refineries (chips Refuel and Resupply) |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/utilities/empire-logistics.js:16-25 | Column names and hints (8): see tooltip table T-EmpireSummary-columns | generated hover text | pending design; the amber and red clauses duplicate the legend | src/renderer/utilities/empire-logistics.js:16-25 |
| src/renderer/components/logistics/EmpireSummary.vue:114-122 | Four state sentences: "The maintained tonnage is above the capacity including orbital" / "Production is on and below the maintenance supplies the ships need in a year" / "Production is switched off though the colony could make maintenance supplies" / "Fuel production is switched off though the colony could make fuel" | cell hover (generated) | V for the legend content (see foot sentences 11-12); the hover copies are pending design | src/renderer/components/logistics/EmpireSummary.vue:102-122 |

Tooltip surfaces: T-036, T-037, T-038 (rows in the surface inventory).

#### `logistics.fleet-stations`: Fleet stations

| Field | Value |
| --- | --- |
| Location | src/renderer/components/fleets/FleetStations.vue:1-230 |
| Summary string (`data-summary`) | "Compare each fleet's position with the station and supply base noted for it." |
| Controls as they appear | New note, Fleet, Station (body or waypoint), System, Body or Waypoint, Supply base, Colony, Note, "Share with every branch of this campaign", "Show fleets without a note", Edit, Delete, Confirm, Attach to this fleet. |
| Intended use | Finds fleets that are off station and what to set in the game. |
| Inputs and data sources | Fleet positions and the station or base notes in the scenario repository (src/renderer/utilities/fleet-stations.js, src/renderer/mixins/fleet-stations.js). |
| Data states that matter | Loading and failed read, empty ("No fleet has a note."), verdict chips (on station, off station, review, stale), picker hint while the bodies read. |
| Proposed topic and anchor id | `logistics.fleet-stations`, one panel-scoped topic; no page-level topic |

Block `src/renderer/components/fleets/FleetStations.vue:228-230` (8 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Find fleets that are off station and check what to set in the game. | B | body | src/renderer/components/fleets/FleetStations.vue; src/renderer/utilities/fleet-stations.js:9 |  |
| 2 | A note is a player record for this campaign, race and branch unless shared. | D | detail; shared record-scope explanation (four panels) | src/renderer/components/fleets/FleetStations.vue:35 switch "Share with every branch of this campaign"; src/renderer/components/fleets/FleetStations.vue:96 "Kept for …" | SH-14: logistics.fleet-stations, logistics.reserves, hauling.reserves, logistics.tankers, hauling.desired |
| 3 | It issues no game order. | R | drop: the heading "Intended: the player's note, not a game order" already says it (src/renderer/components/fleets/FleetStations.vue:87) | src/renderer/components/fleets/FleetStations.vue:87 |  |
| 4 | A note applies to a fleet only when the save or player confirmation establishes its identity. | D | detail | src/renderer/utilities/fleet-stations.js:398-420 | SH-14: logistics.fleet-stations, logistics.reserves, hauling.reserves, logistics.tankers, hauling.desired |
| 5 | IDs can be reused, so another fleet, waypoint or colony with the same ID is never compared and never inherits the note. | D | detail | src/renderer/utilities/fleet-stations.js (IDs reused across kinds) | SH-14: logistics.fleet-stations, logistics.reserves, hauling.reserves, logistics.tankers, hauling.desired |
| 6 | A fleet orbiting the station's body is on station regardless of the body's coordinates. | D | detail | src/renderer/utilities/fleet-stations.js:589 orbiting body |  |
| 7 | A fleet at the same coordinates counts as on station within the game's tolerance for one point, but is not followed when the body moves. | V | visible, wording kept (a limit of the check) | src/renderer/utilities/fleet-stations.js:50 tolerance within one kilometre (one point); not followed when the body moves |  |
| 8 | A deleted station or base leaves the note stale, with the name it last had. | D | detail; the stale label stays visible | src/renderer/components/fleets/FleetStations.vue:88-92 "(now …)" and verdict chip | SH-14: logistics.fleet-stations, logistics.reserves, hauling.reserves, logistics.tankers, hauling.desired |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/fleets/FleetStations.vue:87 | "Intended: the player's note, not a game order" | region heading | V: stays visible (it carries the no-game-order statement; foot sentence 3 is redundant) | src/renderer/components/fleets/FleetStations.vue:87 |
| src/renderer/components/fleets/FleetStations.vue:54,94 | "No fleet has a note." / "The {label} that holds this ID is now named {name}…. Nothing shows it is the one the note named." | empty state; review note | V | src/renderer/components/fleets/FleetStations.vue:54,94 |
| src/renderer/components/fleets/FleetStations.vue:30,379 | Picker hint (persistent): "The bodies could not be read: {error}" / "Reading the bodies of the system" | form hint (visible) | V | src/renderer/components/fleets/FleetStations.vue:378 |

Tooltip surfaces: T-035 (rows in the surface inventory).

### Page chrome of `/logistics` (belongs to no panel: Q-06)

No topic is proposed for these elements: a panel-scoped guide has no host for them while panels become composable sections. Their destination is `pending design`.

| Element | Inventory |
| --- | --- |
| Controls | View toggle `Fuel \| Maintenance supplies \| Reserves \| Empire summary \| Fleet stations` (src/renderer/pages/logistics.vue:6-11, persisted as `logisticsView`). It decides which panels are on screen; it is not a panel. |
| Stat tiles | Four stat tiles: "Fuel stock", "Fuel per year", "Maintenance supplies", "Supplies per year" (src/renderer/pages/logistics.vue:744-780). Notes are visible; each tile carries a generated hover `title` (T rows below). |
| Other | Load and failed reads: `LoadState` (src/renderer/components/page/LoadState.vue, slice I). |
| Tooltip surfaces | T-011, T-012, T-013, T-014 |

Explanatory strings of the page chrome:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/logistics.vue:751-760 | Tile titles and notes: "Made {litres} ({n} colonies not counted) ({n} harvesters have no figure, so the total and the balance …)" | tile note and hover title (generated) | V: notes stay visible (unknown not 0); the hover `title` text (`describeResult`) is pending design | src/renderer/pages/logistics.vue:745-780; src/renderer/utilities/provenance.js `describeResult` |

## `/hauling`

Plans hauls for mineral shortages, then audits the fleets that repeat orders: routes, coverage, desired routes, deliveries and freighter classes.

#### `hauling.plan`: Hauling plan

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/hauling.vue:9-92, with the embedded ResourceReserves ledger |
| Summary string (`data-summary`) | "Plan hauls to cover colony mineral shortages and compare the freighters that could carry them." |
| Controls as they appear | Avoid (menu with three options), switch "Fill reserves", table sort and paging, row expansion (freighter classes on this haul), links to Transport and the Route Finder. |
| Intended use | Reads why a colony counts as short or as a source and how the class times are worked out. |
| Inputs and data sources | `colonies` (stock and reserve, place, shuttle service, mass drivers), `needs`, `packets`, `jumpPoints`, `classes`, `shuttleTechnology`, `formulaVersion`, `handlingSupport`, `avoidSystems`, position reads (src/renderer/pages/hauling.vue:899-1062). |
| Data states that matter | Populated; `planEmptyText` (src/renderer/pages/hauling.vue:681), avoid pending and failed notes (src/renderer/utilities/avoid-routes.js:47), unmet shortfalls ("No colony on a charted route has stock to spare for:"), per-class notes, positions caption, version note. |
| Proposed topic and anchor id | `hauling.plan`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/hauling.vue:86-88` (9 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to read why a colony counts as short or as a source, and how the class times are worked out. | B | body | src/renderer/utilities/haul-plan.js:22-36 `shortfallOf`, `spareOf`; src/renderer/utilities/haul-plan.js:144 class timing |  |
| 2 | A colony is short of a mineral when its build queue (industrial projects and shipyard tasks that build, repair or refit, paused and queued ones too) needs more than it holds plus the mass-driver packets on their way; with Fill reserves on, it is also short when it holds less than its reserve. | D | detail | src/renderer/utilities/haul-plan.js:22-29: held = stock + inbound packets; queue shortfall = needs − held when at least 1 t; reserve shortfall (Fill reserves only) = reserve − the larger of held and needs; src/renderer/utilities/colony-minerals.js:33,170 queue needs (industrial projects per unit × units left; shipyard tasks cost × share of build points left; paused and queued ones too; a scrap task needs nothing). Queue shortfalls come before reserve ones, larger first (haul-plan.js:41), which the foot omits | SH-13: hauling.plan, hauling.reserves (the shortage rule drives both the plan and the minerals ledger) |
| 3 | A colony gives what it holds above both its reserve and what its own queue needs, and minerals already in a freighter's hold aren't counted. | D | detail | src/renderer/utilities/haul-plan.js:31-36 `spareOf`; src/renderer/pages/hauling.vue:945-956 the colony read holds stock columns only, so cargo in a hold is never read | SH-13: hauling.plan, hauling.reserves (the shortage rule drives both the plan and the minerals ledger) |
| 4 | A class is timed on full holds and round trips at top speed, fully crewed and undamaged, with its Logistics bonuses counted as 1, so a real ship may load faster. | S | detail (timing basis) and visible (the assumption label "counted as 1, so a real ship may load faster") | src/renderer/utilities/haul-plan.js:144 `CLASS_ONLY`: ships fully crewed and undamaged, class loading strength as designed, a class has no officers so each Logistics factor is 1 by assumption; src/renderer/utilities/transport.js:67 assumption "counts as 1, so the time errs long" | SH-01: hauling.plan, hauling.routes, information.classes |
| 5 | A tonne of mineral takes two tonnes of cargo space, and the best class is the one a single ship of which finishes soonest. | D | detail | src/renderer/utilities/haul-plan.js:144 `CARGO_POINTS.minerals` (two cargo points per tonne of mineral); src/renderer/pages/hauling.vue:42 best class by one-ship days |  |
| 6 | A class over 500 t with no undamaged cargo shuttle bays counts one bay, so it loads at a colony with no spaceport or cargo shuttle station at the technology alone; a stop whose ability to load isn't known is named with the reason and has no time. | S | detail (the one-bay rule) and visible (a stop whose ability to load is not known is named with the reason and has no time; the row text at src/renderer/pages/hauling.vue:126-128 already says it) | src/renderer/utilities/transport.js:26-27,57 `SMALL_CRAFT_SIZE` 10 hull spaces (500 t); src/renderer/utilities/transport.js:77 a ship with no bays has a ship term of one | SH-01: hauling.plan, hauling.routes, information.classes |
| 7 | {{ versionNote }} A jump point not stabilised on both sides needs a jump-capable ship. | S | visible (version note) and detail (stabilised jump points) | src/renderer/utilities/haul-plan.js:38-39 `ungatedJumps`; src/renderer/pages/hauling.vue:368 `ungatedTitle` carries the same rule as hover text | SH-05: hauling.plan, hauling.routes, information.classes, information.fleets |
| 8 | With an avoid setting on, a haul keeps out of the systems the race knows to be dangerous or alien-held, so its distance, times and fuel follow the way round, and a colony the settings cut off is named with the systems that bar the way. | F | detail; the avoid option list omits the third option | src/renderer/utilities/safe-routes.js:9-12 `AVOID_OPTIONS` (danger, alien, "no auto-route" systems); src/renderer/utilities/haul-plan.js:41-62 planning under `avoid`; src/renderer/utilities/safe-routes.js:166 `cutOffText` is the visible "Cut off by" text | SH-08: hauling.plan, information.classes |
| 9 | The repeating routes below follow their orders and ignore the settings. | D | detail (scope of the Avoid options) | src/renderer/pages/hauling.vue:566,611 the avoid rules enter `planHauls` and the plan searches only; the route rows read their orders | SH-08 and positional ("below"): the scope must be stated in hauling.plan and in hauling.routes (SH-16) |

Block `src/renderer/pages/hauling.vue:89-91` (4 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | A class's round trip is flown cycle after cycle for a year, with loading and unloading counted as waits. | D | detail | src/renderer/pages/hauling.vue:844 `flyHaul`: the round trip flown for a year with loading and unloading as waits | SH-04: hauling.plan, hauling.routes, routes.stops, information.classes, information.fleets |
| 2 | Independent asteroids, moons, trojans and eccentric bodies within one orbit of their last update are placed where they will be on each arrival. | F | detail, reworded: the one-orbit limit applies to an eccentric body only | src/renderer/utilities/orbit-propagation.js:210-223: circular, moon and trojan families are advanced without the horizon test; only the eccentric branch throws `orbit-horizon` at one year (W-orbit-horizon) | SH-04: hauling.plan, hauling.routes, routes.stops, information.classes, information.fleets |
| 3 | The round trip on the saved positions is shown beside it, with the throughput between them. | D | detail | src/renderer/pages/hauling.vue:862 `haulNote` (propagated beside saved days with throughput) | SH-04: hauling.plan, hauling.routes, routes.stops, information.classes, information.fleets |
| 4 | A haul to anything else, to a system with no survey, to a body whose orbit does not rebuild to within a kilometre, or by a class that is not faster than the body, keeps the saved positions and says why. | D | detail; the per-row "Static: …" text stays visible | src/renderer/pages/hauling.vue:867-872; src/renderer/utilities/orbit-propagation.js:342 `REBUILD_TOLERANCE_KM` (1 km, "orbit-mismatch"); src/renderer/utilities/route-position.js:69 `fleet-slower` ("the fleet is not faster than the body") | SH-04: hauling.plan, hauling.routes, routes.stops, information.classes, information.fleets |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/mixins/avoid-routes.js:47-56 | "The avoid settings can't be applied: the danger and control of the systems could not be read ({error})." / "The avoid settings are applied once the danger and control of the systems are read." | note | V | src/renderer/mixins/avoid-routes.js:47 |
| src/renderer/pages/hauling.vue:81-83 | "No colony on a charted route has stock to spare for:" (+ unmet rows with the "Cut off by …" text) | warning | V | src/renderer/utilities/safe-routes.js:166 `cutOffText`; src/renderer/utilities/haul-plan.js `unmet` |
| src/renderer/pages/hauling.vue:48,77 | "Freighter classes on this haul" / the multi-mineral detail line | sub-heading; row detail | V | src/renderer/pages/hauling.vue:77 `mineralDetail` |
| src/renderer/pages/hauling.vue:681 | `planEmptyText` (avoid note or a "no shortfall" text) | empty state | V | src/renderer/pages/hauling.vue:681-700 |

Tooltip surfaces: T-016, T-017, T-018 (rows in the surface inventory).

#### `hauling.reserves`: Reserves and timed ledger: minerals (embedded in the Hauling plan)

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/hauling.vue:85 `<resource-reserves embedded kind="minerals">` |
| Summary string (`data-summary`) | "Compare colony mineral stocks and incoming packets and hauls with reserves." |
| Controls as they appear | As logistics.reserves, with the plan as an input ("Count the hauling plan"). |
| Intended use | As logistics.reserves, for minerals. |
| Inputs and data sources | As logistics.reserves, plus `plan` and `timed` from the hauling plan. |
| Data states that matter | As logistics.reserves. |
| Notes | Shared component; embedded, so it is a section inside the Hauling plan panel, not a panel of its own: pending design (SH-07). |
| Proposed topic and anchor id | `hauling.reserves`, one panel-scoped topic; no page-level topic |

No block of its own: the embedded component renders the same foot as `logistics.reserves` (SH-07), between the table and the two Hauling plan foots.

Tooltip surfaces: T-042, T-043, T-044, T-045, T-046, T-047, T-048 (rows in the surface inventory).

#### `hauling.routes`: Repeating routes

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/hauling.vue:94-200 |
| Summary string (`data-summary`) | "Compare repeating fleets by their stops, cycle time, yearly moves and fuel use." |
| Controls as they appear | Table sort and paging, row expansion (handling breakdown, fleet profile, cycle legs), links to the Route Finder and colony outlook. |
| Intended use | Shows what each route carries and costs. |
| Inputs and data sources | `fleets` (CycleMoves = 1, ShippingLine = 0), `fleetShips`, `orders`, `colonies`, `systemDust`, `handlingSupport`, `formulaVersion`, `routeQueues`. |
| Data states that matter | Populated; routes that cannot be traced, cannot load, are not known to load or are not moving are counted out with the reason (src/renderer/pages/hauling.vue:126-128); "No fleet repeats its orders" tile note; propagation notes "Static: …". |
| Proposed topic and anchor id | `hauling.routes`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/hauling.vue:183-185` (10 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see what each route carries and costs. | B | body | src/renderer/pages/hauling.vue:94-195 route rows; src/renderer/utilities/hauling.js |  |
| 2 | The fleets are those Aurora runs on repeat (cycle moves), walked order by order from each arrival or transit exit. | D | detail | src/renderer/pages/hauling.vue:911-921 fleets read with `CycleMoves = 1 and ShippingLine = 0`; orders src/renderer/pages/hauling.vue:933 |  |
| 3 | A minimum-distance order offsets its destination towards the departure position, changing that flight and the next one; a minimum larger than the gap can carry the arrival beyond the departure. | D | detail | src/renderer/utilities/hauling.js rule `hauling.routeDistance`: minimum-distance order offsets the destination toward the departure; a minimum above the gap can carry the arrival beyond it |  |
| 4 | Coincident positions first separate by 100 km on both axes. | D | detail | src/renderer/utilities/hauling.js rule `hauling.routeDistance`: coincident positions first separate by 100 km on both axes |  |
| 5 | The Route Finder plans its own route through the same stops, so its distance can differ from what the orders fly. | D | detail; kept beside the Route Finder link | src/renderer/pages/hauling.vue:784-788 `routesLink` (the finder plans its own route) | names another page ("Route Finder"): SH-16 |
| 6 | Trips assume full loads (or the set amounts) at the fleet's set speed, with loading and unloading timed as Transport times them: every ship works at once and the slowest sets the stop's time. | D | detail | src/renderer/utilities/route-time.js; src/renderer/utilities/transport.js:107 assumption "every ship at the stop loads at once" | SH-01: hauling.plan, hauling.routes, information.classes |
| 7 | A ship over 500 t with no undamaged cargo shuttle bays counts one bay, so it loads and unloads at a colony with no spaceport or cargo shuttle station at the technology alone; a route where it isn't known whether a ship can load or unload is named with the reason and left out of the totals. | S | detail (the one-bay rule) and visible (unknown load ability: named with the reason, left out of the totals; src/renderer/pages/hauling.vue:126-128) | src/renderer/utilities/transport.js:26-27,57 | SH-01: hauling.plan, hauling.routes, information.classes |
| 8 | Ship components a route loads stay in the hold until an order unloads them, so a later load finds the space they leave, and they count in the stops' times but not in the freight. | D | detail | src/renderer/utilities/hauling.js rule `hauling.freightMoved` (components stay in the hold until unloaded) |  |
| 9 | A bonus the save cannot settle counts as 1, so the time errs long, and refuelling and overhauls aren't counted. | V | visible, wording kept (assumption label and exclusions) | src/renderer/utilities/transport.js:67; src/renderer/utilities/route-time.js (refuelling and overhauls not timed) | SH-01: hauling.plan, hauling.routes, information.classes |
| 10 | {{ versionNote }} | V | visible (estimate label); see Q-01 | src/renderer/utilities/transport.js:181 `describeFormulaVersion`: empty when the save states its game rules; otherwise "The save does not state which game rules it was played under, so the landing rule is not verified against the save." | SH-05 |

Block `src/renderer/pages/hauling.vue:186-188` (4 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | A fleet sails at its set speed, held to the effective maximum of its slowest ship under its own power (from the undamaged engines, the overhaul and the mass of a ship it tows), and at that maximum when the fleet is set to it. | D | detail | src/renderer/utilities/fleet-profile.js; src/renderer/utilities/transport.js `fleetSpeed` | SH-02: hauling.routes, information.fleets |
| 2 | Each ship burns fuel at its own engine power scaled by the share of its own maximum the fleet sails at. | D | detail | src/renderer/utilities/fleet-profile.js burn share (the same rule is stated on /information) | SH-02: hauling.routes, information.fleets |
| 3 | A ship in a hangar or under tow burns none and its holds are not counted. | D | detail | src/renderer/utilities/fleet-profile.js (hangar and tow ships burn none and their holds are not counted) | SH-02: hauling.routes, information.fleets |
| 4 | A fleet that can't be profiled, or whose every hold is in a hangar or under tow, is left out of the totals with the reason. | V | visible, wording kept (exclusion with its reason) | src/renderer/pages/hauling.vue:128 `profileText` "Left out of the totals." | SH-02: hauling.routes, information.fleets |

Block `src/renderer/pages/hauling.vue:189-191` (8 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | A transit takes no time. | D | detail | src/renderer/utilities/route-time.js (a transit takes no time) | SH-03: hauling.routes, information.fleets, routes.detail |
| 2 | After each jump, every ship of the fleet that is not in a hangar draws a delay from its crew. | D | detail | src/renderer/utilities/route-time.js: every ship not in a hangar draws a delay from its crew | SH-03: hauling.routes, information.fleets, routes.detail |
| 3 | The fleet waits at the next jump point only for what the flight and stops since the jump have not used. | D | detail | src/renderer/utilities/route-time.js walk: the fleet waits only for what the flight and stops since the jump have not used | SH-03: hauling.routes, information.fleets, routes.detail |
| 4 | That wait is a range from the lowest to the highest draw, and the cycle is timed at the upper case with the lower case beside it. | V | visible, compact (the upper-case basis governs the Cycle figure) | src/renderer/utilities/route-time.js:277 range from lowest to highest draw, cycle timed at the upper case | SH-03: hauling.routes, information.fleets, routes.detail |
| 5 | The cycle repeats, so the delay after the last jump carries into the first. | D | detail | src/renderer/utilities/route-time.js cycle repeat: the delay after the last jump carries into the first | SH-03: hauling.routes, information.fleets, routes.detail |
| 6 | The game retries a blocked transit at the start of each subpulse, and the length of the subpulses ahead is not known. | D | detail | src/renderer/utilities/route-time.js:27-29 `SUBPULSE_MAX` 21600 s, `RETRY_SLACK` 2 × that | SH-03: hauling.routes, information.fleets, routes.detail |
| 7 | The longest wait therefore runs up to two subpulses (12 hours) past the second the delay clears. | D | detail | src/renderer/utilities/route-time.js:29 `RETRY_SLACK` 12 h | SH-03: hauling.routes, information.fleets, routes.detail |
| 8 | A fleet whose crew is not in the save has no cycle time and is left out of the totals. | V | visible, wording kept (unknown, not 0) | src/renderer/utilities/route-time.js:153 `fleetTimingOf` shock null when a crew is missing | SH-03: hauling.routes, information.fleets, routes.detail |

Block `src/renderer/pages/hauling.vue:192-194` (7 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | A cycle is flown for a year with loading, unloading and order delays counted as waits, so the next leg leaves from where the fleet arrived. | D | detail | src/renderer/pages/hauling.vue:817-841 `simulateRoute` | SH-04 |
| 2 | A cycle with a minimum-distance order keeps the destinations at their saved positions: moving-body arrivals with an offset are not predicted. | D | detail; the per-route "Static: …" note (src/renderer/pages/hauling.vue:884 `routeNote`) stays visible | src/renderer/pages/hauling.vue:821 (an order with a minimum distance returns null) and 817 comment | SH-04 |
| 3 | The saved traversal starts at a transit exit or an order without an offset; if every order has an offset and none transits, it starts at the first saved exit and the yearly figures assume that traversal repeats, not that the positions settle. | D | detail | src/renderer/pages/hauling.vue:817 comment (saved traversal start) | SH-04 |
| 4 | Without an offset, independent asteroids, moons, trojans and eccentric bodies within one orbit of their last update are placed where they will be on each arrival. | F | detail, reworded as in hauling.plan sentence 2 | src/renderer/utilities/orbit-propagation.js:210-223 (W-orbit-horizon) | SH-04 |
| 5 | The cycle and the yearly figures are then the propagated ones, with the cycle on the saved positions beside them. | D | detail | src/renderer/pages/hauling.vue:884-896 | SH-04 |
| 6 | An order to anything else keeps the saved positions and says why. | D | detail | src/renderer/utilities/route-position.js:186 `ORBIT_FAMILIES`; any other order keeps the saved position | SH-04 |
| 7 | The legs listed under a route are the saved ones. | V | visible, compact (the legs listed are on saved positions while the figures may be propagated) | src/renderer/pages/hauling.vue:933 order legs are the stored ones | SH-04 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/hauling.vue:98 | Officer-read note (`handlingSupportNote`: officers not read, being read or failed) | note | V | src/renderer/utilities/handling-support.js; src/renderer/mixins/handling-support.js:19 |
| src/renderer/pages/hauling.vue:126-128 | "Can't load: {reason}. Left out of the totals." / "Not known whether the ships can load: {reason}. Left out of the totals." / "{profile reason}. Left out of the totals." | row notes | V | src/renderer/pages/hauling.vue:126-128 |
| src/renderer/pages/hauling.vue:175 | "hours loading and unloading" / "hours of order delays" / "waiting for the jump shock" / "The slowest stop is {place}, set by {ship} at a loading strength of {n}." | row breakdown | V | src/renderer/pages/hauling.vue:175 |
| src/renderer/pages/hauling.vue:179 | "The amounts set on its mineral orders fill {n}% of the hold (a tonne of mineral takes two tonnes of cargo space): {text} a trip." | row note | V | src/renderer/pages/hauling.vue:179; src/renderer/utilities/hauling.js |
| src/renderer/pages/hauling.vue:145 | "No cargo delivered" / "Components delivered, not counted in tonnage" | row text | V | src/renderer/pages/hauling.vue:145,482 |

Tooltip surfaces: T-019, T-020, T-055, T-056 (rows in the surface inventory).

#### `hauling.coverage`: Route coverage

| Field | Value |
| --- | --- |
| Location | src/renderer/components/hauling/RouteGroups.vue:1-93 |
| Summary string (`data-summary`) | "Compare repeating routes grouped by saved orders, with the fleets assigned to each." |
| Controls as they appear | Switch "Only flagged routes", table sort and paging, row expansion, Retry. |
| Intended use | Judges how much a route can carry a year before another fleet is added. |
| Inputs and data sources | `routeQueues` read (src/renderer/utilities/route-queues.js) grouped by src/renderer/utilities/route-signatures.js and src/renderer/utilities/route-audit.js. |
| Data states that matter | Loading, failed, unsupported ("Route signatures are not supported for this save." or the audit reason), "No fleet repeats a route.", closed queues, broken fleets. |
| Proposed topic and anchor id | `hauling.coverage`, one panel-scoped topic; no page-level topic |

Block `src/renderer/components/hauling/RouteGroups.vue:93` (6 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to judge how much a route can carry a year before another fleet is added to it. | B | body | src/renderer/components/hauling/RouteGroups.vue:1-93; src/renderer/utilities/route-audit.js |  |
| 2 | Routes are grouped only by their saved orders: the path, service and cargo limits of each order. | D | detail | src/renderer/utilities/route-signatures.js:22 route key = least rotation of each order's path and service |  |
| 3 | Delay only sorts fleets within a route. | D | detail | src/renderer/utilities/route-signatures.js:22 pacing is read separately; src/renderer/components/hauling/RouteGroups.vue:62 "Pacing" line |  |
| 4 | A different conditional order creates a separate route. | D | detail | src/renderer/utilities/route-signatures.js:5 a group is one route key and one conditional set |  |
| 5 | Each route's yearly capacity is counted once, regardless of how many fleets share it. | D | detail | src/renderer/utilities/route-signatures.js:32 each fleet counted once |  |
| 6 | Template names are matched by content because no table links a fleet to a template. | D | detail | src/renderer/utilities/route-signatures.js:22 template names are a content match |  |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/hauling/RouteGroups.vue:154 | "Route signatures are not supported for this save." (or the audit reason) | unsupported state | V | src/renderer/components/hauling/RouteGroups.vue:62 |
| src/renderer/components/hauling/RouteGroups.vue:15 (`no-data-text`) | "No fleet repeats a route." | empty state | V | src/renderer/components/hauling/RouteGroups.vue:28 |
| src/renderer/components/hauling/RouteGroups.vue:111-153 (methods `stateText`, `conditionStatusText`, `relationText`, `shapeText`, `problemText`) | Status words from `STATES`, `GROUP_STATUSES`, `CONDITION_STATUSES`, `FLAGS`, `RELATIONS`, `SHAPES`, `PROBLEMS` and `CAPACITY_NOTES` ("Leaves out fleets whose conditional outcome is not known") | visible state texts | V | src/renderer/utilities/route-signatures.js:46-145 |
| src/renderer/components/hauling/RouteGroups.vue:75-76 | "Queues that do not repeat" caption: "A queue that closes on itself but is set to run once, or a fixed number of times, moves cargo while it runs and then stops. It is listed here and never counted as service." | caption | V: stays visible (it governs a figure: closed queues are not service) | src/renderer/utilities/route-signatures.js SHAPES; src/renderer/components/hauling/RouteGroups.vue |
| src/renderer/components/hauling/RouteGroups.vue:59,62,82 | "{n} standing orders apply while the fleet is idle; they do not change the route." / "Pacing: {n} sub-groups of fleets, told apart by the delay set on their orders." / "No closed queue carries cargo." | row notes | V | src/renderer/components/hauling/RouteGroups.vue:57-62 |

#### `hauling.desired`: Desired routes

| Field | Value |
| --- | --- |
| Location | src/renderer/components/hauling/RouteDesires.vue:1-87 |
| Summary string (`data-summary`) | "Compare desired routes between two colonies with the observed routes." |
| Controls as they appear | New desired route, Name, From colony, To colony, Cargo, "Yearly demand (optional)", Note, "Share with every branch of this campaign", Keep route, Save changes, Cancel, Edit, Delete, Delete it, Keep, Write over it, Discard edit. |
| Intended use | Decides which wanted routes still need a fleet or more capacity. |
| Inputs and data sources | Scenario repository records of kind route.desire (src/renderer/utilities/route-desires.js), `coverDesires` over the observed groups. |
| Data states that matter | Loading, failed, read error, repository unavailable, waiting for the campaign, "No desired route is kept.", stale link note, coverage states Covered, Waiting at a stock, Not known, No capable active fleet. |
| Proposed topic and anchor id | `hauling.desired`, one panel-scoped topic; no page-level topic |

Block `src/renderer/components/hauling/RouteDesires.vue:87` (5 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to decide which wanted routes still need a fleet added or more capacity. | B | body | src/renderer/components/hauling/RouteDesires.vue:1-87 |  |
| 2 | A desired route is the player's own record and gives the game no order. | D | detail | src/renderer/utilities/route-desires.js:1,5 (nothing is written to the save or to any order) | SH-14 |
| 3 | It is never derived from stock, reserves or production, and it changes nothing in the observed routes. | D | detail | src/renderer/utilities/route-desires.js:1 never derived from stock, reserves or production |  |
| 4 | Capacity counts what the capable fleets of the observed routes that carry the cargo between the two colonies deliver to the second colony. | D | detail | src/renderer/utilities/route-signatures.js:630-653 `coverDesires` |  |
| 5 | An unknown cycle is shown as not known, never as uncovered. | V | visible, wording kept (unknown, not uncovered) | src/renderer/utilities/route-signatures.js:134,653 state "Not known"; "uncovered" only when no cycle carries the cargo |  |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/hauling/RouteDesires.vue:11,14,16 | "The desired routes cannot be read here: {error}" / "The scenario records are not available in this window, so desired routes are not kept: {error}" / "The campaign of this save is not settled yet, so desired routes wait for it." | alerts and waiting note | V | src/renderer/components/hauling/RouteDesires.vue:11-15 |
| src/renderer/components/hauling/RouteDesires.vue:38,47,53 | "This route was changed elsewhere after it was opened here. It now reads: {name}." / "A colony of this record is no longer the one that was linked: the record is kept as it was and not matched to any other colony." / "No desired route is kept." / `demandNone` (src/renderer/utilities/route-signatures.js:138) | state notes | V | src/renderer/components/hauling/RouteDesires.vue; src/renderer/utilities/route-signatures.js:138 |
| src/renderer/utilities/route-signatures.js:125-136 | Coverage words: Covered, Waiting at a stock, Not known, No capable active fleet | state texts | V | src/renderer/utilities/route-signatures.js:132-135 |

#### `hauling.deliveries`: Deliveries by destination

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/hauling.vue:203-212 |
| Summary string (`data-summary`) | "Compare yearly cargo deliveries to each colony from repeating routes." |
| Controls as they appear | Table sort and paging. |
| Intended use | Shows which colonies depend most on hauling. |
| Inputs and data sources | `deliveryRows` (src/renderer/pages/hauling.vue:532-550) over the route rows. |
| Data states that matter | Populated or empty (default table text). |
| Proposed topic and anchor id | `hauling.deliveries`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/hauling.vue:211` (2 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see which colonies depend most on hauling. | B | body | src/renderer/pages/hauling.vue:203-212; src/renderer/pages/hauling.vue:532-550 `deliveryRows` |  |
| 2 | Each unload is credited with the cargo the fleet holds when it gets there, so a route that unloads at several colonies counts every hold it delivers. | V | visible, compact (the figure counts every hold it delivers) | src/renderer/pages/hauling.vue:544 `total.amount += row.year.trips * delivery.amount`: each delivery is credited at trips × amount, whichever stop of a multi-stop route it is |  |

#### `hauling.classes`: Freighter classes

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/hauling.vue:215-232 |
| Summary string (`data-summary`) | "Compare freighter classes by capacity, speed, yearly distance and fuel use." |
| Controls as they appear | Table sort and paging. |
| Intended use | Compares which classes haul most efficiently. |
| Inputs and data sources | `classes` read (src/renderer/pages/hauling.vue:901-909). |
| Data states that matter | Populated or empty (default table text). |
| Proposed topic and anchor id | `hauling.classes`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/hauling.vue:228` (2 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to compare which classes haul most efficiently. | B | body | src/renderer/pages/hauling.vue:215-232; src/renderer/pages/hauling.vue:767-777 headers |  |
| 2 | Figures are per ship: billion km a year at top speed, and litres a year at full power. | T | short tooltip on the Bn km / yr and Fuel / yr headers | src/renderer/pages/hauling.vue:774-775 headers; the class figures are per ship | pending design |

### Page chrome of `/hauling` (belongs to no panel: Q-06)

No topic is proposed for these elements: a panel-scoped guide has no host for them while panels become composable sections. Their destination is `pending design`.

| Element | Inventory |
| --- | --- |
| Controls | No page-level control. Each panel carries its own (Avoid and "Fill reserves" in the Hauling plan header). |
| Stat tiles | Four stat tiles: "To haul", "Freighters and colony ships", "Repeating routes", "Moved per year" (src/renderer/pages/hauling.vue:702-743). Notes visible, no generated `title` entries; each tile still has the renderer's value-as-title. |
| Other | Positions caption (src/renderer/components/page/RoutePositions.vue) rendered inside the Hauling plan panel (src/renderer/pages/hauling.vue:18) and the Repeating routes panel (src/renderer/pages/hauling.vue:99). |

Explanatory strings of the page chrome:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/hauling.vue:716-741 | Tile notes: "{n} hauls to {n} colonies", "{tons} with no source", "{n} can't be traced / can't load / not known to load / not moving" | tile notes | V (page-level tiles; belongs to no panel: Q-06) | src/renderer/pages/hauling.vue:702-743 |

## `/information`

Times a run between two places (or a colony and a system) for the fleets and classes picked, then lists civilian work orders. The toolbar feeds all three panels.

#### `information.classes`: Fleets on this run

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/information.vue:85-141 |
| Summary string (`data-summary`) | "Compare fleets by travel time and carrying capacity on the selected run." |
| Controls as they appear | Toolbar (page level): From, To, Fleets, Options (four checkboxes), Avoid, swap. Panel: table sort and paging, row expansion (handling breakdown), links to the Route Finder. |
| Intended use | Picks the best ships for a haul between two places. |
| Inputs and data sources | `runs` over `groups`, `reachOf`, `endpoints`, `formulaVersion`, `handlingSupport`, `shuttleTechnology`, `systemDust`, avoid reads, position reads, `shippingTax`. |
| Data states that matter | Pick a destination alert, `problems` alerts (one per cause of "No route"), `noRowsText`, per-row STATUS (Can run, Can't load, Out of range, Not known, Can't move, Not supported, No route, Nothing to move), payout note. |
| Proposed topic and anchor id | `information.classes`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/information.vue:139` (7 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to pick the best ships for a haul between two places. | B | body | src/renderer/pages/information.vue:85-141 the panel; src/renderer/utilities/transport.js round trip rules |  |
| 2 | Each class in a fleet is timed as if it sailed alone: the round trip is twice the route at top speed, plus loading at the origin and unloading at the destination, each stop taking its slowest ship. | D | detail | src/renderer/utilities/transport.js:66 `transport.roundTrip` note and :107 assumptions; src/renderer/pages/information.vue:1060 round trip = travel + handling |  |
| 3 | Loading speed follows the shuttle bays, the crew and the Logistics bonuses; a bonus the save cannot settle counts as 1, so the time errs long. | S | detail (what loading speed follows) and visible (a bonus the save cannot settle counts as 1, so the time errs long) | src/renderer/utilities/transport.js:66-67 and :301 `estimate`; src/renderer/mixins/handling-support.js:13 an officer not read is unknown, never 1: the 1 is used only for the estimate | SH-01: hauling.plan, hauling.routes, information.classes |
| 4 | A ship over 500 t with no undamaged bays counts one bay, so it loads at a colony with no spaceport or cargo shuttle station at the technology alone; a class whose ability to load is not known has no time, trips or fuel. | S | detail (the one-bay rule) and visible (a class whose ability to load is not known has no time, trips or fuel; STATUS "Not known", src/renderer/pages/information.vue:375) | src/renderer/utilities/transport.js:26-27,57,77 | SH-01: hauling.plan, hauling.routes, information.classes |
| 5 | {{ versionNote }} Ships without a jump drive that covers their size use only jump points stabilised on both sides. | S | visible (version note) and detail (stabilised jump points) | src/renderer/pages/information.vue:363 `gatesOnly` hint (also visible in the Options menu); src/renderer/utilities/transport.js:391 `transitRule` | SH-05; SH-08 |
| 6 | The route is the fewest jumps, with Lagrange jumps unless turned off, and keeps out of the systems the Avoid setting rules out; jump shock, nebula speed limits and the wait after each jump are left out, so a run with jumps takes at least the time shown. | S | detail (route choice) and visible (what is left out, so a run with jumps takes at least the time shown) | src/renderer/pages/information.vue:597,608 `order: 'jumps'`; src/renderer/utilities/transport.js:391-421; the wait after each jump is counted only on the fleet panel (src/renderer/pages/information.vue:253) |  |
| 7 | The run must fit in one tank, since refuelling needs an order and a station and no time for it is counted, and Civilian tile ships are timed the same way without that limit. | S | visible (no refuelling time counted; the run must fit one tank) and detail (the civilian ships have no such limit; the "Civilian tile" wording points at a stat tile that belongs to no panel) | src/renderer/pages/information.vue:858-878 tiles; src/renderer/utilities/transport.js round trip with no fuel limit for shipping line runs | refers to a stat tile that belongs to no panel (Q-06) |

Block `src/renderer/pages/information.vue:140` (1 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Shipping-line payout {{ payoutNote.text }} | V | stays visible, state-dependent (a data-dependent estimate and its absence reasons); the card may add a short purpose line | src/renderer/pages/information.vue:766-811 `payoutNote`: states "No payout is estimated: the save's game version has no published payout rates", "…no shipping line ship has a route…", "Reading the race's shipping-line tax…", "…the race's shipping-line tax could not be read…", "…the save does not hold …", and the figure line with its closing limit "no stored link ties the receipt to a treasury use, so no cost to the race is claimed". Rule: transport.shipments / src/renderer/utilities/transport.js tariff rows |  |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/information.vue:93 | `handlingSupportNote` | note | V | src/renderer/mixins/handling-support.js:19 |
| src/renderer/pages/information.vue:824-829 | `noRowsText`: "Pick a destination to time the run." / "No picked fleet carries cargo or colonists." / "None of the fleets has cargo holds or colony bays." | empty states | V | src/renderer/pages/information.vue:824 |
| src/renderer/pages/information.vue:371-380,130 | STATUS labels (8) with `item.note` | row status | V | src/renderer/pages/information.vue:371-380 |
| src/renderer/pages/information.vue:108-111, 1374-1388 | Route detour text ("data-detour") and propagation text "Static: {reasons}." / "Propagated {days} against {days} on the saved positions; …" | row captions (also repeated as hover title) | V | src/renderer/pages/information.vue:1374 `propagationText` |

Tooltip surfaces: T-021, T-022, T-023, T-056 (rows in the surface inventory).

#### `information.fleets`: Fleets sailing together

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/information.vue:143-255 |
| Summary string (`data-summary`) | "Compare fleet travel times on the selected run, with each fleet moving at its slowest ship's speed." |
| Controls as they appear | Table sort and paging, row expansion (Round trip, Fuel on the run ledger, fleet profile). |
| Intended use | Compares a mixed fleet with the classes timed alone and checks whether its fuel lasts. |
| Inputs and data sources | `fleetRuns` over `fleetShips`, the fuel reserve read (src/renderer/components/logistics/FuelReserves via `fuel-reserve-reader`), refuelling sites, `fleetLedgers`. |
| Data states that matter | Reading and failed notes (sites, reserves, ships; Retry), `No fleet carries cargo or colonists` / `Pick a destination above`, row dashes, "Not supported". |
| Proposed topic and anchor id | `information.fleets`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/information.vue:253` (10 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Compare a mixed fleet with the classes timed alone, and check whether its fuel lasts with the refuelling at the colonies and tankers on the way. | B | body | src/renderer/pages/information.vue:143-255; src/renderer/utilities/transport.js `fleetTrip` |  |
| 2 | A fleet sails at one speed: that of its slowest ship under its own power, which can be lower than the speed saved for the fleet and the class's rating. | D | detail; the saved-versus-maximum caption (src/renderer/pages/information.vue:166) stays visible | src/renderer/utilities/transport.js `fleetSpeed`, src/renderer/utilities/fleet-profile.js; src/renderer/pages/information.vue:157 "N of M under their own power" | SH-02: hauling.routes, information.fleets |
| 3 | Every ship shares that travel time and burns fuel at its own engine power, scaled by the share of its maximum the fleet sails at. | D | detail | src/renderer/utilities/fleet-profile.js burn share; the same rule is on /hauling (hauling.routes fleet basis) | SH-02: hauling.routes, information.fleets |
| 4 | A ship in a hangar or under tow burns none and its holds are not counted. | D | detail | src/renderer/utilities/fleet-profile.js (hangar and tow ships burn none, holds not counted) | SH-02: hauling.routes, information.fleets |
| 5 | A fleet with every hold in tow is not supported. | D | detail; the row status "Not supported" stays visible | src/renderer/pages/information.vue:377 STATUS unsupported | SH-02: hauling.routes, information.fleets |
| 6 | A ship with no working engines that nothing carries or tows keeps the fleet from moving. | D | detail; the row status "Can't move" stays visible | src/renderer/pages/information.vue:376 STATUS immobile | SH-02: hauling.routes, information.fleets |
| 7 | {{ versionNote }} Every jump is followed by a delay that each ship draws from its own crew, and the longest holds the fleet back. | S | visible (version note) and detail (every jump is followed by a crew delay, the longest holds the fleet back) | src/renderer/utilities/route-time.js:153 `fleetTimingOf` | SH-03: hauling.routes, information.fleets, routes.detail |
| 8 | The transit itself takes no time. | D | detail | src/renderer/utilities/route-time.js (a transit takes no time) | SH-03: hauling.routes, information.fleets, routes.detail |
| 9 | The wait is counted for every jump there and back as a range, and the round trip is the upper case, which also allows up to 12 hours for a transit retried after a blocked jump. | V | visible, compact (the round trip is the upper case; the retry allowance is 12 hours) | src/renderer/utilities/route-time.js:27-29,277 | SH-03: hauling.routes, information.fleets, routes.detail |
| 10 | Where a ship's crew is not in the save, the round trip is not given. | V | visible, wording kept (unknown, not 0) | src/renderer/utilities/route-time.js:153 shock null when a crew is not in the save; src/renderer/pages/information.vue:176 dash | SH-03: hauling.routes, information.fleets, routes.detail |

Block `src/renderer/pages/information.vue:254` (7 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | A colony with a spaceport or refuelling station serves each ship at the race's refuelling rate from the stock above the local reserve. | D | detail | src/renderer/utilities/fleet-fuel.js / src/renderer/pages/information.vue:1298 `ledger.stops`; the stock above the local reserve (src/renderer/components/logistics/FuelReserves.vue; src/renderer/pages/information.vue:5 `fuel-reserve-reader`) | SH-11 |
| 2 | Stationary tankers with an undamaged transfer system serve from the fuel above the class minimum and the local reserve, richest first. | D | detail; shared with logistics.tankers | src/renderer/utilities/fuel-donors.js rule notes 16-61 (tankers serve from fuel above class minimum and local reserve, richest first) | SH-06: logistics.tankers, information.fleets |
| 3 | A tanker rated under 20,000 L/h serves recipients of 20 hull spaces or less only. | D | detail; shared with logistics.tankers | src/renderer/utilities/fuel-donors.js:102 `gatesOf`: here the recipients are the fleet's ships, so the 20 hull space gate applies | SH-06: logistics.tankers, information.fleets |
| 4 | The fleets shown draw on a shared stock one after another in the draw order, which is the order of the Fleets pick, or by fleet name when every fleet is shown. | D | detail | src/renderer/pages/information.vue:388 `drawOrderOf`; the Draw column (src/renderer/pages/information.vue:189) is the visible result |  |
| 5 | Each fleet's whole round trip comes before the next, so the draw order is not the order in time. | D | detail | src/renderer/pages/information.vue:716 `fleetRuns` comment |  |
| 6 | Sorting the table changes neither the draw order nor any figure. | D | detail | src/renderer/pages/information.vue:388-392 (sorting never enters the draw order) |  |
| 7 | {{ fillNote }} The fleet's own tankers are not counted, and a fleet starts with the fuel it has aboard now. | S | visible (fill note: the fill target depends on an Options setting) and visible (the fleet's own tankers are not counted; a fleet starts with the fuel it has aboard now) | src/renderer/pages/information.vue:712 `fillNote`; src/renderer/pages/information.vue:366 `fillRequired` hint |  |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/information.vue:150-152 | "Reading the refuelling sites." / "The refuelling sites could not be read: {error}" / "Reading the fuel reserves." / "The fuel reserves could not be read: {error}" / "Reading the ships of the fleets." / "The ships of the fleets could not be read: {error}" | loading and error notes | V | src/renderer/pages/information.vue:691-709 |
| src/renderer/pages/information.vue:153 | "No fleet carries cargo or colonists" / "Pick a destination above" | empty state | V | src/renderer/pages/information.vue:153 |
| src/renderer/pages/information.vue:157,166,184-185 | "{n} of {m} under their own power", "saved {n} · maximum {n}", "{n}% of the tank of {ship}", "returns with {n}% of the tank of {ship}" | row captions | V | src/renderer/pages/information.vue:157-185 |
| src/renderer/pages/information.vue:201-247 | Expanded row: "Round trip" table, "Fuel on the run" ledger (service stops, tankers, needs "to reach the next stop that serves", limiting and notes) | disclosure rows | V (visible once opened); generated text in src/renderer/pages/information.vue:1298 `ledgerViewOf` | src/renderer/pages/information.vue:1285-1330 |

Tooltip surfaces: T-024, T-025, T-026, T-055, T-056 (rows in the surface inventory).

#### `information.orders`: Civilian work orders

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/information.vue:257-294 |
| Summary string (`data-summary`) | "Review colony installation supply and demand, including quantities already in transit." |
| Controls as they appear | Search "Colony or installation", group toggles, Options checkbox "Idle work orders". |
| Intended use | Shows what civilian shipping lines are carrying. |
| Inputs and data sources | `requests` and `shipments` reads, `CivilianShippingLinesActive`. |
| Data states that matter | Off: "Civilian shipping lines are off in this game, so no colony requests installations and no shipping line ships carry them."; empty: "No colony has asked for or offered an installation." or "No work orders match the filters."; the foot exists only while shipping lines are on. |
| Proposed topic and anchor id | `information.orders`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/information.vue:293` (5 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to see what civilian shipping lines are carrying. | B | body | src/renderer/pages/information.vue:257-294; src/renderer/pages/information.vue:914-951 `workRows` |  |
| 2 | A colony offers an installation as Supply and asks for one as Demand. | D | detail | src/renderer/pages/information.vue:939 (an export request is Supply, any other Demand) |  |
| 3 | When a shipping line ship sets off with a load, the game takes it from both the supplier's Supply and the buyer's Demand, so what is En route, out of a colony or toward it, is no longer counted in either. | D | detail | src/renderer/pages/information.vue:942-948 (shipments add to En route out and En route in); the column definitions are shared with the Supply / Demand headers |  |
| 4 | Shipping lines skip colonies marked military restricted. | X | delete or limit to colonist pickup: nothing in the panel establishes it for installation orders | src/renderer/utilities/colonist-floor.js:72 holds the military-restriction rule for colonist pickup by shipping lines only; the system rule is docs/DATABASE.md:231 (restricted systems and jump points). No code path reads the colony flag for installation shipments (W-military-colony) |  |
| 5 | {{ idleNote }} | V | visible, state-dependent (what the Options list) | src/renderer/pages/information.vue:966 `idleNote`; src/renderer/pages/information.vue:365 `showIdle` hint |  |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/information.vue:269-270 | "Civilian shipping lines are off in this game, so no colony requests installations and no shipping line ships carry them." / "No work orders match the filters." / "No colony has asked for or offered an installation." | state texts | V (off state is an unsupported-state notice) | src/renderer/pages/information.vue:269-270 |

### Page chrome of `/information` (belongs to no panel: Q-06)

No topic is proposed for these elements: a panel-scoped guide has no host for them while panels become composable sections. Their destination is `pending design`.

| Element | Inventory |
| --- | --- |
| Controls | Toolbar: From, To ("A colony or a system"), Fleets ("All fleets"), Options ("How the run is planned"), Avoid, and the icon button "Swap From and To" (src/renderer/pages/information.vue:8-75). They set one run that feeds all three panels. |
| Stat tiles | Four stat tiles: "Freight a year", "Colonists a year", "Trips a year", "Civilian freight a year" (src/renderer/pages/information.vue:832-880). Notes visible, no generated `title`. |
| Other | Avoid note (src/renderer/pages/information.vue:77), positions caption (src/renderer/pages/information.vue:78, src/renderer/components/page/RoutePositions.vue, page level here), "Pick a destination to see what the fleets could move there." (src/renderer/pages/information.vue:82), `problems` alerts (src/renderer/pages/information.vue:83). |
| Tooltip surfaces | T-021 |

Explanatory strings of the page chrome:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/information.vue:363-366 | Options hints (four): "Ships with a jump drive that covers their size use only jump points stabilised on both sides too, as the others always do." / "Jumps between stable Lagrange points inside a system when that is shorter." / "Lists the requests in the civilian work orders that have nothing to supply, ask for or carry." / "Each ship takes the litres the run to the next refuelling stop needs plus its reserve, not a full tank, which leaves more for the fleets behind it." | hint text, visible inside the Options menu once opened | pending design (toolbar controls belong to no panel: Q-06); the "Idle work orders" hint belongs to information.orders and the fill hint to information.fleets, so one menu serves three panels (shared SH-09) | src/renderer/pages/information.vue:55-70 |
| src/renderer/mixins/avoid-routes.js; src/renderer/components/page/AvoidOptions.vue:17 | Avoid menu: three hints ("Skips systems whose danger rating the race's ships there don't outweigh in protection value." / "Skips systems controlled by an alien race without a trade treaty." / "Skips the systems flagged to keep auto-routes out.") and "Danger and control are what the race knows. The system a run starts in is never kept out of." | hint text in a menu | pending design (shared with hauling.plan: SH-08) | src/renderer/utilities/safe-routes.js:9-12 |
| src/renderer/pages/information.vue:77,82-83 | avoidNote; "Pick a destination to see what the fleets could move there."; `problems` alerts "{names}: {note}" | alerts | V | src/renderer/pages/information.vue:77,82,814-822 |
| src/renderer/pages/information.vue:832-880 | Tile notes (e.g. "{n} ships can't work the route", "{n} ships are not known to load there", "None of the shipping line ships is known to work the route", "Shipping lines are not run here") | tile notes | V (page-level tiles: Q-06) | src/renderer/pages/information.vue:832-880 |

## `/routes`

Plans a route over explored jump points and times it; the toolbar settings act on all four panels.

#### `routes.stops`: Stops

| Field | Value |
| --- | --- |
| Location | src/renderer/components/routes/StopList.vue, src/renderer/pages/routes.vue:68-72 |
| Summary string (`data-summary`) | "Review the route's stops in order and the leg from each stop to the next." |
| Controls as they appear | Switch "Return to start", Add stop, Change stop N, drag handle, Move up, Move down, Add a stop after this one, Remove. |
| Intended use | Adds, replaces, removes and reorders the places the route visits. |
| Inputs and data sources | `stopKeys`, `pickerGroups`, `plan` (src/renderer/utilities/route-plan.js), place reads (`ensureLarge`). |
| Data states that matter | Empty: "No stops yet. Add the places the route visits, or click a system on the map."; row missing ("Not available", "not in a system the race knows, or gone"), legs "No explored route". |
| Proposed topic and anchor id | `routes.stops`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/routes.vue:70` (7 items). Slot content rendered by `src/renderer/components/routes/StopList.vue:49-51` inside `.panel-foot`.

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to add, replace, remove and reorder the places the route visits. | B | body | src/renderer/components/routes/StopList.vue:5-39 (Return to start, Add stop, change, move, remove) |  |
| 2 | Each leg is routed on its own over the jump points the race has explored, by the order chosen above. | D | detail; "chosen above" is positional and cannot survive composition (names the Route order control instead) | src/renderer/pages/routes.vue:502 `searchOptions`; the order toggle src/renderer/pages/routes.vue:11-20 | positional ("chosen above"): SH-16 |
| 3 | A system is reached at the jump point it is entered through and left from there; a first stop that is a system starts at its centre. | D | detail | src/renderer/utilities/route-plan.js:9,131-224 |  |
| 4 | Return to start adds the leg back to the first stop. | B | body (a short tooltip on the switch is an option: pending design) | src/renderer/components/routes/StopList.vue:6 switch "Return to start"; src/renderer/pages/routes.vue (cycle) | pending design (control-bound instruction) |
| 5 | Each leg leaves when the one before arrives, and a body it reaches (an independent asteroid, a moon, a trojan, or an eccentric orbit within one orbit of the last body update) is where it will be on arrival, so a later leg leaves from that position; the static figure beside it holds every body where the save has it. | D | detail (accurate as written: "within one orbit" qualifies the eccentric orbit only) | src/renderer/utilities/orbit-propagation.js:210-223; src/renderer/utilities/route-plan.js:253 `annual` static comparison | SH-04 |
| 6 | Every other place is held at its saved position, and the positions listed above say why. | R | drop the pointer; the saved-position fact is D. "above" is positional | src/renderer/components/page/RoutePositions.vue lists the groups with their assumption | positional ("above"): SH-16 |
| 7 | The positions the distances rest on, and how old they are, are listed under the figures above. | R | drop: it only points at another element (the positions caption) that states it itself | src/renderer/components/page/RoutePositions.vue:12-14 | positional ("above"): SH-16 |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/components/routes/StopList.vue:14,44,91,95 | "No stops yet. Add the places the route visits, or click a system on the map." / "No explored route{: note}" / "Reading the place…" / "Not available" / "{key}: not in a system the race knows, or gone" | empty and state texts | V: "No explored route", "Not available" and the missing-place text stay visible; "No stops yet…" is instruction text (B) once a card exists | src/renderer/components/routes/StopList.vue |

Tooltip surfaces: T-049, T-050, T-051, T-052, T-053, T-054 (rows in the surface inventory).

#### `routes.map`: Route map

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/routes.vue:74-90; src/renderer/components/exploration/SystemMap.vue (slice D) |
| Summary string (`data-summary`) | "Explore the planned route across known systems shaded by distance from the first stop." |
| Controls as they appear | Click a system; wheel zoom, drag, Zoom in, Zoom out, Fit the map (slice D); legend Stops, Route, Near to far, Avoided, Out of reach. |
| Intended use | Adds stops from the map. |
| Inputs and data sources | `mapNodes`, `links`, `plan.systems`. |
| Data states that matter | Populated or none; hover shows each system's jumps, distance and time. |
| Notes | The component is owned by slice D: only the page-side foot, the node hover config and the legend are inventoried here. |
| Proposed topic and anchor id | `routes.map`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/routes.vue:88` (5 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Click a system to add it as the last stop. | B | body | src/renderer/pages/routes.vue:86 `@select` inserts the system at the end of the stops | pending design |
| 2 | Numbers mark the stops. | B | body | src/renderer/pages/routes.vue:786-806 `mapNodes`: a stop's label is "number · name", with a ring | pending design |
| 3 | Positions are as on the game's galactic map, and systems are shaded by distance from the first stop. | F | detail, reworded: the shading follows jumps under Fewest jumps and kilometres otherwise | src/renderer/pages/routes.vue:791,795 `reach` = jumps when the order is Fewest jumps, else kilometres (W-map-shade); src/renderer/components/exploration/SystemMap.vue:30 positions as saved on the galactic map |  |
| 4 | Systems the save leaves at the game's centre are drawn beside a linked system. | D | detail | src/renderer/components/exploration/SystemMap.vue:30,71 `placeUnplaced` |  |
| 5 | A leg with no explored route is bridged by a straight line. | D | detail | src/renderer/utilities/route-plan.js:185-219 a leg with no route contributes its end systems; src/renderer/components/exploration/SystemMap.vue:133-138 `routeLine` joins them |  |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/routes.vue:76-82 | Legend: Stops, Route, Near to far, Avoided, Out of reach | legend | V | src/renderer/pages/routes.vue:76-82 |

Tooltip surfaces: T-034 (rows in the surface inventory).

#### `routes.detail`: Route detail

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/routes.vue:93-132 |
| Summary string (`data-summary`) | "Review each route leg, its jump points, distance and travel time." |
| Controls as they appear | Leg group toggles ("Collapse this leg", "Expand this leg"), page link per system. |
| Intended use | Judges how long each leg takes and where the fleet waits. |
| Inputs and data sources | `detailRows`, `plan.time`, `crewTiming`, `systemDust`, `shockFoot`. |
| Data states that matter | Conditional: only while `detailRows.length`; columns Flight, Transit, Wait appear only with a speed; waits left out without a crew. |
| Notes | Conditional anchor. |
| Proposed topic and anchor id | `routes.detail`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/routes.vue:131` (4 items). One `.panel-foot` holding a purpose sentence, a conditional span and two computed texts.

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to judge how long each leg takes and where the fleet waits. | B | body | src/renderer/pages/routes.vue:93-132 the leg table, Flight, Transit, Wait and Elapsed columns (src/renderer/pages/routes.vue:870-871) |  |
| 2 | The fleet starts with {{ span(plan.time.startDelay) }} of jump shock left from a jump just made, which the first jump waits out. (shown only when the start delay is above 0) | V | visible, state-dependent (a figure that governs the first leg) | src/renderer/pages/routes.vue:440 `timing.startDelay`; src/renderer/utilities/route-time.js:277 `startDelay` |  |
| 3 | Times are flying {{ speedText }}, counted from the first stop. | V | visible, state-dependent (the speed basis: "at no known speed, so no time is given" or "at N km/s") | src/renderer/pages/routes.vue:579-581 `speedText` |  |
| 4 | {{ shockFoot }} (three variants) | S | variants without speed or crew: visible (limits). Variant with crew: detail for the derivation, visible for the saved-positions and upper-case basis | src/renderer/pages/routes.vue:444-459 `shockFoot`: (a) no speed: "The jump shock after each jump and nebula speed limits are not counted without a speed."; (b) no crew: "A transit takes no time. The wait for the jump shock needs the crew of a fleet (…), so it is left out here and a route with jumps takes longer than shown. A system with dust caps the speed only with the fleet's armour known."; (c) crew read: the wait range, the 12 hours at the longest 6 hour subpulse, the dust cap (thinnest armour × 2500 over density; src/renderer/utilities/route-time.js:21-22,78,161-162), and the saved-positions basis | SH-03: hauling.routes, information.fleets, routes.detail |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/routes.vue:118 | "Lagrange jump from {a} to {b}" | row caption | V | src/renderer/pages/routes.vue:118 |

Tooltip surfaces: T-029 (rows in the surface inventory).

#### `routes.distances`: Distances from the first stop

| Field | Value |
| --- | --- |
| Location | src/renderer/pages/routes.vue:134-157 |
| Summary string (`data-summary`) | "Compare explored-route distances, jumps and travel times from the first stop to every known system." |
| Controls as they appear | Search, table sort and paging, row click. |
| Intended use | Picks the next stop by distance and travel time. |
| Inputs and data sources | `distanceRows` over `searchRoutes`. |
| Data states that matter | Populated; per-row Status (avoided, cut off, out of reach); filtered-empty by Search. |
| Proposed topic and anchor id | `routes.distances`, one panel-scoped topic; no page-level topic |

Block `src/renderer/pages/routes.vue:154-156` (4 items).

| # | Sentence (verbatim) | Code | Destination | Code path | Shared, positional or pending |
| --- | --- | --- | --- | --- | --- |
| 1 | Use it to pick the next stop by its distance and travel time. | B | body | src/renderer/pages/routes.vue:134-157 `distanceRows` |  |
| 2 | To a system, routes end at the jump point they arrive through; from a system, they start at its centre, as the galactic map measures. | D | detail | src/renderer/utilities/route-plan.js:9 a system's own place is its centre; routes to a system end at the jump point they arrive through |  |
| 3 | Only jump points the race has explored are used. | D | detail; the row status "Out of reach" etc. stays visible | src/renderer/utilities/jump-graph.js `loadJumpPoints` charted points only; src/renderer/pages/routes.vue:881 Status column |  |
| 4 | Click a row to add that system as the last stop. | B | body | src/renderer/pages/routes.vue:139 row click inserts the system at the end of the stops | pending design |

Other explanatory strings of this panel:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/routes.vue:1129-1169, 880 | Speed field placeholder "None known"; status words per system | placeholder / row status | V | src/renderer/pages/routes.vue:575-577, 881 |

### Page chrome of `/routes` (belongs to no panel: Q-06)

No topic is proposed for these elements: a panel-scoped guide has no host for them while panels become composable sections. Their destination is `pending design`.

| Element | Inventory |
| --- | --- |
| Controls | Toolbar: Route order toggle (Fewest jumps, Shortest, Fastest time), Speed (km/s), "Speed of a class in service", Options ("Movement settings"), icon button "Reverse the stops" (src/renderer/pages/routes.vue:10-60). They shape all four panels. |
| Stat tiles | Four stat tiles: "Jumps", "Distance", "Travel time", "Reachable systems" (src/renderer/pages/routes.vue:812-860), each with a generated hover `title` (T rows below). |
| Other | Alerts `largeProblem` and `timeNotice` (src/renderer/pages/routes.vue:7-8), positions caption (src/renderer/pages/routes.vue:61, page level here). |
| Tooltip surfaces | T-027, T-028, T-030, T-031, T-032, T-033 |

Explanatory strings of the page chrome:

| Source | String | Kind | Disposition | Code path |
| --- | --- | --- | --- | --- |
| src/renderer/pages/routes.vue:7-8 | `largeProblem` ("The bodies could not be read: …" / "Some stops could not be read: …") and `timeNotice`: "Fastest time needs the jump shock a fleet's crew draws: {crewState}. The route follows the shortest distance until it is known, and no route is called the fastest." / "Fastest time needs a speed: enter one or take a fleet as the first stop. The route follows the shortest distance until then." | alerts (page level) | V: stays visible (a fallback notice that governs the route shown); belongs to the toolbar order control: Q-06 | src/renderer/pages/routes.vue:444-475, 1099, 1132 |
| src/renderer/pages/routes.vue:216-218 | Options hints (3): "Keeps out of military restricted systems and jump points, as shipping lines do." / "For ships that cannot make their own jump (no jump drive, or one too small for the largest ship): transits only where the jump point is stabilised on the near side." / "Jumps between stable Lagrange points inside a system when that is shorter, as fleets do unless told not to." | hint text inside the Options menu | pending design (toolbar: Q-06) | src/renderer/pages/routes.vue:44-52,216-218; docs/DATABASE.md:231 |
| src/renderer/pages/routes.vue:52-54, 411 | "Lagrange mode of {fleet}: {mode or not recorded}" and `routeFleetLagrange.text` | menu text | pending design (toolbar) | src/renderer/pages/routes.vue:411-417 |

## Tooltip surface inventory

One row per source site. "Hover only" means the text is not shown anywhere else on the screen and a pointer must rest on the element (native `title`, `v-tooltip`, tile `title`, chart callback). `dup:` means the same text is visible elsewhere. Every home is a proposal: control labels keep a short tooltip, everything else is `pending design`.

| Id | Panel | Source | Kind | Text or generator | Discoverable without hover | Proposed home |
| --- | --- | --- | --- | --- | --- | --- |
| T-001 | logistics.refineries | src/renderer/pages/logistics.vue:75 | title (icon) | "Below the colony's warning level of {litres}" | no (hover only) | pending design: reason for a visible warning icon |
| T-002 | logistics.refineries | src/renderer/pages/logistics.vue:92 | title (chip) | "Has a spaceport or refuelling station" (chip Refuel) | no (hover only) | pending design; the definition is shared with the Empire summary REF column (SH-11) |
| T-003 | logistics.refineries | src/renderer/pages/logistics.vue:93 | title (chip) | "Has a spaceport, cargo shuttle station or maintenance facility" (chip Resupply) | no (hover only) | pending design; shared with the Empire summary RES column (SH-11) |
| T-004 | logistics.maintenance | src/renderer/pages/logistics.vue:228 | title (icon) | "Below the warning level of {n}" (stock) | no (hover only) | pending design |
| T-005 | logistics.maintenance | src/renderer/pages/logistics.vue:231 | title (caption) | "{n} above the class minimums" (supply caption) | no (hover only) | pending design; this is the figure Q-05 asks about |
| T-006 | logistics.maintenance | src/renderer/pages/logistics.vue:237 | title (state) | "The {minerals} in stock won't last a year at full production" | no (hover only) | pending design |
| T-007 | logistics.maintenance | src/renderer/pages/logistics.vue:239 | title (state) | "Facilities are on but the colony has none of the {minerals} the MSP needs in stock" | no (hover only) | pending design |
| T-008 | logistics.maintenance | src/renderer/pages/logistics.vue:245 | title (load bar) | "{tons} maintained, capacity {tons}" | no (hover only) | pending design (data readout of a bar) |
| T-009 | logistics.maintenance | src/renderer/pages/logistics.vue:246 | title (load bar) | "{tons} maintained, capacity {tons}" (second branch of the same cell) | no (hover only) | pending design (data readout of a bar) |
| T-010 | logistics.maintenance | src/renderer/pages/logistics.vue:255 | title (state) | "No maintenance facilities or modules here: the ships' maintenance clocks are running" | no (hover only) | pending design: governs how an empty location is read |
| T-011 | (page tiles: no panel) | src/renderer/pages/logistics.vue:751 | tile `title` config entry (rendered by src/renderer/components/page/StatTiles.vue:7 as `tile.title \|\| tile.value`) | `describeResult(fuel.stockResult)` (tile: fuel stock) | no (hover only) | pending design (stat tiles belong to no panel: Q-06; slice I owns the renderer) |
| T-012 | (page tiles: no panel) | src/renderer/pages/logistics.vue:757 | tile `title` config entry (rendered by src/renderer/components/page/StatTiles.vue:7 as `tile.title \|\| tile.value`) | "Refineries: {describeResult} Harvesters, fit in tanks: …" (tile: fuel made) | no (hover only) | pending design (stat tiles belong to no panel: Q-06; slice I owns the renderer) |
| T-013 | (page tiles: no panel) | src/renderer/pages/logistics.vue:765 | tile `title` config entry (rendered by src/renderer/components/page/StatTiles.vue:7 as `tile.title \|\| tile.value`) | `describeResult(msp.stockResult)` (tile: MSP stock) | no (hover only) | pending design (stat tiles belong to no panel: Q-06; slice I owns the renderer) |
| T-014 | (page tiles: no panel) | src/renderer/pages/logistics.vue:773 | tile `title` config entry (rendered by src/renderer/components/page/StatTiles.vue:7 as `tile.title \|\| tile.value`) | `describeResult(msp.productionResult)` + " The upkeep of {n} locations is not known, so the net is not given." (tile: MSP net) | no (hover only) | pending design (stat tiles belong to no panel: Q-06; slice I owns the renderer) |
| T-015 | logistics.burn | src/renderer/pages/logistics.vue:629-644 | chart tooltip callback | "{series}: {litres} a year" | no (hover only) | pending design (chart readout) |
| T-016 | hauling.plan | src/renderer/pages/hauling.vue:37 | title (chip) | `ungatedTitle`: "Jump points on the route that are not stabilised on both sides: freighters without a jump drive need a jump-capable ship with them." | no (hover only) | pending design; the same rule is foot sentence 7 (hauling.plan) |
| T-017 | hauling.plan | src/renderer/pages/hauling.vue:53 | title (column header) | "A tonne of mineral takes two tonnes of a ship's cargo capacity, so a hold carries half the class's cargo in minerals" (Holds) | no (hover only) | pending design; same rule as foot sentence 5 |
| T-018 | hauling.plan | src/renderer/pages/hauling.vue:55 | title (column header) | "The round trip on the positions the save stores, beside the one flown with the bodies moved on to each arrival" (Saved positions) | no (hover only) | pending design (column semantic) |
| T-019 | hauling.routes | src/renderer/pages/hauling.vue:112-117 | v-tooltip | "Can't trace" activator, text `item.route.problem` | no (hover only) | pending design; the reason is otherwise not shown |
| T-020 | hauling.routes | src/renderer/pages/hauling.vue:121 | title (cell) | "{n} days moving, {n} hours loading and unloading, {text} waiting for the jump shock" | yes: expanded row src/renderer/pages/hauling.vue:175 | pending design (redundant with the visible row breakdown) |
| T-021 | information.classes | src/renderer/pages/information.vue:22 | title (icon button, with aria-label) | "Swap From and To" | no (hover only) | short tooltip (control label) |
| T-022 | information.classes | src/renderer/pages/information.vue:106 | title (cell) | `tripTitle`: "{days} flying at {n} km/s, {days} loading and unloading, the slowest stop set by {ship} at a loading strength of {n}" | no (hover only) | pending design (breakdown of a figure) |
| T-023 | information.classes | src/renderer/pages/information.vue:110 | title (caption) | `propagationText` (same text as the caption it sits on) | yes: the caption itself | drop (redundant) |
| T-024 | information.fleets | src/renderer/pages/information.vue:171 | title (cell) | `tripTitle` (as above) | no (hover only) | pending design |
| T-025 | information.fleets | src/renderer/pages/information.vue:174 | title (caption) | `propagationText` (same text as the caption it sits on) | yes: the caption itself | drop (redundant) |
| T-026 | information.fleets | src/renderer/pages/information.vue:189 | title (cell) | `drawTitle`: "Draws on {stops} after {earlier fleets}" / "first" | no (hover only) | pending design (explains the Draw column) |
| T-027 | routes.toolbar (page level) | src/renderer/pages/routes.vue:14-19 | v-tooltip (three buttons) | `option.hint` of the Route order: "The game's auto-route: the fewest transits, then the shorter way." / "The fewest kilometres, as the galactic map's distances measure." / "The least elapsed time for the fleet taken as the first stop: each leg flown and the jump shock waited out after each transit, as that fleet's crew draws it, on the saved positions. A longer way can win when a short flight would leave the fleet waiting. Without a fleet the crew is not known, so the route follows the shortest distance." | no (hover; keyboard focus not verified, Q-08) | pending design: toolbar control (Q-06); the Fastest time fallback is already stated visibly by `timeNotice` |
| T-028 | routes.toolbar (page level) | src/renderer/pages/routes.vue:60 | title (icon button, with aria-label) | "Reverse the stops" | no (hover only) | short tooltip (control label) |
| T-029 | routes.detail | src/renderer/pages/routes.vue:115 | title (icon) | "A stabilised jump point: ships without a jump drive can transit" | no (hover only) | pending design (symbol meaning; no legend exists) |
| T-030 | (page tiles: no panel) | src/renderer/pages/routes.vue:837 | tile `title` config entry (rendered by StatTiles) | `describeResult(jumps)` or `describeRule('route.jumps')` | no (hover only) | pending design (stat tiles: Q-06) |
| T-031 | (page tiles: no panel) | src/renderer/pages/routes.vue:845 | tile `title` config entry (rendered by StatTiles) | `describeResult(km)` or `describeRule('route.distanceKm')` | no (hover only) | pending design (stat tiles: Q-06) |
| T-032 | (page tiles: no panel) | src/renderer/pages/routes.vue:852 | tile `title` config entry (rendered by StatTiles) | `describeResult(time)` or `describeRule('route.travelTime')` | no (hover only) | pending design (stat tiles: Q-06) |
| T-033 | (page tiles: no panel) | src/renderer/pages/routes.vue:858 | tile `title` config entry (rendered by StatTiles) | `describeRule('route.reachableCount')` | no (hover only) | pending design (stat tiles: Q-06) |
| T-034 | routes.map | src/renderer/pages/routes.vue:807 | map node `title` config entry (rendered by SystemMap `hoverTitle`, slice D) | "{system}: {n} jumps, {distance}, {time}" or the row status | no (hover only) | pending design (map hover readout; slice D) |
| T-035 | logistics.fleet-stations | src/renderer/components/fleets/FleetStations.vue:93 | title (verdict chip) | `target.verdict.reason` | no (hover only) | pending design: the reason behind a verdict chip |
| T-036 | logistics.empire-summary | src/renderer/components/logistics/EmpireSummary.vue:15 | title (generated, 8 column headers) | `"{name}. {hint}"` from `SUMMARY_COLUMNS` (src/renderer/utilities/empire-logistics.js:16-25): eight definitions | no (hover only) | pending design: column semantics |
| T-037 | logistics.empire-summary | src/renderer/components/logistics/EmpireSummary.vue:16 | title (generated, 3 service cells) | `service.hint` from `SUMMARY_SERVICES` (src/renderer/utilities/empire-logistics.js:28-32): REF, RES, ORD definitions | no (hover only) | pending design: column semantics |
| T-038 | logistics.empire-summary | src/renderer/components/logistics/EmpireSummary.vue:26 | title (generated, 4 states) | `titleOf`: tonnage above capacity including orbital; production on and below the need; maintenance production off; fuel production off | yes: foot sentences 11-12 | pending design (legend; see foot sentences 11 and 12) |
| T-039 | logistics.tankers | src/renderer/components/logistics/FuelReserves.vue:57 | title (verdict chip) | `entry.source.verdict.reason` | no (hover only) | pending design |
| T-040 | logistics.tankers | src/renderer/components/logistics/FuelReserves.vue:58 | title (chip) | `entry.reason` (also shown in the caption below the chip) | yes: caption (data-fuel-reason) | drop (redundant) |
| T-041 | logistics.msp-supply | src/renderer/components/logistics/MspSupply.vue:44 | title (count) | the "Not counted" texts joined with "; " | yes: expanded row lines (MspSupply.vue:71) | drop (redundant) |
| T-042 | logistics.reserves / hauling.reserves | src/renderer/components/logistics/ResourceReserves.vue:95 | title | `item.minimums.game.why` (game minimum: no minimum applies) | no (hover only) | pending design; the component is shared (SH-07) |
| T-043 | logistics.reserves / hauling.reserves | src/renderer/components/logistics/ResourceReserves.vue:97 | title | `item.minimums.game.why` (game minimum unknown) | no (hover only) | pending design; the component is shared (SH-07) |
| T-044 | logistics.reserves / hauling.reserves | src/renderer/components/logistics/ResourceReserves.vue:101 | title | `item.minimums.class.why` (class minimum: none applies) | no (hover only) | pending design; the component is shared (SH-07) |
| T-045 | logistics.reserves / hauling.reserves | src/renderer/components/logistics/ResourceReserves.vue:102 | title | "{n} more classes with ships record no minimum" | no (hover only) | pending design; the component is shared (SH-07) |
| T-046 | logistics.reserves / hauling.reserves | src/renderer/components/logistics/ResourceReserves.vue:103 | title | `item.minimums.class.why` (class minimum unknown) | no (hover only) | pending design; the component is shared (SH-07) |
| T-047 | logistics.reserves / hauling.reserves | src/renderer/components/logistics/ResourceReserves.vue:160 | title | `entry.source.verdict.reason` (verdict chip) | no (hover only) | pending design; the component is shared (SH-07) |
| T-048 | logistics.reserves / hauling.reserves | src/renderer/components/logistics/ResourceReserves.vue:161 | title | `entry.reason` (also shown as caption below) | yes: caption (data-reserve-reason) | drop (redundant) |
| T-049 | routes.stops | src/renderer/components/routes/StopList.vue:18 | title (icon) | "Drag to reorder" (drag handle icon) | no (hover only) | short tooltip (control label) |
| T-050 | routes.stops | src/renderer/components/routes/StopList.vue:23 | title (icon button, with aria-label) | "Change this stop" (button; its visible content is the stop name) | no (hover only) | short tooltip (control label) |
| T-051 | routes.stops | src/renderer/components/routes/StopList.vue:30 | title (icon button, with aria-label) | "Move up" | no (hover only) | short tooltip (control label) |
| T-052 | routes.stops | src/renderer/components/routes/StopList.vue:31 | title (icon button, with aria-label) | "Move down" | no (hover only) | short tooltip (control label) |
| T-053 | routes.stops | src/renderer/components/routes/StopList.vue:34 | title (icon button, with aria-label) | "Add a stop after this one" | no (hover only) | short tooltip (control label) |
| T-054 | routes.stops | src/renderer/components/routes/StopList.vue:37 | title (icon button, with aria-label) | "Remove" | no (hover only) | short tooltip (control label) |
| T-055 | hauling.routes / information.fleets (shared FleetProfile) | src/renderer/components/page/FleetProfile.vue:27 | title (icon) | "Sets the speed of the fleet" (limiting ship) | no (hover only) | pending design; shared by hauling.routes and information.fleets (SH-02) |
| T-056 | hauling.routes / information.classes / information.fleets (shared HandlingBreakdown) | src/renderer/components/page/HandlingBreakdown.vue:26 | title (generated per officer factor) | `factor.text` of each Logistics factor (commander, governor, sector, naval admin) | no (hover only) | pending design; shared by hauling.routes, information.classes and information.fleets (SH-01) |

Surfaces that are not hover text (hint props and menus), listed for completeness:

| Panel or chrome | Source | What | Visibility |
| --- | --- | --- | --- |
| information.classes (menu; shared by information.orders, information.fleets) | src/renderer/pages/information.vue:363-366 | 4 option hints | visible once the Options menu is open |
| routes.* (menu) | src/renderer/pages/routes.vue:216-218 | 3 option hints | visible once the Options menu is open |
| hauling.plan / information.classes (shared AvoidOptions) | src/renderer/components/page/AvoidOptions.vue:13,17; src/renderer/utilities/safe-routes.js:9-12 | 3 option hints and a caption | visible once the Avoid menu is open |
| logistics.fleet-stations | src/renderer/components/fleets/FleetStations.vue:30,379 | `pickerHint` with `persistent-hint` | visible |
| (page tiles: no panel) | src/renderer/components/page/StatTiles.vue:7 | `tile.title \|\| tile.value` on every tile (16 tiles on the four pages) | hover |

Out of scope for slice C but present on its panels: the provenance mark popovers (slice I), the `SystemMap` zoom buttons and canvas hover (slice D), `aria-label` attributes (the icon buttons carry an accessible name; the native `title` is the only visible copy).

## Strings wrong against the code

`X` = wrong or unsupported, delete or replace; `F` = imprecise or incomplete, reword. Each row names the code path that settles it.

| Id | Code | Where | Sentence | Why, with the code path | Kind |
| --- | --- | --- | --- | --- | --- |
| W-summary-fractions | X | logistics.empire-summary, foot sentence 10 (src/renderer/components/logistics/EmpireSummary.vue:36) | "The Fuel table and the Maintenance table count a part of a refinery or a facility as that part of its output, and the Maintenance table stops at what the minerals in stock allow, so their production can differ from the production here." | Both tables use whole units. `refineryOutput` takes the floored `wholeCapacity` (src/renderer/utilities/minerals.js:275-283); `mspProduction` truncates the weighted unit sum to whole facility units (src/renderer/utilities/logistics.js:33,100-111); the summary also uses whole units (src/renderer/utilities/empire-logistics.js:166-168). The real differences: the Fuel table shows 0 with no Sorium or with production off (`refineryYield`, src/renderer/utilities/logistics.js:75-84); the Maintenance table holds output to the minerals in stock and to population (src/renderer/utilities/msp-supply.js:38); the summary shows the rate regardless. | wrong |
| W-commercial | X | logistics.maintenance, foot sentence 6 | "Commercial ships and craft in military hangars need none." | A supply ship is maintained unless its class is commercial, even when a military hangar carries it; only other ships are excluded by the hangar (src/renderer/utilities/maintenance-pools.js:53-58 `shipFigures`). | wrong |
| W-military-colony | X | information.orders, foot sentence 4 | "Shipping lines skip colonies marked military restricted." | Nothing in the page establishes it. The only code reading the colony flag is the colonist pickup rule (src/renderer/utilities/colonist-floor.js:72: a source of colonists for shipping lines must not be restricted to military use); the system and jump point rule is docs/DATABASE.md:231 and src/renderer/utilities/transport.js:391-421. No evidence covers installation shipments by colony. | unsupported |
| W-truth-between | X | logistics.fuel-balance, caption (src/renderer/pages/logistics.vue:39) sentence 2 | "The truth is usually between them." | Neither code nor rule note says the real burn tends to lie between the two estimates; the page range is the minimum and maximum of the two by construction (src/renderer/pages/logistics.vue:587-592) and `fullPowerBurn` is "an upper bound". | unsupported |
| W-version-harvester | X | logistics.harvesters, foot sentence 8 (versionNote with a stated game version) | "The stored inputs agree with the rules on sample saves, but no fuel gain between two saves has been observed." | The harvester rule notes record the rate as observed over the construction cycles between two played saves (src/renderer/utilities/logistics.js:681,690). Candidate stale text; Q-01 asks whether to narrow or drop it. | stale (root decision) |
| W-refinery | F | logistics.refineries, foot sentence 2 | "Whole refinery capacity makes {{ litres(raceFuelProduction) }} a year, times the colony's production modifiers (governor, sector, workers, species)…" | The figure is the racial rate per whole refinery; the modifier is the colony's overall production modifier, whose terms are governor and sector bonus, species rate, economy, efficiency, radiation, stability and political status (src/renderer/mixins/production-modifiers.js:14). "Workers" is the efficiency term; four terms are not named. | imprecise |
| W-supply-bay | F | logistics.maintenance, foot sentence 3 | "…the supply ships there (the fullest first), then their own." | Omits the cargo shuttle bay condition (src/renderer/utilities/maintenance-pools.js:194 `SETTLED_POINTS.bay`); the open row states it under Rules used. | incomplete |
| W-recipient | F | logistics.tankers, foot sentence 7 | "…a rate under 20,000 LPH serves recipients of 20 HS or less only." | The recipient-size gate is tested only when a recipient is given (src/renderer/utilities/fuel-donors.js:102 `gatesOf`); the donor table has none, so there it is a limit text. On information.fleets the gate is applied. | imprecise |
| W-orbit-horizon | F | hauling.plan (89 sentence 2) and hauling.routes (192 sentence 4) | "Independent asteroids, moons, trojans and eccentric bodies within one orbit of their last update are placed where they will be on each arrival." | Read as written, the one-orbit limit covers all four kinds. Only the eccentric branch applies it (src/renderer/utilities/orbit-propagation.js:220-223); circular bodies, moons and trojans are advanced without it (moons and trojans inherit it through an eccentric parent). The routes.stops sentence words it correctly. | imprecise |
| W-summary-shown | F | logistics.empire-summary, foot sentence 2 | "A colony shows when it has any capacity, tonnage, production, stock or service." | The predicate also tests fuel stock and fuel production, and a colony with an unknown figure stays listed (src/renderer/utilities/empire-logistics.js:183). | incomplete |
| W-summary-order | F | logistics.empire-summary, foot sentence 3 | "The order is from the largest figure of the chosen column down, colonies with equal figures keeping the order the save stores them." | Omits that an unknown figure sorts last (`keyOf`, src/renderer/utilities/empire-logistics.js). | incomplete |
| W-summary-economic | F | logistics.empire-summary, foot sentence 5 | "The Maintenance table's capacity leaves the economic modifier out, so the two differ only where it is not 1." | The Maintenance table also cuts each source to whole tons and groups the sources (src/renderer/utilities/maintenance-pools.js:196 `SETTLED_POINTS.cut`). | imprecise |
| W-summary-red | F | logistics.empire-summary, foot sentence 12 | "Red marks production that is switched off though the colony could make some." | Red also marks fuel production switched off (src/renderer/components/logistics/EmpireSummary.vue:107,122). | incomplete |
| W-starport | F | logistics.empire-summary, foot sentence 14 and the REF, RES, ORD hover text (src/renderer/utilities/empire-logistics.js:29-31) | "…(spaceport, starport or refuelling station)…" and similar | No installation called starport exists in the export: `MassRefuelling` is set only on Spaceport and Refuelling Station, `MassOrdnanceTransfer` on Spaceport and Ordnance Transfer Station, `CargoShuttleValue` on Spaceport and Cargo Shuttle Station (DIM_PlanetaryInstallation). Q-02. | unsupported by the export (Q-02) |
| W-map-shade | F | routes.map, foot sentence 3 | "…systems are shaded by distance from the first stop." | Shading follows the number of jumps under Fewest jumps and kilometres otherwise (src/renderer/pages/routes.vue:791,795). | imprecise |
| W-avoid-third | F | hauling.plan, foot sentence 8 | "…the systems the race knows to be dangerous or alien-held…" | The Avoid menu has a third setting, "Skip "no auto-route" systems" (src/renderer/utilities/safe-routes.js:9-12). | incomplete |

## Proposed topics and anchors

One topic per panel. No page-level topic. Each anchor id appears at exactly one `v-guide-anchor` site, a single string literal, in the page or in a component only that page renders; a shared component keeps no id of its own (frozen rule). `state` marks panels whose copy depends on data and needs a card `state` selector returning literal text.

| Topic and anchor id | Route | Anchor site | Conditional | State-dependent copy and notes |
| --- | --- | --- | --- | --- |
| `logistics.fuel-balance` | /logistics | src/renderer/pages/logistics.vue:24 the panel card | no |  |
| `logistics.burn` | /logistics | src/renderer/pages/logistics.vue:45 the panel card | no |  |
| `logistics.refineries` | /logistics | src/renderer/pages/logistics.vue:61 the panel card | no |  |
| `logistics.tankers` | /logistics | src/renderer/pages/logistics.vue:101 the panel card (the reserve form is inside it) | no | state: version note |
| `logistics.harvesters` | /logistics | src/renderer/pages/logistics.vue:153 the panel card | yes (`harvesterRows.length`): the guide reports it as not on this screen | state: version note |
| `logistics.maintenance` | /logistics | src/renderer/pages/logistics.vue:214 the panel card | no |  |
| `logistics.msp-supply` | /logistics | src/renderer/components/logistics/MspSupply.vue:2 the panel card (component rendered only by /logistics) | no |  |
| `logistics.supply-ships` | /logistics | src/renderer/pages/logistics.vue:284 the panel card | yes (`supplyFleets.length`) |  |
| `logistics.reserves` | /logistics | src/renderer/pages/logistics.vue:299 a page-owned wrapper element around `<resource-reserves kind="supplies">`; the id is not placed in the component | no (view `reserves`) | shared component (SH-07) |
| `logistics.empire-summary` | /logistics | src/renderer/components/logistics/EmpireSummary.vue:2 the panel card (component rendered only by /logistics) | no |  |
| `logistics.fleet-stations` | /logistics | src/renderer/components/fleets/FleetStations.vue:2 the panel card (component rendered only by /logistics) | no |  |
| `hauling.plan` | /hauling | src/renderer/pages/hauling.vue:9 the panel card | no | state: avoid pending, version note |
| `hauling.reserves` | /hauling | src/renderer/pages/hauling.vue:85 a page-owned wrapper around the embedded `<resource-reserves kind="minerals">` | no | shared component (SH-07); pending design: panel or section of hauling.plan |
| `hauling.routes` | /hauling | src/renderer/pages/hauling.vue:94 the panel card | no | state: version note |
| `hauling.coverage` | /hauling | src/renderer/components/hauling/RouteGroups.vue:2 the panel card (rendered only by /hauling) | no |  |
| `hauling.desired` | /hauling | src/renderer/components/hauling/RouteDesires.vue:2 the panel card (rendered only by /hauling) | no |  |
| `hauling.deliveries` | /hauling | src/renderer/pages/hauling.vue:203 the panel card | no |  |
| `hauling.classes` | /hauling | src/renderer/pages/hauling.vue:215 the panel card | no |  |
| `information.classes` | /information | src/renderer/pages/information.vue:85 the panel card | no | state: payout note, version note |
| `information.fleets` | /information | src/renderer/pages/information.vue:143 the panel card | no | state: version note, fill target |
| `information.orders` | /information | src/renderer/pages/information.vue:257 the panel card | no (the card is always present; its foot exists only while shipping lines are on) | state: shipping lines off |
| `routes.stops` | /routes | src/renderer/components/routes/StopList.vue:2 the panel card (rendered only by /routes) | no |  |
| `routes.map` | /routes | src/renderer/pages/routes.vue:74 the panel card (the map component is slice D's) | no |  |
| `routes.detail` | /routes | src/renderer/pages/routes.vue:93 the panel card | yes (`detailRows.length`) | state: start delay, speed basis, wait variants |
| `routes.distances` | /routes | src/renderer/pages/routes.vue:134 the panel card | no |  |

Guide topics live only in each route page's `guideTopics` (array literal or a constant from `src/renderer/utilities/guide/<pageKey>.js`: `logistics.js`, `hauling.js`, `information.js`, `routes.js`).

## Open questions the code could not settle

| Id | Question |
| --- | --- |
| Q-01 | The harvester panel's version text for a game version the save states ("The stored inputs agree with the rules on sample saves, but no fuel gain between two saves has been observed.", src/renderer/pages/logistics.vue:566-568) is contradicted by the harvester rule notes (src/renderer/utilities/logistics.js:681,690: the rate was observed over the construction cycles between two played saves). Narrow, drop, or keep it? The same sentence also sits on logistics.tankers, where tanker figures do not rest on fuel gain. On /hauling and /information the note is a different sentence (src/renderer/utilities/transport.js:181) that is empty when the save states its rules; I assumed it stays visible whenever it is non-empty. |
| Q-02 | "Starport" in the Empire summary service definitions and foot sentence 14: no installation of that name exists in the export, and the code decides the marks from `MassRefuelling`, `MassOrdnanceTransfer` and `CargoShuttleValue`. The evidence note docs/plans/backlog/evidence/AE-304-03.md says the fixture installation table is an owner modification, so the game may use the word. I could not settle it from code or exports. |
| Q-03 | The Empire summary colour and dash legend (foot sentences 11-13) is on screen only as hover text and in the foot. It must stay visible, but no panel-scoped host exists for a legend; pending design. |
| Q-04 | Anchor ownership of the shared reserves component: one page-owned wrapper per page (`logistics.reserves`, `hauling.reserves`) is the plan; whether the embedded ledger on /hauling is a panel of its own or a section of the Hauling plan panel is pending design. |
| Q-05 | The Maintenance locations caption `+{n} supply` is the whole stock of the supply ships (src/renderer/utilities/maintenance-pools.js:70), while the Supply ships panel and its chip "MSP above their minimums" show the stock above the class minimum (src/renderer/pages/logistics.vue:692). Foot sentence 4 explains the first only. Is the double basis intended? |
| Q-06 | Page chrome with no panel: the view toggle on /logistics, the four toolbars (From, To, Fleets, Options, Avoid; Route order, Speed, Speed of a class, Options, Reverse), the 16 stat tiles, the positions caption on /information and /routes, and the page-level alerts (`largeProblem`, `timeNotice`, `problems`, the avoid and officer notes). An Options menu on /information serves three panels; on /routes the toolbar acts on four. Where does their explanation live once panels are composable? Not decided here. |
| Q-07 | The foundation debt shard `src/renderer/utilities/guide/legacy-debt/C.json` is absent at base 94e45b0 (the guide-coverage directory does not exist either). The table below is carried from the S0 sample; the ceilings (30 footer, 2 tooltip, 44 title = 76 occurrences, 25 entries) match my inventory. |
| Q-08 | Keyboard focus on the `v-tooltip` activators (Route order buttons, "Can't trace"): the code attaches Vuetify activator listeners; whether focus opens them was not verified [INFERENCE]. It decides whether any tooltip is reachable without a mouse. |
| Q-09 | `BodyTypeID` 4 and 5 are read as gas giant and super-Jovian by constants in src/renderer/utilities/habitability.js:8; the export holds no body-type lookup, so the harvester deposit rule rests on that code constant alone. |
| Q-10 | Several foot sentences name other pages or tabs ("Route Finder", "Transport", "Maintenance table", "Fuel table", "Civilian tile") or use positions ("below", "above"). Under panel composition a page name may not exist on the host page. I flagged them (SH-16) and did not choose replacement wording. |

## Shared components and ownership

| Component | Rendered by | Debt in this slice | Anchor plan |
| --- | --- | --- | --- |
| src/renderer/components/logistics/ResourceReserves.vue | /logistics (view reserves, own panel), /hauling (embedded) | footer 2, title 7 | no id in the component: page-owned wrappers `logistics.reserves` and `hauling.reserves` (SH-07) |
| src/renderer/components/page/FleetProfile.vue | /hauling, /information (inside expanded rows) | title 1 | owned by slice C debt; no anchor of its own: its explanation belongs to hauling.routes and information.fleets (SH-02) |
| src/renderer/components/page/HandlingBreakdown.vue | /hauling, /information, and inside FleetProfile | title 1 | as above (SH-01) |
| src/renderer/components/page/RoutePositions.vue | /hauling (two panels), /information, /routes (page level) | none | not a slice C debt; operational text stays visible; its host is Q-06 |
| src/renderer/components/page/AvoidOptions.vue | /hauling (Hauling plan header), /information (toolbar) | none | menu hints are visible once opened (SH-08) |
| src/renderer/components/page/ProvenanceMark.vue, StatTiles.vue, LoadState.vue, PageLink.vue, charts | all four | none (slice I) | not touched; tile `title` and chart callback entries are page-side config recorded above |
| src/renderer/components/exploration/SystemMap.vue | /routes (also three other pages) | none (slice D) | page-side foot and node hover config recorded above; component not touched |

## Verification record

Read-only: source reads and greps of the files named above, exports in `.github/exports/` (DIM_PlanetaryInstallation installation flags and `FCT_Population.MilitaryRestrictedColony` column), and `docs/DATABASE.md:231`. No build, lint, test or app run. No claim here was checked by running the application.
