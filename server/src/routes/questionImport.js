import express, { Router } from 'express';
import { extname } from 'node:path';
import { createHash } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db.js';
import { auth, admin, asyncRoute, fail } from '../middleware.js';
import { parseQuestionText } from '../questionDocument.js';
import { questionSchema } from './questions.js';
import { extractBinaryDocument } from '../documentExtraction.js';

export const questionImportRoutes = Router();
questionImportRoutes.use(auth, admin, rateLimit({
  windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => req.user.id,
  handler: (req, res) => res.status(429).json({ error: 'Too many document imports. Try again in a few minutes.' }),
}));
const fileQuery = z.object({ fileName: z.string().min(1).max(180).regex(/^[^/\\\x00-\x1f\x7f]+$/) }).strict();
const importSchema = z.object({
  // Content IDs make retrying the same reviewed import safe without another table.
  questions: z.array(questionSchema.extend({ explanation: z.string().trim().max(5000).default('') })).min(1).max(100),
}).strict();

questionImportRoutes.post('/extract', express.raw({ type: 'application/octet-stream', limit: '10mb' }), asyncRoute(async (req, res) => {
  const { fileName } = fileQuery.parse(req.query);
  const extension = extname(fileName).toLowerCase();
  if (!['.pdf', '.docx', '.txt', '.md'].includes(extension)) fail(400, 'Upload a PDF, DOCX, TXT, or Markdown file.');
  const content = req.body;
  if (!Buffer.isBuffer(content) || !content.length) fail(400, 'Choose a non-empty document.');
  let text;
  if (extension === '.txt' || extension === '.md') {
    try {
      if (content.includes(0)) throw new Error();
      text = new TextDecoder('utf-8', { fatal: true }).decode(content);
    } catch { fail(400, 'Text files must use UTF-8.'); }
  } else {
    if (extension === '.pdf' && content.subarray(0, 5).toString() !== '%PDF-') fail(400, 'This is not a valid PDF file.');
    if (extension === '.docx' && (!content.subarray(0, 4).equals(Buffer.from([80, 75, 3, 4])) || !content.includes(Buffer.from('word/document.xml')))) {
      fail(400, 'This is not a valid DOCX file.');
    }
    text = await extractBinaryDocument(content, extension);
  }
  if (text.length > 500000) fail(422, 'The document contains too much text. Split it into smaller files.');
  const questions = parseQuestionText(text);
  if (!questions.length) fail(422, 'No multiple-choice questions found. Use numbered questions with A–D options. Scanned PDFs need OCR before importing.');
  if (questions.length > 100) fail(422, 'Use at most 100 questions per document. Split this file into smaller documents.');
  res.json({ fileName, questions });
}));

questionImportRoutes.post('/save', express.json({ limit: '3mb' }), asyncRoute(async (req, res) => {
  const { questions } = importSchema.parse(req.body);
  const topics = await db.topic.findMany({ where: { id: { in: [...new Set(questions.map(q => q.topicId))] } } });
  for (const q of questions) {
    if (!topics.some(t => t.id === q.topicId && t.category === q.category)) fail(400, 'Choose a topic in each question’s category.');
    const options = [q.option1, q.option2, q.option3, q.option4];
    if (new Set(options.map(option => option.toLowerCase())).size !== 4) fail(400, 'Each question must have four different options.');
  }
  const rows = await db.$transaction(questions.map(q => {
    const hash = createHash('sha256').update(JSON.stringify([req.user.id, q])).digest('hex');
    return db.question.upsert({ where: { id: `import-${hash}` }, update: {}, create: { ...q, id: `import-${hash}` } });
  }));
  res.status(201).json({ questions: [...new Map(rows.map(q => [q.id, q])).values()] });
}));
