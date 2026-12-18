/**
 * Text Engine: Texts.js (Google Apps Script), v1.0
 * Texts and calls for the outreach waterfall, run from the same Lead Tracker as the email engine.
 * Business-specific values come from config/brand.js (BRAND) and config/texts.js (TEXT_CONFIG, DEFAULT_TEXT_TEMPLATES).
 *
 * How it works (every 5 minutes, on Google's servers, once "Texts > Turn on text autopilot" is on):
 *   1. Imports phone numbers from the Lead Tracker (Contacts column M, Accounts column N) into the Text Queue,
 *      with the page each number was published on. No source, no text.
 *   2. Checks each new number's line type (free Veriphone lookup; Twilio Lookup as an optional backup).
 *      Only mobiles get texts. Landlines, VoIP and toll-free numbers only get calls.
 *   3. Runs the waterfall (nextTouch_ in Logic.js): email and text are the first touches, calls come after them,
 *      and hot leads (Prospects, marketing leads) get a call within the hour.
 *   4. Builds each text from the Text Templates tab and holds anything that breaks a rule. A person approves text 1.
 *   5. Sends due texts through the SMS Gate app on the Arrow Android phone, a few minutes apart, weekdays only.
 *   6. Replies arrive two ways: instantly from the phone (web app webhook), and hourly from the phone's backup
 *      (SMS Backup & Restore files in Google Drive), which also brings in calls and texts typed by hand.
 *      A reply stops every automated email and text to that company and alerts the founders.
 *   7. Puts due calls on the Call List. The caller picks an outcome; the engine reads it and moves the lead on.
 *   8. Writes the Phone Dashboard for the weekly review.
 *
 * Secrets (SMS Gate login, Veriphone key, Twilio keys) live in Script Properties, set with Texts > Set text keys.
 */

const TT = { QUEUE: 'Text Queue', TPL: 'Text Templates', LOG: 'Phone Log', CALLS: 'Call List', DASH: 'Phone Dashboard' };

// Text Queue columns (1-based)
const T = { PHONE: 1, NAME: 2, FIRST: 3, CO: 4, CID: 5, AID: 6, SEG: 7, VERT: 8, AREA: 9, SENDER: 10, SRC: 11, BASIS: 12,
  CAPTURED: 13, LINE: 14, CHECKED: 15, SRCLINE: 16, FACT: 17, QUESTION: 18, TPL: 19, PREVIEW: 20, CHARS: 21, WHY: 22,
  APPROVED: 23, STATUS: 24, SENT: 25, FIRST_AT: 26, LAST_AT: 27, NEXT: 28, NEXT_DUE: 29, REPLY: 30, CALLS: 31,
  LAST_CALL: 32, CALL_OUT: 33, NOTES: 34, UPDATED: 35, GW_ID: 36 };
const T_HEADER = ['Phone', 'Name', 'First name', 'Company', 'Contact ID', 'Account ID', 'Segment', 'Vertical', 'Area', 'Signed by',
  'Phone source URL', 'Phone basis', 'Captured on', 'Line type', 'Line checked', 'Source line (edit me)', 'Fact (edit me, optional)',
  'Question (edit me)', 'Template', 'Text preview', 'Characters', 'Why held', 'Approved (Y)', 'Status', 'Texts sent',
  'First text', 'Last text', 'Next touch', 'Next touch due', 'Reply', 'Calls made', 'Last call', 'Last call outcome',
  'Notes (not sent)', 'Last update', 'Gateway message ID'];
const T_TEXT_COLS = [T.FIRST, T.SENDER, T.SRCLINE, T.FACT, T.QUESTION, T.TPL];
const TPL_T_HEADER = ['Template ID', 'Vertical', 'Segment', 'Text #', 'Body', 'Active (Y)', 'Notes'];
const PL_HEADER = ['When', 'Direction', 'Kind', 'Phone', 'Name', 'Company', 'Account ID', 'Contact ID', 'Detail', 'Source', 'Key'];
const CL = { DUE: 1, PRI: 2, N: 3, NAME: 4, CO: 5, PHONE: 6, WHY: 7, OWNER: 8, AID: 9, CID: 10, OUTCOME: 11, CALLED: 12, NOTES: 13, STATUS: 14, KEY: 15 };
const CL_HEADER = ['Due', 'Priority', 'Call #', 'Name', 'Company', 'Phone', 'Why', 'Owner', 'Account ID', 'Contact ID',
  'Outcome (pick one)', 'Called on', 'Notes', 'Status', 'Key'];
const T_DONE = ['Replied', 'Opted out', 'Wrong number', 'Stopped', 'Finished'];

// Generic starting values for the text rows in "Outreach Settings". config/texts.js (TEXT_CONFIG.settings) overrides them.
const BASE_TEXT_SETTINGS = [
  ['Texting on', 'No', 'Yes = the text engine sends due texts. No = it still imports, checks lines, builds previews and fills the Call List.'],
  ['Text test mode', 'Yes', 'Yes = every text goes to the Test phone instead of the lead (with the lead\'s number in front). Set No to go live.'],
  ['Test phone', '', 'Your own mobile, for test mode, e.g. +17055550123.'],
  ['Texts signed by', 'Area owner', '"Area owner" = the lead\'s owner (Accounts Owner, else Area owners). Or one first name for everyone.'],
  ['Text gateway URL', 'https://api.sms-gate.app/3rdparty/v1', 'SMS Gate cloud address. Login and password are set with Texts > Set text keys (never in this sheet).'],
  ['Texts daily cap', '20', 'Most texts a day (first texts plus follow-ups). The phone plan has unlimited texts, so this is about looking human, not cost.'],
  ['Text window start', '10:00', 'Texts go out on Send days (above), not on Skip dates.'],
  ['Text window end', '17:00', ''],
  ['Minutes between texts', '4', 'Gap between two texts, so the phone looks like a person.'],
  ['Max characters per text', '300', 'About 2 phone texts.'],
  ['Text after email 1 (business days)', '1', 'Waterfall: text 1 goes this many business days after email 1.'],
  ['Text 2 gap (business days)', '5, 4', 'Business days from text 1 to text 2: first number when the lead also gets emails, second when texts are the first touch.'],
  ['Call after last touch (business days)', '2', 'Cold call 1 is due this many business days after the last email or text.'],
  ['Call 2 gap (business days)', '5', 'Call 2 only if call 1 was No answer, Voicemail or Call back later.'],
  ['New cold calls per day', '10', 'Most cold calls added to the Call List each day (hot leads are not limited).'],
  ['Hot lead call within (hours)', '1', 'Prospects and marketing leads: due this many hours after they appear.'],
  ['Retry after no response (days)', '90', 'After every channel is used with no response, the lead can be retried with a new angle.'],
  ['Marketing lead sources', 'website form|inbound|referral', 'Words (separated by |) in an account\'s Source that make it a marketing lead.'],
  ['Line checks per run', '15', 'Numbers looked up every 5 minutes. Veriphone free plan: 1,000 a month.'],
  ['Phone backup folder ID', '', 'Google Drive folder where SMS Backup & Restore saves its files (the ID is the end of the folder link).'],
  ['Text alerts to', '', 'Who gets an email when a lead replies by text or calls back (separated by ,). Blank = this mailbox.'],
];
const TEXT_SETTINGS = BASE_TEXT_SETTINGS.map(([k, v, note]) => {
  const o = ((typeof TEXT_CONFIG !== 'undefined' && TEXT_CONFIG.settings) || {})[k] || [];
  return [k, o[0] !== undefined ? o[0] : v, o[1] !== undefined ? o[1] : note];
});

// ===================== MENU AND SETUP =====================
function textsMenu_() {
  SpreadsheetApp.getUi().createMenu('Texts')
    .addItem('1. Set up or repair the text tabs', 'setupTexts')
    .addItem('2. Set text keys (phone app, line check)', 'setTextKeys')
    .addItem('3. Connect the phone (replies webhook)', 'connectPhone')
    .addItem('Send a test text to the Test phone', 'sendTestText')
    .addItem('Approve selected texts', 'approveSelectedTexts')
    .addSeparator()
    .addItem('Turn on text autopilot', 'turnOnTextAutopilot')
    .addItem('Turn off text autopilot', 'turnOffTextAutopilot')
    .addItem('Run texts once now', 'runTexts')
    .addItem('Import phone backup now', 'menuImportBackup')
    .addItem('Update phone dashboard', 'writePhoneDashboard')
    .addToUi();
}

function setupTexts() {
  const ss = SpreadsheetApp.getActive();
  const ensure = (name, header) => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (header) {
      if (sh.getMaxColumns() < header.length) sh.insertColumnsAfter(sh.getMaxColumns(), header.length - sh.getMaxColumns());
      if (!sh.getRange(1, 1).getValue()) sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight('bold').setBackground('#d9eaf3');
      else if (sh.getLastColumn() < header.length) sh.getRange(1, sh.getLastColumn() + 1, 1, header.length - sh.getLastColumn())
        .setValues([header.slice(sh.getLastColumn())]).setFontWeight('bold').setBackground('#d9eaf3');
      sh.setFrozenRows(1);
    }
    return sh;
  };
  const list = (vals) => SpreadsheetApp.newDataValidation().requireValueInList(vals, true).setAllowInvalid(false).build();
  const q = ensure(TT.QUEUE, T_HEADER);
  q.getRange(2, T.APPROVED, q.getMaxRows() - 1, 1).setDataValidation(list(['Y', '']));
  q.getRange(2, T.LINE, q.getMaxRows() - 1, 1).setDataValidation(list(['Not checked', 'Mobile', 'Landline', 'VoIP', 'Toll-free', 'Unknown']));
  q.getRange(2, T.SEG, q.getMaxRows() - 1, 1).setDataValidation(list(['Manager', 'Owner-host', 'Company']));
  q.setColumnWidth(T.PREVIEW, 420); q.getRange(2, T.PREVIEW, q.getMaxRows() - 1, 1).setWrap(true);
  [T.SRCLINE, T.FACT, T.QUESTION, T.WHY, T.NOTES].forEach(col => q.setColumnWidth(col, 240));
  const tpl = ensure(TT.TPL, TPL_T_HEADER); tpl.setColumnWidth(5, 560);
  if (tpl.getLastRow() < 2 && typeof DEFAULT_TEXT_TEMPLATES !== 'undefined')
    tpl.getRange(2, 1, DEFAULT_TEXT_TEMPLATES.length, TPL_T_HEADER.length).setValues(DEFAULT_TEXT_TEMPLATES);
  ensure(TT.LOG, PL_HEADER).setColumnWidth(9, 420);
  const cl = ensure(TT.CALLS, CL_HEADER);
  cl.getRange(2, CL.OUTCOME, cl.getMaxRows() - 1, 1).setDataValidation(list(CALL_OUTCOMES));
  cl.getRange(2, CL.PRI, cl.getMaxRows() - 1, 1).setDataValidation(list(['Hot', 'Cold']));
  ensure(TT.DASH);
  // Contacts: two columns at the end for where each phone number was published (sourcing fills them).
  const lt = openLT_(cfg_());
  const con = lt.con;
  if (con) {
    const want = ['Phone source URL', 'Phone basis'];
    if (con.getMaxColumns() < 27) con.insertColumnsAfter(con.getMaxColumns(), 27 - con.getMaxColumns());
    if (!String(con.getRange(1, 26).getValue())) con.getRange(1, 26, 1, 2).setValues([want]).setFontWeight('bold');
  }
  const set = ss.getSheetByName(TABS.SET);
  const have = set.getLastRow() > 1 ? set.getRange(2, 1, set.getLastRow() - 1, 1).getValues().map(r => r[0]) : [];
  TEXT_SETTINGS.filter(s => have.indexOf(s[0]) === -1).forEach(s => set.appendRow(s));
  // Prospects that exist before texting starts are already being handled: don't make hot calls for them.
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('hotSeen')) {
    const acc = lt.acc;
    const seen = acc.getLastRow() > 1 ? acc.getRange(2, 1, acc.getLastRow() - 1, ACC.STATUS).getValues()
      .filter(r => r[0] && String(r[ACC.STATUS - 1]) === 'Prospect').map(r => String(r[0]).trim()) : [];
    props.setProperty('hotSeen', JSON.stringify(seen));
  }
  ss.toast('Text tabs are ready. Next: Texts > Set text keys, then Texts > Connect the phone.', 'Texts', 10);
}

/** Asks for the phone app login and the line-check keys, and keeps them in Script Properties (not in the sheet). */
function setTextKeys() {
  const ui = SpreadsheetApp.getUi(), props = PropertiesService.getScriptProperties();
  const ask = (key, label) => {
    const r = ui.prompt('Texts setup', label + (props.getProperty(key) ? '\n(Already set. Leave blank to keep it.)' : ''), ui.ButtonSet.OK_CANCEL);
    if (r.getSelectedButton() !== ui.Button.OK) return false;
    const v = r.getResponseText().trim();
    if (v) props.setProperty(key, v);
    return true;
  };
  if (!ask('SMSGATE_USER', 'SMS Gate username (in the app: Home > Cloud server)')) return;
  if (!ask('SMSGATE_PASS', 'SMS Gate password (same screen)')) return;
  if (!ask('VERIPHONE_KEY', 'Veriphone API key (veriphone.io > dashboard). Free plan: 1,000 lookups a month.')) return;
  ask('TWILIO_SID', 'Optional backup line check: Twilio Account SID (blank to skip)');
  ask('TWILIO_TOKEN', 'Optional: Twilio Auth Token (blank to skip)');
  ui.alert('Saved. Next: Texts > Connect the phone.');
}

/** Registers this script's web app as the phone's "text received" webhook, so replies arrive within seconds. */
function connectPhone() {
  const ui = SpreadsheetApp.getUi(), props = PropertiesService.getScriptProperties();
  let url = '';
  try { url = ScriptApp.getService().getUrl(); } catch (e) {}
  if (!url) {
    ui.alert('First publish the web app once: Extensions > Apps Script > Deploy > New deployment > type Web app, ' +
      'Execute as: Me, Who has access: Anyone. Then run this again. (Replies still arrive hourly from the phone backup without it.)');
    return;
  }
  if (!props.getProperty('WEBHOOK_TOKEN')) props.setProperty('WEBHOOK_TOKEN', Utilities.getUuid().replace(/-/g, ''));
  const hook = url + '?t=' + props.getProperty('WEBHOOK_TOKEN');
  const res = gateway_(tcfg_(), 'post', '/webhooks', { url: hook, event: 'sms:received' });
  ui.alert(res.ok ? 'Connected. Text a reply to the Arrow phone from your own phone to test it: it should appear in the Phone Log within a minute.'
    : 'The phone app said: ' + res.error + '. Check Texts > Set text keys and that the app shows "Cloud server: online".');
}

function turnOnTextAutopilot() {
  turnOffTextAutopilot();
  ScriptApp.newTrigger('runTexts').timeBased().everyMinutes(5).create();
  ScriptApp.newTrigger('writePhoneDashboard').timeBased().everyHours(1).create();
  const c = tcfg_();
  SpreadsheetApp.getActive().toast('Text autopilot on. Texting on: ' + (c.on ? 'Yes' : 'No') + '. Test mode: ' + (c.testMode ? 'ON' : 'OFF') + '.', 'Texts', 8);
}
function turnOffTextAutopilot() {
  ScriptApp.getProjectTriggers().filter(t => ['runTexts', 'writePhoneDashboard'].indexOf(t.getHandlerFunction()) !== -1)
    .forEach(t => ScriptApp.deleteTrigger(t));
}
function menuImportBackup() { withLock_(() => { const c = tcfg_(); importPhoneBackup_(c, openLT_(cfg_()), new Date(), true); }); }

function approveSelectedTexts() {
  const sh = SpreadsheetApp.getActiveSheet();
  if (sh.getName() !== TT.QUEUE) { SpreadsheetApp.getUi().alert('Select rows on the ' + TT.QUEUE + ' tab first.'); return; }
  const r = sh.getActiveRange();
  const vals = sh.getRange(r.getRow(), 1, r.getNumRows(), T_HEADER.length).getValues();
  let n = 0;
  vals.forEach((v, i) => {
    if (v[T.STATUS - 1] !== 'Needs approval') return;
    sh.getRange(r.getRow() + i, T.APPROVED).setValue('Y');
    sh.getRange(r.getRow() + i, T.STATUS).setValue('Approved');
    n++;
  });
  SpreadsheetApp.getActive().toast(n + ' texts approved. Held rows were skipped.', 'Texts', 6);
}

function sendTestText() {
  const c = tcfg_();
  if (!c.testPhone) { SpreadsheetApp.getUi().alert('Fill Test phone in Outreach Settings first.'); return; }
  const res = gateway_(c, 'post', '/message', { textMessage: { text: 'Test from the ' + BRAND.shortName + ' text engine. Reply to this text to test replies.' }, phoneNumbers: [c.testPhone] });
  SpreadsheetApp.getUi().alert(res.ok ? 'Sent. Check the Test phone.' : 'Not sent: ' + res.error);
}

/** Editing a text cell rebuilds the preview and clears approval. Called from the engine's onEdit. */
function onTextEdit_(e) {
  const sh = e.range.getSheet();
  if (sh.getName() !== TT.QUEUE || e.range.getRow() < 2) return;
  const col = e.range.getColumn(), row = e.range.getRow();
  if (col === T.APPROVED) {
    const st = sh.getRange(row, T.STATUS).getValue();
    if (/^y$/i.test(String(e.value || '')) && st === 'Needs approval') sh.getRange(row, T.STATUS).setValue('Approved');
    if (!e.value && st === 'Approved') sh.getRange(row, T.STATUS).setValue('Needs approval');
    return;
  }
  if (T_TEXT_COLS.indexOf(col) === -1 && col !== T.LINE) return;
  const r = sh.getRange(row, 1, 1, T_HEADER.length).getValues()[0];
  if (Number(r[T.SENT - 1]) > 0) return;
  r[T.APPROVED - 1] = '';
  buildText_(r, tcfg_(), textTemplates_());
  sh.getRange(row, 1, 1, T_HEADER.length).setValues([r]);
}

// ===================== CONFIG =====================
let TCFG_CACHE_ = null;
function tcfg_() {
  if (TCFG_CACHE_) return TCFG_CACHE_;
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.SET);
  const m = {};
  if (sh && sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(([k, v]) => { m[String(k).trim()] = v; });
  const yes = k => /^y/i.test(String(m[k] || ''));
  const num = (k, d) => (m[k] === '' || m[k] === undefined || isNaN(Number(m[k]))) ? d : Number(m[k]);
  const hm = (k, d) => { const s = String(m[k] instanceof Date ? Utilities.formatDate(m[k], BRAND.timeZone, 'HH:mm') : (m[k] || d));
    const p = s.split(':'); return Number(p[0]) * 60 + Number(p[1] || 0); };
  const gaps = String(m['Text 2 gap (business days)'] || '5, 4').split(/[ ,]+/).filter(Boolean).map(Number);
  const props = PropertiesService.getScriptProperties();
  const c = {
    on: yes('Texting on'), testMode: yes('Text test mode') || m['Text test mode'] === undefined,
    testPhone: normPhone_(m['Test phone']), signedBy: String(m['Texts signed by'] || 'Area owner').trim(),
    gateway: String(m['Text gateway URL'] || 'https://api.sms-gate.app/3rdparty/v1').trim().replace(/\/+$/, ''),
    cap: num('Texts daily cap', 20), winStart: hm('Text window start', '10:00'), winEnd: hm('Text window end', '17:00'),
    gapMin: num('Minutes between texts', 4), maxChars: num('Max characters per text', 300),
    sendDays: String(m['Send days'] || 'Mon-Fri'), skip: String(m['Skip dates'] || ''),
    website: String(m['Website'] || BRAND.website || BRAND.mainDomain).trim(),
    wf: { textAfterEmail: num('Text after email 1 (business days)', 1), text2GapEmail: gaps[0] || 5, text2GapNoEmail: gaps[1] || gaps[0] || 4,
      callAfter: num('Call after last touch (business days)', 2), call2Gap: num('Call 2 gap (business days)', 5),
      retryDays: num('Retry after no response (days)', 90) },
    coldCallsPerDay: num('New cold calls per day', 10), hotHours: num('Hot lead call within (hours)', 1),
    marketing: String(m['Marketing lead sources'] || '').trim(), checksPerRun: num('Line checks per run', 15),
    backupFolder: String(m['Phone backup folder ID'] || '').trim(),
    alertTo: String(m['Text alerts to'] || m['Alert email'] || '').trim(),
    user: props.getProperty('SMSGATE_USER') || '', pass: props.getProperty('SMSGATE_PASS') || '',
    veriphone: props.getProperty('VERIPHONE_KEY') || '', twSid: props.getProperty('TWILIO_SID') || '', twToken: props.getProperty('TWILIO_TOKEN') || '',
    senders: parseSenders_(m['Senders']), areaOwners: parseAreaOwners_(m['Area owners']), senderRule: String(m['New leads go to'] || 'Alternate').trim(),
  };
  return (TCFG_CACHE_ = c);
}

// ===================== MAIN RUN =====================
function runTexts() {
  withLock_(() => {
    const c = tcfg_(), now = new Date(), props = PropertiesService.getScriptProperties();
    const lt = openLT_(cfg_());
    if (now.getTime() - Number(props.getProperty('textImport') || 0) > 30 * 60000) {
      importTextRows_(c, lt, now);
      props.setProperty('textImport', String(now.getTime()));
    }
    checkLines_(c, now);
    if (now.getTime() - Number(props.getProperty('backupImport') || 0) > 55 * 60000) {
      importPhoneBackup_(c, lt, now, false);
      props.setProperty('backupImport', String(now.getTime()));
    }
    applyCallOutcomes_(c, lt, now);
    hotLeads_(c, lt, now);
    const plan = refreshTexts_(c, lt, now);
    checkDelivery_(c, now);
    sendTexts_(c, lt, now, plan);
  });
}

// ===================== IMPORT FROM THE LEAD TRACKER =====================
function tq_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TT.QUEUE);
  const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, T_HEADER.length).getValues() : [];
  return { sh, rows };
}
function sourceLine_(source) {
  const lines = (typeof TEXT_CONFIG !== 'undefined' && TEXT_CONFIG.sourceLines) || [];
  for (const [re, text] of lines) {
    const m = String(source || '').match(new RegExp(re, 'i'));
    if (m) return text.replace('{town}', String(m[1] || '').replace(/^the\s+/i, ''));
  }
  return (typeof TEXT_CONFIG !== 'undefined' && TEXT_CONFIG.defaultSourceLine) || '';
}
function isRegistry_(source) {
  const re = (typeof TEXT_CONFIG !== 'undefined' && TEXT_CONFIG.registrySource) || 'licence registry';
  return new RegExp(re, 'i').test(String(source || ''));
}
/** Adds every new phone number from Contacts (column M) and Accounts (column N) to the Text Queue. */
function importTextRows_(c, lt, now) {
  const tq = tq_(), have = {};
  tq.rows.forEach(r => { const p = normPhone_(r[T.PHONE - 1]); if (p) have[p] = 1; });
  const accRows = lt.acc.getLastRow() > 1 ? lt.acc.getRange(2, 1, lt.acc.getLastRow() - 1, 15).getValues() : [];
  const accExtra = {};
  accRows.forEach(r => { accExtra[String(r[0]).trim()] = { units: r[4], source: String(r[6] || ''), srcUrl: String(r[7] || ''), contact: String(r[9] || '').trim(), phone: normPhone_(r[13]) }; });
  const conRows = lt.con.getLastRow() > 1 ? lt.con.getRange(2, 1, lt.con.getLastRow() - 1, Math.max(27, CON.WIDTH)).getValues() : [];
  const add = [], today = ymd_(now), load = {};
  const named = {};
  conRows.forEach(r => { const aid = String(r[1]).trim(); if (String(r[3]).trim() && !named[aid]) named[aid] = r; });
  const mk = (phone, a, x, cid, first, last, src, basis) => {
    const row = new Array(T_HEADER.length).fill('');
    const signer = /^area owner$/i.test(c.signedBy) ? senderForAccount_(c.senders, a.owner, a.area, c.areaOwners, c.senderRule, load) : null;
    row[T.PHONE - 1] = phone; row[T.NAME - 1] = [first, last].filter(Boolean).join(' '); row[T.FIRST - 1] = first || '';
    row[T.CO - 1] = a.name; row[T.CID - 1] = cid || ''; row[T.AID - 1] = a.id;
    row[T.SEG - 1] = isRegistry_(x.source) ? (Number(x.units) > 0 && Number(x.units) < 3 ? 'Owner-host' : 'Manager') : (a.vertical === 'V1' && first ? 'Manager' : 'Company');
    row[T.VERT - 1] = a.vertical; row[T.AREA - 1] = a.area;
    row[T.SENDER - 1] = signer ? signer.first : c.signedBy;
    row[T.SRC - 1] = src; row[T.BASIS - 1] = basis; row[T.CAPTURED - 1] = today;
    row[T.LINE - 1] = isTollFree_(phone) ? 'Toll-free' : 'Not checked';
    row[T.SRCLINE - 1] = sourceLine_(x.lineSource || x.source);
    row[T.SENT - 1] = 0; row[T.CALLS - 1] = 0; row[T.UPDATED - 1] = now;
    row[T.STATUS - 1] = 'New';
    if (!src) { row[T.STATUS - 1] = 'Held'; row[T.WHY - 1] = 'No phone source URL: add the page where this number is published'; }
    return row;
  };
  conRows.forEach(r => {
    const phone = normPhone_(r[12]); // Contacts column M (Phone)
    if (!phone || have[phone]) return;
    const a = lt.accounts[String(r[CON.AID - 1]).trim()];
    if (!a || !a.vertical) return;
    const x = accExtra[a.id] || {};
    const src = String(r[25] || '').trim() || (x.phone === phone ? x.srcUrl : '');
    const basis = String(r[26] || '').trim() || (isRegistry_(x.source) ? 'Published by town STR licence registry' : 'Published on company website or listing');
    // The source line follows where THIS number was found (the contact's own basis), unless it came from a town registry.
    const xx = String(r[26] || '').trim() && !isRegistry_(x.source) ? Object.assign({}, x, { lineSource: String(r[26]) }) : x;
    add.push(mk(phone, a, xx, String(r[0]).trim(), String(r[3]).trim(), String(r[4]).trim(), src, basis));
    have[phone] = 1;
  });
  Object.keys(lt.accounts).forEach(aid => {
    const a = lt.accounts[aid], x = accExtra[aid] || {};
    if (!x.phone || have[x.phone] || !a.vertical) return;
    const n = named[aid];
    const basis = isRegistry_(x.source) ? 'Published by town STR licence registry' : 'Published on company website or listing';
    const row = mk(x.phone, a, x, n ? String(n[0]).trim() : '', n ? String(n[3]).trim() : '', n ? String(n[4]).trim() : '', x.srcUrl, basis);
    // No contact row: show the account's contact name, but leave First name blank ("Hi there") until a person checks
    // the order (town registries sometimes list "Last First").
    if (!n) row[T.NAME - 1] = x.contact || (isRegistry_(x.source) ? a.name : ''); // registry accounts are named after the licence holder
    add.push(row);
    have[x.phone] = 1;
  });
  if (add.length) {
    tq.sh.getRange(tq.sh.getLastRow() + 1, 1, add.length, T_HEADER.length).setValues(add);
    logEvent_('', '', 'text-import', '', '', '', add.length + ' phone numbers added to the Text Queue');
  }
}

// ===================== LINE CHECK =====================
function checkLines_(c, now) {
  if (!c.veriphone && !c.twSid) return;
  const tq = tq_();
  let n = 0;
  tq.rows.forEach((r, i) => {
    if (n >= c.checksPerRun || String(r[T.LINE - 1]) !== 'Not checked') return;
    const phone = normPhone_(r[T.PHONE - 1]);
    if (!phone) return;
    n++;
    const res = lookupLine_(c, phone);
    if (!res) return;
    r[T.LINE - 1] = res.type; r[T.CHECKED - 1] = ymd_(now) + ' ' + res.via; r[T.UPDATED - 1] = now;
    tq.sh.getRange(i + 2, 1, 1, T_HEADER.length).setValues([r]);
  });
}
function lookupLine_(c, phone) {
  const carriers = (typeof TEXT_CONFIG !== 'undefined' && TEXT_CONFIG.mobileCarriers) || [];
  let type = 'Unknown', via = '';
  if (c.veriphone) {
    try {
      const res = UrlFetchApp.fetch('https://api.veriphone.io/v2/verify?phone=' + encodeURIComponent(phone) + '&key=' + encodeURIComponent(c.veriphone), { muteHttpExceptions: true });
      if (res.getResponseCode() === 200) { const j = JSON.parse(res.getContentText()); type = lineTypeFrom_(j, carriers); via = 'Veriphone' + (j.carrier ? ' (' + j.carrier + ')' : ''); }
      else if (res.getResponseCode() === 429 || res.getResponseCode() === 402) { logOnce_('veriphone-limit', 'Veriphone limit reached: line checks wait'); }
    } catch (e) {}
  }
  if (type === 'Unknown' && c.twSid && c.twToken) {
    try {
      const res = UrlFetchApp.fetch('https://lookups.twilio.com/v2/PhoneNumbers/' + encodeURIComponent(phone) + '?Fields=line_type_intelligence',
        { headers: { Authorization: 'Basic ' + Utilities.base64Encode(c.twSid + ':' + c.twToken) }, muteHttpExceptions: true });
      if (res.getResponseCode() === 200) { type = lineTypeFrom_(JSON.parse(res.getContentText()), carriers); via = 'Twilio'; }
    } catch (e) {}
  }
  return via ? { type, via } : null;
}

// ===================== THE WATERFALL =====================
function textTemplates_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TT.TPL);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().filter(r => r[0]).map(r => ({
    id: String(r[0]).trim(), vertical: verticalKey_(r[1]), segment: String(r[2] || '').trim(), step: Number(r[3]) || 1,
    body: String(r[4] || ''), active: /^y/i.test(String(r[5])) }));
}
/** Builds the text-1 preview for an unsent row (in place): Template, Text preview, Characters, Why held, Status. */
function buildText_(r, c, tpls) {
  const ln = String(r[T.LINE - 1] || '');
  if (!ln || ln === 'Not checked') { r[T.STATUS - 1] = 'Needs line check'; return; }
  if (ln !== 'Mobile') { r[T.PREVIEW - 1] = ''; r[T.WHY - 1] = ''; r[T.STATUS - 1] = 'Call only'; return; }
  if (!String(r[T.SRC - 1] || '').trim()) { r[T.WHY - 1] = 'No phone source URL: add the page where this number is published'; r[T.STATUS - 1] = 'Held'; return; }
  let tpl = tpls.find(t => t.id === r[T.TPL - 1] && t.step === 1 && t.active) || pickTextTemplate_(tpls, r[T.VERT - 1], r[T.SEG - 1], 1);
  if (!tpl) { r[T.WHY - 1] = 'No active text 1 template'; r[T.STATUS - 1] = 'Held'; return; }
  r[T.TPL - 1] = tpl.id;
  const text = composeText_(c, tpl, r);
  const problems = textProblems_(text, { maxChars: c.maxChars, company: BRAND.company, step: 1 });
  if (!String(r[T.SRCLINE - 1] || '').trim()) problems.push('Source line is blank (say where we found the number)');
  if (r[T.PREVIEW - 1] && r[T.PREVIEW - 1] !== text) r[T.APPROVED - 1] = '';
  r[T.PREVIEW - 1] = text; r[T.CHARS - 1] = text.length + ' (' + smsSegments_(text) + ' text' + (smsSegments_(text) > 1 ? 's' : '') + ')';
  r[T.WHY - 1] = problems.join('; ');
  r[T.STATUS - 1] = problems.length ? 'Held' : (/^y$/i.test(String(r[T.APPROVED - 1])) ? 'Approved' : 'Needs approval');
}
function composeText_(c, tpl, r) {
  const cell = col => String(r[col - 1] || '').trim();
  const first = cell(T.FIRST);
  const fact = cell(T.FACT);
  const data = {
    hi: first ? 'Hi ' + first + ',' : 'Hi there,', first, sender: cell(T.SENDER) || c.signedBy, company: cell(T.CO),
    area: areaPhrase_(cell(T.AREA)), source_line: sentence_(cell(T.SRCLINE)), fact: fact ? sentence_(fact) + ' ' : '',
    question: sentence_(cell(T.QUESTION)), website: c.website,
  };
  return plainText_(fillTokens_(tpl.body, data)).replace(/\s+([.,?!])/g, '$1');
}

/** Email state for a phone row: the Outreach Queue row for its contact (or account), or a pending email in Contacts. */
function emailState_(lt, eqRows, r) {
  const cid = String(r[T.CID - 1] || ''), aid = String(r[T.AID - 1] || '');
  const mine = eqRows.filter(q => (cid && q[Q.CID - 1] === cid) || (aid && q[Q.AID - 1] === aid));
  const pick = mine.find(q => ['In sequence', 'Replied', 'Unsubscribed'].indexOf(q[Q.STATUS - 1]) !== -1) ||
    mine.find(q => ['Approved', 'Needs approval'].indexOf(q[Q.STATUS - 1]) !== -1) || mine[mine.length - 1];
  if (pick) return { status: pick[Q.STATUS - 1], firstAt: pick[Q.FIRST_AT - 1] || null, lastAt: pick[Q.LAST_AT - 1] || null };
  const pending = aid && lt.conVals.some(x => String(x[CON.AID - 1]).trim() === aid && String(x[CON.EMAIL - 1]).trim() &&
    /^(new|queued)$/i.test(String(x[CON.STATUS - 1]).trim()));
  return pending ? { status: 'Needs approval', firstAt: null, lastAt: null } : null;
}

/**
 * Runs the waterfall on every Text Queue row: updates Next touch, builds text-1 previews, and adds due calls to the Call List.
 * Returns the texts that are due now, for sendTexts_.
 */
function refreshTexts_(c, lt, now) {
  const tq = tq_(), tpls = textTemplates_(), eq = queue_().rows;
  const dnc = phoneDnc_(lt);
  const calls = callList_();
  const openCall = {};
  calls.rows.forEach(r => { if (String(r[CL.STATUS - 1]) !== 'Done') openCall[normPhone_(r[CL.PHONE - 1])] = 1; });
  const props = PropertiesService.getScriptProperties();
  const coldKey = 'coldCalls:' + ymd_(now);
  let coldToday = Number(props.getProperty(coldKey) || 0);
  const newCalls = [], due = [];
  tq.rows.forEach((r, i) => {
    const before = r.join('\u0001');
    const phone = normPhone_(r[T.PHONE - 1]);
    const st = String(r[T.STATUS - 1] || '');
    if (!phone || T_DONE.indexOf(st) !== -1) return;
    const a = lt.accounts[String(r[T.AID - 1] || '')];
    if (isPhoneSuppressed_(phone, r[T.CO - 1], dnc)) { r[T.STATUS - 1] = 'Opted out'; r[T.NEXT - 1] = ''; r[T.WHY - 1] = 'On Do Not Contact'; }
    else {
      const sent = Number(r[T.SENT - 1]) || 0;
      if (sent === 0) buildText_(r, c, tpls);
      const state = { lineType: r[T.LINE - 1], email: emailState_(lt, eq, r), textsSent: sent, lastTextAt: r[T.LAST_AT - 1],
        callsMade: Number(r[T.CALLS - 1]) || 0, lastCallAt: r[T.LAST_CALL - 1], lastCallOutcome: r[T.CALL_OUT - 1],
        replied: false, optedOut: false, accountStatus: a ? a.status : '' };
      const nt = nextTouch_(state, c.wf, now);
      if (nt.action === 'stop') { r[T.STATUS - 1] = 'Stopped'; r[T.NEXT - 1] = ''; r[T.NEXT_DUE - 1] = ''; r[T.WHY - 1] = nt.why; }
      else if (nt.action === 'finish') { r[T.STATUS - 1] = 'Finished'; r[T.NEXT - 1] = 'Retry with a new angle'; r[T.NEXT_DUE - 1] = ymd_(nt.due); r[T.WHY - 1] = nt.why; }
      else if (nt.action === 'wait') { r[T.NEXT - 1] = nt.why; r[T.NEXT_DUE - 1] = ''; if (sent > 0) r[T.STATUS - 1] = 'In sequence'; }
      else if (nt.action === 'text') {
        r[T.NEXT - 1] = 'Text ' + nt.step; r[T.NEXT_DUE - 1] = ymd_(nt.due);
        if (nt.step > 1) r[T.STATUS - 1] = 'In sequence';
        if (ymd_(nt.due) <= ymd_(now)) due.push({ i, step: nt.step }); // due any time on that day, inside the text window
      } else if (nt.action === 'call') {
        r[T.NEXT - 1] = 'Call ' + nt.step + (nt.hot ? ' (hot)' : ''); r[T.NEXT_DUE - 1] = ymd_(nt.due);
        r[T.STATUS - 1] = 'Call list';
        if (ymd_(nt.due) <= ymd_(now) && !openCall[phone] && (nt.hot || coldToday < c.coldCallsPerDay)) {
          newCalls.push(callRow_(nt.due, nt.hot ? 'Hot' : 'Cold', nt.step, r[T.NAME - 1], r[T.CO - 1], phone, nt.why,
            ownerFor_(c, a), r[T.AID - 1], r[T.CID - 1], phone + '|' + nt.step));
          openCall[phone] = 1;
          if (!nt.hot) coldToday++;
        }
      }
    }
    if (r.join('\u0001') !== before) { r[T.UPDATED - 1] = now; tq.sh.getRange(i + 2, 1, 1, T_HEADER.length).setValues([r]); }
  });
  if (newCalls.length) { calls.sh.getRange(calls.sh.getLastRow() + 1, 1, newCalls.length, CL_HEADER.length).setValues(newCalls); props.setProperty(coldKey, String(coldToday)); }
  return { tq, due };
}

// ===================== SENDING =====================
function sendTexts_(c, lt, now, plan) {
  if (!c.on || !plan.due.length) return;
  const tz = BRAND.timeZone;
  if (!isSendDay_(new Date(Utilities.formatDate(now, tz, "yyyy-MM-dd'T'12:00:00")), c.sendDays) || isSkipDate_(ymd_(now), c.skip)) return;
  const nowMin = Number(Utilities.formatDate(now, tz, 'H')) * 60 + Number(Utilities.formatDate(now, tz, 'm'));
  if (nowMin < c.winStart || nowMin >= c.winEnd) return;
  if (!c.user || !c.pass) { logOnce_('text-keys', 'Texts: SMS Gate login not set (Texts > Set text keys)'); return; }
  if (c.testMode && !c.testPhone) { logOnce_('text-test-phone', 'Texts: test mode is on but Test phone is blank'); return; }
  const props = PropertiesService.getScriptProperties();
  const countKey = 'textsSent:' + ymd_(now);
  const sentToday = Number(props.getProperty(countKey) || 0);
  if (sentToday >= c.cap) return;
  if (now.getTime() - Number(props.getProperty('lastTextAt') || 0) < c.gapMin * 60000) return;
  if (!phoneOnline_(c, now)) return;
  const tq = plan.tq, eq = queue_().rows, today = ymd_(now), tpls = textTemplates_();
  const emailedToday = {};
  eq.forEach(q => { if (q[Q.LAST_AT - 1] instanceof Date && ymd_(q[Q.LAST_AT - 1]) === today) emailedToday[q[Q.AID - 1]] = 1; });
  const dnc = phoneDnc_(lt);
  // Follow-ups first, then first texts; denser areas first.
  const order = plan.due.slice().sort((x, y) => y.step - x.step || areaRank_(tq.rows[x.i][T.AREA - 1]) - areaRank_(tq.rows[y.i][T.AREA - 1]));
  for (const d of order) {
    const r = tq.rows[d.i];
    const aid = String(r[T.AID - 1] || ''), phone = normPhone_(r[T.PHONE - 1]);
    if (d.step === 1 && !(r[T.STATUS - 1] === 'Approved' && /^y$/i.test(String(r[T.APPROVED - 1])))) continue;
    if (aid && emailedToday[aid]) continue;
    if (isPhoneSuppressed_(phone, r[T.CO - 1], dnc)) continue;
    const a = lt.accounts[aid];
    if (a && ['Lead', 'Contacted'].indexOf(a.status) === -1) continue;
    let text = r[T.PREVIEW - 1];
    let tplId = r[T.TPL - 1];
    if (d.step > 1) {
      const tpl = pickTextTemplate_(tpls, r[T.VERT - 1], r[T.SEG - 1], d.step);
      if (!tpl) { logOnce_('no-text-tpl-' + d.step, 'Texts: no active template for text ' + d.step); continue; }
      text = composeText_(c, tpl, r); tplId = tpl.id;
      const p = textProblems_(text, { maxChars: c.maxChars, company: BRAND.company, step: d.step });
      if (p.length) { r[T.WHY - 1] = 'Text ' + d.step + ': ' + p.join('; '); tq.sh.getRange(d.i + 2, 1, 1, T_HEADER.length).setValues([r]); continue; }
    }
    const to = c.testMode ? c.testPhone : phone;
    const body = c.testMode ? '[TEST to ' + phone + '] ' + text : text;
    const res = gateway_(c, 'post', '/message', { textMessage: { text: body }, phoneNumbers: [to], withDeliveryReport: true });
    if (!res.ok) { logEvent_(r[T.CID - 1], aid, 'text-error', d.step, tplId, phone, res.error, ''); return; }
    if (c.testMode) {
      // A test text doesn't count for the lead: the row goes back to approval so the real text goes out after going live.
      if (d.step === 1) { r[T.APPROVED - 1] = ''; r[T.STATUS - 1] = 'Needs approval'; }
      r[T.WHY - 1] = 'Test text ' + d.step + ' went to the Test phone ' + ymd_(now) + (d.step === 1 ? ': approve again to send for real' : '');
    } else {
      r[T.SENT - 1] = d.step; r[T.LAST_AT - 1] = now; if (d.step === 1) r[T.FIRST_AT - 1] = now;
      r[T.GW_ID - 1] = (res.data && res.data.id) || ''; r[T.STATUS - 1] = 'In sequence'; r[T.WHY - 1] = '';
    }
    r[T.UPDATED - 1] = now;
    tq.sh.getRange(d.i + 2, 1, 1, T_HEADER.length).setValues([r]);
    phoneLog_(now, 'Out', 'Text', phone, r, text, c.testMode ? 'Engine (test)' : 'Engine', 'gw-' + (r[T.GW_ID - 1] || now.getTime()));
    if (!c.testMode) ltTouchCh_(lt, { channel: 'Text', aid, n: d.step, summary: 'Text ' + d.step + ' sent: "' + text.slice(0, 120) + '"',
      outcome: 'Sent', next: 'Wait for reply', by: r[T.SENDER - 1], cid: r[T.CID - 1], tpl: tplId });
    props.setProperty(countKey, String(sentToday + 1));
    props.setProperty('lastTextAt', String(now.getTime()));
    return; // one text per run: texts go out a few minutes apart
  }
}
/** Text failed (e.g. not a mobile after all): hold the row and put the number on the call path. */
function checkDelivery_(c, now) {
  if (!c.user) return;
  const tq = tq_();
  tq.rows.forEach((r, i) => {
    const id = r[T.GW_ID - 1], last = r[T.LAST_AT - 1];
    if (!id || !(last instanceof Date) || now - last < 10 * 60000 || now - last > 2 * 86400000 || /delivered|failed/i.test(String(r[T.WHY - 1]))) return;
    const res = gateway_(c, 'get', '/message/' + encodeURIComponent(id));
    if (!res.ok || !res.data) return;
    const state = String(res.data.state || '');
    if (/failed/i.test(state)) {
      const err = ((res.data.recipients || [])[0] || {}).error || 'failed';
      r[T.WHY - 1] = 'Text failed: ' + err; r[T.LINE - 1] = 'Unknown'; r[T.STATUS - 1] = 'Call list';
      tq.sh.getRange(i + 2, 1, 1, T_HEADER.length).setValues([r]);
    } else if (/delivered/i.test(state) && !/test mode/i.test(String(r[T.WHY - 1]))) {
      r[T.WHY - 1] = 'Delivered'; tq.sh.getRange(i + 2, 1, 1, T_HEADER.length).setValues([r]);
    }
  });
}
function phoneOnline_(c, now) {
  const res = gateway_(c, 'get', '/devices');
  if (!res.ok || !Array.isArray(res.data) || !res.data.length) { logOnce_('phone-offline', 'Texts: could not reach the phone app: ' + (res.error || 'no device')); return false; }
  const seen = Math.max.apply(null, res.data.map(d => new Date(d.lastSeen || 0).getTime()));
  if (now.getTime() - seen > 30 * 60000) {
    const p = PropertiesService.getScriptProperties(), k = 'offlineAlert:' + ymd_(now);
    if (!p.getProperty(k)) { p.setProperty(k, '1'); alert_(c, 'Arrow phone is offline', 'The Arrow phone has not checked in for over 30 minutes, so texts are on hold. Check it is on, charging, on Wi-Fi, and the SMS Gate app is running.'); }
    return false;
  }
  return true;
}
/** Calls the SMS Gate cloud API. Returns {ok, data, error}. */
function gateway_(c, method, path, body) {
  try {
    const opt = { method, muteHttpExceptions: true, headers: { Authorization: 'Basic ' + Utilities.base64Encode(c.user + ':' + c.pass) } };
    if (body) { opt.contentType = 'application/json'; opt.payload = JSON.stringify(body); }
    const res = UrlFetchApp.fetch(c.gateway + path, opt);
    const code = res.getResponseCode(), txt = res.getContentText();
    let data = null; try { data = JSON.parse(txt); } catch (e) {}
    return code >= 200 && code < 300 ? { ok: true, data } : { ok: false, error: code + ' ' + String(txt).slice(0, 160) };
  } catch (e) { return { ok: false, error: String(e).slice(0, 160) }; }
}

// ===================== REPLIES (WEBHOOK AND PHONE BACKUP) =====================
/** The phone app posts here when a text arrives (Texts > Connect the phone). */
function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  if (!e || !e.parameter || e.parameter.t !== props.getProperty('WEBHOOK_TOKEN')) return ContentService.createTextOutput('no');
  let j = {};
  try { j = JSON.parse(e.postData.contents); } catch (err) { return ContentService.createTextOutput('bad'); }
  if (j.event !== 'sms:received' || !j.payload) return ContentService.createTextOutput('ok');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return ContentService.createTextOutput('busy');
  try {
    const p = j.payload;
    handleIncoming_(tcfg_(), openLT_(cfg_()), normPhone_(p.sender || p.phoneNumber), String(p.message || ''),
      new Date(p.receivedAt || Date.now()), 'Text', 'Phone app', 'wh-' + (j.id || p.messageId || Date.now()));
  } finally { lock.releaseLock(); }
  return ContentService.createTextOutput('ok');
}

/**
 * A lead texted or called. kind = 'Text' | 'Call'.
 * Stops every automated email and text to the company, logs it everywhere, and alerts the founders.
 */
function handleIncoming_(c, lt, phone, body, at, kind, source, key) {
  if (!phone) return;
  const log = phoneLogIndex_();
  if (log.keys[key]) return;
  if (kind === 'Text' && log.recentIn.some(x => x.phone === phone && x.body === body && Math.abs(x.at - at) < 20 * 60000)) return;
  const tq = tq_();
  const i = tq.rows.findIndex(r => normPhone_(r[T.PHONE - 1]) === phone);
  const r = i >= 0 ? tq.rows[i] : null;
  const who = r ? (r[T.NAME - 1] || r[T.CO - 1] || phone) : phone;
  phoneLog_(at, 'In', kind, phone, r, kind === 'Text' ? body : body || 'Incoming call', source, key);
  if (!r) { if (kind === 'Text') alert_(c, 'Text from an unknown number ' + phone, 'Message: ' + body + '\n\nIt is not in the Text Queue. Reply from the Arrow phone if it is a lead.'); return; }
  const aid = String(r[T.AID - 1] || '');
  const cls = kind === 'Text' ? classifyText_(body) : 'reply';
  if (cls === 'stop' || cls === 'wrong-number') {
    r[T.STATUS - 1] = cls === 'stop' ? 'Opted out' : 'Wrong number'; r[T.REPLY - 1] = body; r[T.NEXT - 1] = ''; r[T.NEXT_DUE - 1] = '';
    // STOP blocks the whole company (texts and emails). A wrong number blocks only that number.
    if (cls === 'stop') addPhoneDnc_(lt, r[T.CO - 1], phone, 'Texted STOP ' + ymd_(at));
    else addPhoneDnc_(lt, '', phone, 'Wrong number for ' + (r[T.CO - 1] || '?') + ' ' + ymd_(at));
    if (cls === 'stop' && c.on && !c.testMode) gateway_(c, 'post', '/message', { textMessage: { text: 'You are unsubscribed from ' + BRAND.company + ' texts. Sorry for the bother.' }, phoneNumbers: [phone] });
    ltTouchCh_(lt, { channel: 'Text', aid, n: r[T.SENT - 1], summary: (cls === 'stop' ? 'Opted out by text' : 'Wrong number') + ': "' + body.slice(0, 80) + '"',
      outcome: cls === 'stop' ? 'Unsubscribe' : 'Wrong number', next: cls === 'stop' ? 'None: on Do Not Contact' : 'Find another contact', cid: r[T.CID - 1] });
  } else {
    r[T.STATUS - 1] = 'Replied'; r[T.REPLY - 1] = kind === 'Call' ? 'Called us back ' + ymd_(at) : body; r[T.NEXT - 1] = 'A person takes over'; r[T.NEXT_DUE - 1] = '';
    stopEmailsFor_(lt, aid, kind === 'Call' ? 'Called back' : 'Replied by text: ' + body.slice(0, 200));
    if (aid) ltSetAccount_(lt, aid, { next: (kind === 'Call' ? 'CALL-BACK from ' : 'TEXT REPLY from ') + who + (kind === 'Text' ? ': "' + body.slice(0, 120) + '"' : '') +
      ': answer from the ' + BRAND.shortName + ' phone, then set Status (Prospect, Lost...)', nextDate: ymd_(at) });
    ltTouchCh_(lt, { channel: kind, aid, n: r[T.SENT - 1], summary: kind === 'Call' ? 'Called us back' : 'Text reply: "' + body.slice(0, 120) + '"',
      outcome: 'Replied - needs review', next: 'Answer the reply', cid: r[T.CID - 1] });
    alert_(c, (kind === 'Call' ? 'Call-back from ' : 'Text reply from ') + who,
      (kind === 'Text' ? 'They wrote: ' + body + '\n\n' : '') + 'Company: ' + (r[T.CO - 1] || '') + '\nPhone: ' + phone +
      '\n\nAll automated emails and texts to this company have stopped. Answer from the ' + BRAND.shortName + ' phone.');
  }
  r[T.UPDATED - 1] = new Date();
  tq.sh.getRange(i + 2, 1, 1, T_HEADER.length).setValues([r]);
}
/** A reply on the phone stops the email sequence for the same company. */
function stopEmailsFor_(lt, aid, why) {
  if (!aid) return;
  const qs = queue_();
  qs.rows.forEach((q, i) => {
    if (q[Q.AID - 1] !== aid || ['In sequence', 'Approved', 'Needs approval', 'Held'].indexOf(q[Q.STATUS - 1]) === -1) return;
    q[Q.STATUS - 1] = 'Replied'; q[Q.REPLY - 1] = why; q[Q.NEXT - 1] = ''; q[Q.UPDATED - 1] = new Date();
    qs.sh.getRange(i + 2, 1, 1, Q_HEADER.length).setValues([q]);
    ltSetContact_(lt, q[Q.CID - 1], { status: 'Replied', next: '', note: why.slice(0, 120) });
  });
}

/**
 * Reads SMS Backup & Restore files (sms-*.xml, calls-*.xml) from the Drive folder in Settings.
 * Only numbers already in the Text Queue or Call List are read; everything else on the phone is ignored.
 */
function importPhoneBackup_(c, lt, now, verbose) {
  if (!c.backupFolder) { if (verbose) SpreadsheetApp.getActive().toast('Fill "Phone backup folder ID" in Outreach Settings first.', 'Texts', 8); return; }
  const props = PropertiesService.getScriptProperties();
  const since = Number(props.getProperty('backupSince') || 0);
  let folder;
  try { folder = DriveApp.getFolderById(c.backupFolder); } catch (e) { logOnce_('backup-folder', 'Texts: cannot open the phone backup folder'); return; }
  const known = {};
  tq_().rows.forEach(r => { const p = normPhone_(r[T.PHONE - 1]); if (p) known[p] = r; });
  callList_().rows.forEach(r => { const p = normPhone_(r[CL.PHONE - 1]); if (p && !known[p]) known[p] = null; });
  const log = phoneLogIndex_();
  const cutoff = Math.max(since - 86400000, now.getTime() - 14 * 86400000);
  const files = folder.getFiles();
  let newest = since, n = 0;
  while (files.hasNext()) {
    const f = files.next();
    const name = f.getName(), mod = f.getLastUpdated().getTime();
    if (mod <= since || !/^(sms|calls)-.*\.xml$/i.test(name)) continue;
    newest = Math.max(newest, mod);
    let root;
    try { root = XmlService.parse(f.getBlob().getDataAsString()).getRootElement(); } catch (e) { continue; }
    const attr = (el, k) => { const a = el.getAttribute(k); return a ? a.getValue() : ''; };
    if (/^sms/i.test(name)) {
      root.getChildren('sms').forEach(el => {
        const at = Number(attr(el, 'date')), phone = normPhone_(attr(el, 'address'));
        if (!phone || at < cutoff || !(phone in known)) return;
        const body = attr(el, 'body'), type = attr(el, 'type'), key = 'bk-sms-' + at + '-' + phone;
        if (log.keys[key]) return;
        if (type === '1') { handleIncoming_(c, lt, phone, body, new Date(at), 'Text', 'Phone backup', key); n++; }
        else if (type === '2' && !log.recentOut.some(x => x.phone === phone && x.body === body && Math.abs(x.at - at) < 20 * 60000)) {
          phoneLog_(new Date(at), 'Out', 'Text', phone, known[phone], body, 'Phone backup (typed by hand)', key); n++;
        }
      });
    } else {
      root.getChildren('call').forEach(el => {
        const at = Number(attr(el, 'date')), phone = normPhone_(attr(el, 'number'));
        if (!phone || at < cutoff || !(phone in known)) return;
        const type = attr(el, 'type'), secs = Number(attr(el, 'duration')) || 0, key = 'bk-call-' + at + '-' + phone;
        if (log.keys[key]) return;
        const kinds = { '1': 'Incoming call', '2': 'Outgoing call', '3': 'Missed call', '4': 'Voicemail', '5': 'Rejected call' };
        const detail = (kinds[type] || 'Call') + (secs ? ', ' + Math.round(secs / 6) / 10 + ' min' : '');
        if (type === '2') { phoneLog_(new Date(at), 'Out', 'Call', phone, known[phone], detail, 'Phone backup', key); markCalled_(phone, new Date(at)); n++; }
        else if (['1', '3', '4'].indexOf(type) !== -1) { handleIncoming_(c, lt, phone, detail, new Date(at), 'Call', 'Phone backup', key); n++; }
      });
    }
  }
  if (newest > since) props.setProperty('backupSince', String(newest));
  if (verbose) SpreadsheetApp.getActive().toast(n + ' new texts and calls imported from the phone backup.', 'Texts', 8);
}

// ===================== CALLS =====================
function callList_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TT.CALLS);
  const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, CL_HEADER.length).getValues() : [];
  return { sh, rows };
}
function callRow_(due, pri, n, name, co, phone, why, owner, aid, cid, key) {
  const row = new Array(CL_HEADER.length).fill('');
  row[CL.DUE - 1] = due instanceof Date ? Utilities.formatDate(due, BRAND.timeZone, 'yyyy-MM-dd HH:mm') : due;
  row[CL.PRI - 1] = pri; row[CL.N - 1] = n; row[CL.NAME - 1] = name || ''; row[CL.CO - 1] = co || ''; row[CL.PHONE - 1] = phone;
  row[CL.WHY - 1] = why; row[CL.OWNER - 1] = owner || ''; row[CL.AID - 1] = aid || ''; row[CL.CID - 1] = cid || '';
  row[CL.STATUS - 1] = 'Open'; row[CL.KEY - 1] = key;
  return row;
}
function ownerFor_(c, a) {
  if (!a) return c.signedBy;
  const s = senderForAccount_(c.senders, a.owner, a.area, c.areaOwners, c.senderRule, {});
  return s ? s.first : c.signedBy;
}
/** The phone backup shows a call was made: fill "Called on" so the caller only has to pick the outcome. */
function markCalled_(phone, at) {
  const cl = callList_();
  cl.rows.forEach((r, i) => {
    if (normPhone_(r[CL.PHONE - 1]) === phone && r[CL.STATUS - 1] === 'Open' && !r[CL.CALLED - 1])
      cl.sh.getRange(i + 2, CL.CALLED).setValue(Utilities.formatDate(at, BRAND.timeZone, 'yyyy-MM-dd HH:mm'));
  });
}
/** Reads outcomes picked on the Call List and moves each lead on. */
function applyCallOutcomes_(c, lt, now) {
  const cl = callList_(), tq = tq_();
  cl.rows.forEach((r, i) => {
    const out = String(r[CL.OUTCOME - 1] || '');
    if (!out || r[CL.STATUS - 1] === 'Done') return;
    const phone = normPhone_(r[CL.PHONE - 1]), aid = String(r[CL.AID - 1] || '');
    const at = toDate_(r[CL.CALLED - 1]) || now;
    const eff = callOutcomeEffect_(out);
    const ti = tq.rows.findIndex(x => normPhone_(x[T.PHONE - 1]) === phone);
    if (ti >= 0) {
      const t = tq.rows[ti];
      t[T.CALLS - 1] = (Number(t[T.CALLS - 1]) || 0) + 1; t[T.LAST_CALL - 1] = at; t[T.CALL_OUT - 1] = out;
      if (eff.stop) { t[T.STATUS - 1] = eff.dnc ? 'Opted out' : eff.wrongNumber ? 'Wrong number' : out === 'Interested' ? 'Replied' : 'Stopped'; t[T.NEXT - 1] = ''; t[T.NEXT_DUE - 1] = ''; t[T.WHY - 1] = 'Call: ' + out; }
      t[T.UPDATED - 1] = now;
      tq.sh.getRange(ti + 2, 1, 1, T_HEADER.length).setValues([t]);
    }
    if (eff.stop && !eff.wrongNumber) stopEmailsFor_(lt, aid, 'Call outcome: ' + out);
    if (eff.dnc) addPhoneDnc_(lt, r[CL.CO - 1], phone, out + ' ' + ymd_(at));
    if (eff.wrongNumber) addPhoneDnc_(lt, '', phone, 'Wrong number for ' + (r[CL.CO - 1] || '?') + ' ' + ymd_(at));
    if (aid && eff.accountStatus) ltSetAccount_(lt, aid, { status: eff.accountStatus });
    if (aid && eff.next) ltSetAccount_(lt, aid, { next: eff.next + (r[CL.NOTES - 1] ? ' (' + String(r[CL.NOTES - 1]).slice(0, 100) + ')' : ''), nextDate: ymd_(now) });
    ltTouchCh_(lt, { channel: 'Call', aid, n: r[CL.N - 1], summary: 'Call ' + r[CL.N - 1] + ': ' + out + (r[CL.NOTES - 1] ? ' - ' + String(r[CL.NOTES - 1]).slice(0, 100) : ''),
      outcome: out, next: eff.next || 'Waterfall continues', by: r[CL.OWNER - 1], cid: r[CL.CID - 1] });
    phoneLog_(at, 'Out', 'Call', phone, ti >= 0 ? tq.rows[ti] : null, 'Outcome: ' + out + (r[CL.NOTES - 1] ? ' - ' + r[CL.NOTES - 1] : ''), 'Call List', 'cl-' + r[CL.KEY - 1] + '-' + out);
    cl.sh.getRange(i + 2, CL.STATUS).setValue('Done');
    if (!r[CL.CALLED - 1]) cl.sh.getRange(i + 2, CL.CALLED).setValue(Utilities.formatDate(at, BRAND.timeZone, 'yyyy-MM-dd HH:mm'));
  });
}
/** Prospects and marketing leads get a call within the hour, once. */
function hotLeads_(c, lt, now) {
  const props = PropertiesService.getScriptProperties();
  const seen = JSON.parse(props.getProperty('hotSeen') || '[]');
  const accRows = lt.acc.getLastRow() > 1 ? lt.acc.getRange(2, 1, lt.acc.getLastRow() - 1, 15).getValues() : [];
  const mkt = c.marketing ? new RegExp(c.marketing, 'i') : null;
  const cl = callList_(), add = [];
  const due = new Date(now.getTime() + c.hotHours * 3600000);
  accRows.forEach(r => {
    const aid = String(r[0]).trim();
    if (!aid || seen.indexOf(aid) !== -1) return;
    const a = lt.accounts[aid];
    if (!a) return;
    const isProspect = a.status === 'Prospect';
    const isMarketing = mkt && mkt.test(String(r[6] || '')) && ['Lead', 'Contacted'].indexOf(a.status) !== -1;
    if (!isProspect && !isMarketing) return;
    let phone = normPhone_(r[13]);
    if (!phone) { const x = lt.conVals.find(cn => String(cn[CON.AID - 1]).trim() === aid && normPhone_(cn[12])); if (x) phone = normPhone_(x[12]); }
    add.push(callRow_(due, 'Hot', 1, '', a.name, phone || '(no phone: email them today)', isProspect ? 'Prospect: call within the hour' : 'Marketing lead: call within the hour',
      ownerFor_(c, a), aid, '', 'HOT-' + aid));
    seen.push(aid);
  });
  if (add.length) {
    cl.sh.getRange(cl.sh.getLastRow() + 1, 1, add.length, CL_HEADER.length).setValues(add);
    alert_(c, add.length + ' hot lead call' + (add.length > 1 ? 's' : '') + ' on the Call List', add.map(r => r[CL.CO - 1] + ' ' + r[CL.PHONE - 1] + ' (' + r[CL.WHY - 1] + ', ' + r[CL.OWNER - 1] + ')').join('\n'));
  }
  props.setProperty('hotSeen', JSON.stringify(seen));
}

// ===================== LOGS, DNC, ALERTS =====================
function phoneLog_(at, dir, kind, phone, r, detail, source, key) {
  const sh = SpreadsheetApp.getActive().getSheetByName(TT.LOG);
  sh.appendRow([at, dir, kind, phone, r ? r[T.NAME - 1] || '' : '', r ? r[T.CO - 1] || '' : '', r ? r[T.AID - 1] || '' : '', r ? r[T.CID - 1] || '' : '',
    String(detail || '').slice(0, 500), source, key]);
}
function phoneLogIndex_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TT.LOG);
  const rows = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, PL_HEADER.length).getValues() : [];
  const keys = {}, recentIn = [], recentOut = [], cut = Date.now() - 15 * 86400000;
  rows.forEach(r => {
    if (r[10]) keys[r[10]] = 1;
    const at = r[0] instanceof Date ? r[0].getTime() : 0;
    if (at > cut && r[2] === 'Text') (r[1] === 'In' ? recentIn : recentOut).push({ phone: normPhone_(r[3]), body: String(r[8]), at });
  });
  return { keys, recentIn, recentOut };
}
function phoneDnc_(lt) {
  return lt.dncSh.getLastRow() > 1 ? lt.dncSh.getRange(2, 1, lt.dncSh.getLastRow() - 1, 3).getValues()
    .map(r => ({ company: r[0], email: r[1], phone: r[2] })).filter(d => d.company || d.email || d.phone) : [];
}
function addPhoneDnc_(lt, company, phone, reason) {
  if (isPhoneSuppressed_(phone, '', phoneDnc_(lt))) return;
  const row = firstEmptyRow_(lt.dncSh, 1);
  lt.dncSh.getRange(row, 1, 1, 6).setValues([[company || '', '', phone, reason, ymd_(new Date()), 'Text Engine']]);
}
/** Touches row with any channel: Date | Account ID | (C formula) | Channel | Touch # | Summary | Outcome | Next action | By | Contact ID | Template | Message ID */
function ltTouchCh_(lt, t) {
  const sh = lt.touches, row = firstEmptyRow_(sh, 1);
  sh.getRange(row, 1, 1, 2).setValues([[ymd_(new Date()), t.aid || '']]);
  sh.getRange(row, 4, 1, 9).setValues([[t.channel, t.n || '', t.summary || '', t.outcome || '', t.next || '', 'Text Engine' + (t.by ? ' (' + t.by + ')' : ''), t.cid || '', t.tpl || '', '']]);
}
function alert_(c, subject, body) {
  try { MailApp.sendEmail(c.alertTo || Session.getEffectiveUser().getEmail(), BRAND.shortName + ': ' + subject, body + '\n\n(Text Engine, ' + SpreadsheetApp.getActive().getUrl() + ')'); } catch (e) {}
}

// ===================== WEEKLY REVIEW =====================
/** Phone Dashboard: the waterfall at a glance, for the weekly review. */
function writePhoneDashboard() {
  const rows = tq_().rows, calls = callList_().rows, now = new Date();
  const count = (arr, f) => arr.filter(f).length;
  const out = [[BRAND.shortName + ' Phone Dashboard', 'Updated ' + Utilities.formatDate(now, BRAND.timeZone, 'EEE MMM d, HH:mm'), ''], ['', '', ''], ['Text Queue', 'Numbers', '']];
  ['New', 'Needs line check', 'Needs approval', 'Approved', 'Held', 'Waiting', 'In sequence', 'Call only', 'Call list', 'Replied', 'Opted out', 'Wrong number', 'Stopped', 'Finished']
    .forEach(s => out.push(['   ' + s, count(rows, r => r[T.STATUS - 1] === s), '']));
  out.push(['', '', ''], ['Line types', 'Numbers', '']);
  ['Mobile', 'Landline', 'VoIP', 'Toll-free', 'Unknown', 'Not checked'].forEach(s => out.push(['   ' + s, count(rows, r => r[T.LINE - 1] === s), '']));
  const group = (title, key) => {
    out.push(['', '', ''], [title, 'Replied / texted', 'Reply rate (opt-outs)']);
    const g = {};
    rows.filter(r => Number(r[T.SENT - 1]) > 0).forEach(r => {
      const k = key(r) || '(none)'; g[k] = g[k] || { s: 0, rep: 0, opt: 0 };
      g[k].s++; if (r[T.STATUS - 1] === 'Replied') g[k].rep++; if (r[T.STATUS - 1] === 'Opted out') g[k].opt++;
    });
    Object.keys(g).sort().forEach(k => out.push(['   ' + k, g[k].rep + ' / ' + g[k].s, Math.round(100 * g[k].rep / g[k].s) + '% (' + g[k].opt + ')']));
  };
  group('By template', r => r[T.TPL - 1]); group('By segment', r => r[T.SEG - 1]); group('By vertical', r => r[T.VERT - 1]);
  group('By texts sent before reply', r => String(r[T.SENT - 1])); group('By area', r => r[T.AREA - 1]);
  out.push(['', '', ''], ['Calls', 'Count', '']);
  out.push(['   Open', count(calls, r => r[CL.STATUS - 1] === 'Open'), ''], ['   Open and hot', count(calls, r => r[CL.STATUS - 1] === 'Open' && r[CL.PRI - 1] === 'Hot'), '']);
  CALL_OUTCOMES.forEach(o => out.push(['   ' + o, count(calls, r => r[CL.OUTCOME - 1] === o), '']));
  const sh = SpreadsheetApp.getActive().getSheetByName(TT.DASH);
  sh.clear();
  sh.getRange(1, 1, out.length, 3).setValues(out);
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  sh.setColumnWidth(1, 300); sh.setColumnWidth(2, 200); sh.setColumnWidth(3, 220);
}
