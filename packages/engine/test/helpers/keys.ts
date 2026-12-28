import { generateKeyPairSync, sign } from 'node:crypto';
import type { Keys } from '@dummy-proof/engine';

/** The keys of an installation, as the app makes them. */
export function installation(): Keys & Required<Pick<Keys, 'sign'>> {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    key: String(publicKey.export({ format: 'jwk' }).x),
    sign: (text) => sign(null, Buffer.from(text), privateKey).toString('base64url'),
  };
}
