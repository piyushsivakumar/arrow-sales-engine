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
