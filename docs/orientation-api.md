# Orientation: математический и программный контракт

Проверяемая реализация для статей «Туломы»; исследование и проверка: 29 ноября
2026 года. Этот модуль не реализует LOS-функции, оставленные автору в
`tuloma-los` и Python-пакете `tuloma.los`.

## Что считается входом

Три точки одной двумерной декартовой модели, ось x вправо, y вверх. Координаты
Rust/WASM имеют тип `f64`; каждый конечный `f64` трактуется как **точное
сохранённое двоичное рациональное число**. Значения `NaN`, `+Inf`, `-Inf`
отвергаются. Предикат не восстанавливает координаты, потерянные при вводе или
построении точки, и не оценивает неопределённость измерений/DEM.

`Point2` не содержит CRS. Вызывающий код обязан заранее выбрать согласованную
плоскую модель, оси и единицы. Применение формулы к longitude/latitude, выбор
проекции или извлечение плоскости из ECEF не входят в этот контракт.

Математический определитель:

```text
D = (qx - px) * (ry - py) - (qy - py) * (rx - px)
```

Знак `+1` означает CCW/слева, `-1` CW/справа, `0` точную коллинеарность
сохранённых входов. Никакого ε в определении нет. При p=q определитель равен
нулю, но направленная прямая не определена.

## Rust API

Пакет: `crates/tuloma-predicates`, отдельный от `tuloma-los`.

| Функция | Контракт |
|---|---|
| `det_i32([i32;2], [i32;2], [i32;2]) -> i128` | Точный D для всего диапазона i32. Расширение типа происходит до вычитания. |
| `det_naive(Point2, Point2, Point2) -> f64` | Учебная формула; не гарантирует знак, ноль или конечный результат. |
| `det_one_fma(...) -> f64` | Намеренно неустойчивая замена одной операции на FMA; демонстрационный контрпример. |
| `det_exact(...) -> Result<Dyadic, OrientationError>` | Точный D как `numerator * 2^exponent`, через BigInt; поддерживает все конечные f64. |
| `orient2d(...) -> Result<Orientation, OrientationError>` | Точный знак для всех конечных f64. |
| `evaluate(...) -> Result<Evaluation, OrientationError>` | Знак, фактически выполненная ветвь и необязательное число-носитель знака. |
| `side_of_line(...) -> Result<Orientation, OrientationError>` | Тот же знак; p=q даёт `CoincidentEndpoints`. |
| `on_segment(...) -> Result<bool, OrientationError>` | Принадлежность замкнутому отрезку; вырожденный отрезок содержит одну точку. |

Ошибки: `NonFiniteInput`, `CoincidentEndpoints`. Преобразование NaN в
`Collinear` не допускается. В `on_segment` после точного нуля используются
включительные координатные границы, а не дополнительное округлённое скалярное
произведение.

`Evaluation.value` — только носитель правильного знака из адаптивного
алгоритма. Оно **не обязано совпадать с точным или корректно округлённым D**.
На пути `ExactFallback` это `None`, а не выдуманное численное значение.
`Dyadic::to_f64_approx` — отдельная оценка для отображения; знак по ней не
классифицируется, точное ненулевое значение может округлиться в ноль.

`two_sum` и `two_product_fma` предоставлены как учебные примитивы. Они имеют
обычные ограничения по representability промежуточных значений и остатка;
для произвольных finite входов безусловной гарантии им не приписывается.

## Алгоритм и действительная трассировка

1. Проверить конечность шести координат.
2. Если каждый ненулевой модуль координаты находится в `[2^-100, 2^100]`,
   выполнить быстрый фильтр `robust = 1.2.0`.
3. Если фильтр удостоверил знак, вернуть `path=fast`.
4. Если фильтр отказал, вызвать `robust::orient2d` и вернуть `path=adaptive`.
   Та же начальная проверка внутри upstream-функции с теми же операндами тоже
   откажет, поэтому будет вызван `orient2dadapt`. Различия следующих стадий
   B/C/D в интерфейсе не показываются.
5. Вне указанного профиля вычислить определитель целиком через точные dyadic
   целые и вернуть `path=exact-fallback`.

Это метка реально выбранной ветви, а не догадка по малости D. Быстрый фильтр
дублирует только проверенную короткую проверку pinned-версии upstream:

```text
left = (px-rx)*(qy-ry)
right = (py-ry)*(qx-rx)
det = left-right
bound = 3.3306690621773722e-16 * abs(left+right)
accept iff det >= bound or -det >= bound
```

Фильтр в этой версии основан на Ozaki et al., а дальнейшие expansions — на
Shewchuk. Исходный комментарий upstream прямо исключает гарантию при
underflow; поэтому ограничение профиля является обязательным.

## Почему выбранный профиль избегает overflow и underflow

Это консервативное ограничение нашего пути ускорения, не новая максимальная
область применимости алгоритма Shewchuk.

При стандартных операциях IEEE-754 binary64 с round-to-nearest, ties-to-even:

1. Каждый вход из профиля кратен `2^-152`: минимальный exponent равен -100,
   в significand 53 бита. Модуль координаты не больше `2^100`.
2. Точная разность двух координат имеет модуль не больше `2^101` и кратна
   `2^-152`. Округлённая разность и восстанавливаемый хвост также лежат на
   этой двоичной решётке.
3. Произведения разностей и хвостов кратны `2^-304`. Ненулевая компонента
   точного разложения не может оказаться мельче `2^-304`.
4. Умножение на splitter `(2^27+1)` остаётся по модулю меньше `2^129`.
   Высокие/низкие части и их произведения имеют огромный запас до `2^1024`.
   Даже грубый запас `2^220` для конечной последовательности сложений
   коротких expansions достаточно покрывает промежуточные значения.
5. Оценки ошибок добавляют множители порядка `u` и `u^2`, где `u=2^-53`.
   Их наименьшие ненулевые масштабы остаются выше `2^-420`, далеко от нижней
   границы normal binary64 `2^-1022`.

Нулевые координаты допустимы отдельно. Следовательно, защитная граница
исключает числовые переполнения/исчезновение младших членов в вычислениях
данной двумерной процедуры. Доказательство корректности expansion-операций
и фильтра наследуется от первоисточников; это не формальная верификация всей
Rust-библиотеки. Совпадение тестов с oracle дополняет, но не заменяет анализ.

Не разрешены fast-math/reassociation, неоговорённая FMA contraction,
нестандартный rounding mode или FTZ/DAZ. Воспроизводимая сборка использует
обычные операции Rust и закреплённый toolchain. Примеры с FMA вызывают
`f64::mul_add` явно и остаются отдельными от robust-пути.

В точной ветви каждый binary64 раскладывается по битам в signed mantissa и
степень двойки. Координаты переводятся на общую двоичную решётку, а четыре
разности, два произведения и вычитание выполняются через BigInt. Даже при
совместном входе smallest subnormal и largest finite число значащих битов
промежуточных целых ограничено примерно 4200; здесь нет итерации до
сходимости или ненадёжного остановочного допуска.

## Python oracle

`packages/tuloma-reference/src/tuloma_reference/orientation.py` использует
только стандартную библиотеку. `det_exact` возвращает `fractions.Fraction`;
`orient2d`, `side_of_line`, `on_segment` реализованы независимо от Rust.
Для целых и `Fraction` входы точны сами по себе; `Fraction(float)` означает
точное сохранённое двоичное значение. Это позволяет показать различие
между `(1/3,1)` как рациональной конструкцией и как парой `f64`.

```sh
python3 packages/tuloma-reference/src/tuloma_reference/orientation.py
python3 -m unittest discover -s packages/tuloma-reference/tests -p test_orientation.py
```

## Browser API: та же Rust/WASM реализация

`apps/journal/assets/orientation-kernel.js`:

```js
import {loadKernel, loadCases, nextUp} from './orientation-kernel.js';
const kernel = await loadKernel();
const result = kernel.evaluate({x:0,y:0}, {x:3,y:1}, {x:1,y:1/3});
// sign, path, value, naive, fma, naiveProducts, exact,
// detApprox, areaApprox, signedDistance, verticalGap,
// side, onSegment, degenerate
```

| Поле | Значение |
|---|---|
| `sign` | -1, 0, +1 из WASM |
| `path` | `fast`, `adaptive`, `exact-fallback` из WASM |
| `value` | sign carrier из WASM или null на exact fallback |
| `naive`, `fma`, `naiveProducts` | Учебные операции именно Rust/WASM; возможны nonfinite |
| `exact` | Независимый JavaScript BigInt oracle: `numerator`, `denominator`, `text` строками |
| `detApprox` | Округлённый D из exact dyadic oracle; null при overflow |
| `areaApprox` | Ориентированная D/2, вычисленная отдельно; UI может брать abs |
| `signedDistance` | Приближённое D/length; null для вырожденной прямой/неfinite |
| `verticalGap` | Приближённое D/(qx-px); null при вертикальной прямой/неfinite |
| `onSegment` | Точное решение из WASM |
| `degenerate` | p=q |

Метрические поля не являются геодезическим бюджетом ошибки. Нормирование,
деление и `hypot` могут округляться. Они не применяются для классификации
стороны или контакта. Носитель `value` вообще не используется как площадь.

`kernel.sideOfLine` отвергает совпадающие концы; `kernel.onSegment` работает
с замкнутым отрезком. Неверный ввод бросает `OrientationError` с `code`.
`nextUp`/`nextDown` работают с битовым представлением `Number`.

## Сборка, проверка и загрузки

Требуются Rust из `rust-toolchain.toml` (1.99.1), target
`wasm32-unknown-unknown`, Python >=3.11 и Node с WebAssembly/BigInt.

```sh
rustup target add wasm32-unknown-unknown --toolchain 1.99.1
python3 tools/orientation/build.py
cargo test --locked -p tuloma-predicates
cargo clippy --locked -p tuloma-predicates --all-targets -- -D warnings
python3 tools/orientation/generate-cases.py --check
python3 -m unittest discover -s packages/tuloma-reference/tests -p test_orientation.py
python3 tools/orientation/verify.py
```

Сначала выполните `generate-cases.py` без `--check` только при сознательном
обновлении набора примеров. В обычной сборке committed fixtures не меняются.

`build.py` создаёт:

- `apps/journal/assets/orientation.wasm` и `orientation-manifest.json`;
- `apps/journal/downloads/orientation/rust-src.zip` — автономный crate с
  собственным Cargo.lock и toolchain;
- там же `orientation.py`, `cases.json`, `README.md`, `manifest.json`.

SHA-256 WASM, исходников и lockfile записываются в manifest. Архив имеет
фиксированные ZIP timestamps; пользовательские пути и текущие часы в него
не записываются. Генерируемые файлы хранятся вместе с сайтом и пересобираются
после изменений ядра и в отдельном задании CI. Обычная сборка журнала может
использовать проверенные готовые файлы без установленного Rust.

`verify.py` проверяет общий набор и детерминированные дополнительные входы:
случайные конечные битовые шаблоны, разные порядки величин внутри профиля,
почти коллинеарные тройки. Независимый Fraction oracle сверяется с native
binary и с фактически загруженным WASM. Проверяются также branch trace,
FMA, JavaScript exact display и on-segment. Отчёт сохраняется в
`target/orientation-validation/report.json`.

Это проверка корректности, а не benchmark. Выводов о наносекундах,
throughput, ускорении SIMD или превосходстве WASM здесь нет.

## Решение о реализации

| Кандидат | Гарантия/ограничения | Затраты и худшие случаи | Решение |
|---|---|---|---|
| Наивный binary64 | Нет гарантии знака; cancellation, overflow, underflow | Постоянное число операций, SIMD возможен; измерений нет | Только учебное сравнение |
| Один `mul_add` | Не исправляет округление второго произведения/разностей | Может даже нарушить точный ноль | Только контрпример |
| i32 → i128 | Точный D на всём объявленном диапазоне | Постоянное число операций, без heap | Эталон целочисленного случая |
| `robust=1.2.0`, MIT OR Apache-2.0 | Правильный знак при допущениях; наш профиль исключает исключения по экспоненте | Фильтр + зависящие от данных стадии, короткие stack arrays; измерений нет | Основной путь внутри профиля |
| `num-bigint=0.4.6`, MIT OR Apache-2.0 | Точный D для всех finite binary64 после декодирования | Выделения памяти, несколько тысяч бит на крайних входах; измерений нет | Fallback вне профиля и читаемый эталон |
| Python Fraction / JavaScript BigInt | Независимое точное выражение на сохранённых входах | Дополнительные затраты, не hot path | Oracle, тесты и объяснение |

`f64 + ε` не является альтернативой точному предикату: это другая
приближённая геометрическая постановка. Полосу заданной ширины следует
определять отдельным API с единицами длины и отдельным численным анализом.

## Источники и зафиксированные версии

1. J. R. Shewchuk, *Adaptive Precision Floating-Point Arithmetic and Fast
   Robust Geometric Predicates*, Discrete & Computational Geometry 18,
   305–363 (1997), DOI [10.1007/PL00009321](https://doi.org/10.1007/PL00009321).
   [Полный авторский текст](https://people.eecs.berkeley.edu/~jrs/papers/robustr.pdf),
   §§2.1, 2.3, 2.5, 4.2, 4.3, 5. Upstream C code — public domain;
   [страница автора](https://www.cs.cmu.edu/~quake/robust.html).
2. K. Ozaki, F. Bünger, T. Ogita, S. Oishi, S. M. Rump, *Simple floating-point
   filters for the two-dimensional orientation problem*, BIT Numerical
   Mathematics 56, 729–749 (2016), DOI
   [10.1007/s10543-015-0574-9](https://doi.org/10.1007/s10543-015-0574-9).
   [Авторский PDF](https://www.tuhh.de/ti3/paper/rump/OzBueOgOiRu15.pdf), Algorithm3.
3. [GeoRust robust1.2.0](https://docs.rs/robust/1.2.0/robust/),
   [src/lib.rs](https://docs.rs/robust/1.2.0/src/robust/lib.rs.html), функции
   `orient2d`/`orient2dadapt`; checksum в Cargo.lock:
   `4e27ee8bb91ca0adcf0ecb116293afa12d393f9c2b9b9cd54d33e8078fe19839`.
4. [CGAL: Predicates and Constructions](https://doc.cgal.org/latest/Kernel_23/index.html).
   Используется для определения границы между решением и построением нового объекта.
5. [Rust f64::mul_add](https://doc.rust-lang.org/std/primitive.f64.html#method.mul_add),
   одно корректное округление операции a*b+c, а не всей разности двух продуктов.

Полный формальный аудит всех доказательств и всего кода upstream не заявляется.
Для этой реализации проверены конкретные процедуры, ограничения и
воспроизводимые результаты, перечисленные выше.
