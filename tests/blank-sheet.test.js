// Tests for the blank sheet (js/blank-sheet.js): pages of empty boxes in 10, 12 or 15 mm, with
// or without the pinyin strip (the Page layout setting), 田字格 / 米字格 / plain.
// Run: node --test tests/blank-sheet.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  layoutBlank, blankGeometry, blankTitle, blankFileName, blankBoxOf, blankGuideOf, clampPages,
  BLANK_BOXES, BLANK_GUIDES, MOST_BLANK_PAGES,
} from '../js/blank-sheet.js';
import { MM, PAGE_HEIGHT, FULL_FOOTER_Y } from '../js/layout.js';
import { drawSheet, footerName } from '../js/draw.js';
import { DEFAULT_SETTINGS } from '../js/store.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mm = points => points / MM;
const mmFromTop = y => (PAGE_HEIGHT - y) / MM;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a} != ${b}`);

// columns x rows for every box size and page layout (the table in CLAUDE.md).
const TABLE = {
  'full-pinyin': { 10: [19, 18], 12: [16, 16], 15: [13, 13] },
  full: { 10: [19, 27], 12: [16, 23], 15: [13, 18] },
  classic: { 10: [18, 26], 12: [15, 21], 15: [12, 17] },
};

test('the settings and their defaults', () => {
  assert.deepEqual(BLANK_BOXES, [10, 12, 15]);
  assert.deepEqual(BLANK_GUIDES, ['tian', 'mi', 'plain']);
  assert.equal(DEFAULT_SETTINGS.blankBox, 10);
  assert.equal(DEFAULT_SETTINGS.blankPages, 1);
  assert.equal(DEFAULT_SETTINGS.blankGuide, 'tian');
  assert.equal(blankBoxOf('12'), 12);
  assert.equal(blankBoxOf(14), 10);
  assert.equal(blankGuideOf('mi'), 'mi');
  assert.equal(blankGuideOf('grid'), 'tian');
  assert.equal(clampPages(''), 1);
  assert.equal(clampPages(0), 1);
  assert.equal(clampPages('3'), 3);
  assert.equal(clampPages(2.7), 2);
  assert.equal(clampPages(99), MOST_BLANK_PAGES);
});

test('boxes per row and rows per page for every size and layout', () => {
  for (const [layout, sizes] of Object.entries(TABLE)) {
    for (const [box, [columns, rows]] of Object.entries(sizes)) {
      const g = blankGeometry(Number(box), layout);
      assert.deepEqual([g.columns, g.rows], [columns, rows], `${layout} ${box} mm`);
    }
  }
  // An unknown layout is Classic, as everywhere else.
  assert.equal(blankGeometry(10, 'wide').columns, 18);
});

test('the grid stays inside the margins and is centred', () => {
  for (const layout of Object.keys(TABLE)) {
    for (const box of BLANK_BOXES) {
      const g = blankGeometry(box, layout);
      const [left, right, top, bottom] = layout === 'classic' ? [15, 195, 20, 280] : [7, 203, 7, 285.5];
      const gridRight = g.gridLeftMm + g.columns * box;
      const gridBottom = g.gridTopMm + g.rows * g.cellMm;
      assert.ok(g.gridLeftMm >= left - 1e-6 && gridRight <= right + 1e-6, `${layout} ${box}: across`);
      assert.ok(g.gridTopMm >= top - 1e-6 && gridBottom <= bottom + 1e-6, `${layout} ${box}: down`);
      near(g.gridLeftMm, 210 - gridRight, `${layout} ${box}: centred across`);
      near(g.gridTopMm - top, bottom - gridBottom, `${layout} ${box}: centred down`);
    }
  }
});

test('every page is the whole grid, with the guide lines chosen', () => {
  for (const layout of Object.keys(TABLE)) {
    for (const box of BLANK_BOXES) {
      const { columns, rows } = blankGeometry(box, layout);
      for (const [guide, perBox] of [['tian', 2], ['mi', 4], ['plain', 0]]) {
        const sheet = layoutBlank({ box, pageLayout: layout, pages: 2, guide });
        assert.equal(sheet.pages.length, 2);
        for (const page of sheet.pages) {
          assert.equal(page.grid.length, (rows + 1) + (columns + 1), `${layout} ${box} ${guide}: grid lines`);
          assert.equal(page.crosses.length, rows * columns * perBox, `${layout} ${box} ${guide}: guide lines`);
          assert.equal(page.chars.length, 0);
          assert.equal(page.texts.length, 0);
        }
      }
    }
  }
});

test('the pinyin strip: a line under it in every row, and no guide line inside it', () => {
  const sheet = layoutBlank({ box: 10, pageLayout: 'full-pinyin', pages: 1, guide: 'mi' });
  const g = blankGeometry(10, 'full-pinyin');
  const page = sheet.pages[0];
  const strips = page.marks.filter(m => m.kind === 'strip');
  assert.equal(strips.length, g.rows);
  assert.ok(sheet.style.strip, 'the strip line has a style');
  // Row r: strip from gridTop + r*15 to +5 mm, box from +5 to +15 mm.
  for (const line of page.crosses) {
    const top = mmFromTop(Math.max(line.y1, line.y2)) - g.gridTopMm;
    const bottom = mmFromTop(Math.min(line.y1, line.y2)) - g.gridTopMm;
    const r = Math.floor((top + 1e-6) / g.cellMm);
    assert.ok(top >= r * g.cellMm + g.stripMm - 1e-6, 'a guide line starts under the strip');
    assert.ok(bottom <= (r + 1) * g.cellMm + 1e-6, 'and ends in the same box');
  }
  // Without the strip: no strip lines.
  assert.equal(layoutBlank({ box: 15, pageLayout: 'full', pages: 1 }).pages[0].marks.length, 0);
});

test('pages are 1 to 20, and the footer place', () => {
  assert.equal(layoutBlank({ box: 12, pageLayout: 'full', pages: 0 }).pages.length, 1);
  assert.equal(layoutBlank({ box: 12, pageLayout: 'full', pages: 50 }).pages.length, 20);
  assert.equal(layoutBlank({}).pages.length, 1);
  const full = layoutBlank({ box: 10, pageLayout: 'full-pinyin', pages: 1 });
  near(mmFromTop(full.footer.y), FULL_FOOTER_Y, 'footer baseline');
  near(mm(full.footer.left), 10, 'footer left = grid left');
  near(mm(full.footer.right), 200, 'footer right = grid right');
  // Classic has no footer place of its own: draw.js puts it at 291 mm, x 15-195 (the grid).
  assert.equal(layoutBlank({ box: 10, pageLayout: 'classic', pages: 1 }).footer, undefined);
});

test('the lines: 10 mm like small boxes, 12 and 15 mm like large boxes', () => {
  assert.equal(layoutBlank({ box: 10 }).style.grid.color, '#9a9a9a');
  assert.equal(layoutBlank({ box: 12 }).style.grid.color, '#666666');
  assert.equal(layoutBlank({ box: 15 }).style.cross.color, '#b0b0b0');
  near(mm(layoutBlank({ box: 15 }).style.box), 15, 'box size');
});

test('the title in the footer and the file name', () => {
  assert.equal(blankTitle({ box: 10, pageLayout: 'full-pinyin', guide: 'tian' }), 'Blank sheet · 10 mm · pinyin strip');
  assert.equal(blankTitle({ box: 15, pageLayout: 'full', guide: 'tian' }), 'Blank sheet · 15 mm');
  assert.equal(blankTitle({ box: 12, pageLayout: 'classic', guide: 'mi' }), 'Blank sheet · 12 mm · 米字格');
  assert.equal(footerName(blankTitle({ box: 10, pageLayout: 'full' })), 'Blank sheet · 10 mm');
  assert.equal(blankFileName({ box: 10, pageLayout: 'full-pinyin', guide: 'tian' }), 'blank_10mm_strip.pdf');
  assert.equal(blankFileName({ box: 15, pageLayout: 'full', guide: 'tian' }), 'blank_15mm.pdf');
  assert.equal(blankFileName({ box: 12, pageLayout: 'classic', guide: 'mi' }), 'blank_12mm_mizige.pdf');
  assert.equal(blankFileName({ box: 12, pageLayout: 'full', guide: 'plain' }), 'blank_12mm_plain.pdf');
});

test('draws a PDF with the chosen number of pages', async () => {
  const fonts = {
    kai: fs.readFileSync(path.join(ROOT, 'fonts', 'ukai-cn.ttf')),
    print: fs.readFileSync(path.join(ROOT, 'fonts', 'noto-sans-sc.ttf')),
  };
  const options = { box: 12, pageLayout: 'full-pinyin', pages: 3, guide: 'mi' };
  const bytes = await drawSheet(layoutBlank(options), fonts, blankTitle(options));
  const text = Buffer.from(bytes).toString('latin1');
  assert.ok(text.startsWith('%PDF-'));
  assert.equal((text.match(/\/Type\s*\/Page[^s]/g) || []).length, 3);
});
