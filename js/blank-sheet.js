// The blank sheet (the owner's decision, December 2026): pages of empty boxes, no words. For
// free practice, dictation or copying from a book. It needs no word list.
// No browser APIs and no PDF library, so Node tests can check the numbers directly.
//
// Settings (tab 2, Sheet type "Blank sheet"):
//   box: 10, 12 or 15 (mm)
//   pageLayout: the "Page layout" setting, shared with the grid and sentence sheets:
//     "full-pinyin" (7 mm margins, a 5 mm pinyin strip on top of every box), "full" (7 mm
//     margins, square boxes) or "classic" (15 mm side margins, grid from 20 to 280 mm)
//   pages: 1-20
//   guide: the lines inside each box: "tian" (田字格, the dashed cross the other sheets have),
//     "mi" (米字格: the cross and both diagonals) or "plain" (no guide lines)

import { MM, PAGE_HEIGHT, SIZES, STRIP_MM, FULL_MARGIN, pageLayoutOf, fullFooter, addStripLines } from './layout.js';

export const BLANK_BOXES = [10, 12, 15];
export const DEFAULT_BLANK_BOX = 10;
export const BLANK_GUIDES = ['tian', 'mi', 'plain'];
export const DEFAULT_BLANK_GUIDE = 'tian';
export const MOST_BLANK_PAGES = 20;
export const GUIDE_NAMES = { tian: '田字格', mi: '米字格', plain: 'plain boxes' };

// Where the grid may go, in mm from the page's left and top edges.
const FULL_AREA = { left: FULL_MARGIN, right: 210 - FULL_MARGIN, top: FULL_MARGIN, bottom: 285.5 };
const CLASSIC_AREA = { left: 15, right: 195, top: 20, bottom: 280 };

export function blankBoxOf(value) {
  const n = Number(value);
  return BLANK_BOXES.includes(n) ? n : DEFAULT_BLANK_BOX;
}

export function blankGuideOf(value) {
  return BLANK_GUIDES.includes(value) ? value : DEFAULT_BLANK_GUIDE;
}

// 1-20 pages; anything else becomes the nearest of those (an empty box: 1).
export function clampPages(value) {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(MOST_BLANK_PAGES, n);
}

// The numbers of one box size in one page layout: as many whole boxes as fit across, as many
// whole rows as fit down, the grid centred both ways. With the pinyin strip a row is the strip
// and the square box under it (cellMm = boxMm + 5).
export function blankGeometry(box, pageLayout = 'full-pinyin') {
  const boxMm = blankBoxOf(box);
  const layout = pageLayoutOf(pageLayout);
  const full = layout !== 'classic';
  const stripMm = layout === 'full-pinyin' ? STRIP_MM : 0;
  const cellMm = boxMm + stripMm;
  const area = full ? FULL_AREA : CLASSIC_AREA;
  const width = area.right - area.left;
  const height = area.bottom - area.top;
  const columns = Math.floor(width / boxMm + 1e-9);
  const rows = Math.floor(height / cellMm + 1e-9);
  return {
    boxMm, stripMm, cellMm, columns, rows, full, pageLayout: layout,
    gridLeftMm: (210 - columns * boxMm) / 2,
    gridTopMm: area.top + (height - rows * cellMm) / 2,
  };
}

// The name in the footer and the PDF title: "Blank sheet · 10 mm · pinyin strip".
export function blankTitle({ box, pageLayout, guide } = {}) {
  const g = blankGeometry(box, pageLayout);
  const parts = ['Blank sheet', `${g.boxMm} mm`];
  if (g.stripMm) parts.push('pinyin strip');
  const kind = blankGuideOf(guide);
  if (kind !== 'tian') parts.push(GUIDE_NAMES[kind]);
  return parts.join(' · ');
}

// The PDF's file name: "blank_10mm_strip.pdf", "blank_15mm.pdf", "blank_12mm_mizige.pdf".
export function blankFileName({ box, pageLayout, guide } = {}) {
  const g = blankGeometry(box, pageLayout);
  const kind = blankGuideOf(guide);
  return `blank_${g.boxMm}mm${g.stripMm ? '_strip' : ''}${kind === 'mi' ? '_mizige' : kind === 'plain' ? '_plain' : ''}.pdf`;
}

// 10 mm boxes have the small-box sheet's lines; 12 and 15 mm the large-box sheet's (as on the
// sentence sheet).
function styleFor(boxMm) {
  const base = boxMm <= 10 ? SIZES.small : SIZES.large;
  return { box: boxMm * MM, grid: base.grid, cross: base.cross, strip: base.strip };
}

function newPage() {
  return { crosses: [], chars: [], grid: [], marks: [], texts: [] };
}

// options = { box, pageLayout, pages, guide }. Returns the same shape as layoutSheet:
// { boxSize, style, pages, blocks, footer? }; every page is the whole grid.
export function layoutBlank(options = {}) {
  const g = blankGeometry(options.box, options.pageLayout);
  const guide = blankGuideOf(options.guide);
  const pageCount = clampPages(options.pages);
  const box = g.boxMm * MM;
  const strip = g.stripMm * MM;
  const cell = g.cellMm * MM;
  const x0 = g.gridLeftMm * MM;
  const x1 = x0 + g.columns * box;
  const top = PAGE_HEIGHT - g.gridTopMm * MM;

  const pages = [];
  for (let p = 0; p < pageCount; p++) {
    const out = newPage();
    for (let r = 0; r < g.rows; r++) {
      const bottom = top - (r + 1) * cell;   // the bottom of the row's square boxes (under the strip)
      for (let c = 0; c < g.columns; c++) {
        const left = x0 + c * box;
        if (guide !== 'plain') {
          out.crosses.push({ x1: left, y1: bottom + box / 2, x2: left + box, y2: bottom + box / 2 });
          out.crosses.push({ x1: left + box / 2, y1: bottom, x2: left + box / 2, y2: bottom + box });
        }
        if (guide === 'mi') {
          out.crosses.push({ x1: left, y1: bottom, x2: left + box, y2: bottom + box });
          out.crosses.push({ x1: left, y1: bottom + box, x2: left + box, y2: bottom });
        }
      }
    }
    for (let r = 0; r <= g.rows; r++) {
      const y = top - r * cell;
      out.grid.push({ x1: x0, y1: y, x2: x1, y2: y });
    }
    for (let c = 0; c <= g.columns; c++) {
      const x = x0 + c * box;
      out.grid.push({ x1: x, y1: top, x2: x, y2: top - g.rows * cell });
    }
    addStripLines(out, x0, x1, top, g.rows, cell, strip);
    pages.push(out);
  }
  const result = {
    boxSize: g.boxMm, style: styleFor(g.boxMm), pages,
    blocks: pages.map((_, page) => ({ page, row: 0, rows: g.rows })),
  };
  // Full page: the footer lined up with the grid, as on the other full-page sheets.
  if (g.full) result.footer = fullFooter(x0, x1);
  return result;
}
