// The answers that the person gives in the terminal of the agent, and the ones that could not be recorded yet. The agent says
// which words are an answer. Only the app writes one, once it has seen the person type them.
import { EngineError } from './errors.ts';
import { alone, read, remove, write } from './files.ts';
import { log } from './gate.ts';
import { isCommandField } from './identity.ts';
import type { Project } from './project.ts';
import { pendingOf, type Question } from './questions.ts';
import { looksSecret } from './secrets.ts';
import { isOfApp, signedHere } from './signed.ts';
import { readState } from './state.ts';
import { decidedWithout } from './without.ts';

/** What the agent says that the person answered in the terminal. The app looks whether they typed it. */
const saidFile = '.dummy-proof/proofs/raw/said.json';
/** The answers that could not be recorded: they are not lost when the app is closed. */
const keptFile = '.dummy-proof/proofs/raw/kept.json';

/** A question of the agent, that the person can answer with a sentence in the terminal. */
export interface ToSay {
  id: string;
  question: Question;
  /** What the project went on with meanwhile. */
  taken?: string;
}

/**
 * The ones whose answer runs no command and lets nothing go: what a sentence means is for the agent to say, and such an
 * answer is given where it is read, in the app.
 */
const isSayable = ({ field, findings, points }: Question): boolean =>
  !findings && !points && !(field && (isCommandField(field) || field === 'reads'));

/** The questions that wait, then the ones of the stage at work that went on without the person. */
export async function toSayIn(project: Project): Promise<ToSay[]> {
  const [pending, { stage }] = await Promise.all([pendingOf(project), readState(project)]);
  const waiting = pending.flatMap((one) =>
    'question' in one ? [{ id: one.id, question: one.question }] : [],
  );
  const taken = (await decidedWithout(project)).flatMap((one) =>
    'answer' in one && one.stage === stage
      ? [{ id: one.answer.id, question: one.answer.question, taken: one.answer.ruling.answer }]
      : [],
  );
  return [...waiting, ...taken].filter(({ question }) => isSayable(question));
}

/** The words that the person answered in the terminal, as the agent says it. */
export interface Said {
  question: string;
  words: string;
  /** What they mean, when the question has it among its options. */
  option?: string;
}

const longestSaid = 2_000;

export async function saidAtTerminal({ root }: Pick<Project, 'root'>): Promise<Said[]> {
  try {
    const all: unknown = JSON.parse((await read(root, saidFile)) ?? '[]');
    return Array.isArray(all)
      ? all.filter(
          ({ question, words, option }) =>
            [question, words].every((one) => typeof one === 'string') &&
            (option === undefined || typeof option === 'string'),
        )
      : [];
  } catch {
    return [];
  }
}

/** The app has looked at these. */
export async function forgetSaid(project: Pick<Project, 'root'>, questions: string[]): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const left = (await saidAtTerminal(project)).filter(({ question }) => !questions.includes(question));
    await write(root, saidFile, JSON.stringify(left));
  });
}

export async function keepSaid(
  project: Project,
  question: string,
  given: { words?: string; option?: string },
): Promise<void> {
  const { root } = project;
  const words = given.words?.trim() ?? '';
  if (!words || words.length > longestSaid)
    throw new EngineError(
      'damaged',
      'Give the words that the person typed in the terminal, as they typed them',
    );
  if (looksSecret(words)) throw new EngineError('secret', 'These words hold what looks like a key');
  const options = (await toSayIn(project)).find(({ id }) => id === question)?.question.options ?? [];
  const { option } = given;
  if (option !== undefined && !options.includes(option))
    throw new EngineError('damaged', `This question has these options: ${options.join(' · ')}`);
  await alone(root, async () => {
    const others = (await saidAtTerminal(project)).filter((one) => one.question !== question);
    const its: Said = { question, words, ...(option === undefined ? {} : { option }) };
    await write(root, saidFile, JSON.stringify([...others, its]));
    await log(project, 'said', { question });
  });
}

/** The answers of the person that could not be recorded, with the mark of the app: nobody else can put one there. */
export async function keepAnswers(
  project: Project,
  answers: { id: string; answer: string }[],
): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    await write(root, keptFile, JSON.stringify(await signedHere(root, { answers })));
  });
}

export async function keptAnswers({
  root,
}: Pick<Project, 'root'>): Promise<{ id: string; answer: string }[]> {
  try {
    const kept = Object(JSON.parse((await read(root, keptFile)) ?? 'null')) as { answers?: unknown };
    if (!Array.isArray(kept.answers) || !(await isOfApp(root, kept))) return [];
    return kept.answers.filter(({ id, answer }) => typeof id === 'string' && typeof answer === 'string');
  } catch {
    return [];
  }
}

export const dropAnswers = ({ root }: Pick<Project, 'root'>): Promise<void> =>
  alone(root, () => remove(root, keptFile));
