// The only door between the interface and the system. A sandboxed preload script has to be CommonJS.
const { contextBridge, ipcRenderer } = require('electron') as typeof import('electron');

const bridge: import('./api.ts', { with: { 'resolution-mode': 'import' }}).Bridge = {
  readSettings: () => ipcRenderer.invoke('settings:read'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  readAlerts: () => ipcRenderer.invoke('alerts:read'),
  saveAlerts: (alerts) => ipcRenderer.invoke('alerts:save', alerts),
  readCosts: () => ipcRenderer.invoke('costs:read'),
  saveCosts: (costs) => ipcRenderer.invoke('costs:save', costs),
  gauges: (path) => ipcRenderer.invoke('project:gauges', path),
  models: (path) => ipcRenderer.invoke('project:models', path),
  saveModels: (path, chosen) => ipcRenderer.invoke('project:save-models', path, chosen),
  changeSession: (path) => ipcRenderer.invoke('session:change', path),
  onGauges: (listener) => {
    ipcRenderer.on('project:gauged', (_event, path) => listener(path));
  },
  onSignal: (listener) => {
    ipcRenderer.on('project:signal', (_event, path, signal) => listener(path, signal));
  },
  onShow: (listener) => {
    ipcRenderer.on('project:show', (_event, path) => listener(path));
  },
  version: () => ipcRenderer.invoke('app:version'),
  gates: (path) => ipcRenderer.invoke('project:gates', path),
  detectAgent: () => ipcRenderer.invoke('agent:detect'),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  chooseFolder: () => ipcRenderer.invoke('folder:choose'),
  chooseBrief: () => ipcRenderer.invoke('brief:choose'),
  beginProject: (path, idea, brief, after) => ipcRenderer.invoke('projects:begin', path, idea, brief, after),
  openProject: (path) => ipcRenderer.invoke('projects:open', path),
  forgetProject: (path) => ipcRenderer.invoke('projects:forget', path),
  waiting: (path) => ipcRenderer.invoke('project:waiting', path),
  agree: (path, print) => ipcRenderer.invoke('project:agree', path, print),
  checklist: (path, stage) => ipcRenderer.invoke('project:checklist', path, stage),
  logs: (path, open) => ipcRenderer.invoke('project:logs', path, open),
  output: (path, place, box) => ipcRenderer.invoke('project:output', path, place, box),
  findings: (path, place) => ipcRenderer.invoke('project:findings', path, place),
  signStage: (path, print) => ipcRenderer.invoke('project:sign', path, print),
  where: (path) => ipcRenderer.invoke('project:where', path),
  asked: (path) => ipcRenderer.invoke('project:asked', path),
  rule: (path, answers) => ipcRenderer.invoke('project:rule', path, answers),
  identity: (path) => ipcRenderer.invoke('project:identity', path),
  fillField: (path, field, words) => ipcRenderer.invoke('project:fill', path, field, words),
  keepUsual: (path) => ipcRenderer.invoke('project:usual', path),
  makeRepository: (path, remote) => ipcRenderer.invoke('project:repository', path, remote),
  kit: (path, holder) => ipcRenderer.invoke('project:kit', path, holder),
  approveKit: (path, approval) => ipcRenderer.invoke('project:approve-kit', path, approval),
  commitKit: (path, message) => ipcRenderer.invoke('project:commit-kit', path, message),
  chooseLicense: (path) => ipcRenderer.invoke('project:choose-license', path),
  toSign: (path, place, box) => ipcRenderer.invoke('project:to-sign', path, place, box),
  signBox: (path, place, box, print) => ipcRenderer.invoke('project:sign-box', path, place, box, print),
  joinImage: (path, place, box) => ipcRenderer.invoke('project:join-image', path, place, box),
  removeJoined: (path, place, box, image) =>
    ipcRenderer.invoke('project:remove-joined', path, place, box, image),
  showcase: (path) => ipcRenderer.invoke('project:showcase', path),
  delivery: (path) => ipcRenderer.invoke('project:delivery', path),
  makeDelivery: (path, brief) => ipcRenderer.invoke('project:make-delivery', path, brief),
  showDelivery: (path, part) => ipcRenderer.invoke('project:show-delivery', path, part),
  revealDelivery: (path) => ipcRenderer.invoke('project:reveal-delivery', path),
  preview: (path) => ipcRenderer.invoke('project:preview', path),
  openPreview: (path, address) => ipcRenderer.invoke('project:open-preview', path, address),
  placePreview: (path, places) => ipcRenderer.invoke('project:place-preview', path, places),
  actOnPreview: (path, act) => ipcRenderer.invoke('project:act-on-preview', path, act),
  allowSite: (path, site) => ipcRenderer.invoke('project:allow-site', path, site),
  demo: (path) => ipcRenderer.invoke('project:demo', path),
  actOnDemo: (path, act, name) => ipcRenderer.invoke('project:act-on-demo', path, act, name),
  keeping: (path) => ipcRenderer.invoke('project:keeping', path),
  remember: (path, remark) => ipcRenderer.invoke('project:remember', path, remark),
  chooseRules: () => ipcRenderer.invoke('rules:choose'),
  answerRule: (path, answer) => ipcRenderer.invoke('project:answer-rule', path, answer),
  takePage: (path) => ipcRenderer.invoke('project:take-page', path),
  dropPages: (path) => ipcRenderer.invoke('project:drop-pages', path),
  sendCorrections: (path, pins) => ipcRenderer.invoke('project:send-corrections', path, pins),
  onPreview: (listener) => {
    ipcRenderer.on('project:previewed', (_event, path, seen) => listener(path, seen));
  },
  mockups: (path) => ipcRenderer.invoke('project:mockups', path),
  records: (path, picked) => ipcRenderer.invoke('project:records', path, picked),
  acceptRecords: (path, records) => ipcRenderer.invoke('project:accept-records', path, records),
  refuseChange: (path, records, reason) => ipcRenderer.invoke('project:refuse-change', path, records, reason),
  runBatches: (path, batches) => ipcRenderer.invoke('project:run-batches', path, batches),
  stopAfter: (path) => ipcRenderer.invoke('project:stop-after', path),
  returnTo: (path, batch, undone) => ipcRenderer.invoke('project:return-to', path, batch, undone),
  chooseMockups: (path, choices) => ipcRenderer.invoke('project:choose-mockups', path, choices),
  workarounds: (path) => ipcRenderer.invoke('project:workarounds', path),
  lookUp: (path) => ipcRenderer.invoke('project:look-up', path),
  checkWorkaround: (path, id, isToCheck) =>
    ipcRenderer.invoke('project:check-workaround', path, id, isToCheck),
  screens: (path) => ipcRenderer.invoke('project:screens', path),
  lookAt: (path, print, remarks) => ipcRenderer.invoke('project:look-at', path, print, remarks),
  takeScreens: (path) => ipcRenderer.invoke('project:take-screens', path),
  readings: (path) => ipcRenderer.invoke('project:readings', path),
  chooseReading: (path, as, what) => ipcRenderer.invoke('project:choose-reading', path, as, what),
  closeReading: (path, name) => ipcRenderer.invoke('project:close-reading', path, name),
  askAboutKit: (path, words) => ipcRenderer.invoke('session:ask-about-kit', path, words),
  answerWaiver: (path, id, seen, reason) =>
    ipcRenderer.invoke('project:answer-waiver', path, id, seen, reason),
  connections: (path) => ipcRenderer.invoke('project:connections', path),
  onProject: (listener) => {
    ipcRenderer.on('project:changed', (_event, path) => listener(path));
  },
  startSession: (path, how, size) => ipcRenderer.invoke('session:start', path, how, size),
  resizeSession: (path, size) => ipcRenderer.invoke('session:resize', path, size),
  typeInSession: (path, keys) => ipcRenderer.invoke('session:type', path, keys),
  sendToSession: (path, text) => ipcRenderer.invoke('session:send', path, text),
  buttons: (path) => ipcRenderer.invoke('project:buttons', path),
  pressInSession: (path, button) => ipcRenderer.invoke('session:press', path, button),
  stopSession: (path) => ipcRenderer.invoke('session:stop', path),
  // The event itself stays here: it would hand the channel over to the interface.
  onSession: (listener) => {
    ipcRenderer.on('session:event', (_event, said) => listener(said));
  },
};

contextBridge.exposeInMainWorld('dummyProof', bridge);
