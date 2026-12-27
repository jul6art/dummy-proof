import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { type Channel, channelsIn, readPack, tellAway } from '@dummy-proof/engine';
import { expect, it } from 'vitest';
import { folder } from './helpers/project.ts';

const label = { en: 'A phone', fr: 'Un téléphone' };
const about = 'format: 1\nname: phones\nversion: "1"\nlanguages: [en, fr]\ndescription: { en: a, fr: b }\n';
async function pack(command: unknown, words: unknown = label): Promise<string> {
  const packs = join(await folder(), 'phones');
  await mkdir(packs, { recursive: true });
  await writeFile(join(packs, 'pack.yaml'), about);
  await writeFile(
    join(packs, 'channels.yaml'),
    JSON.stringify({ channels: { phone: { label: words, command } } }),
  );
  return packs;
}

it('comes from a pack: a program that is given the name of the project and a sentence, and nothing else', async () => {
  const command = ['notify', '--title={project}', '{text}'];
  const read = await readPack(await pack(command));
  expect(read.channels).toEqual({ phone: { label, command } });
  // The first pack wins: another one cannot have its program run in the place of this one.
  const other: Channel = { label, command: ['other', '{project}', '{text}'] };
  expect(channelsIn([read, { channels: { phone: other, chat: other } }])).toEqual({
    phone: { label, command },
    chat: other,
  });
  // Its arguments are only words, for a script too.
  const script = ['sh', '-c', 'notify "$1" "$2"', '--', '{project}', '{text}'];
  expect((await readPack(await pack(script))).channels).toEqual({ phone: { label, command: script } });
  for (const wrong of [
    undefined,
    'notify {project} {text}',
    ['notify', '{text}'],
    ['notify', '{project}'],
    ['{project}', '{text}', '{project}'],
    ['notify', '{project}', '{text}', '{question}'],
    // There, a name is a piece of a program.
    ['sh', '-c', 'notify {project} {text}'],
    ['/usr/bin/env', 'bash', '-lc', 'notify "{project}" "{text}"'],
    ['node', '-e', 'notify("{project}", "{text}")'],
    ['cmd.exe', '/c', 'notify', '{project}', '{text}'],
  ])
    await expect(readPack(await pack(wrong))).rejects.toThrow('the channel phone');
  await expect(readPack(await pack(command, { en: 'A phone' }))).rejects.toThrow('the channel phone');
});

it('runs out of the project, whose settings could send it somewhere else', async () => {
  const file = join(await folder(), 'at.txt');
  const code = `require('node:fs').writeFileSync(${JSON.stringify(file)}, process.cwd())`;
  const command = [process.execPath, '-e', code, '--', '{project}', '{text}'];
  await tellAway(command, { project: 'clinic', text: 'It waits.' }, process.env);
  expect(await readFile(file, 'utf8')).toBe(await realpath(homedir()));
});

it('gives both as they are, without a shell, and says whether the program did it', async () => {
  const root = await folder();
  const file = join(root, 'said.json');
  const tell = async (project: string, exitCode = 0) => {
    const code = `require('node:fs').writeFileSync(${JSON.stringify(file)}, JSON.stringify(process.argv.slice(1))); process.exitCode = ${exitCode}`;
    const command = [process.execPath, '-e', code, '--', '{project}', 'to={project}: {text}'];
    const isSent = await tellAway(command, { project, text: 'It waits.' }, process.env);
    return [isSent, ...JSON.parse(await readFile(file, 'utf8'))];
  };
  expect(await tell('clinic')).toEqual([true, 'clinic', 'to=clinic: It waits.']);
  expect(await tell('$(id) "{text}" $&')).toEqual([
    true,
    '$(id) "{text}" $&',
    'to=$(id) "{text}" $&: It waits.',
  ]);
  // At the start of an argument, a name is no option.
  expect(await tell('--exec=rm')).toEqual([true, 'exec=rm', 'to=--exec=rm: It waits.']);
  expect(await tell('clinic', 2)).toEqual([false, 'clinic', 'to=clinic: It waits.']);
  expect(await tellAway([join(root, 'none'), '{project}', '{text}'], { project: 'a', text: 'b' }, {})).toBe(
    false,
  );
});
