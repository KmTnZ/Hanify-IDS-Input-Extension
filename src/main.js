import './style.css'
import html2canvas from 'html2canvas'
import { scanIdsText } from './ids-scanner.js'
import { composerPreview, drawingSvg } from '@han-compose/composer'
import ComposerWorker from '@han-compose/composer/worker?worker'

const COMPOSER_BASES = {
  sans: 'https://composer.glyphatlas.org/c66fb03ecbf9-sans-compose-layout-v4-f7+siblings/',
  serif: 'https://composer.glyphatlas.org/bdfd736a5724-serif-compose-layout-v4-serif-f7+siblings/',
  fangsong: 'https://composer.glyphatlas.org/bb670569f8ae-fangsong-compose-layout-v4-fangsong-f7/',
  regular: 'https://composer.glyphatlas.org/bb670569f8ae-regular-compose-layout-v4-regular-f7/'
}

const $ = selector => document.querySelector(selector)
const rawPanel = $('#raw-panel')
const renderPanel = $('#render-panel')
const rawInput = $('#raw-input')
const renderInput = $('#render-input')
const status = null
const rawMode = $('#raw-mode')
const renderMode = $('#render-mode')
const fontSelect = $('#font')
const sizeInput = $('#font-size')
const sizeRange = $('#font-size-range')

const EDITOR_FONTS = {
  sans: '"Noto Sans SC", sans-serif',
  serif: '"Noto Serif SC", serif',
  fangsong: '"Zhuque Fangsong", serif',
  regular: '"AR PL KaitiM GB", serif'
}

let mode = 'render'
const initialParams = new URLSearchParams(location.search)
let sequence = initialParams.get('ids') || ''
let fontStyle = 'sans'
let fontSize = 28
let renderer = null
let revision = 0
let composing = false
let renderTimer = 0

// URL typography is optional. Missing or invalid values use the editor defaults.
const requestedFont = initialParams.get('font')
if (requestedFont && Object.hasOwn(EDITOR_FONTS, requestedFont)) {
  fontStyle = requestedFont
}
const requestedSizeText = initialParams.get('size')
if (requestedSizeText !== null && requestedSizeText.trim() !== '') {
  const requestedSize = Number(requestedSizeText)
  if (Number.isFinite(requestedSize)) {
    fontSize = Math.max(12, Math.min(256, Math.round(requestedSize)))
  }
}
fontSelect.value = fontStyle
sizeInput.value = String(fontSize)
sizeRange.value = String(fontSize)

// Keep only the editor's supported URL parameters when the page opens.
// Preserve the pathname and hash, but discard unrelated query parameters.
{
  const cleanUrl = new URL(location.href)
  for (const key of [...cleanUrl.searchParams.keys()]) {
    if (!['ids', 'font', 'size'].includes(key)) cleanUrl.searchParams.delete(key)
  }
  history.replaceState(null, '', cleanUrl)
}

function applyEditorTypography() {
  const family = EDITOR_FONTS[fontStyle] || EDITOR_FONTS.sans
  document.documentElement.style.setProperty('--editor-font-family', family)
  document.documentElement.style.setProperty('--editor-font-size', fontSize + 'px')
  rawInput.style.fontFamily = family
  renderInput.style.fontFamily = family
  rawInput.style.fontSize = fontSize + 'px'
  renderInput.style.fontSize = fontSize + 'px'
}

function setStatus(message) {
  // Status bar removed; keep internal status updates harmless.
}

function syncAddress() {
  const url = new URL(location.href)
  if (sequence) url.searchParams.set('ids', sequence)
  else url.searchParams.delete('ids')
  url.searchParams.set('font', fontStyle)
  url.searchParams.set('size', String(fontSize))
  history.replaceState(null, '', url)
}

function normalizeEditorDom() {
  // Mobile contenteditable engines may wrap the remaining text in block
  // elements or leave placeholder BR nodes after deletion. Neither represents
  // a logical newline in this editor: explicit newlines are text nodes.
  for (const br of renderInput.querySelectorAll('br')) br.remove()
  const blocks = [...renderInput.querySelectorAll('div, p')]
  for (const block of blocks) {
    if (!block.isConnected || block === renderInput) continue
    block.replaceWith(...block.childNodes)
  }
  renderInput.normalize()
}

function rawFromEditor() {
  let value = ''
  const walk = node => {
    if (node.nodeType === Node.TEXT_NODE) {
      value += node.nodeValue || ''
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    if (node.matches?.('[data-ids-glyph]')) {
      value += node.getAttribute('data-raw') || ''
      return
    }
    if (node.tagName === 'BR') {
      // Browsers may insert BR as an empty-editor caret placeholder.
      // Real line breaks are inserted as text nodes by insertPlainText().
      return
    }
    for (const child of node.childNodes) walk(child)
  }
  for (const child of renderInput.childNodes) walk(child)
  return value
}

function rawFromFragment(root) {
  let value = ''
  const walk = node => {
    if (node.nodeType === Node.TEXT_NODE) {
      value += node.nodeValue || ''
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    if (node.matches?.('[data-ids-glyph]')) {
      value += node.getAttribute('data-raw') || ''
      return
    }
    if (node.tagName === 'BR') {
      value += '\\n'
      return
    }
    for (const child of node.childNodes) walk(child)
  }
  for (const child of root.childNodes) walk(child)
  return value
}

function selectedRawText() {
  const selection = window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return ''
  return rawFromFragment(selection.getRangeAt(0).cloneContents())
}

function deleteEditorSelection(range) {
  range.deleteContents()
  const caret = selectionOffset(renderInput)
  normalizeEditorDom()
  restoreSelection(renderInput, caret)
  setSequence(rawFromEditor(), { caret })
}

function handleEditorCopy(event, cut = false) {
  const selection = window.getSelection()
  if (!selection?.rangeCount || selection.isCollapsed) return
  const range = selection.getRangeAt(0).cloneRange()
  if (!renderInput.contains(range.commonAncestorContainer)) return

  const raw = rawFromFragment(range.cloneContents())
  if (!raw) return

  // Prefer the synchronous clipboard payload supplied by the browser.
  // Do not cancel the native copy unless writing the IDS text succeeded.
  if (event.clipboardData) {
    try {
      event.clipboardData.setData('text/plain', raw)
      event.preventDefault()
      if (cut) deleteEditorSelection(range)
      return
    } catch (error) {
      console.warn('[Hanify IDS clipboard]', error)
    }
  }

  // Some mobile browser/context-menu paths expose no clipboardData.
  // Fall back to the async Clipboard API, and only cut after it succeeds.
  if (navigator.clipboard?.writeText) {
    event.preventDefault()
    navigator.clipboard.writeText(raw).then(() => {
      if (cut) deleteEditorSelection(range)
    }).catch(error => {
      console.warn('[Hanify IDS clipboard]', error)
    })
  }
}

function selectionOffset(root) {
  const selection = window.getSelection()
  if (!selection || !selection.rangeCount || (selection.anchorNode !== root && !root.contains(selection.anchorNode))) return null
  const target = selection.anchorNode
  const targetOffset = selection.anchorOffset
  let total = 0
  let found = false

  const measure = node => {
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue?.length || 0
    if (node.nodeType !== Node.ELEMENT_NODE) return 0
    if (node.matches?.('[data-ids-glyph]')) return (node.getAttribute('data-raw') || '').length
    let length = 0
    for (const child of node.childNodes) length += measure(child)
    return length
  }

  const visit = node => {
    if (node === target) {
      if (node.nodeType === Node.TEXT_NODE) total += Math.min(targetOffset, node.nodeValue?.length || 0)
      else for (let i = 0; i < targetOffset; i++) total += measure(node.childNodes[i])
      found = true
      return
    }
    if (node.nodeType === Node.ELEMENT_NODE && node.matches?.('[data-ids-glyph]')) {
      total += (node.getAttribute('data-raw') || '').length
      return
    }
    if (node.nodeType === Node.TEXT_NODE) {
      total += node.nodeValue?.length || 0
      return
    }
    for (const child of node.childNodes || []) {
      visit(child)
      if (found) return
    }
  }

  visit(root)
  return found ? total : null
}

function restoreSelection(root, wanted) {
  if (wanted == null) return
  const selection = window.getSelection()
  if (!selection) return
  let remaining = wanted
  let placed = false

  const place = (node, offset) => {
    const range = document.createRange()
    range.setStart(node, offset)
    range.collapse(true)
    selection.removeAllRanges()
    selection.addRange(range)
    placed = true
  }

  const visit = node => {
    if (node.nodeType === Node.ELEMENT_NODE && node.matches?.('[data-ids-glyph]')) {
      const length = (node.getAttribute('data-raw') || '').length
      if (remaining < length) {
        const range = document.createRange()
        range.setStartBefore(node)
        range.collapse(true)
        selection.removeAllRanges()
        selection.addRange(range)
        placed = true
      } else remaining -= length
      return
    }
    if (node.nodeType === Node.TEXT_NODE) {
      const length = node.nodeValue?.length || 0
      if (remaining <= length) place(node, remaining)
      else remaining -= length
      return
    }
    for (const child of node.childNodes || []) {
      visit(child)
      if (placed) return
    }
  }

  visit(root)
  if (!placed) {
    const range = document.createRange()
    range.selectNodeContents(root)
    range.collapse(false)
    selection.removeAllRanges()
    selection.addRange(range)
  }
}

function getRenderer() {
  if (!renderer) {
    renderer = composerPreview({ base: COMPOSER_BASES[fontStyle], fontStyle, separate: false, worker: () => new ComposerWorker() })
    renderer.warm()
  }
  return renderer
}

function makeGlyph(svgText, expression) {
  const parsedSvg = new DOMParser().parseFromString(svgText, 'image/svg+xml')
  const source = parsedSvg.documentElement
  if (source.localName !== 'svg' || parsedSvg.querySelector('parsererror')) {
    throw new Error('Invalid glyph SVG output')
  }

  const wrapper = document.createElement('span')
  wrapper.className = 'glyph'
  wrapper.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;vertical-align:-0.12em;line-height:1;width:1em;height:1em;white-space:nowrap;user-select:all;-webkit-user-select:all;flex:none'
  wrapper.contentEditable = 'false'
  wrapper.dataset.idsGlyph = 'true'
  wrapper.dataset.raw = expression
  wrapper.setAttribute('role', 'img')
  wrapper.setAttribute('aria-label', expression)

  const svg = document.importNode(source, true)
  // The composer may emit explicit black paint attributes even when its
  // drawingSvg() ink option is supplied. Apply the editor's actual text color
  // to painted geometry so glyphs always match ordinary text in both themes.
  const editorInk = getComputedStyle(renderInput).color
  svg.setAttribute('color', editorInk)
  svg.setAttribute('fill', editorInk)
  for (const shape of svg.querySelectorAll('path, rect, circle, ellipse, polygon, polyline')) {
    const fillAttr = shape.getAttribute('fill')
    const fillStyle = shape.style.getPropertyValue('fill')
    if (fillAttr !== 'none' && fillStyle !== 'none') {
      shape.setAttribute('fill', editorInk)
      shape.style.setProperty('fill', editorInk, 'important')
    }
    const strokeAttr = shape.getAttribute('stroke')
    const strokeStyle = shape.style.getPropertyValue('stroke')
    if ((strokeAttr && strokeAttr !== 'none') || (strokeStyle && strokeStyle !== 'none')) {
      shape.setAttribute('stroke', editorInk)
      shape.style.setProperty('stroke', editorInk, 'important')
    }
  }
  svg.setAttribute('width', '1000')
  svg.setAttribute('height', '1000')
  svg.style.width = '1em'
  svg.style.height = '1em'
  svg.style.display = 'block'
  svg.style.flex = 'none'
  wrapper.append(svg)
  return wrapper
}

async function renderRichText(caret = null) {
  const current = ++revision
  const tokens = scanIdsText(sequence)
  const fragment = document.createDocumentFragment()
  const expressions = tokens.filter(token => token.type === 'glyph')
  if (!sequence) {
    renderInput.replaceChildren()
    setStatus('Enter text or IDS…')
    return
  }

  try {
    let missing = 0
    const draw = expressions.length ? getRenderer() : null
    const glyphInk = getComputedStyle(renderInput).color
    for (const token of tokens) {
      if (current !== revision) return
      if (token.type === 'text') {
        fragment.append(document.createTextNode(token.value))
        continue
      }
      const drawing = await draw(token.value)
      if (current !== revision) return
      if (drawing.missing?.length) missing += drawing.missing.length
      const svgText = drawingSvg(drawing, {
        size: 1000,
        ink: glyphInk,
        background: null
      })
      fragment.append(makeGlyph(svgText, token.value))
    }

    if (current !== revision) return
    renderInput.replaceChildren(fragment)
    restoreSelection(renderInput, caret)
    setStatus(missing
      ? 'Rendered ' + expressions.length + ' glyphs; ' + missing + ' components have no outline data'
      : expressions.length
        ? 'Rendered ' + expressions.length + ' IDS glyphs'
        : 'Text preserved; no complete valid IDS found')
  } catch (error) {
    if (current === revision) {
      setStatus('Render failed: ' + (error?.message || String(error)))
      console.error('[Hanify IDS render]', error)
    }
  }
}

function scheduleRender(caret = null) {
  clearTimeout(renderTimer)
  renderTimer = setTimeout(() => renderRichText(caret), 0)
}

function editorGlyphSignature() {
  const signature = []
  let offset = 0

  const visit = node => {
    if (node.nodeType === Node.TEXT_NODE) {
      offset += node.nodeValue?.length || 0
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    if (node.matches?.('[data-ids-glyph]')) {
      const raw = node.getAttribute('data-raw') || ''
      signature.push([offset, raw])
      offset += raw.length
      return
    }
    if (node.tagName === 'BR') return
    for (const child of node.childNodes) visit(child)
  }

  for (const child of renderInput.childNodes) visit(child)
  return signature
}

function expectedGlyphSignature(value) {
  const signature = []
  let offset = 0
  for (const token of scanIdsText(value)) {
    if (token.type === 'glyph') signature.push([offset, token.value])
    offset += token.value.length
  }
  return signature
}

function sameGlyphSignature(left, right) {
  return left.length === right.length && left.every((item, index) =>
    item[0] === right[index][0] && item[1] === right[index][1]
  )
}

function setSequence(value, { render = true, caret = null } = {}) {
  const glyphsChanged = !sameGlyphSignature(editorGlyphSignature(), expectedGlyphSignature(value))
  sequence = value
  rawInput.value = value
  syncAddress()
  if (render && mode === 'render' && glyphsChanged) scheduleRender(caret)
}

function setMode(next) {
  mode = next
  const raw = next === 'raw'
  rawPanel.hidden = !raw
  renderPanel.hidden = raw
  $('#download').hidden = raw
  $('#download-jpg').hidden = raw
  rawMode.setAttribute('aria-pressed', String(raw))
  renderMode.setAttribute('aria-pressed', String(!raw))
  if (raw) {
    rawInput.value = sequence
    rawInput.focus()
    rawInput.setSelectionRange(sequence.length, sequence.length)
  } else {
    // Read the textarea at the moment of switching modes instead of relying
    // only on the last input event. This guarantees Render uses the latest
    // text even when the mode button is tapped immediately after editing.
    sequence = rawInput.value
    syncAddress()
    scheduleRender(sequence.length)
    renderInput.focus()
  }
}

function insertPlainText(text) {
  const selection = window.getSelection()
  if (!selection?.rangeCount) {
    renderInput.append(document.createTextNode(text))
    return
  }
  const range = selection.getRangeAt(0)
  range.deleteContents()
  const node = document.createTextNode(text)
  range.insertNode(node)
  range.setStartAfter(node)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)
}

function placeCaretAtGlyphSide(glyph, clientX) {
  if (!glyph || !renderInput.contains(glyph)) return false
  const rect = glyph.getBoundingClientRect()
  const placeAfter = clientX >= rect.left + rect.width / 2
  renderInput.focus({ preventScroll: true })
  const range = document.createRange()
  if (placeAfter) range.setStartAfter(glyph)
  else range.setStartBefore(glyph)
  range.collapse(true)
  const selection = window.getSelection()
  selection?.removeAllRanges()
  selection?.addRange(range)
  return true
}

function adjacentGlyph(direction) {
  const selection = window.getSelection()
  if (!selection?.rangeCount || !selection.isCollapsed) return null
  const range = selection.getRangeAt(0)
  const node = range.startContainer
  const offset = range.startOffset

  if (node.nodeType === Node.TEXT_NODE) {
    if (direction < 0 && offset === 0) {
      const previous = node.previousSibling
      return previous?.nodeType === Node.ELEMENT_NODE && previous.matches('[data-ids-glyph]') ? previous : null
    }
    if (direction > 0 && offset === (node.nodeValue || '').length) {
      const next = node.nextSibling
      return next?.nodeType === Node.ELEMENT_NODE && next.matches('[data-ids-glyph]') ? next : null
    }
    return null
  }

  const child = direction < 0 ? node.childNodes[offset - 1] : node.childNodes[offset]
  return child?.nodeType === Node.ELEMENT_NODE && child.matches('[data-ids-glyph]') ? child : null
}

function logicalOffsetBeforeNode(targetNode) {
  let total = 0
  let found = false

  const visit = node => {
    if (node === targetNode) {
      found = true
      return
    }
    if (node.nodeType === Node.TEXT_NODE) {
      total += node.nodeValue?.length || 0
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    if (node.matches?.('[data-ids-glyph]')) {
      total += (node.getAttribute('data-raw') || '').length
      return
    }
    if (node.tagName === 'BR') return
    for (const child of node.childNodes) {
      visit(child)
      if (found) return
    }
  }

  visit(renderInput)
  return found ? total : null
}

function removeGlyph(node) {
  if (!node) return false
  const caret = logicalOffsetBeforeNode(node)
  node.remove()
  // Removing a non-editable glyph can leave the browser selection anchored
  // to a detached node. Restore it directly without rebuilding the editor.
  restoreSelection(renderInput, caret)
  setSequence(rawFromEditor(), { caret })
  return true
}

function removeFinalInterGlyphCharacter(direction) {
  const selection = window.getSelection()
  if (!selection?.rangeCount || !selection.isCollapsed) return false

  const range = selection.getRangeAt(0)
  const node = range.startContainer
  const offset = range.startOffset
  if (node.nodeType !== Node.TEXT_NODE || (node.nodeValue || '').length !== 1) return false
  if ((direction < 0 && offset !== 1) || (direction > 0 && offset !== 0)) return false

  const previous = node.previousSibling
  const next = node.nextSibling
  const isGlyph = sibling => sibling?.nodeType === Node.ELEMENT_NODE &&
    sibling.matches?.('[data-ids-glyph]')
  if (!isGlyph(previous) || !isGlyph(next)) return false

  // Android contenteditable may turn the final character between two
  // non-editable inline glyphs into a paragraph boundary when native deletion
  // runs. Remove that one-character text node ourselves instead.
  const caret = logicalOffsetBeforeNode(node)
  node.remove()
  normalizeEditorDom()
  restoreSelection(renderInput, caret)
  setSequence(rawFromEditor(), { caret })
  return true
}

rawInput.addEventListener('input', () => {
  setSequence(rawInput.value, { render: false })
})

// Keep native pointer selection for drags. A completed tap on a glyph is
// handled on click instead, so it can place the caret without breaking
// atomic glyph selection during a drag gesture.
let pointerGesture = null

renderInput.addEventListener('pointerdown', event => {
  if (event.button !== 0) return
  pointerGesture = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    ended: false
  }
})

document.addEventListener('pointermove', event => {
  if (!pointerGesture || pointerGesture.pointerId !== event.pointerId) return
  if (Math.hypot(event.clientX - pointerGesture.startX, event.clientY - pointerGesture.startY) > 4) {
    pointerGesture.moved = true
  }
})

document.addEventListener('pointerup', event => {
  if (pointerGesture && pointerGesture.pointerId === event.pointerId) {
    pointerGesture.ended = true
  }
})

document.addEventListener('pointercancel', event => {
  if (pointerGesture && pointerGesture.pointerId === event.pointerId) {
    pointerGesture = null
  }
})

renderInput.addEventListener('click', event => {
  const gesture = pointerGesture
  pointerGesture = null
  if (!gesture || !gesture.ended || gesture.moved || event.detail === 0) return

  const target = event.target instanceof Element ? event.target : event.target?.parentElement
  const glyph = target?.closest?.('[data-ids-glyph]')
  if (!glyph) return

  // Use the horizontal half of the glyph as the logical caret boundary.
  event.preventDefault()
  placeCaretAtGlyphSide(glyph, event.clientX)
})

renderInput.addEventListener('copy', event => handleEditorCopy(event, false))
renderInput.addEventListener('cut', event => handleEditorCopy(event, true))

renderInput.addEventListener('input', () => {
  if (composing) return
  const caret = selectionOffset(renderInput)
  normalizeEditorDom()
  restoreSelection(renderInput, caret)
  setSequence(rawFromEditor(), { caret })
})

renderInput.addEventListener('compositionstart', () => { composing = true })
renderInput.addEventListener('compositionend', () => {
  composing = false
  const caret = selectionOffset(renderInput)
  normalizeEditorDom()
  restoreSelection(renderInput, caret)
  setSequence(rawFromEditor(), { caret })
})

renderInput.addEventListener('paste', event => {
  event.preventDefault()
  const text = event.clipboardData?.getData('text/plain') || ''
  insertPlainText(text)
  const caret = selectionOffset(renderInput)
  normalizeEditorDom()
  restoreSelection(renderInput, caret)
  setSequence(rawFromEditor(), { caret })
})

renderInput.addEventListener('beforeinput', event => {
  if (event.isComposing || composing) return

  if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') {
    event.preventDefault()
    insertPlainText('\n')
    const caret = selectionOffset(renderInput)
    setSequence(rawFromEditor(), { caret })
    return
  }

  if (event.inputType === 'deleteContentBackward') {
    if (removeFinalInterGlyphCharacter(-1)) {
      event.preventDefault()
      return
    }
    const glyph = adjacentGlyph(-1)
    if (glyph) {
      event.preventDefault()
      removeGlyph(glyph)
    }
  } else if (event.inputType === 'deleteContentForward') {
    if (removeFinalInterGlyphCharacter(1)) {
      event.preventDefault()
      return
    }
    const glyph = adjacentGlyph(1)
    if (glyph) {
      event.preventDefault()
      removeGlyph(glyph)
    }
  }
})

renderInput.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !event.isComposing && !composing) {
    event.preventDefault()
    insertPlainText('\n')
    const caret = selectionOffset(renderInput)
    setSequence(rawFromEditor(), { caret })
    return
  }

  if (event.key === 'Backspace') {
    const glyph = adjacentGlyph(-1)
    if (glyph) {
      event.preventDefault()
      removeGlyph(glyph)
    }
  } else if (event.key === 'Delete') {
    const glyph = adjacentGlyph(1)
    if (glyph) {
      event.preventDefault()
      removeGlyph(glyph)
    }
  }
})

rawMode.addEventListener('click', () => setMode('raw'))
renderMode.addEventListener('click', () => setMode('render'))

// Keep the selection in the editor while using the horizontal IDS toolbar.
document.querySelectorAll('[data-ids-symbol]').forEach(button => {
  button.addEventListener('pointerdown', event => {
    // Prevent the toolbar button from taking focus away from the editor.
    if (event.pointerType === 'mouse' || event.pointerType === 'touch' || event.pointerType === 'pen') {
      event.preventDefault()
    }
  })
  button.addEventListener('click', () => {
    const symbol = button.dataset.idsSymbol
    if (!symbol) return

    if (mode === 'raw') {
      const start = rawInput.selectionStart ?? rawInput.value.length
      const end = rawInput.selectionEnd ?? start
      rawInput.setRangeText(symbol, start, end, 'end')
      setSequence(rawInput.value, { render: false })
      rawInput.focus({ preventScroll: true })
      return
    }

    const currentOffset = selectionOffset(renderInput)
    const caret = currentOffset == null ? sequence.length : currentOffset
    const next = sequence.slice(0, caret) + symbol + sequence.slice(caret)
    setSequence(next, { caret: caret + symbol.length })
    renderInput.focus({ preventScroll: true })
  })
})

// Re-render composed glyphs when the operating-system/browser theme changes.
// Ordinary text follows the same --page-fg theme color through CSS.
const colorScheme = window.matchMedia('(prefers-color-scheme: dark)')
colorScheme.addEventListener?.('change', () => {
  scheduleRender(selectionOffset(renderInput))
})

fontSelect.addEventListener('change', () => {
  fontStyle = Object.hasOwn(EDITOR_FONTS, fontSelect.value) ? fontSelect.value : 'sans'
  fontSelect.value = fontStyle
  renderer = null
  syncAddress()
  applyEditorTypography()
  scheduleRender(selectionOffset(renderInput))
})

function updateFontSize(value, { commit = false } = {}) {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return
  fontSize = Math.max(12, Math.min(256, Math.round(parsed)))
  sizeRange.value = String(fontSize)
  if (commit) sizeInput.value = String(fontSize)
  syncAddress()
  applyEditorTypography()
  scheduleRender(selectionOffset(renderInput))
}

sizeInput.addEventListener('input', () => {
  if (sizeInput.value.trim() !== '') updateFontSize(sizeInput.value)
})

sizeInput.addEventListener('change', () => {
  updateFontSize(sizeInput.value || 28, { commit: true })
})

sizeRange.addEventListener('input', () => {
  updateFontSize(sizeRange.value, { commit: true })
})

function downloadEditorImage(format = 'png') {
  const style = getComputedStyle(renderInput)
  const isJpg = format === 'jpg'
  const darkTheme = colorScheme.matches
  const exportInk = isJpg ? (darkTheme ? '#fff' : '#000') : '#000'
  const exportBackground = isJpg ? (darkTheme ? '#000' : '#fff') : 'transparent'
  const box = renderInput.getBoundingClientRect()
  const availableWidth = Math.max(1, renderInput.clientWidth)
  // A Range over the editor can omit non-editable SVG glyphs on mobile
  // browsers. Measure text nodes and atomic glyph elements separately.
  const rects = []
  const walker = document.createTreeWalker(renderInput, NodeFilter.SHOW_TEXT)
  let textNode
  while ((textNode = walker.nextNode())) {
    if (!textNode.nodeValue?.length) continue
    const textRange = document.createRange()
    textRange.selectNodeContents(textNode)
    rects.push(...[...textRange.getClientRects()].filter(rect => rect.width > 0 && rect.height > 0))
  }
  for (const glyph of renderInput.querySelectorAll('[data-ids-glyph]')) {
    const rect = glyph.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) rects.push(rect)
  }

  if (!rects.length) {
    setExportStatus('No content')
    return
  }

  const top = Math.min(...rects.map(rect => rect.top))
  const bottom = Math.max(...rects.map(rect => rect.bottom))
  const left = Math.min(...rects.map(rect => rect.left))
  const right = Math.max(...rects.map(rect => rect.right))
  const lineTops = []
  for (const rect of rects) {
    if (!lineTops.some(value => Math.abs(value - rect.top) < 1)) lineTops.push(rect.top)
  }

  // Keep the editor's full width when content wraps or reaches the line edge.
  // Otherwise crop tightly to the actual visible content bounds.
  const fillsLine = lineTops.length > 1 || right >= box.left + availableWidth - 1
  const cropLeft = fillsLine ? box.left : left
  const cropRight = fillsLine ? box.left + availableWidth : right
  const cropTop = top
  const cropBottom = bottom
  const width = Math.max(1, Math.ceil(cropRight - cropLeft))
  const height = Math.max(1, Math.ceil(cropBottom - cropTop))

  const clone = renderInput.cloneNode(true)
  const copyComputedStyles = (source, target) => {
    if (source.nodeType !== Node.ELEMENT_NODE || target.nodeType !== Node.ELEMENT_NODE) return
    const computed = getComputedStyle(source)
    const declarations = [
      'display', 'position', 'box-sizing', 'width', 'height', 'min-width', 'min-height',
      'margin', 'padding', 'border', 'vertical-align', 'font-family', 'font-size',
      'font-weight', 'font-style', 'line-height', 'letter-spacing', 'white-space',
      'overflow-wrap', 'word-break', 'text-align', 'color', 'background-color',
      'align-items', 'justify-content', 'flex', 'flex-shrink'
    ]
    for (const property of declarations) {
      target.style.setProperty(property, computed.getPropertyValue(property))
    }
    target.style.setProperty('overflow', 'visible')
    target.style.setProperty('outline', 'none')
    target.style.setProperty('border', '0')
    target.style.setProperty('background', 'transparent')
    const sourceChildren = [...source.children]
    const targetChildren = [...target.children]
    sourceChildren.forEach((child, index) => {
      if (targetChildren[index]) copyComputedStyles(child, targetChildren[index])
    })
  }
  copyComputedStyles(renderInput, clone)
  clone.style.setProperty('display', 'block')
  clone.style.setProperty('box-sizing', 'border-box')
  clone.style.setProperty('width', availableWidth + 'px')
  clone.style.setProperty('height', height + 'px')
  clone.style.setProperty('min-height', '0')
  clone.style.setProperty('padding', '0')
  clone.style.setProperty('margin', '0')
  clone.style.setProperty('overflow', 'visible')
  clone.style.setProperty('white-space', 'pre-wrap')
  // PNG export is theme-independent: all glyphs and text are solid black.
  clone.style.setProperty('color', exportInk)
  clone.style.setProperty('background', 'transparent')
  // Override copied theme colors throughout the export clone, including
  // nested spans, so every text run is black regardless of editor theme.
  for (const element of [clone, ...clone.querySelectorAll('*')]) {
    element.style.setProperty('color', exportInk, 'important')
    element.style.setProperty('-webkit-text-fill-color', exportInk, 'important')
  }
  // SVG paint is independent of CSS text color; normalize each glyph's
  // painted shapes while preserving intentionally unpainted geometry.
  for (const svg of clone.querySelectorAll('[data-ids-glyph] svg')) {
    svg.style.setProperty('color', exportInk)
    svg.setAttribute('fill', exportInk)
    for (const shape of svg.querySelectorAll('path, rect, circle, ellipse, polygon, polyline')) {
      const fill = shape.getAttribute('fill')
      if (fill !== 'none') {
        shape.setAttribute('fill', exportInk)
        shape.style.setProperty('fill', exportInk)
      }
      const stroke = shape.getAttribute('stroke')
      if (stroke && stroke !== 'none') {
        shape.setAttribute('stroke', exportInk)
        shape.style.setProperty('stroke', exportInk)
      }
    }
  }

  // Render the cloned DOM directly with html2canvas. This avoids SVG
  // foreignObject image decoding, which can fail on Android Chromium.
  const exportRoot = document.createElement('div')
  exportRoot.style.cssText = 'position:fixed;left:-100000px;top:0;z-index:-1;overflow:hidden;width:' + width + 'px;height:' + height + 'px;background:transparent;pointer-events:none'
  const content = document.createElement('div')
  content.style.cssText = 'position:absolute;left:' + (box.left - cropLeft) + 'px;top:' + (box.top - cropTop) + 'px;width:' + availableWidth + 'px;height:' + height + 'px;overflow:visible'
  content.append(clone)
  exportRoot.append(content)
  exportRoot.style.background = exportBackground
  document.body.append(exportRoot)

  html2canvas(exportRoot, {
    backgroundColor: isJpg ? exportBackground : null,
    scale: 2,
    width,
    height,
    logging: false,
    useCORS: true
  }).then(canvas => new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Canvas image encoding returned no data')), isJpg ? 'image/jpeg' : 'image/png', isJpg ? 0.95 : undefined)
  })).then(blob => {
    const fileUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = fileUrl
    link.download = isJpg ? 'hanify-input.jpg' : 'hanify-input.png'
    link.textContent = isJpg ? 'Download JPG' : 'Download PNG'
    link.style.cssText = 'position:fixed;left:12px;bottom:56px;z-index:9999;padding:10px 14px;background:#111;color:#fff;border:1px solid #111;font:14px Arial,sans-serif'
    document.body.append(link)
    link.click()
    setExportStatus((isJpg ? 'JPG' : 'PNG') + ' created. Tap Download ' + (isJpg ? 'JPG' : 'PNG') + ' if needed.')
    setTimeout(() => {
      link.remove()
      URL.revokeObjectURL(fileUrl)
    }, 15000)
  }).catch(error => {
    console.error('[Hanify image export]', error)
    setExportStatus((isJpg ? 'JPG' : 'PNG') + ' export failed: ' + (error?.message || 'unknown error'))
  }).finally(() => {
    exportRoot.remove()
  })
}

let exportStatusTimer = 0
function setExportStatus(message) {
  const indicator = $('#export-status')
  const button = $('#download')
  if (button) button.title = message
  if (!indicator) return
  clearTimeout(exportStatusTimer)
  indicator.textContent = message
  indicator.hidden = false
  exportStatusTimer = setTimeout(() => {
    indicator.hidden = true
    indicator.textContent = ''
    if (button) button.title = 'Download the input area as PNG'
  }, 6000)
}

function exportCurrentInput(format = 'png') {
  // Give immediate feedback in the trusted click handler, then render.
  setExportStatus('Preparing…')
  try {
    requestAnimationFrame(() => {
      try {
        downloadEditorImage(format)
      } catch (error) {
        console.error('PNG export failed:', error)
        setExportStatus('Export failed')
      }
    })
  } catch (error) {
    console.error('Could not start PNG export:', error)
    setExportStatus('Export failed')
  }
}

$('#download').addEventListener('click', () => exportCurrentInput('png'))
$('#download-jpg').addEventListener('click', () => exportCurrentInput('jpg'))

rawInput.value = sequence
renderInput.textContent = sequence
applyEditorTypography()
setMode('render')
