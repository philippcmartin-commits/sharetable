/** Besides the script's own memory: messages on their way, the copies made of them, and what V8 hasn't tidied up yet. */
const BESIDES_MB = 160;
const EVERY_MS = 50;

/**
 * The isolate counts its heap and its buffers, but not everything a script can make this process hold. So the process is watched as a whole.
 * `full` can be called more than once.
 */
export function watchMemory(memoryMb: number, full: () => void): void {
  const most = process.memoryUsage.rss() + (memoryMb + BESIDES_MB) * 1024 * 1024;
  setInterval(() => { if (process.memoryUsage.rss() > most) full(); }, EVERY_MS).unref();
}
