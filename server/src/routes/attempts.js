import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db.js';
import { config } from '../config.js';
import { asyncRoute, auth, fail } from '../middleware.js';
import {
  PROCTOR_EVENT_TYPES,
  availableForPractice,
  canReleaseResult,
  expireInTransaction,
  finalizeAttempt,
  formatAssignedQuestionForStudent,
  isAttemptExpired,
  lazyExpireAttempt,
  mapIndexToOptionId,
  mapOptionIdToIndex,
  parseQuestionOrder,
  sweepExpiredAttempts,
  testTransaction,
} from '../proctored.js';

export const attemptRoutes = Router();
attemptRoutes.use(auth);

const saveLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 240,
  keyGenerator: req => req.user.id,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many save requests. Slow down.' },
});

const eventLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 180,
  keyGenerator: req => req.user.id,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many proctoring events.' },
});

const submission = z.object({
  testToken: z.string().max(15000),
  answers: z.array(z.object({ questionId: z.string(), selectedIndex: z.number().int().min(0).max(3).nullable() }).strict()).max(20),
  tabSwitches: z.number().int().min(0).max(10000).default(0),
}).strict();

export function result(attempt) {
  return {
    ...attempt,
    accuracy: attempt.correct + attempt.wrong ? Math.round((100 * attempt.correct) / (attempt.correct + attempt.wrong)) : 0,
    answers: attempt.answers?.map(a => ({
      id: a.id,
      questionId: a.questionId,
      selectedIndex: a.selectedIndex,
      markedForReview: a.markedForReview,
      timeSpentSec: a.timeSpentSec,
      question: JSON.parse(a.questionSnapshot),
    })),
  };
}

// Practice attempt submission (existing feature)
attemptRoutes.post('/', asyncRoute(async (req, res) => {
  const input = submission.parse(req.body);
  let ticket;
  try { ticket = jwt.verify(input.testToken, config.secret, { algorithms: ['HS256'], audience: 'aptiprep-test' }); }
  catch { fail(400, 'This test session is invalid or expired. Start a new practice session.'); }
  if (ticket.sub !== req.user.id) fail(403, 'This test belongs to another account.');
  const existing = await db.attempt.findUnique({ where: { submissionKey: ticket.jti, userId: req.user.id, testId: null }, include: { answers: true } });
  if (existing) return res.json(result(existing));
  const ids = ticket.questionIds;
  const selections = new Map(input.answers.map(a => [a.questionId, a.selectedIndex]));
  if (selections.size !== input.answers.length || input.answers.some(a => !ids.includes(a.questionId))) fail(400, 'Answers must have unique question IDs from this session.');
  const rows = await db.question.findMany({ where: { id: { in: ids }, ...availableForPractice() } });
  if (rows.length !== ids.length) fail(409, 'A question is no longer available for practice. Please start a new session.');
  const questions = ids.map(id => rows.find(q => q.id === id));
  let correct = 0, wrong = 0, skipped = 0;
  const late = Math.floor(Date.now() / 1000) > ticket.deadline + 15;
  // Late/offline submissions are still recorded, but cannot earn credit after the deadline.
  const answers = questions.map(question => {
    const selectedIndex = late ? null : selections.get(question.id) ?? null;
    if (selectedIndex === null) skipped++; else if (selectedIndex === question.correctIndex) correct++; else wrong++;
    return { questionId: question.id, selectedIndex, questionSnapshot: JSON.stringify(question) };
  });
  const data = {
    userId: req.user.id,
    category: ticket.category,
    score: correct - wrong * 0.25,
    total: questions.length,
    correct,
    wrong,
    skipped,
    timeTakenSec: Math.max(0, Math.min(ticket.durationSec, Math.floor(Date.now() / 1000) - ticket.iat)),
    tabSwitches: input.tabSwitches,
    submissionKey: ticket.jti,
    status: 'SUBMITTED',
    submittedAt: new Date(),
    answers: { create: answers },
  };
  let attempt;
  try { attempt = await db.attempt.create({ data, include: { answers: true } }); }
  catch (error) {
    if (error.code !== 'P2002') throw error;
    attempt = await db.attempt.findUniqueOrThrow({ where: { submissionKey: ticket.jti, userId: req.user.id, testId: null }, include: { answers: true } });
  }
  res.status(201).json({ ...result(attempt), late });
}));

attemptRoutes.get('/me', asyncRoute(async (req, res) => {
  res.json(await db.attempt.findMany({
    where: { userId: req.user.id, testId: null, questionOrder: null, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } },
    orderBy: { createdAt: 'desc' },
    take: 100,
  }));
}));

// The dashboard only needs attempt metadata. Solutions stay behind the result endpoint.
attemptRoutes.get('/reports', asyncRoute(async (req, res) => {
  const { page } = z.object({ page: z.coerce.number().int().min(1).max(100000).default(1) }).strict().parse(req.query);
  await sweepExpiredAttempts(new Date(), { userId: req.user.id });
  const pageSize = 8;
  const where = { userId: req.user.id, testId: { not: null }, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } };
  const [attempts, count] = await db.$transaction([
    db.attempt.findMany({
      where,
      orderBy: [{ submittedAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, score: true, total: true, submittedAt: true,
        test: { select: { title: true, showResults: true, resultsReleased: true, closesAt: true } },
        reportDelivery: { select: { sentAt: true } },
      },
    }),
    db.attempt.count({ where }),
  ]);
  const now = new Date();
  const reports = attempts.map(attempt => {
    const released = canReleaseResult(attempt.test, now);
    return {
      id: attempt.id, title: attempt.test.title, submittedAt: attempt.submittedAt, released,
      ...(released && { score: attempt.score, total: attempt.total, sentAt: attempt.reportDelivery?.sentAt ?? null }),
    };
  });
  res.json({ reports, totalPages: Math.max(1, Math.ceil(count / pageSize)) });
}));

const answerSchema = z.object({
  questionId: z.string().min(1).max(100),
  optionId: z.string().min(1).max(100).nullable().optional(),
  selectedOptionId: z.string().min(1).max(100).nullable().optional(),
  markedForReview: z.boolean().optional(),
  timeSpentSec: z.number().int().min(0).max(86400).optional(),
}).strict();
const answerBatch = z.array(answerSchema).max(100);
const patchSchema = z.union([answerSchema, z.object({ answers: answerBatch.min(1) }).strict()]);
const submitSchema = z.object({ answers: answerBatch.optional(), timeout: z.boolean().optional() }).strict();
const eventSchema = z.object({
  type: z.enum(PROCTOR_EVENT_TYPES),
  requestId: z.string().uuid().optional(),
}).strict();

function attemptTiming(attempt, now = new Date()) {
  return {
    id: attempt.id,
    testId: attempt.testId,
    status: attempt.status,
    startedAt: attempt.startedAt,
    endsAt: attempt.endsAt,
    submittedAt: attempt.submittedAt,
    serverTime: now.toISOString(),
    violationCount: attempt.violationCount,
    maxViolations: attempt.test.maxViolations,
  };
}

function snapshots(attempt) {
  return new Map(attempt.answers.map(answer => {
    const question = JSON.parse(answer.questionSnapshot);
    return [question.id, { answer, question }];
  }));
}

attemptRoutes.get('/:id', asyncRoute(async (req, res) => {
  const { metadata } = z.object({ metadata: z.literal('true').optional() }).strict().parse(req.query);
  let attempt = await db.attempt.findFirst({
    where: { id: req.params.id, userId: req.user.id },
    include: { answers: !metadata, test: true },
  });
  if (!attempt) fail(404, 'Attempt not found.');
  if (!attempt.testId) {
    if (attempt.questionOrder) fail(404, 'The assigned test is no longer available.');
    return res.json(result(attempt));
  }

  attempt = await lazyExpireAttempt(attempt);
  const timing = attemptTiming(attempt);
  if (metadata || attempt.status !== 'IN_PROGRESS') return res.json(timing);

  const rows = snapshots(attempt);
  const questions = [], savedAnswers = {}, markedForReview = [], timeSpent = {};
  for (const item of parseQuestionOrder(attempt)) {
    const { answer, question } = rows.get(item.questionId);
    questions.push(formatAssignedQuestionForStudent(question, item));
    savedAnswers[item.questionId] = mapIndexToOptionId(item, answer.selectedIndex);
    if (answer.markedForReview) markedForReview.push(item.questionId);
    timeSpent[item.questionId] = answer.timeSpentSec;
  }
  const { id, title, instructions, durationMin, negativeMarking, passingMarks, maxViolations, showResults } = attempt.test;
  res.json({
    ...timing,
    test: { id, title, instructions, durationMin, negativeMarking, passingMarks, maxViolations, showResults },
    questions, savedAnswers, markedForReview, timeSpent,
  });
}));

function mutateAssignedAttempt(req, mutate) {
  return testTransaction(async tx => {
    const attempt = await tx.attempt.findFirst({
      where: { id: req.params.id, userId: req.user.id, testId: { not: null } },
      include: { test: true, answers: true },
    });
    if (!attempt) fail(404, 'Assigned test attempt not found.');
    const now = new Date();
    return mutate(tx, await expireInTransaction(tx, attempt, now), now);
  });
}

async function applyAnswerUpdates(tx, attempt, items) {
  const order = new Map(parseQuestionOrder(attempt).map(item => [item.questionId, item]));
  const rows = snapshots(attempt);
  const seen = new Set();
  for (const item of items) {
    const entry = order.get(item.questionId);
    if (!entry || seen.has(item.questionId)) fail(400, 'Use unique question IDs belonging to this attempt.');
    seen.add(item.questionId);
    const { answer } = rows.get(item.questionId);
    const option = item.optionId !== undefined ? item.optionId : item.selectedOptionId;
    const data = {};
    if (option !== undefined) {
      data.selectedIndex = mapOptionIdToIndex(entry, option);
      if (data.selectedIndex === undefined) fail(400, 'Invalid option ID for this question.');
    }
    if (item.markedForReview !== undefined) data.markedForReview = item.markedForReview;
    if (item.timeSpentSec !== undefined) data.timeSpentSec = Math.max(answer.timeSpentSec, item.timeSpentSec);
    if (Object.keys(data).length) await tx.attemptAnswer.update({ where: { id: answer.id }, data });
  }
}

attemptRoutes.patch('/:id/answers', saveLimiter, asyncRoute(async (req, res) => {
  const parsed = patchSchema.parse(req.body);
  const outcome = await mutateAssignedAttempt(req, async (tx, attempt, now) => {
    if (attempt.status !== 'IN_PROGRESS') return null;
    await applyAnswerUpdates(tx, attempt, parsed.answers ?? [parsed]);
    return { ...attemptTiming(attempt, now), saved: true };
  });
  if (!outcome) fail(400, 'This attempt has already been submitted.');
  res.json(outcome);
}));

attemptRoutes.post('/:id/events', eventLimiter, asyncRoute(async (req, res) => {
  const { type, requestId } = eventSchema.parse(req.body);
  const outcome = await mutateAssignedAttempt(req, async (tx, attempt, now) => {
    if (attempt.status !== 'IN_PROGRESS') return { attempt, now, recorded: false };
    if (requestId && await tx.proctorEvent.findUnique({ where: { attemptId_requestId: { attemptId: attempt.id, requestId } } })) {
      return { attempt, now, recorded: false };
    }
    await tx.proctorEvent.create({ data: { attemptId: attempt.id, type, requestId } });
    const updated = await tx.attempt.update({
      where: { id: attempt.id },
      data: {
        violationCount: { increment: 1 },
        ...(type === 'TAB_SWITCH' ? { tabSwitches: { increment: 1 } } : {}),
      },
      include: { test: true },
    });
    const final = updated.violationCount >= attempt.test.maxViolations
      ? await finalizeAttempt(tx, attempt.id, 'AUTO_SUBMITTED', now)
      : updated;
    return { attempt: final, now, recorded: true };
  });
  const { attempt, now, recorded } = outcome;
  const active = attempt.status === 'IN_PROGRESS';
  res.status(recorded && active ? 201 : 200).json({
    ...attemptTiming(attempt, now),
    remainingWarnings: active ? Math.max(0, attempt.test.maxViolations - attempt.violationCount) : 0,
    autoSubmitted: attempt.status === 'AUTO_SUBMITTED',
  });
}));

attemptRoutes.post('/:id/submit', asyncRoute(async (req, res) => {
  const { answers, timeout } = submitSchema.parse(req.body ?? {});
  const outcome = await mutateAssignedAttempt(req, async (tx, attempt, now) => {
    if (isAttemptExpired(attempt, now)) return null;
    if (attempt.status !== 'IN_PROGRESS') return attempt;
    if (timeout && now < attempt.endsAt) return { active: true, ...attemptTiming(attempt, now) };
    if (answers?.length) await applyAnswerUpdates(tx, attempt, answers);
    const status = now >= attempt.endsAt ? 'AUTO_SUBMITTED' : 'SUBMITTED';
    return finalizeAttempt(tx, attempt.id, status, now);
  });
  if (!outcome) fail(400, 'Submission rejected: test time has expired. Previously saved answers were auto-submitted.');
  if (outcome.active) return res.json(outcome);
  res.json({
    id: outcome.id,
    status: outcome.status,
    submittedAt: outcome.submittedAt,
    resultReleased: canReleaseResult(outcome.test),
  });
}));

// GET /api/attempts/:id/result (only when showResults allows it)
attemptRoutes.get('/:id/result', asyncRoute(async (req, res) => {
  let attempt = await db.attempt.findUnique({
    where: { id: req.params.id },
    include: { answers: true, test: true },
  });
  if (!attempt || (attempt.userId !== req.user.id && req.user.role !== 'admin')) {
    fail(404, 'Attempt not found.');
  }

  if (!attempt.testId) {
    if (attempt.questionOrder) fail(404, 'The assigned test is no longer available.');
    return res.json({ released: true, ...result(attempt) });
  }

  const now = new Date();
  attempt = await lazyExpireAttempt(attempt, now);

  if (attempt.status === 'IN_PROGRESS') {
    fail(400, 'This attempt is still in progress.');
  }

  const released = req.user.role === 'admin' || canReleaseResult(attempt.test, now);
  if (!released) {
    return res.json({
      released: false,
      id: attempt.id,
      testId: attempt.testId,
      status: attempt.status,
      submittedAt: attempt.submittedAt,
      violationCount: attempt.violationCount,
      showResults: attempt.test?.showResults ?? 'MANUAL',
      closesAt: attempt.test?.closesAt ?? null,
      test: attempt.test ? { id: attempt.test.id, title: attempt.test.title } : null,
    });
  }

  const graded = result(attempt);
  const student = await db.user.findUnique({ where: { id: attempt.userId }, select: { name: true } });
  const reviewed = new Map(graded.answers.map(answer => [answer.question.id, answer]));
  const answers = parseQuestionOrder(attempt).map(item => {
    const answer = reviewed.get(item.questionId);
    const original = answer.question;
    const optionTexts = [original.option1, original.option2, original.option3, original.option4];
    const indices = item.options.map(option => option.origIndex);
    const [option1, option2, option3, option4] = indices.map(index => optionTexts[index]);
    return {
      ...answer,
      selectedIndex: answer.selectedIndex === null ? null : indices.indexOf(answer.selectedIndex),
      question: { ...original, option1, option2, option3, option4, correctIndex: indices.indexOf(original.correctIndex) },
    };
  });
  res.json({
    released: true,
    ...graded,
    studentName: student?.name,
    answers,
    passed: attempt.score >= (attempt.test?.passingMarks ?? 0),
    test: attempt.test ? {
      id: attempt.test.id,
      title: attempt.test.title,
      passingMarks: attempt.test.passingMarks,
      negativeMarking: attempt.test.negativeMarking,
      showResults: attempt.test.showResults,
    } : null,
  });
}));
