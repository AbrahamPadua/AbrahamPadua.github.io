"""Cut the site's variable fonts down to the range the site draws.

    python3 -m pip install fonttools brotli
    python3 scripts/fonts.py

Newsreader arrives with weights from 200 to 800. Nothing here is lighter than
365 or heavier than 480, counting the spines the library draws on a canvas.
Instrument Sans is never narrower than 93%. Letters, kerning and features stay
as they were, and so does every shape inside the range. Run this again after an
update of the @fontsource packages, or before using a weight outside the range.
"""
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

root = Path(__file__).resolve().parent.parent
source, out = root / 'node_modules/@fontsource-variable', root / 'src/fonts'
serif = {'wght': (360, 480), 'opsz': (10, 72)}
for name, limits in {
    'newsreader/files/newsreader-latin-standard-normal': serif,
    'newsreader/files/newsreader-latin-standard-italic': serif,
    'instrument-sans/files/instrument-sans-latin-wdth-normal': {'wdth': (90, 100)},
}.items():
    path = source / (name + '.woff2')
    font = instancer.instantiateVariableFont(TTFont(path, recalcTimestamp=False), limits)
    font.flavor = 'woff2'
    target = out / path.name
    font.save(target)
    print(path.name, path.stat().st_size, '->', target.stat().st_size)
