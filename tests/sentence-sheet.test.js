// Tests for js/sentence-sheet.js (run: node --test tests/sentence-sheet.test.js)
// The sentence sheet: every sentence of the list in its own block, the phrase it was written
// for above it, then empty rows to copy it. The numbers (mm from the page top) are those of
// "Sentence sheet" in CLAUDE.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sentenceItems, layoutSentences, sentenceColumns, sentenceLines, textLineCount, maxCopies,
  clampCopies, copiesFor, sentenceTooLong, labelRuns, underText, askedLength, mostBoxes, fitProblem, dropUnfitExamples,
  SENTENCE_BOXES, DEFAULT_COPIES, MOST_COPIES, ONE_LINE_BOXES,
  OTHER_CHARS_GREY,
} from '../js/sentence-sheet.js';
import { MM, PAGE_HEIGHT, SIZES } from '../js/layout.js';
import { readText, EXAMPLE_MAX_BOXES } from '../js/extract.js';
import { repeatFlags } from '../js/listedit.js';

const mmFromTop = y => (PAGE_HEIGHT - y) / MM;
const round = mm => Math.round(mm * 100) / 100;
const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.01, `${what}: ${a} != ${b}`);
// An entry of the list, as extract.js makes them (only the fields the sentence sheet reads).
// Its example sentence may be given in short as example / examplePinyin / exampleMeaning.
const entry = (word, pinyin = '', meaning = '', more = {}) => {
  const { example, examplePinyin = '', exampleMeaning = '', ...rest } = more;
  const made = { word, pinyin, said: '', meaning, depth: 0, ...rest };
  if (example) made.examples = [{ text: example, pinyin: examplePinyin, meaning: exampleMeaning, unsure: false }];
  return made;
};
// One sentence of the sheet, as sentenceItems makes them.
const item = (text, more = {}) => ({ text, pinyin: '', meaning: '', phrases: [], underline: [], ...more });
// A sentence of n boxes (n - 1 characters and a full stop): only the number of boxes matters
// for the layout.
const boxes = n => '好'.repeat(n - 1) + '。';

const LONG = '我们明天上午九点在学校门口见面。';   // 16 boxes; 门口 is in boxes 12 and 13
const LONG_PINYIN = 'Wǒmen míngtiān shàngwǔ jiú diǎn zài xuéxiào ménkǒu jiànmiàn.';
const LONG_ENGLISH = 'Let us meet at the school gate at nine tomorrow morning.';

// ---------------------------------------------------------------------------------------
// Which sentences (sentenceItems)
// ---------------------------------------------------------------------------------------

test('sentenceItems: an example sentence has its word as the phrase, underlined; a sentence has its chunks, in KaiTi only', () => {
  const entries = readText([
    '女朋友 | nǚ péngyou | girlfriend',
    '= 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.',
    '> 友 | yǒu → you | friend',
    '我买一本书。 | Wó mǎi yì běn shū. | I buy a book.',
    '> 我 | wǒ → wó | I',
    '> 买 | mǎi | to buy',
    '> 一本书 | yì běn shū | a book',
  ].join('\n')).entries;
  assert.deepEqual(sentenceItems(entries), [
    {
      text: '我有一个女朋友。', pinyin: 'Wó yǒu yí ge nǚ péngyou.', meaning: 'I have a girlfriend.',
      phrases: [{ word: '女朋友', pinyin: 'nǚ péngyou', meaning: 'girlfriend' }],
      underline: [{ start: 4, end: 7 }],     // 女朋友 is in boxes 5 to 7
    },
    {
      // The chunks have no pinyin and no meaning on the sheet (many chunks would make the label
      // too small to read; the sentence's own pinyin and English are under the grid). They are
      // not underlined: together they are usually the whole sentence.
      text: '我买一本书。', pinyin: 'Wó mǎi yì běn shū.', meaning: 'I buy a book.',
      phrases: [
        { word: '我', pinyin: '', meaning: '' },
        { word: '买', pinyin: '', meaning: '' },
        { word: '一本书', pinyin: '', meaning: '' },
      ],
      underline: [],
    },
  ]);
});

test('sentenceItems: a sentence\'s phrases are only its own chunks (not the characters of a chunk); its pinyin is the pinyin as said', () => {
  const list = [
    entry('我买一本书。', 'Wǒ mǎi yī běn shū.', 'I buy a book.', { said: 'Wó mǎi yì běn shū.' }),
    entry('我', 'wǒ', 'I', { depth: 1, said: 'wó' }),
    entry('一本书', 'yì běn shū', 'a book', { depth: 1 }),
    entry('书', 'shū', 'book', { depth: 2 }),   // a character of the chunk 一本书
    entry('书', 'shū', 'book'),                  // the next word of the list
  ];
  const items = sentenceItems(list);
  assert.equal(items.length, 1);
  assert.equal(items[0].pinyin, 'Wó mǎi yì běn shū.');
  assert.deepEqual(items[0].phrases.map(p => p.word), ['我', '一本书']);
  assert.ok(items[0].phrases.every(p => p.pinyin === '' && p.meaning === ''));
  assert.deepEqual(items[0].underline, []);
});

test('sentenceItems: every different sentence once, in list order; a sentence that comes again gains its new phrases', () => {
  const list = [
    entry('朋友', 'péngyou', 'friend', { example: '他是我的朋友。' }),
    entry('猫', 'māo', 'cat', { example: '我喜欢猫。', examplePinyin: 'Wó xǐhuan māo.' }),
    entry('女朋友', 'nǚ péngyou', 'girlfriend'),
    // The same sentence again, under a part: 朋友 is not listed twice.
    entry('朋友', 'péngyou', 'friend', { depth: 1, example: '他是我的朋友。' }),
    // 友 is new: it comes with its pinyin as said (the arrow), and the English the first one lacked.
    entry('友', 'yǒu', 'friend', {
      depth: 1, said: 'you', example: '他是我的朋友。', examplePinyin: 'Tā shì wǒ de péngyou.', exampleMeaning: 'He is my friend.',
    }),
    // Another pinyin for a sentence that has one already is not taken; the missing English is.
    entry('喜欢', 'xǐhuan', 'to like', { example: '我喜欢猫。', examplePinyin: 'Wǒ xǐhuan māo.', exampleMeaning: 'I like cats.' }),
  ];
  const items = sentenceItems(list);
  assert.deepEqual(items.map(i => i.text), ['他是我的朋友。', '我喜欢猫。']);
  const [friend, cat] = items;
  assert.deepEqual(friend.phrases, [
    { word: '朋友', pinyin: 'péngyou', meaning: 'friend' },
    { word: '友', pinyin: 'yǒu → you', meaning: 'friend' },
  ]);
  assert.deepEqual(friend.underline, [{ start: 4, end: 6 }, { start: 5, end: 6 }]);
  assert.deepEqual([friend.pinyin, friend.meaning], ['Tā shì wǒ de péngyou.', 'He is my friend.']);
  assert.deepEqual(cat.phrases.map(p => p.word), ['猫', '喜欢']);
  assert.deepEqual(cat.underline, [{ start: 3, end: 4 }, { start: 1, end: 3 }]);
  assert.deepEqual([cat.pinyin, cat.meaning], ['Wó xǐhuan māo.', 'I like cats.']);
});

test('sentenceItems: a sentence of the list that is also a word\'s example sentence gets both: its chunks and that word', () => {
  const list = [
    entry('我买一本书。', 'Wó mǎi yì běn shū.', 'I buy a book.'),
    entry('我', 'wǒ', 'I', { depth: 1, said: 'wó' }),
    entry('买', 'mǎi', 'to buy', { depth: 1 }),
    entry('一本书', 'yì běn shū', 'a book', { depth: 1 }),
    entry('书', 'shū', 'book', { example: '我买一本书。', examplePinyin: 'Wó mǎi yì běn shū.', exampleMeaning: 'I buy a book.' }),
  ];
  assert.deepEqual(sentenceItems(list), [{
    text: '我买一本书。', pinyin: 'Wó mǎi yì běn shū.', meaning: 'I buy a book.',
    phrases: [
      { word: '我', pinyin: '', meaning: '' },          // the chunks: KaiTi only
      { word: '买', pinyin: '', meaning: '' },
      { word: '一本书', pinyin: '', meaning: '' },
      { word: '书', pinyin: 'shū', meaning: 'book' },    // the word: with its pinyin and meaning
    ],
    underline: [{ start: 4, end: 5 }],                   // only the word is underlined
  }]);
});

test('sentenceItems: a chunk that is also the word a sentence was written for gets that word\'s pinyin, meaning and underline', () => {
  const list = [
    entry('我买一本书。', 'Wó mǎi yì běn shū.', 'I buy a book.'),
    entry('我', 'wǒ', 'I', { depth: 1, said: 'wó' }),
    entry('买', 'mǎi', 'to buy', { depth: 1 }),
    entry('一本书', 'yì běn shū', 'a book', { depth: 1 }),
    // 买 again, as a word of the list (a grey repeat) with the same sentence as its example.
    entry('买', 'mǎi', 'to buy', { example: '我买一本书。' }),
  ];
  const [only, ...rest] = sentenceItems(list);
  assert.equal(rest.length, 0);
  assert.deepEqual(only.phrases, [
    { word: '我', pinyin: '', meaning: '' },              // chunks stay KaiTi only ...
    { word: '买', pinyin: 'mǎi', meaning: 'to buy' },     // ... except the word it was written for,
    { word: '一本书', pinyin: '', meaning: '' },          // which keeps its place in the label
  ]);
  assert.deepEqual(only.underline, [{ start: 1, end: 2 }]);   // and is underlined (once)
});

test('sentenceItems: a sentence of the list with its own example sentence; the phrase 你好！ is found in it as 你好', () => {
  const list = [
    entry('你好！', 'Ní hǎo!', 'Hello!', {
      example: '你好，我叫李文。', examplePinyin: 'Ní hǎo, wǒ jiào Lǐ Wén.', exampleMeaning: 'Hello, my name is Li Wen.',
    }),
    entry('你好', 'nǐ hǎo', 'hello', { depth: 1, said: 'ní hǎo' }),
  ];
  const items = sentenceItems(list);
  // First the sentence itself (with its chunk), then its example sentence.
  assert.deepEqual(items.map(i => i.text), ['你好！', '你好，我叫李文。']);
  assert.deepEqual(items[0].phrases, [{ word: '你好', pinyin: '', meaning: '' }]);
  assert.deepEqual(items[0].underline, []);
  // The example's phrase is the sentence 你好！; its Chinese characters are underlined.
  assert.deepEqual(items[1].phrases, [{ word: '你好！', pinyin: 'Ní hǎo!', meaning: 'Hello!' }]);
  assert.deepEqual(items[1].underline, [{ start: 0, end: 2 }]);
  assert.deepEqual([items[1].pinyin, items[1].meaning], ['Ní hǎo, wǒ jiào Lǐ Wén.', 'Hello, my name is Li Wen.']);
});

test('sentenceItems: a grey repeat still gives its own sentence (the sheet is about sentences)', () => {
  const list = [
    entry('二十', 'èrshí', 'twenty'),
    entry('十', 'shí', 'ten', { depth: 1, example: '现在十点。' }),
    entry('十', 'shí', 'ten', { example: '我有十本书。', examplePinyin: 'Wó yǒu shí běn shū.', exampleMeaning: 'I have ten books.' }),
  ];
  // The last 十 is a repeat: grey on the check screen, not printed on the grid sheet.
  assert.deepEqual(repeatFlags(list), [false, false, true]);
  assert.deepEqual(sentenceItems(list).map(i => [i.text, i.phrases.map(p => p.word).join(), i.underline]), [
    ['现在十点。', '十', [{ start: 2, end: 3 }]],
    ['我有十本书。', '十', [{ start: 2, end: 3 }]],
  ]);
});

test('sentenceItems: the underline is at the first place of the phrase; none when the sentence does not contain it', () => {
  const items = sentenceItems([
    entry('他', 'tā', 'he', { example: '我和他是朋友，他很好。' }),
    entry('狗', 'gǒu', 'dog', { example: '我喜欢猫。' }),   // the AI wrote a sentence without 狗
  ]);
  assert.deepEqual(items[0].underline, [{ start: 2, end: 3 }]);   // the first 他, not the second
  assert.deepEqual(items[1].underline, []);
  assert.deepEqual(items[1].phrases.map(p => p.word), ['狗']);    // it is still in the label
  // No sentence at all: nothing for the sheet.
  assert.deepEqual(sentenceItems([entry('女朋友', 'nǚ péngyou', 'girlfriend'), entry('国')]), []);
});

// ---------------------------------------------------------------------------------------
// The layout (layoutSentences)
// ---------------------------------------------------------------------------------------

test('the grid is 180 mm wide from x = 15 mm: 12 boxes per row (15 mm), 15 (12 mm) or 18 (10 mm)', () => {
  assert.deepEqual(SENTENCE_BOXES, [15, 12, 10]);
  assert.deepEqual(SENTENCE_BOXES.map(sentenceColumns), [12, 15, 18]);
  // A sentence longer than a row carries on: one more line for every row of boxes.
  assert.deepEqual(SENTENCE_BOXES.map(box => sentenceLines(boxes(12), box)), [1, 1, 1]);
  assert.deepEqual(SENTENCE_BOXES.map(box => sentenceLines(boxes(16), box)), [2, 2, 1]);
  assert.deepEqual(SENTENCE_BOXES.map(box => sentenceLines(boxes(30), box)), [3, 2, 2]);
  for (const box of SENTENCE_BOXES) {
    const layout = layoutSentences([item('我有一个女朋友。')], { box, copies: 2 });
    assert.equal(layout.boxSize, box);
    near(layout.style.box / MM, box, `${box} mm: box in points`);
    const verticals = layout.pages[0].grid.filter(l => l.x1 === l.x2).map(l => l.x1 / MM);
    assert.equal(verticals.length, sentenceColumns(box) + 1, `${box} mm: vertical lines`);
    near(Math.min(...verticals), 15, `${box} mm: grid left`);
    near(Math.max(...verticals), 195, `${box} mm: grid right`);
    // A dashed cross in every cell: 2 lines x columns x 4 rows (2 model rows + 2 copies).
    assert.equal(layout.pages[0].crosses.length, 2 * sentenceColumns(box) * 4);
  }
});

test('one line of text: label at 19 mm, grid at 22 mm, pinyin and English 4.5 mm under the grid; then the cut line, label and grid of the next block', () => {
  const items = [
    item('我有一个女朋友。', {
      pinyin: 'Wó yǒu yí ge nǚ péngyou.', meaning: 'I have a girlfriend.',
      phrases: [{ word: '女朋友', pinyin: 'nǚ péngyou', meaning: 'girlfriend' }], underline: [{ start: 4, end: 7 }],
    }),
    item('我喜欢猫。', { pinyin: 'Wó xǐhuan māo.', meaning: 'I like cats.', phrases: [{ word: '猫', pinyin: 'māo', meaning: 'cat' }] }),
  ];
  const { pages, blocks } = layoutSentences(items, { box: 15, copies: 2 });
  assert.equal(pages.length, 1);
  // Each block: (2 + 2 copies) x 1 line = 4 rows of 15 mm. The first grid ends at 82 mm.
  assert.deepEqual(blocks, [
    { page: 0, gridTopMm: 22, rows: 4, copies: 2, lines: 1 },
    { page: 0, gridTopMm: 98.5, rows: 4, copies: 2, lines: 1 },   // 82 + 6.5 + 7 + 3
  ]);
  const p = pages[0];
  assert.deepEqual(p.texts.map(t => [t.text, round(mmFromTop(t.y))]), [
    ['女朋友   nǚ péngyou   - girlfriend', 19],
    ['Wó yǒu yí ge nǚ péngyou.   - I have a girlfriend.', 86.5],   // 82 + 4.5
    ['猫   māo   - cat', 95.5],                                     // cut line + 7
    ['Wó xǐhuan māo.   - I like cats.', 163],                       // 158.5 + 4.5
  ]);
  for (const t of p.texts) {
    near(t.x / MM, 15, `${t.text}: x`);
    near(t.maxWidth / MM, 180, `${t.text}: shrinks to fit 180 mm`);
  }
  // The pinyin and English line: print font, 10 pt.
  assert.ok(p.texts.filter(t => !t.runs).every(t => t.font === 'print' && t.size === 10));
  // The cut line: 6.5 mm under the first grid, from x = 15 to 195 mm.
  const cuts = p.marks.filter(m => m.kind === 'cut');
  assert.equal(cuts.length, 1);
  near(mmFromTop(cuts[0].y1), 88.5, 'cut line');
  near(cuts[0].x1 / MM, 15, 'cut line start');
  near(cuts[0].x2 / MM, 195, 'cut line end');
  // The grid lines go from 22 mm down to the second grid's bottom, 98.5 + 60 = 158.5 mm.
  const levels = p.grid.filter(l => l.y1 === l.y2).map(l => mmFromTop(l.y1));
  near(Math.min(...levels), 22, 'top grid line');
  near(Math.max(...levels), 158.5, 'bottom grid line');
});

test('more than 15 boxes: the pinyin 4.5 mm and the English 9 mm under the grid, the cut line 11 mm under it (also in the middle of a page)', () => {
  const items = [
    item('我有一个女朋友。', {
      pinyin: 'Wó yǒu yí ge nǚ péngyou.', meaning: 'I have a girlfriend.', phrases: [{ word: '女朋友', pinyin: 'nǚ péngyou', meaning: 'girlfriend' }],
    }),
    item(LONG, { pinyin: LONG_PINYIN, meaning: LONG_ENGLISH, phrases: [{ word: '门口', pinyin: 'ménkǒu', meaning: 'entrance' }] }),
    item('我喜欢猫。', { pinyin: 'Wó xǐhuan māo.', meaning: 'I like cats.', phrases: [{ word: '猫', pinyin: 'māo', meaning: 'cat' }] }),
  ];
  // 10 mm boxes, 1 copy: every block is 3 rows (30 mm), the 16 boxes fit in one row of 18.
  const { pages, blocks } = layoutSentences(items, { box: 10, copies: 1 });
  assert.deepEqual(blocks.map(b => [b.page, b.gridTopMm, b.rows]), [[0, 22, 3], [0, 68.5, 3], [0, 119.5, 3]]);
  assert.deepEqual(pages[0].texts.map(t => [t.text, round(mmFromTop(t.y))]), [
    ['女朋友   nǚ péngyou   - girlfriend', 19],
    ['Wó yǒu yí ge nǚ péngyou.   - I have a girlfriend.', 56.5],   // grid bottom 52 + 4.5
    ['门口   ménkǒu   - entrance', 65.5],                           // cut line 58.5 + 7
    [LONG_PINYIN, 103],                                            // grid bottom 98.5 + 4.5
    ['- ' + LONG_ENGLISH, 107.5],                                  // and 4.5 mm lower
    ['猫   māo   - cat', 116.5],                                    // cut line 109.5 + 7
    ['Wó xǐhuan māo.   - I like cats.', 154],
  ]);
  const cuts = pages[0].marks.filter(m => m.kind === 'cut').map(m => round(mmFromTop(m.y1)));
  assert.deepEqual(cuts, [58.5, 109.5]);   // 52 + 6.5, and 98.5 + 11 under the long sentence
});

test('the lowest text baseline is 283 mm: a grid may end at 278.5 mm (one line of text) or 274 mm (two)', () => {
  // Two blocks of a 15-box sentence (2 lines of 12, 2 copies: 8 rows) fill a page of 15 mm boxes.
  const fifteen = layoutSentences([item(boxes(15), { pinyin: 'p', meaning: 'e' }), item(boxes(15), { pinyin: 'p', meaning: 'e' })], { box: 15, copies: 2 });
  assert.deepEqual(fifteen.blocks.map(b => [b.page, b.gridTopMm, b.rows]), [[0, 22, 8], [0, 158.5, 8]]);
  assert.deepEqual(fifteen.pages[0].texts.map(t => round(mmFromTop(t.y))), [146.5, 283]);   // 278.5 + 4.5
  // A 45-box sentence in 12 mm boxes: 3 lines; 6 copies would not fit, 5 do: (2 + 5) x 3 = 21
  // rows, the grid ends at 22 + 21 x 12 = 274 mm, and its English at 283 mm.
  const long = layoutSentences([item(boxes(45), { pinyin: 'p', meaning: 'e' })], { box: 12, copies: 6 });
  assert.deepEqual(long.blocks.map(b => [b.gridTopMm, b.rows, b.copies, b.lines]), [[22, 21, 5, 3]]);
  assert.deepEqual(long.pages[0].texts.map(t => [t.text, round(mmFromTop(t.y))]), [['p', 278.5], ['- e', 283]]);
  // Many layouts: nothing goes lower, and blocks never split.
  for (const box of SENTENCE_BOXES) {
    for (const n of [8, 12, 15, 16, 30, 45]) {
      for (let copies = 1; copies <= MOST_COPIES; copies++) {
        const layout = layoutSentences(Array.from({ length: 6 }, () => item(boxes(n), { pinyin: 'p', meaning: 'e' })), { box, copies });
        const lowest = textLineCount(boxes(n)) === 1 ? 278.5 : 274;
        for (const b of layout.blocks) assert.ok(b.gridTopMm + b.rows * box <= lowest + 1e-6, `${box} mm, ${n} boxes, ${copies} copies`);
        for (const page of layout.pages) {
          for (const t of page.texts) assert.ok(mmFromTop(t.y) <= 283 + 1e-6, `${box} mm, ${n} boxes: ${t.text}`);
        }
      }
    }
  }
});

test('each line of the sentence: a KaiTi row, then a print row; every character in its own box; a long sentence carries on', () => {
  // 15 mm boxes: 12 per row, so the 16 boxes take two lines.
  const { pages, blocks } = layoutSentences([item(LONG)], { box: 15, copies: 2 });
  assert.deepEqual(blocks.map(b => [b.rows, b.lines, b.copies]), [[8, 2, 2]]);   // (2 + 2) x 2 rows
  const p = pages[0];
  const rowOf = c => Math.round((mmFromTop(c.cy) - 22) / 15 - 0.5);   // 0 = the first row of the grid
  const row = r => p.chars.filter(c => rowOf(c) === r);
  assert.equal(row(0).map(c => c.ch).join(''), '我们明天上午九点在学校门');   // line 1, KaiTi
  assert.equal(row(1).map(c => c.ch).join(''), '我们明天上午九点在学校门');   // line 1, print
  assert.equal(row(2).map(c => c.ch).join(''), '口见面。');                    // line 2, KaiTi
  assert.equal(row(3).map(c => c.ch).join(''), '口见面。');                    // line 2, print
  assert.equal(p.chars.length, 2 * 16, 'the copies are empty rows');
  assert.ok(row(0).every(c => c.font === 'kai'));
  assert.deepEqual(row(2).map(c => c.font), ['kai', 'kai', 'kai', 'print']);   // 。 in the KaiTi row: print font
  assert.ok([...row(1), ...row(3)].every(c => c.font === 'print'));
  // Centred in their own boxes: 15 + 15 x i + 7.5 mm across; row centres 29.5, 44.5, 59.5 and 74.5 mm down.
  row(0).forEach((c, i) => near(c.cx / MM, 15 + 15 * i + 7.5, `line 1 x ${i}`));
  row(2).forEach((c, i) => near(c.cx / MM, 15 + 15 * i + 7.5, `line 2 x ${i}`));
  [0, 1, 2, 3].forEach(r => near(mmFromTop(row(r)[0].cy), 22 + 15 * r + 7.5, `row ${r} centre`));
  // The grid: 8 rows (9 horizontal lines) and 12 columns (13 vertical lines).
  assert.equal(p.grid.length, 9 + 13);
});

test('sentences per page, all blocks the same (CLAUDE.md "Sentence sheet")', () => {
  // How many blocks of an n-box sentence fit on the first page.
  const perPage = (n, box, copies) => layoutSentences(Array.from({ length: 8 }, () => item(boxes(n))), { box, copies })
    .blocks.filter(b => b.page === 0).length;
  // Up to 12 boxes (one row in every box size), with 1 / 2 / 3 copies.
  assert.deepEqual([1, 2, 3].map(copies => perPage(12, 15, copies)), [4, 3, 2]);
  assert.deepEqual([1, 2, 3].map(copies => perPage(12, 12, copies)), [5, 4, 3]);
  assert.deepEqual([1, 2, 3].map(copies => perPage(12, 10, copies)), [5, 4, 4]);
  // With 2 copies, longer sentences, in 15 / 12 / 10 mm boxes.
  const all = n => SENTENCE_BOXES.map(box => perPage(n, box, 2));
  assert.deepEqual(all(13), [2, 4, 4]);
  assert.deepEqual(all(15), [2, 4, 4]);
  assert.deepEqual(all(16), [1, 2, 4]);
  assert.deepEqual(all(18), [1, 2, 4]);
  assert.deepEqual(all(19), [1, 2, 2]);
  assert.deepEqual(all(24), [1, 2, 2]);
  assert.deepEqual(all(30), [1, 2, 2]);
  // The 15 sentences of Bài 2 (9 to 12 boxes) with 2 copies: 5 pages of 15 mm boxes.
  const lesson = Array.from({ length: 15 }, (_, i) => item(boxes(9 + (i % 4))));
  assert.equal(layoutSentences(lesson, { box: 15, copies: 2 }).pages.length, 5);
});

test('copies: the setting is a whole number from 1 to 6, and a sentence gets fewer when they do not fit on one page', () => {
  assert.deepEqual([DEFAULT_COPIES, MOST_COPIES], [2, 6]);
  assert.deepEqual([0, 1, 2.7, '3', 6, 9, -2].map(clampCopies), [1, 1, 2, 3, 6, 6, 1]);
  assert.equal(clampCopies(undefined), DEFAULT_COPIES);   // no setting yet: the default
  assert.equal(clampCopies('abc'), DEFAULT_COPIES);
  // A sentence of one row has room for 15 copies in 15 mm boxes: the setting decides.
  assert.equal(maxCopies(boxes(8), 15), 15);
  assert.equal(copiesFor(boxes(8), 15, 9), 6);
  assert.equal(copiesFor(boxes(8), 15, 3), 3);
  // 30 boxes in 15 mm boxes: 3 lines of 12; (2 + 3) x 3 = 15 of the 16 rows that fit.
  assert.equal(maxCopies(boxes(30), 15), 3);
  assert.equal(copiesFor(boxes(30), 15, 6), 3);
  assert.equal(copiesFor(boxes(30), 15, 1), 1);
  const { blocks } = layoutSentences([item(boxes(30))], { box: 15, copies: 6 });
  assert.deepEqual(blocks.map(b => [b.copies, b.lines, b.rows]), [[3, 3, 15]]);
  // Without options: 15 mm boxes and 2 copies.
  const plain = layoutSentences([item(boxes(8))]);
  assert.deepEqual([plain.boxSize, plain.blocks[0].copies, plain.blocks[0].rows], [15, DEFAULT_COPIES, 4]);
});

test('sentenceTooLong: when not even one copy fits on a page (more than 60 boxes in 15 mm boxes)', () => {
  // 15 mm boxes: 16 rows fit; 60 boxes are 5 lines x (2 + 1) = 15 rows, 61 are 6 x 3 = 18.
  assert.equal(sentenceTooLong(boxes(60), 15), false);
  assert.equal(maxCopies(boxes(60), 15), 1);
  assert.equal(sentenceTooLong(boxes(61), 15), true);
  // 12 mm boxes: 21 rows fit (7 lines of 15); 10 mm boxes: 25 rows (8 lines of 18).
  assert.deepEqual([sentenceTooLong(boxes(105), 12), sentenceTooLong(boxes(106), 12)], [false, true]);
  assert.deepEqual([sentenceTooLong(boxes(144), 10), sentenceTooLong(boxes(145), 10)], [false, true]);
  // Every example sentence the list takes in (at most 30 boxes) fits in every box size.
  for (const box of SENTENCE_BOXES) assert.equal(sentenceTooLong(boxes(EXAMPLE_MAX_BOXES), box), false, `${box} mm`);
});

test('layoutSentences refuses an unknown box size, an empty sentence and a sentence too long for one page', () => {
  assert.throws(() => layoutSentences([item('我喜欢猫。')], { box: 14 }), /Unknown box size/);
  assert.throws(() => layoutSentences([item('')], { box: 15 }), /empty/);
  assert.throws(() => layoutSentences([item(boxes(61))], { box: 15 }), /too long for one page/);
  assert.doesNotThrow(() => layoutSentences([item(boxes(60))], { box: 15 }));
  assert.equal(layoutSentences([], { box: 15 }).pages.length, 0);   // no sentences: no pages
});

// The characters of the KaiTi row(s) of a block, in box order, as "char:grey" or "char:black".
function rowColours(page, text, row = 0) {
  return page.chars.filter((c, i) => i % 2 === row).slice(0, [...text].length)
    .map(c => `${c.ch}:${c.color === OTHER_CHARS_GREY ? 'grey' : c.color ? c.color : 'black'}`);
}
const kaiRowColours = (page, text) => rowColours(page, text, 0);
const printRowColours = (page, text) => rowColours(page, text, 1);

test('the phrase stays black in the KaiTi row and the print row; the other characters and the punctuation are 70% grey', () => {
  assert.equal(OTHER_CHARS_GREY, '#4d4d4d');   // 70% black ink
  for (const box of SENTENCE_BOXES) {
    const layout = layoutSentences([item('我有一个女朋友。', { underline: [{ start: 4, end: 7 }] })], { box });
    const page = layout.pages[0];
    assert.deepEqual(kaiRowColours(page, '我有一个女朋友。'),
      ['我:grey', '有:grey', '一:grey', '个:grey', '女:black', '朋:black', '友:black', '。:grey'], `${box} mm`);
    // The print row: the same.
    assert.deepEqual(printRowColours(page, '我有一个女朋友。'),
      ['我:grey', '有:grey', '一:grey', '个:grey', '女:black', '朋:black', '友:black', '。:grey'], `${box} mm: print row`);
    // No underline any more.
    assert.equal(page.marks.filter(m => m.kind === 'phrase').length, 0, `${box} mm: no underline`);
    assert.equal(layout.style.phrase, undefined);
  }
  // A sentence without its phrase in it (or a sentence of the list, with chunks) stays black.
  const plain = layoutSentences([item('我有一个女朋友。', { underline: [] })], { box: 15 }).pages[0];
  assert.ok(plain.chars.every(c => !c.color));
});

test('a phrase that carries on to the next line stays black in both lines, in the KaiTi and print rows', () => {
  // 门口 is in boxes 12 and 13: the last box of line 1 and the first of line 2 (15 mm boxes).
  const items = sentenceItems(readText([
    '门口 | ménkǒu | entrance',
    `= ${LONG} | ${LONG_PINYIN} | ${LONG_ENGLISH}`,
  ].join('\n')).entries);
  assert.deepEqual(items.map(i => i.underline), [[{ start: 11, end: 13 }]]);
  const page = layoutSentences(items, { box: 15, copies: 1 }).pages[0];
  for (const colours of [kaiRowColours(page, LONG), printRowColours(page, LONG)]) {
    const black = colours.map((c, i) => [i, c]).filter(([, c]) => c.endsWith(':black')).map(([i]) => i);
    assert.deepEqual(black, [11, 12]);
  }
});

test('the label: each phrase in KaiTi (18 pt), then its pinyin and meaning in the print font (12 pt); phrases joined by " · "', () => {
  assert.deepEqual(labelRuns([{ word: '女朋友', pinyin: 'nǚ péngyou', meaning: 'girlfriend' }]), [
    { text: '女朋友', font: 'kai', size: 18 },
    { text: '   nǚ péngyou   - girlfriend', font: 'print', size: 12 },
  ]);
  // Unknown parts are left out.
  assert.deepEqual(labelRuns([{ word: '国', pinyin: 'guó', meaning: '' }]).map(r => r.text), ['国', '   guó']);
  assert.deepEqual(labelRuns([{ word: '国', pinyin: '', meaning: 'country' }]).map(r => r.text), ['国', '   - country']);
  assert.deepEqual(labelRuns([{ word: '国', pinyin: '', meaning: '' }]), [{ text: '国', font: 'kai', size: 18 }]);
  assert.deepEqual(labelRuns([]), []);
  // The chunks of a sentence: KaiTi only, joined by "   ·   " in the print font.
  const chunks = labelRuns(['我', '买', '一本书'].map(word => ({ word, pinyin: '', meaning: '' })));
  assert.deepEqual(chunks, [
    { text: '我', font: 'kai', size: 18 },
    { text: '   ·   ', font: 'print', size: 12 },
    { text: '买', font: 'kai', size: 18 },
    { text: '   ·   ', font: 'print', size: 12 },
    { text: '一本书', font: 'kai', size: 18 },
  ]);
  // The pinyin with its arrow; a second phrase after it.
  assert.deepEqual(labelRuns([{ word: '友', pinyin: 'yǒu → you', meaning: 'friend' }, { word: '朋友', pinyin: '', meaning: '' }]).map(r => r.text),
    ['友', '   yǒu → you   - friend', '   ·   ', '朋友']);
  // On the sheet: one text with all the runs, 3 mm above the grid; no label without phrases.
  const items = [
    item('我买一本书。', { phrases: ['我', '买', '一本书'].map(word => ({ word, pinyin: '', meaning: '' })) }),
    item('我喜欢猫。'),
  ];
  const { pages, blocks } = layoutSentences(items, { box: 15 });
  assert.equal(pages[0].texts.length, 1);
  const label = pages[0].texts[0];
  assert.equal(label.text, '我   ·   买   ·   一本书');
  assert.deepEqual(label.runs, chunks);
  near(mmFromTop(label.y), blocks[0].gridTopMm - 3, 'label baseline');
  near(label.x / MM, 15, 'label x');
  near(label.maxWidth / MM, 180, 'label shrinks to fit 180 mm');
});

test('the text under the grid: one line up to 15 boxes, pinyin and English on two lines for more; unknown parts left out', () => {
  assert.equal(ONE_LINE_BOXES, 15);
  assert.deepEqual([textLineCount(boxes(15)), textLineCount(boxes(16))], [1, 2]);
  const cat = { pinyin: 'Wó xǐhuan māo.', meaning: 'I like cats.' };
  assert.deepEqual(underText(item('我喜欢猫。', cat)), ['Wó xǐhuan māo.   - I like cats.']);
  assert.deepEqual(underText(item('我喜欢猫。', { pinyin: cat.pinyin })), ['Wó xǐhuan māo.']);
  assert.deepEqual(underText(item('我喜欢猫。', { meaning: cat.meaning })), ['- I like cats.']);
  assert.deepEqual(underText(item('我喜欢猫。')), []);
  assert.deepEqual(underText(item(LONG, { pinyin: LONG_PINYIN, meaning: LONG_ENGLISH })), [LONG_PINYIN, '- ' + LONG_ENGLISH]);
  assert.deepEqual(underText(item(LONG, { pinyin: LONG_PINYIN })), [LONG_PINYIN]);
  assert.deepEqual(underText(item(LONG)), []);
  // Without pinyin the English goes on the first line, 4.5 mm under the grid (22 + 8 x 15 = 142 mm).
  assert.deepEqual(underText(item(LONG, { meaning: LONG_ENGLISH })), ['- ' + LONG_ENGLISH]);
  const { pages } = layoutSentences([item(LONG, { meaning: LONG_ENGLISH })], { box: 15, copies: 2 });
  assert.deepEqual(pages[0].texts.map(t => [t.text, round(mmFromTop(t.y))]), [['- ' + LONG_ENGLISH, 146.5]]);
});

test('the result has the same shape as layout.js, with the lines and crosses of the large-box sheet', () => {
  const layout = layoutSentences([item('我喜欢猫。')], { box: 12, copies: 1 });
  assert.deepEqual(Object.keys(layout).sort(), ['blocks', 'boxSize', 'pages', 'style']);
  assert.deepEqual(Object.keys(layout.style).sort(), ['box', 'cross', 'cut', 'grid']);
  assert.deepEqual(Object.keys(layout.pages[0]).sort(), ['chars', 'crosses', 'grid', 'marks', 'texts']);
  assert.deepEqual(layout.blocks, [{ page: 0, gridTopMm: 22, rows: 3, copies: 1, lines: 1 }]);
  assert.deepEqual([layout.style.grid, layout.style.cross, layout.style.cut], [SIZES.large.grid, SIZES.large.cross, SIZES.large.cut]);
});

// ---------------------------------------------------------------------------------------
// Several sentences per word, and sentence length for each box size
// ---------------------------------------------------------------------------------------

test('sentenceItems: a word with three example sentences gives three blocks, each with the word above it', () => {
  const list = [{
    word: '熊猫', pinyin: 'xióngmāo', said: '', meaning: 'panda', depth: 0,
    examples: [
      { text: '熊猫在吃竹子。', pinyin: 'Xióngmāo zài chī zhúzi.', meaning: 'The panda is eating bamboo.' },
      { text: '你见过熊猫吗？', pinyin: 'Nǐ jiànguo xióngmāo ma?', meaning: 'Have you ever seen a panda?' },
      { text: '我们去看熊猫吧！', pinyin: '', meaning: '' },
    ],
  }];
  const items = sentenceItems(list);
  assert.deepEqual(items.map(i => i.text), ['熊猫在吃竹子。', '你见过熊猫吗？', '我们去看熊猫吧！']);
  for (const i of items) assert.deepEqual(i.phrases, [{ word: '熊猫', pinyin: 'xióngmāo', meaning: 'panda' }]);
  assert.deepEqual(items.map(i => i.underline), [[{ start: 0, end: 2 }], [{ start: 3, end: 5 }], [{ start: 4, end: 6 }]]);
});

test('what the prompt asks for, and what fits: one line, or two lines with the second at least 40% full', () => {
  assert.deepEqual([15, 12, 10].map(box => [askedLength(box, 1), askedLength(box, 2)]), [
    [{ min: 6, max: 11 }, { min: 18, max: 23 }],
    [{ min: 7, max: 14 }, { min: 22, max: 29 }],
    [{ min: 8, max: 17 }, { min: 26, max: 29 }],
  ]);
  assert.deepEqual([15, 12, 10].map(box => [mostBoxes(box, 1), mostBoxes(box, 2)]), [[12, 24], [15, 30], [18, 30]]);
  // All the lengths from 1 to 32 boxes that fit, for each box size and number of lines.
  const fitting = (box, lines) => {
    const ok = [];
    for (let n = 1; n <= 32; n++) if (fitProblem(boxes(n), box, lines) === '') ok.push(n);
    return `${ok[0]}-${ok[ok.length - 1]} (${ok.length})`;
  };
  assert.equal(fitting(15, 1), '1-12 (12)');
  assert.equal(fitting(12, 1), '1-15 (15)');
  assert.equal(fitting(10, 1), '1-18 (18)');
  // Two lines: one line always fits; two lines need 5 / 6 / 7 boxes on the second line.
  assert.equal(fitting(15, 2), '1-24 (20)');   // 1-12 and 17-24
  assert.equal(fitting(12, 2), '1-30 (25)');   // 1-15 and 21-30
  assert.equal(fitting(10, 2), '1-30 (24)');   // 1-18 and 25-30 (never more than 30)
  // Everything the prompt asks for fits.
  for (const box of SENTENCE_BOXES) {
    for (const lines of [1, 2]) {
      const { min, max } = askedLength(box, lines);
      for (let n = min; n <= max; n++) assert.equal(fitProblem(boxes(n), box, lines), '', `${box} mm, ${lines} line(s): ${n}`);
    }
  }
  // The reasons, in words.
  assert.equal(fitProblem(boxes(20), 10, 1), '20 boxes need 2 lines of 18');
  assert.equal(fitProblem(boxes(20), 10, 2), '20 boxes: only 2 on the second line');
  assert.equal(fitProblem(boxes(25), 15, 2), '25 boxes need 3 lines of 12');
  assert.equal(fitProblem(boxes(31), 12, 2), '31 boxes, more than 30');
});

test('dropUnfitExamples: a reply\'s sentences that do not fit are taken out, each on its own', () => {
  const s = n => ({ text: boxes(n), pinyin: '', meaning: '', unsure: false });
  const list = [
    entry('房间', '', '', { examples: [s(20), s(16)] }),   // 20 boxes: 2 on a second line of 18
    entry('电视', '', '', { examples: [s(10)] }),
    entry('房间', '', '', { depth: 1, examples: [s(20)] }),
  ];
  const { entries, dropped, count } = dropUnfitExamples(list, 10, 1);
  assert.deepEqual([dropped, count], [['房间'], 2]);
  assert.deepEqual(entries.map(e => e.examples.map(x => x.text.length)), [[16], [10], []]);
  assert.equal(entries[1], list[1]);               // nothing taken out: the same entry
  assert.equal(list[0].examples.length, 2);        // the list itself is unchanged
  // With two lines of 18, the 20-box sentence still wastes a row: only 25 to 30 boxes fill it.
  assert.equal(dropUnfitExamples(list, 10, 2).count, 2);
  // 12 mm: 20 = 15 + 5 and 16 = 15 + 1, and the second line needs 6. 15 mm: 20 = 12 + 8 fits
  // two lines of 12, but 16 = 12 + 4 does not (the second line needs 5).
  assert.equal(dropUnfitExamples(list, 12, 2).count, 3);
  assert.equal(dropUnfitExamples(list, 15, 2).count, 1);
});
