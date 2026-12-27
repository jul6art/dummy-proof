import { fileURLToPath } from 'node:url';
import { compose, readPack } from '@dummy-proof/engine';
import { expect, it } from 'vitest';

const core = await readPack(fileURLToPath(new URL('..', import.meta.url)));

/** What the gate of each stage asks for, as the method says it. */
const gates = [
  ['brief', 'identity-sheet', 'license', 'starter-kit'],
  [
    'market',
    'market-sources',
    'market-ruling',
    'specs-written',
    'stack',
    'stack-fields',
    'no-open-question',
    'inventory',
    'specs',
  ],
  ['elements', 'themes', 'proposals', 'choices', 'images', 'brand', 'visuals'],
  ['batches', 'records', 'acceptance-tests', 'no-open-question', 'rulings', 'decisions'],
  ['batches', 'full-suite'],
  ['delivery-record', 'delivery-read'],
  [
    'nothing-online',
    'workarounds-looked-up',
    'workarounds',
    'server',
    'variables',
    'deployment',
    'domain',
    'after-deployment',
  ],
  ['showcase', 'showcase-images', 'showcase-read', 'changelog', 'readme', 'tag'],
];

it('has the gate of every stage, and of a batch', () => {
  const { stages, batch } = compose([core]);
  expect(stages.map((boxes) => boxes.map(({ id }) => id))).toEqual(gates);
  expect(batch.map(({ id }) => id)).toEqual([
    'acceptance-red',
    'acceptance-tests',
    'quality',
    'screens',
    'full-suite',
    'workarounds',
    'handoff',
    'commit',
  ]);
});

it('says everything in English and in French', () => {
  // A text that is missing is refused when the pack is read: here, one that was copied and not translated.
  const boxes = [...core.stages.flat(), ...core.batch];
  const texts = [
    core.description,
    ...boxes.map(({ label }) => label as Record<string, string>),
    ...Object.values(core.lookups).map(({ label }) => label),
    // The others have the same words in both.
    core.badges.license?.text ?? {},
  ];
  expect(core.languages).toEqual(['en', 'fr']);
  expect(texts.filter(({ en, fr }) => !fr || en === fr)).toEqual([]);
});

it('looks for what the text says, and not for a word', () => {
  const holds = (stage: number, id: string, text: string) => {
    const box = core.stages[stage]?.find((one) => one.id === id);
    const pattern = box?.expects.type === 'file' && box.expects.contains;
    if (!pattern) throw new Error(`no pattern in ${id}`);
    return new RegExp(pattern, 'mu').test(text);
  };
  expect(holds(7, 'readme', '![version](https://img.example/badge/version-1.2.0)')).toBe(true);
  expect(holds(7, 'readme', 'Version 1.2')).toBe(true);
  expect(holds(7, 'readme', 'Node 24.0 or later')).toBe(false);
});

it('knows no command of a stack', () => {
  const programs = [...core.stages.flat(), ...core.batch].flatMap(({ expects }) =>
    'command' in expects && expects.command ? [expects.command[0]] : [],
  );
  expect(programs).toEqual([]);
});
