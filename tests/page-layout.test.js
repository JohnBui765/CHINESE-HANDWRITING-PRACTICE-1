// Tests for the page layouts of the grid and sentence sheets (layout.js PAGE_LAYOUTS):
// "classic", "full" (1 cm margins) and "full-pinyin" (1 cm margins and a 5 mm pinyin strip on
// top of every box). Run: node --test tests/page-layout.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  layoutSheet, emptyRows, gridGeometry, tooLongForPage, smallPartOfSpeech, pageLayoutOf,
  PAGE_LAYOUTS, DEFAULT_PAGE_LAYOUT, STRIP_MM, FULL_FOOTER_Y, MM, PAGE_HEIGHT, PAGE_WIDTH, HEADER_TEXT,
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
  assert.deepEqual(rows('small', 'classic'), [18, 26, 24, 10]);
  assert.deepEqual(rows('small', 'full'), [19, 27, 25, 10]);
  assert.deepEqual(rows('small', 'full-pinyin'), [19, 18, 16, 15]);
  assert.deepEqual(rows('large', 'classic'), [12, 17, 15, 15]);
  assert.deepEqual(rows('large', 'full'), [12, 17, 15, 15]);
  assert.deepEqual(rows('large', 'full-pinyin'), [12, 13, 11, 20]);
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

test('small boxes, 1 cm: 19 columns from x 10 to 200 mm, grid 11 to 281 mm, no header, footer at 285 mm', () => {
  for (const layout of ['full', 'full-pinyin']) {
    const sheet = layoutSheet([item('你好', 3)], 'small', layout);
    const page = sheet.pages[0];
    const xs = page.grid.flatMap(l => [l.x1, l.x2]);
    const ys = page.grid.flatMap(l => [l.y1, l.y2]);
    near(mm(Math.min(...xs)), 10, `${layout} left`);
    near(mm(Math.max(...xs)), 200, `${layout} right`);
    near(mmFromTop(Math.max(...ys)), 11, `${layout} grid top`);
    near(mmFromTop(Math.min(...ys)), 281, `${layout} grid bottom`);
    assert.ok(!page.texts.some(t => t.text === HEADER_TEXT), `${layout}: no header`);
    near(mmFromTop(sheet.footer.y), FULL_FOOTER_Y, 'footer');
    near(mm(sheet.footer.left), 10, 'footer left');
    near(mm(sheet.footer.right), 200, 'footer right');
    assert.ok(PAGE_WIDTH - sheet.footer.right >= 10 * MM - 1e-6);
  }
});

test('the pinyin strip: a line under every strip, crosses and characters in the square box only', () => {
  const sheet = layoutSheet([item('你好', 1)], 'small', 'full-pinyin');
  const page = sheet.pages[0];
  const strips = page.marks.filter(m => m.kind === 'strip');
  assert.equal(strips.length, 18);   // one per row
  near(mmFromTop(strips[0].y1), 16, 'first strip line (11 + 5)');
  near(mmFromTop(strips[1].y1), 31, 'second strip line (11 + 15 + 5)');
  // The KaiTi 你 sits in the middle of the first square box: 11 + 5 + 5 = 21 mm.
  const kai = page.chars.find(c => c.ch === '你' && c.font === 'kai');
  const print = page.chars.find(c => c.ch === '你' && c.font === 'print');
  near(mmFromTop(kai.cy), 21, 'KaiTi centre');
  near(mmFromTop(print.cy), 36, 'print centre');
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
    large: { classic: [4, 2, 2], full: [4, 3, 2], 'full-pinyin': [3, 2, 1] },
  };
  for (const [size, layouts] of Object.entries(table)) {
    for (const [layout, counts] of Object.entries(layouts)) {
      assert.deepEqual([1, 3, 6].map(n => perPage(size, layout, n)), counts, `${size} ${layout}`);
    }
  }
});

test('large boxes, 1 cm: first label at 14 mm, grid top 17 mm, nothing below 282 mm', () => {
  const words = [item('你好', 'Page', { example: '你好！', examplePinyin: 'Nǐ hǎo!', exampleMeaning: 'Hello!' })];
  const sheet = layoutSheet(words, 'large', 'full-pinyin');
  const page = sheet.pages[0];
  near(mmFromTop(page.texts[0].y), 14, 'label');
  near(mmFromTop(Math.max(...page.grid.map(l => l.y1))), 17, 'grid top');
  const lowest = Math.min(...page.texts.map(t => t.y), ...page.grid.map(l => l.y2));
  assert.ok(mmFromTop(lowest) <= 282 + 1e-6, `lowest ${mmFromTop(lowest)}`);
  near(mmFromTop(sheet.footer.y), 285, 'footer');
  near(mm(sheet.footer.left), 15, 'footer lined up with the grid');
  // 2 model rows + 1 example row + 10 empty rows = 13 rows of 20 mm.
  assert.equal(sheet.blocks[0].rows, 13);
  // The example sentence's KaiTi row is the third row, centred in its square box.
  const kai = page.chars.filter(c => c.font === 'kai' && c.ch === '你');
  near(mmFromTop(kai[1].cy), 17 + 40 + 5 + 7.5, 'example row centre');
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

test('sentence sheet: 180 mm grid kept, strip rows, fewer copies fit, footer at 285 mm', () => {
  const sentence = { text: '我有一个女朋友。', pinyin: 'Wǒ yǒu yí ge nǚ péngyou.', meaning: 'I have a girlfriend.', phrases: [], underline: [] };
  const classic = layoutSentences([sentence], { box: 15, copies: 2 });
  const strip = layoutSentences([sentence], { box: 15, copies: 2, pageLayout: 'full-pinyin' });
  assert.equal(classic.footer, undefined);
  assert.equal(strip.style.strip.color, '#b0b0b0');
  near(mmFromTop(strip.footer.y), 285, 'footer');
  const ys = strip.pages[0].grid.map(l => l.y1);
  near(mmFromTop(Math.max(...ys)), 17, 'grid top');
  near(mmFromTop(Math.min(...strip.pages[0].grid.map(l => l.y2))), 17 + 4 * 20, 'grid bottom (4 rows of 20 mm)');
  const xs = strip.pages[0].grid.flatMap(l => [l.x1, l.x2]);
  near(mm(Math.min(...xs)), 15, 'left');
  near(mm(Math.max(...xs)), 195, 'right');
  assert.equal(strip.pages[0].marks.filter(m => m.kind === 'strip').length, 4);
  // Sentences per page (12 boxes, 2 copies): 15 mm 3 → 2, 12 mm 4 → 3, 10 mm 4 → 3.
  const many = Array.from({ length: 10 }, (_, i) => ({ ...sentence, text: '我有一个女朋友。' + '一'.repeat(i % 4) }));
  for (const [box, before, after] of [[15, 3, 2], [12, 4, 3], [10, 4, 3]]) {
    const count = layout => layoutSentences(many, { box, copies: 2, pageLayout: layout }).blocks.filter(b => b.page === 0).length;
    assert.equal(count('classic'), before, `${box} mm classic`);
    assert.equal(count('full-pinyin'), after, `${box} mm with strip`);
  }
  assert.ok(maxCopies('一'.repeat(12), 15, 'full-pinyin') < maxCopies('一'.repeat(12), 15, 'classic'));
  assert.equal(sentenceTooLong('一'.repeat(30), 15, 'full-pinyin'), false);
});
