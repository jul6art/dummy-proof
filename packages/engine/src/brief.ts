import { createHash } from 'node:crypto';
import { lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { EngineError } from './errors.ts';
import { alone, write } from './files.ts';
import { log } from './gate.ts';
import type { Project } from './project.ts';
import { readState } from './state.ts';

/** What the person came with: words they typed, or a file they joined. */
export interface Piece {
  /** Where it comes from, in one line. */
  from: string;
  text: string;
}

const history = 'docs/history.md';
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
    if (!isLine(from) || typeof text !== 'string' || !text.trim() || /[\0\ufffd]/.test(text)) {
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
    const parts = pieces.map(({ from, text }) => {
      const print = createHash('sha256').update(text).digest('hex');
      return `## ${from}\n\n> ${day} · sha256 ${print}\n\n${text}\n`;
    });
    await write(root, history, `# Brief\n\n${parts.join('\n')}`);
    await log(project, 'brief', { pieces: pieces.length });
  });
}
