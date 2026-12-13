# Plan 005: Distinguish same-name skills without a Source column

**Priority:** P2 · **Effort:** S · **Risk:** LOW · **Category:** UX · **Depends on:** none  
**Planned at:** `fe66c74`, 2026-12-13

## Why this matters

Two installations can expose the same skill name under different providers. On an 80-column terminal Impact hides Source. If the two rows have different recommendations, the list can leave the user guessing which installation needs review. Identity in JSON and details is already correct.

## Current state and drift check

Run `git diff --stat fe66c74..HEAD -- src/dashboard.ts src/view.ts src/impact-view.ts test/tui.test.ts test/view.test.ts test/impact-view.test.ts`. Check changed and uncommitted hunks against these anchors.

- `src/dashboard.ts:30,38-48` uses ``const skillLabel = (row: Row) => `${row.name}:${shortSource(row)}`;`` and `const main = conflicts(report.main, skillLabel);`. This detects collisions when provider labels are visible. It misses same names across providers when the column is hidden. The separate `ambiguous` set is for pattern members.
- `src/ui/termcn.tsx:63-88` reserves cells for the cursor and optional trend. `src/impact-view.ts:33` uses `const originWidth = width >= 86 ? Math.min(32, Math.floor(width / 4)) : 0;`. `src/view.ts:128` sets a different threshold for skill rankings. Use the formatter's actual available space, not terminal width.
- `src/view.ts:89-97` appends a hash only for `if (row && duplicate)` in the no-source branch. `fitIdentifier` keeps a prefix of the hash, which is not unique if two hashes begin alike. `test/tui.test.ts:125-144` covers a same-provider case at a wider size.

## Scope and workflow

Edit only the drift-check paths and your index row. Preserve underlying `(name, source)` objects, search, sorting, selection, project IDs, full source in details, Patterns and the intentionally name-only Unobserved view. No filter or JSON changes. Only change `impactLine` if its input needs a display hint. Use strict TypeScript and `Bun.stringWidth`, `cell`, `clip` for terminal text. Work on a branch from `main`. No commit or push without approval. Suggested subject: `fix(tui): distinguish skill sources in compact tables`.

## Steps and test plan

Complete edits before running the gates.

1. With `terminal(get)` in `test/tui.test.ts:21-33`, build separate synthetic main sessions for the same short name under `.omp` and `.agents` with different 10-hex suffixes. Include two sources from the same provider whose hashes share a prefix, an unknown source and an unrelated unique name. Repeat for subagents, without letting a lone child cause a false main collision. **Gate:** `bun test test/tui.test.ts` exits 0. At 80×24 and 36×11 verify differing visible labels in Impact and Main, plus Subagents where applicable. Enter each row and assert the correct full ID or Unknown; Esc must return to the same row.
2. In `displayNames` compute name collisions separately for main and child lists once per report using the existing `conflicts` pattern. Keep provider-aware collision handling when Source is visible. When it is hidden, disambiguate only same-name rows. Prefer a readable provider when it fits and is unique. Otherwise reserve space for a short, distinct marker, including for unknown sources. Use a stable per-name ordinal for colliding or overlong markers if needed. Do not derive ordinals from the filtered visible page. **Gate:** `bun test test/view.test.ts test/impact-view.test.ts` exits 0. Assert equal cell widths, visible counts and action, a wide-character name, and different markers when hashes share leading characters. Test both sides of the Source thresholds.
3. Check that unique names still hide hashes, and that filtering or resizing does not change the selected identity. **Gate:** `bun run check` exits 0. In a PTY at both sizes, drive `2`, Tab, `3`, arrows, Enter and Esc with synthetic `GetReport` data and `runTui` from `src/tui.tsx`. Capture a frame where both names and counts are distinguishable. No live history.

## Done criteria

- [ ] The three test files and typecheck pass. Both sizes distinguish the colliding rows before Enter, and full details identify the selected source after Enter.
- [ ] Mark 005 DONE in `plans/README.md` unless a reviewer owns status.

## STOP conditions and maintenance

Stop on conflicting drift in the row formatters, a required report change, insufficient space even for a short distinct marker, or a repeated gate failure. Keep disambiguation in the display layer. Recheck the thresholds whenever columns or the trend width change.
