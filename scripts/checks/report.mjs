/**
 * Shared PASS/FAIL reporter for browser checks.
 *
 * Browser suites and the hosted-shell suite print the same result lines and
 * summary, so the bookkeeping lives here instead of being duplicated.
 */
export function createReporter({ log = console.log } = {}) {
  const results = [];
  const check = (name, ok, detail = '') => {
    results.push({ name, ok, detail });
    log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
  };

  const summarise = () => {
    const failed = results.filter((result) => !result.ok);
    log(`\n${results.length - failed.length}/${results.length} checks passed`);
    if (failed.length) log(failed.map((item) => `  ✗ ${item.name} (${item.detail})`).join('\n'));
    return failed;
  };

  return { results, check, summarise };
}
