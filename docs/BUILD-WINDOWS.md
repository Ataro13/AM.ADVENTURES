# Сборка AM.ADVENTURE Editor под Windows (Tauri 2)

## Что понадобится (один раз)

1. **Windows 10/11 (64-bit)**.
2. **Node.js ≥ 20 LTS** — https://nodejs.org (или через winget:
   `winget install OpenJS.NodeJS.LTS`).
3. **pnpm** — ставится через corepack из комплекта Node:
   ```powershell
   corepack enable
   corepack prepare pnpm@9.15.4 --activate
   ```
   (версия зафиксирована в `package.json` → `packageManager`).
4. **Rust** через rustup, тулчейн MSVC:
   ```powershell
   winget install Rustlang.Rustup
   rustup default stable-x86_64-pc-windows-msvc
   ```
5. **Visual Studio Build Tools 2022** с компонентом
   «Desktop development with C++» (MSVC v143 + Windows 10/11 SDK):
   ```powershell
   winget install Microsoft.VisualStudio.2022.BuildTools
   ```
   В инсталляторе отметить workload **Desktop development with C++**.
6. **WebView2 Runtime** (Evergreen) — на Windows 11 уже есть; на Windows 10:
   https://developer.microsoft.com/microsoft-edge/webview2/
   (инсталлятор приложения также умеет его докачивать — `downloadBootstrapper`
   прописан в `tauri.conf.json`).

Проверка готовности (новый PowerShell после установки):

```powershell
node --version   # >= 20
pnpm --version   # 9.15.4
cargo --version
rustc --version
```

## Сборка и запуск

```powershell
git clone <URL-репозитория> AM.ADVENTURES
cd AM.ADVENTURES

# Зависимости (один раз, ставится всё из lock-файла)
pnpm install

# Desktop-редактор в окне (dev-режим, Vite на :5173 поднимается сам):
pnpm tauri:dev

# Релизная версия:
pnpm tauri:build
```

Что произойдёт при `tauri:build`: pnpm соберёт фронтенд
(`apps/editor/dist`), Cargo соберёт Rust-оболочку, Tauri упакует приложение.
Готовые файлы появятся в:

```
apps/editor/src-tauri/target/release/bundle/nsis/   # *-setup.exe (инсталлятор)
apps/editor/src-tauri/target/release/bundle/msi/    # .msi (если выбран)
apps/editor/src-tauri/target/release/am-adventure-editor.exe  # голый бинарник
```

## Проверка после сборки

1. Запустите `AM.ADVENTURE` → окно с Project Manager.
2. **New Project…** → создайте проект → **+ Scene** → перетащите сущность.
3. **Play** → Phaser canvas рисует сцену; **Pause/Stop** работают.
4. **Save** → нативный диалог сохранения → выберите папку → `project.json`
   записан туда оборотами Rust-команды (не скачивание в Downloads).
5. Закройте приложение, снова откройте → проект восстановлен из автосейва.
   **Open Project…** → выберите сохранённый `project.json` → открывается.

## Частые проблемы

| Симптом                                     | Причина / лечение                                                                                                           |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `cargo :The term 'cargo' is not recognized` | Переоткрыть PowerShell после установки Rust; проверить `%USERPROFILE%\.cargo\bin` в PATH                                    |
| `pnpm :The term 'pnpm' is not recognized`   | `corepack enable` в PowerShell от администратора или переустановить Node LTS                                                |
| Ошибка линкера `link.exe` / `RustLinker`    | Не установлен компонент C++ в VS Build Tools; доустановите workload «Desktop development with C++» и перезапустите терминал |
| Белое окно при `tauri:dev`                  | Vite не поднялся: проверьте, что порт 5173 свободен; фронт должен открыться на http://localhost:5173 вручную                |
| `WebView2` ошибка при запуске               | Установить Evergreen WebView2 Runtime (см. выше)                                                                            |
| Антивирус ругается на unsigned .exe         | Нормально для dev-сборки без подписи; релизная подпись — отдельный шаг перед публикацией                                    |

## Заметки

- Иконки в `apps/editor/src-tauri/icons/` — служебный placeholder
  (янтарный квадрат, сгенерирован скриптом). Перед публичным релизом
  заменить брендовыми PNG/ICO/ICNS (Tauri примет PNG 32/128/256 + ICO).
- Tauri-команды файловой системы две: `save_project_file(path, contents)`,
  `read_project_file(path)` (`apps/editor/src-tauri/src/lib.rs`); диалоги —
  официальный `tauri-plugin-dialog` (capability `dialog:default`).
- Версии всех JS-зависимостей зафиксированы в `pnpm-lock.yaml` — сборка
  воспроизводима (`pnpm install --frozen-lockfile` в CI/на чистой машине).
