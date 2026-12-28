// Whole-app tests in Chromium (run: node --test tests/browser/app.test.js).
// The app is served at http://localhost:<port>/CHINESE-HANDWRITING-PRACTICE-1/, the same path as on GitHub Pages.
// PDF checks use tools/check_pdf.py (PyMuPDF); they are skipped when it is not available.
// Set HANZI_PYTHON to choose the Python program.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startServer } from './server.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'tests', 'output');
fs.mkdirSync(OUT, { recursive: true });

const PYTHON = process.env.HANZI_PYTHON || 'python3';
let HAVE_PYMUPDF = true;
try {
  execFileSync(PYTHON, ['-c', 'import pymupdf'], { stdio: 'ignore' });
} catch {
  HAVE_PYMUPDF = false;
}
const checkPdf = file => JSON.parse(execFileSync(PYTHON, [path.join(ROOT, 'tools', 'check_pdf.py'), file, '--json'], { encoding: 'utf-8' }));

let server;
let browser;

before(async () => {
  server = await startServer();
  // A UTF-8 locale, so downloads keep Vietnamese and Chinese file names (Linux test machines
  // often have none; Windows and iPhone always do).
  browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
});

after(async () => {
  await browser?.close();
  await server?.close();
});

// A fresh browser profile (no cache, no service worker, empty localStorage) for each test.
async function openApp(options = {}) {
  const context = await browser.newContext({ acceptDownloads: true, ...options });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (message.type() === 'error') problems.push(message.text()); });
  await page.goto(server.address);
  // Wait until the data files are loaded (the prompt is the last one).
  await page.waitForFunction(() => document.querySelector('#list') !== null);
  return { context, page, problems };
}

async function pasteAndRead(page, text, second = '') {
  await page.fill('#paste', text);
  if (second) {
    await page.click('#second summary');
    await page.fill('#paste2', second);
  }
  await page.click('#read-paste');
}

const wordsOnScreen = page => page.$$eval('#list .word .kai', nodes => nodes.map(n => n.textContent));
const flagsOf = (page, index) => page.$$eval(`#list .word:nth-child(${index + 1}) .flags li`, nodes => nodes.map(n => `${n.className}: ${n.textContent}`));

// Ask an AI: chooses what is sent, ticks exactly `boxes` (Words and Fill in first, since Check
// and Example sentences need them), copies the prompt and returns what was copied.
async function askPrompt(page, source, boxes, done = 'ok') {
  await page.evaluate(() => {
    document.getElementById('ask').open = true;
    document.getElementById('ask-message').className = 'message';
  });
  await page.check(`input[name="ask-source"][value="${source}"]`);
  for (const box of ['words', 'sentences', 'fill', 'copyText', 'write', 'grammar', 'check', 'examples']) {
    const input = page.locator(`#ask-${box}`);
    if (await input.isDisabled()) continue;
    const want = boxes.includes(box);
    if ((await input.isChecked()) !== want) await input.setChecked(want);
  }
  await page.click('#ask-copy');
  await page.waitForSelector(`#ask-message.${done}`);
  return page.evaluate(() => navigator.clipboard.readText());
}

async function makePdf(page, boxSize, name) {
  await page.click('#tab-sheet');
  await page.check(`input[name="box-size"][value="${boxSize}"]`);
  await page.click('#make-pdf');
  await page.waitForSelector('#save-pdf:not([hidden])', { timeout: 60_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-pdf')]);
  const file = path.join(OUT, name);
  await download.saveAs(file);
  return { file, suggested: download.suggestedFilename() };
}

test('the app loads with no errors, and the manifest id is /CHINESE-HANDWRITING-PRACTICE-1/', async () => {
  const { context, page, problems } = await openApp();
  assert.equal(await page.title(), 'Hanzi Grid');
  const id = await page.evaluate(async () => {
    const manifest = await (await fetch(document.querySelector('link[rel=manifest]').href)).json();
    return {
      id: new URL(manifest.id, location.origin).pathname,
      start: new URL(manifest.start_url, document.querySelector('link[rel=manifest]').href).pathname,
    };
  });
  assert.deepEqual(id, { id: '/CHINESE-HANDWRITING-PRACTICE-1/', start: '/CHINESE-HANDWRITING-PRACTICE-1/' });
  assert.deepEqual(problems, []);
  await context.close();
});

test('pasting mixed text gives exactly the Chinese words, in order, without repeats', async () => {
  const { context, page } = await openApp();
  await pasteAndRead(page, 'Bài 3: 女朋友 nǚ péngyou (bạn gái) girlfriend 123\n哪 nǎ, 国 guó; 女朋友 again, 她 tā');
  assert.deepEqual(await wordsOnScreen(page), ['女朋友', '哪', '国', '她']);
  assert.match(await page.textContent('#notices'), /1 repeated word/);
  await context.close();
});

test('warnings and errors: AI not sure, pinyin count, total, unusual and missing characters', async () => {
  const { context, page } = await openApp();
  await page.waitForFunction(() => document.querySelector('#ask-copy') && true);
  await page.waitForTimeout(300);   // data files
  const reply = [
    '```', '# Bài 3',
    '1 | 女朋友 | nǚ péng you | girlfriend',
    '1 | 哪 | nǎ | which ?',
    '2 | 国 | guó guó | country',
    '2 | 犇 | bēn | to run ?',
    '3 | 國 | guó | country',
    '# total: 6', '```',
  ].join('\n');
  await pasteAndRead(page, reply);
  assert.deepEqual(await wordsOnScreen(page), ['女朋友', '哪', '国', '犇', '國']);
  assert.deepEqual(await flagsOf(page, 0), []);
  assert.ok((await flagsOf(page, 1)).some(f => f.startsWith('warn') && f.includes('not sure')));
  assert.ok((await flagsOf(page, 2)).some(f => f.startsWith('warn') && f.includes('2 syllable')));
  assert.ok((await flagsOf(page, 3)).some(f => f.startsWith('warn') && f.includes('Unusual character: 犇')));
  assert.ok(!(await flagsOf(page, 3)).some(f => f.startsWith('error')), 'an unusual character is only a warning');
  assert.ok((await flagsOf(page, 4)).some(f => f.startsWith('error') && f.includes('國')));
  assert.match(await page.textContent('#notices'), /total: 6/);
  // A red error blocks the PDF.
  await page.click('#tab-sheet');
  assert.equal(await page.isDisabled('#make-pdf'), true);
  // Deleting the word fixes it.
  await page.click('#tab-words');
  await page.click('#list .word:nth-child(5) button[data-action="delete"]');
  await page.click('#tab-sheet');
  assert.equal(await page.isDisabled('#make-pdf'), false);
  await context.close();
});

test('two replies: words that differ or that only one AI has are marked', async () => {
  const { context, page } = await openApp();
  const a = '1 | 女朋友 | nǚ péngyou\n1 | 哪 | nǎ\n2 | 国 | guó\n# total: 3';
  const b = '1 | 女朋友 | nǚ péngyou\n1 | 那 | nà\n2 | 国 | guó\n2 | 她 | tā\n# total: 4';
  await pasteAndRead(page, a, b);
  const words = await wordsOnScreen(page);
  assert.ok(words.includes('她'), 'the word only the second AI found is shown');
  const all = await page.$$eval('#list .flags li', nodes => nodes.map(n => n.textContent).join(' | '));
  assert.match(all, /second AI read “那”/);
  assert.match(all, /Only the second AI/);
  assert.match(await page.textContent('#notices'), /differ in 2 place/);
  await context.close();
});

test('rows: buttons, Page, and changing the box size lowers big numbers', async () => {
  const { context, page } = await openApp();
  await pasteAndRead(page, '女朋友\n哪\n国');
  await page.click('#list .word:nth-child(1) button[data-rows="Page"]');
  await page.fill('#list .word:nth-child(2) input[data-action="rows-number"]', '20');
  await page.press('#list .word:nth-child(2) input[data-action="rows-number"]', 'Enter');
  await page.click('#tab-sheet');
  await page.check('input[name="box-size"][value="large"]');
  const rows = await page.evaluate(() => JSON.parse(localStorage.getItem('chinese-handwriting-practice-1.current')).entries.map(e => e.rows));
  assert.deepEqual(rows, ['Page', 15, 3]);
  // Large boxes: Page (17 rows), 15 (17 rows) and 3 (5 rows) each need their own page.
  assert.match(await page.textContent('#sheet-summary'), /3 word\(s\) on 3 page\(s\)/);
  // Every key the app wrote starts with "chinese-handwriting-practice-1.".
  const keys = await page.evaluate(() => Object.keys(localStorage));
  assert.ok(keys.length > 0 && keys.every(k => k.startsWith('chinese-handwriting-practice-1.')), keys.join(','));
  await context.close();
});

test('Ask an AI: Words alone copies prompts/worksheet.txt; the default adds the check and example sentences', async () => {
  const { context, page } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  await page.waitForTimeout(300);
  // The area is open at the start, with My pages and Words, Check and Example sentences ticked.
  assert.equal(await page.evaluate(() => document.getElementById('ask').open), true);
  assert.deepEqual(await page.$$eval('#ask input[type="checkbox"]:checked', nodes => nodes.map(n => n.id)),
    ['ask-words', 'ask-check', 'ask-examples']);
  assert.equal(await page.isDisabled('#ask-fill'), true);
  await page.click('#ask-copy');
  await page.waitForSelector('#ask-message.ok');
  const first = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(first.includes('WHAT THE PAGE PRINTS') && first.includes('EXAMPLE SENTENCES') && !/\{[A-Z]+\}/.test(first));
  // After Copy the area folds to its top line and the Words tab is shown.
  assert.equal(await page.evaluate(() => document.getElementById('ask').open), false);
  assert.match(await page.textContent('#ask-summary'), /Copied: My pages: Words \+ Check \+ 1 example/);
  const copied = await askPrompt(page, 'pages', ['words']);
  assert.equal(copied, fs.readFileSync(path.join(ROOT, 'prompts', 'worksheet.txt'), 'utf-8'));
  await context.close();
});

test('makes PDFs in both box sizes, named after the list, with both fonts embedded', async () => {
  const { context, page, problems } = await openApp();
  await pasteAndRead(page, '# Bài 3–4\n女朋友 | nǚ péngyou | girlfriend\n哪 | nǎ | which\n国 | guó | country\n工作');
  for (const size of ['small', 'large']) {
    const { file, suggested } = await makePdf(page, size, `app-${size}.pdf`);
    assert.equal(suggested, 'Bài 3–4_grid.pdf');
    assert.equal(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
    if (HAVE_PYMUPDF) {
      const info = checkPdf(file);
      assert.equal(info.title, 'Bài 3–4');
      const names = info.fonts.map(f => f.name);
      assert.ok(names.some(n => n.includes('UKaiCN')) && names.some(n => n.includes('NotoSansSC')), names.join(','));
      assert.ok(info.fonts.every(f => f.embedded && f.bytes < 100_000));
      if (size === 'large') assert.match(info.text.join(' '), /nǚ péngyou/);
    }
    await page.click('#tab-words');
  }
  assert.deepEqual(problems, []);
  await context.close();
});

test('practice sheet: missing pinyin is listed but still prints, in 14, 12 and 10 mm boxes', async () => {
  const { context, page, problems } = await openApp();
  await pasteAndRead(page, '# Bài 3\n女朋友 | nǚ péngyou | girlfriend\n哪 | nǎ\n国\n工作 | gōngzuò | work');
  await page.click('#tab-sheet');
  await page.check('input[name="sheet-type"][value="practice"]');
  assert.equal(await page.isHidden('#grid-options'), true);
  const missing = await page.textContent('#missing');
  assert.match(missing, /No pinyin \(1\): 国/);
  assert.match(missing, /No meaning \(2\): 哪, 国/);
  assert.equal(await page.isDisabled('#make-pdf'), false, 'missing pinyin does not block printing');
  // The rows control is hidden on tab 1 in practice mode.
  await page.click('#tab-words');
  assert.equal(await page.locator('#list .rows').count(), 0);
  assert.ok((await flagsOf(page, 2)).some(f => f.startsWith('warn') && f.includes('No pinyin')));
  await page.click('#tab-sheet');
  for (const box of ['14', '12', '10']) {
    await page.check(`input[name="practice-box"][value="${box}"]`);
    await page.click('#make-pdf');
    await page.waitForSelector('#save-pdf:not([hidden])', { timeout: 60_000 });
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-pdf')]);
    assert.equal(download.suggestedFilename(), 'Bài 3_practice.pdf');
    const file = path.join(OUT, `app-practice-${box}.pdf`);
    await download.saveAs(file);
    if (HAVE_PYMUPDF) {
      const text = checkPdf(file).text.join('\n');
      assert.match(text, /PART 3: MIXED PRACTICE \(12\)/);
      assert.match(text, /女|朋/);
    }
  }
  // Back to the grid sheet: the rows control returns.
  await page.check('input[name="sheet-type"][value="grid"]');
  await page.click('#tab-words');
  assert.equal(await page.locator('#list .rows').count(), 4);
  assert.deepEqual(problems, []);
  await context.close();
});

test('Split keeps the word with its characters under it; the pinyin prompt fills them in', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  let questions = 0;
  page.on('dialog', dialog => { questions++; dialog.accept(); });
  await page.waitForTimeout(300);
  await pasteAndRead(page, '# Bài 3\n女朋友 | nǚ péngyou | girlfriend\n姐姐 | jiějie | older sister\n国 | guó | country\n中国 | Zhōngguó | China');

  // Split one word: it stays, with its characters under it and the pinyin of the word.
  await page.click('#list .word:nth-child(1) button[data-action="split"]');
  assert.deepEqual(await wordsOnScreen(page), ['女朋友', '女', '朋', '友', '姐姐', '国', '中国']);
  assert.equal(await page.locator('#list .word.part').count(), 3);
  assert.match(await page.textContent('#list .word:nth-child(4) .info'), /you/);
  assert.ok((await flagsOf(page, 3)).some(f => f.startsWith('warn') && f.includes('Pinyin taken from 女朋友')));
  // A single character has no Split button; Unsplit takes the characters away again.
  assert.equal(await page.locator('#list .word:nth-child(2) button[data-action="split"]').count(), 0);
  await page.click('#list .word:nth-child(1) button[data-action="unsplit"]');
  assert.deepEqual(await wordsOnScreen(page), ['女朋友', '姐姐', '国', '中国']);

  // Split all: one question. A character already in the list is a grey repeat, not printed.
  await page.click('#split-all');
  assert.equal(questions, 1);
  assert.deepEqual(await wordsOnScreen(page), ['女朋友', '女', '朋', '友', '姐姐', '姐', '姐', '国', '中国', '中', '国']);
  assert.equal(await page.locator('#list .word.repeat').count(), 2);
  assert.match(await page.textContent('#notices'), /2 repeat\(s\) in grey/);
  // 国 under 中国 took its pinyin and meaning from the 国 row.
  assert.match(await page.textContent('#list .word:nth-child(11) .info'), /guó country/);
  await page.click('#tab-sheet');
  assert.match(await page.textContent('#sheet-summary'), /9 word\(s\)/);
  await page.click('#tab-words');
  // "Print again" prints a repeat anyway; "Print once" undoes it.
  await page.click('#list .word:nth-child(11) button[data-action="again"]');
  assert.equal(await page.locator('#list .word.repeat').count(), 1);
  await page.click('#list .word:nth-child(11) button[data-action="once"]');
  assert.equal(await page.locator('#list .word.repeat').count(), 2);
  await page.click('#split-all');
  assert.match(await page.textContent('#list-message'), /nothing to split/);

  // The prompt lists each word whose characters need help, with all its characters.
  const copied = await askPrompt(page, 'list', ['fill']);
  // (国 has its pinyin and meaning, but no part of speech yet.)
  assert.ok(copied.endsWith('THE LIST:\n女朋友\n> 女\n> 朋\n> 友\n姐姐\n> 姐\n> 姐\n国\n中国\n> 中\n> 国\n'), copied.slice(-80));

  // The AI's reply fills in each character place by place: same order, rows kept, no question.
  await pasteAndRead(page, '```\n女朋友 | nǚ péngyou | girlfriend\n> 女 | nǚ | woman\n> 朋 | péng | friend\n' +
    '> 友 | yǒu → you | friend\n姐姐 | jiějie | older sister\n> 姐 | jiě | older sister\n> 姐 | jiě → jie | older sister\n' +
    '中国 | Zhōngguó | China\n> 中 | zhōng | middle\n> 国 | guó | country\n```');
  assert.equal(questions, 1);
  assert.match(await page.textContent('#message'), /Filled in the pinyin, part of speech or meaning of 6 word/);
  assert.match(await page.textContent('#list .word:nth-child(4) .info'), /yǒu → you friend/);
  const count = await page.locator('#list .word').count();
  for (let i = 0; i < count; i++) assert.ok(!(await flagsOf(page, i)).some(f => f.includes('Pinyin taken')), `word ${i}`);
  assert.doesNotMatch(await page.textContent('#notices'), /Split /);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chinese-handwriting-practice-1.current')).entries);
  assert.ok(saved.every(entry => entry.rows === 3));

  // A reply that only repeats the prompt's example is not loaded.
  await pasteAndRead(page, '山 | shān | mountain\n水果 | shuǐguǒ | fruit\n> 水 | shuǐ → shuí | water');
  assert.match(await page.textContent('#message'), /only repeats the example/);
  assert.equal(await page.locator('#list .word').count(), count);
  assert.deepEqual(problems, []);
  await context.close();
});

test('part of speech: read from a reply, shown, chosen in Edit, listed on tab 2, asked for, saved and printed', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  await page.waitForTimeout(300);
  // The key on tab 1: the 16, each with its Chinese term, pinyin, English and abbreviation.
  assert.equal(await page.locator('#pos-table tr').count(), 16);
  assert.deepEqual(await page.$$eval('#pos-table tr:nth-child(14) :is(.term, .pinyin, td + td)', cells => cells.map(c => c.textContent)),
    ['能愿动词', 'néngyuàn dòngcí', 'modal verb', 'mod.']);
  await pasteAndRead(page, '```\n# Bài 9\n1 | 女朋友 | nǚ péngyou | n. | girlfriend\n> 女 | nǚ | woman\n> 朋 | péng | friend\n' +
    '> 友 | yǒu → you | friend\n1 | 对 | duì | adj./prep. | right; towards\n1 | 你好 | nǐ hǎo | - | hello\n> 你 | nǐ → ní | you\n' +
    '> 好 | hǎo | good\n1 | 国 | guó | country\n# total: 4\n```');
  // Shown after the pinyin; nothing for the characters under a word, for "-" (none) or when not known.
  assert.equal(await page.textContent('#list .word:nth-child(1) .info .pos'), '名词 míngcí n.');
  assert.equal(await page.textContent('#list .word:nth-child(5) .info .pos'), '形容词 xíngróngcí adj. / 介词 jiècí prep.');
  assert.equal(await page.locator('#list .word .pos').count(), 2);
  // Tab 2 lists the printed words that have none yet: 国, not 你好 ("-") or the characters.
  await page.click('#tab-sheet');
  assert.match(await page.textContent('#no-part-of-speech'), /No part of speech \(1\): 国/);
  await page.check('input[name="sheet-type"][value="sentences"]');
  assert.equal(await page.textContent('#no-part-of-speech'), '');
  await page.check('input[name="sheet-type"][value="grid"]');
  await page.click('#tab-words');
  // The pinyin prompt asks only for 国.
  assert.ok((await askPrompt(page, 'list', ['fill'])).endsWith('THE LIST:\n国\n'));
  // Edit: a character under a word has no lists; a word has two.
  await page.click('#list .word:nth-child(2) button[data-action="edit"]');
  assert.equal(await page.locator('.edit-form select').count(), 0);
  await page.click('.edit-form button[data-action="cancel-edit"]');
  await page.click('#list .word:nth-child(9) button[data-action="edit"]');
  assert.equal(await page.locator('.edit-form select').count(), 2);
  await page.selectOption('.edit-form select[name="partOfSpeech0"]', 'n.');
  await page.click('.edit-form button[type="submit"]');
  assert.equal(await page.textContent('#list .word:nth-child(9) .info .pos'), '名词 míngcí n.');
  await page.click('#tab-sheet');
  assert.equal(await page.textContent('#no-part-of-speech'), '');
  await page.click('#tab-words');
  // "None" in Edit: the label goes, and the word is not asked about again.
  await page.click('#list .word:nth-child(5) button[data-action="edit"]');
  assert.equal(await page.inputValue('.edit-form select[name="partOfSpeech1"]'), 'prep.');
  await page.selectOption('.edit-form select[name="partOfSpeech0"]', '-');
  await page.click('.edit-form button[type="submit"]');
  assert.equal(await page.locator('#list .word:nth-child(5) .info .pos').count(), 0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chinese-handwriting-practice-1.current')).entries);
  assert.deepEqual(saved.map(e => e.partOfSpeech), ['n.', '', '', '', '-', '-', '', '', 'n.']);
  // Save list writes the column between the pinyin and the meaning.
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-list')]);
  const listFile = path.join(OUT, 'pos-list.txt');
  await download.saveAs(listFile);
  const list = fs.readFileSync(listFile, 'utf8');
  assert.match(list, /^女朋友 \| nǚ péngyou \| n\. \| girlfriend$/m);
  assert.match(list, /^> 女 \| nǚ \| woman$/m);
  assert.match(list, /^对 \| duì \| - \| right; towards$/m);
  assert.match(list, /^国 \| guó \| n\. \| country$/m);
  // The PDF has the label in the print row (small boxes).
  const small = await makePdf(page, 'small', 'pos-app-small.pdf');
  if (HAVE_PYMUPDF) assert.match(checkPdf(small.file).text.join('\n'), /名词 míngcí n\./);
  assert.deepEqual(problems, []);
  await context.close();
});

test('an answer with "> " lines and sentences: parts under their word, repeats in grey, every sheet prints', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  await page.waitForTimeout(300);
  // Sentences alone is prompts/sentences.txt, word for word.
  assert.equal(await askPrompt(page, 'pages', ['sentences']), fs.readFileSync(path.join(ROOT, 'prompts', 'sentences.txt'), 'utf-8'));

  const sentence = '你好！我叫李小雨。我是中国人，我买一本书。';
  const answer = [
    '```', '# Bài 9',
    '1 | 二十 | èrshí | twenty', '> 二 | èr | two', '> 十 | shí | ten',
    '1 | 十一 | shíyī | eleven', '> 十 | shí | ten', '> 一 | yī | one',
    '2 | 我买一本书。 | Wó mǎi yì běn shū. | I buy a book.', '> 我 | wǒ → wó | I', '> 买 | mǎi | to buy',
    '> 一 | yī → yì | one', '> 本 | běn | (measure word)', '> 书 | shū | book',
    `2 | ${sentence} | Ní hǎo! Wǒ jiào Lǐ Xiáoyǔ. Wǒ shì Zhōngguó rén, wó mǎi yì běn shū. | Hello! I am Li Xiaoyu. I am Chinese, I buy a book.`,
    '# total: 4', '```',
  ].join('\n');
  // An unfinished answer is not read; all its parts pasted together are.
  await pasteAndRead(page, answer.replace('# total: 4', '# continue from page 3'));
  assert.match(await page.textContent('#message'), /not finished: the AI stopped before page 3/);
  await pasteAndRead(page, answer);
  assert.match(await page.textContent('#message'), /Read 4 word\(s\) with 9 line\(s\) under them/);
  assert.equal(await page.locator('#list .word.part').count(), 9);
  assert.equal(await page.locator('#list .word.repeat').count(), 2);
  assert.match(await page.textContent('#list .word.repeat >> nth=1'), /yī → yì/);
  assert.equal(await page.textContent('#notices'), '2 repeat(s) in grey: a word is printed only the first time it appears. Press “Print again” to print one anyway.');
  // No warning on a part whose pinyin is the character's own; the sentence keeps its punctuation.
  assert.deepEqual(await flagsOf(page, 1), []);
  assert.ok((await wordsOnScreen(page)).includes(sentence));

  // Save list writes the "> " lines and reading the file back gives the same list.
  const [listDownload] = await Promise.all([page.waitForEvent('download'), page.click('#save-list')]);
  const listFile = path.join(OUT, 'nested-list.txt');
  await listDownload.saveAs(listFile);
  const saved = fs.readFileSync(listFile, 'utf-8');
  assert.match(saved, /\n> 我 \| wǒ → wó \| I\n/);
  assert.ok(saved.includes(`\n${sentence} | `));

  // Every sheet: the long sentence carries on to the next line; arrows and punctuation print.
  for (const size of ['small', 'large']) {
    const { file } = await makePdf(page, size, `nested-${size}.pdf`);
    if (HAVE_PYMUPDF) {
      const text = checkPdf(file).text.join('');
      assert.ok(text.includes('。') && text.includes('！'), size);
      if (size === 'large') assert.ok(text.includes('wǒ → wó'));
    }
  }
  await page.check('input[name="sheet-type"][value="practice"]');
  await page.click('#make-pdf');
  await page.waitForSelector('#save-pdf:not([hidden])', { timeout: 60_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-pdf')]);
  const practiceFile = path.join(OUT, 'nested-practice.pdf');
  await download.saveAs(practiceFile);
  if (HAVE_PYMUPDF) {
    const text = checkPdf(practiceFile).text.join('\n');
    assert.match(text, /PART 3: MIXED PRACTICE \(33\)/);   // 11 printed items (no repeats) x 3 rounds
    assert.ok(text.includes('Hello! I am Li Xiaoyu.'));
  }
  assert.deepEqual(problems, []);
  await context.close();
});

test('the page keeps responding while a 300-word PDF is built', async () => {
  const { context, page } = await openApp();
  // 300 different two-character words from the common list.
  const common = fs.readFileSync(path.join(ROOT, 'data', 'common3500.txt'), 'utf-8').split('\n').filter(Boolean);
  const words = Array.from({ length: 300 }, (_, i) => common[i] + common[i + 300]);
  await pasteAndRead(page, words.join('\n'));
  assert.equal((await wordsOnScreen(page)).length, 300);
  await page.click('#tab-sheet');
  // Record the largest gap between timer ticks while the worker builds the PDF.
  await page.evaluate(() => {
    window.__gaps = [];
    let last = performance.now();
    window.__timer = setInterval(() => {
      const now = performance.now();
      window.__gaps.push(now - last);
      last = now;
    }, 10);
  });
  await page.click('#make-pdf');
  await page.waitForSelector('#save-pdf:not([hidden])', { timeout: 120_000 });
  const gaps = await page.evaluate(() => { clearInterval(window.__timer); return window.__gaps; });
  const worst = Math.max(...gaps);
  assert.ok(gaps.length > 5, 'the build took some time');
  assert.ok(worst < 100, `largest pause ${worst.toFixed(0)} ms`);
  await context.close();
});

test('picture-only PDFs and photos show the "use the AI prompt" message', async () => {
  const { context, page } = await openApp();
  const liao = path.join(ROOT, 'samples', 'Luyện viết HSK1 - (Part 3).pdf');
  const files = [path.join(ROOT, 'icons', 'icon-192.png')];
  if (fs.existsSync(liao)) files.push(liao);
  for (const file of files) {
    await page.setInputFiles('#file-input', file);
    await page.waitForSelector('#message.problem', { timeout: 60_000 });
    assert.match(await page.textContent('#message'), /picture, there is no text inside/);
    await page.evaluate(() => { document.querySelector('#message').className = 'message'; });
  }
  await context.close();
});

test('offline: after one visit the app opens, reads a file and makes PDFs; only its own caches change', async () => {
  const { context, page } = await openApp();
  const requests = [];
  context.on('request', request => requests.push(request.url()));
  // Wait for the service worker to install every file, then reload so it controls the page.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  // Another app on the same origin has a cache; an old version of this app has one too.
  await page.evaluate(async () => {
    await (await caches.open('otherapp-v1')).put('/other/x', new Response('x'));
    // An older app on the same site that used the prefix "hanzigrid-" must not be touched either.
    await (await caches.open('hanzigrid-v1')).put('/hanzi-grid/x', new Response('x'));
    await (await caches.open('chinese-handwriting-practice-1-old')).put('/CHINESE-HANDWRITING-PRACTICE-1/x', new Response('x'));
  });
  // A "new version": unregister and register again, so install + activate run again.
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration();
    await registration.unregister();
  });
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(async () => !(await caches.keys()).includes('chinese-handwriting-practice-1-old'), null, { timeout: 30_000 });
  const names = await page.evaluate(() => caches.keys());
  assert.ok(names.includes('otherapp-v1'), 'the other app’s cache is untouched');
  assert.ok(names.includes('hanzigrid-v1'), 'a cache with a similar name is untouched');
  assert.equal(names.filter(n => n.startsWith('chinese-handwriting-practice-1-')).length, 1, names.join(','));
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  // Now with no network at all.
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#read-paste');
  await page.waitForTimeout(300);
  const docx = ['lesson.docx', 'paragraphs.docx', 'basic.docx']
    .map(name => path.join(ROOT, 'tests', 'fixtures', name)).find(f => fs.existsSync(f))
    || fs.readdirSync(path.join(ROOT, 'tests', 'fixtures')).filter(n => n.endsWith('.docx')).map(n => path.join(ROOT, 'tests', 'fixtures', n))[0];
  if (docx) {
    await page.setInputFiles('#file-input', docx);
    await page.waitForSelector('#message.ok', { timeout: 30_000 });
  } else {
    await pasteAndRead(page, '女朋友\n哪');
  }
  assert.ok((await wordsOnScreen(page)).length > 0);
  for (const size of ['small', 'large']) {
    const { file } = await makePdf(page, size, `offline-${size}.pdf`);
    assert.equal(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
    await page.click('#tab-words');
  }
  const foreign = requests.filter(url => !url.startsWith('http://localhost') && !url.startsWith('blob:') && !url.startsWith('data:'));
  assert.deepEqual(foreign, [], 'nothing is fetched from any other site');
  await context.close();
});

test('example sentences: the prompt, filling in, the 30-box limit, Edit, the check screen, the PDF and Save list', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  let questions = 0;
  page.on('dialog', dialog => { questions++; dialog.accept(); });
  await page.waitForTimeout(300);
  await pasteAndRead(page, '# Bài 7\n女朋友 | nǚ péngyou | girlfriend\n号 | hào | number\n明天 | míngtiān | tomorrow\n你好！ | Ní hǎo! | Hello!');

  // The level is chosen in Ask an AI, under Example sentences. The prompt asks, at that level,
  // for the words without a sentence (not for the sentence), each with how many it needs.
  await page.evaluate(() => { document.getElementById('ask').open = true; });
  await page.selectOption('#example-level', '2');
  assert.match(await page.textContent('#example-settings'), /6–11 boxes each, to fit the sentence sheet’s 15 mm boxes on 1 line/);
  let copied = await askPrompt(page, 'list', ['examples']);
  assert.ok(copied.includes('HSK 2') && !/\{[A-Z]+\}/.test(copied), copied.slice(0, 120));
  assert.ok(copied.endsWith('THE LIST:\n女朋友 (1)\n号 (1)\n明天 (1)\n'), copied.slice(-60));
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('chinese-handwriting-practice-1.settings')).exampleLevel), 2);

  // The reply fills in, without a question; a sentence of more than 30 boxes is refused and named.
  const tooLong = '今天几号？我的生日是八月十号，我想请我的好朋友们来我家一起吃饭。';   // 32 boxes
  await pasteAndRead(page, '```\n女朋友\n= 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.\n' +
    `号\n= ${tooLong} | Jīntiān jǐ hào? Wǒ de shēngrì shì bāyuè shí hào. | What is the date? My birthday is August 10.\n` +
    '明天\n= 明天你去哪儿玩？ | Míngtiān nǐ qù nǎr wán? | Where will you go for fun tomorrow? ?\n```');
  assert.equal(questions, 0);
  const message = await page.textContent('#message');
  assert.match(message, /Added 2 example sentence\(s\) to 2 word\(s\)/);
  assert.match(message, /1 example sentence\(s\) had more than 30 boxes and were not added \(号\)/);
  // The check screen shows each sentence with its word underlined, and the AI's "?" as a warning.
  assert.equal(await page.textContent('#list .word:nth-child(1) .example u'), '女朋友');
  assert.match(await page.textContent('#list .word:nth-child(1) .example'), /Wó yǒu yí ge nǚ péngyou\. - I have a girlfriend\./);
  assert.equal(await page.locator('#list .word:nth-child(2) .example').count(), 0);
  const tomorrow = await flagsOf(page, 2);
  assert.ok(tomorrow.some(f => f.startsWith('warn') && f.includes('not sure of the example')), tomorrow.join(' / '));
  // 哪儿 said "nǎr" in the middle of the sentence: one syllable for two characters is fine.
  assert.ok(!tomorrow.some(f => f.includes('syllable')), tomorrow.join(' / '));
  // Asked again, the prompt lists only the word still without one.
  copied = await askPrompt(page, 'list', ['examples']);
  assert.ok(copied.endsWith('THE LIST:\n号 (1)\n'), copied.slice(-40));

  // Edit refuses more than 30 boxes (said inside the form) and takes a shorter sentence.
  await page.click('#list .word:nth-child(2) button[data-action="edit"]');
  await page.fill('.edit-form input[name="example0"]', tooLong);
  await page.click('.edit-form button[type="submit"]');
  assert.match(await page.textContent('.edit-form .form-message'), /has 32 boxes; at most 30/);
  await page.fill('.edit-form input[name="example0"]', '今天是星期一.');
  await page.click('.edit-form button[type="submit"]');
  const flags = await flagsOf(page, 1);
  assert.ok(flags.some(f => f.startsWith('warn') && f.includes('does not contain 号')), flags.join(' / '));
  assert.ok(flags.some(f => f.includes('has no pinyin and no English')), flags.join(' / '));
  await page.click('#list .word:nth-child(2) button[data-action="edit"]');
  await page.fill('.edit-form input[name="example0"]', '今天几号？');
  await page.fill('.edit-form input[name="examplePinyin0"]', 'Jīntiān jǐ hào?');
  await page.fill('.edit-form input[name="exampleMeaning0"]', 'What is the date today?');
  await page.click('.edit-form button[type="submit"]');
  assert.deepEqual(await flagsOf(page, 1), []);

  // Tab 2 says where the sentences are printed; the large-box PDF has them.
  await page.click('#tab-sheet');
  assert.match(await page.textContent('#example-note'),
    /3 word\(s\) have example sentences: they are printed on the sentence sheet, and the first one under its word on the grid sheet with large boxes/);
  const { file } = await makePdf(page, 'large', 'examples-large.pdf');
  assert.equal(await page.textContent('#example-note'), '');
  if (HAVE_PYMUPDF) {
    const text = checkPdf(file).text.join('\n');
    for (const piece of ['我有一个女朋友。', '今天几号？', 'Where will you go for fun tomorrow?']) assert.ok(text.includes(piece), piece);
    // Each sentence is also written in its own KaiTi row: 我 (only in 我有一个女朋友。) is there
    // twice, once in the small line and once in the boxes.
    assert.equal((text.match(/我/g) || []).length, 2, text);
  }

  // Save list keeps the sentences, each under its word.
  await page.click('#tab-words');
  // On large boxes, a word with a sentence has one empty row less: "Page" is 14 rows, not 15.
  assert.equal(await page.getAttribute('#list .word:nth-child(1) input[data-action="rows-number"]', 'max'), '14');
  assert.equal(await page.getAttribute('#list .word:nth-child(4) input[data-action="rows-number"]', 'max'), '15');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-list')]);
  const saved = fs.readFileSync(await download.path(), 'utf8');
  assert.match(saved, /^女朋友 \| nǚ péngyou \| girlfriend\n= 我有一个女朋友。 \| Wó yǒu yí ge nǚ péngyou\. \| I have a girlfriend\.$/m);
  assert.match(saved, /^号 \| hào \| number\n= 今天几号？ \| Jīntiān jǐ hào\? \| What is the date today\?$/m);

  // Merge ↓ joins two words: neither sentence is about the joined word, so it has none.
  await page.click('#list .word:nth-child(2) button[data-action="merge"]');
  assert.deepEqual(await wordsOnScreen(page), ['女朋友', '号明天', '你好！']);
  assert.equal(await page.locator('#list .word:nth-child(2) .example').count(), 0);

  // A list of only sentences: there is no word to ask about.
  await page.click('#clear-list');
  await pasteAndRead(page, '你好！ | Ní hǎo! | Hello!');
  await askPrompt(page, 'list', ['examples'], 'ok');
  assert.match(await page.textContent('#ask-message'), /Nothing to ask about/);
  assert.deepEqual(problems, []);
  await context.close();
});

test('sentence sheet: each different sentence once, its phrase above it, long sentences, copies and the long prompt', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  page.on('dialog', dialog => dialog.accept());
  await page.waitForTimeout(300);
  const long = '今天天气很好，我和朋友一起去商店买水果。';   // 20 boxes: more than 12
  await pasteAndRead(page, [
    '# Bài 2',
    '请问 | qǐngwèn | excuse me; may I ask',
    '= 请问，您是中国人吗？ | Qǐngwèn, nín shì Zhōngguó rén ma? | Excuse me, are you Chinese?',
    '不 | bù | not; no',
    '= 我不是老师，我是学生。 | Wǒ bú shì lǎoshī, wǒ shì xuésheng. | I am not a teacher; I am a student.',
    '对不起 | duìbuqǐ | sorry',
    '> 不 | bù → bu | not',
    '= 我不是老师，我是学生。 | Wǒ bú shì lǎoshī, wǒ shì xuésheng. | I am not a teacher; I am a student.',
    '朋友 | péngyou | friend',
    `= ${long} | Jīntiān tiānqì hén hǎo, wǒ hé péngyou yìqǐ qù shāngdiàn mǎi shuíguǒ. | The weather is nice today; my friend and I go to the shop to buy fruit.`,
    '我买一本书。 | Wó mǎi yì běn shū. | I buy a book.',
    '> 我 | wǒ → wó | I', '> 买 | mǎi | to buy', '> 一本书 | yì běn shū | a book',
    '好 | hǎo | good',
  ].join('\n'));
  // A sentence of more than 12 boxes is taken in, and the check screen says where it prints.
  assert.match(await page.textContent('#list .word:nth-child(5) .example'), /20 boxes: printed on the sentence sheet only/);
  assert.deepEqual(await flagsOf(page, 4), []);

  // Large boxes: the long sentence is not printed under its word, and tab 2 says so.
  await page.click('#tab-sheet');
  await page.check('input[name="box-size"][value="large"]');
  assert.match(await page.textContent('#example-note'), /1 example sentence\(s\) have more than 12 boxes: they are not printed under their word/);

  // The sentence sheet: its own options; the words without a sentence are listed.
  await page.check('input[name="sheet-type"][value="sentences"]');
  assert.equal(await page.isHidden('#grid-options'), true);
  assert.equal(await page.isVisible('#sentence-options'), true);
  assert.equal(await page.textContent('#example-note'), '');
  assert.match(await page.textContent('#no-sentence'), /No sentence \(2\): 对不起, 好/);
  // Four different sentences: 我不是老师，我是学生。 is under two lines but printed once.
  assert.match(await page.textContent('#sheet-summary'), /“Bài 2”: 4 sentence\(s\) on 2 page\(s\)\./);
  // The rows control is hidden on tab 1 for the sentence sheet.
  await page.click('#tab-words');
  assert.equal(await page.locator('#list .rows').count(), 0);
  await page.click('#tab-sheet');

  // 12 mm boxes and 3 copies are remembered; more than 6 copies becomes 6.
  await page.check('input[name="sentence-box"][value="12"]');
  await page.fill('#sentence-copies', '9');
  await page.dispatchEvent('#sentence-copies', 'change');
  assert.equal(await page.inputValue('#sentence-copies'), '6');
  await page.fill('#sentence-copies', '3');
  await page.dispatchEvent('#sentence-copies', 'change');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chinese-handwriting-practice-1.settings')));
  assert.deepEqual([saved.sheetType, saved.sentenceBox, saved.sentenceCopies], ['sentences', 12, 3]);
  const pages = Number((await page.textContent('#sheet-summary')).match(/on (\d+) page/)[1]);

  await page.click('#make-pdf');
  await page.waitForSelector('#save-pdf:not([hidden])', { timeout: 60_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-pdf')]);
  assert.equal(download.suggestedFilename(), 'Bài 2_sentences.pdf');
  const file = path.join(OUT, 'app-sentences.pdf');
  await download.saveAs(file);
  if (HAVE_PYMUPDF) {
    const info = checkPdf(file);
    assert.equal(info.pages, pages);
    const names = info.fonts.map(f => f.name);
    assert.ok(names.some(n => n.includes('UKaiCN')) && names.some(n => n.includes('NotoSansSC')), names.join(','));
    const text = info.text.join('\n');
    // Each sentence is in its KaiTi row and its print row: 您 twice; 师 twice (printed once).
    assert.equal((text.match(/您/g) || []).length, 2, text);
    assert.equal((text.match(/师/g) || []).length, 2, text);
    // The labels: the phrase with its pinyin and meaning; a sentence's chunks in KaiTi only
    // (书 is in the KaiTi row, the print row and the label; the chunk 我's pinyin is not there).
    for (const piece of ['qǐngwèn', 'excuse me; may I ask']) assert.ok(text.includes(piece), piece);
    assert.equal((text.match(/书/g) || []).length, 3, text);
    assert.ok(!text.includes('wǒ → wó'), text);
    // The long sentence has its pinyin and its English on two lines.
    assert.ok(text.includes('- The weather is nice today; my friend and I go to the shop to buy fruit.'), text);
  }

  // The example sentences prompt follows the sentence sheet's box size and Ask an AI's settings:
  // 2 lines of 12 mm boxes, 3 sentences per phrase, asking each word only for what it still needs.
  await page.evaluate(() => { document.getElementById('ask').open = true; });
  await page.selectOption('#example-lines', '2');
  await page.selectOption('#example-count', '3');
  const copied = await askPrompt(page, 'list', ['examples']);
  assert.ok(copied.includes('22 to 29 boxes') && copied.includes('never more than 30') && copied.includes('rows of 15 boxes'), copied.slice(0, 400));
  assert.ok(copied.endsWith('THE LIST:\n请问 (2)\n不 (2)\n对不起 (3)\n朋友 (2)\n好 (3)\n'), copied.slice(-80));
  await page.click('#tab-words');

  // A list without sentences cannot make a sentence sheet.
  await page.click('#clear-list');
  await pasteAndRead(page, '好 | hǎo | good');
  await page.click('#tab-sheet');
  assert.match(await page.textContent('#sheet-summary'), /There are no sentences to print yet/);
  assert.equal(await page.isDisabled('#make-pdf'), true);
  assert.deepEqual(problems, []);
  await context.close();
});

test('1–3 example sentences per phrase: the prompt asks for what each word needs; a sentence that does not fit is left out', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  page.on('dialog', dialog => dialog.accept());
  await page.waitForTimeout(300);
  await pasteAndRead(page, '# Bài 8\n房间 | fángjiān | room\n= 我的房间很大。 | Wǒ de fángjiān hěn dà. | My room is big.\n电视 | diànshì | TV');

  // Tab 2, under Sentence sheet: 10 mm boxes; in Ask an AI: 1 line, 2 sentences per phrase.
  await page.click('#tab-sheet');
  await page.check('input[name="sheet-type"][value="sentences"]');
  await page.check('input[name="sentence-box"][value="10"]');
  await page.evaluate(() => { document.getElementById('ask').open = true; });
  await page.selectOption('#example-lines', '1');
  await page.selectOption('#example-count', '2');
  let copied = await askPrompt(page, 'list', ['examples']);
  assert.ok(copied.includes('8 to 17 boxes') && copied.includes('never more than 18') && copied.includes('rows of 18 boxes'), copied.slice(0, 400));
  assert.ok(copied.endsWith('THE LIST:\n房间 (1)\n电视 (2)\n'), copied.slice(-60));
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chinese-handwriting-practice-1.settings')));
  assert.deepEqual([saved.sentenceBox, saved.exampleLines, saved.exampleCount], [10, 1, 2]);
  assert.match(await page.textContent('#example-settings'), /8–17 boxes each, to fit the sentence sheet’s 10 mm boxes on 1 line/);

  // The reply: 房间's sentence has 20 boxes, 2 of them on a second row of 18: it is left out and named.
  await page.click('#tab-words');
  await pasteAndRead(page, '```\n房间\n' +
    '= 我的房间不大，里面有一张桌子和一台电脑。 | Wǒ de fángjiān bú dà, lǐmiàn yǒu yì zhāng zhuōzi hé yì tái diànnǎo. | My room is not big; it has a desk and a computer.\n' +
    '电视\n= 我不看电视。 | Wǒ bú kàn diànshì. | I do not watch TV.\n' +
    '= 我和我爸爸晚上一起看电视。 | Wǒ hé wǒ bàba wǎnshang yìqǐ kàn diànshì. | My dad and I watch TV in the evening.\n```');
  const message = await page.textContent('#message');
  assert.match(message, /Added 2 example sentence\(s\) to 1 word\(s\)/);
  assert.match(message, /1 example sentence\(s\) did not fit 10 mm boxes on 1 line and were not added \(房间\)/);
  // The check screen numbers the sentences of a word that has several.
  assert.equal(await page.locator('#list .word:nth-child(2) .example').count(), 2);
  assert.match(await page.locator('#list .word:nth-child(2) .example').nth(1).textContent(), /^2\. 我和我爸爸晚上一起看电视。/);
  // Asked again, the prompt asks only for the sentence 房间 still needs.
  copied = await askPrompt(page, 'list', ['examples']);
  assert.ok(copied.endsWith('THE LIST:\n房间 (1)\n'), copied.slice(-40));

  // Edit has three sentences, each with its pinyin and English; a typed sentence is kept.
  await page.click('#list .word:nth-child(1) button[data-action="edit"]');
  assert.equal(await page.locator('.edit-form input[name^="example"]').count(), 9);
  await page.fill('.edit-form input[name="example1"]', '房间里有电视。');
  await page.fill('.edit-form input[name="examplePinyin1"]', 'Fángjiān li yǒu diànshì.');
  await page.fill('.edit-form input[name="exampleMeaning1"]', 'There is a TV in the room.');
  await page.click('.edit-form button[type="submit"]');
  assert.equal(await page.locator('#list .word:nth-child(1) .example').count(), 2);

  // 15 mm boxes hold 12 per row: the 13-box sentence of 电视 no longer fits one line (orange).
  await page.click('#tab-sheet');
  await page.check('input[name="sentence-box"][value="15"]');
  await page.click('#tab-words');
  const flags = await flagsOf(page, 1);
  assert.ok(flags.some(f => f.startsWith('warn') && f.includes('Sentence 2: Does not fit 15 mm boxes on 1 line (13 boxes need 2 lines of 12)')),
    flags.join(' / '));

  // The sentence sheet prints all four sentences; Save list keeps them, one "= " line each.
  await page.click('#tab-sheet');
  assert.match(await page.textContent('#sheet-summary'), /“Bài 8”: 4 sentence\(s\) on/);
  await page.click('#make-pdf');
  await page.waitForSelector('#save-pdf:not([hidden])', { timeout: 60_000 });
  await page.click('#tab-words');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-list')]);
  const list = fs.readFileSync(await download.path(), 'utf8');
  assert.match(list, /^房间 \| fángjiān \| room\n= 我的房间很大。 [^\n]*\n= 房间里有电视。 \| Fángjiān li yǒu diànshì\. \| There is a TV in the room\.$/m);
  assert.match(list, /^电视 \| diànshì \| TV\n= 我不看电视。[^\n]*\n= 我和我爸爸晚上一起看电视。/m);
  assert.deepEqual(problems, []);
  await context.close();
});

// ------------------------------------------------------------------------------------------
// Tab 3 · Passage 稿纸 (docs/passage-tab.md §14.7)
// ------------------------------------------------------------------------------------------

const PASSAGE_REPLY = [
  'Here it is:',
  '```',
  '# 我的房间 | Wǒ de fángjiān | My room',
  '1 | 这是我的房间。 | Zhè shì wǒ de fángjiān. | This is my room.',
  '1 | 我的房间不大，很漂亮。 | Wǒ de fángjiān bú dà, hěn piàoliang. | My room is not big, it is very pretty. ?',
  '2 | 二〇二六年，妈妈说：“你的房间真干净！” | Èr líng èr liù nián, māma shuō: “Nǐ de fángjiān zhēn gānjìng!” | In 2026, Mum said: "Your room is really clean!"',
  '2 | 我在那儿看书3本。 | Wǒ zài nàr kàn shū běn. | I read three books there.',
  '# total: 4',
  '```',
].join('\n');

async function readPassageTab(page, text) {
  await page.click('#tab-passage');
  await page.fill('#passage-paste', text);
  await page.click('#passage-read');
}

async function makePassagePdf(page, name) {
  await page.click('#passage-make');
  await page.waitForSelector('#passage-save-pdf:not([hidden])', { timeout: 60_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#passage-save-pdf')]);
  const file = path.join(OUT, name);
  await download.saveAs(file);
  return { file, suggested: download.suggestedFilename() };
}

test('tab 3: reads a pasted reply, shows the check list with warnings, makes the PDF and saves <name>_gaozhi.pdf', async () => {
  const { context, page, problems } = await openApp();
  await page.waitForTimeout(300);   // data files
  await readPassageTab(page, PASSAGE_REPLY);
  assert.match(await page.textContent('#passage-message'), /Read 4 sentence/);
  assert.equal(await page.inputValue('#passage-name'), '我的房间');
  assert.equal(await page.inputValue('#passage-paste'), PASSAGE_REPLY, 'the box keeps its text');
  const rows = await page.$$eval('#passage-list .passage-row .kai', nodes => nodes.map(n => n.textContent));
  assert.deepEqual(rows, ['我的房间', '这是我的房间。', '我的房间不大，很漂亮。', '二〇二六年，妈妈说：“你的房间真干净！”', '我在那儿看书本。']);
  assert.match(await page.textContent('#passage-list'), /Paragraph 2/);
  const flags = await page.$$eval('#passage-list .flags li', nodes => nodes.map(n => `${n.className}: ${n.textContent}`));
  assert.ok(flags.some(f => f.startsWith('warn') && f.includes('not sure')), flags.join('\n'));
  assert.ok(flags.some(f => f.startsWith('warn') && f.includes('Not printed: 3')), flags.join('\n'));
  assert.ok(!flags.some(f => f.startsWith('error')), flags.join('\n'));
  assert.match(await page.textContent('#passage-notices'), /Not printed/);
  assert.match(await page.textContent('#passage-summary'), /2 paragraph\(s\) · 4 sentence\(s\) · \d+ boxes · \d+ rows · Practice 1 page\(s\) · Answer key 1 page\(s\) \(10 mm boxes\)/);
  const { file, suggested } = await makePassagePdf(page, 'app-passage.pdf');
  assert.equal(suggested, '我的房间_gaozhi.pdf');
  assert.match(await page.textContent('#passage-progress'), /Done: 2 page\(s\) in UKai/);
  if (HAVE_PYMUPDF) {
    const info = checkPdf(file);
    assert.equal(info.pages, 2);
    assert.equal(info.title, '我的房间');
    const names = info.fonts.map(f => f.name);
    assert.ok(names.some(n => n.includes('UKaiCN')) && names.some(n => n.includes('NotoSansSC')), names.join(','));
    const text = info.text.join('\n');
    assert.ok(text.includes('〇') && text.includes('xiě pīnyīn') && text.includes("dá'àn"));
  }
  // A changed setting hides Save PDF.
  await page.check('input[name="passage-colour"][value="bw"]');
  assert.equal(await page.isHidden('#passage-save-pdf'), true);
  // A red error turns Make PDF off.
  await page.fill('#passage-paste', '1 | 我爱國家。 | Wǒ ài guójiā. | I love my country.');
  await page.click('#passage-read');
  assert.equal(await page.isDisabled('#passage-make'), true);
  // A word list belongs on tab 1.
  await page.fill('#passage-paste', '1 | 你好 | nǐ hǎo | hello\n1 | 老师 | lǎoshī | teacher');
  await page.click('#passage-read');
  assert.match(await page.textContent('#passage-message'), /word list: paste it on tab 1/);
  assert.deepEqual(problems, []);
  await context.close();
});

test('tab 3: Ask an AI copies the filled write prompt and the copy prompt, and opens the Passage tab', async () => {
  const { context, page } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  await page.waitForTimeout(300);
  await page.selectOption('#passage-level', '2');
  await page.selectOption('#passage-length', '200');
  await page.fill('#passage-topic', '我的房间');
  const { passagePrompt } = await import('../../js/passage.js');
  const write = fs.readFileSync(path.join(ROOT, 'prompts', 'passage-write.txt'), 'utf-8');
  assert.equal(await askPrompt(page, 'nothing', ['write']), passagePrompt(write, { level: 2, length: 200, topic: '我的房间' }));
  assert.equal(await page.isHidden('#panel-passage'), false);
  // Copy onto 稿纸 unticks the Words tab's boxes.
  assert.equal(await askPrompt(page, 'pages', ['copyText']), fs.readFileSync(path.join(ROOT, 'prompts', 'passage-copy.txt'), 'utf-8'));
  assert.equal(await page.isChecked('#ask-words'), false);
  await context.close();
});

test('tab 3: the settings and the passage survive a reload; only the app\u2019s own keys are used', async () => {
  const { context, page } = await openApp();
  await page.waitForTimeout(300);
  await readPassageTab(page, PASSAGE_REPLY);
  await page.fill('#passage-name', 'Bài 1');
  await page.dispatchEvent('#passage-name', 'change');
  await page.check('input[name="passage-box"][value="8.5"]');
  await page.check('input[name="passage-colour"][value="bw"]');
  await page.uncheck('#passage-part-key');
  await page.evaluate(() => { document.getElementById('ask').open = true; });
  await page.selectOption('#passage-level', '3');
  await page.selectOption('#passage-length', '300');
  await page.fill('#passage-topic', 'my room');
  await page.reload();
  await page.waitForTimeout(500);
  await page.click('#tab-passage');
  assert.equal(await page.inputValue('#passage-name'), 'Bài 1');
  assert.equal(await page.$$eval('#passage-list .passage-row', nodes => nodes.length), 5);
  assert.equal(await page.isChecked('input[name="passage-box"][value="8.5"]'), true);
  assert.equal(await page.isChecked('input[name="passage-colour"][value="bw"]'), true);
  assert.equal(await page.isChecked('#passage-part-key'), false);
  assert.equal(await page.isChecked('#passage-part-practice'), true);
  assert.equal(await page.inputValue('#passage-level'), '3');
  assert.equal(await page.inputValue('#passage-length'), '300');
  assert.equal(await page.inputValue('#passage-topic'), 'my room');
  assert.match(await page.textContent('#passage-summary'), /\(8\.5 mm boxes\)/);
  const { suggested } = await makePassagePdf(page, 'app-passage-reload.pdf');
  assert.equal(suggested, 'Bài 1_gaozhi.pdf');
  const keys = await page.evaluate(() => Object.keys(localStorage));
  assert.ok(keys.includes('chinese-handwriting-practice-1.passage'), keys.join(','));
  assert.ok(keys.every(k => k.startsWith('chinese-handwriting-practice-1.')), keys.join(','));
  // Clear passage asks first.
  page.once('dialog', dialog => dialog.accept());
  await page.click('#passage-clear');
  assert.equal(await page.$$eval('#passage-list .passage-row', nodes => nodes.length), 0);
  await context.close();
});

test('the three tabs fit one line on a 375 px wide screen', async () => {
  const { context, page } = await openApp({ viewport: { width: 375, height: 700 } });
  const boxes = await page.$$eval('.tabs button', nodes => nodes.map(n => {
    const r = n.getBoundingClientRect();
    return { top: r.top, height: r.height, fits: n.scrollWidth <= n.clientWidth };
  }));
  assert.equal(boxes.length, 3);
  assert.ok(boxes.every(b => b.top === boxes[0].top && b.height === boxes[0].height && b.fits), JSON.stringify(boxes));
  assert.ok(boxes[0].height < 60, 'one line of text');
  await context.close();
});

test('handwriting font: without permission to read fonts, the app says UKai is in use and tab 3\u2019s PDF uses UKai', async () => {
  const { context, page } = await openApp();
  await page.waitForTimeout(300);
  await page.click('#tab-sheet');
  assert.match(await page.textContent('#kai-font-status'), /In use: UKai, the backup font/);
  await readPassageTab(page, PASSAGE_REPLY);
  assert.match(await page.textContent('#passage-font'), /UKai, the backup font/);
  const { file } = await makePassagePdf(page, 'app-passage-font.pdf');
  assert.match(await page.textContent('#passage-progress'), /in UKai \(backup\)/);
  if (HAVE_PYMUPDF) {
    const names = checkPdf(file).fonts.map(f => f.name);
    assert.ok(names.some(n => n.includes('UKaiCN')), names.join(','));
  }
  await context.close();
});

test('tab 3 offline: after one visit the passage files are cached and the PDF is made with no network', async () => {
  const { context, page } = await openApp();
  const requests = [];
  context.on('request', request => requests.push(request.url()));
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const cached = await page.evaluate(async () => {
    const name = (await caches.keys()).find(n => n.startsWith('chinese-handwriting-practice-1-'));
    const cache = await caches.open(name);
    const urls = (await cache.keys()).map(r => new URL(r.url).pathname);
    return ['js/passage.js', 'js/passage-tab.js', 'js/pdf-maker.js', 'prompts/passage-write.txt', 'prompts/passage-copy.txt']
      .filter(file => !urls.some(u => u.endsWith('/' + file)));
  });
  assert.deepEqual(cached, [], 'every tab-3 file is precached');
  await context.setOffline(true);
  await page.reload();
  await page.waitForSelector('#passage-read', { state: 'attached' });
  await page.waitForTimeout(300);
  await readPassageTab(page, PASSAGE_REPLY);
  const { file } = await makePassagePdf(page, 'offline-passage.pdf');
  assert.equal(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
  const foreign = requests.filter(url => !url.startsWith('http://localhost') && !url.startsWith('blob:') && !url.startsWith('data:'));
  assert.deepEqual(foreign, [], 'nothing is fetched from any other site');
  await context.close();
});

test('Ask an AI: the AI\u2019s change lines and the Print tick of example sentences', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  page.on('dialog', dialog => dialog.accept());
  await page.waitForTimeout(300);
  // From pages: the AI's value is on the word line; the note says what the page had.
  await pasteAndRead(page, '```\n# Bài 9\n1 | 女朋友 | nǚ péngyou | n. | girlfriend\n' +
    '= 我有一个女朋友。 | Wó yǒu yí ge nǚ péngyou. | I have a girlfriend.\n= 她是我的女朋友。 | Tā shì wǒ de nǚ péngyou. | She is my girlfriend.\n' +
    '! 女朋友 part of speech: v. → n. because it names a person\n# total: 1\n```');
  assert.match(await page.textContent('#message'), /The AI changed 1 part/);
  assert.match(await page.textContent('#list .word:nth-child(1) .change'), /page printed: part of speech v\. → n\./);
  await page.click('#list .word:nth-child(1) .change button[data-action="change-keep"]');
  assert.equal(await page.locator('#list .word:nth-child(1) .change').count(), 0);
  // The Print tick: the second sentence is not printed on the sentence sheet.
  await page.uncheck('#list .word:nth-child(1) input[data-action="print-example"][data-k="1"]');
  await page.click('#tab-sheet');
  await page.check('input[name="sheet-type"][value="sentences"]');
  assert.match(await page.textContent('#sentence-message'), /1 of 2 example sentence/);
  assert.match(await page.textContent('#sheet-summary'), /1 sentence\(s\)/);
  // From the list: the change waits for the owner's choice.
  await page.click('#tab-words');
  const copied = await askPrompt(page, 'list', ['fill', 'check']);
  assert.ok(copied.includes('WHAT THE LIST HAS') && copied.endsWith('女朋友 | nǚ péngyou | n. | girlfriend\n'), copied.slice(-80));
  await pasteAndRead(page, '女朋友 | nǚ péngyou | n. | girlfriend\n! 女朋友 meaning: girlfriend → girlfriend; lover because both are used');
  assert.match(await page.textContent('#message'), /suggests 1 change/);
  await page.click('#list .word:nth-child(1) button[data-action="change-use"]');
  assert.match(await page.textContent('#list .word:nth-child(1) .info'), /girlfriend; lover/);
  // Save list keeps the unticked sentence with its mark.
  const download = page.waitForEvent('download');
  await page.click('#save-list');
  const text = fs.readFileSync(await (await download).path(), 'utf-8');
  assert.ok(text.includes('= 她是我的女朋友。 | Tā shì wǒ de nǚ péngyou. | She is my girlfriend. | not printed'), text);
  assert.deepEqual(problems, []);
  await context.close();
});

test('Print example sentence 1, 2, 3 on the Sheet tab, and a length for each example sentence in Ask an AI', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  await page.waitForTimeout(300);
  await pasteAndRead(page, '# Bài 9\n猫 | māo | n. | cat\n= 我喜欢猫。 | Wó xǐhuan māo. | I like cats.\n' +
    '= 我家的猫每天晚上都睡在我的床上。 | Wǒ jiā de māo měi tiān wǎnshang dōu shuì zài wǒ de chuáng shang. | Our cat sleeps on my bed every night.\n' +
    '狗 | gǒu | n. | dog\n= 我有一只狗。 | Wǒ yǒu yì zhī gǒu. | I have a dog.\n国 | guó | n. | country');
  await page.click('#tab-sheet');
  assert.equal(await page.isVisible('#print-examples'), true);
  assert.equal(await page.isVisible('#print-example-3'), false, 'no word has a third sentence');
  await page.uncheck('#print-example-1');
  await page.click('#print-examples-apply');
  assert.match(await page.textContent('#print-examples-message'), /example sentence 2: 1 of 3/);
  await page.check('input[name="sheet-type"][value="sentences"]');
  assert.match(await page.textContent('#sentence-message'), /1 of 3 example sentence/);
  // Ask an AI: each sentence its own length (the default), sentence 1 short and 2 medium.
  await page.click('#tab-words');
  await page.evaluate(() => { document.getElementById('ask').open = true; });
  await page.selectOption('#example-count', '3');
  assert.equal(await page.inputValue('#example-lines'), 'each');
  await page.selectOption('#example-length-3', 'medium');
  const copied = await askPrompt(page, 'list', ['examples']);
  assert.ok(copied.includes('sentence 1 short (6 to 11 boxes), sentence 2 medium (14 to 19 boxes), sentence 3 medium (14 to 19 boxes)'), copied);
  assert.ok(copied.endsWith('THE LIST:\n猫 (1: medium)\n狗 (2: medium, medium)\n国 (3: short, medium, medium)\n'), copied.slice(-80));
  // All 1 line: the numbers only, as before.
  await page.evaluate(() => { document.getElementById('ask').open = true; });
  await page.selectOption('#example-lines', '1');
  assert.equal(await page.isVisible('#example-length-1'), false);
  const plain = await askPrompt(page, 'list', ['examples']);
  assert.ok(plain.endsWith('猫 (1)\n狗 (2)\n国 (3)\n'), plain.slice(-40));
  assert.deepEqual(problems, []);
  await context.close();
});

test('grammar sheet: the prompt, a pasted file with its check, and the PDF', async () => {
  const { context, page, problems } = await openApp({ permissions: ['clipboard-read', 'clipboard-write'] });
  await page.waitForTimeout(300);
  const prompt = await askPrompt(page, 'nothing', ['grammar']);
  assert.equal(prompt, fs.readFileSync(path.join(ROOT, 'prompts', 'grammar.txt'), 'utf8'));
  // Copy prompt opens tab 2 on the Grammar sheet.
  assert.ok(await page.isVisible('#grammar-options'));
  assert.ok(await page.isChecked('input[name="sheet-type"][value="grammar"]'));
  await page.fill('#grammar-paste', [
    '# 和 | hé | Grammar', '## Conjunction | 连词 | and', 'pattern: noun + 和 + noun',
    '= 我和你。 | Wǒ hé nǐ. | You and me.', 'vietnamese: no', 'quiz: 我＿你。 | 和 | You and me.',
  ].join('\n'));
  await page.click('#grammar-read');
  const lines = await page.$$eval('#grammar-problems li', nodes => nodes.map(n => n.textContent));
  assert.ok(lines.some(t => /^Line 3: This pattern has 1 example/.test(t)), lines.join(' | '));
  assert.ok(lines.some(t => /^Line 5: Unknown tag/.test(t)), lines.join(' | '));
  await page.click('#grammar-make');
  await page.waitForSelector('#grammar-save-pdf:not([hidden])', { timeout: 60_000 });
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#grammar-save-pdf')]);
  assert.equal(download.suggestedFilename(), '和 hé_grammar.pdf');
  const file = path.join(OUT, 'app-grammar.pdf');
  await download.saveAs(file);
  assert.equal(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
  assert.deepEqual(problems, []);
  await context.close();
});

test('blank sheet: empty boxes with no word list, its settings kept, and the PDF', async () => {
  const { context, page, problems } = await openApp();
  await page.click('#tab-sheet');
  await page.check('input[name="sheet-type"][value="blank"]');
  assert.ok(await page.isVisible('#blank-options'));
  assert.ok(await page.isVisible('#page-layout'));
  assert.ok(await page.isHidden('#grid-options'));
  // The list is empty, and Make PDF still works.
  assert.equal(await page.isDisabled('#make-pdf'), false);
  assert.match(await page.textContent('#sheet-summary'), /Blank sheet: 1 page\(s\) of 19 × 18 10 mm boxes \(田字格\), with a pinyin strip/);
  await page.check('input[name="page-layout"][value="full"]');
  await page.check('input[name="blank-box"][value="15"]');
  await page.check('input[name="blank-guide"][value="mi"]');
  await page.fill('#blank-pages', '3');
  await page.dispatchEvent('#blank-pages', 'change');
  assert.match(await page.textContent('#sheet-summary'), /Blank sheet: 3 page\(s\) of 13 × 18 15 mm boxes \(米字格\)\./);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('chinese-handwriting-practice-1.settings')));
  assert.deepEqual([saved.sheetType, saved.blankBox, saved.blankPages, saved.blankGuide], ['blank', 15, 3, 'mi']);
  await page.click('#make-pdf');
  await page.waitForSelector('#save-pdf:not([hidden])', { timeout: 60_000 });
  assert.match(await page.textContent('#progress'), /Done: 3 page\(s\)/);
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#save-pdf')]);
  assert.equal(download.suggestedFilename(), 'blank_15mm_mizige.pdf');
  const file = path.join(OUT, 'app-blank.pdf');
  await download.saveAs(file);
  assert.equal(fs.readFileSync(file).subarray(0, 5).toString(), '%PDF-');
  // Back on the grid sheet, the blank options step aside.
  await page.check('input[name="sheet-type"][value="grid"]');
  assert.ok(await page.isHidden('#blank-options'));
  assert.match(await page.textContent('#sheet-summary'), /The list is empty/);
  assert.deepEqual(problems, []);
  await context.close();
});
