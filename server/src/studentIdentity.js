import { createHash } from 'node:crypto';
import { z } from 'zod';

export const normalizeAdmission = value => value.normalize('NFKC').trim().toUpperCase();
export const admissionNumber = z.string().max(160).transform(normalizeAdmission)
  .pipe(z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{0,63}$/u, 'Enter a valid admission number.'));

export const tokenDigest = value => createHash('sha256').update(value).digest('hex');

export const activeRosterAccount = { isRegistered: true, disabledAt: null, resetRequired: false };
