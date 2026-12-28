import { useEffect, useState } from 'react';
import type { InputHTMLAttributes } from 'react';

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'defaultValue'> & {
  value: string; /** After every key, also for what isn't a whole value yet: look at `target.validity`. */ onWrite: (target: HTMLInputElement) => void;
};
/**
 * For numbers, dates and times that are saved while somebody writes. Half a value stays on the screen until the person goes on to something else.
 * Then, and whenever the value changes from outside, for example after an undo, it shows again what counts.
 */
export function WrittenInput({ value, onWrite, onBlur, ...rest }: Props) {
  const [written, setWritten] = useState(value);
  useEffect(() => { setWritten(value); }, [value]);
  return <input {...rest} value={written} onChange={({ target }) => { setWritten(target.value); onWrite(target); }} onBlur={(event) => { setWritten(value); onBlur?.(event); }} />;
}
