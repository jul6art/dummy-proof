import { type FSWatcher, watch } from 'node:fs';
import { join } from 'node:path';
import {
  advance,
  connectionsOf,
  gateOf,
  note,
  openProject,
  outputOf,
  type PackSources,
  type Place,
  type Project,
  packsOf,
  placeAtWork,
  readState,
  type State,
  waitingIn,
} from '@dummy-proof/engine';
import { agree, sign } from '@dummy-proof/engine/person';
import type { Checklist, Connections, Waiting } from './api.ts';

export function checkPlace(message: unknown): Place {
  const { stage, batch } = Object(message) as Record<string, unknown>;
  if (typeof batch === 'string') return { batch };
  return { stage: checkStage(stage) };
}

export function checkStage(message: unknown): number {
  if (!Number.isInteger(message) || (message as number) < 0 || (message as number) > 7) {
    throw new Error('Not a stage');
  }
  return message as number;
}

/** The batches that keep the stage of the development open. */
const leftIn = ({ stage, batches }: State): number =>
  stage === 4 ? batches.filter(({ status }) => status !== 'done').length : 0;

/** What the engine writes while a program runs, and nobody reads on screen. */
const passing = /^proofs[\\/]raw[\\/]|\.tmp$|(^|[\\/])lock(\.break)?$/;

/** The projects on screen: their gates, read again each time, and the word that something in them has changed. */
export class Workspaces {
  private readonly agreements: string;
  private readonly packs: PackSources;
  private readonly changed: (path: string) => void;
  private readonly watchers = new Map<string, FSWatcher>();

  /** The agreements of the person are kept in a file of the app, never in a project. */
  constructor(agreements: string, packs: PackSources, changed: (path: string) => void) {
    this.agreements = agreements;
    this.packs = packs;
    this.changed = changed;
  }

  /** Follows the state of a project, that the agent changes from its own process. */
  private follow(path: string): void {
    if (this.watchers.has(path)) return;
    let isTold = false;
    try {
      const watcher = watch(join(path, '.dummy-proof'), { recursive: true, persistent: false }, (_, name) => {
        // Several files change for one box: they are told once.
        if (isTold || (name && passing.test(name))) return;
        isTold = true;
        setTimeout(() => {
          isTold = false;
          this.changed(path);
        }, 100);
      });
      watcher.on('error', () => this.leave(path));
      this.watchers.set(path, watcher);
    } catch {
      // No state yet, or a folder that is gone. It is looked at again when the person comes back to it.
    }
  }

  leave(path: string): void {
    this.watchers.get(path)?.close();
    this.watchers.delete(path);
  }

  /** The gate at work, or the one of a stage. */
  async checklist(path: string, stage?: number): Promise<Checklist | undefined> {
    const project = await this.open(path);
    if (!project) return undefined;
    const state = await readState(project);
    const now = placeAtWork(state);
    const place = stage === undefined || stage === state.stage ? now : { stage };
    const batch = 'batch' in place ? place.batch : undefined;
    const position = state.batches.findIndex(({ id }) => id === batch) + 1;
    return {
      ...(await gateOf(project, place)),
      place,
      stage: 'stage' in place ? place.stage : state.stage,
      isAtWork: place === now,
      status: state.status,
      batchesLeft: 'stage' in place && place === now ? leftIn(state) : 0,
      ...(batch ? { batch: { id: batch, position, count: state.batches.length } } : {}),
    };
  }

  async output(path: string, place: Place, box: string): Promise<string | undefined> {
    const project = await this.open(path);
    return project && outputOf(project, place, box);
  }

  /** The person signs what they had in front of them, and the project goes on. The last stage ends it. */
  async sign(path: string, print: string): Promise<boolean> {
    const project = await this.open(path);
    if (!project) return false;
    const state = await readState(project);
    const { stage } = state;
    // Read before the signature: a pack that cannot be read would leave the project between two stages.
    const next = stage < 7 ? (await packsOf(project, this.packs)).stages[stage + 1] : undefined;
    const gate = await gateOf(project, { stage });
    if (!gate.open || gate.print !== print || leftIn(state) > 0) return false;
    await sign(project, print);
    if (next) await advance(project, next);
    return true;
  }

  /**
   * What came with a project and waits for the person: a pack, and programs to run on this machine. None of it is used
   * until they have read it and agreed.
   */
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

  /** Written before the agent starts: what answers after that is its plugin. */
  async starting(path: string): Promise<void> {
    const project = await this.open(path).catch(() => undefined);
    if (project) await note(project, 'start');
  }

  async connections(path: string): Promise<Connections> {
    const project = await this.open(path);
    return project ? connectionsOf(project) : { hooks: false, server: false };
  }

  /** Nothing for a folder without a state: it waits for its kickoff. */
  private async open(path: string): Promise<Project | undefined> {
    try {
      const project = await openProject(path, { agreements: this.agreements });
      // It may have had no state to follow when the person came to it.
      this.follow(path);
      return project;
    } catch (error) {
      if ((error as { code?: unknown }).code === 'no-project') return undefined;
      throw error;
    }
  }
}
