// What the person asked to have kept as a rule. The agent writes the rule in one sentence, and proposes it: nothing is
// written where it goes before the person has read it there.
import { type BoxTemplate, instantiate } from './checklist.ts';
import { EngineError } from './errors.ts';
import type { Expected } from './expected.ts';
import { alone, append, inside, readLines } from './files.ts';
import { log } from './gate.ts';
import { ownFolder, type PackSources, packsOf, readPack } from './packs.ts';
import type { Project } from './project.ts';
import { looksSecret } from './secrets.ts';
import { checkName } from './state.ts';
import { personFile } from './words.ts';

/** Where the rule goes: in the project, or in a file of the person, for all of theirs. */
export type RuleScope = 'project' | 'all';

/** What they said, and what they want of it. */
export interface Remark {
  id: string;
  at: string;
  text: string;
  scope: RuleScope;
  /** They want a box for it in each batch, when a proof can say that it holds. */
  wantsBox: boolean;
}

/** The rule that the agent made of a remark, and the box that proves it. */
export interface RuleProposed {
  /** The mark of what is proposed: the person agrees to these words, and to no other ones. */
  id: string;
  remark: Remark;
  rule: string;
  box?: BoxTemplate;
}

export const rulesFile = '.dummy-proof/rules.jsonl';
const longestRule = 500;

const isScope = (value: unknown): value is RuleScope => value === 'project' || value === 'all';

/** All that the person asked to have kept, the oldest first. `isOver`: they have said yes or no to a rule for it. */
export async function remarksOf({ root }: Pick<Project, 'root'>): Promise<(Remark & { isOver: boolean })[]> {
  const lines = await readLines(root, personFile);
  const over = new Set(lines.filter(({ act }) => act === 'rule').map(({ remark }) => remark));
  return lines.flatMap(({ act, request: id, at, text, scope, wantsBox }) =>
    act === 'remark' && typeof id === 'string' && typeof text === 'string' && isScope(scope)
      ? [{ id, at: String(at), text, scope, wantsBox: wantsBox === true, isOver: over.has(id) }]
      : [],
  );
}

/** What waits for the word of the person: the last rule that the agent proposed for each remark. */
export async function rulesProposed(project: Pick<Project, 'root'>): Promise<RuleProposed[]> {
  const open = (await remarksOf(project)).filter(({ isOver }) => !isOver);
  if (open.length === 0) return [];
  const last = new Map((await readLines(project.root, rulesFile)).map((one) => [one.remark, one]));
  return open.flatMap(({ isOver: _, ...remark }) => {
    const { id, rule, box } = last.get(remark.id) ?? {};
    if (typeof id !== 'string' || typeof rule !== 'string') return [];
    return [{ id, remark, rule, ...(box ? { box: box as BoxTemplate } : {}) }];
  });
}

/** One item of a list, and nothing that a document or a program would read as something else than a sentence. */
function checkRule(rule: unknown): string {
  const text = typeof rule === 'string' ? rule.trim() : '';
  if (!text || text.length > longestRule || /[\r\n]/.test(text) || text.includes('<!--'))
    throw new EngineError('damaged', `A rule is one sentence, of ${longestRule} characters at most`);
  // Neither a block of code that would take the rest of the document, nor words that are not read in their order.
  if (/^(```|~~~)/.test(text) || /[\p{Cc}\u202A-\u202E\u2066-\u2069]/u.test(text))
    throw new EngineError('damaged', 'A rule is a plain sentence');
  if (looksSecret(text)) throw new EngineError('secret', 'This rule holds what looks like a key');
  return text;
}

/** A box that says whether the rule holds: a program that answers, or a file that holds some words. */
async function checkBox(project: Project, given: object, sources: PackSources): Promise<BoxTemplate> {
  const { id, label, expects } = given as { id?: unknown; label?: unknown; expects?: unknown };
  const all = await packsOf(project, sources);
  if (all.waiting)
    throw new EngineError('too-soon', 'The pack of the project waits for the person: they agree to it first');
  const { type, command, prints, path, contains } = Object(expects) as Record<string, unknown>;
  if (type !== 'command' && type !== 'file')
    throw new EngineError('damaged', 'The box of a rule is proven by a command, or by a file');
  if (type === 'command' && (typeof prints !== 'string' || !prints))
    throw new EngineError(
      'damaged',
      'That a program ended proves no rule: say what it prints when the rule holds',
    );
  if (type === 'file' && (typeof contains !== 'string' || !contains))
    throw new EngineError('damaged', 'That a file is there proves no rule: say what it holds');
  if (type === 'file') await inside(project.root, String(path));
  const proof = (type === 'command' ? { type, command, prints } : { type, path, contains }) as Expected;
  const box = { id: checkName(id), label: label as BoxTemplate['label'], expects: proof };
  const [{ status: _, ...checked }] = instantiate([box], 'the box of a rule') as [
    BoxTemplate & { status: unknown },
  ];
  if ([...all.stages.flat(), ...all.batch].some((one) => one.id === box.id))
    throw new EngineError('exists', `There is a box "${box.id}" already: give another name to this one`);
  const languages = (await readPack(`${project.root}/${ownFolder}`).catch(() => undefined))?.languages;
  for (const one of languages ?? ['en', 'fr'])
    if (!String(Object(label)[one] ?? '').trim())
      throw new EngineError('damaged', `The label of the box has no text in "${one}"`);
  return checked;
}

/** The agent says in one sentence what the person asked to have kept. Proposed again, only the last one waits for them. */
export async function proposeRule(
  project: Project,
  given: { remark: unknown; rule: unknown; box?: object | undefined },
  sources: PackSources,
): Promise<RuleProposed> {
  const { root } = project;
  const rule = checkRule(given.rule);
  const remark = (await remarksOf(project)).find(({ id }) => id === given.remark);
  if (!remark) throw new EngineError('unknown', `The person said no such thing: ${String(given.remark)}`);
  if (remark.isOver) throw new EngineError('exists', 'The person has answered for this one already');
  if (given.box && !remark.wantsBox)
    throw new EngineError('damaged', 'The person wants no box for this rule: propose it without one');
  const box = given.box && (await checkBox(project, given.box, sources));
  return alone(root, async () => {
    const id = `${remark.id}-${(await readLines(root, rulesFile)).length + 1}`;
    const { isOver: _, ...said } = remark;
    const at = new Date().toISOString();
    await append(root, rulesFile, { at, id, remark: remark.id, rule, ...(box ? { box } : {}) });
    await log(project, 'rule-proposed', { remark: remark.id, hasBox: box !== undefined });
    return { id, remark: said, rule, ...(box ? { box } : {}) };
  });
}

/** The titles of the part that holds them, in the languages that the app speaks. The first one is for a new part. */
const titles = { en: 'Rules to keep', fr: 'Règles à tenir' };

/** Adds a rule at the end of its part. The rest of the document stays as it is, to the last character. */
export function withRule(
  before: string,
  rule: string,
  language: 'en' | 'fr',
): { text: string; line: number } {
  const lines = before.match(/[^\n]*\n|[^\n]+$/g) ?? [];
  const isTitle = (one: string) =>
    Object.values(titles).some((title) => one.trimEnd().replace(/^ {1,3}/, '') === `## ${title}`);
  // A title in a block of code is not one. A block ends with the marks that it began with, or with more of them. Further
  // than three spaces, marks and titles are words.
  let code = '';
  let start = -1;
  let at = lines.length;
  for (const [i, one] of lines.entries()) {
    const [, marks = '', more = ''] = /^ {0,3}(`{3,}|~{3,})(.*)/.exec(one) ?? [];
    if (code) {
      if (marks.startsWith(code) && !more.trim()) code = '';
      continue;
    }
    if (marks) code = marks;
    else if (start < 0 && isTitle(one)) start = i;
    else if (start >= 0 && /^ {0,3}#{1,6}\s/.test(one)) {
      at = i;
      break;
    }
  }
  if (start >= 0) while (at > start + 1 && !lines[at - 1]?.trim()) at--;
  const last = lines[at - 1];
  // As the line before it ends, or as the first one does.
  const end = /\r\n$/.test(last?.endsWith('\n') ? last : (lines[0] ?? '')) ? '\r\n' : '\n';
  const its = [
    // A block that nobody ended would show the rule as code.
    ...(code ? [code] : []),
    ...(start >= 0
      ? [...(at === start + 1 ? [''] : [])]
      : [...(code || last?.trim() ? [''] : []), `## ${titles[language]}`, '']),
  ];
  const added = [...its, `- ${rule}`].map((one) => `${one}${end}`).join('');
  const isCut = last !== undefined && !last.endsWith('\n');
  return {
    text: `${lines.slice(0, at).join('')}${isCut ? end : ''}${added}${lines.slice(at).join('')}`,
    line: at + its.length + 1,
  };
}
