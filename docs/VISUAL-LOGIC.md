# AM.ADVENTURE — Visual Logic (Block 4)

Пакет: `packages/event-system`. Граф — типизированный event-граф
(спецификация §6): узлы `event` (входы по имени события), `branch`
(условие → порты `true`/`false`), `action`, `delay`, `subgraph`
(инлайн другого графа, глубина ≤8). Рёбра несут `sourcePort`
(`out` по умолчанию). Переменные объявляются per-graph
(`boolean|number|string` + default), но стор переменных общий на проект
(id уникальны по проекту — проверка в `project-system`).

## Условия

`always` · `variable` (eq/ne/gt/lt/gte/lte/truthy) · `has-item` ·
`flag` · композиты `and`/`or` (рекурсивно, до 16 детей на уровень).
Оцениваются чистым интерпретатором против host-контекста
(`flags`, `itemCounts`) и стора переменных.

## Действия

`set-variable` · `emit-event` · `say` · `play-sound` · `log` ·
`start-dialogue` · `give-item` · `remove-item` · `goto-scene` ·
`set-state`. Интерпретатор (`runVisualGraph`) возвращает упорядоченные
эффекты + trace и мутирует стор переменных; рантайм применяет эффекты
по порядку (delay реально ждёт; goto-scene останавливает цепочку).
Гард от зацикливания: `maxSteps` (256) в интерпретаторе и глубина
цепочек событий (8) в рантайме.

## События рантайма

- Из действий/диалогов: response `event`, dialogue `trigger-event`.
- `item-picked-up` (payload = itemId) при подборе/комбинации.
- `scene-entered` (payload = sceneId) при mount и каждой смене сцены.

## Редактор

Секция Visual Logic в Explorer + диалог редактора графа: узлы/рёбра
списком с полями по типам, переменные, живая валидация
(`validateVisualGraph`: битые ссылки, порты branch, недостижимые узлы,
отсутствующие subgraph), preview-run чистого интерпретатора с
trace/effects. Свободный канвас-граф (xyflow) — запланированное
развитие, модель документа та же, что у диалогов.

## Демо

Граф «Door latch (Visual Logic)»: `door-opened` → set `door_opened=true`
→ say «A latch clicks in the door frame.» — работает в Play редактора
и в standalone runtime (`apps/runtime`).
