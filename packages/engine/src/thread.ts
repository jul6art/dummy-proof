// What an agent of the agent does, for the person to follow. Each tool, as it asks for it. Then all that it said, from the
// one file that the agent names to the plugin when that agent ends: no other file of the agent is ever read. Nobody
// promises the form of that file: what is not known here is not read, and it is said.
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { basename, dirname, isAbsolute, normalize, sep } from 'node:path';
import { longestLines } from './files.ts';
import { looksSecret } from './secrets.ts';

/** What a tool is about, by the first of these that it was given. */
const abouts = [
  'file_path',
  'notebook_path',
  'path',
  'command',
  'pattern',
  'query',
  'url',
  'box',
  'name',
  'description',
];
const longestStep = 200;

/** A text of an agent, without the lines where it says a key: one that it met on its way is not written once more. */
export const unlocked = (text: string): string =>
  text
    .trim()
    // A private key has many lines, and only the first one says what it is.
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY[\s\S]*?(-----END [A-Z ]*-----|$)/g, '…')
    .split(/\r?\n/)
    // Its name can be on a line, and what it is on the next one.
    .map((line, i, all) => {
      const before = all[i - 1] ?? '';
      return looksSecret(line) || (!looksSecret(before) && looksSecret(`${before} ${line}`)) ? '…' : line;
    })
    .join('\n');

/** One tool that it asks for, in a line: its name, and what it is about. */
export function stepOf(root: string, tool: unknown, input: unknown): string {
  const given = Object(input) as Record<string, unknown>;
  const by = abouts.find((one) => typeof given[one] === 'string' && given[one].trim());
  const about = String(by ? given[by] : '').replaceAll(`${root}${sep}`, '');
  // The name of a file is the same on any system.
  const [first = '', ...others] = (by?.endsWith('path') ? about.split(sep).join('/') : about)
    .trim()
    .split(/\r?\n/);
  const name = String(tool).split('__').at(-1);
  const isCut = others.length > 0 || first.length > longestStep;
  if (looksSecret(first)) return `· ${name} …`;
  return `· ${name} ${first.slice(0, longestStep)}${isCut ? ' …' : ''}`.trimEnd();
}

type Line = Record<string, unknown>;
interface Reader {
  /** The versions of the agent whose files it was tried on. */
  versions: RegExp;
  read(lines: Line[], root: string): string[];
}

/** One line of JSON for each message, that holds a text or a list of parts. What came back from a tool is left out. */
const second: Reader = {
  versions: /^2\.\d/,
  read(lines, root) {
    const said: string[] = [];
    for (const { type, message } of lines) {
      const { content } = Object(message) as Line;
      // What it was asked, that is a text alone, comes once: the rest of that side is what the tools answered.
      if (type === 'user' && typeof content === 'string' && said.length === 0)
        said.push(unlocked(content).replaceAll(/^/gm, '> '));
      if (type !== 'assistant' || !Array.isArray(content)) continue;
      for (const part of content) {
        const { type: kind, text, name, input } = Object(part) as Line;
        if (kind === 'text' && typeof text === 'string' && text.trim()) said.push(unlocked(text));
        else if (kind === 'tool_use') said.push(stepOf(root, name, input));
      }
    }
    return said;
  },
};
const readers = [second];

/** All that it said and did, or nothing when the file is not one that is known here. */
export function threadIn(root: string, text: string): string | undefined {
  const lines = text.split('\n').flatMap((line): Line[] => {
    try {
      const value: unknown = JSON.parse(line);
      return typeof value === 'object' && value !== null ? [value as Line] : [];
    } catch {
      return [];
    }
  });
  const version = lines.find(({ type }) => type === 'assistant')?.version;
  const reader = readers.find(({ versions }) => typeof version === 'string' && versions.test(version));
  const said = reader?.read(lines, root) ?? [];
  if (!said.some((one) => !one.startsWith('> '))) return undefined;
  // The steps that follow each other stay together.
  return said.reduce((all, one) => {
    const isNext = one.startsWith('· ') && (all.split('\n').at(-1) ?? '').startsWith('· ');
    return all ? `${all}${isNext ? '\n' : '\n\n'}${one}` : one;
  }, '');
}

/** The file that the agent named, and the one of its own conversation, that says where the other one can be. */
export interface Named {
  file: unknown;
  beside: unknown;
}

/** Whether it is the conversation of this agent: in the folder that the agent keeps for them, under its own name. */
const isIts = (path: string, id: string, beside: unknown): boolean =>
  typeof beside === 'string' &&
  isAbsolute(path) &&
  normalize(path) === path &&
  path.startsWith(`${dirname(beside)}${sep}`) &&
  basename(dirname(path)) === 'subagents' &&
  basename(path).includes(id) &&
  path.endsWith('.jsonl');

/** Reads that file, and nothing else. */
export async function readNamed(id: string, { file: path, beside }: Named): Promise<string | undefined> {
  if (typeof path !== 'string' || !isIts(path, id, beside)) return undefined;
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK).catch(() => undefined);
  try {
    const found = await file?.stat();
    return found?.isFile() && found.size <= longestLines ? await file?.readFile('utf8') : undefined;
  } catch {
    return undefined;
  } finally {
    await file?.close();
  }
}
