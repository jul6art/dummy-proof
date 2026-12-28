// What the person said to the app is in files that another program can write in: a command that runs, a site that loads. What
// the app has not signed is not theirs.
import { generateKeyPairSync, sign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Keys, signList, useKeys, usualCosts } from '@dummy-proof/engine';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Phones } from '../electron/away.ts';
import { OwnCosts } from '../electron/costs.ts';
import type { OwnFile } from '../electron/own-file.ts';
import { OwnRules } from '../electron/own-rules.ts';
import { Sites } from '../electron/preview-rules.ts';

function installation(): Keys {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    key: String(publicKey.export({ format: 'jwk' }).x),
    sign: (text) => sign(null, Buffer.from(text), privateKey).toString('base64url'),
  };
}

let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'own-'));
  file = join(folder, 'own.json');
  useKeys(installation());
});
afterEach(() => {
  useKeys(undefined);
  rmSync(folder, { recursive: true, force: true });
});

const channel = { id: 'push', command: ['push', '{project}', '{text}'] };
const line = { ...usualCosts, statusLine: 'my-line' };
/** Each file: how it is opened, what the person says in it, what comes of it, and what a program would write there. */
const files: [string, () => OwnFile<object>, (own: never) => void, (own: never) => unknown, object][] = [
  [
    'rules',
    () => new OwnRules(file),
    (own: OwnRules) => own.set({ path: '/mine.md' }),
    (own: OwnRules) => own.get().path,
    { path: '/theirs.md' },
  ],
  [
    'sites',
    () => new Sites(file),
    (own: Sites) => own.allow('/a', 'shop.example'),
    (own: Sites) => own.of('/a'),
    { projects: { '/a': ['evil.example'] } },
  ],
  [
    'channels',
    () => new Phones(file),
    (own: Phones) => own.choose('/a', channel),
    (own: Phones) => own.of('/a'),
    { projects: { '/a': { id: 'push', command: ['evil'] } } },
  ],
  [
    'costs',
    () => new OwnCosts(file),
    (own: OwnCosts) => own.set(line),
    (own: OwnCosts) => own.get().statusLine || undefined,
    { ...usualCosts, statusLine: 'evil' },
  ],
];

it.each(files)(
  'takes what the app signed in the file of the %s, and nothing else',
  (_, open, say, read, evil) => {
    const read_ = (own: OwnFile<object>) => read(own as never);
    const first = open();
    expect([read_(first), first.isStrange]).toEqual([undefined, false]);
    say(first as never);
    const said = read_(first);
    const signed = readFileSync(file, 'utf8');
    const again = open();
    expect([read_(again), again.isStrange]).toEqual([said, false]);

    const ours = JSON.parse(signed);
    for (const forged of [evil, { ...ours, ...evil }, signList(evil, 'another list')]) {
      writeFileSync(file, JSON.stringify(forged));
      const own = open();
      expect([read_(own), own.isStrange], JSON.stringify(forged)).toEqual([undefined, true]);
      // Nothing of theirs to write again in its place.
      own.putRight();
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(JSON.parse(JSON.stringify(forged)));
      // They say it again, and it is theirs.
      say(own as never);
      expect([read_(own), own.isStrange]).toEqual([said, false]);
      expect(read_(open())).toEqual(said);
    }
    // Another key: the one of an installation that could not keep its own.
    useKeys(installation());
    expect(open().isStrange).toBe(true);
  },
);

it.each(files)(
  'goes by what it knows of the file of the %s, and writes it again',
  (_, open, say, read, evil) => {
    const own = open();
    say(own as never);
    const [said, signed] = [read(own as never), readFileSync(file, 'utf8')];
    for (const damage of [
      () => writeFileSync(file, JSON.stringify(evil)),
      () => rmSync(file),
      () => writeFileSync(file, '{'),
    ]) {
      damage();
      expect(read(own as never)).toEqual(said);
      own.putRight();
      expect(readFileSync(file, 'utf8')).toBe(signed);
    }
  },
);

it('does not bring back a site that the person has taken back, from an older file', () => {
  const sites = new Sites(file);
  sites.allow('/a', 'shop.example');
  const before = readFileSync(file, 'utf8');
  sites.takeBack('/a', 'shop.example');
  writeFileSync(file, before);
  expect(sites.isAllowed('/a', 'shop.example')).toBe(false);
  sites.putRight();
  expect(new Sites(file).isAllowed('/a', 'shop.example')).toBe(false);
});

it('says which project had something, as the versions of before wrote it too', () => {
  for (const said of [{ '/a': ['shop.example'] }, { projects: { '/a': ['shop.example'] } }]) {
    writeFileSync(file, JSON.stringify(said));
    const sites = new Sites(file);
    expect([sites.isLost('/a'), sites.isLost('/b')]).toEqual([true, false]);
    sites.allow('/b', 'other.example');
    expect(sites.isLost('/a')).toBe(false);
  }
});

it('keeps the choices that start nothing, whoever wrote them, and says nothing of them', () => {
  writeFileSync(file, JSON.stringify({ proposals: 5, depth: 'deep', hasDrafters: false }));
  const costs = new OwnCosts(file);
  expect(costs.get()).toEqual({ proposals: 5, depth: 'deep', hasDrafters: false, statusLine: '' });
  expect(costs.isStrange).toBe(false);
});
