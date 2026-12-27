// The grammar file: an AI's summary of a grammar chat, one tag per line (prompts/grammar.txt),
// read into the parts of a Grammar sheet (js/grammar-sheet.js draws them). No browser APIs,
// so Node can test it.
//
//   # 在 | zài | Grammar                     the title, once, first
//   level: HSK 1 | both                       the HSK level and spoken / written / both
//   intro: …                                  what the grammar word does
//   ## Verb | 动词 | to be at                  a section: name, Chinese term, gloss
//   pattern: person + 在 + place              a pattern; 3 = examples under it
//   = 我在家。 | Wǒ zài jiā. | I'm at home.   an example: hanzi | pinyin | English
//   note: / tone: / check:                    a tip, a tone change, something uncertain
//   negative: / question:                     the pattern negated / as a question, then one =
//   rule: a | b    compare: a | b             a row of a two-column table
//   wrong: 他在在家睡觉。                       a mistake, then on the next line
//   right: 他在家睡觉。 | … | …                 its correction
//   quiz: 我＿家。 | 在 | I'm at home.          a gap sentence | its answer | English
//
// A line that is wrong is reported with its line number; everything that can be read is still
// printed (the owner's decision).

import { boxText } from './extract.js';
import { sentencePinyinFits } from './listedit.js';
import { readPartOfSpeech, partsOfSpeechOf, NO_PART_OF_SPEECH } from './parts-of-speech.js';

export const GRAMMAR_TAGS = ['level', 'intro', 'pattern', 'note', 'negative', 'question', 'rule', 'compare', 'tone',
  'wrong', 'right', 'quiz', 'check'];
export const GRAMMAR_EXAMPLE_MAX = 30;      // boxes (characters and punctuation) in an example
export const GRAMMAR_EXAMPLES_PER_PATTERN = 3;
export const QUIZ_GAP = '＿';

const CHINESE = /[\u3007\u3400-\u4DBF\u4E00-\u9FFF]/;
const CHINESE_RUNS = /[\u3007\u3400-\u4DBF\u4E00-\u9FFF]+/g;
const GAP = /[＿_]+|（\s*）|\(\s*\)/;

// The characters the print font has besides Chinese (CLAUDE.md, Fonts): anything else would
// print as an empty box, so the sheet shows "?" and the check says so.
export function printable(ch) {
  const c = ch.codePointAt(0);
  return (c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0x24f) || (c >= 0x300 && c <= 0x36f) ||
    (c >= 0x2010 && c <= 0x2027) || c === 0x2192 || (c >= 0x3000 && c <= 0x303f) || (c >= 0xff01 && c <= 0xff5e) ||
    (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x4e00 && c <= 0x9fff);
}

// Kangxi radicals and compatibility forms that look like normal characters (⼥ → 女), and
// common arrows an AI may write, become what the fonts have.
function tidy(text) {
  return String(text ?? '')
    .replace(/[\u2E80-\u2FDF\uF900-\uFAFF]/g, ch => ch.normalize('NFKC'))
    .replace(/\s*(=>|⇒|⟶|➔|➜)\s*/g, ' → ')
    .replace(/[✓✔✗✘❌]/g, '')
    .replace(/\t/g, ' ');
}

// The lines to read: when the text has code fences (```), only the lines inside them.
// Returns [{ text, number }] with the line numbers of the pasted text.
function linesToRead(text) {
  const all = String(text ?? '').replace(/\r\n?/g, '\n').split('\n').map((line, i) => ({ text: line, number: i + 1 }));
  const fence = /^\s*(```|~~~)/;
  if (!all.some(line => fence.test(line.text))) return all;
  const inside = [];
  let open = false;
  for (const line of all) {
    if (fence.test(line.text)) open = !open;
    else if (open) inside.push(line);
  }
  return inside.length ? inside : all.filter(line => !fence.test(line.text));
}

function columns(text) {
  return text.replace(/｜/g, '|').split('|').map(part => part.trim());
}

// The Chinese words of the title: 在, or 的 / 地 / 得 → ['的', '地', '得'].
function titleWords(word) {
  return [...new Set(String(word ?? '').match(CHINESE_RUNS) || [])];
}

// A short English name of a part of speech ("noun (names, places …)" → "Noun").
function shortName(en) {
  const s = en.split(' (')[0];
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// The parts of speech a grammar word has, from its sections: a section whose Chinese term
// (动词) or name (Verb) is a part of speech. [{ abbr, zh, pinyin, en }]
export function wordClasses(doc) {
  const found = [];
  for (const section of doc.sections) {
    let value = readPartOfSpeech(section.term);
    if (!value || value === NO_PART_OF_SPEECH) value = readPartOfSpeech(section.name);
    if (!value || value === NO_PART_OF_SPEECH) continue;
    for (const pos of partsOfSpeechOf(value)) {
      if (!found.some(other => other.abbr === pos.abbr)) found.push({ ...pos, en: shortName(pos.en) });
    }
  }
  return found;
}

// "both" → "Spoken and written".
export function registerText(register) {
  const s = String(register ?? '').trim().toLowerCase();
  if (!s) return '';
  if (/both|spoken\s*(and|&|\/|,)\s*written|written\s*(and|&|\/|,)\s*spoken/.test(s)) return 'Spoken and written';
  if (/spoken|oral|colloquial|口语/.test(s)) return 'Spoken';
  if (/written|formal|书面/.test(s)) return 'Written';
  return register.trim();
}

// Reads a grammar file.
//   options.fontChars: the Chinese characters both fonts have (data/font-chars.txt); a line
//   with a character outside it is reported and not printed.
// Returns {
//   word, pinyin, label, name (e.g. "在 zài"), title (e.g. "Grammar · 在 zài"), words (the
//   title's Chinese words), level { hsk, register } or null,
//   head: blocks before the first section (intro, check, note),
//   sections: [{ name, term, gloss, line, blocks }],
//   quiz: the quiz blocks, numbered from 1,
//   problems: [{ line, kind: 'warning' | 'error', message }], sorted by line,
//   counts: { sections, examples, quiz, lines (read) }
// }
// Blocks: { type: 'tip', tag: 'intro'|'note'|'tone'|'check', lines: [text] }
//         { type: 'pattern', tag: 'pattern'|'negative'|'question', slots: [text], examples }
//         { type: 'example', text, pinyin, meaning }
//         { type: 'table', tag: 'rule'|'compare', rows: [[left, right]] }
//         { type: 'mistake', wrong (text or ''), right ({ text, pinyin, meaning } or null) }
//         { type: 'quiz', number, before, after, answer, meaning }
export function readGrammar(text, fallbackName = '', options = {}) {
  const fontChars = options.fontChars && options.fontChars.size ? options.fontChars : null;
  const doc = {
    word: '', pinyin: '', label: 'Grammar', name: '', title: '', words: [], level: null, echoedPrompt: false,
    head: [], sections: [], quiz: [], problems: [], counts: { sections: 0, examples: 0, quiz: 0, lines: 0 },
  };
  const problem = (line, kind, message) => doc.problems.push({ line, kind, message });
  let section = null;     // the section being read
  let owner = null;       // the pattern, negative or question the next = lines belong to
  let titleLine = 0;
  const blocks = () => (section ? section.blocks : doc.head);
  const last = () => blocks()[blocks().length - 1];
  const patterns = [];    // every pattern block with its line number, to count its examples

  // A Chinese sentence column: its characters and punctuation, one box each.
  const sentence = (column, number, what) => {
    const raw = tidy(column);
    const boxes = boxText(raw, { trim: false });
    if (boxes && /[A-Za-z]/.test(raw)) problem(number, 'warning', `Letters in the Chinese ${what} were left out.`);
    return boxes;
  };
  const checkPinyin = (boxes, pinyin, number, what) => {
    if (!pinyin) return;
    const chars = [...boxes].filter(ch => CHINESE.test(ch)).join('');
    if (!sentencePinyinFits(pinyin, chars)) {
      problem(number, 'warning', `The pinyin of this ${what} does not fit its characters (one syllable each).`);
    }
  };
  const usesTitle = (boxes, number, what) => {
    if (doc.words.length && !doc.words.some(word => boxes.includes(word))) {
      problem(number, 'warning', `This ${what} does not use ${doc.words.join(' / ')}.`);
    }
  };
  const threeParts = (cols, number, what) => {
    if (cols.length !== 3) {
      problem(number, 'warning', `A ${what} needs three parts: hanzi | pinyin | English (this one has ${cols.length}).`);
    }
  };

  // The prompt itself, pasted back by mistake: nothing to read.
  if (/LINE TAGS \(one tag per line/.test(String(text ?? ''))) {
    doc.echoedPrompt = true;
    doc.name = 'Grammar';
    doc.title = 'Grammar';
    return doc;
  }

  for (const { text: rawLine, number } of linesToRead(text)) {
    const line = rawLine.trim();
    if (!line) continue;
    doc.counts.lines++;

    // Characters the fonts don't have: the line is not printed.
    if (fontChars) {
      const missing = [...new Set([...tidy(line)].filter(ch => CHINESE.test(ch) && !fontChars.has(ch)))];
      if (missing.length) {
        problem(number, 'error', `${missing.join(' ')} is not in the app's fonts (a traditional or rare character?): ` +
          'this line is not printed.');
        continue;
      }
    }
    // Symbols the fonts don't have, on a line that is printed: shown as "?".
    const tag0 = line.match(/^-?\s*([A-Za-z][A-Za-z ]*?)\s*[:：]/);
    const printed = /^#/.test(line) || /^[=＝](?![=>])/.test(line) || (tag0 && GRAMMAR_TAGS.includes(tag0[1].toLowerCase()));
    const odd = [...new Set([...tidy(line)].filter(ch => !printable(ch) && !/\s/.test(ch)))];
    if (printed && odd.length) problem(number, 'warning', `The fonts can't print ${odd.join(' ')}: it is shown as “?”.`);

    // # title, ## section
    const heading = line.match(/^(#{1,3})\s*(.*)$/);
    if (heading) {
      const cols = columns(tidy(heading[2]));
      if (heading[1] === '#' && !titleLine && !section) {
        titleLine = number;
        doc.word = cols[0] || '';
        doc.pinyin = cols[1] || '';
        if (cols[2]) doc.label = cols[2];
        doc.words = titleWords(doc.word);
        if (!doc.words.length) problem(number, 'warning', 'The title has no Chinese word, so no word is shown in black.');
        continue;
      }
      if (heading[1] === '#') problem(number, 'warning', 'A second title line: read as a section.');
      if (/^total\b/i.test(cols[0])) continue;   // "# total: N" from another reply format
      section = { name: cols[0] || 'Section', term: cols[1] || '', gloss: cols.slice(2).join(' | '), line: number, blocks: [] };
      doc.sections.push(section);
      owner = null;
      continue;
    }

    // = example
    if (/^[=＝](?![=>])/.test(line)) {
      const cols = columns(line.slice(1));
      threeParts(cols, number, 'example');
      const boxes = sentence(cols[0], number, 'example');
      if (!boxes) {
        problem(number, 'warning', 'An example line with no Chinese: not printed.');
        continue;
      }
      const length = [...boxes].length;
      if (length > GRAMMAR_EXAMPLE_MAX) {
        problem(number, 'warning', `This example has ${length} characters; the prompt asks for ${GRAMMAR_EXAMPLE_MAX} at most.`);
      }
      const example = { type: 'example', text: boxes, pinyin: tidy(cols[1] || ''), meaning: tidy(cols.slice(2).join(' | ')) };
      checkPinyin(boxes, example.pinyin, number, 'example');
      usesTitle(boxes, number, 'example');
      if (owner) owner.examples++;
      blocks().push(example);
      doc.counts.examples++;
      continue;
    }

    const tagged = line.match(/^-?\s*([A-Za-z][A-Za-z ]*?)\s*[:：]\s*(.*)$/);
    if (!tagged) {
      problem(number, 'warning', 'Not a grammar line (no tag such as note: or pattern:): not printed.');
      continue;
    }
    const tag = tagged[1].toLowerCase();
    const rest = tidy(tagged[2]).trim();
    if (!GRAMMAR_TAGS.includes(tag)) {
      problem(number, 'warning', `Unknown tag “${tagged[1]}:”: not printed.`);
      continue;
    }
    if (!rest) {
      problem(number, 'warning', `“${tag}:” with nothing after it: not printed.`);
      continue;
    }

    if (tag === 'level') {
      const cols = columns(rest);
      doc.level = { hsk: cols[0] || '', register: cols[1] || '' };
      if (section) problem(number, 'warning', 'level: belongs at the top, under the title (it is still used).');
    } else if (tag === 'intro' || tag === 'note' || tag === 'tone' || tag === 'check') {
      const before = last();
      if (before && before.type === 'tip' && before.tag === tag) before.lines.push(rest);
      else blocks().push({ type: 'tip', tag, lines: [rest] });
    } else if (tag === 'pattern' || tag === 'negative' || tag === 'question') {
      const slots = rest.split(/\s*[+＋]\s*/).map(slot => slot.trim()).filter(Boolean);
      const block = { type: 'pattern', tag, slots, examples: 0 };
      blocks().push(block);
      owner = block;
      patterns.push({ block, number });
    } else if (tag === 'rule' || tag === 'compare') {
      const cols = columns(rest);
      if (cols.length !== 2) {
        problem(number, 'warning', `A ${tag}: line needs two parts: left | right (this one has ${cols.length}).`);
      }
      const row = [cols[0], cols.slice(1).join(' | ')];
      const before = last();
      if (before && before.type === 'table' && before.tag === tag) before.rows.push(row);
      else blocks().push({ type: 'table', tag, rows: [row] });
    } else if (tag === 'wrong') {
      const boxes = sentence(rest, number, 'sentence');
      if (!boxes) {
        problem(number, 'warning', 'A wrong: line with no Chinese: not printed.');
        continue;
      }
      blocks().push({ type: 'mistake', wrong: boxes, right: null, line: number });
    } else if (tag === 'right') {
      const cols = columns(rest);
      threeParts(cols, number, 'right: line');
      const boxes = sentence(cols[0], number, 'sentence');
      if (!boxes) {
        problem(number, 'warning', 'A right: line with no Chinese: not printed.');
        continue;
      }
      const right = { text: boxes, pinyin: cols[1] || '', meaning: cols.slice(2).join(' | ') };
      checkPinyin(boxes, right.pinyin, number, 'sentence');
      const before = last();
      if (before && before.type === 'mistake' && !before.right) before.right = right;
      else {
        problem(number, 'warning', 'A right: line with no wrong: line right above it.');
        blocks().push({ type: 'mistake', wrong: '', right, line: number });
      }
    } else if (tag === 'quiz') {
      const cols = columns(rest);
      if (cols.length !== 3) {
        problem(number, 'warning', `A quiz: line needs three parts: sentence with ＿ | answer | English (this one has ${cols.length}).`);
      }
      const gap = cols[0].match(GAP);
      if (!gap) problem(number, 'warning', 'A quiz: line with no ＿ gap: the gap is put at the end.');
      const beforeText = gap ? cols[0].slice(0, gap.index) : cols[0];
      const afterText = gap ? cols[0].slice(gap.index + gap[0].length) : '';
      const quiz = {
        type: 'quiz', number: doc.quiz.length + 1,
        before: boxText(beforeText, { trim: false }), after: boxText(afterText, { trim: false }),
        answer: (cols[1] || '').trim(), meaning: cols.slice(2).join(' | '),
      };
      if (!quiz.before && !quiz.after) {
        problem(number, 'warning', 'A quiz: line with no Chinese: not printed.');
        continue;
      }
      if (!quiz.answer) problem(number, 'warning', 'A quiz: line with no answer.');
      blocks().push(quiz);
      doc.quiz.push(quiz);
    }
    // A table, tip or mistake between a pattern and its examples does not end the pattern:
    // the = lines after it still belong to it (a note may sit between two examples).
  }

  // Checks that need the whole file.
  if (!titleLine) problem(1, 'warning', 'No title line (# 在 | zài | Grammar): the sheet has no word in its header.');
  for (const { block, number } of patterns) {
    if (block.tag === 'pattern' && block.examples !== GRAMMAR_EXAMPLES_PER_PATTERN) {
      problem(number, 'warning', `This pattern has ${block.examples} example(s); the prompt asks for ${GRAMMAR_EXAMPLES_PER_PATTERN}.`);
    } else if (block.tag !== 'pattern' && block.examples === 0) {
      problem(number, 'warning', `This ${block.tag}: line has no example under it.`);
    }
  }
  for (const part of [doc.head, ...doc.sections.map(s => s.blocks)]) {
    for (const block of part) {
      if (block.type === 'mistake' && !block.right) {
        problem(block.line, 'warning', 'A wrong: line with no right: line under it: printed without its correction.');
      }
    }
  }
  doc.problems.sort((a, b) => a.line - b.line);
  doc.counts.sections = doc.sections.length;
  doc.counts.quiz = doc.quiz.length;
  doc.name = [doc.word, doc.pinyin].filter(Boolean).join(' ') || String(fallbackName || '').trim() || 'Grammar';
  doc.title = `${doc.label || 'Grammar'} · ${doc.name}`;
  return doc;
}

// True when the file gave nothing to print.
export function grammarIsEmpty(doc) {
  return !doc.word && !doc.sections.length && !doc.head.length;
}

// A one-line summary for the Sheet tab: "在 zài: 7 sections, 18 examples, 3 quiz questions".
export function grammarSummary(doc) {
  const parts = [`${doc.counts.sections} section(s)`, `${doc.counts.examples} example(s)`];
  if (doc.counts.quiz) parts.push(`${doc.counts.quiz} quiz question(s) with answers`);
  return `${doc.name}: ${parts.join(', ')}`;
}
