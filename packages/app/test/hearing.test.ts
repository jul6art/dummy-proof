import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Hearing, hearing } from '../electron/hearing.ts';

const path = '/projects/clinic';

/** An agent that has something to do, and what of Dummy-Proof has answered it. */
function place() {
  const answered = { hooks: false, server: false };
  const unheard = vi.fn();
  const heard = vi.fn(async (): Promise<typeof answered | undefined> => ({ ...answered }));
  const hasWorked = vi.fn((): boolean | undefined => undefined);
  const its = new Hearing(heard, unheard, hasWorked);
  return { answered, heard, unheard, hasWorked, its };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('says that the hooks do not run, a while after the server has answered', async () => {
  const { answered, unheard, its } = place();
  its.listen(path);
  await vi.advanceTimersByTimeAsync(20_000);
  // It is still on its way: nothing of it has answered.
  expect(unheard).not.toHaveBeenCalled();
  answered.server = true;
  await vi.advanceTimersByTimeAsync(hearing.every + hearing.afterServer - 1);
  expect(unheard).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(unheard).toHaveBeenCalledExactlyOnceWith(path);
  await vi.advanceTimersByTimeAsync(5 * hearing.atAll);
  expect(unheard).toHaveBeenCalledOnce();
});

it('says nothing of an agent that has not worked yet, by its own words, and hears it once it works', async () => {
  const { answered, unheard, hasWorked, its } = place();
  answered.server = true;
  hasWorked.mockReturnValue(false);
  // A question that it asks as it starts, or one of its own menus.
  its.listen(path);
  await vi.advanceTimersByTimeAsync(2 * hearing.atAll);
  expect(unheard).not.toHaveBeenCalled();
  hasWorked.mockReturnValue(true);
  its.listen(path);
  await vi.advanceTimersByTimeAsync(hearing.every + hearing.afterServer);
  expect(unheard).toHaveBeenCalledExactlyOnceWith(path);
});

it('does not wait for ever for a server that never answers', async () => {
  const { unheard, its } = place();
  its.listen(path);
  await vi.advanceTimersByTimeAsync(hearing.atAll);
  expect(unheard).toHaveBeenCalledExactlyOnceWith(path);
});

it('says nothing of the hooks that are heard, however late', async () => {
  const { answered, unheard, its } = place();
  its.listen(path);
  answered.server = true;
  await vi.advanceTimersByTimeAsync(hearing.afterServer);
  answered.hooks = true;
  await vi.advanceTimersByTimeAsync(5 * hearing.atAll);
  expect(unheard).not.toHaveBeenCalled();
});

it('is not put off by what the person types meanwhile', async () => {
  const { answered, heard, unheard, its } = place();
  answered.server = true;
  its.listen(path);
  for (let i = 0; i < 5; i++) {
    await vi.advanceTimersByTimeAsync(hearing.every);
    its.listen(path);
  }
  expect(unheard).toHaveBeenCalledExactlyOnceWith(path);
  expect(heard).toHaveBeenCalledWith(path, undefined);
});

it('waits for the hooks of the message that the app has typed, and not of the ones before', async () => {
  vi.setSystemTime('2026-12-27T10:00:00.000Z');
  const { heard, its } = place();
  its.listen(path);
  await vi.advanceTimersByTimeAsync(1_000);
  its.listenAfter(path);
  await vi.advanceTimersByTimeAsync(hearing.every);
  expect(heard.mock.calls).toEqual([[path, '2026-12-27T10:00:01.000Z']]);
});

it('says nothing of a project that cannot be read, nor of an agent that was replaced', async () => {
  const { answered, heard, unheard, its } = place();
  answered.server = true;
  heard.mockResolvedValue(undefined);
  its.listen(path);
  await vi.advanceTimersByTimeAsync(2 * hearing.atAll);
  expect(unheard).not.toHaveBeenCalled();
  heard.mockResolvedValue(answered);
  its.forget(path);
  await vi.advanceTimersByTimeAsync(2 * hearing.atAll);
  expect(unheard).not.toHaveBeenCalled();
});

it('says nothing of an agent that is replaced while it looks', async () => {
  const unheard = vi.fn();
  let tell = (_: { hooks: boolean; server: boolean }) => {};
  const its = new Hearing(() => new Promise((done) => (tell = done)), unheard);
  its.listen(path);
  await vi.advanceTimersByTimeAsync(hearing.atAll);
  its.forget(path);
  tell({ hooks: false, server: true });
  await vi.advanceTimersByTimeAsync(0);
  expect(unheard).not.toHaveBeenCalled();
});
