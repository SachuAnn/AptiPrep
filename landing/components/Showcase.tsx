'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { animate, m, useInView, useReducedMotion } from 'framer-motion';
import { questions } from './content';
import { useAnimationVisibility, useDesktopMotion } from './Motion';

const metrics = [[50, 'K+', 'Practice sessions'], [10, 'K+', 'Learners preparing'], [95, '%', 'Demo satisfaction']] as const;

function Metric({ value, suffix, label }: { value: number; suffix: string; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const entered = useInView(ref, { once: true, amount: .5 });
  const reduced = useReducedMotion();
  const [number, setNumber] = useState(value);
  useEffect(() => {
    if (!entered || reduced) return;
    const counter = animate(0, value, { duration: .75, ease: 'easeOut', onUpdate: next => setNumber(Math.round(next)) });
    return () => counter.stop();
  }, [entered, reduced, value]);
  return <div ref={ref} className="metric" data-entered={entered}>
    <span className="sr-only">{value}{suffix} {label}</span>
    <strong aria-hidden="true">{reduced ? value : number}<b>{suffix}</b></strong>
    <span aria-hidden="true">{label}</span><i />
  </div>;
}

export function Metrics() {
  return <section className="metrics shell" aria-label="Illustrative platform metrics">
    <div className="metrics-grid">{metrics.map(([value, suffix, label]) => <Metric key={label} value={value} suffix={suffix} label={label} />)}</div>
    <p>Illustrative metrics</p>
  </section>;
}

function TopicArt({ kind }: { kind: typeof questions[number]['kind'] }) {
  return <div className={`topic-art ${kind}-art`} aria-hidden="true">
    {kind === 'quant' && <><i /><i /><i /><b>π</b><span>x² + y²</span><small>√144</small></>}
    {kind === 'logic' && <><i /><i /><i /><i /><b /><b /><b /><b /><b /></>}
    {kind === 'verbal' && <><b>Aa</b><span>“</span><i /><i /><i /></>}
    {kind === 'data' && <><div className="chart-bars">{[32, 55, 43, 76, 96].map((height, index) => <i key={height} style={{ height: `${height}%`, '--delay': `${index * .075}s` } as CSSProperties} />)}</div><div className="chart-grid" /></>}
  </div>;
}

function TopicCard({ question, index, onTry }: { question: typeof questions[number]; index: number; onTry: (index: number) => void }) {
  const card = useRef<HTMLElement>(null);
  const playing = useAnimationVisibility(card);
  const reduced = useReducedMotion();
  const desktop = useDesktopMotion();
  return <m.article ref={card} className={`topic-card topic-${question.kind}`} data-playing={playing} initial={false}
    whileInView={reduced ? undefined : { opacity: [.66, 1], y: [18, 0], ...(desktop && { filter: ['blur(4px)', 'blur(0px)'] }) }}
    viewport={{ once: true, amount: .2 }} transition={{ duration: .62, ease: [0.22, 1, 0.36, 1] }}>
    <TopicArt kind={question.kind} />
    <div className="topic-content"><h3>{question.topic}</h3><p>{question.description}</p>
      <button type="button" onClick={() => onTry(index)} aria-label={`Try a ${question.topic} question`}>Try a question <span aria-hidden="true">✦</span></button>
    </div>
  </m.article>;
}

export function Showcase({ onTry, onFocus }: { onTry: (index: number) => void; onFocus: (index: number) => void }) {
  return <section id="topics" className="topics-section" aria-labelledby="topics-title" tabIndex={-1}>
    <div className="topics-pin">
      <div className="shell"><p className="section-label"><i /> Explore Topics</p><h2 id="topics-title">Build a mind<br />that makes moves.</h2></div>
      <div className="topic-crop"><div className="topic-track">
        {questions.map((question, index) => <div key={question.kind} className="topic-slide" onFocusCapture={() => onFocus(index)}><TopicCard question={question} index={index} onTry={onTry} /></div>)}
      </div></div>
    </div>
  </section>;
}
