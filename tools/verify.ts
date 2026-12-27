// Whether a delivery record is as the person signed it. For the one who gets it: this file alone, Node, and the folder of
// the record. It needs neither the project nor the app, and nothing leaves the computer.
//
//   node tools/verify.ts <folder> [key]
//
// It ends with 0 when the person signed it, 1 when it is not as it was signed, and 3 when no key was given to say who did.
import { createHash, createPublicKey, verify } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const signatures = 'signatures.json';
type Line = Record<string, unknown>;

function isSigned(line: Line, key: string): boolean {
  const { signature, ...said } = line;
  if (typeof signature !== 'string' || said.key !== key) return false;
  try {
    const from = createPublicKey({ key: { kty: 'OKP', crv: 'Ed25519', x: key }, format: 'jwk' });
    return verify(null, Buffer.from(JSON.stringify(said)), from, Buffer.from(signature, 'base64url'));
  } catch {
    return false;
  }
}

const isLine = (value: unknown): value is Line =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export interface Verdict {
  isGood: boolean;
  lines: string[];
}

/** `expected`: the key that the person gave. Without it, anybody can have signed. */
export function verdictOn(folder: string, expected?: string): Verdict {
  const bad = (...lines: string[]): Verdict => ({ isGood: false, lines });
  let said: unknown;
  try {
    said = JSON.parse(readFileSync(join(folder, signatures), 'utf8'));
  } catch {
    return bad(`There is no ${signatures} to read in this folder: the record is not signed.`);
  }
  if (!isLine(said) || typeof said.key !== 'string' || !isLine(said.files) || !Array.isArray(said.acts))
    return bad(`${signatures} is not the one of a record.`);
  const { key, files, acts, project } = said;
  if (expected !== undefined && expected !== key)
    return bad(`Signed with another key than the one you gave: ${JSON.stringify(key)}.`);
  if (!isSigned(said, key)) return bad(`${signatures} was changed after it was signed.`);

  const there = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((one) => !one.isDirectory())
    .map((one) => relative(folder, join(one.parentPath, one.name)).split(sep).join('/'))
    .filter((name) => name !== signatures);
  const printOf = (name: string) =>
    createHash('sha256')
      .update(readFileSync(join(folder, name)))
      .digest('hex');
  const wrong = [
    ...Object.keys(files)
      .filter((name) => !there.includes(name))
      .map((name) => `Missing: ${JSON.stringify(name)}`),
    ...there
      .filter((name) => !Object.hasOwn(files, name))
      .map((name) => `Not in the record: ${JSON.stringify(name)}`),
    ...there
      .filter((name) => Object.hasOwn(files, name) && files[name] !== printOf(name))
      .map((name) => `Changed: ${JSON.stringify(name)}`),
  ];
  if (wrong.length > 0) return bad(...wrong);

  // One by one, as they did them. What comes from another computer is there because they took it on.
  const all = acts.filter(isLine);
  const own = all.filter((line) => line.project === project && isSigned(line, key));
  const others = all.length - own.length;
  return {
    isGood: true,
    lines: [
      expected === undefined
        ? 'The record is whole. Nothing here says who signed it.'
        : 'The record is as the person signed it.',
      `Its ${there.length} files, on ${String(said.at)}, for the commit ${String(said.commit ?? '(none)')}.`,
      `What the person did: ${own.length} signed at the time${others > 0 ? `, ${others} from elsewhere, that they took on` : ''}.`,
      expected === undefined
        ? `The key is ${key}. Ask the person for theirs, by another way: anybody can sign with a key of their own.`
        : 'The key is the one you gave.',
    ],
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const [folder, key] = process.argv.slice(2);
  if (!folder) {
    console.error('node tools/verify.ts <folder of the record> [key of the person]');
    process.exit(2);
  }
  const { isGood, lines } = verdictOn(folder, key);
  for (const line of lines) console.log(line);
  // Without the key of the person, a record that somebody else made is as whole as theirs.
  process.exit(!isGood ? 1 : key === undefined ? 3 : 0);
}
