// The layout pass: decides where every line, character and label goes on every page.
// No browser APIs and no PDF library, so Node tests can check the numbers directly.
// Everything here is in PDF points, measured from the BOTTOM-left corner of the page
// (the same as reportlab and pdf-lib).

import { isSentence, chineseChars, PUNCTUATION, SHORT_EXAMPLE_BOXES, EXAMPLE_MAX_BOXES } from './extract.js';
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
    strip: { color: '#b0b0b0', width: 0.35 },   // the line under a pinyin strip
  },
  large: {
    box: 15 * MM,
    columns: 12,
    maxRows: 15,                    // "Page" = 15 empty rows (+ 2 model rows = 17 rows)
    grid: { color: '#666666', width: 0.8 },
    cross: { color: '#b0b0b0', width: 0.5, dash: [2, 2] },
    cut: { color: '#000999', width: 0.5, dash: [4, 3] },
    strip: { color: '#b0b0b0', width: 0.5 },
  },
};

// The page layout (the owner's decision, December 2026), chosen under "Page layout" on tab 2:
//   - "classic": the sheets as they were (15 mm side margins, square boxes);
//   - "full": 7 mm margins on every side (the owner tested them on their printer), square boxes:
//     as many whole boxes as fit between the margins, centred (10 mm boxes: 19, 15 mm boxes: 13);
//     the small sheet's header line is left out, for a 27th row;
//   - "full-pinyin" (the default): the same margins, and a 5 mm blank strip on top of every box to
//     write the pinyin in. The cell becomes a tall rectangle: the strip, then the square 田字格
//     box, which keeps its size.
// Only the grid sheet and the sentence sheet use it.
export const PAGE_LAYOUTS = ['classic', 'full', 'full-pinyin'];
export const DEFAULT_PAGE_LAYOUT = 'full-pinyin';
export const STRIP_MM = 5;

// A page layout name the layout code can use: an unknown one is "classic" (the tests and any
// caller that does not name one get the sheets as they were).
export function pageLayoutOf(value) {
  return PAGE_LAYOUTS.includes(value) ? value : 'classic';
}

// The full-page layouts: 7 mm margins. Everything sits between 7 and 285.5 mm from the top; the
// footer's baseline is at 288.5 mm, so its letters end 7.9 mm above the paper's edge. The small
// grid takes as many whole rows as fit and is centred in that height; large boxes put their
// first label at 11 mm and end a grid by 280.5 mm (its example line is 4.5 mm lower). Pages flow:
// every word gets exactly its empty rows, and a word that does not fit whole starts in the space
// that is left and carries its empty rows on at the top of the next page, under "(continued)".
export const FULL_MARGIN = 7;          // mm on every side
const FULL_CONTENT_BOTTOM = 285.5;     // mm from the top: nothing but the footer below this
const LARGE_FULL_FIRST_LABEL = 11;
const LARGE_FULL_LOWEST_BOTTOM = 280.5;   // a grid with its example line under it
// Tighter gaps between large-box blocks on a full page (classic: 6.5, 7 and 3 mm): the cut line
// 3 mm under a grid (6.5 when the example line is under it), the next label 5 mm under the cut
// line, its grid 2.5 mm under the label: 10.5 mm from one grid to the next instead of 16.5.
const FULL_GRID_TO_CUT = 3;
// A long example sentence (more boxes than one row) has two lines under the grid on a full page:
// its pinyin, then "- English", 4.5 mm apart. The cut line is then 11 mm under the grid.
const FULL_GRID_TO_CUT_TWO = 11;
const FULL_CUT_TO_LABEL = 5;
const FULL_LABEL_TO_GRID = 2.5;
export const FULL_FOOTER_Y = 288.5;    // mm from the top: the footer's baseline in the full layouts

// How many whole boxes of boxMm fit between the full-page side margins.
export function fullColumns(boxMm) {
  return Math.floor((210 - 2 * FULL_MARGIN) / boxMm + 1e-9);
}

// The footer of a full-page layout, lined up with the grid: { y, left, right } in points.
export function fullFooter(left, right) {
  return { y: PAGE_HEIGHT - FULL_FOOTER_Y * MM, left, right };
}

// Everything the grid sheet needs to know about one box size in one page layout. Sizes in mm
// end in "Mm"; box, strip and cell are in points. cell = strip + box: the height of one row.
export function gridGeometry(boxSize, pageLayout = 'classic') {
  const size = SIZES[boxSize];
  if (!size) throw new Error(`Unknown box size: ${boxSize}`);
  const layout = pageLayoutOf(pageLayout);
  const full = layout !== 'classic';
  const stripMm = layout === 'full-pinyin' ? STRIP_MM : 0;
  const boxMm = boxSize === 'small' ? 10 : 15;
  const cellMm = boxMm + stripMm;
  const g = {
    boxSize, pageLayout: layout, full, boxMm, stripMm, cellMm,
    box: boxMm * MM, strip: stripMm * MM, cell: cellMm * MM,
    // Full page: as many whole boxes as fit in the 196 mm between the margins (19 or 13).
    columns: full ? fullColumns(boxMm) : size.columns,
  };
  if (boxSize === 'small') {
    if (full) {
      const height = FULL_CONTENT_BOTTOM - FULL_MARGIN;
      g.rowsPerPage = Math.floor(height / cellMm + 1e-9);
      g.gridTopMm = FULL_MARGIN + (height - g.rowsPerPage * cellMm) / 2;   // the rest split above and below
    } else {
      g.gridTopMm = SMALL_GRID_TOP;
      g.rowsPerPage = SMALL_ROWS_PER_PAGE;
    }
    g.header = !full;
  } else {
    g.firstLabelMm = full ? LARGE_FULL_FIRST_LABEL : LARGE_FIRST_LABEL;
    g.labelToGridMm = full ? FULL_LABEL_TO_GRID : LABEL_TO_GRID;
    g.cutToLabelMm = full ? FULL_CUT_TO_LABEL : CUT_TO_LABEL;
    g.gridTopMm = g.firstLabelMm + g.labelToGridMm;
    g.lowestBottomMm = full ? LARGE_FULL_LOWEST_BOTTOM : LARGE_LOWEST_BOTTOM;
    // under = the lines of text under a grid (0, 1 or 2; true = 1). On a full page a block with
    // no line under it may go lower (its grid may end at 285.5), one with two lines ends by 276.
    g.bottomFor = under => {
      const n = Number(under) || 0;
      if (!full) return g.lowestBottomMm;
      return n === 0 ? FULL_CONTENT_BOTTOM : n === 1 ? g.lowestBottomMm : g.lowestBottomMm - GRID_TO_EXAMPLE;
    };
    g.gridToCutFor = under => {
      const n = Number(under) || 0;
      if (!full) return GRID_TO_CUT;
      return n === 0 ? FULL_GRID_TO_CUT : n === 1 ? GRID_TO_CUT : FULL_GRID_TO_CUT_TWO;
    };
    g.rowsPerPage = Math.floor((g.lowestBottomMm - g.gridTopMm) / cellMm + 1e-6);
  }
  g.maxRows = g.rowsPerPage - 2;   // "Page" = the empty rows left after the KaiTi and print rows
  return g;
}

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

// The rest of a word's empty rows carried on to the next page (full page only) are marked
// "女朋友 (continued)" in grey: above the grid on small boxes, in the label line on large boxes.
const CONTINUED_COLOR = '#666666';
const CONTINUED_SMALL_SIZE = 7;     // points
const CONTINUED_SMALL_GAP = 1.3;    // mm from the grid top up to the baseline
export function continuedText(word) {
  const chars = [...word];
  const shown = chars.length > 12 ? chars.slice(0, 12).join('') + '…' : word;
  return `${shown}   (continued)`;
}

// Turn "mm from the page top" into points from the page bottom.
function fromTop(mm) {
  return PAGE_HEIGHT - mm * MM;
}

// How many lines of model characters a word needs: a KaiTi row and a print row for every
// `columns` characters. A long sentence carries on to the next line.
export function modelLines(word, boxSize, pageLayout = 'classic') {
  return Math.max(1, Math.ceil([...word].length / gridGeometry(boxSize, pageLayout).columns));
}

// True when a word or sentence does not fit on one page, even with no empty rows. `extra` is
// the number of rows of its example sentence (see exampleRows).
export function tooLongForPage(word, boxSize, extra = 0, pageLayout = 'classic') {
  return 2 * modelLines(word, boxSize, pageLayout) + extra > gridGeometry(boxSize, pageLayout).rowsPerPage;
}

// How many empty rows a word gets on this box size. rows is a number or "Page" (the rest of
// the page); a word with more model lines, or with its example sentence in the boxes (`extra`
// rows), has fewer rows left on a page.
export function emptyRows(rows, boxSize, lines = 1, extra = 0, pageLayout = 'classic') {
  const max = Math.max(0, gridGeometry(boxSize, pageLayout).maxRows - 2 * (lines - 1) - extra);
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
  return [...String(text ?? '')].reduce((sum, ch) => sum + (/[\u3007\u3400-\u9FFF]/.test(ch) ? 1 : 0.6), 0);
}

// Small boxes: where a word's part of speech goes, in the print row of its last model line,
// right after the word: { row (in the block), start (first column), end (after the last),
// text }, or null (no part of speech, or no room even at 6 pt).
export function smallPartOfSpeech(item, pageLayout = 'classic') {
  const text = partOfSpeechLabel(item.partOfSpeech);
  if (!text) return null;
  const { box, columns } = gridGeometry('small', pageLayout);
  const lines = modelLines(item.word, 'small', pageLayout);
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

// The most boxes an example sentence may have to be written under its word on the large-box
// sheet: 12 (one row) on the classic page; on a full page 30 (every example sentence), on as
// many rows of 13 as it needs.
export function exampleLimit(boxSize, pageLayout = 'classic') {
  if (boxSize !== 'large') return 0;
  return gridGeometry('large', pageLayout).full ? EXAMPLE_MAX_BOXES : SHORT_EXAMPLE_BOXES;
}

// Large boxes write a word's example sentence in KaiTi, one character per box, on its own
// row(s) right under the model rows: one row of 12 on the classic page (a longer sentence is
// printed on the sentence sheet only), as many rows of 13 as it needs on a full page (a
// sentence of 14–26 boxes takes 2 rows, 27–30 take 3). Small boxes print none.
export function exampleRows(item, boxSize, pageLayout = 'classic') {
  if (boxSize !== 'large' || !item.example) return 0;
  const boxes = [...item.example].length;
  if (boxes > exampleLimit(boxSize, pageLayout)) return 0;
  return Math.ceil(boxes / gridGeometry('large', pageLayout).columns);
}

// The lines of text under a large-box grid with an example sentence: one line
// "sentence   pinyin   - English" (the word underlined) for a sentence of one row; for a longer
// one (a full page only) its pinyin on one line and "- English" on the next, since the sentence
// is in the boxes above (on one line they would print too small).
export function exampleUnderLines(item, pageLayout = 'classic') {
  const rows = exampleRows(item, 'large', pageLayout);
  if (!rows) return [];
  if (rows === 1) return [{ text: exampleText(item), underline: exampleUnderline(item) }];
  return [item.examplePinyin, item.exampleMeaning ? '- ' + item.exampleMeaning : '']
    .filter(Boolean).map(text => ({ text, underline: null }));
}

// The rows of one block: model lines (KaiTi + print each), the example sentence's rows and the
// empty rows.
function headRows(item, boxSize, pageLayout = 'classic') {
  return 2 * modelLines(item.word, boxSize, pageLayout) + exampleRows(item, boxSize, pageLayout);
}
function blockRows(item, boxSize, pageLayout = 'classic') {
  const lines = modelLines(item.word, boxSize, pageLayout);
  const extra = exampleRows(item, boxSize, pageLayout);
  return 2 * lines + extra + emptyRows(item.rows, boxSize, lines, extra, pageLayout);
}

// A full page flows: a word starts on the page it is on when its model rows, its example rows and
// at least one empty row fit there (or all of them, with no empty rows); the empty rows that do
// not fit go on at the top of the next page as a "continued" piece. "Page" always starts a new
// page. fit(top) = how many rows fit from that place down; next(piece) = where the next piece on
// the same page starts; start = the top of a new page. Returns the pieces: { item, page, top,
// rows, continued }.
function flow(items, boxSize, pageLayout, { start, fit, next }) {
  const pieces = [];
  let page = -1;
  let last = null;
  for (const item of items) {
    const head = headRows(item, boxSize, pageLayout);
    const total = blockRows(item, boxSize, pageLayout);
    const need = Math.min(total, head + 1);
    let top = last === null ? start : next(last);
    if (page < 0 || (item.rows === 'Page' && last !== null) || fit(top, item, false) < need) {
      page += 1;
      top = start;
    }
    const here = Math.min(total, fit(top, item, false));
    last = { item, page, top, rows: here, continued: false };
    pieces.push(last);
    if (total > here) {
      page += 1;
      last = { item, page, top: start, rows: total - here, continued: true };
      pieces.push(last);
    }
  }
  return pieces;
}

function newPage() {
  // Lists in drawing order: crosses first, then characters, then the grid, then marks and texts.
  return { crosses: [], chars: [], grid: [], marks: [], texts: [] };
}

// Characters of one word, one per cell: a KaiTi row with the print row under it, and so on for
// every `columns` characters. [...word] keeps characters outside the BMP whole.
// (The sentence sheet, js/sentence-sheet.js, uses it too.)
// cell is the height of one row and strip the pinyin strip at its top (both in points; with
// no strip, cell = box): each character is centred in the square box under the strip.
export function addModelRows(page, word, x0, rowTop, box, columns, cell = box, strip = 0) {
  [...word].forEach((ch, i) => {
    const cx = x0 + (i % columns + 0.5) * box;
    const top = rowTop - 2 * Math.floor(i / columns) * cell;
    page.chars.push({ ch, font: kaiRowFont(ch), cx, cy: top - strip - box / 2 });
    page.chars.push({ ch, font: 'print', cx, cy: top - cell - strip - box / 2 });
  });
}

// The example sentence in KaiTi on the row(s) starting at rowTop, one character per cell,
// punctuation from the print font as in the KaiTi row.
function addSentenceRows(page, text, x0, rowTop, box, columns, cell = box, strip = 0) {
  [...text].forEach((ch, i) => {
    const cx = x0 + (i % columns + 0.5) * box;
    page.chars.push({ ch, font: kaiRowFont(ch), cx, cy: rowTop - Math.floor(i / columns) * cell - strip - box / 2 });
  });
}

// The line under the pinyin strip of every row from rowTop down (Full page with pinyin strip).
export function addStripLines(page, x0, x1, rowTop, rows, cell, strip) {
  if (!strip) return;
  for (let r = 0; r < rows; r++) {
    const y = rowTop - r * cell - strip;
    page.marks.push({ x1: x0, y1: y, x2: x1, y2: y, kind: 'strip' });
  }
}

// ---------------------------------------------------------------------------------------
// Small boxes (10 mm)
// ---------------------------------------------------------------------------------------

function layoutSmall(items, pageLayout) {
  const size = SIZES.small;
  const g = gridGeometry('small', pageLayout);
  const { box, cell, strip, columns } = g;
  const rowsPerPage = g.rowsPerPage;
  const x0 = (PAGE_WIDTH - columns * box) / 2;   // 15 mm side margins (10 mm with 19 columns)
  const gridTop = fromTop(g.gridTopMm);
  const gridRight = x0 + columns * box;

  // First decide which page and row each block starts on. Classic: a block that does not fit
  // starts a new page. Full page: pages flow (see flow), so a block may go on to the next page.
  let placed = [];   // { item, page, row, rows, continued }
  if (g.full) {
    placed = flow(items, 'small', pageLayout, {
      start: 0, fit: row => rowsPerPage - row, next: last => last.top + last.rows,
    }).map(({ top, ...piece }) => ({ ...piece, row: top }));
  } else {
    let page = 0;
    let row = 0;         // next free row on the current page
    for (const item of items) {
      const rows = blockRows(item, 'small', pageLayout);
      if (row + rows > rowsPerPage) {
        page += 1;
        row = 0;
      }
      placed.push({ item, page, row, rows, continued: false });
      row += rows;
    }
  }
  const pageCount = placed.length ? placed[placed.length - 1].page + 1 : 0;

  // The part-of-speech labels of each page: { row (on the page), start, end, text }.
  const labels = Array.from({ length: pageCount }, () => []);
  for (const { item, page: p, row: r, continued } of placed) {
    if (continued) continue;
    const label = smallPartOfSpeech(item, pageLayout);
    if (label) labels[p].push({ ...label, row: r + label.row });
  }

  // Then draw every page: the full grid, the blocks, and the header (the page number is in
  // the footer, drawn by draw.js).
  const pages = [];
  for (let p = 0; p < pageCount; p++) {
    const out = newPage();
    const labelOn = r => labels[p].find(label => label.row === r);
    for (let r = 0; r < rowsPerPage; r++) {
      const bottom = gridTop - (r + 1) * cell;   // the bottom of the row's square boxes
      const label = labelOn(r);
      // Dashed centre cross: one line across the row, one short line down each cell
      // (the same as reference/make_grid.py), in the square box only (not in a pinyin strip).
      // A label's boxes have none.
      if (label) {
        if (label.start > 0) out.crosses.push({ x1: x0, y1: bottom + box / 2, x2: x0 + label.start * box, y2: bottom + box / 2 });
        if (label.end < columns) out.crosses.push({ x1: x0 + label.end * box, y1: bottom + box / 2, x2: gridRight, y2: bottom + box / 2 });
      } else {
        out.crosses.push({ x1: x0, y1: bottom + box / 2, x2: gridRight, y2: bottom + box / 2 });
      }
      for (let c = 0; c < columns; c++) {
        if (label && c >= label.start && c < label.end) continue;
        const x = x0 + c * box + box / 2;
        out.crosses.push({ x1: x, y1: bottom, x2: x, y2: bottom + box });
      }
    }
    for (let r = 0; r <= rowsPerPage; r++) {
      const y = gridTop - r * cell;
      out.grid.push({ x1: x0, y1: y, x2: gridRight, y2: y });
    }
    // Vertical lines, from the top of the grid down, with a gap in the rows where they would
    // cross a label.
    for (let c = 0; c <= columns; c++) {
      const x = x0 + c * box;
      let from = 0;   // first row of the current piece of line
      for (let r = 0; r <= rowsPerPage; r++) {
        const label = r < rowsPerPage ? labelOn(r) : null;
        const gap = label && c > label.start && c < label.end;
        if (r === rowsPerPage || gap) {
          if (r > from) out.grid.push({ x1: x, y1: gridTop - from * cell, x2: x, y2: gridTop - r * cell });
          from = r + 1;
        }
      }
    }
    addStripLines(out, x0, gridRight, gridTop, rowsPerPage, cell, strip);
    for (const label of labels[p]) {
      const bottom = gridTop - (label.row + 1) * cell;
      out.texts.push({
        text: label.text, font: 'print', size: SMALL_POS_SIZE, color: SMALL_POS_COLOR, align: 'left',
        x: x0 + label.start * box + SMALL_POS_PAD * MM, y: bottom + box / 2 - 0.36 * SMALL_POS_SIZE,
        maxWidth: (label.end - label.start) * box - 2 * SMALL_POS_PAD * MM,
      });
    }
    if (g.header) {
      out.texts.push({
        text: HEADER_TEXT, font: 'print', size: 8.5, color: '#666666', align: 'left',
        x: x0, y: fromTop(SMALL_HEADER_Y),
        // The page number is in the footer (draw.js); draw.js shrinks the text if needed.
        maxWidth: columns * box,
      });
    }
    pages.push(out);
  }

  for (const { item, page: p, row: r, continued } of placed) {
    const out = pages[p];
    const top = gridTop - r * cell;
    out.marks.push({ x1: x0, y1: top, x2: gridRight, y2: top, kind: 'block' });
    if (continued) {
      // The rest of the word's empty rows, at the top of the page: its name, small and grey, in
      // the margin above the grid (between 7 and 11.25 mm from the top).
      out.texts.push({
        text: continuedText(item.word), font: 'print', size: CONTINUED_SMALL_SIZE, color: CONTINUED_COLOR, align: 'left',
        x: x0, y: top + CONTINUED_SMALL_GAP * MM, maxWidth: columns * box,
      });
    } else {
      addModelRows(out, item.word, x0, top, box, columns, cell, strip);
    }
  }
  const result = {
    boxSize: 'small', style: size, pages,
    blocks: placed.map(b => ({ page: b.page, row: b.row, rows: b.rows, ...(b.continued ? { continued: true } : {}) })),
  };
  if (g.full) result.footer = fullFooter(x0, gridRight);
  return result;
}

// ---------------------------------------------------------------------------------------
// Large boxes (15 mm)
// ---------------------------------------------------------------------------------------

function layoutLarge(items, pageLayout) {
  const size = SIZES.large;
  const g = gridGeometry('large', pageLayout);
  const { box, cell, strip, cellMm, columns } = g;
  const x0 = (PAGE_WIDTH - columns * box) / 2;   // 15 mm side margins (7.5 mm with 13 columns)
  const gridRight = x0 + columns * box;

  // First decide where each block goes: { item, page, gridTopMm, rows, under, continued }
  // (under = the lines of text under the grid: 0, 1 or 2).
  const underOf = (item, continued) => (continued ? 0 : exampleUnderLines(item, pageLayout).length);
  let placed = [];
  if (g.full) {
    placed = flow(items, 'large', pageLayout, {
      start: g.gridTopMm,
      fit: (top, item, continued) => Math.max(0, Math.floor((g.bottomFor(underOf(item, continued)) - top) / cellMm + 1e-6)),
      next: last => last.top + last.rows * cellMm + g.gridToCutFor(underOf(last.item, last.continued)) + g.cutToLabelMm + g.labelToGridMm,
    }).map(({ top, ...piece }) => ({ ...piece, gridTopMm: top, under: underOf(piece.item, piece.continued) }));
  } else {
    let page = -1;
    let last = null;   // the last block on the current page
    for (const item of items) {
      const rows = blockRows(item, 'large', pageLayout);
      const under = underOf(item, false);
      let gridTopMm = last === null ? g.gridTopMm
        : last.gridTopMm + last.rows * cellMm + g.gridToCutFor(last.under) + g.cutToLabelMm + g.labelToGridMm;
      // Small tolerance so that the lowest bottom (278.5 mm) itself is allowed despite rounding.
      if (last === null || gridTopMm + rows * cellMm > g.bottomFor(under) + 1e-6) {
        page += 1;
        gridTopMm = g.gridTopMm;
      }
      last = { item, page, gridTopMm, rows, under, continued: false };
      placed.push(last);
    }
  }

  const pages = [];
  const blocks = [];
  placed.forEach((block, i) => {
    const { item, gridTopMm, rows, under, continued } = block;
    if (!pages[block.page]) pages[block.page] = newPage();
    const out = pages[block.page];
    const before = placed[i - 1];
    if (before && before.page === block.page) {
      const cutMm = before.gridTopMm + before.rows * cellMm + g.gridToCutFor(before.under);
      out.marks.push({ x1: x0, y1: fromTop(cutMm), x2: gridRight, y2: fromTop(cutMm), kind: 'cut' });
    }

    const top = fromTop(gridTopMm);
    const label = continued ? continuedText(item.word) : labelText(item);
    if (label) {
      out.texts.push({
        text: label, font: 'print', size: LABEL_SIZE, color: continued ? CONTINUED_COLOR : '#000000', align: 'left',
        x: x0, y: fromTop(gridTopMm - g.labelToGridMm), maxWidth: columns * box,
      });
    }
    // Dashed centre cross in every square box (one short line each way, as in the sample).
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
    blocks.push({ page: block.page, gridTopMm, rows, ...(continued ? { continued: true } : {}) });
    if (continued) return;
    addModelRows(out, item.word, x0, top, box, columns, cell, strip);
    // The example sentence is written under the word when it fits (see exampleRows).
    if (exampleRows(item, 'large', pageLayout)) {
      addSentenceRows(out, item.example, x0, top - 2 * modelLines(item.word, 'large', pageLayout) * cell, box, columns, cell, strip);
    }
    exampleUnderLines(item, pageLayout).forEach((line, k) => {
      out.texts.push({
        text: line.text, font: 'print', size: EXAMPLE_SIZE, color: '#000000', align: 'left',
        x: x0, y: fromTop(gridTopMm + rows * cellMm + GRID_TO_EXAMPLE * (k + 1)), maxWidth: columns * box,
        underline: line.underline,
      });
    });
  });
  const result = { boxSize: 'large', style: size, pages, blocks };
  if (g.full) result.footer = fullFooter(x0, gridRight);
  return result;
}

// items = [{ word, pinyin, partOfSpeech?, meaning, rows, example?, examplePinyin?, exampleMeaning? }],
// boxSize = "small" | "large". Small boxes print the part of speech in grey in the print row
// after the word (see smallPartOfSpeech); large boxes print it in the label above the grid.
// (Only large boxes print the example sentence: in KaiTi on its own row(s) under the model rows,
// and as a small line with pinyin and English under the grid; on the classic page only one of
// 12 boxes or fewer, on a full page every one, see exampleRows).
// On a full page, pages flow: a block may go on at the top of the next page as a piece with
// `continued: true` in `blocks` (see flow).
// Returns { boxSize, style, pages, blocks }. Each page lists, in drawing order:
// crosses (dashed), chars (cell centres), grid (solid), marks (block/cut lines), texts
// (a text may have `underline`: { start, end } of the characters to underline).
// pageLayout = "classic" | "full" | "full-pinyin" (see PAGE_LAYOUTS); a full-page layout also
// returns `footer` ({ y, left, right } in points), where draw.js puts the footer.
export function layoutSheet(items, boxSize = 'small', pageLayout = 'classic') {
  if (!SIZES[boxSize]) throw new Error(`Unknown box size: ${boxSize}`);
  const layout = pageLayoutOf(pageLayout);
  for (const item of items) {
    if ([...item.word].length === 0) throw new Error('A word is empty.');
    if (tooLongForPage(item.word, boxSize, exampleRows(item, boxSize, layout), layout)) {
      throw new Error(`"${item.word}" is too long for one page.`);
    }
  }
  return boxSize === 'small' ? layoutSmall(items, layout) : layoutLarge(items, layout);
}
