# Sheet layouts

The engine and the lead tracker live in **one Google Sheet: the Lead Tracker**. This folder holds its layout:
one CSV per tab with the real header row and **3 invented sample rows** (company names end in "(sample)",
domains end in `.example`, phones use 555). No real leads or contacts are ever stored in this repo.

## Lead Tracker tabs (`lead-tracker/`)

| Tab | One row per | Filled by |
|---|---|---|
| Accounts | company | lead sourcing scripts (via Claude or by hand); formula columns R, W, AE:AO fill themselves |
| Contacts | person or company inbox | decision_makers.py / maps_and_websites.py; engine writes S:W |
| Touches | email, call or meeting | engine (emails) and people (calls, meetings) |
| Do Not Contact | person, email, `@domain` or company | engine (stop replies) and people |
| Clients | paying client | people |
| Sourcing Log | sourcing run | people / Claude after each run |
| Referral Partners | partner company | people |
| Referrals | intro to or from a partner | people |
| Lists | dropdown options for the other tabs (real values, not data) | people |
| Dashboard, Command Center | reporting only, all formulas | see `lead-tracker/formulas.md` |

Formulas for every "(auto)" column are in `lead-tracker/formulas.md`.

## Outreach engine tabs (`outreach-engine/`)

Created inside the Lead Tracker by **Outreach > 1. Set up or repair the sheet**:

| Tab | What it is |
|---|---|
| Outreach Queue | one row per contact in outreach: the email preview, approval (Y), status, sender, per-lead tokens |
| Email Templates | loaded from `config/templates.js` by **Outreach > 2. Load Arrow templates** (sample shows 3 of them) |
| Email Log | every send, reply, bounce and import |
| Outreach Settings | all settings; starting values come from `apps-script/Engine.js` + `config/brand.js` (this CSV shows them) |
| Outreach Dashboard | written by the engine (no fixed layout) |
| Outreach Guide | text from `config/brand.js` `guideText` |

Live settings (2026-12-16) differ from the starting values in a few places, on purpose:
Test mode = No, Ramp start per day = 12, Ramp increase per day = 0, Follow-up reserve = 0 (first live weeks),
Sending domain and Mailing address filled in. The sheet always wins.

## Text engine tabs (`text-engine/`)

Created inside the Lead Tracker by **Texts > 1. Set up or repair the text tabs** (see `docs/text-engine-guide.md`):
Text Queue, Text Templates, Phone Log, Call List, Phone Dashboard. Setup also adds two columns to Contacts:
**Z Phone source URL** and **AA Phone basis**, and the text rows to Outreach Settings.

## Rebuilding the tracker from scratch

1. New Google Sheet. One tab per CSV in `lead-tracker/`; import each CSV (File > Import > Insert new sheet), then delete the sample rows.
2. Paste the formulas from `formulas.md` into row 2 (or row 1 where noted).
3. Add dropdowns (Data > Data validation) pointing at the Lists columns: Accounts Tier, Status, Email basis, Phone type; Touches Channel and Outcome; and so on.
4. Install the engine (see the main README). It creates the Outreach tabs itself.
