import { expect, it } from 'vitest';
import { notOpened, pilotsIn } from '../electron/start.ts';

it('knows the options that let another program press its buttons', () => {
  const started = (...options: string[]) => pilotsIn((option) => options.includes(option));
  expect(started('lang', 'user-data-dir', 'mute-audio')).toEqual([]);
  expect(started('lang', 'remote-debugging-port')).toEqual(['remote-debugging-port']);
  expect(started('renderer-cmd-prefix', 'remote-debugging-pipe')).toEqual([
    'remote-debugging-pipe',
    'renderer-cmd-prefix',
  ]);
});

it('says why it did not open, in the language of the person', () => {
  const options = ['remote-debugging-port', 'gpu-launcher'];
  const [en, fr] = [notOpened('en', options), notOpened('fr', options)];
  for (const { why } of [en, fr]) expect(why).toContain('--remote-debugging-port, --gpu-launcher');
  expect(en.why).toContain('sign in your place');
  expect(fr.why).toContain('signer à votre place');
  expect(en.title).not.toBe(fr.title);
});
