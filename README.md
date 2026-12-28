# Hanzi Grid 田字格

Make Chinese handwriting practice sheets as PDF. Each word appears twice at the start of its
block: first in **KaiTi 楷体** (the handwriting shape you copy), then in the **print 黑体** shape you
see on screens and phones. Then come empty 田字格 boxes to write in.

It is a web app that installs like a normal app and then **works with no internet**.
Address: **https://johnbui765.github.io/CHINESE-HANDWRITING-PRACTICE-1/**

---

## 1. Install it (once)

You need the internet only for this step.

**Windows (Chrome or Edge)**
1. Open https://johnbui765.github.io/CHINESE-HANDWRITING-PRACTICE-1/
2. Click the **Install** icon at the right end of the address bar (a small screen with an arrow),
   or the menu ⋮ → **Install Hanzi Grid** (Edge: ⋯ → Apps → Install this site as an app).
3. Hanzi Grid now has its own window and a Start-menu entry.

**iPhone (Safari)**
1. Open https://johnbui765.github.io/CHINESE-HANDWRITING-PRACTICE-1/ in **Safari**.
2. Tap **Share** (square with an arrow) → **Add to Home Screen** → **Add**.
3. Open it once from the Home Screen while you are online, so it can save itself for offline use.

> On iPhone, the Home Screen app and Safari keep **separate** storage. Always use the Home
> Screen icon.

---

## 2. Make a sheet

### Tab 1 · Words (get the words)

Choose one way to bring in words:

- **Paste** any text and press **Read text**. Only Chinese words are kept; pinyin, Vietnamese,
  English and numbers are thrown away. A lesson list can carry pinyin, the part of speech and
  the meaning, the characters of a word (lines starting with `>`), and sentences, like this:
  ```
  # Bài 5
  女朋友 | nǚ péngyou | n. | girlfriend
  = 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.
  > 女 | nǚ | woman
  > 朋 | péng | friend
  > 友 | yǒu → you | friend
  哪 | nǎ | pron. | which
  你好！ | Ní hǎo! | Hello!
  国
  ```
  `yǒu → you` means: 友 is *yǒu* on its own, but said *you* in this word. A line starting with
  `=` is the example sentence of the word above it (see **Example sentences** below).
- **Open file…**: a `.txt`, a Word `.docx`, or a PDF that contains real text.
- **A worksheet that is only a picture** (a scanned PDF or a photo): the app cannot read
  pictures. Instead:
  1. Open **Ask an AI** at the top of the app. Choose **My pages** and tick what you want back:
     **Words** (every word with its part of speech, pinyin, meaning and its characters under
     it), **Check the part of speech and meaning already there**, **Example sentences** (1–3
     per word), **Sentences of the text** (every sentence with its pinyin as said, an English
     translation and its chunks). Words, Check and Example sentences are ticked when the app
     opens. Press **Copy prompt**.
  2. Open ChatGPT, Gemini or Claude, paste the prompt and attach the worksheet.
  3. Copy the AI's reply (the copy button of its code block is best), paste it into Hanzi Grid
     and press **Read text**.
  4. A long worksheet: if the AI's answer ends with `# continue from page N`, type *continue* in
     the AI chat. Paste the next part at the end of the **same** box, under the first part, and
     press **Read text** when the last part (ending with `# total`) is in.
  5. Even better: ask a second AI too, and paste its reply into **Compare with a second AI's
     reply**. Words where the two disagree are marked.

**Check every word.** You don't need to know Chinese for this: compare the **shapes**.

- **The AI's changes** (with **Check the part of speech and meaning already there** ticked): when
  the page printed a part of speech or a meaning that the AI found wrong, the AI fixes it and
  lists the change. The word shows an orange note with what the page had; press **OK** once you
  have read it (Edit changes it back). For your own list, the note waits: press **Use the AI's**
  or **Keep mine**.

- **Orange** = check this word: the AI was not sure, the two AIs disagree, the pinyin does not fit
  the number of characters, or a character is unusual (not among the 3,500 common characters).
- **Red** = must be fixed before printing: a character the app's fonts don't have (often a
  traditional character such as 國), or a text too long for one page.
- **Edit**, **↑ ↓**, **Merge ↓** (join with the next word) and **Delete** fix the list. Add a missing
  word in the box under the list. In **Edit**, a tone change is written with an arrow: `nǐ → ní`.
- The lines under a word (its characters, or a sentence's chunks) are indented. A word moves and
  is deleted together with them.
- **Rows**: how many empty rows each word gets: **1**, **3**, **6**, **Page** (a whole page) or any
  number.
- **Split** (on a word with two or more characters) keeps the word and lists its characters
  under it, so you practise both. **Unsplit** takes them away again. **Split all into
  characters** (under the list) does it for every word. Each character gets its syllable from
  the word's pinyin, with an orange note: tones can change inside a word (友 is *yǒu* on its
  own, but *you* in 朋友). To get each character's own pinyin and meaning, open **Ask an AI**,
  choose **My list**, keep **Fill in missing** ticked and press **Copy prompt**; paste it into an
  AI chat, then paste the AI's reply into the box on the Words tab and press **Read text**: it
  fills in your list instead of replacing it. It only fills what is missing (and the syllables taken from a word); pinyin,
  parts of speech and meanings you typed yourself are kept.
- **Parts of speech (词性 cíxìng)**: each word shows its part of speech after the pinyin, as the
  Chinese term, its pinyin and the English abbreviation: 名词 míngcí n. (noun), 动词 dòngcí v.
  (verb) and so on. The AI decides it: the worksheet and sentence prompts ask for it, and
  **Ask an AI** with **My list** and **Fill in missing** asks for the words that have none yet.
  Set phrases such as 你好 have none. The characters under a word have none (only words and the
  chunks of a sentence do). **Edit** lets you choose one or two, or "none". Open **Parts of
  speech · 词性 cíxìng** under the list for all 16 with their pinyin and English. Every sheet
  prints it: on small boxes in grey in the print row right after the word.
- **Example sentences** help you remember a word in context. Each word can have **1 to 3**.
  In **Ask an AI**, under **Example sentences**, choose how many per word (1–3), the level (HSK
  1–6) and the length:
  - **Each its own length** (the start): sentence 1, 2 and 3 each get a length, **Short** (up to
    12 boxes), **Medium** (13–20) or **Long** (21–30), and start as short, medium, long. The
    first sentence is the word's most common, natural use.
  - **All 1 line** or **All 2 lines** of the sentence sheet's boxes (box size on tab 2): every
    sentence the same length, for example all short or all long to practise writing.

  With **My pages** the sentences come with the words; with **My list** the prompt asks for
  the words of your list that still need them. Paste the AI's reply into the box on the Words
  tab and press **Read text**.
  - Each sentence has a **Print** tick. Untick the ones you don't want on the sheets: only
    ticked sentences are printed, and **Save list** remembers your choice.
  - On tab 2, **Print example sentence 1 2 3** with **Apply to every word** sets the ticks of
    every word at once: tick 1 and 2, press Apply, and every word prints its first two. You can
    still change a single tick afterwards on the Words tab.
  - The prompt lists only the words that still need sentences, each with how many
    (`女朋友 (2)`, or with each its own length `女朋友 (2: medium, long)`), and asks for sentences that fill your rows of boxes: for example 8–17 boxes
    for one line of 10 mm boxes (18 per row).
  - Filling in never replaces or doubles a sentence you already have. A sentence that is not
    the length of its place (each its own length), or does not fit your box size and lines (for example 20 boxes at 10 mm: 2 boxes on a second row, so
    every copy would waste a row) is **not added**, and the message names the word. Press the
    button again: it asks only for what is still missing.
  - Each sentence is shown under its word with the word **underlined** (check that the
    underline is under the same characters as the word); several are numbered. **Edit** lets
    you type, change or empty up to three sentences.
  - A sentence has at most 30 boxes (each character and each punctuation mark is one box).
  - Orange: the AI was not sure, the sentence does not contain the word, the pinyin or the
    English is missing or does not fit, an unusual character, a long English translation, or
    (on the sentence sheet) a sentence that does not fit your box size and length.
  - On the **large-box** sheet a word's **first** sentence with its Print tick on is written
    in the handwriting font (KaiTi) right under the word's two model rows, and printed small
    with its pinyin and English under the word's boxes. On a **Full page** layout every
    sentence is written there: a long one goes on a second (or third) row of 13 boxes, and its
    pinyin and English get a line each. On **Classic** only a sentence of 12 boxes or fewer is
    written there. The sentence rows are extra rows: they don't count as empty rows. All
    sentences are printed on the **sentence sheet**. The
    small-box sheet and the practice sheet do not show sentences.
  - Lists made with the earlier stopgap prompt (copies of a word with `>` and `>>`) are read
    into this form by themselves.
- **Grey rows** are repeats: every word or character is printed only the first time it appears
  (十 in 二十, 三十, 四十… is printed once). The grey rows stay so you can still read their
  pinyin (一 is *yí* in 一个 but *yì* in 一百). **Print again** prints one anyway.
- **Save list** saves the list as a `.txt` file (on iPhone: Save to Files). Open it again later
  with **Open file…**. The app also remembers the current list by itself, but files are safer.

### Tab 2 · Sheet (make the sheet)

**Page layout** (for the grid sheet and the sentence sheet):
- **Full page with pinyin strip** (the default): 7 mm margins and a blank 5 mm strip on top of
  every box to write the pinyin in. Fewer rows fit (small boxes: 18 rows of 19 boxes; large
  boxes: 13 per row). Every word gets exactly the empty rows you chose. When a word doesn't fit
  whole at the bottom of a page, it starts there and its last empty rows go on at the top of
  the next page, marked in grey "卖 (continued)". **Page** always starts a new page.
- **Full page**: the same, with square boxes (small boxes: 27 rows of 19).
- **Classic**: the sheets as before (small boxes: 26 rows of 18, with the header line). A word
  that doesn't fit whole starts a new page.

Print at **Actual size** (100%), not "Fit to page", so the boxes keep their size.

1. Choose the box size:
   - **Small boxes**: 10 mm, 18 per row, 26 rows per page, no pinyin; the part of speech in grey
     after the word.
   - **Large boxes**: 15 mm, 12 per row, a line above each word with its pinyin, part of speech
     and meaning. A
     word's short example sentence (if it has one) is written in KaiTi in a row under the model
     rows, and printed small with its pinyin and English under the word's boxes, the word
     underlined.
   - A sentence longer than a row carries on in the next row; each punctuation mark gets its
     own box, as on Chinese composition paper.
2. Press **Make PDF**, wait for "Done", then press **Save PDF**.
   - Windows: the PDF goes to your **Downloads** folder.
   - iPhone: the Share sheet opens: **Save to Files**, **Print**, or AirDrop.

The sheets are made for black-and-white printing on A4.

### The practice sheet

On tab 2, choose **Sheet type → Practice sheet** to get a test sheet instead of a copy grid:

- **Part 1 · Model list**: every word with its pinyin, part of speech and meaning (also your
  answer key).
- **Part 2 · Side B only**: pinyin and meaning with empty boxes; write the characters.
- **Part 3 · Mixed practice**: the words again in a new random order, in rounds. Sometimes the word
  is shown (write its pinyin and meaning on the line), sometimes the pinyin (write the word).
  Each word is asked both ways.

Choose the **box size** (14 mm like the original, or 12 / 10 mm to save paper) and the number of
**rounds** (1–5). Every time you press **Make PDF** the mixed part comes out in a new order.
Words without pinyin or meaning still print; tab 2 lists them so you can add them with **Edit**.
A sentence (or a word too long for a row) gets a whole row: its boxes across the page, with the
pinyin and translation under them.

### The sentence sheet

For practising whole sentences. On tab 2, choose **Sheet type → Sentence sheet**:

- Every sentence of your list gets its own block, once (the same sentence under two words is
  printed once). A word with three example sentences gets three blocks. The words themselves and their characters are not printed.
- Above the boxes: the word the sentence was written for, in KaiTi, with its pinyin, part of
  speech and meaning.
  In the sentence's KaiTi row and in the print row under it, the word stays **black** and the
  rest is **grey**, so you can find it by its shape.
- Then the sentence in KaiTi with the print form under it (a long sentence carries on to the
  next row), then empty rows to copy it, and under the boxes its pinyin and English (on two
  lines for a sentence of more than 15 boxes).
- Sentences from **Sentences of the text** (a worksheet's sentences) are printed too, with
  their chunks above them in KaiTi.
- **Box size**: 15 mm (12 per row), 12 mm (15 per row, best for long sentences) or 10 mm (18 per
  row). **Copies of each sentence**: 1–6; a sentence gets fewer when they would not fit on one
  page.
- Paper, with 2 copies: sentences of up to 12 boxes fit 3 per page in 15 mm boxes (4 in 12 or
  10 mm); longer ones 1 per page in 15 mm boxes, 2 per page in 12 mm boxes.
- Tab 2 lists the words that have no sentence to print yet: **Ask an AI** (My list, Example
  sentences) asks for them.
- The file is called `<list name>_sentences.pdf`.

### The grammar sheet

For a grammar point you talked through with an AI (在, 了, 的 / 地 / 得 …). It does not use your
word list; it has its own file.

1. At the end of your grammar chat, open **Ask an AI** at the top, choose **Nothing**, tick
   **Sum up a grammar chat** and press **Copy prompt**. Paste it into the same chat.
2. The AI answers with a file of tagged lines (`# 在 | zài | Grammar`, `pattern:`, `= ` examples,
   `note:`, `rule:`, `compare:`, `wrong:` / `right:`, `quiz:` …). Copy it.
3. On tab 2 choose **Sheet type → Grammar sheet**, paste the reply and press **Read text** (or
   **Open file…** for a saved `.txt`).
4. The app checks every line and lists the ones to look at, with their line numbers (orange:
   check it; red: left out, for example a character the fonts don't have). Everything else is
   printed.
5. **Make PDF**, then **Save PDF** (`<word pinyin>_grammar.pdf`). **Save file** keeps the text.

The sheet has a dark header with the word large in KaiTi, its pinyin, word classes and HSK level;
numbered sections; each pattern as chips (the grammar word in a dark chip); every example in
KaiTi with the grammar word **black** and the rest grey, its pinyin and English under it; tables
for `rule:` and `compare:`; shaded boxes for notes, tone changes and (amber, "not sure") `check:`
lines; the mistake struck through in red above its green correction; and the quiz, with its
answers on a page of their own at the end.

### The blank sheet

Pages of empty boxes, with no words: for free practice, dictation or copying from a book. It
does not need a word list.

1. On tab 2 choose **Sheet type → Blank sheet**.
2. Pick the **Box size** (10, 12 or 15 mm), the **Guide lines in each box** (田字格 tián zì gé,
   米字格 mǐ zì gé with the diagonals, or Plain) and the number of **Pages** (1–20).
3. **Page layout** above decides the pinyin strip: **Full page with pinyin strip** puts a blank
   strip on top of every box, **Full page** gives square boxes, **Classic** the wider margins.
4. **Make PDF**, then **Save PDF** (`blank_10mm_strip.pdf`, `blank_15mm.pdf` …).

Boxes per page (across × down):

| Box | Full page with strip | Full page | Classic |
|---|---|---|---|
| 10 mm | 19 × 18 | 19 × 27 | 18 × 26 |
| 12 mm | 16 × 16 | 16 × 23 | 15 × 21 |
| 15 mm | 13 × 13 | 13 × 18 | 12 × 17 |

### Tab 3 · Passage 稿纸

For writing a whole text on Chinese composition paper (稿纸 gǎozhǐ), the way a school essay is
written: one box for each character **and** each punctuation mark, the title centred, two empty
boxes at the start of each paragraph, and above every row a line to write the pinyin in. It works
on its own: the word list of tabs 1 and 2 is not needed.

1. **Get a passage.**
   - In **Ask an AI** at the top, **Nothing** + **Write a passage** asks an AI for a new passage.
     Choose the **level** (HSK 1–6), the **length** (about 100, 150, 200 or 300 boxes) and, if
     you like, a **topic** (我的房间, "my room") first.
   - **My pages** + **Copy the text onto 稿纸** asks an AI to copy a textbook text (课文) from
     photos of the pages, or from a text you paste under the prompt.
   - Paste the AI's reply into the box and press **Read text**. You can also paste any Chinese
     text, or **Open file…** (`.txt`, `.docx`, a PDF with real text). The box keeps the text, so
     you can fix something and press **Read text** again.
   - The pinyin is written the way a textbook prints it over each character: each syllable keeps
     its own tone (nǐ hǎo, not ní hǎo); only 一 and 不 change (yí ge, bú qù).
2. **Check the passage.** The title and every sentence, grouped by paragraph, in KaiTi with the
   print form under it, its pinyin and its English. Orange: check it (the AI was not sure, an
   unusual character, no pinyin or English, pinyin that does not fit, something that is not
   printed such as a digit or a Latin letter). Red: it can't be printed (a traditional or rare
   character, no Chinese at all, more than 2,000 boxes). **Save passage** saves it as a `.txt`
   file; the app also remembers it by itself.
3. **Make PDF.**
   - **Box size**: 10 mm (18 per row, the best for writing pinyin), 12 mm (15 per row, roomy) or
     8.5 mm (20 per row, like the guide; tight for handwritten pinyin).
   - **Colours**: **Colour** (red lines, yellow indent boxes, blue punctuation boxes) or **Black
     & white** for a black-and-white printer (grey lines, hatched indent boxes, grey punctuation
     boxes).
   - **Parts**: 写拼音 **Pinyin practice** (the passage with empty pinyin lines, then empty rows
     for more practice) and 答案 **Answer key** (the same rows with the pinyin printed, then every
     sentence with its pinyin and English). The answer key needs pinyin, so it is off for a plain
     text.
   - The file is called `<name>_gaozhi.pdf`. The handwriting font is the one chosen on tab 2.

The punctuation follows the rules of composition paper: ，。、；：？！”’》 never start a row (they
go into the last box of the row before, at its right edge), “‘《 never end a row, and …… and ——
are never split.

---

## 3. Updates

When a new version is published, it is used the **next time you open the app after closing all
its windows** (on iPhone: swipe the app away, then open it again).

A list saved with example sentences needs the version that has them: an older version reads the
sentences as extra words. A list with **long** sentences (more than 12 boxes) needs the version
with the sentence sheet: an older version leaves those sentences out. A list with **2 or 3
sentences per word** needs this version: an older one keeps only the first sentence of each word
(and saving the list there loses the others). Update the app on every
device (close and reopen it) before opening such a list there.

---

## 4. Check list for the iPhone (do this once after installing)

- [ ] Home Screen icon opens the app.
- [ ] Turn on **Airplane Mode**, open the app: it still works.
- [ ] **Ask an AI** → **Copy prompt**, paste it into Notes: the prompt is there.
- [ ] Paste an AI reply, press **Read text**: the words appear.
- [ ] **Open file…** → pick a `.docx` and a PDF that has real text from the Files app: the words
      appear.
- [ ] Make a sheet with **small** and with **large** boxes; **Save PDF** → **Save to Files**, and
      **Save PDF** → **Print**.
- [ ] Choose **Sentence sheet** and make a PDF of a list with example sentences.
- [ ] Choose **Grammar sheet**, paste a grammar file and make a PDF.
- [ ] Choose **Blank sheet** and make a PDF with and without the pinyin strip.
- [ ] On tab 3, paste a passage, make a passage PDF in **Colour** and in **Black & white**, and
      save both.

---

## 5. Publish it on GitHub Pages (for the owner of the repository)

1. The app lives in the repository `JohnBui765/CHINESE-HANDWRITING-PRACTICE-1`.
2. Put the project files in it (everything from the zip). Never add the `samples/` folder.
   **GitHub Desktop** → **Clone** `CHINESE-HANDWRITING-PRACTICE-1` → empty the cloned folder, except
   the hidden `.git` folder → copy the new files into it → **Commit to main** → **Push origin**.
   Uploading in the browser never removes the files a new version no longer has.
3. **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: main /
   (root) → Save.**
4. After a minute or two the app is at https://johnbui765.github.io/CHINESE-HANDWRITING-PRACTICE-1/

The app's identity on your devices is `/CHINESE-HANDWRITING-PRACTICE-1/` (its manifest `id`), and its
offline copies and saved settings are named after the repository too. If the repository is ever
renamed, devices treat it as a different app. Always open the address with the capital letters
exactly as above.

---

## 6. Where things come from (sources and licences)

- **KaiTi font:** AR PL UKai CN, © Arphic Technology, Arphic Public License. A cut-down copy is
  used (the characters of 通用规范汉字表, plus 〇); see `fonts/README.txt` and
  `fonts/LICENSE-ukai.txt`.
- **Print font:** Noto Sans SC (Regular), © Adobe, SIL Open Font License 1.1. A cut-down copy is
  used; see `fonts/README.txt` and `fonts/OFL-notosanssc.txt`. (Microsoft YaHei, the Windows
  font, may not be shipped inside a web app; Noto Sans SC is the same 黑体 style.)
- **Common characters:** 通用规范汉字表 (Table of General Standard Chinese Characters, State Council
  of China, 2013). Level 1 = `data/common3500.txt` (3,500), all levels = `data/common8105.txt`
  (8,105). Taken from
  [shengdoushi/common-standard-chinese-characters-table](https://github.com/shengdoushi/common-standard-chinese-characters-table)
  (`level-1.txt`, `level-2.txt`, `level-3.txt`) and checked against a second, independent copy:
  the npm package [togscc](https://www.npmjs.com/package/togscc) 1.3.1
  ([jaywcjlove/table-of-general-standard-chinese-characters](https://github.com/jaywcjlove/table-of-general-standard-chinese-characters)).
  Both give the same 8,105 characters in the same order; the counts are exactly
  3,500 / 3,000 / 1,605.
- **Libraries** (in `vendor/`, versions in `vendor/VERSIONS.txt`): @cantoo/pdf-lib and
  @cantoo/fontkit (MIT), JSZip (MIT), pdf.js (Apache-2.0).

---

## 7. For developers

Everything below is only for changing the app. The app itself needs no installation.

```
npm install                       # Playwright for the browser tests (dev only)
pip install -r tools/requirements-dev.txt
npm test                          # unit tests + browser tests (Chromium)
node tests/browser/server.js      # serve the app at http://localhost:8000/CHINESE-HANDWRITING-PRACTICE-1/
```

- `HANZI_PYTHON=/path/to/python npm test` chooses the Python used to check PDFs (PyMuPDF).
- Before publishing a new version: `python tools/make_precache.py` (updates the offline file list
  and version in `sw.js`).
- Re-make the fonts: `python tools/make_fonts.py`. Re-draw the icons: `python tools/make_icons.py`.
- Check a PDF: `python tools/check_pdf.py sheet.pdf`.
- `CLAUDE.md` is the full specification.

---

## 8. Licence

© 2026 JohnBui765. All rights reserved. This is not open-source software: you may open and use the app at its address, and anything else needs permission first. The full text, and the licences of the parts made by others, are in [LICENSE](LICENSE). Three lines near the top of `index.html` say the same to search engines and AI crawlers; keep them in every new version.
