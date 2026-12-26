import type { Conversation } from '@dummy-proof/engine';
import type { Language } from './api.ts';

/** How the app speaks to the agent in the place of the person. */
export interface Speech {
  /** The language of its own words. */
  language: Language;
  /** What it adds when that is not the language of the person: the agent would answer in the one of the last message. */
  answer: string;
}

const isOurs = (language: string): language is Language => language === 'en' || language === 'fr';

const texts: Record<Language, string> = {
  en: 'Answer me in the language I write in, even when this message is in another one.',
  fr: "Réponds-moi dans la langue où j'écris, même quand ce message est dans une autre.",
};

/**
 * The language of the conversation when the project says it and the app speaks it. Otherwise the person can write in any
 * language, whatever the one of their screen: the agent is told to stay in it.
 */
export function speechOf(conversation: Conversation | undefined, screen: Language): Speech {
  if (!conversation) return { language: screen, answer: texts[screen] };
  const { language, name } = conversation;
  return isOurs(language) ? { language, answer: '' } : { language: 'en', answer: `Answer me in ${name}.` };
}
