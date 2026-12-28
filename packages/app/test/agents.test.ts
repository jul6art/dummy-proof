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
import { signList, useKeys } from '@dummy-proof/engine';
import { beforeEach, expect, it, onTestFinished } from 'vitest';
import { Agents, adapters, checkAgent, offered } from '../electron/agents.ts';
import { installation } from './installation.ts';

const both = () => offered('codex');
let [folder, file] = ['', ''];
beforeEach(() => {
  folder = realpathSync.native(mkdtempSync(join(tmpdir(), 'agents-')));
  file = join(folder, 'agents.json');
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }));
});

it('are chosen once for each project, and found again when the app starts again', () => {
  const [one, two] = ['one', 'two'].map((name) => join(folder, name)) as [string, string];
  for (const path of [one, two]) mkdirSync(path);
  const agents = new Agents(file, both);
  expect(agents.of(one)).toBe('claude-code');
  agents.choose(one, 'codex');
  agents.choose(two, 'claude-code');
  // Not in the middle of what it does.
  agents.choose(one, 'claude-code');
  agents.choose(two, 'codex');
  const link = join(folder, 'link');
  symlinkSync(one, link, 'junction');
  for (const each of [agents, new Agents(file, both)]) {
    expect([one, two, link].map((path) => each.of(path))).toEqual(['codex', 'claude-code', 'codex']);
  }
  agents.forget(one);
  for (const each of [agents, new Agents(file)]) expect(each.of(one)).toBe('claude-code');
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({
    projects: { [two]: 'claude-code' },
    approved: {},
  });
});

it('are the ones that the app has, and are approved by the person alone, whatever another program writes', () => {
  const plugin = { plugin: '/app/plugin' };
  const [ours, other] = [installation(), installation()];
  useKeys(ours);
  onTestFinished(() => useKeys(undefined));
  const agents = new Agents(file, both);
  agents.choose(folder, 'codex');
  agents.approve('codex', plugin);
  const written = readFileSync(file, 'utf8');
  // The one that an installed app does not have is not started, for a word that somebody wrote there.
  expect(new Agents(file).of(folder)).toBe('claude-code');
  expect(new Agents(file, both).isToApprove('codex', plugin)).toBe(false);
  const { signature: _, ...unsigned } = JSON.parse(written);
  useKeys(other);
  const byAnother = signList(unsigned, 'agents');
  useKeys(ours);
  for (const said of [unsigned, byAnother, { ...JSON.parse(written), projects: {} }]) {
    writeFileSync(file, JSON.stringify(said));
    expect(new Agents(file, both).isToApprove('codex', plugin)).toBe(true);
    // Read once, it goes by what it knows, and writes it again.
    expect(agents.isToApprove('codex', plugin)).toBe(false);
    agents.putRight();
    expect(readFileSync(file, 'utf8')).toBe(written);
  }
});

it('are the usual one when what was written is none of them', () => {
  const written = ['gemini', 'toString', 7].map((agent) => JSON.stringify({ projects: { [folder]: agent } }));
  for (const said of ['{', '[]', '{"projects":7}', ...written]) {
    writeFileSync(file, said);
    expect(new Agents(file).of(folder), said).toBe('claude-code');
  }
});

it('are offered once their contract was played with the real one, and no other is taken', () => {
  const proven = Object.entries(adapters).flatMap(([id, one]) => (one.isProven ? [id] : []));
  expect(offered()).toEqual(proven);
  expect(proven).toEqual(['claude-code']);
  expect(offered('codex')).toEqual(['claude-code', 'codex']);
  expect(offered('gemini,constructor')).toEqual(['claude-code']);
  expect(checkAgent('codex', offered('codex'))).toBe('codex');
  for (const [said, among] of [
    ['codex', offered()],
    ['gemini', offered('gemini')],
    ['constructor', offered('codex')],
    [undefined, offered('codex')],
    [['codex'], offered('codex')],
  ] as const) {
    expect(() => checkAgent(said, among), String(said)).toThrow('Not an agent');
  }
});

it('are held by what the person approves in them, once for each text of it', () => {
  const [now, later] = [{ plugin: '/app/plugin' }, { plugin: '/app 2/plugin' }];
  const agents = new Agents(file);
  // The usual one runs them without asking.
  expect(agents.isToApprove('claude-code', now)).toBe(false);
  expect(agents.isToApprove('codex', now)).toBe(true);
  agents.approve('codex', now);
  for (const each of [agents, new Agents(file)]) {
    expect([now, later].map((files) => each.isToApprove('codex', files))).toEqual([false, true]);
  }
  // Nothing was heard of them.
  agents.approve('codex', now, false);
  for (const each of [agents, new Agents(file)]) expect(each.isToApprove('codex', now)).toBe(true);
});
