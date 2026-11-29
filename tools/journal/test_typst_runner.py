"""Ensure diagnostic deduplication never hides document warnings or errors."""
from io import BytesIO
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

from typst_runner import HTML_EXPERIMENTAL_NOTICE as NOTICE, TypstRunner


class DiagnosticTests(unittest.TestCase):
    def test_first_full_notice_is_kept_and_repetitions_are_removed(self):
        runner = TypstRunner()
        self.assertEqual(runner.filter_stderr(NOTICE), NOTICE)
        self.assertEqual(runner.filter_stderr(NOTICE * 5), b"")
        self.assertEqual(TypstRunner().filter_stderr(NOTICE), NOTICE)

    def test_other_diagnostics_and_non_utf8_bytes_survive_unchanged(self):
        runner = TypstRunner()
        runner.filter_stderr(NOTICE)
        before = b"error: document failure\n  source: \xff.typ\n\n"
        after = b"warning: pagebreak was ignored during HTML export\n\n"
        self.assertEqual(runner.filter_stderr(before + NOTICE + after), before + after)

    def test_changed_wording_and_additional_hints_are_not_removed(self):
        runner = TypstRunner()
        runner.filter_stderr(NOTICE)
        changed = NOTICE.replace(b"incomplete", b"unstable")
        extended = NOTICE[:-1] + b" = hint: a future additional limitation\n\n"
        self.assertEqual(runner.filter_stderr(changed + extended), changed + extended)

    def test_partial_notice_and_notice_inside_another_message_are_preserved(self):
        runner = TypstRunner()
        runner.filter_stderr(NOTICE)
        partial = NOTICE.split(b" = hint:", 1)[0]
        embedded = b"error: unexpected text: " + NOTICE
        self.assertEqual(runner.filter_stderr(partial + embedded), partial + embedded)


TYPST = os.environ.get("TYPST") or shutil.which("typst")


@unittest.skipUnless(TYPST, "Set TYPST or install Typst 0.15.1 to run compiler probes")
class CompilerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix="tuloma-typst-diagnostics-")
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.stream = BytesIO()
        self.runner = TypstRunner(stderr=self.stream)

    def compile(self, name, source, runner=None):
        manuscript = self.root / f"{name}.typ"
        manuscript.write_text(source)
        return (runner or self.runner).run(
            [TYPST, "compile", "--features", "html", str(manuscript),
             str(self.root / f"{name}.html")]
        )

    def test_six_compilations_show_one_notice_and_next_build_starts_fresh(self):
        for index in range(6):
            result = self.compile(f"page-{index}", "Hello")
            self.assertEqual(result.returncode, 0)
            self.assertIn(NOTICE, result.stderr)
        self.assertEqual(self.stream.getvalue(), NOTICE)
        self.compile("next-build", "Hello", TypstRunner(stderr=self.stream))
        self.assertEqual(self.stream.getvalue(), NOTICE * 2)

    def test_real_document_warning_and_its_source_context_remain_visible(self):
        self.compile("first", "Hello")
        result = self.compile("pagebreak", "#pagebreak()\nHello")
        self.assertEqual(result.returncode, 0)
        output = self.stream.getvalue()
        self.assertEqual(output.count(NOTICE), 1)
        self.assertIn(b"warning: pagebreak was ignored during HTML export", output)
        self.assertIn(b"pagebreak.typ:1:1", output)
        self.assertIn(b"#pagebreak()", output)

    def test_failed_compile_keeps_error_context_and_original_nonzero_status(self):
        self.compile("first", "Hello")
        with self.assertRaises(subprocess.CalledProcessError) as caught:
            self.compile("invalid", "#tuloma_missing_function()")
        self.assertEqual(caught.exception.returncode, 1)
        self.assertIn(NOTICE, caught.exception.stderr)
        output = self.stream.getvalue()
        self.assertEqual(output.count(NOTICE), 1)
        self.assertIn(b"error: unknown variable: tuloma_missing_function", output)
        self.assertIn(b"invalid.typ:1:1", output)
        self.assertIn(b"#tuloma_missing_function()", output)
        self.assertFalse((self.root / "invalid.html").exists())


if __name__ == "__main__":
    unittest.main()
