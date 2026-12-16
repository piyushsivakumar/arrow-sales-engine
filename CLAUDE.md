# CLAUDE.md: rules for working on the Arrow sales engine

Read `README.md` first, then `docs/INVENTORY.md`.

## Who you are working for

Piyush Sivakumar (founder, average technical background). Explain changes in plain words, keep code simple,
prefer small scripts over frameworks. Business decisions live in the Google Drive folder "Arrow Janitor Service"
(Decision Log, Current Targeting Decisions). If this repo and Drive disagree on a business decision, Drive wins:
update `config/` to match.

## Where things go

- Anything specific to Arrow (names, domains, senders, areas, templates, targeting, voice) goes in `config/`.
  Code in `apps-script/` and `lead-sourcing/` must stay generic: read values from `BRAND` (config/brand.js),
  `DEFAULT_TEMPLATES` (config/templates.js) or `config/sourcing.json`. Do not hard-code Arrow details in code.
- `Logic.js` holds pure rules with no Google calls, so they can be tested in Node. Put new rules there.
- After changing engine code or config: `npm test` must pass, then `npm run build`.

## Never

- Commit secrets (.env, API keys, passwords, OAuth tokens) or real lead/contact data (anything from the Lead Tracker,
  `results/`, `export/`, usage logs). Sample rows are invented: `(sample)` names, `.example` domains, 555 phones.
- Change the live systems (the Lead Tracker, its Apps Script, Gmail settings, Drive files) from a repo task without
  asking Piyush first. Never delete or overwrite live data or templates without his OK.
- Write Lead Tracker formula columns: Accounts R, W, AE:AO; Contacts C and S:W (engine-owned); Touches C.
  See `sheets/lead-tracker/formulas.md`.
- Weaken a send rule to make something work: human approval of every first email, under 90 words, one link,
  footer with company name + mailing address + opt-out line, lookalike domain only, 30 to 40 a day,
  logged email basis, guessed addresses held, Do Not Contact before every send.
- Automate LinkedIn sending, AI-voice calls, or Airbnb messaging. Work around a site that blocks scripts.
- Skip, delete or loosen a test to get green.

## Hard rules for outreach content

See `config/email-rules.md`. In short: personal and specific, only facts read on the lead's own site or reviews,
inquisitive bridges instead of assumed problems, no hype, never mention bad ratings.

## Legal

CASL, privacy, tax and contractor questions: flag them for a lawyer or accountant; do not decide them in code.

## Working style

- Small commits with clear names. One change per commit.
- Money is CAD. Say plainly when a number is an assumption.
- When the live sheet and the repo differ (settings, templates), the sheet is what is running: report the difference.
