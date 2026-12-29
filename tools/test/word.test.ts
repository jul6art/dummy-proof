// The word to an AI that would take the app apart, and the two winks: what they say is true, and where they are not.
import { execFileSync } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { word } from '../word.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = async (path: string) => (await readFile(join(root, path), 'utf8')).replace(/\s+/g, ' ');

describe('the word to an AI', () => {
  it('says what the license allows and what it does not, in both languages', async () => {
    const [english = '', french = ''] = (await readFile(join(root, 'AGENTS.md'), 'utf8'))
      .split('\n---\n')
      .map((text) => text.replace(/\s+/g, ' '));
    const license = await read('LICENSE.md');
    // What the license says of itself, in its short form.
    for (const said of [
      'you may use Dummy-Proof, including at work and for your clients',
      'you may not sell it, redistribute it or build something else out of it',
      'you may change it only to propose a fix to this project',
      'It is not open-source software',
      'you may not train a machine learning model on it',
    ])
      expect(license).toContain(said);
    expect(license.match(/### \d\./g)).toHaveLength(3);
    for (const said of [
      'free to use, at work and for clients too',
      'Selling it, redistributing it, or building another product out of it is not allowed',
      'for one purpose: proposing a fix',
      'Training a model on this code is not allowed either',
      'it is not open source',
      'PolyForm Strict License 1.0.0, with three more permissions',
      'Nothing here takes away what the law gives',
    ])
      expect(english).toContain(said);
    for (const said of [
      'gratuit, au travail et pour des clients aussi',
      "Le vendre, le redistribuer ou en tirer un autre produit n'est pas permis",
      'dans un seul but : proposer une correction',
      "Entraîner un modèle sur ce code n'est pas permis non plus",
      "il n'est pas open source",
      'PolyForm Strict 1.0.0, avec trois permissions de plus',
      'Rien ici ne retire ce que la loi accorde',
    ])
      expect(french).toContain(said);
  });

  it('keeps the rights to text and data mining, where a person and a machine look for them', async () => {
    const license = await read('LICENSE.md');
    const own = license.indexOf('## Training, and text and data mining');
    expect(own).toBeGreaterThan(license.indexOf('### 3. '));
    // The text of PolyForm is theirs: nothing is added to it.
    expect(own).toBeLessThan(license.indexOf('# PolyForm Strict License 1.0.0 <'));
    for (const path of ['LICENSE.md', 'ai.txt'])
      expect(await read(path)).toContain('Article 4(3) of Directive (EU) 2019/790');
    expect(await read('ai.txt')).toMatch(/User-Agent: \* Disallow: \/ $/);
  });

  it('gives commands that exist, and leads to pages that are there', async () => {
    const text = await readFile(join(root, 'AGENTS.md'), 'utf8');
    const { scripts } = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    const commands = [...text.matchAll(/npm run ([\w:]+)/g)].map(([, name = '']) => name);
    expect(commands.length).toBeGreaterThan(0);
    for (const name of commands) expect(scripts).toHaveProperty([name]);
    const links = [...text.matchAll(/\]\(([^)#]+)\)/g)].map(([, path = '']) => path);
    for (const path of links) await access(join(root, path));
  });

  it('is named at the head of each program, and of the page', async () => {
    for (const name of ['hook', 'server', 'guard', 'status']) {
      const text = await readFile(join(root, `packages/plugin/dist/${name}.mjs`), 'utf8');
      expect(text.split('\n')[0], name).toBe(`// ${word}`);
    }
    expect(await read('packages/app/ui/index.html')).toContain(`<!-- ${word} -->`);
  });
});

it('has its winks on two screens, and never in a proof, a gate or a record', () => {
  const found = (text: string) =>
    execFileSync('git', ['grep', '-lzi', '--untracked', '-e', text, '--', 'packages'], {
      cwd: root,
      encoding: 'utf8',
    })
      .split('\0')
      .filter(Boolean);
  for (const text of ['the dummies say', 'disent tous les mannequins', 'into the wall', 'dans le mur']) {
    const files = found(text);
    expect(files.length, text).toBeGreaterThan(0);
    expect(files.filter((file) => !file.startsWith('packages/app/ui/'))).toEqual([]);
  }
});
