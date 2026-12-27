// The sentence sheet: every sentence of the list in its own block, to copy it by hand as one
// unit. The phrase it was written for is above it, in KaiTi. No browser APIs and no PDF
// library, so Node tests can check the numbers directly.
//
//   请问   qǐngwèn   - excuse me; may I ask         label: the phrase in KaiTi, then its pinyin
//   ┌────┬────┬────┬────┬ … ┐                      and meaning in the print font
//   │ 请 │ 问 │ ， │ 您 │   │   KaiTi row (the phrase black, the rest grey)
//   │ 请 │ 问 │ ， │ 您 │   │   print row, the same grey (a long sentence: KaiTi row, print row, KaiTi row, …)
//   │    │    │    │    │   │   copies: empty rows, one line of the sentence for each copy
//   └────┴────┴────┴────┴ … ┘
//   Qǐngwèn, nín shì Zhōngguó rén ma?   - Excuse me, are you Chinese?
//   - - - - - - - - - - - - - - - - - - - -   cut line
//
// A sentence of more than 15 boxes gets its pinyin and its English on two lines (on one line
// they would print below 8.5 pt). The measurements are those of the large-box sheet
// (layout.js); the grid is always 180 mm wide: 12, 15 or 18 boxes per row.
// The result has the same shape as layout.js, so draw.js draws it.

import { MM, PAGE_HEIGHT, PAGE_WIDTH, SIZES, addModelRows, addStripLines, pageLayoutOf, fullFooter, fullColumns, STRIP_MM } from './layout.js';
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
// The full-page layouts (layout.js PAGE_LAYOUTS): 7 mm margins, as many whole boxes per row as
// fit between them (15 mm: 13, 12 mm: 16, 10 mm: 19), centred; tighter gaps (the phrase's
// baseline 12.5 mm from the top, its grid 2.5 mm under it, pinyin and English 4 mm apart, the
// cut line 1.5 mm under them, the next phrase 6.5 mm under the cut line); the lowest baseline at
// 285 mm (the footer is at 288.5 mm); and the last block on a page gets extra empty rows down to
// the bottom. With the pinyin strip every row is 5 mm taller: the strip, then the square box.
// The fit checks and the example-sentence prompts keep the classic rows (12 / 15 / 18): a
// sentence that fits those fits the wider rows too.
const FULL = {
  firstLabel: 12.5, labelToGrid: 2.5, cutToLabel: 6.5, gridToText: 4, textPitch: 4, textToCut: 1.5,
  lowestText: 285,
};
const CLASSIC = {
  firstLabel: FIRST_LABEL, labelToGrid: LABEL_TO_GRID, cutToLabel: CUT_TO_LABEL, gridToText: GRID_TO_TEXT,
  textPitch: TEXT_PITCH, textToCut: TEXT_TO_CUT, lowestText: LOWEST_TEXT,
};

// The measurements of a page layout (mm), and its strip.
function pageOf(pageLayout) {
  const layout = pageLayoutOf(pageLayout);
  const m = layout === 'classic' ? CLASSIC : FULL;
  return {
    ...m, layout, full: layout !== 'classic', firstGridTop: m.firstLabel + m.labelToGrid,
    stripMm: layout === 'full-pinyin' ? STRIP_MM : 0,
  };
}
const PHRASE_SIZE = 18;         // pt, the phrase in KaiTi (it reaches 5.35 mm above its baseline,
                                // 1.65 mm under the cut line; UKai draws small for its size)
const LABEL_SIZE = 12;          // pt, its pinyin and meaning
const TEXT_SIZE = 10;           // pt, the sentence's pinyin and English under the grid
const BLACK = '#000000';
// The owner's decision: in the KaiTi row and the print row the phrase stays black and the rest
// of the sentence (its other characters and its punctuation) is 70% grey, so the phrase stands
// out without a line through its strokes.
export const OTHER_CHARS_GREY = '#4d4d4d';

const STYLE = {
  grid: SIZES.large.grid,
  cross: SIZES.large.cross,
  cut: SIZES.large.cut,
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
//     (with its pinyin and meaning; in both rows it stays black and the rest is grey);
//   - every sentence of the list (from "Copy AI prompt: sentences"), with its chunks (the
//     "> " lines under it) as its phrases, in KaiTi only: a sentence has many chunks, and
//     their pinyin and meanings would make the label too small to read (the sentence's own
//     pinyin and English are under the grid). Chunks are not marked (the sentence stays
//     black): together they are usually the whole sentence.
// A sentence that comes again keeps its first place; it gets the phrases it does not have yet
// (each phrase once) and the pinyin or English it lacks. Repeats in grey count too: the sheet
// is about sentences, so a repeated word's own sentence is printed.
// Returns [{ text, pinyin, meaning, phrases: [{ word, pinyin, meaning, partOfSpeech? }],
//   underline: [{ start, end }] }]. `underline` names the boxes of the phrase (the name is
//   older than the grey: they were underlined before).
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

// Boxes per row: 12 (15 mm), 15 (12 mm) or 18 (10 mm); on a full page 13, 16 or 19.
export function sentenceColumns(boxMm, pageLayout = 'classic') {
  if (pageLayoutOf(pageLayout) !== 'classic') return fullColumns(boxMm);
  return Math.floor(GRID_WIDTH / boxMm + 1e-9);
}

// How many rows one line of the sentence takes: a sentence longer than a row carries on.
export function sentenceLines(text, boxMm, pageLayout = 'classic') {
  return Math.max(1, Math.ceil([...text].length / sentenceColumns(boxMm, pageLayout)));
}

// The lines of pinyin and English under the grid: 1, or 2 for a sentence of more than 15 boxes.
export function textLineCount(text) {
  return [...text].length > ONE_LINE_BOXES ? 2 : 1;
}

// From a grid's bottom to the cut line under it (mm): 6.5 with one line of text, 11 with two.
function gridToCut(text, page = pageOf('classic')) {
  return page.gridToText + (textLineCount(text) - 1) * page.textPitch + page.textToCut;
}

// How far down the grid may go, so that its last line of text stays above 283 mm.
function lowestBottom(text, page = pageOf('classic')) {
  return page.lowestText - page.gridToText - (textLineCount(text) - 1) * page.textPitch;
}

// The most copies of this sentence that fit on one page with its two model rows per line.
export function maxCopies(text, boxMm, pageLayout = 'classic') {
  const page = pageOf(pageLayout);
  const rows = Math.floor((lowestBottom(text, page) - page.firstGridTop) / (boxMm + page.stripMm) + 1e-6);
  return Math.floor(rows / sentenceLines(text, boxMm, pageLayout)) - 2;
}

// The copies setting as a whole number from 1 to 6.
export function clampCopies(copies) {
  const n = Math.floor(Number(copies));
  if (!Number.isFinite(n)) return DEFAULT_COPIES;
  return Math.min(MOST_COPIES, Math.max(1, n));
}

// The copies this sentence gets: the setting, or fewer when they would not fit on one page.
export function copiesFor(text, boxMm, copies, pageLayout = 'classic') {
  return Math.min(clampCopies(copies), maxCopies(text, boxMm, pageLayout));
}

// True when the sentence does not fit on one page even with one copy.
export function sentenceTooLong(text, boxMm, pageLayout = 'classic') {
  return maxCopies(text, boxMm, pageLayout) < 1;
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

// ---------------------------------------------------------------------------------------
// A length for each example sentence of a word (the owner's decision, December 2026): the
// first is short (the word's most common, natural use), the second medium, the third long,
// and each can be changed. The other way stays too: every sentence 1 line or 2 lines of the
// sentence sheet's boxes (askedLength, fitProblem above). A sentence's place is its order
// under its word.
// ---------------------------------------------------------------------------------------

export const EXAMPLE_LENGTHS = ['short', 'medium', 'long'];
export const DEFAULT_LENGTHS = ['short', 'medium', 'long'];

// For each length: the boxes it may have (min–max), what the prompt asks for (a little inside:
// AIs often miscount by one or two) and the most words of its English. A short sentence (at most
// 12 boxes) is also short enough to print under its word on the large-box grid sheet.
const LENGTH_BOXES = {
  short: { min: 1, max: 12, askMin: 6, askMax: 11, words: 10 },
  medium: { min: 13, max: 20, askMin: 14, askMax: 19, words: 15 },
  long: { min: 21, max: 30, askMin: 22, askMax: 29, words: 20 },
};

export function lengthBoxes(name) {
  return LENGTH_BOXES[name] || LENGTH_BOXES.short;
}

// A list of three length names, with any unknown one replaced by its default.
export function cleanLengths(lengths) {
  return DEFAULT_LENGTHS.map((name, i) => (Array.isArray(lengths) && EXAMPLE_LENGTHS.includes(lengths[i]) ? lengths[i] : name));
}

// The length of the sentence at place `index` (0, 1, 2) under its word.
export function lengthAt(lengths, index) {
  const clean = cleanLengths(lengths);
  return clean[Math.min(Math.max(index, 0), clean.length - 1)];
}

// Why a sentence is not of length `name`, or '' when it is.
export function lengthProblem(text, name) {
  const boxes = [...text].length;
  const { min, max } = lengthBoxes(name);
  if (boxes >= min && boxes <= max) return '';
  return `${boxes} boxes; a ${name} sentence has ${min === 1 ? `up to ${max}` : `${min}\u2013${max}`}`;
}

// Takes out the example sentences of a reply that are not of the length of their place. A
// word's sentences in the reply come after the ones it already has: startOf(word) says how
// many that is. Returns { entries, dropped, count } like dropUnfitExamples.
export function dropOffLengthExamples(entries, lengths, startOf = () => 0) {
  const dropped = [];
  let count = 0;
  const out = entries.map(entry => {
    const examples = examplesOf(entry);
    const start = startOf(entry.word);
    const kept = examples.filter((sentence, k) => lengthProblem(sentence.text, lengthAt(lengths, start + k)) === '');
    if (kept.length === examples.length) return entry;
    count += examples.length - kept.length;
    if (!dropped.includes(entry.word)) dropped.push(entry.word);
    return { ...entry, examples: kept };
  });
  return { entries: out, dropped, count };
}

// The length part of the example sentences prompt: { LENGTH, LENGTH_CHECK, WORDS }, for the
// first `count` lengths. `list` is true for the "My list" prompts, where a word's number in
// brackets may name the lengths it still needs ("猫 (2: medium, long)").
export function lengthValues(lengths, count, list = false) {
  const names = cleanLengths(lengths).slice(0, Math.max(1, Math.min(count, 3)));
  const asked = name => `${lengthBoxes(name).askMin} to ${lengthBoxes(name).askMax} boxes`;
  const most = Math.max(...names.map(name => lengthBoxes(name).max));
  let text = names.length === 1
    ? `Each sentence is ${names[0]}: ${asked(names[0])}, never more than ${most}.`
    : 'The sentences of one word have their own lengths, in this order: ' +
      names.map((name, i) => `sentence ${i + 1} ${name} (${asked(name)})`).join(', ') + `; never more than ${most} boxes.`;
  if (list) {
    text += ' When the number in brackets after a word names lengths (猫 (2: medium, long)), write its sentences in those lengths, in that order.';
  }
  return {
    LENGTH: text,
    LENGTH_CHECK: names.length === 1 ? `${asked(names[0])}, never more than ${most}` : `each one the length of its place, never more than ${most}`,
    WORDS: Math.max(...names.map(name => lengthBoxes(name).words)),
  };
}

// The same for the other way: every sentence on `lines` lines of `boxMm` mm boxes.
export function lineValues(boxMm, lines) {
  const { min, max } = askedLength(boxMm, lines);
  const limit = mostBoxes(boxMm, lines);
  return {
    LENGTH: `Each sentence has ${min} to ${max} boxes, never more than ${limit}: a longer one puts a box or two on an extra row and wastes paper.`,
    LENGTH_CHECK: `${min} to ${max}, never more than ${limit}`,
    WORDS: lines === 2 ? 20 : 10,
  };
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

// A sentence with a phrase in it: every box outside the phrase (`ranges`, box positions) is
// drawn in grey, in the KaiTi row and in the print row. `chars` are the characters
// addModelRows just added: for each box its KaiTi-row character, then its print-row character.
// A sentence without a phrase in it stays black.
function greyOtherChars(chars, ranges) {
  if (!ranges.length) return;
  const inPhrase = i => ranges.some(range => i >= range.start && i < range.end);
  for (let i = 0; 2 * i < chars.length; i++) {
    if (inPhrase(i)) continue;
    chars[2 * i].color = OTHER_CHARS_GREY;
    if (chars[2 * i + 1]) chars[2 * i + 1].color = OTHER_CHARS_GREY;
  }
}

// items = sentenceItems(entries); options = { box: 15 | 12 | 10, copies: 1–6, pageLayout }
// (pageLayout: "classic", "full" or "full-pinyin", see layout.js; a 1 cm layout also returns
// `footer`).
// Returns { boxSize, style, pages, blocks }. Each page lists, in drawing order: crosses
// (dashed), chars (cell centres; in the KaiTi and print rows of a sentence with its phrase, the
// other characters have color OTHER_CHARS_GREY), grid (solid), marks (cut lines), texts
// (a label has `runs`: parts with their own font and size).
export function layoutSentences(items, options = {}) {
  const boxMm = Number(options.box ?? 15);
  if (!SENTENCE_BOXES.includes(boxMm)) throw new Error(`Unknown box size: ${options.box}`);
  const box = boxMm * MM;
  const page = pageOf(options.pageLayout);
  const cellMm = boxMm + page.stripMm;   // one row: the pinyin strip (if any), then the square box
  const cell = cellMm * MM;
  const strip = page.stripMm * MM;
  const columns = sentenceColumns(boxMm, page.layout);
  const x0 = page.full ? (PAGE_WIDTH - columns * box) / 2 : GRID_LEFT * MM;
  const gridRight = x0 + columns * box;

  // First decide where each sentence goes: { item, page, gridTopMm, rows, copies, lines }.
  const placed = [];
  let pageIndex = -1;
  let last = null;   // the last block on the current page
  for (const item of items) {
    const text = item.text;
    if ([...text].length === 0) throw new Error('A sentence is empty.');
    const copies = copiesFor(text, boxMm, options.copies, page.layout);
    if (copies < 1) throw new Error(`"${text}" is too long for one page.`);
    const lines = sentenceLines(text, boxMm, page.layout);
    const rows = (2 + copies) * lines;
    let gridTopMm = last === null ? page.firstGridTop
      : last.gridTopMm + last.rows * cellMm + gridToCut(last.item.text, page) + page.cutToLabel + page.labelToGrid;
    // Blocks never split: a block that does not fit starts a new page. (Small tolerance so
    // that the lowest allowed bottom itself is allowed despite rounding.)
    if (last === null || gridTopMm + rows * cellMm > lowestBottom(text, page) + 1e-6) {
      pageIndex += 1;
      gridTopMm = page.firstGridTop;
    }
    last = { item, page: pageIndex, gridTopMm, rows, copies, lines };
    placed.push(last);
  }
  // A full page leaves no blank band: the last block on each page gets extra empty rows.
  if (page.full) {
    placed.forEach((block, i) => {
      if (placed[i + 1] && placed[i + 1].page === block.page) return;
      const free = lowestBottom(block.item.text, page) - (block.gridTopMm + block.rows * cellMm);
      block.rows += Math.max(0, Math.floor(free / cellMm + 1e-6));
    });
  }

  const pages = [];
  const blocks = [];
  placed.forEach((block, i) => {
    const { item, gridTopMm, rows, copies, lines } = block;
    const text = item.text;
    if (!pages[block.page]) pages[block.page] = newPage();
    const out = pages[block.page];
    const before = placed[i - 1];
    if (before && before.page === block.page) {
      const cutMm = before.gridTopMm + before.rows * cellMm + gridToCut(before.item.text, page);
      out.marks.push({ x1: x0, y1: fromTop(cutMm), x2: gridRight, y2: fromTop(cutMm), kind: 'cut' });
    }

    const top = fromTop(gridTopMm);
    const runs = labelRuns(item.phrases || []);
    if (runs.length) {
      out.texts.push({
        text: runs.map(run => run.text).join(''), runs, color: BLACK, align: 'left',
        x: x0, y: fromTop(gridTopMm - page.labelToGrid), maxWidth: columns * box,
      });
    }
    // Dashed centre cross in every square box (not in a pinyin strip), then the grid lines.
    for (let r = 0; r < rows; r++) {
      const bottom = top - (r + 1) * cell;
      for (let c = 0; c < columns; c++) {
        const left = x0 + c * box;
        out.crosses.push({ x1: left, y1: bottom + box / 2, x2: left + box, y2: bottom + box / 2 });
        out.crosses.push({ x1: left + box / 2, y1: bottom, x2: left + box / 2, y2: bottom + box });
      }
    }
    for (let r = 0; r <= rows; r++) {
      const y = top - r * cell;
      out.grid.push({ x1: x0, y1: y, x2: gridRight, y2: y });
    }
    for (let c = 0; c <= columns; c++) {
      const x = x0 + c * box;
      out.grid.push({ x1: x, y1: top, x2: x, y2: top - rows * cell });
    }
    addStripLines(out, x0, gridRight, top, rows, cell, strip);
    // The sentence: KaiTi row, print row (and so on for a long one), each mark in its own box.
    const first = out.chars.length;
    addModelRows(out, text, x0, top, box, columns, cell, strip);
    greyOtherChars(out.chars.slice(first), item.underline || []);

    blocks.push({ page: block.page, gridTopMm, rows, copies, lines });
    const bottomMm = gridTopMm + rows * cellMm;
    underText(item).forEach((line, k) => {
      out.texts.push({
        text: line, font: 'print', size: TEXT_SIZE, color: BLACK, align: 'left',
        x: x0, y: fromTop(bottomMm + page.gridToText + k * page.textPitch), maxWidth: columns * box,
      });
    });
  });
  const result = { boxSize: boxMm, style: strip ? { box, ...STYLE, strip: SIZES.large.strip } : { box, ...STYLE }, pages, blocks };
  if (page.full) result.footer = fullFooter(x0, gridRight);
  return result;
}
