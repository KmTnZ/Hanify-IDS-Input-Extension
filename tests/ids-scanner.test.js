import test from 'node:test'
import assert from 'node:assert/strict'
import { scanIdsText } from '../src/ids-scanner.js'

const compact = tokens => tokens.map(({ type, value }) => [type, value])

test('renders a nested binary IDS as one expression', () => {
  assert.deepEqual(
    compact(scanIdsText('⿰木⿰木木 abc')),
    [['glyph', '⿰木⿰木木'], ['text', ' abc']]
  )
})

test('does not use whitespace as an IDS operand or delimiter', () => {
  assert.deepEqual(
    compact(scanIdsText('⿰木 ⿰木木')),
    [['text', '⿰木 '], ['glyph', '⿰木木']]
  )
})

test('renders valid expressions independently in mixed text', () => {
  assert.deepEqual(
    compact(scanIdsText('⿰木 ⿰木木 abc ⿱日月 ⿰。')),
    [
      ['text', '⿰木 '],
      ['glyph', '⿰木木'],
      ['text', ' abc '],
      ['glyph', '⿱日月'],
      ['text', ' ⿰。']
    ]
  )
})

test('keeps incomplete IDS and standalone operators as text', () => {
  assert.deepEqual(compact(scanIdsText('⿰木 and ⿰')), [['text', '⿰木 and ⿰']])
})

test('keeps punctuation from becoming an IDS operand', () => {
  assert.deepEqual(compact(scanIdsText('⿰木。')), [['text', '⿰木。']])
})

test('renders IDS with two different components without requiring a Unicode character', () => {
  assert.deepEqual(compact(scanIdsText('start ⿰木字 end')), [
    ['text', 'start '],
    ['glyph', '⿰木字'],
    ['text', ' end']
  ])
})

test('keeps a zi.tools variant identifier attached to its component', () => {
  assert.deepEqual(compact(scanIdsText('⿰令H刂')), [['glyph', '⿰令H刂']])
})

test('keeps the IDS unknown-component marker as a valid operand', () => {
  assert.deepEqual(compact(scanIdsText('⿰木？')), [['glyph', '⿰木？']])
})
