import type { AgentName } from '../../electron/api';
import type { ConversationKeys } from '../shell/conversation';
import type { PlainKey } from './en';

/**
 * The agents, as their own documentation writes them, and where it says how to install each: the same in every language. `limits`:
 * what is a rule with the usual one, and only a request with this one. `silent`: what it does not say of itself. `search`:
 * the keys that open its own search, when it draws all over the terminal (read on 2026-12-28). `messages`: the ones that go from
 * a message of the person to another there (read on 2026-12-29). Codex says none.
 */
export const agentNames: Record<
  AgentName,
  {
    name: string;
    install: string;
    limits?: PlainKey;
    silent?: PlainKey;
    search: { keys: readonly string[]; names: string };
    messages?: ConversationKeys;
  }
> = {
  'claude-code': {
    name: 'Claude Code',
    install: 'https://code.claude.com/docs/en/setup',
    search: { keys: ['\x0f', '/'], names: 'Ctrl+O, /' },
    messages: { open: '\x0f', previous: '{', next: '}', shows: /transcript/i, names: 'Ctrl+O' },
  },
  codex: {
    name: 'Codex',
    install: 'https://developers.openai.com/codex/cli/',
    limits: 'limits.codex',
    silent: 'gauges.codex',
    search: { keys: ['\x1bOR'], names: 'F3' },
  },
};
