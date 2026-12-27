// Ask an AI: the one area above the tabs with every prompt option (index.html, app.js).
// This file decides which boxes can be ticked together and builds the prompt from the
// prompt files in prompts/. No browser APIs, so Node can test it.
//
// The rules (the owner's decisions, December 2026):
// - One box per prompt; nothing is merged into a new choice. Ticking more boxes adds those
//   prompts' own rules; a part they share (the part-of-speech table, the tone rules, the format
//   block) is written once.
// - One box alone is today's prompt file, word for word.
// - What the owner sends with the prompt picks the boxes: "My pages" (a worksheet or textbook),
//   "My list" (the app adds the words of the list) or "Nothing" (the AI writes a passage).
// - The boxes for the Words tab and the boxes for the Passage tab never mix: the Words tab's
//   pinyin is "as said" (ní hǎo), the Passage tab's is textbook pinyin (nǐ hǎo).

// The boxes, in the order they are shown.
//   words     Words: part of speech, pinyin, meaning, characters   prompts/worksheet.txt
//   check     Check the part of speech and meaning already there    prompts/add-check-*.txt
//   examples  Example sentences                                     prompts/examples.txt
//   sentences Sentences of the text, with chunks                    prompts/sentences.txt
//   fill      Fill in missing part of speech, pinyin, meaning       prompts/pinyin-meaning.txt
//   copyText  Copy the text onto 稿纸                                prompts/passage-copy.txt
//   write     Write a passage                                       prompts/passage-write.txt
//   grammar   Sum up a grammar chat (the Grammar sheet, tab 2)      prompts/grammar.txt
export const ASK_BOXES = ['words', 'check', 'examples', 'sentences', 'fill', 'copyText', 'write', 'grammar'];
export const ASK_SOURCES = ['pages', 'list', 'nothing'];

// The boxes that each source can use.
const SOURCE_BOXES = {
  pages: ['words', 'check', 'examples', 'sentences', 'copyText'],
  list: ['fill', 'check', 'examples'],
  nothing: ['write', 'grammar'],
};

// The boxes that are ticked when the app opens, and when the source changes: part of speech
// and example sentences first.
export function defaultTicks(source) {
  const ticks = Object.fromEntries(ASK_BOXES.map(box => [box, false]));
  if (source === 'list') Object.assign(ticks, { fill: true, check: true, examples: true });
  else if (source === 'nothing') ticks.write = true;
  else Object.assign(ticks, { words: true, check: true, examples: true });
  return ticks;
}

// Whether each box can be ticked now, and why not: { box: { enabled, why } }.
export function askAvailable(source, ticks) {
  const available = {};
  for (const box of ASK_BOXES) {
    let why = '';
    if (!SOURCE_BOXES[source].includes(box)) {
      why = box === 'fill' ? 'Fills in your list: choose My list'
        : box === 'write' ? 'Needs nothing sent: choose Nothing'
        : box === 'grammar' ? 'Sums up your chat: choose Nothing'
        : box === 'copyText' || box === 'words' || box === 'sentences' ? 'Reads your pages: choose My pages'
        : 'Choose My pages or My list';
    } else if (source === 'pages' && (box === 'check' || box === 'examples') && !ticks.words) {
      why = 'Tick Words first';
    } else if (source === 'list' && box === 'check' && !ticks.fill) {
      why = 'Tick Fill in first';
    }
    available[box] = { enabled: !why, why };
  }
  return available;
}

// Ticks or unticks a box and keeps the other boxes consistent. Returns new ticks.
export function tickBox(source, ticks, box, on) {
  const next = { ...ticks, [box]: Boolean(on) };
  if (on && box === 'copyText') {
    // The Passage tab's prompt: the Words tab's boxes go.
    for (const other of ['words', 'check', 'examples', 'sentences']) next[other] = false;
  }
  if (on && ['words', 'check', 'examples', 'sentences'].includes(box)) next.copyText = false;
  // A passage and a grammar summary are different replies: one at a time.
  if (on && box === 'grammar') next.write = false;
  if (on && box === 'write') next.grammar = false;
  if (source === 'pages' && !next.words) {
    next.check = false;
    next.examples = false;
  }
  if (source === 'list' && !next.fill) next.check = false;
  // Only the boxes of this source stay ticked.
  for (const other of ASK_BOXES) if (!SOURCE_BOXES[source].includes(other)) next[other] = false;
  return next;
}

// Where the reply goes: 'words' (tab 1), 'passage' (tab 3), 'grammar' (tab 2, Grammar sheet),
// or '' when nothing is ticked.
export function askTarget(source, ticks) {
  if (source === 'nothing') return ticks.write ? 'passage' : ticks.grammar ? 'grammar' : '';
  if (source === 'pages' && ticks.copyText) return 'passage';
  if (source === 'pages') return ticks.words || ticks.sentences ? 'words' : '';
  return ticks.fill || ticks.examples ? 'words' : '';
}

// ---------------------------------------------------------------------------------------
// Building a prompt
// ---------------------------------------------------------------------------------------

// The parts of an addition file (prompts/add-*.txt): "@@ name" starts a part; the text
// before the first part explains the file and is not used. Returns { name: text }.
export function readAddition(text) {
  const parts = {};
  let name = null;
  let lines = [];
  const finish = () => {
    if (name !== null) parts[name] = lines.join('\n').replace(/\n+$/, '');
  };
  for (const line of String(text ?? '').replace(/\r\n?/g, '\n').split('\n')) {
    const match = line.match(/^@@\s*(\S+)\s*$/);
    if (match) {
      finish();
      name = match[1];
      lines = [];
    } else if (name !== null) {
      lines.push(line);
    }
  }
  finish();
  return parts;
}

// A prompt file's text, cut into lines without a last empty line.
function linesOf(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n').replace(/\n+$/, '').split('\n');
}

class PromptPieceError extends Error {}

function need(found, what) {
  if (found < 0) throw new PromptPieceError(`The prompt has no ${what}`);
  return found;
}

// The index of the first line that starts a section with this heading.
function headingAt(lines, test) {
  return lines.findIndex(line => test(line));
}

// The index of the empty line that ends the section starting at `start` (or the end).
function sectionEnd(lines, start) {
  const end = lines.findIndex((line, i) => i > start && line.trim() === '');
  return end < 0 ? lines.length : end;
}

// Adds a new section (and an empty line) before the first "TONE CHANGES" section.
function insertSection(lines, block) {
  const at = need(headingAt(lines, line => /^TONE CHANGES/.test(line)), 'TONE CHANGES section');
  lines.splice(at, 0, ...linesOf(block), '');
}

// Adds lines to the OUTPUT section: before its "- Last line" point when it has one, else at
// its end.
function addToOutput(lines, block) {
  const start = need(headingAt(lines, line => /^OUTPUT\b/.test(line)), 'OUTPUT section');
  const end = sectionEnd(lines, start);
  const last = lines.findIndex((line, i) => i > start && i < end && line.startsWith('- Last line'));
  lines.splice(last >= 0 ? last : end, 0, ...linesOf(block));
}

// Adds lines to the end of the CHECK section; a prompt without one gets one before its
// format example.
function addToCheck(lines, block) {
  let start = headingAt(lines, line => /^CHECK\b/.test(line));
  if (start < 0) {
    const example = need(headingAt(lines, line => /^FORMAT EXAMPLE/.test(line)), 'FORMAT EXAMPLE');
    lines.splice(example, 0, 'CHECK', ...linesOf(block), '');
    return;
  }
  lines.splice(sectionEnd(lines, start), 0, ...linesOf(block));
}

// Adds lines to the format example. A part "example" has lines:
//   note: <text>        a line right under the "FORMAT EXAMPLE" heading
//   after: <start>      the lines that follow go right under the example line starting so
//   end:                the lines that follow go before the "# total" line (or at the end)
function addToExample(lines, block) {
  const head = need(headingAt(lines, line => /^FORMAT EXAMPLE/.test(line)), 'FORMAT EXAMPLE');
  let mode = null;
  let anchor = '';
  const groups = [];
  for (const line of linesOf(block)) {
    if (line.startsWith('note: ')) {
      groups.push({ mode: 'note', anchor: '', lines: [line.slice(6)] });
      mode = null;
    } else if (line.startsWith('after: ')) {
      mode = 'after';
      anchor = line.slice(7);
      groups.push({ mode, anchor, lines: [] });
    } else if (line.trim() === 'end:') {
      mode = 'end';
      groups.push({ mode, anchor: '', lines: [] });
    } else if (mode && line.trim()) {
      groups[groups.length - 1].lines.push(line);
    }
  }
  for (const group of groups) {
    // The example runs from its heading to the next empty line that is not inside a code
    // fence (the passage prompts fence it), or to the end.
    const end = sectionEnd(lines, head);
    if (group.mode === 'note') {
      // Under the heading, after any note already there.
      let at = head + 1;
      while (at < end && lines[at].startsWith('(')) at++;
      lines.splice(at, 0, ...group.lines);
    } else if (group.mode === 'after') {
      const at = need(lines.findIndex((line, i) => i > head && i < end && line.startsWith(group.anchor)),
        `example line "${group.anchor}"`);
      lines.splice(at + 1, 0, ...group.lines);
    } else {
      const total = lines.findIndex((line, i) => i > head && i < end && /^# total/.test(line));
      lines.splice(total >= 0 ? total : end, 0, ...group.lines);
    }
  }
}

// A pattern for the text from `start` to the first `end` after it, where any space may be a
// line break and indent in the prompt.
function span(start, end) {
  const loose = text => text.split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  return new RegExp(`${loose(start)}[\\s\\S]*?${loose(end)}`);
}

// Puts `replacement` in place of the text that `pattern` matches (whitespace in the prompt
// may differ). The replacement keeps the line breaks it was written with.
function replaceRule(text, pattern, replacement, what) {
  if (!pattern.test(text)) throw new PromptPieceError(`The prompt has no ${what}`);
  return text.replace(pattern, () => replacement);
}

// Applies one addition (from readAddition) to a prompt's text. `tones` picks "tones-own" or
// "tones-shared" for a {TONES} line in the section.
function applyAddition(text, parts, { tones } = {}) {
  let out = text;
  if (parts['meaning-rule']) {
    out = replaceRule(out, span('English meaning: the sense used on the page', '(越南: Vietnam).'),
      parts['meaning-rule'], 'rule on meanings');
  }
  if (parts['label-rule']) {
    out = replaceRule(out, span('- A label printed on the page', 'end the line with " ?".'),
      parts['label-rule'], 'rule on printed labels');
  }
  const lines = linesOf(out);
  if (parts.section) {
    let section = parts.section;
    if (section.includes('{TONES}')) section = section.replace('{TONES}', () => parts[tones] || '');
    insertSection(lines, section);
  }
  if (parts.output) addToOutput(lines, parts.output);
  if (parts.check) addToCheck(lines, parts.check);
  if (parts.example) addToExample(lines, parts.example);
  return lines.join('\n') + '\n';
}

// Fills in {NAME} placeholders.
export function fillPlaceholders(text, values = {}) {
  let out = text;
  for (const [key, value] of Object.entries(values)) out = out.replaceAll(`{${key}}`, String(value));
  return out;
}

// The prompt for "My pages" (tab 1).
//   texts = { worksheet, sentences, worksheetSentences, addExamples, addCheckPages } (file texts)
//   values = { COUNT, LEVEL, MIN, MAX, LIMIT, ROW, WORDS } for the example sentences
// Returns the prompt, or '' when no box for tab 1 is ticked. Throws when a prompt file was
// changed so that an addition no longer finds its place (the message says what is missing).
export function pagesPrompt(texts, ticks, values = {}) {
  const base = ticks.words && ticks.sentences ? texts.worksheetSentences
    : ticks.words ? texts.worksheet
    : ticks.sentences ? texts.sentences
    : '';
  if (!base) return '';
  let text = base;
  // The examples and the check need word lines.
  if (ticks.words && ticks.examples) {
    text = applyAddition(text, readAddition(texts.addExamples), { tones: ticks.sentences ? 'tones-shared' : 'tones-own' });
  }
  if (ticks.words && ticks.check) text = applyAddition(text, readAddition(texts.addCheckPages));
  return fillPlaceholders(text, values);
}

// The prompt for "My list" (tab 1), without the list itself (listedit.js adds it).
//   texts = { pinyin, examples, pinyinExamples, addCheckList }
//   kinds = { fill, examples, check }: what the list needs and the owner ticked. With only one
//   of fill and examples, the prompt is that one's file; with both, pinyin-examples.txt.
export function listPrompt(texts, kinds, values = {}) {
  const base = kinds.fill && kinds.examples ? texts.pinyinExamples
    : kinds.fill ? texts.pinyin
    : kinds.examples ? texts.examples
    : '';
  if (!base) return '';
  let text = base;
  if (kinds.fill && kinds.check) text = applyAddition(text, readAddition(texts.addCheckList));
  return fillPlaceholders(text, values);
}

export function isPromptPieceError(error) {
  return error instanceof PromptPieceError;
}
