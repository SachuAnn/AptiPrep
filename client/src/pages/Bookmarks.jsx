import { useState } from 'react';
import { Bookmark, Check, Save, Trash2 } from 'lucide-react';
import { api, optionsOf, useResource } from '../lib';
import { useApp } from '../context';
import { ConfirmDialog, Empty, ErrorState, Field, LinkButton, Loading, PageHeading, Tag } from '../components/UI';

function BookmarkCard({ bookmark, refresh, onRemove }) {
  const { notify } = useApp(), [note, setNote] = useState(bookmark.note), [busy, setBusy] = useState(false), [saved, setSaved] = useState(bookmark.note);
  const q = bookmark.question;
  async function save() {
    setBusy(true);
    try { await api('/bookmarks', { method: 'POST', body: { questionId: q.id, note } }); setSaved(note); notify('Your note is saved.'); }
    catch (err) { notify(err.message); } finally { setBusy(false); }
  }
  return <article className="card bookmark-card"><div className="section-top"><div className="flex gap-2"><Tag tone="sage">{q.category}</Tag><Tag>{q.difficulty}</Tag></div><button className="icon-button" aria-label={`Remove bookmark: ${q.text}`} onClick={() => onRemove(bookmark)}><Trash2 size={17} /></button></div><h3>{q.text}</h3><div className="bookmark-options">{optionsOf(q).map((o, i) => <p key={i} className={q.correctIndex === i ? 'right-answer' : ''}><span>{'ABCD'[i]}</span>{o}{q.correctIndex === i && <Check size={15} />}</p>)}</div>{q.explanation && <div className="explanation"><strong>A little reminder</strong><p>{q.explanation}</p></div>}<Field label="A note to your future self"><textarea rows={3} value={note} maxLength={2000} onChange={e => setNote(e.target.value)} placeholder="A shortcut, an insight, something to remember…" /></Field><div className="flex justify-between items-center mt-3"><small className="muted">{note.length}/2000 characters</small><button className="button secondary small-button" disabled={busy || note === saved} onClick={save}><Save size={15} />{busy ? 'Saving…' : note === saved ? 'Note saved' : 'Save note'}</button></div></article>;
}
export default function Bookmarks() {
  const { data, loading, error, refresh } = useResource('/bookmarks'), { notify } = useApp();
  const [deleting, setDeleting] = useState(null), [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try { await api(`/bookmarks/${deleting.id}`, { method: 'DELETE' }); setDeleting(null); refresh(); notify('Bookmark removed.'); }
    catch (err) { notify(err.message); } finally { setBusy(false); }
  }
  return <div className="animate-in"><PageHeading eyebrow="WORTH ANOTHER LOOK" title="Keep the good lessons close." description="Your saved questions, useful insights, and little notes to your future self.">{data && <span className="count-chip"><Bookmark size={16} />{data.length} saved</span>}</PageHeading>{loading ? <Loading /> : error ? <ErrorState error={error} retry={refresh} /> : data.length ? <div className="bookmarks-grid">{data.map(b => <BookmarkCard key={b.id} bookmark={b} refresh={refresh} onRemove={setDeleting} />)}</div> : <section className="card"><Empty title="A home for your “aha” moments." action={<LinkButton to="/practice">Find your first one</LinkButton>}>Save a question from your results to revisit it here. Add a note to remember what clicked.</Empty></section>}
    {deleting && <ConfirmDialog title="Let this bookmark go?" onCancel={() => setDeleting(null)} onConfirm={remove} busy={busy} confirmLabel="Remove bookmark">Your personal note for this question will also be removed.</ConfirmDialog>}
  </div>;
}
