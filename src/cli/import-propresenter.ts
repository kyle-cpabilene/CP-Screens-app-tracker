// Command-line import, for running on the booth Mac:
//   npm run import:propresenter -- "/path/to/ProPresenter"
// Reads ProPresenter (never writes to it) and saves into the CP Screens library.

import * as fs from 'node:fs';
import * as path from 'node:path';
import { applyImport } from '../core/importer';
import { importProPresenter } from '../core/propresenter';
import { LibraryStore } from '../core/store';

const src = process.argv[2];
if (!src) {
  console.error('Usage: npm run import:propresenter -- "<ProPresenter folder>" [library folder]');
  process.exit(1);
}
const store = new LibraryStore(process.argv[3] || undefined);
const protoDir = path.resolve(__dirname, '../../../proto');
const report = importProPresenter(src, protoDir);
const result = applyImport(store, report);
const out = path.join(store.dir, 'import-report.md');
fs.writeFileSync(out, result.markdown);
console.log(result.markdown);
console.log(`Library: ${store.dir}\nReport: ${out}`);
