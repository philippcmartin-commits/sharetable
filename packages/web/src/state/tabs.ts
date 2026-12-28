/** All tabs of this browser share one session. This is how they hear of each other. */
type News = 'signedIn' | 'signedOut';
const channel = typeof document === 'undefined' ? null : new BroadcastChannel('sharetable');
/** The other tabs, not this one. */
export const tellTabs = (news: News): void => { channel?.postMessage(news); };
export function hearTabs(hear: (news: News) => void): () => void {
  const heard = ({ data }: MessageEvent<News>): void => { hear(data); };
  channel?.addEventListener('message', heard);
  return () => { channel?.removeEventListener('message', heard); };
}
