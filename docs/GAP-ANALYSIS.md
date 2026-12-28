# GAP ANALYSIS — AM.ADVENTURE vs Master Product Specification

Дата: 2026-12-28 · Базис кода: коммит `18b2f4f` (Phase 06 завершена)
Источник требований: `AM_ADVENTURE_MASTER_PRODUCT_SPECIFICATION` (разделы 0–19)
Метод: построчная сверка спецификации с кодом (пакеты, схемы, рантайм,
редактор, тесты, конфиги). Статусы ниже — только по фактически
существующему коду; тесты по фазам 01–06 зелёны (Vitest 137/137,
Playwright 9/9 на момент анализа).

Легенда: `IMPLEMENTED` — реализовано и работает · `PARTIAL` — реализована
часть · `MISSING` — отсутствует · `BROKEN` — заявлено/авторится, но не
работает в рантайме.

## Сводка

| Статус      | Разделы (укрупнённо)                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| IMPLEMENTED | §3 стек, §15 протокол процесса, P04 взаимодействия; подсистемы: undo/redo+autosave, миграции v1→v3, inventory, dialogue graph+preview       |
| PARTIAL     | §1, §2, §4, §7 (P01,P02,P03,P05,P06,P12,P15), §8, §9, §10, §11, §12, §13, §14, §19                                                          |
| MISSING     | §5 scripting, §6 visual logic, P07–P11, P13, P14, P16, Asset Browser, экспорт, плагины, cutscenes, quest/puzzle, game saves, audio playback |
| BROKEN      | Parallax (авторится в редакторе, рантайм игнорирует)                                                                                        |

Целевых пакетов по §4.2 — 21; существует 9 (`core`, `project-system`,
`scene-system`, `character-system`, `interaction-system`,
`inventory-system`, `dialogue-system`, `renderer`, `ui-components`).
Отсутствуют: `shared-types`, `asset-system`, `navigation-system`,
`event-system`, `puzzle-system`, `quest-system`, `cutscene-system`,
`audio-system`, `save-system`, `scripting-api`, `script-compiler`,
`exporter`, `plugin-system`.

---

## По разделам спецификации

### §1 Видение продукта — PARTIAL

Adventure-first и разделение Editor/Runtime соблюдены (§4). «Проект
переносим» — да (один `project.json`, без абсолютных путей).
«Все ключевые системы через документированный API» — нет (публичного
игрового API нет). «Диагностика — часть продукта» — частично (консоль,
оверлеи навигации; профайлера/валидатора-панели нет).

### §2 Конкурентная стратегия — PARTIAL

Сцены, персонажи, взаимодействия, инвентарь, диалоги — на месте.
Отсутствуют конкурентные козыри из roadmap: visual logic, scripting,
cutscenes, quests, экспорт. Паритет с Visionaire/AC по этим пунктам = 0.

### §3 Технологический стек — IMPLEMENTED

TypeScript strict, React 18, Vite, Tauri 2 (конфиг), Phaser 3, Zustand,
Zod, `@xyflow/react` 13, pnpm workspaces, Vitest, Playwright, ESLint +
Prettier — все на месте и используются. Запреты соблюдены: нет PixiJS,
нет `eval`/`new Function` для пользовательского кода (кода пользователя
пока нет вовсе), рантайм не импортирует React/Zustand, доменные пакеты
не импортируют React/Tauri. Monaco/esbuild отсутствуют — появятся в
скриптинге (P08) по плану спецификации.

### §4 Целевая архитектура — PARTIAL

- `apps/editor`, `apps/runtime` — есть. `apps/player` — нет (по спеке
  нужен ADR; ADR не написан — MISSING документации).
- Направление зависимостей `core → domain → runtime → apps` соблюдается
  по построению, но **автоматических dependency rules нет** (в
  `eslint.config.js` нет import-boundary правил).
- Runtime lifecycle (§4.4): есть mount/play/pause/stop/setScene и
  корректный teardown Phaser. Нет стадий bootstrap/manifest/validate/
  restore-save — PARTIAL.
- Формат проекта (§4.5): сейчас один `project.json` с embedded data-URL
  ассетами вместо целевой структуры `scenes/`, `characters/`, `assets/`
  и т.д. Есть: стабильные ID, Zod, `formatVersion=3`, миграции с
  тестами, отказ от будущих версий. Нет: `engineCompatibility`, `assetId`
  - checksum, atomic save, backup/restore. — PARTIAL (нужен ADR, см.
    последовательность).

### §5 Visual Logic + TypeScript Code — MISSING

Целиком отсутствует: Script Editor, Monaco, SDK (`@am-adventure/sdk`),
компилятор, module registry, lifecycle скриптов, debugger, script
testing. Заделы: `EventBus` и `MemoryLogger` в `core`, callback-контракт
рантайма (onSound/onGameEvent/onSceneTransition), executor диалогов как
образец чистого интерпретатора. Это крупнейший отсутствующий блок
продукта (P07+P08).

### §6 Visual Logic Engine — MISSING (как общий движок)

Общего типизированного графа с событиями/переменными/подграфами/
отладкой нет. Доменные предшественники: responses действий (§P04) —
фактически линейные action-цепочки; граф диалогов (P06) — настоящий
интерпретатор, но только для диалогов. Узлы событий (On Item Picked Up,
On Variable Changed…), AND/OR/NOT, Delay/Parallel/Subgraph, валидация
портов, execution trace — отсутствуют.

### §7 Фазы разработки — см. детализацию ниже

### §8 Экспортный формат и совместимость — PARTIAL

Есть: версионирование формата, миграции без потери данных (тесты),
отказ от будущих majors. Нет: build manifest, `engineCompatibility`,
pin версии рантайма, save compatibility (игровых сейвов нет).

### §9 Дизайн-система (Black & Yellow) — PARTIAL

- Токены централизованы: editor `:root` (`--bg`, `--panel`, `--yellow`
  … значения совпадают с таблицей §9.2) + semantic aliases `--am-*`;
  ui-components использует `var(--am-*)` с фолбэками. 283 использования
  `var(--…)` в editor CSS. **Регрессия долга:** CSS фазы 06 (диалог-
  редактор/узлы) добавлен с raw-hex литералами вне токенов.
- Раскладка §9.4: menu/toolbar/explorer/viewport/inspector/console/
  status bar — есть. Панели **не resizable/dockable/collapsible**,
  layout не персистится.
- §9.7 «runtime UI отдельна»: НЕ соблюдён — `InventoryBar` и
  `DialoguePlayer` — общие компоненты в брендовой палитре; проектной
  темы игрового UI нет.

### §10 Asset & Content Workflow — PARTIAL

- Asset Browser — MISSING (импорт только через файловые диалоги в
  редакторах фона/персонажей/предметов/портретов).
- Import pipeline — PARTIAL: валидация типа/размера (`readImageFile`,
  лимит 8 МБ), reimport через замену. Нет: стабильных asset ID, hash,
  derivatives, метаданных, reimport-настроек, duplicate detection,
  usage references.
- Форматы: PNG/JPEG/WebP изображения — IMPLEMENTED; аудио, шрифты,
  видео — MISSING.

### §11 Локализация и нарратив — PARTIAL

Есть: ключи отдельно от текста (диалоги), фолбэк locale→default→key,
переключатель языка в рантайме, демо EN+FR. Нет: plurals, font fallback,
overflow warnings, VO per locale (только имя звука), CSV/PO экспорт/
импорт, missing-translation diagnostics, локализации редакторского UI,
subtitle timing как сущность.

### §12 Performance & Reliability — PARTIAL

Есть: dispose всего Phaser при stop, autosave, понятные ошибки,
логи со стабильными ID. Нет: измеримых бюджетов и профайлера (§12
перечень метрик не собирается), React ErrorBoundary, backup перед
миграциями, гарантии отсутствия дублей листенеров при переходах сцен
(косвенно покрыто E2E, не контрактом).

### §13 Testing Strategy — PARTIAL

Слои: unit ✓, integration (storage/migrations) ✓, runtime integration
(Playwright Play-режимы + standalone) ✓, contract (схемы) ✓, E2E ✓.
Нет: export smoke, platform tests. Golden sample: демо-проект внутри
`createProject` закрывает ~половину §13.2 (2 сцены, персонаж, walkable,
hotspots, инвентарь, комбинация, диалоги, локализация) — нет visual
logic, TS-механики, puzzle, cutscene, audio, game save, экспортов.
Acceptance-отчёты по фазам есть и близки к §13.3, но без стабильных
env/exit-code полей.

### §14 Documentation — PARTIAL

Есть: `README.md`, `docs/ARCHITECTURE.md` (устарел: датирован Phase 01,
нет новых пакетов), `docs/BUILD-WINDOWS.md`, отчёты фаз 01–06.
Отсутствуют: `docs/ROADMAP.md`, `DECISIONS.md` (ADR), `PROJECT-FORMAT.md`,
`RUNTIME-LIFECYCLE.md`, `SCRIPTING-API.md`, `SCRIPTING-SECURITY.md`,
`VISUAL-LOGIC.md`, `ASSET-PIPELINE.md`, `EXPORT-HTML5.md`,
`PLUGIN-SDK.md`, `DESIGN-SYSTEM.md`, `TESTING.md`,
`KNOWN-LIMITATIONS.md`, все `docs/design/*` из §19.16.

### §15 AI Coding Agent Protocol — IMPLEMENTED (процессно)

Фактически соблюдался: инспекции перед фазами, тесты с каждой фичей,
коммиты по фазам, отчёты, остановка на подтверждение. Этот документ —
первый формальный gap analysis по §15 п.5; рекомендуется делать его
перед каждой последующей фазой (что и предписывает преамбула §7).

### §16 Immediate Priorities — замещено последовательностью ниже

### §17 Definition of AM.ADVENTURE 1.0 — MISSING (как релиз)

Из 20 критериев §17 частично закрыты критерии 3–7 (комнаты, навигация,
взаимодействия, инвентарь, диалоги) и 13 (локализация диалогов) и 19
(миграции формата). Остальные (импорт аудио/шрифтов, visual logic,
скриптинг, квесты/катсцены, UI-дизайнер, отладка, валидатор, экспорт,
игра без редактора, game saves, воспроизводимая сборка) — отсутствуют.

### §18 Reference Links — IMPLEMENTED (не код)

### §19 Visual Design & Polish — PARTIAL

Соответствует: тёмная graphite-палитра и жёлтый акцент по делу, единая
outline-иконография (SVG-набор ui-components, без emoji), eyebrow-
uppercase только для категорий, empty-state подсказки в Explorer,
`prefers-reduced-motion` media query есть, нет горизонтального overflow
на desktop-размерах (E2E), скриншоты рабочих пространств в docs.

Не соответствует / отсутствует:

- Panels: resizable/dockable/collapsible/named layouts/персист —
  MISSING (фиксированная CSS-grid раскладка).
- Left workspace rail (§19.5) — MISSING (Explorer показывает дерево
  проекта, а не разделы Scene/Assets/Logic/Scripts…).
- Project Hub (§19.6): стартовый экран с New/Open/Recent есть, но нет
  шаблонов, миниатюр, Getting Started — PARTIAL.
- Scene Editor: zoom/pan/rulers — MISSING (только FIT-масштаб канваса);
  grid+snap — есть; overlay-toggles по типам — PARTIAL.
- Inspector: группировки по смыслу и поиск свойств — MISSING (плоские
  секции); scrubbing — MISSING.
- Dialogue graph: minimap, поиск узлов, align — MISSING; zoom-to-fit
  есть; ошибки связей локально не подсвечиваются.
- Компоненты §19.7: нет toast, command palette, breadcrumbs, tabs
  системы, color picker/sliders как системы; состояния focus-visible/
  loading есть фрагментарно.
- Иконография §19.8: логотип — текстовый бейдж, нет бренд-ассета с
  вариантами — PARTIAL.
- Motion §19.9: длительностей/политики нет (кроме reduced-motion).
- Onboarding (§19.11) — MISSING (sample project = демо в новом проекте).
- Accessibility §19.12: focus-rings — частично через браузерные;
  shortcuts screen/editor — нет; контраст по WCAG не аудировался.
- Preferences §19.13: окна настроек редактора нет — MISSING
  (density, UI scale, темы, language UI).
- Responsive §19.14: тесты только desktop ≥~1280; <900px и перестройка
  панелей — MISSING (долг P01).
- Дизайн-артефакты §19.16 и UI Kit страница — MISSING.

---

## Фазы §7: спецификация vs факт

### PHASE 01 — CORE FOUNDATION — PARTIAL (owner: ACCEPTED)

База §7 P01 на месте. Открытый release debt (подтверждено кодом):
реальная Windows-сборка **NOT TESTED** (бинарь не собирался — нет
Rust/Windows в песочнице; конфиг Tauri статически согласован);
иконка приложения — сгенерированная заглушка; CSP в `tauri.conf.json`
= `null` (review не сделан); тестов layout <900px нет; standalone
runtime launch UX — файловый диалог + демо-проект.

### PHASE 02 — Scene Editor & World — PARTIAL

- Scene management: create/delete/duplicate/rename ✓, resolution ✓,
  spawn ✓, transitions ✓. Нет: folders/tags, thumbnails, dependency
  references.
- Background & layers: PNG/JPEG/WebP import ✓, positioning/scaling ✓,
  multiple layers ✓, ordering ✓, visibility/lock ✓, замена ассета
  без потери трансформов ✓. **Parallax — BROKEN** (поле
  `parallaxFactor` в схеме и редакторе есть; рантайм его не читает).
  Grouping — MISSING.
- Objects: select/move/scale/rotate ✓, multi-select ✓, snap/grid ✓,
  lock/hide на уровне слоёв ✓, duplicate ✓, undo/redo ✓. Нет:
  guides/rulers, alignment/distribution, copy/paste (буфер), per-object
  lock/hide, развернутые shortcuts.
- Hotspots: rect/circle/polygon ✓, interaction anchor ✓, cursor hint ✓,
  priority ✓, enable/disable ✓, debug overlay ✓, object association ✓.
  **Vertex editing — MISSING** (полигон только целиком).
- Walkable: polygon/multiple/obstacles/entry-exit/debug view ✓.
  Vertex editing — MISSING. Navigation points как сущности — PARTIAL
  (entry point области).
- Inspector: реальные свойства/transform/layer/render order/asset ✓.

### PHASE 03 — Character/Animation/Navigation — PARTIAL

Character Manager ✓, spritesheet importer ✓, frame slicing ✓,
клипы ✓, preview воспроизведения ✓ (timeline-скраббинг — частично),
Idle/Walk/Talk/Interact/custom ✓, state machine ✓, anchors ✓,
placement/facing/speed ✓, pathfinding+obstacles ✓, interaction
points ✓, depth scaling ✓, nav debug ✓. Нет: collision bounds как
концепта, footstep events.

### PHASE 04 — Interaction System — IMPLEMENTED

Все пункты §7 P04: 11 глаголов, контекстный курсор, приоритеты,
approach point, pathfinding, facing, анимации, response-цепочки,
object states, failed-action реакции, события. Acceptance (E2E
дверь/окно/NPC/wrong-verb) проходит.

### PHASE 05 — Inventory & Combinations — PARTIAL

Всё есть, кроме **drop предмета в мир** (выбросить из инвентаря на
сцену): remove возможен только ответами действий/диалогов. Acceptance
(пазл + save/reload) проходит. Отдельно: `item.image` не используется
в UI (только icon).

### PHASE 06 — Dialogue & Localization foundation — PARTIAL

Граф, узлы, speaker/portrait/emotion ✓, text timing ✓, conditional/
hidden/once ✓, ключи локализации ✓, preview ✓, interpreter ✓,
второй язык (FR) ✓. Нет: реальной озвучки (voice — только имя,
звук не воспроизводится) и **missing-translation diagnostics**
(фолбэк показывает ключ молча). Acceptance по спеке требует
«voice placeholder/real» — placeholder есть.

### PHASE 07 — Visual Logic Engine — MISSING

### PHASE 08 — TypeScript Scripting — MISSING

### PHASE 09 — Puzzle & Quest — MISSING (субстрат: флаги/условия/события)

### PHASE 10 — Cutscene & Timeline — MISSING (субстрат: бабблы, анимации)

### PHASE 11 — Audio/UI/Save — MISSING

Аудио: воспроизведения нет вообще (имена звуков только логируются и
уходят в `onSound`). UI Editor: нет (фиксированные компоненты).
Game saves: нет слотов/метаданных/скриншотов; есть только сохранение
проекта редактором и персистентность инвентаря в `project.json`.

### PHASE 12 — Debugger/Profiler/Validator — PARTIAL

Есть: runtime-консоль, nav/hotspot оверлеи, валидация Zod при
load/save (битый файл не перезапишет валидный). Нет: FPS/frame-time,
runtime-инспекторов состояния, event history как панели, breakpoint'ов,
панели валидатора с Error/Warning/Info и ссылками на ресурс, профайлера.

### PHASE 13 — Build & Export — MISSING

Нет экспортёров, профилей сборки, manifest (§8.1), asset pipeline с
хешами, build reports, smoke-тестов экспорта. `pnpm build` собирает
dist редактора и рантайма для веба — это не игровой экспортёр
(нет упаковки игры, манифеста, исключения редактора). Windows:
конфиг Tauri есть, бинарь **NOT TESTED**; `apps/player` отсутствует.

### PHASE 14 — Plugin SDK — MISSING

### PHASE 15 — Workspace/Collaboration — PARTIAL

Есть: recents (localStorage), git-friendly один JSON, undo/redo.
Нет: workspace layouts, command palette, shortcut editor, шаблонов,
sample games как отдельных проектов, CSV/PO экспорта локализации,
relink ассетов, backup, crash recovery, merge-диагностики.

### PHASE 16 — Release 1.0 — MISSING

Нет инсталлятора/подписи, онбординга, бенчмарков, матрицы ОС, релиз-
чеклиста. Условие «создать→отладить→экспортировать→запустить без
редактора» не выполнено из-за отсутствия экспорта.

---

## BROKEN

1. **Parallax не работает.** `parallaxFactor` редактируется в редакторе
   и хранится в схеме (`scene-system/schema.ts`), но `PhaserRuntime`
   его не читает — камера фона статична. Фича молча неактивна.
2. Дизайн-регрессия фазы 06: новый CSS диалог-редактора использует
   raw-hex вне токенов §9.2 (функционально не ломает, но нарушает
   дизайн-систему).

Других сломанных функций не выявлено: все существующие тесты зелёны.
Windows Tauri-бинарь — **NOT TESTED** (нельзя в этой среде), что по
§13.3 не равно PASSED.

## Технический долг (быстрые исправления)

- CSP `null` в `tauri.conf.json` → явная политика (P01 debt).
- Placeholder-иконка приложения → бренд-ассет (§19.8).
- E2E на <900px + адаптация (P01 debt, §19.14).
- Hex-литералы в CSS фазы 06 → токены.
- `docs/ARCHITECTURE.md` устарел (Phase 01) → обновить или пометить.
- Автоматические dependency rules (eslint import boundaries) — §4.3.
- ADR-индекс `docs/DECISIONS.md` — нужен до `apps/player` и до смены
  формата проекта.

---

## Предлагаемая последовательность реализации

Порядок учитывает зависимости (§16 + требования §5–§8). Каждый шаг —
отдельная фаза с gap analysis перед стартом и acceptance-проверкой.

0. **Закрытие P01-долга и фикс parallax.** CSP, иконка, тесты <900px,
   реализация параллакса в рантайме (смещение фона от позиции игрока —
   модель выбрать в ADR шага 1), hex→токены в CSS фазы 06, dependency
   rules в ESLint, обновить ARCHITECTURE.md. Критерий: Windows-сборка реально собрана и запущена
   (Windows-машина/CI) — снять NOT TESTED хотя бы для editor shell.

1. **ADR по формату проекта и ассетам.** Решение: эволюция single-file
   `project.json` vs папка проекта; модель `asset-system` (стабильные
   ID, hash, производные, метаданные). От этого зависят аудио, экспорт
   и сейвы — поэтому первым. Зафиксировать в `docs/DECISIONS.md` +
   `docs/PROJECT-FORMAT.md`.

2. **Asset System + Asset Browser (§10, часть P11/P13).** Импорт с
   хешами/ID, браузер с поиском/тегами/превью/usage, relink missing.
   Критерий: ассеты ссылаются по ID, битые ссылки видны в браузере.

3. **Audio System (P11-audio).** WebAudio движок воспроизведения,
   шины music/SFX/voice/ambience, loop/fade/volume/mute; подключение
   существующих именованных звуков и voice-полей диалогов (реальная
   озвучка, VO per locale — §11).

4. **Visual Logic Engine (P07, §6).** Пакет `event-system` + графовый
   интерпретатор: типизированные узлы (Events/Conditions/Actions/
   Flow/Data из §6.1), переменные, подграфы, валидация графа,
   исполнение с trace. Паттерны — переиспользовать `stepDialogue`.
   Критерий §7 P07: пазл целиком в Visual Logic в standalone runtime.

5. **TypeScript Scripting (P08, §5).** Сначала контракт: `scripting-api`
   (домены §5.3, lifecycle §5.5, interop-контракт §5.6 — зависит от
   шага 4). Затем Monaco + Script Browser, компилятор (TS API/esbuild,
   без eval), module registry в рантайме, source maps, диагностика в
   редакторе. Критерий §7 P08: механика в TS ← вызов из графа ← событие
   обратно в граф; ошибка компиляции видна в редакторе.

6. **Project Validator + Diagnostics (P12, подтянуть раньше).** Панель
   Error/Warning/Info со ссылками на ресурс/свойство: битые ссылки,
   дубли ID, missing translations (§11), невалидные графы/скрипты.
   Нужен шагам 9–10 и экспорту.

7. **Puzzle & Quest (P09).** Поверх VL/событий/скриптов: стадии,
   objective-деревья, скрытые цели, награды, save-интеграция.
   Критерий §7 P09: мультикомнатный квест с опциональными ветками и
   восстановлением после reload.

8. **Cutscene & Timeline Studio (P10).** Треки/ключевые кадры/маркеры,
   параллельность, skip/cancel, preview. Требует шаги 3 (аудио) и
   камеру/анимации (есть). Критерий §7 P10.

9. **UI Editor и темы рантайма (P11-UI, §9.7).** Редактор игровых
   интерфейсов (меню, инвентарь, диалоги — anchors/themes/локализация),
   чтобы `InventoryBar`/`DialoguePlayer` стали проектными, а не общими.

10. **Game Save System (P11-save, §8.3).** Слоты, manual/auto/quick,
    метаданные+скриншот, миграции сейвов, регистрация script-state
    (зависит от шага 5), backup/quarantine.

11. **Export Pipeline (P13, §8).** Сначала HTML5-экспортёр + manifest
    - smoke-тест в чистом браузере; затем ADR на `apps/player` и
      Windows standalone (реальная сборка на Windows, инсталлятор —
      только после проверки). Валидатор (шаг 6) — обязательный этап
      пайплайна §13.3.

12. **Debugger/Profiler полный (P12-остаток).** FPS/frame-time,
    инспекторы состояния, event history, graph trace, script
    breakpoints (зависит от source maps шага 5), профайлер.

13. **Workspace & Design hardening (P15 + §19).** Resizable/dockable
    панели с персистом, preferences (density/UI scale/темы), command
    palette, shortcuts screen, zoom/rulers сцены, minimap графов,
    UI Kit страница, `docs/design/*`, visual QA. Мелочи §19 можно
    вплетать в шаги 2–12 точечно (токены — с шага 0).

14. **Plugin SDK (P14).** Только после стабилизации scripting API:
    манифест, права, extension points, custom graph nodes/inspector.

15. **Golden sample + Release 1.0 (P16).** Демо-проект пошагово растёт
    до `examples/the-lost-mechanism` (§13.2) по мере шагов 2–11;
    релиз — после прохождения экспортированной sample-игры.

Попутно на каждом шаге: документация из §14 по мере появления систем
(`VISUAL-LOGIC.md` на шаге 4, `SCRIPTING-API.md` на шаге 5,
`EXPORT-*.md` на шаге 11, `KNOWN-LIMITATIONS.md` — вести с шага 0).
