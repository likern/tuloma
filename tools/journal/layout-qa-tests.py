"""Contract tests for QA routing/isolation without starting a browser/server."""
import importlib.util
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest

spec = importlib.util.spec_from_file_location("layout_qa_server", Path(__file__).with_name("layout-qa-server.py"))
qa = importlib.util.module_from_spec(spec)
spec.loader.exec_module(qa)


class LayoutQAServerTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.candidate, self.baseline = root / "new", root / "old"
        for directory, text in [(self.candidate, "candidate"), (self.baseline, "baseline")]:
            (directory / "assets/fonts").mkdir(parents=True)
            (directory / "index.html").write_text(f'<html><head><link rel="stylesheet" href="/assets/main.css"></head><body><h1>{text}</h1></body></html>')
            (directory / "assets/fonts/sample.1234.woff2").write_bytes(b"unaltered font bytes\x00\xff")
            (directory / "assets/main.css").write_text('@font-face{font-family:X;src:url("/assets/fonts/sample.1234.woff2");font-display:optional}')
            (directory / "assets/orientation.js").write_text("export const value=42;")
        self.candidate.joinpath("_headers").write_text("/assets/*\n  Cache-Control: public, max-age=0, must-revalidate\n/assets/fonts/*.woff2\n  ! Cache-Control\n  Cache-Control: public, max-age=31536000, immutable\n")

    def request(self, path, headers=None):
        handler = qa.Handler.__new__(qa.Handler)
        handler.path = path
        handler.headers = headers or {}
        recorded = []
        handler.server = SimpleNamespace(
            directories={"candidate": self.candidate.resolve(), "baseline": self.baseline.resolve()},
            rules={"candidate": qa.header_rules(self.candidate), "baseline": []},
            record=lambda **kw: recorded.append(kw),
        )
        handler.respond = lambda status, body, content_type="text/plain; charset=utf-8", headers=None, head=False: {
            "status": status, "body": body, "type": content_type, "headers": headers or {}, "requests": recorded}
        return handler.serve(head=False)

    def test_font_bytes_and_etag_survive_cold_url_relocation(self):
        a = self.request("/__layout_case/a/normal/candidate/assets/fonts/sample.1234.woff2")
        b = self.request("/__layout_case/b/normal/candidate/assets/fonts/sample.1234.woff2")
        self.assertEqual(a["body"], b"unaltered font bytes\x00\xff")
        self.assertEqual(a["headers"]["ETag"], b["headers"]["ETag"])
        self.assertEqual(a["type"], "font/woff2")
        self.assertEqual(a["headers"]["cache-control"], "public, max-age=31536000, immutable")

    def test_conditional_warm_request_returns_304(self):
        path = "/__layout_case/warm/normal/candidate/assets/fonts/sample.1234.woff2"
        a = self.request(path)
        b = self.request(path, {"If-None-Match": a["headers"]["ETag"]})
        self.assertEqual(b["status"], 304)
        self.assertEqual(b["body"], b"")

    def test_stylesheet_relocation_preserves_font_policy(self):
        response = self.request("/__layout_case/r/normal/candidate/assets/main.css")
        self.assertEqual(response["body"].decode(), '@font-face{font-family:X;src:url("/__layout_case/r/normal/candidate/assets/fonts/sample.1234.woff2");font-display:optional}')

    def test_measurement_is_injected_only_on_case_html(self):
        ordinary = self.request("/index.html")["body"].decode()
        case = self.request("/__layout_case/r/normal/candidate/index.html")["body"].decode()
        self.assertNotIn("__TULOMA_LAYOUT_QA_CONFIG__", ordinary)
        self.assertIn("__TULOMA_LAYOUT_QA_CONFIG__", case)
        self.assertIn('href="/__layout_case/r/normal/candidate/assets/main.css"', case)
        self.assertIn("<h1>candidate</h1>", case)

    def test_control_measurement_mode_is_explicit_and_validated(self):
        default = self.request("/__layout_case/r/normal/candidate/index.html")["body"].decode()
        control = self.request("/__layout_case/r/normal/candidate/index.html?measurement=observers-only")["body"].decode()
        self.assertIn('"measurement": "geometry"', default)
        self.assertIn('"measurement": "observers-only"', control)
        self.assertEqual(self.request("/__layout_case/r/normal/candidate/index.html?measurement=unknown")["status"], 400)
        ordinary = self.request("/index.html?measurement=observers-only")["body"].decode()
        self.assertNotIn("__TULOMA_LAYOUT_QA_CONFIG__", ordinary)

    def test_baseline_directory_is_explicit_and_separate(self):
        response = self.request("/__layout_case/r/normal/baseline/index.html")
        self.assertIn(b"<h1>baseline</h1>", response["body"])

    def test_traversal_and_unknown_profiles_are_rejected(self):
        for path in ["/__layout_case/r/normal/candidate/../index.html", "/__layout_case/r/normal/candidate/%2e%2e/index.html"]:
            self.assertEqual(self.request(path)["status"], 400)
        self.assertEqual(self.request("/__layout_case/r/unknown/candidate/index.html")["status"], 404)
        outside = Path(self.tmp.name) / "outside.txt"
        outside.write_text("not an asset")
        (self.candidate / "escape").symlink_to(outside)
        self.assertEqual(self.request("/escape")["status"], 403)

    def test_resource_failure_is_targeted_and_not_cacheable(self):
        bad = self.request("/__layout_case/r/fonts-error/candidate/assets/fonts/sample.1234.woff2")
        good = self.request("/__layout_case/r/fonts-error/candidate/assets/orientation.js")
        self.assertEqual(bad["status"], 503)
        self.assertEqual(bad["headers"]["Cache-Control"], "no-store")
        self.assertEqual(good["status"], 200)
        self.assertEqual(good["body"], b"export const value=42;")

    def test_absolute_external_and_relative_urls_are_not_rewritten(self):
        text = '<link href="//cdn.test/x"><link href="https://example.test/x"><a href="#eq">x</a><link href="assets/main.css">'
        self.assertEqual(qa.relocate_root_urls(text, "/__layout_case/r/normal/candidate", ".html"), text)


if __name__ == "__main__":
    unittest.main()
