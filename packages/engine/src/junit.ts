/** What a run of tests says. A test is counted once, in the worst of what it holds. */
export interface Count {
  tests: number;
  failures: number;
  errors: number;
  skipped: number;
}

/** How many tests ran: one that is skipped says nothing, and a suite where it was green has lost it. */
export const ranIn = ({ tests, skipped }: Pick<Count, 'tests' | 'skipped'>): number => tests - skipped;

/** A test as its report names it: its file, its class, the suites it is in. Its own name only when it has nothing else. */
export interface TestSeen {
  /** The words of the test itself. */
  name: string;
  labels: string[];
  /** The same, without the name of the whole report: it says which test it is, with its own words. */
  path: string[];
  outcome: 'green' | 'red' | 'skipped';
}

interface Suite {
  failures: number;
  errors: number;
}

const none = (): Count => ({ tests: 0, failures: 0, errors: 0, skipped: 0 });

/** The parts of a document that are not elements, and how each one ends. */
const asides: [string, string][] = [
  ['<!--', '-->'],
  ['<![CDATA[', ']]>'],
  ['<?', '?>'],
];

/** Where a tag ends: a value between quotes can hold its end. */
function endOf(text: string, from: number): number {
  let quote = '';
  for (let at = from; at < text.length; at++) {
    const character = text[at] as string;
    if (quote) {
      if (character === quote) quote = '';
    } else if (character === '"' || character === "'") quote = character;
    else if (character === '>') return at;
    else if (character === '<') return -1;
  }
  return -1;
}

/** The value of an attribute. Read in order: a value can hold what looks like another attribute. */
function said(tag: string, name: string): string {
  for (const [, key, value = ''] of tag.matchAll(/([^\s=/]+)\s*=\s*("[^"]*"|'[^']*')/g)) {
    if (key === name) return value.slice(1, -1);
  }
  return '';
}

const named = (tag: string, ...names: string[]): string[] =>
  names.map((name) => said(tag, name)).filter(Boolean);

const numberSaid = (tag: string, name: string): number => Number(/^\d+$/.exec(said(tag, name))?.[0] ?? 0);

/**
 * Counts the tests of a JUnit report, the file nearly every runner can write. The tests themselves are counted: the
 * suites repeat each other when they are nested. A suite is believed when it says that more went wrong than its tests
 * do, as when it could not even start. Nothing comes back for a file that is not a whole report. `seen` is told each test.
 */
export function countTests(text: string, seen?: (test: TestSeen) => void): Count | undefined {
  const count = none();
  const open: string[] = [];
  /** What the suites that are open say, then the ones inside them. */
  const suites: { says: Suite; inside: Suite }[] = [
    { says: { failures: 0, errors: 0 }, inside: { failures: 0, errors: 0 } },
  ];
  /** What names each suite that is open. */
  const around: string[][] = [];
  /** The one of the whole report, that has no file. */
  let whole = 0;
  let test:
    | { failed: boolean; broken: boolean; skipped: boolean; name: string; labels: string[]; path: string[] }
    | undefined;
  let rooted = false;

  const close = (name: string) => {
    if (name === 'testcase' && test) {
      count.tests++;
      if (test.broken) count.errors++;
      else if (test.failed) count.failures++;
      else if (test.skipped) count.skipped++;
      const isRed = test.broken || test.failed;
      seen?.({
        name: test.name,
        labels: test.labels,
        path: test.path,
        outcome: isRed ? 'red' : test.skipped ? 'skipped' : 'green',
      });
      test = undefined;
    }
    if (name === 'testsuite' || name === 'testsuites') {
      around.pop();
      const suite = suites.pop();
      const outer = suites.at(-1);
      if (!suite || !outer) return;
      outer.inside.failures += Math.max(suite.says.failures, suite.inside.failures);
      outer.inside.errors += Math.max(suite.says.errors, suite.inside.errors);
    }
  };

  let at = text.startsWith('\ufeff') ? 1 : 0;
  while (at < text.length) {
    const next = text.indexOf('<', at);
    if (open.length === 0 && text.slice(at, next < 0 ? undefined : next).trim()) return undefined;
    if (next < 0) break;
    const aside = asides.find(([start]) => text.startsWith(start, next));
    if (aside) {
      const end = text.indexOf(aside[1], next + aside[0].length);
      if (end < 0) return undefined;
      at = end + aside[1].length;
      continue;
    }
    const end = endOf(text, next + 1);
    if (end < 0) return undefined;
    const tag = text.slice(next + 1, end);
    at = end + 1;
    if (tag.startsWith('/')) {
      const name = tag.slice(1).trim();
      if (open.pop() !== name) return undefined;
      close(name);
      continue;
    }
    // Not `<!DOCTYPE`: no runner writes one, and it can define what the rest means.
    const name = /^[A-Za-z_][\w:.-]*/.exec(tag)?.[0];
    if (!name) return undefined;
    if (open.length === 0) {
      if (rooted || (name !== 'testsuites' && name !== 'testsuite')) return undefined;
      rooted = true;
    }
    if (name === 'testsuites' || name === 'testsuite') {
      around.push(named(tag, 'file', 'name'));
      if (name === 'testsuites') whole = around.length;
      suites.push({
        says: { failures: numberSaid(tag, 'failures'), errors: numberSaid(tag, 'errors') },
        inside: { failures: 0, errors: 0 },
      });
    } else if (name === 'testcase') {
      // Some say it here and nowhere else.
      const its = named(tag, 'file', 'classname', 'class');
      const own = [...its, ...around.flat()];
      test = {
        failed: /^(fail|error)/i.test(said(tag, 'status')),
        broken: false,
        skipped: false,
        name: said(tag, 'name'),
        labels: own.length > 0 ? own : named(tag, 'name'),
        path: [...its, ...around.slice(whole).flat()],
      };
    } else if (test) {
      test.failed ||= name === 'failure';
      test.broken ||= name === 'error';
      test.skipped ||= name === 'skipped';
    } else {
      // Out of any test: the suite itself went wrong.
      const suite = suites.at(-1)?.inside;
      if (suite && name === 'failure') suite.failures++;
      if (suite && name === 'error') suite.errors++;
    }
    if (tag.endsWith('/')) close(name);
    else open.push(name);
  }
  if (!rooted || open.length > 0) return undefined;
  const all = suites[0]?.inside ?? { failures: 0, errors: 0 };
  return {
    ...count,
    failures: Math.max(count.failures, all.failures),
    errors: Math.max(count.errors, all.errors),
  };
}
