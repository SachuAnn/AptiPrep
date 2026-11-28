import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { CATEGORIES } from '../config.js';
import { asyncRoute, auth, fail } from '../middleware.js';
import { publicQuestion } from './questions.js';
import { availableForPractice, canReleaseResult } from '../proctored.js';

export const topicRoutes = Router();
topicRoutes.get('/', asyncRoute(async (req, res) => {
  const { category } = z.object({ category: z.enum(CATEGORIES).optional() }).parse(req.query);
  res.json(await db.topic.findMany({ where: category ? { category } : {}, include: { _count: { select: { questions: true } } }, orderBy: { category: 'asc' } }));
}));
topicRoutes.get('/:id', asyncRoute(async (req, res) => {
  const topic = await db.topic.findUnique({ where: { id: req.params.id } });
  if (!topic) fail(404, 'Topic not found.'); res.json(topic);
}));
export const bookmarkRoutes = Router();
bookmarkRoutes.use(auth);
bookmarkRoutes.get('/', asyncRoute(async (req, res) => {
  const rows = await db.bookmark.findMany({ where: { userId: req.user.id }, include: { question: true }, orderBy: { id: 'desc' } });
  // A bookmark is also possible during practice; never leak unearned solutions here.
  const reviewed = await db.attemptAnswer.findMany({
    where: {
      attempt: {
        userId: req.user.id,
        status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
      },
    },
    select: { questionId: true, attempt: { select: { test: true, questionOrder: true } } },
  });
  const seen = new Set(
    reviewed
      .filter(a => a.attempt.test ? canReleaseResult(a.attempt.test) : !a.attempt.questionOrder)
      .map(a => a.questionId)
  );
  const reviewable = await db.question.findMany({ where: { id: { in: [...seen].filter(Boolean) }, ...availableForPractice() }, select: { id: true } });
  const reviewableIds = new Set(reviewable.map(q => q.id));
  res.json(rows.map(b => ({ ...b, question: reviewableIds.has(b.questionId) ? b.question : publicQuestion(b.question) })));
}));
bookmarkRoutes.post('/', asyncRoute(async (req, res) => {
  const { questionId, note } = z.object({ questionId: z.string().min(1), note: z.string().max(2000).optional() }).strict().parse(req.body);
  if (!await db.question.findUnique({ where: { id: questionId } })) fail(404, 'Question no longer exists.');
  res.json(await db.bookmark.upsert({ where: { userId_questionId: { userId: req.user.id, questionId } },
    create: { userId: req.user.id, questionId, note: note ?? '' }, update: note === undefined ? {} : { note } }));
}));
async function removeBookmark(req, res) {
  const id = req.params.id || z.object({ id: z.string().min(1) }).parse(req.body).id;
  const deleted = await db.bookmark.deleteMany({ where: { id, userId: req.user.id } });
  if (!deleted.count) fail(404, 'Bookmark not found.'); res.status(204).end();
}
bookmarkRoutes.delete('/', asyncRoute(removeBookmark));
bookmarkRoutes.delete('/:id', asyncRoute(removeBookmark));
