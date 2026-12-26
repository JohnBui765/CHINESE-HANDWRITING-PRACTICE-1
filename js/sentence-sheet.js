// The sentence sheet: every sentence of the list in its own block, to copy it by hand as one
// unit. The phrase it was written for is above it, in KaiTi. No browser APIs and no PDF
// library, so Node tests can check the numbers directly.
//
//   请问   qǐngwèn   - excuse me; may I ask         label: the phrase in KaiTi, then its pinyin
//   ┌────┬────┬────┬────┬ … ┐                      and meaning in the print font
//   │ 请 │ 问 │ ， │ 您 │   │   KaiTi row (the phrase's boxes are underlined)
//   │ 请 │ 问 │ ， │ 您 │   │   print row (a long sentence: KaiTi row, print row, KaiTi row, …)
//   │    │    │    │    │   │   copies: empty rows, one line of the sentence for each copy
//   └────┴────┴────┴────┴ … ┘
//   Qǐngwèn, nín shì Zhōngguó rén ma?   - Excuse me, are you Chinese?
//   - - - - - - - - - - - - - - - - - - - -   cut line
//
// A sentence of more than 15 boxes gets its pinyin and its English on two lines (on one line
// they would print below 8.5 pt). The measurements are those of the large-box sheet
// (layout.js); the grid is always 180 mm wide: 12, 15 or 18 boxes per row.
// The result has the same shape as layout.js, so draw.js draws it.

import { MM, PAGE_HEIGHT, SIZES, addModelRows } from './layout.js';
import { isSentence, chineseChars, examplesOf, printedExamplesOf, EXAMPLE_MAX_BOXES } from './extract.js';
import { partIndexes } from './listedit.js';
import { partOfSpeechAndMeaning } from './parts-of-speech.js';

export const SENTENCE_BOXES = [15, 12, 10];   // box sizes in mm
export const DEFAULT_COPIES = 2;
export const MOST_COPIES = 6;
// A sentence of more boxes gets its pinyin and English on two lines under the grid.
export const ONE_LINE_BOXES = 15;

const GRID_LEFT = 15;           // mm from the left edge of the page
const GRID_WIDTH = 180;
const FIRST_LABEL = 19;         // label baseline of the first block on a page (mm from the top)
const LABEL_TO_GRID = 3;        // label baseline -> grid top
const CUT_TO_LABEL = 7;         // cut line -> next label baseline
const GRID_TO_TEXT = 4.5;       // grid bottom -> first pinyin/English baseline
const TEXT_PITCH = 4.5;         // first line -> second line
const TEXT_TO_CUT = 2;          // last baseline -> cut line (6.5 mm in all with one line)
const LOWEST_TEXT = 283;        // the lowest baseline on a page (as on the large-box sheet)
const FIRST_GRID_TOP = FIRST_LABEL + LABEL_TO_GRID;
const PHRASE_SIZE = 18;         // pt, the phrase in KaiTi (it reaches 5.35 mm above its baseline,
                                // 1.65 mm under the cut line; UKai draws small for its size)
const LABEL_SIZE = 12;          // pt, its pinyin and meaning
const TEXT_SIZE = 10;           // pt, the sentence's pinyin and English under the grid
const UNDERLINE_LIFT = 0.08;    // the phrase's underline: this many boxes above the row bottom,
const UNDERLINE_INSET = 0.1;    // and this many boxes in from the phrase's first and last box
const BLACK = '#000000';

const STYLE = {
  grid: SIZES.large.grid,
  cross: SIZES.large.cross,
  cut: SIZES.large.cut,
  phrase: { color: BLACK, width: 1.5 },   // the underline of the phrase in the KaiTi row
};

function fromTop(mm) {
  return PAGE_HEIGHT - mm * MM;
}

// "nǐ → ní": the pinyin, and the pinyin as said when it differs (as in app.js).
function pinyinText(entry) {
  return entry.said ? `${entry.pinyin} → ${entry.said}` : (entry.pinyin || '');
}

// A phrase of a label: { word, pinyin, meaning }, and partOfSpeech when it has one.
function phraseOf(entry) {
  const phrase = { word: entry.word, pinyin: pinyinText(entry), meaning: entry.meaning || '' };
  if (entry.partOfSpeech) phrase.partOfSpeech = entry.partOfSpeech;
  return phrase;
}

// Where the phrase is in the sentence ({ start, end } box positions), or null when the
// sentence does not contain it. A phrase that is itself a sentence is looked for without its
// punctuation (你好！ in 你好，我叫李文。).
function phraseRange(text, word) {
  const chars = chineseChars(word);
  const start = chars ? text.indexOf(chars) : -1;
  return start < 0 ? null : { start, end: start + chars.length };
}

// The sentences of the sheet: every different sentence of the list, once, in list order:
//   - every example sentence ("= " line) whose Print tick is on, with the entry it was written for as its phrase
//     (with its pinyin and meaning; its boxes are underlined in the sentence);
//   - every sentence of the list (from "Copy AI prompt: sentences"), with its chunks (the
//     "> " lines under it) as its phrases, in KaiTi only: a sentence has many chunks, and
//     their pinyin and meanings would make the label too small to read (the sentence's own
//     pinyin and English are under the grid). Chunks are not underlined: together they are
//     usually the whole sentence.
// A sentence that comes again keeps its first place; it gets the phrases it does not have yet
// (each phrase once) and the pinyin or English it lacks. Repeats in grey count too: the sheet
// is about sentences, so a repeated word's own sentence is printed.
// Returns [{ text, pinyin, meaning, phrases: [{ word, pinyin, meaning, partOfSpeech? }],
//   underline: [{ start, end }] }].
export function sentenceItems(entries) {
  const items = [];
  const byText = new Map();
  const add = (text, pinyin, meaning, phrases, underlined) => {
    let item = byText.get(text);
    if (!item) {
      item = { text, pinyin: '', meaning: '', phrases: [], underline: [] };
      byText.set(text, item);
      items.push(item);
    }
    if (!item.pinyin) item.pinyin = pinyin || '';
    if (!item.meaning) item.meaning = meaning || '';
    for (const phrase of phrases) {
      const known = item.phrases.find(p => p.word === phrase.word);
      if (!known) {
        item.phrases.push(phrase);
      } else {
        // The same phrase again (e.g. a chunk that is also the word the sentence was written
        // for): it keeps its place and gets the pinyin, part of speech and meaning it lacks.
        if (!known.pinyin) known.pinyin = phrase.pinyin;
        if (!known.partOfSpeech && phrase.partOfSpeech) known.partOfSpeech = phrase.partOfSpeech;
        if (!known.meaning) known.meaning = phrase.meaning;
      }
      const range = underlined ? phraseRange(text, phrase.word) : null;
      if (range && !item.underline.some(r => r.start === range.start && r.end === range.end)) item.underline.push(range);
    }
  };
  entries.forEach((entry, index) => {
    if (isSentence(entry.word)) {
      const chunks = partIndexes(entries, index).map(i => ({ word: entries[i].word, pinyin: '', meaning: '' }));
      add(entry.word, entry.said || entry.pinyin, entry.meaning, chunks, false);
    }
    // Only the sentences whose "Print" tick is on (tab 1).
    for (const sentence of printedExamplesOf(entry)) {
      add(sentence.text, sentence.pinyin, sentence.meaning, [phraseOf(entry)], true);
    }
  });
  return items;
}

// Boxes per row: 12 (15 mm), 15 (12 mm) or 18 (10 mm).
export function sentenceColumns(boxMm) {
  return Math.floor(GRID_WIDTH / boxMm + 1e-9);
}

// How many rows one line of the sentence takes: a sentence longer than a row carries on.
export function sentenceLines(text, boxMm) {
  return Math.max(1, Math.ceil([...text].length / sentenceColumns(boxMm)));
}

// The lines of pinyin and English under the grid: 1, or 2 for a sentence of more than 15 boxes.
export function textLineCount(text) {
  return [...text].length > ONE_LINE_BOXES ? 2 : 1;
}

// From a grid's bottom to the cut line under it (mm): 6.5 with one line of text, 11 with two.
function gridToCut(text) {
  return GRID_TO_TEXT + (textLineCount(text) - 1) * TEXT_PITCH + TEXT_TO_CUT;
}

// How far down the grid may go, so that its last line of text stays above 283 mm.
function lowestBottom(text) {
  return LOWEST_TEXT - GRID_TO_TEXT - (textLineCount(text) - 1) * TEXT_PITCH;
}

// The most copies of this sentence that fit on one page with its two model rows per line.
export function maxCopies(text, boxMm) {
  const rows = Math.floor((lowestBottom(text) - FIRST_GRID_TOP) / boxMm + 1e-6);
  return Math.floor(rows / sentenceLines(text, boxMm)) - 2;
}

// The copies setting as a whole number from 1 to 6.
export function clampCopies(copies) {
  const n = Math.floor(Number(copies));
  if (!Number.isFinite(n)) return DEFAULT_COPIES;
  return Math.min(MOST_COPIES, Math.max(1, n));
}

// The copies this sentence gets: the setting, or fewer when they would not fit on one page.
export function copiesFor(text, boxMm, copies) {
  return Math.min(clampCopies(copies), maxCopies(text, boxMm));
}

// True when the sentence does not fit on one page even with one copy.
export function sentenceTooLong(text, boxMm) {
  return maxCopies(text, boxMm) < 1;
}

// ---------------------------------------------------------------------------------------
// Sentence length for each box size (the owner's decision): an example sentence should fill
// the rows it uses, so no copy row holds only a box or two.
// ---------------------------------------------------------------------------------------

// What the example sentences prompt asks for, per box size (mm): [fewest, most] boxes for
// 1 line and for 2 lines. It is a little inside what fits (see fitProblem): AIs often miscount
// by one or two.
const ASKED = { 15: [[6, 11], [18, 23]], 12: [[7, 14], [22, 29]], 10: [[8, 17], [26, 29]] };

export function askedLength(boxMm, lines) {
  const [min, max] = ASKED[boxMm][lines === 2 ? 1 : 0];
  return { min, max };
}

// The most boxes a sentence may have on `lines` lines of `boxMm` mm boxes (never more than 30).
export function mostBoxes(boxMm, lines) {
  return Math.min(lines * sentenceColumns(boxMm), EXAMPLE_MAX_BOXES);
}

// Why a sentence does not fit `lines` lines (1 or 2) of `boxMm` mm boxes, or '' when it fits.
// A sentence fits when it needs no more lines than that, and a second line is at least 40%
// full (5 of 12, 6 of 15, 7 of 18 boxes): otherwise every copy takes a row for a few boxes.
// A shorter sentence that fits on one line always fits.
export function fitProblem(text, boxMm, lines) {
  const boxes = [...text].length;
  const columns = sentenceColumns(boxMm);
  if (boxes <= columns) return '';
  if (boxes > EXAMPLE_MAX_BOXES) return `${boxes} boxes, more than ${EXAMPLE_MAX_BOXES}`;
  const needed = Math.ceil(boxes / columns);
  if (needed > lines) return `${boxes} boxes need ${needed} lines of ${columns}`;
  const last = boxes - (needed - 1) * columns;
  if (last < Math.round(0.4 * columns)) return `${boxes} boxes: only ${last} on the second line`;
  return '';
}

// Takes out the example sentences that do not fit `lines` lines of `boxMm` mm boxes (used on a
// reply to the example sentences prompt, so the prompt asks for new ones). Returns { entries,
// dropped, count }: copies of the entries without those sentences, the words that lost one
// (each once), and how many sentences were taken out.
export function dropUnfitExamples(entries, boxMm, lines) {
  const dropped = [];
  let count = 0;
  const out = entries.map(entry => {
    const examples = examplesOf(entry);
    const kept = examples.filter(sentence => fitProblem(sentence.text, boxMm, lines) === '');
    if (kept.length === examples.length) return entry;
    count += examples.length - kept.length;
    if (!dropped.includes(entry.word)) dropped.push(entry.word);
    return { ...entry, examples: kept };
  });
  return { entries: out, dropped, count };
}

// The label above a block, as parts in their own fonts: the phrase in KaiTi, then its pinyin,
// part of speech and "- meaning" in the print font (unknown parts left out). Several phrases are
// joined by " · ".
export function labelRuns(phrases) {
  const runs = [];
  phrases.forEach((phrase, i) => {
    if (i > 0) runs.push({ text: '   ·   ', font: 'print', size: LABEL_SIZE });
    runs.push({ text: phrase.word, font: 'kai', size: PHRASE_SIZE });
    const rest = [phrase.pinyin, partOfSpeechAndMeaning(phrase.partOfSpeech, phrase.meaning)].filter(Boolean).join('   ');
    if (rest) runs.push({ text: '   ' + rest, font: 'print', size: LABEL_SIZE });
  });
  return runs;
}

// The text under the grid: "pinyin   - English" on one line, or for a sentence of more than
// 15 boxes the pinyin on one line and "- English" on the next. Unknown parts are left out.
export function underText(item) {
  const parts = [item.pinyin, item.meaning ? '- ' + item.meaning : ''].filter(Boolean);
  if (textLineCount(item.text) === 1) return parts.length ? [parts.join('   ')] : [];
  return parts;
}

function newPage() {
  // Lists in drawing order: crosses first, then characters, then the grid, then marks and texts.
  return { crosses: [], chars: [], grid: [], marks: [], texts: [] };
}

// The underline of one phrase: along the bottom of its boxes in the KaiTi row, a little above
// the row's edge; one piece per line when the phrase carries on to the next line.
function addUnderline(page, range, x0, top, box, columns) {
  let i = range.start;
  while (i < range.end) {
    const line = Math.floor(i / columns);
    const end = Math.min(range.end, (line + 1) * columns);
    const y = top - (2 * line + 1) * box + UNDERLINE_LIFT * box;
    page.marks.push({
      x1: x0 + (i % columns + UNDERLINE_INSET) * box, y1: y,
      x2: x0 + ((end - 1) % columns + 1 - UNDERLINE_INSET) * box, y2: y,
      kind: 'phrase',
    });
    i = end;
  }
}

// items = sentenceItems(entries); options = { box: 15 | 12 | 10, copies: 1–6 }.
// Returns { boxSize, style, pages, blocks }. Each page lists, in drawing order: crosses
// (dashed), chars (cell centres), grid (solid), marks (cut lines; "phrase" underlines), texts
// (a label has `runs`: parts with their own font and size).
export function layoutSentences(items, options = {}) {
  const boxMm = Number(options.box ?? 15);
  if (!SENTENCE_BOXES.includes(boxMm)) throw new Error(`Unknown box size: ${options.box}`);
  const box = boxMm * MM;
  const columns = sentenceColumns(boxMm);
  const x0 = GRID_LEFT * MM;
  const gridRight = x0 + columns * box;

  const pages = [];
  const blocks = [];
  let out = null;
  let lastBottom = null;   // mm from the top: the bottom of the last grid on the current page
  let lastGap = 0;         // mm from that grid's bottom to the cut line under it

  for (const item of items) {
    const text = item.text;
    if ([...text].length === 0) throw new Error('A sentence is empty.');
    const copies = copiesFor(text, boxMm, options.copies);
    if (copies < 1) throw new Error(`"${text}" is too long for one page.`);
    const lines = sentenceLines(text, boxMm);
    const rows = (2 + copies) * lines;

    let gridTopMm = lastBottom === null ? FIRST_GRID_TOP : lastBottom + lastGap + CUT_TO_LABEL + LABEL_TO_GRID;
    // Blocks never split: a block that does not fit starts a new page. (Small tolerance so
    // that the lowest allowed bottom itself is allowed despite rounding.)
    if (out === null || gridTopMm + rows * boxMm > lowestBottom(text) + 1e-6) {
      out = newPage();
      pages.push(out);
      lastBottom = null;
      gridTopMm = FIRST_GRID_TOP;
    } else {
      const cutMm = lastBottom + lastGap;
      out.marks.push({ x1: x0, y1: fromTop(cutMm), x2: gridRight, y2: fromTop(cutMm), kind: 'cut' });
    }

    const top = fromTop(gridTopMm);
    const runs = labelRuns(item.phrases || []);
    if (runs.length) {
      out.texts.push({
        text: runs.map(run => run.text).join(''), runs, color: BLACK, align: 'left',
        x: x0, y: fromTop(gridTopMm - LABEL_TO_GRID), maxWidth: columns * box,
      });
    }
    // Dashed centre cross in every cell, then the grid lines.
    for (let r = 0; r < rows; r++) {
      const bottom = top - (r + 1) * box;
      for (let c = 0; c < columns; c++) {
        const left = x0 + c * box;
        out.crosses.push({ x1: left, y1: bottom + box / 2, x2: left + box, y2: bottom + box / 2 });
        out.crosses.push({ x1: left + box / 2, y1: bottom, x2: left + box / 2, y2: bottom + box });
      }
    }
    for (let r = 0; r <= rows; r++) {
      const y = top - r * box;
      out.grid.push({ x1: x0, y1: y, x2: gridRight, y2: y });
    }
    for (let c = 0; c <= columns; c++) {
      const x = x0 + c * box;
      out.grid.push({ x1: x, y1: top, x2: x, y2: top - rows * box });
    }
    // The sentence: KaiTi row, print row (and so on for a long one), each mark in its own box.
    addModelRows(out, text, x0, top, box, columns);
    for (const range of item.underline || []) addUnderline(out, range, x0, top, box, columns);

    blocks.push({ page: pages.length - 1, gridTopMm, rows, copies, lines });
    lastBottom = gridTopMm + rows * boxMm;
    lastGap = gridToCut(text);
    underText(item).forEach((line, k) => {
      out.texts.push({
        text: line, font: 'print', size: TEXT_SIZE, color: BLACK, align: 'left',
        x: x0, y: fromTop(lastBottom + GRID_TO_TEXT + k * TEXT_PITCH), maxWidth: columns * box,
      });
    });
  }
  return { boxSize: boxMm, style: { box, ...STYLE }, pages, blocks };
}
