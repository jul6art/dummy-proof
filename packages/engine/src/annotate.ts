// The person says what is wrong on images of the product. The engine writes the report, and nobody else does.

import { randomBytes } from 'node:crypto';
import { isLeft } from './breakdown.ts';
import { languageNamed } from './conversation.ts';
import { type Point, type Report, reportFolder, reportsOf } from './corrections.ts';
import { EngineError } from './errors.ts';
import { alone, read, wholly, write, writeImage } from './files.ts';
import { log } from './gate.ts';
import { identityOf } from './identity.ts';
import { slugOf } from './mockups.ts';
import type { Project } from './project.ts';
import { isText } from './questions.ts';
import type { Device } from './screens.ts';
import { looksSecret } from './secrets.ts';
import { personFile, say } from './signed.ts';
import { readState, writeState } from './state.ts';
import { takeFiles } from './strays.ts';

/** A page of the product, as the app took it: the size is the one of the page, whatever the one of the image. */
export interface Pictured {
  name: string;
  address: string;
  shots: { device: Device; width: number; height: number; image: Uint8Array }[];
}

/** What the person pinned: on which picture, at which width, how far from its left and its top, from 0 to 1. */
export interface Pin {
  picture: number;
  device: Device;
  x: number;
  y: number;
  text: string;
}

const mostPins = 100;
const words = {
  en: {
    title: 'Corrections',
    lead: (count: number, batch: string) =>
      `The person looked at the product and pinned what is wrong: ${count} in all. The batch \`${batch}\` corrects them. ` +
      'Each one has an acceptance test that names it, and the person sees its screen again.',
    heads: ['Point', 'Screen', 'Width', 'Place', 'What is wrong', 'Image'],
    devices: { desktop: 'desktop', phone: 'phone' },
    of: 'of',
    out: (ids: string, day: string) =>
      `Taken out by the person on ${day}: ${ids}. No test and no screen is asked for that any more.`,
  },
  fr: {
    title: 'Corrections',
    lead: (count: number, batch: string) =>
      `La personne a regardé le produit et a épinglé ce qui ne va pas : ${count} en tout. Le lot \`${batch}\` les corrige. ` +
      "Chaque point a un test d'acceptation qui le nomme, et la personne revoit son écran.",
    heads: ['Point', 'Écran', 'Largeur', 'Endroit', 'Ce qui ne va pas', 'Image'],
    devices: { desktop: 'ordinateur', phone: 'téléphone' },
    of: 'sur',
    out: (ids: string, day: string) =>
      `Retiré par la personne le ${day} : ${ids}. Il n'y faut plus ni test ni capture.`,
  },
};

/** On one line of a table: nothing in it ends the cell, or is read as something else than words. */
const cell = (text: string): string =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\|`<[\]*_]/g, '\\$&');

const today = (): string => {
  const now = new Date();
  const two = (one: number) => String(one).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
};

function checkPins(pictures: Pictured[], pins: Pin[]): void {
  if (!Array.isArray(pins) || pins.length === 0 || pins.length > mostPins)
    throw new EngineError('damaged', `A report has from one to ${mostPins} pins`);
  const isPart = (value: unknown) => typeof value === 'number' && value >= 0 && value <= 1;
  for (const { picture, device, x, y, text } of pins) {
    if (!pictures[picture]?.shots.some((one) => one.device === device) || !isPart(x) || !isPart(y))
      throw new EngineError('damaged', 'A pin is on one of the images');
    if (!isText(text)) throw new EngineError('damaged', 'A pin says what is wrong');
    // It is written in a document, and it is committed.
    if (looksSecret(text)) throw new EngineError('secret', 'What a pin says holds what looks like a key');
  }
}

/**
 * The address as the report has it: what comes after the path can hold a key, like the link that signs somebody in. The
 * person did not write it, and does not see that it is there.
 */
function withoutKeys(address: string): string {
  const { origin, pathname, search, hash } = new URL(address);
  const shorter = [
    `${origin}${pathname}${search}${hash}`,
    `${origin}${pathname}${search}`,
    `${origin}${pathname}`,
  ];
  return shorter.find((one) => !looksSecret(one)) ?? `${origin}/`;
}

/** A name for each picture, and never the same: the batch gives them to its screens. */
function namesOf(pictures: Pictured[]): string[] {
  const names: string[] = [];
  for (const { name, address } of pictures) {
    const plain = name.replace(/\s+/g, ' ').trim().slice(0, 60).trim();
    const base = slugOf(plain) && !looksSecret(plain) ? plain : new URL(address).pathname.slice(0, 60);
    let one = slugOf(base) ? base : 'Page';
    for (let i = 2; names.some((other) => slugOf(other) === slugOf(one)); i++) one = `${base} ${i}`;
    names.push(one);
  }
  return names;
}

/** Writes the report of what the person pinned, with the images that have a pin. The batch that corrects it has its date. */
export async function writeCorrections(project: Project, taken: Pictured[], pins: Pin[]): Promise<Report> {
  checkPins(taken, pins);
  const pictures = taken.map((one) => ({ ...one, address: withoutKeys(one.address) }));
  const { root } = project;
  return alone(root, async () => {
    const { blocked, ...state } = await readState(project);
    if (state.stage < 4)
      throw new EngineError('too-soon', 'There is no product to correct before the development');
    const written = (await reportsOf(project)).map(({ path }) => path);
    const day = today();
    let name = day;
    for (let i = 2; written.includes(`${reportFolder}/${name}.md`) || (await isThere(root, name)); i++)
      name = `${day}-${i}`;
    const [path, batch] = [`${reportFolder}/${name}.md`, `corrections-${name}`];

    const names = namesOf(pictures);
    const images = new Map<string, Uint8Array>();
    const points = pins.map(({ picture, device, x, y, text }, i): Point => {
      const { address, shots } = pictures[picture] as Pictured;
      const { width, height, image } = shots.find(
        (one) => one.device === device,
      ) as Pictured['shots'][number];
      const screen = names[picture] as string;
      const file = `${reportFolder}/${name}/${slugOf(screen)}-${device}.png`;
      images.set(file, image);
      const at = { x: Math.round(x * width), y: Math.round(y * height) };
      return {
        id: `P-${i + 1}`,
        screen,
        address,
        device,
        at,
        size: { width, height },
        text: text.trim(),
        image: file,
      };
    });
    const its = await wordsOf(project);
    const rows = points.map(({ id, screen, address, device, at, size, text, image }) => [
      id,
      `${cell(screen)}, ${cell(address)}`,
      `${its.devices[device]}, ${size.width} px`,
      `${at.x} × ${at.y} ${its.of} ${size.width} × ${size.height}`,
      cell(text),
      `![${id}](${image.slice(reportFolder.length + 1)})`,
    ]);
    const table = [its.heads, its.heads.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |\n`);
    for (const [file, image] of images) await writeImage(root, file, image);
    await write(
      root,
      path,
      `# ${its.title} — ${name}\n\n${its.lead(points.length, batch)}\n\n${table.join('')}`,
    );
    const at = new Date().toISOString();
    await say(root, personFile, {
      at,
      by: 'the person',
      act: 'correct',
      request: requestAt(at),
      path,
      batch,
      points,
    });
    // The person made these: whatever the stage allows, they are known as they are.
    await takeFiles(project, [path, ...images.keys()]);
    if (blocked) await writeState(root, state);
    await log(project, 'corrections', { report: path, points: points.length });
    return { path, batch, at, points: points.map((one) => ({ ...one, isOut: false })) };
  });
}

/** In the language of the documents, when it is one of these. */
async function wordsOf(project: Project): Promise<(typeof words)['en']> {
  const { documentsLanguage } = (await identityOf(project)).values;
  return words[languageNamed(documentsLanguage)?.language === 'fr' ? 'fr' : 'en'];
}

const requestAt = (at: string): string =>
  `s-${at.replace(/\D/g, '').slice(0, 14)}-${randomBytes(3).toString('hex')}`;

/**
 * Takes points out of a report that was sent: they stay in it, that says so, and their batch does not correct them. With no
 * point left, there is no batch: one that is there already is dropped. One that is done has corrected them.
 */
export async function takeOut(project: Project, batch: string, ids: string[]): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const { blocked: _, ...state } = await readState(project);
    const report = (await reportsOf(project)).find((one) => one.batch === batch);
    if (!report || !Array.isArray(ids) || !ids.every((id) => report.points.some((one) => one.id === id)))
      throw new EngineError('unknown', `The person pinned no such points: ${batch}, ${String(ids)}`);
    const its = state.batches.find(({ id }) => id === batch);
    if (its && !isLeft(its.status))
      throw new EngineError('changed', `The batch ${batch} is over: nothing goes out of it`);
    const left = report.points.filter(({ isOut }) => !isOut).map(({ id }) => id);
    const out = left.filter((id) => ids.includes(id));
    if (out.length === 0) throw new EngineError('changed', 'These points are out already');
    const { path } = report;
    const said = await read(root, path);
    const at = new Date().toISOString();
    const isDropped = its !== undefined && out.length === left.length;
    await wholly(root, async () => {
      await say(root, personFile, {
        at,
        by: 'the person',
        act: 'take-out',
        request: requestAt(at),
        path,
        batch,
        points: out,
        ...(isDropped ? { isDropped } : {}),
      });
      if (said !== undefined) {
        await write(
          root,
          path,
          `${said.trimEnd()}\n\n${(await wordsOf(project)).out(out.join(', '), today())}\n`,
        );
        await takeFiles(project, [path]);
      }
      const { next = [], ...rest } = state;
      const after = next.filter((id) => !isDropped || id !== batch);
      const batches = isDropped
        ? state.batches.map((one) => (one.id === batch ? { ...one, status: 'dropped' as const } : one))
        : state.batches;
      await writeState(root, { ...rest, batches, ...(after.length > 0 ? { next: after } : {}) });
    });
    await log(project, 'taken-out', { report: path, points: out });
    if (isDropped) await log(project, 'batch', { batch, status: 'dropped' });
  });
}

const isThere = async (root: string, name: string): Promise<boolean> =>
  (await read(root, `${reportFolder}/${name}.md`)) !== undefined;
