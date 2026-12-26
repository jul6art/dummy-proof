import manifest from '../package.json' with { type: 'json' };

/** The version of the engine: the state files say which one wrote them. */
export const engineVersion: string = manifest.version;

export { type Progress, readProgress } from './progress.ts';
