import assert from 'node:assert/strict';
import test from 'node:test';
import { checkFileContent } from './check-nested-scroll.mjs';

test('rejects regression in HotkeyDoc.vue adding overflow: auto inside Modal', () => {
  const errs = checkFileContent(
    'src/views/Editor/EditorHeader/HotkeyDoc.vue',
    `<template><div class="hotkey-doc" /></template><style lang="scss">.hotkey-doc { height: 100%; overflow: auto; }</style>`,
  );
  assert.equal(errs.length, 1);
  assert.match(errs[0], /unallowlisted vertical scroll/);
});

test('rejects regression in Remark/Editor.vue adding second overflow: auto on .editor wrapper', () => {
  const errs = checkFileContent(
    'src/views/Editor/Remark/Editor.vue',
    `<style lang="scss">.editor { overflow: auto; } .prosemirror-editor { overflow: auto; }</style>`,
  );
  assert.equal(errs.length, 1);
  assert.match(errs[0], /exceeding audited maxCount=1/);
});

test('allows Remark/Editor.vue with single .prosemirror-editor scroll container', () => {
  const errs = checkFileContent(
    'src/views/Editor/Remark/Editor.vue',
    `<style lang="scss">.editor { overflow: hidden; } .prosemirror-editor { overflow: auto; }</style>`,
  );
  assert.equal(errs.length, 0);
});

test('rejects 100vh + overflow: hidden outside global shell', () => {
  const errs = checkFileContent(
    'src/views/Editor/CustomPanel.vue',
    `<style lang="scss">.panel { height: 100vh; overflow: hidden; }</style>`,
  );
  assert.equal(errs.length, 1);
  assert.match(errs[0], /100\(d\|s\)\?vh height lock/);
});
