# Lead sourcing scripts (Arrow Janitorial Services)
Last updated: 2026-12-10 (decision-maker step added)

Targeting comes from the Drive doc **Current Targeting Decisions**: V1 STR/MTR managers, V2 residential rental property managers, V3 condo management companies; six GTA hot spots densest first, plus Blue Mountains/Collingwood, Muskoka and Lake Simcoe for V1 only. The Maps script uses those verticals and areas by default and fills the tracker's Vertical and Area columns.

None of these scripts sends anything. They find and score leads. A human approves every first touch.

## The weekly routine (about 45 minutes a week)

| When | What to run | Time | Where results go |
|---|---|---|---|
| Every Monday | maps_and_websites.py, this week's segment (rotation below) | 10 min to start, then it runs on its own for 20 to 40 min | leads_for_tracker_<date>.csv, pasted into Lead Tracker > Accounts |
| Daily, 15 min | Facebook host groups and Reddit, by hand (search "cleaner", "turnover", "recommend") | 15 min | New rows in Accounts, Source = group name + post link |
| Every 2nd Monday | Airbnb Co-Host pages, by hand (Toronto, Mississauga, Vaughan, Markham, Oakville, Burlington). Paste names and websites into a CSV, then run maps_and_websites.py --websites-only | 20 min per city | Accounts |
| 1st Monday of the month | inside_airbnb_hosts.py --previous last_month.csv | 10 min | Top 50 new or growing hosts into Accounts |
| Quarterly | toronto_str_density.py | 5 min | str_density_by_fsa.csv sits next to the Maps script, which uses it for Zone points |

Monday rotation for the Maps script (keeps us inside Google's free tier and keeps results fresh):

| Week of month | Command | Paid searches |
|---|---|---|
| 1 | `python3 maps_and_websites.py` (all three verticals, GTA hot spots) | 77 |
| 2 | `python3 maps_and_websites.py --region cottage --segments str midterm cottage` (V1, cottage areas) | 81 |
| 3 | `python3 maps_and_websites.py --pages 3` (GTA again, digging 60 results deep) | 231 |
| 4 | No Maps run. Build V3 list from CMRAO's licensed condo manager registry by hand, then `--websites-only cmrao.csv` | 0 |

Total is about 390 a month, well under the 1,000 free. Add `--exclude accounts.csv dnc.csv` every time (see step 3 below) so companies already in the tracker are skipped.

Loading into the Lead Tracker: the easiest way is to drop the CSV into the Drive folder "05 Tech > Lead Sourcing Scripts" and ask Claude "load this week's leads". Claude assigns Account IDs, skips duplicates and leaves the formula columns alone. To do it by hand, paste rows into the first empty row of Accounts, column B onward, and give each one the next ACC number. Never paste into column R or W (they are formulas).

## One-time set-up on your Mac

### 1. Get a Google Places API key (about 15 minutes)
1. Go to console.cloud.google.com and sign in with the business Google account.
2. At the top, click the project picker, then "New project". Name it "Arrow lead sourcing". Click Create.
3. Left menu > Billing > link a billing account (add a card). Google requires this even for free use. Nothing is charged while you stay under the free amount.
4. Search bar at the top: type "Places API (New)", open it, click Enable. (Make sure it says "(New)".)
5. Left menu > APIs and Services > Credentials > "Create credentials" > "API key". Copy the key.
6. Click the new key to edit it. Under "API restrictions" pick "Restrict key" and tick only "Places API (New)". Save.
7. Safety cap so a mistake can never cost money: APIs and Services > Places API (New) > Quotas. Find "Text Search requests per day" (or similar), click the pencil and set it to 150. Also: Billing > Budgets and alerts > Create budget of 10 dollars with email alerts.
8. Keep the key private. Do not paste it into chat or email. It goes only into your Terminal (next step).

### 2. Install and save the key
Open Terminal (Cmd + Space, type Terminal) and paste these one at a time:
```
pip3 install requests pandas
echo 'export GOOGLE_PLACES_API_KEY=PASTE_YOUR_KEY_HERE' >> ~/.zshrc
source ~/.zshrc
```
Replace PASTE_YOUR_KEY_HERE with the key. You only do this once.

### 3. Each Monday
1. Download this folder's scripts into one folder on your Mac, for example Documents/arrow-lead-sourcing.
2. In the Lead Tracker, open the Accounts tab > File > Download > CSV. Save it in that folder as accounts.csv. Do the same for Do Not Contact (dnc.csv).
3. In Terminal:
```
cd ~/Documents/arrow-lead-sourcing
python3 maps_and_websites.py --exclude accounts.csv dnc.csv --dry-run
python3 maps_and_websites.py --exclude accounts.csv dnc.csv
```
The first line only shows how many searches it will use. The second does the work.
4. Upload leads_for_tracker_<date>.csv to the Drive folder and ask Claude to load it.

Why on your Mac: the script visits each company's website, and Claude's cloud workspace is not allowed to open arbitrary websites. If you later want Claude to run it automatically every Monday, two settings are needed in Project settings > Cloud environment: network access set to Full, and the API key saved as a secret named GOOGLE_PLACES_API_KEY. That is optional.

## The scripts

### 1. maps_and_websites.py (Google Maps + company websites), updated 2026-12-09
Finds companies that market themselves on Google Maps, then reads their own websites for published business emails.
Segments: str (Airbnb and short-term managers, co-hosts), midterm (corporate housing, furnished rentals), residential (property and condo management), commercial (commercial property and facility management), referral (home stagers, STR interior design), cottage (cottage rental managers).
What it does:
1. Searches Google Maps for each phrase in each city (GTA by default, cottage country with --region cottage).
2. Visits each website (home plus up to 4 contact, about and team pages, slowly). Keeps published emails, the exact page each came from (CASL proof), phones and any "X properties" claim.
3. Flags any site with a "no solicitation" note: the email is left blank and the lead is marked phone or referral only.
4. Skips companies already in the tracker or Do Not Contact list (--exclude).
5. Scores Units, Zone and Contact points and writes a CSV in Lead Tracker column order.
Cost guard: every Maps search is counted in places_usage.csv. The script stops before passing 900 a month. Google gives 1,000 free a month for this kind of search; beyond that it is paid (check Google's price list).

### 2. inside_airbnb_hosts.py (Inside Airbnb, Toronto), run monthly
Downloads the public Airbnb snapshot, groups listings by host, flags cleanliness and growth triggers, and scores hosts with 3+ homes. First run: 254 hosts (70 mid-term operators, 6 managers, 178 tier 2). No emails in this data: find each company's website, then run it through maps_and_websites.py --websites-only.
`python3 inside_airbnb_hosts.py --previous last_month.csv`

### 3. toronto_str_density.py (City of Toronto STR registrations), run quarterly
Counts registered short-term rentals by postal area, ward and building. Sets Zone points. These are home addresses: mapping and building-level marketing only.

## CASL rules built in
- Every lead has a Source and a Source URL (the page the email was published on).
- Only emails printed on a company's own site are kept. Free-mail addresses are flagged. Sites with a no-solicitation note get no email.
- Inside Airbnb hosts are never messaged through Airbnb.
This is not legal advice. Book a CASL review before scaling.

## Finding the decision maker (decision_makers.py, added 2026-12-10)

Company sourcing finds the company. This step finds the person: name, title, a published email, and a phone. Run it after each company batch is in the Lead Tracker. It writes rows for the **Contacts** tab (one row per person, linked by Account ID), which is what the email sender reads.

### Who we look for, by vertical
| Vertical | First choice | Backup |
|---|---|---|
| V1 STR/MTR managers | Owner or founder (small firms); Operations, General Manager or Housekeeping lead (firms with 6+ staff listed) | Property manager |
| V2 Residential rental PMs | Director or VP of Operations | Owner/President, Portfolio or Senior Property Manager, Maintenance lead |
| V3 Condo management | Director of Operations or Owner/Principal | Senior or site Condo Manager (they approve move-in/out and amenity cleans) |

### How to run it (Mac Terminal, same folder as maps_and_websites.py, which it reuses)
1. Lead Tracker > Accounts tab > File > Download > CSV, save as accounts.csv. Same for Do Not Contact (dnc.csv).
2. Try 10 first: `python3 decision_makers.py accounts.csv --dnc dnc.csv --only-missing --limit 10`
3. Full run: `python3 decision_makers.py accounts.csv --dnc dnc.csv --only-missing`
4. Upload `contacts_for_tracker_<date>.csv` to the Lead Sourcing Scripts folder and ask Claude "load these contacts". Claude gives Contact IDs and skips duplicates.
It also works on the company results files (RentSafeTO, CMRAO, cottage). Rows without a website are flagged "find the website first".

### What it does
1. Free: reads each company's own team, about, leadership and contact pages. Picks out names with titles, and personal emails printed there (jane@company.ca). Keeps the exact page as CASL proof.
2. Free: a personal email already in the company list (for example from the CMRAO directory) is kept, with that directory as its source.
3. Paid tools, only once their key is saved (see below). Skipped if no key.
4. Ranks people with the table above and writes the top 3 plus one published company inbox per company, with Priority 1 = email first.
5. Never sends anything. Skips anyone on Do Not Contact.

### CASL in one line
Only an address printed on a public page we can point to gets "Published..." as Email basis. Anything from a database (Apollo, Lusha, or Hunter with no live page) is marked "Found by tool (not published)" and the sender holds it. For those people: call the business line and ask for them by name, or write to the company's published inbox and address the email to them. Not legal advice; book a CASL review before scaling.

### Free sources to check by hand (when the script finds no name)
- CMRAO public registry of licensed condo managers (V3): lists each licensed manager and their employer. Read by hand; it blocks scripts.
- BBB business profiles: often list the owner or manager by name.
- ACMO (condo managers) and FRPO (rental housing providers) member directories.
- The company's LinkedIn page, People tab: view only. No automated visits or messages.
- Call the business line: "Who looks after cleaning vendors for your units?" This is often the fastest free route.

### Paid tools: which, why, and cost (CAD, at 1 USD = 1.43 CAD on 2026-12-09, before tax; prices change, check before buying)
| Tool | What it adds | Plan to start with | About CAD per month | Key name |
|---|---|---|---|---|
| **Hunter** (recommended first) | People and emails found on public web pages, with the page they were found on, which fits our CASL rule. Also checks if an email works. | Free (50 credits) to test, then Starter: 2,000 credits | Free; Starter about 70 monthly or about 49 if paid yearly | HUNTER_API_KEY |
| Apollo | Names and titles from its database. The search itself costs 0 credits; unlocking an email is 1 credit. Emails are usually not published, so mostly for names. | Free (needs a work email address to sign up and use the API) | Free; Basic about 93 monthly or 70 yearly | APOLLO_API_KEY |
| Lusha | Direct and mobile phone numbers (about 10 credits each, so about 60 phones a month on Pro) | Only if phone calls become a main channel | Pro about 100 monthly or 75 yearly | LUSHA_API_KEY |

Suggested start: Hunter Free this week, Hunter Starter for one month when we load the next big batch (about 300 companies, assumption about 3 to 5 credits each), and Apollo Free for extra names. Hold Lusha.

Saving a key (once, never paste it into chat or email):
```
echo 'export HUNTER_API_KEY=PASTE_KEY_HERE' >> ~/.zshrc
source ~/.zshrc
```
Same for APOLLO_API_KEY or LUSHA_API_KEY. Then run with the extra switches you want:
- `--verify` checks the chosen email with Hunter (half a credit).
- `--apollo-reveal` unlocks the top person's email in Apollo (1 credit; it will be marked not published).
- `--lusha-phones` gets the top person's direct phone (about 10 credits).
- `--dry-run` shows the paid credits a run would use and spends nothing.
Cost guard: every paid credit is logged in enrichment_usage.csv, and the script stops at a monthly cap. Defaults are the free plans (Hunter 45, Apollo 70, Lusha 35). After upgrading, raise it, for example `--cap-hunter 1900`.
The paid-tool parts were written from each tool's published API documentation and have not been run yet, because there are no keys. The first paid run should be `--limit 5` so Claude can check the results.
