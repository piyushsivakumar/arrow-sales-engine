// Builds dist/Code.gs: the one file you paste into Apps Script (Extensions > Apps Script > Code.gs).
// Run from the repo root:  node scripts/build.js   (or: npm run build)
//
// Order matters: config first (BRAND, templates), then the rules (Logic), then the engine.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..');
const FILES = ['config/brand.js', 'config/texts.js', 'apps-script/Logic.js', 'config/templates.js', 'apps-script/Engine.js', 'apps-script/Texts.js'];

function build() {
  const version = (fs.readFileSync(path.join(root, 'apps-script/Engine.js'), 'utf8').match(/v\d+\.\d+(\.\d+)?/) || ['?'])[0];
  const parts = FILES.map(f => '// ----- ' + f + ' -----\n' + fs.readFileSync(path.join(root, f), 'utf8').trimEnd() + '\n');
  const head = '// ===== Outreach Engine ' + version + ', built from github repo arrow-sales-engine. ' +
    'Paste this whole file into Extensions > Apps Script > Code.gs. Do not edit here: edit the repo and rebuild. =====\n\n';
  const out = head + parts.join('\n');
  fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist/Code.gs'), out);
  fs.copyFileSync(path.join(root, 'apps-script/appsscript.json'), path.join(root, 'dist/appsscript.json'));
  return out;
}

module.exports = { FILES, build };
if (require.main === module) { build(); console.log('Wrote dist/Code.gs and dist/appsscript.json'); }
