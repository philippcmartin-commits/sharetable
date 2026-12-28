import { useEffect } from 'react';
import { holdPage } from '../state/leaving.ts';

/** The browser asks before it closes the page over something that was entered. */
export function useHeld(isHeld: boolean): void { useEffect(() => (isHeld ? holdPage() : undefined), [isHeld]); }
