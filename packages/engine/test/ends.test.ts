// On Windows, git writes the ends of lines of that system in every text that it puts back, unless it is told otherwise.
import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gateOf, noteStrays, outputOf, type Project, prove } from '@dummy-proof/engine';
import { fillIdentity } from '@dummy-proof/engine/person';
import { expect, it } from 'vitest';
import { box, file, put, start, text } from './helpers/project.ts';
import { repository, script } from './helpers/repository.ts';

const stage = { stage: 0 };

/** A project whose files are in a commit, when its stage starts. */
async function kept(files: Record<string, string>): Promise<Project> {
  const project = await repository({ brief: { type: 'file', path: 'ready.md' } });
  for (const [name, content] of Object.entries(files)) await writeFile(join(project.root, name), content);
  await rm(file(project, 'proofs/raw/reference.json'), { force: true });
  expect(await noteStrays(project)).toEqual([]);
  return project;
}

it.each([
  ['a text', '# é\n\nA text\n', '# é\r\n\r\nA text\r\n', false],
  // Git writes the same end everywhere. Alone, another one can be in a value, where a program reads it.
  ['one line of it', 'a\nb\n', 'a\r\nb\n', true],
  ['all of its lines but the first one', '\na\n', '\na\r\n', true],
  // Another system than Windows would look for a program that has the end of the line in its name.
  ['a script', '#!/bin/sh\nls\n', '#!/bin/sh\r\nls\r\n', process.platform !== 'win32'],
  ['a word of it', 'one\n', 'two\r\n', true],
  // What git takes for no text is never changed by it.
  ['a file with an empty byte', 'a\0b\n', 'a\0b\r\n', true],
  ['a file with an end that is alone', 'a\rb\n', 'a\rb\r\n', true],
  ['a file with signs that nobody types', `${'\x01'.repeat(200)}\n`, `${'\x01'.repeat(200)}\r\n`, true],
])('is seen to change, or not, by more than its ends of lines: %s', async (_, before, after, isStray) => {
  const project = await kept({ 'code/b.txt': before });
  await writeFile(join(project.root, 'code/b.txt'), after);
  expect((await gateOf(project, stage)).strays).toEqual(isStray ? ['code/b.txt'] : []);
});

it('keeps the ends of lines of a file that the engine writes again', async () => {
  const project = await start('repository', [box('one')]);
  const sheet = 'project.yaml';
  const before = await text(project, sheet);
  await put(project, sheet, before.replaceAll('\n', '\r\n'));
  await fillIdentity(project, {});
  expect(await text(project, sheet)).toBe(before.replaceAll('\n', '\r\n'));
  await fillIdentity(project, { conversation: 'fr' });
  const after = await text(project, sheet);
  expect(after).toContain('conversation: fr\r\n');
  expect(after).not.toMatch(/[^\r]\n/);
});

it('finds a line in what a command printed, and gives it back as it was', async () => {
  const command = script("process.stdout.write('12 tests\\r\\nall good\\r\\n')");
  const project = await repository({ it: { type: 'command', command, prints: '^12 tests$' } });
  expect(await prove(project, stage, 'it')).toMatchObject({ passed: true });
  expect(await outputOf(project, stage, 'it')).toBe('12 tests\r\nall good\r\n');
});
