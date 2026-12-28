import { createId } from '@am-adventure/core';
import type { AssetDefinition, AssetKind } from './schema.js';

/**
 * Asset registry helpers (Block 2, ADR-002).
 *
 * Everything here is pure and Phaser/React-free so it can be unit-tested
 * in Node and reused by the editor, migrations and (later) the exporter.
 */

/** FNV-1a 64-bit over the string's UTF-16 code units; 16-char lowercase hex. */
export function contentHash(payload: string): string {
  let hash = 0xcbf29ce484222325n;
  const prime = 0x100000001b3n;
  const mask = 0xffffffffffffffffn;
  for (let i = 0; i < payload.length; i += 1) {
    hash ^= BigInt(payload.charCodeAt(i) & 0xff);
    hash = (hash * prime) & mask;
  }
  return hash.toString(16).padStart(16, '0');
}

export interface DataUrlInfo {
  mimeType: string;
  sizeBytes: number;
  hash: string;
  kind: AssetKind;
}

/** Parses `data:<mime>;base64,<payload>` (or a plain `data:,…` URL) defensively. */
export function parseDataUrl(dataUrl: string): DataUrlInfo {
  const comma = dataUrl.indexOf(',');
  const header = comma >= 0 ? dataUrl.slice(0, comma) : dataUrl;
  const payload = comma >= 0 ? dataUrl.slice(comma + 1) : '';
  const mimeType =
    (header.slice('data:'.length).split(';')[0] ?? '').trim() || 'application/octet-stream';
  const isBase64 = header.includes(';base64');
  let sizeBytes: number;
  if (isBase64) {
    const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
    sizeBytes = Math.max(0, Math.floor((payload.length * 3) / 4) - padding);
  } else {
    sizeBytes = payload.length;
  }
  return { mimeType, sizeBytes, hash: contentHash(dataUrl), kind: kindFromMimeType(mimeType) };
}

export function kindFromMimeType(mimeType: string): AssetKind {
  const mime = mimeType.toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime.startsWith('video/')) return 'video';
  if (mime.startsWith('font/') || mime.includes('font') || mime.includes('woff')) return 'font';
  return 'data';
}

export interface EmbeddedAssetCandidate {
  name: string;
  dataUrl: string;
  width?: number;
  height?: number;
  tags?: string[];
}

/** Builds a registry row from an embedded candidate, hashing its payload. */
export function createAsset(candidate: EmbeddedAssetCandidate): AssetDefinition {
  const info = parseDataUrl(candidate.dataUrl);
  return {
    id: createId('asset'),
    name: candidate.name.trim() || 'Untitled asset',
    kind: info.kind,
    mimeType: info.mimeType,
    dataUrl: candidate.dataUrl,
    hash: info.hash,
    sizeBytes: info.sizeBytes,
    ...(candidate.width !== undefined ? { width: candidate.width } : {}),
    ...(candidate.height !== undefined ? { height: candidate.height } : {}),
    tags: candidate.tags ?? [],
  };
}

export interface RegisterResult {
  assets: AssetDefinition[];
  asset: AssetDefinition;
  /** True when an identical payload (same hash + size) was already registered. */
  deduplicated: boolean;
}

/**
 * Registers a candidate asset, deduplicating by content hash + size.
 * When the payload already exists, the existing row is returned unchanged
 * (its name/tags win — registering is idempotent).
 */
export function registerAsset(
  assets: readonly AssetDefinition[],
  candidate: EmbeddedAssetCandidate,
): RegisterResult {
  const incoming = createAsset(candidate);
  const existing = assets.find(
    (asset) =>
      asset.hash === incoming.hash && asset.sizeBytes === incoming.sizeBytes && asset.hash !== '',
  );
  if (existing) {
    return { assets: [...assets], asset: existing, deduplicated: true };
  }
  return { assets: [...assets, incoming], asset: incoming, deduplicated: false };
}

/** Registers many candidates at once, returning only the newly added rows. */
export function registerAssets(
  assets: readonly AssetDefinition[],
  candidates: readonly EmbeddedAssetCandidate[],
): { assets: AssetDefinition[]; added: AssetDefinition[] } {
  let current = [...assets];
  const added: AssetDefinition[] = [];
  for (const candidate of candidates) {
    const result = registerAsset(current, candidate);
    current = result.assets;
    if (!result.deduplicated) {
      added.push(result.asset);
    }
  }
  return { assets: current, added };
}

/** Assets whose payload is missing (`dataUrl: null`) and need a relink. */
export function findMissingAssets(assets: readonly AssetDefinition[]): AssetDefinition[] {
  return assets.filter((asset) => asset.dataUrl === null);
}

/** Human-readable byte size for UI display (e.g. `KB`/`MB` with one decimal). */
export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB'] as const;
  let value = bytes / 1024;
  let unit: string = units[0];
  for (const next of units) {
    unit = next;
    if (value < 1024) break;
    value /= 1024;
  }
  return `${value.toFixed(1)} ${unit}`;
}
