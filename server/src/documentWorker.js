// This module runs in an isolated child process, never inside Express.
process.once('message', async ({ content, extension }) => {
  try {
    const buffer = Buffer.from(content);
    let text;
    if (extension === '.pdf') {
      const { PDFParse } = await import('pdf-parse');
      const parser = new PDFParse({ data: new Uint8Array(buffer), isEvalSupported: false, useSystemFonts: false });
      try {
        const info = await parser.getInfo();
        if (info.total > 100) throw new Error('Use a document with at most 100 pages.');
        text = (await parser.getText()).text;
      } finally {
        await parser.destroy();
      }
    } else {
      const { default: mammoth } = await import('mammoth');
      text = (await mammoth.extractRawText({ buffer })).value;
    }
    if (text.length > 500000) throw new Error('The document contains too much text. Split it into smaller files.');
    process.send({ text }, () => process.disconnect());
  } catch (error) {
    process.send({ error: error.message }, () => process.disconnect());
  }
});
