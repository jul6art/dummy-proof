/** One row of the tree: a folder, a file, or how many more files are in a folder that has too many to be listed. */
export type Row =
  | { kind: 'folder'; path: string; name: string; level: number; isOpen: boolean }
  | { kind: 'file'; path: string; name: string; level: number }
  | { kind: 'more'; path: string; level: number; count: number };

export interface Folder {
  folders: Map<string, Folder>;
  files: string[];
}

/** More of them in one folder is no list that somebody reads: they look for one by its name. */
const mostByFolder = 500;
const mostFound = 200;

export const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1);
export const folderOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')));

/** All the folders that a path is in, the first one first. */
export const foldersOf = (path: string): string[] =>
  [...path.matchAll(/\//g)].map(({ index }) => path.slice(0, index));

const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function treeOf(paths: readonly string[]): Folder {
  const root: Folder = { folders: new Map(), files: [] };
  for (const path of paths) {
    const parts = path.split('/');
    const name = parts.pop() ?? '';
    let folder = root;
    for (const part of parts) {
      let next = folder.folders.get(part);
      if (!next) {
        next = { folders: new Map(), files: [] };
        folder.folders.set(part, next);
      }
      folder = next;
    }
    folder.files.push(name);
  }
  return root;
}

/** What is on screen: the folders first, and what is in the ones that are open. */
export function rowsOf(folder: Folder, open: ReadonlySet<string>, under = '', level = 1): Row[] {
  const rows: Row[] = [];
  for (const name of [...folder.folders.keys()].sort(order.compare)) {
    const path = `${under}${name}`;
    const isOpen = open.has(path);
    rows.push({ kind: 'folder', path, name, level, isOpen });
    const inside = folder.folders.get(name);
    if (isOpen && inside) for (const row of rowsOf(inside, open, `${path}/`, level + 1)) rows.push(row);
  }
  const files = [...folder.files].sort(order.compare);
  for (const name of files.slice(0, mostByFolder))
    rows.push({ kind: 'file', path: `${under}${name}`, name, level });
  const count = files.length - mostByFolder;
  if (count > 0) rows.push({ kind: 'more', path: `${under}…`, level, count });
  return rows;
}

/** The files that have all these words in their path. The ones that have them in their name come first. */
export function found(paths: readonly string[], words: string): { files: string[]; count: number } {
  const asked = words.toLowerCase().split(/\s+/).filter(Boolean);
  const its = paths.filter((path) => asked.every((word) => path.toLowerCase().includes(word)));
  const isNamed = (path: string) => asked.every((word) => nameOf(path).toLowerCase().includes(word));
  its.sort((one, other) => Number(isNamed(other)) - Number(isNamed(one)) || order.compare(one, other));
  return { files: its.slice(0, mostFound), count: its.length };
}
