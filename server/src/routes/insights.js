import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { asyncRoute, auth } from '../middleware.js';

export const statsRoutes = Router();
const percent = (n, d) => d ? Math.round(n / d * 100) : 0;
const day = date => new Date(date).toISOString().slice(0, 10);
statsRoutes.get('/me', auth, asyncRoute(async (req, res) => {
  const rows = await db.attempt.findMany({
    where: { userId: req.user.id, testId: null, questionOrder: null, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } },
    orderBy: { createdAt: 'desc' },
    include: { answers: { select: { selectedIndex: true, questionSnapshot: true } } },
  });
  const correct = rows.reduce((n, a) => n + a.correct, 0), wrong = rows.reduce((n, a) => n + a.wrong, 0);
  const days = new Set(rows.map(a => day(a.createdAt)));
  const cursor = new Date(); cursor.setUTCHours(0, 0, 0, 0);
  if (!days.has(day(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  let currentStreak = 0;
  while (days.has(day(cursor))) { currentStreak++; cursor.setUTCDate(cursor.getUTCDate() - 1); }
  // Use each question's category so mixed sessions still yield actionable insights.
  const categories = {};
  for (const attempt of rows) for (const answer of attempt.answers) {
    const q = JSON.parse(answer.questionSnapshot);
    const value = categories[q.category] ||= { category: q.category, correct: 0, attempted: 0, sessions: new Set() };
    value.sessions.add(attempt.id);
    if (answer.selectedIndex !== null) { value.attempted++; if (answer.selectedIndex === q.correctIndex) value.correct++; }
  }
  const byCategory = Object.values(categories).map(({ sessions, ...c }) => ({ ...c, tests: sessions.size, accuracy: percent(c.correct, c.attempted) }));
  const weakest = [...byCategory].filter(c => c.attempted > 0).sort((a, b) => a.accuracy - b.accuracy)[0];
  res.json({ testsTaken: rows.length, averageScore: rows.length ? Math.round(rows.reduce((n, a) => n + (a.total ? a.score / a.total * 100 : 0), 0) / rows.length) : 0,
    accuracy: percent(correct, correct + wrong), currentStreak, weakestCategory: weakest?.category ?? null,
    questionsSolved: correct, byCategory, trend: rows.slice(0, 7).reverse().map((a, i) => ({ label: `Test ${i + 1}`, score: percent(a.score, a.total), date: a.createdAt })) });
}));
export const leaderboardRoutes = Router();
leaderboardRoutes.get('/', auth, asyncRoute(async (req, res) => {
  const { period } = z.object({ period: z.enum(['weekly', 'alltime']).default('weekly') }).parse(req.query);
  // Weekly means Monday 00:00 UTC to now; the UI labels this explicitly.
  const start = new Date(); start.setUTCHours(0, 0, 0, 0); start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  const where = {
    testId: null,
    questionOrder: null,
    status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] },
    ...(period === 'weekly' ? { createdAt: { gte: start } } : {}),
  };
  const groups = await db.attempt.groupBy({ by: ['userId'], where,
    _sum: { score: true, correct: true, wrong: true }, _count: { id: true }, orderBy: [{ _sum: { score: 'desc' } }, { userId: 'asc' }], take: 50 });
  const users = await db.user.findMany({ where: { id: { in: groups.map(g => g.userId) } }, select: { id: true, name: true, college: true } });
  res.json(groups.map((g, i) => ({ rank: i + 1, user: users.find(u => u.id === g.userId), score: g._sum.score,
    tests: g._count.id, accuracy: percent(g._sum.correct, g._sum.correct + g._sum.wrong) })));
}));
