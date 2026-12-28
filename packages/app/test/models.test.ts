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
import { checkModels, isOther, Models } from '../electron/models.ts';

let [folder, file] = ['', ''];
beforeEach(() => {
  folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'models-')));
  file = join(folder, 'models.json');
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }));
});
const nothing = { session: {}, stages: {}, roles: {} };
const opus: ModelsChosen = {
  session: { model: 'opus', effort: 'high' },
  stages: { 1: { model: 'fable' } },
  roles: {},
};
const haiku: ModelsChosen = {
  session: {},
  stages: {},
  roles: { tester: { model: 'haiku', effort: 'low' } },
};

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
  expect(checkModels(opus, 'claude-code')).toEqual(opus);
  expect(checkModels(nothing, 'claude-code')).toEqual(nothing);
  // The roles are told as they are to the agent of the project, that knows no name of another one.
  const theirs = { ...nothing, roles: { quality: { model: 'gpt-6.2-sol', effort: 'ultra' } } };
  expect(checkModels(theirs, 'codex')).toEqual(theirs);
  expect(() => checkModels(theirs, 'claude-code')).toThrow('Not models');
  expect(() => checkModels(opus, 'codex')).toThrow('Not models');
  expect(() => checkModels({ ...nothing, stages: { 1: { effort: 'ultra' } } }, 'claude-code')).toThrow();
  for (const wrong of [
    undefined,
    'opus',
    {},
    { session: {} },
    { session: {}, roles: {} },
    { ...opus, more: 1 },
    { ...nothing, session: { model: 'claude-opus-5-6' } },
    { ...nothing, session: { model: '--settings' } },
    { ...nothing, session: { effort: 'max; reboot' } },
    { ...nothing, session: { model: ['opus'] } },
    { ...nothing, stages: { 1: { model: '--settings' } } },
    { ...nothing, stages: { 8: { model: 'opus' } } },
    { ...nothing, stages: { 1: {} } },
    { ...nothing, roles: { stranger: { model: 'opus' } } },
    { ...nothing, roles: { tester: {} } },
  ])
    expect(() => checkModels(wrong, 'claude-code'), JSON.stringify(wrong)).toThrow('Not models');
});

it('ask for another start only when the agent would have something else', () => {
  const running = { model: 'opus', effort: 'high' } as const;
  for (const [asked, given, said, is] of [
    [{}, running, {}, false],
    [{ model: 'opus' }, running, {}, false],
    [{ model: 'fable' }, running, {}, true],
    [{ model: 'opus', effort: 'max' }, running, {}, true],
    [{ model: 'fable', effort: 'high' }, {}, {}, true],
    // It has them already, by the settings of the person.
    [{ model: 'fable', effort: 'high' }, {}, { model: 'Fable 5.2', effort: 'high' }, false],
    [{ model: 'fable', effort: 'low' }, {}, { model: 'Fable 5.2', effort: 'high' }, true],
    // Their account does not have the one that was asked for: to ask again changes nothing.
    [{ model: 'fable' }, { model: 'fable' }, { model: 'Opus 5.6' }, false],
    // None runs.
    [{ model: 'fable' }, undefined, {}, false],
  ] as const)
    expect(isOther(asked, given, said), JSON.stringify([asked, given, said])).toBe(is);
});
