#!/usr/bin/env node
// Build-time rendering only. Browser code uses the checked-in Lit bundle and
// the same orientation.js templates; no client SSR/hydration library is added.
import './install-dom.mjs';
import { render } from '@lit-labs/ssr';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const widgetNames = ['tuloma-orientation-lab', 'tuloma-numerics-lab', 'tuloma-los-orientation'];
export const defaultSite = fileURLToPath(new URL('../../../apps/journal/', import.meta.url));
const sha256 = data => createHash('sha256').update(data).digest('hex');
const collect = value => [...render(value)].join('');
const dependencies = { lit: '3.3.1', '@lit-labs/ssr': '4.1.0' };

export async function checkDependencies() {
  for (const [name, version] of Object.entries(dependencies)) {
    const installed = JSON.parse(await readFile(new URL(`./node_modules/${name}/package.json`, import.meta.url), 'utf8'));
    assert.equal(installed.version, version, `Unexpected ${name} version; use npm ci in tools/journal/ssr`);
  }
}

export async function generateShells(site = defaultSite) {
  await checkDependencies();
  const siteURL = pathToFileURL(`${resolve(site)}/`);
  const sources = {};
  for (const name of ['assets/orientation.js', 'assets/orientation-kernel.js', 'assets/orientation.wasm', 'assets/vendor/lit-3.3.1.js']) {
    sources[name] = sha256(await readFile(new URL(name, siteURL)));
  }
  const orientation = await import(new URL('assets/orientation.js', siteURL));
  const { loadKernel } = await import(new URL('assets/orientation-kernel.js', siteURL));
  const kernel = await loadKernel({ bytes: await readFile(new URL('assets/orientation.wasm', siteURL)) });
  const normalizeHTML = html => html.replaceAll(siteURL.href, '').replace(/<!--\/?lit-(?:part|node)\b[^>]*-->/g, '');
  const shells = {};

  for (const [index, name] of widgetNames.entries()) {
    const Widget = customElements.get(name);
    const widget = new Widget();
    // IDs only need to be unique within one shadow root; deterministic IDs make
    // byte-for-byte build checks possible regardless of other rendered pages.
    widget.instanceId = `orientation-initial-${index + 1}`;
    const evaluations = new Map();
    widget.staticState = orientation.stringifySnapshot(widget.snapshotState());
    widget.staticKernel = {
      evaluate(...points) {
        const result = kernel.evaluate(...points);
        evaluations.set(orientation.snapshotKey(points), { points: structuredClone(points), result });
        return result;
      },
    };
    const initialHTML = normalizeHTML(collect(widget.render()));
    const snapshot = {
      version: 1,
      widget: name,
      state: widget.staticState,
      sources,
      evaluations: [...evaluations.values()],
    };
    const snapshotJSON = orientation.stringifySnapshot(snapshot);
    const decoded = orientation.parseSnapshot(snapshotJSON);
    assert.deepEqual(decoded, snapshot, `${name}: snapshot must preserve binary64 values`);
    for (const { points, result } of decoded.evaluations) {
      assert.deepEqual(result, kernel.evaluate(...points), `${name}: transcript differs from the pinned WASM`);
    }
    const restored = new Widget();
    restored.instanceId = widget.instanceId;
    restored.setSnapshot(decoded);
    assert.equal(normalizeHTML(collect(restored.render())), initialHTML, `${name}: snapshot and live kernel produce different initial markup`);
    assert(initialHTML.includes('<fieldset class="body" disabled>'), `${name}: initial controls must be disabled`);
    assert(initialHTML.includes('<svg '), `${name}: initial diagram is missing`);
    assert(!initialHTML.includes('file:'), `${name}: filesystem URL leaked into the page`);
    assert(!initialHTML.includes('<slot'), `${name}: full shell must not display the old fallback image`);
    const style = Widget.styles.cssText;
    assert(!style.includes('</style'), 'Unexpected style terminator');
    const safeJSON = snapshotJSON.replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
    const html = `<template shadowrootmode="open"><style data-orientation-ssr-style>${style}</style><script type="application/json" data-orientation-snapshot>${safeJSON}</script><div data-orientation-ssr>${initialHTML}</div></template>`;
    shells[name] = { html, evaluations: evaluations.size, snapshot_sha256: sha256(snapshotJSON) };
  }

  return {
    version: 1,
    dependencies,
    sources,
    generator_sha256: sha256(await readFile(fileURLToPath(import.meta.url))),
    bootstrap_sha256: sha256(await readFile(new URL('./install-dom.mjs', import.meta.url))),
    shells,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arguments_ = process.argv.slice(2);
  let site = defaultSite, output;
  while (arguments_.length) {
    const argument = arguments_.shift();
    if (argument === '--site') site = arguments_.shift();
    else if (argument === '--output') output = arguments_.shift();
    else throw new Error(`Unknown argument: ${argument}`);
  }
  if (!output) throw new Error('Usage: node render-orientation.mjs [--site APPS_JOURNAL] --output SHELLS_JSON');
  const manifest = await generateShells(site);
  await mkdir(dirname(resolve(output)), { recursive: true });
  await writeFile(output, `${JSON.stringify(manifest)}\n`);
  console.log(`Rendered ${Object.keys(manifest.shells).length} orientation shells from verified WASM initial states.`);
}
