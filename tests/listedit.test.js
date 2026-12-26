// Tests for js/listedit.js (run: node --test tests/listedit.test.js)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  splitEntries, canSplit, unsplit, deleteEntry, moveEntry, repeatFlags, printedEntries,
  allInList, fillIn, pinyinPrompt, isPinyinPromptExample, PINYIN_PROMPT_EXAMPLE,
  examplePrompt, isExamplePromptExample, dropLongExamples, EXAMPLE_PROMPT_EXAMPLE, pinyinFits, sentencePinyinFits,
  sentencesNeeded, upgradeEntries, printByPlace,
} from '../js/listedit.js';
import { readText, countSyllables, chineseChars, EXAMPLE_MAX_BOXES, SHORT_EXAMPLE_BOXES, MOST_EXAMPLES } from '../js/extract.js';
import { lineValues, lengthValues, lengthProblem, lengthAt, cleanLengths, dropOffLengthExamples } from '../js/sentence-sheet.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const entry = (word, pinyin = '', meaning = '', more = {}) => ({
  word, pinyin, said: '', meaning, page: null, unsure: false, compare: null, other: '', depth: 0, rows: 3, ...more,
});
// "女朋友", ">女", ... with the pinyin as said after an arrow: compact and easy to compare.
const show = list => list.map(e => `${'>'.repeat(e.depth)}${e.word}${e.pinyin ? ' ' + e.pinyin : ''}${e.said ? '→' + e.said : ''}`);

test('Split keeps the word and puts its characters under it, with the pinyin of the word', () => {
  const list = [entry('哪', 'nǎ'), entry('女朋友', 'nǚ péngyou', 'girlfriend', { rows: 6 }), entry('国', 'guó')];
  const result = splitEntries(list, 1);
  assert.equal(result.split, 1);
  assert.deepEqual(show(result.entries), ['哪 nǎ', '女朋友 nǚ péngyou', '>女 nǚ', '>朋 péng', '>友 you', '国 guó']);
  const parts = result.entries.slice(2, 5);
  assert.ok(parts.every(p => p.splitFrom === '女朋友' && p.meaning === '' && p.rows === 6 && p.depth === 1));
  // The word itself is unchanged.
  assert.equal(result.entries[1], list[1]);
});

test('Split uses what the list already knows about a character', () => {
  const list = [entry('中国', 'Zhōngguó', 'China'), entry('朋友', 'péngyou'), entry('国', 'guó', 'country'), entry('友', 'yǒu', 'friend')];
  const result = splitEntries(list);
  // 国: the same syllable as the separate 国 row, so its pinyin and meaning are checked.
  const guo = result.entries.find(e => e.word === '国' && e.depth === 1);
  assert.deepEqual([guo.pinyin, guo.said, guo.meaning, guo.splitFrom], ['guó', '', 'country', '']);
  // 友: "you" in 朋友, yǒu on its own -> yǒu → you.
  const you = result.entries.find(e => e.word === '友' && e.depth === 1);
  assert.deepEqual([you.pinyin, you.said, you.meaning, you.splitFrom], ['yǒu', 'you', 'friend', '']);
  // 中: nothing known, so the warning stays.
  assert.equal(result.entries[1].splitFrom, '中国');
});

test('Split: pinyin that does not fit gives empty pinyin; one character cannot be split', () => {
  const result = splitEntries([entry('你好', 'hǎo', 'hello'), entry('国', 'guó')]);
  assert.deepEqual(show(result.entries), ['你好 hǎo', '>你', '>好', '国 guó']);
  assert.ok(result.entries.slice(1, 3).every(p => p.splitFrom === '你好'));
  assert.equal(canSplit(result.entries, 3), false);
  // A word that already has its parts cannot be split again.
  assert.equal(canSplit(result.entries, 0), false);
});

test('Split of a sentence: one part per character, no punctuation; the pinyin as said is split too', () => {
  const sentence = entry('你好！', 'nǐ hǎo', 'Hello!', { said: 'ní hǎo' });
  const result = splitEntries([sentence], 0);
  assert.deepEqual(show(result.entries), ['你好！ nǐ hǎo→ní hǎo', '>你 nǐ→ní', '>好 hǎo']);
});

test('Split all: words and chunks without parts; not repeats, not characters of chunks', () => {
  const list = readText([
    '1 | 我买一本书。 | Wó mǎi yì běn shū. | I buy a book.',
    '> 我 | wǒ → wó | I', '> 买 | mǎi | to buy', '> 一本书 | yì běn shū | a book',
    '1 | 一本书 | yì běn shū | a book',
    '1 | 中国 | Zhōngguó | China',
  ].join('\n')).entries;
  const result = splitEntries(list);
  assert.equal(result.split, 2);   // the chunk 一本书 and 中国; the repeated 一本书 is not split
  assert.deepEqual(show(result.entries), [
    '我买一本书。 Wó mǎi yì běn shū.', '>我 wǒ→wó', '>买 mǎi', '>一本书 yì běn shū', '>>一 yì', '>>本 běn', '>>书 shū',
    '一本书 yì běn shū', '中国 Zhōngguó', '>中 zhōng', '>国 guó',
  ]);
  assert.equal(splitEntries(result.entries).split, 0);
});

test('repeats are printed once: the first time a word appears, unless "Print again"', () => {
  const list = readText('1 | 二十 | èrshí\n> 二 | èr\n> 十 | shí\n1 | 十一 | shíyī\n> 十 | shí\n> 一 | yī\n1 | 十 | shí | ten').entries;
  assert.deepEqual(repeatFlags(list), [false, false, false, false, true, false, true]);
  assert.deepEqual(printedEntries(list).map(e => e.word), ['二十', '二', '十', '十一', '一']);
  list[6].again = true;
  assert.deepEqual(printedEntries(list).map(e => e.word), ['二十', '二', '十', '十一', '一', '十']);
});

test('Unsplit, Delete and the move buttons keep a word and its parts together', () => {
  const list = readText('1 | 你好 | nǐ hǎo\n> 你 | nǐ\n> 好 | hǎo\n1 | 他 | tā\n1 | 老师 | lǎoshī\n> 老 | lǎo\n> 师 | shī').entries;
  assert.deepEqual(show(unsplit(list, 0)).map(s => s.split(' ')[0]), ['你好', '他', '老师', '>老', '>师']);
  assert.deepEqual(show(deleteEntry(list, 0)).map(s => s.split(' ')[0]), ['他', '老师', '>老', '>师']);
  assert.deepEqual(show(moveEntry(list, 3, -1)).map(s => s.split(' ')[0]), ['他', '你好', '>你', '>好', '老师', '>老', '>师']);
  assert.deepEqual(show(moveEntry(list, 0, 1)).map(s => s.split(' ')[0]), ['他', '你好', '>你', '>好', '老师', '>老', '>师']);
  assert.deepEqual(show(moveEntry(list, 3, 1)).map(s => s.split(' ')[0]), ['你好', '>你', '>好', '老师', '>老', '>师', '他']);
  assert.equal(moveEntry(list, 0, -1), list);
  assert.equal(moveEntry(list, 4, 1), list);
});

test('the pinyin prompt lists what needs help; a word whose parts need help comes with all its parts', () => {
  const n = { partOfSpeech: 'n.' };
  const list = splitEntries([
    entry('国', 'guó', 'country', n), entry('哪', 'nǎ', '', { partOfSpeech: 'pron.' }), entry('朋友', 'péngyou', 'friend', n),
    entry('她', '', 'she', { partOfSpeech: 'pron.' }),
  ]).entries;
  assert.equal(pinyinPrompt('PROMPT\n', list), 'PROMPT\n哪\n朋友\n> 朋\n> 友\n她\n');
  assert.equal(pinyinPrompt('PROMPT', [entry('国', 'guó', 'country', n)]), '');
  // A word without a part of speech needs help too; a sentence and the characters under a word
  // never need one.
  assert.equal(pinyinPrompt('PROMPT', [entry('国', 'guó', 'country')]), 'PROMPT\n国\n');
  const split = splitEntries([entry('朋友', 'péngyou', 'friend', n)]).entries
    .map(e => (e.depth ? { ...e, meaning: 'friend', splitFrom: '' } : e));
  assert.equal(pinyinPrompt('PROMPT', [...split, entry('你好！', 'Nǐ hǎo!', 'Hello!')]), '');
  // A sentence's chunk is a word: without a part of speech, the sentence is listed with its chunks.
  const sentence = [entry('你好！', 'Nǐ hǎo!', 'Hello!'), entry('你好', 'nǐ hǎo', 'hello', { depth: 1 })];
  assert.equal(pinyinPrompt('PROMPT', sentence), 'PROMPT\n你好！\n> 你好\n');
});

test('the reply to the pinyin prompt fills in each part place by place, and never overwrites', () => {
  const list = splitEntries([entry('朋友', 'péngyou', 'friend'), entry('哪', 'nǎ', 'which'), entry('有', 'yǒu')]).entries;
  const reply = readText('```\n朋友 | péngyou | friend\n> 朋 | péng | friend\n> 友 | yǒu → you | friend\n' +
    '哪 | nǎr | where\n有 | yǒu | to have\n山 | shān | mountain\n```').entries;
  assert.equal(allInList(list, reply), true);
  const result = fillIn(list, reply);
  assert.deepEqual(show(result.entries), ['朋友 péngyou', '>朋 péng', '>友 yǒu→you', '哪 nǎ', '有 yǒu']);
  assert.deepEqual(result.entries.map(e => e.meaning), ['friend', 'friend', 'friend', 'which', 'to have']);
  assert.ok(result.entries.every(e => !e.splitFrom));
  assert.equal(result.updated, 3);   // 朋, 友 and 有's meaning; 哪 keeps its own pinyin
  assert.equal(fillIn(result.entries, reply).updated, 0);
});

test('a flat reply (no "> " lines) fills in parts by their character', () => {
  const list = splitEntries([entry('女朋友', 'nǚ péngyou', 'girlfriend')]).entries;
  const reply = readText('女 | nǚ | woman\n朋 | péng | friend\n友 | yǒu | friend').entries;
  assert.equal(allInList(list, reply), true);
  const result = fillIn(list, reply);
  assert.equal(result.updated, 3);
  assert.deepEqual(result.entries.slice(1).map(e => `${e.word} ${e.pinyin} ${e.meaning}`), ['女 nǚ woman', '朋 péng friend', '友 yǒu friend']);
});

test('only useful lines decide between filling in and a new list', () => {
  const list = [entry('女', 'nǚ'), entry('国', 'guó', 'country')];
  assert.equal(allInList(list, readText('女 | nǚ | woman\n山 | shān | mountain\n朋友').entries), true);
  assert.equal(allInList(list, readText('女 | nǚ | woman\n她 | tā | she').entries), false);
  assert.equal(allInList(list, readText('女\n国').entries), false);
  assert.equal(allInList(list, []), false);
});

test('the pinyin prompt file uses the example the app knows, with characters not in the samples', () => {
  const prompt = fs.readFileSync(path.join(ROOT, 'prompts', 'pinyin-meaning.txt'), 'utf-8');
  const example = readText(prompt.slice(prompt.indexOf('FORMAT EXAMPLE')).split('\n').slice(1).join('\n')).entries;
  assert.deepEqual(example.map(e => e.word), PINYIN_PROMPT_EXAMPLE);
  const key = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'sample_key.txt'), 'utf-8');
  for (const word of PINYIN_PROMPT_EXAMPLE) assert.ok(![...word].some(ch => key.includes(ch)), word);
  assert.ok(prompt.trimEnd().endsWith('THE LIST:'));
});

test('isPinyinPromptExample: a reply with only the example lines', () => {
  const list = [entry('女')];
  const echo = readText('山 | shān | mountain\n水果 | shuǐguǒ | fruit\n> 水 | shuǐ → shuí | water\n> 果 | guǒ | fruit').entries;
  assert.equal(isPinyinPromptExample(echo, list), true);
  assert.equal(isPinyinPromptExample(echo, []), false);   // nothing to fill in: read it as a list
  assert.equal(isPinyinPromptExample([entry('女', 'nǚ', 'woman')], list), false);
  assert.equal(isPinyinPromptExample([entry('山', 'shān', 'mountain')], [entry('山')]), false);
});

// Found by the independent review of the parts change (each one was wrong before the fix).
test('Split takes a known meaning only for the same reading (行 háng in 银行 is not 行 xíng)', () => {
  const result = splitEntries([entry('银行', 'yínháng', 'bank'), entry('行', 'xíng', 'OK; to walk')], 0);
  const hang = result.entries[2];
  assert.deepEqual([hang.word, hang.pinyin, hang.meaning, hang.splitFrom], ['行', 'háng', '', '银行']);
});

test('filling in keeps the AI\'s "not sure" flag', () => {
  const list = splitEntries([entry('小雨', 'xiǎoyǔ', 'light rain')]).entries;
  const reply = readText('小雨 | xiǎoyǔ | light rain\n> 小 | xiǎo → xiáo | small ?\n> 雨 | yǔ | rain').entries;
  const result = fillIn(list, reply);
  assert.equal(result.entries[1].unsure, true);
  assert.equal(result.entries[2].unsure, false);
});

test('a word of the list that is also in the prompt\'s example is filled in like any other', () => {
  const list = splitEntries([entry('水果', 'shuǐguǒ'), entry('苹果', 'píngguǒ')]).entries;
  const reply = readText('水果 | shuǐguǒ | fruit\n> 水 | shuǐ → shuí | water\n> 果 | guǒ | fruit').entries;
  assert.equal(allInList(list, reply), true);
  const result = fillIn(list, reply);
  assert.deepEqual(result.entries.slice(0, 3).map(e => `${e.word} ${e.pinyin}${e.said ? '→' + e.said : ''} ${e.meaning}`),
    ['水果 shuǐguǒ fruit', '水 shuǐ→shuí water', '果 guǒ fruit']);
});

test('a reply without ">" marks still fills each character with its own word\'s reading', () => {
  const list = splitEntries([entry('一个', 'yí ge', 'one'), entry('一百', 'yìbǎi', 'one hundred')]).entries;
  const reply = readText('一个 | yí ge | one\n一 | yī → yí | one\n个 | gè → ge | (measure word)\n' +
    '一百 | yìbǎi | one hundred\n一 | yī → yì | one\n百 | bǎi | hundred').entries;
  const result = fillIn(list, reply);
  assert.deepEqual(show(result.entries), ['一个 yí ge', '>一 yī→yí', '>个 gè→ge', '一百 yìbǎi', '>一 yī→yì', '>百 bǎi']);
});

// An example sentence as entries keep them, and the texts of an entry's sentences.
const ex = (text, pinyin = '', meaning = '', unsure = false) => ({ text, pinyin, meaning, unsure });
const texts = e => (e.examples || []).map(s => s.text);

test('the example sentences prompt lists the words that need sentences, once each, with how many', () => {
  const list = [
    entry('女朋友', 'nǚ péngyou', 'girlfriend', { examples: [ex('我有一个女朋友。')] }),
    entry('女', 'nǚ', '', { depth: 1 }),        // a line under a word: not asked
    entry('哪', 'nǎ'),
    entry('你好！', 'Ní hǎo!'),                 // a sentence: not asked
    entry('国'),
    entry('哪', 'nǎ'),                          // asked once
    entry('女朋友'),                            // a grey repeat: the printed 女朋友 counts
  ];
  const prompt = 'Level {LEVEL}, {MIN}–{MAX} boxes.\nTHE LIST:\n';
  const values = { LEVEL: 'HSK 2', MIN: 6, MAX: 11 };
  // One sentence per phrase: 女朋友 has one already.
  assert.equal(examplePrompt(prompt, list, 1, values), 'Level HSK 2, 6–11 boxes.\nTHE LIST:\n哪 (1)\n国 (1)\n');
  // Three per phrase: each word asks only for the sentences it still needs.
  assert.equal(examplePrompt(prompt, list, 3, values), 'Level HSK 2, 6–11 boxes.\nTHE LIST:\n女朋友 (2)\n哪 (3)\n国 (3)\n');
  assert.deepEqual([...sentencesNeeded(list, 2)], [['女朋友', 1], ['哪', 2], ['国', 2]]);
  assert.equal(examplePrompt(prompt, list.filter(e => !['哪', '国'].includes(e.word)), 1, values), '');
  // A word counts where it is printed: here the first 友 (printed) has none, although the grey
  // 友 under 朋友 has one.
  const printed = [entry('友'), entry('朋友', '', '', { examples: [ex('他是我的朋友。')] }), entry('友', '', '', { depth: 1, examples: [ex('他是我的朋友。')] })];
  assert.equal(examplePrompt('{LEVEL}\n', printed, 1, { LEVEL: 'HSK 1' }), 'HSK 1\n友 (1)\n');
});

test('filling in example sentences: up to the chosen number, never replacing or doubling one', () => {
  const list = [
    entry('猫', 'māo', 'cat'),
    entry('狗', 'gǒu', 'dog', { examples: [ex('我有一只狗。')] }),
    entry('鱼'),
    entry('猫', '', '', { depth: 1 }),
  ];
  const reply = readText([
    '猫', '= 我喜欢猫。 | Wó xǐhuan māo. | I like cats. ?', '= 这只猫很小。 | Zhè zhī māo hěn xiǎo. | This cat is small.',
    '狗', '= 狗很好。 | Gǒu hén hǎo. | Dogs are nice.', '= 我有一只狗。 | Wó yǒu yì zhī gǒu. | I have a dog.',
    '鱼 | yú | fish', '= 我不吃鱼。 | Wǒ bù chī yú. | I do not eat fish.',
  ].join('\n')).entries;
  assert.ok(allInList(list, reply));
  // One sentence per phrase: 猫 gets the first; 狗 keeps its own, which gets its pinyin and English.
  const one = fillIn(list, reply, 1);
  const [cat, dog, fish, part] = one.entries;
  assert.deepEqual(texts(cat), ['我喜欢猫。']);
  assert.deepEqual([cat.examples[0].pinyin, cat.examples[0].unsure, cat.unsure], ['Wó xǐhuan māo.', true, false]);
  assert.deepEqual(dog.examples, [ex('我有一只狗。', 'Wó yǒu yì zhī gǒu.', 'I have a dog.')]);
  assert.deepEqual([fish.pinyin, fish.meaning, texts(fish)], ['yú', 'fish', ['我不吃鱼。']]);
  assert.deepEqual(texts(part), ['我喜欢猫。']);   // every 猫 gets it
  // updated: 猫 twice, 狗, 鱼; filled: 鱼; new sentences for the words 猫 and 鱼; completed: 狗.
  assert.deepEqual([one.updated, one.filled, one.examples, one.sentences, one.completed], [4, 1, 2, 2, 1]);
  assert.equal(list[0].examples, undefined);                // the list itself is unchanged
  assert.deepEqual(list[1].examples, [ex('我有一只狗。')]);
  // Three per phrase: 猫 gets both; 狗 gets 狗很好。 after its own.
  const three = fillIn(list, reply, 3);
  assert.deepEqual(texts(three.entries[0]), ['我喜欢猫。', '这只猫很小。']);
  assert.deepEqual(texts(three.entries[1]), ['我有一只狗。', '狗很好。']);
  assert.equal(three.sentences, 4);   // 2 for 猫 (counted once, although two entries got them), 1 for 狗, 1 for 鱼
});

test('example sentences longer than 30 boxes are not taken in, each on its own', () => {
  assert.deepEqual([EXAMPLE_MAX_BOXES, SHORT_EXAMPLE_BOXES, MOST_EXAMPLES], [30, 12, 3]);
  const thirty = '我们明天下午三点在学校门口见面，然后一起去图书馆看书，好吗？';
  const thirtyOne = '我昨天晚上和几个老朋友一起去饭馆吃饭了，我们聊了三个多小时呢。';
  assert.deepEqual([[...thirty].length, [...thirtyOne].length], [EXAMPLE_MAX_BOXES, EXAMPLE_MAX_BOXES + 1]);
  // Longer than a short sentence (12 boxes): still taken in (it is printed on the sentence sheet).
  const thirteen = '我昨天晚上去朋友家吃饭了。';
  assert.equal([...thirteen].length, SHORT_EXAMPLE_BOXES + 1);
  const list = [
    entry('见面', '', '', { examples: [ex(thirty)] }),
    entry('吃饭', '', '', { examples: [ex(thirtyOne, 'x', 'y', true), ex(thirteen)] }),
    entry('吃饭', '', '', { depth: 1, examples: [ex(thirtyOne)] }),
    entry('朋友'),
  ];
  const { entries, dropped, count } = dropLongExamples(list);
  assert.deepEqual([dropped, count], [['吃饭'], 2]);    // each word once; two sentences taken out
  assert.equal(entries[0], list[0]);                    // 30 boxes: kept, unchanged
  assert.deepEqual(texts(entries[1]), [thirteen]);      // its 13-box sentence stays
  assert.deepEqual(texts(entries[2]), []);
  assert.equal(entries[3], list[3]);
  assert.deepEqual(texts(list[1]), [thirtyOne, thirteen]);   // the list itself is unchanged
});

test('a reply that only repeats the example sentences prompt\'s format example is noticed', () => {
  const echo = readText('猫\n= 我喜欢猫。 | Wó xǐhuan māo. | I like cats.\n下雨\n= 今天下雨了。 | Jīntiān xià yǔ le. | It is raining today.').entries;
  assert.equal(isExamplePromptExample(echo, [entry('女朋友')]), true);
  assert.equal(allInList([entry('女朋友')], echo), false);
  assert.equal(isExamplePromptExample(echo, [entry('猫')]), false);   // a list with 猫: a real reply
});

test('prompts/examples.txt: the app fills in its numbers; its format example is EXAMPLE_PROMPT_EXAMPLE and not in the samples', () => {
  const prompt = fs.readFileSync(path.join(ROOT, 'prompts', 'examples.txt'), 'utf8');
  for (const key of ['{LEVEL}', '{LENGTH}', '{LENGTH_CHECK}', '{ROW}', '{WORDS}']) assert.ok(prompt.includes(key), key);
  assert.ok(prompt.trimEnd().endsWith('THE LIST:'));
  assert.equal(readText(prompt).echoedExample, true);   // pasting the prompt itself back is noticed
  const block = prompt.slice(prompt.indexOf('FORMAT EXAMPLE'), prompt.indexOf('THE LIST:')).split('\n').slice(1).join('\n');
  const entries = readText(block).entries;
  assert.deepEqual(entries.map(e => e.word), EXAMPLE_PROMPT_EXAMPLE);
  assert.deepEqual(entries.map(e => e.examples.length), [1, 2]);   // the first word asked for 1, the second for 2
  for (const e of entries) {
    for (const s of e.examples) {
      assert.ok([...s.text].length <= SHORT_EXAMPLE_BOXES && s.text.includes(e.word), s.text);
      assert.equal(countSyllables(s.pinyin), [...chineseChars(s.text)].length, s.pinyin);
      assert.ok(s.meaning);
    }
  }
  assert.equal(isExamplePromptExample(entries, [entry('女朋友')]), true);
  // "Copy AI prompt: example sentences" fills in every number and adds the words that need sentences.
  const copied = examplePrompt(prompt, [entry('哪', 'nǎ'), entry('国')], 2,
    { ...lineValues(10, 1), LEVEL: 'HSK 3', ROW: 18 });
  assert.ok(!/\{[A-Z_]+\}/.test(copied), 'no placeholder is left');
  assert.ok(copied.includes('HSK 3') && copied.includes('8 to 17 boxes') && copied.includes('rows of 18 boxes'), copied);
  assert.ok(copied.endsWith('THE LIST:\n哪 (2)\n国 (2)\n'), copied.slice(-40));
  const key = fs.readFileSync(path.join(ROOT, 'tests', 'fixtures', 'sample_key.txt'), 'utf8');
  for (const ch of EXAMPLE_PROMPT_EXAMPLE.join('')) {
    assert.equal(key.includes(ch), false, ch);
    for (const word of ['女朋友', '哪', '国', '她', '喂', '姐姐', '工作', '还', '忙', '吗']) assert.equal(word.includes(ch), false, ch);
  }
});

test('upgradeEntries: a list kept by an older version gets its sentences in `examples`; copies of a word fold into it', () => {
  const stored = [
    { word: '熊猫', depth: 0, pinyin: 'xióngmāo', example: '熊猫在吃竹子。', examplePinyin: 'Xióngmāo zài chī zhúzi.', exampleMeaning: 'The panda is eating bamboo.', exampleUnsure: false },
    { word: '熊猫', depth: 1, pinyin: 'xióngmāo', example: '你见过熊猫吗？', examplePinyin: '', exampleMeaning: '', exampleUnsure: true },
    { word: '熊猫', depth: 2, pinyin: 'xióngmāo', example: '我们去看熊猫吧！' },
    { word: '姐姐', depth: 0 },
    { word: '姐', depth: 1 },
    { word: '姐', depth: 1, example: '' },
  ];
  const out = upgradeEntries(stored);
  // The copies of 熊猫 (its 2nd and 3rd sentence) fold into it; 姐 twice under 姐姐 is real.
  assert.deepEqual(out.map(e => `${'>'.repeat(e.depth)}${e.word}`), ['熊猫', '姐姐', '>姐', '>姐']);
  assert.deepEqual(out[0].examples, [
    ex('熊猫在吃竹子。', 'Xióngmāo zài chī zhúzi.', 'The panda is eating bamboo.'),
    ex('你见过熊猫吗？', '', '', true),
    ex('我们去看熊猫吧！'),
  ]);
  assert.ok(out.every(e => !('example' in e) && !('exampleUnsure' in e)));
  assert.equal(out[1].examples, undefined);      // no sentence: nothing added
  assert.equal(stored[0].examples, undefined);   // the old list is not changed
  assert.deepEqual(upgradeEntries(out), out);    // a list in the new form stays the same
});

test('pinyin check of a sentence: an r-ending (儿) may share a syllable anywhere, a missing syllable is still caught', () => {
  const fits = (pinyin, text) => sentencePinyinFits(pinyin, chineseChars(text));
  assert.ok(fits('Zhèr shì wǒ jiā.', '这儿是我家。'));
  assert.ok(fits('Wǒ huì shuō yìdiǎnr Hànyǔ.', '我会说一点儿汉语。'));
  assert.ok(fits('Nǎr yǒu shāngdiàn?', '哪儿有商店？'));
  assert.ok(fits('Nǐ jiā zài nǎr?', '你家在哪儿？'));
  assert.ok(fits('Wó yǒu yí ge nǚ péngyou.', '我有一个女朋友。'));
  assert.ok(!fits('Zhèr shì jiā.', '这儿是我家。'), 'a missing syllable');
  assert.ok(!fits('Wǒ yǒu yí ge péngyou.', '我有一个女朋友。'), 'a missing syllable, no 儿');
  assert.ok(!fits('Wǒ shì wǒ de jiā.', '我是家。'), 'too many syllables');
  // The word check alone does not allow 儿 in the middle; it still wants all other syllables.
  assert.ok(!pinyinFits('Zhèr shì wǒ jiā.', '这儿是我家'));
  assert.ok(pinyinFits('péngyou', '朋友') && !pinyinFits('péng', '朋友'));
});

// ---------------------------------------------------------------------------------------
// A length for each example sentence (short, medium, long) and "Print example 1, 2, 3"
// ---------------------------------------------------------------------------------------

test('a length for each example sentence: short up to 12 boxes, medium 13–20, long 21–30, by place', () => {
  assert.deepEqual(cleanLengths(undefined), ['short', 'medium', 'long']);
  assert.deepEqual(cleanLengths(['long', 'oops']), ['long', 'medium', 'long']);
  assert.equal(lengthAt(['short', 'medium', 'long'], 0), 'short');
  assert.equal(lengthAt(['short', 'medium', 'long'], 2), 'long');
  assert.equal(lengthAt(['short', 'medium', 'long'], 5), 'long');   // past the third: the third's
  const boxes = n => '我'.repeat(n - 1) + '。';
  assert.equal(lengthProblem(boxes(12), 'short'), '');
  assert.equal(lengthProblem(boxes(13), 'short'), '13 boxes; a short sentence has up to 12');
  assert.equal(lengthProblem(boxes(13), 'medium'), '');
  assert.equal(lengthProblem(boxes(20), 'medium'), '');
  assert.equal(lengthProblem(boxes(21), 'medium'), '21 boxes; a medium sentence has 13\u201320');
  assert.equal(lengthProblem(boxes(30), 'long'), '');
  assert.equal(lengthProblem(boxes(31), 'long'), '31 boxes; a long sentence has 21\u201330');
});

test('the prompt asks each place for its own length; the list names the lengths still needed', () => {
  const values = lengthValues(['short', 'medium', 'long'], 3, true);
  assert.ok(values.LENGTH.includes('sentence 1 short (6 to 11 boxes), sentence 2 medium (14 to 19 boxes), sentence 3 long (22 to 29 boxes)'), values.LENGTH);
  assert.ok(values.LENGTH.includes('猫 (2: medium, long)'));
  assert.equal(values.WORDS, 20);
  // One sentence a word: only the first length.
  assert.equal(lengthValues(['long', 'short', 'short'], 1).LENGTH, 'Each sentence is long: 22 to 29 boxes, never more than 30.');
  assert.equal(lengthValues(['short', 'medium', 'long'], 1).WORDS, 10);
  // My pages has no numbers in brackets.
  assert.ok(!lengthValues(['short', 'medium', 'long'], 3).LENGTH.includes('brackets'));
  // The list: a word with one sentence already needs places 2 and 3.
  const prompt = 'Lengths: {LENGTH}\nCheck: {LENGTH_CHECK}\nTHE LIST:\n';
  const list = [entry('哪', 'nǎ', 'which', { examples: [{ text: '你住哪儿？', pinyin: '', meaning: '' }] }), entry('国')];
  const copied = examplePrompt(prompt, list, 3, lengthValues(['short', 'medium', 'long'], 3, true), ['short', 'medium', 'long']);
  assert.ok(copied.endsWith('THE LIST:\n哪 (2: medium, long)\n国 (3: short, medium, long)\n'), copied.slice(-60));
  assert.ok(!/\{[A-Z_]+\}/.test(copied));
  // Every sentence on 1 or 2 lines: the numbers alone, as before.
  assert.ok(examplePrompt(prompt, list, 3, lineValues(15, 1)).endsWith('哪 (2)\n国 (3)\n'));
  assert.equal(lineValues(15, 1).LENGTH,
    'Each sentence has 6 to 11 boxes, never more than 12: a longer one puts a box or two on an extra row and wastes paper.');
});

test('a reply\'s sentence that is not of its place\'s length is not taken in; the places start after the word\'s own', () => {
  const reply = [
    entry('猫', '', '', { examples: [{ text: '我喜欢猫。' }, { text: '我家的猫每天晚上都睡在我的床上。' }, { text: '猫。' }] }),
    entry('狗', '', '', { examples: [{ text: '我家有一只小狗，它每天早上都跟我一起去公园跑步。' }] }),
  ];
  // 猫 has none yet (places 1–3: short, medium, long); 狗 has two (its new one is place 3: long).
  const result = dropOffLengthExamples(reply, ['short', 'medium', 'long'], word => (word === '狗' ? 2 : 0));
  assert.deepEqual(result.entries[0].examples.map(e => e.text), ['我喜欢猫。', '我家的猫每天晚上都睡在我的床上。']);
  assert.deepEqual(result.entries[1].examples.map(e => e.text), ['我家有一只小狗，它每天早上都跟我一起去公园跑步。']);
  assert.deepEqual([result.count, result.dropped], [1, ['猫']]);
});

test('Print example sentence 1, 2, 3: every word prints the places that are ticked; a word with fewer keeps what it has', () => {
  const list = [
    entry('猫', '', '', { examples: [{ text: '我喜欢猫。' }, { text: '猫很可爱。', print: false }, { text: '你有猫吗？' }] }),
    entry('狗', '', '', { examples: [{ text: '我有狗。' }] }),
    entry('国'),
  ];
  const result = printByPlace(list, [true, true, false]);
  assert.deepEqual(result.entries[0].examples.map(e => e.print !== false), [true, true, false]);
  assert.deepEqual(result.entries[1].examples.map(e => e.print !== false), [true]);
  assert.equal(result.entries[2], list[2]);   // no sentences: unchanged
  assert.deepEqual([result.printed, result.total], [3, 4]);
  // A ticked sentence has no `print` field (as a sentence that was never unticked).
  assert.equal('print' in result.entries[0].examples[1], false);
  // The old list is not changed.
  assert.equal(list[0].examples[1].print, false);
  assert.deepEqual(printByPlace(list, [false, false, false]).printed, 0);
});
