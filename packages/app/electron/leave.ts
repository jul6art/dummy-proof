import type { MessageBoxOptions } from 'electron';
import type { Language } from './api.ts';

const texts = {
  en: { question: 'Quit and end the open sessions?', open: 'Still open:', quit: 'Quit', stay: 'Cancel' },
  fr: {
    question: 'Quitter et fermer les sessions ouvertes ?',
    open: 'Encore ouvertes :',
    quit: 'Quitter',
    stay: 'Annuler',
  },
};

/** Asked before the app closes on agents that are running. The first button quits; Enter and Escape stay. */
export function leaveOf(language: Language, projects: string[]): MessageBoxOptions {
  const text = texts[language];
  return {
    type: 'question',
    message: text.question,
    detail: `${text.open} ${projects.join(', ')}`,
    buttons: [text.quit, text.stay],
    defaultId: 1,
    cancelId: 1,
  };
}
