import { EngineError } from './errors.ts';
import { read, write } from './files.ts';
import type { Project } from './project.ts';
import { looksSecret } from './secrets.ts';

/** Out of git: it names what goes on in another project, that can be private. */
const file = '.dummy-proof/proofs/raw/message.json';
const longest = 2_000;

/** A text for the agent of another project, as the person can send it. */
export function checkMessage(value: unknown): string {
  const text = typeof value === 'string' ? value.replace(/[^\P{Cc}\n\t]/gu, '').trim() : '';
  if (!text || text.length > longest)
    throw new EngineError('damaged', `A message has a few sentences: ${longest} characters at most`);
  if (looksSecret(text)) throw new EngineError('secret', 'This message holds what looks like a key');
  return text;
}

/** What the agent would write to the one of another project. Nothing is sent: the person reads it, and sends it or not. */
export async function proposeMessage({ root }: Project, value: unknown): Promise<void> {
  const text = checkMessage(value);
  await write(root, file, JSON.stringify({ at: new Date().toISOString(), text }));
}

/** The last one that the agent proposed, and when. */
export async function messageProposed({
  root,
}: Pick<Project, 'root'>): Promise<{ at: string; text: string } | undefined> {
  try {
    const { at, text } = JSON.parse((await read(root, file)) ?? '');
    return typeof at === 'string' ? { at, text: checkMessage(text) } : undefined;
  } catch {
    return undefined;
  }
}
