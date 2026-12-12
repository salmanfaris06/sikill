<p align="center">
  <img src="logo.png" alt="Sikill" width="176">
</p>

<h1 align="center">Sikill</h1>

See which skills [Oh My Pi (OMP)](https://github.com/can1357/oh-my-pi) loads most often, find installed skills missing from recent sessions, and compare task outcomes with and without a skill. Sikill reads local session logs in your terminal.

[![Bun](https://img.shields.io/badge/runtime-Bun-14151a?style=flat-square&logo=bun)](https://bun.sh/)
[![OpenTUI](https://img.shields.io/badge/terminal-OpenTUI-20546b?style=flat-square)](https://github.com/anomalyco/opentui)
[![MIT](https://img.shields.io/badge/license-MIT-287859?style=flat-square)](LICENSE)

**[Download sikill.exe for Windows x64](https://github.com/salmanfaris06/sikill/releases/latest/download/sikill.exe)** · [Release notes](https://github.com/salmanfaris06/sikill/releases/latest)

[Quick start](#quick-start) · [Keyboard shortcuts](#keyboard-shortcuts) · [Impact](#reading-the-impact-tab) · [CLI and JSON](#cli-and-json) · [Privacy](#privacy) · [Documentation](docs/index.md)

![Sikill Overview showing daily loads by method and six skills ranked by unique sessions](docs/overview.png)

*Overview with synthetic data. Terminal layout inspired by [Tokscale](https://github.com/junhoyeo/tokscale).*

## Quick start

**Windows x64:** Download the EXE above and open PowerShell in the download folder. You don't need Bun or Git.

```powershell
.\sikill.exe
```

**From source:** Install [Bun](https://bun.sh/) and Git, then run:

```sh
git clone https://github.com/salmanfaris06/sikill.git
cd sikill
bun install --frozen-lockfile
bun run start
```

Sikill opens **Overview** with the last 30 days across all projects. Use a terminal at least 36 columns wide and 11 rows high. At 80×24 you can see the chart and ranking together when there's activity.

## Explore your sessions

- **Find frequent skills.** The chart counts every load. The ranking counts unique main sessions. Five reads of one skill in one session add five loads but only one session. Select a row with `↑` or `↓` and press `Enter` to inspect it.
- **Find gaps.** Press `Esc` to return to the list, then `3` for **Unobserved**. Change the period with `d` or the project with `p` before deciding whether to remove a skill.
- **Compare outcomes.** Press `i` for [Impact](#reading-the-impact-tab). Press `5` to see which skills loaded together.

> [!TIP]
> Empty dashboard? Press `d` and select **All time**. Sikill looks for logs in `~/.omp/agent/sessions/` or `$PI_CODING_AGENT_DIR/sessions/` if set. Use `--sessions` to point it elsewhere.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `o` · `1` · `2` · `3` | Open Overview, Ranking, Subagents, or installed skills with no observed loads. |
| `i` · `4` | Explore task outcomes or jump to skills that need review. |
| `5` · `6` · `7` | View pairs, pairs without routine skills, or the full set of skills loaded in each task. |
| `8` · `9` · `s` | Browse days, projects, or sessions. Press `Enter` on a date for hourly activity. |
| `a` · `[` · `]` | Open the activity calendar, then move to the previous or next day. |
| `d` · `p` | Choose 7, 30, 90 days or all time, or filter by project. |
| `/` · `t` | Search the current list or view the selected skill's daily trend. |
| `r` · `m` | Rescan session logs or toggle motion. |
| `?` · `Esc` · `q` | Open help, go back, or quit. |

**Unobserved** (`3`) lists installed skills alphabetically, once per name. A load from any source in a main session or subagent removes that name for the selected period and project. Press `Enter` to see the installed sources.

The dashboard hides project and source hashes unless two labels would look the same. Details and JSON retain the identifiers.

See [how Sikill counts activity](docs/metrics.md) for routine skills, pairs, and the difference between a task and a session.

## Reading the Impact tab

```text
 ◉ Evidence: 65/117 tasks · 65 eligible for comparison
 ◎ Impact · evidence per task ─────────────────────────────────────────── 1/5
   Skill                           Observed/tasks    % Recommendation
 › code-review                              41/76  54% ○ Gather evidence
   diagnosing-bugs                          31/55  56% ✓ Keep for now
   tdd                                      22/40  55% ○ Gather evidence
```

Here, **54% measures evidence coverage**, not success. Of the 76 tasks that loaded `code-review`, only 41 had an observable outcome. A task can appear under several skills but counts only once in the total at the top.

Press `Enter` to inspect test results, command exit status, and user corrections. A successful test command alone doesn't prove the tests passed. Tokens, estimated cost, duration, and tool calls cover the entire task.

The interface is in English. Sikill recognizes task descriptions and explicit feedback in both English and Indonesian.

To assess `tdd`, Sikill can compare tasks that loaded `code-review` + `tdd` against tasks that loaded only `code-review`. The project, task type, and model must match. See [recommendations and thresholds](docs/metrics.md#recommendations) to understand why a skill appears in **Needs review**.

> [!IMPORTANT]
> A recorded load doesn't prove the agent followed the instructions or that the skill caused the outcome. Check individual tasks before changing a skill.

## CLI and JSON

To export a report from PowerShell, run `.\sikill.exe --json`. From a source checkout:

```sh
bun run start --help
bun run start --no-motion
bun run start --json
```

| Option | Behavior |
| --- | --- |
| `--sessions DIR` | Read `.jsonl` files from an OMP session directory and its subdirectories. |
| `--skills DIR` | Replace the default inventory with a directory containing `*/SKILL.md`. Repeat for multiple directories. |
| `--db FILE` | Choose a SQLite cache file. Defaults to `~/.sikill/stats.sqlite`. |
| `--json` | Print a 30-day report for all projects and exit. |
| `--no-motion` | Start without animations. |
| `-h`, `--help` | Show CLI help. |

Sikill prints JSON when either input or output isn't an interactive terminal. Read `coverage` for overall evidence coverage, `main[].impact` for individual skills, and `combinations[].contrasts` for matched comparisons. Unlike **Unobserved**, `unused` keeps separate inventory entries by source.

For a project's local inventory, start Sikill in that project's directory. Changing the project filter doesn't scan another directory. Use `--skills` to choose the inventory explicitly.

## Privacy

Sikill scans local logs at startup and when you press `r`. The cache stores metrics and identifiers, not conversation text, code, commands, or tool output. Check project names, skill names, and session IDs before sharing JSON or screenshots.

## Development

[Run an isolated example](docs/development.md) · [Contribute or review](CONTRIBUTING.md) · [Agent instructions](AGENTS.md) · [Changelog](CHANGELOG.md)

The [documentation index](docs/index.md) links to the architecture, metric definitions, terminal design, and release procedure.
