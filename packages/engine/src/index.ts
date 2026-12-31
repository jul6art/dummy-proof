import manifest from '../package.json' with { type: 'json' };

/** The version of the engine. */
export const engineVersion: string = manifest.version;

export { type Adoption, adoptionOf, codeIn, licenseThere } from './adoption.ts';
export { keepAgreements } from './agreements.ts';
export {
  type Amendment,
  amendmentsOf,
  type Changed,
  changedIn,
  type Problem,
  type SpecsOpen,
  specsOpen,
} from './amendments.ts';
export { asideOf, awaySince, type Meanwhile, meanwhileOf } from './away.ts';
export { type BadgesSeen, badgesOf } from './badges.ts';
export {
  type BatchSeen,
  type BatchToPlan,
  breakdownOf,
  type DecisionRecord,
  isLeft,
  isOfBatch,
  isOfFile,
  type Range,
  type RecordStatus,
  rangeOf,
  recordsOf,
  setBreakdown,
} from './breakdown.ts';
export { type Channel, type Channels, channelsIn, tellAway } from './channels.ts';
export type { Box, BoxTemplate, Place } from './checklist.ts';
export { type NoPush, noPushOf, versionOf } from './commits.ts';
export { type Conversation, conversationOf } from './conversation.ts';
export { isOfPoint, type Point, pointsOf, type Report, reportsOf, untested } from './corrections.ts';
export {
  type Costs,
  costsAt,
  costsFile,
  costsIn,
  type Depth,
  depths,
  markOfLine,
  proposalsToAsk,
  sessionFile,
  usualCosts,
} from './costs.ts';
export { setAside } from './course.ts';
export {
  areas,
  type Correction,
  correctionOf,
  correctionReady,
  type Defect,
  type DefectGiven,
  defectOf,
  defectTexts,
  proposeDefect,
} from './defect.ts';
export {
  type Demo,
  type DemoAccount,
  type DemoAddress,
  demoOf,
  type SignIn,
  setDemo,
  stepsTo,
} from './demo.ts';
export { EngineError, type Refusal } from './errors.ts';
export type { Evidence, Reason } from './evidence.ts';
export type { Expected, ProofType, Topic } from './expected.ts';
export { asksAnother } from './files.ts';
export { type Finding, type Findings, findingsOf } from './findings.ts';
export { type BoxSeen, type Gate, gateOf, lineOf, note, noteStrays, type Proof } from './gate.ts';
export { type Gauge, gaugeFile, gaugeIn, keepGauge, type Used } from './gauges.ts';
export { explainGone } from './gone.ts';
export { type Found, noteCommits, refusalAtCommit, secretPlaces } from './guard.ts';
export {
  fieldsOfOnline,
  fieldsOfStack,
  fieldsToAsk,
  type Identity,
  type IdentityField,
  identityOf,
  type Sheet,
} from './identity.ts';
export { imageTypeOf } from './images.ts';
export { type Count, countTests } from './junit.ts';
export { repositoryOf } from './kickoff.ts';
export { type Kit, type KitFile, kitOf, proposeKit, templateOf } from './kit.ts';
export { type Measured, measuredIn } from './lcov.ts';
export { type License, licenses } from './licenses.ts';
export { type Log, logsOf, logText, noteBeside, noteStep, noteWords } from './logs.ts';
export {
  countChanged,
  type FileChanged,
  type FileSeen,
  type FilesSeen,
  fileSeen,
  filesOf,
  imageSeen,
  type Since,
  whereIs,
} from './look.ts';
export { isLookDue, lookUp } from './look-up.ts';
export {
  commandOf as lookupCommand,
  type Looked,
  type Lookups,
  type LookupTemplate,
  lookupsIn,
  type Standing,
  standingOf,
} from './lookups.ts';
export { checkMessage, messageProposed, proposeMessage } from './messages.ts';
export {
  brandFiles,
  type Drawing,
  type MockupElement,
  type Mockups,
  mockupsOf,
  nothingToDraw,
  type Proposal,
  proposeMockup,
  slugOf,
  type Theme,
} from './mockups.ts';
export {
  type AgentName,
  type ClaudeModel,
  type CodexModel,
  choiceAt,
  type Effort,
  effortsOf,
  type Model,
  type ModelChoice,
  type ModelsChosen,
  modelsAt,
  modelsFile,
  modelsIn,
  modelsOf,
  noteAgent,
  noteModel,
  type OtherAgent,
  otherAgentIn,
  type Ran,
  type Role,
  ranIn,
  roles,
  type Worker,
} from './models.ts';
export type { MovedTests } from './names.ts';
export { goLive } from './online.ts';
export { isFree } from './pace.ts';
export {
  type Checklists,
  checkTaken,
  commandsOf,
  compose,
  fill,
  gatesOf,
  offeredOf,
  type Pack,
  type PackSources,
  type Packs,
  packsOf,
  packsToTake,
  readPack,
  type Waiting,
  waitingIn,
} from './packs.ts';
export { type Closed, closedIn, stageToSign } from './pass.ts';
export {
  buttonOfStage,
  type Places,
  placesAt,
  placesFile,
  type WaitingFor,
  waitingOf,
  waitings,
} from './places.ts';
export { addressOf, askPreview, previewSince } from './previews.ts';
export { connectionsOf, isUnheld, type Progress, readProgress, unheldSince } from './progress.ts';
export { createProject, type Documents, isCopy, openProject, type Project, pathInside } from './project.ts';
export { filesToSign, outputOf, printedFor, prove, type ToRead, toSign } from './prove.ts';
export {
  type Answer,
  ask,
  askAboutPoints,
  type FilesToWaive,
  noteTold,
  type Pending,
  pendingOf,
  type Question,
  type RuleSaid,
  requestWaiver,
  untold,
} from './questions.ts';
export {
  filesOpened,
  isOpened,
  type Reading,
  type ReadingFor,
  readingsOf,
  refusalToRead,
} from './readings.ts';
export {
  proposeRule,
  type Remark,
  type RuleProposed,
  type RuleScope,
  remarksOf,
  rulesProposed,
} from './remarks.ts';
export { type Repaired, repairedIn } from './repairs.ts';
export {
  askAboutFindings,
  confirmFinding,
  endReview,
  mostReviews,
  openFinding,
  resolveFinding,
  startReview,
  type ToReview,
} from './review.ts';
export {
  refusalToRun,
  refusalToTouch,
  refusalToWrite,
  writableNow,
} from './rules.ts';
export { isToWrite, type Ruling, rulingsOf } from './rulings.ts';
export { stop } from './run.ts';
export { type Running, runningOf } from './running.ts';
export {
  dropAnswers,
  forgetSaid,
  keepAnswers,
  keptAnswers,
  type Said,
  saidAtTerminal,
  type ToSay,
  toSayIn,
} from './said.ts';
export {
  type Device,
  type Fault,
  type FaultSeen,
  imagesSeen,
  type Look as LookSeen,
  lookOf,
  readScreens,
  type Screen,
  type Shot,
  type Step,
  setScreens,
  wantScreens,
} from './screens.ts';
export type { Moved } from './seals.ts';
export { isNeverThere, looksSecret, type SecretRule, secretsIn } from './secrets.ts';
export { hasChanged, inSharedReading } from './shared.ts';
export { imagesShown, type Showcase, type Shown, showcaseOf } from './showcase.ts';
export { type Signal, signals, signalsIn, signalsSince } from './signals.ts';
export {
  canSign as isSigning,
  isListOfApp,
  isSignedBy,
  type Keys,
  rememberHeads,
  signList,
  useKeys,
} from './signed.ts';
export { isAtGoLive, isToAskOnline } from './skip.ts';
export {
  changesFolder,
  isAsIs,
  isDaily,
  proposeSmall,
  refusalOfSmall,
  type Size,
  type Small,
  type SmallDone,
  type SmallProposed,
  type SmallSeen,
  sheetOfSmall,
  smallBatchesOf,
  smallProposed,
} from './small.ts';
export {
  advance,
  type BatchPlan,
  finishBatch,
  planBatches,
  reopenBatch,
  startBatch,
} from './stages.ts';
export { around, ofWindows, type Start, startOf } from './start.ts';
export { type BatchStatus, placeAtWork, readState, type State, stageNow } from './state.ts';
export { leftForAgent, movedElsewhere, refusalToStop, strayed } from './stop.ts';
export { type Stranger, type Strangers, strangersOf } from './strangers.ts';
export { askForThere, type There, thereLeft } from './there.ts';
export {
  type Failed,
  failedIn,
  mend,
  noteFailed,
  noteWorked,
  type Repair,
  repair,
  type Trouble,
  troubleIn,
} from './trouble.ts';
export { besideOf, type Doing, doingOf, hasTalked, type Turn, turnOf } from './turn.ts';
export { type Repository, type Where, whereOf } from './where.ts';
export { decidedWithout, type Without } from './without.ts';
export { type Work, workOf } from './work.ts';
export {
  addWorkaround,
  type Left,
  type Lookup,
  leftBy,
  markWorkaround,
  removeWorkaround,
  setWorkarounds,
  type Workaround,
  workaroundsOf,
} from './workarounds.ts';
