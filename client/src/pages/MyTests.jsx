import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  Clock3, ShieldCheck, ShieldAlert, Lock, ArrowRight, ArrowLeft, Flag,
  Eraser, Send, Save as CloudCheck, WifiOff, Maximize2, Check, X, Minus, Sparkles, CircleAlert, Printer
} from 'lucide-react';
import { api, minutes, optionsOf, percent, readStorage, useResource, writeStorage } from '../lib';
import { useApp } from '../context';
import TestFeedback from '../components/TestFeedback';
import { ConfirmDialog, Empty, ErrorState, Field, Loading, PageHeading, Tag } from '../components/UI';

function formatCountdown(targetIso, offsetMs = 0) {
  const diffSec = Math.max(0, Math.floor((new Date(targetIso).getTime() - (Date.now() + offsetMs)) / 1000));
  const hrs = Math.floor(diffSec / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  return `${mins}m ${secs}s`;
}

async function enterFullscreen() {
  if (document.fullscreenElement) return;
  if (!document.fullscreenEnabled || !document.documentElement.requestFullscreen) {
    throw new Error('Use a browser that supports fullscreen to take this test.');
  }
  await document.documentElement.requestFullscreen();
  if (!document.fullscreenElement) throw new Error('Enable fullscreen to continue.');
}

// 1. Student My Tests Page (Tabs: Upcoming / Live / Completed / Expired)
export function MyTestsList() {
  const { data, loading, error, refresh } = useResource('/my-tests', 5000);
  const [tab, setTab] = useState('LIVE');
  const [, setTick] = useState(0);
  const serverOffset = useRef(0);
  useEffect(() => {
    if (data?.[0]?.serverTime) serverOffset.current = Date.parse(data[0].serverTime) - Date.now();
  }, [data]);

  useEffect(() => {
    const timer = setInterval(() => setTick(t => t + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} retry={refresh} />;

  const allTests = data || [];
  const tabs = [
    ['LIVE', 'Live'],
    ['UPCOMING', 'Upcoming'],
    ['COMPLETED', 'Completed'],
    ['EXPIRED', 'Expired'],
  ];

  const filtered = allTests.filter(t => t.status === tab);

  return (
    <div className="animate-in">
      <PageHeading
        eyebrow="PROCTORED ASSESSMENTS"
        title="My assigned tests."
        description="Attend scheduled assessments assigned to your account, batch, or college."
      />

      <div className="tabs mb-6" role="tablist">
        {tabs.map(([key, label]) => {
          const count = allTests.filter(t => t.status === key).length;
          return (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              className={tab === key ? 'selected' : ''}
              onClick={() => setTab(key)}
            >
              {label} ({count})
            </button>
          );
        })}
      </div>

      {!filtered.length ? (
        <section className="card">
          <Empty title={`No ${tab.toLowerCase()} tests`}>
            {tab === 'LIVE'
              ? 'Check Upcoming or Completed tabs, or practice freely in the Practice workspace.'
              : 'Nothing in this category right now.'}
          </Empty>
        </section>
      ) : (
        <div className="study-grid">
          {filtered.map(t => {
            const nowMs = Date.now() + serverOffset.current;
            const withinWindow = nowMs >= new Date(t.opensAt).getTime() && nowMs < new Date(t.closesAt).getTime();
            const startEnabled = withinWindow && t.canStart;

            return (
              <article key={t.id} className="card study-card flex flex-col justify-between">
                <div>
                  <div className="section-top">
                    <Tag tone={t.status === 'LIVE' ? 'sage' : t.status === 'UPCOMING' ? 'sand' : t.status === 'COMPLETED' ? 'sage' : 'peach'}>
                      {t.status}
                    </Tag>
                    <span className="muted text-sm">{t.durationMin + (t.extraTimeMin || 0)} min</span>
                  </div>
                  <h2 style={{ minHeight: 'auto', margin: '14px 0 8px' }}>{t.title}</h2>
                  <p className="muted text-sm">
                    {t.questionCount} questions · {t.totalMarks} marks · −{t.negativeMarking} negative · Max {t.maxViolations} violations
                  </p>

                  <div className="mt-4 text-sm">
                    {t.status === 'UPCOMING' && (
                      <div className="info-note">
                        <Clock3 size={16} />
                        <p>
                          Opens in <strong>{formatCountdown(t.opensAt, serverOffset.current)}</strong>
                          <br />
                          <small>{new Date(t.opensAt).toLocaleString()}</small>
                        </p>
                      </div>
                    )}
                    {t.status === 'LIVE' && (
                      <div className="info-note">
                        <Clock3 size={16} />
                        <p>
                          Closes in <strong>{formatCountdown(t.closesAt, serverOffset.current)}</strong>
                          <br />
                          <small>Attempts used: {t.attemptsUsed} / {t.attemptsAllowed}</small>
                        </p>
                      </div>
                    )}
                    {t.status === 'COMPLETED' && (
                      <div className="info-note">
                        <ShieldCheck size={16} />
                        <p>
                          {t.resultReleased && t.latestScore !== null
                            ? `Score: ${t.latestScore} / ${t.latestTotal}`
                            : 'Submitted · Result pending release'}
                        </p>
                      </div>
                    )}
                    {t.status === 'EXPIRED' && (
                      <p className="muted">Closed on {new Date(t.closesAt).toLocaleString()}</p>
                    )}
                  </div>
                </div>

                <div className="flex gap-2 mt-6 flex-wrap">
                  {t.status !== 'COMPLETED' && (
                    <button
                      className="button w-full"
                      disabled={!startEnabled}
                      onClick={() => window.location.assign(`/my-tests/${t.id}`)}
                    >
                      {t.inProgressAttemptId ? 'Resume attempt' : startEnabled ? 'View instructions & start' : 'Outside active window'}
                      <ArrowRight size={16} />
                    </button>
                  )}
                  {t.latestCompletedAttemptId && (
                    <Link className="button secondary w-full" to={`/assigned-results/${t.latestCompletedAttemptId}`}>
                      {t.resultReleased ? 'View result & solutions' : 'Check result status'}
                      <ArrowRight size={15} />
                    </Link>
                  )}
                  {t.status === 'COMPLETED' && startEnabled && (
                    <Link className="button w-full" to={`/my-tests/${t.id}`}>
                      Start re-attempt ({t.remainingAttempts} left) <ArrowRight size={15} />
                    </Link>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

// 2. Student Instructions Page (/my-tests/:id)
export function TestInstructions() {
  const { id } = useParams();
  const { data: test, loading, error, refresh } = useResource(`/my-tests/${id}`, 5000);
  const { notify } = useApp();
  const navigate = useNavigate();

  const [accessCode, setAccessCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(document.fullscreenElement));
  const [busy, setBusy] = useState(false);
  const [startError, setStartError] = useState(null);

  useEffect(() => {
    function onFsChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  async function requestFullscreen() {
    try {
      await enterFullscreen();
      setIsFullscreen(true);
    } catch {
      notify('Fullscreen is unavailable here. Open this test in a browser that allows fullscreen.');
    }
  }

  async function handleStart(e) {
    e.preventDefault();
    if (!consent || !test.canStart || busy) return;
    setBusy(true);
    setStartError(null);
    try {
      await enterFullscreen();
      const res = await api(`/my-tests/${id}/start`, {
        method: 'POST',
        body: test.requiresAccessCode ? { accessCode } : {},
      });
      navigate(`/proctored-test/${res.attemptId}`, { replace: true });
    } catch (err) {
      setStartError(err);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} retry={refresh} />;

  return (
    <div className="animate-in">
      <Link className="back-link" to="/my-tests">
        <ArrowLeft size={15} /> Back to my tests
      </Link>
      <PageHeading
        eyebrow="PROCTORED ASSESSMENT INSTRUCTIONS"
        title={test.title}
        description="Read the rules carefully before launching your protected session."
      />

      {startError && <ErrorState error={startError} />}

      <div className="practice-grid">
        <section className="card setup-card">
          <h2>Candidate instructions & rules</h2>
          <div className="prose" style={{ padding: '16px 0' }}>
            <p style={{ whiteSpace: 'pre-wrap' }}>{test.instructions || 'Follow standard proctored assessment guidelines.'}</p>
          </div>

          <ul className="session-rules">
            <li>
              <Clock3 size={18} />
              <div>
                <strong>Server-enforced timer: {test.durationMin + (test.extraTimeMin || 0)} minutes</strong>
                <span>Your deadline is fixed on the server once started. Refreshing does not reset the clock.</span>
              </div>
            </li>
            <li>
              <ShieldAlert size={18} />
              <div>
                <strong>Strict proctoring (Max {test.maxViolations} violations)</strong>
                <span>Tab switches, window blur, exiting fullscreen, copy/paste, and right-clicking are recorded. Reaching {test.maxViolations} violations automatically submits your test.</span>
              </div>
            </li>
            <li>
              <ShieldCheck size={18} />
              <div>
                <strong>Scoring & passing criteria</strong>
                <span>{test.questionCount} questions · {test.totalMarks} total marks · −{test.negativeMarking} per wrong answer · Passing score: {test.passingMarks} marks.</span>
              </div>
            </li>
          </ul>
        </section>

        <section className="card setup-card">
          <h2>Environment check & consent</h2>
          <form onSubmit={handleStart} className="form-stack">
            <div>
              <span className="field-label">1. Fullscreen display check</span>
              <div className="flex items-center justify-between gap-3 mt-2 p-3 card" style={{ background: 'var(--bg)' }}>
                <span className="text-sm">
                  {isFullscreen ? 'Fullscreen mode is active.' : 'Fullscreen mode is required during the test.'}
                </span>
                <button type="button" className="button secondary small-button" onClick={requestFullscreen}>
                  <Maximize2 size={14} /> {isFullscreen ? 'Active ✓' : 'Enable fullscreen'}
                </button>
              </div>
            </div>

            {test.requiresAccessCode && (
              <Field label="2. Access code">
                <div className="password-input">
                  <input
                    type="password"
                    value={accessCode}
                    onChange={e => setAccessCode(e.target.value)}
                    placeholder="Enter test access code"
                    required
                  />
                </div>
              </Field>
            )}

            <label className="flex items-start gap-3 text-sm" style={{ cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={consent}
                onChange={e => setConsent(e.target.checked)}
                style={{ width: '18px', height: '18px', marginTop: '3px' }}
              />
              <span>
                I understand and consent to fullscreen proctoring, activity logging, and automatic submission upon reaching {test.maxViolations} violations or time expiry.
              </span>
            </label>

            <button
              type="submit"
              className="button w-full"
              disabled={!consent || !test.canStart || busy || (test.requiresAccessCode && !accessCode)}
            >
              <Lock size={16} />
              {busy
                ? 'Starting protected session…'
                : test.inProgressAttemptId
                ? 'Resume proctored test'
                : test.canStart
                ? 'Start proctored test'
                : 'Test cannot be started now'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}

// 3. Protected Proctored Test Screen (/proctored-test/:attemptId)
export function ProctoredTestRunner() {
  const { attemptId } = useParams();
  return <ActiveAttempt key={attemptId} attemptId={attemptId} />;
}

function ActiveAttempt({ attemptId }) {
  const { user, notify } = useApp();
  const navigate = useNavigate();
  const storageKey = `apti-assigned-${user.id}-${attemptId}`;

  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [marked, setMarked] = useState([]);
  const [timeSpent, setTimeSpent] = useState({});
  const [remaining, setRemaining] = useState(0);
  const [violationCount, setViolationCount] = useState(0);
  const [maxViolations, setMaxViolations] = useState(3);
  const [fullscreenBlocked, setFullscreenBlocked] = useState(() => !document.fullscreenElement);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const [savingState, setSavingState] = useState('saved');
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [busy, setBusy] = useState(false);

  const clock = useRef({ serverMs: 0, observedAt: 0, endsMs: 0 });
  const finished = useRef(false);
  const submitting = useRef(false);
  const indexRef = useRef(0);
  const answersRef = useRef({});
  const markedRef = useRef([]);
  const timeSpentRef = useRef({});
  const pendingAnswers = useRef(new Map());
  const pendingEvents = useRef([]);
  const saving = useRef(null);
  const sendingEvents = useRef(null);
  const debounceTimer = useRef(null);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const now = useCallback(() => clock.current.serverMs + performance.now() - clock.current.observedAt, []);
  const syncClock = useCallback(data => {
    const serverMs = Date.parse(data.serverTime);
    if (!Number.isFinite(serverMs) || serverMs < clock.current.serverMs) return;
    clock.current = { serverMs, observedAt: performance.now(), endsMs: Date.parse(data.endsAt) };
    setRemaining(Math.max(0, Math.ceil((clock.current.endsMs - now()) / 1000)));
  }, [now]);

  const persist = useCallback(() => {
    writeStorage(storageKey, { answers: [...pendingAnswers.current.values()], events: pendingEvents.current });
  }, [storageKey]);

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    pendingAnswers.current.clear();
    pendingEvents.current = [];
    writeStorage(storageKey, null);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    navigate(`/assigned-results/${attemptId}`, { replace: true });
  }, [attemptId, navigate, storageKey]);

  useEffect(() => {
    const controller = new AbortController();
    api(`/attempts/${attemptId}`, { signal: controller.signal }).then(data => {
      if (controller.signal.aborted) return;
      if (data.status !== 'IN_PROGRESS') return finish();
      const draft = readStorage(storageKey, {});
      pendingAnswers.current = new Map((draft.answers || []).map(item => [item.questionId, item]));
      pendingEvents.current = draft.events || [];
      answersRef.current = { ...data.savedAnswers };
      const review = new Set(data.markedForReview);
      timeSpentRef.current = { ...data.timeSpent };
      for (const item of pendingAnswers.current.values()) {
        answersRef.current[item.questionId] = item.optionId;
        if (item.markedForReview) review.add(item.questionId);
        else review.delete(item.questionId);
        timeSpentRef.current[item.questionId] = Math.max(item.timeSpentSec, data.timeSpent[item.questionId] || 0);
      }
      markedRef.current = [...review];
      setAnswers(answersRef.current);
      setMarked(markedRef.current);
      setTimeSpent({ ...timeSpentRef.current });
      setFullscreenBlocked(!document.fullscreenElement);
      setViolationCount(data.violationCount);
      setMaxViolations(data.maxViolations);
      setSavingState(pendingAnswers.current.size ? 'queued' : 'saved');
      syncClock(data);
      setSession(data);
    }).catch(err => {
      if (!controller.signal.aborted) setError(err);
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attemptId, finish, storageKey, syncClock]);

  const flushSaveQueue = useCallback(() => {
    if (saving.current) return saving.current;
    if (finished.current || submitting.current || !navigator.onLine || !pendingAnswers.current.size) return;
    const batch = [...pendingAnswers.current.values()];
    setSavingState('saving');
    saving.current = api(`/attempts/${attemptId}/answers`, { method: 'PATCH', body: { answers: batch } })
      .then(data => {
        if (finished.current) return;
        syncClock(data);
        for (const item of batch) {
          if (pendingAnswers.current.get(item.questionId) === item) pendingAnswers.current.delete(item.questionId);
        }
        persist();
        setSavingState(pendingAnswers.current.size ? 'queued' : 'saved');
      })
      .catch(err => {
        setSavingState('queued');
        if (err.status === 401) setError(err);
      })
      .finally(() => { saving.current = null; });
    return saving.current;
  }, [attemptId, persist, syncClock]);

  const queueAnswerSave = useCallback((questionId, optionId, markedForReview) => {
    pendingAnswers.current.set(questionId, {
      questionId, optionId, markedForReview,
      timeSpentSec: timeSpentRef.current[questionId] || 0,
    });
    persist();
    setSavingState('queued');
    clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(flushSaveQueue, 350);
  }, [flushSaveQueue, persist]);

  const flushEvents = useCallback(() => {
    if (sendingEvents.current) return sendingEvents.current;
    if (finished.current || !navigator.onLine || !pendingEvents.current.length) return;
    sendingEvents.current = (async () => {
      while (pendingEvents.current.length && !finished.current) {
        const { label, ...event } = pendingEvents.current[0];
        const data = await api(`/attempts/${attemptId}/events`, { method: 'POST', body: event });
        if (finished.current) return;
        pendingEvents.current.shift();
        persist();
        syncClock(data);
        setViolationCount(data.violationCount);
        setMaxViolations(data.maxViolations);
        if (data.status !== 'IN_PROGRESS') {
          notifyRef.current('Your test has been submitted.');
          finish();
          return;
        }
        notifyRef.current(`${label}. ${data.remainingWarnings} remaining before auto-submit.`);
      }
    })().catch(err => {
      if (err.status === 401) setError(err);
      else notifyRef.current('Proctoring activity is queued for retry.');
    }).finally(() => { sendingEvents.current = null; });
    return sendingEvents.current;
  }, [attemptId, finish, persist, syncClock]);

  const logProctorEvent = useCallback((type, label) => {
    if (finished.current) return;
    pendingEvents.current.push({ type, label, requestId: crypto.randomUUID() });
    persist();
    if (!navigator.onLine) notifyRef.current(`${label}. Waiting for the connection to record it.`);
    flushEvents();
  }, [flushEvents, persist]);

  const handleSubmit = useCallback(async (timeout = false) => {
    if (finished.current || submitting.current || !navigator.onLine) return;
    submitting.current = true;
    setBusy(true);
    setConfirmSubmit(false);
    setError(null);
    try {
      await saving.current;
      await flushEvents();
      if (finished.current) return;
      if (pendingEvents.current.length && !timeout) throw new Error('Waiting for the proctoring log to sync. Try submitting again.');
      const allAnswers = session.questions.map(q => ({
        questionId: q.id,
        optionId: answersRef.current[q.id] ?? null,
        markedForReview: markedRef.current.includes(q.id),
        timeSpentSec: timeSpentRef.current[q.id] || 0,
      }));
      const data = await api(`/attempts/${attemptId}/submit`, {
        method: 'POST', body: { answers: allAnswers, timeout },
      });
      if (data.active) syncClock(data);
      else finish();
    } catch (err) {
      if (err.status === 400) {
        const status = await api(`/attempts/${attemptId}?metadata=true`).catch(() => null);
        if (status && status.status !== 'IN_PROGRESS') {
          finish();
          return;
        }
      }
      setError(err);
    } finally {
      submitting.current = false;
      if (!finished.current) setBusy(false);
    }
  }, [attemptId, finish, flushEvents, session, syncClock]);

  useEffect(() => {
    if (!session) return;
    const controller = new AbortController();
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((clock.current.endsMs - now()) / 1000));
      setRemaining(left);
      const current = session.questions[indexRef.current];
      if (left && document.fullscreenElement && !document.hidden) {
        timeSpentRef.current[current.id] = (timeSpentRef.current[current.id] || 0) + 1;
        setTimeSpent({ ...timeSpentRef.current });
        if (timeSpentRef.current[current.id] % 10 === 0) {
          queueAnswerSave(current.id, answersRef.current[current.id] ?? null, markedRef.current.includes(current.id));
        }
      }
    }, 1000);
    async function syncAttempt() {
      if (finished.current || !navigator.onLine) return;
      try {
        const data = await api(`/attempts/${attemptId}?metadata=true`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        if (data.status !== 'IN_PROGRESS') return finish();
        syncClock(data);
        setViolationCount(data.violationCount);
        setMaxViolations(data.maxViolations);
        await flushEvents();
        if (now() >= clock.current.endsMs) await handleSubmit(true);
        else await flushSaveQueue();
      } catch (err) {
        if (!controller.signal.aborted && err.status === 401) setError(err);
      }
    }
    const poll = setInterval(syncAttempt, 3000);
    function onOnline() { setOffline(false); syncAttempt(); }
    function onOffline() { setOffline(true); }
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    syncAttempt();
    return () => {
      clearInterval(timer);
      clearInterval(poll);
      clearTimeout(debounceTimer.current);
      controller.abort();
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [session, attemptId, now, finish, syncClock, flushEvents, flushSaveQueue, handleSubmit, queueAnswerSave]);

  useEffect(() => {
    if (!session) return;
    let blurTimer;
    function onVisibility() {
      if (document.hidden) {
        clearTimeout(blurTimer);
        logProctorEvent('TAB_SWITCH', 'Tab switch detected');
      }
    }
    function onBlur() {
      clearTimeout(blurTimer);
      blurTimer = setTimeout(() => {
        if (!document.hidden && !document.hasFocus()) logProctorEvent('WINDOW_BLUR', 'Window focus lost');
      }, 250);
    }
    function onFullscreen() {
      setFullscreenBlocked(!document.fullscreenElement);
      if (!document.fullscreenElement && !finished.current) {
        setConfirmSubmit(false);
        logProctorEvent('FULLSCREEN_EXIT', 'Fullscreen exited');
      }
    }
    function block(type, label) {
      return event => {
        event.preventDefault();
        logProctorEvent(type, label);
      };
    }
    const listeners = [
      [document, 'visibilitychange', onVisibility],
      [window, 'blur', onBlur],
      [document, 'fullscreenchange', onFullscreen],
      [document, 'copy', block('COPY', 'Copy blocked')],
      [document, 'cut', block('COPY', 'Cut blocked')],
      [document, 'paste', block('PASTE', 'Paste blocked')],
      [document, 'contextmenu', block('RIGHT_CLICK', 'Right-click blocked')],
      [document, 'selectstart', block('COPY', 'Text selection blocked')],
      [window, 'beforeunload', event => {
        if (!finished.current) {
          event.preventDefault();
          event.returnValue = '';
        }
      }],
    ];
    for (const [target, type, listener] of listeners) target.addEventListener(type, listener);
    return () => {
      clearTimeout(blurTimer);
      for (const [target, type, listener] of listeners) target.removeEventListener(type, listener);
    };
  }, [session, logProctorEvent]);

  if (loading) return <Loading />;
  if (error && !session) return <ErrorState error={error} />;
  if (!session || !session.questions?.length) return <Empty title="Unable to load test questions">Return to your tests list.</Empty>;

  const q = session.questions[index];
  const chosenOptionId = answers[q.id] ?? null;
  const isMarked = marked.includes(q.id);
  const answeredCount = Object.values(answers).filter(v => v != null).length;
  const locked = busy || fullscreenBlocked || remaining === 0 || error?.status === 401;

  function selectOption(optionId) {
    if (locked) return;
    const nextAnswers = { ...answersRef.current, [q.id]: optionId };
    answersRef.current = nextAnswers;
    setAnswers(nextAnswers);
    queueAnswerSave(q.id, optionId, markedRef.current.includes(q.id));
  }

  function toggleMark() {
    if (locked) return;
    const nextMarked = markedRef.current.includes(q.id)
      ? markedRef.current.filter(id => id !== q.id)
      : [...markedRef.current, q.id];
    markedRef.current = nextMarked;
    setMarked(nextMarked);
    queueAnswerSave(q.id, answersRef.current[q.id] ?? null, nextMarked.includes(q.id));
  }

  function goQuestion(nextIdx) {
    queueAnswerSave(q.id, chosenOptionId, isMarked);
    indexRef.current = nextIdx;
    setIndex(nextIdx);
  }

  async function returnToFullscreen() {
    try {
      await enterFullscreen();
      setFullscreenBlocked(false);
      setError(null);
    } catch {
      setError(new Error('Fullscreen is unavailable. Open this test in a browser that allows fullscreen.'));
    }
  }

  return (
    <div className="test-page animate-in" style={{ userSelect: 'none', WebkitUserSelect: 'none' }}>
      {error && !fullscreenBlocked && <ErrorState error={error} />}
      {offline && (
        <div className="error-box" role="alert">
          <WifiOff size={18} />
          <div>You are currently offline. Your answers are queued and will sync automatically when reconnected.</div>
        </div>
      )}

      {fullscreenBlocked && (
        <div className="modal-backdrop">
          <section className="modal card" role="dialog" aria-modal="true" aria-labelledby="fs-modal-title">
            <h2 id="fs-modal-title">Fullscreen required</h2>
            <p className="muted my-4">
              Enter fullscreen to continue. Violations recorded: {violationCount} of {maxViolations}.
            </p>
            {error && <ErrorState error={error} />}
            <button autoFocus className="button w-full" onClick={returnToFullscreen}>
              <Maximize2 size={16} /> Return to fullscreen
            </button>
          </section>
        </div>
      )}

      <div inert={fullscreenBlocked || undefined}>
      <div className="test-header">
        <div>
          <p className="eyebrow">
            PROCTORED ENVIRONMENT · VIOLATIONS: {violationCount}/{maxViolations}
          </p>
          <h1>{session.test?.title || 'Assigned Test'}</h1>
        </div>
        <div className={`timer ${remaining < 60 ? 'urgent' : ''}`} role="timer" aria-label={`${minutes(remaining)} remaining`}>
          <Clock3 size={20} />
          <div>
            <small>SERVER TIME REMAINING</small>
            <strong>{minutes(remaining)}</strong>
          </div>
        </div>
      </div>

      <div className="test-progress">
        <div style={{ width: `${(answeredCount / session.questions.length) * 100}%` }} />
      </div>

      <div className="test-grid">
        <section className="card question-card">
          <div className="section-top">
            <span className="eyebrow">
              QUESTION {index + 1} <span className="muted">OF {session.questions.length}</span>
            </span>
            <div className="flex gap-2">
              <Tag tone="sage">+{q.marks} mark(s)</Tag>
              <Tag tone={q.difficulty?.toLowerCase()}>{q.difficulty}</Tag>
              <Tag>{q.category}</Tag>
            </div>
          </div>

          <h2 className="question-text">{q.text}</h2>

          <fieldset className="answer-options" disabled={locked}>
            <legend className="sr-only">Choose one answer</legend>
            {q.options.map((opt, i) => (
              <label key={opt.id} className={`answer-option ${chosenOptionId === opt.id ? 'chosen' : ''}`}>
                <input
                  type="radio"
                  name={`proctor-answer-${q.id}`}
                  checked={chosenOptionId === opt.id}
                  onChange={() => selectOption(opt.id)}
                />
                <span className="option-letter">{'ABCD'[i]}</span>
                <span>{opt.text}</span>
                <span className="option-radio" />
              </label>
            ))}
          </fieldset>

          <div className="question-tools">
            <button className={`text-button ${isMarked ? 'orange-text' : ''}`} disabled={locked} onClick={toggleMark}>
              <Flag size={16} fill={isMarked ? 'currentColor' : 'none'} />
              {isMarked ? 'Marked for review' : 'Mark for review'}
            </button>
            <button
              className="text-button muted"
              disabled={locked || chosenOptionId === null}
              onClick={() => selectOption(null)}
            >
              <Eraser size={16} /> Clear answer
            </button>
          </div>

          <div className="question-navigation">
            <button className="button secondary" disabled={index === 0 || busy} onClick={() => goQuestion(index - 1)}>
              <ArrowLeft size={16} /> Previous
            </button>
            <span className="muted text-sm">Time on question: {timeSpent[q.id] || 0}s</span>
            {index < session.questions.length - 1 ? (
              <button className="button" disabled={busy} onClick={() => goQuestion(index + 1)}>
                Next question <ArrowRight size={16} />
              </button>
            ) : (
              <button className="button" disabled={locked || offline} onClick={() => setConfirmSubmit(true)}>
                Finish test <Send size={16} />
              </button>
            )}
          </div>
        </section>

        <aside>
          <section className="card palette-card">
            <div className="section-top">
              <h3>Question palette</h3>
              <span className="muted text-sm">{answeredCount}/{session.questions.length}</span>
            </div>
            <div className="palette" aria-label="Question navigation">
              {session.questions.map((item, i) => {
                const isAns = answers[item.id] != null;
                const isMk = marked.includes(item.id);
                return (
                  <button
                    key={item.id}
                    disabled={locked}
                    aria-label={`Question ${i + 1}, ${isAns ? 'answered' : 'unanswered'}${isMk ? ', marked for review' : ''}`}
                    aria-current={i === index ? 'step' : undefined}
                    className={`${isAns ? 'answered' : ''} ${isMk ? 'marked' : ''} ${i === index ? 'current' : ''}`}
                    onClick={() => goQuestion(i)}
                  >
                    {i + 1}
                    {isMk && <span />}
                  </button>
                );
              })}
            </div>
            <div className="palette-legend">
              <span><i className="answered" />Answered</span>
              <span><i />Unanswered</span>
              <span><i className="marked" />For review</span>
            </div>
            <button className="button w-full" disabled={locked || offline} onClick={() => setConfirmSubmit(true)}>
              {busy ? 'Submitting…' : 'Submit test'} <Send size={16} />
            </button>
            <p className="save-note">
              <CloudCheck size={15} />
              {savingState === 'saving'
                ? 'Syncing to server…'
                : savingState === 'queued'
                ? 'Queued for retry…'
                : 'Auto-saved to server'}
            </p>
          </section>

          <section className="keyboard-card">
            <h4>Proctoring status</h4>
            <p><span>Violations recorded</span><strong>{violationCount} / {maxViolations}</strong></p>
            <p><span>Negative marking</span><strong>−{session.test?.negativeMarking ?? 0.25}</strong></p>
            <small>Copy, paste, right-click, tab switch, and exiting fullscreen are monitored.</small>
          </section>
        </aside>
      </div>

      </div>
      {confirmSubmit && !fullscreenBlocked && (
        <ConfirmDialog
          title="Submit your proctored test?"
          onCancel={() => setConfirmSubmit(false)}
          onConfirm={() => handleSubmit(false)}
          busy={busy}
          confirmLabel="Submit test"
        >
          You have answered {answeredCount} of {session.questions.length} questions. Once submitted, you cannot change your answers.
        </ConfirmDialog>
      )}
    </div>
  );
}

// 4. Student Result Page (/assigned-results/:id)
export function AssignedTestResult() {
  const { id } = useParams();
  const { state } = useLocation();
  const { user } = useApp();
  const fromAdmin = user?.role === 'admin';
  const backTo = fromAdmin ? state?.adminMarks || '/admin/marks' : state?.fromReports ? '/#test-reports' : '/my-tests';
  const backLabel = fromAdmin ? 'Back to marks and reports' : state?.fromReports ? 'Back to dashboard reports' : 'Back to my tests';
  const { data, loading, error, refresh } = useResource(`/attempts/${id}/result`, 5000);
  const [filter, setFilter] = useState('All questions');

  if (loading) return <Loading />;
  if (error) return <ErrorState error={error} retry={refresh} />;

  if (!data.released) {
    return (
      <div className="animate-in">
        <Link className="back-link" to={backTo}>
          <ArrowLeft size={15} /> {backLabel}
        </Link>
        <PageHeading
          eyebrow="ASSESSMENT SUBMITTED"
          title="Result pending."
          description={data.test?.title || 'Assigned Assessment'}
        />
        <section className="card p-8 text-center" style={{ padding: '45px 25px' }}>
          <span className="empty-icon" style={{ margin: '0 auto 14px' }}>
            <Clock3 size={26} />
          </span>
          <h2>Your attempt has been recorded ({data.status}).</h2>
          <p className="muted mt-2" style={{ maxWidth: '520px', margin: '10px auto' }}>
            {data.showResults === 'AFTER_CLOSE'
              ? `Detailed scores and solutions will be released automatically after the test window closes on ${new Date(data.closesAt).toLocaleString()}.`
              : 'Detailed scores and solutions will be visible once your administrator releases the results.'}
          </p>
          <div className="mt-6">
            <button className="button secondary mr-2" onClick={refresh}>Check for results</button>
            <Link className="button secondary" to="/my-tests">
              Return to My Tests
            </Link>
          </div>
        </section>
        {!fromAdmin && <TestFeedback key={id} attemptId={id} />}
      </div>
    );
  }

  const answerStatus = a => {
    if (a.selectedIndex === null) return 'Skipped';
    return a.selectedIndex === a.question.correctIndex ? 'Correct' : 'Incorrect';
  };
  const hasMatches = filter === 'All questions' || data.answers.some(a => answerStatus(a) === filter);

  return (
    <div className="animate-in assigned-report">
      {!fromAdmin && <TestFeedback key={id} attemptId={id} />}
      <Link className="back-link print:hidden" to={backTo}>
        <ArrowLeft size={15} /> {backLabel}
      </Link>
      <PageHeading
        eyebrow="TEST ANSWER REPORT"
        title={data.test?.title || 'Assessment Result'}
        description={[data.studentName, data.submittedAt && `Submitted ${new Date(data.submittedAt).toLocaleString()}`, `${data.violationCount || 0} violations logged`].filter(Boolean).join(' · ')}
      >
        <div className="flex items-center gap-3">
          <Tag tone={data.passed ? 'sage' : 'peach'}>{data.passed ? 'PASSED' : 'BELOW PASSING MARKS'}</Tag>
          <button type="button" className="button secondary print:hidden" onClick={() => window.print()}>
            <Printer size={16} /> Print / Save as PDF
          </button>
        </div>
      </PageHeading>

      <section className="result-banner">
        <div className="result-score">
          <span className="eyebrow">YOUR SCORE</span>
          <strong>
            {data.score}
            <span> / {data.total}</span>
          </strong>
          <small>{percent(data.score, data.total)}% · Passing marks: {data.test?.passingMarks ?? 0}</small>
        </div>
        <div className="result-message">
          <Sparkles size={25} />
          <h2>{data.passed ? 'Congratulations on passing!' : 'Every assessment builds experience.'}</h2>
          <p>Review each question and explanation below.</p>
          <span>
            <Clock3 size={14} /> {minutes(data.timeTakenSec)} spent · {data.violationCount || 0} proctor violation(s)
          </span>
        </div>
        <div className="accuracy-bubble">
          <strong>{data.accuracy}%</strong>
          <span>accuracy</span>
        </div>
      </section>

      <div className="result-stats">
        {[
          [Check, data.correct, 'Correct', 'sage'],
          [X, data.wrong, 'Incorrect', 'peach'],
          [Minus, data.skipped, 'Skipped', 'sand'],
        ].map(([I, n, label, tone]) => (
          <div className="card" key={label}>
            <span className={`icon-tile ${tone}`}>
              <I size={20} />
            </span>
            <strong>{n}</strong>
            <span>{label}</span>
          </div>
        ))}
      </div>

      <div className="tabs mb-6 print:hidden" aria-label="Filter report by answer status">
        {['All questions', 'Correct', 'Incorrect', 'Skipped'].map(f => (
          <button key={f} aria-pressed={f === filter} className={f === filter ? 'selected' : ''} onClick={() => setFilter(f)}>
            {f}
          </button>
        ))}
      </div>
      {!hasMatches && <div className="print:hidden"><Empty title="No questions match this filter" /></div>}

      <div className="solutions">
        {data.answers.map((a, idx) => {
          const q = a.question;
          const status = answerStatus(a);
          const options = optionsOf(q);
          return (
            <article className={`card solution-card ${filter !== 'All questions' && filter !== status ? 'hidden print:block' : ''}`} key={a.id || idx}>
              <div className="section-top">
                <div className="flex items-center gap-3">
                  <span className="eyebrow">QUESTION {idx + 1}</span>
                  <Tag tone={status === 'Correct' ? 'sage' : status === 'Incorrect' ? 'peach' : 'sand'}>{status}</Tag>
                  <Tag>{q.difficulty}</Tag>
                  <span className="muted text-sm">{a.timeSpentSec || 0}s spent</span>
                </div>
              </div>
              <h3>{q.text}</h3>
              <dl className="grid gap-2 mb-4 text-sm sm:grid-cols-2">
                <div><dt className="font-semibold">Your answer</dt><dd>{a.selectedIndex === null ? 'No answer submitted' : `${'ABCD'[a.selectedIndex]}. ${options[a.selectedIndex]}`}</dd></div>
                <div><dt className="font-semibold">Correct answer</dt><dd>{'ABCD'[q.correctIndex]}. {options[q.correctIndex]}</dd></div>
              </dl>
              <div className="solution-options">
                {options.map((o, i) => (
                  <div
                    key={i}
                    className={`${i === q.correctIndex ? 'correct-option' : ''} ${
                      a.selectedIndex === i && i !== q.correctIndex ? 'wrong-option' : ''
                    }`}
                  >
                    <span>{'ABCD'[i]}</span>
                    <p>{o}</p>
                    {i === q.correctIndex && <Check size={17} />}
                    {a.selectedIndex === i && <small>Your answer</small>}
                  </div>
                ))}
              </div>
              <div className="explanation">
                <strong>Explanation</strong>
                <p>{q.explanation}</p>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
