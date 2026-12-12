# Sikill terminal design

The [Overview capture](docs/overview.png) shows the normal reading order: scope, active tab, totals, chart, ranking, then available keys. The daily chart counts loads. The ranking counts sessions. Keep the unit next to each value, even when the two lists happen to have the same totals.

## Layout by terminal size

| Space | What stays visible |
| --- | --- |
| 80×24 | Scope, navigation, daily chart when there are loads, ranked rows and keyboard hints. |
| 36×11 | Scope, active tab, essential counts, selection and a way back or out. Drop the chart and secondary columns before the primary count. |
| Below 36 columns or 11 rows | A resize hint. During search, show how to cancel it. |

Reserve a cell at each side. At 20 rows or more the dashboard adds blank lines between sections. Keep the footer in view when lists scroll. In narrow navigation, `‹` and `›` indicate tabs outside the viewport. See [screen layout](src/tui.ts) and [navigation](src/chrome.ts).

## Color and symbols

Use the existing [tone names](src/view.ts) when building a row. The `ink` palette in [the renderer](src/tui.ts) owns their values. The terminal background is `#0d1320`.

| Tone | Appearance | Job |
| --- | --- | --- |
| `normal`, `muted`, `rule` | `#dce5f3`, `#9aaac2`, `#3b4b64` | Data, supporting labels and separators respectively. |
| `accent`, `highlight` | `#75ddff`, `#c5afff` | Section names and shortcut keys; scope and position. |
| `active` | `#0c1726` on `#75ddff` | Current tab, with its icon, shortcut and name. |
| `selected` | `#eefaff` on `#203951` | Current row with a `›` cursor. Search uses the same colors. |
| `read`, `command`, `other` | `#63e6bb`, `#ffab80`, `#b3a0ff` | `█` reads, `▓` commands, `░` other loads. Keep the legend label and its count together. |
| `warning`, `error` | `#ffcf75`, `#ff8c9c` | `!` for warnings or review, `×` for a failed scan. Include a text explanation. |

Use the [tab icons](src/chrome.ts) consistently across navigation and headings. In a picker, `●` marks the applied option and `○` an alternative. Moving the cursor changes the selection, not the active filter. Pair each [Impact recommendation](src/impact-view.ts) with its word or short label so it remains readable without color.

## Names and numbers

- Measure display cells. Use `clip`, `wrap` and `cell` in [view.ts](src/view.ts) to handle wide characters and remove terminal controls from user text. Align numeric columns on the right.
- Use [displayNames](src/dashboard.ts) for lists. Keep a distinguishing suffix when project or source labels collide. Keep full identifiers in details and filter values. **Unobserved** groups by name; its details list the sources.
- Label a missing measurement as unknown or unavailable. A zero means Sikill measured a zero. See [metric definitions](docs/metrics.md).
- Keep the agent ID visible in comparisons. Preserve the agent prefix in session references. A skill's source identifies its instruction file, not the agent that read it.

## Interaction and states

Navigation responds immediately. `Enter` opens the selected row or applies a filter. `Esc` cancels a pending search or picker and returns from details. Use the [shortcut table](README.md#keyboard-shortcuts) for the full key map.

Distinguish no activity, no search matches and insufficient evidence. Name the next useful action. During a scan, show the requested scope. After a failure, `r` retries it; `Esc` can return to the previous report when one exists.

`?` then `End` shows **Local agents · all history**. Keep these [scan-wide statuses](docs/metrics.md#agent-status) separate from filtered activity. Omit absent agents here; `--agents` lists them. Verify that `Esc` restores the selected row at both terminal sizes.

Motion is limited to scan progress and the Overview chart's color transition. `--no-motion` or `SIKILL_REDUCED_MOTION=1` starts with static feedback. `m` toggles motion outside search. All values and actions must remain available with motion off.

For a change, use the [terminal verification checklist](CONTRIBUTING.md#verify-the-change) with synthetic data. Include a wide name, two labels that collide, an empty view and a resize while a row is selected.
