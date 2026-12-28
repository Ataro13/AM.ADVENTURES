# AM.ADVENTURE

**AM.ADVENTURE** — специализированный движок для создания 2D приключенческих игр
(Point & Click) от **AM.GAMES**. Это не универсальный движок: продукт целиком
посвящён жанру в духе Deponia, Broken Sword, The Secret of Monkey Island,
Thimbleweed Park и Day of the Tentacle (механики жанра, не копируя их дизайн
и ресурсы).

Состав продукта:

- **AM.ADVENTURE Editor** — desktop-инструмент (Tauri 2 + React + Vite):
  Project Manager, Scene Editor, Inspector, Console, Play/Pause/Stop.
- **AM.ADVENTURE Runtime** — игровой плеер на Phaser 3: загружает
  `project.json` и запускает активную сцену без редактора.
- **Независимый формат проекта** — один человекочитаемый `project.json`
  (Zod-схемы, версионирование `formatVersion`, миграции).

> **Статус: Phase 01 — Core Foundation.** Реализованы монорепозиторий,
> главное окно редактора, Project Manager, система файлов проекта
> (`project.json` + Zod + миграции), базовый Scene Editor, подключение
> Phaser Runtime (настоящие Play/Pause/Stop), логирование и тесты.
> Инвентарь, диалоги, загадки, кат-сцены и AI Assistant **намеренно не
> реализованы** — они идут следующими фазами после подтверждения Phase 01.
> См. [docs/PHASE-01-REPORT.md](docs/PHASE-01-REPORT.md).

## Быстрый старт

Требования: Node.js ≥ 20. pnpm подхватывается через corepack (версия
зафиксирована в `packageManager`).

```bash
corepack enable
pnpm install

# Редактор (http://localhost:5173)
pnpm dev:editor

# Runtime / плеер (http://localhost:5174)
pnpm dev:runtime
```

Проверка приёмки Phase 01 вручную:

1. Откройте редактор → **New Project…** → задайте имя → **Create Project**.
2. В Project Explorer нажмите **+ Scene** — сцена добавилась.
3. Перетащите сущность во вьюпорте, отредактируйте поля в Inspector.
4. Нажмите **Save** (Ctrl+S) — файл `project.json` скачается
   (в desktop-сборке — диалог сохранения на диск); автосейв пишется
   непрерывно.
5. Перезагрузите страницу / перезапустите приложение — проект восстановится
   из автосейва; файл `project.json` можно открыть через **Open Project…**.
6. Нажмите **Play** — Phaser Runtime реально монтируется и рисует сцену;
   **Pause** замораживает, **Stop** выгружает runtime обратно в редактор.

## Структура репозитория

```
apps/
  editor/                 # Tauri 2 + React + Vite редактор (+ src-tauri/)
  runtime/                # standalone плеер на Phaser 3
packages/
  core/                   # id, logger, EventBus, ошибки/Result
  project-system/         # project.json: Zod-схемы, миграции, хранилища, recent
  scene-system/           # модель сцены и сущностей (Zod), геометрия
  renderer/               # мост к Phaser 3 (mount/play/pause/stop/setScene)
  ui-components/          # общие UI-примитивы редактора
docs/                     # архитектура, отчёт Phase 01, сборка Windows
e2e/                      # Playwright-спеки приёмки
```

Пакеты создаются по мере реализации фаз (см. дорожную карту
в `docs/ARCHITECTURE.md`): character/navigation/interaction/inventory/
dialogue/event/puzzle/quest/cutscene/audio/save/scripting/exporter появятся
в следующих фазах, а не пустыми папками сейчас.

## Скрипты

| Команда                        | Что делает                                        |
| ------------------------------ | ------------------------------------------------- |
| `pnpm dev:editor` / `pnpm dev` | Редактор (Vite, порт 5173)                        |
| `pnpm dev:runtime`             | Runtime-плеер (Vite, порт 5174)                   |
| `pnpm build`                   | Продакшн-сборка редактора и runtime               |
| `pnpm typecheck`               | Строгий TypeScript по всем проектам               |
| `pnpm test`                    | Vitest (unit + integration)                       |
| `pnpm test:e2e`                | Playwright (нужны браузеры, см. ниже)             |
| `pnpm lint` / `pnpm format`    | ESLint (flat) / Prettier                          |
| `pnpm tauri:dev`               | Desktop-редактор в окне Tauri                     |
| `pnpm tauri:build`             | Windows-исполняемый файл/инсталлятор (см. сборку) |

## Формат проекта (project.json)

```json
{
  "id": "project_…",
  "name": "My Adventure",
  "formatVersion": 1,
  "createdAt": "2026-12-27T…Z",
  "updatedAt": "2026-12-27T…Z",
  "settings": {
    "windowWidth": 1280,
    "windowHeight": 720,
    "defaultBackgroundColor": "#1b2a41"
  },
  "activeSceneId": "scene_…",
  "scenes": [
    {
      "id": "scene_…",
      "name": "Main Scene",
      "width": 1280,
      "height": 720,
      "backgroundColor": "#1b2a41",
      "spawnPoint": { "x": 640, "y": 475 },
      "entities": [
        {
          "id": "entity_…",
          "name": "Hero",
          "kind": "rectangle",
          "position": { "x": 640, "y": 475 },
          "size": { "width": 120, "height": 80 },
          "color": "#3b82f6",
          "visible": true,
          "opacity": 1
        }
      ]
    }
  ]
}
```

Полная схема, правила валидации и миграции —
[packages/project-system/src/schema.ts](packages/project-system/src/schema.ts).

## Сборка Windows (desktop)

Пошагово: [docs/BUILD-WINDOWS.md](docs/BUILD-WINDOWS.md). Кратко: установить
Rust (MSVC target) + Visual Studio Build Tools + WebView2, затем
`pnpm install && pnpm tauri:build`.

## Документация

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — архитектура, границы
  Editor/Runtime, зависимости пакетов, принятые решения.
- [docs/PHASE-01-REPORT.md](docs/PHASE-01-REPORT.md) — отчёт по Phase 01:
  чеклист задач, критерии приёмки, тесты, известные ограничения.
- [docs/PHASE-01-FINAL-ACCEPTANCE.md](docs/PHASE-01-FINAL-ACCEPTANCE.md) —
  финальная приёмка Phase 01: архитектура, E2E, Tauri, black/yellow
  дизайн-система, скриншоты (Phase 02 не начата).
- [docs/BUILD-WINDOWS.md](docs/BUILD-WINDOWS.md) — сборка desktop-версии.
