# Prose Rewrite Examples (Aurora Electrons)

Real-world before-and-after examples showing how to apply the prose guidelines across Aurora Electrons' surfaces.

## 1. Staccato choppy fragments -> natural flow

**Before (in-app guide, `commanders.js`):**
> These are planning preferences, not promotion rules. A stored multiplier of 1 is neutral. A missing bonus stays marked. The naval comparison substitutes 1 and the ground comparisons substitute 0.

**After:**
> These weights reflect planning preferences rather than promotion rules. A stored multiplier of 1 is neutral, and missing bonuses stay marked (counted as 1 in naval profiles and 0 in ground profiles).

*Why:* Connects four 6-word fragments into two readable sentences without losing a single rule.

---

## 2. Stacked `"of"` chains and stiff passives -> direct phrasing

**Before (in-app guide, `propulsion.js`):**
> The table gives the verdict of every set of the search and of the saved class: [[ui:Meets]], [[ui:Open]], [[ui:Fails]] or [[ui:No requirement]]. A row can be opened to see each requirement.

**After:**
> Lists a verdict ([[ui:Meets]], [[ui:Open]], [[ui:Fails]], or [[ui:No requirement]]) for each candidate set and the saved class. Expand a row to inspect every requirement.

*Why:* Drops the triple `"of"` chain and passive `"can be opened"`, using the direct imperative verb `Expand`.

---

## 3. Clinical euphemisms -> plain Aurora terms

**Before (in-app guide, `commanders.js`):**
> Fixed post shortages show targets that cannot accommodate existing requirements. No warning does not guarantee a legal assignment.

**After:**
> Fixed post shortages flag rank targets too small to cover existing post requirements. Clearing every warning still does not guarantee every assignment is valid in Aurora.

**Before (in-app guide / docs):**
> Evaluates colony cost at both orbital extremes for that installation.

**After:**
> Checks colony cost at periapsis and apoapsis in your Aurora folder.

*Why:* Replaces bureaucratic phrasing (`accommodate existing requirements`, `orbital extremes`, `for that installation`) with plain Aurora terms.

---

## 4. Layout words and pointer words -> device-neutral, layout-safe guides

**Before (in-app guide, `minerals.js` & `finances.js`):**
> Filter the deposit, map and colony panels below. Click a mineral row to focus on it, or click again to return to all minerals.

**After:**
> Filter the map, deposit, and colony panels on this page. Select a mineral row to focus on it, and select it again to return to all minerals.

*Why:* Custom Pages and the Sections drawer let players reorder or host panels separately, so `above` and `below` go stale, and `Select` covers both mouse and keyboard navigation.

---

## 5. Bloated wall-of-text `detail` block -> structured, scannable prose

**Before (in-app guide, `commanders.js`, 160 words in one block):**
> Terraformers and mining ships use the captain's full bonus. A survey ship with a Science Department uses its science officer, whose rank is one below the rank the class requires and never below the lowest rank. Other survey ships use the captain's bonus, which counts half on a class over 20 hull spaces, as the post label says. On a [[ui:Senior CO]] ship the captain's rank is one higher; where the class already requires the highest rank, or the save does not store the setting, the ship is listed under [[ui:Cannot be rated, so left out of the table]]. A class declared Light Naval, or an armed class of 20 hull spaces or fewer that is not declared otherwise, is listed under [[ui:Light naval ships]] and ranked by Light Tactical. A declared Light Naval class over 20 hull spaces uses half of Tactical in combat, so its rows show both bonuses. A class declared with another function keeps the post its modules give it. A ship whose class has no stored main function, or one the game does not name, stays under [[ui:Cannot be rated, so left out of the table]] unless its size or its lack of officers rules out Light Naval.

**After (split cleanly into two focused cards: `Specialist ships` and `Light naval ships`):**
- *Specialist ships `detail`:*
  > Terraformers and orbital miners use the captain's full bonus. Survey ships with a Science Department use their science officer (one rank below the class requirement, down to the lowest rank); other survey ships use the captain's bonus, halved above 20 HS. [[ui:Senior CO]] raises the required captain rank by one; ships already at the top rank, or missing the setting, move to [[ui:Cannot be rated, so left out of the table]].
- *Light naval ships `detail`:*
  > Includes classes marked Light Naval and armed classes of 20 HS or smaller without another main function, ranked by Light Tactical (declared Light Naval hulls over 20 HS use half of Tactical in combat, so both bonuses appear). Classes with no stored or recognised main function move to [[ui:Cannot be rated, so left out of the table]] unless their size or lack of officers rules out Light Naval.

*Why:* Keeps every single game rule intact while cutting repetition and letting a player read only the tab they care about.

---

## 6. Dramatic contrast hooks, em-dashes, and hype -> plain player-facing docs

**Before (README / player docs):**
> **Mineral Outlook** turns static survey dumps into multi-decade stockpile curves—replacing late-game mineral anxiety with effortless, proactive mining telemetry.

**After (README / player docs):**
> **Mineral Outlook** projects each mineral's stockpile and mining output over a 25–250 year horizon so you can spot a Sorium or Gallicite crunch years before stocks run dry.

*Why:* Drops the em-dash, contrast hook (`turns X into Y`), buzzwords (`effortless`, `proactive`, `telemetry`), and melodrama (`mineral anxiety`), and states what the screen actually helps you do.

---

## 7. Artificial rule-of-three templates -> natural item shapes

**Before (README):**
> - **Value it provides:** Stores local campaign notes...
> - **Gameplay it enables:** Eliminates the "what was I doing last week?" friction...
> - **Works best with:** Galaxy Map and Empire History.

**After (README):**
> Stores local campaign notes and body tags per race and branch without modifying the save: **Economic changes since baseline** summarises net shifts since a chosen save, **Project notes** attaches a plan, status, and next action to any body, colony, fleet, or tech, and **Body tags** sync directly with the **Galaxy Map**. Useful when returning to a campaign after a break.

*Why:* A small utility gets one crisp paragraph instead of being stretched across three boilerplate bullets.

---

## 8. Tautological guide cards -> cut or make concrete

**Before (in-app guide):**
> **Status basis:** See how far each figure of the selected set is confirmed.

**After:**
> Remove the card if provenance marks are already self-explanatory on that table, or state only what is specific to the page: *CSV exports carry each figure's status (confirmed, estimated, assumed, or unavailable) in a companion column.*

---

## 9. Pronoun leak in UI copy -> impersonal UI voice

**Before (in-app tooltip or notice):**
> Pick your target colony so we can check if you have enough minerals in stock.

**After:**
> Select a target colony to compare queued mineral demand against local stock.

*Why:* Removes `your`, `we`, and `you`, switches to imperative + impersonal UI voice, and uses plain Aurora terms.
