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

- Один `project.json` со встроенными data-URL ассетами; лимиты размеров
  на уровне схем (картинки ≤12 МБ data URL). Папки проекта, asset ID/hash
  и `engineCompatibility` — ADR Block 1, реализация Block 2.
- Смена ассета = замена data-URL; производных (derivatives) и
  duplicate detection пока нет.

## Runtime / gameplay

- Звук: имена событий логируются и уходят в `onSound`, воспроизведения
  нет (audio-system — Block 3). Voice в диалогах — только имя звука.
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

## Editor UX / design

- Панели не resizable/dockable; layout не персистится (Block 13).
- Нет zoom/pan/rulers сцены (только FIT), нет minimap в графе диалогов.
- Нет окна Preferences (density/UI scale/темы) — Block 13.
- Адаптация <900px: одна колонка со стеком панелей (Block 0); полноценный
  responsive-дизайн — Block 13. Tauri minWidth окна = 1024.

## Локализация

- Фолбэк locale→default→key молча показывает ключ при отсутствии перевода
  (missing-translation diagnostics — Block 6); нет plurals, CSV/PO, VO.
