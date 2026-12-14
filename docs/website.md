# Sikill homepage

The [React homepage](../web/) uses synthetic sessions and does not read local agent history. To see your own report, [run Sikill in a terminal](../README.md#run-with-npm-or-bun).

From the repository root, use Bun to install the website dependencies and start Vite:

```sh
cd web
bun install --frozen-lockfile
bun run dev
```

Open the local URL that Vite prints. To build the site, run `bun run build` in `web/`. Serve `web/dist/` over HTTP or run `bun run preview` from `web/` to check the build.

## Design decision: Signal

Keep the dark background, blue radio telescope illustration and two rankings. Show five skills and five agents by default, with 30 days selected. Both tables use the same period. Stack them on narrow screens. Keep the launch command next to the link to the rankings.

The alternatives made comparison harder. Console put the rankings on separate tabs. Index showed skills for one selected agent at a time. Signal takes more vertical space on phones, but visitors can compare both rankings without switching views.
