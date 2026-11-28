import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseQuestionText } from '../src/questionDocument.js';
import { questionText } from './fixtures/questionDocuments.js';

test('MCQ extraction preserves four options, answer and explanation', () => {
  const [question] = parseQuestionText(questionText);
  assert.equal(question.text, 'What is 20% of 150?');
  assert.deepEqual(question.options, ['20', '25', '30', '35']);
  assert.equal(question.correctIndex, 2);
  assert.equal(question.explanation, 'Multiply 150 by 0.2.');
});

test('MCQ extraction supports inline options and a separate answer key', () => {
  const rows = parseQuestionText('Q1: First?\nA) One B) Two C) Three D) Four\nQuestion 2. Second?\n(A) Alpha\n(B) Beta\n(C) Gamma\n(D) Delta\nAnswer key\n1. B 2: D');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].correctIndex, 1);
  assert.equal(rows[1].correctIndex, 3);
  assert.deepEqual(rows[0].options, ['One', 'Two', 'Three', 'Four']);
});

test('missing options and answers remain missing, never guessed', () => {
  const [row] = parseQuestionText('1. Review me?\nA) One\nB) Two');
  assert.deepEqual(row.options, ['One', 'Two', '', '']);
  assert.equal(row.correctIndex, null);
  assert.deepEqual(parseQuestionText('A chapter of syllabus notes.'), []);
});

test('wrapped option and explanation lines stay attached to their question', () => {
  const [row] = parseQuestionText('1. Choose?\nA) First line\ncontinued\nB) Two\nC) Three\nD) Four\nAnswer: (A)\nSolution: Explained\nin more detail.');
  assert.equal(row.options[0], 'First line\ncontinued');
  assert.equal(row.correctIndex, 0);
  assert.equal(row.explanation, 'Explained\nin more detail.');
});

test('table-style answer keys and worked solutions stay separate from question content', () => {
  const rows = parseQuestionText('1. What is 15% of 240?\n(A) 42 (B) 36 (C) 32 (D) 40\nQuantitative Aptitude | Page 2\nSection B: Medium\n2. Next question?\nA) One B) Two C) Three D) Four\nAnswer Key\n1 B 2 D\nWorked Solutions\nEasy\n1. (B) 36 - 0.15 x 240 = 36; 100 = 1 x 100\n2. (D) Four - explanation\ncontinues here.');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].correctIndex, 1);
  assert.equal(rows[1].correctIndex, 3);
  assert.deepEqual(rows[0].options, ['42', '36', '32', '40']);
  assert.match(rows[0].explanation, /0.15 x 240/);
  assert.match(rows[1].explanation, /continues here/);
});

test('100-question PDF layout handles numeric line wraps, page headers and answer tables', () => {
  const questions = Array.from({ length: 100 }, (_, i) => `${i + 1}. ${i === 77 ? 'Interest is Rs.\n540. Amount at 8%?' : i === 82 ? 'Average is\n52. Find the sixth number?' : `Question ${i + 1}?`}\n(A) First (B) Second (C) Third (D) Fourth\n${i % 10 === 9 ? 'Quantitative Aptitude | Page 2\n-- 2 of 13 --\n' : ''}`).join('\n');
  const keys = Array.from({ length: 10 }, (_, i) => Array.from({ length: 10 }, (_, j) => `${i + j * 10 + 1} B`).join(' ')).join('\n');
  const rows = parseQuestionText(`${questions}\nAnswer Key\n${keys}\nWorked Solutions\n1. (B) Second - calculation 100 = 1 x 100`);
  assert.equal(rows.length, 100);
  assert.ok(rows.every((row, i) => row.sourceNumber === i + 1 && row.correctIndex === 1));
  assert.ok(rows.every(row => row.options.every(option => option && !option.includes('Page'))));
  assert.match(rows[77].text, /540\. Amount/);
  assert.match(rows[82].text, /52\. Find/);
});

test('conflicting answer key and solution require explicit admin review', () => {
  const [row] = parseQuestionText('1. Choose?\nA) One B) Two C) Three D) Four\nAnswer Key\n1 B\nWorked Solutions\n1. (C) Three - explanation');
  assert.equal(row.correctIndex, null);
  assert.match(row.warnings[0], /disagree/);
});

test('document difficulty section headings are preserved for the review form', () => {
  const rows = parseQuestionText('Section A: Easy\n1. First?\nA) One B) Two C) Three D) Four\nSection B: Medium\n2. Second?\nA) One B) Two C) Three D) Four\nSection C: Hard\n3. Third?\nA) One B) Two C) Three D) Four');
  assert.deepEqual(rows.map(row => row.difficulty), ['Easy', 'Medium', 'Hard']);
});

test('High means Hard and repeated question numbers use their section answer key', () => {
  const options = 'A) One B) Two C) Three D) Four';
  const rows = parseQuestionText(`Easy Questions\n1. First?\n${options}\nPart 2 - Medium Difficulty\n1. Second?\n${options}\nSection C: High\n1. Third?\n${options}\nAnswer key\nEasy\n1. A\nMedium\n1. B\nHigh\n1. D`);
  assert.deepEqual(rows.map(row => [row.difficulty, row.correctIndex]), [['Easy', 0], ['Medium', 1], ['Hard', 3]]);
  const ambiguous = parseQuestionText(`Easy\n1. First?\n${options}\nHigh\n1. Second?\n${options}\nAnswer key\n1. C`);
  assert.deepEqual(ambiguous.map(row => row.correctIndex), [null, null]);
});

test('initials and sentence breaks in PDF question text stay inside the prompt', () => {
  const rows = parseQuestionText('1. A is twice as efficient as B. Together they take 12 days.\n(A) 12 (B) 18 (C) 24 (D) 30\nAnswer: B\n2. Second? A. One B. Two C. Three D. Four\nAnswer: D');
  assert.equal(rows[0].text, 'A is twice as efficient as B. Together they take 12 days.');
  assert.deepEqual(rows[0].warnings, []);
  assert.deepEqual(rows[1].options, ['One', 'Two', 'Three', 'Four']);
});
