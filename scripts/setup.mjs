import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
const target = new URL('../.env', import.meta.url);
if (existsSync(target)) console.log('.env already exists; kept your settings.');
else {
  const template = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  writeFileSync(target, template.replace('replace-with-a-random-secret-at-least-32-characters', randomBytes(48).toString('hex')));
  console.log('Created .env with a random JWT secret.');
}
// Work around SQLite file creation on some Prisma 6 / Windows environments.
const database = new URL('../prisma/dev.db', import.meta.url);
if (/DATABASE_URL=["']?file:\.\/dev\.db/.test(readFileSync(target, 'utf8')) && !existsSync(database)) writeFileSync(database, '');
