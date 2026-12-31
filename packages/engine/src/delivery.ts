// The delivery record: what a project shows at its end. It puts together what is there, and nobody writes a word for it.

import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { parse, stringify } from 'yaml';
import { type Adoption, adoptionOf, untouchedSince } from './adoption.ts';
import { changedIn } from './amendments.ts';
import { breakdownOf, recordsOf } from './breakdown.ts';
import { type BoxTemplate, fileOf, format, type Place } from './checklist.ts';
import { notCommitted, others } from './commits.ts';
import { languageNamed } from './conversation.ts';
import { pageOf } from './delivery-page.ts';
import { digestOfContent, plain } from './ends.ts';
import { EngineError } from './errors.ts';
import { alone, inside, read, readYaml, remove, whenFree, write, writeImage } from './files.ts';
import { findingsOf } from './findings.ts';
import { type BoxSeen, gateOf, log } from './gate.ts';
import { git } from './git.ts';
import { isGuarded } from './guard.ts';
import { identityOf } from './identity.ts';
import type { Count } from './junit.ts';
import { type Standing, standingOf } from './lookups.ts';
import { imagesOf, mockupsOf, type Theme } from './mockups.ts';
import { type OtherAgent, otherAgentIn, type Ran, ranIn, type Worker } from './models.ts';
import type { MovedTests } from './names.ts';
import type { Project } from './project.ts';
import { isTaken, rulingsOf } from './rulings.ts';
import { type Device, screensOf } from './screens.ts';
import { looksSecret } from './secrets.ts';
import { market, specs } from './sections.ts';
import { settle } from './settle.ts';
import { isSignedBy, isWatched, ownKey, personFile, saidIn, say, signedHere } from './signed.ts';
import { isAsIs, smallIn } from './small.ts';
import { type BatchStatus, readState } from './state.ts';
import { digestOf, filesAt } from './tree.ts';
import { decidedWithout, type Without } from './without.ts';
import type { Work } from './work.ts';

export const deliveryFolder = '.dummy-proof/delivery';
/** The record as a page that opens without a network, and as one file to give. */
export const deliveryFiles = { page: 'index.html', pdf: 'delivery-record.pdf' } as const;
/** What it was made with, and the marks of its files. Written last: without it, the record is not whole. */
const recordFile = 'record.yaml';
const madeFile = `${deliveryFolder}/${recordFile}`;
/** Who made it, and what they signed of what it shows: `tools/verify.ts` reads it, without the project. */
const signatures = 'signatures.json';
const signaturesFile = `${deliveryFolder}/${signatures}`;
const history = 'docs/history.md';

type Label = BoxTemplate['label'];

/** What the record says and that no file of the project holds: when it was made, and with what. */
export interface MadeWith {
  at: string;
  /** The version of this product. */
  product: string;
  packs: { name: string; version: string }[];
  /** The person wants what they had said at the kickoff in it. It can be private. */
  brief: boolean;
  /** The public key of the installation that made it. */
  key?: string;
}

export interface Delivery extends MadeWith {
  language: string;
  name: string;
  /** The last one that changed something else than what the engine keeps. */
  commit?: { id: string; at: string; subject: string };
  specs: { text?: string; signed: { at: string; label: Label }[] };
  /** What the person decided once they had read who does it already. Only for what is made for others. */
  look?: { at: string; answer: string; isTaken?: true };
  /**
   * What the project went on with while they had said nothing, and what nobody has signed or answered since: `stage` is the
   * one at work. Absent when there is none.
   */
  without?: { at: string; stage: number; what: WithoutKind; name: string; kept: string }[];
  records: {
    number: string;
    title: string;
    status: string;
    acceptedAt?: string;
    batch?: number;
    replacedBy: string[];
  }[];
  changes: {
    number: string;
    title: string;
    at: string;
    reopened: string[];
    added: string[];
    dropped: string[];
    sections: string[];
  }[];
  /**
   * The code that was there before the project was taken on. No gate has seen it written. `isAsIs`: it was taken as it was, and
   * nobody led it through the first stages.
   */
  before?: Adoption & { untouched?: number; isAsIs?: true };
  batches: DeliveredBatch[];
  /** What the person kept at the mockups, in each theme. */
  visuals: (Picture & { element: string; title: string; theme: Theme })[];
  /** `secret`: it was let go for something in it that looks like a key. */
  waivers: { at: string; place: Place; label?: Label; what: string; reason: string; secret?: true }[];
  /** Whether the gate of the secrets looked at each commit. */
  isGuarded: boolean;
  workarounds: Standing[];
  history?: string;
}

export type WithoutKind = 'answer' | 'kit' | 'mockup' | 'record' | 'repair' | 'screens' | 'stage';

/** An image of the project, and its name in the folder of the record. */
export interface Picture {
  from: string;
  to: string;
}

export interface DeliveredBatch {
  id: string;
  title: string;
  record: string;
  status: BatchStatus;
  /** It describes what was there before, and changed none of it: its tests came after their code. */
  isBefore?: true;
  /** One change that the person asked for. Without a review, nothing says that somebody else read it. */
  isSmall?: true;
  isReviewed?: true;
  finishedAt?: string;
  commit?: string;
  work?: Work;
  /** The agent that made it, when it is not the usual one. */
  agent?: OtherAgent;
  /** What worked on it, as the agent said it: who led it, and who reviewed it. */
  models?: Partial<Record<Worker, Ran[]>>;
  /** Its acceptance tests, then the whole suite, as its gate counted them. */
  acceptance?: Count;
  suite?: Count;
  /** The tests that ran in the batch before and did not in this one, each with its reason. */
  gone?: MovedTests;
  findings: {
    rule: { from: string; words: string };
    /** A file and its line, or a command. What a command printed stays out. */
    seen: string;
    expected: string;
    corrected?: string;
    decided?: string;
    /** Nobody answered, and that is what the agent recommended. */
    isTaken?: true;
  }[];
  screens: (Picture & { name: string; device: Device; theme?: Theme })[];
}

const isUnknown = (error: unknown): undefined => {
  if (!(error instanceof EngineError) || error.code !== 'unknown') throw error;
};

/** The boxes of a gate, as it is or as it was. None when it has no checklist. */
const boxesOf = async (project: Project, place: Place): Promise<BoxSeen[]> =>
  (await gateOf(project, place).catch(isUnknown))?.boxes ?? [];

/** The commit that the record is about. What the engine writes afterwards moves nothing of the product. */
async function commitOf(root: string): Promise<Delivery['commit']> {
  const given = ['log', '-1', '--format=%H%x00%cI%x00%s', ...others];
  const [id = '', at = '', subject = ''] = (await git(root, ...given))?.trim().split('\0') ?? [];
  return id ? { id, at: new Date(at).toISOString(), subject } : undefined;
}

function modelsOf(value: unknown): Pick<DeliveredBatch, 'models'> {
  const said = Object(value) as Record<string, unknown>;
  const ran = (['session', 'quality'] as const).map((who) => [who, ranIn(said[who])] as const);
  const known = ran.filter(([, all]) => all.length > 0);
  return known.length > 0 ? { models: Object.fromEntries(known) } : {};
}

async function batchesOf(project: Project, titles: Map<string, string>): Promise<DeliveredBatch[]> {
  const { root } = project;
  const all: DeliveredBatch[] = [];
  const isAdopted = (await adoptionOf(project)) !== undefined;
  const small = await smallIn(root);
  for (const { id, record, status, isFoundation } of await breakdownOf(project)) {
    const [boxes, plan] = [
      await boxesOf(project, { batch: id }),
      Object(parse((await read(root, fileOf({ batch: id }))) ?? '')) as Record<string, unknown>,
    ];
    const seen = (is: (expects: BoxSeen['expects']) => boolean) =>
      boxes.find((one) => one.status === 'ticked' && is(one.expects))?.last;
    const acceptance = seen((one) => one.type === 'acceptance' && one.holds === 'green')?.count;
    const { count: suite, gone } = seen(({ type }) => type === 'tests') ?? {};
    const commit = seen(({ type }) => type === 'commit')?.commit;
    const { findings } = boxes.length > 0 ? await findingsOf(project, id) : { findings: [] };
    const said = await screensOf(project, id);
    const agent = otherAgentIn(plan.agent);
    all.push({
      id,
      title: small.get(id)?.title ?? titles.get(record) ?? id,
      record,
      status,
      ...(isAdopted && isFoundation ? { isBefore: true as const } : {}),
      ...(small.has(id) ? { isSmall: true as const } : {}),
      ...(small.has(id) && seen(({ type }) => type === 'review') ? { isReviewed: true as const } : {}),
      ...(typeof plan.finished === 'string' ? { finishedAt: plan.finished } : {}),
      ...(commit ? { commit } : {}),
      ...(plan.work === 'sub-agents' || plan.work === 'in-series' ? { work: plan.work } : {}),
      ...(agent ? { agent } : {}),
      ...modelsOf(plan.models),
      ...(acceptance ? { acceptance } : {}),
      ...(suite ? { suite } : {}),
      ...(gone ? { gone } : {}),
      findings: findings.map(({ rule, proof, expected, turns }) => {
        const corrected = turns.findLast(({ by }) => by === 'developer')?.said;
        const decided = turns.findLast(({ by }) => by === 'person');
        return {
          rule,
          seen: 'file' in proof ? `${proof.file}:${proof.line}` : proof.command,
          expected,
          ...(corrected ? { corrected } : {}),
          ...(decided ? { decided: decided.said } : {}),
          ...(decided?.isTaken ? { isTaken: true as const } : {}),
        };
      }),
      screens: (said?.taken?.images ?? []).map(({ path, screen, device, theme }) => ({
        from: path,
        to: `images/screens/${id}/${path.slice(path.lastIndexOf('/') + 1)}`,
        name: said?.screens.find((one) => one.id === screen)?.name ?? screen,
        device,
        ...(theme ? { theme } : {}),
      })),
    });
  }
  return all;
}

type Line = NonNullable<Delivery['without']>[number];

function lineOf(one: Without): Line {
  const { at, stage } = one;
  const line = (what: WithoutKind, name = '', kept = ''): Line => ({ at, stage, what, name, kept });
  if ('answer' in one) return line('answer', one.answer.question.text, one.answer.ruling.answer);
  if ('kit' in one) return line('kit', '', one.kit.files.join(', '));
  if ('mockup' in one) return line('mockup', one.mockup.name, one.mockup.kept.join(', '));
  if ('record' in one) return line('record', `ADR ${one.record.number}`, one.record.title);
  if ('repaired' in one) return line('repair', one.repaired.field, one.repaired.before);
  return 'screens' in one ? line('screens', one.screens.batch) : line('stage');
}

/** All that the record says. The same project gives the same one. */
export async function deliveryOf(project: Project, made: MadeWith): Promise<Delivery> {
  const { root } = project;
  const [{ values }, records, lines, mockups] = await Promise.all([
    identityOf(project),
    // It says what was decided, and not what was left out.
    recordsOf(project).then((all) => all.filter(({ status }) => status !== 'refused')),
    saidIn(root),
    mockupsOf(project),
  ]);
  const { stage } = await readState(project);
  const gates = new Map<number, BoxSeen[]>();
  // Its own gate says nothing of the project, and would change what it is about.
  for (let i = 0; i < Math.min(stage, 5); i++) gates.set(i, await boxesOf(project, { stage: i }));
  const batches = await batchesOf(project, new Map(records.map(({ path, title }) => [path, title])));
  const signed = [...gates.values()].flat().flatMap(({ label, expects, status, last }) => {
    const isOfSpecs = expects.type === 'signature' && (expects.of ?? []).includes(specs);
    return isOfSpecs && status === 'ticked' && last ? [{ at: last.at, label }] : [];
  });
  const acceptedAt = new Map(
    lines.flatMap(({ act, at, records: its }) =>
      act === 'accept' ? Object.keys(Object(its)).map((path): [string, string] => [path, String(at)]) : [],
    ),
  );
  const boxOfGate = async (place: Place, box: string): Promise<BoxSeen | undefined> => {
    const boxes = 'stage' in place ? gates.get(place.stage) : await boxesOf(project, place);
    return boxes?.find(({ id }) => id === box);
  };
  const waivers: Delivery['waivers'] = [];
  const lastOf = new Map(
    lines.flatMap((one) =>
      one.act === 'waive' ? [[JSON.stringify([one.place, one.box, one.file]), one] as const] : [],
    ),
  );
  for (const one of lines) {
    const { at, place, box, file, reason, secret } = one;
    // Let go twice, it is for the last reason.
    if (lastOf.get(JSON.stringify([place, box, file])) !== one) continue;
    const { stage: its, batch } = Object(place) as { stage?: number; batch?: string };
    // To let the record itself go says nothing of the product.
    if (its !== undefined && its > 4) continue;
    const where: Place = batch === undefined ? { stage: Number(its) } : { batch };
    const seen = typeof box === 'string' ? await boxOfGate(where, box).catch(() => undefined) : undefined;
    // Proven since, it is not let go any more.
    if (seen && seen.status !== 'waived') continue;
    const label = seen?.label;
    const about = {
      ...{ at: String(at), place: where, what: String(box ?? file), reason: String(reason) },
      ...(secret === true ? { secret: true as const } : {}),
    };
    waivers.push(label === undefined ? about : { ...about, label });
  }
  const adoption = await adoptionOf(project);
  const untouched = adoption && (await untouchedSince(root, adoption));
  const titleOf = (path: string) => records.find((one) => one.path === path);
  const [text, commit, told] = [await read(root, specs), await commitOf(root), await read(root, history)];
  const look = (await rulingsOf(project)).findLast(({ about }) => about === 'market');
  // Its own stage is signed with it.
  const without = (await decidedWithout(project)).filter((one) => one.stage < 5).map(lineOf);
  const all = imagesOf(mockups);
  const isThere = new Set(
    await filesAt(
      root,
      all.map(({ path }) => path),
    ).catch(() => []),
  );
  return {
    ...made,
    language: languageNamed(values.documentsLanguage)?.language ?? 'en',
    name: String(values.name ?? root.split(/[\\/]/).at(-1)),
    ...(commit ? { commit } : {}),
    specs: { ...(text === undefined ? {} : { text }), signed },
    ...(look
      ? { look: { at: look.at, answer: look.answer, ...(isTaken(look) ? { isTaken: true } : {}) } }
      : {}),
    ...(without.length > 0 ? { without } : {}),
    records: records.map(({ path, number, title, status, batch, replacedBy = [] }) => {
      const at = acceptedAt.get(path);
      return {
        number,
        title,
        status,
        ...(at ? { acceptedAt: at } : {}),
        ...(batch ? { batch: batches.findIndex(({ id }) => id === batch) + 1 } : {}),
        replacedBy: replacedBy.map((one) => titleOf(one)?.number ?? one),
      };
    }),
    changes: (await changedIn(root)).map(
      ({ record, number, at, reopened, added, dropped, specs: sections }) => ({
        number,
        title: titleOf(record)?.title ?? record,
        at,
        reopened,
        added,
        dropped,
        sections,
      }),
    ),
    ...(adoption
      ? {
          before: {
            ...adoption,
            ...(untouched === undefined ? {} : { untouched }),
            ...((await isAsIs(root)) ? { isAsIs: true as const } : {}),
          },
        }
      : {}),
    batches,
    visuals: all
      .filter(({ path }) => isThere.has(path))
      .map(({ proposal, theme, path }) => ({
        element: mockups.elements.find(({ id }) => id === proposal.element)?.name ?? proposal.element,
        title: proposal.title,
        theme,
        from: path,
        to: `images/visuals/${path.slice(path.lastIndexOf('/') + 1)}`,
      })),
    waivers,
    isGuarded: await isGuarded(project),
    workarounds: await standingOf(project),
    ...(made.brief && told !== undefined ? { history: told } : {}),
  };
}

/** The parts of the record, as its tiles name them. */
export type Part = 'specs' | 'decisions' | 'batches' | 'screens' | 'visuals' | 'open' | 'brief';

export interface Leak {
  part: Part;
  about: string;
}

const saidBy = (label?: Label): string[] =>
  typeof label === 'string' ? [label] : Object.values(label ?? {});

/** Where something looks like a key, in what goes out of this computer. It is named, and never shown. */
export function secretIn(delivery: Delivery): Leak | undefined {
  const {
    specs: its,
    records,
    changes,
    batches,
    visuals,
    waivers,
    workarounds,
    history: told,
    commit,
    without = [],
  } = delivery;
  const lines = (part: Part, path: string, text = ''): [Part, string, string][] =>
    text.split('\n').map((line, i) => [part, `${path}:${i + 1}`, line]);
  const texts: [Part, string, string][] = [
    ['specs', 'project.yaml', delivery.name],
    ...its.signed.flatMap(({ label }) =>
      saidBy(label).map((text): [Part, string, string] => ['specs', specs, text]),
    ),
    ...delivery.packs.map(({ name, version }): [Part, string, string] => [
      'batches',
      looksSecret(name) ? '' : name,
      `${name} ${version}`,
    ]),
    ['batches', commit?.id.slice(0, 7) ?? '', commit?.subject ?? ''],
    ...lines('specs', specs, its.text),
    ...lines('specs', market, delivery.look?.answer),
    ...records.map(({ number, title }): [Part, string, string] => ['decisions', `ADR ${number}`, title]),
    ...changes.map(({ number, ...one }): [Part, string, string] => [
      'decisions',
      `ADR ${number}`,
      JSON.stringify(one),
    ]),
    ...batches.flatMap(({ id, title, findings, screens }) => [
      ['batches', id, title] as [Part, string, string],
      ...findings.flatMap((one, i) =>
        Object.values({ ...one, rule: one.rule.words, from: one.rule.from }).map(
          (text): [Part, string, string] => ['batches', `${id}, ${i + 1}`, String(text)],
        ),
      ),
      ...screens.map(({ name }): [Part, string, string] => ['screens', id, name]),
    ]),
    ...visuals.map(({ element, title }): [Part, string, string] => ['visuals', element, title]),
    ...waivers.flatMap(({ what, reason, label }): [Part, string, string][] => [
      ...[reason, ...saidBy(label)].map((text): [Part, string, string] => ['open', what.slice(0, 80), text]),
      ['open', '', what],
    ]),
    ...workarounds.flatMap(({ id, files, ...one }) =>
      [...files, ...Object.values(one)].map((text): [Part, string, string] => [
        'open',
        id,
        typeof text === 'string' ? text : JSON.stringify(text),
      ]),
    ),
    ...without.flatMap(({ name, kept }): [Part, string, string][] =>
      [name, kept].map((text) => ['open', looksSecret(name) ? '' : name, text]),
    ),
    ...lines('brief', history, told),
  ];
  const found = texts.find(([, , text]) => looksSecret(text));
  return found && { part: found[0], about: found[1] };
}

const picturesOf = ({ batches, visuals }: Delivery): Picture[] => [
  ...batches.flatMap(({ screens }) => screens),
  ...visuals,
];

/** A record that is made: what it was made with, the commit it is about, and the marks of its files. */
export interface Made extends MadeWith {
  commit?: string;
  files: Record<string, string>;
}

/** The record as it was made last, or nothing when it is not whole. */
export async function madeOf({ root }: Pick<Project, 'root'>): Promise<Made | undefined> {
  const said = (await readYaml(root, madeFile)) as Partial<Made> | undefined;
  if (!said || typeof said.at !== 'string' || typeof said.product !== 'string') return undefined;
  const { at, product, packs, brief, commit, files, key } = said;
  const isGood =
    Array.isArray(packs) &&
    packs.every((one) => typeof Object(one).name === 'string' && typeof Object(one).version === 'string');
  if (!isGood || typeof files !== 'object' || files === null) return undefined;
  return {
    ...{ at, product, packs, brief: brief === true, files },
    ...(typeof key === 'string' ? { key } : {}),
    ...(commit ? { commit: String(commit) } : {}),
  };
}

/** What the person signs of the record: each of its files, and what they did that it shows. No other word of theirs. */
async function signRecord(root: string, delivery: Delivery, files: Record<string, string>): Promise<void> {
  const acts = (await saidIn(root)).filter(({ act, at, place }) => {
    if (act === 'waive') return delivery.waivers.some((one) => one.at === at);
    const { stage = 0 } = Object(place) as { stage?: number };
    return act === 'accept' || (act === 'sign' && stage < 5);
  });
  const { at, commit } = delivery;
  const all = { ...files, [recordFile]: await digestOf(await inside(root, madeFile)) };
  const about = { at, by: 'the person', act: 'deliver', ...(commit ? { commit: commit.id } : {}) };
  const said = await signedHere(root, { ...about, files: all, acts });
  await write(root, signaturesFile, `${JSON.stringify(said, null, 2)}\n`, longestPage);
  await say(root, personFile, { ...about, print: await digestOf(await inside(root, signaturesFile)) });
}

/** Whether the person signed these files, and the one that lists them. With a key of their own, anybody can sign. */
async function isSignedWhole(root: string, { key, files }: Made): Promise<boolean> {
  try {
    const said = JSON.parse((await read(root, signaturesFile)) ?? '') as { files?: object };
    const all = { ...files, [recordFile]: await digestOf(await inside(root, madeFile)) };
    if (!isSignedBy(said, key) || !isDeepStrictEqual(said.files, all)) return false;
    const print = await digestOf(await inside(root, signaturesFile));
    return !isWatched() || (await saidIn(root)).some((one) => one.act === 'deliver' && one.print === print);
  } catch {
    return false;
  }
}

/** Why the record is not the one of the project as it is now, or the one that it is. */
export type Delivered =
  | { made: Made }
  | { reason: 'no-delivery' | 'delivery-changed' | 'delivery-old' }
  | { reason: 'not-committed'; files: string[] };

/** Makes it again, without writing it: the same project gives the same page, and any other one says that it is old. */
export async function deliveredIn(project: Project): Promise<Delivered> {
  const { root } = project;
  const made = await madeOf(project);
  if (!made) return { reason: 'no-delivery' };
  for (const [name, print] of Object.entries(made.files)) {
    const now = await digestOf(await inside(root, `${deliveryFolder}/${name}`)).catch(() => undefined);
    if (now !== print) return { reason: 'delivery-changed' };
  }
  // Its folder goes out of this computer as it is: what somebody else put there would go with it.
  const all = [...Object.keys(made.files).map((name) => `${deliveryFolder}/${name}`), madeFile];
  if (made.key !== undefined || isWatched()) {
    if (!(await isSignedWhole(root, made))) return { reason: 'delivery-changed' };
    all.push(signaturesFile);
  }
  const there = await filesAt(root, [deliveryFolder]);
  if (there.some((path) => !all.includes(path))) return { reason: 'delivery-changed' };
  const left = (await notCommitted(root)) ?? [];
  if (left.length > 0) return { reason: 'not-committed', files: left.slice(0, 5) };
  const { commit: _, files, ...by } = made;
  const now = await deliveryOf(project, by).catch((error: unknown) => {
    if (!(error instanceof EngineError)) throw error;
  });
  if (!now || digestOfContent(pageOf(now)) !== files[deliveryFiles.page]) return { reason: 'delivery-old' };
  for (const { from, to } of picturesOf(now)) {
    const print = await digestOf(await inside(root, from)).catch(() => undefined);
    if (print !== files[to]) return { reason: 'delivery-old' };
  }
  return { made };
}

/**
 * Makes the record, for the person who asked for it: a page and its images, then the same thing in one file, that `print`
 * makes from the page. Nothing is written when something in it looks like a key: where it is comes back.
 */
export async function makeDelivery(
  project: Project,
  by: Omit<MadeWith, 'at'>,
  print: (page: string) => Promise<Uint8Array>,
): Promise<Leak | undefined> {
  const { root } = project;
  if ((await readState(project)).stage !== 5)
    throw new EngineError('not-at-work', 'The delivery record is made at the stage 5');
  const left = (await notCommitted(root)) ?? [];
  // It is about a commit, and this is in none.
  if (left.length > 0)
    throw new EngineError('not-committed', `Not in any commit: ${left.slice(0, 5).join(', ')}`);
  const key = ownKey();
  const made: MadeWith = { ...by, at: new Date().toISOString(), ...(key ? { key } : {}) };
  const delivery = await deliveryOf(project, made);
  const leak = secretIn(delivery);
  if (leak) return leak;
  // Whoever is given it can look at its mark with any tool: git changes nothing in it that is not there already.
  const page = plain(pageOf(delivery));
  const files: Record<string, string> = { [deliveryFiles.page]: digestOfContent(page) };
  await alone(root, async () => {
    // All of it is of the engine. Without its last file, it is not whole.
    await remove(root, deliveryFolder);
    for (const { from, to } of picturesOf(delivery)) {
      const image = await whenFree(async () => readFile(await inside(root, from)));
      await writeImage(root, `${deliveryFolder}/${to}`, image);
      files[to] = digestOfContent(image);
    }
    await write(root, `${deliveryFolder}/${deliveryFiles.page}`, page, longestPage);
  });
  const pdf = await print(await inside(root, `${deliveryFolder}/${deliveryFiles.page}`));
  await alone(root, async () => {
    await writeImage(root, `${deliveryFolder}/${deliveryFiles.pdf}`, pdf);
    files[deliveryFiles.pdf] = digestOfContent(pdf);
    const about = { ...made, ...(delivery.commit ? { commit: delivery.commit.id } : {}), files };
    await write(root, madeFile, stringify(about, format));
  });
  if (key) await signRecord(root, delivery, files);
  await alone(root, async () => {
    await log(project, 'delivered', { brief: made.brief });
  });
  await settle(project, { stage: 5 });
  return undefined;
}
const longestPage = 32 * 1024 * 1024;
