#!/usr/bin/env python3
"""
The letters for the web, packed small: python3 scripts/fonts.py   (needs: pip install fonttools brotli)

The packages carry every letter these typefaces have, unpacked, and a browser fetched all of it: 1.4 MB.
This keeps the alphabets of Europe, the Americas and Vietnam, and what is used to write times and sums.
Anything else in a title comes from the device, as it does for a script the typeface never had.
"""
from pathlib import Path
from fontTools import subset

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / "node_modules/@expo-google-fonts"
WORDS = "U+0020-007E,U+00A0-024F,U+0259,U+02B9-02DD,U+0300-0341,U+0370-03FF,U+0400-045F,U+0490-0493,U+1E00-1EFF,U+2010-2027,U+2030-203A,U+2044,U+2070-208E,U+20A0-20BF,U+2116,U+2122,U+2190-2199,U+2212,U+2215,U+2219,U+221E,U+2248,U+2260-2265"
FILES = {
    "Sofia": ("sofia-sans/400Regular/SofiaSans_400Regular.ttf", WORDS),
    "SofiaSemi": ("sofia-sans/600SemiBold/SofiaSans_600SemiBold.ttf", WORDS),
    "SofiaHeavy": ("sofia-sans/800ExtraBold/SofiaSans_800ExtraBold.ttf", WORDS),
    "SofiaLabel": ("sofia-sans-condensed/700Bold/SofiaSansCondensed_700Bold.ttf", WORDS),
    "SofiaCondensed": ("sofia-sans-extra-condensed/800ExtraBold/SofiaSansExtraCondensed_800ExtraBold.ttf", WORDS),
    "Bricolage": ("bricolage-grotesque/400Regular/BricolageGrotesque_400Regular.ttf", WORDS),
    "BricolageSemi": ("bricolage-grotesque/600SemiBold/BricolageGrotesque_600SemiBold.ttf", WORDS),
    "BricolageHeavy": ("bricolage-grotesque/800ExtraBold/BricolageGrotesque_800ExtraBold.ttf", WORDS),
    "Atkinson": ("atkinson-hyperlegible-next/400Regular/AtkinsonHyperlegibleNext_400Regular.ttf", WORDS),
    "AtkinsonBold": ("atkinson-hyperlegible-next/700Bold/AtkinsonHyperlegibleNext_700Bold.ttf", WORDS),
    "Mono": ("jetbrains-mono/400Regular/JetBrainsMono_400Regular.ttf", WORDS),
    "MonoBold": ("jetbrains-mono/700Bold/JetBrainsMono_700Bold.ttf", WORDS),
}
out = ROOT / "assets/fonts"
out.mkdir(parents=True, exist_ok=True)
for name, (path, keep) in FILES.items():
    to = out / f"{name}.woff2"
    # Coding ligatures and the like are left behind; accents, spacing and even-width digits are not.
    subset.main([str(LIB / path), f"--unicodes={keep}", "--layout-features=kern,liga,mark,mkmk,ccmp,locl,tnum,lnum,pnum,frac", "--flavor=woff2", "--no-hinting", "--drop-tables+=DSIG", f"--output-file={to}"])
    print(f"{(LIB / path).stat().st_size // 1024:>4} KB -> {to.stat().st_size // 1024:>3} KB  {to.name}")
