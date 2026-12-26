import type { Answer } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { changeOf, lookOf, messageOf } from '../electron/answers.ts';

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

it('says what they keep of the proposals, with the id of the element, and what they said of them', () => {
  const answers: Answer[] = [
    { id: 'm-1', mockup: { element: 'logo', kept: ['logo/1', 'logo/3'] } },
    { id: 'm-2', mockup: { element: 'home-page', kept: [], remark: 'The calendar is too small' } },
  ];
  expect(messageOf(en, answers)).toBe(
    'For "logo", I keep: logo/1, logo/3\n\nFor "home-page", I keep none.\n→ The calendar is too small',
  );
  expect(messageOf(fr, answers)).toMatch(
    /^Pour « logo », je retiens : logo\/1, logo\/3\n\nPour « home-page »,/,
  );
});

it('says what is wrong in the screens of a batch, each by its name, in one message', () => {
  const said = (remarks: { name: string; text: string }[]): Answer[] => [
    { id: 's-1', screens: { batch: 'slots', remarks } },
  ];
  expect(messageOf(en, said([]))).toBe('I looked at the screens of the batch "slots": they are right.');
  expect(messageOf(fr, said([]))).toMatch(/^J'ai regardé les écrans du lot « slots » : ils sont bons\./);
  const remarks = [
    { name: 'Agenda', text: 'The button is under the footer' },
    { name: 'Home', text: 'Too dark' },
  ];
  expect(messageOf(en, said(remarks))).toBe(`I looked at the screens of the batch "slots", and this is wrong:

Agenda
→ The button is under the footer

Home
→ Too dark

Correct it, and have it reviewed again: I look at the new images after that.`);
  expect(messageOf(fr, said(remarks))).toMatch(/voici ce qui ne va pas :\n\nAgenda\n→ The button/);
});

it('says which files the change is for, with the words of the person as they are', () => {
  expect(changeOf(en, ' Shorter,\nplease')).toBe(
    'A change in the starter kit, that you propose with the tool "kit_propose":\n\n Shorter,\nplease',
  );
  expect(changeOf(fr, 'Plus court')).toMatch(/« kit_propose » :\n\nPlus court\n\nRéponds en français\.$/);
});

it('asks whether the check of a workaround holds, in the words of the register', () => {
  const one = {
    id: 'W-2',
    what: 'Cache extension pinned',
    files: ['Dockerfile'],
    why: 'No version',
    remove: 'Take it',
    check: 'A version is published',
    at: '2026-01-10',
    status: 'to-check',
  } as const;
  const workaround = { ...one, files: [...one.files] };
  expect(lookOf(en, workaround)).toBe(
    'Look whether the check of the workaround W-2 holds now. Cache extension pinned: A version is published\n\n' +
      'Say what you saw. When it holds, say how you would remove it. When it does not, use the tool "workaround_mark".',
  );
  expect(lookOf(fr, workaround)).toMatch(
    /^Regarde si le contrôle du contournement W-2 .*\n\nRéponds en français\.$/s,
  );
});
