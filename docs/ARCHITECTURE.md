# AM.ADVENTURE — архитектура (Phase 01)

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
5. **Пакеты добавляются по мере реализации.** В Phase 01 созданы только
   нужные пакеты; остальные из мастер-архитектуры появятся в своих фазах.

## Диаграмма зависимостей

```
apps/editor  ──► core, project-system, scene-system, renderer, ui-components
apps/runtime ──► core, project-system, scene-system, renderer, ui-components
renderer     ──► core, scene-system            (+ Phaser 3, ленивый import)
project-system ► core, scene-system            (+ Zod)
scene-system ──► core                          (+ Zod)
ui-components──► (peer: React 18)
core         ──► (ничего)
```

Стрелка «A ──► B» = «A зависит от B». UI редактора не проникает в пакеты
данных; renderer не знает про React/Zustand — только про документ сцены
и DOM-контейнер.

## Пакеты Phase 01

| Пакет            | Ответственность                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `core`           | Стабильные ID, `MemoryLogger`/`Logger`, `EventBus`, `AppError` + `Result<T>`, типы ошибок                                                                  |
| `scene-system`   | Zod-схемы сцены/сущностей, фабрики (`createScene`, `createEntity`), геометрия (кламп в границы сцены, immutable-перемещения)                               |
| `project-system` | Схема `project.json` (format v1), `createProject`, `parseProjectJson`/`serializeProject`, миграции v0→v1, хранилища (memory/localStorage), Recent Projects |
| `renderer`       | `PhaserRuntime`: mount/play/pause/stop/setScene/destroy поверх Phaser 3; чистая функция `toRenderModel(scene)`                                             |
| `ui-components`  | Примитивы интерфейса редактора (кнопка, стили, `cx`)                                                                                                       |
| `apps/editor`    | Tauri 2 shell + React UI: меню, тулбар, Project Explorer, Viewport, Inspector, Console, Project Manager, стор с undo/redo и автосейвом                     |
| `apps/runtime`   | Standalone-плеер: загружает `project.json`, играет активную сцену тем же `PhaserRuntime`                                                                   |

## Формат проекта и версионирование

- Файл: `project.json`, `formatVersion: 1` (Phase 01 — весь проект в одном
  файле: настройки + все сцены; так файл можно хранить в Git и открывать
  без редактора).
- Валидация: Zod на чтении **и** на записи. Невалидный документ не
  записывается на диск; невалидный файл открывается с понятной ошибкой
  в Console (коды: `INVALID_JSON`, `SCHEMA_VALIDATION_FAILED`,
  `UNSUPPORTED_PROJECT_VERSION`, `STORAGE_*`).
- Миграции: `migrateProject()` нормализует документы без `formatVersion`
  (v0) к текущей версии; документы из будущего отвергаются с требованием
  обновить редактор — файл молча не портится.
- Ограничение Phase 01 (осознанное): бинарные ассеты (картинки/звук) ещё не
  хранятся в проекте — для этого в следующих фазах вводится папка проекта
  и asset-система за тем же механизмом версий.

## Хранение и защита от потери данных

Три уровня, каждый честный и проверяемый:

1. **Автосейв** — каждое изменение документа пишется в хранилище
   (`localStorage` в браузере; в desktop тот же webview-стор) → проект
   восстанавливается после аварийного закрытия. Повреждённый автосейв
   отбрасывается с предупреждением в логе, редактор не «кирпичится».
2. **Файл `project.json`** — Ctrl+S / кнопка Save: в браузере скачивание
   файла, в Tauri — нативный диалог + Rust-команды `save_project_file` /
   `read_project_file` (запись по абсолютному пути).
3. **Recent Projects** — список последних проектов (недавние) в отдельном
   хранилище, лимит 10.

Undo/Redo редактора: стек снапшотов документа (до 100), одно действие =
один шаг (перетаскивание сущности коммитится одним шагом по отпусканию).

## Renderer (Phaser 3)

- Phaser загружается **динамически** (`import('phaser')` внутри `mount()`):
  редактор не платит ~1.5 МБ, пока не нажат Play; в Node-тестах Phaser не
  нужен вообще (тестируется чистая `toRenderModel`).
- Стейт-машина: `idle → playing ⇄ paused → stopped → playing…`,
  `error` при сбое загрузки/старта. Callbacks: `onStateChange`, `onLog`,
  `onError` — редактор и runtime-плеер подписываются по-разному.
- Сцена рисуется из render-модели: фон, сетка 64px, маркер спауна, сущности
  по видам (`rectangle`, `circle`, `label`, `spawn`) с именами.
  `setScene()` перерисовывает живой runtime при правках документа.
- PixiJS параллельно не подключается (по инструкции) — у Phaser свой рендер.

## Редактор (apps/editor)

Layout главного окна:

```
┌ MenuBar (File Edit Project Scene Game Tools Window Help) ┐
├ Toolbar: Save Undo Redo | +Scene | ▶Play ❚❚Pause ■Stop  ┤
├ Explorer │      Viewport (edit canvas / Phaser) │ Insp. ┤
├ Console (снизу, сворачивается)                           ┤
└ StatusBar: проект · сцена · автосейв · runtime-state     ┘
```

- Нет открытого проекта → Project Manager (New / Open / Recent).
- Viewport в режиме правки — DOM-превью документа (выделение и
  перетаскивание сущностей); Play монтирует настоящий Phaser в тот же
  слот. Это не «имитация runtime»: Phaser реально создаётся и уничтожается.
- Панели Explorer/Inspector/Console включаются/выключаются через меню
  Window; горячие клавиши: Ctrl+S/O/N/Z/Y, Space (Play/Pause), Delete.

## Дизайн-система (black & yellow)

Интерфейс оформлен в фирменной чёрно-жёлтой системе на CSS-токенах
(`--bg #0B0B0D`, `--panel #17171B`, `--elevated #202025`, `--border #303036`,
`--yellow #FFD400`, `--text #F5F5F5`, `--text-secondary #A1A1AA`,
`--muted #686872`, `--success #35C982`, `--error #F05252`,
`--warning #FFB547`); токены объявлены в `:root` editor/runtime,
`ui-components` использует их через `--am-*` алиасы. Жёлтый — только
акцент (Play, активные строки, выделение, фокус). Иконки — единый
SVG-набор в `ui-components` (без эмодзи). Полный перечень токенов и
правил — в `docs/PHASE-01-FINAL-ACCEPTANCE.md` (раздел 5).

## Технологический стек (зафиксирован)

TypeScript (strict) · React 18 · Vite 6 · Tauri 2 · Phaser 3 · Zustand 5 ·
Zod 3 · pnpm Workspaces · Vitest 3 · Playwright · ESLint 9 (flat) + Prettier.
Точные версии — в `pnpm-lock.yaml`.

## Дорожная карта пакетов (следующие фазы)

По мастер-инструкции, добавляются только после подтверждения текущей фазы:
`character-system`, `navigation-system` (walk areas/pathfinding),
`interaction-system` (hotspots), `inventory-system`, `dialogue-system`
(+ графовая логика на @xyflow/react), `event-system` (игровые события),
`puzzle-system`, `quest-system`, `cutscene-system`, `audio-system`,
`save-system` (игровые сохранения), `scripting-api` (TypeScript API),
`exporter`, `asset-system`. Примеры (`examples/the-lost-mechanism`) —
когда появятся соответствующие системы.
