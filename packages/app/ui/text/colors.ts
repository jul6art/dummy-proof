// The colors of a code. The text is cut by highlight.js, in a program of its own: see colors.worker.ts. What comes from
// there is only names, and each run of the text is shown as a text.

/** What a run of the code is, for its color. */
export type Kind = 'comment' | 'keyword' | 'string' | 'number' | 'title' | 'type' | 'name' | 'meta';
export type Run = [text: string, kind?: Kind];

const kinds: Record<string, Kind> = {
  comment: 'comment',
  quote: 'comment',
  keyword: 'keyword',
  literal: 'keyword',
  name: 'keyword',
  'selector-tag': 'keyword',
  bullet: 'keyword',
  string: 'string',
  regexp: 'string',
  char: 'string',
  symbol: 'string',
  code: 'string',
  link: 'string',
  addition: 'string',
  number: 'number',
  title: 'title',
  section: 'title',
  function: 'title',
  'selector-id': 'title',
  'selector-class': 'title',
  type: 'type',
  class: 'type',
  built_in: 'type',
  builtin: 'type',
  attr: 'name',
  attribute: 'name',
  property: 'name',
  variable: 'name',
  'template-variable': 'name',
  'selector-attr': 'name',
  'selector-pseudo': 'name',
  meta: 'meta',
  doctag: 'meta',
  deletion: 'meta',
};

/** By the end of the name of a file. The ones that are not there are read without a color. */
const byEnd: Record<string, string> = {
  bash: 'bash',
  bat: 'dos',
  c: 'c',
  cc: 'cpp',
  cjs: 'javascript',
  cmd: 'dos',
  conf: 'ini',
  cpp: 'cpp',
  cs: 'csharp',
  css: 'css',
  cts: 'typescript',
  dart: 'dart',
  diff: 'diff',
  dockerfile: 'dockerfile',
  env: 'ini',
  erl: 'erlang',
  ex: 'elixir',
  exs: 'elixir',
  go: 'go',
  gradle: 'groovy',
  graphql: 'graphql',
  groovy: 'groovy',
  h: 'c',
  hbs: 'handlebars',
  hpp: 'cpp',
  hs: 'haskell',
  htm: 'xml',
  html: 'xml',
  ini: 'ini',
  java: 'java',
  js: 'javascript',
  json: 'json',
  json5: 'json',
  jsonc: 'json',
  jsonl: 'json',
  jsx: 'javascript',
  kt: 'kotlin',
  kts: 'kotlin',
  less: 'less',
  lua: 'lua',
  m: 'objectivec',
  markdown: 'markdown',
  md: 'markdown',
  mdx: 'markdown',
  mjs: 'javascript',
  mk: 'makefile',
  mm: 'objectivec',
  mts: 'typescript',
  neon: 'yaml',
  patch: 'diff',
  php: 'php',
  phtml: 'php-template',
  pl: 'perl',
  plist: 'xml',
  pm: 'perl',
  ps1: 'powershell',
  py: 'python',
  pyi: 'python',
  r: 'r',
  rb: 'ruby',
  rs: 'rust',
  sass: 'scss',
  scala: 'scala',
  scss: 'scss',
  sh: 'bash',
  sql: 'sql',
  svelte: 'xml',
  svg: 'xml',
  swift: 'swift',
  tf: 'ini',
  toml: 'ini',
  ts: 'typescript',
  tsx: 'typescript',
  twig: 'twig',
  vue: 'xml',
  webmanifest: 'json',
  xhtml: 'xml',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml',
  zsh: 'bash',
};
/** Some have a name, and nothing that ends it. */
const byName: Record<string, string> = {
  '.bashrc': 'bash',
  '.editorconfig': 'ini',
  '.env.example': 'ini',
  '.npmrc': 'ini',
  '.zshrc': 'bash',
  'composer.lock': 'json',
  dockerfile: 'dockerfile',
  gemfile: 'ruby',
  makefile: 'makefile',
  'nginx.conf': 'nginx',
  rakefile: 'ruby',
};

/** The language of a file, by its name, then by the program that its first line asks for. */
export function languageOf(path: string, text = ''): string | undefined {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  const byItsName = Object.hasOwn(byName, name) ? byName[name] : undefined;
  if (byItsName) return byItsName;
  const end = name.slice(name.lastIndexOf('.') + 1);
  if (name.includes('.') && Object.hasOwn(byEnd, end)) return byEnd[end];
  if (name.startsWith('dockerfile.')) return 'dockerfile';
  const [, program] =
    /^#!.*?\b(bash|zsh|sh|node|python|ruby|perl|php)[\d.]*\b/.exec(text.slice(0, 200)) ?? [];
  if (!program) return undefined;
  return { node: 'javascript', sh: 'bash', zsh: 'bash' }[program] ?? program;
}

const signs: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };

/** The first name that has a color, from the last one that was opened. */
const kindIn = (open: (Kind | undefined)[]): Kind | undefined => open.findLast((one) => one !== undefined);

/**
 * The runs of each line, out of what highlight.js says. It only opens and closes `span`, and what is of the text is written
 * with its signs replaced. Nothing comes back when it is not the text that was given: it is then shown as it is.
 */
export function runsOf(said: string, text: string): Run[][] | undefined {
  const lines: Run[][] = [[]];
  const open: (Kind | undefined)[] = [];
  const add = (words: string, kind: Kind | undefined) => {
    const last = lines.at(-1)?.at(-1);
    if (words === '') return;
    if (last && last[1] === kind) last[0] += words;
    else lines.at(-1)?.push(kind ? [words, kind] : [words]);
  };
  for (const [, tag, name = '', words = ''] of said.matchAll(/(<span class="([^"]*)">|<\/span>)|([^<]+)/g)) {
    if (tag === '</span>') open.pop();
    else if (tag) {
      const [first = '', second = ''] = name.split(' ');
      const [one, other] = [first.replace(/^hljs-/, ''), second.replace(/_+$/, '')];
      open.push(kinds[other] ?? kinds[one]);
    } else {
      const plain = words.replace(/&(amp|lt|gt|quot|#x27);/g, (_, sign: string) => signs[sign] ?? '');
      for (const [i, line] of plain.split('\n').entries()) {
        if (i > 0) lines.push([]);
        add(line, kindIn(open));
      }
    }
  }
  const back = lines.map((line) => line.map(([words]) => words).join('')).join('\n');
  return back === text ? lines : undefined;
}
