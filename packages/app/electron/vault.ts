// The keychain of the system, for the one key of the app. This is the only file that speaks to it: what it opens is what
// this app has locked, and nothing of the agent or of another program is there to be read.
import { safeStorage } from 'electron';
import type { Vault } from './keys.ts';

export const vault: Vault = {
  // Without a keyring, Linux would lock it with a word that everybody knows: it is better not kept.
  isThere: async () =>
    (await safeStorage.isAsyncEncryptionAvailable()) &&
    (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
  lock: (text) => safeStorage.encryptStringAsync(text),
  open: async (locked) => {
    const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(locked);
    return { text: result, isOld: shouldReEncrypt };
  },
};
