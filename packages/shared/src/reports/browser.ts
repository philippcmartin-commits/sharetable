const first = (ways: readonly (readonly [RegExp, string])[], text: string): string | null => {
  for (const [way, name] of ways) { const found = way.exec(text); if (found) return found[1] === undefined ? name : `${name} ${found[1].replaceAll('_', '.')}`; }
  return null;
};
/** Out of what a browser says about itself, only its name and its number. The order matters: Edge also calls itself Chrome, and Chrome also Safari. */
export const browserIn = (agent: string): string => first([
  [/\bEdg(?:A|iOS)?\/(\d{1,4})/, 'Edge'], [/\bOPR\/(\d{1,4})/, 'Opera'], [/\b(?:Firefox|FxiOS)\/(\d{1,4})/, 'Firefox'], [/(?:Chrome|CriOS)\/(\d{1,4})/, 'Chrome'], [/\bVersion\/(\d{1,3}(?:\.\d{1,3})?).* Safari\//, 'Safari'],
], agent) ?? 'unknown';
/** `windows`: the number that Chrome and Edge give when they are asked, because they call Windows 11 "10.0". */
export const systemIn = (agent: string, windows = ''): string => (/\bWindows NT 10\.0\b/.test(agent) && /^\d{1,3}\./.test(windows) ? (Number(windows.split('.')[0]) >= 13 ? 'Windows 11' : 'Windows 10') : first([
  [/\bWindows NT 10\.0\b/, 'Windows 10 or 11'], [/\bWindows\b/, 'Windows'], [/\bAndroid (\d{1,3})/, 'Android'], [/\b(?:iPhone|CPU) OS (\d{1,3}(?:_\d{1,3})?)/, 'iOS'], [/\bMac OS X\b/, 'Mac'], [/\bLinux\b/, 'Linux'],
], agent) ?? 'unknown');
