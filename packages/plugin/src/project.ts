import { dirname } from 'node:path';
import { EngineError, openProject, type Project } from '@dummy-proof/engine';

/**
 * The project of the session, from its folder or from one above it: the agent can be started anywhere inside. Nothing
 * when there is none: the plugin then leaves the agent alone.
 */
export async function findProject(folder: string): Promise<Project | undefined> {
  for (let at = folder; ; at = dirname(at)) {
    try {
      return await openProject(at);
    } catch (error) {
      if (!(error instanceof EngineError) || error.code !== 'no-project') throw error;
    }
    if (at === dirname(at)) return undefined;
  }
}
