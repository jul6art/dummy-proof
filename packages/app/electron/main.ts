import { watch } from 'node:fs';
import { realpath } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  choiceAt,
  costsFile,
  type Keys,
  keepAgreements,
  markOfLine,
  modelsFile,
  type PackSources,
  placeAtWork,
  placesFile,
  readProgress,
  readState,
  rememberHeads,
  type Signal,
  sessionFile,
  useKeys,
} from '@dummy-proof/engine';
import type { Brought } from '@dummy-proof/engine/person';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  Notification,
  nativeImage,
  nativeTheme,
  protocol,
  session,
  shell,
} from 'electron';
import { type Beginning, claudeCode, ofIts } from './adapters.ts';
import { describeAgent, environmentHere, type Installed, locateAgent } from './agent.ts';
import { Agents, adapters, checkAgent, offered } from './agents.ts';
import { checkAlerts, noticeOf, readAlerts } from './alerts.ts';
import {
  askOf,
  awayOf,
  changeOf,
  failureOf,
  goOnOf,
  letterOf,
  lookOf,
  messageOf,
  returnOf,
  troubleOf,
} from './answers.ts';
import type {
  Added,
  Agent,
  AgentName,
  Begun,
  Chosen,
  DefectSeen,
  DefectSent,
  Display,
  Language,
  Project,
  Settings,
} from './api.ts';
import { checkChannel, Phones } from './away.ts';
import { Badge, badgeText, placeOf } from './badge.ts';
import { bytesOf, contentOf, piecesOf } from './brief.ts';
import { take } from './camera.ts';
import { checkCosts, OwnCosts } from './costs.ts';
import { checkReport, pageOf, systemOf } from './defects.ts';
import { closeRecord, printRecord, showRecord } from './delivery.ts';
import { actOnDemo, checkDemoAct, demoHere, demoSeen } from './demo.ts';
import { draw } from './drawing.ts';
import { readJson, writeJson } from './files.ts';
import { projectsIn } from './finding.ts';
import { Gauges } from './gauges.ts';
import { Hearing } from './hearing.ts';
import type { Images } from './images.ts';
import { keysIn } from './keys.ts';
import { startLineOf } from './launcher.ts';
import { leaveOf } from './leave.ts';
import { opensOutside } from './links.ts';
import { menuOf } from './menu.ts';
import { checkModels, isOther, Models } from './models.ts';
import { numbers } from './numbers.ts';
import { OwnRules } from './own-rules.ts';
import { origin, scheme, serve } from './page.ts';
import { writePlaces } from './places.ts';
import { checkPlaces, checkPreviewAct, Previews } from './preview.ts';
import { Sites } from './preview-rules.ts';
import { type KnownProject, ProgressReader, ProjectList } from './projects.ts';
import { checkQuick, wordsOf } from './quick.ts';
import { checkKeys, checkSize, checkStart, checkText, Sessions } from './sessions.ts';
import { checkSettings, defaultSettings, readSettings, writeSettings } from './settings.ts';
import { speechOf } from './speech.ts';
import { notOpened, pilotsIn } from './start.ts';
import { vault } from './vault.ts';
import { Windows } from './windows.ts';
import {
  checkAnswers,
  checkApproval,
  checkAs,
  checkChoices,
  checkEntering,
  checkLate,
  checkMarks,
  checkPart,
  checkPaths,
  checkPins,
  checkPlace,
  checkRemark,
  checkRemarks,
  checkRuleAnswer,
  checkStage,
  checkWanted,
  checkWords,
  Workspaces,
} from './workspaces.ts';

const beside = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Answers the interface, and nobody else. */
function answer(channel: string, act: (...message: unknown[]) => unknown): void {
  ipcMain.handle(channel, ({ senderFrame }, ...message: unknown[]) => {
    if (senderFrame?.origin !== origin) throw new Error('Not the interface');
    return act(...message);
  });
}

function apply({ theme, language }: Settings): void {
  writePlaces(app.getPath('userData'), language);
  // The style sheets follow this one, through prefers-color-scheme.
  nativeTheme.themeSource = theme;
  const menu = menuOf(language, { platform: process.platform, development: !app.isPackaged });
  Menu.setApplicationMenu(menu && Menu.buildFromTemplate(menu));
}

/** Gives back the settings, which are the person's to change. */
function serveSettings(): () => Settings {
  const file = join(app.getPath('userData'), 'settings.json');
  let settings = readSettings(file, defaultSettings(app.getPreferredSystemLanguages()));
  apply(settings);
  answer('settings:read', () => settings);
  answer('settings:save', (message) => {
    const asked = checkSettings(message);
    writeSettings(file, asked);
    settings = asked;
    apply(asked);
  });
  return () => settings;
}

/** Gives back whether the system shows something when the person looks elsewhere. */
function serveAlerts(): () => boolean {
  const file = join(app.getPath('userData'), 'alerts.json');
  let alerts = readAlerts(file);
  answer('alerts:read', () => alerts);
  answer('alerts:save', (message) => {
    const asked = checkAlerts(message);
    writeJson(file, asked);
    alerts = asked;
  });
  return () => alerts.notices;
}

/** The plugin reads this file too: what changes there is true at once. */
const costsPath = () => join(app.getPath('userData'), costsFile);
const modelsPath = () => join(app.getPath('userData'), modelsFile);
/** The agents that a project can be started with. An installed app has no other than the proven ones. */
const agentsHere = () => offered(app.isPackaged ? '' : process.env.DUMMY_PROOF_AGENTS);

/** Gives what a session starts with: the file as the person left it, whatever was written there since, and its mark. */
function serveCosts(costs: OwnCosts): () => string {
  answer('costs:read', () => ({ costs: costs.get(), isStrange: costs.isStrange }));
  answer('costs:save', (message) => costs.set(checkCosts(message)));
  return () => {
    costs.putRight();
    return markOfLine(costs.get().statusLine);
  };
}

/** What the app alone writes in its folder is written again when the system says that another program has changed it. */
function keepOwn(folder: string, files: Record<string, { putRight(): unknown }>): void {
  const watcher = watch(folder, { persistent: false }, (_, name) => {
    try {
      if (name !== null && Object.hasOwn(files, name)) files[name]?.putRight();
    } catch (error) {
      // Windows, when another program holds it for long. It is said again once that one lets it go.
      console.error(error);
    }
  });
  watcher.on('error', console.error);
}

/** The number on the icon of the app, as each system has it. */
function badgeOf(windows: Windows, language: () => Language): (count: number) => void {
  if (process.platform !== 'win32') return (count) => app.setBadgeCount(count);
  const strip = nativeImage.createFromBuffer(Buffer.from(numbers, 'base64'));
  return (count) => {
    const image = count > 0 ? strip.crop(placeOf(count)) : null;
    const words = count > 0 ? badgeText(language(), count) : '';
    for (const window of windows.all) window.setOverlayIcon(image, words);
  };
}

/** Tells the interface what happens in a project, and the system when the person looks elsewhere. */
function ringIn(
  windows: Windows,
  list: ProjectList,
  { language, hasNotices }: { language: () => Language; hasNotices: () => boolean },
): (path: string, signal: Signal) => void {
  // One that nobody holds could go away with its click.
  const shown = new Map<string, Notification>();
  return (path, signal) => {
    // In one window: two of them would make its sound twice.
    windows.tell({ where: path }, 'project:signal', path, signal);
    if (windows.all.some((window) => window.isFocused()) || !hasNotices() || !Notification.isSupported())
      return;
    const notice = noticeOf(language(), signal, list.nameOf(path));
    if (!notice) return;
    // One for each project: the last one says where it is.
    shown.get(path)?.close();
    const one = new Notification(notice);
    shown.set(path, one);
    one.on('click', () => {
      windows.show(path);
      windows.tell({ where: path }, 'project:show', path);
    });
    one.show();
  };
}

function serveProjects(
  windows: Windows,
  language: () => Language,
  costs: OwnCosts,
): {
  list: ProjectList;
  workspaces: Workspaces;
  gauges: Gauges;
  models: Models;
  agents: Agents;
  /** Something is different in a project: the interface reads it again, and so does the number on the icon. */
  changed: (path: string) => void;
} {
  const list = new ProjectList(join(app.getPath('userData'), 'projects.json'));
  const progresses = new ProgressReader(readProgress);
  const agents = new Agents(join(app.getPath('userData'), 'agents.json'), agentsHere);
  const describe = async ({ path, name }: KnownProject): Promise<Project> => {
    const progress = await progresses.of(path);
    const isApart = windows.isApart(path) ? { isApart: true as const } : {};
    const agent = agents.of(path);
    const its = agent === 'claude-code' ? {} : { agent };
    const isToApprove = agents.waiting.has(path) ? { isToApprove: true as const } : {};
    return { path, name, ...(progress ? { progress } : {}), ...isApart, ...its, ...isToApprove };
  };
  const pick = async (property: 'openDirectory' | 'openFile', ...more: 'noResolveAliases'[]) => {
    const { filePaths } = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() ?? windows.main, {
      properties: [property, 'createDirectory', ...more],
    });
    return filePaths[0];
  };
  answer('projects:list', () => Promise.all(list.all().map(describe)));
  answer('folder:choose', async () => {
    const picked = await pick('openDirectory');
    if (!picked) return undefined;
    // One folder, one path: a link to it is not another project.
    const path = await realpath(picked);
    list.chosen(path);
    return { path, ...(await workspaces.holds(path)) };
  });
  // The interface names no folder: the person points at one, and what is found in it is read here.
  answer('projects:add', async (): Promise<Added | undefined> => {
    const picked = await pick('openDirectory');
    if (!picked) return undefined;
    const found = await projectsIn(await realpath(picked));
    return { found: found.length, added: list.add(found) };
  });
  answer('folder:look', async (message): Promise<Chosen> => {
    const path = list.check(message);
    return { path, ...(await workspaces.holds(path)) };
  });
  const briefs = new Set<string>();
  answer('brief:choose', async () => {
    const picked = await pick('openFile');
    if (picked) briefs.add(picked);
    return picked;
  });
  const tell = (path: string) => {
    windows.tell('all', 'project:changed', path);
    void badge.look(path);
  };
  // Nothing waits for them in a project that they took off their list.
  const badge = new Badge(
    async (path) => (list.has(path) ? workspaces.countFor(path) : 0),
    badgeOf(windows, language),
  );
  const workspaces = new Workspaces(agreementsFile(), packSources(), tell);
  const data = app.getPath('userData');
  const models = new Models(modelsPath());
  answer('project:save-models', (project, message) => {
    const path = list.check(project);
    models.save(path, checkModels(message, agents.of(path)));
  });
  const gauges = new Gauges(
    { folder: join(data, 'gauges'), file: join(data, 'spent.json') },
    async (path) => {
      // The project may be gone, or half written: what it costs then is of no stage.
      const state = await readState({ root: path, documents: 'repository' }).catch(() => undefined);
      const done = state?.batches.flatMap(({ id, status }) => (status === 'done' ? [id] : []));
      return state && { stage: state.stage, ...placeAtWork(state), done: done ?? [] };
    },
    () => costs.get(),
    (path) => windows.tell('all', 'project:gauged', path),
  );
  const [rules, sites] = [new OwnRules(join(data, 'rules.json')), new Sites(join(data, 'sites.json'))];
  const phones = new Phones(join(data, 'channels.json'));
  keepOwn(data, {
    [costsFile]: costs,
    'rules.json': rules,
    'sites.json': sites,
    'channels.json': phones,
    'agents.json': agents,
    [basename(agreementsFile())]: {
      putRight: () => keepAgreements(agreementsFile()).catch(console.error),
    },
  });
  workspaces.ownRules = rules;
  workspaces.phones = phones;
  workspaces.language = language;
  workspaces.draw = draw;
  workspaces.take = take;
  workspaces.print = printRecord;
  workspaces.show = showRecord;
  workspaces.version = app.getVersion();
  let environment: Promise<NodeJS.ProcessEnv> | undefined;
  workspaces.environment = () => {
    environment ??= environmentHere();
    return environment;
  };
  windows.main.on('closed', closeRecord);
  const previews = new Previews(windows, sites, (path, seen) =>
    windows.tell({ where: path }, 'project:previewed', path, seen),
  );
  answer('costs:measured', () => gauges.measured());
  answer('project:detach', (message) => {
    const path = list.check(message);
    // Its page belongs to the window that it was in.
    windows.detach(path, () => {
      previews.close(path);
      tell(path);
    });
  });
  answer('project:show-window', (path) => windows.show(list.check(path)));
  workspaces.preview = (path, address) => previews.of(path).ask(address);
  answer('project:preview', (path) => previews.of(list.check(path)).seen);
  answer('project:open-preview', (path, address) => previews.open(list.check(path), checkWords(address)));
  answer('project:place-preview', (path, places) =>
    previews.of(list.check(path)).place(places === undefined ? undefined : checkPlaces(places)),
  );
  answer('project:act-on-preview', (path, act) => previews.of(list.check(path)).act(checkPreviewAct(act)));
  answer('project:demo', (path) => demoSeen({ root: list.check(path) }));
  answer('project:act-on-demo', async (message, act, name) => {
    const path = list.check(message);
    return actOnDemo(await demoHere({ root: path }), checkDemoAct(act), checkWords(name), {
      copy: (text) => clipboard.writeText(text),
      open: (address) => void shell.openExternal(address).catch(console.error),
      signIn: (at) => previews.of(path).signIn(at),
    });
  });
  answer('project:leave-defect', (path) => workspaces.closeDefect(list.check(path), false));
  answer('project:correct-defect', async (message) => {
    const path = list.check(message);
    const folder = await pick('openDirectory');
    return folder && workspaces.correct(path, folder);
  });
  answer('project:answer-correction', (path, isToOpen) =>
    workspaces.answerCorrection(list.check(path), isToOpen === true),
  );
  answer('project:keeping', (path) => workspaces.keeping(list.check(path)));
  answer('project:remember', (path, remark) => workspaces.remember(list.check(path), checkRemark(remark)));
  answer('rules:choose', async () => {
    // A link that they choose is where the agent reads it, and not only what it leads to.
    const picked = await pick('openFile', 'noResolveAliases');
    return picked && workspaces.nameRules(picked);
  });
  answer('project:answer-rule', (path, message) =>
    workspaces.answerRule(list.check(path), checkRuleAnswer(message)),
  );
  answer('project:take-page', async (message) => {
    const path = list.check(message);
    const page = await previews.of(path).take();
    return page && workspaces.keepPage(path, page);
  });
  answer('project:drop-pages', (path) => workspaces.dropPages(list.check(path)));
  answer('project:send-corrections', (path, pins) =>
    workspaces.sendCorrections(list.check(path), checkPins(pins)),
  );
  answer('project:reports', (path) => workspaces.reports(list.check(path)));
  answer('project:take-out', (path, batch, ids) =>
    workspaces.takeOut(list.check(path), checkText(batch), checkPaths(ids)),
  );
  answer('project:allow-site', (path, site) => previews.of(list.check(path)).allow(checkText(site)));
  answer('project:take-back-site', (path, site) => previews.of(list.check(path)).takeBack(checkText(site)));
  answer('projects:begin', async (message, idea, brief, after, adopts): Promise<Begun> => {
    const path = list.check(message);
    if (typeof idea !== 'string') throw new Error('Not a text');
    if (brief !== undefined && !briefs.has(brief as string)) throw new Error('Not a chosen file');
    const pieces = await piecesOf(idea, brief as string | undefined, language());
    if (!pieces) return 'not-text';
    return workspaces.begin(path, pieces, after === undefined ? undefined : checkAs(after), adopts === true);
  });
  answer('project:entry', (path) => workspaces.entry(list.check(path)));
  answer('projects:enter', (path, given) => workspaces.enter(list.check(path), checkEntering(given)));
  answer('project:want-change', (path, words) => workspaces.want(list.check(path), checkWords(words)));
  answer('project:small', (path) => workspaces.small(list.check(path)));
  answer('project:accept-small', (path, print) => workspaces.acceptSmall(list.check(path), checkText(print)));
  answer('project:leave-small', (path, print, words) =>
    workspaces.leaveSmall(
      list.check(path),
      checkText(print),
      words === undefined ? undefined : checkWords(words),
    ),
  );
  answer('project:review-small', (path, batch) => workspaces.reviewSmall(list.check(path), checkText(batch)));
  answer('project:drop-small', (path, batch) => workspaces.dropSmall(list.check(path), checkText(batch)));
  answer('project:skip-online', (path) => workspaces.skipOnline(list.check(path)));
  answer('project:prepare-delivery', (path) => workspaces.prepareDelivery(list.check(path)));
  answer('project:small-batches', (path) => workspaces.smallBatches(list.check(path)));
  answer('project:catch-up', (path) => workspaces.catchUp(list.check(path)));
  answer('projects:open', (message, agent) => {
    const path = list.check(message);
    const wasOpened = list.all().some((one) => one.path === path && one.lastOpened);
    if (agent !== undefined && !wasOpened) agents.choose(path, checkAgent(agent, agentsHere()));
    const project = list.opened(path, new Date());
    void badge.look(path);
    return describe(project);
  });
  answer('projects:forget', async (message) => {
    const path = list.check(message);
    const isThere = (await progresses.of(path)) !== undefined;
    windows.close(path);
    await workspaces.endAgent(path);
    workspaces.leave(path);
    list.forget(path);
    void badge.look(path);
    phones.choose(path, undefined);
    previews.close(path);
    // Added again, a project that is still there is as they left it.
    if (isThere) return;
    gauges.forget(path);
    models.forget(path);
    agents.forget(path);
    previews.forget(path);
  });
  answer('project:waiting', (path) => workspaces.waiting(list.check(path)));
  answer('project:strangers', (path) => workspaces.strangers(list.check(path)));
  answer('project:answer-strangers', (path, print, isTaken) =>
    workspaces.answerStrangers(list.check(path), checkText(print), isTaken === true),
  );
  answer('project:agree', async (message, print) => {
    const path = list.check(message);
    const isAgreed = await workspaces.agree(path, checkText(print));
    // It is kept out of the project: nothing changes there.
    void badge.look(path);
    return isAgreed;
  });
  answer('project:checklist', (path, stage) =>
    workspaces.checklist(list.check(path), stage === undefined ? undefined : checkStage(stage)),
  );
  answer('project:output', (path, place, box) =>
    workspaces.output(list.check(path), checkPlace(place), checkText(box)),
  );
  answer('project:logs', (path, open) =>
    workspaces.logs(list.check(path), open === undefined ? undefined : checkText(open)),
  );
  const maybe = (text: unknown) => (text === undefined ? undefined : checkText(text));
  answer('project:files', (path, since, open) =>
    workspaces.files(list.check(path), maybe(since), maybe(open)),
  );
  answer('project:file', (path, name, since, isShown) =>
    workspaces.file(list.check(path), checkText(name), maybe(since), isShown === true),
  );
  answer('project:files-changed', (path) => workspaces.filesChanged(list.check(path)));
  answer('project:reveal-file', async (path, name) => {
    const at = await workspaces.fileAt(list.check(path), checkText(name));
    if (at) shell.showItemInFolder(at);
    return at !== undefined;
  });
  answer('project:findings', (path, place) => workspaces.findings(list.check(path), checkPlace(place)));
  answer('project:sign', (path, print) => workspaces.sign(list.check(path), checkText(print)));
  answer('project:where', (path) => workspaces.where(list.check(path)));
  answer('project:asked', (path) => workspaces.asked(list.check(path)));
  answer('project:rule', (path, answers) => workspaces.rule(list.check(path), checkAnswers(answers)));
  answer('project:identity', (path) => workspaces.identity(list.check(path)));
  answer('project:fill', (path, field, words) =>
    workspaces.fill(list.check(path), checkText(field), checkText(words)),
  );
  answer('project:usual', (path) => workspaces.usual(list.check(path)));
  answer('project:repository', (path, remote) =>
    workspaces.repository(list.check(path), remote === undefined ? undefined : checkText(remote)),
  );
  answer('project:kit', (path, holder) => workspaces.kit(list.check(path), checkWords(holder)));
  answer('project:approve-kit', (path, approval) =>
    workspaces.approveKit(list.check(path), checkApproval(approval)),
  );
  answer('project:commit-kit', (path, message) =>
    workspaces.commitKit(list.check(path), checkWords(message)),
  );
  answer('project:choose-license', async (message) => {
    const path = list.check(message);
    const picked = await pick('openFile');
    return picked && workspaces.bringLicense(path, await contentOf(picked));
  });
  answer('project:to-sign', (path, place, box) =>
    workspaces.toSign(list.check(path), checkPlace(place), checkText(box)),
  );
  answer('project:sign-box', (path, place, box, print) =>
    workspaces.signBox(list.check(path), checkPlace(place), checkText(box), checkText(print)),
  );
  answer('project:join-image', async (message, place, box) => {
    const [path, at, name] = [list.check(message), checkPlace(place), checkText(box)];
    const picked = await pick('openFile');
    if (!picked) return undefined;
    // Drawn again: where and when a photo was taken stays in the file of the person.
    const image = nativeImage.createFromBuffer((await bytesOf(picked)) ?? Buffer.alloc(0));
    return workspaces.joinImage(path, at, name, image.toPNG());
  });
  answer('project:take-site', (path, place, box, address) =>
    workspaces.takeSite(list.check(path), checkPlace(place), checkText(box), checkText(address)),
  );
  answer('project:remove-joined', (path, place, box, image) =>
    workspaces.removeJoined(list.check(path), checkPlace(place), checkText(box), checkText(image)),
  );
  answer('project:showcase', (path) => workspaces.showcase(list.check(path)));
  answer('project:write-badges', (path, print) => workspaces.writeBadges(list.check(path), checkText(print)));
  answer('project:delivery', (path) => workspaces.delivery(list.check(path)));
  answer('project:make-delivery', (path, brief) => workspaces.makeDelivery(list.check(path), brief === true));
  answer('project:show-delivery', (path, part) =>
    workspaces.showDelivery(list.check(path), part === undefined ? undefined : checkPart(part)),
  );
  answer('project:reveal-delivery', async (path) => {
    const record = await workspaces.record(list.check(path));
    if (record) shell.showItemInFolder(record.pdf);
  });
  answer('project:mockups', (path) => workspaces.mockups(list.check(path)));
  answer('project:records', (path, picked) => workspaces.records(list.check(path), checkPaths(picked)));
  answer('project:accept-records', (path, records) =>
    workspaces.acceptRecords(list.check(path), checkMarks(records)),
  );
  answer('project:refuse-change', (path, records, reason) =>
    workspaces.refuseChange(list.check(path), checkMarks(records), checkText(reason)),
  );
  answer('project:run-batches', (path, batches) =>
    workspaces.runBatches(list.check(path), checkPaths(batches)),
  );
  answer('project:stop-after', (path) => workspaces.stopAfter(list.check(path)));
  answer('project:return-to', (path, batch, undone) =>
    workspaces.returnTo(list.check(path), checkText(batch), checkPaths(undone)),
  );
  answer('project:choose-mockups', (path, choices) =>
    workspaces.chooseMockups(list.check(path), checkChoices(choices)),
  );
  answer('project:bring-logos', async (message, element) => {
    const [path, name] = [list.check(message), checkText(element)];
    const { filePaths } = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow() ?? windows.main, {
      properties: ['openFile', 'multiSelections'],
    });
    if (filePaths.length === 0) return undefined;
    const files: Brought[] = [];
    for (const file of filePaths) {
      const content = await bytesOf(file);
      // Drawn again, unless it is made of shapes, whatever its name says: where and when it was made stays in the file of the
      // person. One that is cut is no image any more.
      const image = content && nativeImage.createFromBuffer(content);
      const said = image?.isEmpty() && content?.[0] !== 0x89 ? content : image?.toPNG();
      files.push({ name: basename(file), ...(said ? { content: said } : {}) });
    }
    return workspaces.bringLogos(path, name, files);
  });
  answer('project:workarounds', (path) => workspaces.workarounds(list.check(path)));
  answer('project:look-up', (path) => workspaces.lookUp(list.check(path)));
  answer('project:check-workaround', (path, id, isToCheck) =>
    workspaces.checkWorkaround(list.check(path), checkText(id), isToCheck === true),
  );
  answer('project:screens', (path) => workspaces.screens(list.check(path)));
  answer('project:look-at', (path, print, remarks) =>
    workspaces.lookAt(list.check(path), checkText(print), checkRemarks(remarks)),
  );
  answer('project:take-screens', (path) => workspaces.takeScreens(list.check(path)));
  answer('project:readings', (path) => workspaces.readings(list.check(path)));
  answer('project:choose-reading', async (message, as, what) => {
    const [path, use] = [list.check(message), checkAs(as)];
    const picked = await pick(what === 'file' ? 'openFile' : 'openDirectory');
    return picked && workspaces.openReading(path, picked, use);
  });
  answer('project:close-reading', (path, name) => workspaces.closeReading(list.check(path), checkText(name)));
  answer('project:answer-waiver', (path, id, seen, reason) =>
    workspaces.answerWaiver(
      list.check(path),
      checkText(id),
      seen === '' ? '' : checkText(seen),
      reason === undefined ? undefined : checkText(reason),
    ),
  );
  answer('project:buttons', (path) => workspaces.buttons(list.check(path)));
  answer('project:ask-for-message', (path, to) => workspaces.askForMessage(list.check(path), list.check(to)));
  answer('project:proposed-message', (path, to) =>
    workspaces.proposedMessage(list.check(path), list.check(to)),
  );
  answer('project:send-message', (path, to, text) =>
    workspaces.sendMessage(list.check(path), list.check(to), checkWords(text)),
  );
  answer('project:without', (path) => workspaces.without(list.check(path)));
  answer('project:set-pace', (path, waits) => workspaces.setPace(list.check(path), waits === true));
  answer('project:sign-late', (path, stages) => workspaces.signLate(list.check(path), checkLate(stages)));
  answer('project:want-instead', (path, wanted) =>
    workspaces.wantInstead(list.check(path), checkWanted(wanted)),
  );
  answer('project:away', (path) => workspaces.away(list.check(path)));
  answer('project:step-away', (path, channel) =>
    workspaces.stepAway(list.check(path), channel === undefined ? undefined : checkChannel(channel)),
  );
  answer('project:come-back', (path) => workspaces.comeBack(list.check(path)));
  answer('project:messages', (path) => workspaces.messages(list.check(path)));
  answer('project:close-message', (path, id) => workspaces.closeMessage(list.check(path), checkText(id)));
  answer('project:gates', (path) => workspaces.gates(list.check(path)));
  answer('app:version', () => app.getVersion());
  answer('project:connections', (path) => workspaces.connections(list.check(path)));
  return { list, workspaces, gauges, models, agents, changed: tell };
}

/** Where the packs are: the one that comes with the app, and the ones the person added. */
const packSources = (): PackSources => ({
  core: app.isPackaged ? join(process.resourcesPath, 'pack-core') : beside('../../../pack-core'),
  packs: join(app.getPath('userData'), 'packs'),
  guard: [process.execPath, join(pluginFolder(), 'dist/guard.mjs')],
});

/** The plugin, as the agent of this system can start it. Its packages hold no other. */
const pluginFolder = (): string => {
  if (app.isPackaged) return join(process.resourcesPath, 'plugin');
  return beside(process.platform === 'win32' ? '../../../plugin/dist/windows' : '../../../plugin');
};

/** What the person agreed to, for each project. The plugin reads it too, to know what a proof can run. */
const agreementsFile = () => join(app.getPath('userData'), 'agreements.json');

function serveSessions(
  windows: Windows,
  { list, workspaces, gauges, models, agents, changed }: ReturnType<typeof serveProjects>,
  {
    language,
    display,
    lineOf,
    keys,
  }: { language: () => Language; display: () => Display; lineOf: () => string; keys: Keys },
): Sessions {
  const settings = join(app.getPath('userData'), sessionFile);
  // Above the settings of the project, which came with it: it could turn off the hooks that hold the agent, have them
  // run by another program, or bring agreements of its own.
  const env = {
    // The hooks and the server of the plugin run with this program: nothing else has to be installed.
    DUMMY_PROOF_RUNTIME: process.execPath,
    DUMMY_PROOF_AGREEMENTS: agreementsFile(),
    // It tells what the person did from what another program writes. The key that signs stays here.
    DUMMY_PROOF_PERSON: keys.key,
    // Without the last lines of what they did, nothing in the project says that some are missing.
    DUMMY_PROOF_HEADS: keys.heads ?? '',
    // The starter kit is read there, for the agent to propose its own words.
    DUMMY_PROOF_CORE: packSources().core,
    DUMMY_PROOF_PACKS: packSources().packs,
    DUMMY_PROOF_COSTS: costsPath(),
    // The words of the buttons, for the agent to name the one that is there.
    DUMMY_PROOF_PLACES: join(app.getPath('userData'), placesFile),
    // With what each role works, read each time one of them starts.
    DUMMY_PROOF_MODELS: modelsPath(),
    // The only status line of the person that this session runs.
    DUMMY_PROOF_LINE: lineOf(),
    // The status line leaves there what the agent says of itself.
    DUMMY_PROOF_GAUGES: join(app.getPath('userData'), 'gauges'),
  };
  // Of the settings, only this one is a line for a shell.
  const statusLine = { type: 'command', command: startLineOf('status', pluginFolder(), 'claude-code') };
  let wanted: object = {};
  /** Another program could turn off there what holds the agent, or bring it other agreements. */
  const putRight = () => {
    if (!isDeepStrictEqual(readJson(settings), wanted)) writeJson(settings, wanted);
  };
  const getReady = () => {
    env.DUMMY_PROOF_LINE = lineOf();
    models.write();
    wanted = { disableAllHooks: false, env: { ...env }, statusLine, ...claudeCode.looksOf(display()) };
    putRight();
  };
  getReady();
  keepOwn(app.getPath('userData'), { [sessionFile]: { putRight } });
  let known = '';
  const files = {
    plugin: pluginFolder(),
    settings,
    env,
    get display() {
      return display();
    },
  };
  const sessions = new Sessions(files, (event) => {
    windows.tell({ where: event.path }, 'session:event', event);
    // Each one has a button for the others.
    const now = sessions.open.join('\n');
    if (now !== known) for (const path of sessions.open) changed(path);
    known = now;
  });
  workspaces.nameOf = (path) => list.nameOf(path);
  workspaces.others = (path) =>
    sessions.open.filter((one) => one !== path).map((one) => ({ path: one, name: list.nameOf(one) }));
  workspaces.hasAgent = (path) => sessions.open.includes(path);
  workspaces.endAgent = (path) => sessions.leave(path);
  sessions.isToHear = workspaces.isToHear;
  workspaces.hasTyped = (path, words) => sessions.hasTyped(path, words);
  workspaces.isWriting = (path) => sessions.isWriting(path);
  // In a build that is not installed, a test can have each project wait for the person.
  workspaces.goesAlone = app.isPackaged || process.env.DUMMY_PROOF_PACE !== 'waits';
  workspaces.isAlone = (path) => adapters[agents.of(path)].isAlone;
  const speak: typeof workspaces.say = (path, message, conversation) => {
    if (!sessions.open.includes(path) || agents.waiting.has(path)) return false;
    const speech = speechOf(conversation, language());
    if (typeof message === 'string') return sessions.send(path, wordsOf(speech, message));
    if ('skill' in message) return sessions.lead(path, message);
    if ('away' in message) return sessions.send(path, awayOf(speech));
    if ('goOn' in message) return sessions.send(path, goOnOf(speech, message.goOn, message.isAlone));
    if ('returned' in message) return sessions.send(path, returnOf(speech, message.returned));
    if ('notTaken' in message) return sessions.send(path, failureOf(speech, message.notTaken));
    if ('trouble' in message) return sessions.send(path, troubleOf(speech, message.trouble));
    if ('toWrite' in message) return sessions.send(path, askOf(speech, message.toWrite));
    if ('letter' in message) return sessions.send(path, letterOf(speech, message.letter));
    if ('workaround' in message) return sessions.send(path, lookOf(speech, message.workaround));
    return sessions.send(path, 'kit' in message ? changeOf(speech, message.kit) : messageOf(speech, message));
  };
  workspaces.say = (path, ...said) => {
    const isSent = speak(path, ...said);
    if (isSent && isToHear(path)) hearing.listenAfter(path);
    return isSent;
  };
  const found = new Map<AgentName, Promise<Installed | undefined>>();
  const locate = (id: AgentName) => {
    const installed = locateAgent(adapters[id]);
    found.set(id, installed);
    return installed;
  };
  /** The agent of a project. Looked for once more when it was missing: the person may have installed it since. */
  const agentOf = async (path: string) => {
    const id = agents.of(path);
    return (await found.get(id)) ?? (await locate(id));
  };
  const versionsOf = async (path: string) => {
    const found = await describeAgent(await agentOf(path).catch(() => undefined));
    const version = 'version' in found ? found.version : undefined;
    const system = systemOf(process.platform, process.getSystemVersion());
    const { name } = adapters[agents.of(path)];
    return { version: app.getVersion(), system, agent: [name, version].filter(Boolean).join(' ') };
  };
  answer('project:defect', async (message): Promise<DefectSeen | undefined> => {
    const path = list.check(message);
    const seen = await workspaces.defect(path);
    return seen && { ...seen, versions: await versionsOf(path) };
  });
  // The page is opened in their browser. The app sends nothing: they do, or they close it.
  answer('project:send-defect', async (message, given): Promise<DefectSent> => {
    const path = list.check(message);
    const report = checkReport(given);
    if (typeof report === 'string') return report;
    const { url, toPaste } = pageOf(report, await versionsOf(path));
    if (toPaste) clipboard.writeText(toPaste);
    await shell.openExternal(url);
    await workspaces.closeDefect(path, true);
    return toPaste ? 'copied' : 'opened';
  });
  answer('agent:detect', async (): Promise<Agent> => {
    const its = async (id: AgentName) => [id, await describeAgent(await locate(id))] as const;
    const others = agentsHere().filter((id) => id !== 'claude-code');
    const [[, usual], ...rest] = await Promise.all([its('claude-code'), ...others.map(its)]);
    return { ...usual, ...(rest.length > 0 ? { others: Object.fromEntries(rest) } : {}) };
  });
  const wait = (path: string, isWaiting: boolean) => {
    if (agents.waiting.has(path) === isWaiting) return;
    if (isWaiting) agents.waiting.add(path);
    else agents.waiting.delete(path);
    changed(path);
  };
  const hearing = new Hearing(
    (path, since) => workspaces.heardOf(path, since),
    (path) => holdBack(path),
    (path) => sessions.hasWorked(path),
  );
  /** Only for the agent whose hooks wait for the person: any other one says that they are there as it starts. */
  const isToHear = (path: string) => adapters[agents.of(path)].toApprove !== undefined;
  sessions.begins = (path) => {
    if (isToHear(path)) hearing.listen(path);
  };
  const holdBack = (path: string) => {
    if (!sessions.open.includes(path) || agents.waiting.has(path)) return;
    sessions.stop(path);
    agents.approve(agents.of(path), files, false);
    wait(path, true);
  };
  // The other ones have nothing that the person could approve: they tell them why.
  workspaces.unheldBy = (path) => isToHear(path) && holdBack(path);
  workspaces.isHeldBack = (path) => agents.waiting.has(path);
  /** What the person chose there, by the names of its agent. */
  const choiceFor = (path: string, stage: number | undefined) =>
    ofIts(adapters[agents.of(path)], choiceAt(models.of(path), stage));
  /** What an agent starts with. Nothing to do, as long as the person has to approve what holds it. */
  const beginningOf = async (path: string, leads: boolean): Promise<Beginning> => {
    hearing.forget(path);
    const isWaiting = agents.isToApprove(agents.of(path), files);
    const lead = leads && !isWaiting ? await workspaces.firstLead(path) : undefined;
    const chosen = choiceFor(path, await workspaces.stage(path));
    wait(path, isWaiting);
    if (lead && isToHear(path)) hearing.listen(path);
    return { lead, chosen };
  };
  answer('session:start', async (project, start, box) => {
    const [path, how, size] = [list.check(project), checkStart(start), checkSize(box)];
    const installed = await agentOf(path);
    if (!installed) return false;
    if (sessions.open.includes(path)) sessions.resize(path, size);
    else {
      await workspaces.starting(path);
      // The same conversation knows what it was doing, and another one is for what the person has in mind.
      const beginning = await beginningOf(path, how === 'open');
      const current = gauges.conversationOf(path);
      if (!sessions.open.includes(path)) {
        gauges.start(path);
        getReady();
      }
      sessions.start(path, how, size, installed, { ...beginning, current });
    }
    return true;
  });
  answer('project:models', async (project) => {
    const path = list.check(project);
    const [work, isFree, stage] = await Promise.all([
      workspaces.work(path),
      workspaces.isFree(path),
      workspaces.stage(path),
    ]);
    const running = sessions.chosenFor(path);
    return {
      ...models.of(path),
      ...{ work, isFree },
      ...(stage === undefined ? {} : { stage }),
      ...(running ? { running } : {}),
    };
  });
  const replace = async (path: string, how: 'resume' | 'new', installed: Installed, leads: boolean) => {
    const current = gauges.conversationOf(path);
    await sessions.replace(path, how, installed, async () => {
      await workspaces.starting(path);
      // Nothing was said in it: it begins as a first one does.
      const beginning = await beginningOf(path, leads && how === 'new');
      gauges.start(path);
      getReady();
      return { ...beginning, current };
    });
  };
  answer('session:approve', async (project) => {
    const path = list.check(project);
    const installed = await agentOf(path);
    if (!installed || !agents.waiting.has(path) || !sessions.open.includes(path)) return;
    agents.approve(agents.of(path), files);
    // Without its hooks, it said nothing of what it went on with.
    await replace(path, sessions.goesOn(path) ? 'resume' : await workspaces.howAgain(path), installed, true);
  });
  answer('session:change', async (project) => {
    const path = list.check(project);
    const installed = await agentOf(path);
    if (!installed) return false;
    return workspaces.startAgain(path, (how) => replace(path, how, installed, true));
  });
  workspaces.isDue = (path, stage) =>
    isOther(choiceFor(path, stage), sessions.chosenFor(path), gauges.of(path));
  workspaces.again = async (path, stage, how) => {
    const installed = await agentOf(path);
    if (!installed) return false;
    // It is led once it reads a message, as after any other stage.
    await replace(path, how, installed, false);
    // The one before may not have left: asked for once more, it would never end.
    return !workspaces.isDue(path, stage);
  };
  answer('project:gauges', (project) => gauges.of(list.check(project)));
  answer('session:printed', (project) => sessions.printed(list.check(project)));
  answer('session:resize', (project, size) => sessions.resize(list.check(project), checkSize(size)));
  answer('session:type', (project, typed) => {
    const [path, keys] = [list.check(project), checkKeys(typed)];
    sessions.type(path, keys);
    // Nothing is given to an agent without this key, in a conversation that goes on as in a new one. It opens its menus too:
    // one that says when it works is listened to from there.
    const isSilent = sessions.hasWorked(path) === undefined;
    if (isSilent && keys.includes('\r') && isToHear(path)) hearing.listen(path);
  });
  answer('session:send', (project, text) => {
    const path = list.check(project);
    // It would work before anything holds it.
    if (agents.waiting.has(path) || !sessions.send(path, checkText(text))) return false;
    if (isToHear(path)) hearing.listen(path);
    return true;
  });
  answer('session:press', (project, button) => workspaces.press(list.check(project), checkQuick(button)));
  answer('session:ask-about-kit', (project, words) =>
    workspaces.askAboutKit(list.check(project), checkText(words)),
  );
  answer('session:stop', (project) => sessions.stop(list.check(project)));
  return sessions;
}

/** Agents may be in the middle of something: the app does not close on them without a word. */
function askBeforeLeaving(windows: Windows, sessions: Sessions, language: () => Language): void {
  const window = windows.main;
  let asking = false;
  let leaving = false;
  // The windows of the projects would close first, before the person has answered.
  app.on('before-quit', (event) => {
    if (leaving || sessions.open.length === 0 || windows.all.length < 2 || window.isDestroyed()) return;
    event.preventDefault();
    window.close();
  });
  // An agent can be on its way, with nobody left to end it.
  window.on('closed', () => void sessions.end());
  window.on('close', (event) => {
    if (leaving || sessions.open.length === 0) return;
    event.preventDefault();
    if (asking) return;
    asking = true;
    dialog
      .showMessageBox(
        window,
        leaveOf(
          language(),
          sessions.open.map((path) => basename(path)),
        ),
      )
      .then(async ({ response }) => {
        if (response !== 0) return;
        for (const one of windows.all) one.hide();
        await sessions.end();
        leaving = true;
        app.quit();
      })
      .catch(console.error)
      .finally(() => {
        asking = false;
      });
  });
}

/** A window on the interface, that goes nowhere else. */
function windowOf(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    useContentSize: true,
    minWidth: 800,
    minHeight: 560,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0F1317' : '#F5F6F7',
    webPreferences: {
      preload: beside('./preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      webSecurity: true,
      // Its sounds are for a person who looks elsewhere.
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  // Fired for the page and for its frames.
  window.webContents.on('will-frame-navigate', (event) => event.preventDefault());
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (opensOutside(url)) shell.openExternal(url).catch(console.error);
    return { action: 'deny' };
  });
  window.once('ready-to-show', () => window.show());
  return window;
}

// Except on macOS, each session would download the dictionaries of its languages, even when it checks nothing.
app.on('session-created', (one) => {
  one.setSpellCheckerLanguages([]);
  one.setSpellCheckerEnabled(false);
});

async function open(): Promise<void> {
  const { defaultSession } = session;
  let images: Images | undefined;
  const drawn = async (name: string) => images?.read(name);
  defaultSession.protocol.handle(scheme, serve(beside('../ui'), drawn));
  // Electron grants a page every permission, unless it is told otherwise.
  defaultSession.setPermissionRequestHandler((_contents, _permission, decide) => decide(false));
  defaultSession.setPermissionCheckHandler(() => false);
  const settings = serveSettings();
  const language = () => settings().language;
  const display = () => settings().display;

  const windows = new Windows(windowOf(), (path) => {
    const window = windowOf();
    window.loadURL(`${origin}/index.html#project=${encodeURIComponent(path)}`).catch(console.error);
    return window;
  });
  app.on('second-instance', () => {
    windows.front();
    // The one that was just started had the attention of the system.
    app.focus({ steal: true });
  });
  const data = app.getPath('userData');
  const own = { file: join(data, 'person.key'), heads: join(data, 'heads.json') };
  const { keys, keyIs } = await keysIn(own, vault);
  useKeys(keys);
  await rememberHeads();
  await keepAgreements(agreementsFile());
  const costs = new OwnCosts(costsPath());
  const projects = serveProjects(windows, language, costs);
  projects.workspaces.keyIs = keyIs;
  images = projects.workspaces.images;
  projects.workspaces.ring = ringIn(windows, projects.list, { language, hasNotices: serveAlerts() });
  const lineOf = serveCosts(costs);
  askBeforeLeaving(windows, serveSessions(windows, projects, { language, display, lineOf, keys }), language);
  // The base components have a page of their own. An installed app never goes to it.
  const screen = app.isPackaged ? '' : (process.env.DUMMY_PROOF_SCREEN ?? '');
  await windows.main.loadURL(`${origin}/index.html${screen && `#${screen}`}`);
}

/**
 * What keeps the app that a person installed from opening. A package that is made to be tried is driven by its tests: it says
 * so in its own sheet, in the archive that Electron checks, and nobody is given it.
 */
function pilotsHere(): string[] {
  const sheet = join(app.getAppPath(), 'package.json');
  if (!app.isPackaged || Object(readJson(sheet)).isTried === true) return [];
  return pilotsIn((option) => app.commandLine.hasSwitch(option));
}

function start(): void {
  // Before the app is ready, or never.
  protocol.registerSchemesAsPrivileged([{ scheme, privileges: { standard: true, secure: true } }]);
  // Where a system is told to find its way to the web by itself, as Windows is, each program asks the network around it for
  // one as soon as it starts. Nothing here goes there. The pages of a project have their own ways.
  if (!app.commandLine.hasSwitch('proxy-server')) app.commandLine.appendSwitch('no-proxy-server');

  app.on('window-all-closed', () => app.quit());

  // Not awaited: Electron is ready only once this module has finished loading.
  app
    .whenReady()
    .then(open)
    .catch((error: unknown) => {
      // Without its interface the app is a process nobody can see or close.
      console.error(error);
      app.exit(1);
    });
}

const theirs = pilotsHere();
if (theirs.length > 0) {
  for (const option of theirs) app.commandLine.removeSwitch(option);
  const first = defaultSettings(app.getPreferredSystemLanguages());
  const { language } = readSettings(join(app.getPath('userData'), 'settings.json'), first);
  const { title, why } = notOpened(language, theirs);
  console.error(`${title}. ${why}`);
  dialog.showErrorBox(title, why);
  app.exit(1);
}
// Two of them would each keep what the person did, and one would write over the other.
else if (app.requestSingleInstanceLock()) start();
else {
  console.error('Dummy-Proof is open already.');
  app.exit(0);
}
