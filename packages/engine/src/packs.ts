import { readdir, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parse } from 'yaml';
import { adoptionOf } from './adoption.ts';
import { agreementOf, commandsToAgree, type Launch } from './agreements.ts';
import type { Badges } from './badges.ts';
import { type Channels, isChannel } from './channels.ts';
import { adoptedBoxes, type BoxTemplate, instantiate } from './checklist.ts';
import { EngineError } from './errors.ts';
import { type Expected, isPattern, longestRun } from './expected.ts';
import { read } from './files.ts';
import { isCommand } from './forms.ts';
import { gateOf } from './gate.ts';
import { gatesIn } from './guard.ts';
import {
  fieldIn,
  fieldsOfPacks,
  fieldTakes,
  type Identity,
  type IdentityField,
  isField,
  testFilesIn,
  usualIn,
} from './identity.ts';
import { launchIn } from './launch.ts';
import { type Lookups, lookupsIn, lookupsToAgree } from './lookups.ts';
import { type Project, readSheet } from './project.ts';
import { checkName, placeAtWork, readState } from './state.ts';
import { filesAt, printOf, treeOf } from './tree.ts';

/** The form of the files of a pack that this engine reads. */
const packFormat = 1;
/** The pack that the project carries. */
export const ownFolder = '.dummy-proof/pack';

/** What a pack brings: data only. Its commands are run by the engine, once the person has taken the pack. */
export interface Pack {
  name: string;
  version: string;
  /** In each of its languages. */
  description: Record<string, string>;
  languages: string[];
  /** What is usual for a project of its stack. It answers nothing: the person takes it, or says something else. */
  usual: Identity;
  /** The files that say, all of them together, that a project which has code already is of its stack. */
  knownBy: string[];
  /** The boxes it adds to the gate of each stage, from 0 to 7. */
  stages: BoxTemplate[][];
  /** The ones it adds to the gate of each batch. */
  batch: BoxTemplate[];
  /** The gates a project takes or leaves, by name. */
  gates: Record<string, PackGate>;
  /** The files a project starts with, and the message of the commit that holds them. */
  kit: { files: KitTemplate[]; message?: Record<string, string> };
  /** The documents the agent writes after the kickoff, as they are before it does. */
  documents: KitTemplate[];
  /** The programs that can say that a workaround has nothing to wait for any more. They only read. */
  lookups: Lookups;
  /** The programs that can tell the person, away from this computer, that something waits for them. */
  channels: Channels;
  /** The badges of a README that it knows. */
  badges: Badges;
  /** Where its files are. */
  folder: string;
  /** The mark of all its files: changed, it is another pack, and the person takes it again. */
  print: string;
}

export interface KitTemplate {
  path: string;
  /** It holds the rules of the work: each one that is added says where it comes from. */
  cites?: true;
  /** `false`: for a project that starts. One that had code before has its own. */
  adopted?: false;
  /** What it holds, in each language the pack has it in. */
  texts: Record<string, string>;
}

export type Checklists = Pick<Pack, 'stages' | 'batch'>;

/** A gate in option. `label`: what it is, and `about`: what the person should know before they take it. */
export interface PackGate extends Checklists {
  label?: Record<string, string>;
  about?: Record<string, string>;
}

async function readData(folder: string, path: string): Promise<Record<string, unknown> | undefined> {
  const text = await read(folder, path);
  if (text === undefined) return undefined;
  try {
    return Object(parse(text)) as Record<string, unknown>;
  } catch {
    throw new EngineError('damaged', `Not a file of a pack: ${path}`);
  }
}

const isPlainName = (one: unknown): one is string => typeof one === 'string' && /^\w[\w.-]*$/.test(one);

/** What a pack says is usual, or nothing when a field is not for it, or cannot have this value. */
function usualOf(given: unknown = {}): Identity | undefined {
  const said = Object.entries(Object(given) as Record<string, unknown>);
  const isIts = ([name, value]: [string, unknown]) =>
    fieldsOfPacks.includes(name as IdentityField) && fieldTakes(name as IdentityField, value);
  if (!said.every(isIts)) return undefined;
  const usual = Object.fromEntries(said) as Identity;
  const { code, testFiles } = usual;
  // They are read together: a pattern that takes all the code leaves no test.
  const isNone = testFiles && testFilesIn({ writes: { code }, tests: { files: testFiles } }).length === 0;
  return isNone ? undefined : usual;
}

/** Reads a pack, and refuses it whole when one of its boxes could never be ticked, or would be without a proof. */
export async function readPack(asked: string): Promise<Pack> {
  const folder = await realpath(asked).catch(() => undefined);
  const about = folder && (await readData(folder, 'pack.yaml'));
  if (!about) throw new EngineError('unknown', `No pack here: ${asked}`);
  const { format, version, languages, description } = about;
  const damaged = (why: string) => new EngineError('damaged', `${why}: ${folder}`);
  if (typeof format === 'number' && format > packFormat) {
    throw new EngineError(
      'newer',
      `This pack has the format ${format}, and this version reads ${packFormat}`,
    );
  }
  if (format !== packFormat) throw damaged('A pack says its format');
  const name = checkName(about.name);
  if (typeof version !== 'string') throw damaged(`The pack ${name} says its version, as a text`);
  if (!Array.isArray(languages) || !languages.includes('en')) {
    throw damaged(`The pack ${name} says its languages, English among them`);
  }
  const checkTexts = (texts: unknown, what: string) => {
    const missing = languages.find((one) => {
      const text: unknown = Reflect.get(Object(texts), String(one));
      return typeof text !== 'string' || !text.trim();
    });
    if (missing) throw damaged(`In the pack ${name}, ${what} has no text in "${missing}"`);
  };
  checkTexts(description, 'the description');
  const usual = usualOf(about.usual);
  if (!usual) throw damaged(`In the pack ${name}, what is usual cannot be so`);
  const { knownBy = [] } = about;
  if (!Array.isArray(knownBy) || !knownBy.every(isPlainName))
    throw damaged(`In the pack ${name}, "knownBy" has the names of files at the root of a project`);

  const boxesOf = async (path: string): Promise<BoxTemplate[]> => {
    const data = await readData(folder, path);
    return data ? checked(data.boxes, path) : [];
  };
  const checked = (given: unknown, path: string): BoxTemplate[] => {
    const boxes = instantiate(given as BoxTemplate[], `${path} of the pack ${name}`);
    for (const { id, label } of boxes) checkTexts(label, `the box ${id}`);
    return boxes.map(({ status: _, ...box }, i) => {
      const { when, adopted, before } = (given as BoxTemplate[])[i] ?? {};
      if (before !== undefined) Object.assign(box, { before: checkName(before) });
      if (adopted !== undefined) {
        const [its] = instantiate([{ ...adopted, id: box.id }], path);
        const { label, expects } = its as BoxTemplate;
        checkTexts(label, `the box ${box.id} of a project with code`);
        Object.assign(box, { adopted: { label, expects } });
      }
      if (when === undefined) return box;
      const said = Object.entries(Object(when) as object);
      const isOf = ([name, value]: [string, unknown]) =>
        isField(name) && [value].flat().length > 0 && [value].flat().every((one) => fieldTakes(name, one));
      if (said.length === 0 || !said.every(isOf))
        throw damaged(`In the pack ${name}, the box ${box.id} is for a project that cannot be`);
      return { ...box, when };
    });
  };
  /** A gate in option adds its boxes to each batch, to some of the stages, or to both. */
  const gateOf = async (gate: string): Promise<PackGate> => {
    const path = `gates/${gate}.yaml`;
    const { boxes, stages = {}, label, about } = (await readData(folder, path)) ?? {};
    if (label !== undefined) checkTexts(label, `the name of the gate ${gate}`);
    if (about !== undefined) checkTexts(about, `what the gate ${gate} says of itself`);
    const said = Object.entries(Object(stages) as object);
    const isWrong = said.some(([stage]) => !/^[0-7]$/.test(stage));
    if (isWrong || (boxes === undefined && said.length === 0))
      throw damaged(`In the pack ${name}, the gate ${gate} has boxes, for each batch or for a stage`);
    const its = new Map(said);
    return {
      ...(label ? { label: label as Record<string, string> } : {}),
      ...(about ? { about: about as Record<string, string> } : {}),
      batch: boxes === undefined ? [] : checked(boxes, path),
      stages: Array.from({ length: 8 }, (_, stage) =>
        its.has(String(stage)) ? checked(its.get(String(stage)), path) : [],
      ),
    };
  };
  const templatesOf = (kept: unknown = [], where: string): Promise<KitTemplate[]> => {
    if (!Array.isArray(kept)) throw damaged(`In the pack ${name}, ${where} has files`);
    const templates = kept.map(async (one): Promise<KitTemplate> => {
      const { path, from, cites, adopted } = Object(one) as Record<string, unknown>;
      if (typeof path !== 'string') throw damaged(`In the pack ${name}, a file of ${where} has no path`);
      checkTexts(from, `the file ${path} of ${where}`);
      const texts = Object.entries(Object(from)).map(async ([language, file]) => {
        const text = await read(folder, String(file));
        if (text === undefined) throw damaged(`In the pack ${name}, there is no ${file}`);
        return [language, text];
      });
      return {
        path,
        texts: Object.fromEntries(await Promise.all(texts)),
        ...(cites === true ? { cites } : {}),
        ...(adopted === false ? { adopted } : {}),
      };
    });
    return Promise.all(templates);
  };
  const kitOf = async (): Promise<Pack['kit']> => {
    const { files: kept, message } = (await readData(folder, 'kit.yaml')) ?? {};
    if (message !== undefined) checkTexts(message, 'the message of its kit');
    const files = await templatesOf(kept, 'the kit');
    return { files, ...(message ? { message: message as Record<string, string> } : {}) };
  };
  const lookupsHere = async (): Promise<Lookups> => {
    const given = Object((await readData(folder, 'lookups.yaml'))?.lookups) as Record<string, unknown>;
    for (const [id, one] of Object.entries(given)) {
      const { label, command, what, at, after, until } = Object(one) as Record<string, unknown>;
      checkTexts(label, `the lookup ${checkName(id)}`);
      const isGood =
        isCommand(command) &&
        // Asked about what the workaround says, by a program that the pack names.
        command.slice(1).some((part) => part.includes('{what}')) &&
        !command[0]?.includes('{what}') &&
        isPattern(what) &&
        typeof until === 'string' &&
        until !== '' &&
        [at, after].every((part) => part === undefined || (typeof part === 'string' && part !== ''));
      if (!isGood) throw damaged(`In the pack ${name}, the lookup ${id} could never say anything`);
    }
    return given as unknown as Lookups;
  };
  const channelsHere = async (): Promise<Channels> => {
    const given = Object((await readData(folder, 'channels.yaml'))?.channels) as Record<string, unknown>;
    for (const [id, one] of Object.entries(given)) {
      const { label, command } = Object(one) as Record<string, unknown>;
      checkTexts(label, `the channel ${checkName(id)}`);
      if (!isChannel(command))
        throw damaged(
          `In the pack ${name}, the channel ${id} is given neither "{project}" nor "{text}", or more`,
        );
    }
    return given as unknown as Channels;
  };
  const badgesHere = async (): Promise<Badges> => {
    const given = Object((await readData(folder, 'badges.yaml'))?.badges) as Record<string, unknown>;
    for (const [id, one] of Object.entries(given)) {
      const { text, is, remote, file } = Object(one) as Record<string, unknown>;
      checkTexts(text, `the badge ${checkName(id)}`);
      if (!isPattern(is) || ![remote, file].every((part) => part === undefined || isPattern(part)))
        throw damaged(`In the pack ${name}, the badge ${id} says how it is known, with patterns`);
    }
    return given as unknown as Badges;
  };
  const files = await filesAt(folder, ['.']);
  const gates = files.flatMap((file) => /^gates\/([^/]+)\.yaml$/.exec(file)?.[1] ?? []);
  return {
    name,
    version,
    description: description as Record<string, string>,
    languages: languages.map(String),
    usual,
    knownBy,
    stages: await Promise.all(Array.from({ length: 8 }, (_, stage) => boxesOf(`stages/${stage}.yaml`))),
    batch: await boxesOf('batch.yaml'),
    gates: Object.fromEntries(
      await Promise.all(gates.map(async (gate) => [checkName(gate), await gateOf(gate)])),
    ),
    kit: await kitOf(),
    documents: await templatesOf((await readData(folder, 'documents.yaml'))?.files, 'the documents'),
    lookups: await lookupsHere(),
    channels: await channelsHere(),
    badges: await badgesHere(),
    folder,
    print: printOf(await treeOf(folder, files)),
  };
}

const holdsAll = (now: unknown[] = [], before: unknown[] = []) =>
  before.every((one) => now.some((other) => isDeepStrictEqual(one, other)));

/** Whether a proof asks for at least all that another one asked for. Two kinds are not compared. */
function isAsStrong(before: Expected, now: Expected): boolean {
  if (isDeepStrictEqual(before, now)) return true;
  if (before.type === 'tests' && now.type === 'tests') {
    // What was left to the identity sheet can be said. A floor that is a number only goes up.
    const same = (['command', 'report'] as const).every(
      (key) => before[key] === undefined || isDeepStrictEqual(before[key], now[key]),
    );
    const floor =
      before.atLeast === now.atLeast ||
      before.atLeast === undefined ||
      (typeof before.atLeast === 'number' &&
        typeof now.atLeast === 'number' &&
        now.atLeast >= before.atLeast);
    return (
      same &&
      floor &&
      (!before.skipped || now.skipped === 'refused') &&
      coversAll(before, now) &&
      lastsAsLong(before, now)
    );
  }
  if (before.type === 'coverage' && now.type === 'coverage') {
    return (
      before.lines === now.lines &&
      (['command', 'report'] as const).every(
        (key) => before[key] === undefined || isDeepStrictEqual(before[key], now[key]),
      ) &&
      holdsAll(now.of, before.of) &&
      holdsAll(before.except, now.except) &&
      coversAll(before, now) &&
      lastsAsLong(before, now)
    );
  }
  if (before.type === 'command' && now.type === 'command') {
    return (
      isDeepStrictEqual(before.command, now.command) &&
      before.prints === now.prints &&
      coversAll(before, now) &&
      lastsAsLong(before, now)
    );
  }
  if (before.type === 'score' && now.type === 'score') {
    const isSame = before.file === now.file && isDeepStrictEqual(before.value, now.value);
    return (
      isSame &&
      (before.command === undefined || isDeepStrictEqual(before.command, now.command)) &&
      (now.atLeast ?? -Infinity) >= (before.atLeast ?? -Infinity) &&
      (now.atMost ?? Infinity) <= (before.atMost ?? Infinity) &&
      coversAll(before, now) &&
      lastsAsLong(before, now)
    );
  }
  if (before.type === 'file' && now.type === 'file') {
    return (
      before.path === now.path &&
      (!before.contains || before.contains === now.contains) &&
      (!before.during || before.during === now.during) &&
      (!before.version || before.version === now.version) &&
      (!before.images || before.images === now.images) &&
      (now.sources ?? 0) >= (before.sources ?? 0) &&
      holdsAll(now.sections, before.sections)
    );
  }
  if (before.type === 'capture' && now.type === 'capture') return holdsAll(now.images, before.images);
  // One more place to look in is one more way to find them.
  if (before.type === 'rulings' && now.type === 'rulings')
    return before.about === now.about && (!before.in || (!!now.in && holdsAll(before.in, now.in)));
  if (before.type === 'mockups' && now.type === 'mockups') return before.holds === now.holds;
  if (before.type === 'breakdown' && now.type === 'breakdown')
    return before.holds === now.holds && holdsAll(now.sections, before.sections) && lastsAsLong(before, now);
  if (before.type === 'identity' && now.type === 'identity')
    return before.of === undefined ? now.of === undefined : holdsAll(now.of, before.of);
  if (
    before.type === 'brand' ||
    before.type === 'questions' ||
    before.type === 'kit' ||
    before.type === 'license'
  )
    return before.type === now.type;
  // What was left to each project, a pack can do for all of its own. The person reads the files all the same, and only the
  // sheet says how a project is deployed: they are asked each time.
  if (before.type === 'step') {
    if (before.is === 'files') return now.type === 'signature' && now.of !== undefined;
    return before.is !== 'deployment' && now.type === 'command';
  }
  if (before.type === 'version') return now.type === 'version';
  return (
    before.type === 'signature' &&
    now.type === 'signature' &&
    (!before.joined || !!now.joined) &&
    // A file that had to be there still has.
    (!now.optional || !!before.optional || !before.of?.length) &&
    holdsAll(now.of, before.of)
  );
}

/** Without a list, a proof covers the whole project. */
const coversAll = (before: { covers?: string[] }, now: { covers?: string[] }): boolean =>
  !now.covers || (before.covers !== undefined && holdsAll(now.covers, before.covers));

/** Too short, nothing could ever tick the box. */
const lastsAsLong = (before: { minutes?: number }, now: { minutes?: number }): boolean =>
  (now.minutes ?? longestRun) >= (before.minutes ?? longestRun);

/**
 * Adds the boxes of a pack to the ones before it. It cannot take one away, ask for less, or say something else of it: the
 * person signs what they read there.
 */
function add(before: BoxTemplate[], boxes: BoxTemplate[], pack: string): BoxTemplate[] {
  const all = [...before];
  const at = (id: string | undefined) => all.findIndex((one) => one.id === id);
  // Its place can be before a box that comes after it in the same list.
  let toPlace: BoxTemplate[] = [];
  for (const { before: next, ...box } of boxes) {
    const known = all[at(box.id)];
    if (next !== undefined && at(next) < 0 && !boxes.some(({ id }) => id === next && id !== box.id))
      throw new EngineError(
        'damaged',
        `The pack ${pack} has the box ${box.id} before ${next}, that is not there`,
      );
    if (!known) {
      if (next === undefined) all.push(box);
      else toPlace.push({ ...box, before: next });
    } else if (isAsStrong(known.expects, box.expects)) {
      // Which projects it is for stays what it was: for fewer of them, it would ask for less.
      const { when: _, adopted: __, ...rest } = box;
      all[at(box.id)] = {
        ...rest,
        label: known.label,
        ...(known.when ? { when: known.when } : {}),
        ...(known.adopted ? { adopted: known.adopted } : {}),
      };
    } else
      throw new EngineError(
        'weaker',
        `The pack ${pack} asks for less than what is there in the box ${box.id}`,
      );
  }
  while (toPlace.length > 0) {
    const ready = toPlace.filter((one) => at(one.before) >= 0);
    const [first] = toPlace;
    if (ready.length === 0)
      throw new EngineError('damaged', `The pack ${pack} has boxes before each other, like ${first?.id}`);
    for (const { before: next, ...box } of ready) all.splice(at(next), 0, box);
    toPlace = toPlace.filter((one) => !ready.includes(one));
  }
  return all;
}

/** Puts packs together, the first ones first. The gates in option that the project took come after them. */
export function compose(packs: Pack[], gates: string[] = []): Checklists {
  let stages: BoxTemplate[][] = Array.from({ length: 8 }, () => []);
  let batch: BoxTemplate[] = [];
  for (const pack of packs) {
    stages = stages.map((boxes, stage) => add(boxes, pack.stages[stage] ?? [], pack.name));
    batch = add(batch, pack.batch, pack.name);
  }
  for (const gate of gates) {
    const from = packs.filter((pack) => Object.hasOwn(pack.gates, gate));
    if (from.length === 0) throw new EngineError('unknown', `No pack has the gate ${gate}`);
    for (const pack of from) {
      const its = pack.gates[gate];
      stages = stages.map((boxes, stage) => add(boxes, its?.stages[stage] ?? [], pack.name));
      batch = add(batch, its?.batch ?? [], pack.name);
    }
  }
  // The images are taken once, with one tool.
  const tools = new Set(batch.flatMap(({ expects }) => (expects.type === 'faults' ? [expects.tool] : [])));
  if (tools.size > 1)
    throw new EngineError('damaged', `Only one tool looks at the screens: ${[...tools].join(', ')}`);
  // Whatever adds a box, the commit holds all that the others have proven: it is the last one.
  const isCommit = ({ expects }: BoxTemplate) => expects.type === 'commit';
  return { stages, batch: [...batch.filter((box) => !isCommit(box)), ...batch.filter(isCommit)] };
}

/** The programs a pack asks to run, each with its box: the person reads them before taking it. */
export function commandsOf(pack: Pack): { box: string; command: string[] }[] {
  const all = [pack, ...Object.values(pack.gates)];
  return all
    .flatMap(({ stages, batch }) => [...stages.flat(), ...batch])
    .flatMap(({ id, expects, adopted }) =>
      // The box has another proof in a project that had code: the person does not know yet which one it will be.
      [expects, ...(adopted ? [adopted.expects] : [])].flatMap((its) =>
        'command' in its && its.command ? [{ box: id, command: its.command }] : [],
      ),
    );
}

export interface PackSources {
  /** The folder of the neutral pack. The other ones of the product are beside it, `pack-web` for the pack `web`. */
  core: string;
  /** The folder where the person puts the ones they take, each in a folder of its name. */
  packs: string;
  /** What git runs before a commit that the person makes by hand: a runtime, and the program that looks for keys. */
  guard?: [string, string];
}

export interface Packs extends Checklists {
  packs: Pack[];
  /** The one that is in the project, and that the person has not taken, or not as it is now. It adds nothing. */
  waiting?: Pack;
}

/** Where a pack is: with the product, or in the folder of the person. One of the product is the one that it says. */
async function folderOf(name: string, { core, packs }: PackSources): Promise<string> {
  const its = join(dirname(core), `pack-${name}`);
  return (await read(its, 'pack.yaml').catch(() => undefined)) === undefined ? join(packs, name) : its;
}

/** The packs that a project can take, beside the neutral one. The ones that cannot be read are not there. */
export async function packsToTake(sources: PackSources): Promise<Pick<Pack, 'name' | 'description'>[]> {
  const namesIn = (folder: string) => readdir(folder).catch((): string[] => []);
  const [beside, theirs] = await Promise.all([namesIn(dirname(sources.core)), namesIn(sources.packs)]);
  const shipped = beside.flatMap((one) => (one.startsWith('pack-') ? [one.slice('pack-'.length)] : []));
  const names = [...new Set([...shipped, ...theirs])].filter((name) => name !== 'core').sort();
  const found = await Promise.all(
    names.map(async (name) => {
      const pack = await Promise.resolve(name)
        .then((one) => folderOf(checkName(one), sources))
        .then(readPack)
        .catch(() => undefined);
      return pack?.name === name ? [{ name, description: pack.description }] : [];
    }),
  );
  return found.flat();
}

/**
 * What the packs of a project say is usual, for the fields that nobody has filled. The last one that says it wins. Nothing
 * when one of them cannot be read: that is said where its boxes are, and the sheet is still there to correct it.
 */
export async function offeredOf(project: Project, sources: PackSources): Promise<Identity> {
  const sheet = await readSheet(project.root);
  const { packs } = await takenIn(project, sources, sheet).catch(() => ({ packs: [] as Pack[] }));
  const said: Identity = Object.assign({}, ...packs.map(({ usual }) => usual));
  return Object.fromEntries(
    Object.entries(said).filter(([name]) => fieldIn(sheet, name as IdentityField) === undefined),
  );
}

/** What runs the tests of a folder that has code, by the first pack that knows its stack. Nobody has agreed to it yet. */
export async function offeredBy(
  root: string,
  sources: PackSources,
): Promise<{ command: string[]; report: string; pack: string; known: string[] } | undefined> {
  for (const { name } of await packsToTake(sources)) {
    const pack = await readPack(await folderOf(name, sources));
    const { testCommand, testReport } = pack.usual;
    if (pack.knownBy.length === 0 || testCommand === undefined || testReport === undefined) continue;
    const seen = await Promise.all(pack.knownBy.map((file) => read(root, file).catch(() => undefined)));
    if (seen.some((text) => text === undefined)) continue;
    return { command: testCommand as string[], report: String(testReport), pack: name, known: pack.knownBy };
  }
  return undefined;
}

/** The packs that the identity sheet names, and whether each one is there. A project whose pack is lost has no list. */
export async function packsNamed(
  project: Pick<Project, 'root'>,
  sources: PackSources,
): Promise<{ name: string; isThere: boolean }[]> {
  const names = (fieldIn(await readSheet(project.root), 'packs') ?? []) as string[];
  return Promise.all(
    names.map(async (name) => {
      const pack = await folderOf(name, sources)
        .then(readPack)
        .catch(() => undefined);
      return { name, isThere: name === 'core' || pack?.name === name };
    }),
  );
}

/** The neutral pack, the ones that the identity sheet names, then the one that the project carries. */
async function takenIn(
  project: Project,
  sources: PackSources,
  sheet: Record<string, unknown>,
): Promise<{ packs: Pack[]; waiting?: Pack }> {
  // What is no list of names says nothing: the project goes on with the neutral pack, and the field is asked again.
  const names = ((fieldIn(sheet, 'packs') ?? []) as string[]).filter((name) => name !== 'core');
  const packs = [await readPack(sources.core)];
  for (const name of new Set(names)) {
    const pack = await readPack(await folderOf(name, sources));
    if (pack.name !== name)
      throw new EngineError('damaged', `The folder ${name} holds the pack ${pack.name}`);
    packs.push(pack);
  }
  const hasOwn = (await read(project.root, `${ownFolder}/pack.yaml`)) !== undefined;
  const own = hasOwn ? await readPack(join(project.root, ownFolder)) : undefined;
  if (own && packs.some(({ name }) => name === own.name)) {
    throw new EngineError('damaged', `The pack of the project has the name of another one: ${own.name}`);
  }
  const isTaken = own !== undefined && own.print === (await agreementOf(project)).pack;
  if (isTaken) packs.push(own);
  return { packs, ...(own && !isTaken ? { waiting: own } : {}) };
}

/** The gates in option that its packs have, and whether each one is there. A name that no pack has is not one of them. */
export async function gatesOf(
  project: Project,
  sources: PackSources,
): Promise<({ name: string; isOn: boolean } & Pick<PackGate, 'label' | 'about'>)[]> {
  const sheet = await readSheet(project.root);
  const { packs } = await takenIn(project, sources, sheet);
  const [names, on] = [new Set(packs.flatMap(({ gates }) => Object.keys(gates))), gatesIn(sheet)];
  return [...names].sort().map((name) => {
    const { label, about } = packs.findLast(({ gates }) => Object.hasOwn(gates, name))?.gates[name] ?? {};
    return { name, isOn: on.includes(name), ...(label ? { label } : {}), ...(about ? { about } : {}) };
  });
}

/**
 * Refuses the packs and the gates that a project cannot take, before they are kept. A pack that is not there would leave the
 * project without a list. A gate that no pack has holds nothing: with a slip in its name, the person would believe that it
 * does. Nothing is read for another field: a pack that is lost holds back no other answer.
 */
export async function checkTaken(
  project: Project,
  sources: PackSources,
  field: string,
  value: unknown,
): Promise<void> {
  if (field !== 'packs' && field !== 'gates') return;
  const sheet = await readSheet(project.root);
  if (field === 'packs') {
    await takenIn(project, sources, { packs: value }).catch((error: unknown) => {
      if (!(error instanceof EngineError)) throw error;
      throw new EngineError('damaged', `The project cannot take these packs. ${error.message}`);
    });
    return;
  }
  const { packs } = await takenIn(project, sources, sheet);
  const wanted = [value].flat().flatMap((name) => (name === 'none' ? [] : [String(name)]));
  const lost = wanted.filter((name) => !packs.some(({ gates }) => Object.hasOwn(gates, name)));
  if (lost.length > 0) throw new EngineError('damaged', `No pack has this gate: ${lost.join(', ')}`);
  compose(packs, wanted);
}

/** The checklists of a project. */
export async function packsOf(project: Project, sources: PackSources): Promise<Packs> {
  const sheet = await readSheet(project.root);
  const { packs, waiting } = await takenIn(project, sources, sheet);
  const said = [fieldIn(sheet, 'gates')].flat();
  // The one that is usual, and that nobody named, is there when a pack has it.
  const wanted = gatesIn(sheet)
    .map((gate) => checkName(gate))
    .filter((gate) => said.includes(gate) || packs.some(({ gates }) => Object.hasOwn(gates, gate)));
  const { stages, batch } = compose(packs, wanted);
  const isFor = ({ when = {} }: BoxTemplate) =>
    Object.entries(when).every(([name, value]) =>
      [value].flat().includes(usualIn(sheet, name as IdentityField) as string),
    );
  const isAdopted = (await adoptionOf(project)) !== undefined;
  const its = (boxes: BoxTemplate[]) => boxes.filter(isFor);
  return {
    stages: stages.map((boxes) => (isAdopted ? adoptedBoxes(its(boxes)) : its(boxes))),
    // Only its foundation is another one: which batch starts is not known here.
    batch: its(batch),
    packs,
    ...(waiting ? { waiting } : {}),
  };
}

/** What a project would have run on this machine, and the pack it carries, for as long as the person has not agreed. */
export interface Waiting {
  pack?: Pack;
  commands: string[][];
  /** A deployment that is about to start, once the person agrees to it, this time. It waits for the rest. */
  launch?: Launch;
  /** The mark of all this: the person agrees to what they were shown, and nothing else. */
  print: string;
}

export async function waitingIn(project: Project, sources: PackSources): Promise<Waiting | undefined> {
  const { waiting: pack, packs } = await packsOf(project, sources);
  const commands = [...(pack ? commandsOf(pack).map(({ command }) => command) : [])];
  const asked = [...(await commandsToAgree(project)), ...(await lookupsToAgree(project, lookupsIn(packs)))];
  for (const command of asked) {
    if (!commands.some((one) => isDeepStrictEqual(one, command))) commands.push(command);
  }
  if (!pack && commands.length === 0) {
    const { boxes } = await gateOf(project, placeAtWork(await readState(project)));
    const launch = await launchIn(project, boxes, await agreementOf(project));
    if (!launch) return undefined;
    const print = printOf(new Map([[launch.at, JSON.stringify(launch)]]));
    return { commands, launch, print };
  }
  return {
    ...(pack ? { pack } : {}),
    commands,
    print: printOf(new Map([[pack?.print ?? '', JSON.stringify(commands)]])),
  };
}

/** Fills a template: `{{name}}` becomes its value, and nothing else is looked at. A name nobody knows stays. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{\{\s*([\w-]+)\s*\}\}/g, (whole, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : whole,
  );
}
