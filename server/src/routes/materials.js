import express, { Router } from 'express';
import { extname } from 'node:path';
import { z } from 'zod';
import { db } from '../db.js';
import { admin, asyncRoute, auth, fail } from '../middleware.js';

export const materialRoutes = Router();
materialRoutes.use(auth);
const kind = z.enum(['QUESTION_GUIDE', 'SYLLABUS']);
const metadata = { id: true, title: true, kind: true, fileName: true, size: true, createdAt: true };
const files = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
};
const fileInfo = z.object({
  kind, title: z.string().trim().min(1).max(120),
  fileName: z.string().min(1).max(180).regex(/^[^/\\\x00-\x1f\x7f]+$/),
}).strict();

function checkFile(content, extension) {
  if (!Buffer.isBuffer(content) || !content.length) fail(400, 'Choose a non-empty file.');
  if (extension === '.pdf' && !content.subarray(0, 5).equals(Buffer.from('%PDF-'))) fail(400, 'The file is not a PDF.');
  if (extension === '.docx' && (!content.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4])) || !content.includes(Buffer.from('word/document.xml')))) {
    fail(400, 'The file is not a Word document.');
  }
  if (extension === '.txt' || extension === '.md') {
    try {
      if (content.includes(0)) throw new Error();
      new TextDecoder('utf-8', { fatal: true }).decode(content);
    } catch { fail(400, 'Text and Markdown files must use UTF-8.'); }
  }
}

materialRoutes.get('/', asyncRoute(async (req, res) => {
  const query = z.object({ kind: kind.optional() }).strict().parse(req.query);
  res.json(await db.studyMaterial.findMany({ where: query, select: metadata, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] }));
}));

materialRoutes.post('/', admin, express.raw({ type: 'application/octet-stream', limit: '10mb' }), asyncRoute(async (req, res) => {
  const data = fileInfo.parse(req.query);
  const extension = extname(data.fileName).toLowerCase();
  const mime = files[extension];
  if (!mime) fail(400, 'Upload a PDF, DOCX, TXT, or Markdown file.');
  checkFile(req.body, extension);
  const material = await db.studyMaterial.create({
    data: { ...data, mime, size: req.body.length, content: req.body }, select: metadata,
  });
  res.status(201).json(material);
}));

materialRoutes.get('/:id/download', asyncRoute(async (req, res) => {
  const material = await db.studyMaterial.findUnique({ where: { id: req.params.id } });
  if (!material) fail(404, 'Document not found.');
  res.attachment(material.fileName).type(material.mime).send(Buffer.from(material.content));
}));

materialRoutes.delete('/:id', admin, asyncRoute(async (req, res) => {
  await db.studyMaterial.delete({ where: { id: req.params.id }, select: { id: true } });
  res.status(204).end();
}));
