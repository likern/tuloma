"""Local HTTP preview with reload after a successful manuscript build."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import subprocess
import sys
from threading import Thread
from time import sleep
from urllib.parse import urlsplit

RELOAD = """<script type="module">
const version = 'BUILD_VERSION';
async function check() {
  try {
    const response = await fetch('/__journal_version', {cache:'no-store'});
    if (response.ok && await response.text() !== version) { location.reload(); return; }
  } catch {}
  setTimeout(check, 700);
}
setTimeout(check, 700);
</script>"""


def inputs(site, reference):
    return {file: file.stat().st_mtime_ns for directory in (site, reference)
            for file in directory.rglob("*") if file.is_file() and "__pycache__" not in file.parts}


def watch(options, build, site, reference, dist):
    class Handler(SimpleHTTPRequestHandler):
        def do_GET(self):
            path = urlsplit(self.path).path
            if path == "/__journal_version":
                data, kind = revision.encode(), "text/plain"
            else:
                page = Path(self.translate_path(path))
                if page.is_dir():
                    page = page / "index.html"
                if page.suffix != ".html" or not page.is_file():
                    return super().do_GET()
                data = page.read_bytes().replace(b"</body>", RELOAD.replace("BUILD_VERSION", revision).encode() + b"</body>")
                kind = "text/html;charset=utf-8"
            self.send_response(200)
            self.send_header("Content-Type", kind)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    state = inputs(site, reference)
    build(options)
    revision = "0"
    with ThreadingHTTPServer(("127.0.0.1", options.port), partial(Handler, directory=str(dist))) as server:
        thread = Thread(target=server.serve_forever, daemon=True)
        thread.start()
        print(f"http://127.0.0.1:{server.server_port}/", flush=True)
        try:
            while True:
                sleep(0.7)
                current = inputs(site, reference)
                if current == state:
                    continue
                state = current
                try:
                    build(options)
                except (ValueError, OSError, subprocess.CalledProcessError) as error:
                    print(error, file=sys.stderr, flush=True)
                    continue
                revision = str(int(revision) + 1)
        except KeyboardInterrupt:
            pass
        finally:
            server.shutdown()
