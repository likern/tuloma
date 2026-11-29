// Install the same DOM globals as Lit SSR's convenience entry point, without
// its optional CSS-module loader (which uses deprecated module.register()).
// Tuloma's current component graph uses inline Lit css templates. CSS module
// imports would require a separate supported loader, not warning suppression.
import { installWindowOnGlobal } from '@lit-labs/ssr/lib/dom-shim.js';

installWindowOnGlobal();
