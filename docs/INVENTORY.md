# Inventory: every part of the sales engine and where it lives

Checked 2026-12-16. "Repo" = where it is now in this repository.

## Code

| Part | Where it lives today | Repo | Status |
|---|---|---|---|
| Outreach engine (Apps Script) v1.6.1 | **Live:** Apps Script project bound to the Lead Tracker Google Sheet, runs as sales@getarrowjanitorservice.com with an every-5-minutes trigger. **Copies:** Drive "05 Tech and Outreach Tool/Outreach Engine/Code.gs (v1.6.1, paste into Apps Script)", project files `outreach-engine/` | `apps-script/` (generic code) + `config/brand.js`, `config/templates.js` (Arrow values) | Moved. The Drive copy and the project-files copy are byte-identical. The built `dist/Code.gs` gives the same settings, templates, guide text and behaviour (checked with the engine simulation). The live script itself was not read (it is inside the Sheet). |
| Text engine (Apps Script) v1.0, in engine build v1.7.0 | New 2026-12-16. Built into the same `dist/Code.gs`; not yet pasted into the live script | `apps-script/Texts.js` + `config/texts.js`, guide `docs/text-engine-guide.md` | New |
| Apps Script manifest (`appsscript.json`) | Same places | `apps-script/appsscript.json` | Moved |
| Engine tests (Node) | project files `outreach-engine/tests/` | `tests/` | Moved; real lead names in examples replaced with invented ones |
| Older engine versions | Drive files renamed "OLD ..." | not moved | History only; git history replaces them from now on |
| Original job-search Outreach Engine | Piyush's Mac, `~/job-search-hq` | **not moved** | Not reachable from the cloud. See "What Piyush needs to do" |
| Lead sourcing scripts: `maps_and_websites.py` v6.4, `decision_makers.py` v1, `rentsafeto_property_managers.py`, `cottage_str_registries.py`, `inside_airbnb_hosts.py`, `toronto_str_density.py`, `cmrao_directory.py`, `first_names.txt`, README | project files `lead-sourcing/`; Drive "Lead Sourcing Scripts" folder (has older v6.3 of maps); Piyush's Mac `~/Documents/arrow-lead-sourcing` | `lead-sourcing/` + `config/sourcing.json` | Moved (project-files copies, the newest). Targets moved to config. `cmrao_directory.py` does not work (CMRAO blocks scripts); kept for reference. Mac copies not checked. |

## Prompts, skills, rules

| Part | Where it lives today | Repo | Status |
|---|---|---|---|
| Email writing workflow and tone rules | Claude project memory (email templates, tone rule 2026-12-15) | `config/email-rules.md`, `prompts/write-first-emails.md` | Moved |
| Lead loading rules (formula columns, IDs, dedupe) | Claude project memory, lead sourcing README | `prompts/load-leads-into-tracker.md`, `sheets/lead-tracker/formulas.md` | Moved |
| Weekly sourcing routine | lead sourcing README | `prompts/weekly-sourcing-run.md` | Moved |
| Claude skills | none exist for Arrow sales (the account's outreach skills belong to other businesses) | n/a | Nothing to move |
| Old CLAUDE.md | Drive "05 Tech and Outreach Tool/CLAUDE.md" (STR-only, older targets) | `CLAUDE.md` (rewritten) | Replaced; Drive copy left as is |

## Configuration (Arrow-specific)

| Part | Where it lives today | Repo |
|---|---|---|
| Outreach Settings (senders, area owners, domain, address, caps, skip dates) | Lead Tracker tab "Outreach Settings" (live values win) | `config/brand.js`, `sheets/outreach-engine/Outreach Settings.csv` |
| Email templates (v2, 18 active) | Lead Tracker tab "Email Templates" (matches `config/templates.js` on 2026-12-16; retired "OLD V1" rows not copied) | `config/templates.js` |
| Targeting (verticals, areas, zone points) | Drive doc "Current Targeting Decisions" v1 | `config/targeting.md`, `config/sourcing.json` |
| Senders, domains, mailboxes | Google Workspace, Cloudflare DNS, project memory | `config/senders.md` (no passwords) |

## Sheet layouts

| Part | Where it lives today | Repo |
|---|---|---|
| Lead Tracker tabs (Accounts, Contacts, Touches, Do Not Contact, Clients, Sourcing Log, Referral Partners, Referrals, Lists) | Lead Tracker Google Sheet | `sheets/lead-tracker/*.csv` (headers + 3 invented rows) |
| Formula columns, Dashboard, Command Center | same | `sheets/lead-tracker/formulas.md` (Command Center rows 61+ described, not copied cell by cell) |
| Outreach tabs (Queue, Email Log, Settings, Templates) | same | `sheets/outreach-engine/*.csv` |

## Deliberately NOT in the repo

- All real lead and contact data: Lead Tracker rows, `results/`, `export/` CSVs, the Inside Airbnb host snapshot,
  `web_sourced_tier1_*.csv`, Sourcing Log rows. `.gitignore` blocks these.
- Usage logs (`places_usage.csv`, `enrichment_usage.csv`): run history, kept next to the scripts on the machine that runs them.
- Secrets: the Google Places key (Piyush's Mac `~/.zshrc` and the Claude cloud environment), Hunter/Apollo/Lusha keys
  (not created yet), Google and Cloudflare passwords. Names only, in `.env.example`.

## Things outside code that the engine depends on

- Gmail "Send mail as" aliases piyush@ and kiran@ on the sales@ mailbox (else rows are held).
- The Apps Script time trigger (Outreach > Turn on autopilot), owned by sales@.
- Gmail labels Arrow/Replied, Arrow/Replied/<name>, Arrow/Unsubscribed (created by the engine).
- Lead Tracker shared with sales@ as Editor.
- Text engine: the Arrow Android phone with SMS Gate (cloud mode) and SMS Backup & Restore, its keys in Script Properties
  (SMSGATE_USER, SMSGATE_PASS, VERIPHONE_KEY, optional TWILIO_SID/TWILIO_TOKEN, WEBHOOK_TOKEN), the web app deployment, and the
  Texts autopilot trigger.
- DNS for getarrowjanitorservice.com (MX, SPF, DKIM, DMARC) at Cloudflare.
