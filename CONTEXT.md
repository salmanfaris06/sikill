# Sikill glossary

Sikill measures skill usage and task outcomes in local coding agent history. See the [metrics reference](docs/metrics.md) for counting rules, examples and report fields.

## Agents and history

**Agent ID**: The identifier used by `--agent` and JSON. It names a client or a [provider attribution](README.md#shared-stores). It does not identify a person or a subagent.

**Discovery**: Finding history in known local stores. An **import** replaces discovery with a directory supplied through `--sessions`. A **named import** assigns the history to one explicit agent ID.

**Session cache**: A local copy of facts derived from transcripts. Sikill can rebuild it from the original history. It is not a backup of that history.

**Transcript**: An ordered record of events in a conversation. A **usage mirror** records activity such as token totals without the instructions needed to establish a **load**.

**Agent status**: The [evidence available](docs/metrics.md#agent-status) across the entire scan. The dashboard's period and project filters do not change it.

**Scan warning**: A problem reading a directory, file or record during the scan. Several warnings can refer to the same location. A warning can also concern the skill **inventory**.

**Incomplete session**: A readable **session** with gaps or ambiguous evidence. Verified **loads** still count, but its tasks cannot supply outcomes or comparisons. See [data gaps](docs/metrics.md#data-gaps).

## Skills and sessions

**Skill**: A named set of instructions. Rankings and task counts group all **installations** with the same name.

**Installation**: A **skill** at one **source**. Different installations can have different instructions and recommendations.

**Source**: The location of a **skill**'s main instruction file, represented by an identifier. An unknown source means the log did not identify that location.

**Alias**: Another path to the same instruction file, such as a symbolic link in the **inventory**. Two paths to the same file do not make two installations of the same skill.

**Inventory**: The skills Sikill finds in the configured directories at scan time. It does not describe what was available in an earlier **session**.

**Project**: The working directory associated with a **session**. Different working directories in one repository can count as different projects. `?` means the directory is unknown.

**Session**: A conversation with an ID distinct within its agent. A main session and a delegated subagent session count separately.

**Load**: An event that shows skill instructions entered the conversation context. It does not show that the agent followed them.

**Active main session**: A main **session** with at least one **load** in the selected period and project.

**Unobserved**: An inventory name with no observed **load** from any source in the selection, including subagents. _Avoid_: never used.

## Tasks and outcomes

**Task**: A user request and the work associated with it, including recognized feedback on the answer. One **session** can contain several tasks.

**Pair**: Two distinct **skill** names loaded in one **task**, regardless of other names or **sources**.

**Combination**: The full set of two or more distinct **skill** names loaded in one **task**. Order, **sources** and repeated loads do not change the set.

**Indicator**: One kind of evidence about a **task**, such as a test summary or explicit user feedback.

**Outcome**: The result for one **indicator** on one **task**. An unknown outcome counts as neither favorable nor adverse.

**Coverage**: The share of tasks with at least one known **outcome** among the main tasks with skill loads in scope. _Avoid_: success rate.

## Comparisons

**Companion**: Another **installation** loaded in the same **task** as the installation under assessment.

**Cohort**: Tasks grouped by the same agent, **project**, task type and model.

**Baseline**: The tasks in a **cohort** without an observed load of the **installation** under assessment. Which **companions** qualify depends on the comparison.

**Exact match**: A comparison in which the **baseline** has exactly the same **companions**. Only the **installation** under assessment differs between the two observed sets.

**Recommendation**: A suggested review action based on **exact matches**. It does not establish what caused an outcome or change the skill.
