import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('editSlide only sends X-Quiet-402 when fallback is enabled and redesign caller passes fallback=!args.redesign', () => {
  const src = fs.readFileSync(path.join(root, 'src/views/Editor/TemplateDeckPanel.vue'), 'utf8')

  const editSlideStart = src.indexOf('const editSlide = async')
  assert.ok(editSlideStart !== -1, 'editSlide definition must exist')
  const editSlideEnd = src.indexOf('\n}', editSlideStart) + 2
  const editSlideBlock = src.slice(editSlideStart, editSlideEnd)
  assert.ok(
    editSlideBlock.includes('editSlideWith(index, instruction, true, fallback)'),
    'editSlide must pass fallback as quiet402 to editSlideWith',
  )
  assert.ok(
    editSlideBlock.includes('editSlideWith(index, instruction, false, false)'),
    'standard fallback call must not suppress 402 paywall',
  )

  const editWithStart = src.indexOf('const editSlideWith = async')
  assert.ok(editWithStart !== -1, 'editSlideWith definition must exist')
  const chatEditFetchIdx = src.indexOf("fetch('/api/tools/chat_edit'", editWithStart)
  assert.ok(chatEditFetchIdx !== -1, 'chat_edit fetch must exist inside editSlideWith')
  const editWithBlock = src.slice(editWithStart, chatEditFetchIdx + 300)
  assert.ok(
    editWithBlock.includes("...(quiet402 ? { 'X-Quiet-402': '1' } : {})"),
    'editSlideWith must gate X-Quiet-402 on quiet402, not unconditionally on advanced',
  )
  assert.ok(
    !editWithBlock.includes("...(advanced ? { 'X-Quiet-402': '1' } : {})"),
    'editSlideWith must not unconditionally suppress 402 when advanced=true and fallback=false',
  )

  assert.ok(
    src.includes('editSlide(i, args.instruction, (!!args.hard || !!args.redesign) && canAdvanced, !args.redesign)'),
    'edit_page redesign caller must pass !args.redesign as fallback so 402 opens paywall',
  )
})

test('uploadFile skips retry on non-retryable Blob 4xx errors and aborts cleanly during backoff', () => {
  const src = fs.readFileSync(path.join(root, 'src/views/Editor/TemplateDeckPanel.vue'), 'utf8')
  const helperStart = src.indexOf('const NON_RETRYABLE_BLOB_ERRORS = new Set([')
  const uploadStart = src.indexOf('const uploadFile = async', helperStart)
  const uploadEnd = src.indexOf('const showPptx = async', uploadStart)
  assert.ok(helperStart !== -1 && uploadStart !== -1 && uploadEnd !== -1)

  const block = src.slice(helperStart, uploadEnd)
  assert.ok(block.includes("'BlobFileTooLargeError'"), 'must treat oversized files as non-retryable')
  assert.ok(block.includes("'BlobAccessError'"), 'must treat 403/access errors as non-retryable')
  assert.ok(block.includes('if (isNonRetryableBlobError(err)) throw err'), 'uploadFile must not retry permanent 4xx errors')
  assert.ok(block.includes('await sleepAbortable(1000, opts?.signal)'), 'uploadFile backoff must be abort-aware')
  assert.ok(block.includes("new DOMException('aborted', 'AbortError')"), 'aborted upload must reject with AbortError so UI reports Cancelled')
})

test('AIPPTDialog createOutline and createPPT skip duplicate message.error when host paywall already opened', () => {
  const src = fs.readFileSync(path.join(root, 'src/views/Editor/AIPPTDialog.vue'), 'utf8')
  assert.ok(src.includes("import { OutOfCredits, host } from '@/embed'"))

  const outlineStart = src.indexOf('api.AIPPT_Outline(')
  const createPptStart = src.indexOf('const createPPT = async')
  const createPptCall = src.indexOf('api.AIPPT({', createPptStart)
  assert.ok(outlineStart !== -1 && createPptStart !== -1 && createPptCall !== -1)

  const outlineBlock = src.slice(outlineStart, createPptStart)
  const pptBlock = src.slice(createPptCall, createPptCall + 900)
  assert.ok(outlineBlock.includes('if (e instanceof OutOfCredits && host?.outOfCredits) return'))
  assert.ok(pptBlock.includes('if (e instanceof OutOfCredits && host?.outOfCredits) return'))
})
