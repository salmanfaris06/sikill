# Sikill terminal design

Overview shows the scope, active tab, totals, chart, top 15 skills and available keys. The daily chart counts loads. The ranking counts sessions. Shorten the chart before scrolling the ranking. Keep the unit next to each value. Skills shows the full ranking.

## Layout by terminal size

| Space | What stays visible |
| --- | --- |
| 80×24 | Scope, navigation, daily chart when there are loads, ranked rows and keyboard hints. |
| 36×11 | Scope, active tab, essential counts, selection and a way back or out. Drop the chart and secondary columns before the primary count. |
| Below 36 columns or 11 rows | Only the resize hint. Accept `Esc` to cancel an active search or `q` to quit outside search. |

Reserve a cell at each side. At 20 rows or more the dashboard adds space between sections. Keep the footer in view when lists scroll. In narrow navigation, `‹` and `›` indicate tabs outside the viewport. See [screen layout](src/tui.tsx) and [navigation](src/ui/termcn.tsx).

At 78 columns or more, Overview groups sessions, skills, loads and active days above the chart. **Load sources** shows the split across the entire selection, even when one chart bar covers several days. The peak hour uses local time. The current streak ends today. Shorter terminals drop streaks first. Review and unobserved counts sit beside the ranking heading.

When space permits, Overview and the Main and Subagents views in Skills show **Last 7d**. Each bar represents one day of unique sessions, from oldest to newest. A dot means zero. Each row uses its own seven-day peak. Press `t` for exact counts. Hide the column when the report covers fewer than seven days. The selected skill's summary counts loads by method, not sessions. Unobserved shows the number of installations for each name.

In Impact, the coverage bar compares tasks with observed outcomes to all tasks for that skill. It does not measure success. A dash means no denominator. The report summary stays in scope when the review filter is on.

Overview, Skills and Impact show one row per name, without provider labels or source numbers. Details use a compact summary, section dividers and right-aligned values. Stack long values below their labels rather than clipping IDs. Skills lists sessions and loads by source. Impact lists observed tasks and the recommendation for each source. Identify the source behind the opening evidence.

Impact details open with the exact comparison behind **Review**. For **Prioritize fixes**, show the same installation and indicator in two different projects, with separate counts and differences. Use the [report's recommendation](src/impact.ts) rather than selecting evidence again in the view. Show task outcomes and averages next, then full exact and similar matches before exploratory comparisons. A difference in rates does not establish a cause.

**Gather evidence** explains the first gap for the selected skill: no qualifying tasks, no measured outcomes, missing grouping details or no exact comparison. If exact comparisons exist, show the one missing the fewest measurements to reach 10 on each side. Keep the first on ties. Show measured task counts before long group labels. Do not combine groups or count unknown outcomes.

Activity → Daily shows 24 local hours when space permits. Each day's tallest bar marks its busiest hour. Dots mark hours without loads. Compare daily totals in **Loads**, not by bar height. Projects sorts by loads and Sessions shows the latest load first.

Patterns shows the observed tasks and total tasks for each pair or combination. The bar encodes the same coverage as Impact. A pair can occur within a larger set. Combinations count only the full set. The summary follows the selected row because a task can contribute to several pairs.

Show one row per set of skill names in Pairs and Combinations. Press `Enter` to see all contributing source IDs for each name. Keep exact comparisons separate by source.

## Color and symbols

Use the existing [tone names](src/view.ts) when building a row. The [terminal theme](src/ui/theme.ts) defines text and surface colors. The terminal background is `#0d1320`.

| Tone | Appearance | Job |
| --- | --- | --- |
| `normal`, `muted`, `rule` | `#dce5f3`, `#9aaac2`, `#3b4b64` | Data, supporting labels and separators respectively. |
| `accent`, `highlight` | `#75ddff`, `#c5afff` | Section names and shortcut keys; session trends and position. |
| `active` | `#0c1726` on `#75ddff` | Current tab, with its icon, shortcut and name. |
| `selected` | `#eefaff` on `#203951` | Current row with a `›` cursor. Search uses the same colors. |
| `read`, `command`, `other` | `#63e6bb`, `#ffab80`, `#b3a0ff` | `█` reads, `▓` commands, `░` other loads. Keep the legend label and its count together. |
| `warning`, `error` | `#ffcf75`, `#ff8c9c` | `!` for warnings or review, `×` for a failed scan. Include a text explanation. |

Use the [tab icons](src/dashboard.ts) in navigation. Brackets mark the active view in Skills, Activity and Patterns. In a picker, `●` marks the applied option and `○` an alternative. Moving the cursor changes the selection, not the active filter. Pair each [Impact recommendation](src/impact-view.ts) with its word or short label so it remains readable without color.

## Names and numbers

- Measure display cells. Use `clip`, `wrap` and `cell` in [view.ts](src/view.ts) to handle wide characters and remove terminal controls from user text. Align numeric columns on the right.
- Use [displayNames](src/dashboard.ts) for project labels. Keep a distinguishing suffix when projects share a name. Keep full identifiers in details and filter values. **Unobserved** groups by name; its details list the sources.
- Label a missing measurement as unknown or unavailable. A zero means Sikill measured a zero. See [metric definitions](docs/metrics.md).
- Keep the agent ID visible in comparisons. Preserve the agent prefix in session references. A skill's source identifies its instruction file, not the agent that read it.

## Interaction and states

Navigation responds immediately. `Enter` opens the selected row or applies a filter. `Esc` cancels a pending search or picker and returns from details. Use the [shortcut table](README.md#keyboard-shortcuts) for the full key map.

In long details, `1–18/…` means the first 18 lines are visible and the total is not yet known. Scroll to the bottom or press `End` to see the exact total. `Home` returns to the first page. Trends show the full day count from the start when scrolling is available.

Distinguish no activity, no search matches and insufficient evidence. Name the next useful action. During a scan, show the requested scope. After a failure, `r` retries it; `Esc` can return to the previous report when one exists.

`?` then `End` shows **Local agents · all history**. Keep these [scan-wide statuses](docs/metrics.md#agent-status) separate from filtered activity. Omit absent agents here; `--agents` lists them. Verify that `Esc` restores the selected row at both terminal sizes.

Press `w` from a list for **Scan diagnostics**. Show the scan-wide scope, source, issue and count. Keep counts visible on narrow terminals and wrap the full issue in details. After `r`, follow the same source and issue if still present. If resolved, return to the updated warning list, not another issue's details.

With `--inspect`, `Enter` opens the affected locations first. Show the filename on narrow screens and wrap the relative location in details. Keep `o` and `c` available only for a selected location. After a rescan, follow the file by path, never by row number. Return to the list if that file no longer has the issue.

The first scan centers the `sikill` wordmark in OpenTUI's `tiny` font above the `material` spinner and the requested scope. During a refresh, keep the current report visible and show progress in the footer. The spinner indicates activity, not a percentage. Show results as soon as they arrive.

On the first scan, the wordmark brightens from left to right over 800 ms. The spinner has a bright leading edge and a fading trail. Never delay a report to finish an animation.

When the Overview chart first appears or its data changes, the bars brighten from bottom to top over 256 ms. If the chart is hidden, start the transition when it becomes visible. Resizing a visible chart keeps the original end time. Show final bar heights, counts and labels from the first frame.

`--no-motion` or `SIKILL_REDUCED_MOTION=1` starts with static feedback. `m` toggles motion outside search. All values and actions must remain available with motion off.

For a change, use the [terminal verification checklist](CONTRIBUTING.md#verify-the-change) with synthetic data. Include a wide name, two labels that collide and an empty view. Shrink the terminal below the minimum with a warning location selected. Press an arrow key, `Enter`, `o` and `c`. No folder should open and the clipboard should stay unchanged. Restore the window and verify that the same location is selected.
