"""Render and insert the initial orientation UI before browser JavaScript runs.

The Node helper uses the actual client templates and the shipped WASM module.
Each page retains its existing light-DOM figure for browsers without declarative
shadow DOM. In supported browsers DSD supplies the complete initial layout even
when JavaScript is disabled or slow. Insert after any HTML parser transforms:
some parsers do not preserve the contents of a declarative shadow-root template.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
import re
import shutil
import subprocess
import sys


HELPER = Path(__file__).parent / "ssr" / "render-orientation.mjs"
WIDGETS = (
    "tuloma-orientation-lab",
    "tuloma-numerics-lab",
    "tuloma-los-orientation",
)


class OrientationBuildError(ValueError):
    """An actionable failure of the build-time orientation toolchain."""


def check_orientation_dependencies() -> None:
    """Check the actual Node import graph before any journal output is built."""
    install = "npm ci --ignore-scripts --no-audit --prefix tools/journal/ssr"
    recovery = f"From the repository root ({HELPER.resolve().parents[3]}), run:\n  {install}"
    node = shutil.which("node")
    if node is None:
        raise OrientationBuildError(
            "HTML builds require Node.js and the local SSR dependencies.\n"
            "Install Node.js and npm (CI uses Node.js 24).\n" + recovery
        )
    # Import from the helper's directory, independent of the caller's cwd.
    # A real import also detects a partial install with missing transitive deps.
    result = subprocess.run(
        [node, "--input-type=module", "--eval",
         "const {checkDependencies} = await import('./render-orientation.mjs'); "
         "await checkDependencies();"],
        cwd=HELPER.parent,
        text=True,
        capture_output=True,
    )
    if result.returncode:
        detail = result.stderr.strip() or result.stdout.strip() or f"Node exited with status {result.returncode}"
        # Keep the original error, without adding a second Python traceback.
        cause = next((line.strip() for line in detail.splitlines()
                      if re.match(r"^[A-Za-z]*Error(?:\s|\[|:)", line)), detail.splitlines()[0])
        raise OrientationBuildError(
            "Cannot load the journal SSR build dependencies.\n"
            f"{cause}\n{recovery}\n"
            "Then run ./build.sh again. The CI-tested Node.js version is 24."
        )
    # A successful import may still emit a useful warning. Do not hide it just
    # because the preflight captured stderr to explain dependency failures.
    if result.stderr:
        print(result.stderr, end="", file=sys.stderr, flush=True)


def prepare_orientation_shells(site: Path, output: Path) -> dict:
    """Generate from this prepared site, rejecting stale or incomplete output."""
    site, output = site.resolve(), output.resolve()
    subprocess.run(
        ["node", str(HELPER), "--site", str(site), "--output", str(output)],
        check=True,
    )
    manifest = json.loads(output.read_text(encoding="utf-8"))
    if manifest.get("version") != 1 or set(manifest.get("shells", {})) != set(WIDGETS):
        raise ValueError("Incomplete orientation shell manifest")
    for relative, expected in manifest["sources"].items():
        actual = hashlib.sha256((site / relative).read_bytes()).hexdigest()
        if actual != expected:
            raise ValueError(f"Stale orientation shell source: {relative}")
    if manifest["generator_sha256"] != hashlib.sha256(HELPER.read_bytes()).hexdigest():
        raise ValueError("Stale orientation shell generator")
    bootstrap = HELPER.with_name("install-dom.mjs")
    if manifest.get("bootstrap_sha256") != hashlib.sha256(bootstrap.read_bytes()).hexdigest():
        raise ValueError("Stale orientation DOM bootstrap")
    return manifest


def inject_orientation_shells(html: str, manifest: dict) -> str:
    """Add DSD directly inside each host; never replace its no-DSD fallback."""
    for name in WIDGETS:
        shell = manifest["shells"][name]["html"]
        if not shell.startswith('<template shadowrootmode="open">'):
            raise ValueError(f"Invalid declarative shadow root for {name}")
        pattern = re.compile(rf"<{re.escape(name)}(?P<attrs>\s[^>]*)?>", re.IGNORECASE)

        def insert(match: re.Match[str]) -> str:
            if re.match(r"\s*<template\b[^>]*\bshadowrootmode=", html[match.end():], re.IGNORECASE):
                raise ValueError(f"Orientation shell injected twice: {name}")
            attrs = match.group("attrs") or ""
            return f'<{name}{attrs} data-kernel-state="static" aria-busy="false">{shell}'

        html = pattern.sub(insert, html)
    return html
