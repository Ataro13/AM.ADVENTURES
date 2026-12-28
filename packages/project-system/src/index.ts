export {
  EngineCompatibilitySchema,
  MIN_RUNTIME_VERSION,
  PROJECT_FORMAT_VERSION,
  ProjectSchema,
  ProjectSettingsSchema,
} from './schema.js';
export { backfillAssets, collectEmbeddedAssetCandidates, countAssetUsage } from './assets.js';
export { summarizeValidation, validateProjectDetailed } from './validate.js';
export type {
  ProjectIssueSeverity,
  ProjectValidationIssue,
  ProjectValidationSummary,
} from './validate.js';
export type { EngineCompatibility, Project, ProjectSettings } from './schema.js';
export { DEFAULT_PROJECT_SETTINGS, createProject, nowIso, touchProject } from './defaults.js';
export { migrateProject } from './migrate.js';
export { parseProjectJson, serializeProject } from './parse.js';
export {
  LocalStorageProjectStorage,
  MemoryProjectStorage,
  PROJECT_STORAGE_KEY,
  createDefaultProjectStorage,
  loadProjectOrNull,
} from './storage.js';
export type { ProjectStorage } from './storage.js';
export {
  LocalStorageRecentProjectsStore,
  MemoryRecentProjectsStore,
  RECENT_PROJECTS_LIMIT,
  RECENT_STORAGE_KEY,
  addToRecentList,
  createDefaultRecentProjectsStore,
  removeFromRecentList,
} from './recent.js';
export type { RecentProject, RecentProjectsStore } from './recent.js';
