# Release Notes Voice Examples

Reference releases that capture the target tone for Aurora Electrons release notes.

## Small Releases (`v0.6.0`, `v0.9.5`–`v0.9.13`)

### v0.6.0 - Quality of Life

```markdown
✨ Map filter autocomplete
✨ Removable active system chips in mineral breakdown
✨ Maintenance threshold configuration

👌 Thinnest remaining layer on armor damaged ships
```

### v0.9.5 - Map and System Map

```markdown
✨ New Map can export system positions to the database
✨ Barebones System view, still a work in progress
```

### v0.9.6 - From the Past

```markdown
🔨 Habitability Terraformers value is now persistent
✨ Added two filters "Hide Terraformed" and "Hide Uninhabited"
👌 Moved all filters to a dropdown menu
```

### v0.9.8 - Tech Browser

```markdown
👌 Made most habitability options and filters persistent.
✨ New Designed Tech browser section. Tables for your designed technologies. Currently still missing all missile technologies and refinement a few other categories. Looking for any feedback.
```

### v0.9.9 - Persistent Dark Mode

```markdown
👌 Incremental improvements on Designed Tech
👌 Persistent dark mode
```

### v0.9.10 - Map Loading Bugfix

```markdown
🐛 Fixed a bug that prevented certain map configurations from loading resulting in a hung state
```

### v0.9.11-b2 - Resolved Game Time discrepancy

```markdown
👌 Sort Terraformable column and show planned cost in tooltip
🔨 Normalize all game time dates to utc
```

### v0.9.11 - Revamped Habitability

```markdown
✨ Rebuilt the Habitability view from the ground up
👌 Added local persistence to rows per page and sorting in Minerals and Habitability tables
✨ Add total accessibility column to minerals breakdown
👌 Add orbital mining eligibility filter to minerals breakdown
🔨 Normalize all game time dates to UTC to resolve datetime inconsistencies
🐛 Prevent spoilers from map alien control groups
```

### v0.9.12 - Small requests

```markdown
👌 Show ground geosurvey potential in geological map view
🔨 Better cargo and colonist capacity tracking in information view
```

### v0.9.13 - Small fixes

```markdown
🐛 Fixed ancient constructs orbital populations
🔨 Supply ships warn about low supplies only if below minimum supply levels
✨ Added a warning for misconfigured supply ship classes with no minimum supply
🔨 Fighter classes don't warn about missing cargo shuttles
```

## Larger Release (`v3.3.6`)

Note UK spelling (`colours`, `greyscale`, `favourites`), no opening guide line or hook paragraph, light grouping headers, varied sentence shapes, and the standard footer.

```markdown
**Theme Manager**
✨ New Theme Manager in Settings to edit and save Aurora and Electrons themes and apply them independently
✨ Copy Aurora colours to Electrons (all 30, by group, or one by one) with a transparency preview
✨ Side-by-side previews of windows, maps, and charts (with pop-out windows and colourblindness/greyscale modes), plus contrast checks with undoable fixes
✨ Share both themes in a single `.aurora-theme.json` file, optionally including event colours, medals, and ribbons (artwork is sent separately)
✨ Inspect your Aurora folder for missing pictures and backups without modifying files, with optional manual or automatic repairs
✨ Conflict resolution if `AuroraConfig.xml` was edited outside Electrons
✨ Compare, merge, and export event colours across games and player races
✨ Manage game pictures (with shared-artwork tracking across games), toolbar icon favourites, and actual-size medal and ribbon previews

**Colonies, minerals, and habitability**
✨ Added an emigration pressure breakdown to Colony Outlook
✨ Colony Outlook now shows colony cost and infrastructure per million at current orbit, periapsis, and apoapsis
✨ Added a ground mines vs. orbital mining platform comparison to Mineral Outlook, with costs through first delivery and estimated loads to break even
👌 Habitability now separates gas terraforming time from water and ice milestones, showing when condensation can overlap gas work and what can delay it

**Appearance, maps, and fixes**
✨ Added historical Aurora presets and a palette sampled from Aurora in Appearance
✨ Optional Horsehead and Flame Nebula background on the Galaxy Map (included in PNG exports too)
🐛 Fixed Galaxy Map links being hard to see inside borders on screen and in exported PNGs
🐛 Fixed Ctrl+C in Commanders losing the focused ship's name if the command tree scrolls just before the keypress
🐛 Fixed a database error when a save reload interrupts a history read

Questions and feedback: [GitHub Discussions](https://github.com/rubybrowncoat/Aurora-Electrons/discussions)

[Why Aurora Electrons isn't on the Aurora 4x forums](https://github.com/rubybrowncoat/Aurora-Electrons/blob/master/disclosure/aurora-4x-forums.md)
```
