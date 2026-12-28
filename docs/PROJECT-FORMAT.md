# AM.ADVENTURE — формат проекта (`project.json`)

## Версии

| Версия | Изменения                                                                                      | Миграция       |
| ------ | ---------------------------------------------------------------------------------------------- | -------------- |
| v0     | pre-versioning черновик (без `formatVersion`)                                                  | normalize → v1 |
| v1     | Phase 01: сцены с сущностями                                                                   | → v2           |
| v2     | Phase 02: слои, фоны, hotspots, walkable areas                                                 | → v3           |
| v3     | Phase 03: персонажи; аддитивно Phase 05–06 (items, combinations, inventory, dialogues, locale) | → v4           |
| v4     | Block 2: `assets[]` (asset registry, ADR-002) + `engineCompatibility`                          | текущая        |

Правила:

- Документ валидируется Zod-схемой на чтении **и** записи; невалидный
  файл не перезаписывает валидный проект.
- Миграции идут ступенями (v0→v1→v2→v3→v4) и покрыты тестами на
  lossless upgrade и отказ от будущих версий
  (`UNSUPPORTED_PROJECT_VERSION` при `formatVersion > 4`).
- Стабильные ID везде (`id` проходит `IdSchema`); кросс-ссылки проверяются
  в `ProjectSchema.superRefine` (сцены, персонажи, предметы, диалоги,
  слои, asset IDs).

## Поля v4 (дополнение к v3)

- `assets: AssetDefinition[]` (default `[]`) — реестр ассетов пакета
  `asset-system`: `{ id, name, kind: image|audio|font|video|data,
mimeType, dataUrl|null, hash, sizeBytes, width?, height?, tags[] }`.
  `dataUrl: null` означает missing-ассет (виден в Asset Browser, relink —
  следующая итерация). При миграции v3→v4 реестр заполняется backfill'ом
  из встроенных ассетов проекта (дедупликация по hash).
- `engineCompatibility: { minRuntimeVersion: string }` (default `0.1.0`) —
  минимальная версия рантайма, способная открыть проект; экспортёр
  (Block 11) будет писать сюда версию собранного рантайма.

## Встроенные payload'ы (переход)

Слоты сцен/персонажей/предметов по-прежнему несут `dataUrl` (ADR-002:
ссылки по `assetId` мигрируют поэтапно). Реестр в v4 — зеркало и точка
роста: импорт новых ассетов идёт через него, usage считается по
равенству data-URL, дубликаты одного payload схлопываются регистрацией.

## Ограничения

- Лимиты размеров — на уровне схем (напр. картинка сцены ≤12 МБ data URL,
  активный набор ассетов ограничен числом 1024 на проект).
- Атомарная запись файла и backup — ответственность хранилищ
  (`storage.ts`); в Tauri запись выполняется Rust-командами по пути.
