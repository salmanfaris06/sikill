# Contributing to Sikill

## Report a problem or suggest a feature

Search [existing issues](https://github.com/salmanfaris06/sikill/issues) first. If there's no match, [open an issue](https://github.com/salmanfaris06/sikill/issues/new/choose). For a bug, include the smallest synthetic example that reproduces it. For a feature, describe what you need to decide and what the current report misses.

For an installation problem, include the [launch command](README.md#run-with-npm-or-bun), operating system, CPU architecture and Node.js or Bun version. Append `--help` to check startup without scanning history. To compare a published version with local changes, use the [same isolated inputs](docs/development.md#try-the-published-cli) for both.

## Set up a change

1. Follow the [development guide](docs/development.md) on a branch from `main`. Check [repository constraints](AGENTS.md) before changing data handling.
2. Describe the expected result. For a metric, specify what counts once and which records qualify. Use the [project vocabulary](CONTEXT.md).
3. Keep the patch focused on that behavior. Add a regression test for a bug or a new edge case. Update the relevant [guide](docs/index.md) and CLI help when behavior changes.
4. Use a Conventional Commit title for application changes. Mention breaking changes and record migration steps under `## Unreleased` in the changelog. Leave the version and download links to the [release PR](docs/release.md#release-pull-requests).

## Isolate test data

Use the [isolated fixture](docs/development.md#isolate-test-data) for manual scans, including `--agents`. For discovery tests, pass a temporary home and explicit environment to `agentSources`, as in [the integration tests](test/multi-agent.test.ts). Never attach personal transcripts, databases or unredacted output to issues or pull requests.

## Verify the change

Run checks from the repository root after the last edit. For TypeScript changes, run `bun run check`. For behavior changes, run `bun test` with the affected test files, including tests of callers. Apply every matching row.

| Change | Evidence required |
| --- | --- |
| Agent discovery or attribution | Run `bun test test/agents.test.ts test/multi-agent.test.ts`. Check shared storage with and without `--agent`, duplicate session IDs, usage-only data and an isolated `--sessions` import. Update the [agent table](README.md#supported-agents) when a source changes. |
| Native transcript or database | Run `bun test test/transcript.test.ts test/formats.test.ts test/databases.test.ts`. Pair a confirmed load with a failed or incomplete example from the same format. Check the timestamp, task metrics and source database integrity. |
| Parsing or caching | Run `bun test test/parse.test.ts test/scan.test.ts`. When extraction changes, verify that an old entry is replaced for an unchanged log. [Compare cached and fresh reports](docs/development.md#compare-cached-and-fresh-reports) and check that private text stays out of both the cache and report. |
| Cache ownership or recovery | Use a temporary unrelated database and verify that Sikill rejects it without changing its tables. In a separate Sikill cache, check recovery from invalid session JSON and a changed [alias](CONTEXT.md#skills-and-sessions). |
| Counts or impact | Run `bun test test/report.test.ts test/activity.test.ts`. Calculate expected loads, unique sessions, and tasks separately. For recommendation changes, test both sides of the [decision thresholds](docs/metrics.md#recommendations), including unknown outcomes and non-exact matches. |
| Terminal | Run `bun test test/tui.test.ts` and the affected view or chart tests. Exercise the changed keys at 80×24 and 36×11 in an interactive terminal. Check selection and counts, then verify that [hidden controls](DESIGN.md#interaction-and-states) stay inactive below the minimum size. |
| Names or filters | Check two same-name projects and two sources of one skill. Verify that the correct IDs survive filtering and JSON export. Unobserved lists a name once, and only if neither main sessions nor subagents loaded it in scope. |
| CLI or JSON | Compare `bun run start --help` with the documented flags. Parse stdout from `--json` using isolated fixtures and assert the affected values. Check the exit status on invalid input. |
| Scan diagnostics | Run `bun test test/scan.test.ts test/multi-agent.test.ts test/tui.test.ts`. Check the [synthetic warning](docs/development.md#inspect-a-synthetic-warning), including a rescan after a fix. Keep local paths out of reports, the cache and shared screenshots. |
| Packaging | Run `bun run build` and `bun run smoke`. For npm distribution, run the [isolated package check](docs/release.md#npm-distribution) with `bun run smoke:npm`. For native dependencies, verify the [platform matrix](.github/workflows/native.yml) before merging. |
| Documentation only | Resolve changed links and anchors. Check command examples against `package.json` or CLI help. Skip unrelated builds and tests. Changes to the root README on `main` trigger a [launcher patch on npm](docs/release.md#automatic-npm-readme-publishing) if the published README differs. |

## Open a pull request

Target `main`. Exclude unrelated edits, logs, databases, and `dist/` artifacts. Use the [pull request template](.github/PULL_REQUEST_TEMPLATE.md) to describe the problem and any change to JSON, cached facts or counting rules.

### Evidence

Label each result so a reviewer can tell what you verified:

| Label | Include |
| --- | --- |
| Measured | The command or key sequence, expected result and relevant output from this branch. |
| Inferred | The measured result and the reasoning behind the conclusion. |
| Unverified | What you could not check, why, and how someone else can check it. |

For fixes, show the same case before and after. For terminal changes, include the terminal size and a screenshot or text capture with synthetic data. For performance claims, compare the same workload on the same machine and state whether the cache was warm. A successful type check alone doesn't demonstrate behavior.

## Review a pull request

1. Trace each changed value through the affected outputs. For a fix, check that the regression case fails before the fix and passes afterward. For a new metric, calculate the expected result from the fixture independently of the implementation.
2. Report findings in severity order. Give `file:line`, the triggering input, the observed impact, and the expected result for each finding.
3. Request changes for privacy leaks, incorrect counts, unannounced compatibility breaks, or missing evidence for changed behavior. Separate optional suggestions from blockers. If no blockers remain, state what you verified and what remains untested.
