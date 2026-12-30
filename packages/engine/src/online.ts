// What a project has of its own to go online. A pack leaves a place for each step, and the identity sheet fills it: the
// engine knows no hosting, and starts nothing that the person has not chosen.
import type { Place } from './checklist.ts';
import type { Expected } from './expected.ts';
import { fieldIn, type IdentityField } from './identity.ts';

/** The stage where the project goes online. */
export const goLive = 6;

/** The files of the deployment, the variables, the deployment, and the site once it is there. */
export type Step = 'files' | 'variables' | 'deployment' | 'site';

const steps: Record<Step, IdentityField> = {
  files: 'deploymentFiles',
  variables: 'variablesCheck',
  deployment: 'deployCommand',
  site: 'siteCheck',
};

export const isStep = (value: unknown): value is Step =>
  typeof value === 'string' && Object.hasOwn(steps, value);

/** Where the images that the person joins to a box are kept. */
export const joinedFolder = (place: Place, box: string): string => `${joinedTo(place)}/${box}`;
/** The ones of all the boxes of a gate. */
export const joinedTo = (place: Place): string =>
  `.dummy-proof/joined/${'batch' in place ? `batches/${place.batch}` : `stages/${place.stage}`}`;

/** What a box expects in this project: a step that the sheet says nothing of is for the person to sign. */
export function ownIn(
  expected: Expected,
  sheet: Record<string, unknown>,
  place: Place,
  box: string,
): Expected {
  if (expected.type === 'signature' && expected.joined)
    return { ...expected, of: [joinedFolder(place, box)] };
  if (expected.type !== 'step') return expected;
  const own = fieldIn(sheet, steps[expected.is]);
  if (!Array.isArray(own)) return { type: 'signature' };
  if (expected.is === 'files') return { type: 'signature', of: own as string[] };
  const command = own as string[];
  if (expected.is === 'variables') return { type: 'filled', command };
  return { type: 'command', command, ...(expected.is === 'deployment' ? { once: true } : {}) };
}
