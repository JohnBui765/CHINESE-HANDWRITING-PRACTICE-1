// Tests for js/draw.js (run: node --test tests/draw.test.js)
// They build real PDFs into tests/output/ and check them with tools/check_pdf.py (PyMuPDF).
// The PyMuPDF checks are skipped when Python with PyMuPDF is not available; set the
// environment variable HANZI_PYTHON to choose the Python program.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { layoutSheet, MM, PAGE_HEIGHT } from '../js/layout.js';
import { drawSheet } from '../js/draw.js';
import { layoutPractice } from '../js/practice.js';
import { layoutSentences, sentenceItems, SENTENCE_BOXES } from '../js/sentence-sheet.js';
import { readText } from '../js/extract.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'output');
fs.mkdirSync(OUT, { recursive: true });
const fonts = {
  kai: fs.readFileSync(path.join(ROOT, 'fonts', 'ukai-cn.ttf')),
  print: fs.readFileSync(path.join(ROOT, 'fonts', 'noto-sans-sc.ttf')),
};

const PYTHON = process.env.HANZI_PYTHON || 'python3';
function pythonWorks() {
  try {
    execFileSync(PYTHON, ['-c', 'import pymupdf'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}
const HAVE_PYMUPDF = pythonWorks();
const check = (...args) => JSON.parse(execFileSync(PYTHON, [path.join(ROOT, 'tools', 'check_pdf.py'), ...args], { encoding: 'utf-8' }));

const WORDS = [
  { word: '女朋友', pinyin: 'nǚ péngyou', meaning: 'girlfriend', rows: 'Page' },
  { word: '哪', pinyin: 'nǎ', meaning: 'which', rows: 6 },
  { word: '国', pinyin: 'guó', meaning: 'country, nation', rows: 6 },
  { word: '工作', pinyin: '', meaning: '', rows: 3 },
];

async function build(boxSize, name, options, withoutTexts = false) {
  const layout = layoutSheet(WORDS, boxSize);
  if (withoutTexts) for (const page of layout.pages) page.texts = [];
  const bytes = await drawSheet(layout, fonts, 'Test list', withoutTexts ? { ...options, footer: false } : options);
  const file = path.join(OUT, name);
  fs.writeFileSync(file, bytes);
  return { file, bytes };
}

test('builds a PDF for both box sizes', async () => {
  for (const size of ['small', 'large']) {
    const { bytes } = await build(size, `draw-${size}.pdf`);
    assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), '%PDF-');
    assert.ok(bytes.length < 200_000, `${size}: the PDF stays small (${bytes.length} bytes)`);
  }
});

test('both fonts are embedded as subsets, the title is set, the text can be read', { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, async () => {
  for (const size of ['small', 'large']) {
    const { file } = await build(size, `draw-${size}.pdf`);
    const info = check(file, '--json');
    const names = info.fonts.map(f => f.name.split('+').pop());
    assert.ok(names.some(n => n.startsWith('UKaiCN')), `${size}: UKai embedded (${names})`);
    assert.ok(names.some(n => n.startsWith('NotoSansSC')), `${size}: Noto Sans SC embedded (${names})`);
    for (const f of info.fonts) {
      assert.ok(f.embedded, `${f.name} embedded`);
      assert.ok(f.bytes < 100_000, `${f.name} is a subset (${f.bytes} bytes)`);
    }
    assert.equal(info.title, 'Test list');
    const text = info.text.join('\n');
    for (const w of WORDS) assert.ok(text.includes(w.word[0]), `${size}: text contains ${w.word}`);
    if (size === 'large') assert.ok(text.includes('nǚ péngyou'), 'pinyin label is readable text');
    assert.ok(/Page 1 of \d+/.test(text), `${size}: footer page number`);
    assert.ok(text.includes('Test list'), `${size}: footer lesson name`);
  }
});

// The header and label text are left out of this comparison: with whole fonts pdf-lib spaces
// some Latin punctuation differently (the reference is what differs, not the app's output).
test('subsetting changes no character: same pixels as the fonts embedded whole', { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, async () => {
  for (const size of ['small', 'large']) {
    const a = await build(size, `draw-${size}-chars.pdf`, {}, true);
    const b = await build(size, `draw-${size}-full-fonts.pdf`, { subsetFonts: false }, true);
    const result = check(a.file, '--compare', b.file);
    assert.ok(result.same_page_count);
    assert.deepEqual(result.differing_pixels_per_page, result.differing_pixels_per_page.map(() => 0), size);
  }
});

test('builds a practice PDF in every box size with both fonts embedded', { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, async () => {
  const items = [...WORDS, { word: '哥哥', pinyin: 'gēge', meaning: 'older brother', rows: 3 }];
  for (const box of [14, 12, 10]) {
    const layout = layoutPractice(items, { box, rounds: 3, seed: 4, name: 'Bài 3–4' });
    const bytes = await drawSheet(layout, fonts, 'Bài 3–4');
    const file = path.join(OUT, `practice-${box}.pdf`);
    fs.writeFileSync(file, bytes);
    const info = check(file, '--json');
    assert.equal(info.pages, layout.pages.length);
    const names = info.fonts.map(f => f.name);
    assert.ok(names.some(n => n.includes('UKaiCN')) && names.some(n => n.includes('NotoSansSC')), names.join(','));
    assert.ok(info.fonts.every(f => f.embedded && f.bytes < 100_000));
    const text = info.text.join('\n');
    for (const heading of ['PART 1: MODEL LIST', 'PART 2: SIDE B ONLY', 'PART 3: MIXED PRACTICE (15)', 'Round 3', 'nǚ péngyou', '- girlfriend']) {
      assert.ok(text.includes(heading), `${box} mm: ${heading}`);
    }
  }
});

test('both fonts have the sentence punctuation, and the print font the arrow of "nǐ → ní"', async () => {
  const fontkitModule = await import('../vendor/fontkit.esm.min.js');
  const fontkit = fontkitModule.default ?? fontkitModule;
  const { PUNCTUATION } = await import('../js/extract.js');
  const kai = fontkit.create(fonts.kai);
  const print = fontkit.create(fonts.print);
  for (const ch of PUNCTUATION) {
    assert.ok(kai.hasGlyphForCodePoint(ch.codePointAt(0)), `KaiTi lacks ${ch}`);
    assert.ok(print.hasGlyphForCodePoint(ch.codePointAt(0)), `print font lacks ${ch}`);
  }
  assert.ok(print.hasGlyphForCodePoint('→'.codePointAt(0)));
});

test('a sentence and an arrow end up in the PDF text, in both sheets', { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, async () => {
  const items = [
    { word: '你好！我叫李小雨。我是中国人，我买一本书。', pinyin: 'Ní hǎo! Wǒ jiào Lǐ Xiáoyǔ.', meaning: 'Hello! My name is Li Xiaoyu.', rows: 1 },
    { word: '你', pinyin: 'nǐ → ní', meaning: 'you', rows: 1 },
  ];
  for (const [name, layout] of [
    ['sentence-large.pdf', layoutSheet(items, 'large')],
    ['sentence-practice.pdf', layoutPractice(items, { box: 14, rounds: 1, seed: 3 })],
  ]) {
    const file = path.join(OUT, name);
    fs.writeFileSync(file, await drawSheet(layout, fonts, 'Sentences'));
    const text = check(file, '--json').text.join('');
    for (const piece of ['！', '。', '，', 'nǐ → ní']) assert.ok(text.includes(piece), `${name}: ${piece}`);
  }
});

test('the part of speech is printed on every sheet, in the print font', { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, async () => {
  const items = [
    { word: '女朋友', pinyin: 'nǚ péngyou', partOfSpeech: 'n.', meaning: 'girlfriend', rows: 1 },
    { word: '对', pinyin: 'duì', partOfSpeech: 'adj./prep.', meaning: 'right; towards', rows: 1 },
    { word: '会', pinyin: 'huì', partOfSpeech: 'mod.', meaning: 'can', rows: 1 },
    { word: '你好', pinyin: 'nǐ hǎo', partOfSpeech: '-', meaning: 'hello', rows: 1 },
  ];
  const labels = ['名词 míngcí n.', '形容词 xíngróngcí adj. / 介词 jiècí prep.', '能愿动词 néngyuàn dòngcí mod.'];
  const sentences = sentenceItems(readText(
    '女朋友 | nǚ péngyou | n. | girlfriend\n= 我有女朋友。 | Wó yǒu nǚ péngyou. | I have a girlfriend.').entries);
  for (const [name, layout, want] of [
    ['pos-small.pdf', layoutSheet(items, 'small'), labels],
    ['pos-large.pdf', layoutSheet(items, 'large'), labels],
    ['pos-practice.pdf', layoutPractice(items, { box: 14, rounds: 1, seed: 3 }), labels],
    ['pos-sentences.pdf', layoutSentences(sentences, { box: 15, copies: 2 }), labels.slice(0, 1)],
  ]) {
    const file = path.join(OUT, name);
    fs.writeFileSync(file, await drawSheet(layout, fonts, 'Parts of speech'));
    const result = check(file, '--json');
    const text = result.text.join('\n').replace(/[ \t]+/g, ' ');
    for (const piece of want) assert.ok(text.includes(piece), `${name}: ${piece}`);
    // "-" (none) prints nothing.
    assert.ok(!/短语|phrase/.test(text), name);
  }
});

// The underline is checked against the characters' own boxes, as PyMuPDF reads them.
const UNDERLINE_CHECK = `
import sys, json, pymupdf
page = pymupdf.open(sys.argv[1])[0]
chars = []
for block in page.get_text('rawdict')['blocks']:
    for line in block.get('lines', []):
        for span in line['spans']:
            if span['size'] < 11 and ''.join(c['c'] for c in span['chars']).startswith(sys.argv[2]):
                chars = [[c['c'], c['bbox'][0], c['bbox'][2], c['origin'][1]] for c in span['chars']]
lines = [[i[1].x, i[2].x, i[1].y] for d in page.get_drawings() for i in d['items']
         if i[0] == 'l' and abs(i[1].y - i[2].y) < 0.01]
print(json.dumps({'chars': chars, 'lines': lines}))
`;

test('an example sentence is printed under the grid, with its word underlined', { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, async () => {
  const items = [{
    word: '女朋友', pinyin: 'nǚ péngyou', meaning: 'girlfriend', rows: 'Page',
    example: '我有一个女朋友。', examplePinyin: 'Wó yǒu yí ge nǚ péngyou.', exampleMeaning: 'I have a girlfriend.',
  }];
  const file = path.join(OUT, 'example-large.pdf');
  fs.writeFileSync(file, await drawSheet(layoutSheet(items, 'large'), fonts, 'Examples'));
  const text = check(file, '--json').text.join('\n');
  for (const piece of ['我有一个女朋友。', 'Wó yǒu yí ge nǚ péngyou.', '- I have a girlfriend.']) assert.ok(text.includes(piece), piece);
  // The sentence is also written in the boxes: 有 is in the small line and in the KaiTi row.
  assert.equal((text.match(/有/g) || []).length, 2);
  const found = JSON.parse(execFileSync(PYTHON, ['-c', UNDERLINE_CHECK, file, '我有一个'], { encoding: 'utf-8' }));
  const [nv, , you] = found.chars.slice(4, 7);
  assert.deepEqual([nv[0], you[0]], ['女', '友']);
  const baseline = nv[3];
  const underline = found.lines.find(l => Math.abs(l[2] - (baseline + 1.7)) < 0.3);
  assert.ok(underline, `an underline 1.7 pt under the baseline (${baseline})`);
  assert.ok(Math.abs(underline[0] - nv[1]) < 0.3 && Math.abs(underline[1] - you[2]) < 0.3,
    `the underline runs from 女 to 友: ${underline.slice(0, 2)} vs ${nv[1]}..${you[2]}`);
});

// ---------------------------------------------------------------------------------------
// The sentence sheet (js/sentence-sheet.js)
// ---------------------------------------------------------------------------------------

// Every character on page 1 as PyMuPDF reads it: [character, font, size, left, right, baseline],
// and every horizontal line: [left, right, y, width, colour]; in points from the top-left corner.
const PAGE_CHECK = `
import sys, json, pymupdf
page = pymupdf.open(sys.argv[1])[0]
chars = [[c['c'], span['font'], span['size'], c['bbox'][0], c['bbox'][2], c['origin'][1], '#%06x' % span['color']]
         for block in page.get_text('rawdict')['blocks'] for line in block.get('lines', [])
         for span in line['spans'] for c in span['chars']]
lines = [[i[1].x, i[2].x, i[1].y, d.get('width'), d.get('color')] for d in page.get_drawings() for i in d['items']
         if i[0] == 'l' and abs(i[1].y - i[2].y) < 0.01]
print(json.dumps({'chars': chars, 'lines': lines}, ensure_ascii=False))
`;
const readPage = file => JSON.parse(execFileSync(PYTHON, ['-c', PAGE_CHECK, file], { encoding: 'utf-8' }));
const round = v => Math.round(v * 100) / 100;

const SENTENCES = [
  '女朋友 | nǚ péngyou | girlfriend',
  '= 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.',
  '门口 | ménkǒu | entrance',
  '= 我们明天上午九点在学校门口见面。 | Wǒmen míngtiān shàngwǔ jiú diǎn zài xuéxiào ménkǒu jiànmiàn. | Let us meet at the school gate at nine tomorrow morning.',
].join('\n');

test('builds a sentence sheet PDF in every box size', async () => {
  const items = sentenceItems(readText(SENTENCES).entries);
  for (const box of SENTENCE_BOXES) {
    const bytes = await drawSheet(layoutSentences(items, { box, copies: 2 }), fonts, 'Sentences');
    fs.writeFileSync(path.join(OUT, `sentences-${box}mm.pdf`), bytes);
    assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), '%PDF-');
    assert.ok(bytes.length < 200_000, `${box} mm: the PDF stays small (${bytes.length} bytes)`);
  }
});

test('a sentence sheet PDF: both fonts as subsets; the label, the sentence in a KaiTi row and a print row, its pinyin and English', { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, async () => {
  const layout = layoutSentences(sentenceItems(readText(SENTENCES).entries), { box: 15, copies: 2 });
  const file = path.join(OUT, 'sentences-15mm.pdf');
  fs.writeFileSync(file, await drawSheet(layout, fonts, 'Sentences'));
  const info = check(file, '--json');
  assert.equal(info.pages, 1);
  assert.equal(info.title, 'Sentences');
  const names = info.fonts.map(f => f.name.split('+').pop());
  assert.ok(names.some(n => n.startsWith('UKaiCN')) && names.some(n => n.startsWith('NotoSansSC')), names.join(','));
  for (const f of info.fonts) assert.ok(f.embedded && f.bytes < 100_000, `${f.name} is embedded as a subset (${f.bytes} bytes)`);
  const text = info.text.join('\n');
  for (const piece of [
    '女朋友   nǚ péngyou   - girlfriend',                                 // the label: phrase, pinyin, meaning
    'Wó yǒu yí ge nǚ péngyou.   - I have a girlfriend.',                   // a short sentence: one line
    '门口   ménkǒu   - entrance',
    'Wǒmen míngtiān shàngwǔ jiú diǎn zài xuéxiào ménkǒu jiànmiàn.',        // a long one: the pinyin,
    '- Let us meet at the school gate at nine tomorrow morning.',          // then the English on its own line
  ]) assert.ok(text.includes(piece), piece);

  const { chars, lines } = readPage(file);
  // The label's phrase is in KaiTi at 18 pt, its pinyin and meaning in the print font at 12 pt.
  const label = chars.filter(c => Math.abs(c[5] - (PAGE_HEIGHT - layout.pages[0].texts[0].y)) < 0.5);
  assert.deepEqual(label.filter(c => c[1].includes('UKaiCN')).map(c => [c[0], round(c[2])]), [['女', 18], ['朋', 18], ['友', 18]]);
  assert.ok(label.filter(c => c[1].includes('NotoSansSC')).every(c => round(c[2]) === 12));
  // The rows of boxed characters (0.8 x 15 mm), top to bottom: each line of a sentence in KaiTi
  // (k; its punctuation from the print font, p), then the same line in print. So every
  // sentence is in the PDF twice.
  const rows = new Map();
  for (const [ch, font, size, left, , baseline] of chars) {
    if (Math.abs(size - 0.8 * 15 * MM) > 0.01) continue;
    const key = Math.round(baseline);
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key).push({ ch, font: font.includes('UKaiCN') ? 'k' : 'p', left });
  }
  const found = [...rows.keys()].sort((a, b) => a - b).map(key => {
    const row = rows.get(key).sort((a, b) => a.left - b.left);
    return `${row.map(c => c.ch).join('')} ${row.map(c => c.font).join('')}`;
  });
  assert.deepEqual(found, [
    '我有一个女朋友。 kkkkkkkp', '我有一个女朋友。 pppppppp',
    '我们明天上午九点在学校门 kkkkkkkkkkkk', '我们明天上午九点在学校门 pppppppppppp',   // 12 boxes per row,
    '口见面。 kkkp', '口见面。 pppp',                                                   // then it carries on
  ]);
  // In the KaiTi rows the phrase is black and the rest of the sentence 70% grey (#4d4d4d); the
  // print rows are black. There is no underline any more.
  const kaiRows = [...rows.keys()].sort((a, b) => a - b).filter((key, i) => i % 2 === 0);
  const colours = kaiRows.map(key => chars.filter(c => Math.abs(c[2] - 0.8 * 15 * MM) < 0.01 && Math.round(c[5]) === key)
    .sort((a, b) => a[3] - b[3]).map(c => `${c[0]}${c[6] === '#4d4d4d' ? 'g' : c[6] === '#000000' ? 'b' : '?'}`).join(''));
  assert.deepEqual(colours, [
    '我g有g一g个g女b朋b友b。g',
    '我g们g明g天g上g午g九g点g在g学g校g门b',
    '口b见g面g。g',
  ]);
  const printRows = [...rows.keys()].sort((a, b) => a - b).filter((key, i) => i % 2 === 1);
  assert.ok(chars.filter(c => printRows.includes(Math.round(c[5])) && Math.abs(c[2] - 0.8 * 15 * MM) < 0.01).every(c => c[6] === '#000000'));
  assert.equal(lines.filter(l => Math.abs(l[3] - 1.5) < 0.01).length, 0, 'no 1.5 pt underline');
});

test('a sentence sheet label far wider than the grid shrinks, every part by the same factor, to fit x = 15–195 mm', { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, async () => {
  // Three words with the same example sentence: one label with three phrases and long meanings.
  const item = {
    text: '我买一本书。', pinyin: 'Wó mǎi yì běn shū.', meaning: 'I buy a book.', underline: [],
    phrases: [
      { word: '买', pinyin: 'mǎi', meaning: 'to buy, to pay money for something in a shop, at a market or online' },
      { word: '书', pinyin: 'shū', meaning: 'a book, or anything written or printed on paper and bound together' },
      { word: '一本书', pinyin: 'yì běn shū', meaning: 'one book; a single copy of a book that you can hold in your hands' },
    ],
  };
  const layout = layoutSentences([item], { box: 15, copies: 2 });
  const file = path.join(OUT, 'sentences-wide-label.pdf');
  fs.writeFileSync(file, await drawSheet(layout, fonts, 'Sentences'));
  const label = layout.pages[0].texts.find(t => t.runs);
  const onLabel = readPage(file).chars.filter(c => Math.abs(c[5] - (PAGE_HEIGHT - label.y)) < 0.5);
  assert.equal(onLabel.map(c => c[0]).join(''), label.text, 'the whole label is drawn, on one baseline');
  const left = Math.min(...onLabel.map(c => c[3]));
  const right = Math.max(...onLabel.map(c => c[4]));
  assert.ok(left >= 15 * MM - 0.5 && right <= 195 * MM + 0.5, `the label runs from ${left / MM} to ${right / MM} mm`);
  assert.ok(Math.abs(right - 195 * MM) < 0.5, `it fills the grid's width (ends at ${right / MM} mm)`);
  // It was far too wide: its KaiTi is drawn at less than 60 % of 18 pt ...
  const kai = onLabel.filter(c => c[1].includes('UKaiCN')).map(c => c[2]);
  const print = onLabel.filter(c => c[1].includes('NotoSansSC')).map(c => c[2]);
  assert.ok(kai[0] < 0.6 * 18, `KaiTi at ${kai[0]} pt`);
  // ... and every part shrank by the same factor: KaiTi is still 1.5 times the print font (18 / 12).
  assert.ok(print.every(s => Math.abs(s - print[0]) < 0.01));
  assert.ok(kai.every(s => Math.abs(s / print[0] - 18 / 12) < 0.01), `${kai[0]} / ${print[0]}`);
});

test('both fonts and data/font-chars.txt have 〇 (U+3007, the zero in 二〇二六年)', async () => {
  const fontkitModule = await import('../vendor/fontkit.esm.min.js');
  const fontkit = fontkitModule.default ?? fontkitModule;
  for (const [name, bytes] of Object.entries(fonts)) {
    assert.ok(fontkit.create(bytes).hasGlyphForCodePoint(0x3007), `${name} lacks 〇`);
  }
  const chars = fs.readFileSync(path.join(ROOT, 'data', 'font-chars.txt'), 'utf8').split('\n');
  assert.ok(chars.includes('〇'));
  assert.equal(chars.filter(Boolean).length, 7803, '7,802 characters of 通用规范汉字表 + 〇');
});

test('fills, hatch lines, a character scale and centred text; a page without crosses or marks', async () => {
  const box = 10 * MM;
  const layout = {
    style: { box, grid: { color: '#c0392b', width: 0.6 }, hatch: { color: '#8c8c8c', width: 0.4 } },
    pages: [{
      fills: [{ x: 100, y: 500, width: box, height: box, color: '#dce9f7' }],
      hatch: [{ x1: 200, y1: 500, x2: 200 + box, y2: 500 + box }],
      chars: [{ ch: '我', cx: 150, cy: 500, font: 'kai', scale: 0.9 }],
      grid: [{ x1: 100, y1: 500, x2: 200, y2: 500 }],
      texts: [{ text: 'wǒ', x: 150, y: 520, size: 10, font: 'print', color: '#1f4e8c', align: 'center' }],
    }],
  };
  const bytes = await drawSheet(layout, fonts, 'Draw');
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), '%PDF-');
});

test('footer: lesson name and "Page n of N"; no name for an unnamed list', async () => {
  const { footerName, footerPageText } = await import('../js/draw.js');
  assert.equal(footerPageText(2, 5), 'Page 2 of 5');
  assert.equal(footerName('HSK1 Lesson 3'), 'HSK1 Lesson 3');
  assert.equal(footerName('Untitled'), '');
  assert.equal(footerName(''), '');
});
