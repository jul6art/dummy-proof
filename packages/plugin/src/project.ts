import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type Costs,
  connectionsOf,
  costsAt,
  EngineError,
  isUnheld,
  type ModelsChosen,
  modelsAt,
  note,
  openProject,
  type PackSources,
  type Places,
  type Project,
  placesAt,
  useKeys,
  type Work,
  workOf,
} from '@dummy-proof/engine';

/** The agent of this session, as the app says it. By hand, it is the one that this plugin is made for. */
export const isCodex: boolean = process.env.DUMMY_PROOF_AGENT === 'codex';

/** The agents of this plugin are the ones of Claude Code: with another one, each role is played in the session. */
export const workHere = async (project: Project): Promise<Work> => (isCodex ? 'in-series' : workOf(project));

const ownFolder = fileURLToPath(new URL('..', import.meta.url));

/** Where the way to lead something is written. Codex has no skill of this plugin: it reads the file. */
export const skillOf = (name: string): string =>
  isCodex ? `the file ${join(ownFolder, 'skills', name, 'SKILL.md')}` : `the skill "dummy-proof:${name}"`;

/** Where the app keeps what the person agreed to. By hand, there is no app, and no agreement. */
const agreements = process.env.DUMMY_PROOF_AGREEMENTS;

/** With what a word of the person is told from one that another program writes. By hand, there is nothing to tell. */
const { DUMMY_PROOF_PERSON: person, DUMMY_PROOF_HEADS: heads } = process.env;
useKeys(person ? { key: person, ...(heads ? { heads } : {}) } : undefined);

const { DUMMY_PROOF_CORE: core, DUMMY_PROOF_PACKS: packs } = process.env;
/** Where the app has the packs. By hand, there is none to start a project from. */
export const packSources: PackSources | undefined = core && packs ? { core, packs } : undefined;

const { DUMMY_PROOF_COSTS: costs, DUMMY_PROOF_MODELS: models } = process.env;
const { DUMMY_PROOF_PLACES: places } = process.env;
/** The words of the buttons that the person has in front of them. Read each time: they can change the language of the app. */
export const placesNow = (): Promise<Places | undefined> => placesAt(places);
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

/** Why the hooks of an agent do not run, as it is told to say it. */
const whyUnheld = isCodex
  ? 'they type "/hooks" here, read and trust the ones of Dummy-Proof, then start the session again in the app'
  : 'a setting of this agent leaves them out, of theirs or of their organization, and no box is proven until they run';

/**
 * The same, for what the agent asks of the state. An agent works without the hooks that a setting turns off, and Codex without
 * the ones that the person has not trusted in it: nothing is proven then, and it is told why. It begins a turn with them, so
 * they come before any tool.
 */
export async function heldProject(folder: string): Promise<Project | undefined> {
  const project = await findProject(folder);
  if (project && (isCodex ? !(await connectionsOf(project)).hooks : await isUnheld(project))) {
    // The app reads it, and interrupts the one that they can have run.
    await note(project, 'unheld');
    throw new EngineError(
      'too-soon',
      `The hooks of Dummy-Proof do not run in this session, and nothing here holds it. Change nothing, and tell the person: ${whyUnheld}`,
    );
  }
  return project;
}
