// Simulates Google Apps Script in memory and runs the engine through a full sequence.
// Run: node tests/engine.sim.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const { FILES } = require('../scripts/build.js'); // same files, same order as dist/Code.gs

function makeSheet(name) {
  const d = []; // 2D array, 1-based access
  const sh = {
    name, d,
    getName: () => name,
    getLastRow: () => { for (let i = d.length - 1; i >= 0; i--) if ((d[i] || []).some(v => v !== '' && v !== undefined && v !== null)) return i + 1; return 0; },
    getMaxRows: () => 1000,
    getRange(r, c, nr = 1, nc = 1) {
      const rg = {
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const v = (d[r - 1 + i] || [])[c - 1 + j]; return v === undefined ? '' : v; })),
        getValue: () => rg.getValues()[0][0],
        setValues(vals) { vals.forEach((row, i) => row.forEach((v, j) => { d[r - 1 + i] = d[r - 1 + i] || []; d[r - 1 + i][c - 1 + j] = v; })); return rg; },
        setValue(v) { return rg.setValues([[v]]); },
        setWrap: () => rg, setFontWeight: () => rg, setBackground: () => rg, setFontSize: () => rg, setDataValidation: () => rg,
        getRow: () => r, getNumRows: () => nr, getSheet: () => sh, getColumn: () => c,
      };
      return rg;
    },
    appendRow(row) { d[sh.getLastRow()] = row.slice(); },
    setFrozenRows() {}, setColumnWidth() {}, clear() { d.length = 0; },
    getMaxColumns: () => 40, insertColumnsAfter() {}, getLastColumn: () => d.reduce((m, row) => Math.max(m, (row || []).length), 0),
  };
  return sh;
}
function makeSS(names) {
  const sheets = {};
  (names || []).forEach(n => sheets[n] = makeSheet(n));
  return { sheets, getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n)), toast() {}, setSpreadsheetTimeZone() {} };
}

// ---------- Lead Tracker ----------
const LT = makeSS(['Accounts', 'Contacts', 'Touches', 'Do Not Contact']);
const acc = new Array(30).fill('');
const A = (id, name, dom, hook, score, status, vert, area) => { const r = acc.slice(); r[0] = id; r[1] = name; r[2] = dom; r[16] = hook; r[22] = score; r[23] = status; r[28] = vert; r[29] = area; return r; };
LT.sheets.Accounts.getRange(1, 1, 1, 1).setValues([['Account ID']]);
LT.sheets.Accounts.getRange(2, 1, 4, 30).setValues([
  A('ACC-1', 'Full Home', 'fullhome.ca', 'You run Toronto, Niagara and Blue Mountains, so turnovers are spread across a wide map', 60, 'Lead', 'V1 STR/MTR managers', 'Multi-area GTA'),
  Object.assign(A('ACC-2', 'Brookfield Rentals', 'brook.ca', 'Your 220 doors across North York and Vaughan mean month-end move-outs stack up', 55, 'Lead', 'V2 Residential PMs', 'North York'), { 24: 'Kiran' }),
  A('ACC-3', 'Crossbridge Condos', 'cross.ca', 'Backup capacity for GTA', 70, 'Lead', 'V3 Condo management', 'Downtown Toronto'),
  A('ACC-4', 'Client Co', 'client.ca', 'You recently opened 3 Muskoka cottages', 50, 'Client', 'V1 STR/MTR managers', 'Muskoka'),
]);
const C = (id, aid, first, email, basis, src, status, pr) => { const r = new Array(25).fill(''); r[0] = id; r[1] = aid; r[3] = first; r[7] = email; r[8] = basis; r[9] = src; r[16] = pr || 1; r[17] = status; return r; };
LT.sheets.Contacts.getRange(1, 1, 1, 1).setValues([['Contact ID']]);
LT.sheets.Contacts.getRange(2, 1, 7, 25).setValues([
  C('CON-1', 'ACC-1', 'Sara', 'sara@fullhome.ca', 'Published on company website', 'https://fullhome.ca/team', 'New', 1),
  C('CON-2', 'ACC-1', 'Tom', 'tom@fullhome.ca', 'Published on company website', 'https://fullhome.ca/team', 'New', 2),
  C('CON-3', 'ACC-2', 'Raj', 'raj@brook.ca', 'Found by tool (not published)', '', 'New'),
  C('CON-4', 'ACC-2', '', 'info@brook.ca', 'Published on company website', 'https://brook.ca/contact', 'New', 2),
  C('CON-5', 'ACC-3', 'Lee', 'lee@cross.ca', 'Published on company website', 'https://cross.ca/about', 'New'),
  C('CON-6', 'ACC-4', 'Ann', 'ann@client.ca', 'Published on company website', 'https://client.ca', 'New'),
  C('CON-7', 'ACC-9', 'Zed', 'zed@x.ca', 'Published on company website', 'https://x.ca', 'New'),
]);
LT.sheets['Do Not Contact'].getRange(1, 1, 1, 1).setValues([['Company or name']]);
LT.sheets.Touches.getRange(1, 1, 1, 1).setValues([['Date']]);

// ---------- Engine sheet + Google services ----------
const ENG = makeSS([]);
let clock = new Date('2026-12-14T14:00:00Z'); // Mon 09:00 Toronto
const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(clock.getTime()); } static now() { return clock.getTime(); } }
const sent = []; const inbox = []; let msgN = 0; const props = {};
const me = 'piyush@getarrowjanitorservice.com';
function fmt(d, tz, f) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hour12: false }).formatToParts(d).map(x => [x.type, x.value]));
  const H = p.hour === '24' ? '00' : p.hour;
  return f.replace("yyyy-MM-dd'T'12:00:00", `${p.year}-${p.month}-${p.day}T12:00:00`).replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day)
    .replace('HH', H).replace('mm', p.minute).replace(/^H$/, String(Number(H))).replace(/^m$/, String(Number(p.minute))).replace('EEE', p.weekday).replace('MMM', p.month).replace(/\bd\b/, p.day);
}
function mkMsg(to, subject, body, threadId) {
  const id = 'm' + (++msgN); const th = threadId || 't' + msgN;
  const m = { at: new RealDate(clock.getTime()), id, to, subject, body, threadId: th, from: me, getId: () => id, getThread: () => ({ getId: () => th }), getSubject: () => subject, getRawContent: () => 'Message-ID: <' + id + '@x>\r\n' };
  return m;
}
let aliases = ['piyush@getarrowjanitorservice.com', 'kiran@getarrowjanitorservice.com'];
const ctx = {
  console, Date: FakeDate, JSON, Math, Number, String, Array, Object, Set, isNaN, RegExp,
  SpreadsheetApp: {
    getActive: () => ENG, openById: id => LT, getActiveSheet: () => ENG.sheets['Outreach Queue'], getUi: () => ({ alert() {}, createMenu: () => ({}) }),
    newDataValidation: () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; },
  },
  Session: { getEffectiveUser: () => ({ getEmail: () => me }) },
  Utilities: { formatDate: fmt, sleep() {}, base64Encode: s => Buffer.from(String(s)).toString('base64'), base64EncodeWebSafe: s => Buffer.from(String(s)).toString('base64url'), Charset: { UTF_8: 'utf8' } },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }), everyHours: () => ({ create() {} }) }) }), deleteTrigger() {} },
  MailApp: { getRemainingDailyQuota: () => 1500, sendEmail: (...a) => sent.push({ alert: a }) },
  GmailApp: {
    createDraft: (to, subject, body, o) => ({ send: () => { const m = mkMsg(to, subject, body); m.from = (o && o.from) || me; m.fromName = o && o.name; sent.push(m); return m; } }),
    getAliases: () => aliases,
    getMessageById: id => sent.find(m => m.id === id),
    search: () => { const byT = {}; inbox.forEach(m => (byT[m.threadId] = byT[m.threadId] || []).push(m)); return Object.keys(byT).map(t => ({ getId: () => t, getMessages: () => byT[t], addLabel() {} })); },
    getUserLabelByName: () => ({}), createLabel: () => ({}),
  },
  Gmail: { Users: { Messages: { send: (o) => { const raw = Buffer.from(o.raw, 'base64url').toString(); const to = raw.match(/^To: (.+)$/m)[1].trim(); const m = mkMsg(to, raw.match(/^Subject: (.+)$/m)[1].trim(), Buffer.from(raw.split('\r\n\r\n')[1], 'base64').toString(), o.threadId); m.from = (raw.match(/^From: .*<([^>]+)>/m) || [])[1]; sent.push(m); return { id: m.id }; } } } },
};
vm.createContext(ctx);
FILES.forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8').replace(/^const /gm, 'var ').replace(/^let /gm, 'var '), ctx, { filename: f }));
const run = code => vm.runInContext(code, ctx);
const reset = () => run('CFG_CACHE_ = null;');
const setS = (k, v) => { const sh = ENG.sheets['Outreach Settings']; for (let i = 2; i <= sh.getLastRow(); i++) if (sh.getRange(i, 1).getValue() === k) sh.getRange(i, 2).setValue(v); reset(); };
const queue = () => ENG.sheets['Outreach Queue'].getRange(2, 1, Math.max(1, ENG.sheets['Outreach Queue'].getLastRow() - 1), 25).getValues().filter(r => r[0]);
const qrow = cid => queue().find(r => r[0] === cid);
const lt = cid => LT.sheets.Contacts.getRange(2, 1, 7, 25).getValues().find(r => r[0] === cid);
const tick = (mins) => { clock = new RealDate(clock.getTime() + mins * 60000); reset(); run('runEngine()'); };

// ---------- 0. Decision makers first: the right Contacts columns are read ----------
const person = (o) => { const r = new Array(25).fill(''); r[3] = o.first || ''; r[4] = o.last || ''; r[5] = o.title || ''; r[6] = o.role || ''; r[7] = o.email; ctx.ROW_ = r; return run('directRank_(ROW_)'); };
assert.equal(person({ last: 'Park', title: 'CEO', role: 'Owner', email: 'lpark@a.example' }), 0);
assert.equal(person({ first: 'Lee', role: 'Generic inbox', email: 'lee@a.example' }), 1);
assert.equal(person({ first: 'Lee', last: 'Park', role: 'Owner', email: 'info@a.example' }), 1);

// ---------- 1. Setup ----------
run('setupSheet(); loadTemplates();');
setS('Lead Tracker ID', 'LT');
assert.equal(ENG.sheets['Email Templates'].getLastRow(), 19);
setS('Sending domain', 'getarrowjanitorservice.com');
setS('Mailing address', '100 King St W, Toronto, ON M5X 1A9');

// ---------- 2. Import ----------
tick(0);
// Before the AI fills the personal tokens, first emails are held for the missing subject hook and bridge.
assert.match(qrow('CON-1')[12], /placeholder/, 'held until subject hook and bridge are written');
// The personalisation step writes Subject hook (col 26) and Pain bridge (col 27) on each row, then previews refresh.
const fillRow = (cid, subj, bridge, extra) => { const i = queue().findIndex(r => r[0] === cid); const sh = ENG.sheets['Outreach Queue'];
  sh.getRange(i + 2, 26, 1, 2).setValues([[subj, bridge]]); if (extra) sh.getRange(i + 2, 28, 1, 3).setValues([extra]); };
fillRow('CON-1', 'turnovers from Toronto to Blue Mountain', 'That is a lot of driving for one cleaning team on a busy weekend');
fillRow('CON-4', 'month-end move-outs at Brookfield', 'At month-end those all land in the same week', ['', 'Should I send our flat price for a 2-bedroom?', '']);
fillRow('CON-5', 'amenity cleans at Crossbridge', 'Party rooms take a beating over the holidays');
reset(); run('menuRefresh()');
let q = queue();
assert.deepEqual(q.map(r => r[0]).sort(), ['CON-1', 'CON-4', 'CON-5'], 'imports one contact per company, CASL-passing, active accounts only');
assert.equal(lt('CON-3')[17], 'Held'); assert.match(lt('CON-3')[22], /name the tool/);
assert.match(lt('CON-2')[22], /Waiting: another contact/);
assert.match(lt('CON-6')[22], /Client/); assert.match(lt('CON-7')[22], /No account/);
assert.equal(qrow('CON-1')[14], 'Needs approval');
assert.equal(qrow('CON-5')[14], 'Held'); assert.match(qrow('CON-5')[12], /line score 1/);
assert.equal(qrow('CON-4')[3], 'Raj', 'inbox addressed to the named person'); assert.match(qrow('CON-4')[11], /\n\nHi Raj,/);
assert.match(qrow('CON-1')[11], /^Subject: Sara, turnovers from Toronto to Blue Mountain\n/, 'subject = first name + hook');
assert.match(qrow('CON-4')[11], /Should I send our flat price for a 2-bedroom\?/, 'per-row Ask replaces the template default');
assert.match(qrow('CON-1')[11], /That is a lot of driving for one cleaning team on a busy weekend\./, 'bridge gets a full stop');
console.log('--- Preview CON-1 ---\n' + qrow('CON-1')[11] + '\n---');
assert.equal(sent.length, 0, 'nothing sends without approval');

// ---------- 3. Approve and send (TEST mode) ----------
const approve = cid => { const i = queue().findIndex(r => r[0] === cid); ENG.sheets['Outreach Queue'].getRange(i + 2, 14).setValue('Y'); ENG.sheets['Outreach Queue'].getRange(i + 2, 15).setValue('Approved'); };
approve('CON-1'); approve('CON-4');
tick(5);
assert.equal(sent.length, 1, 'pacing: warm-up day cap 10 over 8 hours = 1 by 09:05');
for (let k = 0; k < 24 && sent.length < 2; k++) tick(5);
assert.equal(sent.length, 2, 'second goes out later in the window, not in a burst');
assert(sent.every(m => m.to === me && /^\[TEST to /.test(m.subject)), 'test mode goes to the mailbox');
assert.equal(lt('CON-1')[17], 'Queued', 'test mode does not touch Lead Tracker sequence fields');

// ---------- 4. Go live: test rows reset, then real sends ----------
setS('Test mode', 'No');
tick(5);
assert.equal(qrow('CON-1')[14], 'Needs approval'); assert.match(qrow('CON-1')[12], /test send/);
approve('CON-1'); approve('CON-4');
for (let k = 0; k < 48 && sent.filter(m => !/TEST/.test(m.subject)).length < 2; k++) tick(5);
const live = sent.filter(m => !/TEST/.test(m.subject));
assert.equal(live.length, 2); assert.deepEqual(live.map(m => m.to).sort(), ['info@brook.ca', 'sara@fullhome.ca']);
assert(live.every(m => /Arrow Janitor Service \| arrowjanitorservice.com\n[\d-]{12} \| info@arrowjanitorservice.com\n100 King St W/.test(m.body) && /rather not hear from me/.test(m.body)));
assert.equal(lt('CON-1')[17], 'In sequence'); assert.equal(lt('CON-1')[18], 1);
assert.equal(LT.sheets.Accounts.getRange(2, 24).getValue(), 'Contacted');
assert.match(LT.sheets.Accounts.getRange(2, 26).getValue(), /Call business line/);
assert.equal(LT.sheets.Touches.getLastRow(), 3);
assert.equal(LT.sheets.Touches.getRange(2, 3).getValue(), '', 'never writes the formula column C');
// senders: lead owner from the account Owner, else Area owners; each email goes out from that alias and is signed by that person
assert.deepEqual(['CON-1', 'CON-5', 'CON-4'].map(id => qrow(id)[24]), ['Piyush', 'Piyush', 'Kirandeep'], 'Area owners for GTA, account Owner wins (Owner "Kiran" finds Kirandeep Manimaran by alias)');
live.forEach(m => { const who = qrow(m.to === 'sara@fullhome.ca' ? 'CON-1' : 'CON-4')[24];
  const alias = { Piyush: 'piyush', Kirandeep: 'kiran' }[who];
  assert.equal(m.from, alias + '@getarrowjanitorservice.com'); assert.match(m.body, new RegExp('--\n' + who)); });
assert.match(live.find(m => m.to === 'info@brook.ca').body, /--\nKirandeep Manimaran\n/, 'signed with the full name from Senders');
assert.match(live.find(m => m.to === 'info@brook.ca').body, /\n705-970-4624 \| /, 'Kiran\'s emails show his phone');
assert.match(live.find(m => m.to === 'sara@fullhome.ca').body, /\n437-986-3948 \| /, 'Piyush\'s emails show his phone');

// ---------- 5. Reply from Brook stops that sequence; unsubscribe flow ----------
const brook = live.find(m => m.to === 'info@brook.ca');
inbox.push(Object.assign(mkMsg(me, 'Re: x', '', brook.threadId), { getFrom: () => 'Brook Office <info@brook.ca>', getPlainBody: () => 'Sounds good, can you call me Thursday?\n\nOn Mon wrote:\n> hi' }));
inbox.forEach(m => { m.getFrom = m.getFrom || (() => me); m.getPlainBody = m.getPlainBody || (() => ''); });
tick(5);
assert.equal(qrow('CON-4')[14], 'Replied'); assert.match(qrow('CON-4')[21], /Thursday/);
assert.equal(lt('CON-4')[17], 'Replied'); assert.match(LT.sheets.Accounts.getRange(3, 26).getValue(), /^REPLY/);

// ---------- 6. Follow-ups for Full Home on schedule, then finish ----------
const nSent = () => sent.length;
let before = nSent();
for (let d = 0; d < 30 && qrow('CON-1')[14] === 'In sequence'; d++) { for (let k = 0; k < 24 * 12; k++) tick(5); }
const fu = sent.slice(before).filter(m => m.to === 'sara@fullhome.ca');
assert.equal(fu.length, 2, 'two follow-ups');
assert(fu.every(m => m.from === live.find(x => x.to === 'sara@fullhome.ca').from), 'follow-ups come from the same alias as email 1'); assert(fu.every(m => /^Re: /.test(m.subject) && m.threadId === live.find(x => x.to === 'sara@fullhome.ca').threadId));
assert.equal(qrow('CON-1')[14], 'Finished'); assert.equal(lt('CON-1')[17], 'Finished');
// next contact at Full Home (Tom) is now imported
assert(qrow('CON-2'), 'next contact at the company is queued after the first finishes');
const days = fu.map(m => m.id);
console.log('Follow-up subjects:', fu.map(m => m.subject));

// ---------- 7. Unsubscribe from Tom after approval and send ----------
assert.match(qrow('CON-2')[12], /placeholder/, 'new row waits for its personal tokens');
fillRow('CON-2', 'a second crew for Full Home', 'Busy weekends stretch any one team');
reset(); run('menuRefresh()');
approve('CON-2');
for (let k = 0; k < 24 * 12 && !sent.some(m => m.to === 'tom@fullhome.ca'); k++) tick(5);
const tom = sent.find(m => m.to === 'tom@fullhome.ca');
assert(tom, 'Tom emailed');
inbox.push(Object.assign(mkMsg(me, 'Re: x', '', tom.threadId), { getFrom: () => 'tom@fullhome.ca', getPlainBody: () => 'We are all set, please stop contacting me.' }));
tick(5);
assert.equal(qrow('CON-2')[14], 'Unsubscribed');
assert.equal(LT.sheets['Do Not Contact'].getRange(2, 2).getValue(), 'tom@fullhome.ca');
before = nSent(); for (let k = 0; k < 24 * 12 * 10; k++) tick(5);
assert.equal(sent.slice(before).filter(m => m.to === 'tom@fullhome.ca').length, 0, 'no follow-ups after unsubscribe');

// ---------- 7b. A sender whose alias is not set up is held, not sent from the main address ----------
setS('New leads go to', 'Kiran'); aliases = ['piyush@getarrowjanitorservice.com'];
run('CFG_CACHE_=null');
assert.match(run("senderProblem_(cfg_(), findSender_(cfg_().senders, 'Kiran'))"), /Send mail as/);
assert.equal(run("pickSender_(cfg_().senders, cfg_().senderRule, {}).first"), 'Kirandeep');
aliases = ['piyush@getarrowjanitorservice.com', 'kiran@getarrowjanitorservice.com'];

// ---------- 8. Hard rules ----------
setS('Sending domain', 'arrowjanitorservice.com'); run('CFG_CACHE_=null'); 
assert.match(run('mailboxProblem_(cfg_())'), /not on the Sending domain|arrowjanitorservice/);
ctx.Session.getEffectiveUser = () => ({ getEmail: () => 'piyush@arrowjanitorservice.com' }); reset();
assert.match(run('mailboxProblem_(cfg_())'), /Cold email must come from the lookalike/);
// sends only inside the window and on weekdays
sent.filter(m => m.at).forEach(m => {
  const hm = fmt(m.at, '', 'HH:mm'), wd = fmt(m.at, '', 'EEE');
  assert(hm >= '08:30' && hm < '16:30' && !/Sat|Sun/.test(wd), 'sent outside window: ' + wd + ' ' + hm);
});
console.log('Send log:', sent.filter(m => m.at).map(m => fmt(m.at, '', 'EEE yyyy-MM-dd HH:mm') + ' ' + m.to).join('\n  '));
run('writeDashboard()');
console.log(ENG.sheets['Outreach Dashboard'].getRange(1, 1, 30, 3).getValues().filter(r => r[0] !== '' || r[1] !== '').map(r => r.join(' | ')).join('\n'));
console.log('Engine simulation passed');
