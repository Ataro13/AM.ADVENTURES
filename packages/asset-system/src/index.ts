export { AssetDefinitionSchema, AssetKindSchema, ASSET_KINDS } from './schema.js';
export type { AssetDefinition, AssetKind } from './schema.js';
export {
  contentHash,
  createAsset,
  findMissingAssets,
  formatByteSize,
  kindFromMimeType,
  parseDataUrl,
  registerAsset,
  registerAssets,
} from './defaults.js';
export type { DataUrlInfo, EmbeddedAssetCandidate, RegisterResult } from './defaults.js';
