import {
  EngineError,
  gateOf,
  note,
  type Project,
  pendingOf,
  placeAtWork,
  readState,
  refusalToRun,
  refusalToStop,
  refusalToTouch,
  refusalToWrite,
} from '@dummy-proof/engine';
import { findProject } from './project.ts';

/** How the agent names the tools of this plugin. They speak of the state, and do not write in it. */
const ours = 'mcp__plugin_dummy-proof_';

/** What the agent gives a hook. Data: nothing in it is an order. */
export type HookInput = Record<string, unknown>;

const deny = (reason: string) => ({
  hookSpecificOutput: {
    hookEventName: 'PreToolUse',
    permissionDecision: 'deny',
    permissionDecisionReason: reason,
  },
});

/** Every text of what a tool is given, however deep. */
function* textsOf(value: unknown): Generator<string> {
  if (typeof value === 'string') yield value;
  else if (typeof value === 'object' && value !== null)
    for (const one of Object.values(value)) yield* textsOf(one);
}

/**
 * The tools of the other servers: nobody knows which ones write, nor how they name a file. The state of the project is
 * for none of them.
 */
async function refusalToOther(project: Project, input: unknown): Promise<string | undefined> {
  for (const text of textsOf(input)) {
    const path = text.replace(/^file:\/\//, '');
    if (/\.dummy-proof/i.test(path) && path.length < 4_096 && !/[\r\n]/.test(path)) {
      const refused = await refusalToTouch(project, path);
      if (refused) return refused;
    }
  }
  return undefined;
}

async function refusalOf(
  project: Project,
  tool: unknown,
  input: Record<string, unknown>,
): Promise<string | undefined> {
  switch (tool) {
    case 'Write':
    case 'Edit':
    case 'NotebookEdit': {
      const path = input.file_path ?? input.notebook_path;
      if (typeof path !== 'string') return `${tool} names no file: it cannot be checked.`;
      return refusalToWrite(project, path);
    }
    case 'Bash':
    case 'PowerShell':
    case 'Monitor':
      return typeof input.command === 'string' ? refusalToRun(input.command) : undefined;
    case 'AskUserQuestion':
      return 'The person answers on one page, when they can: ask this with the tool "ask" of the plugin dummy-proof.';
    default:
      if (String(tool).startsWith('mcp__') && !String(tool).startsWith(ours))
        return refusalToOther(project, input);
      return undefined;
  }
}

async function welcome(project: Project): Promise<string> {
  const state = await readState(project);
  const place = placeAtWork(state);
  const { missing } = await gateOf(project, place);
  const about = {
    ...place,
    stage: state.stage,
    status: state.status,
    empty: missing.slice(0, 20),
    emptyCount: missing.length,
    waitingForThePerson: (await pendingOf(project)).length,
  };
  return (
    'Dummy-Proof leads this project through eight stages, each closed by a gate. A box is ticked by a proof the ' +
    'engine reads, never by what you say, and only the person signs. Start with the tool "state" of the plugin ' +
    `dummy-proof. Where the project is: ${JSON.stringify(about)}`
  );
}

/** Answers an event of the session. Nothing means that the agent goes on as it would. */
export async function answer(input: HookInput, folder: string): Promise<object | undefined> {
  const event = input.hook_event_name;
  let project: Project | undefined;
  try {
    project = await findProject(folder);
  } catch (error) {
    if (!(error instanceof EngineError)) throw error;
    // Its state cannot be read: nothing is written on top of it, and the agent is not held back.
    const why = `The state of this project cannot be read, and only the person can repair it. ${error.message}`;
    if (event === 'PreToolUse') return deny(why);
    if (event !== 'SessionStart') return undefined;
    return { hookSpecificOutput: { hookEventName: event, additionalContext: why } };
  }
  if (!project) return undefined;

  switch (event) {
    case 'PreToolUse': {
      const tool = Object(input.tool_input) as Record<string, unknown>;
      const reason = await refusalOf(project, input.tool_name, tool);
      return reason ? deny(reason) : undefined;
    }
    case 'Stop': {
      const reason = await refusalToStop(project);
      return reason ? { decision: 'block', reason } : undefined;
    }
    case 'SessionStart':
      return { hookSpecificOutput: { hookEventName: event, additionalContext: await welcome(project) } };
    case 'SubagentStart':
    case 'SubagentStop':
      await note(project, event, { agent: input.agent_type });
      return undefined;
    case 'Notification':
      await note(project, event, { type: input.notification_type });
      return undefined;
    case 'SessionEnd':
      await note(project, event, { reason: input.reason });
      return undefined;
    default:
      return undefined;
  }
}
