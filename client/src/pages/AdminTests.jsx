import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Plus, Pencil, Trash2, Users, Activity, Download, Clock3, RotateCcw,
  ShieldAlert, Search, Sparkles, Eye, Check, X, ArrowLeft, CheckCircle2, Lock, Unlock, Upload
} from 'lucide-react';
import { api, CATEGORIES, requestApi, useResource } from '../lib';
import { useApp } from '../context';
import { ConfirmDialog, Empty, ErrorState, Field, Loading, PageHeading, Tag } from '../components/UI';
import QuestionDocumentImport from '../components/QuestionDocumentImport';

function toLocalInput(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const DIFFICULTIES = ['Easy', 'Medium', 'Hard'];
const documentSampleSize = 25;
const documentQuestions = questions => questions.filter(item => item.questionId.startsWith('import-'));
const poolDifficultyCounts = questions => DIFFICULTIES.map(level => questions.filter(item => item.question?.difficulty === level).length);

const defaultTestForm = () => {
  const now = new Date();
  const opens = new Date(now.getTime() - 5 * 60 * 1000);
  const closes = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  return {
    title: '',
    instructions: '1. Stay in fullscreen mode throughout the test.\n2. Switching tabs, exiting fullscreen, or copying/pasting is logged.\n3. Reaching the maximum violation limit automatically submits your test.',
    durationMin: 30,
    questionsPerStudent: '',
    negativeMarking: 0.25,
    passingMarks: 5,
    opensAt: toLocalInput(opens),
    closesAt: toLocalInput(closes),
    attemptLimit: 1,
    accessCode: '',
    clearAccessCode: false,
    maxViolations: 3,
    showResults: 'IMMEDIATE',
    resultsReleased: false,
  };
};

// 1. Admin Tests List
export function AdminTestsList() {
  const { data: tests, loading, error, refresh } = useResource('/admin/tests');
  const { notify } = useApp();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api(`/admin/tests/${deleting.id}`, { method: 'DELETE' });
      notify('Test deleted.');
      setDeleting(null);
      refresh();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-in">
      <PageHeading
        eyebrow="PROCTORED ASSESSMENTS"
        title="Assigned tests."
        description="Create scheduled assessments, assign them to batches or students, and monitor proctoring live."
      >
        <button className="button" onClick={() => navigate('/admin/tests/new')}>
          <Plus size={17} /> Create test
        </button>
      </PageHeading>

      {loading ? (
        <Loading />
      ) : error ? (
        <ErrorState error={error} retry={refresh} />
      ) : !tests?.length ? (
        <section className="card">
          <Empty
            title="No assigned tests yet"
            action={
              <button className="button" onClick={() => navigate('/admin/tests/new')}>
                <Plus size={16} /> Create your first test
              </button>
            }
          >
            Build a proctored test from the question bank and assign it to your students.
          </Empty>
        </section>
      ) : (
        <section className="card">
          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Title & Security</th>
                  <th>Status</th>
                  <th>Window</th>
                  <th>Questions / Marks</th>
                  <th>Assigned</th>
                  <th>Results Policy</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {tests.map(t => (
                  <tr key={t.id}>
                    <td>
                      <strong className="table-title">{t.title}</strong>
                      <small>
                        {t.durationMin} min · −{t.negativeMarking} neg · Max {t.maxViolations} violations
                        {t.hasAccessCode ? ' · Access code protected' : ''}
                      </small>
                    </td>
                    <td>
                      <Tag tone={t.windowStatus === 'LIVE' ? 'sage' : t.windowStatus === 'UPCOMING' ? 'sand' : 'peach'}>
                        {t.windowStatus}
                      </Tag>
                    </td>
                    <td>
                      <div>{new Date(t.opensAt).toLocaleString()}</div>
                      <small>to {new Date(t.closesAt).toLocaleString()}</small>
                    </td>
                    <td>
                      {t.questionsPerStudent || t.questionCount} Qs ({t.totalMarks} marks)
                      {t.questionsPerStudent && <small>{t.questionCount} questions in pool · balanced selection</small>}
                      <small>Pass: {t.passingMarks} marks</small>
                    </td>
                    <td>
                      <strong>{t.assignedCount}</strong> students
                      <small>{t.attemptCount} attempts</small>
                    </td>
                    <td>
                      <Tag>{t.showResults}</Tag>
                      {t.showResults === 'MANUAL' && (
                        <small>{t.resultsReleased ? 'Released' : 'Hidden'}</small>
                      )}
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <Link className="button secondary small-button" to={`/admin/tests/${t.id}/edit`}>
                          <Pencil size={14} /> Builder
                        </Link>
                        <Link className="button secondary small-button" to={`/admin/tests/${t.id}/assign`}>
                          <Users size={14} /> Assign
                        </Link>
                        <Link className="button small-button" to={`/admin/tests/${t.id}/monitor`}>
                          <Activity size={14} /> Monitor
                        </Link>
                        <button
                          className="icon-button danger-text"
                          aria-label={`Delete ${t.title}`}
                          onClick={() => setDeleting(t)}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {deleting && (
        <ConfirmDialog
          title="Delete this test?"
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
          busy={busy}
          confirmLabel="Delete test"
        >
          This removes “{deleting.title}” and its assignments.
        </ConfirmDialog>
      )}
    </div>
  );
}

// 2. Admin Test Builder (Details + Question Picker + Auto-pick + Preview)
export function AdminTestBuilder() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const navigate = useNavigate();
  const { notify } = useApp();

  const [form, setForm] = useState(defaultTestForm);
  const [hasAccessCode, setHasAccessCode] = useState(false);
  const [selectedQuestions, setSelectedQuestions] = useState([]); // [{ questionId, marks, question }]
  const [loading, setLoading] = useState(!isNew);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [preview, setPreview] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [questionSource, setQuestionSource] = useState(isNew ? 'DOCUMENT' : 'BOTH');
  const [savedQuestionCount, setSavedQuestionCount] = useState(null);
  const [countLocked, setCountLocked] = useState(false);
  const allowDocument = questionSource !== 'AUTO';
  const allowBank = questionSource !== 'DOCUMENT';
  const balancedDocument = !allowBank;
  const testPool = balancedDocument ? documentQuestions(selectedQuestions) : selectedQuestions;

  // Question picker filters
  const bank = useResource('/questions?admin=true');
  const [qSearch, setQSearch] = useState('');
  const [qCategory, setQCategory] = useState('');
  const [qDifficulty, setQDifficulty] = useState('');
  const [autoCount, setAutoCount] = useState(5);
  const [autoMarks, setAutoMarks] = useState(1);

  useEffect(() => {
    if (isNew) return;
    let active = true;
    setLoading(true);
    api(`/admin/tests/${id}`)
      .then(data => {
        if (!active) return;
        const pool = data.questions || [];
        const hasAttempts = Boolean(data._count?.attempts);
        const documentPool = pool.length >= documentSampleSize && documentQuestions(pool).length === pool.length;
        setForm({
          title: data.title,
          instructions: data.instructions || '',
          durationMin: data.durationMin,
          questionsPerStudent: data.questionsPerStudent ?? (!hasAttempts && documentPool ? documentSampleSize : ''),
          negativeMarking: data.negativeMarking,
          passingMarks: data.passingMarks,
          opensAt: toLocalInput(data.opensAt),
          closesAt: toLocalInput(data.closesAt),
          attemptLimit: data.attemptLimit,
          accessCode: '',
          clearAccessCode: false,
          maxViolations: data.maxViolations,
          showResults: data.showResults,
          resultsReleased: Boolean(data.resultsReleased),
        });
        setHasAccessCode(Boolean(data.hasAccessCode));
        setSavedQuestionCount(data.questionsPerStudent);
        setCountLocked(hasAttempts);
        setSelectedQuestions(
          pool.map(tq => ({
            questionId: tq.questionId,
            marks: tq.marks,
            question: tq.question,
          }))
        );
      })
      .catch(err => { if (active) setError(err); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, isNew]);

  const updateField = e => {
    const { name, value, type, checked } = e.target;
    setForm(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : ['durationMin', 'negativeMarking', 'passingMarks', 'attemptLimit', 'maxViolations'].includes(name) ? Number(value) : value,
    }));
  };

  function togglePickQuestion(q) {
    setSelectedQuestions(prev => {
      if (prev.some(item => item.questionId === q.id)) {
        return prev.filter(item => item.questionId !== q.id);
      }
      return [...prev, { questionId: q.id, marks: 1, question: q }];
    });
  }

  function setQuestionMarks(questionId, marks) {
    setSelectedQuestions(prev =>
      prev.map(item => (item.questionId === questionId ? { ...item, marks: Math.max(0.25, Number(marks) || 1) } : item))
    );
  }

  function handleClientAutoPick() {
    const count = Number(autoCount), marks = Number(autoMarks);
    if (!Number.isInteger(count) || count < 1 || count > 100 || !Number.isFinite(marks) || marks < 0.25 || marks > 100) {
      notify('Choose 1–100 questions and marks between 0.25 and 100 before auto-picking.');
      return;
    }
    const remaining = 100 - selectedQuestions.length;
    if (remaining <= 0) { notify('This test already has 100 questions.'); return; }
    const all = bank.data?.questions || [];
    const chosenIds = new Set(selectedQuestions.map(s => s.questionId));
    const pool = all.filter(q => {
      if (chosenIds.has(q.id)) return false;
      if (qCategory && q.category !== qCategory) return false;
      if (qDifficulty && q.difficulty !== qDifficulty) return false;
      return true;
    });
    if (!pool.length) {
      notify('No remaining matching questions in the bank.');
      return;
    }
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const picked = shuffled.slice(0, Math.min(count, remaining));
    setSelectedQuestions(prev => [
      ...prev,
      ...picked.map(q => ({ questionId: q.id, marks, question: q })),
    ]);
    notify(`Auto-picked ${picked.length} question(s).`);
  }

  function addDocumentPool(questions, marks) {
    const ids = new Set(selectedQuestions.map(item => item.questionId));
    const updated = [...selectedQuestions, ...questions.filter(q => !ids.has(q.id)).map(question => ({ questionId: question.id, marks, question }))];
    setSelectedQuestions(updated);
    const imported = documentQuestions(updated);
    if (!countLocked && (balancedDocument || imported.length >= documentSampleSize)) {
      const counts = poolDifficultyCounts(imported);
      const perLevel = Math.min(...counts);
      // Leave at least one possible substitution when all three groups are small.
      const recommended = imported.length >= documentSampleSize ? documentSampleSize
        : Math.max(0, counts.every(count => count === perLevel) ? perLevel - 1 : perLevel) * 3;
      setForm(previous => previous.questionsPerStudent !== '' || !recommended ? previous : { ...previous, questionsPerStudent: recommended });
    }
    bank.refresh();
    setImportOpen(false);
    if (!balancedDocument) setPreview(true);
    notify(balancedDocument ? 'Document questions added to the pool. Save the test to assign it.' : `${questions.length} imported question(s) selected. Save the test to continue.`);
  }

  async function saveAll(e) {
    e.preventDefault();
    if (!testPool.length) {
      setError(new Error(balancedDocument ? 'Import a document with Easy, Medium, and Hard or High sections first.' : 'Add at least one question to the test.'));
      return;
    }
    const attendeeCount = form.questionsPerStudent === '' ? null : Number(form.questionsPerStudent);
    if ((balancedDocument && !countLocked && !attendeeCount) ||
        (attendeeCount !== documentSampleSize && attendeeCount % 3 && attendeeCount !== savedQuestionCount)) {
      setError(new Error('Choose 25 for a rotating 9/8/8 split, or a multiple of 3 for equal difficulty counts.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = {
        title: form.title,
        instructions: form.instructions,
        durationMin: Number(form.durationMin),
        questionsPerStudent: attendeeCount,
        negativeMarking: Number(form.negativeMarking),
        passingMarks: Number(form.passingMarks),
        opensAt: new Date(form.opensAt).toISOString(),
        closesAt: new Date(form.closesAt).toISOString(),
        attemptLimit: Number(form.attemptLimit),
        maxViolations: Number(form.maxViolations),
        showResults: form.showResults,
        resultsReleased: Boolean(form.resultsReleased),
        questions: testPool.map((q, i) => ({ questionId: q.questionId, marks: Number(q.marks), order: i + 1 })),
      };
      if (form.accessCode.trim()) {
        payload.accessCode = form.accessCode.trim();
      } else if (!isNew && form.clearAccessCode) {
        payload.clearAccessCode = true;
      }

      const savedTest = isNew
        ? await api('/admin/tests', { method: 'POST', body: payload })
        : await api(`/admin/tests/${id}`, { method: 'PUT', body: payload });

      notify(isNew ? 'Test created and configured.' : 'Test updated.');
      navigate(`/admin/tests/${savedTest.id}/assign`);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Loading />;

  const filteredBank = (bank.data?.questions || []).filter(q => {
    if (qCategory && q.category !== qCategory) return false;
    if (qDifficulty && q.difficulty !== qDifficulty) return false;
    if (qSearch && !`${q.text} ${q.category} ${q.companyTag}`.toLowerCase().includes(qSearch.toLowerCase())) return false;
    return true;
  });

  const totalMarks = testPool.reduce((s, q) => s + (Number(q.marks) || 1), 0);
  const levelCounts = poolDifficultyCounts(testPool);
  const questionCount = Number(form.questionsPerStudent);
  const perLevel = questionCount > 0 && questionCount % 3 === 0 ? questionCount / 3 : 0;
  const splitHint = questionCount === documentSampleSize ? 'Each attendee gets 25 shuffled questions. The extra question rotates across Easy, Medium, and Hard (9/8/8).'
    : perLevel > 0 ? `Each attendee gets ${perLevel} Easy, ${perLevel} Medium, and ${perLevel} Hard questions.` : '';

  return (
    <div className="animate-in">
      <Link className="back-link" to="/admin/tests">
        <ArrowLeft size={15} /> Back to assigned tests
      </Link>
      <PageHeading
        eyebrow="TEST BUILDER"
        title={isNew ? 'Create a proctored test.' : `Editing: ${form.title}`}
        description="Configure timing, negative marking, proctoring thresholds, and questions."
      >
        <div className="flex gap-3">
          {allowDocument && <button type="button" className="button" disabled={busy} onClick={() => setImportOpen(true)}>
            <Upload size={16} /> Import from document
          </button>}
          <button type="button" className="button secondary" onClick={() => setPreview(!preview)}>
            <Eye size={16} /> {preview ? 'Hide preview' : `Preview (${testPool.length})`}
          </button>
          {!isNew && (
            <Link className="button secondary" to={`/admin/tests/${id}/assign`}>
              <Users size={16} /> Assign students
            </Link>
          )}
        </div>
      </PageHeading>

      {error && <ErrorState error={error} />}

      <section className="card editor-card question-source">
        <h2>Choose your question source</h2>
        <p className="muted text-sm mt-2">Upload a document for automatic, difficulty-balanced selection, or build a pool from the question bank.</p>
        <fieldset className="question-source-options" disabled={busy}>
          <legend className="sr-only">Question source</legend>
          {[
            ['DOCUMENT', 'From document only', 'Use your document as the pool. AptiPrep picks and shuffles a balanced set for each attendee.'],
            ['AUTO', 'Auto-pick / question bank', 'Choose existing bank questions manually or pick randomly.'],
            ['BOTH', 'Both sources', 'Combine document questions with questions from the bank.'],
          ].map(([value, title, description]) => <label key={value} className={`question-source-option ${questionSource === value ? 'selected' : ''}`}>
            <input type="radio" name="questionSource" value={value} checked={questionSource === value} onChange={() => setQuestionSource(value)} />
            <span><strong>{title}</strong><small>{description}</small></span>
          </label>)}
        </fieldset>
        <p className="muted text-sm mt-3">Switching sources keeps your selections. Document-only mode uses the imported questions.</p>
      </section>

      <div hidden={!allowDocument}>
      {importOpen && <QuestionDocumentImport
        remainingSlots={Math.max(0, 100 - testPool.length)}
        balanced={balancedDocument}
        onClose={() => setImportOpen(false)}
        onImported={addDocumentPool}
      />}
      </div>

      <form onSubmit={saveAll} className="form-stack">
        <section className="card editor-card">
          <h2>1. Test configuration & security rules</h2>
          <Field label="Questions per attendee" hint={countLocked ? 'This count is fixed after an attendee starts the test.' : 'Document pools of 25 or more questions default to 25 per attendee. Choose a multiple of 3 if you need exactly equal difficulty counts.'}>
            <input type="number" min={3} max={100} step={1} name="questionsPerStudent" disabled={countLocked} required={balancedDocument && testPool.length > 0} value={form.questionsPerStudent} onChange={updateField} placeholder={balancedDocument ? 'Set automatically after import' : 'All pool questions'} />
          </Field>
          <p className="muted text-sm mt-2" aria-live="polite">Pool: {testPool.length} questions · {DIFFICULTIES.map((level, index) => `${level} ${levelCounts[index]}`).join(' · ')}</p>
          {splitHint && <p className="muted text-sm">{splitHint}</p>}
          <div className="form-stack mt-4">
            <div className="two-fields">
              <Field label="Test title">
                <input name="title" value={form.title} onChange={updateField} required placeholder="e.g. TCS NQT Mock Proctored Test" />
              </Field>
              <Field label="Results release policy">
                <select name="showResults" value={form.showResults} onChange={updateField}>
                  <option value="IMMEDIATE">IMMEDIATE (right after submission)</option>
                  <option value="AFTER_CLOSE">AFTER_CLOSE (after window closes)</option>
                  <option value="MANUAL">MANUAL (when admin releases)</option>
                </select>
              </Field>
            </div>

            {form.showResults === 'MANUAL' && (
              <label className="flex items-center gap-3 text-sm">
                <input
                  type="checkbox"
                  name="resultsReleased"
                  checked={form.resultsReleased}
                  onChange={updateField}
                  style={{ width: 'auto' }}
                />
                <span>Release results to students now</span>
              </label>
            )}

            <div className="three-fields">
              <Field label="Duration (minutes)">
                <input type="number" name="durationMin" min={1} max={360} value={form.durationMin} onChange={updateField} required />
              </Field>
              <Field label="Negative marking (per wrong answer)">
                <input type="number" step="0.05" name="negativeMarking" min={0} max={10} value={form.negativeMarking} onChange={updateField} required />
              </Field>
              <Field label="Passing marks">
                <input type="number" step="0.5" name="passingMarks" min={0} max={1000} value={form.passingMarks} onChange={updateField} required />
              </Field>
            </div>

            <div className="two-fields">
              <Field label="Opens at">
                <input type="datetime-local" name="opensAt" value={form.opensAt} onChange={updateField} required />
              </Field>
              <Field label="Closes at">
                <input type="datetime-local" name="closesAt" value={form.closesAt} onChange={updateField} required />
              </Field>
            </div>

            <div className="three-fields">
              <Field label="Attempt limit">
                <input type="number" name="attemptLimit" min={1} max={20} value={form.attemptLimit} onChange={updateField} required />
              </Field>
              <Field label="Max proctor violations (auto-submit)">
                <input type="number" name="maxViolations" min={1} max={50} value={form.maxViolations} onChange={updateField} required />
              </Field>
              <Field label={hasAccessCode ? 'New access code (leave blank to keep)' : 'Access code (optional)'}>
                <input
                  name="accessCode"
                  value={form.accessCode}
                  onChange={updateField}
                  placeholder={hasAccessCode ? 'Protected by existing code' : 'Optional secret passkey'}
                />
              </Field>
            </div>

            {hasAccessCode && (
              <label className="flex items-center gap-2 text-sm muted">
                <input
                  type="checkbox"
                  name="clearAccessCode"
                  checked={form.clearAccessCode}
                  onChange={updateField}
                  style={{ width: 'auto' }}
                />
                <span>Remove existing access code protection</span>
              </label>
            )}

            <Field label="Candidate instructions">
              <textarea name="instructions" rows={4} value={form.instructions} onChange={updateField} />
            </Field>
          </div>
        </section>

        {/* Preview Drawer / Section */}
        {preview && (
          <section className="card editor-card">
            <div className="section-top">
              <h2>Pool Preview ({testPool.length} questions · {totalMarks} marks)</h2>
              <button type="button" className="icon-button" onClick={() => setPreview(false)}><X size={18} /></button>
            </div>
            {!testPool.length ? (
              <p className="muted mt-3">No questions selected yet.</p>
            ) : (
              <div className="solutions mt-4">
                {testPool.map((sq, idx) => (
                  <div key={sq.questionId} className="card p-4">
                    <div className="section-top">
                      <span className="eyebrow">Q{idx + 1} · {sq.marks} MARK(S)</span>
                      <div className="flex items-center gap-2">
                        <Tag>{sq.question?.category}</Tag>
                        <Tag tone={sq.question?.difficulty?.toLowerCase()}>{sq.question?.difficulty}</Tag>
                        <input
                          type="number"
                          min="0.25"
                          step="0.25"
                          value={sq.marks}
                          onChange={e => setQuestionMarks(sq.questionId, e.target.value)}
                          style={{ width: '75px', padding: '4px 8px' }}
                          aria-label={`Marks for question ${idx + 1}`}
                        />
                        <button type="button" className="icon-button danger-text" onClick={() => togglePickQuestion(sq.question)}>
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </div>
                    <p className="mt-2 font-medium">{sq.question?.text}</p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Question Picker & Auto-pick */}
        <section className="card editor-card">
          <div className="section-top">
            <div>
              <h2>2. Question picker ({selectedQuestions.length} selected · {totalMarks} total marks)</h2>
              <p className="muted text-sm">{allowBank ? 'Select bank questions manually, or use the optional auto-pick button.' : 'Import your document questions above, then review your selection. Auto-pick is not required.'}</p>
            </div>
            {allowDocument && <button type="button" className="button secondary" disabled={busy} onClick={() => { setImportOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
              <Upload size={16} /> Import from document
            </button>}
          </div>

          {allowBank && <>
          <div className="card p-4 my-4" style={{ background: 'var(--bg)' }}>
            <div className="three-fields">
              <Field label="Filter / Auto-pick Category">
                <select value={qCategory} onChange={e => setQCategory(e.target.value)}>
                  <option value="">All categories</option>
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Filter / Auto-pick Difficulty">
                <select value={qDifficulty} onChange={e => setQDifficulty(e.target.value)}>
                  <option value="">All difficulties</option>
                  {['Easy', 'Medium', 'Hard'].map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </Field>
              <Field label="Search text or company">
                <input value={qSearch} onChange={e => setQSearch(e.target.value)} placeholder="Search question text…" />
              </Field>
            </div>
            <div className="flex items-center justify-between gap-3 mt-4 flex-wrap">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium">Auto-pick:</span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={autoCount}
                  onChange={e => setAutoCount(e.target.value)}
                  style={{ width: '80px', padding: '6px 10px' }}
                  aria-label="Auto-pick question count"
                />
                <span className="text-sm muted">questions ×</span>
                <input
                  type="text"
                  inputMode="decimal"
                  value={autoMarks}
                  onChange={e => setAutoMarks(e.target.value)}
                  style={{ width: '80px', padding: '6px 10px' }}
                  aria-label="Marks per auto-picked question"
                />
                <span className="text-sm muted">marks each</span>
                <button type="button" className="button secondary small-button" onClick={handleClientAutoPick}>
                  <Sparkles size={14} /> Auto-pick random
                </button>
              </div>
              {selectedQuestions.length > 0 && (
                <button type="button" className="text-button danger-text" onClick={() => setSelectedQuestions([])}>
                  Clear all ({selectedQuestions.length})
                </button>
              )}
            </div>
          </div>

          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Pick</th>
                  <th>Question</th>
                  <th>Category</th>
                  <th>Difficulty</th>
                  <th>Marks</th>
                </tr>
              </thead>
              <tbody>
                {filteredBank.map(q => {
                  const chosen = selectedQuestions.find(s => s.questionId === q.id);
                  return (
                    <tr key={q.id} className={chosen ? 'your-row' : ''}>
                      <td>
                        <input
                          type="checkbox"
                          checked={Boolean(chosen)}
                          onChange={() => togglePickQuestion(q)}
                          aria-label={`Select ${q.text}`}
                          style={{ width: '18px', height: '18px' }}
                        />
                      </td>
                      <td>{q.text}</td>
                      <td>{q.category}</td>
                      <td><Tag tone={q.difficulty.toLowerCase()}>{q.difficulty}</Tag></td>
                      <td>
                        {chosen ? (
                          <input
                            type="number"
                            min="0.25"
                            step="0.25"
                            value={chosen.marks}
                            onChange={e => setQuestionMarks(q.id, e.target.value)}
                            style={{ width: '75px', padding: '5px 8px' }}
                            aria-label={`Marks for ${q.id}`}
                          />
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          </>}
          <div className="flex justify-end gap-3 mt-6">
            <Link className="button secondary" to="/admin/tests">Cancel</Link>
            <button type="submit" className="button" disabled={busy}>
              <Check size={16} /> {busy ? 'Saving test…' : isNew ? 'Create test & continue to assign' : 'Save test changes'}
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}

// 3. Admin Assign Screen
export function AdminTestAssign() {
  const { id } = useParams();
  const testRes = useResource(`/admin/tests/${id}`);
  const usersRes = useResource('/admin/users');
  const { notify } = useApp();

  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);
  const [batchId, setBatchId] = useState('');
  const [college, setCollege] = useState('');
  const [newBatchName, setNewBatchName] = useState('');
  const [busy, setBusy] = useState(false);

  if (testRes.loading || usersRes.loading) return <Loading />;
  if (testRes.error) return <ErrorState error={testRes.error} retry={testRes.refresh} />;
  if (usersRes.error) return <ErrorState error={usersRes.error} retry={usersRes.refresh} />;

  const test = testRes.data;
  const { students = [], batches = [], colleges = [] } = usersRes.data || {};
  const assignedSet = new Set((test.assignments || []).map(a => a.userId));

  const filteredStudents = students.filter(s =>
    `${s.admissionNo} ${s.name} ${s.email} ${s.className} ${s.college} ${s.batch?.name || ''}`.toLowerCase().includes(search.toLowerCase())
  );

  function toggleStudent(userId) {
    setSelectedIds(prev => (prev.includes(userId) ? prev.filter(x => x !== userId) : [...prev, userId]));
  }

  async function handleAssign(payload) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api(`/admin/tests/${id}/assign`, { method: 'POST', body: payload });
      notify(`Test assigned (${res.assignedCount} total students assigned).`);
      setSelectedIds([]);
      testRes.refresh();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateBatch(e) {
    e.preventDefault();
    if (!newBatchName.trim()) return;
    setBusy(true);
    try {
      await api('/admin/batches', {
        method: 'POST',
        body: { name: newBatchName.trim(), userIds: selectedIds.length ? selectedIds : undefined },
      });
      setNewBatchName('');
      usersRes.refresh();
      notify('Batch saved.');
    } catch (err) {
      notify(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="animate-in">
      <Link className="back-link" to="/admin/tests">
        <ArrowLeft size={15} /> Back to assigned tests
      </Link>
      <PageHeading
        eyebrow="ASSIGN CANDIDATES"
        title={`Assign: ${test.title}`}
        description="Assign this assessment to all students, a batch, a college, or individual students."
      >
        <div className="flex gap-3">
          <Link className="button secondary" to={`/admin/tests/${id}/edit`}>
            <Pencil size={15} /> Edit test
          </Link>
          <Link className="button" to={`/admin/tests/${id}/monitor`}>
            <Activity size={15} /> Live monitor ({test.assignments?.length || 0})
          </Link>
        </div>
      </PageHeading>

      <section className="card editor-card">
        <div className="section-heading flex-wrap mb-0">
          <div>
            <h2>Assign to everyone</h2>
            <p className="muted">Assign this test to all currently registered students, across every batch and college.</p>
            <p className="muted">Students who register later can be added by clicking this again.</p>
          </div>
          <button type="button" className="button" disabled={busy || !students.length} onClick={() => handleAssign({ allStudents: true })}>
            <Users size={17} />{busy ? 'Assigning…' : `Assign to all students (${students.length})`}
          </button>
        </div>
      </section>

      <div className="two-fields mb-6">
        <section className="card editor-card" style={{ marginBottom: 0 }}>
          <h3>Assign by Batch or College</h3>
          <div className="form-stack mt-4">
            <Field label="Assign to an entire Batch">
              <div className="flex gap-2">
                <select value={batchId} onChange={e => setBatchId(e.target.value)}>
                  <option value="">Select a batch…</option>
                  {batches.map(b => (
                    <option key={b.id} value={b.id}>{b.name} ({b._count?.users || 0} students)</option>
                  ))}
                </select>
                <button
                  type="button"
                  className="button"
                  disabled={!batchId || busy}
                  onClick={() => handleAssign({ batchId })}
                >
                  Assign batch
                </button>
              </div>
            </Field>

            <Field label="Assign to an entire College">
              <div className="flex gap-2">
                <select value={college} onChange={e => setCollege(e.target.value)}>
                  <option value="">Select a college…</option>
                  {colleges.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <button
                  type="button"
                  className="button"
                  disabled={!college || busy}
                  onClick={() => handleAssign({ college })}
                >
                  Assign college
                </button>
              </div>
            </Field>
          </div>
        </section>

        <section className="card editor-card" style={{ marginBottom: 0 }}>
          <h3>Create a Batch (optional)</h3>
          <form onSubmit={handleCreateBatch} className="form-stack mt-4">
            <Field label="Batch name" hint="Tip: Select students below first to add them to the new batch automatically.">
              <div className="flex gap-2">
                <input
                  value={newBatchName}
                  onChange={e => setNewBatchName(e.target.value)}
                  placeholder="e.g. Batch 2027 - IT"
                />
                <button className="button secondary" disabled={!newBatchName.trim() || busy}>
                  Create batch
                </button>
              </div>
            </Field>
          </form>
        </section>
      </div>

      <section className="card editor-card">
        <div className="section-top mb-4">
          <div>
            <h3>Pick individual students ({selectedIds.length} selected · {assignedSet.size} already assigned)</h3>
          </div>
          <div className="flex items-center gap-3">
            <div className="search-input">
              <Search size={16} />
              <input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search by admission no, name, class…"
                aria-label="Search students to assign"
              />
            </div>
            <button
              type="button"
              className="button"
              disabled={!selectedIds.length || busy}
              onClick={() => handleAssign({ userIds: selectedIds })}
            >
              <Users size={16} /> Assign selected ({selectedIds.length})
            </button>
          </div>
        </div>

        <div className="table-scroll">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Select</th>
                <th>Student</th>
                <th>Email</th>
                <th>College</th>
                <th>Batch</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredStudents.map(s => {
                const isAssigned = assignedSet.has(s.id);
                const checked = selectedIds.includes(s.id);
                return (
                  <tr key={s.id} className={checked ? 'your-row' : ''}>
                    <td>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleStudent(s.id)}
                        style={{ width: '18px', height: '18px' }}
                        aria-label={`Select ${s.name}`}
                      />
                    </td>
                    <td><strong>{s.name}</strong><small>{[s.admissionNo, s.className].filter(Boolean).join(' · ')}</small></td>
                    <td>{s.email || '—'}</td>
                    <td>{s.college || '—'}</td>
                    <td>{s.batch?.name || '—'}</td>
                    <td>
                      {isAssigned ? <Tag tone="sage">Assigned</Tag> : <Tag>Unassigned</Tag>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

// 4. Admin Test Monitor & Results
export function AdminTestMonitor() {
  const { id } = useParams();
  const statusRes = useResource(`/admin/tests/${id}/status`, 5000);
  const [page, setPage] = useState(1);
  const resultsRes = useResource(`/admin/tests/${id}/results?page=${page}&limit=20`, 5000);
  const { notify } = useApp();

  const [tab, setTab] = useState('monitor'); // 'monitor' | 'results'
  const [drawerAttemptId, setDrawerAttemptId] = useState(null);
  const [eventsData, setEventsData] = useState(null);
  const [eventsLoading, setEventsLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);

  async function openEventsDrawer(attemptId) {
    setDrawerAttemptId(attemptId);
    setEventsLoading(true);
    try {
      const data = await api(`/admin/attempts/${attemptId}/events`);
      setEventsData(data);
    } catch (err) {
      notify(err.message);
      setDrawerAttemptId(null);
    } finally {
      setEventsLoading(false);
    }
  }

  async function extendTime(assignmentId) {
    setBusyId(assignmentId);
    try {
      const assignment = await api(`/admin/assignments/${assignmentId}/extend-time`, { method: 'POST', body: { extraTimeMin: 10 } });
      notify(assignment.endsAt ? `Deadline: ${new Date(assignment.endsAt).toLocaleString()}.` : 'Added 10 minutes for the next attempt, within the test window.');
      statusRes.refresh();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function grantReattempt(assignmentId) {
    setBusyId(assignmentId);
    try {
      await api(`/admin/assignments/${assignmentId}/grant-reattempt`, { method: 'POST', body: { extraAttempts: 1 } });
      notify('Granted +1 extra attempt.');
      statusRes.refresh();
    } catch (err) {
      notify(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleManualRelease() {
    if (!statusRes.data?.test) return;
    const t = statusRes.data.test;
    try {
      await api(`/admin/tests/${id}`, {
        method: 'PUT',
        body: { resultsReleased: !t.resultsReleased },
      });
      notify(!t.resultsReleased ? 'Results released to students.' : 'Results hidden from students.');
      statusRes.refresh();
    } catch (err) {
      notify(err.message);
    }
  }

  async function downloadCsv() {
    try {
      const res = await requestApi(`/admin/tests/${id}/results.csv`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `test-${id}-results.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      notify('Failed to download CSV.');
    }
  }

  if (statusRes.loading) return <Loading />;
  if (statusRes.error) return <ErrorState error={statusRes.error} retry={statusRes.refresh} />;

  const { test, students } = statusRes.data;

  return (
    <div className="animate-in">
      <Link className="back-link" to="/admin/tests">
        <ArrowLeft size={15} /> Back to assigned tests
      </Link>
      <PageHeading
        eyebrow="LIVE PROCTOR MONITOR & RESULTS"
        title={test.title}
        description={`${students.length} assigned · Window: ${new Date(test.opensAt).toLocaleString()} – ${new Date(test.closesAt).toLocaleString()}`}
      >
        <div className="flex gap-3 flex-wrap">
          {test.showResults === 'MANUAL' && (
            <button className="button secondary" onClick={toggleManualRelease}>
              {test.resultsReleased ? <Lock size={15} /> : <Unlock size={15} />}
              {test.resultsReleased ? 'Hide results' : 'Release results'}
            </button>
          )}
          <button className="button secondary" onClick={() => { statusRes.refresh(); resultsRes.refresh(); }}>
            <RotateCcw size={15} /> Refresh
          </button>
          <button className="button" onClick={downloadCsv}>
            <Download size={15} /> Export CSV
          </button>
        </div>
      </PageHeading>

      <div className="tabs mb-6">
        <button className={tab === 'monitor' ? 'selected' : ''} onClick={() => setTab('monitor')}>
          Live Candidate Status ({students.length})
        </button>
        <button className={tab === 'results' ? 'selected' : ''} onClick={() => setTab('results')}>
          Completed Results ({resultsRes.data?.totalCount || 0})
        </button>
      </div>

      {tab === 'monitor' ? (
        <section className="card">
          <div className="table-scroll">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Student</th>
                  <th>Status</th>
                  <th>Score</th>
                  <th>Violations</th>
                  <th>Attempts</th>
                  <th>Extra Time</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {students.map(row => (
                  <tr key={row.assignmentId}>
                    <td>
                      <strong>{row.user.name}</strong>
                      <small>{row.user.email} · {row.user.college || 'No college'}</small>
                    </td>
                    <td>
                      <Tag
                        tone={
                          row.status === 'SUBMITTED'
                            ? 'sage'
                            : row.status === 'IN_PROGRESS'
                            ? 'sand'
                            : row.status === 'AUTO_SUBMITTED'
                            ? 'peach'
                            : ''
                        }
                      >
                        {row.status}
                      </Tag>
                    </td>
                    <td>
                      {row.score !== null ? <strong>{row.score} / {row.total}</strong> : '—'}
                    </td>
                    <td>
                      <span className={row.violationCount > 0 ? 'danger-text font-semibold' : ''}>
                        {row.violationCount} / {test.maxViolations}
                      </span>
                    </td>
                    <td>
                      {row.attemptsUsed} / {row.attemptsAllowed}
                    </td>
                    <td>
                      +{row.extraTimeMin} min
                    </td>
                    <td>
                      <div className="flex gap-2">
                        <button
                          className="button secondary small-button"
                          disabled={busyId === row.assignmentId}
                          onClick={() => extendTime(row.assignmentId)}
                        >
                          <Clock3 size={13} /> +10m
                        </button>
                        <button
                          className="button secondary small-button"
                          disabled={busyId === row.assignmentId}
                          onClick={() => grantReattempt(row.assignmentId)}
                        >
                          <RotateCcw size={13} /> +1 Attempt
                        </button>
                        {row.attemptId && (
                          <button
                            className="button secondary small-button"
                            onClick={() => openEventsDrawer(row.attemptId)}
                          >
                            <ShieldAlert size={13} /> Proctor Log ({row.violationCount})
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="card">
          {resultsRes.loading ? (
            <Loading />
          ) : resultsRes.error ? (
            <ErrorState error={resultsRes.error} retry={resultsRes.refresh} />
          ) : !resultsRes.data?.results?.length ? (
            <Empty title="No submitted attempts yet">Completed student attempts will appear here.</Empty>
          ) : (
            <div className="table-scroll">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Status</th>
                    <th>Score</th>
                    <th>Accuracy</th>
                    <th>Outcome</th>
                    <th>Time Taken</th>
                    <th>Violations</th>
                    <th>Proctor Log</th>
                  </tr>
                </thead>
                <tbody>
                  {resultsRes.data.results.map(r => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.user?.name}</strong>
                        <small>{r.user?.email} · {r.user?.college}</small>
                      </td>
                      <td><Tag tone={r.status === 'SUBMITTED' ? 'sage' : 'peach'}>{r.status}</Tag></td>
                      <td><strong>{r.score} / {r.total}</strong></td>
                      <td>{r.accuracy}%</td>
                      <td>
                        <Tag tone={r.passed ? 'sage' : 'peach'}>
                          {r.passed ? 'PASSED' : 'FAILED'}
                        </Tag>
                      </td>
                      <td>{Math.floor(r.timeTakenSec / 60)}m {r.timeTakenSec % 60}s</td>
                      <td>{r.violationCount}</td>
                      <td>
                        <button className="button secondary small-button" onClick={() => openEventsDrawer(r.id)}>
                          <ShieldAlert size={13} /> Events
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {resultsRes.data?.totalPages > 1 && (
            <div className="flex items-center justify-end gap-3 p-4" aria-label="Results pagination">
              <button className="button secondary small-button" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span>Page {page} of {resultsRes.data.totalPages}</span>
              <button className="button secondary small-button" disabled={page >= resultsRes.data.totalPages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          )}
        </section>
      )}

      {/* Proctor Event Log Drawer / Modal */}
      {drawerAttemptId && (
        <div className="modal-backdrop" onClick={() => setDrawerAttemptId(null)}>
          <section
            className="modal card"
            style={{ maxWidth: '580px' }}
            role="dialog"
            aria-modal="true"
            aria-label="Proctoring Event Log"
            onClick={e => e.stopPropagation()}
          >
            <div className="section-top">
              <h2>Proctoring Event Log</h2>
              <button className="icon-button" onClick={() => setDrawerAttemptId(null)}>
                <X size={18} />
              </button>
            </div>
            {eventsLoading ? (
              <Loading />
            ) : eventsData ? (
              <div className="mt-4">
                <p className="muted text-sm mb-4">
                  Candidate: <strong>{eventsData.user?.name}</strong> ({eventsData.user?.email}) · Status:{' '}
                  <Tag>{eventsData.status}</Tag> · Violations: <strong>{eventsData.violationCount}</strong> / {eventsData.test?.maxViolations}
                </p>
                {!eventsData.events?.length ? (
                  <div className="info-note">
                    <CheckCircle2 size={17} />
                    <p>Clean session! Zero proctoring violations recorded for this attempt.</p>
                  </div>
                ) : (
                  <div className="table-scroll" style={{ maxHeight: '320px', overflowY: 'auto' }}>
                    <table>
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Violation Type</th>
                          <th>Timestamp</th>
                        </tr>
                      </thead>
                      <tbody>
                        {eventsData.events.map((ev, i) => (
                          <tr key={ev.id}>
                            <td>{i + 1}</td>
                            <td><Tag tone="peach">{ev.type}</Tag></td>
                            <td>{new Date(ev.createdAt).toLocaleTimeString()}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
