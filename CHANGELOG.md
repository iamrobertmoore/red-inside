# Changelog

## Unreleased

## 0.1.0 (14 Dec 2026)
The Netlify Unwrapped submission.
- "Edit this one" under the headline opens the report on screen for editing, so a visitor with no report to hand can cut a changed copy.
- After the recorded send-back, the tag keeps its "Recorded run" label, says what the re-read scored against the saved reading, and offers "Back to the sample".
- The drift line names Netlify Database and the rows and milliseconds it took to serve them. The credit line names Claude Sonnet 5.5 in full.
- Netlify's badge fades in once the visitor scrolls, so it no longer covers the tag on the first screen. The README GIF shows the links under the headline.
- The site moved to red-inside.netlify.app.
- "Show the query" under the row: the SQL that serves it and the SQL that fetches the weeks before a new cut, with the row count and milliseconds the database reported before the edge cached it.
- "Watch Gemini send a reading back": a recorded run of the send-back (a deliberately wrong first reading, disputed, read again, confirmed) replays at the speed it streamed, so the dispute can be seen without waiting for a real one. Links to it and to "Paste your own report" sit under the headline.
- Plain code keeps the colour word in the honest sentence in line with the score (red from 71, at least amber from 46), so the tag no longer says "82% red" above "We are amber".
- The scale line says the figure is Claude's score on a written scale. The share card closes a cut-off quote. Phones see the honest sentence sooner.
- A disputed reading is sent back: Gemini's objection goes to Claude with the report, Claude reads it again, and Gemini checks the new reading. The tag shows a "Sent back" stamp with the objection, then the new verdict; Slack text and the share card say so too.
- A row's tag now carries one line of evidence found by plain code in the saved weeks ("code freeze moved twice, performance testing lost its date twice"), linked to What moved.
- "Start from the sample report" fills the paste box with the report on screen, so you can change a line and cut it again without a report of your own.
- The header names both Netlify primitives; the tag's credit line and share links sit clear of the Netlify badge; the sample chips are above the fold at 1440 by 900.
- "What moved, in the reports' own words": each milestone's date as each saved week stated it, pulled out by plain code with tests (`lib/drift.ts`).
- Claude's answer streams; the risk shows within seconds and Gemini checks it while Claude finishes (about 8 s in all, from about 18 s).
- The % red names its band on the written scale. A disputed check dashes the stamp and flags the honest sentence.
- Second reading: Gemini 3.8 Flash, through the same AI Gateway, checks Claude's sharpest risk against the report and its earlier weeks, and the verdict is stamped on the tag. Samples and the demo row carry their checks (migration 0004).
- The slice function streams each stage as NDJSON; the tag shows the reading in progress, and the phrase Claude found lights up on the label while the check runs.
- Copy for Slack, and a 1200 by 630 share card drawn in the browser. The demo's card is the site's og:image.
- No sideways scroll on phones after the cut.
- Report cleaning, model request, answer validation and quote checking, with tests.
- Weekly board helpers (week of, ordering, trend, flesh colour), with tests.
- CI: typecheck, tests and build on every push.
