# Block 06 — Project Validator + Diagnostics

Дата: 2026-12-28 · Базис: Block 4 (`06ff8be`) · Порядок: Block 5
(TypeScript Scripting) отложен — валидатор подтянут раньше по
зависимостям экспорта, как отмечено в `docs/ROADMAP.md`.

## Что сделано

1. **`packages/project-system/src/validate.ts`** — семантический
   валидатор проекта поверх уже распарсенного `Project`
   (`validateProjectDetailed`): ошибки/предупреждения/info с кодами и
   навигационными ссылками (sceneId/hotspotId/dialogueId/graphId/
   nodeId/assetId/cueId). Проверки:
   - **Диалоги/локализация**: missing-translation по локалям (пустая
     строка = отсутствующая), `missing-default-text` (error),
     `empty-dialogue`.
   - **Сцены**: достижимость от активной через fixed-point обход
     (response goto-scene, dialogue change-scene, включённые VL
     goto-scene), hotspot без действий (info), сцена без изображения
     фона (info).
   - **Аудио**: `missing-audio-cue` для использованных имён без cue
     (hotspot responses, dialogue voice/play-sound, item sounds, VL
     play-sound), `silent-audio-cue` для cue без payload.
   - **Ассеты**: `missing-asset-payload`, `duplicate-asset-payload`
     по hash.
   - **Visual Logic**: переиспользует `validateVisualGraph` (Block 4)
     с резолвом id графов/переменных/предметов/диалогов/сцен.
   - **Гигиена**: дубли отображаемых имён (сцены/диалоги/графы/cue),
     персонажи без спрайтшита (info).
     `summarizeValidation` — сводка по severity. 7 юнит-тестов.
2. **Editor**: диалог `ValidatorDialog` (список с severity-пилюлями,
   кодами и кнопкой «Go to» → сцена/хотспот/диалог/VL-граф), сводка
   «N errors · M warnings» в шапке Explorer под именем проекта.

## Проверка (фактически выполнено)

- Vitest: **177/177** (13 файлов; +7 validate.test.ts).
- Typecheck всех пакетов PASS; ESLint PASS; build PASS.
- Playwright `block 06`: PASS — чистая сводка демо-проекта, намеренно
  сломанный VL-граф даёт error `missing-dialogue`, диалог показывает
  «1 error · 7 warnings · 3 info», Go to открывает редактор графа;
  скриншот `docs/screenshots/block06-validator.png` проверен визуально,
  0 page errors.

## PARTIAL / не сделано (честно)

- Валидатор запускается вручную из Explorer (кнопка Validator) и
  пересчитывает сводку при рендере; валидация при сохранении/экспорте
  и авто-открытие панели при ошибках — в Block 11 (export pipeline).
- Скриптовые проверки (Block 5) появятся, когда будет scripting-api.
- Навигация для asset/cue-issues пока без перехода (только текст) —
  нужны отдельные браузеры ассетов/авдио с подсветкой.
