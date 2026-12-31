import { readFile } from 'node:fs/promises';
import {
  addWorkaround,
  adoptionOf,
  amendmentsOf,
  areas,
  ask,
  askAboutFindings,
  askAboutPoints,
  askForThere,
  askPreview,
  awaySince,
  breakdownOf,
  buttonOfStage,
  confirmFinding,
  correctionReady,
  demoOf,
  EngineError,
  type Evidence,
  endReview,
  explainGone,
  failedIn,
  fieldsOfOnline,
  fieldsOfStack,
  filesOpened,
  findingsOf,
  gateOf,
  type Identity,
  identityOf,
  imagesSeen,
  isAsIs,
  isFree,
  isLeft,
  isToAskOnline,
  kitOf,
  type Lookups,
  leftBy,
  licenseThere,
  lookOf,
  lookupCommand,
  lookupsIn,
  markWorkaround,
  mockupsOf,
  movedElsewhere,
  offeredOf,
  openFinding,
  type PackSources,
  type Places,
  type Project,
  packsOf,
  packsToTake,
  pendingOf,
  placeAtWork,
  printedFor,
  proposeDefect,
  proposeKit,
  proposeMessage,
  proposeMockup,
  proposeRule,
  proposeSmall,
  prove,
  type Question,
  readingsOf,
  readScreens,
  readState,
  recordsOf,
  remarksOf,
  removeWorkaround,
  repair,
  reportsOf,
  requestWaiver,
  resolveFinding,
  rulesProposed,
  rulingsOf,
  type SmallSeen,
  type State,
  setAside,
  setBreakdown,
  setDemo,
  setScreens,
  setWorkarounds,
  sheetOfSmall,
  smallProposed,
  specsOpen,
  stageToSign,
  standingOf,
  startReview,
  templateOf,
  thereLeft,
  troubleIn,
  versionOf,
  waitingOf,
  wantScreens,
  whereOf,
  writableNow,
} from '@dummy-proof/engine';
import { howIt } from './pace.ts';
import { costsNow, modelsNow, packSources, placesNow, workHere } from './project.ts';
import { wayOf } from './reviewing.ts';

interface Tool {
  title: string;
  description: string;
  /** The names of what it takes, and their form. All of them are needed, and there is no other. */
  takes: Record<string, object>;
  /** What it does without. */
  mayTake?: Record<string, object>;
  isReadOnly: boolean;
  /** It changes what is there already, and not only what the engine keeps: an agent asks before, as the person set it. */
  movesWork?: true;
  /** Used at each turn: the agent has it from the start. It looks for the others when it needs them. */
  isUpfront?: true;
  run(project: Project, given: Record<string, unknown>, signal: AbortSignal): Promise<unknown>;
}

/** What waits for the person, and the button where they settle it, in the words of their screen. */
async function waitingIn(project: Project): Promise<object[]> {
  const [places, ready, pending] = await Promise.all([placesNow(), stageToSign(project), pendingOf(project)]);
  const at = (button: (all: Places) => string) =>
    places ? { onTheirScreen: { tab: places.tab, button: button(places) } } : {};
  return [
    ...(ready
      ? [{ stageToSign: ready.stage, isReady: true, ...at((all) => buttonOfStage(all, ready.stage)) }]
      : []),
    ...pending.map((one) => ({ ...one, ...at(({ buttons }) => buttons[waitingOf(one)]) })),
  ];
}

async function failedHere(project: Project): Promise<{ theAppCouldNot?: object[] }> {
  const failed = await failedIn(project);
  return failed.length > 0 ? { theAppCouldNot: failed } : {};
}

/** A batch that is all proven, and that is still there: the person asks why, and there is nothing to press. */
const closesByItself =
  'All is proven. Once you have ended your turn, the app runs the proofs once more, which takes as long as the tests, then closes ' +
  'this batch by itself. Nobody closes it by hand, and no button does it: ask nothing of the person. Work that you do meanwhile ' +
  'only puts it off.';

async function stateOf(project: Project): Promise<Record<string, unknown>> {
  const { stage, status, batch, batches, blocked } = await readState(project);
  const place = placeAtWork({ schema: 1, stage, status, batches });
  const { open, strays, boxes, moved, small } = await gateOf(project, place);
  const [work, costs, models] = await Promise.all([workHere(project), costsNow(), modelsNow(project)]);
  const isAlone = await isFree(project.root);
  return {
    stage,
    status,
    ...(blocked ? { blocked } : {}),
    atWork: place,
    pace: { waitsForThePerson: !isAlone, how: howIt(isAlone) },
    gate: {
      open,
      ...(open && 'batch' in place ? { closing: closesByItself } : {}),
      // They changed, and the stage does not allow it.
      strays,
      ...(moved ? { notDoneFromTheApp: movedElsewhere } : {}),
      boxes: boxes.map(({ id, label, expects, status, last, stale, unsigned, goesOn }) => ({
        id,
        label,
        expects,
        status,
        ...(status === 'empty' && last?.reason ? { reason: last.reason } : {}),
        ...(stale ? { reason: 'out-of-date' } : {}),
        // The person can sign it when they want: the gate opens without it.
        ...(unsigned ? { isNotWaitedFor: true } : {}),
        // The app takes it with what the agent recommends, once the agent has ended its turn.
        ...(goesOn ? { theAppGoesOnWithIt: true } : {}),
      })),
    },
    waitingForThePerson: await waitingIn(project),
    // What the app could not do for them, with its reason. The tool "trouble" says what can put it right.
    ...(await failedHere(project)),
    ...(await awayIn(project)),
    ...(await adoptedIn(project, stage)),
    work: { way: work, how: wayOf(work, costs.hasDrafters, models.roles) },
    // What the person opened to it, out of the project.
    readings: (await readingsOf(project)).flatMap(({ path, as, state }) =>
      state === 'open' ? [{ path, as }] : [],
    ),
    // The fields that nobody has filled: ask for these, and for no other.
    ...(stage === 0
      ? { identitySheet: { ...(await identityOf(project)), ...(await packsIn(project)) } }
      : {}),
    ...(stage === 1 ? { identitySheet: await stackIn(project) } : {}),
    ...(stage === 2 ? { mockups: { proposalsForEach: costs.proposals, ...(await drawnIn(project)) } } : {}),
    ...(stage === 3 ? { breakdown: await plannedIn(project) } : {}),
    ...(stage === 4 || 'batch' in place ? { development: await madeIn(project, place) } : {}),
    ...(stage > 3 ? { small: await smallHere(project, place, small) } : {}),
    ...(stage === 6 ? { online: await onlineIn(project) } : {}),
    ...(stage === 7 ? { showcase: await showcaseIn(project) } : {}),
    ...(stage > 2 ? { changes: await changesIn(project) } : {}),
    ...(stage > 3 ? { corrections: await correctionsIn(project, batches) } : {}),
    // What the review found in the batch at work, and that is not closed.
    ...('batch' in place
      ? {
          findings: (await findingsOf(project, place.batch)).findings.filter(
            ({ status }) => status !== 'closed',
          ),
          // What it said, and where the app and the person are with it. The images are for the person.
          screens: await screensIn(project, place.batch),
          // Null before it has said it. None is an answer too.
          workaroundsLeft: (await leftBy(project, place.batch))?.left.map(({ id }) => id) ?? null,
          // For "workaround_add": what the app can look up by itself.
          lookups: Object.entries(await lookupsHere(project)).map(([by, { command, what, until }]) => ({
            by,
            runs: command.join(' '),
            what,
            until,
          })),
        }
      : {}),
    // What they want kept as a rule, and that no rule was proposed for.
    remarks: await remarksIn(project),
    // What stands until something else follows. The ones "to-check" wait for you: see whether their check holds now.
    workarounds: await standingIn(project),
    // The addresses and the accounts of demonstration, that you say with "demo_set". Null when there is none yet.
    demo: await demoIn(project),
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

/** One change that the person asked for: what they accepted and what it is now, or what is proposed, or how one starts. */
async function smallHere(
  project: Project,
  place: { stage: number } | { batch: string },
  small: SmallSeen | undefined,
): Promise<unknown> {
  if (small && 'batch' in place) return { sheet: sheetOfSmall(place.batch), ...small };
  if ('batch' in place) return null;
  const proposed = await smallProposed(project);
  if (proposed) {
    const { print: _, ...one } = proposed;
    return { proposed: one };
  }
  return {
    how: 'What the person asks for in a sentence is proposed with "small_batch". The skill "small" leads it.',
  };
}

/** What the person said, for the skill "remember" to make a rule of. */
async function remarksIn(project: Project): Promise<unknown[]> {
  const proposed = (await rulesProposed(project)).map(({ remark }) => remark.id);
  return (await remarksOf(project)).flatMap(({ id, text, scope, wantsBox, isOver }) =>
    isOver || proposed.includes(id) ? [] : [{ id, text, for: scope, wantsBox }],
  );
}

/** What the packs can look up for a workaround. The agent names one of them, and never a program. */
async function lookupsHere(project: Project): Promise<Lookups> {
  return packSources ? lookupsIn((await packsOf(project, packSources)).packs) : {};
}

/** What was said, or why nobody can read it: the rest of the state does not wait for that. */
async function demoIn(project: Project): Promise<unknown> {
  try {
    return (await demoOf(project)) ?? null;
  } catch (error) {
    if (error instanceof EngineError) return { unreadable: error.message };
    throw error;
  }
}

/** The register, or why nobody can read it: the rest of the state does not wait for that. */
async function standingIn(project: Project): Promise<unknown> {
  try {
    const all = await standingOf(project);
    return all.map(({ id, what, files, check, status, looked, gone }) => ({
      id,
      what,
      files,
      check,
      status,
      // What the app saw, and never a guess: "failed" says that nobody knows.
      ...(looked ? { looked: { state: looked.state, why: looked.why, said: looked.said } } : {}),
      ...(gone ? { notInTheseFilesAnyMore: gone } : {}),
    }));
  } catch (error) {
    if (error instanceof EngineError) return { cannotBeRead: error.message };
    throw error;
  }
}

async function screensIn(project: Project, batch: string): Promise<Record<string, unknown>> {
  const look = await lookOf(project, batch);
  const { localAddress = null } = (await identityOf(project)).values;
  return {
    state: look.state,
    localAddress,
    ...('screens' in look ? { all: look.screens } : {}),
    ...('failed' in look && look.failed ? { failed: look.failed } : {}),
    // Nobody else looks at them: read each one, then say what you see with "screens_read".
    ...(look.state === 'to-see' && (await isFree(project.root))
      ? {
          toReadYourself: look.taken.images.map(({ screen, device, theme, path }) => ({
            screen,
            device,
            theme,
            path,
          })),
        }
      : {}),
    ...('remarks' in look ? { remarks: look.remarks } : {}),
    // The person was shown these ones, and they are not in the list any more: that waits for them too.
    ...('dropped' in look && look.dropped.length > 0 ? { dropped: look.dropped } : {}),
    ...('taken' in look && look.taken.blocked.length > 0 ? { notReached: look.taken.blocked } : {}),
  };
}

/** Starts a review. In series, the one who developed plays the role: it is told what the agent that reviews is told. */
async function review(project: Project): Promise<Record<string, unknown>> {
  const isPlayedHere = (await workHere(project)) === 'in-series';
  const card = isPlayedHere ? await readFile(new URL('../agents/quality.md', import.meta.url), 'utf8') : '';
  const given = await startReview(project, (await costsNow()).depth);
  if (!isPlayedHere) return { ...given };
  const text = card.replace(/^\s*---\n.*?\n---\n/s, '');
  // It is written for an agent of its own. What only that one does is not for this session.
  const played = text
    .replace(/ You did not write it\./, '')
    .replace(/^1\. Call `review_start`\. It gives/m, '1. This gives');
  const role =
    'You developed this batch, and from now on you are its review, up to "review_end": read it as somebody who did not ' +
    'write it. What follows is your role. The review has started: do not start it again before you have corrected ' +
    `something. After "review_end", you correct what you found.\n${played.replace(/^## Your answer\n.*/ms, '')}`;
  return { role, ...given };
}

/** The packs that the project can take, and what the ones that it has say is usual: the person takes that in the app. */
async function packsIn(project: Project): Promise<{ packs: { name: string }[]; offered: Identity }> {
  if (!packSources) return { packs: [], offered: {} };
  const [packs, offered] = await Promise.all([packsToTake(packSources), offeredOf(project, packSources)]);
  return { packs, offered };
}

/** What the stack decided, and what it has still to say. */
async function stackIn(project: Project): Promise<Record<string, unknown>> {
  const [{ values }, { packs, offered }] = await Promise.all([identityOf(project), packsIn(project)]);
  return {
    packs,
    offered,
    values: Object.fromEntries(
      fieldsOfStack.flatMap((name) => (values[name] === undefined ? [] : [[name, values[name]]])),
    ),
    missing: fieldsOfStack.filter((name) => values[name] === undefined && offered[name] === undefined),
  };
}

/**
 * Whether the person has to say first that they want the project online from here, what it has of its own for that, and what
 * nobody has said yet. The commands are the ones the person chose.
 */
async function onlineIn(project: Project): Promise<Record<string, unknown>> {
  const { values } = await identityOf(project);
  const said = Object.fromEntries(
    fieldsOfOnline.flatMap((name) => (values[name] === undefined ? [] : [[name, values[name]]])),
  );
  if (values.goesOnline === 'no') return { goesOnline: 'no' };
  const first = (await isToAskOnline(project)) ? { askFirst: 'goesOnline' } : {};
  return { ...first, values: said, missing: fieldsOfOnline.filter((name) => values[name] === undefined) };
}

/** What the last stage is written from: the version that is tagged, the images that the person saw, what can be pushed. */
async function showcaseIn(project: Project): Promise<Record<string, unknown>> {
  const { values } = await identityOf(project);
  return {
    version: (await versionOf(project.root)) ?? null,
    images: await imagesSeen(project),
    commit: values.commit ?? null,
    push: values.push ?? null,
    tag: values.tag ?? null,
  };
}

/** Where the acceptance tests go, or nothing before it is asked, the batches as they are planned, and their records. */
async function plannedIn(project: Project): Promise<Record<string, unknown>> {
  const { values } = await identityOf(project);
  const records = await recordsOf(project);
  return {
    acceptance: values.acceptance ?? null,
    testCommand: values.testCommand ?? null,
    testReport: values.testReport ?? null,
    batches: await breakdownOf(project),
    records: records.map(({ path, title, status }) => ({ path, title, status })),
  };
}

/** The person took the project on with the code it had. What the engine read of it is for them to confirm. */
async function adoptedIn(project: Project, stage: number): Promise<Record<string, unknown>> {
  const adoption = await adoptionOf(project);
  if (!adoption) return {};
  const { commit, files } = adoption;
  if (await isAsIs(project.root)) {
    const how =
      'The person took this project as it was, to work in it at once: nobody led it through the stages 0 to 3, so it has no specs, ' +
      'no mockups and no decision records of ours, and nothing says that they were done. Go by the code, and by the instructions ' +
      'that the project had.';
    return { adopted: { commit, files, isAsIs: true, how } };
  }
  const license = stage === 0 ? await licenseThere(project.root) : undefined;
  const how =
    'This project had code before it came here. No stage is skipped: each one is filled from what is there. Read the code, say ' +
    'what it does and not what it should, and have the person confirm it. Nothing of it is said to be proven.';
  return { adopted: { commit, files, ...(license ? { license } : {}), how } };
}

/** The person said that they step away: what they are asked waits, and what does not need it goes on. */
async function awayIn(project: Project): Promise<Record<string, unknown>> {
  const since = await awaySince(project);
  if (!since) return {};
  const how =
    'The person is away: nobody answers before they are back. Ask what you need with "ask", go on with what does not need the ' +
    'answer, and stop when nothing is left. When the batch at work can go no further without it, "batch_aside" puts it aside ' +
    'for another one of the range. What waits for their signature or their eyes waits for them.';
  return { away: { since, how } };
}

/**
 * What the batch at work is made from, and what the identity sheet says of its commit. The batches that come after it are
 * there too: they start by themselves, or the person starts them.
 */
async function madeIn(
  project: Project,
  place: { stage: number } | { batch: string },
): Promise<Record<string, unknown>> {
  const [{ values }, batches, { next = [], aside = {} }] = await Promise.all([
    identityOf(project),
    breakdownOf(project),
    readState(project),
  ]);
  const one = 'batch' in place ? batches.find(({ id }) => id === place.batch) : undefined;
  return {
    // Null when the person has to start one.
    batch: one
      ? {
          id: one.id,
          record: one.record,
          needs: one.needs,
          isFoundation: one.isFoundation,
          // Done once, and opened again by this record.
          ...(one.reopenedBy ? { reopenedBy: one.reopenedBy } : {}),
        }
      : null,
    ...(one ? { acceptance: String(values.acceptance ?? '').replaceAll('{batch}', one.id) || null } : {}),
    testCommand: values.testCommand ?? null,
    testReport: values.testReport ?? null,
    // What starts the product here, for the person to follow the work on its pages.
    localStack: values.localStack ?? null,
    commit: { rule: values.commit ?? null, push: values.push ?? null, tag: values.tag ?? null },
    startNext: next,
    // They wait for an answer. The one at work is there when what you had changed did not go back by itself: it is in the stash of
    // git by this name.
    aside,
    left: batches.filter(({ status }) => isLeft(status)).map(({ id }) => id),
  };
}

/**
 * The changes of decision that wait for the person, each with what stops it. Then the sections of the specs that are written
 * again after the ones they accepted, and the ones that nobody has written yet.
 */
async function changesIn(project: Project): Promise<Record<string, unknown>> {
  const [proposed, open] = [await amendmentsOf(project), await specsOpen(project.root)];
  return {
    proposed: proposed.map(({ batches: _, print: __, title: ___, number: ____, ...one }) => one),
    ...(open ? { specs: { sections: open.sections, toWrite: open.left } } : {}),
  };
}

/** What the person pinned on images of the product, as long as it is not corrected. `isOut`: they took this point out. */
async function correctionsIn(project: Project, batches: State['batches']): Promise<unknown[]> {
  return (await reportsOf(project)).flatMap(({ path, batch, points }) => {
    const status = batches.find(({ id }) => id === batch)?.status;
    if (status === 'done' || status === 'dropped' || points.every(({ isOut }) => isOut)) return [];
    return [{ report: path, batch, isPlanned: status !== undefined, points }];
  });
}

/** What is to be drawn, what was, and what the person said of it. Without a theme, the field waits for its question. */
async function drawnIn(project: Project): Promise<Record<string, unknown>> {
  const { elements, themes, isNothing } = await mockupsOf(project);
  // The person decided it: each box is proven by that.
  if (isNothing) return { nothingToDraw: true };
  const there = await thereLeft(project);
  return {
    themes,
    elements: elements.map(({ id, name, proposals, kept, remark }) => ({
      id,
      name,
      proposals: proposals.map(({ id, title, there, isTheirs, files }) => ({
        id,
        title,
        ...(there ? { there } : {}),
        // Theirs, to be used in the screens as it is.
        ...(isTheirs ? { madeByThePerson: Object.values(files) } : {}),
      })),
      kept,
      ...(remark ? { remark } : {}),
    })),
    // The app takes them by itself. One that failed says why: repair it, and name it again.
    ...(there.length > 0
      ? {
          beingTaken: there.map(({ element, address, device, failed }) => ({
            element,
            address,
            device,
            failed,
          })),
        }
      : {}),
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

const language = text(
  'The language the person writes to you in, by its code, like "fr" or "pt-BR": the app types their answers for them, and ' +
    'asks you to go on in it',
  35,
);

const findingId = text('The id of the finding, like "F-3"', 20);
const ruleOfFinding = {
  type: 'object',
  properties: {
    from: text(
      'Where it is written: the path of a document of the project, or the id of a box of the batch',
      200,
    ),
    words: text('Its words, as they are written there', 2_000),
  },
  required: ['from', 'words'],
  additionalProperties: false,
};
const proofOfFinding = {
  type: 'object',
  properties: {
    file: text('The file, from the root of the project', 400),
    line: { type: 'integer', minimum: 1, description: 'The line, in this file' },
    command: text('Or a command that was run', 2_000),
    printed: text('And what it printed, the lines that show it', 2_000),
  },
  additionalProperties: false,
};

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
    isUpfront: true,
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
    isUpfront: true,
    run: async (project, { box }, signal) => {
      const place = placeAtWork(await readState(project));
      const { passed, expected, ...proof } = await prove(project, place, String(box), { signal });
      const ran = (proof as Evidence).command && !passed;
      const { reason } = proof as Evidence;
      // It has corrected something, or started the product.
      const isAgain = ['take-failed', 'to-redo', 'not-measured'].includes(String(reason));
      if (isAgain) await wantScreens(project);
      return {
        box,
        passed,
        proof,
        ...(isAgain
          ? { next: 'The app takes the screens again now: this box waits for that, and not for you.' }
          : {}),
        ...(passed && (proof as Evidence).gone?.tests.some(({ why }) => !why)
          ? {
              next:
                'Each test of "gone" ran in the last batch and does not any more. Say why with the tool "tests_gone_set", ' +
                'or put back the ones that should be there. The box stays ticked.',
            }
          : {}),
        ...(ran ? { printedByTheProject: await printedFor(project, place, String(box)) } : {}),
      };
    },
  },
  ask: {
    title: 'Ask the person',
    description:
      'Puts questions in front of the person, who answers when they can. It returns at once: go on with what does not ' +
      'depend on the answer, or stop. The answers come as a message. When "pace" says that the project does not wait for ' +
      'them, end your turn: what you recommend is taken when they say nothing. ' +
      'Each one is a ruling, with an id like R-12: write ' +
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
            language,
            field: text(
              'Only for a field of the identity sheet, as the tool "state" names those that are missing: the answer fills ' +
                'it. Each option is then a value as the sheet keeps it, like "private" or "en, fr", and the text says ' +
                'what it means',
            ),
            about: {
              type: 'string',
              enum: ['stack', 'mockups', 'market'],
              description:
                '"stack", only for a choice of the stack, at the planning. "market", only for what the person decides once they ' +
                'have read the frank look. "mockups", only for the list of what is drawn, at ' +
                'the stage 2: each option is then a whole list of short names with commas, like "logo, home page, booking page", ' +
                'or "nothing" when the product has nothing to draw',
            },
          },
          required: ['text', 'options', 'recommended', 'why', 'language'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    isUpfront: true,
    run: async (project, { questions }) => ({ waiting: await ask(project, questions as Question[]) }),
  },
  readings: {
    title: 'What the person opened',
    description:
      'Lists what the person opened to you out of the project, each with the names of its files, the nearest first. Read them ' +
      'with the tool "Read". The files that keep keys are not there.',
    takes: {},
    isReadOnly: true,
    run: filesOpened,
  },
  template: {
    title: 'The form of a document',
    description:
      'Reads the form of a document you are about to write, in the language of the documents of the project: its ' +
      'titles, and what goes under each one. At the planning, "docs/specs.md", and "docs/market.md" when the gate asks for it. At the breakdown, "docs/adr/NNNN-title.md" ' +
      'for every decision record. From then on, "docs/adr/NNNN-change.md" for one that changes another. A pack of a ' +
      'stack can have the settings of its tools: asked for a file that has no form, it says which ones have one.',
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
  mockup_propose: {
    title: 'Propose a mockup',
    description:
      'Gives one proposal for an element of the list that the person decided. The app draws it and shows it to them, ' +
      'beside the other ones: they keep the ones they want. Each element has three proposals or more. A proposal is not ' +
      'changed: draw another one. Only at the stage 2.',
    takes: {
      element: text('The id of the element, as the tool "state" gives it', 60),
      title: text('What makes this one different, in a few words, in the language of the person', 120),
      width: { type: 'integer', minimum: 16, maximum: 4096, description: 'The width it is drawn at' },
      height: {
        type: 'integer',
        minimum: 16,
        maximum: 4096,
        description: 'The height it is drawn at: what is below is not seen',
      },
      drawings: {
        type: 'array',
        minItems: 1,
        maxItems: 2,
        items: {
          type: 'object',
          properties: {
            theme: {
              type: 'string',
              enum: ['light', 'dark'],
              description: 'The theme it is drawn for. An SVG without it is for each theme of the product',
            },
            text: text(
              'A whole HTML page with its style in it, or an SVG picture. No script runs, and nothing is fetched: no ' +
                'address, no font of the web, and an image only as "data:"',
              200_000,
            ),
          },
          required: ['text'],
          additionalProperties: false,
        },
        description: 'One for each theme of the product',
      },
    },
    mayTake: {
      isRecommended: {
        type: 'boolean',
        description:
          'For the one of an element that you would keep yourself: the project goes on with it when the person chooses none',
      },
    },
    isReadOnly: false,
    run: async (project, given) => ({ proposed: await proposeMockup(project, given) }),
  },
  mockup_there: {
    title: 'Name a screen that is there',
    description:
      'In a project that had code before, gives the screen that an element of the list has today. The app opens it on this ' +
      'computer, takes it in each theme, and shows it to the person as a proposal: they keep it when it stays as it is. ' +
      'Start the product first, and stop after the last one. Only at the stage 2.',
    takes: {
      element: text('The id of the element, as the tool "state" gives it', 60),
      title: text(
        'What the person reads under it, in their language, with what it is seen on: "Today, on a phone"',
        120,
      ),
      address: text(
        'Its whole address, at the one the identity sheet has for the product on this computer',
        500,
      ),
      device: {
        type: 'string',
        enum: ['desktop', 'phone'],
        description: 'What it is seen on. Name it twice for both',
      },
    },
    isReadOnly: false,
    run: async (project, given) => ({ asked: await askForThere(project, given) }),
  },
  breakdown_set: {
    title: 'Plan the batches',
    description:
      'Plans all the batches of the project, in the order they are done, over what was planned before. The first one is the ' +
      'foundation: what runs on this computer, the command that tests it, and something to show. A batch comes after the ' +
      'ones it needs, and its decision record is written first. Only at the stage 3.',
    takes: {
      batches: {
        type: 'array',
        minItems: 1,
        maxItems: 200,
        items: {
          type: 'object',
          properties: {
            id: text('Its name, short, in small letters, digits and dashes, like "booking"', 60),
            record: text('Its decision record, like "docs/adr/0003-booking.md"', 200),
            needs: {
              type: 'array',
              maxItems: 50,
              items: text('The id of a batch that is done before it', 60),
            },
            isFoundation: { type: 'boolean', description: 'True for the first one, and for no other' },
          },
          required: ['id', 'record', 'needs', 'isFoundation'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    run: async (project, { batches }) => ({ planned: await setBreakdown(project, batches) }),
  },
  screens_set: {
    title: 'Say which screens the batch changes',
    description:
      'Says which screens the batch at work changes, before its review. Once it is reviewed, the app takes each one by itself, ' +
      'on a computer and on a phone, and the person looks at them. Each has its address on this computer, and the steps to ' +
      'reach it with an account of demonstration. An empty list says that the batch changes none, and the review checks that.',
    takes: {
      screens: {
        type: 'array',
        maxItems: 20,
        items: {
          type: 'object',
          properties: {
            name: text(
              'Its name for the person, short, in the language of the documents. The one of its mockup when it has one: they ' +
                'see both',
              80,
            ),
            address: text('Its address, at one of the addresses of the field "localAddress"', 500),
            account: text('The role of an account of "demo_set", that is signed in first', 80),
            steps: {
              type: 'array',
              maxItems: 20,
              description: 'What is done there to reach it, in order. Empty when the address is enough',
              items: {
                anyOf: [
                  {
                    type: 'object',
                    properties: {
                      fill: text('The label of a field, as a person reads it', 200),
                      with: text('What is typed in it, or the option that is chosen', 200),
                    },
                    required: ['fill', 'with'],
                    additionalProperties: false,
                  },
                  {
                    type: 'object',
                    properties: { press: text('The words of a button or of a link', 200) },
                    required: ['press'],
                    additionalProperties: false,
                  },
                ],
              },
            },
          },
          required: ['name', 'address', 'steps'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    run: async (project, { screens }) => ({ screens: await setScreens(project, screens) }),
  },
  screens_read: {
    title: 'Say what you see on the screens',
    description:
      'Only when "pace" says that the project does not wait for the person: nobody else looks at these images then. Open each ' +
      'one that "screens.toReadYourself" names in "state" with the tool "Read", as somebody who has never seen the product. ' +
      'What is cut, on top of something else, empty, unreadable or not what was asked is corrected first, and reviewed again. ' +
      'Then say what you see, once for each screen, on all its images. The person reads it beside them.',
    takes: {
      seen: {
        type: 'array',
        maxItems: 40,
        items: {
          type: 'object',
          properties: {
            screen: text('The id of the screen', 100),
            text: text('What is on it, in a line, in the language the person writes in', 1_000),
          },
          required: ['screen', 'text'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    run: async (project, { seen }) => ({
      read: await readScreens(project, seen as { screen: string; text: string }[]),
    }),
  },
  demo_set: {
    title: 'Say where the product answers, and who goes in it',
    description:
      'Keeps the addresses of the product on this computer, and its accounts of demonstration, for the person to have them ' +
      'at hand and for the screens to sign in. All of them each time: they take the place of the ones before. The file is ' +
      'in the project, and public when the project is: no address of another machine, no real account, no real key.',
    takes: {
      addresses: {
        type: 'array',
        maxItems: 20,
        items: {
          type: 'object',
          properties: {
            name: text('What is there, short: the site, the administration, a tool of the local stack', 80),
            address: text('Its address on this computer, like "http://localhost:3000/admin"', 500),
          },
          required: ['name', 'address'],
          additionalProperties: false,
        },
      },
      accounts: {
        type: 'array',
        maxItems: 20,
        description: 'The accounts that the data of demonstration makes',
        items: {
          type: 'object',
          properties: {
            role: text('Who it is, short, like "Administrator"', 80),
            login: text(
              'What is typed to sign in. An address is one that nobody has, like "admin@example.test"',
              200,
            ),
            password: text('Its password of demonstration, that says what it is, like "test-admin-1"', 200),
            demo: { type: 'boolean', const: true, description: 'It is an account of demonstration' },
          },
          required: ['role', 'login', 'password', 'demo'],
          additionalProperties: false,
        },
      },
      signIn: {
        type: 'array',
        maxItems: 1,
        description: 'The page where these accounts sign in. Empty when there is none',
        items: {
          type: 'object',
          properties: {
            address: text('Its address', 500),
            login: text('The label of the field of the login, as a person reads it', 200),
            password: text('The label of the field of the password', 200),
            press: text('The words of the button', 200),
          },
          required: ['address', 'login', 'password', 'press'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    run: async (project, { addresses, accounts, signIn }) => {
      const demo = await setDemo(project, { addresses, accounts, signIn: (signIn as unknown[])[0] });
      return { addresses: demo.addresses.length, accounts: demo.accounts.length };
    },
  },
  preview_open: {
    title: 'Ask the person to look at a page',
    description:
      'Asks the person to look at a page in the app, in the width of a computer and of a phone: the product that runs on ' +
      'this computer, once it is started. Nothing is loaded before they open it, and what they have there stays. You see ' +
      'nothing of it.',
    takes: { address: text('The address of the page, like "http://localhost:3000/slots"', 2000) },
    isReadOnly: false,
    run: (project, { address }) => askPreview(project, address),
  },
  workaround_add: {
    title: 'Write a workaround down',
    description:
      'Writes a workaround in the register, when you put it there and not later: a version that is pinned, a warning that is ' +
      'left out, a rule that is off, until something that the project depends on follows. What the project chose for itself ' +
      'is not one. In the language of the documents.',
    takes: {
      what: text('What is worked around, in one sentence', 400),
      files: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        items: text('A file that carries it, from the root of the project', 400),
      },
      why: text('What is missing, and where', 400),
      remove: text('What to do to remove it', 400),
      check: text('What will make it useless: a version that is out, a ticket that is closed', 400),
    },
    mayTake: {
      trace: text(
        'What it leaves in each of its files, word for word: as long as it is there, it is in place',
        400,
      ),
      lookup: {
        type: 'object',
        description:
          'How the app sees by itself that the wait is over. "lookups" in "state" has the ones there are. Without one of ' +
          'them, somebody has to look.',
        properties: {
          by: text('The name of one of them', 60),
          what: text('What it is asked about, like the address of a repository', 400),
          until: text('The first version that makes the workaround useless, when it waits for one', 60),
        },
        required: ['by', 'what'],
        additionalProperties: false,
      },
    },
    isReadOnly: false,
    run: async (project, given) => {
      const all = await lookupsHere(project);
      return { id: await addWorkaround(project, given, (lookup) => lookupCommand(all, lookup)) };
    },
  },
  workaround_mark: {
    title: 'Mark a workaround',
    description:
      'Says that the check of a workaround is to be looked at, or that it was and does not hold yet. When it holds, remove the ' +
      'workaround instead.',
    takes: {
      workaround: text('The id of the workaround, like "W-3"', 20),
      isToCheck: { type: 'boolean', description: 'Whether its check is to be looked at' },
    },
    isReadOnly: false,
    run: async (project, { workaround, isToCheck }) => {
      const { id, status } = await markWorkaround(project, workaround, isToCheck);
      return { id, status };
    },
  },
  workaround_remove: {
    title: 'Take a workaround out of the register',
    description:
      'Takes a workaround out of the register, once it is out of the code: each of its files has changed in the batch at work, ' +
      'without its trace, or is gone. The review looks at that.',
    takes: { workaround: text('The id of the workaround, like "W-3"', 20) },
    isReadOnly: false,
    run: async (project, { workaround }) => {
      await removeWorkaround(project, workaround);
      return { removed: workaround };
    },
  },
  workarounds_set: {
    title: 'Say which workarounds the batch leaves',
    description:
      'Says which workarounds of the register the batch at work leaves in the project, before its review. An empty list says ' +
      'that it leaves none, and the review checks that.',
    takes: {
      workarounds: {
        type: 'array',
        maxItems: 100,
        items: text('The id of a workaround, like "W-3"', 20),
      },
    },
    isReadOnly: false,
    run: async (project, { workarounds }) => ({ left: await setWorkarounds(project, workarounds) }),
  },
  tests_gone_set: {
    title: 'Say why tests went away',
    description:
      'Says why tests that ran in the last batch do not run any more: "gone" has them, in the proof of the box that ran the ' +
      'tests. Give all the reasons at once. One that was renamed or moved has gone too: say which one it is now. The person ' +
      'reads it, and the review checks it.',
    takes: {
      reasons: {
        type: 'array',
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            tests: text(
              'The name of a test as "gone" has it, or words that all the ones of this reason have in theirs',
              400,
            ),
            why: text(
              'Why they are gone, in one sentence and in the language of the person: what they were about that is not there ' +
                'any more, or the test that says it now',
              400,
            ),
          },
          required: ['tests', 'why'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    run: async (project, { reasons }) => ({ withoutReason: await explainGone(project, reasons) }),
  },
  review_start: {
    title: 'Start the review of a batch',
    description:
      'Only for who reviews, and "work" in "state" says who. Gives what there is to review: the decision record of the batch, its tests, ' +
      'its boxes, what it changed, what waits to be confirmed, and how deep to go. The code that is there now is the one ' +
      'that is reviewed: changed since, it is reviewed again.',
    takes: {},
    isReadOnly: false,
    run: review,
  },
  finding_open: {
    title: 'Open a finding',
    description:
      'Only for who reviews. Says where the batch does not follow a rule that the project wrote down. ' +
      'Refused without the words of this rule, or without what shows it.',
    takes: {
      rule: ruleOfFinding,
      proof: proofOfFinding,
      expected: text('What would be right, in one or two sentences', 2_000),
    },
    isReadOnly: false,
    run: async (project, given) => ({ opened: await openFinding(project, given) }),
  },
  finding_confirm: {
    title: 'Confirm a correction',
    description:
      'Only for who reviews. Closes a finding that was corrected, or opens it again. Read the code ' +
      'first: what is said of the correction is not a proof.',
    takes: {
      finding: findingId,
      isFixed: { type: 'boolean', description: 'Whether the code follows the rule now' },
      why: text('What you saw, with the file and the line', 2_000),
    },
    isReadOnly: false,
    run: async (project, given) => {
      await confirmFinding(project, given);
      return { finding: given.finding, status: given.isFixed ? 'closed' : 'open' };
    },
  },
  review_end: {
    title: 'End the review',
    description:
      'Only for who reviews. Ends the review, once each correction was looked at. Until then it does ' +
      'not count.',
    takes: {},
    isReadOnly: false,
    run: async (project) => ({ left: await endReview(project) }),
  },
  finding_resolve: {
    title: 'Say that a finding is corrected',
    description:
      'Says what you changed for a finding of the review, and what shows it. It is not closed: the next ' +
      'review looks at it. You think the rule does not apply? Change nothing, and use ' +
      '"finding_ask".',
    takes: {
      finding: findingId,
      change: text('What you changed, and where', 2_000),
      proof: text('The test that shows it, or the command and what it printed', 2_000),
    },
    isReadOnly: false,
    run: async (project, given) => {
      await resolveFinding(project, given);
      return { finding: given.finding, status: 'to-confirm' };
    },
  },
  finding_ask: {
    title: 'Ask the person about findings',
    description:
      'Asks the person to decide about findings: one that you contest, with what each side says, or all the ones that are ' +
      'still open when the engine says that it went back and forth enough. They are asked once, about all of them.',
    takes: {
      findings: { type: 'array', minItems: 1, maxItems: 50, items: findingId },
      text: text(
        'The question, with what the review says and what you say, in the language the person writes in',
      ),
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 10,
        items: text('An answer the person can pick: correct again, let them go, cut the batch otherwise'),
      },
      recommended: text('The option you would take, word for word'),
      why: text('Why you would take it'),
      language,
      leave: text('The option that lets these findings go, word for word: the app says so under it'),
    },
    isReadOnly: false,
    run: async (project, { findings, leave, ...question }) => ({
      waiting: await askAboutFindings(project, findings, question as unknown as Question, leave),
    }),
  },
  rule_propose: {
    title: 'Propose a rule',
    description:
      'Proposes the rule that a remark of the person makes, in one sentence. Nothing is written: they read it in the app, in ' +
      'the file where it would go, and say yes or no. Propose it again to change your words. With a box when a proof can say ' +
      'that the rule holds, and when they want one.',
    takes: {
      remark: text('The id of the remark, as "remarks" gives it in the tool "state"', 100),
      rule: text('The rule, in one sentence, in the language of the documents', 500),
      boxes: {
        type: 'array',
        maxItems: 1,
        description:
          'The box that each batch would have from now on. None when no proof can say that the rule holds',
        items: {
          type: 'object',
          properties: {
            id: text('Its name, like "footer-not-translated"', 60),
            label: {
              type: 'object',
              description:
                'What the box says, in each language of the pack of the project: "en" and "fr" when it has none',
              additionalProperties: text('What it says in this language', 200),
            },
            command: {
              type: 'array',
              maxItems: 50,
              items: text('A program, then its arguments', 1_000),
              description: 'The program that ends with 0 when the rule holds',
            },
            prints: text(
              'With a command: what it prints when the rule holds, and in no other case. A regular expression',
              400,
            ),
            path: text('Without a command: the file that proves it', 400),
            contains: text('And the words that it always holds', 400),
          },
          required: ['id', 'label'],
          additionalProperties: false,
        },
      },
    },
    isReadOnly: false,
    run: async (project, { remark, rule, boxes }) => {
      const [box] = (boxes as Record<string, unknown>[]).map(
        ({ id, label, command, prints, path, contains }) => ({
          id,
          label,
          expects: command ? { type: 'command', command, prints } : { type: 'file', path, contains },
        }),
      );
      const proposed = await proposeRule(project, { remark, rule, box }, packsHere());
      return { waiting: proposed.id, written: false };
    },
  },
  small_batch: {
    title: 'Propose a small batch',
    description:
      'Puts one change that the person wants in front of them, on one page: they start it in one click, and the code can be ' +
      'written. For what they ask in a sentence, from the stage 4 on, when no batch is at work. It replaces the one that was ' +
      'proposed before. When it goes against a decision record that they accepted, give "against": the question is asked in ' +
      'place of it, and nothing starts.',
    takes: {
      name: text('A short name for it, in lower case with hyphens, like "sort-by-date"', 40),
      title: text('What it is, in one line, in the language of the person', 120),
      changes: text('What changes, for somebody who does not read code', 2_000),
      stays: text('What does not change, that they could wonder about', 2_000),
      tests: {
        type: 'array',
        minItems: 1,
        maxItems: 5,
        items: text('An acceptance test: what somebody does, and what they see', 400),
      },
      screens: { type: 'boolean', description: 'Whether what people see changes' },
    },
    mayTake: {
      against: {
        type: 'object',
        properties: {
          record: text('The path of the decision record that it goes against', 200),
          question: {
            type: 'object',
            properties: {
              text: text('The question, that says what the record says and what they want now'),
              options: {
                type: 'array',
                minItems: 2,
                maxItems: 10,
                items: text('An answer the person can pick'),
              },
              recommended: text('The option you would take, word for word'),
              why: text('Why, in a sentence or two'),
              language,
            },
            required: ['text', 'options', 'recommended', 'why', 'language'],
            additionalProperties: false,
          },
        },
        required: ['record', 'question'],
        additionalProperties: false,
      },
    },
    isReadOnly: false,
    run: async (project, given) => {
      const done = await proposeSmall(project, given);
      return 'asked' in done
        ? { asked: done.asked, next: 'Nothing starts: end your turn, and wait for the answer.' }
        : {
            proposed: done.id,
            next: (await isFree(project.root))
              ? 'End your turn: the app starts it, and tells you.'
              : 'Say in one sentence what you propose, and end your turn: the person reads it in the app, and starts it.',
          };
    },
  },
  batch_aside: {
    title: 'Put the batch at work aside while the person is away',
    description:
      'Only while the person is away, once you asked what the batch at work needs: another batch of the range, that does not ' +
      'need the answer, takes its place. What you changed goes in the stash of git, and comes back with the batch. Call ' +
      '"state" after it: another batch is at work.',
    takes: {},
    isReadOnly: false,
    movesWork: true,
    run: async (project) => setAside(project, async () => (await packsOf(project, packsHere())).batch),
  },
  trouble: {
    title: 'What stops the project',
    description:
      'Says what the app could not do and why, what is wrong in the files of the project, the proof that runs, and the repairs ' +
      'that the engine allows for it. Use it when something does not go as it should, when the person says that they are stuck, ' +
      'and when a message says that the app could not do something. It changes nothing.',
    takes: {},
    isReadOnly: true,
    run: async (project) => {
      const { failed, problems, running } = await troubleIn(project, packSources);
      const { status, stage, blocked } = await readState(project);
      const { open, missing } = await gateOf(project, placeAtWork(await readState(project)));
      return {
        theAppCouldNot: failed,
        problems,
        ...(running ? { proofThatRuns: running } : {}),
        project: { stage, status, ...(blocked ? { blocked } : {}), gate: { open, missing } },
        waitingForThePerson: await waitingIn(project),
      };
    },
  },
  repair: {
    title: 'Put right what stops the project',
    description:
      'Applies one of the repairs that "trouble" names, by its id, and nothing else. None ticks a box, lets a gate go or signs. ' +
      'What the app could not do is tried again right after, and the person reads what was put right in the app.',
    takes: { repair: text('The id of the repair, as "trouble" gives it', 120) },
    mayTake: {
      words: text(
        'For an answer that the person gave in the terminal: the words that they typed, exactly as they typed them',
        2_000,
      ),
      option: text('For the same: the option of the question that these words mean, when there is one', 500),
    },
    isReadOnly: false,
    movesWork: true,
    run: async (project, { repair: id, words, option }) => ({
      done: await repair(project, packSources, String(id), {
        ...(typeof words === 'string' ? { words } : {}),
        ...(typeof option === 'string' ? { option } : {}),
      }),
    }),
  },
  defect_report: {
    title: 'Write a report about Dummy-Proof itself',
    description:
      'When what stops the person is a defect of Dummy-Proof, and not of their project: writes the report that they can send ' +
      'to its repository. Nothing is sent: they read it in the app, correct it, and send it themselves or not. Its form is ' +
      'public and in English. Say nothing of their project in it: neither its name, nor what it does, nor its files.',
    takes: {
      title: text('What goes wrong, in one sentence', 120),
      area: { type: 'string', enum: [...areas], description: 'Where it goes wrong' },
      happened: text('What happened, with the exact error when there is one', 3_000),
      expected: text('What was expected', 3_000),
      steps: text('The shortest list of steps that shows it again, from a new project', 3_000),
    },
    mayTake: {
      stage: text('The stage, the gate or the box that it is tied to', 160),
      isSecurity: {
        type: 'boolean',
        description:
          'Whether somebody could use it to harm the ones who have the app: it is then told in private',
      },
    },
    isReadOnly: false,
    run: async (project, given) => {
      const { hidden, ...report } = await proposeDefect(project, given);
      const places = await placesNow();
      return {
        report,
        takenOut: hidden,
        sent: false,
        ...(places ? { onTheirScreen: { tab: places.tab, button: places.buttons.defect } } : {}),
      };
    },
  },
  correction_ready: {
    title: 'Say that a correction of Dummy-Proof is proven',
    description:
      'After the person had you correct Dummy-Proof in a folder that they chose: says what you corrected there, and how it is ' +
      'proven. They read it in the app, and nothing leaves this computer before they agree to it.',
    takes: {
      title: text('What the correction does, in one sentence, in English', 120),
      about: text('What was wrong, what changed and in which files of Dummy-Proof, in English', 3_000),
      proof: text(
        'The test that was red, then the count of the whole gate once it was green, as they were printed',
        3_000,
      ),
      branch: text('The branch of the copy that holds the correction', 100),
    },
    isReadOnly: false,
    run: async (project, given) => {
      await correctionReady(project, given);
      return { waiting: true, sent: false };
    },
  },
  message_propose: {
    title: 'Propose a message for another project',
    description:
      'Proposes what the person could write to the agent of another of their projects, when they ask for it. Nothing is ' +
      'sent: they read it in the app, change it, and send it or not.',
    takes: {
      text: text(
        'What changed here and what it means for the other project, in a few sentences, in the language of the person. No key',
        2_000,
      ),
    },
    isReadOnly: false,
    run: async (project, { text: words }) => {
      await proposeMessage(project, words);
      return { waiting: true, sent: false };
    },
  },
  point_ask: {
    title: 'Ask the person about points they pinned',
    description:
      'Asks the person to decide about points of a report of corrections that go against a decision they accepted. Until ' +
      'they answer, these points are in the batch like the others.',
    takes: {
      batch: text('The batch of the report, as "corrections" gives it in the tool "state"', 100),
      points: {
        type: 'array',
        minItems: 1,
        maxItems: 100,
        items: text('The id of a point, like "P-3"', 10),
      },
      text: text('The question, with the record and what it says, in the language the person writes in'),
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 10,
        items: text('An answer the person can pick: change the decision, correct it all the same, leave it'),
      },
      recommended: text('The option you would take, word for word'),
      why: text('Why you would take it'),
      language,
      leave: text(
        'The option that takes these points out of the batch, word for word: the app says so under it',
      ),
    },
    isReadOnly: false,
    run: async (project, { batch, points, leave, ...question }) => ({
      waiting: await askAboutPoints(project, batch, points, question as unknown as Question, leave),
    }),
  },
  waiver_request: {
    title: 'Ask for a waiver',
    description:
      'Asks the person to let a box go without its proof, when it blocks by mistake, or a file stay as it is, when the ' +
      'stage does not allow its change or when something in it looks like a key and is none. Only they decide, and the gate stays closed until then.',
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
  ([name, { title, description, takes, mayTake, isReadOnly, movesWork = false, isUpfront }]) => ({
    name,
    title,
    description,
    inputSchema: {
      type: 'object',
      properties: { ...takes, ...mayTake },
      required: Object.keys(takes),
      additionalProperties: false,
    },
    // One that does not say that it destroys nothing is taken for one that does.
    annotations: { readOnlyHint: isReadOnly, destructiveHint: movesWork, openWorldHint: false },
    ...(isUpfront ? { _meta: { 'anthropic/alwaysLoad': true } } : {}),
  }),
);

interface Result {
  content: [{ type: 'text'; text: string }];
  isError?: true;
}

const say = (value: unknown): [{ type: 'text'; text: string }] => [
  { type: 'text', text: JSON.stringify(value, null, 2) },
];

const jsonTypeOf = (type: unknown) => (type === 'integer' ? 'number' : type);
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
  const all = { ...tool.takes, ...tool.mayTake };
  const wanted = Object.keys(all);
  const wrong = [
    ...Object.entries(all).flatMap(([one, form]) =>
      (one in values || one in tool.takes) && typeOf(values[one]) !== jsonTypeOf(Reflect.get(form, 'type'))
        ? [one]
        : [],
    ),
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
