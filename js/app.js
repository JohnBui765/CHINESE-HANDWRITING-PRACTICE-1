// The screen: tabs, the check list, buttons. Only this file touches the page.
// Reading text is in extract.js / readers.js; the PDF is built by sheet-worker.js.

import {
  readText, compareReplies, countSyllables, toLessonText, safeFileName, boxText, chineseChars, splitArrow, PUNCTUATION,
  EXAMPLE_MAX_BOXES, SHORT_EXAMPLE_BOXES, MOST_EXAMPLES, isSentence, examplesOf, partOfSpeechFlags,
} from './extract.js';
import {
  PARTS_OF_SPEECH, MOST_PARTS_OF_SPEECH, NO_PART_OF_SPEECH, partOfSpeechLabel, partsOfSpeechOf,
} from './parts-of-speech.js';
import { readFile } from './readers.js';
import { layoutSheet, emptyRows, modelLines, tooLongForPage, exampleUnderline, exampleRows, SIZES } from './layout.js';
import { layoutPractice, practiceTooLong } from './practice.js';
import {
  sentenceItems, layoutSentences, sentenceTooLong, clampCopies, ONE_LINE_BOXES, sentenceColumns, askedLength, mostBoxes,
  fitProblem, dropUnfitExamples,
} from './sentence-sheet.js';
import { loadSettings, saveSettings, loadCurrent, saveCurrent, saveFile, copyText as copyToClipboard } from './store.js';
import { makePdf as makePdfInWorker } from './pdf-maker.js';
import { initPassageTab } from './passage-tab.js';
import { KAI_FONT_NAMES, canReadComputerFonts, computerFontPermission, readKaiTi } from './kai-font.js';
import {
  splitEntries, canSplit, unsplit, deleteEntry, moveEntry, repeatFlags, printedEntries, partIndexes, groupEnd,
  allInList, fillIn, pinyinPrompt, isPinyinPromptExample, examplePrompt, isExamplePromptExample, dropLongExamples,
  pinyinFits, sentencePinyinFits, upgradeEntries,
} from './listedit.js';

// ---------------------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------------------

const settings = loadSettings();
// The current list. Each entry is an Entry from extract.js plus rows (a number or "Page").
let list = loadCurrent() || { name: '', entries: [], notices: [] };
// A list kept by an older version: its example sentences move to the `examples` lists.
list.entries = upgradeEntries(list.entries);
let editing = -1;        // index of the word being edited, or -1
let pdfBlob = null;      // the last PDF built
let pdfKind = 'grid';    // its sheet type, for the file name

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
let promptText = '';         // the AI prompt for words (+ characters)
let sentencePromptText = ''; // the AI prompt for sentences (+ chunks)
let pinyinPromptText = '';   // the AI prompt for pinyin and meanings
let examplePromptText = '';  // the AI prompt for example sentences (the app fills in the numbers)
const passagePrompts = { write: '', copy: '' };   // tab 3's two prompts
let passageTab = null;       // tab 3 (passage-tab.js), once it is started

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
    warnings.push(`The pinyin of ${entry.splitFrom} could not be split: add it with Edit or “Copy AI prompt: pinyin, part of speech & meaning”`);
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
  sentences.forEach((sentence, k) => checkExample(entry, sentence, k, sentences.length, warnings, errors));
  if (settings.sheetType === 'practice') {
    // Missing pinyin or meaning never blocks printing; the spot is just left empty.
    if (!entry.pinyin) warnings.push('No pinyin: left empty on the practice sheet');
    if (!entry.meaning) warnings.push('No meaning: left empty on the practice sheet');
    if (practiceTooLong(entry.word, settings.practiceBox)) errors.push('Too long for one page: split it with Edit');
  } else if (settings.sheetType === 'sentences') {
    // The sentence sheet prints the list's sentences (words only as the phrase above one).
    if (isSentence(entry.word)) checkSentence(entry.word, warnings, errors);
  } else if (tooLongForPage(entry.word, settings.boxSize, exampleRows(exampleItem(entry), settings.boxSize))) {
    errors.push('Too long for one page: split it with Edit');
  }
  return { warnings, errors };
}

// What the grid sheet (layout.js) knows of an entry's example sentences: the first one, which
// is printed under its word on the large-box sheet when it is short.
function exampleItem(entry) {
  const first = examplesOf(entry)[0];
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
  if (sentenceTooLong(text, settings.sentenceBox)) {
    errors.push('Too long for one page: split it with Edit');
  } else if (boxes > EXAMPLE_MAX_BOXES) {
    warnings.push(`Long sentence (${boxes} boxes): its pinyin and English print small on the sentence sheet`);
  }
}

// The checks of one example sentence (number k + 1 of `total`). Every sentence is printed on the
// sentence sheet; the first one is also printed under its word on the large-box sheet when it is
// short (12 boxes or fewer). Only where it is printed can a problem with it block printing;
// elsewhere the same problem is a warning. With several sentences, each message says which one.
function checkExample(entry, sentence, k, total, warnings, errors) {
  const text = sentence.text;
  const chars = chineseChars(text);
  const boxes = [...text].length;
  const label = total > 1 ? `Sentence ${k + 1}: ` : '';
  const onSentenceSheet = settings.sheetType === 'sentences';
  const printed = onSentenceSheet ||
    (settings.sheetType === 'grid' && settings.boxSize === 'large' && k === 0 && boxes <= SHORT_EXAMPLE_BOXES);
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
  const lines = modelLines(entry.word, settings.boxSize);
  const extra = exampleRows(exampleItem(entry), settings.boxSize);   // the example sentence's row (large boxes)
  const box = el('div', { class: 'rows', role: 'group', 'aria-label': 'Empty rows' }, el('span', {}, 'Rows:'));
  for (const choice of [1, 3, 6, 'Page']) {
    box.append(el('button', {
      type: 'button', 'data-action': 'rows', 'data-index': index, 'data-rows': choice,
      'aria-pressed': String(entry.rows === choice),
    }, String(choice)));
  }
  box.append(el('input', {
    type: 'number', min: 0, max: emptyRows('Page', settings.boxSize, lines, extra), inputmode: 'numeric',
    'aria-label': 'Number of empty rows', 'data-action': 'rows-number', 'data-index': index,
    value: emptyRows(entry.rows, settings.boxSize, lines, extra),
  }));
  return box;
}

// "nǐ → ní": the pinyin, and the pinyin as said when it differs.
function pinyinText(entry) {
  return entry.said ? `${entry.pinyin} → ${entry.said}` : entry.pinyin;
}

// One example sentence on the check screen (number k + 1 of `total`), with its word underlined
// as on the sheet.
function exampleView(entry, sentence, k, total) {
  const text = sentence.text;
  const where = exampleUnderline({ word: entry.word, example: text });
  const shown = where
    ? [text.slice(0, where.start), el('u', {}, text.slice(where.start, where.end)), text.slice(where.end)]
    : [text];
  // Only the first sentence is printed under its word on the large-box sheet, and only when it
  // has 12 boxes or fewer.
  const boxes = [...text].length;
  return el('div', { class: 'example' },
    total > 1 ? `${k + 1}. ` : null,
    el('span', { class: 'example-zh', lang: 'zh' }, ...shown),
    sentence.pinyin ? ` ${sentence.pinyin}` : null,
    sentence.meaning ? ` - ${sentence.meaning}` : null,
    k === 0 && boxes > SHORT_EXAMPLE_BOXES
      ? el('span', { class: 'example-long' }, ` · ${boxes} boxes: printed on the sentence sheet only`) : null);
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
      ...examplesOf(entry).map((sentence, k, all) => exampleView(entry, sentence, k, all.length))),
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
  $('notices').replaceChildren(...notices.map(text => el('p', { class: 'notice' }, text)));
  renderSheetTab();
}

function renderSheetTab() {
  const practice = settings.sheetType === 'practice';
  const sentences = settings.sheetType === 'sentences';
  for (const radio of document.querySelectorAll('input[name="sheet-type"]')) {
    radio.checked = radio.value === settings.sheetType;
  }
  for (const radio of document.querySelectorAll('input[name="box-size"]')) {
    radio.checked = radio.value === settings.boxSize;
  }
  for (const radio of document.querySelectorAll('input[name="practice-box"]')) {
    radio.checked = Number(radio.value) === settings.practiceBox;
  }
  for (const radio of document.querySelectorAll('input[name="sentence-box"]')) {
    radio.checked = Number(radio.value) === settings.sentenceBox;
  }
  for (const radio of document.querySelectorAll('input[name="example-lines"]')) {
    radio.checked = Number(radio.value) === settings.exampleLines;
  }
  $('example-count').value = String(settings.exampleCount);
  $('example-level').value = String(settings.exampleLevel);
  $('example-settings').textContent = exampleSettingsText();
  $('grid-options').hidden = practice || sentences;
  $('practice-options').hidden = !practice;
  $('sentence-options').hidden = !sentences;
  $('example-note').textContent = exampleNote();
  $('default-rows').value = settings.defaultRows;
  $('default-rows').max = SIZES[settings.boxSize].maxRows;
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
    else pages = layoutSheet(items, settings.boxSize).pages.length;
    summary.textContent = `“${list.name || 'Untitled'}”: ${items.length} ${sentences ? 'sentence' : 'word'}(s) on ${pages} page(s).`;
  }
  $('make-pdf').disabled = Boolean(problem);
}

// Why the PDF cannot be made now, or ''.
function sheetProblem() {
  if (!list.entries.length) return 'The list is empty. Add words on tab 1 first.';
  const errors = errorCount();
  if (errors) return `${errors} word(s) have a red error. Fix them on tab 1 before making the PDF.`;
  if (settings.sheetType === 'sentences') {
    const items = sentenceItems(list.entries);
    if (!items.length) {
      return 'There are no sentences in the list yet. On tab 1, “Copy AI prompt: example sentences” asks an AI ' +
        'for a sentence for each word.';
    }
    // The sheet also prints the sentences of grey repeats, whose rows show no errors.
    const missing = [...new Set(items.flatMap(item => [...item.text]).filter(ch => !PUNCTUATION.includes(ch) && !fontChars.has(ch)))];
    if (missing.length && fontChars.size) {
      return `A sentence has characters that are not in the app's fonts: ${missing.join(' ')}. Fix it with Edit on tab 1.`;
    }
  }
  return '';
}

// What "Copy AI prompt: example sentences" asks for, from the sentence sheet's settings.
function exampleSettingsText() {
  const { min, max } = askedLength(settings.sentenceBox, settings.exampleLines);
  return `It asks for ${settings.exampleCount} sentence(s) per phrase at HSK ${settings.exampleLevel}, ${min}–${max} boxes ` +
    `long (to fit ${settings.sentenceBox} mm boxes on ${linesText(settings.exampleLines)}). Change this on tab 2 under ` +
    'Sentence sheet.';
}

// Tab 2: where the example sentences are printed. A word's first sentence, when short (12 boxes
// or fewer), is printed under it on the large-box sheet; every sentence is on the sentence sheet.
function exampleNote() {
  const withExample = printedEntries(list.entries).filter(entry => examplesOf(entry).length);
  if (!withExample.length || settings.sheetType === 'sentences') return '';
  if (settings.sheetType === 'grid' && settings.boxSize === 'large') {
    const long = withExample.filter(entry => [...examplesOf(entry)[0].text].length > SHORT_EXAMPLE_BOXES).length;
    return long ? `${long} example sentence(s) have more than ${SHORT_EXAMPLE_BOXES} boxes: they are not printed under ` +
      'their word. The sentence sheet prints them.' : '';
  }
  return `${withExample.length} word(s) have example sentences: they are printed on the sentence sheet, and the first ` +
    `one under its word on the grid sheet with large boxes (up to ${SHORT_EXAMPLE_BOXES} boxes).`;
}

// Sentence sheet: the words without a sentence are not on it.
function renderNoSentence() {
  const box = $('no-sentence');
  box.replaceChildren();
  if (settings.sheetType !== 'sentences') return;
  const words = printedEntries(list.entries)
    .filter(entry => !(entry.depth > 0) && !isSentence(entry.word) && !examplesOf(entry).length)
    .map(entry => entry.word);
  if (!words.length) return;
  box.append(
    el('p', { class: 'notice' }, `No sentence (${words.length}): ${words.join(', ')}`),
    el('p', { class: 'hint' }, 'These words are not on the sentence sheet. “Copy AI prompt: example sentences” ' +
      'below asks an AI for sentences for them.'));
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
    el('p', { class: 'hint' }, 'They print without one. \u201cCopy AI prompt: pinyin, part of speech & meaning\u201d ' +
      'on tab 1 asks an AI for them (set phrases such as 你好 get \u201cnone\u201d); Edit sets one by hand.'));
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
  return { box: settings.sentenceBox, copies: settings.sentenceCopies };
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
  // A reply to "Copy AI prompt: pinyin, part of speech & meaning" or "… example sentences" (lines without page
  // numbers): every pasted line with pinyin, a meaning or an example sentence is a word already
  // in the list, so it fills in what is missing instead of replacing the list. An answer with
  // page numbers is always a new list.
  if (!second && (isPinyinPromptExample(entries, list.entries) || isExamplePromptExample(entries, list.entries))) {
    showMessage('This reply only repeats the example from the prompt. Paste the AI\u2019s real answer.', 'problem');
    return;
  }
  const filling = !second && !result.isReply && allInList(list.entries, entries);
  // Example sentences longer than 30 boxes are not taken in: their pinyin and English would print
  // too small. The word stays without one, so the example sentences prompt asks for it again.
  const long = dropLongExamples(entries);
  entries = long.entries;
  const again = ': press \u201cCopy AI prompt: example sentences\u201d again to get new ones.';
  let longNote = long.count
    ? ` ${long.count} example sentence(s) had more than ${EXAMPLE_MAX_BOXES} boxes and were not added (${long.dropped.join(', ')})${again}`
    : '';
  if (filling) {
    // A reply to the example sentences prompt: a sentence that does not fit the sentence sheet's
    // box size and lines is not taken in either, so the prompt asks for a new one.
    const unfit = dropUnfitExamples(entries, settings.sentenceBox, settings.exampleLines);
    entries = unfit.entries;
    if (unfit.count) {
      longNote += ` ${unfit.count} example sentence(s) did not fit ${settings.sentenceBox} mm boxes on ` +
        `${linesText(settings.exampleLines)} and were not added (${unfit.dropped.join(', ')})${again}`;
    }
    const filled = fillIn(list.entries, entries, settings.exampleCount);
    if (!filled.updated) {
      if (longNote) {
        showMessage(`Nothing was added.${longNote}`, 'problem');
      } else {
        showMessage('Nothing to fill in: these words are already in your list with their pinyin, part of speech, ' +
          'meaning and example sentences. (To read this text as a new list instead, press “Clear list” first.)', 'ok');
      }
      return;
    }
    list.entries = filled.entries;
    list.notices = list.notices.filter(notice => !notice.startsWith('Split '));
    editing = -1;
    const done = [];
    if (filled.filled) done.push(`Filled in the pinyin, part of speech or meaning of ${filled.filled} word(s) in your list.`);
    if (filled.examples) done.push(`Added ${filled.sentences} example sentence(s) to ${filled.examples} word(s) in your list.`);
    if (filled.completed) done.push(`Added the missing pinyin or English to ${filled.completed} example sentence(s).`);
    showMessage(`${done.join(' ')}${longNote} (To start a new list instead, press “Clear list” first.)`, 'ok');
    listChanged();
    return;
  }
  if (list.entries.length && !window.confirm(`Replace the current list (${list.entries.length} words)?`)) return;
  if (result.removed) notices.push(`${result.removed} repeated word(s) were removed.`);
  if (result.total !== null && result.total !== undefined && result.total !== result.lines) {
    notices.push(`The AI wrote “total: ${result.total}” but the reply has ${result.lines} word line(s). A word may be missing.`);
  }
  list = {
    name: result.name,
    entries: entries.map(entry => ({ ...entry, splitFrom: '', again: false, rows: settings.defaultRows })),
    notices,
  };
  editing = -1;
  const words = entries.filter(entry => !(entry.depth > 0)).length;
  const parts = entries.length - words;
  showMessage(`Read ${words} word(s)${parts ? ` with ${parts} line(s) under them` : ''}.${longNote}`, 'ok');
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
      showMessage('This PDF is a picture, there is no text inside. Use “Copy AI prompt”, then paste the AI’s reply here.', 'problem');
      return;
    }
    useResult(readText(read.text, read.name));
  } catch (error) {
    showMessage(`Could not read ${file.name}: ${error.message}`, 'problem');
  }
}

// Copies text to the clipboard (store.js). If copying is not allowed, the text is shown in
// the box on tab 1 (the button may be on tab 2).
function copyText(text, onCopied) {
  copyToClipboard(text, $('prompt-box'), onCopied, () => {
    if ($('panel-words').hidden) showTab('words');
  });
}

// The two prompts for worksheets: words with their characters, or sentences with their chunks.
function copyPrompt(text) {
  if (!text) {
    showMessage('The prompt is not loaded yet. Try again in a moment.', 'problem');
    return;
  }
  copyText(text,
    () => showMessage('AI prompt copied. Paste it into ChatGPT, Gemini or Claude with your worksheet.', 'ok'));
}

// The prompt that asks an AI for the pinyin, part of speech and meaning of the words that need
// them (split characters, words without pinyin, part of speech or meaning), with those words
// added at the end.
function copyPinyinPrompt() {
  if (!pinyinPromptText) {
    listMessage('The prompt is not loaded yet. Try again in a moment.', 'problem');
    return;
  }
  const text = pinyinPrompt(pinyinPromptText, list.entries);
  if (!text) {
    listMessage('Every word already has its own pinyin, part of speech and meaning.', 'ok');
    return;
  }
  copyText(text, () => listMessage(
    'Prompt copied, with the words that need pinyin, a part of speech or a meaning. Paste it into an AI chat, then paste ' +
    'the AI\u2019s reply into the box at the top and press \u201cRead text\u201d: it fills in your list.', 'ok'));
}

// The prompt that asks an AI for example sentences: as many per word as the setting says (only
// the ones each word still needs), at the chosen HSK level, each long enough to fill the chosen
// lines of the sentence sheet's boxes but never longer. `show` puts the message on the tab the
// button is on.
function copyExamplePrompt(show) {
  if (!examplePromptText) {
    show('The prompt is not loaded yet. Try again in a moment.', 'problem');
    return;
  }
  const box = settings.sentenceBox;
  const lines = settings.exampleLines;
  const { min, max } = askedLength(box, lines);
  const text = examplePrompt(examplePromptText, list.entries, settings.exampleCount, {
    LEVEL: `HSK ${settings.exampleLevel}`, MIN: min, MAX: max, LIMIT: mostBoxes(box, lines), ROW: sentenceColumns(box),
    WORDS: lines === 2 ? 20 : 10,
  });
  if (!text) {
    const words = list.entries.some(entry => !(entry.depth > 0) && !isSentence(entry.word));
    show(!list.entries.length ? 'The list is empty.'
      : words ? `Every word already has ${settings.exampleCount} example sentence(s).`
      : 'There is no word to ask about: sentences (and the lines under them) get no example sentence.', 'ok');
    return;
  }
  copyText(text, () => show(
    `Prompt copied: ${settings.exampleCount} sentence(s) per phrase, HSK ${settings.exampleLevel}, ${min}\u2013${max} boxes ` +
    `(for ${box} mm boxes on ${linesText(lines)}), for the words that still need sentences. Paste it into an AI chat, ` +
    'then paste the AI\u2019s reply into the box at the top of tab 1 and press \u201cRead text\u201d: it fills in your list.', 'ok'));
}

// The message line under the button on tab 2.
function sentenceMessage(text, kind = '') {
  const box = $('sentence-message');
  box.textContent = text;
  box.className = 'message ' + kind;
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
    default:
      return;
  }
  listChanged();
}

function onListChange(event) {
  const input = event.target;
  if (input.dataset.action !== 'rows-number') return;
  const index = Number(input.dataset.index);
  const entry = list.entries[index];
  const max = emptyRows('Page', settings.boxSize, modelLines(entry.word, settings.boxSize), exampleRows(exampleItem(entry), settings.boxSize));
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
    'needs checking and meanings may be empty: \u201cCopy AI prompt: pinyin, part of speech & meaning\u201d fills them in.';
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
        'Shorten it, or empty the box and use \u201cCopy AI prompt: example sentences\u201d.');
      return;
    }
    if (!text || examples.some(sentence => sentence.text === text)) continue;
    examples.push({
      text, pinyin: oneLine(form.elements[`examplePinyin${k}`].value), meaning: oneLine(form.elements[`exampleMeaning${k}`].value),
      unsure: false,   // the owner has checked it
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
  try {
    const result = await makePdfInWorker({
      items: sheetItems(),
      sheetType: settings.sheetType,
      boxSize: settings.boxSize,
      // A new random order of the mixed rounds every time the PDF is made.
      practice: practiceOptions(Math.floor(Math.random() * 2 ** 32)),
      sentences: sentenceOptions(),
      title: list.name || 'Untitled',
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
  const name = `${safeFileName(list.name || 'Untitled')}_${kind}.pdf`;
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

function setBoxSize(size) {
  settings.boxSize = size;
  // "Page" stays a whole page; numbers above the new maximum become the maximum.
  const max = SIZES[size].maxRows;
  for (const entry of list.entries) {
    if (entry.rows !== 'Page' && entry.rows > max) entry.rows = max;
  }
  if (settings.defaultRows !== 'Page' && settings.defaultRows > max) settings.defaultRows = max;
  saveSettings(settings);
  listChanged();
}

function setDefaultRows() {
  const max = SIZES[settings.boxSize].maxRows;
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
  const [commonText, fontText, prompt, sentencePrompt, pinyinPromptFile, examplesPromptFile, passageWrite, passageCopy] = await Promise.all([
    loadText('data/common3500.txt'),
    loadText('data/font-chars.txt'),
    loadText('prompts/worksheet.txt'),
    loadText('prompts/sentences.txt'),
    loadText('prompts/pinyin-meaning.txt'),
    loadText('prompts/examples.txt'),
    loadText('prompts/passage-write.txt'),
    loadText('prompts/passage-copy.txt'),
  ]);
  common = new Set(lines(commonText));
  fontChars = new Set(lines(fontText));
  promptText = prompt;
  sentencePromptText = sentencePrompt;
  pinyinPromptText = pinyinPromptFile;
  examplePromptText = examplesPromptFile;
  passagePrompts.write = passageWrite;
  passagePrompts.copy = passageCopy;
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
  $('copy-prompt').addEventListener('click', () => copyPrompt(promptText));
  $('copy-sentence-prompt').addEventListener('click', () => copyPrompt(sentencePromptText));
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
  $('copy-pinyin-prompt').addEventListener('click', copyPinyinPrompt);
  // The same button on both tabs; its message shows on the tab it is on.
  $('copy-example-prompt').addEventListener('click', () => copyExamplePrompt(listMessage));
  $('copy-example-prompt-2').addEventListener('click', () => copyExamplePrompt(sentenceMessage));
  $('example-level').addEventListener('change', () => {
    settings.exampleLevel = Number($('example-level').value) || 1;
    saveSettings(settings);
    renderSheetTab();
  });
  $('example-count').addEventListener('change', () => {
    settings.exampleCount = Math.min(MOST_EXAMPLES, Math.max(1, Number($('example-count').value) || 1));
    saveSettings(settings);
    renderSheetTab();
  });
  for (const radio of document.querySelectorAll('input[name="example-lines"]')) {
    radio.addEventListener('change', () => {
      settings.exampleLines = radio.value === '2' ? 2 : 1;
      saveSettings(settings);
      listChanged();   // the check screen shows which sentences no longer fit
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
  // character lists, the prompts and the handwriting font in use.
  passageTab = initPassageTab({
    settings, fontChars, common, prompts: passagePrompts,
    kaiFont: { active: activeKaiFont, message: kaiFontMessage, prepare: prepareKaiFont },
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { scope: './' }).catch(() => {});
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
}

start();
