import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkMessage, messageProposed, proposeMessage } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { start } from './helpers/project.ts';

it('is proposed by the agent, and kept out of what the project shares', async () => {
  const project = await start();
  expect(await messageProposed(project)).toBeUndefined();
  await proposeMessage(project, ' Each slot has a time zone.\n\u001b[201~Check your imports. ');
  expect(await messageProposed(project)).toEqual({
    at: expect.any(String),
    text: 'Each slot has a time zone.\n[201~Check your imports.',
  });
  await proposeMessage(project, 'Another one');
  expect(await messageProposed(project)).toMatchObject({ text: 'Another one' });
});

it('has a few sentences, and no key', async () => {
  const project = await start();
  for (const wrong of ['', ' \n', 3, undefined, 'a'.repeat(2_001)])
    await expect(proposeMessage(project, wrong)).rejects.toMatchObject({ code: 'damaged' });
  const key = `sk-${'a'.repeat(30)}`;
  await expect(proposeMessage(project, `Use ${key}`)).rejects.toMatchObject({ code: 'secret' });
  await expect(proposeMessage(project, `Use ${key}`)).rejects.not.toMatchObject({
    message: expect.stringContaining('sk-'),
  });
  expect(await messageProposed(project)).toBeUndefined();
  expect(checkMessage('a'.repeat(2_000))).toHaveLength(2_000);
  // Somebody else can write in this file.
  await mkdir(join(project.root, '.dummy-proof/proofs/raw'), { recursive: true });
  for (const text of ['{', '{"at":3,"text":"a"}', JSON.stringify({ at: 'now', text: `Use ${key}` })]) {
    await writeFile(join(project.root, '.dummy-proof/proofs/raw/message.json'), text);
    expect(await messageProposed(project)).toBeUndefined();
  }
});
