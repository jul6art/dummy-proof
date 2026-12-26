import { openProject, type PackSources, type Project, waitingIn } from '@dummy-proof/engine';
import { agree } from '@dummy-proof/engine/person';
import type { Waiting } from './api.ts';

/**
 * What the projects bring with their repository: a pack, and programs to run on this machine. None of it is used until
 * the person has read it and agreed. That is kept here, never in the project.
 */
export class Agreements {
  private readonly file: string;
  private readonly packs: PackSources;

  constructor(file: string, packs: PackSources) {
    this.file = file;
    this.packs = packs;
  }

  /** What waits for the person in this project, with all that it would have run. */
  async waiting(path: string): Promise<Waiting | undefined> {
    const project = await this.open(path);
    const found = project && (await waitingIn(project, this.packs));
    if (!found) return undefined;
    const { pack, commands, print } = found;
    if (!pack) return { commands, print };
    const { name, version, description } = pack;
    return { pack: { name, version, description }, commands, print };
  }

  /** Keeps the agreement of the person to what they read. If it is something else since then, nothing is agreed to. */
  async agree(path: string, print: string): Promise<boolean> {
    const project = await this.open(path);
    return project !== undefined && agree(project, this.packs, print);
  }

  private open(path: string): Promise<Project | undefined> {
    return openProject(path, { agreements: this.file }).catch(() => undefined);
  }
}
