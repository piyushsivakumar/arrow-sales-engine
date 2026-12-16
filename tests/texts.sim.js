// Simulates Google Apps Script in memory and runs the TEXT engine (Texts.js) through the outreach waterfall:
// import -> line check -> approval -> text 1 -> email/text timing -> replies (phone app + phone backup) -> calls -> hot leads.
// All data is invented (555 numbers, .example domains). Run: node tests/texts.sim.js
const fs = require('fs'), vm = require('vm'), path = require('path'), assert = require('assert');
const root = path.join(__dirname, '..');
const { FILES } = require('../scripts/build.js');

function makeSheet(name) {
  const d = [];
  const sh = {
    name, d,
    getName: () => name,
    getLastRow: () => { for (let i = d.length - 1; i >= 0; i--) if ((d[i] || []).some(v => v !== '' && v !== undefined && v !== null)) return i + 1; return 0; },
    getMaxRows: () => 1000, getMaxColumns: () => 40,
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
    setFrozenRows() {}, setColumnWidth() {}, clear() { d.length = 0; }, insertColumnsAfter() {},
    getLastColumn: () => d.reduce((m, row) => Math.max(m, (row || []).length), 0),
  };
  return sh;
}
function makeSS(names) {
  const sheets = {};
  (names || []).forEach(n => sheets[n] = makeSheet(n));
  return { sheets, getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n)), toast() {}, setSpreadsheetTimeZone() {}, getUrl: () => 'https://sheet.example' };
}

// ---------- Lead Tracker (invented) ----------
const LT = makeSS(['Accounts', 'Contacts', 'Touches', 'Do Not Contact']);
const A = (id, name, units, source, srcUrl, phone, status, vert, area) => {
  const r = new Array(30).fill(''); r[0] = id; r[1] = name; r[4] = units; r[6] = source; r[7] = srcUrl; r[13] = phone; r[23] = status; r[28] = vert; r[29] = area; return r;
};
LT.sheets.Accounts.getRange(1, 1, 1, 1).setValues([['Account ID']]);
LT.sheets.Accounts.getRange(2, 1, 5, 30).setValues([
  A('ACC-1', 'Sam Host (sample)', 1, 'The Blue Mountains short-term rental licence registry (public map)', 'https://registry.example/bm', '705-555-0101', 'Lead', 'V1 STR/MTR managers', 'Blue Mountains/Collingwood'),
  A('ACC-2', 'Lakeside Stays (sample)', 12, 'Google Maps', 'https://maps.example/lakeside', '', 'Lead', 'V1 STR/MTR managers', 'Muskoka'),
  A('ACC-3', 'Pine Rentals (sample)', 40, 'Company website', 'https://pine.example/contact', '705-555-0103', 'Lead', 'V2 Residential PMs', 'Lake Simcoe'),
  A('ACC-4', 'Old Prospect (sample)', 5, 'Company website', 'https://old.example', '705-555-0104', 'Prospect', 'V1 STR/MTR managers', 'Muskoka'),
  A('ACC-6', 'Toll Free Co (sample)', 5, 'Company website', 'https://toll.example', '1-888-555-0106', 'Lead', 'V1 STR/MTR managers', 'Muskoka'),
]);
LT.sheets.Contacts.getRange(1, 1, 1, 1).setValues([['Contact ID']]);
const C = new Array(27).fill('');
const con2 = C.slice(); Object.assign(con2, { 0: 'CON-2', 1: 'ACC-2', 3: 'Lee', 4: 'Park', 7: 'lee@lakeside.example', 12: '(705) 555-0102', 17: 'Queued', 25: 'https://lakeside.example/team', 26: 'Published on company website' });
LT.sheets.Contacts.getRange(2, 1, 1, 27).setValues([con2]);
LT.sheets['Do Not Contact'].getRange(1, 1, 1, 6).setValues([['Company or name', 'Email', 'Phone', 'Reason', 'Date added', 'Added by']]);
LT.sheets.Touches.getRange(1, 1, 1, 1).setValues([['Date']]);

// ---------- Google services ----------
const ENG = makeSS([]);
let clock = new Date('2026-12-14T15:30:00Z'); // Mon 10:30 Toronto
const RealDate = Date;
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(clock.getTime()); } static now() { return clock.getTime(); } }
const props = {}; const alerts = []; const texts = []; const lookups = []; const hooks = [];
function fmt(d, tz, f) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short', hour12: false }).formatToParts(d).map(x => [x.type, x.value]));
  const H = p.hour === '24' ? '00' : p.hour;
  return f.replace("yyyy-MM-dd'T'12:00:00", `${p.year}-${p.month}-${p.day}T12:00:00`).replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day)
    .replace('HH', H).replace('mm', p.minute).replace(/^H$/, String(Number(H))).replace(/^m$/, String(Number(p.minute))).replace('EEE', p.weekday).replace('MMM', p.month).replace(/\bd\b/, p.day);
}
// Line types the fake lookup returns
const LINES = { '+17055550101': { phone_type: 'mobile', carrier: 'Rogers Wireless' }, '+17055550102': { phone_type: 'fixed_line_or_mobile', carrier: 'Bell Mobility' },
  '+17055550103': { phone_type: 'fixed_line', carrier: 'Bell Canada' }, '+17055550105': { phone_type: 'mobile', carrier: 'Telus Mobility' } };
let gwN = 0, phoneSeen = () => clock;
const resp = (code, obj) => ({ getResponseCode: () => code, getContentText: () => JSON.stringify(obj) });
const UrlFetchApp = { fetch(url, opt) {
  if (/veriphone/.test(url)) { const p = decodeURIComponent(url.match(/phone=([^&]+)/)[1]); lookups.push(p); return resp(200, LINES[p] || { phone_type: 'unknown' }); }
  if (/\/devices$/.test(url)) return resp(200, [{ id: 'dev1', lastSeen: phoneSeen().toISOString() }]);
  if (/\/webhooks$/.test(url)) { hooks.push(JSON.parse(opt.payload)); return resp(201, { id: 'wh1' }); }
  if (/\/message$/.test(url)) { const b = JSON.parse(opt.payload); const id = 'gw' + (++gwN); texts.push({ id, at: new RealDate(clock.getTime()), to: b.phoneNumbers[0], text: b.textMessage.text }); return resp(202, { id, state: 'Pending' }); }
  if (/\/message\//.test(url)) return resp(200, { state: 'Delivered', recipients: [{ state: 'Delivered' }] });
  return resp(404, {});
} };
// Tiny XmlService: enough for SMS Backup & Restore files (<smses><sms .../></smses>)
const XmlService = { parse(str) { return { getRootElement: () => ({ getChildren: tag => Array.from(str.matchAll(new RegExp('<' + tag + '\\s([^>]*?)/>', 'g'))).map(m => {
  const at = {}; for (const a of m[1].matchAll(/(\w+)="([^"]*)"/g)) at[a[1]] = a[2];
  return { getAttribute: k => (k in at ? { getValue: () => at[k] } : null) }; }) }) }; } };
const backupFiles = [];
const DriveApp = { getFolderById: () => ({ getFiles: () => { let i = 0; return { hasNext: () => i < backupFiles.length, next: () => backupFiles[i++] }; } }) };
const file = (name, xml) => ({ getName: () => name, getLastUpdated: () => new RealDate(clock.getTime()), getBlob: () => ({ getDataAsString: () => xml }) });

const ctx = {
  console, Date: FakeDate, JSON, Math, Number, String, Array, Object, Set, isNaN, RegExp, encodeURIComponent, decodeURIComponent,
  SpreadsheetApp: {
    getActive: () => ENG, openById: () => LT, getActiveSheet: () => ENG.sheets['Text Queue'], getUi: () => ({ alert() {}, createMenu: () => ({}) }),
    newDataValidation: () => { const b = { requireValueInList: () => b, setAllowInvalid: () => b, build: () => ({}) }; return b; },
  },
  Session: { getEffectiveUser: () => ({ getEmail: () => 'sales@mailbox.example' }) },
  Utilities: { formatDate: fmt, sleep() {}, base64Encode: s => Buffer.from(String(s)).toString('base64'), getUuid: () => 'aaaa-bbbb' },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => (k in props ? props[k] : null), setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
  LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
  ScriptApp: { getService: () => ({ getUrl: () => 'https://script.example/exec' }), getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }), everyHours: () => ({ create() {} }) }) }), deleteTrigger() {} },
  MailApp: { getRemainingDailyQuota: () => 1500, sendEmail: (to, subject, body) => alerts.push({ to, subject, body }) },
  ContentService: { createTextOutput: s => s },
  UrlFetchApp, XmlService, DriveApp,
};
vm.createContext(ctx);
FILES.forEach(f => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8').replace(/^const /gm, 'var ').replace(/^let /gm, 'var '), ctx, { filename: f }));
const run = code => vm.runInContext(code, ctx);
const reset = () => run('CFG_CACHE_ = null; TCFG_CACHE_ = null;');
const setS = (k, v) => { const sh = ENG.sheets['Outreach Settings']; let ok = false; for (let i = 2; i <= sh.getLastRow(); i++) if (sh.getRange(i, 1).getValue() === k) { sh.getRange(i, 2).setValue(v); ok = true; } assert(ok, 'setting ' + k); reset(); };
const T = run('T'), CL = run('CL'), Q = run('Q');
const tq = () => ENG.sheets['Text Queue'].getRange(2, 1, Math.max(1, ENG.sheets['Text Queue'].getLastRow() - 1), 36).getValues().filter(r => r[0]);
const row = phone => tq().find(r => r[T.PHONE - 1] === phone);
const rowIdx = phone => tq().findIndex(r => r[T.PHONE - 1] === phone) + 2;
const calls = () => ENG.sheets['Call List'].getLastRow() > 1 ? ENG.sheets['Call List'].getRange(2, 1, ENG.sheets['Call List'].getLastRow() - 1, 15).getValues() : [];
const log = () => ENG.sheets['Phone Log'].getLastRow() > 1 ? ENG.sheets['Phone Log'].getRange(2, 1, ENG.sheets['Phone Log'].getLastRow() - 1, 11).getValues() : [];
const tick = mins => { clock = new RealDate(clock.getTime() + mins * 60000); reset(); run('runTexts()'); };
const approve = phone => { const i = rowIdx(phone); ENG.sheets['Text Queue'].getRange(i, T.APPROVED).setValue('Y'); ENG.sheets['Text Queue'].getRange(i, T.STATUS).setValue('Approved'); };
const pickOutcome = (phone, out) => { const i = calls().findIndex(r => r[CL.PHONE - 1] === phone && r[CL.STATUS - 1] === 'Open'); assert(i >= 0, 'open call for ' + phone); ENG.sheets['Call List'].getRange(i + 2, CL.OUTCOME).setValue(out); };
const P1 = '+17055550101', P2 = '+17055550102', P3 = '+17055550103', P6 = '+18885550106';

// ---------- 1. Setup ----------
run('setupSheet();');
setS('Lead Tracker ID', 'LT');
run('setupTexts();');
['Text Queue', 'Text Templates', 'Phone Log', 'Call List', 'Phone Dashboard'].forEach(n => assert(ENG.sheets[n], n + ' tab'));
assert.equal(ENG.sheets['Text Templates'].getLastRow(), 5, '4 starter templates');
assert.equal(LT.sheets.Contacts.getRange(1, 26).getValue(), 'Phone source URL');
assert.deepEqual(JSON.parse(props.hotSeen), ['ACC-4'], 'existing Prospects are not called again');
reset(); const c0 = run('tcfg_()');
assert.equal(c0.on, false); assert.equal(c0.testMode, true); assert.equal(c0.signedBy, 'Kiran');
Object.assign(props, { SMSGATE_USER: 'u', SMSGATE_PASS: 'p', VERIPHONE_KEY: 'k' });
run('connectPhone()');
assert.equal(hooks[0].event, 'sms:received'); assert.match(hooks[0].url, /\?t=aaaabbbb$/);

// ---------- 2. Import, line check, previews ----------
tick(0);
assert.deepEqual(tq().map(r => r[0]).sort(), [P2, P1, P3, '+17055550104', P6].sort(), 'every phone with an account is imported once');
assert.equal(row(P6)[T.LINE - 1], 'Toll-free'); assert(lookups.indexOf(P6) === -1, 'toll-free numbers are never looked up');
assert.equal(row(P1)[T.LINE - 1], 'Mobile'); assert.equal(row(P2)[T.LINE - 1], 'Mobile', 'Bell Mobility = mobile'); assert.equal(row(P3)[T.LINE - 1], 'Landline');
assert.equal(row(P1)[T.SEG - 1], 'Owner-host', 'registry owner with 1 licence'); assert.equal(row(P1)[T.TPL - 1], 'T-V1-OWN-1');
assert.equal(row(P2)[T.FIRST - 1], 'Lee'); assert.equal(row(P2)[T.CID - 1], 'CON-2'); assert.equal(row(P2)[T.SRC - 1], 'https://lakeside.example/team');
const p1 = row(P1)[T.PREVIEW - 1];
console.log('--- Text 1 preview (owner-host) ---\n' + p1 + '\n(' + row(P1)[T.CHARS - 1] + ')\n---');
assert.match(p1, /^Hi there, Kiran from Arrow Janitor Service in Barrie\. I got your number from the Blue Mountains short-term rental list\./);
assert.match(p1, /Who handles your cleans on busy weekends\? arrowjanitorservice\.com Not for you\? Text STOP\.$/);
assert.equal(row(P1)[T.STATUS - 1], 'Needs approval');
assert.equal(row(P2)[T.STATUS - 1], 'Held', 'manager template needs a written question'); assert.match(row(P2)[T.WHY - 1], /placeholder/);
assert.match(row(P2)[T.NEXT - 1], /email 1/i, 'Lee has an email queued, so the text waits for it');
assert.equal(row(P3)[T.STATUS - 1], 'Call list', 'landline with no email: call is the first touch');
assert.equal(row('+17055550104')[T.STATUS - 1], 'Stopped', 'Prospect accounts leave the cold waterfall');
assert.equal(calls().length, 2, 'cold calls for the landline and the toll-free number');
assert.match(calls().find(r => r[CL.PHONE - 1] === P3)[CL.OWNER - 1], /^Kiran/, 'Lake Simcoe belongs to Kiran');
assert.equal(texts.length, 0, 'Texting on = No');

// ---------- 3. Test mode: approved text goes to the Test phone, and does not count ----------
setS('Texting on', 'Yes'); setS('Test phone', '+1 705 555 0199');
approve(P1); tick(5);
assert.equal(texts.length, 1); assert.equal(texts[0].to, '+17055550199'); assert.match(texts[0].text, /^\[TEST to \+17055550101\] Hi there/);
assert.equal(row(P1)[T.SENT - 1], 0); assert.equal(row(P1)[T.STATUS - 1], 'Needs approval'); assert.match(row(P1)[T.WHY - 1], /approve again/);

// ---------- 4. Live: one text per run, gap between texts ----------
setS('Text test mode', 'No');
approve(P1);
// Lee: write the question, the email goes out Monday, so text 1 is due Tuesday.
ENG.sheets['Text Queue'].getRange(rowIdx(P2), T.QUESTION).setValue('who covers your Muskoka turnovers when the regular cleaner is away?');
const qsh = ENG.sheets['Outreach Queue'];
const qr = new Array(31).fill(''); qr[Q.CID - 1] = 'CON-2'; qr[Q.AID - 1] = 'ACC-2'; qr[Q.STATUS - 1] = 'In sequence'; qr[Q.FIRST_AT - 1] = new RealDate(clock.getTime()); qr[Q.LAST_AT - 1] = new RealDate(clock.getTime());
qsh.getRange(2, 1, 1, 31).setValues([qr]);
tick(5);
assert.equal(texts.length, 2); assert.equal(texts[1].to, P1); assert.doesNotMatch(texts[1].text, /TEST/);
assert.equal(row(P1)[T.SENT - 1], 1); assert.equal(row(P1)[T.STATUS - 1], 'In sequence');
assert.equal(row(P2)[T.STATUS - 1], 'Needs approval'); assert.equal(row(P2)[T.NEXT - 1], 'Text 1'); assert.equal(row(P2)[T.NEXT_DUE - 1], '2026-12-15', 'text 1 the business day after email 1');
console.log('--- Text 1 preview (manager) ---\n' + row(P2)[T.PREVIEW - 1] + '\n---');
assert.equal(LT.sheets.Touches.getRange(2, 4).getValue(), 'Text', 'Touches row with channel Text');
assert.equal(LT.sheets.Touches.getRange(2, 3).getValue(), '', 'never writes the formula column C');
approve(P2);
tick(5);
assert.equal(texts.length, 2, 'Lee is not texted on the same day as the email');

// ---------- 5. Tuesday: Lee gets text 1; outside the window nothing goes ----------
clock = new RealDate('2026-12-15T13:00:00Z'); tick(0); // 08:00 Toronto
assert.equal(texts.length, 2, 'before the text window');
clock = new RealDate('2026-12-15T15:05:00Z'); tick(0); // 10:05
assert.equal(texts.length, 3); assert.equal(texts[2].to, P2); assert.match(texts[2].text, /^Hi Lee, Kiran from Arrow Janitor Service in Barrie\. I found your number on your website\. Who covers/);

// ---------- 6. Phone offline: texts hold and the founders get one alert ----------
// (nothing due right now, so check the alert path directly)
phoneSeen = () => new RealDate(clock.getTime() - 3600000);
reset(); assert.equal(run('phoneOnline_(tcfg_(), new Date())'), false);
assert(alerts.some(a => /offline/.test(a.subject)));
phoneSeen = () => clock;

// ---------- 7. Reply by text (phone app webhook): stops texts AND emails, alerts, logs ----------
const nAlerts = alerts.length;
const hook = body => run(`doPost(${JSON.stringify({ parameter: { t: props.WEBHOOK_TOKEN }, postData: { contents: JSON.stringify(body) } })})`);
assert.equal(run(`doPost(${JSON.stringify({ parameter: { t: 'wrong' }, postData: { contents: '{}' } })})`), 'no', 'webhook needs the secret token');
hook({ id: 'e1', event: 'sms:received', payload: { messageId: 'x1', message: 'Sure, what do you charge for a 3 bed?', sender: P2, receivedAt: clock.toISOString() } });
assert.equal(row(P2)[T.STATUS - 1], 'Replied'); assert.match(row(P2)[T.REPLY - 1], /3 bed/);
assert.equal(qsh.getRange(2, Q.STATUS).getValue(), 'Replied', 'reply by text stops the email sequence');
assert.match(LT.sheets.Accounts.getRange(3, 26).getValue(), /^TEXT REPLY from Lee Park/);
assert.equal(alerts.length, nAlerts + 1); assert.match(alerts[alerts.length - 1].subject, /Text reply from Lee Park/);
hook({ id: 'e1', event: 'sms:received', payload: { messageId: 'x1', message: 'Sure, what do you charge for a 3 bed?', sender: P2, receivedAt: clock.toISOString() } });
assert.equal(log().filter(r => r[1] === 'In').length, 1, 'the same webhook twice is logged once');

// ---------- 8. Calls: outcome picked on the Call List moves the lead on ----------
pickOutcome(P3, 'Voicemail'); tick(5);
assert.equal(row(P3)[T.CALLS - 1], 1); assert.equal(row(P3)[T.CALL_OUT - 1], 'Voicemail');
assert.equal(row(P3)[T.NEXT - 1], 'Call 2'); assert.equal(row(P3)[T.NEXT_DUE - 1], '2026-12-22', 'call 2 five business days later');
assert.equal(calls().filter(r => r[CL.PHONE - 1] === P3 && r[CL.STATUS - 1] === 'Open').length, 0);
clock = new RealDate('2026-12-22T15:00:00Z'); tick(0);
const c2 = calls().find(r => r[CL.PHONE - 1] === P3 && r[CL.STATUS - 1] === 'Open');
assert(c2, 'call 2 is on the Call List'); assert.equal(c2[CL.N - 1], 2);
pickOutcome(P3, 'Not interested'); tick(5);
assert.equal(row(P3)[T.STATUS - 1], 'Stopped');
assert.match(LT.sheets.Accounts.getRange(4, 26).getValue(), /Not interested/);

// ---------- 9. Text 2 for Sam, then the phone backup brings in a STOP and a hand-made call ----------
// Text 1 was Mon 14th with no email, so text 2 was due 4 business days later (Fri 18th): the Dec 22 runs sent it.
const t2 = texts.filter(x => x.to === P1);
assert.equal(t2.length, 2); assert.match(t2[1].text, /again/); assert.equal(row(P1)[T.SENT - 1], 2);
assert.equal(row(P1)[T.NEXT - 1], 'Call 1', 'after 2 texts with no reply, a call is next');
setS('Phone backup folder ID', 'folder1');
const t0 = clock.getTime();
backupFiles.push(file('sms-20261221.xml', `<smses><sms address="+1 705-555-0101" date="${t0 + 60000}" type="1" body="STOP"/><sms address="+1 416-555-0000" date="${t0}" type="1" body="personal text, ignored"/></smses>`));
backupFiles.push(file('calls-20261221.xml', `<calls><call number="7055550101" date="${t0 + 120000}" type="2" duration="45"/></calls>`));
tick(60);
assert.equal(row(P1)[T.STATUS - 1], 'Opted out');
assert(LT.sheets['Do Not Contact'].getRange(2, 1, 1, 4).getValues()[0][2] === P1, 'STOP puts the number on Do Not Contact');
assert(!log().some(r => /personal text/.test(r[8])), 'numbers that are not leads are never read in');
assert(log().some(r => r[2] === 'Call' && r[1] === 'Out' && /Outgoing call/.test(r[8])), 'calls made by hand are logged');
const unsub = texts[texts.length - 1]; assert.equal(unsub.to, P1); assert.match(unsub.text, /unsubscribed/);
tick(60);
assert.equal(log().filter(r => r[1] === 'In' && r[3] === P1).length, 1, 'backup files are read once');

// ---------- 10. Hot lead: a marketing lead appears -> call within the hour ----------
LT.sheets.Accounts.getRange(7, 1, 1, 30).setValues([A('ACC-5', 'Web Form Lead (sample)', 3, 'Website form', 'https://arrow.example/form', '705-555-0105', 'Lead', 'V1 STR/MTR managers', 'Muskoka')]);
tick(5);
const hot = calls().find(r => r[CL.AID - 1] === 'ACC-5');
assert(hot, 'hot call added'); assert.equal(hot[CL.PRI - 1], 'Hot'); assert.match(hot[CL.WHY - 1], /Marketing lead/);
assert(alerts.some(a => /hot lead call/.test(a.subject)));
tick(5); assert.equal(calls().filter(r => r[CL.AID - 1] === 'ACC-5' && r[CL.PRI - 1] === 'Hot').length, 1, 'only once');
pickOutcome(P6, 'Asked not to contact'); tick(5);
assert.equal(row(P6)[T.STATUS - 1], 'Opted out');

// ---------- 11. Dashboard ----------
run('writePhoneDashboard()');
const dash = ENG.sheets['Phone Dashboard'].getRange(1, 1, 60, 3).getValues();
assert(dash.some(r => /Opted out/.test(r[0]) && r[1] === 2));
assert(dash.some(r => /T-V1-OWN-1/.test(r[0])));
console.log('Texts sent:', texts.length, '| calls on list:', calls().length, '| phone log rows:', log().length);
console.log('Text engine simulation passed');
