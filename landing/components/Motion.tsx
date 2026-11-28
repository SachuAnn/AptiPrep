'use client';

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type PointerEvent, type RefObject } from 'react';

const richMotion = '(min-width: 900px) and (pointer: fine) and (hover: hover) and (prefers-reduced-motion: no-preference)';

export function useDesktopMotion() {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    const query = matchMedia(richMotion);
    const update = () => setEnabled(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return enabled;
}

export function useAnimationVisibility<T extends HTMLElement>(target: RefObject<T | null>) {
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const element = target.current;
    if (!element) return;
    let visible = false;
    const update = () => setPlaying(visible && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); });
    observer.observe(element);
    document.addEventListener('visibilitychange', update);
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update); };
  }, [target]);
  return playing;
}

export function MotionButton({ children, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  function move(event: PointerEvent<HTMLButtonElement>) {
    if (!matchMedia(richMotion).matches) return;
    const button = event.currentTarget;
    const rect = button.getBoundingClientRect();
    button.style.setProperty('--mx', `${(event.clientX - rect.left - rect.width / 2) * .16}px`);
    button.style.setProperty('--my', `${(event.clientY - rect.top - rect.height / 2) * .2}px`);
  }
  return <button type="button" {...props} className={`pill ${className}`} onPointerMove={move} onPointerLeave={event => {
    event.currentTarget.style.removeProperty('--mx');
    event.currentTarget.style.removeProperty('--my');
  }}><span>{children}</span></button>;
}
