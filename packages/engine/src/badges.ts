// The badges of the README: the packs say which ones there are, and the person reads the change before it is written.
import { createHash } from 'node:crypto';
import { saysVersion, versionOf } from './commits.ts';
import { languageNamed } from './conversation.ts';
import { EngineError, unlessOutside } from './errors.ts';
import { alone, read, readAsIs, write } from './files.ts';
import { log } from './gate.ts';
import { git } from './git.ts';
import { identityOf } from './identity.ts';
import { licenseIn } from './licenses.ts';
import { type Pack, type PackSources, packsOf } from './packs.ts';
import { groupsIn } from './patterns.ts';
import type { Project } from './project.ts';
import { readState } from './state.ts';
import { takeFiles } from './strays.ts';

const readme = 'README.md';
const changelog = 'CHANGELOG.md';
const longest = 256 * 1024;

export interface Badge {
  /** Its lines in the README, in each language of its pack. With a blank that nothing fills, it is not proposed. */
  text: Record<string, string>;
  /** What tells one that is there already, by its address. */
  is: string;
  /** Two patterns whose groups fill its blanks: on the address of the repository, and on the files that git follows. */
  remote?: string;
  file?: string;
}
export type Badges = Record<string, Badge>;

/** What the README would become. */
export interface BadgesSeen {
  path: string;
  before: string;
  after: string;
  /** The mark of both: what is written is what they read. */
  print: string;
}

/** What the packs bring, the first ones first: a pack can add one, and not change the one of another. */
export function badgesIn(packs: Pick<Pack, 'badges'>[]): Badges {
  const all: Badges = {};
  for (const { badges } of packs)
    for (const [name, badge] of Object.entries(badges)) if (!Object.hasOwn(all, name)) all[name] = badge;
  return all;
}

/** An image, with where it leads when it is a link. */
const image = /\[!\[[^\]\n]*\]\([^)\n]*\)\]\([^)\n]*\)|!\[[^\]\n]*\]\([^)\n]*\)|<img\b[^>]*>/gi;
const isElsewhere = /(\]\(|src=["']?)https?:/i;

/** The last version that a changelog has a title for. */
const versionIn = (text: string): string | undefined =>
  /^#{1,3}[ \t]+[^\n\d]*?v?(\d+\.\d+(?:\.\d+)*(?:-[\w.]+)?)/im.exec(text)?.[1];

/** What fills the blanks of a badge, as far as the project says it. */
async function knownOf({ root }: Project): Promise<Record<string, string>> {
  const { license } = (await identityOf({ root })).values;
  const file = await licenseIn(root);
  // It can be the one of a larger repository, that is not beside this README.
  const isBeside =
    'file' in file && (await read(root, file.file, longest).catch(unlessOutside)) !== undefined;
  const version = versionIn((await read(root, changelog, longest).catch(unlessOutside)) ?? '');
  return {
    ...(version ? { version } : {}),
    // A text of their own has no name that others know.
    ...(typeof license === 'string' && !['own', 'all-rights-reserved'].includes(license) ? { license } : {}),
    ...(isBeside ? { licenseFile: file.file } : {}),
  };
}

/** The text of a badge with its blanks filled, or nothing when one of them stays. In an address, a value is written as one. */
function filled(text: string, values: Record<string, string>): string | undefined {
  let isWhole = true;
  const its = text.replace(/\{(\w+)\}/g, (_, name: string, at: number) => {
    const value = Object.hasOwn(values, name) ? values[name] : undefined;
    if (value === undefined) isWhole = false;
    const isAddress = text.lastIndexOf('](', at) > text.lastIndexOf(')', at);
    return isAddress ? encodeURIComponent(value ?? '') : (value ?? '');
  });
  return isWhole ? its : undefined;
}

/** What is said of the project itself. Under another title, or in an example, it is about something else. */
const topOf = (text: string): string => text.slice(0, /^(##|```|~~~)/m.exec(text)?.index ?? text.length);

/** Puts badges after the ones that are there, or under the title. */
function withBadges(text: string, added: string[]): string {
  const line = added.join(' ');
  const end = text.includes('\r\n') ? '\r\n' : '\n';
  const top = topOf(text);
  const ours = [...top.matchAll(/^.+$/gm)].find(([one]) => {
    const images = one.match(image) ?? [];
    return images.length > 0 && images.every((it) => isElsewhere.test(it)) && !one.replace(image, '').trim();
  });
  const title = /^#[ \t].*$/m.exec(top);
  const after = ours ?? title;
  if (!after) return `${line}${end}${end}${text}`;
  const at = after.index + after[0].trimEnd().length;
  return `${text.slice(0, at)}${ours ? ' ' : `${end}${end}`}${line}${text.slice(at)}`;
}

/** What a README becomes with these badges. One that is there stays as it is, unless it says the number of another version. */
function proposed(text: string, badges: { is: string; text: string }[], version?: string): string {
  let now = text;
  const added: string[] = [];
  for (const badge of badges) {
    const there = [...topOf(now).matchAll(image)].find(([one]) => groupsIn(badge.is, one));
    if (!there) {
      added.push(badge.text);
      continue;
    }
    const [one] = there;
    const isOld =
      version && saysVersion(badge.text, version) && /\d\.\d/.test(one) && !saysVersion(one, version);
    // Inside HTML, Markdown is read as words: the ones who wrote it change it.
    if (isOld && !one.startsWith('<'))
      now = `${now.slice(0, there.index)}${badge.text}${now.slice(there.index + one.length)}`;
  }
  return added.length > 0 ? withBadges(now, added) : now;
}

/**
 * The README with its badges, at the last stage, or nothing when it has them. Once the version is tagged, nothing changes
 * any more.
 */
export async function badgesOf(project: Project, sources: PackSources): Promise<BadgesSeen | undefined> {
  const { root } = project;
  if ((await readState(project)).stage !== 7 || (await versionOf(root))) return undefined;
  const before = await readAsIs(root, readme, longest).catch(unlessOutside);
  if (before === undefined) return undefined;
  const [known, { packs }, { values }] = [
    await knownOf(project),
    await packsOf(project, sources),
    await identityOf(project),
  ];
  const remote = (await git(root, 'config', '--get', 'remote.origin.url'))?.trim() ?? '';
  const files = (await git(root, 'ls-files', '-z'))?.split('\0').filter(Boolean) ?? [];
  const language = languageNamed(values.documentsLanguage)?.language ?? 'en';
  const badges = Object.values(badgesIn(packs)).flatMap((badge) => {
    const [address, file] = [
      badge.remote === undefined ? {} : groupsIn(badge.remote, remote),
      badge.file === undefined ? {} : groupsIn(badge.file, files.join('\n')),
    ];
    if (!address || !file) return [];
    const text = filled(badge.text[language] ?? badge.text.en ?? '', { ...known, ...address, ...file });
    return text ? [{ is: badge.is, text }] : [];
  });
  const after = proposed(before, badges, known.version);
  if (after === before) return undefined;
  const print = createHash('sha256')
    .update(JSON.stringify([before, after]))
    .digest('hex');
  return { path: readme, before, after, print };
}

/** Writes the badges that the person read, and nothing else. */
export async function writeBadges(project: Project, sources: PackSources, print: string): Promise<void> {
  const { root } = project;
  await alone(root, async () => {
    const seen = await badgesOf(project, sources);
    if (seen?.print !== print) throw new EngineError('changed', 'The README has changed since it was read');
    await write(root, readme, seen.after, longest);
    await takeFiles(project, [readme]);
    await log(project, 'badges');
  });
}
