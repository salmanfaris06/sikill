# Plan 006: Keep readable sessions when an independent archive fails

**Priority:** P2 · **Effort:** M · **Risk:** MED · **Category:** bug · **Depends on:** none  
**Planned at:** `fe66c74`, 2026-12-13

## Why this matters

A bad OpenClaw archive digest or undecodable Zed thread rejects the entire database read. Even sessions already collected from other rows never reach the report. Keep valid evidence, warn about skipped records and leave the source database intact.

## Current state and drift check

Run `git diff --stat fe66c74..HEAD -- src/databases.ts src/scan.ts test/databases.test.ts test/multi-agent.test.ts docs/architecture.md`. Compare affected hunks and local edits to these anchors.

- `src/databases.ts:19-29,314-325` validates encoding, size and archive digest. `throw new SyntaxError('Invalid transcript archive digest.');` runs lazily while consuming the generator. `json()` returns `null` on invalid JSON, which is separate from a decode exception.
- `src/databases.ts:431-456,472-489,546-547` accumulates `const sessions: Session[] = [];` then returns only after the loops finish. `await parse(row.session_id, archive(row), { timestamp: row.created_at });` and the Zed thread decode have no per-record error boundary. The database is opened read-only and closed in `finally`.
- `src/scan.ts:97-100,205-207,258-262`: `sessions = await databaseSessions(agent.id, file, signal);` precedes inclusion. The existing `warn(agent)` increments both agent and scan counts. Live SQLite always bypasses the file cache.

## Scope and workflow

Only edit the drift-check paths and your index row. Scope recovery to **independent OpenClaw archive rows and Zed thread payloads**. Do not change event sequencing for live streams, compound session assembly, cache stamps, other adapters, integrity checks, decompression limits, agent ownership or JSON shape. Preserve the existing file-level handling of SQLite and I/O failures. Work on a branch from `main`. No commit, push or release without approval. Suggested subject: `fix: retain readable sessions from partially damaged stores`.

## Steps and test plan

Complete edits before running gates. Use synthetic local databases only.

1. Extend the `fixture(create, check)` pattern in `test/databases.test.ts:20-38,128-181`. Build a live OpenClaw session, a good archive, a bad digest and a later good archive with distinct IDs. Separately test damaged compressed bytes with a matching digest. For Zed place a bad compressed thread between two good threads. Assert the exact IDs and loads returned, not just the number of sessions. Compare source bytes before and after with the database closed. **Gate:** `bun test test/databases.test.ts` exits 0, including the existing valid, imported and cancelled cases.
2. Keep format errors local to the decoder or archive validation. For lazy archive consumption, catch only an explicitly identified record-format failure covering the awaited parse, or validate and decode before parsing and catch only that operation. Never suppress an unrelated parser error, iterator failure, SQL error or abort. Keep malformed individual JSON lines on their existing incomplete-session path. Reject the failed record without partial loads. Pass one warning per rejected record to `scan`, for example through a narrow callback using `warn(agent)`. Check references before changing the internal function signature. **Gate:** `bun test test/multi-agent.test.ts test/scan.test.ts` exits 0. Add a mixed-store scan asserting `observed`, the exact good load count, one warning per bad record in agent and report, no duplicate file warning, no payloads or paths in JSON. With only damaged records and no other source, expect `unreadable` rather than `observed`. Preserve `unrecognized` for a readable but unsupported store.
3. Document the boundary in `docs/architecture.md` under "Partial data and failures". Verify closure on success, error and cancellation. Keep fresh reads of live SQLite; no extraction stamp change is needed for these rows. **Gate:** `bun test test/transcript.test.ts test/formats.test.ts test/agents.test.ts` and `bun run check` exit 0. Confirm a cancelled scan still rejects and the read-only source remains unchanged.

## Done criteria

- [ ] All gates pass. A corrupt middle record cannot suppress valid sessions on either side. An invalid digest never contributes a load.
- [ ] The warning count and agent status reflect whether any readable evidence survived. Mark 006 DONE in `plans/README.md` unless a reviewer owns status.

## STOP conditions and maintenance

Stop on conflicting drift, a storage format that cannot isolate records safely, a need to change public fields, or a repeated gate failure. Do not broaden recovery to arbitrary exceptions or retry corrupted bytes. Future adapters need their own proven record boundary before using this policy.
