# Bundled fonts and their licences

RuleForge bundles three WOFF2 font files from two families. Both families are licensed under the
SIL Open Font License, Version 1.1. The licence files in this directory are the unmodified upstream
`OFL.txt` files from the Google Fonts repository, including their original copyright notices.

| Font file (`src/ui/fonts/`) | Family (from the font's `name` table) | Copyright notice (from the font's `name` table) | Licence file |
|---|---|---|---|
| `AtkinsonHyperlegible-400.woff2` | Atkinson Hyperlegible, Regular (v1.006) | Copyright 2020 Braille Institute of America, Inc. | `OFL-AtkinsonHyperlegible.txt` |
| `AtkinsonHyperlegible-700.woff2` | Atkinson Hyperlegible, Bold (v1.006) | Copyright 2020 Braille Institute of America, Inc. | `OFL-AtkinsonHyperlegible.txt` |
| `BigShouldersDisplay-600.woff2` | Big Shoulders Display, variable font, `wght` axis 100–900 (v2.002) | Copyright 2019 The Big Shoulders Project Authors (https://github.com/xotypeco/big_shoulders) | `OFL-BigShouldersDisplay.txt` |

The file name `BigShouldersDisplay-600.woff2` comes from the design prototype. The file is the variable
font, and the app uses it for weights 600–800.

## Provenance of the licence files

| Licence file | Source (retrieved read-only 2026-11-29) | SHA-256 |
|---|---|---|
| `OFL-AtkinsonHyperlegible.txt` | https://raw.githubusercontent.com/google/fonts/main/ofl/atkinsonhyperlegible/OFL.txt (same file as https://github.com/google/fonts/blob/main/ofl/atkinsonhyperlegible/OFL.txt) | `f32d22b3908fcad2c86a74000614ec22e6a7f66ea7e867e616026a27aebdc143` |
| `OFL-BigShouldersDisplay.txt` | https://raw.githubusercontent.com/google/fonts/main/ofl/bigshouldersdisplay/OFL.txt (same file as https://github.com/google/fonts/blob/main/ofl/bigshouldersdisplay/OFL.txt) | `338f9c050f19daeda1d597243faf79f3a3d437c338af58cb7047617d0ce08771` |

How the files were checked: the first line of each `OFL.txt` matches, character for character, the
copyright string (name ID 0) embedded in the corresponding font files. Each font also carries the licence
URL `https://scripts.sil.org/OFL` (name ID 14). The SIL OFL 1.1 text that follows each file's own header is
identical in both files.

The font files are byte-identical copies of those supplied with the RuleForge frontend design prototype.
Their SHA-256 values are:
`d64ba838ef5472bba248620ec4fd8b5aa7cf0db2908e0bb230600caf279ba7bc` (Atkinson 400),
`140e2bd25a7315c8a062508391426b0d8c3297400c947b8d847be28f73a199f0` (Atkinson 700) and
`698f9960927e7b5a0c38e5bf388cd0a6e42d855062fe70366cf5057664e39401` (Big Shoulders Display).
