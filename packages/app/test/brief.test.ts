import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { piecesOf } from '../electron/brief.ts';

async function given(name: string, content: string | Uint8Array): Promise<string> {
  const folder = await mkdtemp(join(tmpdir(), 'brief-'));
  onTestFinished(() => rm(folder, { recursive: true, force: true, maxRetries: 10 }));
  await writeFile(join(folder, name), content);
  return join(folder, name);
}

it('takes the words and the file to the last character, and says where each one comes from', async () => {
  const text = '\ufeff# Une clinique\r\n\r\n« réserver » 🙂  \n\n';
  const file = await given('mon brief.md', text);
  expect(await piecesOf('  An idea\n', file, 'en')).toEqual([
    { from: 'Typed on the launch screen', text: '  An idea\n' },
    { from: 'mon brief.md', text },
  ]);
  expect(await piecesOf('Une idée', undefined, 'fr')).toEqual([
    { from: "Saisi sur l'écran de lancement", text: 'Une idée' },
  ]);
});

it('takes a PDF as it is, byte for byte', async () => {
  const pdf = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0x2d, 0xff, 0x00, 0xfe);
  const [piece] = (await piecesOf('', await given('brief.pdf', pdf), 'en')) ?? [];
  expect(piece?.from).toBe('brief.pdf');
  expect(Buffer.from(piece?.text as Uint8Array).equals(pdf)).toBe(true);
});

it('takes nothing where there is nothing', async () => {
  expect(await piecesOf(' \n', undefined, 'en')).toEqual([]);
  expect(await piecesOf('', await given('empty.md', '\n'), 'en')).toEqual([]);
});

it('says when the file is not a text, or is too long to be read again', async () => {
  for (const content of [Uint8Array.of(0x25, 0x50, 0xff, 0xfe), 'a\0b', 'a'.repeat(900_001)]) {
    expect(await piecesOf('An idea', await given('brief.docx', content), 'en')).toBeUndefined();
  }
  // Its name does not make it one.
  expect(await piecesOf('', await given('a.pdf', Uint8Array.of(0xff, 0xfe)), 'en')).toBeUndefined();
  await expect(piecesOf('An idea', join(tmpdir(), 'nowhere.md'), 'en')).rejects.toThrow();
});
