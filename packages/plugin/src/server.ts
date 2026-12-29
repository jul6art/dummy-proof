// The program of the server "state": the agent starts it, and talks to it on its standard streams. It opens no port.
import { engineVersion, note } from '@dummy-proof/engine';
import { serve } from './mcp.ts';
import { findProject, heldProject } from './project.ts';
import { call, published } from './tools.ts';

// Told to this program alone. What it runs for a proof can be an app of the same kind.
delete process.env.ELECTRON_RUN_AS_NODE;
delete process.env.DUMMY_PROOF_RUNTIME;
delete process.env.DUMMY_PROOF_AGREEMENTS;
delete process.env.DUMMY_PROOF_CORE;
delete process.env.DUMMY_PROOF_PACKS;
delete process.env.DUMMY_PROOF_COSTS;
delete process.env.DUMMY_PROOF_PLACES;
delete process.env.DUMMY_PROOF_GAUGES;

const folder = process.env.CLAUDE_PROJECT_DIR || process.cwd();
// For the app to show that it is there. Nothing here depends on it.
const greet = async () => {
  const project = await findProject(folder);
  if (project) await note(project, 'server');
};
await serve(
  {
    name: 'state',
    version: engineVersion,
    instructions:
      'The state of the project, as the engine holds it: its stage, its batch, the boxes of its gate. Use "state" ' +
      'before you start, "prove" to have a box ticked, "ask" when you need the person, "waiver_request" when a box ' +
      'blocks by mistake. Once the acceptance tests of a batch are green, it is reviewed, and again after what you ' +
      'corrected: "work" in "state" says who reviews, and only that ticks the box "quality". Nothing here signs, approves or waives: only the person does, in the app.',
    tools: published,
    greet: () => void greet().catch(() => {}),
    // Looked for each time: the project can start during the session.
    call: (name, given, signal) => call(name, given, { project: () => heldProject(folder), signal }),
  },
  process.stdin,
  process.stdout,
);
