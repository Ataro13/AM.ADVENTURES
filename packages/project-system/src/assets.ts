import { isRecord } from '@am-adventure/core';
import { registerAssets } from '@am-adventure/asset-system';
import type { AssetDefinition, EmbeddedAssetCandidate } from '@am-adventure/asset-system';
import type { Project } from './schema.js';

/**
 * Bridges between the project document and the asset registry (Block 2,
 * ADR-002). Embedded payloads still live in their slots in format v4;
 * these helpers collect them defensively (used by the v3→v4 migration on
 * raw JSON and by the editor on typed projects) and count registry usage
 * by payload equality.
 */

function imageCandidate(
  name: string,
  image: unknown,
  tags: string[],
): EmbeddedAssetCandidate | null {
  if (!isRecord(image)) {
    return null;
  }
  const dataUrl = image['dataUrl'];
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return null;
  }
  const width = image['width'];
  const height = image['height'];
  return {
    name: name.trim() || 'Embedded image',
    dataUrl,
    tags,
    ...(typeof width === 'number' ? { width } : {}),
    ...(typeof height === 'number' ? { height } : {}),
  };
}

function stringCandidate(
  name: string,
  dataUrl: unknown,
  tags: string[],
): EmbeddedAssetCandidate | null {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return null;
  }
  return { name: name.trim() || 'Embedded asset', dataUrl, tags };
}

function asRecords(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function recordName(record: Record<string, unknown>, fallback: string): string {
  const name = record['name'];
  return typeof name === 'string' && name.trim() ? name : fallback;
}

/**
 * Collects one candidate per embedded slot occurrence (no deduplication) —
 * backgrounds, character portraits/sheets, item icons/images, dialogue
 * portrait overrides. Works on raw JSON and on typed projects alike.
 */
export function collectEmbeddedAssetCandidates(raw: unknown): EmbeddedAssetCandidate[] {
  if (!isRecord(raw)) {
    return [];
  }
  const candidates: EmbeddedAssetCandidate[] = [];

  for (const scene of asRecords(raw['scenes'])) {
    for (const bg of asRecords(scene['backgrounds'])) {
      const candidate = imageCandidate(recordName(bg, 'Background'), bg['image'], ['background']);
      if (candidate) candidates.push(candidate);
    }
  }

  for (const character of asRecords(raw['characters'])) {
    const label = recordName(character, 'Character');
    const portrait = imageCandidate(`${label} portrait`, character['portrait'], ['portrait']);
    if (portrait) candidates.push(portrait);
    const sheet = isRecord(character['spriteSheet']) ? character['spriteSheet'] : null;
    const sheetImage = imageCandidate(`${label} sprite sheet`, sheet?.['image'], ['sprite-sheet']);
    if (sheetImage) candidates.push(sheetImage);
  }

  for (const item of asRecords(raw['items'])) {
    const label = recordName(item, 'Item');
    const icon = stringCandidate(`${label} icon`, item['icon'], ['item-icon']);
    if (icon) candidates.push(icon);
    const image = stringCandidate(`${label} image`, item['image'], ['item-image']);
    if (image) candidates.push(image);
  }

  for (const dialogue of asRecords(raw['dialogues'])) {
    for (const node of asRecords(dialogue['nodes'])) {
      const portrait = stringCandidate(
        `${recordName(dialogue, 'Dialogue')} portrait`,
        node['portrait'],
        ['dialogue-portrait'],
      );
      if (portrait) candidates.push(portrait);
    }
  }

  return candidates;
}

/** Registry rows for every distinct embedded payload in the document. */
export function backfillAssets(raw: unknown): AssetDefinition[] {
  return registerAssets([], collectEmbeddedAssetCandidates(raw)).assets;
}

/**
 * How many embedded slots currently carry this registry asset's payload.
 * Missing assets (`dataUrl: null`) have usage 0 by definition.
 */
export function countAssetUsage(project: Project, asset: AssetDefinition): number {
  if (asset.dataUrl === null) {
    return 0;
  }
  return collectEmbeddedAssetCandidates(project).filter(
    (candidate) => candidate.dataUrl === asset.dataUrl,
  ).length;
}
