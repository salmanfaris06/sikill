# Sikill homepage

The [React homepage](../web/) uses synthetic sessions and does not read local agent history. To see your own report, [run Sikill in a terminal](../README.md#run-with-npm-or-bun).

From the repository root, use Bun to install the website dependencies and start Vite:

```sh
cd web
bun install --frozen-lockfile
bun run dev
```

Open the local URL that Vite prints. To build the site, run `bun run build` in `web/`. Serve `web/dist/` over HTTP or run `bun run preview` from `web/` to check the build.

Set `SITE_URL` to the public homepage address when you build for a host:

```sh
SITE_URL=https://example.com bun run build
```

In PowerShell, run `$env:SITE_URL = 'https://example.com'` before `bun run build`. The address goes into the canonical link, `sitemap.xml`, `robots.txt` and the [link preview](#design-decision-link-preview). Without it, the build prints a warning and leaves them out, and many platforms show the link without an image. A site under a subpath gets no `robots.txt`, because crawlers only read that file at the root of a domain.

The build also writes the homepage content into `index.html`, so crawlers that skip JavaScript can read it. The browser then attaches React to that markup, so the first render in [`App.jsx`](../web/src/App.jsx) can't depend on the window, the date or random values. Both steps live in [`web/html.js`](../web/html.js).

## Explore the sample report

**Follow the tracks** ranks 14 skills from 30 days of synthetic sessions. One print stands for about ten sessions. Select a skill to see its sessions, loads, shared sessions and sessions with no known outcome. On a narrow screen, the details open under the selected row.

**See where a skill trips** compares failed test commands in 20 matched tasks with `tdd` and 20 without it. Each print is one task. A tripped print is a failure.

The values live in [`web/src/sample.js`](../web/src/sample.js) and match the [terminal screenshots](tui/). If you regenerate the screenshots from different data, update both.

Select **Copy** at the top or bottom of the page, then paste `npx sikill@latest` into your terminal. If your browser blocks clipboard access, copy the selected command manually.

## Page not found

`bun run build` also writes `web/dist/404.html`. Configure your host to serve it with status 404 for unknown addresses. Many static hosts pick up that filename without configuration. The page loads its files from the domain root, so change `<base>` in [`web/404.html`](../web/404.html) if you publish under a subpath.

The dev server answers unknown addresses with the homepage. Open `/404.html` to see this page.

### Design decision: Stomp

A giant 404 stands on the mint ground from the end of the homepage. After 550ms the foot drops and flattens the zero. Press the foot to repeat it. If you prefer reduced motion, the zero is already flat and the foot can't be pressed.

- **Ways out:** The main button returns to the homepage. A second link opens a GitHub issue titled with the failed address, which visitors can edit before they submit it.
- **Motion:** The drop takes 620ms and lands halfway through. A repeat takes 900ms, because the foot has to lift first.
- **Cost:** The foot already appears twice on the homepage, and the page doesn't suggest the address you meant.

We compared it with three other prototypes:

| Direction | Idea | Trade-off |
| --- | --- | --- |
| Quiet | One sentence and a trail that stops | Easiest to forget |
| Closest | Ranks 13 destinations by how closely they match the address | Adds a list of links to maintain |
| Wander | Lost footprints follow the pointer to four exits | The most animation code, and little of it works on touch |

## Design decision: Footprint

Footprint starts from the logo. "Sikil" is Javanese for foot, so a recorded load becomes a footprint and a failed task becomes a stumble.

- **Color:** The page is flat amber, white, ink and mint. Amber and mint come from the terminal's warning and read colors.
- **Type:** Bowlby One sets headings and counts. Karla sets everything else.
- **Leg:** The drawing has no top edge, because a closed line there made the foot look severed. The leg always rises out of its frame: the line under the header or the top of a section. On phones it runs up the right edge with the copy on its left. The 404 page puts the text below the foot instead. [`foot.webp`](../web/src/foot.webp) holds 2.6 widths of extra leg for tall screens. The logo and favicon use an outlined amber badge for the same reason.
- **Line:** One 3px ink outline matches the weight of the logo drawing. The page uses no shadows or gradients. The scrollbar follows the same rule: an ink pill in an outlined amber gutter.
- **Header:** It stays at the top while you scroll, and linked sections start right under its line. `--mast` in [`styles.css`](../web/src/styles.css) holds its height, which shrinks on landscape phones.
- **Motion:** The foot falls, strikes its heel and slaps its toes down over 600ms. Each foot lands once, when it is on screen and its image has loaded. The matched-task prints walk in from left to right the first time you reach them. Menus and answers open without animation when you use the keyboard. The letters in the footer drop onto the ground line once. If you prefer reduced motion, the feet fade in and the prints and letters stay still.

Footprint gives up the terminal screenshots on the page and links to them from the footer. The joke won't suit everyone.

We compared it with the previous design and six other prototypes:

| Direction | Idea | Why we passed |
| --- | --- | --- |
| Field (previous) | Follow one skill through three terminal screenshots | Never used the logo or the meaning of the name |
| Console | A working copy of the terminal dashboard | Dense for newcomers, and every dashboard change would need a second implementation |
| Broadsheet | One comparison told as a newspaper story | Asks visitors to read before they see the product |
| Poster | One number per screen at full size | The longest page with the least detail |
| Manual | A man page with a command builder and client search | Assumes visitors already want Sikill |
| Trace | Scrolling reads one log line by line | The point only lands after scrolling |
| Guess | Visitors guess a number before they see it | Asks for effort before it explains the product |

Earlier rounds rejected Signal, Pulse and Dusk.

## Design decision: Footer wordmark

The footer sets the name across the full page width, standing on a 12px ink ground line. "Sikil" is white with an ink outline, like the foot above it. The last "l" is solid ink. The links are the same nine as before.

- **Outlines:** The letters are SVG paths taken from Bowlby One, so the 3px outline gets round joins and the size doesn't depend on font metrics. Edit them in [`web/src/Footer.jsx`](../web/src/Footer.jsx).
- **Motion:** Each letter falls 22% of its height over 380ms, 45ms after the one before it. A letter lifts 5% under the pointer.
- **Cost:** At 1440px wide the footer takes about 590px, up from 152px.

We compared it with the previous footer and two other prototypes:

| Direction | Idea | Why we passed |
| --- | --- | --- |
| Current (previous) | One ink strip with a sentence and nine links | The meaning of the name was easy to miss |
| Index | Three ruled rows with a hint for each link | The flattest option, and about 1,150px tall on a phone |
| Walk | Footprints walk to the link you point at | Needs a pointer, and repeats the prints in Outcomes |

We also tried solid ink letters with an outlined last "l". It read as a missing glyph.

## Design decision: Link preview

Shared links show the homepage question on amber, with the foot standing beside it. The picture is [`web/src/og.png`](../web/src/og.png), 1200 × 630 pixels. Its tags are in [`web/index.html`](../web/index.html).

- **Text:** The question is 88px Bowlby One, broken by hand after “skills” and “a”. The name is 44px Bowlby One and the tagline is 32px Karla. All three start 64px from the left edge.
- **Foot:** [`foot.webp`](../web/src/foot.webp) at 640px wide, 40px above the bottom edge. The heel runs 36px past the right edge and the leg leaves through the top.
- **Size:** The question stays readable at 360px wide, the narrowest preview we tried.
- **Cost:** It repeats the homepage hero. Apps that keep only the middle square cut the question.
- **Updates:** The picture is a static export. Replace it if the question, colors or foot change. The build gives each version a new address, so platforms fetch it again when they next read the page.

We compared it with four other prototypes:

| Direction | Idea | Why we passed |
| --- | --- | --- |
| Leg | “Sikil” in letters, with the leg as the last “l” | Can read as “Sikil”, and small text has to explain the product |
| Stumble | Failed tests in matched tasks, 8 with `tdd` and 2 without | Slow to read, and sample numbers can pass for a claim about `tdd` |
| Terminal | The dashboard on amber | Hard to read at 360px, and every dashboard change would need a new picture |
| Sole | One footprint made of skill names | Doesn’t say what Sikill does, and its white ground disappears in light feeds |
