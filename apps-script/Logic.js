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
 * True when a contact is a named person at their own address (a decision maker), false for a shared mailbox (info@, rentals@).
 * o: {first, last, title, role, email}. A shared address is never direct, even when we know a name to greet.
 */
const SHARED_MAILBOX = ('info|information|hello|hi|contact|contactus|admin|administration|office|headoffice|reception|frontdesk|support|service|services|' +
  'customerservice|clientservices|care|help|sales|marketing|media|mediarelations|press|inquiries|enquiries|inquiry|mail|email|team|' +
  'rent|rentals|rental|leasing|lease|bookings?|reservations?|guests?|guestservices|concierge|host|hosting|stay|stays|' +
  'manage|manager|management|propertymanager|propman|pm|ops|operations|accounts|accounting|billing|careers|jobs|hr|privacy|noreply|no-reply').split('|');
const SHARED_MAILBOX_RE = new RegExp('^(' + SHARED_MAILBOX.join('|') + ')([._-].*|\\d*)$', 'i');
function isDirectContact_(o) {
  const local = String((o && o.email) || '').trim().split('@')[0];
  if (!local || SHARED_MAILBOX_RE.test(local)) return false;
  const v = k => String(o[k] || '').trim();
  if (!v('first') && !v('last')) return false;
  return !/generic|inbox/i.test(v('role')) || !!v('title'); // marked as an inbox: only direct if we also know the person's title
}

/**
 * Order first emails for today. Decision makers go before shared mailboxes when decisionMakersFirst is on in the brand config.
 * Within each group: balances the three verticals (the one with fewest sends today goes next),
 * then higher account score, then denser area. Never two emails to the same account or domain in a day.
 * cands: [{id, vertical, score, area, accountId, domain, direct}]; sentToday: [{vertical, accountId, domain}]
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
    const open = pool.filter(c => !taken.has(c) && !(c.accountId && usedAcc[c.accountId]) && !(c.domain && usedDom[c.domain]));
    if (!open.length) break;
    const people = CFG_.decisionMakersFirst ? open.filter(c => c.direct) : [];
    const ok = people.length ? people : open;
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
/** Phone for a sender. phones = { 'piyush': '437-...', 'kiran': '705-...' }; "Kiran" also matches the alias kiran@. */
function senderPhone_(phones, s) {
  const key = Object.keys(phones || {}).find(k => findSender_([s], k));
  return key ? phones[key] : '';
}
/** The signature and legal lines under every email. Phone and contact email are left out when blank. */
function footerText_(c, s, company) {
  const reach = [senderPhone_(c.senderPhones, s), c.contactEmail].filter(Boolean).join(' | ');
  return '--\n' + s.name + '\n' + company + ' | ' + c.website + '\n' + (reach ? reach + '\n' : '') + (c.address || '[mailing address]') +
    '\nIf you would rather not hear from me, just reply and say so.';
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


// ===================== TEXTS (SMS) AND THE OUTREACH WATERFALL =====================
// Settings for texts come from the "Outreach Settings" tab; Arrow's starting values are in config/texts.js.

/** Any North American number -> "+1XXXXXXXXXX". Anything else -> ''. */
function normPhone_(v) {
  let d = String(v === undefined || v === null ? '' : v).replace(/[^\d]/g, '');
  if (d.length === 11 && d.charAt(0) === '1') d = d.slice(1);
  if (d.length !== 10 || /^[01]/.test(d) || /^\d{3}[01]/.test(d)) return '';
  return '+1' + d;
}
/** Toll-free area codes can't be told apart from their prefix by a lookup, but they are never texted. */
function isTollFree_(phone) { return /^\+1(800|833|844|855|866|877|888)/.test(normPhone_(phone)); }

/**
 * Line type from a lookup answer. Returns Mobile | Landline | VoIP | Toll-free | Unknown.
 * Understands Veriphone ({phone_type, carrier}) and Twilio Line Type Intelligence ({line_type_intelligence: {type}}).
 * mobileCarriers: carrier-name patterns that only sell mobile service (used when the lookup can't say).
 */
function lineTypeFrom_(resp, mobileCarriers) {
  const r = resp || {};
  const lti = r.line_type_intelligence || {};
  const t = String(lti.type || r.phone_type || r.type || '').toLowerCase().replace(/[\s-]/g, '_');
  if (/toll_?free|tollfree/.test(t)) return 'Toll-free';
  if (/^mobile$|^wireless$|^cellular$/.test(t)) return 'Mobile';
  if (/voip/.test(t)) return /nonfixed/.test(t) ? 'Mobile' : 'VoIP'; // non-fixed VoIP (e.g. app numbers) can take texts
  if (/^(fixed_line|landline|fixedline)$/.test(t)) return 'Landline';
  const carrier = String(lti.carrier_name || r.carrier || '').toLowerCase();
  if (carrier && (mobileCarriers || []).some(p => new RegExp(p, 'i').test(carrier))) return 'Mobile';
  return 'Unknown';
}

/** 'stop' | 'wrong-number' | 'reply' for an incoming text. */
function classifyText_(body) {
  const t = String(body || '').toLowerCase().trim();
  if (/^(stop|stopall|stop all|unsubscribe|cancel|end|quit|remove|opt ?out)\b[.!]*$/.test(t) ||
      /\b(remove me|take me off|stop (texting|messaging|contacting)|don'?t (text|message|contact)|do not (text|message|contact)|no more (texts|messages)|leave me alone|lose this number)\b/.test(t)) return 'stop';
  if (/\b(wrong number|wrong person|not (me|him|her)|who is this\?? wrong|no one by that name)\b/.test(t)) return 'wrong-number';
  return 'reply';
}

/** GSM text = 160 characters per text, 153 per part when longer; anything else (emoji, curly quotes) = 70 / 67. */
function smsSegments_(text) {
  const s = String(text || '');
  const gsm = /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅå_ÆæßÉ!"#%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\\[~\]|€]*$/.test(s);
  const one = gsm ? 160 : 70, part = gsm ? 153 : 67;
  return s.length <= one ? 1 : Math.ceil(s.length / part);
}
/** Curly quotes and dashes make a text cost double: swap them for plain ones. */
function plainText_(s) {
  return String(s || '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...').replace(/[ \t]+/g, ' ').replace(/ *\n */g, ' ').trim();
}

/**
 * Problems with a text before it can be approved or sent ([] = OK).
 * opts: {maxChars, company, step}. CASL: every text names the business and has a way to opt out.
 */
function textProblems_(text, opts) {
  const o = Object.assign({ maxChars: 300, company: CFG_.company, step: 1 }, opts || {});
  const s = String(text || ''), out = [];
  if (!s.trim()) return ['text is empty'];
  if (/\[[^\]]*\]|\{[a-z_]+\}/i.test(s)) out.push('a [placeholder] is still in the text');
  if (s.length > o.maxChars) out.push(s.length + ' characters (max ' + o.maxChars + ')');
  if (s.toLowerCase().indexOf(String(o.company).toLowerCase()) === -1) out.push('text must name ' + o.company);
  if (!/\bSTOP\b/.test(s)) out.push('text must say how to opt out (STOP)');
  if (linkCount_(s) > 1) out.push(linkCount_(s) + ' links (max 1)');
  if (/<[a-z][^>]*>/i.test(s)) out.push('HTML found');
  return out;
}

/** Text templates: [{id, vertical, segment, step, body, active}]. Exact vertical+segment first, then blank = any. */
function pickTextTemplate_(templates, vertical, segment, step) {
  const pool = (templates || []).filter(t => t.active && Number(t.step) === Number(step));
  const v = verticalKey_(vertical), sg = String(segment || '').toLowerCase();
  const fits = t => (!t.vertical || verticalKey_(t.vertical) === v) && (!t.segment || t.segment.toLowerCase() === sg);
  const score = t => (t.vertical ? 2 : 0) + (t.segment ? 1 : 0);
  return pool.filter(fits).sort((a, b) => score(b) - score(a))[0] || null;
}

/** Phone on the Do Not Contact list (column Phone), or the company blocked as a whole. dnc: [{company, email, phone}] */
function isPhoneSuppressed_(phone, company, dnc) {
  const p = normPhone_(phone), co = normCo_(company);
  return (dnc || []).some(d => {
    if (d.phone && normPhone_(d.phone) === p && p) return true;
    return !d.email && !d.phone && !!co && normCo_(d.company) === co;
  });
}

const CALL_RETRY_OUTCOMES = ['No answer', 'Voicemail', 'Call back later'];
const CALL_OUTCOMES = ['Interested', 'Not interested', 'Call back later', 'Voicemail', 'No answer', 'Wrong number', 'Asked not to contact'];

/**
 * THE WATERFALL. Decides the next touch for one phone number.
 * Email and text are first-touch channels; calls come after them (cold) or straight away (hot).
 * s: { lineType, email: {status, firstAt, lastAt} or null, textsSent, lastTextAt, callsMade, lastCallAt, lastCallOutcome,
 *      replied, optedOut, accountStatus, hot }
 * cfg: { textAfterEmail, text2GapEmail, text2GapNoEmail, callAfter, call2Gap, retryDays, maxTexts, maxCalls }
 * Returns { action: 'text'|'call'|'wait'|'stop'|'finish', step, due (Date|null), why }
 */
function nextTouch_(s, cfg, now) {
  const c = Object.assign({ textAfterEmail: 1, text2GapEmail: 5, text2GapNoEmail: 4, callAfter: 2, call2Gap: 5, retryDays: 90, maxTexts: 2, maxCalls: 2 }, cfg || {});
  const texts = Number(s.textsSent) || 0, calls = Number(s.callsMade) || 0;
  const em = s.email || null;
  const emStatus = em ? String(em.status || '') : '';
  const live = ['Lead', 'Contacted', ''];
  if (s.optedOut) return { action: 'stop', why: 'Opted out' };
  if (s.hot && calls === 0) return { action: 'call', step: 1, due: now, why: 'Hot lead: call within the hour', hot: true };
  if (s.replied) return { action: 'stop', why: 'Replied: a person takes over' };
  if (live.indexOf(String(s.accountStatus || '')) === -1) return { action: 'stop', why: 'Account is ' + s.accountStatus };
  if (['Replied', 'Unsubscribed'].indexOf(emStatus) !== -1) return { action: 'stop', why: emStatus === 'Replied' ? 'Replied by email: a person takes over' : 'Unsubscribed by email' };

  const emailWaiting = ['Needs approval', 'Approved'].indexOf(emStatus) !== -1 && !em.firstAt;
  const emailRunning = emStatus === 'In sequence';
  const emailFirst = em && em.firstAt ? toDateL_(em.firstAt) : null;
  const lineType = String(s.lineType || '');
  if (!lineType || /^not checked$/i.test(lineType)) return { action: 'wait', why: 'Needs line check' };
  // Unknown (lookup could not tell, or a text failed) is treated like a landline: calls only.
  const mobile = lineType === 'Mobile';

  if (mobile && texts < c.maxTexts) {
    if (texts === 0) {
      if (emailFirst) return { action: 'text', step: 1, due: addBusinessDays_(emailFirst, c.textAfterEmail), why: 'Text 1, the business day after email 1' };
      if (emailWaiting) return { action: 'wait', why: 'Waiting for email 1 to go out first' };
      return { action: 'text', step: 1, due: now, why: 'Text 1 (first touch: no email for this contact)' };
    }
    const gap = emailFirst ? c.text2GapEmail : c.text2GapNoEmail;
    return { action: 'text', step: 2, due: addBusinessDays_(toDateL_(s.lastTextAt) || now, gap), why: 'Text 2 (follow-up)' };
  }
  if (emailWaiting || emailRunning) return { action: 'wait', why: 'Email sequence still running' };

  if (calls < c.maxCalls) {
    if (calls === 0) {
      const last = [toDateL_(s.lastTextAt), em && em.lastAt ? toDateL_(em.lastAt) : null].filter(Boolean).sort((a, b) => b - a)[0];
      return { action: 'call', step: 1, due: last ? addBusinessDays_(last, c.callAfter) : now,
        why: last ? 'Call 1: no reply to email or text' : 'Call 1 (first touch: no mobile and no email)' };
    }
    if (CALL_RETRY_OUTCOMES.indexOf(String(s.lastCallOutcome || '')) !== -1)
      return { action: 'call', step: 2, due: addBusinessDays_(toDateL_(s.lastCallAt) || now, c.call2Gap), why: 'Call 2: ' + s.lastCallOutcome + ' last time' };
    if (!s.lastCallOutcome) return { action: 'wait', why: 'Waiting for the outcome of call ' + calls };
  }
  const retry = new Date((toDateL_(s.lastCallAt) || toDateL_(s.lastTextAt) || now).getTime() + c.retryDays * 86400000);
  return { action: 'finish', due: retry, why: 'No response on any channel: try again with a new angle after ' + ymdL_(retry) };
}
function toDateL_(v) { if (v instanceof Date) return v; if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d; }
function ymdL_(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }

/** What a call outcome means for the lead. */
function callOutcomeEffect_(outcome) {
  switch (String(outcome || '')) {
    case 'Interested': return { stop: true, accountStatus: 'Prospect', next: 'Interested on the phone: book a meeting' };
    case 'Not interested': return { stop: true, next: 'Not interested on the phone' };
    case 'Asked not to contact': return { stop: true, dnc: true, next: 'Asked not to be contacted: on Do Not Contact' };
    case 'Wrong number': return { stop: true, wrongNumber: true, next: 'Wrong number: find another contact' };
    default: return { stop: false };
  }
}

if (typeof module !== 'undefined') module.exports = {
  parseSenders_, findSender_, pickSender_, parseAreaOwners_, senderForAccount_, senderPhone_, footerText_,
  verticalKey_, areaPhrase_, areaRank_, caslProblem_, isSuppressed_, lineScore_, tidyLine_, fillTokens_,
  clause_, sentence_, greetingTokens_, tidySubject_,
  pickTemplate_, wordCount_, linkCount_, emailProblems_, classifyReply_, classifyBounce_, dailyCap_,
  pacedAllowance_, followupCap_, dayPlan_, addBusinessDays_, isSendDay_, isSkipDate_, isDirectContact_, orderFirsts_, breakerTripped_,
  normPhone_, isTollFree_, lineTypeFrom_, classifyText_, smsSegments_, plainText_, textProblems_, pickTextTemplate_,
  isPhoneSuppressed_, nextTouch_, callOutcomeEffect_, CALL_OUTCOMES, CALL_RETRY_OUTCOMES,
};
