# Sikill

> See which skills [Oh My Pi (OMP)](https://github.com/can1357/oh-my-pi) loads most often and compare task outcomes with and without them. Sikill runs locally in your terminal.

[![Bun](https://img.shields.io/badge/runtime-Bun-14151a?style=flat-square&logo=bun)](https://bun.sh/)
[![OpenTUI](https://img.shields.io/badge/terminal-OpenTUI-20546b?style=flat-square)](https://github.com/anomalyco/opentui)
[![MIT](https://img.shields.io/badge/license-MIT-287859?style=flat-square)](LICENSE)

[Quick start](#quick-start) · [Keyboard shortcuts](#keyboard-shortcuts) · [Reading the Impact tab](#reading-the-impact-tab) · [CLI and JSON](#cli-and-json) · [Privacy](#privacy)

```text
 ◈ Sikill                                             ◷ 30 days · All projects

  ◫ o Overview  i Impact  1 Ranking  8 Daily  9 Projects  s Sessions  a Stats ›

 ▥ Daily loads · main sessions              117 sessions · 5 skills · 213 loads
  19 │                                                                  ▓
     │                 ▓                  ▓                    ▓        █
     │                 █                  █             ▓      █        █
  10 │       ▓         █      ▓        ▓  █ ▓ ▓         █      █ █    █ █  ▓
     │█      █      █  █ ▓    █ ▓      █  █ █ █       ▓ █ ▓    █ █    █ █  █
     │█  █ █ █  · █ █  █ █ █  █ █  · █ █  █ █ █  █ █  █ █ █  █ █ █  █ █ █  █
 2026-05-01                       1 day/bar                        2026-05-30
 █ Reads 167  ▓ Commands 46  ░ Other 0  Total 213

 ≡ Ranking · unique sessions ──────────────────────────────────────────── 1/5
       #  Skill                     Source           Pattern Sessions   Loads
 ›     1  code-review               global          Specific       76      76
       2  diagnosing-bugs           global          Specific       55      55
       3  tdd                       global          Specific       40      40
       4  create-readme             global          Specific       24      24
       5  refactor                  global          Specific       18      18
```

*Overview with sample data. The terminal layout takes inspiration from [Tokscale](https://github.com/junhoyeo/tokscale).*

## Quick start

You'll need [Bun](https://bun.sh/), Git, and local OMP session logs in JSONL format. Run these commands in an interactive terminal:

```sh
git clone https://github.com/salmanfaris06/sikill.git
cd sikill
bun install --frozen-lockfile
bun run start
```

Sikill opens **Overview** with the last 30 days across all projects. Select a skill with `↑` or `↓` and press `Enter` to see how it loaded. Press `Esc`, then `i` to explore task outcomes.

The chart counts every load. The ranking counts unique main sessions. If an agent reads the same skill five times in one session, that adds **one session** and **five loads**. Subagent activity appears separately.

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

A skill is **routine** if it appears in at least 80% of main sessions with skill loads. Sikill waits for at least 10 such sessions in the current view before classifying skills.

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

To assess `tdd`, for example, Sikill compares tasks that loaded `code-review` + `tdd` against tasks that loaded only `code-review`. The project, task type, and model must match. Only **exact matches** affect recommendations.

| Recommendation | What it means |
| --- | --- |
| Gather evidence | No indicator has at least 10 measured tasks in each matched group. |
| Keep for now | At least one indicator has enough evidence. None meets the review threshold. |
| Review | With at least 10 measured tasks per group, the adverse outcome rate is at least 20 percentage points higher with the skill. For example, tests failed in 4 of 10 tasks with the skill and 2 of 10 without it. |
| Prioritize fixes | The same indicator triggered a review in at least two projects. |

> [!IMPORTANT]
> A load tells you that OMP supplied the instructions. It doesn't prove the agent followed them or that the skill caused the outcome. Check individual tasks before changing a skill. See [how Sikill measures usage and outcomes](docs/research/penggunaan-dan-dampak-skill.md).

## CLI and JSON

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

Sikill automatically prints JSON when either input or output isn't an interactive terminal. Read `coverage` for overall evidence coverage, `main[].impact` for individual skills, and `combinations[].contrasts` for matched comparisons.

## Privacy

Sikill scans local logs at startup and when you press `r`. The cache stores metrics and identifiers, not conversation text, code, commands, or tool output. Check project names, skill names, and session IDs before sharing JSON or screenshots.

## Development

```sh
bun run check  # Check TypeScript types
bun test       # Run tests
bun run build  # Compile the executable and copy license files to dist/
```

Run `./dist/sikill` or `.\dist\sikill.exe` on Windows. For local development, `bun run start` runs the source directly without a build.
