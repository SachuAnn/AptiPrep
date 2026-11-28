import { useState } from 'react';
import { Download, FileText, Trash2, Upload } from 'lucide-react';
import { api, downloadMaterial, uploadMaterial, useResource } from '../lib';
import { ConfirmDialog, Empty, ErrorState, Field, Loading, PageHeading } from '../components/UI';

const types = { 'question-guides': ['QUESTION_GUIDE', 'Question guides'], syllabus: ['SYLLABUS', 'Syllabi'] };

export function Materials({ manage = false, initial = 'question-guides' }) {
  return <MaterialLibrary key={initial} manage={manage} initial={initial} />;
}

function MaterialLibrary({ manage, initial }) {
  const [category, setCategory] = useState(initial);
  const [kind, label] = types[category];
  const { data, loading, error, refresh } = useResource(`/materials?kind=${kind}`);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(null);
  const [notice, setNotice] = useState('');

  async function upload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const file = values.get('file');
    setActionError(null);
    setNotice('');
    if (!file?.size || file.size > 10 * 1024 * 1024) return setActionError(new Error('Choose a non-empty file up to 10 MB.'));
    setBusy(true);
    try {
      const query = new URLSearchParams({ kind, title: values.get('title'), fileName: file.name });
      await uploadMaterial(query, file);
      form.reset();
      setNotice('Uploaded and available to students.');
      refresh();
    } catch (err) { setActionError(err); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true);
    setActionError(null);
    try {
      await api(`/materials/${removing.id}`, { method: 'DELETE' });
      setNotice('Document removed.');
      refresh();
    } catch (err) { setActionError(err); }
    finally { setRemoving(null); setBusy(false); }
  }

  async function download(material) {
    setActionError(null);
    try { await downloadMaterial(material); }
    catch (err) { setActionError(err); }
  }

  return <div>
    <PageHeading title={manage ? 'Study materials' : 'Study resources'} description={manage ? 'Upload documents for signed-in students.' : 'Download question guides and syllabi shared by your administrator.'} />
    <div className="tabs mb-5" aria-label="Document categories">
      {Object.entries(types).map(([key, [, name]]) => <button key={key} aria-pressed={category === key} className={category === key ? 'selected' : ''} disabled={busy} onClick={() => {
        setCategory(key); setNotice(''); setActionError(null);
      }}>{name}</button>)}
    </div>
    {manage && <form key={kind} className="card admin-upload mb-5" onSubmit={upload}>
      <h2>Upload {kind === 'SYLLABUS' ? 'a syllabus' : 'a question guide'}</h2>
      <div className="two-fields mt-4">
        <Field label="Document title"><input name="title" required maxLength={120} /></Field>
        <Field label="File" hint="PDF, DOCX, TXT, or Markdown · Up to 10 MB"><input name="file" type="file" accept=".pdf,.docx,.txt,.md" required /></Field>
      </div>
      <button className="button mt-4" disabled={busy}><Upload size={16} />{busy ? 'Working…' : 'Upload document'}</button>
    </form>}
    {notice && <p className="info-note mb-4" role="status">{notice}</p>}
    {actionError && <ErrorState error={actionError} />}
    <section className="card attempts-card" aria-label={label}>
      <h2>{label}</h2>
      {loading ? <Loading /> : error ? <ErrorState error={error} retry={refresh} /> : data?.length ? (
        <div className="table-scroll"><table><thead><tr><th>Document</th><th>Uploaded</th><th>Actions</th></tr></thead><tbody>
          {data.map(material => <tr key={material.id}>
            <td className="whitespace-normal"><strong>{material.title}</strong><small>{material.fileName} · {Math.max(1, Math.round(material.size / 1024))} KB</small></td>
            <td>{new Date(material.createdAt).toLocaleDateString()}</td>
            <td><div className="flex gap-3">
              <button className="text-button" onClick={() => download(material)}><Download size={15} />Download<span className="sr-only"> {material.title}</span></button>
              {manage && <button className="icon-button danger-text" aria-label={`Remove ${material.title}`} disabled={busy} onClick={() => setRemoving(material)}><Trash2 size={15} /></button>}
            </div></td>
          </tr>)}
        </tbody></table></div>
      ) : <Empty title={kind === 'SYLLABUS' ? 'No syllabi uploaded' : 'No question guides uploaded'}><FileText size={18} className="mx-auto" /></Empty>}
    </section>
    {removing && <ConfirmDialog title="Remove document?" onCancel={() => setRemoving(null)} onConfirm={remove} busy={busy} confirmLabel="Remove">Students will no longer be able to download “{removing.title}”.</ConfirmDialog>}
  </div>;
}
