# Aurora Electrons

[![repowise: docs · map · ask](https://api.repowise.dev/badge/wiki/rubybrowncoat/aurora-electrons.svg?label=docs)](https://api.repowise.dev/repo/rubybrowncoat/aurora-electrons?src=badge_docs)

**Aurora Electrons** is an open-source, read-only companion app for **Aurora 4X (C#)**. It reads your `AuroraDB.db` save file directly, reloads whenever you save in Aurora, and puts empire-wide overviews, forecasts, star maps, and design calculators in one window without touching your database.

![Aurora Electrons overview: Custom Command Desk, arranged Galaxy Map, and Colonization Planner](media/readme/00-hero-overview.png)

## Contents

- [Feature networks](#feature-networks)
- [Core everyday tools](#core-everyday-tools): [Production Recap](#production-recap) · [Mineral Breakdown & Mineral Outlook](#mineral-breakdown--mineral-outlook) · [Hauling Planner](#hauling-planner) · [Transport Capacity](#transport-capacity) · [Colonization Planner](#colonization-planner) · [Warnings](#warnings) · [Colony Outlook](#colony-outlook) · [Fuel & Maintenance](#fuel--maintenance) · [Finances](#finances) · [Propulsion Planner](#propulsion-planner) · [Class Planner](#class-planner) · [Deployment Planner](#deployment-planner) · [Weapon Readiness](#weapon-readiness) · [Lagrange Points](#lagrange-points)
- [In-game ergonomics upgrades](#in-game-ergonomics-upgrades): [Galaxy Map](#galaxy-map) · [Shipyard Planner](#shipyard-planner) · [Commanders](#commanders) · [Tech Tree](#tech-tree) · [Survey Progress](#survey-progress) · [Route Finder & Distances](#route-finder--distances) · [Sensor Planner](#sensor-planner) · [Missile Designer](#missile-designer) · [Armour Sandbox](#armour-sandbox) · [Game Log](#game-log)
- [Campaign tracking and customisation](#campaign-tracking-and-customisation): [Empire History](#empire-history) · [Intelligence](#intelligence) · [Designed Tech](#designed-tech) · [Custom Pages & Section Curation](#custom-pages--section-curation) · [Theme Manager](#theme-manager) · [Project Notebook](#project-notebook)
- [App-wide tools and safety](#app-wide-tools-and-safety)
- [Supported Aurora versions and installation](#supported-aurora-versions-and-installation)
- [Feedback, ideas, and discussions](#feedback-ideas-and-discussions)
- [Build setup and development](#build-setup-and-development)

Features are ordered roughly by how often players open them in an active campaign, starting with the daily empire screens and moving down to long-horizon planners and niche tools.

---

## Feature networks

Most pages link directly into each other so clicking a colony, system, fleet, class, or warning opens the next screen already filtered. A few groups work particularly well together:

- **Minerals and freight:** **Mineral Outlook** flags an upcoming deficit and ranks replacement sites, **Hauling Planner** matches surplus stockpiles to colony shortages and checks repeating freighter loops, **Transport Capacity** checks civilian work orders and class throughput, and **Route Finder & Distances** checks multi-jump paths and fleet fuel.
- **Expansion and colonies:** **Survey Progress** tracks grav, geo, ground, and xenoarchaeology work, **Colonization Planner** ranks worlds by colony cost and terraforming time, **Colony Outlook** projects worker shortfalls and spare colonists, and **Production Recap** watches the build queues.
- **Ship design and refits:** **Tech Tree** plans shared prerequisites and lab handovers, **Missile Designer** sizes ordnance and hands target stats straight into **Sensor Planner**, **Propulsion Planner** sizes engines, tanks, and jump drives, **Class Planner** works out the finished hull, **Deployment Planner** tells you whether it lasts the mission, **Shipyard Planner** checks cross-class refits and which yard can start first, and **Production Recap (Procurement manifest)** tallies component shortfalls before you lay keels.
- **Turn-start triage:** **Warnings** catches idle capacity, wasted mines, unstaffed posts, and low-MSP ships; **Weapon Readiness** shows which weapons of a fleet can't fire and why; **Game Log** isolates combat and 5-second increment causes; **Galaxy Map** keeps jump topology, recovery sites, and body tags readable; and **Custom Pages** lets you pin only the panels and stat tiles you want on one screen.

---

## Core everyday tools

### Production Recap

![Production Recap showing active work in progress, free capacity tiles, completions timeline, and idle capacity by colony](media/readme/01-production-recap.png)

Shows every active construction, ordnance, light naval, shipyard, research, ground-training, and terraforming job across all colonies on one searchable screen (**Work in progress**), with mineral-shortage flags, development-project and component-credit details, and estimated finish dates. **Idle capacity by colony** lists unused BP, RP, and slipways, **Completions** groups upcoming finish waves by month, quarter, or year, and **Assumed arrivals** lets you enter expected mineral or fuel deliveries to check whether a stalled queue clears.

Also includes **Component calculator** to estimate what share of construction capacity a ship class's components need by a deadline, and **Procurement manifest** to tally local stock, remote stock, shipyard claims, and required transfers for a batch of hulls (with CSV and plain-text export). Once you pass 15 or 20 colonies, this replaces stepping through every colony's Industry, Research, Training, Shipyards, and SY Tasks tabs in Aurora's Economics window each turn. Pairs closely with **Warnings** (which flags idle pools and mineral-short projects), **Colony Outlook**, **Shipyard Planner**, and **Hauling Planner**.

---

### Mineral Breakdown & Mineral Outlook

![Mineral Outlook stockpile and mining charts linked down to Mineral Breakdown by-mineral table and system deposit map](media/readme/02-minerals-and-outlook.png)

**Mineral Breakdown** gathers what Aurora spreads across the Economics window's `Empire Mining`, `Mineral Data`, `CMC Potential`, and per-colony `Mining` tabs: empire-wide deposit totals (**By mineral**), a system deposit map (**Deposits by system**), searchable **Bodies with deposits** (with multi-mineral **Also require** filtering), colony stockpiles against reserves and queues (**Minerals in the colonies**), and three civilian mining panels (**Civilian mining candidates**, **Civilian mining by system**, and **Civilian mining policy** to spot colonies set to tax instead of buy).

**Mineral Outlook** projects each mineral's stockpile and mining output over a 25–250 year horizon (**Outlook of the chosen mineral** and **Mineral runway**), lists active **Deposits being mined** with depletion dates, lets you toggle individual **Mineral uses** out of the runway, traces **Extraction, export and delivered supply**, ranks **Sites for a deficit mineral** by how soon a first load can reach a colony, and compares ground mines against an orbital mining platform in **Mining investment** through first delivery and payback. Together they let you spot a Sorium or Gallicite crunch years before stocks run dry instead of tracking depletion in spreadsheets. Feeds directly into **Hauling Planner**, **Fuel & Maintenance** (for refinery Sorium runways), and **Colonization Planner**.

---

### Hauling Planner

![Hauling Planner matching colony mineral shortfalls with nearest surplus colonies and auditing repeating freighter routes](media/readme/03-hauling-planner.png)

**Hauling plan** finds every colony short of minerals for its queue (or reserves, when **Fill reserves** is switched on), pairs it with the nearest colony holding spare stock, picks the fastest freighter class for the run, avoids hazard systems if configured, and compares round trips on saved positions against orbital movement alongside a day-by-day reserve ledger.

**Repeating routes**, **Route coverage**, and **Deliveries by destination** inspect fleets already running cycle orders so you can check cycle time, annual tonnage, and fuel burn per route instead of walking each fleet's orders in Aurora's Fleet window. **Freighter classes** compares cargo, speed, yearly distance, and full-power fuel burn, **Standing-order fleets** lists fleets on standing orders (with Civilian Contract fuel and payment notes plus a priority trace of conditional orders), and **Desired routes** keeps a local list of routes you want set up compared against active ones. Works alongside **Mineral Outlook**, **Transport Capacity**, and **Route Finder & Distances**.

---

### Transport Capacity

![Transport Capacity timing freighters and colony ships between Earth and Luna with annual civilian freight and fleet breakdowns](media/readme/04-transport-capacity.png)

Times freighters and colony ships between any two colonies or systems, both per class (**Fleets on this run**, including estimated civilian shipping-line payouts) and as whole fleets moving at their slowest ship (**Fleets sailing together**, with jump waits and colony/tanker refuelling). **Cargo manifest** sizes cargo holds for mineral and installation loads, and **Tug and barge comparison** checks a tug-and-barge pair against a conventional freighter on the same run.

**Civilian work orders** pulls every colony's installation supply, demand, net balance, and in-transit civilian shipments into one table, replacing stepping through each colony's Civilian tab in Aurora's Economics window to find surplus supply, unfilled demand, or forgotten open orders. Connects naturally to **Hauling Planner**, **Colony Outlook** (for exportable colonist numbers), and **Finances** (for civilian shipping payouts).

---

### Colonization Planner

![Colonization Planner ranking candidate worlds with expanded terraforming blueprint, stage limits, and mineral deposits](media/readme/05-colonization-planner.png)

Ranks every surveyed planet, moon, asteroid, and comet across known space for any species by population capacity, mineral deposits, colony cost, terraforming work, and transit time (**Colonization candidates**). Expanding a row shows the full terraforming blueprint: target gas pressures, **Best** vs. **Fastest** plan choice where they differ, what limits colony cost at each stage (accounting for periapsis and apoapsis, seasonal dampening, and tidal locking), water and ice milestones, terraformers needed for 5–50 year targets, and surveyed deposits. Pin candidates into **Colony comparison** to sort colony cost, population limit, and minerals side by side.

Replaces toggling Aurora's System View between `All System View` and individual systems and manually checking perihelion/aphelion colony costs and `Environment` tab gas limits. Most useful for spotting worlds that reach 0 colony cost with modest gas work and avoiding long terraforming projects blocked by eccentric orbits. Works with **Survey Progress**, **Colony Outlook**, **Galaxy Map**, and **Lagrange Points**.

---

### Warnings

![Warnings dashboard displaying severity counts and expandable empire-wide hygiene checks](media/readme/06-warnings.png)

Runs checks across seven groups (**Colonies**, **Industry**, **Fleets**, **Ships**, **Administration**, **Research**, and **Contacts and space**) and sorts findings into *Needs action*, *Attention*, and *Info*. It catches mid- and late-game oversights Aurora does not flag on its own across the Economics, Fleet, Commanders, and Class Design windows: wasted mines and terraformers, mining colonies with no mass-driver export, idle factories, labs, and slipways, projects short of minerals, shipyards tooled to obsolete classes, idle fleets, ships holding cargo with no orders, blind survey orders, vacant governors and naval admin commands, low-MSP, over-deployed, or maintenance-exempt ships stuck in overhaul, and pooled hangar/bay-fit roster mismatches.

Each row links straight to the page where you can inspect it. Local **Mute** and **Snooze** options (until a game date, until cleared, or until materially changed) hide intentional setups so the list stays focused.

---

### Colony Outlook

![Colony Outlook projecting 10-year population growth, worker shortfalls, and exportable colonist floors](media/readme/07-colony-outlook.png)

Projects population growth, crowding against body capacity, infrastructure support (including periapsis and apoapsis colony costs), and worker shortfalls over 5–50 years (**Colonies**, with expandable growth charts and queued installation/shipyard worker demand). **Colonist floor** calculates how many millions of colonists each colony can safely export without understaffing industry and compares Aurora's two emigration-pressure calculations, **Mine bootstrap** compares importing mines, building them locally, and deploying ground engineers at a new mining colony, and **Ark population** tracks colonists and empty standard berths aboard Ark ships.

Replaces checking only today's snapshot on Aurora's `Economics` `Summary` and `Infrastructure` tabs, letting you spot worker crunches and infrastructure caps years early and drain mature core worlds down to a safe staffing floor during colonisation pushes. Connects directly to **Colonization Planner**, **Transport Capacity**, and **Production Recap**.

---

### Fuel & Maintenance

![Fuel and Maintenance combining empire fuel balance, burn by class, and colony maintenance locations](media/readme/08-fuel-and-maintenance.png)

Tracks fuel, MSP and ordnance across seven views:

- **Fuel:** **Fuel balance per year**, **Burn by class** (lifetime average and moving full-power burn), **Colony fuel and refineries** (with Sorium runways), **Tankers and fuel service**, **Sorium harvesters** (tank fill times and gas-giant depletion), and **Harvester fleet sizing**.
- **Maintenance supplies:** **Maintenance locations** (tonnage capacity, MSP stock, production, upkeep, runway, ordinary upkeep vs. overhaul clocks, and **Forward repair sites** for damaged ships), **Maintenance supplies with incoming minerals**, **Supply ships** (transferable surplus above class minimums), and **Frontier base checklist** (service-by-service check for a prospective forward base and ship roster).
- **Ordnance:** Compare class and ship loadouts with the rounds aboard. Pick a colony or collier to see how much it could supply, including lower-priority missiles or buoys in the same series.
- **Reserves**, **Empire summary**, **Fleet stations and supply bases** (local station notes against actual fleet positions), and **Replenishment sources** (ranks reachable fuel and MSP sources for any chosen fleet).

Pulls together what is otherwise split across Aurora's `Economics` `Empire Logistics` tab, colony supply panels, and individual fleet views, helping you size harvester groups, verify forward maintenance bases before deploying combat fleets, and catch Sorium or MSP shortfalls early. Works with **Mineral Outlook**, **Route Finder & Distances**, and **Warnings**.

---

### Finances

![Finances showing per-cycle income and spending stacked bars, annual source breakdown, and reconstructed treasury curve](media/readme/09-finances.png)

Aggregates Aurora's logged wealth history over 30–365 days into per-cycle bar charts and tables (**Income and spending per cycle**), annualised category shares (**Income and spending by source**), and a reconstructed balance chart (**Treasury**), with a direct link to open recorded wealth history in **Empire History**. **Treasury against the log** compares recorded branch snapshots against logged cycles to expose unlogged wealth changes, **Civilian shipping-line payouts** estimates contract payouts by units and billion km, and **Treasury runway under shipping scenarios** models how shipping tax, paused contracts, or government transport costs affect how long the treasury lasts.

Goes beyond the flat income, expenditure, and wealth-history lists on Aurora's `Economics` `Wealth` tab so you can tell whether maintenance supplies, shipyard/installation builds, or civilian shipping contracts are behind a wealth deficit. Connects to **Transport Capacity** and **Empire History**.

---

### Propulsion Planner

![Propulsion Planner comparing a saved ship with replacement engine and tank sets and plotting fuel burn against hull share](media/readme/10-propulsion-planner.png)

Pick a class to try a refit without changing the rest of the ship, avoiding trial-and-error swaps inside Aurora's `Class Design` window. The planner takes out the engines and fuel tanks but leaves the jump drive in place. It shows the power and fuel rate saved for the class alongside the figures from the engines themselves. A fraction of an EP can make a noticeable difference to a fighter's range.

**Propulsion sets** ranks the engines and tanks that meet your targets (and any finished-tonnage limit) by how much space they take, explaining how the selected set compares with the leader and when a search stops early. If your hauler already keeps up with the convoy, switch **Trade-off** to **Burn** to see how much fuel you could save per hour by giving the engines more room. **Efficient sets** lets you compare other priorities, such as BP and speed.

Open **Compare results** to check how much speed a refit buys for the extra BP. The saved class stays at the top while you search the alternatives. Copy a set's figures or export the matching rows as CSV. A JSON comparison keeps the search inputs and all the listed sets, even if you stopped the search early. **Open JSON** shows those results without running the search again.

**Burn and endurance** shows how long your fuel lasts at cruise power. **Jump drive** sizes a drive for the finished ship. Save the requirements in **Mission briefs**, or check **Engine research** to see whether it's worth waiting for a new engine before you retool a yard. Works with **Tech Tree**, **Designed Tech** and **Shipyard Planner**.

---

### Class Planner

![Germany beside a patrol fit and an armoured alternative, with the engineering and storage packages compared for the patrol](media/readme/27-class-planner.png)

Open one of your classes, or start from a blank hull, and change its parts, armour, or deployment time without cloning drafts inside Aurora's `Class Design` window. The planner recalculates the finished ship the way the game does: armour grows with the hull, crew quarters follow the crew and deployment, and speed, range, and maintenance life update from the result. Keep up to three alternatives beside the saved class to see what each change costs you.

If a warship runs out of supplies too soon, set a target life in **Engineering and storage packages** and it recommends the cheapest mix of engineering spaces and storage it finds, alongside other trade-offs. **Weapon power** searches researched reactors to cover beam recharge demand, **Hangar bays** checks which craft fit and which bays hold the whole roster, and **Fuel and sensor sweeps** shows what each fuel load or sensor count does to size, speed, and range. **Jump drives** sizes drives for the finished hull (or a tender), **Signatures** checks cloaked cross-section, **Mission brief** scores each fit against your requirements, and **Military or commercial** lists what keeps a class out of commercial yards.

The package list says how far the search got and whether a cheaper fit could still exist. Check the warnings before applying a mix: a missing figure on a manual part can leave a requirement open. **Ships of this class** shows the maintenance clocks and supplies of ships already in service.

Save a plan on your PC, then take the selected alternative to **Shipyard Planner** for a refit or **Deployment Planner** for a mission. You still build the class in Aurora. The plan never changes your game.

---

### Deployment Planner

![Deployment Planner showing a round trip, the service stop, the limiting ships and the mission timeline](media/readme/28-deployment-planner.png)

Instead of doing the arithmetic by hand from Aurora's `Fleet` window, pick a fleet, one of your classes, or a plan from **Class Planner**, give it a destination or a number of days, and the **Checklist** compares the fuel, MSP, and deployment time the mission needs with what the ships have. Each line names the ship that runs out first and the day it does, and **Timeline** shows how the stocks and the maintenance clock develop on the way.

If something runs short, add **Stops**. Choose whether to resupply before or after an overhaul, for instance. An overhaul can use the MSP you just took aboard, and a ship that filled its stores can leave with less. The checklist keeps the fuel aboard separate from a hypothetical start with full tanks. A stop the fleet can't reach won't extend its range.

**Carriers and craft** shows which craft recover aboard and about when. A full hangar can hold fighters whose crews still need rest. Shore leave for the carrier can change how quickly those crews recover on the way home.

When the save can't tell something, such as how long a tanker needs for the transfer, the planner says so and leaves the result open instead of calling the mission safe. You can keep a mission as a saved deployment and open it again after the next save. Works with **Warnings**, **Fuel & Maintenance**, **Route Finder & Distances**, and **Class Planner**.

---

### Weapon Readiness

![Palisade 001 with its saved point defence beside a proposed split between two fire controls and an unassigned weapon](media/readme/29-weapon-readiness.png)

Rather than opening ships one by one in Aurora's `Naval Organization` window, pick a fleet or one of its ships and **Weapons** goes through every launcher, turret, and beam weapon aboard: ready, blocked, or unknown. Blocked weapons carry a reason (such as a missing fire control, empty magazine, or damage) plus remaining reload time when known. Ship-wide holds stand apart: a hangar stops all fire under a fire control, fire delays or synchronous fire block attacks only, and sensor delays block point defence only.

**Point defence** separates the shots assigned to defence from those charged and available now. Under **Assume other assignments**, move a whole group or split identical weapons between controls. All weapons on the same control share its mode. If a single-weapon control is already occupied, the page explains why the move failed and keeps the previous assignment.

Select **Test defence** to open the ship in **Armour Sandbox**. Choose an attacker or try the example salvo. With a proposed change to installed controls, **Compare defences** runs the same attack against both allocations. You can see how many shots went unused, missed or destroyed missiles. Returning to the ship leaves its saved assignments alone.

A weapon that is ready may still have no target or no order to fire, and the list says that too. When the save can't settle a state, it stays unknown. Open the page from the ships in **Deployment Planner**, or from **Warnings** when a ship still has fire controls set to open fire.

---

### Lagrange Points

![Lagrange Points map with planets and moons to stabilise and jump point infrastructure table](media/readme/11-lagrange-points.png)

Maps stable Lagrange points across known space (**Lagrange map**), lists candidate planets and moons with estimated stabilisation times (**Planets and moons**), and tracks active **Stabilisation ships** with their captains, crews, multipliers, and current orders. **Jump point infrastructure** lists gate status, stabilisation orders, mines, sensor buoys, and detected alien salvos per charted jump point, while **Buoys in other races' territory** checks exposure of your buoys in alien-controlled space and **Aether Gate monitoring** tracks station coverage, cost, and the two ruin-only techs.

**Deployed buoys** lists your buoys and their sensors. Set a guard radius to see which monitored jump points have no fleet nearby. This is a distance check, not a prediction of NPR attacks. The public guidance for Aurora 2.7.1 described buoys as persistent and tolerated by NPRs; the current territory panel describes the conditions under which they may be fired on.

Instead of checking Lagrange points and gates one system at a time in Aurora's `System View` and `Galactic Map`, this collects them empire-wide: handy for seeing which systems only need one more stable point to open intra-system jumps and for auditing border jump-point defences in one place. Connects with **Galaxy Map**, **Route Finder & Distances**, and **Survey Progress**.

---

## In-game ergonomics upgrades

### Galaxy Map

![Galaxy Map arranged cleanly on an orthogonal grid with Sol system inspector linked to in-system orbital System View](media/readme/12-galaxy-map.png)

Interactive Pixi.js star map with `Colour by` layers (geological survey, gravitational survey, colonies, sectors, alien control, and discovery era with a year slider), sector and control **Borders**, **Tag** filtering, marker overlays with dimming, a corner minimap, and PNG export.

The **Arrange** layout places systems on a grid with straight or 45° links, nexus centering, manual clusters, and pinned systems, and **Save positions** writes the moved coordinates out as an SQL file you can apply to `AuroraDB.db` when Aurora is closed (with a free force-directed layout as an alternative). Selecting a system opens its inspector panel with contacts, ruins, ancient construct activation and 1 M colony eligibility checks, jump point details, shared body tags, a **System view** orbital diagram, and the **Recovery** ledger for tracking life pods and wrecks. Replaces hours of dragging systems by hand on Aurora's `Galactic Map`. Links directly into **Minerals**, **Colonization Planner**, **Survey Progress**, **Lagrange Points**, **Route Finder & Distances**, **Game Log**, and **Project Notebook**.

---

### Shipyard Planner

![Shipyard Planner refit matrix with highlighted class pair pointing to full refit cost, mineral, and component diff breakdown](media/readme/13-shipyard-planner.png)

Pick two classes in the **Refit matrix** to see how much the conversion costs in BP and minerals, which components change, and what the reverse refit would cost. **Yards** lists active tasks, upgrades, retools and slipway prices. **Growth** estimates the time and BP needed to expand a yard. **Class to yards** checks which yards can build, refit or repair a class and compares shipyard and industrial construction for mining platforms.

**Readiness** takes one class and tells you which yard can start building it first, what is holding the others up, and how many ships a year each would give you. Expand a yard to compare an extra slipway, more capacity or a retool by date, BP and minerals. If the date depends on yard work that is still running or paused, it says so.

Waiting for a new engine before you refit? Keep the refit in **Batches** with the technologies it needs. You can see whether the research is done, whether a component uses it yet, whether the refit is allowed and which yard is free, along with what to do next.

If you plan to build several classes at one yard, **Bridging** finds designs whose tooling covers all of them and compares the cost of preparing each yard. If no design qualifies, the size range gives you a starting point for a new hull. You still need to check the component costs.

In Aurora's `Economics` `Shipyards` and `SY Tasks` tabs, checking cross-class refit costs and figuring out which yard can refit or repair a class takes a lot of manual switching. This lets you price refit paths and slipway expansions before committing yards. Works with **Production Recap (Procurement manifest)** and **Designed Tech**.

---

### Commanders

![Commanders showing better specialist ship assignments alongside weighted officer suitability scores and rank pyramid preview](media/readme/14-commanders.png)

**Better assignments** lists unassigned officers who beat the current governors, specialist and light naval ship commanders, and scientists. Filter the **Roster** or look up retired officers, the dead, prisoners and captured aliens under **Former commanders**.

**Naval command review** checks rank, range and staffing. In **What if**, try moving a fleet to another command or putting a different officer in charge. Compare the bonuses each fleet gets before and after the change, then download a checklist of the orders to give in Aurora. The plan stays with your campaign and race and never changes the save.

Export your **Command structure** as CSV or Markdown to see which ships belong to each sub-fleet, which are aboard a mothership and which system each fleet is in. You can group ships by class or hull type, list them individually or leave them out. Ground formations include their symbol, echelon and unit counts by class. For a diagram of the chain of command, download the SVG.

**Officer suitability** ranks serving naval and ground officers using customisable bonus weights and includes **Rank preview**, a hypothetical rank-pyramid view that checks proposed rank distributions against occupied-post rank requirements with saved scenarios and CSV export. Cuts down manual filtering in Aurora's `Commanders` window and helps keep admin command chains valid. Connects to **Warnings**, **Tech Tree (Allocation)**, and **Production Recap**.

---

### Tech Tree

![Tech Tree showing interactive Cytoscape prerequisite graph above shared Research Goals and Lab Allocation views](media/readme/15-tech-tree.png)

Five research views in one page: **Fields** (cross-field search, status groups, and starting tech point notices), **Lines** (upgrade lines level by level with shipyard links), **Path** (Cytoscape prerequisite graph, ordered remaining steps, and technologies unlocked), **Goals** (multi-tech worksheet that counts shared prerequisites once and exports the research order to CSV), and **Allocation** (what-if lab assignment and scientist handover planner comparing finish times before touching live queues).

Unlike the flat project list on Aurora's `Economics` `Research` tab, this gives you a visual tech tree and a combined RP budget when planning a new ship generation or preparing for retiring scientists. Connects to **Propulsion Planner (Engine research)**, **Commanders**, and **Production Recap**.

---

### Survey Progress

![Survey Progress map above system completion times and ruins/ancient constructs excavation and activation table](media/readme/16-survey-progress.png)

Shades known systems by remaining survey work (**Survey map**), lists grav and geo points left with estimated completion times (**Systems**), tracks active **Survey fleets**, and compares travel time against survey work through a fleet's **Saved survey queue**. **Probe comparison** ranks saved designs and alternatives from **Missile Designer** by travel time plus remaining geo survey time, so you can see when a stronger sensor is worth a slower flight.

**Probe coverage** shows when a body could drift out of range of a stationary probe. Leave the probe at the body's saved position or enter coordinates, then compare the separation over time with a saved sensor's range or a radius of your choice. The dates bracket changes between samples, not actual detections.

For ground teams, it tracks **Ground surveys** (bodies with mineral potential), **Specialist deployments** (geo survey and xenoarchaeology formations), **Survey targets** (with a filter for unworked sites), **Ruins and ancient constructs** (identification and activation odds plus estimated annual installation recovery), **Xenoarchaeology research** (colony artifacts and construct bonuses), and **Ground formations** (template comparison and local observation history). Brings together what is otherwise split across Aurora's `System View`, `Galactic Map`, and `Ground Forces` views, keeping survey ships and specialist formations from sitting idle unnoticed. Pairs with **Galaxy Map**, **Colonization Planner**, and **Route Finder & Distances**.

---

### Route Finder & Distances

![Route Finder showing multi-stop itinerary linked to glowing Route Map and leg-by-leg route detail](media/readme/17-route-finder.png)

Plans multi-stop itineraries across explored jump points for *Fewest jumps*, *Shortest*, or *Fastest time* at a chosen speed or saved ship class's speed (**Stops** and **Route map**). **Route detail** lists each leg's jump transits, Lagrange shortcuts, orbital-motion arrivals, nebula speed limits, and jump-shock wait ranges; **Fuel on the route** follows a fleet's fuel leg by leg with refuelling stops; and **Distances from the first stop** lists jumps, distance, and travel time to every known system.

Instead of tracing jumps one leg at a time on Aurora's `Galactic Map` and `Fleet` window, this shows whether an expeditionary fleet can make a multi-system trip on internal fuel or where tankers need to stage. Connects to **Fuel & Maintenance**, **Lagrange Points**, and **Hauling Planner**.

---

### Sensor Planner

![Sensor Planner sizing an active sensor and fire control, above the sensor coverage of a scout group and the time to respond to a missile salvo](media/readme/18-sensor-planner.png)

Three modes size sensors and fire controls, with optional hypothetical next-level techs. The other two check what a fleet you already have can detect, and how much warning you get of a missile salvo:

- **Active:** Sizes the smallest search sensor and missile fire control for a target tonnage and range across every legal resolution (**Sizing**), plots detection against target size (**Range curve**), compares **Hardening and ECCM** against jammers, checks a **Saved pair**, lists **Existing designs**, checks **Classes against the proposed pair** (cloak intact and damaged), and accepts direct missile handoffs from **Missile Designer**.
- **Passive:** Compares class **Signatures** (thermal, EM, cloaked cross-section) against assumed enemy passive sensors, plots **Speed and detection** from rest to full speed, calculates **Passive range**, and compares engine **Thermal reduction** tiers.
- **Beam FC:** Sizes range and tracking-speed **Multipliers** independently (including single-weapon controls) and checks **Existing beam fire controls** against your requirements.
- **Fleet:** Shows how far a fleet's working sensors and fire controls reach a target you describe (**Fleet coverage**), and what is left after it loses one sensor or one ship (**Losses**). **Other sources in the system** lists what else gives your race contacts there.
- **Lead time:** Shows how long before its arrival a missile salvo is seen and how often one weapon can fire at it (**Time to respond**), and tries one input over a range (**Lead time sweep**). It counts chances to fire, not hits.

Instead of designing sensors one trial at a time in Aurora's `Research` window or running resolution squared-falloff, jammer/ECCM, and stealth detection math in spreadsheets, you can compare every legal option here. Works directly with **Missile Designer**, **Designed Tech**, and **Intelligence**.

---

### Missile Designer

![Missile optimiser limits and the resulting designs compared with a saved missile](media/readme/19-missile-designer.png)

Instead of drafting missiles one by one in Aurora's `Research` missile designer, pin a saved missile (**Baseline and scenario**) against target speed, missile jammer, tactical modifier, point-defence figure, and target signature, then compare custom or next-tech **Alternatives** side by side (**Comparison** and **Tech levels**). **Missile optimiser** runs a bounded search over engine, fuel, warhead, and guidance options to list top candidates and the Pareto-efficient set; **Launcher coverage** and **Sensor sizing for the target** check whether launching ships can lock the target at missile range (with a direct handoff to **Sensor Planner**); and **Saved comparisons** keeps named runs locally per race and branch.

Open **Compare results** to see how much range you'd give up for a heavier warhead. **Match decoy arrival** finds unarmed companions that reach the target alongside a saved missile. It compares flight times, not whether the other side will shoot at the decoy.

Copy a missile's figures or save the comparison as JSON to reopen it later. The file keeps the target and any tech levels you haven't researched yet. See also **Sensor Planner**, **Designed Tech**, and **Tech Tree**.

---

### Armour Sandbox

![Armour after two landed hits, a comparison of five and six layers under 120 hits, and ammunition spent defending against two salvos](media/readme/30-armour-sandbox.png)

How much difference does a second hit in the same spot make? Pick one of your ships or enter the starting armour and shields by hand. Try a warhead from **Missile Designer**, then change the hit to a laser of the same strength. The grid shows exactly which cells each hit takes out. A shot can open a hole without getting a single point through it.

In **Armour and hits** you supply the hits and any rolls. If an intensity roll is missing, you can still see how many points penetrated the armour, but the total reaching the interior stays unknown. This mode stops before damage to individual components.

In **Armour samples**, choose **Weapon salvos** to see how much difference another layer makes. Try 120 plasma carronade hits on 89 columns with five and six layers of armour. Enter the damage per hit once. Each trial uses the same strikes against both thicknesses. The table shows how much damage penetrated the grid on average, with electronic bypass counted separately. Add another weapon with a gap of zero, or leave time for shields to recharge between salvos. Export the comparison as JSON to reopen the salvos in the same order with the same timing and seed.

**Replay hits** repeats the hits from **Armour and hits** at different columns. Keep one target as A and change the thickness to see how often the same strikes penetrate each grid. Export the comparison as JSON to replay it later. For an observed alien class, enter the missing dimensions yourself. The class record doesn't tell you how many columns its armour has.

In **Attack setup** you can start before the first shot. Pick a firing ship and a target or load a worked example. Try a missile salvo against point defence, inspect the armour after each hit and see which components still work. For an alien contact, the last sighting and observed weapons stay separate from your assumptions. A missing damage chart stops the calculation when a hit reaches the interior.

Use **Add supporting ship** to put an escort alongside the target. Its position matters. Its fire controls can cover another ship, but its CIWS and decoys protect only the escort. The attack sequence shows who fired and what each ship spent.

Keep the attack as A, change the defence, and run paired trials. Matching events use the same draws in both attacks. Check for missiles still in flight or acid still burning before judging the result. You can export the report and reopen it to repeat the calculation. A seed repeats the simulation, not a battle from your save.

---

### Game Log

![Game Log with the Combat summary of a fight between STO regiments and an alien ship, above the monthly timeline and the event feed](media/readme/23-game-log.png)

Newest-first **Events** browser adding what Aurora's `Events` window lacks: message search, keyword matching, system/colony and event-type filters, saved **Presets**, custom colours, daily-repeat collapsing, and quick links to **Galaxy Map** and **Colonization Planner**. Includes a clickable monthly **Timeline**, **Pinned** events with notes, an optional local **Event archive** (keeping older events after later saves drop them), and a **Short-interval checklist** showing recent fire and boarding events.

The **Short-interval checklist** is particularly useful when trying to find which ship's fire control or boarding action is keeping the game stuck in 5-second increments. After a fight in space, **Combat summary** adds up the launches, point defence, hits and damage your log reports, for the newest fight or any interval you set. After a ground war, open a battle under **Ground battles** to see your losses and the kills credited to your troops and supporting ships, increment by increment. Both tell you where your log does not cover the fighting, and **Ground battles** also lists the losses it could not tie to a battle.

Connects to **Warnings**, **Galaxy Map**, and **Empire History**.

---

## Campaign tracking and customisation

### Empire History

![Empire History showing multi-year trend charts across campaign branches for population, wealth, fleet tonnage, and research](media/readme/20-empire-history.png)

Records a local snapshot each time Aurora saves while Electrons is open, plotting seven charts (**Population**, **Wealth**, **Fleet tonnage**, **Research and exploration**, **Mineral stockpiles**, **Installations**, and **Fuel and maintenance supplies**) alongside **Stock rates**, a **Snapshot table**, dated **Milestones** linked to game objects, **Colony series**, and **Rivals** (when computer-run empires are enabled). Rewound saves branch automatically in **Campaign** instead of overwriting earlier data, with **Retention**, **Backup** (export and previewed restore), and CSV/PNG exports.

Aurora stores only the current state (and 365 days of wealth entries), so this fills the gap for long-term empire tracking, checking stock change rates between saves, and exporting AAR charts. Shares its snapshot store with **Finances** and **Intelligence**.

---

### Intelligence

![Intelligence page showing known alien races, observed metrics, and tracked ship history charts](media/readme/21-intelligence.png)

Collects everything your race has observed about encountered alien races: **Known races** (stance, communication, prisoners, diplomatic points), **The chosen race** (race colour and silenced hostile-contact interrupts), **Observed** details (ship classes grouped into Military, Commercial, Light Naval, and Unknown with mismatch notes; colonies; sensors; ground units; systems and species), **Communication attempt** (prisoners processed, contact rating breakdown, and roll bands), and three charts (**Diplomatic points**, **Ships tracked**, and **Intelligence and translation**). Unobserved values stay marked *Not learnt* rather than showing as zero.

Consolidates what Aurora splits across its `Diplomacy and Intelligence` tabs into one organised view without spoiling hidden game state, and helps you track observed enemy classes against **Sensor Planner**, **Missile Designer**, and **Galaxy Map**.

---

### Designed Tech

![Active sensors compared side by side and the space and cost of a proposed long-range picket refit](media/readme/22-designed-tech.png)

Lists known component designs by category (**Designs of the chosen category**) with obsolete, commercial, civilian, and unused filters plus per-HS columns. Tick 2 or 3 designs to open **Compare designs** (side-by-side diff with differing rows tinted and best/worst figures marked), inspect **Classes that mount the design** (full class component list and ships in service), or compare **Missile hit chance** across saved and proposed missiles.

Before marking an old sensor obsolete, check which ships still use it. If the replacement hasn't been designed yet, enter its size and cost in **Manual components** to see how much room and how many BP a pair would take. Leave the crew blank if you don't know it yet. The size and cost still add up, but the crew total stays unknown.

Save alternative fits for the campaign or exchange them as JSON. Open a saved fit, change a component, and use **Compare results** to see the difference before saving. Unlike the flat lists in Aurora's `Class Design` and `Research` windows, this doesn't change any design in the game. See also **Shipyard Planner**, **Sensor Planner**, and **Missile Designer**.

---

### Custom Pages & Section Curation

![Custom Command Desk page with multi-page KPI tile strip above the Sections drawer for hiding, folding, and reordering panels](media/readme/24-custom-pages.png)

Unlike Aurora's fixed windows, every curated page has a **Sections** drawer (also manageable centrally under **Settings → Sections**) to hide, fold, start-folded, or reorder individual panels. **Custom Pages** (`/custom`) let you assemble panels from any hostable page alongside cross-page **Tile strips** and row/column **Containers**, place them under custom sidebar categories and icons, and export/import page definitions as JSON.

If you only want five or six everyday panels visible, you can put them together on one Command Desk and fold or hide everything else. Under **Settings → Sections**, **Preview turn review** also creates an editable Turn review custom page pre-populated with key Production, Mineral Outlook, and Civilian Work Orders tiles and tables.

---

### Theme Manager

![Theme Manager showing live side-by-side Electrons and Aurora game colour editing, contrast tools, and icon previews](media/readme/25-theme-manager.png)

Available under **Settings → Theme Manager** for both **Aurora Electrons** and **Aurora 3.x** (`AuroraConfig.xml`), replacing raw XML editing and trial-and-error restarts. Includes built-in presets (*Light*, *Dark*, *Aurora Classic*, *Solaris*, *T2D*), side-by-side previews of Electrons and Aurora windows/maps/charts, `AuroraConfig.xml` import and conflict resolution, contrast checks with undoable fixes and colourblindness/greyscale previews, per-race **Event colours**, **Toolbar icons** (with favourites), **Images** (with shared-artwork tracking), a **Medals** and ribbon generator, read-only Aurora folder auditing, font choice, and portable `.aurora-theme.json` bundles.

---

### Project Notebook

![Project Notebook showing economic changes since baseline, linked project note editor, project notes list, and body tags](media/readme/26-project-notebook.png)

Aurora has no built-in campaign notebook or body tags, so this stores local notes and tags per race and branch without modifying the save: **Economic changes since baseline** summarises net changes since a chosen save, **Note editor** and **Project notes** attach a plan, status, and next action to any body, colony, fleet, or tech (flagging stale links if an object disappears and optionally sharing notes across campaign branches), and **Body tags** sync directly with the **Galaxy Map**. Useful when returning to a campaign after a break.

---

## App-wide tools and safety

- **Read-only live watcher (`Empires`):** Watches `AuroraDB.db` and reloads when Aurora saves. Switch games and races from the Empires flyout, or enable **Computer-run empires** (NPR / spy mode) under **Settings → Formats and computer-run empires**.
- **Fast navigation:** Press `Ctrl+K` to jump to any page, task, or visible section by keyword, hover over sidebar categories for live peek counts before clicking, use the back/forward buttons and footer breadcrumb trail, or follow deep links straight from tables and warnings.
- **Section guides and glossary:** Every section's **Explain** button opens an in-flow guide with numbered callout marks on the live controls (click-through, never blocking input), alongside a per-page help index and Aurora glossary.
- **Provenance marks:** Figures carry an inspectable status mark distinguishing *Confirmed* (read from the save or verified rules) from *Estimated*, *Assumed*, *Not learnt*, and *Unavailable*, so missing or hidden values are never shown as `0`.
- **Settings backup and exports:** Export or import preferences, themes, section choices, and custom pages with a diff preview and undo (**Settings → Export and import preferences**), reset **Remembered views**, and export tables, charts, command structures, and maps to CSV, PNG, SVG, Markdown, JSON, or SQL.

---

## Supported Aurora versions and installation

- **Aurora 3.x saves (3.0, 3.1, 3.2, 3.3):** Supported by this branch (`3.3`, released as `3.3.N`). Pre-3.0 saves are detected and refused with a notice rather than misread.
- **Aurora 2.7.x saves:** Supported on the `release/2.7` branch (fixes only; latest release [v2.7.11](https://github.com/rubybrowncoat/Aurora-Electrons/releases/tag/v2.7.11)).
- **Pre-2.7 saves:** Use Aurora Electrons `0.11.0`, the last release that read them.
- **Downloads:** Prebuilt Windows portable `.exe`, signed Apple Silicon macOS `.dmg`, and Linux amd64 `.deb` packages are on the [GitHub Releases](https://github.com/rubybrowncoat/Aurora-Electrons/releases) page.
- **New versions:** The app checks GitHub at startup and once a day while it stays open. The check sends no save data. You can turn it off in **Settings**. Open the version notice in the footer to read the release notes. Choose **Download** to save the package for your system in Downloads. The app checks the size and SHA-256 against GitHub's figures before giving the file its final name. It never runs the file or installs the update.
- **Linux save reopening:** On Linux, the installed app reopens the most recent available save. On first launch, or if recent saves are unavailable, choose **Open a save…** on the Empires page. Launching the app again brings the open window to the front.

### Galaxy Map positions: SQL file (default) vs. direct write

By default, **Aurora Electrons never writes to your save file** and opens `AuroraDB.db` read-only. On the Galaxy Map, **Save positions** writes moved system coordinates to an SQL file (`map-positions-<game>-<race>-<time>.sql`) that you can apply while Aurora is closed using [DB Browser for SQLite](https://sqlitebrowser.org/) (*Execute SQL → open file → run → Write Changes*) or from a shell:

```bash
sqlite3 -bail AuroraDB.db ".read map-positions.sql"
```

To build a variant that writes moved map positions straight to `AuroraDB.db` instead:

```bash
bun install
bun run build:db-write
```

> **Close Aurora and back up `AuroraDB.db` before saving positions with `build:db-write`.** Aurora keeps its own copy of the map in memory and overwrites it when saving, so a write made while the game is running will be lost. `bun run build` always builds the default read-only version. In `bun run dev`, appending `?features=-positionsAsSqlFile` before `#` tests direct write without a separate build; in `bun run web`, pass `AE_POSITIONS_WRITE=1 bun run web` as well.

---

## Feedback, ideas, and discussions

For bug reports, ideas, workflow feedback, and general discussion, use **[GitHub Discussions](https://github.com/rubybrowncoat/Aurora-Electrons/discussions)**. Reproducible bug reports and pull requests can also go straight to **[GitHub Issues](https://github.com/rubybrowncoat/Aurora-Electrons/issues)**.

[Why Aurora Electrons isn't on the Aurora 4x forums](https://github.com/rubybrowncoat/Aurora-Electrons/blob/master/disclosure/aurora-4x-forums.md)

---

## Build setup and development

Requires **Node 22.12+** (`.nvmrc` pins 24, so `nvm use 24` works) and **[Bun](https://bun.com)** as the package manager. The dev, build, web, and install scripts still run on Node; the check suite runs on Bun.

```bash
# Install dependencies
bun install

# Serve Electron app with hot reload
bun run dev

# Build Electron distribution for production (read-only)
bun run build

# Serve the renderer in a plain browser for testing, without Electron
bun run web

# Lint all JS/TS/Vue files in src/
bun run lint
```

In development, the app reads `AuroraDB.db` from the project root. A sample United Earth Federation campaign save lives in `fixtures/AuroraDB.zip` (`unzip fixtures/AuroraDB.zip`).

<details>
<summary>Technical notes on terraforming bounds, orbital census, and verification scripts</summary>

- **Terraforming planner bounds:** Compares a blueprint's final colony cost over the whole orbit against leaving the body as it is. Partial plans use that same worst-point cost, including atmospheric seasonal dampening and tidal locking. Displayed plans have water-conserving endpoints under the held-position, completed-operation model (condensation/evaporation residue bounded to `1e-8 atm`; liquid water uses the pressure-dependent humidity target; ice retains at most that allowance of vapour; hot water prevents evaporation while condensation is disabled above 369 K; frozen gases supply no active pressure, warming, or cooling while still counting for breathing). Trials with unsupported surface water phases, inconsistent ice albedo, unsolved surface evaporation, or an all-frozen atmosphere are rejected rather than rebalanced. When no supported trial lowers cost or removes dangerous gas at equal cost, no blueprint is shown.
- **Shared saved-snapshot orbital census:** `loadOrbitalCensus(database, { GameID, RaceID })` in `src/renderer/utilities/orbital-census.js` returns per-colony finite population bounds and separate positive-population and million-person predicates (an unknown count is never zero). Only reachable rows and their shared-cell constraints affect a colony; coupled unknowns leave a conservative upper bound and an undecided gate. `bun scripts/check-orbital-census.js` verifies the primitive against SQLite tables built from `.github/exports/` headers and played saves (`--no-mutations` runs head cases only).
- **Rule verification table:** `bun scripts/rule-versions-table.js` prints the registered version labels area by area, with the verification, repair, and stored-column coverage behind them.

</details>
