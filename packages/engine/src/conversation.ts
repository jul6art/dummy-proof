import { type Project, readSheet } from './project.ts';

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
 * The language of the conversation, when the identity sheet says one. The sheet can come from somebody else, and what
 * comes out of here is said to the agent: it is a language this program knows, by the name it gives it, or nothing.
 */
export async function conversationOf({ root }: Pick<Project, 'root'>): Promise<Conversation | undefined> {
  return languageNamed((await readSheet(root)).conversation);
}
