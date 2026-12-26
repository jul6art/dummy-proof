/** How the person asks where the project is: the command of this plugin, or the short one a project can have for it. */
const question = /^\s*\/(dummy-proof:where|\?)(\s|$)/;

export const isWhere = (prompt: unknown): boolean => typeof prompt === 'string' && question.test(prompt);

const looks = new Set(['Read', 'Glob', 'Grep']);
const programs = new Set(['cat', 'date', 'grep', 'head', 'ls', 'ps', 'pwd', 'tail', 'wc']);
const ofGit = new Set(['diff', 'log', 'rev-parse', 'show', 'status']);

/** One program that only looks, and nothing that could start another or write in a file. */
function onlyLooks(command: unknown): boolean {
  if (typeof command !== 'string' || /[;&|<>$`(){}\r\n]/.test(command)) return false;
  const [program = '', ...given] = command.trim().split(/\s+/);
  if (programs.has(program)) return true;
  // An option before the name of the command can be a setting, and a setting can name a program.
  return (
    program === 'git' &&
    ofGit.has(given[0] ?? '') &&
    !given.some((one) => /^["']?--?(o|out|ext|textconv)/.test(one))
  );
}

/** Why a tool is not for now, while the agent answers where the project is. */
export function refusalWhileAnswering(
  tool: string,
  input: Record<string, unknown>,
  ours: string,
): string | undefined {
  if (looks.has(tool) || (tool === 'Bash' && onlyLooks(input.command))) return undefined;
  if (tool.startsWith(ours) && /__(state|where)$/.test(tool)) return undefined;
  return (
    'This is a question, not a go-ahead: the person asked where the project is. Until you have answered, nothing is ' +
    'written, committed or started. You can read, use the tool "where", and run one command that only looks, such as ' +
    '"git status". What should be done comes under "Next" in your answer.'
  );
}
