/**
 * `pnpm contracts:export` schreibt die Verträge. `pnpm contracts:check` schreibt
 * nichts und bricht ab, wenn die Dateien im Repository nicht mehr zum Code passen.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { findDrift, generateContractFiles } from './generate';
import { GENERATED_DIR, SCHEMAS_DIR } from './paths';

function main(): void {
  const files = generateContractFiles();
  if (process.argv.includes('--check')) {
    const problems = findDrift(files);
    if (problems.length > 0) {
      console.error(`Verträge passen nicht zum Code. Bitte "pnpm contracts:export" ausführen:\n- ${problems.join('\n- ')}`);
      process.exitCode = 1;
      return;
    }
    console.log(`Verträge aktuell: ${files.length} Dateien geprüft.`);
    return;
  }
  mkdirSync(SCHEMAS_DIR, { recursive: true });
  mkdirSync(GENERATED_DIR, { recursive: true });
  for (const file of files) {
    writeFileSync(file.path, file.content);
  }
  console.log(`Verträge geschrieben: ${files.length} Dateien.`);
}

main();
