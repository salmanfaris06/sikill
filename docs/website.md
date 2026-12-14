# Sikill homepage

The [React homepage](../web/) uses synthetic sessions and does not read local agent history. To see your own report, [run Sikill in a terminal](../README.md#run-with-npm-or-bun).

From the repository root, use Bun to install the website dependencies and start Vite:

```sh
cd web
bun install --frozen-lockfile
bun run dev
```

Open the local URL that Vite prints. To build the site, run `bun run build` in `web/`. Serve `web/dist/` over HTTP or run `bun run preview` from `web/` to check the build.

## Explore the sample report

Select **Sample report** to follow `tdd` through 30 days of synthetic sessions. **Sessions** shows when the skill loaded. **Companions** shows which other skills loaded alongside it. **Outcomes** compares similar tasks with and without the skill. Select a terminal screenshot to open it at full size.

Select **Copy** at the top of the page or just above the FAQ, then paste `npx sikill@latest` into your terminal. Each copy field has a GitHub button beside it. If your browser blocks clipboard access, copy the selected command manually.

The **Agents** list scrolls automatically. Use the pause button to stop it. If you prefer reduced motion, the page shows a static list instead.

## Design decision: Field

Field follows one skill through the report. The page uses the dark [Vega theme by Faiz](https://github.com/julianromli/shadcn-vega-faiz) with Inter Regular for paragraphs and Inter Medium for headings and controls. The bright **Copy** button stands out against the neutral surfaces. The moonlit opening and sunset use muted colors and a fine halftone pattern. The pattern stays behind the text and terminal screenshots.

Use the arrow keys to switch chapters when the chapter selector has focus.

The previous Signal design and the Pulse prototype put two rankings first. Dusk offered a broader tour of the dashboard. Field gives up interactive rankings and shows the terminal farther down the page so visitors can follow one example from a recorded load to a comparison.
