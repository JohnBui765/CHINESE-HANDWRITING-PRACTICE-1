// The screen: tabs, the check list, buttons. Only this file touches the page.
// Reading text is in extract.js / readers.js; the PDF is built by sheet-worker.js.

import {
  readText, compareReplies, countSyllables, toLessonText, safeFileName, boxText, chineseChars, splitArrow, PUNCTUATION,
  EXAMPLE_MAX_BOXES, SHORT_EXAMPLE_BOXES, MOST_EXAMPLES, isSentence, examplesOf, printedExamplesOf, partOfSpeechFlags,
} from './extract.js';
import {
  PARTS_OF_SPEECH, MOST_PARTS_OF_SPEECH, NO_PART_OF_SPEECH, partOfSpeechLabel, partsOfSpeechOf,
} from './parts-of-speech.js';
import { readFile } from './readers.js';
import { layoutSheet, emptyRows, modelLines, tooLongForPage, exampleUnderline, exampleRows, exampleLimit, gridGeometry, PAGE_LAYOUTS, DEFAULT_PAGE_LAYOUT } from './layout.js';
import { layoutPractice, practiceTooLong } from './practice.js';
import {
  sentenceItems, layoutSentences, sentenceTooLong, clampCopies, ONE_LINE_BOXES, sentenceColumns, askedLength, mostBoxes,
  fitProblem, dropUnfitExamples, lengthProblem, lengthAt, lengthBoxes, cleanLengths, lengthValues, lineValues,
  dropOffLengthExamples, EXAMPLE_LENGTHS,
} from './sentence-sheet.js';
import { loadSettings, saveSettings, loadCurrent, saveCurrent, saveFile, copyText as copyToClipboard } from './store.js';
import { makePdf as makePdfInWorker } from './pdf-maker.js';
import { initPassageTab } from './passage-tab.js';
import { initGrammarPanel } from './grammar-panel.js';
import { blankGeometry, blankTitle, blankFileName, blankBoxOf, blankGuideOf, clampPages, GUIDE_NAMES } from './blank-sheet.js';
import { passagePrompt } from './passage.js';
import { ASK_BOXES, defaultTicks, askAvailable, tickBox, askTarget, pagesPrompt, isPromptPieceError } from './ask.js';
import { KAI_FONT_NAMES, canReadComputerFonts, computerFontPermission, readKaiTi } from './kai-font.js';
import {
  splitEntries, canSplit, unsplit, deleteEntry, moveEntry, repeatFlags, printByPlace, printedEntries, partIndexes, groupEnd,
  allInList, fillIn, isPinyinPromptExample, isExamplePromptExample, isFillPromptExample, dropLongExamples,
  pinyinFits, sentencePinyinFits, upgradeEntries, listAskPrompt, pinyinPromptCount, sentencesNeeded,
  attachChanges, resolveChange, pendingChanges,
} from './listedit.js';

// ---------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------

const settings = loadSettings();
if (!PAGE_LAYOUTS.includes(settings.pageLayout)) settings.pageLayout = DEFAULT_PAGE_LAYOUT;
settings.blankBox = blankBoxOf(settings.blankBox);
settings.blankGuide = blankGuideOf(settings.blankGuide);
settings.blankPages = clampPages(settings.blankPages);
// The current list. Each entry is an Entry from extract.js plus rows (a number or "Page").
let list = loadCurrent() || { name: '', entries: [], notices: [] };
// A list kept by an older version: its example sentences move to the `examples` lists.
list.entries = upgradeEntries(list.entries);
let editing = -1;        // index of the word being edited, or -1
let pdfBlob = null;      // the last PDF built
let pdfKind = 'grid';    // its sheet type, for the file name
let pdfName = '';        // the blank sheet's file name (it has no list name)

// Loaded at start-up (and cached by the service worker for offline use).
let common = new Set();      // the 3,500 common characters
let fontChars = new Set();   // characters that both fonts have

// 〇 (the zero in 二〇二六年) is not in the list of 3,500, but it is the normal zero in years.
function isCommon(ch) {
  return ch === '〇' || common.has(ch);
}

// The handwriting font (kai-font.js). settings.kaiFont is the owner's choice; KaiTi is only
// used once its bytes are read from this computer, otherwise the backup font is.
let kaitiBytes = null;          // Windows' KaiTi, read from this computer
let kaiPermission = 'prompt';   // may the app read fonts from this computer?
let kaiNote = '';               // why KaiTi is not in use, shown under the choice
// The prompt files (prompts/), loaded at start-up. Ask an AI joins them (ask.js).
const promptFiles = { loaded: false };
// Ask an AI: what the owner sends with the prompt, and the boxes ticked. Both go back to the
// defaults each time the app opens (part of speech and example sentences first).
let askSource = 'pages';
let askTicks = defaultTicks('pages');
let passageTab = null;       // tab 3 (passage-tab.js), once it is started
let grammarPanel = null;     // the Grammar sheet on tab 2 (grammar-panel.js), once it is started

// An English translation longer than this makes the example line print smaller: a warning.
// A sentence of more than 15 boxes has its English on a line of its own on the sentence sheet,
// where about 100 characters fit.
const LONG_TRANSLATION = 60;
const LONG_TRANSLATION_OWN_LINE = 100;

const $ = id => document.getElementById(id);

// Make an element: el('li', { class: 'warn' }, 'text', child, ...)
function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') node.className = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child);
  }
  return node;
}

function save() {
  saveCurrent(list);
}

function showMessage(text, kind = '') {
  const box = $('message');
  box.textContent = text;
  box.className = 'message ' + kind;
}

// The same, for the buttons under the list.
function listMessage(text, kind = '') {
  const box = $('list-message');
  box.textContent = text;
  box.className = 'message ' + kind;
}

// ---------------------------------------------------------------------------------------
// Warnings (orange) and errors (red) for one word
// ---------------------------------------------------------------------------------------


// The warnings and errors of the entry at `index` (a printed one: repeats are not checked).
function checkEntry(entry, index) {
  const warnings = [];
  const errors = [];
  const chars = chineseChars(entry.word);
  const count = [...chars].length;
  if (entry.unsure) warnings.push('The AI was not sure (?)');
  if (entry.compare === 'differs') warnings.push(`The second AI read “${entry.other}”`);
  if (entry.compare === 'onlyA') warnings.push('Only the first AI found this word');
  if (entry.compare === 'onlyB') warnings.push('Only the second AI found this word');
  if (entry.otherPartOfSpeech) {
    const theirs = partOfSpeechLabel(entry.otherPartOfSpeech);
    warnings.push(theirs ? `The second AI says the part of speech is ${theirs}` : 'The second AI says it has no part of speech');
  }
  // A character made by Split: its pinyin came from the word it was in.
  if (entry.splitFrom && entry.pinyin) {
    warnings.push(`Pinyin taken from ${entry.splitFrom}: check it on its own (tones can change inside a word)`);
  } else if (entry.splitFrom) {
    warnings.push(`The pinyin of ${entry.splitFrom} could not be split: add it with Edit or Ask an AI (My list, Fill in missing)`);
  }
  const fits = isSentence(entry.word) ? sentencePinyinFits : pinyinFits;
  if (entry.pinyin && !fits(entry.pinyin, chars)) {
    warnings.push(`The pinyin has ${countSyllables(entry.pinyin)} syllable(s) for ${count} character(s)`);
  }
  // The parts under a word must spell it.
  const parts = partIndexes(list.entries, index).map(i => chineseChars(list.entries[i].word)).join('');
  if (parts && parts !== chars) warnings.push(`The parts under it spell ${parts}, not ${chars}`);
  const unusual = [...new Set([...chars].filter(ch => !isCommon(ch)))];
  if (unusual.length && common.size) warnings.push(`Unusual character: ${unusual.join(' ')}`);
  const missing = [...new Set([...entry.word].filter(ch => !PUNCTUATION.includes(ch) && !fontChars.has(ch)))];
  if (missing.length && fontChars.size) {
    errors.push(`Not in the app's fonts: ${missing.join(' ')} (a traditional or rare character?)`);
  }
  const sentences = examplesOf(entry);
  // The first sentence with its Print tick on is the one under the word on large boxes.
  const firstPrinted = sentences.findIndex(sentence => sentence.print !== false);
  sentences.forEach((sentence, k) => checkExample(entry, sentence, k, sentences.length, warnings, errors, k === firstPrinted));
  if (settings.sheetType === 'practice') {
    // Missing pinyin or meaning never blocks printing; the spot is just left empty.
    if (!entry.pinyin) warnings.push('No pinyin: left empty on the practice sheet');
    if (!entry.meaning) warnings.push('No meaning: left empty on the practice sheet');
    if (practiceTooLong(entry.word, settings.practiceBox)) errors.push('Too long for one page: split it with Edit');
  } else if (settings.sheetType === 'sentences') {
    // The sentence sheet prints the list's sentences (words only as the phrase above one).
    if (isSentence(entry.word)) checkSentence(entry.word, warnings, errors);
  } else if (tooLongForPage(entry.word, settings.boxSize, exampleRows(exampleItem(entry), settings.boxSize, settings.pageLayout), settings.pageLayout)) {
    errors.push('Too long for one page: split it with Edit');
  }
  return { warnings, errors };
}

// What the grid sheet (layout.js) knows of an entry's example sentences: the first one with its
// Print tick on, which is printed under its word on the large-box sheet when it is short.
function exampleItem(entry) {
  const first = printedExamplesOf(entry)[0];
  return { example: first ? first.text : '', examplePinyin: first ? first.pinyin : '', exampleMeaning: first ? first.meaning : '' };
}

// "1 line" / "2 lines"
function linesText(lines) {
  return `${lines} line${lines === 1 ? '' : 's'}`;
}

// A sentence of the list on the sentence sheet: it must fit on one page (with one copy at
// least), and its pinyin and English print small when it has more than 30 boxes.
function checkSentence(text, warnings, errors) {
  const boxes = [...text].length;
  if (sentenceTooLong(text, settings.sentenceBox, settings.pageLayout)) {
    errors.push('Too long for one page: split it with Edit');
  } else if (boxes > EXAMPLE_MAX_BOXES) {
    warnings.push(`Long sentence (${boxes} boxes): its pinyin and English print small on the sentence sheet`);
  }
}

// The checks of one example sentence (number k + 1 of `total`). Every sentence with its Print
// tick on is printed on the sentence sheet; the first of them (`first`) is also printed under its
// word on the large-box sheet when it fits there (12 boxes or fewer on the classic page, every
// sentence on a full page: see exampleLimit). Only where it is printed can a
// problem with it block printing; elsewhere the same problem is a warning. With several
// sentences, each message says which one.
function checkExample(entry, sentence, k, total, warnings, errors, first) {
  const text = sentence.text;
  const chars = chineseChars(text);
  const boxes = [...text].length;
  const label = total > 1 ? `Sentence ${k + 1}: ` : '';
  const ticked = sentence.print !== false;
  const onSentenceSheet = settings.sheetType === 'sentences' && ticked;
  const printed = onSentenceSheet ||
    (settings.sheetType === 'grid' && settings.boxSize === 'large' && first && boxes <= exampleLimit('large', settings.pageLayout));
  const warn = message => warnings.push(label + message);
  const fail = message => (printed ? errors : warnings).push(label + message);
  if (sentence.unsure) warn('The AI was not sure of the example sentence (?)');
  // The underline under the word in the sentence shows the same thing on the sheet.
  if (!exampleUnderline({ word: entry.word, example: text })) warn(`The example sentence does not contain ${chineseChars(entry.word)}`);
  const lacking = [sentence.pinyin ? '' : 'pinyin', sentence.meaning ? '' : 'English'].filter(Boolean);
  if (lacking.length) warn(`The example sentence has no ${lacking.join(' and no ')}`);
  if (sentence.pinyin && !sentencePinyinFits(sentence.pinyin, chars)) {
    warn(`The example's pinyin has ${countSyllables(sentence.pinyin)} syllable(s) for ${[...chars].length} character(s)`);
  }
  const unusual = [...new Set([...chars].filter(ch => !isCommon(ch)))];
  if (unusual.length && common.size) warn(`Unusual character in the example: ${unusual.join(' ')}`);
  const english = [...(sentence.meaning || '')].length;
  if (english > (boxes > ONE_LINE_BOXES ? LONG_TRANSLATION_OWN_LINE : LONG_TRANSLATION)) {
    warn(`Long English (${english} characters): the example line prints smaller. Shorten it with Edit`);
  }
  if (boxes > EXAMPLE_MAX_BOXES) {
    fail(`The example sentence has ${boxes} boxes, more than ${EXAMPLE_MAX_BOXES}: empty it with Edit and ask the AI for a new one`);
  } else if (onSentenceSheet && eachOwnLength()) {
    // Each sentence of a word has its own length (short, medium, long, by its place).
    const name = lengthAt(settings.exampleLengths, k);
    const problem = lengthProblem(text, name);
    if (problem) warn(`Not ${name} (${problem}): empty it with Edit and ask the AI for a new one, or change its length in Ask an AI`);
  } else if (onSentenceSheet) {
    // A sentence that does not fit the chosen lines of boxes wastes a row in every copy.
    const problem = fitProblem(text, settings.sentenceBox, settings.exampleLines);
    if (problem) {
      warn(`Does not fit ${settings.sentenceBox} mm boxes on ${linesText(settings.exampleLines)} (${problem}): ` +
        'empty it with Edit and ask the AI for a new one');
    }
  }
  const missing = [...new Set([...text].filter(ch => !PUNCTUATION.includes(ch) && !fontChars.has(ch)))];
  if (missing.length && fontChars.size) fail(`Not in the app's fonts: ${missing.join(' ')} (in the example sentence)`);
}

function errorCount() {
  const repeats = repeatFlags(list.entries);
  return list.entries.filter((entry, i) => !repeats[i] && checkEntry(entry, i).errors.length).length;
}

// ---------------------------------------------------------------------------------------
// Drawing the check list
// ---------------------------------------------------------------------------------------

function rowsControl(entry, index) {
  const lines = modelLines(entry.word, settings.boxSize, settings.pageLayout);
  const extra = exampleRows(exampleItem(entry), settings.boxSize, settings.pageLayout);   // the example sentence's row (large boxes)
  const box = el('div', { class: 'rows', role: 'group', 'aria-label': 'Empty rows' }, el('span', {}, 'Rows:'));
  for (const choice of [1, 3, 6, 'Page']) {
    box.append(el('button', {
      type: 'button', 'data-action': 'rows', 'data-index': index, 'data-rows': choice,
      'aria-pressed': String(entry.rows === choice),
    }, String(choice)));
  }
  box.append(el('input', {
    type: 'number', min: 0, max: emptyRows('Page', settings.boxSize, lines, extra, settings.pageLayout), inputmode: 'numeric',
    'aria-label': 'Number of empty rows', 'data-action': 'rows-number', 'data-index': index,
    value: emptyRows(entry.rows, settings.boxSize, lines, extra, settings.pageLayout),
  }));
  return box;
}

// "nǐ → ní": the pinyin, and the pinyin as said when it differs.
function pinyinText(entry) {
  return entry.said ? `${entry.pinyin} → ${entry.said}` : entry.pinyin;
}

// One example sentence on the check screen (number k + 1 of `total`), with its word underlined
// as on the sheet, and its Print tick: only ticked sentences go on the sheets.
function exampleView(entry, sentence, k, total, index) {
  const text = sentence.text;
  const where = exampleUnderline({ word: entry.word, example: text });
  const shown = where
    ? [text.slice(0, where.start), el('u', {}, text.slice(where.start, where.end)), text.slice(where.end)]
    : [text];
  // Only the first ticked sentence is printed under its word on the large-box sheet, and only
  // when it has 12 boxes or fewer.
  const boxes = [...text].length;
  const ticked = sentence.print !== false;
  const first = examplesOf(entry).findIndex(s => s.print !== false) === k;
  return el('div', { class: ticked ? 'example' : 'example not-printed' },
    el('label', { class: 'print-tick' },
      el('input', { type: 'checkbox', 'data-action': 'print-example', 'data-index': index, 'data-k': k, checked: ticked ? true : null }),
      total > 1 ? `Print ${k + 1}` : 'Print'),
    el('span', { class: 'example-zh', lang: 'zh' }, ...shown),
    sentence.pinyin ? ` ${sentence.pinyin}` : null,
    sentence.meaning ? ` - ${sentence.meaning}` : null,
    first && boxes > exampleLimit('large', settings.pageLayout)
      ? el('span', { class: 'example-long' }, ` · ${boxes} boxes: printed on the sentence sheet only`) : null);
}

// The AI's changes on an entry (the Check box of Ask an AI). From a new list read from pages,
// the AI's value is already in place and the note says what the page had; from a list that was
// filled in, the owner chooses "Use the AI's" or "Keep mine".
function changeNotes(entry, index) {
  return (entry.changes || []).map(change => {
    const what = change.field === 'meaning' ? 'meaning' : 'part of speech';
    const why = change.reason ? ` (${change.reason})` : '';
    const more = { 'data-field': change.field };
    if (change.pending) {
      return el('div', { class: 'change' },
        `The AI suggests another ${what}: ${change.from || '(none)'} → ${change.to}${why}.`,
        el('div', { class: 'actions' },
          button('change-use', index, 'Use the AI\u2019s', more),
          button('change-keep', index, 'Keep mine', more)));
    }
    return el('div', { class: 'change' },
      `The AI changed what the page printed: ${what} ${change.from || '(none)'} → ${change.to}${why}. ` +
      'Edit it if you disagree.',
      el('div', { class: 'actions' }, button('change-keep', index, 'OK', more)));
  });
}

function editForm(entry, index) {
  const sentences = examplesOf(entry);
  // Up to three example sentences, each with its pinyin and English (an empty box = none).
  const exampleFields = [];
  for (let k = 0; k < MOST_EXAMPLES; k++) {
    const sentence = sentences[k] || { text: '', pinyin: '', meaning: '' };
    exampleFields.push(
      el('label', {}, `Example sentence ${k + 1} (at most ${EXAMPLE_MAX_BOXES} boxes; empty = none)`,
        el('input', { type: 'text', name: `example${k}`, lang: 'zh', value: sentence.text })),
      el('label', {}, `Its pinyin`, el('input', { type: 'text', name: `examplePinyin${k}`, value: sentence.pinyin })),
      el('label', {}, `Its English`, el('input', { type: 'text', name: `exampleMeaning${k}`, value: sentence.meaning })));
  }
  // A word or a chunk of a sentence has a part of speech (two when its meaning covers two
  // uses); sentences and the characters under a word have none.
  const posFields = [];
  if (partOfSpeechFlags(list.entries)[index]) {
    const current = entry.partOfSpeech === NO_PART_OF_SPEECH ? [NO_PART_OF_SPEECH]
      : partsOfSpeechOf(entry.partOfSpeech).map(pos => pos.abbr);
    for (let k = 0; k < MOST_PARTS_OF_SPEECH; k++) {
      const first = k === 0
        ? [['', '(not known yet)'], [NO_PART_OF_SPEECH, 'none: a set phrase or a greeting']]
        : [['', '(no second one)']];
      const choices = [...first, ...PARTS_OF_SPEECH.map(pos => [pos.abbr, `${pos.zh} ${pos.pinyin} · ${pos.en} (${pos.abbr})`])];
      const select = el('select', { name: `partOfSpeech${k}`, lang: 'zh' },
        ...choices.map(([value, text]) => el('option', { value, selected: (current[k] || '') === value ? true : null }, text)));
      posFields.push(el('label', {}, k === 0 ? 'Part of speech' : 'Second part of speech (when the meaning has two uses)', select));
    }
  }
  const form = el('form', { class: 'edit-form', 'data-index': index },
    el('label', {}, 'Word', el('input', { type: 'text', name: 'word', lang: 'zh', value: entry.word })),
    el('label', {}, 'Pinyin (a tone change: nǐ → ní)', el('input', { type: 'text', name: 'pinyin', value: pinyinText(entry) })),
    ...posFields,
    el('label', {}, 'Meaning', el('input', { type: 'text', name: 'meaning', value: entry.meaning })),
    ...exampleFields,
    el('p', { class: 'message problem form-message', role: 'alert' }),
    el('div', { class: 'buttons' },
      el('button', { type: 'submit', class: 'primary' }, 'Save'),
      el('button', { type: 'button', 'data-action': 'cancel-edit' }, 'Cancel')),
  );
  return form;
}

function button(action, index, text, more = {}) {
  return el('button', { type: 'button', 'data-action': action, 'data-index': index, ...more }, text);
}

// One row of the check list. Parts (depth 1 and 2) are indented under their word; a repeat
// is grey, is not printed and has only the "Print again" button.
function wordRow(entry, index, repeat) {
  const entries = list.entries;
  const depth = entry.depth || 0;
  const info = [];
  if (entry.pinyin) info.push(el('b', {}, pinyinText(entry)));
  const posLabel = partOfSpeechLabel(entry.partOfSpeech);   // nothing for none ("-") or not known
  if (posLabel) info.push(' ', el('span', { class: 'pos', lang: 'zh' }, posLabel));
  if (entry.meaning) info.push(' ', entry.meaning);
  if (depth === 0 && entry.page !== null && entry.page !== undefined) info.push(` · page ${entry.page}`);

  const classes = ['word'];
  if (depth) classes.push('part', `depth-${depth}`);
  if (repeat) classes.push('repeat');
  const item = el('li', { class: classes.join(' ') },
    el('div', { class: 'preview', lang: 'zh' },
      el('span', { class: 'kai' }, entry.word),
      el('span', { class: 'print' }, entry.word)),
    el('div', { class: 'info' }, ...(info.length ? info : ['no pinyin']),
      ...examplesOf(entry).map((sentence, k, all) => exampleView(entry, sentence, k, all.length, index))),
    ...changeNotes(entry, index),
  );
  if (repeat) {
    item.append(
      el('p', { class: 'hint' }, 'Printed above: not printed again.'),
      el('div', { class: 'actions' }, button('again', index, 'Print again')));
    return item;
  }

  const { warnings, errors } = checkEntry(entry, index);
  item.append(
    (warnings.length || errors.length) ? el('ul', { class: 'flags' },
      ...errors.map(text => el('li', { class: 'error' }, text)),
      ...warnings.map(text => el('li', { class: 'warn' }, text))) : el('div'),
    // Rows per word only matter on the grid sheet.
    settings.sheetType === 'grid' ? rowsControl(entry, index) : null,
  );
  if (editing === index) {
    item.append(editForm(entry, index));
    return item;
  }
  const hasParts = partIndexes(entries, index).length > 0;
  const actions = [button('edit', index, 'Edit')];
  if (depth === 0) {
    // Words move with their parts; Merge joins two words that have no parts.
    const next = groupEnd(entries, index);
    const canMerge = !hasParts && next < entries.length && groupEnd(entries, next) === next + 1;
    actions.push(
      button('up', index, '↑', { disabled: index === 0, 'aria-label': 'Move up' }),
      button('down', index, '↓', { disabled: next >= entries.length, 'aria-label': 'Move down' }),
      button('merge', index, 'Merge ↓', { disabled: !canMerge, 'aria-label': 'Merge with next word' }));
  }
  if (canSplit(entries, index)) actions.push(button('split', index, 'Split', { 'aria-label': 'List its characters under it' }));
  if (hasParts) actions.push(button('unsplit', index, 'Unsplit', { 'aria-label': 'Remove the lines under it' }));
  if (entry.again) actions.push(button('once', index, 'Print once'));
  actions.push(button('delete', index, 'Delete'));
  item.append(el('div', { class: 'actions' }, ...actions));
  return item;
}

function render() {
  $('list-name').value = list.name;
  const repeats = repeatFlags(list.entries);
  $('list').replaceChildren(...list.entries.map((entry, i) => wordRow(entry, i, repeats[i])));
  $('empty').hidden = list.entries.length > 0;
  const notices = [...list.notices];
  const greyed = repeats.filter(Boolean).length;
  if (greyed) {
    notices.push(`${greyed} repeat(s) in grey: a word is printed only the first time it appears. ` +
      'Press “Print again” to print one anyway.');
  }
  const waiting = pendingChanges(list.entries);
  if (waiting) {
    notices.push(`${waiting} change(s) from the AI wait for you: choose \u201cUse the AI\u2019s\u201d or ` +
      '\u201cKeep mine\u201d on the orange notes.');
  }
  $('notices').replaceChildren(...notices.map(text => el('p', { class: 'notice' }, text)));
  renderSheetTab();
  renderAsk();
}

function renderSheetTab() {
  const practice = settings.sheetType === 'practice';
  const sentences = settings.sheetType === 'sentences';
  const grammar = settings.sheetType === 'grammar';
  const blank = settings.sheetType === 'blank';
  for (const radio of document.querySelectorAll('input[name="sheet-type"]')) {
    radio.checked = radio.value === settings.sheetType;
  }
  for (const radio of document.querySelectorAll('input[name="box-size"]')) {
    radio.checked = radio.value === settings.boxSize;
  }
  for (const radio of document.querySelectorAll('input[name="page-layout"]')) {
    radio.checked = radio.value === settings.pageLayout;
  }
  // The page layout is for the grid, sentence and blank sheets only.
  $('page-layout').hidden = practice || grammar;
  for (const radio of document.querySelectorAll('input[name="practice-box"]')) {
    radio.checked = Number(radio.value) === settings.practiceBox;
  }
  for (const radio of document.querySelectorAll('input[name="sentence-box"]')) {
    radio.checked = Number(radio.value) === settings.sentenceBox;
  }
  $('sentence-message').textContent = sentenceSheetHint();
  renderPrintExamples();
  $('grid-options').hidden = practice || sentences || grammar || blank;
  $('practice-options').hidden = !practice;
  $('sentence-options').hidden = !sentences;
  // The Grammar sheet has its own file, check and buttons (grammar-panel.js); the word
  // list's summary, notes and buttons step aside.
  $('grammar-options').hidden = !grammar;
  $('blank-options').hidden = !blank;
  for (const id of ['sheet-summary', 'example-note', 'no-part-of-speech', 'list-sheet-buttons']) $(id).hidden = grammar;
  if (grammar) {
    $('print-examples').hidden = true;
    return;
  }
  // The Blank sheet needs no word list: the list's notes step aside, Make PDF stays.
  if (blank) {
    $('print-examples').hidden = true;
    $('example-note').hidden = true;
    $('no-part-of-speech').hidden = true;
    renderBlankOptions();
    $('make-pdf').disabled = false;
    return;
  }
  $('example-note').textContent = exampleNote();
  $('default-rows').value = settings.defaultRows;
  $('default-rows').max = maxRows();
  $('rounds').value = settings.rounds;
  $('sentence-copies').value = settings.sentenceCopies;
  renderMissing();
  renderNoSentence();
  renderNoPartOfSpeech();

  const summary = $('sheet-summary');
  const problem = sheetProblem();
  if (problem) {
    summary.textContent = problem;
  } else {
    const items = sheetItems();
    let pages;
    if (practice) pages = layoutPractice(items, practiceOptions(1)).pages.length;
    else if (sentences) pages = layoutSentences(items, sentenceOptions()).pages.length;
    else pages = layoutSheet(items, settings.boxSize, settings.pageLayout).pages.length;
    summary.textContent = `“${list.name || 'Untitled'}”: ${items.length} ${sentences ? 'sentence' : 'word'}(s) on ${pages} page(s).`;
  }
  $('make-pdf').disabled = Boolean(problem);
}

// Tab 2, Blank sheet: its settings and a line on what the PDF holds.
function renderBlankOptions() {
  for (const radio of document.querySelectorAll('input[name="blank-box"]')) {
    radio.checked = Number(radio.value) === settings.blankBox;
  }
  for (const radio of document.querySelectorAll('input[name="blank-guide"]')) {
    radio.checked = radio.value === settings.blankGuide;
  }
  $('blank-pages').value = settings.blankPages;
  const g = blankGeometry(settings.blankBox, settings.pageLayout);
  const strip = g.stripMm ? ', with a pinyin strip on top of every box' : '';
  $('sheet-summary').textContent = `Blank sheet: ${settings.blankPages} page(s) of ${g.columns} × ${g.rows} ` +
    `${settings.blankBox} mm boxes (${GUIDE_NAMES[settings.blankGuide]})${strip}.`;
}

// The blank sheet's settings, for the worker.
function blankOptions() {
  return { box: settings.blankBox, pageLayout: settings.pageLayout, pages: settings.blankPages, guide: settings.blankGuide };
}

// Why the PDF cannot be made now, or ''.
function sheetProblem() {
  if (settings.sheetType === 'blank') return '';   // empty boxes need no word list
  if (!list.entries.length) return 'The list is empty. Add words on tab 1 first.';
  const errors = errorCount();
  if (errors) return `${errors} word(s) have a red error. Fix them on tab 1 before making the PDF.`;
  if (settings.sheetType === 'sentences') {
    const items = sentenceItems(list.entries);
    if (!items.length) {
      return 'There are no sentences to print yet. Ask an AI at the top (My list, Example sentences) asks an AI ' +
        'for a sentence for each word; on tab 1 each sentence has a Print tick.';
    }
    // The sheet also prints the sentences of grey repeats, whose rows show no errors.
    const missing = [...new Set(items.flatMap(item => [...item.text]).filter(ch => !PUNCTUATION.includes(ch) && !fontChars.has(ch)))];
    if (missing.length && fontChars.size) {
      return `A sentence has characters that are not in the app's fonts: ${missing.join(' ')}. Fix it with Edit on tab 1.`;
    }
  }
  return '';
}

// How long the example sentences that Ask an AI asks for are, from the sentence sheet's box size.
function exampleSettingsText() {
  if (eachOwnLength()) {
    const names = cleanLengths(settings.exampleLengths).slice(0, settings.exampleCount);
    const range = name => { const { min, max } = lengthBoxes(name); return min === 1 ? `up to ${max}` : `${min}\u2013${max}`; };
    return names.map((name, k) => `Sentence ${k + 1}: ${name}, ${range(name)} boxes`).join(' \u00b7 ') +
      '. The first is the word\u2019s most common, natural use.';
  }
  const { min, max } = askedLength(settings.sentenceBox, settings.exampleLines);
  return `${min}\u2013${max} boxes each, to fit the sentence sheet\u2019s ${settings.sentenceBox} mm boxes on ` +
    `${linesText(settings.exampleLines)} (box size on the Sheet tab).`;
}

// Tab 2: "Print example sentence 1, 2, 3", shown when the list has example sentences. Only
// the places some word has are offered (a list with at most 2 sentences a word shows 1 and 2).
function renderPrintExamples() {
  const most = list.entries.reduce((n, entry) => Math.max(n, examplesOf(entry).length), 0);
  $('print-examples').hidden = most === 0;
  const ticks = Array.isArray(settings.printExamples) ? settings.printExamples : [true, true, true];
  for (let k = 0; k < 3; k++) {
    $(`print-example-${k + 1}`).checked = ticks[k] !== false;
    $(`print-example-${k + 1}`).closest('label').hidden = k >= most;
  }
}

function applyPrintExamples() {
  const ticks = [1, 2, 3].map(k => $(`print-example-${k}`).checked);
  settings.printExamples = ticks;
  saveSettings(settings);
  const result = printByPlace(list.entries, ticks);
  list.entries = result.entries;
  listChanged();
  const most = list.entries.reduce((n, entry) => Math.max(n, examplesOf(entry).length), 0);
  const places = ticks.map((on, k) => (on && k < most ? k + 1 : 0)).filter(Boolean);
  const named = places.length > 1 ? `${places.slice(0, -1).join(', ')} and ${places[places.length - 1]}` : String(places[0]);
  $('print-examples-message').textContent = places.length
    ? `Every word now prints example sentence ${named}: ${result.printed} of ${result.total} sentence(s). ` +
      'You can still change a single Print tick on the Words tab.'
    : 'No example sentence prints now. Tick a number and press Apply again to print some.';
}

// Tab 2, sentence sheet: how many example sentences are ticked to print.
function sentenceSheetHint() {
  const printed = printedEntries(list.entries);
  const all = printed.reduce((n, entry) => n + examplesOf(entry).length, 0);
  const ticked = printed.reduce((n, entry) => n + printedExamplesOf(entry).length, 0);
  return all ? `${ticked} of ${all} example sentence(s) have their Print tick on (on the Words tab). Ask an AI at the ` +
    'top asks for more.' : 'Ask an AI at the top (My list, Example sentences) asks an AI for example sentences.';
}

// Tab 2: where the example sentences are printed. A word's first sentence is printed under it on
// the large-box sheet when it fits there (12 boxes or fewer on the classic page; every sentence on
// a full page, on as many rows as it needs); every sentence is on the sentence sheet.
function exampleNote() {
  const withExample = printedEntries(list.entries).filter(entry => printedExamplesOf(entry).length);
  if (!withExample.length || settings.sheetType === 'sentences') return '';
  const limit = exampleLimit('large', settings.pageLayout);
  if (settings.sheetType === 'grid' && settings.boxSize === 'large') {
    const long = withExample.filter(entry => [...printedExamplesOf(entry)[0].text].length > limit).length;
    return long ? `${long} example sentence(s) have more than ${limit} boxes: they are not printed under ` +
      'their word. The sentence sheet prints them, and so does the Full page layout.' : '';
  }
  return `${withExample.length} word(s) have example sentences: they are printed on the sentence sheet, and the first ` +
    `one under its word on the grid sheet with large boxes (${limit > SHORT_EXAMPLE_BOXES ? 'any length on a full page' : `up to ${limit} boxes`}).`;
}

// Sentence sheet: the words without a sentence are not on it.
function renderNoSentence() {
  const box = $('no-sentence');
  box.replaceChildren();
  if (settings.sheetType !== 'sentences') return;
  const words = printedEntries(list.entries)
    .filter(entry => !(entry.depth > 0) && !isSentence(entry.word) && !printedExamplesOf(entry).length)
    .map(entry => entry.word);
  if (!words.length) return;
  box.append(
    el('p', { class: 'notice' }, `No sentence to print (${words.length}): ${words.join(', ')}`),
    el('p', { class: 'hint' }, 'These words are not on the sentence sheet. Ask an AI at the top (My list, Example ' +
      'sentences) asks an AI for sentences for them; a sentence with its Print tick off is left out.'));
}

// Grid and practice sheets: say which printed words have no part of speech (they still print).
function renderNoPartOfSpeech() {
  const box = $('no-part-of-speech');
  box.replaceChildren();
  if (settings.sheetType === 'sentences') return;
  const repeats = repeatFlags(list.entries);
  const takes = partOfSpeechFlags(list.entries);
  const words = list.entries.filter((entry, i) => !repeats[i] && takes[i] && !entry.partOfSpeech).map(entry => entry.word);
  if (!words.length) return;
  box.append(
    el('p', { class: 'notice' }, `No part of speech (${words.length}): ${words.join(', ')}`),
    el('p', { class: 'hint' }, 'They print without one. Ask an AI at the top (My list, Fill in missing) asks an AI ' +
      'for them (set phrases such as 你好 get \u201cnone\u201d); Edit sets one by hand.'));
}

// Practice sheet: say which words have no pinyin or no meaning (they still print).
function renderMissing() {
  const box = $('missing');
  box.replaceChildren();
  if (settings.sheetType !== 'practice') return;
  const printed = printedEntries(list.entries);
  const noPinyin = printed.filter(entry => !entry.pinyin).map(entry => entry.word);
  const noMeaning = printed.filter(entry => !entry.meaning).map(entry => entry.word);
  if (noPinyin.length) box.append(el('p', { class: 'notice' }, `No pinyin (${noPinyin.length}): ${noPinyin.join(', ')}`));
  if (noMeaning.length) box.append(el('p', { class: 'notice' }, `No meaning (${noMeaning.length}): ${noMeaning.join(', ')}`));
  if (noPinyin.length || noMeaning.length) {
    box.append(el('p', { class: 'hint' }, 'These words still print; the missing parts are left empty. Add them with Edit on tab 1.'));
  }
}

// seed: a number that decides the random order of the mixed rounds.
function practiceOptions(seed) {
  return { box: settings.practiceBox, rounds: settings.rounds, seed, name: list.name || '' };
}

// The sentence sheet's settings, for the worker.
function sentenceOptions() {
  return { box: settings.sentenceBox, copies: settings.sentenceCopies, pageLayout: settings.pageLayout };
}

// What goes on the sheet: every printed entry (not the repeats), with "nǐ → ní" pinyin. The
// sentence sheet has every different sentence instead (see sentence-sheet.js).
function sheetItems() {
  if (settings.sheetType === 'sentences') return sentenceItems(list.entries);
  const repeats = repeatFlags(list.entries);
  // Words and the chunks of a sentence print their part of speech; characters and sentences do not.
  const takes = partOfSpeechFlags(list.entries);
  const items = [];
  list.entries.forEach((entry, i) => {
    if (repeats[i]) return;   // grey repeats are printed only the first time
    items.push({
      word: entry.word, pinyin: pinyinText(entry), partOfSpeech: takes[i] ? entry.partOfSpeech || '' : '',
      meaning: entry.meaning, rows: entry.rows, ...exampleItem(entry),
    });
  });
  return items;
}

// A new list was read: forget the old PDF, store and draw.
function listChanged() {
  pdfBlob = null;
  $('save-pdf').hidden = true;
  $('progress').textContent = '';
  save();
  render();
}

// ---------------------------------------------------------------------------------------
// Getting words
// ---------------------------------------------------------------------------------------

// A reply that cannot be used: only the prompt's example, an unfinished answer, or "nothing to
// copy". Returns the message to show, or ''.
function unusable(result, which) {
  if (result.nothing && !result.entries.length) return `${which}: the AI found nothing to copy (${result.nothing}).`;
  if (result.echoedExample) return `${which} only repeats the example from the prompt. Paste the AI’s real answer.`;
  if (result.continueFrom !== null && result.continueFrom !== undefined) {
    return `${which} is not finished: the AI stopped before page ${result.continueFrom}. In the AI chat, type ` +
      '“continue”. Then paste the next part at the end of the same box, under the first part, and press ' +
      '“Read text” again.';
  }
  return '';
}

function useResult(result, second = null) {
  const problem = unusable(result, 'This reply') || (second && unusable(second, 'The second reply'));
  if (problem) {
    showMessage(problem, 'problem');
    return;
  }
  let entries = result.entries;
  const notices = [];
  if (second) {
    entries = compareReplies(result.entries, second.entries);
    const differences = entries.filter(entry => entry.compare && entry.compare !== 'same').length;
    notices.push(differences
      ? `The two AI replies differ in ${differences} place(s). Check the orange words.`
      : 'The two AI replies agree on every word.');
  }
  if (!entries.length) {
    showMessage('No Chinese words found in this text.', 'problem');
    return;
  }
  // A reply to Ask an AI with "My list" (lines without page numbers): every pasted line with
  // pinyin, a meaning or an example sentence is a word already in the list, so it fills in what
  // is missing instead of replacing the list. An answer with page numbers is always a new list.
  if (!second && (isPinyinPromptExample(entries, list.entries) || isExamplePromptExample(entries, list.entries) ||
      isFillPromptExample(entries, list.entries))) {
    showMessage('This reply only repeats the example from the prompt. Paste the AI\u2019s real answer.', 'problem');
    return;
  }
  const filling = !second && !result.isReply && allInList(list.entries, entries);
  // Example sentences longer than 30 boxes are not taken in: their pinyin and English would print
  // too small. The word stays without one, so the example sentences prompt asks for it again.
  const long = dropLongExamples(entries);
  entries = long.entries;
  const again = ': ask the AI again (Ask an AI at the top, My list) to get new ones.';
  let longNote = long.count
    ? ` ${long.count} example sentence(s) had more than ${EXAMPLE_MAX_BOXES} boxes and were not added (${long.dropped.join(', ')})${again}`
    : '';
  if (filling) {
    // A reply to the example sentences prompt: a sentence that does not fit the sentence sheet's
    // box size and lines is not taken in either, so the prompt asks for a new one.
    // With a length for each sentence, a sentence is checked against the length of its place
    // (after the sentences its word already has).
    const unfit = eachOwnLength()
      ? dropOffLengthExamples(entries, settings.exampleLengths, word => sentencesHad(word))
      : dropUnfitExamples(entries, settings.sentenceBox, settings.exampleLines);
    entries = unfit.entries;
    if (unfit.count) {
      const what = eachOwnLength() ? 'were not of the length asked for their place'
        : `did not fit ${settings.sentenceBox} mm boxes on ${linesText(settings.exampleLines)}`;
      longNote += ` ${unfit.count} example sentence(s) ${what} and were not added (${unfit.dropped.join(', ')})${again}`;
    }
    const filled = fillIn(list.entries, entries, settings.exampleCount);
    // The AI's change lines (the Check box) wait for the owner's choice on each word.
    const changes = attachChanges(filled.updated ? filled.entries : list.entries, result.changes, true);
    const changeNote = changes.attached
      ? ` The AI suggests ${changes.attached} change(s) to your list: choose \u201cUse the AI\u2019s\u201d or ` +
        '\u201cKeep mine\u201d on each orange note.' : '';
    const unknownNote = changes.unknown.length
      ? ` (${changes.unknown.length} change line(s) did not fit a word of your list: ${changes.unknown.join(', ')}.)` : '';
    if (!filled.updated && changes.attached) {
      list.entries = changes.entries;
      editing = -1;
      showMessage(`${changeNote.trim()}${unknownNote}${longNote}`, 'ok');
      listChanged();
      return;
    }
    if (!filled.updated) {
      if (longNote) {
        showMessage(`Nothing was added.${longNote}`, 'problem');
      } else {
        showMessage('Nothing to fill in: these words are already in your list with their pinyin, part of speech, ' +
          'meaning and example sentences. (To read this text as a new list instead, press “Clear list” first.)', 'ok');
      }
      return;
    }
    list.entries = changes.entries;
    list.notices = list.notices.filter(notice => !notice.startsWith('Split '));
    editing = -1;
    const done = [];
    if (filled.filled) done.push(`Filled in the pinyin, part of speech or meaning of ${filled.filled} word(s) in your list.`);
    if (filled.examples) done.push(`Added ${filled.sentences} example sentence(s) to ${filled.examples} word(s) in your list.`);
    if (filled.completed) done.push(`Added the missing pinyin or English to ${filled.completed} example sentence(s).`);
    showMessage(`${done.join(' ')}${changeNote}${unknownNote}${longNote} (To start a new list instead, press ` +
      '\u201cClear list\u201d first.)', 'ok');
    listChanged();
    return;
  }
  if (list.entries.length && !window.confirm(`Replace the current list (${list.entries.length} words)?`)) return;
  if (result.removed) notices.push(`${result.removed} repeated word(s) were removed.`);
  if (result.total !== null && result.total !== undefined && result.total !== result.lines) {
    notices.push(`The AI wrote “total: ${result.total}” but the reply has ${result.lines} word line(s). A word may be missing.`);
  }
  // The AI's change lines (the Check box): its value is already on the word line; each word
  // gets a note with what the page had.
  const changes = attachChanges(entries.map(entry => ({ ...entry, splitFrom: '', again: false, rows: settings.defaultRows })),
    result.changes, false);
  list = { name: result.name, entries: changes.entries, notices };
  editing = -1;
  const words = entries.filter(entry => !(entry.depth > 0)).length;
  const parts = entries.length - words;
  const changeNote = changes.attached
    ? ` The AI changed ${changes.attached} part(s) of speech or meaning(s) that the page printed: see the orange notes.` : '';
  showMessage(`Read ${words} word(s)${parts ? ` with ${parts} line(s) under them` : ''}.${changeNote}${longNote}`, 'ok');
  listChanged();
}

function readPasted() {
  const text = $('paste').value;
  if (!text.trim()) {
    showMessage('Paste some text into the box first.', 'problem');
    return;
  }
  const secondText = $('paste2').value;
  const result = readText(text, 'Untitled');
  const second = secondText.trim() ? readText(secondText, 'Untitled') : null;
  useResult(result, second);
}

async function openFile(file) {
  showMessage(`Reading ${file.name}…`);
  try {
    const read = await readFile(file);
    if (read.picture) {
      showMessage('This PDF is a picture, there is no text inside. Use Ask an AI at the top (My pages), then paste the AI’s reply here.', 'problem');
      return;
    }
    useResult(readText(read.text, read.name));
  } catch (error) {
    showMessage(`Could not read ${file.name}: ${error.message}`, 'problem');
  }
}

// Copies text to the clipboard (store.js). If copying is not allowed, the text is shown in
// the box in Ask an AI, which opens.
function copyText(text, onCopied) {
  copyToClipboard(text, $('prompt-box'), onCopied, () => { $('ask').open = true; });
}

// ---------------------------------------------------------------------------------------
// Ask an AI (ask.js decides which boxes go together and joins the prompt files)
// ---------------------------------------------------------------------------------------

function askMessage(text, kind = '') {
  $('ask-message').textContent = text;
  $('ask-message').className = 'message ' + kind;
}

// The numbers the example sentences prompt asks for: from the settings in Ask an AI and the
// sentence sheet's box size.
function exampleValues(list = false) {
  const box = settings.sentenceBox;
  const length = eachOwnLength()
    ? lengthValues(settings.exampleLengths, settings.exampleCount, list)
    : lineValues(box, settings.exampleLines);
  return { ...length, COUNT: settings.exampleCount, LEVEL: `HSK ${settings.exampleLevel}`, ROW: sentenceColumns(box) };
}

// How many example sentences the list already has for `word` (where it is printed): a reply's
// sentences for it take the places after those.
function sentencesHad(word) {
  const repeats = repeatFlags(list.entries);
  const index = list.entries.findIndex((entry, i) => entry.word === word && !repeats[i]);
  return index < 0 ? 0 : examplesOf(list.entries[index]).length;
}

// Ask an AI, example sentences: true when each sentence of a word has its own length (short,
// medium, long); false when they all fit 1 line or 2 lines of the sentence sheet's boxes.
function eachOwnLength() {
  return settings.exampleLengthMode !== 'same';
}

// The lengths the prompt asks for, or null when every sentence is 1 or 2 lines.
function askedLengths() {
  return eachOwnLength() ? cleanLengths(settings.exampleLengths) : null;
}

// The box names, short, for the line at the top of the area.
function askNames() {
  const names = {
    words: 'Words', check: 'Check', examples: `${settings.exampleCount} example sentence(s) per word`,
    sentences: 'Sentences', fill: 'Fill in missing', copyText: 'Copy onto 稿纸', write: 'Write a passage',
    grammar: 'Sum up a grammar chat',
  };
  return ASK_BOXES.filter(box => askTicks[box]).map(box => names[box]);
}

// With "My list": how many words each box would ask about, shown under it.
function askCountNote(box) {
  if (askSource !== 'list') return '';
  if (!list.entries.length) return 'Your list is empty';
  if (box === 'fill') {
    const n = pinyinPromptCount(list.entries);
    return n ? `${n} item(s) need it` : 'Nothing is missing';
  }
  if (box === 'examples') {
    const n = sentencesNeeded(list.entries, settings.exampleCount).size;
    return n ? `${n} word(s) need sentences` : `Every word has ${settings.exampleCount}`;
  }
  return '';
}

function renderAsk() {
  for (const radio of document.querySelectorAll('input[name="ask-source"]')) radio.checked = radio.value === askSource;
  const available = askAvailable(askSource, askTicks);
  for (const box of ASK_BOXES) {
    const input = $(`ask-${box}`);
    input.checked = Boolean(askTicks[box]);
    input.disabled = !available[box].enabled;
    $(`ask-row-${box}`).classList.toggle('off', !available[box].enabled);
    $(`ask-why-${box}`).textContent = available[box].why || askCountNote(box);
  }
  $('example-count').value = String(settings.exampleCount);
  $('example-level').value = String(settings.exampleLevel);
  $('example-lines').value = eachOwnLength() ? 'each' : String(settings.exampleLines);
  const lengths = cleanLengths(settings.exampleLengths);
  for (let k = 0; k < 3; k++) {
    $(`example-length-${k + 1}`).value = lengths[k];
    $(`example-length-row-${k + 1}`).hidden = !eachOwnLength() || k >= settings.exampleCount;
  }
  $('example-lengths').hidden = !eachOwnLength();
  $('example-settings').textContent = exampleSettingsText();
  $('passage-level').value = String(settings.passageLevel);
  $('passage-length').value = String(settings.passageLength);
  if (document.activeElement !== $('passage-topic')) $('passage-topic').value = settings.passageTopic;
  const names = askNames();
  const source = { pages: 'My pages', list: 'My list', nothing: 'Nothing sent' }[askSource];
  $('ask-summary').textContent = names.length ? `${source}: ${names.join(' + ')}` : `${source}: no box ticked`;
}

function askChoose(source) {
  askSource = source;
  askTicks = defaultTicks(source);
  askMessage('');
  renderAsk();
}

function askTick(box, on) {
  askTicks = tickBox(askSource, askTicks, box, on);
  askMessage('');
  renderAsk();
}

// "Copy prompt": the prompt for the ticked boxes. Then the area folds to its top line and the
// tab where the reply goes opens.
function copyAsk() {
  const target = askTarget(askSource, askTicks);
  if (!target) {
    askMessage('Tick at least one box.', 'problem');
    return;
  }
  if (!promptFiles.loaded) {
    askMessage('The prompts are not loaded yet. Try again in a moment.', 'problem');
    return;
  }
  const where = target === 'passage' ? 'the Passage tab' : target === 'grammar' ? 'the Sheet tab (Grammar sheet)' : 'the Words tab';
  let text = '';
  let done = '';
  try {
    if (target === 'grammar') {
      text = promptFiles.grammar;
      done = 'Prompt copied. Paste it at the end of your grammar chat in ChatGPT, Gemini or Claude, then paste the ' +
        `reply on ${where} and press \u201cRead text\u201d.`;
    } else if (askSource === 'nothing') {
      text = passagePrompt(promptFiles.passageWrite,
        { level: settings.passageLevel, length: settings.passageLength, topic: settings.passageTopic });
      done = `Prompt copied: a passage at HSK ${settings.passageLevel} of about ${settings.passageLength} boxes. Paste ` +
        `it into ChatGPT, Gemini or Claude, then paste the reply on ${where}.`;
    } else if (target === 'passage') {
      text = promptFiles.passageCopy;
      done = 'Prompt copied. Paste it into ChatGPT, Gemini or Claude with your textbook pages, then paste the reply ' +
        `on ${where}.`;
    } else if (askSource === 'pages') {
      text = pagesPrompt(promptFiles, askTicks, exampleValues());
      done = `Prompt copied (${askNames().join(' + ')}). Paste it into ChatGPT, Gemini or Claude with your pages, ` +
        `then paste the reply on ${where} and press \u201cRead text\u201d.`;
    } else {
      if (!list.entries.length) {
        askMessage('Your list is empty. Read your pages or a list first.', 'problem');
        return;
      }
      text = listAskPrompt(promptFiles, list.entries, askTicks, settings.exampleCount, exampleValues(true), askedLengths());
      if (!text) {
        askMessage('Nothing to ask about: every word already has what the ticked boxes ask for.', 'ok');
        return;
      }
      done = 'Prompt copied, with the words of your list that need it. Paste it into an AI chat, then paste the ' +
        `reply on ${where} and press \u201cRead text\u201d: it fills in your list.`;
    }
  } catch (error) {
    if (!isPromptPieceError(error)) throw error;
    askMessage(`A prompt file was changed and its parts no longer fit (${error.message}). Untick Check or Example ` +
      'sentences, or put the prompt file back.', 'problem');
    return;
  }
  copyText(text, () => {
    askMessage(done, 'ok');
    $('ask').open = false;
    $('ask-summary').textContent = `Copied: ${$('ask-summary').textContent}. Paste the reply on ${where}.`;
    if (target === 'grammar' && settings.sheetType !== 'grammar') {
      settings.sheetType = 'grammar';
      saveSettings(settings);
    }
    showTab(target === 'passage' ? 'passage' : target === 'grammar' ? 'sheet' : 'words');
  });
}

// ---------------------------------------------------------------------------------------
// Changing the list
// ---------------------------------------------------------------------------------------

function onListClick(event) {
  const target = event.target.closest('button[data-action]');
  if (!target) return;
  const index = Number(target.dataset.index);
  const entries = list.entries;
  switch (target.dataset.action) {
    case 'rows': {
      const value = target.dataset.rows;
      entries[index].rows = value === 'Page' ? 'Page' : Number(value);
      break;
    }
    case 'edit':
      editing = index;
      break;
    case 'cancel-edit':
      editing = -1;
      break;
    case 'up':
      list.entries = moveEntry(entries, index, -1);
      editing = -1;
      break;
    case 'down':
      list.entries = moveEntry(entries, index, 1);
      editing = -1;
      break;
    case 'delete':
      list.entries = deleteEntry(entries, index);
      editing = -1;
      break;
    case 'merge': {
      const [first, next] = [entries[index], entries[index + 1]];
      if (!next || (next.depth || 0) !== 0) break;
      entries.splice(index, 2, {
        ...first,
        word: first.word + next.word,
        pinyin: [first.pinyin, next.pinyin].filter(Boolean).join(' '),
        said: '',
        meaning: [first.meaning, next.meaning].filter(Boolean).join('; '),
        // The joined word is a new word: neither part of speech is about it.
        partOfSpeech: '',
        otherPartOfSpeech: '',
        unsure: first.unsure || next.unsure,
        splitFrom: '',
        // Neither word's sentences are about the joined word.
        examples: [],
      });
      editing = -1;
      break;
    }
    case 'split': {
      const result = splitEntries(entries, index);
      list.entries = result.entries;
      addSplitNotice(result);
      editing = -1;
      break;
    }
    case 'unsplit':
      list.entries = unsplit(entries, index);
      editing = -1;
      break;
    case 'again':
      entries[index].again = true;
      break;
    case 'once':
      entries[index].again = false;
      break;
    case 'change-use':
    case 'change-keep':
      list.entries = resolveChange(entries, index, target.dataset.field, target.dataset.action === 'change-use');
      break;
    default:
      return;
  }
  listChanged();
}

function onListChange(event) {
  const input = event.target;
  if (input.dataset.action === 'print-example') {
    // The Print tick of an example sentence: only ticked sentences go on the sheets.
    const entry = list.entries[Number(input.dataset.index)];
    const k = Number(input.dataset.k);
    entry.examples = examplesOf(entry).map((sentence, i) => {
      if (i !== k) return sentence;
      const next = { ...sentence };
      if (input.checked) delete next.print;
      else next.print = false;
      return next;
    });
    listChanged();
    return;
  }
  if (input.dataset.action !== 'rows-number') return;
  const index = Number(input.dataset.index);
  const entry = list.entries[index];
  const max = emptyRows('Page', settings.boxSize, modelLines(entry.word, settings.boxSize, settings.pageLayout), exampleRows(exampleItem(entry), settings.boxSize, settings.pageLayout), settings.pageLayout);
  let n = Math.floor(Number(input.value));
  if (!Number.isFinite(n) || n < 0) n = 0;
  list.entries[index].rows = n >= max ? 'Page' : n;
  listChanged();
}

// "Split all": every word with two or more characters (and every chunk of a sentence) gets
// its characters listed under it.
function splitAll() {
  const repeats = repeatFlags(list.entries);
  const count = list.entries.filter((_, i) => !repeats[i] && canSplit(list.entries, i)).length;
  if (!count) {
    listMessage('There is nothing to split: every word has one character or its lines under it already.', 'problem');
    return;
  }
  if (!window.confirm(`Split all ${count} word(s)? Each one stays, with its characters listed under it.`)) return;
  const result = splitEntries(list.entries);
  list.entries = result.entries;
  addSplitNotice(result);
  editing = -1;
  listMessage('');
  listChanged();
}

function addSplitNotice({ split }) {
  const text = `Split ${split} word(s): their characters are listed under them. Pinyin taken from a word ` +
    'needs checking and meanings may be empty: Ask an AI at the top (My list, Fill in missing) fills them in.';
  list.notices = [...list.notices.filter(notice => !notice.startsWith('Split ')), text];
}

function onEditSubmit(event) {
  const form = event.target.closest('.edit-form');
  if (!form) return;
  event.preventDefault();
  const index = Number(form.dataset.index);
  // A problem is shown inside the form, next to the fields (the top of the page may be far away).
  const problem = text => { form.querySelector('.form-message').textContent = text; };
  const word = boxText(form.elements.word.value);
  if (!word) {
    problem('A word needs at least one Chinese character.');
    return;
  }
  const oneLine = text => text.replace(/\s+/g, ' ').trim();
  // Up to three example sentences; an empty box means none, and the same sentence is kept once.
  const examples = [];
  for (let k = 0; k < MOST_EXAMPLES; k++) {
    const typed = form.elements[`example${k}`].value.trim();
    const text = boxText(typed);
    if (typed && !text) {
      problem(`Example sentence ${k + 1} needs Chinese characters. To have none, leave the box empty.`);
      return;
    }
    if ([...text].length > EXAMPLE_MAX_BOXES) {
      problem(`Example sentence ${k + 1} has ${[...text].length} boxes; at most ${EXAMPLE_MAX_BOXES} print well. ` +
        'Shorten it, or empty the box and ask the AI for a new one (Ask an AI at the top, My list).');
      return;
    }
    if (!text || examples.some(sentence => sentence.text === text)) continue;
    // A sentence that stays keeps its Print tick.
    const before = examplesOf(list.entries[index]).find(sentence => sentence.text === text);
    examples.push({
      text, pinyin: oneLine(form.elements[`examplePinyin${k}`].value), meaning: oneLine(form.elements[`exampleMeaning${k}`].value),
      unsure: false,   // the owner has checked it
      ...(before && before.print === false ? { print: false } : {}),
    });
  }
  // A changed word no longer matches its lines under it: they go (Split makes new ones).
  if (word !== list.entries[index].word) list.entries = unsplit(list.entries, index);
  const { pinyin, said } = splitArrow(form.elements.pinyin.value.trim());
  // The part of speech chosen in the lists (sentences and the characters under a word have no
  // lists). "None" leaves no room for a second one.
  const chosen = [];
  for (let k = 0; k < MOST_PARTS_OF_SPEECH; k++) {
    const select = form.elements[`partOfSpeech${k}`];
    if (select && select.value && !chosen.includes(select.value)) chosen.push(select.value);
  }
  const partOfSpeech = chosen[0] === NO_PART_OF_SPEECH ? NO_PART_OF_SPEECH
    : chosen.filter(value => value !== NO_PART_OF_SPEECH).join('/');
  Object.assign(list.entries[index], {
    word,
    pinyin,
    said,
    partOfSpeech,
    otherPartOfSpeech: '',   // the owner has chosen
    meaning: form.elements.meaning.value.trim(),
    unsure: false,
    splitFrom: '',   // the owner has checked the pinyin
    examples,
  });
  // The owner has decided: the AI's change notes go.
  delete list.entries[index].changes;
  // A word turned into a sentence (punctuation added) has no part of speech.
  if (!partOfSpeechFlags(list.entries)[index]) list.entries[index].partOfSpeech = '';
  editing = -1;
  listChanged();
}

function addWord(event) {
  event.preventDefault();
  const word = boxText($('add-word').value);
  if (!word) {
    showMessage('Type or paste a word with Chinese characters.', 'problem');
    return;
  }
  list.entries.push({
    word, pinyin: '', said: '', partOfSpeech: '', meaning: '', page: null, unsure: false, compare: null, other: '', depth: 0,
    splitFrom: '', again: false, rows: settings.defaultRows,
  });
  $('add-word').value = '';
  listChanged();
}

// ---------------------------------------------------------------------------------------
// The handwriting font
// ---------------------------------------------------------------------------------------

// "kaiti" or "ukai": the font that the previews and the PDF use right now.
function activeKaiFont() {
  return settings.kaiFont === 'kaiti' && kaitiBytes ? 'kaiti' : 'ukai';
}

// True when pressing "Allow KaiTi" could still bring KaiTi in.
function canAskForKaiTi() {
  return settings.kaiFont === 'kaiti' && !kaitiBytes && canReadComputerFonts() && kaiPermission !== 'denied'
    && kaiNote !== NO_KAITI;
}

const NO_KAITI = 'This computer has no KaiTi, so the sheets use the backup font.';

// Tries to read KaiTi from this computer. asked = true only inside a click: the browser shows
// its "allow" question only then.
async function loadKaiTi(asked) {
  if (kaitiBytes) return;
  if (!canReadComputerFonts()) {
    kaiNote = 'This browser can’t read fonts from the computer (only Chrome or Edge on a computer can), so the sheets use the backup font.';
    return;
  }
  kaiPermission = await computerFontPermission();
  if (kaiPermission === 'denied') {
    kaiNote = 'Reading fonts is blocked for this app, so the sheets use the backup font. To allow it: click the icon left of the address bar, open Site settings, set Fonts to Allow, then reload.';
    return;
  }
  if (kaiPermission !== 'granted' && !asked) {
    kaiNote = 'Press “Allow KaiTi” so the app may read KaiTi from this computer. Until then the sheets use the backup font.';
    return;
  }
  try {
    const bytes = await readKaiTi();
    if (!bytes) {
      kaiNote = NO_KAITI;
      return;
    }
    // The previews: the same bytes as the PDF, under their own name (app.css, --kai-family).
    const face = new FontFace('HG KaiTi', bytes);
    await face.load();
    document.fonts.add(face);
    kaitiBytes = bytes;
    kaiNote = '';
  } catch (error) {
    kaiPermission = await computerFontPermission();
    kaiNote = kaiPermission === 'denied'
      ? 'Reading fonts was not allowed, so the sheets use the backup font. To allow it: click the icon left of the address bar, open Site settings, set Fonts to Allow, then reload.'
      : `KaiTi could not be read (${error && error.message ? error.message : error}), so the sheets use the backup font.`;
  }
}

// Shows the choice, which font is in use and why, and switches the previews' font.
function renderKaiFont() {
  for (const radio of document.querySelectorAll('input[name="kai-font"]')) {
    radio.checked = radio.value === settings.kaiFont;
  }
  const active = activeKaiFont();
  document.documentElement.style.setProperty('--kai-family',
    active === 'kaiti' ? "'HG KaiTi', 'HG Kai', serif" : "'HG Kai', serif");
  $('allow-kaiti').hidden = !canAskForKaiTi();
  const inUse = active === 'kaiti' ? 'In use: KaiTi from this computer.' : 'In use: UKai, the backup font.';
  const note = settings.kaiFont === 'kaiti' && active !== 'kaiti' ? ` ${kaiNote}` : '';
  $('kai-font-status').textContent = inUse + note;
  $('kai-font-status').className = note ? 'message problem' : 'hint';
  if (passageTab) passageTab.fontChanged();
  if (grammarPanel) grammarPanel.refresh();
}

async function chooseKaiFont(value, asked) {
  settings.kaiFont = value === 'ukai' ? 'ukai' : 'kaiti';
  saveSettings(settings);
  if (settings.kaiFont === 'kaiti') await loadKaiTi(asked);
  renderKaiFont();
}

// ---------------------------------------------------------------------------------------
// Making the PDF
// ---------------------------------------------------------------------------------------

// The PDF is built by the shared worker (pdf-maker.js); this waits for it and shows progress.
async function makePdf() {
  if (sheetProblem()) return;
  $('make-pdf').disabled = true;
  // KaiTi was chosen but not read yet: this click may ask the browser for it.
  await prepareKaiFont();
  pdfBlob = null;
  $('save-pdf').hidden = true;
  $('progress').className = 'message';
  $('progress').textContent = 'Starting…';
  pdfKind = settings.sheetType;
  const blank = settings.sheetType === 'blank';
  pdfName = blank ? blankFileName(blankOptions()) : '';
  try {
    const result = await makePdfInWorker({
      items: blank ? [] : sheetItems(),
      sheetType: settings.sheetType,
      boxSize: settings.boxSize,
      pageLayout: settings.pageLayout,
      // A new random order of the mixed rounds every time the PDF is made.
      practice: practiceOptions(Math.floor(Math.random() * 2 ** 32)),
      sentences: sentenceOptions(),
      blank: blankOptions(),
      // The footer and the PDF title: the list name, or for the blank sheet what it is.
      title: blank ? blankTitle(blankOptions()) : list.name || 'Untitled',
      ...kaiFontMessage(),
    }, text => { $('progress').textContent = text; });
    pdfBlob = new Blob([result.pdf], { type: 'application/pdf' });
    $('progress').textContent = `Done: ${result.pages} page(s) in ${KAI_FONT_NAMES[result.kaiFont] || 'UKai'}. Press “Save PDF”.`;
    $('progress').className = 'message ok';
    $('save-pdf').hidden = false;
  } catch (error) {
    $('progress').textContent = `The PDF could not be made: ${error.message}`;
    $('progress').className = 'message problem';
  }
  $('make-pdf').disabled = false;
}

// What the worker needs to know about the handwriting font: which one, and KaiTi's bytes
// (pdf-maker.js sends them to the worker only once).
function kaiFontMessage() {
  const kaiFont = activeKaiFont();
  return { kaiFont, kaiBytes: kaiFont === 'kaiti' ? kaitiBytes : undefined };
}

// Before a PDF: when KaiTi is chosen but not read yet, this click may ask the browser for it.
async function prepareKaiFont() {
  if (canAskForKaiTi()) {
    await loadKaiTi(true);
    renderKaiFont();
  }
}

function savePdf() {
  if (!pdfBlob) return;
  const kind = pdfKind === 'practice' || pdfKind === 'sentences' ? pdfKind : 'grid';
  const name = pdfKind === 'blank' && pdfName ? pdfName : `${safeFileName(list.name || 'Untitled')}_${kind}.pdf`;
  saveFile(pdfBlob, name).catch(error => {
    $('progress').textContent = `Could not save: ${error.message}`;
    $('progress').className = 'message problem';
  });
}

function saveList() {
  if (!list.entries.length) {
    showMessage('The list is empty.', 'problem');
    return;
  }
  const text = toLessonText(list.name || 'Untitled', list.entries);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  saveFile(blob, `${safeFileName(list.name || 'Untitled')}.txt`).catch(error => {
    showMessage(`Could not save: ${error.message}`, 'problem');
  });
}

// ---------------------------------------------------------------------------------------
// Tabs and settings
// ---------------------------------------------------------------------------------------

// name: 'words' (tab 1), 'sheet' (tab 2) or 'passage' (tab 3)
function showTab(name) {
  for (const tab of ['words', 'sheet', 'passage']) {
    $(`panel-${tab}`).hidden = tab !== name;
    $(`tab-${tab}`).setAttribute('aria-selected', String(tab === name));
  }
  if (name === 'sheet') renderSheetTab();
  window.scrollTo(0, 0);
}

// The most empty rows a word can have with the box size and page layout chosen now.
function maxRows() {
  return gridGeometry(settings.boxSize, settings.pageLayout).maxRows;
}

function setBoxSize(size) {
  settings.boxSize = size;
  fitRows();
}

// "Page layout" on tab 2: classic, 1 cm margins, or 1 cm margins with a pinyin strip
// (layout.js PAGE_LAYOUTS). Used by the grid sheet and the sentence sheet.
function setPageLayout(value) {
  settings.pageLayout = PAGE_LAYOUTS.includes(value) ? value : DEFAULT_PAGE_LAYOUT;
  fitRows();
}

// After a change of box size or page layout: "Page" stays a whole page; numbers above the new
// maximum become the maximum.
function fitRows() {
  const max = maxRows();
  for (const entry of list.entries) {
    if (entry.rows !== 'Page' && entry.rows > max) entry.rows = max;
  }
  if (settings.defaultRows !== 'Page' && settings.defaultRows > max) settings.defaultRows = max;
  saveSettings(settings);
  listChanged();
}

function setDefaultRows() {
  const max = maxRows();
  let n = Math.floor(Number($('default-rows').value));
  if (!Number.isFinite(n) || n < 0) n = 0;
  settings.defaultRows = Math.min(n, max);
  saveSettings(settings);
  renderSheetTab();
}

// ---------------------------------------------------------------------------------------
// Start-up
// ---------------------------------------------------------------------------------------

async function loadText(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return await response.text();
}

function lines(text) {
  return text.split('\n').map(line => line.trim()).filter(Boolean);
}

async function loadData() {
  const files = {
    worksheet: 'worksheet.txt', sentences: 'sentences.txt', worksheetSentences: 'worksheet-sentences.txt',
    addExamples: 'add-examples.txt', addCheckPages: 'add-check-pages.txt', pinyin: 'pinyin-meaning.txt',
    examples: 'examples.txt', pinyinExamples: 'pinyin-examples.txt', addCheckList: 'add-check-list.txt',
    passageWrite: 'passage-write.txt', passageCopy: 'passage-copy.txt', grammar: 'grammar.txt',
  };
  const [commonText, fontText, ...texts] = await Promise.all([
    loadText('data/common3500.txt'),
    loadText('data/font-chars.txt'),
    ...Object.values(files).map(file => loadText(`prompts/${file}`)),
  ]);
  common = new Set(lines(commonText));
  fontChars = new Set(lines(fontText));
  Object.keys(files).forEach((key, i) => { promptFiles[key] = texts[i]; });
  promptFiles.loaded = true;
}

function wireUp() {
  $('tab-words').addEventListener('click', () => showTab('words'));
  $('tab-sheet').addEventListener('click', () => showTab('sheet'));
  $('tab-passage').addEventListener('click', () => showTab('passage'));
  $('to-sheet').addEventListener('click', () => showTab('sheet'));
  $('read-paste').addEventListener('click', readPasted);
  $('open-file').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', event => {
    const file = event.target.files[0];
    event.target.value = '';      // so the same file can be opened again
    if (file) openFile(file);
  });
  for (const radio of document.querySelectorAll('input[name="ask-source"]')) {
    radio.addEventListener('change', () => askChoose(radio.value));
  }
  for (const box of ASK_BOXES) {
    $(`ask-${box}`).addEventListener('change', event => askTick(box, event.target.checked));
  }
  $('ask-copy').addEventListener('click', copyAsk);
  $('passage-level').addEventListener('change', () => {
    settings.passageLevel = Number($('passage-level').value) || 1;
    saveSettings(settings);
  });
  $('passage-length').addEventListener('change', () => {
    settings.passageLength = Number($('passage-length').value) || 150;
    saveSettings(settings);
  });
  $('passage-topic').addEventListener('input', () => {
    settings.passageTopic = $('passage-topic').value;
    saveSettings(settings);
  });
  $('select-prompt').addEventListener('click', () => {
    $('prompt-text').focus();
    $('prompt-text').select();
  });
  $('list-name').addEventListener('input', event => {
    list.name = event.target.value;
    save();
  });
  $('list').addEventListener('click', onListClick);
  $('list').addEventListener('change', onListChange);
  $('list').addEventListener('submit', onEditSubmit);
  $('add-form').addEventListener('submit', addWord);
  $('save-list').addEventListener('click', saveList);
  $('split-all').addEventListener('click', splitAll);
  $('example-level').addEventListener('change', () => {
    settings.exampleLevel = Number($('example-level').value) || 1;
    saveSettings(settings);
    renderAsk();
  });
  $('example-count').addEventListener('change', () => {
    settings.exampleCount = Math.min(MOST_EXAMPLES, Math.max(1, Number($('example-count').value) || 1));
    saveSettings(settings);
    renderAsk();
  });
  $('print-examples-apply').addEventListener('click', applyPrintExamples);
  for (let k = 1; k <= 3; k++) $(`print-example-${k}`).addEventListener('change', () => { $('print-examples-message').textContent = ''; });
  $('example-lines').addEventListener('change', () => {
    const value = $('example-lines').value;
    settings.exampleLengthMode = value === 'each' ? 'each' : 'same';
    if (value !== 'each') settings.exampleLines = value === '2' ? 2 : 1;
    saveSettings(settings);
    listChanged();   // the check screen shows which sentences no longer fit
  });
  for (let k = 0; k < 3; k++) {
    $(`example-length-${k + 1}`).addEventListener('change', () => {
      const lengths = cleanLengths(settings.exampleLengths);
      lengths[k] = $(`example-length-${k + 1}`).value;
      settings.exampleLengths = cleanLengths(lengths);
      saveSettings(settings);
      listChanged();
    });
  }
  $('clear-list').addEventListener('click', () => {
    if (list.entries.length && !window.confirm('Remove all words from the list?')) return;
    list = { name: '', entries: [], notices: [] };
    listChanged();
  });
  for (const radio of document.querySelectorAll('input[name="box-size"]')) {
    radio.addEventListener('change', () => setBoxSize(radio.value));
  }
  for (const radio of document.querySelectorAll('input[name="page-layout"]')) {
    radio.addEventListener('change', () => setPageLayout(radio.value));
  }
  for (const radio of document.querySelectorAll('input[name="sheet-type"]')) {
    radio.addEventListener('change', () => {
      settings.sheetType = radio.value;
      saveSettings(settings);
      listChanged();
    });
  }
  for (const radio of document.querySelectorAll('input[name="practice-box"]')) {
    radio.addEventListener('change', () => {
      settings.practiceBox = Number(radio.value);
      saveSettings(settings);
      listChanged();
    });
  }
  $('rounds').addEventListener('change', () => {
    let n = Math.floor(Number($('rounds').value));
    if (!Number.isFinite(n)) n = 3;
    settings.rounds = Math.min(5, Math.max(1, n));
    saveSettings(settings);
    listChanged();
  });
  for (const radio of document.querySelectorAll('input[name="sentence-box"]')) {
    radio.addEventListener('change', () => {
      settings.sentenceBox = Number(radio.value);
      saveSettings(settings);
      listChanged();
    });
  }
  for (const radio of document.querySelectorAll('input[name="blank-box"]')) {
    radio.addEventListener('change', () => {
      settings.blankBox = blankBoxOf(radio.value);
      saveSettings(settings);
      listChanged();
    });
  }
  for (const radio of document.querySelectorAll('input[name="blank-guide"]')) {
    radio.addEventListener('change', () => {
      settings.blankGuide = blankGuideOf(radio.value);
      saveSettings(settings);
      listChanged();
    });
  }
  $('blank-pages').addEventListener('change', () => {
    settings.blankPages = clampPages($('blank-pages').value);
    saveSettings(settings);
    listChanged();
  });
  $('sentence-copies').addEventListener('change', () => {
    settings.sentenceCopies = clampCopies($('sentence-copies').value);
    saveSettings(settings);
    listChanged();
  });
  $('default-rows').addEventListener('change', setDefaultRows);
  $('rows-all').addEventListener('click', () => {
    setDefaultRows();
    for (const entry of list.entries) entry.rows = settings.defaultRows;
    listChanged();
  });
  for (const radio of document.querySelectorAll('input[name="kai-font"]')) {
    radio.addEventListener('change', () => chooseKaiFont(radio.value, true));
  }
  $('allow-kaiti').addEventListener('click', () => chooseKaiFont('kaiti', true));
  $('make-pdf').addEventListener('click', makePdf);
  $('save-pdf').addEventListener('click', savePdf);
}

// Tab 1: the 16 parts of speech: the Chinese term with its pinyin under it, the English and
// the abbreviation (a key to the labels).
function renderPartOfSpeechKey() {
  $('pos-table').replaceChildren(...PARTS_OF_SPEECH.map(pos => el('tr', {},
    el('td', {}, el('span', { class: 'term', lang: 'zh' }, pos.zh), el('span', { class: 'pinyin' }, pos.pinyin)),
    el('td', {}, pos.en), el('td', {}, pos.abbr))));
}

async function start() {
  wireUp();
  renderPartOfSpeechKey();
  renderKaiFont();
  // Reads KaiTi without asking when the owner allowed it before.
  if (settings.kaiFont === 'kaiti') loadKaiTi(false).then(renderKaiFont);
  render();
  try {
    await loadData();
    render();
  } catch (error) {
    showMessage(`Some app files did not load (${error.message}). Connect to the internet once and reload.`, 'problem');
  }
  // Tab 3 gets the same settings object (two copies would overwrite each other's keys), the
  // character lists and the handwriting font in use. Its prompts are in Ask an AI.
  grammarPanel = initGrammarPanel({
    fontChars,
    kaiFont: { active: activeKaiFont, message: kaiFontMessage, prepare: prepareKaiFont },
  });
  passageTab = initPassageTab({
    settings, fontChars, common,
    kaiFont: { active: activeKaiFont, message: kaiFontMessage, prepare: prepareKaiFont },
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

start();
