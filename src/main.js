import './style.css'
import { parse, descriptionEnd, OPERATORS, leaves, isCustom } from 'ids-input'
import { composerPreview, drawingSvg } from '@han-compose/composer'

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
const status = $('#status')
const rawMode = $('#raw-mode')
const renderMode = $('#render-mode')
const fontSelect = $('#font')
const sizeInput = $('#font-size')
const OPERATOR_SET = new Set(OPERATORS.map(([op]) => op))

let mode = 'render'
let sequence = new URLSearchParams(location.search).get('ids') || ''
let fontStyle = fontSelect.value
let fontSize = Number(sizeInput.value) || 128
let renderer = null
let revision = 0
let composing = false
let renderTimer = 0

function setStatus(message) {
  status.textContent = message
}

function syncAddress() {
  const url = new URL(location.href)
  if (sequence) url.searchParams.set('ids', sequence)
  else url.searchParams.delete('ids')
  history.replaceState(null, '', url)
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
      value += '\n'
      return
    }
    for (const child of node.childNodes) walk(child)
  }
  for (const child of renderInput.childNodes) walk(child)
  return value
}

function selectionOffset(root) {
  const selection = window.getSelection()
  if (!selection || !selection.rangeCount || !root.contains(selection.anchorNode)) return null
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
function isAllowedOperandTree(tree) {
  return leaves(tree).every(({ char }) => {
    if (char == null) return false
    if (isCustom(char)) return true
    if (/\s/u.test(char)) return false
    if (/^[A-Za-z0-9]$/u.test(char)) return false
    if (/\p{P}/u.test(char)) return false
    return true
  })
}

function scanText(text) {
  const chars = [...text]
  const offsets = [0]
  for (const char of chars) offsets.push(offsets[offsets.length - 1] + char.length)
  const tokens = []
  let plainStart = 0
  let index = 0

  while (index < chars.length) {
    if (!OPERATOR_SET.has(chars[index])) {
      index++
      continue
    }

    const end = descriptionEnd(chars, index)
    if (end <= index) {
      index++
      continue
    }

    const expression = chars.slice(index, end).join('')
    const parsed = parse(expression)
    const hasWhitespace = /\s/u.test(expression)
    if (!parsed.problem && parsed.tree != null && !hasWhitespace && isAllowedOperandTree(parsed.tree)) {
      const startOffset = offsets[index]
      const endOffset = offsets[end]
      if (startOffset > plainStart) {
        tokens.push({ type: 'text', value: text.slice(plainStart, startOffset) })
      }
      tokens.push({ type: 'glyph', value: expression })
      plainStart = endOffset
      index = end
    } else {
      index++
    }
  }

  if (plainStart < text.length) tokens.push({ type: 'text', value: text.slice(plainStart) })
  return tokens
}

function getRenderer() {
  if (!renderer) {
    renderer = composerPreview({ base: COMPOSER_BASES[fontStyle], fontStyle, separate: false })
    renderer.warm()
  }
  return renderer
}

function makeGlyph(svgText, expression) {
  const parsedSvg = new DOMParser().parseFromString(svgText, 'image/svg+xml')
  const source = parsedSvg.documentElement
  if (source.localName !== 'svg' || parsedSvg.querySelector('parsererror')) {
    throw new Error('字形 SVG 生成结果无效')
  }

  const wrapper = document.createElement('span')
  wrapper.className = 'glyph'
  wrapper.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;vertical-align:middle;line-height:1;white-space:nowrap;user-select:all'
  wrapper.contentEditable = 'false'
  wrapper.dataset.idsGlyph = 'true'
  wrapper.dataset.raw = expression
  wrapper.setAttribute('role', 'img')
  wrapper.setAttribute('aria-label', expression)

  const svg = document.importNode(source, true)
  svg.setAttribute('width', String(fontSize))
  svg.setAttribute('height', String(fontSize))
  svg.style.width = fontSize + 'px'
  svg.style.height = fontSize + 'px'
  wrapper.append(svg)
  return wrapper
}

async function renderRichText(caret = null) {
  const current = ++revision
  const tokens = scanText(sequence)
  const fragment = document.createDocumentFragment()
  const expressions = tokens.filter(token => token.type === 'glyph')
  if (!sequence) {
    renderInput.replaceChildren()
    setStatus('在这里输入文字或 IDS…')
    return
  }

  try {
    let missing = 0
    const draw = expressions.length ? getRenderer() : null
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
        size: fontSize,
        ink: '#111111',
        background: null
      })
      fragment.append(makeGlyph(svgText, token.value))
    }

    if (current !== revision) return
    renderInput.replaceChildren(fragment)
    restoreSelection(renderInput, caret)
    setStatus(missing
      ? '已渲染 ' + expressions.length + ' 个字形，' + missing + ' 个部件缺少轮廓数据'
      : expressions.length
        ? '已渲染 ' + expressions.length + ' 个 IDS 字形'
        : '文字已保留；尚无完整合法 IDS')
  } catch (error) {
    if (current === revision) {
      setStatus('渲染失败：' + (error?.message || String(error)))
      console.error('[Hanify IDS render]', error)
    }
  }
}

function scheduleRender(caret = null) {
  clearTimeout(renderTimer)
  renderTimer = setTimeout(() => renderRichText(caret), 0)
}

function setSequence(value, { render = true, caret = null } = {}) {
  sequence = value
  rawInput.value = value
  syncAddress()
  if (render && mode === 'render') scheduleRender(caret)
}

function setMode(next) {
  mode = next
  const raw = next === 'raw'
  rawPanel.hidden = !raw
  renderPanel.hidden = raw
  rawMode.setAttribute('aria-pressed', String(raw))
  renderMode.setAttribute('aria-pressed', String(!raw))
  if (raw) {
    rawInput.value = sequence
    rawInput.focus()
    rawInput.setSelectionRange(sequence.length, sequence.length)
  } else {
    renderInput.focus()
    scheduleRender(sequence.length)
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

function removeGlyph(node) {
  if (!node) return false
  node.remove()
  const value = rawFromEditor()
  setSequence(value, { caret: selectionOffset(renderInput) })
  return true
}

rawInput.addEventListener('input', () => {
  setSequence(rawInput.value, { render: false })
  if (mode === 'raw') {
    const value = rawInput.value
    renderInput.textContent = value
  }
})

renderInput.addEventListener('input', () => {
  if (composing) return
  const caret = selectionOffset(renderInput)
  setSequence(rawFromEditor(), { caret })
})

renderInput.addEventListener('compositionstart', () => { composing = true })
renderInput.addEventListener('compositionend', () => {
  composing = false
  const caret = selectionOffset(renderInput)
  setSequence(rawFromEditor(), { caret })
})

renderInput.addEventListener('paste', event => {
  event.preventDefault()
  const text = event.clipboardData?.getData('text/plain') || ''
  insertPlainText(text)
  const caret = selectionOffset(renderInput)
  setSequence(rawFromEditor(), { caret })
})

renderInput.addEventListener('keydown', event => {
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

fontSelect.addEventListener('change', () => {
  fontStyle = fontSelect.value
  renderer = null
  scheduleRender(selectionOffset(renderInput))
})

sizeInput.addEventListener('change', () => {
  fontSize = Math.max(16, Math.min(512, Number(sizeInput.value) || 128))
  sizeInput.value = String(fontSize)
  scheduleRender(selectionOffset(renderInput))
})

function downloadEditorPng() {
  const width = Math.max(1, renderInput.scrollWidth)
  const height = Math.max(1, renderInput.scrollHeight)
  const style = getComputedStyle(renderInput)
  const markup = renderInput.innerHTML
  const html = '<div xmlns="http://www.w3.org/1999/xhtml" style="box-sizing:border-box;width:' + width + 'px;min-height:' + height + 'px;padding:0;color:#111;background:#fff;font-family:' + style.fontFamily + ';font-size:' + style.fontSize + ';line-height:' + style.lineHeight + ';white-space:pre-wrap;overflow-wrap:anywhere">' + markup + '</div>'
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xhtml="http://www.w3.org/1999/xhtml" width="' + width + '" height="' + height + '"><foreignObject width="100%" height="100%">' + html + '</foreignObject></svg>'
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
  const image = new Image()
  image.onload = () => {
    const canvas = document.createElement('canvas')
    const scale = 2
    canvas.width = width * scale
    canvas.height = height * scale
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    URL.revokeObjectURL(url)
    canvas.toBlob(blob => {
      if (!blob) {
        setStatus('PNG 导出失败')
        return
      }
      const fileUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = fileUrl
      link.download = 'hanify-input.png'
      link.click()
      setTimeout(() => URL.revokeObjectURL(fileUrl), 1000)
      setStatus('已导出输入区域 PNG')
    }, 'image/png')
  }
  image.onerror = () => {
    URL.revokeObjectURL(url)
    setStatus('PNG 导出失败：浏览器无法绘制输入区域')
  }
  image.src = url
}

$('#download').addEventListener('click', downloadEditorPng)

rawInput.value = sequence
renderInput.textContent = sequence
setMode('render')
renderRichText()
