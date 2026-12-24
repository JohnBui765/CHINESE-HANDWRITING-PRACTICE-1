// Tests for js/passage.js, tab 3 · Passage 稿纸 (run: node --test tests/passage.test.js).
// The spec is docs/passage-tab.md; the numbers in the test names are its sections.
// The PDF checks use tools/check_pdf.py (PyMuPDF) and are skipped without it; set HANZI_PYTHON
// to choose the Python program.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  readPassage, toPassageText, passagePrompt, isPassageExample, alignPinyin, pinyinComplete, passageRows, layoutPassage,
  passageStats, passageGeometry, passageChecks, PASSAGE_PROMPT_EXAMPLE, PASSAGE_BOXES, NO_START, NO_END,
} from '../js/passage.js';
import { MM, PAGE_HEIGHT } from '../js/layout.js';
import { drawSheet } from '../js/draw.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'output');
fs.mkdirSync(OUT, { recursive: true });
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const fonts = {
  kai: fs.readFileSync(path.join(ROOT, 'fonts', 'ukai-cn.ttf')),
  print: fs.readFileSync(path.join(ROOT, 'fonts', 'noto-sans-sc.ttf')),
};

const PYTHON = process.env.HANZI_PYTHON || 'python3';
let HAVE_PYMUPDF = true;
try {
  execFileSync(PYTHON, ['-c', 'import pymupdf'], { stdio: 'ignore' });
} catch {
  HAVE_PYMUPDF = false;
}
const check = (file, option) => JSON.parse(execFileSync(PYTHON, [path.join(ROOT, 'tools', 'check_pdf.py'), file, option],
  { encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024 }));
const pdfTest = (name, fn) => test(name, { skip: !HAVE_PYMUPDF && 'PyMuPDF not available' }, fn);

// A passage of our own (not the prompts' example): 〇, a joined 。, a joined 。”, 、, ：“, ……
const REPLY = [
  'Here is your passage:',
  '```',
  '# 我的房间 | Wǒ de fángjiān | My room',
  '1 | 这是我的房间。 | Zhè shì wǒ de fángjiān. | This is my room.',
  '1 | 我的房间不大，很漂亮。 | Wǒ de fángjiān bú dà, hěn piàoliang. | My room is not big, it is very pretty.',
  '1 | 房间里有一张床、一张桌子和两把椅子。 | Fángjiān li yǒu yì zhāng chuáng, yì zhāng zhuōzi hé liǎng bǎ yǐzi. | In the room there is a bed, a desk and two chairs.',
  '2 | 二〇二六年，妈妈说：“你的房间真干净！” | Èr líng èr liù nián, māma shuō: “Nǐ de fángjiān zhēn gānjìng!” | In 2026, Mum said: "Your room is really clean!"',
  '2 | 我很高兴，我在那儿看书……我也在这儿写字。 | Wǒ hěn gāoxìng, wǒ zài nàr kàn shū… wǒ yě zài zhèr xiě zì. | I am very happy, I read there... I also write here.',
  '3 | 我和妈妈每天早上一起去公园里走路。 | Wǒ hé māma měi tiān zǎoshang yìqǐ qù gōngyuán li zǒu lù. | Mum and I walk in the park every morning.',
  '4 | 他对我说：“我们今天去外边玩儿吧。” | Tā duì wǒ shuō: “Wǒmen jīntiān qù wàibian wánr ba.” | He said to me: "Let\'s go out and play today."',
  '# total: 7',
  '```',
  'I hope this helps!',
].join('\n');

// A passage of n sentences of `text` each, one paragraph each.
const passageOf = (texts, title = null) => ({
  name: 'Test', title, sentences: texts.map((text, i) => ({ paragraph: i + 1, text, pinyin: '', meaning: '', unsure: false, dropped: [] })),
});

describe('§7 reading a passage', () => {
  test('the prompts\u2019 example is read exactly, and is recognised as the example', () => {
    const text = read('prompts/passage-write.txt');
    const block = text.slice(text.indexOf('```'), text.lastIndexOf('```') + 3);
    const r = readPassage(block, 'f');
    assert.deepEqual(r.title, PASSAGE_PROMPT_EXAMPLE.title);
    assert.deepEqual(r.sentences.map(({ paragraph, text, pinyin, meaning }) => ({ paragraph, text, pinyin, meaning })), PASSAGE_PROMPT_EXAMPLE.sentences);
    assert.equal(r.total, 3);
    assert.equal(r.echoedExample, true);
    assert.equal(isPassageExample(r), true);
  });

  test('a real reply: code fence with text around it, title, paragraphs, total', () => {
    const r = readPassage(REPLY, 'file');
    assert.equal(r.name, '我的房间');
    assert.deepEqual(r.title, { text: '我的房间', pinyin: 'Wǒ de fángjiān', meaning: 'My room' });
    assert.deepEqual(r.sentences.map(s => s.paragraph), [1, 1, 1, 2, 2, 3, 4]);
    assert.equal(r.sentences[3].text, '二〇二六年，妈妈说：“你的房间真干净！”', '〇 is kept');
    assert.deepEqual(r.sentences[3].dropped, []);
    assert.equal(r.total, 7);
    assert.deepEqual(r.notices, []);
    assert.equal(r.echoedExample, false);
    assert.equal(r.plain, false);
  });

  test('full-width ｜, numbering, missing columns, " ?" and a wrong total', () => {
    const r = readPassage('# 我的家\n1. 1 ｜ 我家有三口人。 ｜ Wǒ jiā yǒu sān kǒu rén. ｜ There are three of us. ?\n2. 1 | 我爱我家。\n3. 2 | 你好吗？ | Nǐ hǎo ma?\n# total: 5');
    assert.deepEqual(r.sentences.map(s => [s.paragraph, s.text, s.pinyin, s.meaning, s.unsure]), [
      [1, '我家有三口人。', 'Wǒ jiā yǒu sān kǒu rén.', 'There are three of us.', true],
      [1, '我爱我家。', '', '', false],
      [2, '你好吗？', 'Nǐ hǎo ma?', '', false],
    ]);
    assert.ok(r.notices.some(n => n.includes('5') && n.includes('3')), r.notices.join());
    // Missing columns are warnings.
    const checks = passageChecks(r, { columns: 18 });
    assert.ok(checks.sentences[0].warnings.some(w => w.includes('not sure')));
    assert.ok(checks.sentences[1].warnings.some(w => w.includes('No pinyin and no English')));
    assert.ok(checks.sentences[2].warnings.some(w => w.includes('No English')));
  });

  test('# continue from paragraph N, and # nothing to copy', () => {
    const r = readPassage('# 课文 | Kèwén | Text\n1 | 你好！ | Nǐ hǎo! | Hello!\n# continue from paragraph 2');
    assert.equal(r.continueFrom, 2);
    const done = readPassage('# 课文\n1 | 你好！\n# continue from paragraph 2\n2 | 再见！\n# total: 2');
    assert.equal(done.continueFrom, null, 'a later total ends the answer');
    assert.equal(readPassage('# nothing to copy: the photo has no Chinese text').nothing, 'the photo has no Chinese text');
  });

  test('a pasted-back prompt is only the example', () => {
    for (const file of ['prompts/passage-write.txt', 'prompts/passage-copy.txt']) {
      assert.equal(readPassage(read(file)).echoedExample, true, file);
    }
  });

  test('plain text: paragraphs cut into sentences; a short first line is the title', () => {
    const r = readPassage('我的猫\n我有一只猫。它很小！\n\n它喜欢睡觉。', 'notes');
    assert.equal(r.plain, true);
    assert.equal(r.title.text, '我的猫');
    assert.deepEqual(r.sentences.map(s => [s.paragraph, s.text]), [[1, '我有一只猫。'], [1, '它很小！'], [2, '它喜欢睡觉。']]);
    const untitled = readPassage('我有一只猫。\n它喜欢睡觉。', 'notes');
    assert.equal(untitled.title, null);
    assert.equal(untitled.name, 'notes');
    assert.equal(untitled.sentences.length, 2);
  });

  test('a tab-1 reply is a word list (one row per line); a second title is a second passage', () => {
    const list = readPassage('1 | 你好 | nǐ hǎo | hello\n1 | 老师 | lǎoshī | teacher\n2 | 学生 | xuésheng | student');
    assert.equal(list.fromWordList, true);
    assert.deepEqual(list.sentences.map(s => [s.paragraph, s.text, s.pinyin, s.meaning]),
      [[1, '你好', 'nǐ hǎo', 'hello'], [2, '老师', 'lǎoshī', 'teacher'], [3, '学生', 'xuésheng', 'student']]);
    assert.equal(readPassage(REPLY).wordList, false);
    const r = readPassage('# 第一课\n1 | 你好！\n# 第二课\n1 | 再见！');
    assert.deepEqual(r.sentences.map(s => s.text), ['你好！']);
    assert.ok(r.notices.some(n => n.includes('only the first passage')));
    assert.equal(readPassage('# Lesson 1\n1 | 你好！').title, null, 'a # line without Chinese is only a name');
    assert.equal(readPassage('# Lesson 1\n1 | 你好！').name, 'Lesson 1');
  });

  test('a word list, the second way: every line its own row with its own pinyin (Bài 12)', () => {
    const r = readPassage(read('tests/fixtures/bai12_wordlist.txt'), 'Bai_12');
    assert.equal(r.fromWordList, true);
    assert.equal(r.plain, false);
    assert.equal(r.name, 'Bài 12');
    assert.equal(r.title, null, 'a word list\u2019s "#" line is its name, not a title');
    assert.equal(r.sentences.length, 73, 'every line with Chinese, repeats kept');
    assert.ok(r.notices.some(n => n.includes('73 line(s)')));
    assert.deepEqual(r.sentences.slice(0, 5).map(s => [s.paragraph, s.kind, s.indent, s.text, s.pinyin, s.meaning]), [
      [1, 'word', 2, '天气', 'tiānqì', 'weather'],
      [2, 'example', 4, '今天天气怎么样？冷吗？', 'Jīntiān tiānqì zěnmeyàng? Lěng ma?', "How's the weather today? Is it cold?"],
      [3, 'part', 4, '天', 'tiān', 'day; sky'],
      [4, 'example', 4, '我们在中国玩了三天。', 'Wǒmen zài Zhōngguó wán le sān tiān.', 'We spent three days in China.'],
      [5, 'part', 4, '气', 'qì', 'air'],
    ]);
    // The English never reaches the boxes ("day; sky" is not 天；).
    assert.ok(r.sentences.every(s => !/[a-z；]/i.test(s.text)));
    // "yǒu → yóu": the pinyin as said; "ér → r": r. Every line's pinyin fits its boxes.
    const part = word => r.sentences.find(s => s.kind === 'part' && s.text === word).pinyin;
    assert.equal(part('有'), 'yóu');
    assert.equal(part('儿'), 'r');
    assert.equal(part('得'), 'de');
    assert.ok(r.sentences.every(s => pinyinComplete(s.text, s.pinyin)), 'pinyin aligns on every line');
    assert.deepEqual(alignPinyin('有点儿', 'yǒudiǎnr'), ['yǒu', 'diǎn', 'r']);
    assert.deepEqual(alignPinyin('儿', 'r'), ['r']);
    // Each line starts a row: 2 indent boxes for a word, 4 for its sentences and parts.
    const show = row => row.cells.map(c => (c.kind === 'indent' ? '▒' : c.ch || '·')).join('');
    assert.deepEqual(passageRows(r, 18).slice(0, 3).map(show), [
      '▒▒天气··············', '▒▒▒▒今天天气怎么样？冷吗？···', '▒▒▒▒天·············',
    ]);
    // Saved and read again: the same rows (written back in the word-list format).
    const text = toPassageText(r);
    assert.ok(text.startsWith('# Bài 12\n天气 | tiānqì | weather\n= 今天天气怎么样？冷吗？ |'));
    assert.deepEqual(readPassage(text).sentences, r.sentences);
    // The PDF: the 写拼音 page and the answer key are made.
    const layout = layoutPassage(r, { box: 10, colour: 'colour', parts: { practice: true, key: true } });
    assert.ok(layout.pages.length >= 3);
  });

  test('word lists: parts of speech, " ?", fences, ">>" parts; passages and plain text are not word lists', () => {
    const lesson = '# 第一课\n猫 | māo | n. | cat\n= 我有一只猫。 | Wǒ yǒu yì zhī māo. | I have a cat. ?\n' +
      '下雨 | xiàyǔ | v. | to rain\n> 下 | xià | to fall\n>> 下 | xià\n=> 不是 | not a line\n# 第二课\n好 | hǎo | adj.\n# total: 3';
    const r = readPassage(lesson, 'x');
    assert.equal(r.fromWordList, true);
    assert.equal(r.name, '第一课', 'the first "#" line; a second one is not a second passage');
    assert.equal(r.total, null, 'a word list\u2019s total counts words, not lines');
    assert.deepEqual(r.sentences.map(s => [s.paragraph, s.kind, s.text, s.meaning, s.unsure]), [
      [1, 'word', '猫', 'cat', false], [2, 'example', '我有一只猫。', 'I have a cat.', true],
      [3, 'word', '下雨', 'to rain', false], [4, 'part', '下', 'to fall', false], [5, 'part', '下', '', false],
      [6, 'word', '好', '', false],
    ]);
    // The worksheet reply format (page numbers), in a code fence with text around it.
    const reply = 'Here you are:\n```\n# Bài 9\n1 | 你好 | nǐ hǎo | - | hello\n> 你 | nǐ → ní | you\n' +
      '2 | 我买一本书。 | Wó mǎi yì běn shū. | I buy a book.\n> 我 | wǒ → wó | pron. | I\n# total: 2\n```\nDone.';
    const rr = readPassage(reply, 'x');
    assert.equal(rr.name, 'Bài 9');
    assert.deepEqual(rr.sentences.map(s => [s.kind, s.text, s.pinyin, s.meaning]), [
      ['word', '你好', 'nǐ hǎo', 'hello'], ['part', '你', 'ní', 'you'],
      ['word', '我买一本书。', 'Wó mǎi yì běn shū.', 'I buy a book.'], ['part', '我', 'wó', 'I'],
    ]);
    // A passage and plain text are read the first way, as before.
    assert.equal(readPassage(REPLY).fromWordList, false);
    assert.equal(readPassage('我有一只猫。\n= 它很小。').fromWordList, false, 'no "|": plain text');
    assert.equal(readPassage('猫\n狗\n鱼').fromWordList, false, 'a column of bare words is plain text');
  });

  test('characters that are not printed are listed; ASCII quotes, a lone … and a final ： are handled', () => {
    const r = readPassage('1 | 我有2个a苹果（大的）·好吗 | x\n2 | 他说:"你好..." | y\n3 | 他说： | z\n4 | 等一下— | w');
    assert.equal(r.sentences[0].text, '我有个苹果大的好吗');
    assert.deepEqual(r.sentences[0].dropped, ['2', 'a', '(', ')', '·'], 'NFKC turns （ into (');
    assert.ok(r.notices.some(n => n.startsWith('Not printed') && n.includes('2 a ( ) ·')));
    assert.equal(r.sentences[1].text, '他说：“你好……”');
    assert.equal(r.sentences[2].text, '他说：', 'a passage sentence may end with ：');
    assert.equal(r.sentences[3].text, '等一下——');
    assert.ok(passageChecks(r, { columns: 18 }).sentences[0].warnings.some(w => w === 'Not printed: 2 a ( ) ·'));
  });

  test('the title loses its full stop, with a notice', () => {
    const r = readPassage('# 我的家。 | Wǒ de jiā. | My home.\n1 | 我爱我家。 | Wǒ ài wǒ jiā. | I love my home.');
    assert.equal(r.title.text, '我的家');
    assert.ok(r.notices.some(n => n.includes('full stop')));
  });

  test('toPassageText round trip', () => {
    const r = readPassage(REPLY, 'file');
    const again = readPassage(toPassageText(r), 'file');
    assert.equal(again.name, r.name);
    assert.deepEqual(again.title, r.title);
    assert.deepEqual(again.sentences, r.sentences);
    const unsure = readPassage('# 家 | jiā | home\n1 | 我爱我家。 | Wǒ ài wǒ jiā. | I love my home. ?');
    assert.equal(readPassage(toPassageText(unsure)).sentences[0].unsure, true);
    const plain = readPassage('我有一只猫。\n它喜欢睡觉。');
    const back = readPassage(toPassageText(plain));
    assert.deepEqual(back.sentences.map(s => s.text), plain.sentences.map(s => s.text));
    assert.equal(back.plain, true, 'no pinyin and no English: still plain');
  });
});

describe('§6 the prompts', () => {
  const files = ['prompts/passage-write.txt', 'prompts/passage-copy.txt'];
  const section = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to));

  test('both have the FORMAT EXAMPLE mark, the same TONE MARKS, OUTPUT and CHECK sections, and the example', () => {
    const [write, copy] = files.map(read);
    for (const text of [write, copy]) {
      assert.ok(text.includes('FORMAT EXAMPLE (made-up, not the answer)'));
      for (const rule of ['a. Each syllable with its dictionary tone.', 'c. 不 bù → bú before a 4th tone', 'f. 不 and 一 are neutral in doubled forms', 'g. No other tone changes.']) {
        assert.ok(text.includes(rule), rule);
      }
    }
    assert.equal(section(write, 'TONE MARKS (', 'FORMAT EXAMPLE'), section(copy, 'TONE MARKS (', 'FORMAT EXAMPLE'));
    assert.equal(write.slice(write.indexOf('FORMAT EXAMPLE')), copy.slice(copy.indexOf('FORMAT EXAMPLE')));
  });

  test('the write prompt gets every placeholder filled in', () => {
    const text = read('prompts/passage-write.txt');
    for (const placeholder of ['{LEVEL}', '{MIN}', '{MAX}', '{PARAGRAPHS}', '{TOPIC}']) assert.ok(text.includes(placeholder), placeholder);
    const filled = passagePrompt(text, { level: 2, length: 150, topic: '我的房间' });
    assert.doesNotMatch(filled, /\{[A-Z]+\}/);
    assert.ok(filled.includes('at HSK 2') && filled.includes('135 to 165 boxes') && filled.includes('3 paragraphs') && filled.includes('Topic: 我的房间.'));
    assert.ok(passagePrompt(text, { level: 1, length: 100, topic: '' }).includes('2 paragraphs'));
    assert.ok(passagePrompt(text, { level: 1, length: 200, topic: '' }).includes('180 to 220 boxes'));
    assert.ok(passagePrompt(text, { level: 1, length: 300, topic: ' ' }).includes('4 paragraphs'));
    assert.ok(passagePrompt(text, { level: 1, length: 300, topic: '' }).includes('everyday topic'));
    assert.doesNotMatch(read('prompts/passage-copy.txt'), /\{[A-Z]+\}/);
  });

  test('none of the example\u2019s characters is in the samples\u2019 answer key', () => {
    const key = read('tests/fixtures/sample_key.txt');
    const all = PASSAGE_PROMPT_EXAMPLE.title.text + PASSAGE_PROMPT_EXAMPLE.sentences.map(s => s.text).join('');
    for (const ch of all.replace(/[^\u4E00-\u9FFF]/g, '')) assert.equal(key.includes(ch), false, ch);
  });

  test('alignPinyin fits every example sentence and the title', () => {
    assert.ok(pinyinComplete(PASSAGE_PROMPT_EXAMPLE.title.text, PASSAGE_PROMPT_EXAMPLE.title.pinyin));
    for (const s of PASSAGE_PROMPT_EXAMPLE.sentences) assert.ok(pinyinComplete(s.text, s.pinyin), s.text);
  });
});

describe('§8 the line rules', () => {
  const kinds = row => row.cells.map(c => c.kind[0]).join('');
  const chars = row => row.cells.map(c => c.ch || '.').join('');

  test('the title is centred (even and odd lengths); a longer title wraps from box 0', () => {
    const even = passageRows(passageOf([], { text: '我的房间' }), 20);
    assert.equal(even[0].title, true);
    assert.equal(even[0].cells.findIndex(c => c.ch), 8, 'boxes 9–12 of 20, as in the guide');
    assert.equal(passageRows(passageOf([], { text: '我的家' }), 18)[0].cells.findIndex(c => c.ch), 7);
    assert.equal(passageRows(passageOf([], { text: '我的猫' }), 15)[0].cells.findIndex(c => c.ch), 6);
    const long = passageRows(passageOf([], { text: '一二三四五六七八九十一二三四五六七八九十' }), 18);
    assert.equal(long.length, 2);
    assert.equal(long[1].cells.filter(c => c.ch).length, 2);
    assert.ok(passageChecks(passageOf(['好。'], { text: '一二三四五六七八九十一二三四五六七八九十', pinyin: '' }), { columns: 18 })
      .title.warnings.some(w => w.includes('longer than a row')));
  });

  test('each paragraph starts with 2 indent boxes; a paragraph that exactly fills a row', () => {
    const sixteen = '我和妈妈每天早上一起去公园里走路';
    const rows = passageRows(passageOf([sixteen, '好。']), 18);
    assert.equal(rows.length, 2);
    assert.equal(kinds(rows[0]), 'ii' + 'c'.repeat(16));
    assert.equal(kinds(rows[1]), 'iicm' + 'e'.repeat(14));
    // Two sentences of one paragraph run on in one row.
    const one = passageRows({ sentences: [{ paragraph: 1, text: '你好。' }, { paragraph: 1, text: '再见。' }] }, 18);
    assert.equal(one.length, 1);
    assert.equal(chars(one[0]), '..你好。再见。' + '.'.repeat(10));
  });

  test('each NO_START mark at a row end joins the last box; 。” joins as two; a third starts the row', () => {
    const sixteen = '我和妈妈每天早上一起去公园里走路';
    for (const mark of NO_START) {
      const rows = passageRows(passageOf([sixteen + mark + '好']), 18);
      assert.equal(rows.length, 2, mark);
      assert.deepEqual(rows[0].cells[17].joined, [mark], mark);
      assert.equal(rows[1].cells[0].ch, '好', mark);
    }
    const two = passageRows(passageOf([sixteen + '。”好']), 18);
    assert.deepEqual(two[0].cells[17].joined, ['。', '”']);
    const three = passageRows(passageOf([sixteen + '！”。好']), 18);
    assert.deepEqual(three[0].cells[17].joined, ['！', '”']);
    assert.equal(three[1].cells[0].ch, '。', 'only 2 marks join a box');
  });

  test('a mark after a row that ends with a mark joins that mark\u2019s box (owner\u2019s decision)', () => {
    // 14 characters, then …… fills the last two boxes, then 。 joins the second …
    const rows = passageRows(passageOf(['我和妈妈每天早上一起去公园里……。好']), 18);
    assert.equal(rows[0].cells[17].ch, '…');
    assert.deepEqual(rows[0].cells[17].joined, ['。']);
    assert.equal(rows[1].cells[0].ch, '好');
  });

  test('“ ‘ 《 never end a row; …… and —— are never split', () => {
    const fifteen = '我和妈妈每天早上一起去公园里走';
    for (const mark of NO_END) {
      const rows = passageRows(passageOf([fifteen + mark + '你好']), 18);
      assert.equal(rows[0].cells[17].kind, 'empty', mark);
      assert.equal(rows[1].cells[0].ch, mark, mark);
    }
    for (const pair of ['……', '——']) {
      const rows = passageRows(passageOf([fifteen + pair + '好']), 18);
      assert.equal(rows[0].cells[17].kind, 'empty', pair);
      assert.equal(rows[1].cells[0].ch + rows[1].cells[1].ch, pair, pair);
    }
  });

  test('the text flows from page to page; the practice part fills every page with rows', () => {
    const long = Array.from({ length: 30 }, () => '我和妈妈每天早上一起去公园里走路。');
    const passage = { name: 'Long', title: { text: '长文', pinyin: '', meaning: '' }, sentences: long.map(text => ({ paragraph: 1, text, pinyin: '', meaning: '' })) };
    const rows = passageRows(passage, 18);
    assert.equal(rows.filter(r => r.title).length, 1);
    assert.equal(rows[0].title, true, 'the title row is the first row of the first page');
    const layout = layoutPassage(passage, { box: 10, parts: { practice: true, key: false } });
    assert.equal(layout.pages.length, Math.ceil(rows.length / 16));
    for (const page of layout.pages) assert.equal(page.grid.length, 16 * (2 + 19), 'every page shows all its 16 rows');
    const stats = passageStats(passage, { box: 10, parts: { practice: true, key: true } });
    assert.equal(stats.boxes, 30 * 17);
    assert.equal(stats.rows, rows.length);
    assert.equal(stats.pages.practice, layout.pages.length);
  });
});

describe('§9 geometry', () => {
  test('rows and boxes per page: 16/288, 13/195, 17/340', () => {
    const want = { 10: [16, 18], 12: [13, 15], 8.5: [17, 20] };
    for (const box of PASSAGE_BOXES) {
      const g = passageGeometry(box);
      assert.deepEqual([g.rowsPerPage, g.columns], want[box], `${box} mm`);
      assert.equal(g.rowsPerPage * g.columns, { 10: 288, 12: 195, 8.5: 340 }[box]);
      assert.ok(23 + g.rowsPerPage * g.pitch <= 280, 'no box below 280 mm');
    }
  });

  test('the first pinyin line starts at 23 mm; boxes where §9.2 puts them; no line crosses a pinyin line', () => {
    const passage = readPassage(REPLY);
    for (const box of PASSAGE_BOXES) {
      const g = passageGeometry(box);
      const page = layoutPassage(passage, { box, parts: { practice: true, key: false } }).pages[0];
      const top = mm => PAGE_HEIGHT - mm * MM;
      const ys = page.grid.flatMap(l => [l.y1, l.y2]);
      assert.ok(Math.abs(Math.max(...ys) - top(23 + g.pinyin)) < 1e-6, `${box} mm: first box top`);
      const xs = [...new Set(page.grid.filter(l => l.x1 === l.x2).map(l => l.x1.toFixed(3)))].map(Number).sort((a, b) => a - b);
      assert.equal(xs.length, g.columns + 1);
      assert.ok(Math.abs(xs[0] - g.left * MM) < 1e-3 && Math.abs(xs[xs.length - 1] - (g.left + g.columns * box) * MM) < 1e-3);
      // Every pinyin line (open band above each box row) is free of lines.
      for (let r = 0; r < g.rowsPerPage; r++) {
        const bandTop = top(23 + r * g.pitch);
        const bandBottom = top(23 + r * g.pitch + g.pinyin);
        for (const l of page.grid) {
          const low = Math.min(l.y1, l.y2);
          const high = Math.max(l.y1, l.y2);
          assert.ok(high <= bandBottom + 1e-6 || low >= bandTop - 1e-6, `${box} mm: a line crosses pinyin line ${r + 1}`);
        }
      }
    }
  });

  test('a joined box: its character at 90%, 0.08 box left; joined marks at +0.2 and +0.6 box past the edge', () => {
    const layout = layoutPassage(passageOf(['我和妈妈每天早上一起去公园里走路。”']), { box: 10, parts: { practice: true, key: false } });
    const page = layout.pages[0];
    const box = 10 * MM;
    const right = 195 * MM;
    const lu = page.chars.find(c => c.ch === '路');
    assert.equal(lu.scale, 0.9);
    assert.ok(Math.abs(lu.cx - (right - 0.5 * box - 0.08 * box)) < 1e-6);
    const [stop, quote] = page.chars.filter(c => c.ch === '。' || c.ch === '”');
    assert.ok(Math.abs(stop.cx - (right + 0.2 * box)) < 1e-6 && Math.abs(quote.cx - (right + 0.6 * box)) < 1e-6);
    // The joined box is not shaded; the indent is.
    assert.equal(page.fills.length, 2);
  });
});

describe('§11.2 alignment', () => {
  test('the erhua cases', () => {
    assert.deepEqual(alignPinyin('这儿是我家。', 'Zhèr shì wǒ jiā.'), ['zhè', 'r', 'shì', 'wǒ', 'jiā', '']);
    assert.deepEqual(alignPinyin('我有一点儿累。', 'Wǒ yǒu yìdiǎnr lèi.'), ['wǒ', 'yǒu', 'yì', 'diǎn', 'r', 'lèi', '']);
    assert.deepEqual(alignPinyin('我女儿二十岁。', 'Wǒ nǚ\'ér èrshí suì.'), ['wǒ', 'nǚ', 'ér', 'èr', 'shí', 'suì', '']);
  });

  test('an r-ending at the end of a clause or sentence also gets r (owner\u2019s decision)', () => {
    assert.deepEqual(alignPinyin('他在那儿。', 'Tā zài nàr.'), ['tā', 'zài', 'nà', 'r', '']);
    assert.deepEqual(alignPinyin('你在哪儿？我在这儿。', 'Nǐ zài nǎr? Wǒ zài zhèr.'), ['nǐ', 'zài', 'nǎ', 'r', '', 'wǒ', 'zài', 'zhè', 'r', '']);
    assert.deepEqual(alignPinyin('我女儿。', 'Wǒ nǚ\'ér.'), ['wǒ', 'nǚ', 'ér', '']);
  });

  test('a missing syllable blanks only its clause; marks get no syllable', () => {
    const syllables = alignPinyin('下雨的时候，小猫不去外边。', 'Xià yǔ de shíhou, xiǎo māo qù wàibian.');
    assert.deepEqual(syllables, ['xià', 'yǔ', 'de', 'shí', 'hou', '', null, null, null, null, null, null, '']);
    assert.equal(pinyinComplete('下雨的时候，小猫不去外边。', 'Xià yǔ de shíhou, xiǎo māo qù wàibian.'), false);
    assert.equal(alignPinyin('你好。', ''), null);
    assert.equal(alignPinyin('你好。', 'Nǐ.'), null);
    // The check list says so.
    const r = readPassage('1 | 下雨的时候，小猫不去外边。 | Xià yǔ de shíhou, xiǎo māo qù wàibian. | x');
    assert.ok(passageChecks(r, { columns: 18 }).sentences[0].warnings.some(w => w.includes('leaves that clause blank')));
  });

  test('quotes and 〇 align too', () => {
    const r = readPassage(REPLY);
    for (const s of r.sentences) assert.ok(pinyinComplete(s.text, s.pinyin), s.text);
  });
});

describe('§10 checks', () => {
  const fontChars = new Set(read('data/font-chars.txt').split('\n').filter(Boolean));
  const common = new Set(read('data/common3500.txt').split('\n').filter(Boolean));

  test('red: a character not in the fonts, no Chinese, more than 2,000 boxes; 〇 is common and in the fonts', () => {
    const r = readPassage('1 | 我爱國家。 | x | y\n2 | 今年是二〇二六年。 | Jīnnián shì èr líng èr liù nián. | z');
    const checks = passageChecks(r, { fontChars, common, columns: 18 });
    assert.ok(checks.sentences[0].errors.some(e => e.includes('國')));
    assert.deepEqual(checks.sentences[1].errors, []);
    assert.ok(!checks.sentences[1].warnings.some(w => w.includes('Unusual')), '〇 is not unusual');
    assert.ok(passageChecks(passageOf(['。']), { fontChars, common, columns: 18 }).errors.some(e => e.includes('no Chinese')));
    const long = passageOf(Array.from({ length: 120 }, () => '我和妈妈每天早上一起去公园里走路。'));
    assert.ok(passageChecks(long, { fontChars, common, columns: 18 }).errors.some(e => e.startsWith('Too long')));
  });

  test('orange: an unusual character', () => {
    const r = readPassage('1 | 我看见一只犇。 | x | y');
    assert.ok(passageChecks(r, { fontChars, common, columns: 18 }).sentences[0].warnings.some(w => w.includes('犇')));
  });
});

// ------------------------------------------------------------------------------------------
// §14.6 the PDF
// ------------------------------------------------------------------------------------------

describe('§14.6 the PDF', () => {
  const passage = readPassage(REPLY);
  const build = async (name, options, change = layout => layout) => {
    const layout = change(layoutPassage(passage, options));
    const file = path.join(OUT, name);
    fs.writeFileSync(file, await drawSheet(layout, fonts, passage.name));
    return { file, layout };
  };
  const isGrey = hex => hex === null || (hex.slice(1, 3) === hex.slice(3, 5) && hex.slice(3, 5) === hex.slice(5, 7));
  const near = (a, b, tolerance = 0.6) => Math.abs(a - b) < tolerance;

  pdfTest('both parts, both colour modes, all three box sizes: fonts, title, header, 〇, the key\u2019s pinyin', async () => {
    for (const box of PASSAGE_BOXES) {
      for (const colour of ['colour', 'bw']) {
        const { file, layout } = await build(`passage-${box}-${colour}.pdf`, { box, colour, parts: { practice: true, key: true } });
        const info = check(file, '--json');
        assert.equal(info.pages, layout.pages.length);
        assert.equal(info.title, '我的房间');
        const names = info.fonts.map(f => f.name.split('+').pop());
        assert.ok(names.some(n => n.startsWith('UKaiCN')) && names.some(n => n.startsWith('NotoSansSC')), names.join());
        for (const f of info.fonts) assert.ok(f.embedded && f.bytes < 100_000, `${f.name} is a subset`);
        const text = info.text.join('\n');
        assert.ok(text.includes('写拼音 xiě pīnyīn') && text.includes("答案 dá'àn"), `${box} ${colour}: part labels`);
        assert.ok(text.includes(`Page 1 of ${layout.pages.length}`) && text.includes(`Page ${layout.pages.length} of ${layout.pages.length}`), 'footer page numbers');

        const detail = check(file, '--detail');
        // 〇 in the boxes (handwriting font) and in the key's sentence list (print font).
        const spans = detail.flatMap(p => p.spans);
        assert.ok(spans.some(s => s.text.includes('〇') && s.font.includes('UKaiCN')), '〇 in KaiTi');
        assert.ok(spans.some(s => s.text.includes('二〇二六年') && s.font.includes('NotoSansSC')), '〇 in the list');
        // The key's pinyin: every syllable centred over its box.
        const keyPage = layout.pages.findIndex(p => p.part === 'key');
        const expected = layout.pages[keyPage].texts.filter(t => t.align === 'center');
        const found = detail[keyPage].spans.filter(s => s.text.trim());
        assert.ok(expected.length > 80, String(expected.length));
        for (const t of expected) {
          const match = found.find(s => s.text.trim() === t.text && near((s.bbox[0] + s.bbox[2]) / 2, t.x));
          assert.ok(match, `${box} mm: ${t.text} centred over its box`);
        }
        assert.ok(expected.some(t => t.text === 'r'), 'the r of 那儿 / 这儿');

        if (colour === 'bw') {
          // Every colour of the PDF is a grey.
          for (const page of detail) {
            for (const s of page.spans) assert.ok(isGrey(s.color), `text colour ${s.color}`);
            for (const d of page.drawings) assert.ok(isGrey(d.fill) && isGrey(d.color), `drawing ${d.fill} ${d.color}`);
          }
        } else {
          // The box lines in #c0392b; the two fills on the right boxes.
          const first = detail[0].drawings;
          assert.ok(first.filter(d => d.color).every(d => d.color === '#c0392b'));
          const fills = layout.pages[0].fills;
          for (const f of fills) {
            const want = { x0: f.x, y0: PAGE_HEIGHT - f.y - f.height };
            assert.ok(first.some(d => d.fill === f.color && near(d.rect[0], want.x0) && near(d.rect[1], want.y0)), `fill ${f.color}`);
          }
          const g = passageGeometry(box);
          const rows = passageRows(passage, g.columns);
          const indents = rows.slice(0, g.rowsPerPage).flatMap(r => r.cells).filter(c => c.kind === 'indent').length;
          const marks = rows.slice(0, g.rowsPerPage).flatMap(r => r.cells).filter(c => c.kind === 'mark' && !c.joined.length).length;
          assert.equal(first.filter(d => d.fill === '#fff3c4').length, indents);
          assert.equal(first.filter(d => d.fill === '#dce9f7').length, marks);
        }
      }
    }
  });

  pdfTest('the joined 。 crosses the grid\u2019s right edge and does not touch its character', async () => {
    for (const box of PASSAGE_BOXES) {
      const g = passageGeometry(box);
      // A paragraph that exactly fills a row, then 。: 路 gets the joined 。.
      const sentence = '我和妈妈每天早上一起去公园里走路走路走路'.slice(0, g.columns - 2) + '。';
      const joined = { name: 'J', title: null, sentences: [{ paragraph: 1, text: sentence, pinyin: '', meaning: '' }] };
      const only = keep => layout => {
        for (const page of layout.pages) {
          page.grid = []; page.fills = []; page.hatch = []; page.texts = [];
          page.chars = page.chars.filter(keep);
        }
        layout.pages = layout.pages.slice(0, 1);
        return layout;
      };
      const make = async (name, keep) => {
        const layout = only(keep)(layoutPassage(joined, { box, parts: { practice: true, key: false } }));
        const file = path.join(OUT, name);
        fs.writeFileSync(file, await drawSheet(layout, fonts, 'J', { footer: false }));
        return check(file, '--ink')[0];
      };
      const stop = await make(`joined-stop-${box}.pdf`, c => c.ch === '。');
      const last = await make(`joined-char-${box}.pdf`, c => c.scale === 0.9);
      const right = (g.left + g.columns * g.box) * MM;
      assert.ok(stop[0] < right && stop[2] > right, `${box} mm: the 。 crosses the right edge (${stop[0].toFixed(1)}–${stop[2].toFixed(1)}, edge ${right.toFixed(1)})`);
      assert.ok(last[2] < stop[0] || last[3] < stop[1], `${box} mm: the 。 does not touch the character`);
    }
  });
});
