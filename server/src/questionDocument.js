// Parse existing MCQs only. Missing answers stay unset for the admin to review.
export function parseQuestionText(source) {
  const normalized = source.normalize('NFKC').replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ')
    .split('\n').filter(line => !/^\s*(?:--\s*\d+\s+of\s+\d+\s*--|.+\|\s*Page\s+\d+)\s*$/i.test(line)).join('\n');
  const sections = normalized.split(/^\s*(?:#{1,6}\s*)?(answer\s*key|answers|worked\s+solutions|solutions)\s*:?\s*$/im);
  const body = sections[0];
  const answerKey = new Map();
  const solutions = new Map();
  for (let i = 1; i < sections.length; i += 2) {
    let difficulty;
    if (/solutions/i.test(sections[i])) {
      let solution;
      for (const line of sections[i + 1].split('\n').map(value => value.trim()).filter(Boolean)) {
        const level = difficultyHeading(line);
        const match = line.match(/^(\d+)\s*[.):]\s*\(([A-D])\)\s*(.*)$/i);
        if (level) {
          difficulty = level;
          solution = undefined;
        } else if (match) {
          solution = { correctIndex: answerIndex(match[2]), explanation: match[3] };
          solutions.set(questionKey(match[1], difficulty), solution);
        } else if (solution && !/^Section\b/i.test(line)) solution.explanation += `\n${line}`;
      }
    } else {
      for (const line of sections[i + 1].split('\n')) {
        const level = difficultyHeading(line);
        if (level) { difficulty = level; continue; }
        // Accept only rows made entirely of number/answer pairs. Never search
        // worked calculations for answer keys: e.g. "100 = 1" is not an answer.
        const entry = /(?:^|[\s,;])(?:Q\s*)?(\d+)(?:\s*[.):\-]\s*|\s+)\(?([A-D])\)?(?=\s|[,;.]|$)/gi;
        const matches = [...line.matchAll(entry)];
        if (matches.length && !line.replace(entry, '').replace(/[\s,;.]/g, '')) {
          for (const match of matches) answerKey.set(questionKey(match[1], difficulty), answerIndex(match[2]));
        }
      }
    }
  }
  const questions = [];
  let current = null;
  let target = 'text';
  let preamble = [];
  let sectionDifficulty;
  function finish() {
    if (!current) return;
    questions.push(current);
    current = null;
  }
  function begin(text, number = questions.length + 1) {
    current = { sourceNumber: number, text, options: ['', '', '', ''], correctIndex: null, explanation: '', warnings: [], ...(sectionDifficulty && { difficulty: sectionDifficulty }) };
    target = 'text';
  }
  // A bare "B." in prose is only an inline option when all four labels appear in order.
  const lines = body.split('\n').flatMap(line => {
    if (/(?:^|[ \t])A\.[ \t]+.*[ \t]B\.[ \t]+.*[ \t]C\.[ \t]+.*[ \t]D\.[ \t]+/.test(line)) {
      return line.split(/[ \t]+(?=[A-D]\.[ \t]+)/);
    }
    return line.split(/[ \t]+(?=\(?[A-D]\)[ \t]+)/);
  });
  for (let line of lines) {
    line = line.trim().replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '');
    const level = difficultyHeading(line);
    if (level) {
      if (level !== sectionDifficulty) { finish(); preamble = []; sectionDifficulty = level; }
      continue;
    }
    if (!line || /^(?:Section\s+[A-Z]\s*:.*|Questions\s+\d+\s*[-–]\s*\d+\s*\|.*)$/i.test(line)) continue;
    const question = line.match(/^(?:Q(?:uestion)?\s*)?(\d{1,3})\s*[.):]\s*(.+)$/i);
    const option = line.match(/^\(?([A-D])\s*[).:\-]\s*(.*)$/i);
    const answer = line.match(/^(?:correct\s*(?:answer|option)|answer|ans)\s*[:.\-]\s*\(?([A-D1-4])\)?(?:[\s.).:\-]|$)/i);
    const explanation = line.match(/^(?:explanation|solution)\s*[:.\-]\s*(.*)$/i);
    // PDF line wraps can start "540. Amount..." inside Q78. Until options
    // begin, only the next sequential number starts another question.
    const wrappedNumber = question && current && current.options.every(option => !option) && Number(question[1]) !== current.sourceNumber + 1;
    if (question && !wrappedNumber) {
      finish();
      begin(question[2], Number(question[1]));
      preamble = [];
    } else if (option) {
      if (!current && preamble.length) begin(preamble.join('\n'));
      if (!current) continue;
      const index = option[1].toUpperCase().charCodeAt(0) - 65;
      if (current.options[index]) current.warnings.push(`Option ${option[1].toUpperCase()} was repeated; review it.`);
      current.options[index] = option[2];
      target = index;
    } else if (answer && current) {
      current.correctIndex = answerIndex(answer[1]);
      target = null;
    } else if (explanation && current) {
      current.explanation = explanation[1];
      target = 'explanation';
    } else if (current && target !== null) {
      if (typeof target === 'number') current.options[target] += `\n${line}`;
      else current[target] += `\n${line}`;
    } else if (!current) {
      preamble.push(line);
    }
  }
  finish();
  const occurrences = new Map();
  for (const row of questions) occurrences.set(row.sourceNumber, (occurrences.get(row.sourceNumber) || 0) + 1);
  for (const row of questions) {
    const scoped = questionKey(row.sourceNumber, row.difficulty);
    const global = questionKey(row.sourceNumber);
    const uniqueNumber = occurrences.get(row.sourceNumber) === 1;
    const keyAnswer = lookup(answerKey);
    const solution = lookup(solutions);
    const answers = new Set([row.correctIndex, keyAnswer, solution?.correctIndex].filter(value => value != null));
    row.correctIndex = answers.size === 1 ? [...answers][0] : null;
    if (answers.size > 1) row.warnings.push('The answers in the document disagree. Choose the correct answer.');
    if (!row.explanation && solution) row.explanation = solution.explanation;

    function lookup(entries) {
      if (row.difficulty && entries.has(scoped)) return entries.get(scoped);
      if (!uniqueNumber) return undefined;
      if (entries.has(global)) return entries.get(global);
      const matches = ['Easy', 'Medium', 'Hard'].map(level => entries.get(questionKey(row.sourceNumber, level))).filter(value => value != null);
      return matches.length === 1 ? matches[0] : undefined;
    }
  }
  return questions;
}

function difficultyHeading(line) {
  const heading = line.trim().replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '');
  const match = heading.match(/^(?:(?:Section|Part)\s+(?:[A-Z]|\d+)\s*[:.\-–—)]\s*)?(Easy|Medium|Hard|High)(?:[ -]+(?:level|difficulty|questions?)){0,2}\s*:?$/i);
  if (!match) return undefined;
  return { easy: 'Easy', medium: 'Medium', hard: 'Hard', high: 'Hard' }[match[1].toLowerCase()];
}

const questionKey = (number, difficulty = '') => `${difficulty}:${Number(number)}`;

function answerIndex(value) {
  return /^[1-4]$/.test(value) ? Number(value) - 1 : value.toUpperCase().charCodeAt(0) - 65;
}
