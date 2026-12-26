import { readFile } from 'node:fs/promises';
import { refusalByRole } from '@dummy-proof/plugin/reviewing';
import { expect, it } from 'vitest';
import { parse } from 'yaml';

const ours = 'mcp__plugin_dummy-proof_';
const quality = 'dummy-proof:quality';
const isRefused = (tool: string, agent?: string) => refusalByRole(tool, agent, ours) !== undefined;
const its = ['review_start', 'finding_open', 'finding_confirm', 'review_end'].map(
  (one) => `${ours}state__${one}`,
);

it('has only the review open a finding, and close one', () => {
  for (const tool of its) {
    expect(isRefused(tool, quality), tool).toBe(false);
    for (const agent of [undefined, 'general-purpose', 'quality', 'other:quality'])
      expect(isRefused(tool, agent), `${tool} ${agent}`).toBe(true);
  }
  for (const tool of ['finding_resolve', 'finding_ask'].map((one) => `${ours}state__${one}`)) {
    expect(isRefused(tool, quality), tool).toBe(true);
    expect(isRefused(tool), tool).toBe(false);
  }
});

it('has the review read, and change nothing', () => {
  for (const tool of [
    'Write',
    'Edit',
    'NotebookEdit',
    'Bash',
    'Agent',
    'mcp__other__write',
    `${ours}state__prove`,
  ])
    expect(isRefused(tool, quality), tool).toBe(true);
  for (const tool of ['Read', 'Grep', 'Glob', `${ours}state__state`])
    expect(isRefused(tool, quality), tool).toBe(false);
  for (const tool of ['Write', 'Bash', 'Agent']) expect(isRefused(tool), tool).toBe(false);
});

it('gives the review the tools it needs, and none that writes', async () => {
  const card = await readFile(new URL('../agents/quality.md', import.meta.url), 'utf8');
  const { name, tools } = parse(card.split('---\n')[1] ?? '') as { name: string; tools: string };
  expect(name).toBe('quality');
  const given = tools.split(', ');
  expect(given.toSorted()).toEqual(['Glob', 'Grep', 'Read', `${ours}state__state`, ...its].toSorted());
  for (const tool of given) expect(isRefused(tool, quality), tool).toBe(false);
});
