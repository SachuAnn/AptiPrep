import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, BookOpen, ClipboardCheck, FileText, GraduationCap, ListChecks, Plus, Send, Trophy, Upload, Users } from 'lucide-react';
import { api, useResource } from '../lib';
import { ConfirmDialog, Empty, ErrorState, Field, Loading, PageHeading, Tag } from '../components/UI';

const actions = [
  ['/admin/students', Users, 'Manage students', 'Find registered students by name or email and open their marks.'],
  ['/admin/tests', ClipboardCheck, 'Assign tests', 'Schedule assessments, choose students or batches, and monitor submissions.'],
  ['/admin/materials/question-guides', BookOpen, 'Upload question guide', 'Share question guides and worked examples with students.'],
  ['/admin/materials/syllabus', GraduationCap, 'Upload syllabus', 'Publish the topics students need to prepare.'],
  ['/admin/marks', ListChecks, 'Review marks', 'See submitted scores and individual answer reports.'],
  ['/admin/marks?view=reports', Send, 'Generate and send reports', 'Review reports and deliver released results to students.'],
  ['/admin/leaderboard', Trophy, 'Student leaderboard', 'Compare performance across assigned tests.'],
  ['/admin/feedback', BookOpen, 'Test feedback', 'Read attendees’ experiences, ratings and suggestions.'],
];

export function AdminDashboard() {
  const { data, loading, error, refresh } = useResource('/admin/workspace/overview');
  return <div className="admin-workspace">
    <PageHeading title="Admin dashboard" description="Manage assessments, study materials, and student results.">
      <div className="flex flex-wrap gap-2">
        <Link className="button secondary" to="/admin/students#upload-student-list"><Upload size={17} />Upload Student List</Link>
        <Link className="button" to="/admin/tests/new"><Plus size={17} />Create test</Link>
      </div>
    </PageHeading>
    {loading && <Loading />}
    {error && <ErrorState error={error} retry={refresh} />}
    {data && <div className="admin-metrics" aria-label="Assessment overview">
      {[[Users, 'Students', data.students, null], [ClipboardCheck, 'Live assigned tests', data.live, data.tests + ' total tests'],
        [ListChecks, 'Submitted attempts', data.submissions, null], [Send, 'Reports sent', data.delivered, null]].map(([Icon, label, value, caption]) => (
        <section className="card admin-metric" key={label}><Icon size={18} /><div><p>{label}</p><strong>{value}</strong>{caption && <small>{caption}</small>}</div></section>
      ))}
    </div>}
    <section aria-labelledby="admin-tools-title">
      <div className="section-heading"><h2 id="admin-tools-title">Manage AptiPrep</h2></div>
      <div className="admin-tools">{actions.map(([to, Icon, title, detail]) => (
        <Link key={to} to={to} className="card admin-tool">
          <span className="icon-tile large sage"><Icon size={22} /></span><ArrowRight className="admin-tool-arrow" size={17} />
          <h3>{title}</h3><p className="muted">{detail}</p>
        </Link>
      ))}</div>
    </section>
  </div>;
}

function TestFilter({ tests, value, onChange }) {
  return <Field label="Assessment"><select value={value} onChange={event => onChange(event.target.value)}>
    <option value="">All assigned tests</option>
    {tests?.map(test => <option key={test.id} value={test.id}>{test.title}</option>)}
  </select></Field>;
}

export function AdminMarks() {
  const [params, setParams] = useSearchParams();
  const reports = params.get('view') === 'reports';
  const testId = params.get('testId') || '';
  const search = params.get('search') || '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const [sending, setSending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [notice, setNotice] = useState('');
  const tests = useResource('/admin/tests');
  const query = new URLSearchParams({ page: String(page), ...(testId && { testId }), ...(search && { search }) });
  const result = useResource(`/admin/workspace/marks?${query}`);

  function changeFilter(key, value) {
    const next = new URLSearchParams(params);
    if (key !== 'page') next.delete('page');
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: key === 'search' });
  }

  async function sendReport() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/admin/workspace/marks/${sending.id}/send`, { method: 'POST', body: {} });
      setNotice(`Report sent to ${sending.user.name}’s AptiPrep dashboard.`);
      result.refresh();
    } catch (error) { setActionError(error); }
    finally { setBusy(false); setSending(null); }
  }

  return <div>
    <PageHeading title={reports ? 'Student reports' : 'Student marks'} description={reports ? 'Preview answer reports and send released reports to each student’s dashboard.' : 'Review submitted attempts across all assigned tests.'} />
    <div className="tabs mb-5" aria-label="Marks and reports">
      <button aria-pressed={!reports} className={!reports ? 'selected' : ''} onClick={() => changeFilter('view', '')}>Marks</button>
      <button aria-pressed={reports} className={reports ? 'selected' : ''} onClick={() => changeFilter('view', 'reports')}>Reports</button>
    </div>
    <div className="two-fields mb-5">
      <TestFilter tests={tests.data} value={testId} onChange={value => changeFilter('testId', value)} />
      <Field label="Find a student"><input value={search} maxLength={120} placeholder="Name or email" onChange={event => changeFilter('search', event.target.value)} /></Field>
    </div>
    {tests.error && <ErrorState error={tests.error} retry={tests.refresh} />}
    {actionError && <ErrorState error={actionError} />}
    {notice && <p className="info-note mb-4" role="status">{notice}</p>}
    <section className="card attempts-card" aria-label="Submitted attempts">
      {result.loading ? <Loading /> : result.error ? <ErrorState error={result.error} retry={result.refresh} /> : result.data?.results.length ? (
        <div className="table-scroll"><table><thead><tr><th>Student</th><th>Assessment</th><th>Marks</th><th>Answers</th><th>Report</th></tr></thead>
          <tbody>{result.data.results.map(row => <tr key={row.id}>
            <td><strong>{row.user.name}</strong><small>{row.user.email}</small></td>
            <td className="whitespace-normal min-w-40">{row.test.title}<small>{new Date(row.submittedAt).toLocaleString()}</small></td>
            <td><strong>{row.score} / {row.total}</strong><small>{row.passed ? 'Passed' : 'Below passing marks'}</small></td>
            <td>{row.correct} correct · {row.wrong} wrong · {row.skipped} skipped</td>
            <td><div className="flex items-center gap-3">
              <Link className="text-button" to={`/assigned-results/${row.id}`} state={{ adminMarks: `/admin/marks?${params}` }}><FileText size={15} />{reports ? 'Generate report' : 'Review report'}<span className="sr-only"> for {row.user.name}</span></Link>
              {row.released ? row.sentAt ? <Tag tone="sage">Sent</Tag> : (
                <button type="button" className="button secondary small-button" onClick={() => { setNotice(''); setSending(row); }}><Send size={14} />Send report<span className="sr-only"> to {row.user.name}</span></button>
              ) : <Link className="text-button" to={`/admin/tests/${row.test.id}/monitor`}>Release pending</Link>}
            </div></td>
          </tr>)}</tbody>
        </table></div>
      ) : <Empty title="No submitted marks">Student attempts will appear here after submission.</Empty>}
      {result.data?.totalPages > 1 && <nav className="flex items-center justify-end gap-3 py-3 text-sm" aria-label="Marks pages">
        <button className="button secondary small-button" disabled={page <= 1} onClick={() => changeFilter('page', page - 1)}>Previous</button>
        <span>Page {page} of {result.data.totalPages}</span>
        <button className="button secondary small-button" disabled={page >= result.data.totalPages} onClick={() => changeFilter('page', page + 1)}>Next</button>
      </nav>}
    </section>
    {sending && <ConfirmDialog title="Send answer report?" onCancel={() => { if (!busy) setSending(null); }} onConfirm={sendReport} busy={busy} confirmLabel="Send report">
      The report for “{sending.test.title}” will be marked as sent on {sending.user.name}’s AptiPrep dashboard.
    </ConfirmDialog>}
  </div>;
}

export function AdminRankings() {
  const [testId, setTestId] = useState('');
  const tests = useResource('/admin/tests');
  const result = useResource(`/admin/workspace/rankings${testId ? `?testId=${encodeURIComponent(testId)}` : ''}`);
  return <div>
    <PageHeading title="Student leaderboard" description="Ranks the top 50 students by their best score in each test, averaged across the tests they completed." />
    <div className="max-w-sm mb-5"><TestFilter tests={tests.data} value={testId} onChange={setTestId} /></div>
    {tests.error && <ErrorState error={tests.error} retry={tests.refresh} />}
    <section className="card attempts-card" aria-label="Student ranking">
      {result.loading ? <Loading /> : result.error ? <ErrorState error={result.error} retry={result.refresh} /> : result.data?.length ? (
        <div className="table-scroll"><table><thead><tr><th>Rank</th><th>Student</th><th>Tests completed</th><th>Average score</th></tr></thead>
          <tbody>{result.data.map((student, i) => <tr key={student.id}>
            <td><Tag tone={i < 3 ? 'sage' : ''}>{i + 1}</Tag></td><td><strong>{student.name}</strong><small>{student.college || '—'}</small></td>
            <td>{student.tests}</td><td><strong>{student.average}%</strong></td>
          </tr>)}</tbody>
        </table></div>
      ) : <Empty title="No rankings yet">Rankings appear once students submit their assigned tests.</Empty>}
    </section>
  </div>;
}
