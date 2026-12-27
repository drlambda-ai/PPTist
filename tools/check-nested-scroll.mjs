#!/usr/bin/env node
/**
 * Automated nested-scroll style guard for PPTist (Vue 3 / SCSS).
 *
 * ESLint JS/TS rules cannot inspect Vue `<style lang="scss">` blocks, which is
 * where nested scroll regressions happen (e.g. `.hotkey-doc { overflow: auto }`
 * inside `Modal.vue`, or `.editor { overflow: auto }` wrapping `.prosemirror-editor`
 * in `Remark/Editor.vue`).
 *
 * Enforces:
 *   1. Every `overflow: auto|scroll` or `overflow-y: auto|scroll` declaration in
 *      `src/**` (`.vue` `<style>` blocks, `.scss`, `.css`) must appear in an
 *      explicitly allowlisted editor panel/modal/canvas file AND must not exceed
 *      that file's audited scroll-container count.
 *   2. No `100vh` / `100dvh` / `100svh` height lock paired with `overflow: hidden`
 *      outside the root editor shell (`src/assets/styles/global.scss`).
 *
 * Runs in:
 *   - `.husky/pre-commit`
 *   - `npm run check:scroll` (also called from `npm run build-only` and CI)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

/**
 * Explicit allowlist of audited editor/modal/overlay scroll containers with
 * their maximum permitted `overflow(-y)?: auto|scroll` declaration count.
 * Adding a second scroll container to an allowlisted file (such as `.editor`
 * wrapping `.prosemirror-editor` in `Remark/Editor.vue`) fails the check.
 */
export const SCROLL_ALLOWLIST = new Map([
  // Base styles & mixins
  ['src/assets/styles/global.scss', { maxCount: 1, reason: 'native textarea overflow' }],
  ['src/assets/styles/mixin.scss', { maxCount: 1, reason: '@mixin overflow-overlay helper' }],
  // Shared overlay / picker primitives
  ['src/components/Modal.vue', { maxCount: 1, reason: 'modal body scroll container' }],
  ['src/components/Drawer.vue', { maxCount: 1, reason: 'drawer body scroll container' }],
  ['src/components/MoveablePanel.vue', { maxCount: 1, reason: 'floating panel scroll' }],
  ['src/components/Select.vue', { maxCount: 1, reason: 'select dropdown options' }],
  ['src/components/SelectCustom.vue', { maxCount: 1, reason: 'custom select options' }],
  ['src/components/ImageWaterfallViewer.vue', { maxCount: 1, reason: 'image gallery modal' }],
  // Editor canvas / docked side panels & dialogs
  ['src/views/Editor/AIPPTDialog.vue', { maxCount: 3, reason: 'AI outline/preview panes' }],
  ['src/views/Editor/ChatPanel.vue', { maxCount: 1, reason: 'docked AI chat thread' }],
  ['src/views/Editor/NotesPanel.vue', { maxCount: 1, reason: 'speaker notes list' }],
  ['src/views/Editor/SelectPanel.vue', { maxCount: 1, reason: 'layer selection tree' }],
  ['src/views/Editor/TemplateDeckPanel.vue', { maxCount: 1, reason: 'template deck picker' }],
  ['src/views/Editor/CanvasTool/LinePool.vue', { maxCount: 1, reason: 'line preset popover' }],
  ['src/views/Editor/CanvasTool/SVGPathEditor.vue', { maxCount: 2, reason: 'SVG path editor canvas/controls' }],
  ['src/views/Editor/CanvasTool/ShapePool.vue', { maxCount: 1, reason: 'shape preset popover' }],
  ['src/views/Editor/ExportDialog/ExportJSON.vue', { maxCount: 1, reason: 'JSON export viewer' }],
  ['src/views/Editor/Remark/Editor.vue', { maxCount: 1, reason: '.prosemirror-editor only (wrapper .editor must stay overflow: hidden)' }],
  ['src/views/Editor/Thumbnails/Templates.vue', { maxCount: 3, reason: 'template thumbnail grids' }],
  ['src/views/Editor/Thumbnails/index.vue', { maxCount: 1, reason: 'slide thumbnail rail' }],
  ['src/views/Editor/Toolbar/ElementAnimationPanel.vue', { maxCount: 1, reason: 'animation panel list' }],
  ['src/views/Editor/Toolbar/ElementStylePanel/ShapeStylePanel.vue', { maxCount: 1, reason: 'shape style picker' }],
  ['src/views/Editor/Toolbar/SlideDesignPanel/ThemeStylesExtract.vue', { maxCount: 1, reason: 'theme style swatches' }],
  // Mobile editor / preview panes
  ['src/views/Mobile/MobilePlayer.vue', { maxCount: 1, reason: 'mobile player viewport' }],
  ['src/views/Mobile/MobilePreview.vue', { maxCount: 1, reason: 'mobile slide preview list' }],
  ['src/views/Mobile/MobileEditor/ElementToolbar.vue', { maxCount: 1, reason: 'mobile element toolbar' }],
  ['src/views/Mobile/MobileEditor/SlideToolbar.vue', { maxCount: 1, reason: 'mobile slide toolbar' }],
]);

const OVERFLOW_SCROLL_RE = /\boverflow(?:-y)?\s*:\s*(?:auto|scroll)\b/g;
const VIEWPORT_HEIGHT_RE = /\bheight\s*:\s*100(?:d|s)?vh\b/;
const OVERFLOW_HIDDEN_RE = /\boverflow(?:-y)?\s*:\s*hidden\b/;

function stripComments(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

export function extractStyleText(relPath, content) {
  if (relPath.endsWith('.vue')) {
    const blocks = [];
    const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
    let m;
    while ((m = re.exec(content)) !== null) {
      blocks.push(m[1]);
    }
    return stripComments(blocks.join('\n'));
  }
  return stripComments(content);
}

export function checkFileContent(relPath, content) {
  const normalized = relPath.replace(/\\/g, '/');
  const styleText = extractStyleText(normalized, content);
  const errors = [];
  if (!styleText) return errors;

  const matches = [...styleText.matchAll(OVERFLOW_SCROLL_RE)];
  const allow = SCROLL_ALLOWLIST.get(normalized);

  if (matches.length > 0) {
    if (!allow) {
      errors.push(
        `${normalized}: found ${matches.length} unallowlisted vertical scroll declaration(s) (${matches[0][0]}). ` +
          `Let the parent Modal/shell own scrolling or add an audited entry to SCROLL_ALLOWLIST in tools/check-nested-scroll.mjs.`,
      );
    } else if (matches.length > allow.maxCount) {
      errors.push(
        `${normalized}: found ${matches.length} vertical scroll declaration(s), exceeding audited maxCount=${allow.maxCount} (${allow.reason}). ` +
          `Avoid adding a nested scroll container inside this component.`,
      );
    }
  }

  if (
    normalized !== 'src/assets/styles/global.scss' &&
    VIEWPORT_HEIGHT_RE.test(styleText) &&
    OVERFLOW_HIDDEN_RE.test(styleText)
  ) {
    errors.push(
      `${normalized}: combines 100(d|s)?vh height lock with overflow: hidden outside global shell.`,
    );
  }

  return errors;
}

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else if (/\.(vue|scss|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

export function checkRepo(rootDir = ROOT) {
  const srcDir = path.join(rootDir, 'src');
  const files = walk(srcDir);
  const errors = [];
  for (const full of files) {
    const rel = path.relative(rootDir, full).replace(/\\/g, '/');
    const content = fs.readFileSync(full, 'utf8');
    errors.push(...checkFileContent(rel, content));
  }
  return { fileCount: files.length, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { fileCount, errors } = checkRepo();
  if (errors.length > 0) {
    console.error(`check-nested-scroll FAILED (${errors.length} violation(s)):`);
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(
    `✓ check-nested-scroll: ${fileCount} Vue/SCSS/CSS files verified (${SCROLL_ALLOWLIST.size} allowlisted editor/overlay panels)`,
  );
}
