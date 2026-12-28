// Settings, the current list, and saving files.
// All my web apps share one web address (johnbui765.github.io), so they share localStorage.
// Every key this app uses starts with "chinese-handwriting-practice-1." and the app never touches other keys.

const PREFIX = 'chinese-handwriting-practice-1.';

// sheetType: "grid" (small or large boxes), "practice" (model list, side B, mixed rounds),
//   "sentences" (each sentence with its phrase above it, then copies) or "grammar" (a grammar
//   file as a designed sheet, js/grammar-sheet.js) or "blank" (pages of empty boxes, no words,
//   js/blank-sheet.js: blankBox 10, 12 or 15 mm, blankPages 1-20, blankGuide "tian" 田字格, "mi"
//   米字格 or "plain"; its pinyin strip comes from pageLayout)
// sentenceBox: the sentence sheet's box size in mm (15, 12 or 10); sentenceCopies: 1-6
// "Copy AI prompt: example sentences" asks for: exampleCount sentences per phrase (1-3) at
// level exampleLevel (HSK 1-6). exampleLengthMode "each": each sentence of a word has its own
// length, exampleLengths (short, medium or long, in order); "same": every sentence fits
// exampleLines lines (1 or 2) of sentenceBox boxes
// printExamples: the ticks of "Print example sentence 1, 2, 3" on tab 2 (Apply sets every word)
// pageLayout: the grid and sentence sheets' page, "classic" (15 mm side margins, square boxes),
//   "full" (7 mm margins) or "full-pinyin" (7 mm margins and a 5 mm pinyin strip on top of every
//   box, the default); see layout.js PAGE_LAYOUTS. The blank sheet uses it too.
// kaiFont: the handwriting font, "kaiti" (Windows' KaiTi from this computer) or "ukai" (the
//   app's backup font); see kai-font.js
// Tab 3 (passage): passageBox 10, 12 or 8.5 (mm); passageColour "colour" or "bw";
//   passageParts { practice, key }; the write prompt's passageLevel (HSK 1-6), passageLength
//   (100, 150, 200 or 300 boxes) and passageTopic (text)
export const DEFAULT_SETTINGS = {
  defaultRows: 3, boxSize: 'small', sheetType: 'grid', practiceBox: 14, rounds: 3, exampleLevel: 1,
  sentenceBox: 15, sentenceCopies: 2, exampleLines: 1, exampleCount: 1, kaiFont: 'kaiti', pageLayout: 'full-pinyin',
  exampleLengthMode: 'each', exampleLengths: ['short', 'medium', 'long'], printExamples: [true, true, true],
  passageBox: 10, passageColour: 'colour', passageParts: { practice: true, key: true }, passageLevel: 1,
  passageLength: 150, passageTopic: '',
  blankBox: 10, blankPages: 1, blankGuide: 'tian',
};

// localStorage can be missing or full (private browsing), so every read and write is
// wrapped: the app keeps working, it just doesn't remember.
function read(key, fallback) {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Not saved; nothing else to do.
  }
}

export function loadSettings() {
  return { ...DEFAULT_SETTINGS, ...read('settings', {}) };
}

export function saveSettings(settings) {
  write('settings', settings);
}

// The current list: { name, entries, notices }
export function loadCurrent() {
  return read('current', null);
}

export function saveCurrent(list) {
  write('current', list);
}

// Tab 3's passage: { name, text }, where text is the reply format (toPassageText in passage.js).
export function loadPassage() {
  return read('passage', null);
}

export function savePassage(passage) {
  write('passage', passage);
}

// The Grammar sheet's file (tab 2): { name, text }, the text as pasted or opened.
export function loadGrammar() {
  return read('grammar', null);
}

export function saveGrammar(grammar) {
  write('grammar', grammar);
}

// Copies text to the clipboard. Call it directly inside the tap, with the text already loaded
// (iPhone needs both). If copying is not allowed, the text is shown in `fallbackBox` (an
// element with a <textarea> in it) for copying by hand; beforeFallback runs first (for
// example to show the tab the box is on).
export function copyText(text, fallbackBox, onCopied, beforeFallback = () => {}) {
  const fallback = () => {
    beforeFallback();
    fallbackBox.querySelector('textarea').value = text;
    fallbackBox.hidden = false;
    fallbackBox.scrollIntoView({ block: 'nearest' });
  };
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(onCopied, fallback);
  } else {
    fallback();
  }
}

// True on a phone or tablet that can share this file (iPhone: Save to Files, Print, AirDrop).
export function canShareFile(file) {
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  return Boolean(touch && navigator.canShare && navigator.canShare({ files: [file] }));
}

// Save a file. Must be called directly from a tap: iPhone only allows the Share sheet then.
export function saveFile(blob, fileName) {
  const file = new File([blob], fileName, { type: blob.type });
  if (canShareFile(file)) {
    return navigator.share({ files: [file], title: fileName }).catch(error => {
      // The owner closed the Share sheet: not an error.
      if (error && error.name === 'AbortError') return;
      throw error;
    });
  }
  // Windows (and anything else): an ordinary download into the Downloads folder.
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return Promise.resolve();
}
