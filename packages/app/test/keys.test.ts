import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isSignedBy } from '@dummy-proof/engine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { keysIn, type Vault } from '../electron/keys.ts';

let folder: string;
let file: string;
let heads: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'keys-'));
  [file, heads] = [join(folder, 'person.key'), join(folder, 'heads.json')];
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true, maxRetries: 10 });
  vi.restoreAllMocks();
});

/** A keychain that turns each letter over. */
const turned = (from: Buffer) => Buffer.from(from.map((byte) => byte ^ 0x5a));
const vault: Vault = {
  isThere: async () => true,
  lock: async (text) => turned(Buffer.from(text)),
  open: async (locked) => ({ text: turned(locked).toString(), isOld: false }),
};
const signed = ({ key, sign }: { key: string; sign: (text: string) => string }) => {
  const line = { act: 'waive', key };
  return { ...line, signature: sign(JSON.stringify(line)) };
};

it('makes the keys once, and has the system keep the one that signs', async () => {
  const first = await keysIn({ file, heads }, vault);
  const again = await keysIn({ file, heads }, vault);
  expect(first.keyIs).toBe('kept');
  expect([first, again].map(({ keys }) => keys.heads)).toEqual([heads, heads]);
  expect(again.keys.key).toBe(first.keys.key);
  expect(isSignedBy(signed(again.keys), first.keys.key)).toBe(true);
  const kept = readFileSync(file);
  const { text } = await vault.open(kept);
  expect(kept.includes(text)).toBe(false);
  expect(kept.includes(Buffer.from(text, 'base64'))).toBe(false);
  if (process.platform !== 'win32') expect(statSync(file).mode & 0o077).toBe(0);
});

it('has other keys for as long as it is open when the system does not give them, and loses nothing', async () => {
  const { keys } = await keysIn({ file, heads }, vault);
  const before = readFileSync(file);
  const closed = { ...vault, open: async () => Promise.reject(new Error('The person said no')) };
  for (const [one, keyIs] of [
    [closed, 'closed'],
    [{ ...vault, isThere: async () => false }, 'not-kept'],
  ] as const) {
    const other = await keysIn({ file, heads }, one);
    expect(other.keyIs).toBe(keyIs);
    expect(other.keys.key).not.toBe(keys.key);
    // They would write over what the ones that stay have signed.
    expect(other.keys).not.toHaveProperty('heads');
    expect(isSignedBy(signed(other.keys), other.keys.key)).toBe(true);
    expect(readFileSync(file)).toEqual(before);
  }
  expect((await keysIn({ file, heads }, vault)).keys.key).toBe(keys.key);
  writeFileSync(file, 'Something else');
  expect((await keysIn({ file, heads }, vault)).keyIs).toBe('closed');
  expect(readFileSync(file, 'utf8')).toBe('Something else');
});

it('locks them again when the system asks for it', async () => {
  const { keys } = await keysIn({ file, heads }, vault);
  const lock = vi.fn(vault.lock);
  const old = {
    ...vault,
    lock,
    open: async (locked: Buffer) => ({ ...(await vault.open(locked)), isOld: true }),
  };
  expect((await keysIn({ file, heads }, old)).keys.key).toBe(keys.key);
  expect(lock).toHaveBeenCalledOnce();
});
