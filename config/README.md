# config/: everything that is Arrow-specific

The rest of the repo is generic. To run it for a different business, replace the files here.

| File | Used by | What it holds |
|---|---|---|
| `brand.js` | Apps Script engine (built into dist/Code.gs) | Company name, domains, time zone, senders, area owners, area wording and send order, the in-sheet guide text |
| `templates.js` | Apps Script engine | Starting email templates per vertical (V1, V2, V3; A/B; emails 1 to 3) and who a no-name email is for |
| `texts.js` | Apps Script text engine | Text templates, who signs texts, marketing lead sources, mobile carrier names, how each text says where we got the number |
| `sourcing.json` | lead-sourcing/*.py | Places to search, Area labels, Zone points, Google Maps search phrases per segment, job-title points per vertical |
| `targeting.md` | people and Claude | Verticals, areas and area owners in plain words |
| `senders.md` | people and Claude | Mailboxes, aliases, domains, mailing address (no passwords) |
| `email-rules.md` | people and Claude (`prompts/write-first-emails.md`) | Email voice, tone rules, CASL basis rules, claims we make |

Remember: once the engine is running, the live values are in the Lead Tracker tabs
"Outreach Settings" and "Email Templates", and those win. When you change them there, update these files too.
