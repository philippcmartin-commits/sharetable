const COLORS = ['blue', 'cyan', 'teal', 'green', 'yellow', 'orange', 'red', 'pink', 'purple', 'gray'] as const;
/** What a new option gets when nobody chose a colour. `count`: how many the field has already. */
export const nextOptionColor = (count: number): string => COLORS[count % COLORS.length] ?? 'gray';
