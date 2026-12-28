# AM.ADVENTURE — архитектура (обновлено: Block 0, после Phase 06)

## Принципы

1. **Editor и Runtime разделены.** Игровые данные (`project.json`) не зависят
   ни от React-компонентов редактора, ни от Phaser. Runtime запускает проект
   без открытого редактора (отдельное приложение `apps/runtime` и Play внутри
   редактора используют один и тот же мост `packages/renderer`).
2. **Данные — это документы с Zod-схемами.** Всё, что пишется на диск,
   валидируется на входе и на выходе (битый файл не перезапишет валидный).
3. **Никаких глобальных игровых переменных.** Состояние редактора — Zustand-
   стор (`apps/editor/src/store/editorStore.ts`), состояние runtime —
   экземпляр `PhaserRuntime`. Общие примитивы (логгер, шина событий, Result)
   живут в `packages/core`.
4. **Один Event System.** `EventBus` из core: `project:loaded`,
   `project:saved`, `runtime:state-changed`. Логирование идёт через единый
   `MemoryLogger`, который питает панель Console.
5. **Пакеты добавляются по мере реализации** и включаются в границы
   зависимостей ESLint в той же итерации (Block 0 закрыл это правило
   кодом, а не договорённостью).

## Диаграмма зависимостей (факт на Block 0)

Стрелка «A ──► B» = «A зависит от B». Границы проверяются
`no-restricted-imports` в `eslint.config.js` (Block 0): core не зависит
ни от кого; leaf-системы (`interaction-system`) импортируют только core;
`inventory-system`/`dialogue-system` — core + interaction;
`scene-system` — core + interaction; `character-system` — core + scene
(+ interaction транзитивно через scene); `project-system` компонует все
домены, но не renderer/UI/React; `renderer` импортирует домены и Phaser,
но не project-system/React/Zustand/Tauri; `ui-components` — только React
(peer). Приложения не импортируют друг друга.

```
apps/editor  ──► core, project-system, renderer, ui-components, scene/character/dialogue (через project re-export'ы и напрямую)
apps/runtime ──► core, project-system, renderer, ui-components (+ dialogue/inventory типы)
renderer     ──► core, scene-system, character-system, interaction-system,
                 inventory-system, dialogue-system        (+ Phaser 3, ленивый import)
project-system ► core, scene-system, character-system, interaction-system,
                 inventory-system, dialogue-system        (+ Zod)
character-system ► core, scene-system                     (+ Zod)
scene-system ──► core, interaction-system                 (+ Zod)
dialogue-system ► core, interaction-system                (+ Zod)
inventory-system ► interaction-system (+ core в deps)     (+ Zod)
interaction-system ► core                                 (+ Zod)
ui-components──► (peer: React 18)
core         ──► (ничего)
```

## Пакеты (9, все существуют на Block 0)

| Пакет                | Ответственность                                                                                                                                                                                                  |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core`               | Стабильные ID, `MemoryLogger`/`Logger`, `EventBus`, `AppError` + `Result<T>`                                                                                                                                     |
| `scene-system`       | Схемы сцен (format v2+): canonical layers, backgrounds (+parallaxFactor), entities, hotspots, walkable areas (+obstacles), placed characters; фабрики и геометрия                                                |
| `character-system`   | Определения персонажей: sprite sheets, анимации, state machine, A*-навигация по walk areas/obstacles, depth scaling, facing                                                                                      |
| `interaction-system` | 11 глаголов, условия (`always/state-is/state-not/flag/has-item`), response-цепочки (`say/set-state/set-flag/animation/sound/dialog/event/goto-scene/add-item/remove-item`), `resolveAction` (Phase 04–06)        |
| `inventory-system`   | Предметы, комбинации (мультисет входов, consume-правила, success/failure), `InventoryState`, `InventoryUiSettings` (Phase 05)                                                                                    |
| `dialogue-system`    | Граф диалога: 12 типов узлов, рёбра, локализация текстов по ключам, чистый интерпретатор `stepDialogue` (Phase 06)                                                                                               |
| `project-system`     | Схема `project.json` (format v3), `createProject` с демо (Bram workshop), миграции v0→v3, хранилища (memory/localStorage), Recent Projects, валидация ссылок                                                     |
| `renderer`           | `PhaserRuntime`: mount/play/pause/stop/setScene; персонажи с анимациями и навигацией, взаимодействия click→walk→face→respond, инвентарь, диалогиый executor-эффекты, параллакс фонов от позиции игрока (Block 0) |
| `ui-components`      | Примитивы редактора и runtime-UI: кнопки, поля, SVG-иконки, `InventoryBar`, `DialoguePlayer`, стили на токенах `--am-*`                                                                                          |
| `apps/editor`        | Tauri 2 shell + React UI: меню, тулбар, Explorer (сцены/персонажи/предметы/комбинации/диалоги), Viewport, Inspector, Console, Character/Item/Combination/Dialogue редакторы, undo/redo + автосейв                |
| `apps/runtime`       | Standalone-плеер: загружает `project.json`, играет активную сцену тем же `PhaserRuntime`; инвентарь и диалоги с переключателем языка                                                                             |

Целевые пакеты мастер-архитектуры, ещё не созданные (см. ROADMAP):
`asset-system` (Block 2), `audio-system` (Block 3), `event-system`
(Block 4), `quest-system` (Block 7)
(ядро Visual Logic, Block 4), `scripting-api`/`script-compiler`
(Block 5), `puzzle-system`, `quest-system`, `cutscene-system`,
`save-system`, `exporter`, `plugin-system`, `shared-types`.

## Формат проекта и версионирование

- Файл: `project.json`, `formatVersion: 3` — весь проект в одном файле,
  включая embedded data-URL ассеты (ограничение размера на уровне схем).
  Решение о будущем формате (папка проекта / asset registry) — ADR
  Блока 1 (`docs/DECISIONS.md`, `docs/PROJECT-FORMAT.md`).
- Валидация: Zod на чтении **и** на записи; кросс-ссылки (персонажи,
  предметы, диалоги, сцены в `goto-scene`/`change-scene`, слои) проверяются
  в `ProjectSchema.superRefine`.
- Миграции: v0 (без версии) → v1 → v2 → v3, каждая ступень покрыта тестами;
  документы из будущего отвергаются (`UNSUPPORTED_PROJECT_VERSION`).

## Хранение и защита от потери данных

1. **Автосейв** — каждое изменение документа пишется в хранилище
   (`localStorage` в браузере/webview); повреждённый автосейв отбрасывается
   с предупреждением, редактор не «кирпичится».
2. **Файл `project.json`** — Ctrl+S / Save: скачивание в браузере, нативный
   диалог + Rust-команды в Tauri.
3. **Recent Projects** — до 10 записей в отдельном хранилище.
   Undo/Redo: стек снапшотов документа (до 100 шагов).

## Renderer (Phaser 3)

- Phaser загружается **динамически** (`import('phaser')` внутри `mount()`):
  редактор не платит за Phaser, пока не нажат Play; в Node-тестах Phaser
  не нужен (тестируется чистая `toRenderModel` + хелперы, напр.
  `parallaxOffset`).
- Стейт-машина: `idle → playing ⇄ paused → stopped/…`, `error` при сбое.
  Callbacks: `onStateChange`, `onLog`, `onError`, `onSound`, `onGameEvent`,
  `onSceneTransition`, `onInventoryChange`, `onDialogueChange`.
- **Параллакс (Block 0):** сцена — фиксированный экран без камеры; фон с
  `parallaxFactor > 0` дрейфует против позиции игрока относительно центра
  сцены (`parallaxOffset`, макс. 32px × factor, сглаживание в update-цикле).
  Factor 0 = фон приклеен к сцене.
- Глубины: walk 800, grid 900, spawn 950, сущности 1000+layer×100+order,
  персонажи 2000+layer×100+order, hotspots 5000, debug 9000, hover 9400+.

## Редактор (apps/editor)

Layout главного окна (≥900px): MenuBar + Toolbar, Explorer │ Viewport │
Inspector, Console (сворачивается), StatusBar. Ниже 900px workbench
складывается в одну колонку с вертикальной прокруткой (Block 0, spec §19.14).
Tauri-shell: CSP ограничивает источники (`tauri.conf.json`), иконка —
фирменный ассет (Block 0). Windows-бинарь в этой среде **NOT TESTED**
(нет Rust/Windows) — см. `docs/KNOWN-LIMITATIONS.md`.

## Дизайн-система (black & yellow)

Токены в `:root` editor CSS (`--bg`, `--panel`, `--elevated(-2)`,
`--border(-soft)`, `--yellow`, `--yellow-hover`, `--text(-secondary)`,
`--muted`, `--success`, `--error`, `--warning`, `--violet` для узлов
графов), семантические `--am-*` алиасы для ui-components. Правило Block 0:
новый CSS не использует raw-hex вне `:root` — только `var(--…)`
(ui-components — `var(--am-*, <fallback>)`). Жёлтый — только акцент.
Иконки — единый SVG-набор в `ui-components` без эмодзи.

## Технологический стек (зафиксирован)

TypeScript (strict) · React 18 · Vite 6 · Tauri 2 · Phaser 3 · Zustand 5 ·
Zod 3 · `@xyflow/react` 13 · pnpm Workspaces · Vitest 3 · Playwright ·
ESLint 9 (flat, с dependency boundaries) + Prettier. Точные версии —
в `pnpm-lock.yaml`.
