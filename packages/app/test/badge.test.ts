import { expect, it, vi } from 'vitest';
import { Badge, badgeText, placeOf } from '../electron/badge.ts';
import { numbers } from '../electron/numbers.ts';

it('is the sum of what waits in each project, and is shown when it is another number', async () => {
  const waiting: Record<string, number> = { a: 2, b: 0 };
  const show = vi.fn();
  const badge = new Badge(async (path) => waiting[path] ?? 0, show);
  await badge.look('b');
  expect(show).not.toHaveBeenCalled();
  await badge.look('a');
  waiting.b = 1;
  await badge.look('b');
  await badge.look('a');
  expect(show.mock.calls).toEqual([[2], [3]]);
  // They answered it all: there is no number any more.
  Object.assign(waiting, { a: 0, b: 0 });
  await Promise.all([badge.look('a'), badge.look('b')]);
  expect(show.mock.lastCall).toEqual([0]);
});

it('reads a project once at a time, and once more for all that changed meanwhile', async () => {
  let now = 1;
  const release: (() => void)[] = [];
  const count = vi.fn(async () => {
    const seen = now;
    await new Promise<void>((done) => release.push(done));
    return seen;
  });
  const show = vi.fn();
  const badge = new Badge(count, show);
  const first = badge.look('a');
  now = 4;
  await badge.look('a');
  await badge.look('a');
  expect(count).toHaveBeenCalledOnce();
  release[0]?.();
  await vi.waitFor(() => expect(release).toHaveLength(2));
  release[1]?.();
  await first;
  expect(count).toHaveBeenCalledTimes(2);
  expect(show.mock.lastCall).toEqual([4]);
});

it('counts nothing in a project that cannot be read, and still reads the others', async () => {
  const show = vi.fn();
  const badge = new Badge(async (path) => (path === 'gone' ? Promise.reject(new Error('Gone')) : 1), show);
  await badge.look('gone');
  await badge.look('a');
  expect(show.mock.calls).toEqual([[1]]);
});

it('has an image for each number, and words for the ones who do not see it', () => {
  expect(placeOf(1)).toMatchObject({ x: 0 });
  expect(placeOf(9)).toMatchObject({ x: 256 });
  expect(placeOf(10)).toMatchObject({ x: 288 });
  expect(placeOf(120)).toMatchObject({ x: 288 });
  const strip = Buffer.from(numbers, 'base64');
  expect([strip.readUInt32BE(16), strip.readUInt32BE(20)]).toEqual([320, 32]);
  expect(badgeText('en', 1)).toBe('1 thing waits for you');
  expect(badgeText('fr', 12)).toBe('12 choses vous attendent');
});
