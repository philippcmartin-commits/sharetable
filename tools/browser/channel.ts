/** The browser that the tests drive, as it is installed on this computer. `--edge` takes Edge. */
export const CHANNEL = process.argv.includes('--edge') ? 'msedge' : 'chrome';
