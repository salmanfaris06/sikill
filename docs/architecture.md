# Architecture

Sikill builds one [report](../src/model.ts) for the terminal dashboard and JSON export. To trace a value, start with its `Report` field and follow it back through `Snapshot` to the session or inventory entry that supplied it.

## From local files to a report

1. The [CLI](../src/cli.ts) selects local history from the [agent registry](../src/agents.ts), the cache and skill directories. `--agent` restricts discovery. `--sessions` replaces it with one directory. Repeated `--skills` options replace the global and working-directory inventory.
2. The [scanner](../src/scan.ts) matches each source's path patterns. It streams plain and compressed JSONL, reads [JSON files](../src/files.ts) or queries [local databases](../src/databases.ts) read-only. [Native events](../src/formats.ts) and [shared message formats](../src/transcript.ts) feed [the parser](../src/parse.ts). The parser follows entry ancestry, matches tool calls with results and uses [text classifiers](../src/signals.ts) to derive task facts. It never runs logged commands. Usage mirrors contribute to [agent status](metrics.md#agent-status), not to task or skill counts.
3. The scanner reads `*/SKILL.md` headers separately to build the current inventory. It skips disabled skills. Before parsing sessions it maps symlink aliases to their targets, so reading the same installation through two paths preserves task evidence. The resulting `Snapshot` holds sessions, inventory and scan warnings.
4. [`buildReport`](../src/report.ts) applies the project and period filters, separates main sessions from subagents and combines [activity](../src/activity.ts) with [task outcomes](../src/impact.ts). See [Metrics](metrics.md) for counting and comparison rules.
5. The [TUI](../src/tui.tsx) renders [dashboard views](../src/dashboard.ts) with OpenTUI React. The [termcn components](../src/ui/termcn.tsx) use Sikill's keyboard controls and show only visible rows. The [daily chart](../src/charts.ts) keeps the load methods stacked. With `--json`, or when either stdin or stdout is not a terminal, the CLI prints the 30-day report for all projects and exits.

## Discovery and attribution

The [agent table](../README.md#supported-agents) lists representative stores. Discovery chooses paths before reading conversations. Crush's local `projects.json` registry can nominate a data directory, but only its `crush.db` qualifies. Transcript paths never add scan roots. A Jcode snapshot and its adjacent journal form one stream. Claude Desktop's IndexedDB manifest identifies a local store, but not a delivered skill. Sikill reports `unrecognized` when that is the only source. It reads retained Code and Cowork JSONL separately.

A file's location does not always determine its owner. For [shared stores](../README.md#shared-stores), the scanner checks the client or provider metadata before including a session in the selected results. In particular, selecting Synthetic can require reading other clients' transcripts. An explicit import instead uses the selected agent's ID and never expands to a registry or another history root.

The scanner scopes session references to their agent before aggregation. [Duplicate handling](metrics.md#period-and-project) stops an archive and its live copy from inflating totals. The [report](../src/report.ts) also includes the agent in the comparison key, so a task from one client cannot supply another client's baseline.

## Cache and refresh

SQLite stores [derived facts](adr/0001-cache-derived-facts.md) under a hashed scan scope and file path. The scope separates agents and source patterns. A cache hit requires a matching extraction version, inventory alias mapping, file size, modification time, change time and child-session flag. If cached JSON cannot be parsed, Sikill reads the original transcript again. Live SQLite sources bypass this cache because their write-ahead logs can change independently. After a complete directory walk the scanner removes rows for missing files in that scope. An unreadable directory prevents this cleanup.

Changing the period or project rebuilds the report from the in-memory snapshot. Pressing `r` rescans the directories and rebuilds the inventory. A change to either half of a Jcode snapshot and journal invalidates their shared entry. See the [cache tests](../test/scan.test.ts) and [multi-agent integration tests](../test/multi-agent.test.ts).

## Identity and privacy

Sessions from different agents retain [distinct IDs](metrics.md#period-and-project). Skill rows group installations by name. [Comparisons](metrics.md#comparisons) keep each installation separate. [Project and source IDs](../src/identity.ts) combine a readable label with a hash of the normalized path. Unknown projects and sources stay `?`. Details and JSON retain full IDs.

The cache and report omit conversation text, commands, tool output and absolute paths. They still contain identifying metadata. Review project labels, skill names and session IDs before sharing an export or screenshot. See the [parser tests](../test/parse.test.ts).

The scanner groups warnings by agent and issue code using [fixed descriptions](../src/diagnostics.ts). With `--inspect` in a terminal, a separate [local index](../src/inspect.ts) associates each group with the files or directories the scanner visited. No location comes from a command in a transcript. Filters reuse the same groups. A successful rescan replaces them. The terminal can open a parent directory or copy a full path only when the user selects a location and requests that action. JSON and agent listings never create this index.

## Partial data and failures

Absent default directories are normal. A missing explicit session directory or an invalid OMP session header adds a scan warning. A malformed line in an otherwise usable session can leave its loads visible but mark the session incomplete. [Report tests](../test/report.test.ts) distinguish scan-wide `warnings` from `incompleteSessions` with loads in the selected scope.

Sikill skips an OpenClaw archive if its digest fails or it cannot decode the payload. It also skips a Zed thread it cannot decode. Each skipped record adds one warning. Other sessions in the same database still count. If every record fails and the agent has no other source, its status is `unreadable`. A readable but unsupported database remains `unrecognized`. A failed live event stream or SQLite read still affects the whole file.

A permission error at an explicit session root stops the scan. A failed automatically discovered source does not block other agents. The CLI reports an unhandled failure on stderr and exits with status 1. The [dashboard keeps the last successful report](../test/tui.test.ts) if a reload fails. Press `r` to retry the requested period and project, or `Esc` to return to the previous report.
