/**
 * Links to look at an interface. Without schemas, so the browser can load them. `days`: how long the app suggests. `trialMinutes`: how long somebody can look at what
 * they are about to share. `againSeconds`: how often an open page asks for what is new.
 * `tables`: at most, in one step.
 */
export const VIEW_LINK = { days: 90, trialMinutes: 30, againSeconds: 60, shortestPassword: 8, pages: 100, perInterface: 200, tables: 50 } as const;
