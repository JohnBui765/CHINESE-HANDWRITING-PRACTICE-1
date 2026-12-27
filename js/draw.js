// Turns a layout (from layout.js) into PDF bytes with pdf-lib.
// Runs inside the worker (js/sheet-worker.js) and in Node tests.

import * as fontkitModule from '../vendor/fontkit.esm.min.js';
import { PDFDocument, rgb, LineCapStyle } from '../vendor/pdf-lib.esm.min.js';
import { PAGE_WIDTH, PAGE_HEIGHT } from './layout.js';

const fontkit = fontkitModule.default ?? fontkitModule;

// "#9a9a9a" -> pdf-lib colour
function colour(hex) {
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function line(page, l, style) {
  page.drawLine({
    start: { x: l.x1, y: l.y1 },
    end: { x: l.x2, y: l.y2 },
    thickness: style.width,
    color: colour(style.color),
    dashArray: style.dash,       // undefined = solid line
    dashPhase: 0,
    lineCap: style.cap === 'round' ? LineCapStyle.Round : undefined,
  });
}

// A filled rectangle (corners rounded by `radius`, an optional border) or a filled circle:
// the grammar sheet's header band, chips, tip boxes and section numbers.
function shape(page, s) {
  const color = s.color ? colour(s.color) : undefined;
  const border = s.border ? { borderColor: colour(s.border), borderWidth: s.borderWidth ?? 0.5 } : {};
  if (s.kind === 'circle') {
    page.drawCircle({ x: s.x, y: s.y, size: s.r, color, ...border });
    return;
  }
  const r = Math.min(s.radius || 0, s.width / 2, s.height / 2);
  if (!r) {
    page.drawRectangle({ x: s.x, y: s.y, width: s.width, height: s.height, color, ...border });
    return;
  }
  // An SVG path from the top-left corner, y going down (pdf-lib turns it the right way up).
  const w = s.width;
  const h = s.height;
  const path = `M ${r} 0 H ${w - r} Q ${w} 0 ${w} ${r} V ${h - r} Q ${w} ${h} ${w - r} ${h} H ${r} ` +
    `Q 0 ${h} 0 ${h - r} V ${r} Q 0 0 ${r} 0 Z`;
  page.drawSvgPath(path, { x: s.x, y: s.y + h, color, ...border });
}

// A text in parts with their own font and size, side by side on one baseline (the sentence
// sheet's label: the phrase in KaiTi, then its pinyin and meaning in the print font). When the
// whole is wider than maxWidth, every part shrinks by the same amount.
function drawRuns(page, t, fonts) {
  const natural = t.runs.reduce((sum, run) => sum + fonts[run.font].widthOfTextAtSize(run.text, run.size), 0);
  const scale = t.maxWidth && natural > t.maxWidth ? t.maxWidth / natural : 1;
  let x = t.x;
  for (const run of t.runs) {
    const font = fonts[run.font];
    const size = run.size * scale;
    page.drawText(run.text, { x, y: t.y, size, font, color: colour(t.color) });
    x += font.widthOfTextAtSize(run.text, size);
  }
}

// The footer: small grey print-font text below every layout's lowest line (284 mm at most;
// 282 mm in the 1 cm page layouts, whose footer is at 285 mm: see layout.footer).
export const FOOTER = { y: (297 - 291) * 72 / 25.4, left: 15 * 72 / 25.4, right: 195 * 72 / 25.4, size: 8, color: '#666666' };

// The lesson name for the footer; none for a list that has no name.
export function footerName(title) {
  const name = String(title ?? '').trim();
  return name === 'Untitled' || name === 'Hanzi Grid' ? '' : name;
}

export function footerPageText(n, total) {
  return `Page ${n} of ${total}`;
}

// place = { y, left, right } in points: a layout's own footer place (the 1 cm page layouts put
// it at 285 mm, lined up with the grid); without one, FOOTER's.
function drawFooter(page, font, name, n, total, place = {}) {
  const at = { ...FOOTER, ...place };
  const color = colour(FOOTER.color);
  const pageText = footerPageText(n, total);
  const pageWidth = font.widthOfTextAtSize(pageText, FOOTER.size);
  page.drawText(pageText, { x: at.right - pageWidth, y: at.y, size: FOOTER.size, font, color });
  if (!name) return;
  // A long name shrinks to fit the space left of the page number.
  const space = at.right - pageWidth - at.left - 8 * 72 / 25.4;
  const natural = font.widthOfTextAtSize(name, FOOTER.size);
  const size = natural > space ? FOOTER.size * space / natural : FOOTER.size;
  page.drawText(name, { x: at.left, y: at.y, size, font, color });
}

// fontBytes = { kai, print } (ArrayBuffer or Uint8Array of the .ttf files).
// Returns the PDF as a Uint8Array. options.subsetFonts = false and options.footer = false are
// only for tests.
export async function drawSheet(layout, fontBytes, title = 'Hanzi Grid', options = {}) {
  const subset = options.subsetFonts !== false;
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(title);
  pdf.setCreator('Hanzi Grid');
  // subset: true = the PDF only carries the characters it uses.
  const fonts = {
    kai: await pdf.embedFont(fontBytes.kai, { subset }),
    print: await pdf.embedFont(fontBytes.print, { subset }),
  };
  const style = layout.style;
  const charSize = 0.8 * style.box;
  const black = rgb(0, 0, 0);

  const pageCount = layout.pages.length;
  for (const [index, p] of layout.pages.entries()) {
    const page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);

    // 0. filled boxes and hatched boxes (the passage sheet's indent and punctuation boxes);
    //    other layouts have none
    for (const f of p.fills || []) {
      page.drawRectangle({ x: f.x, y: f.y, width: f.width, height: f.height, color: colour(f.color) });
    }
    for (const l of p.hatch || []) line(page, l, style.hatch);
    for (const s of p.shapes || []) shape(page, s);

    // 1. dashed centre crosses (the passage sheet has none)
    for (const l of p.crosses || []) line(page, l, style.cross);

    // 2. characters, each centred in its own cell; baseline as in reference/make_grid.py.
    //    A character may have its own scale (the passage sheet draws one at 90%).
    for (const c of p.chars) {
      const font = fonts[c.font];
      const size = charSize * (c.scale ?? 1);
      const width = font.widthOfTextAtSize(c.ch, size);
      page.drawText(c.ch, {
        x: c.cx - width / 2,
        y: c.cy - 0.36 * size,
        size,
        font,
        color: c.color ? colour(c.color) : black,   // a sentence sheet's KaiTi row greys the words around its phrase
      });
    }

    // 3. the solid grid
    for (const l of p.grid) line(page, l, style.grid);

    // 4. block lines (small boxes), cut lines (large boxes, sentence sheet), answer lines
    //    (practice sheet), phrase underlines (sentence sheet); each kind has its own style in
    //    layout.style
    for (const m of p.marks || []) line(page, m, style[m.kind]);

    // 5. header, page numbers, labels and example sentences; shrink a text that is wider than
    //    its space
    for (const t of p.texts) {
      if (t.runs) {
        drawRuns(page, t, fonts);
        continue;
      }
      const font = fonts[t.font];
      let size = t.size;
      const natural = font.widthOfTextAtSize(t.text, size);
      if (t.maxWidth && natural > t.maxWidth) size = size * t.maxWidth / natural;
      const width = font.widthOfTextAtSize(t.text, size);
      const x = t.align === 'right' ? t.x - width : t.align === 'center' ? t.x - width / 2 : t.x;
      page.drawText(t.text, { x, y: t.y, size, font, color: colour(t.color) });
      // A bold text (the grammar sheet's headings): the regular font drawn twice, a hair apart.
      if (t.bold) page.drawText(t.text, { x: x + 0.022 * size, y: t.y, size, font, color: colour(t.color) });
      // An example sentence underlines its word: the same characters as in the boxes above.
      if (t.underline) {
        const start = x + font.widthOfTextAtSize(t.text.slice(0, t.underline.start), size);
        const end = x + font.widthOfTextAtSize(t.text.slice(0, t.underline.end), size);
        const y = t.y - 0.17 * size;
        page.drawLine({ start: { x: start, y }, end: { x: end, y }, thickness: 0.05 * size, color: colour(t.color) });
      }
    }

    // 6. the footer of every page, whatever the sheet: the lesson name at the bottom left and
    //    "Page n of N" at the bottom right
    if (options.footer !== false) drawFooter(page, fonts.print, footerName(title), index + 1, pageCount, layout.footer);
  }
  return await pdf.save();
}
