# AM.ADVENTURE — Known Limitations

Ведётся с Block 0 (+ gap analysis). Снимайте пункт только с тестом,
доказывающим исправление.

## Release / platform

- **Windows Tauri binary NOT TESTED.** Конфиг (`tauri.conf.json`, CSP,
  иконки) согласован статически; бинарь не собирался — в sandbox нет
  Rust/Windows. По §13.3 это не PASSED. Нужны Windows-машина или CI.
- Tauri CSP: политика задана и разрешает dev-HMR (`ws://localhost:5173`);
  перед релизом перепроверить на реальной Tauri-сборке.
- `apps/player` отсутствует (ADR — Block 1/11); standalone-игра сегодня =
  `apps/runtime` в браузере или web-build.

## Формат проекта и ассеты

- Один `project.json` (формат v4 с Block 2): встроенные data-URL ассеты +
  реестр `assets[]` (ID/hash/метаданные, backfill при миграции v3→v4).
  Слоты пока несут payload'ы сами — ссылки по `assetId` мигрируют поэтапно
  ( usage считается по равенству data-URL), производных (derivatives) нет.
  Папка проекта — на экспортёре (ADR-001, Block 11).

## Runtime / gameplay

- Аудио (Block 3): воспроизводятся только кью с payload'ом
  (`dataUrl`); кью без payload молчат, но событие всё равно уходит в
  `onSound`/консоль. Fade-out объявлен в схеме, в движке пока не
  реализован (fade-in работает); VO диалогов = кью по имени voice-поля,
  отдельных per-locale записей пока нет (Block 6/диагностика).
- Один sprite sheet на персонажа; направление = flip спрайта.
- Один выбранный предмет инвентаря; drag&drop мышью (HTML5 DnD), без touch.
- Нет drop предмета в мир из инвентаря (remove только ответами/диалогами).
- Нет on-screen verb bar; глаголы — контекстный курсор + правый клик.
- `item.image` не используется в runtime UI (только `icon`).
- Полигоны hotspots/walkable: нет vertex editing (фигура целиком).
- Standalone runtime не записывает инвентарь/флаги обратно в файл —
  персистентность игрового состояния = редакторский `project.json`.
- Параллакс зависит от наличия игрока в сцене; без персонажа фон статичен
  (Block 0, осознанно: якорь — игрок, не курсор).

## Project Validator

- Запуск только вручную из Explorer; при сохранении/экспорте не
  выполняется (Block 11). Issues по ассетам/cue не имеют навигации
  «Go to» (только текст). Скриптовых проверок нет до Block 5.

## Quests

- Уведомления квестов видны только в консоли рантайма: нет HUD-
  треккера и журнала квестов (Block 9). Состояние квестов не
  сохраняется в сейвы (Block 10). В редакторе нет reordering
  стадий/objective'ов перетаскиванием.

## Visual Logic / скриптинг

- Редактор VL — списки узлов/рёбер без канваса (Block 4); and/or-условия
  в редакторе только читаются. Debug-подсветка исполнения — Block 12.
  Переменные VL не сохраняются в сейвы (нет save-system, Block 10).

## Editor UX / design

- Панели не resizable/dockable; layout не персистится (Block 13).
- Нет zoom/pan/rulers сцены (только FIT), нет minimap в графе диалогов.
- Нет окна Preferences (density/UI scale/темы) — Block 13.
- Адаптация <900px: одна колонка со стеком панелей (Block 0); полноценный
  responsive-дизайн — Block 13. Tauri minWidth окна = 1024.

## Локализация

- Фолбэк locale→default→key молча показывает ключ при отсутствии перевода
  (missing-translation diagnostics — Block 6); нет plurals, CSV/PO, VO.
