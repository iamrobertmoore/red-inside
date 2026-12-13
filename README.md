# Red Inside

![A green status report sits on a whole watermelon; the melon cuts itself open to show its one hidden risk in large type, and the tag beside it is stamped "82% red inside" and types out the honest sentence](docs/demo.gif)

**Paste a status report. See what the cheerful wording hides, and get the honest sentence to send instead.**

[Open the live site](https://cool-lolly-9aaccd.netlify.app) · [How it uses Netlify](#how-it-uses-netlify) · [Run it yourself](#run-it-yourself)

Project people have a name for it: a watermelon report. Green outside, red inside. Every line in it is true, the status says green, and the thing that will sink the date sits in a phrase like "once the environment is ready".

I run project delivery for a living. Red Inside reads a weekly status report the way an experienced delivery lead would. It names the one risk a sponsor would most want to hear about today, quotes the exact words that hide it, and writes one kind, specific sentence the team could send instead, ready to copy into the update.

Before you see that risk, a second model from a different provider checks it against the report and stamps its verdict on the tag: confirmed, partly confirmed or disputed, with one line of evidence. If it disputes the risk, the report goes back to the first model once, with the objection, and the new reading is checked again. A single model's opinion is easy to wave away in a status meeting; a second one from another provider agreeing with it is harder to dismiss.

It also keeps a team's row. Each new week is read together with the weeks before it, so it catches what one report can't show: a freeze date that moved twice, a renewal that has been "in final approval" for a month, a contingency week that quietly disappeared.

## Try it

| Try this | Watch what happens |
|---|---|
| [Open the site](https://cool-lolly-9aaccd.netlify.app) and wait three seconds | A sample team's cheerful report cuts itself open. The red inside shows one risk in large type, the tag is stamped "Reported green", then "82% red inside", and the honest sentence types out ready to copy. |
| Click the six melons in the "Graded green six weeks running" row | The same team, week by week. Every report said green. Read with the weeks before it, the inside goes from 52% to 82% red. |
| Look under the six melons | "What moved, in the reports' own words": the code freeze going 4 Dec, 9 Dec, 11 Dec, performance testing losing its date twice, and go-live holding at 18 Dec all along. Each date is quoted from the saved reports. |
| Under the row, open "Show the query" | The two SQL statements behind the row, and how many rows Netlify Database returned in how many milliseconds before the edge cached the answer. |
| Under the row, click "Cut next week's report live" | Watch the reading happen. The tag ticks through each real step: five earlier weeks fetched from the database, then within a few seconds the risk Claude found, lit up on the label while Gemini checks it. Then the cut, about eight seconds in all. |
| Click "Watch Gemini send a reading back" under the headline | A recorded run, replayed at the speed it streamed: Claude is handed a deliberately wrong first reading ("Certification review never booked"), Gemini disputes it through AI Gateway, Claude reads the report again and finds that performance testing has no date, and Gemini confirms. The tag shows the red "Sent back" stamp and the new verdict. No model is called. |
| No report to hand? Click "Paste your own report", then "Start from the sample report" | The sample fills the box. Change a line (say, give performance testing a date) and cut it again to see the reading move. |
| Click "Paste your own report", then "Keep this on a team row" | Your report gets the same cut. Save it and you get a private row at its own link. Next week's report is read with this one. |
| Under any cut, "Copy for Slack" or "Save the share card" | The reading as Slack-ready text, or as a 1200 by 630 card to drop into a channel or a deck. |

The four other crates (an app release, a kitchen extension, a school play, a CRM migration) are invented samples too. Nothing on the landing page needs any input.

## How it uses Netlify

| | What it does | Where |
|---|---|---|
| 1 | **AI Gateway** does every live reading. The function calls Claude Sonnet 5.5 with no provider key in the code, asks for a structured answer, and checks each quoted phrase really appears in the report before showing it. | `netlify/functions/slice.mts`, `lib/analysis.ts` |
| 2 | **AI Gateway, second provider.** Through the same gateway, Gemini 3.8 Flash gets the report, the earlier weeks and Claude's sharpest risk, and returns a verdict with one line of evidence. A "disputed" verdict sends the report back to Claude once, with Gemini's objection in the request, and Gemini checks the new reading; the tag shows both. If the second reading is disputed too, the red stamp is dashed and the honest sentence is marked "check it first". If a check fails or takes over 15 seconds, the cut goes ahead without it. | `lib/check.ts`, `slice.mts` |
| 3 | **Netlify Database** keeps each team's row, one slice a week. When a team adds a week, up to five earlier weeks come back out of the database and go to the model with it. That's how it spots drift. Under the row, plain code (no model) pulls each milestone's date out of the saved weeks, so the drift is shown as quoted evidence you can check. | `netlify/functions/boards.mts`, `lib/server.ts`, `lib/drift.ts`, `netlify/database/migrations/` |
| 4 | **Netlify Database** also holds the sample team's six weeks (a migration seeds them), the analysis cache keyed by a hash of the report, and a daily count of live readings. | `0003_demo_board.sql`, `lib/server.ts` |
| 5 | **Functions: streaming, rate limits and cache tags.** The slice function streams each stage as a line of JSON while it works, which is what the tag's checklist shows. It streams Claude's answer too, and the moment the headline risk is written it goes to the page and to Gemini, so the check runs while Claude finishes. Six readings a minute per visitor. Row pages are served from the CDN and purged by tag the moment someone saves a week. | `config` in both functions, `sliceLive` in `site/src/main.ts` |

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
- **A thinking level the gateway refused.** The second reader first asked Gemini for its lowest thinking level, and every check came back empty. Surfacing the error on admin calls showed a 400: that level isn't supported for this model. It now asks for "low", and a failed check never blocks the cut (`slice.mts`).
- **An 18-second wait.** With five earlier weeks, Claude then Gemini one after the other took about 18 seconds on the live site, with nothing to look at. Now Claude's answer streams, the risk shows as soon as its title is written (about 3 to 5 seconds), and the check starts on it straight away. The whole reading takes about 8 seconds (`partialHeadline` in `lib/analysis.ts`).
- **A checker that agrees with everything is worthless.** I fed it a reading that was plainly wrong (an office move where the report says the network was tested, read as "network untested") to make sure it would say so. It came back "disputed", quoting the line that proves it.
- **A checker that can only complain is half a feature.** A "disputed" stamp left the visitor holding a reading the site itself doubted. Now a dispute sends the report back to Claude with Gemini's objection. Tested with a deliberately wrong reading of the Fernhill report ("Certification review never booked"): Gemini disputed it, quoting the line that books the review for 16 December; Claude read it again and found that performance testing has no date or environment; Gemini confirmed. About 13 seconds in all (`slice.mts`, `buildContent` in `lib/analysis.ts`).
- **A tag that argued with itself.** A reviewer spotted "82% red inside" stamped above an honest sentence that began "We are amber". The model picks its own colour word, and it hedges. Plain code now makes the word match the score: red from 71, at least amber from 46 (`matchColour` in `lib/analysis.ts`, with a test).
- **Tiny type with reduced motion on.** A blanket 0.01 ms transition meant the title was measured before its new size applied, so the fit settled on the smallest size. Reduced motion now turns transitions off instead (`site/src/styles.css`).

## What's real and what's sample

Fernhill Payments and every sample report are invented, and the page labels them as samples. Their readings, and the second model's checks on them, were made by the same function and saved. Anything you paste is read and checked live.

## Run it yourself

```bash
npm ci
npm test            # 39 tests
npx netlify dev     # http://localhost:8899
```

With the site linked (`npx netlify link`), `netlify dev` sends live readings through the same AI Gateway. Everything else, including the rows, runs against the local database emulator (`npx netlify database migrations apply`).

Stack: Vite and TypeScript with no UI framework, Netlify Functions, AI Gateway and Netlify Database. Built for Netlify Unwrapped 2026, Week 2 (Work tools), by Robert Moore.
