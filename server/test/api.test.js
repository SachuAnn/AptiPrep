import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { writeFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import * as XLSX from 'xlsx';
import { questionText, pdfDocument, docxDocument } from './fixtures/questionDocuments.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const dbFile = fileURLToPath(new URL(`../../prisma/test-${randomUUID()}.db`, import.meta.url));
process.env.DATABASE_URL = `file:${dbFile.replaceAll('\\', '/')}`;
process.env.JWT_SECRET = randomBytes(48).toString('hex');
process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@aptiprep.com';
process.env.ADMIN_PASSWORD = 'Admin@123';
const { app } = await import('../src/app.js');
const { db } = await import('../src/db.js');
let student, admin, other, session, result;
const bearer = who => `Bearer ${who.token}`;
const rosterPath = '/api/admin/students';
const uploadRoster = (body, name = 'students.csv', who = admin) => request(app).post(`${rosterPath}/upload?fileName=${name}`)
  .set('Authorization', bearer(who)).type('application/octet-stream').send(Buffer.from(body));
const createPassword = (admissionNo, password = 'Student@123') => request(app).post('/api/auth/registration/complete')
  .send({ admissionNo, password, confirmPassword: password });

before(async () => {
  // Touch first for Prisma 6's Windows SQLite engine; all test data is isolated.
  writeFileSync(dbFile, '');
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', 'migrate', 'deploy'], { cwd: root, env: process.env, stdio: 'pipe' });
  execFileSync(process.execPath, ['prisma/seed.js'], { cwd: root, env: process.env, stdio: 'pipe' });
  const seededAdmin = await db.user.findUnique({ where: { email: 'admin@aptiprep.com' } });
  assert.ok(seededAdmin, 'Seed must populate the isolated database.');
  const { default: bcrypt } = await import('bcrypt');
  assert.equal(await bcrypt.compare('Admin@123', seededAdmin.passwordHash), true, 'Seed must use the test administrator password.');
  admin = (await request(app).post('/api/auth/login').send({ email: 'admin@aptiprep.com', password: 'Admin@123' }).expect(200)).body;
  await uploadRoster('Admission No,Student Name,Class/Course,Phone,Email\nTEST-1,Test Student,Class A,,student@example.edu\nTEST-2,Other Student,Class A,,other@example.edu').expect(200);
  student = (await createPassword('test-1').expect(201)).body;
  other = (await createPassword('test-2').expect(201)).body;
});
after(async () => { await db.$disconnect(); for (const suffix of ['', '-journal', '-wal', '-shm']) rmSync(dbFile + suffix, { force: true }); });

test('seed includes exactly 30 questions, 5 topics and hashed admin credentials', async () => {
  assert.equal(await db.question.count(), 30); assert.equal(await db.topic.count(), 5);
  const row = await db.user.findUnique({ where: { email: 'admin@aptiprep.com' } });
  assert.match(row.passwordHash, /^\$2[ab]\$/); assert.equal(row.role, 'admin');
});
test('authentication hides hashes and open signup is disabled', async () => {
  assert.equal(student.user.role, 'student'); assert.equal(student.user.passwordHash, undefined);
  await request(app).get('/api/auth/me').expect(401);
  const me = await request(app).get('/api/auth/me').set('Authorization', bearer(student)).expect(200);
  assert.equal(me.body.email, 'student@example.edu'); assert.equal(me.body.passwordHash, undefined);
  await request(app).post('/api/auth/signup').send({ name: 'New student', email: 'unused@example.edu', password: 'Password123' }).expect(403);
  await request(app).post('/api/auth/login').send({ email: 'student@example.edu', password: 'wrongpassword' }).expect(401);
});
test('question endpoint validates filters, hides solutions, and reports available counts', async () => {
  await request(app).get('/api/questions?limit=999').set('Authorization', bearer(student)).expect(400);
  await request(app).get('/api/questions?admin=true').set('Authorization', bearer(student)).expect(403);
  const response = await request(app).get('/api/questions?category=Quantitative&limit=20').set('Authorization', bearer(student)).expect(200);
  session = response.body;
  assert.equal(session.questions.length, 6); assert.equal(session.available, 6); assert.equal(session.durationSec, 540);
  for (const q of session.questions) { assert.equal(q.correctIndex, undefined); assert.equal(q.explanation, undefined); }
  const ticket = JSON.parse(Buffer.from(session.testToken.split('.')[1], 'base64url'));
  assert.equal(ticket.correctIndex, undefined); assert.equal(ticket.answers, undefined);
});
test('public study endpoints and empty filters work', async () => {
  const topics = await request(app).get('/api/topics?category=Logical').expect(200);
  assert.equal(topics.body.length, 1); assert.equal(topics.body[0]._count.questions, 6);
  await request(app).get(`/api/topics/${topics.body[0].id}`).expect(200);
  await request(app).get('/api/questions?company=Unknown').set('Authorization', bearer(student)).expect(404);
});
test('students cannot write questions', async () => {
  await request(app).post('/api/questions').set('Authorization', bearer(student)).send({}).expect(403);
  await request(app).put('/api/questions/quant-1').set('Authorization', bearer(student)).send({}).expect(403);
  await request(app).delete('/api/questions/quant-1').set('Authorization', bearer(student)).expect(403);
});
test('bookmarks are private, editable and cannot leak test answers', async () => {
  const q = session.questions[0];
  const bookmark = await request(app).post('/api/bookmarks').set('Authorization', bearer(student)).send({ questionId: q.id, note: 'Try proportions.' }).expect(200);
  await request(app).post('/api/bookmarks').set('Authorization', bearer(student)).send({ questionId: q.id, note: 'Updated note.' }).expect(200);
  const saved = await request(app).get('/api/bookmarks').set('Authorization', bearer(student)).expect(200);
  assert.equal(saved.body.length, 1); assert.equal(saved.body[0].note, 'Updated note.'); assert.equal(saved.body[0].question.correctIndex, undefined);
  await request(app).delete(`/api/bookmarks/${bookmark.body.id}`).set('Authorization', bearer(other)).expect(404);
});
test('submission rejects tampered sessions, duplicates and foreign question IDs', async () => {
  await request(app).post('/api/attempts').set('Authorization', bearer(student)).send({ testToken: 'invalid', answers: [] }).expect(400);
  await request(app).post('/api/attempts').set('Authorization', bearer(other)).send({ testToken: session.testToken, answers: [] }).expect(403);
  await request(app).post('/api/attempts').set('Authorization', bearer(student)).send({ testToken: session.testToken, answers: [{ questionId: 'cs-1', selectedIndex: 0 }] }).expect(400);
  const answer = { questionId: session.questions[0].id, selectedIndex: 0 };
  await request(app).post('/api/attempts').set('Authorization', bearer(student)).send({ testToken: session.testToken, answers: [answer, answer] }).expect(400);
  await request(app).get('/api/auth/me').set('Authorization', `Bearer ${session.testToken}`).expect(401);
});
test('grading uses server answers, applies −0.25 and records skips and switches', async () => {
  const q1 = await db.question.findUnique({ where: { id: session.questions[0].id } }), q2 = await db.question.findUnique({ where: { id: session.questions[1].id } });
  const payload = { testToken: session.testToken, tabSwitches: 2, answers: [{ questionId: q1.id, selectedIndex: q1.correctIndex }, { questionId: q2.id, selectedIndex: (q2.correctIndex + 1) % 4 }] };
  result = (await request(app).post('/api/attempts').set('Authorization', bearer(student)).send(payload).expect(201)).body;
  assert.equal(result.score, 0.75); assert.equal(result.correct, 1); assert.equal(result.wrong, 1); assert.equal(result.skipped, 4); assert.equal(result.accuracy, 50); assert.equal(result.tabSwitches, 2);
  assert.equal(result.answers.length, 6); assert.ok(result.answers.every(a => a.question.explanation));
  const retry = await request(app).post('/api/attempts').set('Authorization', bearer(student)).send(payload).expect(200);
  assert.equal(retry.body.id, result.id); assert.equal(await db.attempt.count(), 1);
});
test('past results and history are private, and stats agree with scoring', async () => {
  await request(app).get(`/api/attempts/${result.id}`).set('Authorization', bearer(other)).expect(404);
  const history = await request(app).get('/api/attempts/me').set('Authorization', bearer(student)).expect(200);
  assert.equal(history.body.length, 1);
  const stats = await request(app).get('/api/stats/me').set('Authorization', bearer(student)).expect(200);
  assert.equal(stats.body.testsTaken, 1); assert.equal(stats.body.accuracy, 50); assert.equal(stats.body.currentStreak, 1); assert.equal(stats.body.weakestCategory, 'Quantitative'); assert.equal(stats.body.averageScore, 13);
});
test('leaderboard aggregates scores without exposing emails or hashes', async () => {
  for (const period of ['weekly', 'alltime']) {
    const board = await request(app).get(`/api/leaderboard?period=${period}`).set('Authorization', bearer(student)).expect(200);
    assert.equal(board.body[0].score, 0.75); assert.equal(board.body[0].user.email, undefined); assert.equal(board.body[0].rank, 1);
  }
});
test('admin CRUD validates topic/category and preserves historical snapshots', async () => {
  const { id, ...q } = await db.question.findUnique({ where: { id: session.questions[0].id } });
  await request(app).post('/api/questions').set('Authorization', bearer(admin)).send({ ...q, category: 'Verbal' }).expect(400);
  const added = await request(app).post('/api/questions').set('Authorization', bearer(admin)).send({ ...q, text: 'New sample?' }).expect(201);
  await request(app).put(`/api/questions/${added.body.id}`).set('Authorization', bearer(admin)).send({ ...q, text: 'Edited sample?' }).expect(200);
  await request(app).delete(`/api/questions/${added.body.id}`).set('Authorization', bearer(admin)).expect(204);
  await request(app).put(`/api/questions/${id}`).set('Authorization', bearer(admin)).send({ ...q, text: 'Changed after the test.' }).expect(200);
  const review = await request(app).get(`/api/attempts/${result.id}`).set('Authorization', bearer(student)).expect(200);
  assert.equal(review.body.answers.find(a => a.questionId === id).question.text, q.text);
  await request(app).delete(`/api/questions/${id}`).set('Authorization', bearer(admin)).expect(204);
  const preserved = await request(app).get(`/api/attempts/${result.id}`).set('Authorization', bearer(student)).expect(200);
  assert.ok(preserved.body.answers.some(a => a.questionId === null && a.question.text === q.text));
});
test('all-skipped attempts have zero accuracy and no weakest category', async () => {
  const ticket = (await request(app).get('/api/questions?limit=5').set('Authorization', bearer(other)).expect(200)).body;
  const skipped = await request(app).post('/api/attempts').set('Authorization', bearer(other)).send({ testToken: ticket.testToken, answers: [] }).expect(201);
  assert.equal(skipped.body.score, 0); assert.equal(skipped.body.accuracy, 0); assert.equal(skipped.body.skipped, 5);
  const stats = await request(app).get('/api/stats/me').set('Authorization', bearer(other)).expect(200);
  assert.equal(stats.body.weakestCategory, null);
});
test('mixed-session insights resolve to real subject categories', async () => {
  const ticket = (await request(app).get('/api/questions?ids=cs-1,verbal-1&limit=2').set('Authorization', bearer(student)).expect(200)).body;
  assert.equal(ticket.category, 'Mixed');
  await request(app).post('/api/attempts').set('Authorization', bearer(student)).send({ testToken: ticket.testToken,
    answers: [{ questionId: 'cs-1', selectedIndex: 1 }, { questionId: 'verbal-1', selectedIndex: 0 }] }).expect(201);
  const stats = await request(app).get('/api/stats/me').set('Authorization', bearer(student)).expect(200);
  assert.equal(stats.body.weakestCategory, 'Verbal');
  assert.ok(stats.body.byCategory.every(c => c.category !== 'Mixed'));
});
test('late submissions cannot earn credit after the server deadline', async () => {
  const now = Math.floor(Date.now() / 1000);
  const testToken = jwt.sign({ questionIds: ['cs-1'], category: 'CS Fundamentals', durationSec: 90, deadline: now - 20, iat: now - 110 }, process.env.JWT_SECRET,
    { subject: other.user.id, jwtid: randomUUID(), audience: 'aptiprep-test', algorithm: 'HS256', expiresIn: '7d' });
  const attempt = await request(app).post('/api/attempts').set('Authorization', bearer(other)).send({ testToken, answers: [{ questionId: 'cs-1', selectedIndex: 1 }] }).expect(201);
  assert.equal(attempt.body.late, true); assert.equal(attempt.body.score, 0); assert.equal(attempt.body.skipped, 1); assert.equal(attempt.body.timeTakenSec, 90);
});

test('document extraction is admin-only and does not create questions before review', async () => {
  const path = '/api/admin/question-import/extract?fileName=bank.txt';
  await request(app).post(path).type('application/octet-stream').send(Buffer.from(questionText)).expect(401);
  await request(app).post(path).set('Authorization', bearer(student)).type('application/octet-stream').send(Buffer.from(questionText)).expect(403);
  const before = await db.question.count();
  const extracted = await request(app).post(path).set('Authorization', bearer(admin)).type('application/octet-stream').send(Buffer.from(questionText)).expect(200);
  assert.equal(extracted.body.questions[0].correctIndex, 2);
  assert.equal(await db.question.count(), before);
  await request(app).post('/api/admin/question-import/extract?fileName=bank.exe').set('Authorization', bearer(admin)).type('application/octet-stream').send(Buffer.from('bad')).expect(400);
  await request(app).post('/api/admin/question-import/extract?fileName=bank.pdf').set('Authorization', bearer(admin)).type('application/octet-stream').send(Buffer.from('bad')).expect(400);
  await request(app).post(path).set('Authorization', bearer(admin)).type('application/octet-stream').send(Buffer.from('Syllabus notes without MCQs')).expect(422);
});

test('PDF, DOCX and Markdown documents extract real questions', async () => {
  for (const [name, content] of [['bank.pdf', pdfDocument()], ['bank.docx', await docxDocument()], ['bank.md', Buffer.from(questionText)]]) {
    const response = await request(app).post(`/api/admin/question-import/extract?fileName=${name}`).set('Authorization', bearer(admin)).type('application/octet-stream').send(content).expect(200);
    assert.equal(response.body.questions.length, 1, name);
    assert.deepEqual(response.body.questions[0].options, ['20', '25', '30', '35'], name);
    assert.equal(response.body.questions[0].correctIndex, 2, name);
  }
});

test('a failed PDF reader returns an error while the API remains available', async () => {
  const response = await request(app).post('/api/admin/question-import/extract?fileName=broken.pdf')
    .set('Authorization', bearer(admin)).type('application/octet-stream').send(Buffer.from('%PDF-1.4\nnot a document')).expect(422);
  assert.equal(typeof response.body.error, 'string');
  await request(app).get('/api/health').expect(200);
  const retry = await request(app).post('/api/admin/question-import/extract?fileName=retry.pdf')
    .set('Authorization', bearer(admin)).type('application/octet-stream').send(pdfDocument()).expect(200);
  assert.equal(retry.body.questions[0].correctIndex, 2);
});

test('reviewed import validates answers, retries safely, and can be assigned as a protected test', async () => {
  const topic = await db.topic.findFirst({ where: { category: 'Quantitative' } });
  const question = { category: topic.category, topicId: topic.id, text: 'Imported: what is 20% of 150?', option1: '20', option2: '25', option3: '30', option4: '35', correctIndex: 2, explanation: 'Multiply by 0.2.', difficulty: 'Easy', companyTag: '' };
  const path = '/api/admin/question-import/save';
  await request(app).post(path).set('Authorization', bearer(student)).send({ questions: [question] }).expect(403);
  for (const invalid of [{ correctIndex: null }, { category: 'Verbal' }, { option2: '20' }, { option4: '' }]) {
    await request(app).post(path).set('Authorization', bearer(admin)).send({ questions: [{ ...question, ...invalid }] }).expect(400);
  }
  const saved = (await request(app).post(path).set('Authorization', bearer(admin)).send({ questions: [question] }).expect(201)).body.questions[0];
  const retried = await request(app).post(path).set('Authorization', bearer(admin)).send({ questions: [question] }).expect(201);
  assert.equal(retried.body.questions[0].id, saved.id);
  const now = Date.now();
  const assessment = (await request(app).post('/api/admin/tests').set('Authorization', bearer(admin)).send({ title: 'Imported document test', durationMin: 30, opensAt: new Date(now - 60000).toISOString(), closesAt: new Date(now + 3600000).toISOString(), questions: [{ questionId: saved.id, marks: 2 }] }).expect(201)).body;
  await request(app).post(`/api/admin/tests/${assessment.id}/assign`).set('Authorization', bearer(admin)).send({ userIds: [student.user.id] }).expect(200);
  const started = (await request(app).post(`/api/my-tests/${assessment.id}/start`).set('Authorization', bearer(student)).send({}).expect(201)).body;
  const attempt = (await request(app).get(`/api/attempts/${started.attemptId}`).set('Authorization', bearer(student)).expect(200)).body;
  const payload = JSON.stringify(attempt);
  assert.ok(!payload.includes('correctIndex'));
  assert.ok(!payload.includes('explanation'));
  assert.ok(payload.includes(question.text));
  const optionId = attempt.questions[0].options.find(option => option.text === '30').id;
  await request(app).post(`/api/attempts/${started.attemptId}/submit`).set('Authorization', bearer(student)).send({ answers: [{ questionId: saved.id, optionId }] }).expect(200);
  const graded = (await request(app).get(`/api/attempts/${started.attemptId}/result`).set('Authorization', bearer(student)).expect(200)).body;
  assert.equal(graded.score, 2);
  assert.equal(graded.correct, 1);
});

test('production seed requires a strong initial password and preserves it on retries', async () => {
  const email = 'production-admin@example.edu';
  const env = { ...process.env, NODE_ENV: 'production', ADMIN_EMAIL: email, ADMIN_PASSWORD: '' };
  assert.throws(() => execFileSync(process.execPath, ['prisma/seed.js'], { cwd: root, env, stdio: 'pipe' }));
  assert.equal(await db.user.findUnique({ where: { email } }), null);
  env.ADMIN_PASSWORD = 'A-strong-production-password-123';
  execFileSync(process.execPath, ['prisma/seed.js'], { cwd: root, env, stdio: 'pipe' });
  const original = await db.user.findUnique({ where: { email } });
  assert.equal(original.role, 'admin');
  const { default: bcrypt } = await import('bcrypt');
  assert.equal(await bcrypt.compare(env.ADMIN_PASSWORD, original.passwordHash), true);
  env.ADMIN_PASSWORD = 'A-different-production-password-123';
  execFileSync(process.execPath, ['prisma/seed.js'], { cwd: root, env, stdio: 'pipe' });
  assert.equal((await db.user.findUnique({ where: { email } })).passwordHash, original.passwordHash);
});

test('feedback is private, validates input, and updates one response per completed practice attempt', async () => {
  const path = `/api/attempts/${result.id}/feedback`;
  await request(app).get(path).expect(401);
  await request(app).get(path).set('Authorization', bearer(other)).expect(404);
  await request(app).put(path).set('Authorization', bearer(other)).send({ rating: 5 }).expect(404);
  const initial = await request(app).get(path).set('Authorization', bearer(student)).expect(200);
  assert.equal(initial.body.feedback, null);
  for (const invalid of [{ rating: 0 }, { rating: 6 }, { rating: 2.5 }, { rating: '5' }, { rating: 4, suggestions: 'x'.repeat(2001) }, { rating: 4, userId: other.user.id }]) {
    await request(app).put(path).set('Authorization', bearer(student)).send(invalid).expect(400);
  }
  const response = await request(app).put(path).set('Authorization', bearer(student)).send({ rating: 4, experience: ' Clear questions. ', suggestions: 'More time.' }).expect(200);
  assert.equal(response.body.feedback.experience, 'Clear questions.');
  const changed = await request(app).put(path).set('Authorization', bearer(student)).send({ rating: 5, experience: 'Good', suggestions: 'Keep it up.' }).expect(200);
  assert.equal(changed.body.feedback.id, response.body.feedback.id);
  assert.equal(await db.testFeedback.count({ where: { attemptId: result.id } }), 1);
  assert.equal((await db.attempt.findUnique({ where: { id: result.id } })).score, result.score);
  await request(app).get('/api/admin/feedback').set('Authorization', bearer(student)).expect(403);
  const listing = await request(app).get('/api/admin/feedback?rating=5').set('Authorization', bearer(admin)).expect(200);
  assert.equal(listing.body.count, 1);
  assert.equal(listing.body.averageRating, 5);
  assert.equal(listing.body.feedback[0].attempt.user.email, student.user.email);
  assert.ok(!JSON.stringify(listing.body).includes('passwordHash'));
  await request(app).get('/api/admin/feedback?page=0').set('Authorization', bearer(admin)).expect(400);
});

test('feedback requires submission but does not require result release', async () => {
  const assessment = await db.test.create({ data: { title: 'Feedback pending results', durationMin: 10,
    opensAt: new Date(Date.now() - 60000), closesAt: new Date(Date.now() + 3600000), createdBy: admin.user.id, showResults: 'MANUAL' } });
  const attempt = await db.attempt.create({ data: { userId: student.user.id, testId: assessment.id,
    submissionKey: randomUUID(), status: 'IN_PROGRESS', endsAt: new Date(Date.now() + 600000) } });
  const path = `/api/attempts/${attempt.id}/feedback`;
  await request(app).get(path).set('Authorization', bearer(student)).expect(409);
  await request(app).put(path).set('Authorization', bearer(student)).send({ rating: 4 }).expect(409);
  await db.attempt.update({ where: { id: attempt.id }, data: { status: 'AUTO_SUBMITTED', submittedAt: new Date() } });
  const pending = await request(app).get(`/api/attempts/${attempt.id}/result`).set('Authorization', bearer(student)).expect(200);
  assert.equal(pending.body.released, false);
  const saved = await request(app).put(path).set('Authorization', bearer(student)).send({ rating: 3, suggestions: 'More time, please.' }).expect(200);
  assert.ok(!JSON.stringify(saved.body).includes('score'));
  const listing = await request(app).get(`/api/admin/feedback?testId=${assessment.id}`).set('Authorization', bearer(admin)).expect(200);
  assert.equal(listing.body.count, 1);
  assert.equal(listing.body.feedback[0].attempt.test.title, assessment.title);
});

test('a 100-question document defaults to 25 per attendee, shuffled and balanced', async () => {
  const topic = await db.topic.findFirst({ where: { category: 'Quantitative' } });
  const document = Object.entries({ Easy: 30, Medium: 40, High: 30 }).map(([level, count]) => `${level}\n` +
    Array.from({ length: count }, (_, index) => `${index + 1}. ${level} pool ${index + 1}?\nA) A\nB) B\nC) C\nD) D\nAnswer: B`).join('\n')).join('\n');
  const extracted = await request(app).post('/api/admin/question-import/extract?fileName=balanced.txt')
    .set('Authorization', bearer(admin)).type('application/octet-stream').send(Buffer.from(document)).expect(200);
  const imported = await request(app).post('/api/admin/question-import/save').set('Authorization', bearer(admin)).send({ questions: extracted.body.questions.map(row => ({
    category: topic.category, topicId: topic.id, text: row.text, option1: row.options[0], option2: row.options[1], option3: row.options[2], option4: row.options[3],
    correctIndex: row.correctIndex, difficulty: row.difficulty, explanation: row.explanation,
  })) }).expect(201);
  const records = imported.body.questions;
  assert.equal(records.length, 100);
  const payload = { title: 'Balanced subset test', durationMin: 20, questionsPerStudent: null,
    opensAt: new Date(Date.now() - 60000).toISOString(), closesAt: new Date(Date.now() + 3600000).toISOString(), questions: records.map(q => ({ questionId: q.id, marks: 1 })) };
  const uneven = await request(app).post('/api/admin/tests').set('Authorization', bearer(admin)).send({ ...payload, questionsPerStudent: 7 }).expect(400);
  assert.match(uneven.body.error, /multiple of 3/);
  const smallPool = ['Easy', 'Medium', 'Hard'].flatMap(level => records.filter(q => q.difficulty === level).slice(0, 3));
  const small = (await request(app).post('/api/admin/tests').set('Authorization', bearer(admin)).send({
    ...payload, questionsPerStudent: 9, questions: smallPool.map(q => ({ questionId: q.id, marks: 1 })),
  }).expect(201)).body;
  const overflow = await request(app).post(`/api/admin/tests/${small.id}/assign`).set('Authorization', bearer(admin)).send({ userIds: [student.user.id, other.user.id] }).expect(400);
  assert.match(overflow.body.error, /different question sets/);
  const assessment = (await request(app).post('/api/admin/tests').set('Authorization', bearer(admin)).send(payload).expect(201)).body;
  assert.equal(assessment.questionsPerStudent, 25);
  await request(app).post(`/api/admin/tests/${assessment.id}/assign`).set('Authorization', bearer(admin)).send({ userIds: [student.user.id, other.user.id] }).expect(200);
  const instruction = (await request(app).get(`/api/my-tests/${assessment.id}`).set('Authorization', bearer(student)).expect(200)).body;
  assert.equal(instruction.questionCount, 25); assert.equal(instruction.totalMarks, 25);
  const started = [];
  for (const who of [student, other]) {
    const first = (await request(app).post(`/api/my-tests/${assessment.id}/start`).set('Authorization', bearer(who)).send({}).expect(201)).body;
    const resume = (await request(app).post(`/api/my-tests/${assessment.id}/start`).set('Authorization', bearer(who)).send({}).expect(200)).body;
    assert.equal(resume.attemptId, first.attemptId);
    const attempt = await db.attempt.findUnique({ where: { id: first.attemptId }, include: { answers: true } });
    assert.equal(attempt.answers.length, 25); assert.equal(attempt.total, 25);
    const levels = ['Easy', 'Medium', 'Hard'];
    const counts = levels.map(level => attempt.answers.filter(a => JSON.parse(a.questionSnapshot).difficulty === level).length);
    assert.deepEqual(counts, who === student ? [9, 8, 8] : [8, 9, 8]);
    const before = attempt.questionOrder;
    await request(app).post(`/api/my-tests/${assessment.id}/start`).set('Authorization', bearer(who)).send({}).expect(200);
    assert.equal((await db.attempt.findUnique({ where: { id: first.attemptId } })).questionOrder, before);
    started.push(attempt);
  }
  assert.notDeepEqual(started[0].answers.map(a => a.questionId).sort(), started[1].answers.map(a => a.questionId).sort());
  const id = started[0].id;
  const selected = (await request(app).get(`/api/attempts/${id}`).set('Authorization', bearer(student)).expect(200)).body.questions;
  assert.equal(selected.length, 25);
  const selectedIds = selected.map(q => q.id);
  assert.deepEqual(selectedIds, JSON.parse(started[0].questionOrder).map(q => q.questionId));
  assert.notDeepEqual(selectedIds, records.filter(q => selectedIds.includes(q.id)).map(q => q.id));
  assert.ok(!JSON.stringify(selected).includes('correctIndex'));
  const foreign = records.find(row => !selected.some(q => q.id === row.id));
  await request(app).patch(`/api/attempts/${id}/answers`).set('Authorization', bearer(student)).send({ questionId: foreign.id, optionId: selected[0].options[0].id }).expect(400);
  await request(app).post(`/api/attempts/${id}/submit`).set('Authorization', bearer(student)).send({ answers: selected.map(q => ({ questionId: q.id, optionId: q.options.find(o => o.text === 'B').id })) }).expect(200);
  const graded = (await request(app).get(`/api/attempts/${id}/result`).set('Authorization', bearer(student)).expect(200)).body;
  assert.equal(graded.score, 25); assert.equal(graded.correct, 25); assert.equal(graded.total, 25);
  await request(app).put(`/api/admin/tests/${assessment.id}`).set('Authorization', bearer(admin)).send({ questionsPerStudent: 3 }).expect(409);
});

test('roster uploads validate CSV, XLS and XLSX and preserve existing user history and registered credentials', async () => {
  const legacy = await db.user.create({ data: { name: 'Former sign-up', email: 'legacy@example.edu', passwordHash: 'previous-hash' } });
  const historical = await db.attempt.create({ data: { userId: legacy.id, submissionKey: randomUUID() } });
  const heading = 'Admission No,Student Name,Class/Course,Phone,Email,Extra';
  const csv = `${heading}\n 0007 , New Student , CS A , 0123 ,legacy@example.edu,ignored\n\nA-1,Duplicate 1,,,,\n a-1 ,Duplicate 2,,,,\nX-2,Invalid Contact,,,bad-email,`;
  await uploadRoster(csv, 'students.csv', student).expect(403);
  await request(app).get(rosterPath).set('Authorization', bearer(student)).expect(403);
  const imported = (await uploadRoster(csv).expect(200)).body;
  assert.equal(imported.added, 1);
  assert.equal(imported.skipped, 4);
  assert.equal(imported.issues.filter(item => /Duplicate/.test(item.message)).length, 2);
  assert.deepEqual([imported.preview[0].admissionNo, imported.preview[0].phone], ['0007', '0123']);
  const row = await db.student.findUnique({ where: { admissionNo: '0007' } });
  assert.equal(row.userId, legacy.id);
  assert.equal(row.passwordHash, null);

  const check = number => request(app).post('/api/auth/registration/check').send({ admissionNo: number });
  assert.equal((await check('missing').expect(404)).body.error, 'Admission number not found. Please contact the administration.');
  await createPassword('missing').expect(404);
  await check(' 0007 ').expect(200);
  await createPassword('0007', 'short').expect(400);
  await request(app).post('/api/auth/registration/complete').send({ admissionNo: '0007', password: 'Student@123', confirmPassword: 'Different123' }).expect(400);
  const signedIn = (await createPassword(' 0007 ').expect(201)).body;
  assert.equal(signedIn.user.id, legacy.id);
  assert.equal(signedIn.user.passwordHash, undefined);
  assert.equal((await check('0007').expect(409)).body.error, 'This admission number is already registered. Please sign in.');
  const registered = await db.student.findUnique({ where: { id: row.id } });
  assert.match(registered.passwordHash, /^\$2[ab]\$/);
  assert.ok(registered.registeredAt && registered.lastLoginAt);

  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([
    ['Admn No', 'Name', 'Class/Course', 'Mobile', 'Email'],
    ['0007', 'New Student', 'CS B', '00456', 'legacy@example.edu'], ['EN-8', '=Plain text', '', '', ''],
  ]), 'Roster');
  const excel = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
  const updated = (await uploadRoster(excel, 'students.xlsx').expect(200)).body;
  assert.deepEqual([updated.added, updated.updated, updated.skipped], [1, 1, 0]);
  const legacyExcel = XLSX.write(book, { type: 'buffer', bookType: 'biff8' });
  const same = (await uploadRoster(legacyExcel, 'students.xls').expect(200)).body;
  assert.deepEqual([same.added, same.updated, same.skipped], [0, 0, 2]);
  const partial = (await uploadRoster('Admission No,Student Name\n0007,Updated Name').expect(200)).body;
  assert.equal(partial.updated, 1);
  const afterUpload = await db.student.findUnique({ where: { id: row.id } });
  assert.equal(afterUpload.passwordHash, registered.passwordHash);
  assert.equal(afterUpload.phone, '00456');
  assert.equal(afterUpload.email, 'legacy@example.edu');
  assert.equal(afterUpload.registeredAt.getTime(), registered.registeredAt.getTime());
  assert.equal((await db.attempt.findUnique({ where: { id: historical.id } })).userId, legacy.id);

  const adminHeaders = { Authorization: bearer(admin) };
  const listed = (await request(app).get(`${rosterPath}?status=registered&search=0007`).set(adminHeaders).expect(200)).body;
  assert.equal(listed.count, 1);
  assert.ok(listed.students[0].lastLoginAt);
  assert.doesNotMatch(JSON.stringify(listed), /passwordHash|resetTokenHash/);
  const downloaded = await request(app).get(`${rosterPath}/export?status=unregistered`).set(adminHeaders).buffer(true).parse((response, done) => {
    const chunks = [];
    response.on('data', chunk => chunks.push(chunk));
    response.on('end', () => done(null, Buffer.concat(chunks)));
  }).expect(200);
  const exported = XLSX.read(downloaded.body, { type: 'buffer' }).Sheets.Students;
  assert.equal(exported.B2.v, '=Plain text');
  assert.equal(exported.B2.f, undefined);
});

test('students can request admin resets and admin disable/delete revokes access', async () => {
  const row = await db.student.findUnique({ where: { admissionNo: '0007' } });
  const loginAsStudent = (password, admissionNo = ' 0007 ') => request(app).post('/api/auth/login').send({ admissionNo, password });
  const original = (await loginAsStudent('Student@123').expect(200)).body;
  const requestReset = number => request(app).post('/api/auth/password/request').send({ admissionNo: number }).expect(202);
  assert.deepEqual((await requestReset('0007')).body, (await requestReset('missing')).body);
  assert.ok((await db.student.findUnique({ where: { id: row.id } })).resetRequestedAt);
  const path = `${rosterPath}/${row.id}`;
  await request(app).post(`${path}/reset`).set('Authorization', bearer(original)).expect(403);
  const link = (await request(app).post(`${path}/reset`).set('Authorization', bearer(admin)).expect(200)).body.path;
  const token = link.split('#')[1];
  const reset = (token, password) => request(app).post('/api/auth/password/reset').send({ token, password, confirmPassword: password });
  const stored = await db.student.findUnique({ where: { id: row.id } });
  assert.match(stored.resetTokenHash, /^[0-9a-f]{64}$/);
  assert.notEqual(stored.resetTokenHash, token);
  await request(app).get('/api/auth/me').set('Authorization', bearer(original)).expect(401);
  assert.equal((await loginAsStudent('Student@123').expect(401)).body.error, 'Invalid admission number or password');
  await db.student.update({ where: { id: row.id }, data: { resetExpiresAt: new Date(0) } });
  await reset(token, 'NewPassword123').expect(400);
  const fresh = (await request(app).post(`${path}/reset`).set('Authorization', bearer(admin)).expect(200)).body.path.split('#')[1];
  const recovered = (await reset(fresh, 'NewPassword123').expect(200)).body;
  await reset(fresh, 'AnotherPassword123').expect(400);
  await request(app).get('/api/auth/me').set('Authorization', bearer(recovered)).expect(200);
  await request(app).patch(path).set('Authorization', bearer(admin)).send({ disabled: true }).expect(200);
  await request(app).get('/api/auth/me').set('Authorization', bearer(recovered)).expect(401);
  await loginAsStudent('NewPassword123').expect(401);
  await request(app).patch(path).set('Authorization', bearer(admin)).send({ disabled: false }).expect(200);
  const enabled = (await loginAsStudent('NewPassword123').expect(200)).body;
  await request(app).delete(path).set('Authorization', bearer(admin)).expect(204);
  await request(app).get('/api/auth/me').set('Authorization', bearer(enabled)).expect(401);
  assert.equal(await db.student.findUnique({ where: { id: row.id } }), null);
  assert.equal(await db.attempt.count({ where: { userId: row.userId } }), 1);
  const simultaneous = await Promise.all([createPassword('en-8'), createPassword(' EN-8 ', 'AnotherPassword123')]);
  assert.deepEqual(simultaneous.map(response => response.status).sort(), [201, 409]);
  for (let index = 0; index < 8; index++) await loginAsStudent('Incorrect123', 'Lock-900').expect(401);
  await loginAsStudent('Incorrect123', '  lock-900 ').expect(429);
});

test('a class on one network can check its admission numbers together', async () => {
  const accounts = Array.from({ length: 61 }, (_, index) => ({ id: randomUUID(), name: `Class student ${index}`,
    email: `class-${index}@example.edu`, passwordHash: '' }));
  await db.user.createMany({ data: accounts });
  await db.student.createMany({ data: accounts.map((account, index) => ({ userId: account.id, name: account.name, admissionNo: `CLASS-${index}` })) });
  await Promise.all(accounts.map((_, index) => request(app).post('/api/auth/registration/check').send({ admissionNo: `CLASS-${index}` }).expect(200)));
});
