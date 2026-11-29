"""Verify the journal's published routes, manuscripts, PDFs and runtime assets."""
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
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
        for key in ("href", "src"):
            if key in attrs:
                self.links.append(attrs[key])


def main():
    pages = {p.name: Page(p) for p in DIST.glob("*.html")}
    expected = {"index.html", "los.html", "geometry-dot-product.html", "geometry-orientation.html",
                "geometry-robust-predicates.html", "laboratory.html", "rust-smoke.html"}
    assert expected <= pages.keys()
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

    # Published examples must use the kernel and exact fixtures built from this
    # source state. These hashes detect an accidentally stale copied WASM asset.
    assert {"tuloma-orientation-lab", "tuloma-los-orientation"} <= pages["geometry-orientation.html"].tags
    assert "tuloma-numerics-lab" in pages["geometry-robust-predicates.html"].tags
    assert {"tuloma-orientation-lab", "tuloma-numerics-lab", "tuloma-los-orientation"} <= pages["laboratory.html"].tags
    for slug in ("geometry-orientation", "geometry-robust-predicates", "laboratory"):
        assert "assets/orientation.js" in pages[slug + ".html"].links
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
    print("Verified journal routes, anchors, articles, PDFs, Python, orientation WASM/source hashes and runtime assets.")


if __name__ == "__main__":
    main()
