import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { admin, asyncRoute, auth, fail } from '../middleware.js';
import { canReleaseResult, sweepExpiredAttempts, testTransaction } from '../proctored.js';

export const adminWorkspaceRoutes = Router();
adminWorkspaceRoutes.use(auth, admin);
const submitted = ['SUBMITTED', 'AUTO_SUBMITTED'];
const assignedResults = { testId: { not: null }, status: { in: submitted }, user: { role: 'student' } };
const idSchema = z.string().trim().min(1).max(100);
const percent = (score, total) => total ? Math.round(1000 * score / total) / 10 : 0;

adminWorkspaceRoutes.get('/overview', asyncRoute(async (req, res) => {
  const now = new Date();
  await sweepExpiredAttempts(now);
  const [students, tests, live, submissions, materials, delivered] = await db.$transaction([
    db.student.count(),
    db.test.count(),
    db.test.count({ where: { opensAt: { lte: now }, closesAt: { gt: now }, assignments: { some: {} } } }),
    db.attempt.count({ where: assignedResults }), db.studyMaterial.count(), db.reportDelivery.count(),
  ]);
  res.json({ students, tests, live, submissions, materials, delivered });
}));

adminWorkspaceRoutes.get('/marks', asyncRoute(async (req, res) => {
  const { page, testId, search } = z.object({
    page: z.coerce.number().int().min(1).max(100000).default(1),
    testId: idSchema.optional(), search: z.string().trim().max(120).optional(),
  }).strict().parse(req.query);
  await sweepExpiredAttempts(new Date(), testId ? { testId } : {});
  const where = { ...assignedResults, ...(testId && { testId }) };
  if (search) where.user = { role: 'student', OR: [{ name: { contains: search } }, { email: { contains: search } }] };
  const pageSize = 20;
  const [count, rows] = await db.$transaction([
    db.attempt.count({ where }),
    db.attempt.findMany({
      where, skip: (page - 1) * pageSize, take: pageSize, orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true, score: true, total: true, correct: true, wrong: true, skipped: true, submittedAt: true,
        user: { select: { name: true, email: true } },
        test: { select: { id: true, title: true, passingMarks: true, showResults: true, resultsReleased: true, closesAt: true } },
        reportDelivery: { select: { sentAt: true } },
      },
    }),
  ]);
  const now = new Date();
  const results = rows.map(({ test, reportDelivery, ...row }) => ({
    ...row, test: { id: test.id, title: test.title }, passed: row.score >= test.passingMarks,
    released: canReleaseResult(test, now), sentAt: reportDelivery?.sentAt ?? null,
  }));
  res.json({ results, count, totalPages: Math.max(1, Math.ceil(count / pageSize)) });
}));

adminWorkspaceRoutes.post('/marks/:id/send', asyncRoute(async (req, res) => {
  const id = idSchema.parse(req.params.id);
  z.object({}).strict().parse(req.body ?? {});
  await sweepExpiredAttempts(new Date(), { id });
  const delivery = await testTransaction(async tx => {
    const attempt = await tx.attempt.findFirst({ where: { ...assignedResults, id }, include: { test: true } });
    if (!attempt) fail(404, 'Submitted student attempt not found.');
    if (!canReleaseResult(attempt.test)) fail(409, 'Release this result before sending the report.');
    return tx.reportDelivery.upsert({
      where: { attemptId: id }, create: { attemptId: id, sentBy: req.user.id }, update: {},
      select: { sentAt: true },
    });
  });
  res.json(delivery);
}));

adminWorkspaceRoutes.get('/rankings', asyncRoute(async (req, res) => {
  const { testId } = z.object({ testId: idSchema.optional() }).strict().parse(req.query);
  await sweepExpiredAttempts(new Date(), testId ? { testId } : {});
  const rows = await db.attempt.findMany({
    where: { ...assignedResults, ...(testId && { testId }) },
    select: { userId: true, testId: true, score: true, total: true, user: { select: { name: true, college: true } } },
  });
  const students = new Map();
  for (const row of rows) {
    if (!students.has(row.userId)) students.set(row.userId, { id: row.userId, ...row.user, best: new Map() });
    const { best } = students.get(row.userId);
    const score = row.total ? row.score / row.total : 0;
    if (!best.has(row.testId) || score > best.get(row.testId)) best.set(row.testId, score);
  }
  const ranked = [...students.values()].map(({ best, ...student }) => ({
    ...student, tests: best.size, average: percent([...best.values()].reduce((sum, score) => sum + score, 0), best.size),
  })).sort((a, b) => b.average - a.average || b.tests - a.tests || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  res.json(ranked.slice(0, 50));
}));
