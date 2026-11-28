import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { Bookmark, Check, X, Minus, Clock3, ArrowUpRight, RotateCcw, Sparkles, AlertTriangle } from 'lucide-react';
import { api, minutes, optionsOf, useResource, percent } from '../lib';
import { useApp } from '../context';
import TestFeedback from '../components/TestFeedback';
import { Empty, ErrorState, Loading, PageHeading, Tag } from '../components/UI';

export default function Result() {
  const { id } = useParams(), { data, loading, error, refresh } = useResource(`/attempts/${id}`), bookmarks = useResource('/bookmarks');
  const { notify } = useApp(), [filter, setFilter] = useState('All questions'), [saving, setSaving] = useState(null);
  if (loading) return <Loading />; if (error) return <ErrorState error={error} retry={refresh} />;
  if (data.testId) return <Navigate to={`/assigned-results/${id}`} replace />;
  const wrong = data.answers.filter(a => a.selectedIndex !== null && a.selectedIndex !== a.question.correctIndex && a.questionId);
  const filtered = data.answers.filter(a => filter === 'All questions' || (filter === 'Correct' ? a.selectedIndex === a.question.correctIndex : filter === 'Incorrect' ? a.selectedIndex !== null && a.selectedIndex !== a.question.correctIndex : a.selectedIndex === null));
  async function bookmark(a) {
    setSaving(a.id);
    try { await api('/bookmarks', { method: 'POST', body: { questionId: a.questionId } }); bookmarks.refresh(); notify('Saved for another look.'); } catch (err) { notify(err.message); } finally { setSaving(null); }
  }
  return <div className="animate-in"><PageHeading eyebrow="EVERY ATTEMPT IS A STEP FORWARD" title="Look at you, showing up." description={`${data.category} · ${data.total} questions · Here’s what you can take into your next session.`}><Link to="/practice" className="button secondary">Keep the momentum <ArrowUpRight size={16} /></Link></PageHeading>
    <TestFeedback key={id} attemptId={id} />
    <section className="result-banner"><div className="result-score"><span className="eyebrow">YOUR SCORE</span><strong>{data.score}<span> / {data.total}</span></strong><small>{percent(data.score, data.total)}% · includes negative marking</small></div><div className="result-message"><Sparkles size={25} /><h2>{data.accuracy >= 80 ? 'That’s confidence in the making.' : 'Progress starts with understanding.'}</h2><p>Take the wins. Learn from the misses. Come back a little stronger.</p><span><Clock3 size={14} /> {minutes(data.timeTakenSec)} spent learning · {data.tabSwitches} tab switches</span></div><div className="accuracy-bubble"><strong>{data.accuracy}%</strong><span>accuracy</span></div></section>
    <div className="result-stats">{[[Check, data.correct, 'Correct', 'sage'], [X, data.wrong, 'Incorrect', 'peach'], [Minus, data.skipped, 'Skipped', 'sand']].map(([I, n, label, tone]) => <div className="card" key={label}><span className={`icon-tile ${tone}`}><I size={20} /></span><strong>{n}</strong><span>{label}</span></div>)}</div>
    {data.tabSwitches > 0 && <div className="info-note mb-6"><AlertTriangle size={17} /><p>You switched away from the test {data.tabSwitches} time(s). This is recorded for reflection and does not affect your score.</p></div>}
    <div className="section-heading"><div><h2>A little clarity for next time.</h2><p className="muted">Understand the thinking behind each answer.</p></div>{wrong.length > 0 && <Link className="button secondary" to={`/practice?ids=${wrong.map(a => a.questionId).join(',')}`}><RotateCcw size={16} />Retake wrong questions ({wrong.length})</Link>}</div>
    <div className="tabs mb-6" aria-label="Filter reviewed answers">{['All questions', 'Correct', 'Incorrect', 'Skipped'].map(f => <button key={f} className={f === filter ? 'selected' : ''} onClick={() => setFilter(f)}>{f}</button>)}</div>
    {bookmarks.error && <ErrorState error={bookmarks.error} retry={bookmarks.refresh} />}
    <div className="solutions">{filtered.length ? filtered.map(a => { const q = a.question, status = a.selectedIndex === null ? 'Skipped' : a.selectedIndex === q.correctIndex ? 'Correct' : 'Incorrect', saved = bookmarks.data?.some(b => b.questionId === a.questionId); return <article className="card solution-card" key={a.id}><div className="section-top"><div className="flex items-center gap-3"><span className="eyebrow">QUESTION {data.answers.indexOf(a) + 1}</span><Tag tone={status === 'Correct' ? 'sage' : status === 'Incorrect' ? 'peach' : 'sand'}>{status}</Tag><Tag>{q.difficulty}</Tag></div><button className="text-button" disabled={saving === a.id || saved || !a.questionId || bookmarks.loading} onClick={() => bookmark(a)}><Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />{!a.questionId ? 'Question removed' : saving === a.id ? 'Saving…' : saved ? 'Saved' : 'Save question'}</button></div><h3>{q.text}</h3><div className="solution-options">{optionsOf(q).map((o, i) => <div key={i} className={`${i === q.correctIndex ? 'correct-option' : ''} ${a.selectedIndex === i && i !== q.correctIndex ? 'wrong-option' : ''}`}><span>{'ABCD'[i]}</span><p>{o}</p>{i === q.correctIndex && <Check size={17} />}{a.selectedIndex === i && <small>Your answer</small>}</div>)}</div><div className="explanation"><strong>The thinking behind it</strong><p>{q.explanation}</p></div></article>; }) : <Empty title="Nothing in this category">Choose another answer filter.</Empty>}</div>
  </div>;
}
