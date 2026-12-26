// Tests for Ask an AI (js/ask.js) and the pieces it needs elsewhere: change lines, the Print
// tick of example sentences, the list prompt with the Check box (listedit.js).
import { lineValues, lengthValues } from '../js/sentence-sheet.js';
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ASK_BOXES, defaultTicks, askAvailable, tickBox, askTarget, pagesPrompt, listPrompt, readAddition, fillPlaceholders,
} from '../js/ask.js';
import { readText, toLessonText, printedExamplesOf, PROMPT_EXAMPLES } from '../js/extract.js';
import {
  listAskPrompt, checkPromptLines, attachChanges, resolveChange, pendingChanges, FILL_PROMPT_EXAMPLE,
  PINYIN_PROMPT_EXAMPLE,
} from '../js/listedit.js';
import { sentenceItems } from '../js/sentence-sheet.js';
import { readPassage } from '../js/passage.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = name => fs.readFileSync(path.join(ROOT, 'prompts', name), 'utf8');
const TEXTS = {
  worksheet: read('worksheet.txt'), sentences: read('sentences.txt'), worksheetSentences: read('worksheet-sentences.txt'),
  addExamples: read('add-examples.txt'), addCheckPages: read('add-check-pages.txt'), pinyin: read('pinyin-meaning.txt'),
  examples: read('examples.txt'), pinyinExamples: read('pinyin-examples.txt'), addCheckList: read('add-check-list.txt'),
};
// The example sentences: every sentence on 1 line of 12 mm boxes (7–14 boxes, never more than 15).
const VALUES = { ...lineValues(12, 1), COUNT: 3, LEVEL: 'HSK 1', ROW: 15 };
const ticks = list => Object.fromEntries(ASK_BOXES.map(box => [box, list.includes(box)]));
const entry = (word, pinyin = '', meaning = '', more = {}) => ({
  word, pinyin, said: '', partOfSpeech: '', meaning, page: null, unsure: false, compare: null, other: '', depth: 0, rows: 3, ...more,
});

// Every pages mix that can be ticked: Words and/or Sentences, and with Words also Check and
// Example sentences.
const PAGE_MIXES = [];
for (const words of [false, true]) for (const sentences of [false, true]) for (const check of [false, true]) {
  for (const examples of [false, true]) {
    if (!words && !sentences) continue;
    if (!words && (check || examples)) continue;
    PAGE_MIXES.push({ words, sentences, check, examples });
  }
}

describe('Ask an AI: the boxes', () => {
  test('the defaults put part of speech and example sentences first', () => {
    assert.deepEqual(ASK_BOXES.filter(box => defaultTicks('pages')[box]), ['words', 'check', 'examples']);
    assert.deepEqual(ASK_BOXES.filter(box => defaultTicks('list')[box]), ['check', 'examples', 'fill']);
    assert.deepEqual(ASK_BOXES.filter(box => defaultTicks('nothing')[box]), ['write']);
  });

  test('a box another source needs is greyed with a reason; Check and Examples need Words', () => {
    const pages = askAvailable('pages', defaultTicks('pages'));
    assert.equal(pages.fill.enabled, false);
    assert.match(pages.fill.why, /My list/);
    assert.equal(pages.write.enabled, false);
    assert.equal(pages.copyText.enabled, true);
    const noWords = askAvailable('pages', ticks(['sentences']));
    assert.equal(noWords.check.enabled, false);
    assert.equal(noWords.examples.enabled, false);
    const list = askAvailable('list', ticks(['examples']));
    assert.equal(list.check.enabled, false);
    assert.equal(list.examples.enabled, true);
    assert.equal(list.words.enabled, false);
  });

  test('the Words tab boxes and the Passage tab boxes never go together', () => {
    let t = tickBox('pages', defaultTicks('pages'), 'copyText', true);
    assert.deepEqual(ASK_BOXES.filter(box => t[box]), ['copyText']);
    assert.equal(askTarget('pages', t), 'passage');
    t = tickBox('pages', t, 'sentences', true);
    assert.deepEqual(ASK_BOXES.filter(box => t[box]), ['sentences']);
    assert.equal(askTarget('pages', t), 'words');
    // Unticking Words takes Check and Examples with it.
    t = tickBox('pages', defaultTicks('pages'), 'words', false);
    assert.deepEqual(ASK_BOXES.filter(box => t[box]), []);
    assert.equal(askTarget('pages', t), '');
    t = tickBox('list', defaultTicks('list'), 'fill', false);
    assert.deepEqual(ASK_BOXES.filter(box => t[box]), ['examples']);
    assert.equal(askTarget('nothing', defaultTicks('nothing')), 'passage');
  });
});

describe('Ask an AI: building the prompt from the files', () => {
  test('one box alone is today\'s prompt file, word for word', () => {
    assert.equal(pagesPrompt(TEXTS, ticks(['words'])), TEXTS.worksheet);
    assert.equal(pagesPrompt(TEXTS, ticks(['sentences'])), TEXTS.sentences);
    assert.equal(pagesPrompt(TEXTS, ticks(['words', 'sentences'])), TEXTS.worksheetSentences);
    assert.equal(listPrompt(TEXTS, { fill: true }), TEXTS.pinyin);
    assert.equal(listPrompt(TEXTS, { examples: true }), TEXTS.examples);
    assert.equal(listPrompt(TEXTS, { fill: true, examples: true }), TEXTS.pinyinExamples);
    assert.equal(pagesPrompt(TEXTS, ticks([])), '');
  });

  for (const mix of PAGE_MIXES) {
    const name = Object.keys(mix).filter(key => mix[key]).join(' + ');
    test(`My pages, ${name}: every rule once, nothing left out, its example reads`, () => {
      const built = pagesPrompt(TEXTS, mix, VALUES);
      assert.doesNotMatch(built, /\{[A-Z]+\}/, 'a placeholder is left');
      // No section heading twice, and no rule line twice (example lines aside).
      const body = built.slice(0, built.indexOf('FORMAT EXAMPLE (made-up'));
      const headings = body.split('\n').filter(line => /^[A-Z][A-Z ]{3,}/.test(line)).map(line => line.split(' (')[0]);
      assert.deepEqual(headings, [...new Set(headings)], 'a heading is there twice');
      const lines = body.split('\n').map(line => line.trim()).filter(line => line.length > 25);
      assert.deepEqual(lines.filter((line, i) => lines.indexOf(line) !== i), [], 'a line is there twice');
      // Every rule of the base prompt is still there, apart from the two the Check box rewrites.
      const base = mix.words && mix.sentences ? TEXTS.worksheetSentences : mix.words ? TEXTS.worksheet : TEXTS.sentences;
      const rewritten = mix.check ? [/^English meaning: the sense used/, /^\(Vietnamese or English\), translate/,
        /^every meaning given/, /^Places: their English name/, /^A label printed on the page/, /^check it: if it does not fit/,
        /^does not fit the word as used/, /^the line with " \?"\.$/] : [];
      const missing = base.split('\n').filter(line => line.trim() && !built.includes(line))
        .filter(line => !rewritten.some(re => re.test(line.trim().replace(/^(\d+\.|-)\s+/, ''))));
      assert.deepEqual(missing, []);
      // Every part of a ticked addition is there once.
      const additions = [mix.examples && readAddition(TEXTS.addExamples), mix.check && readAddition(TEXTS.addCheckPages)].filter(Boolean);
      for (const parts of additions) {
        for (const key of ['section', 'output', 'check']) {
          const first = fillPlaceholders(parts[key], VALUES).split('\n').find(line => line.trim().length > 25 && !line.includes('{TONES}'));
          assert.equal(built.split(first).length - 1, 1, `${key}: ${first}`);
        }
      }
      if (mix.examples) {
        assert.equal(built.includes('Apply TONE CHANGES to the pinyin of an example sentence'), mix.sentences);
        assert.equal(built.includes('Apply TONE CHANGES to the whole sentence'), !mix.sentences);
      }
      assert.equal(built.split('\nTONE CHANGES').length - 1, 1, 'one tone-change list');
      // The format example reads as a reply: the right total, the example sentences under
      // their words, the change line, and it counts as an echo of the example.
      const block = '```\n' + built.slice(built.indexOf('FORMAT EXAMPLE (made-up')).split('\n').slice(1).join('\n') + '```';
      const result = readText(block);
      assert.equal(result.isReply, true);
      assert.equal(result.total, result.lines);
      assert.equal(result.echoedExample, true);
      const heads = result.entries.filter(e => e.depth === 0).map(e => e.word);
      assert.ok(PROMPT_EXAMPLES.some(example => example.length === heads.length && example.every(w => heads.includes(w))));
      const byWord = word => result.entries.find(e => e.word === word && e.depth === 0);
      if (mix.examples) {
        assert.equal(byWord('看').examples.length, 1);
        assert.equal(byWord('一起').examples.length, 1);
        assert.ok(!result.entries.some(e => e.depth > 0 && (e.examples || []).length));
      }
      assert.deepEqual(result.changes.map(c => `${c.word} ${c.field} ${c.from} → ${c.to}`),
        mix.check ? ['一起 partOfSpeech n. → adv.'] : []);
    });
  }

  test('My list with Check: every rule of the file is kept and the check section is added once', () => {
    for (const examples of [false, true]) {
      const built = listPrompt(TEXTS, { fill: true, examples, check: true }, VALUES);
      const base = fillPlaceholders(examples ? TEXTS.pinyinExamples : TEXTS.pinyin, VALUES);
      assert.deepEqual(base.split('\n').filter(line => line.trim() && !built.includes(line)), []);
      assert.equal(built.split('WHAT THE LIST HAS').length - 1, 1);
      assert.ok(built.includes('! 山 meaning: hill → mountain'));
      assert.ok(/\nCHECK\n/.test(built));
      assert.ok(built.trimEnd().endsWith('THE LIST:'));
    }
  });

  test('a prompt file whose parts no longer fit gives a clear error', () => {
    const broken = { ...TEXTS, worksheet: TEXTS.worksheet.replace(/TONE CHANGES/g, 'TONES') };
    assert.throws(() => pagesPrompt(broken, ticks(['words', 'examples']), VALUES), /TONE CHANGES section/);
  });
});

describe('Ask an AI with My list: the list after the prompt', () => {
  const list = () => [
    entry('女朋友', 'nǚ péngyou', 'girlfriend', { partOfSpeech: 'n.' }),
    entry('女', 'nǚ', 'woman', { depth: 1 }),
    entry('朋', '', '', { depth: 1 }),
    entry('友', 'yǒu', '', { depth: 1, said: 'you' }),
    entry('国', 'guó', 'country', { partOfSpeech: 'n.', examples: [{ text: '我爱我的国家。', pinyin: '', meaning: '' }] }),
    entry('好'),
  ];

  test('Fill in alone lists only what needs help, as today', () => {
    const text = listAskPrompt(TEXTS, list(), { fill: true }, 1, VALUES);
    assert.ok(text.startsWith(TEXTS.pinyin.trimEnd()));
    assert.ok(text.endsWith('THE LIST:\n女朋友\n> 女\n> 朋\n> 友\n好\n'));
  });

  test('Check lists every printed line with what it has; a word that needs sentences gets (n)', () => {
    const lines = checkPromptLines(list(), new Map([['好', 1]]));
    assert.deepEqual(lines, [
      '女朋友 | nǚ péngyou | n. | girlfriend', '> 女 | nǚ | woman', '> 朋', '> 友 | yǒu → you | ', '国 | guó | n. | country', '好 (1)',
    ]);
    const text = listAskPrompt(TEXTS, list(), { fill: true, check: true, examples: true }, 1, VALUES);
    assert.ok(text.includes('WHAT THE LIST HAS'));
    assert.ok(text.includes('A number in brackets after an item'), 'pinyin-examples.txt is the base');
    assert.ok(text.endsWith('国 | guó | n. | country\n好 (1) | \n') === false);
    assert.ok(text.endsWith('好 (1)\n'));
  });

  test('a box with nothing to ask about adds nothing', () => {
    const done = [entry('国', 'guó', 'country', { partOfSpeech: 'n.', examples: [{ text: '我爱我的国家。', pinyin: '', meaning: '' }] })];
    assert.equal(listAskPrompt(TEXTS, done, { fill: true, examples: true }, 1, VALUES), '');
    // Only examples are needed: examples.txt, word for word, with the words.
    const text = listAskPrompt(TEXTS, done, { fill: true, examples: true }, 2, VALUES);
    assert.equal(text, fillPlaceholders(TEXTS.examples, VALUES).trimEnd() + '\n国 (1)\n');
  });
});

describe('change lines (the Check box)', () => {
  test('a reply\'s change lines are read; older readers skip them (no "|")', () => {
    const result = readText('1 | 女朋友 | nǚ péngyou | n. | girlfriend\n! 女朋友 part of speech: v. → n. because it names a person\n' +
      '! 想 meaning: to think -> to miss; to want\n# total: 1');
    assert.deepEqual(result.entries.map(e => e.word), ['女朋友']);
    assert.deepEqual(result.changes, [
      { word: '女朋友', field: 'partOfSpeech', from: 'v.', to: 'n.', reason: 'it names a person' },
      { word: '想', field: 'meaning', from: 'to think', to: 'to miss; to want', reason: '' },
    ]);
    assert.equal(result.total, result.lines);
    // In the lesson format too, and a "!" line that is not a change line stays text.
    const lesson = readText('女朋友 | nǚ péngyou | n. | girlfriend\n! 女朋友 meaning: friend → girlfriend');
    assert.equal(lesson.changes.length, 1);
  });

  test('on a new list the note only says what the page had; on a filled-in list the owner chooses', () => {
    const entries = [entry('女朋友', 'nǚ péngyou', 'girlfriend', { partOfSpeech: 'n.' }), entry('一起', 'yìqǐ', 'together', { partOfSpeech: 'adv.' })];
    const change = { word: '女朋友', field: 'partOfSpeech', from: 'v.', to: 'n.', reason: 'a person' };
    const fromPages = attachChanges(entries, [change, { ...change, word: '他' }], false);
    assert.equal(fromPages.attached, 1);
    assert.deepEqual(fromPages.unknown, ['他']);
    assert.equal(fromPages.entries[0].changes[0].pending, false);
    assert.equal(pendingChanges(fromPages.entries), 0);
    // A pending change to the value the list already has is no change.
    assert.equal(attachChanges(entries, [change], true).attached, 0);
    const pending = attachChanges(entries, [{ word: '一起', field: 'partOfSpeech', from: 'adv.', to: 'adv./v.', reason: '' },
      { word: '一起', field: 'meaning', from: 'together', to: 'together; with', reason: '' }], true);
    assert.equal(pendingChanges(pending.entries), 2);
    let next = resolveChange(pending.entries, 1, 'partOfSpeech', true);
    assert.equal(next[1].partOfSpeech, 'adv./v.');
    next = resolveChange(next, 1, 'meaning', false);
    assert.equal(next[1].meaning, 'together');
    assert.equal(next[1].changes, undefined);
    assert.equal(entries[1].partOfSpeech, 'adv.', 'the old list is not changed');
  });

  test('a part of speech only goes on an entry that can have one', () => {
    const entries = [entry('朋友', 'péngyou', 'friend', { partOfSpeech: 'n.' }), entry('友', 'yǒu', 'friend', { depth: 1 })];
    const result = attachChanges(entries, [{ word: '友', field: 'partOfSpeech', from: '', to: 'n.', reason: '' }], true);
    assert.equal(result.attached, 0);
    assert.deepEqual(result.unknown, ['友']);
  });
});

describe('the Print tick of example sentences', () => {
  test('a sentence with its tick off is saved with a mark and read back', () => {
    const entries = [entry('猫', 'māo', 'cat', { examples: [
      { text: '我喜欢猫。', pinyin: 'Wó xǐhuan māo.', meaning: 'I like cats.', unsure: false },
      { text: '这只猫很小。', pinyin: '', meaning: '', unsure: false, print: false },
    ] })];
    const text = toLessonText('Bài 1', entries);
    assert.ok(text.includes('= 这只猫很小。 |  |  | not printed\n'));
    assert.ok(text.includes('= 我喜欢猫。 | Wó xǐhuan māo. | I like cats.\n'));
    const back = readText(text).entries[0];
    assert.equal(back.examples[0].print, undefined);
    assert.equal(back.examples[1].print, false);
    assert.equal(back.examples[1].meaning, '');
    assert.deepEqual(printedExamplesOf(back).map(s => s.text), ['我喜欢猫。']);
    // The sentence sheet prints only the ticked one.
    assert.deepEqual(sentenceItems([back]).map(item => item.text), ['我喜欢猫。']);
    // Tab 3 reads the saved list with every line, without the mark.
    const passage = readPassage(text);
    assert.ok(passage.sentences.some(s => s.text === '这只猫很小。' && !/printed/.test(s.meaning)));
  });

  test('a reply\'s example sentence after the character lines goes to the word; a saved list keeps it on the part', () => {
    const reply = readText('1 | 女朋友 | nǚ péngyou | n. | girlfriend\n> 女 | nǚ | woman\n> 朋 | péng | friend\n> 友 | yǒu → you | friend\n' +
      '= 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.\n# total: 1');
    assert.equal(reply.entries[0].examples.length, 1);
    assert.equal(reply.entries.filter(e => (e.examples || []).length).length, 1);
    const lesson = readText('天气 | tiānqì | weather\n> 天 | tiān | day; sky\n= 我们在中国玩了三天。 | Wǒmen zài Zhōngguó wán le sān tiān. | We spent three days in China.');
    assert.equal(lesson.entries[1].examples.length, 1);
    assert.equal((lesson.entries[0].examples || []).length, 0);
  });

  test('tab 3 skips change lines in a word list', () => {
    const passage = readPassage('# Bài 1\n女朋友 | nǚ péngyou | girlfriend\n= 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.\n! 女朋友 meaning: friend → girlfriend');
    assert.deepEqual(passage.sentences.map(s => s.text), ['女朋友', '我有一个女朋友。']);
  });
});

describe('echoes of the list prompts', () => {
  test('the format examples are the ones the app knows', () => {
    assert.ok(PINYIN_PROMPT_EXAMPLE.every(word => FILL_PROMPT_EXAMPLE.includes(word)));
  });
});
