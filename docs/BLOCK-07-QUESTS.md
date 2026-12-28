# Block 07 — Puzzle & Quest (квесты поверх событий/VL)

Дата: 2026-12-28 · Базис: Block 6 (`4660cfc`)

## Что сделано

1. **Пакет `packages/quest-system`** (leaf): схемы квестов —
   стадии, objective'ы семи видов (`event`, `visit-scene`,
   `gain-item`, `variable` с оператором, `flag`, `dialogue-started`,
   `dialogue-ended`), скрытые/опциональные objective'ы, награды
   7 типов (give/remove item, set-variable VL, say, play-sound,
   emit-event, log) на objective и на квест; чистый движок
   `seedQuestRuntime`/`handleQuestEvent` с уведомлениями
   (quest/stage/objective completed), `getQuestProgress`;
   `validateQuest` (дубли id, пустые стадии, missing scene/item/
   dialogue/variable). 11 юнит-тестов.
2. **Проект**: аддитивное `quests[]` (v4 не бампится, max 64) +
   проверка дублей quest id; демо-квест «The Stuck Door»:
   visit-scene → event `door-opened` с наградами say+creak.
   Валидатор проекта (Block 6) подмешивает quest-issues с навигацией.
3. **Renderer**: `QuestRuntimeData` — 9-й аргумент mount; трекер
   сидируется при mount, `emitGameEvent` сначала гоняет квесты
   (рекурсия emit-event ограничена глубиной 8), затем VL. Награды
   применяются теми же хелперами, что VL-эффекты; уведомления — в
   консоль рантайма `[quest] …`. Добавлены события
   `dialogue-started`/`dialogue-ended` (payload = dialogueId).
   `questSnapshot()` для хостов.
4. **Editor**: секция Quests в Explorer (New/duplicate/delete),
   `QuestEditor` — стадии/objective'ы списками с полями по видам
   (селекты сцен/предметов/диалогов/переменных), hidden/optional,
   награды, живая валидация. Стор CRUD + `questEditorId` с прунингом.

## Проверка (фактически выполнено)

- Vitest: **191/191** (14 файлов; +11 quest-system, +1 project
  validate, +2 store).
- Typecheck всех пакетов PASS; ESLint PASS; build PASS.
- Playwright `block 07`: PASS — редактор демо-квеста (No issues),
  Play → `[quest] Quest started` + objective visit-scene на mount,
  клик двери → `Quest say: "The latch gives way…"`,
  `[quest] Quest completed: "The Stuck Door"`; скриншоты
  editor/runtime проверены визуально, 0 page errors.

## PARTIAL / не сделано (честно)

- Нет внутриигрового quest-треккера/HUD и журнала квестов:
  уведомления пока только в консоли рантайма (UI-слой — Block 9).
- Состояние квестов не сохраняется (game saves — Block 10);
  `hidden` objective'ы помечаются в уведомлении, UI-скрытие — за хостом.
- Редактор без drag&drop/reorder стадий и objective'ов (списки);
  пазл-механики как отдельные сущности поверх VL появятся с Block 5.
