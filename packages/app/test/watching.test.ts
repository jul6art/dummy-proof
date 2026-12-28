// A system that tells nothing of what is written as somebody starts to look, as macOS does now and then.
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProject } from '@dummy-proof/engine';
import { expect, it, onTestFinished, vi } from 'vitest';
import { Workspaces } from '../electron/workspaces.ts';
import { patience } from './patience.ts';

vi.mock('node:fs', async (original) => ({
  ...(await original<typeof import('node:fs')>()),
  watch: () => Object.assign(new EventEmitter(), { close: () => {} }),
}));

const core = fileURLToPath(new URL('../../pack-core', import.meta.url));

it('reads a project once more after it starts to follow it, unless it was left', async () => {
  const work = realpathSync.native(mkdtempSync(join(tmpdir(), 'watching-')));
  onTestFinished(() => rmSync(work, { recursive: true, force: true, maxRetries: 10 }));
  const [kept, left] = [join(work, 'clinic'), join(work, 'stock')];
  const expects = { type: 'file' as const, path: 'docs/history.md' };
  const checklist = [{ id: 'brief', label: 'The brief', expects }];
  const changed = vi.fn<(path: string) => void>();
  const workspaces = new Workspaces(join(work, 'agreements.json'), { core, packs: work }, changed);
  for (const path of [left, kept]) {
    mkdirSync(path);
    await createProject(path, { documents: 'repository', checklist });
  }
  for (const path of [left, kept]) await workspaces.checklist(path);
  workspaces.leave(left);
  // A slow computer can have read it before it was left.
  changed.mockClear();
  await vi.waitFor(() => expect(changed).toHaveBeenCalled(), { timeout: 10_000 * patience, interval: 50 });
  expect(changed.mock.calls).toEqual([[kept]]);
  workspaces.leave(kept);
});
