import type { Answer } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { changeOf, messageOf } from '../electron/answers.ts';

const en = { language: 'en', answer: '' } as const;
const fr = { language: 'fr', answer: 'Réponds en français.' } as const;
const ruling = (id: string, text: string, answer: string): Answer => ({
  id: `q-${id}`,
  ruling: { id, at: '2026-01-09', by: 'the person', question: `q-${id}`, text, answer },
});

it('is one message, with the words of the person as they are', () => {
  const answers: Answer[] = [
    ruling('R-1', 'Without an account?', 'Yes, with an email'),
    ruling('R-2', 'How long before?', ' 24 hours,\nnot 48 '),
    { id: 'q-3', waiver: { box: 'lint', reason: 'The tool is broken' } },
    { id: 'q-4', waiver: { file: 'src/a.ts' } },
  ];
  expect(messageOf(en, answers)).toBe(
    `My answers:

R-1 · Without an account?
→ Yes, with an email

R-2 · How long before?
→  24 hours,
not 48 

I let "lint" go: The tool is broken

I do not let "src/a.ts" go. It is still expected.

Write each ruling down where it applies, with its id (R-1, R-2).`,
  );
  const french = messageOf(fr, answers);
  expect(french).toContain('Mes réponses :\n\nR-1 · Without an account?');
  // The last words are the ones about the language of the answer.
  expect(french).toMatch(/\(R-1, R-2\)\.\n\nRéponds en français\.$/);
});

it('says nothing of rulings when there is none', () => {
  const kept: Answer[] = [{ id: 'q-4', waiver: { box: 'lint' } }];
  expect(messageOf(en, kept)).toBe('I do not let "lint" go. It is still expected.');
});

it('says which files the change is for, with the words of the person as they are', () => {
  expect(changeOf(en, ' Shorter,\nplease')).toBe(
    'A change in the starter kit, that you propose with the tool "kit_propose":\n\n Shorter,\nplease',
  );
  expect(changeOf(fr, 'Plus court')).toMatch(/« kit_propose » :\n\nPlus court\n\nRéponds en français\.$/);
});
