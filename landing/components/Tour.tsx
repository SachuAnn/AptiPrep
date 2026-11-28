'use client';

import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { panels, questions } from './content';
import LeaderboardPreview from './LeaderboardPreview';

const marks = [['Quantitative', 92], ['Logical reasoning', 84], ['Verbal ability', 76], ['Data interpretation', 87]] as const;

function Timer({ active }: { active: boolean }) {
  const [deadline, setDeadline] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(120);
  useEffect(() => {
    if (!active || deadline === null) return;
    let timer: ReturnType<typeof setInterval>;
    const update = () => {
      const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemaining(seconds);
      if (!seconds) { clearInterval(timer); setDeadline(null); }
    };
    const sync = () => {
      clearInterval(timer);
      if (!document.hidden) { timer = setInterval(update, 250); update(); }
    };
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', sync); };
  }, [active, deadline]);
  function start() { setRemaining(120); setDeadline(Date.now() + 120000); }
  return <div className="timer-demo">
    <div className="display-ring" style={{ '--ring': `${remaining / 120 * 100}%` } as CSSProperties}>
      <div><span className="panel-kicker">Focus timer</span><strong>{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</strong></div>
    </div>
    <button type="button" className="mini-button" onClick={start}>{deadline === null ? 'Start timer' : 'Restart timer'}</button>
    <span role="status" className="sr-only">{remaining === 0 ? 'Focus timer complete' : ''}</span>
  </div>;
}

function TourPreview({ view, visible }: { view: number; visible: boolean }) {
  const [selected, setSelected] = useState<number | null>(null);
  const question = questions[0];
  if (view === 1) return <Timer active={visible} />;
  if (view === 2) return <div className="score-demo">
    <div className="display-ring score-ring"><div><strong>92<span>%</span></strong><span className="panel-kicker">Overall score</span></div></div>
    <div className="performance-bars">{marks.map(([label, value], i) => <div key={label} style={{ '--delay': `${i * .07}s` } as CSSProperties}><span>{label}<b>{value}%</b></span><i><i style={{ width: `${value}%` }} /></i></div>)}</div>
  </div>;
  if (view === 3) return <LeaderboardPreview />;
  return <div className="demo-question">
    <span className="panel-kicker">Quantitative aptitude</span><h3>{question.prompt}</h3>
    <div className="tour-options">{question.options.map((option, index) => <button key={option} type="button" aria-pressed={selected === index} onClick={() => setSelected(index)}><b>{'ABCD'[index]}</b>{option}</button>)}</div>
    <p role="status">{selected === null ? 'Select an answer to check it.' : selected === question.correct ? 'Correct. 15% of 240 is 36.' : 'Try again. Start with 10% of 240.'}</p>
  </div>;
}

export default function Tour({ active, onChange, visible }: { active: number; onChange: (index: number) => void; visible: boolean }) {
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const reduced = useReducedMotion();
  const current = panels[active];
  const transition = { duration: reduced ? 0 : .24 };
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = panels.length - 1;
    const next = { ArrowLeft: (index + last) % panels.length, ArrowRight: (index + 1) % panels.length, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onChange(next);
    buttons.current[next]?.focus({ preventScroll: true });
  }

  return <section id="method" className="tour-section" aria-labelledby="tour-title" tabIndex={-1}>
    <div className="tour-pin">
      <div className="shell tour-layout">
        <div className="tour-copy">
          <p className="section-label"><i /> The Method</p>
          <AnimatePresence mode="wait" initial={false}>
            <m.div key={active} initial={{ opacity: 0, y: reduced ? 0 : 9 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={transition}>
              <h2 id="tour-title">{current.title}</h2><p>{current.detail}</p>
            </m.div>
          </AnimatePresence>
          <div className="tour-tabs" role="tablist" aria-label="Product tour">
            {panels.map((item, index) => <button key={item.label} id={`tour-tab-${index}`} role="tab" type="button" ref={button => { buttons.current[index] = button; }}
              aria-selected={active === index} aria-controls={`tour-preview-${index}`} tabIndex={active === index ? 0 : -1} onClick={() => onChange(index)} onKeyDown={event => navigate(event, index)}>{item.label}</button>)}
          </div>
        </div>
        <div className="tour-window">
          <div className="window-bar"><span><i /><i /><i /></span><span>AptiPrep dashboard</span><span>{active === 3 ? 'Live rankings' : 'Sample data'}</span></div>
          {panels.map((item, index) => <div key={item.label} className="tour-screen" id={`tour-preview-${index}`} hidden={index !== active}
            role="tabpanel" aria-labelledby={`tour-tab-${index}`} tabIndex={index === active ? 0 : -1}>
            {(index === active || index === 1) && <m.div className="tour-screen-body" initial={reduced ? false : { opacity: 0, y: 6 }} animate={{ opacity: index === active ? 1 : 0, y: 0 }} transition={transition}>
              <TourPreview view={index} visible={visible && index === active} />
            </m.div>}
          </div>)}
        </div>
      </div>
    </div>
  </section>;
}
