# Block 04 — Visual Logic Engine (ядро)

Дата: 2026-12-28 · Базис: Block 3 (`6cb74d3`)

## Что сделано

1. **Пакет `packages/event-system`** (leaf): схемы графов
   (`VisualGraph`, узлы event/branch/action/delay/subgraph, рёбра с
   портами out/true/false, переменные boolean/number/string),
   условия (always/variable/has-item/flag/and/or), 10 типов действий;
   чистый интерпретатор `runVisualGraph`/`runAllVisualGraphs` с
   trace, мутацией стора переменных, depth-guarded subgraph-инлайном и
   `maxSteps`-гардом; `validateVisualGraph` (ссылки на переменные/
   предметы/диалоги/сцены/subgraph'и, порты branch, достижимость).
   8 юнит-тестов.
2. **Проект**: аддитивное поле `visualGraphs[]` (формат v4 не бампится);
   валидация уникальности graph id и project-global variable id,
   subgraph-ссылки. Демо-граф «Door latch»: event `door-opened` →
   set `door_opened` → say.
3. **Renderer**: `VisualRuntimeData` в mount (8-й аргумент), seed +
   общий стор переменных; `emitGameEvent` централизует legacy-колбэк и
   VL (глубина цепочек ≤8); runner применяет эффекты по порядку
   (say — через существующий баббл игрока, delay — реальная пауза,
   goto-scene/set-state/give/remove/start-dialogue/play-sound).
   События: response/dialogue event, `item-picked-up`, `scene-entered`.
4. **Editor**: секция Visual Logic (New/duplicate/delete/open), диалог
   редактора графа (узлы с полями по типам включая branch-условия,
   рёбра source/port/target, переменные, живая валидация, preview-run
   с trace/effects/variables). Стор CRUD + каскадная чистка subgraph-
   ссылок; `visualEditorId` с прунингом как у диалогов.

## Проверка (фактически выполнено)

- Vitest: **170/170** (12 файлов; +8 event-system, +1 store-VL).
- Typecheck всех пакетов PASS; ESLint PASS; build PASS.
- Playwright `block 04`: PASS — редактор демо-графа (Say text, No issues,
  preview с set-variable), Play → открытие двери → в консоли
  `VL [Door latch] event/action…` и `VL say: "A latch clicks…"`,
  скриншоты editor/runtime проверены визуально, 0 page errors.

## PARTIAL / не сделано (честно)

- Редактор графа — структурированный (списки узлов/рёбер), без
  свободного канваса xyflow и drag&drop; модель документа готова к канвасу.
- Branch-условия and/or редактируются только для чтения (top-level
  kinds: always/variable/has-item/flag); композиты создаются через JSON.
- Нет execution-debugger подсветки узлов (Block 12) и нет сохранения
  VL-переменных в game saves (Block 10).
- Критерий Block 4 из roadmap («пазл целиком в VL в standalone») закрыт
  на уровне движка+рантайма (демо-цепочка двери); отдельный puzzle-квест
  демонстратор появится в Block 7 поверх тех же механизмов.
