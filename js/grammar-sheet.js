// The Grammar sheet: a grammar file (js/grammar.js) laid out as designed A4 pages, the look of
// the 在 sample the owner approved (December 2026): a dark header band with the word large in
// the handwriting font, numbered sections, patterns as chips, examples with the grammar word
// black and the other characters 70% grey (the sentence sheet's rule), tables, tip boxes, the
// mistake struck through in red above its green correction, a quiz, and its answers on a page
// of their own at the end. The footer (list name + "Page n of N") comes from draw.js.
//
// No browser APIs and no PDF library: the layout needs to know how wide a text is, so the
// caller passes measure(text, font, size) (the worker measures with the real fonts; without
// it, widths are estimated). The result has the shape draw.js reads: { style, pages }, each
// page with texts, shapes and marks (and empty chars and grid).

import { MM, PAGE_HEIGHT, estimateEm } from './layout.js';
import { PUNCTUATION } from './extract.js';
import { wordClasses, registerText, printable } from './grammar.js';

const X0 = 15 * MM;
const X1 = 195 * MM;
const WIDTH = X1 - X0;
const TOP = 15 * MM;
const BOTTOM = 282 * MM;     // the footer's baseline is at 291 mm

export const GRAMMAR_COLOURS = {
  navy: '#1f2a44', red: '#b5352a', green: '#2e7d4f', amber: '#a86400', black: '#000000',
  grey: '#4d4d4d',       // 70% ink: the other characters of an example (as on the sentence sheet)
  text: '#222222', soft: '#666666', plus: '#8a8a8a', paper: '#f4efe7', amberPaper: '#fbefd6',
  line: '#ddd3c3', chip: '#444444', white: '#ffffff', headSoft: '#c9d1e6', wrong: '#8a3b33',
};
const C = GRAMMAR_COLOURS;

const STYLE = {
  box: 0,
  hair: { width: 0.5, color: C.line },
  strike: { width: 1, color: C.red },
  tick: { width: 1.3, color: C.green, cap: 'round' },
  xmark: { width: 1.3, color: C.red, cap: 'round' },
  gap: { width: 0.7, color: C.chip },
};

const IDEOGRAPH = /[\u3007\u3400-\u4DBF\u4E00-\u9FFF]/;
const CHINESE_PUNCT = new RegExp(`[${PUNCTUATION}＿（）]`);
// Punctuation that should not start a line: it stays at the end of the line before.
const NO_START = /^[。，、！？：；”’》…）),.!?:;]/;

const TIP_LABELS = { intro: 'IN SHORT', note: 'NOTE', tone: 'TONE · 声调', check: 'CHECK · NOT SURE' };
const PATTERN_LABELS = { pattern: 'PATTERN', negative: 'NEGATIVE · 否定', question: 'QUESTION · 疑问' };
const TABLE_HEADS = { rule: ['If you see', 'It is'], compare: ['Form', 'Means'] };

function estimate(text, font, size) {
  return estimateEm(text) * size;
}

// "?" for a character the fonts can't print.
function safe(text) {
  return [...String(text ?? '')].map(ch => (printable(ch) || /\s/.test(ch) ? ch : '?')).join('');
}

// ---------------------------------------------------------------------------------------
// Texts in pieces, wrapped into lines
// ---------------------------------------------------------------------------------------

// A text in the print font, with its Chinese characters in the handwriting font (a little
// larger); Chinese punctuation stays in the print font, which puts 。 where mainland China
// writes it. style = { size, color, bold, kaiSize, kaiColor }
function mixed(text, style) {
  const pieces = [];
  for (const ch of safe(text)) {
    const kai = IDEOGRAPH.test(ch);
    const piece = kai
      ? { font: 'kai', size: style.kaiSize || style.size * 1.15, color: style.kaiColor || style.color, bold: false }
      : { font: 'print', size: style.size, color: style.color, bold: Boolean(style.bold) };
    const before = pieces[pieces.length - 1];
    if (before && before.font === piece.font && before.size === piece.size && before.color === piece.color &&
      before.bold === piece.bold) before.text += ch;
    else pieces.push({ ...piece, text: ch });
  }
  return pieces;
}

// A Chinese sentence in the handwriting font: the grammar words (`words`, longest first) in
// black, every other character and mark in grey. Punctuation in the print font.
function marked(text, words, size, { color = C.grey, strong = C.black } = {}) {
  const chars = [...String(text ?? '')];
  const black = chars.map(() => false);
  const sorted = [...words].filter(Boolean).sort((a, b) => b.length - a.length);
  const joined = chars.join('');
  for (const word of sorted) {
    let at = joined.indexOf(word);
    while (at >= 0) {
      // indexOf counts UTF-16 units; the characters used here are all one unit long.
      for (let k = at; k < at + word.length; k++) black[k] = true;
      at = joined.indexOf(word, at + word.length);
    }
  }
  return chars.map((ch, i) => ({
    text: safe(ch),
    font: IDEOGRAPH.test(ch) ? 'kai' : 'print',
    size: IDEOGRAPH.test(ch) ? size : size * 0.9,
    color: black[i] ? strong : color,
    bold: false,
  }));
}

// Cuts pieces into tokens a line may break between: each Chinese character and mark on its
// own, a Latin word with the spaces after it.
function tokens(pieces, measure) {
  const out = [];
  for (const piece of pieces) {
    if (piece.gap) {
      out.push({ ...piece, width: piece.width });
      continue;
    }
    const parts = piece.font === 'kai' || IDEOGRAPH.test(piece.text) || CHINESE_PUNCT.test(piece.text)
      ? splitChinese(piece.text)
      : piece.text.match(/\S+|\s+/g) || [];
    for (const text of parts) {
      out.push({ ...piece, text, space: /^\s+$/.test(text), width: measure(text, piece.font, piece.size) });
    }
  }
  return out;
}

// Chinese text: one token per character, but a Latin word inside it stays whole.
function splitChinese(text) {
  return String(text).match(/[A-Za-z0-9\u00C0-\u024F'’-]+|\s+|./gu) || [];
}

// Wraps tokens into lines no wider than maxWidth. Returns [{ tokens, width }].
function wrap(list, maxWidth) {
  const lines = [];
  let line = [];
  let width = 0;
  const finish = () => {
    while (line.length && line[line.length - 1].space) {
      width -= line[line.length - 1].width;
      line.pop();
    }
    if (line.length) lines.push({ tokens: line, width });
    line = [];
    width = 0;
  };
  for (const token of list) {
    if (token.space && !line.length) continue;
    if (line.length && width + token.width > maxWidth && !token.space && !NO_START.test(token.text)) finish();
    if (token.space && !line.length) continue;
    line.push(token);
    width += token.width;
  }
  finish();
  return lines.length ? lines : [];
}

function wrapPieces(pieces, maxWidth, measure) {
  return wrap(tokens(pieces, measure), maxWidth);
}

// Puts one line on the page, its left edge at x and its baseline `base` mm-points from the
// page top. Tokens of the same look become one text; a gap becomes an underline.
function emitLine(page, line, x, base) {
  let cx = x;
  let run = null;
  const flush = () => {
    if (run && run.text) {
      page.texts.push({ text: run.text, x: run.x, y: PAGE_HEIGHT - base, font: run.font, size: run.size, color: run.color, bold: run.bold });
    }
    run = null;
  };
  for (const token of line.tokens) {
    if (token.gap) {
      flush();
      page.marks.push({ kind: 'gap', x1: cx + 1, y1: PAGE_HEIGHT - base - 1.2, x2: cx + token.width - 1, y2: PAGE_HEIGHT - base - 1.2 });
      cx += token.width;
      continue;
    }
    if (run && run.font === token.font && run.size === token.size && run.color === token.color && run.bold === token.bold) {
      run.text += token.text;
    } else {
      flush();
      run = { text: token.text, x: cx, font: token.font, size: token.size, color: token.color, bold: token.bold };
    }
    cx += token.width;
  }
  flush();
  return cx - x;
}

function text(page, value, x, base, font, size, color, extra = {}) {
  page.texts.push({ text: safe(value), x, y: PAGE_HEIGHT - base, font, size, color, ...extra });
}

function rect(page, x, top, width, height, color, extra = {}) {
  page.shapes.push({ kind: 'rect', x, y: PAGE_HEIGHT - top - height, width, height, color, ...extra });
}

function hline(page, kind, x1, x2, top) {
  page.marks.push({ kind, x1, y1: PAGE_HEIGHT - top, x2, y2: PAGE_HEIGHT - top });
}

// ---------------------------------------------------------------------------------------
// The blocks of the sheet. Each is { space (before it), height, keep (with the next), draw }.
// ---------------------------------------------------------------------------------------

function headerBlock(doc, measure) {
  const height = 30 * MM;
  const word = safe(doc.word || doc.name);
  let wordSize = 46;
  const wordWidth = measure(word, 'kai', wordSize);
  if (wordWidth > 70 * MM) wordSize = wordSize * 70 * MM / wordWidth;
  const classes = wordClasses(doc);
  const english = classes.map(c => c.en).join('  ·  ');
  const level = [doc.level && doc.level.hsk, doc.level && registerText(doc.level.register)].filter(Boolean).join(' · ');
  const chinese = [classes.map(c => c.zh).join(' · '), level].filter(Boolean).join('    ');
  return {
    space: 0, height, keep: false,
    draw(page, top) {
      rect(page, X0, top, WIDTH, height, C.navy, { radius: 3 * MM });
      const w = measure(word, 'kai', wordSize);
      text(page, word, X0 + 9 * MM, top + height / 2 + 0.36 * wordSize, 'kai', wordSize, C.white);
      const tx = X0 + 9 * MM + w + 8 * MM;
      const room = X1 - 8 * MM - tx;
      // The badge ("GRAMMAR") at the top right.
      const label = safe(String(doc.label || 'Grammar').toUpperCase());
      const labelWidth = measure(label, 'print', 7.5);
      const pill = { width: labelWidth + 6 * MM, height: 5.2 * MM };
      rect(page, X1 - 5 * MM - pill.width, top + 4 * MM, pill.width, pill.height, C.red, { radius: 2.6 * MM });
      text(page, label, X1 - 5 * MM - pill.width / 2, top + 4 * MM + pill.height / 2 + 2.6, 'print', 7.5, C.white,
        { align: 'center', bold: true });
      const lines = [];
      if (doc.pinyin) lines.push({ value: doc.pinyin, size: 20, color: C.white, bold: true, gap: 0 });
      if (english) lines.push({ value: english, size: 10.5, color: C.headSoft });
      if (chinese) lines.push({ value: chinese, size: 9.5, color: C.headSoft });
      const bases = lines.length === 3 ? [11.5, 18, 24] : lines.length === 2 ? [13, 20.5] : [17];
      lines.forEach((line, i) => {
        const pieces = mixed(line.value, { size: line.size, color: line.color, bold: line.bold, kaiSize: line.size * 1.05 });
        const width = room - (i === 0 ? pill.width + 2 * MM : 0);
        const [first] = wrapPieces(pieces, Infinity, measure);
        if (!first) return;
        // Too wide: every piece shrinks by the same amount.
        const scale = first.width > width ? width / first.width : 1;
        const shrunk = scale < 1 ? wrapPieces(pieces.map(p => ({ ...p, size: p.size * scale })), Infinity, measure)[0] : first;
        emitLine(page, shrunk, tx, top + bases[i] * MM);
      });
    },
  };
}

function sectionBlock(section, number, measure) {
  const height = 10.5 * MM;
  return {
    space: 6 * MM, height, keep: true,
    draw(page, top) {
      let x = X0;
      if (number) {
        const r = 3.4 * MM;
        page.shapes.push({ kind: 'circle', x: X0 + r, y: PAGE_HEIGHT - top - 4 * MM, r, color: C.red });
        text(page, String(number), X0 + r, top + 4 * MM + 3.1, 'print', 9, C.white, { align: 'center', bold: true });
        x = X0 + 9.5 * MM;
      }
      const pieces = [
        ...mixed(section.name, { size: 15, color: C.navy, bold: true, kaiSize: 16, kaiColor: C.navy }),
      ];
      if (section.term) pieces.push({ text: '   ', font: 'print', size: 11, color: C.soft, bold: false },
        ...mixed(section.term, { size: 10.5, color: C.soft, kaiSize: 12 }));
      if (section.gloss) pieces.push({ text: '   ', font: 'print', size: 11, color: C.soft, bold: false },
        ...mixed(`“${section.gloss}”`, { size: 10.5, color: C.soft, kaiSize: 12 }));
      const [line] = wrapPieces(pieces, Infinity, measure);
      if (line) {
        const room = X1 - x;
        const scale = line.width > room ? room / line.width : 1;
        const fitted = scale < 1 ? wrapPieces(pieces.map(p => ({ ...p, size: p.size * scale })), Infinity, measure)[0] : line;
        emitLine(page, fitted, x, top + 6.2 * MM);
      }
      hline(page, 'hair', X0, X1, top + 9.5 * MM);
    },
  };
}

function patternBlock(block, measure) {
  const chipHeight = 7.4 * MM;
  const pad = 3.2 * MM;
  const plus = 2.4 * MM;
  // Lay the chips out in rows.
  const chips = block.slots.map(slot => {
    const dark = IDEOGRAPH.test(slot) && !/[A-Za-z]/.test(slot);
    const pieces = dark
      ? mixed(slot, { size: 11, color: C.white, kaiSize: 13, kaiColor: C.white })
      : mixed(slot, { size: 10, color: C.chip, kaiSize: 12, kaiColor: C.black });
    const [line] = wrapPieces(pieces, Infinity, measure);
    const inner = line ? line.width : 0;
    return { dark, line, width: Math.min(inner + 2 * pad, WIDTH) };
  });
  const plusWidth = measure('+', 'print', 11);
  const rows = [[]];
  let x = 0;
  for (const chip of chips) {
    const need = (rows[rows.length - 1].length ? plus * 2 + plusWidth : 0) + chip.width;
    if (x + need > WIDTH && rows[rows.length - 1].length) {
      rows.push([]);
      x = 0;
    }
    rows[rows.length - 1].push(chip);
    x += (rows[rows.length - 1].length > 1 ? plus * 2 + plusWidth : 0) + chip.width;
  }
  const height = 4.6 * MM + rows.length * chipHeight + (rows.length - 1) * 2 * MM + 1.5 * MM;
  return {
    space: block.tag === 'pattern' ? 4 * MM : 3.5 * MM, height, keep: true,
    draw(page, top) {
      text(page, PATTERN_LABELS[block.tag], X0, top + 2.8 * MM, 'print', 7.5, block.tag === 'pattern' ? C.soft : C.red,
        { bold: block.tag !== 'pattern' });
      rows.forEach((row, r) => {
        const rowTop = top + 4.6 * MM + r * (chipHeight + 2 * MM);
        let cx = X0;
        row.forEach((chip, i) => {
          if (i > 0) {
            text(page, '+', cx + plus, rowTop + chipHeight / 2 + 3.6, 'print', 11, C.plus);
            cx += plus * 2 + plusWidth;
          }
          rect(page, cx, rowTop, chip.width, chipHeight, chip.dark ? C.navy : C.paper,
            chip.dark ? { radius: 1.8 * MM } : { radius: 1.8 * MM, border: C.line, borderWidth: 0.6 });
          if (chip.line) {
            const size = Math.max(...chip.line.tokens.map(t => t.size));
            emitLine(page, chip.line, cx + (chip.width - chip.line.width) / 2, rowTop + chipHeight / 2 + 0.36 * size);
          }
          cx += chip.width;
        });
      });
    },
  };
}

// A Chinese sentence (wrapped), then its pinyin and English, from `x`. Returns the parts and
// the height; draw puts them on a page.
function sentenceParts(value, pinyin, meaning, words, x, measure, { size = 17, pieces = null } = {}) {
  const width = X1 - x;
  const hanzi = wrapPieces(pieces || marked(value, words, size), width, measure);
  const pin = pinyin ? wrapPieces(mixed(pinyin, { size: 10, color: C.navy }), width, measure) : [];
  const eng = meaning ? wrapPieces(mixed(meaning, { size: 9.5, color: C.soft, kaiSize: 10.5 }), width, measure) : [];
  const hanziStep = size * 1.32;
  const bases = [];
  let base = size * 1.02;
  for (let i = 0; i < hanzi.length; i++) {
    bases.push({ line: hanzi[i], at: base });
    if (i < hanzi.length - 1) base += hanziStep;
  }
  if (pin.length) base += 5.2 * MM;
  pin.forEach((line, i) => {
    if (i) base += 4.4 * MM;
    bases.push({ line, at: base });
  });
  if (eng.length) base += 4.6 * MM;
  eng.forEach((line, i) => {
    if (i) base += 4.2 * MM;
    bases.push({ line, at: base });
  });
  const height = base + 2 * MM;
  return {
    height, hanzi,
    draw(page, top) {
      for (const { line, at } of bases) emitLine(page, line, x, top + at);
    },
  };
}

function exampleBlock(block, words, measure) {
  const x = X0 + 5 * MM;
  const parts = sentenceParts(block.text, block.pinyin, block.meaning, words, x, measure);
  return {
    space: 2.6 * MM, height: parts.height, keep: false,
    draw(page, top) {
      rect(page, X0, top + 0.6 * MM, 1.1 * MM, parts.height - 1.2 * MM, C.red);
      parts.draw(page, top);
    },
  };
}

function tipBlock(block, measure) {
  const pad = 4 * MM;
  const check = block.tag === 'check';
  const lines = block.lines.flatMap(value =>
    wrapPieces(mixed(value, { size: 10, color: C.text, kaiSize: 11.5 }), WIDTH - 2 * pad, measure));
  const step = 5 * MM;
  const height = 5 * MM + 5 * MM + (lines.length - 1) * step + 3 * MM;
  return {
    space: 3.5 * MM, height, keep: false,
    draw(page, top) {
      rect(page, X0, top, WIDTH, height, check ? C.amberPaper : C.paper, { radius: 2 * MM });
      if (check) rect(page, X0, top, 1.3 * MM, height, C.amber);
      text(page, TIP_LABELS[block.tag], X0 + pad, top + 5 * MM, 'print', 7.5, check ? C.amber : C.red, { bold: true });
      lines.forEach((line, i) => emitLine(page, line, X0 + pad, top + 10 * MM + i * step));
    },
  };
}

function tableBlocks(block, measure) {
  const left = WIDTH * 0.6;
  const pad = 4 * MM;
  const heads = TABLE_HEADS[block.tag];
  const out = [{
    space: 4 * MM, height: 7 * MM, keep: true,
    draw(page, top) {
      rect(page, X0, top, WIDTH, 7 * MM, C.navy);
      text(page, heads[0], X0 + pad, top + 4.7 * MM, 'print', 8.5, C.white, { bold: true });
      text(page, heads[1], X0 + left + pad, top + 4.7 * MM, 'print', 8.5, C.white, { bold: true });
    },
  }];
  block.rows.forEach((row, r) => {
    const a = wrapPieces(mixed(row[0], { size: 10, color: C.text, kaiSize: 12, kaiColor: C.black }), left - 2 * pad, measure);
    const b = wrapPieces(mixed(row[1], { size: 10, color: C.red, bold: true, kaiSize: 12, kaiColor: C.red }), WIDTH - left - 2 * pad, measure);
    const count = Math.max(a.length, b.length, 1);
    const step = 5.4 * MM;
    const height = 2.4 * MM + 3.2 * MM + (count - 1) * step + 2.6 * MM;
    const lastRow = r === block.rows.length - 1;
    out.push({
      space: 0, height, keep: false,
      draw(page, top) {
        rect(page, X0, top, WIDTH, height, r % 2 ? C.white : C.paper);
        page.marks.push({ kind: 'hair', x1: X0, y1: PAGE_HEIGHT - top, x2: X0, y2: PAGE_HEIGHT - top - height });
        page.marks.push({ kind: 'hair', x1: X1, y1: PAGE_HEIGHT - top, x2: X1, y2: PAGE_HEIGHT - top - height });
        if (lastRow) hline(page, 'hair', X0, X1, top + height);
        a.forEach((line, i) => emitLine(page, line, X0 + pad, top + 5.6 * MM + i * step));
        b.forEach((line, i) => emitLine(page, line, X0 + left + pad, top + 5.6 * MM + i * step));
      },
    });
  });
  return out;
}

function tickMark(page, x, base) {
  // ✓ drawn with two lines (the fonts have no ✓)
  const y = PAGE_HEIGHT - base;
  page.marks.push({ kind: 'tick', x1: x, y1: y + 1.6 * MM, x2: x + 1.1 * MM, y2: y + 0.4 * MM });
  page.marks.push({ kind: 'tick', x1: x + 1.1 * MM, y1: y + 0.4 * MM, x2: x + 3.2 * MM, y2: y + 3.4 * MM });
}

function crossMark(page, x, base) {
  const y = PAGE_HEIGHT - base;
  page.marks.push({ kind: 'xmark', x1: x + 0.2 * MM, y1: y + 0.4 * MM, x2: x + 2.8 * MM, y2: y + 3.2 * MM });
  page.marks.push({ kind: 'xmark', x1: x + 0.2 * MM, y1: y + 3.2 * MM, x2: x + 2.8 * MM, y2: y + 0.4 * MM });
}

function mistakeBlock(block, words, measure) {
  const x = X0 + 7 * MM;
  const size = 15;
  const wrong = block.wrong
    ? wrapPieces(marked(block.wrong, [], size, { color: C.wrong }), X1 - x, measure)
    : [];
  const right = block.right ? sentenceParts(block.right.text, block.right.pinyin, block.right.meaning, words, x, measure, { size }) : null;
  const wrongHeight = wrong.length ? size * 1.05 + (wrong.length - 1) * size * 1.32 + 3 * MM : 0;
  const height = wrongHeight + (right ? right.height : 0);
  return {
    space: 4 * MM, height, keep: false,
    draw(page, top) {
      wrong.forEach((line, i) => {
        const base = top + size * 1.05 + i * size * 1.32;
        if (i === 0) crossMark(page, X0 + 0.5 * MM, base);
        const width = emitLine(page, line, x, base);
        hline(page, 'strike', x - 0.5 * MM, x + width + 0.5 * MM, base - 0.33 * size);
      });
      if (right) {
        const at = top + wrongHeight;
        tickMark(page, X0 + 0.5 * MM, at + size * 1.02);
        right.draw(page, at);
      }
    },
  };
}

function quizPieces(block, measure, { answer = false } = {}) {
  const size = 15;
  const pieces = [];
  if (answer) {
    pieces.push(...marked(block.before, [], size, { color: C.grey }));
    pieces.push(...marked(block.answer, [block.answer], size).map(p => ({ ...p, color: C.black })));
    pieces.push(...marked(block.after, [], size, { color: C.grey }));
  } else {
    pieces.push(...marked(block.before, [], size, { color: C.text }));
    pieces.push({ gap: true, width: Math.max(16 * MM, measure(block.answer || '在在', 'kai', size) + 6 * MM), font: 'print', size, text: '' });
    pieces.push(...marked(block.after, [], size, { color: C.text }));
  }
  return pieces;
}

function quizBlock(block, measure, { answer = false } = {}) {
  const x = X0 + 8 * MM;
  const size = 15;
  const meaning = answer
    ? [block.answer ? `Answer: ${block.answer}` : '', block.meaning].filter(Boolean).join('   ·   ')
    : block.meaning;
  const parts = sentenceParts('', '', meaning, [], x, measure, { size, pieces: quizPieces(block, measure, { answer }) });
  return {
    space: 4 * MM, height: parts.height, keep: false, quiz: true,
    draw(page, top) {
      text(page, `${block.number}.`, X0 + 1 * MM, top + size * 1.02, 'print', 11, C.navy, { bold: true });
      parts.draw(page, top);
    },
  };
}

function answersHeading() {
  return {
    space: 0, height: 12 * MM, keep: true, newPage: true,
    draw(page, top) {
      text(page, 'Answers', X0, top + 7 * MM, 'print', 17, C.navy, { bold: true });
      text(page, "答案 dá'àn · Quiz answers", X0 + 30 * MM, top + 7 * MM, 'print', 10.5, C.soft);
      hline(page, 'hair', X0, X1, top + 10.5 * MM);
    },
  };
}

// Every block of the sheet, in order.
function blocksOf(doc, measure) {
  const out = [headerBlock(doc, measure)];
  const add = (block, words) => {
    if (block.type === 'tip') out.push(tipBlock(block, measure));
    else if (block.type === 'pattern') out.push(patternBlock(block, measure));
    else if (block.type === 'example') out.push(exampleBlock(block, words, measure));
    else if (block.type === 'table') out.push(...tableBlocks(block, measure));
    else if (block.type === 'mistake') out.push(mistakeBlock(block, words, measure));
    else if (block.type === 'quiz') out.push(quizBlock(block, measure));
  };
  for (const block of doc.head) add(block, doc.words);
  doc.sections.forEach((section, i) => {
    out.push(sectionBlock(section, i + 1, measure));
    // A look-alike's Chinese words (the left column of compare: rows) are black too.
    const words = [...doc.words];
    for (const block of section.blocks) {
      if (block.type === 'table' && block.tag === 'compare') {
        for (const [left] of block.rows) {
          const word = String(left).trim().match(/^[\u3007\u3400-\u4DBF\u4E00-\u9FFF]+/);
          if (word) words.push(word[0]);
        }
      }
    }
    for (const block of section.blocks) add(block, words);
  });
  if (doc.quiz.length) {
    out.push(answersHeading());
    for (const quiz of doc.quiz) out.push(quizBlock(quiz, measure, { answer: true }));
  }
  // The questions of a quiz stay together on one page (when they fit).
  out.forEach((block, i) => {
    if (block.quiz && out[i + 1] && out[i + 1].quiz) block.keep = true;
  });
  return out;
}

function newPage() {
  return { chars: [], grid: [], texts: [], shapes: [], marks: [] };
}

// The layout of the whole sheet: { style, pages }.
//   options.measure(text, font, size): the width of a text in points ('kai' or 'print').
export function layoutGrammar(doc, options = {}) {
  const measure = options.measure || estimate;
  const blocks = blocksOf(doc, measure);
  const pages = [newPage()];
  let page = pages[0];
  let cursor = TOP;
  const atTop = () => cursor === TOP;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.newPage && !(atTop() && pages.length === 1 && i === 0)) {
      page = newPage();
      pages.push(page);
      cursor = TOP;
    }
    // A heading stays with what follows it.
    let chain = block.height;
    for (let j = i; blocks[j].keep && j + 1 < blocks.length && !blocks[j + 1].newPage; j++) {
      chain += blocks[j + 1].space + blocks[j + 1].height;
    }
    let space = atTop() ? 0 : block.space;
    if (!atTop() && cursor + space + Math.min(chain, BOTTOM - TOP) > BOTTOM) {
      page = newPage();
      pages.push(page);
      cursor = TOP;
      space = 0;
    }
    block.draw(page, cursor + space);
    cursor += space + block.height;
  }
  return { style: STYLE, pages };
}

// measure(text, font, size) from fontkit fonts: the sum of the glyphs' advance widths, the
// same sum pdf-lib uses to place text, so the pieces of a line join exactly.
export function fontMeasure(fonts) {
  return (value, font, size) => {
    const f = fonts[font];
    if (!f || !value) return 0;
    const glyphs = f.layout(String(value)).glyphs;
    let units = 0;
    for (const glyph of glyphs) units += glyph.advanceWidth;
    return units * size / f.unitsPerEm;
  };
}
