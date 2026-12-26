/** What a test run counted. A gate is read from this, never from an exit code alone. */
export interface Count {
  passed: number;
  failed: number;
  skipped: number;
}

function numbers(source: unknown, keys: string[]): number[] {
  const record = typeof source === 'object' && source !== null ? (source as Record<string, unknown>) : {};
  return keys.map((key) => {
    const value = record[key];
    if (typeof value !== 'number') {
      throw new Error(`unreadable report: "${key}" is not a number`);
    }
    return value;
  });
}

export function readVitest(report: unknown): Count {
  const [passed = 0, failed = 0, pending = 0, todo = 0] = numbers(report, [
    'numPassedTests',
    'numFailedTests',
    'numPendingTests',
    'numTodoTests',
  ]);
  // A file that fails to load has no failed test, only a failed suite.
  const suites = (report as { numFailedTestSuites?: unknown }).numFailedTestSuites;
  return {
    passed,
    failed: failed === 0 && typeof suites === 'number' ? suites : failed,
    skipped: pending + todo,
  };
}

export function readPlaywright(report: unknown): Count {
  const stats =
    typeof report === 'object' && report !== null ? (report as { stats?: unknown }).stats : undefined;
  const [passed = 0, unexpected = 0, flaky = 0, skipped = 0] = numbers(stats, [
    'expected',
    'unexpected',
    'flaky',
    'skipped',
  ]);
  return { passed, failed: unexpected + flaky, skipped };
}

export function verdict(name: string, count: Count, exitCode: number): { green: boolean; line: string } {
  const parts = [`${count.passed} passed`];
  if (count.failed > 0) parts.push(`${count.failed} failed`);
  if (count.skipped > 0) parts.push(`${count.skipped} skipped`);
  return {
    green: exitCode === 0 && count.failed === 0 && count.passed > 0,
    line: `${name}: ${parts.join(', ')}`,
  };
}
