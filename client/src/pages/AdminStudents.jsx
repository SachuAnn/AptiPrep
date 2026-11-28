import { useState } from 'react';
import { ArrowUpRight, Download, Upload } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ConfirmDialog, Empty, ErrorState, Field, Loading, PageHeading, Tag } from '../components/UI';
import { api, requestApi, useResource } from '../lib';

const dateTime = value => value ? new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '—';

function StudentUpload({ onUploaded }) {
  const [file, setFile] = useState(null), [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(null);

  async function upload(event) {
    event.preventDefault();
    if (!file) return;
    setResult(null);
    setError(null);
    if (file.size > 5 * 1024 * 1024) { setError(new Error('Choose a file up to 5 MB.')); return; }
    setBusy(true);
    try {
      const response = await requestApi(`/admin/students/upload?${new URLSearchParams({ fileName: file.name })}`, {
        method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file,
      });
      setResult(await response.json());
      onUploaded();
    } catch (error) { setError(error); }
    finally { setBusy(false); }
  }

  return <section id="upload-student-list" className="card editor-card mb-5" aria-labelledby="student-upload-title">
    <h2 id="student-upload-title">Upload Student List</h2>
    <p className="muted text-sm mt-2">Use the first worksheet with the headers Admission No, Student Name, Class/Course, Phone, and Email. Format admission numbers and phone numbers as text to keep leading zeros.</p>
    <form onSubmit={upload} className="import-upload-row">
      <Field label="Student list file" hint=".xlsx, .xls, or .csv · up to 5 MB · up to 5,000 students">
        <input type="file" accept=".xlsx,.xls,.csv" required disabled={busy} onChange={event => { setFile(event.target.files?.[0] || null); setResult(null); setError(null); }} />
      </Field>
      <button className="button" disabled={!file || busy}><Upload size={16} />{busy ? 'Importing…' : 'Upload Student List'}</button>
    </form>
    {error && <ErrorState error={error} />}
    {result && <div className="form-stack mt-4">
      <p role="status" className="info-note"><strong>{result.added} added · {result.updated} updated · {result.skipped} skipped</strong>
        {result.unchanged > 0 && ` (${result.unchanged} unchanged)`}</p>
      {!!result.issues.length && <details open>
        <summary>{result.issueCount} rows need attention</summary>
        <ul className="list-disc pl-5 mt-2">
          {result.issues.map(item => <li key={item.row}>Row {item.row} — {item.message}</li>)}
        </ul>
        {result.issueCount > result.issues.length && <p className="muted">Showing the first {result.issues.length} issues.</p>}
      </details>}
      {!!result.preview.length && <div className="table-scroll"><table>
        <caption className="text-left">Import preview ({result.preview.length} rows)</caption>
        <thead><tr><th>Admission No</th><th>Student Name</th><th>Class/Course</th><th>Phone</th><th>Email</th><th>Result</th></tr></thead>
        <tbody>{result.preview.map(row => <tr key={row.admissionNo}><td>{row.admissionNo}</td><td>{row.name}</td><td>{row.className || '—'}</td><td>{row.phone || '—'}</td><td>{row.email || '—'}</td><td>{row.action}</td></tr>)}</tbody>
      </table></div>}
    </div>}
  </section>;
}

const actionLabels = { reset: 'Reset password', disable: 'Disable account', enable: 'Enable account', delete: 'Delete student' };

export default function AdminStudents() {
  const [search, setSearch] = useState(''), [status, setStatus] = useState('all'), [batch, setBatch] = useState(''), [page, setPage] = useState(1);
  const [action, setAction] = useState(null), [busy, setBusy] = useState(false), [exporting, setExporting] = useState(false);
  const [error, setError] = useState(null), [notice, setNotice] = useState(''), [resetLink, setResetLink] = useState(null);
  const filters = new URLSearchParams({ search: search.trim(), status, batch });
  const { data, loading, error: loadError, refresh } = useResource(`/admin/students?${filters}&page=${page}`);

  async function exportExcel() {
    setError(null);
    setExporting(true);
    try {
      const response = await requestApi(`/admin/students/export?${filters}`);
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'aptiprep-students.xlsx';
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) { setError(error); }
    finally { setExporting(false); }
  }

  async function runAction() {
    const { kind, row } = action;
    const path = `/admin/students/${row.id}`;
    setBusy(true);
    setError(null);
    setNotice('');
    setResetLink(null);
    try {
      if (kind === 'reset') {
        const reset = await api(`${path}/reset`, { method: 'POST' });
        setResetLink({ ...reset, name: row.name, url: new URL(reset.path, window.location.origin).href });
      } else if (kind === 'delete') {
        await api(path, { method: 'DELETE' });
        setNotice(`${row.name} was removed from the student list.`);
        if (page > 1 && data.students.length === 1) setPage(page - 1);
      } else {
        await api(path, { method: 'PATCH', body: { disabled: kind === 'disable' } });
        setNotice(`${row.name}’s account was ${kind === 'disable' ? 'disabled' : 'enabled'}.`);
      }
      refresh();
    } catch (error) { setError(error); }
    finally { setBusy(false); setAction(null); }
  }

  return <div>
    <PageHeading title="Students" description="Manage the admission numbers students use to sign in and view their registration status.">
      <button className="button secondary" type="button" disabled={exporting} onClick={exportExcel}><Download size={16} />{exporting ? 'Exporting…' : 'Export to Excel'}</button>
    </PageHeading>
    <StudentUpload onUploaded={() => { setPage(1); refresh(); }} />
    {error && <ErrorState error={error} />}
    {notice && <p className="info-note mb-4" role="status">{notice}</p>}
    {resetLink && <section className="card editor-card form-stack mb-4" aria-label="Password reset link">
      <h3>Reset link for {resetLink.name}</h3>
      <p className="muted text-sm">Share this one-time link directly with the student. It expires at {dateTime(resetLink.expiresAt)}.</p>
      <Field label="One-time reset link"><input readOnly value={resetLink.url} onFocus={event => event.target.select()} /></Field>
      <div className="flex flex-wrap gap-3">
        <button type="button" className="button" onClick={async () => {
          try { await navigator.clipboard.writeText(resetLink.url); setNotice('Reset link copied.'); }
          catch { setNotice('Select the link and copy it from the field.'); }
        }}>Copy link</button>
        <button type="button" className="button secondary" onClick={() => setResetLink(null)}>Dismiss</button>
      </div>
    </section>}
    <div className="three-fields mb-5">
      <Field label="Search students"><input type="search" value={search} maxLength={160} placeholder="Admission no, name, class, phone or email" onChange={event => { setSearch(event.target.value); setPage(1); }} /></Field>
      <Field label="Registration status"><select value={status} onChange={event => { setStatus(event.target.value); setPage(1); }}>
        <option value="all">All students</option><option value="registered">Registered</option><option value="unregistered">Not registered</option>
      </select></Field>
      <Field label="Batch"><select value={batch} onChange={event => { setBatch(event.target.value); setPage(1); }}>
        <option value="">All batches</option><option value="unassigned">No batch</option>
        {data?.batches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></Field>
    </div>

    <section className="card attempts-card" aria-label="Student roster">
      {loading ? <Loading /> : loadError ? <ErrorState error={loadError} retry={refresh} /> : data.students.length ? <>
        <p className="muted text-sm" role="status">{data.count} student{data.count === 1 ? '' : 's'}</p>
        <div className="table-scroll"><table>
          <thead><tr><th>Admission No</th><th>Student Name</th><th>Class/Course</th><th>Phone</th><th>Email</th><th>Registration Status</th><th>Registered Date</th><th>Last Login</th><th>Actions</th></tr></thead>
          <tbody>{data.students.map(row => <tr key={row.id}>
            <td>{row.admissionNo}</td><td><strong>{row.name}</strong>{row.user.batch && <small>{row.user.batch.name}</small>}</td>
            <td>{row.className || '—'}</td><td>{row.phone || '—'}</td><td>{row.email || '—'}</td>
            <td><Tag tone={row.isRegistered ? 'sage' : ''}>{row.isRegistered ? 'Registered' : 'Not registered'}</Tag>
              {row.disabledAt && <small>Disabled</small>}{row.resetRequestedAt && <small>Reset requested</small>}{row.resetRequired && <small>Reset pending</small>}</td>
            <td>{dateTime(row.registeredAt)}</td><td>{dateTime(row.lastLoginAt)}</td>
            <td><div className="flex flex-wrap gap-2 min-w-48">
              {row.isRegistered && !row.disabledAt && <button type="button" className="text-button" onClick={() => setAction({ kind: 'reset', row })}>Reset password</button>}
              <button type="button" className="text-button" onClick={() => setAction({ kind: row.disabledAt ? 'enable' : 'disable', row })}>{row.disabledAt ? 'Enable account' : 'Disable account'}</button>
              <button type="button" className="text-button danger-text" onClick={() => setAction({ kind: 'delete', row })}>Delete</button>
              <Link className="text-button" to={`/admin/marks?${new URLSearchParams({ search: row.user.email })}`}>View marks <ArrowUpRight size={14} /></Link>
            </div></td>
          </tr>)}</tbody>
        </table></div>
        {data.pages > 1 && <div className="flex flex-wrap items-center gap-3 my-4" aria-label="Student list pages">
          <button className="button secondary small-button" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {data.pages}</span>
          <button className="button secondary small-button" type="button" disabled={page >= data.pages} onClick={() => setPage(page + 1)}>Next</button>
        </div>}
      </> : <Empty title={search || batch || status !== 'all' ? 'No matching students' : 'No students uploaded yet'}>
        {search || batch || status !== 'all' ? 'Try another search or filter.' : 'Upload a student list to make admission numbers eligible for registration.'}
      </Empty>}
    </section>

    {action && <ConfirmDialog title={`${actionLabels[action.kind]}?`} confirmLabel={actionLabels[action.kind]} busy={busy}
      onCancel={() => { if (!busy) setAction(null); }} onConfirm={runAction}>
      {action.kind === 'delete' ? `Remove ${action.row.name} from the roster and revoke access. Existing assessment records are retained.`
        : action.kind === 'reset' ? `Create a one-time reset link for ${action.row.name} and end their active session.`
          : `${actionLabels[action.kind]} for ${action.row.name}.`}
    </ConfirmDialog>}
  </div>;
}
