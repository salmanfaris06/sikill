# Plan 001: Keep failures across suites in one test command

**Priority:** P1 · **Effort:** S · **Risk:** LOW · **Category:** bug · **Depends on:** none  
**Planned at:** `fe66c74`, 2026-12-13

## Why this matters

One completed command can report several test targets. A failing target followed by a passing target must not become a pass. For example, in an exact comparison of 4/10 versus 2/10 failures, misreading even one of the four failures drops the difference from 20 to 10 percentage points and removes the review signal for that indicator.

## Current state and drift check

Run `git diff --stat fe66c74..HEAD -- src/signals.ts src/scan.ts test/parse.test.ts test/scan.test.ts docs/metrics.md`. Compare changed hunks and local edits to these anchors before work.

- `src/signals.ts:48-65`, `testSummary`: `if ((count[2] ?? count[3]) === 'fail') failed = value;` and `passed = Number(/\b(\d+) passed\b/i.exec(line)?.[1] ?? 0);` replace earlier evidence.
- `src/parse.ts:151-156`, `finishCheck`: `delete task.outcomes.tests;` precedes the final summary. This is correct **between commands**. `tests: true` means adverse; `false` means pass. Absence means unknown. `testCommand` measures process status separately.
- `src/scan.ts:211` starts the stamp with `4:` at this revision. `test/scan.test.ts:56-62` injects stale facts and checks `expect(await scan(options)).toEqual(first);`. ADR 0001 requires a new extraction version when the same log gives different facts.

## Scope and workflow

Edit only the drift-check paths and your status in `plans/README.md`. No new runners, command syntax, report fields, recommendation changes or raw output storage. Use Bun, strict TypeScript and synthetic fixtures. Work on a branch from `main`; preserve other edits. Do not commit, push or publish without approval. Suggested subject if approved: `fix: preserve failing suites in test summaries`.

## Steps and test plan

Complete the edits together. Run the following gates after the last edit, from the repository root.

1. Add cases to `test/parse.test.ts` using `journal`, `assistant`, `call` and `result` as in the existing completed-command test. Supply synthetic text, never execute a logged command. Use two Cargo summaries in one result: `test result: FAILED. 0 passed; 1 failed;` and `test result: ok. 2 passed; 0 failed;`. In both orders expect `tests: true` and one check. Also cover repeated Bun pass/fail lines, a pass followed by an empty suite, all-zero, pass-count-only without a failure count, missing and truncated output. A distinct subsequent completed passing command replaces the previous failure; one with no summary clears it. **Gate:** `bun test test/parse.test.ts` exits 0 with those assertions.
2. Keep one pass flag and one failure state scoped to a single `testSummary` call. For every recognized format, retain any positive failure count. A later zero must never erase it. Require positive pass evidence and a recognized zero-failure result for a pass. Preserve existing single-summary recognition, unknown results, and the early rejection of incomplete output. Clarify the one-command rule in `docs/metrics.md` under "What qualifies as an outcome". **Gate:** `bun test test/transcript.test.ts test/formats.test.ts test/databases.test.ts test/report.test.ts test/activity.test.ts` exits 0. The inclusive 10-per-side and 20-point boundary stays unchanged.
3. Advance the **current** extraction stamp prefix by one. Preserve metadata and journal suffixes. In `test/scan.test.ts` seed the actual previous prefix with the same file times and wrong derived facts. Verify the first reparse restores the correct facts and a second, warm scan agrees. Do not reset the cache. **Gate:** `bun test test/scan.test.ts test/multi-agent.test.ts` and `bun run check` both exit 0.

## Done criteria

- [ ] All gates pass. A failure survives either suite order, but not a later passing command. An unmeasured outcome remains absent.
- [ ] Stale, warm and fresh scans converge without storing text. Mark 001 DONE in `plans/README.md` unless a reviewer owns the index.

## STOP conditions and maintenance

Stop on conflicting parser drift, a required out-of-scope change, or a gate still failing after a focused correction. A newer numeric cache prefix alone is expected; never reuse a prefix for separately shipped extraction changes. If a new format reports retries within a single command without a final summary, resolve its semantics before adding recognition. Keep suite order tests when adding runners.
