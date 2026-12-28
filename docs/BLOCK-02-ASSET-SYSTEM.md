# Block 02 — Asset System + Asset Browser

Дата: 2026-12-28 · Базис: Block 1 (`c9e8b2a`) · Решения: ADR-001/002

## Что сделано

1. **Пакет `packages/asset-system`** (leaf, core + zod): схемы
   `AssetDefinition`/`AssetKind`, хелперы `contentHash` (FNV-1a 64),
   `parseDataUrl`, `kindFromMimeType`, `createAsset`, `registerAsset(s)`
   с дедупликацией по hash+size, `findMissingAssets`, `formatByteSize`.
   8 юнит-тестов.
2. **Формат v4** (`project-system`): `PROJECT_FORMAT_VERSION = 4`,
   поля `assets[]` (max 1024, уникальные ID в superRefine) и
   `engineCompatibility.minRuntimeVersion` (default `0.1.0`).
   Миграция v3→v4 backfill'ит реестр из встроенных payload'ов
   (`collectEmbeddedAssetCandidates`: фоны, портреты/спрайты персонажей,
   иконки/картинки предметов, портреты диалогов; дедупликация по hash).
   `createProject` также ships backfilled registry (демо: 6 ассетов).
   Будущие версии >4 по-прежнему отвергаются.
3. **Editor**: секция Assets в Explorer + диалог **Asset Browser**
   (поиск по имени/тегам/hash, фильтр по kind, превью картинок,
   метаданные kind/mime/size/hash/размеры, usage по слотам вставки,
   бейдж `missing`, импорт файла ≤15 МБ в реестр, кнопка
   «Register embedded», переименование, удаление только неиспользуемых).
   Стор: `importAsset`, `registerEmbeddedAssets`, `renameAsset`,
   `removeAsset` (guard по usage) + 3 теста.
4. **Границы**: asset-system добавлен в ESLint boundaries (leaf: только
   core), зависимости project-system/editor, tsconfig paths, lockfile.

## Проверка (фактически выполнено)

- Vitest: **153/153** (10 файлов; +8 asset-system, +2 project, +3 store).
- Typecheck всех пакетов PASS; ESLint PASS; `pnpm run build` PASS.
- Playwright `block 02`: PASS — браузер, поиск по тегу `background`,
  импорт `dot.png`, удаление неиспользуемого, персистентность после
  reload; скриншот `block02-asset-browser.png` проверен визуально.
- Миграционные тесты: v3→v4 backfill (≥3 ассета демо, уникальные hash),
  дубль asset id отклоняется.

## PARTIAL / не сделано (честно)

- Слоты по-прежнему несут встроенные payload'ы; реестровые строки их
  зеркалят. Переключение слотов на `assetId` — запланированные следующие
  итерации (ADR-002), критерий «ассеты ссылаются по ID» пока не закрыт.
- Relink UI для missing-ассетов: модель (`dataUrl: null` + бейдж) готова,
  но missing-ассетов пока неоткуда взять, кроме ручного JSON; полноценный
  relink — когда появятся внешние файлы/папка проекта.
- Демо-проект теперь хранит payload'ы дважды (слот + реестр) — до
  миграции слотов на assetId это осознанная цена перехода.
