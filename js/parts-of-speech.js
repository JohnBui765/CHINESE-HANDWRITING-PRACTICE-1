// parts-of-speech.js: the 16 parts of speech (词性 cíxìng) the app knows, how one is read from
// an AI reply or a saved list, and how it is printed: "名词 míngcí n." (the Chinese term, its
// pinyin, the English abbreviation). No browser APIs, so Node can test it.
//
// An entry keeps its part of speech in `partOfSpeech` as English abbreviations: "n.", or two
// joined by "/" when its meaning covers two uses ("adj./prep."). "-" = none (a set phrase or a
// greeting: 你好, 不客气), "" = not known yet. The AI decides the part of speech; the app only
// reads it, shows it and prints it.

export const PARTS_OF_SPEECH = [
  { abbr: 'n.', zh: '名词', pinyin: 'míngcí', en: 'noun' },
  { abbr: 'v.', zh: '动词', pinyin: 'dòngcí', en: 'verb' },
  { abbr: 'adj.', zh: '形容词', pinyin: 'xíngróngcí', en: 'adjective' },
  { abbr: 'pron.', zh: '代词', pinyin: 'dàicí', en: 'pronoun' },
  { abbr: 'adv.', zh: '副词', pinyin: 'fùcí', en: 'adverb' },
  { abbr: 'prep.', zh: '介词', pinyin: 'jiècí', en: 'preposition' },
  { abbr: 'conj.', zh: '连词', pinyin: 'liáncí', en: 'conjunction' },
  { abbr: 'part.', zh: '助词', pinyin: 'zhùcí', en: 'particle' },
  { abbr: 'num.', zh: '数词', pinyin: 'shùcí', en: 'numeral' },
  { abbr: 'm.', zh: '量词', pinyin: 'liàngcí', en: 'measure word' },
  { abbr: 'num.-m.', zh: '数量词', pinyin: 'shùliàngcí', en: 'numeral-measure word' },
  { abbr: 'int.', zh: '叹词', pinyin: 'tàncí', en: 'interjection' },
  { abbr: 'onom.', zh: '拟声词', pinyin: 'nǐshēngcí', en: 'onomatopoeia' },
  { abbr: 'mod.', zh: '能愿动词', pinyin: 'néngyuàn dòngcí', en: 'modal verb' },
  { abbr: 'pref.', zh: '前缀', pinyin: 'qiánzhuì', en: 'prefix' },
  { abbr: 'suf.', zh: '后缀', pinyin: 'hòuzhuì', en: 'suffix' },
];

// An entry keeps at most this many (a meaning that covers two uses: 对 adj./prep.).
export const MOST_PARTS_OF_SPEECH = 2;

// What an entry keeps when the AI (or the owner) said it has no part of speech: a set phrase
// or a greeting. Nothing is printed for it, and the pinyin prompt does not ask again.
export const NO_PART_OF_SPEECH = '-';

// Other ways an AI (or a dictionary) writes them. Lower case, without the last dot; spaces do
// not matter ("aux. v." = "aux.v."). Each part of speech also accepts its own abbreviation,
// Chinese term and English name.
const OTHER_FORMS = {
  'n.': ['名', 'proper noun', 'pn', 'pr.n', 'propn', '专有名词', '专名', '方位词'],
  'v.': ['动', 'vt', 'vi', '离合词', 'separable verb'],
  'adj.': ['形', '区别词', '属性词'],
  'pron.': ['代'],
  'adv.': ['副'],
  'prep.': ['介'],
  'conj.': ['连'],
  'part.': ['助', 'ptcl', 'prt', '语气词', '语气助词', '结构助词', '动态助词', 'modal particle',
    'aspect particle', 'structural particle'],
  'num.': ['数'],
  'm.': ['量', 'mw', 'm.w', 'measure', 'classifier', 'cl', 'clf'],
  'num.-m.': ['数量', 'num-m', 'num.m', 'numeral measure word', 'numeral-classifier'],
  'int.': ['叹', 'interj', 'excl', 'exclamation', '感叹词'],
  'onom.': ['拟声', '象声', '象声词', 'onomatopoeic'],
  'mod.': ['能愿', '助动词', 'modal', 'modal v', 'aux', 'aux.v', 'auxiliary', 'auxiliary verb'],
  'pref.': ['词头'],
  'suf.': ['词尾'],
};
// The Vietnamese names (Liao Laoshi's worksheets are in Vietnamese). Their short forms (dt, đt,
// tt, …) mean different things on different sheets, so only the full names are read.
const VIETNAMESE = {
  'n.': 'danh từ', 'v.': 'động từ', 'adj.': 'tính từ', 'pron.': 'đại từ', 'adv.': 'phó từ', 'prep.': 'giới từ',
  'conj.': 'liên từ', 'part.': 'trợ từ', 'num.': 'số từ', 'm.': 'lượng từ', 'int.': 'thán từ', 'onom.': 'từ tượng thanh',
  'mod.': 'động từ năng nguyện', 'pref.': 'tiền tố', 'suf.': 'hậu tố',
};

// What an AI may write when a line has no part of speech (a set phrase, a greeting).
const NONE = ['-', '–', '—', 'none', 'n/a', 'na', 'phrase', 'phr', 'set phrase', 'expression', 'expr', 'idiom',
  'greeting', '无', '短语', '词组', '成语', '惯用语', '习语', '问候语'];

const CHINESE_RUN = /[㐀-䶿一-鿿]+/g;
// Several parts of speech in one column: "v./prep.", "v., prep.", "动词、介词".
const SEPARATORS = /[/,、;，；&]/;

// "(名词)" -> "名词", "N. " -> "n", "aux. v." -> "aux.v": lower case, no brackets, no spaces, no
// last dot.
function key(text) {
  return String(text ?? '').normalize('NFKC').toLowerCase()
    .replace(/[()〈〉<>[\]【】{}《》「」]/g, ' ')
    .replace(/\s+/g, '')
    .replace(/\.$/, '');
}

// "míngcí" -> "mingci"
function toneless(text) {
  return String(text ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, '');
}

// Every accepted form (as a key) -> its abbreviation.
const FORMS = new Map();
for (const pos of PARTS_OF_SPEECH) {
  for (const form of [pos.abbr, pos.zh, pos.en, ...OTHER_FORMS[pos.abbr], VIETNAMESE[pos.abbr] || '']) {
    if (form) FORMS.set(key(form), pos.abbr);
  }
}
const NONE_KEYS = new Set(NONE.map(key));
const BY_ABBR = new Map(PARTS_OF_SPEECH.map(pos => [pos.abbr, pos]));

// One part of speech in any form, or null. Also the app's own label ("名词 míngcí n.") and
// mixes of it ("名词 n.", "n. 名词", "(名) noun"): one Chinese term, then its pinyin and an
// English form of the same part of speech.
function readOne(text) {
  const whole = FORMS.get(key(text));
  if (whole) return whole;
  const runs = String(text).match(CHINESE_RUN) || [];
  if (runs.length !== 1) return null;
  const abbr = FORMS.get(key(runs[0]));
  if (!abbr) return null;
  // What is left must be the term's pinyin and/or a form of the same part of speech.
  let rest = toneless(String(text).replace(runs[0], ' ').normalize('NFKC'));
  rest = rest.replace(toneless(BY_ABBR.get(abbr).pinyin), '');
  rest = key(rest);
  return rest === '' || FORMS.get(rest) === abbr ? abbr : null;
}

// Reads the text of a part-of-speech column. Returns the abbreviations ("n.", "adj./prep."),
// "-" when the column says there is none ("-", "phrase", "none"), '' when it is empty, or null
// when the text is not a part of speech at all (then the column is something else, such as
// the meaning). At most MOST_PARTS_OF_SPEECH are kept, each once.
export function readPartOfSpeech(text) {
  const s = String(text ?? '').normalize('NFKC').trim();
  if (s === '') return '';
  if (NONE_KEYS.has(key(s))) return NO_PART_OF_SPEECH;
  const found = [];
  for (const item of s.split(SEPARATORS)) {
    if (!item.trim()) continue;
    const abbr = readOne(item);
    if (!abbr) return null;
    if (!found.includes(abbr)) found.push(abbr);
  }
  return found.slice(0, MOST_PARTS_OF_SPEECH).join('/');
}

// True when the text is exactly how the app writes a part of speech: "n.", "adj./prep.", or "-"
// for none. Such a text is never a meaning, so it is read as the part of speech even as the last
// column ("国 | guó | n.", a saved word without a meaning).
export function isPartOfSpeechAbbreviation(text) {
  const s = String(text ?? '').trim();
  return s !== '' && readPartOfSpeech(s) === s;
}

// The table rows of an entry's part of speech ("adj./prep." -> two rows). Unknown ones are
// left out.
export function partsOfSpeechOf(value) {
  return String(value ?? '').split('/').map(abbr => abbr.trim()).filter(Boolean)
    .map(abbr => BY_ABBR.get(abbr) || BY_ABBR.get(abbr + '.')).filter(Boolean);
}

// How a part of speech is printed and shown: "名词 míngcí n."; two: "形容词 xíngróngcí adj. /
// 介词 jiècí prep.". '' when there is none ("-") or it is not known ("").
export function partOfSpeechLabel(value) {
  return partsOfSpeechOf(value).map(pos => `${pos.zh} ${pos.pinyin} ${pos.abbr}`).join(' / ');
}

// The text after the pinyin in a label: "名词 míngcí n.   - girlfriend", leaving out what is
// not known (the meaning alone keeps its dash: "- girlfriend").
export function partOfSpeechAndMeaning(value, meaning) {
  const parts = [];
  const label = partOfSpeechLabel(value);
  if (label) parts.push(label);
  if (meaning) parts.push('- ' + meaning);
  return parts.join('   ');
}
