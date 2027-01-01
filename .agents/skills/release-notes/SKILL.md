---
name: release-notes
description: >-
  Write and review GitHub release notes for Aurora Electrons in the project's natural,
  developer-to-player voice. Use whenever drafting, rewriting, or editing release notes
  or release drafts for this repository.
---

# Aurora Electrons Release Notes

Write release notes in a direct, natural developer-to-player voice modeled on the reference releases in [references/examples.md](./references/examples.md) (`v0.6.0`, `v0.9.5`–`v0.9.13`, and `v3.3.6`).

## Structure

- **No opening fluff.** Start straight with the changes, with no install/guide line and no marketing hook paragraph.
- **Group only when helpful.** Small releases need no section headers at all. For larger releases, use **bold section headers** to group related work naturally instead of splitting one feature across several small headers.
- **Illustrated release.** Link to the [release skill's illustrated page](../aurora-electrons-release/SKILL.md#prepare-the-illustrated-release-on-gh-pages) before the Downloads line. Use the new version's public URL, not a local preview or the previous article. Keep the link in the draft until the page can go live with the release.
- **Standard footer.** End with these two lines separated by a blank line:

  ```markdown
  Questions and feedback: [GitHub Discussions](https://github.com/rubybrowncoat/Aurora-Electrons/discussions)

  [Why Aurora Electrons isn't on the Aurora 4x forums](https://github.com/rubybrowncoat/Aurora-Electrons/blob/master/disclosure/aurora-4x-forums.md)
  ```

  Before drafting, check the latest published release (`gh api repos/rubybrowncoat/Aurora-Electrons/releases/latest --jq .body`). If the footer differs there, follow the published release and update this skill.

## Voice and Style

- **Talk like a developer writing for Aurora players**, not like marketing copy or a ticket checklist.
- **Use UK spelling** (`colours`, `greyscale`, `favourites`, `armour`) to match the app UI.
- **Use plain Aurora terms and `"your"` where natural** (`your Aurora folder`, `periapsis and apoapsis`). Avoid stiff circumlocutions (`for that installation`, `at both orbital extremes`, `see which files a recipient needs`).
- **Vary phrasing naturally.** Mix short noun phrases (`Persistent dark mode`, `Map filter autocomplete`), action phrases (`Added an emigration pressure breakdown to Colony Outlook`, `Fixed Ctrl+C in Commanders...`), and plain declarative sentences (`Supply ships warn about low supplies only if below minimum supply levels`, `Habitability now separates gas terraforming time from water and ice milestones`).
- **Summarize what a player gets** rather than reciting every button, filter, or internal check. Do not impose an arbitrary limit or floor on the number of bullets; give each change as many lines as it naturally needs.

## Gitmoji and Scope

- Use only four gitmoji:
  - ✨ New features and redesigns
  - 👌 Improvements, persistence, and polish
  - 🔨 Behaviour changes
  - 🐛 Bug fixes
- No trailing periods on single-clause lines.
- List only fixes a user of the previous release would notice; omit fixes to features newly introduced in the same release. Check each fix's wording against its commit.

## Anti-Patterns to Avoid

These align with the project-wide [prose-guidelines](../prose-guidelines/SKILL.md) skill and `AGENTS.md`:

- Em-dashes (`—`). Use periods, commas, colons, or parentheses instead.
- Dramatic contrast hooks at the top (*"X can be dark while Y stays light..."*, *"turns X into Y"*).
- Stamping a `Topic: verb, verb, verb` colon template or identical multi-bullet structure onto every entry.
- Artificial "rule of three" micro-sections splitting one feature across multiple headers, or rhythmic three-adjective padding.
- Clinical euphemisms and marketing buzzwords in place of normal Aurora terms.
