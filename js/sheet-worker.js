// The worker that builds the PDF, so the page never freezes. The page talks to it through
// js/pdf-maker.js (shared by tabs 2 and 3).
// The page sends:   { items, sheetType, boxSize, practice, sentences, passage, passageOptions,
//                     title, kaiFont, kaiBytes }
//   kaiFont "ukai" = the app's backup font; "kaiti" = Windows' KaiTi, whose bytes come in
//   kaiBytes the first time (the page reads them from the computer; a worker can't)
//   sheetType "grid" uses layout.js; "practice" uses practice.js with practice = { box, rounds, seed, name };
//   "sentences" uses sentence-sheet.js with sentences = { box, copies };
//   "passage" (tab 3) uses passage.js with passage (a PassageResult) and
//   passageOptions = { box, colour, parts };
//   "grammar" (tab 2, Grammar sheet) uses grammar-sheet.js with grammar (from readGrammar);
//   "blank" (tab 2, Blank sheet) uses blank-sheet.js with blank = { box, pageLayout, pages, guide }
// The worker sends: { type: 'progress', text }, then { type: 'done', pdf, pages }
//                   or { type: 'error', message }
// This is the browser version of the worker / queue / poll pattern in reference/img2word.py.

import { layoutSheet } from './layout.js';
import { layoutPractice } from './practice.js';
import { layoutSentences } from './sentence-sheet.js';
import { layoutPassage } from './passage.js';
import { layoutGrammar, fontMeasure } from './grammar-sheet.js';
import { layoutBlank } from './blank-sheet.js';
import { drawSheet } from './draw.js';

import * as fontkitModule from '../vendor/fontkit.esm.min.js';

const fontkit = fontkitModule.default ?? fontkitModule;

// Loaded once, then reused for every PDF.
let ukaiBytes = null;
let printBytes = null;
let kaitiBytes = null;   // Windows' KaiTi, sent by the page
let kaitiFont = null;    // the same, read by fontkit, to check it has every character
let measured = { kai: null, print: null, kaiBytes: null };   // fontkit fonts that measure texts (Grammar sheet)

// The Grammar sheet places texts side by side, so it needs their widths in the real fonts.
function measureWith(fonts) {
  if (measured.kaiBytes !== fonts.kai) measured = { ...measured, kai: fontkit.create(new Uint8Array(fonts.kai)), kaiBytes: fonts.kai };
  if (!measured.print) measured.print = fontkit.create(new Uint8Array(fonts.print));
  return fontMeasure(measured);
}

async function loadFont(path) {
  const response = await fetch(new URL(path, import.meta.url));
  if (!response.ok) throw new Error(`Could not load the font ${path} (${response.status}).`);
  return await response.arrayBuffer();
}

async function loadFonts(kaiFont) {
  if (!printBytes) printBytes = await loadFont('../fonts/noto-sans-sc.ttf');
  if (kaiFont === 'kaiti') {
    if (!kaitiBytes) throw new Error('KaiTi was not sent. Reload the app and try again.');
    return { kai: kaitiBytes, print: printBytes };
  }
  if (!ukaiBytes) ukaiBytes = await loadFont('../fonts/ukai-cn.ttf');
  return { kai: ukaiBytes, print: printBytes };
}

// Every character the layout writes in the handwriting font.
function kaiText(layout) {
  const parts = [];
  for (const p of layout.pages) {
    for (const c of p.chars) if (c.font === 'kai') parts.push(c.ch);
    for (const t of p.texts) {
      if (t.runs) for (const run of t.runs) { if (run.font === 'kai') parts.push(run.text); }
      else if (t.font === 'kai') parts.push(t.text);
    }
  }
  return parts.join('');
}

// KaiTi from another Windows version might lack a character that the app's fonts have; then
// the PDF would show an empty box. Stop with a clear message instead.
function checkKaiTi(layout) {
  if (!kaitiFont) kaitiFont = fontkit.create(new Uint8Array(kaitiBytes));
  const missing = [...new Set(kaiText(layout))]
    .filter(ch => ch.trim() && !kaitiFont.hasGlyphForCodePoint(ch.codePointAt(0)));
  if (missing.length) {
    throw new Error(`KaiTi on this computer has no ${missing.join(' ')}. Choose the backup font and make the PDF again.`);
  }
}

self.onmessage = async event => {
  const { items, sheetType, boxSize, pageLayout, practice, sentences, passage, passageOptions, grammar, blank, title, kaiBytes } = event.data;
  const kaiFont = event.data.kaiFont === 'kaiti' ? 'kaiti' : 'ukai';
  if (kaiBytes) {
    kaitiBytes = kaiBytes;
    kaitiFont = null;
  }
  try {
    self.postMessage({ type: 'progress', text: 'Loading the fonts…' });
    const fonts = await loadFonts(kaiFont);
    let layout;
    if (sheetType === 'practice') layout = layoutPractice(items, practice);
    else if (sheetType === 'sentences') layout = layoutSentences(items, sentences);
    else if (sheetType === 'passage') layout = layoutPassage(passage, passageOptions);
    else if (sheetType === 'grammar') layout = layoutGrammar(grammar, { measure: measureWith(fonts) });
    else if (sheetType === 'blank') layout = layoutBlank(blank);
    else layout = layoutSheet(items, boxSize, pageLayout);
    if (kaiFont === 'kaiti') checkKaiTi(layout);
    self.postMessage({ type: 'progress', text: `Drawing ${layout.pages.length} page(s)…` });
    const pdf = await drawSheet(layout, fonts, title);
    // The second argument hands the bytes over instead of copying them.
    self.postMessage({ type: 'done', pdf, pages: layout.pages.length, kaiFont }, [pdf.buffer]);
  } catch (error) {
    self.postMessage({ type: 'error', message: error && error.message ? error.message : String(error) });
  }
};
