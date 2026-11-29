#!/usr/bin/env python3
"""Development-only HTTP fault injection for Tuloma's layout acceptance tests.

Run through the normal preview manager, never deploy this server or its routes.
All case resources retain their real content except URL relocation and an early
measurement script in HTML. The server does not alter font-display or layout CSS.
"""

import argparse
import fnmatch
import hashlib
import json
import mimetypes
import os
from pathlib import Path
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import threading
import time
from urllib.parse import parse_qs, unquote, urlsplit


TOOLS = Path(__file__).resolve().parent
PROFILES = {
    "normal": (None, 0, False),
    "fonts-delay": ("font", 2500, False),
    "fonts-error": ("font", 0, True),
    "math-delay": ("math", 2500, False),
    "math-error": ("math", 0, True),
    "wasm-delay": ("wasm", 3000, False),
    "wasm-error": ("wasm", 0, True),
    "module-delay": ("module", 3000, False),
    "module-error": ("module", 0, True),
}
CASE_RE = re.compile(r"^/__layout_case/([A-Za-z0-9_-]{1,90})/([a-z-]+)/(candidate|baseline)(/.*)?$")


def header_rules(directory):
    """Small, explicit subset of Cloudflare _headers needed by this project."""
    path = directory / "_headers"
    if not path.is_file():
        return []
    rules, current = [], None
    for raw in path.read_text().splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        if not raw[0].isspace():
            current = [raw.strip(), []]
            rules.append(current)
        elif current is not None:
            line = raw.strip()
            if line.startswith("! "):
                current[1].append((line[2:].lower(), None))
            elif ":" in line:
                name, value = line.split(":", 1)
                current[1].append((name.strip().lower(), value.strip()))
    return rules


def response_headers(path, rules):
    headers = {"cache-control": "public, max-age=0, must-revalidate"}
    # Rule-specific values replace the platform default; two matching custom
    # declarations append unless an explicit detach appeared between them.
    custom = set()
    for pattern, pairs in rules:
        if not pattern.startswith("/") or not fnmatch.fnmatchcase(path, pattern):
            continue
        for name, value in pairs:
            if value is None:
                headers.pop(name, None)
                custom.discard(name)
            elif name in custom:
                headers[name] += ", " + value
            else:
                headers[name] = value
                custom.add(name)
    return headers


def target_kind(path):
    suffix = Path(path).suffix.lower()
    if suffix in {".woff2", ".woff", ".ttf", ".otf"}:
        return "math" if "math" in Path(path).name.lower() else "font"
    if path.endswith("/orientation.wasm"):
        return "wasm"
    if path.endswith("/orientation.js"):
        return "module"
    return None


def relocate_root_urls(text, prefix, suffix):
    # Relative references naturally stay inside the case URL prefix. Only
    # origin-relative resource links need relocation; protocol-relative URLs
    # and absolute external/canonical links remain untouched.
    if suffix == ".html":
        text = re.sub(r'((?:href|src|poster)\s*=\s*[\"\'])/(?!/)',
                      lambda m: m.group(1) + prefix + "/", text, flags=re.I)
    elif suffix == ".css":
        text = re.sub(r'(url\(\s*[\"\']?)/(?!/)',
                      lambda m: m.group(1) + prefix + "/", text, flags=re.I)
    return text


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True

    def __init__(self, address, directories):
        super().__init__(address, Handler)
        self.directories = directories
        self.rules = {name: header_rules(path) for name, path in directories.items()}
        self.requests = []
        self.lock = threading.Lock()

    def record(self, **entry):
        with self.lock:
            self.requests.append({"at": round(time.time() * 1000), **entry})
            self.requests = self.requests[-4000:]


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_):
        pass

    def do_HEAD(self):
        self.serve(head=True)

    def do_GET(self):
        self.serve(head=False)

    def respond(self, status, body, content_type="text/plain; charset=utf-8", headers=None, head=False):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        for name, value in (headers or {}).items():
            self.send_header(name, value)
        self.end_headers()
        if not head and status != 304:
            try:
                self.wfile.write(body)
            except (BrokenPipeError, ConnectionResetError):
                pass  # optional fonts may be cancelled by the browser.

    def serve(self, head):
        url = urlsplit(self.path)
        path = unquote(url.path)
        query = parse_qs(url.query)
        if path in {"/__layout_qa", "/__layout_qa/"}:
            return self.respond(200, (TOOLS / "layout-qa.html").read_bytes(),
                                "text/html; charset=utf-8", {"Cache-Control": "no-store"}, head)
        if path == "/__layout_qa/config.json":
            body = json.dumps({"profiles": list(PROFILES),
                               "baselineAvailable": "baseline" in self.server.directories}).encode()
            return self.respond(200, body, "application/json", {"Cache-Control": "no-store"}, head)
        if path == "/__layout_qa/requests.json":
            run = query.get("run", [""])[0]
            with self.server.lock:
                items = [x for x in self.server.requests if x.get("run") == run]
            return self.respond(200, json.dumps(items).encode(), "application/json",
                                {"Cache-Control": "no-store"}, head)

        match = CASE_RE.match(path)
        if path.startswith("/__layout_case/") and not match:
            return self.respond(400, b"Invalid case route", head=head)
        run, profile, variant, relative, prefix = None, "normal", "candidate", path, ""
        if match:
            run, profile, variant, relative = match.groups()
            relative = relative or "/"
            prefix = f"/__layout_case/{run}/{profile}/{variant}"
            if profile not in PROFILES or variant not in self.server.directories:
                return self.respond(404, b"Unknown case profile or variant", head=head)
        if ".." in relative.split("/") or "\x00" in relative:
            return self.respond(400, b"Invalid asset path", head=head)
        directory = self.server.directories[variant]
        file = (directory / relative.lstrip("/")).resolve()
        if not file.is_relative_to(directory):
            return self.respond(403, b"Outside preview directory", head=head)
        if file.is_dir():
            file /= "index.html"
        if not file.exists() and not file.suffix:
            file = file.with_suffix(".html")
        if not file.is_file() or file.name == "_headers":
            return self.respond(404, b"File not found", head=head)

        kind = target_kind(relative)
        selected, delay_ms, fail = PROFILES[profile]
        affected = selected == kind or (selected == "font" and kind == "math")
        if not affected:
            delay_ms, fail = 0, False
        if delay_ms and not head:
            time.sleep(delay_ms / 1000)
        if fail:
            if run:
                self.server.record(run=run, path=relative, status=503, bytes=0,
                                   simulatedDelayMs=0, kind=kind)
            return self.respond(503, b"Deliberate resource failure for layout acceptance testing",
                                headers={"Cache-Control": "no-store", "X-Tuloma-QA": profile}, head=head)

        body = file.read_bytes()
        if match and file.suffix in {".html", ".css"}:
            text = relocate_root_urls(body.decode(), prefix, file.suffix)
            if file.suffix == ".html":
                measurement_mode = query.get("measurement", ["geometry"])[0]
                if measurement_mode not in {"geometry", "observers-only"}:
                    return self.respond(400, b"Unknown measurement mode", head=head)
                try:
                    duration = int(query.get("duration", ["7500"])[0])
                except ValueError:
                    duration = 7500
                config = json.dumps({"run": run, "profile": profile, "variant": variant,
                                     "measurement": measurement_mode,
                                     "duration": max(3000, min(duration, 20000)),
                                     "page": relative, "prefix": prefix}).replace("<", "\\u003c")
                measurement = (TOOLS / "layout-qa-measure.js").read_text()
                injection = f"<script>window.__TULOMA_LAYOUT_QA_CONFIG__={config};</script><script>{measurement}</script>"
                text = re.sub(r"<head(?:\s[^>]*)?>", lambda m: m.group(0) + injection,
                              text, count=1, flags=re.I)
            body = text.encode()

        static_path = "/" + str(file.relative_to(directory)).replace(os.sep, "/")
        headers = response_headers(static_path, self.server.rules[variant])
        headers["ETag"] = '"' + hashlib.sha256(body).hexdigest() + '"'
        if match:
            headers["X-Tuloma-QA"] = "local simulation; " + profile
            if file.suffix == ".html" or (profile != "normal" and kind in {"font", "math", "wasm", "module"}):
                headers["cache-control"] = "no-store"
        content_type = {".wasm": "application/wasm", ".woff2": "font/woff2", ".woff": "font/woff",
                        ".ttf": "font/ttf", ".otf": "font/otf", ".js": "text/javascript",
                        ".mjs": "text/javascript"}.get(file.suffix, mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        not_modified = self.headers.get("If-None-Match") == headers["ETag"] and "no-store" not in headers.get("cache-control", "")
        status = 304 if not_modified else 200
        if run:
            self.server.record(run=run, path=relative, status=status, bytes=0 if not_modified else len(body),
                               simulatedDelayMs=delay_ms, kind=kind, cacheControl=headers.get("cache-control"))
        return self.respond(status, b"" if not_modified else body, content_type, headers, head)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--directory", type=Path, default=Path("dist"))
    parser.add_argument("--baseline-directory", type=Path,
                        default=Path(".cache/layout-baseline") if Path(".cache/layout-baseline/index.html").is_file() else None)
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "3000")))
    # Managed preview passes Vite-compatible flags. HTTPServer already fails
    # on an occupied port instead of silently choosing a different one.
    parser.add_argument("--strictPort", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    directories = {"candidate": args.directory.resolve()}
    if args.baseline_directory:
        directories["baseline"] = args.baseline_directory.resolve()
    for name, path in directories.items():
        if not (path / "index.html").is_file():
            parser.error(f"{name}: build directory must contain index.html: {path}")
    server = Server((args.host, args.port), directories)
    print(f"Layout QA preview on port {args.port}; dashboard /__layout_qa/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
