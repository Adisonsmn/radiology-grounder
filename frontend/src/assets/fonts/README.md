# Fonts for the PDF report

`NotoSans-Regular.subset.ttf` and `NotoSans-Bold.subset.ttf` are embedded in the PDF made by
"Unduh PDF" (jsPDF needs the TrueType data; it embeds only the glyphs a document uses). They are
fetched only when the button is clicked.

- Source: Noto Sans Regular/Bold (hinted TTF) and Noto Sans Math Regular from
  <https://github.com/notofonts/notofonts.github.io>, © The Noto Project Authors.
- License: SIL Open Font License 1.1, see `OFL.txt` (modified fonts may be redistributed under OFL).
- Changes: subset with fontTools `pyftsubset` to U+0020–007E, U+00A0–017F, Greek U+0370–03FF (τ),
  U+2010–2027, U+2030–203A, U+20AC, U+2122, U+2190–2199, U+2212, U+00D7; hinting and OpenType layout
  tables removed. Noto Sans has no ≤ ≥ ↔ ≈ ≠, so those five glyphs were taken from Noto Sans Math
  Regular and merged in (also into the bold file).
