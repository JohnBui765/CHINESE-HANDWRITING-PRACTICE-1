// Tests for the part of speech (词性): js/parts-of-speech.js, and how the readers, the list
// tools and the three sheets use it (run: node --test tests/parts-of-speech.test.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PARTS_OF_SPEECH, MOST_PARTS_OF_SPEECH, NO_PART_OF_SPEECH, readPartOfSpeech, isPartOfSpeechAbbreviation,
  partOfSpeechLabel, partOfSpeechAndMeaning,
} from '../js/parts-of-speech.js';
import { readText, toLessonText, compareReplies, partOfSpeechFlags } from '../js/extract.js';
import { fillIn, pinyinPrompt, splitEntries } from '../js/listedit.js';
import { layoutSheet, labelText, smallPartOfSpeech, MM } from '../js/layout.js';
import { layoutPractice } from '../js/practice.js';
import { labelRuns, sentenceItems } from '../js/sentence-sheet.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const readPrompt = name => fs.readFileSync(path.join(ROOT, 'prompts', name), 'utf8');
const pos = text => readText(text).entries.map(e => [e.word, e.partOfSpeech]);

test('the 16 parts of speech: unique, and every character of their labels is in both fonts', () => {
  assert.equal(PARTS_OF_SPEECH.length, 16);
  assert.equal(new Set(PARTS_OF_SPEECH.map(p => p.abbr)).size, 16);
  assert.equal(new Set(PARTS_OF_SPEECH.map(p => p.zh)).size, 16);
  const fontChars = fs.readFileSync(path.join(ROOT, 'data', 'font-chars.txt'), 'utf8');
  for (const p of PARTS_OF_SPEECH) {
    for (const ch of p.zh) assert.ok(fontChars.includes(ch), `${ch} of ${p.zh}`);
    // Pinyin and abbreviations: ASCII and Latin letters with tone marks (U+00A0–024F in the print font).
    assert.match(p.pinyin + p.abbr, /^[ -~ -ɏ]+$/, p.pinyin);
  }
  assert.equal(MOST_PARTS_OF_SPEECH, 2);
});

test('readPartOfSpeech: abbreviations, English, Chinese, Vietnamese, the app\'s own label', () => {
  const cases = {
    'n.': 'n.', 'N': 'n.', 'noun': 'n.', '名词': 'n.', '名': 'n.', '(名)': 'n.', '［名］': 'n.', 'danh từ': 'n.',
    'proper noun': 'n.', 'v': 'v.', 'Verb': 'v.', '动词': 'v.', 'adj': 'adj.', '形容词': 'adj.',
    'Measure word': 'm.', 'mw': 'm.', '量词': 'm.', 'classifier': 'm.', 'aux. v.': 'mod.', '助动词': 'mod.',
    'modal verb': 'mod.', '能愿动词': 'mod.', 'num.-m.': 'num.-m.', '数量词': 'num.-m.', 'particle': 'part.',
    '语气助词': 'part.', 'interj.': 'int.', '叹词': 'int.', 'suf.': 'suf.', '后缀': 'suf.', 'prefix': 'pref.',
    // The app's own label, and mixes of it.
    '名词 míngcí n.': 'n.', '能愿动词 néngyuàn dòngcí mod.': 'mod.', '名词 n.': 'n.', 'n. 名词': 'n.',
    '(名) noun': 'n.', '形容词 xingrongci': 'adj.',
    // Two, deduplicated, at most two.
    'v./prep.': 'v./prep.', 'v., prep.': 'v./prep.', '动词、介词': 'v./prep.', 'v./v.': 'v.',
    'v., prep., adv.': 'v./prep.', '形容词 xíngróngcí adj. / 介词 jiècí prep.': 'adj./prep.',
    // None, and empty (not known).
    '-': NO_PART_OF_SPEECH, '—': NO_PART_OF_SPEECH, 'phrase': NO_PART_OF_SPEECH, 'none': NO_PART_OF_SPEECH,
    '短语': NO_PART_OF_SPEECH, 'Set phrase': NO_PART_OF_SPEECH, '': '', '  ': '',
  };
  for (const [text, want] of Object.entries(cases)) assert.equal(readPartOfSpeech(text), want, text);
  // Not a part of speech: a meaning, a wrong pinyin, a Vietnamese short form (they differ between sheets).
  for (const text of ['teacher', 'to look', 'girlfriend', '名词 dòngcí', '名词 动词', 'dt', 'đt', 'n. teacher', '你好']) {
    assert.equal(readPartOfSpeech(text), null, text);
  }
});

test('isPartOfSpeechAbbreviation is true only for how the app writes it', () => {
  for (const text of ['n.', 'adj./prep.', 'num.-m.', '-']) assert.equal(isPartOfSpeechAbbreviation(text), true, text);
  for (const text of ['n', 'noun', '名词', 'girlfriend', '', 'v. / prep.']) assert.equal(isPartOfSpeechAbbreviation(text), false, text);
});

test('labels: the Chinese term, its pinyin and the abbreviation; nothing for none or not known', () => {
  assert.equal(partOfSpeechLabel('n.'), '名词 míngcí n.');
  assert.equal(partOfSpeechLabel('mod.'), '能愿动词 néngyuàn dòngcí mod.');
  assert.equal(partOfSpeechLabel('adj./prep.'), '形容词 xíngróngcí adj. / 介词 jiècí prep.');
  assert.equal(partOfSpeechLabel('-'), '');
  assert.equal(partOfSpeechLabel(''), '');
  assert.equal(partOfSpeechLabel(undefined), '');
  assert.equal(partOfSpeechAndMeaning('n.', 'girlfriend'), '名词 míngcí n.   - girlfriend');
  assert.equal(partOfSpeechAndMeaning('', 'girlfriend'), '- girlfriend');
  assert.equal(partOfSpeechAndMeaning('-', 'hello'), '- hello');
  assert.equal(partOfSpeechAndMeaning('n.', ''), '名词 míngcí n.');
  assert.equal(partOfSpeechAndMeaning('', ''), '');
});

test('the reader: the column between pinyin and meaning; old lines without it read as before', () => {
  const read = text => readText(text).entries.map(e => [e.word, e.pinyin, e.partOfSpeech, e.meaning]);
  assert.deepEqual(read('1 | 女朋友 | nǚ péngyou | n. | girlfriend'), [['女朋友', 'nǚ péngyou', 'n.', 'girlfriend']]);
  assert.deepEqual(read('1 | 他 |  | 代词 | he'), [['他', '', 'pron.', 'he']]);
  assert.deepEqual(read('1 | 你好 | nǐ hǎo | - | hello'), [['你好', 'nǐ hǎo', '-', 'hello']]);
  assert.deepEqual(read('1 | 对 | duì | adj./prep. | right; towards'), [['对', 'duì', 'adj./prep.', 'right; towards']]);
  // Old lines: three columns, or two meaning columns.
  assert.deepEqual(read('女朋友 | nǚ péngyou | girlfriend'), [['女朋友', 'nǚ péngyou', '', 'girlfriend']]);
  assert.deepEqual(read('看 | kàn | to look | to read'), [['看', 'kàn', '', 'to look; to read']]);
  // A last column that only looks like a part of speech in another form stays the meaning.
  assert.deepEqual(read('名词 | míngcí | noun'), [['名词', 'míngcí', '', 'noun']]);
  // A saved word without a meaning: the app's own abbreviation as the last column.
  assert.deepEqual(read('国 | guó | n.'), [['国', 'guó', 'n.', '']]);
  // The " ?" flag at the end still works.
  const unsure = readText('1 | 老师 | lǎoshī | n. ?').entries[0];
  assert.equal(unsure.partOfSpeech, 'n.');
  assert.equal(unsure.unsure, true);
});

test('only words and the chunks of a sentence keep one; characters under a word and sentences do not', () => {
  const text = [
    '1 | 你好 | nǐ hǎo | - | hello',
    '> 你 | nǐ → ní | pron. | you',
    '> 好 | hǎo | adj. | good',
    '2 | 我买书。 | Wó mǎi shū. | v. | I buy books.',
    '> 我 | wǒ → wó | pron. | I',
    '> 买书 | mǎi shū | v. | to buy books',
    '>> 买 | mǎi | v. | to buy',
  ].join('\n');
  assert.deepEqual(pos(text), [
    ['你好', '-'], ['你', ''], ['好', ''], ['我买书。', ''], ['我', 'pron.'], ['买书', 'v.'], ['买', ''],
  ]);
  assert.deepEqual(partOfSpeechFlags(readText(text).entries), [true, false, false, false, true, true, false]);
});

test('the prompts: their format examples read back with the parts of speech the app expects', () => {
  // A prompt's format example, read as the app reads a reply.
  const exampleOf = name => {
    const prompt = readPrompt(name);
    const block = prompt.slice(prompt.indexOf('FORMAT EXAMPLE (made-up')).split('\n').slice(1).join('\n');
    return readText(block.replace('THE LIST:', '')).entries;
  };
  const worksheet = exampleOf('worksheet.txt');
  assert.deepEqual(worksheet.filter(e => e.depth === 0).map(e => [e.word, e.partOfSpeech]), [
    ['他', 'pron.'], ['你好', '-'], ['奶奶', 'n.'], ['看', 'v.'], ['不客气', '-'], ['一起', 'adv.'], ['李小雨', 'n.'], ['老师', 'n.'],
  ]);
  assert.ok(worksheet.filter(e => e.depth > 0).every(e => e.partOfSpeech === ''));
  // Sentences: the chunks have one, the sentences none.
  const sentences = exampleOf('sentences.txt');
  assert.deepEqual(sentences.filter(e => e.depth === 1).map(e => [e.word, e.partOfSpeech]), [
    ['你好', '-'], ['我', 'pron.'], ['叫', 'v.'], ['李小雨', 'n.'], ['我', 'pron.'], ['买', 'v.'], ['一', 'num.'], ['本', 'm.'],
    ['书', 'n.'], ['不客气', '-'],
  ]);
  assert.ok(sentences.filter(e => e.depth === 0).every(e => e.partOfSpeech === ''));
  assert.deepEqual(exampleOf('pinyin-meaning.txt').map(e => [e.word, e.partOfSpeech]),
    [['山', 'n.'], ['水果', 'n.'], ['水', ''], ['果', '']]);
  // The rules of each prompt list the same 16 abbreviations as the app.
  for (const name of ['worksheet.txt', 'sentences.txt', 'pinyin-meaning.txt']) {
    const prompt = readPrompt(name);
    for (const p of PARTS_OF_SPEECH) {
      const line = new RegExp(`\\n\\s+${p.abbr.replace(/\./g, '\\.')}\\s+\\S`);
      assert.match(prompt, line, `${name}: ${p.abbr}`);
    }
  }
});

test('saved lists keep the part of speech, "-" included, and read back the same', () => {
  const entries = readText([
    '女朋友 | nǚ péngyou | n. | girlfriend',
    '> 女 | nǚ | woman',
    '国 | guó | n.',
    '你好 | nǐ hǎo | - | hello',
    '对 | duì | adj./prep. | right; towards',
    '哪 | nǎ | which',
  ].join('\n')).entries;
  const saved = toLessonText('Bài 5', entries);
  assert.match(saved, /^女朋友 \| nǚ péngyou \| n\. \| girlfriend$/m);
  assert.match(saved, /^> 女 \| nǚ \| woman$/m);
  assert.match(saved, /^国 \| guó \| n\.$/m);
  assert.match(saved, /^你好 \| nǐ hǎo \| - \| hello$/m);
  assert.match(saved, /^哪 \| nǎ \| which$/m);
  assert.deepEqual(pos(saved), pos(toLessonText('Bài 5', readText(saved).entries)));
  assert.deepEqual(pos(saved), [['女朋友', 'n.'], ['女', ''], ['国', 'n.'], ['你好', '-'], ['对', 'adj./prep.'], ['哪', '']]);
});

test('a repeated word gives its part of speech to the first; two replies that differ are marked', () => {
  assert.deepEqual(pos('1 | 他 | tā | | he\n2 | 他 | tā | pron. | he'), [['他', 'pron.']]);
  const a = readText('1 | 他 | tā | pron. | he\n1 | 对 | duì | adj. | right\n1 | 好 | hǎo | adj. | good').entries;
  const b = readText('1 | 他 | tā | pron. | he\n1 | 对 | duì | prep. | towards\n1 | 好 | hǎo | | good').entries;
  const both = compareReplies(a, b);
  assert.deepEqual(both.map(e => [e.word, e.partOfSpeech, e.otherPartOfSpeech || '']),
    [['他', 'pron.', ''], ['对', 'adj.', 'prep.'], ['好', 'adj.', '']]);
});

test('fill-in adds a missing part of speech, never overwrites one, and never gives one to a character', () => {
  const list = readText('女朋友 | nǚ péngyou | girlfriend\n> 女 | nǚ | woman\n国 | guó | adj. | country').entries;
  const reply = readText('女朋友 | nǚ péngyou | n. | girlfriend\n> 女 | nǚ | n. | woman\n国 | guó | n. | country').entries;
  const { entries, filled } = fillIn(list, reply);
  assert.deepEqual(entries.map(e => [e.word, e.partOfSpeech]), [['女朋友', 'n.'], ['女', ''], ['国', 'adj.']]);
  assert.equal(filled, 1);
  // "-" from the AI is kept, so the word is not asked about again.
  const none = fillIn(readText('你好 | nǐ hǎo | hello').entries, readText('你好 | nǐ hǎo | - | hello').entries);
  assert.equal(none.entries[0].partOfSpeech, '-');
});

test('the pinyin prompt asks for a missing part of speech, but not for "-" or for characters', () => {
  const entries = readText('你好 | nǐ hǎo | - | hello\n国 | guó | country\n女朋友 | nǚ péngyou | n. | girlfriend\n> 女 | nǚ | woman').entries;
  assert.equal(pinyinPrompt('PROMPT', entries), 'PROMPT\n国\n');
  // Split gives the characters no part of speech.
  const split = splitEntries(readText('朋友 | péngyou | n. | friend').entries, 0).entries;
  assert.deepEqual(split.map(e => e.partOfSpeech), ['n.', '', '']);
});

test('large boxes: the label line has the part of speech between the pinyin and the meaning', () => {
  const item = { word: '女朋友', pinyin: 'nǚ péngyou', partOfSpeech: 'n.', meaning: 'girlfriend', rows: 3 };
  assert.equal(labelText(item), '女朋友   nǚ péngyou   名词 míngcí n.   - girlfriend');
  assert.equal(labelText({ ...item, partOfSpeech: '-' }), '女朋友   nǚ péngyou   - girlfriend');
  assert.equal(labelText({ ...item, pinyin: '', meaning: '' }), '女朋友   名词 míngcí n.');
  const page = layoutSheet([item], 'large').pages[0];
  assert.ok(page.texts.some(t => t.text === '女朋友   nǚ péngyou   名词 míngcí n.   - girlfriend'));
});

test('small boxes: the label is grey in the print row after the word, in boxes without crosses', () => {
  const item = { word: '女朋友', pinyin: 'nǚ péngyou', partOfSpeech: 'n.', meaning: 'girlfriend', rows: 3 };
  const label = smallPartOfSpeech(item);
  assert.equal(label.row, 1);
  assert.equal(label.start, 3);
  assert.equal(label.text, '名词 míngcí n.');
  assert.ok(label.end > label.start + 1 && label.end <= 18);
  const layout = layoutSheet([item], 'small');
  const page = layout.pages[0];
  const text = page.texts.find(t => t.text === '名词 míngcí n.');
  assert.equal(text.color, '#666666');
  assert.equal(text.font, 'print');
  const box = 10 * MM;
  const x0 = 15 * MM;
  const rowTop = page.grid[0].y1 - box;   // the print row (row 2 of the block)
  const rowBottom = rowTop - box;
  const inLabel = x => x > x0 + label.start * box + 0.01 && x < x0 + label.end * box - 0.01;
  // No dashed line inside the label's boxes, in that row.
  for (const c of page.crosses) {
    const inRow = Math.min(c.y1, c.y2) >= rowBottom - 0.01 && Math.max(c.y1, c.y2) <= rowTop + 0.01;
    if (inRow && c.x1 === c.x2) assert.ok(!inLabel(c.x1), 'vertical cross in the label');
    if (inRow && c.y1 === c.y2) assert.ok(!(c.x1 < x0 + label.end * box - 0.01 && c.x2 > x0 + label.start * box + 0.01), 'horizontal cross through the label');
  }
  // No vertical grid line crosses the label's row inside the label.
  for (const g of page.grid.filter(g => g.x1 === g.x2 && inLabel(g.x1))) {
    const top = Math.max(g.y1, g.y2);
    const bottom = Math.min(g.y1, g.y2);
    assert.ok(bottom >= rowTop - 0.01 || top <= rowBottom + 0.01, 'grid line through the label');
  }
  // Every row has 1 + 18 dashed lines; the label's row loses one per label box, and its line
  // across is cut in two pieces.
  assert.equal(page.crosses.length, 26 * 19 - (label.end - label.start) + 1);
});

test('small boxes: no label for none, not known, or a word with no room after it', () => {
  assert.equal(smallPartOfSpeech({ word: '你好', partOfSpeech: '-', rows: 1 }), null);
  assert.equal(smallPartOfSpeech({ word: '你好', partOfSpeech: '', rows: 1 }), null);
  assert.equal(smallPartOfSpeech({ word: '一二三四五六七八九十一二三四五六七八', partOfSpeech: 'n.', rows: 1 }), null);
  // Two boxes left: the label shrinks into them (draw.js makes the text smaller); one box is too few.
  const tight = smallPartOfSpeech({ word: '一二三四五六七八九十一二三四五六', partOfSpeech: 'n.', rows: 1 });
  assert.deepEqual([tight.start, tight.end], [16, 18]);
  assert.equal(smallPartOfSpeech({ word: '一二三四五六七八九十一二三四五六七', partOfSpeech: 'n.', rows: 1 }), null);
  // A long word that carries on to a second line: the label goes after it in the last print row.
  const long = smallPartOfSpeech({ word: '一二三四五六七八九十一二三四五六七八九十', partOfSpeech: 'n.', rows: 1 });
  assert.deepEqual([long.row, long.start], [3, 2]);
});

test('practice sheet: side B has the part of speech before the meaning', () => {
  const layout = layoutPractice([{ word: '看', pinyin: 'kàn', partOfSpeech: 'v.', meaning: 'to look' }], { box: 14, rounds: 1, seed: 1 });
  assert.ok(layout.pages[0].texts.some(t => t.text === '动词 dòngcí v.   - to look'));
});

test('sentence sheet: a word\'s label has its part of speech; chunks stay KaiTi only', () => {
  const runs = labelRuns([{ word: '女朋友', pinyin: 'nǚ péngyou', partOfSpeech: 'n.', meaning: 'girlfriend' }]);
  assert.deepEqual(runs.map(r => r.text), ['女朋友', '   nǚ péngyou   名词 míngcí n.   - girlfriend']);
  const items = sentenceItems(readText([
    '女朋友 | nǚ péngyou | n. | girlfriend',
    '= 我有女朋友。 | Wó yǒu nǚ péngyou. | I have a girlfriend.',
  ].join('\n')).entries);
  assert.equal(items[0].phrases[0].partOfSpeech, 'n.');
});
