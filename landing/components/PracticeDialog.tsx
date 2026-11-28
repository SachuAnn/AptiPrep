'use client';

import { useEffect, useRef, useState } from 'react';
import { MotionButton } from './Motion';
import { questions } from './content';

export default function PracticeDialog({ start, onClose }: { start: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const order = questions.map((_, index) => (start + index) % questions.length);
  const done = step === questions.length;
  const question = questions[order[step]];
  const selected = answers[step];
  const count = answers.filter((answer, index) => answer === questions[order[index]].correct).length;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    element.showModal();
    return () => { element.close(); trigger?.focus({ preventScroll: true }); };
  }, []);
  useEffect(() => { heading.current?.focus(); }, [step]);

  function advance() { setStep(step + 1); }
  function retry() { setAnswers([]); setStep(0); }

  return <dialog ref={dialog} className="practice-dialog" aria-labelledby="practice-heading" data-lenis-prevent
    onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
    <div className="practice-body">
      <button type="button" className="close-dialog" aria-label="Close practice demo" onClick={onClose}>×</button>
      <p className="section-label"><i /> Quick practice</p>
      {done ? <>
        <h2 id="practice-heading" ref={heading} tabIndex={-1}>You got {count} out of {questions.length}.</h2>
        <p className="dialog-summary">{count === questions.length ? 'You answered every question correctly.' : 'Try another round to revisit the explanations.'}</p>
        <div className="flex flex-wrap gap-3"><MotionButton className="pill-primary" onClick={retry}>Try again</MotionButton><a className="pill pill-quiet" href="/login">Sign in to AptiPrep</a></div>
      </> : <>
        <p className="question-meta">{question.topic} <span>{step + 1} / {questions.length}</span></p>
        <h2 id="practice-heading" ref={heading} tabIndex={-1}>{question.prompt}</h2>
        <div className="practice-answers" aria-label="Answer options">
          {question.options.map((option, index) => <button key={option} type="button" aria-pressed={selected === index}
            aria-disabled={selected !== undefined} className={selected === undefined ? '' : index === question.correct ? 'correct-answer' : index === selected ? 'incorrect-answer' : ''}
            onClick={() => { if (selected === undefined) setAnswers([...answers, index]); }}><b>{'ABCD'[index]}</b>{option}</button>)}
        </div>
        {selected !== undefined && <p role="status" className="answer-explanation"><strong>{question.correct === selected ? 'Correct.' : `Correct answer: ${question.options[question.correct]}.`}</strong> {question.explanation}</p>}
        <MotionButton className="pill-primary" onClick={advance} disabled={selected === undefined}>{step === questions.length - 1 ? 'See results' : 'Next question'}</MotionButton>
      </>}
    </div>
  </dialog>;
}
