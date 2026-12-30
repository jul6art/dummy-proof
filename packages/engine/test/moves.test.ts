// Projects that a person moves, copies, puts in the place of one another and starts again, in any order; and a program that
// cuts what they said last. By hand, the case that nobody thought of is not there.
import files, { cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { createProject, openProject, rememberHeads, strangersOf, useKeys } from '@dummy-proof/engine';
import { answerStrangers, waive } from '@dummy-proof/engine/person';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { installation } from './helpers/keys.ts';
import { box, folder } from './helpers/project.ts';

afterEach(() => useKeys(undefined));

const boxes = Array.from({ length: 24 }, (_, i) => `box-${i}`);
const template = { documents: 'repository' as const, checklist: boxes.map((id) => box(id)) };
interface One {
  root: string;
  said: number;
  been: string[];
}

/** The same numbers each time for a seed. */
function picks(seed: number): (count: number) => number {
  let now = seed;
  return (count) => {
    now = (now * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((now / 2_147_483_648) * count);
  };
}

async function play(seed: number, hasCopies: boolean): Promise<number> {
  const [pick, home, keys, story] = [picks(seed), await folder(), installation(), [] as string[]];
  const file = join(home, 'heads.json');
  const [places, all]: [string[], One[]] = [[], []];
  const place = () => join(home, `p${places.push('')}`);
  /** The app closes, then opens. It looks at its list at once, or with the first project. */
  const again = async () => {
    useKeys({ ...keys, heads: file });
    if (pick(2) === 0) await rememberHeads();
  };
  const card = async ({ root }: One) => strangersOf(await openProject(root));
  const say = async (one: One) => {
    const id = boxes[one.said];
    if (id) await waive(await openProject(one.root), { stage: 0 }, id, 'Said');
    one.said++;
  };
  const start = async (root: string) => {
    await mkdir(root, { recursive: true });
    await createProject(root, template);
  };
  const isMissed = async (one: One, how: string) =>
    expect(await card(one), `${seed}: ${story.join(', ')}: ${how}`).toBeDefined();
  /** Nothing is asked to who did nothing wrong. With copies, no more than once: which one moved is not always known. */
  const isQuiet = async (one: One) => {
    const found = await card(one);
    if (found && hasCopies)
      await answerStrangers(await openProject(one.root), { print: found.print, isTaken: true });
    expect(hasCopies ? await card(one) : found, `${seed}: ${story.join(', ')}`).toBeUndefined();
  };

  await again();
  for (let i = 0; i < 2; i++) {
    const root = place();
    await start(root);
    all.push({ root, said: 0, been: [root] });
  }
  const does: Record<string, (one: One, other: One) => Promise<unknown>> = {
    say,
    more: say,
    both: () => Promise.all(all.map(say)),
    restart: again,
    move: async (one) => {
      const to = place();
      await rename(one.root, to);
      one.root = to;
    },
    swap: async (one, other) => {
      const aside = place();
      await rename(one.root, aside);
      await rename(other.root, one.root);
      await rename(aside, other.root);
      [one.root, other.root] = [other.root, one.root];
    },
    take: async (one, other) => {
      const to = place();
      await rename(one.root, to);
      await rename(other.root, one.root);
      [other.root, one.root] = [one.root, to];
    },
    renew: async (one) => {
      await rm(join(one.root, '.dummy-proof'), { recursive: true });
      await createProject(one.root, template);
      one.said = 0;
    },
    cut: async (one) => {
      const [from, journal] = [one.root, '.dummy-proof/person.jsonl'];
      const [whole, list] = [await readFile(join(from, journal), 'utf8'), await readFile(file, 'utf8')];
      const lines = whole.trim().split('\n');
      const left = lines.slice(0, -1 - pick(Math.min(3, lines.length - 1)));
      await writeFile(join(from, journal), left.concat('').join('\n'));
      await again();
      await isMissed(one, 'cut');
      // Then the folder goes where it was once, or where nothing was.
      const free = one.been.filter((root) => !all.some((other) => other.root === root));
      one.root = [...free, place()][pick(free.length + 1)] ?? from;
      await rename(from, one.root);
      await again();
      await isMissed(one, 'cut, and moved');
      await rename(one.root, from);
      one.root = from;
      await writeFile(join(from, journal), whole);
      await writeFile(file, list);
      await again();
    },
    ...(hasCopies
      ? {
          copy: async ({ root, said }) => {
            const to = place();
            await cp(root, to, { recursive: true });
            all.push({ root: to, said, been: [to] });
          },
        }
      : {}),
  };
  const names = Object.keys(does);
  let cuts = 0;
  for (let step = 0; step < 14; step++) {
    const [name = '', one] = [names[pick(names.length)], all[pick(all.length)]];
    const other = all.find((some) => some !== one);
    if (!one || !other) continue;
    story.push(name);
    await does[name]?.(one, other);
    if (name === 'cut') cuts++;
    for (const some of all) {
      if (!some.been.includes(some.root)) some.been.push(some.root);
      await isQuiet(some);
    }
  }
  return cuts;
}

// Out of a hundred games, the ones that one mistake or another did not get through: what was known of a folder that the
// project had left, and a project taken for another one. A new gesture changes them all.
it.each([
  ['moved', false, [10, 36, 88]],
  ['copied too', true, [10, 42]],
] as const)('the last lines are missed, and nothing else, whatever is %s', async (_, hasCopies, seeds) => {
  let cuts = 0;
  for (const seed of seeds) cuts += await play(seed, hasCopies);
  expect(cuts).toBeGreaterThanOrEqual(seeds.length - 1);
});

it('knows a project in one folder only, when two of them go on at the same time', async () => {
  const home = await folder();
  const [first, last, beside] = ['first', 'last', 'beside'].map((name) => join(home, name)) as [
    string,
    string,
    string,
  ];
  useKeys({ ...installation(), heads: join(home, 'heads.json') });
  const say = async (root: string, id: string) => waive(await openProject(root), { stage: 0 }, id, 'Said');
  for (const root of [first, beside]) {
    await mkdir(root);
    await createProject(root, template);
    await say(root, 'box-0');
  }
  await rename(first, last);
  // What is read of the list comes late: the other project has gone on meanwhile.
  const { open } = files;
  vi.spyOn(files, 'open').mockImplementation(async (path, ...how) => {
    const file = await open(path, ...how);
    if (!String(path).endsWith('heads.json')) return file;
    const readFile = file.readFile.bind(file) as (...how: unknown[]) => Promise<string>;
    file.readFile = (async (...how: unknown[]) => {
      const text = await readFile(...how);
      await new Promise((done) => setTimeout(done, 5 + 10 * pick(4)));
      return text;
    }) as typeof file.readFile;
    return file;
  });
  const pick = picks(3);
  syncBuiltinESMExports();
  onTestFinished(() => {
    vi.restoreAllMocks();
    syncBuiltinESMExports();
  });
  for (const id of ['box-1', 'box-2', 'box-3'])
    await Promise.all([last, beside].map((root) => say(root, id)));
  const { heads } = JSON.parse(await readFile(join(home, 'heads.json'), 'utf8')) as {
    heads: { root: string }[];
  };
  expect(heads.map(({ root }) => root).sort()).toEqual([beside, last]);
  // Back where it was, without the last thing that the person said.
  const journal = join(last, '.dummy-proof/person.jsonl');
  const lines = (await readFile(journal, 'utf8')).trim().split('\n');
  const { n } = JSON.parse(lines.pop() ?? '') as { n: number };
  await writeFile(journal, lines.concat('').join('\n'));
  await rename(last, first);
  expect(await strangersOf(await openProject(first))).toMatchObject({
    gone: [`.dummy-proof/person.jsonl ${n}`],
  });
});
