# Aurora Electrons

[![repowise: docs · map · ask](https://api.repowise.dev/badge/wiki/rubybrowncoat/aurora-electrons.svg?label=docs)](https://repowise.dev/repo/rubybrowncoat/aurora-electrons?src=badge_docs)

#### Build Setup

Requires Node 22.12 or newer (`.nvmrc` pins 24, so `nvm use 24` works) and [Bun](https://bun.com) as the package manager. The scripts still run on Node.

``` bash
# install dependencies
bun install

# serve app with hot reload
bun run dev

# build electron application for production
bun run build

# serve the renderer in a browser for testing, without Electron
bun run web

# lint all JS/Vue component files in `src/`
bun run lint

```

The app reads `AuroraDB.db` from the project root in development. A sample save lives in `fixtures/AuroraDB.zip` (`unzip fixtures/AuroraDB.zip`): a United Earth Federation campaign of this line, saved in 2102.

On Linux, the installed app reopens the most recent available save. On first launch, or if none of the recent saves are available, choose **Open a save…** on the Empires page. Launching the app again brings the open window to the front.

##### Galaxy Map positions: SQL file or direct write

The app does not write to the save. On the Galaxy Map, **Save positions** saves the moved systems' places as an SQL file (`map-positions-<game>-<race>-<time>.sql`); apply it to `AuroraDB.db` with [DB Browser for SQLite](https://sqlitebrowser.org/) (Execute SQL, open the file, run it, Write Changes) or with `sqlite3 -bail AuroraDB.db ".read map-positions.sql"`. The map's guide lists the steps.

To build the version that writes the positions straight to the save instead:

``` bash
bun install
bun run build:db-write
```

**Close Aurora and back up `AuroraDB.db` before saving positions with that build.** The game keeps its own copy of the map while it runs and writes it back when it saves, so a write made while the game is open is lost. `bun run build` always builds the default, which never writes to the save and opens it read-only. In `bun run dev`, `?features=-positionsAsSqlFile` before the `#` of the page's address tries the direct write without a separate build. In `bun run web` the save is opened by the server, which never sees the page's address: there the query only switches the page to the write dialog, and the write itself fails as read-only unless the server was started with `AE_POSITIONS_WRITE=1` (for example `AE_POSITIONS_WRITE=1 bun run web`).

The terraforming planner compares a blueprint's final colony cost over the whole orbit with leaving the body as it is. Partial plans use that same worst-point cost, including the atmosphere's seasonal dampening and tidal locking. When the bounded search finds no lower cost or equal-cost dangerous-gas removal, no blueprint is shown and the body ranks as it is.

Displayed plans have water-conserving endpoints under the held-position, completed-operation model. At the refreshed current climate, neither condensation nor evaporation may move more than a fixed numerical allowance of 1e-8 atm: liquid water uses the pressure-dependent humidity target, ice retains at most that allowance of vapour, and hot water must have enough vapour to stop evaporation but may retain an excess because condensation is disabled above 369 K. This allowance covers solver residue, not future orbital evolution or exact equilibrium. Frozen gases supply no active pressure, warming or cooling; stored frozen gas still counts for breathing. Trials with retained surface water but no supported phase, inconsistent ice albedo, unsolved surface evaporation, or an all-frozen atmosphere are rejected rather than rebalanced. If no supported trial improves the cost or removes dangerous gas at equal cost, no plan is shown; this does not rule out better atmospheres outside the bounded search. Wet and drained partial alternatives use the same whole-orbit cost, with less work breaking ties.

The shared saved-snapshot orbital census is `loadOrbitalCensus(database, { GameID, RaceID })` in `utilities/orbital-census.js`. It returns per-colony finite population bounds and separate positive-population and million-person predicates; an unknown count is not zero. Only reachable rows and their shared-cell constraints affect a colony, and infeasible relationship alternatives do not erase supported ones. A missing categorical input is named only when its supported alternatives change that colony's population bounds, not merely because its row is reachable or another constraint tightens the result. Coupled unknown quantities can leave a conservative upper bound and an undecided gate. `bun scripts/check-orbital-census.js` checks SQLite tables built from `.github/exports/` headers against an independent completion oracle and semantic mutants, plus loader/interval-order smoke checks on the four played saves (`--no-mutations` runs the head cases only). Consumer migrations remain separate from this shared primitive.

The build reads Aurora 3.x saves (the 3.0, 3.1, 3.2 and 3.3 shapes) and refuses a pre-3.0 shape: a save with none of the seven columns Aurora 3.0 added, or without an `FCT_Game` table, is not read, and the app says so in place of the pages. A save from before Aurora 2.7 needs Aurora Electrons 0.11.0, the last release that read them. The Aurora 2.7.x line continues on the `release/2.7` branch (cut at `v2.7.11-cut`, fixes only) and reads Aurora 2.7.x saves; its last release is [2.7.11](https://github.com/rubybrowncoat/Aurora-Electrons/releases/tag/v2.7.11). This branch (`3.3`) is the Aurora 3.3 line, released as 3.3.N. `bun scripts/rule-versions-table.js` prints the registered version labels area by area, with the verification, repair and stored-column work behind them and the findings still unverified on the line.

# Contributions

Pull Requests and Issues are welcome.
