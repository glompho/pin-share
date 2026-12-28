/**
 * Runs the browser suites in parallel child processes.
 *
 * Each worker launches its own Chrome (`PIN_SHARE_FRESH=1`), so file://
 * localStorage and pages cannot leak between suites. Output is held per suite
 * and printed in suite order to keep failures readable.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { suites } from './checks/suites.mjs';

const CHECK = fileURLToPath(new URL('./check.mjs', import.meta.url));

const SUITES = Object.keys(suites);
const args = process.argv.slice(2);
const jobsArg = args.find((arg) => arg.startsWith('--jobs='));
const jobs = Math.max(1, Number(jobsArg?.slice('--jobs='.length)) || 3);
const requested = args.filter((arg) => !arg.startsWith('-'));
const flags = args.filter((arg) => arg.startsWith('-') && !arg.startsWith('--jobs='));
const unknown = requested.filter((name) => !SUITES.includes(name));
if (unknown.length) {
  console.error(`Unknown suite: ${unknown.join(', ')}. Choose from: ${SUITES.join(', ')}`);
  process.exit(1);
}
const names = requested.length ? requested : SUITES;

const pending = new Map();
const codes = [];

function runSuite(name, index) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [CHECK, name, ...flags], {
      env: { ...process.env, PIN_SHARE_FRESH: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk;
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.on('close', (code) => {
      pending.set(index, { code: code ?? 1, stdout, stderr });
      resolve();
    });
  });
}

function flushReady() {
  let index = codes.length;
  while (pending.has(index)) {
    const result = pending.get(index);
    if (result.stdout) process.stdout.write(result.stdout);
    if (result.stderr) process.stderr.write(result.stderr);
    pending.delete(index);
    codes.push(result.code);
    index += 1;
  }
}

let next = 0;
async function worker() {
  while (next < names.length) {
    const index = next;
    next += 1;
    await runSuite(names[index], index);
    flushReady();
  }
}
await Promise.all(Array.from({ length: Math.min(jobs, names.length) }, () => worker()));
flushReady();

if (codes.length !== names.length || codes.some((code) => code !== 0)) process.exit(1);
