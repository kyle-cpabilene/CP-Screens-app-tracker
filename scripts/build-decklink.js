// Builds the DeckLink module (macadam) for Electron on the Mac.
// macadam 2.0.18 does not compile against current Node/Electron headers
// without NODE_API_EXPERIMENTAL_BASIC_ENV_OPT_OUT, so add that define first.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const onlyMac = process.argv.includes('--if-mac');
if (onlyMac && process.platform !== 'darwin') {
  console.log('CP Screens: skipping the DeckLink module (not a Mac). Outputs will use windows.');
  process.exit(0);
}

let dir;
try {
  dir = path.dirname(require.resolve('macadam/package.json'));
} catch {
  console.log('CP Screens: macadam is not installed, so DeckLink output is off. Outputs will use windows.');
  process.exit(0);
}

const gyp = path.join(dir, 'binding.gyp');
const src = fs.readFileSync(gyp, 'utf8');
if (!src.includes('NODE_API_EXPERIMENTAL_BASIC_ENV_OPT_OUT')) {
  fs.writeFileSync(gyp, src.replace('"target_name" : "macadam",', '"target_name" : "macadam",\n    "defines": [ "NODE_API_EXPERIMENTAL_BASIC_ENV_OPT_OUT" ],'));
  console.log('CP Screens: patched macadam/binding.gyp');
}

const bin = path.join(__dirname, '..', 'node_modules', '.bin', process.platform === 'win32' ? 'electron-rebuild.cmd' : 'electron-rebuild');
const r = spawnSync(bin, ['-f', '-w', 'macadam'], { stdio: 'inherit' });
if (r.status !== 0) {
  console.log('\nCP Screens: the DeckLink module did not build. The app still runs with window outputs.');
  console.log('Check: Blackmagic Desktop Video is installed, and Xcode command line tools (xcode-select --install).');
  process.exit(onlyMac ? 0 : 1);
}
console.log('CP Screens: DeckLink module built for Electron.');
