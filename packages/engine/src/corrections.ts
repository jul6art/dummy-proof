// What the person wants corrected: the points they pinned on images of the product. A report is made as one batch.
import { EngineError } from './errors.ts';
import { readLines } from './files.ts';
import type { TestSeen } from './junit.ts';
import type { Project } from './project.ts';
import { askedFile, rulingsOf } from './rulings.ts';
import type { Device } from './screens.ts';
import { checkName } from './state.ts';
import { personFile } from './words.ts';

/** A point that the person pinned on an image of the product. */
export interface Point {
  /** `P-3`: the name that its acceptance test has too. */
  id: string;
  /** The page, by the name that the person saw, and the address it had. */
  screen: string;
  address: string;
  device: Device;
  /** Where it is, and the size of the image, in pixels of the page. */
  at: { x: number; y: number };
  size: { width: number; height: number };
  text: string;
  /** The path of the image. */
  image: string;
}

/** What the person asked for in one go. `isOut`: they took the point out, by themselves or when the agent asked about it. */
export interface Report {
  path: string;
  /** The batch that corrects it. */
  batch: string;
  at: string;
  points: (Point & { isOut: boolean; outAt?: string })[];
}

export const reportFolder = 'docs/corrections';

const isPoint = (value: unknown): value is Point => {
  const { id, screen, address, device, at, size, text, image } = Object(value) as Record<string, unknown>;
  const { x, y } = Object(at) as Record<string, unknown>;
  const { width, height } = Object(size) as Record<string, unknown>;
  return (
    /^P-\d{1,3}$/.test(String(id)) &&
    [screen, address, text, image].every((one) => typeof one === 'string') &&
    (device === 'desktop' || device === 'phone') &&
    [x, y, width, height].every(Number.isFinite)
  );
};

/** The points that the person took out by themselves, and when. Nothing puts one back: they pin it again. */
async function takenOut(root: string): Promise<Map<string, string>> {
  const lines = (await readLines(root, personFile)).filter(({ act }) => act === 'take-out');
  return new Map(
    lines.flatMap(({ at, batch, points }) =>
      (Array.isArray(points) ? points : []).map((id): [string, string] => [`${batch} ${id}`, String(at)]),
    ),
  );
}

/** Whether the person has taken out every one of these points: nobody has to decide about them any more. */
export async function areOut(root: string, batch: string, ids: string[]): Promise<boolean> {
  const out = await takenOut(root);
  return ids.every((id) => out.has(`${batch} ${id}`));
}

/**
 * The reports of the person, the oldest first. They are read where only the person writes, and not in the document: the
 * agent has that one to read.
 */
export async function reportsOf({ root }: Pick<Project, 'root'>): Promise<Report[]> {
  const lines = (await readLines(root, personFile)).filter(({ act }) => act === 'correct');
  if (lines.length === 0) return [];
  const answers = new Map((await rulingsOf({ root })).map((one) => [one.question, one]));
  const out = new Map<string, string>();
  for (const { id, question } of await readLines(root, askedFile)) {
    const { points } = Object(question) as { points?: { batch: string; ids: string[]; leave: string } };
    if (!points) continue;
    const answer = answers.get(String(id));
    // Asked again, the last answer holds.
    if (answer === undefined) continue;
    for (const one of points.ids)
      if (answer.answer === points.leave) out.set(`${points.batch} ${one}`, answer.at);
      else out.delete(`${points.batch} ${one}`);
  }
  for (const [one, at] of await takenOut(root)) out.set(one, at);
  return lines.flatMap(({ at, path, batch, points }) => {
    if (typeof path !== 'string' || typeof batch !== 'string' || !Array.isArray(points)) return [];
    const its = points.filter(isPoint).map((one) => {
      const outAt = out.get(`${batch} ${one.id}`);
      return { ...one, isOut: outAt !== undefined, ...(outAt === undefined ? {} : { outAt }) };
    });
    return [{ path, batch, at: String(at), points: its }];
  });
}

/** The points that a batch corrects. None: it is a batch like the others. */
export async function pointsOf(project: Pick<Project, 'root'>, batch: string): Promise<Point[]> {
  const report = (await reportsOf(project)).find((one) => one.batch === batch);
  return report?.points.filter(({ isOut }) => !isOut) ?? [];
}

/** The batches that the person asked for by a report, and that nobody has planned. */
export async function toPlan(project: Pick<Project, 'root'>, planned: string[]): Promise<string[]> {
  return (await reportsOf(project)).flatMap(({ batch, points }) =>
    planned.includes(batch) || points.every(({ isOut }) => isOut) ? [] : [batch],
  );
}

/** Whether a test says that it is the one of a point: `P-1` is not in `P-12`. */
export function isOfPoint({ name, labels }: Pick<TestSeen, 'name' | 'labels'>, id: string): boolean {
  const words = new RegExp(`(?<![\\p{L}\\p{N}])P[-_ ]?${id.slice(2)}(?!\\p{N})`, 'iu');
  return [name, ...labels].some((one) => words.test(one));
}

/** The points that no test has for itself: one that names three of them at once says nothing of which one holds. */
export function untested(ids: string[], tests: Pick<TestSeen, 'name' | 'labels'>[]): string[] {
  const seen = new Set<string>();
  for (const { name, labels } of tests) {
    // The name of the test says more than the one of what it is in.
    const named = [name, ...labels.toReversed()]
      .map((one) => ids.filter((id) => isOfPoint({ name: one, labels: [] }, id)))
      .find((some) => some.length > 0);
    if (named?.length === 1) seen.add(named[0] as string);
  }
  return ids.filter((id) => !seen.has(id));
}

/** The report of a batch, and these points of it. */
export async function pointsNamed(project: Project, batch: unknown, ids: unknown): Promise<string[]> {
  const name = checkName(String(batch));
  const report = (await reportsOf(project)).find((one) => one.batch === name);
  if (!report) throw new EngineError('unknown', `The person asked for no corrections under "${name}"`);
  if (!Array.isArray(ids) || ids.length === 0) throw new EngineError('damaged', 'Which points?');
  const all = report.points.map(({ id }) => id);
  const unknown = ids.filter((id) => !all.includes(id));
  if (unknown.length > 0)
    throw new EngineError('unknown', `Not a point of ${report.path}: ${unknown.join(', ')}`);
  if (await areOut(project.root, name, ids.map(String)))
    throw new EngineError('exists', 'The person took these points out: there is nothing to decide');
  return [...new Set(ids.map(String))];
}
