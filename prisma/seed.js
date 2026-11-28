import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { topics, questions } from './data.js';

const db = new PrismaClient();
try {
  const adminEmail = process.env.ADMIN_EMAIL || 'admin@aptiprep.com';
  const existingAdmin = await db.user.findUnique({ where: { email: adminEmail } });
  const adminPassword = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === 'production' ? '' : 'Admin@123');
  const invalidPassword = !adminPassword || Buffer.byteLength(adminPassword, 'utf8') > 72 ||
    (process.env.NODE_ENV === 'production' && adminPassword.length < 12);
  if (!existingAdmin && invalidPassword) {
    throw new Error('Set ADMIN_PASSWORD to a password of at least 12 characters and at most 72 UTF-8 bytes for the first production seed.');
  }
  if (existingAdmin && existingAdmin.role !== 'admin') throw new Error('ADMIN_EMAIL belongs to a student; choose a different administrator email.');
  for (const topic of topics) await db.topic.upsert({ where: { id: topic.id }, create: topic, update: {} });
  for (const question of questions) await db.question.upsert({ where: { id: question.id }, create: question, update: {} });
  // Re-running the seed preserves existing passwords and admin edits.
  if (!existingAdmin) await db.user.create({
    data: {
      name: 'AptiPrep Admin',
      email: adminEmail,
      passwordHash: await bcrypt.hash(adminPassword, 12),
      role: 'admin',
      college: 'AptiPrep',
    },
  });

  console.log('Seeded the study topics, question bank, and admin account.');
} finally {
  await db.$disconnect();
}
