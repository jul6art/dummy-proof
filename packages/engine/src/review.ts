import { stringify } from 'yaml';
import { breakdownOf } from './breakdown.ts';
import { format, readChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { alone, read, write } from './files.ts';
import { type Finding, type Findings, findingsFile, findingsOf, printOfAll } from './findings.ts';
import { gateOf, log } from './gate.ts';
import { type Project, readSheet } from './project.ts';
import { addQuestions, checkQuestion, type Question } from './questions.ts';
import { printToReview, type Screen, screensOf } from './screens.ts';
import { isSecretFile, looksSecret } from './secrets.ts';
import { checkName, placeAtWork, readState } from './state.ts';
import { filesCovered, git, isUnder, nameOf, treeOf } from './tree.ts';

/** After so many reviews that leave something open, the person decides. */
export const mostReviews = 3;
const longest = 2_000;
const longestStart = 64 * 1024 * 1024;
const longestDiff = 40_000;
/** The files as they were when the batch started, out of git. */
const startOf = (batch: string) => `.dummy-proof/proofs/raw/batches/${checkName(batch)}/start.json`;

/** Keeps the files as they are when a batch starts: what it changed is known from there. */
export async function keepStart({ root }: Project, batch: string): Promise<void> {
  const files = await filesCovered(root);
  if (!files) return;
  const commit = (await git(root, 'rev-parse', '--verify', 'HEAD'))?.trim();
  const start = { ...(commit ? { commit } : {}), files: Object.fromEntries(await treeOf(root, files)) };
  await write(root, startOf(batch), JSON.stringify(start), longestStart);
}

/**
 * What the batch has changed: the names of the files, and the lines of the ones git knew when it started. Nothing when
 * nobody knows: it was started on another computer.
 */
async function changedBy(root: string, batch: string): Promise<Pick<ToReview, 'changed' | 'diff'>> {
  const [text, files] = [await read(root, startOf(batch), longestStart), await filesCovered(root)];
  if (!text || !files) return { changed: null };
  const start = Object(JSON.parse(text)) as { commit?: unknown; files?: Record<string, string> };
  const before = new Map(Object.entries(Object(start.files) as Record<string, string>));
  const now = await treeOf(root, files);
  const changed = [...new Set([...before.keys(), ...now.keys()])]
    .filter((path) => before.get(path) !== now.get(path))
    .sort();
  const shown = changed.filter((path) => !isSecretFile(path)).map((path) => `:(literal)${path}`);
  if (typeof start.commit !== 'string' || !/^[0-9a-f]{40,64}$/.test(start.commit) || shown.length === 0)
    return { changed };
  // No program that the repository names runs here.
  const given = ['diff', '--no-ext-diff', '--no-textconv', '--no-color', start.commit, '--', ...shown];
  const diff = (await git(root, ...given)) ?? '';
  return {
    changed,
    ...(diff.length > longestDiff
      ? { diff: `${diff.slice(0, longestDiff)}\n[Too long: read the other files]` }
      : diff
        ? { diff }
        : {}),
  };
}

const line = (value: unknown, what: string): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > longest)
    throw new EngineError('damaged', `A finding has ${what}`);
  if (looksSecret(value)) throw new EngineError('secret', 'This looks like it holds a key');
  return value.trim();
};
const bare = (text: string) =>
  text
    .replace(/[\s*_`>#|-]+/g, ' ')
    .trim()
    .toLowerCase();

/** The rule, in its own words: one nobody wrote is a taste. */
async function ruleOf(project: Project, batch: string, value: unknown): Promise<Finding['rule']> {
  const { from, words } = Object(value) as Record<string, unknown>;
  const rule = { from: line(from, 'a rule: where it is written'), words: line(words, 'a rule: its words') };
  if (bare(rule.words).length < 8) throw new EngineError('damaged', 'Quote enough of the rule to find it');
  const { boxes } = await readChecklist(project, { batch });
  const box = boxes.find(({ id }) => id === rule.from);
  const name = box ? '' : await nameOf(project.root, rule.from);
  // The code is what is reviewed: what it says of itself is not a rule.
  if (!box && (!(isUnder(name, 'docs') || /\.md$/i.test(name)) || isSecretFile(name)))
    throw new EngineError(
      'damaged',
      `${rule.from} is not a document of the project: quote one, or a box of this batch`,
    );
  const text = box
    ? Object.values(typeof box.label === 'string' ? [box.label] : box.label).join('\n')
    : await read(project.root, name);
  if (text === undefined)
    throw new EngineError('unknown', `No document and no box of this batch is named ${rule.from}`);
  if (!bare(text).includes(bare(rule.words)))
    throw new EngineError('unknown', `These words are not in ${rule.from}: quote the rule as it is written`);
  return rule;
}

/** What shows it: a line of a file, or a command and what it printed. */
async function proofOf(project: Project, value: unknown): Promise<Finding['proof']> {
  const { file, line: at, command, printed } = Object(value) as Record<string, unknown>;
  if (command !== undefined)
    return { command: line(command, 'a proof: its command'), printed: line(printed, 'what it printed') };
  const name = await nameOf(project.root, line(file, 'a proof: a file and its line, or a command'));
  const text = await read(project.root, name);
  if (text === undefined) throw new EngineError('unknown', `There is no file ${name}`);
  if (!Number.isInteger(at) || (at as number) < 1 || (at as number) > text.split('\n').length)
    throw new EngineError('damaged', `${name} has no such line`);
  return { file: name, line: at as number };
}

/** Writes the findings of a batch. The caller holds the project. */
export const keepFindings = ({ root }: Project, batch: string, all: Findings): Promise<void> =>
  write(root, findingsFile(batch), stringify(all, { ...format, aliasDuplicateObjects: false }));

/** Changes the findings of the batch at work, alone. */
async function change<T>(project: Project, work: (all: Findings, batch: string) => Promise<T>): Promise<T> {
  return alone(project.root, async () => {
    const place = placeAtWork(await readState(project));
    if (!('batch' in place)) throw new EngineError('not-at-work', 'No batch is at work');
    const all = await findingsOf(project, place.batch);
    const done = await work(all, place.batch);
    await keepFindings(project, place.batch, all);
    return done;
  });
}

const found = ({ findings }: Findings, id: unknown, status: Finding['status']): Finding => {
  const one = findings.find((finding) => finding.id === id);
  if (!one) throw new EngineError('unknown', `No finding ${String(id)}`);
  if (one.status !== status) throw new EngineError('changed', `The finding ${one.id} is ${one.status}`);
  return one;
};

/** How many reviews left something open since the person decided last. */
function roundsOf({ findings, reviews }: Findings): number {
  const decided = findings.flatMap(({ turns }) =>
    turns.flatMap(({ at, by }) => (by === 'person' ? [at] : [])),
  );
  const last = decided.sort().at(-1) ?? '';
  return reviews.filter(({ at, left }) => left > 0 && at > last).length;
}

/** Back and forth so many times, they would go on for ever: the person decides, of all that is open at once. */
function mayGoOn(all: Findings): void {
  const open = all.findings.filter(({ status }) => status === 'open').map(({ id }) => id);
  if (open.length > 0 && roundsOf(all) >= mostReviews)
    throw new EngineError(
      'too-soon',
      `${mostReviews} reviews left something open: the person decides now. Ask them with the tool "finding_ask", ` +
        `with all of these: ${open.join(', ')}`,
    );
}

/** How much a review reads. None of them takes its box out of the gate. */
type Depth = (typeof depths)[number];
const depths = ['light', 'standard', 'deep'] as const;

async function depthOf(root: string): Promise<Depth> {
  const { depth } = Object((await readSheet(root)).quality) as Record<string, unknown>;
  return depths.find((one) => one === depth) ?? 'standard';
}

export interface ToReview {
  batch: string;
  record: string;
  tests: string[];
  /** Null when nobody knows. */
  changed: string[] | null;
  diff?: string;
  boxes: { id: string; label: unknown }[];
  /** The screens that the batch says it changes: none is to be checked too. */
  screens?: Screen[];
  depth: Depth;
  /** What was corrected since the last review, for this one to confirm. */
  toConfirm: Finding[];
  open: Finding[];
}

/** Starts a review: what there is to read. The code stays as it is until its end, or it is reviewed again. */
export async function startReview(project: Project): Promise<ToReview> {
  return change(project, async (all, batch) => {
    const { boxes } = await gateOf(project, { batch });
    const green = boxes.find(({ expects }) => expects.type === 'acceptance' && expects.holds === 'green');
    if (green?.status === 'empty')
      throw new EngineError('too-soon', `The review comes once the box "${green.id}" is ticked`);
    const open = all.findings.filter(({ status }) => status === 'open');
    mayGoOn(all);
    const said = await screensOf(project, batch);
    if (!said && boxes.some(({ expects, status }) => expects.type === 'screens' && status === 'empty'))
      throw new EngineError(
        'too-soon',
        'The review reads which screens the batch changes: say it first, with the tool "screens_set"',
      );
    const tree = await printToReview(project.root, batch);
    if (!tree) throw new EngineError('no-project', 'There is no repository here');
    all.reading = { at: new Date().toISOString(), tree };
    const { record = '', tests = [] } = (await breakdownOf(project)).find(({ id }) => id === batch) ?? {};
    await log(project, 'review', { batch, status: 'started' });
    return {
      batch,
      record,
      tests,
      ...(await changedBy(project.root, batch)),
      boxes: boxes.map(({ id, label }) => ({ id, label })),
      ...(said ? { screens: said.screens } : {}),
      depth: await depthOf(project.root),
      toConfirm: all.findings.filter(({ status }) => status === 'to-confirm'),
      open,
    };
  });
}

const atReview = ({ reading }: Findings): void => {
  if (!reading) throw new EngineError('too-soon', 'Start the review first, with the tool "review_start"');
};

export const openFinding = (project: Project, given: Record<string, unknown>): Promise<string> =>
  change(project, async (all, batch) => {
    atReview(all);
    const rule = await ruleOf(project, batch, given.rule);
    const proof = await proofOf(project, given.proof);
    const id = `F-${all.findings.length + 1}`;
    const expected = line(given.expected, 'what is expected');
    const tree = await printOfAll(project.root);
    const about = { rule, proof, expected, ...(tree ? { tree } : {}) };
    all.findings.push({ id, at: new Date().toISOString(), status: 'open', ...about, turns: [] });
    await log(project, 'finding', { batch, finding: id, status: 'open' });
    return id;
  });

/** Says that a finding is corrected, and what shows it. It stays there until a review confirms it. */
export const resolveFinding = (project: Project, given: Record<string, unknown>): Promise<void> =>
  change(project, async (all, batch) => {
    mayGoOn(all);
    const one = found(all, given.finding, 'open');
    if (one.tree && one.tree === (await printOfAll(project.root)))
      throw new EngineError(
        'unproven',
        `Not a file has changed since ${one.id} was found. Correct it, or ask the person to let it go with the tool "finding_ask"`,
      );
    const [said, proof] = [
      line(given.change, 'its correction'),
      line(given.proof, 'a proof of its correction'),
    ];
    one.turns.push({ at: new Date().toISOString(), by: 'developer', said, proof });
    one.status = 'to-confirm';
    await log(project, 'finding', { batch, finding: one.id, status: one.status });
  });

/** The review looked at a correction: the finding is closed, or open again. */
export const confirmFinding = (project: Project, given: Record<string, unknown>): Promise<void> =>
  change(project, async (all, batch) => {
    atReview(all);
    const one = found(all, given.finding, 'to-confirm');
    if (typeof given.isFixed !== 'boolean') throw new EngineError('damaged', 'It is fixed, or it is not');
    const said = line(given.why, 'what the review saw');
    one.turns.push({ at: new Date().toISOString(), by: 'review', said });
    one.status = given.isFixed ? 'closed' : 'open';
    await log(project, 'finding', { batch, finding: one.id, status: one.status });
  });

/** Ends the review: what it read is what the box speaks of. It says how many findings are left. */
export const endReview = (project: Project): Promise<number> =>
  change(project, async (all, batch) => {
    atReview(all);
    const waits = all.findings.filter(({ status }) => status === 'to-confirm').map(({ id }) => id);
    if (waits.length > 0) throw new EngineError('too-soon', `Look at these ones first: ${waits.join(', ')}`);
    const left = all.findings.filter(({ status }) => status !== 'closed').length;
    all.reviews.push({ at: new Date().toISOString(), tree: all.reading?.tree ?? '', left });
    delete all.reading;
    await log(project, 'review', { batch, status: 'ended', left });
    return left;
  });

/**
 * Asks the person about findings: contested ones, or the ones that so many reviews left open. `leave`: the option that
 * lets them go. Any other answer opens them again, with what the person said.
 */
export const askAboutFindings = (
  project: Project,
  ids: unknown,
  question: Question,
  leave: unknown,
): Promise<string> =>
  change(project, async (all, batch) => {
    if (!Array.isArray(ids) || ids.length === 0) throw new EngineError('damaged', 'Which findings?');
    const asked = [...new Set(ids)].map((id) => found(all, id, 'open'));
    const { field: _, about: __, ...said } = checkQuestion(question);
    if (typeof leave !== 'string' || !said.options.includes(leave))
      throw new EngineError('damaged', 'One of the options lets them go: say which one');
    const findings = { batch, ids: asked.map(({ id }) => id), leave };
    const [id = ''] = await addQuestions(project, [{ question: { ...said, findings } }]);
    for (const one of asked) one.status = 'asked';
    await log(project, 'finding', { batch, findings: findings.ids, status: 'asked' });
    return id;
  });
