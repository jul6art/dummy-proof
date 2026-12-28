import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type Expected,
  gateOf,
  measuredIn,
  pendingOf,
  prove,
  runningOf,
  startBatch,
} from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { boxes, developed, write } from './helpers/developed.ts';
import { box, put, text } from './helpers/project.ts';
import { agreeTo, git, node, reasonFor, repository, script } from './helpers/repository.ts';

const stage = { stage: 0 };
/** The same, of a file that has functions: how many times each one ran. */
const withFunctions = (one: string, ...calls: number[]) =>
  one.replace(
    'DA:',
    `${calls.map((_, i) => `FN:${i + 1},f${i}\n`).join('')}${calls.map((n, i) => `FNDA:${n},f${i}\n`).join('')}DA:`,
  );
const record = (path: string, ...hits: number[]) =>
  `TN:\nSF:${path}\n${hits.map((one, i) => `DA:${i + 1},${one}\n`).join('')}LF:${hits.length}\nend_of_record\n`;

/** Tests that are green, or not, and that write which lines they ran. */
const measured = (lines: string | undefined, more: object = {}, report = '<testcase/>'): Expected => ({
  type: 'coverage',
  of: ['**/*.ts'],
  lines: 'out/lcov.info',
  report: 'report.xml',
  command: script(
    `fs.mkdirSync('out', { recursive: true });
     fs.writeFileSync('report.xml', '<testsuite>${report}</testsuite>');
     ${lines === undefined ? '' : `fs.writeFileSync('out/lcov.info', ${JSON.stringify(lines)});`}`,
  ),
  ...more,
});

describe('a report of the lines that ran', () => {
  it('is read, whatever else it holds, and the records of one file are read together', () => {
    const text = `${record('src/a.ts', 0, 2)}${record('src/b.ts', 0, 0)}${record('src/types.ts')}${record('src/b.ts', 0, 1, 0)}`;
    expect([...(measuredIn(`${text}\n`) ?? [])]).toEqual([
      ['src/a.ts', { lines: 2, ran: 1, functions: 0, called: 0 }],
      ['src/b.ts', { lines: 5, ran: 1, functions: 0, called: 0 }],
      ['src/types.ts', { lines: 0, ran: 0, functions: 0, called: 0 }],
    ]);
    const its = { functions: 3, called: 1 };
    expect(measuredIn(withFunctions(record('a.ts', 1), 0, 2, 0))?.get('a.ts')).toMatchObject(its);
    // The form of the last versions of lcov.
    const last =
      'SF:a.ts\nFNL:0,1,3\nFNA:0,0,f\nFNL:1,5\nFNA:1,4,g\nFNL:2,6\nFNA:2,0,h\nDA:1,1\nend_of_record\n';
    expect(measuredIn(last)?.get('a.ts')).toMatchObject(its);
    const windows = record('src\\a.ts', 1).replaceAll('\n', '\r\n');
    expect(measuredIn(windows)?.get('src/a.ts')).toMatchObject({ lines: 1, ran: 1 });
    // A sum can follow the count, and a tool that knows no better writes a count under zero.
    const odd = measuredIn('SF:a\nDA:1,3,Zm9v\nDA:2,-1\nDA:3,=====\nend_of_record');
    expect(odd?.get('a')).toMatchObject({ lines: 3, ran: 1 });
    // A tool can write the sums alone.
    const sums = measuredIn('SF:a\nFNF:2\nFNH:0\nLF:9\nLH:4\nend_of_record')?.get('a');
    expect(sums).toEqual({ lines: 9, ran: 4, functions: 2, called: 0 });
    // Or name the functions, and how many ran in one sum.
    const named = measuredIn('SF:a\nFN:1,f\nFN:5,g\nFNF:2\nFNH:1\nDA:1,1\nend_of_record\n')?.get('a');
    expect(named).toMatchObject({ functions: 2, called: 1 });
    const none = measuredIn('SF:a\nFN:1,f\nFNF:1\nFNH:0\nDA:1,1\nend_of_record\n')?.get('a');
    expect(none).toMatchObject({ functions: 1, called: 0 });
    // Tests that run nothing.
    expect(measuredIn('')?.size).toBe(0);
  });

  it.each([
    ['cut short', record('a.ts', 1).replace('end_of_record\n', '')],
    ['something else', '{"total": 100}'],
    ['a line of no file', 'DA:1,1\nend_of_record\n'],
    ['a function of no file', 'FN:1,f\nend_of_record\n'],
    ['a file that starts in another', 'SF:a\nDA:1,1\nSF:b\nend_of_record\n'],
  ])('is not one: %s', (_, text) => {
    expect(measuredIn(text)).toBeUndefined();
  });
});

describe('a proof by the lines that the tests ran', () => {
  it.each<[string, Expected, string | undefined]>([
    ['a line ran', measured(record('code/a.ts', 0, 1)), undefined],
    ['no line ran', measured(record('code/a.ts', 0, 0)), 'not-exercised'],
    [
      'a file that was only loaded',
      measured(withFunctions(record('code/a.ts', 1, 0), 0, 0)),
      'not-exercised',
    ],
    ['a file with a function that ran', measured(withFunctions(record('code/a.ts', 1, 1), 0, 1)), undefined],
    [
      'functions that nobody called, of no line',
      measured('SF:code/a.ts\nFN:1,f\nFNDA:0,f\nend_of_record\n'),
      'not-exercised',
    ],
    ['a file that the report does not name', measured(record('code/b.ts', 1)), 'not-exercised'],
    ['a file that has no line to run', measured(record('code/a.ts')), undefined],
    ['a file that the box leaves out', measured('', { except: ['code/a.ts'] }), undefined],
    ['a file that is not of these', measured('', { of: ['**/*.js'] }), undefined],
    ['no report of the lines', measured(undefined), 'no-report'],
    ['a report of the lines that is not one', measured('{}'), 'unreadable-report'],
    [
      'a test that fails, whatever ran',
      measured(record('code/a.ts', 1), {}, '<testcase><failure/></testcase>'),
      'red-tests',
    ],
    ['no test, whatever ran', measured(record('code/a.ts', 1), {}, ''), 'no-test'],
  ])('%s', async (_, expected, reason) => {
    expect(await reasonFor(expected)).toBe(reason);
  });

  it('says which files, wherever the report says that they are', async () => {
    const project = await repository({ it: measured('') });
    await write(project, 'code/b.ts', 'export const b = 1;\n');
    // Not there any more, git still has its name.
    await write(project, 'code/gone.ts', '');
    git(project, 'add', '-A');
    await rm(join(project.root, 'code/gone.ts'));
    expect(await prove(project, stage, 'it')).toMatchObject({
      reason: 'not-exercised',
      files: ['code/a.ts', 'code/b.ts'],
      count: { tests: 1 },
    });
    // Its whole path, or one that starts from here. What is somewhere else is not a file of the project.
    const said = [
      record(join(project.root, 'code/a.ts'), 1),
      record('./code/b.ts', 1),
      record('/elsewhere/c.ts', 1),
    ];
    const command = script(
      `fs.mkdirSync('out', { recursive: true });
       fs.writeFileSync('report.xml', '<testsuite><testcase/></testsuite>');
       fs.writeFileSync('out/lcov.info', ${JSON.stringify(said.join(''))});`,
    );
    const checklist = (await text(project, 'stages/0.yaml')).replace(
      / {4}expects:[\s\S]*?(?= {4}status:)/,
      (one) => `    expects: ${JSON.stringify({ ...parse(one).expects, command })}\n`,
    );
    await put(project, 'stages/0.yaml', checklist);
    expect(await prove(await agreeTo(project, command), stage, 'it')).toMatchObject({
      passed: true,
      files: ['code/a.ts', 'code/b.ts'],
    });
  });

  it('is out of date once a file has changed, and is never given by the report of an earlier run', async () => {
    const project = await repository({
      it: measured(record('code/a.ts', 1)),
      old: measured(undefined),
    });
    expect(await prove(project, stage, 'it')).toMatchObject({ passed: true, files: ['code/a.ts'] });
    expect(await prove(project, stage, 'old')).toMatchObject({ reason: 'no-report' });
    const status = async () => (await gateOf(project, stage)).boxes.map((one) => [one.status, one.stale]);
    expect(await status()).toEqual([
      ['ticked', undefined],
      ['empty', undefined],
    ]);
    await writeFile(join(project.root, 'code/a.ts'), 'export const a = 1;\n');
    expect(await status()).toEqual([
      ['empty', true],
      ['empty', undefined],
    ]);
  });

  it('runs what the sheet says when it has no command, once the person has agreed to it, and is seen at work', async () => {
    const { command: measuring, ...without } = measured(record('code/a.ts', 1)) as Extract<
      Expected,
      { type: 'coverage' }
    >;
    const project = await repository({ it: without });
    const sheet = parse(await text(project, 'project.yaml'));
    // It lasts until it is seen: it would be over before anybody looks.
    const seen = join(project.root, '.git/seen');
    const wait = `while (!require('node:fs').existsSync(${JSON.stringify(seen)}));`;
    const command = [...(measuring ?? [])].map((word, i, all) => (i === all.length - 1 ? wait + word : word));
    await put(project, 'project.yaml', JSON.stringify({ ...sheet, tests: { ...sheet.tests, command } }));
    const asked = { agreement: { place: stage, box: 'it', command } };
    expect(await pendingOf(project)).toContainEqual(asked);
    expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'not-agreed' });
    const agreed = await agreeTo(project, command);
    expect(await pendingOf(agreed)).not.toContainEqual(asked);
    const run = prove(agreed, stage, 'it');
    await expect.poll(() => runningOf(agreed)).toMatchObject({ place: stage, box: 'it' });
    await writeFile(seen, '');
    expect(await run).toMatchObject({ passed: true, files: ['code/a.ts'] });
  });

  it('never removes a file of the project to make room for its report', async () => {
    const project = await repository({ it: measured('', { lines: 'code/data.info' }) });
    await write(project, 'code/data.info', 'kept');
    git(project, 'add', '-A');
    expect(await prove(project, stage, 'it')).toMatchObject({ reason: 'report-is-code' });
  });

  it('asks, in a batch, for what the batch has changed, and for no test of it', async () => {
    const project = await developed('base');
    const run = `
      const cases = ['base', 'slots', 'booking', 'notes'].map((one) => {
        const red = one === 'base' || one === 'slots' ? '' : '<failure/>';
        return '<testcase name="works" classname="tests/acceptance/' + one + '/works.js">' + red + '</testcase>';
      });
      fs.writeFileSync('report.xml', '<testsuite>' + cases.join('') + '</testsuite>');
      fs.writeFileSync('lines.info', fs.readFileSync('../said', 'utf8'));
      process.exitCode = 1;`;
    const command = [node, 'measure.cjs'];
    await write(
      project,
      'measure.cjs',
      `const fs = require('node:fs');${run.replace('../said', 'said.txt')}`,
    );
    await write(project, 'said.txt', '');
    await write(project, '.gitignore', 'report.xml\nout/\nlines.info\nsaid.txt\n');
    const expects: Expected = { type: 'coverage', of: ['**/*.js'], lines: 'lines.info', command };
    const agreed = await agreeTo(project, command, [node, 'run-tests.mjs']);
    await startBatch(agreed, 'slots', [box('lines', expects), ...boxes]);
    const lines = () => prove(agreed, { batch: 'slots' }, 'lines');
    // The code of the batch before is not of this one, and the tests of the ones to come are red.
    expect(await lines()).toMatchObject({ passed: true, files: [], toCome: 2 });
    await write(project, 'src/slots.js', 'slots');
    expect(await lines()).toMatchObject({ reason: 'not-exercised', files: ['src/slots.js'] });
    await write(project, 'said.txt', record('src/slots.js', 1));
    expect(await lines()).toMatchObject({ passed: true, files: ['src/slots.js'] });
  });
});
