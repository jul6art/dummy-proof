// What a project goes on with when the person has said nothing: what the agent recommends, and what costs nothing to undo. It
// is written by the app, and never in their name. They read it in one list, and change it when they want.
import { userInfo } from 'node:os';
import { acceptRecords } from './acceptance.ts';
import { amendmentsOf } from './amendments.ts';
import { approveKit, commitKit } from './approval.ts';
import { recordsOf } from './breakdown.ts';
import { chooseMockups } from './choice.ts';
import { acceptSmall } from './daily.ts';
import { EngineError } from './errors.ts';
import { findingsOf } from './findings.ts';
import { git } from './git.ts';
import { fieldsToAsk, type IdentityField, identityOf, valueFrom } from './identity.ts';
import { initRepository, keepUsual } from './kickoff.ts';
import { kitOf } from './kit.ts';
import { lookAt } from './looks.ts';
import { bestOf, isEnough, mockupsOf } from './mockups.ts';
import { isFree } from './pace.ts';
import { checkTaken, offeredOf, type PackSources } from './packs.ts';
import { rule } from './person.ts';
import type { Project } from './project.ts';
import { pendingOf, type Question } from './questions.ts';
import { readingsOf } from './readings.ts';
import { theApp } from './rulings.ts';
import { agentsLook, lookOf, printOfShots } from './screens.ts';
import { isAtGoLive } from './skip.ts';
import { refusalOfSmall, smallProposed } from './small.ts';
import { placeAtWork, readState } from './state.ts';

/** What the project has just gone on with. */
export type Taken = 'answers' | 'usual' | 'kit' | 'mockups' | 'records' | 'change' | 'small' | 'screens';

/** Nothing leaves this computer, and nothing is given away, because somebody was not there to answer. */
const safest: Partial<Record<IdentityField, string>> = {
  license: 'all-rights-reserved',
  visibility: 'private',
};

/** What a question goes on with. Nothing that was found or pinned is let go for that: it is corrected. */
function answerTo({ field, options, recommended, findings, points }: Question, hasReadings: boolean): string {
  const leave = (findings ?? points)?.leave;
  if (leave === recommended) return options.find((one) => one !== leave) ?? recommended;
  if (field === 'push' && recommended === 'each-batch') return 'on-request';
  if (field === 'reads' && !hasReadings) return 'none';
  return (field && safest[field]) ?? recommended;
}

/** What a review still finds once it was corrected without a word of the person is theirs to settle: it could last for ever. */
async function isCorrectedOften(project: Project, { findings: its }: Question): Promise<boolean> {
  if (!its) return false;
  const { findings } = await findingsOf(project, its.batch);
  return findings.some(({ id, turns }) => its.ids.includes(id) && turns.some(({ isTaken }) => isTaken));
}

/**
 * Whether a question waits for the person in every project: nobody says for them that the project goes online, nor that it
 * does not, once it is about to.
 */
export const isLeftToThem = async (project: Project, question: Question): Promise<boolean> =>
  (question.field === 'goesOnline' && (await isAtGoLive(project))) ||
  (await isCorrectedOften(project, question));

async function takeAnswers(project: Project, sources: PackSources): Promise<boolean> {
  const asked: { id: string; question: Question }[] = [];
  for (const one of await pendingOf(project))
    if ('question' in one && !(await isLeftToThem(project, one.question))) asked.push(one);
  if (asked.length === 0) return false;
  const hasReadings = (await readingsOf(project)).some(({ state }) => state === 'open');
  const answers = await Promise.all(
    asked.map(async ({ id, question }) => {
      const answer = answerTo(question, hasReadings);
      const { field } = question;
      if (field !== 'packs') return { id, answer };
      // A pack that is not here would leave the question open for ever.
      const isThere = await checkTaken(project, sources, field, valueFrom(field, answer)).then(
        () => true,
        () => false,
      );
      return { id, answer: isThere ? answer : 'core' };
    }),
  );
  await rule(project, answers, (field, value) => checkTaken(project, sources, field, value), theApp);
  return true;
}

/** The fields that have something usual, once the ones that the agent asks for are there. */
async function takeUsual(project: Project, sources: PackSources): Promise<boolean> {
  const { stage } = await readState(project);
  if (stage > 1) return false;
  const [{ values, missing, usual }, offered] = await Promise.all([
    identityOf(project),
    offeredOf(project, sources),
  ]);
  if (missing.some((field) => fieldsToAsk.includes(field))) return false;
  const left = Object.keys({ ...offered, ...usual }).filter(
    (name) => Reflect.get(values, name) === undefined,
  );
  if (left.length === 0) return false;
  await keepUsual(project, sources);
  return true;
}

/** The usual settings alone, once the person has answered: in a project that does not wait for them. */
export async function takeSettings(project: Project, sources: PackSources): Promise<boolean> {
  return (await isFree(project.root)) && takeUsual(project, sources);
}

/** Git makes no commit for somebody it cannot name. What it is told here is for this project alone. */
async function nameForGit(root: string): Promise<string> {
  const known = async (name: string) => (await git(root, 'config', '--get', `user.${name}`))?.trim();
  const [name, address] = [await known('name'), await known('email')];
  const own = name || userInfo().username;
  if (!name) await git(root, 'config', '--local', 'user.name', own);
  if (!address) await git(root, 'config', '--local', 'user.email', 'nobody@localhost');
  return own;
}

async function takeKit(project: Project, sources: PackSources): Promise<boolean> {
  if (!(await pendingOf(project)).some((one) => 'kit' in one)) return false;
  let kit = await kitOf(project, sources);
  // They said that they bring the text of their license: nobody writes it for them.
  if (!kit || kit.needs === 'text') return false;
  if (kit.repository === 'none') await initRepository(project);
  const holder = await nameForGit(project.root);
  kit = await kitOf(project, sources, kit.needs === 'holder' ? { holder } : {});
  if (!kit) return false;
  const files = kit.files.filter(({ state }) => state !== 'taken').map(({ path }) => path);
  await approveKit(project, sources, { print: kit.print, files, holder }, theApp);
  await commitKit(project, sources, kit.message);
  return true;
}

async function takeMockups(project: Project): Promise<boolean> {
  if ((await readState(project)).stage !== 2) return false;
  const { elements } = await mockupsOf(project);
  if (!elements.every(isEnough)) return false;
  const choices = elements
    .filter(({ isToChoose }) => isToChoose)
    .flatMap((element) => {
      const best = bestOf(element);
      return best ? [{ element: element.id, kept: [{ id: best.id, print: best.print }] }] : [];
    });
  if (choices.length === 0) return false;
  await chooseMockups(project, choices, theApp);
  return true;
}

async function takeRecords(project: Project): Promise<boolean> {
  const isReady = (await pendingOf(project)).some((one) => 'records' in one && !one.records.early);
  if (!isReady) return false;
  const proposed = (await recordsOf(project)).filter(({ status }) => status === 'proposed');
  await acceptRecords(project, Object.fromEntries(proposed.map(({ path, print }) => [path, print])), theApp);
  return true;
}

/** One at a time: each change of decision moves the batches. */
async function takeChange(project: Project): Promise<boolean> {
  const waiting = (await pendingOf(project)).find((one) => 'change' in one);
  if (!waiting || !('change' in waiting)) return false;
  const change = (await amendmentsOf(project)).find(({ path }) => path === waiting.change.path);
  const its = (await recordsOf(project)).filter(
    ({ path }) => path === change?.path || change?.brings.includes(path),
  );
  await acceptRecords(project, Object.fromEntries(its.map(({ path, print }) => [path, print])), theApp);
  return true;
}

/** What they asked for in a sentence starts as the agent has read it: they can stop it, or give it up, at any time. */
async function takeSmall(project: Project, sources: PackSources): Promise<boolean> {
  const small = await smallProposed(project);
  if (!small || refusalOfSmall(await readState(project))) return false;
  await acceptSmall(project, sources, small.print, theApp);
  return true;
}

/** The agent looked at each image, and said what it sees. */
async function takeScreensRead(project: Project): Promise<boolean> {
  const place = placeAtWork(await readState(project));
  if (!('batch' in place) || !(await agentsLook(project, place.batch))) return false;
  const look = await lookOf(project, place.batch);
  if (look.state !== 'to-see') return false;
  await lookAt(project, printOfShots(look.taken.images, look.dropped), [], theApp);
  return true;
}

/**
 * Goes on with the next thing that waits for the person, in a project that does not wait for them. Nothing when there is
 * none. What is not here still waits: a command that they have never read, what leaves this computer, a waiver.
 */
export async function takeNext(project: Project, sources: PackSources): Promise<Taken | undefined> {
  if (!(await isFree(project.root))) return undefined;
  const steps: [Taken, () => Promise<boolean>][] = [
    ['answers', () => takeAnswers(project, sources)],
    ['usual', () => takeUsual(project, sources)],
    ['kit', () => takeKit(project, sources)],
    ['mockups', () => takeMockups(project)],
    ['records', () => takeRecords(project)],
    ['change', () => takeChange(project)],
    ['small', () => takeSmall(project, sources)],
    ['screens', () => takeScreensRead(project)],
  ];
  for (const [name, take] of steps) {
    try {
      if (await take()) return name;
    } catch (error) {
      // Something else moved meanwhile: it is looked at again at the next change.
      if (error instanceof EngineError && ['changed', 'too-soon'].includes(error.code)) continue;
      throw error;
    }
  }
  return undefined;
}
