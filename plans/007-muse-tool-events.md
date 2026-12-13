# Plan 007: Count Muse tool events without inventing model replies

**Priority:** P2 · **Effort:** M · **Risk:** MED · **Category:** bug · **Depends on:** none  
**Planned at:** `fe66c74`, 2026-12-13

## Why this matters

Muse can record one real model completion and a separate event listing its tools. Treating both as model replies makes a task with complete usage appear to have missing tokens and cost. The extra reply can also clear a known model and remove the task from Impact comparisons while the skill load still appears in Skills.

## Current state and drift check

Run `git diff --stat fe66c74..HEAD -- src/formats.ts src/transcript.ts src/scan.ts test/formats.test.ts test/scan.test.ts test/multi-agent.test.ts`. Review changed and local hunks against these anchors.

- `src/formats.ts:7-9,153-156`: `else if (event.kind === 'model_completed') yield { role: 'assistant', model: event.model, usage: event.usage, timestamp };`. The following branch uses `yield call(tool.call_id, tool.name, tool.args, timestamp);`. That shared helper emits another assistant without usage or model.
- `src/transcript.ts:261-267,277-278,303-316` already emits `role: 'toolCalls'` for standalone tool parts, but the generic role guard is `if (role !== 'assistant' && role !== 'user') continue;`. Changing only the emitted role would drop Muse calls.
- `src/parse.ts:224-238,275-296` counts usage and model only for real assistant replies. `task.model = !answered || task.model === model ? model : null;`. `src/report.ts:219-230` requires a consistent model, known type and project, and complete session for comparisons.
- `test/formats.test.ts:128-141` checks `expect(session?.loads).toEqual([read]);` but not the model or usage. `src/scan.ts:211` has extraction prefix `4:` at the base revision.

## Scope and workflow

Edit only drift-check paths and the 007 index row. Restrict the changed normalization to Muse's committed standalone calls. Do not change the shared `call` behavior for the other adapters, parser completeness rules, estimators, report fields, or the definition of eligible. Never store prompts, tool inputs or outputs. Use a branch from `main`. No commit or push without approval. Suggested subject: `fix: separate Muse tool events from model replies`.

## Steps and test plan

Complete edits before running gates, using fixed times and synthetic records.

1. Extend the Muse `run(event, kind)` fixture in `test/formats.test.ts`. Include workspace metadata, a review request, `model_completed` with model `m`, 40 total tokens and cost 0.25, a committed successful skill read and its result, then a second completion with the same model, 12 tokens and cost 0.125. Follow with a separate test tool event and successful test summary. Keep the check after the read. **Gate:** `bun test test/formats.test.ts` exits 0. Assert one complete task, model `m`, 52 tokens, cost 0.375, two calls, one check, one load, and `tests: false`. Verify retained child streams do not count, and a failed read contributes no load.
2. Have the Muse adapter distinguish standalone tool events from completions. In `src/transcript.ts` route only that normalized case through the existing tool-only representation, preserving tool ID, arguments, timestamp, branch ancestry and pending-result registration. Use the same `call` normalization as for normal blocks. Do not accept a new unverified generic input role. Never fill missing model or usage by copying the last reply. **Gate:** `bun test test/transcript.test.ts test/parse.test.ts test/databases.test.ts` exits 0. In the Muse fixture vary the second model and omit actual usage independently: mixed models must still be ineligible; incomplete usage remains unknown for that metric.
3. Use `fixture()` and `buildReport(first, 30, null, at)` from `test/multi-agent.test.ts` with a temporary Muse source, database and no real inventory. Include a measured matching task without the skill. Expect one eligible task with a load and a 1-versus-1 exact comparison for the test indicator, not a review. Bump the current stamp prefix by one. In `test/scan.test.ts` ensure stale facts with the preceding stamp are replaced even for unchanged bytes. **Gate:** `bun test test/multi-agent.test.ts test/scan.test.ts test/report.test.ts test/activity.test.ts` and `bun run check` exit 0. A warm scan must give the same report without private strings.

## Done criteria

- [ ] All gates pass. Tool-only records neither add a generation nor hide a measured test result. The new regression distinguishes unknown from zero usage.
- [ ] Mark 007 DONE in `plans/README.md` unless a reviewer maintains status.

## STOP conditions and maintenance

Stop if the adapter no longer emits separate events, a fix requires changing unrelated clients, identities cannot be paired, or a gate fails twice. A newer numeric cache version is expected; advance the current version. Keep fixtures with and without bona fide model metadata so future adapters do not infer missing evidence.
