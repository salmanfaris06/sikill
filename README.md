<p align="center">
  <img src="logo.png" alt="Sikill" width="176">
</p>

<h1 align="center">Sikill</h1>

<div align="center">

**Which skills did your coding agents load?**

Explore local sessions and compare task outcomes with and without a skill, directly in your terminal.

[![npm version](https://img.shields.io/npm/v/sikill?style=flat-square&logo=npm&labelColor=black)](https://www.npmjs.com/package/sikill)
[![GitHub release](https://img.shields.io/github/v/release/salmanfaris06/sikill?style=flat-square&logo=github&labelColor=black)](https://github.com/salmanfaris06/sikill/releases)
[![Bun](https://img.shields.io/badge/runtime-Bun-14151a?style=flat-square&logo=bun)](https://bun.sh/)
[![OpenTUI](https://img.shields.io/badge/terminal-OpenTUI-20546b?style=flat-square)](https://github.com/anomalyco/opentui)
[![MIT](https://img.shields.io/badge/license-MIT-287859?style=flat-square)](LICENSE)

</div>

## Run with npm or Bun

Open the dashboard with one command. No global install or checkout is required.

**Node.js and npm**

```sh
npx sikill@latest
```

**Bun** (no Node.js required)

```sh
bun x --bun sikill@latest
```

Sikill reads local agent history and opens **Overview** for the last 30 days. Press `q` to quit.

To check the installation without reading history, run the command for your package manager:

```sh
npx sikill@latest --help
# or
bun x --bun sikill@latest --help
```

[Other installation options](#installation) · [Supported agents](#supported-agents) · [Usage](#usage) · [Documentation](docs/index.md)

## Screenshots

| Overview | Skills · Main |
| :---: | :---: |
| [![Daily loads across 168 main sessions and the Top 15 ranking by unique sessions](docs/tui/overview.png)](docs/tui/overview.png) | [![Main skills ranked by sessions with seven-day trends](docs/tui/skills.png)](docs/tui/skills.png) |

| Skills · Subagents | Skills · Unobserved |
| :---: | :---: |
| [![Skills loaded in subagent sessions](docs/tui/subagents.png)](docs/tui/subagents.png) | [![Installed skills with no recorded loads in the selected period](docs/tui/unobserved.png)](docs/tui/unobserved.png) |

| Impact | Impact · Review evidence |
| :---: | :---: |
| [![Coverage and recommendations by skill name](docs/tui/impact.png)](docs/tui/impact.png) | [![Exact comparison and separate recommendations for two tdd installations](docs/tui/impact-details.png)](docs/tui/impact-details.png) |

| Activity · Daily | Activity · Hourly |
| :---: | :---: |
| [![Daily loads by hour and load method](docs/tui/daily.png)](docs/tui/daily.png) | [![Local hourly load counts for one day](docs/tui/hourly.png)](docs/tui/hourly.png) |

| Activity · Projects | Activity · Sessions |
| :---: | :---: |
| [![Projects ranked by loads with their most used skill](docs/tui/projects.png)](docs/tui/projects.png) | [![Recent sessions with project names and loaded skills](docs/tui/sessions.png)](docs/tui/sessions.png) |

| Patterns · Pairs | Patterns · Combinations |
| :---: | :---: |
| [![Pairs of skills loaded in the same task](docs/tui/pairs.png)](docs/tui/pairs.png) | [![Full sets of skills loaded together, ranked by task count](docs/tui/combinations.png)](docs/tui/combinations.png) |

| Scan diagnostics | Inspect a file |
| :---: | :---: |
| [![Warnings grouped by agent and cause](docs/tui/warnings.png)](docs/tui/warnings.png) | [![Missing working directory in a synthetic OMP session and suggested action](docs/tui/warning-details.png)](docs/tui/warning-details.png) |

The previews use 30 days of synthetic activity. The diagnostics examples add seven scan warnings. Select an image to open it at full size.

<details>
<summary>More previews: details, trends, filters, search and help</summary>

| Skill details | Daily trend |
| :---: | :---: |
| [![Sessions and loads for code-review across two sources](docs/tui/skill-details.png)](docs/tui/skill-details.png) | [![Unique sessions per day for code-review](docs/tui/trend.png)](docs/tui/trend.png) |

| Impact · Gather evidence | Scan diagnostics · Affected locations |
| :---: | :---: |
| [![Why diagnosing-bugs lacks an exact comparison](docs/tui/evidence-gap.png)](docs/tui/evidence-gap.png) | [![Three synthetic transcripts with invalid headers](docs/tui/locations.png)](docs/tui/locations.png) |

| Subagent details | Installed sources |
| :---: | :---: |
| [![Subagent session references for api-design](docs/tui/subagent-details.png)](docs/tui/subagent-details.png) | [![Installation source for a skill with no observed loads](docs/tui/installations.png)](docs/tui/installations.png) |

| Project details | Session details |
| :---: | :---: |
| [![Skills ranked by load count in the atlas project](docs/tui/project-details.png)](docs/tui/project-details.png) | [![Load times and skills for one session](docs/tui/session-details.png)](docs/tui/session-details.png) |

| Pair details | Combination details |
| :---: | :---: |
| [![Evidence for code-review and tdd, including tasks with other skills](docs/tui/pair-details.png)](docs/tui/pair-details.png) | [![Evidence for tasks that loaded only code-review and tdd](docs/tui/combination-details.png)](docs/tui/combination-details.png) |

| Impact · Needs review | Patterns · Exclude routine |
| :---: | :---: |
| [![Impact filtered to skills that need review](docs/tui/review.png)](docs/tui/review.png) | [![Skill pairs after excluding routine skills](docs/tui/specific.png)](docs/tui/specific.png) |

| Period filter | Project filter |
| :---: | :---: |
| [![Period picker with 30 days applied and 90 days highlighted](docs/tui/period.png)](docs/tui/period.png) | [![Project picker with all projects selected](docs/tui/project-filter.png)](docs/tui/project-filter.png) |

| Loading | Search |
| :---: | :---: |
| [![Sikill scanning local sessions for all projects](docs/tui/loading.png)](docs/tui/loading.png) | [![Skills matching the search term review](docs/tui/search.png)](docs/tui/search.png) |

| Keyboard help | Local agents |
| :---: | :---: |
| [![Keyboard shortcuts and the Top 15 ranking explained in Help](docs/tui/help.png)](docs/tui/help.png) | [![Agent load counts across all scanned history](docs/tui/agents.png)](docs/tui/agents.png) |

</details>

> [!TIP]
> Upgrading from v0.2.0 or earlier? [Update JSON consumers](#upgrading-json-consumers) for the new skill and pattern rows. Use `--agent omp` to keep the history scope of v0.1.0.

## Overview

The [Overview preview](docs/tui/overview.png) shows **516 loads in 168 main sessions**. The chart counts every load. The ranking counts each name once per session. Agents loaded `code-review` 165 times across 150 sessions. Press `2` for the full ranking, then `Enter` to [compare the two sources](docs/tui/skill-details.png).

Sikill reads local history. It never signs in to an agent, downloads conversations or runs commands found in a transcript. You can [try it with sample data](docs/development.md) before scanning your own files.

### Supported agents

Sikill checks local sources for the **66 clients** in the [Tokscale 4.25.0 registry](https://github.com/junhoyeo/tokscale/blob/292f84c4881560a3a77c492b2409b45fa56ac4a1/crates/tokscale-core/src/clients.rs). Two additional IDs distinguish [provider attributions](#shared-stores). Use the IDs below with `--agent`.

| Client | ID | Typical local data location |
| --- | --- | --- |
| Claude Code | `claude` | `~/.claude/projects/`, `~/.claude/transcripts/`, retained Desktop transcripts |
| Codex CLI | `codex` | `~/.codex/sessions/`, `~/.codex/archived_sessions/` |
| Copilot CLI | `copilot` | `~/.copilot/session-state/`, `~/.copilot/session-store.db` |
| Cursor IDE | `cursor` | `~/.cursor/projects/*/agent-transcripts/`, local usage cache |
| Gemini CLI | `gemini` | `~/.gemini/tmp/*/chats/` |
| Oh My Pi | `omp` | `~/.omp/agent/sessions/` |
| OpenClaw | `openclaw` | `~/.openclaw/agents/`, attributed Codex rollouts |
| OpenCode | `opencode` | `~/.local/share/opencode/opencode*.db`, legacy `storage/` |
| Pi | `pi` | `~/.pi/agent/sessions/` |

<details>
<summary><strong>All other clients and data locations</strong> (57 clients)</summary>

Paths are representative defaults. `App` means the platform's application data directory. `Code` means VS Code's `User/globalStorage` directory. `Tokscale` means a local Tokscale cache, not a remote account. See [data sources](#data-sources) for overrides.

| Client | ID | Typical local data location |
| --- | --- | --- |
| Amp | `amp` | `~/.local/share/amp/threads/`, `Tokscale/amp-cache/threads/` |
| Antigravity | `antigravity` | `Tokscale/antigravity-cache/sessions/` (usage only) |
| Antigravity CLI | `antigravity-cli` | `~/.gemini/antigravity-cli/conversations/` and `brain/` |
| Antigravity IDE Extension | `antigravity-extension` | `~/.gemini/antigravity/conversations/` and `brain/` |
| Aside | `aside` | `~/.aside/u/*/sessions/*/messages.jsonl` |
| Augment Code | `augment` | `~/.augment/sessions/` |
| BB | `bb` | `~/.bb/bb.db`, `~/.bb-dev/*/bb.db` |
| Capy | `capy` | `Tokscale/capy-cache/` (usage only) |
| Cherry Studio | `cherrystudio` | `App/CherryStudio/Data/Agents/.claude/projects/` |
| Cline | `cline` | `~/.cline/data/sessions/`, `Code/saoudrizwan.claude-dev/tasks/` |
| CodeBuddy | `codebuddy` | `~/.codebuddy/projects/` |
| Codebuff | `codebuff` | `~/.config/manicode/projects/` |
| Command Code | `commandcode` | `~/.commandcode/projects/` |
| Crush | `crush` | `~/.local/share/crush/projects.json` points to project databases |
| DeepSeek Harness | `dsh` | `~/.dsh/sessions/` |
| Devin CLI | `devin-cli` | `~/.local/share/devin/cli/sessions.db` and session logs |
| Devin Cloud | `devin-cloud` | `Tokscale/devin-cloud-cache/` (usage only) |
| Devin Desktop | `devin-desktop` | `App/Devin/User/acp-messages/` and `acp-events/` |
| Droid | `droid` | `~/.factory/sessions/` |
| Empryo | `empryo` | `~/.empryo/sessions/`, `.empryo/sessions/` in the current project |
| Factory Cloud | `factory-cloud` | `Tokscale/factory-cloud-cache/` (usage only) |
| Freebuff | `freebuff` | `~/.config/manicode/projects/`, shared with Codebuff |
| Fx | `fx` | `~/.fx/sessions/*/events.jsonl` |
| Gajae-Code | `gjc` | `~/.gjc/agent/sessions/` |
| Goose | `goose` | `~/.local/share/goose/sessions/sessions.db` |
| Grok Build | `grok` | `~/.grok/sessions/*/updates.jsonl` |
| Hermes Agent | `hermes` | `~/.hermes/state.db`, `~/.hermes/profiles/*/state.db` |
| Hindsight | `hindsight` | `~/.hindsight/usage/` (usage only) |
| Jcode | `jcode` | `~/.jcode/sessions/` snapshots and journals |
| Junie | `junie` | `~/.junie/sessions/*/events.jsonl` |
| Kilo CLI | `kilo` | `~/.local/share/kilo/kilo.db` |
| Kilo Code | `kilocode` | `Code/kilocode.kilo-code/tasks/` |
| Kimchi | `kimchi` | `~/.config/kimchi/harness/sessions/` |
| Kimi CLI | `kimi` | `~/.kimi/sessions/`, `~/.kimi-code/sessions/` |
| Kiro | `kiro` | `~/.kiro/sessions/`, `~/.local/share/kiro-cli/data.sqlite3` |
| LM Studio | `lmstudio` | `~/.lmstudio/server-logs/` (usage only) |
| MiniMax Code | `mcode` | `Tokscale/headless/mcode/` |
| MiMo Code | `micode` | `~/.local/share/mimocode/mimocode*.db` |
| Mistral Vibe | `vibe` | `~/.vibe/logs/session/` |
| Muse Code | `muse` | `~/.local/share/muse/sessions/` |
| Mux | `mux` | `~/.mux/sessions/*/chat.jsonl` |
| OpenCodeReview | `opencodereview` | `~/.opencodereview/sessions/` |
| Prime Agent | `prime-agent` | `~/.prime/agent/sessions/` and `session-artifacts/` |
| Proma | `proma` | `~/.proma/agent-sessions/`, `~/.proma/sdk-config/` |
| Qoder | `qoder` | `~/.qoder/projects/`, `~/.qoder-cn/projects/` |
| Qwen CLI | `qwen` | `~/.qwen/projects/` |
| Raven | `raven` | `~/.raven/workspace/sessions/` |
| Reasonix | `reasonix` | `~/.reasonix/sessions/`, `~/.reasonix/projects/*/sessions/` |
| Roo Code | `roocode` | `Code/rooveterinaryinc.roo-cline/tasks/` |
| Senpi (OmO Native) | `senpi` | `~/.senpi/agent/sessions/`, `~/.omo/agent/sessions/` |
| Trae | `trae` | `Tokscale/trae-cache/sessions/` (usage only) |
| Unsloth | `unsloth` | `~/.unsloth/studio/studio.db` |
| Warp | `warp` | `Tokscale/warp-cache/` (usage only) |
| WorkBuddy | `workbuddy` | `~/.workbuddy/projects/`, `~/.workbuddy-ai/projects/` |
| Xiaomi MiMo AI | `micode-desktop` | Desktop sessions in the MiMo Code databases |
| ZCode | `zcode` | `~/.zcode/projects/`, `~/.zcode/cli/db/db.sqlite` |
| Zed Agent | `zed` | `~/.local/share/zed/threads/threads.db` |

</details>

| Provider attribution | ID | How Sikill finds it |
| --- | --- | --- |
| Sakana Fugu | `sakana` | Codex rollouts with the Sakana provider |
| Synthetic | `synthetic` | `~/.local/share/octofriend/sqlite.db` and [provider metadata](#shared-stores) |

**Discovery is not evidence of a skill load.** A usage-only cache can show that an agent has local data. It cannot show which instructions entered context. Every ID accepts [portable imports](#local-agents-and-imports).

## Contents

- [Overview](#overview) · [Supported agents](#supported-agents)
- [Features](#features)
- [Run with npm or Bun](#run-with-npm-or-bun) · [Global install](#global-install) · [Native downloads](#native-downloads) · [Build from source](#build-from-source)
- [Usage](#usage) · [Keyboard shortcuts](#keyboard-shortcuts) · [Impact](#reading-the-impact-tab) · [Scan warnings](#find-a-scan-warning)
- [CLI and JSON](#cli-and-json) · [JSON migration](#upgrading-json-consumers)
- [Data sources](#data-sources) · [Shared stores](#shared-stores) · [Local agents and imports](#local-agents-and-imports)
- [Troubleshooting](#troubleshooting) · [Privacy](#privacy) · [Development](#development)

## Features

- **Rank skills by session.** Separate main sessions from subagents. Inspect the dates and sources behind each row.
- **Find gaps in your inventory.** See which installed skills had no observed loads in a project or period.
- **Review task outcomes.** Compare test results, command failures and explicit corrections for similar tasks. Inspect the companion skills before drawing conclusions.
- **Trace scan warnings.** Find skipped files, see what the report missed and rescan after a fix.
- **Export the evidence.** Use the same report in the terminal and JSON. Keep project and source IDs distinct even when labels match.

## Installation

The [one-command launchers](#run-with-npm-or-bun) fetch the latest [npm release](https://www.npmjs.com/package/sikill). Keep optional dependencies enabled so your package manager can install the executable for your system.

### Global install

To run `sikill` from any directory, use `npm install -g sikill@latest` or `bun add -g sikill@latest`. Check that your global bin directory is on `PATH`, then run `sikill --help`. The launcher uses Node.js by default. If you only have Bun, use the [Bun command above](#run-with-npm-or-bun).

### Native downloads

To run without Node.js or Bun, download the standalone executable for your system. These GitHub downloads are **v0.3.7**, separate from the npm release. Compare the file's SHA-256 with the [release notes](https://github.com/salmanfaris06/sikill/releases/tag/v0.3.7). Linux and macOS archives include license notices. Windows has a [separate license ZIP](https://github.com/salmanfaris06/sikill/releases/download/v0.3.7/sikill-licenses.zip).

| System | x64 (Intel or AMD) | ARM64 |
| --- | --- | --- |
| Linux with glibc (Ubuntu, Debian, Fedora) | [x64 .tar.gz](https://github.com/salmanfaris06/sikill/releases/download/v0.3.7/sikill-linux-x64-gnu.tar.gz) | [ARM64 .tar.gz](https://github.com/salmanfaris06/sikill/releases/download/v0.3.7/sikill-linux-arm64-gnu.tar.gz) |
| Linux with musl (Alpine) | [x64 .tar.gz](https://github.com/salmanfaris06/sikill/releases/download/v0.3.7/sikill-linux-x64-musl.tar.gz) | [ARM64 .tar.gz](https://github.com/salmanfaris06/sikill/releases/download/v0.3.7/sikill-linux-arm64-musl.tar.gz) |
| macOS | [Intel .tar.gz](https://github.com/salmanfaris06/sikill/releases/download/v0.3.7/sikill-macos-x64.tar.gz) | [Apple Silicon .tar.gz](https://github.com/salmanfaris06/sikill/releases/download/v0.3.7/sikill-macos-arm64.tar.gz) |
| Windows | [sikill.exe](https://github.com/salmanfaris06/sikill/releases/download/v0.3.7/sikill.exe) | Not tested |

### Quick start

**Linux and macOS:** Check `uname -m` (`x86_64` means x64, `aarch64` or `arm64` means ARM64). On Linux, `ldd --version` identifies the C library. Extract the downloaded archive to preserve executable permissions. For example, on Ubuntu x64:

```sh
tar -xzf sikill-linux-x64-gnu.tar.gz
./sikill --help
./sikill
```

The executable runs without Bun. macOS builds use an ad hoc signature, not Apple notarization. If Gatekeeper blocks a download, build locally from a checkout you trust.

**Windows x64:** [Download sikill.exe](https://github.com/salmanfaris06/sikill/releases/latest/download/sikill.exe). Open PowerShell in the download directory. List the agents with local data, then open the dashboard:

```powershell
.\sikill.exe --agents
.\sikill.exe
```

### Build from source

Install [Bun](https://bun.sh/) and Git on the target system. CI uses Bun 1.4.4. On Alpine, use the musl build of Bun. Install dependencies on that system rather than copying `node_modules` from another machine.

```sh
git clone https://github.com/salmanfaris06/sikill.git
cd sikill
bun install --frozen-lockfile
bun run start --help
```

Run `bun run start` to open the dashboard from the checkout. To build and test a standalone executable instead, run:

```sh
bun run build
bun run smoke
```

The smoke check uses temporary sample data. Run `./dist/sikill` on Linux or macOS, or `.\dist\sikill.exe` in PowerShell, to open your own dashboard.

Keep `dist/LICENSE` and `dist/licenses/` with the executable when distributing it. See the [release procedure](docs/release.md).

## Usage

Use an interactive terminal at least 36 columns wide and 11 rows high. At 80×24 you can see the chart and ranking together when there's activity.

Put options after the package name. With Bun, replace `npx sikill@latest` with `bun x --bun sikill@latest`. For a [global install](#global-install), use `sikill`. For a [native download](#quick-start), use `./sikill` or `.\sikill.exe`.

```sh
npx sikill@latest --agents
npx sikill@latest --agent claude,codex
npx sikill@latest --agent omp --no-motion
npx sikill@latest --inspect
npx sikill@latest --agent claude --agent codex --json
```

Use `--agents` to inspect local history before choosing a filter. Repeat `--agent` or separate IDs with commas. To keep the previous OMP-only history scope, use `--agent omp`.

### Explore your sessions

- **Find frequent skills.** Press `2`, select a row with `↑` or `↓` and press `Enter` to inspect its loads and session references. Press `t` for the daily trend.
- **Find gaps.** Press `Esc` to return to the list, then `2` and `Shift+Tab` for **Unobserved**. Change the period with `d` or the project with `p` before deciding whether to remove a skill.
- **Compare outcomes.** Press `3` for [Impact](#reading-the-impact-tab). Press `5` to see which skills loaded together.

### Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `1` Overview | See daily loads, the top 15 skills by unique main sessions, and review and unobserved counts. |
| `2` Skills | Switch between Main, Subagents and Unobserved with `Tab`. |
| `3` Impact | Compare task outcomes. Press `f` to show only skills that need review. |
| `4` Activity | Switch between Daily, Projects and Sessions. Press `Enter` on a date for hourly activity. |
| `5` Patterns | Switch between Pairs and Combinations. In Pairs, press `f` to exclude routine skills. |
| `←` · `→` | Switch tabs. Each tab opens on its first view. |
| `Tab` · `Shift+Tab` | Move to the next or previous view in the current tab. |
| `↑` · `↓` · `Enter` | Select a row and open its details. |
| `d` · `p` | Choose 7, 30, 90 days or all time, or filter by project. |
| `/` · `t` | Search the current list or view the selected skill's daily trend. |
| `w` | Open scan diagnostics from any list. Press `Enter` for the impact and suggested action. |
| `o` · `c` | With `--inspect`, open the parent folder or copy the selected location's full path. |
| `r` · `m` | Rescan session logs and the skill inventory or toggle motion. |
| `?` | Open Help for shortcuts, full main session duration and estimated cost. |
| `Esc` · `q` | Go back or quit. |

Press `f` again to clear the current filter. Switching views or tabs clears the search and the `f` filter, but keeps the period and project.

The dashboard needs at least 36 columns and 11 rows. While the resize hint is visible, shortcuts cannot change the hidden view or open files. Press `Esc` to cancel an active search, then `q` to quit.

**Skills → Unobserved** lists installed skills alphabetically, once per name. A load from any source in a main session or subagent removes that name for the selected period and project. Press `Enter` to see the installed sources.

**Overview, Skills and Impact** show each skill name once per list. Press `Enter` for the source IDs and counts. If a task loaded two installations of `audit`, Impact counts one task. Recommendations still use evidence from one installation at a time.

**Patterns** groups pairs and combinations by skill name. Details list the sources that contributed to each pattern. The project picker shows hashes when project names collide.

See [how Sikill counts activity](docs/metrics.md) for routine skills, pairs, and the difference between a task and a session.

### Find a scan warning

Press `w` from any list. [Scan diagnostics](docs/tui/warnings.png) groups warnings by agent and issue. **Skills** marks inventory problems. Warnings cover all projects and periods. [Incomplete sessions](docs/metrics.md#data-gaps) count only sessions with matching loads in the current view.

1. To see filenames, add `--inspect` to your [launch command](#usage). Keep your usual input options. Without `--inspect`, `Enter` shows only the problem, impact and suggested action.
2. Press `w`, select a warning and press `Enter` for [affected locations](docs/tui/locations.png). Several rejected records can share one database. If a directory was unreadable, the directory itself appears.
3. Select a location and press `Enter` for [details](docs/tui/warning-details.png). Press `o` to open its parent folder or `c` to copy the full path. Check the original export or a backup before changing any history.
4. After a fix, press `r`. A resolved location disappears. `Esc` goes back one level. Sikill never edits the source files.

`o` needs a desktop file manager. `c` uses the system clipboard on Windows or macOS. On Linux it needs `wl-copy`, `xclip` or `xsel`. Check [privacy](#privacy) before sharing screenshots.

### Reading the Impact tab

In the [Impact preview](docs/tui/impact.png), `tdd` shows **87% evidence coverage**. Of the 52 tasks that loaded it, 45 had an observable outcome. The other seven had unknown outcomes. That percentage is not a success rate.

[Review details](docs/tui/impact-details.png) show 8 failed test commands in 20 matched tasks with one `tdd` installation, versus 2 in 20 without it. The other installation has no measured outcomes. [Gather evidence](docs/tui/evidence-gap.png) explains what is missing before a comparison can inform a recommendation. A task can appear under several skills but counts only once in the total at the top.

Press `Enter` to inspect test results, command exit status, and user corrections. A successful test command alone doesn't prove the tests passed. Tokens, estimated cost, duration, and tool calls cover the entire task.

The interface is in English. Sikill recognizes task descriptions and explicit feedback in both English and Indonesian.

To assess `tdd`, Sikill can compare tasks that loaded `code-review` + `tdd` against tasks that loaded only `code-review`. The agent, project, task type and model must match. See [recommendations and thresholds](docs/metrics.md#recommendations) to understand why a skill appears in **Needs review**.

> [!IMPORTANT]
> A recorded load doesn't prove the agent followed the instructions or that the skill caused the outcome. Check individual tasks before changing a skill.

### CLI and JSON

```text
sikill [--agent ID ...] [--sessions DIR] [--skills DIR ...] [--db FILE]
       [--agents] [--json] [--inspect] [--no-motion]
```

| Option | Behavior |
| --- | --- |
| `--agent ID` | Scan one agent. Repeat or separate IDs with commas. The default scans all local sources. |
| `--agents` | Show agent IDs and local evidence across all history, including subagents. Add `--json` for a machine-readable list. |
| `--sessions DIR` | Replace automatic discovery. Read OMP JSONL by default, or choose a single `--agent ID` for a [transcript import](#local-agents-and-imports). |
| `--skills DIR` | Replace the default inventory with a directory containing `*/SKILL.md`. Repeat for multiple directories. |
| `--db FILE` | Choose a new file or an existing Sikill cache. Other databases are rejected. Defaults to `~/.sikill/stats.sqlite`. |
| `--json` | Print a 30-day report for all projects, including scan-wide `diagnostics`, and exit. |
| `--inspect` | Show relative warning locations in the interactive dashboard only. |
| `--no-motion` | Start without animations. |
| `-h`, `--help` | Show CLI help. |

Sikill prints JSON when either input or output isn't an interactive terminal. Read `coverage` for overall evidence coverage, `main[].impact` for individual skills, and `combinations[].contrasts` for matched comparisons. Unlike **Unobserved**, `unused` keeps separate inventory entries by source.

Read [scan diagnostics](docs/metrics.md#data-gaps) in `diagnostics[]`. A clean scan returns an empty array. `--inspect` never adds file locations to JSON.

For a project's local inventory, start Sikill in that project's directory. Changing the project filter doesn't scan another directory. Use `--skills` to choose the inventory explicitly.

To inspect the evidence without opening the dashboard, run `npx sikill@latest --agents --json`. It returns an array. A regular report includes that array as `agents`. The [agent totals](docs/metrics.md#agent-status) cover the **whole scan**, including subagents, while the chart covers main sessions in the selected period.

### Upgrading JSON consumers

Since v0.3.1, Sikill groups skills by name. Update consumers that treated a row as one installation.

| Previous lookup | v0.3.1 and later |
| --- | --- |
| `main[].source`, `subagents[].source` | Iterate `sources[]` on the row. Each installation has `source`, `sessions` and `loads`. |
| `main[].comparisons`, `main[].impact.exploratory` | Read `comparisons` and `exploratory` under `main[].sources[]`. |
| `pairs[].skills[].source`, `combinations[].skills[].source` | Read the array of source IDs in each member's `sources`. |

Use the [row totals](docs/metrics.md#sessions-and-activity) for distinct sessions and tasks. Adding per-source counts can count the same session or task twice. The row's recommendation is the highest priority among its sources, not a new comparison of pooled samples.

## Data sources

Sikill can match a Claude Code `Read` to its result or inspect a completed OpenCode tool call in SQLite. It accepts a load only when the record establishes that instructions entered context at a known time. A filename, slash command or token count alone is insufficient. See [counting rules](docs/metrics.md#skill-identity-and-loads).

The [source registry](src/agents.ts) lists platform paths and overrides. On Windows, desktop data often lives under `%APPDATA%` or `%LOCALAPPDATA%`. On macOS, check `~/Library/Application Support`. Linux defaults include `~/.config` and `~/.local/share`.

| Setting | Effect |
| --- | --- |
| `PI_CODING_AGENT_DIR` | Changes the OMP root for `sessions/`, `skills/` and `managed-skills/`. A leading `~/` uses your home directory. |
| `CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GEMINI_CLI_HOME` | Override the corresponding client's default history root. |
| `TOKSCALE_CONFIG_DIR`, `TOKSCALE_HEADLESS_DIR` | Point to existing local caches or headless captures. Tokscale does not need to be installed. |
| `TOKSCALE_EXTRA_DIRS` | Adds comma-separated `id:path` directories using each client's filename rules. Use `--sessions` instead to replace discovery. |
| `SIKILL_REDUCED_MOTION=1` | Starts the dashboard without motion. |

### Shared stores

- Codex rollouts identifying OpenClaw or Sakana belong to `openclaw` or `sakana`, respectively.
- Codebuff and Freebuff can share a directory. The recorded root agent distinguishes their sessions. The MiMo clients share databases and use the session version.
- `--agent synthetic` can read other clients' transcripts to identify the `synthetic`, `glhf` or `octofriend` provider or an `hf:` model. Use `--sessions` to restrict file access to a specific history directory.

### Local agents and imports

To import local history for any agent, put one transcript per file in a separate directory and run, for example:

```sh
npx sikill@latest --agent warp --sessions ./exports --skills ./skills --db ./stats.sqlite --json
```

Without `--agent`, `--sessions` reads only OMP `.jsonl` files. With one `--agent ID`, Sikill assigns the import to that ID, even if the transcript names another provider. Named imports accept these formats:

- For JSON (`.json` or `.chat`), use an array of events or an object with `messages`.
- For `.jsonl` or `.ndjson`, put one event on each line. These files can also end in `.gz`, `.zst` or `.zstd`.
- For a supported agent database (`.db`, `.sqlite` or `.sqlite3`), put a consistent copy in the import directory. Use a separate file for `--db`. That option selects the writable Sikill cache, not the history to import.

For a portable transcript, use one session header per file. A second header can cause Sikill to skip the entire file. Use each event's actual time and omit `path` if unknown. Only use `skill_loaded` when the record contains the delivered instructions.

```jsonl
{"type":"session","id":"example","cwd":"/work/demo","timestamp":"2026-12-01T09:00:00Z"}
{"role":"user","content":"Review this change","timestamp":"2026-12-01T09:00:01Z"}
{"type":"skill_loaded","name":"audit","path":"/work/demo/skills/audit/SKILL.md","content":"Check the changed behavior.","timestamp":"2026-12-01T09:00:02Z"}
```

Use **All time** in the terminal if these dates fall outside the 30-day JSON window. `--sessions` never adds the default history directories. Use `--skills` and `--db` too to isolate inventory and cache.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Bun reports `Script not found` or `bunx` hangs on Windows | Use `bun x --bun sikill@latest --help`. The `x` tells Bun to fetch the package. `--bun` runs the launcher without Node.js. |
| Sikill reports a missing platform package | Enable optional dependencies and reinstall. If a new release still returns a registry `404`, retry after the package is available or use a [native download](#native-downloads). |
| Empty chart | Press `d` and select **All time**. Press `?` then `End` to see local agent data. Press `Esc`, `2`, then `Tab` for subagent activity. |
| A warning persists after filtering | [Locate the affected file](#find-a-scan-warning). Filters do not change scan warnings. Press `r` after correcting the problem. |
| Sikill rejects the file passed to `--db` | Leave that file intact. Choose a new cache filename outside the import directory and rerun the scan. See [cache recovery](docs/architecture.md#cache-and-refresh). |
| A compressed export shows no loads | Supply one `--agent ID`. For `invalid-compression`, check the filename extension and try a fresh export. |
| Agent appears but has no loads | Check its [status](docs/metrics.md#agent-status). For `usage-only`, import a transcript with instructions and timestamps. |
| Claude Desktop reports `unrecognized` | The binary IndexedDB manifest identifies a store, not a verified load. Use retained Code or Cowork JSONL, or import an export. |
| No comparison in Impact | Check for a known project, task type, model and measured outcomes. A baseline must come from the same agent. |
| JSON instead of the dashboard | Run without pipes or redirection in an interactive terminal. |
| Linux loader or OpenTUI error | Match the archive to your architecture and libc. If both loaders are installed, set `OPENTUI_LIBC=musl` or `OPENTUI_LIBC=glibc` before building or running from source. Standalone builds embed the selected renderer. |

## Privacy

Sikill scans local logs at startup and when you press `r`. The cache stores metrics and identifiers, not conversation text, code, commands, or tool output. Check project names, skill names, and session IDs before sharing JSON or screenshots.

`--inspect` keeps warning locations in memory, outside the cache and JSON reports. Relative paths can identify projects or sessions in screenshots. Pressing `c` copies an absolute path, which may persist in clipboard history.

## Development

Start with the [isolated example](docs/development.md). Use [the contribution guide](CONTRIBUTING.md#verify-the-change) to choose tests for the affected readers and reports. The [documentation index](docs/index.md) links to the architecture, terminal design, [agent instructions](AGENTS.md) and [changelog](CHANGELOG.md).

## Acknowledgments

[Tokscale](https://github.com/junhoyeo/tokscale) inspired the terminal layout and client registry. Sikill uses [OpenTUI](https://github.com/anomalyco/opentui) for the dashboard and [Bun](https://bun.sh/) for the runtime, SQLite and standalone builds.
