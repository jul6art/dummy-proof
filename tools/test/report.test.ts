import { describe, expect, it } from 'vitest';
import { readPlaywright, readVitest, verdict } from '../report.ts';

describe('reading a count', () => {
  it('reads the report of Vitest', () => {
    const report = { numPassedTests: 4, numFailedTests: 1, numPendingTests: 2, numTodoTests: 1 };
    expect(readVitest(report)).toEqual({ passed: 4, failed: 1, skipped: 3 });
  });

  it('counts a file that never loaded as a failure', () => {
    const report = {
      numPassedTests: 4,
      numFailedTests: 0,
      numPendingTests: 0,
      numTodoTests: 0,
      numFailedTestSuites: 1,
    };
    expect(readVitest(report).failed).toBe(1);
  });

  it('reads the report of Playwright, a flaky test being a failed one', () => {
    const report = { stats: { expected: 3, unexpected: 1, flaky: 1, skipped: 2 } };
    expect(readPlaywright(report)).toEqual({ passed: 3, failed: 2, skipped: 2 });
  });

  it.each([null, {}, { stats: {} }, 'text'])('refuses a report it cannot read: %j', (report) => {
    expect(() => readVitest(report)).toThrow('unreadable');
    expect(() => readPlaywright(report)).toThrow('unreadable');
  });
});

describe('a verdict', () => {
  it('is green when tests passed and none failed', () => {
    expect(verdict('engine', { passed: 12, failed: 0, skipped: 0 }, 0)).toEqual({
      green: true,
      line: 'engine: 12 passed',
    });
  });

  it('is red when nothing ran, whatever the exit code says', () => {
    expect(verdict('engine', { passed: 0, failed: 0, skipped: 0 }, 0).green).toBe(false);
  });

  it('is red when a test failed, whatever the exit code says', () => {
    expect(verdict('engine', { passed: 9, failed: 1, skipped: 0 }, 0)).toEqual({
      green: false,
      line: 'engine: 9 passed, 1 failed',
    });
  });

  it('is red when the command failed, whatever the count says', () => {
    expect(verdict('engine', { passed: 9, failed: 0, skipped: 0 }, 1).green).toBe(false);
  });

  it('says how many tests were skipped', () => {
    expect(verdict('app', { passed: 9, failed: 0, skipped: 2 }, 0).line).toBe('app: 9 passed, 2 skipped');
  });
});
