import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { render } from '@lit-labs/ssr';
import { defaultSite, generateShells, widgetNames } from './render-orientation.mjs';
import { loadKernel } from '../../../apps/journal/assets/orientation-kernel.js';

const manifest = await generateShells();
const { createSnapshotKernel, parseSnapshot, snapshotKey, stringifySnapshot } = await import('../../../apps/journal/assets/orientation.js');
const kernel = await loadKernel({ bytes: await readFile(`${defaultSite}/assets/orientation.wasm`) });
const snapshotFor = name => parseSnapshot(manifest.shells[name].html.match(/data-orientation-snapshot>(.*?)<\/script>/s)[1]);
const renderWidget = widget => [...render(widget.render())].join('').replace(/<!--\/?lit-(?:part|node)\b[^>]*-->/g, '');
const normalizeReadiness = html => html
  .replace(/ data-state="(?:static|ready)"/g, '')
  .replace(/ is-visible/g, '')
  .replace(/ aria-hidden="(?:true|false)"/g, '')
  .replace(/ aria-disabled="(?:true|false)"/g, '')
  .replace(/ tabindex="(?:-1|0)"/g, '')
  .replace(/(<fieldset class="body") disabled/g, '$1')
  .replace(/(<fieldset class="body")\s+>/g, '$1>');

test('DOM bootstrap keeps CSSStyleSheet and custom elements available before browser Lit loads', async () => {
  assert.equal(typeof globalThis.HTMLElement, 'function');
  assert.equal(typeof globalThis.Document, 'function');
  assert.equal(typeof globalThis.CSSStyleSheet, 'function');
  assert.equal(typeof globalThis.CSSStyleSheet.prototype.replaceSync, 'function');
  for (const name of widgetNames) {
    const Widget = customElements.get(name);
    assert(new Widget() instanceof HTMLElement, name);
    assert(Widget.styles.cssText.length > 0, name);
  }
  const bootstrap = await readFile(new URL('./install-dom.mjs', import.meta.url));
  assert.equal(manifest.bootstrap_sha256, createHash('sha256').update(bootstrap).digest('hex'));
});

test('all three initial shells match live WASM text and geometry before controls are enabled', () => {
  for (const name of widgetNames) {
    const Widget = customElements.get(name);
    const widget = new Widget();
    widget.setSnapshot(snapshotFor(name));
    const initial = renderWidget(widget);
    assert(initial.includes('<fieldset class="body" disabled>'), name);
    assert(initial.includes('Для изменения данных нужен JavaScript.'), name);
    assert(initial.includes('<svg '), name);
    widget.kernel = kernel;
    const ready = renderWidget(widget);
    assert(!ready.includes('<fieldset class="body" disabled>'), name);
    assert.equal(normalizeReadiness(ready), normalizeReadiness(initial), name);
  }
});

test('snapshots retain verified exact signs, not approximate orientation substitutes', () => {
  const geometry = snapshotFor('tuloma-orientation-lab');
  const numerics = snapshotFor('tuloma-numerics-lab');
  const los = snapshotFor('tuloma-los-orientation');
  assert.equal(geometry.evaluations.length, 1);
  assert.equal(geometry.evaluations[0].result.exact.numerator, '14');
  assert.equal(geometry.evaluations[0].result.sign, 1);
  assert.equal(numerics.evaluations.length, 81);
  const initial = numerics.evaluations[0].result;
  assert.equal(initial.exact.numerator, '1');
  assert.equal(initial.sign, 1);
  assert.equal(initial.naive, 0);
  assert(los.evaluations.some(({ result }) => result.sign === 1));
  for (const name of widgetNames) {
    for (const { points, result } of snapshotFor(name).evaluations) {
      assert.deepEqual(result, kernel.evaluate(...points));
    }
  }
});

test('the static evaluator rejects unknown binary64 inputs and a changed UI state', () => {
  for (const name of widgetNames) {
    const snapshot = snapshotFor(name);
    const evaluator = createSnapshotKernel(snapshot);
    assert.throws(() => evaluator.evaluate({ x: 999, y: 888 }, { x: 777, y: 666 }, { x: 555, y: 444 }));
    const widget = new (customElements.get(name))();
    widget.setSnapshot(snapshot);
    assert(widget.displayKernel);
    if (name === 'tuloma-orientation-lab') widget.points[0].x += .25;
    if (name === 'tuloma-numerics-lab') widget.permutation = 'qpr';
    if (name === 'tuloma-los-orientation') widget.touchBlocks = false;
    assert.equal(widget.displayKernel, null, `${name}: changed state must never use a static result`);
    widget.kernel = kernel;
    assert.equal(widget.displayKernel, kernel);
  }
  const sample = [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 3 }];
  const signedZero = structuredClone(sample);
  signedZero[0].x = -0;
  assert.notEqual(snapshotKey(sample), snapshotKey(signedZero));
  assert.deepEqual(parseSnapshot(stringifySnapshot([-0, Infinity, -Infinity, NaN])), [-0, Infinity, -Infinity, NaN]);
});

test('SVG keyboard and pointer paths cannot mutate a pending or failed widget', () => {
  const geometry = new (customElements.get('tuloma-orientation-lab'))();
  geometry.setSnapshot(snapshotFor('tuloma-orientation-lab'));
  const initial = stringifySnapshot(geometry.snapshotState());
  geometry.moveKeyboard({ key: 'ArrowRight', preventDefault() { throw new Error('Disabled keyboard was consumed'); } }, 0);
  geometry.beginDrag({ button: 0 }, 0);
  assert.equal(stringifySnapshot(geometry.snapshotState()), initial);
  assert.equal(geometry.dragging, null);
  const los = new (customElements.get('tuloma-los-orientation'))();
  los.setSnapshot(snapshotFor('tuloma-los-orientation'));
  los.loadError = 'Network failure';
  los.peakKey({ key: 'ArrowUp', preventDefault() { throw new Error('Disabled keyboard was consumed'); } });
  los.beginPeak({ button: 0 });
  assert.equal(los.peakH, 12);
  assert.equal(los.draggingPeak, null);
  const failed = renderWidget(los);
  assert(failed.includes('data-state="error"'));
  assert(failed.includes('<fieldset class="body" disabled>'));
  assert(failed.includes('LOS заблокирован.'));
  assert(failed.includes('class="kernel-retry is-visible"'));
});

test('DSD contains CSS before visible markup, immutable source provenance, and no remote dependency', () => {
  assert.equal(manifest.dependencies.lit, '3.3.1');
  assert.equal(manifest.dependencies['@lit-labs/ssr'], '4.1.0');
  for (const name of widgetNames) {
    const html = manifest.shells[name].html;
    assert(html.startsWith('<template shadowrootmode="open"><style'));
    assert(html.indexOf('</style>') < html.indexOf('<section'));
    assert(!html.includes('file:'));
    assert(!html.includes('https://'));
    assert.deepEqual(snapshotFor(name).sources, manifest.sources);
  }
});
