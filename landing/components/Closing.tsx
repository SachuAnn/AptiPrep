'use client';

import { useState } from 'react';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import AnimatedBackground from './AnimatedBackground';
import { MotionButton } from './Motion';
import { faqs } from './content';

export default function Closing({ onTry }: { onTry: () => void }) {
  const [open, setOpen] = useState<number | null>(null);
  const reduced = useReducedMotion();
  return <>
    <section id="faqs" className="faq-section" aria-labelledby="faq-title" tabIndex={-1}>
      <div className="shell faq-layout">
        <div><p className="section-label"><i /> FAQs</p><h2 id="faq-title">Good to know.</h2></div>
        <div className="faq-list">{faqs.map(([question, answer], index) => <div className="faq-item" key={question}>
          <h3><button type="button" aria-expanded={open === index} aria-controls={`faq-answer-${index}`} onClick={() => setOpen(open === index ? null : index)}>{question}<i className="chevron" aria-hidden="true" /></button></h3>
          <div id={`faq-answer-${index}`} className="faq-answer" inert={open !== index}>
            <AnimatePresence initial={false}>{open === index && <m.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: reduced ? 0 : .27 }}><p>{answer}</p></m.div>}</AnimatePresence>
          </div>
        </div>)}</div>
      </div>
    </section>
    <section className="closing-section" aria-labelledby="closing-title">
      <AnimatedBackground tone="close" />
      <div className="shell closing-content"><h2 id="closing-title">Potential is good.<br /><span>Prepared is better.</span></h2>
        <MotionButton className="pill-primary" onClick={onTry}>Make your first move</MotionButton>
      </div>
    </section>
  </>;
}
