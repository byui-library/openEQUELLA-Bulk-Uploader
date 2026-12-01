// This file is `.cts` (not `.ts`) so that, under `moduleResolution:
// "nodenext"` in a `"type": "module"` package, tsc emits it as CommonJS
// (`preload.cjs`) rather than ESM. Electron's preload loader does not support
// loading an ES module via `webPreferences.preload` -- only CommonJS. The
// main process itself stays ESM; only this one bridge file needs the
// CommonJS extension. See main.ts, which points `preload` at `preload.cjs`.
import { contextBridge, ipcRenderer } from 'electron';
import type { ExtractProgress, OeqApi, RunProgress } from './ipc.js';
import type { ModelProgress } from '../core/ai/fill.js';

/**
 * CHANNELS is duplicated here rather than imported as a value from `ipc.ts`.
 * That is deliberate, not an oversight: with `sandbox: true` (main.ts), the
 * preload script runs through Electron's sandboxed module loader, which
 * polyfills `require()` for a small fixed set of built-ins (starting with
 * `'electron'`) but cannot resolve requires of arbitrary local project files
 * -- confirmed live via `npm run desktop`, where `require('./ipc.js')` here
 * failed at window-open time with "Error: module not found: ./ipc.js" from
 * `preloadRequire` (electron's `sandbox_bundle`), which silently aborted the
 * whole preload script and left `window.oeq` undefined. This is Electron's
 * documented sandboxed-preload limitation: a bundler (webpack/esbuild/etc.)
 * is the normal fix, but this repo intentionally has none, so the channel
 * *names* -- small, stable string literals -- are duplicated by hand
 * instead. The *types* (`OeqApi`, `RunProgress`) are still imported from
 * `ipc.ts` via `import type`, which TypeScript erases entirely at compile
 * time (no runtime `require` is emitted for a type-only import), so this
 * still gets compile-time checking that this object matches the real
 * contract. If CHANNELS in ipc.ts ever changes, update the copy below to
 * match -- `tests/desktop/preload-channels.test.ts` reads this file as text
 * and asserts that the set of 'oeq:...' literals in it is EXACTLY the set of
 * values in ipc.ts's CHANNELS, so a drift fails the build rather than
 * needing anyone to remember. No manual cross-checking required.
 */
const CHANNELS = {
  listInstances: 'oeq:listInstances',
  credentialsDropped: 'oeq:credentialsDropped',
  hasSettings: 'oeq:hasSettings',
  saveInstance: 'oeq:saveInstance',
  clearSettings: 'oeq:clearSettings',
  setPassword: 'oeq:setPassword',
  getPassword: 'oeq:getPassword',
  forgetPassword: 'oeq:forgetPassword',
  removeInstance: 'oeq:removeInstance',
  getOAuth: 'oeq:getOAuth',
  forgetOAuth: 'oeq:forgetOAuth',
  getStorageInfo: 'oeq:getStorageInfo',
  hasToken: 'oeq:hasToken',
  setModel: 'oeq:setModel',
  getModel: 'oeq:getModel',
  forgetModel: 'oeq:forgetModel',
  listModels: 'oeq:listModels',
  signIn: 'oeq:signIn',
  signOut: 'oeq:signOut',
  currentUser: 'oeq:currentUser',
  listCollections: 'oeq:listCollections',
  fetchSchema: 'oeq:fetchSchema',
  chooseSpreadsheet: 'oeq:chooseSpreadsheet',
  chooseFolder: 'oeq:chooseFolder',
  saveStarterKit: 'oeq:saveStarterKit',
  validate: 'oeq:validate',
  plan: 'oeq:plan',
  applyDuplicateChoices: 'oeq:applyDuplicateChoices',
  applyFolderOrders: 'oeq:applyFolderOrders',
  run: 'oeq:run',
  retryFailed: 'oeq:retryFailed',
  loadManifest: 'oeq:loadManifest',
  progress: 'oeq:progress',
  modelProgress: 'oeq:modelProgress',
  extractProgress: 'oeq:extractProgress',
  extractScan: 'oeq:extractScan',
  extractPreview: 'oeq:extractPreview',
  extractRun: 'oeq:extractRun',
  schemaPaths: 'oeq:schemaPaths',
  schemaNamePath: 'oeq:schemaNamePath',
  listTemplates: 'oeq:listTemplates',
  loadTemplate: 'oeq:loadTemplate',
  openProfile: 'oeq:openProfile',
  saveProfileAs: 'oeq:saveProfileAs',
  chooseCsvPath: 'oeq:chooseCsvPath',
  openPath: 'oeq:openPath',
  indexTemplates: 'oeq:indexTemplates',
  indexPreview: 'oeq:indexPreview',
  indexSaveFiles: 'oeq:indexSaveFiles',
  indexUpload: 'oeq:indexUpload',
  indexLinkVolumes: 'oeq:indexLinkVolumes',
  chooseIndexRecords: 'oeq:chooseIndexRecords',
  publishPreview: 'oeq:publishPreview',
  publishRun: 'oeq:publishRun',
} as const;

const invoke = <T,>(channel: string, ...args: unknown[]): Promise<T> =>
  ipcRenderer.invoke(channel, ...args) as Promise<T>;

const api: OeqApi = {
  listInstances: () => invoke(CHANNELS.listInstances),
  credentialsDropped: () => invoke(CHANNELS.credentialsDropped),
  hasSettings: (instanceId) => invoke(CHANNELS.hasSettings, instanceId),
  saveInstance: (instance, s) => invoke(CHANNELS.saveInstance, instance, s),
  clearSettings: () => invoke(CHANNELS.clearSettings),
  setPassword: (args) => invoke(CHANNELS.setPassword, args),
  getPassword: (instanceId) => invoke(CHANNELS.getPassword, instanceId),
  forgetPassword: (instanceId) => invoke(CHANNELS.forgetPassword, instanceId),
  removeInstance: (instanceId) => invoke(CHANNELS.removeInstance, instanceId),
  getOAuth: (instanceId) => invoke(CHANNELS.getOAuth, instanceId),
  forgetOAuth: (instanceId) => invoke(CHANNELS.forgetOAuth, instanceId),
  getStorageInfo: () => invoke(CHANNELS.getStorageInfo),
  hasToken: (instanceId) => invoke(CHANNELS.hasToken, instanceId),
  setModel: (args) => invoke(CHANNELS.setModel, args),
  getModel: (instanceId) => invoke(CHANNELS.getModel, instanceId),
  forgetModel: (instanceId) => invoke(CHANNELS.forgetModel, instanceId),
  listModels: (args) => invoke(CHANNELS.listModels, args),
  signIn: (instanceId) => invoke(CHANNELS.signIn, instanceId),
  signOut: (instanceId) => invoke(CHANNELS.signOut, instanceId),
  currentUser: (instanceId) => invoke(CHANNELS.currentUser, instanceId),
  listCollections: (instanceId) => invoke(CHANNELS.listCollections, instanceId),
  fetchSchema: (args) => invoke(CHANNELS.fetchSchema, args),
  chooseSpreadsheet: () => invoke(CHANNELS.chooseSpreadsheet),
  chooseFolder: () => invoke(CHANNELS.chooseFolder),
  saveStarterKit: () => invoke(CHANNELS.saveStarterKit),
  validate: (args) => invoke(CHANNELS.validate, args),
  plan: (args) => invoke(CHANNELS.plan, args),
  applyDuplicateChoices: (args) => invoke(CHANNELS.applyDuplicateChoices, args),
  applyFolderOrders: (args) => invoke(CHANNELS.applyFolderOrders, args),
  run: (args) => invoke(CHANNELS.run, args),
  retryFailed: (p) => invoke(CHANNELS.retryFailed, p),
  loadManifest: (p) => invoke(CHANNELS.loadManifest, p),
  extractScan: (dir, instanceId, perFolder) => invoke(CHANNELS.extractScan, dir, instanceId, perFolder),
  extractPreview: (args) => invoke(CHANNELS.extractPreview, args),
  extractRun: (args) => invoke(CHANNELS.extractRun, args),
  schemaPaths: (instanceId) => invoke(CHANNELS.schemaPaths, instanceId),
  schemaNamePath: (instanceId) => invoke(CHANNELS.schemaNamePath, instanceId),
  listTemplates: () => invoke(CHANNELS.listTemplates),
  loadTemplate: (id) => invoke(CHANNELS.loadTemplate, id),
  openProfile: () => invoke(CHANNELS.openProfile),
  saveProfileAs: (profile) => invoke(CHANNELS.saveProfileAs, profile),
  chooseCsvPath: () => invoke(CHANNELS.chooseCsvPath),
  openPath: (path) => invoke(CHANNELS.openPath, path),
  indexTemplates: () => invoke(CHANNELS.indexTemplates),
  indexPreview: (args) => invoke(CHANNELS.indexPreview, args),
  indexSaveFiles: (args) => invoke(CHANNELS.indexSaveFiles, args),
  indexUpload: (args) => invoke(CHANNELS.indexUpload, args),
  indexLinkVolumes: (args) => invoke(CHANNELS.indexLinkVolumes, args),
  chooseIndexRecords: () => invoke(CHANNELS.chooseIndexRecords),
  publishPreview: (args) => invoke(CHANNELS.publishPreview, args),
  publishRun: (args) => invoke(CHANNELS.publishRun, args),
  // Each returns the way to stop listening -- see OeqApi.onModelProgress.
  onProgress: (cb) => subscribe<RunProgress>(CHANNELS.progress, cb),
  onModelProgress: (cb) => subscribe<ModelProgress>(CHANNELS.modelProgress, cb),
  onExtractProgress: (cb) => subscribe<ExtractProgress>(CHANNELS.extractProgress, cb),
};

/**
 * Listen on a channel, and hand back the way to stop. ONE copy for every
 * progress channel, so a new one cannot be added without a way to remove it --
 * a listener nobody can remove is how leaving the extract flow left every old
 * screen re-rendering on every event.
 */
function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: unknown, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

contextBridge.exposeInMainWorld('oeq', api);
