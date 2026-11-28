import jwt from 'jsonwebtoken';
import { ZodError } from 'zod';
import { config } from './config.js';
import { db } from './db.js';

export const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export function fail(status, message) { throw Object.assign(new Error(message), { status }); }
export const userSelect = { id: true, name: true, email: true, role: true, college: true, batchId: true };
export const auth = asyncRoute(async (req, res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
  if (!token) fail(401, 'Please sign in to continue.');
  let payload;
  try { payload = jwt.verify(token, config.secret, { algorithms: ['HS256'], audience: 'aptiprep-auth' }); }
  catch { fail(401, 'Your session has expired. Please sign in again.'); }
  const row = await db.user.findUnique({ where: { id: payload.sub }, select: {
    ...userSelect, sessionId: true,
    student: { select: { isRegistered: true, disabledAt: true, resetRequired: true, email: true } },
  } });
  if (!row) fail(401, 'Your account could not be found.');
  if (row.role === 'student' && (!row.student?.isRegistered || row.student.disabledAt || row.student.resetRequired)) {
    fail(401, 'Your student account is unavailable. Please contact the administration.');
  }
  if (!row.sessionId || row.sessionId !== payload.sid) {
    fail(401, 'You signed in on another device. Only one active session is allowed.');
  }
  const { sessionId, student, ...safeUser } = row;
  req.user = student ? { ...safeUser, email: student.email } : safeUser;
  next();
});
export function admin(req, res, next) {
  if (req.user.role !== 'admin') return next(Object.assign(new Error('Admin access required.'), { status: 403 }));
  next();
}
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  if (error instanceof ZodError) return res.status(400).json({ error: error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') });
  if (error.code === 'P2002') return res.status(409).json({ error: 'This record already exists.' });
  if (['P2025', 'P2003'].includes(error.code)) return res.status(404).json({ error: 'The referenced record no longer exists.' });
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : error.message });
}
