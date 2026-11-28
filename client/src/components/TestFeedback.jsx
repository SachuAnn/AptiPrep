import { useEffect, useState } from 'react';
import { MessageSquare, CheckCircle2 } from 'lucide-react';
import { api, useResource } from '../lib';
import { ErrorState, Field } from './UI';

export default function TestFeedback({ attemptId }) {
  const { data, loading, error, refresh } = useResource(`/attempts/${attemptId}/feedback`);
  const [form, setForm] = useState({ rating: '', experience: '', suggestions: '' });
  const [busy, setBusy] = useState(false), [saved, setSaved] = useState(false), [saveError, setSaveError] = useState(null);
  useEffect(() => {
    if (data?.feedback) {
      const { rating, experience, suggestions } = data.feedback;
      setForm({ rating: String(rating), experience, suggestions });
      setSaved(true);
    }
  }, [data]);
  function change(event) {
    setForm(previous => ({ ...previous, [event.target.name]: event.target.value }));
    setSaved(false);
  }
  async function submit(event) {
    event.preventDefault(); setBusy(true); setSaveError(null);
    try {
      await api(`/attempts/${attemptId}/feedback`, { method: 'PUT', body: { ...form, rating: Number(form.rating) } });
      setSaved(true);
    } catch (err) { setSaveError(err); }
    finally { setBusy(false); }
  }
  return <section className="card editor-card test-feedback print:hidden" aria-labelledby={`feedback-${attemptId}`}>
    <div className="section-top"><h2 id={`feedback-${attemptId}`}><MessageSquare size={20} className="inline mr-2" />How was your test?</h2><span className="tag">Optional feedback</span></div>
    <p className="muted text-sm mt-2">Tell us about your experience and what we could improve. Your administrator can read your feedback. It does not affect your score.</p>
    {loading ? <p role="status" className="muted mt-3">Loading feedback…</p> : error ? <ErrorState error={error} retry={refresh} /> : <form onSubmit={submit} className="form-stack mt-4">
      <fieldset disabled={busy} className="form-stack">
        <Field label="Overall test experience"><select name="rating" required value={form.rating} onChange={change}>
          <option value="">Choose a rating</option>{['Poor', 'Fair', 'Okay', 'Good', 'Excellent'].map((label, i) => <option key={i} value={i + 1}>{i + 1} / 5 — {label}</option>)}
        </select></Field>
        <div className="two-fields">
          <Field label="Your experience (optional)"><textarea name="experience" rows={3} maxLength={2000} value={form.experience} onChange={change} placeholder="How did the questions, timing and test screen feel?" /></Field>
          <Field label="Suggestions (optional)"><textarea name="suggestions" rows={3} maxLength={2000} value={form.suggestions} onChange={change} placeholder="What would make your next test better?" /></Field>
        </div>
        {saveError && <ErrorState error={saveError} />}
        <div className="flex items-center gap-3 flex-wrap"><button className="button" disabled={saved}>{busy ? 'Saving…' : saved ? 'Feedback saved' : data?.feedback ? 'Update feedback' : 'Send feedback'}</button>
          {saved && <p className="text-sm" role="status"><CheckCircle2 size={16} className="inline mr-1" />Thank you! You can edit your feedback here.</p>}
        </div>
      </fieldset>
    </form>}
  </section>;
}
