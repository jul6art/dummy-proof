import { isDeepStrictEqual } from 'node:util';
import { isListOfApp, signList } from '@dummy-proof/engine';
import { readJson, writeJson } from './files.ts';

/**
 * A file of the app for what the person said, that another program can write in too. The app signs it, reads it once as it
 * starts, and then goes by what it knows: what is put in its place meanwhile is not theirs.
 */
export class OwnFile<T extends object> {
  private readonly file: string;
  private readonly name: string;
  /** As it is written. Nothing as long as the app has written nothing there. */
  private kept?: object;
  private value: T;
  /** Something is there, and this app cannot tell that it wrote it. The person is told, and says it again. */
  isStrange: boolean;

  /** `read` takes what it can: `isOurs` says whether the word of the person can be in it. */
  constructor(file: string, name: string, read: (said: unknown, isOurs: boolean) => T) {
    this.file = file;
    this.name = name;
    const said = readJson(file);
    const isOurs = said !== undefined && isListOfApp(said, name);
    this.isStrange = said !== undefined && !isOurs;
    if (isOurs) this.kept = Object(said) as object;
    this.value = read(said, isOurs);
  }

  get(): T {
    return this.value;
  }

  set(value: T): void {
    const kept = signList(value, this.name);
    writeJson(this.file, kept);
    this.value = value;
    // As it is read: what is not there is not written.
    this.kept = JSON.parse(JSON.stringify(kept)) as object;
    this.isStrange = false;
  }

  /** Writes again what the app knows, when another program has changed it since: it is read again at the next start. */
  putRight(): void {
    if (this.kept && !isDeepStrictEqual(readJson(this.file), this.kept)) writeJson(this.file, this.kept);
  }
}

/** The same, for what they said of each project. `read` gives nothing for what is not that. */
export class OwnByProject<T> extends OwnFile<{ projects: Record<string, T> }> {
  private readonly lost: readonly string[];

  constructor(file: string, name: string, read: (said: unknown) => T | undefined) {
    super(file, name, (said, isOurs) => ({
      projects: Object.fromEntries(
        namedIn(isOurs ? said : undefined).flatMap(([path, one]) => {
          const value = read(one);
          return value === undefined ? [] : [[path, value]];
        }),
      ),
    }));
    // As the versions of before wrote it, too.
    const said = this.isStrange ? readJson(file) : undefined;
    this.lost = [...namedIn(said), ...Object.entries(Object(said))].map(([path]) => path);
  }

  of(path: string): T | undefined {
    const { projects } = this.get();
    return Object.hasOwn(projects, path) ? projects[path] : undefined;
  }

  /** They had said something of this project, that the app cannot tell from what another program writes. */
  isLost(path: string): boolean {
    return this.isStrange && this.lost.includes(path);
  }

  keep(path: string, value: T | undefined): void {
    const { [path]: _, ...projects } = this.get().projects;
    this.set({ projects: value === undefined ? projects : { ...projects, [path]: value } });
  }
}

const namedIn = (said: unknown): [string, unknown][] => Object.entries(Object(Object(said).projects));
