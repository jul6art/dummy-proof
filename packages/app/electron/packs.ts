import { isAbsolute } from 'node:path';
import { commandsOf, openProject, type Pack, type PackSources, packsOf } from '@dummy-proof/engine';
import type { WaitingPack } from './api.ts';
import { readJson, writeJson } from './files.ts';

/**
 * The packs of the projects. The one a project carries came with its repository, and it has programs run on this
 * machine: it adds nothing until the person has read them and taken it. That is kept here, never in the project.
 */
export class PackKeeper {
  private readonly file: string;
  private readonly folders: Pick<PackSources, 'core' | 'packs'>;
  private readonly taken: Map<string, string>;

  constructor(file: string, folders: Pick<PackSources, 'core' | 'packs'>) {
    this.file = file;
    this.folders = folders;
    const known = Object.entries(Object(readJson(file)) as Record<string, unknown>);
    this.taken = new Map(
      known.filter((one): one is [string, string] => isAbsolute(one[0]) && typeof one[1] === 'string'),
    );
  }

  /** The pack of this project that waits for the person, with all that it would have run. */
  async waiting(path: string): Promise<WaitingPack | undefined> {
    const pack = await this.find(path);
    if (!pack) return undefined;
    const { name, version, description, print } = pack;
    return { name, version, description, print, commands: commandsOf(pack).map(({ command }) => command) };
  }

  /** Takes the pack the person read. Another one since then is not taken. */
  async take(path: string, print: string): Promise<boolean> {
    if ((await this.find(path))?.print !== print) return false;
    this.taken.set(path, print);
    writeJson(this.file, Object.fromEntries(this.taken));
    return true;
  }

  private async find(path: string): Promise<Pack | undefined> {
    const taken = this.taken.get(path);
    const project = await openProject(path).catch(() => undefined);
    return project && (await packsOf(project, { ...this.folders, ...(taken ? { taken } : {}) })).waiting;
  }
}
