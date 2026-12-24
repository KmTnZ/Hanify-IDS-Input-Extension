# Bundled editor fonts

The editor uses locally bundled webfont files. The font packages are pinned in the root `package.json`; Vite resolves their CSS and WOFF2 subsets during the production build, so the deployed page does not request font files from Google Fonts or a third-party CDN.

| UI option | Typeface | Package | Upstream / license |
|---|---|---|---|
| 黑体 | Noto Sans SC | `@fontsource/noto-sans-sc@5.3.2` | SIL Open Font License 1.1 |
| 宋体 | Noto Serif SC | `@fontsource/noto-serif-sc@5.3.2` | SIL Open Font License 1.1 |
| 仿宋 | Zhuque Fangsong (朱雀仿宋) | `@free-fonts/zhuque-fangsong@1.0.0` | SIL Open Font License 1.1; upstream v0.212 is a technical preview |
| 楷体 | AR PL KaitiM GB (文鼎 PL 简中楷) | `@free-fonts/arphic-kaitim-gb@1.0.0` | Arphic Public License |

The license texts are retained in this directory. The webfont packages provide subsetted WOFF2 files and matching CSS unicode ranges; only subsets needed by the text are fetched by the browser from the same deployed site.

Upstream projects:
- Noto CJK: https://github.com/notofonts/noto-cjk
- Fontsource: https://github.com/fontsource/font-files
- Zhuque Fangsong: https://github.com/TrionesType/zhuque
- AR PL KaitiM GB webfont conversion: https://github.com/frankslin/free-fonts/tree/main/arphic-kaitim-gb

The AR PL KaitiM GB webfont package converts and subsets the upstream font for browser delivery; glyph outlines are unchanged. Keep the included `ARPHICPL.TXT` with redistributed copies.
