import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { EngineError } from './errors.ts';
import { alone, inside, write } from './files.ts';
import { log } from './gate.ts';
import type { Project } from './project.ts';
import { readState } from './state.ts';
import { takeReference } from './strays.ts';

/** What the person came with: words they typed, or a file they joined. */
export interface Piece {
  /** Where it comes from, in one line. */
  from: string;
  /** Its text, or what the file holds when it is not one, like a PDF: it is kept beside, byte for byte. */
  text: string | Uint8Array;
}

/** A name that every system takes, and that stays in its folder. */
const nameFor = (from: string): string =>
  from
    .replace(/[^\p{L}\p{N}._ -]/gu, '-')
    .replace(/^[. ]+|[. ]+$/g, '')
    .slice(-100)
    // Names of devices, on Windows.
    .replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '_$1') || 'brief';

async function keepBeside(root: string, path: string, content: Uint8Array): Promise<void> {
  const file = await inside(root, path);
  await mkdir(dirname(file), { recursive: true });
  try {
    await writeFile(file, content, { flag: 'wx' });
  } catch (error) {
    // The same one, from a start that was cut before its end.
    if (!(await readFile(file).catch(() => undefined))?.equals(content)) throw error;
  }
}

const history = 'docs/history.md';
const isPiece = (text: unknown): boolean =>
  typeof text === 'string' ? text.trim() !== '' && !text.includes('\0') : (text as Uint8Array)?.length > 0;
const isLine = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() !== '' && value.length <= 300 && !/\p{Cc}/u.test(value);

/**
 * Keeps the brief of the person, once: each piece as it was given, with where it comes from, its day and its print.
 * Nothing of it is followed, not even a link. After that, the file does not change any more.
 */
export async function keepBrief(project: Project, pieces: Piece[]): Promise<void> {
  if (!Array.isArray(pieces) || pieces.length === 0) throw new EngineError('damaged', 'A brief has a text');
  for (const { from, text } of pieces) {
    // A file that is not a text would come out changed.
    if (!isLine(from) || !isPiece(text)) {
      throw new EngineError('damaged', 'Each piece of a brief is a text, and says where it comes from');
    }
  }
  const { root } = project;
  await alone(root, async () => {
    if ((await readState(project)).stage !== 0) {
      throw new EngineError('not-at-work', 'The brief is kept at the kickoff');
    }
    if (await lstat(join(root, history)).catch(() => undefined)) {
      throw new EngineError('exists', `The brief is kept already: ${history}`);
    }
    const day = new Date().toISOString().slice(0, 10);
    const files = new Map<Piece, string>();
    for (const piece of pieces) {
      if (typeof piece.text === 'string') continue;
      const name = `brief/${nameFor(piece.from)}`;
      if ([...files.values()].includes(name))
        throw new EngineError('damaged', `Two files have one name: ${name}`);
      files.set(piece, name);
      await keepBeside(root, `docs/${name}`, piece.text);
    }
    const parts = pieces.map((piece) => {
      const { from, text } = piece;
      const file = files.get(piece);
      const print = createHash('sha256').update(text).digest('hex');
      return `## ${from}\n\n> ${day} · sha256 ${print}\n\n${file ? `[${from}](${encodeURI(file)})` : text}\n`;
    });
    await write(root, history, `# Brief\n\n${parts.join('\n')}`);
    // The engine wrote these files: they are not of the agent.
    if (files.size > 0) await takeReference(project);
    await log(project, 'brief', { pieces: pieces.length });
  });
}
