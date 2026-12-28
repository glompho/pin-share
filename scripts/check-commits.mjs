/**
 * Checks the habits the working notes describe, so they are enforceable rather
 * than aspirational.
 *
 *   node check-commits.mjs        the working tree, before committing
 *
 * What it refuses:
 *   - a built page that does not match the sources (index.html is generated)
 *
 * What it warns about, without failing:
 *   - scratch files (`.tmp-*`) left in the tree
 *   - untracked files the commit does not include yet
 *
 * A warning is not an error. The point is to notice, not to forbid.
 */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const problems = [];
const warnings = [];

/* `npm run check:build` compares the built page with what the sources would
   produce. It writes nothing, so this is safe to run at any moment. */
const buildScript = fileURLToPath(new URL('./build.mjs', import.meta.url));
const build = spawnSync(process.execPath, [buildScript, '--check'], { stdio: 'ignore' });
if (build.status !== 0) {
  problems.push('the built page or shell cache is stale — run `npm run build`.');
}

/* git writes to a file rather than stdout: capturing a pipe is refused by some
   sandboxes, and this check is useful exactly when someone is confined. */
let scoped = null;
try {
  scoped = spawnSync('git', ['status', '--porcelain', '--ignored'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  });
} catch {
  scoped = null;
}

if (scoped && typeof scoped.stdout === 'string') {
  const lines = scoped.stdout.split('\n');
  const stray = lines.filter((line) => line.startsWith('!! ') && /(^|[/\\])\.tmp-/.test(line));
  if (stray.length) {
    warnings.push(`scratch files in the tree: ${stray.map((line) => line.slice(3)).join(', ')}`);
  }
  const untracked = lines.filter((line) => line.startsWith('?? ')).map((line) => line.slice(3));
  if (untracked.length) {
    warnings.push(`untracked files not in the commit: ${untracked.join(', ')}`);
  }
}

for (const warning of warnings) console.log(`warning  ${warning}`);
for (const problem of problems) console.log(`problem  ${problem}`);

if (problems.length) {
  console.log(`\n${problems.length} problem(s) — fix before committing.`);
  process.exit(1);
}
console.log(warnings.length ? `\nok, with ${warnings.length} warning(s).` : 'ok.');
