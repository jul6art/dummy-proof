import { readFile } from 'node:fs/promises';
import { type Roles, refusalByRole, wayOf } from '@dummy-proof/plugin/reviewing';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';

const ours = 'mcp__plugin_dummy-proof_';
const quality = 'dummy-proof:quality';
const isRefused = (tool: string, agent?: string, roles: Roles = { work: 'sub-agents', isReviewing: false }) =>
  refusalByRole(tool, agent, ours, roles) !== undefined;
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

describe('in series', () => {
  const [developing, reviewing] = [false, true].map((isReviewing) => ({
    work: 'in-series' as const,
    isReviewing,
  })) as [Roles, Roles];
  const corrects = ['finding_resolve', 'finding_ask'].map((one) => `${ours}state__${one}`);

  it('starts no other agent, whatever the name of the tool, and with sub-agents it does', () => {
    for (const tool of ['Agent', 'Task', 'Workflow', 'SendMessage', 'RemoteTrigger']) {
      for (const roles of [developing, reviewing])
        expect(refusalByRole(tool, undefined, ours, roles), tool).toContain('works in series');
      expect(isRefused(tool), tool).toBe(false);
    }
  });

  it('has the session review, then correct, and never both at once', () => {
    for (const tool of its)
      for (const roles of [developing, reviewing])
        expect(isRefused(tool, undefined, roles), tool).toBe(false);
    for (const tool of ['Write', 'Edit', 'NotebookEdit', ...corrects]) {
      expect(isRefused(tool, undefined, developing), tool).toBe(false);
      expect(refusalByRole(tool, undefined, ours, reviewing), tool).toContain('"review_end"');
      // An agent of its own reads while the work goes on.
      expect(isRefused(tool, undefined, { work: 'sub-agents', isReviewing: true }), tool).toBe(false);
    }
    // A finding can be shown by a command.
    for (const tool of ['Bash', 'Read', `${ours}state__state`])
      expect(isRefused(tool, undefined, reviewing), tool).toBe(false);
  });

  it('is said in words of its own, and the gates are not one of the differences', () => {
    expect(wayOf('sub-agents', true)).toMatchInlineSnapshot(
      `"With sub-agents: you can give one a part that goes on by itself, like a long text, while you talk with the person. Once the acceptance tests of a batch are green, start the agent "dummy-proof:quality", and again after what you corrected: it reviews, and you correct."`,
    );
    expect(wayOf('in-series', true)).toMatchInlineSnapshot(
      `"In series: you play each role in this session, one after the other, and you start no other agent. Write a long text here, between two answers of the person. Once the acceptance tests of a batch are green, call the tool "review_start": it gives you the role of the review. Play it up to "review_end" without a change to the code, then correct what it found, and review again."`,
    );
    // Who writes the texts changes nothing of who reviews, and in series nobody else ever works.
    const alone = wayOf('sub-agents', false);
    expect(alone).toContain('no agent beside for the texts');
    expect(alone).not.toContain('goes on by itself');
    expect(alone).toContain('start the agent "dummy-proof:quality"');
    expect(wayOf('in-series', false)).toBe(wayOf('in-series', true));
  });
});

it('gives the review the tools it needs, and none that writes', async () => {
  const card = await readFile(new URL('../agents/quality.md', import.meta.url), 'utf8');
  const { name, tools } = parse(card.split('---\n')[1] ?? '') as { name: string; tools: string };
  expect(name).toBe('quality');
  const given = tools.split(', ');
  expect(given.toSorted()).toEqual(['Glob', 'Grep', 'Read', `${ours}state__state`, ...its].toSorted());
  for (const tool of given) expect(isRefused(tool, quality), tool).toBe(false);
});
