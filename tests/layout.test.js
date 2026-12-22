// Tests for js/layout.js (run: node --test tests/layout.test.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  layoutSheet, emptyRows, labelText, exampleText, exampleUnderline, exampleRows, tooLongForPage, MM, PAGE_HEIGHT, HEADER_TEXT,
} from '../js/layout.js';

const item = (word, rows, pinyin = '', meaning = '') => ({ word, pinyin, meaning, rows });
const mmFromTop = y => (PAGE_HEIGHT - y) / MM;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a} != ${b}`);

test('rows per block: 2 + N for N = 0, 1, 3, 6 and Page, both box sizes', () => {
  for (const [size, page] of [['small', 26], ['large', 17]]) {
    const layout = layoutSheet([0, 1, 3, 6, 'Page'].map(n => item('哪', n)), size);
    assert.deepEqual(layout.blocks.map(b => b.rows), [2, 3, 5, 8, page], size);
  }
});

test('Page stays a whole page and big numbers are lowered to the maximum', () => {
  assert.equal(emptyRows('Page', 'small'), 24);
  assert.equal(emptyRows('Page', 'large'), 15);
  assert.equal(emptyRows(20, 'large'), 15);
  assert.equal(emptyRows(20, 'small'), 20);
  assert.equal(emptyRows(-3, 'small'), 0);
});

test('small boxes: blocks never split, Page starts a new page and fills it', () => {
  const items = [item('女朋友', 6), item('哪', 6), item('国', 6), item('她', 'Page'), item('还', 3)];
  const { blocks, pages } = layoutSheet(items, 'small');
  for (const b of blocks) assert.ok(b.row + b.rows <= 26, 'block fits on its page');
  // 8 + 8 + 8 = 24 rows on page 1; the Page block (26 rows) needs page 2; 还 goes to page 3.
  assert.deepEqual(blocks.map(b => [b.page, b.row]), [[0, 0], [0, 8], [0, 16], [1, 0], [2, 0]]);
  assert.equal(pages.length, 3);
  // Every page has the full 18 x 26 grid: 27 horizontal + 19 vertical lines.
  for (const p of pages) assert.equal(p.grid.length, 27 + 19);
});

test('small boxes: geometry from reference/make_grid.py', () => {
  const { pages } = layoutSheet([item('女朋友', 3)], 'small');
  const p = pages[0];
  const top = p.grid[0];
  near(top.x1 / MM, 15, 'left margin');
  near(top.x2 / MM, 195, 'grid right');
  near(mmFromTop(top.y1), 20, 'grid top');
  // KaiTi row first, print row directly below, characters centred in cells 1..3.
  const kai = p.chars.filter(c => c.font === 'kai');
  const print = p.chars.filter(c => c.font === 'print');
  assert.deepEqual(kai.map(c => c.ch).join(''), '女朋友');
  kai.forEach((c, i) => near(c.cx / MM, 15 + 10 * i + 5, `kai x ${i}`));
  near(mmFromTop(kai[0].cy), 25, 'kai row centre');
  near(mmFromTop(print[0].cy), 35, 'print row centre');
  // The block line runs along the top edge of the block.
  assert.equal(p.marks.length, 1);
  near(mmFromTop(p.marks[0].y1), 20, 'block line');
  // Header: the left text, 13 mm from the top (the page number is in draw.js's footer).
  assert.equal(p.texts[0].text, HEADER_TEXT);
  assert.ok(!p.texts.some(t => /^\d+\/\d+$/.test(t.text)), 'no page number in the header');
  near(mmFromTop(p.texts[0].y), 13, 'header');
});

test('small boxes: three words make three pages', () => {
  const { pages } = layoutSheet([item('哪', 'Page'), item('国', 'Page'), item('她', 'Page')], 'small');
  assert.equal(pages.length, 3);
});

test('large boxes: measurements match samples/Chinese character practice.pdf', () => {
  // Page 2 of the sample: 哪 (2 + 6 rows) and 国 (2 + 6 rows) share a page.
  const { pages, blocks } = layoutSheet([item('哪', 6, 'nǎ', 'which'), item('国', 6, 'guó', 'country, nation')], 'large');
  assert.equal(pages.length, 1);
  assert.deepEqual(blocks.map(b => b.gridTopMm), [22, 158.5]);
  const p = pages[0];
  const labels = p.texts.map(t => [t.text, Math.round(mmFromTop(t.y) * 100) / 100]);
  assert.deepEqual(labels, [['哪   nǎ   - which', 19], ['国   guó   - country, nation', 155.5]]);
  assert.equal(p.marks.length, 1);
  assert.equal(p.marks[0].kind, 'cut');
  near(mmFromTop(p.marks[0].y1), 148.5, 'cut line');
  near(p.marks[0].x1 / MM, 15, 'cut line start');
  near(p.marks[0].x2 / MM, 195, 'cut line end');
  // Lowest grid bottom: 158.5 + 8 x 15 = 278.5 mm.
  const bottoms = p.grid.filter(l => l.y1 === l.y2).map(l => mmFromTop(l.y1));
  near(Math.max(...bottoms), 278.5, 'lowest grid line');
  // Cells: 15 mm, 12 columns from x = 15 to 195 mm.
  const verticals = [...new Set(p.grid.filter(l => l.x1 === l.x2).map(l => Math.round(l.x1 / MM * 10) / 10))];
  assert.deepEqual(verticals, [15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180, 195]);
  // Dashed cross in every cell: 2 lines x 12 columns x 16 rows.
  assert.equal(p.crosses.length, 2 * 12 * 16);
});

test('large boxes: a Page block fills a page (17 rows) and the next word starts a new page', () => {
  const { pages, blocks } = layoutSheet([item('女朋友', 'Page'), item('哪', 6), item('国', 6), item('她', 6)], 'large');
  assert.deepEqual(blocks.map(b => [b.page, b.gridTopMm, b.rows]),
    [[0, 22, 17], [1, 22, 8], [1, 158.5, 8], [2, 22, 8]]);
  assert.equal(pages.length, 3);
  near(22 + 17 * 15, 277, 'Page block bottom');
});

test('large boxes: labels leave out unknown parts', () => {
  assert.equal(labelText(item('国', 1, 'guó', 'country')), '国   guó   - country');
  assert.equal(labelText(item('国', 1, 'guó', '')), '国   guó');
  assert.equal(labelText(item('国', 1, '', 'country')), '国   - country');
  assert.equal(labelText(item('国', 1)), '国');
});

test('a long sentence carries on to the next line: KaiTi row, print row, KaiTi row, print row', () => {
  const sentence = '你好！我叫李小雨。我是中国人。我买一本书。';   // 21 boxes, punctuation included
  for (const [size, columns, box] of [['small', 18, 10], ['large', 12, 15]]) {
    const layout = layoutSheet([item(sentence, 3, 'Nǐ hǎo!', 'Hello!')], size);
    assert.deepEqual(layout.blocks.map(b => b.rows), [2 * 2 + 3], size);
    // The KaiTi row is every other one of the characters (KaiTi, print, KaiTi, print, ...).
    const kai = layout.pages[0].chars.filter((_, i) => i % 2 === 0);
    const print = layout.pages[0].chars.filter((_, i) => i % 2 === 1);
    assert.equal(kai.length, 21);
    // Punctuation in the KaiTi row comes from the print font (mainland position).
    assert.deepEqual([kai[1].font, kai[2].font], ['kai', 'print']);
    // The first character after a full line starts the next KaiTi row, two rows lower.
    near(kai[columns].cx, kai[0].cx, `${size} x`);
    near(kai[0].cy - kai[columns].cy, 2 * box * MM, `${size} y`);
    near(kai[0].cy - print[0].cy, box * MM, `${size} print row`);
    // Punctuation gets its own box.
    assert.equal(kai[2].ch, '！');
  }
  // A sentence label leaves out the sentence (it is in the boxes).
  assert.equal(labelText(item(sentence, 1, 'Nǐ hǎo!', 'Hello!')), 'Nǐ hǎo!   - Hello!');
  // "Page" fills the rest of the page; a sentence too long for one page is refused.
  assert.deepEqual(layoutSheet([item(sentence, 'Page')], 'small').blocks.map(b => b.rows), [26]);
  assert.equal(emptyRows('Page', 'large', 2), 13);
  assert.throws(() => layoutSheet([item('一'.repeat(97), 0)], 'large'), /too long for one page/);
  assert.doesNotThrow(() => layoutSheet([item('一'.repeat(96), 0)], 'large'));
  assert.throws(() => layoutSheet([item('一'.repeat(235), 0)], 'small'), /too long for one page/);
});

test('an empty list makes no pages', () => {
  assert.equal(layoutSheet([], 'small').pages.length, 0);
  assert.equal(layoutSheet([], 'large').pages.length, 0);
});

test('large boxes: the example sentence gets its own KaiTi row under the model rows, and the small line under the grid', () => {
  const items = [
    { ...item('女朋友', 6, 'nǚ péngyou', 'girlfriend'), example: '我有一个女朋友。', examplePinyin: 'Wó yǒu yí ge nǚ péngyou.', exampleMeaning: 'I have a girlfriend.' },
    { ...item('国', 5, 'guó', 'country'), example: '我是中国人。' },
  ];
  const layout = layoutSheet(items, 'large');
  // One more row per block: 2 model rows + the sentence row + the empty rows (9, then 8 rows:
  // 17 rows do not fit on one page, so 国 starts page 2).
  assert.deepEqual(layout.blocks.map(b => [b.page, b.gridTopMm, b.rows]), [[0, 22, 9], [1, 22, 8]]);
  const p = layout.pages[0];
  const rowOf = c => Math.round((mmFromTop(c.cy) - 22) / 15 - 0.5);
  const sentence = p.chars.filter(c => rowOf(c) === 2);
  assert.equal(sentence.map(c => c.ch).join(''), '我有一个女朋友。');
  assert.deepEqual(sentence.map(c => c.font), [...'kkkkkkkp'].map(f => (f === 'k' ? 'kai' : 'print')));
  sentence.forEach((c, i) => near(c.cx / MM, 15 + 15 * i + 7.5, `sentence x ${i}`));
  assert.equal(p.chars.filter(c => rowOf(c) < 2).length, 6, 'the model rows are unchanged');
  // The small line sits 4.5 mm under the taller grid (22 + 9 x 15 = 157 mm).
  const lines = p.texts.filter(t => t.size === 10);
  assert.equal(lines.length, 1);
  assert.equal(lines[0].text, '我有一个女朋友。   Wó yǒu yí ge nǚ péngyou.   - I have a girlfriend.');
  near(mmFromTop(lines[0].y), 157 + 4.5, 'small line baseline');
  near(lines[0].x / MM, 15, 'small line x');
  near(lines[0].maxWidth / MM, 180, 'small line width');
  assert.deepEqual(lines[0].underline, { start: 4, end: 7 });
  // "Page" still fills one page: 2 + 1 + 14 = 17 rows; the small line is at the bottom.
  assert.equal(emptyRows('Page', 'large', 1, 1), 14);
  const page = layoutSheet([{ ...items[0], rows: 'Page' }], 'large');
  assert.deepEqual(page.blocks.map(b => b.rows), [17]);
  near(mmFromTop(page.pages[0].texts.find(t => t.size === 10).y), 277 + 4.5, 'bottom of the page');
  // The sentence row counts for "too long for one page" (8 lines of 12 + 1 = 17 rows fit).
  assert.equal(tooLongForPage('一'.repeat(96), 'large', 1), false);
  assert.equal(tooLongForPage('一'.repeat(96), 'large', 2), true);
  // Small boxes: no sentence row and no line.
  const plain = items.map(i => ({ ...i, example: '' }));
  const shape = l => l.pages.map(pg => [pg.chars.length, pg.texts.length]);
  assert.deepEqual(layoutSheet(items, 'small').blocks, layoutSheet(plain, 'small').blocks);
  assert.deepEqual(shape(layoutSheet(items, 'small')), shape(layoutSheet(plain, 'small')));
});

test('large boxes: words per page with a sentence row (rows 1 → 3, 3 → 2, 5 → 2, 6 → 1, Page → 1)', () => {
  const perPage = (rows, example) => layoutSheet(Array.from({ length: 6 }, () => ({ ...item('哪', rows), example })), 'large')
    .blocks.filter(b => b.page === 0).length;
  assert.deepEqual([1, 3, 5, 6, 'Page'].map(rows => perPage(rows, '你去哪儿？')), [3, 2, 2, 1, 1]);
  assert.deepEqual([1, 3, 5, 6, 'Page'].map(rows => perPage(rows, '')), [4, 2, 2, 2, 1]);   // without: unchanged
});

test('large boxes: an example sentence of more than 12 boxes is not printed under its word (only on the sentence sheet)', () => {
  const twelve = '我们下午三点在学校见面。';                                     // 12 boxes: printed
  const thirteen = '我们下午三点在学校见面吧。';                                 // 13 boxes: not printed
  const thirty = '我们明天下午三点在学校门口见面，然后一起去图书馆看书，好吗？';   // 30 boxes: not printed
  assert.deepEqual([twelve, thirteen, thirty].map(s => [...s].length), [12, 13, 30]);
  const word = (example, rows = 3) => ({
    ...item('见面', rows, 'jiànmiàn', 'to meet'), example, examplePinyin: 'Wǒmen …', exampleMeaning: 'We meet …',
  });
  assert.deepEqual([twelve, thirteen, thirty].map(s => exampleRows(word(s), 'large')), [1, 0, 0]);
  assert.deepEqual([twelve, thirteen, thirty].map(s => exampleRows(word(s), 'small')), [0, 0, 0]);
  const without = layoutSheet([word('')], 'large');
  for (const long of [thirteen, thirty]) {
    // Exactly the sheet of the word without a sentence: no sentence row, no small line.
    const layout = layoutSheet([word(long)], 'large');
    assert.deepEqual(layout, without, `${[...long].length} boxes`);
    assert.deepEqual(layout.blocks.map(b => b.rows), [2 + 3]);
    assert.deepEqual(layout.pages[0].texts.map(t => t.text), ['见面   jiànmiàn   - to meet']);   // only the label
    assert.equal(layout.pages[0].chars.length, 2 * 2, 'only the model rows have characters');
    // "Page" is still 15 empty rows: 2 + 15 = 17 rows, a whole page.
    assert.equal(emptyRows('Page', 'large', 1, exampleRows(word(long), 'large')), 15);
    assert.deepEqual(layoutSheet([word(long, 'Page')], 'large').blocks.map(b => b.rows), [17]);
  }
  // The 12-box sentence still gets its own row and its small line under the grid.
  const short = layoutSheet([word(twelve)], 'large');
  assert.deepEqual(short.blocks.map(b => b.rows), [2 + 1 + 3]);
  assert.equal(short.pages[0].chars.length, 2 * 2 + 12);
  assert.deepEqual(short.pages[0].texts.filter(t => t.size === 10).map(t => t.text), [`${twelve}   Wǒmen …   - We meet …`]);
  assert.equal(emptyRows('Page', 'large', 1, exampleRows(word(twelve), 'large')), 14);
  assert.deepEqual(layoutSheet([word(twelve, 'Page')], 'large').blocks.map(b => b.rows), [17]);
});

test('example line: unknown parts are left out; no underline when the word is not in the sentence', () => {
  assert.equal(exampleText({ example: '我喜欢猫。' }), '我喜欢猫。');
  assert.equal(exampleText({ example: '我喜欢猫。', exampleMeaning: 'I like cats.' }), '我喜欢猫。   - I like cats.');
  assert.equal(exampleUnderline({ word: '狗', example: '我喜欢猫。' }), null);
  assert.deepEqual(exampleUnderline({ word: '你好！', example: '你好，我是李小雨。' }), { start: 0, end: 2 });
});
