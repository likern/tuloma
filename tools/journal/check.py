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
        self.feed(path.read_text())
        self.close()

    def handle_starttag(self, tag, attrs):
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
    expected = {"index.html", "los.html", "geometry-dot-product.html", "laboratory.html", "rust-smoke.html"}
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
    print("Verified journal routes, anchors, articles, PDFs, Python and runtime assets.")


if __name__ == "__main__":
    main()
