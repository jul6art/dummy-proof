import { expect, it, vi } from 'vitest';
import { Images } from '../electron/images.ts';
import { serve } from '../electron/page.ts';

const image = (words: string) => new TextEncoder().encode(words);

it('gives the interface the images it was given a name for, and nothing else', async () => {
  const images = new Images();
  const answer = serve('/nowhere', (name) => images.read(name));
  const address = images.add(['clinic', 'home-page/1'], async () => image('One'));
  expect(address).toMatch(/^drawn\/[\da-f]{64}\.png$/);
  const found = await answer(new Request(`dummy-proof://app/${address}`));
  expect([found.status, await found.text()]).toEqual([200, 'One']);
  expect(found.headers.get('content-type')).toBe('image/png');
  expect(found.headers.get('cache-control')).toBe('no-store');
  const none = `drawn/${'0'.repeat(64)}.png`;
  const broken = images.add(['broken'], async () => Promise.reject(new Error('Not drawn')));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  for (const other of [none, broken]) {
    expect((await answer(new Request(`dummy-proof://app/${other}`))).status).toBe(404);
  }
  // Another host is not the interface.
  expect((await answer(new Request(`dummy-proof://other/${address}`))).status).toBe(404);
});

it('reads an image each time it is asked for', async () => {
  const images = new Images();
  let words = 'Before';
  const name = images.add(['clinic'], async () => image(words)).slice(6, -4);
  await images.read(name);
  words = 'After';
  expect(await images.read(name)).toEqual(image('After'));
});

it('draws a page once, and again when it failed', async () => {
  const images = new Images();
  const draw = vi.fn(async () => image('Drawn'));
  draw.mockRejectedValueOnce(new Error('Too long'));
  await expect(images.once('a page', draw)).rejects.toThrow('Too long');
  const both = await Promise.all([images.once('a page', draw), images.once('a page', draw)]);
  expect(both).toEqual([image('Drawn'), image('Drawn')]);
  expect(draw).toHaveBeenCalledTimes(2);
  // Kept by its words, and not for ever.
  for (let i = 0; i < 80; i++) await images.once(`page ${i}`, async () => image('Other'));
  await images.once('a page', draw);
  expect(draw).toHaveBeenCalledTimes(3);
});
