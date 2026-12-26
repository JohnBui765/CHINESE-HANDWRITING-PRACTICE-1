// Tab 3 · Passage 稿纸: a Chinese passage (a title and paragraphs) laid out on composition
// paper, one box per character and per punctuation mark, with a pinyin line above every row.
// The full spec is docs/passage-tab.md.
//
// This file has no browser APIs, so Node tests can check it directly. It holds:
//   readPassage    reading the AI's reply, plain text or a word list  (spec §7)
//   toPassageText  writing it back in the same format
//   passagePrompt  filling in the numbers of prompts/passage-write.txt (§6)
//   alignPinyin    one pinyin syllable per box, for the answer key   (§11.2)
//   passageRows    the 稿纸 line rules                                (§8)
//   layoutPassage  the pages, in PDF points, for draw.js              (§9, §11)
//   passageChecks  the warnings and errors of the check list         (§10)
//
// PassageResult = {
//   name,          // the title, the "#" text, the file name, or "Untitled"
//   title,         // { text, pinyin, meaning } or null
//   sentences,     // [{ paragraph, text, pinyin, meaning, unsure, dropped: ['2', 'a'] }]
//   total,         // the "# total" number, or null
//   plain,         // true when read as plain text (no pinyin, no English)
//   fromWordList,  // true for a word list (the second way: every line its own row); its sentences
//                  // also have kind ('word', 'example', 'part') and indent (2 or 4 boxes)
//   continueFrom,  // N of "# continue from paragraph N" (the answer is not finished), else null
//   nothing,       // the reason of "# nothing to copy: …", else ''
//   echoedExample, // true when the text only repeats the prompt or its example
//   wordList,      // true when a reply in the passage format looks like a word list (for tab 1)
//   notices,       // [text]: shown once at the top of the check list
// }

import {
  normalize, splitLines, codeBlock, takeQuestionMark, stripLineDecoration, boxText, chineseChars,
  EXAMPLE_MARK, CHINESE_CHAR, PUNCTUATION, splitArrow, NOT_PRINTED,
} from './extract.js';
import { readPartOfSpeech, isPartOfSpeechAbbreviation } from './parts-of-speech.js';
import { splitPinyin } from './pinyin.js';
import { MM, PAGE_HEIGHT } from './layout.js';

// The three box sizes, in mm. 10 mm is the default: most handwritten syllables fit over it.
export const PASSAGE_BOXES = [10, 12, 8.5];
// The punctuation marks that never start a row, and those that never end one.
export const NO_START = '，。、；：？！”’》';
export const NO_END = '“‘《';
// More boxes than this is not one passage: "Too long".
export const MOST_PASSAGE_BOXES = 2000;

// The format example of both passage prompts (prompts/passage-write.txt and passage-copy.txt).
// If it changes in the prompts, change it here too (tests check that they match).
export const PASSAGE_PROMPT_EXAMPLE = {
  title: { text: '我的小猫', pinyin: 'Wǒ de xiǎo māo', meaning: 'My little cat' },
  sentences: [
    { paragraph: 1, text: '我养了一只小猫。', pinyin: 'Wǒ yǎng le yì zhī xiǎo māo.', meaning: 'I have a little cat.' },
    { paragraph: 1, text: '它很喜欢睡觉。', pinyin: 'Tā hěn xǐhuan shuìjiào.', meaning: 'It loves to sleep.' },
    { paragraph: 2, text: '下雨的时候，小猫不去外边。', pinyin: 'Xià yǔ de shíhou, xiǎo māo bú qù wàibian.', meaning: "When it rains, the little cat doesn't go outside." },
  ],
};

// "# total: 3", "# continue from paragraph 4", "# nothing to copy: …"
const TOTAL_LINE = /^#+\s*total\b\s*:?\s*(\d+)/i;
const CONTINUE_LINE = /^#+\s*continue\b\D*(\d+)/i;
const NOTHING_LINE = /^#+\s*nothing to copy\b\s*:?\s*(.*)$/i;
// A sentence line: "1 | 我养了一只小猫。 | …", maybe numbered ("1. 1 | …").
const SENTENCE_LINE = /^(\d+[.)]\s*)?\d+\s*\|/;
// Marks that end a sentence (a line of plain text is cut into sentences after them).
const END_MARKS = '。！？';
// ASCII marks that become Chinese ones next to Chinese text (after NFKC, ！ is "!").
const ASCII_MARKS = ',!?:;.';

// ---------------------------------------------------------------------------------------------
// Reading
// ---------------------------------------------------------------------------------------------

export function readPassage(text, fallbackName = '') {
  const result = {
    name: '', title: null, sentences: [], total: null, plain: false, continueFrom: null, nothing: '',
    echoedExample: false, wordList: false, fromWordList: false, notices: [],
  };
  const all = splitLines(normalize(text));
  // The prompt itself was pasted back (or the AI copied it).
  if (all.some(line => EXAMPLE_MARK.test(line))) {
    result.echoedExample = true;
    result.name = fallbackName || 'Untitled';
    return result;
  }
  const lines = codeBlock(all, line => isSentenceLine(line) || isExampleLine(line) || isPartLine(line));
  const state = { names: [], titleRemovedMark: false, secondPassage: false };
  if (isWordList(lines)) {
    // The second way: a word list, one row per line (spec §7).
    readWordList(lines, result, state);
  } else if (lines.some(isSentenceLine)) {
    readColumns(lines, result, state);
  } else {
    result.plain = true;
    readPlain(lines, result, state);
  }

  // The name: the title, the "#" text, the file name, or "Untitled".
  result.name = (result.title && result.title.text) || state.names[0] || String(fallbackName || '').trim() || 'Untitled';
  if (state.titleRemovedMark) result.notices.push('The title\u2019s full stop was removed (a title has none).');
  if (state.secondPassage) result.notices.push('The text has a second title: only the first passage is used.');
  if (result.fromWordList) {
    result.notices.push(`Read as a word list: ${result.sentences.length} line(s), each on its own row with its own pinyin.`);
  }
  if (result.total !== null && result.total !== result.sentences.length) {
    result.notices.push(`The AI says ${result.total} sentence(s), but ${result.sentences.length} were read.`);
  }
  const dropped = [...new Set(result.sentences.flatMap(s => s.dropped))];
  if (dropped.length) {
    result.notices.push(`Not printed (only Chinese characters and Chinese punctuation go in the boxes): ${dropped.join(' ')}`);
  }
  if (isPassageExample(result)) result.echoedExample = true;
  return result;
}

// A line of the reply format: a paragraph number, "|", and Chinese in a later column.
function isSentenceLine(line) {
  const s = stripLineDecoration(line);
  return SENTENCE_LINE.test(s) && CHINESE_CHAR.test(s);
}

// A "#" line: the total, "continue", "nothing to copy", the title, or a name.
// Returns false when the line ends the passage (a second title).
function readHashLine(line, result, state) {
  let match = line.match(TOTAL_LINE);
  if (match) {
    result.total = Number(match[1]);
    result.continueFrom = null;      // a total ends the answer
    return true;
  }
  match = line.match(CONTINUE_LINE);
  if (match) {
    result.continueFrom = Number(match[1]);
    return true;
  }
  match = line.match(NOTHING_LINE);
  if (match) {
    result.nothing = match[1].trim() || 'no reason given';
    return true;
  }
  const columns = line.replace(/^#+/, '').split('|').map(c => c.trim());
  if (!CHINESE_CHAR.test(columns[0])) {
    // "# Lesson 1": only a name.
    const name = columns.join(' ').replace(/\s+/g, ' ').trim();
    if (name) state.names.push(name);
    return true;
  }
  if (result.title || result.sentences.length) {
    // A second title: a second passage. Only the first one is used.
    state.secondPassage = true;
    return false;
  }
  result.title = makeTitle(columns[0], columns[1], columns.slice(2), state);
  return true;
}

// The title: its box text without a final 。！？ (a title has none).
function makeTitle(text, pinyin, rest, state) {
  let title = sentenceText(text).text;
  if (/[。！？]+$/.test(title)) {
    title = title.replace(/[。！？]+$/, '');
    state.titleRemovedMark = true;
  }
  return { text: title, pinyin: cleanText(pinyin), meaning: cleanText(rest.join('; ')) };
}

// The reply format: "paragraph | sentence | pinyin | English" lines.
function readColumns(lines, result, state) {
  let paragraph = 1;
  let lists = 0;          // lines whose sentence has no punctuation (a word list?)
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      if (!readHashLine(line, result, state)) break;
      continue;
    }
    if (!line.includes('|') || !CHINESE_CHAR.test(line)) continue;
    const { text: rest, unsure } = flagOf(line);
    const columns = stripLineDecoration(rest).split('|').map(c => c.trim());
    const at = columns.findIndex(c => CHINESE_CHAR.test(c));
    const numbers = columns.slice(0, at).join(' ').match(/\d+/g);
    if (numbers) paragraph = Number(numbers[numbers.length - 1]);
    const { text, dropped } = sentenceText(columns[at]);
    if (!/[。，、！？：；…—]/.test(text)) lists++;
    result.sentences.push({
      paragraph, text, pinyin: cleanText(columns[at + 1]), meaning: cleanText(columns.slice(at + 2).join('; ')),
      unsure, dropped,
    });
  }
  // A tab-1 reply: most lines are words without punctuation.
  if (result.sentences.length >= 2 && lists > result.sentences.length / 2) result.wordList = true;
  // No sentence has pinyin or English: it reads like plain text (the key is off).
  if (result.sentences.length && !result.sentences.some(s => s.pinyin || s.meaning)) result.plain = true;
}

// ---- A word list (tab 1's lesson format, or its AI reply): the second way to show a text ----
//   # Bài 12
//   天气 | tiānqì | weather
//   = 今天天气怎么样？ | Jīntiān tiānqì zěnmeyàng? | How's the weather today?
//   > 有 | yǒu → yóu | to have
// Every line of the list is its own row, in the file's order, with its own pinyin and English
// (spec §7). A word starts after 2 indent boxes; its "= " sentences and "> " parts after 4.
const WORD_INDENT = 2;
const UNDER_INDENT = 4;

// A "= " line is an example sentence of the line above it; "=>" and "==" lines are not.
function isExampleLine(line) {
  const s = String(line).trim();
  return /^=(?![=>])/.test(s) && CHINESE_CHAR.test(s);
}

// A "> " line (or ">> "): a part of the line above it.
function isPartLine(line) {
  const s = String(line).trim();
  return s.startsWith('>') && CHINESE_CHAR.test(s);
}

// A line of a word: Chinese in its first column with Chinese, and no punctuation there (a
// word, not a sentence).
function isWordLine(line) {
  const s = String(line).trim();
  if (!s || s.startsWith('#') || isPartLine(s) || isExampleLine(s) || !CHINESE_CHAR.test(s)) return false;
  const columns = stripLineDecoration(flagOf(s).text).split('|');
  const word = sentenceText(columns.find(c => CHINESE_CHAR.test(c))).text;
  return !/[。，、！？：；…—]/.test(word);
}

// True for a word list: a text with "|" columns and "= " or "> " lines, or one where most
// lines with Chinese are "word | pinyin | meaning" lines (a tab-1 reply or saved list). A
// passage reply has neither; a column of bare words without "|" stays plain text.
function isWordList(lines) {
  if (lines.some(l => isExampleLine(l) || isPartLine(l)) && lines.some(l => l.includes('|'))) return true;
  const chinese = lines.filter(l => CHINESE_CHAR.test(l) && !l.trim().startsWith('#'));
  const words = chinese.filter(isWordLine);
  return words.length >= 2 && words.length * 2 > chinese.length && words.filter(l => l.includes('|')).length * 2 > words.length;
}

// Every line with Chinese, in order, repeats kept: one paragraph each, so each starts a row.
// A line keeps its kind ('word', 'example' or 'part') and its indent. Its pinyin is the one as
// said ("yǒu → yóu" gives yóu); a part of speech column ("n.") is not part of the English.
function readWordList(lines, result, state) {
  let paragraph = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      // In a word list every "#" line is a lesson name ("# Bài 12"), never a title. Its
      // "# total" counts words, not lines, so it is not kept.
      const more = line.match(CONTINUE_LINE);
      if (more) result.continueFrom = Number(more[1]);
      else if (TOTAL_LINE.test(line)) result.continueFrom = null;
      else if (NOTHING_LINE.test(line)) result.nothing = line.match(NOTHING_LINE)[1].trim() || 'no reason given';
      else {
        const name = line.replace(/^#+/, '').split('|')[0].replace(/\s+/g, ' ').trim();
        if (name) state.names.push(name);
      }
      continue;
    }
    // No Chinese, or a "=>" / "==" line (not a sentence of the list), or an AI's change line
    // ("! 女朋友 part of speech: v. → n."): not a row.
    if (!CHINESE_CHAR.test(line) || (line.startsWith('=') && !isExampleLine(line)) || line.startsWith('!')) continue;
    const kind = isExampleLine(line) ? 'example' : isPartLine(line) ? 'part' : 'word';
    const { text: rest, unsure } = flagOf(kind === 'word' ? line : line.replace(/^(=|>+)\s*/, ''));
    const columns = stripLineDecoration(rest).split('|').map(c => c.trim());
    // A saved list's mark on a sentence the sheets do not print (tab 2); tab 3 shows every line.
    if (kind === 'example' && columns.length > 1 && columns[columns.length - 1].toLowerCase() === NOT_PRINTED) columns.pop();
    const at = columns.findIndex(c => CHINESE_CHAR.test(c));
    const { text, dropped } = sentenceText(kind === 'example' ? columns[at] : boxText(columns[at]));
    const { pinyin, said } = splitArrow(cleanText(columns[at + 1]));
    let english = columns.slice(at + 2);
    if (english.length && readPartOfSpeech(english[0]) !== null && (english.length > 1 || isPartOfSpeechAbbreviation(english[0]))) {
      english = english.slice(1);
    }
    paragraph++;
    result.sentences.push({
      paragraph, text, pinyin: said || pinyin, meaning: cleanText(english.join('; ')), unsure, dropped,
      kind, indent: kind === 'word' ? WORD_INDENT : UNDER_INDENT,
    });
  }
  result.fromWordList = true;
}

// A word list written back in its own format, so reading it again gives the same rows.
function toWordListText(passage, column) {
  const out = [];
  if (passage.name && passage.name !== 'Untitled') out.push(`# ${column(passage.name)}`);
  for (const s of passage.sentences || []) {
    const mark = s.kind === 'example' ? '= ' : s.kind === 'part' ? '> ' : '';
    // A "= " line always keeps a "|" (without one it would not be read as a sentence of the list).
    const line = `${mark}${s.text} | ${column(s.pinyin)} | ${column(s.meaning)}`.replace(/[ |]+$/, '');
    out.push((line.includes('|') ? line : `${line} |`) + (s.unsure ? ' ?' : ''));
  }
  return out.join('\n') + '\n';
}

// " ?" at the end of a line is the AI's "not sure" mark. Only after a space or "|": a "?" right
// after Chinese is the sentence's own question mark (你好吗？ is 你好吗? after NFKC).
function flagOf(line) {
  if (!/(\s|\|)\?+\s*$/.test(line)) return { text: line, unsure: false };
  return { text: takeQuestionMark(line).text, unsure: true };
}

// Plain text: each line with Chinese is a paragraph, cut into sentences after 。！？. A first line
// of at most 20 boxes without an end mark is the title.
function readPlain(lines, result, state) {
  let paragraph = 0;
  let first = true;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#')) {
      if (!readHashLine(line, result, state)) break;
      continue;
    }
    if (!CHINESE_CHAR.test(line)) continue;
    const { text: whole } = sentenceText(line);
    if (first && !result.title && [...whole].length <= 20 && !/[。！？!?.]/.test(line)) {
      result.title = makeTitle(line, '', [], state);
      first = false;
      continue;
    }
    first = false;
    paragraph++;
    for (const piece of cutSentences(line)) {
      if (!CHINESE_CHAR.test(piece)) continue;
      const { text, dropped } = sentenceText(piece);
      result.sentences.push({ paragraph, text, pinyin: '', meaning: '', unsure: false, dropped });
    }
  }
}

// "我有猫。它很小！" -> ["我有猫。", "它很小！"]. A closing quote stays with its sentence.
function cutSentences(line) {
  return line.match(/[^。！？!?]+(?:[。！？!?]+["'”’》]*)?|[。！？!?]+/g) || [];
}

// The boxes of a sentence column: Chinese characters (〇 too) and the 15 marks of PUNCTUATION.
// Unlike tab 1, no mark is trimmed at the start or the end (他说：). ASCII quotes become “ ” and
// ‘ ’ (opening first), a lone … or — becomes the two-box …… or ——, and everything else
// (digits, letters, brackets, ·) is listed in `dropped`, never printed.
function sentenceText(column) {
  let s = String(column ?? '');
  let double = 0;
  let single = 0;
  s = s.replace(/"/g, () => (double++ % 2 === 0 ? '\u201C' : '\u201D'));
  s = s.replace(/'/g, () => (single++ % 2 === 0 ? '\u2018' : '\u2019'));
  // A point or a colon between two digits (2.5, 3:00) is not a sentence mark.
  s = s.replace(/(\d)[.,:](?=\d)/g, '$1');
  // What is not printed: anything that is not a box character, a space or an ASCII mark.
  const dropped = [];
  for (const ch of s.replace(/\.{3}/g, '')) {
    if (/\s/.test(ch) || CHINESE_CHAR.test(ch) || PUNCTUATION.includes(ch) || ASCII_MARKS.includes(ch)) continue;
    if (!dropped.includes(ch)) dropped.push(ch);
  }
  let text = boxText(s, { trim: false });
  // A lone … or — is half of the two-box mark.
  text = text.replace(/…+/g, run => (run.length === 1 ? '……' : run)).replace(/—+/g, run => (run.length === 1 ? '——' : run));
  return { text, dropped };
}

function cleanText(text) {
  return String(text ?? '').replace(/\.\.\./g, '…').replace(/\s+/g, ' ').trim().replace(/^[-–—]+$/, '');
}

// True when the passage only repeats the prompts' example (the same title and sentences).
export function isPassageExample(passage) {
  const example = PASSAGE_PROMPT_EXAMPLE.sentences.map(s => s.text);
  const sentences = (passage.sentences || []).map(s => s.text);
  return sentences.length === example.length && sentences.every((text, i) => text === example[i]);
}

// The passage in the reply format, for Save passage and for keeping it in the browser. Reading
// it again gives the same passage.
export function toPassageText(passage) {
  const column = text => String(text ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
  if (passage.fromWordList) return toWordListText(passage, column);
  const out = [];
  if (passage.title) {
    out.push(`# ${[passage.title.text, column(passage.title.pinyin), column(passage.title.meaning)].join(' | ').replace(/[ |]+$/, '')}`);
  } else if (passage.name && passage.name !== 'Untitled') {
    out.push(`# ${column(passage.name).replace(/[\u3007\u3400-\u4DBF\u4E00-\u9FFF]/g, '')}`.trimEnd());
  }
  for (const s of passage.sentences || []) {
    const line = `${s.paragraph} | ${s.text} | ${column(s.pinyin)} | ${column(s.meaning)}`.replace(/[ |]+$/, '');
    out.push(line + (s.unsure ? ' ?' : ''));
  }
  out.push(`# total: ${(passage.sentences || []).length}`);
  return out.filter(line => line !== '#').join('\n') + '\n';
}

// The write prompt with its numbers filled in. values = { level: 1-6, length: 100|150|200|300,
// topic: text }.
export function passagePrompt(promptText, values) {
  const length = Number(values.length) || 150;
  const paragraphs = length <= 100 ? 2 : length <= 200 ? 3 : 4;
  const topic = String(values.topic ?? '').trim()
    || 'an everyday topic that suits the level: home, family, school, food, weather, a day out';
  const fill = {
    LEVEL: `HSK ${Number(values.level) || 1}`,
    MIN: Math.round(0.9 * length),
    MAX: Math.round(1.1 * length),
    PARAGRAPHS: paragraphs,
    TOPIC: topic,
  };
  return String(promptText).replace(/\{(LEVEL|MIN|MAX|PARAGRAPHS|TOPIC)\}/g, (_, key) => String(fill[key]));
}

// ---------------------------------------------------------------------------------------------
// The pinyin over each box (answer key)
// ---------------------------------------------------------------------------------------------

// One syllable per box of `text` ('' for a mark), or null when no syllable could be placed.
// Where a clause can't be aligned, its characters get null (the key leaves them blank, the
// check list warns). A wrong syllable is worse than none, so nothing is ever shifted.
//   alignPinyin('这儿是我家。', 'Zhèr shì wǒ jiā.') -> ['zhè', 'r', 'shì', 'wǒ', 'jiā', '']
export function alignPinyin(text, pinyin) {
  const boxes = [...String(text ?? '')];
  if (!boxes.length || !String(pinyin ?? '').trim()) return null;
  const result = boxes.map(ch => (CHINESE_CHAR.test(ch) ? null : ''));

  // Cut the sentence into clauses at ，、；：(and 。！？ inside it), the pinyin at , ; : . ! ?
  // (marks at the very end don't count). Clause k of the text goes with clause k of the pinyin.
  const textClauses = [];
  let current = [];
  boxes.forEach((ch, i) => {
    if (/[，、；：。！？]/.test(ch)) {
      if (current.length) textClauses.push(current);
      current = [];
    } else if (CHINESE_CHAR.test(ch)) {
      current.push(i);
    }
  });
  if (current.length) textClauses.push(current);
  const pinyinClauses = String(pinyin).replace(/[\s.,;:!?。，、；：！？…"“”'‘’]+$/, '')
    .split(/[,;:.!?，、；：。！？]/).map(p => p.trim()).filter(p => /[a-zA-Z\u00C0-\u024F]/.test(p));

  const place = (indexes, pinyinText) => {
    const chars = indexes.map(i => boxes[i]).join('');
    const syllables = alignClause(chars, pinyinText);
    if (!syllables) return false;
    indexes.forEach((i, k) => { result[i] = syllables[k]; });
    return true;
  };
  if (textClauses.length === pinyinClauses.length) {
    textClauses.forEach((indexes, k) => place(indexes, pinyinClauses[k]));
  } else {
    place(textClauses.flat(), pinyinClauses.join(' '));
  }
  return result.some(s => s) ? result : null;
}

// True when every character of the text got a syllable.
export function pinyinComplete(text, pinyin) {
  const syllables = alignPinyin(text, pinyin);
  return Boolean(syllables) && syllables.every(s => s !== null);
}

// One clause: Chinese characters only. splitPinyin first; then the r-ending (erhua) inside a
// clause: 这儿 "zhèr", 一点儿 "yìdiǎnr". The 儿 of an r-ending gets "r" (the owner's decision),
// also at the end of a clause (在那儿 zài nàr: zài nà r). 女儿 nǚ'ér keeps "ér".
function alignClause(chars, pinyin) {
  // 儿 on its own as an r-ending (a word list's "> 儿 | ér → r"): "r".
  if (chars === '儿' && /^r$/i.test(String(pinyin).trim())) return ['r'];
  const words = pinyinWords(pinyin);
  const syllables = splitPinyin(pinyin, chars);
  if (syllables) {
    // splitPinyin gives 儿 "ér" when the word was written one syllable short ("nàr").
    if (chars.endsWith('儿') && words.length && isErhuaWord(words[words.length - 1])) syllables[syllables.length - 1] = 'r';
    return syllables;
  }
  // 儿 after another character, and pinyin words with an r-ending: take the "r" off those words
  // and those 儿 out, split the rest, then give each such 儿 "r".
  const er = [...chars].map((ch, i) => (ch === '儿' && i > 0 ? i : -1)).filter(i => i >= 0);
  const erhua = words.filter(isErhuaWord);
  if (!er.length || erhua.length !== er.length) return null;
  const shorter = pinyinWordsAndGaps(pinyin).map(piece => (isErhuaWord(piece) ? piece.slice(0, -1) : piece)).join('');
  const rest = [...chars].filter((_, i) => !er.includes(i)).join('');
  const split = splitPinyin(shorter, rest);
  if (!split) return null;
  const out = [];
  let k = 0;
  [...chars].forEach((_, i) => out.push(er.includes(i) ? 'r' : split[k++]));
  return out;
}

const PINYIN_WORD = /[A-Za-z\u00C0-\u024F\u0300-\u036F:]+/g;

function pinyinWords(pinyin) {
  return String(pinyin ?? '').normalize('NFC').match(PINYIN_WORD) || [];
}

// The pinyin cut into words and the gaps between them, so it can be put together again.
function pinyinWordsAndGaps(pinyin) {
  return String(pinyin ?? '').normalize('NFC').split(/([A-Za-z\u00C0-\u024F\u0300-\u036F:]+)/).filter(p => p !== '');
}

// "zhèr", "nǎr", "yìdiǎnr", "wánr": a word that ends in r, can't be cut into syllables with
// the r, but can without it. Not "èr" (二) and not "ér" (女儿 nǚ'ér).
function isErhuaWord(word) {
  if (!/^[^\s]+[rR]$/.test(word) || !/[A-Za-z\u00C0-\u024F]/.test(word.slice(0, -1))) return false;
  const cuts = w => [1, 2, 3, 4, 5].some(n => splitPinyin(w, 'x'.repeat(n)));
  return !cuts(word) && cuts(word.slice(0, -1));
}

// ---------------------------------------------------------------------------------------------
// The 稿纸 line rules (§8)
// ---------------------------------------------------------------------------------------------

// Rows of boxes: [{ title: bool, cells: [{ ch, kind, joined, ref }] }].
// kind: 'char', 'mark', 'indent' or 'empty'. joined: the marks drawn at the right edge of this
// box (a mark that may not start the next row). ref = { s, i }: box i of sentence s (s = -1 for
// the title), to find its pinyin.
export function passageRows(passage, columns) {
  const rows = [];
  // The title: its own row (or rows), centred.
  if (passage.title && passage.title.text) {
    const boxes = [...passage.title.text];
    const cell = (ch, i) => ({ ch, kind: kindOf(ch), joined: [], ref: { s: -1, i } });
    if (boxes.length <= columns) {
      const start = Math.floor((columns - boxes.length) / 2);
      const cells = Array.from({ length: start }, emptyCell);
      boxes.forEach((ch, i) => cells.push(cell(ch, i)));
      while (cells.length < columns) cells.push(emptyCell());
      rows.push({ title: true, cells });
    } else {
      // Longer than a row (the check list warns): it wraps from box 0.
      for (let at = 0; at < boxes.length; at += columns) {
        const cells = boxes.slice(at, at + columns).map((ch, k) => cell(ch, at + k));
        while (cells.length < columns) cells.push(emptyCell());
        rows.push({ title: true, cells });
      }
    }
  }
  // The paragraphs: each starts a new row with 2 indent boxes (a word list's lines: 2 or 4); the
  // text runs on.
  for (const paragraph of paragraphsOf(passage)) {
    const tokens = paragraph.flatMap(({ s, text }) => [...text].map((ch, i) => ({ ch, ref: { s, i } })));
    // 2 indent boxes; a word list's "= " and "> " lines get 4 (§7).
    let row = Array.from({ length: Math.min(paragraph[0].indent || 2, columns - 1) }, indentCell);
    const finish = () => {
      while (row.length < columns) row.push(emptyCell());
      rows.push({ title: false, cells: row });
      row = [];
    };
    for (let t = 0; t < tokens.length; t++) {
      const token = tokens[t];
      const pair = (token.ch === '…' || token.ch === '—') && tokens[t + 1] && tokens[t + 1].ch === token.ch;
      if (row.length === columns) {
        // The row is full. A mark that may not start a row joins its last box (at most 2).
        const last = row[columns - 1];
        if (NO_START.includes(token.ch) && last.kind !== 'empty' && last.kind !== 'indent' && last.joined.length < 2) {
          last.joined.push(token.ch);
          continue;
        }
        finish();
      }
      // “‘《 may not end a row, and …… —— are never split: the last box stays empty.
      if (row.length === columns - 1 && (NO_END.includes(token.ch) || pair)) finish();
      row.push({ ch: token.ch, kind: kindOf(token.ch), joined: [], ref: token.ref });
      if (pair) {
        t++;
        row.push({ ch: tokens[t].ch, kind: 'mark', joined: [], ref: tokens[t].ref });
      }
    }
    if (row.length) finish();
  }
  return rows;
}

function kindOf(ch) {
  return PUNCTUATION.includes(ch) ? 'mark' : 'char';
}

function emptyCell() {
  return { ch: '', kind: 'empty', joined: [] };
}

function indentCell() {
  return { ch: '', kind: 'indent', joined: [] };
}

// The sentences grouped by paragraph: [[{ s, text }], …]. A new paragraph number starts a
// new paragraph.
function paragraphsOf(passage) {
  const groups = [];
  let last = null;
  (passage.sentences || []).forEach((sentence, s) => {
    if (!sentence.text) return;
    if (last === null || sentence.paragraph !== last) groups.push([]);
    last = sentence.paragraph;
    groups[groups.length - 1].push({ s, text: sentence.text, indent: sentence.indent });
  });
  return groups;
}

// ---------------------------------------------------------------------------------------------
// Page layout (§9, §11)
// ---------------------------------------------------------------------------------------------

// The geometry of each box size (mm; §9.2): boxes per row, grid left edge, pinyin line height,
// row pitch (pinyin line + box), and the pinyin size of the answer key (pt).
const GEOMETRY = {
  10: { columns: 18, left: 15, pinyin: 6, pinyinSize: 10 },
  12: { columns: 15, left: 15, pinyin: 7, pinyinSize: 11 },
  8.5: { columns: 20, left: 20, pinyin: 6, pinyinSize: 9 },
};
const FIRST_ROW_TOP = 23;      // mm: the first pinyin line starts here
const LOWEST_BOX = 280;        // mm: no box goes below this
const HEADER_Y = 14;           // mm: header baseline
const LEGEND_Y = 19.5;         // mm: legend baseline
const LIST_FIRST_Y = 28;       // mm: the sentence list on a page of its own starts here
const LIST_LOWEST_Y = 283;     // mm: the lowest baseline of the sentence list

// The colours of both modes (§9.3).
const COLOURS = {
  colour: {
    grid: '#c0392b', indent: '#fff3c4', mark: '#dce9f7', pinyin: '#1f4e8c',
    legend: 'One box per character and per punctuation mark. Yellow = 2-box indent. Blue = punctuation box.',
  },
  bw: {
    grid: '#666666', indent: null, mark: '#dcdcdc', pinyin: '#000000',
    legend: 'One box per character and per punctuation mark. Hatched = 2-box indent. Grey = punctuation box.',
  },
};
const GREY_TEXT = '#555555';
const BLACK = '#000000';

export const PART_LABELS = {
  practice: '写拼音 xiě pīnyīn · Write the pinyin above each character',
  key: "答案 dá'àn · Answer key",
};

// The geometry of one box size, in mm (the numbers of §9.2).
export function passageGeometry(box) {
  const size = GEOMETRY[box] ? box : 10;
  const g = GEOMETRY[size];
  const pitch = g.pinyin + size;
  return { box: size, ...g, pitch, rowsPerPage: Math.floor((LOWEST_BOX - FIRST_ROW_TOP) / pitch) };
}

// mm from the page top -> points from the page bottom.
function fromTop(mm) {
  return PAGE_HEIGHT - mm * MM;
}

// The pages of the PDF: { style, pages }. Each page: fills, hatch, crosses (none), chars, grid,
// marks (none), texts, in PDF points from the bottom-left. options = { box: 10 | 12 | 8.5,
// colour: 'colour' | 'bw', parts: { practice, key } }. Each part starts on a new page; page
// numbers run through the whole PDF.
export function layoutPassage(passage, options = {}) {
  const g = passageGeometry(options.box);
  const mode = options.colour === 'bw' ? 'bw' : 'colour';
  let colours = COLOURS[mode];
  // A word list's lines have 2 or 4 indent boxes.
  if (passage.fromWordList) colours = { ...colours, legend: colours.legend.replace('2-box indent', 'indent (2 boxes for a word, 4 under it)') };
  const parts = options.parts || { practice: true, key: true };
  const rows = passageRows(passage, g.columns);
  const syllables = boxSyllables(passage);
  const style = {
    box: g.box * MM,
    grid: { color: colours.grid, width: 0.6 },
    hatch: { color: '#8c8c8c', width: 0.4 },
  };
  const pages = [];
  if (parts.practice) {
    const count = Math.max(1, Math.ceil(rows.length / g.rowsPerPage));
    for (let p = 0; p < count; p++) {
      const pageRows = rows.slice(p * g.rowsPerPage, (p + 1) * g.rowsPerPage);
      // Rows after the text stay as empty grid (extra practice).
      while (pageRows.length < g.rowsPerPage) pageRows.push({ title: false, cells: Array.from({ length: g.columns }, emptyCell) });
      pages.push(gridPage(pageRows, g, colours, 'practice', null));
    }
  }
  if (parts.key) {
    const count = Math.max(1, Math.ceil(rows.length / g.rowsPerPage));
    let page = null;
    for (let p = 0; p < count; p++) {
      page = gridPage(rows.slice(p * g.rowsPerPage, (p + 1) * g.rowsPerPage), g, colours, 'key', syllables);
      pages.push(page);
    }
    addSentenceList(pages, page, passage, g, colours);
  }
  // The header of every page: "<name>  ·  <part>". The page number is in the footer (draw.js).
  pages.forEach(page => {
    page.texts.unshift(
      { text: `${passage.name || 'Untitled'}  ·  ${PART_LABELS[page.part]}`, x: g.left * MM, y: fromTop(HEADER_Y), size: 12,
        font: 'print', color: BLACK, maxWidth: g.columns * g.box * MM },
    );
  });
  return { style, pages };
}

// The pinyin of every box: syllables[s][i] for box i of sentence s, and syllables.title.
function boxSyllables(passage) {
  const out = (passage.sentences || []).map(s => alignPinyin(s.text, s.pinyin) || []);
  out.title = passage.title ? alignPinyin(passage.title.text, passage.title.pinyin) || [] : [];
  return out;
}

// One page of grid rows. syllables = null on the practice page (empty pinyin lines).
function gridPage(rows, g, colours, part, syllables) {
  const page = { part, fills: [], hatch: [], crosses: [], chars: [], grid: [], marks: [], texts: [], rowsUsed: rows.length };
  const box = g.box * MM;
  const left = g.left * MM;
  const right = left + g.columns * box;
  page.texts.push({
    text: colours.legend, x: left, y: fromTop(LEGEND_Y), size: 8.5, font: 'print', color: GREY_TEXT, maxWidth: right - left,
  });
  rows.forEach((row, r) => {
    const top = FIRST_ROW_TOP + r * g.pitch + g.pinyin;        // the box row's top, mm from the page top
    const yTop = fromTop(top);
    const yBottom = fromTop(top + g.box);
    // Box lines: the top and bottom of the row, and the lines between its boxes. None crosses a
    // pinyin line.
    page.grid.push({ x1: left, y1: yTop, x2: right, y2: yTop }, { x1: left, y1: yBottom, x2: right, y2: yBottom });
    for (let c = 0; c <= g.columns; c++) {
      const x = left + c * box;
      page.grid.push({ x1: x, y1: yBottom, x2: x, y2: yTop });
    }
    row.cells.forEach((cell, c) => {
      const x = left + c * box;
      const cx = x + box / 2;
      const cy = yBottom + box / 2;
      const joined = cell.joined.length > 0;
      // Shading: the indent and the punctuation boxes (not a box that received marks).
      if (cell.kind === 'indent') {
        if (colours.indent) page.fills.push({ x, y: yBottom, width: box, height: box, color: colours.indent });
        else page.hatch.push(...hatchLines(x, yBottom, box));
      } else if (cell.kind === 'mark' && !joined) {
        page.fills.push({ x, y: yBottom, width: box, height: box, color: colours.mark });
      }
      if (cell.ch) {
        // A box with joined marks: its character at 90%, 0.08 box left of the centre.
        page.chars.push({
          ch: cell.ch, cx: joined ? cx - 0.08 * box : cx, cy, font: cell.kind === 'mark' ? 'print' : 'kai',
          scale: joined ? 0.9 : 1,
        });
      }
      // Each joined mark: normal size, centred 0.2 box right of the row's right edge (the ink of
      // 。 and ， crosses the edge, as in the guide); a second one 0.4 box further right.
      cell.joined.forEach((mark, k) => {
        page.chars.push({ ch: mark, cx: right + (0.2 + 0.4 * k) * box, cy, font: 'print', scale: 1 });
      });
      // The answer key: the syllable over its box.
      if (syllables && cell.ref && cell.kind === 'char') {
        const list = cell.ref.s === -1 ? syllables.title : syllables[cell.ref.s];
        const syllable = list && list[cell.ref.i];
        if (syllable) {
          page.texts.push({
            text: syllable.toLowerCase(), x: cx, y: yTop + 0.33 * g.pinyin * MM, size: g.pinyinSize, font: 'print',
            color: colours.pinyin, align: 'center', maxWidth: box - 1 * MM,
          });
        }
      }
    });
  });
  return page;
}

// The hatch of an indent box in black and white: three lines parallel to the lower-left to
// upper-right diagonal (the diagonal itself, and the lines between the middles of the edges).
function hatchLines(x, y, box) {
  const h = box / 2;
  return [
    { x1: x, y1: y, x2: x + box, y2: y + box },
    { x1: x + h, y1: y, x2: x + box, y2: y + h },
    { x1: x, y1: y + h, x2: x + h, y2: y + box },
  ];
}

// The key's sentence list: a heading, then each sentence on 3 lines (the sentence, its pinyin,
// its English). It starts 10 mm under the last used row, or on a new page when fewer than 3
// sentences fit there. A sentence's lines never split across pages.
function addSentenceList(pages, lastPage, passage, g, colours) {
  const left = g.left * MM;
  const width = g.columns * g.box * MM;
  const indent = 6 * MM;
  const title = passage.title;
  const heading = title
    ? [title.text, title.pinyin, title.meaning ? `- ${title.meaning}` : ''].filter(Boolean).join('   ')
    : '句子 jùzi · Sentences';
  // Every sentence as its lines (mm offsets from its first baseline) and the gap before it.
  const blocks = (passage.sentences || []).map((s, k) => {
    const lines = [{ text: `${k + 1}. ${s.text}`, size: 11, color: BLACK, x: left }];
    if (s.pinyin) lines.push({ text: s.pinyin, size: 10, color: colours.pinyin, x: left + indent });
    if (s.meaning) lines.push({ text: `- ${s.meaning}`, size: 10, color: GREY_TEXT, x: left + indent });
    // In a word list each line is a paragraph: only a word starts a new group there.
    const newParagraph = k > 0 && (passage.fromWordList ? s.kind === 'word' : s.paragraph !== passage.sentences[k - 1].paragraph);
    return { lines, gap: k === 0 ? 0 : 2.5 + (newParagraph ? 4 : 0) };
  });
  const LINE = 5;               // mm between the lines of a sentence
  const HEADING_GAP = 7;        // mm from the heading to the first sentence
  const height = block => (block.lines.length - 1) * LINE;

  // Where the list starts: 10 mm under the last used row of the last key page, when at least
  // 3 sentences fit there (or all, when there are fewer).
  const lastRowBottom = FIRST_ROW_TOP + lastPage.rowsUsed * g.pitch;
  let y = lastRowBottom + 10;
  let fit = 0;
  let probe = y + HEADING_GAP;
  for (const [k, block] of blocks.entries()) {
    probe += block.gap + (k ? LINE : 0);
    if (probe + height(block) > LIST_LOWEST_Y) break;
    fit++;
    probe += height(block);
  }
  let page = lastPage;
  if (fit < Math.min(3, blocks.length) || lastPage.rowsUsed === 0) {
    page = listPage(pages);
    y = LIST_FIRST_Y;
  }
  page.texts.push({ text: heading, x: left, y: fromTop(y), size: 12, font: 'print', color: BLACK, maxWidth: width });
  y += HEADING_GAP - LINE;
  for (const block of blocks) {
    y += LINE + block.gap;
    if (y + height(block) > LIST_LOWEST_Y) {
      page = listPage(pages);
      y = LIST_FIRST_Y;
    }
    block.lines.forEach((line, i) => {
      page.texts.push({
        text: line.text, x: line.x, y: fromTop(y + i * LINE), size: line.size, font: 'print', color: line.color,
        maxWidth: width - (line.x - left),
      });
    });
    y += height(block);
  }
}

// A new page of the key for the sentence list only (its header is added with the others).
function listPage(pages) {
  const page = { part: 'key', fills: [], hatch: [], crosses: [], chars: [], grid: [], marks: [], texts: [], rowsUsed: 0 };
  pages.push(page);
  return page;
}

// For the summary: { boxes, rows, pages: { practice, key } }.
export function passageStats(passage, options = {}) {
  const g = passageGeometry(options.box);
  const boxes = (passage.sentences || []).reduce((sum, s) => sum + [...s.text].length, 0);
  const rows = passageRows(passage, g.columns).length;
  const count = part => layoutPassage(passage, { ...options, parts: { practice: part === 'practice', key: part === 'key' } }).pages.length;
  return { boxes, rows, pages: { practice: count('practice'), key: count('key') } };
}

// True when the answer key can be made: some sentence has pinyin.
export function hasPinyin(passage) {
  return (passage.sentences || []).some(s => s.pinyin);
}

// ---------------------------------------------------------------------------------------------
// The checks (§10)
// ---------------------------------------------------------------------------------------------

// fontChars, common: Sets of characters (data/font-chars.txt, data/common3500.txt); columns:
// boxes per row. Returns { errors: [text] (for the whole passage), title: { warnings, errors },
// sentences: [{ warnings, errors }] }. Any error turns Make PDF off.
export function passageChecks(passage, { fontChars, common, columns }) {
  const isCommon = ch => ch === '〇' || !common || !common.size || common.has(ch);
  const inFonts = ch => !fontChars || !fontChars.size || fontChars.has(ch);
  const checkText = (text, warnings, errors) => {
    const chars = [...chineseChars(text)];
    const missing = [...new Set(chars.filter(ch => !inFonts(ch)))];
    if (missing.length) errors.push(`Not in the app\u2019s fonts: ${missing.join(' ')} (a traditional or rare character?)`);
    const unusual = [...new Set(chars.filter(ch => !isCommon(ch)))];
    if (unusual.length) warnings.push(`Unusual character: ${unusual.join(' ')}`);
  };
  const errors = [];
  const all = (passage.title ? passage.title.text : '') + (passage.sentences || []).map(s => s.text).join('');
  if (!chineseChars(all)) errors.push('There is no Chinese text to print.');
  const boxes = (passage.sentences || []).reduce((sum, s) => sum + [...s.text].length, 0);
  if (boxes > MOST_PASSAGE_BOXES) errors.push(`Too long (${boxes} boxes): ask for a shorter text, or copy it in parts.`);

  const title = { warnings: [], errors: [] };
  if (passage.title) {
    checkText(passage.title.text, title.warnings, title.errors);
    if ([...passage.title.text].length > columns) title.warnings.push(`The title is longer than a row (${columns} boxes): it wraps`);
    if (passage.title.pinyin && !pinyinComplete(passage.title.text, passage.title.pinyin)) {
      title.warnings.push('The pinyin does not fit the characters: the answer key leaves it blank');
    }
  }
  const keyed = hasPinyin(passage);
  const sentences = (passage.sentences || []).map(s => {
    const warnings = [];
    const sentenceErrors = [];
    if (s.unsure) warnings.push('The AI was not sure (?)');
    checkText(s.text, warnings, sentenceErrors);
    if (!passage.plain) {
      const lacking = [s.pinyin ? '' : 'pinyin', s.meaning ? '' : 'English'].filter(Boolean);
      if (lacking.length) warnings.push(`No ${lacking.join(' and no ')}`);
    }
    if (keyed && s.pinyin && !pinyinComplete(s.text, s.pinyin)) {
      warnings.push(alignPinyin(s.text, s.pinyin)
        ? 'The pinyin of a clause does not fit its characters: the answer key leaves that clause blank'
        : 'The pinyin does not fit the characters: the answer key leaves this sentence blank');
    }
    if (s.dropped && s.dropped.length) warnings.push(`Not printed: ${s.dropped.join(' ')}`);
    return { warnings, errors: sentenceErrors };
  });
  return { errors, title, sentences };
}
