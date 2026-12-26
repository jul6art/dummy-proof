/** How the person asks where the project is: the command of this plugin, or the short one a project can have for it. */
const question = /^\s*\/(dummy-proof:where|\?)(\s|$)/;

export const isWhere = (prompt: unknown): boolean => typeof prompt === 'string' && question.test(prompt);

/** The skill of this question, that the agent can take by itself when it is asked in other words. */
const skill = /^\/?dummy-proof:where$/;

export const isWhereSkill = (texts: Iterable<string>): boolean => [...texts].some((one) => skill.test(one));

/** They read, or they bring the tools that do. Ending the conversation is not ours to refuse. */
const looks = new Set([
  'Read',
  'Glob',
  'Grep',
  'LSP',
  'TaskGet',
  'TaskList',
  'ToolSearch',
  'WaitForMcpServers',
  'EndConversation',
]);
const programs = new Set(['cat', 'date', 'grep', 'head', 'ls', 'ps', 'pwd', 'tail', 'wc']);
const ofGit = new Set(['diff', 'log', 'rev-parse', 'show', 'status']);

/**
 * One program that only looks, and nothing that could start another or write in a file. What the shell would read
 * otherwise than it is written is refused: a mark in the middle of an option hides it from here, and not from git.
 */
function onlyLooks({ command, run_in_background: isAside }: Record<string, unknown>): boolean {
  if (typeof command !== 'string' || isAside || /[;&|<>$`(){}\\'"*?[\]\r\n]/.test(command)) return false;
  const [program = '', ...given] = command.trim().split(/\s+/);
  if (programs.has(program)) return true;
  // An option before the name of the command can be a setting, and a setting can name a program.
  return (
    program === 'git' && ofGit.has(given[0] ?? '') && !given.some((one) => /^--?(o|ext|textconv)/.test(one))
  );
}

/** Why a tool is not for now, while the agent answers where the project is. */
export function refusalWhileAnswering(
  tool: string,
  input: Record<string, unknown>,
  ours: string,
): string | undefined {
  if (looks.has(tool) || (tool === 'Bash' && onlyLooks(input))) return undefined;
  if (tool.startsWith(ours) && /__(kit|state|where)$/.test(tool)) return undefined;
  return (
    'This is a question, not a go-ahead: the person asked where the project is. Until you have answered, nothing is ' +
    'written, committed or started. You can read, use the tool "where", and run one command that only looks, such as ' +
    '"git status". What should be done comes under "Next" in your answer.'
  );
}
