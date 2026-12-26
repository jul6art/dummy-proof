import { existsSync } from 'node:fs';
import { basename, isAbsolute } from 'node:path';
import { openFolders, openProject, type Progress } from '@dummy-proof/engine';
import { readJson, writeJson } from './files.ts';

export interface KnownProject {
  path: string;
  name: string;
  lastOpened: string;
}

function isKnown(value: unknown): value is KnownProject {
  const { path, name, lastOpened } = Object(value) as Record<string, unknown>;
  return (
    typeof path === 'string' && isAbsolute(path) && typeof name === 'string' && typeof lastOpened === 'string'
  );
}

/** The folders the person opened: their path, their name, the last time. Nothing else is kept. */
export class ProjectList {
  private readonly file: string;
  private known: KnownProject[];
  private readonly picked = new Set<string>();

  constructor(file: string) {
    this.file = file;
    const saved = readJson(file);
    this.known = Array.isArray(saved)
      ? saved.filter(isKnown).map(({ path, name, lastOpened }) => ({ path, name, lastOpened }))
      : [];
  }

  /** The last opened first. */
  all(): KnownProject[] {
    return this.known.toSorted((a, b) => b.lastOpened.localeCompare(a.lastOpened));
  }

  /** The person designated this folder in the picker of the system. */
  chosen(path: string): void {
    this.picked.add(path);
  }

  /** Accepts a folder the person chose, now or before. The interface cannot make one up. */
  check(message: unknown): string {
    const known = (path: string) =>
      this.picked.has(path) || this.known.some((project) => project.path === path);
    if (typeof message !== 'string' || !known(message)) throw new Error('Not a chosen folder');
    return message;
  }

  opened(path: string, now: Date): KnownProject {
    const project = { path, name: basename(path) || path, lastOpened: now.toISOString() };
    this.save([project, ...this.known.filter((other) => other.path !== path)]);
    return project;
  }

  /** Takes it off the list. Its folder is left as it is. */
  forget(path: string): void {
    this.save(this.known.filter((project) => project.path !== path));
  }

  private save(known: KnownProject[]): void {
    writeJson(this.file, known);
    this.known = known;
  }
}

/** Asks projects where they are. One on a disk that no longer answers must not hold the others. */
export class ProgressReader {
  private readonly read: (path: string) => Promise<Progress | undefined>;
  private readonly timeout: number;
  private readonly asked = new Map<string, Promise<Progress | undefined>>();

  constructor(read: (path: string) => Promise<Progress | undefined>, timeout = 2_000) {
    this.read = read;
    this.timeout = timeout;
  }

  /** How many folders have not answered yet. */
  get waiting(): number {
    return this.asked.size;
  }

  async of(path: string): Promise<Progress | undefined> {
    // A read cannot be cancelled, and holds a thread until it ends: never two for the same folder.
    const reading = this.asked.get(path) ?? this.read(path).finally(() => this.asked.delete(path));
    this.asked.set(path, reading);
    let timer: NodeJS.Timeout | undefined;
    const late = new Promise<undefined>((done) => {
      timer = setTimeout(done, this.timeout, undefined);
    });
    return Promise.race([reading, late]).finally(() => clearTimeout(timer));
  }
}

/** The folders the person opened to the agent of a project. The agent does not start with one that is gone. */
export async function foldersOf(path: string): Promise<string[]> {
  try {
    return (await openFolders(await openProject(path))).filter((folder) => existsSync(folder));
  } catch {
    // No project here yet, or one that cannot be read: nothing was opened.
    return [];
  }
}
