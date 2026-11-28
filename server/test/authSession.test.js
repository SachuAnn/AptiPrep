import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAuthSession } from '../../client/src/authSession.js';

function storage() {
  const entries = new Map();
  return () => ({
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
  });
}

test('another tab can sign in as a student without switching the admin tab’s request token', () => {
  const shared = storage();
  const adminStorage = storage();
  const adminTab = createAuthSession(adminStorage, shared);
  const studentTab = createAuthSession(storage(), shared);
  const admin = { token: 'admin', user: { role: 'admin' } };
  const student = { token: 'student', user: { role: 'student' } };

  adminTab.set(admin);
  assert.deepEqual(studentTab.get(), admin);
  studentTab.clear();
  studentTab.set(student);
  assert.deepEqual(adminTab.get(), admin);
  const reloadedAdminTab = createAuthSession(adminStorage, shared);
  assert.deepEqual(reloadedAdminTab.get(), admin);

  reloadedAdminTab.clear();
  assert.equal(createAuthSession(adminStorage, shared).get(), null);
  assert.deepEqual(createAuthSession(storage(), shared).get(), student);
});
