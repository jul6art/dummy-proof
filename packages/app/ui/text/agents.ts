import type { AgentName } from '../../electron/api';
import type { PlainKey } from './en';

/**
 * The agents, as their own documentation writes them, and where it says how to install each: the same in every language. `limits`:
 * what is a rule with the usual one, and only a request with this one. `silent`: what it does not say of itself.
 */
export const agentNames: Record<
  AgentName,
  { name: string; install: string; limits?: PlainKey; silent?: PlainKey }
> = {
  'claude-code': { name: 'Claude Code', install: 'https://code.claude.com/docs/en/setup' },
  codex: {
    name: 'Codex',
    install: 'https://developers.openai.com/codex/cli/',
    limits: 'limits.codex',
    silent: 'gauges.codex',
  },
};
