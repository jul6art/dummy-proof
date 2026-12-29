// The words that the person has on their screen for what waits for them, for the agent to name the button that is there. Each
// one is the word of the interface: a test compares them.
import { join } from 'node:path';
import { type Places, placesFile, type WaitingFor } from '@dummy-proof/engine';
import type { Language } from './api.ts';
import { writeJson } from './files.ts';

/** The text of the interface that each button has. */
export const keysOfPlaces: Record<WaitingFor, string> = {
  question: 'ask.answer',
  waiver: 'ask.answer',
  agreement: 'ask.agree.open',
  signature: 'sign.open',
  kit: 'identity.kit.open',
  mockups: 'choose.open',
  records: 'records.open',
  delivery: 'delivery.open',
  change: 'records.open',
  small: 'small.open',
  rule: 'remember.open',
  screens: 'screens.open',
  stage: 'stage.sign',
  end: 'stage.sign.last',
  sheet: 'identity.usual',
  defect: 'defect.open',
  without: 'without.open',
};

export const places: Record<Language, Places> = {
  en: {
    tab: 'Session',
    buttons: {
      question: 'Answer',
      waiver: 'Answer',
      agreement: 'Take me there',
      signature: 'Read and sign',
      kit: 'Read the starter kit',
      mockups: 'See the proposals',
      records: 'See the decision records',
      delivery: 'Open the delivery record',
      change: 'See the decision records',
      small: 'Read and start',
      rule: 'Read the rule',
      screens: 'See the screens',
      stage: 'Sign and move to stage {n}',
      end: 'Sign and end the project',
      sheet: 'Take what is usual for the rest',
      defect: 'Read it',
      without: 'See and change',
    },
  },
  fr: {
    tab: 'Session',
    buttons: {
      question: 'Répondre',
      waiver: 'Répondre',
      agreement: "M'y emmener",
      signature: 'Lire et signer',
      kit: 'Lire le kit de départ',
      mockups: 'Voir les propositions',
      records: 'Voir les ADR',
      delivery: 'Ouvrir le dossier de livraison',
      change: 'Voir les ADR',
      small: 'Lire et démarrer',
      rule: 'Lire la règle',
      screens: 'Voir les écrans',
      stage: "Signer et passer à l'étape {n}",
      end: 'Signer et terminer le projet',
      sheet: "Prendre l'habituel pour le reste",
      defect: 'Le lire',
      without: 'Voir et changer',
    },
  },
};

/** Leaves them where the agents read them, in the folder of the app. */
export function writePlaces(folder: string, language: Language): void {
  writeJson(join(folder, placesFile), places[language]);
}
