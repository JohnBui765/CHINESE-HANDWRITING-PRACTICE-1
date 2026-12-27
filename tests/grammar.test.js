// Tests for the Grammar sheet: js/grammar.js (reading and checking a grammar file) and
// js/grammar-sheet.js (the layout), and a real PDF from draw.js.
// Run: node --test tests/grammar.test.js
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readGrammar, wordClasses, registerText, grammarSummary, grammarIsEmpty, printable } from '../js/grammar.js';
import { layoutGrammar, fontMeasure } from '../js/grammar-sheet.js';
import { drawSheet } from '../js/draw.js';
import { PAGE_HEIGHT, MM } from '../js/layout.js';
import { ASK_BOXES, defaultTicks, tickBox, askTarget, askAvailable } from '../js/ask.js';
import * as fontkitModule from '../vendor/fontkit.esm.min.js';

const fontkit = fontkitModule.default ?? fontkitModule;
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'tests', 'output');
const fonts = {
  kai: fs.readFileSync(path.join(ROOT, 'fonts', 'ukai-cn.ttf')),
  print: fs.readFileSync(path.join(ROOT, 'fonts', 'noto-sans-sc.ttf')),
};
const fontChars = new Set(fs.readFileSync(path.join(ROOT, 'data', 'font-chars.txt'), 'utf8').split('\n').map(s => s.trim()).filter(Boolean));
const measure = fontMeasure({ kai: fontkit.create(fonts.kai), print: fontkit.create(fonts.print) });

// A made-up grammar file for 和 (not the owner's 在 file).
const SAMPLE = `# 和 | hé | Grammar
level: HSK 1 | both
intro: 和 joins two nouns: "and".

## Conjunction | 连词 | and
pattern: noun + 和 + noun
= 我和你。 | Wǒ hé nǐ. | You and me.
= 我喜欢苹果和香蕉。 | Wǒ xǐhuan píngguǒ hé xiāngjiāo. | I like apples and bananas.
= 星期天我和妈妈一起去商店买东西。 | Xīngqītiān wǒ hé māma yìqǐ qù shāngdiàn mǎi dōngxi. | On Sunday my mum and I go shopping together.
note: 和 never joins two sentences.
negative: person + 不 + 和 + person + action
= 我不和他说话。 | Wǒ bù hé tā shuōhuà. | I don't talk with him.

## How to tell them apart
rule: 和 + noun | and
rule: 跟 + person + action | with

## Look-alikes | 和 / 跟 | and, with
compare: 和 written and spoken | and
compare: 跟 mostly spoken | with
= 我跟和他都去。 | Wǒ gēn hé tā dōu qù. | odd on purpose
check: Some speakers prefer 跟 in the north.

## Common mistakes
wrong: 我吃饭和看电视。
right: 我吃饭，也看电视。 | Wǒ chī fàn, yě kàn diànshì. | I eat and also watch TV.

## Quiz | 练习 | fill in
quiz: 我＿你。 | 和 | You and me.
`;

describe('readGrammar', () => {
  const doc = readGrammar(SAMPLE, 'x', { fontChars });

  test('reads the title, level, intro and sections', () => {
    assert.equal(doc.word, '和');
    assert.equal(doc.pinyin, 'hé');
    assert.equal(doc.label, 'Grammar');
    assert.equal(doc.name, '和 hé');
    assert.equal(doc.title, 'Grammar · 和 hé');
    assert.deepEqual(doc.words, ['和']);
    assert.deepEqual(doc.level, { hsk: 'HSK 1', register: 'both' });
    assert.equal(doc.head[0].type, 'tip');
    assert.equal(doc.head[0].tag, 'intro');
    assert.deepEqual(doc.sections.map(s => s.name), ['Conjunction', 'How to tell them apart', 'Look-alikes', 'Common mistakes', 'Quiz']);
    assert.equal(doc.sections[0].term, '连词');
    assert.equal(doc.sections[0].gloss, 'and');
  });

  test('reads patterns, examples, tables, mistakes and the quiz', () => {
    const first = doc.sections[0].blocks;
    assert.deepEqual(first.map(b => b.tag || b.type), ['pattern', 'example', 'example', 'example', 'note', 'negative', 'example']);
    assert.deepEqual(first[0].slots, ['noun', '和', 'noun']);
    assert.equal(first[0].examples, 3);
    assert.equal(first[1].text, '我和你。');
    assert.equal(first[1].pinyin, 'Wǒ hé nǐ.');
    assert.equal(first[1].meaning, 'You and me.');
    const table = doc.sections[1].blocks[0];
    assert.equal(table.type, 'table');
    assert.deepEqual(table.rows, [['和 + noun', 'and'], ['跟 + person + action', 'with']]);
    const mistake = doc.sections[3].blocks[0];
    assert.equal(mistake.wrong, '我吃饭和看电视。');
    assert.equal(mistake.right.text, '我吃饭，也看电视。');
    assert.equal(doc.quiz.length, 1);
    assert.deepEqual({ ...doc.quiz[0] }, { type: 'quiz', number: 1, before: '我', after: '你。', answer: '和', meaning: 'You and me.' });
    assert.deepEqual(doc.counts, { sections: 5, examples: 5, quiz: 1, lines: doc.counts.lines });
  });

  test('a good file has no problems', () => {
    assert.deepEqual(doc.problems, []);
  });

  test('finds the word classes from the section terms', () => {
    assert.deepEqual(wordClasses(doc).map(c => [c.en, c.zh]), [['Conjunction', '连词']]);
    assert.equal(registerText('both'), 'Spoken and written');
    assert.equal(registerText('spoken'), 'Spoken');
    assert.equal(registerText('written'), 'Written');
    assert.match(grammarSummary(doc), /^和 hé: 5 section\(s\), 5 example\(s\), 1 quiz question/);
  });

  test('reports bad lines with their numbers, and still reads the rest', () => {
    const text = [
      '# 在 | zài | Grammar',                          // 1
      '## Verb | 动词 | to be at',                       // 2
      'pattern: person + 在 + place',                   // 3
      '= 我在家。 | Wǒ zài jiā.',                         // 4 two parts
      'vietnamese: "Tôi ở nhà"',                        // 5 unknown tag
      'just some words',                                // 6 no tag
      '= 我在家吃饭吃饭吃饭吃饭吃饭吃饭吃饭吃饭吃饭吃饭吃饭吃饭吃饭吃饭。 | Wǒ zài jiā. | Long.', // 7 too long, pinyin
      'wrong: 他在在家。',                                  // 8 no right
      'note: fine',                                     // 9
      'right: 他在家。 | Tā zài jiā. | He is at home.',     // 10 no wrong right above
      '= 你好。 | Nǐ hǎo. | Hello.',                       // 11 no 在
      'quiz: 我在家。 | 在 | x',                            // 12 no gap
      'rule: only one part',                            // 13
      '= 國在。 | guó zài | x',                            // 14 not in fonts
    ].join('\n');
    const bad = readGrammar(text, 'x', { fontChars });
    const lines = bad.problems.map(p => p.line);
    assert.deepEqual([...new Set(lines)], [4, 5, 6, 7, 8, 10, 11, 12, 13, 14]);
    const at = n => bad.problems.filter(p => p.line === n).map(p => p.message).join(' / ');
    assert.match(at(4), /three parts/);
    assert.match(at(5), /Unknown tag “vietnamese:”/);
    assert.match(at(6), /Not a grammar line/);
    assert.match(at(7), /characters; the prompt asks for 30 at most/);
    assert.match(at(7), /pinyin/);
    assert.match(at(8), /no right: line under it/);
    assert.match(at(10), /no wrong: line right above it/);
    assert.match(at(11), /does not use 在/);
    assert.match(at(12), /no ＿ gap/);
    assert.match(at(13), /two parts/);
    assert.equal(bad.problems.find(p => p.line === 14).kind, 'error');
    // Everything readable is kept: 3 examples (the 國 one left out, so the pattern has its 3), the mistake, the quiz.
    assert.equal(bad.counts.examples, 3);
    assert.equal(bad.counts.quiz, 1);
    assert.equal(bad.quiz[0].after, '');
    assert.ok(!grammarIsEmpty(bad));
  });

  test('a pattern without three examples, and a negative without one, are reported', () => {
    const d = readGrammar('# 在 | zài | Grammar\n## A\npattern: a + 在\n= 我在。 | Wǒ zài. | I am here.\nnegative: 不 + 在\n', '', {});
    assert.match(d.problems[0].message, /This pattern has 1 example\(s\); the prompt asks for 3/);
    assert.match(d.problems[1].message, /negative: line has no example/);
  });

  test('reads only the code block, full-width pipes and colons, Kangxi radicals', () => {
    const text = 'Here is your file:\n```\n# ⼥ ｜ nǚ ｜ Grammar\n## A\nnote：hello\n= ⼥人。｜ nǚrén. ｜ woman.\n```\nHope it helps!';
    const d = readGrammar(text, '', {});
    assert.equal(d.word, '女');
    assert.equal(d.sections[0].blocks[0].lines[0], 'hello');
    assert.equal(d.sections[0].blocks[1].text, '女人。');
    assert.equal(d.problems.filter(p => /Not a grammar line/.test(p.message)).length, 0);
  });

  test('consecutive notes share one box; rows of one table stay together', () => {
    const d = readGrammar('# 在 | zài\n## A\nnote: one\nnote: two\nrule: a | b\nrule: c | d\nnote: three\n', '', {});
    const blocks = d.sections[0].blocks;
    assert.deepEqual(blocks.map(b => b.type), ['tip', 'table', 'tip']);
    assert.deepEqual(blocks[0].lines, ['one', 'two']);
    assert.equal(blocks[1].rows.length, 2);
  });

  test('the prompt pasted back is not read', () => {
    const prompt = fs.readFileSync(path.join(ROOT, 'prompts', 'grammar.txt'), 'utf8');
    const d = readGrammar(prompt, '', {});
    assert.equal(d.echoedPrompt, true);
    assert.ok(grammarIsEmpty(d));
  });

  test('characters the fonts cannot print', () => {
    assert.equal(printable('a'), true);
    assert.equal(printable('ǚ'), true);
    assert.equal(printable('→'), true);
    assert.equal(printable('✓'), false);
    const d = readGrammar('# 在 | zài\n## A\nnote: a ⇒ b ★\n', '', {});
    assert.equal(d.sections[0].blocks[0].lines[0], 'a → b ★');
    assert.match(d.problems[0].message, /can't print ★/);
  });
});

describe('the prompt file', () => {
  const prompt = fs.readFileSync(path.join(ROOT, 'prompts', 'grammar.txt'), 'utf8');
  test('lists every tag the reader knows, and nothing Vietnamese', () => {
    for (const tag of ['level', 'intro', 'pattern', 'note', 'negative', 'question', 'rule', 'compare', 'tone', 'wrong', 'right', 'quiz', 'check']) {
      assert.match(prompt, new RegExp(`^${tag}: `, 'm'), tag);
    }
    assert.doesNotMatch(prompt, /vietnam/i);
    assert.match(prompt, /Exactly 3 = examples under every pattern/);
  });
});

describe('Ask an AI: the grammar box', () => {
  test('is a Nothing box that never mixes with Write a passage', () => {
    assert.ok(ASK_BOXES.includes('grammar'));
    assert.equal(defaultTicks('nothing').grammar, false);
    let t = tickBox('nothing', defaultTicks('nothing'), 'grammar', true);
    assert.deepEqual(ASK_BOXES.filter(box => t[box]), ['grammar']);
    assert.equal(askTarget('nothing', t), 'grammar');
    t = tickBox('nothing', t, 'write', true);
    assert.deepEqual(ASK_BOXES.filter(box => t[box]), ['write']);
    assert.equal(askAvailable('pages', defaultTicks('pages')).grammar.enabled, false);
    assert.match(askAvailable('pages', defaultTicks('pages')).grammar.why, /choose Nothing/);
  });
});

describe('layoutGrammar', () => {
  const doc = readGrammar(SAMPLE, 'x', { fontChars });
  const layout = layoutGrammar(doc, { measure });

  test('draws the header band, numbered sections and the answers on a page of their own', () => {
    assert.ok(layout.pages.length >= 2);
    const first = layout.pages[0];
    // The header band: the first shape, dark, across the page.
    assert.equal(first.shapes[0].kind, 'rect');
    assert.equal(first.shapes[0].color, '#1f2a44');
    assert.ok(first.texts.some(t => t.text === '和' && t.font === 'kai' && t.size > 40));
    assert.ok(first.texts.some(t => t.text === 'GRAMMAR'));
    // Section numbers 1–5 in circles.
    const numbers = layout.pages.flatMap(p => p.texts).filter(t => /^[1-5]$/.test(t.text) && t.align === 'center');
    assert.deepEqual(numbers.map(t => t.text), ['1', '2', '3', '4', '5']);
    // The last page holds only the answers: the quiz sentence with its answer filled in.
    const last = layout.pages[layout.pages.length - 1];
    assert.ok(last.texts.some(t => t.text === 'Answers'));
    assert.ok(last.texts.some(t => t.text === '和' && t.color === '#000000'));
    assert.ok(!last.marks.some(m => m.kind === 'gap'));
    // The quiz page has the gap line.
    assert.ok(layout.pages.slice(0, -1).some(p => p.marks.some(m => m.kind === 'gap')));
  });

  test('an example: the grammar word black, the other characters 70% grey', () => {
    const texts = layout.pages.flatMap(p => p.texts).filter(t => t.font === 'kai' && t.size === 17);
    const he = texts.filter(t => t.text.includes('和'));
    assert.ok(he.length >= 3);
    assert.ok(he.every(t => t.color === '#000000'));
    assert.ok(texts.some(t => t.text.includes('苹果') && t.color === '#4d4d4d'));
    // 跟 is a look-alike in its section, so it is black there too.
    assert.ok(texts.some(t => t.text.includes('跟') && t.color === '#000000'));
  });

  test('the mistake is struck through with a cross; its correction has a tick', () => {
    const marks = layout.pages.flatMap(p => p.marks);
    assert.equal(marks.filter(m => m.kind === 'strike').length, 1);
    assert.equal(marks.filter(m => m.kind === 'xmark').length, 2);
    assert.equal(marks.filter(m => m.kind === 'tick').length, 2);
  });

  test('the check box is amber', () => {
    const shapes = layout.pages.flatMap(p => p.shapes);
    assert.ok(shapes.some(s => s.color === '#fbefd6'));
    assert.ok(layout.pages.flatMap(p => p.texts).some(t => t.text === 'CHECK · NOT SURE'));
  });

  test('everything stays inside the page, above the footer', () => {
    for (const page of layout.pages) {
      for (const t of page.texts) {
        assert.ok(t.y > PAGE_HEIGHT - 283 * MM, `${t.text} too low`);
        assert.ok(t.y < PAGE_HEIGHT - 10 * MM, `${t.text} too high`);
        assert.ok(t.x >= 15 * MM - 0.01 && t.x <= 195 * MM, `${t.text} outside`);
      }
    }
  });

  test('long texts wrap inside the page width', () => {
    const long = readGrammar(`# 在 | zài\n## A\nnote: ${'word '.repeat(200)}\n= ${'我在家'.repeat(12)}。 | ${'wǒ zài jiā '.repeat(12)} | ${'long '.repeat(60)}\n`, '', {});
    const l = layoutGrammar(long, { measure });
    for (const page of l.pages) {
      for (const t of page.texts) {
        const right = (t.align === 'center' ? t.x + measure(t.text, t.font, t.size) / 2 : t.x + measure(t.text, t.font, t.size));
        assert.ok(right <= 195 * MM + 1, `${t.text.slice(0, 20)} ends at ${right}`);
      }
    }
  });

  test('a file without a quiz has no answers page; an empty one still lays out', () => {
    const d = readGrammar('# 在 | zài\n## A\nnote: hi\n', '', {});
    const l = layoutGrammar(d, { measure });
    assert.equal(l.pages.length, 1);
    assert.equal(layoutGrammar(readGrammar('', '', {})).pages.length, 1);
  });

  test('draws a real PDF with both fonts', async () => {
    const pdf = await drawSheet(layout, fonts, doc.title);
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(path.join(OUT, 'grammar.pdf'), pdf);
    const text = Buffer.from(pdf).toString('latin1');
    assert.match(text, /%PDF-/);
    assert.equal((text.match(/\/Type \/Page\b/g) || []).length, layout.pages.length);
  });
});
