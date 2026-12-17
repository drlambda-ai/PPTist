/* eslint-env node */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import {
  DEFAULT_CN_FONT_FACE,
  DEFAULT_JP_FONT_FACE,
  hasJapaneseKana,
  resolveExportDefaultFontFace,
} from '../src/utils/exportFont.ts'

const require = createRequire(import.meta.url)
const PptxGenJS = require('pptxgenjs')
const JSZip = require('jszip')

const makeTextSlide = (content, remark = '') => ({
  id: 's1',
  remark,
  elements: [
    {
      type: 'text',
      id: 't1',
      left: 40,
      top: 40,
      width: 400,
      height: 80,
      content,
      rotate: 0,
      defaultFontName: '',
      defaultColor: '#000000',
    },
  ],
})

test('hasJapaneseKana distinguishes Japanese kana from Chinese and Latin text', () => {
  assert.equal(hasJapaneseKana('日本のAI市場'), true)
  assert.equal(hasJapaneseKana('プレゼン資料'), true)
  assert.equal(hasJapaneseKana('ｶﾀｶﾅ'), true)
  assert.equal(hasJapaneseKana('史蒂夫・乔布斯'), false)
  assert.equal(hasJapaneseKana('中国人工智能市场'), false)
  assert.equal(hasJapaneseKana('Market Overview 2026'), false)
})

test('resolveExportDefaultFontFace selects Yu Gothic for Japanese slides and keeps 微软雅黑 for Chinese/Latin', () => {
  assert.equal(resolveExportDefaultFontFace([makeTextSlide('<p>日本語のスライド</p>')]), DEFAULT_JP_FONT_FACE)
  assert.equal(
    resolveExportDefaultFontFace([
      {
        id: 's1',
        elements: [
          {
            type: 'table',
            id: 'tbl1',
            data: [[{ id: 'c1', colspan: 1, rowspan: 1, text: 'サービス一覧' }]],
          },
        ],
      },
    ]),
    DEFAULT_JP_FONT_FACE,
  )
  assert.equal(
    resolveExportDefaultFontFace([
      {
        id: 's1',
        elements: [
          {
            type: 'chart',
            id: 'ch1',
            data: { labels: ['2024', '2025'], legends: ['サービスA'], series: [[10, 20]] },
          },
        ],
      },
    ]),
    DEFAULT_JP_FONT_FACE,
  )
  assert.equal(
    resolveExportDefaultFontFace([
      { id: 's1', elements: [{ type: 'table', id: 'tbl-bad', data: null }] },
    ]),
    DEFAULT_CN_FONT_FACE,
  )
  assert.equal(resolveExportDefaultFontFace([makeTextSlide('<p>市场分析・报告</p>')]), DEFAULT_CN_FONT_FACE)
  assert.equal(resolveExportDefaultFontFace([makeTextSlide('<p>Quarterly Review</p>')]), DEFAULT_CN_FONT_FACE)
})

test('pptxgenjs writes <a:ea typeface="Yu Gothic"> for Japanese decks and preserves Chinese default', async () => {
  const buildSlideXml = async (slides, text) => {
    const fontFace = resolveExportDefaultFontFace(slides)
    const pptx = new PptxGenJS()
    const slide = pptx.addSlide()
    slide.addText(text, { x: 0.5, y: 0.5, w: 6, h: 1, fontFace })
    const buf = await pptx.write({ outputType: 'nodebuffer' })
    const zip = await JSZip.loadAsync(buf)
    return zip.file('ppt/slides/slide1.xml').async('string')
  }

  const jpXml = await buildSlideXml([makeTextSlide('<p>日本のAI市場</p>')], '日本のAI市場')
  assert.match(jpXml, /<a:ea typeface="Yu Gothic"/)

  const cnXml = await buildSlideXml([makeTextSlide('<p>市场分析</p>')], '市场分析')
  assert.match(cnXml, /<a:ea typeface="微软雅黑"/)
})
