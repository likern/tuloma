#!/usr/bin/env python3
"""Check effective font caching and bytes on the published journal."""

import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]


def inspect(origin, item):
    url = urljoin(origin + "/", item["path"])
    with urlopen(Request(url, method="GET" if item.get("sha256") else "HEAD"), timeout=30) as response:
        body = response.read() if item.get("sha256") else None
        result = {"url": response.geturl(), "status": response.status,
                  "cache_control": response.headers.get("Cache-Control", ""),
                  "content_type": response.headers.get_content_type(),
                  "etag": response.headers.get("ETag")}
    errors = []
    directives = [x.strip().lower() for x in result["cache_control"].split(",")]
    ages = [x for x in directives if x.startswith("max-age=")]
    expected_age = "max-age=31536000" if item.get("sha256") else "max-age=0"
    if ages != [expected_age]:
        errors.append(f"Expected a single {expected_age}, got {ages}")
    if item.get("sha256"):
        if "immutable" not in directives:
            errors.append("Missing immutable")
        result["sha256"] = hashlib.sha256(body).hexdigest()
        if result["sha256"] != item["sha256"]:
            errors.append("Published bytes differ from the build")
    elif "immutable" in directives or "must-revalidate" not in directives:
        errors.append("Unversioned resource must revalidate")
    if result["content_type"] != item["type"]:
        errors.append(f"Expected Content-Type {item['type']}")
    result["errors"] = errors
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--origin", default="https://tuloma-los-design.livelyfort.chatgpt.site")
    parser.add_argument("--report", type=Path)
    args = parser.parse_args()
    origin = args.origin.rstrip("/")
    parsed = urlsplit(origin)
    if parsed.scheme not in {"https", "http"} or not parsed.netloc or parsed.query or parsed.fragment:
        parser.error("--origin must be an absolute HTTP(S) URL without query or fragment")
    manifest = json.loads((ROOT / "apps/journal/assets/web-fonts/manifest.json").read_text())
    items = [{"path": "geometry-orientation", "type": "text/html"},
             {"path": "assets/style.css", "type": "text/css"},
             {"path": manifest["css_href"], "sha256": manifest["css_sha256"], "type": "text/css"}]
    items += [{"path": f["href"], "sha256": f["sha256"], "type": "font/woff2"} for f in manifest["fonts"]]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda item: inspect(origin, item), items))
    # A conditional GET is reported separately from a browser's memory/disk hit.
    font = results[-1]
    if font["etag"]:
        request = Request(font["url"], headers={"If-None-Match": font["etag"]})
        try:
            with urlopen(request, timeout=30) as response:
                font["conditional_status"] = response.status
        except HTTPError as error:
            if error.code != 304:
                raise
            font["conditional_status"] = 304
    report = {"origin": origin, "passed": all(not r["errors"] for r in results), "resources": results}
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    for result in results:
        print(result["url"], result["cache_control"], result["content_type"],
              "OK" if not result["errors"] else result["errors"])
    if not report["passed"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
