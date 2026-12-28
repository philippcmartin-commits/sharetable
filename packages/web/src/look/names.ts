/** Joins class names and leaves out what is false. */
export const names = (...all: (string | false | null | undefined)[]): string => all.filter(Boolean).join(' ');
