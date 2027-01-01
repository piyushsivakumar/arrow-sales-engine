// Run: node tests/logic.test.js   (from the repo root)
const assert = require('assert');
const L = require('../apps-script/Logic.js');
const { DEFAULT_TEMPLATES } = require('../config/templates.js');
let n = 0; const t = (name, fn) => { fn(); n++; };

t('Arrow ramp: 10 on day 1, then +2 each sending day, capped at Daily cap', () => {
  const { BRAND } = require('../config/brand.js');
  const cfg = { cap: 35, warmup: true, start: BRAND.settings['Ramp start per day'][0], step: BRAND.settings['Ramp increase per day'][0] };
  assert.deepEqual([0, 1, 2, 3].map(d => L.dailyCap_(d, cfg)), [10, 12, 14, 16]);
  assert.equal(L.dailyCap_(20, cfg), 35);
});
t('vertical key', () => { assert.equal(L.verticalKey_('V1 STR/MTR managers'), 'V1'); assert.equal(L.verticalKey_('V3 Condo'), 'V3'); assert.equal(L.verticalKey_(''), ''); });
t('area phrase', () => { assert.equal(L.areaPhrase_('Multi-area GTA'), 'the GTA'); assert.equal(L.areaPhrase_('Downtown Toronto'), 'downtown Toronto'); assert.equal(L.areaPhrase_('Muskoka'), 'Muskoka'); assert.equal(L.areaPhrase_(''), 'the GTA'); });
t('area rank: Barrie first, then cottage, then downtown, then wider GTA (Piyush 2026-12-18)', () => {
  const order = ['Lake Simcoe', 'Blue Mountains/Collingwood', 'Muskoka', 'Downtown Toronto', 'North York', 'Vaughan', 'Multi-area GTA'];
  for (let i = 1; i < order.length; i++) assert(L.areaRank_(order[i - 1]) < L.areaRank_(order[i]), order[i - 1] + ' before ' + order[i]);
  assert(L.areaRank_('Toronto, outside hot spots') < L.areaRank_('Outside target'));
});
t('send order: area first, then score', () => {
  const c = (id, area, score) => ({ id, area, score, vertical: 'V1', accountId: id, domain: id });
  const picks = L.orderFirsts_([c('a', 'Downtown Toronto', 90), c('b', 'Lake Simcoe', 40), c('d', 'Lake Simcoe', 60), c('e', 'Muskoka', 99)], [], 4);
  assert.deepEqual(picks.map(p => p.id), ['d', 'b', 'e', 'a']);
});
t('CASL', () => {
  assert.equal(L.caslProblem_('a@b.ca', 'Published on company website', 'https://b.ca/contact'), '');
  assert.match(L.caslProblem_('a@b.ca', 'Published on company website', ''), /no URL/);
  assert.match(L.caslProblem_('a@b.ca', 'Guessed pattern', 'https://x'), /Guessed pattern/);
  assert.equal(L.caslProblem_('a@b.ca', 'Found by tool (not published)', 'Apollo'), '');
  assert.match(L.caslProblem_('a@b.ca', 'Found by tool (not published)', ''), /name the tool/);
  assert.equal(L.caslProblem_('a@b.ca', 'Given to us directly', ''), '');
  assert.match(L.caslProblem_('nope', 'Given to us directly', ''), /valid email/);
});
t('DNC', () => {
  const d = [{ company: '', email: 'x@a.ca' }, { company: '', email: '@blocked.ca' }, { company: 'Acme Inc.', email: '' }];
  assert(L.isSuppressed_('X@a.ca', 'Z', d)); assert(L.isSuppressed_('me@blocked.ca', 'Z', d));
  assert(L.isSuppressed_('y@acme.ca', 'ACME', d)); assert(!L.isSuppressed_('y@other.ca', 'Other', d));
});
t('line score', () => {
  assert.equal(L.lineScore_(''), 0); assert.equal(L.lineScore_('[HOOK]'), 0);
  assert.equal(L.lineScore_('Backup turnover capacity for GTA peak weekends'), 1);
  assert.equal(L.lineScore_('You run Toronto, Niagara and Blue Mountains, so turnovers are spread across a wide map'), 2);
  assert.equal(L.lineScore_('I saw you recently added 12 Liberty Village units to your portfolio'), 3);
  assert.equal(L.lineScore_('I came across your amazing company'), 1);
});
t('tokens', () => { assert.equal(L.fillTokens_('Hi {first} at {company}', { first: 'Sam', company: '' }), 'Hi Sam at [company]'); });
t('template pick: even A/B split and same letter on follow-ups', () => {
  const tp = [{ id: 'V1-A1', vertical: 'V1', step: 1, active: true }, { id: 'V1-B1', vertical: 'V1', step: 1, active: true },
    { id: 'V1-A2', vertical: 'V1', step: 2, active: true }, { id: 'V1-B2', vertical: 'V1', step: 2, active: true }];
  assert.equal(L.pickTemplate_(tp, 'V1', 1, { 'V1-A1': 3, 'V1-B1': 1 }).id, 'V1-B1');
  assert.equal(L.pickTemplate_(tp, 'V1', 2, {}, 'V1-B1').id, 'V1-B2');
  assert.equal(L.pickTemplate_(tp, 'V2', 1, {}), null);
});
t('email problems', () => {
  const footer = '--\nP\nArrow Janitor Service | arrowjanitorservice.com\n100 King St W, Toronto\nReply "unsubscribe"';
  assert.deepEqual(L.emailProblems_('Hi', 'Short body.', footer, { lineScore: 2 }), []);
  assert(L.emailProblems_('Hi', 'word '.repeat(91), footer, { lineScore: 2 }).some(p => /91 words/.test(p)));
  assert(L.emailProblems_('Hi', 'see https://x.com', footer, { lineScore: 2 }).some(p => /2 links/.test(p)));
  assert(L.emailProblems_('Hi', 'body', footer, { lineScore: 1 }).some(p => /line score/.test(p)));
  assert(L.emailProblems_('Hi', 'body', footer, { lineScore: 1, step: 2 }).length === 0);
  assert(L.emailProblems_('Hi', 'body [first]', footer, { lineScore: 3 }).some(p => /placeholder/.test(p)));
  assert(L.emailProblems_('Hi', 'body', '--\nP\nArrow Janitor Service\n[mailing address]\nunsubscribe', { lineScore: 3 }).length > 0);
});
t('reply classes', () => {
  assert.equal(L.classifyReply_('Mail Delivery Subsystem <mailer-daemon@googlemail.com>', 'Delivery Status Notification (Failure)', ''), 'bounce');
  assert.equal(L.classifyReply_('a@b.ca', 'Re: x', 'Please remove me from your list'), 'unsubscribe');
  assert.equal(L.classifyReply_('a@b.ca', 'Re: x', 'unsubscribe'), 'unsubscribe');
  assert.equal(L.classifyReply_('a@b.ca', 'Re: x', "I'd rather not hear from you, thanks"), 'unsubscribe');
  assert.equal(L.classifyReply_('a@b.ca', 'Re: x', 'Please stop contacting me'), 'unsubscribe');
  assert.equal(L.classifyReply_('a@b.ca', 'Automatic reply: x', 'I am out of the office'), 'auto-reply');
  assert.equal(L.classifyReply_('a@b.ca', 'Re: x', 'Sure, call me Tuesday'), 'reply');
});
t('bounce classes', () => { assert.equal(L.classifyBounce_('550 5.1.1 user unknown'), 'mailbox'); assert.equal(L.classifyBounce_('5.1.2 domain not found'), 'domain'); assert.equal(L.classifyBounce_('452 4.2.2 mailbox full'), 'soft'); });
t('daily cap: ramp and hard ceiling of 40', () => {
  assert.equal(L.dailyCap_(0, { cap: 35, warmup: true, start: 10, step: 5 }), 10);
  assert.equal(L.dailyCap_(3, { cap: 35, warmup: true, start: 10, step: 5 }), 25);
  assert.equal(L.dailyCap_(30, { cap: 35, warmup: true, start: 10, step: 5 }), 35);
  assert.equal(L.dailyCap_(0, { cap: 100, warmup: false }), 40);
});
t('pacing spreads sends across the window', () => {
  const s = 510, e = 990; // 08:30 to 16:30
  assert.equal(L.pacedAllowance_(500, s, e, 35, 0, 2), 0);
  assert.equal(L.pacedAllowance_(510, s, e, 35, 0, 2), 1);
  assert.equal(L.pacedAllowance_(750, s, e, 35, 0, 2), 2); // halfway, behind: capped at 2 per run
  assert.equal(L.pacedAllowance_(750, s, e, 35, 18, 2), 0); // halfway, on pace
  assert.equal(L.pacedAllowance_(989, s, e, 35, 34, 2), 1);
  assert.equal(L.pacedAllowance_(989, s, e, 35, 35, 2), 0);
  // simulate a day on a 5-minute trigger: total never exceeds cap, ends at cap
  let sent = 0, maxRun = 0; for (let m = s; m < e; m += 5) { const a = L.pacedAllowance_(m, s, e, 35, sent, 2); sent += a; maxRun = Math.max(maxRun, a); }
  assert.equal(sent, 35); assert(maxRun <= 2);
});
t('budget split puts follow-ups first', () => {
  // follow-ups have their own quota: 10, +1 a day, max 20
  assert.deepEqual([0, 1, 5, 9, 10, 30].map(d => L.followupCap_(d, { start: 10, step: 1, max: 20 })), [10, 11, 15, 19, 20, 20]);
  // Fri 18 Dec style day: 18 first emails allowed, 10 follow-ups due, quota 14: both fit, firsts not reduced
  assert.deepEqual(L.dayPlan_({ firstCap: 18, fuCap: 14, total: 40, firstsToday: 0, fuToday: 0, fuDue: 10 }), { followups: 10, firsts: 18, target: 28 });
  // backlog of 50 follow-ups: only the quota goes today
  assert.equal(L.dayPlan_({ firstCap: 20, fuCap: 15, total: 40, firstsToday: 0, fuToday: 0, fuDue: 50 }).followups, 15);
  // ceiling of 40 total: follow-ups first, first emails give way
  assert.deepEqual(L.dayPlan_({ firstCap: 35, fuCap: 20, total: 40, firstsToday: 0, fuToday: 0, fuDue: 30 }), { followups: 20, firsts: 20, target: 40 });
  // a total setting above 40 is clamped to 40
  assert.equal(L.dayPlan_({ firstCap: 35, fuCap: 20, total: 60, firstsToday: 0, fuToday: 0, fuDue: 30 }).target, 40);
  // part-way through the day
  assert.deepEqual(L.dayPlan_({ firstCap: 18, fuCap: 14, total: 40, firstsToday: 6, fuToday: 10, fuDue: 0 }), { followups: 0, firsts: 12, target: 28 });
});
t('business days', () => {
  const fri = new Date(2026, 11, 11, 9, 0); // Fri Dec 11 2026
  assert.equal(L.addBusinessDays_(fri, 1).getDate(), 14); assert.equal(L.addBusinessDays_(fri, 4).getDate(), 17);
  assert(L.isSendDay_(fri, 'Mon-Fri')); assert(!L.isSendDay_(new Date(2026, 11, 12), 'Mon-Fri')); assert(!L.isSendDay_(fri, 'Tue,Wed,Thu'));
});
t('first-email order balances verticals, one per company and domain per day', () => {
  const c = [
    { id: 1, vertical: 'V1', score: 90, area: 'Downtown', accountId: 'A', domain: 'a.ca' },
    { id: 2, vertical: 'V1', score: 85, area: 'Downtown', accountId: 'B', domain: 'b.ca' },
    { id: 3, vertical: 'V2', score: 50, area: 'Vaughan', accountId: 'C', domain: 'c.ca' },
    { id: 4, vertical: 'V3', score: 40, area: 'Muskoka', accountId: 'D', domain: 'd.ca' },
    { id: 5, vertical: 'V1', score: 99, area: 'Downtown', accountId: 'A', domain: 'a.ca' },
  ];
  const o = L.orderFirsts_(c, [], 10).map(x => x.id);
  assert.deepEqual(o, [5, 3, 4, 2]); // V1 best, then V2, V3, then V1 again; id 1 skipped (same company as 5)
  const o2 = L.orderFirsts_(c.map(x => Object.assign({}, x)), [{ vertical: 'V1', accountId: 'Z' }, { vertical: 'V1', accountId: 'Y' }], 2).map(x => x.id);
  assert.deepEqual(o2, [3, 4]);
});
t('decision makers go before shared mailboxes', () => {
  const D = o => L.isDirectContact_(o);
  assert(D({ first: 'Lee', last: 'Park', title: 'President', role: 'Owner', email: 'lee@a.example' }));
  assert(D({ last: 'Park', title: 'CEO', role: 'Generic inbox', email: 'lpark@a.example' })); // mislabelled, but a titled person
  assert(!D({ first: 'Lee', last: 'Park', title: 'President', role: 'Owner', email: 'info@a.example' })); // known name, shared address
  assert(!D({ first: 'Lee', role: 'Generic inbox', email: 'lee@a.example' })); // person not confirmed
  assert(!D({ email: 'rentals@a.example', role: 'Generic inbox' })); assert(!D({ first: 'Lee', email: 'info.a@a.example' })); assert(!D({}));
  assert(D({ first: 'Mail', last: 'Chen', role: 'Owner', email: 'mailchen@a.example' })); // starts with a shared word, is a name
  const c = [
    { id: 1, vertical: 'V1', score: 99, area: 'Barrie', accountId: 'A', domain: 'a.example' },
    { id: 2, vertical: 'V2', score: 10, area: 'Vaughan', accountId: 'B', domain: 'b.example', direct: true },
    { id: 3, vertical: 'V2', score: 5, area: 'Vaughan', accountId: 'C', domain: 'c.example', direct: true },
    { id: 4, vertical: 'V3', score: 1, area: 'Vaughan', accountId: 'D', domain: 'd.example' },
  ];
  assert.deepEqual(L.orderFirsts_(c, [], 10).map(x => x.id), [2, 3, 1, 4]); // both people first, even with a vertical waiting
  assert.deepEqual(L.orderFirsts_(c, [], 2).map(x => x.id), [2, 3]);
});
t('skip dates', () => { const l = '2026-12-24..2027-01-01, 2027-02-15'; assert(L.isSkipDate_('2026-12-28', l)); assert(L.isSkipDate_('2027-02-15', l)); assert(!L.isSkipDate_('2027-01-04', l)); });
t('breaker', () => { assert(L.breakerTripped_(10, 3)); assert(!L.breakerTripped_(40, 1)); assert(L.breakerTripped_(40, 2)); assert(!L.breakerTripped_(10, 1)); });

t('every template passes the rules with long personal tokens, named and unnamed', () => {
  const footer = '--\nPiyush Sivakumar\nArrow Janitor Service | arrowjanitorservice.com\n123 Example St, Toronto, ON M5V 1A1\nIf you would rather not hear from me, just reply and say so.';
  const obs = 'Liberty Village Suites runs about 40 furnished units between Liberty Village and CityPlace.';
  const bridge = 'Most of them turn over every weekend in summer, which is when cleaners cancel.';
  const ids = {};
  DEFAULT_TEMPLATES.forEach(([id, v, step, subj, body]) => {
    ids[id] = 1;
    [['Alexandra', ''], ['', 'looks after turnovers at Liberty Village Suites']].forEach(([first, route]) => {
      const data = Object.assign(L.greetingTokens_(first, route), { company: 'Liberty Village Suites', observation: obs, personal_line: obs,
        bridge, offer: '', ask: '', subject_hook: 'weekend turnovers in Liberty Village', area: 'the GTA' });
      const b = L.fillTokens_(body, data), s = L.tidySubject_(L.fillTokens_(subj || 'Re: x', data));
      const p = L.emailProblems_(s, b, footer, { lineScore: 3, step });
      assert.deepEqual(p, [], id + ': ' + p.join('; ') + ' (' + L.wordCount_(b) + ' words)');
      if (step === 1) assert(/\{observation\}/.test(body) && /\{bridge\}/.test(body) && /\{greeting\}/.test(body), id + ' must use greeting, observation and bridge');
    });
  });
  ['V1', 'V2', 'V3'].forEach(v => ['A', 'B'].forEach(x => [1, 2, 3].forEach(s => assert(ids[v + '-' + x + s], 'missing ' + v + '-' + x + s))));
  assert(!/insurance/i.test(DEFAULT_TEMPLATES.map(t => t[4]).join(' ')), 'no insurance promise until insurance is in place');
});
t('ramp step 0 holds the cap at the start value', () => { assert.equal(L.dailyCap_(5, { cap: 35, warmup: true, start: 10, step: 0 }), 10); assert.equal(L.dailyCap_(2, { cap: 35, warmup: true, start: 10, step: 5 }), 20); });
t('tokens with defaults, greetings and subjects', () => {
  assert.equal(L.fillTokens_('A {ask|Want rates?} B', { ask: '' }), 'A Want rates? B');
  assert.equal(L.fillTokens_('A {ask|Want rates?} B', { ask: 'Send a quote?' }), 'A Send a quote? B');
  assert.equal(L.fillTokens_('{bridge}', {}), '[bridge]');
  assert.equal(L.fillTokens_('{offer|}x', {}), 'x');
  const g = L.greetingTokens_('', 'whoever runs turnovers at Harbourline Stays.');
  assert.equal(g.greeting, 'Hi there, this is for whoever runs turnovers at Harbourline Stays.');
  assert.equal(g.hi, 'Hi there,'); assert.equal(g.name_prefix, ''); assert.equal(g.first, 'there');
  const n = L.greetingTokens_('Dana', 'x');
  assert.equal(n.greeting, 'Hi Dana,'); assert.equal(n.name_prefix, 'Dana, ');
  assert.equal(L.tidySubject_(L.fillTokens_('{name_prefix|}{subject_hook}', Object.assign(n, { subject_hook: 'a spot on your suppliers list' }))), 'Dana, a spot on your suppliers list');
  assert.equal(L.tidySubject_(L.fillTokens_('{name_prefix|}{subject_hook}', Object.assign(g, { subject_hook: 'month-end move-outs at Elmpark.' }))), 'Month-end move-outs at Elmpark');
  assert.equal(L.clause_(' cleans turnovers. '), 'cleans turnovers');
});
t('footer: each sender shows their own phone, plus the contact email', () => {
  const ss = L.parseSenders_('Piyush Sivakumar <piyush@x.com>; Kirandeep Manimaran <kiran@x.com>');
  const c = { website: 'arrowjanitorservice.com', address: '1 Example St', contactEmail: 'info@arrowjanitorservice.com',
    senderPhones: L.parseAreaOwners_('Piyush=416-555-0101; Kiran=705-555-0102') };
  const [p, k] = ss.map(s => L.footerText_(c, s, 'Arrow Janitor Service'));
  assert(p.includes('416-555-0101 | info@arrowjanitorservice.com') && !p.includes('705-555'));
  assert(k.includes('705-555-0102 | info@arrowjanitorservice.com') && !k.includes('416-555'));
  [p, k].forEach(f => assert.deepEqual(L.emailProblems_('Hi', 'Short body.', f, {}), [], 'still one link'));
  const none = L.footerText_({ website: 'x.com', address: '1 Example St' }, ss[0], 'Arrow Janitor Service');
  assert.equal(none.split('\n').length, 5, 'no empty line when phone and email are blank');
});
t('senders: parse, find, pick', () => {
  const ss = L.parseSenders_('Piyush Sivakumar <Piyush@getarrowjanitorservice.com>; Kiran <kiran@getarrowjanitorservice.com>');
  assert.deepEqual(ss.map(x => [x.first, x.email]), [['Piyush', 'piyush@getarrowjanitorservice.com'], ['Kiran', 'kiran@getarrowjanitorservice.com']]);
  assert.equal(ss[0].name, 'Piyush Sivakumar');
  assert.equal(L.findSender_(ss, 'kiran').first, 'Kiran'); assert.equal(L.findSender_(ss, 'nobody'), null);
  const full = L.parseSenders_('Piyush Sivakumar <piyush@x.com>; Kirandeep Manimaran <kiran@x.com>');
  assert.equal(L.findSender_(full, 'Kiran').name, 'Kirandeep Manimaran'); // alias name still finds the full name
  assert.equal(L.findSender_(full, 'Kirandeep').email, 'kiran@x.com');
  assert.equal(L.senderForAccount_(full, '', 'Muskoka', L.parseAreaOwners_('Muskoka=Kiran'), 'Alternate', {}).email, 'kiran@x.com');
  assert.equal(L.pickSender_(ss, 'Alternate', {}).first, 'Piyush');
  assert.equal(L.pickSender_(ss, 'Alternate', { Piyush: 3, Kiran: 1 }).first, 'Kiran');
  assert.equal(L.pickSender_(ss, 'Kiran', { Kiran: 9 }).first, 'Kiran');
  assert.equal(L.pickSender_([], 'Alternate', {}), null);
});
t('lead owner: account owner, then area, then fallback', () => {
  const ss = L.parseSenders_('Piyush Sivakumar <piyush@x.com>; Kiran <kiran@x.com>');
  const ao = L.parseAreaOwners_('Downtown Toronto=Piyush; Muskoka=Kiran; Toronto, outside hot spots=Piyush');
  assert.equal(L.senderForAccount_(ss, 'Kiran', 'Downtown Toronto', ao, 'Alternate', {}).first, 'Kiran');
  assert.equal(L.senderForAccount_(ss, '', 'Muskoka', ao, 'Alternate', {}).first, 'Kiran');
  assert.equal(L.senderForAccount_(ss, 'Someone else', 'Toronto, outside hot spots', ao, 'Alternate', {}).first, 'Piyush');
  assert.equal(L.senderForAccount_(ss, '', 'Nowhere', ao, 'Alternate', { Piyush: 2 }).first, 'Kiran');
});
// ---------- Texts (SMS) and the waterfall ----------
const { TEXT_CONFIG, DEFAULT_TEXT_TEMPLATES } = require('../config/texts.js');
t('phones: normalise, toll-free', () => {
  assert.equal(L.normPhone_('(705) 555-0182'), '+17055550182');
  assert.equal(L.normPhone_('1-705-555-0182'), '+17055550182');
  assert.equal(L.normPhone_('+1 705 555 0182 '), '+17055550182');
  assert.equal(L.normPhone_('555-0182'), '');
  assert.equal(L.normPhone_(''), '');
  assert.equal(L.isTollFree_('1 (888) 555-0100'), true);
  assert.equal(L.isTollFree_('705-555-0100'), false);
});
t('line type from Veriphone or Twilio answers', () => {
  const mc = TEXT_CONFIG.mobileCarriers;
  assert.equal(L.lineTypeFrom_({ phone_type: 'mobile' }, mc), 'Mobile');
  assert.equal(L.lineTypeFrom_({ phone_type: 'fixed_line' }, mc), 'Landline');
  assert.equal(L.lineTypeFrom_({ phone_type: 'toll_free' }, mc), 'Toll-free');
  assert.equal(L.lineTypeFrom_({ phone_type: 'voip' }, mc), 'VoIP');
  assert.equal(L.lineTypeFrom_({ line_type_intelligence: { type: 'nonFixedVoip' } }, mc), 'Mobile');
  assert.equal(L.lineTypeFrom_({ line_type_intelligence: { type: 'landline' } }, mc), 'Landline');
  // Canadian numbers often come back "fixed_line_or_mobile": the carrier name decides
  assert.equal(L.lineTypeFrom_({ phone_type: 'fixed_line_or_mobile', carrier: 'Rogers Wireless' }, mc), 'Mobile');
  assert.equal(L.lineTypeFrom_({ phone_type: 'fixed_line_or_mobile', carrier: 'Bell Canada' }, mc), 'Unknown');
  assert.equal(L.lineTypeFrom_({}, mc), 'Unknown');
});
t('incoming texts: stop, wrong number, reply', () => {
  ['STOP', 'stop.', 'Unsubscribe', 'please remove me', "Don't text me again", 'Stop texting me'].forEach(x => assert.equal(L.classifyText_(x), 'stop', x));
  assert.equal(L.classifyText_('Wrong number'), 'wrong-number');
  assert.equal(L.classifyText_('Sure, call me Friday'), 'reply');
  assert.equal(L.classifyText_('Who is this?'), 'reply');
  assert.equal(L.classifyText_("We don't stop cleaning on weekends, what's your rate?"), 'reply');
});
t('text size and plain characters', () => {
  assert.equal(L.smsSegments_('a'.repeat(160)), 1);
  assert.equal(L.smsSegments_('a'.repeat(161)), 2);
  assert.equal(L.smsSegments_('a'.repeat(300)), 2);
  assert.equal(L.smsSegments_('héllo \u2019'), 1); // short, even if not plain
  assert.equal(L.smsSegments_('\u2019' + 'a'.repeat(80)), 2);
  assert.equal(L.plainText_('It\u2019s \u201Cdone\u201D \u2014 ok\u2026'), 'It\'s "done" - ok...');
});
t('text rules (CASL: company name + STOP in every text)', () => {
  const ok = 'Hi Sam, Kiran from Arrow Janitor Service in Barrie. Who handles your cleans? arrowjanitorservice.com Not for you? Text STOP.';
  assert.deepEqual(L.textProblems_(ok, { company: 'Arrow Janitor Service' }), []);
  assert.match(L.textProblems_(ok.replace('Text STOP.', ''), { company: 'Arrow Janitor Service' }).join(), /STOP/);
  assert.match(L.textProblems_(ok.replace('Arrow Janitor Service', 'us'), { company: 'Arrow Janitor Service' }).join(), /must name/);
  assert.match(L.textProblems_(ok + ' https://a.example https://b.example', { company: 'Arrow Janitor Service' }).join(), /links/);
  assert.match(L.textProblems_('Hi [first], Arrow Janitor Service STOP', { company: 'Arrow Janitor Service' }).join(), /placeholder/);
  assert.match(L.textProblems_(ok + ' ' + 'x'.repeat(300), { company: 'Arrow Janitor Service', maxChars: 300 }).join(), /characters/);
  assert.deepEqual(L.textProblems_(''), ['text is empty']);
});
t('text templates: exact match beats wildcard; starter templates obey the rules', () => {
  const tpl = DEFAULT_TEXT_TEMPLATES.map(r => ({ id: r[0], vertical: r[1], segment: r[2], step: r[3], body: r[4], active: /^y/i.test(r[5]) }));
  assert.equal(L.pickTextTemplate_(tpl, 'V1 STR/MTR managers', 'Owner-host', 1).id, 'T-V1-OWN-1');
  assert.equal(L.pickTextTemplate_(tpl, 'V1 STR/MTR managers', 'Manager', 1).id, 'T-V1-MGR-1');
  assert.equal(L.pickTextTemplate_(tpl, 'V3 Condo management', 'Manager', 1).id, 'T-ANY-1');
  assert.equal(L.pickTextTemplate_(tpl, 'V3 Condo management', '', 2).id, 'T-ANY-2');
  assert.equal(L.pickTextTemplate_(tpl, 'V1', '', 3), null);
  tpl.forEach(x => {
    assert.match(x.body, /Arrow Janitor Service/, x.id);
    assert.match(x.body, /Text STOP\.$/, x.id);
  });
});
t('phone Do Not Contact', () => {
  const dnc = [{ company: '', email: '', phone: '705-555-0101' }, { company: 'Blocked Co', email: '', phone: '' }];
  assert.equal(L.isPhoneSuppressed_('+17055550101', 'Other', dnc), true);
  assert.equal(L.isPhoneSuppressed_('7055550102', 'Blocked Co', dnc), true);
  assert.equal(L.isPhoneSuppressed_('7055550102', 'Fine Co', dnc), false);
});
t('waterfall: email and text first, then calls', () => {
  const mon = new Date(2030, 0, 7, 10); // Monday
  const base = { lineType: 'Mobile', accountStatus: 'Lead', textsSent: 0, callsMade: 0 };
  const W = (s, now) => L.nextTouch_(Object.assign({}, base, s), {}, now || mon);
  const d = x => x.due.getDate();
  // Stops
  assert.equal(W({ optedOut: true }).action, 'stop');
  assert.equal(W({ replied: true }).action, 'stop');
  assert.equal(W({ accountStatus: 'Client' }).action, 'stop');
  assert.equal(W({ email: { status: 'Replied' } }).action, 'stop');
  // Hot leads (prospects, marketing leads) get a call right away, even before any text
  let r = W({ hot: true }); assert.equal(r.action, 'call'); assert.equal(r.hot, true);
  assert.equal(W({ hot: true, callsMade: 1, lastCallOutcome: 'Interested', replied: true }).action, 'stop');
  // Line not checked yet
  assert.equal(W({ lineType: 'Not checked' }).action, 'wait');
  // Unknown line (lookup unsure, or a text failed): calls, never texts
  assert.equal(W({ lineType: 'Unknown' }).action, 'call');
  assert.equal(W({ lineType: 'Unknown', textsSent: 1, lastTextAt: mon }).action, 'call');
  // Mobile, email 1 sent Monday -> text 1 Tuesday
  r = W({ email: { status: 'In sequence', firstAt: mon, lastAt: mon } }); assert.equal(r.action, 'text'); assert.equal(r.step, 1); assert.equal(d(r), 8);
  // Email still waiting for approval -> wait, so the email always lands first
  assert.equal(W({ email: { status: 'Needs approval' } }).action, 'wait');
  // No email at all -> text is the first touch, now
  r = W({}); assert.equal(r.action, 'text'); assert.equal(r.due, mon);
  // Text 2: 5 business days after text 1 when there is an email, 4 when text only
  r = W({ textsSent: 1, lastTextAt: new Date(2030, 0, 8), email: { status: 'In sequence', firstAt: mon } }); assert.equal(r.step, 2); assert.equal(d(r), 15);
  r = W({ textsSent: 1, lastTextAt: new Date(2030, 0, 8) }); assert.equal(r.step, 2); assert.equal(d(r), 14);
  // Both texts sent but the email sequence is still going -> wait
  assert.equal(W({ textsSent: 2, lastTextAt: mon, email: { status: 'In sequence', firstAt: mon, lastAt: mon } }).action, 'wait');
  // Everything sent, no reply -> call 1, 2 business days after the last touch (Fri 18th -> Tue 22nd)
  r = W({ textsSent: 2, lastTextAt: new Date(2030, 0, 15), email: { status: 'Finished', firstAt: mon, lastAt: new Date(2030, 0, 18) } });
  assert.equal(r.action, 'call'); assert.equal(r.step, 1); assert.equal(d(r), 22);
  // Landline with no email: call is the only channel, so call now
  r = W({ lineType: 'Landline' }); assert.equal(r.action, 'call'); assert.equal(r.due, mon);
  // Landline with an email running: wait for the email sequence
  assert.equal(W({ lineType: 'Landline', email: { status: 'In sequence', firstAt: mon } }).action, 'wait');
  // Call 2 only after no answer / voicemail / call back later
  r = W({ lineType: 'Landline', callsMade: 1, lastCallAt: mon, lastCallOutcome: 'Voicemail' }); assert.equal(r.step, 2); assert.equal(d(r), 14);
  assert.equal(W({ lineType: 'Landline', callsMade: 1, lastCallAt: mon }).action, 'wait');
  // Out of channels -> finish, retry in 90 days
  r = W({ lineType: 'Landline', callsMade: 2, lastCallAt: mon, lastCallOutcome: 'No answer' }); assert.equal(r.action, 'finish');
  assert.equal(Math.round((r.due - mon) / 86400000), 90);
});
t('call outcomes', () => {
  assert.equal(L.callOutcomeEffect_('Interested').accountStatus, 'Prospect');
  assert.equal(L.callOutcomeEffect_('Asked not to contact').dnc, true);
  assert.equal(L.callOutcomeEffect_('Wrong number').wrongNumber, true);
  assert.equal(L.callOutcomeEffect_('Voicemail').stop, false);
  L.CALL_RETRY_OUTCOMES.forEach(o => assert(L.CALL_OUTCOMES.indexOf(o) !== -1));
});
console.log(n + ' tests passed');
