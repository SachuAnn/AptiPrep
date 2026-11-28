import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { seedAssignedTest } from './fixtures/assignedTest.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dbFile = fileURLToPath(new URL(`../../prisma/test-proctored-${randomUUID()}.db`, import.meta.url));
process.env.DATABASE_URL = `file:${dbFile.replaceAll('\\', '/')}`;
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@aptiprep.com';
process.env.ADMIN_PASSWORD = 'Admin@123';

const { app } = await import('../src/app.js');
const { db } = await import('../src/db.js');
const {
  calculateTestScore,
  checkTestWindow,
  checkAttemptLimit,
  computeEndsAt,
  isAttemptExpired,
  testTransaction,
} = await import('../src/proctored.js');

let admin, assignedStudent, unassignedStudent;
const bearer = who => `Bearer ${who.token}`;

before(async () => {
  writeFileSync(dbFile, '');
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { cwd: root, env: process.env, stdio: 'pipe' });
  execFileSync(process.execPath, ['prisma/seed.js'], { cwd: root, env: process.env, stdio: 'pipe' });

  admin = (await request(app).post('/api/auth/login').send({ email: 'admin@aptiprep.com', password: 'Admin@123' }).expect(200)).body;
  await seedAssignedTest(db, admin.user);
  assignedStudent = (await request(app).post('/api/auth/login').send({ admissionNo: 'ST-1', password: 'Student@123' }).expect(200)).body;
  await db.user.create({ data: { name: 'Unassigned User', email: 'unassigned@example.edu', passwordHash: '', college: 'Other College',
    student: { create: { admissionNo: 'ST-U', name: 'Unassigned User', email: 'unassigned@example.edu' } } } });
  unassignedStudent = (await request(app).post('/api/auth/registration/complete').send({
    admissionNo: 'ST-U', password: 'Student@123', confirmPassword: 'Student@123',
  }).expect(201)).body;
});

after(async () => {
  await db.$disconnect();
  for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(dbFile + suffix, { force: true });
});

test('interactive writes wait their turn and continue after a failed transaction', async () => {
  const events = [];
  const first = testTransaction(async tx => {
    events.push('first start');
    await tx.user.update({ where: { id: assignedStudent.user.id }, data: { name: 'Uncommitted name' } });
    await new Promise(resolve => setTimeout(resolve, 30));
    events.push('first rollback');
    throw new Error('Rollback test');
  });
  const second = testTransaction(async tx => {
    events.push('second start');
    return tx.user.findUnique({ where: { id: assignedStudent.user.id }, select: { name: true } });
  });
  await assert.rejects(first, /Rollback test/);
  assert.equal((await second).name, assignedStudent.user.name);
  assert.deepEqual(events, ['first start', 'first rollback', 'second start']);
});

test('unit: scoring with negative marking calculates correct, wrong, skipped and accuracy', () => {
  const orderItems = [
    { questionId: 'q1', marks: 2.25 },
    { questionId: 'q2', marks: 1 },
    { questionId: 'q3', marks: 1 },
    { questionId: 'q4', marks: 1 },
  ];
  const questionsById = new Map([
    ['q1', { id: 'q1', correctIndex: 1 }],
    ['q2', { id: 'q2', correctIndex: 0 }],
    ['q3', { id: 'q3', correctIndex: 2 }],
    ['q4', { id: 'q4', correctIndex: 3 }],
  ]);
  const answersByQuestionId = new Map([
    ['q1', { selectedIndex: 1 }], // correct (+2)
    ['q2', { selectedIndex: 3 }], // wrong (-0.25)
    ['q3', { selectedIndex: 1 }], // wrong (-0.25)
    ['q4', { selectedIndex: null }], // skipped (0)
  ]);

  const graded = calculateTestScore(orderItems, answersByQuestionId, questionsById, 0.25);
  assert.equal(graded.score, 1.75);
  assert.equal(graded.total, 5.25);
  assert.equal(graded.correct, 1);
  assert.equal(graded.wrong, 2);
  assert.equal(graded.skipped, 1);
  assert.equal(graded.accuracy, 33);
});

test('unit: window, attempt-limit, endsAt and expiry checks', () => {
  const now = new Date('2026-11-12T12:00:00Z');
  const upcomingTest = { opensAt: new Date('2026-11-12T13:00:00Z'), closesAt: new Date('2026-11-12T15:00:00Z') };
  const liveTest = { opensAt: new Date('2026-11-12T11:00:00Z'), closesAt: new Date('2026-11-12T15:00:00Z') };
  const expiredTest = { opensAt: new Date('2026-11-12T08:00:00Z'), closesAt: new Date('2026-11-12T10:00:00Z') };

  assert.deepEqual(checkTestWindow(upcomingTest, now), { status: 'UPCOMING', allowed: false, reason: 'This test has not opened yet.' });
  assert.deepEqual(checkTestWindow(liveTest, now), { status: 'LIVE', allowed: true });
  assert.deepEqual(checkTestWindow(expiredTest, now), { status: 'EXPIRED', allowed: false, reason: 'This test window has closed.' });

  // Attempt limit with extraAttempts
  const limit1 = checkAttemptLimit({ attemptLimit: 1 }, { extraAttempts: 0 }, 1);
  assert.equal(limit1.allowed, false);
  assert.equal(limit1.remaining, 0);

  const limit2 = checkAttemptLimit({ attemptLimit: 1 }, { extraAttempts: 1 }, 1);
  assert.equal(limit2.allowed, true);
  assert.equal(limit2.remaining, 1);

  // computeEndsAt = min(startedAt + durationMin + extraTimeMin, closesAt)
  const endsByDuration = computeEndsAt(now, 30, 5, new Date('2026-11-12T15:00:00Z'));
  assert.equal(endsByDuration.toISOString(), '2026-11-12T12:35:00.000Z');

  const endsByClose = computeEndsAt(now, 60, 0, new Date('2026-11-12T12:20:00Z'));
  assert.equal(endsByClose.toISOString(), '2026-11-12T12:20:00.000Z');

  // Expiry check with 5s grace
  const attempt = { endsAt: new Date('2026-11-12T12:30:00Z') };
  assert.equal(isAttemptExpired(attempt, new Date('2026-11-12T12:30:04Z'), 5), false);
  assert.equal(isAttemptExpired(attempt, new Date('2026-11-12T12:30:06Z'), 5), true);
});

test('api: assigned-test fixture provides 5 students and a live 10-question test', async () => {
  const batchCount = await db.batch.count();
  assert.equal(batchCount, 1);
  const sampleTest = await db.test.findUnique({
    where: { id: 'sample-live-test' },
    include: { questions: true, assignments: true },
  });
  assert.ok(sampleTest);
  assert.equal(sampleTest.questions.length, 10);
  assert.equal(sampleTest.assignments.length, 5);
});

test('api: unassigned user is rejected from viewing instructions or starting test', async () => {
  await request(app)
    .get('/api/my-tests/sample-live-test')
    .set('Authorization', bearer(unassignedStudent))
    .expect(403);

  await request(app)
    .post('/api/my-tests/sample-live-test/start')
    .set('Authorization', bearer(unassignedStudent))
    .send({})
    .expect(403);
});

test('api: start outside the window is rejected', async () => {
  const futureOpens = new Date(Date.now() + 3600_000).toISOString();
  const futureCloses = new Date(Date.now() + 7200_000).toISOString();
  const created = (await request(app)
    .post('/api/admin/tests')
    .set('Authorization', bearer(admin))
    .send({
      title: 'Future Window Test',
      instructions: 'Wait until open',
      durationMin: 15,
      negativeMarking: 0.25,
      passingMarks: 2,
      opensAt: futureOpens,
      closesAt: futureCloses,
      attemptLimit: 1,
      maxViolations: 3,
      showResults: 'IMMEDIATE',
    })
    .expect(201)).body;

  await request(app)
    .post(`/api/admin/tests/${created.id}/questions`)
    .set('Authorization', bearer(admin))
    .send({ autoPick: { count: 3, marks: 1 } })
    .expect(200);

  await request(app)
    .post(`/api/admin/tests/${created.id}/assign`)
    .set('Authorization', bearer(admin))
    .send({ userIds: [assignedStudent.user.id] })
    .expect(200);

  await request(app)
    .post(`/api/my-tests/${created.id}/start`)
    .set('Authorization', bearer(assignedStudent))
    .send({})
    .expect(400);
});

test('api: second start resumes existing IN_PROGRESS attempt and question payload never leaks answers', async () => {
  const start = () => request(app).post('/api/my-tests/sample-live-test/start').set('Authorization', bearer(assignedStudent)).send({});
  const responses = await Promise.all([start(), start(), start()]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 200, 201]);
  const firstStart = responses.find(response => response.status === 201).body;
  assert.ok(responses.every(response => response.body.attemptId === firstStart.attemptId));
  assert.equal(await db.attempt.count({ where: { userId: assignedStudent.user.id, testId: 'sample-live-test' } }), 1);

  const payload = (await request(app)
    .get(`/api/attempts/${firstStart.attemptId}`)
    .set('Authorization', bearer(assignedStudent))
    .expect(200)).body;

  assert.equal(payload.questions.length, 10);
  for (const q of payload.questions) {
    assert.equal(q.correctIndex, undefined);
    assert.equal(q.explanation, undefined);
    assert.equal(q.option1, undefined);
    assert.equal(q.options.length, 4);
    for (const opt of q.options) {
      assert.match(opt.id, /^opt_[1-4]_[0-9a-f]{6}$/);
      assert.equal(typeof opt.text, 'string');
    }
  }

  // Save an answer by optionId
  const firstQ = payload.questions[0];
  const chosenOpt = firstQ.options[0];
  await request(app)
    .patch(`/api/attempts/${firstStart.attemptId}/answers`)
    .set('Authorization', bearer(assignedStudent))
    .send({ questionId: firstQ.id, optionId: chosenOpt.id, markedForReview: true, timeSpentSec: 12 })
    .expect(200);

  // Verify saved selection maps back to the same optionId on reload
  const reloaded = (await request(app)
    .get(`/api/attempts/${firstStart.attemptId}`)
    .set('Authorization', bearer(assignedStudent))
    .expect(200)).body;
  assert.equal(reloaded.savedAnswers[firstQ.id], chosenOpt.id);
  assert.ok(reloaded.markedForReview.includes(firstQ.id));

  await request(app).patch(`/api/attempts/${firstStart.attemptId}/answers`).set('Authorization', bearer(assignedStudent)).send({
    answers: [{ questionId: firstQ.id, optionId: null }, { questionId: payload.questions[1].id, optionId: chosenOpt.id }],
  }).expect(400);
  const afterRejectedBatch = await request(app).get(`/api/attempts/${firstStart.attemptId}`).set('Authorization', bearer(assignedStudent)).expect(200);
  assert.equal(afterRejectedBatch.body.savedAnswers[firstQ.id], chosenOpt.id);
});

test('api: late submit is rejected after endsAt and lazily auto-submits the attempt', async () => {
  const stu2 = (await request(app).post('/api/auth/login').send({ admissionNo: 'ST-2', password: 'Student@123' }).expect(200)).body;
  const started = (await request(app)
    .post('/api/my-tests/sample-live-test/start')
    .set('Authorization', bearer(stu2))
    .send({})
    .expect(201)).body;

  // Move endsAt to 10 seconds in the past to simulate expiry beyond 5s grace
  await db.attempt.update({
    where: { id: started.attemptId },
    data: { endsAt: new Date(Date.now() - 10_000) },
  });

  await request(app)
    .post(`/api/attempts/${started.attemptId}/submit`)
    .set('Authorization', bearer(stu2))
    .send({})
    .expect(400);
  await request(app).post(`/api/attempts/${started.attemptId}/submit`).set('Authorization', bearer(stu2)).send({}).expect(400);

  const updated = await db.attempt.findUnique({ where: { id: started.attemptId } });
  assert.equal(updated.status, 'AUTO_SUBMITTED');
});

test('api: proctoring events auto-submit at maxViolations and single session invalidates older login token', async () => {
  const stu3 = (await request(app).post('/api/auth/login').send({ admissionNo: 'ST-3', password: 'Student@123' }).expect(200)).body;
  const started = (await request(app)
    .post('/api/my-tests/sample-live-test/start')
    .set('Authorization', bearer(stu3))
    .send({})
    .expect(201)).body;

  const firstEvent = { type: 'TAB_SWITCH', requestId: randomUUID() };
  const ev1 = (await request(app).post(`/api/attempts/${started.attemptId}/events`).set('Authorization', bearer(stu3)).send(firstEvent).expect(201)).body;
  assert.equal(ev1.violationCount, 1);
  assert.equal(ev1.autoSubmitted, false);
  const retry = await request(app).post(`/api/attempts/${started.attemptId}/events`).set('Authorization', bearer(stu3)).send(firstEvent).expect(200);
  assert.equal(retry.body.violationCount, 1);

  const ev2 = (await request(app).post(`/api/attempts/${started.attemptId}/events`).set('Authorization', bearer(stu3)).send({ type: 'FULLSCREEN_EXIT' }).expect(201)).body;
  assert.equal(ev2.violationCount, 2);
  assert.equal(ev2.autoSubmitted, false);

  const ev3 = (await request(app).post(`/api/attempts/${started.attemptId}/events`).set('Authorization', bearer(stu3)).send({ type: 'COPY' }).expect(200)).body;
  assert.equal(ev3.violationCount, 3);
  assert.equal(ev3.autoSubmitted, true);
  assert.equal(ev3.status, 'AUTO_SUBMITTED');

  // Admin can inspect proctoring events log
  const log = (await request(app).get(`/api/admin/attempts/${started.attemptId}/events`).set('Authorization', bearer(admin)).expect(200)).body;
  assert.equal(log.events.length, 3);

  // Single active session check: logging in again invalidates stu3's older token
  const stu3NewLogin = (await request(app).post('/api/auth/login').send({ admissionNo: 'ST-3', password: 'Student@123' }).expect(200)).body;
  await request(app).get('/api/auth/me').set('Authorization', bearer(stu3)).expect(401);
  await request(app).get('/api/auth/me').set('Authorization', bearer(stu3NewLogin)).expect(200);
  const legacyToken = jwt.sign({}, process.env.JWT_SECRET, { subject: stu3.user.id, audience: 'aptiprep-auth' });
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${legacyToken}`).expect(401);
});

test('api: code-protected starts, fractional grades, and manual release are enforced across routes', async () => {
  const now = Date.now();
  const adminCall = (method, path) => request(app)[method](path).set('Authorization', bearer(admin));
  const studentCall = (method, path) => request(app)[method](path).set('Authorization', bearer(assignedStudent));
  const created = await adminCall('post', '/api/admin/tests').send({
    title: 'Private results', opensAt: new Date(now - 60_000).toISOString(), closesAt: new Date(now + 120_000).toISOString(),
    durationMin: 5, accessCode: 'test-code', showResults: 'MANUAL', passingMarks: 1,
    questions: [{ questionId: 'quant-3', marks: 1.25 }],
  }).expect(201);
  const testId = created.body.id;
  assert.equal(created.body.accessCode, undefined);
  const assignment = await adminCall('post', `/api/admin/tests/${testId}/assign`).send({ userIds: [assignedStudent.user.id] }).expect(200);
  await studentCall('get', `/api/admin/tests/${testId}`).expect(403);
  await studentCall('get', '/api/questions?ids=quant-3').expect(404);
  const instructions = await studentCall('get', `/api/my-tests/${testId}`).expect(200);
  assert.equal(instructions.body.questions, undefined);
  assert.equal(instructions.body.requiresAccessCode, true);
  const start = `/api/my-tests/${testId}/start`;
  await studentCall('post', start).send({ accessCode: 'wrong' }).expect(403);
  const started = await studentCall('post', start).send({ accessCode: 'test-code' }).expect(201);
  await studentCall('post', start).send({}).expect(403);
  const attempt = `/api/attempts/${started.body.attemptId}`;
  const activeReports = await studentCall('get', '/api/attempts/reports').expect(200);
  assert.ok(!activeReports.body.reports.some(report => report.id === started.body.attemptId));
  const extended = await adminCall('post', `/api/admin/assignments/${assignment.body.assignments[0].id}/extend-time`).send({ extraTimeMin: 10 }).expect(200);
  assert.equal(extended.body.endsAt, created.body.closesAt);
  const earlyTimeout = await studentCall('post', `${attempt}/submit`).send({ timeout: true }).expect(200);
  assert.equal(earlyTimeout.body.status, 'IN_PROGRESS');
  const row = await db.attempt.findUnique({ where: { id: started.body.attemptId } });
  const [question] = JSON.parse(row.questionOrder);
  const original = await db.question.findUnique({ where: { id: question.questionId } });
  await studentCall('post', `${attempt}/submit`).send({ answers: [{ questionId: original.id, optionId: question.options.find(o => o.origIndex === original.correctIndex).id }] }).expect(200);
  await studentCall('post', start).send({ accessCode: 'test-code' }).expect(400);
  await adminCall('delete', `/api/admin/tests/${testId}`).expect(409);
  const pending = await studentCall('get', `${attempt}/result`).expect(200);
  assert.equal(pending.body.released, false);
  assert.equal(pending.body.score, undefined);
  assert.equal(pending.body.answers, undefined);
  const deliveryPath = `/api/admin/workspace/marks/${started.body.attemptId}/send`;
  await studentCall('post', deliveryPath).send({}).expect(403);
  await adminCall('post', deliveryPath).send({}).expect(409);
  const marks = await adminCall('get', `/api/admin/workspace/marks?testId=${testId}&search=Aarav`).expect(200);
  assert.equal(marks.body.count, 1);
  assert.equal(marks.body.results[0].score, 1.25);
  assert.equal(marks.body.results[0].released, false);
  const rankings = await adminCall('get', `/api/admin/workspace/rankings?testId=${testId}`).expect(200);
  assert.equal(rankings.body[0].average, 100);
  const reportIndex = await studentCall('get', '/api/attempts/reports?page=1').expect(200);
  const pendingReport = reportIndex.body.reports.find(report => report.id === started.body.attemptId);
  assert.equal(pendingReport.released, false);
  assert.equal(pendingReport.score, undefined);
  assert.equal(pendingReport.answers, undefined);
  const otherReports = await request(app).get('/api/attempts/reports').set('Authorization', bearer(unassignedStudent)).expect(200);
  assert.deepEqual(otherReports.body.reports, []);
  await request(app).get(`${attempt}/result`).set('Authorization', bearer(unassignedStudent)).expect(404);
  const history = await studentCall('get', '/api/attempts/me').expect(200);
  assert.equal(history.body.some(a => a.testId === testId), false);
  const results = await adminCall('get', `/api/admin/tests/${testId}/results?page=1&limit=1`).expect(200);
  assert.equal(results.body.results[0].score, 1.25);
  const csv = await adminCall('get', `/api/admin/tests/${testId}/results.csv`).expect(200);
  assert.match(csv.text, /1\.25,1\.25/);
  await adminCall('put', `/api/admin/tests/${testId}`).send({ resultsReleased: true, questions: [{ questionId: 'quant-3', marks: 1.25 }] }).expect(200);
  const delivery = await adminCall('post', deliveryPath).send({}).expect(200);
  const retryDelivery = await adminCall('post', deliveryPath).send({}).expect(200);
  assert.equal(delivery.body.sentAt, retryDelivery.body.sentAt);
  const released = await studentCall('get', `${attempt}/result`).expect(200);
  assert.equal(released.body.released, true);
  assert.equal(released.body.total, 1.25);
  const releasedReports = await studentCall('get', '/api/attempts/reports').expect(200);
  const publishedReport = releasedReports.body.reports.find(report => report.id === started.body.attemptId);
  assert.equal(publishedReport.released, true);
  assert.equal(publishedReport.score, 1.25);
  assert.equal(publishedReport.sentAt, delivery.body.sentAt);
  const expectedIndex = question.options.findIndex(o => o.origIndex === original.correctIndex);
  assert.equal(released.body.answers[0].question.correctIndex, expectedIndex);
  assert.equal(released.body.answers[0].selectedIndex, expectedIndex);
  await adminCall('post', `/api/admin/assignments/${assignment.body.assignments[0].id}/grant-reattempt`).send({}).expect(200);
  await studentCall('post', start).send({ accessCode: 'test-code' }).expect(201);
});

test('api: only admins can publish documents and students can download the original file', async () => {
  const path = '/api/materials?kind=SYLLABUS&title=Week+one&fileName=week-one.txt';
  const document = Buffer.from('Quantitative aptitude and logical reasoning');
  const upload = who => request(app).post(path).set('Authorization', bearer(who)).set('Content-Type', 'application/octet-stream').send(document);
  await upload(assignedStudent).expect(403);
  const { body: saved } = await upload(admin).expect(201);
  assert.equal(saved.content, undefined);
  const list = await request(app).get('/api/materials?kind=SYLLABUS').set('Authorization', bearer(assignedStudent)).expect(200);
  assert.deepEqual(list.body.map(row => row.id), [saved.id]);
  const download = await request(app).get(`/api/materials/${saved.id}/download`).set('Authorization', bearer(assignedStudent)).expect(200);
  assert.match(download.headers['content-disposition'], /attachment/);
  assert.equal(download.text, document.toString());
  await request(app).get(`/api/materials/${saved.id}/download`).expect(401);
  await request(app).delete(`/api/materials/${saved.id}`).set('Authorization', bearer(assignedStudent)).expect(403);
  await request(app).delete(`/api/materials/${saved.id}`).set('Authorization', bearer(admin)).expect(204);
});

test('api: assign all includes every current student, excludes admins, and preserves existing allowances on retries', async () => {
  const assessment = await db.test.create({ data: {
    title: 'Whole class', createdBy: admin.user.id, durationMin: 10,
    opensAt: new Date(Date.now() - 60_000), closesAt: new Date(Date.now() + 3600_000),
  } });
  const path = `/api/admin/tests/${assessment.id}/assign`;
  await db.testAssignment.create({ data: {
    testId: assessment.id, userId: assignedStudent.user.id, extraTimeMin: 5, extraAttempts: 2,
  } });
  await request(app).post(path).set('Authorization', bearer(assignedStudent)).send({ allStudents: true }).expect(403);
  const assignAll = () => request(app).post(path).set('Authorization', bearer(admin)).send({ allStudents: true });
  const expected = await db.user.count({ where: { role: 'student' } });
  const first = await assignAll().expect(200);
  assert.equal(first.body.assignedCount, expected);
  assert.ok(first.body.assignments.some(a => a.userId === unassignedStudent.user.id));
  assert.ok(first.body.assignments.every(a => a.userId !== admin.user.id));
  const repeated = await assignAll().expect(200);
  assert.equal(repeated.body.assignedCount, expected);
  const preserved = repeated.body.assignments.find(a => a.userId === assignedStudent.user.id);
  assert.equal(preserved.extraTimeMin, 5);
  assert.equal(preserved.extraAttempts, 2);
  await request(app).post(path).set('Authorization', bearer(admin)).send({ allStudents: true, college: 'Other College' }).expect(400);
  const laterStudent = await db.user.create({ data: {
    name: 'Later enrolment', email: 'later@example.edu', passwordHash: '',
    student: { create: { admissionNo: 'ST-LATE', name: 'Later enrolment', email: 'later@example.edu' } },
  } });
  assert.equal(await db.testAssignment.count({ where: { testId: assessment.id, userId: laterStudent.id } }), 0);
  const updated = await assignAll().expect(200);
  assert.equal(updated.body.assignedCount, expected + 1);
});
