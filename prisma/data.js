export const topics = [
  { id: 'quant', category: 'Quantitative', title: 'Percentages, ratios & everyday numbers', notes: '## Think in proportions\nA percentage is a fraction out of 100. Convert a word problem into a ratio before reaching for a formula.\n\n### A useful approach\n1. Identify the base quantity.\n2. Write the change as a fraction of the base.\n3. Check the units and estimate your answer.\n\nSuccessive changes multiply: a 10% rise followed by a 10% fall leaves 99% of the original.', formulas: 'Percentage = (part ÷ whole) × 100\nSimple interest = (principal × rate × years) ÷ 100\nSpeed = distance ÷ time\nAverage = sum ÷ count' },
  { id: 'logic', category: 'Logical', title: 'Patterns, deductions & arrangements', notes: '## Find the rule, then verify it\nFor number series, inspect differences, ratios and alternating terms. Test your rule against every visible term.\n\n### Deduction basics\n“All A are B” does not imply “all B are A”. Draw small sets to test conclusions.\n\nFor seating arrangements, fix one reference point and place the strongest constraints first.', formulas: 'Arithmetic sequence: aₙ = a₁ + (n − 1)d\nGeometric sequence: aₙ = a₁ × rⁿ⁻¹\nDirections: opposite turns cancel\nPermutations of n distinct objects = n!' },
  { id: 'verbal', category: 'Verbal', title: 'Clear language & reading between the lines', notes: '## Read for meaning\nChoose words that fit both the sentence’s grammar and its tone. For comprehension, use only what the passage supports.\n\n### Common checks\n- The subject and verb must agree in number.\n- A synonym should preserve meaning in context.\n- An inference follows from evidence, rather than adding a new assumption.\n\nEliminate options that are too absolute or unrelated to the question.', formulas: 'Singular subject → singular verb\nPast perfect: had + past participle\nActive: subject + verb + object\nPassive: object + be + past participle' },
  { id: 'data', category: 'Data Interpretation', title: 'Read data. Spot the story.', notes: '## Start with the labels\nBefore calculating, check the units, totals and time period. Distinguish a percentage change from a percentage-point change.\n\n### Work efficiently\n1. Read the question before inspecting all data.\n2. Extract only the relevant values.\n3. Estimate, calculate and check.\n\nAn increase from 20% to 30% is 10 percentage points, or a 50% relative increase.', formulas: 'Growth (%) = (new − old) ÷ old × 100\nShare (%) = category ÷ total × 100\nWeighted average = Σ(value × weight) ÷ Σ(weight)\nPie-chart angle = share × 360°' },
  { id: 'cs', category: 'CS Fundamentals', title: 'The building blocks of computer science', notes: '## Understand the tradeoffs\nData structures organize information; algorithms describe how to process it. Big-O describes how resource use grows with input size.\n\n### Core ideas\n- A stack is last-in, first-out; a queue is first-in, first-out.\n- A primary key identifies a database row uniquely.\n- Binary search needs sorted input.\n- HTTP connects clients to servers through requests and responses.', formulas: 'Binary search: O(log n)\nLinear search: O(n)\nBalanced comparison sort: O(n log n)\n8 bits = 1 byte' },
];

// [text, four options, correct zero-based index, explanation]
const banks = [
  [
    ['What is 25% of 240?', ['40', '50', '60', '80'], 2, '25% is one quarter. 240 ÷ 4 = 60.'],
    ['The ratio of boys to girls is 3:2. If there are 40 students, how many are girls?', ['16', '20', '24', '12'], 0, 'There are 5 ratio parts. Girls make up 2/5 × 40 = 16.'],
    ['A train covers 180 km in 3 hours. What is its average speed?', ['45 km/h', '60 km/h', '90 km/h', '54 km/h'], 1, 'Average speed = distance ÷ time = 180 ÷ 3 = 60 km/h.'],
    ['What is the simple interest on ₹5,000 at 8% per annum for 2 years?', ['₹400', '₹600', '₹800', '₹1,000'], 2, 'Simple interest = 5000 × 8 × 2 ÷ 100 = ₹800.'],
    ['A can finish a task in 12 days and B in 18 days. How long do they take together?', ['6 days', '7.2 days', '9 days', '15 days'], 1, 'Combined rate = 1/12 + 1/18 = 5/36. Time = 36/5 = 7.2 days.'],
    ['A price rises by 20% and then falls by 20%. What is the net change?', ['No change', '4% increase', '4% decrease', '2% decrease'], 2, 'Starting with 100: 100 × 1.2 × 0.8 = 96, a 4% decrease.'],
  ],
  [
    ['Find the next number: 2, 4, 8, 16, …', ['18', '24', '30', '32'], 3, 'Each number is twice the preceding number: 16 × 2 = 32.'],
    ['If CAT is coded as DBU by shifting every letter forward once, how is DOG coded?', ['EPH', 'ENH', 'CPH', 'FPI'], 0, 'Shift D → E, O → P and G → H to get EPH.'],
    ['All roses are flowers. All flowers are plants. Which conclusion must be true?', ['All plants are roses', 'All roses are plants', 'No roses are plants', 'All flowers are roses'], 1, 'The inclusion is transitive: roses ⊆ flowers ⊆ plants.'],
    ['Riya faces north, turns right, then right again, then left. Which direction is she facing?', ['North', 'South', 'East', 'West'], 2, 'North → east → south → east. She faces east.'],
    ['Find the next number: 3, 8, 15, 24, 35, …', ['46', '47', '48', '49'], 2, 'Differences are 5, 7, 9, 11. The next difference is 13, so 35 + 13 = 48.'],
    ['Five distinct books are arranged in a row. In how many arrangements are two specified books adjacent?', ['24', '48', '96', '120'], 1, 'Treat the pair as one block. Arrange 4 objects in 4! ways and the pair in 2 ways: 24 × 2 = 48.'],
  ],
  [
    ['Choose the synonym of “abundant”.', ['Scarce', 'Plentiful', 'Fragile', 'Brief'], 1, 'Abundant means available in large quantities, or plentiful.'],
    ['Choose the antonym of “expand”.', ['Extend', 'Increase', 'Contract', 'Develop'], 2, 'Contract means become smaller, the opposite of expand.'],
    ['Choose the grammatically correct sentence.', ['She go to college daily.', 'She going to college daily.', 'She goes to college daily.', 'She have gone college daily.'], 2, 'The singular third-person subject “she” takes “goes” in the simple present.'],
    ['Fill the blank: Neither of the two answers ___ correct.', ['are', 'were', 'is', 'have'], 2, '“Neither” is singular here, so the verb is “is”.'],
    ['Choose the correct passive form of “The team completed the project.”', ['The project completed the team.', 'The project was completed by the team.', 'The project is completing the team.', 'The team was completed by the project.'], 1, 'The object becomes the subject, and simple past changes to “was completed”.'],
    ['A passage states: “Every student who attended the workshop submitted a report. Maya attended the workshop.” What follows?', ['Maya organized the workshop.', 'Only Maya submitted a report.', 'Maya submitted a report.', 'All students attended the workshop.'], 2, 'The universal statement applies to Maya because she attended. The other claims are unsupported.'],
  ],
  [
    ['A store sold 40, 60 and 80 notebooks on Monday, Tuesday and Wednesday. What was the total?', ['160', '180', '200', '220'], 1, '40 + 60 + 80 = 180 notebooks.'],
    ['A class has 20 students who prefer tea and 30 who prefer coffee, with no overlap. What percentage prefer tea?', ['20%', '30%', '40%', '60%'], 2, 'Total = 50. Tea share = 20/50 × 100 = 40%.'],
    ['Revenue increased from ₹80 lakh to ₹100 lakh. What was the percentage growth?', ['20%', '25%', '30%', '80%'], 1, 'Growth = (100 − 80)/80 × 100 = 25%.'],
    ['The scores of five students are 12, 18, 15, 20 and 10. What is the mean?', ['14', '15', '16', '17'], 1, 'The total is 75. Mean = 75 ÷ 5 = 15.'],
    ['In a pie chart, a department accounts for 35% of total spending. What is its central angle?', ['108°', '120°', '126°', '135°'], 2, 'Central angle = 0.35 × 360° = 126°.'],
    ['Section A has 20 students averaging 60 marks. Section B has 30 students averaging 80 marks. What is the combined average?', ['68', '70', '72', '75'], 2, 'Weighted average = (20 × 60 + 30 × 80)/50 = 3600/50 = 72.'],
  ],
  [
    ['Which data structure follows last-in, first-out (LIFO)?', ['Queue', 'Stack', 'Linked list only', 'Hash table'], 1, 'A stack removes the most recently added item first.'],
    ['How many bits make one byte?', ['2', '4', '8', '16'], 2, 'A byte consists of 8 bits.'],
    ['What is the worst-case time complexity of binary search on a sorted array?', ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'], 1, 'Binary search halves the search interval at each step, taking O(log n) steps.'],
    ['Which SQL clause filters groups after aggregation?', ['WHERE', 'ORDER BY', 'HAVING', 'SELECT'], 2, 'HAVING filters aggregated groups; WHERE filters rows before grouping.'],
    ['What does a primary key guarantee in a relational table?', ['Values are sorted', 'Each row has a unique, non-null identifier', 'Every column is unique', 'Rows cannot be deleted'], 1, 'A primary key uniquely identifies each row and cannot contain NULL.'],
    ['A complete undirected graph has 6 vertices. How many edges does it have?', ['12', '15', '18', '30'], 1, 'Each unordered pair is an edge: n(n − 1)/2 = 6 × 5/2 = 15.'],
  ],
];
export const questions = banks.flatMap((bank, c) => bank.map(([text, options, correctIndex, explanation], i) => ({
  id: `${topics[c].id}-${i + 1}`, category: topics[c].category, topicId: topics[c].id, text,
  option1: options[0], option2: options[1], option3: options[2], option4: options[3], correctIndex, explanation,
  difficulty: ['Easy', 'Easy', 'Medium', 'Medium', 'Hard', 'Hard'][i], companyTag: ['TCS', 'Infosys', 'Accenture'][i % 3],
})));
