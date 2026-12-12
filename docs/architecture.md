# Architecture

Sikill builds one [report](../src/model.ts) for the terminal dashboard and JSON export. To trace a value, start with its `Report` field and follow it back through `Snapshot` to the session or inventory entry that supplied it.

## From local files to a report

1. The [CLI](../src/cli.ts) selects the OMP session directory, SQLite database and skill directories. By default, it looks for global skills and skills in the current working directory. Repeated `--skills` options replace those defaults.
2. The [scanner](../src/scan.ts) walks the session directory recursively. For each `.jsonl` file, it reuses cached facts or streams lines to [the parser](../src/parse.ts). The parser follows entry ancestry, matches tool calls with results and uses [text classifiers](../src/signals.ts) to derive task facts. It treats logged commands as data and never runs them.
3. The scanner reads `*/SKILL.md` headers separately to build the current inventory. It skips disabled skills and maps symlink aliases to their targets in memory. The resulting `Snapshot` holds sessions, inventory and scan warnings.
4. [`buildReport`](../src/report.ts) applies the project and period filters, separates main sessions from subagents and combines [activity](../src/activity.ts) with [task outcomes](../src/impact.ts). See [Metrics](metrics.md) for counting and comparison rules.
5. The [TUI](../src/tui.ts) renders the report through [dashboard views](../src/dashboard.ts). With `--json`, or when either stdin or stdout is not a terminal, the CLI prints the 30-day report for all projects and exits.

## Cache and refresh

SQLite stores one [derived session](adr/0001-cache-derived-facts.md) per pair of hashed paths: the resolved session root and the file. A cache hit requires a matching extraction version, file size, modification time and change time. After a complete directory walk, the scanner removes rows for missing files in that root. An unreadable directory prevents this cleanup.

Changing the period or project rebuilds the report from the in-memory snapshot. Pressing `r` rescans the directories and rebuilds the inventory. It still reuses valid SQLite rows. See the [scan tests](../test/scan.test.ts).

## Identity and privacy

The report deduplicates sessions by OMP session ID after project filtering. Skill rows use both name and source. [Project and source IDs](../src/identity.ts) combine a readable label with a hash of the normalized path. An unknown source stays `?`. The dashboard can hide unambiguous hash suffixes, but filters and JSON retain full IDs.

The cache and report omit conversation text, commands, tool output and absolute paths. They still contain identifying metadata. Review project labels, skill names and session IDs before sharing an export or screenshot. See the [parser tests](../test/parse.test.ts).

## Partial data and failures

A missing session directory or an invalid session header adds a scan warning. A malformed line in an otherwise usable session can leave its loads visible but mark the session incomplete. [Report tests](../test/report.test.ts) distinguish scan-wide `warnings` from `incompleteSessions` with loads in the selected scope.

A permission error at the session root stops the scan. The CLI reports an unhandled failure on stderr and exits with status 1. The [dashboard keeps the last successful report](../test/tui.test.ts) if a reload fails. Press `r` to retry the requested period and project, or `Esc` to return to the previous report.
