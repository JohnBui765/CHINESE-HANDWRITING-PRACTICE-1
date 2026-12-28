# Hanzi Grid — offline Chinese handwriting practice sheets (PWA)

An offline web app (PWA) that turns a list of Chinese **words** into A4 writing-practice PDFs. For
every word the sheet shows the whole word in **KaiTi** (handwriting style), the same word in the
**print/screen** font directly below it, then as many empty 田字格 rows as the owner chooses for
that word. It runs in Chrome or Edge on Windows and in Safari on iPhone, and builds the PDF inside
the browser. A third sheet, the **sentence sheet**, prints the list's sentences (each word's
example sentence, and sentences read from a worksheet) to copy each one by hand as a unit, with
the phrase it was written for above it in KaiTi. Each word's **part of speech** (词性) is shown
and printed with it, as the Chinese term, its pinyin and the English abbreviation (`名词 míngcí
n.`), so the owner learns the Chinese grammar terms (see "Parts of speech").

The owner is an HSK 1 beginner who cannot yet judge whether a character is correct, so the app
must make checking possible by **shape**, not by knowledge of Chinese.

The program has two parts:

1. **Get the list.** Turn a source into a checked list of words.
2. **Make the sheet.** Turn the list into the practice PDF. This is the main job and must be exact.

Reading **picture-only** worksheets is outsourced. The app gives the owner a prompt. The owner
pastes it, together with the worksheet, into an AI chat app (ChatGPT, Gemini, Claude) and pastes
the reply back into the app. **The app itself never calls an AI, an API or another website.**

## How to work with me (read first)

- **Never `git commit` or `git push`.** When a milestone is done, give me a zip of the project
  folder (without `.git`, `samples/`, `node_modules/`, `.venv/`, `__pycache__/`,
  `tests/output/`) and a short assessment: what works, what was tested, what is left.
- **Show a plan before writing code**, and again before any large change.
- I'm learning to program. Explain decisions in plain English, briefly. No clever tricks where
  plain code works.
- Don't add dependencies beyond the lists below without asking.
- No network at runtime except loading the app's own files: no CDN, no web fonts from other
  sites, no analytics. After the first visit everything works with no connection.

## Tab 3 · Passage 稿纸 (Phase 1 built, December 2026)

The third tab lays out a Chinese passage (a title and paragraphs) on 稿纸 composition paper:
- one box per character and per punctuation mark
- the title centred, 2 indent boxes at each paragraph
- the national rules for punctuation at line starts and line ends
- a pinyin line above every row, to handwrite the pinyin in

Its parts are a pinyin-practice page and an answer key (textbook-style pinyin over each
character, then every sentence with its pinyin and English). It prints in colour like the
owner's guide, with a black-and-white switch.

The full spec is **`docs/passage-tab.md`**: the owner's decisions, the layout numbers, the
prompts, the module API and the tests. Read it before working on this tab. **Phase 1 is built;
Phase 2 (§15) only when the owner says go.** The sections below give a summary; the details stay
in `docs/passage-tab.md`.

## Ask an AI: every prompt option in one area (built December 2026)

The owner's decisions (after a first version with two chips per tab was reverted): one area,
`<details id="ask">` at the top of every tab (inside `<main>`, under the tab bar), open when
the app starts, folded to its top line after **Copy prompt** (the line says what was copied and
where to paste the reply; the tab where the reply goes opens). **Prompts are not merged into
new choices:** one box per prompt, and ticking more boxes adds those prompts' own rules, with a
part they share written once. `js/ask.js` decides which boxes go together and joins the files.

- **What you send with the prompt** (radio): **My pages** (worksheet or textbook pages),
  **My list** (the app adds the words of the list) or **Nothing** (the AI writes a passage).
  Changing it ticks that source's defaults. Source and ticks go back to the defaults each time
  the app opens; the settings under the boxes are kept (`settings`).
- **Boxes, the reply goes to the Words tab:**
  - **Words** (`prompts/worksheet.txt`) · **Check the part of speech and meaning already
    there** (new) · **Example sentences** (per word 1/2/3 = `exampleCount`, HSK level =
    `exampleLevel`, and the length: **each its own length** (the default) or **all 1 line** /
    **all 2 lines** = `exampleLines`, see "A length for each example sentence") · **Sentences
    of the text** (`prompts/sentences.txt`) · **Fill in missing** part of speech, pinyin, meaning (`prompts/pinyin-meaning.txt`, My list only).
  - With My pages, Check and Example sentences need Words (greyed with "Tick Words first").
    With My list, Check needs Fill in; Example sentences works alone (`prompts/examples.txt`).
- **Boxes, the reply goes to the Passage tab:** **Copy the text onto 稿纸** (My pages,
  `prompts/passage-copy.txt`) and **Write a passage** (Nothing, `prompts/passage-write.txt`, with
  `passageLevel`, `passageLength`, `passageTopic` under it). Ticking a Passage box unticks the
  Words boxes and the other way round: the Words tab's pinyin is as said (ní hǎo), the Passage
  tab's is textbook pinyin (nǐ hǎo), so they never share a prompt.
- **Defaults** (part of speech and examples first): My pages: Words + Check + Example
  sentences. My list: Fill in + Check + Example sentences. Nothing: Write a passage.
- A box greyed for another source says why ("Fills in your list: choose My list"). With My list
  each box says how many words it would ask about ("3 item(s) need it").

**How the prompt is built (no part twice):**
- One box alone is today's prompt file, word for word (tests check it). Words + Sentences is
  `prompts/worksheet-sentences.txt` (written once, every rule of both, one tone-change list,
  one "unsure" rule); Fill in + Example sentences is `prompts/pinyin-examples.txt`.
- Check and Example sentences are **additions** (`prompts/add-examples.txt`,
  `prompts/add-check-pages.txt`, `prompts/add-check-list.txt`): parts that start with
  `@@ name`. `section` goes before the TONE CHANGES section; `output` into OUTPUT (before its
  "- Last line" point); `check` at the end of CHECK (a prompt without CHECK gets one);
  `example` lines into the format example (`note:` under the heading, `after: <start of a line>`,
  `end:` before "# total"); `meaning-rule` and `label-rule` take the place of the worksheet's rule
  on printed meanings and its last point on printed labels. `{TONES}` in the examples section is
  `tones-own` (Words alone: "apply TONE CHANGES to the whole sentence … not g and h") or
  `tones-shared` (with Sentences). A prompt file changed so that a part no longer finds its
  place gives a clear message instead of a broken prompt.
- With My list, `listAskPrompt` (listedit.js) adds the list: Fill in lists what needs help (as
  before); Example sentences adds `(n)`; **Check lists every printed line with what it already
  has** (`女朋友 | nǚ péngyou | n. | girlfriend`, `> 友 | yǒu → you | friend`; a pinyin cut by
  Split is left out). A box with nothing to ask about adds nothing, so with one kind of help left
  the prompt is that one's file.
- Sizes: the default My pages prompt is about 13 KB; the biggest mix (Words + Sentences + Check
  + Examples) about 18 KB.

**Change lines (the Check box).** The AI keeps a printed (or listed) part of speech or meaning
that fits, replaces a wrong one, and reports each replacement, all together before `# total`,
with no `|` (so an older app skips them): `! 女朋友 part of speech: v. → n. because it names a
person`, `! 想 meaning: to think → to miss; to want because …`. A label in another form for the
same part of speech (名 for n.), a translated or shortened meaning, or a label it cannot read is
not a change. Both readers collect them in `ListResult.changes` (`{ word, field, from, to,
reason }`); tab 3 skips them. `attachChanges` puts each on the first printed entry with that word
that can have it (`entry.changes`, kept in localStorage, not in a saved list):
- From pages (a new list): the AI's value is already on the word line; the orange note says what
  the page had, with **OK** to hide it.
- From My list (filled in): the note waits, with **Use the AI's** and **Keep mine**
  (`resolveChange`); a notice at the top counts the ones waiting. Edit clears the notes.

**The Print tick.** Every example sentence on the check screen has a **Print** tick (on when
read). Only ticked sentences go on the sentence sheet (`printedExamplesOf`), and the first ticked
short one is the one under its word on the large-box sheet. An unticked one is shown struck
through; tab 2 says "2 of 3 example sentence(s) have their Print tick on". **Print example
sentence 1, 2, 3** on tab 2 (ticks + **Apply to every word**, `printByPlace`) sets every word's
ticks at once by place; single ticks still change afterwards. A saved list marks an
unticked sentence with a last column `not printed` (`= 她是我的女朋友。 | … | … | not printed`);
a list without the mark prints every sentence, as before. Tab 3 shows every line and drops the
mark.

**A length for each example sentence** (built December 2026, the owner's decision). In Ask an
AI the length list has **Each its own length** (`exampleLengthMode: 'each'`, the default),
**All 1 line** and **All 2 lines** (`'same'` with `exampleLines`, the old way, kept so all three
can be short or all long for writing practice). With each its own, one list per sentence
(`exampleLengths`, default short, medium, long) sets **Short** (up to 12 boxes; asked 6–11),
**Medium** (13–20; asked 14–19) or **Long** (21–30; asked 22–29), the same at every box size
(`lengthBoxes`, `lengthValues`). A sentence's place is its order under its word. Every example
prompt says the first sentence shows the word in its most common, natural use. The prompt files
have `{LENGTH}` and `{LENGTH_CHECK}` where the numbers were (`lineValues` gives the old wording).
With My list a word says which lengths it still needs: `女朋友 (2: medium, long)`
(`needLabels`). A reply's sentence that is not of its place's length is not taken in and is
named (`dropOffLengthExamples`; the places start after the sentences the word has); on the
sentence sheet the check screen marks one that is not its place's length (orange).

**Reading a reply:** an example line that an AI puts after a word's character lines still goes
to the word (in an AI reply only; in a saved list, `= ` under a `> ` line belongs to that part).

Older text in this file that names a button "Copy AI prompt: …" means the matching box in Ask
an AI: words + characters = Words; sentences = Sentences of the text; pinyin, part of speech &
meaning = Fill in missing; example sentences = Example sentences; write / copy a passage = Write
a passage / Copy the text onto 稿纸. Tab 2 no longer has the example settings or a copy button.

## Grammar sheet (built December 2026)

The fourth **Sheet type** on tab 2 (`settings.sheetType === 'grammar'`). It turns an AI's
summary of a grammar chat into a designed PDF, the look of the 在 mock-up the owner approved.
It does not use the word list: it has its own file (localStorage `chinese-handwriting-practice-1.grammar`,
`{ name, text }`), pasted or opened in the block `#grammar-options` with its own Read text /
Open file / Save file / Clear / Make PDF / Save PDF. With it chosen, the list's summary, notes
and buttons on tab 2 are hidden.

- **Prompt:** `prompts/grammar.txt`, the **Sum up a grammar chat** box in Ask an AI (source
  Nothing; never with Write a passage; `askTarget` = `'grammar'`, Copy prompt opens tab 2 on the
  Grammar sheet). The owner pastes it at the end of a grammar chat. The owner dropped the
  Vietnamese contrast: no `vietnamese:` tag.
- **Format** (one tag per line; `js/grammar.js` reads it): `# word | pinyin | Grammar`,
  `level: HSK n | spoken/written/both`, `intro:`, `## name | Chinese term | gloss`,
  `pattern: slot + word + slot`, `= hanzi | pinyin | English`, `note:`, `negative:` /
  `question:` (a pattern, then one `= `), `rule: a | b`, `compare: a | b`, `tone:`, `wrong:` then
  `right: hanzi | pinyin | English`, `quiz: hanzi with ＿ | answer | English`, `check:`. Code
  fences, full-width `｜` and `：`, Kangxi radicals and `=>` arrows are accepted.
- **Check** (`readGrammar(...).problems`, `{ line, kind, message }`): unknown tag, a line with
  no tag, wrong `|` count, an example of more than 30 characters, pinyin that does not fit,
  an example without the title word, a pattern without exactly 3 examples, a negative/question
  without one, `wrong:` without `right:` (and the other way), a quiz without a gap or answer,
  symbols the fonts can't print (shown as ?). These are orange and the line is still printed.
  A Chinese character not in `data/font-chars.txt` is red and that line is left out.
  Everything else prints (the owner's decision).
- **Layout** (`js/grammar-sheet.js`, `layoutGrammar(doc, { measure })`): 15–195 mm, content
  from 15 mm to 282 mm. Header band navy `#1f2a44` with the word in the handwriting font (46
  pt), pinyin, word classes (from section terms read as parts of speech) and level, a red
  badge. Numbered sections (red circle). Patterns as chips (Chinese slot dark, English slot
  light). Examples: a red bar, KaiTi 17 pt with the title words (and a section's `compare:`
  words) black `#000` and the rest 70% grey `#4d4d4d`, punctuation in the print font, pinyin
  and English under. `rule:`/`compare:` two-column tables. `intro:`/`note:`/`tone:` shaded
  boxes, `check:` amber. `wrong:` struck through in red with ✗, `right:` with a green ✓ (both
  drawn as lines: the fonts have no ✓). Quiz with a gap line; the answers on a last page of their
  own. Blocks never split; a heading stays with what follows; quiz questions stay together.
- The layout needs text widths: the worker passes `fontMeasure(fontkit fonts)` (glyph advance
  sums, the same pdf-lib uses); without it (tab 2's page count) widths are estimated.
- `draw.js` gained `page.shapes` (rect with `radius`/`border`, circle), `t.bold` (the regular
  font drawn twice a hair apart: there is no bold font) and `style.cap: 'round'`.
- File `<word pinyin>_grammar.pdf`; PDF title and footer `Grammar · 在 zài`.
- Tests: `tests/grammar.test.js`. Not built: copy boxes under the examples.

## Blank sheet (built December 2026)

The fifth **Sheet type** on tab 2 (`settings.sheetType === 'blank'`, the owner's decision): pages
of empty boxes, no words, for free practice, dictation or copying from a book. It needs **no word
list** (`sheetProblem` returns nothing for it; Make PDF works with an empty list), and the list's
notes (example note, no part of speech, Print example sentence) are hidden.

- **Settings** (block `#blank-options`, `js/blank-sheet.js`): `blankBox` 10 / 12 / 15 mm (default
  10), `blankGuide` `tian` 田字格 (default; the dashed cross of the other sheets), `mi` 米字格 (the
  cross and both diagonals) or `plain`, `blankPages` 1–20 (default 1, `clampPages`).
- **The pinyin strip comes from Page layout** (no switch of its own): `full-pinyin` = 7 mm
  margins and a 5 mm strip on top of every box (thin `#b0b0b0` line under it, no guide lines in
  it); `full` = 7 mm margins, square boxes; `classic` = 15 mm side margins, grid between 20 and
  280 mm. Page layout is shown for the blank sheet.
- **Geometry** (`blankGeometry(box, pageLayout)`): as many whole boxes as fit across (196 mm, or
  180 mm on Classic) and whole rows down (7–285.5 mm, or 20–280 mm), the grid centred both ways.
  Across × down: 10 mm 19 × 18 / 19 × 27 / 18 × 26 (with strip / full / classic), 12 mm 16 × 16 /
  16 × 23 / 15 × 21, 15 mm 13 × 13 / 13 × 18 / 12 × 17.
- Lines: 10 mm boxes the small-box style, 12 and 15 mm the large-box style (as the sentence
  sheet). Full page: the footer lined up with the grid at 288.5 mm (`fullFooter`); Classic: the
  usual footer at 291 mm.
- Footer name and PDF title `Blank sheet · 10 mm · pinyin strip` (`blankTitle`; 米字格 or plain
  boxes added when chosen); file `blank_10mm_strip.pdf`, `blank_15mm.pdf`,
  `blank_12mm_mizige.pdf`, `blank_12mm_plain.pdf` (`blankFileName`).
- The worker: `sheetType: 'blank'` with `blank = { box, pageLayout, pages, guide }` →
  `layoutBlank` (same page shape as `layoutSheet`; draw.js unchanged).
- Tests: `tests/blank-sheet.test.js`; a browser test at the end of `tests/browser/app.test.js`.

## Page layout: full page and a pinyin strip (built December 2026)

The owner's decision: a setting **Page layout** on tab 2, under Handwriting font
(`settings.pageLayout`, `PAGE_LAYOUTS` in `js/layout.js`), for the **grid sheet** and the
**sentence sheet** only (passage, practice and grammar sheets stay as they are; the group is
hidden for practice and grammar). First built with 1 cm margins (08a87cb); the owner then
asked for the edges of their printer-tested file (about 7 mm) and no wasted space.

- **`full-pinyin` (the default): Full page with pinyin strip.** The full page below, and every
  row is a tall rectangle: a 5 mm blank strip on top (`STRIP_MM`, to handwrite the pinyin; no
  dashed lines in it, a thin `#b0b0b0` line under it, `marks` of kind `strip`), then the square
  田字格 box, which keeps its size. Characters are centred in the square.
- **`full`: Full page.** 7 mm margins (`FULL_MARGIN`) on every side; content between 7 and
  285.5 mm from the top; the footer at 288.5 mm (`FULL_FOOTER_Y`), lined up with the grid. As
  many whole boxes per row as fit in 196 mm, centred (`fullColumns`: 10 mm 19, 12 mm 16, 15 mm
  13). Square boxes.
- **Pages flow on the grid sheet's full layouts** (the owner's decision, 28 Dec 2026; it replaced
  padding the last block on each page down to the bottom, which made 5 empty rows look like 13):
  every word gets exactly its empty rows. A word starts where the page is when its model rows,
  its example rows and at least one empty row fit there (all its rows when it has none); the
  empty rows that don't fit go on at the top of the next page as a piece with `continued: true`
  in `blocks` (`flow` in layout.js). Large boxes: the piece's label is `卖   (continued)` in
  grey `#666666` (`continuedText`; more than 12 characters end in …), no characters. Small boxes:
  the same text, 7 pt grey, 1.3 mm above the grid (in the top margin), a block line on top.
  "Page" always starts a new page. Model and example rows never split, so a blank band can stay
  when the next word's model + example rows + 1 row don't fit. Classic: blocks never split, as
  before.
- **Example sentences on a full page** (`exampleLimit`, `exampleRows(item, boxSize,
  pageLayout)`): the first ticked example is written under its word whatever its length (up to
  30 boxes), on as many rows of 13 as it needs (14–26 boxes 2 rows, 27–30 3). One row: the
  line under the grid as before. More (`exampleUnderLines`): the pinyin on one line and
  `- English` 4.5 mm under it (the sentence is in the boxes); then the grid ends by 276 mm and
  the cut line is 11 mm under it (`FULL_GRID_TO_CUT_TWO`). Classic keeps 12 boxes.
- **`classic`: the sheets as described in the rest of this file.** Every layout function takes
  `pageLayout` as its last argument and defaults to `classic`, so older tests and callers are
  unchanged; an unknown name is `classic`.
- `gridGeometry(boxSize, pageLayout)` gives the numbers. Small boxes: 19 columns (x 10–200 mm),
  no header line, as many rows as fit centred in 7–285.5 mm: 27 rows from 11.25 mm ("Page" 25),
  or 18 rows of 15 mm with the strip ("Page" 16). Large boxes: 13 columns (x 7.5–202.5), first
  label at 11 mm, grid 2.5 mm under it, between blocks 3 mm grid → cut line (6.5 with an
  example line), 5 mm cut line → label: 10.5 mm from grid to grid (classic 16.5). A grid ends by
  280.5 mm with its example line under it, 285.5 mm without. 17 rows ("Page" 15), or 13 rows of
  20 mm with the strip ("Page" 11). Changing the layout keeps "Page" a whole page and lowers
  rows above the new most, as the box size does.
- Sentence sheet (`layoutSentences` `options.pageLayout`; `sentenceColumns`, `sentenceLines`,
  `maxCopies`, `copiesFor`, `sentenceTooLong` take `pageLayout`): 13 / 16 / 19 boxes per row
  in 15 / 12 / 10 mm, centred; phrase baseline 12.5 mm, grid 2.5 mm under it, pinyin and English
  4 mm under the grid and 4 mm apart, cut line 1.5 mm under them, next phrase 6.5 mm under the
  cut line; lowest baseline 285 mm; the last block on a page grows to the bottom. The fit checks
  and the example prompts keep the classic rows (12 / 15 / 18): what fits those fits wider rows.
- A full layout returns `footer: { y, left, right }` (points): draw.js puts the footer there.
  Without it the footer stays at 291 mm, x 15–195 mm.
- Words started per page (empty rows 1 / 3 / 6): small classic 8 / 5 / 3, full 9 / 5 / 4, with
  strip 6 / 4 / 2; large classic 4 / 2 / 2, full 5 / 3 / 2, with strip 4 / 2 / 2. Bài 13 (45 words,
  large boxes, strip, 5 empty rows, example 2 ticked): 45 pages before flowing, 33 after. Sentences per page
  (12 boxes, 2 copies) in 15 / 12 / 10 mm: classic 3 / 4 / 4, full 3 / 4 / 5, with strip 2 / 3 / 3.
- Tests: `tests/page-layout.test.js`.

## Tech stack (fixed)

- Plain HTML, CSS and JavaScript ES modules (`<script type="module">`). No framework, no
  TypeScript, no bundler: the files in the repo are exactly the files the browser loads.
- Browsers: Chrome or Edge on Windows 10/11, installed as an app; Safari on iPhone (iOS 17 or
  newer), added to the Home Screen.
- **Runtime libraries** live in `vendor/`, each with its licence file. Exact versions are listed in
  `vendor/VERSIONS.txt`. Never load them from a CDN.
  - Vendor files end in `.js`, never `.mjs` (some web servers send `.mjs` with the wrong type,
    and a module with the wrong type does not load).
  - `@cantoo/pdf-lib` 2.11.1 (MIT): writes the PDF. `vendor/pdf-lib.esm.min.js`.
    Do **not** use the original `pdf-lib` (unmaintained since 2021; its font subsetting dropped
    most Noto Sans SC characters in tests) or jsPDF (cannot read `.ttc`, ~50× slower here).
  - `@cantoo/fontkit` 2.0.12 (MIT): reads the fonts for pdf-lib. Its
    browser file imports other packages by name, which a browser cannot resolve, so it is
    turned into one file **once, when vendoring**:
    `npx esbuild@0.28.2 node_modules/@cantoo/fontkit/dist/browser-module.mjs --bundle --format=esm --minify --outfile=vendor/fontkit.esm.min.js`.
    Import it as `import * as fontkit from '../vendor/fontkit.esm.min.js'` and use
    `fontkit.default ?? fontkit`.
    Write the exact command in `vendor/VERSIONS.txt`.
  - `jszip` 3.10.2 (MIT or GPL-3.0; we use MIT): reads `.docx` files. `vendor/jszip.min.js`.
    Import it for its side effect (`import '../vendor/jszip.min.js'`), then use
    `globalThis.JSZip`.
  - `pdfjs-dist` 6.4.299, **legacy build** (Apache-2.0; the legacy build is the one Safari
    needs): reads PDFs that contain real text. `vendor/pdfjs/pdf.min.js` and
    `vendor/pdfjs/pdf.worker.min.js` (copied from `legacy/build/*.min.mjs`, renamed), and
    `vendor/pdfjs/cmaps/` (needed for Chinese text). Load it only when the owner opens a PDF
    (`await import(...)`).
- **Dev-only tools** (never shipped, never needed by the owner):
  - Node 22: `node --test` for unit tests (built in, no test library).
  - `playwright` 1.56.1 (Node package, pinned in `package.json` `devDependencies`; it matches
    the Chromium build installed in the dev container) for browser tests.
  - Python 3.12+ with `fonttools` (make the font subsets) and `pymupdf` (check the test PDFs).
    Pinned in `tools/requirements-dev.txt`.
  - `esbuild` 0.28.2, only for the one vendoring command above.
  - **Running the tests in a Claude cloud session** (checked in December 2026). There is no
    `node_modules/` there.
    - Unit tests: `node --test tests/*.test.js`. The PDF checks skip without PyMuPDF: make a
      venv from `tools/requirements-dev.txt` and set `HANZI_PYTHON` to its `python`.
    - Browser tests: don't `npm install` or `playwright install`; a different Playwright does
      not find the session's Chromium. Use the preinstalled Playwright
      (`node -e "console.log(require.resolve('playwright'))"` shows where; it was
      `/opt/node-tools/node_modules`). Copy the project (without `.git`) to a scratch folder,
      link `node_modules` there to that folder, and run
      `node --test --test-concurrency=1 tests/browser/*.test.js` in the copy.
    - The two tests that need `samples/` skip.
    - Seen on 2026-12-17: some sessions have Playwright 1.63 in `/opt/node-tools` but **no
      Chromium** (`/opt/pw-browsers` missing, downloads blocked). The browser tests can't run
      there; say so in the assessment rather than installing a browser.
    - Both test sets write PDFs to `tests/output/`: delete it before making the zip.
- **Long jobs never freeze the page.** Building the PDF runs in a Web Worker
  (`js/sheet-worker.js`, `new Worker(url, {type: 'module'})`). Only the page touches the screen;
  the worker posts progress messages (`postMessage`) that the page shows. This is the browser
  version of the worker / queue / poll pattern in `reference/img2word.py`. Reading a large PDF
  uses pdf.js, which has its own worker.

## Hosting and offline

- Public repo `johnbui765/CHINESE-HANDWRITING-PRACTICE-1`, published with GitHub Pages from the `main` branch root:
  `https://johnbui765.github.io/CHINESE-HANDWRITING-PRACTICE-1/`.
  - The old private repo `CHINESE-HANDWRITING-PRACTICE` stays private. Its history contains a
    third-party worksheet PDF. Never copy `samples/` into the public repo.
- **All my PWAs share one origin** (`johnbui765.github.io`). That means they share Cache Storage,
  localStorage and IndexedDB. So (the name `hanzi-grid` was already taken in the account, so the
  app uses the repo name for its id and both prefixes: repo names are unique, so the prefixes
  are too):
  - `manifest.webmanifest`: `"id": "/CHINESE-HANDWRITING-PRACTICE-1/"` (never `"./"` or `"/"`: `id` resolves
    against the site root, not the app folder), `"start_url": "./"`, `"scope": "./"`,
    `"display": "standalone"`, name and short name `Hanzi Grid`, icons 192 × 192 and 512 × 512
    (plus a maskable one). `index.html` also links a 180 × 180 `apple-touch-icon` for iPhone.
  - Service worker `sw.js` in the app folder, registered with scope `./`.
    - Cache names start with **`chinese-handwriting-practice-1-`**: `chinese-handwriting-practice-1-<VERSION>`. `VERSION` (a fingerprint
      of all app files) and the `PRECACHE` list are written into `sw.js` by
      `python tools/make_precache.py`. Run it for every release.
    - On install: cache every file in `PRECACHE` (all app files, `vendor/` without licences,
      the two served fonts, `prompts/`, `data/common3500.txt`, `data/font-chars.txt`,
      `icons/`). Not `samples/`, `tests/`, `tools/` or `fonts/source/`.
    - Look things up only in this app's own cache (`caches.open(CACHE)`), never with
      `caches.match()`, which searches every app's caches.
    - On activate: delete only caches whose name starts with `chinese-handwriting-practice-1-` and is not the current
      one. Never touch any other cache.
    - On fetch: cache first, then network.
    - No `skipWaiting()`: a new version is used the next time the app is opened after all its
      windows are closed. The README says so.
  - localStorage keys start with **`chinese-handwriting-practice-1.`**. Never call `localStorage.clear()` and never
    read or delete keys without that prefix. No IndexedDB.
  - Ask once for persistent storage (`navigator.storage.persist()`); ignore the answer.
- On iPhone, the Home Screen app and Safari have **separate** storage. The README says so.

## Fonts

- **The handwriting font has two choices** (`js/kai-font.js`, setting `kaiFont`, chosen under
  "Handwriting font" on tab 2). The choice is used everywhere: the previews on both tabs and
  every PDF.
  - **`kaiti` (default): Windows' own KaiTi (楷体), read from the owner's computer** with the
    browser's Local Font Access (`window.queryLocalFonts()`, Chrome and Edge on a computer only).
    The browser asks once ("Allow KaiTi" button, or the first "Make PDF"); the question needs a
    click. The bytes stay in memory: they are added to the page as the CSS font `HG KaiTi` and
    sent to the worker once. **KaiTi is never copied into the repo or the app** (Microsoft's
    licence). Its embedding setting allows embedding (`fsType` 8), so the owner's own PDFs may
    carry the subset. KaiTi 5.03 has all 7,803 characters of `data/font-chars.txt`; the worker
    still checks every character and stops with a clear message if one is missing.
  - **`ukai`: the backup**, below. Used on every device that can't read KaiTi (iPhone, Safari,
    Firefox, a computer without KaiTi, permission refused). The app never switches quietly:
    the status line under the choice says which font is in use and why, and "Done" names it.
  - KaiTi and UKai put a character's centre at nearly the same height (0.36 and 0.40 of the
    size above the baseline), so the layout is the same for both.
- **Backup handwriting font:** `fonts/ukai-cn.ttf`, a subset of AR PL UKai CN (face 0 of `fonts/source/ukai.ttc`).
  It draws 7 characters in the older Taiwan form (真 慎 填 嗔 瞋 稹 滇 with 眞); KaiTi doesn't.
  - Characters: those of the 8,105 in 通用规范汉字表 (`data/common8105.txt`) that the font has.
    196 of the 8,105 lie outside U+4E00–9FFF and U+3400–4DBF (Extension B and later); the app
    never reads those, so they are left out (7,909 remain). Plus **〇** (U+3007, the zero in
    二〇二六年), which is not in the table but is written in a box on tab 3 (added on
    2026-12-17; no other glyph changed). UKai lacks 107 of the 7,909 (rare
    level-3 characters); Noto Sans SC has them all.
  - Made by `tools/make_fonts.py` with fontTools `pyftsubset`. The script prints how many of
    the 8,105 characters each font lacks.
  - Arphic Public License conditions: the subset file carries a notice in its `name` table
    (description) saying it is a modified version reduced to the 8,105 characters of
    通用规范汉字表, made with fontTools on <date>; `fonts/README.txt` says the same;
    `fonts/LICENSE-ukai.txt` ships unchanged; the public repo keeps the subset freely
    available. Keep the font name.
- **Print:** `fonts/noto-sans-sc.ttf`, a subset of **Noto Sans SC Regular**. Source:
  `fonts/source/NotoSansSC[wght].ttf` (the variable font from `github.com/google/fonts`,
  `ofl/notosanssc`). Its default weight is Thin (100), so `make_fonts.py` first takes the
  Regular weight (400) with fontTools' instancer, then cuts it down.
  - Characters: the same 8,105, plus what the labels and header need: U+0020–007E,
    U+00A0–024F (includes all pinyin tone letters such as ǎ ǐ ǒ ǔ ǚ), U+0300–036F,
    U+2010–2027, U+3000–303F, U+FF01–FF5E.
  - Licence: SIL Open Font License. Ship `fonts/OFL-notosanssc.txt` with it.
  - Microsoft YaHei is not used: Windows fonts may not be shipped in a web app. Noto Sans SC is
    the same 黑体 style; it is what Android phones show.
- The original full fonts stay in `fonts/source/` for re-making the subsets. They are not cached
  by the service worker.
- Both subsets have the characters of the 16 part-of-speech terms (名词 … 后缀); a test checks.
- Both subsets also have the sentence punctuation `。，、！？：；“”‘’《》…—` (one box each); the
  print font also has `→` (the pinyin as said: `nǐ → ní`). A test checks both.
- **On screen:** both subset files are loaded with CSS `@font-face` and used for the previews on
  the check screen; the handwriting previews use `var(--kai-family)`, which points at KaiTi when
  it is in use. Nothing is drawn as an image.
- **In the PDF:** `pdfDoc.registerFontkit(fontkit)`, then `embedFont(bytes, {subset: true})`, so
  each PDF contains only the characters it uses.
- **Glyph check before printing:** every character of every word must exist in **both** fonts.
  `make_fonts.py` writes `data/font-chars.txt`: every Chinese character both subset fonts have
  (7,803: 7,802 of the table, plus 〇). The check screen looks characters up in it, so the page never has to load the fonts
  into fontkit. A missing character is a red error ("not in the app's fonts: a traditional or
  rare character?").

## One page, three tabs

**Tab 1 "1 · Words"** → **Tab 2 "2 · Sheet"**, and **Tab 3 "3 · Passage 稿纸"** (on its own;
it needs no word list). The labels are short so the three tabs fit one line on a 375 px wide
phone (ids `tab-words`, `tab-sheet`, `tab-passage`; `showTab(name)`). The layout must work on a
phone screen (one column, big touch targets) and on a PC.

**Tab 3 in short** (details in `docs/passage-tab.md`): paste the AI's reply (two prompts: write
a passage at HSK 1–6 of about 100–300 boxes; copy a textbook text), any Chinese text, or a
word list (shown the second way: every line of the file is its own row, in order, with its own
pinyin and English; a word after 2 indent boxes, its `= ` and `> ` lines after 4), or
open a file → a check list (title, then each sentence by paragraph, with warnings and errors) → Make PDF
with box size 10 / 12 / 8.5 mm, colour or black & white, and the parts 写拼音 (pinyin practice)
and 答案 (answer key). File `<name>_gaozhi.pdf`. The passage is kept in localStorage. The
answer key's pinyin is textbook-style (no 3rd-tone change; 一 and 不 changed), and an r-ending's
儿 gets `r` (这儿 zhè r, also at a clause end: 在那儿 zài nà r; 女儿 stays ér).

### Part 1: Get the list

**Inputs:**

1. **Paste box.** Paste an AI reply, a lesson list or any text.
   - If at least one line looks like `number | …` (half-width `|` or full-width `｜`), read the
     text as an **AI reply** (see below). Otherwise read it as plain text.
2. **Open file** (a normal file picker): `.txt`, `.docx`, `.pdf` with real text inside.
3. **Picture-only PDFs and photos are not read by the app.** If a PDF has no Chinese text on any
   page, or the owner picks an image file, say so in plain words: "This PDF is a picture, there is
   no text inside. Use Ask an AI at the top (My pages), then paste the AI's reply here."
4. **Ask an AI** (see its section above): **Copy prompt** copies the prompt for the ticked boxes.
   The prompt files are loaded when the app starts, so the copy happens directly inside the tap
   (iPhone requires that). If copying fails, show the prompt in a box with "Select all" so the
   owner can copy it by hand.
5. **Optional second paste box: "Compare with a second AI's reply."**

**Rules for reading text:**

- First apply Unicode `NFKC` normalisation (`text.normalize('NFKC')`). Some PDFs store simple
  characters as *Kangxi radical* code points (U+2F00–U+2FDF) that look identical. For example,
  ⼥ U+2F25 must become 女 U+5973. Without this, the range filter below silently drops them.
- Keep only CJK Unified Ideographs (U+4E00–U+9FFF), Extension A (U+3400–U+4DBF) and 〇
  (U+3007, the zero in 二〇二六年; every check and regex in the app accepts it, and it counts
  as a common character).
- A **word** is one run of consecutive Chinese characters. Pinyin, Vietnamese, English, numbers,
  punctuation and spaces separate words and are discarded (except in the `|` columns described
  under "Lesson format" and "Reply format", where a sentence keeps its punctuation).
- Reading text never splits words into single characters. The owner can split them on the
  check screen (**Split**, **Split all**, see below).
- Keep the order of first appearance. Remove repeated **words**, and say how many were removed.
  The same character may appear in several different words.
- **List name:** the first `#` line. If there are several (Bài 3, Bài 4), use "Bài 3–4". With
  no `#` line, use the file name without its extension, or "Untitled" for pasted text. It is
  always editable.
- **.docx:** open it with JSZip and parse `word/document.xml` with `DOMParser`. Walk every `w:p`
  element of the document body once, in document order. This covers body paragraphs, tables
  (nested too), text boxes and content controls. A paragraph's text is its own `w:t` text, with
  `w:tab` as a tab and `w:br` / `w:cr` as a line break; text that belongs to a `w:p` nested
  inside it (a text box) is not counted twice for the outer paragraph. Text boxes appear twice
  in the XML (`mc:Choice` and `mc:Fallback`); removing repeated words handles that.
- **PDF:** pdf.js `page.getTextContent()` on each page. It returns text in drawing order, not
  reading order, so sort it: items whose baselines are closer than half the font size are on the
  same line; lines go top to bottom (`transform[5]`, largest first); items in a line go left to
  right (`transform[4]`). Join items in a line directly, with a space where the gap between them
  is wider than 0.3 × the font size. Set `cMapUrl` to the vendored `cmaps/` folder and
  `cMapPacked: true`.
- **Lesson format** (also the format of saved lists). Pinyin, part of speech and meaning are
  optional columns:
  ```
  # Bài 5
  女朋友 | nǚ péngyou | n. | girlfriend
  = 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.
  > 友 | yǒu → you | friend
  哪 | nǎ | pron. | which
  你好！ | Ní hǎo! | Hello!
  国 | guó | n.
  好
  ```
  In a line with `|`, the first column is the word (all its Chinese characters joined, and a
  sentence's punctuation, see the reply reader), the second the pinyin (`yǒu → you`: the
  dictionary pinyin, then the pinyin as said in the word above), then the part of speech when
  there is one (see "Parts of speech": a list saved before it existed reads as before), then the
  meaning. A line
  starting with `> ` is a **part** of the line above it (a character of a word, a chunk of a
  sentence); `>> ` is a part of a part. A line starting with `= ` is the **example sentence** of
  the line right above it (see "Example sentences").

### The AI prompts and the reply format

- The prompts live in `prompts/` so the owner can change them without touching code. The owner
  wrote the two worksheet prompts; the app changed only what its reader needs (format examples
  with words that are not in the samples, a meaning on character lines, no `|` next to Chinese
  in the rules, so a pasted-back prompt reads as exactly its example).
  - `prompts/worksheet.txt` (**Copy AI prompt: words + characters**): every vocabulary word; under
    every word of two or more characters one `> ` line per character: its reading in the word
    with its full dictionary tone, ` → ` and the tone as said when it changes (TONE CHANGES a–i:
    3rd + 3rd, 不, 一, neutral tones, 儿 → r), and the character's own meaning. Every word line
    has its part of speech (one of the 16 abbreviations, `-` for a set phrase or greeting); a
    printed label on the page is checked, not copied blindly. Character lines have none.
  - `prompts/sentences.txt` (**Copy AI prompt: sentences**): every sentence with its Chinese
    punctuation, its pinyin as said, an English translation, and under it its lexical chunks:
    `> chunk | dictionary pinyin (→ as said) | part of speech | meaning`.
  - `prompts/pinyin-meaning.txt`: see "Split and the pinyin prompt".
  - `prompts/examples.txt`: see "Example sentences" (the app fills in its numbers).
  - `PROMPT_EXAMPLES` in `extract.js` (and `PINYIN_PROMPT_EXAMPLE`, `EXAMPLE_PROMPT_EXAMPLE` in
    `listedit.js`) must match the format examples; tests check that, and that no example word is in the samples.
- **Reply format:**
  ```
  # Bài 9
  1 | 你好 | nǐ hǎo | - | hello
  > 你 | nǐ → ní | you
  > 好 | hǎo | good
  2 | 我买一本书。 | Wó mǎi yì běn shū. | I buy a book.
  > 我 | wǒ → wó | pron. | I
  # total: 2
  ```
  - A `#` line for each lesson name. A word line: `page | word | pinyin | part of speech |
    meaning`; a sentence line: `page | sentence | pinyin | English`. A `> ` line is a part of
    the line above it; it has a part of speech only under a sentence (a chunk), not under a word
    (a character). A line ends with ` ?` when the AI is unsure.
  - `# total: N` counts the word and sentence lines, not the `> ` lines.
  - `# continue from page N`: the answer is not finished. The app does not load it and says: type
    "continue" in the AI chat, paste the next part under this one, read again. Parts pasted
    together are one answer once the last part ends with `# total`.
  - `# nothing to copy: <reason>`: the app shows the reason.
- **Reply reader (forgiving, like `json.js` in the owner's English app):**
  - It accepts code fences, text before or after the block, full-width `｜` pipes, extra spaces,
    missing pinyin or meaning columns, and numbering such as `1.`. Arrows: `→`, `->` or `=>`.
  - Only lines inside code fences (```` ``` ```` or `~~~`, with at most a language name; a line of
    tildes is not a fence) are read, if the block holds word lines and there are none outside it
    (the parts of a long answer may be copied in different ways).
  - The word column is **one text**: all its Chinese characters joined, even if the AI put spaces
    between them (`妈 妈` → `妈妈`). Sentence punctuation in it (`。，、！？：；“”‘’《》…—`) stays,
    one box each. NFKC turns full-width `！？，：；` into ASCII, so ASCII punctuation next to Chinese
    becomes Chinese again (`.` → `。`). A text never starts with punctuation (except an opening
    `“‘《`), or ends with `，、：；“‘《—`. A text with punctuation is a **sentence**.
  - A `?` put on the word (`老师?`, `学生 ?`) is the "not sure" flag, unless the pinyin ends with
    `?` too (a question: `你好吗？ | Nǐ hǎo ma?`). A ` ?` at the end of any line is the flag.
  - A chat app shows `> ` lines as quotes, and copying a quote drops the `>`. So a line without
    a page number whose text spells the next part of the word above is read as a `> ` line (also
    in the lesson format). A one-character word has no parts, and a repeated line is not a part
    of itself (a sentence's chunk may be the whole sentence: 你好！ → 你好).
  - Repeated words are removed with their parts (the first one keeps its place).
  - If the text has the line "FORMAT EXAMPLE (made-up, not the answer)" (the prompt itself was
    pasted), or its words are exactly a prompt's format example (all of them and nothing else:
    a real reply may have 你好 or 老师), say so instead of loading it.
- **Pinyin check:** the pinyin must fit the word: its syllable count (one per group of
  consecutive vowels `a e i o u ü v`, with or without tone marks; spaces, apostrophes and hyphens
  separate groups: `nǚ péngyou` = 3, `jiějie` = 2, `Xī'ān` = 2) equals the number of Chinese
  characters, or `splitPinyin` can cut it (it knows `nǎr` for 哪儿). Otherwise a warning.
  In a sentence (and an example sentence) an r-ending can be anywhere: each 儿 after another
  character may also share that character's syllable (这儿是我家 `Zhèr shì wǒ jiā`;
  `sentencePinyinFits` in `listedit.js`).
- Pinyin and meaning are printed on the **large-box** sheet and the practice sheet, with the
  arrow (`nǐ → ní`) when the pinyin as said is known. On the small-box sheet the pinyin is used
  only for the check above.
- **Two replies:** align the two lists word by word (`> ` lines go with their word) with a plain
  longest-common-subsequence table. Mark every word where the two AIs disagree or that only one
  of them has. When both have a word but give it different parts of speech, the first reply's
  stays and the second one's is shown as a warning (`otherPartOfSpeech`).

### Parts of speech (词性, the owner's decision)

- The 16 parts of speech of Chinese grammar (`PARTS_OF_SPEECH` in `js/parts-of-speech.js`):

  | Abbr. | Chinese | Pinyin | English |
  |---|---|---|---|
  | n. | 名词 | míngcí | noun (names, places and time words too) |
  | v. | 动词 | dòngcí | verb |
  | adj. | 形容词 | xíngróngcí | adjective |
  | pron. | 代词 | dàicí | pronoun |
  | adv. | 副词 | fùcí | adverb |
  | prep. | 介词 | jiècí | preposition |
  | conj. | 连词 | liáncí | conjunction |
  | part. | 助词 | zhùcí | particle |
  | num. | 数词 | shùcí | numeral |
  | m. | 量词 | liàngcí | measure word |
  | num.-m. | 数量词 | shùliàngcí | numeral-measure word |
  | int. | 叹词 | tàncí | interjection |
  | onom. | 拟声词 | nǐshēngcí | onomatopoeia |
  | mod. | 能愿动词 | néngyuàn dòngcí | modal verb |
  | pref. | 前缀 | qiánzhuì | prefix |
  | suf. | 后缀 | hòuzhuì | suffix |

- **The AI decides** a word's part of speech (the prompts ask for it); the app never guesses. It
  only reads, shows, keeps and prints it.
- An entry keeps it in `partOfSpeech` as abbreviations: `"n."`, or two joined by `/` when the
  meaning covers two uses (`"adj./prep."`, at most `MOST_PARTS_OF_SPEECH` = 2); `"-"` when it
  has none (a set phrase or greeting: 你好, 不客气); `""` when not known yet.
- **Who has one** (`partOfSpeechFlags`): a word (depth 0, not a sentence) and a chunk of a
  sentence (a part whose parent is a sentence). Not a sentence, and not the characters under a
  word (the owner's decision). Reading a reply clears it where it does not belong.
- **Reading** (`readPartOfSpeech`): the column right after the pinyin is the part of speech when
  another column follows it, or when it is exactly how the app writes one (`国 | guó | n.`, a
  saved word without a meaning). Otherwise it is the meaning, as before, so lists and replies
  without the column read as before. It accepts the abbreviations, the English names, the
  Chinese terms and their one-character forms (名, 动), other common forms (`mw`, `aux. v.`,
  `助动词`, `语气词`), the app's own label (`名词 míngcí n.`), several in one column (`v./prep.`,
  `动词、介词`) and the full Vietnamese names (danh từ, động từ …). Vietnamese short forms (dt,
  đt) are not read: different sheets use them for different things. `-`, `none`, `phrase`,
  `短语` … mean none. Anything else (`teacher`) is not a part of speech.
- **Label** (`partOfSpeechLabel`): `名词 míngcí n.`; two: `形容词 xíngróngcí adj. / 介词 jiècí
  prep.`; nothing for `-` or `""`. The same label on the check screen and on every sheet.
- **Check screen:** the label after the pinyin (print font). **Edit** has two lists on a word or
  a chunk ("Part of speech": not known yet, none, or one of the 16; "Second part of speech"),
  none on a sentence or a character. Tab 1 has the key "Parts of speech · 词性 cíxìng" (a
  folded table: the term with its pinyin under it, the English, the abbreviation). Tab 2 lists
  the printed words that have none yet, for the grid and practice sheets ("No part of speech
  (2): 国, 好"); they print without one.
- **Printed:** on large boxes in the label line (`女朋友   nǚ péngyou   名词 míngcí n.   -
  girlfriend`); on small boxes in grey in the print row (see "Small boxes"); on the practice
  sheet's side B before the meaning; on the sentence sheet after a word phrase's pinyin
  (chunks stay KaiTi only).
- **Filling in:** "Copy AI prompt: pinyin, part of speech & meaning" lists the words and chunks
  that have none yet (`-` counts as known, so a set phrase is not asked about again); its reply
  fills in a missing one and never overwrites one. Merge ↓ clears it (a new word), Split gives
  the characters none, Save list keeps it (also `-`).

### Check screen (the beginner's safety net)

There is one row per word, sentence or part. Parts (`> ` lines: the characters of a word, the
chunks of a sentence) are indented under their word, with a line on the left. Each row shows:

- a large KaiTi preview and the print form
- pinyin (with ` → ` and the pinyin as said, when known), part of speech and meaning
- the page number (words from an AI reply)
- warnings and errors
- the rows control (see Part 2)
- the example sentence, if any, with the word underlined (see "Example sentences")
- buttons: **Edit** (word, pinyin `nǐ → ní`, part of speech, meaning, example sentence with its
  pinyin and English; a changed word loses its parts),
  **Split** / **Unsplit**, **Delete** (with its parts); on words and sentences also **↑ ↓**
  (they move with their parts) and **Merge ↓** (two words without parts: words joined; pinyin
  joined with a space; meanings joined with "; "; part of speech and example sentences cleared)

**Repeats:** a word is printed only the first time it appears in the list (as a word, a part or
a character): 十 in 二十, 三十, 四十… is printed once. Later copies stay in the list, grey, with
their pinyin (一 is yí in 一个 but yì in 一百), without warnings or controls, and are not
printed. **Print again** prints one anyway (`again: true`); **Print once** undoes it. A notice
at the top says how many repeats are grey.

Below the list, the owner can add a word by typing or pasting it.

**Warnings (orange: check this word):**

- The AI marked the line with `?`.
- The two AI replies disagree, or only one of them has the word, or the second reply gives
  another part of speech.
- The pinyin does not fit the word (see "Pinyin check").
- A character is not in `data/common3500.txt`. This catches rare misreads.
- A part made by Split: "Pinyin taken from 女朋友: check it on its own (tones can change inside a
  word)", or "The pinyin of 你好 could not be split: add it with Edit or …".
- The parts under a word do not spell it.

**Errors (red: cannot print until fixed):**

- A character is missing from the KaiTi or the print font. This catches traditional characters
  (國) and very rare ones.
- The text does not fit on one page (more than 234 boxes with small boxes, 96 with large boxes,
  about 200 on the practice sheet). The owner edits it.

**Shown once at the top:** the `# total:` line doesn't match the number of words; how many
repeated words were removed; how many repeats are grey.

### Split and the pinyin prompt (to drill single characters)

- **Split** (on a row with two or more Chinese characters and no parts yet) keeps the word and
  lists one part per Chinese character right under it, one level deeper (punctuation gets no
  part). **Unsplit** removes them. **Split all into characters** (under the list) does it for
  every word and chunk that can be split and is not a repeat, after one question. So a
  sentence's chunks can get their characters too (depth 2: sentence → chunk → character).
- Each part gets the word's rows. Its **pinyin is the word's syllable for it** (`splitPinyin`,
  below; a pinyin as said is split too), and `splitFrom` remembers the word, for the warning
  above. Its meaning starts empty (a word's meaning is not its characters' meaning). Edit and
  Merge clear `splitFrom`.
- A character the list already has with the same reading (the same letters) and its own pinyin
  (not from Split) gives the new part that pinyin and its meaning: 国 from 中国 takes "guó,
  country" from a 国 row; 友 from 朋友 "péngyou" next to a 友 "yǒu" becomes "yǒu → you". Then
  `splitFrom` is cleared. Another reading gives nothing (行 háng in 银行 is not 行 xíng, "to
  walk"); the word's syllable and the warning stay.
- **`splitPinyin(pinyin, word)`** (`js/pinyin.js`). A wrong split is worse than none, so when
  in doubt the result is null and the pinyin stays empty.
  - The valid syllables (413) are built from a table of initials and their finals (`v` = ü).
  - The pinyin is normalised with NFKC (full-width letters become normal ones), then cut into
    runs of letters at spaces, apostrophes, hyphens and tone numbers 1–5. `u:` means ü.
  - Each run is cut into syllables, longest first, so that the total is exactly one per
    character. A syllable has at most one tone.
  - A syllable starting with a, o or e may only start a run (orthography puts an apostrophe
    before it: Xī'ān). A second pass also allows it in the middle when both it and the syllable
    before it carry a tone ("Xīān", "nǚér"). So "hǎo" is never cut into "hǎ" + "o", and
    "Zhōngguó" for 中国人 is null, not "zhōng" + "gu" + "ó".
  - Words ending in 儿: a final untoned "er" after a toned syllable ("nǚer" → nǚ, er); or the
    word written with one syllable less ("nǎr", "yìdiǎnr", "nar3"): the "r" is taken off (a
    tone number after it goes to the syllable before) and 儿 gets "ér".
  - Output is in lower case. More than 200 letters is not pinyin: null. Places where no cut
    can finish are remembered, so odd input never freezes the page.
  - Checked against all 9,390 multi-character words of the HSK 3.1 list: none failed; one wrong
    cut (感恩 "gǎnēn", which lacks its apostrophe in that list: gǎ + nēn). The split warning
    covers such cases.
- **Copy AI prompt: pinyin, part of speech & meaning** (under the list) copies
  `prompts/pinyin-meaning.txt` plus the words that need help (no pinyin, no meaning, no part of
  speech where it can have one, or pinyin from Split), one per line. A word whose parts need
  help is listed with all its parts as `> ` lines. The prompt asks for each item's dictionary
  pinyin, its part of speech (also for a chunk of a sentence, not for a character of a word;
  `-` for a set phrase or a sentence) and a 1–5 word meaning; for a `> ` line, the reading the
  character has in the item above with its full tone, ` → ` and the tone as said, and the
  character's own meaning; the reply is in the lesson format. Its format example is 山 and 水果
  (both `n.`; `> 水`, `> 果`),
  not in the samples; when the list does not contain them, a reply with only those lines "only
  repeats the example".
- **Filling in:** with no second reply, when the pasted text has no page numbers and every
  useful pasted line (a word with pinyin, a part of speech or a meaning, other than the example) is already in
  the current list (as a word or a part), Read text fills in instead of replacing the list. The
  `> ` lines under a pasted word fill in that word's parts place by place (the same character at
  the same place); then every entry is filled from a pasted line with its word. It fills only
  what is missing: an empty pinyin, part of speech (where the entry can have one) or meaning,
  and pinyin from Split (then `splitFrom` is cleared). The AI's ` ?` comes with what it filled
  in. Pinyin, parts of speech and meanings the list already has are never overwritten; order, rows and flags stay. The example's words count only when the
  list has them (水果 is a real HSK 1 word). It says how many words got something new, or that
  there was nothing to fill in (with the hint to press "Clear list" first). A text with page
  numbers (an answer to a worksheet prompt) is always a new list.
- Saved lists (`.txt`) keep the parts (`> ` lines), the arrows, the parts of speech and the
  example sentences (`= ` lines), not `splitFrom`, `again` or the ` ?` flags.

### Example sentences (to learn each word in context)

- Each entry may have **up to three example sentences** (`MOST_EXAMPLES`, the owner's decision):
  `examples: [{ text, pinyin, meaning, unsure }]`: the box text (like a sentence entry), its
  pinyin as said, its English, and `unsure` (the AI ended its line with ` ?`). Missing when there
  is none (`examplesOf(entry)` gives `[]`). In the lesson and reply formats each is a `= ` line
  under its entry: `= 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.`
  - A `= ` line belongs to the line right above it (a word, a sentence or a part); a fourth one
    and the same sentence again are ignored, and so is one with no Chinese or no line above it. `= ` lines are not word lines
    (`# total`), and a lost `>` after them is still found. `=>` and `===` lines are not `= `
    lines. A ` ?` after a space or `|` is the "not sure" flag; a `?` right after Chinese is the
    sentence's own question mark. A repeated word gives its sentences to the first one (up
    to three, each once). The sentence is the first column with Chinese, then the pinyin, then the English.
  - `= ` lines are read only in the lesson format: a text with `|` columns or `> ` lines, or an
    AI's code block. Elsewhere (a worksheet `.docx` or PDF, pasted prose) a line that starts
    with `=` is ordinary text, read as before. So a saved `= ` line always keeps a `|`
    (`= 我喜欢猫。 |` when it has no pinyin or English).
  - A copy of a word under itself (`> 熊猫` under 熊猫, and `>> 熊猫` under that: the format of
    the owner's earlier stopgap prompt) is not a part: the `= ` lines under it go to the word,
    and it only fills in a pinyin or meaning the word lacks. Copied without its `>`, it is a
    repeat and gives its sentences all the same. Two equal parts side by side are real (姐 and
    姐 under 姐姐). A list kept in the browser by an older version (one sentence in the fields
    `example`, `examplePinyin`, `exampleMeaning`, `exampleUnsure`, and such copies) is converted
    the same way when the app starts (`upgradeEntries`).
- **At most 30 boxes** (`EXAMPLE_MAX_BOXES`), the owner's decision, measured with the print
  font: on the sentence sheet a sentence of more than 15 boxes gets its pinyin and its English
  on a line each, and with 30 boxes both stay at 9 pt or more even for a wordy translation (36
  boxes would put it below 8 pt). A longer sentence is never taken in: reading a reply or a list
  drops it and names the word ("1 example sentence(s) had more than 30 boxes and were not added
  (号): press “Copy AI prompt: example sentences” again …"), and Edit refuses it inside the form.
  The owner cannot shorten a Chinese sentence yet, so the AI writes a new one. (The drop comes
  after the fill-in-or-new-list decision, so a reply whose sentences are all too long still
  fills in nothing, not a new list.)
- (Full page layouts: every first ticked sentence is printed under its word, see "Page layout".)
  A word's **first** sentence, when short (at most 12 boxes, `SHORT_EXAMPLE_BOXES`), is also
  printed under it on the large-box sheet: there the line must fit under the grid at a readable size (12
  boxes print at 8.4–10 pt; 16 would need 7 pt, 21 would need 5 pt), and 12 boxes are one row of
  large boxes. A longer sentence is printed on the sentence sheet only: the check screen says so
  next to it ("· 20 boxes: printed on the sentence sheet only"), and tab 2 says how many when
  large boxes are chosen. Only the first sentence is ever printed under the word.
- **Copy AI prompt: example sentences** (on tab 1 under the list, and on tab 2 under Sentence
  sheet; now the Example sentences box of Ask an AI) uses the sentence sheet's box size (tab 2)
  and its settings under the box: the **length of each sentence** (`exampleLines`: 1 line or 2 lines), the **example sentences per phrase**
  (`exampleCount`: 1–3, default 1) and the level (`exampleLevel`, HSK 1–6). Tab 1 says what it
  asks for. It copies `prompts/examples.txt` with its numbers filled in (`{LEVEL}` = "HSK n",
  `{LENGTH}` and `{LENGTH_CHECK}`: the length rule, e.g. `{MIN}`–`{MAX}` boxes, never more than `{LIMIT}` with all 1 or 2
  lines, or one length per sentence; rows of `{ROW}` boxes, English of at most
  `{WORDS}` words: 10 for 1 line, 20 for 2), plus every word (depth 0, not a sentence) that has
  fewer sentences than chosen where it is printed (where it first appears, which may be a line
  under another word, or a "Print again" copy), once each, with how many it still needs:
  `女朋友 (2)` (`sentencesNeeded`). A list with only sentences gets "There is no word to ask
  about". The prompt asks for natural everyday sentences: only words of that level or lower plus
  the words of the list, the word unchanged and in one piece, the sentences of one word in
  different situations, the length in boxes (if too short, a natural detail, never filler), pinyin
  as said with the TONE CHANGES of `prompts/sentences.txt`, an English translation, ` ?` when
  unsure; and to count the boxes of every sentence before answering. Its format example is 猫
  (1 sentence) and 下雨 (2) (`EXAMPLE_PROMPT_EXAMPLE`, not in the samples); a reply with only
  those words (when the list lacks them) "only repeats the example". The level is only asked for:
  the app has no HSK word list to check it.
- **Length for each box size** (the owner's decision: no copy row may hold only a box or two).
  A sentence fits when it needs no more lines than chosen, and a second line is at least 40%
  full (5 of 12, 6 of 15, 7 of 18 boxes); one that fits one line always fits (`fitProblem`). The
  prompt asks a little inside that, because AIs often miscount by one or two (`askedLength`):

  | Box size | Per row | 1 line: asked / fits | 2 lines: asked / fits |
  |---|---|---|---|
  | 15 mm | 12 | 6–11 / up to 12 | 18–23 / 17–24 |
  | 12 mm | 15 | 7–14 / up to 15 | 22–29 / 21–30 |
  | 10 mm | 18 | 8–17 / up to 18 | 26–29 / 25–30 (never more than 30) |

  When a reply fills in the list, a sentence that does not fit the current settings is not taken
  in, and the message names its word ("1 example sentence(s) did not fit 10 mm boxes on 1 line
  and were not added (房间): press “Copy AI prompt: example sentences” again …"); the button then
  asks only for what is still missing (`dropUnfitExamples`). A text read as a new list keeps its
  sentences; on the sentence sheet the check screen marks the ones that do not fit (orange).
- **Filling in** works as for the pinyin prompt (no page numbers, every useful pasted word is in
  the list; a word with a sentence is useful): the sentences go to every entry with that word
  until it has the chosen number. A sentence the list already has is never replaced or added
  twice; the same sentence only gets its missing pinyin or English. The message says, in words
  (not entries), what was filled in: pinyin and meanings, new sentences ("Added 3 example
  sentence(s) to 2 word(s)"), the missing pinyin or English of a sentence.
- **Check screen:** the sentence is shown under the word's pinyin and meaning, the word
  underlined (the same `exampleUnderline` as the PDF); several are numbered, and their warnings
  say which one ("Sentence 2: …"). Edit has three groups of fields (sentence, its pinyin, its
  English; an empty sentence = none; saving clears the ` ?` flags). Merge ↓ clears the
  sentences; Split gives the parts none.
  - Orange: the AI was not sure (` ?`); the sentence does not contain the word (no underline);
    no pinyin or no English; the pinyin does not fit the sentence (the Pinyin check, on its
    Chinese characters); a character not in `data/common3500.txt`; English longer than 60
    characters, or 100 for a sentence of more than 15 boxes, whose English has a line of its
    own (the line prints smaller); on the sentence sheet, a sentence that does not fit the chosen
    box size and lines.
  - Red only where it is printed (the sentence sheet, and the grid sheet with large boxes for a
    short sentence; orange elsewhere): more than 30 boxes; a character missing from the fonts.
- Printed under its word on the **large-box sheet** when it is short: in KaiTi in its own row
  under the model rows, and as the small line under the grid (see "Large boxes"). Every
  sentence is printed on the **sentence sheet** (see "Sentence sheet"). When another sheet is
  chosen and some words have a sentence, tab 2 says where they are printed.

**Save list** downloads `<name>.txt` in the lesson format, with the pinyin, part-of-speech and
meaning columns when known (on iPhone: through the Share sheet, e.g. Save to Files). **Open list** is the normal
Open file. The current list is also kept in localStorage (`chinese-handwriting-practice-1.current`) so closing the app
loses nothing, but saved lists are files, because browser storage can be wiped.

## Part 2: Make the sheet

**Sheet type** setting: **Grid sheet** (the default, described first), **Practice sheet**,
**Sentence sheet** (see "Practice sheet" and "Sentence sheet" below), **Grammar sheet** (see
"Grammar sheet" above; it has its own file, not the list) or **Blank sheet** (see "Blank sheet"
above; empty boxes, no list).

**Box size** setting of the grid sheet: **Small boxes** (10 mm, the default) or **Large boxes**
(15 mm). Both are described below. Common rules:

- A4 portrait. The PDF is drawn in points from the bottom-left corner, like reportlab:
  `mm = 72 / 25.4`.
- Every block is: row 1 = the word in KaiTi in cells 1..k, row 2 = the same word in the print
  font directly below it, then N empty rows. Cells k+1.. of rows 1–2 are normal empty practice
  boxes. One-character words work the same way.
- Only printed entries make blocks (not the grey repeats), in list order: a word, then its parts.
- A text longer than a row (a sentence) carries on: KaiTi row, print row, KaiTi row, print row…
  (one pair per 18 or 12 boxes), then the N empty rows. Each punctuation mark has its own box;
  in the KaiTi row it is drawn with the print font, whose marks sit where mainland China writes
  them (。，in the bottom-left corner); UKai centres them.
- Every character is centred in **its own** cell: size 0.8 × cell, black, x centre from
  `font.widthOfTextAtSize(ch, FS)`, baseline `y + BOX/2 - 0.36*FS` (y = bottom of the cell).
- Drawing order: dashed crosses, then characters, then the solid grid, then block lines /
  labels.
- **Rows control, per word:** N empty rows. Quick buttons **1**, **3**, **6**, **Page**, plus a
  number box. **Page** = the whole page (N = 24 small, 15 large; less for a text of several
  lines, and one less for a word whose example sentence is written in the boxes: the rest of
  the page) and is stored as "Page", so it stays a whole page when the box
  size changes. A number above the new size's maximum becomes the maximum. The default N is 3,
  stored as a setting.
- **Page filling:** do a layout pass first. If a block fits in the space left on the current
  page, it goes there; otherwise it starts a new page. Blocks never split. Then draw every page,
  knowing the total.
- The owner prints in black and white. The greys are fine. If a dashed cross is too faint on
  their printer, darken it.

### Small boxes (10 mm): the approved layout

Keep everything from `reference/make_grid.py` unless it is listed as changed here:

- 10 mm cells, 18 columns × 26 rows, grid centred horizontally (15 mm side margins), grid top
  20 mm from the page top.
- Cell lines `#9a9a9a`, 0.5 pt. Dashed centre cross `#c4c4c4`, 0.35 pt, dash 1.5–1.5, in every
  cell.
- **Block line:** `#555555`, 1.1 pt, along the top edge of each block.

```
   1    2    3    4  …  18
 ━━━━━━━━━━━━━━━━━━━━━━━━━━━   block line: #555555, 1.1 pt, along the top edge of the block
 │女 │朋 │友 │   │   │   │      row 1: the word in KaiTi, cells 1..k
 │女 │朋 │友 │   │   │   │      row 2: the same word in the print font, directly below
 │   │   │   │   │   │   │  ┐
 │   │   │   │   │   │   │  ├   N empty rows
 │   │   │   │   │   │   │  ┘
```

- **Changed from the reference:** the vertical divider after column 2 is removed (it would cut
  through words). Each block gets the horizontal block line instead.
- A block is 2 + N rows; a page holds 26 rows. Unused rows at the bottom of a page stay as
  empty grid.
- **Header** in the top margin (13 mm from the top), 8.5 pt grey `#666666`, print font:
  - left: `Row 1: KaiTi 楷体 (handwriting)   Row 2: print 黑体 (screen / phone)   Copy the KaiTi form in the empty boxes.`
  - right: `page/total`
  - Check the text width with `widthOfTextAtSize` and shrink the font if it would touch the page
    number.
- **No pinyin or meanings** on the small-box sheet. The **part of speech** is its only label
  (the owner's decision): `名词 míngcí n.` in grey `#666666`, print font 9 pt, in the print row
  (row 2; for a word that carries on, its last print row), in the boxes right after the word,
  1.5 mm in from their left edge (`smallPartOfSpeech`). Those boxes are a plain strip: no dashed
  crosses and no vertical cell lines inside it. It takes as many boxes as the label needs (its
  width estimated without the font: 1 em per Chinese character, 0.6 em otherwise, always a
  little more than the real width); with fewer boxes left after the word it takes them all and
  draw.js shrinks the text, and when even 6 pt would not fit (a word that fills the row) there
  is no label.

### Large boxes (15 mm): the layout of `samples/Chinese character practice.pdf`

Measured from the sample (y = distance from the page top):

```
女朋友   nǚ péngyou   - girlfriend          label line, 12 pt, black, print font
┌────┬────┬────┬────┬ … ┐                   grid top 3 mm below the label baseline
│ 女 │ 朋 │ 友 │    │   │                   row 1: KaiTi
│ 女 │ 朋 │ 友 │    │   │                   row 2: print
│    │    │    │    │   │                   N empty rows
└────┴────┴────┴────┴ … ┘
- - - - - - - - - - - - - - - - - - - - -   cut line between blocks on the same page
哪   nǎ   - which
┌────┬ …
```

- 15 mm cells, 12 columns, grid from x = 15 mm to 195 mm.
- Cell lines `#666666`, 0.8 pt. Dashed centre cross `#b0b0b0`, 0.5 pt, dash 2–2, in every
  cell. Characters 0.8 × 15 mm = 34 pt.
- **Label line** above each block, print font, 12 pt, black, starting at x = 15 mm:
  `word   pinyin   part of speech   - meaning` (three spaces between parts:
  `女朋友   nǚ péngyou   名词 míngcí n.   - girlfriend`). Leave out a part that is unknown:
  `国   guó`, `国   - country`, or just `国`. A sentence's label leaves out the sentence (it is
  in the boxes under it): `Ní hǎo!   - Hello!`. Shrink the font if the label is wider than the
  grid.
- **First block on a page:** label baseline at 19 mm, grid top at 22 mm.
- **Next block on the same page:** a dashed cut line `#000999`, 0.5 pt, dash 4–3, from x = 15 mm
  to 195 mm, 6.5 mm below the previous grid's bottom; the label baseline 7 mm below the cut line;
  the grid top 3 mm below the label baseline (16.5 mm from one grid's bottom to the next grid's
  top).
- A grid's bottom may go down to 278.5 mm. So one block has at most 17 rows (N ≤ 15), and two
  blocks of 2 + 6 rows fit on one page, as in the sample.
- No page header and no page numbers, as in the sample.
- **Example sentence** (when the word has one), in two forms (the owner's decisions):
  - **In the boxes:** written in KaiTi, one character per box (punctuation from the print font,
    as in the KaiTi row), on its own row right under the model rows (`exampleRows`: at most 12
    boxes, so one row). It is an extra row, so the owner's empty rows stay as chosen: the block
    is 2 + 1 + N rows, and "Page" is 2 + 1 + 14 = 17 rows. Words per page with a sentence row:
    1 empty row → 3, 3 → 2, 5 → 2, 6 → 1 (two 2 + 6 blocks no longer share a page; 5 rows do),
    Page → 1. Words without a sentence are unchanged.
  - **The small line** under the grid: `sentence   pinyin   - English` (unknown parts left
    out), print font, 10 pt, black, from x = 15 mm, baseline 4.5 mm under the grid's bottom,
    inside the 6.5 mm above the cut line. Shrunk to fit 180 mm, like the label. The word is
    underlined in the sentence (`underline: { start, end }` on the text; draw.js measures the
    text before it: 0.05 × size thick, 0.17 × size under the baseline). The lowest baseline is
    283 mm.
- **Changed from the sample:** the sample draws each word as one string, so 朋 and 友 drift left
  of their cell centres. The app centres every character in its own cell.

### Practice sheet: the layout of the owner's `HSK1_Bai3-4_practice_kai.pdf`

Three parts; each part starts on a new page. One row per word: number, the word's boxes (one
14 mm box per character, outline and dashed cross `#000d33`, 0.8 pt / 0.4 pt dash 2–2), then
"side B": pinyin, then the part of speech and `- meaning` (`名词 míngcí n.   - girlfriend`).

- **Part 1: Model list (Side A: Side B)**: the word in KaiTi in the boxes, pinyin, meaning. It is
  also the answer key.
- **Part 2: Side B only** ("Write the character in the boxes."): empty boxes, pinyin, meaning.
- **Part 3: Mixed practice (rounds × words)** ("Character shown: write the pinyin and meaning on
  the line. Pinyin shown: write the character in the boxes."): **Round 1, 2, 3…**, each with every
  word once, in a new random order. Each item shows either the word (and a blank answer line
  `#000888` 0.5 pt from the pinyin column to x = 195 mm) or side B (and empty boxes).
  - Round 1 shows the word for a random half; round 2 swaps every word; round 3 is random again,
    round 4 swaps it… so every word is practised both ways.
  - A round never starts with the word that ended the round before.
  - A new random order every time Make PDF is pressed (`seed`); the same seed gives the same sheet
    (tests).
- **Rounds:** setting 1–5, default 3.
- **Box size:** 14 mm (the sample), 12 mm or 10 mm, to save paper. Characters are 0.8 × box.
- **Measured from the sample (14 mm; y = mm from the page top):** part title 14 pt at x 15,
  baseline 24; subtitle 9 pt baseline 30; first box 6.5 mm below the last title/heading baseline
  (30.5 / 36.5 / 47.5); continuation pages start at 19.5; rows every box + 3 mm (17); a box may
  end at 271.5. "Round N" 14 pt: 11 mm below the subtitle, or 7.5 mm below the box above it, with
  room for the round's first row under it (a wide row too). In a row (scaled by box / 14 for smaller boxes): number
  10 pt right-aligned at x 23, baseline top + 8.5; pinyin 13 pt and meaning 10.5 pt (not below
  10 / 8 pt) on baseline top + 8; answer line at top + 12.
- **Side B column:** pinyin at x = 25 + max(3, k) × box + 6 mm (73 mm for 14 mm boxes); meaning
  30 mm (scaled) further right; both shrink to fit.
- **Wide rows:** a text longer than `floor((125 − 31) / box)` boxes (6 / 7 / 9: a sentence, a long
  number) gets a wide row: its boxes from x 25 mm, `floor(170 / box)` per line (12 / 14 / 17), on
  as many lines as needed; under them, side B (pinyin on baseline +5.5 mm, `- meaning` on +11 mm,
  from x 25 mm to 195 mm, shrunk to fit) or two answer lines (+6 and +12 mm). The next row
  starts 17 mm under the boxes; the text may end at 284 mm. Too long for one page is a red
  error.
- **Missing pinyin or meaning never blocks printing** (owner's decision): tab 2 lists the words
  without pinyin and without meaning, each such word gets an orange warning, and the missing part
  is left empty on the sheet. A word with neither always shows the word in Part 3.
- The list name is printed small and grey at the right end of each part's title line.
- **Changed from the sample:** characters are centred in their own boxes (the sample drew each
  word as one string); long words push side B to the right instead of overlapping it.
- The rows-per-word control is hidden in practice mode (it only matters on the grid sheet).
- File name: `<list name>_practice.pdf`.

### Sentence sheet: each sentence as one unit (`js/sentence-sheet.js`)

For practising longer sentences (the owner's decision): one block per sentence, the phrase it was
written for above it, then copies of the empty rows. No word blocks and no character blocks.

```
请问   qǐngwèn   - excuse me; may I ask        label: the phrase in KaiTi 18 pt, then its pinyin
┌────┬────┬────┬────┬ … ┐                     and "- meaning" in the print font, 12 pt
│ 请 │ 问 │ ， │ 您 │   │   KaiTi row (the phrase black, the rest 70% grey)
│ 请 │ 问 │ ， │ 您 │   │   print row (the same)
│    │    │    │    │   │   copies: empty rows
└────┴────┴────┴────┴ … ┘
Qǐngwèn, nín shì Zhōngguó rén ma?   - Excuse me, are you Chinese?
- - - - - - - - - - - - - - - - - - - -   cut line
```

- **Which sentences** (`sentenceItems`): every different sentence of the list, once, in list
  order: every example sentence of every entry, up to three each (its phrase is the entry it was written for: a word, a part or a
  sentence), and every sentence of the list (from "Copy AI prompt: sentences"; its phrases are its
  chunks, the `> ` lines under it). A sentence that comes again keeps its first place and gets
  the phrases it does not have yet (each once) and any pinyin or English it lacks. The sentences
  of grey repeats are printed too: the sheet is about sentences.
- **Label:** each phrase in KaiTi, then its pinyin (with the arrow `nǐ → ní` when known), its
  part of speech and `- meaning` in the print font (unknown parts left out); several phrases are
  joined by ` · `.
  A sentence's chunks are shown in KaiTi only: with their pinyin and meanings, a sentence of
  nine chunks got a label of 4 pt (the sentence's own pinyin and English are under the grid). A
  chunk that is also the word the sentence was written for keeps its place and gets that word's
  pinyin, meaning and black boxes.
  The whole label shrinks to fit 180 mm. A sentence without phrases has no label.
- **The phrase stands out by grey** (the owner's decision, December 2026, after trying an
  underline, a thin underline in both rows, grey boxes, bold and slanted): in the KaiTi row and
  the print row the boxes of an example sentence's phrase (its Chinese characters, first place
  where they appear; `underline` in `sentenceItems`) stay black and every other character and
  punctuation mark is 70% grey (`OTHER_CHARS_GREY` = `#4d4d4d`, a char's `color` in the layout;
  the print row followed on 27 Dec 2026). Chunks are not marked (together they are usually the whole sentence), and a sentence
  that does not contain its phrase stays all black (the check screen already warns). No
  underline any more.
- **Boxes:** setting `sentenceBox`: 15 mm (the default; 12 per row), 12 mm (15 per row) or 10 mm
  (18 per row); the grid is always 180 mm wide, from x = 15 mm. Lines and crosses as on the
  large-box sheet; characters 0.8 × box, centred in their own cells. A sentence longer than a
  row carries on: KaiTi row, print row, KaiTi row, print row… Punctuation in the KaiTi row comes
  from the print font, as on the grid sheet.
- **Copies:** setting `sentenceCopies`, 1–6 (default 2). One copy is one empty row per line of
  the sentence, so a block is (2 + copies) × lines rows. A sentence gets fewer copies when they
  would not fit on one page. It is a red error ("Too long for one page") when not even one copy
  fits (more than 60 boxes with 15 mm boxes); with 30 boxes, 3 copies still fit in 15 mm boxes.
- **Under the grid:** the sentence's pinyin and English (the sentence itself is in the boxes):
  `pinyin   - English` on one line, 10 pt, baseline 4.5 mm under the grid, for up to 15 boxes;
  for a longer sentence the pinyin on that line and `- English` on a second line 4.5 mm lower
  (on one line they would print below 8.5 pt). Both shrink to fit 180 mm. Unknown parts are left
  out.
- **Spacing** (as on the large-box sheet): first label baseline 19 mm, grid top 22 mm; cut line
  6.5 mm under the grid (11 mm with two text lines); next label 7 mm under the cut line, next
  grid 3 mm under the label. The lowest text baseline is 283 mm, so a grid may end at 278.5 mm
  (274 mm with two text lines). Blocks never split; no header and no page numbers.
- Sentences per page with copies 1 / 2 / 3: up to 12 boxes: 15 mm 4 / 3 / 2, 12 mm 5 / 4 / 3,
  10 mm 5 / 4 / 4. With 2 copies: 13–15 boxes 2 / 4 / 4 (15 / 12 / 10 mm), 16–18 boxes 1 / 2 / 4,
  19–30 boxes 1 / 2 / 2. The 15 sentences of Bài 2 (9–12 boxes) with 2 copies: 5 pages in 15 mm
  boxes.
- Tab 2 lists the words without a sentence ("No sentence (2): 对不起, 好"); they are not on the
  sheet. With no sentence at all, Make PDF is off and the summary says how to get some. The
  rows-per-word control is hidden. Tab 1 shows a sentence of the list that is too long as red, and
  one of more than 30 boxes as orange (its pinyin and English print small).
- File name: `<list name>_sentences.pdf`.

### Saving the PDF

- **File name:** `<list name>_grid.pdf` (grid), `<list name>_practice.pdf` (practice) or
  `<list name>_sentences.pdf` (sentences), with characters Windows forbids in file names replaced.
  The browser (Windows) or the Files app (iPhone) deals with name clashes.
- The PDF title is the list name (`pdfDoc.setTitle`).
- **Make PDF** builds the file in the worker and shows progress. Then a **Save PDF** button
  appears (a second tap is needed: iPhone only allows sharing directly from a tap).
  - On a touch screen where `navigator.canShare({files: [pdf]})` is true (iPhone): open the
    Share sheet (Save to Files, Print, AirDrop).
  - Otherwise (Windows): download it with an `<a download>` link to a `blob:` URL. It goes to
    the browser's Downloads folder.

## Settings

localStorage `chinese-handwriting-practice-1.settings`: default empty rows (3), box size (small),
sheet type (grid), page layout (`pageLayout`: `full-pinyin`, `full` or `classic`), practice box size (14), rounds (3), example sentence level (`exampleLevel`, 1
= HSK 1), sentence sheet box size (`sentenceBox`, 15) and copies (`sentenceCopies`, 2), example
sentences per phrase (`exampleCount`, 1) and their length (`exampleLengthMode`: `each`, with
`exampleLengths` short, medium, long; or `same`, with `exampleLines`, 1 line), the ticks of
"Print example sentence 1, 2, 3" (`printExamples`, all on), and the
handwriting font (`kaiFont`: `kaiti`, or `ukai` for the backup), the blank sheet's `blankBox`
(10), `blankPages` (1) and `blankGuide` (`tian`). Tab 3: `passageBox` (10, 12 or
8.5), `passageColour` (`colour` or `bw`), `passageParts` (`{ practice, key }`, both true), and the
write prompt's `passageLevel` (1–6), `passageLength` (100, 150, 200, 300; default 150) and
`passageTopic` (''). `app.js` loads the settings once and passes the same object to tab 3 (two
copies would overwrite each other's keys).

localStorage `chinese-handwriting-practice-1.passage`: tab 3's passage, `{ name, text }` (text in
the reply format, `toPassageText`), read again at start.

## Files and folders

- `index.html`: the page, three tabs. `app.css`: the styles.
- `js/app.js`: the screen of tabs 1 and 2 (tabs, check screen, buttons), the handwriting font;
  starts tab 3; registers `sw.js`.
- `js/ask.js`: Ask an AI: which boxes go together, the defaults, and joining the prompt files
  (additions, no part twice). No browser APIs.
- `js/passage.js`: tab 3's reader, line rules, pinyin alignment, layout, checks and prompt
  filling. No browser APIs, so Node can test it. `js/passage-tab.js`: tab 3's screen.
- `js/pdf-maker.js`: the one PDF worker, shared by tabs 2 and 3 (one PDF at a time; KaiTi's
  bytes are sent to a worker once).
- `js/extract.js`: text rules, lesson format, reply reader, pinyin check, two-reply comparison.
  No browser APIs, so Node can test it.
- `js/readers.js`: file readers (`.txt`, `.docx` with JSZip, `.pdf` with pdf.js).
- `js/layout.js`: the layout pass for both box sizes: where every block, line, label and
  character goes. No browser APIs, no PDF library, so Node can test it.
- `js/practice.js`: the layout of the practice sheet (parts, rounds, random order). No browser
  APIs, so Node can test it.
- `js/sentence-sheet.js`: the sentence sheet: which sentences, their phrases and underlines, and
  the layout. No browser APIs, so Node can test it.
- `js/blank-sheet.js`: the Blank sheet's geometry, layout, title and file name. No browser APIs.
- `js/grammar.js`: reads and checks a grammar file. `js/grammar-sheet.js`: the Grammar sheet's
  layout. Both without browser APIs. `js/grammar-panel.js`: its block on tab 2.
- `js/parts-of-speech.js`: the 16 parts of speech, reading one from a column, and the label
  (`名词 míngcí n.`). No browser APIs.
- `js/pinyin.js`: the syllable table and `splitPinyin`. `js/listedit.js`: Split, Split all,
  removing repeats, filling in from a pasted reply, the pinyin prompt. No browser APIs.
- `js/draw.js`: turns a layout into PDF bytes with pdf-lib. Runs in the worker and in Node.
- `js/sheet-worker.js`: the worker: loads the fonts (KaiTi's bytes come from the page), calls `layout.js`,
  `practice.js`, `sentence-sheet.js` or `passage.js`, then `draw.js`; posts progress and the
  finished PDF.
- `js/store.js`: settings, the current list, tab 3's passage, `saveFile`, `copyText`.
- `js/kai-font.js`: reading Windows' KaiTi from the computer (Local Font Access).
- `sw.js`, `manifest.webmanifest`, `icons/`.
- `vendor/`: runtime libraries, their licences, `VERSIONS.txt`.
- `fonts/`: `ukai-cn.ttf`, `noto-sans-sc.ttf`, `LICENSE-ukai.txt`, `OFL-notosanssc.txt`,
  `README.txt` (the modification notice); `fonts/source/`: the full original fonts.
- `prompts/worksheet.txt`: the AI prompt for words + characters. `prompts/sentences.txt`: the
  AI prompt for sentences + chunks. `prompts/pinyin-meaning.txt`: the AI prompt for pinyin and
  meanings. `prompts/examples.txt`: the AI prompt for example sentences (the app fills in its
  numbers: `{LEVEL}`, `{LENGTH}`, `{LENGTH_CHECK}`, `{ROW}`, `{WORDS}`).
  `prompts/passage-write.txt` and `prompts/passage-copy.txt`: tab 3's two prompts (write a
  passage, with `{LEVEL}`, `{MIN}`, `{MAX}`, `{PARAGRAPHS}`, `{TOPIC}`; copy a textbook text).
  `prompts/worksheet-sentences.txt` (Words + Sentences ticked) and `prompts/pinyin-examples.txt`
  (Fill in + Example sentences ticked): two prompts written once from the two each. The
  additions of Ask an AI (not prompts on their own): `prompts/add-examples.txt` (example
  sentences with My pages, also `{COUNT}`), `prompts/add-check-pages.txt` and
  `prompts/add-check-list.txt` (the Check box).
- `data/common3500.txt`: 通用规范汉字表 (2013), level 1, exactly 3,500 characters, one per line.
  `data/common8105.txt`: all three levels, exactly 8,105 (3,500 + 3,000 + 1,605), used to make
  the font subsets.
  - Source: `shengdoushi/common-standard-chinese-characters-table` (`level-1.txt`,
    `level-2.txt`, `level-3.txt`).
  - Cross-checked against a second, independent copy: npm `togscc` 1.3.1
    (jaywcjlove/table-of-general-standard-chinese-characters). Same 8,105 characters, same
    order. Cite both in the README.
- `data/font-chars.txt`: the characters both fonts have (written by `make_fonts.py`).
- `tools/` (dev only): `make_fonts.py` (font subsets + `data/font-chars.txt`),
  `make_precache.py` (offline file list + version in `sw.js`), `make_icons.py` (app icons with
  Pillow), `check_pdf.py` (fonts, text, page count, pixel comparison with PyMuPDF),
  `requirements-dev.txt`.
- `tests/`: `node --test tests/` for `extract.js`, `layout.js`, `draw.js` (and the other modules;
  `parts-of-speech.test.js` covers the part of speech in every module); `tests/browser/` for
  Playwright. `tests/fixtures/sample_key.txt` is the answer key for the worksheet samples, made
  by reading the pages by eye. Tests that need `samples/` skip when it is missing.
  - Browser tests serve the app at `http://localhost:<port>/CHINESE-HANDWRITING-PRACTICE-1/` (`tests/browser/server.js`),
    the same path as on GitHub Pages, so the manifest `id` and the service worker scope are
    tested for real. Chromium is started with a UTF-8 locale (`LANG=C.UTF-8`); without one,
    Linux Chromium names downloads with non-ASCII names "download".
  - Test PDFs go to `tests/output/` (ignored by git).
- `package.json`: `"type": "module"`, dev dependencies only, `npm test` runs both test sets.
- `reference/`: read-only examples. `make_grid.py` = approved small-box layout.
  `img2word.py` = the worker pattern. Don't copy their Python; copy their decisions.
- `samples/`: the owner's PDFs for testing. **Never in the public repo** (`.gitignore`).
- `.gitignore`: `samples/*.pdf`, `node_modules/`, `.venv/`, `__pycache__/`, `tests/output/`.
- `docs/`: detailed specs of single features, read when working on them (not shipped, not in
  `PRECACHE`). `passage-tab.md`: tab 3, Passage 稿纸 (Phase 1 built; Phase 2 specified).
- `README.md` for a non-programmer: install on Windows (Chrome/Edge "Install app") and iPhone
  (Safari → Share → Add to Home Screen); daily use; updates (close and reopen the app); how to
  publish with GitHub Pages; font and character-list sources and licences.

## How the modules fit together

```js
// js/extract.js: no browser APIs (Node tests import it directly)
readText(text, fallbackName)  // -> ListResult. Detects an AI reply (isReply) or reads plain/lesson text.
isReply(text)                 // -> boolean
readReply(text, fallbackName) // -> ListResult
compareReplies(entriesA, entriesB) // -> Entry[] in A's order, with B-only words inserted where they align
groupsOf(entries)             // -> [{ head, parts }]: each word or sentence with its "> " parts
boxText(text)                 // -> Chinese characters + sentence punctuation (one box each)
chineseChars(text), isSentence(word), splitArrow("nǐ → ní") // -> "你好", true/false, { pinyin, said }
PUNCTUATION, PROMPT_EXAMPLES  // the boxed punctuation marks; the prompts' format examples
EXAMPLE_MAX_BOXES             // 30: the most boxes an example sentence may have
SHORT_EXAMPLE_BOXES           // 12: a word's first sentence of at most this many is printed under it
MOST_EXAMPLES                 // 3: the most example sentences an entry keeps
examplesOf(entry)             // -> its example sentences ([] when none)
addExample(entry, sentence, most) // -> 'new' | 'more' (missing pinyin/English filled in) | ''
countSyllables(pinyin)        // -> number (the pinyin check)
partOfSpeechFlags(entries)    // -> true for every entry that can have a part of speech (a word, a
                              //    chunk of a sentence)
toLessonText(name, entries)   // -> the text of a saved list (lesson format)
safeFileName(name)            // -> name with characters Windows forbids replaced by "_"

ListResult = {
  name,           // list name (rules in Part 1)
  entries,        // Entry[], in order, repeated words removed
  removed,        // how many repeated words were removed
  isReply,        // true when read as an AI reply
  lines,          // number of word lines read (before removing repeats; "> " lines not counted)
  total,          // the reply's "# total:" number, or null
  echoedExample,  // true when the text only repeats a prompt's format example (or is a prompt)
  continueFrom,   // N of "# continue from page N" when the answer is not finished, else null
  nothing,        // the reason on a "# nothing to copy:" line, else ''
  changes,        // the AI's change lines ("! word part of speech: a → b because …"), [{ word, field,
                  // from, to, reason }]
}
Entry = {
  word,     // Chinese characters, e.g. "女朋友"; a sentence keeps its punctuation: "你好！"
  depth,    // 0 = word or sentence; 1 = a part ("> " line) of the entry above; 2 = part of a part
  pinyin,   // "" when unknown (for a part: its reading in the word, with its dictionary tone)
  said,     // the pinyin as said in the word above when the tone changes ("nǐ → ní": "ní"), else ""
  partOfSpeech, // "n.", "adj./prep." (at most 2), "-" = none (a set phrase), "" = not known; only
            // on words and chunks of a sentence (partOfSpeechFlags)
  otherPartOfSpeech, // optional, after compareReplies: the second reply's, when it differs
  meaning,  // "" when unknown
  page,     // page number from an AI reply, or null
  unsure,   // true when the AI ended the line with " ?"
  compare,  // null, or after compareReplies: "same" | "differs" | "onlyA" | "onlyB"
  other,    // for "differs": the second reply's word; otherwise ""
  splitFrom, // set by Split: the word this character came from (its pinyin came from there)
  again,    // true when the owner pressed "Print again" on a repeat
  examples, // optional: up to 3 example sentences from "= " lines, [{ text (box text, at most
            // 30 boxes), pinyin (as said), meaning (English), unsure (the line ended with " ?"),
            // print (false when the owner unticked Print; missing = printed) }]
  changes,  // optional, from the Check box: [{ field ('partOfSpeech' | 'meaning'), from, to, value,
            // reason, pending }] (pending: waits for "Use the AI's" / "Keep mine")
}

// js/parts-of-speech.js: no browser APIs
PARTS_OF_SPEECH               // [{ abbr: "n.", zh: "名词", pinyin: "míngcí", en: "noun" }, …] (16)
MOST_PARTS_OF_SPEECH, NO_PART_OF_SPEECH // 2, "-"
readPartOfSpeech(text)        // -> "n." / "v./prep." / "-" (none) / "" (empty), or null (not one)
isPartOfSpeechAbbreviation(text) // -> true for exactly how the app writes one ("n.", "adj./prep.", "-")
partsOfSpeechOf(value)        // -> the table rows of "adj./prep."
partOfSpeechLabel(value)      // -> "名词 míngcí n." ('' for "-" and "")
partOfSpeechAndMeaning(value, meaning) // -> "名词 míngcí n.   - girlfriend" (unknown parts left out)

// js/readers.js: browser only
readFile(file)        // -> { text, name } (name = file name without extension) or { picture: true }
docxText(arrayBuffer) // -> text, one line per paragraph
pdfText(arrayBuffer)  // -> text, one line per text line, pages in order

// js/layout.js: no browser APIs
layoutSheet(items, boxSize) // items = [{ word, pinyin, partOfSpeech?, meaning, rows, example?,
                            // examplePinyin?, exampleMeaning? }] where rows is a number or "Page";
                            // boxSize = "small" | "large" (only large prints the example, and only
                            // a short one of up to 12 boxes). A long word wraps.
labelText(item)             // -> the large-box label: "女朋友   nǚ péngyou   名词 míngcí n.   - girlfriend"
smallPartOfSpeech(item)     // -> where the grey label goes on small boxes ({ row, start, end, text }) or null
estimateEm(text)            // -> a text's width in ems, guessed a little wide without the font
exampleText(item), exampleUnderline(item) // the example line; where its word is ({ start, end } or null)
modelLines(word, boxSize), tooLongForPage(word, boxSize, extra), emptyRows(rows, boxSize, lines, extra)
exampleRows(item, boxSize)  // -> rows of the example sentence in the boxes (large boxes and a short
                            // sentence: 1; else 0)
addModelRows(page, word, x0, rowTop, box, columns) // KaiTi row + print row per line (also used by
                            // the sentence sheet)
                            // -> { boxSize, style, blocks, pages }, in PDF points. Each page
                            // lists, in drawing order: crosses, chars (cell centres), grid,
                            // marks (block / cut lines), texts (header, page number, labels).

// js/practice.js: no browser APIs
layoutPractice(items, { box, rounds, seed, name }) // -> the same shape as layoutSheet; marks of
                            // kind "answer" are the answer lines
practiceRounds(items, rounds, seed) // -> for each round: [{ index, show: "word" | "sideB" }]
maxPracticeChars(box), wideLineChars(box), practiceTooLong(word, box) // normal row, wide row

// js/sentence-sheet.js: no browser APIs
sentenceItems(entries)      // -> [{ text, pinyin, meaning, phrases: [{ word, pinyin, meaning }],
                            //      underline: [{ start, end }] }]: every different sentence once
layoutSentences(items, { box, copies }) // box = 15 | 12 | 10 (mm), copies 1–6 -> the same shape as
                            // layoutSheet; a label text has `runs` (parts with their own font
                            // and size); in the KaiTi and print rows the characters around the phrase have
                            // color OTHER_CHARS_GREY (draw.js draws a char's own color)
sentenceColumns(box), sentenceLines(text, box), textLineCount(text), maxCopies(text, box)
clampCopies(copies), copiesFor(text, box, copies), sentenceTooLong(text, box)
labelRuns(phrases), underText(item) // the label's parts; the pinyin / English line(s) under the grid
SENTENCE_BOXES, DEFAULT_COPIES, MOST_COPIES, ONE_LINE_BOXES // [15, 12, 10], 2, 6, 15
askedLength(box, lines), mostBoxes(box, lines) // what the prompt asks for ({ min, max }); the most that fit
fitProblem(text, box, lines)       // -> why a sentence does not fit (e.g. "20 boxes need 2 lines of 18"), or ''
dropUnfitExamples(entries, box, lines) // -> { entries, dropped, count }: sentences that do not fit taken out
EXAMPLE_LENGTHS, DEFAULT_LENGTHS, lengthBoxes(name), cleanLengths(lengths), lengthAt(lengths, k) // short/medium/long
lengthProblem(text, name)          // -> why a sentence is not of that length, or ''
dropOffLengthExamples(entries, lengths, startOf) // a reply's sentences not of their place's length taken out
lengthValues(lengths, count, list), lineValues(box, lines) // -> { LENGTH, LENGTH_CHECK, WORDS } for the prompts

// js/ask.js: no browser APIs (Ask an AI)
ASK_BOXES, ASK_SOURCES            // the 7 boxes; 'pages' | 'list' | 'nothing'
defaultTicks(source)              // -> { box: true/false }: the ticks when the app opens
askAvailable(source, ticks)       // -> { box: { enabled, why } }
tickBox(source, ticks, box, on)   // -> new ticks (Words and Passage boxes never together)
askTarget(source, ticks)          // -> 'words' | 'passage' | ''
pagesPrompt(texts, ticks, values) // -> the My pages prompt (a file, or a file + its additions)
listPrompt(texts, kinds, values)  // -> the My list prompt without the list ({ fill, examples, check })
readAddition(text), fillPlaceholders(text, values), isPromptPieceError(error)
printedExamplesOf(entry)          // (extract.js) the example sentences whose Print tick is on

// js/pinyin.js and js/listedit.js: no browser APIs
listAskPrompt(texts, entries, ticks, count, values, lengths) // -> the My list prompt with the list, or ''
checkPromptLines(entries, need)    // -> the list for the Check box (every line with what it has)
attachChanges(entries, changes, pending), resolveChange(entries, index, field, use), pendingChanges(entries)
splitPinyin(pinyin, word)          // -> one syllable per character, or null
splitEntries(entries, index|null)  // -> { entries, split } (null = Split all); the word stays
canSplit(entries, index), unsplit(entries, index), deleteEntry(entries, index)
moveEntry(entries, index, -1|1)    // a word with its parts, past the word before / after it
repeatFlags(entries)               // -> true for every grey repeat (printed only the first time)
printedEntries(entries)            // -> the entries that go on the sheet
groupEnd(entries, index), partIndexes(entries, index) // where a word's parts are
allInList(entries, incoming)       // -> true when the paste fills in instead of replacing
fillIn(entries, incoming, count)   // -> { entries, updated, filled, examples, sentences, completed }
pinyinFits(pinyin, chars), sentencePinyinFits(pinyin, chars) // the Pinyin check (word / sentence)
pinyinPrompt(promptText, entries)  // -> the prompt + the words that need help, or ''
isPinyinPromptExample(incoming, entries) // -> true when the reply only repeats the example
sentencesNeeded(entries, count)    // -> Map word -> how many sentences it still needs
needLabels(need, count, lengths)   // -> the same Map with "2: medium, long" when each sentence has its own length
printByPlace(entries, ticks)       // -> { entries, printed, total }: Print ticks set by place (tab 2's Apply)
examplePrompt(promptText, entries, count, values, lengths) // -> the prompt with its {PLACEHOLDERS} filled in
                                   //    + "word (n)" lines, or ''
upgradeEntries(entries)            // -> a list kept by an older version, with `examples` lists
isExamplePromptExample(incoming, entries) // -> true when the reply only repeats its example
dropLongExamples(entries)          // -> { entries, dropped, count }: sentences of more than 30 boxes taken out

// js/draw.js: runs in the worker and in Node
drawSheet(layout, fontBytes, title) // fontBytes = { kai, print } (ArrayBuffer) -> Uint8Array (the PDF)
                                   // A page may also have fills (rectangles, no border) and hatch
                                   // (lines in style.hatch), drawn first; a char may have its own
                                   // scale; a text may have align 'center'. Pages without crosses or
                                   // marks are fine.
// js/store.js: settings, the current list and tab 3's passage in localStorage
// ("chinese-handwriting-practice-1." keys); saveFile(blob, name); copyText(text, fallbackBox,
// onCopied, beforeFallback); loadPassage(), savePassage({ name, text })

// js/passage.js: no browser APIs (tab 3; details in docs/passage-tab.md §13)
readPassage(text, fallbackName)    // -> PassageResult
toPassageText(passage)             // -> the reply format
passagePrompt(promptText, { level, length, topic }) // -> the write prompt, filled in
isPassageExample(passage), alignPinyin(text, pinyin), pinyinComplete(text, pinyin)
passageRows(passage, columns)      // -> rows of boxes: [{ title, cells: [{ ch, kind, joined, ref }] }]
layoutPassage(passage, { box, colour, parts }) // -> { style, pages } (pages also have fills, hatch)
passageStats(passage, options), passageChecks(passage, { fontChars, common, columns }), hasPinyin(passage)
passageGeometry(box), PASSAGE_BOXES, PASSAGE_PROMPT_EXAMPLE, NO_START, NO_END, PART_LABELS

// js/pdf-maker.js: the page only
makePdf(message, onProgress)       // -> Promise<{ pdf, pages, kaiFont }>; rejects while another PDF
                                   //    is being made. message as sheet-worker.js reads it, with
                                   //    kaiFont and (for KaiTi) kaiBytes, sent to a worker once.
// js/kai-font.js: the page only
canReadComputerFonts()             // -> true in Chrome/Edge on a computer (window.queryLocalFonts)
computerFontPermission()           // -> 'granted' | 'prompt' | 'denied'
readKaiTi()                        // -> ArrayBuffer of Windows' KaiTi, or null when not installed
```

The page (`app.js`) owns everything on screen: it calls `readFile` / `readText`, keeps the
entries, adds the rows per word, computes the warnings and errors, and sends the items to the
worker (through `pdf-maker.js`). The worker calls `layoutSheet`, `layoutPractice`,
`layoutSentences` or `layoutPassage`, then `drawSheet`. Tab 3 (`passage-tab.js`) does the same
for the passage, with the handwriting font that `app.js` has in use.

## Notes about the samples

**Liao Laoshi HSK sheets** (the owner's usual worksheets). `Luyện viết HSK1 - (Part 3).pdf` was
removed from `samples/` but is still in the old private repo's history (commit `a84495e`). Use it
only for local tests; never put it in the public repo or a zip.

- They are **picture-only** PDFs: no text layer, no fonts, about 288 DPI JPEG pages.
- Each vocabulary box has a header line `女朋友 /nǚ péng you/ (đt) bạn gái`. For one-character
  words the header has only `/pinyin/ meaning` and the character is the bold label below it.
  Then come one stroke-order row per character and one model row repeating the word.
- Grid lines are dark grey. **Red is used inside characters** (radicals, the newest stroke) and
  grey for earlier stroke-order steps. The bold labels and header lines are pure black.
- Page titles such as `Bài 3 我是中国人` are not vocabulary. One file can hold two lessons (in
  Part 3: Bài 3 on pages 1–5, 18 words; Bài 4 on pages 6–8, 12 words).

**`Chinese character practice.pdf`** (7 pages, made with ReportLab, real text in WenQuanYi Zen
Hei and UKai CN):

- It is the model for the **large-box** layout (measurements above).
- It is also a **text-PDF test input**: 10 words, each three times (label, KaiTi row, print row),
  with pinyin and English. Reading it must give exactly 女朋友 哪 国 她 喂 姐姐 工作 还 忙 吗 and
  report 20 repeated words removed.

## Definition of done (v1)

Test each of these and report the results in the assessment:

1. Pasting mixed text (Chinese + pinyin + Vietnamese + English + numbers) gives exactly the
   Chinese words, in order, with no repeated words.
2. Files:
   - Lesson `.txt` (with and without the pinyin/meaning columns), `.docx` (paragraphs, a table,
     a nested table, a text box, Shift+Enter line breaks) and a text-layer PDF all work.
   - `samples/Chinese character practice.pdf` gives the 10 words above.
   - A PDF that uses Kangxi radical code points gives normal characters.
   - A picture-only PDF and a photo show the "use the AI prompt" message.
3. The AI route:
   - The prompt run in Claude on every page of the Liao Laoshi sample matches the answer key.
   - The owner's ChatGPT and Gemini replies are checked against the key. List every difference
     and whether a warning caught it.
   - Reader tests: a fenced reply, text around the block, full-width pipes, no pinyin column,
     no meaning column, `?` flags, a wrong total, an echoed format example, the pinyin syllable
     count, and the two-reply comparison.
4. Rows, for **both** box sizes:
   - N = 0 / 1 / 3 / 6 / Page each give exactly 2 + N rows per block.
   - Blocks never split, and Page fills one page (26 rows small, 17 rows large).
   - One-character and multi-character words both get the KaiTi row with the print row below.
   - Large boxes: labels with and without pinyin/meaning; the measurements match the sample
     (except the centring fix).
   - Changing the box size keeps "Page" as a whole page and lowers numbers above the maximum.
5. PyMuPDF shows UKai CN and Noto Sans SC embedded as subsets in a PDF made in Chromium, and every
   character renders the same as in a reference PDF that embeds the full fonts.
6. The page never freezes while the PDF is being built: with a 300-word list, a timer on the page
   keeps firing at least every 100 ms (measured in Playwright).
7. Offline and shared origin:
   - After one visit, with the network off, the app opens, reads a `.docx` and makes a PDF in both
     box sizes.
   - After a version change, caches named `otherapp-v1` and `hanzigrid-v1` still exist and only
     the old `chinese-handwriting-practice-1-` cache is gone.
   - The manifest `id` resolves to `/CHINESE-HANDWRITING-PRACTICE-1/` on the test server.
   - Nothing is fetched from any other origin.
8. Practice sheet: the 30 sample words give the sample's 13 pages with the same rows per page
   (14 / 15 / 1 / 14 / 15 / 1 / 13 / 15 / 14 / 15 / 14 / 15 / 4); positions match the sample; every
   round has every word once, half each way, round 2 swapped; 12 mm and 10 mm need fewer pages;
   missing pinyin/meaning is listed but prints; the PDF embeds both fonts.
9. Split: one word and Split all keep the word and list its characters under it; Unsplit,
   Delete and ↑ ↓ keep a word and its parts together; repeats are grey and printed once, "Print
   again" prints one; pinyin from the word with the warning (or from a known character, with
   the arrow); 儿 words, apostrophes, tone numbers, `u:` and joined pinyin split correctly;
   pinyin that does not fit (a missing syllable included) stays empty, never shifted; odd input
   never freezes the page; the pinyin prompt lists the words that need help with their `> `
   parts; its reply fills in each part place by place without replacing the list or
   overwriting what it already has.
10. Parts and sentences: answers to both worksheet prompts read into the right tree (`> ` lines,
   lost `>` markers, arrows, `# total` without `> ` lines, `# continue`, `# nothing to copy`,
   echoed examples and pasted-back prompts); saved lists keep parts, arrows and sentences; a
   sentence carries on to the next line on both grid sheets and gets a wide row on the practice
   sheet, punctuation in its own box; both fonts have the punctuation, the print font the arrow.
11. On the owner's iPhone (manual checklist in the README): add to Home Screen, open in flight
   mode, Copy AI prompt, paste a reply, make a sheet in both sizes, Save PDF → Save to Files and
   Print.
12. The README steps work: install on Windows and iPhone, and publish on GitHub Pages.
13. Example sentences: `= ` lines are read under the right entry (lesson and reply formats,
   fences, ` ?`, a sentence's own question mark, a lost `>` after them, `# total`), saved and
   read back; the prompt lists the words that need sentences at the chosen level and length; its
   reply fills in without replacing anything; more than 30 boxes is refused when reading and in
   Edit; the check screen shows the sentence with the word underlined, and its warnings; the
   large-box PDF writes a short one (up to 12 boxes) in KaiTi in its own row under the model rows
   (an extra row; "Page" is still one page; the words-per-page table above) and prints the small
   line under the grid with the word underlined, and leaves a longer one out; the small-box and
   practice sheets do not print it.
14. Sentence sheet: every different sentence once, in list order (example sentences with their
   word as the phrase, underlined in the KaiTi row; sentences of the list with their chunks);
   the label in KaiTi and print fonts; KaiTi row and print row per line, long sentences carry
   on; copies 1–6, capped to what fits; one or two lines of pinyin and English; the spacing and
   the sentences-per-page table above in 15, 12 and 10 mm boxes; words without a sentence listed
   on tab 2; `<list name>_sentences.pdf` with both fonts embedded.
15. Up to three example sentences per phrase: three `= ` lines read under one entry (a fourth and
   a repeated one ignored), `>` / `>>` copies of a word and lists kept by an older version folded
   into it (two equal parts, like 姐 and 姐 under 姐姐, stay parts), saved and read back; the prompt fills in its numbers
   from the settings and lists each word with how many sentences it needs; a reply fills in up to
   the chosen number and leaves out (and names) sentences that do not fit the box size and lines
   (the length table above); the check screen numbers the sentences, Edit has three; every
   sentence is its own block on the sentence sheet, and only the first short one is printed under
   its word on the large-box sheet.
16. Parts of speech: the three prompts ask for one (words; chunks of a sentence; not characters
   of a word, not sentences) as one of the 16 abbreviations or `-`; the reader takes the column
   between the pinyin and the meaning in every form above, and reads old lists and replies
   without it as before; characters and sentences keep none; saved and read back (`-` too); two
   replies that differ are marked; the pinyin prompt asks for a missing one and its reply fills
   it in without overwriting; Edit sets one or two, or none; the check screen, the key on tab 1
   and the list on tab 2; printed as `名词 míngcí n.` on every sheet: large-box label, small-box
   grey strip after the word in the print row (no crosses or lines inside it; left out when
   there is no room), practice side B, sentence-sheet label; nothing printed for `-`.
17. Ask an AI: one area at the top of every tab with every prompt option; the defaults (My
   pages: Words + Check + Example sentences); one box alone copies its file word for word; any
   mix keeps every rule of its files with no section or line twice, and its format example reads
   back as a reply with the right total; the Words and Passage boxes never mix; change lines are
   read, shown as orange notes (OK, or Use the AI's / Keep mine for a list) and skipped by older
   readers and tab 3; the Print tick decides which example sentences print and is saved as
   `not printed`.
18. Example sentences by length and place: each its own length (short, medium, long, changeable)
   or all 1 / all 2 lines; the prompt asks each place its length and a list word names the
   lengths it still needs; a reply's sentence of the wrong length is left out and named; "Print
   example sentence 1, 2, 3" + Apply sets every word's Print ticks; on the sentence sheet the
   phrase is black in the KaiTi and print rows and the rest 70% grey.

19. Grammar sheet: the Sum up a grammar chat box copies `prompts/grammar.txt` (no Vietnamese
   parts) and opens tab 2 on the Grammar sheet; a pasted file is checked line by line (orange:
   still printed; red: left out); the PDF has the header band, numbered sections, chips,
   examples with the grammar word black and the rest grey, tables, tip and check boxes, the
   mistake struck through above its correction, the quiz and its answers on a last page, and
   the footer.

20. Blank sheet: with an empty list, every box size (10 / 12 / 15 mm) in every page layout gives
   the boxes-per-page table in "Blank sheet"; the strip has a line under it and no guide lines;
   田字格 / 米字格 / plain; 1–20 pages; `blank_<size>mm[_strip][_mizige|_plain].pdf`.

## Out of scope for v1

- OCR inside the app and calling any AI or online API
- pinyin or meanings on the small-box sheet
- making pinyin automatically from characters (it comes from the AI replies, is typed, or is the
  word's syllable when splitting)
- a character bank and a "New only" filter
- checking an example sentence's HSK level against a word list (it needs a new data file)
- stroke-order animation
- checking a part of speech against a dictionary (the AI decides it)
- faint trace copies in the empty boxes
- reading the PC's installed Microsoft YaHei (Local Font Access works only in Chrome/Edge on a PC)
- a native iPhone or Windows app

Design so these can be added later, but don't build them.
