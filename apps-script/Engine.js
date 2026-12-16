/**
 * Arrow Outreach Engine: Engine.js (Google Apps Script), v1.6.1 (personalised template tokens; senders match by alias)
 * Repurposed from Piyush's Outreach Engine (Job Search HQ version) for Arrow Janitor Service B2B cold email.
 *
 * Lives in its own Google Sheet ("Arrow Outreach Engine") owned by the OUTREACH mailbox on the lookalike
 * domain. Every 5 minutes, on Google's servers:
 *   1. Reads new replies, unsubscribes and bounces in the outreach inbox and stops those sequences.
 *   2. Finishes sequences with no reply and frees the account for its next contact.
 *   3. Imports new decision makers from the Lead Tracker "Contacts" tab (CASL and Do Not Contact checks).
 *   4. Builds each first email from the vertical's template and holds anything that breaks a rule.
 *   5. Sends approved first emails and due follow-ups, paced evenly across the send window,
 *      30-40 a day per mailbox with a warm-up ramp, follow-ups first.
 *   6. Logs every email in the Event Log, the Lead Tracker Touches tab and the contact's row.
 *
 * Hard rules built in: a person approves every first email (Approved = Y); plain text only; under 90 words;
 * at most one link; company name, mailing address and unsubscribe line in every email; never sends from
 * arrowjanitorservice.com; only published (or directly given) business addresses with a source URL;
 * the Do Not Contact list is checked before every send. Test mode sends everything to you first.
 */

// The engine lives inside the Lead Tracker, so its tabs have names that cannot clash with the tracker's own tabs.
const TABS = { START: 'Outreach Guide', DASH: 'Outreach Dashboard', QUEUE: 'Outreach Queue', TPL: 'Email Templates', SET: 'Outreach Settings', LOG: 'Email Log' };
const MAIN_DOMAIN = 'arrowjanitorservice.com';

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

const SETTINGS = [
  ['Senders', 'Piyush Sivakumar <piyush@getarrowjanitorservice.com>; Kirandeep Manimaran <kiran@getarrowjanitorservice.com>', 'Who emails go out as: Name <address>, separated by ;. Each address must be an alias of this mailbox, added in Gmail > Settings > Accounts > Send mail as. The name signs the email. Owner, Area owners and the Queue Sender column can use the first name or the alias (Kiran = kiran@).'],
  ['Area owners', 'Downtown Toronto=Piyush; Toronto, outside hot spots=Piyush; North York=Piyush; Scarborough=Piyush; Mississauga City Centre=Piyush; Multi-area GTA=Piyush; Vaughan=Kiran; Markham/Richmond Hill=Kiran; Muskoka=Kiran; Blue Mountains/Collingwood=Kiran; Lake Simcoe=Kiran; Outside target=Kiran', 'Who meets leads in each Area (Lead Tracker Accounts column AD). Used when the account has no Owner (Accounts column Y). Piyush: downtown, by transit. Kiran: Barrie, has a car.'],
  ['New leads go to', 'Alternate', 'Only when the account has no Owner and its Area is not in Area owners. Alternate = split evenly; or one first name. The Owner on the account (Accounts column Y) always wins. You can change the Sender column on any Queue row before it is approved. Follow-ups always come from the same person as email 1.'],
  ['Sending domain', '', 'The warmed lookalike domain this mailbox is on (e.g. getarrowjanitorservice.com). Sending refuses to start if blank or if this mailbox is on arrowjanitorservice.com.'],
  ['Website', 'arrowjanitorservice.com', 'The one link in each email (in the footer).'],
  ['Mailing address', '', 'CASL: a real mailing address for Arrow Janitor Service. Required; nothing sends while blank.'],
  ['Lead Tracker ID', '', 'Blank = this spreadsheet (the engine lives inside the Lead Tracker). Only fill if the engine runs from a separate sheet.'],
  ['Test mode', 'Yes', 'Yes = every email goes to this mailbox instead of the contact. Set No to go live.'],
  ['Sending paused', 'No', 'Set to Yes automatically when too many emails bounce. Follow-ups and reply checks keep running.'],
  ['Daily cap', '35', 'Most emails a day from this mailbox, first emails plus follow-ups. Project rule: 30 to 40.'],
  ['Warm-up ramp', 'Yes', 'Start low and add a few each sending day until the cap.'],
  ['Ramp start per day', '10', ''],
  ['Ramp increase per day', '5', ''],
  ['Follow-up reserve', '5', 'Slots kept for follow-ups each day until late in the window.'],
  ['Send days', 'Mon-Fri', 'e.g. Mon-Fri or Tue,Wed,Thu'],
  ['Skip dates', '2026-12-24..2027-01-01, 2027-02-15, 2027-04-02, 2027-05-24', 'No sending on these dates (holidays). Ranges use two dots: 2026-12-24..2027-01-01.'],
  ['Send window start', '08:30', 'Toronto time.'],
  ['Send window end', '16:30', 'Emails are spread evenly across the window, a few at a time.'],
  ['Max emails per run', '2', 'Per 5-minute run. Keeps sending gentle.'],
  ['Follow-ups', '2', '0 to 2 follow-ups, sent in the same thread, only if there is no reply.'],
  ['Follow-up gaps (business days)', '4, 6', 'Business days before follow-up 1 and 2.'],
  ['Call reminder after (business days)', '2', 'Sets the account Next step to "Call business line" this many business days after email 1.'],
  ['Max words', '90', 'Body words, not counting the footer. Project rule: under 90.'],
  ['Minimum personal line score', '2', '0 blank, 1 generic, 2 specific, 3 specific and recent. First emails below this are held.'],
  ['Alert email', '', 'Where pause alerts go. Blank = this mailbox.'],
];

// ===================== MENU AND SETUP =====================
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Outreach')
    .addItem('1. Set up or repair the sheet', 'setupSheet')
    .addItem('2. Load Arrow templates', 'loadTemplates')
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
  ss.setSpreadsheetTimeZone('America/Toronto');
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
  ss.toast('Sheet is set up. Next: fill Sending domain and Mailing address in Outreach Settings, then Outreach > Load Arrow templates.', 'Outreach', 10);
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
  const hm = (k, d) => { const s = String(m[k] instanceof Date ? Utilities.formatDate(m[k], 'America/Toronto', 'HH:mm') : (m[k] || d));
    const p = s.split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); };
  const c = {
    senderName: String(m['Sender name'] || 'Piyush Sivakumar').trim(),
    senders: parseSenders_(m['Senders']),
    senderRule: String(m['New leads go to'] || 'Alternate').trim(),
    areaOwners: parseAreaOwners_(m['Area owners']),
    domain: String(m['Sending domain'] || '').trim().toLowerCase().replace(/^@/, ''),
    website: String(m['Website'] || 'arrowjanitorservice.com').trim(),
    address: String(m['Mailing address'] || '').trim(),
    ltId: String(m['Lead Tracker ID'] || '').trim(),
    testMode: yes('Test mode') || m['Test mode'] === undefined,
    paused: yes('Sending paused'),
    cap: Math.min(num('Daily cap', 35), 40),
    warmup: yes('Warm-up ramp'), rampStart: num('Ramp start per day', 10), rampStep: num('Ramp increase per day', 5),
    reserve: num('Follow-up reserve', 5),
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
  return '--\n' + (s ? s.name : c.senderName) + '\nArrow Janitor Service | ' + c.website + '\n' + (c.address || '[mailing address]') +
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
  const tz = 'America/Toronto';
  if (!isSendDay_(new Date(Utilities.formatDate(now, tz, "yyyy-MM-dd'T'12:00:00")), c.sendDays)) return;
  if (isSkipDate_(ymd_(now), c.skip)) return;
  const nowMin = Number(Utilities.formatDate(now, tz, 'H')) * 60 + Number(Utilities.formatDate(now, tz, 'm'));
  if (nowMin < c.winStart || nowMin >= c.winEnd) return;
  const mb = mailboxProblem_(c);
  if (mb && !c.testMode) { logOnce_('blocked', mb); return; }

  const qs = queue_(), rows = qs.rows, today = ymd_(now);
  if (!c.testMode) resetTestRows_(qs);
  const sentTodayRows = rows.filter(r => r[Q.LAST_AT - 1] instanceof Date && ymd_(r[Q.LAST_AT - 1]) === today);
  const props = PropertiesService.getScriptProperties();
  const liveDays = JSON.parse(props.getProperty('liveDays') || '[]');
  const cap = dailyCap_(liveDays.filter(d => d !== today).length, { cap: c.cap, warmup: c.warmup, start: c.rampStart, step: c.rampStep });
  let allowance = pacedAllowance_(nowMin, c.winStart, c.winEnd, cap, sentTodayRows.length, c.perRun);
  if (!allowance || MailApp.getRemainingDailyQuota() < 1) return;

  const due = rows.map((r, i) => ({ r, i })).filter(o => o.r[Q.STATUS - 1] === 'In sequence' &&
    Number(o.r[Q.STEP - 1]) < 1 + c.followups && toDate_(o.r[Q.NEXT - 1]) && toDate_(o.r[Q.NEXT - 1]) <= now);
  const lateInWindow = (c.winEnd - nowMin) < 60; // last hour: unused follow-up reserve goes to first emails
  const split = splitBudget_(cap, sentTodayRows.length, due.length, lateInWindow ? 0 : c.reserve);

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
      GmailApp.getUserLabelByName('Arrow/Unsubscribed') || GmailApp.createLabel('Arrow/Unsubscribed');
      th.addLabel(GmailApp.getUserLabelByName('Arrow/Unsubscribed'));
      return;
    }
    r[Q.STATUS - 1] = 'Replied'; r[Q.REPLY - 1] = snippet; r[Q.NEXT - 1] = ''; dirty[i] = 1;
    ltSetContact_(lt, r[Q.CID - 1], { status: 'Replied', next: '', note: 'Replied ' + ymd_(now) + ': engine stopped; ' + (r[Q.SENDER - 1] || 'a person') + ' takes over in the outreach inbox' });
    ltSetAccount_(lt, r[Q.AID - 1], { next: 'REPLY from ' + (r[Q.FIRST - 1] || sender) + ' to ' + (r[Q.SENDER - 1] || 'us') + ': ' + (r[Q.SENDER - 1] || 'we') + ' answers it by hand, then sets Status (Prospect, Lost...)', nextDate: ymd_(now) });
    ltTouch_(lt, { aid: r[Q.AID - 1], n: r[Q.STEP - 1], summary: 'Reply: "' + snippet.slice(0, 120) + '"', outcome: 'Replied - needs review', next: 'Answer the reply', cid: r[Q.CID - 1] });
    logEvent_(r[Q.CID - 1], r[Q.AID - 1], 'reply', r[Q.STEP - 1], r[Q.TPL - 1], sender, snippet.slice(0, 120), id);
    (GmailApp.getUserLabelByName('Arrow/Replied') || GmailApp.createLabel('Arrow/Replied'));
    th.addLabel(GmailApp.getUserLabelByName('Arrow/Replied'));
    if (r[Q.SENDER - 1]) { const ln = 'Arrow/Replied/' + r[Q.SENDER - 1]; th.addLabel(GmailApp.getUserLabelByName(ln) || GmailApp.createLabel(ln)); }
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
    MailApp.sendEmail(c.alertTo || c.me, 'Arrow outreach PAUSED: too many bounces',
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
  const cap = dailyCap_(liveDays.filter(d => d !== today).length, { cap: c.cap, warmup: c.warmup, start: c.rampStart, step: c.rampStep });
  const count = st => rows.filter(r => r[Q.STATUS - 1] === st).length;
  const sentToday = rows.filter(r => r[Q.LAST_AT - 1] instanceof Date && ymd_(r[Q.LAST_AT - 1]) === today).length;
  const out = [
    ['Arrow Outreach Engine', 'Updated ' + Utilities.formatDate(now, 'America/Toronto', 'EEE MMM d, HH:mm'), ''],
    ['Mode', c.testMode ? 'TEST (everything goes to ' + c.me + ')' : 'Live', ''],
    ['Mailbox check', mailboxProblem_(c) || 'OK', ''],
    ['Sending paused', c.paused ? 'YES: see Event Log, then Outreach > Resume' : 'No', ''],
    ['Autopilot', ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'runEngine') ? 'On' : 'Off', ''],
    ['Sent today', sentToday + ' of ' + cap, c.warmup && cap < c.cap ? 'Warm-up ramp: cap rises each sending day' : ''],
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
function ymd_(d) { return d instanceof Date ? Utilities.formatDate(d, 'America/Toronto', 'yyyy-MM-dd') : String(d || ''); }
function toDate_(v) {
  if (v instanceof Date) return v;
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

const START_TEXT = [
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
];
