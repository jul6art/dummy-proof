import { appendFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { addressOf, askPreview, createProject, type Project, previewSince } from '@dummy-proof/engine';
import { beforeEach, describe, expect, it } from 'vitest';
import { box, folder } from './helpers/project.ts';

describe('the address of a page', () => {
  it.each([
    ['http://localhost:3000/slots', 'http://localhost:3000/slots'],
    ['  https://clinic.localhost/appointments ', 'https://clinic.localhost/appointments'],
    ['localhost:3000', 'http://localhost:3000/'],
    ['clinic.localhost/slots?day=2', 'http://clinic.localhost/slots?day=2'],
    ['127.0.0.1:8080/x', 'http://127.0.0.1:8080/x'],
    ['[::1]:8080', 'http://[::1]:8080/'],
    ['example.org:8080/a', 'https://example.org:8080/a'],
    ['example.org', 'https://example.org/'],
  ])('reads %s', (given, address) => {
    expect(addressOf(given)).toBe(address);
  });

  it.each([
    'file:///etc/hosts',
    'javascript:alert(1)',
    'JavaScript:alert(1)',
    'data:text/html,x',
    'blob:https://example.org/1',
    'dummy-proof://app/index.html',
    'about:blank',
    'mailto:someone',
    'https:',
    'two words',
    '',
    undefined,
    { address: 'https://example.org' },
    `https://example.org/${'a'.repeat(3_000)}`,
  ])('refuses %s', (given) => {
    expect(() => addressOf(given)).toThrow('Not the address of a page');
  });

  it('refuses the ones that carry a name or a password', () => {
    expect(() => addressOf('https://jane:word@example.org/')).toThrow('a name or a password');
  });
});

describe('a page that the agent asks for', () => {
  let project: Project;
  beforeEach(async () => {
    project = await createProject(await folder(), { documents: 'local', checklist: [box('a')] });
  });
  const journal = () => join(project.root, '.dummy-proof/journal.jsonl');

  it('is written in the journal, where the app reads the last one', async () => {
    await askPreview(project, 'http://localhost:3000/a');
    expect(await askPreview(project, 'localhost:3000/b')).toEqual({ address: 'http://localhost:3000/b' });
    expect(await previewSince(project, 0)).toBe('http://localhost:3000/b');
    const until = (await readFile(journal(), 'utf8')).trim().split('\n').length;
    expect(await previewSince(project, until)).toBeUndefined();
  });

  it('is never one of this machine, nor one with a key in it', async () => {
    for (const address of ['file:///etc/hosts', 'javascript:alert(1)'])
      await expect(askPreview(project, address)).rejects.toThrow('Not the address of a page');
    // In two pieces: it is not one, and looks like it.
    const key = ['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_');
    await expect(askPreview(project, `https://example.org/?token=${key}`)).rejects.toThrow('holds a key');
    expect(await previewSince(project, 0)).toBeUndefined();
  });

  it('is not believed when something else wrote it', async () => {
    await appendFile(journal(), `${JSON.stringify({ event: 'preview', address: 'file:///etc/hosts' })}\n`);
    expect(await previewSince(project, 0)).toBeUndefined();
  });
});
