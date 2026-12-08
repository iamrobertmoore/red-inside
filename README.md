# Red Inside

![A green status report on a watermelon, cut open to show its one hidden risk in large type, with the honest sentence on a tag beside it](docs/cut.png)

**Paste a status report. See what the cheerful wording hides, and get the honest sentence to send instead.**

[Open the live site](https://cool-lolly-9aaccd.netlify.app) · [How it uses Netlify](#how-it-uses-netlify) · [Run it yourself](#run-it-yourself)

Project people have a name for it: a watermelon report. Green outside, red inside. Every line in it is true, the status says green, and the thing that will sink the date sits in a phrase like "once the environment is ready".

I run project delivery for a living. Red Inside reads a weekly status report the way an experienced delivery lead would. It names the one risk a sponsor would most want to hear about today, quotes the exact words that hide it, and writes one kind, specific sentence the team could send instead, ready to copy into the update.

It also keeps a team's row. Each new week is read together with the weeks before it, so it catches what one report can't show: a freeze date that moved twice, a renewal that has been "in final approval" for a month, a contingency week that quietly disappeared.

## Try it

| Try this | Watch what happens |
|---|---|
| [Open the site](https://cool-lolly-9aaccd.netlify.app) and wait three seconds | A sample team's cheerful report cuts itself open. The red inside shows one risk in large type, the tag is stamped "Reported green", then "82% red inside", and the honest sentence types out ready to copy. |
| Click the six melons in the "Graded green six weeks running" row | The same team, week by week. Every report said green. Read with the weeks before it, the inside goes from 52% to 82% red. |
| Click "Paste your own report", then "Keep this on a team row" | Your report gets the same cut. Save it and you get a private row at its own link. Next week's report is read with this one. |

The four other crates (an app release, a kitchen extension, a school play, a CRM migration) are invented samples too. Nothing on the landing page needs any input.

## How it uses Netlify

| | What it does | Where |
|---|---|---|
| 1 | **AI Gateway** does every live reading. The function calls Claude Sonnet 5.5 with no provider key in the code, asks for a structured answer, and checks each quoted phrase really appears in the report before showing it. | `netlify/functions/slice.mts`, `lib/analysis.ts` |
| 2 | **Netlify Database** keeps each team's row, one slice a week. When a team adds a week, up to five earlier weeks come back out of the database and go to the model with it. That's how it spots drift. | `netlify/functions/boards.mts`, `lib/server.ts`, `netlify/database/migrations/` |
| 3 | **Netlify Database** also holds the sample team's six weeks (a migration seeds them), the analysis cache keyed by a hash of the report, and a daily count of live readings. | `0003_demo_board.sql`, `lib/server.ts` |
| 4 | **Functions rate limits and cache tags.** Six readings a minute per visitor. Row pages are served from the CDN and purged by tag the moment someone saves a week. | `config` in both functions |

## Keeping it free

The site has to stay live and free, so it's built to cost almost nothing at rest:
- Every sample and the whole demo row are precomputed, so the landing page never calls the model.
- Reports are 60 to 4,000 characters. A repeat of the same report comes from the cache.
- Live readings are capped per day (15 by default). Past the cap, the samples still work and the page says so.
- Reports you paste but don't save are deleted after two days. Rows live at an unguessable link.

## What went wrong while building it

- **Blank answers and flat scores.** A smaller model sometimes left fields empty and scored every week about the same. Now it uses Sonnet at low effort, a schema with minimum lengths, a prompt rule that every field is filled, and one retry if the answer is unusable (`lib/analysis.ts`, `slice.mts`).
- **Scores that didn't climb.** Read one at a time, the sample team's weeks scored in a jumble. Reading each week with the ones before it, plus a written scale for what each score band means, gave the climb from 52 to 82 you see in the row.
- **A read-only row that wasn't.** The local dev server probes POST paths with extra suffixes, and one of those probes created a new row. Routes are now parsed strictly and anything else is a 404, with tests (`boardIdFromPath` in `lib/board.ts`).
- **Tiny type with reduced motion on.** A blanket 0.01 ms transition meant the title was measured before its new size applied, so the fit settled on the smallest size. Reduced motion now turns transitions off instead (`site/src/styles.css`).

## What's real and what's sample

Fernhill Payments and every sample report are invented, and the page labels them as samples. Their readings were made by the same function and saved. Anything you paste is read live.

## Run it yourself

```bash
npm ci
npm test            # 22 tests
npx netlify dev     # http://localhost:8899
```

AI Gateway runs on the deployed site, so a pasted report shows a friendly error when run locally. Everything else, including the rows, runs against the local database emulator (`npx netlify database migrations apply`).

Stack: Vite and TypeScript with no UI framework, Netlify Functions, AI Gateway and Netlify Database. Built for Netlify Unwrapped 2026, Week 2 (Work tools), by Robert Moore.
