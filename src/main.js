import './style.css'
import { parse, write } from 'ids-input'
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
const preview = $('#preview')
const status = $('#status')
const rawMode = $('#raw-mode')
const renderMode = $('#render-mode')
const fontSelect = $('#font')
const sizeInput = $('#font-size')

let mode = 'render'
let sequence = new URLSearchParams(location.search).get('ids') || ''
let fontStyle = 'sans'
let fontSize = 128
let renderer = null
let revision = 0
let lastSvgs = []
let composing = false

function expressionsOf(text) {
  // A text field may contain several independent IDS expressions. The IDS grammar itself
  // does not use whitespace as an operand, so whitespace is a safe expression separator.
  return text.trim().split(/[\s\u3000]+/u).filter(Boolean)
}

function syncAddress() {
  const url = new URL(location.href)
  if (sequence) url.searchParams.set('ids', sequence)
  else url.searchParams.delete('ids')
  history.replaceState(null, '', url)
}

function setSequence(value, render = true) {
  sequence = value
  rawInput.value = value
  if (renderInput.textContent !== value) renderInput.textContent = value
  syncAddress()
  if (render) scheduleRender()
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
    scheduleRender()
  }
}

function setStatus(message) {
  status.textContent = message
}

function getRenderer() {
  if (!renderer) {
    const base = COMPOSER_BASES[fontStyle]
    renderer = composerPreview({ base, fontStyle, separate: false })
    renderer.warm()
  }
  return renderer
}

async function scheduleRender() {
  const current = ++revision
  preview.replaceChildren()
  lastSvgs = []

  const expressions = expressionsOf(sequence)
  if (!expressions.length) {
    setStatus('输入 IDS 序列以生成字形')
    return
  }

  const parsed = []
  for (const expression of expressions) {
    const result = parse(expression)
    if (result.problem || result.tree == null) {
      setStatus(`IDS 格式无效：${expression}（${result.problem || '无法解析'}）`)
      return
    }
    parsed.push(expression)
  }

  setStatus(`正在渲染 ${parsed.length} 个字形…`)
  let missing = 0

  try {
    const draw = getRenderer()
    for (const expression of parsed) {
      const drawing = await draw(expression)
      if (current !== revision) return

      if (drawing.missing?.length) missing += drawing.missing.length
      const svgText = drawingSvg(drawing, {
        size: fontSize,
        ink: '#111111',
        background: null
      })
      lastSvgs.push(svgText)

      const documentSvg = new DOMParser().parseFromString(svgText, 'image/svg+xml')
      const svg = documentSvg.documentElement
      if (svg.localName !== 'svg' || documentSvg.querySelector('parsererror')) {
        throw new Error('字形 SVG 生成结果无效')
      }
      const node = document.importNode(svg, true)
      node.classList.add('glyph')
      node.setAttribute('width', String(fontSize))
      node.setAttribute('height', String(fontSize))
      node.style.setProperty('--glyph-size', `${fontSize}px`)
      node.setAttribute('role', 'img')
      node.setAttribute('aria-label', expression)
      preview.append(node)
    }

    if (current !== revision) return
    setStatus(missing
      ? `完成：${parsed.length} 个字形，${missing} 个部件缺少轮廓数据`
      : `完成：${parsed.length} 个字形 · ${fontSelect.selectedOptions[0].textContent}`)
  } catch (error) {
    if (current === revision) {
      const message = error?.message || String(error)
      setStatus(`渲染失败：${message}`)
      console.error('[Hanify IDS render]', error)
    }
  }
}

function removeLastLeaf(part) {
  if (part == null || typeof part === 'string') return { value: '', changed: Boolean(part) }
  if (!Array.isArray(part.parts)) return { value: '', changed: false }

  const parts = [...part.parts]
  for (let index = parts.length - 1; index >= 0; index--) {
    const result = removeLastLeaf(parts[index])
    if (result.changed) {
      if (result.value === '') parts.splice(index, 1)
      else parts[index] = result.value
      return { value: parts.length ? { ...part, parts } : '', changed: true }
    }
  }
  return { value: '', changed: false }
}

function handleRenderKeydown(event) {
  if (event.key === 'Backspace' && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    event.preventDefault()
    const expressions = expressionsOf(sequence)
    const last = expressions.at(-1)
    if (!last) return

    if (expressions.length > 1) {
      expressions.pop()
      setSequence(expressions.join(' '))
      return
    }

    const parsed = parse(last, { open: true })
    if (parsed.tree == null) {
      setSequence('')
      return
    }
    const result = removeLastLeaf(parsed.tree)
    setSequence(result.changed
      ? (typeof result.value === 'string' ? result.value : write(result.value))
      : '')
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    setSequence(sequence ? sequence + '\\n' : '')
  }
}

rawInput.addEventListener('input', () => setSequence(rawInput.value, false))
renderInput.addEventListener('input', () => {
  if (!composing) setSequence(renderInput.textContent || '')
})
renderInput.addEventListener('compositionstart', () => { composing = true })
renderInput.addEventListener('compositionend', () => {
  composing = false
  setSequence(renderInput.textContent || '')
})
renderInput.addEventListener('keydown', handleRenderKeydown)

rawMode.addEventListener('click', () => setMode('raw'))
renderMode.addEventListener('click', () => setMode('render'))

fontSelect.addEventListener('change', () => {
  fontStyle = fontSelect.value
  renderer = null
  scheduleRender()
})

sizeInput.addEventListener('change', () => {
  fontSize = Math.max(16, Math.min(512, Number(sizeInput.value) || 128))
  sizeInput.value = String(fontSize)
  scheduleRender()
})

$('#download').addEventListener('click', () => {
  if (!lastSvgs.length) {
    setStatus('当前没有可下载的渲染图')
    return
  }

  const svgText = lastSvgs.length === 1
    ? lastSvgs[0]
    : (() => {
        const gap = 24
        const width = lastSvgs.length * fontSize + (lastSvgs.length - 1) * gap
        const inner = lastSvgs.map((svg, index) => {
          const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
          const root = parsed.documentElement
          return root.localName === 'svg' && !parsed.querySelector('parsererror')
            ? '<g transform="translate(' + (index * (fontSize + gap)) + ' 0)">' + root.innerHTML + '</g>'
            : ''
        }).join('')
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${fontSize}" viewBox="0 0 ${width} ${fontSize}">${inner}</svg>`
      })()

  const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }))
  const image = new Image()
  image.onload = () => {
    const canvas = document.createElement('canvas')
    const scale = 2
    canvas.width = image.width * scale
    canvas.height = image.height * scale
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    URL.revokeObjectURL(url)
    canvas.toBlob(png => {
      if (!png) {
        setStatus('PNG 导出失败')
        return
      }
      const fileUrl = URL.createObjectURL(png)
      const link = document.createElement('a')
      link.href = fileUrl
      link.download = 'hanify-glyphs.png'
      link.click()
      URL.revokeObjectURL(fileUrl)
      setStatus('PNG 已导出')
    }, 'image/png')
  }
  image.onerror = () => {
    URL.revokeObjectURL(url)
    setStatus('PNG 导出失败')
  }
  image.src = url
})

setSequence(sequence, false)
setMode('render')
if (sequence) scheduleRender()
