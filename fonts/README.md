# Bundled editor fonts

All four editor typefaces are self-hosted by this site. Vite resolves the CSS and WOFF2 subsets into the production build; the deployed page does not request fonts from Google Fonts or a third-party CDN.

| UI option | Typeface | Source | License |
|---|---|---|---|
| 黑体 | Noto Sans SC | `@fontsource/noto-sans-sc@5.3.2` | SIL Open Font License 1.1 |
| 宋体 | Noto Serif SC | `@fontsource/noto-serif-sc@5.3.2` | SIL Open Font License 1.1 |
| 仿宋 | Zhuque Fangsong (朱雀仿宋) | `@free-fonts/zhuque-fangsong@1.0.0` | SIL Open Font License 1.1; upstream v0.212 is a technical preview |
| 楷体 | AR PL KaitiM GB (文鼎 PL 简中楷) | Locally bundled WOFF2 subsets from `frankslin/free-fonts` | Arphic Public License |

The AR PL KaitiM GB webfont is stored under `src/fonts/arphic-kaitim-gb/`. Its 98 WOFF2 subsets are loaded through the upstream unicode-range stylesheet; Vite fingerprints and emits the referenced files during build. The source font outlines are unchanged. The upstream conversion to WOFF2 and 256-codepoint subsets is documented in the included README and LICENSE; the original `ARPHICPL.TXT` is retained.

Upstream projects:
- Noto CJK: https://github.com/notofonts/noto-cjk
- Fontsource: https://github.com/fontsource/font-files
- Zhuque Fangsong: https://github.com/TrionesType/zhuque
- AR PL KaitiM GB webfont conversion: https://github.com/frankslin/free-fonts/tree/main/arphic-kaitim-gb
