import assert from 'node:assert/strict';
import dotenv from 'dotenv';
import { existsSync, readFileSync } from 'node:fs';

dotenv.config({ path: '/etc/aptiprep.env', quiet: true });
const base = `http://${process.env.HOST}:${process.env.PORT}/api`;
const health = await fetch(`${base}/health`);
assert.equal(health.status, 200);
const login = await fetch(`${base}/auth/login`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }),
});
assert.equal(login.status, 200);
const session = await login.json();
assert.equal(session.user.role, 'admin');
const headers = { Authorization: `Bearer ${session.token}` };
const bank = await fetch(`${base}/questions?admin=true`, { headers });
assert.equal(bank.status, 200);
const questions = (await bank.json()).questions;
assert.ok(questions.length >= 30);
const sample = '1. Deployment check?\nA) One\nB) Two\nC) Three\nD) Four\nAnswer: B';
const parsed = await fetch(`${base}/admin/question-import/extract?fileName=check.txt`, {
  method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream' }, body: sample,
});
assert.equal(parsed.status, 200);
assert.equal((await parsed.json()).questions[0].correctIndex, 1);
const pdfFixture = '/home/ubuntu/qa-bank.pdf';
if (existsSync(pdfFixture)) {
  const pdf = await fetch(`${base}/admin/question-import/extract?fileName=check.pdf`, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/octet-stream' }, body: readFileSync(pdfFixture),
  });
  assert.equal(pdf.status, 200);
  const rows = (await pdf.json()).questions;
  assert.equal(rows.length, 1);
  assert.equal(rows[0].correctIndex, 2);
  console.log('Production PDF extraction passed.');
}
console.log('Production API checks passed: health, admin authentication, question bank and document import. No sample records were saved.');
