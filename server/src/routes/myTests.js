import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db.js';
import { asyncRoute, auth, fail } from '../middleware.js';
import { selectQuestionSubset } from '../questionSelection.js';
import {
  buildShuffledOrder,
  canReleaseResult,
  checkAttemptLimit,
  checkTestWindow,
  computeEndsAt,
  expireInTransaction,
  sweepExpiredAttempts,
  testTransaction,
} from '../proctored.js';

export const myTestRoutes = Router();
myTestRoutes.use(auth);

const startLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 60,
  keyGenerator: req => req.user.id,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many start requests. Please wait a moment.' },
});

function summarizeStudentTest(assignment, now = new Date()) {
  const { test } = assignment;
  const attempts = test.attempts || [];
  const inProgress = attempts.find(a => a.status === 'IN_PROGRESS');
  const completed = attempts.filter(a => a.status !== 'IN_PROGRESS');
  const latestCompleted = completed[0] || null;
  const windowInfo = checkTestWindow(test, now);
  const limitInfo = checkAttemptLimit(test, assignment, completed.length);

  let status = 'UPCOMING';
  if (inProgress) {
    status = 'LIVE';
  } else if (windowInfo.status === 'LIVE' && limitInfo.allowed) {
    status = 'LIVE';
  } else if (completed.length > 0) {
    status = 'COMPLETED';
  } else if (windowInfo.status === 'UPCOMING') {
    status = 'UPCOMING';
  } else {
    status = 'EXPIRED';
  }

  const questionCount = test.questionsPerStudent ?? test.questions?.length ?? test._count?.questions ?? 0;
  const totalMarks = test.questionsPerStudent ? questionCount * (test.questions?.[0]?.marks || 0) : test.questions ? test.questions.reduce((s, q) => s + q.marks, 0) : 0;
  const released = canReleaseResult(test, now);

  return {
    id: test.id,
    assignmentId: assignment.id,
    title: test.title,
    instructions: test.instructions,
    durationMin: test.durationMin,
    extraTimeMin: assignment.extraTimeMin,
    negativeMarking: test.negativeMarking,
    passingMarks: test.passingMarks,
    opensAt: test.opensAt,
    closesAt: test.closesAt,
    attemptLimit: test.attemptLimit,
    extraAttempts: assignment.extraAttempts,
    attemptsUsed: completed.length,
    attemptsAllowed: limitInfo.limit,
    remainingAttempts: limitInfo.remaining,
    maxViolations: test.maxViolations,
    showResults: test.showResults,
    resultReleased: released,
    requiresAccessCode: Boolean(test.accessCode),
    questionCount,
    totalMarks,
    status,
    windowStatus: windowInfo.status,
    canStart: windowInfo.allowed && Boolean(inProgress || (limitInfo.allowed && questionCount)),
    inProgressAttemptId: inProgress?.id ?? null,
    latestAttemptId: (inProgress || latestCompleted)?.id ?? null,
    latestCompletedAttemptId: latestCompleted?.id ?? null,
    latestScore: released && latestCompleted ? latestCompleted.score : null,
    latestTotal: released && latestCompleted ? latestCompleted.total : totalMarks,
    serverTime: now.toISOString(),
  };
}

// GET /api/my-tests
myTestRoutes.get('/', asyncRoute(async (req, res) => {
  await sweepExpiredAttempts(new Date(), { userId: req.user.id });
  const now = new Date();
  const assignments = await db.testAssignment.findMany({
    where: { userId: req.user.id },
    include: {
      test: {
        include: {
          questions: { select: { id: true, marks: true } },
          attempts: {
            where: { userId: req.user.id },
            orderBy: { startedAt: 'desc' },
          },
        },
      },
    },
    orderBy: { assignedAt: 'desc' },
  });

  res.json(assignments.map(a => summarizeStudentTest(a, now)));
}));

// GET /api/my-tests/:id (instructions only, no questions)
myTestRoutes.get('/:id', asyncRoute(async (req, res) => {
  await sweepExpiredAttempts(new Date(), { testId: req.params.id, userId: req.user.id });
  const assignment = await db.testAssignment.findUnique({
    where: { testId_userId: { testId: req.params.id, userId: req.user.id } },
    include: {
      test: {
        include: {
          questions: { select: { id: true, marks: true } },
          attempts: {
            where: { userId: req.user.id },
            orderBy: { startedAt: 'desc' },
          },
        },
      },
    },
  });
  if (!assignment) fail(403, 'You are not assigned to this test.');

  res.json(summarizeStudentTest(assignment, new Date()));
}));

// POST /api/my-tests/:id/start
myTestRoutes.post('/:id/start', startLimiter, asyncRoute(async (req, res) => {
  const { accessCode } = z.object({
    accessCode: z.string().trim().refine(code => Buffer.byteLength(code, 'utf8') <= 72).optional(),
  }).strict().parse(req.body || {});

  const where = { testId_userId: { testId: req.params.id, userId: req.user.id } };
  const access = await db.testAssignment.findUnique({ where, select: { test: { select: { accessCode: true } } } });
  if (!access) fail(403, 'You are not assigned to this test.');
  const hash = access.test.accessCode;
  if (hash && (!accessCode || !await bcrypt.compare(accessCode, hash))) fail(403, 'Invalid or missing access code.');

  const outcome = await testTransaction(async tx => {
    const assignment = await tx.testAssignment.findUnique({
      where,
      include: {
        test: {
          include: {
            questions: { include: { question: true }, orderBy: { order: 'asc' } },
            attempts: { where: { userId: req.user.id }, orderBy: { startedAt: 'desc' } },
          },
        },
      },
    });
    if (!assignment) fail(403, 'You are not assigned to this test.');

    const { test } = assignment;
    const now = new Date();
    if (test.accessCode !== hash) fail(409, 'The access code changed. Please try again.');

    // Lazily expire any stale in-progress attempt first
    let activeAttempt = null;
    for (const att of test.attempts) {
      if (att.status === 'IN_PROGRESS') {
        const checked = await expireInTransaction(tx, att, now);
        if (checked.status === 'IN_PROGRESS') activeAttempt = checked;
      }
    }

    const windowInfo = checkTestWindow(test, now);
    if (!windowInfo.allowed) return { error: windowInfo.reason };

    // If an IN_PROGRESS attempt exists, resume it without creating a second one.
    if (activeAttempt) {
      return { attempt: activeAttempt, resumed: true, now };
    }

    // Verify attempt limit
    const completedCount = await tx.attempt.count({
      where: { testId: test.id, userId: req.user.id, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } },
    });
    const limitInfo = checkAttemptLimit(test, assignment, completedCount);
    if (!limitInfo.allowed) return { error: limitInfo.reason };

    if (!test.questions.length) return { error: 'This test has no questions configured.' };

    let selected;
    try {
      const prior = test.questionsPerStudent ? await tx.attempt.findMany({ where: { testId: test.id }, select: { questionOrder: true } }) : [];
      selected = selectQuestionSubset(test.questions, test.questionsPerStudent, prior.map(row => JSON.parse(row.questionOrder || '[]')));
    } catch (error) { return { error: error.message }; }
    const orderItems = buildShuffledOrder(selected);
    const endsAt = computeEndsAt(now, test.durationMin, assignment.extraTimeMin, test.closesAt);
    const totalMarks = selected.reduce((s, q) => s + q.marks, 0);
    const categories = new Set(selected.map(tq => tq.question.category));
    const category = categories.size === 1 ? [...categories][0] : 'Mixed';

    const questionsMap = new Map(test.questions.map(tq => [tq.questionId, { ...tq.question, marks: tq.marks }]));

    const created = await tx.attempt.create({
      data: {
        userId: req.user.id,
        testId: test.id,
        category,
        score: 0,
        total: totalMarks,
        correct: 0,
        wrong: 0,
        skipped: selected.length,
        timeTakenSec: 0,
        tabSwitches: 0,
        violationCount: 0,
        submissionKey: randomUUID(),
        startedAt: now,
        endsAt,
        status: 'IN_PROGRESS',
        questionOrder: JSON.stringify(orderItems),
        answers: {
          create: orderItems.map(item => ({
            questionId: item.questionId,
            selectedIndex: null,
            markedForReview: false,
            timeSpentSec: 0,
            questionSnapshot: JSON.stringify(questionsMap.get(item.questionId)),
          })),
        },
      },
    });

    return { attempt: created, resumed: false, now };
  });
  if (outcome.error) fail(400, outcome.error);
  const { attempt, resumed, now } = outcome;
  res.status(resumed ? 200 : 201).json({
    attemptId: attempt.id,
    resumed,
    startedAt: attempt.startedAt,
    endsAt: attempt.endsAt,
    serverTime: now.toISOString(),
  });
}));
