// First of all. See there.
import './sealed.ts';
import './focus.ts';
import { Component, useEffect, useSyncExternalStore } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import look from '../api/look.css';
import { listenForClicks } from './clicks.ts';
import { runScript } from './modules.ts';
import { connect, onSurroundings, say, surroundings } from './port.ts';
import { listenForTroubles, report, troubleOf } from './troubles.ts';
import type { Trouble } from './troubles.ts';

const TroubleNote = ({ trouble: { text, file, line } }: { trouble: Trouble }) => (
  <div role="alert" className="st-trouble"><strong>This extension has a problem</strong><p>{text}</p>{file !== null && <p>{file}, line {line}</p>}</div>
);
class Net extends Component<{ children: ReactNode }, { trouble: Trouble | null }> {
  override state: { trouble: Trouble | null } = { trouble: null };
  static getDerivedStateFromError(error: unknown): { trouble: Trouble } { return { trouble: troubleOf(error) }; }
  override render(): ReactNode { return this.state.trouble ? <TroubleNote trouble={this.state.trouble} /> : this.props.children; }
}
function Around({ inside: Inside }: { inside: ComponentType }) {
  // A new element each time, so that the extension is drawn again when rights, settings or colours change.
  const { theme } = useSyncExternalStore(onSurroundings, surroundings);
  useEffect(() => { document.documentElement.classList.toggle('dark', theme === 'dark'); }, [theme]);
  useEffect(() => { say({ kind: 'shown' }); }, []);
  return <Inside />;
}

function addStyles(text: string): void {
  const style = document.createElement('style');
  style.textContent = text;
  document.head.append(style);
}
/** Once, and only from the page around this one. What comes later goes through the port. */
function hear(event: MessageEvent): void {
  const [port] = event.ports;
  if (event.source !== parent || !port) return;
  removeEventListener('message', hear);
  connect(port, ({ code, css, now }) => {
    addStyles(look);
    addStyles(css);
    document.documentElement.classList.toggle('dark', now.theme === 'dark');
    const place = document.getElementById('root');
    if (!place) return;
    const root = createRoot(place, { onCaughtError: report, onUncaughtError: report });
    runScript(code, (inside) => { root.render(<Net><Around inside={inside} /></Net>); }, (error) => { root.render(<TroubleNote trouble={report(error)} />); });
  });
}
document.currentScript?.remove();
listenForTroubles();
listenForClicks();
addEventListener('message', hear);
