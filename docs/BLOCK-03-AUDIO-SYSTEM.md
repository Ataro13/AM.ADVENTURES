# Block 03 — Audio System

Дата: 2026-12-28 · Базис: Block 2 (`ed7b2ca`)

## Что сделано

1. **Пакет `packages/audio-system`** (leaf): `AudioCueSchema`
   (id/name/bus/dataUrl/assetId/loop/volume/fadeInMs/fadeOutMs),
   `AudioSettingsSchema` (master, muted, busVolumes music/sfx/voice/
   ambience), `AUDIO_BUSES`; хелперы `createAudioCue`,
   `createAudioSettings`, `resolveAudioCue` (id → имя), `effectiveVolume`
   (master × bus × cue), `clamp01`.
2. **`AudioEngine`** (браузерный, HTMLAudio): сидинг кью/настроек,
   `play` по id/имени (one-shot перезапуск, loop — единственный голос,
   fade-in по таймеру, промисс-reject autoplay глушится), `stop`,
   `stopBus`, `stopAll`, живое обновление громкости при смене настроек.
   Фабрика элементов инжектится — 7 юнит-тестов на fake-элементах.
3. **Проект (формат v4 аддитивно, без бампа версии — прецедент Phase 05)**:
   `audioCues[]` (≤256, уникальные id) + `audioSettings`; демо дополнено
   кью `creak`/`thud` с реальными WAV data-URL (дверь демо теперь звучит).
4. **Renderer**: `AudioRuntimeData` в mount (7-й аргумент) +
   `seedAudio`; все точки звука (sound-ответы, pickup/combine/use,
   dialogue play-sound и voice) централизованы в `emitSound` →
   `AudioEngine.play` + legacy `onSound`; публичные `playSound`,
   `setAudioSettings`, `stopAllAudio`; `stop()` глушит всё. Editor
   Viewport и standalone runtime прокидывают кью/настройки из проекта.
5. **Editor**: секция Audio в Explorer — список кью (имя — инпут с
   переименованием при blur, bus-select, loop-чекбокс, удаление),
   «+ Cue» (пустой кью), Import файла (≤15 МБ; кью + регистрация в
   asset registry). Стор: `addAudioCue`, `importAudioCue`,
   `updateAudioCue`, `deleteAudioCue`, `setAudioSettings` (partial busVolumes).

## Проверка (фактически выполнено)

- Vitest: **161/161** (11 файлов; +7 audio-system, +1 store-audio).
- Typecheck всех пакетов PASS (после фикса типа `setAudioSettings`);
  ESLint PASS; build PASS.
- Playwright `block 03`: PASS (25s) — демо-кью в Explorer, импорт
  `bell.wav` + смена шины на ambience, Play → клик по двери →
  `Sound: "creak"` в консоли при живом движке, 0 page errors,
  персистентность после reload; скриншот `block03-audio-cues.png`
  проверен визуально (строки после CSS-фикса переноса).

## PARTIAL / не сделано (честно)

- `fadeOutMs` есть в схеме, но движок его не реализует (stop =
  мгновенная пауза + сброс). Зафиксировано в KNOWN-LIMITATIONS.
- Нет редактора микса (слайдеры шин/master в UI): настройки доступны
  через стор/API, в UI пока только per-cue поля.
- Per-locale VO: voice-имя резолвится в один кью; выбор записи по локали —
  будущая работа (диагностика пропусков — Block 6).
- Воспроизведение проверено E2E только по observable-поведению
  (консоль/ошибки): слышимость в headless не верифицируется.
