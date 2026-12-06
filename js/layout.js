// The layout pass: decides where every line, character and label goes on every page.
// No browser APIs and no PDF library, so Node tests can check the numbers directly.
// Everything here is in PDF points, measured from the BOTTOM-left corner of the page
// (the same as reportlab and pdf-lib).

import { isSentence, chineseChars, PUNCTUATION, SHORT_EXAMPLE_BOXES } from './extract.js';
import { partOfSpeechLabel, partOfSpeechAndMeaning } from './parts-of-speech.js';

// The font of a character in the KaiTi row. Punctuation comes from the print font: its marks
// sit where mainland China writes them (。and ， in the bottom-left corner of the box); the
// KaiTi font puts them in the middle.
export function kaiRowFont(ch) {
  return PUNCTUATION.includes(ch) ? 'print' : 'kai';
}

export const MM = 72 / 25.4;
export const PAGE_WIDTH = 210 * MM;   // A4
export const PAGE_HEIGHT = 297 * MM;

// The two sheet styles. All sizes in mm and points exactly as in CLAUDE.md.
export const SIZES = {
  small: {
    box: 10 * MM,
    columns: 18,
    maxRows: 24,                    // "Page" = 24 empty rows (+ 2 model rows = 26 rows)
    grid: { color: '#9a9a9a', width: 0.5 },
    cross: { color: '#c4c4c4', width: 0.35, dash: [1.5, 1.5] },
    block: { color: '#555555', width: 1.1 },
  },
  large: {
    box: 15 * MM,
    columns: 12,
    maxRows: 15,                    // "Page" = 15 empty rows (+ 2 model rows = 17 rows)
    grid: { color: '#666666', width: 0.8 },
    cross: { color: '#b0b0b0', width: 0.5, dash: [2, 2] },
    cut: { color: '#000999', width: 0.5, dash: [4, 3] },
  },
};

// Small boxes: a full 18 x 26 grid on every page, as in reference/make_grid.py.
const SMALL_ROWS_PER_PAGE = 26;
const SMALL_GRID_TOP = 20;          // mm from the page top
const SMALL_HEADER_Y = 13;          // mm from the page top
export const HEADER_TEXT =
  'Row 1: KaiTi 楷体 (handwriting)   Row 2: print 黑体 (screen / phone)   Copy the KaiTi form in the empty boxes.';
// The part of speech ("名词 míngcí n.") is written in grey in the print row, right after the
// word. Its boxes have no dashed cross and no lines between them, so no line crosses the text.
const SMALL_POS_SIZE = 9;           // points
const SMALL_POS_MIN_SIZE = 6;       // a label that would have to print smaller is left out
const SMALL_POS_PAD = 1.5;          // mm of space on each side of the text
const SMALL_POS_COLOR = '#666666';

// Large boxes: measured from samples/Chinese character practice.pdf (mm from the page top).
const LARGE_FIRST_LABEL = 19;       // label baseline of the first block on a page
const LABEL_TO_GRID = 3;            // label baseline -> grid top
const GRID_TO_CUT = 6.5;            // previous grid bottom -> cut line
const CUT_TO_LABEL = 7;             // cut line -> next label baseline
const LARGE_LOWEST_BOTTOM = 278.5;  // a grid may end at most this far down
const LABEL_SIZE = 12;              // points
// The example sentence sits in the 6.5 mm between a grid and the cut line under it, so no
// other measurement changes. At 10 pt its tallest letters (Ǎ) and its descenders (g, y) keep
// about 1 mm from the grid above and from the cut line below.
const GRID_TO_EXAMPLE = 4.5;        // grid bottom -> example baseline (mm)
const EXAMPLE_SIZE = 10;            // points; draw.js shrinks a longer line to the grid width

// Turn "mm from the page top" into points from the page bottom.
function fromTop(mm) {
  return PAGE_HEIGHT - mm * MM;
}

// How many lines of model characters a word needs: a KaiTi row and a print row for every
// `columns` characters. A long sentence carries on to the next line.
export function modelLines(word, boxSize) {
  return Math.max(1, Math.ceil([...word].length / SIZES[boxSize].columns));
}

// True when a word or sentence does not fit on one page, even with no empty rows. `extra` is
// the number of rows of its example sentence (see exampleRows).
export function tooLongForPage(word, boxSize, extra = 0) {
  return 2 * modelLines(word, boxSize) + extra > SIZES[boxSize].maxRows + 2;
}

// How many empty rows a word gets on this box size. rows is a number or "Page" (the rest of
// the page); a word with more model lines, or with its example sentence in the boxes (`extra`
// rows), has fewer rows left on a page.
export function emptyRows(rows, boxSize, lines = 1, extra = 0) {
  const max = Math.max(0, SIZES[boxSize].maxRows - 2 * (lines - 1) - extra);
  if (rows === 'Page') return max;
  const n = Math.floor(Number(rows));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

// The text of a large-box label: "word   pinyin   名词 míngcí n.   - meaning", leaving out
// unknown parts. A sentence is already in the boxes under it, so its label is only
// "pinyin   - meaning".
export function labelText(item) {
  const parts = isSentence(item.word) ? [] : [item.word];
  if (item.pinyin) parts.push(item.pinyin);
  const rest = partOfSpeechAndMeaning(item.partOfSpeech, item.meaning);
  if (rest) parts.push(rest);
  return parts.join('   ');
}

// The width of a text in the print font, in ems, guessed without the font: 1 for a Chinese
// character, 0.6 for anything else. It is never too small for the part-of-speech labels (they
// measure 75–90% of it); draw.js shrinks a text that is still too wide for its space.
export function estimateEm(text) {
  return [...String(text ?? '')].reduce((sum, ch) => sum + (/[\u3400-\u9FFF]/.test(ch) ? 1 : 0.6), 0);
}

// Small boxes: where a word's part of speech goes, in the print row of its last model line,
// right after the word: { row (in the block), start (first column), end (after the last),
// text }, or null (no part of speech, or no room even at 6 pt).
export function smallPartOfSpeech(item) {
  const text = partOfSpeechLabel(item.partOfSpeech);
  if (!text) return null;
  const { box, columns } = SIZES.small;
  const lines = modelLines(item.word, 'small');
  const start = [...item.word].length - columns * (lines - 1);
  const free = columns - start;
  const pad = 2 * SMALL_POS_PAD * MM;
  let cells = Math.ceil((estimateEm(text) * SMALL_POS_SIZE + pad) / box);
  if (cells > free) {
    if (free < 1 || estimateEm(text) * SMALL_POS_MIN_SIZE + pad > free * box) return null;
    cells = free;   // draw.js shrinks the text to fit
  }
  return { row: 2 * lines - 1, start, end: start + cells, text };
}

// The example sentence line under a large-box grid, like the label:
// "sentence   pinyin   - English", leaving out unknown parts.
export function exampleText(item) {
  const parts = [item.example];
  if (item.examplePinyin) parts.push(item.examplePinyin);
  if (item.exampleMeaning) parts.push('- ' + item.exampleMeaning);
  return parts.join('   ');
}

// Where the word is in its example sentence, for the underline: { start, end } (positions in
// the sentence, and so in exampleText), or null when the sentence does not contain the word.
export function exampleUnderline(item) {
  const word = chineseChars(item.word);
  const start = word ? String(item.example ?? '').indexOf(word) : -1;
  return start < 0 ? null : { start, end: start + word.length };
}

// Large boxes write a word's example sentence in KaiTi, one character per box, on its own row
// right under the model rows. Only a short sentence (12 boxes at most: one row) is printed
// there; a longer one is printed on the sentence sheet only. Small boxes print none.
export function exampleRows(item, boxSize) {
  if (boxSize !== 'large' || !item.example) return 0;
  const boxes = [...item.example].length;
  if (boxes > SHORT_EXAMPLE_BOXES) return 0;
  return Math.ceil(boxes / SIZES.large.columns);
}

// The rows of one block: model lines (KaiTi + print each), the example sentence's row and the
// empty rows.
function blockRows(item, boxSize) {
  const lines = modelLines(item.word, boxSize);
  const extra = exampleRows(item, boxSize);
  return 2 * lines + extra + emptyRows(item.rows, boxSize, lines, extra);
}

function newPage() {
  // Lists in drawing order: crosses first, then characters, then the grid, then marks and texts.
  return { crosses: [], chars: [], grid: [], marks: [], texts: [] };
}

// Characters of one word, one per cell: a KaiTi row with the print row under it, and so on for
// every `columns` characters. [...word] keeps characters outside the BMP whole.
// (The sentence sheet, js/sentence-sheet.js, uses it too.)
export function addModelRows(page, word, x0, rowTop, box, columns) {
  [...word].forEach((ch, i) => {
    const cx = x0 + (i % columns + 0.5) * box;
    const top = rowTop - 2 * Math.floor(i / columns) * box;
    page.chars.push({ ch, font: kaiRowFont(ch), cx, cy: top - box / 2 });
    page.chars.push({ ch, font: 'print', cx, cy: top - box - box / 2 });
  });
}

// The example sentence in KaiTi on the row(s) starting at rowTop, one character per cell,
// punctuation from the print font as in the KaiTi row.
function addSentenceRows(page, text, x0, rowTop, box, columns) {
  [...text].forEach((ch, i) => {
    const cx = x0 + (i % columns + 0.5) * box;
    page.chars.push({ ch, font: kaiRowFont(ch), cx, cy: rowTop - Math.floor(i / columns) * box - box / 2 });
  });
}

// ---------------------------------------------------------------------------------------
// Small boxes (10 mm)
// ---------------------------------------------------------------------------------------

function layoutSmall(items) {
  const size = SIZES.small;
  const box = size.box;
  const x0 = (PAGE_WIDTH - size.columns * box) / 2;   // 15 mm side margins
  const gridTop = fromTop(SMALL_GRID_TOP);
  const gridRight = x0 + size.columns * box;

  // First decide which page and row each block starts on.
  const placed = [];   // { item, page, row, rows }
  let page = 0;
  let row = 0;         // next free row on the current page
  for (const item of items) {
    const rows = blockRows(item, 'small');
    if (row + rows > SMALL_ROWS_PER_PAGE) {
      page += 1;
      row = 0;
    }
    placed.push({ item, page, row, rows });
    row += rows;
  }
  const pageCount = placed.length ? page + 1 : 0;

  // The part-of-speech labels of each page: { row (on the page), start, end, text }.
  const labels = Array.from({ length: pageCount }, () => []);
  for (const { item, page: p, row: r } of placed) {
    const label = smallPartOfSpeech(item);
    if (label) labels[p].push({ ...label, row: r + label.row });
  }

  // Then draw every page: the full grid, the blocks, and the header with "page/total".
  const pages = [];
  for (let p = 0; p < pageCount; p++) {
    const out = newPage();
    const labelOn = r => labels[p].find(label => label.row === r);
    for (let r = 0; r < SMALL_ROWS_PER_PAGE; r++) {
      const bottom = gridTop - (r + 1) * box;
      const label = labelOn(r);
      // Dashed centre cross: one line across the row, one short line down each cell
      // (the same as reference/make_grid.py). A label's boxes have none.
      if (label) {
        if (label.start > 0) out.crosses.push({ x1: x0, y1: bottom + box / 2, x2: x0 + label.start * box, y2: bottom + box / 2 });
        if (label.end < size.columns) out.crosses.push({ x1: x0 + label.end * box, y1: bottom + box / 2, x2: gridRight, y2: bottom + box / 2 });
      } else {
        out.crosses.push({ x1: x0, y1: bottom + box / 2, x2: gridRight, y2: bottom + box / 2 });
      }
      for (let c = 0; c < size.columns; c++) {
        if (label && c >= label.start && c < label.end) continue;
        const x = x0 + c * box + box / 2;
        out.crosses.push({ x1: x, y1: bottom, x2: x, y2: bottom + box });
      }
    }
    for (let r = 0; r <= SMALL_ROWS_PER_PAGE; r++) {
      const y = gridTop - r * box;
      out.grid.push({ x1: x0, y1: y, x2: gridRight, y2: y });
    }
    // Vertical lines, from the top of the grid down, with a gap in the rows where they would
    // cross a label.
    for (let c = 0; c <= size.columns; c++) {
      const x = x0 + c * box;
      let from = 0;   // first row of the current piece of line
      for (let r = 0; r <= SMALL_ROWS_PER_PAGE; r++) {
        const label = r < SMALL_ROWS_PER_PAGE ? labelOn(r) : null;
        const gap = label && c > label.start && c < label.end;
        if (r === SMALL_ROWS_PER_PAGE || gap) {
          if (r > from) out.grid.push({ x1: x, y1: gridTop - from * box, x2: x, y2: gridTop - r * box });
          from = r + 1;
        }
      }
    }
    for (const label of labels[p]) {
      const bottom = gridTop - (label.row + 1) * box;
      out.texts.push({
        text: label.text, font: 'print', size: SMALL_POS_SIZE, color: SMALL_POS_COLOR, align: 'left',
        x: x0 + label.start * box + SMALL_POS_PAD * MM, y: bottom + box / 2 - 0.36 * SMALL_POS_SIZE,
        maxWidth: (label.end - label.start) * box - 2 * SMALL_POS_PAD * MM,
      });
    }
    out.texts.push({
      text: HEADER_TEXT, font: 'print', size: 8.5, color: '#666666', align: 'left',
      x: x0, y: fromTop(SMALL_HEADER_Y),
      // Leave 12 mm on the right for the page number; draw.js shrinks the text if needed.
      maxWidth: size.columns * box - 12 * MM,
    });
    out.texts.push({
      text: `${p + 1}/${pageCount}`, font: 'print', size: 8.5, color: '#666666', align: 'right',
      x: gridRight, y: fromTop(SMALL_HEADER_Y), maxWidth: 12 * MM,
    });
    pages.push(out);
  }

  for (const { item, page: p, row: r } of placed) {
    const out = pages[p];
    const top = gridTop - r * box;
    addModelRows(out, item.word, x0, top, box, size.columns);
    out.marks.push({ x1: x0, y1: top, x2: gridRight, y2: top, kind: 'block' });
  }
  return { boxSize: 'small', style: size, pages, blocks: placed.map(b => ({ page: b.page, row: b.row, rows: b.rows })) };
}

// ---------------------------------------------------------------------------------------
// Large boxes (15 mm)
// ---------------------------------------------------------------------------------------

function layoutLarge(items) {
  const size = SIZES.large;
  const box = size.box;
  const boxMm = 15;
  const x0 = (PAGE_WIDTH - size.columns * box) / 2;   // 15 mm side margins
  const gridRight = x0 + size.columns * box;

  const pages = [];
  const blocks = [];
  let out = null;
  let lastBottom = null;   // mm from the top of the last grid on the current page

  for (const item of items) {
    const rows = blockRows(item, 'large');
    let gridTopMm = lastBottom === null ? LARGE_FIRST_LABEL + LABEL_TO_GRID
      : lastBottom + GRID_TO_CUT + CUT_TO_LABEL + LABEL_TO_GRID;
    // Small tolerance so that 278.5 itself is allowed despite rounding.
    if (out === null || gridTopMm + rows * boxMm > LARGE_LOWEST_BOTTOM + 1e-6) {
      out = newPage();
      pages.push(out);
      lastBottom = null;
      gridTopMm = LARGE_FIRST_LABEL + LABEL_TO_GRID;
    } else if (lastBottom !== null) {
      const cutMm = lastBottom + GRID_TO_CUT;
      out.marks.push({ x1: x0, y1: fromTop(cutMm), x2: gridRight, y2: fromTop(cutMm), kind: 'cut' });
    }

    const top = fromTop(gridTopMm);
    const label = labelText(item);
    if (label) {
      out.texts.push({
        text: label, font: 'print', size: LABEL_SIZE, color: '#000000', align: 'left',
        x: x0, y: fromTop(gridTopMm - LABEL_TO_GRID), maxWidth: size.columns * box,
      });
    }
    // Dashed centre cross in every cell (one short line each way, as in the sample).
    for (let r = 0; r < rows; r++) {
      const bottom = top - (r + 1) * box;
      for (let c = 0; c < size.columns; c++) {
        const left = x0 + c * box;
        out.crosses.push({ x1: left, y1: bottom + box / 2, x2: left + box, y2: bottom + box / 2 });
        out.crosses.push({ x1: left + box / 2, y1: bottom, x2: left + box / 2, y2: bottom + box });
      }
    }
    for (let r = 0; r <= rows; r++) {
      const y = top - r * box;
      out.grid.push({ x1: x0, y1: y, x2: gridRight, y2: y });
    }
    for (let c = 0; c <= size.columns; c++) {
      const x = x0 + c * box;
      out.grid.push({ x1: x, y1: top, x2: x, y2: top - rows * box });
    }
    addModelRows(out, item.word, x0, top, box, size.columns);
    // Only a short example sentence is printed under the word (see exampleRows).
    const withExample = exampleRows(item, 'large') > 0;
    if (withExample) {
      addSentenceRows(out, item.example, x0, top - 2 * modelLines(item.word, 'large') * box, box, size.columns);
    }
    blocks.push({ page: pages.length - 1, gridTopMm, rows });
    lastBottom = gridTopMm + rows * boxMm;
    if (withExample) {
      out.texts.push({
        text: exampleText(item), font: 'print', size: EXAMPLE_SIZE, color: '#000000', align: 'left',
        x: x0, y: fromTop(lastBottom + GRID_TO_EXAMPLE), maxWidth: size.columns * box,
        underline: exampleUnderline(item),
      });
    }
  }
  return { boxSize: 'large', style: size, pages, blocks };
}

// items = [{ word, pinyin, partOfSpeech?, meaning, rows, example?, examplePinyin?, exampleMeaning? }],
// boxSize = "small" | "large". Small boxes print the part of speech in grey in the print row
// after the word (see smallPartOfSpeech); large boxes print it in the label above the grid.
// (Only large boxes print the example sentence, and only a short
// one of 12 boxes or fewer: in KaiTi on its own row under the model rows, and as a small line
// with pinyin and English under the grid).
// Returns { boxSize, style, pages, blocks }. Each page lists, in drawing order:
// crosses (dashed), chars (cell centres), grid (solid), marks (block/cut lines), texts
// (a text may have `underline`: { start, end } of the characters to underline).
export function layoutSheet(items, boxSize = 'small') {
  if (!SIZES[boxSize]) throw new Error(`Unknown box size: ${boxSize}`);
  for (const item of items) {
    if ([...item.word].length === 0) throw new Error('A word is empty.');
    if (tooLongForPage(item.word, boxSize, exampleRows(item, boxSize))) {
      throw new Error(`"${item.word}" is too long for one page.`);
    }
  }
  return boxSize === 'small' ? layoutSmall(items) : layoutLarge(items);
}
