import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { signals } from '@dummy-proof/engine';
import { expect, it, onTestFinished } from 'vitest';
import { checkAlerts, noticeOf, readAlerts, usualAlerts } from '../electron/alerts.ts';
import { writeJson } from '../electron/files.ts';

function place(): string {
  const folder = mkdtempSync(join(tmpdir(), 'alerts-'));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 10 }));
  return join(folder, 'alerts.json');
}

it('has a sound for each event the first time, and the notifications', () => {
  expect(readAlerts(place())).toEqual(usualAlerts);
  expect(usualAlerts).toMatchObject({ sounds: true, notices: true });
  expect(signals.every((one) => usualAlerts.events[one])).toBe(true);
});

it('comes back as it was written, and keeps what is readable of a damaged file', () => {
  const file = place();
  const said = { ...usualAlerts, volume: 15, events: { ...usualAlerts.events, turn: false }, notices: false };
  writeJson(file, said);
  expect(readAlerts(file)).toEqual(said);
  writeFileSync(file, JSON.stringify({ sounds: false, volume: 400, events: { done: 'no', blocked: false } }));
  expect(readAlerts(file)).toEqual({
    ...usualAlerts,
    sounds: false,
    events: { ...usualAlerts.events, blocked: false },
  });
  writeFileSync(file, '{ "sounds": f');
  expect(readAlerts(file)).toEqual(usualAlerts);
});

it('refuses a message that is not that', () => {
  expect(checkAlerts(usualAlerts)).toEqual(usualAlerts);
  const { notices: _, ...short } = usualAlerts;
  for (const wrong of [
    undefined,
    short,
    { ...usualAlerts, volume: 101 },
    { ...usualAlerts, volume: 0.5 },
    { ...usualAlerts, sounds: 'yes' },
    { ...usualAlerts, path: '/' },
    { ...usualAlerts, events: { ...usualAlerts.events, other: true } },
    { ...usualAlerts, events: { done: true } },
  ])
    expect(() => checkAlerts(wrong), JSON.stringify(wrong)).toThrow('Not alerts');
});

it('has the system show a project and a sentence, for what waits for the person only', () => {
  expect(noticeOf('en', 'waits', 'Clinic')).toEqual({
    title: 'Clinic',
    body: 'The agent is waiting for an answer.',
    silent: true,
  });
  expect(noticeOf('fr', 'blocked', 'Clinic')?.body).toBe("L'agent est bloqué.");
  for (const signal of ['done', 'turn'] as const) expect(noticeOf('en', signal, 'Clinic')).toBeUndefined();
});
