"""Exercise local build failures in isolated checkouts, not the developer's deps."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[2]
INSTALLED = ROOT / "tools/journal/ssr/node_modules"
INSTALL = "npm ci --ignore-scripts --no-audit --prefix tools/journal/ssr"


class JournalPreflightTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="tuloma-preflight-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name) / "checkout with spaces"
        shutil.copytree(ROOT / "tools/journal", self.root / "tools/journal",
                        ignore=shutil.ignore_patterns("node_modules", "__pycache__"))
        shutil.copytree(ROOT / "packages/tuloma-reference/src",
                        self.root / "packages/tuloma-reference/src",
                        ignore=shutil.ignore_patterns("__pycache__"))
        (self.root / "dist").mkdir()
        self.previous = self.root / "dist/index.html"
        self.previous.write_text("previous successful build")
        self.bin = Path(self.temp.name) / "bin"
        self.bin.mkdir()
        self.typst = self.bin / "typst"
        # A compiler sentinel proves preflight happens before compilation. In
        # the PDF-only case it records dispatch; actual PDFs are checked by CI.
        self.typst.write_text(f"#!{sys.executable}\n" + """
import json, os, pathlib, sys
with open(os.environ['TULOMA_TEST_TYPST_LOG'], 'a') as log:
    log.write(json.dumps(sys.argv[1:]) + '\\n')
if sys.argv[1:] == ['--version']:
    print('typst 0.15.1')
else:
    pathlib.Path(sys.argv[-1]).write_bytes(b'PDF-only dispatch sentinel')
""")
        self.typst.chmod(0o755)
        self.log = Path(self.temp.name) / "typst-calls.jsonl"

    def run_build(self, *arguments, node=True):
        env = os.environ.copy()
        env["TULOMA_TEST_TYPST_LOG"] = str(self.log)
        if not node:
            env["PATH"] = str(self.bin)
        return subprocess.run(
            [sys.executable, str(self.root / "tools/journal/build.py"),
             "--typst", str(self.typst), *arguments],
            cwd=self.temp.name, env=env, text=True, capture_output=True,
            timeout=60,
        )

    def assert_early_failure(self, result, cause):
        self.assertEqual(result.returncode, 1, result.stdout + result.stderr)
        self.assertIn(cause, result.stderr)
        self.assertIn(INSTALL, result.stderr)
        self.assertNotIn("Traceback", result.stderr)
        self.assertNotIn("CalledProcessError", result.stderr)
        self.assertEqual(self.previous.read_text(), "previous successful build")
        self.assertFalse((self.root / ".cache").exists())
        self.assertEqual([json.loads(line) for line in self.log.read_text().splitlines()],
                         [["--version"]])

    def install_fixture(self):
        shutil.copytree(INSTALLED, self.root / "tools/journal/ssr/node_modules")

    def test_missing_node_fails_before_compilation_and_preserves_dist(self):
        self.assert_early_failure(self.run_build(node=False), "HTML builds require Node.js")

    @unittest.skipUnless(shutil.which("node"), "Node.js is needed to exercise module resolution")
    def test_fresh_checkout_reports_exact_install_command(self):
        self.assert_early_failure(self.run_build(), "Cannot find package '@lit-labs/ssr'")

    @unittest.skipUnless(shutil.which("node"), "Node.js is needed to exercise warning propagation")
    def test_successful_preflight_preserves_node_warnings(self):
        helper = self.root / "tools/journal/ssr/render-orientation.mjs"
        helper.write_text("process.emitWarning('preflight warning sentinel');\n"
                          "export async function checkDependencies() {}\n")
        code = ("import sys; sys.path.insert(0, sys.argv[1]); "
                "from orientation_shells import check_orientation_dependencies; "
                "check_orientation_dependencies()")
        result = subprocess.run([sys.executable, "-c", code, str(self.root / "tools/journal")],
                                cwd=self.temp.name, text=True, capture_output=True, timeout=20)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("Warning: preflight warning sentinel", result.stderr)

    @unittest.skipUnless(INSTALLED.is_dir() and shutil.which("node"), INSTALL)
    def test_partial_transitive_install_is_detected(self):
        self.install_fixture()
        shutil.rmtree(self.root / "tools/journal/ssr/node_modules/lit-html")
        self.assert_early_failure(self.run_build(), "Cannot find package 'lit-html'")

    @unittest.skipUnless(INSTALLED.is_dir() and shutil.which("node"), INSTALL)
    def test_wrong_installed_version_is_detected(self):
        self.install_fixture()
        package = self.root / "tools/journal/ssr/node_modules/lit/package.json"
        data = json.loads(package.read_text())
        data["version"] = "0.0.0"
        package.write_text(json.dumps(data))
        self.assert_early_failure(self.run_build(), "Unexpected lit version")

    def test_pdf_only_does_not_require_node_or_ssr_packages(self):
        shutil.copytree(ROOT / "apps/journal", self.root / "apps/journal",
                        ignore=shutil.ignore_patterns("__pycache__"))
        result = self.run_build("--pdf-only", node=False)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        self.assertEqual(self.previous.read_text(), "previous successful build")
        articles = list((self.root / "apps/journal/articles").glob("*.typ"))
        self.assertEqual(len(list((self.root / "dist/pdf").glob("*.pdf"))), len(articles))
        calls = [json.loads(line) for line in self.log.read_text().splitlines()]
        self.assertEqual(len(calls), len(articles) + 1)
        self.assertTrue(all(call[-1].endswith(".pdf") for call in calls[1:]))


if __name__ == "__main__":
    unittest.main()
