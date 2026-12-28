import { isShallow } from '@sharetable/shared';

/** JSON-RPC 2.0 as MCP uses it: what may be in a body, and how answers look. Nothing in here knows a tool. */
export const RPC = { parseError: -32700, invalidRequest: -32600, unknownMethod: -32601, invalidParams: -32602, internal: -32603 } as const;
export const BATCH_MOST = 20;
/** Deeper than any page or automation. The routes behind the tools have their own limits. */
const DEPTH_MOST = 64;
const ID_LENGTH = 200;

type MessageId = string | number;
export type Params = Readonly<Record<string, unknown>>;
export interface RpcAnswer { jsonrpc: '2.0'; id: MessageId | null; result?: object; error?: { code: number; message: string } }
/** `request` wants an answer. `ignored`: a notification, or an answer to something that this server never asked. */
export type Message = { kind: 'request'; id: MessageId; method: string; params: Params } | { kind: 'ignored' } | { kind: 'broken'; answer: RpcAnswer };
export class RpcError extends Error {
  readonly code: number;
  constructor(code: number, message: string) { super(message); this.name = 'RpcError'; this.code = code; }
}

export const failed = (id: MessageId | null, code: number, message: string): RpcAnswer => ({ jsonrpc: '2.0', id, error: { code, message } });
export const answered = (id: MessageId, result: object): RpcAnswer => ({ jsonrpc: '2.0', id, result });

/** What is in a body that was read as JSON. A string: why nothing of it is looked at. `batches`: whether this version of MCP has lists of messages. */
export function messagesIn(body: unknown, batches: boolean): { messages: Message[]; isList: boolean } | string {
  if (!isShallow(body, DEPTH_MOST)) return 'This is nested too deep';
  if (!Array.isArray(body)) return { messages: [messageFrom(body)], isList: false };
  if (!batches) return 'This version of the protocol takes one message at a time';
  if (body.length === 0) return 'The list is empty';
  if (body.length > BATCH_MOST) return `At most ${BATCH_MOST} messages at once`;
  const messages = body.map(messageFrom);
  const ids = messages.flatMap((message) => (message.kind === 'request' ? [message.id] : []));
  // Nobody could tell which answer belongs to which.
  if (new Set(ids).size < ids.length) return 'Two requests have the same id';
  return { messages, isList: true };
}

function messageFrom(value: unknown): Message {
  if (!isObject(value) || value['jsonrpc'] !== '2.0') return broken(null, 'Expected a JSON-RPC 2.0 message');
  const { id, method, params } = value;
  if (method === undefined && id !== undefined && ('result' in value || 'error' in value)) return { kind: 'ignored' };
  if (typeof method !== 'string') return broken(isMessageId(id) ? id : null, 'The method is missing');
  if (!('id' in value)) return { kind: 'ignored' };
  // A number that JavaScript can't hold would come back as another one.
  if (!isMessageId(id)) return broken(null, `The id has to be a whole number or a text of up to ${ID_LENGTH} characters`);
  if (params !== undefined && !isObject(params)) return { kind: 'broken', answer: failed(id, RPC.invalidParams, 'The params have to be an object') };
  return { kind: 'request', id, method, params: params ?? {} };
}
const broken = (id: MessageId | null, message: string): Message => ({ kind: 'broken', answer: failed(id, RPC.invalidRequest, message) });
const isMessageId = (id: unknown): id is MessageId => (typeof id === 'string' ? id.length <= ID_LENGTH : Number.isSafeInteger(id));
export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
