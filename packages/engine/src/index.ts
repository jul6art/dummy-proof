import manifest from '../package.json' with { type: 'json' };

/** The version of the engine. */
export const engineVersion: string = manifest.version;

export type { Box, BoxTemplate, Place, ProofType } from './checklist.ts';
export { EngineError, type Refusal } from './errors.ts';
export { type Gate, gateOf, type Proof, tick } from './gate.ts';
export { type Progress, readProgress } from './progress.ts';
export { createProject, type Documents, openProject, type Project, pathInside } from './project.ts';
export {
  advance,
  type BatchPlan,
  finishBatch,
  planBatches,
  reopenBatch,
  startBatch,
} from './stages.ts';
export { type BatchStatus, readState, type State } from './state.ts';
