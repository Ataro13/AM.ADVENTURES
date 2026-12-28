# AM.ADVENTURE — Roadmap по блокам (из GAP-ANALYSIS)

Источник: `docs/GAP-ANALYSIS.md` (спецификация vs код на коммите `18b2f4f`).
Каждый блок: реализация → гейты (format/typecheck/lint/vitest/build/E2E по
релевантности) → коммит → отчёт. Статусы ниже обновляются по мере работы.

## Блоки

- [x] **Block 0 — P01-долг + фикс параллакса.** CSP в Tauri, фирменная
      иконка, E2E <900px + адаптация раскладки, параллакс в рантайме
      (модель: дрейф против позиции игрока, `parallaxOffset`), hex→токены
      в CSS фазы 06, ESLint dependency boundaries, обновлён
      `ARCHITECTURE.md`, созданы `ROADMAP.md` + `KNOWN-LIMITATIONS.md`.
      Критерий «Windows-сборка реально запущена» — **NOT TESTED** в этой
      среде (нет Rust/Windows); снятие NOT TESTED требует Windows-машины/CI.
- [x] **Block 1 — ADR формата проекта и ассетов.** `docs/DECISIONS.md`
      (ADR-001…005) + `docs/PROJECT-FORMAT.md`: авторский формат остаётся
      одним файлом (папка — на экспорте), asset registry с hash,
      `apps/player` отложен до Block 11, параллакс = игрок-якорь,
      скриптинг без eval.
- [x] **Block 2 — Asset System + Asset Browser.** Пакет `asset-system`
      (реестр ID/hash/метаданные, дедупликация), формат **v4** с backfill
      при миграции, Asset Browser в редакторе (поиск/фильтр по kind/
      превью/usage/missing, импорт файлов, register embedded, rename,
      запрет удаления используемых). PARTIAL по ADR-002: слоты пока несут
      встроенные payload'ы, ссылки по `assetId` мигрируют поэтапно;
      relink missing — когда появятся missing-ассеты из импорта.
- [x] **Block 3 — Audio System.** Пакет `audio-system` (кью/шины/настройки,
      браузерный движок HTMLAudio: loop/fade-in/volume/mute, stop/bus/all),
      поля проекта `audioCues`/`audioSettings` (аддитивно, формат v4),
      рантайм играет по именам из звуковых ответов/диалогов/предметов с
      сохранением legacy `onSound`; редакторская секция Audio (CRUD +
      импорт файлов). Демо-кью `creak`/`thud` с реальными WAV-пейлоадами.
- [x] **Block 4 — Visual Logic Engine (ядро).** Пакет `event-system`:
      event/branch/action/delay/subgraph, условия and/or, 10 действий,
      переменные, интерпретатор с trace + maxSteps, валидатор графов.
      Рантайм исполняет эффекты (say/sound/dialogue/items/goto), события
      item-picked-up/scene-entered. Редактор: структурированный список
      узлов/рёбер + preview-run (канвас-граф — развитие). Демо-цепочка
      двери работает в Play и standalone runtime.
- [ ] **Block 5 — TypeScript Scripting.** Сначала контракт
      `scripting-api` (домены, lifecycle, interop с VL), затем Monaco +
      Script Browser, компилятор без eval, module registry, source maps,
      диагностика в редакторе. Критерий: TS-механика ↔ граф ↔ событие.
- [x] **Block 6 — Project Validator + Diagnostics.** Панель
      Error/Warning/Info со ссылками на ресурс: missing translations
      (error для default locale), missing/silent audio cues, дубли
      ассетов по hash, достижимость сцен, VL-графовые issues, дубли
      имён. Кнопка Go to ведёт в сцену/диалог/граф. (Подтянут раньше
      по зависимостям экспорта; скриптовые проверки — после Block 5.)
- [x] **Block 7 — Puzzle & Quest.** Пакет `quest-system`: стадии,
      objective'ы по событиям/сценам/предметам/переменным/флагам/
      диалогам, hidden/optional, награды поверх VL-эффектов, чистый
      трекер с уведомлениями, валидатор. Демо-квест двери работает в
      Play и standalone runtime. (HUD-треккер и сейвы — Blocks 9/10.)
- [ ] **Block 8 — Cutscene & Timeline Studio.** Треки/ключевые кадры/
      маркеры, параллельность, skip/cancel, preview.
- [ ] **Block 9 — UI Editor и темы рантайма.** Проектные интерфейсы
      (меню/инвентарь/диалоги): anchors, themes, локализация.
- [ ] **Block 10 — Game Save System.** Слоты manual/auto/quick,
      метаданные+скриншот, миграции сейвов, backup/quarantine.
- [ ] **Block 11 — Export Pipeline.** HTML5-экспортёр + manifest +
      smoke-тест; затем ADR на `apps/player` и Windows standalone
      (реальная сборка на Windows, инсталлятор после проверки).
- [ ] **Block 12 — Debugger/Profiler (полный).** FPS/frame-time,
      инспекторы состояния, event history, graph trace, breakpoints.
- [ ] **Block 13 — Workspace & Design hardening (P15 + §19).**
      Resizable/dockable панели с персистом, preferences, command
      palette, shortcuts screen, zoom/rulers сцены, minimap графов,
      UI Kit страница, `docs/design/*`.
- [ ] **Block 14 — Plugin SDK.** Манифест, права, extension points —
      после стабилизации scripting API.
- [ ] **Block 15 — Golden sample + Release 1.0.** Демо растёт до
      `examples/the-lost-mechanism`; релиз после прохождения
      экспортированной sample-игры.

Попутно на каждом блоке: документация из §14 по мере появления систем
(`VISUAL-LOGIC.md`, `SCRIPTING-API.md`, `EXPORT-*.md` и т.д.),
`KNOWN-LIMITATIONS.md` ведётся непрерывно.
