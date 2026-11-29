"""Reproducible, full-repertoire web fonts and measured local fallback metrics.

Ordinary journal builds call --verify (standard library only). Regeneration and
--check require requirements-fonts.txt and the hash-pinned calibration fonts.
--verify-tables decodes WOFF2 and compares every OpenType table with its source.
"""
from __future__ import annotations

import argparse
from decimal import Decimal, localcontext
from fractions import Fraction
import hashlib
from importlib.metadata import version
import io
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "apps/journal/assets"
OUT = ASSETS / "web-fonts"
CORPUS = ROOT / "tools/journal/font-corpus.json"
REVISION = "24146fff583e039a916b8f3208254932c4996a33"
VERSIONS = {"fonttools": "4.61.1", "Brotli": "1.1.0", "uharfbuzz": "0.52.0"}
SPECS = (
    ("display", "EB Garamond", "EB-Garamond.ttf", "eb-garamond", "EB-Garamond-OFL.txt",
     "60975354018c959c84280622e63519a325076ee334e96c65e312a18fb1f83655"),
    ("serif", "PT Serif", "PT-Serif.ttf", "pt-serif", "PT-Serif-OFL.txt",
     "0638ef6b9c547faff0b143e0668bc997224f5fc73e797f5055e39e29c6e2b004"),
    ("sans", "PT Sans", "PT-Sans.ttf", "pt-sans", "PT-Sans-OFL.txt",
     "c714eabe5798901318eaea4224306de43298ae5418307353f889188207bc26a4"),
    ("math", "Latin Modern Math", "latinmodern-math.otf", "latin-modern-math", "GUST-FONT-LICENSE.txt",
     "6075562b771f8b82f0c179e363389684f2dd09de30038269e2628e504bd7be0f"),
)
FALLBACKS = {
    "serif": (
        ("liberation/LiberationSerif-Regular.ttf", "9caef765d2e891c10dd73658894f01e660fe0c1c83e0bda7d6edf561d8f623d4"),
        ("dejavu/DejaVuSerif.ttf", "8cb29f7db250ebb2551a6ce2c1e0bfd5a0eb520e9e233370db0493e82e1f36f7"),
    ),
    "sans": (
        ("liberation/LiberationSans-Regular.ttf", "bade59d822652f76e6941aa87b40a87c13d1cc70db98ededb5011127efafd1d3"),
        ("dejavu/DejaVuSans.ttf", "57f73e11f51999432bf7ab22ce55b6f945d5eca1bf824404cfa9ec2e3718c84e"),
    ),
}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def serialized(value) -> bytes:
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def percentage(value: Fraction) -> str:
    with localcontext() as context:
        context.prec = 40
        return format(Decimal(value.numerator) * 100 / Decimal(value.denominator), ".6f") + "%"


def checked_bytes(path: Path, expected: str) -> bytes:
    data = path.read_bytes()
    if digest(data) != expected:
        raise ValueError(f"Source hash mismatch: {path}. Review and explicitly repin the source.")
    return data


def font_tools():
    from fontTools.ttLib import TTFont
    from fontTools.ttLib.woff2 import WOFF2FlavorData
    return TTFont, WOFF2FlavorData


def raw_tables(font) -> dict[str, bytes]:
    return {str(tag): font.reader[tag] for tag in font.reader.keys()}


def normalized_table(tag: str, data: bytes) -> bytes:
    if tag != "head":
        return data
    # WOFF2 necessarily rewrites the SFNT checksum and marks its lossless
    # container transform (head.flags bit 11). No outline/metric/name changes.
    data = bytearray(data)
    data[8:12] = b"\0" * 4
    flags = int.from_bytes(data[16:18], "big") & ~(1 << 11)
    data[16:18] = flags.to_bytes(2, "big")
    return bytes(data)


def equivalent(source: bytes, encoded: bytes) -> dict:
    TTFont, _ = font_tools()
    original = TTFont(io.BytesIO(source), lazy=True, recalcTimestamp=False)
    decoded = TTFont(io.BytesIO(encoded), lazy=True, recalcTimestamp=False)
    if decoded.flavorData.metaData or decoded.flavorData.privData:
        raise ValueError("WOFF2 must not add or replace font metadata")
    before, after = raw_tables(original), raw_tables(decoded)
    if before.keys() != after.keys():
        raise ValueError("WOFF2 changed the set of OpenType tables")
    for tag, data in before.items():
        if normalized_table(tag, data) != normalized_table(tag, after[tag]):
            raise ValueError(f"WOFF2 altered OpenType table {tag!r}")
    if original.getGlyphOrder() != decoded.getGlyphOrder():
        raise ValueError("WOFF2 changed glyph order")
    if original.getBestCmap() != decoded.getBestCmap():
        raise ValueError("WOFF2 changed the character map")
    if original["hmtx"].metrics != decoded["hmtx"].metrics:
        raise ValueError("WOFF2 changed horizontal advances")
    cmap = original.getBestCmap()
    units = original["head"].unitsPerEm
    result = {
        "tables": sorted(before),
        "table_sha256": {tag: digest(normalized_table(tag, before[tag])) for tag in sorted(before)},
        "glyph_count": len(original.getGlyphOrder()),
        "cmap_codepoints": len(cmap),
        "units_per_em": units,
        "zero_advance_em": original["hmtx"].metrics[cmap[ord("0")]][0] / units,
        "font_version": original["name"].getDebugName(5),
    }
    original.close()
    decoded.close()
    return result


def compress(source: bytes) -> bytes:
    TTFont, WOFF2FlavorData = font_tools()
    font = TTFont(io.BytesIO(source), lazy=True, recalcTimestamp=False)
    font.flavor = "woff2"
    # Brotli compression, without glyf/loca/hmtx transforms or subsetting.
    # This permits byte-level equality of *all* original non-head tables.
    font.flavorData = WOFF2FlavorData(transformedTables=set())
    output = io.BytesIO()
    font.save(output, reorderTables=False)
    font.close()
    return output.getvalue()


def shaped_widths(data: bytes, samples: list[str]) -> tuple[int, list[int]]:
    import uharfbuzz as hb
    face = hb.Face(data)
    font = hb.Font(face)
    font.scale = (face.upem, face.upem)
    widths = []
    for text in samples:
        buffer = hb.Buffer()
        buffer.add_str(text)
        buffer.guess_segment_properties()
        buffer.language = "ru"
        buffer.direction = "ltr"
        hb.shape(font, buffer, {"kern": True, "liga": True})
        if any(info.codepoint == 0 for info in buffer.glyph_infos):
            raise ValueError(f"Calibration sample contains a missing glyph: {text}")
        widths.append(sum(position.x_advance for position in buffer.glyph_positions))
    return face.upem, widths


def calibrate(family: str, role: str, source: bytes, corpus: dict, fallback_root: Path):
    TTFont, _ = font_tools()
    target = TTFont(io.BytesIO(source), lazy=True)
    samples = corpus["samples"][role]
    target_units, target_widths = shaped_widths(source, samples)
    result, css, aliases = [], [], []
    for relative, expected_hash in FALLBACKS["sans" if role == "sans" else "serif"]:
        data = checked_bytes(fallback_root / relative, expected_hash)
        fallback = TTFont(io.BytesIO(data), lazy=True)
        fallback_family = fallback["name"].getDebugName(1)
        alias = f"Tuloma {family} Fallback {fallback_family}"
        aliases.append(alias)
        units, widths = shaped_widths(data, samples)
        ratios = [Fraction(f * target_units, t * units) for f, t in zip(widths, target_widths)]
        # Minimize equally weighted squared relative width error, not just the
        # error of the longest paragraph. All arithmetic until CSS is rational.
        adjustment = sum(ratios) / sum(ratio * ratio for ratio in ratios)
        ascent = Fraction(target["hhea"].ascent, target_units) / adjustment
        descent = Fraction(abs(target["hhea"].descent), target_units) / adjustment
        line_gap = Fraction(target["hhea"].lineGap, target_units) / adjustment
        errors = [float(adjustment * ratio - 1) for ratio in ratios]
        local_names = list(dict.fromkeys(fallback["name"].getDebugName(i) for i in (4, 6)))
        css.append("\n".join((
            "@font-face {", f'  font-family: "{alias}";',
            "  src: " + ", ".join(f'local("{name}")' for name in local_names) + ";",
            "  font-style: normal; font-weight: 400;",
            f"  size-adjust: {percentage(adjustment)};",
            f"  ascent-override: {percentage(ascent)};",
            f"  descent-override: {percentage(descent)};",
            f"  line-gap-override: {percentage(line_gap)};", "}",
        )))
        result.append({
            "family": fallback_family, "alias": alias, "local_names": local_names,
            "file": relative, "sha256": expected_hash,
            "font_version": fallback["name"].getDebugName(5),
            "units_per_em": units, "target_units_per_em": target_units,
            "fallback_advance_units": widths, "target_advance_units": target_widths,
            "size_adjust": percentage(adjustment), "ascent_override": percentage(ascent),
            "descent_override": percentage(descent), "line_gap_override": percentage(line_gap),
            "relative_width_error_pct": [round(e * 100, 6) for e in errors],
            "rms_relative_width_error_pct": round((sum(e * e for e in errors) / len(errors)) ** 0.5 * 100, 6),
            "max_abs_relative_width_error_pct": round(max(abs(e) for e in errors) * 100, 6),
        })
        fallback.close()
    target.close()
    return result, css, aliases


def generate(fallback_root: Path) -> dict[str, bytes]:
    for package, expected in VERSIONS.items():
        if version(package) != expected:
            raise ValueError(f"Expected {package}=={expected}; install requirements-fonts.txt")
    import uharfbuzz as hb
    corpus_bytes = CORPUS.read_bytes()
    corpus = json.loads(corpus_bytes)
    outputs, faces, fonts, preload, families, measurements = {}, [], [], [], {}, {}
    for role, family, name, slug, license_name, expected in SPECS:
        source_path = ASSETS / "fonts" / name
        source = checked_bytes(source_path, expected)
        encoded = compress(source)
        invariants = equivalent(source, encoded)
        filename = f"{slug}.{digest(encoded)[:16]}.woff2"
        href = "assets/web-fonts/" + filename
        outputs[filename] = encoded
        faces.append("\n".join((
            "@font-face {", f'  font-family: "{family}";',
            f'  src: url("{filename}") format("woff2");',
            "  font-style: normal; font-weight: 400; font-display: optional;", "}",
        )))
        aliases = []
        if role != "math":
            measurement, fallback_faces, aliases = calibrate(family, role, source, corpus, fallback_root)
            measurements[role] = measurement
            faces.extend(fallback_faces)
        generic = {"display": "Georgia, serif", "serif": "Georgia, serif", "sans": "Arial, sans-serif", "math": "math"}[role]
        families[role] = ", ".join(f'"{item}"' for item in [family, *aliases]) + ", " + generic
        license_path = ASSETS / "fonts" / license_name
        fonts.append({
            "family": family, "role": "math" if role == "math" else "text", "css_variable": role,
            "source_path": source_path.relative_to(ROOT).as_posix(), "source_sha256": expected,
            "source_bytes": len(source), "href": href, "sha256": digest(encoded), "bytes": len(encoded),
            "license_href": "assets/fonts/" + license_name, "license_sha256": digest(license_path.read_bytes()),
            "font_display": "optional", **invariants,
        })
        preload.append({"family": family, "role": "math" if role == "math" else "text", "href": href, "type": "font/woff2"})
    css = ("/* Generated by tools/journal/fonts.py; see tools/journal/fonts.md. */\n"
           + "\n".join(faces) + "\n:root {\n"
           + "\n".join(f"  --{role}: {stack};" for role, stack in families.items()) + "\n}\n").encode()
    css_name = f"fonts.{digest(css)[:16]}.css"
    outputs[css_name] = css
    manifest = {
        "schema_version": 1, "source_revision": REVISION,
        "css_href": "assets/web-fonts/" + css_name, "css_sha256": digest(css),
        "preload": preload, "families": families, "fonts": fonts,
        "encoding": {"format": "WOFF2", "subsetting": False, "transformed_tables": [],
                     "head_exceptions": ["checkSumAdjustment", "flags bit 11"], "tool_versions": VERSIONS},
        "calibration": {
            "corpus_path": CORPUS.relative_to(ROOT).as_posix(), "corpus_sha256": digest(corpus_bytes),
            "harfbuzz_version": hb.version_string(), "language": "ru", "direction": "ltr",
            "features": {"kern": True, "liga": True},
            "method": "s = sum(r_i)/sum(r_i^2); r_i = fallback_width_em/target_width_em; equal weight per shaped sample",
            "vertical_metrics": "target hhea ascent, abs(descent), lineGap divided by target UPEM and size-adjust",
            "scope": "normal style, weight 400, fixed corpus and exact source SHA256; residuals are measurements, not universal bounds",
            "measurements": measurements,
        },
    }
    outputs["manifest.json"] = serialized(manifest)
    return outputs


def verify(directory: Path = OUT, tables: bool = False) -> dict:
    manifest = json.loads((directory / "manifest.json").read_bytes())
    if manifest.get("schema_version") != 1:
        raise ValueError("Unsupported font manifest version")
    if len(manifest["fonts"]) != 4 or len(manifest["preload"]) != 4:
        raise ValueError("The journal needs exactly three text faces and one math face")
    corpus = manifest["calibration"]
    checked_bytes(ROOT / corpus["corpus_path"], corpus["corpus_sha256"])
    css = checked_bytes(directory / Path(manifest["css_href"]).name, manifest["css_sha256"])
    if manifest["css_sha256"][:16] not in manifest["css_href"]:
        raise ValueError("Font CSS filename is not content-addressed")
    expected_files = {"manifest.json", Path(manifest["css_href"]).name}
    for entry, preload in zip(manifest["fonts"], manifest["preload"]):
        source = checked_bytes(ROOT / entry["source_path"], entry["source_sha256"])
        encoded = checked_bytes(directory / Path(entry["href"]).name, entry["sha256"])
        checked_bytes(ASSETS / Path(entry["license_href"]).relative_to("assets"), entry["license_sha256"])
        if not encoded.startswith(b"wOF2") or len(encoded) != entry["bytes"]:
            raise ValueError(f"Invalid WOFF2 asset: {entry['href']}")
        if entry["sha256"][:16] not in entry["href"] or Path(entry["href"]).name.encode() not in css:
            raise ValueError("Font CSS/hash path mismatch")
        if preload != {"family": entry["family"], "role": entry["role"], "href": entry["href"], "type": "font/woff2"}:
            raise ValueError("Preload does not match CSS font resource")
        if tables:
            audited = equivalent(source, encoded)
            if any(entry[key] != value for key, value in audited.items()):
                raise ValueError(f"Font invariant manifest mismatch: {entry['family']}")
            if entry["role"] == "math" and "MATH" not in audited["tables"]:
                raise ValueError("Math font lost its MATH table")
        expected_files.add(Path(entry["href"]).name)
    if {p.name for p in directory.iterdir() if p.is_file()} != expected_files:
        raise ValueError("Unexpected or missing generated font assets; regenerate")
    return manifest


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="regenerate in memory and compare every byte")
    mode.add_argument("--verify", action="store_true", help="verify checked-in asset/source hashes; no third-party dependencies")
    mode.add_argument("--verify-tables", action="store_true", help="also decode and compare every OpenType table")
    parser.add_argument("--fallback-root", type=Path, default=Path("/usr/share/fonts/truetype"))
    args = parser.parse_args()
    try:
        if args.verify or args.verify_tables:
            manifest = verify(tables=args.verify_tables)
        else:
            outputs = generate(args.fallback_root)
            if args.check:
                if not OUT.is_dir() or {p.name for p in OUT.iterdir() if p.is_file()} != set(outputs):
                    raise ValueError("Generated font file set differs; run fonts.py")
                for name, data in outputs.items():
                    if (OUT / name).read_bytes() != data:
                        raise ValueError(f"Generated font asset is stale: {name}")
            else:
                OUT.mkdir(parents=True, exist_ok=True)
                for path in OUT.iterdir():
                    if path.is_file() and path.name not in outputs:
                        path.unlink()
                for name, data in outputs.items():
                    (OUT / name).write_bytes(data)
            manifest = verify(tables=True)
    except (ValueError, OSError, ImportError) as error:
        parser.exit(1, f"Font audit failed: {error}\n")
    original = sum(entry["source_bytes"] for entry in manifest["fonts"])
    compressed = sum(entry["bytes"] for entry in manifest["fonts"])
    print(f"Fonts verified: 4 full-repertoire faces; {original:,} -> {compressed:,} bytes ({100 * compressed / original:.1f}%).")
    if args.verify_tables or args.check or not args.verify:
        print("All original OpenType tables preserved; only head checksum/transform flag normalized.")


if __name__ == "__main__":
    main()
