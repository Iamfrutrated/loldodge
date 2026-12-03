#!/usr/bin/env python3
"""Bundle the game into an offline HTML file and a short Mac launch guide."""

import argparse
import re
import tempfile
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
STYLE_TAG = '<link rel="stylesheet" href="style.css">'
SCRIPT_TAG = '<script src="game.js"></script>'
INSTRUCTIONS = """Play on a Mac
=============
1. Double-click the ZIP in Finder to extract it.
2. Open the extracted folder and double-click index.html.

If it opens in an editor, Control-click index.html, choose Open With, and
select Safari, Chrome, or Firefox. You can move the HTML file anywhere;
it contains the whole game. No internet, installation, or server is needed.
"""


def build(output):
    template = (ROOT / "index.html").read_text(encoding="utf-8")
    css = (ROOT / "style.css").read_text(encoding="utf-8")
    js = (ROOT / "game.js").read_text(encoding="utf-8")
    for tag in (STYLE_TAG, SCRIPT_TAG):
        if template.count(tag) != 1:
            raise ValueError(f"index.html must contain exactly one {tag}")
    for name, source, tag in (("style.css", css, "style"), ("game.js", js, "script")):
        if re.search(rf"</{tag}(?=[\t\n\f\r />])", source, re.I):
            raise ValueError(f"{name} contains a literal </{tag} ending the inline block")

    replacements = {
        STYLE_TAG: f"<style>\n{css}\n</style>",
        SCRIPT_TAG: f"<script>\n{js}\n</script>",
    }
    html = re.sub("|".join(map(re.escape, replacements)), lambda m: replacements[m[0]], template)

    if output.suffix.lower() != ".zip":
        raise ValueError("the output filename must end in .zip")
    output.parent.mkdir(parents=True, exist_ok=True)
    # Finish the archive before replacing any previous build.
    with tempfile.TemporaryDirectory(dir=output.parent) as tmp:
        staged = Path(tmp) / "bundle.zip"
        with ZipFile(staged, "w") as archive:
            for name, data in (("index.html", html), ("READ ME.txt", INSTRUCTIONS)):
                entry = ZipInfo(name)
                entry.create_system = 3
                entry.external_attr = 0o100644 << 16
                archive.writestr(entry, data.encode("utf-8"), compress_type=ZIP_DEFLATED)
        staged.replace(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("zip_path", nargs="?", type=Path, help="destination .zip file")
    parser.add_argument("-o", "--output", type=Path, help="destination .zip file")
    args = parser.parse_args()
    if args.zip_path and args.output:
        parser.error("specify only one output path")
    output = args.output or args.zip_path or ROOT / "dist" / "loldodge.zip"
    try:
        build(output)
    except (OSError, ValueError) as exc:
        parser.exit(1, f"Packaging failed: {exc}\n")
    print(output.resolve())


if __name__ == "__main__":
    main()
