"""Keep native Typst MathML and stabilize the journal’s bibliography URLs."""
from html import escape
from html.parser import HTMLParser
import re
import xml.etree.ElementTree as ET


class RefParser(HTMLParser):
    def __init__(self, sources):
        super().__init__()
        self.sources = sources
        self.active = None
        self.ids = {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "li":
            self.active = attrs.get("id")
        elif tag == "a" and self.active and attrs.get("href") in self.sources:
            self.ids[self.active] = "ref-" + self.sources[attrs["href"]]

    def handle_endtag(self, tag):
        if tag == "li":
            self.active = None

def reference_anchors(page, bibliography):
    """Retain the existing journal URLs while allowing Typst to assign numbers."""
    urls = {}
    notes = {}
    for entry in re.split(r"(?m)^@", bibliography.read_text())[1:]:
        key = re.match(r"\w+\{([^,]+),", entry)[1]
        notes["ref-" + key] = re.findall(r"\\href\{([^}]+)\}\{([^}]+)\}", entry)
        for field, value in re.findall(r"(?mi)^\s*(doi|url)\s*=\s*\{([^}]+)\}", entry):
            urls[("https://doi.org/" if field.lower() == "doi" else "") + value] = key
    parser = RefParser(urls)
    parser.feed(page)
    page = re.sub(r'\b(id|href)="(#?)(loc-\d+)"',
                  lambda m: f'{m[1]}="{m[2]}{parser.ids.get(m[3], m[3])}"', page)

    def style_entry(match):
        identifier, number, details = match.groups()
        for url, label in notes.get(identifier, []):
            label = escape(label, quote=False)
            href = escape(url, quote=True)
            # The note is plain text in the compiler output. Reattach the BibTeX
            # link in the static HTML, including for readers with scripts disabled.
            parts = re.split(r"(<[^>]+>)", details)
            for i in range(0, len(parts), 2):
                if label in parts[i]:
                    parts[i] = parts[i].replace(label, f'<a href="{href}">{label}</a>', 1)
                    break
            details = "".join(parts)
        return (f'<li id="{identifier}" class="csl-entry">'
                f'<span class="prefix csl-left-margin">{number}</span>'
                f'<div class="csl-right-inline">{details.strip()}</div></li>')

    return re.sub(r'<li id="([^"]+)"><span class="prefix">(.*?)</span>(.*?)</li>',
                  style_entry, page, flags=re.S)


def journal_math(page):
    # Keep short expressions compact. Fences around fractions, roots and matrices
    # retain native stretching.
    def space_math(match):
        math = ET.fromstring(match[0])
        for parent in math.iter():
            tall = any(parent.find(".//" + tag) is not None
                       for tag in ("mfrac", "msqrt", "mroot", "mtable"))
            for node in parent:
                ch = node.text
                if node.tag != "mo" or ch not in ("(", ")", "[", "]", "{", "}") or "form" in node.attrib:
                    continue
                node.set("form", "prefix" if ch in "([{" else "postfix")
                node.set("lspace", "0em")
                node.set("rspace", "0em")
                if not tall and "stretchy" not in node.attrib:
                    node.set("stretchy", "false")
        return ET.tostring(math, encoding="unicode", short_empty_elements=False)
    return re.sub(r"<math(?: [^>]*)?>.*?</math>", space_math, page, flags=re.S)
