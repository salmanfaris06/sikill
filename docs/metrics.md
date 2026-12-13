# Metrics reference

Use **Skills → Main** (`2`) to see how often a skill loaded across sessions. Use **Impact** (`3`) to see what happened on tasks that loaded it. A load shows that instructions entered context. The log cannot tell you whether the agent followed them or whether they caused an outcome.

This page describes the current report. The [glossary](../CONTEXT.md) defines the terms. The [research notes](research/penggunaan-dan-dampak-skill.md) also describe proposals. For example, Sikill counts loads but does not score whether a skill was applied.

## Period and project

The dashboard starts with all projects and 30 days. Press `d` for 7, 30 or 90 days, or all history. Press `p` to select a project. Search (`/`) narrows the list without changing the report totals. `--json` always reports 30 days across all projects.

- A 7-day period starts at local midnight six days ago and ends at report time, inclusive. All history removes the lower bound. Future loads never count.
- A project ID combines the working directory's final name with a hash of its normalized path. Use the full ID to distinguish directories with the same name. JSON `projects` lists projects from the scan, even those without loads in the period.
- Session IDs are scoped to the agent. OMP keeps its original IDs and uses the first copy in the project selection. Other agents use `agent:id` references. For overlapping non-OMP stores, Sikill keeps the copy with more verified loads, preferring complete evidence and then more tasks on ties.
- Sikill skips repeated entry IDs and copied history through the event marked by `forkedAt`, including that event. If the event is missing, Sikill cannot tell where the new work starts. It marks the session incomplete and excludes the unresolved history.
- OMP treats logs nested at least two directories below the session root as subagents. Other agents can use dated directories for main sessions. Sikill uses explicit subagent metadata and known child locations instead of applying OMP's depth rule to those agents.

## Agent status

`--agents --json` returns an array. The regular JSON report includes the same array as `agents`. Each entry has `id`, `name`, `status`, `files`, `sessions`, `loads` and `warnings`. These totals include subagents and dates outside the report period. `activity.sessions[].agent` identifies the source of a main session in the selected period.

For example, if a client has one load from last year and one subagent load today, `agents[].loads` is 2. Neither load contributes to the 30-day main chart. A file count is not a session count: multiple archives can represent one session, and a single database can hold many sessions.

| Status | Evidence |
| --- | --- |
| `observed` | At least one verified load. |
| `no-evidence` | A recognized session, but no verified load. |
| `usage-only` | A local usage mirror or ledger, without a recognized transcript. |
| `unrecognized` | A matching file without a supported session structure. |
| `unreadable` | A scan error with no readable source. |
| `not-found` | No matching local data for this agent. |

A source can have both verified loads and warnings. Check `warnings` even when the status is `observed`. Zero verified loads do not prove the agent used no skills. [Import a transcript](../README.md#local-agents-and-imports) if you have more detailed records.

## Skill identity and loads

Ranking uses the skill name, including its namespace. Comparisons use `(name, source)`. A known source ID combines a provider label with a hash of the normalized `SKILL.md` path, not its contents. Editing the file in place does not identify a new version. Sikill resolves aliases it finds in the current inventory. `?` means the log did not establish a file path. Sikill does not infer one from a matching name.

Each accepted load increments one counter in `via`:

| Method | Evidence in the log |
| --- | --- |
| `command` | A user-attributed `skill-prompt` with a name, path and instructions. Typing `/skill:name` alone does not count. |
| `read` | A successful `read` of the main instructions through `skill://` or a `SKILL.md` path. The result must match the call on the same branch. The result time is the load time. |
| `autoload` | A hidden subagent `skill-prompt` with instructions and no user attribution. |
| `unknown` | A valid prompt, an explicit delivery with instructions or a completed skill tool with instructions, without a known delivery method. This is independent of an unknown source. |

A path on a tool card, a directory listing or a request to use a skill does not show that the instructions arrived. Sikill excludes entries marked out of context and rejects failed, partial, pruned, truncated or conflicting reads. An imported `skill_loaded` event with `[content omitted]` or `[output truncated]` instead of instructions does not count, even without an error flag.

### Unobserved and JSON `unused`

The inventory covers the current scan, not past installations. It excludes skills marked `enabled: false` and counts a resolved file once. A project selection includes global inventory entries and entries for that project. Both main and subagent loads count as observations.

- JSON `unused` lists inventory entries without a matching source in the selection. A known source matches even if the recorded name differs. A load with source `?` cannot establish which installed file loaded.
- **Skills → Unobserved** (`2`, then `Shift+Tab`) starts with `unused`, hides every name seen in any load, then groups remaining sources by name. Overview counts these names. Press `Enter` to see the sources.

If two sources provide `audit` and only one loaded, `unused` lists the other. Unobserved shows neither. If the only `audit` load has source `?`, both files remain in `unused` but the dashboard still hides the name.

## Sessions and activity

`mainSessions` counts distinct main sessions with at least one in-period load. `main` and `subagents` each rank names by distinct sessions, then loads, then name. Only main sessions contribute to `activity`, task outcomes and comparisons.

Each row's `sources[]` lists the contributing installations with their full `source` IDs, `sessions` and `loads`. Loading two installations of A in one task counts as two loads, one session and one task for A. That session is not `shared` unless another name also loaded. Each source can include the same session or task, so do not sum their session counts or task evidence.

| Field | What it counts |
| --- | --- |
| `sessions`, `refs` | Distinct sessions that loaded the skill and their IDs. |
| `loads` | Every accepted load, including repeats. |
| `shared` | Sessions that also loaded a different skill in the period, even on another task. |
| Skill `daily` and Trend (`t`) | Distinct sessions per local date for that skill. |
| `activity.total`, `activity.daily[].hours` | Main loads across the period and by local hour, 0 through 23. |
| `activity.projects`, `activity.sessions` | Projects ranked by loads and sessions ordered by latest load. `first` and `last` are in-period load times in Unix milliseconds. |

Five loads of A in one session across two dates count as five loads, one ranking session and one session on each date. Adding daily session counts would overstate the period total.

`activeDays` counts dates with a main load. `streak` counts consecutive active dates ending today. It is zero if today is empty. `longest` is the longest run in the selection. `peakHour` is the busiest local hour by loads, earliest on a tie, or `null` without loads. Fixed periods include empty dates. All-history activity starts on the first main load and has no dates if there are none.

With at least 10 active main sessions, a skill is `routine` if `sessions / mainSessions` is at least 80%. The rest are `specific`. Eight of ten qualifies, regardless of repeated loads. Below ten, `category` is `null`. Subagents never receive a category.

## Tasks, pairs and combinations

A user request or user-attributed skill prompt starts a task. Sikill uses the request or command arguments, not the skill instructions, to identify a bug fix, feature, review or documentation task. Ambiguous or unrecognized requests have no known type. Synthetic messages and instructions from a parent agent do not start user tasks. Recognized feedback after an answer stays with the task.

For a task with loads, **all** its loads must fall in the period. A task that starts before the period can qualify. If A loaded before the cutoff and B after, B counts in Ranking but the task contributes no impact or pairs. A load outside an identifiable task also counts only toward usage.

Patterns groups loads by skill name across all sources, including `?`. Loading A from two sources in one task does not create an A+A pair. Press `Enter` to see which sources contributed to a row.

- **Patterns → Pairs** (`5`) counts each unordered pair of names once per task. Press `f` to exclude routine names. This filter uses the same category as Skills and requires at least 10 active main sessions. Similar comparisons in Impact use each installation's own category.
- **Patterns → Combinations** (`5`, then `Tab`) counts the complete set of two or more distinct names once per task. A, B, A, C gives three pairs and one combination, A+B+C. A and B on separate tasks give no pair.

`pairs[].evidence` includes tasks with additional skills. `combinations[].evidence` covers only the full set shown. `tasks` counts tasks, while `refs` lists distinct session IDs. Several tasks can share a reference.

In both JSON lists, each `skills[]` entry has a `name` and a `sources` array instead of a single `source`. The array contains only the source IDs observed for that name in tasks counted by that row. `hasRoutine` uses the combined session share for each name.

## Outcome coverage

`coverage.tasks` counts qualifying main tasks with loads once each. `main[].impact` counts outcomes and task metrics once per distinct name. `main[].sources[].evidence` counts outcomes for tasks that loaded that installation. Do not sum skill rows to reconstruct coverage.

| Field | Meaning |
| --- | --- |
| `incomplete` | Tasks from incomplete sessions. They remain in `tasks` but supply no outcomes, task metrics or comparisons. |
| `observed` | Tasks with at least one known indicator. Coverage is `observed / tasks`. |
| `eligible` | Observed tasks with a known project, one recognized task type and one consistent model. A matching baseline is not required. |
| `main[].unassessed` | The skill's `impact.tasks` minus `impact.eligible`. |
| `outcomes[indicator]` | `bad` adverse tasks out of `known` measured tasks for this indicator. Unknown count is `tasks - known`. |

For example, 3 observed tasks out of 5 give 60% coverage. If only 2 have readable test summaries and 1 failed, the adverse test rate is 1/2 (50%). The other 3 test results are unknown. No measurements means no rate, not 0%.

### What qualifies as an outcome

A check must start and finish in the same task with the same set of installations. Adding a new `(name, source)` clears earlier outcomes, checks, retries and recoveries. Reloading an installation already in the set preserves them.

For example, a task loads `audit`, passes a test, then loads `audit` through a symbolic link to the same file. Both loads count and the test result stays. If the link points to a different installation, both loads still count, but the task needs a new test result. The ranking still has one row for `audit`.

Sikill recognizes selected standalone Bash commands. Compound commands such as `bun test && bun run build`, named services and results still running in the background do not qualify.

| Indicator | Evidence |
| --- | --- |
| `testCommand`, `lint`, `typecheck`, `build` | Last completed command of each kind. A tool error, timeout or nonzero exit code is adverse. |
| `tests` | Only the last completed test command counts. If any suite reports a failure, the command's test result is adverse, even if later suites pass. A pass requires at least one passing test and a summary showing zero failures. Missing or unusable output clears the earlier result. |
| `correction` | Explicit English or Indonesian feedback on the previous answer. A correction is adverse and takes precedence over later approval. Silence or a new request is not approval. |

A successful test command can leave `tests` unknown. For example, a summary with only skipped tests does not count as a pass. A reported suite failure counts even when the runner never reaches an individual test. A task with both lint and test results counts once in `observed`, but once in each indicator's denominator.

## Time, cost and checks

Each `main[].impact.metrics` entry has its own `total` and `known` task count. The dashboard shows `total / known`. A measured zero counts. If `known` is zero, the average is unavailable. A task need not have a known outcome to supply a metric.

- `tokens` and `cost` cover assistant replies across the whole task. Sikill uses total tokens when available, otherwise input, output and reported cache reads and writes. A directly linked usage record can fill missing values. If a reply still lacks a value, that task's total for that metric is unknown.
- OpenCode can split one reply into several parts. Sikill counts that message's usage once, even if another message appears between its parts. A standalone tool call does not count as another assistant reply.
- `durationMs` runs from the request to the last recorded assistant or matched tool activity. `toolCalls` counts calls, not only successful results. These measures describe the whole task, not an individual skill's share.
- `checks` counts completed checks after the final skill set loaded. A `retry` starts after a failure of the same kind, not in parallel before that failure. `retries` counts completed retries. `recoveries` counts successful retries that replace a failure.

Top-level `cost` and `durationMs` sum available **whole-session** values for main sessions with an in-period load or task start. They can include earlier activity and sessions without loads. Session cost sums recorded cost entries, while task cost fills gaps per reply. The totals need not agree.

## Comparisons

Sikill keeps agent, project, task type, model and indicator fixed. Within each cohort it compares tasks with the skill against a baseline without it. A task with no loads can enter a baseline only if it starts in the period and before the session's first recorded load, or if the session has no loads. A later task may still use instructions already in context. No-load tasks do not increase `coverage.tasks`.

| Comparison | Baseline for B in A+B |
| --- | --- |
| Exact | A alone. For B alone, the exact baseline has no loads. |
| Similar | Only routine companions may differ. If A is routine, a task with no loads can be similar. |
| No match (`unmatched`) | Neither an exact nor a similar group exists. |
| Exploratory | All tasks in the cohort without B, regardless of companions. The group with B also pools all companion sets. |

`main[].sources[].comparisons` records `companions`, `controlSkills` and evidence for `withSkill` and `baseline`. Each side counts `bad`, `known` and `unknown` tasks. Its `refs` identify sessions with measurements for that indicator, not individual tasks. `delta` is the adverse rate with the installation minus the baseline rate, in percentage points. If either side has no measurements, `delta` is `null`.

`main[].sources[].exploratory` shows pooled differences for one installation only when both sides have measurements. `combinations[].contrasts` keeps exact comparisons separate by source. Each comparison identifies the `omitted` installation and the matching `companions` by name and source.

## Recommendations

Only **exact** comparisons affect `main[].sources[].recommendation`. Each side must have at least 10 measured tasks for the same indicator in one comparison. A review requires an adverse rate at least 20 percentage points higher with the installation. Both thresholds are inclusive.

`main[].impact.recommendation` shows the highest priority among its sources: `improve`, `review`, `retain`, then `insufficient`. The first source carries that recommendation. Two sources with five measurements each cannot meet the ten-task threshold together. Reviews in different projects trigger `improve` only for the same source and indicator.

| Dashboard | JSON | Rule |
| --- | --- | --- |
| Gather evidence | `insufficient` | No exact comparison meets the sample requirement. |
| Keep for now | `retain` | At least one meets it, but none triggers review. |
| Review | `review` | At least one triggers review, without the cross-project signal below. |
| Prioritize fixes | `improve` | The same indicator triggers review in at least two different projects. |

For B, 4 failed tasks out of 10 with A+B versus 2 out of 10 with A gives 40% minus 20% = **+20 percentage points**. B enters **Impact → Needs review** (`3`, then `f`). If the baseline has 9 measured tasks and 1 unknown, that comparison cannot trigger review. A single-project filter cannot produce `improve`.

When exact comparisons exist, **Gather evidence** shows the one with the fewest missing measurements across both sides. Extra measurements on one side cannot fill a gap on the other. For example, 12 with and 7 without still need 3 without. A similar match cannot close that gap.

Both `review` and `improve` appear in Needs review. Open the details and inspect the referenced sessions before changing a skill. A harder task may prompt more loads. Matching the observed skill set does not control for difficulty. Sikill never disables a skill.

## Data gaps

`warnings` covers the entire scan, including read failures. An unrecognized file found during discovery can affect the agent's status without adding a warning. `incompleteSessions` counts distinct main and subagent sessions with an in-period load in the project selection and damaged or ambiguous evidence, such as broken message ancestry. Their verified loads still count.

The regular JSON report groups warnings in `diagnostics` by `agent` (agent ID, or `null` for the skill inventory) and `code`. Each group has a `count`, a short `issue`, the `impact` on the report and a suggested `action`. The counts sum to `warnings`, not to the number of affected sessions: one directory may contain many sessions. A clean scan returns `[]`. The groups contain no file paths, raw errors or transcript text. `--agents --json` skips the inventory and returns only the agent list.

For example, two archives with invalid checksums in one database add two warnings to one group. The [local inspector](../README.md#find-a-scan-warning) lists one location with a count of two. A third failure in the same database with a different cause appears in a separate group.

Sikill cannot date a load from a thread's last update alone. It excludes undated loads and skips comparisons for unknown projects. Missing logs, recent installations and unrecorded activity can all leave a skill unobserved.
