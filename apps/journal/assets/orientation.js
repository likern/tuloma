import { LitElement, html, css, svg, nothing } from './vendor/lit-3.3.1.js';
import { loadKernel, nextUp, nextDown } from './orientation-kernel.js';

// Geometry in this module is used to draw SVG and construct the declared models.
// Every orientation decision, naive/FMA evaluation and branch diagnostic comes
// from the common Rust/WASM kernel. Its JS wrapper supplies a BigInt reference
// and approximate display metrics. The carrier returned by `robust` is never
// reused as an exact area, distance, or tolerance test.

const assets = name => new URL(name, import.meta.url).href;
const integerFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 5 });
const pointNames = ['p', 'q', 'r'];
const sideName = sign => sign > 0 ? 'Слева' : sign < 0 ? 'Справа' : 'На прямой';
const signText = sign => sign > 0 ? '+1' : sign < 0 ? '−1' : '0';
const pathName = path => ({ fast: 'Быстрый фильтр', adaptive: 'Адаптивное уточнение', 'exact-fallback': 'Точный fallback' })[path] || path;
const numberSign = value => Number.isNaN(value) ? null : value > 0 ? 1 : value < 0 ? -1 : 0;
const clonePoints = points => points.map(point => ({ ...point }));
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
let instanceCount = 0;

// A build-time snapshot is a transcript of this same WASM kernel, not another
// predicate implementation. Keys identify the exact stored binary64 inputs,
// including signed zero. It cannot answer a query absent from that transcript.
export const snapshotKey = points => points.flatMap(point => [point.x, point.y])
  .map(value => Object.is(value, -0) ? '-0' : String(value)).join('|');

export const stringifySnapshot = value => JSON.stringify(value, (_key, item) => typeof item === 'number' && (!Number.isFinite(item) || Object.is(item, -0))
  ? { binary64: Object.is(item, -0) ? '-0' : String(item) } : item);
export const parseSnapshot = text => JSON.parse(text, (_key, item) => item && typeof item === 'object' && Object.keys(item).length === 1 && typeof item.binary64 === 'string'
  ? ({ '-0': -0, Infinity: Infinity, '-Infinity': -Infinity, NaN: NaN })[item.binary64] : item);

export function createSnapshotKernel(snapshot) {
  if (snapshot?.version !== 1 || !Array.isArray(snapshot.evaluations)) throw new Error('Неверный формат исходного примера.');
  const evaluations = new Map(snapshot.evaluations.map(({ points, result }) => [snapshotKey(points), result]));
  return {
    evaluate(...points) {
      const result = evaluations.get(snapshotKey(points));
      if (!result) throw new Error('Для изменённых координат необходимо вычислительное ядро.');
      return result;
    },
  };
}

function fmt(value, digits = false) {
  if (value === null || value === undefined) return 'не представимо';
  if (Number.isNaN(value)) return 'NaN';
  if (!Number.isFinite(value)) return value < 0 ? '−∞' : '+∞';
  if (Object.is(value, -0)) return '−0';
  if (value === 0) return '0';
  if (digits) return value.toPrecision(17).replace('-', '−');
  if (Math.abs(value) < 1e-4 || Math.abs(value) >= 1e8) return value.toExponential(6).replace('-', '−');
  return numberFormat.format(value);
}

function rationalText(exact) {
  if (!exact) return '—';
  return exact.denominator === '1' ? exact.numerator : `${exact.numerator} / ${exact.denominator}`;
}

const commonStyles = css`
  :host {
    display: block; color: var(--ink, #22262b); font: 1rem/1.48 var(--sans, 'PT Sans', Arial, sans-serif);
    --o-line: var(--line, #ded9ce); --o-panel: var(--panel, #fff); --o-soft: var(--soft, #f0ece4);
    --o-muted: var(--muted, #5b6068); --o-blue: var(--endpoint, #2f5d8a);
    --o-red: var(--blocked, #b0382a); --o-green: var(--visible, #356345); --o-accent: var(--accent, #a3472b);
    min-width: 0; margin-block: 1.3rem;
  }
  * { box-sizing: border-box; }
  .shell { background: var(--o-panel); border: 1px solid var(--o-line); min-width: 0; }
  .heading { padding: 1rem 1.1rem .85rem; border-bottom: 1px solid var(--o-line); }
  .eyebrow { display: block; color: var(--o-accent); font-size: .73rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; margin: 0 0 .25rem; }
  h3 { margin: 0; font: 400 1.65rem/1.13 var(--display, 'EB Garamond', Georgia, serif); }
  h4 { font: 700 .9rem/1.4 var(--sans, sans-serif); margin: 0 0 .65rem; }
  p { margin: .5rem 0; }
  .intro, .note, .caption { font-size: .84rem; color: var(--o-muted); }
  .intro { margin: .4rem 0 0; }
  .body { padding: 1rem 1.1rem; min-width: 0; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr)); gap: 1rem; }
  .controls { min-width: 0; }
  .rule { border-top: 1px solid var(--o-line); margin-top: .85rem; padding-top: .85rem; }
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .55rem; }
  .row.spread { justify-content: space-between; }
  .muted { color: var(--o-muted); }
  .small { font-size: .83rem; }
  .mono, code, output { font-family: var(--mono, ui-monospace, monospace); font-variant-numeric: tabular-nums; }
  code { font-size: .88em; overflow-wrap: anywhere; }
  .exact { font: .8rem/1.6 var(--mono, ui-monospace, monospace); overflow-wrap: anywhere; word-break: break-word; }
  .pill { display: inline-block; font-size: .72rem; letter-spacing: .025em; padding: .2rem .45rem; border: 1px solid var(--o-line); background: var(--o-soft); }
  a { color: var(--o-accent); text-underline-offset: .2em; }
  button, input, select { font: inherit; color: inherit; }
  button { appearance: none; cursor: pointer; background: transparent; border: 1px solid var(--o-line); padding: .45rem .65rem; min-height: 36px; font-size: .82rem; line-height: 1.3; }
  button:hover { border-color: var(--o-accent); color: var(--o-accent); }
  button[aria-pressed='true'] { color: white; background: var(--ink, #22262b); border-color: var(--ink, #22262b); }
  button:disabled, input:disabled, select:disabled { opacity: .55; cursor: default; }
  button.primary { background: var(--ink, #22262b); color: white; border-color: var(--ink, #22262b); }
  :focus-visible { outline: 2px solid var(--o-accent); outline-offset: 3px; }
  label { display: block; font-size: .83rem; color: var(--o-muted); }
  label > span:first-child { display: block; margin-bottom: .2rem; }
  label.inline { display: flex; align-items: center; gap: .5rem; }
  label.inline > span:first-child { margin: 0; }
  input[type='number'], select { min-width: 0; width: 100%; padding: .4rem .45rem; border: 1px solid var(--o-line); background: var(--o-panel); border-radius: 0; min-height: 36px; }
  input[type='range'] { width: 100%; min-height: 28px; accent-color: var(--o-blue); margin: .2rem 0; }
  input[type='checkbox'] { accent-color: var(--o-blue); min-width: 17px; min-height: 17px; }
  fieldset { min-width: 0; padding: .7rem .75rem; border: 1px solid var(--o-line); margin: .7rem 0 0; }
  fieldset.body { border: 0; margin: 0; min-inline-size: 0; }
  legend { font-size: .81rem; padding-inline: .3rem; }
  .point-inputs { display: grid; grid-template-columns: 1.8rem minmax(0, 1fr) minmax(0, 1fr); gap: .4rem .6rem; align-items: end; }
  .point-name { align-self: center; color: var(--o-blue); font: italic 1.15rem var(--serif, Georgia, serif); }
  .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr)); border-block: 1px solid var(--o-line); margin-top: .8rem; }
  .metric { min-width: 0; padding: .65rem .75rem .65rem 0; }
  .metric-label { display: block; font-size: .72rem; color: var(--o-muted); margin-bottom: .15rem; }
  .metric strong { font: 400 1.7rem/1.2 var(--display, Georgia, serif); overflow-wrap: anywhere; }
  .metric .number { font: 1rem/1.5 var(--mono, monospace); }
  .result { border-left: 3px solid var(--o-blue); padding: .6rem .8rem; background: var(--o-soft); margin-top: .8rem; font-size: .88rem; }
  .result[data-kind='positive'], .result[data-kind='clear'] { border-left-color: var(--o-green); }
  .result[data-kind='negative'], .result[data-kind='blocked'], .result[data-kind='mismatch'] { border-left-color: var(--o-red); }
  .result[data-kind='unknown'] { border-left-color: var(--selected, #926315); }
  .result p:first-child { margin-top: 0; }
  .result p:last-child { margin-bottom: 0; }
  .status { padding: 1rem 1.1rem; color: var(--o-muted); }
  .kernel-status { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .7rem; padding: .65rem 1.1rem; border-bottom: 1px solid var(--o-line); color: var(--o-muted); font-size: .8rem; }
  .status-copy { display: grid; }
  .status-message { grid-area: 1 / 1; visibility: hidden; margin: 0; }
  .status-message.is-visible { visibility: visible; }
  .kernel-retry { visibility: hidden; }
  .kernel-retry.is-visible { visibility: visible; }
  [data-orientation-ssr] { display: contents; }
  ::slotted(img) { display: block; width: 100%; height: auto; }
  ::slotted(p) { font-size: .84rem; }
  .error { border-left: 3px solid var(--o-red); background: var(--accent-soft, #f6e8e0); }
  .error strong { color: var(--o-red); }
  .footer { border-top: 1px solid var(--o-line); padding: .7rem 1.1rem; display: flex; flex-wrap: wrap; gap: .3rem .9rem; color: var(--o-muted); font-size: .75rem; }
  figure { margin: 0; min-width: 0; }
  svg { display: block; width: 100%; height: auto; overflow: hidden; }
  svg text { fill: var(--ink, #22262b); font: 13px var(--sans, sans-serif); }
  svg .axis-text { fill: var(--o-muted); font-size: 11px; }
  svg .grid-line { stroke: var(--chart-grid, #e9e4da); stroke-width: 1; }
  svg .axis { stroke: var(--o-muted); stroke-width: 1; }
  svg .point { cursor: grab; touch-action: none; }
  svg .point[aria-disabled='true'] { cursor: default; touch-action: auto; }
  svg .point:active { cursor: grabbing; }
  svg .point:focus-visible { outline: none; stroke: var(--o-accent); stroke-width: 4; }
  figcaption { font-size: .77rem; color: var(--o-muted); margin: .35rem 0 .2rem; }
  details { margin-top: .7rem; }
  summary { cursor: pointer; font-size: .85rem; color: var(--o-accent); }
  details[open] summary { margin-bottom: .5rem; }
  .table-wrap { overflow-x: auto; margin-top: .7rem; }
  table { width: 100%; border-collapse: collapse; font-size: .8rem; }
  caption { text-align: left; color: var(--o-muted); padding-block: .2rem .5rem; }
  th, td { text-align: left; vertical-align: top; border-bottom: 1px solid var(--o-line); padding: .45rem .4rem; }
  th { background: var(--o-soft); font-weight: 700; }
  td.number { font-family: var(--mono, monospace); overflow-wrap: anywhere; }
  .two-inputs { display: grid; grid-template-columns: 1fr 1fr; gap: .6rem; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  @media (max-width: 520px) { .heading, .body { padding: .8rem; } .footer { padding: .7rem .8rem; } h3 { font-size: 1.45rem; } .point-inputs { gap: .4rem; } }
  @media (prefers-reduced-motion: reduce) { * { scroll-behavior: auto; } }
  @media print { :host { break-inside: avoid; } button, input, select, .footer { display: none; } }
`;

class OrientationWidget extends LitElement {
  static properties = {
    kernel: { state: true },
    loadError: { state: true },
    inputError: { state: true },
    loading: { state: true },
  };
  static styles = commonStyles;

  constructor() {
    super();
    this.kernel = null;
    this.loadError = '';
    this.inputError = '';
    this.loading = false;
    this.staticKernel = null;
    this.staticState = null;
    this.instanceId = `orientation-${++instanceCount}`;
  }

  connectedCallback() {
    // Browsers without native DSD keep the ordinary image until this module
    // arrives. Adopt the inert template before upgrading, so a slow/failed
    // WASM request still leaves the complete static example in those browsers.
    if (!this.shadowRoot) {
      const template = this.querySelector(':scope > template[shadowrootmode="open"]');
      if (template) {
        this.attachShadow({ mode: 'open' }).append(template.content.cloneNode(true));
        template.remove();
      }
    }
    const snapshot = this.shadowRoot?.querySelector('script[data-orientation-snapshot]');
    if (snapshot && !this.staticKernel) {
      try { this.setSnapshot(parseSnapshot(snapshot.textContent)); }
      catch (error) { this.loadError = error.message; }
    }
    this.serverShell = this.shadowRoot?.querySelector('[data-orientation-ssr]');
    super.connectedCallback();
    if (!this.kernel && !this.loading) this.initialize();
  }

  setSnapshot(snapshot) {
    const state = stringifySnapshot(this.snapshotState());
    if (snapshot.state !== state) throw new Error('Исходный пример не соответствует версии компонента.');
    this.staticKernel = createSnapshotKernel(snapshot);
    this.staticState = state;
  }

  get displayKernel() {
    return this.kernel || (this.staticState === stringifySnapshot(this.snapshotState()) ? this.staticKernel : null);
  }

  get kernelState() { return this.kernel ? 'ready' : this.loadError ? 'error' : this.loading ? 'pending' : 'static'; }

  update(changedProperties) {
    // DSD is already visible before this module arrives. Replace its identical
    // initial tree and render Lit's interactive tree in one synchronous update;
    // never clear it in connectedCallback or wait for a second animation frame.
    let openDetails, focusedIndex = -1;
    if (this.serverShell) {
      openDetails = [...this.serverShell.querySelectorAll('details')].map(details => details.open);
      focusedIndex = [...this.serverShell.querySelectorAll('a, summary')].indexOf(this.shadowRoot.activeElement);
      this.serverShell.remove();
      this.serverShell = null;
      this.shadowRoot.querySelector('script[data-orientation-snapshot]')?.remove();
    }
    this.setAttribute('data-kernel-state', this.kernelState);
    this.setAttribute('aria-busy', String(this.loading));
    super.update(changedProperties);
    // Read-only disclosures and links work before JS. Keep an already opened
    // explanation and keyboard focus when attaching the interactive handlers.
    if (openDetails) [...this.renderRoot.querySelectorAll('details')].forEach((details, index) => { details.open = openDetails[index]; });
    if (focusedIndex >= 0) this.renderRoot.querySelectorAll('a, summary')[focusedIndex]?.focus({ preventScroll: true });
  }

  async initialize() {
    this.loading = true;
    this.loadError = '';
    try { this.kernel = await loadKernel(); }
    catch (error) { this.loadError = `${error.code ? `${error.code}: ` : ''}${error.message || error}`; }
    finally { this.loading = false; }
  }

  renderPending() {
    const state = this.kernelState;
    const messages = [
      ['static', 'Исходный пример рассчитан заранее. Для изменения данных нужен JavaScript.'],
      ['pending', 'Показан исходный пример. Загружается вычислительное ядро.'],
      ['ready', 'Ядро готово. Изменяйте координаты и проверяйте результат.'],
      ['error', 'Ядро недоступно. Сохранён исходный пример; изменение данных отключено.'],
    ];
    // All four phrases participate in this small grid's intrinsic sizing. Only
    // the current phrase is visible/read aloud, so even a failed request cannot
    // push the article down. No fixed height is guessed for the whole widget.
    return html`<div class="kernel-status" data-state=${state} role="status" aria-live="polite"><div class="status-copy">${messages.map(([name, message]) => html`<p class=${`status-message${state === name ? ' is-visible' : ''}`} aria-hidden=${String(state !== name)}>${message}</p>`)}</div><button class=${`kernel-retry${state === 'error' ? ' is-visible' : ''}`} ?disabled=${state !== 'error'} aria-hidden=${String(state !== 'error')} title=${this.loadError || 'Повторить загрузку вычислительного ядра'} @click=${this.initialize}>Повторить</button></div>`;
  }

  renderError() {
    return this.inputError ? html`<p class="result error" role="alert">${this.inputError}</p>` : nothing;
  }

  renderFooter() {
    return html`<footer class="footer"><span>Одно ядро Rust / WASM</span><a href=${assets('orientation-cases.json')} download>Тестовые векторы · JSON</a><a href=${assets('../downloads/orientation/rust-src.zip')} download>Исходники Rust · ZIP</a><a href=${assets('orientation-kernel.js')} download>Контракт и точный эталон · JS</a></footer>`;
  }
}

class TulomaOrientationLab extends OrientationWidget {
  static properties = {
    ...OrientationWidget.properties,
    points: { state: true }, factor: { state: true }, epsilon: { state: true }, delta: { state: true },
  };

  constructor() {
    super();
    this.points = [{ x: 1, y: 1 }, { x: 5, y: 3 }, { x: 2, y: 5 }];
    this.baseQ = { ...this.points[1] };
    this.factor = 1;
    this.epsilon = 1;
    this.delta = .35;
    this.dragging = null;
    this.dragView = null;
  }

  setPoints(points) {
    this.points = clonePoints(points);
    this.baseQ = { ...points[1] };
    this.factor = 1;
    this.inputError = '';
  }

  snapshotState() { return { points: this.points, factor: this.factor, epsilon: this.epsilon, delta: this.delta }; }

  setCoordinate(index, axis, value) {
    if (!Number.isFinite(value) || Math.abs(value) > 50) {
      this.inputError = 'Для этого геометрического рисунка координаты должны быть конечными числами от −50 до 50. Большие масштабы исследуются в численном микроскопе.';
      return;
    }
    const points = clonePoints(this.points);
    points[index][axis] = value;
    this.setPoints(points);
  }

  preset(name) {
    const [p, q] = this.points;
    const dx = q.x - p.x, dy = q.y - p.y;
    if (name === 'reset') this.setPoints([{ x: 1, y: 1 }, { x: 5, y: 3 }, { x: 2, y: 5 }]);
    if (name === 'swap') this.setPoints([q, p, this.points[2]]);
    if (name === 'collinear') this.setPoints([p, q, { x: p.x + .5 * dx, y: p.y + .5 * dy }]);
    if (name === 'extension') this.setPoints([p, q, { x: p.x + 1.5 * dx, y: p.y + 1.5 * dy }]);
    if (name === 'coincident') this.setPoints([p, p, this.points[2]]);
    if (name === 'tolerance') { this.setPoints([{ x: -3, y: 0 }, { x: 1, y: 0 }, { x: -1, y: .2 }]); this.epsilon = 1; this.delta = .35; }
  }

  stretch(value) {
    const p = this.points[0];
    const q = { x: p.x + value * (this.baseQ.x - p.x), y: p.y + value * (this.baseQ.y - p.y) };
    if (Math.abs(q.x) > 50 || Math.abs(q.y) > 50) { this.inputError = 'Для рисунка растянутый конец q должен остаться в пределах −50…50.'; return; }
    this.factor = value;
    this.points = [p, q, this.points[2]];
    this.inputError = '';
  }

  view() {
    if (this.dragView) return this.dragView;
    const xs = this.points.map(p => p.x), ys = this.points.map(p => p.y);
    const minX = Math.min(-4, ...xs) - 1.5, maxX = Math.max(4, ...xs) + 1.5;
    const minY = Math.min(-3, ...ys) - 1.5, maxY = Math.max(3, ...ys) + 1.5;
    const scale = Math.min(456 / (maxX - minX), 344 / (maxY - minY));
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    return { scale, cx, cy, x: x => 260 + scale * (x - cx), y: y => 207 - scale * (y - cy), world: (x, y) => ({ x: cx + (x - 260) / scale, y: cy - (y - 207) / scale }) };
  }

  beginDrag(event, index) {
    if (!this.kernel || event.button !== 0) return;
    this.dragging = { index, pointerId: event.pointerId };
    this.dragView = this.view();
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  moveDrag(event) {
    if (!this.kernel || !this.dragging || event.pointerId !== this.dragging.pointerId) return;
    const canvas = event.currentTarget;
    const ctm = canvas.getScreenCTM();
    if (!ctm) return;
    const pixel = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse());
    const point = this.dragView.world(pixel.x, pixel.y);
    const points = clonePoints(this.points);
    points[this.dragging.index] = { x: clamp(Math.round(point.x * 4) / 4, -50, 50), y: clamp(Math.round(point.y * 4) / 4, -50, 50) };
    this.setPoints(points);
  }

  endDrag() { this.dragging = null; this.dragView = null; this.requestUpdate(); }

  moveKeyboard(event, index) {
    const directions = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
    if (!this.kernel || !directions[event.key]) return;
    event.preventDefault();
    const amount = event.shiftKey ? 1 : .25;
    const [dx, dy] = directions[event.key];
    const points = clonePoints(this.points);
    points[index] = { x: clamp(points[index].x + amount * dx, -50, 50), y: clamp(points[index].y + amount * dy, -50, 50) };
    this.setPoints(points);
  }

  draw(result) {
    const v = this.view(), [p, q, r] = this.points;
    const X = v.x, Y = v.y;
    const dx = q.x - p.x, dy = q.y - p.y, length = Math.hypot(dx, dy);
    const ux = length ? dx / length : 1, uy = length ? dy / length : 0, nx = -uy, ny = ux;
    const large = 200 / Math.max(.1, v.scale) + 200;
    const pair = (x, y) => `${X(x)},${Y(y)}`;
    const far = t => ({ x: p.x + t * ux, y: p.y + t * uy });
    const a = far(-large), b = far(large);
    const plane = sign => `${pair(a.x, a.y)} ${pair(b.x, b.y)} ${pair(b.x + sign * nx * large, b.y + sign * ny * large)} ${pair(a.x + sign * nx * large, a.y + sign * ny * large)}`;
    const step = v.scale >= 25 ? 1 : v.scale >= 12 ? 2 : v.scale >= 5 ? 5 : 10;
    const left = v.world(30, 0).x, right = v.world(490, 0).x, bottom = v.world(0, 380).y, top = v.world(0, 32).y;
    const xticks = [], yticks = [];
    for (let x = Math.ceil(left / step) * step; x <= right; x += step) xticks.push(x);
    for (let y = Math.ceil(bottom / step) * step; y <= top; y += step) yticks.push(y);
    const color = result.sign > 0 ? 'var(--o-green)' : result.sign < 0 ? 'var(--o-red)' : 'var(--o-muted)';
    const id = this.instanceId;
    const axisY = clamp(Y(0), 40, 376), axisX = clamp(X(0), 36, 486);
    return svg`<svg viewBox="0 0 520 416" aria-label="Ориентация трёх точек в математических координатах" role="group" @pointermove=${this.moveDrag} @pointerup=${this.endDrag} @pointercancel=${this.endDrag}>
      <title>Положение r относительно p → q</title><desc>Ось x направлена вправо, y вверх. Точки можно перемещать мышью или стрелками клавиатуры; поля координат находятся ниже.</desc>
      <defs><clipPath id=${`${id}-clip`}><rect x="30" y="32" width="460" height="348" /></clipPath><marker id=${`${id}-arrow`} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="var(--o-blue)" /></marker><marker id=${`${id}-normal`} markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="var(--o-accent)" /></marker></defs>
      <g clip-path=${`url(#${id}-clip)`}>
        ${!result.degenerate ? svg`<polygon points=${plane(1)} fill="var(--o-green)" opacity=".075" /><polygon points=${plane(-1)} fill="var(--o-red)" opacity=".055" />` : nothing}
        ${xticks.map(x => svg`<line class="grid-line" x1=${X(x)} y1="32" x2=${X(x)} y2="380" />`)}
        ${yticks.map(y => svg`<line class="grid-line" x1="30" y1=${Y(y)} x2="490" y2=${Y(y)} />`)}
        <line class="axis" x1="30" y1=${Y(0)} x2="490" y2=${Y(0)} /><line class="axis" x1=${X(0)} y1="32" x2=${X(0)} y2="380" />
        ${!result.degenerate ? svg`<polygon points=${this.points.map(point => pair(point.x, point.y)).join(' ')} fill=${color} opacity=".14" /><line x1=${X(a.x)} y1=${Y(a.y)} x2=${X(b.x)} y2=${Y(b.y)} stroke="var(--o-muted)" stroke-dasharray="5 5" stroke-width="1.2" /><line x1=${X(p.x)} y1=${Y(p.y)} x2=${X(q.x)} y2=${Y(q.y)} stroke="var(--o-blue)" stroke-width="2.5" marker-end=${`url(#${id}-arrow)`} /><line x1=${X(p.x)} y1=${Y(p.y)} x2=${X(p.x + nx * 2)} y2=${Y(p.y + ny * 2)} stroke="var(--o-accent)" stroke-width="1.8" marker-end=${`url(#${id}-normal)`} /><text x=${X(p.x + nx * 2) + 8} y=${Y(p.y + ny * 2) - 5} style="fill:var(--o-accent)">n</text>` : nothing}
        <line x1=${X(p.x)} y1=${Y(p.y)} x2=${X(r.x)} y2=${Y(r.y)} stroke=${color} stroke-dasharray="4 4" />
      </g>
      ${xticks.filter(x => x !== 0).map(x => svg`<text class="axis-text" x=${X(x)} y=${axisY + 14} text-anchor="middle">${x}</text>`)}
      ${yticks.filter(y => y !== 0).map(y => svg`<text class="axis-text" x=${axisX - 7} y=${Y(y) + 4} text-anchor="end">${y}</text>`)}
      <text x="497" y=${axisY - 7}>x</text><text x=${axisX + 8} y="25">y ↑</text>
      ${this.points.map((point, index) => svg`<circle class="point" cx=${X(point.x)} cy=${Y(point.y)} r="9" fill=${index === 2 ? color : 'var(--o-blue)'} stroke="white" stroke-width="2" tabindex=${this.kernel ? 0 : -1} role="button" aria-disabled=${String(!this.kernel)} aria-label=${`Точка ${pointNames[index]}: x ${point.x}, y ${point.y}. Стрелки перемещают на 0,25; Shift и стрелки — на 1.`} @pointerdown=${event => this.beginDrag(event, index)} @keydown=${event => this.moveKeyboard(event, index)} /><text x=${X(point.x) + (index === 0 ? -13 : 13)} y=${Y(point.y) + (index === 0 ? 20 : -10)} text-anchor=${index === 0 ? 'end' : 'start'}>${pointNames[index]}</text>`)}
      ${result.degenerate ? svg`<text x="260" y="407" text-anchor="middle" style="fill:var(--o-muted);font-size:12px">При p = q направление и полуплоскости не заданы</text>` : svg`<text x="30" y="407" style="fill:var(--o-green);font-size:12px">+ левая полуплоскость</text><text x="490" y="407" text-anchor="end" style="fill:var(--o-red);font-size:12px">− правая полуплоскость</text>`}
    </svg>`;
  }

  render() {
    let result;
    if (this.displayKernel) { try { result = this.displayKernel.evaluate(...this.points); } catch (error) { return html`<div class="shell"><p class="status error" role="alert">${error.message}</p></div>`; } }
    const nearD = result?.detApprox != null && Math.abs(result.detApprox) <= this.epsilon;
    const nearDistance = result?.signedDistance != null && Math.abs(result.signedDistance) <= this.delta;
    return html`<section class="shell" aria-label="Лаборатория ориентации">
      <header class="heading"><span class="eyebrow">Опыт 01 · Геометрия</span><h3>Где находится точка?</h3><p class="intro">Перемещайте точки и наблюдайте за знаком. В модели y направлена вверх; экранное отражение применяется только к рисунку.</p></header>
      ${this.renderPending()}
      ${result ? html`<fieldset class="body" ?disabled=${!this.kernel}>
        <figure>${this.draw(result)}<figcaption>Обе оси имеют одинаковый масштаб. Стрелка n показывает направление левой нормали; её длина условная. Перетаскивание и стрелки дают шаг ¼; числовые поля допускают другие значения.</figcaption></figure>
        <div class="metrics" aria-live="polite" aria-atomic="true"><div class="metric"><span class="metric-label">Положение r</span><strong>${result.degenerate ? 'Нет направления' : sideName(result.sign)}</strong></div><div class="metric"><span class="metric-label">Детерминант D ≈</span><strong class="number">${fmt(result.detApprox)}</strong></div><div class="metric"><span class="metric-label">Площадь |D| / 2 ≈</span><strong class="number">${fmt(result.areaApprox == null ? null : Math.abs(result.areaApprox))}</strong></div><div class="metric"><span class="metric-label">Расстояние со знаком ≈</span><strong class="number">${result.degenerate ? 'не определено' : fmt(result.signedDistance)}</strong></div></div>
        <div class="result" data-kind=${result.degenerate ? 'unknown' : result.sign > 0 ? 'positive' : result.sign < 0 ? 'negative' : 'zero'}>${result.degenerate ? html`<strong>p = q: направленная прямая не задана.</strong> Определитель тройки равен нулю, но «слева» и «справа» здесь не определены.` : result.sign === 0 ? html`<strong>Коллинеарность.</strong> ${result.onSegment ? 'Точка r принадлежит замкнутому отрезку pq.' : 'Точка r находится на продолжении, вне отрезка pq.'}` : html`<strong>Знак ${signText(result.sign)} подтверждён.</strong> ${pathName(result.path)}. Длины и площади показаны приближённо; классификация использует точный знак сохранённых координат.`}</div>
        <div class="grid rule"><div class="controls"><h4>Координаты</h4><div class="point-inputs">${this.points.map((point, index) => html`<span class="point-name">${pointNames[index]}</span>${['x', 'y'].map(axis => html`<label><span>${pointNames[index]}.${axis}</span><input type="number" min="-50" max="50" step="any" .value=${String(point[axis])} @change=${event => this.setCoordinate(index, axis, event.target.valueAsNumber)} /></label>`)}`)}</div></div><div class="controls"><h4>Проверьте особые случаи</h4><div class="row"><button @click=${() => this.preset('swap')}>Поменять p и q</button><button @click=${() => this.preset('collinear')}>Построить середину</button><button @click=${() => this.preset('extension')}>Продлить до t = 1,5</button><button @click=${() => this.preset('coincident')}>Совместить p и q</button><button @click=${() => this.preset('reset')}>Исходный пример</button></div><p class="note">Ноль не сообщает, находится ли точка между концами. Принадлежность отрезку проверяется отдельно. На произвольных дробных входах построение середины или продолжения может округлиться; показан знак сохранённых координат.</p></div></div>
        <fieldset><legend>Два разных смысла «почти на прямой»</legend><div class="row spread"><button @click=${() => this.preset('tolerance')}>Начать опыт с допусками</button><span class="small muted">Единицы длины условные</span></div><label class="rule"><span>Растянуть pq, сохраняя направление: ×${fmt(this.factor)}</span><input type="range" min="0.5" max="4" step="0.5" .value=${String(this.factor)} ?disabled=${result.degenerate} @input=${event => this.stretch(event.target.valueAsNumber)} /></label><div class="two-inputs"><label><span>Порог ε для |D|, ед.²</span><input type="number" min="0" max="100" step="any" .value=${String(this.epsilon)} @change=${event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0) this.epsilon = value; }} /></label><label><span>Допуск δ к расстоянию, ед.</span><input type="number" min="0" max="100" step="any" .value=${String(this.delta)} @change=${event => { const value = event.target.valueAsNumber; if (Number.isFinite(value) && value >= 0) this.delta = value; }} /></label></div><p class="small"><strong>|D| ≤ ε:</strong> ${result.degenerate ? 'не применяем' : nearD ? 'попадает в порог' : 'вне порога'}. <strong>|d| ≤ δ:</strong> ${result.degenerate ? 'не определено' : nearDistance ? 'в полосе допуска' : 'вне полосы'}.</p><p class="note">При растяжении pq детерминант меняется вместе с длиной основания; расстояние до той же прямой сохраняется в точной геометрии. Эти приближённые сравнения иллюстрируют геометрический допуск и не заменяют предикат ориентации.</p></fieldset>
        ${this.renderError()}
      </fieldset>${this.renderFooter()}` : nothing}
    </section>`;
  }
}

const permutations = [
  { key: 'pqr', order: [0, 1, 2], label: 'p, q, r · исходный порядок' },
  { key: 'qrp', order: [1, 2, 0], label: 'q, r, p · циклический сдвиг' },
  { key: 'rpq', order: [2, 0, 1], label: 'r, p, q · циклический сдвиг' },
  { key: 'qpr', order: [1, 0, 2], label: 'q, p, r · перестановка p ↔ q' },
  { key: 'prq', order: [0, 2, 1], label: 'p, r, q · перестановка q ↔ r' },
  { key: 'rqp', order: [2, 1, 0], label: 'r, q, p · перестановка p ↔ r' },
];
const numericalPresets = [
  ['integer', 'Целые: D = 1'], ['normalized', 'Тот же пример после деления на n'],
  ['fma', 'Одна FMA: точный ноль превращается в −2'],
  ['construction', 'Округлённое пересечение: 1/3'], ['magnitude', 'Правильный знак и неточная площадь'],
  ['underflow', 'Потеря порядка: 10⁻²⁰⁰'], ['lost-input', 'Потерянные координаты: 2⁵³ + 1'],
];

class TulomaNumericsLab extends OrientationWidget {
  static properties = {
    ...OrientationWidget.properties,
    presetName: { state: true }, exponent: { state: true }, permutation: { state: true },
    basePoints: { state: true }, ulpCount: { state: true },
  };

  constructor() {
    super();
    this.presetName = 'integer'; this.exponent = 27; this.permutation = 'pqr'; this.ulpCount = 0;
    this.basePoints = this.makePoints();
  }

  makePoints() {
    const n = 2 ** this.exponent;
    switch (this.presetName) {
      case 'normalized': return [{ x: 0, y: 0 }, { x: 1, y: 1 - 1 / n }, { x: 1 + 1 / n, y: 1 }];
      case 'fma': { const m = 2 ** 27; return [{ x: 0, y: 0 }, { x: m + 1, y: m - 1 }, { x: 2 * (m + 1), y: 2 * (m - 1) }]; }
      case 'construction': return [{ x: 0, y: 0 }, { x: 1, y: 3 }, { x: 1 / 3, y: 1 }];
      case 'magnitude': return [{ x: 0, y: 0 }, { x: 2 ** 27, y: 2 ** 27 + 1 }, { x: 1 - 2 ** 27, y: 1 - 2 ** 27 }];
      case 'underflow': return [{ x: 0, y: 0 }, { x: 1e-200, y: 0 }, { x: 0, y: 1e-200 }];
      case 'lost-input': { const t = 2 ** 53; return [{ x: t, y: t }, { x: t + 1, y: t }, { x: t, y: t + 1 }]; }
      default: return [{ x: 0, y: 0 }, { x: n, y: n - 1 }, { x: n + 1, y: n }];
    }
  }

  snapshotState() { return { presetName: this.presetName, exponent: this.exponent, permutation: this.permutation, basePoints: this.basePoints, ulpCount: this.ulpCount }; }

  selectPreset(name) { this.presetName = name; this.basePoints = this.makePoints(); this.ulpCount = 0; this.permutation = 'pqr'; this.inputError = ''; }
  setExponent(value) { this.exponent = value; this.basePoints = this.makePoints(); this.ulpCount = 0; this.inputError = ''; }
  orderedPoints() { return permutations.find(item => item.key === this.permutation).order.map(index => this.basePoints[index]); }

  ulp(axis, direction) {
    const index = permutations.find(item => item.key === this.permutation).order[2];
    const points = clonePoints(this.basePoints);
    const value = direction > 0 ? nextUp(points[index][axis]) : nextDown(points[index][axis]);
    if (!Number.isFinite(value)) { this.inputError = 'Следующий шаг вышел бы за конечный диапазон binary64.'; return; }
    points[index][axis] = value;
    this.basePoints = points;
    this.ulpCount++;
    this.inputError = '';
  }

  explanation() {
    if (this.ulpCount) return html`К исходным данным применено ${this.ulpCount} шагов к соседним представимым числам. Эталон ниже пересчитан для фактически сохранённых координат.`;
    switch (this.presetName) {
      case 'integer': return html`n = 2<sup>${this.exponent}</sup> = ${integerFormat.format(2 ** this.exponent)}. Исходные целые координаты точны в binary64. Для исходного порядка D = n² − (n − 1)(n + 1) = 1. При n = 2²⁷ округление произведений уничтожает разность.`;
      case 'normalized': return html`Все координаты предыдущего примера поделены на n = 2<sup>${this.exponent}</sup>. В исходном порядке D = 2<sup>−${2 * this.exponent}</sup>. Масштабирование не устранило близость произведений; малый размер сам по себе не делает расчёт надёжным.`;
      case 'fma': return html`При n = 2²⁷ заданы p = (0, 0), q = (n + 1, n − 1), r = 2q. Все входные координаты точны, точки коллинеарны и D = 0. В исходном порядке наивная формула даёт 0, а одна FMA — −2: второе произведение уже округлилось, и симметрия ошибок нарушилась. Замена одной операции на FMA не гарантирует правильный знак.`;
      case 'construction': return html`Идеальное пересечение y = 3x с y = 1 — точка (1/3, 1). binary64 хранит другое рациональное число. Для исходного порядка точный D сохранённой тройки равен 2⁻⁵⁴, тогда как D идеального построения равен нулю. Предикат не восстанавливает потерянную инцидентность.`;
      case 'magnitude': return html`При n = 2²⁷ заданы p = (0, 0), q = (n, n + 1), r = (1 − n, 1 − n). Для исходного порядка точный D = n − 1 = 134217727, а carrier robust равен 134217728. Знак верен, но даже представимость точного D в binary64 не превращает carrier в точную площадь.`;
      case 'underflow': return html`Обе ненулевые координаты порядка 10⁻²⁰⁰. Точный определитель сохранённых двоичных чисел положителен, но его приближение binary64 обнуляется. За границами поддерживаемого фильтра ядро переходит к точному fallback.`;
      case 'lost-input': return html`Намеревались задать (t, t), (t + 1, t), (t, t + 1) при t = 2⁵³. Уже ввод в binary64 округлил все три точки к (t, t). Точный предикат сохранённых данных возвращает ноль. Информацию нужно сохранять до преобразования координат.`;
      default: return nothing;
    }
  }

  compareRow(name, value, exactSign, hint) {
    const actual = numberSign(value);
    const match = actual === exactSign;
    return html`<tr><th scope="row">${name}<div class="small muted" style="font-weight:400">${hint}</div></th><td class="number">${fmt(value, true)}</td><td>${actual === null ? 'нет знака' : signText(actual)}</td><td>${match ? 'Совпадает' : 'Расхождение'}</td></tr>`;
  }

  localMap(points) {
    const key = points.flatMap(point => [point.x, point.y]).join('|');
    if (this.mapCache?.key === key && this.mapCache.kernel === this.displayKernel) return this.mapCache;
    const neighbors = value => {
      const values = [value];
      for (let i = 0; i < 4; i++) values.unshift(nextDown(values[0]));
      for (let i = 0; i < 4; i++) values.push(nextUp(values[values.length - 1]));
      return values;
    };
    const xs = neighbors(points[2].x), ys = neighbors(points[2].y), cells = [];
    let mismatch = 0;
    for (let row = 0; row < 9; row++) for (let column = 0; column < 9; column++) {
      const x = xs[column], y = ys[8 - row];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const value = this.displayKernel.evaluate(points[0], points[1], { x, y });
      const naive = numberSign(value.naive);
      if (naive !== value.sign) mismatch++;
      cells.push({ row, column, naive, exact: value.sign });
    }
    this.mapCache = { key, cells, mismatch, kernel: this.displayKernel };
    return this.mapCache;
  }

  drawMap(map) {
    const color = sign => sign === null ? 'var(--selected,#926315)' : sign > 0 ? 'var(--o-green)' : sign < 0 ? 'var(--o-red)' : 'var(--o-soft)';
    const symbol = sign => sign === null ? '?' : sign > 0 ? '+' : sign < 0 ? '−' : '0';
    return svg`<svg viewBox="0 0 500 210" role="img" aria-label=${`Окрестность последнего аргумента, 9 на 9 соседних двоичных чисел. Наивная формула расходится с точным знаком в ${map.mismatch} из ${map.cells.length} точек.`}>
      <title>Локальная карта знаков: каждый шаг равен одному соседнему binary64</title>
      ${['naive', 'exact'].map((kind, index) => svg`<g transform=${`translate(${index ? 293 : 59} 38)`}>
        <text x="63" y="-17" text-anchor="middle" style="font-size:13px">${index ? 'Точный знак' : 'Наивная формула'}</text>
        ${map.cells.map(cell => svg`<rect x=${cell.column * 14} y=${cell.row * 14} width="14" height="14" fill=${color(cell[kind])} stroke="white" stroke-width=".5" /><text x=${cell.column * 14 + 7} y=${cell.row * 14 + 10} text-anchor="middle" style=${`font-size:10px;fill:${cell[kind] === 0 ? 'var(--o-muted)' : 'white'}`}>${symbol(cell[kind])}</text>`)}
        <rect x="56" y="56" width="14" height="14" fill="none" stroke="var(--ink,#22262b)" stroke-width="2" />
        <text x="0" y="145" class="axis-text">−4 ULP</text><text x="126" y="145" text-anchor="end" class="axis-text">+4 ULP → x</text><text x="-9" y="0" text-anchor="end" class="axis-text">y ↑</text>
      </g>`)}
      <text x="250" y="202" text-anchor="middle" style="font-size:12px;fill:var(--o-muted)">В центре — текущий последний аргумент. Чёрная рамка отмечает его знак.</text>
    </svg>`;
  }

  render() {
    let result, points = this.orderedPoints(), evaluationError = '';
    if (this.displayKernel) { try { result = this.displayKernel.evaluate(...points); } catch (error) { evaluationError = `${error.code || 'Ошибка'}: ${error.message}`; } }
    const naiveMatches = result && numberSign(result.naive) === result.sign;
    const map = result ? this.localMap(points) : null;
    return html`<section class="shell" aria-label="Численный микроскоп orient2d">
      <header class="heading"><span class="eyebrow">Опыт 02 · Численный микроскоп</span><h3>Когда формула теряет знак</h3><p class="intro">Эталон вычисляет точную дробь для входных binary64. Сравнение включает наивную арифметику, одну FMA и реальный путь надёжного ядра.</p></header>
      ${this.renderPending()}
      ${this.displayKernel ? html`<fieldset class="body" ?disabled=${!this.kernel}>
        <label><span>Сценарий</span><select aria-label="Сценарий" .value=${this.presetName} @change=${event => this.selectPreset(event.target.value)}>${numericalPresets.map(([key, name]) => html`<option value=${key}>${name}</option>`)}</select></label>
        ${['integer', 'normalized'].includes(this.presetName) ? html`<label class="rule"><span>Показатель k: ${this.exponent} · n = 2ᵏ</span><input type="range" min="25" max="30" step="1" .value=${String(this.exponent)} @input=${event => this.setExponent(event.target.valueAsNumber)} /></label>` : nothing}
        <p class="note">${this.explanation()}</p>
        <div class="grid rule"><label><span>Порядок аргументов</span><select aria-label="Порядок аргументов" .value=${this.permutation} @change=${event => { this.permutation = event.target.value; this.inputError = ''; }}>${permutations.map(item => html`<option value=${item.key}>${item.label}</option>`)}</select></label><div><span class="small muted">Один ULP последнего аргумента</span><div class="row" style="margin-top:.3rem"><button @click=${() => this.ulp('x', -1)} aria-label="Уменьшить x последнего аргумента на один ULP">x − ULP</button><button @click=${() => this.ulp('x', 1)} aria-label="Увеличить x последнего аргумента на один ULP">x + ULP</button><button @click=${() => this.ulp('y', -1)} aria-label="Уменьшить y последнего аргумента на один ULP">y − ULP</button><button @click=${() => this.ulp('y', 1)} aria-label="Увеличить y последнего аргумента на один ULP">y + ULP</button><button @click=${() => this.selectPreset(this.presetName)}>Сбросить</button></div></div></div>
        ${result ? html`
          <div class="result" data-kind=${naiveMatches ? 'positive' : 'mismatch'} role="status" aria-live="polite" aria-atomic="true"><strong>${naiveMatches ? 'В этом случае наивный знак совпал с точным.' : 'Наивный знак расходится с точным.'}</strong><p>Точный знак: <strong>${signText(result.sign)}</strong>. ${result.degenerate ? 'Первые два аргумента совпадают; направленной прямой нет.' : `Точка ${sideName(result.sign).toLowerCase()}.`} Ядро: <strong>${pathName(result.path)}</strong>.</p></div>
          <div class="table-wrap"><table><caption>Знак, полученный каждым способом; «совпадает» относится только к текущему входу.</caption><thead><tr><th scope="col">Вычисление</th><th scope="col">Число binary64</th><th scope="col">Знак</th><th scope="col">С точным эталоном</th></tr></thead><tbody>${this.compareRow('Наивная формула', result.naive, result.sign, 'отдельные округления')}${typeof result.fma === 'number' ? this.compareRow('Одна FMA', result.fma, result.sign, 'второе произведение уже округлено') : nothing}<tr><th scope="row">Надёжный предикат<div class="small muted" style="font-weight:400">${pathName(result.path)}</div></th><td class="number">${result.value === null ? 'carrier не возвращается' : fmt(result.value, true)}</td><td>${signText(result.sign)}</td><td>Подтверждён</td></tr></tbody></table></div>
          <figure class="rule">${this.drawMap(map)}<figcaption>Сетка соседних представимых binary64, а не равномерная десятичная сетка: расстояния между соседями могут отличаться у границы порядка. Знаки обозначены и цветом, и символами. Расхождений: <strong>${map.mismatch} из ${map.cells.length}</strong>.</figcaption></figure>
          ${result.naiveProducts ? html`<details><summary>Произведения до вычитания</summary><p class="small">(qₓ − pₓ)(rᵧ − pᵧ) → <code>${fmt(result.naiveProducts.left, true)}</code></p><p class="small">(qᵧ − pᵧ)(rₓ − pₓ) → <code>${fmt(result.naiveProducts.right, true)}</code></p><p class="note">Это уже округлённые произведения Rust binary64. Их равенство не означает равенства точных произведений.</p></details>` : nothing}
          <div class="rule"><h4>Точный D сохранённых координат</h4><p class="exact" aria-label="Точный детерминант как рациональное число">${rationalText(result.exact)}</p><p class="note">Дробь получена из двоичного представления чисел, без повторного разбора десятичной строки. Для перестановки двух аргументов знак меняется; циклический сдвиг сохраняет знак в точной арифметике.</p></div>
          <details><summary>Сохранённые входы и числовые значения</summary><div class="table-wrap"><table><caption>17 значащих десятичных цифр однозначно идентифицируют эти binary64; это не исходные рациональные числа до округления.</caption><thead><tr><th>Аргумент</th><th>x</th><th>y</th></tr></thead><tbody>${points.map((point, index) => html`<tr><th scope="row">${index + 1}: ${this.permutation[index]}</th><td class="number">${fmt(point.x, true)}</td><td class="number">${fmt(point.y, true)}</td></tr>`)}</tbody></table></div><p class="small">D ≈ <code>${fmt(result.detApprox, true)}</code>; площадь ≈ <code>${fmt(result.areaApprox == null ? null : Math.abs(result.areaApprox), true)}</code>. Эти приближения могут округлиться к нулю или оказаться вне диапазона, хотя знак существует.</p><p class="small">Значение <code>robust::orient2d</code> служит носителем знака. Оно не обещает точного D. Вне численного профиля carrier отсутствует, а точная классификация получается через fallback.</p></details>
        ` : html`<p class="result error" role="alert">${evaluationError}</p>`}
        ${this.renderError()}
      </fieldset>${this.renderFooter()}` : nothing}
    </section>`;
  }
}

class TulomaLosOrientation extends OrientationWidget {
  static properties = {
    ...OrientationWidget.properties,
    peakX: { state: true }, peakH: { state: true }, touchBlocks: { state: true }, unknown: { state: true },
  };

  constructor() {
    super();
    this.peakX = 40; this.peakH = 12; this.touchBlocks = true; this.unknown = false;
    this.observer = { x: 0, y: 2 }; this.target = { x: 80, y: 10 };
    this.draggingPeak = null;
  }

  terrain() { return [{ x: -20, y: 0 }, { x: 0, y: 0 }, { x: this.peakX, y: this.peakH }, { x: 120, y: 0 }]; }
  snapshotState() { return { peakX: this.peakX, peakH: this.peakH, touchBlocks: this.touchBlocks, unknown: this.unknown, observer: this.observer, target: this.target }; }
  losHeight(x) { return 2 + .1 * x; }

  setPreset(name) {
    this.unknown = false;
    if (name === 'blocked') { this.peakX = 40; this.peakH = 12; }
    if (name === 'clear') { this.peakX = 40; this.peakH = 4; }
    if (name === 'touch') { this.peakX = 40; this.peakH = 6; }
    if (name === 'behind') { this.peakX = 100; this.peakH = 12.25; }
    if (name === 'crossing') { this.peakX = 100; this.peakH = 14; }
  }

  // At an interior clipping boundary, do not construct an intersection point
  // and feed rounded coordinates into the predicate. Instead query the exact
  // original terrain segment with A or B and reverse the orientation sign.
  evaluateProfile() {
    const points = this.terrain(), a = this.observer, b = this.target;
    const candidates = points.filter(p => p.x >= a.x && p.x <= b.x).map(point => {
      const result = this.displayKernel.evaluate(a, b, point);
      return { x: point.x, sign: result.sign, gap: result.verticalGap, type: 'Узел профиля', path: result.path };
    });
    for (const endpoint of [a, b]) {
      if (points.some(point => point.x === endpoint.x)) continue;
      const index = points.findIndex((point, i) => i + 1 < points.length && point.x < endpoint.x && points[i + 1].x > endpoint.x);
      if (index < 0) continue;
      const result = this.displayKernel.evaluate(points[index], points[index + 1], endpoint);
      candidates.push({ x: endpoint.x, sign: -result.sign, gap: result.verticalGap === null ? null : -result.verticalGap, type: 'Обрезка у границы AB', path: result.path });
    }
    candidates.sort((l, r) => l.x - r.x);
    const above = candidates.some(point => point.sign > 0), touching = candidates.some(point => point.sign === 0);
    return { candidates, above, touching, status: this.unknown ? 'unknown' : above || (touching && this.touchBlocks) ? 'blocked' : 'clear' };
  }

  beginPeak(event) {
    if (!this.kernel || event.button !== 0) return;
    this.draggingPeak = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  movePeak(event) {
    if (!this.kernel || this.draggingPeak !== event.pointerId) return;
    const matrix = event.currentTarget.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    this.peakX = clamp(Math.round((point.x - 90) / 3), 10, 110);
    this.peakH = clamp(Math.round((264 - point.y) / 10 * 4) / 4, 0, 20);
  }

  peakKey(event) {
    if (!this.kernel || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'ArrowLeft') this.peakX = clamp(this.peakX - (event.shiftKey ? 10 : 1), 10, 110);
    if (event.key === 'ArrowRight') this.peakX = clamp(this.peakX + (event.shiftKey ? 10 : 1), 10, 110);
    if (event.key === 'ArrowUp') this.peakH = clamp(this.peakH + (event.shiftKey ? 1 : .25), 0, 20);
    if (event.key === 'ArrowDown') this.peakH = clamp(this.peakH - (event.shiftKey ? 1 : .25), 0, 20);
  }

  drawProfile() {
    const X = s => 90 + 3 * s, Y = h => 264 - 10 * h;
    const points = this.terrain(), id = this.instanceId;
    const terrainPath = points.map((point, index) => `${index ? 'L' : 'M'}${X(point.x)} ${Y(point.y)}`).join(' ');
    return svg`<svg viewBox="0 0 490 320" role="group" aria-label="Плоский профиль рельефа и конечный отрезок видимости AB" @pointermove=${this.movePeak} @pointerup=${() => { this.draggingPeak = null; }} @pointercancel=${() => { this.draggingPeak = null; }}>
      <title>LOS на кусочно-линейном профиле</title><desc>Наблюдатель A в (0,2), цель B в (80,10). Вершина рельефа перемещается мышью, стрелками или ползунками. Рельеф за целью не проверяется, но пересекающий границу участок обрезается.</desc>
      <defs><clipPath id=${`${id}-ab`}><rect x=${X(0)} y="35" width=${X(80) - X(0)} height="230" /></clipPath><pattern id=${`${id}-unknown`} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(35)"><line x1="0" y1="0" x2="0" y2="7" stroke="var(--selected,#926315)" opacity=".3" stroke-width="2" /></pattern></defs>
      <rect x=${X(0)} y="35" width=${X(80) - X(0)} height="229" fill="var(--o-blue)" opacity=".04" />
      ${[0, 5, 10, 15, 20].map(h => svg`<line class="grid-line" x1="30" y1=${Y(h)} x2="450" y2=${Y(h)} /><text class="axis-text" x="23" y=${Y(h) + 4} text-anchor="end">${h}</text>`)}
      ${[-20, 0, 20, 40, 60, 80, 100, 120].map(s => svg`<line class="grid-line" x1=${X(s)} y1="35" x2=${X(s)} y2="264" /><text class="axis-text" x=${X(s)} y="283" text-anchor="middle">${s}</text>`)}
      <path d=${`${terrainPath} L${X(120)} ${Y(0)} L${X(-20)} ${Y(0)}Z`} fill="var(--chart-fill,#ede8dd)" />
      <path d=${terrainPath} fill="none" stroke="var(--o-muted)" stroke-width="1.6" stroke-dasharray="4 4" />
      <path d=${terrainPath} fill="none" stroke="var(--ink,#22262b)" stroke-width="2.4" clip-path=${`url(#${id}-ab)`} />
      <line x1=${X(-20)} y1=${Y(this.losHeight(-20))} x2=${X(120)} y2=${Y(this.losHeight(120))} stroke="var(--o-blue)" stroke-width="1.2" stroke-dasharray="5 5" />
      <line x1=${X(0)} y1=${Y(this.observer.y)} x2=${X(80)} y2=${Y(this.target.y)} stroke="var(--o-blue)" stroke-width="3" />
      <line x1=${X(80)} y1="35" x2=${X(80)} y2="264" stroke="var(--o-accent)" stroke-width="1.2" stroke-dasharray="3 4" />
      <text x=${X(80) + 7} y="48" style="font-size:11px;fill:var(--o-accent)">граница B</text>
      <line x1=${X(this.peakX)} y1=${Y(this.peakH)} x2=${X(this.peakX)} y2=${Y(this.losHeight(this.peakX))} stroke="var(--o-accent)" stroke-width="1.7" />
      ${this.unknown ? svg`<rect x=${X(30)} y="35" width=${X(55) - X(30)} height="229" fill="var(--o-panel)" opacity=".82" /><rect x=${X(30)} y="35" width=${X(55) - X(30)} height="229" fill=${`url(#${id}-unknown)`} /><text x=${X(42.5)} y="70" text-anchor="middle" style="font-size:11px">NoData</text>` : nothing}
      <circle cx=${X(0)} cy=${Y(this.observer.y)} r="5" fill="var(--o-blue)" /><text x=${X(0) - 11} y=${Y(this.observer.y) - 11}>A</text>
      <circle cx=${X(80)} cy=${Y(this.target.y)} r="5" fill="var(--o-blue)" /><text x=${X(80) + 8} y=${Y(this.target.y) - 8}>B</text>
      <circle class="point" cx=${X(this.peakX)} cy=${Y(this.peakH)} r="8" fill="var(--o-accent)" stroke="white" stroke-width="2" tabindex=${this.kernel ? 0 : -1} role="button" aria-disabled=${String(!this.kernel)} aria-label=${`Вершина P: дальность ${this.peakX} м, высота ${this.peakH} м. Стрелки меняют координаты.`} @pointerdown=${this.beginPeak} @keydown=${this.peakKey} /><text x=${X(this.peakX) + 12} y=${Y(this.peakH) - 10}>P</text>
      <text x="31" y="22">h, м</text><text x="450" y="310" text-anchor="end">s, м →</text><text x="90" y="310" style="font-size:11px;fill:var(--o-muted)">Вертикальный масштаб увеличен</text>
    </svg>`;
  }

  render() {
    let peakResult, profile, error = '';
    if (this.displayKernel) { try { peakResult = this.displayKernel.evaluate(this.observer, this.target, { x: this.peakX, y: this.peakH }); profile = this.evaluateProfile(); } catch (failure) { error = failure.message; } }
    const within = this.peakX <= 80;
    return html`<section class="shell" aria-label="Ориентация и плоская модель видимости">
      <header class="heading"><span class="eyebrow">Опыт 03 · Применение</span><h3>Вершина выше линии видимости?</h3><p class="intro">Плоский профиль (s, h), обе координаты в метрах. A = (0, 2), B = (80, 10). Поверхность заполнена снизу; проверяется замкнутый отрезок AB.</p></header>
      ${this.renderPending()}
      ${profile && peakResult ? html`<fieldset class="body" ?disabled=${!this.kernel}><figure>${this.drawProfile()}<figcaption>Сплошная часть рельефа принадлежит интервалу AB. Пунктир за границами не включается в проверку. Подпись расстояния относится к математическому профилю, без экранного увеличения высот.</figcaption></figure>
        <div class="row rule"><button @click=${() => this.setPreset('blocked')}>Преграда</button><button @click=${() => this.setPreset('clear')}>Просвет</button><button @click=${() => this.setPreset('touch')}>Касание</button><button @click=${() => this.setPreset('behind')}>Вершина за целью</button><button @click=${() => this.setPreset('crossing')}>Склон пересекает границу</button></div>
        <div class="grid rule"><label><span>Дальность вершины P: ${fmt(this.peakX)} м</span><input type="range" min="10" max="110" step="1" .value=${String(this.peakX)} @input=${event => { this.peakX = event.target.valueAsNumber; }} /></label><label><span>Высота вершины P: ${fmt(this.peakH)} м</span><input type="range" min="0" max="20" step="0.25" .value=${String(this.peakH)} @input=${event => { this.peakH = event.target.valueAsNumber; }} /></label></div>
        <div class="metrics"><div class="metric"><span class="metric-label">Ориентация A, B, P</span><strong>${signText(peakResult.sign)}</strong></div><div class="metric"><span class="metric-label">P выше прямой на ≈, м</span><strong class="number">${fmt(peakResult.verticalGap)}</strong></div><div class="metric"><span class="metric-label">Перпендикулярное d ≈, м</span><strong class="number">${fmt(peakResult.signedDistance)}</strong></div></div>
        <p class="note">${within ? 'P находится в интервале AB. Положительный знак означает, что вершина выше прямой LOS.' : 'P находится за целью. Её знак относительно продолжения LOS сам по себе не определяет видимость. Пересекающий s = 80 участок профиля всё равно проверяется у границы.'}</p>
        <div class="row rule"><label class="inline"><input type="checkbox" .checked=${this.touchBlocks} @change=${event => { this.touchBlocks = event.target.checked; }} /><span>Касание поверхности блокирует LOS</span></label><label class="inline"><input type="checkbox" .checked=${this.unknown} @change=${event => { this.unknown = event.target.checked; }} /><span>Нет данных на 30–55 м</span></label></div>
        <div class="result" data-kind=${profile.status} role="status" aria-live="polite" aria-atomic="true"><strong>${profile.status === 'unknown' ? 'Unknown: данных для результата недостаточно.' : profile.status === 'blocked' ? 'LOS заблокирован.' : 'LOS свободен в объявленной модели.'}</strong><p>${profile.status === 'unknown' ? 'Строгий контракт этого опыта отклоняет профиль с NoData внутри AB. Пропуск не считается ни нулевой высотой, ни прозрачным пространством. Показанные локальные значения не являются решением для неизвестного участка.' : profile.above ? 'В проверяемом интервале есть поверхность выше LOS.' : profile.touching ? this.touchBlocks ? 'Есть касание; выбранная политика считает его препятствием.' : 'Есть касание; выбранная политика допускает его.' : 'На всём проверяемом кусочно-линейном профиле поверхность строго ниже LOS.'}</p></div>
        <details><summary>Какие точки достаточно проверить?</summary><p class="small">Разность высот линейна на каждом отрезке профиля. Проверяются узлы внутри [0, 80] и границы обрезанных участков. Знак на границе B получен предикатом исходного отрезка рельефа и точки B; округлённое пересечение не создаётся.</p><div class="table-wrap"><table><thead><tr><th scope="col">s, м</th><th scope="col">Причина проверки</th><th scope="col">Знак «рельеф − LOS»</th><th scope="col">Разность ≈, м</th></tr></thead><tbody>${profile.candidates.map(candidate => html`<tr><td>${fmt(candidate.x)}</td><td>${candidate.type}</td><td>${signText(candidate.sign)}</td><td class="number">${fmt(candidate.gap)}</td></tr>`)}</tbody></table></div><p class="note">При NoData таблица показывает лишь контрольную геометрию выбранного примера. Итоговый контракт возвращает Unknown.</p></details>
        <p class="note rule">Это плоская учебная модель, не расчёт на широте и долготе. Высоты имеют одну условную систему отсчёта. Погрешности DEM, преобразования CRS, кривизна Земли и распространение радиоволн здесь не моделируются.</p>
      </fieldset>${this.renderFooter()}` : error ? html`<p class="status error" role="alert">${error}</p>` : nothing}
    </section>`;
  }
}

for (const [name, constructor] of [
  ['tuloma-orientation-lab', TulomaOrientationLab],
  ['tuloma-numerics-lab', TulomaNumericsLab],
  ['tuloma-los-orientation', TulomaLosOrientation],
]) {
  if (!customElements.get(name)) customElements.define(name, constructor);
}
