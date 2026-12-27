import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Hearing, hearing } from '../electron/hearing.ts';

const path = '/projects/clinic';

/** An agent that has something to do, and what of Dummy-Proof has answered it. */
function place() {
  const answered = { hooks: false, server: false };
  const unheard = vi.fn();
  const its = new Hearing(async () => ({ ...answered }), unheard);
  return { answered, unheard, its };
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

it('counts again when it is given something else to do, and not at all for an agent that was replaced', async () => {
  const { answered, unheard, its } = place();
  answered.server = true;
  its.listen(path);
  await vi.advanceTimersByTimeAsync(hearing.afterServer);
  its.listen(path);
  await vi.advanceTimersByTimeAsync(hearing.afterServer);
  expect(unheard).not.toHaveBeenCalled();
  its.forget(path);
  await vi.advanceTimersByTimeAsync(5 * hearing.atAll);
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
