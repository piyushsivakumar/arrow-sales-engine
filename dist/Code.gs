// ===== Outreach Engine v1.7.0, built from github repo arrow-sales-engine. Paste this whole file into Extensions > Apps Script > Code.gs. Do not edit here: edit the repo and rebuild. =====

// ----- config/brand.js -----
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

// ----- apps-script/Logic.js -----
/**
 * Outreach Engine: Logic.js
 * Pure rules with no Google calls, so they can be tested on a laptop (node tests/logic.test.js).
 * Business-specific values (company name, areas, common words) come from config/brand.js.
 */

// In Apps Script, BRAND is already defined (the build puts config/brand.js first). In Node, load it.
var CFG_ = (typeof BRAND !== 'undefined') ? BRAND : require('../config/brand.js').BRAND;

// ---------- Verticals and areas ----------
/** "V1 STR/MTR managers" -> "V1". Unknown -> "". */
function verticalKey_(v) {
  const m = String(v || '').match(/\bV\s*([123])\b/i);
  return m ? 'V' + m[1] : '';
}

/** Area value from the Lead Tracker -> the phrase used in emails ("across {area}"). Phrases are in config/brand.js. */
const AREA_PHRASES = CFG_.areaPhrases.map(([re, phrase]) => [new RegExp(re, 'i'), phrase]);
function areaPhrase_(area) {
  const a = String(area || '').trim();
  for (const [re, phrase] of AREA_PHRASES) if (re.test(a)) return phrase;
  return CFG_.defaultAreaPhrase;
}
/** Lower = denser = sent first. Order is in config/brand.js (areaOrder). */
function areaRank_(area) {
  const order = CFG_.areaOrder.map(re => new RegExp(re, 'i'));
  const a = String(area || '');
  for (let i = 0; i < order.length; i++) if (order[i].test(a)) return i + 1;
  return 99;
}

// ---------- CASL ----------
// Decision 2026-12-10: addresses found by tools (Apollo, Hunter...) may be emailed too. Guessed patterns stay held.
const ALLOWED_BASIS = [/^published on company website/i, /^published on public profile/i, /^given to us directly/i, /^existing client/i, /^referral introduction/i, /^found by tool/i];
/** Returns '' when the address may be emailed, else the reason it is held. */
function caslProblem_(email, basis, sourceUrl) {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim())) return 'No valid email address';
  const b = String(basis || '').trim();
  if (!b) return 'Source: Email basis is blank';
  if (!ALLOWED_BASIS.some(re => re.test(b))) return 'Not emailed: basis is ' + b + ' (only published, tool-found or given addresses)';
  if (/^published/i.test(b) && !/^https?:\/\//i.test(String(sourceUrl || '').trim()))
    return 'Source: no URL showing where the address is published';
  if (/^found by tool/i.test(b) && !String(sourceUrl || '').trim())
    return 'Source: name the tool (e.g. Apollo) or URL in Email source';
  return '';
}

/** dnc: [{company, email}] from the Lead Tracker "Do Not Contact" tab. */
function isSuppressed_(email, company, dnc) {
  const e = String(email || '').toLowerCase().trim();
  const dom = e.split('@')[1] || '';
  const co = normCo_(company);
  return (dnc || []).some(d => {
    const de = String(d.email || '').toLowerCase().trim();
    if (de) {
      if (de === e) return true;
      if (de.charAt(0) === '@' && de.slice(1) === dom) return true; // "@domain.com" blocks the whole company
      if (de.indexOf('@') === -1 && de === dom) return true;        // bare "domain.com" too
      return false;
    }
    return !!co && normCo_(d.company) === co; // a row with a company and no email blocks the company
  });
}
function normCo_(s) {
  return String(s || '').toLowerCase().replace(/\b(inc|ltd|llc|corp|corporation|limited|co)\b\.?/g, '')
    .replace(/[^a-z0-9]/g, '');
}

// ---------- Personal line ----------
const FILLER = /hope (this|you)|impressive|amazing|great (work|company|job)|admire|love what you|came across/i;
/** 0 blank/placeholder, 1 generic, 2 specific (named place, number or proper noun), 3 specific + recent fact. */
function lineScore_(line) {
  const s = String(line || '').trim();
  if (!s || /\[[^\]]*\]|\{[^}]*\}/.test(s)) return 0;
  const words = s.split(/\s+/);
  if (words.length < 6 || FILLER.test(s)) return 1;
  const GENERIC = new RegExp('^(' + CFG_.genericWords.concat(['I', 'We', 'Our', 'Your', 'You']).join('|') + ')$');
  const specific = /\d/.test(s) || words.slice(1).some(w => {
    const x = w.replace(/^[("']+|[.,;:!?)"']+$/g, '');
    return /^[A-Z][A-Za-z'’&-]{1,}/.test(x) && !GENERIC.test(x);
  });
  if (!specific) return 1;
  const recent = /\b(recent(ly)?|just|new|opened|launched|added|expanded|expanding|hiring|this (year|month|season)|since)\b/i.test(s);
  return recent ? 3 : 2;
}
/** Tidy a personal line into one sentence ending in a full stop. */
function tidyLine_(line) {
  let s = String(line || '').trim().replace(/\s+/g, ' ');
  if (!s) return '';
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (!/[.!?]$/.test(s)) s += '.';
  return s;
}

// ---------- Templates ----------
/**
 * Replace {tokens}. {token|default} uses the default text when the value is blank.
 * Unknown or empty tokens with no default become [token] so validation holds the email.
 */
function fillTokens_(tpl, data) {
  return String(tpl || '').replace(/\{([a-z_]+)(?:\|([^{}]*))?\}/gi, (m, k, dflt) => {
    const v = data[k.toLowerCase()];
    const blank = v === undefined || v === null || String(v).trim() === '';
    if (!blank) return String(v);
    return dflt !== undefined ? dflt : '[' + k + ']';
  });
}
/** Trim a token value: one line, no trailing full stop (for clauses that sit inside a sentence). */
function clause_(s) { return String(s || '').trim().replace(/\s+/g, ' ').replace(/[.]+$/, ''); }
/** A full sentence: capital first letter, ends in . ! or ? (blank stays blank). */
function sentence_(s) { return tidyLine_(s); }
/**
 * Greeting tokens for a row. first = a person's first name (or names) or ''.
 * route = who the email is for when there is no name, e.g. "looks after turnovers at Harbourline Stays".
 */
function greetingTokens_(first, route) {
  const f = String(first || '').trim();
  const r = clause_(route).replace(/^(whoever|for whoever)\s+/i, '');
  return {
    first: f || 'there',
    hi: f ? 'Hi ' + f + ',' : 'Hi there,',
    greeting: f ? 'Hi ' + f + ',' : 'Hi there, this is for whoever ' + (r || 'handles cleaning') + '.',
    name_prefix: f ? f + ', ' : '',
  };
}
/** Capitalise the first letter of a subject and tidy spaces. */
function tidySubject_(s) {
  s = String(s || '').trim().replace(/\s+/g, ' ').replace(/[.]+$/, '');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
/**
 * templates: [{id, vertical, step, subject, body, active}]
 * sendCounts: {templateId: n} first emails sent so far.
 * Step 1 picks the active variant with the fewest sends (even A/B split); steps 2-3 use the
 * same letter as the contact's step-1 variant when one exists, else any active one.
 */
function pickTemplate_(templates, vertical, step, sendCounts, firstTemplateId) {
  const pool = templates.filter(t => t.active && t.vertical === vertical && Number(t.step) === Number(step));
  if (!pool.length) return null;
  if (step > 1 && firstTemplateId) {
    const letter = String(firstTemplateId).split('-').pop();
    const same = pool.find(t => String(t.id).split('-').pop().charAt(0) === letter.charAt(0));
    if (same) return same;
  }
  return pool.slice().sort((a, b) => ((sendCounts || {})[a.id] || 0) - ((sendCounts || {})[b.id] || 0))[0];
}

// ---------- Email checks (project rules) ----------
function wordCount_(s) { return String(s || '').trim().split(/\s+/).filter(w => /[A-Za-z0-9]/.test(w)).length; }
/** Each URL or bare web address counts once; email addresses do not count. */
function linkCount_(s) {
  return (String(s || '').match(/https?:\/\/[^\s]+|(?<![@\w.-])(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|ca|net|org|io)\b[^\s]*/gi) || []).length;
}
/**
 * body = the message without the footer; footer = signature + CASL lines.
 * Returns a list of problems; empty = OK to send.
 */
function emailProblems_(subject, body, footer, opts) {
  const o = Object.assign({ maxWords: 90, maxLinks: 1, minLineScore: 2, lineScore: 3, step: 1 }, opts || {});
  const out = [];
  const all = subject + '\n' + body + '\n' + footer;
  if (/\[[^\]]*\]|\{[a-z_]+\}/i.test(all)) out.push('a [placeholder] is still in the email');
  if (!String(subject || '').trim()) out.push('subject is empty');
  const w = wordCount_(body);
  if (w > o.maxWords) out.push(w + ' words (max ' + o.maxWords + ')');
  const links = linkCount_(body + '\n' + footer);
  if (links > o.maxLinks) out.push(links + ' links (max ' + o.maxLinks + ')');
  if (/<[a-z][^>]*>/i.test(body)) out.push('HTML found; emails must be plain text');
  if (o.step === 1 && o.lineScore < o.minLineScore) out.push('personal line score ' + o.lineScore + ' (need ' + o.minLineScore + ')');
  if (footer.toLowerCase().indexOf(CFG_.company.toLowerCase()) === -1) out.push('footer missing company name');
  if (!/unsubscribe|rather not hear|reply and say so/i.test(footer)) out.push('footer missing opt-out line');
  if (!/\d/.test(footer)) out.push('footer missing mailing address');
  return out;
}

// ---------- Replies and bounces ----------
/** 'unsubscribe' | 'auto-reply' | 'bounce' | 'reply' */
function classifyReply_(from, subject, text) {
  const f = String(from || '').toLowerCase(), s = String(subject || '').toLowerCase();
  const t = String(text || '').toLowerCase().slice(0, 1500);
  if (/mailer-daemon|postmaster/.test(f) || /undeliverable|delivery status notification|returned mail/.test(s)) return 'bounce';
  const firstLines = t.split(/\n/).slice(0, 6).join(' ');
  if (/\b(unsubscribe|remove me|take me off|stop emailing|stop contacting|do not (contact|email)|don'?t (contact|email)|please don'?t|opt[ -]?out|no more emails|rather not hear|not interested in hearing|leave me alone)\b/.test(firstLines)) return 'unsubscribe';
  if (/out of (the )?office|auto(matic)?[ -]?reply|away from (the )?office|on vacation|on leave|limited access to email|i am currently away/.test(s + ' ' + firstLines)) return 'auto-reply';
  return 'reply';
}
function classifyBounce_(reason) {
  const t = String(reason || '').toLowerCase();
  if (/5\.1\.2|domain (not found|name not found)|host not found|no mx|nxdomain/.test(t)) return 'domain';
  if (/5\.1\.1|5\.4\.1|user unknown|no such user|does not exist|address not found|recipient (address )?rejected/.test(t)) return 'mailbox';
  if (/4\.\d\.\d|temporar|try again later|mailbox full|over quota/.test(t)) return 'soft';
  return 'other';
}

// ---------- Volume, warm-up and pacing ----------
/** Daily cap on this mailbox: warm-up ramp from `start`, +`step` per sending day, never above `cap`. */
function dailyCap_(sendingDaysSoFar, cfg) {
  const cap = Math.min(Number(cfg.cap) || 35, 40); // project rule: 30 to 40 per mailbox per day
  if (!cfg.warmup) return cap;
  const n = (v, d) => (v === undefined || v === null || v === '' || isNaN(Number(v))) ? d : Number(v);
  return Math.min(cap, Math.max(1, n(cfg.start, 10)) + Math.max(0, n(cfg.step, 5)) * Math.max(0, sendingDaysSoFar)); // step 0 = hold at start
}
/**
 * How many emails may go out right now. Spreads the day's cap evenly across the send window
 * (instead of bursts), never more than perTick in one run.
 * nowMin / startMin / endMin are minutes after midnight, local time.
 */
function pacedAllowance_(nowMin, startMin, endMin, cap, sentToday, perTick) {
  if (nowMin < startMin || nowMin >= endMin || sentToday >= cap) return 0;
  const frac = (nowMin - startMin + 1) / (endMin - startMin);
  const shouldHaveSent = Math.min(cap, Math.ceil(cap * frac));
  return Math.max(0, Math.min(perTick || 2, shouldHaveSent - sentToday));
}
/** Split today's cap between follow-ups due and first emails; follow-ups always go first. */
/**
 * Follow-up quota for the day: its own slow ramp, separate from first emails (Piyush 2026-12-18),
 * so follow-ups never eat into the first-email number and never jump too fast.
 * cfg: { start, step, max }. Follow-ups over the quota wait for the next sending day, oldest first.
 */
function followupCap_(sendingDaysSoFar, cfg) {
  const n = (v, d) => (v === undefined || v === null || v === '' || isNaN(Number(v))) ? d : Number(v);
  const max = Math.max(0, n(cfg.max, 20));
  return Math.min(max, Math.max(0, n(cfg.start, 10)) + Math.max(0, n(cfg.step, 1)) * Math.max(0, sendingDaysSoFar));
}
/**
 * Today's plan. firstCap and fuCap are the two daily quotas; total is the hard ceiling for the mailbox
 * (project rule: never above 40). Follow-ups are served first, so when the ceiling bites, first emails give way.
 * Returns how many more of each may go out today, and the day's target (used to pace sends across the window).
 */
function dayPlan_(o) {
  const total = Math.min(Number(o.total) || 40, 40);
  const roomTotal = Math.max(0, total - o.firstsToday - o.fuToday);
  const followups = Math.min(Math.max(0, o.fuCap - o.fuToday), Math.max(0, o.fuDue), roomTotal);
  const firsts = Math.min(Math.max(0, o.firstCap - o.firstsToday), roomTotal - followups);
  const target = Math.min(total, o.firstsToday + o.fuToday + followups + Math.max(0, o.firstCap - o.firstsToday));
  return { followups, firsts, target };
}

/** Add n business days (Mon-Fri) to a Date. Returns a new Date at the same clock time. */
function addBusinessDays_(d, n) {
  const x = new Date(d.getTime());
  let left = n;
  while (left > 0) {
    x.setDate(x.getDate() + 1);
    const dow = x.getDay();
    if (dow !== 0 && dow !== 6) left--;
  }
  return x;
}
function isSendDay_(d, days) {
  const names = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const want = String(days || 'Mon-Fri').toLowerCase();
  const dn = names[d.getDay()];
  if (/^mon-fri$/.test(want.replace(/\s/g, ''))) return d.getDay() >= 1 && d.getDay() <= 5;
  return want.split(/[ ,]+/).some(x => x.slice(0, 3) === dn);
}

/** True if ymd (yyyy-MM-dd) is in a list like "2026-12-24..2027-01-01, 2027-02-15". */
function isSkipDate_(ymd, list) {
  return String(list || '').split(/[,;\s]+/).filter(Boolean).some(part => {
    const [a, b] = part.split('..');
    return b ? ymd >= a && ymd <= b : ymd === a;
  });
}

/**
 * Order first emails for today. Balances the three verticals (the one with fewest sends today goes next),
 * then higher account score, then denser area. Never two emails to the same account or domain in a day.
 * cands: [{id, vertical, score, area, accountId, domain}]; sentToday: [{vertical, accountId, domain}]
 */
function orderFirsts_(cands, sentToday, limit) {
  const perV = {}; const usedAcc = {}; const usedDom = {};
  (sentToday || []).forEach(s => {
    perV[s.vertical] = (perV[s.vertical] || 0) + 1;
    if (s.accountId) usedAcc[s.accountId] = 1;
    if (s.domain) usedDom[s.domain] = 1;
  });
  // Send order: by area first (config sendOrder 'area'), or by score first with area as the tie-break.
  const byScore = (a, b) => (Number(b.score) || 0) - (Number(a.score) || 0);
  const byArea = (a, b) => areaRank_(a.area) - areaRank_(b.area);
  const pool = cands.slice().sort(CFG_.sendOrder === 'area' ? (a, b) => byArea(a, b) || byScore(a, b) : (a, b) => byScore(a, b) || byArea(a, b));
  const out = [], taken = new Set();
  while (out.length < limit) {
    const ok = pool.filter(c => !taken.has(c) && !(c.accountId && usedAcc[c.accountId]) && !(c.domain && usedDom[c.domain]));
    if (!ok.length) break;
    const vs = Array.from(new Set(ok.map(c => c.vertical))).sort((a, b) => (perV[a] || 0) - (perV[b] || 0) || (a < b ? -1 : 1));
    const pick = ok.find(c => c.vertical === vs[0]);
    taken.add(pick); out.push(pick);
    perV[pick.vertical] = (perV[pick.vertical] || 0) + 1;
    if (pick.accountId) usedAcc[pick.accountId] = 1;
    if (pick.domain) usedDom[pick.domain] = 1;
  }
  return out;
}

/** Circuit breaker: pause first emails when hard bounces look bad (keeps bounce rate under ~3%). */
function breakerTripped_(sends24h, hardBounces24h, cfg) {
  const c = Object.assign({ maxPerDay: 3, minSends: 20, maxRate: 0.05 }, cfg || {});
  if (hardBounces24h >= c.maxPerDay) return true;
  return sends24h >= c.minSends && hardBounces24h / sends24h >= c.maxRate;
}


// ---- Senders (aliases on one shared mailbox) ----
/** "Piyush Sivakumar <piyush@x.com>; Kiran <kiran@x.com>" -> [{name, first, email}] */
function parseSenders_(text) {
  return String(text || '').split(/[;\n]+/).map(t => t.trim()).filter(Boolean).map(t => {
    const m = t.match(/^(.*?)\s*<\s*([^>\s]+@[^>\s]+)\s*>$/) || t.match(/^()([^\s]+@[^\s]+)$/);
    if (!m) return null;
    const email = m[2].toLowerCase(), name = (m[1] || '').replace(/^["']|["']$/g, '').trim() || email.split('@')[0];
    return { name, first: name.split(/\s+/)[0], email };
  }).filter(Boolean);
}
/** Finds a sender by first name, full name, address or the alias before the @ ("Kiran" finds kiran@), case-insensitive. */
function findSender_(senders, key) {
  const k = String(key || '').trim().toLowerCase();
  if (!k) return null;
  return senders.find(s => s.first.toLowerCase() === k || s.name.toLowerCase() === k || s.email === k ||
    s.email.split('@')[0] === k) || null;
}
/** "Downtown Toronto=Piyush; Muskoka=Kiran" -> { 'downtown toronto': 'Piyush', ... } */
function parseAreaOwners_(text) {
  const m = {};
  String(text || '').split(/[;\n]+/).forEach(t => { const p = t.split('='); if (p.length === 2 && p[0].trim() && p[1].trim()) m[p[0].trim().toLowerCase()] = p[1].trim(); });
  return m;
}
/** Lead owner: the account's Owner if it names a sender, else the owner of the account's Area, else the fallback rule. */
function senderForAccount_(senders, owner, area, areaOwners, rule, activeCounts) {
  return findSender_(senders, owner) || findSender_(senders, (areaOwners || {})[String(area || '').trim().toLowerCase()]) ||
    pickSender_(senders, rule, activeCounts);
}
/** Who gets a new lead: a named sender, or "Alternate" = whoever has fewer active leads (ties: list order). */
function pickSender_(senders, rule, activeCounts) {
  if (!senders.length) return null;
  const fixed = findSender_(senders, rule);
  if (fixed) return fixed;
  const n = s => (activeCounts && activeCounts[s.first]) || 0;
  return senders.reduce((best, s) => n(s) < n(best) ? s : best, senders[0]);
}

if (typeof module !== 'undefined') module.exports = {
  parseSenders_, findSender_, pickSender_, parseAreaOwners_, senderForAccount_,
  verticalKey_, areaPhrase_, areaRank_, caslProblem_, isSuppressed_, lineScore_, tidyLine_, fillTokens_,
  clause_, sentence_, greetingTokens_, tidySubject_,
  pickTemplate_, wordCount_, linkCount_, emailProblems_, classifyReply_, classifyBounce_, dailyCap_,
  pacedAllowance_, followupCap_, dayPlan_, addBusinessDays_, isSendDay_, isSkipDate_, orderFirsts_, breakerTripped_,
};

// ----- config/templates.js -----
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

// ----- apps-script/Engine.js -----
/**
 * Outreach Engine: Engine.js (Google Apps Script), v1.7.0 (separate follow-up quota; area-first send order)
 * Repurposed from Piyush's Outreach Engine (Job Search HQ version) for B2B cold email.
 * Business-specific values come from config/brand.js (BRAND) and config/templates.js (DEFAULT_TEMPLATES).
 *
 * Lives inside the Lead Tracker Google Sheet, runs as the OUTREACH mailbox on the lookalike
 * domain. Every 5 minutes, on Google's servers:
 *   1. Reads new replies, unsubscribes and bounces in the outreach inbox and stops those sequences.
 *   2. Finishes sequences with no reply and frees the account for its next contact.
 *   3. Imports new decision makers from the Lead Tracker "Contacts" tab (CASL and Do Not Contact checks).
 *   4. Builds each first email from the vertical's template and holds anything that breaks a rule.
 *   5. Sends approved first emails and due follow-ups, paced evenly across the send window,
 *      30-40 a day per mailbox with a warm-up ramp, follow-ups first.
 *   6. Logs every email in the Email Log, the Lead Tracker Touches tab and the contact's row.
 *
 * Hard rules built in: a person approves every first email (Approved = Y); plain text only; under 90 words;
 * at most one link; company name, mailing address and opt-out line in every email; never sends from
 * the main business domain; only published, tool-found (with the tool named) or directly given addresses;
 * the Do Not Contact list is checked before every send. Test mode sends everything to you first.
 */

// The engine lives inside the Lead Tracker, so its tabs have names that cannot clash with the tracker's own tabs.
const TABS = { START: 'Outreach Guide', DASH: 'Outreach Dashboard', QUEUE: 'Outreach Queue', TPL: 'Email Templates', SET: 'Outreach Settings', LOG: 'Email Log' };
const MAIN_DOMAIN = BRAND.mainDomain;

// Queue columns (1-based)
const Q = { CID: 1, AID: 2, CO: 3, FIRST: 4, EMAIL: 5, VERT: 6, AREA: 7, SCORE: 8, LINE: 9, LSCORE: 10, TPL: 11,
  PREVIEW: 12, WHY: 13, APPROVED: 14, STATUS: 15, STEP: 16, FIRST_AT: 17, LAST_AT: 18, NEXT: 19, THREAD: 20,
  MSG: 21, REPLY: 22, DOMAIN: 23, UPDATED: 24, SENDER: 25,
  SUBJ: 26, BRIDGE: 27, OFFER: 28, ASK: 29, ROUTE: 30, FACTS: 31 };
const Q_HEADER = ['Contact ID', 'Account ID', 'Company', 'First name', 'Email', 'Vertical', 'Area', 'Score',
  'Observation (edit me)', 'Line score', 'Template', 'Email preview', 'Why held', 'Approved (Y)', 'Status',
  'Emails sent', 'First sent', 'Last sent', 'Next email due', 'Thread ID', 'Message ID', 'Reply', 'Domain', 'Last update', 'Sender',
  'Subject hook (edit me)', 'Pain bridge (edit me)', 'Offer (optional)', 'Ask (optional)', 'Route to (no name)', 'Facts and sources (not sent)'];
// Columns that change the email: editing any of them rebuilds the preview and clears Approved.
const Q_TEXT_COLS = [Q.LINE, Q.TPL, Q.FIRST, Q.SENDER, Q.SUBJ, Q.BRIDGE, Q.OFFER, Q.ASK, Q.ROUTE];
const LOG_HEADER = ['When', 'Contact ID', 'Account ID', 'Type', 'Email #', 'Template', 'To', 'Detail', 'Message ID'];
const TPL_HEADER = ['Template ID', 'Vertical', 'Email #', 'Subject', 'Body', 'Active (Y)', 'Notes'];

// Lead Tracker columns (1-based). Accounts R and W are formulas: never written.
const ACC = { ID: 1, NAME: 2, DOMAIN: 3, CITIES: 6, HOOK: 17, SCORE: 23, STATUS: 24, OWNER: 25, NEXT: 26, NEXT_DATE: 27, VERT: 29, AREA: 30 };
const CON = { ID: 1, AID: 2, FIRST: 4, LAST: 5, TITLE: 6, EMAIL: 8, BASIS: 9, SRC: 10, CHECK: 12, LINE: 15,
  PRIORITY: 17, STATUS: 18, SENT: 19, LAST: 20, NEXT: 21, TPL: 22, NOTE: 23, WIDTH: 25 };

// Generic starting values for the "Outreach Settings" tab. config/brand.js (BRAND.settings) overrides value and/or note.
const BASE_SETTINGS = [
  ['Senders', '', 'Who emails go out as: Name <address>, separated by ;. Each address must be an alias of this mailbox, added in Gmail > Settings > Accounts > Send mail as. The name signs the email. Owner, Area owners and the Queue Sender column can use the first name or the alias.'],
  ['Area owners', '', 'Who meets leads in each Area (Lead Tracker Accounts column AD), as Area=First name; separated by ;. Used when the account has no Owner (Accounts column Y).'],
  ['New leads go to', 'Alternate', 'Only when the account has no Owner and its Area is not in Area owners. Alternate = split evenly; or one first name. The Owner on the account (Accounts column Y) always wins. You can change the Sender column on any Queue row before it is approved. Follow-ups always come from the same person as email 1.'],
  ['Sending domain', '', 'The warmed lookalike domain this mailbox is on. Sending refuses to start if blank or if this mailbox is on the main business domain.'],
  ['Website', '', 'The one link in each email (in the footer).'],
  ['Mailing address', '', 'CASL: a real mailing address for the business. Required; nothing sends while blank.'],
  ['Lead Tracker ID', '', 'Blank = this spreadsheet (the engine lives inside the Lead Tracker). Only fill if the engine runs from a separate sheet.'],
  ['Test mode', 'Yes', 'Yes = every email goes to this mailbox instead of the contact. Set No to go live.'],
  ['Sending paused', 'No', 'Set to Yes automatically when too many emails bounce. Follow-ups and reply checks keep running.'],
  ['Daily cap', '35', 'Most FIRST emails a day, once the ramp reaches it.'],
  ['Max emails per day (total)', '40', 'Hard ceiling for first emails plus follow-ups together. Never above 40 (project rule: 30 to 40 per mailbox). When reached, follow-ups go first.'],
  ['Warm-up ramp', 'Yes', 'Start low and add a few each sending day until the cap.'],
  ['Ramp start per day', '10', ''],
  ['Ramp increase per day', '5', ''],
  ['Follow-up start per day', '10', 'Follow-ups have their own daily quota, separate from first emails. Quota on the first live sending day.'],
  ['Follow-up increase per day', '1', 'Added to the follow-up quota each sending day, so it grows slowly.'],
  ['Follow-up max per day', '20', 'The follow-up quota never goes above this. Follow-ups over the quota wait for the next sending day, oldest first.'],
  ['Send days', 'Mon-Fri', 'e.g. Mon-Fri or Tue,Wed,Thu'],
  ['Skip dates', '', 'No sending on these dates (holidays). Ranges use two dots: 2026-12-24..2027-01-01.'],
  ['Send window start', '08:30', 'Local time (see BRAND.timeZone).'],
  ['Send window end', '16:30', 'Emails are spread evenly across the window, a few at a time.'],
  ['Max emails per run', '2', 'Per 5-minute run. Keeps sending gentle.'],
  ['Follow-ups', '2', '0 to 2 follow-ups, sent in the same thread, only if there is no reply.'],
  ['Follow-up gaps (business days)', '4, 6', 'Business days before follow-up 1 and 2.'],
  ['Call reminder after (business days)', '2', 'Sets the account Next step to "Call business line" this many business days after email 1.'],
  ['Max words', '90', 'Body words, not counting the footer. Project rule: under 90.'],
  ['Minimum personal line score', '2', '0 blank, 1 generic, 2 specific, 3 specific and recent. First emails below this are held.'],
  ['Alert email', '', 'Where pause alerts go. Blank = this mailbox.'],
];
const SETTINGS = BASE_SETTINGS.map(([k, v, note]) => {
  const o = (BRAND.settings || {})[k] || [];
  return [k, o[0] !== undefined ? o[0] : v, o[1] !== undefined ? o[1] : note];
});

// ===================== MENU AND SETUP =====================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Outreach')
    .addItem('1. Set up or repair the sheet', 'setupSheet')
    .addItem('2. Load ' + BRAND.shortName + ' templates', 'loadTemplates')
    .addItem('3. Import new contacts now', 'menuImport')
    .addItem('Refresh previews', 'menuRefresh')
    .addItem('Approve selected rows', 'approveSelected')
    .addSeparator()
    .addItem('Turn on autopilot', 'turnOnAutopilot')
    .addItem('Turn off autopilot', 'turnOffAutopilot')
    .addItem('Run once now', 'runEngine')
    .addItem('Resume sending after a pause', 'resumeSending')
    .addItem('Update dashboard', 'writeDashboard')
    .addToUi();
}

function setupSheet() {
  const ss = SpreadsheetApp.getActive();
  ss.setSpreadsheetTimeZone(BRAND.timeZone);
  const ensure = (name, header) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (header && !sh.getRange(1, 1).getValue()) {
      sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#d9eaf3');
      sh.setFrozenRows(1);
    }
    return sh;
  };
  const start = ensure(TABS.START);
  if (!start.getRange(1, 1).getValue()) start.getRange(1, 1, START_TEXT.length, 1).setValues(START_TEXT.map(s => [s])).setWrap(true);
  start.setColumnWidth(1, 900);
  ensure(TABS.DASH);
  const q = ensure(TABS.QUEUE, Q_HEADER);
  // Repair: add any header cells a newer version introduced (existing columns keep their data).
  const haveCols = q.getLastColumn();
  if (haveCols < Q_HEADER.length) {
    if (q.getMaxColumns() < Q_HEADER.length) q.insertColumnsAfter(q.getMaxColumns(), Q_HEADER.length - q.getMaxColumns());
    q.getRange(1, haveCols + 1, 1, Q_HEADER.length - haveCols).setValues([Q_HEADER.slice(haveCols)]).setFontWeight('bold').setBackground('#d9eaf3');
  }
  q.setColumnWidth(Q.LINE, 260); q.setColumnWidth(Q.PREVIEW, 420); q.setColumnWidth(Q.WHY, 200);
  [Q.SUBJ, Q.BRIDGE, Q.OFFER, Q.ASK, Q.ROUTE, Q.FACTS].forEach(col => q.setColumnWidth(col, 240));
  q.getRange(2, Q.PREVIEW, q.getMaxRows() - 1, 1).setWrap(true);
  q.getRange(2, Q.APPROVED, q.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(['Y', ''], true).setAllowInvalid(false).build());
  ensure(TABS.TPL, TPL_HEADER).setColumnWidth(5, 520);
  const set = ensure(TABS.SET, ['Setting', 'Value', 'What it does']);
  const have = set.getLastRow() > 1 ? set.getRange(2, 1, set.getLastRow() - 1, 1).getValues().map(r => r[0]) : [];
  SETTINGS.filter(s => have.indexOf(s[0]) === -1).forEach(s => set.appendRow(s));
  set.setColumnWidth(1, 240); set.setColumnWidth(2, 320); set.setColumnWidth(3, 560);
  ensure(TABS.LOG, LOG_HEADER);
  ss.toast('Sheet is set up. Next: fill Sending domain and Mailing address in Outreach Settings, then Outreach > Load ' + BRAND.shortName + ' templates.', 'Outreach', 10);
}

function loadTemplates() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.TPL);
  const have = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : [];
  const add = DEFAULT_TEMPLATES.filter(t => have.indexOf(t[0]) === -1);
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, TPL_HEADER.length).setValues(add);
  sh.getRange(2, 5, Math.max(1, sh.getLastRow() - 1), 1).setWrap(true);
  SpreadsheetApp.getActive().toast(add.length + ' templates added (existing ones untouched).', 'Outreach', 6);
}

function turnOnAutopilot() {
  turnOffAutopilot();
  ScriptApp.newTrigger('runEngine').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('writeDashboard').timeBased().everyHours(1).create();
  SpreadsheetApp.getActive().toast('Autopilot on: runs every 5 minutes. Test mode is ' + (cfg_().testMode ? 'ON' : 'OFF') + '.', 'Outreach', 8);
}
function turnOffAutopilot() {
  ScriptApp.getProjectTriggers().filter(t => ['runEngine', 'writeDashboard'].indexOf(t.getHandlerFunction()) !== -1)
    .forEach(t => ScriptApp.deleteTrigger(t));
}
function resumeSending() { setSetting_('Sending paused', 'No'); logEvent_('', '', 'resumed', '', '', '', 'by hand'); }
function menuImport() { withLock_(() => { const c = cfg_(); const lt = openLT_(c); importContacts_(c, lt); refreshPreviews_(c); }); }
function menuRefresh() { withLock_(() => refreshPreviews_(cfg_())); }

/** Types Y in Approved for the selected Queue rows that are waiting on approval (after you have read them). */
function approveSelected() {
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== TABS.QUEUE) { SpreadsheetApp.getUi().alert('Select rows on the ' + TABS.QUEUE + ' tab first.'); return; }
  const r = sh.getActiveRange();
  const vals = sh.getRange(r.getRow(), 1, r.getNumRows(), Q_HEADER.length).getValues();
  let n = 0;
  vals.forEach((v, i) => {
    if (v[Q.STATUS - 1] !== 'Needs approval') return;
    sh.getRange(r.getRow() + i, Q.APPROVED).setValue('Y');
    sh.getRange(r.getRow() + i, Q.STATUS).setValue('Approved');
    n++;
  });
  SpreadsheetApp.getActive().toast(n + ' emails approved. Held rows were skipped.', 'Outreach', 6);
}

/** Simple trigger: editing a personal line or template clears approval and rebuilds that row's preview. */
function onEdit(e) {
  try {
    const sh = e.range.getSheet();
    if (sh.getName() !== TABS.QUEUE || e.range.getRow() < 2) return;
    const col = e.range.getColumn();
    if (Q_TEXT_COLS.indexOf(col) === -1) {
      if (col === Q.APPROVED) {
        const row = e.range.getRow(), st = sh.getRange(row, Q.STATUS).getValue();
        if (/^y$/i.test(String(e.value || '')) && st === 'Needs approval') sh.getRange(row, Q.STATUS).setValue('Approved');
        if (!e.value && st === 'Approved') sh.getRange(row, Q.STATUS).setValue('Needs approval');
      }
      return;
    }
    const c = cfg_();
    const row = e.range.getRow();
    const r = sh.getRange(row, 1, 1, Q_HEADER.length).getValues()[0];
    if (['Needs approval', 'Approved', 'Held'].indexOf(r[Q.STATUS - 1]) === -1) return;
    r[Q.APPROVED - 1] = '';
    buildRow_(r, c, templates_(), sendCounts_());
    sh.getRange(row, 1, 1, Q_HEADER.length).setValues([r]);
  } catch (err) { /* never block typing */ }
}

// ===================== MAIN RUN =====================
function runEngine() {
  withLock_(() => {
    const c = cfg_();
    const now = new Date();
    const lt = openLT_(c);
    checkInbox_(c, lt, now);
    finishSequences_(c, lt, now);
    const props = PropertiesService.getScriptProperties();
    if (now.getTime() - Number(props.getProperty('lastImport') || 0) > 30 * 60000) {
      importContacts_(c, lt);
      props.setProperty('lastImport', String(now.getTime()));
    }
    refreshPreviews_(c);
    sendDue_(c, lt, now);
  });
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try { fn(); } finally { lock.releaseLock(); }
}

// ===================== CONFIG =====================
let CFG_CACHE_ = null;
function cfg_() {
  if (CFG_CACHE_) return CFG_CACHE_;
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.SET);
  const m = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(([k, v]) => { m[String(k).trim()] = v; });
  const yes = k => /^y/i.test(String(m[k] || ''));
  const num = (k, d) => (m[k] === '' || m[k] === undefined || isNaN(Number(m[k]))) ? d : Number(m[k]);
  const hm = (k, d) => { const s = String(m[k] instanceof Date ? Utilities.formatDate(m[k], BRAND.timeZone, 'HH:mm') : (m[k] || d));
    const p = s.split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); };
  const c = {
    senderName: String(m['Sender name'] || BRAND.defaultSenderName).trim(),
    senders: parseSenders_(m['Senders']),
    senderRule: String(m['New leads go to'] || 'Alternate').trim(),
    areaOwners: parseAreaOwners_(m['Area owners']),
    domain: String(m['Sending domain'] || '').trim().toLowerCase().replace(/^@/, ''),
    website: String(m['Website'] || BRAND.website || BRAND.mainDomain).trim(),
    address: String(m['Mailing address'] || '').trim(),
    ltId: String(m['Lead Tracker ID'] || '').trim(),
    testMode: yes('Test mode') || m['Test mode'] === undefined,
    paused: yes('Sending paused'),
    cap: Math.min(num('Daily cap', 35), 40),
    totalMax: Math.min(num('Max emails per day (total)', 40), 40),
    warmup: yes('Warm-up ramp'), rampStart: num('Ramp start per day', 10), rampStep: num('Ramp increase per day', 5),
    fuStart: num('Follow-up start per day', 10), fuStep: num('Follow-up increase per day', 1), fuMax: num('Follow-up max per day', 20),
    sendDays: String(m['Send days'] || 'Mon-Fri'),
    skip: String(m['Skip dates'] || ''),
    winStart: hm('Send window start', '08:30'), winEnd: hm('Send window end', '16:30'),
    perRun: Math.max(1, Math.min(num('Max emails per run', 2), 5)),
    followups: Math.max(0, Math.min(num('Follow-ups', 2), 2)),
    gaps: String(m['Follow-up gaps (business days)'] || '4, 6').split(/[ ,]+/).filter(Boolean).map(Number),
    callAfter: num('Call reminder after (business days)', 2),
    maxWords: num('Max words', 90),
    minLine: num('Minimum personal line score', 2),
    alertTo: String(m['Alert email'] || '').trim(),
  };
  c.me = Session.getEffectiveUser().getEmail().toLowerCase();
  if (!c.senders.length) c.senders = [{ name: c.senderName, first: c.senderName.split(/\s+/)[0], email: c.me }];
  c.myAddresses = [c.me].concat(c.senders.map(s => s.email));
  return (CFG_CACHE_ = c);
}
function setSetting_(key, value) {
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.SET);
  const keys = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  keys.forEach((k, i) => { if (k[0] === key) sh.getRange(i + 2, 2).setValue(value); });
  CFG_CACHE_ = null;
}
/** Reasons this mailbox must not send at all. */
function mailboxProblem_(c) {
  const myDomain = c.me.split('@')[1] || '';
  if (myDomain === MAIN_DOMAIN) return 'This mailbox is on ' + MAIN_DOMAIN + '. Cold email must come from the lookalike domain.';
  if (!c.domain) return 'Settings: Sending domain is blank.';
  if (myDomain !== c.domain) return 'This mailbox (' + c.me + ') is not on the Sending domain (' + c.domain + ').';
  if (!c.address || !/\d/.test(c.address)) return 'Settings: Mailing address is blank (CASL).';
  const off = c.senders.filter(s => s.email.split('@')[1] !== c.domain);
  if (off.length) return 'Settings: sender ' + off[0].email + ' is not on the Sending domain (' + c.domain + ').';
  return '';
}
/** The sender for a Queue row, or null if the Sender cell names nobody in Settings. */
function rowSender_(c, r) {
  return findSender_(c.senders, r[Q.SENDER - 1]) || (String(r[Q.SENDER - 1] || '').trim() ? null : c.senders[0]);
}
/** Why this sender can't send right now ('' = fine). Aliases must be set up as "Send mail as" in Gmail. */
function senderProblem_(c, s) {
  if (!s) return 'Sender column names nobody in Settings > Senders';
  if (s.email === c.me) return '';
  let aliases = [];
  try { aliases = GmailApp.getAliases().map(a => String(a).toLowerCase()); } catch (e) { return ''; }
  return aliases.indexOf(s.email) === -1 ? s.email + ' is not set up as "Send mail as" in this mailbox\'s Gmail settings' : '';
}
function footer_(c, s) {
  return '--\n' + (s ? s.name : c.senderName) + '\n' + BRAND.company + ' | ' + c.website + '\n' + (c.address || '[mailing address]') +
    '\nIf you would rather not hear from me, just reply and say so.';
}

// ===================== LEAD TRACKER =====================
function openLT_(c) {
  const ss = c.ltId ? SpreadsheetApp.openById(c.ltId) : SpreadsheetApp.getActive();
  const acc = ss.getSheetByName('Accounts'), con = ss.getSheetByName('Contacts');
  const accVals = acc.getLastRow() > 1 ? acc.getRange(2, 1, acc.getLastRow() - 1, ACC.AREA).getValues() : [];
  const accounts = {};
  accVals.forEach((r, i) => {
    const id = String(r[ACC.ID - 1]).trim();
    if (!id) return;
    accounts[id] = { row: i + 2, id, name: String(r[ACC.NAME - 1]).trim(), domain: String(r[ACC.DOMAIN - 1]).trim().toLowerCase(),
      cities: String(r[ACC.CITIES - 1]), hook: String(r[ACC.HOOK - 1]).trim(), score: Number(r[ACC.SCORE - 1]) || 0,
      status: String(r[ACC.STATUS - 1]).trim(), owner: String(r[ACC.OWNER - 1]).trim(), vertical: verticalKey_(r[ACC.VERT - 1]), area: String(r[ACC.AREA - 1]).trim() };
  });
  const conVals = con.getLastRow() > 1 ? con.getRange(2, 1, con.getLastRow() - 1, CON.WIDTH).getValues() : [];
  const dncSh = ss.getSheetByName('Do Not Contact');
  const dnc = dncSh.getLastRow() > 1 ? dncSh.getRange(2, 1, dncSh.getLastRow() - 1, 2).getValues()
    .map(r => ({ company: r[0], email: r[1] })).filter(d => d.company || d.email) : [];
  return { ss, acc, con, accounts, conVals, dnc, dncSh, touches: ss.getSheetByName('Touches') };
}
function ltContactRow_(lt, cid) {
  for (let i = 0; i < lt.conVals.length; i++) if (String(lt.conVals[i][CON.ID - 1]).trim() === cid) return i + 2;
  return 0;
}
/** Write engine fields to a Lead Tracker contact. fields: {status, sent, last, next, tpl, note, check} */
function ltSetContact_(lt, cid, f) {
  const row = ltContactRow_(lt, cid);
  if (!row) return;
  const set = (col, v) => { if (v !== undefined) { lt.con.getRange(row, col).setValue(v); lt.conVals[row - 2][col - 1] = v; } };
  set(CON.STATUS, f.status); set(CON.SENT, f.sent); set(CON.LAST, f.last); set(CON.NEXT, f.next);
  set(CON.TPL, f.tpl); set(CON.NOTE, f.note); set(CON.CHECK, f.check);
}
function ltSetAccount_(lt, aid, f) {
  const a = lt.accounts[aid];
  if (!a) return;
  if (f.status) { lt.acc.getRange(a.row, ACC.STATUS).setValue(f.status); a.status = f.status; }
  if (f.next !== undefined) lt.acc.getRange(a.row, ACC.NEXT).setValue(f.next);
  if (f.nextDate !== undefined) lt.acc.getRange(a.row, ACC.NEXT_DATE).setValue(f.nextDate);
}
/** Touches row: Date | Account ID | (C is a formula) | Channel | Touch # | Summary | Outcome | Next action | By | Contact ID | Template | Message ID */
function ltTouch_(lt, t) {
  const sh = lt.touches;
  const row = firstEmptyRow_(sh, 1);
  sh.getRange(row, 1, 1, 2).setValues([[t.date || ymd_(new Date()), t.aid || '']]);
  sh.getRange(row, 4, 1, 9).setValues([['Email', t.n || '', t.summary || '', t.outcome || '', t.next || '', 'Outreach Engine' + (t.by ? ' (' + t.by + ')' : ''),
    t.cid || '', t.tpl || '', t.msg || '']]);
}
function ltAddDnc_(lt, company, email, reason) {
  if (isSuppressed_(email, '', lt.dnc)) return;
  const row = firstEmptyRow_(lt.dncSh, 1);
  lt.dncSh.getRange(row, 1, 1, 6).setValues([[company || '', email || '', '', reason, ymd_(new Date()), 'Outreach Engine']]);
  lt.dnc.push({ company, email });
}
function firstEmptyRow_(sh, col) {
  const n = sh.getLastRow();
  if (n < 2) return 2;
  const v = sh.getRange(2, col, n - 1, 1).getValues();
  for (let i = v.length - 1; i >= 0; i--) if (String(v[i][0]).trim() !== '') return i + 3;
  return 2;
}

// ===================== IMPORT =====================
const ACTIVE = ['Needs approval', 'Approved', 'Held', 'In sequence', 'Replied'];
function importContacts_(c, lt) {
  const qs = queue_();
  const rows = qs.rows;
  const activeAcc = {}, queuedEmail = {};
  rows.forEach(r => {
    if (ACTIVE.indexOf(r[Q.STATUS - 1]) !== -1) activeAcc[r[Q.AID - 1]] = 1;
    queuedEmail[String(r[Q.EMAIL - 1]).toLowerCase()] = 1;
  });
  lt.conVals.forEach(r => { if (/^(queued|in sequence|replied)$/i.test(String(r[CON.STATUS - 1]))) activeAcc[String(r[CON.AID - 1]).trim()] = 1; });

  const fresh = lt.conVals.map((r, i) => ({ r, i }))
    .filter(o => /^new$/i.test(String(o.r[CON.STATUS - 1]).trim()) && String(o.r[CON.ID - 1]).trim())
    .sort((a, b) => (Number(a.r[CON.PRIORITY - 1]) || 9) - (Number(b.r[CON.PRIORITY - 1]) || 9) || a.i - b.i);
  const add = [];
  const load = {}; // active leads per sender, to split new ones evenly
  rows.forEach(r => { if (ACTIVE.indexOf(r[Q.STATUS - 1]) !== -1) { const s = findSender_(c.senders, r[Q.SENDER - 1]); if (s) load[s.first] = (load[s.first] || 0) + 1; } });
  fresh.forEach(({ r }) => {
    const cid = String(r[CON.ID - 1]).trim(), aid = String(r[CON.AID - 1]).trim();
    const email = String(r[CON.EMAIL - 1]).trim().toLowerCase();
    const a = lt.accounts[aid];
    const note = s => { if (String(r[CON.NOTE - 1]) !== s) ltSetContact_(lt, cid, { note: s }); };
    if (!a) return note('No account with ID ' + aid + ' in Accounts');
    if (['Lead', 'Contacted'].indexOf(a.status) === -1) return note('Account status is ' + (a.status || 'blank') + ': not cold-emailing');
    if (!a.vertical) return note('Account has no Vertical (V1, V2 or V3)');
    if (!email) return note('No email address: name used to greet the company inbox; reach by phone');
    if (activeAcc[aid]) return note('Waiting: another contact at this company is in sequence');
    if (queuedEmail[email]) return ltSetContact_(lt, cid, { status: 'Do not email', note: 'Already emailed from the engine' });
    if (isSuppressed_(email, a.name, lt.dnc)) return ltSetContact_(lt, cid, { status: 'Do not email', note: 'On Do Not Contact list' });
    if (/^invalid$/i.test(String(r[CON.CHECK - 1]))) return ltSetContact_(lt, cid, { status: 'Held', note: 'Email check says Invalid' });
    const casl = caslProblem_(email, r[CON.BASIS - 1], r[CON.SRC - 1]);
    if (casl) return ltSetContact_(lt, cid, { status: 'Held', note: casl });
    const line = String(r[CON.LINE - 1] || '').trim() || a.hook;
    // A company inbox (no first name) is addressed to the best named person at that company, if sourcing found one.
    let first = String(r[CON.FIRST - 1]).trim();
    if (!first) {
      const named = lt.conVals.filter(x => String(x[CON.AID - 1]).trim() === aid && String(x[CON.FIRST - 1]).trim())
        .sort((x, y) => (Number(x[CON.PRIORITY - 1]) || 9) - (Number(y[CON.PRIORITY - 1]) || 9))[0];
      if (named) first = String(named[CON.FIRST - 1]).trim();
    }
    const row = new Array(Q_HEADER.length).fill('');
    row[Q.CID - 1] = cid; row[Q.AID - 1] = aid; row[Q.CO - 1] = a.name; row[Q.FIRST - 1] = first;
    row[Q.EMAIL - 1] = email; row[Q.VERT - 1] = a.vertical; row[Q.AREA - 1] = a.area; row[Q.SCORE - 1] = a.score;
    row[Q.LINE - 1] = line; row[Q.STATUS - 1] = 'Needs approval'; row[Q.STEP - 1] = 0;
    row[Q.DOMAIN - 1] = email.split('@')[1] || ''; row[Q.UPDATED - 1] = new Date();
    const who = senderForAccount_(c.senders, a.owner, a.area, c.areaOwners, c.senderRule, load);
    row[Q.SENDER - 1] = who ? who.first : ''; if (who) load[who.first] = (load[who.first] || 0) + 1;
    add.push(row);
    activeAcc[aid] = 1; queuedEmail[email] = 1;
    ltSetContact_(lt, cid, { status: 'Queued', note: 'In engine queue (' + row[Q.SENDER - 1] + '), waiting for approval' });
  });
  if (add.length) qs.sh.getRange(qs.sh.getLastRow() + 1, 1, add.length, Q_HEADER.length).setValues(add);
  if (add.length) logEvent_('', '', 'import', '', '', '', add.length + ' contacts added to the Queue');
}

// ===================== PREVIEWS =====================
function refreshPreviews_(c) {
  const qs = queue_(), tpls = templates_(), counts = sendCounts_();
  let changed = false;
  qs.rows.forEach((r, i) => {
    if (['Needs approval', 'Approved', 'Held'].indexOf(r[Q.STATUS - 1]) === -1) return;
    const before = r.join('\u0001');
    buildRow_(r, c, tpls, counts);
    if (r.join('\u0001') !== before) { r[Q.UPDATED - 1] = new Date(); qs.sh.getRange(i + 2, 1, 1, Q_HEADER.length).setValues([r]); changed = true; }
  });
  return changed;
}
/** Fills Template, Line score, Preview, Why held and Status for an unsent Queue row (in place). */
function buildRow_(r, c, tpls, counts) {
  let tpl = tpls.find(t => t.id === r[Q.TPL - 1] && t.step === 1 && t.active);
  if (!tpl) tpl = pickTemplate_(tpls, r[Q.VERT - 1], 1, counts);
  const ls = lineScore_(r[Q.LINE - 1]);
  r[Q.LSCORE - 1] = ls;
  if (!tpl) { r[Q.TPL - 1] = ''; r[Q.PREVIEW - 1] = ''; r[Q.WHY - 1] = 'No active email 1 template for ' + r[Q.VERT - 1]; r[Q.STATUS - 1] = 'Held'; return; }
  r[Q.TPL - 1] = tpl.id;
  const msg = compose_(c, tpl, r, 1);
  const problems = emailProblems_(msg.subject, msg.body, msg.footer, { maxWords: c.maxWords, minLineScore: c.minLine, lineScore: ls, step: 1 });
  const mb = mailboxProblem_(c);
  if (mb && !c.testMode) problems.push(mb);
  if (!rowSender_(c, r)) problems.push('Sender column names nobody in Settings > Senders');
  const preview = 'Subject: ' + msg.subject + '\n\n' + msg.body + '\n\n' + msg.footer;
  if (r[Q.PREVIEW - 1] !== preview && r[Q.PREVIEW - 1]) r[Q.APPROVED - 1] = ''; // text changed: approve again
  r[Q.PREVIEW - 1] = preview;
  r[Q.WHY - 1] = problems.join('; ');
  r[Q.STATUS - 1] = problems.length ? 'Held' : (/^y$/i.test(String(r[Q.APPROVED - 1])) ? 'Approved' : 'Needs approval');
}
function compose_(c, tpl, r, step) {
  const company = String(r[Q.CO - 1] || '').trim();
  const cell = col => String(r[col - 1] || '').trim();
  const vert = String(r[Q.VERT - 1] || '').trim();
  const route = cell(Q.ROUTE) || fillTokens_(ROUTE_DEFAULTS[vert] || 'handles cleaning at {company}', { company });
  const data = Object.assign(greetingTokens_(cell(Q.FIRST), route), {
    company,
    personal_line: tidyLine_(r[Q.LINE - 1]),
    observation: tidyLine_(r[Q.LINE - 1]),
    bridge: sentence_(cell(Q.BRIDGE)),
    offer: clause_(cell(Q.OFFER)),
    ask: sentence_(cell(Q.ASK)),
    subject_hook: clause_(cell(Q.SUBJ)),
    route_to: clause_(route),
    area: areaPhrase_(r[Q.AREA - 1]),
  });
  const subject = tidySubject_(fillTokens_(tpl.subject, data));
  const body = fillTokens_(tpl.body, data).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return { subject, body, footer: footer_(c, rowSender_(c, r)) };
}

// ===================== SENDING =====================
function sendDue_(c, lt, now) {
  const tz = BRAND.timeZone;
  if (!isSendDay_(new Date(Utilities.formatDate(now, tz, "yyyy-MM-dd'T'12:00:00")), c.sendDays)) return;
  if (isSkipDate_(ymd_(now), c.skip)) return;
  const nowMin = Number(Utilities.formatDate(now, tz, 'H')) * 60 + Number(Utilities.formatDate(now, tz, 'm'));
  if (nowMin < c.winStart || nowMin >= c.winEnd) return;
  const mb = mailboxProblem_(c);
  if (mb && !c.testMode) { logOnce_('blocked', mb); return; }

  const qs = queue_(), rows = qs.rows, today = ymd_(now);
  if (!c.testMode) resetTestRows_(qs);
  const sentTodayRows = rows.filter(r => r[Q.LAST_AT - 1] instanceof Date && ymd_(r[Q.LAST_AT - 1]) === today);
  const firstsToday = sentTodayRows.filter(r => r[Q.FIRST_AT - 1] instanceof Date && ymd_(r[Q.FIRST_AT - 1]) === today).length;
  const fuToday = sentTodayRows.length - firstsToday;
  const props = PropertiesService.getScriptProperties();
  const liveDays = JSON.parse(props.getProperty('liveDays') || '[]');
  const daysBefore = liveDays.filter(d => d !== today).length;
  const firstCap = dailyCap_(daysBefore, { cap: c.cap, warmup: c.warmup, start: c.rampStart, step: c.rampStep });
  const fuCap = followupCap_(daysBefore, { start: c.fuStart, step: c.fuStep, max: c.fuMax });

  // Due follow-ups, oldest due date first, so a backlog clears in order.
  const due = rows.map((r, i) => ({ r, i })).filter(o => o.r[Q.STATUS - 1] === 'In sequence' &&
    Number(o.r[Q.STEP - 1]) < 1 + c.followups && toDate_(o.r[Q.NEXT - 1]) && toDate_(o.r[Q.NEXT - 1]) <= now)
    .sort((a, b) => toDate_(a.r[Q.NEXT - 1]) - toDate_(b.r[Q.NEXT - 1]));
  const split = dayPlan_({ firstCap, fuCap, total: c.totalMax, firstsToday, fuToday, fuDue: due.length });
  let allowance = pacedAllowance_(nowMin, c.winStart, c.winEnd, split.target, sentTodayRows.length, c.perRun);
  if (!allowance || MailApp.getRemainingDailyQuota() < 1) return;

  // Follow-ups first.
  for (const o of due.slice(0, Math.min(allowance, split.followups))) {
    if (sendFollowup_(c, lt, o.r, now)) { qs.sh.getRange(o.i + 2, 1, 1, Q_HEADER.length).setValues([o.r]); allowance--; }
  }
  if (allowance <= 0 || split.firsts <= 0) return markLiveDay_(c, today, liveDays);

  if (c.paused) return markLiveDay_(c, today, liveDays);
  if (healthTrip_(c, rows, now)) return markLiveDay_(c, today, liveDays);

  const cands = rows.map((r, i) => ({ r, i, id: r[Q.CID - 1], vertical: r[Q.VERT - 1], score: r[Q.SCORE - 1], area: r[Q.AREA - 1],
    accountId: r[Q.AID - 1], domain: r[Q.DOMAIN - 1] }))
    .filter(o => o.r[Q.STATUS - 1] === 'Approved' && /^y$/i.test(String(o.r[Q.APPROVED - 1])));
  const sentToday = sentTodayRows.map(r => ({ vertical: r[Q.VERT - 1], accountId: r[Q.AID - 1], domain: r[Q.DOMAIN - 1] }));
  const picks = orderFirsts_(cands, sentToday, Math.min(allowance, split.firsts));
  const tpls = templates_();
  for (const o of picks) {
    if (sendFirst_(c, lt, o.r, tpls, now)) qs.sh.getRange(o.i + 2, 1, 1, Q_HEADER.length).setValues([o.r]);
    else qs.sh.getRange(o.i + 2, 1, 1, Q_HEADER.length).setValues([o.r]);
  }
  markLiveDay_(c, today, liveDays);
}
/** Rows sent while Test mode was on only ever went to this mailbox: after going live, they start again from approval. */
function resetTestRows_(qs) {
  qs.rows.forEach((r, i) => {
    if (r[Q.STATUS - 1] !== 'In sequence' || String(r[Q.WHY - 1]).indexOf('Test mode') !== 0) return;
    [Q.STEP, Q.FIRST_AT, Q.LAST_AT, Q.NEXT, Q.THREAD, Q.MSG].forEach(col => { r[col - 1] = col === Q.STEP ? 0 : ''; });
    r[Q.APPROVED - 1] = ''; r[Q.STATUS - 1] = 'Needs approval'; r[Q.WHY - 1] = 'Was a test send: approve again to send for real';
    qs.sh.getRange(i + 2, 1, 1, Q_HEADER.length).setValues([r]);
  });
}
function markLiveDay_(c, today, liveDays) {
  if (c.testMode || liveDays.indexOf(today) !== -1) return;
  liveDays.push(today);
  PropertiesService.getScriptProperties().setProperty('liveDays', JSON.stringify(liveDays.slice(-60)));
}

/** Last checks right before sending. Returns '' or the reason to stop. */
function preSendProblem_(c, lt, r) {
  const email = String(r[Q.EMAIL - 1]).toLowerCase();
  const a = lt.accounts[r[Q.AID - 1]];
  if (isSuppressed_(email, r[Q.CO - 1], lt.dnc)) return 'On Do Not Contact list';
  if (a && ['Lead', 'Contacted'].indexOf(a.status) === -1) return 'Account moved to ' + a.status + ' in the Lead Tracker';
  return '';
}

function sendFirst_(c, lt, r, tpls, now) {
  const stop = preSendProblem_(c, lt, r);
  if (stop) { r[Q.STATUS - 1] = 'Finished'; r[Q.WHY - 1] = stop; ltSetContact_(lt, r[Q.CID - 1], { status: 'Do not email', note: stop }); return false; }
  const tpl = tpls.find(t => t.id === r[Q.TPL - 1]);
  const msg = tpl && compose_(c, tpl, r, 1);
  const preview = msg && ('Subject: ' + msg.subject + '\n\n' + msg.body + '\n\n' + msg.footer);
  if (!msg || preview !== r[Q.PREVIEW - 1]) { // something changed since approval: ask again
    r[Q.APPROVED - 1] = ''; r[Q.STATUS - 1] = 'Needs approval'; r[Q.WHY - 1] = 'Email changed after approval; please re-approve';
    return false;
  }
  const problems = emailProblems_(msg.subject, msg.body, msg.footer, { maxWords: c.maxWords, minLineScore: c.minLine, lineScore: lineScore_(r[Q.LINE - 1]), step: 1 });
  if (problems.length) { r[Q.STATUS - 1] = 'Held'; r[Q.WHY - 1] = problems.join('; '); return false; }
  const who = rowSender_(c, r), sp = senderProblem_(c, who);
  if (sp) { r[Q.STATUS - 1] = 'Held'; r[Q.WHY - 1] = sp; return false; }
  try {
    const to = c.testMode ? c.me : r[Q.EMAIL - 1];
    const subject = c.testMode ? '[TEST to ' + r[Q.EMAIL - 1] + '] ' + msg.subject : msg.subject;
    const opts = { name: who.name };
    if (who.email !== c.me) opts.from = who.email;
    const sent = GmailApp.createDraft(to, subject, msg.body + '\n\n' + msg.footer, opts).send();
    r[Q.SENDER - 1] = who.first;
    const at = new Date();
    r[Q.STEP - 1] = 1; r[Q.FIRST_AT - 1] = at; r[Q.LAST_AT - 1] = at;
    r[Q.THREAD - 1] = sent.getThread().getId(); r[Q.MSG - 1] = sent.getId();
    r[Q.NEXT - 1] = c.followups > 0 ? atWindowStart_(addBusinessDays_(at, c.gaps[0] || 4), c) : atWindowStart_(addBusinessDays_(at, 5), c);
    r[Q.STATUS - 1] = 'In sequence'; r[Q.WHY - 1] = c.testMode ? 'Test mode: sent to ' + c.me : ''; r[Q.UPDATED - 1] = at;
    bumpStat_(at, 'sent');
    logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'sent', 1, r[Q.TPL - 1], to, (c.testMode ? 'TEST | ' : '') + msg.subject, sent.getId());
    if (!c.testMode) {
      ltSetContact_(lt, r[Q.CID - 1], { status: 'In sequence', sent: 1, last: ymd_(at), next: ymd_(r[Q.NEXT - 1]), tpl: r[Q.TPL - 1], note: '' });
      const a = lt.accounts[r[Q.AID - 1]];
      ltSetAccount_(lt, r[Q.AID - 1], { status: a && a.status === 'Lead' ? 'Contacted' : undefined,
        next: 'Call business line (email 1 sent ' + ymd_(at) + ' to ' + (r[Q.FIRST - 1] || r[Q.EMAIL - 1]) + ')',
        nextDate: ymd_(addBusinessDays_(at, c.callAfter)) });
      ltTouch_(lt, { aid: r[Q.AID - 1], n: 1, summary: 'Email 1 (' + r[Q.TPL - 1] + '): ' + msg.subject, next: 'Follow-up email ' + ymd_(r[Q.NEXT - 1]),
        cid: r[Q.CID - 1], tpl: r[Q.TPL - 1], msg: sent.getId(), by: who.first });
    }
    Utilities.sleep(1000);
    return true;
  } catch (e) {
    r[Q.STATUS - 1] = 'Held'; r[Q.WHY - 1] = 'Send failed: ' + e.message;
    logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'error', 1, r[Q.TPL - 1], r[Q.EMAIL - 1], e.message, '');
    return false;
  }
}

function sendFollowup_(c, lt, r, now) {
  const stop = preSendProblem_(c, lt, r);
  if (stop) { finishRow_(c, lt, r, stop, 'Do not email'); return true; }
  const step = Number(r[Q.STEP - 1]) + 1;
  const tpl = pickTemplate_(templates_(), r[Q.VERT - 1], step, sendCounts_(), r[Q.TPL - 1]);
  if (!tpl) { finishRow_(c, lt, r, 'No email ' + step + ' template for ' + r[Q.VERT - 1], 'Finished'); return true; }
  const msg = compose_(c, tpl, r, step);
  const problems = emailProblems_('x', msg.body, msg.footer, { maxWords: c.maxWords, step });
  if (problems.length) { logOnce_('fu-held-' + r[Q.CID - 1], 'Follow-up held: ' + problems.join('; ')); return false; }
  try {
    const orig = GmailApp.getMessageById(r[Q.MSG - 1]);
    const to = c.testMode ? c.me : r[Q.EMAIL - 1];
    const who = rowSender_(c, r), sp = senderProblem_(c, who);
    if (sp) { logOnce_('fu-sender-' + r[Q.CID - 1], 'Follow-up held: ' + sp); return false; }
    const sentId = sendThreadedReply_(c, orig, to, msg.body + '\n\n' + msg.footer, who);
    const at = new Date();
    r[Q.STEP - 1] = step; r[Q.LAST_AT - 1] = at; r[Q.UPDATED - 1] = at;
    const more = step < 1 + c.followups;
    r[Q.NEXT - 1] = atWindowStart_(addBusinessDays_(at, more ? (c.gaps[step - 1] || 6) : 5), c); // after the last one: wait 5 days for a late reply
    bumpStat_(at, 'sent');
    logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'followup', step, tpl.id, to, c.testMode ? 'TEST' : '', sentId);
    if (!c.testMode) {
      ltSetContact_(lt, r[Q.CID - 1], { sent: step, last: ymd_(at), next: more ? ymd_(r[Q.NEXT - 1]) : '' });
      ltTouch_(lt, { aid: r[Q.AID - 1], n: step, summary: 'Email ' + step + ' (' + tpl.id + '): follow-up in same thread',
        next: more ? 'Follow-up email ' + ymd_(r[Q.NEXT - 1]) : 'Sequence ends ' + ymd_(r[Q.NEXT - 1]) + ' if no reply',
        cid: r[Q.CID - 1], tpl: tpl.id, msg: sentId, by: who.first });
    }
    Utilities.sleep(1000);
    return true;
  } catch (e) {
    logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'error', step, tpl.id, r[Q.EMAIL - 1], 'Follow-up failed: ' + e.message, '');
    return false;
  }
}

/** Plain-text reply in the same Gmail thread as the first email (needs the Gmail advanced service). */
function sendThreadedReply_(c, orig, to, text, who) {
  who = who || { name: c.senderName, email: c.me };
  const raw0 = orig.getRawContent();
  const m = raw0.match(/^Message-ID:\s*(<[^>\r\n]+>)/im);
  const subject = orig.getSubject().replace(/^\[TEST to [^\]]+\]\s*/, '');
  const reSubject = (c.testMode ? '[TEST to ' + to + '] ' : '') + (/^re:/i.test(subject) ? subject : 'Re: ' + subject);
  const enc = s => /^[\x00-\x7F]*$/.test(s) ? s : '=?UTF-8?B?' + Utilities.base64Encode(s, Utilities.Charset.UTF_8) + '?=';
  const headers = ['From: ' + enc(who.name) + ' <' + who.email + '>', 'To: ' + to, 'Subject: ' + enc(reSubject),
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64'];
  if (m) { headers.push('In-Reply-To: ' + m[1]); headers.push('References: ' + m[1]); }
  const raw = headers.join('\r\n') + '\r\n\r\n' + Utilities.base64Encode(text, Utilities.Charset.UTF_8);
  const res = Gmail.Users.Messages.send({ raw: Utilities.base64EncodeWebSafe(raw), threadId: orig.getThread().getId() }, 'me');
  return res.id;
}

function atWindowStart_(d, c) {
  const x = new Date(d.getTime());
  x.setHours(Math.floor(c.winStart / 60), c.winStart % 60, 0, 0);
  return x;
}

// ===================== INBOX: REPLIES, UNSUBSCRIBES, BOUNCES =====================
function checkInbox_(c, lt, now) {
  const qs = queue_();
  const byThread = {}, byEmail = {};
  qs.rows.forEach((r, i) => {
    if (r[Q.THREAD - 1]) byThread[r[Q.THREAD - 1]] = i;
    if (r[Q.EMAIL - 1]) byEmail[String(r[Q.EMAIL - 1]).toLowerCase()] = i;
  });
  const props = PropertiesService.getScriptProperties();
  const seen = JSON.parse(props.getProperty('seenMsgs') || '{}');
  const threads = GmailApp.search('newer_than:4d -in:sent -in:drafts', 0, 100);
  const dirty = {};
  threads.forEach(th => th.getMessages().forEach(msg => {
    const id = msg.getId();
    if (seen[id]) return;
    seen[id] = Date.now();
    const from = String(msg.getFrom() || '');
    if (c.myAddresses.some(a => from.toLowerCase().indexOf(a) !== -1)) return;
    const body = msg.getPlainBody() || '';
    const kind = classifyReply_(from, msg.getSubject(), body);
    let i = byThread[th.getId()];
    if (kind === 'bounce') {
      const am = body.match(/Final-Recipient:\s*rfc822;\s*([^\s]+)/i) || body.match(/delivered to\s+([^\s]+@[^\s]+?)\s+because/i) ||
                 body.match(/([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/);
      const addr = am ? am[1].toLowerCase().replace(/[<>]/g, '') : '';
      if (i === undefined && addr) i = byEmail[addr];
      if (i === undefined) return;
      const reasonM = body.match(/(5\.\d\.\d[^\n]{0,80}|4\.\d\.\d[^\n]{0,80})/);
      const reason = reasonM ? reasonM[1].trim() : 'Address not found';
      const cls = classifyBounce_(reason);
      const r = qs.rows[i];
      logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'bounce-' + cls, r[Q.STEP - 1], r[Q.TPL - 1], addr, reason, id);
      if (cls === 'soft') return;
      bumpStat_(now, 'hard');
      r[Q.STATUS - 1] = 'Bounced'; r[Q.REPLY - 1] = reason; r[Q.NEXT - 1] = ''; dirty[i] = 1;
      if (!c.testMode) {
        ltSetContact_(lt, r[Q.CID - 1], { status: 'Bounced', check: 'Invalid', next: '', note: 'Bounced: ' + reason });
        ltTouch_(lt, { aid: r[Q.AID - 1], n: r[Q.STEP - 1], summary: 'Email bounced: ' + reason, outcome: 'Bounced', next: 'Find another contact', cid: r[Q.CID - 1] });
      }
      return;
    }
    const sender = (from.match(/<([^>]+)>/) || [, from])[1].toLowerCase().trim();
    if (i === undefined) i = byEmail[sender];
    if (i === undefined) return;
    const r = qs.rows[i];
    if (['In sequence', 'Finished', 'Approved', 'Needs approval'].indexOf(r[Q.STATUS - 1]) === -1 && kind !== 'unsubscribe') return;
    const snippet = body.split(/\n>|\nOn .+wrote:/)[0].replace(/\s+/g, ' ').trim().slice(0, 300);
    if (kind === 'auto-reply') { logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'auto-reply', r[Q.STEP - 1], r[Q.TPL - 1], sender, snippet.slice(0, 120), id); return; }
    if (kind === 'unsubscribe') {
      r[Q.STATUS - 1] = 'Unsubscribed'; r[Q.REPLY - 1] = snippet; r[Q.NEXT - 1] = ''; dirty[i] = 1;
      ltAddDnc_(lt, r[Q.CO - 1], r[Q.EMAIL - 1], 'Unsubscribed by email reply ' + ymd_(now));
      ltSetContact_(lt, r[Q.CID - 1], { status: 'Unsubscribed', next: '', note: 'Unsubscribed ' + ymd_(now) });
      ltTouch_(lt, { aid: r[Q.AID - 1], n: r[Q.STEP - 1], summary: 'Asked to unsubscribe: "' + snippet.slice(0, 80) + '"', outcome: 'Unsubscribe', next: 'None: on Do Not Contact', cid: r[Q.CID - 1] });
      ltSetAccount_(lt, r[Q.AID - 1], { next: 'Contact unsubscribed: do not email them again', nextDate: '' });
      logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'unsubscribe', r[Q.STEP - 1], r[Q.TPL - 1], sender, snippet.slice(0, 120), id);
      GmailApp.getUserLabelByName(BRAND.shortName + '/Unsubscribed') || GmailApp.createLabel(BRAND.shortName + '/Unsubscribed');
      th.addLabel(GmailApp.getUserLabelByName(BRAND.shortName + '/Unsubscribed'));
      return;
    }
    r[Q.STATUS - 1] = 'Replied'; r[Q.REPLY - 1] = snippet; r[Q.NEXT - 1] = ''; dirty[i] = 1;
    ltSetContact_(lt, r[Q.CID - 1], { status: 'Replied', next: '', note: 'Replied ' + ymd_(now) + ': engine stopped; ' + (r[Q.SENDER - 1] || 'a person') + ' takes over in the outreach inbox' });
    ltSetAccount_(lt, r[Q.AID - 1], { next: 'REPLY from ' + (r[Q.FIRST - 1] || sender) + ' to ' + (r[Q.SENDER - 1] || 'us') + ': ' + (r[Q.SENDER - 1] || 'we') + ' answers it by hand, then sets Status (Prospect, Lost...)', nextDate: ymd_(now) });
    ltTouch_(lt, { aid: r[Q.AID - 1], n: r[Q.STEP - 1], summary: 'Reply: "' + snippet.slice(0, 120) + '"', outcome: 'Replied - needs review', next: 'Answer the reply', cid: r[Q.CID - 1] });
    logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'reply', r[Q.STEP - 1], r[Q.TPL - 1], sender, snippet.slice(0, 120), id);
    (GmailApp.getUserLabelByName(BRAND.shortName + '/Replied') || GmailApp.createLabel(BRAND.shortName + '/Replied'));
    th.addLabel(GmailApp.getUserLabelByName(BRAND.shortName + '/Replied'));
    if (r[Q.SENDER - 1]) { const ln = BRAND.shortName + '/Replied/' + r[Q.SENDER - 1]; th.addLabel(GmailApp.getUserLabelByName(ln) || GmailApp.createLabel(ln)); }
  }));
  Object.keys(dirty).forEach(i => { qs.rows[i][Q.UPDATED - 1] = now; qs.sh.getRange(Number(i) + 2, 1, 1, Q_HEADER.length).setValues([qs.rows[i]]); });
  const cutoff = Date.now() - 8 * 86400000;
  Object.keys(seen).forEach(k => { if (seen[k] < cutoff) delete seen[k]; });
  props.setProperty('seenMsgs', JSON.stringify(seen));
}

/** Sequences with every email sent and no reply after the last wait: finish them and free the account. */
function finishSequences_(c, lt, now) {
  const qs = queue_();
  qs.rows.forEach((r, i) => {
    if (r[Q.STATUS - 1] !== 'In sequence') return;
    if (Number(r[Q.STEP - 1]) < 1 + c.followups) return;
    const due = toDate_(r[Q.NEXT - 1]);
    if (!due || due > now) return;
    finishRow_(c, lt, r, 'No reply after ' + r[Q.STEP - 1] + ' emails', 'Finished');
    qs.sh.getRange(i + 2, 1, 1, Q_HEADER.length).setValues([r]);
  });
}
function finishRow_(c, lt, r, why, ltStatus) {
  r[Q.STATUS - 1] = 'Finished'; r[Q.WHY - 1] = why; r[Q.NEXT - 1] = ''; r[Q.UPDATED - 1] = new Date();
  logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'finished', r[Q.STEP - 1], r[Q.TPL - 1], r[Q.EMAIL - 1], why, '');
  if (c.testMode) return;
  ltSetContact_(lt, r[Q.CID - 1], { status: ltStatus, next: '', note: why });
  if (ltStatus === 'Finished') ltSetAccount_(lt, r[Q.AID - 1], { next: 'Email sequence done, no reply: call, or add another contact', nextDate: ymd_(new Date()) });
}

// ===================== HEALTH =====================
function healthTrip_(c, rows, now) {
  const s = stats_(now), y = stats_(new Date(now.getTime() - 86400000));
  if (!breakerTripped_(s.sent + y.sent, s.hard + y.hard, {})) return false;
  if (c.testMode) return false;
  setSetting_('Sending paused', 'Yes');
  const detail = (s.hard + y.hard) + ' hard bounces in ' + (s.sent + y.sent) + ' emails over about a day. First emails paused.';
  logEvent_('', '', 'paused', '', '', '', detail, '');
  try {
    MailApp.sendEmail(c.alertTo || c.me, BRAND.shortName + ' outreach PAUSED: too many bounces',
      detail + '\n\nFollow-ups and reply checks keep running. Check the Event Log and the email sources of the bounced contacts, then use Outreach > Resume sending.');
  } catch (e) {}
  return true;
}
function stats_(d) { return JSON.parse(PropertiesService.getScriptProperties().getProperty('stats:' + ymd_(d)) || '{"sent":0,"hard":0}'); }
function bumpStat_(d, k) {
  const p = PropertiesService.getScriptProperties(), key = 'stats:' + ymd_(d);
  const s = JSON.parse(p.getProperty(key) || '{"sent":0,"hard":0}');
  s[k] = (s[k] || 0) + 1;
  p.setProperty(key, JSON.stringify(s));
}

// ===================== DASHBOARD =====================
function writeDashboard() {
  const c = cfg_(), rows = queue_().rows, now = new Date(), today = ymd_(now);
  const liveDays = JSON.parse(PropertiesService.getScriptProperties().getProperty('liveDays') || '[]');
  const daysBefore = liveDays.filter(d => d !== today).length;
  const cap = dailyCap_(daysBefore, { cap: c.cap, warmup: c.warmup, start: c.rampStart, step: c.rampStep });
  const fuCap = followupCap_(daysBefore, { start: c.fuStart, step: c.fuStep, max: c.fuMax });
  const count = st => rows.filter(r => r[Q.STATUS - 1] === st).length;
  const todayRows = rows.filter(r => r[Q.LAST_AT - 1] instanceof Date && ymd_(r[Q.LAST_AT - 1]) === today);
  const sentToday = todayRows.filter(r => r[Q.FIRST_AT - 1] instanceof Date && ymd_(r[Q.FIRST_AT - 1]) === today).length;
  const fuSentToday = todayRows.length - sentToday;
  const fuWaiting = rows.filter(r => r[Q.STATUS - 1] === 'In sequence' && Number(r[Q.STEP - 1]) < 1 + c.followups &&
    toDate_(r[Q.NEXT - 1]) && toDate_(r[Q.NEXT - 1]) <= now).length;
  const out = [
    [BRAND.shortName + ' Outreach Engine', 'Updated ' + Utilities.formatDate(now, BRAND.timeZone, 'EEE MMM d, HH:mm'), ''],
    ['Mode', c.testMode ? 'TEST (everything goes to ' + c.me + ')' : 'Live', ''],
    ['Mailbox check', mailboxProblem_(c) || 'OK', ''],
    ['Sending paused', c.paused ? 'YES: see Event Log, then Outreach > Resume' : 'No', ''],
    ['Autopilot', ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'runEngine') ? 'On' : 'Off', ''],
    ['Sent today', sentToday + ' of ' + cap, c.warmup && cap < c.cap ? 'First emails. Warm-up ramp: cap rises each sending day' : 'First emails'],
    ['Follow-ups today', fuSentToday + ' of ' + fuCap, fuWaiting ? fuWaiting + ' due and waiting' : 'None waiting'],
    ['', '', ''],
    ['Queue', 'Contacts', ''],
  ];
  ['Needs approval', 'Approved', 'Held', 'In sequence', 'Replied', 'Bounced', 'Unsubscribed', 'Finished'].forEach(s => out.push(['   ' + s, count(s), '']));
  const held = {};
  rows.filter(r => r[Q.STATUS - 1] === 'Held').forEach(r => String(r[Q.WHY - 1]).split('; ').forEach(w => { held[w] = (held[w] || 0) + 1; }));
  out.push(['', '', ''], ['Why emails are held', 'Contacts', '']);
  Object.keys(held).length ? Object.keys(held).forEach(k => out.push(['   ' + k, held[k], ''])) : out.push(['   Nothing held', '', '']);
  const rate = key => {
    const g = {};
    rows.filter(r => Number(r[Q.STEP - 1]) > 0).forEach(r => {
      const k = key(r) || '(none)'; g[k] = g[k] || { sent: 0, rep: 0, bnc: 0 };
      g[k].sent++; if (r[Q.STATUS - 1] === 'Replied') g[k].rep++; if (r[Q.STATUS - 1] === 'Bounced') g[k].bnc++;
    });
    return g;
  };
  [['By sender', r => r[Q.SENDER - 1]], ['By vertical', r => r[Q.VERT - 1]], ['By template', r => r[Q.TPL - 1]], ['By area', r => r[Q.AREA - 1]]].forEach(([title, fn]) => {
    out.push(['', '', ''], [title, 'Replied / emailed', 'Reply rate (bounces)']);
    const g = rate(fn);
    Object.keys(g).sort().forEach(k => out.push(['   ' + k, g[k].rep + ' / ' + g[k].sent, (g[k].sent ? Math.round(100 * g[k].rep / g[k].sent) : 0) + '% (' + g[k].bnc + ')']));
  });
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.DASH);
  sh.clear();
  sh.getRange(1, 1, out.length, 3).setValues(out);
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  sh.setColumnWidth(1, 300); sh.setColumnWidth(2, 260); sh.setColumnWidth(3, 300);
}

// ===================== HELPERS =====================
function queue_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.QUEUE);
  if (sh.getMaxColumns() < Q_HEADER.length) sh.insertColumnsAfter(sh.getMaxColumns(), Q_HEADER.length - sh.getMaxColumns());
  if (String(sh.getRange(1, Q_HEADER.length).getValue()) !== Q_HEADER[Q_HEADER.length - 1]) {
    sh.getRange(1, Q.SUBJ, 1, Q_HEADER.length - Q.SUBJ + 1).setValues([Q_HEADER.slice(Q.SUBJ - 1)]).setFontWeight('bold').setBackground('#d9eaf3');
  }
  const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, Q_HEADER.length).getValues() : [];
  return { sh, rows };
}
function templates_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.TPL);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().filter(r => r[0]).map(r => ({
    id: String(r[0]).trim(), vertical: verticalKey_(r[1]), step: Number(r[2]) || 1, subject: String(r[3] || ''),
    body: String(r[4] || ''), active: /^y/i.test(String(r[5])) }));
}
function sendCounts_() {
  const n = {};
  queue_().rows.forEach(r => { if (Number(r[Q.STEP - 1]) > 0) n[r[Q.TPL - 1]] = (n[r[Q.TPL - 1]] || 0) + 1; });
  return n;
}
function logEvent_(cid, aid, type, step, tpl, to, detail, msgId) {
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(TABS.LOG);
    sh.appendRow([new Date(), cid || '', aid || '', type, step === undefined ? '' : step, tpl || '', to || '', detail || '', msgId || '']);
  } catch (e) { /* logging never stops sending */ }
}
function logOnce_(key, detail) {
  const p = PropertiesService.getScriptProperties(), k = 'once:' + key + ':' + ymd_(new Date());
  if (p.getProperty(k)) return;
  p.setProperty(k, '1');
  logEvent_('', '', 'blocked', '', '', '', detail, '');
}
function ymd_(d) { return d instanceof Date ? Utilities.formatDate(d, BRAND.timeZone, 'yyyy-MM-dd') : String(d || ''); }
function toDate_(v) {
  if (v instanceof Date) return v;
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

// Text for the "Outreach Guide" tab lives in config/brand.js.
const START_TEXT = BRAND.guideText;
