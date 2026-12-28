// What a command asks of git, as far as its text tells. It stops a mistake, not somebody who hides one.

/** Where a command starts, and not in the words that another one is given. Each line is a start of its own. */
const starts =
  /(?:^|[;&|({`\n]|\b(?:sudo|env|exec|command|time|then|do|else|xargs)\s|\b(?:ba|z|da)?sh\s+-\w*c\s)[^\S\n]*/;
/** What git is asked, whatever is set for it, its folder, and the options it is given before. */
const gitDoes = (what: string) =>
  new RegExp(
    `${starts.source}(?:\\w+=\\S*\\s+)*(?:[^\\s;&|]*\\/)?git(?:\\.exe)?` +
      `(?:\\s+(?:-c|-C|--git-dir|--work-tree|--namespace)\\s+\\S+|\\s+-\\S+)*\\s+(?:${what})(?![\\w-])(?!\\s+(?:--help|-h)(?!\\S))`,
    'i',
  );
export const commits: RegExp = gitDoes('commit');
export const pushes: RegExp = gitDoes('push|send-pack');

/** Each time that a command asks this of git. */
const asked = (command: string, what: RegExp) => [...command.matchAll(new RegExp(what, 'gi'))];

/** The words that follow, up to the end of what is asked there. */
function wordsAfter(command: string, { index, 0: start }: RegExpExecArray): string[] {
  const rest = command.slice(index + start.length);
  const words = rest.match(/(?:"(?:\\.|[^"])*"|'[^']*'|\\.|[^\s;&|"'\\])+|[;&|\n]/g) ?? [];
  const end = words.findIndex((word) => /^[;&|\n]$/.test(word));
  return end < 0 ? words : words.slice(0, end);
}

/** The options of a commit that are given a value apart. */
const givenApart =
  /^(-m|-F|-C|-c|-t|--(message|file|author|date|template|reuse-message|reedit-message|fixup|squash|trailer|cleanup))$/;

/** Another index, another folder or another repository than the one that is read here. */
const elsewhere = /\bGIT_\w+=|\s-C\s|--(?:git-dir|work-tree|namespace)\b/;

/**
 * Whether a commit can take more than what is staged now: it says so, or names files. Whatever runs before it in the same
 * command can stage something too, and so can another index: a list of the ways to do it would miss one.
 */
export function takesMore(command: string): boolean {
  const all = asked(command, commits);
  const last = all.at(-1);
  // Written in a way that hides it from this reading: nobody knows what it takes.
  if (!last) return true;
  const before = command.slice(0, last.index).replace(/^\s*cd\s+(?:"[^"]*"|'[^']*'|[^\s;&|]+)\s*/, '');
  if (/[^\s;&]/.test(before) || elsewhere.test(last[0])) return true;
  return all.some((one) =>
    wordsAfter(command, one).some((word, i, its) => {
      if (givenApart.test(its[i - 1] ?? '')) return false;
      // Several letters in one: the last one is the one that is given a value.
      if (/^-[a-z]*[mFCct]$/i.test(its[i - 1] ?? '') && !word.startsWith('-')) return false;
      return (
        /^-(?!-)\w*[aiop]/.test(word) ||
        /^--(all|include|only|patch|interactive|pathspec|$)/.test(word) ||
        !/^-/.test(word)
      );
    }),
  );
}

const puttingBack = gitDoes('stash|checkout|restore|reset|switch|clean|revert');
/** The way to leave out what the engine keeps, whatever else is taken: git calls it a pathspec. */
export const leavesOut: RegExp = /:(?:[!^]|\([a-z,]*exclude[a-z,]*\))\.dummy-proof(?:\/\*{0,2})?/gi;
const isAll = (path: string) => /^(\.\/?|\*{1,2}|:\/?\*{0,2})$/.test(path);

/**
 * Whether a command puts files back as they were, or takes them out, and `.dummy-proof/` with them: it asks for all of the
 * project, and does not leave that out. Git sees nothing of it in a project that is hidden from it, but to clean it too.
 */
export function takesBack(command: string, isHidden: boolean): boolean {
  // A text that is given to a command asks nothing, and what is between quotes is one word, unless a shell reads it. Where
  // the output goes is no file of the project.
  const said = command
    .replace(/<<-?\s*(["']?)(\w+)\1[^\n]*\n(?:[\s\S]*?\n)?[^\S\n]*\2(?!\w)/g, ' ')
    .replace(/"[^"]*"|'[^']*'/g, (one, at: number, all: string) =>
      /^"\$\(/.test(one) || /sh\s+-\w*c\s*$/.test(all.slice(0, at)) ? one : one.replace(/[\s;&|`]/g, '_'),
    )
    .replace(/["'\\]/g, '')
    .replace(/\d*[<>]+&?\s*[^\s;&|]*/g, ' ');
  return asked(said, puttingBack).some((one) => {
    const [verb = ''] = /\w+$/.exec(one[0].toLowerCase()) ?? [];
    const words = wordsAfter(said, one).flatMap((word) => word.replace(/[)}`]+$/, '') || []);
    if (words.some((word) => word.replace(leavesOut, '') === '')) return false;
    const has = (letter: RegExp, ...long: string[]) =>
      words.some((word) => long.includes(word) || (/^-[a-zA-Z]+$/.test(word) && letter.test(word)));
    if (isHidden && !(verb === 'clean' && has(/x/i)) && !(verb === 'stash' && has(/a/, '--all')))
      return false;
    const paths = words.filter(
      (word, i) => !word.startsWith('-') && !/^(-[a-z]*[me]|--message|--exclude)$/.test(words[i - 1] ?? ''),
    );
    const isWhole = paths.length === 0 || paths.some(isAll);
    switch (verb) {
      case 'reset':
        return words.some((word) => /^--(hard|merge|keep)$/.test(word));
      case 'switch':
        return has(/f/, '--force', '--discard-changes');
      case 'checkout':
        return has(/f/, '--force') || paths.some(isAll);
      case 'restore':
        return paths.some(isAll) && (!has(/S/, '--staged') || has(/W/, '--worktree'));
      case 'clean':
        return !has(/n/, '--dry-run') && isWhole;
      case 'revert':
        return !words.some((word) => /^--(abort|quit|skip|continue)$/.test(word));
      default: {
        const [what, ...rest] = paths;
        if (what === 'save') return true;
        if (what !== 'push') return what === undefined || isAll(what);
        return (
          (rest.length === 0 && !words.some((word) => word.startsWith('--pathspec-from'))) || rest.some(isAll)
        );
      }
    }
  });
}
