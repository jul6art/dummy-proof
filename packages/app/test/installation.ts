import { generateKeyPairSync, sign } from 'node:crypto';
import type { Keys } from '@dummy-proof/engine';

/** The keys of an app, without the ones of the system. */
export function installation(): Keys {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return {
    key: String(publicKey.export({ format: 'jwk' }).x),
    sign: (text) => sign(null, Buffer.from(text), privateKey).toString('base64url'),
  };
}
