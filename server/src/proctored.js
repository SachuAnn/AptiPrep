import { randomInt, randomBytes } from 'node:crypto';
import { db } from './db.js';

export const GRACE_SECONDS = 5;
export const PROCTOR_EVENT_TYPES = ['TAB_SWITCH', 'WINDOW_BLUR', 'FULLSCREEN_EXIT', 'COPY', 'PASTE', 'RIGHT_CLICK'];
export const SHOW_RESULTS_MODES = ['IMMEDIATE', 'AFTER_CLOSE', 'MANUAL'];

export function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function checkTestWindow(test, now = new Date()) {
  const current = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const opens = new Date(test.opensAt).getTime();
  const closes = new Date(test.closesAt).getTime();
  if (current < opens) {
    return { status: 'UPCOMING', allowed: false, reason: 'This test has not opened yet.' };
  }
  if (current >= closes) {
    return { status: 'EXPIRED', allowed: false, reason: 'This test window has closed.' };
  }
  return { status: 'LIVE', allowed: true };
}

export function checkAttemptLimit(test, assignment, completedAttemptsCount) {
  const limit = Math.max(1, Number(test.attemptLimit || 1)) + Math.max(0, Number(assignment?.extraAttempts || 0));
  const used = Math.max(0, Number(completedAttemptsCount || 0));
  return {
    allowed: used < limit,
    limit,
    used,
    remaining: Math.max(0, limit - used),
    reason: used >= limit ? 'You have used all allowed attempts for this test.' : undefined,
  };
}

export function computeEndsAt(startedAt, durationMin, extraTimeMin = 0, closesAt) {
  const startMs = new Date(startedAt).getTime();
  const totalMin = Math.max(1, Number(durationMin || 0)) + Math.max(0, Number(extraTimeMin || 0));
  const byDuration = startMs + totalMin * 60 * 1000;
  const closeMs = closesAt ? new Date(closesAt).getTime() : byDuration;
  return new Date(Math.min(byDuration, closeMs));
}

export function isAttemptExpired(attempt, now = new Date(), graceSec = GRACE_SECONDS) {
  if (!attempt?.endsAt) return false;
  const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const endMs = new Date(attempt.endsAt).getTime();
  return nowMs > endMs + graceSec * 1000;
}

export function canReleaseResult(test, now = new Date()) {
  if (!test) return true;
  if (test.showResults === 'IMMEDIATE') return true;
  if (test.showResults === 'AFTER_CLOSE') {
    const nowMs = now instanceof Date ? now.getTime() : new Date(now).getTime();
    return nowMs >= new Date(test.closesAt).getTime();
  }
  if (test.showResults === 'MANUAL') {
    return Boolean(test.resultsReleased);
  }
  return false;
}

export function buildShuffledOrder(testQuestions) {
  const shuffledQuestions = shuffleArray(testQuestions);
  return shuffledQuestions.map(tq => {
    const indices = shuffleArray([0, 1, 2, 3]);
    const options = indices.map((origIndex, pos) => ({
      id: `opt_${pos + 1}_${randomBytes(3).toString('hex')}`,
      origIndex,
    }));
    return {
      questionId: tq.questionId,
      marks: Number(tq.marks ?? 1),
      options,
    };
  });
}

export function calculateTestScore(orderItems, answersByQuestionId, questionsById, negativeMarking = 0.25) {
  let score = 0;
  let total = 0;
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  const neg = Math.max(0, Number(negativeMarking ?? 0));

  for (const item of orderItems) {
    const marks = Number(item.marks ?? 1);
    total += marks;
    const question = questionsById.get(item.questionId);
    const ans = answersByQuestionId.get(item.questionId);
    const selectedIndex = ans?.selectedIndex ?? null;
    if (selectedIndex === null || selectedIndex === undefined || !question) {
      skipped++;
    } else if (selectedIndex === question.correctIndex) {
      correct++;
      score += marks;
    } else {
      wrong++;
      score -= neg;
    }
  }

  const roundedScore = Math.round(score * 100) / 100;
  const accuracy = correct + wrong > 0 ? Math.round((correct / (correct + wrong)) * 100) : 0;
  return {
    score: roundedScore,
    total: Math.round(total * 100) / 100,
    correct,
    wrong,
    skipped,
    accuracy,
  };
}

export function parseQuestionOrder(attempt) {
  try {
    return attempt.questionOrder ? JSON.parse(attempt.questionOrder) : [];
  } catch {
    return [];
  }
}

export function mapOptionIdToIndex(orderItem, optionId) {
  if (optionId === null || optionId === undefined || optionId === '') return null;
  const found = orderItem?.options?.find(o => o.id === optionId);
  if (!found) return undefined;
  return found.origIndex;
}

export function mapIndexToOptionId(orderItem, selectedIndex) {
  if (selectedIndex === null || selectedIndex === undefined) return null;
  const found = orderItem?.options?.find(o => o.origIndex === selectedIndex);
  return found ? found.id : null;
}

export function formatAssignedQuestionForStudent(question, orderItem) {
  const rawOptions = [question.option1, question.option2, question.option3, question.option4];
  return {
    id: question.id,
    category: question.category,
    difficulty: question.difficulty,
    companyTag: question.companyTag,
    text: question.text,
    marks: orderItem.marks ?? 1,
    options: orderItem.options.map(o => ({
      id: o.id,
      text: rawOptions[o.origIndex],
    })),
  };
}

let pendingWrite = Promise.resolve();

async function runWriteTransaction(run, options) {
  for (let retry = 0; ; retry++) {
    try { return await db.$transaction(run, options); }
    catch (error) {
      const startTimeout = error.code === 'P2028' && /unable to start a transaction/i.test(error.message);
      if (retry >= 2 || !(startTimeout || ['P2034', 'P1008'].includes(error.code))) throw error;
      await new Promise(resolve => setTimeout(resolve, 25 * (retry + 1)));
    }
  }
}

// SQLite has one writer. Queue interactive writes before opening transactions
// so a burst of answer saves and sign-ins cannot occupy the pool waiting to write.
export function testTransaction(run, options) {
  const result = pendingWrite.then(() => runWriteTransaction(run, options));
  pendingWrite = result.catch(() => {});
  return result;
}

export async function finalizeAttempt(tx, attemptId, finalStatus, submittedTime) {
  const attempt = await tx.attempt.findUnique({
    where: { id: attemptId },
    include: { answers: true, test: true },
  });
  if (!attempt || attempt.status !== 'IN_PROGRESS') return attempt;

  const orderItems = parseQuestionOrder(attempt);
  const questionsById = new Map();
  const answersByQuestionId = new Map();

  for (const ans of attempt.answers) {
    const snapshot = JSON.parse(ans.questionSnapshot);
    answersByQuestionId.set(snapshot.id, ans);
    questionsById.set(snapshot.id, snapshot);
  }

  const graded = calculateTestScore(
    orderItems,
    answersByQuestionId,
    questionsById,
    attempt.test?.negativeMarking ?? 0.25
  );

  const startMs = new Date(attempt.startedAt).getTime();
  const endLimitMs = attempt.endsAt ? new Date(attempt.endsAt).getTime() : submittedTime.getTime();
  const subMs = Math.min(submittedTime.getTime(), endLimitMs);
  const timeTakenSec = Math.max(0, Math.round((subMs - startMs) / 1000));

  return tx.attempt.update({
    where: { id: attempt.id },
    data: {
      status: finalStatus,
      submittedAt: new Date(subMs),
      score: graded.score,
      total: graded.total,
      correct: graded.correct,
      wrong: graded.wrong,
      skipped: graded.skipped,
      timeTakenSec,
    },
    include: { answers: true, test: true, proctorEvents: { orderBy: { createdAt: 'asc' } } },
  });
}

export async function expireInTransaction(tx, attempt, now) {
  if (!attempt?.testId || attempt.status !== 'IN_PROGRESS') return attempt;
  if (isAttemptExpired(attempt, now, GRACE_SECONDS)) {
    return finalizeAttempt(tx, attempt.id, 'AUTO_SUBMITTED', attempt.endsAt);
  }
  return attempt;
}

export async function lazyExpireAttempt(attempt, now = new Date()) {
  if (!attempt?.testId || attempt.status !== 'IN_PROGRESS' || !isAttemptExpired(attempt, now)) return attempt;
  return testTransaction(async tx => {
    const current = await tx.attempt.findUnique({
      where: { id: attempt.id }, include: { answers: true, test: true },
    });
    return expireInTransaction(tx, current, new Date());
  });
}

export async function sweepExpiredAttempts(now = new Date(), scope = {}) {
  const cutoff = new Date(now.getTime() - GRACE_SECONDS * 1000);
  const expired = await db.attempt.findMany({
    where: {
      testId: { not: null },
      ...scope,
      status: 'IN_PROGRESS',
      endsAt: { lt: cutoff },
    },
    select: { id: true, testId: true, status: true, endsAt: true },
  });
  for (const row of expired) {
    await lazyExpireAttempt(row, now);
  }
  return expired.length;
}

export function availableForPractice(now = new Date()) {
  const cutoff = new Date(now.getTime() - GRACE_SECONDS * 1000);
  return { testQuestions: { none: { test: {
    assignments: { some: {} },
    OR: [
      { closesAt: { gte: cutoff } },
      { showResults: 'MANUAL', resultsReleased: false, attempts: { some: {} } },
    ],
  } } } };
}
