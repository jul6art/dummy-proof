// What the person does of a project day after day: they say what to change, read the small batch that comes of it, and start
// it. The plugin has no way here.
import { mkdir } from 'node:fs/promises';
import { parseDocument, stringify } from 'yaml';
import { fileOf, format, instantiate, writeChecklist } from './checklist.ts';
import { notCommitted, stash } from './commits.ts';
import { EngineError } from './errors.ts';
import { alone, inside, read, remove, wholly, write } from './files.ts';
import { gateOf, log } from './gate.ts';
import { acceptancePlace, identityOf } from './identity.ts';
import { fillIn } from './kickoff.ts';
import { offeredOf, type PackSources, packsOf } from './packs.ts';
import { hideChanges, type Project } from './project.ts';
import { isText } from './questions.ts';
import { type Giver, thePerson } from './rulings.ts';
import { looksSecret } from './secrets.ts';
import { personFile, say } from './signed.ts';
import {
  isAsIs,
  isDaily,
  proposedFile,
  refusalOfSmall,
  sheetOfSmall,
  sheetText,
  smallIn,
  smallProposed,
} from './small.ts';
import { atWork, start } from './stages.ts';
import { readState, writeState } from './state.ts';
import { knownAmong, takeFiles, takeReference } from './strays.ts';

/** Where the acceptance tests go, in a project that says nothing of it. */
const usualPlace = 'tests/acceptance/{batch}/';
const handoff = 'docs/handoff.md';

function checkWords(words: unknown): string {
  if (!isText(words)) throw new EngineError('damaged', 'What they want is said in a sentence, or a few');
  if (looksSecret(words)) throw new EngineError('secret', 'These words hold what looks like a key');
  return words.trim();
}

/** The person says what they want changed: the agent reads the code, and proposes a small batch. */
export async function wantChange(project: Project, words: string): Promise<void> {
  const said = checkWords(words);
  await alone(project.root, async () => {
    const refusal = refusalOfSmall(await readState(project));
    if (refusal) throw refusal;
    // What was proposed before is not what they want now.
    await remove(project.root, proposedFile);
    const at = new Date().toISOString();
    await say(project.root, personFile, {
      at,
      by: thePerson,
      act: 'want',
      request: `want ${at}`,
      words: said,
    });
    await log(project, 'wanted');
  });
}

/** They do not want what was proposed. `words`: how they want it instead, and the agent proposes it again. */
export async function leaveSmall(project: Project, seen: string, words?: string): Promise<void> {
  const said = words === undefined ? undefined : checkWords(words);
  await alone(project.root, async () => {
    const small = await smallProposed(project);
    if (!small || small.print !== seen)
      throw new EngineError('changed', 'The small batch has changed since it was read');
    await remove(project.root, proposedFile);
    const at = new Date().toISOString();
    await say(project.root, personFile, {
      at,
      by: thePerson,
      act: 'leave-small',
      request: `leave ${small.id} ${at}`,
      title: small.title,
      ...(said === undefined ? {} : { words: said }),
    });
    await log(project, 'left-small', { batch: small.id });
  });
}

/** The line that a small batch has in the handoff, when the project has one: nobody writes the whole of it again. */
async function noteInHandoff(root: string, title: string, id: string, day: string): Promise<string[]> {
  const text = await read(root, handoff);
  if (!text?.trim()) return [];
  const line = `- ${day} — ${title.replace(/([\\`*_[\]<>])/g, '\\$1')} ([${id}](changes/${id}.md))`;
  // After a list, it goes on with it.
  const isInList = /^\s*[-*+] /.test(text.trimEnd().split('\n').at(-1) ?? '');
  await write(root, handoff, `${text.trimEnd()}\n${isInList ? '' : '\n'}${line}\n`);
  return [handoff];
}

/**
 * Starts the small batch that the person has in front of them: `seen` is its mark. Its sheet stays with the project, and the
 * code can be written once its tests were seen red.
 */
export async function acceptSmall(
  project: Project,
  sources: PackSources,
  seen: string,
  by: Giver = thePerson,
): Promise<string> {
  const { root } = project;
  const { batch: checklist } = await packsOf(project, sources);
  const offered = await offeredOf(project, sources);
  return alone(root, async () => {
    const state = await readState(project);
    const refusal = refusalOfSmall(state);
    if (refusal) throw refusal;
    const proposed = await smallProposed(project);
    if (!proposed || proposed.print !== seen)
      throw new EngineError('changed', 'The small batch has changed since it was read');
    const { id, at: _, print: __, ...small } = proposed;
    if (state.batches.some((one) => one.id === id))
      throw new EngineError('exists', `There is a batch ${id} already`);
    const { strays } = await gateOf(project, { stage: state.stage });
    if (strays.length > 0)
      throw new EngineError('too-soon', `The stage does not allow these: ${strays.slice(0, 5).join(', ')}`);
    await wholly(root, async () => {
      const { values } = await identityOf(project);
      if (values.acceptance === undefined)
        await fillIn(project, { acceptance: offered.acceptance ?? usualPlace });
      const acceptance = String((await identityOf(project)).values.acceptance);
      const [day, path] = [id.slice(0, 10), sheetOfSmall(id)];
      await hideChanges(project);
      await write(root, path, sheetText(small, day, String(values.documentsLanguage ?? 'en')));
      const plan = {
        batch: id,
        adr: path,
        needs: [],
        foundation: false,
        tests: [acceptancePlace(acceptance, id)],
      };
      await write(root, fileOf({ batch: id }), stringify(plan, format));
      const noted = await noteInHandoff(root, small.title, id, day);
      const at = new Date().toISOString();
      await say(root, personFile, { at, by, act: 'small', request: `small ${id}`, batch: id, ...small });
      await remove(root, proposedFile);
      await start(project, { ...state, batches: [...state.batches, { id, status: 'todo' }] }, id, checklist);
      await takeFiles(project, [path, ...noted]);
    });
    await log(project, 'small', { batch: id });
    return id;
  });
}

/** They want another agent to read a small batch, though nothing asks for it. */
export async function askForReview(project: Project, batch: string): Promise<void> {
  await alone(project.root, async () => {
    const state = await readState(project);
    if (atWork(state)?.id !== batch || !(await smallIn(project.root)).has(batch))
      throw new EngineError('not-at-work', `The small batch ${batch} is not at work`);
    const { small } = await gateOf(project, { batch });
    if (small?.isToReview || small?.grown) return;
    const at = new Date().toISOString();
    await say(project.root, personFile, {
      at,
      by: thePerson,
      act: 'review-small',
      request: `review ${batch}`,
      batch,
    });
    // Its gate can have been open: this box is empty.
    const batches = state.batches.map((one) =>
      one.id === batch ? { ...one, status: 'in-progress' as const } : one,
    );
    await writeState(project.root, { ...state, batches });
    await log(project, 'review', { batch, status: 'wanted' });
  });
}

/**
 * Gives up a small batch that is at work. The files are as they were before it: what it had changed goes in the stash of git,
 * where the person can find it.
 */
export async function dropSmall(project: Project, batch: string): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const state = await readState(project);
    const small = (await smallIn(root)).get(batch);
    if (atWork(state)?.id !== batch || !small)
      throw new EngineError('not-at-work', `The small batch ${batch} is not at work`);
    const { strays } = await gateOf(project, { batch });
    if (strays.length > 0)
      throw new EngineError('too-soon', `The stage does not allow these: ${strays.slice(0, 5).join(', ')}`);
    // What was there when it started is not of the batch.
    const its = [sheetOfSmall(batch), handoff];
    const known = await knownAmong(project, (await notCommitted(root)) ?? []);
    const work = await stash(
      root,
      `dummy-proof: ${batch}`,
      known.filter((path) => !its.includes(path) && !path.includes(batch)),
    );
    if (work === undefined)
      throw new EngineError('git', 'Git did not put the batch aside: see "git status" and "git stash list"');
    const plan = parseDocument((await read(root, fileOf({ batch }))) ?? '');
    plan.set('dropped', new Date().toISOString());
    await write(root, fileOf({ batch }), plan.toString(format));
    await say(root, personFile, {
      at: new Date().toISOString(),
      by: thePerson,
      act: 'drop-small',
      request: `drop ${batch}`,
      batch,
      title: small.title,
    });
    const { blocked: _, ...rest } = state;
    const batches = state.batches.map((one) =>
      one.id === batch ? { ...one, status: 'dropped' as const } : one,
    );
    await writeState(root, { ...rest, batches });
    await takeReference(project);
    await log(project, 'batch', { batch, status: 'dropped' });
  });
}

/**
 * Leads a project that was taken as it is through every stage, from the first one. Its small batches stay done, and nothing of
 * the product changes.
 */
export async function catchUp(project: Project, sources: PackSources): Promise<void> {
  const { root } = project;
  const { stages } = await packsOf(project, sources);
  const boxes = instantiate(stages[0] ?? [], 'the kickoff');
  await alone(root, async () => {
    const state = await readState(project);
    if (!(await isAsIs(root))) throw new EngineError('not-at-work', 'The project goes through its stages');
    const other = atWork(state);
    if (other) throw new EngineError('too-soon', `The batch ${other.id} is not finished`);
    if (!(await isDaily(project, state)))
      throw new EngineError('not-at-work', 'The project has gone further than its first stages');
    await mkdir(await inside(root, 'docs/adr'), { recursive: true });
    await remove(root, proposedFile);
    await say(root, personFile, { at: new Date().toISOString(), by: thePerson, act: 'catch-up' });
    await writeChecklist(root, { stage: 0 }, boxes);
    const { blocked: _, next: __, ...rest } = state;
    await writeState(root, { ...rest, stage: 0, status: 'open' });
    await takeReference(project);
    await log(project, 'stage', { stage: 0, status: 'open' });
  });
}
