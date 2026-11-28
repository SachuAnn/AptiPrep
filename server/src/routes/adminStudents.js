import express, { Router } from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db.js';
import { admin, asyncRoute, auth, fail } from '../middleware.js';
import { exportStudentFile, parseStudentFile } from '../studentSpreadsheet.js';
import { tokenDigest } from '../studentIdentity.js';
import { testTransaction } from '../proctored.js';

export const adminStudentRoutes = Router();
adminStudentRoutes.use(auth, admin);
adminStudentRoutes.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const studentSelect = {
  id: true, admissionNo: true, name: true, className: true, phone: true, email: true, isRegistered: true,
  registeredAt: true, lastLoginAt: true, disabledAt: true, resetRequired: true, resetRequestedAt: true,
  user: { select: { id: true, email: true, batch: { select: { name: true } } } },
};
const filters = z.object({ search: z.string().trim().max(160).default(''),
  status: z.enum(['all', 'registered', 'unregistered']).default('all'), batch: z.string().max(100).default('') });
const studentId = z.string().min(1).max(100);
const pageSize = 30;

function studentFilter({ search, status, batch }) {
  return {
    ...(status !== 'all' && { isRegistered: status === 'registered' }),
    ...(batch && { user: { batchId: batch === 'unassigned' ? null : batch } }),
    ...(search && { OR: ['admissionNo', 'name', 'className', 'phone', 'email'].map(field => ({ [field]: { contains: search } })) }),
  };
}

adminStudentRoutes.get('/', asyncRoute(async (req, res) => {
  const query = filters.extend({ page: z.coerce.number().int().min(1).max(10000).default(1) }).strict().parse(req.query);
  const where = studentFilter(query);
  const [count, students, batches] = await db.$transaction([
    db.student.count({ where }), db.student.findMany({ where, select: studentSelect, orderBy: { admissionNo: 'asc' },
      skip: (query.page - 1) * pageSize, take: pageSize }),
    db.batch.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  ]);
  res.json({ students, batches, count, pages: Math.max(1, Math.ceil(count / pageSize)) });
}));

adminStudentRoutes.get('/export', asyncRoute(async (req, res) => {
  const students = await db.student.findMany({ where: studentFilter(filters.strict().parse(req.query)),
    select: studentSelect, orderBy: { admissionNo: 'asc' } });
  res.attachment('aptiprep-students.xlsx').type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(exportStudentFile(students));
}));

const uploadLimit = rateLimit({ windowMs: 60000, limit: 5, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: req => req.user.id, message: { error: 'Too many uploads. Try again in one minute.' } });
const uploadQuery = z.object({ fileName: z.string().min(1).max(180).regex(/^[^/\\\x00-\x1f\x7f]+$/) }).strict();

export async function importStudentRoster(buffer, fileName) {
  const { students, skipped, issues } = parseStudentFile(buffer, fileName);
  const result = await testTransaction(async tx => {
    const known = await tx.student.findMany({ where: { admissionNo: { in: students.map(row => row.admissionNo) } },
      select: { admissionNo: true, id: true, userId: true, name: true, className: true, phone: true, email: true } });
    const existing = new Map(known.map(row => [row.admissionNo, row]));
    const emailCounts = new Map();
    for (const row of students) if (row.email) emailCounts.set(row.email, (emailCounts.get(row.email) || 0) + 1);
    const emails = [...emailCounts.keys()];
    const previousUsers = await tx.user.findMany({ where: { email: { in: emails } },
      select: { id: true, email: true, role: true, student: { select: { id: true } } } });
    const accountByEmail = new Map(previousUsers.map(user => [user.email, user]));
    const claimedEmails = new Set((await tx.student.findMany({ where: { email: { in: emails } }, select: { email: true } })).map(row => row.email));
    const newUsers = [], newStudents = [], preview = [];
    let added = 0, updated = 0, unchanged = 0, linked = 0;

    for (const { row, admissionNo, ...profile } of students) {
      const prior = existing.get(admissionNo);
      let action;
      if (prior) {
        if (Object.keys(profile).some(key => prior[key] !== profile[key])) {
          await tx.student.update({ where: { id: prior.id }, data: profile });
          if (prior.name !== profile.name) await tx.user.update({ where: { id: prior.userId }, data: { name: profile.name } });
          updated++;
          action = 'Updated';
        } else { unchanged++; action = 'Unchanged'; }
      } else {
        const previous = accountByEmail.get(profile.email);
        const uniqueEmail = emailCounts.get(profile.email) === 1 && !claimedEmails.has(profile.email);
        let userId;
        if (uniqueEmail && previous?.role === 'student' && !previous.student) {
          // Keep the original user ID, including its tests, bookmarks, and marks.
          userId = previous.id;
          await tx.user.update({ where: { id: userId }, data: { name: profile.name, sessionId: null } });
          linked++;
        } else {
          userId = randomUUID();
          newUsers.push({ id: userId, role: 'student', name: profile.name, passwordHash: '',
            email: uniqueEmail && !previous ? profile.email : `student-${userId}@students.aptiprep.invalid` });
        }
        newStudents.push({ admissionNo, userId, ...profile });
        added++;
        action = 'Added';
      }
      if (preview.length < 20) preview.push({ row, admissionNo, ...profile, action });
    }

    if (newUsers.length) await tx.user.createMany({ data: newUsers });
    if (newStudents.length) await tx.student.createMany({ data: newStudents });
    return { added, updated, skipped: skipped + unchanged, unchanged, linked, preview };
  }, { timeout: 45000 });
  return { ...result, issues: issues.slice(0, 50), issueCount: issues.length };
}

adminStudentRoutes.post('/upload', uploadLimit, express.raw({ type: 'application/octet-stream', limit: '5mb' }), asyncRoute(async (req, res) => {
  const { fileName } = uploadQuery.parse(req.query);
  res.json(await importStudentRoster(req.body, fileName));
}));

adminStudentRoutes.post('/:id/reset', asyncRoute(async (req, res) => {
  const id = studentId.parse(req.params.id);
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 30 * 60000);
  await testTransaction(async tx => {
    const row = await tx.student.findUnique({ where: { id }, select: { userId: true, isRegistered: true, disabledAt: true } });
    if (!row) fail(404, 'Student not found.');
    if (!row.isRegistered || row.disabledAt) fail(409, 'Only enabled, registered students can reset their password.');
    await tx.student.update({ where: { id }, data: { resetRequired: true, resetRequestedAt: null,
      resetTokenHash: tokenDigest(token), resetExpiresAt: expiresAt } });
    await tx.user.update({ where: { id: row.userId }, data: { sessionId: null } });
  });
  res.set('Cache-Control', 'no-store').json({ path: `/reset-password#${token}`, expiresAt });
}));

adminStudentRoutes.patch('/:id', asyncRoute(async (req, res) => {
  const id = studentId.parse(req.params.id);
  const { disabled } = z.object({ disabled: z.boolean() }).strict().parse(req.body);
  const student = await testTransaction(async tx => {
    const row = await tx.student.update({ where: { id }, select: studentSelect,
      data: { disabledAt: disabled ? new Date() : null, ...(disabled && { resetTokenHash: null, resetExpiresAt: null }) } });
    if (disabled) await tx.user.update({ where: { id: row.user.id }, data: { sessionId: null } });
    return row;
  });
  res.json(student);
}));

adminStudentRoutes.delete('/:id', asyncRoute(async (req, res) => {
  const id = studentId.parse(req.params.id);
  await testTransaction(async tx => {
    const { userId } = await tx.student.delete({ where: { id }, select: { userId: true } });
    await tx.user.update({ where: { id: userId }, data: { sessionId: null } });
  });
  res.sendStatus(204);
}));
