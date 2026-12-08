// Invented status reports. Every name, team and project here is made up.

export interface SampleReport {
  id: string;
  label: string;
  kind: string;
  report: string;
}

export const DEMO_TEAM = "Fernhill Payments";
export const DEMO_PROJECT = "Checkout rebuild";

export const DEMO_WEEKS: { week: string; report: string }[] = [
  {
    week: "2026-11-02",
    report: `Checkout rebuild: weekly status, w/c 2 Nov
Overall: GREEN

Done this week: provider sandbox access granted on Monday, and card payments now work end to end on staging. 34 of 60 stories done, in line with the plan.
3DS (strong customer authentication): design signed off; Priya and Tom started the build together on Thursday.
Next week: refunds and provider webhooks. The performance test environment is booked for w/c 30 Nov, and code freeze is 4 Dec.
We have one week of contingency before code freeze. No open risks.
Go-live: 18 Dec, on track.`,
  },
  {
    week: "2026-11-09",
    report: `Checkout rebuild: weekly status, w/c 9 Nov
Overall: GREEN

Good week: 40 of 60 stories done and the 3DS design is agreed.
Our sandbox credentials expired on Wednesday, so we have switched to a mocked payment provider for now and the team is not blocked. A renewal request is with the provider.
Priya moves to the loyalty project from 20 Nov; handover is under way.
Go-live 18 Dec remains on track.`,
  },
  {
    week: "2026-11-16",
    report: `Checkout rebuild: weekly status, w/c 16 Nov
Overall: GREEN

Another strong week, with 47 of 60 stories done. The sandbox renewal is "in final approval" with the provider, and the mock keeps the team moving.
Priya's handover is complete. Tom is picking up 3DS alongside his current work.
Performance testing: approach agreed.
Go-live 18 Dec: on track, with some contingency in the final week.`,
  },
  {
    week: "2026-11-23",
    report: `Checkout rebuild: weekly status, w/c 23 Nov
Overall: GREEN

Momentum remains strong with 53 of 60 stories done. The remaining seven are all in the payment area and will move quickly once sandbox access is back, which we now expect early next week.
3DS: Tom has made a good start.
Performance environment: Infrastructure are prioritising Black Friday support this week, so we will pick this up after.
We have moved code freeze from 4 Dec to 9 Dec to give the payment work more room. Go-live date unchanged.`,
  },
  {
    week: "2026-11-30",
    report: `Checkout rebuild: weekly status, w/c 30 Nov
Overall: GREEN

Sandbox access is back, a big milestone! Real test payments are going through. A few response formats differ from the mock, and the team is working through them.
Black Friday passed without incident on the current checkout.
3DS is the main focus for next week.
Performance testing will now run in the week of 7 Dec, alongside code freeze on 9 Dec.
Go-live 18 Dec. The team is confident.`,
  },
  {
    week: "2026-12-07",
    report: `Checkout rebuild: weekly status, w/c 7 Dec
Overall: GREEN

The team has made fantastic progress and we are nearly there! 57 of 60 stories done. The final three (3DS challenge flow, refunds and provider webhooks) are in progress and we remain confident of completing them before go-live.
Code freeze moves to 11 Dec so these can land. Performance testing will happen once the environment is ready, and the provider's certification review is booked for 16 Dec.
Go-live Friday 18 Dec remains on track. Thank you all for an amazing push!`,
  },
];

/** The go-live week, never saved: visitors can cut it live, read with the weeks before it from the database. */
export const DEMO_NEXT = {
  week: "2026-12-14",
  report: `Checkout rebuild: weekly status, w/c 14 Dec
Overall: GREEN

Code freeze landed on 11 Dec. Refunds and webhooks are done and the last story is wrapping up.
Performance testing ran over the weekend on the shared staging environment, and the results look promising.
The provider's certification review is on Wednesday, and a few minor follow-ups from the pre-review are with the team.
Go-live Friday 18 Dec remains on track, starting with a soft launch to staff. Huge thanks to everyone for getting us here!`,
};

export const SAMPLES: SampleReport[] = [
  {
    id: "app-release",
    label: "App release",
    kind: "Software release",
    report: `Mobile app 4.2: release status
Status: GREEN

All features are code complete. QA has passed 92% of regression tests; the remaining failures are believed to be environment-related and are being looked into.
App Store submission is planned for Thursday. Crash reporting will be switched on after launch.
The analytics team has asked to add one more event before release, which is a small change.
The marketing launch email is scheduled for Friday at 9am. No blockers.`,
  },
  {
    id: "kitchen",
    label: "Kitchen extension",
    kind: "House build",
    report: `Kitchen extension, 14 Elm Road: update for the Hendersons

Everything is going really well! Foundations passed inspection and the walls are up to roof height. The steel beam has been ordered and should arrive in the next week or two.
The roofers are booked to start on the 14th. Your kitchen units are due on the 21st as planned, and the fitter is pencilled in for the following week.
We found some old drainage under the floor, which we have worked around for now.
Still on track to have you cooking in your new kitchen before Christmas!`,
  },
  {
    id: "school-play",
    label: "Winter play",
    kind: "School play",
    report: `Year 6 winter play: update for parents and staff

We're in great shape for the performance on Thursday 17 December! Lines are coming along nicely and most of the cast are now off-script for Act 1.
Costumes are being made by our wonderful parent volunteers. The hall is booked for the dress rehearsal on the Wednesday afternoon.
Mr Okafor is sorting out the lighting and sound. Tickets go on sale this week.
Can't wait to see you there!`,
  },
  {
    id: "crm-migration",
    label: "CRM migration",
    kind: "Data migration",
    report: `CRM migration: fortnightly status
RAG: GREEN

The phase 2 data load completed successfully over the weekend, with 1.2 million customer records moved. A small number of records (around 3%) failed validation and have been parked for review. Reconciliation scripts are being written.
The old CRM licence ends on 31 December as planned, and the sales team will be trained on the new system in the first week of January.
The vendor has confirmed they can extend support if needed.`,
  },
];
