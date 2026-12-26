import manifest from '../package.json' with { type: 'json' };

/** The version of the engine. */
export const engineVersion: string = manifest.version;

export type { Box, BoxTemplate, Place } from './checklist.ts';
export { EngineError, type Refusal } from './errors.ts';
export type { Evidence, Reason } from './evidence.ts';
export type { Expected, ProofType } from './expected.ts';
export { type BoxSeen, type Gate, gateOf, type Proof } from './gate.ts';
export { type Count, countTests } from './junit.ts';
export { type Progress, readProgress } from './progress.ts';
export { createProject, type Documents, openProject, type Project, pathInside } from './project.ts';
export { prove, toSign } from './prove.ts';
export {
  advance,
  type BatchPlan,
  finishBatch,
  planBatches,
  reopenBatch,
  startBatch,
} from './stages.ts';
export { type BatchStatus, readState, type State } from './state.ts';
