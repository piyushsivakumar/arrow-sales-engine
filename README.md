# Arrow sales engine

The system that finds new customers for **Arrow Janitor Service** and emails them, one approved email at a time.

It has three parts:

1. **Lead sourcing** (`lead-sourcing/`, Python): finds property managers and rental operators on Google Maps,
   public registries and their own websites, and the right person to talk to at each one. It never sends anything.
   Results go into the Lead Tracker Google Sheet.
2. **Outreach engine** (`apps-script/`, Google Apps Script): lives inside the Lead Tracker. Every 5 minutes it picks up
   new contacts, builds a personal first email from a template, waits for a person to approve it, sends a few a day
   from the outreach mailbox, follows up twice, and stops the moment someone replies.
3. **Text engine** (`apps-script/Texts.js`): same sheet. Texts mobile numbers from the Arrow Android phone (SMS Gate app),
   puts calls on a Call List, and runs the email + text + call waterfall. See `docs/text-engine-guide.md`.

Everything about Arrow itself (names, domains, senders, areas, email wording, who we target) is in `config/`.
The rest is generic and can be reused for another business by swapping `config/`.

## What is where

| Folder | What |
|---|---|
| `config/` | Arrow-specific settings, templates, targeting, email rules. **Start here.** |
| `apps-script/` | The outreach engine code (Engine.js = Google parts, Logic.js = rules) and its manifest |
| `lead-sourcing/` | Python scripts that find leads and decision makers |
| `prompts/` | Step-by-step instructions for Claude for the judgement work (writing emails, loading leads) |
| `sheets/` | The layout of every Google Sheet tab: headers plus 3 made-up rows |
| `tests/` | Tests that run the engine on a laptop with a fake Gmail and Sheet |
| `scripts/build.js` | Joins config + code into one `dist/Code.gs` file to paste into Apps Script |
| `docs/` | How the engine works, and an inventory of every part and where it lives |

## What it connects to

- **Google Sheet "Lead Tracker"** (Drive): all leads, contacts, touches, and the engine's own tabs.
- **Gmail** of the outreach mailbox sales@getarrowjanitorservice.com (sends as piyush@ and kiran@ aliases).
- **Google Places API** (lead sourcing): needs `GOOGLE_PLACES_API_KEY`.
- Optional paid tools for finding people: Hunter, Apollo, Lusha (keys in `.env.example`; skipped if blank).
- **SMS Gate** (Android app, cloud mode) on the Arrow phone: sends texts. **Veriphone** (free) checks if a number is a mobile.
- **SMS Backup & Restore** (Android app): saves the phone's texts and calls to Drive for the Phone Log.
- Public data: City of Toronto open data, Inside Airbnb, town short-term rental registries.

## How to run it

You need Node.js (for tests and building) and Python 3 (for lead sourcing).

### Check that everything works

```
npm test
```
You should see "32 tests passed", "Engine simulation passed" and "Text engine simulation passed". Nothing is sent; Gmail, the phone app and Drive are faked.

### Update the live engine (only when the code or config changed)

1. `npm run build`. This writes `dist/Code.gs` and `dist/appsscript.json`.
2. Sign in to Google **as sales@getarrowjanitorservice.com** and open the Lead Tracker.
3. Extensions > Apps Script. Select all of Code.gs, paste `dist/Code.gs` over it, and save.
   (Only if the manifest changed: Project Settings > tick "Show appsscript.json", paste `dist/appsscript.json`.)
4. Reload the sheet. The Outreach menu stays the same. Autopilot keeps running; you do not need to turn it on again.

The live Outreach Settings and Email Templates tabs are not overwritten by a paste. Change those in the sheet.

### First-time setup of the engine in a new sheet

See `docs/engine-guide.md` and `sheets/README.md`. In short: Outreach > 1. Set up, fill Sending domain and Mailing
address in Outreach Settings, Outreach > 2. Load templates, Outreach > 3. Import, approve a few, turn on autopilot
with Test mode = Yes, read the test emails, then set Test mode = No.

### Run lead sourcing

```
cp .env.example .env        # then put your Google Places key in .env (never commit .env)
pip3 install requests pandas
cd lead-sourcing
python3 maps_and_websites.py --dry-run     # shows how many paid searches it would use
python3 maps_and_websites.py --exclude accounts.csv dnc.csv
```
The scripts read keys from your shell, so load them first (for example `set -a; source ../.env; set +a`).
Full routine, costs and every script: `lead-sourcing/README.md`. Results land next to the scripts and are git-ignored.

## Rules that never change

- A person approves every first email. Plain text, under 90 words, one link.
- Cold email only from the lookalike domain, never from arrowjanitorservice.com. 30 to 40 a day at most.
- Every address has a logged source. Guessed addresses are never emailed. Do Not Contact is checked before every send.
- No real lead or contact data, and no keys or passwords, ever go into this repo.
