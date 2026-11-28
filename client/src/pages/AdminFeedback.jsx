import { useState } from 'react';
import { useResource } from '../lib';
import { Empty, ErrorState, Field, Loading, PageHeading, Tag } from '../components/UI';

export default function AdminFeedback() {
  const [testId, setTestId] = useState(''), [rating, setRating] = useState(''), [page, setPage] = useState(1);
  const tests = useResource('/admin/tests');
  const query = new URLSearchParams({ page, ...(testId && { testId }), ...(rating && { rating }) });
  const { data, loading, error, refresh } = useResource(`/admin/feedback?${query}`);
  return <div className="animate-in">
    <PageHeading title="Test feedback" description="Read attendees’ experiences and suggestions after practice and assigned tests." />
    <section className="card editor-card mb-6"><div className="two-fields">
      <Field label="Filter feedback by test"><select value={testId} onChange={event => { setTestId(event.target.value); setPage(1); }}><option value="">All tests, including practice</option>{tests.data?.map(test => <option key={test.id} value={test.id}>{test.title}</option>)}</select></Field>
      <Field label="Filter feedback by rating"><select value={rating} onChange={event => { setRating(event.target.value); setPage(1); }}><option value="">All ratings</option>{[1, 2, 3, 4, 5].map(n => <option value={n} key={n}>{n} / 5</option>)}</select></Field>
    </div>{tests.error && <ErrorState error={tests.error} retry={tests.refresh} />}</section>
    {loading ? <Loading /> : error ? <ErrorState error={error} retry={refresh} /> : <>
      <div className="section-top mb-4"><p role="status">{data.count} response(s) · Average rating: {data.averageRating == null ? '—' : `${data.averageRating.toFixed(1)} / 5`}</p><button className="button secondary small-button" onClick={refresh}>Refresh feedback</button></div>
      {!data.feedback.length ? <section className="card"><Empty title="No feedback yet">Attendee responses will appear here after they submit feedback on a completed test.</Empty></section> : <div className="form-stack">{data.feedback.map(row => <article className="card editor-card" key={row.id}>
        <div className="section-top"><div><h3>{row.attempt.test?.title || `${row.attempt.category} practice`}</h3><p className="muted text-sm">{row.attempt.user.name} · {row.attempt.user.email}</p></div><Tag>{row.rating} / 5</Tag></div>
        <div className="two-fields mt-4"><div><h4>Experience</h4><p className="feedback-text">{row.experience || 'No comment provided.'}</p></div><div><h4>Suggestions</h4><p className="feedback-text">{row.suggestions || 'No suggestions provided.'}</p></div></div>
        <p className="muted text-sm mt-3">Updated {new Date(row.updatedAt).toLocaleString()}</p>
      </article>)}</div>}
      <div className="flex items-center gap-3 mt-6"><button className="button secondary" disabled={page === 1} onClick={() => setPage(n => n - 1)}>Previous</button><span>Page {page} of {data.totalPages}</span><button className="button secondary" disabled={page >= data.totalPages} onClick={() => setPage(n => n + 1)}>Next</button></div>
    </>}
  </div>;
}
