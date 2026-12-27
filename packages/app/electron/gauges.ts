import { realpathSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { type Gauge, gaugeFile, gaugeIn } from '@dummy-proof/engine';
import type { GaugesSeen } from './api.ts';
import { readJson, writeJson } from './files.ts';

/** What the stages of a project have cost, and what each conversation said last: the next one is counted from there. */
interface Spent {
  sessions: Record<string, number>;
  stages: Record<string, number>;
}

/** A gauge follows the agent in less than a second. */
const often = 250;
/** The conversations that are remembered, for each project: an older one starts again from what it says first. */
const mostSessions = 50;

function amountsIn(value: unknown): Record<string, number> {
  const amounts = Object.entries(Object(value) as Record<string, unknown>);
  return Object.fromEntries(
    amounts.filter((one): one is [string, number] => typeof one[1] === 'number' && one[1] >= 0),
  );
}

/** What the agents say of themselves while they work, that the plugin leaves in the data of the app. */
export class Gauges {
  private readonly folder: string;
  private readonly file: string;
  private readonly stageOf: (path: string) => Promise<number | undefined>;
  private readonly say: (path: string) => void;
  /** The projects whose agent was started, by the name of their file. */
  private readonly followed = new Map<string, string>();
  private readonly seen = new Map<string, Gauge>();
  private spent: Record<string, Spent>;
  /** When each file was read last. */
  private readonly times = new Map<string, number>();
  private timer: NodeJS.Timeout | undefined;
  private counting: Promise<void> = Promise.resolve();

  constructor(
    { folder, file }: { folder: string; file: string },
    stageOf: (path: string) => Promise<number | undefined>,
    say: (path: string) => void,
  ) {
    this.folder = folder;
    this.file = file;
    this.stageOf = stageOf;
    this.say = say;
    const saved = Object.entries(Object(readJson(file)) as Record<string, Partial<Spent>>);
    this.spent = Object.fromEntries(
      saved.map(([path, one]) => [
        path,
        { sessions: amountsIn(one?.sessions), stages: amountsIn(one?.stages) },
      ]),
    );
  }

  /** An agent starts in a project: what the one before said is not true any more. */
  start(path: string): void {
    const name = gaugeFile(realpathSync(path));
    this.followed.set(name, path);
    this.seen.delete(path);
    rmSync(join(this.folder, name), { force: true });
    this.timer ??= setInterval(() => this.look(), often).unref();
    this.say(path);
  }

  of(path: string): GaugesSeen {
    const { session: _, cost: __, ...said } = this.seen.get(path) ?? { session: '' };
    return { ...said, stages: { ...this.spent[path]?.stages } };
  }

  /** The conversation that the agent of a project is in, as it said it last. */
  conversationOf(path: string): string | undefined {
    return this.seen.get(path)?.session;
  }

  /** The project is off the list. */
  forget(path: string): void {
    const { [path]: _, ...others } = this.spent;
    this.keep(others);
  }

  /** Asked for, rather than waited for: the system can lose what is written just after it starts to watch. */
  private look(): void {
    for (const [name, path] of this.followed) {
      const at = statSync(join(this.folder, name), { throwIfNoEntry: false })?.mtimeMs;
      if (at === undefined || at === this.times.get(name)) continue;
      this.times.set(name, at);
      this.read(path, name);
    }
  }

  private read(path: string, name: string): void {
    const gauge = gaugeIn(readJson(join(this.folder, name)));
    if (!gauge) return;
    this.seen.set(path, gauge);
    this.say(path);
    // One after the other: what is counted twice would be paid twice.
    this.counting = this.counting.then(() => this.count(path, gauge)).catch(console.error);
  }

  /**
   * A stage costs what is between two things said during it. The first one of a conversation is where it starts from: it may
   * have begun long before. So is one that says less than before.
   */
  private async count(path: string, { session, cost }: Gauge): Promise<void> {
    if (cost === undefined) return;
    const { sessions = {}, stages = {} } = this.spent[path] ?? {};
    const { [session]: before, ...others } = sessions;
    if (cost === before && this.spent[path]) return;
    const stage = before !== undefined && cost >= before ? await this.stageOf(path) : undefined;
    const kept = Object.entries(others).slice(1 - mostSessions);
    this.keep({
      ...this.spent,
      [path]: {
        sessions: { ...Object.fromEntries(kept), [session]: cost },
        stages:
          stage === undefined || before === undefined
            ? stages
            : { ...stages, [stage]: (stages[stage] ?? 0) + cost - before },
      },
    });
    this.say(path);
  }

  private keep(spent: Record<string, Spent>): void {
    this.spent = spent;
    writeJson(this.file, spent);
  }
}
