"""Keep one complete Typst HTML experimental notice per journal build."""
import re
import subprocess
import sys


# Typst 0.15.1: match the whole diagnostic, including its final blank line.
# Changed wording or extra hints deliberately remain visible in full.
HTML_EXPERIMENTAL_NOTICE = (
    b"warning: html export is under active development and incomplete\n"
    b" = hint: its behaviour may change at any time\n"
    b" = hint: do not rely on this feature for production use cases\n"
    b" = hint: see https://github.com/typst/typst/issues/5512 for more information\n\n"
)
_HTML_NOTICE = re.compile(rb"^" + re.escape(HTML_EXPERIMENTAL_NOTICE), re.MULTILINE)


class TypstRunner:
    def __init__(self, stderr=None):
        self.stderr = stderr
        self._seen_html_notice = False

    def filter_stderr(self, data: bytes) -> bytes:
        def retain_first(match):
            if self._seen_html_notice:
                return b""
            self._seen_html_notice = True
            return match.group()

        return _HTML_NOTICE.sub(retain_first, data)

    def run(self, command):
        # stdout remains inherited. Preserve stderr bytes and the real status;
        # capture only lets us remove repetitions of this one known notice.
        result = subprocess.run(command, stderr=subprocess.PIPE)
        output = self.filter_stderr(result.stderr)
        if output:
            stream = self.stderr if self.stderr is not None else sys.stderr.buffer
            stream.write(output)
            stream.flush()
        result.check_returncode()
        return result
