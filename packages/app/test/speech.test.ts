import type { Conversation } from '@dummy-proof/engine';
import { describe, expect, it } from 'vitest';
import { messageOf } from '../electron/answers.ts';
import type { Language } from '../electron/api.ts';
import { speechOf } from '../electron/speech.ts';

const german = { language: 'de', name: 'German' };
const french = { language: 'fr', name: 'French' };
const english = { language: 'en', name: 'British English' };
const answers = [{ id: 'q-1', waiver: { box: 'lint' } }];
const sent = (conversation: Conversation | undefined, screen: Language) =>
  messageOf(speechOf(conversation, screen), answers);

describe('what the app types for the person', () => {
  it('is in the language of the conversation, whatever the one of the screen', () => {
    for (const screen of ['en', 'fr'] as const) {
      expect(sent(french, screen), screen).toBe("Je ne lève pas « lint ». C'est toujours attendu.");
      expect(sent(english, screen), screen).toBe('I do not let "lint" go. It is still expected.');
    }
  });

  it('asks for an answer in the language of the person, when it is not one of the app', () => {
    const said = 'I do not let "lint" go. It is still expected.\n\nAnswer me in German.';
    for (const screen of ['en', 'fr'] as const) expect(sent(german, screen), screen).toBe(said);
    expect(sent({ language: 'ja', name: 'Japanese' }, 'fr')).toMatch(/\n\nAnswer me in Japanese\.$/);
  });

  it('takes the language of the screen for no more than its own, when the project says nothing', () => {
    expect(sent(undefined, 'en')).toMatch(/\n\nAnswer me in the language I write in, even when/);
    expect(sent(undefined, 'fr')).toMatch(/\n\nRéponds-moi dans la langue où j'écris, même quand/);
  });
});
