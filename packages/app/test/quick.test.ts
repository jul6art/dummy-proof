import { expect, it } from 'vitest';
import type { Quick } from '../electron/api.ts';
import { checkQuick, wordsOf } from '../electron/quick.ts';
import { speechOf } from '../electron/speech.ts';

const buttons = ['ok', 'continue', 'commit', 'push'] as const satisfies Quick[];
const typed = (language: string, name: string, screen: 'en' | 'fr' = 'en') =>
  buttons.map((one) => wordsOf(speechOf({ language, name }, screen), one));

it('types the same words each time, in the language of the conversation and not of the screen', () => {
  const english = [
    'OK',
    'Continue',
    'Commit the batch at work, by the commit rule of the identity sheet of the project.',
    'Push what is committed, by the push rule of the identity sheet of the project.',
  ];
  expect(typed('en', 'English', 'fr')).toEqual(english);
  expect(typed('fr', 'French', 'en')).toEqual([
    'OK',
    'Continue',
    "Commite le lot en cours, selon la règle de commit de la fiche d'identité du projet.",
    "Pousse ce qui est commité, selon la règle de poussée de la fiche d'identité du projet.",
  ]);
  // A sentence of ours is no reason to leave the language of the person. One word says nothing of it.
  const [ok, go, commit, push] = english;
  const german = [ok, go, `${commit} Answer me in German.`, `${push} Answer me in German.`];
  expect(typed('de', 'German', 'fr')).toEqual(german);
  expect(wordsOf(speechOf(undefined, 'en'), 'push')).toMatch(
    / Answer me in the language I write in, even when/,
  );
});

it('knows its buttons, and types nothing else', () => {
  expect(buttons.map(checkQuick)).toEqual(buttons);
  for (const one of ['stop', 'toString', '', undefined, ['ok']]) expect(() => checkQuick(one)).toThrow();
});
