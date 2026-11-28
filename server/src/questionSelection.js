import { shuffleArray } from './proctored.js';

export const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const signature = items => items.map(item => item.questionId).sort().join('|');

export function difficultyQuota(count, offset = 0) {
  const quota = Object.fromEntries(DIFFICULTIES.map(level => [level, Math.floor(count / 3)]));
  for (let i = 0; i < count % 3; i++) quota[DIFFICULTIES[(offset + i) % 3]]++;
  return quota;
}

export function validateQuestionPool(pool, count) {
  if (!count) return;
  if (count > pool.length) throw new Error(`Add at least ${count} questions to the test pool.`);
  const needed = Math.ceil(count / 3);
  for (const level of DIFFICULTIES) {
    if (pool.filter(item => item.question.difficulty === level).length < needed) {
      throw new Error(`Balanced selection needs at least ${needed} ${level} questions in the pool.`);
    }
  }
  if (new Set(pool.map(item => item.marks)).size !== 1) throw new Error('Use the same marks for every pool question so all attendees receive equal total marks.');
}

export function countBalancedQuestionSets(pool, count, offset) {
  const quota = difficultyQuota(count, offset);
  return DIFFICULTIES.reduce((total, level) => {
    const available = pool.filter(item => item.question.difficulty === level).length;
    let choices = 1n;
    for (let i = 1; i <= quota[level]; i++) choices = choices * BigInt(available - i + 1) / BigInt(i);
    return total * choices;
  }, 1n);
}

function* combinations(items, count, start = 0, prefix = []) {
  if (!count) { yield prefix; return; }
  for (let i = start; i <= items.length - count; i++) yield* combinations(items, count - 1, i + 1, [...prefix, items[i]]);
}

// Runs inside the existing serialized start transaction. No solutions leave the server.
export function selectQuestionSubset(pool, count, previousOrders = []) {
  if (!count) return pool; // Backward compatible: old tests still use their full pool.
  validateQuestionPool(pool, count);
  const quota = difficultyQuota(count, previousOrders.length % 3);
  const used = new Set(previousOrders.map(signature));
  const usage = new Map();
  for (const order of previousOrders) for (const item of order) usage.set(item.questionId, (usage.get(item.questionId) || 0) + 1);
  const groups = DIFFICULTIES.map(level => shuffleArray(pool.filter(item => item.question.difficulty === level))
    .sort((a, b) => (usage.get(a.questionId) || 0) - (usage.get(b.questionId) || 0)));
  const initial = groups.flatMap((group, i) => group.slice(0, quota[DIFFICULTIES[i]]));
  if (!used.has(signature(initial))) return initial;
  // Enumerate alternatives only on collision, with a bounded number of candidates:
  // at most used.size + 1 can be occupied. Never silently issue an identical set.
  for (const easy of combinations(groups[0], quota.Easy)) {
    for (const medium of combinations(groups[1], quota.Medium)) {
      for (const hard of combinations(groups[2], quota.Hard)) {
        const candidate = [...easy, ...medium, ...hard];
        if (!used.has(signature(candidate))) return candidate;
      }
    }
  }
  throw new Error('All different balanced combinations for this pool have been used. Add more questions to allow another attempt.');
}
