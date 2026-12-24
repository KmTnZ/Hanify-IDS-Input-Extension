# Bundled editor fonts

The editor uses locally bundled webfont files. The font packages are pinned in the root `package.json`; Vite resolves their CSS and WOFF2 subsets during the production build, so the deployed page does not request font files from Google Fonts or a third-party CDN.

| UI option | Typeface | Package | Upstream / license |
|---|---|---|---|
| 黑体 | Noto Sans SC | `@fontsource/noto-sans-sc@5.3.2` | SIL Open Font License 1.1 |
| 宋体 | Noto Serif SC | `@fontsource/noto-serif-sc@5.3.2` | SIL Open Font License 1.1 |
| 仿宋 | Zhuque Fangsong (朱雀仿宋) | `@free-fonts/zhuque-fangsong@1.0.0` | SIL Open Font License 1.1; upstream v0.212 is a technical preview |
| 楷体 | Kaiyuan Kai SC (开元楷体 SC) | `@free-fonts/kaiyuan-kai-sc@0.0.3` | Arphic Public License; combines 文鼎 PL 简中楷 with AR PL UKai glyph coverage |

The license texts are retained in this directory. The webfont packages provide subsetted WOFF2 files and matching CSS unicode ranges; only subsets needed by the text are fetched by the browser from the same deployed site.

Upstream projects:
- Noto CJK: https://github.com/notofonts/noto-cjk
- Fontsource: https://github.com/fontsource/font-files
- Zhuque Fangsong: https://github.com/TrionesType/zhuque
- Kaiyuan Kai SC webfont package: https://github.com/daizhige-org/kaiyuan-kai

Kaiyuan Kai SC is based on 文鼎 PL 简中楷 and supplements missing codepoints with AR PL UKai CN. It is therefore a compatible Simplified-Chinese Kai-style option, not an unmodified copy of AR PL KaitiM GB. Keep the included `ARPHICPL.TXT` with redistributed copies and see the upstream package README for modification details.
