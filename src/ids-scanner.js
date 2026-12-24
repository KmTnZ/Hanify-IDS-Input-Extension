import { parse, descriptionEnd, OPERATORS, leaves, isCustom } from 'ids-input'

const OPERATOR_SET = new Set(OPERATORS.map(([operator]) => operator))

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

    const expression = chars.slice(index, end).join('')
    const parsed = parse(expression)
    if (!parsed.problem && parsed.tree != null && !/\s/u.test(expression) && isAllowedOperandTree(parsed.tree)) {
      const startOffset = offsets[index]
      const endOffset = offsets[end]
      if (startOffset > plainStart) tokens.push({ type: 'text', value: text.slice(plainStart, startOffset) })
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
