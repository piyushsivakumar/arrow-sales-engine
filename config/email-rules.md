# Arrow email voice and rules

Used by people and by Claude when writing the per-lead parts of first emails
(Observation, Subject hook, Pain bridge, optional Offer and Ask, Route to).
The fixed template wording is in `config/templates.js`. The engine enforces the hard limits in code.

## Hard rules (enforced by the engine)

- A person approves every first email (Approved = Y). Editing any token clears approval.
- Plain text, under 90 words (body, not the footer), at most one link (the website, in the footer).
- Footer on every email: sender name, "Arrow Janitor Service", website, mailing address, and the
  opt-out line "If you would rather not hear from me, just reply and say so." No "unsubscribe" button (Piyush 2026-12-10).
- Only addresses with a logged basis: Published on company website/public profile (with the page URL),
  Found by tool (not published) (with the tool named, e.g. Apollo or Hunter; allowed by Piyush 2026-12-10),
  Given to us directly, Existing client, Referral introduction. Guessed addresses are always held.
- Do Not Contact is checked before every send. A "stop" reply adds the address to it at once.
- Sequence: email 1, follow-up after 4 business days, break-up email 6 business days later, all in one thread.
  Any reply stops the engine; a human takes over.
- Daily volume (Piyush 2026-12-15 and 2026-12-18): first emails 10 on Mon 14 Dec, +2 each sending day, up to 35.
  Follow-ups have their own quota: 10 on day 1, +1 a day, max 20; extras wait, oldest first.
  Hard ceiling 40 emails a day in total; when it bites, follow-ups go first.

## How a first email is built (v2 templates, 2026-12-14)

Five beats, under 90 words: `{greeting}` / `{observation} {bridge}` / "Arrow Janitor Service {offer|default}" + fixed proof line / `{ask|default}`.
Subject = `{name_prefix|}{subject_hook}`, e.g. "Dana, your approved suppliers list". With no name: the hook, capitalised.
No name: greeting is "Hi there, this is for whoever <Route to>."

Write the tokens AFTER the template variant (A/B) is set, so they fit its angle:
V1-A quality/photo report, V1-B backup capacity, V2-A vacant days/move-out, V2-B month-end overflow,
V3-A amenity deep clean, V3-B resident move-in vendor list.

## Tone (Piyush 2026-12-15)

- Personal and directed, but **never state an unverified assumption** about how they run things
  (who does their cleaning, what a contract covers, that they have a problem).
- Observation = only facts read on their own website or public reviews, in near-exact wording.
- Pain bridge = an inquisitive question ("I'm curious how/whether/who..."), not a stated pain.
- Never mention a bad rating. Never name staff found only in reviews.
- Plain, local, specific. No hype or flattery ("amazing", "impressive", "came across").

## Claims every email makes

- A photo report after every clean (operations must deliver this).
- The re-clean promise and paid-trial asks were dropped from email 1. Do not add them back without asking.
- V3-B follow-up must not mention insurance until insurance is in place.
