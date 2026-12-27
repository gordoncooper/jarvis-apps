#!/usr/bin/env python3
"""The fonts in src/web/fonts, cut again from the ones npm carries.

    pip install fonttools brotli
    python3 tools/fonts.py            writes them
    python3 tools/fonts.py --check    says whether what's there is what this makes

They come as variable fonts, one file for every weight. Chromium 68 to 77, which is what a good many
TVs from 2020 and 2021 have inside, piles the letters of such a font on top of each other when it
hints them. So each weight we use is a font of its own, and the three together are the smaller for it.
"""
import hashlib, io, sys, tarfile, urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

HERE = Path(__file__).resolve().parent.parent / "src/web/fonts"
# What it's cut from: package, version, file, and the file's sha256.
BESLEY = ("besley", "5.3.1", "besley-latin-wght-normal.woff2", "45a619033dd926aa09d426017d7c0e347f206b40132eeb4b007201a342cdcb46")
CASLON = ("libre-caslon-condensed", "5.3.2", "libre-caslon-condensed-latin-wght-normal.woff2", "9b75669747335d32e437a7f1b4d300fe62e96df6339e445bd5f8814f374cf740")
CUTS = {"besley-900.woff2": (BESLEY, 900), "caslon-600.woff2": (CASLON, 600), "caslon-700.woff2": (CASLON, 700)}


def fetch(package, version, name, sha):
    url = f"https://registry.npmjs.org/@fontsource-variable/{package}/-/{package}-{version}.tgz"
    with urllib.request.urlopen(url, timeout=60) as r, tarfile.open(fileobj=io.BytesIO(r.read())) as t:
        data = t.extractfile(f"package/files/{name}").read()
    if hashlib.sha256(data).hexdigest() != sha:
        sys.exit(f"{name} isn't the file it was")
    return data


def cut(source, weight):
    font = TTFont(io.BytesIO(source), recalcTimestamp=False)
    font = instancer.instantiateVariableFont(font, {"wght": weight}, updateFontNames=False)
    font.flavor = "woff2"
    out = io.BytesIO()
    font.save(out)
    return out.getvalue()


def main():
    got, off = {s: fetch(*s) for s in (BESLEY, CASLON)}, []
    for name, (source, weight) in CUTS.items():
        data, file = cut(got[source], weight), HERE / name
        if "--check" in sys.argv:
            if not file.exists() or file.read_bytes() != data:
                off.append(name)
        else:
            file.write_bytes(data)
            print(f"{name}: {len(data) / 1000:.1f} KB")
    if off:
        sys.exit(f"not what this makes: {', '.join(off)}")


if __name__ == "__main__":
    main()
