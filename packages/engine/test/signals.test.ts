import { note, signalsIn, signalsSince } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { start } from './helpers/project.ts';

const lines = (...events: (string | object)[]) =>
  events.map((one) => (typeof one === 'string' ? { event: one } : (one as Record<string, unknown>)));

it.each([
  ['a stage that is signed', [{ event: 'signed', place: { stage: 2 } }], ['done']],
  ['a box that is signed, which is no end', [{ event: 'signed', place: { stage: 2 }, box: 'specs' }], []],
  ['a batch that is done', [{ event: 'batch', batch: 'base', status: 'done' }], ['done']],
  ['a batch that starts', [{ event: 'batch', batch: 'base', status: 'in-progress' }], []],
  ['the end of a turn', ['session/UserPromptSubmit', 'session/Stop'], ['turn']],
  ['a question', ['asked'], ['waits']],
  ['a permission the agent asks for', ['session/PermissionRequest'], ['waits']],
  ['screens that the app took', [{ event: 'taken', batch: 'base', images: 4 }], ['waits']],
  [
    'a session that ends in the middle of a turn',
    ['session/UserPromptSubmit', 'session/SessionEnd'],
    ['turn'],
  ],
  [
    'a session that ends between two turns',
    ['session/UserPromptSubmit', 'session/Stop', 'session/SessionEnd'],
    ['turn'],
  ],
  [
    'a session that the person stopped',
    ['session/UserPromptSubmit', 'session/Interrupt', 'session/SessionEnd'],
    [],
  ],
  ['an agent that is stuck', ['blocked'], ['blocked']],
  ['an agent stopped by an error of its service', ['session/StopFailure'], ['blocked']],
  ['what the agent does meanwhile', ['ticked', 'refused', 'sent-back', 'session/PostToolBatch'], []],
  // The end of the turn that asks says nothing new.
  ['a question, then the end of its turn', ['asked', 'session/Stop'], ['waits']],
  ['a block, then the end of its turn', ['blocked', 'session/Stop'], ['blocked']],
  [
    'a question that was answered in the middle of a turn',
    ['asked', 'ruled', 'session/Stop'],
    ['waits', 'turn'],
  ],
  [
    'a permission that was given, then the end of the turn',
    ['session/PermissionRequest', 'session/PostToolBatch', 'session/Stop'],
    ['waits', 'turn'],
  ],
  [
    'a question, then another turn',
    ['asked', 'session/Stop', 'session/UserPromptSubmit', 'session/Stop'],
    ['waits', 'turn'],
  ],
])('hears %s', (_, events, expected) => {
  expect(signalsIn(lines(...events), 0)).toEqual(expected);
});

it('tells only what comes after a line, with what was told before it', () => {
  expect(signalsIn(lines('asked', 'session/Stop'), 1)).toEqual([]);
  expect(signalsIn(lines('session/Stop', 'asked'), 1)).toEqual(['waits']);
});

it('goes on from where it was in the journal of a project', async () => {
  const project = await start('repository');
  await note(project, 'Stop');
  const { told, until } = await signalsSince(project);
  expect(told).toEqual([]);
  expect(await signalsSince(project, until)).toEqual({ told: [], until });
  await note(project, 'PermissionRequest');
  expect(await signalsSince(project, until)).toEqual({ told: ['waits'], until: until + 1 });
});
