# Phase 01 — Core Foundation: отчёт

Статус: **выполнено в объёме фазы; ожидает подтверждения перед Phase 02.**
Актуализация: финальная приёмка с реальным Playwright-прогоном и
black/yellow дизайном — `docs/PHASE-01-FINAL-ACCEPTANCE.md` (Playwright
здесь отмечен как не запускавшийся на момент исходного отчёта; позже запущен — 3/3 PASSED).
Инвентарь, диалоги, загадки, кат-сцены и AI Assistant не реализовывались
(прямой запрет фазы).

## Чеклист задач фазы

| #   | Задача                                     | Реализация                                                                                                                                                      | Доказательство                                                                                         |
| --- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| 1   | Монорепозиторий pnpm Workspaces            | Корень + `apps/*`, `packages/*`, `packageManager: pnpm@9.15.4`, lock-файл                                                                                       | `pnpm-workspace.yaml`, `pnpm-lock.yaml`                                                                |
| 2   | TypeScript, React, Vite, Tauri 2, Phaser 3 | Strict TS; React 18 + Vite 6 (editor/runtime); Tauri 2 scaffold в `apps/editor/src-tauri`; Phaser 3 в `packages/renderer`                                       | `pnpm -r typecheck` зелёный; `pnpm build` собирает оба приложения                                      |
| 3   | ESLint, Prettier, Vitest, Playwright       | ESLint 9 flat + Prettier; Vitest-конфиг в корне; Playwright-конфиг + спеки                                                                                      | `pnpm lint` чист; `pnpm test` 37/37; `e2e/editor.spec.ts`                                              |
| 4   | Базовая архитектура Editor/Runtime         | Пакеты `core`, `scene-system`, `project-system`, `renderer`, `ui-components`; приложения `editor`, `runtime`; зависимости без циклов                            | `docs/ARCHITECTURE.md`                                                                                 |
| 5   | Главное desktop-окно AM.ADVENTURE          | Tauri-окно 1400×900, заголовок «AM.ADVENTURE — AM.GAMES», тёмная тема; в браузере — тот же UI                                                                   | `apps/editor/src-tauri/tauri.conf.json`                                                                |
| 6   | Главное меню (8 пунктов)                   | File/Edit/Project/Scene/Game/Tools/Window/Help; все пункты работают (не декоративные)                                                                           | `MenuBar.tsx`, `App.tsx` (handleAction)                                                                |
| 7   | Project Manager                            | New Project (диалог: имя, размер, фон), Open Project (файл/нативный диалог), Recent Projects (список, удаление), Project Settings (диалог + секция в Inspector) | `ProjectManager.tsx`, `NewProjectDialog.tsx`, `ProjectSettingsDialog.tsx`                              |
| 8   | Система файлов проекта                     | Хранилища: память (тесты), localStorage (автосейв), файл на диске (download в браузере, Rust-команды в Tauri)                                                   | `packages/project-system/src/storage.ts`, `apps/editor/src/lib/fileService.ts`, `src-tauri/src/lib.rs` |
| 9   | `project.json`                             | Один файл: метаданные, настройки, сцены, сущности; `formatVersion: 1`                                                                                           | `packages/project-system/src/schema.ts`                                                                |
| 10  | Zod-валидация                              | Схемы проекта/сцены/сущностей; валидация на чтении и на записи; `activeSceneId` обязан существовать; дубли сцен запрещены                                       | тесты в `project-system.test.ts`                                                                       |
| 11  | Сохранение/загрузка проекта                | Автосейв после каждого изменения + явный Save в файл; Open через выбор файла; восстановление при старте                                                         | `editorStore.ts` (`applyProject`→`autosave`), тесты стора                                              |
| 12  | Базовый Scene Editor                       | Сцены (add/select/delete/rename), сущности (add rect/circle/label/spawn, select, drag, edit в Inspector, delete), spawn point                                   | `ProjectExplorer.tsx`, `Viewport.tsx`, `Inspector.tsx`                                                 |
| 13  | Phaser Runtime подключён                   | `PhaserRuntime` (ленивый `import('phaser')`): mount/play/pause/stop/setScene/destroy                                                                            | `packages/renderer/src/PhaserRuntime.ts`                                                               |
| 14  | Кнопки Play / Pause / Stop                 | Реально монтируют/паузят/уничтожают Phaser.Game; бейдж состояния; Space = Play/Pause                                                                            | Toolbar + Viewport; Phaser вынесен в отдельный чанк в сборке                                           |
| 15  | Логирование и обработка ошибок             | Единый `MemoryLogger` → панель Console; `AppError`-коды; `Result<T>` на границах (парсинг/хранилища); ошибки runtime — в Console и алертом во вьюпорте          | `packages/core`, `ConsolePanel.tsx`                                                                    |

Интерфейс по ТЗ: верхняя панель инструментов ✓, слева Project Explorer ✓,
центр Viewport ✓, справа Inspector ✓, снизу Console ✓ (+ StatusBar).

## Приёмка (как проверить руками)

1. `corepack enable && pnpm install && pnpm dev:editor` → Project Manager.
2. **New Project…** → имя, размер 1280×720 → **Create Project**.
   Виден Explorer (Main Scene + 3 стартовые сущности), Viewport, Inspector.
3. **+ Scene** → появилась «Scene 2». Перетащите сущность во Viewport,
   переименуйте в Inspector — позиция обновилась.
4. **Play** → canvas Phaser рисует сцену (фон, сетка, сущности, SPAWN).
   **Pause** → бейдж PAUSED. **Stop** → обратно редакторское превью.
5. **Save** (Ctrl+S) → скачился `project.json`. Закройте/перезагрузите
   приложение → проект восстановился из автосейва (включая Scene 2).
6. **Open Project…** → выберите сохранённый `project.json` → проект открылся.
7. Desktop: `pnpm tauri:dev` → то же самое в нативном окне Tauri
   (см. `docs/BUILD-WINDOWS.md`).

То же покрытие автоматизировано: `e2e/editor.spec.ts` (создание → сцена →
Play/canvas → Pause/Stop; перезагрузка → восстановление). Запуск:
`pnpm exec playwright install chromium && pnpm test:e2e`.

## Автоматическая проверка (выполнено в этой среде)

- `pnpm install` — успешно, версии зафиксированы в lock-файле.
- `pnpm -r run typecheck` — успешно, все 7 проектов (strict, без `any`).
- `pnpm test` — **37 тестов, все зелёные** (5 файлов):
  core (id/logger/events/errors), scene-system (схемы/геометрия),
  project-system (round-trip сериализации, миграции v0→v1, отказ от
  будущих версий, хранилища, recent), renderer (render-модель, стейт-машина
  без DOM), editor store (жизненный цикл проекта, восстановление после
  «перезапуска», undo/redo, сущности).
- `pnpm lint` — чисто; `pnpm format` применён.
- `pnpm build` — успешно: редактор и runtime; Phaser — отдельный ленивый
  чанк (~1.48 МБ), основной чанк редактора ~254 КБ.
- Dev-серверы редактора (5173) и runtime (5174) запускаются и отдают UI.

## Честные ограничения Phase 01

- **Tauri в этой песочнице не собирался** (нет Rust-тулчейна): scaffold
  полный (Cargo/tauri.conf/capabilities/команды ФС), сборка — на Windows
  по `docs/BUILD-WINDOWS.md`. Веб-сборка редактора при этом полностью
  рабочая и является тем же UI.
- **Playwright-спеки написаны, но не запускались** в этой среде (скачивание
  браузеров недоступно). Юнит/integration-тесты (Vitest) запускались.
- **Иконка приложения** — placeholder (янтарный квадрат): сгенерированные
  PNG/ICO в `src-tauri/icons/`; заменить брендовым артом перед релизом.
- **Файл проекта — один `project.json`** (без папки ассетов): карты/звуки
  придут с asset-системой в следующих фазах; формат это позволяет через
  миграцию версии.
- **Standalone runtime из меню редактора** в браузере-привью открывается
  по `VITE_RUNTIME_URL`/`localhost:5174` при локальном dev; иначе редактор
  честно пишет в Console, как запустить runtime отдельно (встроенный Play
  использует тот же Phaser-мост).
- Сущности Phase 01 — плейсхолдеры сцены (прямоугольник/круг/метка/спавн):
  персонажи, хотспоты, навигация — следующие фазы по плану.

## Готовность к следующей фазе

Phase 02 не начиналась (по инструкции — только после подтверждения).
Предлагаемый порядок по мастер-плану: character/navigation/interaction →
inventory → dialogue/graph → … — по подтверждению владельца.
