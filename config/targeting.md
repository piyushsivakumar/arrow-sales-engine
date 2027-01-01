# Arrow targeting (who and where we sell)

Source of truth: Drive doc **Current Targeting Decisions** (version 1, decided by Piyush 2026-12-09).
If this file and the doc disagree, the doc wins: update this file to match.
The machine-readable version used by the scripts is `config/sourcing.json` (lead sourcing) and
`config/brand.js` (`areaPhrases`, `areaOrder`, `settings['Area owners']`) for the email engine.

## Verticals (run in parallel, each with its own first email)

| Key | Vertical | Who signs | What we sell first |
|---|---|---|---|
| V1 | Short-term and mid-term rental managers (Airbnb/STR managers, co-hosts, corporate housing, furnished 30+ night operators) | Owner or operations manager | Turnover cleans |
| V2 | Residential rental property managers, 50 to 500 doors (skip large REITs that clean in-house) | Property or portfolio manager | Move-out and vacant-unit cleans, priced per job |
| V3 | Condo management companies | Condo property manager | Amenity, gym and party-room deep cleans; a spot on the resident vendor list for move-in/out cleans (residents pay). Common-area contracts later (board approval). |

Reserve vertical: builders and post-construction. Not now: small business and clinics, office/commercial janitorial, large institutions.

## Areas, densest first

| Rank | Area (Lead Tracker label) | Zone points |
|---|---|---|
| 1 | Downtown Toronto (M5V, M5J, M5B and neighbours) | 15 |
| 2 | North York | 12 |
| 3 | Mississauga City Centre | 12 |
| 4 | Scarborough | 10 |
| 5 | Vaughan | 10 |
| 6 | Markham/Richmond Hill | 8 |
| Cottage, V1 only | Blue Mountains/Collingwood (8), Muskoka (6), Lake Simcoe (6) | |

Outside these areas: do not source or contact for now.

**Decision makers first (Piyush 2026-12-26):** first emails go to named decision makers before any shared mailbox
(info@, rentals@). At each company the decision maker is contacted first too. The area order below applies inside each group.

**Email send order (Piyush 2026-12-18):** Barrie / Lake Simcoe first, then cottage country near Barrie
(Blue Mountains/Collingwood, Muskoka), then downtown Toronto, then the wider GTA. Within an area, higher scores go first.
This matches the website and marketing order he set on 2026-12-14. Lead sourcing effort (table above) is unchanged.

## Who meets which leads (area owners)

Leads go to the founder who can meet them in person (Piyush 2026-12-11):

- **Piyush** (downtown, transit, no car): Downtown Toronto, Toronto outside hot spots, North York, Scarborough, Mississauga City Centre, Multi-area GTA.
- **Kiran** (near Barrie, has a car): Vaughan, Markham/Richmond Hill, Muskoka, Blue Mountains/Collingwood, Lake Simcoe, Outside target.

The account Owner in the Lead Tracker (Accounts column Y) always wins over this map.
