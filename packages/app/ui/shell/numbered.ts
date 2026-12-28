/**
 * The colours that an agent asks for by a number, and the token that each one has here. The theme that the plugin brings to
 * the agent has no other: it is the terminal that knows the theme on screen, and it changes at once, with all that was
 * printed before. Each number keeps what it means elsewhere: 22 is a dark green, behind a line that is added.
 */
export const numbered: Readonly<Record<number, string>> = {
  22: 'terminal-added',
  23: 'terminal-added-before',
  28: 'terminal-added-word',
  52: 'terminal-removed',
  53: 'terminal-removed-before',
  58: 'terminal-selection',
  88: 'terminal-removed-word',
  214: 'high',
  222: 'terminal-glow',
  234: 'terminal-side',
  235: 'terminal-command',
  236: 'terminal-message',
  237: 'terminal-message-over',
  240: 'terminal-edge',
};
