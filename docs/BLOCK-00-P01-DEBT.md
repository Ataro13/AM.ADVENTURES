# Block 00 — P01 debt + parallax fix

Дата: 2026-12-28 · Базис: `c228fb8` (gap analysis) · Схема: `docs/ROADMAP.md`

## Что сделано

1. **Parallax (BROKEN → IMPLEMENTED).** Модель (ADR-003 в Block 1):
   сцена фиксирована, фон с `parallaxFactor > 0` дрейфует против позиции
   игрока относительно центра сцены. Чистая функция
   `parallaxOffset(factor, focus, w, h)` в `packages/renderer/src/types.ts`
   (макс. 32px × factor, кламп нормализованной позиции, без `-0`),
   экспорт из пакета; `PhaserRuntime` собирает parallax-записи при отрисовке
   сцены и сглаживает смещение каждый кадр (`PARALLAX_SMOOTHING = 0.12`).
   Заодно исправлен слайдер инспектора: был диапазон −1..1 при схеме
   0..2 — теперь 0..2, подсказка описывает реальное поведение.
   Тесты: 3 новых юнит-кейса в `renderer.test.ts`.
2. **CSP.** `tauri.conf.json`: `csp: null` → явная политика
   (self; data:/blob: для img/media; ipc + dev-WS для локальной разработки;
   object-src none; frame-ancestors none). Обновлено устаревшее описание
   бандла.
3. **Иконка.** Фирменный ассет вместо заглушки: жёлтый скруглённый квадрат,
   чёрная «A» (master 1024 в `icons/icon-master-1024.png`), размеры
   32/128/256/512 + многоразмерный `.ico`.
4. **CSS-токены.** Секция «dialogue editor» в `apps/editor/src/styles.css`
   переведена с raw-hex на `var(--…)` (0 hex осталось в секции); добавлен
   токен `--violet` для узлов графов. В `ui-components` off-token жёлтые
   (`#f5c518`, `#f0c600`) → `var(--am-yellow, #ffd400)`.
5. **<900px.** Медиа-запрос переписан: workbench — одна колонка (flex column,
   вертикальная прокрутка, панели ≤40vh, viewport ≥340px) вместо сжатия
   трёх колонок. Новый E2E-тест `block 00: narrow viewport…` (800×600:
   нет h-overflow, колонка, канвас видим, инспектор в DOM, 0 page errors) +
   скриншот `docs/screenshots/block00-narrow-800x600.png`.
6. **ESLint dependency boundaries.** `no-restricted-imports` по пакетам
   (core — ни от кого; leaf-системы; renderer без React/Zustand/Tauri/
   project-system; ui-components — только React; приложения не импортируют
   друг друга). Проверено пробными импортами (отклонены), пробы удалены.
7. **Документы.** `ARCHITECTURE.md` переписан под факт (9 пакетов, граф
   зависимостей с правилами, параллакс, CSP, <900px); созданы
   `ROADMAP.md` и `KNOWN-LIMITATIONS.md`.

## Проверка (фактически выполнено)

- `vitest run`: **140/140** (было 137; +3 parallax).
- `pnpm -r run typecheck`: PASS.
- `eslint .`: PASS (включая boundary-пробы выше).
- `pnpm run build`: PASS.
- Playwright: новый тест `block 00` PASS (2.7s); скриншот проверен визуально.
- Prettier: применён к изменённым файлам.

## Не закрыто в этом блоке (честно)

- **Windows-сборка NOT TESTED** — критерий Block 0 из gap analysis требует
  Windows-машины/CI; в sandbox нет Rust/Windows. CSP и иконки проверены
  только статически. Пункт остаётся в `KNOWN-LIMITATIONS.md`.
- Параллакс в рантайме покрыт юнит-тестами чистой функции и сборкой;
  визуальный E2E на движение игрока не добавлен (канвас-пиксели хрупки) —
  при необходимости делается отдельным probe-тестом.
