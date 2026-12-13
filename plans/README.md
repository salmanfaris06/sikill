# Sikill implementation plans

Base revision `fe66c74` · 2026-12-13. The source excerpts and drift checks describe the baseline. DONE indicates local verification, not a published release.

These plans record the original proposals. For the current interface, see [the dashboard guide](../README.md#usage). The dashboard supersedes the compact labels in plan 005: lists group installations by name, and details show the full source IDs. The [JSON migration guide](../README.md#upgrading-json-consumers) describes the corresponding report changes.

## Execution order and status

| Plan | User-visible result | Priority | Effort | Change risk | Required predecessor | Status |
| --- | --- | --- | --- | --- | --- | --- |
| [001](001-test-summaries.md) | A passing suite cannot hide a failing suite in the same command | P1 | S | Low | None | DONE |
| [002](002-import-ancestry.md) | A JSON wrapper preserves child sessions and copied history boundaries | P1 | S | Low | None | DONE |
| [003](003-impact-evidence.md) | Impact shows the exact comparison behind a review first | P1 | S | Low | None | DONE |
| [004](004-safe-diagnostics.md) | Failed scans keep private paths out of terminal messages | P1 | S | Low | None | DONE |
| [005](005-skill-labels.md) | Same-name installations remain distinct in compact tables | P2 | S | Low | None | DONE |
| [006](006-archive-isolation.md) | One damaged archive or thread does not hide valid sessions | P2 | M | Medium | None | DONE |
| [007](007-muse-tool-events.md) | Muse tool events preserve measured usage and model identity | P2 | M | Medium | None | DONE |
| [008](008-evidence-gaps.md) | Impact explains why the selected skill needs more evidence | P2 | S | Low | None | DONE |

S = hours, M = about one day including verification. Status values: TODO, IN PROGRESS, DONE, BLOCKED (reason), REJECTED (reason).

## Dependency notes

- Start with 001 and 002 to correct the facts behind Impact. Neither changes the recommendation thresholds. Then make review evidence easy to inspect (003) and align diagnostics (004). The order is a recommendation, not a dependency between fixes.
- Plans 001, 002 and 007 form one extraction revision. `src/scan.ts` uses version 5 for all three changes. `test/scan.test.ts` checks that a version 4 entry for an unchanged log is replaced. Plan 006 reads live SQLite and does not require a stamp change.
- Plans 003, 004, 005 and 008 touch terminal tests. Keep their fixtures independent. Do not infer that a skill caused an outcome.
- Use synthetic inputs only. Never launch default discovery for verification. Supply `--sessions`, `--skills` and `--db` together for manual scans. Prefer isolated `bun test` cases in each plan. The project type check is `bun run check`; there is no separate lint script. Packaging, only when explicitly requested, uses `bun run build` followed by `bun run smoke`. This index authorizes no commits, pushes or releases.

## Findings considered and rejected

- Treating an installed but unobserved skill as unused everywhere: the inventory is current, and incomplete logs and filters can hide loads. Preserve the distinction between a source and a name.
- Using exploratory comparisons to make more recommendations: different companion sets can reverse the sign of the comparison. Only exact matches qualify.
- Caching live SQLite by the main file timestamp: write-ahead logs can change without updating that timestamp. Keep the decision in [ADR 0001](../docs/adr/0001-cache-derived-facts.md).

## Scope of the review

Static inspection of the report path, selected import adapters, cache, terminal views, synthetic test cases, documented previews, manifest and native CI. No personal sessions, runtime tests, performance measurements, release validation or live dependency advisory checks. The review did not verify every native client. Filtered JSON exports and empty-chart guidance were not selected for planning.
