# Hanify IDS Input Extension

A minimal Raw / Render shell around the IDS Workshop editor.

## How it works

- **Render** embeds the official IDS Workshop editor at `https://ids.mkpo.li/editor.html`.
- **Raw** exposes the current IDS expression in a plain text field.
- The host listens for the documented `ids-input:sequence` message and keeps the raw expression and the page URL in sync.
- Switching back to Render opens the same expression in the upstream editor through its documented `?ids=` parameter.

The parser, IDS tree editor, component data and glyph composition are deliberately delegated to IDS Workshop / `ids-input` and its `han-compose` engine. This avoids maintaining a second, incomplete IDS grammar or inventing a separate glyph-layout algorithm.

## Upstream references

- [ids-input source repository](https://github.com/mkpoli/ids-input)
- [IDS Workshop](https://ids.mkpo.li/)
- [Embedding documentation](https://github.com/mkpoli/ids-input#embedding-the-workshop)

## Local use

This is a static page. Open `index.html` through a local HTTP server or deploy it with GitHub Pages. The Render mode requires an internet connection and the upstream IDS Workshop to be available.

## Current integration boundary

The upstream editor is embedded as an isolated frame. The host can exchange IDS text using the documented `postMessage` protocol, but cannot inspect or restyle the editor's internal DOM or SVG across origins. The Raw / Render shell therefore does not claim to expose the upstream drawing as a host-owned inline SVG. A later integration that needs direct SVG export or atomic host-side glyph tokens should use the upstream package / composer APIs directly rather than scraping the frame.
