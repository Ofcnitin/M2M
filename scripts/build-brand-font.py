#!/usr/bin/env python3
"""Subsets a font to the glyphs of the app name ("M2m") and writes WOFF. Needs: pip install fonttools. Usage: build-brand-font.py SOURCE OUT.woff"""
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

src, out = sys.argv[1], sys.argv[2]
opts = subset.Options(); opts.flavor = "woff"; opts.layout_features = []; opts.name_IDs = [1, 2]; opts.hinting = False; opts.desubroutinize = True
font = TTFont(src); s = subset.Subsetter(opts); s.populate(text="M2m"); s.subset(font)
font.flavor = "woff"; font.save(out)
print(f"wrote {out}")
