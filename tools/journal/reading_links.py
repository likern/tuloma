"""Resolve cross-article backlinks in rendered HTML without a browser or server."""
from collections import defaultdict
from html import escape
from html.parser import HTMLParser
from pathlib import Path
import re
import sys
from urllib.parse import urlsplit


SLOT = re.compile(r'<span data-backlinks="([a-z][a-z0-9-]*)"></span>')


class Article(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.path = path
        self.html = path.read_text(encoding="utf-8")
        self.title = ""
        self.targets = set()
        self.links = []
        self.div_sources = []
        self.feed(self.html)
        self.close()
        slots = SLOT.findall(self.html)
        if len(slots) != len(set(slots)) or set(slots) - self.targets:
            raise ValueError(f"{path.name}: repeated or unanchored backlink slot")
        self.slots = set(slots)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if identifier := attrs.get("id"):
            self.targets.add(identifier)
        if tag == "meta" and attrs.get("property") == "og:title":
            self.title = " ".join(attrs["content"].split()).removesuffix(" · Тулома")
        if tag == "div":
            source = self.div_sources[-1] if self.div_sources else (None, None)
            if "data-source-label" in attrs:
                source = (attrs.get("id"), attrs["data-source-label"])
            self.div_sources.append(source)
        if tag == "a" and "reading-link" in attrs.get("class", "").split():
            source, label = self.div_sources[-1] if self.div_sources else (None, None)
            self.links.append((attrs["href"], source, label))

    def handle_endtag(self, tag):
        if tag == "div":
            self.div_sources.pop()


def resolve(directory):
    articles = {}
    for path in sorted(directory.glob("*.html")):
        page = Article(path)
        if page.slots or page.links:
            articles[path.name] = page

    incoming = defaultdict(dict)
    for name, page in articles.items():
        for href, source, label in page.links:
            url = urlsplit(href)
            target = articles.get(url.path.removeprefix("./"))
            anchor = url.fragment or "article-start"
            if (url.scheme or url.netloc or url.query or not target or target is page
                    or anchor not in target.slots or source not in page.slots or not label):
                raise ValueError(f"{name}#{source}: unresolved reading link {href}")
            incoming[target.path.name, anchor][name, source] = f"«{page.title}» · {' '.join(label.split())}"

    for name, page in articles.items():
        def backlinks(match):
            entries = incoming.get((name, match[1]), {})
            if not entries:
                return ""
            links = " ".join(
                f'<a href="{escape(filename)}#{escape(anchor)}">{escape(label)}</a>'
                for (filename, anchor), label in entries.items()
            )
            return ('<nav class="reading-backlinks" aria-label="Переход к месту упоминания">'
                    '<span>К месту в тексте</span> ' + links + '</nav>')
        page.path.write_text(SLOT.sub(backlinks, page.html), encoding="utf-8")


if __name__ == "__main__":
    resolve(Path(sys.argv[1]))
