# Product

<!-- impeccable:product-schema 1 -->

Inferred from the project brief on 8 Dec 2026; the owner asked for the build to continue without an interview. Facts marked (inferred) await confirmation.

## Platform

web

## Stack

Vite + TypeScript, no UI framework; Netlify Functions, Netlify AI Gateway, Netlify Database. (inferred from the existing code)

## Users

Project and delivery leads who write or receive weekly status reports, and the sponsors who read them. The moment of use: Friday afternoon, a draft status report open, about to press send. Secondary audience: two hackathon judges opening the live page cold, with no input of their own. (inferred)

## Product Purpose

Paste a status report and see what its cheerful wording hides: the "watermelon" report, green outside and red inside. The product names the one sharpest hidden risk, quotes the exact phrase that hides it, and writes the one honest sentence the team could send instead. Success: a lead leaves with a sentence they can paste into their update and knows which lines to fix.

## Positioning

It reads the report the way an experienced delivery lead would, and on a team's row it also reads the earlier weeks, so it catches drift a single report cannot show: dates that moved twice, items "expected soon" for a month, risks that vanished without being closed.

## Operating Context

Weekly status reports with a RAG (red, amber, green) rating, sent by email or chat to sponsors. A team keeps a private row (an unguessable link) of one slice per week for one project.

## Capabilities and Constraints

- One live slice: a model call through Netlify AI Gateway, structured answer, about 6 seconds.
- Samples and the demo team's six weeks are precomputed and cost nothing to view.
- Team rows live in Netlify Database; later weeks are read with the earlier ones.
- Limits: reports 60 to 4,000 characters; 6 slices a minute per visitor; a daily cap on live slices; pasted reports that are not saved are deleted after two days.
- Must stay live and free through 31 Dec 2026 on a small credit budget.

## Brand Commitments

Working name "Red Inside" (final name not yet chosen). Tone: kind and usable, never a telling-off. British English. No em dashes in public text.

## Evidence on Hand

All sample reports, teams and people are invented (site/src/data/reports.ts) and must be labelled as samples. No testimonials, users or metrics exist; none may be invented.

## Product Principles

1. The honest sentence is the product; the verdict alone is not enough.
2. One risk at a time: the sharpest first, the rest on request.
3. Show, never claim: quote the report's own words.
4. Kind to the writer; the problem is the wording, not the person.
5. Nothing costs the visitor anything, including their privacy.
