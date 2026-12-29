import { readLines } from './files.ts';
import { type Project, readSheet } from './project.ts';
import { askedFile } from './rulings.ts';

/** The language the person and the agent speak in: its code, like `de`, and its name in English. */
export interface Conversation {
  language: string;
  name: string;
}

/** The language of a tag like `de` or `fr-BE`, by the name this program gives it. Nothing for any other word. */
export function languageNamed(tag: unknown): Conversation | undefined {
  if (typeof tag !== 'string') return undefined;
  try {
    const { language, script, region } = new Intl.Locale(tag);
    const names = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });
    // Not the rest of it, which can be any word.
    const name = names.of([language, script, region].filter(Boolean).join('-')) ?? names.of(language);
    return name ? { language, name } : undefined;
  } catch {
    return undefined;
  }
}

/** A name without its accents nor its capitals: people write them as it comes. */
const plain = (name: string): string => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();

let byName: Map<string, string> | undefined;
/** The code of each language by its names: in English, in French, and in its own words. */
function namesOfAll(): Map<string, string> {
  const letters = 'abcdefghijklmnopqrstuvwxyz';
  const codes = [...letters].flatMap((one) => [...letters].map((other) => one + other));
  const known = codes.filter((code) => languageNamed(code)?.language === code);
  const names = new Map<string, string>();
  const add = (code: string, spoken: string) => {
    const name = new Intl.DisplayNames([spoken], { type: 'language', fallback: 'none' }).of(code);
    if (name && !names.has(plain(name))) names.set(plain(name), code);
  };
  for (const spoken of ['en', 'fr']) for (const code of known) add(code, spoken);
  // One that this program does not speak would be named in the language of the system.
  for (const code of Intl.DisplayNames.supportedLocalesOf(known)) add(code, code);
  return names;
}

/** The code of a language, from its code or its name. What is neither stays as it was written. */
export function languageFrom(words: string): string {
  const said = words.trim();
  if (languageNamed(said)) return said;
  byName ??= namesOfAll();
  return byName.get(plain(said)) ?? said;
}

/**
 * The language of the conversation: the one of the identity sheet, or else the one the agent said with its last questions.
 * Both can come from somebody else, and what comes out of here is said to the agent: it is a language this program knows,
 * by the name it gives it, or nothing.
 */
export async function conversationOf({ root }: Pick<Project, 'root'>): Promise<Conversation | undefined> {
  const said = languageNamed((await readSheet(root)).conversation);
  if (said) return said;
  const asked = (await readLines(root, askedFile)).map(
    ({ question }) => Object(question).language as unknown,
  );
  return languageNamed(asked.findLast((language) => language !== undefined));
}
