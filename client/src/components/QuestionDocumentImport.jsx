import { useState } from 'react';
import { FileText, Upload, X } from 'lucide-react';
import { api, CATEGORIES, extractQuestionDocument, useResource } from '../lib';
import { ErrorState, Field } from './UI';

const template = `Easy\n1. What is 20% of 150?\nA) 20\nB) 25\nC) 30\nD) 35\nAnswer: C\n\nMedium\n2. After a 20% discount, an item costs ₹240. What was its original price?\nA) ₹260\nB) ₹280\nC) ₹288\nD) ₹300\nAnswer: D\n\nHigh\n3. A price falls by 20%, then rises by 20%. What is the net change?\nA) 4% decrease\nB) No change\nC) 4% increase\nD) 2% decrease\nAnswer: A\n`;
const levels = ['Easy', 'Medium', 'Hard'];
const needsAnswer = row => !row.text.trim() || row.options.some(option => !option.trim()) || row.correctIndex === null;

export default function QuestionDocumentImport({ remainingSlots, balanced, onImported, onClose }) {
  const topics = useResource('/topics');
  const [file, setFile] = useState(null);
  const [rows, setRows] = useState([]);
  const [sourceName, setSourceName] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [topicId, setTopicId] = useState('');
  const [difficulty, setDifficulty] = useState('Medium');
  const [companyTag, setCompanyTag] = useState('');
  const [marks, setMarks] = useState(1);
  const [reviewed, setReviewed] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const selected = rows.filter(row => row.selected);
  const availableTopics = (topics.data || []).filter(topic => topic.category === category);
  const selectedTopic = topicId || availableTopics[0]?.id || '';
  const incomplete = selected.some(needsAnswer);
  const unclassified = balanced && selected.some(row => !row.difficulty);
  const counts = levels.map(level => `${level} ${selected.filter(row => row.difficulty === level).length}`);
  const needsConfirmation = !balanced || selected.some(row => row.warnings.length);
  const canImport = selected.length && !incomplete && !unclassified && (reviewed || !needsConfirmation) && selectedTopic && selected.length <= remainingSlots;

  function edit(index, updates) {
    setReviewed(false);
    setRows(previous => previous.map((row, i) => i === index ? { ...row, ...updates } : row));
  }

  async function extract(event) {
    event.preventDefault();
    setError(null);
    if (!file) return setError(new Error('Choose a document first.'));
    if (file.size > 10 * 1024 * 1024) return setError(new Error('Choose a file smaller than 10 MB.'));
    setBusy('extract');
    try {
      const result = await extractQuestionDocument(file);
      setRows(result.questions.map(row => ({ ...row, selected: true })));
      setSourceName(result.fileName);
      setReviewed(false);
      setShowReview(!balanced || result.questions.some(row => !row.difficulty || needsAnswer(row) || row.warnings.length));
    } catch (err) {
      setError(err);
    } finally {
      setBusy('');
    }
  }

  async function save(event) {
    event.preventDefault();
    setError(null);
    if (!canImport) {
      return setError(new Error('Complete the highlighted fields before adding the document questions.'));
    }
    setBusy('save');
    try {
      const result = await api('/admin/question-import/save', {
        method: 'POST', body: { questions: selected.map(row => ({
          category, topicId: selectedTopic, difficulty: row.difficulty || difficulty, companyTag, text: row.text,
          option1: row.options[0], option2: row.options[1], option3: row.options[2], option4: row.options[3],
          correctIndex: row.correctIndex, explanation: row.explanation,
        })) },
      });
      onImported(result.questions, Number(marks));
    } catch (err) {
      setError(err);
    } finally {
      setBusy('');
    }
  }

  return <section className="card editor-card document-import" aria-labelledby="document-import-title">
    <div className="section-top">
      <div><p className="eyebrow">DOCUMENT → QUESTIONS → TEST</p><h2 id="document-import-title">Import questions from a document</h2></div>
      <button type="button" className="icon-button" aria-label="Close document import" onClick={onClose} disabled={Boolean(busy)}><X size={18} /></button>
    </div>
    <p className="muted mt-2">{balanced ? 'Upload a question bank with Easy, Medium, and Hard or High sections. AptiPrep uses the headings to build a pool and draws an equal mix for each attendee.' : 'Upload a question bank, review the extracted questions, then add them to this test.'} The source document stays private.</p>
    <details className="import-format">
      <summary>Document format & sample template</summary>
      <p>Use numbered multiple-choice questions with four A–D options. Include “Answer: C” after each question or a numbered “Answer key” with matching section headings if numbering restarts. Add Easy, Medium, and Hard or High headings on separate lines. Scanned pages need OCR first.</p>
      <pre>{template}</pre>
      <a className="text-button" href={`data:text/plain;charset=utf-8,${encodeURIComponent(template)}`} download="aptiprep-question-template.txt">Download TXT template</a>
    </details>
    {error && <ErrorState error={error} />}
    <form onSubmit={extract} className="import-upload-row">
      <Field label="Question bank document" hint="Text-based PDF, Word (.docx), TXT or Markdown · up to 10 MB · 100 questions">
        <input type="file" accept=".pdf,.docx,.txt,.md" disabled={Boolean(busy)} required onChange={event => {
          setFile(event.target.files?.[0] || null);
          setRows([]);
          setSourceName('');
          setError(null);
        }} />
      </Field>
      <button className="button secondary" disabled={!file || Boolean(busy)}><Upload size={16} />{busy === 'extract' ? 'Reading document…' : 'Extract questions'}</button>
    </form>
    {rows.length > 0 && <form onSubmit={save} className="form-stack mt-4">
      <fieldset disabled={Boolean(busy)} className="import-fieldset form-stack">
        <div className="section-top"><h3><FileText size={17} className="inline" /> {rows.length} questions found</h3><span className="muted text-sm">{sourceName}</span></div>
        <p className="muted text-sm">{balanced ? `${counts.join(' · ')}. All extracted questions are included by default.` : 'Review the questions and answer key, then choose a category and topic for the import.'}</p>
        {topics.error && <ErrorState error={topics.error} retry={topics.refresh} />}
        <div className={balanced ? 'two-fields' : 'three-fields'}>
          <Field label="Import category"><select value={category} onChange={event => { setCategory(event.target.value); setTopicId(''); }}>
            {CATEGORIES.map(value => <option key={value}>{value}</option>)}
          </select></Field>
          <Field label="Import topic"><select required value={selectedTopic} onChange={event => setTopicId(event.target.value)} disabled={topics.loading}>
            {!availableTopics.length && <option value="">No topics available</option>}
            {availableTopics.map(topic => <option key={topic.id} value={topic.id}>{topic.title}</option>)}
          </select></Field>
          {!balanced && <Field label="Import difficulty for unlabeled questions"><select value={difficulty} onChange={event => setDifficulty(event.target.value)}>
            {levels.map(value => <option key={value}>{value}</option>)}
          </select></Field>}
        </div>
        <div className="two-fields">
          <Field label="Company tag (optional)"><input maxLength={60} value={companyTag} onChange={event => setCompanyTag(event.target.value)} /></Field>
          <Field label="Marks per imported question"><input type="number" min="0.25" max="100" step="0.25" required value={marks} onChange={event => setMarks(event.target.value)} /></Field>
        </div>
        {balanced && <button type="button" className="button secondary" aria-expanded={showReview} onClick={() => setShowReview(value => !value)}>{showReview ? 'Hide question review' : 'Review extracted questions'}</button>}
        {(!balanced || showReview) && <>
          <label className="import-check"><input type="checkbox" checked={selected.length === rows.length} onChange={event => {
          setRows(previous => previous.map(row => ({ ...row, selected: event.target.checked })));
          setReviewed(false);
        }} />Select all extracted questions ({selected.length}/{rows.length})</label>
        <div className="import-question-list">
          {rows.map((row, index) => <article className="card import-question" key={index}>
            <div className="section-top">
              <label className="import-check"><input type="checkbox" checked={row.selected} onChange={event => edit(index, { selected: event.target.checked })} />Question {row.sourceNumber}</label>
              {row.correctIndex === null && <span className="tag peach">Correct answer needed</span>}
            </div>
            {row.warnings.map((warning, i) => <p className="text-sm danger-text" key={i}>{warning}</p>)}
            <Field label={`Q${index + 1} difficulty`}><select value={row.difficulty || ''} disabled={!row.selected} onChange={event => edit(index, { difficulty: event.target.value })}>
              <option value="">{balanced ? 'Choose difficulty' : `Use import difficulty (${difficulty})`}</option>{levels.map(value => <option key={value}>{value}</option>)}
            </select></Field>
            <Field label={`Question ${index + 1} text`}><textarea rows={2} maxLength={5000} required={row.selected} disabled={!row.selected} value={row.text} onChange={event => edit(index, { text: event.target.value })} /></Field>
            <div className="two-fields">{row.options.map((option, optionIndex) => <Field label={`Q${index + 1} option ${'ABCD'[optionIndex]}`} key={optionIndex}>
              <textarea rows={2} maxLength={5000} required={row.selected} disabled={!row.selected} value={option} onChange={event => edit(index, { options: row.options.map((value, i) => i === optionIndex ? event.target.value : value) })} />
            </Field>)}</div>
            <div className="two-fields">
              <Field label={`Q${index + 1} correct answer`}><select required={row.selected} disabled={!row.selected} value={row.correctIndex ?? ''} onChange={event => edit(index, { correctIndex: event.target.value === '' ? null : Number(event.target.value) })}>
                <option value="">Choose the correct answer</option>{row.options.map((_, i) => <option value={i} key={i}>Option {'ABCD'[i]}</option>)}
              </select></Field>
              <Field label={`Q${index + 1} explanation (optional)`}><textarea rows={2} maxLength={5000} disabled={!row.selected} value={row.explanation} onChange={event => edit(index, { explanation: event.target.value })} /></Field>
            </div>
          </article>)}
        </div></>}
        {selected.length > remainingSlots && <p className="danger-text" role="alert">This test has room for {remainingSlots} more questions. Deselect some questions before importing.</p>}
        {incomplete && <p className="danger-text">Complete the text, four options and correct answer for every selected question.</p>}
        {unclassified && <p className="danger-text" role="alert">Some questions lack a difficulty. Add section headings to the document or set their difficulty in the review.</p>}
        {needsConfirmation && <label className="import-check"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} />I checked the selected questions and their correct answers.</label>}
        <div className="import-footer">
          <p className="muted text-sm">{balanced ? 'AptiPrep chooses each attendee’s questions when they start.' : 'Save the test to keep its selection.'}</p>
          <button className="button" disabled={!canImport}><Upload size={16} />{busy === 'save' ? 'Adding questions…' : balanced ? `Use ${selected.length} questions as pool` : `Add ${selected.length} questions to test`}</button>
        </div>
      </fieldset>
    </form>}
  </section>;
}
