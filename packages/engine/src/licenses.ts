import { readLines } from './files.ts';
import { git } from './tree.ts';

/** What the person chooses from: a license by its name, no license at all, or a text of their own. */
export const licenses = [
  'MIT',
  'Apache-2.0',
  'GPL-3.0',
  'AGPL-3.0',
  'MPL-2.0',
  'all-rights-reserved',
  'own',
] as const;
export type License = (typeof licenses)[number];

/** The ones whose text names who holds the rights. The others are the same for everybody. */
export const namesHolder = (license: License): boolean =>
  license === 'MIT' || license === 'all-rights-reserved';

/** Whether a file is the license of the folder it is in, by its name. */
export const isLicense = (name: string): boolean => /^(licen[cs]e|copying)([-_.][^/]*)?$/i.test(name);

/** The text of a license with the names it leaves blank. Nothing else of it changes. */
export function sign(text: string, { holder, year }: { holder: string; year: number }): string {
  return text.replaceAll('<year>', () => String(year)).replaceAll('<copyright holders>', () => holder);
}

/** Whether a text is this one with its blanks filled, whoever it names. */
export function isSigned(text: string, blank: string): boolean {
  const [before = '', after] = blank.split('<year> <copyright holders>');
  if (after === undefined || text.length <= before.length + after.length) return false;
  const name = text.slice(before.length, text.length - after.length);
  return text.startsWith(before) && text.endsWith(after) && /^\d{4} [^<>\n]+$/.test(name);
}

/** Which license a text is, by its own words. */
export function licenseNamed(text: string): License {
  const start = text.slice(0, 2_000).replace(/\s+/g, ' ');
  if (/GNU AFFERO GENERAL PUBLIC LICENSE Version 3/i.test(start)) return 'AGPL-3.0';
  if (/GNU GENERAL PUBLIC LICENSE Version 3/i.test(start)) return 'GPL-3.0';
  if (/Apache License,? Version 2\.0/i.test(start)) return 'Apache-2.0';
  if (/Mozilla Public License,? Version 2\.0/i.test(start)) return 'MPL-2.0';
  return /Permission is hereby granted, free of charge, to any person obtaining a copy/i.test(start) &&
    /to use, copy, modify, merge, publish, distribute, sublicense/i.test(start)
    ? 'MIT'
    : 'own';
}

const names = (list: string | undefined): string[] | undefined => list?.split('\0').filter(Boolean);

/**
 * The license in the first commit of a project, or why there is none. A project that had commits before it came here
 * is not asked to change them: git only has to follow a license.
 */
export async function licenseIn(
  root: string,
): Promise<
  { file: string } | { reason: 'no-repository' | 'no-commit' | 'no-license' | 'no-license-at-first' }
> {
  if ((await git(root, 'rev-parse', '--git-dir')) === undefined) return { reason: 'no-repository' };
  const roots = (await git(root, 'rev-list', '--max-parents=0', 'HEAD'))?.trim().split('\n');
  if (!roots) return { reason: 'no-commit' };
  const [created] = await readLines(root, '.dummy-proof/journal.jsonl');
  const hadCommits = created?.event === 'created' && created.commits === true;
  // From the folder of the project: it can be a part of a larger repository, whose license is at the top.
  const lists = hadCommits
    ? [
        ['ls-tree', '-z', '--name-only', 'HEAD'],
        ['ls-tree', '-z', '--name-only', '--full-tree', 'HEAD'],
      ]
    : [['ls-tree', '-z', '--name-only', roots.at(-1) ?? '']];
  for (const list of lists) {
    const file = names(await git(root, ...list))?.find(isLicense);
    if (file) return { file };
  }
  return { reason: hadCommits ? 'no-license' : 'no-license-at-first' };
}

/** Whether the next commit would be the first one, and would have no license. */
export async function lacksLicense(root: string): Promise<boolean> {
  if ((await git(root, 'rev-parse', '--git-dir')) === undefined) return false;
  if ((await git(root, 'rev-parse', '-q', '--verify', 'HEAD')) !== undefined) return false;
  return !names(await git(root, 'ls-files', '-z', '--cached'))?.some(isLicense);
}
