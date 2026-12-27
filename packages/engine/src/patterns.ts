// The patterns that a pack brings, held against a text of the project.
import { runInNewContext } from 'node:vm';

const code =
  "const found = new RegExp(pattern, 'mu').exec(text); found ? JSON.stringify(found.groups ?? {}) : ''";

/**
 * What a pattern finds first in a text, by the names of its groups, or nothing. One that takes too long, or that cannot be
 * read, has found nothing.
 */
export function groupsIn(pattern: string, text: string): Record<string, string> | undefined {
  try {
    const found: unknown = runInNewContext(code, { pattern, text }, { timeout: 1_000 });
    return found ? (JSON.parse(String(found)) as Record<string, string>) : undefined;
  } catch {
    return undefined;
  }
}
