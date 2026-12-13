# Plan 002: Keep subagent and fork metadata in JSON imports

**Priority:** P1 · **Effort:** S · **Risk:** LOW · **Category:** bug · **Depends on:** none  
**Planned at:** `fe66c74`, 2026-12-13

## Why this matters

Importing an object with `messages` should classify the same conversation as a session header followed by the same messages in JSONL. Dropping child metadata moves child loads into the main ranking and can put them into task comparisons. Dropping fork metadata can count copied history again.

## Current state and drift check

Start with `git diff --stat fe66c74..HEAD -- src/files.ts src/scan.ts test/multi-agent.test.ts test/scan.test.ts`. Check the following anchors against changed and locally edited files.

- `src/files.ts:29-42`: arrays pass through. For `if (Array.isArray(row.messages))` the reconstructed header includes `provider: row.provider_key ?? row.provider,` and `timestamp: row.startTime ?? row.timestamp ?? row.createdAt, model: row.model` but omits ancestry.
- `src/transcript.ts:205-209`: `if (row.isSidechain || meta.forkTrigger === 'task' || object(meta.source).subagent) nested = true;`. `agentId` can override the session ID for a sidechain. `src/parse.ts:202-203` uses `forkedAt`, `parentSession`, `branchOf` and `forkTrigger` to skip copied records.
- `src/report.ts:189`: `if (session.subagent) continue;` excludes children from main task outcomes and activity. Agent totals still include them. `src/scan.ts:211` uses stamp version `4` at this revision.

## Scope and workflow

Edit only the drift-check paths and the 002 row in `plans/README.md`. Keep discovery roots, ownership, the default OMP JSONL reader, public JSON and metric rules unchanged. A transcript can never supply scan roots. Work on a branch from `main`. No commit, push or release without approval. Suggested subject: `fix: retain ancestry in wrapped transcript imports`.

## Steps and test plan

Use synthetic files only. Complete the edits before running the gates below.

1. Use `await using local = await fixture();` and `local.put` from `test/multi-agent.test.ts:21-53`. For a single named agent such as `pi`, import one file at a time from separate temporary directories with `explicit: true`, separate source roots, `roots: []` and a temporary database. Use matching session ID, project, timestamps and message sequence for a JSON object, JSON array and JSONL. Never scan two copies in the same invocation: deduplication would hide the error. **Gate:** `bun test test/multi-agent.test.ts` exits 0. For each of `forkTrigger: 'task'`, `isSidechain: true` with an `agentId`, and `source.subagent`, assert the same ID, one verified child load, zero main sessions, zero active main loads and zero coverage tasks. Without a child marker expect one main session and one task.
2. In `records`, forward only the recognized child and fork fields alongside the existing normalized header. Pass only the required `subagent` member of `source`. Keep `messages` separate, preserve original field types and absent values, and leave ID validation to `parseTranscript`. Do not spread the input object into the synthetic session. Add a Pi-style `forkedAt` fixture with real entry IDs and parents, patterned on `test/transcript.test.ts:80-88`: one inherited prompt, one new prompt, only the latter counts. Also test a parent with an earlier copied timestamp and no `forkedAt`. **Gate:** `bun test test/transcript.test.ts test/formats.test.ts test/databases.test.ts test/parse.test.ts test/agents.test.ts` exits 0; the fork fixtures in the multi-agent gate agree across formats.
3. Advance the current extraction version in `src/scan.ts` by one, without changing scope, file stamps or journal invalidation. Seed previous-version facts in the existing `test/scan.test.ts` regression. Assert warm and fresh imports agree and raw messages and paths are absent from cache facts and report, as in `test/multi-agent.test.ts:53-60`. **Gate:** `bun test test/scan.test.ts test/report.test.ts test/activity.test.ts` and `bun run check` exit 0.

## Done criteria

- [ ] Every gate passes, including child, parent, copied-history and warm-cache cases. All formats yield the expected counts, not merely equal empty results.
- [ ] Mark 002 DONE in `plans/README.md` unless the reviewer owns status.

## STOP conditions and maintenance

Stop if the decoder contract changed, a fixture needs a new attribution rule, any unrelated file must change, or a gate fails again after correction. An advanced numeric stamp is expected; use the next unused version. Keep this format parity test when adding new recognized header fields. Never cache the header itself.
