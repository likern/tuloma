"""Verify the journal's published routes, manuscripts, PDFs and runtime assets."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import os
import re
import subprocess
import sys
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.ids = set()
        self.links = []
        self.math = []
        self.tags = set()
        self.font_preloads = []
        self.feed(path.read_text())
        self.close()

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag)
        attrs = dict(attrs)
        if identifier := attrs.get("id"):
            if identifier in self.ids:
                raise ValueError(f"Duplicate id: {identifier}")
            self.ids.add(identifier)
        if tag == "math":
            self.math.append(attrs.get("display", "inline"))
        if tag == "link" and attrs.get("rel") == "preload" and attrs.get("as") == "font":
            self.font_preloads.append(attrs)
        for key in ("href", "src"):
            if key in attrs:
                self.links.append(attrs[key])


def main():
    pages = {p.name: Page(p) for p in DIST.glob("*.html")}
    expected = {"index.html", "los.html", "geometry-dot-product.html", "geometry-orientation.html",
                "geometry-robust-predicates.html", "geometry-conics.html", "laboratory.html", "rust-smoke.html"}
    assert expected <= pages.keys()
    # Public font URLs/preloads must agree with the verified content hashes.
    # This catches a valid-looking stylesheet that still downloads old TTFs,
    # an absent Cyrillic face, or a preload which cannot be reused by CSS.
    font_manifest = json.loads((DIST / "assets/web-fonts/manifest.json").read_text())
    font_css = DIST / font_manifest["css_href"]
    assert hashlib.sha256(font_css.read_bytes()).hexdigest() == font_manifest["css_sha256"]
    assert (DIST / "_headers").read_bytes() == (ROOT / "apps/journal/_headers").read_bytes()
    for filename, page in pages.items():
        if filename == "rust-smoke.html":
            continue  # Intentionally uses only system-ui and no journal CSS.
        expected_fonts = [entry for entry in font_manifest["preload"]
                          if entry["role"] != "math" or filename != "index.html"]
        assert {p["href"] for p in page.font_preloads} == {f["href"] for f in expected_fonts}, filename
        assert font_manifest["css_href"] in page.links, filename
        for preload in page.font_preloads:
            assert preload.get("crossorigin") == "anonymous", filename
            assert preload.get("type") == "font/woff2", filename
        assert not any(href.endswith((".ttf", ".otf")) for href in page.links), filename
    for font in font_manifest["fonts"]:
        asset = DIST / font["href"]
        assert asset.read_bytes().startswith(b"wOF2"), font["family"]
        assert hashlib.sha256(asset.read_bytes()).hexdigest() == font["sha256"], font["family"]
        assert font["sha256"][:16] in asset.name, asset.name
        assert font["font_display"] == "optional", font["family"]
    for filename, page in pages.items():
        for href in page.links:
            url = urlsplit(href)
            if url.scheme or url.netloc:
                continue
            path = unquote(url.path) if url.path else filename
            target = DIST / path
            if target.is_dir():
                target = target / "index.html"
            assert target.is_file(), f"{filename}: {href}"
            if url.fragment and target.name in pages:
                assert unquote(url.fragment) in pages[target.name].ids, f"{filename}: {href}"

    for manuscript in (ROOT / "apps/journal/articles").glob("*.typ"):
        slug = manuscript.stem
        page = pages[slug + ".html"]
        assert {"inline", "block"} <= set(page.math), slug
        assert "pdf/" + slug + ".pdf" in page.links and "sources/" + manuscript.name in page.links
        assert (DIST / "pdf" / (slug + ".pdf")).read_bytes().startswith(b"%PDF-"), slug
        assert (DIST / "sources" / manuscript.name).read_bytes() == manuscript.read_bytes()
    assert {"comparison", "source-code", "trace-rows", "alg-profile-los-L15"} <= pages["los.html"].ids
    assert {"comparison", "source-code", "back-article"} <= pages["laboratory.html"].ids
    assert "dot-widget" in pages["geometry-dot-product.html"].ids
    assert {"los.html#p-los-gap", "los.html#p-los-ridge"} <= set(pages["geometry-dot-product.html"].links)
    assert "geometry-dot-product.html#p-dot-node-test" in pages["los.html"].links
    assert "assets/papers/katz-saban-sharir-2024.pdf" in pages["los.html"].links
    assert "assets/papers/ledoux-2026-visibility.pdf" in pages["los.html"].links
    assert (DIST / "assets/los.py").read_bytes() == (ROOT / "packages/tuloma-reference/src/tuloma_reference/los.py").read_bytes()

    assert "geometry-conics.html" in pages["index.html"].links
    assert "conics" in pages["laboratory.html"].ids
    for slug in ("geometry-conics", "laboratory"):
        page = pages[slug + ".html"]
        assert "tuloma-conic-lab" in page.tags
        assert {"assets/conics.js", "assets/figures/conics.svg", "assets/conics.py"} <= set(page.links)
    assert (DIST / "assets/conics.py").read_bytes() == (ROOT / "packages/tuloma-reference/src/tuloma_reference/conics.py").read_bytes()
    for name in ("conics-kernel.js", "conics.js"):
        assert (DIST / "assets" / name).read_bytes() == (ROOT / "apps/journal/assets" / name).read_bytes()
    subprocess.run(["node", str(ROOT / "tools/journal/test-conics.mjs")],
                   env={**os.environ, "PYTHON": sys.executable}, check=True)

    # Published examples must use the kernel and exact fixtures built from this
    # source state. These hashes detect an accidentally stale copied WASM asset.
    assert {"tuloma-orientation-lab", "tuloma-los-orientation"} <= pages["geometry-orientation.html"].tags
    assert "tuloma-numerics-lab" in pages["geometry-robust-predicates.html"].tags
    assert {"tuloma-orientation-lab", "tuloma-numerics-lab", "tuloma-los-orientation"} <= pages["laboratory.html"].tags
    for slug in ("geometry-orientation", "geometry-robust-predicates", "laboratory"):
        assert "assets/orientation.js" in pages[slug + ".html"].links
        html = (DIST / (slug + ".html")).read_text()
        snapshots = [json.loads(value) for value in re.findall(
            r'<script type="application/json" data-orientation-snapshot>(.*?)</script>', html, re.S)]
        hosts = pages[slug + ".html"].tags & {
            "tuloma-orientation-lab", "tuloma-numerics-lab", "tuloma-los-orientation"}
        assert {s["widget"] for s in snapshots} == hosts, f"Missing initial widget shell: {slug}"
        assert html.count('<template shadowrootmode="open">') == len(hosts), slug
        for snapshot in snapshots:
            assert snapshot["version"] == 1 and snapshot["evaluations"], slug
            for relative, expected_hash in snapshot["sources"].items():
                assert hashlib.sha256((DIST / relative).read_bytes()).hexdigest() == expected_hash, (slug, relative)
    assert (DIST / "assets/orientation.py").read_bytes() == (ROOT / "packages/tuloma-reference/src/tuloma_reference/orientation.py").read_bytes()
    orientation = json.loads((DIST / "assets/orientation-manifest.json").read_text())
    digest = lambda path: hashlib.sha256(path.read_bytes()).hexdigest()
    assert digest(DIST / "assets/orientation.wasm") == orientation["wasmSha256"]
    assert (DIST / "assets/orientation.wasm").read_bytes().startswith(b"\0asm")
    assert digest(DIST / "assets/orientation-cases.json") == orientation["fixturesSha256"]
    assert digest(ROOT / "Cargo.lock") == orientation["cargoLockSha256"]
    source_paths = [ROOT / "Cargo.toml", ROOT / "Cargo.lock", ROOT / "rust-toolchain.toml",
                    *sorted((ROOT / "crates/tuloma-predicates").rglob("*.rs")),
                    ROOT / "crates/tuloma-predicates/Cargo.toml"]
    source_hash = hashlib.sha256()
    for path in source_paths:
        source_hash.update(path.relative_to(ROOT).as_posix().encode() + b"\0" + path.read_bytes() + b"\0")
    assert source_hash.hexdigest() == orientation["sourceSha256"], "Rebuild orientation WASM after source changes"
    for filename, expected_hash in orientation["downloadSha256"].items():
        assert digest(DIST / "downloads/orientation" / filename) == expected_hash, filename

    runtime = DIST / "assets/runtime"
    lock = json.loads((runtime / "pyodide-lock.json").read_text())["packages"]
    assert (runtime / "pyodide.asm.wasm").is_file() and (runtime / lock["numpy"]["file_name"]).is_file()
    manifest = DIST / "assets/wheels/manifest.json"
    if manifest.exists():
        native = json.loads(manifest.read_text())
        wheel = manifest.parent / native["filename"]
        assert hashlib.sha256(wheel.read_bytes()).hexdigest() == native["sha256"]
        assert (DIST / "assets/native-smoke.py").is_file()
        assert (runtime / lock["micropip"]["file_name"]).is_file()
    print("Verified journal routes, anchors, PDFs, web fonts/preloads, initial widget shells, WASM/source hashes and runtime assets.")


if __name__ == "__main__":
    main()
