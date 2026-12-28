/** How a scalar may be shown. */
function shown(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return null;
  return String(value);
}

/**
 * What the audit log wrote, as label and value. One level of objects is opened up; anything deeper or any object
 * is not shown, never as raw JSON. Lists become one value with a comma.
 */
export function flatDetails(details: Record<string, unknown>): readonly [string, string][] {
  const rows: [string, string][] = [];
  for (const [key, value] of Object.entries(details)) {
    if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
      for (const [inner, one] of Object.entries(value as Record<string, unknown>)) {
        const text = Array.isArray(one) ? one.map((item) => shown(item)).filter(Boolean).join(', ') : shown(one);
        if (text !== null && text !== '') rows.push([`${key} ${inner}`, text]);
      }
    } else {
      const text = Array.isArray(value) ? value.map((item) => shown(item)).filter(Boolean).join(', ') : shown(value);
      if (text !== null && text !== '') rows.push([key, text]);
    }
  }
  return rows;
}
