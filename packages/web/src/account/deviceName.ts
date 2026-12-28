import { t } from '@sharetable/shared';

type Known = readonly (readonly [string, RegExp])[];
// In this order: Edge and Opera also call themselves Chrome, and Chrome calls itself Safari. Names are the same everywhere, so they are no text.
const BROWSERS: Known = [['Edge', /Edg\//], ['Opera', /OPR\/|Opera/], ['Firefox', /Firefox\/|FxiOS\//], ['Chrome', /Chrome\/|CriOS\//], ['Safari', /Version\/.*Safari\//]];
// Also no text. Android calls itself Linux.
const SYSTEMS: Known = [['Windows', /Windows NT/], ['Android', /Android/], ['iOS', /iPhone|iPad|iPod/], ['macOS', /Mac OS X|Macintosh/], ['Linux', /Linux|X11/]];

/** A short name for the browser and system from a user agent. */
export function deviceName(userAgent: string | null | undefined): string {
  const find = (known: Known): string | undefined => known.find(([, sign]) => sign.test(userAgent ?? ''))?.[0];
  const [browser, system] = [find(BROWSERS), find(SYSTEMS)];
  return browser && system ? t('{browser} on {system}', { browser, system }) : browser ?? system ?? t('Unknown device');
}
