import { realpathSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { type Costs, depths, type Gauge, gaugeFile, gaugeIn } from '@dummy-proof/engine';
import type { GaugesSeen, Mean, Measured } from './api.ts';
import { readJson, writeJson } from './files.ts';

/** Where a project is while its agent works. */
export interface Spot {
  stage: number;
  batch?: string;
  /** The batches that are done then. One that was put aside, or opened again, is not. */
  done?: string[];
}

/** What the stages and the batches of a project have cost, and what each conversation said last: the next one is counted from there. */
interface Spent {
  sessions: Record<string, number>;
  stages: Record<string, number>;
  batches: Record<string, number>;
  /** The setting that each of them was made with, or an empty text when it changed in the middle. */
  asked: Record<string, string>;
  /** Where the project was the last time: what is behind is over. */
  last?: Omit<Spot, 'done'>;
  /** The batches that were done then. */
  done: string[];
}

const stageMark = (stage: number) => `stage ${stage}`;
const batchMark = (batch: string) => `batch ${batch}`;

/** What the person had chosen, when it changes what this part of the project costs. */
function askedAt({ stage, batch }: Spot, costs: Costs): [mark: string, asked: string] | undefined {
  if (stage === 2) return [stageMark(stage), String(costs.proposals)];
  if (stage === 1 || stage === 3) return [stageMark(stage), String(costs.hasDrafters)];
  return batch === undefined ? undefined : [batchMark(batch), costs.depth];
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
function textsIn(value: unknown): Record<string, string> {
  const texts = Object.entries(Object(value) as Record<string, unknown>);
  return Object.fromEntries(texts.filter((one): one is [string, string] => typeof one[1] === 'string'));
}

function spotIn(value: unknown): Spot | undefined {
  const { stage, batch } = Object(value) as Record<string, unknown>;
  if (typeof stage !== 'number') return undefined;
  return { stage, ...(typeof batch === 'string' ? { batch } : {}) };
}

const meanOf = (amounts: number[]): number => amounts.reduce((sum, one) => sum + one, 0) / amounts.length;

/** Of the projects that have such a part behind them: each one counts once, however long it was. */
function meanIn(projects: number[][]): Mean | undefined {
  const known = projects.filter((amounts) => amounts.length > 0).map(meanOf);
  return known.length > 0 ? { amount: meanOf(known), projects: known.length } : undefined;
}

export class Gauges {
  private readonly folder: string;
  private readonly file: string;
  private readonly spotOf: (path: string) => Promise<Spot | undefined>;
  private readonly costs: () => Costs;
  private readonly say: (path: string) => void;
  /** The projects whose agent was started, by the name of their file. */
  private readonly followed = new Map<string, string>();
  private readonly seen = new Map<string, Gauge>();
  private spent: Record<string, Spent>;
  /** Which file was read last for each of them. */
  private readonly marks = new Map<string, string>();
  private timer: NodeJS.Timeout | undefined;
  private counting: Promise<void> = Promise.resolve();

  constructor(
    { folder, file }: { folder: string; file: string },
    spotOf: (path: string) => Promise<Spot | undefined>,
    costs: () => Costs,
    say: (path: string) => void,
  ) {
    this.folder = folder;
    this.file = file;
    this.spotOf = spotOf;
    this.costs = costs;
    this.say = say;
    const saved = Object.entries(Object(readJson(file)) as Record<string, Partial<Spent>>);
    this.spent = Object.fromEntries(
      saved.map(([path, one]) => {
        const last = spotIn(one?.last);
        return [
          path,
          {
            sessions: amountsIn(one?.sessions),
            stages: amountsIn(one?.stages),
            batches: amountsIn(one?.batches),
            asked: textsIn(one?.asked),
            ...(last ? { last } : {}),
            done: Array.isArray(one?.done) ? one.done.filter((id) => typeof id === 'string') : [],
          },
        ];
      }),
    );
  }

  /** An agent starts in a project: what the one before said is not true any more. */
  start(path: string): void {
    // As the plugin does: the other one leaves the short names of Windows as they are.
    const name = gaugeFile(realpathSync.native(path));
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

  /**
   * What each choice of the person has cost on their projects. Only of what is over, and that was made with one choice
   * from its start to its end.
   */
  measured(): Measured {
    const all = Object.values(this.spent).map(({ stages, batches, asked, last, done }) => {
      const isBehind = (stage: number) => last !== undefined && last.stage > stage;
      const of = (numbers: number[], choice: string) =>
        numbers.flatMap((one) => {
          const cost = stages[one];
          return isBehind(one) && cost !== undefined && asked[stageMark(one)] === choice ? [cost] : [];
        });
      return {
        // The proposals of a stage share what it cost.
        proposals: isBehind(2) ? [3, 4, 5].flatMap((n) => of([2], String(n)).map((cost) => cost / n)) : [],
        batches: (depth: string) =>
          Object.entries(batches).flatMap(([id, cost]) =>
            asked[batchMark(id)] === depth && done.includes(id) ? [cost] : [],
          ),
        withDrafters: of([1, 3], 'true'),
        alone: of([1, 3], 'false'),
      };
    });
    const proposal = meanIn(all.map((one) => one.proposals));
    const withDrafters = meanIn(all.map((one) => one.withDrafters));
    const alone = meanIn(all.map((one) => one.alone));
    const reviews = depths.flatMap((depth) => {
      const mean = meanIn(all.map((one) => one.batches(depth)));
      return mean ? [[depth, mean] as const] : [];
    });
    return {
      depths: Object.fromEntries(reviews),
      ...(proposal ? { proposal } : {}),
      ...(withDrafters ? { withDrafters } : {}),
      ...(alone ? { alone } : {}),
    };
  }

  /** The conversation that the agent of a project is in, as it said it last: it may have left right after. */
  conversationOf(path: string): string | undefined {
    this.look();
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
      const file = statSync(join(this.folder, name), { throwIfNoEntry: false });
      // A time is not enough: two files can be written in one tick of the clock, that is long on Windows.
      const mark = file && `${file.mtimeMs} ${file.ino} ${file.size}`;
      if (mark === undefined || mark === this.marks.get(name)) continue;
      this.marks.set(name, mark);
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
    const { sessions = {}, stages = {}, batches = {}, asked = {}, last, done = [] } = this.spent[path] ?? {};
    const { [session]: before, ...others } = sessions;
    if (cost === before && this.spent[path]) return;
    const spot = before !== undefined && cost >= before ? await this.spotOf(path) : undefined;
    const kept = Object.entries(others).slice(1 - mostSessions);
    const more =
      spot && before !== undefined ? this.counted({ stages, batches, asked }, spot, cost - before) : {};
    this.keep({
      ...this.spent,
      [path]: {
        stages,
        batches,
        asked,
        ...(last ? { last } : {}),
        done,
        ...more,
        sessions: { ...Object.fromEntries(kept), [session]: cost },
      },
    });
    this.say(path);
  }

  private counted(
    { stages, batches, asked }: Pick<Spent, 'stages' | 'batches' | 'asked'>,
    spot: Spot,
    cost: number,
  ): Omit<Spent, 'sessions'> {
    const { stage, batch, done = [] } = spot;
    const [mark, choice] = askedAt(spot, this.costs()) ?? [];
    const before = mark === undefined ? undefined : asked[mark];
    return {
      stages: { ...stages, [stage]: (stages[stage] ?? 0) + cost },
      batches: batch === undefined ? batches : { ...batches, [batch]: (batches[batch] ?? 0) + cost },
      // Known from its first cost only: what was counted before this was kept has no choice that anybody knows.
      asked:
        mark === undefined || choice === undefined
          ? asked
          : { ...asked, [mark]: this.isNew(stages, batches, spot) || before === choice ? choice : '' },
      last: { stage, ...(batch === undefined ? {} : { batch }) },
      done,
    };
  }

  /** Nothing of it was counted before. */
  private isNew(
    stages: Record<string, number>,
    batches: Record<string, number>,
    { stage, batch }: Spot,
  ): boolean {
    return (batch === undefined ? stages[stage] : batches[batch]) === undefined;
  }

  private keep(spent: Record<string, Spent>): void {
    this.spent = spent;
    writeJson(this.file, spent);
  }
}
