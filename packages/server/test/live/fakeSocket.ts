import { EventEmitter } from 'node:events';
import type { Id, LiveMessage } from '@sharetable/shared';
import type { LiveSocket } from '../../src/live/connection.ts';
import type { ContentSite, Member } from '../handlers/contentSite.ts';
import { baseId } from '../records/fixture.ts';

/** Stands in for the socket on the server: how much the system takes from a real one can't be set, and messages arrive when the test says so. Answers each ping. */
export class FakeSocket extends EventEmitter implements LiveSocket {
  bufferedAmount = 0;
  readonly sent: string[] = [];
  isCut = false;
  closed: number | null = null;
  static open(site: ContentSite, { headers }: Pick<Member, 'headers'>): FakeSocket {
    const socket = new FakeSocket();
    site.live.open(socket, headers['cookie']?.slice('session='.length) ?? '');
    return socket;
  }
  send(text: string): void { this.sent.push(text); }
  close(code = 1000): void { this.closed ??= code; this.emit('close'); }
  terminate(): void { this.isCut = true; this.emit('close'); }
  ping(): void { this.emit('pong'); }
  watch(tables: Partial<Record<Id<'table'>, readonly string[]>>): void {
    this.emit('message', Buffer.from(JSON.stringify({ type: 'watch', baseId, tables: Object.entries(tables).map(([tableId, records]) => ({ tableId, records })) })), false);
  }
  all<T extends LiveMessage['type']>(type: T): Extract<LiveMessage, { type: T }>[] {
    return this.sent.map((text) => JSON.parse(text) as LiveMessage).filter((message): message is Extract<LiveMessage, { type: T }> => message.type === type);
  }
}
