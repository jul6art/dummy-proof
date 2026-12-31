import { stat } from 'node:fs/promises';
import { digestOfContent } from './ends.ts';
import { inside, read, readYaml, write } from './files.ts';
import type { TestSeen } from './junit.ts';
import { looksSecret } from './secrets.ts';
import { checkName } from './state.ts';

/** Tests that a suite has lost, or has gained, since the last finished batch. Of a long list, the first ones are named. */
export interface MovedTests {
  count: number;
  tests: { name: string; why?: string }[];
}
/** Why some tests went away: the ones that have these words in their names. */
export interface Reason {
  tests: string;
  why: string;
}

/** How many a proof names. */
const most = 100;
const longestName = 300;
/** The names of more tests than any project has. */
const longest = 32 * 1024 * 1024;

const listOf = (batch: string) => `.dummy-proof/batches/${checkName(batch)}/tests.txt`;
export const reasonsFile = (batch: string): string => `.dummy-proof/batches/${checkName(batch)}/gone.yaml`;

const isFile = async (root: string, path: string): Promise<boolean> => {
  try {
    return (await stat(await inside(root, path))).isFile();
  } catch {
    return false;
  }
};

/**
 * A file by its name in the project. A report can have the one it has in a container, or on the computer of somebody else.
 * What only looks like a path stays as it is.
 */
async function shortOf(root: string, label: string): Promise<string> {
  const path = label.replaceAll('\\', '/').replace(/^(\.\/)+/, '');
  if (!/^([a-z]:)?\//i.test(path)) return path !== label && (await isFile(root, path)) ? path : label;
  const parts = path.split('/').slice(1);
  for (let from = 0; from < parts.length; from++) {
    const rest = parts.slice(from).join('/');
    if (rest && (await isFile(root, rest))) return rest;
  }
  return label;
}

/** The words of a name one after the other, whatever is between them. */
const bare = (text: string): string => `.${text.replace(/[\s\\/.:>›]+/g, '.')}.`;

/** The names of tests, in order: the file of each one, what it is in, and its own words. What is said twice is there once. */
export async function namesOf(root: string, tests: TestSeen[]): Promise<string[]> {
  const known = new Map<string, string>();
  const names: string[] = [];
  for (const { path, name } of tests) {
    const parts: string[] = [];
    for (const label of path) {
      const short = known.get(label) ?? (await shortOf(root, label));
      known.set(label, short);
      if (![...parts, name].some((one) => bare(one).includes(bare(short)))) parts.push(short);
    }
    const whole = [...parts, name]
      .join(' > ')
      .replace(/[\s\p{Cc}]+/gu, ' ')
      .trim();
    // The list is committed: a test named by an example of a key would have the commit refused, for a file of ours.
    const said = looksSecret(whole) ? `(a name like a key, ${digestOfContent(whole).slice(-12)})` : whole;
    names.push([...said].slice(0, longestName).join(''));
  }
  return names.sort();
}

/** The ones of a list that are not in another: two of the same name are two. */
function without(all: string[], others: string[]): string[] {
  const left = new Map<string, number>();
  for (const one of others) left.set(one, (left.get(one) ?? 0) + 1);
  return all.filter((one) => {
    const count = left.get(one) ?? 0;
    left.set(one, count - 1);
    return count <= 0;
  });
}

/** Gives the tests that went away their reasons. The ones that have none come first. */
export function explained({ count, tests }: MovedTests, reasons: Reason[]): MovedTests {
  const all = tests.map(({ name }) => {
    const why = reasons.find((one) => name.includes(one.tests))?.why;
    return { name, ...(why ? { why } : {}) };
  });
  return { count, tests: [...all.filter(({ why }) => !why), ...all.filter(({ why }) => why)].slice(0, most) };
}

/** What moved from one list to another. `there`: what is not in the list of now, and that did not go away for that. */
export function movedBetween(
  before: string[],
  now: string[],
  { there, reasons }: { there: string[]; reasons: Reason[] },
): { gone?: MovedTests; came?: MovedTests } {
  const [gone, came] = [without(before, [...now, ...there]), without(now, before)];
  const named = (all: string[]) => ({ count: all.length, tests: all.map((name) => ({ name })) });
  return {
    ...(gone.length > 0 ? { gone: explained(named(gone), reasons) } : {}),
    ...(came.length > 0 ? { came: explained(named(came), []) } : {}),
  };
}

const textOf = (names: string[]): string => names.map((name) => `${name}\n`).join('');
/** The mark of a list: the proof has it, and a list that was changed since is not believed. */
export const markOfNames = (names: string[]): string => digestOfContent(textOf(names));

/** Keeps the tests that ran in a batch: the next one is compared with them. */
export async function keepNames(root: string, batch: string, names: string[]): Promise<void> {
  const text = textOf(names);
  if (Buffer.byteLength(text) <= longest) await write(root, listOf(batch), text, longest);
}

/** The tests that ran in a batch. Nothing when nobody kept them, or when they are not the ones of its proof. */
export async function namesKept(root: string, batch: string, mark: unknown): Promise<string[] | undefined> {
  const text = await read(root, listOf(batch), longest).catch(() => undefined);
  if (text === undefined || digestOfContent(text) !== mark) return undefined;
  return text.split('\n').filter(Boolean);
}

export async function reasonsOf(root: string, batch: string): Promise<Reason[]> {
  const { reasons } = Object(await readYaml(root, reasonsFile(batch))) as { reasons?: unknown };
  return (Array.isArray(reasons) ? reasons : []).flatMap((one) => {
    const { tests, why } = Object(one) as Record<string, unknown>;
    return typeof tests === 'string' && tests && typeof why === 'string' && why ? [{ tests, why }] : [];
  });
}
