import type { RefObject } from 'react';
import { focusSoon } from '../../../parts/focusBack.ts';

type Section = RefObject<HTMLElement | null>;
/** After the change is drawn: the name of the row that was just added, ready to be written over. */
export function focusNewest(section: Section): void {
  focusSoon(() => { const field = [...section.current?.querySelectorAll<HTMLInputElement>('[data-name]') ?? []].at(-1); field?.focus(); field?.select(); });
}
/** The row that had the focus is gone. It goes to the one in its place, or to the button that adds one. */
export function focusAfterRemoving(section: Section, index: number): void {
  focusSoon(() => { (section.current?.querySelectorAll<HTMLElement>('[data-remove]')[index] ?? section.current?.querySelector<HTMLElement>('[data-add]'))?.focus(); });
}
