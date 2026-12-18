# Online

Online is a live uptime comparison of Claude, OpenAI, and GitHub, built with Vite and vanilla JavaScript.

A GitHub Action fetches status data every 3 hours from the providers' public status APIs, pages, and feeds, and commits the result. The workflow then triggers a GitHub Pages deploy.

## How It Works

The site pulls a 90-day rolling window of per-service status from `status.claude.com`, `status.openai.com`, and `githubstatus.com`. Daily statuses are normalized into compact status strings and turned into:

- aggregate health bars
- per-category comparison cards, plus an unscored Government card (Claude for Government vs OpenAI FedRAMP)
- weighted daily winners
- streaks, ties, and comeback moments

Historical cells are day-bucketed. Today's cell is refreshed from the current component summary so the live page and the latest bar stay aligned.

API and chat products are weighted more heavily than coding products.

## Methodology

- Claude source: `status.claude.com`
- OpenAI source: `status.openai.com`
- GitHub source: `githubstatus.com`
- Window: 90 days (rolling)
- Status classes: operational, degraded, partial outage, major outage, maintenance
- Daily scoring:
  - operational = 100%
  - degraded = 60%
  - partial outage = 30%
  - major outage = 0%
  - maintenance = 80%

## Repo Structure

```
index.html              page structure and metadata
vite.config.js          Vite config (base path /online/, dev and preview ports)
src/
  main.js               app logic, scoring, rendering
  config.js             scoring weights and constants
  styles.css            layout, theme, responsive styles
  data.js               offline fallback data (generated, see below)
  components.js         provider component → service maps (shared by scripts and the page)
  escape.js             HTML escaping for data inserted into the page
  incidents.js          active incidents and maintenance for the banner
public/
  data/status.json      live status (not in master; pulled from the data branch)
  og.png, favicon.svg   static assets
scripts/
  fetch-status.js       fetches APIs, normalizes, writes status.json
  openai-groups.js      assigns OpenAI incidents to tracked groups
  provider-status.js    parses provider pages and feeds
  refresh-seed.js       regenerates src/data.js from status.json
  smoke-test.js         validates status.json (--offline skips live checks)
  *.test.js             unit tests (node --test)
.github/workflows/
  fetch-status.yml      3-hourly cron action
  ci.yml                unit tests and offline smoke test
  deploy.yml            GitHub Pages deployment
```

## Data Pipeline

1. `fetch-status.yml` runs every 3 hours (or manually), starts from the previous `status.json` on the `data` branch, and writes `public/data/status.json`.
2. The full smoke test compares that file against the live provider pages. If it fails, nothing is committed.
3. On success the file is committed to the `data` branch and a Pages deploy is triggered. It lives there, not on `master`, so the bot can push without passing the checks `master` requires.
4. If a run fails, the workflow opens a `fetch-failure` issue and closes it when a later run succeeds. The site also shows a banner when the data is more than 24 hours old. `status.json` is only rewritten when the content changes, so a shorter threshold would false-alarm during quiet stretches.

`src/data.js` is the fallback shown when `status.json` and the browser cache are both unavailable. It is a snapshot and does not update itself. Refresh it occasionally with `npm run fetch && npm run seed`, then commit.

Uptime on the scoreboard, cards and GitHub section is computed for the selected range from daily outage minutes with the providers' own formula (major minutes + 30% of partial minutes; degraded does not count). Claude and GitHub minutes come from their uptime calendars; OpenAI's come from the outage windows embedded in its status page (`extractOpenAIImpactMinutes`). The smoke test checks that the 90-day result reproduces each provider's published uptime, so a format change fails the fetch instead of publishing wrong numbers.

The banner under the header lists active incidents for all three providers and maintenance that is in progress or starts within 7 days (Claude and GitHub; OpenAI publishes none). The page reads these live from the providers' public APIs every 60 seconds, so they are not part of `status.json`.

If OpenAI adds a status component, the smoke test warns that it is unassigned. Add it to `OPENAI_COMPONENT_GROUPS` in `src/components.js`. Claude and GitHub components go in `CLAUDE_COMPONENT_MAP` and `GITHUB_COMPONENT_MAP` there; map a component to `null` to ignore it. Each service must have exactly one live source component, or the fetch fails.

## Running Locally

```bash
npm install
npm run fetch   # pull latest status data
npm run dev     # start Vite dev server
```

The site is served under `/online/`, so open http://localhost:3000/online/ (override the port with `VITE_DEV_PORT`). `npm run build` writes to `dist/`, and `npm run preview` serves it on port 4173 (`VITE_PREVIEW_PORT`). CI runs on Node 22, 24, and 26.

`npm run data:pull` copies the latest committed `status.json` from the `data` branch into `public/data/` without calling the providers. CI and the Pages deploy use it too.

## Testing

```bash
npm test            # unit tests + offline smoke test (no network)
npm run test:live   # also compares status.json to the live provider pages
```

Both need `public/data/status.json`, so run `npm run data:pull` or `npm run fetch` first. `npm test` validates structure and internal consistency, so it does not depend on live provider state. `npm run test:live` additionally checks history alignment and real-time status against the providers, and is only meaningful right after `npm run fetch`.

## Limitations

- Daily rollups compress incidents into a simpler comparison model.
- Some source systems expose richer data than others, so the comparison involves normalization.
- This is an independent interpretation of public status data, not an official benchmark.
- GitHub Pages doesn't support custom caching headers, so `status.json` is fetched on every page load.

## License

MIT. See [`LICENSE`](./LICENSE).
