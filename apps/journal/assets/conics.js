import {LitElement, html, svg, css, nothing} from './vendor/lit-3.3.1.js';
import {models, classify, forward, inverse, fromAffine, parseFraction, formatFraction as frac} from './conics-kernel.js';
import {loadKernel} from './orientation-kernel.js';

// Only rendering and the explicit binary64 comparison use floating point.
const views = {
  circle:    {name: 'Окружность', equation: 'x² + y² = 1', scale: 122, y0: 168},
  ellipse:   {name: 'Эллипс', equation: 'x² + 4y² = 4', scale: 103, y0: 168},
  parabola:  {name: 'Парабола', equation: 'y = x²', scale: 60, y0: 270},
  hyperbola: {name: 'Гипербола', equation: 'x² − y² = 1', scale: 79, y0: 168},
};
const projective = tuple => '[' + tuple.join(' : ') + ']';
const slope = ([u, v]) => u ? frac(v, u) : '∞';
const coordinates = ([x, y, z]) => z ? [frac(x, z), frac(y, z), '1'] : [String(x), String(y), '0'];
const point = xyz => xyz[2] ? '(' + coordinates(xyz).slice(0, 2).join(', ') + ')' : projective(xyz);
const same = (a, b) => a.every((x, i) => x === b[i]);
const names = ['X', 'Y', 'Z'];
const divisions = 48;
const nearPole = '18014398509481985/18014398509481984';

// Walk along three edges of a square. Both endpoints represent [0:1].
// Every tick is rational, including the two asymptotic directions.
function direction(i) {
  const k = Math.abs(i);
  return [BigInt(Math.min(divisions, 2*divisions-k)), BigInt(Math.sign(i)*Math.min(k, divisions))];
}
function tick(dx, dy) {
  const t = dy/dx;
  return Math.round(divisions * (Math.abs(t) <= 1 ? t : Math.sign(t)*2 - 1/t));
}
function curve(key, scale, y0) {
  if (key === 'parabola') {
    // Quadratic Bézier with control point at the intersection of endpoint tangents.
    return svg`<path d="M ${260-3*scale} ${y0-9*scale} Q 260 ${y0+9*scale} ${260+3*scale} ${y0-9*scale}"/>`;
  }
  if (key === 'hyperbola') {
    return [-1, 1].map(sign => {
      const points = Array.from({length: 169}, (_, i) => {
        const y = (i-84)/28;
        return `${260+sign*scale*Math.hypot(1,y)},${y0-scale*y}`;
      });
      return svg`<path d="M0 ${y0-sign*260} L520 ${y0+sign*260}" stroke-dasharray="7 6" stroke-width="1.4" opacity=".55"/>
        <polyline points=${points.join(' ')}/>`;
    });
  }
  return svg`<ellipse cx="260" cy=${y0} rx=${key === 'ellipse' ? 2*scale : scale} ry=${scale}/>`;
}

function diagram(key, {uv, xyz, L}, start, move) {
  const {scale, y0, equation} = views[key];
  const px = 260 + Number(models[key].base[0])*scale;
  const [dx, dy] = uv.map(Number);
  const [x, y, z] = xyz.map(Number);
  const rx = z ? 260 + x/z*scale : 0, ry = z ? y0 - y/z*scale : 0;
  const visible = z && rx >= 12 && rx <= 508 && ry >= 12 && ry <= 324;
  const close = visible && Math.hypot(rx-px, ry-y0) < 21;
  const norm = Math.hypot(dx, dy);
  const vx = dx/norm, vy = -dy/norm;
  const steps = Array.from({length: 15}, (_, i) => i-7).filter(i => i);
  // At infinity both ends of the affine line represent the same projective point.
  function arrow(sign) {
    const a = vx*sign, b = vy*sign;
    const d = Math.min(a > 0 ? (506-px)/a : a < 0 ? (14-px)/a : Infinity,
                       b > 0 ? (322-y0)/b : b < 0 ? (14-y0)/b : Infinity);
    return svg`<g transform="translate(${px+d*a} ${y0+d*b}) rotate(${Math.atan2(b,a)*180/Math.PI})">
      <path d="M-12 -6 L2 0 L-12 6" stroke="#a3472b" stroke-width="3" fill="none"/></g>`;
  }
  return html`<svg viewBox="0 0 520 336" class="plot" role="img"
      aria-label=${`${equation}. Наклон ${slope(uv)}. R = ${point(xyz)}.${!z ? ' Точка на бесконечности.' : ''}`}
      @pointerdown=${start} @pointermove=${move}>
    <g stroke="#e5e1da" stroke-width="1">
      ${steps.map(k => svg`<path d="M${260+k*scale/2} 0v336 M0 ${y0+k*scale/2}h520"/>`)}
    </g>
    <path d="M0 ${y0}H514l-7 -4m7 4l-7 4 M260 336V6l-4 7m4-7l4 7" stroke="#878982" stroke-width="1.3" fill="none"/>
    <g class="axis">
      <text x="495" y=${y0+23}>x</text><text x="273" y="22">y</text>
      <text x="241" y=${y0+22}>0</text><text x=${270+scale} y=${y0+25}>1</text>
      <text x="237" y=${y0-scale-8}>1</text>
    </g>
    ${visible && !close && Math.abs(rx-px) > 22 && Math.abs(ry-y0) > 22 ? svg`
      <path d="M${px} ${y0}H${rx}V${ry}Z" fill="#a3472b" fill-opacity=".07" stroke="#a3472b" stroke-dasharray="5 4" stroke-width="1.5"/>` : nothing}
    <g fill="none" stroke="#2f5d8a" stroke-width="3.1">${curve(key,scale,y0)}</g>
    <line x1=${px-620*vx} y1=${y0-620*vy} x2=${px+620*vx} y2=${y0+620*vy} stroke="#a3472b" stroke-width="2.5"/>
    <circle cx=${px} cy=${y0} r="7.4" fill="#2f5d8a" stroke="white" stroke-width="2"/>
    <text class="letter" x=${px-13} y=${y0-15} text-anchor="end" fill="#224a71">P</text>
    ${visible ? svg`
      <circle cx=${rx} cy=${ry} r="13" fill="#a3472b" fill-opacity=".12" stroke="#a3472b" stroke-width="1.3"/>
      ${!close ? svg`<circle cx=${rx} cy=${ry} r="7" fill="#a3472b" stroke="white" stroke-width="2"/>` : nothing}
      <text class="letter" fill="#913b23" x=${rx > 475 ? rx-32 : rx+17} y=${ry>300 || (!close && ry>y0) ? ry-13 : ry+26}>R</text>`
      : !z ? [arrow(1),arrow(-1)] : arrow(Math.sign((rx-px)*vx+(ry-y0)*vy))}
  </svg>
  <div class="hint">${!z ? 'Две стрелки указывают на одну проективную точку.' :
    !visible ? 'Точка R конечна, но лежит за краем рисунка.' :
    close && L ? 'Точки различны, хотя в этом масштабе почти совпадают.' :
    'Нажмите на поле или перетащите прямую. Ползунок работает и со стрелками.'}</div>`;
}

class ConicLab extends LitElement {
  static properties = {
    key: {state: true}, current: {state: true}, reverse: {state: true},
    error: {state: true}, kernel: {state: true}, coefficients: {state: true},
    status: {state: true}, pending: {state: true},
  };

  static styles = css`
    :host {display:block; container-type:inline-size; color:var(--ink); font:1rem/1.42 var(--sans)}
    * {box-sizing:border-box}
    .lab {border:1px solid var(--line); background:var(--panel)}
    button,input {color:inherit; background:white; border:1px solid #c8c3b9; border-radius:4px;
      min-width:0; min-height:38px; font:inherit; padding:.3rem .6rem; font-variant-numeric:tabular-nums}
    button,summary,input[type=range] {cursor:pointer}
    button:hover {border-color:var(--accent); color:var(--accent)}
    button[aria-pressed=true],button.run {background:#2f5d8a; color:white; border-color:#2f5d8a}
    button.run:hover {background:#23486a}
    :focus-visible {outline:2px solid var(--accent); outline-offset:3px}
    .curves,.modes {display:flex; flex-wrap:wrap; gap:5px}
    .curves {padding:12px 15px; border-bottom:1px solid var(--line)}
    .curves button {flex:1; border-color:transparent; font-size:1.04rem}
    .curves button[aria-pressed=false]:hover {background:var(--soft)}
    .canvas {display:grid; grid-template-columns:minmax(0,1.65fr) minmax(244px,1fr)}
    .chart {align-self:center; min-width:0; padding:14px}
    .plot {width:100%; display:block; background:#fcfbf8; cursor:crosshair; touch-action:none; overflow:hidden; user-select:none}
    .axis {fill:#5b6068; font:17px var(--sans); paint-order:stroke; stroke:#fcfbf8; stroke-width:2.5px}
    .letter {font:italic bold 22px var(--serif); paint-order:stroke; stroke:white; stroke-width:4}
    .bar,.row,.chips {display:flex; align-items:center; flex-wrap:wrap; gap:8px}
    .bar {justify-content:space-between; padding:0 1px 10px; color:#23486a; font:1.12rem var(--serif)}
    .hint,small {color:var(--muted); font-size:.9rem}
    .hint {margin-top:8px}
    .controls {padding:16px; border-left:1px solid var(--line); background:#faf8f4; min-width:0}
    .modes button {flex:1; font-size:.95rem; white-space:nowrap}
    .row {align-items:end; margin:14px 0 6px}
    .row label {flex:1; min-width:0}
    label {display:block}
    input {display:block; width:100%; margin-top:3px}
    input[type=range] {accent-color:#a3472b; margin:0; padding:0; touch-action:pan-y}
    .chips {gap:5px; margin-top:5px}
    .chips button {flex:auto; font-size:.95rem; min-height:35px; padding:.15rem .35rem}
    .chips .wide {width:100%}
    .sweep {margin:6px 0 4px}
    .ticks {display:flex; justify-content:space-between; margin-top:-5px; font-size:.88rem; color:#665f57}
    .result {display:grid; gap:3px; margin-top:16px; border-top:1px solid #d2cbc1; padding-top:12px;
      overflow-wrap:anywhere; font-variant-numeric:tabular-nums}
    .result strong {font:1.22rem/1.3 var(--serif); color:#913b23}
    .result .label {font-weight:bold; color:#23486a}
    .message {font-size:.92rem; margin:6px 0 0}
    .error {color:#9a301d; font-size:.95rem; margin-top:9px}
    details {border-top:1px solid var(--line); padding:0 16px}
    summary {color:#23486a; padding:12px 0; font-weight:bold}
    details > div {padding:0 0 14px; overflow-wrap:anywhere}
    p {margin:0 0 .55rem}
    .formula {font:1.02rem/1.5 var(--serif); color:#23486a; background:#f4f6f9; padding:9px 12px}
    .coeffs {display:grid; grid-template-columns:repeat(6,minmax(0,1fr)); gap:7px; margin:8px 0}
    pre {font:.84rem/1.5 var(--mono); overflow:auto; background:#f6f3ee; padding:12px}
    .status {white-space:pre-wrap; margin-top:6px; color:#23486a}
    @container (max-width: 680px) {
      .canvas {grid-template-columns:1fr}
      .chart,.controls {padding:12px}
      .controls {border-left:none; border-top:1px solid var(--line)}
      .hint {min-height:0}
      .axis {font-size:21px}
      .letter {font-size:24px}
    }
    @container (max-width: 460px) {
      .curves {display:grid; grid-template-columns:1fr 1fr; padding:7px}
      .curves button {padding:.25rem}
      .coeffs {grid-template-columns:repeat(3,minmax(0,1fr))}
      .row button {padding-inline:.4rem}
      .modes button {font-size:.92rem}
      .bar {font-size:1rem}
    }
  `;

  constructor() {
    super();
    this.leftEnd = false;
    this.key = 'circle';
    this.current = forward(models.circle, [2n, 1n]);
    this.reverse = false;
    this.coefficients = models.circle.coeffs.map(String);
    this.error = this.status = '';
    this.pending = false;
  }

  connectedCallback() {
    super.connectedCallback();
    loadKernel().then(k => { this.kernel = k; }).catch(() => { this.kernel = null; });
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    this.stopPython();
  }

  updated(changes) {
    // A preset can match the previous result even when an input has been edited.
    if (!changes.has('current')) return;
    const form = this.renderRoot.querySelector('form');
    const values = this.reverse ? coordinates(this.current.xyz) : [slope(this.current.uv)];
    form.querySelectorAll('input').forEach((input,i) => { input.value = values[i]; });
  }

  slide(i) {
    this.leftEnd = i === -2*divisions;
    this.setLine(direction(i));
  }

  setLine(uv, key = this.key) {
    this.current = forward(models[key], uv);
    if (key !== this.key) {
      this.coefficients = models[key].coeffs.map(String);
      this.key = key;
    }
    this.status = this.error = '';
  }

  // From the pointer to a rational direction on the same scale as the slider.
  move(event) {
    const plot = event.currentTarget;
    if (!plot.hasPointerCapture(event.pointerId)) return;
    const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(plot.getScreenCTM().inverse());
    const {scale,y0} = views[this.key];
    const dx = local.x - 260 - Number(models[this.key].base[0])*scale;
    const dy = y0 - local.y;
    if (Math.hypot(dx,dy) > 9) this.slide(tick(dx,dy));
  }

  start(event) {
    if (event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    this.move(event);
  }

  accept(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    try {
      if (!this.reverse) {
        const value = fields.get('t').trim();
        if (value === slope(this.current.uv)) this.setLine(this.current.uv);
        else this.setLine(value === '∞' ? [0n,1n] : parseFraction(value).reverse());
      } else {
        const values = names.map(name => fields.get(name).trim());
        // Reuse the exact output even when it exceeds the manual input limit.
        let xyz = this.current.xyz;
        if (!same(values,coordinates(xyz))) {
          const [x,y,d] = fromAffine(values[0],values[1]);
          const [n,m] = parseFraction(values[2]);
          xyz = [x*m, y*m, d*n];
        }
        this.setLine(inverse(models[this.key], xyz));
      }
    } catch (error) {
      this.error = error.message + ' На рисунке сохранён предыдущий результат.';
    }
  }

  fields() {
    const {uv,xyz} = this.current;
    const values = coordinates(xyz);
    const presets = [['−1',[1n,-1n]],['0',[1n,0n]],['1/2',[2n,1n]],['1',[1n,1n]],['2',[1n,2n]],['∞',[0n,1n]]];
    return html`<div class="modes">
      ${['Задать t','Найти t по R'].map((name,i) => html`
        <button aria-pressed=${this.reverse === Boolean(i)} @click=${() => {this.reverse = Boolean(i); this.error='';}}>${name}</button>`)}
    </div>
    <form @submit=${this.accept} autocomplete="off">
    ${this.reverse ? html`
      <div class="row">${names.map((name,i) => html`<label>${name}<input name=${name} .value=${values[i]}></label>`)}
        <button class="run">Найти t</button></div>
      <small>Для (x, y) введите x, y и 1. Для точки на бесконечности задайте Z = 0.</small>`
      : html`<div class="row"><label>Наклон t<input name="t" .value=${slope(uv)}></label>
        <button class="run">Построить</button></div>
      <small>Целое число, дробь или ∞</small>`}
    </form>
    ${this.error ? html`<div class="error" role="alert">${this.error}</div>` : nothing}
    <div class="chips">
      ${presets.map(([name,dir]) => html`<button @click=${() => this.setLine(dir)} aria-pressed=${same(dir,uv)}>${name}</button>`)}
      ${this.key === 'hyperbola' ? html`<button class="wide" @click=${() => this.setLine(parseFraction(nearPole).reverse())}>Рядом с полюсом, t = 1 + 2⁻⁵⁴</button>` : nothing}
    </div>`;
  }

  result() {
    const {uv,xyz,L,A} = this.current;
    const [u,v] = inverse(models[this.key],xyz);
    const tValue = slope([u,v]);
    const title = !A ? 'Точка на бесконечности' : !L ? 'Касание в P' : 'Секущая';
    const description = !A ? (this.key === 'parabola' ? 'Вертикаль даёт Z = 0.' : 'Прямая параллельна асимптоте. Z = 0.')
      : !L ? 'Корень двойной. В точке P восстанавливаем касательную.'
      : this.key === 'hyperbola' && Number(uv[0]) === Math.abs(Number(uv[1])) ?
        'При округлении |t| получается 1, хотя A ≠ 0. Точка конечна.' :
        'Из R возвращаемся к t = ' + (this.key === 'parabola' ? 'x' : this.key === 'ellipse' ? 'y/(x + 2)' : 'y/(x + 1)') + ' = ' + tValue + '.';
    return html`<div class="result" role="status">
      <span class="label">${title}</span>
      <strong>R = ${point(xyz)}</strong>
      <span>t = ${slope([u,v])} · [u : v] = ${projective(uv)}</span>
      ${A ? html`<span>[X : Y : Z] = ${projective(xyz)}</span>` : nothing}
      <p class="message">${description}</p>
    </div>`;
  }

  calculation() {
    const {uv:[u,v], xyz:[x,y,z], A, L} = this.current;
    const [p,q] = models[this.key].base;
    const t = slope([u,v]);
    const line = u ? v ? `y = (${t}) · ${p ? '(x + '+String(-p)+')' : 'x'}` : 'y = 0' : `x = ${p}`;
    return html`<details><summary>Как получена точка R</summary><div>
      <p>Прямая ${line}. Берём направление ${projective([u,v])} и подставляем P + s(u, v) в уравнение коники.</p>
      <p class="formula">s(L + sA) = 0, &nbsp; L = ${String(L)}, &nbsp; A = ${String(A)}</p>
      <p>${A ? `Второй корень s = −L/A = ${frac(-L,A)}.${!L ? ' Оба корня совпадают.' : ''}` :
        'При A = 0 остаётся один конечный корень. Второе пересечение получаем в однородных координатах.'}</p>
      <p class="formula">R = [pA − uL : qA − vL : A] = ${projective([p*A-u*L,q*A-v*L,A])} = ${projective([x,y,z])}</p>
      <p>${L ? `Обратный ход даёт [X − pZ : Y − qZ] = ${projective([x-p*z,y-q*z])}.` :
        'В R = P обе разности нулевые. Находим направление, перпендикулярное градиенту в P.'}
      После сокращения получаем ${projective([u,v])}.</p>
      <small>Коэффициенты A, L и число s относятся к выбранной целочисленной паре (u, v). Изменение масштаба пары сохраняет R.</small>
    </div></details>`;
  }

  classification() {
    const examples = [
      ['С графика',models[this.key].coeffs], ['xy = 0',[0,1,0,0,0,0]],
      ['x² = 1',[1,0,0,0,0,-1]], ['(x − y)² = 0',[1,-2,1,0,0,0]],
      ['x² + y² = 0',[1,0,1,0,0,0]], ['x² + y² = −1',[1,0,1,0,0,1]],
    ];
    let answer;
    try {
      const values = this.coefficients.map(text => {
        const [n,d] = parseFraction(text);
        if (d !== 1n) throw new Error('Для классификации введите целые коэффициенты.');
        return n;
      });
      const {delta,det,kind} = classify(values);
      answer = html`<p class="formula">Δ = b² − 4ac = ${String(delta)} · det M = ${frac(det,8n)}<br>
        ${det ? 'Гладкая коника' : 'Вырождение'} · ${kind}</p>`;
    } catch (error) {
      answer = html`<p class="error">${error.message}</p>`;
    }
    return html`<details><summary>Определить тип коники по уравнению</summary><div>
      <p>Введите целые коэффициенты ax² + bxy + cy² + dx + ey + f = 0. Эта проверка над ℝ независима от рисунка.</p>
      <div class="chips">${examples.map(([name,values]) => html`<button
        @click=${() => {this.coefficients = values.map(String);}}>${name}</button>`)}</div>
      <div class="coeffs">${this.coefficients.map((value,i) => html`<label>${'abcdef'[i]}
        <input .value=${value} @input=${event => {
          const next = this.coefficients.slice();
          next[i] = event.target.value;
          this.coefficients = next;
        }}></label>`)}</div>
      <div aria-live="polite">${answer}</div>
      <small>Сначала проверьте det M. Если он равен нулю, одного знака Δ для классификации недостаточно.</small>
    </div></details>`;
  }

  precision() {
    const {uv:[u,v],xyz:[x,y,z]} = this.current;
    if (!z) return 'Для R с Z = 0 нет пары конечных координат, которую можно передать в orient2d.';
    if (!this.kernel) return this.kernel === null
      ? 'Не удалось загрузить Rust/WASM. Расчёт с точными дробями доступен.'
      : 'Загружаем модуль Rust/WASM…';
    const [p,q] = models[this.key].base;
    const exact = u*(y-q*z) - v*(x-p*z);
    const a = {x:Number(p), y:Number(q)};
    const b = {x:Number(p+u), y:Number(q+v)};
    const r = {x:Number(x)/Number(z), y:Number(y)/Number(z)};
    const {sign} = this.kernel.evaluate(a,b,r);
    return html`<p>Проверим, лежит ли R на прямой через P и B = P + (u, v).</p>
      <p class="formula">u(Y − qZ) − v(X − pZ) = ${String(exact)}<br>
        orient2d(P, B, R) · знак в Rust/WASM &nbsp; ${sign > 0 ? '+1' : String(sign)}</p>
      <p>${sign ? 'После округления R оказалась ' + (sign > 0 ? 'слева' : 'справа') + ' от прямой PB.' :
        'После преобразования в binary64 точки по-прежнему коллинеарны.'}</p>
      <small>Предикат определяет точный знак для переданных чисел binary64. Здесь X, Y, Z преобразуются в этот формат до деления. Сравните окружность при t = 1/2 и t = 1.</small>`;
  }

  stopPython() {
    clearTimeout(this.timer);
    this.worker?.terminate();
    this.worker = undefined;
    this.pending = false;
  }

  runPython(code) {
    const selected = this.current;
    this.pending = true;
    this.status = 'Подготовка Python…';
    const fail = () => {
      this.stopPython();
      if (this.current === selected) this.status = 'Не удалось запустить Python. Скачайте conics.py и выполните пример локально.';
    };
    try {
      this.worker ??= new Worker(new URL('./worker.js', import.meta.url), {name: 'tuloma-conics'});
      this.worker.onerror = fail;
      this.worker.onmessage = ({data}) => {
        clearTimeout(this.timer);
        this.pending = false;
        if (data.error) this.stopPython();
        if (this.current === selected) this.status = data.error || data.log.join('\n');
      };
      this.timer = setTimeout(fail, 90000);
      this.worker.postMessage({id:1, kind:'run', code});
    } catch { fail(); }
  }

  python() {
    const {uv,xyz} = this.current;
    const code = `from conics import EXAMPLES, forward, inverse, affine
Q, P = EXAMPLES["${this.key}"]
direction = (${uv.join(', ')})
R = forward(Q, P, direction)
assert R == (${xyz.join(', ')})
assert inverse(Q, P, R) == direction
print("R =", R)
print("x, y =", affine(R) if R[2] else "точка на бесконечности")
print("Обратное направление", inverse(Q, P, R))`;
    return html`<details><summary>Повторить построение в Python</summary><div>
      <p>Код меняется вместе с прямой. Модуль conics.py использует целые числа и Fraction из стандартной библиотеки.</p>
      <pre>${code}</pre>
      ${location.protocol === 'file:' ? html`<small>Скачайте conics.py по ссылке под рисунком и запустите пример из каталога с модулем.</small>` :
      html`<button class="run" ?disabled=${this.pending} @click=${() => this.runPython(code)}>${this.pending ? 'Выполняется…' : 'Запустить Python'}</button>
        <div role="status" class="status">${this.status}</div>`}
    </div></details>`;
  }

  render() {
    const {uv} = this.current;
    const [u,v] = uv.map(Number);
    const view = views[this.key];
    return html`<div class="lab">
      <div class="curves">${Object.entries(views).map(([key,item]) => html`
        <button aria-pressed=${this.key === key} @click=${() => this.setLine(uv,key)}>${item.name}</button>`)}
      </div>
      <div class="canvas">
        <div class="chart">
          <div class="bar"><span>${view.equation}</span><span>P = (${models[this.key].base.join(', ')})</span></div>
          ${diagram(this.key,this.current,this.start,this.move)}
          <div class="sweep">
            <input type="range" min=${-2*divisions} max=${2*divisions} .value=${String(!u && this.leftEnd ? -2*divisions : tick(u,v))}
              aria-label="Направление прямой" aria-valuetext=${'t = '+slope(uv)}
              @input=${event => this.slide(event.target.valueAsNumber)}>
            <div class="ticks" aria-hidden="true"><span>∞</span><span>−1</span><span>0</span><span>1</span><span>∞</span></div>
          </div>
        </div>
        <div class="controls">${this.fields()}${this.result()}</div>
      </div>
      ${this.calculation()}
      ${this.classification()}
      <details><summary>Меняет ли округление положение точки?</summary><div>${this.precision()}</div></details>
      ${this.python()}
    </div>`;
  }
}

customElements.define('tuloma-conic-lab', ConicLab);
