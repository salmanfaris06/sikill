# Plan 008: Design a useful explanation for Gather evidence

**Priority:** P2 · **Effort:** S for the design · **Risk:** LOW · **Category:** direction · **Depends on:** none for design  
**Planned at:** `fe66c74`, 2026-12-13

## Decision to make

Can the existing report explain why a skill lacks a recommendation, without storing new facts or implying that more activity guarantees a match? Deliver a worked decision table and two text layouts for review, not a product patch. The proposed change concerns the selected skill's Impact details, not the scan-wide empty dashboard.

## Current state and drift check

Run `git diff --stat fe66c74..HEAD -- src/impact-view.ts src/impact.ts src/report.ts src/model.ts test/impact-view.test.ts test/report.test.ts docs/metrics.md`. Read changes together with local edits. A different ordering of review details is compatible; a change in the following contracts requires re-evaluation.

- `src/impact-view.ts:15-20` has one generic reason: `insufficient: 'No exact comparison has at least 10 measured tasks in each group for the same indicator.',`. `src/impact-view.ts:145-166` separately renders coverage, eligibility and comparisons.
- `src/impact.ts:100-119`: `if (c.match !== 'exact' || c.withSkill.known < 10 || c.baseline.known < 10) continue;`. Only an exact group with enough measured outcomes on **both** sides can affect a recommendation. Similar and exploratory data do not qualify.
- `src/report.ts:56-71` compares one indicator within an agent, project, task type, model and fixed set of companions. `src/model.ts:50-87` gives `known`, `bad`, `unknown`, comparison match type and per-skill coverage. The aggregate `eligible` count is not a matched sample. A missing model cannot be distinguished reliably from an unknown project in these aggregates.
- `test/report.test.ts:85-112` has `expect(before.comparisons[0].baseline).toMatchObject({ known: 9, unknown: 1, bad: 4 });`. One unknown does not make ten measurements.

## Scope and workflow

On a branch from `main`, append the reviewed design evidence **only to this plan** and update its index row. Keep the product, documentation, JSON, thresholds, dependencies and cache unchanged. Do not commit, push or publish without approval. Suggested subject: `docs: specify evidence-gap explanations`. Use English for terminal copy. Do not read real history.

## Steps and test plan

1. Check that `bun test test/report.test.ts test/activity.test.ts` exits 0 on the target revision. Trace the existing 9-versus-10 case and the large exploratory difference without an exact match. For `recommendation === 'insufficient'` propose the following priority order. Use one explanation, not a stack of warnings.

   | Condition, first match wins | Proposed explanation or content |
   | --- | --- |
   | `tasks === 0` | No qualifying tasks with this skill in this selection. |
   | `observed === 0` | No measured outcomes. Show the incomplete-task count if positive. |
   | `eligible === 0` | No measured tasks have all grouping details. Do not guess which field is missing. |
   | No exact comparison in the report | No exact comparison recorded. Explain that companion skills must match. |
   | Exact comparison below threshold | Identify one indicator and group. Show both measured counts against 10, with and without the skill. |

   If an exact group exists, prefer the one with the smallest combined shortfall `max(0, 10 - withKnown) + max(0, 10 - withoutKnown)`. Break ties by report order. Do not pool groups or select by adverse rate. Never turn an unknown outcome into a pass or a sample. A `10/10` versus `9/10` label here means **sample progress**, not success; prefer words such as `Measured: 10 with, 9 without. Need 10 each.`
2. Produce compact English text layouts for the last two cases at 80×24 and 36×11. Keep the action first, the reason next and the controls visible. Use the `writer`/`wrap` convention of `src/impact-view.ts:58-62`, not UTF-16 string length. Annotate the available body widths (78 and 34 terminal cells). **Gate:** `bun test test/impact-view.test.ts test/tui.test.ts` exits 0 for the current controls. Independently check proposed text using `bun -e 'console.log(Bun.stringWidth(process.argv.at(-1)))' 'Measured: 10 with, 9 without.'` for each literal line, substituting that line. Each line fits its stated width. Existing tests do not validate an unimplemented layout.
3. Record a go/no-go decision. **Gate:** `bun run check` exits 0. Attach a matrix of expected outputs for all five cases, plus 9/10 with one unknown, 10/10 per side, two unrelated 5/10 groups, similar-only, and two competing exact groups. At 10 measured on both sides the current recommendation must replace the gap message. State how a future `test/impact-view.test.ts` fixture and `test/tui.test.ts` key sequence `3`, Enter, Esc would check both sizes. Use `bun test test/impact-view.test.ts test/tui.test.ts test/report.test.ts` as the future implementation gate.

## Done criteria

- [ ] The design records all cases, deterministic tie-breaking, two terminal sizes, width results and the decision. Each displayed value maps to an existing field. All current baseline gates pass.
- [ ] No product files changed. Mark 008 DONE for the design only in `plans/README.md`, unless a reviewer owns status. A build requires a separate decision.

## STOP conditions and maintenance

Stop and report a no-go if explaining a cause needs new private data, grouping rules differ from the excerpts, a baseline gate remains red, or the layout requires an unrelated UI change. Revisit the language if the threshold or comparison unit changes. If the opening review evidence also changes, review both layouts together before implementing this design.

## Decision: go for a separate UI change

The existing report can describe the missing evidence. It cannot explain why a particular task lacks a model or project, or predict how many more sessions will produce a match. Keep the recommendation from `finishImpact`. Replace only the reason for `insufficient` in Impact details. No change to scoring, JSON or stored facts.

### Decision table

Read `row.impact` for the selected skill, not `report.coverage`. Stop at the first matching row. Counts in the examples below are measured tasks, with the skill first and without it second.

| Input | Expected opening after the action |
| --- | --- |
| `tasks = 0` even though a load exists | No qualifying tasks with this skill in this selection. |
| `tasks = 3`, `observed = 0`, `incomplete = 2` | No measured outcomes. 2 tasks came from incomplete sessions. Omit the second sentence when `incomplete = 0`. |
| `observed = 2`, `eligible = 0` | No measured tasks have all grouping details. |
| `eligible > 0`, no exact comparison, exploratory difference +100 points | No exact comparison recorded. Companion skills must match. |
| Only a similar comparison, 10 and 10 | Same no-exact message. Routine companions still differ. |
| Exact test results, 7 and 8 | Measured: 7 with, 8 without. Need 10 each. |
| Exact test results, 10 and 9, one unknown without | Measured: 10 with, 9 without. Need 10 each. The unknown does not count. |
| Exact test results, 10 and 10 | No gap message. With 6 versus 4 failures, show Review (+20 points). With 5 versus 4, show Keep for now (+10 points), assuming no other signal. |
| Two projects, each 5 and 10 | Show the first project's 5 and 10. Do not add the two sets of five. |
| Exact A: 13 and 7, exact B: 9 and 9 | Show B. Its shortfall is 2, compared with 3 for A. |
| Exact A: 10 and 8, exact B: 9 and 9 | Show A. Both lack two measurements. Report order breaks the tie. |

For the last branch, scan `row.comparisons` in order. Consider only `match === 'exact'`. Minimize `max(0, 10 - withSkill.known) + max(0, 10 - baseline.known)`. Replace the candidate only on a strictly smaller sum. Use neither `bad` nor `delta` to select it. Label the group with `indicator`, `project`, `kind`, `model`, `agent` (default `omp`) and `companions`. Use the existing display labels and `wrap`. Keep session references out of the explanation.

The boundary fixture in `test/report.test.ts` has 6 failures in 10 measured tasks versus 4 in 9, plus one unknown. Adding a measured pass to the baseline makes the difference 60% minus 40%. In the exploratory fixture, 12 tasks with two skills and 12 with a different skill give a 100-point difference, but removing the selected skill does not reproduce the baseline's companions.

### Layouts for review

These excerpts show the opening and the fixed controls, not entire frames. Keep the scope, title, source and scroll range in the existing dashboard. Show the action and reason together before averages, as for Review. Long group labels can wrap below the counts. `Bun.stringWidth` measured each literal line, including the controls.

**80×24, 78 body cells.** No exact match (widest line: 58 cells):

```text
○ Gather evidence
No exact comparison recorded. Companion skills must match.
↑↓ scroll  PgUp/PgDn  Home/End
t trend  Esc back  q quit
```

Closest exact match (44 cells):

```text
○ Gather evidence
Exact · Test results · a · Bug fix · m · omp
Measured: 10 with, 9 without. Need 10 each.
Companion skills: none
↑↓ scroll  PgUp/PgDn  Home/End
t trend  Esc back  q quit
```

**36×11, 34 body cells.** No exact match (29 cells):

```text
○ Gather evidence
No exact comparison recorded.
Companion skills must match.
↑↓ scroll
t trend  Esc back  q quit
```

Closest exact match (29 cells):

```text
○ Gather evidence
Exact · Test results · a
Measured: 10 with, 9 without.
Need 10 each.
Bug fix · m · omp
Companion skills: none
↑↓ scroll
t trend  Esc back  q quit
```

### Future implementation gate

In `test/impact-view.test.ts`, feed the table cases to `impactDetails` at 78 and 34 cells. Check one explanation, the selected group's identity, both counts and the absence of session IDs. In `test/tui.test.ts`, select the skill with `3`, press `Enter`, check the first reason and footer, then press `Esc` and verify the same selected source. Repeat at both sizes with a wide project name. Run `bun test test/impact-view.test.ts test/tui.test.ts test/report.test.ts` and `bun run check`. Today's renderer tests cover navigation, not this proposed copy.
