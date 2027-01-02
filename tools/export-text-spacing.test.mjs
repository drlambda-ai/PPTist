import assert from 'node:assert/strict'
import test from 'node:test'
import { isBalancedTitleElement, preventExportTitleOrphan } from '../src/utils/exportTextSpacing.ts'

test('isBalancedTitleElement identifies centered title and middle-aligned cover boxes only', () => {
  assert.equal(
    isBalancedTitleElement({
      vAlign: 'middle',
      content: '<p style="text-align: center;"><span style="font-size: 58px;"><strong>Running a Neighborhood Seed Exchange in Early Spring</strong></span></p>',
    }),
    true,
  )
  assert.equal(
    isBalancedTitleElement({
      textType: 'title',
      content: '<p style="text-align: center;"><strong>Presentation Title</strong></p>',
    }),
    true,
  )
  assert.equal(
    isBalancedTitleElement({
      vAlign: 'middle',
      content: '<p style="text-align: left;">Left aligned body copy</p>',
    }),
    false,
  )
  assert.equal(
    isBalancedTitleElement({
      vAlign: 'middle',
      content: '<p style="text-align: center;">Line 1</p><p style="text-align: center;">Line 2</p>',
    }),
    false,
  )
  assert.equal(
    isBalancedTitleElement({
      textType: 'content',
      vAlign: 'middle',
      content: '<p style="text-align: center;"><span style="font-size: 40px;">Body text</span></p>',
    }),
    false,
  )
  assert.equal(
    isBalancedTitleElement({
      vAlign: 'middle',
      content: '<p style="text-align: center;"><span style="font-size: 14px;">Small footer pill</span></p>',
    }),
    false,
  )
})

test('preventExportTitleOrphan binds trailing orphan word without changing balanced titles', () => {
  const seedTitle = 'Running a Neighborhood Seed Exchange in Early Spring'
  const balanced = preventExportTitleOrphan(
    [{ text: seedTitle, options: { fontSize: 44, bold: true, align: 'center' } }],
    750,
    58.67,
  )
  assert.equal(balanced.length, 1)
  assert.notEqual(balanced[0].text, seedTitle)
  assert.ok(balanced[0].text.endsWith('in\u00A0Early\u00A0Spring') || balanced[0].text.endsWith('Early\u00A0Spring'))
  assert.equal(balanced[0].text.replaceAll('\u00A0', ' '), seedTitle)

  const puzzleTitle = 'Starting a Puzzle Swap at Our Local Library'
  const untouched = preventExportTitleOrphan(
    [{ text: puzzleTitle, options: { fontSize: 44, bold: true, align: 'center' } }],
    750,
    58.67,
  )
  assert.equal(untouched[0].text, puzzleTitle)
})

test('preventExportTitleOrphan respects per-run font sizes and consecutive spaces split across slices', () => {
  // Large trailing run should not overflow the box when combined with previous word
  const oversized = preventExportTitleOrphan(
    [
      { text: 'Intro words here ', options: { fontSize: 16, bold: false, align: 'center' } },
      { text: 'Supercalifragilistic', options: { fontSize: 72, bold: true, align: 'center' } },
    ],
    400,
    24,
  )
  assert.equal(oversized.map(s => s.text).join(''), 'Intro words here Supercalifragilistic')

  // Consecutive spaces split across two slices at one word boundary must only consume one replacement
  const splitSpaces = preventExportTitleOrphan(
    [
      { text: 'Running a Neighborhood Seed Exchange in ', options: { fontSize: 44, bold: true, align: 'center' } },
      { text: ' Early ', options: { fontSize: 44, bold: true, align: 'center' } },
      { text: 'Spring', options: { fontSize: 44, bold: true, align: 'center' } },
    ],
    750,
    58.67,
  )
  const joined = splitSpaces.map(s => s.text).join('')
  assert.ok(joined.endsWith('in\u00A0\u00A0Early\u00A0Spring'))
  assert.equal(joined.replaceAll('\u00A0', ' '), 'Running a Neighborhood Seed Exchange in  Early Spring')
})
