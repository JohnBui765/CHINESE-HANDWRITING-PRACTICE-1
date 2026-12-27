// Tests for the page layouts of the grid and sentence sheets (layout.js PAGE_LAYOUTS):
// "classic", "full" (7 mm margins, every page filled) and "full-pinyin" (the same, with a 5 mm
// pinyin strip on top of every box). Run: node --test tests/page-layout.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  layoutSheet, emptyRows, gridGeometry, tooLongForPage, smallPartOfSpeech, pageLayoutOf,
  PAGE_LAYOUTS, DEFAULT_PAGE_LAYOUT, STRIP_MM, FULL_FOOTER_Y, FULL_MARGIN, fullColumns, MM, PAGE_HEIGHT, PAGE_WIDTH, HEADER_TEXT,
} from '../js/layout.js';
import { layoutSentences, maxCopies, sentenceTooLong } from '../js/sentence-sheet.js';
import { DEFAULT_SETTINGS } from '../js/store.js';

const item = (word, rows, extra = {}) => ({ word, pinyin: '', meaning: '', rows, ...extra });
const mmFromTop = y => (PAGE_HEIGHT - y) / MM;
const mm = points => points / MM;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a} != ${b}`);
// How many blocks of `rows` empty rows each fit on the first page.
const perPage = (boxSize, layout, rows, extra = {}) => {
  const words = Array.from({ length: 12 }, () => item('哪', rows, extra));
  return layoutSheet(words, boxSize, layout).blocks.filter(b => b.page === 0).length;
};

test('the three layouts, the default, and unknown names', () => {
  assert.deepEqual(PAGE_LAYOUTS, ['classic', 'full', 'full-pinyin']);
  assert.equal(DEFAULT_PAGE_LAYOUT, 'full-pinyin');
  assert.equal(DEFAULT_SETTINGS.pageLayout, 'full-pinyin');
  assert.equal(STRIP_MM, 5);
  assert.equal(pageLayoutOf('full'), 'full');
  assert.equal(pageLayoutOf(undefined), 'classic');
  assert.equal(pageLayoutOf('wide'), 'classic');
});

test('geometry: columns, rows per page and "Page" in every layout', () => {
  const rows = (size, layout) => {
    const g = gridGeometry(size, layout);
    return [g.columns, g.rowsPerPage, g.maxRows, g.cellMm];
  };
  assert.equal(FULL_MARGIN, 7);
  assert.deepEqual([15, 12, 10].map(fullColumns), [13, 16, 19]);
  assert.deepEqual(rows('small', 'classic'), [18, 26, 24, 10]);
  assert.deepEqual(rows('small', 'full'), [19, 27, 25, 10]);
  assert.deepEqual(rows('small', 'full-pinyin'), [19, 18, 16, 15]);
  assert.deepEqual(rows('large', 'classic'), [12, 17, 15, 15]);
  assert.deepEqual(rows('large', 'full'), [13, 17, 15, 15]);
  assert.deepEqual(rows('large', 'full-pinyin'), [13, 13, 11, 20]);
  assert.equal(emptyRows('Page', 'small', 1, 0, 'full-pinyin'), 16);
  assert.equal(emptyRows(30, 'large', 1, 0, 'full-pinyin'), 11);
  assert.equal(emptyRows('Page', 'large', 1, 1, 'full-pinyin'), 10);   // with the example row
});

test('classic is the default and gives the sheets as before (no footer place, header kept)', () => {
  const words = [item('女朋友', 3), item('哪', 'Page')];
  assert.deepEqual(layoutSheet(words, 'small'), layoutSheet(words, 'small', 'classic'));
  assert.deepEqual(layoutSheet(words, 'large'), layoutSheet(words, 'large', 'nonsense'));
  const classic = layoutSheet(words, 'small');
  assert.equal(classic.footer, undefined);
  assert.ok(classic.pages[0].texts.some(t => t.text === HEADER_TEXT));
});

test('small boxes, full page: 19 columns from x 10 to 200 mm, grid centred between 7 and 285.5 mm, no header, footer at 288.5 mm', () => {
  for (const layout of ['full', 'full-pinyin']) {
    const sheet = layoutSheet([item('你好', 3)], 'small', layout);
    const page = sheet.pages[0];
    const xs = page.grid.flatMap(l => [l.x1, l.x2]);
    const ys = page.grid.flatMap(l => [l.y1, l.y2]);
    near(mm(Math.min(...xs)), 10, `${layout} left`);
    near(mm(Math.max(...xs)), 200, `${layout} right`);
    near(mmFromTop(Math.max(...ys)), 11.25, `${layout} grid top`);
    near(mmFromTop(Math.min(...ys)), 281.25, `${layout} grid bottom`);
    assert.ok(!page.texts.some(t => t.text === HEADER_TEXT), `${layout}: no header`);
    near(mmFromTop(sheet.footer.y), FULL_FOOTER_Y, 'footer');
    near(mm(sheet.footer.left), 10, 'footer left');
    near(mm(sheet.footer.right), 200, 'footer right');
  }
});

test('the pinyin strip: a line under every strip, crosses and characters in the square box only', () => {
  const sheet = layoutSheet([item('你好', 1)], 'small', 'full-pinyin');
  const page = sheet.pages[0];
  const strips = page.marks.filter(m => m.kind === 'strip');
  assert.equal(strips.length, 18);   // one per row
  near(mmFromTop(strips[0].y1), 16.25, 'first strip line (11.25 + 5)');
  near(mmFromTop(strips[1].y1), 31.25, 'second strip line (11.25 + 15 + 5)');
  // The KaiTi 你 sits in the middle of the first square box: 11.25 + 5 + 5 mm.
  const kai = page.chars.find(c => c.ch === '你' && c.font === 'kai');
  const print = page.chars.find(c => c.ch === '你' && c.font === 'print');
  near(mmFromTop(kai.cy), 21.25, 'KaiTi centre');
  near(mmFromTop(print.cy), 36.25, 'print centre');
  near(mm(kai.cx), 15, 'first column centre');
  // No dashed line goes into a strip: every vertical cross piece is 10 mm long and starts at a
  // square box's bottom.
  const vertical = page.crosses.filter(l => l.x1 === l.x2);
  assert.ok(vertical.every(l => Math.abs(mm(l.y2 - l.y1) - 10) < 0.01));
  assert.equal(sheet.style.strip.width, 0.35);
  // Without the strip there are no strip lines.
  assert.equal(layoutSheet([item('你好', 1)], 'small', 'full').pages[0].marks.filter(m => m.kind === 'strip').length, 0);
});

test('words per page in each layout (the numbers in the assessment)', () => {
  const table = {
    small: { classic: [8, 5, 3], full: [9, 5, 3], 'full-pinyin': [6, 3, 2] },
    large: { classic: [4, 2, 2], full: [5, 3, 2], 'full-pinyin': [4, 2, 1] },
  };
  for (const [size, layouts] of Object.entries(table)) {
    for (const [layout, counts] of Object.entries(layouts)) {
      assert.deepEqual([1, 3, 6].map(n => perPage(size, layout, n)), counts, `${size} ${layout}`);
    }
  }
});

test('large boxes, full page: 13 columns, first label at 11 mm, grid top 13.5 mm, tighter gaps, nothing below 285.5 mm', () => {
  const words = [item('你好', 'Page', { example: '你好！', examplePinyin: 'Nǐ hǎo!', exampleMeaning: 'Hello!' })];
  const sheet = layoutSheet(words, 'large', 'full-pinyin');
  const page = sheet.pages[0];
  near(mmFromTop(page.texts[0].y), 11, 'label');
  near(mmFromTop(Math.max(...page.grid.map(l => l.y1))), 13.5, 'grid top');
  const xs = page.grid.flatMap(l => [l.x1, l.x2]);
  near(mm(Math.min(...xs)), 7.5, 'left');
  near(mm(Math.max(...xs)), 202.5, 'right');
  const lowest = Math.min(...page.texts.map(t => t.y), ...page.grid.map(l => l.y2));
  assert.ok(mmFromTop(lowest) <= 285.5 + 1e-6, `lowest ${mmFromTop(lowest)}`);
  near(mmFromTop(sheet.footer.y), 288.5, 'footer');
  near(mm(sheet.footer.left), 7.5, 'footer lined up with the grid');
  // 2 model rows + 1 example row + 10 empty rows = 13 rows of 20 mm.
  assert.equal(sheet.blocks[0].rows, 13);
  // The example sentence's KaiTi row is the third row, centred in its square box.
  const kai = page.chars.filter(c => c.font === 'kai' && c.ch === '你');
  near(mmFromTop(kai[1].cy), 13.5 + 40 + 5 + 7.5, 'example row centre');
  // From one grid to the next: 3 + 5 + 2.5 = 10.5 mm (16.5 in classic).
  const two = layoutSheet([item('你', 1), item('好', 1)], 'large', 'full');
  near(two.blocks[1].gridTopMm - (two.blocks[0].gridTopMm + 3 * 15), 10.5, 'gap');
});

test('a full page has no blank band: the last block on each page gets the rows that are left', () => {
  // Large boxes with the strip: two blocks of 2 + 3 rows; the second grows to the bottom.
  const sheet = layoutSheet([item('你', 3), item('好', 3), item('他', 3)], 'large', 'full-pinyin');
  assert.deepEqual(sheet.blocks.map(b => [b.page, b.rows]), [[0, 5], [0, 8], [1, 13]]);
  const last = sheet.blocks[1];
  assert.ok(285.5 - (last.gridTopMm + last.rows * 20) < 20, 'less than a row is left');
  // Classic leaves them as chosen.
  assert.deepEqual(layoutSheet([item('你', 3), item('好', 3), item('他', 3)], 'large').blocks.map(b => b.rows), [5, 5, 5]);
});

test('too long for one page depends on the layout', () => {
  const long = '一'.repeat(19 * 8);   // 8 lines of 19 at small 1 cm: 16 model rows
  assert.equal(tooLongForPage(long, 'small', 0, 'full-pinyin'), false);
  assert.equal(tooLongForPage('一'.repeat(19 * 9 + 1), 'small', 0, 'full-pinyin'), true);
});

test('small part of speech uses the 19 columns of the 1 cm layouts', () => {
  const word = '一'.repeat(17);
  const label = smallPartOfSpeech({ word, partOfSpeech: 'n.' }, 'full');
  assert.equal(label.start, 17);
  assert.equal(label.end, 19);
  assert.equal(smallPartOfSpeech({ word: '一'.repeat(18), partOfSpeech: 'n.' }, 'classic'), null);
});

test('sentence sheet, full page: whole boxes between 7 mm margins, strip rows, the page filled, footer at 288.5 mm', () => {
  const sentence = { text: '我有一个女朋友。', pinyin: 'Wǒ yǒu yí ge nǚ péngyou.', meaning: 'I have a girlfriend.', phrases: [], underline: [] };
  const classic = layoutSentences([sentence], { box: 15, copies: 2 });
  const strip = layoutSentences([sentence], { box: 15, copies: 2, pageLayout: 'full-pinyin' });
  assert.equal(classic.footer, undefined);
  assert.equal(strip.style.strip.color, '#b0b0b0');
  near(mmFromTop(strip.footer.y), 288.5, 'footer');
  const ys = strip.pages[0].grid.map(l => l.y1);
  near(mmFromTop(Math.max(...ys)), 15, 'grid top');
  const xs = strip.pages[0].grid.flatMap(l => [l.x1, l.x2]);
  near(mm(Math.min(...xs)), 7.5, 'left (13 boxes of 15 mm)');
  near(mm(Math.max(...xs)), 202.5, 'right');
  // The only block on the page grows to the bottom: 13 rows of 20 mm, text baseline by 285 mm.
  assert.equal(strip.blocks[0].rows, 13);
  assert.ok(strip.pages[0].texts.every(t => mmFromTop(t.y) <= 285 + 1e-6));
  assert.equal(strip.pages[0].marks.filter(m => m.kind === 'strip').length, 13);
  // Sentences per page (12 boxes, 2 copies), classic → full → with strip:
  // 15 mm 3 → 3 → 2, 12 mm 4 → 4 → 3, 10 mm 4 → 5 → 3.
  const many = Array.from({ length: 10 }, (_, i) => ({ ...sentence, text: '我有一个女朋友。' + '一'.repeat(i % 4) }));
  for (const [box, counts] of [[15, [3, 3, 2]], [12, [4, 4, 3]], [10, [4, 5, 3]]]) {
    const count = layout => layoutSentences(many, { box, copies: 2, pageLayout: layout }).blocks.filter(b => b.page === 0).length;
    assert.deepEqual(['classic', 'full', 'full-pinyin'].map(count), counts, `${box} mm`);
  }
  assert.ok(maxCopies('一'.repeat(12), 15, 'full-pinyin') < maxCopies('一'.repeat(12), 15, 'classic'));
  assert.equal(sentenceTooLong('一'.repeat(30), 15, 'full-pinyin'), false);
  // A 13-box sentence fits one row of 15 mm boxes on a full page (two in classic).
  assert.equal(layoutSentences([{ ...sentence, text: '一'.repeat(13) }], { box: 15, copies: 1, pageLayout: 'full' }).blocks[0].lines, 1);
});
