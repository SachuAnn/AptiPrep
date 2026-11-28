import { ArrowRight, BookOpen, Calculator, Shapes, Type, ChartNoAxesCombined, Code2, LoaderCircle, Inbox, AlertCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Children, cloneElement, isValidElement, useId } from 'react';

export const Icon = ({ name, ...props }) => {
  const Component = { calculator: Calculator, shapes: Shapes, type: Type, chart: ChartNoAxesCombined, code: Code2 }[name] || BookOpen;
  return <Component {...props} />;
};
export function PageHeading({ eyebrow, title, description, children }) {
  return <div className="page-heading"><div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p className="muted mt-2">{description}</p>}</div>{children}</div>;
}
export function Empty({ title, children, action }) {
  return <div className="empty"><span className="empty-icon"><Inbox size={26} /></span><h3>{title}</h3><p className="muted">{children}</p>{action}</div>;
}
export function Loading() { return <div className="loading" role="status"><LoaderCircle className="spin" size={24} /><span>Gathering the good stuff…</span></div>; }
export function ErrorState({ error, retry }) {
  return <div className="error-box" role="alert"><AlertCircle size={20} /><div>{error.message}</div>{retry && <button className="text-button" onClick={retry}>Try again</button>}</div>;
}
export function Tag({ children, tone = '' }) { return <span className={`tag ${tone}`}>{children}</span>; }
export function LinkButton({ to, children, secondary = false, ...rest }) { return <Link to={to} className={`button ${secondary ? 'secondary' : ''}`} {...rest}>{children}<ArrowRight size={16} /></Link>; }
export function Brand({ onClick }) {
  return <a className="brand" href="/welcome" onClick={onClick}><span className="sparkle" aria-hidden="true" />AptiPrep</a>;
}
export function Field({ label, children, hint }) {
  const id = useId();
  function wire(child) {
    if (!isValidElement(child)) return child;
    if (['input', 'textarea', 'select'].includes(child.type)) return cloneElement(child, { id, 'aria-describedby': hint ? `${id}-hint` : undefined });
    return child.props.children ? cloneElement(child, {}, Children.map(child.props.children, wire)) : child;
  }
  return <div className="field"><label htmlFor={id} className="field-label">{label}</label>{Children.map(children, wire)}{hint && <small id={`${id}-hint`} className="muted">{hint}</small>}</div>;
}
export function ConfirmDialog({ title, children, onCancel, onConfirm, busy, confirmLabel = 'Confirm' }) {
  return <div className="modal-backdrop" onClick={onCancel}><section className="modal card" role="dialog" aria-modal="true" aria-labelledby="dialog-title" onClick={e => e.stopPropagation()} onKeyDown={e => { if (e.key === 'Escape') onCancel(); if (e.key === 'Tab') { const els = [...e.currentTarget.querySelectorAll('button:not(:disabled)')]; if (els.length) { const first = els[0], last = els.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } } } }}>
    <h2 id="dialog-title">{title}</h2><div className="muted my-4">{children}</div><div className="flex justify-end gap-3"><button autoFocus className="button secondary" onClick={onCancel} disabled={busy}>Cancel</button><button className="button" onClick={onConfirm} disabled={busy}>{busy ? 'Working…' : confirmLabel}</button></div>
  </section></div>;
}
export function StudyIllustration() {
  return <div className="study-illustration workspace-orbit" aria-hidden="true">
    <i /><i /><i /><span className="sparkle" /><span className="orbit-dot" />
  </div>;
}
