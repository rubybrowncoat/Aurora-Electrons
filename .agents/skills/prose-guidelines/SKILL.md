---
name: prose-guidelines
description: >-
  Write, edit, and systematically review prose across Aurora Electrons, including
  in-app UI copy (section guides, summaries, help popovers, glossary entries,
  tooltips, notices, empty states), player-facing docs (README, release notes),
  and code comments. Use whenever drafting or auditing prose in the repository.
---

# Aurora Electrons Prose Guidelines

Use this skill to write new prose or review existing prose anywhere in Aurora Electrons. It extrapolates the project's natural developer-to-player voice from [release-notes](../release-notes/SKILL.md) into a full standard covering in-app UI copy, player-facing docs, and technical writing.

Read [references/rewrites.md](./references/rewrites.md) for concrete before-and-after examples from real Aurora Electrons panels, and [references/vernacular.md](./references/vernacular.md) for the Aurora domain lexicon, UK spelling rules, and measured-range formatting.

## 1. Choose the right register

Every piece of prose in this repository belongs to one of three surfaces. Match the register to the surface before touching a single word.

| Surface | Examples | Voice & Pronouns | Special Constraints |
|---|---|---|---|
| **In-app UI copy** | `data-summary`, `utilities/guide/*.js`, `PAGE_HELP`, `TERMS` (`glossary.js`), tooltips, hints, `RuleNotice`, empty/error states, captions | **Impersonal and analytical.** No `I`, `me`, `my`, `mine`, `you`, `your`, `we`, `our`. Selected race is unmarked; other races carry a marker (`Alien contacts`, race name). Imperative for instructions (`Select`, `Filter`, `Expand`). | Exact `[[ui:...]]` label refs; no layout words (`above`, `below`) in guides; no release numbers (except About and Unsupported Save); never mention any internal reference source. |
| **Player-facing docs** | `README.md`, GitHub release notes, disclosure notes | **Direct developer-to-player.** Use `you` and `your` where natural (`your Aurora folder`, `when you save`). Conversational but grounded, never salesy. | Release numbers allowed where stating save compatibility or release titles. For release-note structure, gitmoji, and footer, also follow [release-notes](../release-notes/SKILL.md). |
| **Comments & internal docs** | JS/Vue comments, `docs/*.md` | **Plain technical English.** Name `the race` explicitly (`the race's colonies`). | Code comments follow No Width Wrapping (one line per paragraph). Only `AGENTS.md` and git-ignored `docs/` may mention internal reference material; tracked comments never may. |

## 2. Core style principles

These apply across every surface:

- **Write like an Aurora player explaining to another player.** State what a panel shows, what a rule does, or what a button changes in plain words. Do not sell the feature or dramatise the problem.
- **Use normal Aurora vernacular.** Say `your Aurora folder`, `periapsis and apoapsis`, `5-second increments`, `jump points`, `slipways`, `CMCs`, `MSP`, `BP`, `RP`, `NPRs`, `refit`, `retool`, `grav survey`, `geo survey`, `harvesters`. Replace stiff or clinical wording (see [references/vernacular.md](./references/vernacular.md)).
- **Use UK spelling in prose.** Write `colours`, `armour`, `greyscale`, `favourites`, `optimiser`, `stabilisation`, `defence`, `catalogue`, `modelling`, `tonnes` (note: keep `t` for unit abbreviations, and keep exact in-app control names verbatim inside `[[ui:...]]`, such as `[[ui:Colonization Planner]]`).
- **Keep rhythm natural.** Avoid both extremes: choppy 5-word fragments stacked in a row ("A stored multiplier of 1 is neutral. A missing bonus stays marked. The naval comparison substitutes 1.") and 150-word wall-of-text paragraphs packing six exceptions into one block. Connect related clauses smoothly, and split genuinely separate rules into separate sentences or cards.
- **Be honest about figures and limits.** Distinguish confirmed save data from estimates, assumptions, unknown inputs, and unlearnt alien/unsurveyed data. Never imply that missing or unlearnt data equals `0`. Keep caveats that actually govern reading a figure; cut repetitive boilerplate disclaimers that tell the reader nothing new.
- **Give each item the shape it needs.** Do not pad short descriptions to match long ones, and do not force every item into the same length or bullet count.

## 3. Anti-patterns to remove during review

When auditing prose, hunt specifically for these patterns:

1. **Em-dashes (`—`).** Remove every em-dash in prose. Replace with a period, comma, colon, or parentheses, or tighten the sentence. Reserve en-dashes (`–`) strictly for plain-number measured ranges (`5–9 L`, `3–50 years`).
2. **Artificial "rule of three" structures.** Watch for splitting one feature across three micro-headings, padding descriptions with rhythmic three-adjective strings (`fast, clean, and reliable`), or stamping an identical 3-bullet template (`Value / Gameplay / Works best with`) or `Topic: verb, verb, verb` pattern onto every entry.
3. **Dramatic contrast hooks and marketing hype.** Cut lines built around *"turns X into Y"*, *"replaces X anxiety with Y"*, *"not just X, it's Y"*, *"X can be dark while Y stays light"*, and buzzwords like `effortless`, `seamless`, `co-pilot`, `telemetry`, `streamlined`, `empowers`, `delivers`, `visual studio`, `analytical lens`, `game-changer`.
4. **Clinical euphemisms.** Replace bureaucratic or abstract phrasing with plain Aurora terms:
   - `at both orbital extremes` -> `at periapsis and apoapsis`
   - `for that installation` -> `in Aurora` or `for your Aurora folder`
   - `cannot accommodate existing requirements` -> `cannot cover existing post ranks`
   - `command legality` -> `rank and range rules`
   - `vessel` / `craft` -> `ship`
   - `personnel` -> `crew` or `colonists`
5. **Stacked `"of"` chains and stiff passives.** Phrases like *"the verdict of every set of the search and of the saved class"* or *"a row can be opened to see each requirement"* read like translated legal text. Rewrite directly: *"Verdicts for each candidate set and the saved class. Expand a row to inspect individual requirements."*
6. **Layout-coupled and pointer-coupled words in guides.** Sections can be reordered, folded, or hosted on Custom Pages, and players navigate by keyboard too. Avoid `above`, `below`, `to the left`, `at the bottom`, and `click` in section guides and summaries. Name the section or control (`[[ui:Mineral runway]]`) and use device-neutral verbs (`Select`, `Open`, `Expand`, `Switch to`).
7. **Tautological and filler copy.** Cut guide cards that merely repeat a heading (*"Status basis: See how far each figure of the selected set is confirmed."*), empty restatements of obvious behaviour, and redundant *"This does not change the save"* notes on screens that clearly hold no write controls.
8. **Pronoun leaks in UI copy.** Search for `\b(I|me|my|mine|you|your|yours|we|us|our|ours)\b` in in-app files. Also watch the opposite failure: repeating `"the race"` three times in two sentences when `"the …"` is already unambiguous (`the capital`, `the fleet`, `the search`).
9. **Release numbers in UI prose.** Never write `"3.3"` or `"3.x"` in summaries, footers, guides, help, tooltips, or chips. Only the About page and Unsupported Save notice state the supported Aurora line.
10. **Reference-source leaks.** Never mention any internal/reference game source, its existence, its path, or its class/method names in any tracked file. State the game rule directly instead.
11. **Curly quotes or stray typography.** Use straight ASCII apostrophes and quotes in JS/Vue source strings unless matching an intentional UI convention, and keep JS/Vue single-line strings on one line per `.eslintrc.js` (No Width Wrapping).

## 4. Surface-specific rules for in-app prose

### Section summaries (`data-summary`)
- One short sentence stating what the panel shows.
- Impersonal UI voice, no changing figures, no rules or caveats, no release numbers.
- Example: `Compare colony population, growth, and worker projections with body capacity and infrastructure.`

### Section guides (`src/renderer/utilities/guide/*.js`)
- `subtitle`: One concise lead line summarising the section's job.
- `body`: Practical reading and control guidance (1–3 crisp sentences). Mark every visible control or label from that page with `[[ui:Exact Visible Name]]`, keeping sentence punctuation outside the marker. Leave ordinary words, save names, and controls on other pages unmarked unless naming the linked page itself (for example `[[ui:Colonization Planner]]`).
- `detail`: Only the mechanics, caps, edge cases, or assumptions needed to interpret the numbers safely. If a `detail` block grows past ~80 words covering distinct mechanics, tighten it or split into a second focused card.
- Never put code identifiers, table/column names, or layout words (`above`/`below`) in guide copy.

### Page help and glossary (`src/renderer/utilities/glossary.js`)
- `PAGE_HELP[route].overview`: 1–2 direct sentences saying what the page shows and any top-level scope/storage note (for example local-only records or estimates).
- `TERMS`: Clear, plain definition of the Aurora concept and its unit. Never name an internal rule ID or verification status inside a glossary definition (`scripts/check-glossary.js` enforces this).

### Inline notices, tooltips, and empty states
- Keep visible inside a panel only what governs safe reading of its figures: warnings, unknown vs. zero distinctions, caps, estimate/hypothetical labels, and unsupported-state notices.
- Remove legacy instructional footers (`.panel-foot`) once the section has a `<section-guide>`.
- Keep tooltips short enough to read in one glance (a phrase or one short sentence).
- Empty states should state plainly why nothing is listed (`No colony lacks a mineral for its queue.`, `The race knows no systems yet.`) without apologetic or cute filler.

### Measured ranges and numbers
- Plain numbers with one unit: en-dash, unit once at the end (`5–9 L`, `3–50 years`, `5–9 s`).
- Shortened suffixes (`K`, `M`, `B`, `bn`) or negative values: join with ` to ` (`5.3 M to 9.2 M L`, `-20 to 15 °C`) so a dash never sits next to a suffix or minus sign.
- Compound or mixed durations: join with ` to ` (`3 min 20 s to 4 min 10 s`, `5 hours to 6 days`).
- Directional changes: keep `from A to B` (`from 0.2 to 0`).

## 5. Review workflow (auditing existing app prose)

When asked to review prose across one or more pages or modules, work through these steps in order:

1. **Inventory the target surface.** Read the page template (`src/renderer/pages/<page>.vue`), its child components, its guide module (`src/renderer/utilities/guide/<page>.js`), and its `PAGE_HELP` entry in `src/renderer/utilities/glossary.js`. Note the exact visible labels on the page so every `[[ui:...]]` reference stays accurate.
2. **Pass 1: protect meaning and caveats.** Before rewriting anything, mark every factual constraint: caps, unknown-vs-zero warnings, exclusions (paused jobs, civilian ships, unlearnt data), and local-storage notes. Never weaken or drop a real caveat for the sake of brevity.
3. **Pass 2: strip anti-patterns and fix register.** Eliminate em-dashes, clinical euphemisms, hype/contrast hooks, pronoun leaks, layout words (`above`/`below`/`click`), stacked `of`-chains, choppy staccato runs, release numbers, and reference-source leaks. Normalise to UK spelling (preserving exact `[[ui:...]]` labels).
4. **Pass 3: tighten and shape.** Combine choppy sentences, split bloated 120+ word `detail` blocks, cut tautological cards and redundant "does not change the save" lines, and check that `data-summary` is one clean sentence with no caveats.
5. **Pass 4: check mechanical bindings.**
   - Verify every `[[ui:...]]` matches the exact displayed text and capitalisation on the page, and that `aria-label`, CSV headers, and data exports contain no raw `[[ui:...]]` markers.
   - Keep every modified JS/Vue line compliant with No Width Wrapping (no line breaks solely to fit column width).
6. **Verify with repo checks.**
   - Lint touched files: `node_modules/.bin/eslint --ext .js,.vue,.ts -f ./node_modules/eslint-friendly-formatter <files>`
   - Guide and glossary integrity (if guides or `glossary.js` changed): `bun scripts/check-help-coverage.js --no-mutations` and `bun scripts/check-glossary.js --no-mutations`
   - Browser check (if `[[ui:...]]` markers or guide hosts changed): `bun run web:check bun scripts/check-help-browser.js --no-mutations`
   - **Prose and tests:** Per `AGENTS.md`, checks do not test prose wording. If an existing check script fails solely because it asserted an old sentence, delete that brittle prose assertion rather than re-pinning the new wording.
