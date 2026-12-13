# Plan 004: Keep private error details off both terminal surfaces

**Priority:** P1 · **Effort:** S · **Risk:** LOW · **Category:** privacy · **Depends on:** none  
**Planned at:** `fe66c74`, 2026-12-13

## Why this matters

A filesystem error can contain an absolute path. The CLI generally hides unexpected errors, but the interactive dashboard renders their messages. A screenshot of a failed scan can therefore contain private information. Users still need to know which scope failed and how to retry.

## Current state and drift check

Run `git diff --stat fe66c74..HEAD -- src/cli.ts src/tui.tsx src/diagnostics.ts test/multi-agent.test.ts test/tui.test.ts`. Inspect changed hunks and local edits against the following.

- `src/tui.tsx:319-334` assigns `error = cause instanceof Error ? cause.message : String(cause);`. `src/tui.tsx:149-154` then renders `wrap(error!, width)` with a separate scope header. `wrap` removes terminal controls, not paths.
- `src/cli.ts:104-108` uses `const safe = /^(Unknown agent\.|Use --sessions |Cannot read the session directory\.)/.test(message);`. A prefix match is not a guarantee that the remainder is safe. `src/cli.ts:55,59` and `src/scan.ts:157` define the three fixed diagnostics.
- `test/tui.test.ts:445-469` uses `if (calls === 3) throw new Error('Permission denied');` to test retry. `test/multi-agent.test.ts:219-248` checks exit status and keeps temporary paths out of stderr.

## Scope and workflow

Only edit the drift-check paths and row 004 in `plans/README.md`. `src/diagnostics.ts` is a new side-effect-free module if needed. Do not import the CLI entry point from the TUI. Preserve scan behavior, exit codes, report fields, cache, project labels and input handling. Work on a branch from `main`; keep other edits. Commit and push require separate approval. Suggested subject: `fix: redact unexpected scan errors in the dashboard`.

## Steps and test plan

Use synthetic markers and temporary paths only. Complete edits before running gates.

1. Use one pure formatter accepting `unknown` for both consumers. Allow only exact, fixed product messages for unknown agent, invalid session scope and unreadable explicit session root. Return the existing fixed fallback for everything else, including non-Error rejections. Do not interpolate inputs, stack traces, system messages or suffixes. Keep `Sikill:` on stderr and the separately computed target scope in the TUI. **Gate:** `bun run check` exits 0. `bun run start --help` exits 0 and lists `--sessions`, `--skills` and `--db` without scanning.
2. In `test/multi-agent.test.ts`, reuse `await using local = await fixture();` and the CLI test's `Bun.spawnSync` pattern. Always provide temporary `--sessions`, `--skills`, `--db`. Test invalid agent and two-agent import errors plus a cache path whose parent is an ordinary file. Check exact publicly safe text, exit 1, empty stdout and no temporary path on stderr. **Gate:** `bun test test/multi-agent.test.ts test/scan.test.ts` exits 0, including successful JSON imports.
3. Exercise a rejected initial load, a failed refresh and a failed period change with `terminal(get)` from `test/tui.test.ts:21-33`. Use a path-bearing error, a string rejection and an error beginning with a permitted sentence followed by a synthetic private suffix. Also test an exact safe message. At 80×24 and 36×11 assert no private marker survives, retry targets the requested scope, Esc restores the previous report when available, and quit remains possible. **Gate:** `bun test test/tui.test.ts test/view.test.ts` exits 0. Inspect `r`, Esc and `q` at both sizes with a synthetic `GetReport` passed to `runTui`, not real discovery. Capture only safe frames.

## Done criteria

- [ ] All gates pass and the positive and negative cases distinguish exact safe text from an unsafe extension of that text.
- [ ] Both PTY sizes preserve recovery actions. Mark 004 DONE in `plans/README.md` unless the reviewer owns the index.

## STOP conditions and maintenance

Stop if diagnostics now use a different mechanism, a new public error contract is needed, a change exceeds scope or a gate fails again after correction. Treat additional safe messages as explicit product copy. Add a test before admitting each one. Never rely on finding every possible private path with a regular expression.
