import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ModelsChosen } from '@dummy-proof/engine';
import { beforeEach, expect, it, onTestFinished } from 'vitest';
import { checkModels, Models } from '../electron/models.ts';

let [folder, file] = ['', ''];
beforeEach(() => {
  folder = realpathSync(mkdtempSync(join(tmpdir(), 'models-')));
  file = join(folder, 'models.json');
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
});
const nothing = { session: {}, roles: {} };
const opus: ModelsChosen = { session: { model: 'opus', effort: 'high' }, roles: {} };
const haiku: ModelsChosen = { session: {}, roles: { tester: { model: 'haiku', effort: 'low' } } };

it('are kept for each project, and found again when the app starts again', () => {
  const [one, two] = ['one', 'two'].map((name) => join(folder, name)) as [string, string];
  for (const path of [one, two]) mkdirSync(path);
  const models = new Models(file);
  expect(models.of(one)).toEqual(nothing);
  models.save(one, opus);
  models.save(two, haiku);
  for (const each of [models, new Models(file)]) {
    expect(each.of(one)).toEqual(opus);
    expect(each.of(two)).toEqual(haiku);
  }
  // The plugin finds them by the folder that this one leads to.
  const link = join(folder, 'link');
  symlinkSync(one, link, 'junction');
  expect(models.of(link)).toEqual(opus);
  models.save(link, haiku);
  expect(Object.keys(JSON.parse(readFileSync(file, 'utf8')))).toEqual([one, two]);
  models.forget(one);
  expect(models.of(one)).toEqual(nothing);
  expect(new Models(file).of(two)).toEqual(haiku);
});

it('are the ones of the person, whatever was written in their file since', () => {
  const models = new Models(file);
  models.save(folder, opus);
  writeFileSync(file, JSON.stringify({ [folder]: haiku }));
  expect(models.of(folder)).toEqual(opus);
  models.write();
  expect(new Models(file).of(folder)).toEqual(opus);
  writeFileSync(file, '{ "');
  expect(new Models(file).of(folder)).toEqual(nothing);
});

it('are refused when they are not some of the choices: a part of them is on the command line of the agent', () => {
  expect(checkModels(opus)).toEqual(opus);
  expect(checkModels(nothing)).toEqual(nothing);
  for (const wrong of [
    undefined,
    'opus',
    {},
    { session: {} },
    { ...opus, more: 1 },
    { session: { model: 'claude-opus-5-6' }, roles: {} },
    { session: { model: '--settings' }, roles: {} },
    { session: { effort: 'max; reboot' }, roles: {} },
    { session: { model: ['opus'] }, roles: {} },
    { session: {}, roles: { stranger: { model: 'opus' } } },
    { session: {}, roles: { tester: {} } },
  ])
    expect(() => checkModels(wrong), JSON.stringify(wrong)).toThrow('Not models');
});
