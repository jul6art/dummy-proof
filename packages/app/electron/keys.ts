// The key that signs what the person does. The system locks its file, and the app gives it to no other program. How well it
// is locked depends on the system: on macOS, from the other programs of the person too. On Windows, from the other people of
// the computer alone, and on Linux, as its keyring does.
import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  type KeyObject,
  sign as signWith,
} from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Keys } from '@dummy-proof/engine';
import type { KeyState } from './api.ts';
import { replace } from './files.ts';

/** What the system does for the app: the keychain, or what stands for it. */
export interface Vault {
  isThere(): Promise<boolean>;
  lock(text: string): Promise<Buffer>;
  /** `isOld`: it is to be locked again. */
  open(locked: Buffer): Promise<{ text: string; isOld: boolean }>;
}

/** The two keys: the plugin has only the first one. */
export type OwnKeys = Keys & Required<Pick<Keys, 'sign'>>;

const keysOf = (secret: KeyObject): OwnKeys => ({
  key: String(createPublicKey(secret).export({ format: 'jwk' }).x),
  sign: (text) => signWith(null, Buffer.from(text), secret).toString('base64url'),
});

const make = (): KeyObject => generateKeyPairSync('ed25519').privateKey;

async function keep(file: string, vault: Vault, secret: KeyObject): Promise<void> {
  const text = secret.export({ format: 'der', type: 'pkcs8' }).toString('base64');
  const locked = await vault.lock(text);
  const draft = `${file}.new`;
  writeFileSync(draft, locked, { mode: 0o600 });
  replace(draft, file);
}

/**
 * The keys of this installation, made the first time. When the system does not open the ones that are there, or keeps
 * nothing, they last as long as the app is open: the file stays as it is, for the day when it opens again. `heads`: where the
 * app keeps how far it went in each project. It is signed too, so it is for the keys that stay.
 */
export async function keysIn(
  { file, heads }: { file: string; heads: string },
  vault: Vault,
): Promise<{ keys: OwnKeys; keyIs: KeyState }> {
  try {
    if (!(await vault.isThere())) return { keys: keysOf(make()), keyIs: 'not-kept' };
    if (!existsSync(file)) {
      const secret = make();
      await keep(file, vault, secret);
      return { keys: { ...keysOf(secret), heads }, keyIs: 'kept' };
    }
    const { text, isOld } = await vault.open(readFileSync(file));
    const secret = createPrivateKey({ key: Buffer.from(text, 'base64'), format: 'der', type: 'pkcs8' });
    if (isOld) await keep(file, vault, secret).catch(console.error);
    return { keys: { ...keysOf(secret), heads }, keyIs: 'kept' };
  } catch (error) {
    console.error(error);
    return { keys: keysOf(make()), keyIs: existsSync(file) ? 'closed' : 'not-kept' };
  }
}
