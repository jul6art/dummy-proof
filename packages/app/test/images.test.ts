import { expect, it, vi } from 'vitest';
import { Images } from '../electron/images.ts';
import { serve } from '../electron/page.ts';

const image = (words: string) => new TextEncoder().encode(words);

it('gives the interface the images it was given a name for, and nothing else', async () => {
  const images = new Images();
  const answer = serve('/nowhere', (name) => images.read(name));
  const png = '\x89PNG\r\n\x1a\n';
  const address = images.add(['clinic', 'home-page/1'], async () => Buffer.from(`${png}One`, 'latin1'));
  expect(address).toMatch(/^drawn\/[\da-f]{64}\.png$/);
  const found = await answer(new Request(`dummy-proof://app/${address}`));
  expect([found.status, Buffer.from(await found.arrayBuffer()).toString('latin1')]).toEqual([
    200,
    `${png}One`,
  ]);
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

it('says what an image is by what it is, and lets none of them do anything', async () => {
  const images = new Images();
  const answer = serve('/nowhere', (name) => images.read(name));
  const said = async (bytes: Uint8Array) => {
    const { headers } = await answer(new Request(`dummy-proof://app/${images.add([], async () => bytes)}`));
    return [headers.get('content-type'), headers.get('content-security-policy')];
  };
  const quiet = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>parent.x = 1</script></svg>';
  expect(await said(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toEqual([
    'image/png',
    quiet,
  ]);
  expect(await said(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toEqual(['image/jpeg', quiet]);
  expect(await said(image(svg))).toEqual(['image/svg+xml', quiet]);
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
