# Arrow sales engine vs the sales-engine template

Compared 2026-12-18: this repo (Arrow, engine v1.6.1 + Dec 18 changes) against `piyushsivakumar/sales-engine`
(template, v1.4.0, commit a004864). Both are Google Sheet + Apps Script cold-email engines, built into one
`dist/Code.gs` from `config/` + `apps-script/`, with Node tests. Beyond that they have grown apart.

## Same idea, different code

| Area | Template | Arrow |
|---|---|---|
| Where it lives | Its own sheet (Contacts, Companies, Settings, Email Blocks, Segments, Research Recipe, Event Log, Issues, Dashboard) | Inside the Lead Tracker (Accounts, Contacts, Touches + 6 Outreach tabs) |
| Email structure | Blocks per segment (matched by job title) + one AI-written personal line | Templates per vertical (V1/V2/V3, A/B) + per-lead tokens (Observation, Subject hook, Pain bridge, Offer, Ask, Route to) written by Claude/people |
| Personal line | Written by the engine via an AI key (Gemini, OpenAI, Anthropic) or a prompt pack | Written outside the engine (Claude in a chat, `prompts/write-first-emails.md`); no AI key in the sheet |
| Addresses | Guesses patterns and test-sends one per company, parks after 3 bounces | Never guesses (held). Needs a logged Email basis + source (CASL rule) |
| Senders | One sender (the account) | Several aliases (Piyush, Kiran), lead owner by area, follow-ups from the same alias |
| Volume | Daily send budget + warm-up; follow-up reserve (% and minimum) inside the same budget | First emails ramp (10, +2/day, max 35) and a separate follow-up quota (10, +1/day, max 20); 40/day hard ceiling |
| Approval | Optional (Require approval setting) | Mandatory, by design (Approved = Y; Claude approves daily batches since 16 Dec, Piyush reviews weekly) |
| Footer | One Footer setting, checked for company + address + opt-out | Built from Senders, company name, Website and Mailing address |
| CRM logging | Event Log in its own sheet | Email Log + Lead Tracker Touches + contact row; sets Account Next step (call reminders) |
| Send order | Batch order | Area first (Barrie, cottage, downtown, GTA), then score; verticals take turns; one contact per company at a time |

## In the template but not in Arrow (worth porting, roughly in order of value)

1. **Issues tab + daily self-check** (duplicate IDs/emails, Sent rows missing Message ID, unknown statuses, bad settings).
   Report-only. Arrow would benefit most, since it shares a sheet with lots of hand edits.
2. **Out-of-office handling**: moves the follow-up to the "back on" date, or +3 business days.
3. **Company window limit** (max first emails per company in N days). Arrow already has "one contact per company in
   sequence", which covers most of this.
4. **GitHub test workflow**: copied into this repo on 2026-12-18 (`.github/workflows/test.yml`).
5. **Manual deploy workflow (clasp)**: would replace pasting `dist/Code.gs` by hand as sales@. Needs a clasp login
   token for sales@ saved as a GitHub secret by Piyush, and an approval gate. Not set up.
6. **Upgrade notes in the README** (back up the sheet, turn autopilot off, delete old script files).

## In Arrow but not in the template (worth sending back to the template)

1. **Email basis / CASL check** with a source URL or tool name, and holding guessed addresses (a setting in the template).
2. **Multiple senders with owner-by-area routing.**
3. **Separate follow-up quota** with its own slow ramp and a hard total ceiling.
4. **Per-lead token columns** (observation, bridge, ask) with "editing clears approval".
5. **Lead Tracker integration** (Touches rows, account Next step, stopping when an account moves to Prospect/Client/Lost).
6. **Do Not Contact by bare domain** (`acme.com` as well as `@acme.com`).

## Recommendation

Keep Arrow on its own engine for now: it is live, and its CASL and multi-sender rules are things the template lacks.
Port the Issues check and out-of-office handling next (both are self-contained). Merging the two engines into one
would be a bigger job (different sheet layouts and email models) and should be its own decision.
