# Releasing Solside

Installed copies of Solside (0.1.2 and later) update themselves from the **GitHub Releases** of the public repository `Lysbringer/Solsiden`. There is no server and nothing costs money: public repositories get free GitHub Actions minutes and free release downloads.

## How updates reach users

1. A release workflow run builds `Solside-Setup-X.Y.Z-x64.exe`, its `.blockmap` and `latest.yml`, and publishes them as one GitHub Release.
2. The installed app downloads `latest.yml` from the newest release at startup (after 10 s), every 4 hours, and when the user clicks **Check for updates** in Settings.
3. If the version there is strictly newer, the app shows a banner. **Download** fetches the installer and verifies its sha512 against `latest.yml`. **Restart to update** runs the normal unsaved-changes check, then silently upgrades the per-user installation and relaunches.
4. Nothing downloads without the user's click, and closing the app never installs an update.

Data in `%APPDATA%\Solside` is never in the install folder, so updates keep articles, settings and encrypted API keys. Updater diagnostics go to `%APPDATA%\Solside\logs\updater.log`.

## Publishing the next version

Day-to-day changes follow the workflow in `AGENTS.md`: change, test in the dev app, then an approved commit with a descriptive message, then an approved push. Those commit messages become the release notes.

1. Pick the version with semantic versioning: `0.1.4` for fixes, `0.2.0` for new features, `1.0.0`/`2.0.0` for breaking changes.
2. Set it in `package.json` with `npm version 0.1.4 --no-git-tag-version` (updates the lockfile too) and commit it as `Release 0.1.4`.
3. Optional: write a short introduction in `releases/v0.1.4.md`. The list of changes is generated, so don't repeat it there.
4. Preview the notes with `npm run release-notes`. It lists every commit since the previous tag. Commits starting with `chore:`, `test:`, `docs:`, `ci:` or `build:`, and the `Release X.Y.Z` commit, are left out.
5. Check locally: `node scripts/check-release.cjs` and `npm test`. Push to `main`; CI builds and tests, and this never publishes anything.
6. When CI is green, tag and push:
   ```
   git tag v0.1.4
   git push origin v0.1.4
   ```
   The **Release Windows installer** workflow runs the tests again, builds the installer on Windows, verifies `latest.yml` against the installer, uploads everything to a draft release, re-downloads and verifies it, and only then makes the release public and "latest". Running the workflow manually from `main` does the same for the version in `package.json`.

The workflow refuses to publish a version that already exists or is older than an existing release. Installed apps ignore same-version, older and prerelease (`-beta`) versions.

## If a release is bad

Never edit or replace a published release's files: installed apps may already have downloaded them. Fix the problem and publish a **higher** version (e.g. `0.1.4` after a broken `0.1.3`). Apps on the broken version update to it as long as the updater still starts.

If a broken release prevents the app from starting or checking, users can recover manually: download `Solside-Setup-x64.exe` from https://github.com/Lysbringer/Solsiden/releases/latest and run it. Setup refuses to install over the same or a newer version; in that case uninstall first with **Uninstall app** (keeps articles and API settings), then run the new setup.

## Known limits and open decisions

- **Unsigned installer.** Code signing costs money, so Windows SmartScreen shows a publisher warning on first install. The updater still verifies each download's sha512 against `latest.yml`, which catches corruption and incomplete downloads. It does not protect against someone who gains control of the GitHub account, because they could replace both files. Protect the account with two-factor authentication.
- **0.1.1 has no updater.** People on 0.1.1 must install 0.1.2 manually once.
- **Older installers are removed** from previous releases after each successful publish; their notes, tags and small blockmaps stay (blockmaps allow smaller differential downloads).
