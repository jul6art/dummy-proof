import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  askAboutFindings,
  confirmFinding,
  endReview,
  findingsOf,
  finishBatch,
  gateOf,
  mostReviews,
  openFinding,
  type Project,
  pendingOf,
  prove,
  readPack,
  refusalToStop,
  reopenBatch,
  resolveFinding,
  setBreakdown,
  setScreens,
  setWorkarounds,
  startBatch,
  startReview,
  workOf,
} from '@dummy-proof/engine';
import { fillIdentity, rule, setPace, takeNext, waive } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { put, text } from './helpers/project.ts';
import { git, repository } from './helpers/repository.ts';

const { batch: boxes } = await readPack(fileURLToPath(new URL('../../pack-core', import.meta.url)));
const place = { batch: 'slots' };
const record = 'docs/adr/0001-slots.md';
const handoff = 'docs/handoff.md';

async function write(project: Project, path: string, words: string): Promise<void> {
  await mkdir(dirname(join(project.root, path)), { recursive: true });
  await writeFile(join(project.root, path), words);
}

/** A project whose batch has its code, and its acceptance tests green. */
async function developed(): Promise<Project> {
  const project = await repository({ ready: { type: 'file', path: 'ready.md' } });
  const at = async (stage: number) =>
    put(
      project,
      'state.json',
      (await text(project, 'state.json')).replace(/"stage": \d/, `"stage": ${stage}`),
    );
  await write(project, record, '# Slots\n\n- [ ] A slot **never** starts in\n  the past.\n');
  await write(project, 'docs/adr/0002-notes.md', '# Notes\n');
  await write(project, 'src/old.js', 'one\ntwo\n');
  await write(project, 'src/gone.js', 'gone\n');
  await write(project, handoff, '# Handoff\n\nBefore any batch.\n');
  await write(project, '.env', 'KEY=of-before\n');
  await write(project, 'src/secrets.js', "export const from = 'the environment';\n");
  await write(project, '.npmrc', 'registry=https://registry.npmjs.org/\n');
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'Before');
  await fillIdentity(project, { acceptance: 'tests/acceptance/{batch}/' });
  await at(3);
  await setBreakdown(project, [
    { id: 'slots', record, needs: [], isFoundation: true },
    { id: 'notes', record: 'docs/adr/0002-notes.md', needs: [], isFoundation: false },
  ]);
  await at(4);
  await startBatch(project, 'slots', boxes);
  await write(project, 'src/slots.js', 'export const open = (day) => day;\n');
  await write(project, 'src/old.js', 'one\nthree\n');
  git(project, 'rm', '-q', 'src/gone.js');
  await setScreens(project, []);
  await setWorkarounds(project, []);
  await write(project, handoff, '# Handoff\n\nThe batch slots is written.\n');
  return project;
}

/** The batch is over, whatever its boxes say. */
async function finished(project: Project): Promise<void> {
  for (const { id } of boxes) await waive(project, place, id, 'Not what is tried here');
  await finishBatch(project);
}

/** Its acceptance tests are green: the review can start. */
async function ready(): Promise<Project> {
  const project = await developed();
  await waive(project, place, 'acceptance-tests', 'Not what is tried here');
  return project;
}

const past = {
  rule: { from: record, words: 'A slot never starts in the past.' },
  proof: { file: 'src/slots.js', line: 1 },
  expected: 'A day before today is refused.',
};
const corrected = (finding: string) => ({
  finding,
  change: 'It looks at the day',
  proof: 'tests/slots.js:4',
});
let edits = 0;
/** Corrects something, and says so. */
async function correct(project: Project, finding = 'F-1'): Promise<void> {
  await write(project, 'tests/slots.js', `// ${++edits}\n\n\n\n`);
  await resolveFinding(project, corrected(finding));
}
const box = async (project: Project) =>
  (await gateOf(project, place)).boxes.find(({ id }) => id === 'quality');
const statusOf = async (project: Project, id = 'F-1') =>
  (await findingsOf(project, 'slots')).findings.find((one) => one.id === id)?.status;

/** One review that opens a finding, or that does not see its correction. */
async function round(project: Project, id = 'F-1'): Promise<void> {
  await startReview(project);
  if ((await statusOf(project, id)) === 'to-confirm')
    await confirmFinding(project, { finding: id, isFixed: false, why: 'The day is not looked at' });
  else await openFinding(project, past);
  await endReview(project);
}

describe('the review of a batch', () => {
  it('comes once its acceptance tests are green, and is told what changed since its start', async () => {
    const project = await developed();
    await expect(startReview(project)).rejects.toMatchObject({ code: 'too-soon' });
    await expect(openFinding(project, past)).rejects.toMatchObject({ code: 'too-soon' });
    await write(project, '.env', 'KEY=of-somebody\n');
    await write(project, 'src/secrets.js', "export const from = 'a file of the server';\n");
    await write(
      project,
      '.npmrc',
      `//registry.npmjs.org/:_authToken=npm_${'aB3dE6gH9k'.repeat(4).slice(0, 36)}\n`,
    );
    await waive(project, place, 'acceptance-tests', 'Not what is tried here');
    const given = await startReview(project);
    expect(given).toMatchObject({ batch: 'slots', record, depth: 'standard', toConfirm: [], open: [] });
    expect(given.changed).toEqual([
      '.env',
      '.npmrc',
      'src/gone.js',
      'src/old.js',
      'src/secrets.js',
      'src/slots.js',
    ]);
    expect(given.diff).toContain('-two\n+three');
    expect(given.diff).toContain('-gone');
    // Code that is only named like a file of keys is seen, and what holds one is not.
    expect(given.diff).toContain("+export const from = 'a file of the server'");
    expect(given.diff).not.toMatch(/KEY|_authToken/);
  });

  it('reads the handoff with what the batch changed: the one of this batch, that names it', async () => {
    const project = await ready();
    const box = () => prove(project, place, 'handoff');
    const isTooSoon = () =>
      expect(startReview(project)).rejects.toMatchObject({
        code: 'too-soon',
        message: expect.stringContaining(handoff),
      });
    // The one that was there when the batch started, whoever wrote it.
    await write(project, handoff, '# Handoff\n\nBefore any batch.\n');
    expect(await box()).toMatchObject({ passed: false, reason: 'not-rewritten', files: [handoff] });
    await isTooSoon();
    for (const words of ['Something else.', 'The batches slots-2 and my-slots.', 'Timeslots.']) {
      await write(project, handoff, `# Handoff\n\n${words}\n`);
      expect(await box(), words).toMatchObject({ reason: 'batch-not-named', batches: ['slots'] });
      await isTooSoon();
    }
    await write(project, handoff, '# Handoff\n\nThe batch `slots`: a day has a time zone.\n');
    expect(await box()).toMatchObject({ passed: true, files: [handoff] });
    expect((await startReview(project)).documents).toEqual([handoff]);
    await endReview(project);
    // Written once more, it is still the one of this batch, and the review of the code stays.
    await prove(project, place, 'quality');
    const seen = async (id: string) => (await gateOf(project, place)).boxes.find((one) => one.id === id);
    await write(project, handoff, '# Handoff\n\nThe batch `slots`, and more.\n');
    expect(await seen('handoff')).toMatchObject({ status: 'ticked' });
    expect(await seen('quality')).toMatchObject({ status: 'ticked' });
    await write(project, handoff, '# Handoff\n\nThe batch is over.\n');
    expect(await seen('handoff')).toMatchObject({ status: 'empty', stale: true });
  });

  it('knows on another computer that the handoff was written again, from the last commit', async () => {
    const project = await ready();
    const box = () => prove(project, place, 'handoff');
    await rm(join(project.root, '.dummy-proof/proofs/raw'), { recursive: true });
    expect(await box()).toMatchObject({ passed: true });
    git(project, 'checkout', '-q', '--', handoff);
    expect(await box()).toMatchObject({ reason: 'not-rewritten' });
    await rm(join(project.root, handoff));
    expect(await box()).toMatchObject({ reason: 'no-file' });
    await waive(project, place, 'handoff', 'There is no other session');
    await expect(startReview(project)).resolves.toMatchObject({ batch: 'slots' });
  });

  it('takes a handoff that nobody had committed for the one that was there when the batch started', async () => {
    const project = await developed();
    await finished(project);
    await write(project, handoff, '# Handoff\n\nThe batch notes comes next, slots is over.\n');
    await startBatch(project, 'notes', boxes);
    const box = () => prove(project, { batch: 'notes' }, 'handoff');
    // It is not the one of the last commit, and it names the batch: it was written before it all the same.
    expect(await box()).toMatchObject({ passed: false, reason: 'not-rewritten' });
    // Kept in the middle of a write, the start says nothing: the commit does.
    await put(project, 'proofs/raw/batches/notes/start.json', '{ "files": ');
    expect(await box()).toMatchObject({ passed: true });
    expect((await gateOf(project, { batch: 'notes' })).open).toBe(false);
    await expect(refusalToStop(project)).resolves.toContain('The gate is closed');
  });

  it('ticks its box when nothing is found, for the code as it was read', async () => {
    const project = await ready();
    expect(await prove(project, place, 'quality')).toMatchObject({ passed: false, reason: 'not-reviewed' });
    await startReview(project);
    // Started is not done.
    expect(await prove(project, place, 'quality')).toMatchObject({ passed: false, reason: 'not-reviewed' });
    expect(await endReview(project)).toBe(0);
    expect(await prove(project, place, 'quality')).toMatchObject({ passed: true, findings: [] });
    // The documents that end a batch are not its code.
    await write(project, handoff, 'Next.\n');
    expect(await box(project)).toMatchObject({ status: 'ticked' });
    await write(project, 'src/slots.js', 'export const open = () => true;\n');
    expect(await box(project)).toMatchObject({ status: 'empty', stale: true });
    expect(await prove(project, place, 'quality')).toMatchObject({ reason: 'not-reviewed' });
  });

  it('does not speak of what changed while it was reading', async () => {
    const project = await ready();
    await startReview(project);
    await write(project, 'src/slots.js', 'export const open = () => true;\n');
    await endReview(project);
    expect(await prove(project, place, 'quality')).toMatchObject({ reason: 'not-reviewed' });
  });

  it.each([
    ['no rule', { rule: undefined }],
    ['words that are nowhere', { rule: { from: record, words: 'The code is easy to read.' } }],
    ['too few words to be a rule', { rule: { from: record, words: 'slot' } }],
    ['the words of a file of the code', { rule: { from: 'src/old.js', words: 'one three' } }],
    ['the words of a file that keeps keys', { rule: { from: '.env', words: 'KEY=of-before' } }],
    ['a document that is not there', { rule: { from: 'docs/none.md', words: past.rule.words } }],
    ['a document of somewhere else', { rule: { from: '../../etc/hosts', words: 'localhost' } }],
    ['no proof', { proof: undefined }],
    ['a file that is not there', { proof: { file: 'src/none.js', line: 1 } }],
    ['a line that is not there', { proof: { file: 'src/slots.js', line: 40 } }],
    ['a command that printed nothing', { proof: { command: 'npm test' } }],
    ['nothing that is expected', { expected: ' ' }],
  ])('opens no finding with %s', async (_, wrong) => {
    const project = await ready();
    await startReview(project);
    await expect(openFinding(project, { ...past, ...wrong })).rejects.toThrow();
    expect((await findingsOf(project, 'slots')).findings).toEqual([]);
  });

  it('can quote a box of the gate, and show a command', async () => {
    const project = await ready();
    await startReview(project);
    const rule = { from: 'quality', words: 'each file of code the batch changed has a test' };
    const proof = { command: 'npm test', printed: '1 failed' };
    expect(await openFinding(project, { ...past, rule, proof })).toBe('F-1');
  });

  it('keeps its box empty until it confirms the correction itself', async () => {
    const project = await ready();
    await round(project);
    expect(await prove(project, place, 'quality')).toMatchObject({
      reason: 'open-findings',
      findings: ['F-1'],
    });
    await expect(resolveFinding(project, { ...corrected('F-1'), proof: '' })).rejects.toThrow();
    await correct(project);
    expect(await statusOf(project)).toBe('to-confirm');
    expect(await prove(project, place, 'quality')).toMatchObject({ reason: 'open-findings' });

    expect((await startReview(project)).toConfirm).toMatchObject([{ id: 'F-1' }]);
    // It has to look at it.
    await expect(endReview(project)).rejects.toMatchObject({ code: 'too-soon' });
    await confirmFinding(project, { finding: 'F-1', isFixed: true, why: 'src/slots.js:1 looks at the day' });
    expect(await endReview(project)).toBe(0);
    expect(await prove(project, place, 'quality')).toMatchObject({ passed: true, findings: ['F-1'] });
    // All of it stays with the batch.
    const kept = await text(project, 'batches/slots/findings.yaml');
    for (const words of [past.rule.words, 'src/slots.js', 'It looks at the day', 'status: closed'])
      expect(kept).toContain(words);
  });

  it('is not corrected by a word: something has changed since it was found', async () => {
    const project = await ready();
    await round(project);
    const same = resolveFinding(project, corrected('F-1'));
    await expect(same).rejects.toThrow(/Not a file has changed.*finding_ask/);
    expect(await statusOf(project)).toBe('open');
    // A document is a correction too.
    await write(project, 'docs/adr/0002-other.md', '# Why a slot can start before\n');
    await resolveFinding(project, corrected('F-1'));
    expect(await statusOf(project)).toBe('to-confirm');
  });

  it('confirms nothing without a review at work', async () => {
    const project = await ready();
    await round(project);
    await correct(project);
    const yes = { finding: 'F-1', isFixed: true, why: 'Seen' };
    await expect(confirmFinding(project, yes)).rejects.toMatchObject({ code: 'too-soon' });
    await expect(endReview(project)).rejects.toMatchObject({ code: 'too-soon' });
  });

  it('goes to the person after so many rounds, with all that is open', async () => {
    const project = await ready();
    for (let i = 0; i < mostReviews; i++) {
      await round(project);
      if (i < mostReviews - 1) await correct(project);
    }
    for (const again of [() => correct(project), () => startReview(project)])
      await expect(again()).rejects.toThrow(/the person decides now.*finding_ask.*F-1/);
    const question = {
      text: 'And now?',
      options: ['Again', 'Let go'],
      recommended: 'Again',
      why: 'It matters',
    };
    await expect(askAboutFindings(project, ['F-1'], question, 'Nothing')).rejects.toThrow();
    const id = await askAboutFindings(project, ['F-1'], question, 'Let go');
    const asked = (await pendingOf(project)).find((one) => 'id' in one && one.id === id);
    expect(asked).toMatchObject({
      question: { findings: { batch: 'slots', ids: ['F-1'], leave: 'Let go' } },
    });
    // It waits for them, and does not go on by itself.
    expect(await refusalToStop(project)).toBeUndefined();
    await expect(correct(project)).rejects.toMatchObject({ code: 'changed' });
    expect(await prove(project, place, 'quality')).toMatchObject({ reason: 'open-findings' });

    await rule(project, [{ id, answer: 'Again, with the time zone' }]);
    expect(await statusOf(project)).toBe('open');
    // They decided: there are rounds again.
    await correct(project);
  });

  it('is told by the person that a contested finding goes', async () => {
    const project = await ready();
    await round(project);
    const text = 'The review says that a slot can start in the past. The clinic asked for it.';
    const question = {
      text,
      options: ['Correct it', 'Leave it'],
      recommended: 'Leave it',
      why: 'It was asked',
    };
    const id = await askAboutFindings(project, ['F-1'], question, 'Leave it');
    await rule(project, [{ id, answer: 'Leave it' }]);
    expect((await findingsOf(project, 'slots')).findings).toMatchObject([
      { status: 'closed', turns: [{ by: 'person', said: 'Leave it' }] },
    ]);
  });

  it('is corrected once when nobody answers, and then it is for the person to settle', async () => {
    const project = await ready();
    await round(project);
    await setPace(project, false);
    const sources = { core: fileURLToPath(new URL('../../pack-core', import.meta.url)), packs: '/nowhere' };
    const question = {
      text: 'And now?',
      options: ['Again', 'Let go'],
      recommended: 'Let go',
      why: 'It is late',
    };
    await askAboutFindings(project, ['F-1'], question, 'Let go');
    // What was found is not let go because nobody was there.
    expect(await takeNext(project, sources)).toBe('answers');
    expect((await findingsOf(project, 'slots')).findings).toMatchObject([
      { status: 'open', turns: [{ by: 'person', said: 'Again', isTaken: true }] },
    ]);
    const id = await askAboutFindings(project, ['F-1'], question, 'Let go');
    expect(await takeNext(project, sources)).toBeUndefined();
    await rule(project, [{ id, answer: 'Let go' }]);
    expect(await statusOf(project)).toBe('closed');
  });

  it('has its box in the gate, however deep it goes', async () => {
    const project = await ready();
    // A repository that is cloned does not say how much its reviews read.
    await put(project, 'project.yaml', `${await text(project, 'project.yaml')}\nquality: { depth: deep }\n`);
    expect(await startReview(project)).toMatchObject({ depth: 'standard' });
    expect(await startReview(project, 'light')).toMatchObject({ depth: 'light' });
    expect(await box(project)).toMatchObject({ status: 'empty', expects: { type: 'review' } });
    await expect(finishBatch(project)).rejects.toThrow();
  });
});

describe('the way the work goes', () => {
  it('is the one of the sheet, and a batch keeps to its end the one it started with', async () => {
    const project = await developed();
    const batchFile = '.dummy-proof/batches/slots/batch.yaml';
    // Nobody said anything: it is as the agent does without this app.
    expect(await workOf(project)).toBe('sub-agents');
    expect(parse(await text(project, 'batches/slots/batch.yaml'))).toMatchObject({ work: 'sub-agents' });
    await fillIdentity(project, { work: 'in-series' });
    expect(await workOf(project)).toBe('sub-agents');
    for (const { id } of boxes) await waive(project, place, id, 'Not what is tried here');
    await finishBatch(project);
    // Between two batches, it is the one of the next.
    expect(await workOf(project)).toBe('in-series');
    await reopenBatch(project, 'slots');
    await startBatch(project, 'slots', boxes);
    expect(parse(await text(project, 'batches/slots/batch.yaml'))).toMatchObject({ work: 'in-series' });
    await fillIdentity(project, { work: 'sub-agents' });
    expect(await workOf(project)).toBe('in-series');
    // Started before it was written there, or written by hand.
    for (const said of ['', 'work: alone\n']) {
      const plan = (await text(project, 'batches/slots/batch.yaml')).replace(/^work: .*\n/m, said);
      await write(project, batchFile, plan);
      expect(await workOf(project)).toBe('sub-agents');
    }
  });
});
