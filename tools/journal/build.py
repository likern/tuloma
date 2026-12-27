"""Compile the Tuloma manuscripts and serve a relocatable static journal."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from urllib.parse import urlsplit

from html_math import journal_math, reference_anchors
from reading_links import resolve
from runtime import stage as stage_runtime
from typst_runner import TypstRunner
from orientation_shells import (
    OrientationBuildError,
    check_orientation_dependencies,
    prepare_orientation_shells,
    inject_orientation_shells,
)

ROOT = Path(__file__).resolve().parents[2]
SITE = ROOT / "apps/journal"
TOOLS = ROOT / "tools/journal"
REFERENCE = ROOT / "packages/tuloma-reference/src"
CACHE = ROOT / ".cache/journal"
DIST = ROOT / "dist"
TYPST_VERSION = "0.15.1"
sys.path.insert(0, str(REFERENCE))
from tuloma_reference.los import X, Z, compare_profile_los, profile_los


def prepare(work):
    # Checked-in web assets make ordinary builds independent of font tooling
    # and the system's fallback fonts. Reject stale/corrupt generated inputs.
    subprocess.run([sys.executable, "-B", str(TOOLS / "fonts.py"), "--verify"], check=True)
    shutil.copytree(SITE, work, ignore=shutil.ignore_patterns("dist", "__pycache__"))
    shutil.copy2(REFERENCE / "tuloma_reference/los.py", work / "assets/los.py")
    shutil.copy2(REFERENCE / "tuloma_reference/orientation.py", work / "assets/orientation.py")
    shutil.copy2(REFERENCE / "tuloma_reference/conics.py", work / "assets/conics.py")
    path = work / "assets/examples.json"
    examples = json.loads(path.read_text())
    examples.update(x=X.tolist(), z=Z.tolist())
    for preset in examples["presets"]:
        preset["result"] = profile_los(*preset["inputs"], diagnostics=True)
        preset["samples"] = {}
        for step in range(5, 51):
            result = compare_profile_los(*preset["inputs"], step=step)
            preset["samples"][step] = {"sampled": result["sampled"], "samples": result["samples"]}
    path.write_text(json.dumps(examples, ensure_ascii=False, separators=(",", ":")) + "\n")
    for script in ("build-cover.py", "build-lesson.py", "build-orientation.py"):
        subprocess.run([sys.executable, "-B", str(TOOLS / script)], cwd=work, check=True)


def replace_directory(src, dest, backup):
    if dest.exists():
        dest.rename(backup)
    try:
        src.rename(dest)
    except OSError:
        if backup.exists():
            backup.rename(dest)
        raise


def build(options):
    if not options.pdf_only:
        check_orientation_dependencies()
    compiler = TypstRunner()
    CACHE.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=CACHE) as tmp:
        tmp = Path(tmp)
        work = tmp / "journal"
        out = tmp / "dist"
        (out / "pdf").mkdir(parents=True)
        prepare(work)
        cli = [options.typst, "compile", "--root", str(work), "--ignore-system-fonts",
               "--font-path", str(work / "assets/fonts"), "--creation-timestamp",
               os.environ.get("SOURCE_DATE_EPOCH", "1795824000"), "--input", "site-origin=" + options.site_origin]
        articles = sorted((work / "articles").glob("*.typ"))
        for article in articles:
            compiler.run(cli + [str(article), str(out / "pdf" / (article.stem + ".pdf"))])
        if options.pdf_only:
            DIST.mkdir(exist_ok=True)
            replace_directory(out / "pdf", DIST / "pdf", tmp / "previous-pdf")
            print(f"PDF: {DIST / 'pdf'}", flush=True)
            return
        html_cli = cli + ["--features", "html"]
        shells = prepare_orientation_shells(work, tmp / "orientation-shells.json")
        for manuscript in [*sorted((work / "pages").glob("*.typ")), *articles]:
            dest = out / (manuscript.stem + ".html")
            if dest.exists():
                raise ValueError(f"Duplicate page slug: {manuscript.stem}")
            compiler.run(html_cli + [str(manuscript), str(dest)])
            if manuscript in articles:
                page = reference_anchors(dest.read_text(), work / "assets/references/references.bib")
                dest.write_text(journal_math(page))
        resolve(out)
        # DSD must be inserted after the HTML parser transformations so the
        # complete initial widget layout survives without browser JavaScript.
        for page in out.glob("*.html"):
            page.write_text(inject_orientation_shells(page.read_text(), shells))
        shutil.copytree(work / "articles", out / "sources")
        shutil.copytree(work / "assets", out / "assets")
        shutil.copy2(work / "_headers", out / "_headers")
        if (work / "downloads").is_dir():
            shutil.copytree(work / "downloads", out / "downloads")
        shutil.copy2(work / "rust-smoke.html", out / "rust-smoke.html")
        stage_runtime(out / "assets/runtime", CACHE / "pyodide", (work / "assets/wheels/manifest.json").is_file())
        replace_directory(out, DIST, tmp / "previous-dist")
        print(f"Static journal: {DIST}", flush=True)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    modes = args.add_mutually_exclusive_group()
    modes.add_argument("--pdf-only", action="store_true", help="only update dist/pdf")
    modes.add_argument("--watch", action="store_true", help="serve the journal locally and rebuild on edits")
    args.add_argument("--port", type=int, default=8000, help="local preview port")
    args.add_argument("--typst", default=os.environ.get("TYPST", "typst"), help="path to the Typst CLI")
    args.add_argument("--site-origin", default="https://tuloma-los-design.livelyfort.chatgpt.site",
                      help="public base URL for PDF hyperlinks and social cards")
    options = args.parse_args()
    options.site_origin = options.site_origin.rstrip("/")
    parsed = urlsplit(options.site_origin)
    if parsed.scheme not in ("https", "http") or not parsed.netloc or parsed.query or parsed.fragment:
        args.error("--site-origin must be an absolute HTTP(S) base URL without a query or fragment")
    if not shutil.which(options.typst):
        args.error(f"Install Typst CLI {TYPST_VERSION} or supply --typst /path/to/typst")
    version = subprocess.check_output([options.typst, "--version"], text=True).split()
    if version[1:2] != [TYPST_VERSION]:
        args.error(f"Expected Typst {TYPST_VERSION}, got {' '.join(version)}")
    try:
        if options.watch:
            from preview import watch
            watch(options, build, SITE, REFERENCE, DIST)
        else:
            build(options)
    except OrientationBuildError as error:
        args.exit(1, f"Journal build error: {error}\n")


if __name__ == "__main__":
    main()
