import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

/** What others made, and never a project of the person. The library of macOS asks them for a permission at each door. */
const skipped = new Set(['node_modules', 'vendor', 'Library']);
/** More than anybody has: who points at the root of a disk is not read to its end. */
const most = 500;

/** The folders inside one, and whether it is a project itself. A link is not followed: it leads somewhere else. */
async function read(folder: string): Promise<{ isProject: boolean; inside: string[] }> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => []);
  // The repository of a worktree is a file.
  const isProject = entries.some(
    (one) =>
      (one.name === '.git' && !one.isSymbolicLink()) || (one.name === '.dummy-proof' && one.isDirectory()),
  );
  const inside = entries
    .filter((one) => one.isDirectory() && !one.name.startsWith('.') && !skipped.has(one.name))
    .map((one) => join(folder, one.name));
  return { isProject, inside };
}

/** The projects of a folder: itself, or the ones inside it, or one level below. Nothing is written, nor read, in them. */
export async function projectsIn(folder: string): Promise<string[]> {
  const top = await read(folder);
  if (top.isProject) return [folder];
  const found: string[] = [];
  for (const child of top.inside) {
    const { isProject, inside } = await read(child);
    if (isProject) found.push(child);
    // A folder where the person keeps some of them together.
    else
      for (const below of inside) if (found.length < most && (await read(below)).isProject) found.push(below);
    if (found.length >= most) break;
  }
  return found.slice(0, most);
}
