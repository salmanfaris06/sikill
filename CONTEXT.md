# Sikill glossary

Sikill measures skill usage and task outcomes in local Oh My Pi (OMP) history. See the [metrics reference](docs/metrics.md) for counting rules, examples and report fields.

## Skills and sessions

**Skill**: A set of instructions identified by its name and **source**. Two skills can share a name.

**Source**: The location of a **skill**'s main instruction file, represented by an identifier. An unknown source means the log did not identify that location.

**Inventory**: The skills Sikill finds in the configured directories at scan time. It does not describe what was available in an earlier **session**.

**Project**: The working directory recorded at the start of a **session**. Different working directories in one repository can count as different projects.

**Session**: An OMP conversation with a distinct session ID. A main session and a delegated subagent session count separately.

**Load**: An event that shows skill instructions entered the conversation context. It does not show that the agent followed them.

**Active main session**: A main **session** with at least one **load** in the selected period and project.

**Unobserved**: An inventory name with no observed **load** from any source in the selection, including subagents. _Avoid_: never used.

## Tasks and outcomes

**Task**: A user request and the work associated with it, including recognized feedback on the answer. One **session** can contain several tasks.

**Pair**: Two distinct skills loaded in one **task**, regardless of any other skills in that task.

**Combination**: The full set of two or more distinct skills loaded in one **task**. Order and repeated loads do not change the set.

**Indicator**: One kind of evidence about a **task**, such as a test summary or explicit user feedback.

**Outcome**: The result for one **indicator** on one **task**. An unknown outcome counts as neither favorable nor adverse.

**Coverage**: The share of tasks with at least one known **outcome** among the main tasks with skill loads in scope. _Avoid_: success rate.

## Comparisons

**Companion**: Another **skill** loaded in the same **task** as the skill under assessment.

**Cohort**: Tasks grouped by the same **project**, task type and model.

**Baseline**: The tasks in a **cohort** without an observed load of the skill under assessment. Which **companions** qualify depends on the comparison.

**Exact match**: A comparison in which the **baseline** has exactly the same **companions**. Only the skill under assessment differs between the two observed skill sets.

**Recommendation**: A suggested review action based on **exact matches**. It does not establish what caused an outcome or change the skill.
