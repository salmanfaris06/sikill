# Sikill: skill usage and quality signals in OMP

> [!NOTE]
> This study describes the original OMP use case. Its proposed signals are not the current reporting contract. See [supported agents](../../README.md#supported-agents) and [counting rules](../metrics.md) for the implementation.

Sikill helps individual users decide which skills to keep, improve, or disable. **Count usage by session. Compare quality by task.** OMP history can show what happened after a skill's instructions loaded. It can't establish that the skill caused the outcome.

## Findings from primary sources

### What Sikill can learn from Tokscale

Tokscale has a separate reader for each client. For OMP, it [reads main sessions and subagent sessions separately](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/sessions/omp.rs#L1-L29) and extracts [`usage` data from assistant messages](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/sessions/pi.rs#L735-L745). In Codex, [two token records can represent a single response](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/sessions/codex.rs#L83-L86). Tokscale converts the records to a common format, [`UnifiedMessage`](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/sessions/mod.rs#L148-L187), then [summarizes tokens, messages, costs, and the source of each cost figure](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/COST_PROVENANCE.md#L3-L22).

Sikill can follow the same approach. Read each client's format, map equivalent events to common definitions, then remove duplicates before counting. The token count for a response doesn't tell us which skill influenced the outcome.

### Four levels of evidence

The [Agent Skills specification](https://agentskills.io/specification#progressive-disclosure) distinguishes metadata, the contents of `SKILL.md`, and supporting files. The [integration guide](https://agentskills.io/client-implementation/adding-skills-support#step-4-activate-skills) explains how a client can insert instructions directly without a read call.

| Proposed status | Minimum evidence | What this doesn't prove |
| --- | --- | --- |
| Available | The client allows the caller to use the skill in this session. | The user or model selected it. |
| Requested | The client recognized a user command or the agent requested the instructions. | The instructions loaded successfully. |
| Loaded | The client inserted the instructions into context or a tool returned them to context. Flag any truncation. | The agent followed the instructions. |
| Applied | An action or output meets a specific, verifiable rule. For example, a report cites evidence for each finding. | The skill caused an improvement. |

### Evidence of skill loads in OMP JSONL files

OMP stores sessions in [`~/.omp/agent/sessions/<encoded-cwd>/<timestamp>_<sessionId>.jsonl`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L39-L47) by default. A new file may start with a `title` line. Look for the [`type: "session"` header](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L65-L106) to get `id`, `version`, and `cwd`. The `session_init.skills` field [lists the skills a subagent can use](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L536-L538). It doesn't show whether their instructions loaded.

| Load mechanism | Evidence and counting rules |
| --- | --- |
| `/skill:<name>` | Look for [`type: "custom_message"`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/session/session-entries.ts#L545-L555) with [`customType: "skill-prompt"` and `attribution: "user"`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/session/transcript/messages.ts#L349-L352). Check that the message contains the instructions and both [`details.name` and `details.path`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/session/transcript/messages.ts#L111-L118). Ignore entries with `excludeFromContext: true`. The command text alone isn't enough. |
| `autoloadSkills` | [Subagents receive a `skill-prompt` with `display: false`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/task/executor.ts#L6387-L6399). Count instructions that enter context even if the client hides them. If the source is unclear, don't assume the user requested them. |
| `read` | In a `type: "message"` entry, look for a [`toolCall` block with `name: "read"`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/ai/src/types.ts#L1359-L1364) in the assistant's `message.content`. Match the block's `id` to the [`toolCallId` of a message with `message.role: "toolResult"`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/ai/src/types.ts#L1804-L1824) on the same branch. Check `toolName`, `isError: false`, the resolved target, and the contents of the result. [The role name in the file is not `tool_result`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L182-L213). |

For `read`, [`skill://<name>` points to `SKILL.md`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/skills.md#L194-L208). Also accept `skill://<name>/SKILL.md` or a direct path if it matches the identified skill's main file. Preserve [namespace prefixes in skill names](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/skills.md#L138-L149). [MCP can serve the same URI](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/skills.md#L236-L240). Don't fetch external resources again to identify them.

Check [`details.meta.source`, `resolvedPath`, and truncation markers](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/tools/read.md#L65-L84). Don't count directory listings, supporting files, failed results, or calls with no result. Mark the evidence as incomplete if the result contains only an excerpt, if OMP trimmed it and no other evidence remains, or if the file's identity is uncertain.

### Sessions, branches, and subagents

- [Each entry has an `id` and a `parentId`](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L112-L123). The `parentId` refers to an entry, not the parent session. [A branch can copy history to a new session ID](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L609-L619). Don't match a call to a result on a sibling branch just because the result has a later timestamp.
- [`parentSession` can be a path or an ID](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L104-L106). A `rewind`, `edit`, or `retry` can include `branchOf` and `forkedAt`. [Subagents that write session files](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/coding-agent/src/task/executor.ts#L5895-L5902) use `forkTrigger: "task"` and may record the parent session's path. File scans miss sessions that exist only in memory.

### Evidence of impact beyond session history

[Agent Skills](https://agentskills.io/skill-creation/evaluating-skills#spawning-runs) recommends starting each run with fresh context and identical inputs. [Anthropic's `skill-creator`](https://github.com/anthropics/skills/blob/c82f95bc9d46711013adb11f692bcd915f559ce0/skills/skill-creator/SKILL.md#L169-L234) compares runs with and without a new skill, or a revised skill against its previous version. Evaluators record evidence for each criterion, along with duration and token counts.

In [SkillsBench](https://arxiv.org/abs/2602.12670), researchers tested 87 tasks across 18 combinations of models and agent frameworks. With skills selected by the researchers, the average pass rate rose from 33.9% to 50.5% (+16.6 percentage points). A [reanalysis of the experimental data](https://arxiv.org/abs/2611.33943v2) found that the scoring method accounted for part of the difference. The small number of repeat runs also made it hard to detect regressions on individual tasks.

## Limits of the evidence

- **Tests.** [OMP uses `isError` to flag Bash command failures and timeouts](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/tools/bash.md#L95-L115). A successful command may omit `details.exitCode`. Starting a background process tells us nothing about its final outcome. A normal exit doesn't prove that any tests ran or that all tests passed.
- **Corrections.** [A message with `role: "user"` can also be synthetic or contain instructions from a parent agent](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/packages/ai/src/types.ts#L1563-L1581). The next human message may start a new task. A `retry` or `edit` marker doesn't explain why the user took that action. This metadata alone can't confirm that the user requested a correction.
- This research used only public sources. It didn't examine private sessions. Evidence of a load shows that OMP put instructions in context. It doesn't show whether the model provider processed them. [OMP can drop unmatched calls when restoring context](https://github.com/can1357/oh-my-pi/blob/d1666eedaad53f4ef7c332a536ae989bdd70c93b/docs/session.md#L623-L643).
- Comparing different tasks in session history can reveal associations only. Harder tasks may prompt more skill loads and take longer. The SkillsBench results don't predict the impact of an individual skill on a particular project.

## Agreed product decisions

These decisions came from interviews about the first release. The user chose the review thresholds. They aren't OMP standards or research findings.

### Personal reports in the terminal

The interactive dashboard reads local OMP history when you open it and when you request a refresh. It doesn't monitor files in the background. By default, it shows all projects over the last 30 days. You can select a project, switch to 7 days, 90 days, or all history, and open skill details and daily trends.

Process session contents on the user's device. Store only the metrics and local references needed to trace the evidence. Don't copy message contents, code, commands, or tool output into Sikill storage. Show time and cost separately from quality when the data is available. Don't assign the full cost of a task to each skill.

### Reading activity reports

- Press `o` to open Overview. The chart counts **loads** in local time. The ranking below it counts **unique sessions**. A session active on two days still counts once in the ranking for the period.
- Press `8` to open Daily. Select a date and press `Enter` to see hourly loads and the day's skills. Press `a` to open Stats for the calendar, hourly distribution, active days, and streaks of consecutive active days. The current streak must end today. If there's no activity today, the streak is zero. All counts reflect the selected period and project.
- In the calendar, use `[` and `]` to select a date. Press `Enter` for hourly details and `Esc` to go back. The trend view (`t`) includes days with no activity. The **Together** column counts only sessions that loaded at least two distinct skills during the period.
- Press `9` to open Projects, sorted by loads. Loads also determine the top skill in each project. Press `s` to open Sessions, which lists main sessions that loaded skills. Session details show only local identifiers, load times, and skill statistics.
- Press `m` to change the animation setting for the current run. Start Sikill with `--no-motion` to turn off animations at startup. Press `?` for help. Search (`/`) filters the list without changing totals for the period.

**Data coverage.** Scan warnings cover all projects and periods. Files that Sikill can't read or recognize as sessions can also trigger warnings. The incomplete session count includes only sessions with loads that match the filters, including subagent sessions. Duration and estimated cost in Help cover the full length of each main session with a task or load in the period. These figures can include activity before the period began.

Sikill expects OMP's default session directory structure. It treats files in subdirectories of the project directory as subagent sessions, as well as sessions with `forkTrigger: task`. Moving a main session to an archive directory under the project can change its classification. If several files share a session ID, Sikill uses the first copy it finds within the project filter.

### Usage ranking

- Count each distinct `(main session ID, skill identity)` pair once per period if there's evidence that the instructions loaded. Five loads in one session count as one session in Ranking and five loads in the details. Recount unique sessions across the entire period instead of adding up daily counts.
- Distinguish user requests, automatic loads, and agent reads when the source is clear. Show subagent statistics separately in Subagents. Exclude subagent loads from the main session ranking. Ignore history copied when a session branches.
- Support search by name. Keep separate statistics for skills with the same name but different sources. Mark unknown sources. Don't infer past locations from today's inventory.
- Match history against the inventory of currently installed skills. List skills with no evidence of a load during the selected period under Unobserved. A skill may be a recent installation, or its history may be incomplete.

### Quality by task

Use local rules that users can inspect to identify task types such as bug fixes, features, reviews, or documentation. Count pairs and complete combinations per main task. If a task loads A, B, A, then C, count three pairs (A+B, A+C, B+C) and one complete combination (A+B+C). Never combine loads from different tasks.

Under the active filters, a routine skill appears in at least 80% of main sessions that loaded any skill. All other skills are specific. If fewer than 10 such sessions qualify, don't assign either category. In the terminal, press `5` for all pairs (Pairs), `6` for pairs of two specific skills (Non-routine), and `7` for complete combinations (Combinations).

Count outcomes only after all skills in the combination have loaded on the same branch in the same task. Loading the same skill again doesn't erase earlier outcomes. Exclude mixed tasks, tasks with uncertain boundaries, and incomplete records from comparisons. Show how many tasks couldn't be assessed.

| Indicator | Evidence to count | Limits on interpretation |
| --- | --- | --- |
| Command status | Final status of the last completed command for each type of check. | A successful command doesn't prove that all tests passed. |
| Test results | Last readable test summary for that type of check. | Mark the outcome as "unknown" if the final result is missing or unclear. |
| User correction | The user explicitly identifies an error in a previous result for that task. | A new feature request isn't a correction. No correction doesn't imply approval. |

### Reading the Impact tab

Press `i`, select a skill, then press `Enter`. Press `d` to extend the period to 90 days or all history. The first time you open Impact after a refresh, Sikill rereads local session files to calculate task metrics. It leaves the OMP files unchanged.

**Evidence coverage** shows how many tasks have at least one readable outcome. The count above the list includes each main task once. A task that loaded A and B appears in the details for both skills. Don't add up skill rows to get the task total. Sikill includes a task only if all its skill loads fall within the period. Loads that Sikill can't match to a task still appear in Ranking.

- Tasks from incomplete sessions count toward the coverage denominator. They contribute no outcomes or efficiency metrics and don't enter comparisons.
- Outcomes from tasks with an unclear task type or model still appear in descriptive summaries. To form comparison groups, Sikill needs to know the project, task type, and model.
- Each indicator has its own denominator. For example, if tests passed on all 14 tasks with readable test results, that tells you nothing about the other 185 tasks with no test summary.
- Token counts, estimated cost, duration, and tool calls cover the entire task that loaded the skill. Duration runs from the request to the last recorded assistant or tool activity. Averages include only tasks with a known value. Reruns count checks of the same type after a failure, not code revisions. A recovery means the next check succeeded.

**Exploratory** comparisons group tasks by project, task type, and model. Within each group, Sikill compares tasks that loaded the skill with tasks that didn't. Other skills may differ. Sikill shows a difference only when both groups have results for the same indicator. A positive difference means the rate of adverse outcomes was higher on tasks that loaded the skill. Earlier loads in the same session may still influence later tasks. The difference doesn't establish causation.

Tabs `5` and `6` summarize outcomes for pairs, including tasks that loaded other skills. Tab `7` counts only complete combinations. When a match is available, the details compare the complete combination with the same combination minus one skill.

**Recommendations** use only Exact comparisons. Similar and Exploratory comparisons don't affect the recommendation.

| Recommendation | When it applies |
| --- | --- |
| Gather evidence | No single indicator has at least 10 measurable tasks in each group. |
| Keep for now | At least one comparison meets that sample size and none meets the review threshold. |
| Review | A comparison meets the threshold below. |
| Prioritize fixes | The same indicator triggers a review in at least two different projects. |

Check example tasks before changing a skill.

In `--json` output, see `coverage` for task totals, `main[].impact` for evidence by skill, and `pairs[].evidence` and `combinations[].evidence` for joint outcomes. When an Exact comparison is available, see `combinations[].contrasts`. For each metric, `metrics` gives the sum of the values (`total`) and the number of tasks with a known value (`known`). If `known` is zero, the average is unavailable.

### The Needs review list

Compare tasks with the **same project, task type, and model**. To assess B in A+B, the Exact comparison is A alone. For B alone, use tasks with no observed skill loads. If the only other differences involve routine skills, show the comparison separately as Similar, without a recommendation. Don't show a difference if either group lacks evidence. For each indicator, show the number of adverse outcomes, the number of tasks with measurable results, and the number with unknown results.

Flag a skill only in an Exact comparison where each group has at least 10 measurable tasks for that indicator and the adverse outcome rate is at least 20 percentage points higher in the group that loaded the skill. Include the reason and session references. Sikill doesn't change or disable skills.

For example, the final test run failed on 4 of 10 tasks that loaded the skill and 2 of 10 comparison tasks. The difference is 20 percentage points, so the skill appears in Needs review. If only 9 comparison tasks have measurable results, show the counts without flagging the skill. The comparison doesn't account for task difficulty or establish causation.
