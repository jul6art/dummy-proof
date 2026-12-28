// The person has something kept as a rule: they say it, they read where the rule would go, and they say yes or no.

import { createHash, randomBytes } from 'node:crypto';
import { realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, sep } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse, parseDocument, stringify } from 'yaml';
import { changeAgreement } from './agreements.ts';
import { format } from './checklist.ts';
import { languageNamed } from './conversation.ts';
import { EngineError } from './errors.ts';
import { alone, read, readAsIs, write } from './files.ts';
import { log } from './gate.ts';
import { identityOf } from './identity.ts';
import { ownFolder, type PackSources, packsOf, readPack } from './packs.ts';
import type { Project } from './project.ts';
import { isText } from './questions.ts';
import { isOfPrograms } from './readings.ts';
import { type RuleProposed, type RuleScope, rulesProposed, withRule } from './remarks.ts';
import { looksSecret } from './secrets.ts';
import { personFile, say } from './signed.ts';
import { readState } from './state.ts';
import { takeFiles } from './strays.ts';

/** The file of the project that its agent reads first. */
export const projectRules = 'CLAUDE.md';

const idNow = (at: string) => `k-${at.replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;

/** What the person wants kept, in their words. The agent is told, and makes a rule of it. */
export async function keepRemark(
  project: Project,
  { text, scope, wantsBox }: { text: string; scope: RuleScope; wantsBox: boolean },
): Promise<void> {
  if (!isText(text) || (scope !== 'project' && scope !== 'all'))
    throw new EngineError('damaged', 'A remark says something, for this project or for all of them');
  // It is in the project, and the agent reads it.
  if (looksSecret(text)) throw new EngineError('secret', 'This remark holds what looks like a key');
  await alone(project.root, async () => {
    if ((await readState(project)).stage < 1)
      throw new EngineError('too-soon', 'The project has no rules before its starter kit');
    const at = new Date().toISOString();
    const said = { text: text.trim(), scope, wantsBox };
    await say(project.root, personFile, {
      at,
      by: 'the person',
      act: 'remark',
      request: idNow(at),
      ...said,
    });
    await log(project, 'remark', { scope, wantsBox });
  });
}

const firstRead = /^(CLAUDE|AGENTS|GEMINI)\.md$/;

/** Whether it is the document that an agent reads before anything, at the top of its folder in the home of the person. */
async function isReadFirst(path: string): Promise<boolean> {
  const home = await realpath(homedir()).catch(homedir);
  const above = dirname(dirname(path));
  return firstRead.test(basename(path)) && [home, join(home, '.config')].includes(above);
}

/** In a project too, a hidden folder is what a program is set with. */
const isHidden = (path: string): boolean =>
  dirname(path)
    .split(sep)
    .some((name) => name.startsWith('.'));

/**
 * Whether it is a skill, a command or a sub-agent, kept in a folder of the person that is not hidden: a rule there would
 * change what one of them does, and hold no project.
 */
const isForOneTask = (path: string): boolean =>
  /^skill\.mdc?$/i.test(basename(path)) ||
  (!firstRead.test(basename(path)) &&
    dirname(path)
      .split(sep)
      .some((name) => /^(agents|commands|skills)$/i.test(name)));

/** The file that the person named for the rules of all their projects: a document, that is there. By the place it is at. */
export async function checkRulesFile(chosen: unknown): Promise<string> {
  const real =
    typeof chosen === 'string' && isAbsolute(chosen)
      ? await realpath(chosen).catch(() => undefined)
      : undefined;
  if (!real || !(await stat(real)).isFile()) throw new EngineError('unknown', 'There is no such file');
  if (!/\.(md|mdc|markdown|txt)$/i.test(real))
    throw new EngineError('damaged', 'The rules of the person are in a document');
  // In the folder of a program, only what an agent reads first: the rest is what it is set with, or keeps for itself.
  // A link that is read there leads to where the person keeps it.
  const named = join(await realpath(dirname(String(chosen))), basename(String(chosen)));
  const isTheirs = (await isOfPrograms(real, true)) || isHidden(real);
  if (isTheirs && !(await isReadFirst(real)) && !(await isReadFirst(named)))
    throw new EngineError('outside', 'This is where programs keep what is theirs');
  if (isForOneTask(real) || isForOneTask(named))
    throw new EngineError(
      'outside',
      'This is a skill, a command or a sub-agent, and not the rules of the person',
    );
  return real;
}

/** A rule as the person reads it: in its file, with what is around it. */
export interface RuleRead extends RuleProposed {
  /** In the project, by its name there. The one of the person is shown from their home folder. */
  file: string;
  /** What is in the file now, and what would be. Nothing before: the file is made. */
  before?: string;
  after: string;
  line: number;
  /** The mark of all this: they say yes to what they read, and to nothing else. */
  print: string;
}

/** Shown from their home folder: the rest of the path is only longer. */
export async function rulesFileName(file: string): Promise<string> {
  const home = await realpath(homedir()).catch(homedir);
  return file.startsWith(`${home}/`) ? `~${file.slice(home.length)}` : file;
}

interface At {
  root: string;
  path: string;
  name: string;
}

async function placeOf({ root }: Project, scope: RuleScope, own: string | undefined): Promise<At> {
  if (scope === 'project') return { root, path: projectRules, name: projectRules };
  if (own === undefined) throw new EngineError('unknown', 'The person has named no file for their rules');
  const file = await checkRulesFile(own);
  return { root: dirname(file), path: basename(file), name: await rulesFileName(file) };
}

async function readOne(project: Project, one: RuleProposed, { root, path, name }: At): Promise<RuleRead> {
  const before = await readAsIs(root, path);
  const { documentsLanguage } = (await identityOf(project)).values;
  const language = languageNamed(documentsLanguage)?.language === 'fr' ? 'fr' : 'en';
  const { text: after, line } = withRule(before ?? '', one.rule, language);
  const print = createHash('sha256')
    .update(JSON.stringify([one.id, name, before ?? null, after, one.box ?? null]))
    .digest('hex');
  return { ...one, file: name, ...(before === undefined ? {} : { before }), after, line, print };
}

/** The first rule that waits for the word of the person. `own`: the file they named for all their projects. */
export async function ruleToRead(project: Project, own?: string): Promise<RuleRead | undefined> {
  const [one] = await rulesProposed(project);
  return one && readOne(project, one, await placeOf(project, one.remark.scope, own));
}

const about = {
  en: 'What the rules of this project ask of each batch',
  fr: 'Ce que les règles de ce projet demandent à chaque lot',
};

/** Adds a box to the pack of the project, that is made when there is none. The person has read it: they agree to it here. */
async function addBox(project: Project, { box }: RuleProposed, sources: PackSources): Promise<void> {
  if (!box) return;
  const { root } = project;
  const { waiting, stages, batch } = await packsOf(project, sources);
  if (waiting) throw new EngineError('changed', 'The pack has changed');
  const path = `${ownFolder}/batch.yaml`;
  const text = await read(root, path);
  const document = text === undefined ? undefined : parseDocument(text);
  if (document && document.errors.length > 0)
    throw new EngineError('damaged', `Not a file of a pack: ${path}`);
  if ([...stages.flat(), ...batch].some(({ id }) => id === box.id)) {
    // Taken by a yes whose rule could not be written: this one goes on.
    const all: unknown = document?.toJS()?.boxes;
    if (Array.isArray(all) && all.some((one) => isDeepStrictEqual(one, parse(stringify(box))))) return;
    throw new EngineError('exists', `There is a box "${box.id}" already`);
  }
  if ((await read(root, `${ownFolder}/pack.yaml`)) === undefined) {
    const pack = {
      format: 1,
      name: 'project-rules',
      version: '1',
      languages: ['en', 'fr'],
      description: about,
    };
    await write(root, `${ownFolder}/pack.yaml`, stringify(pack, format));
  }
  if (!document) await write(root, path, stringify({ boxes: [box] }, format));
  else {
    if (document.has('boxes')) document.addIn(['boxes'], document.createNode(box));
    else document.set('boxes', document.createNode([box]));
    await write(root, path, document.toString(format));
  }
  const { print } = await readPack(`${root}/${ownFolder}`);
  const its = 'command' in box.expects && box.expects.command ? [box.expects.command] : [];
  await changeAgreement(project, ({ commands, ...rest }) => ({
    ...rest,
    pack: print,
    commands: [...commands, ...its],
  }));
}

async function writeRule({ before, after }: RuleRead, { root, path }: At): Promise<void> {
  const change = async () => {
    if ((await readAsIs(root, path)) !== before)
      throw new EngineError('changed', 'This file has changed since it was read');
    await write(root, path, after);
  };
  await alone(root, change, { path: `${path}.lock` });
}

/**
 * The word of the person on a rule: it is written where they read it, with its box if they want it, or it is left. Says
 * where it is.
 */
export async function answerRule(
  project: Project,
  sources: PackSources,
  { print, isKept, hasBox }: { print: string; isKept: boolean; hasBox: boolean },
  own?: string,
): Promise<{ file: string; line: number } | undefined> {
  const { root } = project;
  return alone(root, async () => {
    const one = await ruleToRead(project, own);
    if (one?.print !== print) throw new EngineError('changed', 'This rule has changed since it was read');
    const at = new Date().toISOString();
    const { remark, rule, file, line } = one;
    const isBoxed = isKept && hasBox && one.box !== undefined;
    // The rule is the last one: a box that is not taken leaves no rule behind it, that a second yes would write again.
    if (isBoxed) await addBox(project, one, sources);
    if (isKept) await writeRule(one, await placeOf(project, remark.scope, own));
    await say(root, personFile, {
      at,
      by: 'the person',
      act: 'rule',
      request: idNow(at),
      remark: remark.id,
      rule,
      isKept,
      // The place of a file of theirs is not for the project to know.
      ...(isKept ? (remark.scope === 'project' ? { scope: 'project', file, line } : { scope: 'all' }) : {}),
      ...(isBoxed ? { box: one.box?.id } : {}),
    });
    await log(project, 'rule', { remark: remark.id, isKept, hasBox: isBoxed });
    if (isKept && remark.scope === 'project') await takeFiles(project, [projectRules]);
    return isKept ? { file, line } : undefined;
  });
}
