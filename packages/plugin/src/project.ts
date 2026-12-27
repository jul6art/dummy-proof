import { dirname } from 'node:path';
import {
  type Costs,
  costsAt,
  EngineError,
  type ModelsChosen,
  modelsAt,
  openProject,
  type PackSources,
  type Project,
} from '@dummy-proof/engine';

/** Where the app keeps what the person agreed to. By hand, there is no app, and no agreement. */
const agreements = process.env.DUMMY_PROOF_AGREEMENTS;

const { DUMMY_PROOF_CORE: core, DUMMY_PROOF_PACKS: packs } = process.env;
/** Where the app has the packs. By hand, there is none to start a project from. */
export const packSources: PackSources | undefined = core && packs ? { core, packs } : undefined;

const { DUMMY_PROOF_COSTS: costs, DUMMY_PROOF_MODELS: models } = process.env;
/** What the person lets the agent use. Read each time: they can change it during the session. */
export const costsNow = (): Promise<Costs> => costsAt(costs);
/** The models that they chose for this project. */
export const modelsNow = (project: Project): Promise<ModelsChosen> => modelsAt(models, project);

/**
 * The project of the session, from its folder or from one above it: the agent can be started anywhere inside. Nothing
 * when there is none: the plugin then leaves the agent alone.
 */
export async function findProject(folder: string): Promise<Project | undefined> {
  for (let at = folder; ; at = dirname(at)) {
    try {
      return await openProject(at, agreements ? { agreements } : {});
    } catch (error) {
      if (!(error instanceof EngineError) || error.code !== 'no-project') throw error;
    }
    if (at === dirname(at)) return undefined;
  }
}
