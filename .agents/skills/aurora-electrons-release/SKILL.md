---
name: aurora-electrons-release
description: "Cut an Aurora Electrons release, verify the Windows portable, signed Apple silicon DMG and Linux amd64 Deb, and prepare the GitHub draft and illustrated gh-pages release page."
---

# Aurora Electrons release

Repository: `rubybrowncoat/Aurora-Electrons`. Work as `rubybrowncoat` (`GH_TOKEN="$(gh auth token --user rubybrowncoat)" gh …`). Use the matching Git credential helper for pushes. Confirm the owner's authority for each external action: merging, tagging, signing and submitting to Apple, installing packages, uploading assets and publishing. A draft is not permission to publish.

## Cut the release

1. Use the integration branch named for the Aurora line (for example, `3.3`). Since 2.7.10 the version is `<Aurora major>.<minor>.<Electrons counter>`. The counter restarts at zero on a new line. Check `package.json` against `STATED_FORMULA_VERSION` in `src/renderer/utilities/capabilities.js` (`scripts/check-version-line.js`). The 3.x builds read Aurora 3.0 through the current line. A 2.7 build reads only 2.7.x. Keep earlier-line hotfixes on their own release branch and use only targets supported by that branch.
2. In the main checkout, stop dev and web processes using SQLite before `bun install --frozen-lockfile`. Check whether any new features, UI changes, or WIP graduations since the last tag require updating or expanding `README.md` and `media/readme/`. Run `bun audit`, `bun run lint` and `bun run check:quick`. Resolve advisories affecting the packaged app. Set `package.json` to the release version, then run `bun run web:check bun run check:browser`, `bun run web:check` for the full web smoke, and `bun run electron:smoke`. Review screenshots and record skipped cases separately. Run `bun run check` with planted faults only on request. Follow `docs/TESTING.md` and `docs/WORKFLOW.md` where available.
3. Update the PR with the commit count since the last tag, the changes and verification attributed to the tested SHA. Merge with `gh pr merge N --merge --match-head-commit <tested-sha> --subject "🔀 X.Y.Z: <theme> (#N)" --body-file <file>`. Use one gitmoji line per theme in the body. Never squash or rebase: `.git-blame-ignore-revs` depends on `a670a6a` retaining its SHA.
4. Fetch `origin`, then `git checkout master && git merge --ff-only origin/master`. Compare `git rev-parse HEAD^{tree}` with the tested head's tree. Stop on a mismatch. Tag the merge commit `vX.Y.Z` when authorised. Record its full SHA. Build every platform from that same revision, not a moving branch or a working tree with local changes.

## Build on each platform

Use native Node (22.12 or newer) and Bun. For remote hosts, transfer a `git archive` of the merge commit to a private, empty directory. Verify the archive's SHA-256 after transfer. Never transfer `node_modules`, personal saves, credentials or signing keys. Run `bun install --frozen-lockfile` on each host. If the build reports a missing SQLite binary, follow its repair instructions before proceeding. Never ship the `--db-write` variant.

Use a separate staging directory for this release. Replace `X.Y.Z` below with the actual version. Keep the final filenames shown here, including the Linux architecture suffix.

### Windows x64

Run `bun run build --publish never` on Windows. Stage `build/aurora-electrons-X.Y.Z.exe`. List `%TEMP%` before launching the portable. Copy the exe and the extracted fixture into the same private folder. Run the launch checks below, then remove only the temporary `ns*.tmp` and extracted application folders created by this launch. Never delete unrelated GUID folders.

### macOS on Apple silicon

Use an arm64 Mac with Xcode command-line tools. Unlock the dedicated build keychain in the same session that runs the build. Set `CSC_KEYCHAIN` to its path and `APPLE_KEYCHAIN_PROFILE` to a saved `notarytool` profile. The keychain must contain a valid Developer ID Application identity. If necessary, select one with `CSC_NAME` (full name or fingerprint). Do not use `CSC_LINK`, change keychain settings or print credentials.

1. Run `bun run build --signed-mac` **without other flags**. This command fixes the target and disables publishing. An ordinary or ad-hoc Mac build is not a release candidate.
2. Require `build/aurora-electrons-X.Y.Z.dmg` and a fresh `build/macos-signing.json`. The build signs the app and nested code, submits the app as a ZIP and staples its ticket before creating the DMG. It then signs, submits and staples the DMG separately. On timeout, check the submission with `xcrun notarytool info` before resubmitting. On rejection, inspect that submission's `notarytool log`.
3. Check the receipt's version, `arm64` architecture, filename and two distinct submission IDs. Both `app` and `dmg` must say `Accepted` with `stapled` and `gatekeeper` true. Match the final DMG's byte count and `shasum -a 256` to the receipt. Keep the receipt as evidence, not a release asset.
4. Run `hdiutil verify` on the DMG. Mount it read-only with `hdiutil attach -readonly -nobrowse -mountpoint <empty-directory> <dmg>`. Copy `Aurora Electrons.app` out with `ditto`, then detach the volume even on failure. Check the copied app with `codesign --verify --deep --strict`, its CDHash against the receipt, and the signature and arm64 architecture of the bundled SQLite module. Run `xcrun stapler validate` on both the app and DMG. Gatekeeper must accept `spctl -a -vvv -t exec <app>` and `spctl -a -vvv -t open --context context:primary-signature <dmg>` as Notarized Developer ID.
5. Put the fixture beside the copied `.app`, not inside it. Launch `Aurora Electrons.app/Contents/MacOS/Aurora Electrons` and run the shared checks.

### Linux amd64

1. Run `bun run build --linux deb --x64 --publish never` on x86-64 Linux. Stage `build/aurora-electrons-X.Y.Z.deb` as `aurora-electrons-X.Y.Z-amd64.deb`. Verify `Package`, `Version` and `Architecture` with `dpkg-deb -f`. Expect `aurora-electrons-new`, the release version and `amd64`.
2. Record the distro, existing package versions and the output of `apt-get -s install ./aurora-electrons-X.Y.Z-amd64.deb`. Use a disposable machine or an approved test host. If admin access is needed, stage the verified package and ask the owner to run `sudo apt install ./aurora-electrons-X.Y.Z-amd64.deb` from its directory. Check the installed files against the staged package, especially `resources/app.asar` if reinstalling the same version.
3. Test as a regular user with private `HOME` and XDG directories. On a headless host use `xvfb-run -a dbus-run-session -- <driver>`. Launch `gio launch /usr/share/applications/aurora-electrons-new.desktop` without overrides. Compare its filename stem and `StartupWMClass` with the live `xprop WM_CLASS`. Check the packaged AppArmor profile on systems that enable it. Extraction skips post-install setup: neither an extracted launch nor `--no-sandbox` proves a normal installation. Never weaken system sandbox policy.
4. Run `/usr/bin/aurora-electrons-new` with the shared launch checks. Keep the fixture outside `/opt`. On first launch use **Open a save…** and the native file chooser. Restart with the same test profile and confirm the latest available save opens automatically. A second launch keeps one window. Test a missing newest file, no usable files and damaged recent history. The picker must remain available, and damaged history must not be overwritten.
5. For a temporary install, simulate removal first. Remove only packages added for the test with the owner's approval, or give the owner the exact cleanup command. Never run a blanket autoremove.

## Launch checks and evidence

Use a copy of `AuroraDB.db` from `fixtures/AuroraDB.zip`. Record its SHA-256. Start with a new private user-data directory containing an empty `config.json` object (`{}`). For automated inspection pass `--remote-debugging-address=127.0.0.1 --remote-debugging-port=<free-port> --user-data-dir=<private-directory> --host-resolver-rules="MAP o237971.ingest.us.sentry.io 127.0.0.1:1"`. Avoid ports 9222 and 9080. Connect Playwright with `chromium.connectOverCDP` to this launch only.

- Check the secure `app://` window, `window.__SENTRY__RENDERER_INIT__` and `window.$app.$store.state.database`. Confirm the actual save path before probing a write. Read the fixture's games through SQLite and verify a no-change update on the disposable copy fails with `SQLITE_READONLY`.
- Check `/about` for `vX.Y.Z`, the correct save chip (`For Aurora 3.x saves` or `For Aurora 2.7.x saves`) and SQL file mode. On builds with Theme Manager, verify the packaged catalogue, Galaxy Map image and ribbon font against the source assets. Open the catalogue and render 42 as XLII.
- Close the window and check process exit and the unchanged fixture hash. On macOS terminate the app parent after closing its window. If cleanup is needed, target only the test PID tree or the owner of its debugging port, never an image name. Remove only this run's private files after retrieving the results.
- Record each final asset's exact filename, byte count and SHA-256 on its build host. Recheck all three after transfer. Keep the source SHA, gate results, logs, screenshots and signing receipt with the release evidence. Never upload test logs, credentials or the receipt as downloads.

## Prepare the illustrated release on gh-pages

Every cut includes an illustrated release page. The draft is not ready until the article, archive entry, share image and link from the GitHub notes are prepared and checked. A local Pages commit is part of the draft. Pushing `gh-pages` publishes the site and requires explicit permission.

1. Start from the current `gh-pages` branch in a separate site checkout. Check it against `origin/gh-pages` and preserve local work. Keep the app checkout on the release revision. Add `releases/vX.Y.Z/index.html` and its images to the site, not to the app branch. Put the new release first in the root `index.html` and keep earlier articles and links working.
2. Follow the previous article and `release.css`. Lead with a worked example of the main change, using figures from the tested build. Show the controls and results in real screenshots that open at full size. Explain assumptions and WIP limits. Use the release-notes voice and meaningful image alternatives. Cite only public sources. Keep unpublished research, build-host details, private paths, signing details and personal save data out of both the text and the screenshots.
3. Give the article its canonical URL `https://rubybrowncoat.github.io/Aurora-Electrons/releases/vX.Y.Z/`. Set the article and archive Open Graph and Twitter metadata to the new 1200 × 630 PNG. Check the version, headline and figures in the image. Point the download links at `https://github.com/rubybrowncoat/Aurora-Electrons/releases/tag/vX.Y.Z`, never the private draft URL.
4. Serve the site locally under `/Aurora-Electrons/`. Check the archive, new article and previous link in a browser at 320, 390, 820 and 1440 px, including 200% text, keyboard navigation, interactive examples, section links, full-size images, metadata and failed requests. Review the screenshots. On a recut, recheck the screenshots, copy and examples against the replacement build.
5. Commit the reviewed site locally. Add `[Illustrated release notes and screenshots](https://rubybrowncoat.github.io/Aurora-Electrons/releases/vX.Y.Z/)` before the Downloads line in the GitHub draft. Record the site commit, preview path, checks and pending publication in the release evidence. Report whether each of the draft and site is local, staged or public.

## Draft and publish

Follow [the release-notes skill](../release-notes/SKILL.md) and its [examples](../release-notes/references/examples.md). Mention the verified platforms, architectures and package formats. Use `skill://deslop-prose` if available. The prescribed bold headings and gitmoji are intentional. The title is the version and theme only, not the Aurora compatibility line.

From the staging directory, create the draft:

```bash
gh release create vX.Y.Z --draft --target <merge-sha> --title "vX.Y.Z - <theme>" --notes-file <notes> aurora-electrons-X.Y.Z.exe aurora-electrons-X.Y.Z.dmg aurora-electrons-X.Y.Z-amd64.deb
```

For an earlier 2.7 release after a 3.x release, use `--latest=false` and only the applicable assets. If an asset fails verification, stop and report it rather than silently dropping a platform.

- Fetch the draft by ID before making changes. Verify `draft`, `tag_name`, `target_commitish`, title, body and assets. For each file check `state: uploaded`, `size` and `digest` (`sha256:<local-hash>`).
- To add a file to an existing draft, POST only that verified file: `gh api -X POST "https://uploads.github.com/repos/rubybrowncoat/Aurora-Electrons/releases/<id>/assets?name=<filename>" -H "Content-Type: application/octet-stream" --input <file>`. Re-fetch the draft and verify the other assets and text are unchanged.
- Edit a draft by ID, even if its tag already exists. Always resend the tag and target: `gh api -X PATCH repos/rubybrowncoat/Aurora-Electrons/releases/<id> -F body=@notes.md -f tag_name=vX.Y.Z -f target_commitish=<merge-sha>`. Omitting the tag can reset it to `untagged-<hash>`. Preserve owner edits. Do not send a body for a title-only change.
- For a pre-publication fix, merge through the integration branch and repeat the gates. Only with explicit recut approval, move the **unpublished** tag to the new merge (`git tag -f vX.Y.Z <merge-sha>`, `git push -f origin vX.Y.Z`, verify with `git ls-remote --tags origin vX.Y.Z`). Rebuild and verify all release assets from that commit before replacing any. Delete only the authorised old asset IDs with `gh api -X DELETE repos/rubybrowncoat/Aurora-Electrons/releases/assets/<asset-id>`, upload the replacements and update the draft target. Never move a published tag.
- Publish only on explicit instruction. Recheck the approved text, target, tag and every asset immediately beforehand. PATCH the release ID with `-F draft=false`, the same tag and target, and the intended latest status. Fetch the published release by tag and verify the text, downloads, hashes and latest status. Record the release ID and URL.
- When the owner authorises publication of both the release and the site, publish them together. Push the reviewed `gh-pages` commit without force, check that Pages deployed that revision, and verify the public archive, article, images and links in both directions. Record the live URLs and deployment result. If only one surface is authorised, keep the other private and do not publish a link to a missing page.

Dependabot closes PRs that the merge made redundant by itself.
