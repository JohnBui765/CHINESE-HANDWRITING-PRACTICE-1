# Tab 3 · Passage 稿纸 (gǎozhǐ): task spec

For the agent who builds it. `CLAUDE.md` applies in full: never commit or push, show a short plan
first, finish with a zip and an assessment, offline only, the shared-origin prefixes, no new
dependencies. Decisions marked **(owner)** are the owner's; everything else was settled in
planning. Don't ask about them again. If something here proves impossible, say why and propose
another way. Don't change it silently.

**Status: Phase 1 built (2026-12-17).** Phase 2 (§15) only when the owner says go. The
decisions taken while building are in §2 ("Decided while building"), and the places where the
code differs from this text are marked **(built)**.

## 1. What it is

A third tab that turns a Chinese passage (a title and paragraphs, usually 100–300 characters)
into A4 **稿纸** composition paper, in the layout of the owner's `Bai1_layout_guide.pdf`
(measured in §3). Each character and each punctuation mark gets its own box. The title is
centred, each paragraph starts with 2 empty boxes, and punctuation follows the national rules at
line ends. Above every row of boxes is a **pinyin line**, tall enough to handwrite pinyin in.

- The **practice** part prints the passage in KaiTi with the pinyin lines empty. The owner
  writes the pinyin above each character.
- The **answer key** prints the same page with the pinyin filled in, then every sentence with
  its pinyin and English.

The passage comes from an AI chat, like everything else in this app. Two prompt buttons (write a
new passage; copy a passage from a textbook photo or a text) give a reply in one format, which
the tab reads. The app never calls an AI.

It is not the sentence sheet. That one practises sentences one at a time, with copies. This one
lays out a whole text as one piece, the way it is written on composition paper.

## 2. Decisions

- A separate tab, **"3 · Passage 稿纸"**, independent of tabs 1 and 2 (it works with an empty
  word list). **(owner)**
- A **pinyin line above every row** of boxes, at least 6 mm high. The guide's 3 mm gap is too
  thin to handwrite tone marks and the tails of g, y, p, j, q. Default box size **10 mm**: a
  handwritten 6-letter syllable (zhuàng) is 10–12 mm wide, and most syllables fit 10 mm.
  **(owner)**
- **Textbook-style pinyin** everywhere in this tab: each syllable keeps its dictionary tone. The
  一 and 不 tone changes are applied; the 3rd + 3rd change is **not** applied (nǐ hǎo, wǒ yǒu,
  hěn hǎo; bú dà, yí ge, yì zhāng). This differs on purpose from the rest of the app, which uses
  pinyin "as said". Writing pinyin over a character practises that character's own tone; the
  3rd-tone change is a speaking rule. **(owner)**
- **Colour by default, like the guide, with a switch to a black-and-white version** for a mono
  printer. **(owner)**
- The rest of Phase 1 comes from the planning assessment that the owner went on from.

**Decided while building (owner, 2026-12-17):**
- **Erhua: 儿 gets `r`.** When 儿 is written as an r-ending in the pinyin (这儿 zhèr, 哪儿 nǎr,
  一点儿 yìdiǎnr, 在那儿 zài nàr), the box over 儿 gets `r`, also when the 儿 ends a clause or
  a sentence (`splitPinyin` gives `ér` there; `alignPinyin` changes it to `r` for this tab).
  女儿 nǚ'ér keeps `ér`.
- **Two joined marks (。” or ！”):** the second is drawn 0.4 × box further right than the first
  (centred at the row's right edge + 0.6 × box), so they don't overlap. Checked by rendering at
  all three box sizes.
- **A row whose last box is itself a mark** (e.g. …… or —— ends the row, then 。): the NO_START
  mark joins that last box like any other (the mark box then loses its blue shading, as every
  joined box does).
- **〇 (U+3007)** is accepted as a character by every check and regex of the app (tabs 1–3), and
  counts as common.
- **The handwriting font** is the one chosen in ⚙ Settings (on tab 2 until December 2026) (Windows' KaiTi from the computer, or the
  backup UKai): tab 3's previews use `var(--kai-family)`, its PDFs get the same font through
  the shared worker, and its Done message names the font. Tab 3 shows which font is in use.

## 3. The guide, measured (`Bai1_layout_guide.pdf`: ReportLab, UKai CN + WenQuanYi Zen Hei)

| Part | In the guide | In this tab |
|---|---|---|
| Boxes | 8.5 mm, 20 per row, x 20–190 mm, plain squares (方格, no dashed cross) | 10 / 12 / 8.5 mm (§9.2) |
| Lines | red `#c0392b`, 0.6 pt; each box its own square | same in colour; grey in black & white |
| Between rows | a 3 mm gap | a 6 or 7 mm pinyin line above every row |
| Characters | UKai CN at 0.8 × box, centred | same (punctuation from the print font, as everywhere in the app) |
| Title | centred (我的房间 in boxes 9–12 of 20), no full stop | same |
| Paragraph | 2 indent boxes filled `#fff3c4`; text runs on; a new row only for a new paragraph | same |
| Punctuation boxes | filled `#dce9f7` | same in colour |
| Header | title 15 pt at 18 mm from the top; legend 9.5 pt `#555555` at 24 mm; grid top 30 mm | §9.2 |
| Mark that would start a row | the row's last character drawn at 90%, about 0.08 box left; the 。 at the lower right of that box, partly outside the grid | same (§8) |

## 4. Phases

**Phase 1 (build now):**
1. Tab 3 (§5).
2. Two prompts and the reader (§6, §7).
3. The checks (§10).
4. The 稿纸 layout with every line rule, three box sizes, colour or black & white (§8, §9).
5. Parts: 写拼音 (pinyin practice) and 答案 (answer key) (§11).
6. Settings, storage, the shared worker, offline, README, CLAUDE.md, tests (§12–§14).
7. **Fonts** (one run of `python tools/make_fonts.py`):
   - Add 〇 (U+3007, the zero in 二〇二六年) to the KaiTi subset and to `data/font-chars.txt`.
     The print subset already has it (U+3000–303F); the full UKai has it.
   - Update the font's description notice and `fonts/README.txt` ("…the 8,105 characters of
     通用规范汉字表, plus 〇…"), and the subset test.
   - **(built)** This applies to the backup UKai (the default handwriting font is now Windows'
     KaiTi from the owner's computer, which has 〇). Checked with fontTools: the rebuilt
     `ukai-cn.ttf` differs from the old one only by 〇 and the notice; no other glyph changed.
     The print font was rebuilt identical (it already had 〇), so the old file was kept.
8. **Cleanup (done 2026-12-22):** delete `prompts/examples-long.txt`. Nothing loads it
   (an older version of `examples.txt`).

**Phase 2 (only when the owner says go; fully specified in §15, no new planning needed):**
看拼音写汉字 page, blank copy pages, 四线三格 guide lines, the word list in the write prompt.

**Later (not planned):** §16.

## 5. The tab

One column on a phone, big touch targets, the existing CSS classes and patterns of tabs 1–2.

**Header:** a third tab button `#tab-passage` with panel `#panel-passage`, label
"3 · Passage 稿纸". The three tabs must fit one line on a 375 px wide screen. If they don't,
shorten all three ("1 · Words", "2 · Sheet", "3 · Passage 稿纸"), keeping the ids.
`showTab(name)` handles three tabs.

**Card "Get a passage":**
- Textarea `#passage-paste`: "Paste the AI's reply (or any Chinese text)". It is also the editor.
  After Read text it keeps its text, so the owner can fix something and read again. At start it
  holds the kept passage (§12).
- Buttons:
  - **Read text** (primary).
  - **Open file…**: `.txt`, `.docx`, text `.pdf`, through `readFile` in `readers.js`. A picture
    gives the existing "This PDF is a picture…" message.
  - **Copy AI prompt: write a passage**.
  - **Copy AI prompt: copy a passage**.
  - (December 2026: these two are now chips **Write a passage** / **Copy a textbook text** in
    card ① "Ask an AI", with one **Copy prompt** button; see CLAUDE.md, "Card 1 Ask an AI".)
- Settings of the write prompt, on one row:
  - Level: HSK 1–6.
  - Length: about 100 / 150 / 200 / 300 boxes.
  - Topic: optional text, e.g. 我的房间 or "my room".
- A copy-fallback box with "Select all", as on tab 1. Move `copyText` out of `app.js` to a
  shared place (next to `saveFile` in `store.js`), taking the fallback box as a parameter. The
  prompt files are loaded at start, so the copy happens inside the tap (iPhone).
- A message line.

**Card "Check the passage":**
- **Name**: editable; used for the file name and the header. It starts as the title, else the
  `#` text, else the file name, else "Untitled".
- **Summary**, for example: `3 paragraphs · 9 sentences · 152 boxes · 11 rows · Practice 1 page ·
  Answer key 2 pages (10 mm boxes)`. Computed with the same layout as the PDF.
- **Notices**, shown once at the top (§10).
- The **title**, then one row per sentence, grouped by paragraph (a "Paragraph 2" line between
  groups). Each row shows:
  - the KaiTi preview with the print form under it, as on tab 1
  - the pinyin
  - `- English`
  - its warnings (orange) and errors (red)
- Buttons:
  - **Save passage**: `<name>.txt` in the reply format, through `saveFile`.
  - **Clear passage**: asks first.

**Card "Make PDF":**
- **Box size:**
  - **10 mm**: 18 per row, best for writing pinyin (the default).
  - **12 mm**: 15 per row, roomy.
  - **8.5 mm**: 20 per row, like the guide; tight for handwritten pinyin.
- **Colours (owner):**
  - **Colour**: like the guide (the default).
  - **Black & white**: for a black-and-white printer.
- **Parts:**
  - ☑ 写拼音 xiě pīnyīn · Pinyin practice
  - ☑ 答案 dá'àn · Answer key
  
  At least one must be ticked. The key needs pinyin: when no sentence has any, it is off and
  says why.
- **Make PDF**, then **Save PDF**, with progress, exactly as on tab 2. Changing the passage or a
  setting hides Save PDF.

## 6. Prompts and the reply format

Two files. Both contain the same TONE MARKS, OUTPUT, CHECK and FORMAT EXAMPLE sections, with the
line "FORMAT EXAMPLE (made-up, not the answer)" above the example.

**`prompts/passage-write.txt`** (Copy AI prompt: write a passage). The app fills in its
placeholders at the tap (`passagePrompt`):
- `{LEVEL}`: "HSK 1".
- `{MIN}` and `{MAX}`: 0.9 × and 1.1 × the chosen length, rounded.
- `{PARAGRAPHS}`: 2 for 100 boxes, 3 for 150 and 200, 4 for 300.
- `{TOPIC}`: the topic, or "an everyday topic that suits the level: home, family, school, food,
  weather, a day out".

It asks for:
- One natural, coherent passage (短文) for a learner at {LEVEL}: only words of {LEVEL} or lower.
- A short title: 2–8 characters, no punctuation.
- {PARAGRAPHS} paragraphs.
- {MIN} to {MAX} boxes in the sentences. Each character and each mark is one box; the title is
  not counted. The AI counts before answering.
- Varied, natural sentences in simplified characters.
- Chinese punctuation only: 。，、！？：；“”《》…… ——.
- Numbers in Chinese characters; years digit by digit (二零二六年). No Arabic digits, Latin
  letters, brackets, spaces or ·.
- An English translation of each sentence.
- ` ?` at the end of a line it is not sure of.

**`prompts/passage-copy.txt`** (Copy AI prompt: copy a passage). The input is a textbook text
(课文) in attached pages or photos, or a text pasted under the prompt. The AI:
- copies it exactly, in simplified characters, keeping its paragraphs
- in a dialogue, writes each turn as its own paragraph, starting with the speaker's name and "："
  (王方：你好！)
- puts the title, if there is one, on the `#` line
- drops instructions, exercise and page numbers, vocabulary boxes and translations
- uses printed pinyin only for the readings
- writes numbers as in the write prompt (3点 → 三点)
- ends a line with ` ?` when a character is unsure
- for a long text, stops after a complete paragraph with `# continue from paragraph N`
- with nothing to copy, answers `# nothing to copy: <reason>`

**TONE MARKS (both prompts, exactly these rules):**
- a. Each syllable with its dictionary tone. Never change a 3rd tone before another 3rd tone:
  你好 nǐ hǎo, 我有 wǒ yǒu, 很好 hěn hǎo.
- b. Neutral tones and r-endings as in the dictionary (péngyou, xǐhuan, 哪儿 nǎr, 这儿 zhèr).
- c. 不 bù → bú before a 4th tone (不是 bú shì).
- d. 一 yī → yí before a 4th tone (一个 yí ge); → yì before a 1st, 2nd or 3rd tone (一天 yì
  tiān, 一年 yì nián, 一起 yìqǐ). 一 stays yī as a digit or ordinal, in dates and at the end of a
  word (第一 dì-yī, 一月 yīyuè, 十一 shíyī).
- e. For 不 and 一, judge by the next syllable's dictionary tone, even when it is said neutral
  (一个 yí ge).
- f. 不 and 一 are neutral in doubled forms (是不是 shì bu shì, 看一看 kàn yi kàn) and in verb +
  不 + complement (对不起 duìbuqǐ). This overrides c and d.
- g. No other tone changes.

**How the pinyin is written:**
- Tone marks, never tone numbers.
- The syllables of one word written together (fángjiān).
- The first word and names capitalised.
- Marks in English form: 。→ `.`, ，and 、→ `,`, ！→ `!`, ？→ `?`, ：→ `:`, ；→ `;`; “ ” kept;
  …… → `…`.

**Reply format** (one code block). This is also the FORMAT EXAMPLE of both prompts
(`PASSAGE_PROMPT_EXAMPLE` in `passage.js`; tests check that both files contain it):
```
# 我的小猫 | Wǒ de xiǎo māo | My little cat
1 | 我养了一只小猫。 | Wǒ yǎng le yì zhī xiǎo māo. | I have a little cat.
1 | 它很喜欢睡觉。 | Tā hěn xǐhuan shuìjiào. | It loves to sleep.
2 | 下雨的时候，小猫不去外边。 | Xià yǔ de shíhou, xiǎo māo bú qù wàibian. | When it rains, the little cat doesn't go outside.
# total: 3
```
- `# title | pinyin | English`: the title. A `#` line without Chinese (`# Lesson 1`) only
  names the passage; there is then no title row.
- `paragraph | sentence | pinyin | English`: one line per sentence. A new paragraph number
  starts a new paragraph.
- `# total: N` counts the sentence lines (not the title).
- The example shows the rules: wǒ yǎng and hěn xǐhuan (3rd + 3rd unchanged), yì zhī, bú qù.
- None of its characters is in `tests/fixtures/sample_key.txt` (the house rule for format
  examples; a test checks).

## 7. Reading: `readPassage(text, fallbackName)` in `js/passage.js`

Forgiving like tab 1. Reuse `extract.js`: export what is needed (`normalize`, `splitLines`, the
code-block finder, the ` ?` flag reading, `EXAMPLE_MARK`). Don't copy its code.

**Tolerated input:**
- NFKC normalisation.
- A code fence: only the block is read, when it holds passage lines. Text around the block is
  ignored.
- Full-width `｜`, extra spaces, numbering such as `1.`.
- Missing pinyin or English columns.
- ` ?` at the end of a line: the "not sure" flag.

**Special lines and texts:**
- `# continue from paragraph N`: the answer is not loaded. Show the same message as tab 1
  (type "continue" in the AI chat, paste the next part under this one, read again).
- `# nothing to copy: …`: show its reason.
- The prompt pasted back (EXAMPLE_MARK), or exactly the example's sentences: "This only repeats
  the prompt's example".

**The sentence column:**
- The same characters as `boxText`: Chinese characters plus the 15 marks of `PUNCTUATION`; ASCII
  marks next to Chinese become Chinese; `...` becomes `…`. Also 〇.
- But **no trimming** of leading or trailing marks: a passage sentence may end with ： or ——
  (他说：). Add an option to `boxText` or a sibling function in `extract.js`.
- ASCII `"` and `'` in a sentence become “ ” and ‘ ’ alternately, opening first.
- A lone `…` or `—` becomes the two-box `……` or `——`.
- Anything else in the column (digits, Latin letters, brackets, ·, other signs) is **not
  printed**. It is listed in a warning, never dropped silently.

**Title and structure:**
- A trailing 。！？ is removed from the title, with a notice.
- Only the first title counts. A second title line gives the notice "only the first passage is
  used", and its sentences are ignored.

**Other inputs:**
- **Plain text** (no `|` lines): each non-empty line with Chinese is a paragraph, with no pinyin
  and no English. **(built)** Each paragraph is cut into sentences after 。！？ (closing quotes
  stay with their sentence), so the check list has one row per sentence. A reply in the column
  format where no sentence has pinyin or English is treated as plain too (one notice instead of
  a "No pinyin and no English" warning on every row), so a saved plain text reads back the same. A first line of at most 20 boxes with no end mark (。！？) is the title. The key
  needs pinyin, so it is off.
- A **word list** (tab 1's lesson format or its AI reply) is shown **the second way** (built
  December 2026, the owner's decision; a passage and plain text are the first way, unchanged).
  It is a word list when it has `|` columns and `= ` or `> ` lines, or when most lines with
  Chinese are `word | pinyin | meaning` lines (no punctuation in the Chinese column; a column
  of bare words without `|` stays plain text).
  - **Every line with Chinese is its own row**, in the file's order, repeats kept: the word,
    its `= ` example sentences and its `> ` / `>> ` parts. Each line is a paragraph of its own,
    so each starts a new row. A word gets 2 indent boxes, a `= ` or `> ` line 4 (in black and
    white, hatched; the legend says so).
  - Each line keeps its **own pinyin** (the pinyin as said: `yǒu → yóu` gives yóu, `ér → r`
    gives r, and a lone 儿 with `r` is aligned as `r`) and its **own English**. A part-of-speech
    column (`n.`) is left out of the English. Only the Chinese column goes in the boxes, so
    "day; sky" never becomes 天；.
  - Every `#` line is a lesson name (the first is the passage's name; never a title, so a
    second `#` line is not a second passage). `# total` is ignored (it counts words).
    `=>` and `==` lines are not rows.
  - The sentences carry `kind` ('word', 'example', 'part') and `indent` (2 or 4);
    `fromWordList` is true; the notice "Read as a word list: N line(s), each on its own row
    with its own pinyin." `toPassageText` writes it back in the word-list format, so a kept
    passage reads back the same. The answer key's sentence list starts a new group at each word.
  - Bài 12 (`tests/fixtures/bai12_wordlist.txt`): 73 rows, every line's pinyin aligned.
- A reply in the passage format whose lines mostly have no punctuation (a word list that the
  word-list test missed): "This looks like a word list: paste it on tab 1." (`wordList`).

```js
PassageResult = {
  name,          // the title, the `#` text, the file name, or "Untitled"
  title,         // { text, pinyin, meaning } or null
  sentences,     // [{ paragraph: 1|2…, text, pinyin, meaning, unsure, dropped: ['2', 'a'] }]
  total,         // the `# total` number, or null
  plain,         // true when read as plain text
  fromWordList,  // true for a word list (the second way: one row per line, kind and indent)
  wordList,      // true for a passage-format reply that looks like a word list
  continueFrom, nothing, echoedExample,
  notices,       // [text]
}
```
`toPassageText(passage)` writes the reply format back (for Save passage and localStorage).
Reading it again gives the same passage (test). **(built)** It keeps the ` ?` flags. A passage
without a title writes its name as a `#` line without its Chinese characters (a `#` line with
Chinese would become a title); localStorage keeps the name separately anyway.

## 8. The 稿纸 line rules (`passageRows`)

**Tokens:** every Chinese character and every mark is one box. `……` and `——` are two boxes (two
tokens).

**Title:** its own row, centred. The first box is `floor((C − n) / 2)` (0-based; C = boxes per
row, n = the title's boxes). A title longer than a row wraps from box 0, with an orange warning.

**Paragraphs:** each starts a new row with 2 empty **indent** boxes, then the text runs on to the
next rows. There is no new row per sentence.

**Line start:** these never start a row: ，。、；：？！”’》 (`NO_START`). When a row is full and the
next token is one of them, it **joins the last box of the row**, as in the guide's "RIGHT"
example. The token after it joins too, if it is also one of them (。” and ！”), at most 2. A
joined box is not shaded.

**Line end:** these never end a row: “‘《 (`NO_END`). When one would take the last box, that box
stays **empty** and it starts the next row.

**Pairs:** `……` and `——` are never split. When only one box is left, it stays empty and the pair
starts the next row.

**Pages:** the text flows from page to page like real 稿纸. A paragraph may continue on the next
page. The title row is the first row of the first page.

Every box gets a kind: `char`, `mark`, `indent`, `empty`, plus `joined: [marks]` on a box that
received marks.

## 9. Page layout (`layoutPassage(passage, { box, colour, parts })`)

The same shape as the other layouts: pages of `chars`, `grid`, `marks`, `texts` in pt from the
bottom-left (`MM`, `PAGE_HEIGHT` from `layout.js`; this spec gives mm from the page top). Pages
also get `fills` and `hatch` (§9.3).

### 9.1 Boxes and characters
- **Box lines:** each row's top and bottom edges across the row, and the vertical lines inside
  the row only. No line crosses a pinyin line. 0.6 pt. No dashed crosses.
- **Characters:** 0.8 × box, centred in their own box, in KaiTi. Marks come from the print font
  (`kaiRowFont`): its marks sit where mainland China writes them (。and ，lower left; ！and ？
  left of centre).
- **A joined box (§8):**
  - Its character is drawn at 0.9 × the normal size, with its centre 0.08 × box left of the box
    centre.
  - Each joined mark is drawn at the normal size, centred at x = the row's right edge
    + 0.2 × box, on the box's normal baseline. Its em box then starts 0.2 × box inside the last
    box, so the ink of 。 and ， (lower left of the em) crosses the grid's right edge, as in the
    guide.
  - Tune this once by rendering: the ink of 。 crosses the right edge and does not touch the
    character. A test checks it with a PyMuPDF pixmap.

### 9.2 Geometry (A4; mm from the page top)

| Box | Per row | Grid x | Pinyin line | Row pitch | Rows per page | Boxes per page |
|---|---|---|---|---|---|---|
| 10 mm (default) | 18 | 15–195 | 6 mm | 16 mm | 16 | 288 |
| 12 mm | 15 | 15–195 | 7 mm | 19 mm | 13 | 195 |
| 8.5 mm | 20 | 20–190 | 6 mm | 14.5 mm | 17 | 340 |

- **Header line**, print font, baseline 14 mm:
  - Left, from the grid's left edge: `<name>  ·  <part label>`, 12 pt black, shrunk to end
    15 mm before the grid's right edge.
  - Right, at the grid's right edge: `n/N` (the page of the whole PDF), 9 pt `#555555`.
- **Legend line:** 8.5 pt `#555555`, baseline 19.5 mm, shrunk to the grid width.
- **Rows:** the first pinyin line starts at 23 mm. Each row is a pinyin line followed by a row of
  boxes. Rows per page = `floor((280 − 23) / pitch)`: no box goes below 280 mm.
- The **pinyin line** has no lines in it (Phase 2 adds 四线三格).
- **Drawing order:** fills and hatch, then characters, then box lines, then texts. `draw.js`
  gains:
  - `fills`: rectangles drawn with `page.drawRectangle`, no border
  - `hatch`: lines in `style.hatch`
  - a character's own `scale` (default 1)
  - text `align: 'center'`
  
  Layouts without `fills` or `hatch` draw exactly as before.

```
我的房间  ·  写拼音 xiě pīnyīn · Write the pinyin above each character                 1/2
One box per character and per punctuation mark. Yellow = 2-box indent. Blue = punctuation box.
                                                            ← pinyin line, 6 mm (empty here)
┌──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┐
│  │  │  │  │  │  │  │我│的│房│间│  │  │  │  │  │  │  │    title row, centred
└──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┘
                                                            ← pinyin line
┌──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┬──┐
│▒▒│▒▒│这│是│我│的│房│间│。│我│的│房│间│不│大│，│很│漂│    ▒ = indent; 。 ， shaded
└──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┴──┘
```

### 9.3 Colours (`colour: 'colour' | 'bw'`)

| Element | Colour (default) | Black & white |
|---|---|---|
| Box lines, 0.6 pt | `#c0392b` | `#666666` |
| Indent boxes | fill `#fff3c4` | hatch: 3 lines `#8c8c8c`, 0.4 pt, no fill |
| Punctuation boxes (not a joined box) | fill `#dce9f7` | fill `#dcdcdc` |
| Characters and marks | black | black |
| Printed pinyin and the key's pinyin lines | `#1f4e8c` | black |
| Header | black | black |
| Legend, page numbers, English | `#555555` | `#555555` |

- **Hatch:** three lines parallel to the box's lower-left → upper-right diagonal: the diagonal
  itself, and the lines from the middle of the bottom edge to the middle of the right edge and
  from the middle of the left edge to the middle of the top edge. (The guide's pale yellow is
  about 95% white and vanishes on a mono printer; hence the hatch.)
- **Legend text:**
  - Colour: "One box per character and per punctuation mark. Yellow = 2-box indent. Blue =
    punctuation box."
  - Black & white: "One box per character and per punctuation mark. Hatched = 2-box indent.
    Grey = punctuation box."
- In black & white, **every colour in the PDF is a grey** (r = g = b). A test checks every
  drawing and text colour.

## 10. Checks (the beginner's safety net, as on tab 1)

**Red (Make PDF is off):**
- A character not in `data/font-chars.txt` (traditional or rare).
- No Chinese at all.
- More than 2,000 boxes: "Too long: ask for a shorter text, or copy it in parts."

**Orange (it still prints):**
- The AI's ` ?`.
- A character not in `data/common3500.txt` (〇 counts as common: it is not in that list, but it
  is the normal zero in years).
- No pinyin, or no English.
- A clause whose pinyin does not fit its characters (§11.2): "the answer key leaves it blank".
- Characters that are not printed (§7).
- A title longer than a row.

**Notices, shown once at the top:**
- The `# total` does not match the number of sentence lines.
- A summary of what is not printed.
- The title's full stop was removed; there is no title.
- Only the first passage is used.

## 11. Parts

Each part starts on a new page, in the order below. Page numbers run through the whole PDF.
File name `<name>_gaozhi.pdf`; the PDF title is the name.

### 11.1 写拼音 xiě pīnyīn · Write the pinyin above each character (practice)
Characters, shading and empty pinyin lines. Every page shows all its rows. Rows after the text
stay as empty grid (extra practice).

### 11.2 答案 dá'àn · Answer key

**The grid:** the same rows, with the pinyin printed:
- one syllable per box, centred over it, in the print font: 9 / 10 / 11 pt for 8.5 / 10 / 12 mm
  boxes, shrunk to the box width − 1 mm
- baseline 0.33 × the pinyin line's height above the box top
- in lower case (the list below keeps the AI's capitals)
- the title's syllables too
- nothing over a mark; a joined box gets its character's syllable

There are no grid rows after the last used row.

**`alignPinyin(text, pinyin)`** gives one syllable per box (`''` for a mark), or null. A wrong
syllable is worse than none: where it fails, that part of the key stays blank and the check list
warns. Never shift.
1. Cut the sentence into clauses at ，、；： and the pinyin at `, ; :` (final end marks
   ignored). **(built)** Also at 。！？ inside a sentence and `. ! ?` in its pinyin (a line that
   holds two sentences); when the counts differ, the whole sentence is aligned at once as before. When the counts match, align clause by clause: a failing clause is blank and the
   others print. Otherwise align the whole sentence at once.
2. Each clause: `splitPinyin(clausePinyin, clauseChars)` from `js/pinyin.js`. It treats marks as
   separators and accepts at most 200 letters.
3. **Erhua inside a sentence.** `splitPinyin` handles 儿 only at the end of its word. When step 2
   fails and the clause has 儿 after another character:
   - Take the final `r` off every pinyin word that cannot be cut with the `r` but can without it
     (zhèr, nǎr, yìdiǎnr, wánr; not èr 二, not nǚ'ér 女儿).
   - If the number of such words equals the number of those 儿, split the rest without those
     儿, and give each such 儿 `r`.
   
   Tests:
   - 这儿是我家。 / Zhèr shì wǒ jiā. → zhè r shì wǒ jiā
   - 我有一点儿累。 / Wǒ yǒu yìdiǎnr lèi. → wǒ yǒu yì diǎn r lèi
   - 我女儿二十岁。 / Wǒ nǚ'ér èrshí suì. → wǒ nǚ ér èr shí suì

**The sentence list** follows the grid. Its first baseline is 10 mm under the last used row. If
fewer than 3 sentences fit there, it starts on a new page.
- A heading: `<title>   <title pinyin>   - <English title>`, 12 pt black (without a title:
  `句子 jùzi · Sentences`).
- Each sentence on 3 lines, 5 mm apart:
  1. `n. <sentence>`: print font, 11 pt, black.
  2. Its pinyin as the AI wrote it: 10 pt, pinyin colour, +6 mm in.
  3. `- <English>`: 10 pt `#555555`, +6 mm in.
- 2.5 mm more between sentences; 4 mm more before a new paragraph. Each line is shrunk to the
  grid width.
- The lowest baseline is 283 mm. A sentence's 3 lines never split across pages. A new page has
  the same header, and the list goes on from baseline 28 mm.

## 12. Settings and storage

`chinese-handwriting-practice-1.settings` gets these keys:

| Key | Values | Default |
|---|---|---|
| `passageBox` | 10, 12, 8.5 | 10 |
| `passageColour` | 'colour', 'bw' | 'colour' |
| `passageParts` | { practice, key } | { practice: true, key: true } |
| `passageLevel` | 1–6 | 1 |
| `passageLength` | 100, 150, 200, 300 | 150 |
| `passageTopic` | text | '' |

- **One settings object:** `app.js` loads it and passes the same object to the tab. Two copies
  would overwrite each other's keys on save.
- **The passage:** `chinese-handwriting-practice-1.passage` = `{ name, text }`, where `text` is
  `toPassageText`; it is read again at start.
- As everywhere: never touch other keys, never `localStorage.clear()`.

## 13. Files and modules

**New files:**
- `js/passage.js`: no browser APIs (reader, rows, alignment, layout, prompt filling).
- `js/passage-tab.js`: the tab's screen.
- `js/pdf-maker.js`: the one worker, shared by tabs 2 and 3; one PDF at a time; replaces
  `startWorker` in `app.js`.
- `prompts/passage-write.txt`, `prompts/passage-copy.txt`.
- `tests/passage.test.js`.

**Changed files:**
- `index.html`: tab 3.
- `app.css`.
- `js/app.js`:
  - three tabs
  - uses `pdf-maker.js`
  - loads the two passage prompts at start
  - calls `initPassageTab({ settings, fontChars, common, prompts })` after `loadData`
- `js/sheet-worker.js`: sheetType 'passage'.
- `js/draw.js`: §9.2.
- `js/store.js`: settings, the passage key, `copyText`.
- `js/extract.js`: exports for reuse; the untrimmed box text.
- `tools/make_fonts.py` and the two fonts: §4.
- `sw.js`: run `python tools/make_precache.py`; it picks up the new files in `js/` and
  `prompts/`.
- `README.md`:
  - a "Tab 3 · Passage 稿纸" section
  - an iPhone check-list line: make a passage PDF, colour and black & white
- `CLAUDE.md`:
  - the status
  - "One page, three tabs"
  - files, settings and the module API
  - the font ranges
- `tests/draw.test.js`, `tests/browser/app.test.js`.

```js
// js/passage.js: no browser APIs
readPassage(text, fallbackName)   // -> PassageResult (§7)
toPassageText(passage)            // -> the reply format (Save passage, localStorage)
passagePrompt(promptText, values) // -> the prompt with {LEVEL} {MIN} {MAX} {PARAGRAPHS} {TOPIC} filled in
isPassageExample(passage)         // -> true when it only repeats PASSAGE_PROMPT_EXAMPLE
alignPinyin(text, pinyin)         // -> one syllable per box ('' for a mark), or null (§11.2)
passageRows(passage, columns)     // -> rows of boxes (§8): [{ title: bool, cells: [{ ch, kind, joined }] }]
layoutPassage(passage, { box, colour, parts }) // -> { style, pages } (pages also have fills, hatch)
passageStats(passage, options)    // -> { boxes, rows, pages: { practice, key } } for the summary
PASSAGE_BOXES                     // [10, 12, 8.5]
PASSAGE_PROMPT_EXAMPLE            // the example's title and sentences
NO_START, NO_END                  // '，。、；：？！”’》', '“‘《'

// js/pdf-maker.js: browser
makePdf(message, onProgress)      // -> Promise<{ pdf, pages }>; rejects while another PDF is being made
// worker message: { sheetType: 'passage', passage, passageOptions: { box, colour, parts }, title }
```

## 14. Definition of done (Phase 1): test each, report in the assessment

1. **Reader:**
   - The example.
   - A code fence, text around it, `｜`, numbering, missing columns, ` ?`, a wrong `# total`.
   - `# continue from paragraph N`, `# nothing to copy`.
   - A pasted-back prompt; the echoed example.
   - Plain text (title found or not); a word-list paste; a second title.
   - Characters that are not printed are listed (2, a, （, ·); 〇 is kept.
   - ASCII quotes → “ ”; a lone … → ……; a sentence ending with ： keeps it.
   - `toPassageText` round trip.
2. **Prompts:**
   - Both files contain the FORMAT EXAMPLE mark, the TONE MARKS rules and the example (it parses
     to `PASSAGE_PROMPT_EXAMPLE`).
   - The write prompt has every placeholder filled (no `{…}` left).
   - None of the example's characters is in `sample_key.txt`.
   - `alignPinyin` fits every example sentence.
3. **Line rules:**
   - Title centring, even and odd lengths.
   - The indent; a paragraph that exactly fills a row.
   - Each NO_START mark at a row end joins the last box; 。” joins as two.
   - “ and 《 never end a row; …… and —— never split.
   - Flow across pages.
4. **Geometry:**
   - Rows and boxes per page: 16/288, 13/195, 17/340.
   - The first pinyin line at 23 mm; box positions.
   - No line crosses a pinyin line.
5. **Alignment:** the §11.2 cases; a missing syllable blanks only its clause.
6. **PDF (PyMuPDF), for both parts, both colour modes and all three box sizes:**
   - UKai CN and Noto Sans SC are embedded as subsets.
   - The key's pinyin is centred over the right boxes.
   - The joined 。 crosses the right edge.
   - Colour: `#c0392b` lines and the two fills on the right boxes.
   - Black & white: only greys.
   - 〇 (二〇二六年) prints with no missing glyph, in the boxes (KaiTi) and in the key's sentence
     list (print font).
7. **Browser:**
   - Tab 3 reads a pasted reply, shows the check list with warnings, makes the PDF and saves
     `<name>_gaozhi.pdf`.
   - Both prompt buttons copy the filled prompt.
   - Settings and the passage survive a reload.
   - Tabs 1 and 2 pass all their old tests.
   - Offline after one visit (the new files are precached); nothing is fetched from another
     origin.

## 15. Phase 2 (only when the owner says go)

**Part 看拼音写汉字 kàn pīnyīn xiě hànzì · Write the characters.** Placed after part 1.
- The key's pinyin is printed (the title's too).
- The boxes are empty except for the marks, which are printed and shaded. Indents are shaded.
- The answer key checks it.

**Part 抄写 chāoxiě · Copy the passage.** As many blank pages as part 1:
- full grid, no title, no shading, no text
- legend: "Copy the passage: title centred, 2 empty boxes at each paragraph, one box per mark,
  no mark at the start of a line."

**Pinyin line: plain / 四线三格 sì xiàn sān gé** (setting `passageLines`):
- The pinyin line becomes 8 mm for every box size.
- Four lines in it, 1, 3, 5 and 7 mm below its top.
- Colours:
  - colour: `#e3a59d` 0.3 pt, the third line (the baseline) `#c0392b` 0.5 pt
  - black & white: `#b0b0b0` 0.3 pt and `#808080` 0.5 pt
- The key's pinyin sits on the third line.
- Rows per page: 10 mm 14 (252 boxes), 12 mm 12 (180), 8.5 mm 15 (300).

**Use my word list.** A tick box under the write prompt, shown when tab 1 has words.
- The prompt adds "Use as many of these words as fit naturally:" and the printed words of the
  list (depth 0, not sentences; `printedEntries`).
- The check list then says "Uses 12 of your 18 words · not used: 喂, 还". A word counts when its
  characters appear in a sentence.

Tests for each.

## 16. Later (not planned) and out of scope

**Later:**
- An on-screen 稿纸 preview.
- A box counter every 100 boxes in the right margin.
- Blank composition paper with only a title, for the owner's own writing (HSK 4–6).
- The line-start rule on the grid and sentence sheets. Today they cut every 12, 15 or 18 boxes
  (`addModelRows`, `sentenceLines`), so a ， or 。 can start a row.
- Sending the passage's sentences to tab 1.
- Comparing two AIs' copies of a textbook text.
- ？！ in one box.
- Colour-coded tones.

**Out of scope:**
- Calling an AI; OCR.
- Checking tones or the HSK level against a dictionary (it needs a data file).
- Traditional characters.
- Vietnamese letters with two marks (ệ ọ ồ …), for example in a list or passage name: the print
  font lacks them, and the owner does not need them.
- Arabic digits in boxes (real 稿纸 puts two digits in a box; that needs a new kind of token).
