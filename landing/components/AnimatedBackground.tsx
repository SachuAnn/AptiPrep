'use client';

import { useRef } from 'react';
import { useAnimationVisibility } from './Motion';

export default function AnimatedBackground({ tone = 'hero' }: { tone?: 'hero' | 'close' }) {
  const ref = useRef<HTMLDivElement>(null);
  const playing = useAnimationVisibility(ref);
  return <div ref={ref} className={`atmosphere atmosphere-${tone}`} data-playing={playing} aria-hidden="true">
    <i /><i /><i /><span className="atmosphere-grid" /><span className="atmosphere-grain" />
  </div>;
}
