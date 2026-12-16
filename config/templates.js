/**
 * config/templates.js: Arrow Janitor Service email templates (v2 templates, engine v1.6)
 * Starting templates, loaded by Outreach > Load Arrow templates into the Email Templates tab.
 * Edit them in the Email Templates tab, not here.
 *
 * Every first email has the same five beats, each a token filled per contact in the Outreach Queue:
 *   1. {greeting}     Hi Dana,  or, with no name: Hi there, this is for whoever <Route to>.
 *   2. {observation}  one specific, checkable fact about them (website, Google Maps, reviews, listings).
 *   3. {bridge}       ties that fact to the cleaning pain this template is about.
 *   4. offer          fixed per template, with {offer|default} so it can be tailored per contact.
 *   5. {ask|default}  one small, low-friction ask (send a price, a quote, a vendor-list spot).
 * Subject: {name_prefix|}{subject_hook}  ->  "Dana, a spot on your approved suppliers list"
 *          (no name: "A spot on your approved suppliers list"; the first letter is capitalised).
 *
 * Tokens: {greeting} {hi} {name_prefix} {first} {company} {observation} (= {personal_line}) {bridge}
 *   {offer} {ask} {subject_hook} {route_to} {area}. {token|default} uses the default when the Queue cell is blank.
 *   A token with no default and no value stays as [token] and holds the email.
 * The footer (sender name, company, website, mailing address, opt-out line) is added automatically.
 * Template IDs: V<vertical>-<variant><email #>. Email 1 variants A and B split evenly (A/B test);
 * follow-ups keep the contact's variant letter. Email 2 and 3 go in the same thread ("Re: " subject).
 * Columns: Template ID | Vertical | Email # | Subject | Body | Active (Y) | Notes
 */
const SUBJECT_1 = '{name_prefix|}{subject_hook}';
const DEFAULT_TEMPLATES = [
  // ---------- V1: short-term and mid-term rental managers ----------
  ['V1-A1', 'V1', 1, SUBJECT_1,
    '{greeting}\n\n{observation} {bridge}\n\nArrow Janitor Service {offer|cleans short and mid-term rental turnovers across the GTA}. Every clean ends with a photo report, so you can see a place is guest-ready without going over.\n\n{ask|Would it help if I sent our per-turnover rates?}',
    'Y', 'Angle: quality you can check from your desk (photo report). Bridge should be about checking or keeping quality across many units.'],
  ['V1-B1', 'V1', 1, SUBJECT_1,
    '{greeting}\n\n{observation} {bridge}\n\nArrow Janitor Service {offer|can step in on turnovers when your regular cleaners are booked up or cancel}, with a photo report after every clean.\n\n{ask|Worth keeping our number for the next busy weekend? I can send our rates.}',
    'Y', 'Angle: backup capacity for peaks and cancellations. Bridge should be about busy days or cleaners falling through.'],
  ['V1-A2', 'V1', 2, '',
    '{hi}\n\nFollowing up in case this got buried. If it is easier, I can send a one-page price sheet by unit size so you have it on file for {company}. Would that help?',
    'Y', 'Follow-up 1'],
  ['V1-B2', 'V1', 2, '',
    '{hi}\n\nQuick follow-up. If a cleaner cancels on you this month, reply with the address and time and we will tell you straight away whether we can cover it.',
    'Y', 'Follow-up 1'],
  ['V1-A3', 'V1', 3, '',
    '{hi}\n\nI will stop here so I do not crowd your inbox. If extra turnover help would be useful before the next busy season, just reply and we will pick it up.',
    'Y', 'Break-up email'],
  ['V1-B3', 'V1', 3, '',
    '{hi}\n\nI will leave it here. If you ever need backup cleaners for a busy weekend, reply to this email and we will make it work.',
    'Y', 'Break-up email'],

  // ---------- V2: residential rental property managers, 50 to 500 doors ----------
  ['V2-A1', 'V2', 1, SUBJECT_1,
    '{greeting}\n\n{observation} {bridge}\n\nArrow Janitor Service {offer|does move-out and vacant-unit cleans for rental managers, priced per unit}, with before and after photos for your files.\n\n{ask|Want our flat price for a 1 and 2-bedroom move-out clean?}',
    'Y', 'Angle: vacant days cost rent; per-unit move-out cleans with photo records.'],
  ['V2-B1', 'V2', 1, SUBJECT_1,
    '{greeting}\n\n{observation} {bridge}\n\nArrow Janitor Service {offer|gives rental managers extra hands at month-end, when every move-out needs cleaning at once}. Each unit is priced flat and photographed when done.\n\n{ask|Open to trying us on one unit at the next month-end?}',
    'Y', 'Angle: month-end crunch, overflow help.'],
  ['V2-A2', 'V2', 2, '',
    '{hi}\n\nBumping this in case it got buried. If a unit is coming vacant soon, I can send a flat price for it so you have a number before you need it.',
    'Y', 'Follow-up 1'],
  ['V2-B2', 'V2', 2, '',
    '{hi}\n\nFollowing up before month-end. If a few move-outs are landing at once, we can take one or two off your plate. Should I send our per-unit rates?',
    'Y', 'Follow-up 1'],
  ['V2-A3', 'V2', 3, '',
    '{hi}\n\nI will stop here. If move-out cleaning ever becomes a bottleneck, just reply to this email and we will pick it up.',
    'Y', 'Break-up email'],
  ['V2-B3', 'V2', 3, '',
    '{hi}\n\nI will leave it here so I do not crowd your inbox. If month-end turnovers get tight, reply anytime and we will help.',
    'Y', 'Break-up email'],

  // ---------- V3: condo management companies ----------
  ['V3-A1', 'V3', 1, SUBJECT_1,
    '{greeting}\n\n{observation} {bridge}\n\nArrow Janitor Service {offer|deep cleans party rooms, gyms and other amenity spaces for condo managers, booked off-hours}, with a photo report for your board file.\n\n{ask|Could I quote one amenity deep clean at a building you manage?}',
    'Y', 'Angle: work a manager can approve alone (no board vote). No common-area contracts yet.'],
  ['V3-B1', 'V3', 1, SUBJECT_1,
    '{greeting}\n\n{observation} {bridge}\n\nArrow Janitor Service {offer|handles move-in and move-out cleans for condo residents}. Residents book and pay us directly, and we follow each building\'s move rules.\n\n{ask|Could we be added to the vendor list you share with residents?}',
    'Y', 'Angle: resident vendor list. Costs the manager nothing.'],
  ['V3-A2', 'V3', 2, '',
    '{hi}\n\nFollowing up on amenity deep cleans. If a party room or gym at one of your buildings is due for one before the holidays or spring, I would be glad to quote it.',
    'Y', 'Follow-up 1'],
  ['V3-B2', 'V3', 2, '',
    '{hi}\n\nQuick follow-up. Being on the list you give residents costs your buildings nothing, and it gives the office an easy answer when someone asks for a cleaner.',
    'Y', 'Follow-up 1 (no insurance mention until insurance is in place).'],
  ['V3-A3', 'V3', 3, '',
    '{hi}\n\nI will stop here. If an amenity space needs a deep clean before a busy season, just reply and we will quote it.',
    'Y', 'Break-up email'],
  ['V3-B3', 'V3', 3, '',
    '{hi}\n\nI will leave it here so I do not crowd your inbox. If residents ask you for a cleaner, reply anytime and we will help.',
    'Y', 'Break-up email'],
];

/** Who a no-name email is addressed to, by vertical, when the Queue's "Route to" cell is blank. {company} is filled in. */
const ROUTE_DEFAULTS = {
  V1: 'looks after turnovers at {company}',
  V2: 'handles move-out cleans at {company}',
  V3: 'looks after vendors and amenity spaces at {company}',
};

if (typeof module !== 'undefined') module.exports = { DEFAULT_TEMPLATES, ROUTE_DEFAULTS };
