import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db.js';
import { auth, admin, asyncRoute, fail } from '../middleware.js';
import { lazyExpireAttempt } from '../proctored.js';

export const feedbackRoutes = Router();
const attemptId = z.string().min(1).max(100);
const fields = z.object({
  rating: z.number().int().min(1).max(5),
  experience: z.string().trim().max(2000).default(''),
  suggestions: z.string().trim().max(2000).default(''),
}).strict();
const limit = rateLimit({ windowMs: 60000, limit: 20, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => req.user.id, message: { error: 'Too many feedback updates. Please wait a minute.' } });

async function ownCompletedAttempt(req) {
  const id = attemptId.parse(req.params.id);
  let attempt = await db.attempt.findFirst({ where: { id, userId: req.user.id }, include: { test: true } });
  if (!attempt) fail(404, 'Attempt not found.');
  attempt = await lazyExpireAttempt(attempt);
  if (!['SUBMITTED', 'AUTO_SUBMITTED'].includes(attempt.status)) fail(409, 'Submit your test before sharing feedback.');
  return attempt;
}
feedbackRoutes.get('/attempts/:id/feedback', auth, asyncRoute(async (req, res) => {
  const attempt = await ownCompletedAttempt(req);
  res.json({ feedback: await db.testFeedback.findUnique({ where: { attemptId: attempt.id } }) });
}));
feedbackRoutes.put('/attempts/:id/feedback', auth, limit, asyncRoute(async (req, res) => {
  const data = fields.parse(req.body);
  const attempt = await ownCompletedAttempt(req);
  const feedback = await db.testFeedback.upsert({
    where: { attemptId: attempt.id }, create: { ...data, attemptId: attempt.id }, update: data,
  });
  res.json({ feedback });
}));
feedbackRoutes.get('/admin/feedback', auth, admin, asyncRoute(async (req, res) => {
  const { page, testId, rating } = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    testId: attemptId.optional(), rating: z.coerce.number().int().min(1).max(5).optional(),
  }).strict().parse(req.query);
  const where = { ...(testId && { attempt: { testId } }), ...(rating && { rating }) };
  const [count, summary, feedback] = await db.$transaction([
    db.testFeedback.count({ where }), db.testFeedback.aggregate({ where, _avg: { rating: true } }),
    db.testFeedback.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * 20, take: 20,
      select: { id: true, rating: true, experience: true, suggestions: true, createdAt: true, updatedAt: true,
        attempt: { select: { id: true, category: true, test: { select: { id: true, title: true } }, user: { select: { name: true, email: true } } } } },
    }),
  ]);
  res.json({ feedback, count, averageRating: summary._avg.rating, page, totalPages: Math.max(1, Math.ceil(count / 20)) });
}));
