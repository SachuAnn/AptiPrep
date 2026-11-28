import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { MemoryStore, rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { db } from '../db.js';
import { config } from '../config.js';
import { asyncRoute, auth, fail, userSelect } from '../middleware.js';
import { activeRosterAccount, admissionNumber, normalizeAdmission, tokenDigest } from '../studentIdentity.js';
import { testTransaction } from '../proctored.js';

export const authRoutes = Router();
authRoutes.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });

const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(72).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Use at most 72 UTF-8 bytes.');
const confirmPassword = z.string().max(72);
const admission = z.object({ admissionNo: admissionNumber }).strict();
const matchPasswords = { path: ['confirmPassword'], message: 'Passwords must match.' };
const registration = admission.extend({ password, confirmPassword }).refine(value => value.password === value.confirmPassword, matchPasswords);
const reset = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password, confirmPassword }).strict()
  .refine(value => value.password === value.confirmPassword, matchPasswords);
const login = z.union([admission.extend({ password }), z.object({ email, password }).strict()]);

const limiterOptions = { windowMs: 15 * 60000, standardHeaders: 'draft-7', legacyHeaders: false,
  message: { error: 'Too many attempts. Try again in 15 minutes.' } };
const burstLimit = rateLimit({ ...limiterOptions, limit: 300 });

function limitFailedRequests(limit) {
  const store = new MemoryStore();
  store.init(limiterOptions);
  return asyncRoute(async (req, res, next) => {
    const failures = await store.get(req.ip);
    const retryAfter = failures && Math.ceil((failures.resetTime.getTime() - Date.now()) / 1000);
    if (failures?.totalHits >= limit && retryAfter > 0) {
      return res.set('Retry-After', String(retryAfter)).status(429).json(limiterOptions.message);
    }
    // A classroom may share one IP. Count rejected requests after completion
    // so valid requests waiting on the database or hashing do not lock it out.
    res.once('finish', () => {
      if ([400, 401, 404, 409].includes(res.statusCode)) {
        store.increment(req.ip).catch(error => console.error('Could not count failed authentication request:', error.message));
      }
    });
    next();
  });
}

const lookupLimit = limitFailedRequests(35);
const loginIpLimit = limitFailedRequests(90);
function loginKey(req) {
  const { admissionNo, email: address } = req.body || {};
  if (typeof admissionNo === 'string' && admissionNo.length <= 160) return `student:${tokenDigest(normalizeAdmission(admissionNo))}`;
  if (typeof address === 'string' && address.length <= 254) return `admin:${tokenDigest(address.trim().toLowerCase())}`;
  return '';
}
const loginAccountLimit = rateLimit({ ...limiterOptions, limit: 8, skipSuccessfulRequests: true,
  skip: req => !loginKey(req), keyGenerator: loginKey });

const invalidStudentLogin = 'Invalid admission number or password';
const invalidAdminLogin = 'Incorrect email or password.';
const invalidReset = 'This reset link is invalid or expired. Ask the administration for a new link.';
const dummyHash = '$2b$12$EixZaYVK1fsbw1ZfbX3OXePaWxn96p36FPsCpk0QwKJrh.BajGEPm';

function session(user, sessionId) {
  return { user, token: jwt.sign({ sid: sessionId }, config.secret, { subject: user.id, audience: 'aptiprep-auth', expiresIn: '7d', algorithm: 'HS256' }) };
}

async function studentSession(tx, row) {
  const sessionId = randomUUID();
  const user = await tx.user.update({ where: { id: row.userId }, data: { sessionId }, select: userSelect });
  return session({ ...user, email: row.email }, sessionId);
}

function checkEnrollment(row) {
  if (!row || row.disabledAt) fail(404, 'Admission number not found. Please contact the administration.');
  if (row.isRegistered) fail(409, 'This admission number is already registered. Please sign in.');
}

authRoutes.post('/signup', (req, res) => res.status(403).json({ error: 'Use your admission number to create a password.' }));

authRoutes.post('/registration/check', burstLimit, lookupLimit, asyncRoute(async (req, res) => {
  const { admissionNo } = admission.parse(req.body);
  checkEnrollment(await db.student.findUnique({ where: { admissionNo }, select: { disabledAt: true, isRegistered: true } }));
  res.json({ eligible: true });
}));

authRoutes.post('/registration/complete', burstLimit, lookupLimit, asyncRoute(async (req, res) => {
  const data = registration.parse(req.body);
  const { admissionNo } = data;
  const student = await db.student.findUnique({ where: { admissionNo }, select: { id: true, isRegistered: true, disabledAt: true } });
  checkEnrollment(student);
  const passwordHash = await bcrypt.hash(data.password, 12);
  const saved = await testTransaction(async tx => {
    const now = new Date();
    const count = await tx.student.updateMany({ where: { id: student.id, admissionNo, isRegistered: false, disabledAt: null },
      data: { passwordHash, isRegistered: true, registeredAt: now, lastLoginAt: now } });
    if (!count.count) {
      checkEnrollment(await tx.student.findUnique({ where: { id: student.id } }));
      fail(409, 'Try checking your admission number again.');
    }
    const row = await tx.student.findUnique({ where: { id: student.id }, select: { userId: true, email: true } });
    return studentSession(tx, row);
  });
  res.status(201).json(saved);
}));

authRoutes.post('/login', burstLimit, loginIpLimit, loginAccountLimit, asyncRoute(async (req, res) => {
  const parsed = login.safeParse(req.body);
  if (!parsed.success) fail(401, req.body?.email ? invalidAdminLogin : invalidStudentLogin);
  const data = parsed.data;
  if ('email' in data) {
    const user = await db.user.findFirst({ where: { email: data.email, role: 'admin' } });
    if (!await bcrypt.compare(data.password, user?.passwordHash || dummyHash) || !user) fail(401, invalidAdminLogin);
    const sessionId = randomUUID();
    const updated = await db.user.update({ where: { id: user.id }, data: { sessionId }, select: userSelect });
    return res.json(session(updated, sessionId));
  }

  const student = await db.student.findFirst({ where: { admissionNo: data.admissionNo, ...activeRosterAccount },
    select: { id: true, passwordHash: true } });
  if (!await bcrypt.compare(data.password, student?.passwordHash || dummyHash) || !student?.passwordHash) fail(401, invalidStudentLogin);
  const signedIn = await testTransaction(async tx => {
    const updated = await tx.student.updateMany({ where: { id: student.id, ...activeRosterAccount, passwordHash: student.passwordHash },
      data: { lastLoginAt: new Date() } });
    if (!updated.count) fail(401, invalidStudentLogin);
    const row = await tx.student.findUnique({ where: { id: student.id }, select: { userId: true, email: true } });
    return studentSession(tx, row);
  });
  res.json(signedIn);
}));

const resetLimit = rateLimit({ ...limiterOptions, limit: 20 });
authRoutes.post('/password/request', burstLimit, resetLimit, asyncRoute(async (req, res) => {
  const { admissionNo } = admission.parse(req.body);
  await db.student.updateMany({ where: { admissionNo, isRegistered: true, disabledAt: null, resetRequestedAt: null },
    data: { resetRequestedAt: new Date() } });
  res.status(202).json({ message: 'If the account is eligible, the administration can review your request and give you a reset link.' });
}));

authRoutes.post('/password/reset', burstLimit, resetLimit, asyncRoute(async (req, res) => {
  const data = reset.parse(req.body);
  const resetTokenHash = tokenDigest(data.token);
  const eligibility = { resetTokenHash, resetRequired: true, isRegistered: true, disabledAt: null };
  const student = await db.student.findFirst({ where: { ...eligibility, resetExpiresAt: { gt: new Date() } }, select: { id: true } });
  if (!student) fail(400, invalidReset);
  const passwordHash = await bcrypt.hash(data.password, 12);
  const changed = await testTransaction(async tx => {
    const now = new Date();
    const updated = await tx.student.updateMany({ where: { id: student.id, ...eligibility, resetExpiresAt: { gt: now } },
      data: { passwordHash, resetTokenHash: null, resetExpiresAt: null, resetRequestedAt: null, resetRequired: false, lastLoginAt: now } });
    if (!updated.count) fail(400, invalidReset);
    const row = await tx.student.findUnique({ where: { id: student.id }, select: { userId: true, email: true } });
    return studentSession(tx, row);
  });
  res.json(changed);
}));

authRoutes.get('/me', auth, (req, res) => res.json(req.user));
