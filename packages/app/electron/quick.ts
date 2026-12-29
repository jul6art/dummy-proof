import type { Language, Quick } from './api.ts';
import type { Speech } from './speech.ts';

/** Fixed: nothing of a project goes in. One word has no language, and the agent stays in the one of the person. */
const texts: Record<Language, Record<Exclude<Quick, 'stuck'>, string>> = {
  en: {
    ok: 'OK',
    continue: 'Continue',
    commit: 'Commit the batch at work, by the commit rule of the identity sheet of the project.',
    push: 'Push what is committed, by the push rule of the identity sheet of the project.',
  },
  fr: {
    ok: 'OK',
    continue: 'Continue',
    commit: "Commite le lot en cours, selon la règle de commit de la fiche d'identité du projet.",
    push: "Pousse ce qui est commité, selon la règle de poussée de la fiche d'identité du projet.",
  },
};

export function checkQuick(message: unknown): Quick {
  // This one has a skill of its own.
  if (message === 'stuck') return message;
  if (typeof message !== 'string' || !Object.hasOwn(texts.en, message)) throw new Error('Not a button');
  return message as Quick;
}

/** What a quick button types, as the person would. */
export function wordsOf({ language, answer }: Speech, button: Exclude<Quick, 'stuck'>): string {
  const text = texts[language][button];
  return answer && text.includes(' ') ? `${text} ${answer}` : text;
}
