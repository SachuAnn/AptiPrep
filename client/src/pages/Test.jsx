import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Flag, Clock3, Save as CloudCheck, Send, CircleAlert, Eraser } from 'lucide-react';
import { api, minutes, optionsOf, readStorage, sessionKey, writeStorage } from '../lib';
import { useApp } from '../context';
import { ConfirmDialog, ErrorState, Tag } from '../components/UI';

export default function Test() {
  const { user, notify } = useApp(), navigate = useNavigate(), key = sessionKey(user.id);
  const [session, setSession] = useState(() => readStorage(key));
  const [remaining, setRemaining] = useState(() => Math.max(0, Math.ceil(((session?.expiresAt || 0) - Date.now()) / 1000)));
  const [busy, setBusy] = useState(false), [error, setError] = useState(null), [confirm, setConfirm] = useState(false);
  const current = useRef(session), sending = useRef(false), autoSubmitted = useRef(false), finished = useRef(false);
  const titleRef = useRef(null);
  const update = useCallback(fn => {
    if (sending.current || finished.current) return;
    const next = fn(current.current); current.current = next; writeStorage(key, next); setSession(next);
  }, [key]);
  const submit = useCallback(async () => {
    if (sending.current || !current.current) return;
    sending.current = true; setBusy(true); setError(null); setConfirm(false);
    const saved = current.current;
    try {
      const result = await api('/attempts', { method: 'POST', body: { testToken: saved.testToken,
        answers: saved.questions.map(q => ({ questionId: q.id, selectedIndex: saved.answers[q.id] ?? null })), tabSwitches: saved.tabSwitches } });
      finished.current = true; localStorage.removeItem(key); navigate(`/results/${result.id}`, { replace: true });
    } catch (err) { setError(err); } finally { sending.current = false; setBusy(false); }
  }, [key, navigate]);
  useEffect(() => {
    if (!session?.testToken) return;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((current.current.expiresAt - Date.now()) / 1000)); setRemaining(left);
      if (left === 0 && !autoSubmitted.current) { autoSubmitted.current = true; submit(); }
    }, 500);
    function visibility() {
      if (document.visibilityState === 'hidden' && Date.now() < current.current.expiresAt) {
        update(s => ({ ...s, tabSwitches: s.tabSwitches + 1 }));
      } else if (document.visibilityState === 'visible' && current.current.tabSwitches) notify(`Stay with your session. Tab switches recorded: ${current.current.tabSwitches}.`);
    }
    function beforeUnload(e) { if (!finished.current) { e.preventDefault(); e.returnValue = ''; } }
    document.addEventListener('visibilitychange', visibility); window.addEventListener('beforeunload', beforeUnload);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', visibility); window.removeEventListener('beforeunload', beforeUnload); };
  }, [Boolean(session?.testToken), update, submit, notify]);
  useEffect(() => {
    function keyboard(e) {
      if (confirm || busy || !current.current || Date.now() >= current.current.expiresAt || ['TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const s = current.current, q = s.questions[s.index];
      if (e.altKey && ['ArrowLeft', 'ArrowRight'].includes(e.key)) { e.preventDefault(); update(v => ({ ...v, index: Math.max(0, Math.min(v.questions.length - 1, v.index + (e.key === 'ArrowRight' ? 1 : -1))) })); titleRef.current?.focus(); }
      else if (!e.altKey && !e.ctrlKey && !e.metaKey && /^[1-4]$/.test(e.key)) { e.preventDefault(); update(v => ({ ...v, answers: { ...v.answers, [q.id]: Number(e.key) - 1 } })); }
      else if (e.key.toLowerCase() === 'm' && !e.ctrlKey && !e.metaKey) { e.preventDefault(); update(v => ({ ...v, marked: v.marked.includes(q.id) ? v.marked.filter(id => id !== q.id) : [...v.marked, q.id] })); }
    }
    window.addEventListener('keydown', keyboard); return () => window.removeEventListener('keydown', keyboard);
  }, [confirm, busy, update]);
  if (!session?.testToken || session.userId !== user.id) return <Navigate to="/practice" replace />;
  const q = session.questions[session.index], chosen = session.answers[q.id], marked = session.marked.includes(q.id), answered = Object.values(session.answers).filter(v => v != null).length;
  function go(index) { update(s => ({ ...s, index })); titleRef.current?.focus(); }
  const locked = busy || remaining === 0;
  return <div className="test-page animate-in"><div className="test-header"><div><p className="eyebrow">ONE QUESTION. ONE STEP FORWARD.</p><h1>{session.category} practice</h1></div><div className={`timer ${remaining < 60 ? 'urgent' : ''}`} role="timer" aria-label={`${minutes(remaining)} remaining`}><Clock3 size={20} /><div><small>TIME REMAINING</small><strong>{minutes(remaining)}</strong></div></div></div>
    <div className="test-progress"><div style={{ width: `${answered / session.questions.length * 100}%` }} /></div>
    {error && <div><ErrorState error={error} /><button className="button mb-4" onClick={submit} disabled={busy}>Retry submission</button></div>}
    {remaining === 0 && !busy && <div className="error-box"><CircleAlert size={19} />Time is up. Your saved answers are locked. Retry submission if your connection dropped. Submissions more than 15 seconds late are recorded as skipped.</div>}
    <div className="test-grid"><section className="card question-card"><div className="section-top"><span className="eyebrow">QUESTION {session.index + 1} <span className="muted">OF {session.questions.length}</span></span><div className="flex gap-2"><Tag tone={q.difficulty.toLowerCase()}>{q.difficulty}</Tag><Tag>{q.companyTag}</Tag></div></div><h2 ref={titleRef} tabIndex={-1} className="question-text">{q.text}</h2><fieldset className="answer-options" disabled={locked}><legend className="sr-only">Choose one answer</legend>{optionsOf(q).map((option, i) => <label key={`${q.id}-${i}`} className={`answer-option ${chosen === i ? 'chosen' : ''}`}><input type="radio" name={`answer-${q.id}`} checked={chosen === i} onChange={() => update(s => ({ ...s, answers: { ...s.answers, [q.id]: i } }))} /><span className="option-letter">{'ABCD'[i]}</span><span>{option}</span><span className="option-radio" /></label>)}</fieldset>
      <div className="question-tools"><button className={`text-button ${marked ? 'orange-text' : ''}`} disabled={locked} onClick={() => update(s => ({ ...s, marked: marked ? s.marked.filter(id => id !== q.id) : [...s.marked, q.id] }))}><Flag size={16} fill={marked ? 'currentColor' : 'none'} />{marked ? 'Marked for review' : 'Mark for review'}</button><button className="text-button muted" disabled={locked || chosen == null} onClick={() => update(s => ({ ...s, answers: { ...s.answers, [q.id]: null } }))}><Eraser size={16} />Clear answer</button></div>
      <div className="question-navigation"><button className="button secondary" disabled={session.index === 0 || busy} onClick={() => go(session.index - 1)}><ArrowLeft size={16} />Previous</button><span className="muted text-sm">You’re doing the work. That matters.</span>{session.index < session.questions.length - 1 ? <button className="button" disabled={busy} onClick={() => go(session.index + 1)}>Next question<ArrowRight size={16} /></button> : <button className="button" disabled={busy} onClick={() => setConfirm(true)}>Finish session<Send size={16} /></button>}</div>
    </section><aside><section className="card palette-card"><div className="section-top"><h3>Your question map</h3><span className="muted text-sm">{answered}/{session.questions.length}</span></div><div className="palette" aria-label="Question navigation">{session.questions.map((question, i) => { const isAnswered = session.answers[question.id] != null, isMarked = session.marked.includes(question.id); return <button key={question.id} disabled={busy} className={`${isAnswered ? 'answered' : ''} ${isMarked ? 'marked' : ''} ${i === session.index ? 'current' : ''}`} aria-label={`Question ${i + 1}, ${isAnswered ? 'answered' : 'unanswered'}${isMarked ? ', marked for review' : ''}`} aria-current={i === session.index ? 'step' : undefined} onClick={() => go(i)}>{i + 1}{isMarked && <span />}</button>; })}</div><div className="palette-legend"><span><i className="answered" />Answered</span><span><i />Unanswered</span><span><i className="marked" />For review</span></div><button className="button w-full" disabled={busy} onClick={() => setConfirm(true)}>{busy ? 'Saving your progress…' : 'Submit session'}<Send size={16} /></button><p className="save-note"><CloudCheck size={15} />Auto-saved on this device</p></section><section className="keyboard-card"><h4>A few handy shortcuts</h4><p><span>Choose an answer</span><kbd>1</kbd><kbd>–</kbd><kbd>4</kbd></p><p><span>Move between questions</span><kbd>Alt</kbd><kbd>← / →</kbd></p><p><span>Mark for review</span><kbd>M</kbd></p><small>{session.tabSwitches} tab switch{session.tabSwitches === 1 ? '' : 'es'} recorded · +1 / −0.25 scoring</small></section></aside></div>
    {confirm && <ConfirmDialog title="Ready to see how you did?" onCancel={() => setConfirm(false)} onConfirm={submit} busy={busy} confirmLabel="Submit session">You’ve answered {answered} of {session.questions.length} questions. {session.questions.length - answered} will be skipped.{session.marked.length > 0 && ` You have ${session.marked.length} marked for review.`} Every attempt is a chance to learn.</ConfirmDialog>}
  </div>;
}
