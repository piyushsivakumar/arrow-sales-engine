/**
 * config/texts.js: Arrow's starting values for the text (SMS) engine and the outreach waterfall.
 *
 * apps-script/Texts.js is generic and reads everything business-specific from here.
 * Like config/brand.js, these are STARTING values: once the sheet is set up, the live settings are rows
 * in the "Outreach Settings" tab and the live templates are the "Text Templates" tab. Those win.
 */
const TEXT_CONFIG = {
  // Starting values for the text rows in "Outreach Settings": { Setting: [value, note] } (see TEXT_SETTINGS in Texts.js).
  settings: {
    'Texts signed by': ['Kiran', 'Kiran keeps the Arrow phone for now (Piyush, 2026-12-16), so texts are signed by him and replies reach him. Change to "Area owner" when each founder has a phone.'],
    'Marketing lead sources': ['website form|contact form|inbound|referral|instagram|facebook|linkedin message|walk-in',
      'Accounts with a Source matching any of these words (separated by |) are marketing leads: they get a call within the hour, not the cold waterfall.'],
  },

  // Carrier names that sell only mobile service in Canada. Used when the line lookup says "fixed line or mobile".
  // (Not plain "Rogers", "Bell" or "Videotron": they also sell home phone lines.)
  mobileCarriers: ['wireless', 'mobility', 'mobile', 'fido', 'koodo', 'virgin', 'chatr', 'lucky', 'fizz', 'freedom'],

  // How the engine describes where a number came from, by the account's Source. First match wins.
  // {town} is filled from the source text. The result goes in the Text Queue "Source line" column (editable).
  sourceLines: [
    ['(The Blue Mountains|Collingwood|Huntsville|Bracebridge|Gravenhurst|Muskoka Lakes|Wasaga Beach|Innisfil|Oro-Medonte|Barrie)[^,]*short-term rental', 'I got your number from the {town} short-term rental list.'],
    ['google maps', 'I found your number on your Google listing.'],
    ['company website|website', 'I found your number on your website.'],
  ],
  defaultSourceLine: 'I found your number on your public business listing.',

  // Accounts whose Source matches this are town licence registries: people on 3+ licences are "Manager", else "Owner-host".
  registrySource: 'short-term rental licence registry|short-term rental list',
};

// Text templates: [Template ID, Vertical (blank = any), Segment (blank = any), Text #, Body, Active (Y), Notes]
// Tokens: {hi} "Hi Stu," or "Hi there,", {sender}, {company}, {area}, {source_line}, {fact}, {question}, {website}.
// {token|default} uses the default when the cell is blank. Every text names the business and says how to opt out (CASL).
const DEFAULT_TEXT_TEMPLATES = [
  ['T-V1-OWN-1', 'V1', 'Owner-host', 1,
    '{hi} {sender} from Arrow Janitor Service in Barrie. {source_line} We clean rentals nearby and send a photo report after every turnover. {question|Who handles your cleans on busy weekends?} {website} Not for you? Text STOP.',
    'Y', 'Hosts with 1 or 2 licences. Question has a default, so no per-lead writing needed.'],
  ['T-V1-MGR-1', 'V1', 'Manager', 1,
    '{hi} {sender} from Arrow Janitor Service in Barrie. {source_line} {fact|}{question} We send a photo report after every clean. {website} Not for you? Text STOP.',
    'Y', 'Managers on 3+ licences or STR companies. Question (and optional fact) written per lead.'],
  ['T-ANY-1', '', '', 1,
    '{hi} {sender} from Arrow Janitor Service. {source_line} {fact|}{question} {website} Not for you? Text STOP.',
    'Y', 'Any other vertical or segment (V2 rental managers, V3 condo managers).'],
  ['T-ANY-2', '', '', 2,
    '{hi} {sender} from Arrow Janitor Service again. Happy to send a quick quote or answer any questions whenever it suits you. {website} Not for you? Text STOP.',
    'Y', 'Follow-up, sent automatically if text 1 gets no reply.'],
];

if (typeof module !== 'undefined') module.exports = { TEXT_CONFIG, DEFAULT_TEXT_TEMPLATES };
