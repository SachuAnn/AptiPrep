'use client';

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { LazyMotion, domMax, m, useReducedMotion } from 'framer-motion';
import type Lenis from 'lenis';
import Hero, { Sparkle } from './Hero';
import Tour from './Tour';
import { Metrics, Showcase } from './Showcase';
import Closing from './Closing';
import PracticeDialog from './PracticeDialog';
import { MotionButton, useDesktopMotion } from './Motion';
import { sections } from './content';

type Pin = { start: number; end: number };
const moveTo = (top: number) => window.scrollTo(0, top);

function useLandingScroll(root: RefObject<HTMLDivElement | null>, setPanel: (index: number) => void) {
  const desktop = useDesktopMotion();
  const driver = useRef<Lenis | null>(null);
  const tourPin = useRef<Pin | null>(null);
  const topicsPin = useRef<Pin | null>(null);
  const topicDistance = useRef(0);
  const [section, setSection] = useState('');
  const [tourVisible, setTourVisible] = useState(false);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const controls = sections.map(({ id }) => document.getElementById(id));
    const progress = element.querySelector<HTMLElement>('.scroll-progress');
    let frame = 0;
    function measure() {
      frame = 0;
      if (document.hidden) return;
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      progress?.style.setProperty('--progress', `${scrollable > 0 ? window.scrollY / scrollable : 0}`);
      setSection(controls.filter(item => item && item.getBoundingClientRect().top < window.innerHeight * .43).at(-1)?.id || '');
      const rect = controls[0]?.getBoundingClientRect();
      setTourVisible(Boolean(rect && rect.top < innerHeight && rect.bottom > 0));
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(measure); }
    measure();
    const resize = new ResizeObserver(schedule);
    resize.observe(element);
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    document.addEventListener('visibilitychange', schedule);
    return () => { cancelAnimationFrame(frame); resize.disconnect(); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); document.removeEventListener('visibilitychange', schedule); };
  }, [root]);

  useEffect(() => {
    const element = root.current;
    if (!desktop || !element) return;
    let cancelled = false;
    let cleanup = () => {};
    async function setup() {
      const [{ default: SmoothScroll }, { gsap }, { ScrollTrigger }] = await Promise.all([import('lenis'), import('gsap'), import('gsap/ScrollTrigger')]);
      if (cancelled || !element) return;
      gsap.registerPlugin(ScrollTrigger);
      const scroll = new SmoothScroll({ smoothWheel: true, stopInertiaOnNavigate: true, autoRaf: false });
      driver.current = scroll;
      scroll.on('scroll', ScrollTrigger.update);
      const tick = (time: number) => { if (!document.hidden) scroll.raf(time * 1000); };
      gsap.ticker.add(tick);
      const context = gsap.context(() => {
        const tour = element.querySelector<HTMLElement>('#method')!;
        tourPin.current = ScrollTrigger.create({ trigger: tour, pin: tour.querySelector('.tour-pin'), start: 'top top', end: () => `+=${innerHeight * 2.25}`,
          onUpdate: state => setPanel(Math.min(3, Math.floor(state.progress * 4))) });
        const topic = element.querySelector<HTMLElement>('#topics')!;
        const track = topic.querySelector<HTMLElement>('.topic-track')!;
        const crop = topic.querySelector<HTMLElement>('.topic-crop')!;
        const distance = () => {
          topicDistance.current = Math.max(0, track.scrollWidth - crop.clientWidth);
          return topicDistance.current;
        };
        if (distance() > 0) {
          crop.dataset.pinned = 'true';
          const tween = gsap.to(track, { x: () => -distance(), ease: 'none', scrollTrigger: { trigger: topic, pin: topic.querySelector('.topics-pin'),
            start: 'top top', end: () => `+=${distance() + 110}`, scrub: true, invalidateOnRefresh: true } });
          topicsPin.current = tween.scrollTrigger || null;
        }
        element.querySelectorAll<HTMLElement>('[data-parallax]').forEach((card, index) => {
          gsap.to(card, { y: [115, 69, 150][index], ease: 'none', scrollTrigger: { trigger: '#top', start: 'top top', end: 'bottom top', scrub: true } });
        });
      }, element);
      const visibility = () => { if (document.hidden) scroll.stop(); else { scroll.start(); ScrollTrigger.update(); } };
      document.addEventListener('visibilitychange', visibility);
      visibility();
      cleanup = () => {
        document.removeEventListener('visibilitychange', visibility);
        context.revert();
        element.querySelector<HTMLElement>('.topic-crop')?.removeAttribute('data-pinned');
        gsap.ticker.remove(tick);
        scroll.destroy();
        driver.current = null; tourPin.current = null; topicsPin.current = null;
      };
    }
    setup().catch(error => console.warn('Smooth scrolling is unavailable.', error));
    return () => { cancelled = true; cleanup(); };
  }, [desktop, root, setPanel]);

  return {
    section, tourVisible,
    navigate(id: string) {
      const target = document.getElementById(id);
      if (!target) return;
      const top = id === 'top' ? 0 : Math.max(0, window.scrollY + target.getBoundingClientRect().top);
      if (driver.current) driver.current.scrollTo(top); else moveTo(top);
    },
    changePanel(index: number) {
      const pin = tourPin.current;
      if (pin && window.scrollY >= pin.start - 115 && window.scrollY <= pin.end + 80) {
        driver.current?.scrollTo(pin.start + (pin.end - pin.start) * (index + .15) / 4, { immediate: true });
      }
      setPanel(index);
    },
    focusTopic(index: number) {
      const pin = topicsPin.current;
      if (!pin || !topicDistance.current || !document.activeElement?.matches(':focus-visible')) return;
      const track = root.current?.querySelector<HTMLElement>('.topic-track');
      const slide = track?.children[index] as HTMLElement | undefined;
      if (!slide) return;
      const move = Math.min(topicDistance.current, slide.offsetLeft);
      driver.current?.scrollTo(pin.start + (pin.end - pin.start) * move / topicDistance.current, { immediate: true });
    },
  };
}

export default function Landing() {
  const root = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [activePanel, setPanel] = useState(0);
  const [menu, setMenu] = useState(false);
  const [question, setQuestion] = useState<number | null>(null);
  const reduced = useReducedMotion();
  const scroll = useLandingScroll(root, setPanel);

  function anchor(event: MouseEvent<HTMLAnchorElement>, id: string) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    history.replaceState(null, '', id === 'top' ? location.pathname : `#${id}`);
    setMenu(false);
    scroll.navigate(id);
    if (event.detail === 0 && id !== 'top') document.getElementById(id)?.focus({ preventScroll: true });
  }
  function closeMenu(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape' && menu) { setMenu(false); menuButton.current?.focus(); }
  }
  const start = () => setQuestion(0);

  return <LazyMotion features={domMax}><div ref={root} className="landing">
    <a className="skip" href="#main">Skip to content</a>
    <header className="landing-nav" onKeyDown={closeMenu}>
      <div className="shell nav-inner">
        <a className="landing-brand" href="#top" onClick={event => anchor(event, 'top')}><Sparkle /> AptiPrep</a>
        <button className="menu-toggle" type="button" ref={menuButton} aria-expanded={menu} aria-controls="public-nav" aria-label={menu ? 'Close navigation' : 'Open navigation'} onClick={() => setMenu(!menu)}><i /><i /></button>
        <nav id="public-nav" aria-label="Main navigation" data-open={menu}>
          {sections.map(link => <a key={link.id} href={`#${link.id}`} aria-current={scroll.section === link.id ? 'location' : undefined} onClick={event => anchor(event, link.id)}>
            {scroll.section === link.id && <m.span className="nav-active" layoutId={reduced ? undefined : 'active-section'} transition={{ type: 'spring', stiffness: 300, damping: 30 }} />}<span>{link.label}</span>
          </a>)}
        </nav>
        <div className="nav-actions"><a className="nav-signin" href="/login">Sign in</a><MotionButton className="pill-primary" onClick={start}>Try AptiPrep</MotionButton></div>
      </div>
      <div className="scroll-progress" aria-hidden="true" />
    </header>
    <main id="main" tabIndex={-1}>
      <Hero onTry={start} />
      <Metrics />
      <Tour active={activePanel} onChange={scroll.changePanel} visible={scroll.tourVisible} />
      <Showcase onTry={setQuestion} onFocus={scroll.focusTopic} />
      <Closing onTry={start} />
    </main>
    <footer className="shell landing-footer"><a className="landing-brand" href="#top" onClick={event => anchor(event, 'top')}><Sparkle /> AptiPrep</a><div><a href="/study">Study guide</a><a href="/my-tests">My tests</a><a href="/login">Sign in</a></div></footer>
    {question !== null && <PracticeDialog key={question} start={question} onClose={() => setQuestion(null)} />}
  </div></LazyMotion>;
}
