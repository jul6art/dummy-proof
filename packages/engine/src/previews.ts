// The page that the person looks at in the app. The agent can ask for one: it says which, and the app shows it.
import { EngineError } from './errors.ts';
import { readLines } from './files.ts';
import { log } from './gate.ts';
import type { Project } from './project.ts';
import { looksSecret } from './secrets.ts';

const longest = 2_000;

/**
 * The address of a page, from what somebody wrote: one of the web, and nothing else. Without its beginning, it is on this
 * computer when it says so, and on a site otherwise.
 */
export function addressOf(text: unknown): string {
  const given = typeof text === 'string' ? text.trim() : '';
  const isHere = /^(localhost|[\w-]+(\.[\w-]+)*\.localhost|127(\.\d+){3}|\[::1\])(:\d+)?([/?#]|$)/i.test(
    given,
  );
  // "localhost:3000" is not a scheme, and neither is "example.org:8080".
  const hasScheme = /^[a-z][a-z\d+.-]*:/i.test(given) && !/^[^/?#]*:\d+([/?#]|$)/.test(given);
  const whole = hasScheme ? given : `${isHere ? 'http' : 'https'}://${given}`;
  const url = given && given.length <= longest && URL.canParse(whole) ? new URL(whole) : undefined;
  const isPage = url && ['http:', 'https:'].includes(url.protocol) && url.hostname !== '';
  if (!url || !isPage)
    throw new EngineError('damaged', 'Not the address of a page: it begins with http:// or https://');
  if (url.username || url.password)
    throw new EngineError(
      'secret',
      'The address has a name or a password in it: a page is opened without them',
    );
  return url.href;
}

/** The agent asks for a page to be shown. It is in the journal, that the app reads: nothing else is opened from there. */
export async function askPreview(project: Project, given: unknown): Promise<{ address: string }> {
  const address = addressOf(given);
  if (looksSecret(address)) throw new EngineError('secret', 'This address looks like it holds a key');
  await log(project, 'preview', { address });
  return { address };
}

/** The last page that was asked for since a line of the journal. */
export async function previewSince(
  { root }: Pick<Project, 'root'>,
  from: number,
): Promise<string | undefined> {
  const events = (await readLines(root, '.dummy-proof/journal.jsonl')).slice(from);
  const { address } = events.findLast(({ event }) => event === 'preview') ?? {};
  try {
    return address === undefined ? undefined : addressOf(address);
  } catch {
    // Written there by something else.
    return undefined;
  }
}
