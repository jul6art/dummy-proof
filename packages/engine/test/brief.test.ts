import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gateOf, noteStrays, type Project, refusalToWrite } from '@dummy-proof/engine';
import { keepBrief } from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { put, start, text } from './helpers/project.ts';
import { git } from './helpers/repository.ts';

const history = (project: Project) => readFile(join(project.root, 'docs/history.md'), 'utf8');

describe('the brief', () => {
  const pieces = [
    {
      from: 'Typed on the launch screen',
      text: 'Une clinique — « réserver » 🙂\r\n\r\n# Not a title of ours\n  \n',
    },
    {
      from: 'notes.md',
      text: `See https://example.com/design <script>alert(1)</script>\n\n\n${'long '.repeat(9)}`,
    },
  ];

  it('is kept as it was given, each piece with where it comes from and its day', async () => {
    const project = await start();
    await keepBrief(project, pieces);
    const kept = await history(project);
    const day = new Date().toISOString().slice(0, 10);
    for (const { from, text } of pieces) {
      const print = createHash('sha256').update(text).digest('hex');
      const at = kept.indexOf(`## ${from}\n\n> ${day} · sha256 ${print}\n\n`);
      expect(at).toBeGreaterThan(0);
      const begin = kept.indexOf(print, at) + print.length + 2;
      expect(
        createHash('sha256')
          .update(kept.slice(begin, begin + text.length))
          .digest('hex'),
      ).toBe(print);
    }
    expect(await text(project, 'journal.jsonl')).not.toContain('clinique');
  });

  it('keeps a file that is not a text beside, byte for byte, and out of the hands of the agent', async () => {
    const project = await start();
    git(project, 'init', '-q');
    // The first look of the plugin takes the project as it is.
    await noteStrays(project);
    const pdf = Uint8Array.of(0x25, 0x50, 0x44, 0x46, 0xff, 0x00, 0xfe);
    await keepBrief(project, [...pieces, { from: '../Mon brief (v2).pdf', text: pdf }]);
    const kept = await readFile(join(project.root, 'docs/brief/-Mon brief -v2-.pdf'));
    expect(kept.equals(pdf)).toBe(true);
    const print = createHash('sha256').update(pdf).digest('hex');
    expect(await history(project)).toContain(
      `sha256 ${print}\n\n[../Mon brief (v2).pdf](brief/-Mon%20brief%20-v2-.pdf)\n`,
    );
    expect((await gateOf(project, { stage: 0 })).strays).toEqual([]);
    expect(await refusalToWrite(project, join(project.root, 'docs/brief/-Mon brief -v2-.pdf'))).toBeDefined();
  });

  it('is written once, by the app as by the agent', async () => {
    const project = await start();
    await keepBrief(project, pieces);
    const kept = await history(project);
    await expect(keepBrief(project, [{ from: 'Again', text: 'Another' }])).rejects.toMatchObject({
      code: 'exists',
    });
    expect(await refusalToWrite(project, join(project.root, 'docs/history.md'))).toBeDefined();
    expect(await history(project)).toBe(kept);
  });

  it('is kept to the last sign, even one that says that something was lost before', async () => {
    const project = await start();
    await keepBrief(project, [
      { from: 'an export', text: 'A clinic \ufffd bookings' },
      { from: 'CON.pdf', text: Uint8Array.of(0x25, 0x50) },
    ]);
    expect(await history(project)).toContain('A clinic \ufffd bookings');
    // A name that no file can have on Windows.
    expect(await history(project)).toContain('[CON.pdf](brief/_CON.pdf)');
  });

  it('is a text, at the kickoff', async () => {
    const project = await start();
    for (const wrong of [
      [],
      [{ from: 'a.pdf', text: '%PDF-1.7 \ufffd\0' }],
      [{ from: 'empty.md', text: ' \n' }],
      [{ from: 'an export', text: 'a'.repeat(1024 * 1024) }],
      [{ from: 'two\nlines', text: 'Text' }],
    ]) {
      await expect(keepBrief(project, wrong)).rejects.toMatchObject({ code: 'damaged' });
    }
    await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 0', '"stage": 1'));
    await put(project, 'stages/1.yaml', await text(project, 'stages/0.yaml'));
    await expect(keepBrief(project, pieces)).rejects.toMatchObject({ code: 'not-at-work' });
    await expect(history(project)).rejects.toThrow();
  });
});
