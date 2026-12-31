import { TestBed } from '@angular/core/testing';
import type { BoxSeen, Expected, Reason } from '../../electron/api';
import { BRIDGE, Preferences } from '../shell/preferences';
import { summaryOf, whenOf } from './proofs';
import { Translator } from './translator';

const now = Date.UTC(2026, 11, 26, 12);
const ago = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
const suite: Expected = { type: 'tests' };
const print = 'a'.repeat(64);

async function translator(language: 'en' | 'fr' = 'en'): Promise<Translator> {
  TestBed.resetTestingModule();
  const readSettings = async () => ({ theme: 'dark', language });
  TestBed.configureTestingModule({ providers: [{ provide: BRIDGE, useValue: { readSettings } }] });
  await TestBed.inject(Preferences).load();
  return TestBed.inject(Translator);
}

type Last = NonNullable<BoxSeen['last']>;
const box = (more: Partial<BoxSeen>): BoxSeen => ({
  id: 'it',
  label: 'It',
  expects: suite,
  status: 'empty',
  ...more,
});
const proof = (more: Partial<Last>): Last =>
  ({ box: 'it', at: ago(4), expected: suite, passed: !more.reason, ...more }) as Last;
const count = (tests: number, failures = 0, errors = 0, skipped = 0) => ({
  tests,
  failures,
  errors,
  skipped,
});

const breakdown = (holds: 'batches' | 'tests' | 'accepted'): Expected => ({ type: 'breakdown', holds });

const lines: Expected = { type: 'coverage', of: ['**/*.ts'], lines: 'var/lcov.info' };

describe('the line under a box', () => {
  it.each<[string, Partial<BoxSeen>, string, string]>([
    [
      'the count of its tests, and when',
      { status: 'ticked', last: proof({ count: count(12) }) },
      'ok',
      '12 tests, 12 passed · 4 min ago',
    ],
    [
      'one test alone, and the ones that were skipped',
      { status: 'ticked', last: proof({ count: count(3, 0, 0, 2) }) },
      'ok',
      '3 tests, 1 passed, 2 skipped · 4 min ago',
    ],
    ['what an empty one waits for', {}, 'todo', 'waiting for its tests, all green'],
    [
      'how many failed or broke',
      { last: proof({ reason: 'red-tests', count: count(12, 1, 1) }) },
      'failed',
      '12 tests, 10 passed, 2 failed · 4 min ago',
    ],
    [
      'that the suite has lost some',
      { last: proof({ reason: 'fewer-tests', atLeast: 13, count: count(12) }) },
      'failed',
      '12 tests, 12 passed, fewer than 13 · 4 min ago',
    ],
    [
      'that some tests of before do not run any more, though there are as many',
      { status: 'ticked', last: proof({ count: count(12), gone: { count: 2, tests: [] } }) },
      'ok',
      '12 tests, 12 passed. 2 of the last batch no longer run · 4 min ago',
    ],
    [
      'that one of them does not',
      { status: 'ticked', last: proof({ count: count(12), gone: { count: 1, tests: [] } }) },
      'ok',
      '12 tests, 12 passed. 1 of the last batch no longer runs · 4 min ago',
    ],
    [
      'how many ran, when one that was green is skipped',
      { last: proof({ reason: 'fewer-tests', atLeast: 12, count: count(12, 0, 0, 1) }) },
      'failed',
      '12 tests, 11 passed, 1 skipped: 11 ran, fewer than 12 · 4 min ago',
    ],
    [
      'that a proof is out of date',
      { stale: true, last: proof({ count: count(12) }) },
      'todo',
      'its files have changed since its proof',
    ],
    [
      'that the person has something to sign',
      { expects: { type: 'signature', of: ['LICENSE.md', 'README.md'] } },
      'current',
      'waiting for your signature of LICENSE.md, README.md',
    ],
    [
      'that the person has a command to agree to',
      { last: proof({ reason: 'not-agreed', command: ['npm', 'test'] }) },
      'current',
      'waiting for you to agree to its command: npm test',
    ],
    [
      'that the starter kit waits for the person',
      { expects: { type: 'kit' } },
      'current',
      'waiting for you to approve the starter kit',
    ],
    [
      'that a file of the starter kit has changed since they approved it',
      { expects: { type: 'kit' }, last: proof({ reason: 'not-approved', files: ['README.md'] }) },
      'current',
      'changed since it was approved: README.md',
    ],
    [
      'what they approved',
      { status: 'ticked', last: proof({ expected: { type: 'kit' }, files: ['LICENSE', 'README.md'] }) },
      'ok',
      'approved: LICENSE, README.md · 4 min ago',
    ],
    [
      'that the license waits for the first commit, which is no failure',
      { expects: { type: 'license' }, last: proof({ reason: 'no-commit' }) },
      'todo',
      'no commit yet: the first one holds the license',
    ],
    [
      'where the license is',
      { status: 'ticked', last: proof({ expected: { type: 'license' }, files: ['LICENSE'] }) },
      'ok',
      'LICENSE is committed · 4 min ago',
    ],
    [
      'how many batches are planned',
      { status: 'ticked', last: proof({ expected: breakdown('batches'), batches: ['base', 'slots'] }) },
      'ok',
      '2 batches · 4 min ago',
    ],
    [
      'the acceptance tests that were seen red',
      {
        status: 'ticked',
        last: proof({ expected: breakdown('tests'), count: { ...count(7), failures: 7 }, batches: ['base'] }),
      },
      'ok',
      '7 tests, all red · 4 min ago',
    ],
    [
      'that nothing could run the acceptance tests yet, and not that they are red',
      { status: 'ticked', last: proof({ expected: breakdown('tests'), batches: ['base'] }) },
      'ok',
      'written; nothing can run them yet, each batch starts by seeing them red · 4 min ago',
    ],
    [
      'which batch has a test that passes before its code',
      { expects: breakdown('tests'), last: proof({ reason: 'green-tests', batches: ['slots'] }) },
      'failed',
      'tests that pass before there is any code, for: slots · 4 min ago',
    ],
    [
      'that the decision records wait for the person',
      { expects: breakdown('accepted'), last: proof({ reason: 'not-accepted', files: ['a', 'b'] }) },
      'current',
      '2 decision records for you to accept',
    ],
    [
      'that the screens wait for the eyes of the person',
      { expects: { type: 'screens' }, last: proof({ reason: 'not-seen-yet', files: ['a', 'b'] }) },
      'current',
      '2 screenshots for you to look at',
    ],
    [
      'why a screen could not be taken',
      {
        expects: { type: 'screens' },
        last: proof({ reason: 'take-failed', screens: ['Agenda'], failure: 'no-step', about: 'Sign in' }),
      },
      'failed',
      '“Agenda” could not be taken. This is not on the page: “Sign in” · 4 min ago',
    ],
    [
      'which screens are to be made again, which is no failure',
      { expects: { type: 'screens' }, last: proof({ reason: 'to-redo', screens: ['Agenda'] }) },
      'todo',
      'to be corrected, as asked: Agenda',
    ],
    [
      'the screens that are right for the person',
      { status: 'ticked', last: proof({ expected: { type: 'screens' }, screens: ['Home', 'Agenda'] }) },
      'ok',
      '2 screens, looked at and right · 4 min ago',
    ],
    [
      'where something looks like a key',
      {
        expects: { type: 'secrets' },
        last: proof({
          reason: 'secret-found',
          found: [
            { path: 'src/a.ts', line: 3, rule: 'payment-key' },
            { path: '.env', rule: 'secret-file' },
          ],
        }),
      },
      'failed',
      'something looks like a key or a password: src/a.ts:3, .env · 4 min ago',
    ],
    [
      'that nothing looks like a key',
      { status: 'ticked', last: proof({ expected: { type: 'secrets' } }) },
      'ok',
      'nothing in it looks like a key or a password · 4 min ago',
    ],
    [
      'which workarounds the batch leaves',
      { status: 'ticked', last: proof({ expected: { type: 'workarounds' }, workarounds: ['W-1', 'W-2'] }) },
      'ok',
      '2 workarounds, in the register · 4 min ago',
    ],
    [
      'that the batch leaves no workaround',
      { status: 'ticked', last: proof({ expected: { type: 'workarounds' }, workarounds: [] }) },
      'ok',
      'the batch leaves no workaround · 4 min ago',
    ],
    [
      'which workarounds the register has otherwise',
      { expects: { type: 'workarounds' }, last: proof({ reason: 'no-workarounds', workarounds: ['W-1'] }) },
      'failed',
      'the batch and the register do not say the same: W-1 · 4 min ago',
    ],
    [
      'that somebody wrote in the register',
      {
        expects: { type: 'workarounds' },
        last: proof({ reason: 'no-workarounds', files: ['docs/workarounds.md'] }),
      },
      'failed',
      'docs/workarounds.md cannot be read any more: what was written there by hand goes elsewhere · 4 min ago',
    ],
    [
      'that the batch changes no screen',
      { status: 'ticked', last: proof({ expected: { type: 'screens' }, screens: [] }) },
      'ok',
      'the batch changes no screen · 4 min ago',
    ],
    [
      'the parts that are not written, in words that are not a text of the page',
      {
        last: proof({
          reason: 'no-section',
          files: ['docs/specs.md'],
          sections: [{ en: 'The <b>stack</b>' }],
        }),
      },
      'failed',
      'docs/specs.md has nothing under: The <b>stack</b> · 4 min ago',
    ],
    [
      'the sources that are missing, and the form of one',
      {
        last: proof({ reason: 'few-sources', files: ['docs/market.md'], filled: { done: 1, of: 3 } }),
      },
      'failed',
      'docs/market.md names 1 of the 3 sources it needs: one a line, with its address and the day it was read, like 2026-12-27 · 4 min ago',
    ],
    [
      'the fields of the identity sheet that wait for the stack',
      { last: proof({ reason: 'field-missing', fields: ['code', 'testCommand'] }) },
      'failed',
      'still to answer: Where the code goes, Command of the tests · 4 min ago',
    ],
    [
      'how many questions wait',
      { last: proof({ reason: 'not-answered', questions: 1 }) },
      'current',
      '1 question waits for you',
    ],
    [
      'that the app goes on, where nobody is waited for',
      { goesOn: true, last: proof({ reason: 'not-answered', questions: 1 }) },
      'todo',
      'Nobody is waited for here: the app goes on with what the agent recommends',
    ],
    [
      'that a signature can come later, where nobody is waited for',
      { unsigned: true, expects: { type: 'signature' } },
      'todo',
      'You can read it and sign it when you want. Nothing waits for that.',
    ],
    [
      'which elements have too few proposals',
      { last: proof({ reason: 'not-enough', elements: ['logo', 'home page'] }) },
      'failed',
      'fewer than three proposals for: logo, home page · 4 min ago',
    ],
    [
      'what the person has still to choose, which is no failure',
      { last: proof({ reason: 'not-chosen', elements: ['logo'] }) },
      'current',
      'nothing kept yet for: logo',
    ],
    [
      'what they kept',
      {
        status: 'ticked',
        last: proof({ expected: { type: 'mockups', holds: 'choices' }, elements: ['logo', 'home page'] }),
      },
      'ok',
      'kept for: logo, home page · 4 min ago',
    ],
    [
      'how many images were made of it',
      {
        status: 'ticked',
        last: proof({ expected: { type: 'mockups', holds: 'images' }, files: ['a.png', 'b.png'] }),
      },
      'ok',
      '2 images · 4 min ago',
    ],
    [
      'what the tests have to run',
      { expects: lines },
      'todo',
      'waiting for green tests that run each file of code that changed',
    ],
    [
      'that the tests run each file',
      { status: 'ticked', last: proof({ expected: lines, files: ['a.ts', 'b.ts'], count: count(4) }) },
      'ok',
      '2 files of code, and the tests run each of them · 4 min ago',
    ],
    [
      'that the tests run the only file',
      { status: 'ticked', last: proof({ expected: lines, files: ['a.ts'] }) },
      'ok',
      '1 file of code, and the tests run it · 4 min ago',
    ],
    [
      'that there was nothing to run',
      { status: 'ticked', last: proof({ expected: lines, files: [] }) },
      'ok',
      'no file of code to run here · 4 min ago',
    ],
    [
      'which files no test runs',
      { last: proof({ expected: lines, reason: 'not-exercised', files: ['src/a.ts', 'src/b.ts'] }) },
      'failed',
      'the tests are green, and run nothing of these files, or only load them: src/a.ts, src/b.ts · 4 min ago',
    ],
    [
      'that no logo was asked for',
      { status: 'ticked', last: proof({ expected: { type: 'brand' }, elements: [] }) },
      'ok',
      'no logo was asked for · 4 min ago',
    ],
    [
      'that a decision is enough, when no file has to name it',
      { expects: { type: 'rulings', about: 'mockups' } },
      'todo',
      'waiting for your decision',
    ],
    [
      'who let it go, and why',
      { status: 'waived', waiver: { at: ago(130), by: 'the person', reason: 'No network here' } },
      'waived',
      'waived by you: No network here · 2 h ago',
    ],
    [
      'a score under what is expected',
      {
        last: proof({
          reason: 'below',
          score: 88,
          expected: { type: 'score', file: 's.json', value: ['total'], atLeast: 90 },
        }),
      },
      'failed',
      '88, below 90 · 4 min ago',
    ],
    [
      'a score over what is let through',
      {
        last: proof({
          reason: 'above',
          score: 2,
          expected: { type: 'score', file: 's.json', value: ['total'], atMost: 0 },
        }),
      },
      'failed',
      '2, more than 0 · 4 min ago',
    ],
    [
      'a score that is not measured yet, with a ceiling',
      { expects: { type: 'score', file: 's.json', value: ['total'], atMost: 0 } },
      'todo',
      'waiting for no more than 0 in s.json',
    ],
    [
      'a score between two numbers that is not measured yet',
      { expects: { type: 'score', file: 's.json', value: ['total'], atLeast: 1, atMost: 5 } },
      'todo',
      'waiting for 1 to 5 in s.json',
    ],
    [
      'a score between two numbers',
      {
        status: 'ticked',
        last: proof({
          score: 3,
          expected: { type: 'score', file: 's.json', value: ['total'], atLeast: 1, atMost: 5 },
        }),
      },
      'ok',
      '3, from 1 to 5 expected · 4 min ago',
    ],
  ])('says %s', async (_, more, state, text) => {
    expect(summaryOf(box(more), now, await translator())).toEqual({ state, text });
  });

  it('says when the tests of the batch were seen red, then green, as a clock says it', async () => {
    const hour = (hours: number, minutes: number, day = 26) =>
      new Date(2026, 11, day, hours, minutes).toISOString();
    const said = async (holds: 'red' | 'green', more: Partial<Last>, language: 'en' | 'fr' = 'en') => {
      const last = proof({ expected: { type: 'acceptance', holds }, count: count(3), ...more });
      const { text } = summaryOf(box({ status: 'ticked', last }), now, await translator(language));
      TestBed.resetTestingModule();
      return text.split(' · ')[0]?.replace(/\s/g, ' ');
    };
    expect(await said('red', { at: hour(14, 2) })).toBe('tests: 3, red at 2:02 PM');
    const both = { redAt: hour(14, 2), at: hour(14, 19) };
    expect(await said('green', both)).toBe('tests: 3, red at 2:02 PM, green at 2:19 PM');
    expect(await said('green', both, 'fr')).toBe('tests : 3, rouges à 14:02, verts à 14:19');
    // Another day, it is said too. The person let the red go, there is none.
    expect(await said('green', { ...both, redAt: hour(14, 2, 24) })).toMatch(
      /red at Dec 24, 2026.*, green at 2:19 PM$/,
    );
    expect(await said('green', { at: hour(14, 19) })).toBe('tests: 3, green at 2:19 PM');
  });

  it('says that a batch describes the code that was there, and when it has changed it', async () => {
    const expected = { type: 'acceptance', holds: 'there' } as const;
    const said = async (more: Partial<Last> | undefined, status: 'ticked' | 'empty') => {
      const last = more && proof({ expected, count: count(3), ...more });
      const { text } = summaryOf(
        box({ status, expects: expected, ...(last ? { last } : {}) }),
        now,
        await translator('en'),
      );
      TestBed.resetTestingModule();
      return text.replace(/\s/g, ' ');
    };
    expect(await said(undefined, 'empty')).toBe(
      'waiting for the code that was there to be described, and not changed',
    );
    const at = new Date(2026, 11, 26, 14, 2).toISOString();
    expect(await said({ at }, 'ticked')).toContain(
      'nothing of the code that was there has changed, checked at 2:02 PM',
    );
    expect(await said({ passed: false, reason: 'code-changed', files: ['src/a.js'] }, 'empty')).toContain(
      'this batch describes the code that was there, and has changed: src/a.js',
    );
  });

  it('says what the review found, and what is still open', async () => {
    const said = async (more: Partial<Last>, status: 'ticked' | 'empty' = 'ticked') => {
      const last = proof({ expected: { type: 'review' }, ...more });
      const { text } = summaryOf(box({ status, last }), now, await translator('en'));
      TestBed.resetTestingModule();
      return text;
    };
    expect(await said({ findings: [] })).toContain('reviewed, nothing found');
    expect(await said({ findings: ['F-1'] })).toContain('reviewed, 1 finding, closed');
    expect(await said({ findings: ['F-1', 'F-2'] })).toContain('reviewed, 2 findings, all closed');
    const open: Partial<Last> = { reason: 'open-findings', findings: ['F-1', 'F-4'] };
    expect(await said(open, 'empty')).toContain('2 findings are open: F-1, F-4');
    expect(await said({ reason: 'not-reviewed' }, 'empty')).toContain('not reviewed as it is now');
  });

  it('has words for each reason, in the two languages, with nothing left to fill', async () => {
    const reasons: Record<Reason, true> = {
      'no-command': true,
      'not-agreed': true,
      'no-repository': true,
      'covers-nothing': true,
      'not-started': true,
      'too-long': true,
      'too-much': true,
      cancelled: true,
      'exit-code': true,
      'files-changed': true,
      'report-is-code': true,
      'report-is-link': true,
      'no-report': true,
      'unreadable-report': true,
      'no-test': true,
      'red-tests': true,
      'fewer-tests': true,
      'skipped-tests': true,
      'not-exercised': true,
      'not-printed': true,
      'no-count': true,
      'not-filled': true,
      'no-version': true,
      'other-version': true,
      'no-image': true,
      'not-seen-image': true,
      'unread-image': true,
      'no-file': true,
      'empty-file': true,
      'not-in-file': true,
      'not-rewritten': true,
      'batch-not-named': true,
      'no-number': true,
      below: true,
      'not-an-image': true,
      'wrong-size': true,
      'not-signed': true,
      'not-written-down': true,
      'field-missing': true,
      'not-approved': true,
      'no-commit': true,
      'no-license': true,
      'no-license-at-first': true,
      'no-section': true,
      'few-sources': true,
      'no-ruling': true,
      'not-answered': true,
      'not-enough': true,
      'not-chosen': true,
      'not-planned': true,
      'no-acceptance-test': true,
      'points-not-tested': true,
      'not-seen': true,
      'green-tests': true,
      'code-changed': true,
      'not-accepted': true,
      'not-reviewed': true,
      'open-findings': true,
      'no-screens': true,
      'not-taken': true,
      'take-failed': true,
      'not-seen-yet': true,
      'to-redo': true,
      'no-tool': true,
      'not-measured': true,
      'faults-found': true,
      'no-workarounds': true,
      'not-committed': true,
      'not-pushed': true,
      'batches-left': true,
      'no-delivery': true,
      'delivery-changed': true,
      'delivery-old': true,
      'not-looked-up': true,
      'lookup-failed': true,
      above: true,
      'secret-found': true,
    };
    for (const language of ['en', 'fr'] as const) {
      const t = await translator(language);
      const texts = (Object.keys(reasons) as Reason[]).map((reason) => {
        const last = proof({ reason, count: count(2), files: ['a.md'], exitCode: 1, score: 1, atLeast: 3 });
        return summaryOf(box({ last }), now, t).text;
      });
      for (const text of texts) expect(text).toMatch(/^[^{}]{8,}$/);
      expect(new Set(texts).size).toBe(texts.length);
    }
  });

  it.each<[string, Partial<BoxSeen>, string]>([
    [
      'a command that counts',
      { expects: { type: 'filled', command: ['bin/env', 'count'] } },
      'waiting for the count of what is filled in: bin/env count',
    ],
    [
      'what it counted',
      {
        status: 'ticked',
        last: proof({ expected: { type: 'filled', command: ['a'] }, filled: { done: 12, of: 12 } }),
      },
      '12 of 12 filled in · 4 min ago',
    ],
    [
      'what is left to fill in',
      {
        expects: { type: 'filled', command: ['a'] },
        last: proof({ reason: 'not-filled', filled: { done: 11, of: 12 } }),
      },
      '11 of 12 filled in · 4 min ago',
    ],
    [
      'a command that has nothing to print',
      { status: 'ticked', last: proof({ expected: { type: 'command', command: ['a'], once: true } }) },
      'the command ended well · 4 min ago',
    ],
    [
      'one that has',
      { status: 'ticked', last: proof({ expected: { type: 'command', command: ['a'], prints: 'ok' } }) },
      'the command printed what was expected · 4 min ago',
    ],
    [
      'an image to join',
      { expects: { type: 'signature', joined: true } },
      'waiting for an image that you join, and your signature',
    ],
    [
      'the image that was joined',
      {
        status: 'ticked',
        last: proof({ expected: { type: 'signature', joined: true, of: ['a'] }, tree: print }),
      },
      'signed by you, with your image · 4 min ago',
    ],
    ['a tag', { expects: { type: 'version' } }, 'waiting for the tag of a version on the last commit'],
    [
      'the version that is tagged',
      { status: 'ticked', last: proof({ expected: { type: 'version' }, version: '1.2.0' }) },
      'version 1.2.0 · 4 min ago',
    ],
    [
      'a file that says it',
      {
        status: 'ticked',
        last: proof({ expected: { type: 'file', path: 'README.md', version: 'tagged' }, version: '1.2.0' }),
      },
      'README.md says 1.2.0 · 4 min ago',
    ],
    [
      'a file that says another one',
      {
        expects: { type: 'file', path: 'README.md', version: 'tagged' },
        last: proof({ reason: 'other-version', files: ['README.md'], version: '1.2.0' }),
      },
      'README.md does not say 1.2.0, the version that is tagged · 4 min ago',
    ],
    [
      'the images of the card',
      { expects: { type: 'file', path: 'docs/showcase.md', images: 'seen' } },
      'waiting for docs/showcase.md, with images that you saw',
    ],
  ])('says how the project goes online and is shown: %s', async (_name, more, text) => {
    expect(summaryOf(box(more), now, await translator()).text).toBe(text);
  });

  it('tells the time the way the person reads it', async () => {
    const t = await translator('fr');
    const said = [0, 59, 60, 23 * 60 + 59].map((minutes) => whenOf(ago(minutes), now, t));
    expect(said).toEqual(["à l'instant", 'il y a 59 min', 'il y a 1 h', 'il y a 23 h']);
    expect(whenOf(ago(24 * 60), now, t)).toMatch(/^25 déc\. 2026/);
  });

  it('is made of what the proof kept, not of what the box expects now', async () => {
    const expected: Expected = { type: 'file', path: 'docs/a.md' };
    const last = proof({ expected, files: ['docs/a.md'], tree: print });
    const { text } = summaryOf(box({ status: 'ticked', last }), now, await translator());
    expect(text).toBe('docs/a.md is there · 4 min ago');
  });
});
