import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { db } from '../db.js';
import { CATEGORIES } from '../config.js';
import { asyncRoute, auth, admin, fail } from '../middleware.js';
import { countBalancedQuestionSets, DIFFICULTIES, validateQuestionPool } from '../questionSelection.js';
import {
  SHOW_RESULTS_MODES,
  checkTestWindow,
  shuffleArray,
  sweepExpiredAttempts,
  expireInTransaction,
  testTransaction,
} from '../proctored.js';

export const adminTestRoutes = Router();
const documentQuestionCount = 25;
const assignableStudent = { role: 'student', student: { is: { disabledAt: null } } };

function defaultDocumentCount(questions, count) {
  if (count != null) return count;
  const isLargeDocumentPool = questions?.length >= documentQuestionCount && questions.every(q => q.questionId.startsWith('import-'));
  return isLargeDocumentPool ? documentQuestionCount : null;
}

async function checkPool(client, questions, count, assignedCount = 0) {
  if (!count) return;
  const records = await client.question.findMany({ where: { id: { in: questions.map(q => q.questionId) } } });
  const pool = questions.map(item => ({ ...item, question: records.find(q => q.id === item.questionId) }));
  if (pool.some(item => !item.question)) fail(400, 'A selected pool question no longer exists.');
  try { validateQuestionPool(pool, count); } catch (error) { fail(400, error.message); }
  const variants = count % DIFFICULTIES.length === 0 ? 1 : DIFFICULTIES.length;
  const insufficient = assignedCount && Array.from({ length: variants }, (_, offset) => offset).some(offset =>
    countBalancedQuestionSets(pool, count, offset) < BigInt(Math.ceil((assignedCount - offset) / variants)));
  if (insufficient) {
    fail(400, `The pool cannot give ${assignedCount} students different question sets. Add more pool questions or reduce questions per attendee.`);
  }
}

function requireBalancedCount(count) {
  if (count != null && count !== documentQuestionCount && count % DIFFICULTIES.length !== 0) {
    fail(400, 'Choose 25 for a rotating 9/8/8 split, or a multiple of 3 for equal counts across difficulties.');
  }
}
adminTestRoutes.use(auth, admin);
const manualQuestion = z.object({
  questionId: z.string().min(1).max(100),
  marks: z.coerce.number().min(0.25).max(100).default(1),
  order: z.coerce.number().int().min(0).optional(),
}).strict();
const manualQuestions = z.array(manualQuestion).max(100).refine(
  items => new Set(items.map(q => q.questionId)).size === items.length,
  'Select each question only once.'
);
const orderedQuestions = items => items.map((q, i) => ({ ...q, order: q.order ?? i + 1 }));

const testSchema = z.object({
  title: z.string().trim().min(2).max(200),
  instructions: z.string().trim().max(10000).default(''),
  durationMin: z.coerce.number().int().min(1).max(360),
  questionsPerStudent: z.number().int().min(3).max(100).nullable().optional(),
  negativeMarking: z.coerce.number().min(0).max(10).default(0.25),
  passingMarks: z.coerce.number().min(0).max(1000).default(0),
  opensAt: z.coerce.date(),
  closesAt: z.coerce.date(),
  attemptLimit: z.coerce.number().int().min(1).max(20).default(1),
  accessCode: z.string().trim().max(60).refine(code => Buffer.byteLength(code, 'utf8') <= 72).nullable().optional(),
  maxViolations: z.coerce.number().int().min(1).max(100).default(3),
  showResults: z.enum(SHOW_RESULTS_MODES).default('IMMEDIATE'),
  resultsReleased: z.boolean().optional(),
  questions: manualQuestions.optional(),
}).strict();

const updateTestSchema = testSchema.partial().extend({
  clearAccessCode: z.boolean().optional(),
}).strict();

function serializeTest(t) {
  const { accessCode, ...rest } = t;
  const windowInfo = checkTestWindow(t);
  return {
    ...rest,
    hasAccessCode: Boolean(accessCode),
    windowStatus: windowInfo.status,
  };
}

// GET /api/admin/users - helper for Assign screen (students, batches, colleges)
adminTestRoutes.get('/users', asyncRoute(async (req, res) => {
  const [students, batches] = await Promise.all([
    db.user.findMany({
      where: assignableStudent,
      select: { id: true, name: true, college: true, batchId: true, batch: true,
        student: { select: { admissionNo: true, email: true, className: true } } },
      orderBy: { name: 'asc' },
    }),
    db.batch.findMany({ include: { _count: { select: { users: true } } }, orderBy: { name: 'asc' } }),
  ]);
  const colleges = [...new Set(students.map(s => s.college).filter(Boolean))].sort();
  res.json({ students: students.map(({ student, ...account }) => ({ ...account, ...student })), batches, colleges });
}));

// POST /api/admin/batches - create a batch and optionally assign students to it
adminTestRoutes.post('/batches', asyncRoute(async (req, res) => {
  const { name, userIds } = z.object({
    name: z.string().trim().min(2).max(100),
    userIds: z.array(z.string()).optional(),
  }).strict().parse(req.body);
  const batch = await db.batch.upsert({
    where: { name },
    update: {},
    create: { name },
  });
  if (userIds?.length) {
    await db.user.updateMany({ where: { id: { in: userIds }, ...assignableStudent }, data: { batchId: batch.id } });
  }
  res.status(201).json(batch);
}));

// GET /api/admin/tests
adminTestRoutes.get('/tests', asyncRoute(async (req, res) => {
  await sweepExpiredAttempts();
  const tests = await db.test.findMany({
    include: {
      _count: { select: { questions: true, assignments: true, attempts: true } },
      questions: { select: { marks: true } },
    },
    orderBy: { createdAt: 'desc' },
  });
  res.json(tests.map(t => ({
    ...serializeTest(t),
    questionCount: t._count.questions,
    assignedCount: t._count.assignments,
    attemptCount: t._count.attempts,
    totalMarks: t.questionsPerStudent ? t.questionsPerStudent * (t.questions[0]?.marks || 0) : t.questions.reduce((sum, q) => sum + q.marks, 0),
  })));
}));

// POST /api/admin/tests
adminTestRoutes.post('/tests', asyncRoute(async (req, res) => {
  const data = testSchema.parse(req.body);
  const count = defaultDocumentCount(data.questions, data.questionsPerStudent);
  requireBalancedCount(count);
  await checkPool(db, data.questions || [], count);
  if (data.closesAt <= data.opensAt) fail(400, 'closesAt must be after opensAt.');
  const hashedCode = data.accessCode ? await bcrypt.hash(data.accessCode, 10) : null;
  const created = await db.test.create({
    data: {
      title: data.title,
      instructions: data.instructions,
      durationMin: data.durationMin,
      questionsPerStudent: count,
      negativeMarking: data.negativeMarking,
      passingMarks: data.passingMarks,
      opensAt: data.opensAt,
      closesAt: data.closesAt,
      attemptLimit: data.attemptLimit,
      accessCode: hashedCode,
      maxViolations: data.maxViolations,
      showResults: data.showResults,
      resultsReleased: data.showResults === 'MANUAL' && (data.resultsReleased ?? false),
      createdBy: req.user.id,
      ...(data.questions && { questions: { create: orderedQuestions(data.questions) } }),
    },
  });
  res.status(201).json(serializeTest(created));
}));

// GET /api/admin/tests/:id
adminTestRoutes.get('/tests/:id', asyncRoute(async (req, res) => {
  await sweepExpiredAttempts();
  const test = await db.test.findUnique({
    where: { id: req.params.id },
    include: {
      questions: { include: { question: true }, orderBy: { order: 'asc' } },
      assignments: {
        include: { user: { select: { id: true, name: true, email: true, college: true, batchId: true, batch: true } } },
        orderBy: { assignedAt: 'desc' },
      },
      _count: { select: { questions: true, assignments: true, attempts: true } },
    },
  });
  if (!test) fail(404, 'Test not found.');
  res.json({
    ...serializeTest(test),
    totalMarks: test.questionsPerStudent ? test.questionsPerStudent * (test.questions[0]?.marks || 0) : test.questions.reduce((sum, q) => sum + q.marks, 0),
  });
}));

// PUT /api/admin/tests/:id
adminTestRoutes.put('/tests/:id', asyncRoute(async (req, res) => {
  const existing = await db.test.findUnique({ where: { id: req.params.id } });
  if (!existing) fail(404, 'Test not found.');
  const data = updateTestSchema.parse(req.body);
  const opensAt = data.opensAt ?? existing.opensAt;
  const closesAt = data.closesAt ?? existing.closesAt;
  if (closesAt <= opensAt) fail(400, 'closesAt must be after opensAt.');

  const updateData = {};
  for (const key of ['title', 'instructions', 'durationMin', 'negativeMarking', 'passingMarks', 'opensAt', 'closesAt', 'attemptLimit', 'maxViolations', 'showResults', 'resultsReleased']) {
    if (data[key] !== undefined) updateData[key] = data[key];
  }
  if (data.showResults === 'MANUAL' && existing.showResults !== 'MANUAL' && data.resultsReleased === undefined) {
    updateData.resultsReleased = false;
  }
  if (data.clearAccessCode || data.accessCode === '' || data.accessCode === null) {
    updateData.accessCode = null;
  } else if (data.accessCode) {
    updateData.accessCode = await bcrypt.hash(data.accessCode, 10);
  }

  if (data.questions) updateData.questions = { deleteMany: {}, create: orderedQuestions(data.questions) };
  const updated = await testTransaction(async tx => {
    const test = await tx.test.findUnique({ where: { id: existing.id }, include: { _count: { select: { attempts: true, assignments: true } } } });
    if (!test) fail(404, 'Test not found.');
    const close = data.closesAt ?? test.closesAt;
    if (close <= (data.opensAt ?? test.opensAt)) fail(400, 'closesAt must be after opensAt.');
    const gradingChanged = ['negativeMarking', 'passingMarks'].some(key => data[key] !== undefined && data[key] !== test[key]);
    if (test._count.attempts && data.questionsPerStudent !== undefined && data.questionsPerStudent !== test.questionsPerStudent) {
      fail(409, 'Questions per attendee is fixed after the first attempt starts.');
    }
    if (data.questions || data.questionsPerStudent !== undefined) {
      const pool = data.questions || await tx.testQuestion.findMany({ where: { testId: test.id } });
      const requested = data.questionsPerStudent === undefined ? test.questionsPerStudent : data.questionsPerStudent;
      const count = test._count.attempts ? requested : defaultDocumentCount(pool, requested);
      if (count !== test.questionsPerStudent) {
        requireBalancedCount(count);
        updateData.questionsPerStudent = count;
      }
      await checkPool(tx, pool, count, test._count.assignments);
    }
    if (test._count.attempts && gradingChanged) fail(409, 'Scoring settings are fixed after the first attempt starts.');
    if (data.closesAt) await tx.attempt.updateMany({
      where: { testId: test.id, status: 'IN_PROGRESS', endsAt: { gt: close } },
      data: { endsAt: close },
    });
    return tx.test.update({ where: { id: test.id }, data: updateData });
  });
  res.json(serializeTest(updated));
}));

// DELETE /api/admin/tests/:id
adminTestRoutes.delete('/tests/:id', asyncRoute(async (req, res) => {
  await testTransaction(async tx => {
    if (await tx.attempt.count({ where: { testId: req.params.id } })) {
      fail(409, 'Tests with attempts cannot be deleted. Close the test window instead.');
    }
    await tx.test.delete({ where: { id: req.params.id } });
  });
  res.status(204).end();
}));

// POST /api/admin/tests/:id/questions (manual pick or auto-pick by category, difficulty and count)
const testQuestionsInput = z.object({
  mode: z.enum(['manual', 'auto']).optional(),
  replace: z.boolean().optional(),
  questions: manualQuestions.optional(),
  questionIds: z.array(z.string().min(1)).max(100).optional(),
  marks: z.coerce.number().min(0.25).max(100).default(1),
  autoPick: z.object({
    category: z.enum(CATEGORIES).optional(),
    difficulty: z.enum(['Easy', 'Medium', 'Hard']).optional(),
    count: z.coerce.number().int().min(1).max(50),
    marks: z.coerce.number().min(0.25).max(100).default(1),
  }).strict().optional(),
  category: z.enum(CATEGORIES).optional(),
  difficulty: z.enum(['Easy', 'Medium', 'Hard']).optional(),
  count: z.coerce.number().int().min(1).max(50).optional(),
}).strict();

adminTestRoutes.post('/tests/:id/questions', asyncRoute(async (req, res) => {
  const test = await db.test.findUnique({ where: { id: req.params.id }, include: { questions: true } });
  if (!test) fail(404, 'Test not found.');
  const input = testQuestionsInput.parse(req.body);

  let toAssign = [];
  const autoSpec = input.autoPick || (input.mode === 'auto' || input.count ? {
    category: input.category,
    difficulty: input.difficulty,
    count: input.count || 5,
    marks: input.marks,
  } : null);

  if (autoSpec) {
    const where = {};
    if (autoSpec.category) where.category = autoSpec.category;
    if (autoSpec.difficulty) where.difficulty = autoSpec.difficulty;
    if (!input.replace && test.questions.length) {
      where.id = { notIn: test.questions.map(q => q.questionId) };
    }
    const pool = await db.question.findMany({ where });
    if (!pool.length) fail(404, 'No matching questions available in the bank for auto-pick.');
    const picked = shuffleArray(pool).slice(0, autoSpec.count);
    toAssign = picked.map((q, idx) => ({
      questionId: q.id,
      marks: autoSpec.marks ?? 1,
      order: test.questions.length + idx + 1,
    }));
  } else if (input.questions) {
    toAssign = input.questions.map((q, idx) => ({
      questionId: q.questionId,
      marks: q.marks ?? 1,
      order: q.order ?? idx + 1,
    }));
  } else if (input.questionIds) {
    toAssign = input.questionIds.map((qId, idx) => ({
      questionId: qId,
      marks: input.marks ?? 1,
      order: idx + 1,
    }));
  } else {
    fail(400, 'Provide questions, questionIds, or autoPick parameters.');
  }

  // Verify question IDs exist
  const uniqueIds = [...new Set(toAssign.map(q => q.questionId))];
  const existingQuestions = await db.question.findMany({ where: { id: { in: uniqueIds } }, select: { id: true } });
  if (existingQuestions.length !== uniqueIds.length) fail(400, 'One or more question IDs do not exist.');

  const replace = input.replace || (!autoSpec && input.replace !== false && input.questions);
  if (uniqueIds.length !== toAssign.length) fail(400, 'Select each question only once.');
  const updated = await testTransaction(async tx => {
    const current = await tx.test.findUnique({ where: { id: test.id }, include: { _count: { select: { attempts: true, assignments: true } } } });
    if (!current) fail(404, 'Test not found.');
    if (!replace) {
      const combined = new Set((await tx.testQuestion.findMany({ where: { testId: test.id }, select: { questionId: true } })).map(q => q.questionId));
      for (const id of uniqueIds) combined.add(id);
      if (combined.size > 100) fail(400, 'A test can have up to 100 questions.');
    }
    if (replace) await tx.testQuestion.deleteMany({ where: { testId: test.id } });
    for (const item of toAssign) await tx.testQuestion.upsert({
      where: { testId_questionId: { testId: test.id, questionId: item.questionId } },
      update: { marks: item.marks, order: item.order },
      create: { testId: test.id, questionId: item.questionId, marks: item.marks, order: item.order },
    });
    const questions = await tx.testQuestion.findMany({
      where: { testId: test.id }, include: { question: true }, orderBy: { order: 'asc' },
    });
    const count = current._count.attempts ? current.questionsPerStudent : defaultDocumentCount(questions, current.questionsPerStudent);
    await checkPool(tx, questions, count, current._count.assignments);
    if (count !== current.questionsPerStudent) await tx.test.update({ where: { id: current.id }, data: { questionsPerStudent: count } });
    return { questions, totalMarks: count ? count * questions[0].marks : questions.reduce((sum, q) => sum + q.marks, 0) };
  });
  res.json(updated);
}));

// POST /api/admin/tests/:id/assign (body: userIds[], batchId, college, or allStudents)
const assignSchema = z.object({
  userIds: z.array(z.string().min(1)).optional(),
  batchId: z.string().min(1).optional(),
  college: z.string().trim().min(1).optional(),
  allStudents: z.literal(true).optional(),
}).strict().refine(input => !input.allStudents || (!input.userIds && !input.batchId && !input.college), {
  message: 'Assign all students without additional filters.',
});

adminTestRoutes.post('/tests/:id/assign', asyncRoute(async (req, res) => {
  const testId = req.params.id;
  const { userIds, batchId, college, allStudents } = assignSchema.parse(req.body);
  if (!allStudents && !userIds?.length && !batchId && !college) {
    fail(400, 'Specify allStudents, userIds, batchId, or college to assign the test.');
  }

  const orConditions = [];
  if (userIds?.length) orConditions.push({ id: { in: userIds } });
  if (batchId) orConditions.push({ batchId });
  if (college) orConditions.push({ college });

  await testTransaction(async tx => {
    const test = await tx.test.findUnique({ where: { id: testId } });
    if (!test) fail(404, 'Test not found.');
    const students = await tx.user.findMany({
      where: { ...assignableStudent, ...(allStudents ? {} : { OR: orConditions }) },
      select: { id: true },
    });
    if (!students.length) fail(404, 'No matching students found for this assignment.');
    if (test.questionsPerStudent) {
      const assigned = await tx.testAssignment.findMany({ where: { testId }, select: { userId: true } });
      const studentCount = new Set([...assigned.map(row => row.userId), ...students.map(student => student.id)]).size;
      const pool = await tx.testQuestion.findMany({ where: { testId } });
      await checkPool(tx, pool, test.questionsPerStudent, studentCount);
    }
    for (const student of students) {
      await tx.testAssignment.upsert({
        where: { testId_userId: { testId: test.id, userId: student.id } },
        update: {},
        create: { testId: test.id, userId: student.id },
      });
    }
  });

  const assignments = await db.testAssignment.findMany({
    where: { testId },
    include: { user: { select: { id: true, name: true, email: true, college: true, batchId: true, batch: true } } },
    orderBy: { assignedAt: 'desc' },
  });
  res.json({ assignedCount: assignments.length, assignments });
}));

// GET /api/admin/tests/:id/status (per student: not started / in progress / submitted, score, violation count)
adminTestRoutes.get('/tests/:id/status', asyncRoute(async (req, res) => {
  await sweepExpiredAttempts();
  const test = await db.test.findUnique({
    where: { id: req.params.id },
    include: {
      assignments: {
        include: { user: { select: { id: true, name: true, email: true, college: true, batchId: true, batch: true } } },
        orderBy: { assignedAt: 'asc' },
      },
      attempts: {
        orderBy: { startedAt: 'desc' },
      },
    },
  });
  if (!test) fail(404, 'Test not found.');

  const rows = test.assignments.map(a => {
    const userAttempts = test.attempts.filter(att => att.userId === a.userId);
    const inProgress = userAttempts.find(att => att.status === 'IN_PROGRESS');
    const latest = inProgress || userAttempts[0] || null;
    const completedCount = userAttempts.filter(att => att.status !== 'IN_PROGRESS').length;
    return {
      assignmentId: a.id,
      userId: a.userId,
      user: a.user,
      extraTimeMin: a.extraTimeMin,
      extraAttempts: a.extraAttempts,
      attemptsUsed: completedCount,
      attemptsAllowed: test.attemptLimit + a.extraAttempts,
      status: latest ? latest.status : 'NOT_STARTED',
      attemptId: latest?.id ?? null,
      score: latest && latest.status !== 'IN_PROGRESS' ? latest.score : null,
      total: latest?.total ?? null,
      violationCount: latest?.violationCount ?? 0,
      startedAt: latest?.startedAt ?? null,
      endsAt: latest?.endsAt ?? null,
      submittedAt: latest?.submittedAt ?? null,
    };
  });

  const { assignments, attempts, ...summary } = test;
  res.json({ test: serializeTest(summary), students: rows });
}));

// POST /api/admin/assignments/:id/extend-time
adminTestRoutes.post('/assignments/:id/extend-time', asyncRoute(async (req, res) => {
  const { extraTimeMin } = z.object({
    extraTimeMin: z.coerce.number().int().min(1).max(180).default(10),
  }).strict().parse(req.body);

  const updated = await testTransaction(async tx => {
    const assignment = await tx.testAssignment.update({
      where: { id: req.params.id }, data: { extraTimeMin: { increment: extraTimeMin } }, include: { test: true },
    });
    const candidate = await tx.attempt.findFirst({
      where: { testId: assignment.testId, userId: assignment.userId, status: 'IN_PROGRESS' },
    });
    const active = await expireInTransaction(tx, candidate, new Date());
    let endsAt = null;
    if (active?.status === 'IN_PROGRESS') {
      endsAt = new Date(Math.min(active.endsAt.getTime() + extraTimeMin * 60_000, assignment.test.closesAt.getTime()));
      await tx.attempt.update({ where: { id: active.id }, data: { endsAt } });
    }
    const { test, ...safe } = assignment;
    return { ...safe, endsAt, closesAt: test.closesAt };
  });
  res.json(updated);
}));

// POST /api/admin/assignments/:id/grant-reattempt
adminTestRoutes.post('/assignments/:id/grant-reattempt', asyncRoute(async (req, res) => {
  const { extraAttempts } = z.object({
    extraAttempts: z.coerce.number().int().min(1).max(10).default(1),
  }).strict().parse(req.body || {});

  const assignment = await db.testAssignment.findUnique({ where: { id: req.params.id } });
  if (!assignment) fail(404, 'Assignment not found.');

  const updated = await db.testAssignment.update({
    where: { id: assignment.id },
    data: { extraAttempts: { increment: extraAttempts } },
  });
  res.json(updated);
}));

// GET /api/admin/tests/:id/results (paginated)
adminTestRoutes.get('/tests/:id/results', asyncRoute(async (req, res) => {
  await sweepExpiredAttempts();
  const { page, limit } = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }).parse(req.query);

  const test = await db.test.findUnique({ where: { id: req.params.id } });
  if (!test) fail(404, 'Test not found.');

  const where = { testId: test.id, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } };
  const [totalCount, attempts] = await Promise.all([
    db.attempt.count({ where }),
    db.attempt.findMany({
      where,
      include: { user: { select: { id: true, name: true, email: true, college: true, batch: true } } },
      orderBy: [{ score: 'desc' }, { timeTakenSec: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * limit,
      take: limit,
    }),
  ]);

  const items = attempts.map(a => ({
    id: a.id,
    user: a.user,
    status: a.status,
    score: a.score,
    total: a.total,
    correct: a.correct,
    wrong: a.wrong,
    skipped: a.skipped,
    accuracy: a.correct + a.wrong ? Math.round((a.correct / (a.correct + a.wrong)) * 100) : 0,
    passed: a.score >= test.passingMarks,
    timeTakenSec: a.timeTakenSec,
    violationCount: a.violationCount,
    startedAt: a.startedAt,
    submittedAt: a.submittedAt,
  }));

  res.json({
    page,
    limit,
    totalCount,
    totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    results: items,
  });
}));

// GET /api/admin/tests/:id/results.csv
adminTestRoutes.get('/tests/:id/results.csv', asyncRoute(async (req, res) => {
  await sweepExpiredAttempts();
  const test = await db.test.findUnique({ where: { id: req.params.id } });
  if (!test) fail(404, 'Test not found.');

  const attempts = await db.attempt.findMany({
    where: { testId: test.id, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } },
    include: { user: { select: { name: true, email: true, college: true, batch: true } } },
    orderBy: [{ score: 'desc' }, { timeTakenSec: 'asc' }],
  });

  function csvCell(value) {
    const cell = String(value ?? '');
    const safe = /^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(cell) ? `'${cell}` : cell;
    return `"${safe.replaceAll('"', '""')}"`;
  }
  const headers = ['Student Name', 'Email', 'College', 'Batch', 'Status', 'Score', 'Total', 'Accuracy (%)', 'Passed', 'Time Taken (s)', 'Violations', 'Submitted At'];
  const lines = [headers.join(',')];

  for (const a of attempts) {
    const accuracy = a.correct + a.wrong ? Math.round((a.correct / (a.correct + a.wrong)) * 100) : 0;
    const passed = a.score >= test.passingMarks ? 'PASS' : 'FAIL';
    lines.push([
      csvCell(a.user?.name),
      csvCell(a.user?.email),
      csvCell(a.user?.college),
      csvCell(a.user?.batch?.name || ''),
      csvCell(a.status),
      a.score,
      a.total,
      accuracy,
      csvCell(passed),
      a.timeTakenSec,
      a.violationCount,
      csvCell(a.submittedAt ? new Date(a.submittedAt).toISOString() : ''),
    ].join(','));
  }

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="test-${test.id}-results.csv"`);
  res.send(lines.join('\n'));
}));

// GET /api/admin/attempts/:id/events (proctoring log)
adminTestRoutes.get('/attempts/:id/events', asyncRoute(async (req, res) => {
  await sweepExpiredAttempts(new Date(), { id: req.params.id });
  const attempt = await db.attempt.findUnique({
    where: { id: req.params.id },
    include: {
      user: { select: { id: true, name: true, email: true, college: true } },
      test: { select: { id: true, title: true, maxViolations: true } },
      proctorEvents: { orderBy: { createdAt: 'asc' } },
    },
  });
  if (!attempt) fail(404, 'Attempt not found.');
  res.json({
    attemptId: attempt.id,
    user: attempt.user,
    test: attempt.test,
    status: attempt.status,
    violationCount: attempt.violationCount,
    startedAt: attempt.startedAt,
    submittedAt: attempt.submittedAt,
    events: attempt.proctorEvents,
  });
}));
