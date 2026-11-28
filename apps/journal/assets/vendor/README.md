# Browser dependencies

`lit-3.3.1.js` is the ES module bundle of the journal's existing jsDelivr import.
Its input is `https://cdn.jsdelivr.net/npm/lit@3.3.1/+esm` and its transitive ES
modules for reactive-element (2.1.0, 2.1.2), lit-html (3.3.0, 3.3.3) and lit-element
(4.2.0), bundled with esbuild 0.25.12 and the BSD-3-Clause license. It is served
from the journal origin so the chart also works when disconnected from CDNs.

The accompanying notices cover Lit and the Pyodide runtime distributed in the
built site. The NumPy wheel includes its own license. Runtime source, release
files and checksums are identified in `tools/journal/runtime.py` and
`tools/journal/pyodide-0.29.4.json`.
