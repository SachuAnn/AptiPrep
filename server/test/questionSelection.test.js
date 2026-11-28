import { test } from 'node:test';
import assert from 'node:assert/strict';
import { difficultyQuota, selectQuestionSubset } from '../src/questionSelection.js';

const pool = Array.from({ length: 100 }, (_, i) => ({ questionId: `q-${i}`, marks: 1,
  question: { difficulty: i < 34 ? 'Easy' : i < 67 ? 'Medium' : 'Hard' } }));
const signature = selected => selected.map(q => q.questionId).sort().join('|');

test('60 attendees each receive 25 distinct balanced questions from a 100-question pool', () => {
  const prior = [];
  for (let i = 0; i < 60; i++) {
    const selected = selectQuestionSubset(pool, 25, prior);
    assert.equal(selected.length, 25);
    assert.equal(new Set(selected.map(q => q.questionId)).size, 25);
    const counts = Object.fromEntries(['Easy', 'Medium', 'Hard'].map(level => [level, selected.filter(q => q.question.difficulty === level).length]));
    assert.deepEqual(counts, difficultyQuota(25, i % 3));
    assert.ok(!prior.some(previous => signature(previous) === signature(selected)));
    prior.push(selected);
  }
  assert.equal(new Set(prior.map(signature)).size, 60);
});

test('60 attendees receive different sets with exactly eight questions per difficulty', () => {
  const prior = [];
  const used = new Set();
  for (let i = 0; i < 60; i++) {
    const selected = selectQuestionSubset(pool, 24, prior);
    for (const level of ['Easy', 'Medium', 'Hard']) assert.equal(selected.filter(q => q.question.difficulty === level).length, 8);
    assert.ok(!used.has(signature(selected)));
    used.add(signature(selected));
    prior.push(selected);
  }
});

test('invalid or exhausted pools fail explicitly', () => {
  assert.equal(selectQuestionSubset(pool, null), pool);
  assert.throws(() => selectQuestionSubset(pool.filter(q => q.question.difficulty !== 'Hard'), 25), /Hard/);
  assert.throws(() => selectQuestionSubset(pool.map((q, i) => ({ ...q, marks: i ? 1 : 2 })), 25), /same marks/);
  const tiny = [pool[0], pool[34], pool[67]];
  assert.throws(() => selectQuestionSubset(tiny, 3, [tiny]), /combinations/);
});
