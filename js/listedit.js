// Changes to the word list that the check screen offers: Split and Unsplit, moving and
// deleting a word with its parts, the repeats that are printed only once, filling in pinyin,
// part of speech, meaning and example sentences from an AI reply, and the pinyin and example
// prompts.
// No browser APIs, so Node can test it.
//
// The list is flat. A word's parts follow it, one level deeper (depth 1): its characters, or
// the chunks of a sentence (and the characters of a chunk, depth 2).
//
// A character made by Split remembers its word in `splitFrom` (e.g. "女朋友"): its pinyin was
// cut from that word's pinyin, so the check screen asks the owner to check it. Tones can
// change inside a word (友 is yǒu on its own, but "you" in 朋友).

import { splitPinyin } from './pinyin.js';
import {
  chineseChars, groupsOf, isSentence, countSyllables, EXAMPLE_MAX_BOXES, MOST_EXAMPLES, examplesOf, addExample,
  partOfSpeechFlags,
} from './extract.js';
import { readPartOfSpeech } from './parts-of-speech.js';
import { listPrompt } from './ask.js';
import { lengthAt } from './sentence-sheet.js';

// The format example in prompts/pinyin-meaning.txt. If the AI's reply has only these
// characters, it repeated the example instead of answering.
export const PINYIN_PROMPT_EXAMPLE = ['山', '水果', '水', '果'];
// The same for the format example in prompts/examples.txt (the example sentences prompt).
export const EXAMPLE_PROMPT_EXAMPLE = ['猫', '下雨'];
// The same for prompts/pinyin-examples.txt (Ask an AI, "My list", with Fill in and Example
// sentences both ticked): the two examples above in one, with 下雨's characters.
export const FILL_PROMPT_EXAMPLE = ['山', '水果', '水', '果', '猫', '下雨', '下', '雨'];

const MOST_DEPTH = 2;   // sentence -> chunk -> character

const depthOf = entry => entry.depth || 0;

// The pinyin fits the word: one syllable per character (counted, or cut by splitPinyin, which
// also knows words ending in 儿 such as 哪儿 "nǎr").
export function pinyinFits(pinyin, chars) {
  return countSyllables(pinyin) === [...chars].length || splitPinyin(pinyin, chars) !== null;
}

// The same for a sentence, where an r-ending can be anywhere (这儿是我家 "Zhèr shì wǒ jiā",
// 我会说一点儿汉语 "… yìdiǎnr …"): a 儿 after another character may share its syllable.
export function sentencePinyinFits(pinyin, chars) {
  if (pinyinFits(pinyin, chars)) return true;
  const list = [...chars];
  const rEndings = list.filter((ch, i) => i > 0 && ch === '儿').length;
  const count = countSyllables(pinyin);
  return count < list.length && count >= list.length - rEndings;
}

// The index just after the entry's parts (and their parts).
export function groupEnd(entries, index) {
  const depth = depthOf(entries[index]);
  let end = index + 1;
  while (end < entries.length && depthOf(entries[end]) > depth) end++;
  return end;
}

// The indexes of the entry's own parts (one level deeper).
export function partIndexes(entries, index) {
  const depth = depthOf(entries[index]);
  const out = [];
  for (let i = index + 1; i < groupEnd(entries, index); i++) {
    if (depthOf(entries[i]) === depth + 1) out.push(i);
  }
  return out;
}

// For every entry: true when it is a repeat, shown in grey and not printed. A word is
// printed only the first time it appears in the list (as a word, a chunk or a character),
// unless the owner pressed "Print again" on the repeat (again: true).
export function repeatFlags(entries) {
  const seen = new Set();
  return entries.map(entry => {
    const repeat = seen.has(entry.word) && !entry.again;
    seen.add(entry.word);
    return repeat;
  });
}

// The entries that are printed, in order.
export function printedEntries(entries) {
  const repeats = repeatFlags(entries);
  return entries.filter((_, i) => !repeats[i]);
}

// Split is possible for an entry with two or more Chinese characters and no parts yet.
export function canSplit(entries, index) {
  const entry = entries[index];
  return depthOf(entry) < MOST_DEPTH && chineseChars(entry.word).length > 1 &&
    partIndexes(entries, index).length === 0;
}

// Split: the entry at `index`, or every entry that can be split when index is null, keeps its
// place and gets one part per Chinese character right under it. Repeats are not split by
// Split all (they are not printed). Returns { entries, split }: the new list and how many
// entries were split.
export function splitEntries(entries, index = null) {
  const repeats = repeatFlags(entries);
  const out = [];
  let split = 0;
  entries.forEach((entry, i) => {
    out.push(entry);
    const chosen = index === null ? !repeats[i] : index === i;
    if (chosen && canSplit(entries, i)) {
      out.push(...partsFor(entry, entries));
      split++;
    }
  });
  return { entries: out, split };
}

// The parts Split makes: one per Chinese character, with its syllable of the word's pinyin
// (none when the pinyin cannot be split), and the syllable as said when the word has one.
function partsFor(entry, entries) {
  const chars = [...chineseChars(entry.word)];
  const syllables = splitPinyin(entry.pinyin, chars.join(''));
  const said = entry.said ? splitPinyin(entry.said, chars.join('')) : null;
  return chars.map((ch, i) => useKnown({
    word: ch,
    pinyin: syllables ? syllables[i] : '',
    said: said && syllables && said[i] !== syllables[i] ? said[i] : '',
    partOfSpeech: '',   // a character under a word has none
    meaning: '',
    page: null,
    unsure: false,
    compare: null,
    other: '',
    splitFrom: entry.word,
    depth: depthOf(entry) + 1,
    again: false,
    rows: entry.rows,
  }, entries));
}

// The letters of a syllable, without tones: "yǒu" -> "you", "nǚ" / "nv3" -> "nu".
function letters(pinyin) {
  return String(pinyin).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[1-5:]/g, '')
    .toLowerCase().replace(/v/g, 'u');
}

// A character that the list already has with the same reading and its own pinyin (not cut
// from a word) gives the new part that pinyin and its meaning: 国 from 中国 takes "guó, country"
// from a separate 国 row. When only the tone differs, the word's syllable becomes the pinyin as
// said: 友 from 朋友 "péngyou" next to a 友 "yǒu" shows "yǒu → you". Another reading gives
// nothing (行 háng in 银行 is not 行 xíng, "to walk").
function useKnown(part, entries) {
  if (!part.pinyin) return part;
  const known = entries.find(entry => entry.word === part.word && entry.pinyin && !entry.splitFrom &&
    letters(entry.pinyin) === letters(part.pinyin));
  if (!known) return part;
  const inWord = part.said || part.pinyin;
  const same = inWord.toLowerCase() === known.pinyin.toLowerCase();
  return { ...part, pinyin: known.pinyin, said: same ? '' : inWord, meaning: known.meaning || '', splitFrom: '' };
}

// Unsplit: removes the parts under the entry at `index` (and their parts).
export function unsplit(entries, index) {
  return [...entries.slice(0, index + 1), ...entries.slice(groupEnd(entries, index))];
}

// Delete: removes the entry at `index` with its parts.
export function deleteEntry(entries, index) {
  return [...entries.slice(0, index), ...entries.slice(groupEnd(entries, index))];
}

// Moves the word or sentence at `index` (depth 0), with its parts, above the word before it
// (direction -1) or below the word after it (+1).
export function moveEntry(entries, index, direction) {
  const end = groupEnd(entries, index);
  if (direction < 0) {
    let start = index - 1;
    while (start > 0 && depthOf(entries[start]) > 0) start--;
    if (start < 0) return entries;
    return [...entries.slice(0, start), ...entries.slice(index, end), ...entries.slice(start, index), ...entries.slice(end)];
  }
  if (end >= entries.length) return entries;
  const nextEnd = groupEnd(entries, end);
  return [...entries.slice(0, index), ...entries.slice(end, nextEnd), ...entries.slice(index, end), ...entries.slice(nextEnd)];
}

// The pasted lines that can fill in the list: words with pinyin, a part of speech or a meaning
// (lines like "女 | nǚ | n. | woman"), leaving out the prompt's example words that the list does not have (a
// list may well have 水果). Words from the AI's own remarks ("as in 朋友") have neither pinyin
// nor meaning, so they don't count.
// A word with an example sentence counts too (the reply to the example sentences prompt).
function usefulLines(incoming, inList) {
  return incoming.filter(entry => !(entry.depth > 0) &&
    (entry.pinyin || entry.partOfSpeech || entry.meaning || examplesOf(entry).length) &&
    !([...PINYIN_PROMPT_EXAMPLE, ...EXAMPLE_PROMPT_EXAMPLE].includes(entry.word) && !inList.has(entry.word)));
}

// True when every useful pasted word (see usefulLines) is already in the current list (as a
// word or as a part): then the paste fills in pinyin and meaning instead of replacing the list.
export function allInList(entries, incoming) {
  const words = new Set(entries.map(entry => entry.word));
  const useful = usefulLines(incoming, words);
  return useful.length > 0 && useful.every(entry => words.has(entry.word));
}

// Fills in pinyin, part of speech, meaning and example sentences from a pasted list (e.g. the
// AI's reply to the pinyin prompt or to the example sentences prompt). It only fills what is
// missing: an empty pinyin, part of speech (where the entry can have one, see
// partOfSpeechFlags) or meaning, pinyin cut from a word (then that warning goes away), or example
// sentences until an entry has `count` of them (the "sentences per phrase" setting). What the
// owner already has is kept: a sentence is never replaced, and never added twice.
// The "> " lines under a pasted word fill in the parts of that word, place by place, so each
// character gets the reading it has in that word.
// Returns { entries, updated, filled, examples, sentences, completed }: updated = how many
// entries got something new; filled = how many entries got pinyin, a part of speech or a
// meaning; examples = how
// many words got a new example sentence, and sentences = how many new sentences (each counted
// once per word); completed = how many words got the missing pinyin or English of a sentence
// they had.
export function fillIn(entries, incoming, count = MOST_EXAMPLES) {
  const byWord = new Map();
  // (A pasted word fills only entries with the same word, so the prompt's example lines fill
  // nothing unless the list has those words; then their pinyin and meaning are right anyway.)
  for (const group of groupsOf(incoming)) {
    if (!byWord.has(group.head.word)) byWord.set(group.head.word, group);
  }
  const out = entries.map(entry => ({ ...entry }));
  const takes = partOfSpeechFlags(out);
  const changed = new Set();
  const filled = new Set();
  const examples = new Set();
  const sentences = new Set();   // "word + sentence", so a sentence given to two entries counts once
  const completed = new Set();
  const fill = (index, source) => {
    const result = fillFrom(out[index], source, count, takes[index]);
    if (result.word || result.added.length || result.more) changed.add(index);
    if (result.word) filled.add(index);
    if (result.added.length) examples.add(out[index].word);
    for (const text of result.added) sentences.add(`${out[index].word}\n${text}`);
    if (result.more) completed.add(out[index].word);
  };
  // First the parts, from the "> " lines of their own word: the most exact source.
  out.forEach((entry, index) => {
    const group = byWord.get(entry.word);
    if (!group || !group.parts.length) return;
    partIndexes(out, index).forEach((partIndex, k) => {
      const source = group.parts[k];
      if (source && source.word === out[partIndex].word) fill(partIndex, source);
    });
  });
  // Then every entry from a pasted line with the same word.
  out.forEach((entry, index) => {
    const group = byWord.get(entry.word);
    if (group) fill(index, group.head);
  });
  return {
    entries: out, updated: changed.size, filled: filled.size, examples: examples.size, sentences: sentences.size,
    completed: completed.size,
  };
}

// Fills `entry` from `source` where something is missing. Returns { word, added, more }: whether
// its pinyin, part of speech (only when `takesPartOfSpeech`) or meaning changed, the new example
// sentences it got (up to `count` in all), and whether a sentence it had got its missing pinyin
// or English.
function fillFrom(entry, source, count, takesPartOfSpeech) {
  let changed = false;
  if (source.pinyin && (!entry.pinyin || entry.splitFrom)) {
    entry.pinyin = source.pinyin;
    entry.said = source.said || '';
    entry.splitFrom = '';
    changed = true;
  }
  if (takesPartOfSpeech && source.partOfSpeech && !entry.partOfSpeech) {
    entry.partOfSpeech = source.partOfSpeech;
    changed = true;
  }
  if (source.meaning && !entry.meaning) {
    entry.meaning = source.meaning;
    changed = true;
  }
  if (changed && source.unsure) entry.unsure = true;
  const added = [];
  let more = false;
  for (const sentence of examplesOf(source)) {
    const result = addExample(entry, sentence, count);
    if (result === 'new') added.push(sentence.text);
    if (result === 'more') more = true;
  }
  return { word: changed, added, more };
}

// Example sentences longer than EXAMPLE_MAX_BOXES (30) are not taken into the list: their
// pinyin and English would print too small on the sentence sheet. Returns { entries, dropped,
// count }: copies of the entries without those sentences (the others are unchanged), the words
// that lost one (each word once), and how many sentences were taken out.
export function dropLongExamples(entries) {
  const dropped = [];
  let count = 0;
  const out = entries.map(entry => {
    const examples = examplesOf(entry);
    const kept = examples.filter(sentence => [...sentence.text].length <= EXAMPLE_MAX_BOXES);
    if (kept.length === examples.length) return entry;
    count += examples.length - kept.length;
    if (!dropped.includes(entry.word)) dropped.push(entry.word);
    return { ...entry, examples: kept };
  });
  return { entries: out, dropped, count };
}

// Lists kept in the browser by an older version stored one sentence in four fields (example,
// examplePinyin, exampleMeaning, exampleUnsure), and may have copies of a word under it ("> 熊猫"
// under 熊猫) that hold its 2nd and 3rd sentence. This gives every entry its `examples` list and
// puts the copies' sentences on their word. Returns copies; the old list is not changed.
export function upgradeEntries(entries) {
  const out = [];
  const path = [];   // path[d]: the entry that the lines at depth d + 1 hang under
  for (const entry of entries || []) {
    let item = { ...entry };
    if ('example' in entry || 'examplePinyin' in entry || 'exampleMeaning' in entry || 'exampleUnsure' in entry) {
      const { example, examplePinyin, exampleMeaning, exampleUnsure, ...rest } = entry;
      item = rest;
      if (example) addExample(item, { text: example, pinyin: examplePinyin, meaning: exampleMeaning, unsure: exampleUnsure });
    }
    const depth = depthOf(item);
    const parent = depth > 0 ? path[depth - 1] : null;
    path.length = depth;
    // A copy of its own parent: its sentences go to the parent (two equal parts side by side,
    // like 姐 and 姐 under 姐姐, are real parts).
    if (parent && item.word === parent.word) {
      for (const sentence of examplesOf(item)) addExample(parent, sentence);
      path.push(parent);
      continue;
    }
    out.push(item);
    path.push(item);
  }
  return out;
}

// An entry needs the AI's help when it has no pinyin, no meaning, pinyin cut from a word, or
// no part of speech where it can have one (`takes`, see partOfSpeechFlags).
const needsHelp = (entry, takes) => !entry.pinyin || !entry.meaning || Boolean(entry.splitFrom) ||
  (takes && !entry.partOfSpeech);

// The words to ask the AI about: those without pinyin, part of speech or meaning, and parts made
// by Split (their pinyin came from a word). A word whose parts need help is listed with all its parts
// as "> " lines, so the AI can give each character the reading it has in that word.
// Returns the prompt with the list after it, or '' when nothing needs help.
export function pinyinPrompt(promptText, entries) {
  const lines = pinyinPromptLines(entries);
  if (!lines.length) return '';
  return promptText.trimEnd() + '\n' + lines.join('\n') + '\n';
}

// The lines that the pinyin prompt lists (each word that needs help, with "> " lines for its
// parts when they need help), and how many items they hold (the lines without "> ").
// `need` (optional, from sentencesNeeded) adds "(n)" after a word that also needs n example
// sentences, and lists such a word on a line of its own when it needs nothing else: the
// combined prompt of "Fill in my list".
export function pinyinPromptLines(entries, need = null) {
  const lines = [];
  const listed = new Set();    // words already at the start of a line
  const covered = new Set();   // entries already asked about as a "> " line
  const takes = partOfSpeechFlags(entries);
  entries.forEach((entry, index) => {
    const parts = partIndexes(entries, index);
    const partsNeedHelp = parts.some(i => needsHelp(entries[i], takes[i]));
    const helpHere = partsNeedHelp || (!covered.has(index) && needsHelp(entry, takes[index]));
    const sentences = need && depthOf(entry) === 0 && need.has(entry.word);
    if (!helpHere && !sentences) return;
    if (listed.has(entry.word)) return;
    listed.add(entry.word);
    lines.push(need && need.has(entry.word) ? `${entry.word} (${need.get(entry.word)})` : entry.word);
    if (partsNeedHelp) {
      for (const i of parts) {
        lines.push(`> ${entries[i].word}`);
        covered.add(i);
      }
    }
  });
  return lines;
}

// How many items (words, sentences) the pinyin prompt would ask about.
export function pinyinPromptCount(entries) {
  return pinyinPromptLines(entries).filter(line => !line.startsWith('> ')).length;
}

// Ask an AI with "My list": the prompt and the list after it. `ticks` = { fill, examples,
// check } (the boxes ticked); `texts` = the prompt files (see listPrompt in ask.js).
//   - Fill in: the words that need pinyin, a part of speech or a meaning (with their "> " parts
//     when those need help).
//   - Example sentences: the words that need sentences, with "(n)".
//   - Check (with Fill in): every line of the list, with what it already has after "|", so the
//     AI can check the part of speech and the meaning.
// A box with nothing to ask about adds nothing, so with only one kind of help left the prompt is
// that one's file, word for word. Returns '' when there is nothing to ask about.
export function listAskPrompt(texts, entries, ticks, count = 1, values = {}, lengths = null) {
  const need = needLabels(ticks.examples ? sentencesNeeded(entries, count) : new Map(), count, lengths);
  const helpLines = ticks.fill ? pinyinPromptLines(entries) : [];
  const check = Boolean(ticks.fill && ticks.check) && entries.length > 0;
  const fill = check || helpLines.length > 0;
  const examples = need.size > 0;
  const text = listPrompt(texts, { fill, examples, check }, values);
  if (!text) return '';
  const lines = check ? checkPromptLines(entries, examples ? need : null)
    : fill ? pinyinPromptLines(entries, examples ? need : null)
    : [...need].map(([word, n]) => `${word} (${n})`);
  return text.trimEnd() + '\n' + lines.join('\n') + '\n';
}

// The list for the Check box: every printed word and sentence (not the grey repeats), each with
// its "> " parts, and after "|" what each line already has: pinyin, part of speech (on a word, a
// sentence or a chunk of a sentence) and meaning. A pinyin cut by Split is left out (the AI
// gives the right one). `need` adds "(n)" after a word that needs n example sentences.
export function checkPromptLines(entries, need = null) {
  const lines = [];
  const repeats = repeatFlags(entries);
  const takes = partOfSpeechFlags(entries);
  const columns = (entry, i) => {
    const pinyin = entry.splitFrom ? '' : (entry.said ? `${entry.pinyin} → ${entry.said}` : entry.pinyin || '');
    const parentIsWord = depthOf(entry) > 0 && !takes[i];
    const values = parentIsWord ? [pinyin, entry.meaning || ''] : [pinyin, entry.partOfSpeech || '', entry.meaning || ''];
    return values.some(Boolean) ? ' | ' + values.join(' | ') : '';
  };
  entries.forEach((entry, index) => {
    if (depthOf(entry) > 0 || repeats[index]) return;
    const n = need && need.get(entry.word);
    lines.push(`${entry.word}${n ? ` (${n})` : ''}${columns(entry, index)}`);
    for (const i of partIndexes(entries, index)) lines.push(`> ${entries[i].word}${columns(entries[i], i)}`);
  });
  return lines;
}

// The AI's change lines (the Check box: "! 女朋友 part of speech: v. → n. because …") put on the
// entries they name: each on the first printed entry with that word that can have it (a part
// of speech only where partOfSpeechFlags allows one). `pending` = true for a list that was
// filled in (the owner chooses "Use the AI's" or "Keep mine"); false for a new list read from
// pages (the AI's value is already there, the note only says what the page had).
// Returns { entries, attached, unknown }: copies of the entries with `changes` lists, how many
// changes were put on an entry, and the words of the ones that fit none.
export function attachChanges(entries, changes, pending) {
  const out = entries.map(entry => entry);
  const repeats = repeatFlags(entries);
  const takes = partOfSpeechFlags(entries);
  const unknown = [];
  let attached = 0;
  for (const change of changes || []) {
    const field = change.field === 'meaning' ? 'meaning' : 'partOfSpeech';
    const value = field === 'meaning' ? change.to : readPartOfSpeech(change.to);
    const index = out.findIndex((entry, i) => !repeats[i] && entry.word === change.word && (field === 'meaning' || takes[i]));
    if (index < 0 || !value) {
      if (!unknown.includes(change.word)) unknown.push(change.word);
      continue;
    }
    const entry = out[index];
    // A pending change that the list already has (filled in just now, or the same value) is no
    // change.
    if (pending && entry[field] === value) continue;
    const note = { field, from: change.from, to: change.to, value, reason: change.reason || '', pending: Boolean(pending) };
    const kept = (entry.changes || []).filter(c => c.field !== field);
    out[index] = { ...entry, changes: [...kept, note] };
    attached++;
  }
  return { entries: out, attached, unknown };
}

// The owner's answer to a change on entry `index`: use the AI's value (true) or keep the list's
// (false). Either way the note goes. Returns a new entries list.
export function resolveChange(entries, index, field, use) {
  return entries.map((entry, i) => {
    if (i !== index) return entry;
    const change = (entry.changes || []).find(c => c.field === field);
    if (!change) return entry;
    const rest = entry.changes.filter(c => c !== change);
    const next = { ...entry, changes: rest };
    if (!rest.length) delete next.changes;
    if (use) next[field] = change.value;
    return next;
  });
}

// How many changes on the list still wait for the owner's choice.
export function pendingChanges(entries) {
  return entries.reduce((n, entry) => n + (entry.changes || []).filter(c => c.pending).length, 0);
}

// How many example sentences each word of the list still needs to have `count`: the words of
// the list (not sentences, not the lines under a word), each once, in list order. A word counts
// the sentences of the entry where it is printed (where it first appears, which may be a line
// under another word; filling in gives sentences to every entry with that word).
// Returns a Map: word -> number of sentences it needs (only words that need some).
export function sentencesNeeded(entries, count) {
  const repeats = repeatFlags(entries);
  const has = new Map();   // word -> the fewest sentences of a printed entry with that word
  entries.forEach((entry, i) => {
    if (repeats[i]) return;
    const n = examplesOf(entry).length;
    has.set(entry.word, has.has(entry.word) ? Math.min(has.get(entry.word), n) : n);
  });
  const need = new Map();
  for (const entry of entries) {
    if (depthOf(entry) > 0 || isSentence(entry.word) || need.has(entry.word) || !has.has(entry.word)) continue;
    const n = count - has.get(entry.word);
    if (n > 0) need.set(entry.word, n);
  }
  return need;
}

// "Print example sentence 1, 2, 3" (tab 2): sets the Print tick of every example sentence of
// every entry by its place under its word: place k prints when ticks[k] is true. A word with
// fewer sentences keeps the ones it has. Returns { entries, printed, total }: copies of the
// entries, and how many sentences now print of how many.
export function printByPlace(entries, ticks) {
  let printed = 0;
  let total = 0;
  const out = entries.map(entry => {
    const examples = examplesOf(entry);
    if (!examples.length) return entry;
    return {
      ...entry,
      examples: examples.map((sentence, k) => {
        const next = { ...sentence };
        total++;
        if (ticks[k]) {
          delete next.print;
          printed++;
        } else {
          next.print = false;
        }
        return next;
      }),
    };
  });
  return { entries: out, printed, total };
}

// What the list says after a word that needs sentences: "2", or with a length for each
// sentence (Ask an AI, "each its own length") the lengths of the places still empty:
// "2: medium, long". `lengths` = null for every sentence the same length (1 or 2 lines).
export function needLabels(need, count, lengths = null) {
  if (!lengths) return need;
  const out = new Map();
  for (const [word, n] of need) {
    const names = [];
    for (let k = count - n; k < count; k++) names.push(lengthAt(lengths, k));
    out.set(word, `${n}: ${names.join(', ')}`);
  }
  return out;
}

// The example sentences prompt: the prompt text with its {PLACEHOLDERS} filled in from `values`
// (e.g. { LEVEL: 'HSK 1', MIN: 6, MAX: 11 }), then the words that need sentences, one per line,
// each with how many it needs: "女朋友 (2)". Returns '' when no word needs any.
export function examplePrompt(promptText, entries, count = 1, values = {}, lengths = null) {
  const need = needLabels(sentencesNeeded(entries, count), count, lengths);
  if (!need.size) return '';
  let text = promptText;
  for (const [key, value] of Object.entries(values)) text = text.replaceAll(`{${key}}`, String(value));
  return text.trimEnd() + '\n' + [...need].map(([word, n]) => `${word} (${n})`).join('\n') + '\n';
}

// True when a pasted reply only repeats the example sentences prompt's format example: there
// is a list to fill in, and the reply has only the example's words (with their sentences).
export function isExamplePromptExample(incoming, entries) {
  const inList = new Set(entries.map(entry => entry.word));
  return entries.length > 0 && incoming.length > 0 && incoming.every(entry =>
    EXAMPLE_PROMPT_EXAMPLE.includes(entry.word) && examplesOf(entry).length > 0 && !inList.has(entry.word));
}

// True when a pasted reply only repeats the format example of prompts/pinyin-examples.txt.
export function isFillPromptExample(incoming, entries) {
  const inList = new Set(entries.map(entry => entry.word));
  return entries.length > 0 && incoming.length > 0 && incoming.every(entry =>
    FILL_PROMPT_EXAMPLE.includes(entry.word) && (entry.pinyin || examplesOf(entry).length > 0) && !inList.has(entry.word));
}

// True when a pasted reply only repeats the pinyin prompt's format example: there is a list
// to fill in, and the reply has only the example's lines (with their pinyin).
export function isPinyinPromptExample(incoming, entries) {
  const inList = new Set(entries.map(entry => entry.word));
  return entries.length > 0 && incoming.length > 0 && incoming.every(entry =>
    PINYIN_PROMPT_EXAMPLE.includes(entry.word) && entry.pinyin && !inList.has(entry.word));
}
