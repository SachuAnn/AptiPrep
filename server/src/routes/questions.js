import { Router } from 'express';
import { randomInt, randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { db } from '../db.js';
import { CATEGORIES, config } from '../config.js';
import { asyncRoute, auth, admin, fail } from '../middleware.js';
import { availableForPractice } from '../proctored.js';

export const questionRoutes = Router();
export const publicQuestion = q => {
  const { correctIndex, explanation, ...safe } = q;
  return safe;
};
const text = z.string().trim().min(1).max(5000);
export const questionSchema = z.object({
  category: z.enum(CATEGORIES), topicId: text, text,
  option1: text, option2: text, option3: text, option4: text,
  correctIndex: z.number().int().min(0).max(3), explanation: text,
  difficulty: z.enum(['Easy', 'Medium', 'Hard']), companyTag: z.string().trim().max(60).default(''),
}).strict();
const filters = z.object({
  category: z.enum(CATEGORIES).optional(), difficulty: z.enum(['Easy', 'Medium', 'Hard']).optional(),
  company: z.string().max(60).optional(), limit: z.coerce.number().int().min(1).max(20).default(10),
  topicId: z.string().optional(), ids: z.string().max(2000).optional(), admin: z.enum(['true']).optional(),
}).strict();
questionRoutes.use(auth);
questionRoutes.get('/', asyncRoute(async (req, res) => {
  const query = filters.parse(req.query);
  const where = {};
  for (const field of ['category', 'difficulty', 'topicId']) if (query[field]) where[field] = query[field];
  if (query.company) where.companyTag = query.company;
  if (query.ids) where.id = { in: query.ids.split(',').filter(Boolean).slice(0, 20) };
  if (query.admin) {
    if (req.user.role !== 'admin') fail(403, 'Admin access required.');
    return res.json({ questions: await db.question.findMany({ where, orderBy: { category: 'asc' } }) });
  }
  const pool = await db.question.findMany({ where: { ...where, ...availableForPractice() } });
  // Fisher–Yates avoids provider-specific random SQL, keeping PostgreSQL migration easy.
  for (let i = pool.length - 1; i > 0; i--) { const j = randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const questions = pool.slice(0, query.limit);
  if (!questions.length) fail(404, 'No questions match these filters. Try another combination.');
  const durationSec = questions.length * 90;
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = (now + durationSec) * 1000;
  const category = new Set(questions.map(q => q.category)).size === 1 ? questions[0].category : 'Mixed';
  const testToken = jwt.sign({ questionIds: questions.map(q => q.id), category, durationSec, deadline: now + durationSec }, config.secret,
    { subject: req.user.id, jwtid: randomUUID(), audience: 'aptiprep-test', algorithm: 'HS256', expiresIn: '7d' });
  res.json({ questions: questions.map(publicQuestion), testToken, expiresAt, durationSec, available: pool.length, category });
}));
async function verifyTopic(data) {
  const topic = await db.topic.findUnique({ where: { id: data.topicId } });
  if (!topic || topic.category !== data.category) fail(400, 'Choose a topic in the question’s category.');
}
questionRoutes.post('/', admin, asyncRoute(async (req, res) => {
  const data = questionSchema.parse(req.body); await verifyTopic(data);
  res.status(201).json(await db.question.create({ data }));
}));
questionRoutes.put('/:id', admin, asyncRoute(async (req, res) => {
  const data = questionSchema.parse(req.body); await verifyTopic(data);
  res.json(await db.question.update({ where: { id: req.params.id }, data }));
}));
questionRoutes.delete('/:id', admin, asyncRoute(async (req, res) => {
  await db.question.delete({ where: { id: req.params.id } }); res.status(204).end();
}));
