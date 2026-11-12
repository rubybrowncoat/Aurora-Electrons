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

## Legacy bottom usage panels (.panel-foot) — 46 files
src\renderer\components\colonies\ColonistFloor.vue
src\renderer\components\finances\ShippingRunway.vue
src\renderer\components\fleets\FleetStations.vue
src\renderer\components\hauling\RouteDesires.vue
src\renderer\components\hauling\RouteGroups.vue
src\renderer\components\log\ArchivePanel.vue
src\renderer\components\log\DiagnosticPanel.vue
src\renderer\components\log\PinnedPanel.vue
src\renderer\components\logistics\EmpireSummary.vue
src\renderer\components\logistics\MspSupply.vue
src\renderer\components\logistics\ResourceReserves.vue
src\renderer\components\minerals\DeficitSites.vue
src\renderer\components\minerals\MineralSupply.vue
src\renderer\components\missiles\MissileHitScenarios.vue
src\renderer\components\navigation\SavePanel.vue
src\renderer\components\page\CapabilityState.vue
src\renderer\components\planner\ColonyWorksheet.vue
src\renderer\components\planner\MissionBriefPanel.vue
src\renderer\components\production\ComponentCalculator.vue
src\renderer\components\production\ProcurementManifest.vue
src\renderer\components\research\PathView.vue
src\renderer\components\routes\StopList.vue
src\renderer\components\shipyards\PlatformPaths.vue
src\renderer\pages\about.vue
src\renderer\pages\colony-outlook.vue
src\renderer\pages\commanders.vue
src\renderer\pages\designed-tech.vue
src\renderer\pages\finances.vue
src\renderer\pages\hauling.vue
src\renderer\pages\information.vue
src\renderer\pages\intelligence.vue
src\renderer\pages\lagrange.vue
src\renderer\pages\log.vue
src\renderer\pages\logistics.vue
src\renderer\pages\map.vue
src\renderer\pages\mineral-outlook.vue
src\renderer\pages\minerals.vue
src\renderer\pages\missile-designer.vue
src\renderer\pages\production.vue
src\renderer\pages\propulsion.vue
src\renderer\pages\routes.vue
src\renderer\pages\sensors.vue
src\renderer\pages\settings.vue
src\renderer\pages\shipyards.vue
src\renderer\pages\survey-progress.vue
src\renderer\styles\page-chrome.scss

## Vuetify tooltip files — 14
src\renderer\components\help\HelpTooltip.vue
src\renderer\components\minerals\DeficitSites.vue
src\renderer\components\missiles\MissileCompareTable.vue
src\renderer\components\missiles\MissileHitScenarios.vue
src\renderer\components\navigation\HistoryButtons.vue
src\renderer\components\planner\BodyDetail.vue
src\renderer\pages\designed-tech.vue
src\renderer\pages\habitability.vue
src\renderer\pages\hauling.vue
src\renderer\pages\intelligence.vue
src\renderer\pages\mineral-outlook.vue
src\renderer\pages\minerals.vue
src\renderer\pages\production.vue
src\renderer\pages\routes.vue
src\renderer\styles\appearance.scss
src\renderer\styles\page-chrome.scss

## Native title attributes — 53 files
src\renderer\components\exploration\SystemMap.vue
src\renderer\components\fleets\FleetStations.vue
src\renderer\components\history\StockRates.vue
src\renderer\components\log\LogPresets.vue
src\renderer\components\logistics\EmpireSummary.vue
src\renderer\components\logistics\FuelReserves.vue
src\renderer\components\logistics\MspSupply.vue
src\renderer\components\logistics\ResourceReserves.vue
src\renderer\components\map\RecoveryLedger.vue
src\renderer\components\missiles\MissileHitScenarios.vue
src\renderer\components\navigation\PageTrail.vue
src\renderer\components\navigation\SavePanel.vue
src\renderer\components\navigation\SaveStatus.vue
src\renderer\components\navigation\SectionFlyout.vue
src\renderer\components\notebook\WorldTags.vue
src\renderer\components\page\FleetProfile.vue
src\renderer\components\page\HandlingBreakdown.vue
src\renderer\components\page\HelpPanel.vue
src\renderer\components\page\PageLink.vue
src\renderer\components\page\ProvenanceMark.vue
src\renderer\components\page\StatTiles.vue
src\renderer\components\planner\BodyDetail.vue
src\renderer\components\planner\ColonyWorksheet.vue
src\renderer\components\planner\MissionBriefPanel.vue
src\renderer\components\production\ComponentCalculator.vue
src\renderer\components\production\ProcurementManifest.vue
src\renderer\components\research\FieldsView.vue
src\renderer\components\research\LinesView.vue
src\renderer\components\routes\StopList.vue
src\renderer\components\sensors\SensorTechLevels.vue
src\renderer\layouts\default.vue
src\renderer\pages\colony-outlook.vue
src\renderer\pages\commanders.vue
src\renderer\pages\designed-tech.vue
src\renderer\pages\finances.vue
src\renderer\pages\habitability.vue
src\renderer\pages\hauling.vue
src\renderer\pages\history.vue
src\renderer\pages\information.vue
src\renderer\pages\intelligence.vue
src\renderer\pages\lagrange.vue
src\renderer\pages\log.vue
src\renderer\pages\logistics.vue
src\renderer\pages\map.vue
src\renderer\pages\mineral-outlook.vue
src\renderer\pages\minerals.vue
src\renderer\pages\notebook.vue
src\renderer\pages\production.vue
src\renderer\pages\propulsion.vue
src\renderer\pages\routes.vue
src\renderer\pages\sensors.vue
src\renderer\pages\shipyards.vue
src\renderer\pages\warnings.vue

## Foundation revision (F0, audited against the previous draft)
The first draft of these files came from a misbehaving orchestrator. Root re-checked each one against the council contract (rev #2046) and replaced what did not hold:
- `directives/guide-anchor.js`: `v-guide-anchor="'<panel.id>'"` binds the element it is used on; the owner comes from the guide-context component up the chain (`mixins/guide-topics`), so a departing page cannot clear a replacement's registration. GuideAnchor.vue now delegates to it instead of wrapping targets in a span (a span inside a table or flex row breaks layout).
- `components/help/HelpTooltip.vue`: the consumer's own control stays the trigger (`#activator` forwards `{ on, attrs }`), so no wrapper element and no tooltip bound to the wrong node; `disabled` is actually bound; shared look at `.ae-help-tooltip`; `open-delay` 300 to stop dense-table spam.
- `components/help/HelpPopover.vue`: structured help on `v-menu`, registers on the help-surface stack while open, returns focus, and `guideTopic` takes a stable topic id.
- `utilities/help-surfaces.js`: one stack for Escape ordering — a surface only acts when topmost, so one press closes one layer.
- `components/guide/GuideDock.vue`: numbered markers over the anchored areas of the active topic (rAF-coalesced on scroll/resize), honest "Not on this screen" for an absent target instead of a silent no-op, Locate scrolls and outlines only, minimize/restore, Full reference view sharing the same topic data, `--guide-space` measured from the dock itself, `--ae-on-fill` for filled text (was hardcoded `#fff`), no global route-wipe of topics.
- `store/guide.js`: stable string topic ids with index only for the pager, route-keyed topic memory, owner-scoped register/unregister, `markRaw` DOM refs, `openTopic({topicId})` for Explain entry points.
- `plugins/truncated-text.js`: a truncation popup dismiss no longer swallows Escape before the guide; ordering moved to the surface stack.
- `layouts/default.vue`: the Guide control is a labelled button with `aria-pressed` (no native `title`), and it is the focus return target when the guide closes.
- Pilots wired: minerals (8 anchors, 2 topics), finances (1 topic), settings (1 topic). Wiring only: their footers, tooltips and titles still need their slice's disposition pass.
- `scripts/check-cmc-summary.js`: the panel is now found by the sentence it carries rather than by the exact attribute order of its start tag, so a `v-guide-anchor` before or after `class`/`data-summary` reads the same panel; a new check asserts the summary panel registers the anchor its topic points at.

## Verification of F0
- `bun run lint`: 0 errors (4 pre-existing named-export warnings elsewhere in the tree).
- `bun run check:quick`: 133 of 134 scripts ok; the single failure was `check-cmc-summary.js`, caused by this diff, fixed above and re-run to 62 of 62 checks with its mutants still discriminating.
- `bun scripts/affected-checks.js --mode deep --base f7f805d`: `ready-for-runs`, `blockers: []`, coverage 156 of 156.
- `bun run web:smoke`: 28 of 28 routes, no guide console errors.

## Foundation revision (this commit)
- `v-guide-anchor` directive (`src/renderer/directives/guide-anchor.js`): anchors bind the real element; owner from the guide-topics mixin up the component chain.
- `HelpTooltip.vue`: the consumer's own control stays the trigger (`#activator` gets `{ on, attrs }`); short text via `text` or default slot; content-class `ae-help-tooltip`; `open-delay` 300 to stop dense-table spam.
- `HelpPopover.vue`: v-menu-based structured help, registers as a help surface; `guideTopic` takes a stable topic id.
- `GuideDock.vue`: numbered marker layer over the anchored areas of the active topic (re-measured on scroll/resize via one rAF), minimize + restore chip, full-reference view sharing the same topic data, `Locate` scrolls (no selection change) and shows "Not on this screen" for an absent target, Escape only when the dock is topmost, `--guide-space` reservation measured from the dock itself.
- `store/guide.js`: stable topic ids, owner-scoped registration and cleanup, route-keyed topic memory, `markRaw` anchor DOM refs.
- `plugins/truncated-text.js`: an Escape that dismisses a truncation popup consumes the key, so the guide no longer closes with it.
- `default.vue`: labeled Guide toggle with `aria-pressed`; toggle button is the focus return target on close.
- Pilot pages wired: minerals (8 anchors, 2 topics), finances, settings.
