import { useEffect, useId, useRef } from 'react';
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react';

const names = (...list: (string | undefined)[]): string => list.filter(Boolean).join(' ');

/** `main`: the one thing to do here. */
export const Button = ({ look = 'plain', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'main' | 'plain' | 'quiet' | 'danger' }) => (
  <button type="button" {...rest} className={names('st-button', `st-${look}`, className)} />
);
const Labelled = ({ label, id, children }: { label: string | undefined; id: string; children: ReactNode }) => (label === undefined ? children : <span className="st-labelled"><label htmlFor={id}>{label}</label>{children}</span>);
export function Input({ label, id, className, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label?: string }) {
  const own = useId();
  return <Labelled label={label} id={id ?? own}><input {...rest} id={id ?? own} className={names('st-input', className)} /></Labelled>;
}
export function Select({ label, id, className, options, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label?: string; options?: readonly { value: string; label: string }[] }) {
  const own = useId();
  return (
    <Labelled label={label} id={id ?? own}>
      <select {...rest} id={id ?? own} className={names('st-input', className)}>{options?.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}{children}</select>
    </Labelled>
  );
}
/** Shown as long as it is drawn. `onClose` is called for Escape too, and has to take it away. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const place = useRef<HTMLDialogElement>(null);
  const heading = useId();
  useEffect(() => {
    const dialog = place.current;
    if (!dialog) return;
    dialog.showModal();
    // Otherwise the button that closes it would have the focus. `autoFocus` comes too early: while the dialog is closed nothing in it can have it.
    dialog.querySelector<HTMLElement>('input:not([type=hidden]):enabled, select:enabled, textarea:enabled')?.focus();
    return () => { dialog.close(); };
  }, []);
  return (
    <dialog ref={place} aria-labelledby={heading} className="st-dialog" onCancel={(event) => { if (event.target === event.currentTarget) { event.preventDefault(); onClose(); } }}>
      <div className="st-head"><h2 id={heading}>{title}</h2><button type="button" aria-label="Close" className="st-button st-quiet" onClick={onClose}>✕</button></div>
      {children}
    </dialog>
  );
}
