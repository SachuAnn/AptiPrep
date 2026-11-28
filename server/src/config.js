import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)), quiet: true });
if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith('replace-')) {
  throw new Error('Set JWT_SECRET to a random secret of at least 32 characters in the root .env.');
}
export const config = {
  secret: process.env.JWT_SECRET,
  port: Number(process.env.PORT || 4000),
  host: process.env.HOST || '127.0.0.1',
  trustProxy: process.env.TRUST_PROXY || false,
  origins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map(s => s.trim()),
};
export const CATEGORIES = ['Quantitative', 'Logical', 'Verbal', 'Data Interpretation', 'CS Fundamentals'];
