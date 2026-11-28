import { fork } from 'node:child_process';

// Native PDF dependencies must not share the API process: a parser crash should
// fail one upload rather than bring down Express (worker threads share a process).
export function extractBinaryDocument(content, extension) {
  return new Promise((resolve, reject) => {
    const child = fork(new URL('./documentWorker.js', import.meta.url), [], {
      execArgv: ['--max-old-space-size=256'], serialization: 'advanced',
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true,
    });
    let settled = false;
    function finish(error, text) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) {
        child.kill();
        reject(Object.assign(new Error(error), { status: 422 }));
      } else resolve(text);
    }
    const timer = setTimeout(() => finish('Document processing timed out. Try a smaller file.'), 20000);
    child.once('message', result => finish(result.error, result.text));
    child.once('error', () => finish('Could not start the document reader. Please try again.'));
    child.once('exit', () => finish('The document reader stopped unexpectedly. The website is still running; please retry the upload.'));
    child.send({ content, extension }, error => { if (error) finish('Could not send the document to the reader. Please retry.'); });
  });
}
