import { basename, isAbsolute } from 'node:path';
import type { Progress } from '@dummy-proof/engine';
import { readJson, writeJson } from './files.ts';

export interface KnownProject {
  path: string;
  name: string;
  /** Empty as long as they have not opened it: they added it with the others. */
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

  /** The last opened first. The ones that never were come after, by their name. */
  all(): KnownProject[] {
    return this.known.toSorted(
      (a, b) => b.lastOpened.localeCompare(a.lastOpened) || a.name.localeCompare(b.name),
    );
  }

  has(path: string): boolean {
    return this.known.some((project) => project.path === path);
  }

  /** The person designated this folder in the picker of the system. */
  chosen(path: string): void {
    this.picked.add(path);
  }

  /** Accepts a folder the person chose, now or before. The interface cannot make one up. */
  check(message: unknown): string {
    if (typeof message !== 'string' || !(this.picked.has(message) || this.has(message)))
      throw new Error('Not a chosen folder');
    return message;
  }

  nameOf(path: string): string {
    return this.known.find((project) => project.path === path)?.name ?? basename(path);
  }

  opened(path: string, now: Date): KnownProject {
    const project = { path, name: basename(path) || path, lastOpened: now.toISOString() };
    this.save([project, ...this.known.filter((other) => other.path !== path)]);
    return project;
  }

  /** Adds folders that the person has not opened yet. Says how many were not there. */
  add(paths: string[]): number {
    const added = [...new Set(paths)].filter((path) => !this.has(path));
    if (added.length > 0)
      this.save([
        ...this.known,
        ...added.map((path) => ({ path, name: basename(path) || path, lastOpened: '' })),
      ]);
    return added.length;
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
