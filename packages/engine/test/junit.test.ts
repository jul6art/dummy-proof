import { readFile } from 'node:fs/promises';
import { countTests } from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';

const report = (name: string) => readFile(new URL(`./reports/${name}.xml`, import.meta.url), 'utf8');

describe('the count of a JUnit report', () => {
  // Written by the real runners, versions in reports/README.md. Some print a false <testcase> on purpose.
  it.each([
    ['vitest-red', { tests: 8, failures: 1, errors: 0, skipped: 1 }],
    ['vitest-green', { tests: 2, failures: 0, errors: 0, skipped: 0 }],
    ['jest-red', { tests: 8, failures: 1, errors: 0, skipped: 1 }],
    ['jest-green', { tests: 2, failures: 0, errors: 0, skipped: 0 }],
    // Its suites are nested, and each one repeats the count of the ones inside.
    ['phpunit-red', { tests: 8, failures: 1, errors: 1, skipped: 1 }],
    ['phpunit-green', { tests: 2, failures: 0, errors: 0, skipped: 0 }],
    ['pytest-red', { tests: 8, failures: 1, errors: 1, skipped: 1 }],
    ['pytest-green', { tests: 2, failures: 0, errors: 0, skipped: 0 }],
    ['pytest-none', { tests: 0, failures: 0, errors: 0, skipped: 0 }],
    ['playwright-red', { tests: 5, failures: 1, errors: 0, skipped: 1 }],
    ['playwright-green', { tests: 2, failures: 0, errors: 0, skipped: 0 }],
    ['playwright-none', { tests: 0, failures: 0, errors: 0, skipped: 0 }],
  ])('%s', async (name, count) => {
    expect(countTests(await report(name))).toEqual(count);
  });

  it('believes the suite that says something broke outside its tests', () => {
    expect(
      countTests(
        '<testsuites><testsuite tests="1" errors="1" failures="2"><testcase/></testsuite></testsuites>',
      ),
    ).toEqual({ tests: 1, failures: 2, errors: 1, skipped: 0 });
    // Said by a suite and by the one around it, it is the same error.
    expect(
      countTests('<testsuite errors="1"><testsuite errors="1"><testcase/></testsuite></testsuite>'),
    ).toMatchObject({ errors: 1 });
    // Also where the outer one says nothing.
    expect(
      countTests('<testsuites><testsuite><testsuite errors="1"/></testsuite></testsuites>'),
    ).toMatchObject({
      errors: 1,
    });
  });

  it('counts a test once, whatever it holds', () => {
    expect(
      countTests(
        '\ufeff<?xml version="1.0"?><!-- <testcase/> --><testsuite><testcase name="a > b"><failure/><failure>x</failure></testcase><testcase><error/><failure/></testcase></testsuite>\n',
      ),
    ).toEqual({ tests: 2, failures: 1, errors: 1, skipped: 0 });
  });

  it.each([
    ['an error of the suite itself', '<testcase/><error/>', { errors: 1, failures: 0 }],
    ['a failure of the suite itself', '<testcase/><failure>a</failure>', { errors: 0, failures: 1 }],
    ['a failure deep in a test', '<testcase><step><failure/></step></testcase>', { errors: 0, failures: 1 }],
    ['a failure only said', '<testcase status="failed"/>', { errors: 0, failures: 1 }],
    ['a name that looks like a count', '', { errors: 0, failures: 0 }],
    ['a test that ran', '<testcase status="run"/>', { errors: 0, failures: 0 }],
  ])('sees %s', (_, inside, count) => {
    expect(countTests(`<testsuite name="x failures='3' y">${inside}</testsuite>`)).toMatchObject(count);
  });

  it.each([
    ['nothing', ''],
    ['another kind of file', '{"tests": 3}'],
    ['a report cut short', '<testsuites><testsuite tests="1"><testcase name="a"/>'],
    ['a tag cut short', '<testsuite><testcase name="a'],
    ['tags that cross', '<testsuite><testcase></testsuite></testcase>'],
    ['a text without its end', '<testsuite><testcase><![CDATA[ a </testcase></testsuite>'],
    ['two roots', '<testsuite/><testsuite/>'],
    ['words around it', 'Done <testsuite/>'],
    ['something else in XML', '<html><testcase/></html>'],
    [
      'a document that defines its own entities',
      '<!DOCTYPE a [<!ENTITY b "c">]><testsuite><testcase/></testsuite>',
    ],
  ])('is not given for %s', (_, text) => {
    expect(countTests(text)).toBeUndefined();
  });

  it('is given at once for a report of a hundred thousand tests', () => {
    const start = performance.now();
    const cases =
      '<testcase name="a &lt; b" time="0.01"><system-out><![CDATA[ok]]></system-out></testcase>\n';
    expect(
      countTests(`<testsuites><testsuite>${cases.repeat(100_000)}</testsuite></testsuites>`),
    ).toMatchObject({
      tests: 100_000,
    });
    // An opening nobody closes, many times: no way back.
    expect(countTests(`<testsuite>${'<testcase name="'.repeat(100_000)}`)).toBeUndefined();
    // A way back takes minutes. A machine that does something else takes a few seconds.
    expect(performance.now() - start).toBeLessThan(8_000);
  }, 20_000);
});
