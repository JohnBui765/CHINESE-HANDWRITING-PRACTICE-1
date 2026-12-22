// Tests for js/pdf-maker.js, the PDF worker shared by tabs 2 and 3 (run: node --test tests/pdf-maker.test.js).
// A stand-in Worker records what the page sends; no PDF is made here.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const workers = [];
globalThis.Worker = class {
  constructor(url) {
    this.url = String(url);
    this.sent = [];
    workers.push(this);
  }
  postMessage(message) {
    this.sent.push(message);
  }
  // What the real worker would answer.
  answer(data) {
    this.onmessage({ data });
  }
};
const { makePdf, isMakingPdf } = await import('../js/pdf-maker.js');

test('one worker, one PDF at a time; KaiTi\u2019s bytes are sent once per worker', async () => {
  const bytes = new ArrayBuffer(8);
  const progress = [];
  const first = makePdf({ sheetType: 'passage', kaiFont: 'kaiti', kaiBytes: bytes }, text => progress.push(text));
  assert.equal(workers.length, 1);
  assert.match(workers[0].url, /sheet-worker\.js$/);
  assert.equal(workers[0].sent[0].kaiBytes, bytes, 'the first message carries the bytes');
  assert.equal(isMakingPdf(), true);
  await assert.rejects(makePdf({ sheetType: 'grid', kaiFont: 'ukai' }), /Another PDF is being made/);
  workers[0].answer({ type: 'progress', text: 'Drawing 2 page(s)…' });
  workers[0].answer({ type: 'done', pdf: new Uint8Array(3), pages: 2, kaiFont: 'kaiti' });
  assert.deepEqual((await first).pages, 2);
  assert.deepEqual(progress, ['Drawing 2 page(s)…']);
  assert.equal(isMakingPdf(), false);

  // The same worker already has the bytes.
  const second = makePdf({ sheetType: 'grid', kaiFont: 'kaiti', kaiBytes: bytes });
  assert.equal(workers.length, 1);
  assert.equal('kaiBytes' in workers[0].sent[1], false);
  workers[0].answer({ type: 'error', message: 'KaiTi on this computer has no 犇.' });
  await assert.rejects(second, /no 犇/);

  // The backup font never sends bytes.
  const third = makePdf({ sheetType: 'grid', kaiFont: 'ukai', kaiBytes: bytes });
  assert.equal('kaiBytes' in workers[0].sent[2], false);
  workers[0].answer({ type: 'done', pdf: new Uint8Array(1), pages: 1, kaiFont: 'ukai' });
  await third;

  // A worker that fails to start is replaced, and the new one gets the bytes again.
  const fourth = makePdf({ sheetType: 'passage', kaiFont: 'kaiti', kaiBytes: bytes });
  workers[0].onerror({ message: 'boom' });
  await assert.rejects(fourth, /did not start: boom/);
  const fifth = makePdf({ sheetType: 'passage', kaiFont: 'kaiti', kaiBytes: bytes });
  assert.equal(workers.length, 2);
  assert.equal(workers[1].sent[0].kaiBytes, bytes);
  workers[1].answer({ type: 'done', pdf: new Uint8Array(1), pages: 1, kaiFont: 'kaiti' });
  await fifth;
});
