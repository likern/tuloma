# Тулома

Авторский интерактивный журнал о математике геопространственных вычислений
и монорепозиторий исследовательских модулей.

| Каталог | Ответственность |
| --- | --- |
| `apps/journal/` | Рукописи Typst, HTML/PDF-шаблон журнала, лаборатория и ресурсы |
| `tools/journal/` | Сборка журнала и генераторы иллюстраций/айдентики |
| `crates/tuloma-los/` | Независимый Rust-контракт LOS 1.5D; точки ручной реализации алгоритмов |
| `crates/tuloma-predicates/` | Реализованный `orient2d`: точный знак для конечных binary64 и целых i32 |
| `packages/tuloma/` | PyO3/NumPy bindings и Python API `from tuloma import los` |
| `packages/tuloma-reference/` | Эталоны Python для видимости, ориентации и коник, а также их тесты |
| `tools/browser/` | Сборка того же PyO3-модуля для Pyodide/WASM |
| `tools/orientation/` | Сборка предикатов native/WASM, тестовые векторы и независимая проверка |
| `tests/browser/` | Общая smoke-проверка импорта и памяти в native Python/Pyodide |
| `docs/los-api.md` | Низкоуровневый контракт, формы результатов и границы поддержки |
| `docs/orientation-api.md` | Контракт предикатов, арифметический профиль, источники и воспроизводимость |
| `dist/` | Генерируемый результат сборки; не хранится в Git |

## Статус LOS-модуля

Это **каркас**, а не готовый LOS-движок. Работают конструкторы из массивов,
проверки хранилища, владение NumPy-буферами, интерфейсы и упаковка.
**Все геометрические методы**, включая интерполяцию и равномерный конструктор,
возвращают `NotImplementedError`. Реализация алгоритмов намеренно оставлена автору
в `crates/tuloma-los/src/queries.rs`. Никакой подмены этих методов Python-референсом нет.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install 'maturin==1.16.0' 'numpy==2.3.5' 'pytest==9.2.0'
maturin develop --release --locked --manifest-path packages/tuloma/Cargo.toml
python -m pytest packages/tuloma/tests
cargo test -p tuloma-los --locked
```

```python
import numpy as np
from tuloma import los

x = np.array([0., 1., 3.], dtype=np.float64)
z = np.array([1., -2., 4.], dtype=np.float64)
scene = los.Scene1D(x, z)
assert scene.x is x and scene.z is z
scene.validate()
scene.height(0.5)  # NotImplementedError until implemented in Rust
```

`Scene1D` удерживает исходные объекты NumPy и не сортирует/уплотняет/копирует их.
Профиль локальный, плоский, кусочно-линейный; координаты в метрах. Поддерживаются
точные `numpy.ndarray`, native-endian aligned contiguous `float64`, rank 1.
Внешние изменения между вызовами повторно проверяются; конкурентные изменения
и `resize` во время вызова запрещены. См. [полный контракт](docs/los-api.md).

## Журнал

В `apps/journal/articles/*.typ` редактируются пять статей о видимости на профиле,
скалярном произведении, ориентированном определителе, устойчивых предикатах
и [рациональной параметризации коник](apps/journal/articles/geometry-conics.typ).
Для локальной сборки
установите Typst CLI **0.15.1**, Python **3.12** и Node.js **24**. Команды выполняются из корня
репозитория. [Готовые бинарники Typst для Linux, macOS и Windows](https://github.com/typst/typst/releases/tag/v0.15.1)

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r tools/journal/requirements.txt
npm ci --ignore-scripts --no-audit --prefix tools/journal/ssr
typst --version
./build.sh
python -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Шаг `npm ci … --prefix tools/journal/ssr` нужен после первого checkout и после
изменения lockfile этого пакета. Корневой `npm install` не устанавливает его
зависимости: `tools/journal/ssr` — отдельный пакет сборщика начальной разметки
интерактивов. Если Node сообщает `Cannot find package '@lit-labs/ssr'`, выполните
именно указанную команду из корня репозитория, затем повторите `./build.sh`.
HTML-сборка заранее проверяет зависимости и при ошибке сохраняет предыдущий
`dist`. Для `./build.sh --pdf-only` Node.js и npm-пакеты не требуются.

Typst 0.15.1 считает HTML-экспорт экспериментальным и сообщает об этом при каждом
вызове компилятора. Сборщик показывает первый полный экземпляр этого сообщения
один раз за сборку. Убираются только точные повторения известного блока;
предупреждения конкретных документов, изменённые сообщения и ошибки остаются.
Это не меняет статус HTML-экспорта: версия Typst закреплена, результат отдельно
проверяется `python tools/journal/check.py`.
См. [официальный статус HTML](https://typst.app/docs/reference/html/).

SSR дополнительно проверяется на Node.js 26.8.2 с `--throw-deprecation`;
причина устранённого `DEP0205` описана в [документации bootstrap](tools/journal/ssr/README.md#nodejs-26-и-предупреждение-dep0205).

Откройте [локальный журнал](http://127.0.0.1:8000/). В начале каждой статьи есть
ссылки на PDF и рукопись. Для работы над текстом команда `./build.sh --watch`
сама запускает сервер и обновляет страницу после сохранения. Для получения
только PDF выполните `./build.sh --pdf-only`. Файлы всех статей появятся в `dist/pdf/`.

Для публикации скопируйте содержимое `dist/` на статический HTTP(S)-хостинг.
Первая полная сборка скачивает закреплённую версию Pyodide и NumPy. Следующие
сборки используют проверенный кэш. Вычисления выполняются в браузере.
[Инструкция по рукописям, формулам и перекрёстным ссылкам](apps/journal/README.md)

Веб-шрифты WOFF2 и измеренные метрики запасных гарнитур хранятся в репозитории;
обычная сборка проверяет их хеши и не требует FontTools или системных шрифтов.
Исходные TTF/OTF используются для PDF. [Политика шрифтов и воспроизводимость](tools/journal/fonts.md).
Начальные состояния интерактивов генерируются из тех же клиентских шаблонов
и Rust/WASM, чтобы ожидание JavaScript и ядра не меняло высоту примеров.
[Сценарии проверки устойчивости вёрстки](tools/journal/layout-qa.md).

## Ориентированный определитель

`tuloma-predicates` — отдельное работающее ядро. `orient2d` возвращает точный знак
определителя для **сохранённых конечных binary64**, `side_of_line` дополнительно
отклоняет совпавшие концы, `on_segment` проверяет замкнутый отрезок. В обоснованном
диапазоне используется `robust = 1.2.0`, за его пределами — точные двоичные числа
с целым числителем произвольной длины. `NaN` и бесконечности дают явную ошибку.
Эта гарантия относится к числам на входе, а не к точности исходных измерений.

Опыты с ориентацией и проверка округления в лаборатории коник используют сборку того же Rust-кода в WebAssembly.
Готовые WASM-ресурсы входят в репозиторий; после изменения ядра пересоберите их:

```bash
rustup target add wasm32-unknown-unknown
python3 tools/orientation/build.py
cargo test -p tuloma-predicates --locked
python3 tools/orientation/generate-cases.py --check
python3 tools/orientation/verify.py
python3 -B -m unittest discover -s packages/tuloma-reference/tests
./build.sh
```

Проверка сопоставляет native и WASM с независимым эталоном `fractions.Fraction`.
Фикстуры, Python-эталон и архив Rust-кода доступны из статей. Полный контракт,
условия арифметики и ограничения — в [docs/orientation-api.md](docs/orientation-api.md).

## Rust в браузере

Нативный wheel нельзя загрузить в браузер. Нужен отдельный wheel для
**Pyodide 0.29.4 / CPython 3.13 / Emscripten 4.0.9**, с тем же Python API.
В этом runtime поставляется NumPy 2.2.5, поэтому нижняя граница native-пакета
зафиксирована как `numpy>=2.2.5,<2.6`.

См. [tools/browser/README.md](tools/browser/README.md). После WASM-сборки и
`./build.sh` модуль доступен из редактора Python статьи, а `rust-smoke.html`
проверяет импорт реального WASM-расширения, общую память и явные заглушки.
Статья продолжает вызывать Python-референс до ручной реализации Rust-алгоритмов.
CI сохраняет WASM/native wheels и собранный журнал как артефакты; публикация не выполняется.
