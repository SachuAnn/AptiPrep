export const sections = [
  { id: 'method', label: 'The Method' }, { id: 'topics', label: 'Explore Topics' }, { id: 'faqs', label: 'FAQs' },
] as const;

export const questions = [
  { topic: 'Quantitative Aptitude', kind: 'quant', description: 'Work through ratios, percentages, and number problems.',
    prompt: 'What is 15% of 240?', options: ['24', '32', '36', '48'], correct: 2,
    explanation: 'Find 10% of 240 (24) and 5% (12), then add them together to get 36.' },
  { topic: 'Logical Reasoning', kind: 'logic', description: 'Spot patterns and draw conclusions from the clues you have.',
    prompt: 'What comes next in the sequence 3, 7, 15, 31?', options: ['47', '55', '62', '63'], correct: 3,
    explanation: 'Each term is twice the previous term plus one. Multiplying 31 by 2 and adding 1 gives 63.' },
  { topic: 'Verbal Ability', kind: 'verbal', description: 'Build vocabulary and practice reading with precision.',
    prompt: 'Which word is closest in meaning to “meticulous”?', options: ['Careful', 'Swift', 'Careless', 'Flexible'], correct: 0,
    explanation: 'Someone who is meticulous pays close attention to details, so “careful” is the closest match.' },
  { topic: 'Data Interpretation', kind: 'data', description: 'Read tables and charts, compare figures, and explain what changed.',
    prompt: 'A club grew from 80 members to 100. What was the percentage increase?', options: ['20%', '25%', '30%', '80%'], correct: 1,
    explanation: 'The increase is 20 members. Divide 20 by the original 80, then multiply by 100 to get 25%.' },
] as const;

export const panels = [
  { label: 'Practice Questions', title: 'Practice that adapts.', detail: 'Choose a topic, try a question, and see how to work through the answer.' },
  { label: 'Focus Timer', title: 'Speed that builds.', detail: 'Give yourself two minutes of focused practice. Find a pace you can take into your next test.' },
  { label: 'Mock Test Score', title: 'Scores that climb.', detail: 'See where you’re doing well and which topics could use another round.' },
  { label: 'Leaderboard', title: 'Progress that shows.', detail: 'Sign in to see the rankings based on completed practice sessions.' },
] as const;

export const faqs = [
  ['What can I practice on AptiPrep?', 'Start with quantitative aptitude, logical reasoning, verbal ability, or data interpretation. Practice by topic or bring those skills together in a mock test.'],
  ['Can I try it before I sign in?', 'Yes. The quick practice demo has four questions with explanations. You can try it right here.'],
  ['How do I take a test assigned by my college?', 'Sign in with your admission number and open My Tests. First-time students can create a password after their administrator uploads their admission number.'],
  ['Where can I see my scores?', 'Open your dashboard to review practice scores. Your administrator controls when assigned test results are released.'],
] as const;
