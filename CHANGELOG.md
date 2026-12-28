# Changelog

## Unreleased

- Redesigned the homepage around the logo. Footprints show how many sessions loaded each skill and which matched tasks failed.
- Removed the homepage logo mark while preserving agent icons and logo assets. Added GitHub CTAs beside both copy-command fields.

## [0.4.0](https://github.com/salmanfaris06/sikill/releases/tag/v0.4.0) · 2026-12-14

- The startup logo brightens from left to right, and the scan indicator leaves a fading trail. Overview bars brighten from the bottom up without changing height. Press `m` to toggle motion or start with `--no-motion`. No rescan or migration is required.

## [0.3.8](https://github.com/salmanfaris06/sikill/releases/tag/v0.3.8) · 2026-12-14

- The terminal dashboard reuses search results as you type and opens long details one page at a time. Press `End` to see the last page and exact line count. No rescan or cache migration is required.

## [0.3.7](https://github.com/salmanfaris06/sikill/releases/tag/v0.3.7) · 2026-12-14

- This distribution patch exercises automatic publication to GitHub and npm. The release workflow checks the SHA-512 of each public npm download against its build artifact.
- Application behavior is unchanged from 0.3.6. No rescan, cache rebuild or JSON migration is required.

## [0.3.6](https://github.com/salmanfaris06/sikill/releases/tag/v0.3.6) · 2026-12-14

- GitHub downloads and all eight npm packages now share version 0.3.6. The npm launcher selects the executable for your platform.
- The application is unchanged from the previous native release. No rescan, cache rebuild or JSON migration is required.

## [0.3.3](https://www.npmjs.com/package/sikill/v/0.3.3) · 2026-12-13

- Run `npx sikill@latest` or `bun x --bun sikill@latest` without a global install. The [npm package](README.md#run-with-npm-or-bun) selects the executable for your system. The [v0.3.2 downloads](README.md#native-downloads) remain available. Input formats, cached data and JSON output are unchanged.

## [0.3.2](https://github.com/salmanfaris06/sikill/releases/tag/v0.3.2) · 2026-12-13

[Native downloads](README.md#native-downloads) · [Release assets and SHA-256 checksums](https://github.com/salmanfaris06/sikill/releases/tag/v0.3.2)

- Overview ranks up to 15 skills by unique main sessions. The chart shrinks before the ranking scrolls. Press `2` for the full list or `?` for session duration and estimated cost.
- Scans batch file checks and cache writes without changing session order. After parsing a transcript, Sikill rechecks later cache hits for changes to the transcript or its journal.
- Aliases in the same batch share one skill header read. Cancelling during the final inventory batch stops the scan before it creates a cache.
- Upgrading from v0.3.1 requires no cache rebuild or JSON migration. Accepted input formats are unchanged.

## [0.3.1](https://github.com/salmanfaris06/sikill/releases/tag/v0.3.1) · 2026-12-13

[Native downloads and SHA-256 checksums](https://github.com/salmanfaris06/sikill/releases/tag/v0.3.1)

### Upgrading from v0.2.0

- **Breaking JSON change:** [Migrate to `sources[]`](README.md#upgrading-json-consumers). Skill rows no longer represent individual installations. Pair and combination members now carry arrays of source IDs.
- Download native builds for Linux x64 and ARM64 (glibc or musl), macOS Intel and Apple Silicon, or Windows x64. The Linux builds use the renderer for the target C library.

### Imports and cache

- Use a new file or an existing Sikill cache for `--db`. Sikill rejects unrelated databases. The first scan refreshes older entries. Later scans reread transcripts when cached facts are unreadable or a skill alias changes target.
- [Named imports](README.md#local-agents-and-imports) stream gzip and Zstandard logs. Imports skip identifiable copied history and reject files that join two sessions. Explicit imports use the selected agent ID.
- Pi imports preserve timestamps across branches. OpenCode counts usage once per assistant message, even when its parts arrive out of order. A truncated result or a tool card that only names a file no longer counts as a skill load.
- Imports preserve child sessions. Muse tool events preserve usage and model identity. A damaged OpenClaw archive or Zed thread no longer hides readable records from the same database. Scan errors omit private paths.

### Reports and dashboard

- Skills, Impact and Patterns group installations by name. Press `Enter` to see contributing sources. A task counts once per name. Recommendations still require evidence for one installation.
- [Impact](docs/metrics.md#recommendations) opens on the exact comparison behind a review or explains which evidence is missing. Unknown outcomes never count as successes.
- Loading the same installation through a symbolic link preserves earlier checks. A failing suite stays visible when another suite passes in the same command.
- Press `w` for scan warnings grouped by agent and cause. Start with `--inspect` to [locate affected files](README.md#find-a-scan-warning). Only the interactive view can show these locations. JSON adds `diagnostics` without file paths.

- Use `1`–`5` or the arrow keys for Overview, Skills, Impact, Activity and Patterns. Use `Tab` or `Shift+Tab` within a tab. Press `f` in Impact for Needs review or in Pairs to exclude routine skills.
- Overview shows the top five skills, review and unobserved counts, session duration and estimated cost. Press `2` for the full ranking.
- Removed the Stats tab. Press `4` for Daily and `Enter` on a date for hourly loads. The JSON activity fields are unchanged.
- Below 36 columns or 11 rows, the dashboard ignores navigation and file actions until you resize it. Press `Esc` to cancel a search before quitting with `q`.

## [0.2.0](https://github.com/salmanfaris06/sikill/releases/tag/v0.2.0) · 2026-12-13

[Download Sikill for Windows x64](https://github.com/salmanfaris06/sikill/releases/download/v0.2.0/sikill.exe) · [License notices](https://github.com/salmanfaris06/sikill/releases/download/v0.2.0/sikill-licenses.zip)

- Scan [66 local clients and two provider attributions](README.md#supported-agents) by default. For the previous Oh My Pi scope, run `sikill --agent omp`.
- Inspect [local evidence](docs/metrics.md#agent-status) with `--agents` or `?` then `End`. Use `--agent` repeatedly or pass comma-separated IDs. [Import a directory](README.md#local-agents-and-imports) with `--sessions` and one agent ID. Without an ID, `--sessions` still reads OMP JSONL.
- Export scan-wide `agents` alongside the filtered report. Non-OMP session references include the agent ID. Comparisons require the same agent, project, task type and model.
- Read supported archives and local SQLite histories. The first scan reparses older cached files. Usage-only caches never add skill loads.

## [0.1.0](https://github.com/salmanfaris06/sikill/releases/tag/v0.1.0) · 2026-12-12

First public release. [Download for Windows x64](https://github.com/salmanfaris06/sikill/releases/download/v0.1.0/sikill.exe) or [get the license notices](https://github.com/salmanfaris06/sikill/releases/download/v0.1.0/sikill-licenses.zip).

- Rank skills by unique main sessions and inspect subagent activity separately. Filter by project and period, then browse days, hours and individual sessions.
- Find installed skills with no observed loads. **Unobserved** lists each name once, even when multiple sources provide it. Details show the sources.
- Compare recorded outcomes for tasks with and without a skill in **Impact**. Inspect pairs and full combinations to see which skills loaded together.
- Export a 30-day JSON report for all projects. The terminal shortens unambiguous labels; JSON keeps project and source identifiers.
