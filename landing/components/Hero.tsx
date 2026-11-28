'use client';

import { useRef, type CSSProperties, type PointerEvent } from 'react';
import { m, useReducedMotion, useSpring } from 'framer-motion';
import AnimatedBackground from './AnimatedBackground';
import { MotionButton, useAnimationVisibility, useDesktopMotion } from './Motion';

export function Sparkle({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`sparkle ${className}`} />;
}

const cardClasses = ['hero-question', 'hero-score', 'hero-momentum'];

export default function Hero({ onTry }: { onTry: () => void }) {
  const graphic = useRef<HTMLDivElement>(null);
  const playing = useAnimationVisibility(graphic);
  const desktop = useDesktopMotion();
  const reduced = useReducedMotion();
  const x = useSpring(0, { stiffness: 105, damping: 23 });
  const y = useSpring(0, { stiffness: 105, damping: 23 });

  function follow(event: PointerEvent<HTMLDivElement>) {
    if (!desktop || !playing) return;
    const rect = event.currentTarget.getBoundingClientRect();
    x.set(((event.clientX - rect.left) / rect.width - .5) * 36);
    y.set(((event.clientY - rect.top) / rect.height - .5) * 28);
  }

  return <section className="hero-section" id="top" aria-labelledby="hero-title">
    <AnimatedBackground />
    <div className="shell hero-layout">
      <div className="hero-copy">
        <h1 id="hero-title">
          <span className="headline-line"><span className="headline-word">Crack</span> <span className="headline-word headline-muted">every</span></span>
          <span className="headline-line"><span className="headline-word">aptitude</span> <span className="headline-word">test<span className="headline-period">.</span></span></span>
        </h1>
        <p className="hero-intro"><strong>Turn ‘I think’ into ‘I know.’</strong><br />Build your quant, reasoning, and verbal skills.<br />Walk into your next test ready.</p>
        <div className="flex flex-wrap items-center gap-3 hero-actions">
          <MotionButton className="pill-primary" onClick={onTry}>Start practicing</MotionButton>
          <a className="pill pill-quiet" href="#method"><span>See how it works</span></a>
        </div>
      </div>
      <div className="hero-graphic" ref={graphic} onPointerMove={follow} onPointerLeave={() => { x.set(0); y.set(0); }} data-playing={playing} aria-hidden="true">
        <div className="orbit-field">
          <i className="orbit orbit-one"><i className="particle" /></i>
          <i className="orbit orbit-two"><i className="particle" /></i>
          <i className="orbit orbit-three"><i className="particle" /></i>
          <i className="graphic-glow" />
          <m.div className="star-tracker" style={{ x, y }}><Sparkle className="hero-star" /></m.div>
        </div>
        {[
          <><div className="glass-caption"><i /> Quantitative Aptitude</div><strong>What is 15% of 240?</strong><div className="mini-options"><span>24</span><span>32</span><span className="selected">36</span><span>48</span></div></>,
          <><div className="glass-caption">Mock test score</div><div className="hero-score-ring"><b>92<span>%</span></b></div><span className="glass-sub">Sample score</span></>,
          <><span className="momentum-icon"><Sparkle /></span><div><strong>Momentum unlocked</strong><div className="glass-sub">3 practice days in a row</div></div></>,
        ].map((body, index) => <div key={cardClasses[index]} className={`parallax-card ${cardClasses[index]}`} data-parallax={index}>
          <m.div initial={false} animate={reduced ? undefined : { opacity: [0, 1], y: [22, 0], scale: [.96, 1], rotateX: [8, 0] }}
            transition={{ duration: .65, delay: .32 + index * .12, ease: [0.22, 1, 0.36, 1] }}>
            <div className="glass-card" style={{ '--card-angle': `${[-7, 8, -4][index]}deg` } as CSSProperties} onPointerMove={event => {
              if (!desktop) return;
              const card = event.currentTarget;
              const rect = card.getBoundingClientRect();
              const px = (event.clientX - rect.left) / rect.width;
              const py = (event.clientY - rect.top) / rect.height;
              card.style.setProperty('--hx', `${px * 100}%`);
              card.style.setProperty('--hy', `${py * 100}%`);
              card.style.setProperty('--rx', `${(py - .5) * -14}deg`);
              card.style.setProperty('--ry', `${(px - .5) * 14}deg`);
            }} onPointerLeave={event => ['--hx', '--hy', '--rx', '--ry'].forEach(key => event.currentTarget.style.removeProperty(key))}>{body}</div>
          </m.div>
        </div>)}
      </div>
    </div>
  </section>;
}
