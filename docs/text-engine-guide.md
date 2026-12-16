# Text engine: how texts and calls work

The text engine (`apps-script/Texts.js`) runs inside the Lead Tracker next to the email engine. It adds a **Texts**
menu and five tabs. It texts mobile numbers from the Arrow Android phone, puts calls on a list for a person to make,
and runs the **outreach waterfall** so every lead gets every channel we have, in the order that pays off most.

## The waterfall (highest return first)

| When | What | Who does it |
|---|---|---|
| Prospect, or a marketing lead (web form, referral, inbound DM) | **Call within 1 business hour** | Person (Call List, "Hot") |
| Day 0 | Email 1 (if we have an address) | Email engine |
| Day 1 (business day after email 1) | Text 1 (mobile only, approved by a person) | Text engine |
| Day 4 | Email 2 | Email engine |
| Day 6 (5 business days after text 1) | Text 2 | Text engine |
| Day 10 | Email 3 | Email engine |
| 2 business days after the last email or text | Call 1 | Person (Call List, "Cold") |
| 5 business days later, if No answer / Voicemail / Call back later | Call 2 | Person |
| No response on any channel | Finished. Retry with a new angle after 90 days | |

- **No email address?** Text 1 goes straight away; text 2 is 4 business days later.
- **Landline, VoIP, toll-free or unknown line?** No texts. Call 1 comes after the emails (or straight away if there is no email).
- **Any reply** (email, text or call-back) stops every automated email and text to that company and emails the founders.
- **STOP** (or "remove me", "don't text me"...) puts the number and company on Do Not Contact and sends one confirmation.
  "Wrong number" blocks only that number.
- No text goes out on a day the company got an email, outside 10:00 to 17:00, or on weekends and skip dates.
- One text per run (every 5 minutes) with at least 4 minutes between texts, up to 20 a day.

The rules are in `nextTouch_` in `apps-script/Logic.js` and tested in `tests/logic.test.js`.

## Tabs

| Tab | What it is |
|---|---|
| Text Queue | one row per phone number: where it was published, line type, the text, approval (Y), status, next touch |
| Text Templates | the texts (from `config/texts.js`). Every text names the company and ends "Not for you? Text STOP." (CASL) |
| Phone Log | every text and call, both ways: from the engine, the phone app and the phone's backup |
| Call List | calls to make. Pick an **Outcome**; the engine reads it within 5 minutes and moves the lead on |
| Phone Dashboard | reply rates by template, segment, vertical, area; call outcomes. For the weekly review |

## Where numbers come from

Every 30 minutes the engine adds new numbers from **Contacts column M** (with **Z Phone source URL** and **AA Phone basis**)
and **Accounts column N** (with H Source URL). A number with no source page is held: every text says where we got the number.
Town registry owners on 1 or 2 licences get the "Owner-host" template; 3 or more get "Manager".

## Line check

Only mobiles are texted. Each new number is looked up once on Veriphone (free, 1,000 a month). Twilio Lookup
(about US$0.008 each) is an optional backup. Toll-free numbers are never looked up.

## Replies and tracking

1. **Instantly:** the SMS Gate app posts each incoming text to the script's web app (Texts > Connect the phone).
2. **Hourly:** SMS Backup & Restore saves the phone's texts and call log to a Drive folder. The engine reads only numbers
   that are already leads, so personal texts and calls are never read in. This also catches texts typed by hand and
   calls made or missed on the phone.

## Setup (once, signed in as sales@)

1. Paste the new `dist/Code.gs` (and `dist/appsscript.json`) and reload the sheet.
2. Texts > 1. Set up or repair the text tabs.
3. Texts > 2. Set text keys: SMS Gate username and password (from the app, Cloud server), Veriphone key.
4. Deploy > New deployment > Web app, Execute as: Me, Who has access: Anyone. Then Texts > 3. Connect the phone.
5. Outreach Settings: fill Test phone and Phone backup folder ID. Set Texting on = Yes (Text test mode stays Yes).
6. Texts > Turn on text autopilot. Approve one row: it goes to the Test phone. Check it reads well.
7. Set Text test mode = No. Approve again. Real texts start.

Keys live in Script Properties, never in the sheet or this repo.
