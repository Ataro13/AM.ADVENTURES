import { AppError, err, isRecord, ok } from '@am-adventure/core';
import type { Result } from '@am-adventure/core';
import { createId } from '@am-adventure/core';
import { createBackgroundLayer, createCanonicalLayers } from '@am-adventure/scene-system';
import { ProjectSchema } from './schema.js';
import { backfillAssets } from './assets.js';
import type { Project } from './schema.js';
import { DEFAULT_PROJECT_SETTINGS, nowIso } from './defaults.js';

/**
 * Migrates an unknown parsed JSON value to the current project format.
 *
 * - `formatVersion: 4` (current, Block 2) is validated as-is.
 * - `formatVersion: 3` is upgraded to v4: the asset registry is backfilled
 *   from embedded payloads (ADR-002) and `engineCompatibility` is added.
 * - `formatVersion: 2` (Phase 02) is upgraded to v3: an empty character
 *   roster is added and scenes gain an empty placed-characters list.
 * - `formatVersion: 1` (Phase 01) is upgraded to v2 (canonical layers,
 *   entity rotation/layer, empty backgrounds/hotspots/walkAreas), then v3+.
 * - Missing `formatVersion` is treated as the pre-versioning v0 draft and
 *   normalized (missing fields filled with safe defaults), then upgraded.
 * - Anything newer than we understand is rejected with a clear error so a
 *   future file is never silently mangled by this build.
 */
export function migrateProject(raw: unknown): Result<Project> {
  if (!isRecord(raw)) {
    return err(new AppError('INVALID_PROJECT', 'Project file must contain a JSON object'));
  }

  const version = raw['formatVersion'] ?? 0;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
    return err(
      new AppError('INVALID_PROJECT', 'Project formatVersion must be a non-negative integer'),
    );
  }
  if (version > 4) {
    return err(
      new AppError(
        'UNSUPPORTED_PROJECT_VERSION',
        `Project format version ${version} is newer than this editor supports (max 4). Update AM.ADVENTURE to open it.`,
      ),
    );
  }

  const asV3 =
    version === 4 || version === 3
      ? raw
      : upgradeToV3(
          version === 0 ? upgradeToV2(normalizeV0(raw)) : version === 1 ? upgradeToV2(raw) : raw,
        );
  const candidate = version === 4 ? raw : upgradeToV4(asV3);
  const parsed = ProjectSchema.safeParse(candidate);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('; ');
    return err(
      new AppError(
        'SCHEMA_VALIDATION_FAILED',
        `Project file failed validation: ${details}`,
        parsed.error,
      ),
    );
  }
  return ok(parsed.data);
}

/** Upgrades a v3 document to v4: backfills the asset registry (ADR-002). */
function upgradeToV4(raw: Record<string, unknown>): Record<string, unknown> {
  return {
    ...raw,
    formatVersion: 4,
    assets: Array.isArray(raw['assets']) ? raw['assets'] : backfillAssets(raw),
    engineCompatibility: isRecord(raw['engineCompatibility'])
      ? raw['engineCompatibility']
      : { minRuntimeVersion: '0.1.0' },
  };
}

/** Upgrades a v2 document to the v3 shape (adds the character roster). */
function upgradeToV3(raw: Record<string, unknown>): Record<string, unknown> {
  const scenesRaw = Array.isArray(raw['scenes']) ? raw['scenes'] : [];
  const scenes = scenesRaw.map((sceneRaw) => {
    const scene = isRecord(sceneRaw) ? sceneRaw : {};
    return {
      ...scene,
      characters: Array.isArray(scene['characters']) ? scene['characters'] : [],
    };
  });
  return {
    ...raw,
    formatVersion: 3,
    scenes,
    characters: Array.isArray(raw['characters']) ? raw['characters'] : [],
  };
}

/** Upgrades a v1 (or normalized v0) document to the v2 shape. */
function upgradeToV2(raw: Record<string, unknown>): Record<string, unknown> {
  const scenesRaw = Array.isArray(raw['scenes']) ? raw['scenes'] : [];
  const scenes = scenesRaw.map((sceneRaw) => {
    const scene = isRecord(sceneRaw) ? sceneRaw : {};
    const layers = createCanonicalLayers();
    const objectsLayer = layers.find((layer) => layer.kind === 'objects') ?? layers[0]!;
    const entitiesRaw = Array.isArray(scene['entities']) ? scene['entities'] : [];
    const entities = entitiesRaw.map((entityRaw) => {
      const entity = isRecord(entityRaw) ? entityRaw : {};
      const existingLayerId =
        typeof entity['layerId'] === 'string' &&
        layers.some((layer) => layer.id === entity['layerId'])
          ? entity['layerId']
          : objectsLayer.id;
      return {
        ...entity,
        rotation:
          typeof entity['rotation'] === 'number' && Number.isFinite(entity['rotation'])
            ? entity['rotation']
            : 0,
        layerId: existingLayerId,
      };
    });
    return {
      ...scene,
      layers,
      backgrounds: Array.isArray(scene['backgrounds'])
        ? scene['backgrounds']
        : [createBackgroundLayer('background', 'Main Background')],
      entities,
      hotspots: Array.isArray(scene['hotspots']) ? scene['hotspots'] : [],
      walkAreas: Array.isArray(scene['walkAreas']) ? scene['walkAreas'] : [],
    };
  });
  return { ...raw, formatVersion: 2, scenes };
}

function normalizeV0(raw: Record<string, unknown>): Record<string, unknown> {
  const timestamp = nowIso();
  const settingsRaw = isRecord(raw['settings']) ? raw['settings'] : {};
  const settings = {
    windowWidth:
      typeof settingsRaw['windowWidth'] === 'number'
        ? settingsRaw['windowWidth']
        : DEFAULT_PROJECT_SETTINGS.windowWidth,
    windowHeight:
      typeof settingsRaw['windowHeight'] === 'number'
        ? settingsRaw['windowHeight']
        : DEFAULT_PROJECT_SETTINGS.windowHeight,
    defaultBackgroundColor:
      typeof settingsRaw['defaultBackgroundColor'] === 'string'
        ? settingsRaw['defaultBackgroundColor']
        : DEFAULT_PROJECT_SETTINGS.defaultBackgroundColor,
  };

  const scenesRaw = Array.isArray(raw['scenes']) ? raw['scenes'] : [];
  const scenes = scenesRaw.map((sceneRaw, index) => {
    const scene = isRecord(sceneRaw) ? sceneRaw : {};
    const width =
      typeof scene['width'] === 'number' ? scene['width'] : DEFAULT_PROJECT_SETTINGS.windowWidth;
    const height =
      typeof scene['height'] === 'number' ? scene['height'] : DEFAULT_PROJECT_SETTINGS.windowHeight;
    const entitiesRaw = Array.isArray(scene['entities']) ? scene['entities'] : [];
    return {
      id: typeof scene['id'] === 'string' && scene['id'] ? scene['id'] : createId('scene'),
      name:
        typeof scene['name'] === 'string' && scene['name'] ? scene['name'] : `Scene ${index + 1}`,
      width,
      height,
      backgroundColor:
        typeof scene['backgroundColor'] === 'string'
          ? scene['backgroundColor']
          : settings.defaultBackgroundColor,
      spawnPoint: isRecord(scene['spawnPoint'])
        ? scene['spawnPoint']
        : { x: width / 2, y: height / 2 },
      entities: entitiesRaw.map((entityRaw) => {
        const entity = isRecord(entityRaw) ? entityRaw : {};
        return {
          id: typeof entity['id'] === 'string' && entity['id'] ? entity['id'] : createId('entity'),
          name: typeof entity['name'] === 'string' && entity['name'] ? entity['name'] : 'Entity',
          kind: typeof entity['kind'] === 'string' ? entity['kind'] : 'rectangle',
          position: isRecord(entity['position'])
            ? entity['position']
            : { x: width / 2, y: height / 2 },
          size: isRecord(entity['size']) ? entity['size'] : { width: 96, height: 64 },
          color: typeof entity['color'] === 'string' ? entity['color'] : '#3b82f6',
          visible: typeof entity['visible'] === 'boolean' ? entity['visible'] : true,
          opacity: typeof entity['opacity'] === 'number' ? entity['opacity'] : 1,
          ...(typeof entity['label'] === 'string' ? { label: entity['label'] } : {}),
        };
      }),
    };
  });

  const firstScene = scenes[0] as { id: string } | undefined;
  return {
    id: typeof raw['id'] === 'string' && raw['id'] ? raw['id'] : createId('project'),
    name: typeof raw['name'] === 'string' && raw['name'] ? raw['name'] : 'Untitled Adventure',
    formatVersion: 1,
    createdAt: typeof raw['createdAt'] === 'string' ? raw['createdAt'] : timestamp,
    updatedAt: typeof raw['updatedAt'] === 'string' ? raw['updatedAt'] : timestamp,
    settings,
    activeSceneId:
      typeof raw['activeSceneId'] === 'string' && scenes.some((s) => s.id === raw['activeSceneId'])
        ? raw['activeSceneId']
        : (firstScene?.id ?? createId('scene')),
    scenes:
      scenes.length > 0
        ? scenes
        : [
            {
              id: createId('scene'),
              name: 'Main Scene',
              width: settings.windowWidth,
              height: settings.windowHeight,
              backgroundColor: settings.defaultBackgroundColor,
              spawnPoint: { x: settings.windowWidth / 2, y: settings.windowHeight / 2 },
              entities: [],
            },
          ],
  };
}
