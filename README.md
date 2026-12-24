# Hanify IDS Input Extension

A small, personal IDS input and glyph-rendering tool. The interface is built for Hanify; IDS parsing and glyph composition are delegated to the upstream open-source projects.

## Features

- Raw and Render input modes.
- IDS parsing and glyph composition using `ids-input` and `@han-compose/composer`.
- Sans (黑体), Serif (宋体), Fangsong (仿宋) and Regular Kai (楷体) composer faces.
- Adjustable glyph size.
- PNG export of the rendered glyph only; the page UI is not included.

## Development

Requires Node.js 22 or newer.

```sh
npm install
npm run dev
npm run build
npm run preview
```

GitHub Pages is built with Vite and deployed from the `dist/` directory by GitHub Actions.

## Upstream projects and licences

- [mkpoli/ids-input](https://github.com/mkpoli/ids-input) — MIT.
- [mkpoli/han-compose](https://github.com/mkpoli/han-compose) — MIT.

The upstream projects include third-party datasets and font-derived outlines with their own terms. Their notices remain applicable; see the upstream [IDS data notices](https://github.com/mkpoli/ids-input/blob/main/data/README.md) and [font notices](https://github.com/mkpoli/ids-input/blob/main/fonts/README.md). Personal, non-commercial use does not replace those attribution and licence conditions.
