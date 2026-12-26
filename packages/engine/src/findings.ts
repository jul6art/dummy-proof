import { parse } from 'yaml';
import { readChecklist } from './checklist.ts';
import { EngineError } from './errors.ts';
import { read } from './files.ts';
import type { Project } from './project.ts';
import { checkName } from './state.ts';
import { filesCovered, isUnder, listed, printOf, treeOf } from './tree.ts';

/** What the review found against a rule of the project, with what shows it. No rule, no finding. */
export interface Finding {
  id: string;
  at: string;
  /** `to-confirm`: said to be corrected, and only the review says that it is. `asked`: the person decides of it. */
  status: 'open' | 'to-confirm' | 'asked' | 'closed';
  /** The words of a document of the project, or of a box of the batch. */
  rule: { from: string; words: string };
  proof: { file: string; line: number } | { command: string; printed: string };
  /** What is expected. */
  expected: string;
  /** The mark of the project when it was found. The same one says that nothing was corrected. */
  tree?: string;
  /** What was done and said since, the last one at the end. */
  turns: { at: string; by: 'developer' | 'review' | 'person'; said: string; proof?: string }[];
}

interface Review {
  at: string;
  /** The mark of the files as they were read. */
  tree: string;
  /** How many findings it left open. */
  left: number;
}

export interface Findings {
  findings: Finding[];
  reviews: Review[];
  /** The review at work: since when, and what it reads. */
  reading?: { at: string; tree: string };
}

export const findingsFile = (batch: string): string =>
  `.dummy-proof/batches/${checkName(batch)}/findings.yaml`;

const statuses = ['open', 'to-confirm', 'asked', 'closed'];
const isFinding = (value: unknown): value is Finding => {
  const { id, status, rule, proof, expected, turns } = Object(value) as Record<string, unknown>;
  return (
    typeof id === 'string' &&
    statuses.includes(String(status)) &&
    typeof Object(rule).from === 'string' &&
    typeof Object(rule).words === 'string' &&
    typeof proof === 'object' &&
    proof !== null &&
    typeof expected === 'string' &&
    Array.isArray(turns)
  );
};

/** What a file says. One that is not even YAML, like after a merge, is damaged as well: its name tells the person which. */
function textIn(text: string, path: string): unknown {
  try {
    return parse(text);
  } catch {
    throw new EngineError('damaged', `Not a file of the engine any more: ${path}`);
  }
}

/** The findings of a batch, and the reviews since it was started the last time. */
export async function findingsOf({ root }: { root: string }, batch: string): Promise<Findings> {
  const text = await read(root, findingsFile(batch));
  if (text === undefined) return { findings: [], reviews: [] };
  const said = Object(textIn(text, findingsFile(batch))) as Findings;
  if (!Array.isArray(said.findings) || !said.findings.every(isFinding) || !Array.isArray(said.reviews))
    throw new EngineError('damaged', `Not the findings of a batch: ${findingsFile(batch)}`);
  const { since } = await readChecklist({ root } as Project, { batch });
  const isNow = ({ at }: { at: string }) => Date.parse(at) >= Date.parse(since);
  const { findings, reviews, reading } = said;
  return { findings, reviews: reviews.filter(isNow), ...(reading && isNow(reading) ? { reading } : {}) };
}

/** The mark of all that is in the project, its documents too, and not what the engine keeps of it. */
export async function printOfAll(root: string): Promise<string | undefined> {
  const files = (await listed(root))?.filter((path) => !isUnder(path, '.dummy-proof'));
  return files && printOf(await treeOf(root, files));
}

/** The mark of the code, as a run of the tests has it: the documents that end a batch are not a part of it. */
export async function printOfCode(root: string): Promise<string | undefined> {
  const files = await filesCovered(root);
  return files && printOf(await treeOf(root, files));
}
