# Plan 003: Show the evidence that triggered Review first

**Priority:** P1 · **Effort:** S · **Risk:** LOW · **Category:** UX · **Depends on:** none  
**Planned at:** `fe66c74`, 2026-12-13

## Why this matters

In the existing test case the exploratory test failure rate differs by −10 percentage points while the exact comparison differs by +20. Only the latter triggers Review. Today the user must scroll past task averages and exploratory results to see that comparison. A large synthetic example in `docs/tui/impact-details.png` has 534 lines.

## Current state and drift check

Run `git diff --stat fe66c74..HEAD -- src/impact-view.ts test/impact-view.test.ts test/tui.test.ts DESIGN.md`. Inspect affected hunks and local edits against these anchors.

- `src/impact-view.ts:135-166`: `add(reasons[recommendation]);` precedes `metrics(data, add);`. Later `for (const c of data.exploratory) comparison(c, add);` runs before `for (const c of row.comparisons) comparison(c, add);`.
- `src/report.ts:63-71,249-250`: `review: match === 'exact' && a.known >= 10 && b.known >= 10 && 5 * difference >= denominator,` and review rows sort first. `src/impact.ts:100-119` uses the same indicator in two distinct projects for `improve`. The first review in the array need not be one of those two.
- `test/impact-view.test.ts:61-82` has the opposite-sign case and `expect(text).not.toContain('private-session');`. Keep IDs out of this view. `src/dashboard.ts:207` routes Impact details separately from the Skills view.

## Scope and workflow

Edit only the drift-check paths and your status in `plans/README.md`. Keep scoring, JSON, cache, key bindings and Skills details unchanged. Use English UI text, existing `writer`/`wrap`, `result`, `points`, indicator names and tones. Preserve controls and units at 80×24 and 36×11. Work from `main` on a branch. Commit or push only with approval. Suggested subject: `fix(tui): lead impact details with exact evidence`.

## Steps and test plan

Complete edits before running these gates. Treat each summary as a description of association, not causation.

1. For `review`, replace the generic opening reason with the first triggering exact indicator and its actual adverse/measured counts, explicitly labelled with and without the skill, signed difference in percentage points and project. Use `c.review`, not the largest absolute delta. Keep the action visible. For `improve`, find a triggering pair with the same indicator and distinct project IDs, even when a different indicator comes first. Label both projects and keep the comparisons separate. Do not pool scores. Keep the non-review branches intact. **Gate:** `bun test test/impact-view.test.ts` exits 0. Assert the test fixture shows 3/10 versus 2/20 and +20 before −10 and before averages. Test a distracting first review, repeated project, and two qualifying projects. No private references appear.
2. Put the exact/similar comparison section before exploratory details, keeping the scope, companion sets, unknowns and causation caveat. Avoid printing the same full comparison twice: the opening reason is compact, the comparison below carries its full context. Record the reading order in `DESIGN.md`. Use `test/tui.test.ts:309-334` as the renderer pattern (`const filtered = await ui.frame('3', 'f');`). **Gate:** `bun test test/tui.test.ts test/view.test.ts test/report.test.ts` exits 0. At both sizes, assert `3`, `f`, Enter shows the trigger before exploratory data; scrolling reaches the full details; Esc returns to the filtered selection. Long labels must wrap within the cell width.
3. Run `bun run check` (exit 0). Inspect those keys in a PTY at 80×24 and 36×11. Use a synthetic `GetReport` based on the 20-session test fixture with `runTui` from `src/tui.tsx`, never the default scanner. Record a redacted frame at each size. At 80×24 the initial frame must show the indicator, both counts and signed difference. At 36×11 the action and start of its evidence must precede secondary measures and the footer must remain visible.

## Done criteria

- [ ] All automated gates exit 0, both terminal sizes retain selection and the opposite-sign fixture leads with the correct exact comparison.
- [ ] Mark 003 DONE in `plans/README.md` unless the reviewer owns the index.

## STOP conditions and maintenance

Stop if the report no longer identifies triggering comparisons, explaining `improve` would require changing the recommendation, another file is needed, or a gate fails twice. Do not infer a cause from an association. Keep a conflicting exploratory result in the regression fixture whenever the layout changes.
