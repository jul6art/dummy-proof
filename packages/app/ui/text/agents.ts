import type { AgentId } from '../../electron/api';

/** The agents, as their own documentation writes them, and where it says how to install each. The same in every language. */
export const agentNames: Record<AgentId, { name: string; install: string }> = {
  'claude-code': { name: 'Claude Code', install: 'https://code.claude.com/docs/en/setup' },
  codex: { name: 'Codex', install: 'https://developers.openai.com/codex/cli/' },
};
