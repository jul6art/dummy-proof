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
