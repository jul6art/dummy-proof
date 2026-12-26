import { isWhere, isWhereSkill, refusalWhileAnswering } from '@dummy-proof/plugin/answering';
import { expect, it } from 'vitest';

const ours = 'mcp__plugin_dummy-proof_';
const refused = (tool: string, input: Record<string, unknown> = {}) =>
  refusalWhileAnswering(tool, input, ours) !== undefined;

it('lets the agent look, with one command at a time', () => {
  for (const command of [
    'git status --short',
    'git log -1 --format=%h',
    'git diff HEAD~1',
    'ls -la docs',
    'tail -n 5 a.md',
  ])
    expect(refused('Bash', { command }), command).toBe(false);
  for (const tool of ['Read', 'Glob', 'Grep', 'ToolSearch', `${ours}state__where`, `${ours}state__state`])
    expect(refused(tool), tool).toBe(false);
});

it('refuses a command that could write, whatever hides it', () => {
  for (const command of [
    'git commit -m "All"',
    'git status && touch more',
    'git status & touch more',
    'ls\ntouch more',
    'cat a > b',
    'cat $(touch more)',
    'cat `touch more`',
    'git -c core.pager=touch status',
    'git diff --output=more',
    'git diff -omore',
    'git show --ext-diff',
    'git log --textconv',
    // The shell takes these marks out, or puts names in their place, and git reads the option.
    'git diff --\\output=more',
    'git log -1 --""output=more',
    "git show --ou''tput=more",
    'git diff --out*',
    'git diff --outpu[t]=more',
    '',
  ]) {
    expect(refused('Bash', { command }), command).toBe(true);
  }
  expect(refused('Bash', { command: 'tail -f ready.md', run_in_background: true })).toBe(true);
  expect(refused('Bash')).toBe(true);
});

it('refuses every other tool, also the ones it has never heard of', () => {
  for (const tool of [
    ...['Write', 'Edit', 'NotebookEdit', 'PowerShell', 'Monitor', 'Agent', 'AskUserQuestion', 'Skill'],
    ...['EnterWorktree', 'CronCreate', 'TaskCreate', 'TaskStop', 'SendMessage', 'OfTomorrow'],
    ...[`${ours}state__prove`, `${ours}state__ask`, 'mcp__other__where', ''],
  ]) {
    expect(refused(tool), tool).toBe(true);
  }
});

it('knows its command and its skill, and no word that looks like them', () => {
  for (const prompt of ['/dummy-proof:where', '  /? in short', '/?']) expect(isWhere(prompt)).toBe(true);
  for (const prompt of ['Go on: /? was a question', '/?!', '/dummy-proof:whereabouts', '', undefined])
    expect(isWhere(prompt)).toBe(false);
  expect(isWhereSkill(['dummy-proof:where'])).toBe(true);
  expect(isWhereSkill(['other:where', 'dummy-proof:where are we'])).toBe(false);
});
