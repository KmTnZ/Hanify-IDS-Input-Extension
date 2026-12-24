import { parse, descriptionEnd, readingOf, OPERATORS, leaves, isCustom, UNKNOWN } from 'ids-input'

const OPERATOR_SET = new Set(OPERATORS.map(([operator]) => operator))

function isAllowedOperandTree(tree) {
  return leaves(tree).every(({ char }) => {
    if (char == null) return false
    if (isCustom(char) || char === UNKNOWN) return true
    if (/\s/u.test(char)) return false
    if (/^[A-Za-z0-9]$/u.test(char)) return false
    if (/\p{P}/u.test(char)) return false
    return true
  })
}

/**
 * Find complete IDS expressions inside arbitrary text without treating whitespace as an IDS
 * delimiter or operand. Invalid and incomplete sequences remain ordinary text.
 */
export function scanIdsText(text) {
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

    let expressionEnd = end
    let expression = chars.slice(index, expressionEnd).join('')
    let parsed = parse(expression)

    // Prefer a complete zi.tools variant reading where a component's variant identifier
    // extends beyond the default parser boundary.
    for (let cursor = end; cursor < chars.length && cursor - index < 64; cursor++) {
      const char = chars[cursor]
      if (/\s/u.test(char) || /\p{P}/u.test(char)) break
      const extended = chars.slice(index, cursor + 1).join('')
      const candidate = parse(extended)
      if (!candidate.problem && candidate.tree != null && readingOf(extended) === 'variant' && isAllowedOperandTree(candidate.tree)) {
        expressionEnd = cursor + 1
        expression = extended
        parsed = candidate
      }
    }

    if (!parsed.problem && parsed.tree != null && !/\s/u.test(expression) && isAllowedOperandTree(parsed.tree)) {
      const startOffset = offsets[index]
      const endOffset = offsets[expressionEnd]
      if (startOffset > plainStart) tokens.push({ type: 'text', value: text.slice(plainStart, startOffset) })
      tokens.push({ type: 'glyph', value: expression })
      plainStart = endOffset
      index = expressionEnd
    } else {
      index++
    }
  }

  if (plainStart < text.length) tokens.push({ type: 'text', value: text.slice(plainStart) })
  return tokens
}
