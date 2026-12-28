let last = 0;

/**
 * When something is read, in milliseconds since 1970 with fractions. Never the same twice and never going back while the server runs, so an
 * answer and a live message can be put in order. Not a counter of changes: that would tell people about changes they can't see.
 */
export function moment(): number {
  const now = performance.timeOrigin + performance.now();
  last = now > last ? now : last + 0.001;
  return last;
}
