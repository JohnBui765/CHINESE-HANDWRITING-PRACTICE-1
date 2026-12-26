// Tab 3 · Passage 稿纸: the screen. It reads a passage (passage.js), shows the check list and
// makes the PDF with the shared worker (pdf-maker.js). The spec is docs/passage-tab.md.

import {
  readPassage, toPassageText, passagePrompt, passageChecks, passageStats, passageGeometry, hasPinyin, PASSAGE_BOXES,
} from './passage.js';
import { safeFileName } from './extract.js';
import { readFile } from './readers.js';
import { saveSettings, loadPassage, savePassage, saveFile, copyText } from './store.js';
import { makePdf } from './pdf-maker.js';
import { KAI_FONT_NAMES } from './kai-font.js';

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

// options = { settings (the app's one settings object), fontChars, common (Sets), prompts
// ({ write, copy }), kaiFont ({ active(), message(), prepare() }: the handwriting font in use,
// from app.js) }. Returns { fontChanged } for app.js to call when the font changes.
export function initPassageTab({ settings, fontChars, common, prompts, kaiFont }) {
  let passage = null;    // the PassageResult on screen, or null
  let pdfBlob = null;    // the last PDF made
  let making = false;    // true while the PDF is being made
  let version = 0;       // counts changes, so a PDF made before a change is not offered

  // The kept passage, read again.
  const kept = loadPassage();
  if (kept && kept.text) {
    passage = readPassage(kept.text, kept.name);
    if (kept.name) passage.name = kept.name;
    $('passage-paste').value = kept.text;
  }

  function message(text, kind = '') {
    $('passage-message').textContent = text;
    $('passage-message').className = 'message ' + kind;
  }

  // The message line of card 1 "Ask an AI".
  function askMessage(text, kind = '') {
    $('passage-ask-message').textContent = text;
    $('passage-ask-message').className = 'message ' + kind;
  }

  function keep() {
    savePassage(passage ? { name: passage.name, text: toPassageText(passage) } : null);
  }

  // Something changed: the old PDF no longer fits.
  function changed() {
    version++;
    pdfBlob = null;
    $('passage-save-pdf').hidden = true;
    $('passage-progress').textContent = '';
    $('passage-progress').className = 'message';
    render();
  }

  // ---- reading ----

  function use(result) {
    if (result.echoedExample) {
      message('This only repeats the prompt\u2019s example. Paste the AI\u2019s real answer.', 'problem');
      return;
    }
    if (result.nothing && !result.sentences.length) {
      message(`The AI found nothing to copy (${result.nothing}).`, 'problem');
      return;
    }
    if (result.continueFrom !== null) {
      message(`This reply is not finished: the AI stopped before paragraph ${result.continueFrom}. In the AI chat, type ` +
        '\u201ccontinue\u201d. Then paste the next part at the end of the same box, under the first part, and press ' +
        '\u201cRead text\u201d again.', 'problem');
      return;
    }
    if (result.wordList) {
      message('This looks like a word list: paste it on tab 1.', 'problem');
      return;
    }
    if (!result.sentences.length && !result.title) {
      message('No Chinese text found.', 'problem');
      return;
    }
    passage = result;
    keep();
    message(`Read ${passage.sentences.length} sentence(s). Check them below.`, 'ok');
    changed();
  }

  function readPasted() {
    const text = $('passage-paste').value;
    if (!text.trim()) {
      message('Paste the AI\u2019s reply (or a Chinese text) first.', 'problem');
      return;
    }
    use(readPassage(text, ''));
  }

  async function openFile(file) {
    message(`Reading ${file.name}\u2026`);
    try {
      const read = await readFile(file);
      if (read.picture) {
        message('This PDF is a picture, there is no text inside. Use Ask an AI \u2192 Copy a textbook text \u2192 \u201cCopy prompt\u201d, then paste the AI\u2019s reply here.', 'problem');
        return;
      }
      $('passage-paste').value = read.text;
      use(readPassage(read.text, read.name));
    } catch (error) {
      message(`Could not read ${file.name}: ${error.message}`, 'problem');
    }
  }

  function copyPrompt(which) {
    if (!prompts[which]) {
      askMessage('The prompt is not loaded yet. Try again in a moment.', 'problem');
      return;
    }
    const text = which === 'write'
      ? passagePrompt(prompts.write, { level: settings.passageLevel, length: settings.passageLength, topic: settings.passageTopic })
      : prompts.copy;
    const done = which === 'write'
      ? `AI prompt copied: a passage at HSK ${settings.passageLevel} of about ${settings.passageLength} boxes. Paste it into ChatGPT, Gemini or Claude, then paste the reply below.`
      : 'AI prompt copied. Paste it into ChatGPT, Gemini or Claude with your textbook pages, then paste the reply below.';
    copyText(text, $('passage-prompt-box'), () => askMessage(done, 'ok'));
  }

  // ---- the check list ----

  function parts() {
    const keyPossible = passage ? hasPinyin(passage) : true;
    return {
      practice: Boolean(settings.passageParts.practice),
      key: Boolean(settings.passageParts.key) && keyPossible,
      keyPossible,
    };
  }

  function options() {
    const { practice, key } = parts();
    return { box: settings.passageBox, colour: settings.passageColour, parts: { practice, key } };
  }

  // One row of the check list: the KaiTi preview with the print form under it, the pinyin,
  // "- English", and the row's warnings and errors.
  function sentenceRow(text, pinyin, meaning, flags, extraClass = '') {
    return el('li', { class: `word passage-row ${extraClass}`.trim() },
      el('div', { class: 'preview', lang: 'zh' },
        el('span', { class: 'kai' }, text),
        el('span', { class: 'print' }, text)),
      el('div', { class: 'info' },
        pinyin ? el('b', {}, pinyin) : 'no pinyin',
        meaning ? el('div', {}, `- ${meaning}`) : null),
      (flags.warnings.length || flags.errors.length) ? el('ul', { class: 'flags' },
        ...flags.errors.map(t => el('li', { class: 'error' }, t)),
        ...flags.warnings.map(t => el('li', { class: 'warn' }, t))) : null);
  }

  function render() {
    renderSettings();
    $('passage-font').textContent = kaiFont.active() === 'kaiti'
      ? 'Handwriting font: KaiTi from this computer (change it in \u2699 Settings, at the top).'
      : 'Handwriting font: UKai, the backup font (change it in \u2699 Settings, at the top).';
    const list = $('passage-list');
    $('passage-empty').hidden = Boolean(passage);
    $('passage-name').value = passage ? passage.name : '';
    $('passage-name').disabled = !passage;
    if (!passage) {
      list.replaceChildren();
      $('passage-notices').replaceChildren();
      $('passage-summary').textContent = '';
      $('passage-make').disabled = true;
      $('passage-key-note').textContent = '';
      return;
    }
    const g = passageGeometry(settings.passageBox);
    const checks = passageChecks(passage, { fontChars, common, columns: g.columns });
    const rows = [];
    if (passage.title) {
      rows.push(sentenceRow(passage.title.text, passage.title.pinyin, passage.title.meaning, checks.title, 'passage-title'));
    }
    let paragraph = null;
    passage.sentences.forEach((s, k) => {
      if (paragraph !== null && s.paragraph !== paragraph) {
        rows.push(el('li', { class: 'paragraph-line' }, `Paragraph ${s.paragraph}`));
      }
      paragraph = s.paragraph;
      rows.push(sentenceRow(s.text, s.pinyin, s.meaning, checks.sentences[k]));
    });
    list.replaceChildren(...rows);

    const notices = [...passage.notices];
    if (passage.plain) notices.push('Read as plain text: no pinyin and no English, so there is no answer key.');
    notices.push(...checks.errors);
    $('passage-notices').replaceChildren(...notices.map(text => el('p', { class: 'notice' }, text)));

    // The summary, computed with the same layout as the PDF.
    const stats = passageStats(passage, options());
    const paragraphs = new Set(passage.sentences.map(s => s.paragraph)).size;
    const { practice, key, keyPossible } = parts();
    const pieces = [`${paragraphs} paragraph(s)`, `${passage.sentences.length} sentence(s)`, `${stats.boxes} boxes`, `${stats.rows} rows`];
    if (practice) pieces.push(`Practice ${stats.pages.practice} page(s)`);
    if (key) pieces.push(`Answer key ${stats.pages.key} page(s)`);
    $('passage-summary').textContent = `${pieces.join(' · ')} (${settings.passageBox} mm boxes)`;

    $('passage-key-note').textContent = keyPossible ? '' : 'No sentence has pinyin, so the answer key is off.';
    const errors = checks.errors.length + checks.title.errors.length + checks.sentences.reduce((n, c) => n + c.errors.length, 0);
    $('passage-make').disabled = making || errors > 0 || (!practice && !key);
    if (errors) {
      $('passage-progress').textContent = 'Fix the red problems above to make the PDF.';
      $('passage-progress').className = 'message problem';
    } else if (!practice && !key) {
      $('passage-progress').textContent = 'Tick at least one part.';
      $('passage-progress').className = 'message problem';
    } else if (!pdfBlob && $('passage-progress').classList.contains('problem')) {
      $('passage-progress').textContent = '';
      $('passage-progress').className = 'message';
    }
  }

  function renderSettings() {
    const copy = settings.passageAsk === 'copy';
    $('passage-ask-write').setAttribute('aria-pressed', String(!copy));
    $('passage-ask-copy').setAttribute('aria-pressed', String(copy));
    $('passage-write-panel').hidden = copy;
    $('passage-copy-panel').hidden = !copy;
    for (const radio of document.querySelectorAll('input[name="passage-box"]')) radio.checked = Number(radio.value) === settings.passageBox;
    for (const radio of document.querySelectorAll('input[name="passage-colour"]')) radio.checked = radio.value === settings.passageColour;
    const { keyPossible } = parts();
    $('passage-part-practice').checked = Boolean(settings.passageParts.practice);
    $('passage-part-key').checked = Boolean(settings.passageParts.key) && keyPossible;
    $('passage-part-key').disabled = !keyPossible;
    $('passage-level').value = String(settings.passageLevel);
    $('passage-length').value = String(settings.passageLength);
    if (document.activeElement !== $('passage-topic')) $('passage-topic').value = settings.passageTopic;
  }

  // ---- the PDF ----

  async function make() {
    if (!passage || $('passage-make').disabled) return;
    making = true;
    $('passage-make').disabled = true;
    await kaiFont.prepare();
    pdfBlob = null;
    $('passage-save-pdf').hidden = true;
    $('passage-progress').className = 'message';
    $('passage-progress').textContent = 'Starting\u2026';
    const name = passage.name || 'Untitled';
    const madeFor = version;
    try {
      const result = await makePdf({
        sheetType: 'passage',
        passage: JSON.parse(JSON.stringify(passage)),
        passageOptions: options(),
        title: name,
        ...kaiFont.message(),
      }, text => { $('passage-progress').textContent = text; });
      if (madeFor !== version) throw new Error('the passage or a setting changed meanwhile. Press \u201cMake PDF\u201d again.');
      pdfBlob = new Blob([result.pdf], { type: 'application/pdf' });
      $('passage-progress').textContent = `Done: ${result.pages} page(s) in ${KAI_FONT_NAMES[result.kaiFont] || 'UKai'}. Press \u201cSave PDF\u201d.`;
      $('passage-progress').className = 'message ok';
      $('passage-save-pdf').hidden = false;
    } catch (error) {
      $('passage-progress').textContent = `The PDF could not be made: ${error.message}`;
      $('passage-progress').className = 'message problem';
    }
    making = false;
    render();
  }

  function savePdf() {
    if (!pdfBlob || !passage) return;
    saveFile(pdfBlob, `${safeFileName(passage.name || 'Untitled')}_gaozhi.pdf`).catch(error => {
      $('passage-progress').textContent = `Could not save: ${error.message}`;
      $('passage-progress').className = 'message problem';
    });
  }

  function savePassageFile() {
    if (!passage) return;
    const blob = new Blob([toPassageText(passage)], { type: 'text/plain;charset=utf-8' });
    saveFile(blob, `${safeFileName(passage.name || 'Untitled')}.txt`).catch(error => message(`Could not save: ${error.message}`, 'problem'));
  }

  // ---- wiring ----

  function setting(key, value) {
    settings[key] = value;
    saveSettings(settings);
    changed();
  }

  $('passage-read').addEventListener('click', readPasted);
  $('passage-open').addEventListener('click', () => $('passage-file').click());
  $('passage-file').addEventListener('change', event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (file) openFile(file);
  });
  $('passage-copy-prompt').addEventListener('click', () => copyPrompt(settings.passageAsk === 'copy' ? 'copy' : 'write'));
  for (const [id, value] of [['passage-ask-write', 'write'], ['passage-ask-copy', 'copy']]) {
    $(id).addEventListener('click', () => {
      settings.passageAsk = value;
      saveSettings(settings);
      askMessage('');
      renderSettings();
    });
  }
  $('passage-select-prompt').addEventListener('click', () => {
    $('passage-prompt-text').focus();
    $('passage-prompt-text').select();
  });
  $('passage-level').addEventListener('change', () => setting('passageLevel', Number($('passage-level').value) || 1));
  $('passage-length').addEventListener('change', () => setting('passageLength', Number($('passage-length').value) || 150));
  $('passage-topic').addEventListener('input', () => {
    settings.passageTopic = $('passage-topic').value;
    saveSettings(settings);
  });
  $('passage-name').addEventListener('input', () => {
    if (!passage) return;
    passage.name = $('passage-name').value;
    keep();
    version++;
    pdfBlob = null;
    $('passage-save-pdf').hidden = true;
  });
  $('passage-name').addEventListener('change', () => {
    if (passage && !passage.name.trim()) passage.name = 'Untitled';
    keep();
    changed();
  });
  for (const radio of document.querySelectorAll('input[name="passage-box"]')) {
    radio.addEventListener('change', () => setting('passageBox', PASSAGE_BOXES.includes(Number(radio.value)) ? Number(radio.value) : 10));
  }
  for (const radio of document.querySelectorAll('input[name="passage-colour"]')) {
    radio.addEventListener('change', () => setting('passageColour', radio.value === 'bw' ? 'bw' : 'colour'));
  }
  for (const part of ['practice', 'key']) {
    $(`passage-part-${part}`).addEventListener('change', event => {
      setting('passageParts', { ...settings.passageParts, [part]: event.target.checked });
    });
  }
  $('passage-make').addEventListener('click', make);
  $('passage-save-pdf').addEventListener('click', savePdf);
  $('passage-save').addEventListener('click', savePassageFile);
  $('passage-clear').addEventListener('click', () => {
    if (passage && !window.confirm('Remove the passage?')) return;
    passage = null;
    $('passage-paste').value = '';
    keep();
    message('');
    changed();
  });

  render();
  return { fontChanged: render };
}
