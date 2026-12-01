# Working on Solside — rules for AI agents

These rules apply to every AI coding agent working in this repository (Codex, Claude Code and others). The owner tests every change manually before it is committed.

## The workflow

1. **Make the change** in the working tree. Do not commit yet.
2. **Run the automated checks:** `npm.cmd test` (type-check, build and all tests). Fix failures before continuing.
3. **Start the development app for the owner to test:** `npm.cmd run build` and then `npm.cmd start`. The dev app runs as *Solside Developer Edition* with its own data profile, so the owner's real articles are untouched. Tell the owner what changed and what to try.
4. **Wait.** The owner tests in the dev app and either asks for adjustments (go back to 1) or approves.
5. **Propose the commit message** and show it to the owner (format below). Commit only after the owner explicitly approves that commit.
6. **Push only after the owner explicitly approves the push.** Approval of one commit or push does not cover the next one.
7. **Releases:** create and push a `vX.Y.Z` tag only when the owner explicitly asks for a release. Before tagging, show the owner the release notes preview (`npm.cmd run release-notes`).

Never commit, push, tag, amend, force-push or delete tags/branches on your own initiative. Configure your agent so that commits, pushes and tags require the owner's approval.

## Commit messages

Commit messages become the release notes, so write them for the people who use Solside:

- **First line:** what changed, in plain words, under ~72 characters. Example: `White background for article text fields`.
- **Optional body** (after a blank line): why, or details a user would care about.
- One logical change per commit. Do not mix unrelated changes.
- Commits that only touch tooling, tests or docs can start with `chore:`, `test:` or `docs:`; these are left out of the user-facing list in the release notes.
- No AI attribution: do not add `Co-Authored-By:` or similar trailers, or "generated with" lines, to commit messages or pull requests. The owner is the author.

## Releases and release notes

- Version numbers follow semantic versioning: `0.1.4` for fixes, `0.2.0` for new features. Set the version with `npm.cmd version X.Y.Z --no-git-tag-version`, in its own commit (`Release X.Y.Z`), approved like any other commit.
- When a `vX.Y.Z` tag is pushed, the release workflow builds the notes from **every commit since the previous tag**: each commit's first line becomes a bullet, and its body is included under it. `chore:`, `test:`, `docs:` and `Release X.Y.Z` commits are left out.
- An optional `releases/vX.Y.Z.md` adds an introduction above the list. Release notes should not mention specific older version numbers; Solside is in beta.
- Preview the notes before tagging: `npm.cmd run release-notes` (uses the commits since the last tag).

See `RELEASING.md` for how publishing and in-app updates work.

## Project facts

- Windows Electron app (Electron, Vite, React, TypeScript). Installed via an NSIS setup; installed copies update themselves from GitHub Releases of `Lysbringer/Solsiden`.
- User data lives in `%APPDATA%\Solside` (`Solside Developer Edition` for dev runs). Never store data in the install folder.
- No autosave: saving is always explicit, and unsaved work must be protected on close, switch and update restart.
- Everything must stay free of cost: no paid services, hosting or code signing.
