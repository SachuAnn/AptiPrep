import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Clock3, Check, Info, RotateCcw, ShieldCheck, Target } from 'lucide-react';
import { CATEGORIES, api, createSession, readStorage, sessionKey } from '../lib';
import { useApp } from '../context';
import { ConfirmDialog, ErrorState, Field, PageHeading, StudyIllustration } from '../components/UI';

export default function Practice() {
  const { user, notify } = useApp(), navigate = useNavigate(), [params] = useSearchParams();
  const [category, setCategory] = useState(params.get('category') || ''), [difficulty, setDifficulty] = useState(''), [company, setCompany] = useState(''), [count, setCount] = useState(5);
  const [error, setError] = useState(null), [busy, setBusy] = useState(false), [replace, setReplace] = useState(false);
  const [draft, setDraft] = useState(() => readStorage(sessionKey(user.id)));
  const ids = params.get('ids'), topicId = params.get('topicId');
  async function start() {
    setBusy(true); setError(null); setReplace(false);
    try {
      const query = new URLSearchParams({ limit: String(ids ? Math.min(ids.split(',').length, 20) : count) });
      if (category) query.set('category', category); if (difficulty) query.set('difficulty', difficulty); if (company) query.set('company', company);
      if (topicId && category === params.get('category')) query.set('topicId', topicId); if (ids) query.set('ids', ids);
      const data = await api(`/questions?${query}`);
      if (data.questions.length < count && !ids) notify(`These filters match ${data.questions.length} question${data.questions.length === 1 ? '' : 's'}. Your timer and score use that count.`);
      createSession(data, user.id); navigate('/test');
    } catch (err) { setError(err); } finally { setBusy(false); }
  }
  return <div className="animate-in"><PageHeading eyebrow="SHOW UP FOR YOUR FUTURE" title={ids ? 'Another go. A little more growth.' : 'A little practice goes a long way.'} description={ids ? 'Revisit the questions you missed. You’ve got this.' : 'Pick your focus, find your pace, and make a little progress.'} />
    {draft?.testToken && <div className="resume-banner"><div><RotateCcw size={20} /><span><strong>You have an unfinished session.</strong><small>{draft.category} · {draft.questions.length} questions · answers saved on this device</small></span></div><Link className="button secondary" to="/test">{draft.expiresAt < Date.now() ? 'Submit saved session' : 'Pick up where you left off'}<ArrowRight size={16} /></Link></div>}
    <div className="practice-grid"><section className="card setup-card"><div className="section-top"><h2>Make it your session.</h2><span className="icon-tile sage"><Target size={21} /></span></div>{error && <ErrorState error={error} />}<form className="form-stack" onSubmit={e => { e.preventDefault(); if (draft?.testToken) setReplace(true); else start(); }}>
      <Field label="What would you like to work on?"><select value={category} onChange={e => setCategory(e.target.value)} disabled={Boolean(ids)}><option value="">A little of everything</option>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></Field>
      <div className="two-fields"><Field label="Difficulty"><select value={difficulty} onChange={e => setDifficulty(e.target.value)} disabled={Boolean(ids)}><option value="">A balanced mix</option>{['Easy', 'Medium', 'Hard'].map(d => <option key={d}>{d}</option>)}</select></Field><Field label="Company focus"><input list="company-tags" value={company} onChange={e => setCompany(e.target.value)} disabled={Boolean(ids)} placeholder="Any company" maxLength={60} /><datalist id="company-tags">{['TCS', 'Infosys', 'Accenture'].map(c => <option key={c} value={c} />)}</datalist></Field></div>
      <fieldset><legend className="field-label">How much time do you have?</legend><div className="count-options">{[5, 10, 20].map(n => <label key={n} className={count === n ? 'selected' : ''}><input type="radio" name="count" value={n} checked={count === n} onChange={() => setCount(n)} disabled={Boolean(ids)} /><strong>{n}</strong><span>questions</span><small>up to {n * 1.5} min</small>{count === n && <Check size={14} />}</label>)}</div></fieldset>
      <div className="info-note"><Info size={17} /><p>{ids ? `${ids.split(',').length} missed question(s) selected for this retake.` : 'Your session uses the questions available for these filters, up to your chosen count. The starter bank has 6 questions per category.'}</p></div>
      <button className="button w-full" disabled={busy}>{busy ? 'Getting your questions ready…' : ids ? 'Let’s try again' : 'Let’s do this'}<ArrowRight size={17} /></button>
    </form></section><aside className="practice-aside"><StudyIllustration /><h2>A focused few minutes.<br />A stronger you.</h2><p className="muted">Find a quiet corner, take a breath,<br />and give yourself room to think.</p><ul className="session-rules"><li><Clock3 size={19} /><div><strong>90 seconds per question</strong><span>One shared countdown. Make it your pace.</span></div></li><li><Check size={19} /><div><strong>+1 correct · −0.25 incorrect</strong><span>Skipped questions carry no penalty.</span></div></li><li><ShieldCheck size={19} /><div><strong>Your progress stays with you</strong><span>Answers save on this device as you go.</span></div></li><li><ArrowUpRight size={19} /><div><strong>Stay present</strong><span>Tab switches are counted in your result.</span></div></li></ul></aside></div>
    {replace && <ConfirmDialog title="Start a fresh session?" onCancel={() => setReplace(false)} onConfirm={start} confirmLabel="Start fresh">This replaces your unfinished session and its saved answers on this device. You can cancel and resume it instead.</ConfirmDialog>}
  </div>;
}
