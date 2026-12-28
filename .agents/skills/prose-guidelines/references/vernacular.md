# Aurora Vernacular, Spelling, and Formatting Reference

Quick lookup for reviewing and writing prose across Aurora Electrons.

## 1. Plain Aurora terms vs. clinical euphemisms

Prefer the normal term Aurora 4X players use in the left column over the stiff or generic wording on the right.

| Prefer (Aurora vernacular) | Avoid (clinical / generic / hype) |
|---|---|
| `your Aurora folder` (player docs) / `the Aurora folder` (UI) | `that installation`, `the target installation directory` |
| `periapsis and apoapsis` | `both orbital extremes`, `orbital extrema` |
| `5-second increments` | `minimal tactical sub-pulses`, `micro-increment locks` |
| `jump points` | `interstellar transit nodes`, `spatial gateways` |
| `slipways` | `vessel construction slots` |
| `refit`, `retool` | `class modernization conversion`, `yard reconfiguration` |
| `CMCs` / `civilian mining complexes` | `private sector extraction facilities` |
| `orbital miners` / `orbital mining platforms` | `spaceborne extraction assets` |
| `harvesters` / `Sorium harvesters` | `gas-giant fuel collection vessels` |
| `MSP` / `maintenance supplies` | `logistical upkeep consumables` |
| `BP`, `RP`, `HS` | spelling out `build points` / `research points` / `hull spaces` repeatedly once clear |
| `NPRs` / `computer-run empires` | `AI-controlled non-player political entities` |
| `ship`, `fleet`, `colony`, `body` | `vessel`, `naval asset`, `settlement entity`, `celestial object` |
| `crew`, `colonists`, `workers` | `personnel`, `human capital`, `workforce units` |
| `grav survey`, `geo survey` | `gravitational reconnaissance`, `geological prospecting sweep` |
| `valid in Aurora` / `rank and range rules` | `command legality`, `hierarchical compliance` |
| `history charts`, `stock rates` | `strategic telemetry`, `analytics dashboard` |

## 2. UK spelling in prose

Match the app UI's UK spelling in all prose (guides, help, tooltips, README, release notes, docs):

| Use (UK) | Avoid (US) |
|---|---|
| `colour`, `colours`, `coloured`, `colouring` | `color`, `colors`, `colored`, `coloring` |
| `armour`, `armoured` | `armor`, `armored` |
| `grey`, `greyscale` | `gray`, `grayscale` |
| `favour`, `favours`, `favourites` | `favor`, `favors`, `favorites` |
| `optimise`, `optimiser`, `optimising` | `optimize`, `optimizer`, `optimizing` |
| `stabilise`, `stabilisation`, `stabilised` | `stabilize`, `stabilization`, `stabilized` |
| `defence`, `point defence` | `defense`, `point defense` |
| `customise`, `customisation` | `customize`, `customization` |
| `summarise`, `summarises` | `summarize`, `summarizes` |
| `normalise`, `prioritise`, `organise`, `minimise` | `normalize`, `prioritize`, `organize`, `minimize` |
| `catalogue`, `modelling`, `modelled`, `labelled`, `cancelled` | `catalog`, `modeling`, `modeled`, `labeled`, `canceled` |
| `centre`, `centred`, `kilometres`, `litres`, `tonnes` | `center`, `centered`, `kilometers`, `liters` *(Note: keep `tons` where matching Aurora's own displacement unit `tons` / `t`, and keep exact UI labels inside `[[ui:...]]`)* |

**Exception for `[[ui:...]]` label references:** Always match the exact visible text of the control or page title, even when a legacy title uses US spelling (for example `[[ui:Colonization Planner]]`). Do not silently "fix" spelling inside `[[ui:...]]` unless you are also renaming the actual UI label.

## 3. Punctuation and measured ranges

- **Em-dash (`—`):** Do not use in prose. Use a period, comma, colon, or parentheses instead.
- **En-dash (`–`):** Use only between plain numbers in a measured range, with the unit once after the second number:
  - Plain numbers: `5–9 L`, `3–50 years`, `5–9 s`, `25–250 years`
  - With a suffix (`K`, `M`, `B`, `bn`) or negative value: use ` to ` (`5.3 M to 9.2 M L`, `-20 to 15 °C`, `0.5 to 1.5`)
  - Compound or mixed units: use ` to ` (`3 min 20 s to 4 min 10 s`, `5 hours to 6 days`)
  - Directional change: `from 0.2 to 0`
- **Ellipsis (`…`) and UI labels:** Match the control's visible punctuation inside `[[ui:...]]`, and keep sentence punctuation outside (`Open [[ui:Options]].`, not `Open [[ui:Options.]]`).

## 4. Quick grep patterns for prose audits

Useful starting searches when reviewing a directory of UI copy (`src/renderer/utilities/guide/`, `src/renderer/pages/`, `src/renderer/components/`):

- Em-dashes: `rg "—"`
- First/second-person pronouns in UI copy: `rg -i "\b(i|me|my|mine|you|your|yours|we|us|our|ours)\b" src/renderer/utilities/guide src/renderer/utilities/glossary.js`
- Layout/pointer words in section guides: `rg -i "\b(above|below|underneath|to the left|to the right|click)\b" src/renderer/utilities/guide`
- Release numbers in UI copy: `rg "\b3\.[0-9]" src/renderer/utilities/guide src/renderer/utilities/glossary.js`
- Common US spellings in prose: `rg -i "\b(color|colors|colored|armor|gray|grayscale|favorite|optimize|optimizer|stabilize|stabilization|defense|summarize|customize|catalog|modeled|canceled)\b" src/renderer/utilities/guide src/renderer/utilities/glossary.js README.md`
- Marketing buzzwords: `rg -i "\b(effortless|seamless|co-pilot|telemetry|streamlined|empowers|game-changer)\b" src/renderer/utilities/guide src/renderer/utilities/glossary.js README.md`
