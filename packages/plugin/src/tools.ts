import {
  ask,
  EngineError,
  type Evidence,
  fieldsOfStack,
  gateOf,
  identityOf,
  kitOf,
  type PackSources,
  type Project,
  pendingOf,
  placeAtWork,
  printedFor,
  proposeKit,
  prove,
  type Question,
  readingsOf,
  readState,
  requestWaiver,
  rulingsOf,
  templateOf,
  whereOf,
  writableNow,
} from '@dummy-proof/engine';
import { packSources } from './project.ts';

interface Tool {
  title: string;
  description: string;
  /** The names of what it takes, and their form. All of them are needed, and there is no other. */
  takes: Record<string, object>;
  isReadOnly: boolean;
  run(project: Project, given: Record<string, unknown>, signal: AbortSignal): Promise<unknown>;
}

async function stateOf(project: Project): Promise<Record<string, unknown>> {
  const { stage, status, batch, batches, blocked } = await readState(project);
  const place = placeAtWork({ schema: 1, stage, status, batches });
  const { open, strays, boxes } = await gateOf(project, place);
  return {
    stage,
    status,
    ...(blocked ? { blocked } : {}),
    atWork: place,
    gate: {
      open,
      // They changed, and the stage does not allow it.
      strays,
      boxes: boxes.map(({ id, label, expects, status, last, stale }) => ({
        id,
        label,
        expects,
        status,
        ...(status === 'empty' && last?.reason ? { reason: last.reason } : {}),
        ...(stale ? { reason: 'out-of-date' } : {}),
      })),
    },
    waitingForThePerson: await pendingOf(project),
    // What the person opened to it, out of the project.
    readings: (await readingsOf(project)).flatMap(({ path, as, state }) =>
      state === 'open' ? [{ path, as }] : [],
    ),
    // The fields that nobody has filled: ask for these, and for no other.
    ...(stage === 0 ? { identitySheet: await identityOf(project) } : {}),
    ...(stage === 1 ? { identitySheet: await stackIn(project) } : {}),
    rulings: (await rulingsOf(project)).slice(-20).map(({ id, text, answer, about }) => ({
      id,
      text,
      answer,
      ...(about ? { about } : {}),
    })),
    writes: await writableNow(project),
    batches: { ...(batch ? { last: batch } : {}), all: batches },
  };
}

/** What the stack decided, and what it has still to say. */
async function stackIn(project: Project): Promise<Record<string, unknown>> {
  const { values } = await identityOf(project);
  return {
    values: Object.fromEntries(
      fieldsOfStack.flatMap((name) => (values[name] === undefined ? [] : [[name, values[name]]])),
    ),
    missing: fieldsOfStack.filter((name) => values[name] === undefined),
  };
}

/** The boxes and the batches by their names: the person sees the rest on their page. */
async function whereWeAre(project: Project): Promise<Record<string, unknown>> {
  const { boxes, ...rest } = await whereOf(project);
  return {
    ...rest,
    boxes: boxes.map(({ id, label, status, last, stale, waiver }) => ({
      id,
      label,
      status,
      ...(status === 'empty' && last?.reason ? { reason: last.reason } : {}),
      ...(stale ? { reason: 'out-of-date' } : {}),
      ...(waiver ? { waivedFor: waiver.reason } : {}),
    })),
  };
}

function packsHere(): PackSources {
  if (packSources) return packSources;
  throw new EngineError('unknown', 'The packs come with the app, and there is none here');
}

/** The files as the person would read them. The license is theirs, and long: its name is enough. */
async function kitShown(project: Project): Promise<Record<string, unknown>> {
  const kit = await kitOf(project, packsHere(), { isDraft: true });
  if (!kit) return { files: [], waitsFor: (await identityOf(project)).missing };
  return {
    files: kit.files.map(({ path, text, from, state, before }) => ({
      path,
      from,
      state,
      ...(from === 'license' ? {} : { text, ...(before === undefined ? {} : { inPlaceNow: before }) }),
    })),
  };
}

const text = (description: string, maxLength = 4_000) => ({
  type: 'string',
  minLength: 1,
  maxLength,
  description,
});

/** What the agent can ask of the engine. Nothing here signs, waives or ticks a box without a proof. */
export const tools: Record<string, Tool> = {
  state: {
    title: 'Where the project is',
    description:
      'Reads the stage, the batch at work, each box of the gate with what it expects, what waits for the person, the ' +
      'last rulings they gave, what they opened to you out of the project, and what can be written now. Read it before ' +
      'you start, and after each proof.',
    takes: {},
    isReadOnly: true,
    run: stateOf,
  },
  where: {
    title: 'Where we are',
    description:
      'Reads at this instant where the project is, to tell the person: its status, its gate, what waits for them, the ' +
      'proof that runs, the last commit and what is not committed. It changes nothing: neither do you while you answer ' +
      'them.',
    takes: {},
    isReadOnly: true,
    run: whereWeAre,
  },
  prove: {
    title: 'Prove a box',
    description:
      'Proves one box of the gate at work. The engine runs what the box declares, reads the result, and ticks the box ' +
      'or says why it does not. You choose the box, never the command. "not-agreed": the person has not yet agreed in the app ' +
      'that this project runs this command.',
    takes: { box: text('The id of the box, as the tool "state" gives it') },
    isReadOnly: false,
    run: async (project, { box }, signal) => {
      const place = placeAtWork(await readState(project));
      const { passed, expected, ...proof } = await prove(project, place, String(box), { signal });
      const ran = (proof as Evidence).command && !passed;
      return {
        box,
        passed,
        proof,
        ...(ran ? { printedByTheProject: await printedFor(project, place, String(box)) } : {}),
      };
    },
  },
  ask: {
    title: 'Ask the person',
    description:
      'Puts questions in front of the person, who answers when they can. It returns at once: go on with what does not ' +
      'depend on the answer, or stop. The answers come as a message. Each one is a ruling, with an id like R-12: write ' +
      'it down where it applies, in the specs or in a decision record that is still proposed, with its id.',
    takes: {
      questions: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        items: {
          type: 'object',
          properties: {
            text: text('The question, in the language the person writes in, like the options and the why'),
            options: {
              type: 'array',
              minItems: 2,
              maxItems: 10,
              items: text('An answer the person can pick'),
            },
            recommended: text('The option you would take, word for word'),
            why: text('Why you would take it'),
            field: text(
              'Only for a field of the identity sheet, as the tool "state" names those that are missing: the answer fills ' +
                'it. Each option is then a value as the sheet keeps it, like "private" or "en, fr", and the text says ' +
                'what it means',
            ),
            about: {
              type: 'string',
              enum: ['stack'],
              description:
                'Only for a choice of the stack, at the planning: its gate looks for each of these rulings',
            },
          },
          required: ['text', 'options', 'recommended', 'why'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    run: async (project, { questions }) => ({ waiting: await ask(project, questions as Question[]) }),
  },
  template: {
    title: 'The form of a document',
    description:
      'Reads the form of a document you are about to write, in the language of the documents of the project: its ' +
      'titles, and what goes under each one. At the planning, "docs/specs.md".',
    takes: { path: text('The path of the document, from the root of the project', 200) },
    isReadOnly: true,
    run: async (project, { path }) => ({ path, text: await templateOf(project, packsHere(), String(path)) }),
  },
  kit: {
    title: 'The starter kit',
    description:
      'Reads the files the project would start with, as the person reads them in the app: the ones of the pack, with ' +
      'what you proposed over them, and what is there in their place. Only at the kickoff.',
    takes: {},
    isReadOnly: true,
    run: kitShown,
  },
  kit_propose: {
    title: 'Propose files for the starter kit',
    description:
      'Proposes files the project would start with: other words for the ones of the tool "kit", or new ones. Nothing is ' +
      'written: the person reads each file in the app, against the one that is there, and approves it or not. Propose a ' +
      'file again to change your words. The license is not yours to propose. In the file of the ground rules, each rule ' +
      'you add ends with where you read it, like "(`../model/CLAUDE.md:12`)". Only at the kickoff.',
    takes: {
      files: {
        type: 'array',
        minItems: 1,
        maxItems: 60,
        items: {
          type: 'object',
          properties: {
            path: text('Its path from the root of the project, like "docs/claude/core.md"', 200),
            text: text('The whole file, as it would be written', 100_000),
            takenFrom: {
              type: 'array',
              maxItems: 20,
              items: text('A file you read, by its path from the project, like "../model/README.md"', 1_000),
              description:
                'What you took after, in what the person opened to you. They read it beside the file',
            },
          },
          required: ['path', 'text'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    run: async (project, { files }) => ({
      proposed: await proposeKit(project, files as Parameters<typeof proposeKit>[1], packsHere()),
      written: false,
    }),
  },
  waiver_request: {
    title: 'Ask for a waiver',
    description:
      'Asks the person to let a box go without its proof, when it blocks by mistake, or a file stay as it is, when the ' +
      'stage does not allow its change. Only they decide, and the gate stays closed until then.',
    takes: {
      box: text(
        'The id of the box, or the path of the file, as the tool "state" gives them. The path of a folder asks for the ' +
          'files that changed there until now, and for no other',
      ),
      why: text('What blocks, and why you think it should not, in the language the person writes in'),
    },
    isReadOnly: false,
    run: async (project, { box, why }) => {
      const place = placeAtWork(await readState(project));
      return { waiting: await requestWaiver(project, place, String(box), String(why)) };
    },
  },
};

/** The tools as the protocol publishes them. */
export const published: object[] = Object.entries(tools).map(
  ([name, { title, description, takes, isReadOnly }]) => ({
    name,
    title,
    description,
    inputSchema: {
      type: 'object',
      properties: takes,
      required: Object.keys(takes),
      additionalProperties: false,
    },
    annotations: { readOnlyHint: isReadOnly, openWorldHint: false },
  }),
);

interface Result {
  content: [{ type: 'text'; text: string }];
  isError?: true;
}

const say = (value: unknown): [{ type: 'text'; text: string }] => [
  { type: 'text', text: JSON.stringify(value, null, 2) },
];

const typeOf = (value: unknown): string => (Array.isArray(value) ? 'array' : typeof value);

/** Runs a tool. What the engine refuses is an answer too: the agent reads why. */
export async function call(
  name: string,
  given: unknown,
  { project, signal }: { project(): Promise<Project | undefined>; signal: AbortSignal },
): Promise<Result> {
  const refused = (code: string, message: string): Result => ({
    content: say({ refused: code, message }),
    isError: true,
  });
  const tool = Object.hasOwn(tools, name) ? tools[name] : undefined;
  if (!tool) return refused('unknown', `No tool ${name}`);
  const values = Object(given ?? {}) as Record<string, unknown>;
  const wanted = Object.keys(tool.takes);
  const wrong = [
    ...wanted.filter((one) => typeOf(values[one]) !== Reflect.get(tool.takes[one] ?? {}, 'type')),
    ...Object.keys(values).filter((one) => !wanted.includes(one)),
  ];
  if (wrong.length > 0)
    return refused('damaged', `"${name}" takes ${wanted.join(', ') || 'nothing'}: see ${wrong.join(', ')}`);
  try {
    const found = await project();
    if (!found) return refused('no-project', 'There is no project here yet: the person starts it in the app');
    return { content: say(await tool.run(found, values, signal)) };
  } catch (error) {
    if (error instanceof EngineError) return refused(error.code, error.message);
    throw error;
  }
}
