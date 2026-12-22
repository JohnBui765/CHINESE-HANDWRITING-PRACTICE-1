// The one PDF worker, shared by tab 2 (the sheets) and tab 3 (the passage). Browser only.
// It makes one PDF at a time: while one is being made, another request is refused.
//
//   makePdf(message, onProgress) -> Promise<{ pdf, pages, kaiFont }>
//
// `message` is what js/sheet-worker.js reads (see there). For the handwriting font it has
// kaiFont ('kaiti' or 'ukai') and, for KaiTi, kaiBytes: Windows' KaiTi read from this computer.
// The bytes are big, so they go to the worker only once: this file remembers which bytes the
// worker already has and leaves them out of later messages. A new worker (after a crash)
// gets them again.

let worker = null;
let workerKaiBytes = null;   // the KaiTi bytes the current worker already has
let job = null;              // the PDF being made: { resolve, reject, onProgress }

function startWorker() {
  if (worker) return worker;
  worker = new Worker(new URL('./sheet-worker.js', import.meta.url), { type: 'module' });
  workerKaiBytes = null;
  worker.onmessage = event => {
    const message = event.data;
    if (!job) return;
    if (message.type === 'progress') {
      job.onProgress(message.text);
      return;
    }
    const finished = job;
    job = null;
    if (message.type === 'done') finished.resolve({ pdf: message.pdf, pages: message.pages, kaiFont: message.kaiFont });
    else finished.reject(new Error(message.message));
  };
  worker.onerror = event => {
    // The worker could not start (or crashed): start a new one next time.
    worker = null;
    workerKaiBytes = null;
    if (job) {
      const finished = job;
      job = null;
      finished.reject(new Error(`The PDF maker did not start: ${event.message || 'unknown problem'}`));
    }
  };
  return worker;
}

// True while a PDF is being made.
export function isMakingPdf() {
  return job !== null;
}

export function makePdf(message, onProgress = () => {}) {
  if (job) return Promise.reject(new Error('Another PDF is being made. Wait until it is done.'));
  return new Promise((resolve, reject) => {
    job = { resolve, reject, onProgress };
    const w = startWorker();
    const toSend = { ...message };
    if (toSend.kaiFont === 'kaiti' && toSend.kaiBytes && toSend.kaiBytes === workerKaiBytes) {
      // The worker already has these bytes: don't send them again.
      delete toSend.kaiBytes;
    } else if (toSend.kaiFont === 'kaiti' && toSend.kaiBytes) {
      workerKaiBytes = toSend.kaiBytes;
    } else {
      delete toSend.kaiBytes;
    }
    w.postMessage(toSend);
  });
}
