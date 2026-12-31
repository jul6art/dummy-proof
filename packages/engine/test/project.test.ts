import { execFileSync } from 'node:child_process';
import { access, mkdir, readdir, readFile, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as engine from '@dummy-proof/engine';
import {
  addWorkaround,
  advance,
  createProject,
  type Documents,
  fileSeen,
  filesToSign,
  finishBatch,
  gateOf,
  imageSeen,
  leftBy,
  openProject,
  outputOf,
  type Project,
  pathInside,
  planBatches,
  printedFor,
  proposeKit,
  prove,
  readProgress,
  readState,
  reopenBatch,
  requestWaiver,
  startBatch,
  toSign,
  whereIs,
} from '@dummy-proof/engine';
import * as person from '@dummy-proof/engine/person';
import {
  joinImages,
  readImage,
  removeJoined,
  sign,
  signBox,
  waive,
  waiveStray,
} from '@dummy-proof/engine/person';
import { describe, expect, it } from 'vitest';
import { box, file, folder, put, start, text } from './helpers/project.ts';

const stage = { stage: 0 };
/** The person signs what they have in front of them. */
const signed = async (project: Project) => {
  const { stage } = await readState(project);
  await sign(project, (await gateOf(project, { stage })).print);
};
const next = [box('next')];

describe.each<Documents>(['repository', 'local'])('a project whose documents are kept: %s', (documents) => {
  it('starts at the kickoff, with a folder for everything it will hold', async () => {
    const project = await start(documents);
    expect(await readState(project)).toEqual({ schema: 1, stage: 0, status: 'open', batches: [] });
    expect((await readdir(file(project, '.'))).sort()).toEqual([
      '.gitignore',
      'batches',
      'journal.jsonl',
      'mockups',
      'person.jsonl',
      'project.yaml',
      'proofs',
      'rulings.jsonl',
      'stages',
      'state.json',
    ]);
    await access(file(project, 'proofs/raw'));
    await access(file(project, 'stages/0.yaml'));
    await access(join(project.root, 'docs/adr'));
    expect(await openProject(project.root)).toEqual(project);
    expect(project.documents).toBe(documents);
    expect(await readProgress(project.root)).toEqual({ stage: 0 });
  });

  it('ticks a box for its own proof, and for nothing else', async () => {
    const project = await start(documents);
    expect((await gateOf(project, stage)).missing).toEqual(['one', 'two']);
    await prove(project, stage, 'one');
    const { boxes, missing } = await gateOf(project, stage);
    expect(missing).toEqual(['two']);
    const path = `proofs/${boxes[0]?.proof}.yaml`;
    const written = await text(project, path);
    for (const [from, to] of [
      ['passed: true', 'passed: false'],
      ['passed: true', 'passed: "yes"'],
      ['box: one', 'box: two'],
      ['stage: 0', 'stage: 1'],
      ['path: ready.md', 'path: other.md'],
      [/at: .*/, 'at: yesterday'],
      [/at: .*/, 'at: 2020-01-01T00:00:00.000Z'],
      [/[\s\S]*/, 'it is done'],
      [/[\s\S]*/, ''],
    ] as const) {
      const wrong = written.replace(from, to);
      expect(wrong).not.toBe(written);
      await put(project, path, wrong);
      expect((await gateOf(project, stage)).missing, to).toEqual(['one', 'two']);
    }
    await put(project, path, written);
    expect((await gateOf(project, stage)).missing).toEqual(['two']);
    await expect(prove(project, stage, 'three')).rejects.toThrow('three');
  });

  it('opens a gate once every box is ticked or waived, never before', async () => {
    const project = await start(documents);
    expect(await gateOf(project, stage)).toMatchObject({ open: false, missing: ['one', 'two'] });
    await prove(project, stage, 'one');
    expect(await gateOf(project, stage)).toMatchObject({ open: false, missing: ['two'] });
    expect((await readState(project)).status).toBe('open');
    await expect(waive(project, stage, 'two', ' ')).rejects.toThrow('reason');
    await waive(project, stage, 'two', 'No logo for an internal tool');
    expect(await gateOf(project, stage)).toMatchObject({ open: true, missing: [] });
    expect((await readState(project)).status).toBe('gate-ready');
  });

  it('is the same one when a full box is proven again and nothing has changed: the person can be about to sign it', async () => {
    const project = await start(documents);
    await prove(project, stage, 'one');
    await prove(project, stage, 'two');
    const { print } = await gateOf(project, stage);
    await Promise.all([prove(project, stage, 'one'), prove(project, stage, 'two')]);
    expect((await gateOf(project, stage)).print).toBe(print);
    await sign(project, print);
    await writeFile(join(project.root, 'ready.md'), 'Another one\n');
    await prove(project, stage, 'one');
    expect((await gateOf(project, stage)).print).not.toBe(print);
  });

  it('goes to the next stage with the signature of the person and a whole checklist, not one of the two', async () => {
    const project = await start(documents);
    await expect(advance(project, next)).rejects.toMatchObject({ code: 'closed' });
    await expect(signed(project)).rejects.toMatchObject({ code: 'closed' });
    await prove(project, stage, 'one');
    await prove(project, stage, 'two');
    await expect(advance(project, next)).rejects.toMatchObject({ code: 'unsigned' });
    await signed(project);

    // Signed, then a box is empty again.
    const proven = await text(project, 'stages/0.yaml');
    await put(project, 'stages/0.yaml', proven.replace('status: ticked', 'status: empty'));
    await expect(advance(project, next)).rejects.toMatchObject({ code: 'closed' });
    // Proven again: what the person signed was another proof.
    await prove(project, stage, 'one');
    await expect(advance(project, next)).rejects.toMatchObject({ code: 'unsigned' });

    // Signed, then a file is changed by hand: what a box says, what it expects, or its proof.
    await signed(project);
    const { boxes } = await gateOf(project, stage);
    for (const [path, from, to, code] of [
      ['stages/0.yaml', 'en: The box one', 'en: The box 1', 'unsigned'],
      ['stages/0.yaml', 'path: ready.md', 'path: other.md', 'closed'],
      [`proofs/${boxes[1]?.proof}.yaml`, 'passed: true', 'passed: true\nscore: 900', 'unsigned'],
    ] as const) {
      const before = await text(project, path);
      expect(before).toContain(from);
      await put(project, path, before.replace(from, to));
      await expect(advance(project, next), to).rejects.toMatchObject({ code });
      await put(project, path, before);
    }

    // What the person has in front of them is not what the gate has become.
    const { print } = await gateOf(project, stage);
    await writeFile(join(project.root, 'ready.md'), 'Written again\n');
    await prove(project, stage, 'one');
    await prove(project, stage, 'two');
    await expect(sign(project, print)).rejects.toMatchObject({ code: 'changed' });
    await signed(project);
    expect((await readState(project)).status).toBe('signed');
    await advance(project, next);
    expect(await readState(project)).toMatchObject({ stage: 1, status: 'open' });
    expect((await gateOf(project, { stage: 1 })).missing).toEqual(['next']);
    // The signature of a stage says nothing of the next one.
    await prove(project, { stage: 1 }, 'next');
    await expect(advance(project, next)).rejects.toMatchObject({ code: 'unsigned' });
  });

  it('refuses a path that leaves the project, whatever the function', async () => {
    const project = await start(documents);
    const out = '../elsewhere';
    const calls: Record<string, () => Promise<unknown>> = {
      pathInside: () => pathInside(project, out),
      createProject: () =>
        createProject(join(project.root, 'docs'), { documents, checklist: [{ ...box('one'), id: out }] }),
      gateOf: () => gateOf(project, { batch: out }),
      prove: () => prove(project, stage, out),
      toSign: () => toSign(project, stage, out),
      filesToSign: () => filesToSign(project, stage, out),
      signBox: () => signBox(project, stage, out, ''),
      planBatches: () => planBatches(project, [{ id: out, adr: 'docs/adr/1.md', tests: ['it works'] }]),
      startBatch: () => startBatch(project, out, next),
      reopenBatch: () => reopenBatch(project, out),
      waive: () => waive(project, stage, out, 'because'),
      requestWaiver: () => requestWaiver(project, stage, out, 'because'),
      outputOf: () => outputOf(project, stage, out),
      printedFor: () => printedFor(project, stage, out),
      joinImages: () => joinImages(project, stage, out, [{ image: Buffer.from('') }]),
      removeJoined: () => removeJoined(project, stage, out, 'a.png'),
      waiveStray: () => waiveStray(project, out, 'because'),
      readImage: () => readImage(project, `${out}/a.png`),
      fileSeen: () => fileSeen(project, out),
      imageSeen: () => imageSeen(project, out, 'now'),
      whereIs: () => whereIs(project, out),
      leftBy: () => leftBy(project, out),
      addWorkaround: () =>
        addWorkaround(project, { what: 'a', files: [out], why: 'b', remove: 'c', check: 'd' }),
      proposeKit: () =>
        proposeKit(project, [{ path: out, text: 'Text' }], {
          core: fileURLToPath(new URL('../../pack-core', import.meta.url)),
          packs: '/nowhere',
        }),
    };
    for (const [name, call] of Object.entries(calls)) {
      await expect(call(), name).rejects.toMatchObject({ code: 'outside' });
    }
    await expect(prove(project, { batch: out }, 'one')).rejects.toMatchObject({ code: 'outside' });
    const leaving = await start(documents, [
      box('file', { type: 'file', path: out }),
      box('score', { type: 'score', file: out, value: ['a'], atLeast: 1 }),
      box('image', { type: 'capture', images: [{ path: out, width: 1 }] }),
      box('signed', { type: 'signature', of: [out] }),
    ]);
    for (const id of ['file', 'score', 'image', 'signed'])
      await expect(prove(leaving, stage, id), id).rejects.toMatchObject({ code: 'outside' });
    // The engine removes this one before each run: no box can even name it.
    const report = box('report', { type: 'tests', command: ['node'], report: `${out}.xml` });
    await expect(start(documents, [report])).rejects.toMatchObject({ code: 'damaged' });
    await expect(waive(project, { batch: out }, 'one', 'because')).rejects.toMatchObject({ code: 'outside' });
    await expect(gateOf(project, { stage: out as never })).rejects.toMatchObject({ code: 'outside' });
    await expect(advance(project, [{ ...box('a'), id: out }])).rejects.toMatchObject({ code: 'outside' });
    await expect(planBatches(project, [{ id: 'a', adr: out, tests: ['it works'] }])).rejects.toMatchObject({
      code: 'outside',
    });
    // The others take no path and no name. A new one has to choose its side.
    const without = [
      'agreeToCorrect',
      'agreeToOpen',
      'areas',
      'buttonOfStage',
      'closeDefect',
      'correctionOf',
      'correctionReady',
      'countChanged',
      'defectOf',
      'defectTexts',
      'dropAnswers',
      'failedIn',
      'filesOf',
      'forgetSaid',
      'keepAnswers',
      'keepWords',
      'keptAnswers',
      'leaveCorrection',
      'looksSecret',
      'mend',
      'noteFailed',
      'noteWorked',
      'placesAt',
      'placesFile',
      'proposeDefect',
      'repair',
      'repairedIn',
      'saidAtTerminal',
      'stageToSign',
      'toSayIn',
      'troubleIn',
      'waitingOf',
      'waitings',
      'isFree',
      'startPace',
      'setPace',
      'goLive',
      'isAtGoLive',
      'isToAskOnline',
      'isLeftToThem',
      'settleOnline',
      'skipOnline',
      'isToPass',
      'passStage',
      'signLate',
      'closedIn',
      'decidedWithout',
      'wantInstead',
      'takeNext',
      'takeSettings',
      'toRun',
      'readScreens',
      'hasChanged',
      'inSharedReading',
      'EngineError',
      'answerStrangers',
      'isSignedBy',
      'isTooHeavy',
      'isSigning',
      'keepAgreements',
      'forgetLaunch',
      'rememberHeads',
      'isProvenHere',
      'proveAgain',
      'hasToRun',
      'badgesOf',
      'writeBadges',
      'strangersOf',
      'useKeys',
      'answerWaiver',
      'ask',
      'identityOf',
      'fieldsToAsk',
      'fieldsOfStack',
      'fieldsOfOnline',
      'imagesSeen',
      'imagesShown',
      'checkTaken',
      'signList',
      'signals',
      'signalsIn',
      'slugOf',
      'signalsSince',
      'isNeverThere',
      'refusalAtCommit',
      'secretPlaces',
      'secretsIn',
      'showcaseOf',
      'siteOf',
      'versionOf',
      'doingOf',
      'measuredIn',
      'noPushOf',
      'noteTold',
      'offeredOf',
      'takeOut',
      'rule',
      'rulingsOf',
      'untold',
      'runningOf',
      'logsOf',
      'logText',
      'noteBeside',
      'checkMessage',
      'asideOf',
      'awaySince',
      'channelsIn',
      'tellAway',
      'comeBack',
      'stepAway',
      'meanwhileOf',
      'setAside',
      'messageProposed',
      'proposeMessage',
      'noteWords',
      'noteStep',
      'turnOf',
      'whereOf',
      'workOf',
      'lineOf',
      'lookOf',
      'setScreens',
      // It has a file of its own, and names no path: see demo.test.ts.
      'demoOf',
      'setDemo',
      'stepsTo',
      'wantScreens',
      'NotTaken',
      'lookAt',
      'printOfShots',
      'screensLeft',
      'takeScreens',
      'widths',
      'countTests',
      'engineVersion',
      'note',
      'noteCommits',
      'noteStrays',
      'openProject',
      // It only says whether a file of the folder names the sheet.
      'isCopy',
      'connectionsOf',
      'unheldSince',
      'isUnheld',
      'conversationOf',
      'pendingOf',
      'placeAtWork',
      'stageNow',
      'readProgress',
      'readState',
      // They take a program and its arguments: see start.test.ts.
      'startOf',
      'ofWindows',
      'around',
      'asksAnother',
      // The name of a small batch is checked, and the folder of an entry is the one that the person chose: see daily.test.ts.
      'acceptSmall',
      'askForReview',
      'catchUp',
      'changesFolder',
      'dropSmall',
      'enterProject',
      'entryOf',
      'isAsIs',
      'isDaily',
      'leaveSmall',
      'proposeSmall',
      'refusalOfSmall',
      'sheetOfSmall',
      'smallBatchesOf',
      'smallProposed',
      'wantChange',
      // The address of a page, that the app opens as one: see previews.test.ts.
      'addressOf',
      'askPreview',
      'previewSince',
      // A record is one of the list, and a batch has a name that is checked: see breakdown.test.ts.
      'acceptRecords',
      'refuseChange',
      'amendmentsOf',
      'breakdownOf',
      'changedIn',
      'isLeft',
      'isOfBatch',
      'isOfFile',
      'specsOpen',
      'rangeOf',
      'recordsOf',
      'setBreakdown',
      // They take the names of the list too: see course.test.ts.
      'goOn',
      'isToGoOn',
      'isToWrite',
      'leftForAgent',
      'returnTo',
      'returnsOf',
      'runBatches',
      'stop',
      'stopAfter',
      // They take no name but the one of a finding, and the paths that a finding quotes: see review.test.ts.
      'askAboutFindings',
      'askAboutPoints',
      'isOfPoint',
      'untested',
      'pointsOf',
      'reportsOf',
      'writeCorrections',
      'confirmFinding',
      'endReview',
      'findingsOf',
      'mostReviews',
      'openFinding',
      'resolveFinding',
      'startReview',
      // What they are given names an element or an image: see mockups.test.ts.
      'mockupsOf',
      'nothingToDraw',
      'proposeMockup',
      'brandFiles',
      'bringLogos',
      'chooseMockups',
      'imagesLeft',
      'keepImages',
      'pageOf',
      // A path out of the project is their subject: see readings.test.ts.
      'closeReading',
      'isOpened',
      'filesOpened',
      'openReading',
      'readingsOf',
      // Their fields and their one file are fixed: see identity.test.ts and brief.test.ts.
      'fillIdentity',
      'initRepository',
      'keepUsual',
      'valueFrom',
      'repositoryOf',
      'keepBrief',
      // They write the files of the packs, that stay in the project: see kit.test.ts.
      'approveKit',
      'commitKit',
      'keepLicense',
      'templateOf',
      'kitOf',
      'licenses',
      'refusalToRead',
      'refusalToRun',
      // The file of a rule is one of the project, or the one that the person named: see remarks.test.ts.
      'answerRule',
      'checkRulesFile',
      'keepRemark',
      'projectRules',
      'proposeRule',
      'rulesFileName',
      'remarksOf',
      'ruleToRead',
      'rulesProposed',
      // The agreements are kept out of the project: see agreements.test.ts.
      'agree',
      'waitingIn',
      // A pack has its own folder: see packs.test.ts.
      'commandsOf',
      'compose',
      'fill',
      'packsOf',
      'packsToTake',
      'gatesOf',
      'readPack',
      'refusalToStop',
      'refusalToTouch',
      'refusalToWrite',
      'movedElsewhere',
      'strayed',
      'writableNow',
      'markWorkaround',
      'isListOfApp',
      'isLookDue',
      'lookUp',
      'lookupCommand',
      'lookupsIn',
      'standingOf',
      'removeWorkaround',
      'setWorkarounds',
      'workaroundsOf',
      // It takes the words of the names of tests: see gone.test.ts.
      'explainGone',
      // The delivery record has a folder of its own: see delivery.test.ts.
      'deliveredIn',
      'deliveryFiles',
      'deliveryFolder',
      'deliveryOf',
      'madeOf',
      'makeDelivery',
      'secretIn',
      // It is given bytes, and no path.
      'imageTypeOf',
      // What the app keeps in its own data: see costs.test.ts and gauges.test.ts.
      'costsAt',
      'costsFile',
      'markOfLine',
      'sessionFile',
      'besideOf',
      'hasTalked',
      'effortsOf',
      'modelsOf',
      'modelsAt',
      'modelsFile',
      'modelsIn',
      'choiceAt',
      'noteAgent',
      'noteModel',
      'otherAgentIn',
      'ranIn',
      'roles',
      'costsIn',
      'depths',
      'proposalsToAsk',
      'usualCosts',
      'gaugeFile',
      'gaugeIn',
      'keepGauge',
      'adoptionOf',
      'askForThere',
      'codeIn',
      'licenseThere',
      'takeThere',
      'thereLeft',
    ];
    expect(Object.keys({ ...engine, ...person }).sort()).toEqual(
      [...Object.keys(calls), ...without, 'advance', 'finishBatch', 'sign'].sort(),
    );
  });

  it('keeps its batches in order, one at work at a time, each with its own checklist', async () => {
    const project = await start(documents);
    const plan = ['0001-base', '0002-booking'].map((id) => ({
      id,
      adr: `docs/adr/${id}.md`,
      tests: ['The page opens', 'It is in two languages'],
    }));
    await planBatches(project, plan);
    const [first, second] = plan;
    if (!first || !second) throw new Error('two batches');
    const third = { ...first, id: '0003-last' };
    for (const wrong of [
      [third, second],
      [third, third],
    ]) {
      await expect(planBatches(project, wrong)).rejects.toMatchObject({ code: 'exists' });
    }
    // Refused, it wrote nothing.
    expect((await readdir(file(project, 'batches'))).sort()).toEqual(['0001-base', '0002-booking']);
    await expect(startBatch(project, '0001-base', next)).rejects.toMatchObject({ code: 'too-soon' });
    await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 0', '"stage": 4'));

    await startBatch(project, '0001-base', next);
    await expect(startBatch(project, '0002-booking', next)).rejects.toMatchObject({ code: 'too-soon' });
    expect(await readProgress(project.root)).toEqual({ stage: 4, batch: { position: 1, count: 2 } });
    await expect(finishBatch(project)).rejects.toMatchObject({ code: 'closed' });
    const place = { batch: '0001-base' };
    await prove(project, place, 'next');
    expect((await readState(project)).batches[0]?.status).toBe('gate-ready');
    expect((await readState(project)).status).toBe('open');
    await finishBatch(project);
    await expect(finishBatch(project)).rejects.toMatchObject({ code: 'too-soon' });
    await startBatch(project, '0002-booking', next);
    expect(await readProgress(project.root)).toEqual({ stage: 4, batch: { position: 2, count: 2 } });
    await prove(project, { batch: '0002-booking' }, 'next');
    await finishBatch(project);

    // Opened again, a batch goes through its whole gate again.
    await reopenBatch(project, '0001-base');
    expect((await readState(project)).batches.map(({ status }) => status)).toEqual(['reopened', 'done']);
    await startBatch(project, '0001-base', next);
    expect((await gateOf(project, place)).missing).toEqual(['next']);
    const written = await text(project, 'batches/0001-base/batch.yaml');
    expect(written).toContain('The page opens');
    expect(written).toContain('adr: docs/adr/0001-base.md');
  });

  it('leaves its files as they are when nothing changes, and keeps what a person wrote in them', async () => {
    const project = await start(documents);
    const path = 'stages/0.yaml';
    const written = await text(project, path);
    expect(written.replace(/^since: .*Z$/m, 'since: that day')).toMatchInlineSnapshot(`
      "stage: 0
      since: that day
      boxes:
        - id: one
          label:
            en: The box one
            fr: La case one
          expects:
            type: file
            path: ready.md
          status: empty
        - id: two
          label:
            en: The box two
            fr: La case two
          expects:
            type: file
            path: ready.md
          status: empty
      "
    `);
    const commented = `# Read on Monday\n${written.replace('  - id: two', '  # The logo comes later\n  - id: two')}`;
    await put(project, path, commented);
    await gateOf(project, stage);
    await openProject(project.root);
    expect(await text(project, path)).toBe(commented);
    await prove(project, stage, 'two');
    const { boxes } = await gateOf(project, stage);
    // One box changed, and the two lines that say so.
    expect(await text(project, path)).toBe(
      commented.replace(/(id: two[\s\S]*)status: empty/, `$1status: ticked\n    proof: ${boxes[1]?.proof}`),
    );
  });

  it('does not write a file again for nothing, nor fold a long line', async () => {
    const label = `A box ${'whose label goes on and on '.repeat(10)}`.trim();
    const project = await start(documents, [box('one'), box('two'), { ...box('long'), label }]);
    expect(await text(project, 'stages/0.yaml')).toContain(`label: ${label}\n`);
    await prove(project, stage, 'one');
    const before = await stat(file(project, 'state.json'), { bigint: true });
    await prove(project, stage, 'two');
    const after = await stat(file(project, 'state.json'), { bigint: true });
    expect([after.ino, after.mtimeNs]).toEqual([before.ino, before.mtimeNs]);
    expect(await text(project, 'stages/0.yaml')).toContain(`label: ${label}\n`);
  });

  it('says to git what it should see', async () => {
    const project = await start(documents);
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd: project.root,
        encoding: 'utf8',
        // Not the ignore file of the person at work here.
        env: { ...process.env, GIT_CONFIG_GLOBAL: join(project.root, 'none'), GIT_CONFIG_NOSYSTEM: '1' },
      });
    git('init', '-q');
    await prove(project, stage, 'one');
    await put(project, 'proofs/raw/1.txt', 'the output of a command');
    for (const name of ['history.md', 'specs.md', 'handoff.md', 'workarounds.md', 'adr/0001.md', 'mine.md']) {
      await writeFile(join(project.root, 'docs', name), '# Written during the project\n');
    }
    await writeFile(join(project.root, 'code.ts'), '');
    const seen = git('status', '--porcelain', '--untracked-files=all')
      .split('\n')
      .filter(Boolean)
      .map((line) => line.slice(3).replace(/one-.*\.yaml/, 'one-….yaml'));
    const always = ['code.ts', 'docs/mine.md', 'ready.md'];
    expect(seen).toEqual(
      documents === 'local'
        ? always
        : [
            '.dummy-proof/.gitignore',
            '.dummy-proof/person.jsonl',
            '.dummy-proof/project.yaml',
            '.dummy-proof/proofs/one-….yaml',
            '.dummy-proof/rulings.jsonl',
            '.dummy-proof/stages/0.yaml',
            '.dummy-proof/state.json',
            'code.ts',
            'docs/adr/0001.md',
            'docs/handoff.md',
            'docs/history.md',
            'docs/mine.md',
            'docs/specs.md',
            'docs/workarounds.md',
            'ready.md',
          ],
    );
  });
});

it('accepts the longest name, and not the ones a system keeps for itself', async () => {
  const id = 'a'.repeat(64);
  const project = await start('repository', [box(id)]);
  await prove(project, stage, id);
  expect((await gateOf(project, stage)).open).toBe(true);
  for (const wrong of [`${id}a`, 'con', 'nul', 'com1', 'Upper', 'a b', '-a', '', 'a/b', 'a.b']) {
    await expect(
      planBatches(project, [{ id: wrong, adr: 'docs/adr/1.md', tests: ['it works'] }]),
      wrong,
    ).rejects.toMatchObject({ code: 'outside' });
  }
});

it('does not hide the documents of the person with its own', async () => {
  const root = await folder();
  const create = (documents: Documents) => createProject(root, { documents, checklist: [box('one')] });
  await mkdir(join(root, 'docs/adr'), { recursive: true });
  await writeFile(join(root, 'docs/.gitignore'), 'drafts/\n');
  await writeFile(join(root, 'docs/guide.md'), '# A guide\n');
  await expect(create('local')).rejects.toMatchObject({
    code: 'exists',
    message: expect.stringContaining('.gitignore, adr/'),
  });
  expect(await readdir(root)).toEqual(['docs']);
  // With the code, nothing is hidden, and their file stays as it is.
  await create('repository');
  expect(await readFile(join(root, 'docs/.gitignore'), 'utf8')).toBe('drafts/\n');

  // A guide alone is in the way of nothing, nor is what an earlier project left.
  const other = await folder();
  await mkdir(join(other, 'docs'));
  await writeFile(join(other, 'docs/guide.md'), '# A guide\n');
  await createProject(other, { documents: 'local', checklist: [box('one')] });
  await rm(join(other, '.dummy-proof'), { recursive: true });
  await createProject(other, { documents: 'local', checklist: [box('one')] });
});

it('says that the project is gone when it is', async () => {
  const project = await start();
  await rm(file(project, '.'), { recursive: true });
  for (const call of [
    () => prove(project, stage, 'one'),
    () => readState(project),
    () => sign(project, ''),
  ]) {
    await expect(call()).rejects.toMatchObject({ code: 'no-project' });
  }
  expect((await readdir(project.root)).sort()).toEqual(['docs', 'ready.md']);
});

describe('what the engine does not trust', () => {
  it('names the two versions when a state is newer than it', async () => {
    const project = await start();
    await put(project, 'state.json', '{ "schema": 7, "stage": 2 }');
    for (const call of [() => openProject(project.root), () => readState(project), () => signed(project)]) {
      await expect(call()).rejects.toMatchObject({
        code: 'newer',
        message: expect.stringMatching(/version 7.*version 1/),
      });
    }
    expect(await text(project, 'state.json')).toBe('{ "schema": 7, "stage": 2 }');
  });

  it('takes a proof that has not its form for none, and the other boxes stay', async () => {
    const project = await start();
    await prove(project, stage, 'one');
    await prove(project, stage, 'two');
    const { boxes } = await gateOf(project, stage);
    const path = `proofs/${boxes[0]?.proof}.yaml`;
    const real = await text(project, path);
    for (const [right, wrong] of [
      ['files:\n  - ready.md', 'files: ready.md'],
      ['passed: true', 'passed: true\nreason: whatever'],
      ['passed: true', 'passed: true\ncommand: npm test'],
      ['passed: true', 'passed: true\ncount: { tests: 12 }'],
      ['passed: true', 'passed: true\noutput: 12'],
    ] as const) {
      expect(real).toContain(right);
      await put(project, path, real.replace(right, wrong));
      const seen = (await gateOf(project, stage)).boxes;
      expect(
        seen.map(({ status, last }) => [status, last?.passed]),
        wrong[1],
      ).toEqual([
        ['empty', undefined],
        ['ticked', true],
      ]);
    }
  });

  it('is not fooled by a box ticked by hand', async () => {
    const project = await start();
    const written = await text(project, 'stages/0.yaml');
    const missing = async (changed: string) => {
      await put(project, 'stages/0.yaml', changed);
      return (await gateOf(project, stage)).missing;
    };
    expect(await missing(written.replaceAll('status: empty', 'status: waived'))).toEqual(['one', 'two']);
    expect(await missing(written.replaceAll('status: empty', 'status: ticked'))).toEqual(['one', 'two']);
    expect(await missing(written.replaceAll('status: empty', 'status: ticked\n    proof: made-up'))).toEqual([
      'one',
      'two',
    ]);
    // The proof of a box is not the proof of another.
    await put(project, 'stages/0.yaml', written);
    await prove(project, stage, 'one');
    const proof = (await gateOf(project, stage)).boxes[0]?.proof;
    expect(await missing(written.replaceAll('status: empty', `status: ticked\n    proof: ${proof}`))).toEqual(
      ['two'],
    );
  });

  it('has no gate without a box', async () => {
    const root = await folder();
    await expect(createProject(root, { documents: 'repository', checklist: [] })).rejects.toThrow('box');
    expect(await readdir(root)).toEqual([]);
    const project = await start();
    await put(project, 'stages/0.yaml', 'stage: 0\nboxes: []\n');
    await expect(gateOf(project, stage)).rejects.toMatchObject({ code: 'damaged' });
  });

  it('refuses a checklist with the same box twice, or an unknown kind of proof', async () => {
    const root = await folder();
    for (const checklist of [
      [box('one'), box('one')],
      [box('one', { type: 'promise' } as never)],
      [{ id: 'one', label: 'One' } as never],
      [{ ...box('one'), label: '' }],
    ]) {
      await expect(createProject(root, { documents: 'local', checklist })).rejects.toMatchObject({
        code: 'damaged',
      });
    }
  });

  it.each(['', '{ "sch', '[]', '{ "schema": 1, "stage": 9, "status": "open", "batches": [] }'])(
    'stops at a damaged state and leaves it there: %j',
    async (damaged) => {
      const project = await start();
      await put(project, 'state.json', damaged);
      await expect(prove(project, stage, 'one')).rejects.toMatchObject({
        code: 'damaged',
      });
      expect(await text(project, 'state.json')).toBe(damaged);
    },
  );

  it.each(['boxes: [', 'boxes: 3', 'boxes:\n  - id: one\n    id: two\n', '- one'])(
    'stops at a damaged checklist and leaves it there: %j',
    async (damaged) => {
      const project = await start();
      await put(project, 'stages/0.yaml', damaged);
      await expect(prove(project, stage, 'one')).rejects.toMatchObject({
        code: 'damaged',
      });
      expect(await text(project, 'stages/0.yaml')).toBe(damaged);
    },
  );

  it('does not start a project over another, nor open a folder that is not one', async () => {
    const project = await start();
    await expect(
      createProject(project.root, { documents: 'local', checklist: [box('one')] }),
    ).rejects.toMatchObject({ code: 'exists' });
    await expect(openProject(await folder())).rejects.toMatchObject({ code: 'no-project' });
    await expect(openProject(join(project.root, 'gone'))).rejects.toMatchObject({ code: 'no-project' });
  });

  it('refuses what does not have its form, with a reason the app can say', async () => {
    const project = await start();
    const plan = { id: 'a', adr: 'docs/adr/1.md', tests: ['it works'] };
    const calls: [string, (...wrong: never[]) => Promise<unknown>][] = [
      ['outside', () => planBatches(project, [{ ...plan, adr: 3 as never }])],
      ['damaged', () => planBatches(project, [{ ...plan, tests: 'it works' as never }])],
      ['damaged', () => planBatches(project, [{ ...plan, tests: [3 as never] }])],
      ['damaged', () => planBatches(project, undefined as never)],
      ['outside', () => planBatches(project, [null as never])],
      ['damaged', () => waive(project, stage, 'one', undefined as never)],
      ['outside', () => gateOf(project, 'kickoff' as never)],
      ['outside', () => gateOf(project, undefined as never)],
      ['outside', () => pathInside(project, 'a\0b')],
      ['outside', () => pathInside(project, 3 as never)],
      ['damaged', () => advance(project, undefined as never)],
      ['outside', () => startBatch(project, undefined as never, next)],
    ];
    for (const [code, call] of calls) {
      await expect(call(), String(call)).rejects.toMatchObject({ name: 'EngineError', code });
    }
    expect((await gateOf(project, stage)).missing).toEqual(['one', 'two']);
    const root = await folder();
    await expect(
      createProject(root, { documents: 'both' as never, checklist: [box('one')] }),
    ).rejects.toMatchObject({ code: 'damaged' });
    expect(await readdir(root)).toEqual([]);
    // It could be written, and never read again.
    await expect(
      createProject(root, { documents: 'local', checklist: [{ ...box('one'), label: 'a'.repeat(2 ** 20) }] }),
    ).rejects.toMatchObject({ code: 'damaged' });
  });

  it.skipIf(process.platform === 'win32')('waits for no pipe put in place of a file', async () => {
    for (const path of ['person.jsonl', 'journal.jsonl', 'state.json', 'stages/0.yaml']) {
      const project = await start();
      await rm(file(project, path));
      execFileSync('mkfifo', [file(project, path)]);
      await expect(waive(project, stage, 'one', 'Not here'), path).rejects.toMatchObject({ code: 'damaged' });
    }
  });

  it('follows no link out of the project', async () => {
    const outside = await folder();
    const root = await folder();
    await symlink(outside, join(root, '.dummy-proof'));
    await expect(createProject(root, { documents: 'local', checklist: [box('one')] })).rejects.toMatchObject({
      code: 'outside',
    });
    expect(await readdir(outside)).toEqual([]);

    const project = await start();
    await mkdir(join(project.root, 'code'));
    await symlink(outside, join(project.root, 'code/out'));
    await symlink(join(outside, 'not-there'), join(project.root, 'code/dangling'));
    for (const path of ['code/out', 'code/out/a.ts', 'code/dangling', 'code/dangling/a.ts', '/etc/hosts']) {
      await expect(pathInside(project, path), path).rejects.toMatchObject({ code: 'outside' });
    }
    expect(await pathInside(project, 'code/new/a.ts')).toBe(join(project.root, 'code/new/a.ts'));
    expect(await pathInside(project, join(project.root, 'code'))).toBe(join(project.root, 'code'));
    expect(await pathInside(project, '..a/b')).toBe(join(project.root, '..a/b'));
    // The same folder by another name, as /tmp on macOS.
    await symlink(project.root, join(outside, 'here'));
    expect(await pathInside(project, join(outside, 'here/code/a.ts'))).toBe(join(project.root, 'code/a.ts'));
  });

  it('writes what the person did, without a name, and reads past a line cut short', async () => {
    const project = await start();
    await put(project, 'person.jsonl', '{"act":"sig');
    await waive(project, stage, 'one', 'Not for this one');
    await waive(project, stage, 'two', 'Nor this one');
    await signed(project);
    await advance(project, next);
    const lines = (await text(project, 'person.jsonl')).trimEnd().split('\n').slice(1);
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      {
        at: expect.any(String),
        by: 'the person',
        act: 'waive',
        place: stage,
        box: 'one',
        reason: 'Not for this one',
      },
      {
        at: expect.any(String),
        by: 'the person',
        act: 'waive',
        place: stage,
        box: 'two',
        reason: 'Nor this one',
      },
      { at: expect.any(String), by: 'the person', act: 'sign', place: stage, gate: expect.any(String) },
    ]);
    const events = (await text(project, 'journal.jsonl')).trimEnd().split('\n');
    expect(events.map((line) => JSON.parse(line).event)).toEqual([
      'created',
      'waived',
      'waived',
      'signed',
      'stage',
    ]);
  });
});

it('ends with the signature of the last stage', async () => {
  const project = await start();
  await put(project, 'state.json', (await text(project, 'state.json')).replace('"stage": 0', '"stage": 7'));
  await put(project, 'stages/7.yaml', await text(project, 'stages/0.yaml'));
  for (const id of ['one', 'two']) await waive(project, { stage: 7 }, id, 'Not here');
  await signed(project);
  expect(await readState(project)).toMatchObject({ stage: 7, status: 'signed' });
  await expect(advance(project, next)).rejects.toMatchObject({ code: 'too-soon' });
});
