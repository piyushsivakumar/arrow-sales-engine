/**
 * config/brand.js: everything about Arrow Janitor Service that the outreach engine needs.
 *
 * The code in apps-script/ is generic. It reads company name, domains, time zone, senders,
 * area owners, area wording and the in-sheet guide text from this one object.
 * To run the engine for another business, copy this file and config/templates.js and change them.
 *
 * Note: these are only the STARTING values. Once the sheet is set up, the live values are in the
 * "Outreach Settings" tab, and that tab wins. Change a setting there, then update it here too
 * so the repo stays in step.
 */
const BRAND = {
  company: 'Arrow Janitor Service',   // must appear in every email footer (CASL)
  shortName: 'Arrow',                 // Gmail labels (Arrow/Replied), menu and dashboard titles
  mainDomain: 'arrowjanitorservice.com', // the real business domain. Cold email NEVER goes out from it.
  timeZone: 'America/Toronto',        // also set in apps-script/appsscript.json
  defaultSenderName: 'Piyush Sivakumar', // only used if the Senders setting is blank

  // Starting values for the "Outreach Settings" tab: { Setting: [value, note] }.
  // Settings not listed here use the generic defaults in apps-script/Engine.js.
  settings: {
    'Senders': ['Piyush Sivakumar <piyush@getarrowjanitorservice.com>; Kirandeep Manimaran <kiran@getarrowjanitorservice.com>',
      'Who emails go out as: Name <address>, separated by ;. Each address must be an alias of this mailbox, added in Gmail > Settings > Accounts > Send mail as. The name signs the email. Owner, Area owners and the Queue Sender column can use the first name or the alias (Kiran = kiran@).'],
    'Area owners': ['Downtown Toronto=Piyush; Toronto, outside hot spots=Piyush; North York=Piyush; Scarborough=Piyush; Mississauga City Centre=Piyush; Multi-area GTA=Piyush; Vaughan=Kiran; Markham/Richmond Hill=Kiran; Muskoka=Kiran; Blue Mountains/Collingwood=Kiran; Lake Simcoe=Kiran; Outside target=Kiran',
      'Who meets leads in each Area (Lead Tracker Accounts column AD). Used when the account has no Owner (Accounts column Y). Piyush: downtown, by transit. Kiran: Barrie, has a car.'],
    'Sending domain': [undefined, 'The warmed lookalike domain this mailbox is on (e.g. getarrowjanitorservice.com). Sending refuses to start if blank or if this mailbox is on arrowjanitorservice.com.'],
    'Website': ['arrowjanitorservice.com', undefined],
    // Piyush 2027-01-01: each sender's own number, plus the info@ address, in the signature.
    'Sender phones': ['Piyush=437-986-3948; Kiran=705-970-4624', undefined],
    'Contact email': ['info@arrowjanitorservice.com', undefined],
    'Mailing address': [undefined, 'CASL: a real mailing address for Arrow Janitor Service. Required; nothing sends while blank.'],
    'Skip dates': ['2026-12-24..2027-01-01, 2027-02-15, 2027-04-02, 2027-05-24', undefined],
    'Send window start': [undefined, 'Toronto time.'],
    // Piyush 2026-12-15: 10 emails on the first live day (Mon 2026-12-14), then 2 more each sending day
    // (12, 14, 16 ...) until Daily cap. First emails and follow-ups count together.
    'Ramp start per day': ['10', 'Emails on the first live sending day (Mon 2026-12-14). Cap each day = this + increase x live sending days before today.'],
    'Ramp increase per day': ['2', 'Grow by 2 a day (10 on Dec 14, 12 on Dec 15, 14 on Dec 16...). Counts first emails and follow-ups together. Stops rising at Daily cap.'],
    // Piyush 2026-12-18: follow-ups get their own quota (not counted in the first-email number), growing slowly.
    'Follow-up start per day': ['10', 'Follow-ups have their own daily quota, separate from first emails. 10 on the first live day (Mon 2026-12-14).'],
    'Follow-up increase per day': ['1', '+1 each sending day (Mon 21 Dec = 15), so it never balloons.'],
    'Follow-up max per day': ['20', 'The follow-up quota stops at 20. Extra follow-ups wait for the next sending day, oldest first.'],
  },

  // Live values (2026-12-16) that are typed into the sheet by hand, kept here for reference:
  //   Sending domain  = getarrowjanitorservice.com  (mailbox sales@, aliases piyush@, kiran@, sujan@)
  //   Mailing address = 155 Sundew Dr, Barrie, ON L4N 9M9  (the address published on arrowjanitorservice.com)

  // Lead Tracker "Area" value -> words used in emails ("across {area}"). First match wins. Regex source strings.
  areaPhrases: [
    ['multi|gta-wide|^gta$', 'the GTA'],
    ['downtown', 'downtown Toronto'],
    ['north york', 'North York'],
    ['mississauga', 'Mississauga'],
    ['scarborough', 'Scarborough'],
    ['vaughan', 'Vaughan'],
    ['markham|richmond hill', 'Markham and Richmond Hill'],
    ['blue mountain|collingwood|wasaga', 'Blue Mountains and Collingwood'],
    ['muskoka|huntsville|bracebridge|gravenhurst', 'Muskoka'],
    ['simcoe|innisfil|barrie|orillia', 'the Lake Simcoe area'],
  ],
  defaultAreaPhrase: 'the GTA',

  // Decision makers first (Piyush 2026-12-26): no shared mailbox (info@) gets a first email while an approved
  // decision maker email can still go that day. sendOrder below then decides the order inside each group.
  decisionMakersFirst: true,

  // Send order (Piyush 2026-12-18): Barrie first, then cottage country near Barrie, then downtown Toronto,
  // then the wider GTA. 'area' = area decides first, score breaks ties. 'score' = score first, area breaks ties.
  sendOrder: 'area',
  areaOrder: ['simcoe|innisfil|barrie|orillia', 'blue mountain|collingwood|wasaga', 'muskoka',
    'downtown', 'north york', 'mississauga', 'scarborough', 'vaughan', 'markham|richmond hill', 'multi|gta|toronto'],

  // Capitalised words that do NOT make a personal line "specific" (too common in this market).
  genericWords: ['GTA', 'Toronto', 'Ontario', 'Canada', 'Airbnb', 'VRBO', 'STR', 'STRs'],

  // Text written into the "Outreach Guide" tab by Outreach > Set up.
  guideText: [
    'Arrow Outreach Engine',
    'Personal cold emails for Arrow Janitor Service, written in advance, approved by a person, sent a few at a time from the outreach mailbox, with automatic follow-ups that stop the moment someone replies.',
    '',
    'Where the data comes from: the Lead Tracker. Accounts holds companies (Vertical, Area, Score, Hook). Contacts holds decision makers (one row per person, with the page where their email is published). Set a contact\'s Outreach status to New and the engine picks it up within 30 minutes.',
    '',
    'Day to day',
    '1. Open Outreach Queue. Read each Email preview. Each first email is built from five parts you can edit on the row: Observation (a checkable fact about them), Pain bridge (ties that fact to the cleaning problem), Offer and Ask (optional: blank uses the template\'s wording), and Subject hook. First name greets a person; with no name the email goes to "whoever <Route to>". Facts and sources is for the approver only and is never sent. The preview updates by itself.',
    '2. Type Y in Approved (or select rows and use Outreach > Approve selected rows). Only approved first emails are ever sent.',
    '3. Held rows say why in Why held. Fix the cause in the Lead Tracker or in the Personal line.',
    '4. Replies land in the shared inbox with the labels Arrow/Replied and Arrow/Replied/<sender>, and appear in the Lead Tracker as Next step = REPLY. The engine never emails that person again: the sender (Piyush or Kiran) answers by hand from their own alias.',
    '',
    'Who sends: emails go out as Piyush or Kiran (aliases of the one outreach mailbox, listed in Outreach Settings > Senders). Each lead goes to its account Owner in the Lead Tracker (Accounts column Y); if that is blank, to whoever covers its Area (Settings > Area owners: Piyush downtown by transit, Kiran from Barrie by car). Change the Sender column on a row before approving to switch it. Follow-ups always come from the same person as email 1. The daily cap is shared, because both aliases are one mailbox.',
    '',
    'Rules built in',
    '• Never sends from arrowjanitorservice.com; only from the Sending domain in Outreach Settings.',
    '• 30 to 40 emails a day at most in total (both senders share it), spread evenly from 8:30 to 4:30 on weekdays, with a warm-up ramp. Follow-ups go first.',
    '• Plain text, under 90 words, one link (the website in the footer). Company name, mailing address and a one-line "just reply" opt-out in every email.',
    '• Emails addresses published on a website or profile, found by a tool (Apollo, Hunter...) or given to us directly, with the source logged. Guessed addresses are not used. Do Not Contact is checked before every send.',
    '• A reply asking us to stop adds the address to Do Not Contact at once. Bounces stop the sequence; too many bounces pause first emails.',
    '• One person per company at a time. When a sequence ends with no reply, the next contact at that company can start.',
    '',
    'Test mode (Outreach Settings) sends everything to this mailbox first. Set it to No when you are happy with what you see.',
  ],
};

if (typeof module !== 'undefined') module.exports = { BRAND };
