"""Stage Pyodide from the official release, validating cached and downloaded files."""
from hashlib import sha256
import json
from pathlib import Path
import shutil
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

VERSION = "0.29.4"
BASE = f"https://cdn.jsdelivr.net/pyodide/v{VERSION}/full/"
PINNED = Path(__file__).with_name(f"pyodide-{VERSION}.json")


def materialize(cache, name, digest):
    path = cache / name
    if path.is_file() and sha256(path.read_bytes()).hexdigest() == digest:
        return path
    print(f"Fetching Pyodide {VERSION}: {name}", flush=True)
    with NamedTemporaryFile(dir=cache, delete=False) as dst:
        tmp = Path(dst.name)
    try:
        with urlopen(BASE + name, timeout=90) as source, tmp.open("wb") as dst:
            shutil.copyfileobj(source, dst)
        if sha256(tmp.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Unexpected SHA-256 for {name}")
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)
    return path


def stage(output, cache, native_wheel):
    cache.mkdir(parents=True, exist_ok=True)
    output.mkdir(parents=True, exist_ok=True)
    for name, digest in json.loads(PINNED.read_text()).items():
        shutil.copy2(materialize(cache, name, digest), output / name)
    packages = json.loads((output / "pyodide-lock.json").read_text())["packages"]
    required = ["numpy"]
    if native_wheel:
        required += ["micropip", "packaging"]
    for key in required:
        package = packages[key]
        path = materialize(cache, package["file_name"], package["sha256"])
        shutil.copy2(path, output / path.name)
