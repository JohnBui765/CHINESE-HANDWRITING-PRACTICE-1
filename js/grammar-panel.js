// The Grammar sheet on tab 2 (Sheet type "Grammar sheet"): paste or open an AI's grammar
// summary (prompts/grammar.txt asks for it), see the check of every line, make the PDF with
// the shared worker (pdf-maker.js). The file is read by grammar.js and laid out by
// grammar-sheet.js.

import { readGrammar, grammarIsEmpty, grammarSummary } from './grammar.js';
import { layoutGrammar } from './grammar-sheet.js';
import { safeFileName } from './extract.js';
import { readFile } from './readers.js';
import { loadGrammar, saveGrammar, saveFile } from './store.js';
import { makePdf } from './pdf-maker.js';
import { KAI_FONT_NAMES } from './kai-font.js';

const $ = id => document.getElementById(id);

function el(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes)) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') node.className = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) node.append(child);
  return node;
}

// options = { fontChars (a Set, filled once the app's data has loaded), kaiFont ({ active(),
// message(), prepare() }, from app.js) }. Returns { refresh } for app.js to call when the
// character list has loaded or the font changed.
export function initGrammarPanel({ fontChars, kaiFont }) {
  let kept = loadGrammar() || { name: '', text: '' };   // { name, text }: the grammar file
  let doc = null;        // what readGrammar made of it
  let pdfBlob = null;
  let making = false;

  const message = (text, kind = '') => {
    $('grammar-message').textContent = text;
    $('grammar-message').className = 'message ' + kind;
  };

  function read() {
    doc = kept.text.trim() ? readGrammar(kept.text, kept.name, { fontChars }) : null;
  }

  function render() {
    const empty = !doc || grammarIsEmpty(doc);
    $('grammar-empty').hidden = !empty;
    $('grammar-check').hidden = empty;
    pdfBlob = null;
    $('grammar-save-pdf').hidden = true;
    if (empty) {
      $('grammar-make').disabled = true;
      return;
    }
    const pages = layoutGrammar(doc).pages.length;
    $('grammar-summary').textContent = `${grammarSummary(doc)}, on about ${pages} page(s).`;
    // Lines, not problems: one line may have two.
    const errorLines = new Set(doc.problems.filter(p => p.kind === 'error').map(p => p.line));
    const errors = errorLines.size;
    const warnings = new Set(doc.problems.filter(p => !errorLines.has(p.line)).map(p => p.line)).size;
    $('grammar-verdict').textContent = !doc.problems.length
      ? 'Every line reads well.'
      : `${warnings ? `${warnings} line(s) to check (orange)` : ''}${warnings && errors ? ', ' : ''}` +
        `${errors ? `${errors} line(s) left out (red)` : ''}. Everything else is printed.`;
    $('grammar-verdict').className = doc.problems.length ? 'hint' : 'message ok';
    $('grammar-problems').replaceChildren(...doc.problems.map(p => el('li', { class: p.kind === 'error' ? 'error' : 'warn' },
      el('b', {}, `Line ${p.line}: `), p.message)));
    $('grammar-make').disabled = making;
    $('grammar-font').textContent = `Handwriting font in use: ${KAI_FONT_NAMES[kaiFont.active()] || 'UKai'}. You can change it above.`;
  }

  function use(text, name) {
    // The prompt itself, pasted back: say so and keep the file there was.
    if (readGrammar(text, name).echoedPrompt) {
      message('This is the prompt itself, not the AI’s reply. Paste it into your grammar chat, then paste the reply here.', 'problem');
      return;
    }
    kept = { name: name || '', text };
    saveGrammar(kept);
    read();
    if (grammarIsEmpty(doc)) {
      message('No grammar lines were found. The file starts with a line like “# 在 | zài | Grammar”; Ask an AI at ' +
        'the top (Nothing → Sum up a grammar chat) gives the prompt that asks for it.', 'problem');
    } else {
      message(`Read “${doc.name}”.`, 'ok');
    }
    render();
  }

  $('grammar-read').addEventListener('click', () => {
    const text = $('grammar-paste').value;
    if (!text.trim()) {
      message('Paste the AI’s grammar summary into the box first.', 'problem');
      return;
    }
    use(text, '');
    $('grammar-paste').value = '';
  });
  $('grammar-open').addEventListener('click', () => $('grammar-file').click());
  $('grammar-file').addEventListener('change', async () => {
    const file = $('grammar-file').files[0];
    $('grammar-file').value = '';
    if (!file) return;
    message(`Reading ${file.name}…`);
    try {
      const result = await readFile(file);
      if (result.picture) {
        message('This file is a picture, there is no text inside. Paste the AI’s summary instead.', 'problem');
        return;
      }
      use(result.text, result.name);
    } catch (error) {
      message(`Could not read ${file.name}: ${error.message}`, 'problem');
    }
  });
  $('grammar-save').addEventListener('click', () => {
    if (!doc) return;
    const blob = new Blob([kept.text], { type: 'text/plain;charset=utf-8' });
    saveFile(blob, `${safeFileName(doc.name)}_grammar.txt`).catch(error => message(`Could not save: ${error.message}`, 'problem'));
  });
  $('grammar-clear').addEventListener('click', () => {
    if (!doc || !window.confirm('Clear the grammar file?')) return;
    kept = { name: '', text: '' };
    saveGrammar(kept);
    doc = null;
    message('');
    render();
  });
  $('grammar-make').addEventListener('click', async () => {
    if (!doc || making) return;
    making = true;
    $('grammar-make').disabled = true;
    await kaiFont.prepare();
    pdfBlob = null;
    $('grammar-save-pdf').hidden = true;
    const progress = $('grammar-progress');
    progress.className = 'message';
    progress.textContent = 'Starting…';
    try {
      const result = await makePdf({ sheetType: 'grammar', grammar: doc, title: doc.title, ...kaiFont.message() },
        text => { progress.textContent = text; });
      pdfBlob = new Blob([result.pdf], { type: 'application/pdf' });
      progress.textContent = `Done: ${result.pages} page(s) in ${KAI_FONT_NAMES[result.kaiFont] || 'UKai'}. Press “Save PDF”.`;
      progress.className = 'message ok';
      $('grammar-save-pdf').hidden = false;
    } catch (error) {
      progress.textContent = `The PDF could not be made: ${error.message}`;
      progress.className = 'message problem';
    }
    making = false;
    $('grammar-make').disabled = false;
  });
  $('grammar-save-pdf').addEventListener('click', () => {
    if (!pdfBlob) return;
    saveFile(pdfBlob, `${safeFileName(doc.name)}_grammar.pdf`).catch(error => {
      $('grammar-progress').textContent = `Could not save: ${error.message}`;
      $('grammar-progress').className = 'message problem';
    });
  });

  read();
  render();
  return {
    // The character list has loaded, or the font changed: check and show again.
    refresh() {
      read();
      render();
    },
  };
}
