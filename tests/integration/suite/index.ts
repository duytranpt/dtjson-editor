import * as fs from 'node:fs';
import * as path from 'node:path';
import Mocha from 'mocha';

export function run(): Promise<void> {
  // MOCHA_GREP=<pattern> runs a subset, e.g. `MOCHA_GREP=undo npm run test:integration`.
  const mocha = new Mocha({ ui: 'tdd', color: true, timeout: 20_000, grep: process.env['MOCHA_GREP'] });
  const testsRoot = path.resolve(__dirname, '..');
  for (const file of fs.readdirSync(testsRoot)) {
    if (file.endsWith('.test.js')) {
      mocha.addFile(path.join(testsRoot, file));
    }
  }
  return new Promise((resolve, reject) => {
    mocha.run((failures) => (failures > 0 ? reject(new Error(`${failures} test(s) failed`)) : resolve()));
  });
}
